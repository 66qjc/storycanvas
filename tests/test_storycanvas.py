# -*- coding: utf-8 -*-
"""StoryCanvas P0 回归测试:离线、无第三方依赖,不触碰真实接口。

运行:python -m unittest discover -s tests
"""
import base64
import json
import os
import tempfile
import unittest
from unittest import mock

import storycanvas as sc
import server

PNG = base64.b64decode(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=="
)
CFG = {"apiKey": "k", "baseUrl": "http://fake/v1", "imageModel": "m", "imageSize": "1024x1024"}


def story():
    return {
        "id": "t1", "title": "测试", "logline": "x", "tone": "y", "style": "japanese",
        "withCards": True,
        "characters": [{"name": "小蓝", "role": "主角", "age": "20", "face": "blue hair",
                        "hair": "short blue", "outfit": "jacket", "prop": "umbrella"}],
        "panels": [
            {"index": 1, "role": "setup", "beat": "起", "shotScale": "wide", "angle": "eye",
             "focus": "a lonely bus stop", "negativeSpace": "top-left",
             "scene": "rainy street at dusk", "action": "she waits alone",
             "camera": "wide shot", "characters": ["小蓝"],
             "dialogue": [{"speaker": "小蓝", "text": "末班车还有吗", "bubble": "speech"}]},
            {"index": 2, "role": "escalation", "beat": "承", "shotScale": "medium", "angle": "high",
             "focus": "empty timetable", "negativeSpace": "top-right",
             "scene": "timetable closeup", "action": "she reads it",
             "camera": "close-up on hands", "characters": ["小蓝"], "dialogue": []},
            {"index": 3, "role": "turn", "beat": "转", "shotScale": "insert", "angle": "low",
             "focus": "a lost key", "negativeSpace": "bottom-left",
             "scene": "wet ground", "action": "key glints",
             "camera": "insert", "characters": ["小蓝"], "dialogue": []},
            {"index": 4, "role": "payoff", "beat": "合", "shotScale": "close-up", "angle": "eye",
             "focus": "her smile", "negativeSpace": "bottom-right",
             "scene": "bus door", "action": "she steps in",
             "camera": "close-up", "characters": ["小蓝"],
             "dialogue": [{"speaker": "小蓝", "text": "走吧", "bubble": "speech"}]},
        ],


    }
class ServerReferenceTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.data_dir = os.path.join(self.tmp.name, "data")
        os.makedirs(self.data_dir)
        with open(os.path.join(self.data_dir, "a.png"), "wb") as f:
            f.write(PNG)
        self.data_patch = mock.patch.object(server, "DATA_DIR", self.data_dir)
        self.data_patch.start()
        self.addCleanup(self.data_patch.stop)
        self.handler = object.__new__(server.Handler)
        self.handler._json = lambda obj, code=200: (code, obj)

    def _draw(self, body, details=None):
        calls = []

        def fake_generate(prompt, name, **kwargs):
            calls.append(kwargs)
            return details or {
                "url": "/data/gen/cache/x.png",
                "anchored": bool(kwargs.get("ref_paths")),
                "cached": False,
                "referencesUsed": list(kwargs.get("reference_urls") or []),
                "notes": [],
            }

        with mock.patch.object(server.sc, "generate_image", fake_generate):
            response = self.handler._draw({"story": story(), "panel": story()["panels"][0], **body})
        return response, calls

    def test_safe_join_rejects_parent_escape(self):
        self.assertIsNone(server.safe_join(self.data_dir, "../data_evil/secret.png"))

    def test_ref_urls_are_deduplicated_and_reported(self):
        response, calls = self._draw({"refUrls": ["/data/a.png", "", "/data/a.png"]})
        self.assertEqual(response[0], 200)
        self.assertEqual(calls[0]["reference_urls"], ["/data/a.png"])
        self.assertEqual(response[1]["referencesUsed"], ["/data/a.png"])

    def test_empty_ref_urls_falls_back_to_legacy_ref(self):
        response, calls = self._draw({"refUrls": ["", ""], "refUrl": "/data/a.png"})
        self.assertEqual(response[0], 200)
        self.assertEqual(calls[0]["reference_urls"], ["/data/a.png"])

    def test_invalid_ref_url_is_rejected(self):
        response, calls = self._draw({"refUrls": ["/outside/secret.png"]})
        self.assertEqual(response[0], 400)
        self.assertEqual(response[1]["code"], "INVALID_REFERENCE_URL")
        self.assertFalse(calls)

    def test_missing_ref_url_is_rejected(self):
        response, calls = self._draw({"refUrls": ["/data/missing.png"]})
        self.assertEqual(response[0], 400)
        self.assertEqual(response[1]["code"], "REFERENCE_NOT_FOUND")
        self.assertFalse(calls)

    def test_error_classifier_does_not_fallback_for_model_errors(self):
        self.assertFalse(sc._endpoint_unsupported("400 invalid value"))
        self.assertFalse(sc._endpoint_unsupported("404 model not found"))
        self.assertFalse(sc._endpoint_unsupported("429 too many requests"))
        self.assertTrue(sc._endpoint_unsupported("404 endpoint not found"))


