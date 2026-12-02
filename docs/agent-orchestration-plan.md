# StoryCanvas 可验证 MVP 中控执行计划

## 0. 文档用途与执行边界

本计划供中控模型直接派发任务使用。目标是把现有四格 StoryCanvas 升级为支持角色视觉资产、多参考图和跨页连续状态的可验证 MVP，同时保留旧故事、旧 `story.panels` 入口和旧 `/api/draw` 调用方式。

当前基线来自以下文件。

| 文件 | 当前职责 | 本轮使用方式 |
| --- | --- | --- |
| `storycanvas.py` | 故事归一化、提示词编译、质量校验、图像生成、缓存与 sidecar | 后端核心唯一写入者 |
| `server.py` | `/api/*` 路由和请求适配 | API 适配唯一写入者 |
| `tests/test_storycanvas.py` | 标准库离线回归测试 | 测试唯一写入者 |
| `web/` | 原生 JS 页面 | 只读审查，当前约束下不写入 |
| `docs/agent-orchestration-plan.md` | 本次中控计划 | 本任务唯一修改的文档 |
| `docs/comic-generation-plan.md` | 已有质量路线和评分依据 | 只读参考 |

本轮实施遵守以下边界。

- 中控拥有派发、合并、冲突裁决和最终验收权。
- 每个源码文件只分配一个写入模型。其他模型只能读取并提交意见。
- 后端写入范围固定为 `storycanvas.py`、`server.py` 和 `tests/` 中直接对应后端契约的测试。
- 前端模型可以读取 `web/` 并提交接口适配清单，当前任务不授权修改 `web/`。
- 不修改 README、已有研究文档或其他数据文件。
- 所有测试使用假网络响应和临时目录，不调用真实文本模型、图像模型或下载真实图片。
- 新字段全部可选，旧故事进入任意正常入口时自动归一化。

## 0.1 实际完成状态

本计划已经执行到统一验收阶段。后端契约、路径安全、参考图降级、缓存 sidecar 和服务器层回归测试已完成；`web/` 已接入角色参考资产展示、分格参考图绑定、`pageIndex` 页面分组和按页生成入口。原文中的“前端只读”是任务启动时的写入边界，已由中控在后续阶段按计划解除。

最终验证使用假 Provider 和临时目录，不调用真实模型。浏览器离线演示确认页面分组、角色卡和编辑态参考图字段可见。

## 1. 中控启动时的工作台

中控先建立一份任务台账，台账可以存在中控上下文中，不要求写入仓库。每项记录以下字段。

| 字段 | 要求 |
| --- | --- |
| 任务编号 | `SC-MVP-01` 形式，稳定且唯一 |
| 阶段 | `contract`、`backend`、`api`、`tests`、`frontend-audit`、`review` 或 `defense` |
| 文件所有者 | 明确到单一模型和具体文件 |
| 输入版本 | 任务派发时的工作区快照或提交标识 |
| 允许写入 | 文件路径白名单，禁止使用“相关文件”等模糊范围 |
| 交接产物 | 修改摘要、契约差异、测试新增项、已知风险 |
| gate 状态 | `未开始`、`通过`、`退回`、`阻塞` |
| 退回次数 | 每次退回必须附失败证据和下一步修复动作 |

中控派发前检查工作区是否存在未登记修改。存在时把这些修改记入基线，不把它们覆盖或归因给本轮模型。

## 2. 统一数据契约

### 2.1 故事根对象

现有 `story.panels` 是唯一必需的分格主入口。`pages` 可以作为补充索引，页面渲染和旧 API 都不得依赖其存在。

```json
{
  "id": "story-id",
  "title": "作品名",
  "theme": "故事主题",
  "style": "japanese",
  "withCards": true,
  "characters": [],
  "panels": [],
  "pages": [],
  "summary": "滚动剧情摘要",
  "branches": []
}
```

归一化规则如下。

