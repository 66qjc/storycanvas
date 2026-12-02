#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
StoryCanvas 核心逻辑层

自主创新点全部落在这里：
1. Character Card（角色设定卡）：生成一次，冻结成不可变的英文视觉描述 + 色板，
   之后每一格、每一次续写都逐字注入 prompt，从结构上防止"人物漂移"。
2. Plot Summary（剧情摘要）：滚动摘要，作为跨轮次的长期上下文，
   续写分支时只喂摘要 + 设定卡，不喂全部历史，避免上下文膨胀导致情节失忆。
3. Prompt Compiler（分镜提示词编译器）：风格锁 + 角色锁 + 镜头 + 场景，
   统一组装，保证同一项目内所有画面共享同一套视觉语法。
"""

import base64
import hashlib
import json
import os
import re
import time
import urllib.error
import urllib.request

ROOT = os.path.dirname(os.path.abspath(__file__))
CONFIG_PATH = os.path.join(ROOT, "config.json")

STYLE_PRESETS = {
    "japanese": {
        "label": "日式漫画",
        "en": "Japanese manga style, cel shaded, clean confident ink lineart, limited warm palette, cinematic lighting, soft screentone shadows",
    },
    "retro": {
        "label": "复古美漫",
        "en": "American retro comic book art, bold black ink outlines, halftone dots, faded 1960s print colors, dramatic angles",
    },
    "watercolor": {
        "label": "水彩绘本",
        "en": "soft watercolor picture book illustration, visible paper grain, gentle bleeding edges, muted pastel palette",
    },
    "noir": {
        "label": "黑白电影感",
        "en": "black and white comic noir, heavy chiaroscuro shadows, screentone gradients, high contrast, dramatic side lighting",
    },
    "cyber": {
        "label": "赛博霓虹",
        "en": "cyberpunk comic illustration, neon rim lighting, deep teal shadows with cyan and magenta accents, rain-slick reflections",
    },
}

PANEL_COUNT = 4
PANEL_ROLES = ("setup", "escalation", "turn", "payoff")
SHOT_SCALES = ("wide", "medium", "close-up", "insert")
CAMERA_ANGLES = ("eye", "high", "low", "overhead")
NEGATIVE_SPACES = ("top-left", "top-right", "bottom-left", "bottom-right")
DEFAULT_IMAGE_MODEL = "gpt-image-2.6-sunburst"

# 截至 2026-11-29 的官方下线/弃用信息（来源：OpenAI Deprecations）。
DEPRECATED_IMAGE_MODELS = {
    "gpt-image-1": "已于 2026-10-23 shutdown；请改用 gpt-image-2.6-sunburst / flare。",
    "gpt-image-1-mini": "将于 2026-12-01 shutdown；请改用 gpt-image-2.6-sunburst / flare。",
    "gpt-image-1.5": "将于 2026-12-01 shutdown；请改用 gpt-image-2.6-sunburst / flare。",
    "dall-e-2": "已于 2026-05-12 shutdown；请改用 gpt-image-2.6-sunburst / flare。",
    "dall-e-3": "已于 2026-05-12 shutdown；请改用 gpt-image-2.6-sunburst / flare。",
    "gpt-image-2": "将于 2027-02-10 shutdown；建议迁移到 gpt-image-2.6-sunburst / flare。",
    "gpt-image-2-2026-04-21": "将于 2027-02-10 shutdown；建议迁移到 gpt-image-2.6-sunburst / flare。",
}


def image_model_warning(model):
    return DEPRECATED_IMAGE_MODELS.get((model or "").strip(), "")


# ---------------------------------------------------------------- 图像模型能力档案
#
# 调研日期 2026-11-29，官方文档一手信息：
# - OpenAI Images API：GPT Image 模型恒返回 b64_json，response_format 已是 legacy 参数；
#   /images/edits 的 body 已是 JSON（images: [{image_url|file_id}]，最多 16 张），
#   官方指南同时保留 multipart image[] 示例作旧网关兼容；gpt-image-2.x 支持
#   任意 WIDTHxHEIGHT（16 的倍数，1:3–3:1）；quality 支持 low/medium/high，
#   2.5/2.6 另有 xhigh/max；gpt-image-2 起参考图恒为高保真，input_fidelity 须省略。
# - 智谱（cogview / glm-image）：仅 /images/generations，返回 url，quality 为
#   hd/standard，无参考图端点。
# - DashScope 兼容模式（wanx / qwen-image / flux 等）：仅 generations，size 用 * 分隔，
#   response_format 支持 b64_json。
# generate_image 按档案组装请求；只有"端点/参数不支持"类错误才降级，
# 401/429/超时直接抛错，避免重复计费或掩盖真实问题。


GENERIC_IMAGE_PROFILE = {
    "family": "generic",
    "edits": "multipart",        # 未知服务：先试 multipart edits，失败再文生图
    "response_format": "b64_json",
    "retry_without_format": True,
    "quality": (),
    "sizes": (),
    "custom_sizes": True,
    "size_sep": "x",
    "allow_auto": True,
    "default_size": "1024x1024",
    "input_fidelity": None,
}


def _profile(**over):
    p = dict(GENERIC_IMAGE_PROFILE)
    p.update(over)
    return p


ZHIPU_IMAGE_PROFILE = _profile(
    family="zhipu",
    edits=None,
    response_format=None,
    retry_without_format=False,
    quality=("standard", "hd"),
    sizes=(
        "1024x1024", "768x1344", "864x1152", "1344x768", "1152x864", "1440x720", "720x1440",
        "1280x1280", "1568x1056", "1056x1568", "1472x1088", "1088x1472", "1728x960", "960x1728",
    ),
    custom_sizes=False,
    allow_auto=False,
)


DASHSCOPE_IMAGE_PROFILE = _profile(
    family="dashscope",
    edits=None,
    response_format="b64_json",
    retry_without_format=False,
    sizes=("1024*1024", "720*1280", "1280*720", "960*1280", "1280*960"),
    custom_sizes=False,
    size_sep="*",
    allow_auto=False,
    default_size="1024*1024",
)


DALLE_IMAGE_PROFILE = _profile(
    family="dall-e",
    edits=None,
    response_format="b64_json",
    retry_without_format=False,
    quality=("standard", "hd"),
    sizes=("1024x1024", "1792x1024", "1024x1792", "512x512", "256x256"),
    custom_sizes=False,
    allow_auto=False,
)


IMAGE_MODEL_PROFILES = (
    _profile(
        family="gpt-image-2.6",
        match=("gpt-image-2.6",),
        edits="json",
        response_format=None,
        retry_without_format=False,
        quality=("low", "medium", "high", "xhigh", "max"),
        sizes=("1024x1024", "1536x1024", "1024x1536"),
        custom_sizes=True,
    ),
    _profile(
        family="gpt-image-2.5",
        match=("gpt-image-2.5",),
        edits="json",
        response_format=None,
        retry_without_format=False,
        quality=("low", "medium", "high", "xhigh", "max"),
        sizes=("1024x1024", "1536x1024", "1024x1536"),
        custom_sizes=True,
    ),
    _profile(
        family="gpt-image-2",
        match=("gpt-image-2",),
        edits="json",
        response_format=None,
        retry_without_format=False,
        quality=("low", "medium", "high"),
        sizes=("1024x1024", "1536x1024", "1024x1536"),
        custom_sizes=True,
    ),
    _profile(
        family="gpt-image-1.5",
        match=("gpt-image-1.5",),
        edits="json",
        response_format=None,
        retry_without_format=False,
        quality=("low", "medium", "high"),
        sizes=("1024x1024", "1536x1024", "1024x1536"),
        custom_sizes=False,
        input_fidelity="high",
    ),
    _profile(
        family="gpt-image-1",
        match=("gpt-image-1", "chatgpt-image"),
        edits="json",
        response_format=None,
        retry_without_format=False,
        quality=("low", "medium", "high"),
        sizes=("1024x1024", "1536x1024", "1024x1536"),
        custom_sizes=False,
        input_fidelity="low",
    ),
)


def image_profile(model, base=""):
    """按模型名（其次 Base URL）匹配能力档案；未识别时用通用档案。"""
    name = (model or "").strip().lower()
    for profile in IMAGE_MODEL_PROFILES:
        if any(name.startswith(m) for m in profile["match"]):
            return profile
    if name.startswith(("cogview", "glm-image")):
        return ZHIPU_IMAGE_PROFILE
    if name.startswith(("wanx", "wan2.", "qwen-image", "zimage", "flux")):
        return DASHSCOPE_IMAGE_PROFILE
    if name.startswith("dall-e"):
        return DALLE_IMAGE_PROFILE
    host = (base or "").lower()
    if "dashscope" in host:
        return DASHSCOPE_IMAGE_PROFILE
    if "bigmodel" in host:
        return ZHIPU_IMAGE_PROFILE
    return GENERIC_IMAGE_PROFILE


def image_options(profile):
    """给前端下拉框用的能力摘要。"""
    return {
        "family": profile["family"],
        "edits": profile.get("edits") is not None,
        "sizes": list(profile.get("sizes") or ()),
        "customSizes": bool(profile.get("custom_sizes")),
        "qualities": list(profile.get("quality") or ()),
        "sizeSep": profile.get("size_sep", "x"),
    }


def normalize_image_size(profile, size):
    """按档案统一尺寸分隔符；不支持自定义尺寸时回落到档案默认值。"""
    raw = (size or "").strip().lower().replace("×", "x")
    sep = profile.get("size_sep", "x")
    s = raw.replace("*", "x") if sep == "x" else raw.replace("x", "*")
    if s == "auto" and profile.get("allow_auto", True):
        return s
    allowed = profile.get("sizes") or ()
    if allowed and s not in allowed and not profile.get("custom_sizes"):
        return profile["default_size"]
    return s or profile["default_size"]


def resolve_image_quality(profile, quality):
    """画质不在档案支持列表内时返回空串（即不发送该参数）。"""
    q = (quality or "").strip().lower()
    return q if q in (profile.get("quality") or ()) else ""


def _endpoint_unsupported(message):
    """仅端点不存在、参数不支持或方法不支持的错误可降级。"""
    m = (message or "").lower()
    if any(
        token in m
        for token in ("invalid value", "unknown model", "model not found", "model_not_found")
    ):
        return False
    tokens = (
        "404", "endpoint not found", "route not found", "not found",
        "unsupported", "not support", "unknown parameter", "unrecognized",
        "unexpected", "extra fields", "extra_forbidden", "method not allowed",
    )
    return any(t in m for t in tokens)


MODEL_PROBE_TTL = 24 * 3600


def probe_model_shutdown(cfg=None, force=False):
    """官方推荐的模型下线监控：GET /models 读 shutdown_date，结果缓存 24 小时。"""
    cfg = image_config(cfg)
    model = (cfg.get("imageModel") or "").strip()
    base = cfg["baseUrl"].rstrip("/")
    probe_key = base + "|" + model
    cache_dir = os.path.join(ROOT, "data", "gen")
    os.makedirs(cache_dir, exist_ok=True)
    cache_path = os.path.join(cache_dir, "model_probe.json")
    cached = {}
    if os.path.isfile(cache_path):
        try:
            with open(cache_path, "r", encoding="utf-8") as f:
                cached = json.load(f) or {}
        except Exception:
            cached = {}
    entry = (cached.get("models") or {}).get(probe_key)
    now = time.time()
    if entry and not force and now - float(cached.get("checkedAt") or 0) < MODEL_PROBE_TTL:
        return entry
    try:
        data = _get_json(base + "/models", cfg["apiKey"])
    except LLMError as e:
        if entry:
            return entry  # 探测失败时沿用旧结果，不阻塞出图
        return {"checked": False, "error": str(e)[:200], "checkedAt": int(now)}
    dates = {
        str(m.get("id")): str(m.get("shutdown_date") or "")
        for m in (data.get("data") or [])
        if isinstance(m, dict)
    }
    entry = {"checked": True, "shutdownDate": dates.get(model, ""), "checkedAt": int(now)}
    cached.setdefault("models", {})[probe_key] = entry
    cached["checkedAt"] = int(now)
    try:
        with open(cache_path, "w", encoding="utf-8") as f:
            json.dump(cached, f, ensure_ascii=False, indent=2)
    except Exception:
        pass
    return entry


def model_lifecycle_warning(model, entry):
    """把 /models 探测到的 shutdown_date 转成用户可读警告。"""
    if not entry or not entry.get("checked"):
        return ""
    date = (entry.get("shutdownDate") or "").strip()
    if not date:
        return ""
    if date <= time.strftime("%Y-%m-%d"):
        return "官方 /models 显示 %s 已于 %s 下线，请改用 gpt-image-2.6-sunburst / flare。" % (model, date)
    return "官方 /models 显示 %s 将于 %s 下线，建议迁移到 gpt-image-2.6-sunburst / flare。" % (model, date)


# ---------------------------------------------------------------- 配置读写


def load_config():
    cfg = {
        "connectionMode": "shared",
        "baseUrl": "https://api.openai.com/v1",
        "apiKey": "",
        "chatModel": "gpt-4o-mini",
        "imageBaseUrl": "https://api.openai.com/v1",
        "imageApiKey": "",
        "imageModel": DEFAULT_IMAGE_MODEL,
        "imageSize": "1024x1024",
        "imageQuality": "",
    }
    if os.path.exists(CONFIG_PATH):
        try:
            with open(CONFIG_PATH, "r", encoding="utf-8") as f:
                cfg.update(json.load(f) or {})
        except Exception:
            pass
    # 兼容旧版单服务配置：图像字段缺省时沿用原地址与 Key。
    cfg["baseUrl"] = str(cfg.get("baseUrl") or "").strip()
    cfg["apiKey"] = str(cfg.get("apiKey") or "").strip()
    cfg["imageBaseUrl"] = str(cfg.get("imageBaseUrl") or cfg["baseUrl"]).strip()
    cfg["imageApiKey"] = str(cfg.get("imageApiKey") or cfg["apiKey"]).strip()
    cfg["connectionMode"] = "separate" if cfg.get("connectionMode") == "separate" else "shared"
    return cfg


def chat_config(cfg=None):
    """文本调用只使用文本服务的地址、Key 和模型。"""
    cfg = cfg or load_config()
    return {
        "baseUrl": (cfg.get("baseUrl") or "").rstrip("/"),
        "apiKey": cfg.get("apiKey") or "",
        "chatModel": cfg.get("chatModel") or "",
    }


def image_config(cfg=None):
    """图像调用独立寻址；统一模式只是把同一份连接参数复用给图像。"""
    cfg = cfg or load_config()
    return {
        "baseUrl": (cfg.get("imageBaseUrl") or cfg.get("baseUrl") or "").rstrip("/"),
        "apiKey": cfg.get("imageApiKey") or cfg.get("apiKey") or "",
        "imageModel": cfg.get("imageModel") or DEFAULT_IMAGE_MODEL,
        "imageSize": cfg.get("imageSize") or "1024x1024",
        "imageQuality": cfg.get("imageQuality") or "",
    }


def config_status(cfg=None):
    """公开给前端的连接状态，不包含任何 API Key。"""
    cfg = cfg or load_config()
    text = chat_config(cfg)
    image = image_config(cfg)
    profile = image_profile(image["imageModel"], image["baseUrl"])
    has_text_key = bool(text["baseUrl"] and text["apiKey"] and text["chatModel"])
    has_image_key = bool(image["baseUrl"] and image["apiKey"] and image["imageModel"])
    return {
        "connectionMode": cfg.get("connectionMode", "shared"),
        "baseUrl": text["baseUrl"],
        "chatModel": text["chatModel"],
        "imageBaseUrl": image["baseUrl"],
        "imageModel": image["imageModel"],
        "imageSize": image["imageSize"],
        "imageQuality": image["imageQuality"],
        "hasTextKey": has_text_key,
        "hasImageKey": has_image_key,
        "hasKey": has_text_key,
        "imageReady": has_image_key,
        "imageOptions": image_options(profile),
        "imageModelWarning": image_model_warning(image["imageModel"]),
    }


def save_config(cfg):
    with open(CONFIG_PATH, "w", encoding="utf-8") as f:
        json.dump(cfg, f, ensure_ascii=False, indent=2)


# ---------------------------------------------------------------- LLM 调用


class LLMError(Exception):
    pass


def _post_json(url, payload, api_key, timeout=180):
    data = json.dumps(payload).encode("utf-8")
    req = urllib.request.Request(url, data=data, method="POST")
    req.add_header("Content-Type", "application/json")
    req.add_header("Authorization", "Bearer " + api_key)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            return json.loads(resp.read().decode("utf-8", "replace"))
    except urllib.error.HTTPError as e:
        body = e.read().decode("utf-8", "replace")[:600]
        raise LLMError("接口返回 %s：%s" % (e.code, body))
    except urllib.error.URLError as e:
        raise LLMError("网络不可达：%s" % e.reason)


def _get_json(url, api_key, timeout=30):
    req = urllib.request.Request(url, method="GET")
    req.add_header("Authorization", "Bearer " + api_key)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            return json.loads(resp.read().decode("utf-8", "replace"))
    except urllib.error.HTTPError as e:
        body = e.read().decode("utf-8", "replace")[:400]
        raise LLMError("接口返回 %s：%s" % (e.code, body))
    except urllib.error.URLError as e:
        raise LLMError("网络不可达：%s" % e.reason)


def _post_multipart(url, fields, files, api_key, timeout=300):
    """multipart/form-data，用于 /images/edits 这类带参考图的接口。"""
    import uuid

    boundary = "----StoryCanvas" + uuid.uuid4().hex
    buf = []
    for name, value in fields.items():
        buf.append(
            (
                '--%s\r\nContent-Disposition: form-data; name="%s"\r\n\r\n%s\r\n'
                % (boundary, name, value)
            ).encode("utf-8")
        )
    for name, filename, blob in files:
        buf.append(
            (
                '--%s\r\nContent-Disposition: form-data; name="%s"; filename="%s"\r\n'
                "Content-Type: image/png\r\n\r\n" % (boundary, name, filename)
            ).encode("utf-8")
        )
        buf.append(blob)
        buf.append(b"\r\n")
    buf.append(("--%s--\r\n" % boundary).encode("utf-8"))
    body = b"".join(buf)

    req = urllib.request.Request(url, data=body, method="POST")
    req.add_header("Content-Type", "multipart/form-data; boundary=" + boundary)
    req.add_header("Authorization", "Bearer " + api_key)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            return json.loads(resp.read().decode("utf-8", "replace"))
    except urllib.error.HTTPError as e:
        detail = e.read().decode("utf-8", "replace")[:400]
        raise LLMError("参考图接口返回 %s：%s" % (e.code, detail))
    except urllib.error.URLError as e:
        raise LLMError("网络不可达：%s" % e.reason)


def chat(messages, cfg=None, temperature=0.8, json_mode=True, max_tokens=2600):
    cfg = chat_config(cfg)
    if not cfg.get("apiKey"):
        raise LLMError("尚未配置文本服务 API Key")
    url = cfg["baseUrl"].rstrip("/") + "/chat/completions"
    payload = {
        "model": cfg.get("chatModel"),
        "messages": messages,
        "temperature": temperature,
        "max_tokens": max_tokens,
    }
    if json_mode:
        payload["response_format"] = {"type": "json_object"}
    # 火山方舟 Agent Plan 的模型默认开启深度思考，思考会耗尽 max_tokens 导致正文为空、
    # JSON 解析失败。对 Ark 端点显式关闭思考，保证剧本/对白稳定产出（其他服务商不受影响）。
    if "volces.com" in cfg["baseUrl"]:
        payload["thinking"] = {"type": "disabled"}
    data = _post_json(url, payload, cfg["apiKey"])
    try:
        return data["choices"][0]["message"]["content"]
    except (KeyError, IndexError):
        raise LLMError("模型返回结构异常：" + json.dumps(data, ensure_ascii=False)[:400])


def extract_json(text):
    if not text:
        raise LLMError("模型返回为空")
    text = text.strip()
    text = re.sub(r"^```(?:json)?", "", text).strip()
    text = re.sub(r"```$", "", text).strip()
    try:
        return json.loads(text)
    except Exception:
        pass
    start = text.find("{")
    end = text.rfind("}")
    if start >= 0 and end > start:
        try:
            return json.loads(text[start:end + 1])
        except Exception:
            pass
    raise LLMError("无法解析模型返回的 JSON：" + text[:300])


# ---------------------------------------------------------------- 提示词编译器


def compile_character_lock(ch):
    """把角色设定卡冻结成一段逐字复用的描述——这是全项目一致性的唯一来源。"""
    bits = []
    if ch.get("name"):
        bits.append(ch["name"] if not ch.get("role") else "%s (%s)" % (ch["name"], ch["role"]))
    for key in ("age", "face", "hair", "outfit", "prop"):
        val = (ch.get(key) or "").strip().rstrip(",")
        if val:
            bits.append(val)
    visual = ", ".join(bits).strip()
    palette = ch.get("palette") or ""
    if palette:
        visual += " | color scheme: " + palette
    return "[LOCKED CHARACTER] " + visual


VALID_REFERENCE_KINDS = ("face", "full", "threeQuarter")


def _current_character_names(story, panel):
    present = panel.get("characters")
    if isinstance(present, list) and present:
        return {str(name) for name in present if str(name).strip()}
    return {str(character.get("name")) for character in (story.get("characters") or []) if character.get("name")}


def _valid_panel_reference_ids(story, panel):
    requested = []
    seen = set()
    for value in panel.get("referenceIds") or []:
        ref_id = str(value).strip()
        if ref_id and ref_id not in seen:
            requested.append(ref_id)
            seen.add(ref_id)
    current_names = _current_character_names(story, panel)
    valid = set()
    for character in story.get("characters") or []:
        if str(character.get("name")) not in current_names:
            continue
        for ref in character.get("referenceImages") or []:
            if isinstance(ref, dict) and ref.get("locked") is True and ref.get("id"):
                valid.add(str(ref["id"]))
    return [ref_id for ref_id in requested if ref_id in valid]


def _reference_ids_for_character(story, panel, character):
    valid = set(_valid_panel_reference_ids(story, panel))
    refs = character.get("referenceImages") or []
    return [str(ref["id"]) for ref in refs if isinstance(ref, dict) and ref.get("locked") is True and ref.get("id") in valid]


def _compile_character_prompt(story, panel, character):
    ref_ids = _reference_ids_for_character(story, panel, character)
    if ref_ids:
        name = str(character.get("name") or "character")
        role = (" (%s)" % character["role"]) if character.get("role") else ""
        return "[REFERENCE-LOCKED CHARACTER] %s%s; preserve identity from reference image IDs %s." % (
            name, role, ", ".join(ref_ids)
        )
    return compile_character_lock(character)


ROLE_HINTS = {
    "setup": "establish who, where, and what is missing",
    "escalation": "raise the cost or obstacle",
    "turn": "reveal or reverse what the reader assumed",
    "payoff": "show the consequence or leave a hook",
}

SHOT_HINTS = {
    "wide": "wide establishing shot",
    "medium": "medium shot",
    "close-up": "close-up",
    "insert": "insert detail shot",
}


def infer_shot_scale(camera):
    text = (camera or "").lower()
    if any(k in text for k in ("insert", "macro", "detail")):
        return "insert"
    if "close" in text:
        return "close-up"
    if any(k in text for k in ("wide", "establish", "long shot", "full shot")):
        return "wide"
    return "medium"


def normalize_panel_meta(story, panel, pos):
    """补齐四格结构字段与跨页连续状态；不覆盖用户给出的合法值。"""
    if pos <= PANEL_COUNT and panel.get("role") not in PANEL_ROLES:
        panel["role"] = PANEL_ROLES[pos - 1]
    if panel.get("shotScale") not in SHOT_SCALES:
        panel["shotScale"] = infer_shot_scale(panel.get("camera")) or "wide"
    if panel.get("angle") not in CAMERA_ANGLES:
        panel["angle"] = "eye"
    if panel.get("negativeSpace") not in NEGATIVE_SPACES:
        panel["negativeSpace"] = NEGATIVE_SPACES[(pos - 1) % len(NEGATIVE_SPACES)]
    if not (panel.get("focus") or "").strip():
        panel["focus"] = (panel.get("beat") or panel.get("action") or "").strip()
    try:
        # 四格默认拼在同一页（上下四格整页展示），不再按格独立分页。
        page_index = int(panel.get("pageIndex") or 1)
    except (TypeError, ValueError):
        page_index = 1
    panel["pageIndex"] = max(1, page_index)
    continuity = panel.get("continuity")
    if not isinstance(continuity, dict):
        continuity = {}
    continuity.setdefault("screenDirection", "ltr")
    continuity.setdefault("locationState", "")
    continuity.setdefault("timeState", "")
    if not isinstance(continuity.get("propStates"), list):
        continuity["propStates"] = []
    panel["continuity"] = continuity
    if not isinstance(panel.get("characterStates"), list):
        panel["characterStates"] = []
    if not isinstance(panel.get("referenceIds"), list):
        panel["referenceIds"] = []
    return panel


def compile_panel_prompt(story, panel, with_cards=True, style_key=None):
    """Prompt Contract v3：结构 + 焦点 + 连续状态 + 角色锁。"""
    style_key = style_key or story.get("style") or "japanese"
    style_en = STYLE_PRESETS.get(style_key, STYLE_PRESETS["japanese"])['en']
    parts = [style_en + "."]
    idx = panel.get("index") or 1
    page_index = panel.get("pageIndex") or idx
    total = max(PANEL_COUNT, idx)
    parts.append("Single comic panel %d of %d, page %s." % (idx, total, page_index))

    role = panel.get("role")
    if role in ROLE_HINTS:
        parts.append("Narrative role: %s — %s." % (role, ROLE_HINTS[role]))
    shot = panel.get("shotScale") or infer_shot_scale(panel.get("camera"))
    if shot in SHOT_HINTS:
        parts.append("Shot scale: %s." % SHOT_HINTS[shot])
    if panel.get("angle"):
        parts.append("Camera angle: %s." % str(panel["angle"]).strip().rstrip("."))
    if panel.get("camera"):
        parts.append("Camera: %s." % panel["camera"].strip().rstrip("."))
    if panel.get("focus"):
        parts.append("Single focus: %s." % str(panel["focus"]).strip().rstrip("."))

    scene_bits = [x.strip().rstrip(".") for x in (panel.get("scene"), panel.get("action")) if x]
    if scene_bits:
        parts.append("; ".join(scene_bits) + ".")

    continuity = panel.get("continuity") or {}
    if isinstance(continuity, dict):
        state_bits = []
        if continuity.get("screenDirection"):
            state_bits.append("screen direction %s" % continuity["screenDirection"])
        if continuity.get("locationState"):
            state_bits.append("location state %s" % continuity["locationState"])
        if continuity.get("timeState"):
            state_bits.append("time state %s" % continuity["timeState"])
        prop_bits = []
        for prop in continuity.get("propStates") or []:
            if isinstance(prop, dict) and (prop.get("name") or prop.get("state")):
                prop_bits.append("%s=%s" % (prop.get("name", "prop"), prop.get("state", "")))
        if prop_bits:
            state_bits.append("props " + ", ".join(prop_bits))
        if state_bits:
            parts.append("Structured continuity state: %s." % "; ".join(state_bits))

    character_states = panel.get("characterStates") or []
    state_bits = []
    for state in character_states:
        if not isinstance(state, dict) or not state.get("name"):
            continue
        values = []
        for key in ("position", "gaze", "pose", "expression", "state"):
            if state.get(key):
                values.append("%s=%s" % (key, state[key]))
        if values:
            state_bits.append("%s (%s)" % (state["name"], ", ".join(values)))
    if state_bits:
        parts.append("Character continuity states: %s." % "; ".join(state_bits))

    reference_ids = _valid_panel_reference_ids(story, panel)
    if reference_ids:
        parts.append("Reference images in use: %s." % ", ".join(reference_ids))

    prev = None
    for other in _ordered_panels(story):
        if other.get("index") == idx - 1:
            prev = other
            break
    if prev and (prev.get("beat") or prev.get("action")):
        parts.append(
            "Previous panel ended with %s; preserve screen direction, outfit state, and prop placement."
            % (prev.get("beat") or prev.get("action"))
        )

    chars = story.get("characters") or []
    if with_cards and chars:
        present = panel.get("characters") or [c.get("name") for c in chars]
        picked = [c for c in chars if c.get("name") in present] or chars
        if present:
            parts.append("On stage: %s." % ", ".join(str(x) for x in present))
        for c in picked:
            parts.append(_compile_character_prompt(story, panel, c))
        if reference_ids:
            parts.append("Use supplied reference images for identity and preserve all unreferenced details from the character cards.")
        else:
            parts.append(
                "All locked characters must look exactly identical to their locked description "
                "in every panel: same face, same hairstyle, same outfit, same age, same body type, "
                "same color scheme. Do not redesign them."
            )
    else:
        parts.append("Depict the characters described by the scene; keep it simple and readable.")

    parts.append("One clear focal subject, readable silhouette, at most three background details.")
    corner = panel.get("negativeSpace") or "top-left"
    parts.append(
        "Reserve a clean, unlettered %s area for a speech balloon; keep faces and key props out of that corner."
        % corner.replace("-", " ")
    )
    parts.append("Render no letters, no speech balloons, no panel borders, and no watermark.")
    return " ".join(p for p in parts if p)


def _ordered_panels(story):
    panels = list(story.get("panels") or [])
    panels.extend((story.get("_branchDone") or {}).get("panels") or [])
    return panels


def iter_story_panels(story):
    """主线分镜 + 已选定分支的续写分镜，统一遍历。"""
    for panel in story.get("panels") or []:
        yield panel
    for panel in (story.get("_branchDone") or {}).get("panels") or []:
        yield panel


def recompute_prompts(story, mark_stale=False):
    """按当前设定卡与风格，重算全部画面的提示词（改卡后一键生效）。

    mark_stale=True 时，已出图且提示词变化的格子标记 _stale，
    供前端提示"待重画"，旧图保留。
    """
    for panel in iter_story_panels(story):
        old = panel.get("imagePrompt")
        new = compile_panel_prompt(
            story, panel, story.get("withCards", True), story.get("style")
        )
        panel["imagePrompt"] = new
        if mark_stale and panel.get("image") and old and old != new:
            panel["_stale"] = True
    return story


def rebuild_summary(story):
    """滚动剧情摘要：每格一句，作为跨轮次的长期记忆。"""
    lines = []
    for p in story.get("panels") or []:
        beat = (p.get("beat") or p.get("action") or "").strip()
        if beat:
            lines.append("%d. %s" % (p.get("index", 0), beat))
    story["summary"] = "；".join(lines)
    return story


def recompute_story(story):
    """剧本编辑后统一补齐结构字段、重建摘要与全部提示词（含已选分支）。"""
    _normalize_character_assets(story)
    for pos, panel in enumerate(iter_story_panels(story), start=1):
        normalize_panel_meta(story, panel, panel.get("index") or pos)
    rebuild_summary(story)
    return recompute_prompts(story, mark_stale=True)


def build_control_story(story):
    """同剧本对照组：只关闭角色卡，场景/动作/镜头/对白与主线完全一致。"""
    control = copy.deepcopy(story)
    control["id"] = "%s_nocard" % (story.get("id") or "story")
    control["withCards"] = False
    control["characters"] = []
    control["_controlOf"] = story.get("id")
    control.pop("_branchDone", None)
    control.pop("_demo", None)
    for panel in control.get("panels") or []:
        for key in ("image", "_anchored", "_stale", "_error"):
            panel.pop(key, None)
        panel["_state"] = "idle"
    rebuild_summary(control)
    recompute_prompts(control)
    return control


# ---------------------------------------------------------------- 生成流程

SYSTEM_PLAN = """你是资深漫画编剧兼分镜师。用户给一个故事主题，你要产出一份可直接绘制的短篇漫画设定。
只输出 JSON，不要任何解释文字。严格遵循这个结构：
{
  "title": "作品名（中文，6-12字）",
  "logline": "一句话故事梗概（中文，40字内）",
  "tone": "整体基调（中文，10字内）",
  "characters": [
    {
      "name": "角色名",
      "role": "主角/配角/对立方",
      "age": "年龄或年龄段（英文短语）",
      "face": "面部特征（英文短语，含五官、肤色、神态）",
      "hair": "发型发色（英文短语）",
      "outfit": "服装（英文短语，含材质与主色）",
      "prop": "标志性道具（英文短语，可为空）",
      "palette": "该角色主色板，3个英文色名",
      "personality": "性格（中文，15字内）",
      "want": "该角色想要什么（中文，12字内）"
    }
  ],
  "panels": [
    {
      "index": 1,
      "role": "setup|escalation|turn|payoff（四格依次各出现一次）",
      "shotScale": "wide|medium|close-up|insert",
      "angle": "eye|high|low|overhead",
      "focus": "这一格唯一的视觉焦点（英文，15词内）",
      "negativeSpace": "top-left|top-right|bottom-left|bottom-right（留给气泡的干净角）",
      "beat": "这一格的剧情动作（中文，25字内）",
      "scene": "英文场景描述，含地点、时间、光线、背景细节（40词内）",
      "action": "英文画面主体动作与构图（30词内）",
      "camera": "英文镜头语言，如 wide shot, low angle, close-up on hands",
      "characters": ["出现在本格的角色名，最多 2 个"],
      "dialogue": [{"speaker": "角色名或旁白", "text": "对白（中文，20字内）", "bubble": "speech|thought|narration|shout"}],
      "sfx": "拟声词（中文，可为空）"
    }
  ],
  "branches": [
    {"id": "a", "label": "分支选项文案（中文，12字内，以角色的抉择或行动开头）", "intent": "选择后剧情走向（中文，25字内）"},
    {"id": "b", "label": "另一个分支选项文案", "intent": "另一个走向"}
  ]
}
硬性要求：
- panels 必须正好 %d 格：p1 起（谁/在哪/缺什么）、p2 承（升级阻碍）、p3 转（揭示或反转）、p4 合/钩（后果或选择）。
- role 依次为 setup、escalation、turn、payoff；shotScale 四格至少 2 种，p3 优先 close-up 或 insert。
- 每格只写一个焦点、一个主动作；同格主要角色最多 2 个；没有出场的角色不要写进 characters。
- dialogue 每格 0-2 条，全篇不超过 7 条；每泡不超过 20 个汉字；narration 只在第 1 格用。
- negativeSpace 是留给气泡的角落，画面主体与脸不要放在那里。
- characters 最多 3 个，每人描述必须具体到可复现（不要出现"普通""漂亮"这类空词）。
- 所有英文描述字段只写英文，不要中文。
""" % PANEL_COUNT

BRANCH_SYSTEM = """你是漫画分镜师，负责给已有故事续写一个分支。
只输出 JSON，结构如下：
{
  "panels": [
    {"index": 5, "role": "escalation|turn|payoff 之一", "shotScale": "wide|medium|close-up|insert",
     "angle": "eye|high|low|overhead", "focus": "英文视觉焦点(15词内)",
     "negativeSpace": "top-left|top-right|bottom-left|bottom-right",
     "beat": "中文剧情动作", "scene": "英文场景", "action": "英文动作", "camera": "英文镜头",
     "characters": ["角色名"], "dialogue": [{"speaker": "角色名", "text": "对白", "bubble": "speech"}], "sfx": ""},
    {"index": 6, "beat": "...", "scene": "...", "action": "...", "camera": "...", "characters": [], "dialogue": [], "sfx": ""}
  ],
  "ending": "这个分支的结局一句话（中文，20字内）"
}
硬性要求：严格延续给定的角色设定卡与既有剧情摘要，人物外观、关系、动机不得更改；正好 2 格。
"""


def plan_story(theme, style_key="japanese", with_cards=True, extra="", cfg=None):
    style_label = STYLE_PRESETS.get(style_key, STYLE_PRESETS["japanese"])["label"]
    user = "故事主题：%s\n画风：%s\n" % (theme, style_label)
    if extra:
        user += "额外要求：%s\n" % extra
    if not with_cards:
        user += "（本次为对照组实验，不需要输出 characters 字段的细节，可省略。）\n"
    raw = chat(
        [
            {"role": "system", "content": SYSTEM_PLAN},
            {"role": "user", "content": user},
        ],
        cfg=cfg,
        temperature=0.9,
    )
    story = extract_json(raw)
    return normalize_story(story, theme, style_key, with_cards)


def _normalize_character_assets(story):
    characters = story.get("characters")
    if not isinstance(characters, list):
        story["characters"] = []
        return story
    used_ids = set()
    for character in characters:
        if not isinstance(character, dict):
            continue
        refs = character.get("referenceImages")
        if not isinstance(refs, list):
            character["referenceImages"] = []
            continue
        normalized_refs = []
        for ref in refs:
            if not isinstance(ref, dict):
                raise ValueError("角色参考图条目必须是对象")
            kind = str(ref.get("kind") or "face").strip()
            if kind not in VALID_REFERENCE_KINDS:
                raise ValueError("非法角色参考图类型：%s" % kind)
            ref["kind"] = kind
            ref.setdefault("url", "")
            raw_id = str(ref.get("id") or "").strip()
            if not raw_id:
                stem = "%s-%s" % (character.get("name") or "character", kind)
                raw_id = stem
                suffix = 2
                while raw_id in used_ids:
                    raw_id = "%s-%d" % (stem, suffix)
                    suffix += 1
            elif raw_id in used_ids:
                raise ValueError("角色参考图 ID 重复：%s" % raw_id)
            ref["id"] = raw_id
            ref["locked"] = ref.get("locked") is True
            used_ids.add(raw_id)
            normalized_refs.append(ref)
        character["referenceImages"] = normalized_refs
    return story

def normalize_story(story, theme, style_key, with_cards):
    story.setdefault("characters", [])
    story.setdefault("panels", [])
    story.setdefault("branches", [])
    if not isinstance(story.get("characters"), list):
        story["characters"] = []
    if not isinstance(story.get("panels"), list):
        story["panels"] = []
    if not isinstance(story.get("branches"), list):
        story["branches"] = []
    story["theme"] = theme
    story["style"] = style_key
    story["withCards"] = bool(with_cards)
    story["id"] = str(story.get("id") or abs(hash(theme + style_key + str(with_cards))) % 10 ** 8)
    _normalize_character_assets(story)
    for i, p in enumerate(story["panels"], start=1):
        if not isinstance(p, dict):
            continue
        p["index"] = i
        p.setdefault("dialogue", [])
        p.setdefault("characters", [])
        p.setdefault("sfx", "")
        normalize_panel_meta(story, p, i)
    for i, b in enumerate(story["branches"][:3]):
        if isinstance(b, dict):
            b.setdefault("id", chr(97 + i))
    rebuild_summary(story)
    recompute_prompts(story)
    return story


def validate_story(story):
    """P0 质量闸门：结构错误阻止绘制，预算/风格问题只警告。"""
    errors = []
    warnings = []
    panels = story.get("panels") or []

    def add(bucket, code, message, panel=None):
        item = {"code": code, "message": message}
        if panel is not None:
            item["panel"] = panel
        bucket.append(item)

    if len(panels) != PANEL_COUNT:
        add(errors, "E_PANEL_COUNT", "必须正好 %d 格，当前 %d 格。" % (PANEL_COUNT, len(panels)))
    else:
        roles = [p.get("role") for p in panels]
        if roles != list(PANEL_ROLES):
            add(
                errors,
                "E_ROLE_SEQUENCE",
                "叙事角色必须是 起/承/转/合（setup→escalation→turn→payoff），当前为 %s。"
                % " / ".join(str(x) for x in roles),
            )

    char_names = {c.get("name") for c in (story.get("characters") or [])}
    reference_owners = {}
    for character in story.get("characters") or []:
        owner = str(character.get("name") or "")
        for ref in character.get("referenceImages") or []:
            if not isinstance(ref, dict) or not ref.get("id"):
                continue
            ref_id = str(ref["id"]).strip()
            reference_owners.setdefault(ref_id, []).append(owner)
    duplicate_reference_ids = sorted(
        ref_id for ref_id, owners in reference_owners.items() if len(owners) > 1
    )
    for ref_id in duplicate_reference_ids:
        add(errors, "E_REFERENCE_ID_DUPLICATE", "角色参考图 ID 重复：%s。" % ref_id)
    with_cards = bool(story.get("withCards", True))
    total_bubbles = 0
    total_chars = 0
    total_sfx = 0
    shots = []

    for p in panels:
        idx = p.get("index")
        dialogue = p.get("dialogue") or []
        spoken = [d for d in dialogue if str(d.get("text") or "").strip()]
        bubbles = len(spoken)
        chars = sum(len(str(d.get("text") or "")) for d in spoken)
        total_bubbles += bubbles
        total_chars += chars
        total_sfx += 1 if (p.get("sfx") or "").strip() else 0
        shots.append((p.get("shotScale"), p.get("angle")))
        if len(spoken) != len(dialogue):
            add(warnings, "W_EMPTY_DIALOGUE", "第 %s 格有空对白行，绘制时会忽略。" % idx, idx)

        if bubbles > 3:
            add(errors, "E_BUBBLES_HARD", "第 %s 格有 %d 个气泡，硬上限 3。" % (idx, bubbles), idx)
        elif bubbles > 2:
            add(warnings, "W_BUBBLES", "第 %s 格有 %d 个气泡，目标 ≤2。" % (idx, bubbles), idx)
        for d in spoken:
            n = len(str(d.get("text") or ""))
            if n > 30:
                add(errors, "E_BUBBLE_LEN_HARD", "第 %s 格单泡 %d 字，硬上限 30。" % (idx, n), idx)
            elif n > 20:
                add(warnings, "W_BUBBLE_LEN", "第 %s 格单泡 %d 字，目标 ≤20。" % (idx, n), idx)
            if idx != 1 and d.get("bubble") == "narration":
                add(warnings, "W_NARRATION", "第 %s 格使用了旁白；旁白只建议放第 1 格。" % idx, idx)
        if chars > 80:
            add(errors, "E_PANEL_CHARS_HARD", "第 %s 格对白共 %d 字，硬上限 80。" % (idx, chars), idx)
        elif chars > 40:
            add(warnings, "W_PANEL_CHARS", "第 %s 格对白共 %d 字，目标 ≤40。" % (idx, chars), idx)

        present = [str(x) for x in (p.get("characters") or [])]
        if with_cards:
            unknown = [x for x in present if x not in char_names]
            if unknown:
                add(errors, "E_UNKNOWN_CHARACTER", "第 %s 格出现设定卡外的角色：%s。" % (idx, "、".join(unknown)), idx)
        requested_reference_ids = [str(x).strip() for x in (p.get("referenceIds") or []) if str(x).strip()]
        current_names = set(present) if present else {str(name) for name in char_names}
        for ref_id in requested_reference_ids:
            owners = reference_owners.get(ref_id)
            if not owners:
                add(errors, "E_REFERENCE_ID_UNKNOWN", "第 %s 格引用了不存在的参考图：%s。" % (idx, ref_id), idx)
            elif not current_names.intersection(owners):
                add(errors, "E_REFERENCE_ID_CHARACTER", "第 %s 格引用了非出场角色的参考图：%s。" % (idx, ref_id), idx)
        if len(present) > 3:
            add(errors, "E_CHAR_HARD", "第 %s 格有 %d 个角色，硬上限 3。" % (idx, len(present)), idx)
        elif len(present) > 2:
            add(warnings, "W_CHAR_COUNT", "第 %s 格有 %d 个角色，建议 ≤2。" % (idx, len(present)), idx)
        if not (p.get("focus") or "").strip():
            add(warnings, "W_FOCUS", "第 %s 格缺少单一焦点。" % idx, idx)
        if p.get("negativeSpace") not in NEGATIVE_SPACES:
            add(warnings, "W_NEGATIVE_SPACE", "第 %s 格留白角无效。" % idx, idx)

    if total_bubbles > 12:
        add(errors, "E_DIALOGUE_TOTAL_HARD", "全篇 %d 个气泡，硬上限 12。" % total_bubbles)
    elif total_bubbles > 7:
        add(warnings, "W_DIALOGUE_TOTAL", "全篇 %d 个气泡，目标 ≤7。" % total_bubbles)
    if total_sfx > 2:
        add(warnings, "W_SFX", "全篇 %d 个拟声词，目标 ≤2。" % total_sfx)

    distinct_shots = {s for s, _ in shots if s}
    if len(panels) == PANEL_COUNT and len(distinct_shots) < 2:
        add(warnings, "W_SHOT_VARIETY", "四格只有 %d 种景别，目标 ≥2。" % len(distinct_shots))
    for i in range(len(shots) - 2):
        if len(shots) >= i + 3 and shots[i] == shots[i + 1] == shots[i + 2]:
            add(warnings, "W_SAME_SHOT", "连续 3 格景别与角度相同。", i + 1)
            break

    return {
        "ok": not errors,
        "errors": errors,
        "warnings": warnings,
        "stats": {
            "panels": len(panels),
            "bubbles": total_bubbles,
            "dialogueChars": total_chars,
            "sfx": total_sfx,
            "shotScales": [s for s, _ in shots],
            "distinctShotScales": len(distinct_shots),
        },
    }
    return story


def plan_branch(story, branch, cfg=None):
    chars_desc = "\n".join(
        "%s（%s）：%s" % (c.get("name"), c.get("role", ""), compile_character_lock(c))
        for c in story.get("characters", [])
    ) or "（本作无角色设定卡）"
    user = "作品：%s\n基调：%s\n画风：%s\n既有剧情摘要：%s\n角色设定卡（不得改动）：\n%s\n\n观众选择了分支：%s\n走向意图：%s\n请续写第 5、6 格。" % (
        story.get("title"),
        story.get("tone", ""),
        STYLE_PRESETS.get(story.get("style"), STYLE_PRESETS["japanese"])["label"],
        story.get("summary", ""),
        chars_desc,
        branch.get("label"),
        branch.get("intent", ""),
    )
    raw = chat(
        [
            {"role": "system", "content": BRANCH_SYSTEM},
            {"role": "user", "content": user},
        ],
        cfg=cfg,
        temperature=0.9,
    )
    data = extract_json(raw)
    panels = data.get("panels") or []
    story["style"] = story.get("style") or "japanese"
    for i, p in enumerate(panels, start=5):
        p["index"] = i
        p.setdefault("dialogue", [])
        p.setdefault("characters", [])
        p.setdefault("sfx", "")
        normalize_panel_meta(story, p, i)
        p["imagePrompt"] = compile_panel_prompt(
            story, p, story.get("withCards", True), story.get("style")
        )
    return {"panels": panels, "ending": data.get("ending", "")}


# ---------------------------------------------------------------- 图像生成


def build_image_prompt(story, panel):
    return panel.get("imagePrompt") or compile_panel_prompt(
        story, panel, story.get("withCards", True), story.get("style")
    )


def generate_image(
    prompt,
    out_name,
    cfg=None,
    ref_path=None,
    ref_paths=None,
    return_details=False,
    reference_urls=None,
):
    """调用图像接口生成一格漫画并记录实际参考图元数据。"""
    cfg = image_config(cfg)
    if not cfg.get("apiKey"):
        raise LLMError("尚未配置图像服务 API Key")
    base = cfg["baseUrl"].rstrip("/")
    model = cfg.get("imageModel") or DEFAULT_IMAGE_MODEL
    profile = image_profile(model, base)
    raw_size = (cfg.get("imageSize") or "").strip()
    size = normalize_image_size(profile, raw_size)
    quality = resolve_image_quality(profile, cfg.get("imageQuality"))
    notes = []
    if raw_size.lower() != size.lower():
        notes.append("尺寸 %s → %s（%s 档案）" % (raw_size or "空", size, profile["family"]))

    common = {"model": model, "prompt": prompt, "size": size}
    if quality:
        common["quality"] = quality

    requested_paths = list(ref_paths or [])
    if not requested_paths and ref_path:
        requested_paths = [ref_path]
    requested_urls = list(reference_urls or [])
    references = []
    for index, path in enumerate(requested_paths):
        if path and os.path.isfile(path):
            with open(path, "rb") as f:
                identifier = requested_urls[index] if index < len(requested_urls) else os.path.basename(path)
                references.append((path, f.read(), identifier))
    ref_blobs = [blob for _, blob, _ in references]
    ref_identifiers = [identifier for _, _, identifier in references]
    ref_hashes = [hashlib.sha256(blob).hexdigest() for blob in ref_blobs]
    ref_records = [
        {"url": identifier, "sha256": digest}
        for identifier, digest in zip(ref_identifiers, ref_hashes)
    ]

    key_src = json.dumps(
        {
            "provider": base,
            "model": model,
            "size": size,
            "quality": quality,
            "prompt": prompt,
            "references": ref_records,
        },
        ensure_ascii=False,
        sort_keys=True,
    )
    cache_key = hashlib.sha256(key_src.encode("utf-8")).hexdigest()[:20]
    cache_dir = os.path.join(ROOT, "data", "gen", "cache")
    os.makedirs(cache_dir, exist_ok=True)
    png_path = os.path.join(cache_dir, cache_key + ".png")
    meta_path = os.path.join(cache_dir, cache_key + ".json")
    rel_path = "/data/gen/cache/" + cache_key + ".png"

    def result(cached, anchored, references_used, result_notes):
        details = {
            "url": rel_path,
            "anchored": anchored,
            "cached": cached,
            "referencesUsed": list(references_used),
            "notes": list(result_notes),
        }
        if return_details:
            return details
        return rel_path, anchored, cached

    if os.path.isfile(png_path):
        meta = {}
        if os.path.isfile(meta_path):
            try:
                with open(meta_path, "r", encoding="utf-8") as f:
                    meta = json.load(f) or {}
            except Exception:
                meta = {}
        cached_references = meta.get("referencesUsed")
        if isinstance(cached_references, int):
            cached_references = ref_identifiers[:cached_references]
        elif not isinstance(cached_references, list):
            cached_references = []
        cached_notes = meta.get("notes")
        if not isinstance(cached_notes, list):
            cached_notes = []
        return result(bool(meta.get("cached", True)), bool(meta.get("anchored")), cached_references, cached_notes)

    started = time.time()
    data = None
    anchored = False
    references_used = []
    if ref_blobs:
        attempts = []
        if profile.get("edits") == "json":
            payload = dict(
                common,
                n=1,
                images=[
                    {"image_url": "data:image/png;base64," + base64.b64encode(blob).decode("ascii")}
                    for blob in ref_blobs
                ],
            )
            if profile.get("input_fidelity"):
                payload["input_fidelity"] = profile["input_fidelity"]
            attempts.append(("json", payload))
        if profile.get("edits") is not None:
            if len(ref_blobs) > 1:
                notes.append("当前 multipart 参考图接口只支持单图，已降级使用第一张参考图")
            fields = {k: str(v) for k, v in common.items()}
            fields["n"] = "1"
            attempts.append(("multipart", fields))
        elif len(ref_blobs) > 1:
            notes.append("当前图像服务不支持参考图编辑，已回退到文生图，未使用参考图")
        for kind, arg in attempts:
            try:
                if kind == "json":
                    data = _post_json(
                        base + "/images/edits", arg, cfg["apiKey"], timeout=300
                    )
                    references_used = list(ref_identifiers)
                else:
                    data = _post_multipart(
                        base + "/images/edits",
                        arg,
                        [("image", os.path.basename(references[0][0]), ref_blobs[0])],
                        cfg["apiKey"],
                    )
                    references_used = ref_identifiers[:1]
                anchored = True
                break
            except LLMError as e:
                if not _endpoint_unsupported(str(e)):
                    raise
                notes.append("edits(%s) 不支持：%s" % (kind, str(e)[:120]))
                data = None

    if data is None:
        payload = dict(common, n=1)
        fmt = profile.get("response_format")
        if fmt:
            try:
                data = _post_json(
                    base + "/images/generations",
                    dict(payload, response_format=fmt),
                    cfg["apiKey"],
                    timeout=300,
                )
            except LLMError as e:
                if not (profile.get("retry_without_format") and _endpoint_unsupported(str(e))):
                    raise
                notes.append("response_format 不支持，改用默认返回")
                data = None
        if data is None:
            data = _post_json(base + "/images/generations", payload, cfg["apiKey"], timeout=300)
        if ref_blobs:
            notes.append("当前图像服务未使用参考图，已回退到文生图")

    item = (data.get("data") or [{}])[0]
    if item.get("b64_json"):
        with open(png_path, "wb") as f:
            f.write(base64.b64decode(item["b64_json"]))
    elif item.get("url"):
        req = urllib.request.Request(item["url"])
        with urllib.request.urlopen(req, timeout=300) as resp, open(png_path, "wb") as f:
            f.write(resp.read())
    else:
        raise LLMError("图像接口未返回图片：" + json.dumps(data, ensure_ascii=False)[:300])

    meta = {
        "cacheKey": cache_key,
        "name": out_name,
        "provider": base,
        "model": model,
        "profile": profile["family"],
        "size": size,
        "quality": quality,
        "prompt": prompt,
        "ref": ref_identifiers[0] if ref_identifiers else "",
        "refSha256": ref_hashes[0] if ref_hashes else "",
        "refs": ref_identifiers,
        "refSha256s": ref_hashes,
        "references": ref_records,
        "referencesUsed": references_used,
        "anchored": anchored,
        "notes": notes,
        "createdAt": time.strftime("%Y-%m-%d %H:%M:%S"),
        "elapsedMs": int((time.time() - started) * 1000),
    }
    with open(meta_path, "w", encoding="utf-8") as f:
        json.dump(meta, f, ensure_ascii=False, indent=2)
    return result(False, anchored, references_used, notes)