class ReferenceDetailsTest(unittest.TestCase):
    def test_unlocked_reference_is_not_used_in_prompt(self):
        s = story()
        s["characters"][0]["referenceImages"] = [
            {"id": "blue-face", "url": "/data/a.png", "kind": "face", "locked": False}
        ]
        s["panels"][0]["referenceIds"] = ["blue-face"]
        prompt = sc.compile_panel_prompt(s, s["panels"][0])
        self.assertNotIn("REFERENCE-LOCKED CHARACTER", prompt)
        self.assertIn("LOCKED CHARACTER", prompt)



class NormalizeTest(unittest.TestCase):
    def test_fills_meta_and_prompt(self):
        s = story()
        del s["panels"][1]["shotScale"]
        del s["panels"][2]["negativeSpace"]
        sc.recompute_story(s)
        self.assertIn(s["panels"][1]["shotScale"], sc.SHOT_SCALES)
        self.assertIn(s["panels"][2]["negativeSpace"], sc.NEGATIVE_SPACES)
        self.assertTrue(all(p["imagePrompt"] for p in s["panels"]))

    def test_migrates_reference_and_continuity_defaults(self):
        s = {"characters": [{"name": "小蓝"}], "panels": [{"beat": "起"}]}
        sc.normalize_story(s, "主题", "japanese", True)
        self.assertEqual(s["characters"][0]["referenceImages"], [])
        panel = s["panels"][0]
        self.assertEqual(panel["pageIndex"], 1)
        self.assertEqual(panel["continuity"]["screenDirection"], "ltr")
        self.assertEqual(panel["continuity"]["propStates"], [])
        self.assertEqual(panel["characterStates"], [])
        self.assertEqual(panel["referenceIds"], [])

    def test_prompt_includes_structured_continuity_and_reference_lock(self):
        s = story()
        s["characters"][0]["referenceImages"] = [
            {"id": "小蓝-face", "url": "/data/face.png", "kind": "face", "locked": True}
        ]
        p = s["panels"][0]
        p["referenceIds"] = ["小蓝-face"]
        p["continuity"] = {
            "screenDirection": "rtl",
            "locationState": "bus stop",
            "timeState": "dusk",
            "propStates": [{"name": "umbrella", "state": "open"}],
        }
        p["characterStates"] = [{"name": "小蓝", "position": "left", "pose": "waiting"}]
        prompt = sc.compile_panel_prompt(s, p)
        self.assertIn("Structured continuity state", prompt)
        self.assertIn("umbrella=open", prompt)
        self.assertIn("REFERENCE-LOCKED CHARACTER", prompt)
    def test_branch_fields_normalized(self):
        raw = {"panels": [
            {"index": 5, "beat": "变", "scene": "s", "action": "a", "camera": "c",
             "characters": ["小蓝"], "dialogue": [{"speaker": "小蓝", "text": "换条路"}]},
            {"index": 6, "beat": "果", "scene": "s", "action": "a", "camera": "c",
             "characters": [], "dialogue": []}], "ending": "她改乘夜车"}
        with mock.patch.object(sc, "chat", return_value=json.dumps(raw, ensure_ascii=False)):
            res = sc.plan_branch(story(), {"label": "换条路"})
        p = res["panels"][0]
        self.assertIn(p["shotScale"], sc.SHOT_SCALES)
        self.assertIn(p["negativeSpace"], sc.NEGATIVE_SPACES)
        self.assertTrue(p["imagePrompt"])


