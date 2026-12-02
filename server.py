#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
StoryCanvas 本地服务器（零第三方依赖，只用 Python 标准库）

作用：
1. 托管前端静态页面；
2. 代理大模型 / 图像模型请求，避免浏览器 CORS，并让 API Key 只留在本机 config.json；
3. 提供离线演示数据（无 Key 也能完整走流程答辩）。
"""

import json
import mimetypes
import os
import re
import sys
import threading
import time
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import storycanvas as sc

ROOT = os.path.dirname(os.path.abspath(__file__))
WEB_DIR = os.path.join(ROOT, "web")
DATA_DIR = os.path.join(ROOT, "data")
HISTORY_DIR = os.path.join(DATA_DIR, "history")


def safe_join(base, rel):
    """Resolve a relative path while enforcing the real base directory boundary."""
    if not isinstance(rel, str):
        return None
    rel = rel.replace("\\", "/").lstrip("/")
    base_real = os.path.realpath(base)
    target_real = os.path.realpath(os.path.join(base_real, rel))
    try:
        if os.path.commonpath([base_real, target_real]) != base_real:
            return None
    except ValueError:
        return None
    return target_real


class Handler(BaseHTTPRequestHandler):
    server_version = "StoryCanvas/1.0"

    # ------------------------------------------------------------ 基础响应
    def _json(self, obj, code=200):
        body = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def _file(self, path):
        if not path or not os.path.isfile(path):
            self.send_error(404, "Not Found")
            return
        ctype = mimetypes.guess_type(path)[0] or "application/octet-stream"
        if path.endswith(".js"):
            ctype = "application/javascript; charset=utf-8"
        if path.endswith(".css"):
            ctype = "text/css; charset=utf-8"
        if path.endswith(".json"):
            ctype = "application/json; charset=utf-8"
        if path.endswith(".html"):
            ctype = "text/html; charset=utf-8"
        with open(path, "rb") as f:
            data = f.read()
        self.send_response(200)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-cache")
        self.end_headers()
        self.wfile.write(data)

    def log_message(self, fmt, *args):
        try:
            msg = fmt % args
        except Exception:
            msg = str(fmt)
        if "/api/" in msg:
            sys.stderr.write("[api] %s\n" % msg)

    # ------------------------------------------------------------ GET
    def do_GET(self):
        path = self.path.split("?")[0]
        if path == "/":
            return self._file(os.path.join(WEB_DIR, "index.html"))
        if path == "/api/config":
            return self._json(sc.config_status())
        if path == "/api/image-options":
            from urllib.parse import parse_qs

            query = parse_qs(self.path.split("?", 1)[1]) if "?" in self.path else {}
            model = (query.get("model") or [""])[0]
            base = (query.get("imageBaseUrl") or query.get("baseUrl") or [""])[0]
            profile = sc.image_profile(model, base)
            return self._json(
                {
                    "ok": True,
                    "imageOptions": sc.image_options(profile),
                    "imageModelWarning": sc.image_model_warning(model),
                }
            )
        if path == "/api/demo":
            return self._json({"ok": True, "stories": load_demo()})
        if path == "/api/history":
            return self._json({"ok": True, "items": history_list()})
        if path.startswith("/api/history/"):
            hid = re.sub(r"[^0-9A-Za-z_-]", "", path[len("/api/history/"):])
            file_path = safe_join(HISTORY_DIR, hid + ".json") if hid else None
            if not file_path or not os.path.isfile(file_path):
                return self._json({"ok": False, "error": "历史记录不存在"}, 404)
            try:
                with open(file_path, "r", encoding="utf-8") as f:
                    data = json.load(f)
                return self._json({"ok": True, **data})
            except Exception as e:
                return self._json({"ok": False, "error": "历史记录读取失败：%s" % e}, 500)
        if path.startswith("/web/"):
            return self._file(safe_join(WEB_DIR, path[5:]))
        if path.startswith("/data/"):
            return self._file(safe_join(DATA_DIR, path[6:]))
        return self.send_error(404, "Not Found")

    # ------------------------------------------------------------ POST
    def do_POST(self):
        path = self.path.split("?")[0]
        try:
            length = int(self.headers.get("Content-Length") or 0)
            body = json.loads(self.rfile.read(length).decode("utf-8")) if length else {}
        except Exception as e:
            return self._json({"ok": False, "error": "请求体解析失败：%s" % e}, 400)

        try:
            if path == "/api/config":
                return self._save_config(body)
            if path == "/api/plan":
                return self._plan(body)
            if path == "/api/draw":
                return self._draw(body)
            if path == "/api/branch":
                return self._branch(body)
            if path == "/api/recompute":
                return self._recompute(body)
            if path == "/api/control":
                return self._control(body)
            if path == "/api/test":
                return self._test(body)
            if path == "/api/history":
                return self._save_history(body)
            if path == "/api/history/delete":
                return self._delete_history(body)
        except Exception as e:  # 兜底，前端永远拿到结构化错误
            return self._json({"ok": False, "error": "%s: %s" % (type(e).__name__, e)})

        return self.send_error(404, "Not Found")

    # ------------------------------------------------------------ 业务
    def _save_config(self, body):
        cfg = sc.load_config()
        mode = "separate" if body.get("connectionMode") == "separate" else "shared"
        cfg["connectionMode"] = mode
        for key in ("baseUrl", "chatModel", "imageModel", "imageSize", "imageQuality"):
            if body.get(key) is not None:
                cfg[key] = str(body[key]).strip()
        if body.get("apiKey"):
            cfg["apiKey"] = str(body["apiKey"]).strip()
        if mode == "separate":
            if body.get("imageBaseUrl") is not None:
                cfg["imageBaseUrl"] = str(body["imageBaseUrl"]).strip()
            if body.get("imageApiKey"):
                cfg["imageApiKey"] = str(body["imageApiKey"]).strip()
        else:
            cfg["imageBaseUrl"] = cfg.get("baseUrl", "")
            cfg["imageApiKey"] = cfg.get("apiKey", "")
        sc.save_config(cfg)
        return self._json({"ok": True, **sc.config_status(cfg)})

    def _test(self, body):
        try:
            reply = sc.chat(
                [{"role": "user", "content": "只回复两个字：就绪"}],
                json_mode=False,
                max_tokens=20,
            )
        except sc.LLMError as e:
            return self._json({"ok": False, "error": str(e)})
        cfg = sc.load_config()
        if not sc.config_status(cfg)["imageReady"]:
            return self._json({"ok": False, "error": "尚未配置完整的图像服务（Base URL、API Key 和图像模型）"}, 400)
        model = cfg.get("imageModel", "")
        probe = sc.probe_model_shutdown(cfg)
        warning = sc.image_model_warning(model) or sc.model_lifecycle_warning(model, probe)
        return self._json(
            {
                "ok": True,
                "reply": (reply or "").strip()[:40],
                "imageModelWarning": warning,
                "modelProbe": probe,
                "imageReady": sc.config_status(cfg)["imageReady"],
            }
        )

    def _plan(self, body):
        story = sc.plan_story(
            body.get("theme", "").strip(),
            body.get("style", "japanese"),
            bool(body.get("withCards", True)),
            body.get("extra", ""),
        )
        story["createdAt"] = time.strftime("%Y-%m-%d %H:%M:%S")
        return self._json({"ok": True, "story": story, "quality": sc.validate_story(story)})

    def _draw(self, body):
        story = body.get("story") or {}
        panel = body.get("panel") or {}
        story_id = re.sub(r"[^0-9A-Za-z_-]", "", str(story.get("id") or "s")) or "s"
        tag = "card" if story.get("withCards") else "nocard"
        name = "%s_%s_p%s_%d.png" % (
            story_id,
            tag,
            panel.get("index", 0),
            int(time.time() * 1000) % 100000,
        )
        # 服务端按当前剧本重新编译，避免前端持有一个过期提示词
        prompt = sc.compile_panel_prompt(
            story, panel, story.get("withCards", True), story.get("style")
        )

        # 视觉锚点：第 1 格当定妆照，后续格做 image-to-image 参考
        raw_ref_urls = body.get("refUrls")
        if raw_ref_urls is None:
            raw_ref_urls = []
        elif not isinstance(raw_ref_urls, list):
            return self._json({"ok": False, "code": "INVALID_REFERENCE_URLS", "error": "refUrls 必须是数组"}, 400)

        normalized_urls = []
        seen_urls = set()
        for value in raw_ref_urls:
            if not isinstance(value, str):
                return self._json({"ok": False, "code": "INVALID_REFERENCE_URL", "error": "参考图 URL 必须是字符串"}, 400)
            ref = value.strip()
            if not ref or ref in seen_urls:
                continue
            seen_urls.add(ref)
            normalized_urls.append(ref)

        legacy_ref = body.get("refUrl")
        if not normalized_urls and legacy_ref:
            if not isinstance(legacy_ref, str):
                return self._json({"ok": False, "code": "INVALID_REFERENCE_URL", "error": "参考图 URL 必须是字符串"}, 400)
            legacy_ref = legacy_ref.strip()
            if legacy_ref:
                normalized_urls = [legacy_ref]

        ref_paths = []
        for ref in normalized_urls:
            if not ref.startswith("/data/"):
                return self._json({"ok": False, "code": "INVALID_REFERENCE_URL", "error": "参考图必须位于 /data/ 目录"}, 400)
            path = safe_join(DATA_DIR, ref[len("/data/"):])
            if not path or not os.path.isfile(path):
                return self._json({"ok": False, "code": "REFERENCE_NOT_FOUND", "error": "参考图不存在或路径越界：%s" % ref}, 400)
            ref_paths.append(path)

        draw_args = {
            "ref_paths": ref_paths,
            "reference_urls": normalized_urls,
            "return_details": True,
        }
        details = sc.generate_image(prompt, name, **draw_args)
        response = {
            "ok": True,
            "url": details["url"],
            "prompt": prompt,
            "anchored": details["anchored"],
            "cached": details["cached"],
            "referencesUsed": details["referencesUsed"],
        }
        if details.get("notes"):
            response["notes"] = details["notes"]
        return self._json(response)

    def _recompute(self, body):
        story = body.get("story") or {}
        if not isinstance(story.get("panels"), list) or not story["panels"]:
            return self._json({"ok": False, "error": "缺少分镜数据"}, 400)
        sc.recompute_story(story)
        return self._json({"ok": True, "story": story, "quality": sc.validate_story(story)})


    def _control(self, body):
        story = body.get("story") or {}
        if not isinstance(story.get("panels"), list) or not story["panels"]:
            return self._json({"ok": False, "error": "缺少分镜数据"}, 400)
        control = sc.build_control_story(story)
        return self._json({"ok": True, "story": control, "quality": sc.validate_story(control)})

    def _branch(self, body):
        data = sc.plan_branch(body.get("story") or {}, body.get("branch") or {})
        return self._json({"ok": True, **data})

    # ------------------------------------------------------------ 历史作品
    def _save_history(self, body):
        story = body.get("story") or {}
        if not isinstance(story.get("panels"), list) or not story["panels"]:
            return self._json({"ok": False, "error": "没有可保存的分镜数据"}, 400)
        if story.get("_demo"):
            return self._json({"ok": False, "error": "演示作品无需保存到历史"}, 400)
        hid = re.sub(r"[^0-9A-Za-z_-]", "", str(story.get("_historyId") or ""))
        if not hid:
            hid = "h%s%03d" % (time.strftime("%Y%m%d%H%M%S"), int(time.time() * 1000) % 1000)
        saved_at = time.strftime("%Y-%m-%d %H:%M:%S")
        story = json.loads(json.dumps(story, ensure_ascii=False))  # 深拷贝，避免改动请求体
        for panel in story.get("panels") or []:
            if isinstance(panel, dict):
                for key in ("_state", "_error", "_notes"):
                    panel.pop(key, None)
        branch_done = story.get("_branchDone")
        if isinstance(branch_done, dict):
            for panel in branch_done.get("panels") or []:
                if isinstance(panel, dict):
                    for key in ("_state", "_error", "_notes"):
                        panel.pop(key, None)
        story["_historyId"] = hid
        story["savedAt"] = saved_at
        os.makedirs(HISTORY_DIR, exist_ok=True)
        file_path = safe_join(HISTORY_DIR, hid + ".json")
        if not file_path:
            return self._json({"ok": False, "error": "非法的历史记录 ID"}, 400)
        with open(file_path, "w", encoding="utf-8") as f:
            json.dump({"id": hid, "savedAt": saved_at, "story": story}, f, ensure_ascii=False, indent=1)
        return self._json({"ok": True, "id": hid, "savedAt": saved_at})

    def _delete_history(self, body):
        hid = re.sub(r"[^0-9A-Za-z_-]", "", str(body.get("id") or ""))
        file_path = safe_join(HISTORY_DIR, hid + ".json") if hid else None
        if not file_path or not os.path.isfile(file_path):
            return self._json({"ok": False, "error": "历史记录不存在"}, 404)
        os.remove(file_path)
        return self._json({"ok": True})


def history_list():
    """扫描 data/history/*.json，按保存时间倒序返回摘要（不含完整剧本）。"""
    if not os.path.isdir(HISTORY_DIR):
        return []
    items = []
    for name in os.listdir(HISTORY_DIR):
        if not name.endswith(".json"):
            continue
        try:
            with open(os.path.join(HISTORY_DIR, name), "r", encoding="utf-8") as f:
                data = json.load(f)
            story = data.get("story") or {}
            panels = story.get("panels") or []
            thumb = next((p.get("image") for p in panels if isinstance(p, dict) and p.get("image")), "")
            items.append({
                "id": data.get("id") or name[:-5],
                "title": story.get("title") or "未命名作品",
                "style": story.get("style") or "japanese",
                "withCards": bool(story.get("withCards")),
                "panelCount": len(panels),
                "imageCount": sum(1 for p in panels if isinstance(p, dict) and p.get("image")),
                "hasBranch": bool(story.get("_branchDone")),
                "thumb": thumb,
                "savedAt": data.get("savedAt") or "",
            })
        except Exception:
            continue
    items.sort(key=lambda x: x["savedAt"], reverse=True)
    return items


def load_demo():
    path = os.path.join(DATA_DIR, "demo.json")
    if not os.path.exists(path):
        return []
    with open(path, "r", encoding="utf-8") as f:
        return json.load(f)


def main():
    cfg = sc.load_config()
    port = int(cfg.get("port") or 8777)
    httpd = ThreadingHTTPServer(("127.0.0.1", port), Handler)
    url = "http://127.0.0.1:%d/" % port
    print("StoryCanvas 已启动 -> %s" % url)
    print("按 Ctrl+C 停止")
    threading.Timer(1.2, lambda: webbrowser.open(url)).start()
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        print("\n已停止")


if __name__ == "__main__":
    main()