1. 缺少 `characters`、`panels`、`branches` 时分别补为空数组。
2. 缺少 `withCards` 时沿用现有默认值 `true`。
3. 每个主线分格按数组顺序补齐 `index`。已有合法 `index` 只在现有函数的迁移边界内处理，不能改变旧分格顺序。
4. 缺少 `pages` 时可以保留缺省。需要页面信息的逻辑从 `panel.pageIndex` 推导默认页面，不要求旧数据先生成 `pages`。
5. 旧故事的已有字段、旧的 `imagePrompt`、旧的 `image` 和旧分支字段必须继续可读。
6. 归一化必须幂等。对同一个对象连续调用两次，第二次不能继续改变业务字段或生成新的随机标识。

### 2.2 角色视觉资产

角色对象沿用已有角色设定字段，新增可选的 `referenceImages`。

```json
{
  "name": "小蓝",
  "role": "主角",
  "age": "20",
  "face": "blue eyes",
  "hair": "short blue hair",
  "outfit": "yellow raincoat",
  "prop": "red umbrella",
  "palette": "blue, yellow, red",
  "referenceImages": [
    {
      "id": "小蓝-face",
      "url": "/data/gen/refs/xiaolan-face.png",
      "kind": "face",
      "locked": true
    },
    {
      "id": "小蓝-full",
      "url": "/data/gen/refs/xiaolan-full.png",
      "kind": "full",
      "locked": true
    },
    {
      "id": "小蓝-threeQuarter",
      "url": "/data/gen/refs/xiaolan-three-quarter.png",
      "kind": "threeQuarter",
      "locked": false
    }
  ]
}
```

归一化和校验要求如下。

- 缺少 `referenceImages` 时补空数组，旧角色字段不变。
- 参考图条目至少保留 `id`、`url`、`kind`、`locked` 四个可观察字段。缺少 `locked` 时按 `false` 处理。
- `kind` 只接受 `face`、`full`、`threeQuarter`。未知值产生确定性质量错误或警告，具体严重级别由现有校验约定决定。
- `id` 在故事范围内必须唯一。重复 ID 不得静默合并。
- `locked=true` 的资产进入提示词选择和参考图选择。没有锁定资产时继续使用文本角色锁。
- 角色参考图不会被复制进测试仓库。测试使用临时 PNG 字节和临时路径。

### 2.3 页面和分格

分格仍然存放在 `story.panels` 中。页面字段只增加信息，不改变旧入口。

```json
{
  "index": 1,
  "pageIndex": 1,
  "role": "setup",
  "shotScale": "wide",
  "angle": "eye",
  "focus": "a lonely bus stop",
  "scene": "rainy street at dusk",
  "action": "she waits alone",
  "characters": ["小蓝"],
  "continuity": {
    "screenDirection": "ltr",
    "locationState": "雨中的公交站",
    "timeState": "黄昏",
    "propStates": [
      {"name": "红伞", "state": "撑开，位于角色右手"}
    ]
  },
  "characterStates": [
    {
      "name": "小蓝",
      "position": "left",
      "gaze": "toward the timetable",
      "pose": "standing",
      "expression": "anxious",
      "state": "holding the red umbrella"
    }
  ],
  "referenceIds": ["小蓝-face", "小蓝-full"]
}
```

默认和兼容规则如下。

- `pageIndex` 缺失时按 `1` 补齐。若已有页面分组信息，优先使用明确的页面值。
- `continuity` 缺失时补对象，内部字段缺失时补空字符串或空数组，不覆盖已有合法内容。
- `screenDirection` 建议使用 `ltr` 或 `rtl`，旧故事缺失时使用 `ltr`。
- `characterStates` 和 `referenceIds` 缺失时补空数组。旧的 `characters` 数组继续作为出场角色白名单。
- `characterStates[].position` 建议使用 `left`、`right`、`center`、`background`。未知位置保留原值并进入校验结果，不得导致旧故事无法加载。
- 分支分格沿用现有 `index` 从 5 开始的机制，同时继承前一格的连续状态。分支不存在连续字段时仍能生成提示词。
- `pages` 若被提供，只作为页面索引或渲染辅助。任何后端核心函数都必须能只依赖 `panels` 工作。

