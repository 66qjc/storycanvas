# AI 漫画生成与角色一致性：能力边界与落地路线

> **调研日期**：2026-11-29　**范围**：AI 漫画 / 故事可视化的真实能力、角色一致性技术谱系、分镜与版式、文字渲染、评估方法，以及在「Python 标准库后端 + OpenAI 兼容图像 API + 原生 JS 前端」约束下哪些改进可落地。
> **方法**：精读 10 篇 arXiv 论文原文（含正文 HTML）、8 份官方文档 / 官方仓库 README；未实际调用任何模型 API（无 Key、且本文只做调研不改代码），因此所有「兼容服务行为」结论都需要用能力探测验证。
> **证据标签**（下文随结论标注）：
> - 【论文】：来自 arXiv 原文或其附录
> - 【官方文档】：来自模型 / 产品官方文档、API 参考
> - 【仓库】：来自官方开源仓库的 README / 源码结构
> - 【工程经验】：社区 / 工程实践，无一手论文或文档证明
> - 【推断】：由已验证事实推导，但本身未直接验证
> - 【未证实】：找不到一手来源，或官方文档未承诺

---

## 0. 结论先行

1. **角色一致性没有"开关"，只有多层约束叠加。**【论文】【官方文档】即使是研究级系统（StoryDiffusion、DiffSensei、DreamStory），也承认轻微细节（如领带、配饰）会漂移或失败；OpenAI 官方文档直接写明"对 recurring characters / brand elements 的跨图一致性仍可能失败"（[Image generation → Limitations](https://developers.openai.com/api/docs/guides/image-generation)）。因此本项目应把"一致性"定义为**概率目标 + 可量化的验收指标**，而不是绝对保证。
2. **当前最实际的收益来自"输入契约 + 输出所有权"，而不是新模型。**【推断】在只允许 OpenAI 兼容图像 API 的约束下，研究级机制（batch 内自注意力共享、per-character masked cross-attention、视觉记忆）都无法复现；但**角色参考套件（multi-view reference kit）、多图 `/images/edits`、确定性页面版式、把对白/气泡/边框/SFX 从模型中剥离到前端**，全部可落地且收益最大。
3. **对白文字、气泡形状、面板边框、阅读顺序应该由代码负责，不应该由图像模型负责。**【论文】【官方文档】DiffSensei 专门"只控制对白布局、对白内容交给人类后编辑"，理由是"当前文本到图像模型难以生成连贯可读文本"；OpenAI 官方文档承认"precise text placement and clarity"仍是短板；Gemini 官方建议"先单独生成文字，再让模型画图"。因此把对白当作结构化数据 + DOM/Canvas 文字层，是所有来源共同指向的结论。
4. **页面级漫画（一页多格 + 气泡 + 阅读顺序）不适合一次调用生成。**【官方文档】Gemini 官方虽然给出"Make a 3 panel comic"的模板，但同页文档承认"模型不会总是遵循要求的图片输出数量"；把分格 / 气泡 / 文字烘焙进图片后，任何一格的重画、重排、改对白都意味着整页重来。【论文】ViStoryBench 明确说明"因缺少可靠的 panel segmentation，不支持对单图多格漫画式输出的评估"——这从评估侧也印证了"整页一次生成"不是一个可管理的研究对象。
5. **版本漂移是现实风险，项目默认模型名已经过期。**【官方文档】截至检索日，OpenAI 官方 deprecations 页写明 `gpt-image-1` 已于 **2026-10-23** shutdown，`gpt-image-1.5` / `gpt-image-1-mini` / `chatgpt-image-latest` 将于 **2026-12-01** shutdown，推荐迁移到 `gpt-image-2.6-sunburst/flare`（[OpenAI Deprecations](https://developers.openai.com/api/docs/deprecations)）。本项目 `config.example.json` 默认 `gpt-image-1`，直连 OpenAI 必然失败；对第三方兼容服务则**不能假设**，必须探测。
6. **评估必须多维 + 人工为主，自动指标会"作弊"。**【论文】ViStoryBench 专门设计了 Copy-Paste Detection，并展示"直接把角色参考图贴上去"的 Copy-Paste Baseline 在许多指标上得分接近最优、但对齐分数很低——只用"角色相似度"这类指标会奖励抄袭。同时其人工相关性分析显示，部分自动指标与人工评分的 Kendall τ 只有 0.26–0.50。【论文】StoryGen 也承认"目前没有标准化的一致性指标"。
7. **本项目已有的四件套（角色卡 + 首格锚定 + 滚动摘要 + 提示词编译器）方向正确**，问题不在"有没有"，而在"太薄"：只有一个参考图来源（第 1 格）、没有多视角 / 人脸特写、没有缓存与元数据、没有视觉 QA、没有确定性版式与文字层。下面第 6 节给出 15 条按收益 / 成本排序的落地项，其中 8 条是 P0/P1 核心。

---

## 0.1 现状快照（对照代码，不改代码）

| 现有机制 | 作用 | 缺口 | 本文对应建议 |
| --- | --- | --- | --- |
| 角色设定卡（face/hair/outfit/prop/palette 冻结成英文） | 纯文本锁 | 只有"文字级"约束，没有"图像级"锚点；长描述易与画面指令冲突 | §2.6、§6.2 #4 |
| 第 1 格作为"定妆照"传给 `/images/edits` | 单参考图 | 单格照片式锚点容易带姿态 / 背景污染；不支持多图；角色卡没有视觉形态 | §2.2、§6.2 #4、#7 |
| 滚动剧情摘要 | 文字级连续性 | 没有"视觉级连续性"（上一格姿态 / 场景 / 服装状态） | §2.7、§6.2 #7 |
| 提示词编译器（风格锁 + 角色锁 + 镜头 + 场景） | 统一视觉语法 | 没有"构图分区"、"在场角色位置/视线/表情"、"连续性字段"；否定式约束（no text / no border）稳定性未知 | §6.2 #6 |
| 对白 / SFX 以 CSS 气泡叠加在图上 | 文字层已分离（正确方向） | 气泡位置固定 3 个角落、无尾部指向、无碰撞 / 自适应、无导出 | §3.3、§6.2 #5 |
| 服务端按当前剧本重编译 prompt | 防止前端持有过期 prompt | 优点；保留 | — |
| 只画未出图 / 待重画的格子 | 节省出图调用 | 优点；保留 | — |
| `/api/test` 只测 chat | 不能发现图像端点问题 | 图像能力（edits / 多图 / mask / size / 保真度）完全未探测 | §6.2 #1 |
| `generate_image()` 对 `/images/edits` 的**任意**错误都回退文生图 | 容错 | 会把 401/429/超时也吞掉，可能重复计费或掩盖真实错误 | §6.2 #1 |
| 出图无缓存、无元数据、只有 PNG 文件 | — | 无法复现、无法评估、无法做回归 | §6.2 #3 |
| 前端逐格串行绘制 | 简单 | 4–6 格 × 单格最长 2 分钟，串行体验差 | §6.2 #11 |
| 无页面导出 | 只有 JSON 导出 | 缺交付物 | §6.2 #5、#12 |

---

## 1. 代表性系统与论文

### 1.1 StoryDiffusion（NeurIPS 2024 Spotlight）【论文】【仓库】

- **解决的问题**：同一段故事文本生成一串图像时，人物 / 服装跨图漂移。
- **机制**：**Consistent Self-Attention**——把 batch 内其他图的采样 token 混入当前图的 self-attention 的 K/V，实现 **training-free、hot-pluggable** 的 SD1.5 / SDXL 注入；配合 Semantic Motion Predictor 做长视频过渡。
- **结果**：与 IP-Adapter、PhotoMaker 对比，Claim 是"更稳的人物 / 服装一致性 + 更好的文本可控性"；论文给出 CLIP 相似度 + character similarity 指标，并做了 30 人 × 50 题的用户研究（[arXiv:2405.01434](https://arxiv.org/abs/2405.01434)）。
- **已知局限（论文附录）**：轻微服装细节（如领带）仍可能不一致，需要更细的 prompt；长视频仍需滑动窗口、非全局信息交换。
- **成本**：README 明确"低显存版需要 **24GB GPU（Tesla A10）+ 30GB RAM**"；并且**用户至少要给 3 段 prompt，推荐 5–6 段**（[GitHub README](https://github.com/HVision-NKU/StoryDiffusion)）。
- **对本项目意味着什么**：它的核心机制是**在同一个扩散 batch 内共享注意力**，这要求一次调用里同时生成多张图。而 OpenAI Images API 是"一次调用一张图"，**结构上无法复现该机制**【推断】。可借鉴的是它的"多段 prompt + 同一角色文本锚点"思路，以及"细节（领带、配饰）最易漂移"这条经验——这正对应角色卡里 `prop` / 配饰字段。

### 1.2 DiffSensei（CVPR 2025）【论文】【仓库】

- **解决的问题**：真正的"漫画"需求：多角色、角色框 / 对白框布局、角色表情 / 姿态随文本变化。论文明确说这是** customized manga generation** 新任务。
- **机制**：SDXL 图像生成器 + **MLLM 作为文本兼容的 identity adapter**（SEED-X 初始化 + LoRA rank 64）+ **masked cross-attention**：每个角色特征只在其 bounding box 内生效，实现"精确布局控制而不像素级贴图"；另有 **dialog layout embedding** 专门编码对白框位置。
- **数据**：MangaZero，48 部黑白漫画、**43,264 页 / 427,147 格**，含角色框 / 对白框 / 角色 ID / caption 标注（[arXiv:2412.07589](https://arxiv.org/abs/2412.07589)）。
- **结果**：在 MangaZero / Manga109（109 部、10,602 页 / 103,850 格）上超越 StoryDiffusion、AR-LDM、StoryGen、SEED-Story、MS-Diffusion；指标为 FID / CLIP / DINO-I / DINO-C / 对白框 F1 + 15 人 × 10 组的人工偏好（文本-图像对齐、风格一致性、角色一致性、画质、总体偏好）。
- **关键发现（对我们最有用）**：
  - **对白只做布局，不做内容**：论文原文"most current text-to-image models struggle to generate coherent, readable text… we propose controlling the layout of dialogs rather than the content itself… human artists can manually edit the text"——这就是"对白内容交给后处理"的直接证据【论文】。
  - **身份-文本可控性是此消彼长**：MLLM 特征权重 β 越大，CLIP（文本对齐）越高、DINO-C（身份）越低；β=0.4 是折中【论文】。
  - **模糊参考图会丢身份**；**多角色容易"fusing"（互相融合）**，尤其外观相近时；**没有角色输入时风格控制很差**【论文】附录 E。
  - **参考图采样率 0.5 最优**：采样率过高会过度复制输入图（copy-paste），过低难收敛——同样是"身份 vs 文本可控性"的权衡【论文】。
- **成本**：训练 8×A100 80GB，阶段一约一周、阶段二约一天；推理"无 MLLM 版"也要 **24GB 4090**、batch=1（[GitHub README](https://github.com/jianzongwu/DiffSensei)）。MangaZero 因版权只放出 URL + 标注，且只有约 3/4 数据【仓库】。
- **对本项目意味着什么**：它是"漫画版 StoryDiffusion"，**架构上离我们的目标最近，但同样无法在零依赖后端内运行**【推断】。可借鉴的三件事：①角色 / 对白用 **bounding box 思路**（我们用 CSS/Canvas 网格 + 气泡锚点近似）；②**对白内容必须后编辑**；③**多角色相邻、外观相近时最危险**——剧本层面就应该避免"两个相似角色同格互动"的布局，或在 UI 上提示风险。

### 1.3 DreamStory（arXiv 2024 / TPAMI 2025）【论文】【仓库】

- **解决的问题**：开放域故事可视化：多主体、跨帧一致性。
- **机制**：LLM 当"story director"生成主体 / 场景描述 → 用同一 T2I 模型给每个主体生成**肖像（portrait）** → 肖像 + 对应文本作为**多模态锚点** → **MSD（Multi-Subject consistent Diffusion）** 用 **Masked Mutual Self-Attention（MMSA）** 与 **Masked Mutual Cross-Attention（MMCA）**，并通过 mask 机制"防止多主体互相污染"。MSD 本身 training-free（改注意力，不训练）【论文】。
- **评估**：自建 **DS-500**（100 个真实故事 + 400 个 0/1/2/3 主体合成样本）；客观指标 **DreamSim（主体相似度）**、**D&C-DS**（多主体一致性，来自 MuDI，专门对抗"合成主体取巧"）、CLIP-T、aesthetic；主观为 20 人 × 100 次的两两比较，共 2000 票（[arXiv:2407.12899](https://arxiv.org/abs/2407.12899)）。
- **关键发现**：
  - **"肖像作为锚点"** 与我们"角色卡 + 参考图"同构，说明"先给每个角色一张清晰肖像"是研究级共识。
  - **多主体最容易翻车**：没有 mask 时，主体属性会互相"融合"；即使有 mask，扩散模型在 3 主体以上仍可能整体失败【论文】。
  - **LLM 会幻觉**：可能漏标 / 错标"某角色是否在场"，描述相近的主体会混淆【论文】附录 IV-G。这与 ViStoryBench 的 OCCM（在场角色数匹配）指标呼应：**"角色数对不对"本身就是需要专门度量的能力**。
- **成本 / 可复现性**：官方代码在 [hehuiguo/IR-Diffusion](https://github.com/hehuiguo/IR-Diffusion)（即 DreamStory 官方实现，项目页 [dream-xyz.github.io/dreamstory](https://dream-xyz.github.io/dreamstory)），需要 PyTorch + GroundedSAM + GPU【仓库】。**零依赖后端内不可行**【推断】。
- **对本项目意味着什么**：①**角色肖像（特写）必须作为独立参考图**，不能只有文字卡；②**多主体同格是高风险场景**，剧本 / UI 应给"最多 2 个主体同格"的软约束；③**"角色是否在场"需要 LLM 自检 + 人工确认**，而不是默认全角色入镜。

### 1.4 Intelligent Grimm / StoryGen（CVPR 2024）【论文】【仓库】

- **解决的问题**：开放式视觉叙事（open-ended visual storytelling）：给定故事线，生成连贯图像序列。
- **机制**：**自回归**生成，当前帧以"当前文本 + 前一帧"为条件（CLIP 视觉上下文模块）；三阶段训练：风格迁移 → 视觉上下文 → 人类反馈对齐。
- **数据**：StorySalon，约 **2,000 本故事书、3.5 万+ 图文对**，来源含视频、E-book、人工校验的合成数据（[arXiv:2306.00973](https://arxiv.org/abs/2306.00973)）。
- **结果**：FID 66.60，优于 SDM 115.43 / Prompt-SDM 101.23；人工 1–5 分在 text-image alignment、style consistency、content consistency、image quality 四项上明显更好。
- **关键发现**：论文明确写"**目前没有标准化的一致性指标**，因此加入人工评估"；局限是"训练大模型需要大量数据与算力；对训练中少见的目标，角色一致性仍不稳"。
- **成本**：8×RTX3090、10k + 40k 迭代【论文】。
- **对本项目意味着什么**：①"**前一帧作为视觉上下文**"是研究级做法；API 只能近似（把上一格也塞进 `/images/edits`），但会带姿态 / 构图污染，需要 A/B（§6.2 #7）；②"**没有标准化指标**"提醒我们不要指望某个单一自动指标能回答"角色一致吗"。

### 1.5 Make-A-Story（CVPR 2023）【论文】【仓库】

- **解决的问题**：故事文本中的**指代消解**（he/she/they）与跨帧的角色 / 背景一致性。
- **机制**：**Story-LDM**，自回归扩散 + **visual memory**（对已生成帧的记忆 + 句子条件软注意力），把"该记住什么"交给模型内部学习。
- **数据 / 评估**：扩展 MUGEN（加角色 / 背景 / 指代句）、PororoSV、FlintstonesSV；指标为**角色分类 F1、背景分类 F1、FID**（[arXiv:2211.13319](https://arxiv.org/abs/2211.13319)）。
- **关键发现**：加入指代文本后，任务明显变难（角色 / 背景分类分数下降）；带 memory-attention 的模型能接近甚至超过"无指代文本"的基线。**没有外部参考图输入**，一致性完全来自训练数据 + 记忆机制——是"封闭世界"设定。
- **对本项目意味着什么**：这是"**视觉记忆**"路线的代表。API 世界里没有"记忆注意力"这种机制，只能用"**上一格图像 + 剧情摘要**"近似（我们已有摘要），并且要接受**这不是同一种机制**【推断】。它的价值在于提醒我们：**叙事连续性（谁在哪、谁说了什么）和视觉一致性（长什么样）是两件不同的事**，需要分别对待。

### 1.6 横向对比

| 系统 | 一致性机制 | 版式 / 对白 | 训练 / 推理成本 | 主要局限 | 对本项目可用性 |
| --- | --- | --- | --- | --- | --- |
| StoryDiffusion | batch 内共享 self-attention（training-free） | 无版式 / 对白 | 24GB GPU；一次调用生成多图 | 细节漂移；固定分辨率（DiffSensei 的对比分析指出）【论文】 | ✗ 结构上不可复现【推断】 |
| DiffSensei | MLLM identity adapter + masked cross-attention（需训练） | 角色 / 对白 bounding box + 对白内容后编辑 | 8×A100 训练；24GB 推理 | 多角色 fusing；无角色输入时风格失控 | ✗ 本地不可行；✓ 思路可借鉴 |
| DreamStory | LLM director + 肖像锚点 + MMSA/MMCA | 无版式 | PyTorch + GroundedSAM + GPU | 多主体失败；LLM 幻觉 | ✗ 本地不可行；✓ "肖像锚点"思想 |
| StoryGen | 自回归 + 前帧视觉上下文 | 无版式 | 8×RTX3090 训练 | 算力 / 数据需求；未见对象一致性差 | ✗ 本地不可行；✓ "前帧参考"可近似 |
| Make-A-Story | 视觉记忆 + 句子软注意力 | 无版式 | 训练型 LDM | 封闭世界；无外部参考 | ✗ 本地不可行；✓ "摘要 + 前帧"近似 |

**五个系统的共同结论**【推断，由上述论文归纳】：
1. 一致性都靠**模型内部机制**（注意力共享 / mask / 记忆），不是靠 prompt 就能获得；
2. **对白 / 文字都被排除在生成目标之外**（DiffSensei 只控布局，其他系统干脆不生成文字）；
3. **评估都是多维 + 人工**，没有单一"一致性分数"；
4. **成本都在 GPU / 数据侧**，对"只能调 API"的项目是硬边界。

---

## 2. 角色一致性技术谱系

### 2.1 纯提示词（text-only）

- **机制**：把角色外观逐字写进 prompt（本项目现有做法）。
- **上限**：低。官方文档承认跨图一致性会失败【官方文档】；DiffSensei 对比中 StoryDiffusion 仅靠文本也会失败【论文】。
- **API 可行性**：✅ 全兼容，零额外调用。
- **失败模式**：角色漂移、服装换色、道具消失；两个角色描述相近时互相"串味"（对应 DiffSensei 的 fusing 观察）【论文】。
- **建议**：保留为**兜底**（无 edits 支持时），并且描述要"具体到可复现"，避免"普通""漂亮"这类空词（我们 system prompt 已有此要求，方向正确）。

### 2.2 参考图 / image-to-image（edits）

- **机制**：把一张或多张图作为条件传入 `/images/edits`，让模型"参考"其身份。
- **上限**：中。OpenAI 编辑端点支持"用一张或多张图作为参考生成新图"，GPT Image 系列最多 **16 张输入图**（[API 参考](https://developers.openai.com/api/reference/resources/images/methods/edit)）【官方文档】；Midjourney 的 Character Reference 也明确"**不是精确复制**"（[Character Reference 文档](https://web.archive.org/web/20250215160852/https://docs.midjourney.com/hc/en-us/articles/32162917505293-Character-Reference)）【官方文档】。
- **API 可行性**：⚠️ 取决于兼容服务；OpenAI 官方支持，第三方不保证（字段名可能是 `image` / `image[]` / `images`）【工程经验】。
- **失败模式**：
  - **姿态 / 构图污染**：把第 1 格当锚点，模型可能连背景、构图一起抄（DiffSensei 对零样本方法"rigid copy-paste"的批评同理）【论文】；
  - **参考图质量差** → 身份丢失（DiffSensei 附录 E 明确指出）【论文】；
  - **多参考图冲突**（同一角色不同视角不一致）【推断】；
  - **服务不支持** → 回退文生图（当前代码行为）。
- **建议**：**不要只用第 1 格**；建立"角色参考套件"（见 §2.6），并做 A/B（§6.2 #7）。

### 2.3 IP-Adapter

- **机制**：解耦 cross-attention，把图像特征与文本特征分开注入；**22M 参数**，冻结底模，效果可比全量微调（[arXiv:2308.06721](https://arxiv.org/abs/2308.06721)）【论文】。
- **上限**：高（在本地扩散生态内）。
- **API 可行性**：❌ 需要 PyTorch / diffusers / GPU，且 OpenAI Images API 没有暴露 adapter 权重这种接口【推断】。
- **对本项目**：不可行；但它是**"图像条件 + 文本条件解耦"** 的理论依据——解释了为什么"参考图 + 短身份描述"比"长篇外貌描述"更有效。

### 2.4 LoRA / DreamBooth（每角色微调）

- **机制**：DreamBooth 用少量图 + unique identifier + prior preservation loss 微调整个模型（[arXiv:2208.12242](https://arxiv.org/abs/2208.12242)）【论文】；LoRA 用低秩矩阵把可训练参数减少 **10,000×**、显存需求降低 **3×**（[arXiv:2106.09685](https://arxiv.org/abs/2106.09685)）【论文】。DiffSensei 的 MLLM 适配器就是 LoRA rank 64【论文】。
- **上限**：最高（身份最稳）。
- **API 可行性**：❌ 当前 OpenAI Images API 不提供 per-character LoRA / DreamBooth 推理端点【官方文档（API 参考未列出此类参数）】；部分第三方（如 Ideogram 的 Custom Models）提供训练型服务，但**不是 OpenAI 兼容形状**【官方文档】。
- **失败模式**：训练数据不足 / 过拟合 / 灾难遗忘；每角色都要训练、存储、版本管理。
- **对本项目**：在"零依赖 + OpenAI 兼容"约束下**不可行**【推断】；若未来放宽为"可调用外部工作流（Replicate / ComfyUI）"，这是首选升级路径。

### 2.5 ControlNet（空间条件：pose / depth / edge / seg）

- **机制**：零初始化卷积（zero convolutions）把空间条件注入冻结的扩散模型，支持 edges / depth / segmentation / pose 等条件，且在 <50k 或 >1m 数据上都稳健（[arXiv:2302.05543](https://arxiv.org/abs/2302.05543)）【论文】。
- **上限**：最高（姿态 / 构图控制）。
- **API 可行性**：❌ OpenAI Images API 没有 ControlNet 类参数；唯一的空间控制是 **mask**，且 mask "只作用于第一张输入图"，并且官方写明"**masking with GPT Image is entirely prompt-based，模型未必精确贴合 mask 形状**"【官方文档】。
- **对本项目**：不可行；可近似手段是"把黑白分镜线稿 / 构图草图作为第一张参考图"，效果不稳定，需实验【推断】。

### 2.6 角色设定表 / 多视角素材（character sheet / turnaround）

- **是什么**：为每个角色生成 2–4 张**干净、单角色、无文字标签**的参考图：正面半身特写、正面全身、3/4 视角；可选侧面。多视角素材让模型在不同镜头 / 姿态下都有"该长什么样"的依据。
- **证据**：
  - **Gemini 官方文档**给出"Character consistency: 360 view"工作流：**通过迭代 prompt 生成不同角度，并把已生成图作为后续输入以保持一致；复杂姿态时附带姿态参考图**（[Gemini image generation 文档](https://ai.google.dev/gemini-api/docs/image-generation)）【官方文档】。
  - **DreamStory** 用"每个主体一张肖像 + 对应文本"作为多模态锚点【论文】。
  - **ViStoryBench** 数据集里 **344 个角色共 509 张参考图，其中 89 个角色有 >1 张**——说明"多参考图"在基准里是常态【论文】。
  - **Midjourney** 文档建议参考图"最好是 Midjourney 生成的单角色图"，且"真实人物照片通常不会长得一模一样"【官方文档】。
- **没有一手论文证明"3 张 vs 1 张"的提升幅度**，因此提升幅度属【未证实】，需要 A/B（§6.2 #7）。
- **API 可行性**：✅ 只需多次普通生成 + 把结果作为参考图；不训练。
- **失败模式**：
  - 设定表本身不一致（不同视角之间漂移）【推断】；
  - 设定表里带文字标签 → 标签本身被模型乱写 / 被当作画面元素【推断】；
  - 参考图风格与漫画风格不符（比如照片 vs 线稿）→ 风格污染【推断】；
  - 一次传太多参考图，模型只取其一或生成"拼贴"效果【推断】。
- **建议**：**3 张起步**（特写 / 全身正面 / 3/4），统一背景（浅灰）、统一光线、**无文字**、与目标漫画同风格；一次生成 `n=2` 候选人工挑选后冻结；不要把设定表当作"一张大图"传，而是**分别传 2–3 张**。

### 2.7 布局 / 姿态 / 构图控制

| 手段 | 上限 | API 可行性 | 失败模式 |
| --- | --- | --- | --- |
| prompt 里的 camera / composition | 低 | ✅ | 官方文档承认"structured or layout-sensitive compositions"控制困难【官方文档】 |
| 参考图（分镜草图 / 线稿） | 中 | ⚠️ | 可能连风格、线条一起抄；无保证【推断】 |
| mask 局部编辑 | 中 | ⚠️ | 只作用于第一张图；prompt-based，未必贴合【官方文档】 |
| ControlNet（pose/depth） | 高 | ❌ | 需本地模型【推断】 |
| DiffSensei 式 bounding box | 高 | ❌ | 需训练模型【论文】 |
| **确定性后合成（CSS/Canvas 网格）** | 高（页面级） | ✅ | 只解决页面级，不解决格内姿态【推断】 |

**结论**：**页面级布局交给代码，格内姿态交给 prompt + 参考图，格内"精确谁在哪"不要指望**。

### 2.8 技术对比总表

| 方案 | 锁定什么 | 训练 | 后端依赖 | OpenAI 兼容 API 内可行 | 一致性上限 | 主要失败模式 |
| --- | --- | --- | --- | --- | --- | --- |
| 纯提示词 | 外观描述 | ✗ | 无 | ✅ | 低 | 漂移、串味 |
| 首格参考图 | 身份 + 构图（副作用） | ✗ | edits 端点 | ⚠️ 视服务 | 中低 | 姿态 / 背景污染 |
| 角色参考套件（2–3 图） | 身份（多视角） | ✗ | edits 多图 | ⚠️ 视服务 | 中高 | 参考图冲突 / 拼贴 |
| IP-Adapter | 身份特征 | ✗（需预训练 adapter） | PyTorch/GPU | ❌ | 高 | — |
| LoRA / DreamBooth | 身份（最强） | ✓ | GPU / 训练 | ❌ | 最高 | 过拟合、算力 |
| ControlNet | 姿态 / 构图 | ✗（预训练） | PyTorch/GPU | ❌ | 高 | — |
| 研究级系统 | 全部（模型内部） | ✓ / 部分 | 集群 | ❌ | 最高 | 复杂、不可运维 |

### 2.9 三个反直觉结论

1. **"一致性"可以被"复制粘贴"作弊。**【论文】ViStoryBench 专门设计 Copy-Paste Detection，并且展示 Copy-Paste Baseline 在很多指标上接近最优。**只看"角色相似度"会奖励偷懒**——评估必须同时看姿态 / 构图多样性（§5.3）。
2. **"身份锁"越强，"文本可控性"越弱。**【论文】DiffSensei 的 β 消融、StoryDiffusion 对 IP-Adapter "丢失 telescope / dog / cards"的观察都指向这一点。本项目角色卡里逐字注入的长描述，同样可能压制画面指令；**参考图在时应该缩短身份文本，参考图不在时才用完整文本锁**【推断，需 A/B】。
3. **多角色同格是高风险，不是"加一个描述"就行。**【论文】DreamStory（mask 都上了）和 DiffSensei（附录 E）都把"多主体融合"列为失败模式。剧本 / UI 层面应默认**每格最多 2 个有台词角色**，需要群像时用远景 / 剪影，或拆成相邻两格。

---

## 3. 分镜与版式生成

### 3.1 面板布局：模板优先，不搞学习式

- **研究侧**：学习式布局生成（如 [LayoutDM](https://arxiv.org/abs/2303.08137)，离散扩散生成 bounding box 布局）是通用 graphic layout 方向，需要模型与数据，对 4 格漫画**过度设计**【论文】。
- **漫画侧**： manga 的 panel 分割 / 阅读顺序本身就是需要专门模型的任务——[Magi（The Manga Whisperer, CVPR 2024）](https://arxiv.org/abs/2401.10224)专门做 panel / text box / character box 检测、角色聚类、说话人关联、阅读顺序排序【论文】。**既然"读懂"都难，"生成"更不该交给模型。**
- **结论**：对 4–6 格漫画，用**少量确定性模板**（4-koma 竖排、2×2、1+3、3+1），每格记录 `slot / aspect / object-position`；由 LLM 只负责"选模板"，不负责"画布局"。这与 DiffSensei"布局用结构化条件、内容用生成"的分工一致【论文】。

### 3.2 阅读顺序

- manga 传统是**从右到左、从上到下**（DiffSensei 论文图注明确标出 "Manga reading order: Right to left. Top to bottom."）【论文】；中文网络漫画通常从左到右。
- **建议**：在剧本 JSON 里显式存 `readingOrder: "ltr" | "rtl"`，由 CSS Grid 的方向 / 排序实现；不要依赖模型。可访问性上，同一份数据可生成文字 transcript（谁在第几格说了什么）。

### 3.3 气泡 / 文字：模型 vs 后处理

| 元素 | 应由谁负责 | 理由（证据） | 若交给模型会怎样 |
| --- | --- | --- | --- |
| 对白文字 | **后处理（DOM/Canvas）** | DiffSensei：模型难以生成可读文本，只控布局、内容人工编辑【论文】；OpenAI 文档承认 precise text placement/clarity 仍差【官方文档】 | 文字错 / 乱 / 无法编辑 / 改一个字要重画整格 |
| 气泡形状 / 尾巴 | **后处理（CSS/SVG）** | 属于排版而非画面；需要随对白变化 | 形状不可控、遮挡人物、无法调整 |
| 旁白 / caption | **后处理** | 同上 | 同上 |
| SFX 拟声词 | **可选**：模型可画"风格化 SFX"，但**必须保留文字层兜底** | Gemini 文档说 text rendering 强但建议"先文本后图像"【官方文档】；OpenAI 承认放置 / 清晰度问题【官方文档】 | 拟声词乱码、字体不符 |
| 背景里的招牌 / 标语 | **模型可画，但不要承载关键剧情信息** | 同上 | 关键信息错字导致理解错误 |
| 标题 / logo / 页码 | **后处理** | 排版 / 字体 / 品牌一致性 | 不可控 |

**核心原则**：**任何"必须精确 / 必须可编辑 / 必须可搜索"的文字都不要进图像**。Gemini 官方限制还写明"**生成文本时，最好先生成文字再让模型画图**"，这说明文字在图像里是"附带能力"而不是"受控能力"【官方文档】。

### 3.4 后期合成：三条路线

| 路线 | 优点 | 缺点 | 结论 |
| --- | --- | --- | --- |
| **DOM/CSS（现有）** | 交互 / 响应式 / 无需额外依赖 | 不易导出 | **保留为阅读视图** |
| **Canvas 导出** | 可出 2×/3× PNG；零第三方依赖；同源图片不污染画布 | 需要自己画气泡 / 换行 / 尾巴；字体加载时序 | **新增为导出视图**（与 DOM 共用同一份布局数据） |
| **服务端纯 Python 合成** | 完全服务端 | 文字栅格化 / 字体 / CJK / 表情 / 阴影都难做；违反"零依赖"精神 | **不推荐**【推断】 |

**推荐流水线**：
1. LLM 产出结构化剧本（含 `layoutTemplate`、`readingOrder`、每格 `characters/positions/gaze/expression`、`dialogue`、`sfx`）；
2. 服务端校验 schema（角色名 / 在场人数 / token 预算）；
3. 生成**角色参考套件**（每角色 2–3 张）→ 人工挑选冻结；
4. 生成**风格板**（可选，1 张）；
5. 编译每格 prompt（参考图在 → 短身份锁；不在 → 完整文本锁）；
6. 出图：锚点格（第 1 格 / 角色套件）→ 其余格多参考图并行；
7. 视觉 QA（VLM 评分 / 人工）→ 局部修复或重画；
8. DOM/CSS 排版 + 气泡 / SFX；Canvas 导出 2× PNG；
9. 元数据 + 评分归档；可选：分支 / 对照组 / A/B。

---

## 4. 当前图像模型的文字渲染与风格控制

### 4.1 OpenAI Images API（本项目的主接口）

- **模型**：文档当前主推 `gpt-image-2.5-sunburst` / `gpt-image-2.5-flare` 与 `gpt-image-2.6` 系列（同一官方站不同页面略有出入，本身就是版本漂移的证据）【官方文档】。
- **端点**：`/images/generations`（文生图）与 `/images/edits`（编辑 / 参考图 / mask）。**edits 支持一张或多张输入图，GPT Image 系列最多 16 张**（[API 参考](https://developers.openai.com/api/reference/resources/images/methods/edit)）【官方文档】。
- **参考图保真度**：`input_fidelity` 支持 `high` / `low`（`gpt-image-1.5` 支持；`gpt-image-1-mini` 仅 `low`；`gpt-image-2` 不需要该参数，恒为高保真）【官方文档】。**高保真会提高 image input tokens（即成本）**【官方文档】。
- **mask**：只作用于第一张输入图；**"entirely prompt-based"，模型未必精确贴合形状**【官方文档】。
- **尺寸**：标准 `1024x1024` / `1536x1024` / `1024x1536`；`gpt-image-2` 起支持任意 `WIDTHxHEIGHT`（16 的倍数，长宽比 1:3–3:1，最大 3840px）【官方文档】。
- **`n` 最多 10**【官方文档】；**API 参考未列出 `seed` 参数**（不是"绝对不支持"，但官方接口未承诺可复现）【官方文档】。
- **官方限制**（[Image generation → Limitations](https://developers.openai.com/api/docs/guides/image-generation)）【官方文档】：
  - 复杂 prompt **最长约 2 分钟**；
  - **文字渲染**：显著改善，但"precise text placement and clarity"仍是问题；
  - **一致性**：对 recurring characters / brand elements 跨图仍可能失败；
  - **构图控制**：在 structured / layout-sensitive 构图上可能放不准。
- **版本漂移（重要）**：[OpenAI Deprecations](https://developers.openai.com/api/docs/deprecations) 写明【官方文档】：

  | 模型 | 状态 | 日期 |
  | --- | --- | --- |
  | `gpt-image-1` | Shutdown | 2026-10-23 |
  | `gpt-image-1.5` / `gpt-image-1.5-2025-12-16` | Deprecated | 2026-12-01 shutdown |
  | `gpt-image-1-mini` | Deprecated | 2026-12-01 shutdown |
  | `chatgpt-image-latest` | Deprecated | 2026-12-01 shutdown |
  | `gpt-image-2` / `gpt-image-2-2026-04-21` | Deprecated | 2027-02-10 shutdown |
  | 推荐替代 | `gpt-image-2.6-sunburst` / `gpt-image-2.6-flare` | — |

  官方还建议"**程序化监控模型下线：调 `GET /v1/models` 并读取 `shutdown_date` 字段**"。本项目默认 `gpt-image-1` 已过期，这是 P0 问题（§6.2 #2）。
- **产品级能力 ≠ API 契约**：[4o Image Generation 发布文](https://openai.com/index/introducing-4o-image-generation/)宣称"accurate text rendering""可处理 10–20 个对象""多轮对话中保持角色一致"，但那是 ChatGPT 产品体验；API 侧以上面的 Limitations 为准【官方文档】。该发布文还提到生成图带 **C2PA** 元数据（溯源），与 Gemini 的 SynthID 类似。

### 4.2 Gemini（原生 API，非 OpenAI Images 形状）

- **模型**：Nano Banana 系列（`gemini-nano-banana-2.1`、`gemini-3-pro-image`、`gemini-3.1-flash-image`、legacy `gemini-2.5-flash-image`）（[官方文档](https://ai.google.dev/gemini-api/docs/image-generation)）【官方文档】。
- **参考图**：最多 **14 张**，其中"高保真对象图"最多 10 张 + "保持角色一致性"最多 **4 张**；Gemini 3 Pro Image 支持 6 对象 + 5 角色 + 3 张风格参考图【官方文档】。
- **官方工作流**：**"Character consistency: 360 view"——迭代生成不同角度，并把已生成图作为后续输入以保持一致**【官方文档】；**"Sequential art: Make a 3 panel comic"**——官方明确给出一句话生成多格漫画的模板，并说这类 prompt 在 Gemini 3 Pro / 3.1 Flash Image 上效果最好【官方文档】。
- **文字**：官方称"advanced text rendering"，但限制里写"**当生成含文字的图时，最好先生成文字再让模型画图**"【官方文档】。
- **官方限制**："模型不会总是遵循要求的图片输出数量"；`gemini-2.5-flash-image` 最好 ≤3 张输入图；所有生成图带 **SynthID** 水印【官方文档】。
- **对本项目**：API 形状是 Interactions / generateContent，不是 OpenAI `/images/*`，**不满足"OpenAI 兼容"约束**【推断】；作为"能力天花板"参考，说明多参考图 + 多视角是主流方向。

### 4.3 Ideogram（API 形状不同，但文字能力最激进）

- **能力**：官方称 Ideogram 4.0 支持"图像生成与编辑（含图内文字）""Typography：在 logo / 品牌 / 印刷设计中渲染文字""Custom Models：用自有资产训练品牌模型"（[Ideogram API Overview](https://developer.ideogram.ai/v1/ideogram-api/api-overview)）【官方文档】。
- **角色参考**：v3 character endpoint **只接受 1 张角色参考图**（可选 mask），另支持最多 10 张风格参考图、`seed`、`negative_prompt`（[Ideogram 3.0 Character API](https://developer.ideogram.ai/api-reference/images/generate/ideogram-3-character)）【官方文档】。
- **对本项目**：API 用 `Api-Key` header + 自有 endpoint，**不是 OpenAI Images 形状**，接入需要适配层【官方文档】；它的 **`seed` / `negative_prompt` / 风格参考**是我们在 OpenAI 兼容接口里**得不到**的能力，说明"同一能力在不同 provider 的可得性差别很大"——这正是要做能力探测的原因。

### 4.4 Midjourney（无 OpenAI 兼容接口，仅作参照）

- **Character Reference（`--cref`）**：可带多张参考图 URL；`--cw 100` 默认尽量保留脸 / 发 / 服装，`--cw 0` 只关注脸；**"Image Prompts and References as inspiration to guide new creations, not to copy them exactly"**；"super detailed features, like certain freckles or specific logos on shirts, might not come out exactly right"；**真实人物照片通常不会长得一模一样**；文档（2025-02 快照）写明 cref 可用于 MJ / Niji v6（[官方文档（Wayback 快照）](https://web.archive.org/web/20250215160852/https://docs.midjourney.com/hc/en-us/articles/32162917505293-Character-Reference)）【官方文档】。
- **对本项目**：`--cref` 是 Discord / Web 参数，**不是 OpenAI Images API 的参数**；截至检索日未找到官方公开 API 文档（**未证实**是否提供官方 API）。因此 cref **无法直接接入本项目**，只能作为"参考图一致性上限与失败模式"的参照：**连顶级产品的文档都写"不是精确复制"**，我们更不应该向用户承诺"每次都长得一模一样"。

### 4.5 能力对比

| 能力 | OpenAI Images（GPT Image） | Gemini（Nano Banana） | Ideogram API | Midjourney | 本项目可行性 |
| --- | --- | --- | --- | --- | --- |
| 文生图 | ✅ | ✅ | ✅ | ✅（产品内） | ✅ |
| 多图参考 | ✅ 最多 16 张 | ✅ 最多 14 张（4 角色 + 10 对象） | ⚠️ 角色 1 张 + 风格最多 10 张 | ✅ 多张 cref | ⚠️ 需探测 |
| 每角色独立绑定 | ❌（参考图是全局的） | ⚠️（官方写明"最多 4 个角色"） | ❌（1 张） | ❌（灵感式） | ❌ 精确绑定不可行 |
| 布局 / bbox 控制 | ❌（mask 只作用第一张图） | ❌ | ❌ | ❌ | ❌ |
| 图内文字 | ⚠️ 强但放置/清晰度受限 | ⚠️ 强，建议"先文本后图像" | ✅（主打 Typography） | ⚠️ | ❌ 关键文字不放图内 |
| 风格参考 | ⚠️ 通过 edits 参考图 | ✅ Pro 支持 3 张风格参考 | ✅ 最多 10 张 | ✅ `--sref` | ⚠️ 可实验 |
| `seed` | ❌ 未在 API 参考列出 | 未在此页承诺 | ✅ | ✅ | ❌ 不要依赖可复现 |
| `negative_prompt` | ❌ | ❌（建议正向描述） | ✅ | ❌ | ❌ 用正向措辞替代 |
| 透明背景 | ✅ 部分模型支持 | 未在此页承诺 | ✅（Background Control） | ❌ | ⚠️ 可实验 |
| OpenAI Images 兼容 | ✅ 本身 | ❌ | ❌ | ❌ | ✅ 仅 OpenAI 兼容服务 |

> **结论**：**在 OpenAI 兼容接口内，可依赖的能力只有"文生图 + 参考图（edits）+ 尺寸 + 质量"**；文字、布局、seed、negative prompt、每角色绑定都不应作为设计前提。【推断，基于上述官方文档】

### 4.6 文字渲染与风格控制的最终判断

1. **图内文字**：只用于"风格化 SFX / 背景装饰字 / 非关键标牌"；**对白、旁白、标题、页码必须走文字层**【官方文档 + 论文一致指向】。
2. **风格控制**：**风格锁（固定 prompt）+ 可选风格参考图 + 角色卡色板**三层叠加；不要指望"风格权重"这种参数（OpenAI 没有暴露）。Gemini 官方 best practice 还建议"用正向语义描述代替 'no cars' 这类否定式"（"Use Semantic Negative Prompts"）【官方文档】——对应到本项目，"no text, no bubbles, no border" 应该改成 "**leave clean, unlettered negative space in the upper-left for balloons**" 这类正向措辞，并把否定式作为次要补充【推断，可 A/B】。
3. **角色一致性**：**"清晰单角色参考图 + 简短身份锁 + 少量多视角"** 是当前文档与论文共同支持的最优组合；**"多角色同格 + 相近外观"是最大失败源**【论文 + 官方文档】。

---

## 5. 评估方法

### 5.1 人工评分表（rubric）

**这是本项目的"金标准"**。建议 7 个维度 + 1 个总体偏好，5 分制，配 1/3/5 锚点，3 名评分者盲评（不告知生成条件）：

| 维度 | 1 分 | 3 分 | 5 分 |
| --- | --- | --- | --- |
| 角色身份（脸 / 发 / 服装 / 道具） | 完全不同人 | 可认出但细节漂移 | 关键特征全对 |
| 在场角色与数量 | 缺人 / 多人 / 身份混淆 | 正确但有歧义 | 与剧本完全一致 |
| 风格一致性 | 各格画风混乱 | 大体一致 | 线条 / 色板 / 光影统一 |
| 文本-画面对齐 | 与 beat/scene/camera 矛盾 | 部分匹配 | 场景 / 动作 / 镜头全对 |
| 叙事连续性 | 格间无因果 / 视线断裂 | 勉强连贯 | 转场、视线、因果清晰 |
| 构图与可读性 | 杂乱、无留白、像被裁切 | 可用 | 主体清楚、留白适合放气泡 |
| 文字层质量 | 溢出 / 遮挡 / 顺序错 | 可读但有瑕疵 | 完全贴合、尾巴指向正确、顺序正确 |
| 总体偏好 | — | — | 两两比较胜率 |

**参考**：DiffSensei 人工评估用"文本-图像对齐、风格一致性、角色一致性、画质、总体偏好"5 项【论文】；StoryGen 用 1–5 分评 alignment / style / content / quality【论文】；DreamStory 用两两比较（20 人 × 100 次）【论文】。本项目维度是它们的超集（多了"在场角色数"与"文字层"，因为我们有文字层）。

**必须同时记录的"失败类型"**（用于统计而非平均分）：身份互换、缺角色、多角色、服装变化、道具消失、画风漂移、图内出现文字 / 边框 / 水印、气泡遮挡人物、阅读顺序错误。

### 5.2 数据集 / 基准

| 基准 | 规模 | 面向 | 对本项目的用法 |
| --- | --- | --- | --- |
| MangaZero（DiffSensei） | 43,264 页 / 427,147 格 / 48 部 | 定制漫画生成（角色 + 布局 + 对白框） | 参考其标注维度与人工评估设计；**不可用于训练**（版权 / 研究用途）【论文】【仓库】 |
| Manga109 | 109 部 / 10,602 页 / 103,850 格 | 漫画理解 / 检测 | 作为"漫画任务有多难"的参照【论文（DiffSensei 表 1）】 |
| StorySalon（StoryGen） | ~2,000 本 / 3.5 万+ 对 | 儿童绘本式叙事 | 说明数据多样性需求【论文】 |
| DS-500（DreamStory） | 100 故事 + 400 合成（0/1/2/3 主体） | 开放域多主体一致性 | 其"主体数分组评估"值得借鉴【论文】 |
| ViStoryBench | 80 故事 / 344 角色 / 509 参考图 / 10 风格 / 12 指标 / 30+ 方法 | 多镜头故事可视化（含商业模型） | **评估指标清单与"Copy-Paste 作弊"警示的最佳来源**【论文】 |
| VinaBench（CVPR 2025） | 带 commonsense / discourse 约束的叙事 | 一致性 + 忠实度 | 提醒"叙事约束"也应评估【论文】 |
| DreamBench++ | 多模态 GPT 自动评测，7 个模型 | 个性化图像生成 | "VLM-as-judge 可与人对齐"的证据，但需校准【论文】 |
| T2I-CompBench++ | 8,000 prompt / 4 大类 / 8 子类 / 11 模型 | 组合性 | 属性绑定 / 关系 / 计数是普遍弱点【论文】 |
| GenEval | 对象共现 / 位置 / 计数 / 颜色 | 细粒度对齐 | 明确指出 FID / CLIPScore 只能整体衡量，不适合实例级分析【论文】 |

**注意**：这些基准**任务设定不同**（单图 / 序列 / 漫画页），**不能跨基准比分数**，只能借鉴"评什么、怎么评"【推断】。

### 5.3 自动指标及其适用边界

| 指标 | 度量什么 | 需要什么 | 会被什么"作弊" | 本项目可用性 |
| --- | --- | --- | --- | --- |
| FID | 生成分布 vs 真实分布的距离 | 大量样本 + Inception 网络 | 4 张图没意义；分布级而非实例级【论文（FID 原文）】 | ❌ 样本太少 |
| CLIPScore | 图文整体对齐 | CLIP 模型 | 对构图 / 身份 / 细节不敏感；对需要上下文的描述较弱【论文】 | ❌ 本地无模型；VLM 可替代 |
| DINO / CLIP 图像相似度 | 与参考图的相似度 | 检测 + 特征 | **Copy-Paste 直接拉满**（ViStoryBench 专门做 Copy-Paste Detection）【论文】 | ❌ 本地无模型 |
| DreamSim / D&C-DS | 感知相似度 / 多主体一致性 | 专用模型 | 仍需检测与裁剪【论文】 | ❌ 本地无模型 |
| LPIPS（帧间） | 感知连续性 | 专用模型 | 会惩罚"合理的姿态变化"【推断】 | ❌ |
| 检测式（GenEval / T2I-CompBench） | 对象 / 计数 / 颜色 / 位置 | 目标检测模型 | 需要检测器；空间关系 / 属性绑定仍是弱项【论文】 | ❌ 本地无模型 |
| **VLM-as-judge** | rubric / 两两比较 | 视觉 LLM API | 幻觉、位置偏差；ViStoryBench 明确列为局限【论文】 | ✅ **可外部调用，作为半自动 QA** |
| **复制粘贴检测** | 是否直接贴参考图 | 几何归一化特征（ViStoryBench）/ 或简单感知哈希 | 检测不到"语义复制"【论文】 | ⚠️ 浏览器 aHash 只能抓近似重复，作警告不作门槛【工程经验】 |
| OCR 文字准确率 | 图内文字是否正确 | OCR | 仅当模型渲染文字时才有意义【论文（AnyText / TextDiffuser）】 | ❌ 本地无 OCR |

**结论**：**本地无法计算任何"论文级"自动指标（都需要第三方模型）**；本项目可行的自动评估只有 ①**VLM 评分 / 两两比较**（外部 API，成本可控）、②**浏览器端感知哈希检测近似重复**（零依赖）、③**人工 rubric**。ViStoryBench 的人工相关性数据显示部分自动指标与人工评分的 Kendall τ 仅 0.26–0.50，因此**自动分数只能用于回归预警，不能作为最终判断**【论文】。

### 5.4 不要做的事

- 不要用 4 张图算 FID / CLIPScore 然后下结论；
- 不要把"角色相似度高"当作"一致性好的唯一证据"（会被 Copy-Paste 作弊）；
- 不要跨基准比较分数；
- 不要把 VLM 分数当绝对真值（幻觉 / 位置偏差）；
- 不要在没有缓存与多 seed 的情况下，把单次生成的差异当作模型能力差异。

### 5.5 本项目评估协议（建议）

1. **固定 12 个故事 × 2 种画风**（同一批故事用于所有条件），记录每格 `prompt`、参考图哈希、模型、时间戳（依赖 §6.2 #3 的元数据）。
2. **A/B 条件**（每条一个假设，不要一次全改）：
   - H1：角色参考套件（3 图）> 首格锚点（1 图）> 无参考（文本锁）；
   - H2：正向构图措辞（negative space）> 纯否定式（no text / no border）；
   - H3：参考图在场时"短身份锁" vs 完整身份锁；
   - H4：有 / 无风格板。
3. **人工盲评**：3 人 × 每条件 4 格 × 12 故事；用两两比较 + 7 维 rubric；报告胜率与简单一致性（如完全一致比例），并给出原始计数而不是只给均值。
4. **自动辅助**：VLM 对每格输出 JSON（身份 1–5 / 服装 1–5 / 对齐 1–5 / 文字伪影 bool / 构图 1–5 / 问题列表），并与人工分数对比校准；浏览器 aHash 检测相邻格近似重复。
5. **成本与延迟**：记录每故事出图调用数、耗时、缓存命中率；把"每故事成本"作为与质量并列的指标。

---

## 6. 可落地清单与不可行清单

### 6.1 约束重述

- 后端只用 Python 标准库（`urllib` / `json` / `hashlib` / `zlib` 等），不装第三方包；
- 图像生成只走 **OpenAI 兼容的 `/images/generations` 与 `/images/edits`**；
- 前端原生 JS / CSS / Canvas，无构建、无框架；
- 不部署 GPU、不训练模型、不引入外部工作流。

### 6.2 可落地清单（按收益 / 成本排序，共 15 项）

| # | 建议 | 收益 | 成本 | 依赖 | 失败模式 | 优先级 |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | **图像能力探测 + 错误分类**：对每个 baseUrl 记录"是否支持 edits / 多图 / mask / `input_fidelity` / size / `n>1` / 响应格式"，并在 `/api/test` 里同时测图像；错误区分"端点不支持（404/400）"与"鉴权 / 限流（401/429）"与"超时"，只对"不支持"回退文生图 | 高（避免静默降级与重复计费） | 低 | 服务商文档 + 1–2 次测试调用（需用户同意，因为要花钱） | 探测本身花钱；误判导致不必要回退；服务商行为变化 | **P0** |
| 2 | **模型 / 版本守卫**：调 `GET /v1/models` 读 `shutdown_date`（官方推荐做法）+ 维护小型静态过期名单；UI 明确提示 `gpt-image-1` 已 shutdown，让用户选择替代模型；**不自动改配置** | 高（直连 OpenAI 当前必然失败） | 低 | `/models` 端点；[官方 deprecations](https://developers.openai.com/api/docs/deprecations) | 兼容服务没有 `/models` 或字段；误报警告；用户坚持用旧名 | **P0** |
| 3 | **出图缓存 + 元数据 sidecar**：以 `sha256(规范化 prompt + 参考图哈希 + 模型 + size + quality + provider)` 为 key；同 key 直接复用并标"cached"；每张图旁写 `<name>.json`（prompt / 模型 / 参考图 / 时间 / 延迟 / 能力开关 / 人工评分占位） | 高（可复现、可评估、省调用） | 低 | `hashlib` / `json`（标准库） | 服务商静默升级导致缓存过期（用 TTL / 手动失效）；存储膨胀；prompt 里含个人信息 | **P0** |
| 4 | **角色参考套件 + 多图 `/images/edits`**：每角色生成 2–3 张干净参考图（特写 / 全身正面 / 3/4），统一浅灰背景、无文字、与漫画同风格；`n=2` 候选人工挑一张冻结；之后每格传 2–3 张参考图 + 简短身份锁 | 高（研究级共识 + 官方工作流） | 每角色 2–4 次出图 + 前端/服务端适配多文件字段 | edits 多图支持（官方最多 16 张）【官方文档】；多文件字段名需探测（`image` / `image[]` / `images`） | 服务只支持 1 图；参考图互相冲突 / 生成拼贴；参考图风格污染；角色套件自身不一致 | **P0** |
| 5 | **确定性页面版式 + 文字层 + 导出**：引入 `layoutTemplate`（4-koma / 2×2 / 1+3 / 3+1）与 `readingOrder`；气泡带归一化锚点 + 尾巴 + 自适应换行 + 拖拽；Canvas 按 2× 导出 PNG；对白 / SFX 继续留在文字层 | 高（可交付、可读、可编辑） | 中（前端工作量） | 浏览器 Canvas / CSS Grid；同源图片（现有 `/data/gen` 已同源）；CJK 字体 | Canvas 被跨域图污染；字体加载时序；文字溢出 / 遮挡；导出与屏幕视图不一致 | **P0** |
| 6 | **提示词合同 v2**：正向措辞替代否定式；加入"构图分区 / 在场角色位置 / 视线 / 表情 / 连续性（上一格状态）/ 单格说明"；参考图在场时缩短身份锁；token 预算上限；校验 `panel.characters` 名字必须匹配角色卡 | 中高 | 低 | 提示词编译器；LLM 规划 schema | prompt 过长；约束互相冲突；模型仍画文字 / 边框；正向留白反而让画面空 | **P0** |
| 7 | **锚点策略 A/B + 多候选**：三种锚点（首格 / 角色套件 / 两者都传）+ 首格生成 `n=2–3` 候选人工选一张冻结；记录每种策略的身份 / 姿态多样性 / 失败率 | 高（用数据代替猜测） | 每故事多 1–3 次出图 + 3 人盲评 | 出图预算；评分人力 | 候选相似度高；选择偏差；服务商无 seed 导致重复实验不可比 | **P1** |
| 8 | **视觉 QA（VLM-as-judge）+ 连续性检查**：用支持视觉的 chat 模型，一次喂 4 格 + 角色卡 + beat，输出结构化问题清单（身份 / 服装 / 道具 / 在场人数 / 文字伪影）；先提示再人工确认 | 中高（把"显然错了"拦住） | 每故事 1–2 次 chat 调用 | 支持图像输入的 chat 端点（OpenAI 兼容服务多数支持，需探测） | VLM 幻觉 / 位置偏差；对细节不敏感；成本；隐私（把用户上传图发给第三方） | **P1** |
| 9 | **局部修复（mask inpainting）**：前端画 mask → `/images/edits` + mask + 原图 + 参考 → 只改脸部 / 服装区域；支持 `input_fidelity=high`（若可用）；失败可回退整格重画 | 中（避免整格重画导致身份又漂） | 每次修复 1 次出图 | mask 支持；mask 与原图同尺寸 + alpha 通道（官方要求）【官方文档】 | mask 是 prompt-based，未必贴合【官方文档】；修复区域与周围有缝；修复后身份漂移 | **P1** |
| 10 | **风格板 + 场景 / 道具圣经**：生成 1 张"风格板"作为可选风格参考；LLM 规划时额外产出 `locations`（色板 / 建筑锚点）与 `props`（状态变化），编译进 prompt | 中（减少背景 / 画风漂移） | 1 次出图 + 规划 schema | edits 支持风格参考图 | 风格板压过内容；场景圣经过死；token 膨胀 | **P1** |
| 11 | **并行绘制 + 进度 / 取消**：锚点格先出，第 2–4 格（及分支 / 对照组）并发 2–3 路；每格独立进度；支持取消 | 中（墙钟时间） | 低-中 | 前端并发控制；服务商限流 | 429 / 限流；并发导致重复计费（若超时后重试）；UI 状态竞争 | **P2** |
| 12 | **导出 / 分享**：Canvas 出 2048px PNG（含标题 / 分隔 / 气泡 / 页码）；可选打印 CSS | 中（交付物） | 低-中 | Canvas；字体；同源资源 | 文件过大；字体缺字；导出视图与阅读视图不一致 | **P2** |
| 13 | **复制粘贴 / 近似重复检测**：浏览器把相邻格缩到 8×8 灰度算 aHash，Hamming 距离 < 阈值时给"疑似重复"警告（不阻断） | 中（防"一致性 = 抄图"） | 低 | Canvas；纯 JS | 不是语义级；阈值难定；误报 | **P2** |
| 14 | **透明背景角色合成（实验性）**：背景板 + 透明角色 + Canvas 合成 | 低-中（ precise 多角色合成的唯一路径） | 高（光影 / 遮挡难做） | 透明背景输出（部分 GPT Image 模型支持）【官方文档】 | 边缘光晕；光影不匹配；遮挡错误；内容政策 | **P2（实验）** |
| 15 | **原生 Gemini / Ideogram 适配器（仅在约束放宽时）** | 中（能力更强） | 中 | 非 OpenAI 兼容 API；适配层 | 违反当前约束；维护成本；锁定 | **P2（条件性）** |

### 6.3 关键项展开（P0 核心 6 项的验收口径）

1. **能力探测 / 错误分类**
   - 验收：`/api/test` 返回图像能力开关；`/images/edits` 返回 401/429/超时时**不**静默回退文生图；只有明确的"端点不存在 / 参数不支持"才回退；`config.json` 不含 Key 的探测结果缓存在本地。
2. **模型守卫**
   - 验收：直连 OpenAI 且 `imageModel=gpt-image-1` 时，**在花钱之前**给出可操作错误信息（引用 deprecations 日期 + 推荐替代）；`/models` 有 `shutdown_date` 时优先用线上数据。
3. **缓存 + 元数据**
   - 验收：同一（prompt / 参考图 / 模型 / size / quality）第二次请求命中缓存并显示"cached"；每张 PNG 旁有同名 JSON；`sha256` 用标准库实现。
4. **角色参考套件 + 多图**
   - 验收：12 个故事 × 3 种锚点策略的人工胜率有结论；失败率不高于基线；每故事出图调用数与成本被记录。
5. **确定性版式 + 文字层 + 导出**
   - 验收：4 种模板可切换；`readingOrder=ltr/rtl` 都正确；320px 宽下无文字溢出；导出 PNG 与阅读视图版式一致；**图像内不出现对白文字**。
6. **提示词合同 v2**
   - 验收：12 个故事 A/B 中"图内文字 / 边框 / 水印"出现率下降；`prompt` 长度有上限；`panel.characters` 与角色卡不匹配时报错而不是静默全角色入镜。

### 6.4 建议实施顺序

1. **第 0 步（不改模型行为）**：#1 能力探测、#2 模型守卫、#3 缓存与元数据 —— 全是"省钱 + 可复现"的地基。
2. **第 1 步（输入契约）**：#6 提示词合同、#4 角色参考套件 —— 先把"喂给模型的东西"变对。
3. **第 2 步（输出所有权）**：#5 版式 + 文字层 + 导出 —— 把"模型不该管的事"拿回来。
4. **第 3 步（用数据说话）**：#7 锚点 A/B、#8 视觉 QA —— 有了 #3 的元数据才能做。
5. **第 4 步（体验与稳健）**：#9 局部修复、#10 风格 / 场景圣经、#11 并行、#12 导出、#13 重复检测。
6. **可选**：#14、#15。

### 6.5 不可行清单（当前约束内）

| 不可行项 | 为什么不可行 | 最近的可行替代 |
| --- | --- | --- |
| 在零依赖后端内跑 StoryDiffusion / DiffSensei / DreamStory / StoryGen / Make-A-Story | 都需要 PyTorch / diffusers / GPU / 自有 checkpoint（各自官方仓库要求）【仓库】 | 借鉴其"输入契约 + 输出分离"思想，用 API + 前端近似（§6.2 #4/#5） |
| 训练或加载每角色 LoRA / DreamBooth / IP-Adapter / ControlNet | 需要 GPU / 训练栈；OpenAI Images API 未暴露此类参数【官方文档】 | 角色参考套件（多图 edits）+ 简短身份锁 |
| 一次 API 调用精确控制多角色 bounding box / 姿态 / 遮挡 | API 只有全局参考图 + 单 mask（且 mask prompt-based）【官方文档】；研究方案靠 masked cross-attention【论文】 | 剧本层限制"每格 ≤2 个有台词角色"；远景 / 剪影处理群像 |
| 端到端生成"一页多格 + 可读对白 + 正确阅读顺序"的整页漫画 | 模型文字 / 构图不可控【官方文档】；ViStoryBench 连评估都排除单图多格【论文】 | 每格单独生成 + 确定性合成（§3.4） |
| 保证"像素级"身份一致 / 100% 复刻 | 无任何模型 / 文档承诺；官方明说会失败【官方文档】；Midjourney 文档写"不是精确复制"【官方文档】 | 定义可量化验收（rubric + 失败率），把一致性当概率目标 |
| 精确复刻真人 / 受版权保护角色 | 政策与法律风险；Midjourney 明说真人照片"不会一模一样"【官方文档】 | 原创角色；避免真实人物 / 已有 IP 参考图 |
| 本地计算 CLIP / DINO / FID / OCR 等指标 | 都需要第三方模型，违反零依赖【推断】 | 人工 rubric + VLM-as-judge（外部 API）+ 浏览器 aHash |
| 依赖未公开的 provider 参数 / 内部接口 | 不可验证、易失效 | 能力探测 + 显式能力矩阵（§6.2 #1） |
| 用 prompt 完全消除图内文字 / 边框 / 水印 | 构图与文字控制是官方承认的短板【官方文档】 | 正向留白措辞 + 后期裁切 / 局部修复 + QA 拦截 |
| 通过 Midjourney `--cref` 直接接入 | cref 是 Discord / Web 参数，非 OpenAI Images 形状；官方公开 API 未证实【官方文档/未证实】 | 不接入；把 cref 文档当作"参考图一致性上限"的参照 |

### 6.6 决策树（遇到不同 provider 时怎么选）

- 支持 **多图 edits** → 用角色参考套件 + 上一格（3 张以内）+ 短身份锁；否则 → 单参考图（优先角色套件而非首格）→ 否则 → 文本锁 + 更多候选。
- 支持 **mask** → 做局部修复；否则 → 整格重画 + 缓存对比。
- 支持 **`input_fidelity=high`** → 身份相关请求都带上；否则 → 依赖参考图本身质量。
- 支持 **`seed`** → A/B 实验固定 seed；否则 → 多样本 + 缓存 + 报告分布而不是单点。
- 返回 **`url`** → 服务端下载落盘（现有实现已做）；返回 **`b64_json`** → 解码落盘；两者都要支持（现有实现已兼容）。
- `GET /models` 有 **`shutdown_date`** → 直接用它做模型守卫；否则 → 静态名单 + 提示。

---

## 7. 风险、合规与版本漂移

| 风险 | 触发 | 影响 | 缓解 |
| --- | --- | --- | --- |
| 模型 / 版本漂移 | `gpt-image-1` 已 shutdown；`gpt-image-2` 也已宣布 deprecated【官方文档】 | 直连失败 / 静默行为变化 | #2 模型守卫；记录模型字符串与时间；缓存带 TTL |
| API 兼容性差异 | 第三方"OpenAI 兼容"只实现子集 | 静默降级 / 重复计费 | #1 能力探测；错误分类；不吞 401/429 |
| 成本与延迟 | 单格最长约 2 分钟【官方文档】；多候选 / 多图会放大 | 体验差 / 费用失控 | 缓存；并发；quality 分级（草稿 low / 成稿 high）；调用预算上限 |
| 内容政策 | 真人肖像、暴力、色情、版权角色 | 请求被拒 / 账号风险 | UI 明确提示；不提交真人照片作角色锁；失败时给出可读错误 |
| 隐私 | 用户上传的角色参考图 / 含个人信息的 prompt 被发给第三方 | 合规风险 | 本地留存 Key；不上传非必要图片；QA 时告知用户数据会发往模型服务 |
| 版权 | 生成"某漫画风格" / 使用 MangaZero 类数据 | 法律 / 学术伦理 | 不训练；不使用受版权素材做参考；生成结果标注 AI 生成 |
| 溯源 | OpenAI 生成图带 C2PA、Gemini 带 SynthID【官方文档】 | 转存 / 重编码可能丢失元数据 | 保留原始文件；在 UI / 导出中显式标注"AI 生成" |
| 评估有效性 | VLM 幻觉、Copy-Paste 作弊、样本小 | 错误结论 | 人工盲评为主；同时记录失败类型；报告原始计数 |
| 可访问性 / 字体 | CJK 字体缺字、竖排、行禁则 | 文字层不可读 | 系统字体栈 + 行禁则测试；导出前字体加载完成检查 |
| 单点供应商 | 全部押注一个 provider | 服务变化即全线受影响 | 能力矩阵 + 决策树（§6.6）；把"换 provider"当成配置而非代码改动 |

**监控清单（建议每月跑一次）**：
- 官方 deprecations 页是否新增图像模型下线；
- 本项目用到的每个 provider 的 `/models` `shutdown_date`；
- 能力探测结果是否变化（edits / 多图 / mask / size）；
- 缓存命中率、失败率（按状态码分桶）、每故事成本、p50/p95 延迟；
- 人工 rubric 趋势 + "图内文字 / 边框"出现率 + "近似重复"告警率。

---

## 8. 参考资料

**论文（arXiv 原文 / HTML）**
- StoryDiffusion: [arXiv:2405.01434](https://arxiv.org/abs/2405.01434) ｜ [官方仓库](https://github.com/HVision-NKU/StoryDiffusion)
- DiffSensei: [arXiv:2412.07589](https://arxiv.org/abs/2412.07589) ｜ [官方仓库](https://github.com/jianzongwu/DiffSensei) ｜ MangaZero 数据集见仓库说明
- DreamStory: [arXiv:2407.12899](https://arxiv.org/abs/2407.12899) ｜ [项目页](https://dream-xyz.github.io/dreamstory) ｜ [官方代码仓库](https://github.com/hehuiguo/IR-Diffusion)
- Intelligent Grimm / StoryGen: [arXiv:2306.00973](https://arxiv.org/abs/2306.00973) ｜ [官方仓库](https://github.com/haoningwu3639/StoryGen)
- Make-A-Story: [arXiv:2211.13319](https://arxiv.org/abs/2211.13319) ｜ [官方仓库](https://github.com/ubc-vision/Make-A-Story)
- IP-Adapter: [arXiv:2308.06721](https://arxiv.org/abs/2308.06721)
- ControlNet: [arXiv:2302.05543](https://arxiv.org/abs/2302.05543)
- DreamBooth: [arXiv:2208.12242](https://arxiv.org/abs/2208.12242)
- LoRA: [arXiv:2106.09685](https://arxiv.org/abs/2106.09685)
- TextDiffuser: [arXiv:2305.10855](https://arxiv.org/abs/2305.10855)
- AnyText: [arXiv:2311.03054](https://arxiv.org/abs/2311.03054)
- The Manga Whisperer (Magi): [arXiv:2401.10224](https://arxiv.org/abs/2401.10224) ｜ [仓库](https://github.com/ragavsachdeva/magi)
- LayoutDM: [arXiv:2303.08137](https://arxiv.org/abs/2303.08137)
- FID（Heusel et al., 2017）: [arXiv:1706.08500](https://arxiv.org/abs/1706.08500)
- CLIPScore: [arXiv:2104.08718](https://arxiv.org/abs/2104.08718)
- GenEval: [arXiv:2310.11513](https://arxiv.org/abs/2310.11513)
- T2I-CompBench++: [arXiv:2307.06350](https://arxiv.org/abs/2307.06350)
- DreamBench++: [arXiv:2406.16855](https://arxiv.org/abs/2406.16855)
- ViStoryBench: [arXiv:2505.24862](https://arxiv.org/abs/2505.24862)
- VinaBench: [arXiv:2503.20871](https://arxiv.org/abs/2503.20871)

**官方文档 / 官方仓库**
- OpenAI Image generation guide: <https://developers.openai.com/api/docs/guides/image-generation>
- OpenAI Images edit API 参考: <https://developers.openai.com/api/reference/resources/images/methods/edit>
- OpenAI Deprecations（含 `gpt-image-1` shutdown 2026-10-23、`GET /models` 的 `shutdown_date`）: <https://developers.openai.com/api/docs/deprecations>
- OpenAI "Introducing 4o Image Generation"（产品级能力与 C2PA）: <https://openai.com/index/introducing-4o-image-generation/>
- Gemini image generation（Nano Banana，14 张参考图 / 4 角色上限 / 360 view / Sequential art / 文字建议 / SynthID）: <https://ai.google.dev/gemini-api/docs/image-generation>
- Ideogram API Overview（Typography / Custom Models）: <https://developer.ideogram.ai/v1/ideogram-api/api-overview>
- Ideogram 3.0 Character endpoint（角色参考 1 张 / 风格参考最多 10 张 / seed / negative_prompt）: <https://developer.ideogram.ai/api-reference/images/generate/ideogram-3-character>
- Midjourney Character Reference（`--cref` / `--cw`，2025-02 快照）: <https://docs.midjourney.com/docs/character-reference> ｜ 快照：<https://web.archive.org/web/20250215160852/https://docs.midjourney.com/hc/en-us/articles/32162917505293-Character-Reference>
- SynthID（Google DeepMind）: <https://deepmind.google/technologies/synthid/>

**本项目内参照（只读，未修改）**
- `storycanvas.py::generate_image()`（单参考图 + 任意错误回退）
- `web/app.js::drawPending()`（串行绘制）、`bubbleStyle()`（固定气泡角位）、`exportJSON()`（无图像导出）
- `server.py::_test()`（仅测 chat）
- `config.example.json`（默认 `imageModel: gpt-image-1`）

---

## Appendix A. 可测试的提示词 / 数据模板

> 以下为**可测试模板**，非已验证结论；所有模板都应配合 §6.2 #3 的缓存与 #7 的 A/B 使用。

**A.1 角色参考套件（每角色 2–3 次调用）**

```text
# 半身特写（参考图 1）
Character reference sheet, head-and-shoulders portrait of {character_lock_compact},
front view, neutral expression, flat even studio lighting, plain light gray background,
{style_lock}, no text, no labels, no border, no watermark.

# 全身正面（参考图 2）
Full-body character turnaround of the same character, front view, A-pose,
same face, same hairstyle, same outfit, same color palette, plain light gray background,
{style_lock}, no text, no labels.

# 3/4 视角（参考图 3，可选）
Three-quarter view of the same character, same face, same outfit, same palette,
plain light gray background, {style_lock}, no text.
```

要点：背景统一浅灰、**无文字标签**、与目标漫画同一风格；一次 `n=2` 候选人工挑选；不要把"一张大设定表"当作单张参考图传入。

**A.2 面板 prompt 合同（参考图在场时的精简版）**

```text
[STYLE] {style_lock}
[SCENE] {location}, {time_of_day}, {weather}, background anchors: {background_anchors}
[CAST] {character_a_short_lock} positioned {left third}, gaze toward {character_b},
expression {expression}; {character_b_short_lock} positioned {right third}, ...
[ACTION] {action}
[CAMERA] {camera}
[CONTINUITY] {previous_panel_state}, {prop_state}
[COMPOSITION] single panel, clean unlettered negative space in the {top-left} for balloons;
no speech balloons, no panel borders, no captions, no watermark.
```

要点：
- 参考图在场 → 身份用**短锁**（`{character_a_short_lock}`），避免与构图 / 动作指令互相压制（对应 DiffSensei 的 β 权衡【论文】）；
- 参考图不在 → 用现有完整 `[LOCKED CHARACTER]` 文本锁；
- 否定式放在末尾且数量有限；正向描述优先（Gemini 官方 best practice）【官方文档】。

**A.3 视觉 QA（VLM-as-judge）输出 JSON 约定**

```json
{
  "identity": {"character_a": 1, "character_b": 1},
  "outfit": {"character_a": 1, "character_b": 1},
  "present_characters": ["character_a"],
  "expected_characters": ["character_a", "character_b"],
  "alignment": 1,
  "style_consistency": 1,
  "composition": 1,
  "text_artifacts": false,
  "issues": ["character_b missing", "outfit color changed"],
  "confidence": "low|medium|high"
}
```

要点：分数只用于**回归预警与排序**，不作为最终质量判断；输出必须与人工盲评对比校准；`issues` 用固定词表便于统计。
