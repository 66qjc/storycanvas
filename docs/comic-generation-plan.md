# StoryCanvas 漫画质量提升实施路线

> 依据：`docs/research-good-comic.md`（创作规则与评分表）、`docs/research-ai-comic.md`（AI 生成能力与一致性）。
> 日期：2026-11-29。P0 已落地，P1 的角色参考资产、多参考图、跨页连续状态和页面级工作台已完成可验证 MVP；模型内部机制与真实能力探测仍按条件启用。

## 0. 结论

**可以落实，但不是"换一个更强的模型"就能解决。** 在「Python 标准库后端 + OpenAI 兼容图像 API + 原生 JS」约束下，收益排序是：

1. **输入契约**：剧本结构、提示词、角色卡、对白预算——成本最低，直接决定图能不能读。
2. **输出所有权**：版式、气泡、文字、导出由代码负责——模型不擅长且不该负责的部分。
3. **视觉一致性**：角色参考套件、多参考图、视觉 QA——收益中高，但依赖 provider 能力，必须探测与 A/B。
4. **模型内部机制**：StoryDiffusion / DiffSensei / LoRA / ControlNet / bbox 控制——当前约束内**不可行**。

已核实的一手事实：OpenAI 官方 deprecations 页写明 `gpt-image-1` 已于 **2026-10-23 shutdown**；本项目已把默认图像模型改为 `gpt-image-2.6-sunburst`，并在设置/接口中对过期模型给出警告。来源：[OpenAI Deprecations](https://developers.openai.com/api/docs/deprecations)。


### 0.1 实施状态（2026-11-29）
 
| 项 | 状态 | 落地位置 |
| --- | --- | --- |
| P0-1 schema + 校验 | 已完成 | `SYSTEM_PLAN`、`normalize_panel_meta()`、`validate_story()`；接口返回 `quality` |
| P0-1 UI 拦截 | 已完成 | 质量面板；`errors` 阻止「确认并绘制」，`warnings` 仅提示 |
| P0-2 Prompt Contract | 已完成 | `compile_panel_prompt()`：正向留白、焦点、景别/角度、连续状态和角色绑定 |
| P0-3 默认模型 + 错误分类 | 已完成 | 默认模型、过期警告；仅端点/参数不支持时降级 |
| P0-4 缓存 + 元数据 | 已完成 | 缓存 key 包含参考图集合；sidecar 记录实际使用列表和 notes |
| P0-5 气泡版式 | 已完成 | `negativeSpace` 四角槽、对白预算和前端文字层 |
| P1-1 角色参考资产 | MVP 已完成 | `referenceImages`、锁定语义、`referenceIds` 绑定和 `/api/draw` 的 `refUrls` |
| P1-2 跨页连续状态 | MVP 已完成 | `pageIndex`、`continuity`、`characterStates`、`propStates` 和页面级生成按钮 |
| P1-3 多参考图适配 | MVP 已完成 | OpenAI JSON edits 多图；单图服务返回实际降级结果 |
| P1-4 能力探测 | 暂缓 | 需要用户显式触发真实 API 调用，避免无意产生费用 |

验收记录：
- `python -m unittest discover -s tests -v`：26 项离线回归全部通过，覆盖字段迁移、连续状态、角色参考绑定、多参考图缓存、路径安全、非法 URL、错误分类和服务降级。
- `python -m py_compile storycanvas.py server.py tests/test_storycanvas.py` 与 `node --check web/app.js` 通过。
- 本地 HTTP 入口返回首页和 `/api/demo`；浏览器检查确认离线演示显示页面分组、4 格完成状态、2 张角色卡和编辑态的分格参考图 ID 字段。

## 1. 可验收的质量目标

| 维度 | 目标 | 依据 |
| --- | --- | --- |
| 结构 | 正好 4 格；p1 起 / p2 承 / p3 转 / p4 合或钩 | 四格实验与赛事规范（Osaka 2014；Kitakyushu） |
| 阅读顺序 | 中文 LTR、上到下；同作品不混用；无阻断/重叠歧义 | Cohn 2013；Cohn & Campbell 2015 |
| 镜头 | 4 格至少 2 种景别；p3 用特写/插入；连续 3 格同景别+同角度警告 | McCloud 2006 |
| 信息量 | 每格 1 主体 + 1 主动作；≤3 个背景细节 | Foulsham 2016；McCloud |
| 对白 | ≤2 泡/格（硬上限 3）；≤20 汉字/泡；≤40/格；全篇 ≤7 条 | WEBTOON 手册 + 项目规范 |
| 留白 | 气泡不盖脸/关键道具；构图为气泡预留干净角 | Eisner；Klein；Blambot |
| 文字层 | 对白/旁白/标题/页码不进图；SFX ≤1/格、≤2/篇 | OpenAI 文档 + DiffSensei |
| 角色 | 5 锚点：脸/眼、发型、服装剪影+主色、道具、色板；同格主要角色 ≤2 | WEBTOON；DreamStory；DiffSensei |
| 评估 | 12 项 0–2 分，≥20/24 且无 0 分；图中文字/气泡盖脸/≥2 锚点漂移一票否决 | `research-good-comic.md` §5.4 |

## 2. 现状差距（已对照代码）

| 现状 | 差距 | 对应改动 |
| --- | --- | --- |
| `SYSTEM_PLAN` 只规定 4 格与对白数量 | 没有 `panelRole`、`shotScale`、`angle`、`focus`、`negativeSpace`、角色位置/视线 | 扩展 schema + 服务端校验 |
| `compile_panel_prompt()` 风格锁+角色锁+镜头+场景 | 无构图分区、无连续性字段；否定式措辞为主 | Prompt Contract v2 |
| 气泡固定 3 个角落（`bubbleStyle`） | 无尾巴指向、无碰撞检测、无留白角联动 | 结构化气泡槽 + tail + 预算校验 |
| 默认 `gpt-image-1` | 已 shutdown；无 `/models` 守卫 | 改默认值 + 模型守卫 |
| `generate_image()` 对 edits 任意错误都回退 | 401/429/超时也会被吞，可能重复计费 | 错误分类 + 能力探测 |
| 只有第 1 格参考图 | 单参考图易带姿态/背景污染；无角色三视图 | 角色参考套件 + 多图 edits |
| 无缓存、无元数据 | 不可复现、无法做 A/B | 缓存 + sidecar JSON |
| 有 JSON 导出，无页面导出 | 缺最终交付物 | Canvas 2× PNG |

## 3. 分阶段实施

### P0 质量契约与守卫（建议先做）

**P0-1 剧本 schema v2 + 校验器**
- `SYSTEM_PLAN` 每格新增：`role`（setup/escalation/turn/payoff）、`shotScale`、`angle`、`focus`、`negativeSpace`、`charactersOnStage`（含位置/视线/表情）。
- 服务端 `validate_story()`：4 格；role 各一次；≥2 景别；每格对白 ≤2 泡、每泡 ≤20 字、全篇 ≤7；narration 仅 p1；同格主要角色 ≤2；SFX ≤2。
- UI 在「确认并绘制」前显示检查结果：error 阻止，warning 需确认。
- 验收：不合规剧本无法直接进入绘制；提示语指出具体格与规则。

**P0-2 Prompt Contract v2**
- 正向措辞替代否定式：`leave clean unlettered negative space in the upper-left for a speech balloon` 代替堆叠 `no text/no bubbles`。
- 参考图在场时缩短身份锁；无参考图时用完整锁。
- 增加连续性字段：上一格结束状态、屏幕方向、角色位置/视线/表情。
- 提示词长度上限与冲突检测（角色名必须存在于角色卡）。
- 验收：12 个故事 A/B 中图内文字/边框出现率下降；prompt 长度可控。

**P0-3 模型守卫 + 图像能力探测**
- 默认图像模型改为 `gpt-image-2.6-sunburst`（或 `-flare`）；README/config 同步。
- `/api/test` 增加图像端点探测：edits 是否支持、多图字段名、mask、`input_fidelity`、size、`n`、响应格式。
- 错误分类：仅「端点不存在/参数不支持」回退文生图；401/429/超时直接报错。
- `GET /models` 若有 `shutdown_date` 则优先使用。
- 验收：`gpt-image-1` 在花钱前给出可操作错误；探测结果缓存，不重复烧钱。

**P0-4 出图缓存 + 元数据**
- key = `sha256(规范化 prompt + 参考图哈希 + 模型 + size + quality)`。
- 命中缓存直接复用并标记 `cached`；每张 PNG 旁写同名 JSON（prompt/模型/参考图/时间/延迟/能力开关/评分占位）。
- 验收：同参数第二次请求 0 次出图；每张图可追溯。

**P0-5 气泡版式 v1**
- 每格结构化 `balloonSlots`（左上/右上/左下/右下 + 尾部目标角色）；不再固定 3 个位置。
- 对白 ≤2 泡；按阅读顺序排序；tail 指向说话者；不盖脸由 `negativeSpace` 约束 + 人工检查。
- 字号 24–32px @1024；对比度 ≥4.5:1。
- 验收：320px 宽无溢出；气泡不互相遮挡；顺序与对白数组一致。

### P1 角色一致性与视觉 QA

**P1-1 角色参考套件**
- 每角色生成 2–3 张：正面半身、全身正面、3/4；统一浅灰背景、无文字、与漫画同风格；`n=2` 候选人工冻结。
- 能力探测支持多图则传 2–3 张；否则退回单张；再否则纯文本锁。
- 风险：套件自身不一致、风格污染、服务只支持 1 图。

**P1-2 锚点策略 A/B**
- 三种：首格 / 角色套件 / 两者都传；每次只改一个变量。
- 记录身份/姿态多样性/失败率/调用数；用缓存与元数据支撑。

**P1-3 视觉 QA（可选）**
- 支持图像输入的 chat 模型，一次喂 4 格 + 角色卡 + beat，输出结构化问题清单。
- 只做"显然错了"的拦截，人工确认；VLM 有幻觉与位置偏差。
- 验收：与人工评分校准后再用于放行。

### P2 交付与体验

- 版式模板（4-koma / 2×2 / 1+3 / 3+1）+ `readingOrder`。
- Canvas 2× PNG 导出：标题、分隔、气泡、页码；与 DOM 共用布局数据。
- 局部修复（mask inpainting）、并发出图、aHash 近似重复检测。
- 透明背景合成、原生 Gemini/Ideogram 适配器：条件性，非当前约束。

## 4. 不做清单（当前约束内）

- 本地运行 StoryDiffusion / DiffSensei / DreamStory / StoryGen / Make-A-Story。
- LoRA / DreamBooth / IP-Adapter / ControlNet 训练或加载。
- 一次 API 调用精确控制多角色 bbox、姿态、遮挡。
- 整页多格 + 可读对白 + 正确阅读顺序一次生成。
- 像素级身份一致承诺；真实人物/版权角色复刻。
- 本地计算 FID / CLIP / DINO / OCR 等指标。

## 5. 需要先探测的外部能力

1. `/images/edits` 是否支持多图；字段名是 `image` / `image[]` / `images`。
2. 是否支持 mask、`input_fidelity`、任意尺寸、`n>1`、`/models` 的 `shutdown_date`。
3. chat 端点是否支持图像输入（VLM QA）。
4. 探测本身会产生调用费用，必须由用户显式触发，不自动执行。

## 6. 建议顺序

`P0-1/2/5`（创作质量，不花额外出图）→ `P0-3/4`（省钱与可复现）→ `P1-1`（一致性，需 API 预算）→ `P1-2/3` → `P2`。

**最小可交付版本**：P0-1 + P0-2 + P0-5 + P0-3 的模型默认值修正。它不增加出图次数，却能同时改善剧本结构、提示词可控性和文字层可读性。