### 2.4 提示词编译契约

`compile_panel_prompt()` 是提示词唯一编译入口。后续模型不得在 `server.py` 或测试中复制一套拼接逻辑。

提示词按以下顺序编译，具体英文句式复用现有风格锁和角色锁。

1. 风格锁和分格编号。
2. 叙事角色、景别、机位、镜头、单一焦点。
3. 场景和动作。
4. 上一格摘要以及当前 `continuity` 的屏幕方向、地点、时间和道具状态。
5. 当前 `characterStates` 的位置、视线、姿态、表情和状态。
6. 角色锁和出场角色。
7. 当前 `referenceIds` 对应资产的稳定描述或参考图选择信息。
8. 留白角和无文字图像约束。

同一字段在同一提示词中只出现一次权威表达。参考图 URL 不直接拼进绘图提示词，参考图通过生成接口传递。缺失新字段时，编译结果仍应与旧字段语义一致。

### 2.5 `/api/draw` 请求与响应

旧调用继续有效。

```json
{
  "story": {"panels": []},
  "panel": {"index": 1},
  "refUrl": "/data/gen/refs/first.png"
}
```

多参考图调用使用 `refUrls`。

```json
{
  "story": {"characters": [], "panels": []},
  "panel": {
    "index": 2,
    "referenceIds": ["小蓝-face", "小蓝-full"]
  },
  "refUrls": [
    "/data/gen/refs/xiaolan-face.png",
    "/data/gen/refs/xiaolan-full.png"
  ]
}
```

适配规则如下。

- `refUrl` 为非空字符串时转成单元素参考列表。
- `refUrls` 为字符串数组时按输入顺序去除空值。相同 URL 只保留一次。
- 同时出现两者时，`refUrls` 为主值，`refUrl` 只有在列表为空时作为兼容回退。
- 非 `/data/` 路径、越界路径或不存在文件必须沿用现有安全路径和错误分类，不得把任意本地路径传入图像生成器。
- OpenAI JSON edits 请求使用 `images` 数组，每个元素携带一个参考文件。参考图数量由服务能力档案限制。
- 第三方仅支持单图时只发送归一化列表第一张，并在响应的 `notes` 或 `referenceNote` 中明确说明降级原因和实际使用的 URL。`referencesUsed` 返回实际传给服务的参考图标识或 URL 列表。
- 鉴权错误、限流错误、超时和网络错误继续抛出结构化错误，不得被“单图降级”吞掉。
- 响应必须继续包含 `url`、`prompt`、`anchored`、`cached`。允许增加 `referencesUsed`、`notes` 或 `referenceNote`。

### 2.6 缓存与 sidecar 契约

缓存 key 必须同时包含以下规范化内容。

```json
{
  "provider": "http://fake/v1",
  "model": "model-name",
  "size": "1024x1024",
  "quality": "",
  "prompt": "compiled prompt",
  "references": [
    {"url": "/data/ref-a.png", "sha256": "..."},
    {"url": "/data/ref-b.png", "sha256": "..."}
  ]
}
```

参考图顺序属于请求语义，除非实现明确规定排序，否则不得把不同顺序压成同一个 key。sidecar 至少记录 `references`、`referencesUsed`、`anchored`、`notes`、`prompt`、模型、尺寸、画质、创建时间和耗时。单参考旧缓存可以继续读取，无法证明参考图集合相同的旧缓存不能误命中新请求。

## 3. 阶段顺序、角色与交接

阶段按依赖顺序执行。没有通过当前 gate 时，中控不得派发依赖阶段。

### 阶段 A  契约冻结

**模型角色**  中控或后端架构模型。

**输入**  本计划、`storycanvas.py`、`server.py`、`tests/test_storycanvas.py`、`docs/comic-generation-plan.md`。

**允许修改**  无源码写入。中控上下文中的任务台账可以更新。

