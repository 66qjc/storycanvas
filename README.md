# StoryCanvas · AI 互动漫画工坊

期末项目（方向：创意生成 / 第 10 号课题）。输入一个故事主题，产出 4 格漫画、对白，以及一条可选剧情分支。

## 跑起来

双击 `启动.bat`，浏览器会自动打开 http://127.0.0.1:8777/

没装 Python 的话先装 Python 3.9+（勾选 Add to PATH）。零第三方依赖，不用 pip install。

## 两种模式

- **离线演示**：没有 API Key 时默认进入。内置两个短故事（《最后一班地铁》《第七次日落》），图片是预生成的，可以完整走完"分镜 → 分支 → 对比"。
- **在线生成**：点右上角「接入模型」，填 Base URL / API Key / 文本模型 / 图像模型，按模型自动给出可用尺寸与画质，点「测试连通」通过即可真跑。

支持任何 OpenAI 兼容接口：

| 服务 | Base URL | 文本模型 | 图像模型 |
| --- | --- | --- | --- |
| OpenAI | `https://api.openai.com/v1` | `gpt-4o-mini` | `gpt-image-2.6-sunburst`（或 `-flare`） |
| DeepSeek（仅文本） | `https://api.deepseek.com/v1` | `deepseek-chat` | 需另配图像服务 |
| 智谱 | `https://open.bigmodel.cn/api/paas/v4` | `glm-4-flash` | `cogview-4` / `glm-image` |
| 通义（DashScope 兼容） | `https://dashscope.aliyuncs.com/compatible-mode/v1` | `qwen-plus` | `wanx2.1-t2i-turbo` |

Key 只写在本机 `config.json`，不上传。

### 图像模型接入方式（2026-11-29 官方文档核对）

不同服务商的图像接口并不等价，本项目用**能力档案**（`IMAGE_MODEL_PROFILES`）把差异集中管理，不再用"失败就重试"碰运气：

- **OpenAI GPT Image**：`/images/generations` 与 `/images/edits`。GPT Image 恒返回 `b64_json`，`response_format` 已是 legacy 参数，不再发送；`edits` 最新 body 为 JSON（`images: [{image_url}]`，最多 16 张），旧网关仍保留 multipart 回退；`gpt-image-2.x` 支持任意 `WIDTHxHEIGHT`（16 的倍数，1:3–3:1），`2.5/2.6` 画质多 `xhigh/max`；`gpt-image-2` 起参考图恒为高保真，省略 `input_fidelity`。
- **智谱**：仅 `images/generations`，返回 `url`，`quality` 为 `standard/hd`，没有参考图端点 → 直接跳过 edits。
- **DashScope 兼容模式**：仅 `generations`，尺寸用 `*` 分隔（自动归一），不支持参考图。
- **降级链**：JSON edits → multipart edits → 文生图；只有 404 / unsupported / unknown parameter 这类"端点或参数不支持"才降级，401/429/超时直接报错，避免重复计费。
- **模型下线守卫**：静态过期名单 + 「测试连通」时调用官方 `GET /v1/models` 读取 `shutdown_date`（缓存 24h），过期/临期模型在弹窗里给出迁移建议。
- **缓存**：key 包含 provider + 模型 + 尺寸 + 画质 + prompt + 参考图哈希，改画质不会误命中旧图。

## 核心机制（对应课题的"自主创新"）

