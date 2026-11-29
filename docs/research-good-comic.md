# 什么是好的漫画：面向 StoryCanvas 的可执行研究综述

> 版本：2026-11-29  
> 范围：四格漫画的叙事、分镜、构图、阅读顺序、节奏、对白/气泡、字体、信息密度、色彩、角色一致性；以及这些规则如何落到 AI 生成提示词、UI 与验收。  
> 方法：优先使用漫画理论原著、出版社/平台官方创作者指南、职业 letterer 规范、同行评审的眼动/认知实验。每个关键结论后附来源；无法核实的内容标注「未证实」。  
> 结论先行：好漫画不是「四张漂亮的图」，而是**用可读的顺序、清晰的因果、有效的省略、节制的文字和一致的视觉身份，让读者在格子之间完成意义建构，并在最后一格得到情绪或认知上的回报**。

---

## 0. 一页结论（TL;DR）

### 0.1 一句话定义

**好漫画 = 可读的阅读路径 + 可追踪的因果链 + 有意味的省略 + 有节制的文字 + 一致的视觉身份 + 有回报的结尾。**

四格漫画是最小的叙事闭环：它不是四个独立画面，而是「起 → 承 → 转 → 合」四次认知状态变化。第三格必须「转」，第四格必须「合/钩」，否则四格只是四张插画。

### 0.2 十条可执行结论