**任务**

- 对照现有函数确认归一化、重算、提示词、缓存和 `/api/draw` 的入口。
- 把本计划第 2 节转成一份字段差异表，标出默认值、旧字段、错误分类和响应字段。
- 标出每个文件的唯一写入者。

**交接产物**

- 契约差异表。
- 文件所有权表。
- 可能影响旧测试的风险列表。

**完成标准**

- 每个新字段都有来源、默认值、读取位置和测试场景。
- 没有两个写入任务声明同一文件。
- 中控能根据差异表判断某个实现是否越过范围。

### 阶段 B  后端模型与生成器

**模型角色**  后端核心实现模型。

**输入**  阶段 A 产物，当前 `storycanvas.py`，现有 profile、错误分类、提示词编译和缓存逻辑。

**允许修改**  只写 `storycanvas.py`。

**任务提示词模板**

```text
你是 StoryCanvas 后端模型负责人。只修改 storycanvas.py。

目标
实现角色 referenceImages、panel.pageIndex、panel.continuity、panel.characterStates、panel.referenceIds 的可选字段迁移，并让 normalize、recompute、compile prompt、generate_image 全链路兼容旧故事。

必须复用
现有 IMAGE_MODEL_PROFILES、错误分类、提示词编译入口、缓存目录和 sidecar 机制。

必须满足
1. 旧 story.panels、旧 ref_path 调用和旧返回值保持兼容。
2. generate_image 接收多个参考文件，OpenAI JSON edits 使用 images 数组。
3. 单图 provider 只取第一张并留下可观察 notes 或等价元数据。
4. 401、429、超时、网络错误继续抛出 LLMError。
5. 多参考图内容和顺序进入缓存 key 与 sidecar。
6. 不调用真实网络，不修改 server.py、web/、README 或 docs/。

提交时报告
修改的函数、迁移默认值、请求 payload 形状、错误分支、缓存字段和潜在兼容风险。
```

**交接产物**

- `storycanvas.py` 修改。
- 函数级变更清单。
- 需要 server 和测试接入的参数签名。
- 未运行真实服务的声明。

**完成标准**

- 旧的单参考调用仍能工作。
- 新字段缺失时归一化、重算和编译 prompt 不抛异常。
- 参考图选择、单图降级和多图 key 都能由确定性测试观测。
- 后端模型没有改动其他文件。

### 阶段 C  HTTP API 适配

**模型角色**  API 适配模型。

**输入**  阶段 B 的参数签名和 `server.py` 现有 `_draw()`、`safe_join()`。

**允许修改** 只写 `server.py`。

**任务提示词模板**

```text
你是 StoryCanvas API 适配负责人。只修改 server.py。

目标
让 /api/draw 同时接受 refUrl 和 refUrls，并把旧请求、多个参考图、参考图安全校验和生成结果元数据接到 storycanvas.generate_image。

必须满足
1. refUrl 非空字符串转成单图列表。
2. refUrls 是主输入，空列表时才回退 refUrl。
3. 所有参考文件经过现有 /data/ 安全路径处理。
4. 响应保留 url、prompt、anchored、cached，并透传 referencesUsed、notes 或 referenceNote。
5. 结构化错误继续沿用当前 API 兜底格式。
6. 不修改 storycanvas.py、web/、README、docs 或测试。

提交时报告
请求归一化规则、路径拒绝行为、响应新增字段、旧客户端兼容点。
```

**交接产物**

- `server.py` 修改。
- 请求到生成器的参数映射表。
- 旧请求和多参考请求各一个 JSON 示例。

**完成标准**

- 旧 `refUrl` 请求不会丢失参考图。
- `refUrls` 多图请求按约定到达生成器。
- 响应字段兼容并能观察降级信息。
- 不存在或越界参考图不会绕过 `safe_join()`。

### 阶段 D  离线测试

**模型角色**  测试模型。

**输入**  阶段 B 和 C 的交接产物、现有 `tests/test_storycanvas.py`。