class ValidateTest(unittest.TestCase):
    def test_pass(self):
        q = sc.validate_story(story())
        self.assertTrue(q["ok"], q)
        self.assertFalse(q["errors"])

    def test_hard_bubble_limit(self):
        s = story()
        s["panels"][0]["dialogue"] = [
            {"speaker": "小蓝", "text": str(i), "bubble": "speech"} for i in range(4)
        ]
        q = sc.validate_story(s)
        self.assertIn("E_BUBBLES_HARD", [e["code"] for e in q["errors"]])

    def test_empty_dialogue_ignored(self):
        s = story()
        s["panels"][0]["dialogue"] += [{"speaker": "", "text": "", "bubble": "speech"}]
        q = sc.validate_story(s)
        self.assertTrue(q["ok"], q)
        self.assertIn("W_EMPTY_DIALOGUE", [w["code"] for w in q["warnings"]])
        self.assertEqual(q["stats"]["bubbles"], 2)

    def test_unknown_character(self):
        s = story()
        s["panels"][0]["characters"] = ["陌生人"]
        q = sc.validate_story(s)
        self.assertIn("E_UNKNOWN_CHARACTER", [e["code"] for e in q["errors"]])


class ImageTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.patch = mock.patch.object(sc, "ROOT", self.tmp.name)
        self.patch.start()
        self.addCleanup(self.patch.stop)

    def _fake_post(self, calls):
        def fake(url, payload, key, timeout=60):
            calls.append(payload["prompt"])
            return {"data": [{"b64_json": base64.b64encode(PNG).decode()}]}
        return fake

    def test_cache_hit_and_sidecar(self):
        calls = []
        with mock.patch.object(sc, "_post_json", self._fake_post(calls)):
            u1, _, c1 = sc.generate_image("prompt A", "a.png", cfg=CFG)
            u2, _, c2 = sc.generate_image("prompt A", "b.png", cfg=CFG)
            u3, _, c3 = sc.generate_image("prompt B", "c.png", cfg=CFG)
        self.assertFalse(c1)
        self.assertTrue(c2)
        self.assertEqual(u1, u2)
        self.assertNotEqual(u1, u3)
        self.assertEqual(len(calls), 2)
        with open(os.path.join(self.tmp.name, u1.lstrip("/")[:-4] + ".json"), encoding="utf-8") as f:
            meta = json.load(f)
        self.assertEqual(meta["prompt"], "prompt A")
        self.assertIn("elapsedMs", meta)
        self.assertTrue(os.path.isfile(os.path.join(self.tmp.name, u1.lstrip("/"))))

    def _with_ref(self):
        ref = os.path.join(self.tmp.name, "ref.png")
        with open(ref, "wb") as f:
            f.write(PNG)
        return ref

    def test_404_edits_falls_back(self):
        ref = self._with_ref()
        calls = []
        with mock.patch.object(sc, "_post_multipart", side_effect=sc.LLMError("404: no edits")), \
                mock.patch.object(sc, "_post_json", self._fake_post(calls)):
            _, anchored, cached = sc.generate_image("prompt C", "d.png", cfg=CFG, ref_path=ref)
        self.assertFalse(anchored)
        self.assertFalse(cached)
        self.assertEqual(len(calls), 1)

    def test_401_edits_raises(self):
        ref = self._with_ref()
        with mock.patch.object(sc, "_post_multipart", side_effect=sc.LLMError("401: bad key")), \
                mock.patch.object(sc, "_post_json", self._fake_post([])):
            with self.assertRaises(sc.LLMError):
                sc.generate_image("prompt D", "e.png", cfg=CFG, ref_path=ref)