1. **先定阅读方向，再谈风格。** 中文四格用从左到右、从上到下；日式漫画用从右到左。同一作品不要混用。网格布局中，读者约 **91%–94%** 会走 Z-path；左上角入口占 **96%**。[Cohn 2013](https://doi.org/10.3389/fpsyg.2013.00186) [Cohn & Campbell 2015](https://doi.org/10.1002/acp.3086)
2. **四格必须按「起承转合」排序。** 四格搞笑漫画的实验里，原始顺序的趣味评分 **2.99/4**，打乱顺序只有 **1.05/4**；第三格是「turn」，第四格是「punchline」。[Osaka et al. 2014](https://doi.org/10.1038/srep05828)
3. **每格只承担一个动作/一个焦点。** 读者在无文字漫画中平均约 **1.7 秒/格**；随机顺序会增加注视次数与回看。信息过载的格子会被读漏。[Foulsham et al. 2016](https://doi.org/10.1002/acp.3229)
4. **对白越少越好，且必须补充画面没有的信息。** 平台规范建议每格 **≤3 个气泡**、每泡 **1–2 句**；McCloud 更直接：如果半格都被文字盖住，就该「用画多说一点」。[WEBTOON Handbook, pp.10–12](https://webtoons-static.pstatic.net/creator101/en/pdf/Creators-Resource-Handbook-Updated.pdf) [McCloud 2006, ch.7](https://archive.org/details/MakingComics-StorytellingSecretsOfComics)
5. **气泡是阅读顺序的一部分。** 在西方/中文阅读方向中，气泡按从左到右、从上到下读；同一格内左边的角色先说话。气泡尾指向嘴，尾端约在气泡到人物距离的 **50%–60%** 处。[Eisner 1985, p.26](https://wwnorton.com/books/9780393331264) [Klein](https://kleinletters.com/BalloonPlacement.html) [Blambot](https://blambot.com/pages/comic-book-grammar-tradition)
6. **镜头变化要服务故事，而不是为了变化而变化。** McCloud 的示例用 8 格固定中景 + 2 个特写来突出重点；他还警告：两格之间视角转得太大，人物会像「换了位置」。[McCloud 2006, pp.18–23, 33](https://archive.org/details/MakingComics-StorytellingSecretsOfComics)
7. **给气泡留白，不要把关键信息放在气泡位。** 竖屏条漫的官方建议是格与格至少 **200px**，场景转换留 **600–1000px**；四格则应在构图中预留一个干净角。[WEBTOON Handbook, p.12](https://webtoons-static.pstatic.net/creator101/en/pdf/Creators-Resource-Handbook-Updated.pdf)
8. **角色一致性靠「锚点 + 参考图 + 逐格复述」，不靠一句「same character」。** 至少锁定 5 项：脸/眼、发型、服装剪影与主色、标志道具、色板。多角色同格是 AI 的已知弱项。[WEBTOON Handbook, p.20](https://webtoons-static.pstatic.net/creator101/en/pdf/Creators-Resource-Handbook-Updated.pdf) [RaCig](https://arxiv.org/abs/2506.12517) [DiffSensei](https://arxiv.org/abs/2412.07589)
9. **AI 不要把对白画进图里。** 文字渲染即使可用，也是高风险项；把气泡、旁白、拟声词放在 HTML/矢量层，才能控制字号、对比、换行与本地化。[OpenAI Image prompting](https://developers.openai.com/api/docs/guides/image-prompting)
10. **用 0–2 分评分表放行。** 12 项、总分 24；≥20 且无 0 分才发布；出现「图中文字」「气泡盖脸」「角色 ≥2 锚点不一致」「对比不足」直接判 0，必须重画。见 §5.4。

### 0.3 关键数字速查

| 指标 | 建议值 | 依据 |
|---|---|---|
| 面板数 | 正好 4 格 | 四格赛事规则；本项目 `PANEL_COUNT=4` |
| 每格气泡 | ≤2 个（硬上限 3） | WEBTOON 官方 ≤3；四格更小，取 ≤2 |
| 每泡字数 | ≤20 个汉字 | 本项目规范；WEBTOON「1–2 句」 |
| 每格字数 | ≤40 个汉字 | 由 2 泡 × 20 字推导 |
| 全篇对白 | ≤7 条 | 本项目规范 |
| 文字覆盖面积 | 目标 ≤25%，硬上限 50% | McCloud「半格文字就过多」；25% 为工程目标 |
| 单格阅读时间 | ≈1.7 秒 | Foulsham et al. 2016 实验 |
| 景别种类 | 4 格至少 2 种 | McCloud 示例 + 工程推导 |
| 色彩数量 | 3–5 种 | McCloud 平涂理论 + 工程推导 |
| 明度层 | 3 层（黑/中/白） | 行业惯例 + 工程推导 |
| 角色锚点 | 5 项全中 | WEBTOON 角色表 + 工程规范 |
| 字号（1024px 面板） | 24–32px | WEBTOON 800px 宽 12–30px 换算 |
| 文字对比度 | ≥4.5:1 | WCAG 2.2 SC 1.4.3 |
| 竖屏格间距 | ≥200px；场景转换 600–1000px | WEBTOON Handbook p.12 |
| 美漫样本转场 | 动作接动作 65%、主体接主体 20%、场景接场景 15% | McCloud 1993, pp.74–75（单期样本） |
| 网格 Z-path | 91%–94% | Cohn 2013；Cohn & Campbell 2015 |

---

## 1. 好漫画的构成要素

### 1.1 叙事：每一格都要改变状态

好漫画的底层不是「画」，而是「事件的选择与排列」。Eisner 把面板定义为从连续经验中切出的「冻结」片段；作者的任务是安排事件顺序，让读者用经验补上格子之间的空隙。[Eisner 1985, pp.38–39](https://wwnorton.com/books/9780393331264)

因此，判断一格是否「有事发生」，不要问「画得好不好」，而要问：

- 这一格开始时，角色/读者知道什么？
- 这一格结束时，什么变了？（信息、关系、位置、情绪、风险）
- 如果删掉这一格，下一格还成立吗？如果成立，这一格就是冗余。

四格尤其如此：p1 建立欲望/问题，p2 升级/阻碍，p3 反转/揭示/决定，p4 后果/笑点/选择。第三格是「意义发生」的地方；第四格是「意义结算」的地方。[Osaka et al. 2014](https://doi.org/10.1038/srep05828)

> **来源**：[Eisner 1985, pp.38–40](https://wwnorton.com/books/9780393331264)；[McCloud 1993, ch.3](https://archive.org/details/UnderstandingComicsTheInvisibleArtByScottMcCloud)；[Osaka et al. 2014](https://doi.org/10.1038/srep05828)

### 1.2 分镜：面板是时间的容器

McCloud 把格子之间的空白称为 gutter；读者在 gutter 中完成「closure」（闭合），把不连续的画面连成连续的时间与空间。漫画的力量来自「省略」：作者不画的部分，由读者的经验补全。[McCloud 1993, ch.3](https://archive.org/details/UnderstandingComicsTheInvisibleArtByScottMcCloud)

Eisner 进一步指出：面板不是「镜头技术」的产物，而是创作过程的一部分；作者必须从第一格起控制读者的注意力，并规定阅读顺序。但他也承认一个现实：**作者无法阻止读者先翻到最后一格**，所以每一格必须自足，页面必须有清晰的路径。[Eisner 1985, pp.38–40](https://wwnorton.com/books/9780393331264)

对四格的可执行含义：

- 不要用「读者会自己脑补」来掩盖因果断裂；gutter 补的是动作之间的间隔，不是逻辑的缺口。
- 每一格都要有「可独立识别的状态」，这样即使读者回看，也能重新定位。
- 页面/条漫的留白不是浪费，是让 closure 发生的空间。

> **来源**：[McCloud 1993, ch.3](https://archive.org/details/UnderstandingComicsTheInvisibleArtByScottMcCloud)；[Eisner 1985, pp.38–40](https://wwnorton.com/books/9780393331264)

### 1.3 构图：一个焦点 + 可读的眼动路径

McCloud 的「选择框架」（choice of frame）包括：框多紧、拉多远、裁剪/平衡/倾斜如何影响读者对世界的印象。他提醒：读者喜欢变化和多样性，但**不要为了变化而变化**，否则会分散读者对故事真正变化的注意。[McCloud 2006, pp.18–23](https://archive.org/details/MakingComics-StorytellingSecretsOfComics)

好构图的三个实用判据：

1. **缩略图测试**：把画面缩到 20% 大小，仍能一眼看出主体与动作。
2. **眯眼测试**：眯眼后，主体与背景的明度差是否还在？如果糊成一团，失败。
3. **单焦点测试**：这一格最想让人看的是什么？如果有两个同等强度的焦点，读者会犹豫。

McCloud 还指出：读者会主动过滤信息，作者可以在画之前就「剪掉」不重要的东西，让读者看到的就是你希望他们看到的。[McCloud 2006, p.35](https://archive.org/details/MakingComics-StorytellingSecretsOfComics)

> **来源**：[McCloud 2006, pp.18–23, 35](https://archive.org/details/MakingComics-StorytellingSecretsOfComics)；[Eisner 1985, p.39](https://wwnorton.com/books/9780393331264)

### 1.4 阅读顺序：Z-path 与右起

这是证据最强的一条。Cohn 让 145 名读者给空白面板排序，发现：

- 2×3 网格：**94.1%** 走 Z-path（左上 → 右 → 下）。
- 有明确左上角面板时：**96%** 从左上开始。
- 出现「blockage」（一根长竖条阻断整行）时：**91/145** 的读者选择先竖着读，而不是强行走 Z-path。
- 面板被大间距分开时：Z-path 仍有 **71.7%**；错位（staggering）时 **90%**。
- 漫画阅读经验越多，越愿意偏离 Z-path；常读日漫的人更可能从右上开始。[Cohn 2013](https://doi.org/10.3389/fpsyg.2013.00186)

Cohn & Campbell 的后续实验把网格 Z-path 定在 **91%**；完全 blockage 时 Z-path 降到 **10% 以下**；间距越大，越容易被 Gestalt 邻近性拉走。[Cohn & Campbell 2015](https://doi.org/10.1002/acp.3086)

Eisner 从创作侧给出同一结论：气泡和文字按「从左到右、从上到下」读；作者必须规定顺序，但读者随时可能跳读。[Eisner 1985, p.26, pp.39–40](https://wwnorton.com/books/9780393331264)

**可执行规则**：

- 中文四格：Z-path，左上入口；日式：右上入口，右到左。
- 不要在一个作品里混用两种方向；不要在四格里玩「先读下面再读上面」的实验性布局（除非你明确要实验）。
- 不要用一根长竖条阻断整行；不要让面板重叠到读者需要猜「哪一个先」。
- 气泡位置也要服从同一方向：左先右后，上先下后。

> **来源**：[Cohn 2013](https://doi.org/10.3389/fpsyg.2013.00186)；[Cohn & Campbell 2015](https://doi.org/10.1002/acp.3086)；[Eisner 1985, p.26, pp.39–40](https://wwnorton.com/books/9780393331264)

### 1.5 节奏：四格节拍与「每格 1.7 秒」

Foulsham 等人的眼动实验让读者看 6 格无文字漫画（Peanuts），发现：

- 平均阅读时间约 **10 秒/篇**，即 **≈1.7 秒/格**。
- 原始顺序比随机顺序读得更快、注视更少；随机顺序需要更多回看。
- 第一格被看得更久（「laying a foundation」）。
- 98% 的面板至少被注视一次；约 40% 的眼跳发生在面板之间；回看（regression）占 36%–39%。[Foulsham et al. 2016](https://doi.org/10.1002/acp.3229)

这说明：

- 每格的信息量必须能在约 1.7 秒内被「抓取」；超过这个量，读者会回看或迷惑。
- 第一格可以承担稍多的建立信息，但不能因此塞两个动作。
- 读者会回看，所以连续性要「可复查」：同一个道具、同一侧脸、同一服装不能一格一变。

Eisner 把「timing」视为漫画成功的关键：面板的大小、数量、排列决定时间的感受；大格/多格可以延长一个瞬间，小格/密格可以加速。[Eisner 1985, pp.25–26](https://wwnorton.com/books/9780393331264) 条漫平台则把这一点工程化：用「impact panel」在关键情绪/转折处放大画面。[WEBTOON Handbook, p.13](https://webtoons-static.pstatic.net/creator101/en/pdf/Creators-Resource-Handbook-Updated.pdf)

条漫平台还建议一屏最多 2 个面板，给画面留出呼吸空间。[WEBTOON Handbook, p.11](https://webtoons-static.pstatic.net/creator101/en/pdf/Creators-Resource-Handbook-Updated.pdf)

> **来源**：[Foulsham et al. 2016](https://doi.org/10.1002/acp.3229)；[Eisner 1985, pp.25–26](https://wwnorton.com/books/9780393331264)；[WEBTOON Handbook, p.13](https://webtoons-static.pstatic.net/creator101/en/pdf/Creators-Resource-Handbook-Updated.pdf)

### 1.6 对白/气泡：少而准，且不重复画面

Eisner 说得很直接：气泡是一种「不得已的装置」——它试图把声音变成可见的东西；气泡的排列、与说话者的关系，参与时间的度量。气泡必须按规定顺序读，读者才知道「谁先说」。[Eisner 1985, p.26](https://wwnorton.com/books/9780393331264)

McCloud 把文字与图像的关系分为几类：word-specific、picture-specific、duo-specific、additive、parallel、montage、interdependent。最强的是 **interdependent**：文字和图像各自贡献对方没有的信息，合起来产生新的意义；最容易冗余的是 duo-specific：文字和图像说同一件事，读者被喂了两遍。[McCloud 1993, pp.152–158](https://archive.org/details/UnderstandingComicsTheInvisibleArtByScottMcCloud)

McCloud 在 *Making Comics* 里给了一个更可操作的阈值：**「Keep your word count under control. If half of every panel is covered in words, you might want to consider saying more with the pictures.」**（控制字数；如果每格有一半被文字盖住，就该考虑用画多说一点。）[McCloud 2006, ch.7](https://archive.org/details/MakingComics-StorytellingSecretsOfComics)

**可执行规则**：

- 每格 ≤2 个气泡（硬上限 3）；每泡 ≤20 个汉字；全篇 ≤7 条。
- 文字覆盖面积目标 ≤25%，硬上限 50%。
- 删掉对白，画面还能说明「发生了什么」；那么对白应该提供「为什么/潜台词/反差」，而不是报幕。
- 旁白只在 p1 用，且 ≤1 条；不要用旁白解释画面已经说清楚的事。

> **来源**：[Eisner 1985, p.26](https://wwnorton.com/books/9780393331264)；[McCloud 1993, pp.152–158](https://archive.org/details/UnderstandingComicsTheInvisibleArtByScottMcCloud)；[McCloud 2006, ch.7](https://archive.org/details/MakingComics-StorytellingSecretsOfComics)

### 1.7 字体：可读性优先于风格

WEBTOON 的官方手册给出移动端经验值：标准文字 **12–30px**；判断标准是「读者是否需要眯眼」，需要就是太小。[WEBTOON Handbook, p.10](https://webtoons-static.pstatic.net/creator101/en/pdf/Creators-Resource-Handbook-Updated.pdf)

WEBTOON 还建议气泡内文字堆成菱形（中间宽、上下窄），以提高可读性。[WEBTOON Handbook, p.11](https://webtoons-static.pstatic.net/creator101/en/pdf/Creators-Resource-Handbook-Updated.pdf)

WCAG 2.2 给出更硬的可访问性阈值：普通文字与背景的对比度至少 **4.5:1**；大号文字（≥24px，或 ≥18.66px 粗体）至少 **3:1**。[WCAG 2.2 SC 1.4.3](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html)

Blambot 的 lettering 规范补充了「字体语法」：

- 强调通常用 **bold italic**（而不是 plain bold）。
- 不要用 em/en dash；用双连字符表示打断。
- 省略号只有三个点；不要用四个点。
- 同一作品保持字族与字重体系；不要每个角色换一种字体（除非有叙事理由）。
- 拟声词不要随便加标点；标点会让它显得「幼稚/卡通」。[Blambot](https://blambot.com/pages/comic-book-grammar-tradition)

**可执行规则**：

- 1024×1024 面板：正文 **24–32px**；最小不低于 20px。
- 气泡内文字与气泡底色对比 ≥4.5:1；如果气泡是半透明/彩色，必须实测。
- 一个作品最多 1 个字族、2 个字重；角色区分靠气泡形状/尾/排版，不靠换字体。
- 中文没有大小写，Blambot 的 crossbar-I 等拉丁规则不适用；但「双连字符/省略号/强调」逻辑可迁移。

> **来源**：[WEBTOON Handbook, p.10](https://webtoons-static.pstatic.net/creator101/en/pdf/Creators-Resource-Handbook-Updated.pdf)；[WCAG 2.2 SC 1.4.3](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html)；[Blambot](https://blambot.com/pages/comic-book-grammar-tradition)

### 1.8 信息密度：一格的预算

把前面几条合起来，一格的信息预算可以写成：

- **1 个主动作**（谁做了什么）；
- **1 个焦点**（读者第一眼该看什么）；
- **≤2 个气泡**；
- **≤40 个汉字**；
- **≤3 个背景细节**（不参与叙事的装饰性细节）；
- **1 个情绪/信息变化**。

这不是说每格只能画一个人；而是说，除了主体和主动作，其他元素都应该退到背景。McCloud 的「读者会过滤信息」和 Eisner 的「encapsulation」都支持这一点：面板是从连续经验中切出的一个片段，片段内部的元素要服务于这个片段的叙事任务。[McCloud 2006, p.35](https://archive.org/details/MakingComics-StorytellingSecretsOfComics) [Eisner 1985, p.39](https://wwnorton.com/books/9780393331264)

> **来源**：[McCloud 2006, p.35](https://archive.org/details/MakingComics-StorytellingSecretsOfComics)；[Eisner 1985, p.39](https://wwnorton.com/books/9780393331264)；[Foulsham et al. 2016](https://doi.org/10.1002/acp.3229)

### 1.9 色彩/黑白：形式与情绪的选择

McCloud 在 *Understanding Comics* 的色彩章节里提出一个关键区分：彩色会「物化」对象——我们更意识到物体的物理形式；黑白则更容易让读者把注意力放在情绪/主观经验上。他还说：**平涂彩色的大师，首先是形式与构图的大师**。[McCloud 1993, p.189](https://archive.org/details/UnderstandingComicsTheInvisibleArtByScottMcCloud)

这不是说彩色更「高级」或黑白更「艺术」，而是说：

- 彩色适合强调**物理在场、地点、道具、视觉奇观**；
- 黑白/低饱和适合强调**情绪、记忆、主观视角、压迫感**；
- 平涂彩色如果形式/构图不成立，会显得廉价；黑白如果明度层次不成立，会糊成一团。

**可执行规则**：

- 每个作品 3–5 种主色；其中 1 个强调色只给关键道具/情绪点。
- 即使彩色，也要在灰度下检查 3 个明度层（黑/中/白）；主体与背景至少有一个明度差。
- 关键图形（脸、手、道具）与背景的对比参考 WCAG 非文本对比 **3:1**（类比适用，不是漫画研究结论）。[WCAG 2.2 SC 1.4.11](https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast.html)
- 黑白作品用 3 组值：实黑、网点/灰、留白；不要用 10 种灰。

> **来源**：[McCloud 1993, p.189](https://archive.org/details/UnderstandingComicsTheInvisibleArtByScottMcCloud)；[WCAG 2.2 SC 1.4.11](https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast.html)；[WEBTOON Handbook, p.24](https://webtoons-static.pstatic.net/creator101/en/pdf/Creators-Resource-Handbook-Updated.pdf)

### 1.10 角色一致性：五个锚点

WEBTOON 官方角色设计表明确要求：**BE CONSISTENT**；用全身参考、表情、服装、色板来保持角色一致；色板可以放在画布角落随时对照。[WEBTOON Handbook, p.20](https://webtoons-static.pstatic.net/creator101/en/pdf/Creators-Resource-Handbook-Updated.pdf)

AI 研究也把「角色身份/服装一致性」列为生成漫画的两大挑战之一；多角色场景尤其难控制。[RaCig](https://arxiv.org/abs/2506.12517) [DiffSensei](https://arxiv.org/abs/2412.07589)

**五个锚点**（建议直接写进角色卡与验收表）：

1. **脸型与眼睛**：脸型、眼型、瞳色、眼距、眉毛。
2. **发型**：长度、分缝、刘海、发色、扎法。
3. **服装剪影 + 主色**：轮廓（长外套/短夹克/裙/裤）、主色、材质。
4. **标志道具**：钥匙、眼镜、绷带、背包等；位置固定。
5. **色板**：3 个主色 + 1 个强调色；每格重复。

**可执行规则**：

- 每格 prompt 逐字重复同一段角色锁；不要用「same as before」。
- 用第一格作为参考图；参考图只用于身份，不用于构图（否则会复制姿势/背景）。
- 每格生成后做 5/5 检查；任意 2 项不一致 → 重画。
- 缩略图/剪影测试：不看颜色，能否认出角色？

> **来源**：[WEBTOON Handbook, p.20](https://webtoons-static.pstatic.net/creator101/en/pdf/Creators-Resource-Handbook-Updated.pdf)；[RaCig](https://arxiv.org/abs/2506.12517)；[DiffSensei](https://arxiv.org/abs/2412.07589)

### 1.11 拟声词：声音的形状，不是文字的装饰

SILENT MANGA AUDITION 的规则很有启发：无对白漫画可以完全靠画面讲故事，但**拟声词（onomatopoeia）是允许且鼓励的**；它应该被画进艺术里，成为声音的形状。这里的「画进艺术」指视觉整合，不等于必须由图像模型生成；本项目用 overlay 实现同样的整合。规则还允许「!?」这类标点，但强调它们必须**增强**角色表情，而不是**替代**表情。[SMA Rules §1.1, §3.2](https://www.manga-audition.com/rules-guidelines)

Blambot 补充：拟声词不是对白；它用字体、大小、方向、质感传达声音的强度与属性；大多数情况下不要加感叹号。[Blambot](https://blambot.com/pages/comic-book-grammar-tradition)

**可执行规则**：

- 每格 ≤1 个拟声词；全篇 ≤2 个。
- 拟声词放在留白/动作线附近，不要盖脸、不要盖关键道具。
- 拟声词用 overlay 层（HTML/矢量），不要交给图像模型生成，避免乱码。
- 拟声词不承担叙事信息；删掉它，故事仍然成立。

> **来源**：[SMA Rules §1.1, §3.2](https://www.manga-audition.com/rules-guidelines)；[Blambot](https://blambot.com/pages/comic-book-grammar-tradition)

---

## 2. 有证据支持的具体规则

### 2.1 证据分级：先分清「研究」与「教材/惯例」

本文把证据分成四类，避免把「行业习惯」伪装成「科学结论」：

| 类型 | 包含 | 强度 | 怎么用 |
|---|---|---|---|
| **对照实验/量化研究** | Cohn 2013；Cohn & Campbell 2015；Foulsham et al. 2016；Osaka et al. 2014 | **强** | 作为硬规则/默认值；注意样本与外部效度 |
| **理论教材/大师规范** | McCloud 1993/2006；Eisner 1985 | **中** | 作为设计原则；不是对照实验，但可操作性强 |
| **平台/行业官方规范** | WEBTOON Handbook；Blambot；Todd Klein；SMA；Kitakyushu | **中–强** | 作为平台/工艺约束；平台规范不等于普遍美学 |
| **工程推导/职业经验** | 25% 文字面积、3–5 色、5 锚点、24–32px、连续 3 格同景别 | **弱/未证实** | 作为默认阈值；用 A/B 或人工评审校准 |

**明确区分**：

- **有研究/教材支持**：阅读顺序、四格顺序、单格阅读时间、文字/图像互补、气泡顺序、角色表一致性。
- **行业惯例/经验**：镜头多样性、3–5 色、气泡面积 25%、每格 ≤2 泡、SFX ≤1、连续 3 格同景别警告。
- **未证实**：这些阈值在「四格 AI 漫画」上的最优值；没有直接 RCT。

### 2.2 规则表（R1–R20）

> 说明：`硬` = 不满足就重画；`软` = 不满足就警告/降分。证据强度只代表「该结论的支持程度」，不代表「违反就一定难看」。

> 表中的「≥90%」「≤3 个背景细节」「1 族 2 重」「3 人测试 80%」等，是本文的工程验收默认值，不是实验直接给出的常数；它们的依据是相邻的实验/教材结论，但具体数值需要在本项目样本上校准。

| # | 规则（可执行） | 量化判据 / 验收 | 证据类型 | 强度 | 来源 |
|---|---|---|---|---|---|
| **R1** | 四格 = 正好 4 个面板；一页；1×4、4×1、2×2 均可，但顺序不变 | `panel count == 4`；布局变化不改变语义；顺序必须唯一 | 平台规范 + 实验 | 强（格式）/中（布局） | [Kitakyushu](https://kitakyushu-mangataisho.com/en/outline)；[Cohn & Campbell 2015](https://doi.org/10.1002/acp.3086) |
| **R2** | 单一阅读方向 | 中文：LTR + 上到下；日式：RTL；同作品不混用；≥90% 转场沿主方向 | 实验 + 教材 + 规范 | 强 | [Cohn 2013](https://doi.org/10.3389/fpsyg.2013.00186)；[Eisner 1985, p.26](https://wwnorton.com/books/9780393331264)；[SMA §4.2](https://www.manga-audition.com/rules-guidelines) |
| **R3** | 用网格/Z-path；避免 blockage/overlap | 网格 Z-path 91%–94%；blockage 时 Z-path 约 31%（完全阻断 <10%）；不要用高 panel 阻断整行；不要 overlap 造成歧义 | 实验 | 强 | [Cohn 2013](https://doi.org/10.3389/fpsyg.2013.00186)；[Cohn & Campbell 2015](https://doi.org/10.1002/acp.3086) |
| **R4** | 起承转合；p3 转，p4 合/钩子 | p1 建立，p2 升级，p3 反转/揭示/决定，p4 后果/选择；打乱顺序趣味 1.05 vs 2.99 | 实验 + 平台规范 | 强（顺序）/中（语义标签） | [Osaka et al. 2014](https://doi.org/10.1038/srep05828)；[Kitakyushu](https://kitakyushu-mangataisho.com/en/outline) |
| **R5** | p1 交代谁/在哪/要什么；延迟交代必须有意图 | p1 含主角 + 地点 + 欲望/问题；若延迟建立，p1 必须抛出问题 | 教材 + 实验 | 中 | [McCloud 2006, pp.22–23](https://archive.org/details/MakingComics-StorytellingSecretsOfComics)；[Foulsham et al. 2016](https://doi.org/10.1002/acp.3229) |
| **R6** | 镜头变化服务故事；不要过度旋转/越轴 | 每个 `camera` 变化有叙事理由；不要无理由 180° 反打；越轴时插入中性/建立格 | 教材 + 职业惯例 | 中 | [McCloud 2006, pp.18–23, 33](https://archive.org/details/MakingComics-StorytellingSecretsOfComics) |
| **R7** | 4 格至少 2 种景别；转场用特写/插入；不要连续 3 格同景别 + 同角度 | `distinct shot scales >= 2`；p3 用 close-up/insert；连续 3 格 same scale+angle = 警告 | 教材示例 + 工程推导 | 弱–中 | [McCloud 2006, pp.18–23](https://archive.org/details/MakingComics-StorytellingSecretsOfComics)；[WEBTOON Handbook, p.12](https://webtoons-static.pstatic.net/creator101/en/pdf/Creators-Resource-Handbook-Updated.pdf) |
| **R8** | 一格一个焦点；1.7 秒可读；砍背景噪音 | 1 主体 + 1 主动作；≤3 个背景细节；3 人测试 80% 能在 1.7s 说出发生了什么（工程验收方法） | 教材 + 实验 | 中 | [McCloud 2006, p.35](https://archive.org/details/MakingComics-StorytellingSecretsOfComics)；[Foulsham et al. 2016](https://doi.org/10.1002/acp.3229) |
| **R9** | 为气泡预留留白；不要把关键信息放在气泡位 | 指定一个干净角 ≥25%–30%；气泡不盖脸/关键道具；竖屏格距 ≥200px，场景转换 600–1000px | 平台规范 + 惯例 | 中 | [WEBTOON Handbook, p.12](https://webtoons-static.pstatic.net/creator101/en/pdf/Creators-Resource-Handbook-Updated.pdf)；[Klein](https://kleinletters.com/BalloonPlacement.html) |
| **R10** | 每格 ≤3 气泡，四格建议 ≤2；每泡 1–2 句 | 硬上限 3；目标 ≤2；每泡 1–2 sentences | 平台规范 | 强（平台）/中（四格） | [WEBTOON Handbook, p.11](https://webtoons-static.pstatic.net/creator101/en/pdf/Creators-Resource-Handbook-Updated.pdf) |
| **R11** | 每泡 ≤20 汉字；每格 ≤40；全篇 ≤7；文字面积 ≤25%，硬上限 50% | 字符计数；气泡包围盒面积 / 面板面积；>50% 直接重画 | 平台规范 + 教材 + 工程 | 中 | [WEBTOON Handbook, p.11](https://webtoons-static.pstatic.net/creator101/en/pdf/Creators-Resource-Handbook-Updated.pdf)；[McCloud 2006, ch.7](https://archive.org/details/MakingComics-StorytellingSecretsOfComics) |
| **R12** | 对白必须补充画面没有的信息；不要复述画面 | 删掉对白后画面仍能说明动作 → 对白必须提供潜台词/内心/反差；不得只报幕 | 教材 | 中 | [McCloud 1993, pp.152–158](https://archive.org/details/UnderstandingComicsTheInvisibleArtByScottMcCloud) |
| **R13** | 旁白只在 p1；≤1 条 caption | `narration count <= 1`；p2–p4 无旁白；caption 只交代时间/地点/内心 | 项目规范 + 惯例 | 弱 | 本项目 `SYSTEM_PLAN`；[Blambot: Captions](https://blambot.com/pages/comic-book-grammar-tradition) |
| **R14** | 气泡顺序 = 阅读顺序；左先右后；tail 指嘴 50%–60%；不盖脸；不交叉；不相切 | 气泡位置排序；tail 端点；人脸 bbox；tangent 检查 | 教材 + 职业规范 | 中–强 | [Eisner 1985, p.26](https://wwnorton.com/books/9780393331264)；[Klein](https://kleinletters.com/BalloonPlacement.html)；[Blambot](https://blambot.com/pages/comic-book-grammar-tradition) |
| **R15** | 字号/对比/字族：800px 宽 12–30px；1024px 24–32px；对比 ≥4.5:1；1 字族 2 字重 | 计算 px；对比度；font-family 数量 | 平台规范 + 可访问性标准 | 强（对比/字号）/中（字族） | [WEBTOON Handbook, p.10](https://webtoons-static.pstatic.net/creator101/en/pdf/Creators-Resource-Handbook-Updated.pdf)；[WCAG 1.4.3](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html) |
| **R16** | SFX ≤1/格、≤2/篇；放留白；不加标点；用 overlay，不画进图 | 数量；位置；`imagePrompt` 不含 SFX 文本 | 平台规范 + 职业 + 工程 | 中 | [SMA §3.2](https://www.manga-audition.com/rules-guidelines)；[Blambot](https://blambot.com/pages/comic-book-grammar-tradition) |
| **R17** | 颜色 3–5 种；3 个明度层；1 个强调色；黑白 3 值；主体/背景 ≥3:1 | 色板计数；灰度直方图；强调色数量；对比度 | 教材 + 可访问性类比 + 工程 | 中（理论）/弱（计数） | [McCloud 1993, p.189](https://archive.org/details/UnderstandingComicsTheInvisibleArtByScottMcCloud)；[WCAG 1.4.11](https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast.html) |
| **R18** | 角色 5 锚点：脸/眼、发型、服装剪影+主色、标志道具、色板；逐格复述 lock；首格参考；5/5 | 5/5 检查；剪影测试；色板 delta | 平台规范 + AI 研究 + 工程 | 中 | [WEBTOON Handbook, p.20](https://webtoons-static.pstatic.net/creator101/en/pdf/Creators-Resource-Handbook-Updated.pdf)；[RaCig](https://arxiv.org/abs/2506.12517)；[DiffSensei](https://arxiv.org/abs/2412.07589) |
| **R19** | 图中不生成文字；对白/旁白/SFX 全用 HTML overlay | prompt 含 no-text 负向约束；OCR 检测图中无文字 | AI 文档 + 工程 | 强（可控性）/中（模型能力） | [OpenAI Image prompting](https://developers.openai.com/api/docs/guides/image-prompting)；本项目 `build_image_prompt` |
| **R20** | AI 一致性：每次复述关键约束；一次只改一个变量；参考图分角色；多角色 ≤2/格（工程建议） | prompt 含完整 lock；ref 图；单次单变量；每格角色数 ≤2（建议） | AI 文档 + 研究 | 中 | [OpenAI Image prompting](https://developers.openai.com/api/docs/guides/image-prompting)；[RaCig](https://arxiv.org/abs/2506.12517)；[DiffSensei](https://arxiv.org/abs/2412.07589) |

### 2.3 四格「起承转合」模板

| 格 | 叙事角色 | 画面任务 | 镜头建议 | 文字预算 | 失败信号 |
|---|---|---|---|---|---|
| **p1 起** | 建立 | 谁、在哪、想要什么/缺什么；一个 hook | wide/medium establishing；人或环境至少一个清楚 | ≤1 气泡 + 可选 1 旁白 | 地点不明；主角没有欲望/问题 |
| **p2 承** | 升级 | 行动、阻碍、代价；把 p1 的问题推大 | medium；保持屏幕方向；一个主动作 | ≤2 气泡 | 只是重复 p1；没有新信息 |
| **p3 转** | 反转/揭示/决定 | 让读者重新理解 p1–p2 的信息；最关键的一格 | close-up/insert；构图/色彩对比最强 | ≤1 气泡，或完全沉默 | 没有「啊」；只是过渡 |
| **p4 合** | 结算/钩子 | 后果、笑点、选择；p4 改变 p1–p3 的意义 | wide/medium；留出余味/负空间 | ≤1 气泡 | 只是总结；没有新意义；没有钩子 |

**四格测试**：

1. **删格测试**：删掉任意一格，故事是否还成立？如果成立，那一格可能冗余。
2. **重排测试**：把 p3 和 p4 对调，意义是否变弱？如果不变，p4 没有承担「合」。
3. **回看测试**：读完 p4 再回看 p1，是否产生新的理解？如果没有，p4 只是「下一格」。
4. **一句话测试**：能否用一句话说出「p3 揭示了什么」？说不出来，p3 没有「转」。

> **来源**：[Osaka et al. 2014](https://doi.org/10.1038/srep05828)；[Kitakyushu](https://kitakyushu-mangataisho.com/en/outline)；[McCloud 1993, ch.3](https://archive.org/details/UnderstandingComicsTheInvisibleArtByScottMcCloud)

### 2.4 量化阈值速查（按优先级）

| 优先级 | 阈值 | 规则 | 证据 |
|---|---|---|---|
| P0 | 4 格 | 正好 4 个面板 | 平台规范 |
| P0 | 单一方向 | 中文 LTR；日式 RTL；不混用 | 实验/教材 |
| P0 | p3 转、p4 合 | 四格结构 | 实验 |
| P0 | 图中无文字 | overlay 层 | AI 文档/工程 |
| P1 | ≤2 泡/格 | 硬上限 3 | 平台规范 |
| P1 | ≤20 字/泡 | 全篇 ≤7 条 | 平台/项目 |
| P1 | 文字面积 ≤25% | 硬上限 50% | 教材/工程 |
| P1 | 5/5 角色锚点 | 任一格检查 | 平台/AI 研究 |
| P1 | 对比 ≥4.5:1 | 气泡文字 | WCAG |
| P1 | 字号 24–32px @1024 | 移动端可读 | 平台/工程 |
| P2 | ≥2 种景别 | 4 格 | 教材/工程 |
| P2 | 3–5 色 | 每作品 | 教材/工程 |
| P2 | 3 明度层 | 彩色/黑白 | 教材/工程 |
| P2 | SFX ≤1/格 | overlay | 平台/工程 |
| P2 | 1.7s/格 | 3 人测试（工程验收） | 实验 |

---

## 3. 日漫/美漫/条漫的差异与对四格的适用性

### 3.1 三者对比

| 维度 | 美漫印刷 | 日漫 | 条漫/Webtoon | 对四格的转译 |
|---|---|---|---|---|
| **阅读方向** | 左→右、上→下（Z-path） | 右→左、上→下；跨页常作为一整张画布 | 上→下滚动；一屏一/两格 | 中文四格用 LTR；日式用 RTL；不要混用 |
| **页面单位** | 整页；网格/全页构图 | 整页/跨页；`hiki-goma`（翻页前的最后一格） | 无限竖向画布；一屏一/两格 | 四格是一页；2×2 或 1×4 都可，但顺序要唯一 |
| **分镜语法** | 动作接动作占多数；强网格 | aspect-to-aspect 更常见；重视 `ma`/留白 | 电影感；impact panel；竖向节奏 | 四格用「动作接动作 + 一个 aspect/特写」最稳 |
| **转场偏好** | McCloud 样本：65% 动作、20% 主体、15% 场景 | 常用 aspect-to-aspect 建立地点/情绪 | 用滚动距离控制时间；场景转换留大间距 | p1 建立、p2 动作、p3 特写/插入、p4 反应/余味 |
| **文字** | 气泡 grammar 严格；letterer 专业分工 | 气泡 + 手绘 SFX；文字可竖排 | ≤3 泡/格；1–2 句/泡；12–30px | ≤2 泡/格；≤20 字/泡；overlay |
| **色彩** | 全彩/有限色；平涂传统 | 黑白 + 网点为主；彩色也有 | 全彩；移动端优先 | 3–5 色；3 明度层；黑白用 3 值 |
| **角色** | 模型表/风格指南 | 角色设定表；表情/服装固定 | 官方角色设计表；色板 | 5 锚点 + 参考图 + 逐格 lock |
| **节奏** | 页翻；大格=时间 | 跨页/翻页；`hiki-goma` | 滚动；一屏一格；impact panel | 四格 1.7s/格；p3/p4 可放大（若布局允许） |
| **典型失败** | 文字过密；网格混乱 | 方向混用；留白变空洞 | 一屏太多泡；字号太小；滚动节奏拖 | 四格变四张插画；p3 没有转 |

> **来源**：[McCloud 1993, pp.74–79](https://archive.org/details/UnderstandingComicsTheInvisibleArtByScottMcCloud)；[Eisner 1985, pp.25–26, 38–40](https://wwnorton.com/books/9780393331264)；[SMA §3.3, §4.2](https://www.manga-audition.com/rules-guidelines)；[WEBTOON Handbook, pp.9–13](https://webtoons-static.pstatic.net/creator101/en/pdf/Creators-Resource-Handbook-Updated.pdf)

### 3.2 对四格的 6 条转译原则

1. **方向优先**：中文四格用 LTR；不要为了「日漫感」把整页做成 RTL，除非你从分镜到气泡都按 RTL 设计。
2. **结构借 yonkoma**：四格的核心是「起承转合」；p3 必须是「转」，p4 必须是「合/钩」。不要写成「起承承合」。
3. **分镜借美漫的 clarity**：四格空间小，最稳的是网格/清晰边界；不要玩复杂 blockage/overlap。
4. **情绪借日漫的 aspect-to-aspect**：如果 p3 不是动作高潮，可以是一格静物/空镜/局部特写，让读者停下来。McCloud 指出日本主流漫画常用 aspect-to-aspect 建立地点与情绪，时间会「停住」。[McCloud 1993, p.79](https://archive.org/details/UnderstandingComicsTheInvisibleArtByScottMcCloud)
5. **移动端借条漫**：如果四格要在手机上读，字号、对比、气泡数量按 Webtoon 标准；竖屏布局用 200px/600–1000px 间距。
6. **文字借美漫 lettering**：左先右后、tail 指嘴、不盖脸、不相切；这些几何规则在多数阅读方向下都成立，顺序随阅读方向翻转。

> **来源**：[McCloud 1993, p.79](https://archive.org/details/UnderstandingComicsTheInvisibleArtByScottMcCloud)；[SMA §3.3](https://www.manga-audition.com/rules-guidelines)；[WEBTOON Handbook, pp.9–13](https://webtoons-static.pstatic.net/creator101/en/pdf/Creators-Resource-Handbook-Updated.pdf)；[Klein](https://kleinletters.com/BalloonPlacement.html)

---

## 4. 初学者/AI 生成常见错误

### 4.1 初学者最常见的 10 个错误

| # | 错误 | 表现 | 为什么会发生 | 修正 | 来源 |
|---|---|---|---|---|---|
| 1 | 四格变四张插画 | 每格都好看，但删掉一格故事不变 | 把「画面」当目标，没有「状态变化」 | 用「删格测试/重排测试」；每格写一句「什么变了」 | [Osaka et al. 2014](https://doi.org/10.1038/srep05828) |
| 2 | 一格塞太多 | 两个动作、三个角色、五个道具 | 想把信息一次说完 | 一格一个主动作；≤3 背景细节；1.7s 测试 | [McCloud 2006, p.35](https://archive.org/details/MakingComics-StorytellingSecretsOfComics) |
| 3 | 对白复述画面 | 画面在跑，角色说「我在跑」 | 把对白当解释工具 | 用 interdependent：文字给潜台词/反差 | [McCloud 1993, pp.152–158](https://archive.org/details/UnderstandingComicsTheInvisibleArtByScottMcCloud) |
| 4 | 气泡盖脸/顺序错 | 读者先看到气泡还是先看到脸？谁先说？ | 先画图后塞字 | 预留干净角；左先右后；tail 指嘴 | [Eisner 1985, p.26](https://wwnorton.com/books/9780393331264)；[Klein](https://kleinletters.com/BalloonPlacement.html) |
| 5 | 镜头乱跳/越轴 | 两格之间人物左右互换 | 为「电影感」每格换角度 | 保持屏幕方向；变化服务故事；越轴加中性/建立格 | [McCloud 2006, pp.18–23, 33](https://archive.org/details/MakingComics-StorytellingSecretsOfComics) |
| 6 | 没有建立镜头 | 读者不知道在哪 | 直接从特写开始 | p1 交代 who/where/want；延迟要有意图 | [McCloud 2006, pp.22–23](https://archive.org/details/MakingComics-StorytellingSecretsOfComics) |
| 7 | 角色漂移 | 脸/发型/服装一格一变 | 没有角色表/参考 | 5 锚点 + 角色表 + 逐格 lock | [WEBTOON Handbook, p.20](https://webtoons-static.pstatic.net/creator101/en/pdf/Creators-Resource-Handbook-Updated.pdf) |
| 8 | 色彩过多/明度糊 | 每格都「彩虹」，缩略图看不清 | 把颜色当装饰 | 3–5 色；3 明度层；1 强调色 | [McCloud 1993, p.189](https://archive.org/details/UnderstandingComicsTheInvisibleArtByScottMcCloud) |
| 9 | 字体太小/对比不足 | 手机上要眯眼 | 按印刷尺寸设计 | 24–32px @1024；对比 ≥4.5:1；50% 预览 | [WEBTOON Handbook, p.10](https://webtoons-static.pstatic.net/creator101/en/pdf/Creators-Resource-Handbook-Updated.pdf)；[WCAG](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html) |
| 10 | 结尾总结而非钩子 | p4 说「这就是我的故事」 | 把「合」当总结 | p4 要改变意义/抛出选择；用回看测试 | [Osaka et al. 2014](https://doi.org/10.1038/srep05828) |

### 4.2 AI 生成特有的 8 个错误

| # | 错误 | 表现 | 原因 | 修正 | 来源 |
|---|---|---|---|---|---|
| 1 | 图中文字乱码 | 气泡里出现伪文字/错字 | 图像模型把文字当纹理 | 图中不生成文字；对白/SFX 用 HTML overlay | [OpenAI Image prompting](https://developers.openai.com/api/docs/guides/image-prompting) |
| 2 | 角色漂移 | 同一角色不同格脸/发/衣不同 | 每格独立生成；模型没有持久身份 | 5 锚点 + 完整 lock + 首格参考 | [RaCig](https://arxiv.org/abs/2506.12517) |
| 3 | 多角色失控 | 两个角色融合/换脸/少一个 | 多角色场景是已知弱项 | 每格 ≤2 角色；分角色参考；必要时拆格 | [DiffSensei](https://arxiv.org/abs/2412.07589) |
| 4 | 风格漂移 | 同一作品一会儿赛璐璐一会儿水彩 | 每格 prompt 只写「same style」 | 风格锁前置；每次复述关键约束 | [OpenAI Image prompting](https://developers.openai.com/api/docs/guides/image-prompting) |
| 5 | 叙事不连贯 | 每格都好看，但因果断裂 | 模型擅长单格，不擅长跨格因果 | 四格模板 + 因果链 + 删格测试 | [Chen & Jhala 2024](https://arxiv.org/abs/2409.17263) |
| 6 | 参考图改变构图 | 用了首格参考后，姿势/背景被复制 | 参考图同时传递身份与构图 | 参考图只用于身份；prompt 重申构图/动作 | [OpenAI Image prompting](https://developers.openai.com/api/docs/guides/image-prompting) |
| 7 | Prompt 过载/约束丢失 | 角色锁很长，模型只实现一半 | 约束太多、优先级不清 | 结构化分段；一次只改一个变量；前 5 锚点优先 | [OpenAI Image prompting](https://developers.openai.com/api/docs/guides/image-prompting) |
| 8 | 每格都「电影感」 | 全是特写/低角度，读者疲劳 | 把「变化」当「质量」 | 镜头节奏表；固定主镜头 + 关键特写 | [McCloud 2006, pp.18–23](https://archive.org/details/MakingComics-StorytellingSecretsOfComics) |

### 4.3 本项目现有实现的对照

> 这一节只做研究对照，不改代码。结论：**当前方向基本正确，主要缺口在「结构化字段 + 可验收指标 + UI 检查」。**

| 现有实现 | 对应规则 | 判断 | 建议 |
|---|---|---|---|
| `PANEL_COUNT=4`；prompt 要求「起承转合」 | R1/R4 | [对齐] 基本对齐 | 增加显式 `role` 字段（起/承/转/合），并校验 p3/p4 |
| 每格 1–2 条对白，总数 ≤7；每泡 ≤20 字；narration 只在 p1 | R10–R13 | [对齐] | 增加气泡面积/对比度/字数实时显示 |
| 角色卡英文描述逐字注入每格 | R18 | [对齐] | 增加 5 锚点勾选与参考缩略图；不要只靠长文本 |
| 首格作为后续格的参考图 | R18/R20 | [对齐] | 明确「只参考身份，不参考构图」；prompt 里重申动作/景别 |
| 图片 prompt 要求 no text/lettering/speech bubbles | R19 | [对齐] | 保留；再加 OCR 后检（可选） |
| prompt 要求留出气泡负空间 | R9 | [部分] | 从「留白」改为「指定哪个角留白」；每格不同 |
| 3 个固定气泡槽（左上/右下/左下） | R14 | [部分] | 最多 2 泡；加碰撞/盖脸检查；tail 方向 |
| 风格 preset 锁 | R17/R20 | [对齐] | 增加 3–5 色色板与明度检查 |
| 没有镜头枚举/连续性字段 | R6/R7 | [缺口] | 增加 `shotScale`、`angle`、`screenDirection` 字段 |
| 没有评分/验收 UI | §5.4 | [缺口] | 增加 12 项 0–2 评分与放行规则 |

---

## 5. 检查清单 + 0–2 评分表

### 5.1 生成前：Prompt 检查清单

- [ ] **Panel role**：这一格是 起/承/转/合？p3 是否真的「转」？
- [ ] **Shot**：景别（wide/medium/close-up/insert）+ 角度（eye/high/low/overhead）+ 主体。
- [ ] **Focal point**：一句话说清「读者第一眼该看什么」。
- [ ] **Scene + action**：地点/时间/光线 + 一个主动作；不要两个动作。
- [ ] **Character locks**：本格出现的每个角色，完整 lock 逐字复述。
- [ ] **Continuity**：角色在画面左/右、视线方向、道具位置；与上一格一致。
- [ ] **Negative space**：指定一个干净角（如 upper-left 30%）留给气泡。
- [ ] **Palette**：3–5 色；1 个强调色；写明颜色名/hex。
- [ ] **No text**：`No text, no lettering, no speech bubbles, no watermark, no frame border.`
- [ ] **No extras**：不要额外角色/道具/文字；不要改变发型/服装。
- [ ] **SFX**：如果要有拟声词，不要画进图；留给 overlay。
- [ ] **Style lock**：风格 preset 放在 prompt 最前，且每次复述。

**可直接用的 prompt 片段（英文，接在现有 compiler 后）**：

```text
[PANEL ROLE] Panel 3 of 4 — TURN. The brass key is revealed as the same key from the woman's dream.
[SHOT] Medium close-up, eye level, subject on the right third; keep the upper-left 35% clean for a speech balloon.
[FOCAL] One focal point: the brass key in the cat's collar; background soft and simple.
[CONTINUITY] Woman stage left, cat stage right; same screen direction as panel 2; no mirror flip; same mustard raincoat, black hair with blunt bangs, small mole under the left eye.
[PALETTE] Mustard yellow, ink black, cold teal; one warm brass accent on the key.
[NEGATIVE] No text, no lettering, no speech bubbles, no watermark, no frame border; no extra characters; keep hairstyle and outfit identical.
```

> 说明：这些字段不是「模型一定懂」的魔法词；它们的作用是**让约束可审查、可复用、可自动检查**。

### 5.2 生成后：人工检查清单

- [ ] 4 格，顺序一眼可辨；没有「先读下再读上」的歧义。
- [ ] p1 交代 who/where/want；p2 升级；p3 转；p4 合/钩。
- [ ] 每格 1.7 秒内能说出「发生了什么」；说不出来就简化。
- [ ] 每格 ≤2 气泡；每泡 ≤20 字；全篇 ≤7 条。
- [ ] 气泡不盖脸、不盖关键道具；tail 指嘴；不交叉、不相切。
- [ ] 气泡文字对比 ≥4.5:1；字号 ≥24px @1024；手机 50% 预览可读。
- [ ] 角色 5/5 锚点一致；剪影可辨；色板未漂移。
- [ ] 3–5 色；3 个明度层；1 个强调色；缩略图/眯眼测试通过。
- [ ] 图中没有文字/乱码；SFX 在 overlay 层且 ≤1/格。
- [ ] p4 改变意义或抛出选择；不是总结。
- [ ] 删格测试/重排测试/回看测试通过。

### 5.3 可自动化验收

| 检查 | 规则 | 建议实现位置 | 失败动作 |
|---|---|---|---|
| 面板数 | `panels.length === 4` | `normalize_story` / 前端 | 阻止保存 |
| 角色字段 | `panels[i].role ∈ {起,承,转,合}` 且各一次 | schema | 阻止生成 |
| 对白总数 | `sum(dialogue.length) <= 7` | schema/前端 | 警告/阻止 |
| 每格气泡 | `dialogue.length <= 2`（硬 3） | 前端 editor | 阻止添加 |
| 每泡字数 | `[...text].length <= 20` | 前端 editor | 阻止输入 |
| 旁白 | `narration count <= 1` 且只在 p1 | schema | 警告/阻止 |
| 景别 | `distinct(shotScale) >= 2` | 前端检查 | 警告 |
| 连续同景别 | 连续 3 格 `scale+angle` 相同 | 前端检查 | 警告 |
| 屏幕方向 | `screenDirection` 与上一格一致 | schema | 警告 |
| 角色名 | `characters` 都在角色表 | schema | 阻止生成 |
| 锚点 | 每格 prompt 含 5 个 anchor 关键词 | 前端检查 | 警告 |
| 色板 | `palette.length` 在 3–5 | schema | 警告 |
| SFX | 每格 ≤1，全篇 ≤2 | schema | 警告 |
| 气泡面积 | `bubbleArea / panelArea <= 0.25`（硬 0.5） | 前端测量 | 警告/阻止 |
| 对比度 | `contrast(text, bubbleBg) >= 4.5` | 前端计算 | 阻止发布 |
| 字号 | `fontSize >= 24` @1024 | 前端计算 | 警告 |
| 图中无文字 | prompt 含 no-text；OCR 无文字 | prompt 检查 + 可选 OCR | 阻止发布 |
| 角色一致性 | 5/5 人工勾选 | 评分 UI | 阻止发布 |

> 备注：`role`、`shotScale`、`angle`、`screenDirection`、`focalPoint`、`negativeSpace` 是建议新增字段；现有 schema 只有 `camera` 自由文本，无法稳定校验。

### 5.4 0–2 分评分表（12 项，总分 24）

> 评分方法：每项 0/1/2；0 = 失败/缺失，1 = 部分/不稳定，2 = 清楚且稳定。  
> **一票否决**：图中文字/乱码、气泡盖住主角脸、角色 ≥2 锚点不一致、文字对比 <3:1（24px 以上大字的绝对底线；本项目目标仍 4.5:1）、阅读顺序无法判断 → 总分记 0，必须重画。

| # | 维度 | 0 分 | 1 分 | 2 分 | 证据 |
|---|---|---|---|---|---|
| **C1** | 阅读顺序 | 方向不明；两种读法都说得通 | 方向清楚，但有一处需要回看/猜测 | 单一方向；≥90% 转场沿主方向；无 blockage/overlap 歧义 | [Cohn 2013](https://doi.org/10.3389/fpsyg.2013.00186)；[Cohn & Campbell 2015](https://doi.org/10.1002/acp.3086) |
| **C2** | 四格结构 | 四格无「转/合」；p4 只是总结 | p3 有转，但 p4 没结算；或 p1 缺建立 | p1 建立、p2 升级、p3 转、p4 合/钩；p4 改变意义 | [Osaka et al. 2014](https://doi.org/10.1038/srep05828) |
| **C3** | 镜头调度 | 四格同一景别/角度；或无理由越轴 | 有变化，但部分变化分散注意/让人物换位 | ≥2 景别；变化有叙事理由；屏幕方向稳定；p3 用特写/插入 | [McCloud 2006, pp.18–23, 33](https://archive.org/details/MakingComics-StorytellingSecretsOfComics) |
| **C4** | 单格信息量 | 一格多动作/多焦点；1.7s 读不完 | 一个主动作，但背景/次要信息抢眼 | 1 主体 + 1 主动作；≤3 背景细节；1.7s 可读 | [Foulsham et al. 2016](https://doi.org/10.1002/acp.3229)；[McCloud 2006, p.35](https://archive.org/details/MakingComics-StorytellingSecretsOfComics) |
| **C5** | 对白经济性 | >2 泡/格，或 >20 字/泡，或文字面积 >50% | 在数量内，但有冗余/啰嗦 | ≤2 泡；≤20 字；≤40 字/格；≤7 条；面积 ≤25% | [WEBTOON Handbook, p.11](https://webtoons-static.pstatic.net/creator101/en/pdf/Creators-Resource-Handbook-Updated.pdf)；[McCloud 2006, ch.7](https://archive.org/details/MakingComics-StorytellingSecretsOfComics) |
| **C6** | 图文互补 | 对白只是报幕/复述画面 | 文字和画面部分重复，但有少量新信息 | 文字给潜台词/内心/反差；删掉文字画面仍成立，合起来有新增意义 | [McCloud 1993, pp.152–158](https://archive.org/details/UnderstandingComicsTheInvisibleArtByScottMcCloud) |
| **C7** | 气泡可读性 | 盖脸；tail 错；对比 <3:1；字号 <20px | 可读，但有相切/交叉/位置别扭，或对比 3:1–4.5:1 | 不盖脸；tail 指嘴 50%–60%；无 tangent；对比 ≥4.5:1；字号 24–32px | [Eisner 1985, p.26](https://wwnorton.com/books/9780393331264)；[Klein](https://kleinletters.com/BalloonPlacement.html)；[Blambot](https://blambot.com/pages/comic-book-grammar-tradition) |
| **C8** | 留白/构图 | 没有留白；关键信息在气泡位；缩略图糊 | 有留白，但焦点弱/背景抢戏 | 一个干净角 ≥25%；焦点清楚；缩略图/眯眼测试通过 | [WEBTOON Handbook, p.12](https://webtoons-static.pstatic.net/creator101/en/pdf/Creators-Resource-Handbook-Updated.pdf)；[McCloud 2006, p.35](https://archive.org/details/MakingComics-StorytellingSecretsOfComics) |
| **C9** | 角色一致性 | ≥2 锚点不一致；换脸/换发/换衣 | 1 锚点不一致，或色板轻微漂移 | 5/5 锚点；剪影可辨；色板稳定 | [WEBTOON Handbook, p.20](https://webtoons-static.pstatic.net/creator101/en/pdf/Creators-Resource-Handbook-Updated.pdf)；[RaCig](https://arxiv.org/abs/2506.12517) |
| **C10** | 色彩/明度 | >6 色；明度糊；无强调 | 4–6 色；有明度问题但可读 | 3–5 色；3 明度层；1 强调色；主体/背景 ≥3:1 | [McCloud 1993, p.189](https://archive.org/details/UnderstandingComicsTheInvisibleArtByScottMcCloud)；[WCAG 1.4.11](https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast.html) |
| **C11** | 连贯性/因果 | 面板之间无因果；有孤儿格 | 因果链基本成立，但有一处跳跃 | 每格由上一格导致；无孤儿；p4 回收 p1 的欲望/问题 | [Eisner 1985, pp.38–40](https://wwnorton.com/books/9780393331264)；[McCloud 1993, ch.3](https://archive.org/details/UnderstandingComicsTheInvisibleArtByScottMcCloud) |
| **C12** | 结尾钩子 | p4 总结/无变化；没有钩子 | p4 有轻微揭示，但没有选择/后果 | p4 改变意义或抛出选择；最后画面有余味；不塞新信息 | [Osaka et al. 2014](https://doi.org/10.1038/srep05828) |

### 5.5 评分与放行规则

| 总分 | 判定 | 动作 |
|---|---|---|
| **20–24**，且无 0 分 | 可发布 | 进入终审；记录评分 |
| **16–19**，或恰好 1 个 0 分 | 需修改 | 针对最低项重画/改字；复评 |
| **≤15**，或 ≥2 个 0 分 | 打回 | 重做分镜/重写剧本，不要靠局部修图救 |
| 一票否决项触发 | 直接 0 | 必须重画，不进入总分 |

**建议的发布门槛（本项目）**：

- 四格 demo：≥22/24。
- 正式作品：≥20/24，且 C2/C9/C7 不得低于 1。
- 任何「图中文字」→ 直接重画，不讨论。

**分支续写（p5–p6）的额外约束**：p4 的钩子不要被分支立刻解释掉；p5 承接 p4 的选择，p6 给出后果/余味。分支不要求完整「起承转合」，但必须有因果、角色一致、气泡可读；同样过 §5.4 的评分表。分支不是「再加两页」，而是「p4 的后果展开」。

### 5.6 UI 映射

| UI 控件 | 默认值 | 校验/提示 | 对应规则 |
|---|---|---|---|
| 面板角色下拉 | 起/承/转/合 | 必须各一次；p3 不能为空 | R4 |
| 景别下拉 | wide/medium/close-up/insert | 4 格 <2 种 → 警告 | R7 |
| 角度下拉 | eye/high/low/overhead | 连续 3 格同角度 → 警告 | R6/R7 |
| 屏幕方向 | 左→右 / 右→左 | 与上一格不一致 → 警告 | R6 |
| 焦点输入 | 一句话 | 为空 → 阻止生成 | R8 |
| 留白角下拉 | 左上/右上/左下/右下 | 与气泡槽冲突 → 警告 | R9 |
| 对白编辑器 | 最多 2 泡 | 第 3 泡 → 阻止；字数实时计数 | R10/R11 |
| 气泡槽 | 左上/右下 | 最多 2 个；盖脸 → 警告 | R14 |
| 字号滑块 | 28px | <24px → 警告；50% 预览 | R15 |
| 对比度徽章 | 自动计算 | <4.5:1 → 阻止发布 | R15 |
| 字体族/字重 | 1 族 2 重 | >2 重 → 警告；中文避免伪粗体 | R15 |
| 角色锚点 | 5 个勾选框 | <5/5 → 阻止发布 | R18 |
| 色板 | 3–5 个色块 | 超出 → 警告；灰度预览 | R17 |
| SFX | 0/1 | >1 → 阻止；提示「overlay」 | R16 |
| 评分面板 | 12 项 0–2 | 自动算总分；0 分项高亮 | §5.4 |
| 阅读预览 | 50%/100% | 1.7s/格计时器（可选） | R8 |

---

## 6. 参考文献与来源

> 所有网页访问于 2026-11-29。页码以所引版本为准；McCloud 的页码来自 Internet Archive 扫描页图，Eisner 的页码来自 1985 Poorhouse 版扫描，Making Comics 页码来自 OCR 页眉。

### 6.1 一手来源（理论/教材）

1. **McCloud, S. (1993). *Understanding Comics: The Invisible Art.* HarperPerennial.**  
   全文扫描（含 pp.74–75、79、152–158、189）：https://archive.org/details/UnderstandingComicsTheInvisibleArtByScottMcCloud  
   引用页：pp.74–75（转场统计）、p.79（aspect-to-aspect）、pp.152–158（文字/图像组合）、p.189（色彩）。

2. **McCloud, S. (2006). *Making Comics: Storytelling Secrets of Comics, Manga and Graphic Novels.* HarperCollins.**  
   全文扫描：https://archive.org/details/MakingComics-StorytellingSecretsOfComics  
   引用页：pp.18–23（choice of frame / establishing shot）、p.33（flow/confusion）、p.35（selective attention）、ch.7（word count / balloon）。

3. **Eisner, W. (1985). *Comics and Sequential Art.* Poorhouse Press.**  
   出版社页面（2008 再版；页码为 1985 Poorhouse 版）：https://wwnorton.com/books/9780393331264  
   引用页：pp.25–26（timing / framing speech）、pp.38–40（the frame / encapsulation / panel as control）。

4. **Cohn, N. (2013). "Navigating Comics: An Empirical and Theoretical Approach to Strategies of Reading Comic Page Layouts." *Frontiers in Psychology* 4:186.**  
   https://doi.org/10.3389/fpsyg.2013.00186

5. **Cohn, N., & Campbell, H. (2015). "Navigating Comics II: Constraints on the Reading Order of Comic Page Layouts." *Applied Cognitive Psychology* 29:193–199.**  
   https://doi.org/10.1002/acp.3086  
   PDF：http://visuallanguagelab.com/P/NCHC_pagelayouts2.pdf

6. **Foulsham, T., Wybrow, D., & Cohn, N. (2016). "Reading Without Words: Eye Movements in the Comprehension of Comic Strips." *Applied Cognitive Psychology* 30:566–579.**  
   https://doi.org/10.1002/acp.3229  
   PDF：https://visuallanguagelab.com/P/TFDWNC_eyemovements.pdf

7. **Osaka, M., Yaoi, K., Minamoto, T., & Osaka, N. (2014). "Serial changes of humor comprehension for four-frame comic Manga: an fMRI study." *Scientific Reports* 4:5828.**  
   https://doi.org/10.1038/srep05828

### 6.2 平台/行业官方指南

8. **WEBTOON. *Creator's Resource Handbook.***  
   https://webtoons-static.pstatic.net/creator101/en/pdf/Creators-Resource-Handbook-Updated.pdf  
   引用页：p.10（12–30px）、p.11（≤3 泡/1–2 句）、p.12（200px/600–1000px、panel 变化）、p.13（impact panel）、p.20（character sheet）、p.28（800×1280）。

9. **WEBTOON. *Before You Publish Checklist (2024).***  
   https://webtoons-static.pstatic.net/creator101/en/pdf/Before-You-Publish-Checklist-2024.pdf  
   引用：800×1280、2MB、100 images、legible font、3 episodes。

10. **Blambot (Nate Piekos). "Comic Book Grammar & Tradition."**  
    https://blambot.com/pages/comic-book-grammar-tradition  
    引用：Balloon Tails（50%–60%）、Tangents、Thought Balloons、Bold Italic、Double Dash、Ellipses、Sound Effects。

11. **Klein, T. "Balloon Placement."**  
    https://kleinletters.com/BalloonPlacement.html  
    引用：Speaking Order（左先）、General Notes（不盖脸/手脚）、Easily Read Page Layouts、Confusing Balloon Placements。

12. **SILENT MANGA AUDITION. "Rules & Guidelines."**  
    https://www.manga-audition.com/rules-guidelines  
    引用：§1.1（无对白、SFX 允许）、§3.1（禁止对白）、§3.2（「!?」增强不替代）、§3.3（第一页叙事、跨页、hiki-goma）、§4.2（右到左）。

13. **Kitakyushu International Manga Competition. "Application Requirements."**  
    https://kitakyushu-mangataisho.com/en/outline  
    引用：四格、一页、任意形状/大小/排列、3000×4500px、彩色/黑白。

14. **Yang, Q., Zeng, J., Yang, L., Yang, Z., & Lin, H. (2024). "Exploring the Capability of Multimodal LLMs with Yonkoma Manga: The YManga Dataset and Its Challenging Tasks." *Findings of EMNLP 2024*, pp.8672–8687.**  
    https://aclanthology.org/2024.findings-emnlp.506/  
    用途：四格漫画的序列理解是 AI 的已知难点（背景证据）。

15. **Stewart, R. (2024). "Newspaper Comic Strips: Laughs in Four Panels." In *The Cambridge Companion to Manga and Anime*. Cambridge University Press.**  
    https://doi.org/10.1017/9781009003438.004  
    用途：四格漫画（yonkoma）的历史与形式背景；本文未直接引用其正文。

### 6.3 AI 生成/评估

16. **OpenAI. "Image prompting."**  
    https://developers.openai.com/api/docs/guides/image-prompting  
    引用：Prompting fundamentals #5（exact text / spelling / legibility）、#6（change only X / constraints）、#8（restate critical constraints if drift）、Migrate #5（one change at a time）。

17. **Shui, Y., et al. (2025). "Retrieval Augmented Comic Image Generation (RaCig)." arXiv:2506.12517.**  
    https://arxiv.org/abs/2506.12517  
    引用：角色身份/服装一致性是生成漫画的两大挑战之一。

18. **Wu, J., Tang, C., Wang, J., Zeng, Y., Li, X., & Tong, Y. (2024). "DiffSensei: Bridging Multi-Modal LLMs and Diffusion Models for Customized Manga Generation." arXiv:2412.07589.**  
    https://arxiv.org/abs/2412.07589  
    引用：模型对角色外观/互动控制不足，多角色场景尤其困难。

19. **Chen, Y.-C., & Jhala, A. (2024). "Collaborative Comic Generation: Integrating Visual Narrative Theories with AI Models for Enhanced Creativity." arXiv:2409.17263.**  
    https://arxiv.org/abs/2409.17263  
    引用：叙事 idiom 很少被纳入 AI 生成；human-in-the-loop 改善叙事。

### 6.4 可访问性标准

20. **W3C. "Understanding SC 1.4.3: Contrast (Minimum)." WCAG 2.2.**  
    https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html  
    引用：普通文字 4.5:1；大号文字 3:1。

21. **W3C. "Understanding SC 1.4.11: Non-text Contrast." WCAG 2.2.**  
    https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast.html  
    引用：UI/图形对象 3:1（本文类比用于主体/背景、关键道具）。

### 6.5 背景阅读（未直接引用）

22. **Cohn, N. (2013). *The Visual Language of Comics: Introduction to the Structure and Cognition of Sequential Images.* Bloomsbury.**  
    用于理解 visual narrative grammar 的背景；本文未直接引用具体页码。

---

## 7. 局限与未证实项

1. **样本外部效度**：Cohn 的实验参与者主要是 2004 年 Comic-Con 的英语读者；Foulsham 用的是 Peanuts 六格无文字漫画；Osaka 用的是四格搞笑漫画。结论不能无条件外推到所有文化/所有四格剧情漫画。
2. **McCloud 的 65/20/15 是单期样本**：他统计的是一本 1966 年 Lee–Kirby *Fantastic Four* 的 95 个转场，不是全美漫语料库。用于「美漫主流偏动作接动作」可以，用于「所有美漫」不行。
3. **平台规范 ≠ 普遍美学**：WEBTOON 的 12–30px、200px、800×1280 是平台工程约束；四格印刷/网页不完全适用，本文只取「移动端可读性下限」。
4. **25% 文字面积是工程目标**：McCloud 只说「半格文字就过多」；25% 是本文为了四格小面板设的更严目标，**未证实**为最优值。
5. **3–5 色、3 明度层、5 锚点、连续 3 格同景别警告**：都是工程推导/职业经验，不是对照实验结论，**未证实**为普遍最优。
6. **24–32px @1024 是换算值**：从 WEBTOON「800px 宽 12–30px」线性换算，未考虑中文字形复杂度；需要在本项目做可读性测试后校准。
7. **AI 模型行为会变**：OpenAI 文档、RaCig/DiffSensei 的结论随模型版本变化；prompt 规则不是保证，必须用本项目样本回归测试。
8. **没有「四格 AI 漫画」的直接 RCT**：本文的评分表是「研究 + 教材 + 工程」的合成，不是经过验证的心理测量量表；建议先用 20–30 个样本做评分者一致性检验（Cohen's κ / ICC），再固化权重。
9. **「好漫画」还有审美/文化/个人风格维度**：本文聚焦可操作的结构与可读性，不覆盖幽默感、画风魅力、主题深度等难以量化的维度。

---

## 附录 A：术语表

| 术语 | 含义 |
|---|---|
| **panel** | 面板/格；漫画的最小叙事单位 |
| **gutter** | 格与格之间的空白；读者在此完成 closure |
| **closure** | 读者在格子之间补全时间/空间/因果的心理过程 |
| **Z-path** | 从左到右、从上到下的阅读路径（西方/中文） |
| **blockage** | 一根长竖条阻断整行，迫使读者先竖读 |
| **aspect-to-aspect** | 同一场景/情绪的不同侧面切换，常用于建立氛围 |
| **ki-shō-ten-ketsu** | 起承转合；四格的结构节拍 |
| **hiki-goma** | 日漫翻页前的「引子格」，把读者拉向下一页 |
| **ma** | 日式留白/间隔；用空白制造时间与情绪 |
| **balloon / bubble** | 气泡；本文按职业规范用 balloon |
| **tail** | 气泡尾，指向说话者嘴部 |
| **caption** | 旁白/说明框，无 tail |
| **SFX** | 拟声词/音效字 |
| **model sheet** | 角色设定表；全身/表情/服装/色板 |
| **flatting** | 平涂上色；用有限色块建立形式 |
| **impact panel** | 条漫中放大、强调关键情绪/转折的面板 |

---

## 附录 B：一页纸检查卡（可打印）

```text
【四格结构】
[ ] p1 起：谁/在哪/要什么
[ ] p2 承：行动/阻碍/升级
[ ] p3 转：反转/揭示/决定
[ ] p4 合：后果/笑点/选择

【阅读】
[ ] 单一方向；一眼可辨
[ ] 无 blockage/overlap 歧义
[ ] 气泡顺序 = 阅读顺序

【文字】
[ ] ≤2 泡/格；≤20 字/泡；≤7 条
[ ] 文字面积 ≤25%（硬上限 50%）
[ ] 对白补充画面，不复述
[ ] 旁白只在 p1，≤1 条

【视觉】
[ ] 4 格 ≥2 种景别
[ ] 一格一个焦点；1.7s 可读
[ ] 指定干净角留给气泡
[ ] 3–5 色；3 明度层；1 强调色
[ ] 5/5 角色锚点
[ ] 字号 ≥24px @1024；对比 ≥4.5:1
[ ] 图中无文字；SFX 在 overlay

【放行】
[ ] 12 项评分 ≥20/24，且无 0 分
[ ] 一票否决项均未触发
```