**允许修改** 只写 `tests/test_storycanvas.py`，必要时才新增 `tests/` 中与后端契约直接相关的测试文件。优先扩展现有测试文件，避免测试分散。

**任务提示词模板**

```text
你是 StoryCanvas 离线测试负责人。只修改 tests/ 中直接覆盖后端契约的测试。

新增确定性测试
1. 旧故事缺少新字段时，normalize/recompute/compile prompt 自动迁移。
2. referenceImages、continuity、characterStates、referenceIds 能进入编译 prompt。
3. /api/draw 的 refUrl 与 refUrls 请求形状都可验证。
4. OpenAI JSON edits 收到 images 数组，多个参考文件均被编码。
5. 单图 profile 只使用第一张，并返回明确降级 note。
6. 参考图集合不同或顺序不同会产生不同缓存 key。
7. sidecar 记录多参考图和实际使用图。
8. 404 或 unsupported 可以降级，401、429、超时和网络错误继续抛出。
9. 不触发真实图像服务，使用 mock、临时目录和固定 PNG 字节。

约束
保持现有测试接口和 unittest 风格。不要修改实现文件、web、README 或 docs。不要在提交前调用真实服务。

提交时报告
每个测试对应的验收条款、mock 的网络入口、未覆盖的边界。
```

**交接产物**

- 新增或调整的离线测试。
- 测试到验收条款的映射。
- 预期失败时的错误代码或异常类型说明。

**完成标准**

- 测试覆盖迁移、多参考请求、缓存区分、sidecar 和错误分类。
- 测试不包含真实 URL、真实 API key 或真实图像调用。
- 测试只修改授权文件。

### 阶段 E  前端契约审查

**模型角色**  前端审查模型。

**输入**  `web/app.js`、`web/index.html`、`web/style.css`、第 2 节契约和后端交接产物。

**允许修改** 无。提交文本报告，不提交 `web/` 代码。

**任务提示词模板**

```text
你是 StoryCanvas 前端契约审查负责人。只读检查 web/，不修改任何文件。

检查
1. 页面是否仍以 story.panels 为主入口。
2. 旧 demo、旧 /api/draw 响应和缺失新字段是否可渲染。
3. 新响应中的 referencesUsed、notes、cached、anchored 是否会被安全忽略或展示。
4. 页面若要展示角色参考图、页面索引、连续状态，列出最小字段消费方案。
5. 列出必须由中控决定的 UI 变更，当前不提交前端补丁。

输出
现状、接口兼容风险、按文件分组的最小后续改动建议、离线演示路径。
```

**交接产物**

- 前端消费字段清单。
- 兼容风险和复现步骤。
- 需要未来授权时的最小改动说明。

**完成标准**

- 读报告即可判断后端 MVP 是否能被现有页面调用。
- 报告没有把前端建议误报为已实现功能。
- 没有写入 `web/`。

### 阶段 F  审查与合并闸门

**模型角色**  只读代码审查模型。

**输入**  所有实现改动、测试改动、阶段交接报告和本计划。

**允许修改** 无。审查模型只提交 findings，中控负责修改派发和合并。

**任务提示词模板**

```text
你是 StoryCanvas 变更审查负责人。只读审查本轮 diff，不修改文件。

按严重性检查
- 旧 story.panels、旧 refUrl、旧返回字段是否兼容。
- normalize、recompute、compile prompt 是否使用同一份字段语义。
- refUrls 是否真的进入 provider payload、缓存 key 和 sidecar。
- 单图降级是否有可观察 note，鉴权、限流、超时是否被错误吞掉。
- 参考路径是否继续受 safe_join 约束。
- pages 是否被错误提升为旧 panels 的替代入口。
- 测试是否只用 mock 且覆盖验收条款。
- 是否有未登记文件修改、重复实现或写入者越权。

输出格式
每条 finding 包含严重性、文件与函数、复现输入、影响、最小修复动作和应回到的阶段。没有 findings 时明确写“通过”，并列出已检查条款。
```