class ImageProfileTest(unittest.TestCase):
    """按官方文档核对的请求形态：不再盲目重试、尺寸/画质按档案归一。"""

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.patch = mock.patch.object(sc, "ROOT", self.tmp.name)
        self.patch.start()
        self.addCleanup(self.patch.stop)

    def _capture(self, calls):
        def fake(url, payload, key, timeout=60):
            calls.append((url, payload))
            return {"data": [{"b64_json": base64.b64encode(PNG).decode()}]}
        return fake

    def _ref(self):
        ref = os.path.join(self.tmp.name, "ref.png")
        with open(ref, "wb") as f:
            f.write(PNG)
        return ref

    def test_openai_omits_legacy_response_format(self):
        cfg = dict(CFG, imageModel="gpt-image-2.6-sunburst", imageQuality="high")
        calls = []
        with mock.patch.object(sc, "_post_json", self._capture(calls)):
            sc.generate_image("p", "a.png", cfg=cfg)
        self.assertEqual(len(calls), 1)
        url, payload = calls[0]
        self.assertTrue(url.endswith("/images/generations"))
        self.assertEqual(payload["quality"], "high")
        self.assertNotIn("response_format", payload)

    def test_openai_edits_use_json_images(self):
        cfg = dict(CFG, imageModel="gpt-image-2.6-sunburst")
        calls = []
        with mock.patch.object(sc, "_post_json", self._capture(calls)), \
                mock.patch.object(sc, "_post_multipart", side_effect=AssertionError("不应走 multipart")):
            _, anchored, _ = sc.generate_image("p", "a.png", cfg=cfg, ref_path=self._ref())
        self.assertTrue(anchored)
        url, payload = calls[0]
        self.assertTrue(url.endswith("/images/edits"))
        self.assertEqual(len(payload["images"]), 1)
        self.assertTrue(payload["images"][0]["image_url"].startswith("data:image/png;base64,"))
    def test_openai_multi_reference_images_and_cache_key(self):
        cfg = dict(CFG, imageModel="gpt-image-2.6-sunburst")
        first = self._ref()
        second = os.path.join(self.tmp.name, "ref2.png")
        with open(second, "wb") as f:
            f.write(PNG + b"second")
        calls = []
        with mock.patch.object(sc, "_post_json", self._capture(calls)):
            one, _, _ = sc.generate_image("p", "a.png", cfg=cfg, ref_paths=[first])
            two, _, _ = sc.generate_image("p", "b.png", cfg=cfg, ref_paths=[first, second])
        self.assertNotEqual(one, two)
        self.assertEqual(len(calls), 2)
        self.assertEqual(len(calls[1][1]["images"]), 2)
        with open(os.path.join(self.tmp.name, two.lstrip("/")[:-4] + ".json"), encoding="utf-8") as f:
            meta = json.load(f)
        self.assertEqual(len(meta["refSha256s"]), 2)

    def test_details_report_actual_reference_usage(self):
        cfg = dict(CFG, imageModel="gpt-image-2.6-sunburst")
        calls = []
        with mock.patch.object(sc, "_post_json", self._capture(calls)):
            details = sc.generate_image(
                "p", "a.png", cfg=cfg, ref_paths=[self._ref()],
                reference_urls=["/data/face.png"], return_details=True,
            )
        self.assertEqual(details["referencesUsed"], ["/data/face.png"])
        self.assertEqual(details["notes"], [])

    def test_details_report_no_reference_after_generation_fallback(self):
        cfg = dict(CFG, imageModel="cogview-4")
        with mock.patch.object(sc, "_post_json", self._capture([])):
            details = sc.generate_image(
                "p", "a.png", cfg=cfg, ref_paths=[self._ref()],
                reference_urls=["/data/face.png"], return_details=True,
            )
        self.assertEqual(details["referencesUsed"], [])
        self.assertTrue(any("未使用参考图" in note for note in details["notes"]))

    def test_edits_json_unsupported_falls_back_to_multipart(self):
        cfg = dict(CFG, imageModel="gpt-image-2.6-sunburst")
        multipart = []

        def fake_json(url, payload, key, timeout=60):
            if url.endswith("/images/edits"):
                raise sc.LLMError("接口返回 404：not found")
            return {"data": [{"b64_json": base64.b64encode(PNG).decode()}]}

        def fake_multipart(url, fields, files, key, timeout=300):
            multipart.append(fields)
            raise sc.LLMError("400 unsupported endpoint")

        with mock.patch.object(sc, "_post_json", fake_json), \
                mock.patch.object(sc, "_post_multipart", fake_multipart):
            _, anchored, _ = sc.generate_image("p", "a.png", cfg=cfg, ref_path=self._ref())
        self.assertFalse(anchored)
        self.assertEqual(len(multipart), 1)

    def test_zhipu_skips_edits_entirely(self):
        cfg = dict(CFG, imageModel="cogview-4")
        calls = []
        with mock.patch.object(sc, "_post_json", self._capture(calls)), \
                mock.patch.object(sc, "_post_multipart", side_effect=AssertionError("不应调用 edits")):
            _, anchored, _ = sc.generate_image("p", "a.png", cfg=cfg, ref_path=self._ref())
        self.assertFalse(anchored)
        self.assertEqual(len(calls), 1)
        url, payload = calls[0]
        self.assertTrue(url.endswith("/images/generations"))
        self.assertNotIn("response_format", payload)

    def test_dashscope_normalizes_size_separator(self):
        cfg = dict(
            CFG,
            baseUrl="https://dashscope.aliyuncs.com/compatible-mode/v1",
            imageModel="wanx2.1-t2i-turbo",
            imageSize="1024x1024",
        )
        calls = []
        with mock.patch.object(sc, "_post_json", self._capture(calls)):
            sc.generate_image("p", "a.png", cfg=cfg)
        _, payload = calls[0]
        self.assertEqual(payload["size"], "1024*1024")
        self.assertEqual(payload["response_format"], "b64_json")

    def test_unsupported_size_and_quality_dropped(self):
        profile = sc.image_profile("cogview-4")
        self.assertEqual(sc.normalize_image_size(profile, "1792x1024"), "1024x1024")
        self.assertEqual(sc.resolve_image_quality(profile, "high"), "")
        self.assertEqual(sc.resolve_image_quality(profile, "hd"), "hd")

    def test_probe_reads_shutdown_date_and_caches(self):
        cfg = dict(CFG, imageModel="gpt-image-2.6-sunburst")
        calls = []

        def fake_get(url, key, timeout=30):
            calls.append(url)
            return {"data": [{"id": "gpt-image-2.6-sunburst", "shutdown_date": "2027-01-01"}]}

        with mock.patch.object(sc, "_get_json", fake_get):
            first = sc.probe_model_shutdown(cfg)
            second = sc.probe_model_shutdown(cfg)
        self.assertTrue(first["checked"])
        self.assertEqual(first["shutdownDate"], "2027-01-01")
        self.assertEqual(second, first)
        self.assertEqual(len(calls), 1)
        self.assertIn("将于 2027-01-01", sc.model_lifecycle_warning("gpt-image-2.6-sunburst", first))

if __name__ == "__main__":
    unittest.main()