1. **角色设定卡与参考资产**：LLM 产出角色的面部 / 发型 / 服装 / 道具 / 色板。角色参考图以 `referenceImages` 保存并由 `referenceIds` 绑定到具体分格，只有锁定资产才进入参考提示词。
2. **跨页连续生成**：每格带有 `pageIndex`、结构化 `continuity`、`characterStates` 和 `propStates`。工作台按页分组，按页顺序逐格生成，上一格或绑定的参考图进入下一格。
3. **多参考图与可观测降级**：支持 `refUrls`，OpenAI JSON edits 按顺序发送多张参考图。服务不支持编辑时明确返回实际使用的参考图列表和 `notes`，不会把未使用的参考图报告为已使用。
4. **滚动剧情摘要**：每格一句话累积成摘要，续写分支时只喂「摘要 + 设定卡」，不喂全部历史，避免上下文膨胀后情节失忆。
5. **提示词编译器**：风格锁 + 角色锁 + 景别/角度 + 单一焦点 + 留白角 + 上一格连续性，统一组装；界面上点每格的 `prompt` 可以看编译结果。
6. **质量闸门**：生成/重算后逐格检查四格结构、气泡预算、角色白名单、参考图绑定与镜头多样性；`error` 阻止绘制，`warning` 提示但放行。
7. **出图缓存**：按 provider + 模型 + 尺寸 + prompt + 参考图哈希缓存到 `data/gen/cache/`，同名 JSON 记录实际使用参考图、降级说明、耗时和是否锚定。

## 目录

```
server.py            本地服务器 + 模型代理（标准库，无依赖）
storycanvas.py       提示词编译器 / LLM 调度 / 出图 / 对照组构建
web/                 前端（原生 JS，无构建）
data/demo.json       离线演示数据
data/images/         演示用漫画图片
tools/build_demo.py  用同一套编译器重建演示数据
config.example.json  配置模板（复制成 config.json）
tests/               离线回归测试（标准库 unittest）

## 创作流程（先改剧本，再出图）

1. 输入主题点「生成分镜」，先得到**可编辑的剧本**：作品名、梗概、角色设定卡、每格的叙事角色/景别/角度/留白角/剧情/场景/动作/镜头/出场角色/对白，对白可增删。
2. 「保存并重算」按当前剧本重算剧情摘要与全部画面提示词；同时刷新质量检查。已出图且提示词变化的格子标记「待重画」，旧图保留。
3. 「确认并绘制」先跑质量检查：有 `error` 时停留编辑态并标红具体格；只有 `warning` 则继续。绘制只覆盖未出图/待重画的格子。
4. 修改对白只影响文字层；修改角色或画面描述才会触发重算。空对白行会被忽略并给出警告。

接口一览：`/api/plan` 编排剧本，`/api/recompute` 重算摘要、连续状态、提示词与质量，`/api/draw` 单格出图并接受 `refUrls`（兼容旧 `refUrl`），返回实际 `referencesUsed`、`notes`、`cached` 和 `anchored`，`/api/control` 构建同剧本对照组，`/api/branch` 续写分支。`plan`/`recompute`/`control` 均返回 `quality` 报告。

## 对照实验（有 / 无角色设定卡）

- **离线演示**：故事一内置预生成的两组图（标注「预生成演示」）；故事二目前**没有**预生成的无卡对照组，需在线生成。
- **在线同剧本对照**：主线画完后点「生成对照组（同剧本）」——复制主线剧本、只关闭角色卡，场景/动作/镜头/对白与主线逐字一致，仅提示词中不含角色锁，也不使用参考图。生成 4 格后自动进入左右对比。
- 修改剧本会使已生成的对照组失效，需要重新生成。
- 解读结果时注意：一致性来自提示词约束与首格参考图，不是模型层面的保证；对照组与实验组使用相同模型、画风、尺寸与对白。

## 研究与实施路线

- [什么是好的漫画](docs/research-good-comic.md)：叙事/分镜/构图/气泡的可执行规则与 12 项评分表。
- [AI 漫画生成能力边界](docs/research-ai-comic.md)：角色一致性技术谱系、模型能力核实、可落地与不可行清单。
- [质量提升实施路线](docs/comic-generation-plan.md)：按 P0/P1/P2 排序的改动、验收与风险。

## 测试

```bash
python -m unittest discover -s tests -v
```

测试全部离线：校验器、字段归一化、分支、缓存命中与 edits 错误分类，不会调用真实模型或产生费用。