**交接产物**

- 按严重性排序的审查报告。
- 通过的条款列表。
- 需要退回的阶段和唯一修复者。

**完成标准**

- 严重性为阻断的 finding 为零。
- 每条非阻断 finding 都有是否纳入本轮的中控决定。
- 审查模型没有直接改文件。

### 阶段 G  答辩材料

**模型角色**  答辩材料模型。

**输入**  最终 diff、离线测试报告、前端审查报告、人工评分表和不承诺事项。

**允许修改** 无仓库文件。输出交接文本供中控复制到答辩材料。

**任务提示词模板**

```text
你是 StoryCanvas 答辩材料负责人。根据最终实现和测试证据编写一页中文讲解稿。

必须包含
1. 旧四格流程如何保持可用。
2. 角色 referenceImages 如何从角色卡进入分格参考图。
3. continuity、characterStates 如何进入提示词并支撑跨页状态。
4. /api/draw 如何兼容 refUrl、接受 refUrls，并在单图服务上留下降级记录。
5. 缓存 key 和 sidecar 如何支持可复现核验。
6. 离线测试覆盖哪些场景。
7. 明确哪些效果依赖 provider，哪些结果没有承诺。

只陈述最终 diff 和测试实际证明的行为，不把推测写成效果结论。
```

**交接产物**

- 3 分钟演示顺序。
- 关键请求和响应样例。
- 证据与功能点映射。
- 不承诺事项清单。

**完成标准**

- 每个演示结论都能指向代码或离线测试。
- 不声称真实模型效果已经验证。
- 不新增仓库文件。

## 4. 文件所有权与覆盖防护

中控按下表登记写入权。一个文件在一个阶段内只允许一个模型写入。

| 文件 | 写入者 | 其他模型权限 |
| --- | --- | --- |
| `storycanvas.py` | 阶段 B 后端模型 | 读取、审查、提交意见 |
| `server.py` | 阶段 C API 模型 | 读取、审查、提交意见 |
| `tests/test_storycanvas.py` | 阶段 D 测试模型 | 读取、审查、提交意见 |
| 其他 `tests/` 后端契约测试 | 阶段 D 测试模型 | 读取、审查、提交意见 |
| `web/` | 本轮无写入者 | 阶段 E 只读 |
| `docs/agent-orchestration-plan.md` | 当前文档任务的中控 | 其他模型只读 |

交接采用以下顺序。

1. 写入模型先读取当前文件并记录基线。
2. 写入模型只在白名单文件中完成一组完整修改。
3. 写入模型交回修改摘要、函数签名和风险，不继续修改其他模型文件。
4. 中控读取交接产物并检查文件列表，再派发下一阶段。
5. 审查发现问题时，退回给原文件所有者。测试模型不能直接修实现，审查模型不能直接改源码。
6. 同一文件出现两个未登记写入时，暂停后发起该文件的单一整合任务。整合完成前不得继续派发依赖测试。

## 5. Gate、退回与错误处理

### Gate 0  范围 gate

通过条件如下。

- 只有目标文档被修改，或实现阶段仅修改授权文件。
- 没有真实服务调用计划。
- 文件所有权表已经登记。

失败时退回阶段 A，删除派发歧义后重新分配。涉及工作区已有修改时先登记，禁止覆盖。

### Gate 1  契约 gate

通过条件如下。

- 所有新字段有默认值和兼容读取规则。
- `panels` 仍是主入口，`pages` 处于可选地位。
- `refUrl`、`refUrls`、实际 provider 参考图和响应元数据的映射完整。

失败时只退回阶段 A，不让实现模型自行解释未冻结的字段。

### Gate 2  后端 gate

通过条件如下。

- 旧调用签名和旧返回语义保留。
- 多参考图进入 JSON edits、缓存 key 和 sidecar。
- 单图降级有 note，鉴权、限流、超时和网络错误保持可见。
- normalize、recompute、compile prompt 共享同一字段语义。

失败时按函数归属退回阶段 B。若失败来自请求路径解析，则退回阶段 C。

### Gate 3  API gate

通过条件如下。

- 旧 `refUrl` 和新 `refUrls` 都可构造有效生成请求。
- 路径校验、错误响应和旧字段兼容。
- `referencesUsed` 和降级 note 能到达响应或 sidecar。

失败时退回阶段 C，不允许测试模型通过修改 mock 掩盖 API 缺陷。

### Gate 4  测试 gate

通过条件如下。

- 迁移、提示词、请求形状、缓存区分、sidecar、降级和错误分类都有确定性测试。
- 测试没有真实网络依赖。
- 现有旧接口测试保留。

失败时如果断言暴露实现问题，退回 B 或 C。如果只缺测试，留在 D 补齐。测试模型不得降低断言以迎合实现。

### Gate 5  审查 gate

通过条件如下。

- 没有阻断级 finding。
- 所有非阻断 finding 有明确处理决定。
- 文件所有权和范围检查通过。

失败时按照审查报告指定阶段单点退回。修复后重新审查受影响条款，避免全量重复派发。

### Gate 6  最终验收 gate

通过条件如下。

- 第 6 节场景全部有证据。
- 人工评分达到阈值。
- 不承诺事项已在答辩材料中清楚标注。

任何场景缺少证据时，状态为未完成。中控继续派发修复或补测任务，不以文档说明代替行为证据。

## 6. 最终验收场景

所有场景使用假 provider、固定响应和临时目录。中控只在所有实现阶段结束后统一运行测试和验收。

| 编号 | 场景 | 输入 | 必须观察到的结果 |
| --- | --- | --- | --- |
| S1 | 旧故事迁移 | 只有旧 `characters`、旧 `panels`、旧 `refUrl` 语义 | 自动补新字段，旧提示词和四格流程可继续工作 |
| S2 | 角色资产编译 | 角色含 face、full、threeQuarter，分格含 `referenceIds` | 归一化保留资产，提示词包含角色锁和连续状态，缺失资产仍可运行 |
| S3 | 跨页连续性 | 分格含 `pageIndex`、地点、时间、道具和角色状态 | 重算后提示词包含当前连续状态，分支分格仍可继承前文 |
| S4 | 单参考 API | `/api/draw` 仅传 `refUrl` | 请求成功，响应仍含 `url`、`prompt`、`anchored`、`cached` |
| S5 | 多参考 API | `/api/draw` 传 `refUrls` 两个以上 | JSON edits 的 `images` 含多个参考文件，响应包含 `referencesUsed` |
| S6 | 单图 provider 降级 | profile 声明只支持一张参考图 | 只使用第一张，返回明确 note，sidecar 记录请求图和实际使用图 |
| S7 | 缓存区分 | 相同 prompt 分别使用单图、双图和不同顺序 | key 不冲突，sidecar 可追溯，命中状态符合实际请求 |
| S8 | provider 错误分类 | mock 返回 404、unsupported、401、429、超时 | 仅端点或参数不支持类错误降级，鉴权、限流和超时直接暴露为结构化错误 |
| S9 | 页面兼容 | 旧 demo 只有 `panels`，新故事有可选 `pages` | 页面主入口仍为 `panels`，缺失 `pages` 不阻塞加载 |
| S10 | 离线约束 | 所有测试启用网络调用 mock | 测试过程中没有真实图像服务调用、真实 API key 或费用 |

## 7. 人工评分表

中控在离线验收后使用一份固定示例故事进行人工评分。每项 0 至 2 分，总分 24 分。评分针对可观察数据和提示词，不把 provider 的视觉效果推定为代码能力。

| 项目 | 0 分 | 1 分 | 2 分 |
| --- | --- | --- | --- |
| 旧四格入口 | 旧故事无法进入流程 | 可进入但需手工补字段 | 无需迁移脚本即可进入 |
| 角色资产结构 | 字段丢失或结构不稳定 | 可读取但校验弱 | 资产可归一化、选择并追踪 |
| 连续状态结构 | 没有连续字段 | 字段可保存 | 字段进入重算和提示词 |
| 旧 `refUrl` 兼容 | 请求失败 | 可请求但元数据缺失 | 请求和旧响应完整保留 |
| `refUrls` 多图 | 只接受单图 | 能接收但 provider payload 不完整 | `images`、响应和 sidecar 均可核验 |
| 单图降级可观察性 | 静默丢图 | 有模糊警告 | 明确实际使用图和原因 |
| 错误分类 | 吞掉真实错误 | 部分错误可见 | 鉴权、限流、超时全保持可见 |
| 缓存正确性 | 不同参考图冲突 | 部分字段进入 key | 集合和顺序按契约区分 |
| sidecar 追溯 | 无记录 | 记录旧字段 | 记录请求参考图、实际参考图和 note |
| 提示词连续性 | 新字段未进入 prompt | 仅有部分字段 | 角色状态、道具、地点、时间均可追溯 |
| 测试证据 | 依赖真实服务或缺关键覆盖 | 有测试但覆盖零散 | 全部核心场景使用确定性测试 |
| 交接可执行性 | 无文件边界 | 有阶段但缺退回条件 | 输入、白名单、产物、gate 齐全 |

建议通过线为 20 分，且“旧四格入口”“旧 `refUrl` 兼容”“错误分类”“测试证据”四项不得为 0 分。低于通过线时，中控根据最低分项退回对应阶段。

## 8. 答辩演示顺序

1. 打开旧 demo，展示现有 `story.panels` 四格流程仍可进入。
2. 展示一个含 `referenceImages` 的角色对象和两个分格参考 ID。
3. 调用 recompute，展示 `continuity`、`characterStates` 和角色锁进入 `imagePrompt`。
4. 用假 provider 展示 `refUrl` 单图请求，确认旧响应字段仍在。
5. 用假 provider 展示 `refUrls` 多图请求，展示 `images` 数组、`referencesUsed` 和 sidecar。
6. 切换单图 profile，展示第一张参考图和降级 note。
7. 改变参考图集合或顺序，展示缓存 key 不同。
8. 展示 404 可降级以及 401、429、超时保持错误的离线测试证据。
9. 最后说明前端审查报告中已实现的兼容行为和暂未授权的 UI 改动。

## 9. 不承诺事项

以下结果不纳入本 MVP 的承诺范围。

- provider 对多参考图的实际视觉融合质量。
- 不支持多图的第三方服务在单图降级后的角色一致性。
- 像素级角色身份一致、姿态精确复现或跨模型一致性。
- 真实图像服务的稳定性、价格、配额、速率限制和模型生命周期。
- 未修改 `web/` 后，页面是否主动展示全部新字段的完整 UI。
- 将 `pages` 作为旧 `story.panels` 替代入口。
- 真实服务返回 URL、base64、错误格式与假 provider 完全相同。
- 图像内容中的文字、气泡、构图和角色视觉效果达到人工评分以外的质量保证。
- 本计划之外的并发出图、局部重绘、视觉模型 QA、训练或新 provider 适配。

## 10. 中控最终报告格式

中控完成验收后只需输出以下结构，便于另一个中控复核。

```text
实现范围
- storycanvas.py
- server.py
- tests/...

契约结果
- 旧 story.panels 兼容
- referenceImages / continuity / characterStates / referenceIds
- refUrl / refUrls
- referencesUsed / notes / cache sidecar

证据
- 通过的离线测试或验收场景
- 人工评分总分与四项硬门槛
- 审查 finding 处理结果

未纳入范围
- 引用第 9 节对应事项

后续交接
- 前端只读审查结论
- provider 能力依赖
```

本计划文档路径为 `docs/agent-orchestration-plan.md`。章节顺序固定为执行边界、启动工作台、统一数据契约、阶段派发、文件所有权、gate 与退回、最终验收、人工评分、答辩演示、不承诺事项和最终报告格式。
