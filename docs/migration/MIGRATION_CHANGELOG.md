# 氮氮快跑 DANDAN RUN · Web 迁移修改说明目录

> 文档版本：**v0.15.4**（与 `package.json` 同步）
> 更新日期：2026-11-02（Asia/Shanghai）
> Web 工程：`G:\氮氮快跑-Web`
> Unity / 团结引擎源工程：`G:\氮氮快跑`（只读基线，本目录的改动不写回源工程）
> 目标机型：iPhone 15 Pro Max 竖屏，430 × 932 CSS px；渲染像素比上限 2
> 精简上下文（先读）：[CURRENT_STATE.md](./CURRENT_STATE.md)
> 关联文档：[CODEX_HANDOFF.md](./CODEX_HANDOFF.md) · [UI_SPEC.md](../ui/UI_SPEC.md) · [CODEX_TAKEOVER_20261026.md](./CODEX_TAKEOVER_20261026.md)

---

## 0. 这份文档怎么用

这是 Three.js 迁移版的**唯一修改台账**。换人接手或发版前，先读 [CURRENT_STATE.md](./CURRENT_STATE.md) 这一页纸掌握当前版本、命令与红线；需要完整历史时再读本文件，界面细节读 [UI_SPEC.md](../ui/UI_SPEC.md)。

约束用语：

- **已实现**：代码已落到本工程。
- **已自动验证**：通过本文件第 11 节的脚本；不等于视觉品质验收。
- **占位**：可用，但等待正式素材或设计确认。
- **未验收**：尚未经过用户或真机验收。

> 游戏玩法、地图循环、曲面生成规则来自 Unity 源工程，属于**不可擅改的基底**。Web 版只做视觉、动作、镜头、UI 与交互表现的迁移和优化。

---

## 1. 版本规则

采用语义化版本：

| 变更类型 | 版本位 | 示例 |
| --- | --- | --- |
| 修复、小范围 UI/动作调整、文档 | patch | 0.2.1 → 0.2.2 |
| 新界面、新系统、明显视觉迭代 | minor | 0.2.x → 0.3.0 |
| 玩法或底层规则变更（需用户明确批准） | major | 0.x → 1.0.0 |

每次改动必须：

1. 更新 `package.json` 的 `version`；
2. 更新设置页右下角的版本标签（`src/ui/menu.ts`）；
3. 在本文件的「版本历史」追加记录；
4. 如果改动涉及命令、架构、调试入口或未完成项，同步 [CODEX_HANDOFF.md](./CODEX_HANDOFF.md)；
5. 如果改动涉及界面状态、层级、尺寸或交互，同步 [UI_SPEC.md](../ui/UI_SPEC.md)；
6. 至少运行 `npm run typecheck` 与对应测试；交付前运行 `npm run build`。

---

## 2. 版本历史

| 版本 | 日期 | 类型 | 摘要 |
| --- | --- | --- | --- |
| **v0.15.4** | 2026-11-02 | patch（用户 · 鲁鲁脸部按主视图还原） | 同日先接入 Charakuru 新鲁鲁 VRM（未升版本，见 [lulu-model-import-20261102.md](../design/lulu-model-import-20261102.md)），本版再把它的脸还原成用户主视图：① 主视图对齐模型正面后投影进 `head_textured` / `hair_textured` 两张 4K 贴图，去掉画出来的镜框、镜片边线和反光，保留镜片色。② 五官几何对齐主视图：脸皮与牙齿按薄板样条位移场移动，眼球整体平移约 12–17 mm，仍在镜片 / 顶梁前的脸皮往后推。③ 鼻翼根部 10 个与鼻尖共用贴素的三角面搬到贴图空白处（+18 顶点）。④ `Lulu Amber Lens` 改纯色，透明度 0.35 → 0.05。头套、护目镜、骨架、权重、表情、动作与运行时代码不变；不做表情。原 VRM 存档 `archive/lulu-face-v0.15.4-20261102/`。无头回归见 CURRENT_STATE §6；用户视觉、物理 iPhone 未验收。 |
| **v0.15.3** | 2026-11-01 | patch（用户“最终版本”分镜 · 分镜二最终版 / 大厅爆炸与污渍） | ① 选定角色居中、两侧随机；三人从投掷后姿势弹性僵住、愣住，再一顿一顿僵硬回头（两侧先、主角最后），配第一段希区柯克（推轨后退 3.4 → 14 m + 视角变窄）。② 第二段 0.3 s 运动模糊快推到选定角色大头特写（鱼泡 0.08 只在最后几帧）。③ 主角卡通受惊：预备 → 重音（双手弹到胸前、震惊脸最大）→ 抖动保持。④ 两侧角色从画外整身斜 45°（头同斜）先后弹性甩入，眼睛落点按特写镜头反解（竖屏在兜帽左右上角），第二人第一次越过 45° 时三人同框漫画定格 1.5 s。⑤ 颤抖后两侧先弹回再冲出画框，镜头留在原位只转视角跟主角头部。⑥ 大厅爆炸 ×1.22；手机锚点右移；电脑横屏放进通道被门框墙挡住约一半；特特污渍画在爆炸前面、数量约 2 倍、晚 0.07 s 落下。开场约 11.9 s 交到跑局（v0.15.2 约 11.2 s）。无头回归见 CURRENT_STATE §6；用户视觉、物理 iPhone 未验收。 |
| **v0.15.2** | 2026-11-01 | patch（用户第二轮反馈 · 分镜二重做） | ① 推进：机位从氮氮脸平面后 18 m、离地 4.7 m 俯拍起步，2.2 s 加速推到 2.1 m；前 85% 保持氮氮构图、FOV 约 14.5° → 56°（希区柯克），后 15% 撞镜到 FOV 90°，运动模糊上限 48 → 110 CSS px，鱼泡畸变 0.3（`setLens`，FOV 按裁边补偿），0.1 s 急刹 + 2% 过冲，落在氮氮眼睛上方 0.65 m。② 三人不再向中心靠拢；镜头停住 0.3 s 后鲁鲁从左、特特从右弹性探头（身体倾斜 18°、头侧倾 8°、约 23% 过冲），特特过冲到顶时进漫画定格。③ 漫画格更鲜明：2×2 抖线装饰图集约 11 Hz 交替、脉动 / 弹出 / 摆动、旋转放射楔、冲击环、漂移网点、紫色贴纸投影、6 px 外墨线、更饱和平涂。④ 定格后三人颤抖晃头 0.62 s 再接原逃跑动画。⑤ 开场三张脸用 `closeUp` 脸部保护，平涂里仍是可读的照片脸。开场约 11.2 s 交到跑局（原约 10.1 s）。无头回归见 CURRENT_STATE §6；用户视觉、物理 iPhone 未验收。 |
| **v0.15.1** | 2026-11-01 | patch（用户分镜 · 开场两段分镜 / 漫画慢放 / 后脑人脸修复） | ① 开场改两段分镜：0.4 s 黑场 → **分镜一占位**（H4 出口前仰拍空门口 + 暗红漫画格 + “分镜一 · 占位”贴纸，坏人 / 猎犬模型待做）→ **分镜二**：总裁厅内 2.0 s 加速推轨 + 视角变广（希区柯克式），平拍对准三人中央，三人同步逐渐后仰抬头、配角向氮氮靠拢 → 1.5 s 美式漫画慢放（演员平涂 + 粗墨线 + 网点，背景放射 / 集中线 / 叹号等装饰，不闪白）→ 0.12 s 溶解、配角挥臂跑开、镜头跟进选定角色的回头 / 蓄力跳转身 / 刨腿 / S 形冲出并追拍 → 原窗外与交接。② 受惊表演按新拍点整体加长（推进、定格后慌乱、逃跑），新增配角 clip；上一版全局 `TEMPO=1.15` 被取代。③ 不做新表情，已有震惊脸只给选定角色且回头前归零。④ 修复逃跑时后脑出现人脸：震惊脸投影加深度门。无头回归见 §3；用户视觉、物理 iPhone 未验收。 |
| **v0.15.0** | 2026-10-30 | minor（Kiro 接手 · 性能 / INK GLASS 界面 / 投掷道具 / 通道特效 / 选人道具盘） | ① 启动性能：描边掩码闭运算改滑动窗口、外景隔离数据直读，Three.js 拆 `vendor-three` chunk，`sourcemap: 'hidden'`。② 标题 / 加载 / 大厅 / 选人 / 设置按 INKWAVE（MIT）界面语法重做为 **INK GLASS**（`ink.css` + `ink-art.ts`，Rubik OFL）；标题毛玻璃统一为 `--title-frost: blur(56px) saturate(1.4) brightness(0.84)`，活页面与 10s 海报共用，并修掉让毛玻璃看不到 WebGL 的 Backdrop Root。③ 三人投掷道具：氮氮冰霜罐、鲁鲁火焰罐（程序化占位）、特特哨兵母巢（收束，用户 Blender 源 → 115 KB GLB），0.19m 手持、元素色辉光与彗尾。④ 罐子落点在镜头外，改在玻璃通道过道口演出美式伪 3D 漫画厚黑描边爆炸 + 拟声字 + 元素光溢出，只晃 3D 镜头不晃按钮。⑤ 选人页去掉跳跃 / 翻滚数值，两侧改为缓慢自转、略破框、平面墨描边的道具盘，点按弹出技能详情（背后灰暗）；特特 = 哨兵母巢 + 寻猎蜘蛛。⑥ `/ui.html` 保持无 three.js / 无 canvas（字形替身）。⑦ 第二轮（10-31）：马赛克 / 腐蚀拟声字、特特投掷 v2、三角站位与弧线切人、三人共用的开场惊慌表演（受惊 → 怔住 → 蓄力跳转身 → S 形冲出）与配角退场、LivePortrait 震惊脸 + relief 抹平原笑嘴、换模保护 `faceVertices`、角色基线存档 `archive/character-baseline-v0.15.0-20261031/`。表情细化暂停（鲁鲁原上排牙残留）。无头回归见 §3；物理 iPhone、真机 GPU 成本、占位模型美术与视觉商业签收未验收。 |
| **v0.14.0** | 2026-10-30 | minor（用户反馈 · 标题/HUD/字体/建筑） | ① 跑局 HUD 回调放大：分数板 77→**83px**、距离 56→**60px**、金币 64→**68px**、右列 128→**138px**（≤360 126px）、暂停 46→**50px**、数字 53–62 / 37–43 / 37–44px、背板体 70→75px；四档 `fits:true`。② 总裁厅出口两端补混凝土 `canopy-collar`：9.35×0.92×0.62m 过梁、9.5×0.34×1.24m 顶盖、两侧 0.46×5.36×0.62m 立柱与内凹阴影缝，接上原本开放的玻璃 canopy 壳。③ 拉丁显示字换成 **Cherry Bomb One**（OFL 1.1，22,752 B），Bagel Fat One 退为后备；英文贴纸改为 0.085em 黑描边 + 单段硬墨影 + 渐变伪高光，中文标题仍 9–13px 描边 + 两段墨影。④ 标题背景新增 4 枚分层卡通爆炸（带闪烁射线）、17 点喷漆飞雾、4 条湿漆滴、右上角青柠色氮氮剪影 + 滚动短跑道；每层独立入场/待机/退场，宽度仍锁字标 128%（大厅 112%）。⑤ 修复交接层级：`#ui.title-exiting` 临时 z-index 20，让逐层退场不再被已挂载的大厅盖住。无头全量回归 0；物理 iPhone、视频同角度屋面观感、真机 GPU 成本、视觉商业签收未验收。 |
| **v0.13.0** | 2026-10-30 | minor（用户反馈 · 标题/HUD/选角） | 六项反馈：标题页**恢复三名大厅角色**并把毛玻璃从 56px 提到 **76px**（idle 48px）；“氮氮快跑”涂鸦改为 **9 层丝网印 SVG**，与字标同体（128%，大厅 112%），四字逐字弹入、点击后涂鸦与四字一起退场；跑局 HUD 整体缩约 **13%**（86→77 / 62→56 / 70→64 / 右列 144→128px），数字恢复 **Titan One**（OFL），标签再缩小，文案改“哈弗币”，金币图标 18×18 `contain` 不再拉伸；选角切人补退场，左右数值改为 **104px 带描边伪 3D 圆环**（锥形进度弧、虚线轨道、22px 内凹武器座、Titan 数值章 + “示意”）。REA/INKWAVE 源码本机不可用，圆环按描述重建，非逐像素。无头全量回归与截图通过；物理 iPhone、真机 GPU/发热、视觉商业签收未验收。 |
| **v0.12.1** | 2026-10-30 | patch（用户反馈 · 导航 + 标题背景） | 大厅右下工具列加入「返回标题页」home 键（封面 → 声音 → 设置），正式游戏与 `/ui.html` 均可往返；标题页此前是单向入口。`LobbyStage` 新增 `roster` 子组，标题页隐藏三角色、手持罐、投射物与拖影，只保留墙面布景；`debugState().lobby.actorsVisible` 可观测。`.start-blur` 改为 56px 高斯模糊 + `contrast(0.72)` 烟灰底 + 奶白高光 + 3px 细霜粒 + 玻璃内边光，idle 静态降级同步到 36px。`test:menu` 覆盖角色隐藏、模糊下限、home 往返；`test:ui` 覆盖纯 UI 往返与三档 home 适配。视觉、物理 iPhone 与 56px blur 真机成本未验收。**v0.13.0 已撤销空场封面并保留 home 往返。** |
| **v0.12.0** | 2026-10-30 | minor（用户视觉反馈 · 全站字体） | 按 “YOU ARE THE CUTEST” 参考，全站数字、拉丁文与中文换为泡泡/气球字形：显示与 HUD 数字 `Bagel Fat One`，正文标签可变 `Sour Gummy`，中文 `KN Bobohei` 子集（331 个 CJK 字形，覆盖当前界面 326 个，缺字 0）。三套均为 OFL 1.1，许可文本随包；删除汉仪、Titan One、Luckiest Guy、Rubik 的声明与文件，字体授权不再阻塞发布。粗黑描边、套色、半调、硬影全部保留；距离数字下限 38→40px 以适配新字宽。`test:hudfit` 四档、`test:menu`、`test:ui`、`test:pause`、`test:gameplay`、`test:coins`、`test:lanes`、`test:lobby`、`build` 退出码 0；物理 iPhone 与视觉签收未验收。 |
| **v0.11.0** | 2026-10-30 | minor（用户反馈集成） | 用户否决 O 嘴，特特恢复原笑脸；自身骨架重做后仰/张臂/跳起短停/落地转身受惊；三人默认恢复本轮指定 fast80 投掷，旧 1.4 秒特特动作不再默认。特特完整显示层增加换道反向滞后和约 80° 半回头；氮氮提高原回头频率，恢复缺失脸部顶点色，修复打断时重复叠加导致的首帧瞬转。头略降、run 2.25 倍、原跳滑稳定性、开场镜头/窗外/景深/模糊及冻结玩法保留。专项证据与本轮最终回归状态见制作记录，视觉与真机未验收。 |
| **v0.10.4** | 2026-10-29 | patch（独立表演 · 跳跃稳定 · 开场） | 特特头部下移约 3 cm、奔跑步频 2.25 倍，自身骨架烘焙跳跃/二段跳/落地/受惊/选角/待机及大 O/小 O 表情；滑滚和原独立投掷保留。氮氮仅修 `open` 两骨共 24 个旋转采样与 runtime 混合输入别名，原表情/动作设计保留。开场改三人远景→快速眼平推近→怔住→快速拉远→固定位置跟头，配角怔住后向远离镜头方向离开，仅露末尾；较强 48 px 模糊和眼部景深。**模型/动作、生命周期、三选角完整开场及必要回归已技术验证；窗外前移至 route 8 m，实际拍到人物，空镜约 0.63–0.70 秒。视觉与真机未验收。** |
| **v0.10.3** | 2026-10-29 | patch（特特模型及动作） | 默认入口接入新特特；将用户沙特熊 FightRun 适配至特特骨架；重做独立侧前投掷及离手时钟；肩肘派生权重、动作切换、首次开场等待模型。原跳滑状态机、氮氮/鲁鲁和玩法冻结参数保留。专项检查、菜单/暂停/纯 UI 回归及构建通过；视觉和真机未验收。 |
| **v0.10.2** | 2026-10-29 | patch（金币组路线 · 选角站位 · 哈弗币 HUD） | 金币组改为“排到下一排再落地”：只使用下一排空车道，优先两排皆空的贯通车道；无贯通车道时后移一个反应净距；整组预验证，杜绝障碍隔断与组中洞，折叠排清空待生成组；新增 `npm run test:coins`（3 种子 × 3000m，violations/holes/leadIns 全 0）。选角左右邻居改按真实站位 `lulu → nannan → tete` 计算。金币 HUD 换成哈弗币 2D 图并置于 `COINS` 文案左侧，数字/标签/阴影视层改银色，墨块加宽到 78px；`check-hud-fit` 断言改为 `iconInTag / iconBesideCopy / tagOnPlate`。**无头自动验证通过；视觉、真机与素材授权未验收。** |
| **v0.10.1** | 2026-10-29 | patch（总裁厅转折修复 · 金币章） | 修复总裁厅 S 弯后金币/障碍整排横向漂移：`placeOnRoute` 改用实体自身路线距离的切线，新增 `npm run test:lanes`。新增程序化 `src/render/skyline.ts`，每个走廊模块生成完整临街街区并合并为单个顶点着色 mesh（每模块 1 draw call），`NativeHallMatched` 不再叠加授权外景碎片（仅开场大厅保留）。总裁厅通道只选 `NativeWideStraight` / `NativeCompleteAlcove`，收窄适配器不再可能命中。右侧金币圆章收入墨块（`right:6px`）、数字改为 `right:32px`，`check-hud-fit` 新增圆章断言。**无头自动验证通过；视觉与真机未验收。** |
| **v0.10.0** | 2026-10-29 | minor（跑局暂停 + 镜像金币 HUD） | 新增跑局控制：右上 52px 暂停键、全屏 HOLD 海报（继续/重开/返回大厅）、3 拍恢复倒计时、P/Escape 快捷键、窗口失焦与切后台自动暂停；暂停期间距离、生成、追逐、计时与世界更新全部冻结，输入被禁用并清空队列。金币读数从左上栈移到右列暂停键下方，形成左栈（分数/距离）+ 右列（暂停/金币）的镜像构图；金币数字右对齐向左越界，430 档 68px。`check-hud-fit` 新增 `sideOrder`/`pauseTap`/`breakoutLeftOk`；新增 `npm run test:pause`；纯 UI 入口同步暂停状态机与 `v0.10.0 · PERSONA HUD`。**无头自动验证通过；真机后台恢复与倒计时读屏未验收。** |
| **v0.9.3** | 2026-10-28 | patch（选角构图 · CTA/结算涂鸦图标） | 选角六层背板整体收小，20 条射线改为确定性长短折线外缘；飞行适配使用固定 2.72m 参考，避免 Plane 缩小后被 group 逆向放大。三名角色特写距离由 3.64/3.76/3.60 拉远到 3.90/4.02/3.86m，镜头时长、FOV、曲线和输入锁不变。大厅「换个人跑 / 拔腿就跑」改为撕纸承托 + 图标气泡 + 破框文字 + 独立箭头；结算加入星形/距离/金币/奖杯/重试/大厅语义图标、错位标签、涂鸦和撕裂操作区。长总分按文本长度降档，9,999,999 在 430/320 保持单行且单位留在墨带内。**双入口、四档真实大厅/结算、全量脚本与 build 通过；物理 iPhone 未验收。** |
| **v0.9.2** | 2026-10-28 | patch（HUD 小背板 · 大数字） | 按用户要求回退到 v0.9.0 的“数字压过饰板”构图后重做比例：背板改为**固定 58 / 78px 的窄标签**（不再是视口宽度的百分比），数字改为左对齐并整体放大（分数 56–66px、距离 38–45px、金币 40–47px），位数增加时只向右越界、不再把背板拉宽；三行按标签/数字分层重排，金币标签移到图标下方并增加 6px 行距。移除已无落点的 HUD 珊瑚泼溅、斜杠与 L 形角括号（避免漂浮碎片），保留三层印刷、撕边、半调、硬影与标签芯片。`check-hud-fit` 新增背板 ≤84px、字号下限、数字必须压在背板上、跨行不得压到上一行标签的断言。**无头自动验证通过（四档 HUD fit、纯 UI、全流程、build）；真机未验收。** |
| **v0.9.1** | 2026-10-28 | patch（HUD 收紧 + 标题叠层精简） | 按用户反馈把 HUD 从“宽带饰板”收成紧凑印刷栈：背板上限 206→166px（320 档 140px），饰板右缘只比数字短 16–22px，数字越界从 53–63px 收到 21–25px，字号整体下调（52/36/36px 上限），标签、泼溅、角括号、金币章同步缩小；`≤360px` 不再加宽背板。主标题去掉四层色板堆叠，只保留**一个**偏移套色板（带 0.025em 墨边），其余深度交给 9–13px 粗描边，纸面/半调层不变；大厅标题同规则、随角色换色。**无头自动验证通过（四档 HUD fit、纯 UI 三档、全流程、build）；真机未验收。** |
| **v0.9.0** | 2026-10-28 | minor（破框印刷 UI 全量对齐） | 跑局 HUD 从“纵向板栈”推进为“文字突破饰板”：数字/单位冲出纸板并悬在右上，饰板退为撕边半包围背衬；每个数字三层印刷（本色填充 + 半调底印 `::before` + 伪镂空幽灵 `::after`），套色挤出与软投影叠加，分数加珊瑚泼溅、角括号与标签芯片。结算重做为撕裂海报拼贴（背景 RUN ENDED、胶带、CRASH 印章、总分区墨带 + NO.001、编号清单、黄色条纹 CTA）；大厅 CTA 加箭头圆章与 `03` 水印；选角计数器破框、拉丁名橙色半调毛边、属性值越出竖栏、短屏隐藏 dots；设置卡换撕角/胶带/双层标题。**无头自动验证通过（四档 HUD fit、纯 UI 三档、全流程 menu/gameplay/lobby、build）；真机未验收。** |
| **v0.8.0** | 2026-10-28 | minor（P5 HUD + 选角脱离过渡） | 跑局 HUD 重做为左上纵向印刷板栈：分数（最大）→ 距离 → 金币；三块板统一 `skewX(-7deg)`、内层反斜切、实色错位版、半调网点与 `hud-slam` 依次甩入，右下角色块与提示纸票同步换装。选角新增 `releaseSelectedPose(0.56)`：旧角色保留定格帧，ThrowLoop、姿态、舌头、描边同钟淡出，切人与返回大厅不再瞬切待机；`debugState().lobby.actors[].release` 可观测。**无头自动验证通过（含确定性步进断言与四档 fit）；真机未验收。** |
| **v0.7.2** | 2026-10-28 | patch（标题字体/3D 叠底/动态标题） | 主标题中文换成汉仪铸字木头人 W 子集（氮/快/跑/鲁/特，约 1.3 KB），描边 ≥8px，新增纸面 `::before` 与网点/角色色油墨 `::after` 两层叠底及套印错位，涂鸦下移使字形上下居中；大厅标题随所选角色改写「鲁鲁快跑 / 特特快跑」。**汉仪为商业字体，公开部署前必须确认授权；真机观感未验收。** |
| **v0.7.1** | 2026-10-28 | patch（标题字体/输入/低功耗/选角队列） | 标题中文换成 Smiley Sans Oblique 3 字形子集（1,188 bytes），`font-synthesis: none`，不再横向拉伸；删除标题页相间条纹与「或按任意键」，只允许点击/轻触开始；attract 10s 后取消 rAF、冻结 WebGL 帧并换静态 `blur(28px)`，点击唤醒；选角增加单槽方向队列，飞行中连点只记最后一次方向，落地后执行，不在贝塞尔途中改目标。**无头自动验证通过；真机与 10s 省电幅度未验收。** |
| **v0.7.0** | 2026-10-28 | minor（标题吸引页 + 大厅/选角迭代） | 新增加载完成后的 attract 标题页：大厅实景 + 34px 高斯模糊、标题居中、0.86s 弹性入场、0.54s 弹性退场、20–40s 镜头呼吸与 64s 双色半调风车；大厅改为左上超大标题、纵向双按钮、右下声音/设置工具列。选角删除中文艺术字，重建 6 层可连续旋转的双色半调美式放射背板（角色主色 + 180° 互补色）、距离/FOV 自适应满幅、0.2s 换人剥落；镜头缩短到 1.12/0.92/0.78s 并把信息生成提前到 0.56；新增切换/返回退场动画与镜头冲击、髋部冲击环，去掉边缘闪光与定格 2D 海报化。声音为持久化总开关，当前尚无音频播放。**仍为无头自动验证，视觉与真机未验收。** |
| **v0.6.0** | 2026-10-27 | minor（INKWAVE 选角重制） | 选角镜头改为“镜头找人”的贝塞尔快速起步→末端极慢，Pose 与镜头同钟并在定格前趋近静止；新增 11 层无边框近身涂鸦印刷背板（0.58 m，不参与高斯模糊、不露方框）；定格后背板与前景名字弹出、人物 2D 化并加粗描边；选角 UI 按 INKWAVE 重排（CREW FILE、双竖栏、荧光绿 CTA、seeking/frozen 状态）；开场大厅遮挡只作用于 opening hall；新增确定性 `debugPause/debugStep` 与 `.seeking/.frozen` 等待。**仍为无头自动验证，视觉与真机未验收。** |
| **v0.5.0** | 2026-10-27 | minor（原工程高保真 + 选角特写 + 开场过场） | 原工程连续蒙皮、原片段采样、原相机与生成生命周期接管；选角特写校正（三人面向镜头、构图后撤、吐舌可读性、队友模糊位置）；`OpeningDirector` 开场过场（黑屏→总览→发射→窗口→跟随）；开场期间结算/返回保护与菜单测试更新。**地图观感、窗口镜头与真机仍未验收。** |
| **v0.4.0** | 2026-10-26 | minor（角色 / 渲染 / 动效交付） | 原工程三角色 GLB 与动作接入跑局、大厅、选角；混合半调波普 screenprint 后处理、印刷天空与选角靶心；大厅三人投递演出重做（真实弧线、拖影、镜头收紧）；REA/INKWAVE 弹簧按压；齿轮改为纯图标；版本与测试更新。**源工程在导出后发生外部漂移，见 §4.6。** |
| **v0.3.0** | 2026-10-25 | minor（UI 交付） | 新增独立纯 UI 入口 `/ui.html`（标题/大厅/选角/设置/HUD/结算，CSS 货运舞台）；Vite 多页构建；`npm run test:ui`；原工程迁移辅助脚本归档并移除，Main hash 复核一致。 |
| **v0.2.1** | 2026-10-25 | patch + 文档 | 标题页设置入口；设置版本标签；HUD 适配测试改为每个宽度独立加载并新增 360px；建立迁移与 UI 交接文档。 |
| **v0.2.0** | 2026-10-24 | minor（表现层） | 按两个 GitHub UI 技能做界面审计：结算清单化、HUD 数字稳定与票券提示、窄屏断点、44px 设置触控区、对比度、焦点态、设置持久化验证、输入取消兜底、过场首帧兜底。 |
| **v0.1.0** | 2026-10-24 | minor（迁移基线） | Three.js 可玩迁移基线：规则导出、路线循环与曲面、跑酷玩法、地图资源流式加载、菜单/选角/HUD、程序化角色与大厅、镜头与动作迁移。 |

---

## 3. 近期版本修改明细（v0.15.4 当前，v0.15.3 及更早版本历史）

### v0.15.4 鲁鲁脸部按主视图还原（当前）

用户 2026-11-02：「导入了使用 Tripo 新制作的鲁鲁模型，但是面部细节相较我给你的图片主视图还是差距非常大，你能否为我还原优化脸部建模，不限制你使用任何高级工具」；「我不清楚现在是建模问题还是贴图问题，现在只要你完全还原我给你的图片人物面部。不用做任何表情」。只改鲁鲁的 VRM 资源；未改 `unity-rules.json`、路线、生成、碰撞、曲率、骨架、动作、表情和运行时代码。做法、参数与放弃的方案见 [lulu-face-restore-20261102.md](../design/lulu-face-restore-20261102.md)。

- **资源**：`public/assets/characters/lulu/avatar.vrm` 16,761,984 → 18,456,016 B（SHA256 `f0fa6f76…d074e287` → `b9fd61dd…df28980`）。Head 网格第 0 图元 11,181 个顶点的 POSITION / NORMAL、18 个复制顶点与 10 个三角面的 UV / 索引、`head_textured` / `hair_textured` 两张贴图、`Lulu Amber Lens` 材质（去贴图，线性 0.80 / 0.42 / 0.08，透明度 0.05，单面）。其余网格、蒙皮、骨骼、表情、LookAt、元数据与原文件相同。
- **制作**：`tools/kiro-lulu-face-20261102/`（对齐 `fit_ref.py` / `feature_align.py`；几何 `geo_controls.py` / `deform_face.py`；烘焙 `bake_proj.py`（`KIRO_TWO_SIDED`、`KIRO_HEAD_IGNORE_HAIR`）；`fix_overlap.py`、`reuv.py`；脸板 `build_mv_plate.py`；合成 `proj_composite.py`（`--inner`、`--hood-zone`）；写回 `export_corners.py` + `patch_vrm.py`（`--geo`、`--reuv`））。Blender 只在内存改，不保存 `character.blend`。
- **检查脚本**：`tools/lulu-import-20261102/check.mjs` 的镜片透明度断言 0.35 → 0.05。
- **版本**：`package.json` 0.15.4；设置页 `v0.15.4 · THREE r186`，纯 UI `v0.15.4 · PERSONA HUD`，加载页 / HUD 角标 `v0.15.4`。
- **备份**：`archive/lulu-face-v0.15.4-20261102/`（原 VRM、原 `check.mjs`、接入时的检查证据；`payload/` 不入 Git）。
- **验证**：见 [CURRENT_STATE.md](./CURRENT_STATE.md) §6 “v0.15.4 技术检查”。

### v0.15.3 分镜二最终版与大厅爆炸 / 污渍（开场与大厅特效仍为当前）

用户 2026-11-01 深夜“最终版本”分镜与两轮问答（原文、参考案例、拍点表与自然化调整见 [opening-shot2-final-20261101.md](../design/opening-shot2-final-20261101.md)，实现与验证见 [KIRO-CONTINUATION-20261101.md](../handoff/KIRO-CONTINUATION-20261101.md)“第三轮”）。只改开场与大厅特效的表现层：未改 `unity-rules.json`、路线、生成、碰撞、曲率、角色外形，不做新表情，不加拟声字；分镜一、窗外与交接未改。改动前备份 `tools/kiro-backup-20261101/pre-final-v0152/`。

- **拍点**（`tools/kiro-panic-author.mjs` → `opening-panic.json`、`public/assets/characters/panic/shared*.json`；`opening-panic.ts` 新增 `panicFling()`）：僵住 `SETTLE 0.3` → 回头 `TURN_C 0.9` / `SIDE_LAG 0.14` / `TURN_H 1.28`、三段 `TURN` → `STARE 0.38` → `CRASH 0.3` → take（`ACCENT`、`POP 0.05`、`VIBRATE 0.083 × 4`）→ `FLING`（ω 15、ζ 0.45、−15° → 45°）→ `COMIC`（第二人第一次越过 45°，真实 1.5 s）→ `SHIVER 0.62`。去掉第二轮的探头（`peek`）与镜头跟进。
- **镜头**（`src/game/opening.ts` `SHOT2`、`shot2Pose()`）：两段运动，第一段希区柯克（`wideHalfWidth/Height 1.6/1.15`、`startDistance 3.4 → endDistance 14`、`startLift 0.2 → endLift 1.0`），第二段快推（`closeDistance 1.7`、`closeHalfWidth/Height 0.58/0.72`、`closeLift 0.35`、`closeLookDrop 0.14`、`overshoot 0.025`、`settle 0.22`、`lens 0.08`、`motionCap 110`），逃跑只转视角（`followRate 7`）。
- **两侧角色**（`opening.ts`）：随机左右与先后（`?openingSides=<左>-<右>&openingFirst=left|right` 可固定）；`frameTrio()` 用临时特写相机反解 45° 时的眼睛落点（`flingDepth 0.55`、`flingReach 0.75`、`flingInside 0.26`、`flingRise [0.16, 0.62]`），`aimCompanion()` 每帧按 rig 真实眼睛偏移重解转轴、定格锁定；`hideCompanion()` 解出宽画面的画外起点外移并随甩入弹簧收回；`flingAngle()` 定格前 `flingHold 0.06` 收余振、退场先下沉预备再弹回；`BOLT_SPRING 0.14` 内姿势停在退场起始帧。特特大厅 rig 做配角时也接投影震惊脸（`tete-motion.ts`）。
- **定格装饰**（`comic-decor.ts` `drawShockMarks`）：头部挤在上方时叹号移到主角胸口两侧。
- **大厅爆炸 / 污渍**（`src/config/lobby-fx.ts`、`src/render/lobby-impact-fx.ts`）：`burstScreen 0.46 → 0.56`；`anchor` (26.4, 2.85, 3.0) → (26.5, 2.75, 3.2)；新增 `passage` 与 `placeAnchor()`（电脑横屏沿视线放到通道近侧门框后 1.6 m，墙体深度测试挡住约一半，门框出画时回到手机锚点）；污渍 `depth 0.24 → −0.5`、renderOrder 7.x，新增第二团主污渍，卫星 4 → 8、滴落 3 → 5、气泡 5 → 8、`smallDrop 0.45 → 0.7`，`splatAt 0.05 → 0.12`、`dripAt 0.24 → 0.3`。
- **版本**：`package.json` 0.15.3；设置页 `v0.15.3 · THREE r186`，纯 UI `v0.15.3 · PERSONA HUD`，加载页 / HUD 角标 `v0.15.3`。
- **诊断**：`tools/kiro-probe-opening-frames.mjs` 增加 `--q=`、`--landscape` 与两侧角色几何输出；`tools/kiro-probe-opening-peek.mjs` 改为第三轮默认时刻；新增 `tools/kiro-probe-jamb.mjs`（门框射线扫描与爆炸锚点 NDC）；`tools/kiro-probe-lobby-fx.mjs` 增加 1.1 s 采样、元素参数，并在每次触发前 `clear()`。
- **验证**：见 [CURRENT_STATE.md](./CURRENT_STATE.md) §6 “v0.15.3 技术检查”。

### v0.15.2 分镜二按第二轮反馈重做（历史：分镜二已被 v0.15.3 取代）

用户 2026-11-01 晚第二轮反馈（原文与完整时间线见 [KIRO-CONTINUATION-20261101.md](../handoff/KIRO-CONTINUATION-20261101.md)“第二轮”）。只改开场表现层：未改 `unity-rules.json`、路线、生成、碰撞、曲率、角色外形，不做新表情；分镜一、窗外与交接未改。

- **推进镜头**（`src/game/opening.ts`）：`SHOT2` 改为 `startDistance 18`、`startHeight 4.7`、`endDistance 2.1`、`endLift 0.65`、`holdHalfWidth/Height 1.05/0.8`、`vertigoUntil 0.85`、`endHalfWidth/Height 0.7/0.48`、`brake 0.1`、`overshoot 0.02`、`settle 0.25`、`lens 0.3`、`lensFrom 0.6`、`motionCap 110`、`comicLine 6`。`pushProgress()`：`0.35u + 0.65u³` 加速、线性刹车、过冲回稳。`lensEdge()` 按鱼泡畸变的裁边放宽基础 FOV，`lensForward()` 把装饰的头部位置换算到畸变后。所有切镜 / 退出 / `debugSeek` 复位畸变与模糊上限。
- **探头与颤抖**（`tools/kiro-panic-author.mjs` → `opening-panic.json` 新增 `peek` / `shiver`；`opening-panic.ts` 新增 `panicPeek()` / `panicHeadShake()`）：`PUSH 2.2`、`HOLD 0.3`、`PEEK {omega 16, zeta 0.42, tiltDeg 18, rollDeg 8, slide 0.07}`、左右间隔 0.1 s、`SHIVER 0.62`（13°、6.5 Hz）。去掉第一轮的三人靠拢。`RunnerVisual.posePanic()` 增加 `orientation` 与 `headTurn`；特特大厅 rig 经 `userData.openingCompanionHead` 同步转头与侧倾。
- **漫画格**（`screenprint.ts`、`comic-decor.ts`）：2×2 抖线图集、动态放射 / 冲击环 / 漂移网点、演员贴纸投影、更饱和的平涂；新增 `setLens()`、`setMotionCap()`；`ComicPanel` 增加 `shadow`、`time`，去掉 `decorScale`。
- **脸部保护**（`face-readability.ts`、`screenprint.ts`、`game-app.ts`）：`FaceGuardOptions.closeUp`（开场 `launch` 阶段）用可见 VRM `head` 与实测脸部朝向、小脸也保护；`faceCloseUp` 让脸部少吃色调分层、网点、平涂、墨点与内轮廓。跑局与大厅的脸部保护不变。
- **版本**：`package.json` 0.15.2；设置页 `v0.15.2 · THREE r186`，纯 UI `v0.15.2 · PERSONA HUD`，加载页 / HUD 角标 `v0.15.2`。
- **新增诊断**：`tools/kiro-probe-opening-peek.mjs`（探头几何 + 保护槽）、`tools/kiro-probe-opening-phases.mjs`（阶段切点）、`tools/kiro-probe-opening-shiver.mjs`（晃头同步）、`tools/kiro-crop.py`（截图局部放大拼图）。
- **验证**：见 [CURRENT_STATE.md](./CURRENT_STATE.md) §6 “v0.15.2 技术检查”。

### v0.15.1 开场两段分镜、漫画慢放与后脑人脸修复（历史：分镜二已被 v0.15.2 取代）

用户 2026-11-01 四项任务（受惊表演放慢加长、开场两段分镜、本轮不做新表情、逃跑时后脑人脸贴图错误）。完整问答、时间线与实现见 [KIRO-CONTINUATION-20261101.md](../handoff/KIRO-CONTINUATION-20261101.md)。未改 `unity-rules.json`、路线、生成、碰撞、曲率与角色外形；开场的路线推进、追击者弹簧与窗外机位 / 交接逻辑沿用。

- **分镜一（占位）**：`OpeningDirector` 新阶段 `shot1` 取代 1.2 s 空大厅总览。H4 出口墙在 x≈−17（射线扫描：门洞宽约 6 m、高约 3.3 m，中心 z≈0）；机位 (−10.8, 0.38, −0.4) 仰视 (−17, 2.25, 0)，FOV 54，0.8 s 慢推 0.45 m，随后 0.7 s 暗红漫画格（6% 速蠕动）。`Hud.setStorySlate()` 显示“分镜一 · 占位 / 坏人指向 · 猎犬跃出（模型待制作）”。
- **分镜二**：硬切总裁厅，镜头轴对准三人中央（氮氮前排正中），平拍（三人脸部平均高度）。推轨 7.0 → 2.05 m，构图保持“氮氮脸平面上的半宽 1.0 → 0.68 m / 半高 0.78 → 0.42 m”，竖屏 FOV 约 35° → 70°。推进先加速（结尾斜率 2.2），撞到终点的一帧进漫画格，刹车在慢放里完成。三人后仰与推进同步；配角向氮氮靠拢 60% 并前移 0.12 m。
- **漫画慢放**：`OPENING_PANIC.comic`（真实 1.5 s，表演时钟 0.14 s：6.2% 速，最后 0.1 s 线性回 1×），`panicPerformanceTime()` / `panicRealTime()`。`ScreenprintPipeline.setComic()`：前景 / 背景按视距 + 地面分割，前景三阶平涂、网点、8 方向外墨线 4.2 CSS px（DPR 换算）+ 加粗内轮廓；背景双色放射（黄 / 橙）+ 集中线 + 边缘洋红网点 + `ComicDecor` 画布（尖叫气球、“!!”“!?”、头周惊吓线、汗滴、星光，按真实头部屏幕位置绘制）。分镜一用红黑配色与闪电、“!!”。
- **定格后**：0.12 s 溶解；配角 C+0.06 s 挥臂跑开（鲁鲁往左、特特往右、氮氮往选定角色的反侧）；镜头 0.42 s 移到选定角色（后排角色从外侧取景以避开前排氮氮），只对选定角色景深；回头 C+0.40、蓄力 C+0.62–0.87、空中转身、落地 C+1.45、刨腿到 C+1.85 起跑；镜头随后追在身后 3 m（高 1.38 m），跑到路线 −1 m 硬切窗外（被遮挡 0.12 s 或跑满 24 m 为后备条件）。
- **动作工具**：`tools/kiro-panic-author.mjs` 重写，主角 clip 384 帧、配角 clip 284 帧（三人骨架相同，各共用一份）；`character-assets.ts` 载入配角 clip，`RunnerVisual.posePanic()` 增加 `{ companion, baseScale }`。特特做配角时 `tete-motion.ts` 的 `companion-scare` 模式擦洗特特自己的 `scare` clip（大厅 rig 与跑局 rig 同名骨骼静止旋转最大差 176°，`tools/kiro-probe-rig-rest.mjs`）。选定角色在过场中按 0.875 显示，与大厅 / 配角同尺寸。
- **后脑人脸**：根因是 relief 平滑法线把后脑顶点掰向正前方，投影朝向门槛因此放行；`face-shock.ts` 新增 `faceShockFrontGate` 与顶点阶段的前表面深度淡出（0.22–0.40 q）。`fo3` 三人 8 方位截图确认修复。
- **版本**：`package.json` 0.15.1；设置页 `v0.15.1 · THREE r186`，纯 UI `v0.15.1 · PERSONA HUD`。
- **验证**：见 [CURRENT_STATE.md](./CURRENT_STATE.md) §6 “v0.15.1 技术检查”。

### v0.15.0 Kiro 接手：启动性能、INK GLASS 界面、三人投掷道具、玻璃通道漫画特效与选人道具盘

Kiro 在 2026-10-30 接手（交接见 `docs/handoff/KIRO-HANDOFF.md`，逐步记录见 `docs/handoff/KIRO-PROGRESS-20261030.md`）。用户的总授权是“不破坏项目主结构与资源、玩法设计，其余改动都同意”。本版不改 `src/config/unity-rules.json`、路线、生成、碰撞、曲率、投掷时钟 / ThrowTarget / 飞行时间 / 重力，也不改角色外形与动作。

**1. 启动性能（无视觉变化）**

- `src/render/runner-visual.ts`：`buildSkinAtlas` 的形态学闭运算由逐像素 O(半径) 嵌套循环改为滑动窗口（`boxRows` / `boxColumns`）。离线对 5 张角色贴图和 400 组随机掩码逐像素比对完全一致；4096² 单张 1.3–2.1s → 0.16–0.34s。
- `src/render/exterior-isolation.ts`：小端机直接 `new Float32Array(bytes)`，半精度转换改普通循环，数值不变；启动自耗时 481 → 179ms。
- `vite.config.ts`：`sourcemap: 'hidden'`；Three.js 与 `src/vendor/` 拆成 `vendor-three` chunk。`ui.html` 仍不加载 Three。

**2. INK GLASS 界面（INKWAVE 语法）**

- 用户指定参考 INKWAVE（DevFrancois/inkwave，MIT，Three.js r186），本机运行截图在 `tools/shots/ref-inkwave/`。新增 `src/ui/ink.css`（排在 `style.css` / `menu.css` 后，只作用于 `ink-*` 钩子与测试依赖的少数旧钩子）与 `src/ui/ink-art.ts`（24×24 双粗细图标、按种子生成的双色墨团、点击墨爆、键盘导航才出现的弹簧焦点环）。界面正文字体 Rubik（OFL 1.1，`Rubik-latin-var.woff2` 35,348 B）。
- 覆盖加载页（墨团 logo、条纹进度条 + 定宽百分比、阶段文字、TIP 卡、版本角标）、标题、大厅（底部 TIP 条；宽屏左栏构图）、选人（`选择角色 ROSTER` 墨团标题、`01/03` 计数、圆形箭头、名卡 + 三人切换芯片、黄色条纹主按钮）、设置弹窗。选人背板换成 `select-backdrop.ts` 的 INK 圆盘贴纸 + 互补色墨团（只用圆润墨团，不再有尖刺 / 喷雾 / 撕胶带）。
- 迭代证据：`tools/shots/kiro-audit/v015a-*` 到 `v015d-*`（手机 / 桌面的加载、标题、大厅、设置、三人选人与拼图）。

**3. 标题毛玻璃（用户选定候选 C）**

- `:root { --title-frost: blur(56px) saturate(1.4) brightness(0.84); }` 同时用于活页面 `.start-blur` 的 `backdrop-filter` 与 10s 海报 `html.title-idle #scene` 的静态 `filter`；探针测得活页面 / idle 平均像素差 3.9/255，切换不再跳。
- 根因修复：v0.14 的 `.start-screen::after` soft-light 半调层让 `#ui` 成为隔离混合组，也就成了 Backdrop Root，`.start-blur` 只能看到空的 UI 层而看不到 WebGL 画布。Chrome 里三人一直是清晰的，直到 10s 海报才突然变糊，76px 从未作用到活画面。`.ink-title.start-screen::after { content: none; }` 去掉这层，霜粒由 `.start-blur::after` 自带。`tools/test-menu.mjs` 的下限改为 `blur ≥ 52px`。

**4. 三人投掷道具**

- 用户决定：氮氮扔冰霜道具、鲁鲁扔火焰道具（暂用普通占位模型），特特扔 `G:\比特道具\三角洲比特哨兵母巢收束_爱给网_aigei_com` 里的哨兵母巢（缩小、风格化、适配手持）；资源仅学习交流、非商用。
- 模型管线：`tools/props/build_props.py`（Blender 5.2.2 后台：烘焙姿态 → 归一化 → 焊接 + 有限融并 + Collapse 减面 → 只留 BaseColor / Emissive 小图）+ `tools/optimize-glb.mjs`（meshopt + WebP）→ `public/assets/props/tete-hive-closed.glb` 115,384 B（约 4k 面，手持 / 投掷用）、`tete-hive.glb` 254,956 B、`tete-spider.glb` 235,468 B（约 8k 面，选人页用）。源网格是上千块独立零件，2k 面会揉皱、体素重构 + 烘焙发糊，所以保留原 UV 减面（对比脚本 `tools/props/lod_test.py`）。
- `src/render/prop-models.ts`：GLB 模板 + 程序化占位（冰霜罐 / 冰晶核 / 火焰罐 / 火种），统一归一化到单位最长边，`MeshToonMaterial` + `PROP_RAMP`。手持与飞行由 `src/render/lobby-stage.ts` 包一层 wrapper：`PROP_STYLE.size` **0.19m**（原生罐 0.149m；0.125m 时手机上只有 4–5 CSS px），0.44m 加色光晕（脉动 0.18），10 点 × 0.016s 的彗尾带（头宽 0.085m，替换旧的 3 个残影圆片）。辉光色：冰 `#4fd6ff`、火 `#ff7417`、特特琥珀 `#ffc24a`（青柠色光晕会融进特特的绿色衣服）。
- 本版修正的模型问题：v0.15 草稿的火苗 Lathe 轮廓在 65% 高处就闭合，余下是一根零宽“针”，选人页描边会把它的抗锯齿杂点膨胀成火苗上方的虚线小圈；`flameProfile()` 现在在给定高度内两端闭合（腹部约 40% 高处最宽，凹形火舌收尖）。火焰罐火苗高 0.36 → 0.30，火种改为一红两橙一黄四条火舌的小火堆。

**5. 玻璃通道漫画特效**

- 罐子落点 `NATIVE_MENU.throwTarget`（x 25.5，z 10.6）在手机镜头外 34°、桌面镜头外 19°。旧的“咚! / 啪!”精灵挂在落点上，任何大厅镜头都看不到，已移除。用户决定：特效放在通往玻璃通道的过道口，手机画面右缘露出一部分“拐角”即可。锚点 `LOBBY_FX.anchor (26.4, 2.85, 3.0)` 在手机约 NDC (0.88, 0.28)、桌面约 (0.48, 0.53)，都在三人头顶上方（`tools/kiro-probe-fx-anchor.mjs`）。
- `src/render/lobby-impact-fx.ts` + `src/render/comic-fx-textures.ts`：每个落地是一次小冲击（小烟团最多每 0.15s 一次，光脉冲仍按每个罐计），每 1.25s 最多一次大漫画爆炸，按冰 → 火 → 特特轮换。大爆炸板直径 `0.46 × min(宽, 0.44 × 高)`（手机约 189px，中心靠右缘，约一半露出拐角；桌面约 182px）。美式伪 3D 漫画厚黑描边：冰 8 片冰晶 + 5 团烟、火 9 瓣、特特 9 瓣小爆团；烟团用二级细分二十面体和固定自发光（冰 0.46、火 0.2、爆炸 0.22），不再像灰雪球或多面体。拟声字（冰“咔嚓! / 冻住!”、火“呼轰! / 燃!”、特特“轰! / 嘭!”）宽 0.74 个爆炸直径、顶端不超过上半屏 0.6，叠加层渲染（`depthTest:false`）不被爆瓣吞掉，也不压手机右上的设置键。
- 晃动只作用在 3D 镜头四元数（`GameApp.present()`，仅大厅；冰 0.26°、火 0.22°、特特 0.4°，0.34s 衰减），渲染后复位作者镜头；**DOM 与按钮从不晃**。
- 元素光溢出：`src/render/screenprint.ts` 在半调分层之后做屏幕混合（`1-(1-c)(1-light)`，上限 0.88，按亮度加权），光源 `flashSource (26.6, 1.7, 6.5)`，每罐 0.1、每次大爆炸 0.5、衰减 6.5，半径 0.95 屏高 + 0.28 全厅泛光。放在分层之前时，衰减的光脉冲会把色带边缘拖过大理石地面留下白斑（fx1）。
- 探针：`tools/kiro-probe-lobby-fx.mjs`（`fx1` → `lfx2`）、`tools/kiro-probe-prop-closeup.mjs`（`prop1` → `prop2`）。

**6. 选人页道具盘与技能详情**

- 用户决定（覆盖 v0.13.0 起的“跳跃 / 翻滚示意数值圆环”）：所有角色不再显示跳跃 / 翻滚数值；两侧圆框改为缓慢自转的道具，可略微超出黑描边圆框，道具只做 2D 平面图层的黑描边轮廓（不是 3D 所有边描黑），下方换成道具名，点击弹出技能详情副窗口，弹出时背后变灰暗；按钮不晃。特特 = 哨兵母巢 + 寻猎蜘蛛；鲁鲁 / 氮氮暂用占位模型。
- 数据：`src/config/lobby-fx.ts` 的 `CHARACTER_PROPS`、`ELEMENT_LABELS`（特特的哨兵母巢为“无属性”）、`BADGE_STYLE`（`overhang 1.18`、`lift 0.07`、`sheetOverhang 1.12`、`sheetLift 0.04`、自转 0.56 rad/s、起始 -0.62 rad、仰角 22°、描边 2.6px、投影 3.2px、30fps）。
- `src/ui/prop-badges.ts`：一台离屏 `WebGLRenderer` 依次画每个视图；alpha 剪影填墨后做 16 次偏移膨胀 = 平面描边，下面一层硬投影，上面贴彩色渲染。取景把模型顶点（≤2400 个）在一整圈 20 个角度下做透视投影，最宽姿态 = 圆环直径 × overhang，中心上抬 lift 个直径，扁平的母巢和高瘦的罐子破框量一致（此前按包围盒取景，母巢和蜘蛛都缩在圈里）。圆环 / 画布比例在运行时从布局读取。只在选人页可见时运行，弹窗打开时两侧停转；减弱动态下停在三分之四姿态、只在内容变化时重绘；WebGL 不可用时显示首字替身（`.no-badge-gl`）。
- `src/ui/prop-turntables.ts`：`MenuUi` 只依赖这个无 three.js 的接口。`GameApp` 注入 `PropBadgeRenderer`；`/ui.html` 用 `GlyphTurntables`，模型画布不进 DOM，纯 UI 入口继续满足“无 canvas、无 3D 请求”。
- `src/ui/menu.ts` / `src/ui/ink.css`：`button.ink-prop`（`#prop-left` / `#prop-right`）替换 `.ink-stat`；新增 `section#prop-sheet`（标题 + 拉丁名、160px 圆台、种类 / 属性 / 角色芯片、简介、要点、注释）。用户第二轮要求去掉“知道了”，改为右上角白底墨边黑叉圆形关闭键 `.ink-close`（44×44，`ICON.close`）。打开时选人页和工具列 `inert`，焦点到关闭键并锁 Tab，方向键不切人；Esc / 遮罩 / 关闭键都能关，并把焦点还给道具盘。遮罩 `rgb(10 9 14 / 64%)` + `blur(4px) grayscale(0.78) brightness(0.8)`。主按钮副标题改为“点两侧道具，看技能详情”。
- 文案：只写游戏里真的发生的事（例如寻猎蜘蛛写“目前只在选人页展示，大厅里不投掷”），注释统一“仅展示，不影响跑酷”，占位模型加“占位模型 · 正式美术待补”。
- KN Bobohei 子集重建为 712 字（582 个 CJK，新增 93），103,264 B；新文案所在文件缺字检查 0。
- 首次进入选人页：转台的 WebGL 上下文原本在点击里同步创建（SwiftShader 下 `getContext` 1.3s，`.seeking` 晚到 767ms）。`PropBadgeRenderer.warm()` 改在大厅空闲时（`requestIdleCallback`，超时 2.5s）建上下文、`compileAsync` 编译、`initTexture` 上传贴图；之后 `enterSelect` 43ms（原 1,340ms）。主渲染器首次画选人页的 `onFirstUse` 着色器编译（SwiftShader 约 2.3s）仍在，推测是既有卡顿（未用 v0.14 代码复测），留给“镜头丝滑度”任务。探针 `tools/kiro-probe-select-hitch.mjs`、`tools/kiro-probe-select-profile.mjs`。
- 探针：`tools/kiro-probe-props-ui.mjs`（手机 430×932@2 与桌面 1440×900：三人选人页、特特两件道具的详情、Esc / 焦点 / inert / 方向键拦截），`props1` → `props4`。

**6b. 开跑与首次进选人页的卡顿（用户：前期预加载可以长一些）**

- 探针 `tools/kiro-probe-opening-profile.mjs`（点「开跑」到窗外镜头的长任务 + CPU 剖析）、`tools/kiro-probe-program-diff.mjs`（`renderer.info.programs` 前后对比）。修复前（SwiftShader）：开场里首次编译着色器 2.5s、贴图上传 1.7s、配角跑步骨架的皮肤描边图集 0.7s，长任务 1.4–1.5s；首次进选人页再编译 1.25s。
- `GameApp.warmUp()`：加载画面的最后一步（进度 99%，“正在预热镜头与角色…”）。建好开场配角用的两套跑步骨架（不进场景，皮肤图集按贴图缓存）、上传全部贴图（`src/render/warm-up.ts`）、按截屏管线的同一渲染目标编译所有程序并强制链接（`ScreenprintPipeline.warm`）。`main.ts` 用 `deferWarmUp()` 让预热等特特的 VRM 骨架装好再做，一次覆盖三人。`?nowarm` 可跳过，仅用于对比。
- 选人背板：`SelectBackdrop.warm()` 预先画好三人的印刷背板并先挂一套贴图，预热编译的就是带贴图的程序；以前材质没贴图，编译出的变体没人用，首次进选人页才链接真正的那个。
- 开场大厅：`ArchitectureStream.reset()` 不再销毁开场大厅，改为“停放”（`parkOpening`），`placeHall` 原样放回。以前每次开跑都会销毁它的外景隔离材质，three 跟着释放 2 个 MeshPhysical 程序，开场第一帧再重新编译（约 2.2s）。
- 结果：开场 0 个新程序、0 次重复编译（三人都测过），着色器 / 贴图耗时从 4.2s 降到约 20ms，最长任务 267ms（窗外切镜附近的遮挡射线检测）；首次进选人页不再编译，`.seeking` 46ms 出现。代价：加载到标题约多 5s（SwiftShader A/B：8.7s → 14.4s），真机有 GPU 时会少很多，未实测。
- 本轮验证（2026-10-31 01:30）：`tsc -b`、`vite build` 退出 0（`main` 332.71 kB / gzip 102.74，`menu` JS 63.56 kB，`ui.html` 与 `menu` chunk 仍不引用 three）；8 项回归一次批量全部 EXIT=0、0 pageerror（`tools/kiro-v015g-*.log`）。前一批 `v015f` 里 `hudfit` 第 3 档在开场等待 HUD 时超时一次，单独重跑与 `v015g` 整批都通过，原因没能复现。

**7. 验证（2026-10-30 20:10，无头 Chrome + SwiftShader）**

- `tsc -b`、`vite build` 退出 0。`main` JS 330.27 kB（gzip 102.05）、`vendor-three` 837.08 kB（gzip 212.58）、`menu` JS 63.48 kB（gzip 18.45）、`menu` CSS 163.61 kB（gzip 32.48）、`ui` JS 5.42 kB、`ui` CSS 8.47 kB；`ui.html` 与 `menu` chunk 不引用 `vendor-three`。
- 8 项回归一次批量全部 EXIT=0、0 pageerror（`tools/kiro-v015e-*.log`）：`ui`（`v0.15.0 · PERSONA HUD`）、`hudfit`、`pause`（`heldDistance 35 / resumedDistance 39.3 / afterRestart 4.3`）、`coins`（605 / 612 / 565 枚，holes / leadIns 0）、`lanes`、`lobby`、`gameplay`、`menu`（既有 6 条 `PropertyBinding` 根轨道 warning）。
- 专项：`props4`（两档设备、三人六盘就绪、详情焦点 / inert / 方向键 / Esc 全过）、`hitch2` / `prof2`（`enterSelect` 43ms）、`lfx2`、`prop2`。
- 未验收：物理 iPhone 的第二个 WebGL 上下文、2D 膨胀描边、漫画特效、光溢出与 56px 毛玻璃的成本 / 发热；DPR 3 描边与破框观感；占位模型美术；特效节奏与拟声字音量感；INK GLASS 与 INKWAVE 的接近程度；用户视觉与商业签收。

**8. 测试与工具**

- `tools/test-menu.mjs`：选人日志从 `.ink-stat` 改为 `.ink-prop`。标题毛玻璃断言修掉一个竞态：标题页 10s 后会自动进入低功耗海报，而 SwiftShader 在 `ready` 后可能卡主线程数秒，测试读到 idle 态的 `backdrop-filter: none`（实测 `idleAtRead: true`）。现在在任何 `await` 之前读取，并按当前状态读同一条 `--title-frost`（活页面 `.start-blur`，idle `#scene`），下限仍是 52px。
- `tools/kiro-run-regression.ps1`：新增 `-Tag`（日志 `tools/kiro-<tag>-<name>.log`）与 `-Only`。新增截图裁切工具 `tools/kiro-crop.py`。

**9. 第二轮反馈：拟声字 / 腐蚀、特特投掷 v2、三角站位、开场惊慌表演、配角退场、震惊脸（2026-10-31）**

用户把第二轮全部交给 Kiro 决定，并要求“先完成所有的动作相关任务，之后再修改表情”。本节覆盖 v0.11.0 / v0.10.4 记录里的开场分镜与“特特只用原笑脸”的限制（用户新指令：开场震惊脸参考 p1–p5，特特为龇牙惊恐；v0.10.4 的 O 嘴仍不恢复）。玩法、路线、生成、碰撞、`unity-rules.json` 未改。逐步记录见 `docs/handoff/KIRO-PROGRESS-20261030.md` §7–§8。

- **拟声字 / 腐蚀**：火焰 `我的浮木\n[哔哔]!!`（马赛克贴条），特特 `吼{～～～}!!`；特特大爆炸在通道口左下留暗褐紫腐蚀泼溅（`CORROSION`，2.0 s 停留 + 0.6 s 淡出）。
- **特特投掷 v2**（`tools/kiro-tete-throw-edit.mjs` → `public/assets/characters/tete/throw.json`）：出手点在头套正前方下巴高度，左手收在胸前，不再像砸地；节奏和出手相位不变。
- **三角站位方案 A + 弧线切人**（`NATIVE_MENU.actors[].position`、`run-camera.ts`）。
- **开场惊慌表演**：`tools/kiro-panic-author.mjs` 在原生氮氮骨架上制作，三人共用 `public/assets/characters/panic/shared.json`（3.733 s）与 `src/config/opening-panic.json` 的镜头 / 路线曲线。节拍：快推 0–0.30 → 受惊抬头点头 0.36–0.53 → 怔住 0.54–1.04 → 快拉到 1.24 → 蓄力 1.24–1.40 → 起跳最高点 1.53 → 空中转身 → 着地 1.73 → 慌乱 S 形冲出 1.97 起。快拉停在 4.0 m / FOV 62，之后机位固定只转头跟随（`followRate` 11）；特特近景 1.85 m。去掉三人远景 0.24 s 停顿。
- **配角退场**：选氮氮 / 特特时另两人斜向跑过镜头两侧；选鲁鲁时另两人走后墙门洞并拐到墙后，只露一点背影。`companionBolt = pullEnd − 0.08`，6.4 m/s。三选角 `blocked` 全为 `null`。
- **震惊脸**：三人脸是贴图照片、没有 morph。`face-shock.ts` 在头骨绑定空间把 LivePortrait 编辑过的 8 帧（原脸重建 → 刚惊到 → 惊恐峰值）投回脸上；氮氮 / 鲁鲁嘴部上移 0.045 / 0.04 × 脸高，特特拱形小幅咧嘴（`mouthArch` 0.034、`mouthWiden` 0.06）。为了“删除原表情的嘴部”，加了 relief：原笑嘴在网格上的凹陷在惊吓期间抬到闭运算平滑面，法线换成平滑面法线，口腔内壁和后脑勺不受影响。修正了特特 MToon 阴影贴图透出原笑脸、拱形中心偏高、睁大的眼睛被镜框排除区盖回原图等问题。
- **换模保护**：`faces/<id>-shock.json` 记录采集时的 `faceVertices`，运行时脸网格顶点数不符就不绑定震惊脸（不会贴错位）。
- **角色基线存档**（用户要求，氮氮 / 鲁鲁之后换精细模型）：`archive/character-baseline-v0.15.0-20261031/`，`README.md` 写换模说明，`rig-manifest.json` 是骨架与动作清单，`payload/`（约 151 MB，`.gitignore` 排除）是资源与管线副本，生成脚本 `tools/kiro-rig-archive.mjs`。
- **验证**（2026-11-01 凌晨，本机无头 Chrome + SwiftShader）：`tsc -b`、`vite build` 退出 0（`main` 367.47 kB / gzip 114.62，`vendor-three` 843.44 kB）；8 项回归 `tools/kiro-v015k-*.log` 全部 EXIT=0、0 pageerror；开场逐帧探针 `op12`、配角 `blocked` 探针、震惊脸探针 `fs12` / `fs13` 0 错误。
- **暂停的表情细化**：鲁鲁惊恐峰值帧里原上排牙比新嘴宽、嘴上沿露一条白边；氮氮 / 鲁鲁上移幅度与特特咧嘴待用户看。用户视觉与物理 iPhone 未验收。

### v0.14.0 HUD 回调放大、出口屋面收边、Cherry Bomb One 与分层标题演出（历史）

用户在本轮提出五项：① 跑局 HUD 又偏小，整体放大，约比此前的大版小一档；② 对照 `Video Project 6.mp4` 00:04–00:05（出总裁厅拐角后）调查并修补房顶空缺无连接；③ 拉丁字母仍不像参考图里胖乎乎、厚黑描边/黑投影、伪高光与伪 3D 阴影、带油漆污渍的儿童卡通气泡字，要求大量调研或生成；④ 主标题背景要更炫：更多泼溅涂鸦、2D 卡通爆炸图层，右上角加一个占位不大的纯色氮氮剪影在短跑道上持续奔跑，且每个背景图层都要有独立入场/退场；⑤ 尽量调用高级工具与素材。本轮不改玩法、路线、生成、碰撞或角色动作。

**1. HUD 回调放大，四档仍然可读**

- `src/style.css`：三块板高度 77→**83px**（分数）/ 56→**60px**（距离）/ 64→**68px**（金币），右列金币板 128→**138px**（≤360 档 136→**126px**），暂停键 46→**50px**（≤360 档保持 46px），三块背板体统一 70→**75px**；左栈宽度 `clamp(132px, 35.5vw, 158px)`、gap 8px 不变。板高较 v0.12.1 大版（86/62/70、144）低约 4%，较 v0.13.0（77/56/64、128）高 8–13%。
- 数字字号：分数 `clamp(53px, 14.2vw, 62px)`、距离 `clamp(37px, 9.7vw, 43px)`、金币 `clamp(37px, 9.9vw, 44px)`；标签仍是 8px / 6.5px，不做同步放大，保持“数字压过饰板”的主次。数字仍只用 Titan One，金币图标仍 20×20 `object-fit: contain`，文案“哈弗币”。
- `npm run test:hudfit` 四档 430 / 390 / 360 / 320 全部 `fits:true`：实测分数 **61.06 / 55.38 / 53 / 53px**，距离 **41.71 / 37.83 / 37 / 37px**，金币 **42.57 / 38.61 / 37 / 37px**；金币板 138 / 138 / 126 / 126px，暂停键 51 / 51 / 46 / 46px；`sideOrder / pauseTap / tabsTiny / typeLarge / onTab / rowClear / tagOnPlate / iconInTag / iconBesideCopy` 全部为真，数字均未越出视口。原始输出 `tools/hudfit-v014.log`。

**2. 总裁厅出口屋面：开放 glass canopy 加混凝土收边**

- 从 `Video Project 6.mp4` 抽帧 4.50 / 4.62 / 4.75 / 4.88 / 5.00 / 5.12 s 到 `tools/shots/video6/full_*.png` 对照：走廊模块的作者化 canopy 在靠大厅一端是**开放的玻璃壳**，顶板边缘没有梁、柱或封板，转出总裁厅后从侧后方看就像一块悬空玻璃，屋面与大堂门洞之间留下一条透空缝。此前只在入口做了宽度适配，没有做结构连接。
- `src/render/architecture.ts` 新增 `addCanopyCollar(group, z)`，在**每个走廊模块的两端**（`moduleIndex === 0` 用 `-moduleLength/2`，`moduleCount - 1` 用 `+moduleLength/2`）加同一条混凝土收边：9.35×0.92×0.62m 过梁压在顶板下缘（y 5.66）、9.5×0.34×1.24m 浅顶盖包住开放壳顶（y 6.24）、两侧 0.46×5.36×0.62m 立柱落到地面并与玻璃线齐平（x ±4.56）、9.1×0.12×0.68m 内凹阴影缝当印刷接缝（y 5.16）。材质为新建 `MeshStandardMaterial('#a3a098', roughness 0.92)`，阴影件×0.82，均走 `applyCurvedWorld`，与既有走廊曲面一致；组名 `canopy-collar`，便于后续排查。
- 因为每个模块两端都加，总裁厅前后、以及所有其他大厅接口都得到同一收边，不再只修一个转角。探针截图 `tools/shots/roof-probe/a-hall-exit.png`、`d-corridor-roof.png`、`e-corridor-above.png`、`f-corridor-outside.png`、`g-corridor-outside-high.png`、`h-seam-top.png` 显示过梁—顶盖—立柱连续；**视频同角度的最终观感仍需用户验收**。

**3. 拉丁显示字体换成 Cherry Bomb One**

- 在 `tools/font-eval/` 对 Bagel Fat One、Baloo 2 800、Bubblegum Sans、Chango、Cherry Bomb One、Sour Gummy 做同字号样本（`specimen-430.png` / `specimen-320.png`）比较：Bagel 太规整、Baloo 偏几何、Bubblegum 字重不足、Chango 近方块、Cherry Bomb 的**鼓胀笔画、内白不规则、字面高低错落和圆钝转角**最接近参考图的儿童卡通气泡字。最终采用 **Cherry Bomb One**（OFL 1.1，`CherryBombOne-latin.woff2` 22,752 B，许可全文 `OFL-CherryBombOne.txt`），两个入口都预加载，`@font-face` 设置 `font-display: swap`。
- `src/ui/menu.css` 的 `--font-display` 与 `--font-bubble` 改为 `"Cherry Bomb One", "Bagel Fat One", "KN Bobohei", "Arial Black", Impact`；Bagel Fat One 退为后备，Titan One 仍只用于数字，中文继续落到 KN Bobohei（Cherry Bomb 无 CJK）。覆盖位置包括标题英文贴纸、大厅英文标题、选角 `CREW FILE` / 拉丁名 / 计数器 / 属性帽与数值、设置版本标签、结算 `RUN ENDED` / 印章 / 清单与编号。
- 贴纸质感沿用并强化现有印刷规则：英文标题 `.title-en` 为 0.085em 墨色 `-webkit-text-stroke` + `paint-order: stroke fill` + 单段 `0.05em 0.062em` 硬墨影，`::after` 用 176° 白色渐变裁进字形做伪高光；中文标题 `.wordmark-cn` 保留 9–13px 描边与 `0.105em 0.16em` 墨边 + `0.13em 0.195em` 套色板两段硬影；橙底贴纸保留半调网点、3px 墨边、6×7px 硬影与倾斜。选角拉丁名保持 4px 深墨描边 + 角色色/钴蓝/深墨三段硬影（紧凑档 3px）。标题（字标）`text-shadow` 仍受“最多两段”红线约束。
- 截图复核：`v014-title-430.png`、`v014-title-390-final.png`、`v014-title-320-final.png`、`v014-title-desktop.png`、`v014-lobby-*.png`、`v014-select-late-430.png`、`v014-select-desktop.png`、`v014-gameover-desktop.png`、`v014-settings-desktop.png`；320 档与 reduced-motion 也未回退成 Arial Black。

**4. 标题背景扩为多层独立印刷 + 氮氮跑圈**

- `src/ui/title-graffiti.ts` 在原有撕边墨块、轨道环、双喷溅、半调尘、缎带、火花、胶带/印章、套准线之外新增：
  - **4 枚 2D 卡通爆炸**（`BURST` 手剪 8 角星形，纸/珊瑚/青柠/墨四色套印），分别落在左下、右中、上中、右下，各带最多 4 根动作射线；入场 `tg-burst-in` 从 0.16 缩放带回弹，待机 3.4s 呼吸，退场按 a 膨胀 1.5×、b 内爆 0.32×、c/d 缩到 0.18× 三种方向弹走。
  - **17 个喷漆飞沫/喷线**（`.tg-spray` / `.tg-mist`）：14 颗不同颜色大小的漆点 + 3 道斜喷线，逐点 `--d` 错峰弹出、2.6s 闪烁，退场整体放大淡出。
  - **4 条湿漆滴 + 1 个滴落圆点**（`.tg-drips`）：从撕边下缘 `scaleY(0)` 长出再挂住，退场向下 36px 坠落淡出。
  - **右上角氮氮纯色剪影跑圈**（`.tg-runner`，`translate(520 42) scale(0.66)`）：140 单位短跑道含墨底、青柠面、滚动虚线（`stroke-dashoffset -24` 循环）与刻度；三道速度线、三团尘点；剪影由围巾、两帧交替腿、躯干、圆头、叶子和单眼笑脸组成，只用 `--tg-plate` 青柠色 + 墨线，不带角色贴图。入场从右侧滑入并轻微压扁，待机身体 0.48s 上下浮动、两帧腿交替、围巾摆动、尘点循环；退场向右跑出 62px 同时跑道压缩到 14% 宽。`prefers-reduced-motion` 下停在单帧站姿。
- 退场编排：`.start-screen.leaving` 给每一类印刷层各自的 keyframes（burst / spray / slab / ring / wash / splat / swash / drips / spark / sticker / details / runner / track），涂鸦整场只在 **0.34s 后淡出 0.16s**，让各层先完成自己的动作；四个汉字仍按 45ms 间隔从左到右甩出，整页 0.54s 下沉。
- **交接层级修复**：`.start-screen` 在 `#ui`（z-index 10）内，而大厅 `.menu-root` 以 z-index 15 在点击瞬间挂载，逐层退场会被整个盖住，Chromium 还会把被遮挡的合成动画判为不可见。`src/style.css` 新增 `#ui.title-exiting { z-index: 20; }`，`src/ui/hud.ts` 的 `hideStart()` 在开始退场时加类、560ms 收起后移除，`showStart()` 负责清掉残留；title 退出期间 HUD 根层临时抬到大厅之上。修复前慢放截到的都是大厅，修复后 `v014-exit-live-80/220/380.png` 与 `v014-exit-realtime-60/200/340.png` 才真正看到爆炸消失、漆滴坠落、四字飞散。
- 尺寸红线保持不变：涂鸦仍锁 `.title-mark`，封面 `width:128%`、大厅 `112%` 并下移 22% 自身高度，不使用 `vw`，桌面比例不会被糊屏。

**5. 验证与未验收**

- 无头回归（全部退出码 0，原始输出 `tools/menu-v014.log`、`gameplay-v014.log`、`coins-v014.log`、`lanes-v014.log`、`lobby-v014.log`、`pause-v014.log`、`hudfit-v014.log`、`ui-v014.log`）：`typecheck`、`build`、`test:menu`、`test:gameplay`、`test:coins`、`test:lanes`、`test:lobby`、`test:pause`、`test:hudfit`、`test:ui`。`test:ui` 断言 `v0.14.0 · PERSONA HUD`；`test:menu` 断言标题角色可见、毛玻璃 ≥68px、idle 降级、home 往返、三选角与完整流程。
- 构建体积：`main` JS **1,127.13 kB**（gzip 301.78）、`menu` JS **67.23 kB**（gzip 18.33）、`menu` CSS **124.88 kB**（gzip 24.80）、`ui` JS 5.46 kB（gzip 2.13）、`ui` CSS 8.47 kB（gzip 2.35）；字体资源约 152 kB。
- 仍未验收：物理 iPhone 的安全区、HUD 拇指遮挡与 DPR 3 观感；`Video Project 6` 同角度屋面最终观感；Cherry Bomb One 的最终商业观感与字形缺字（仅拉丁）；4 枚爆炸 + 喷漆 + 跑圈的动效节奏是否过密；76px 毛玻璃、SVG 撕边滤镜、伪高光与多层退场的真机 GPU/发热成本；用户名下的商业签收。以上均为无头 Chrome + SwiftShader 的结构性证据，不等于视觉或商业验收。

### v0.13.0 字标同体涂鸦、恢复角色毛玻璃、HUD 缩体与伪 3D 数值圆环（历史）

用户在一轮反馈中提出六项：① 标题页只加高斯模糊、不要消除三人，模糊与毛玻璃都要更强；② 游戏中 HUD 整体调小；③ 数字字体换回上一版、数字小标签再小一些、“金币”改“哈弗币”、图标不要拉伸；④ “XX快跑”背后涂鸦太随意，要用高级设计工具多加图层与特效，点击任意处要有对应退场，四个汉字从左到右弹出并可随涂鸦一起退场；⑤ 装饰必须与文字一体，不能因窗口比例变化糊满整屏；⑥ 选角切人要有退场动效，左右数值改为“带描边伪 3D 圆图层”，后续放旋转 3D 技能/武器模型，参考 REA 项目 INKWAVE 的武器环绕 UI。本轮只改 UI、排版与标题/选角演出，不改玩法、路线、生成、碰撞、镜头时序或角色动作。

**1. 标题页恢复角色 + 76px 毛玻璃**

- `src/game/game-app.ts` 的 `enterTitle()` 由 v0.12.1 的 `setActorsVisible(false)` 改为 `setActorsVisible(true)`；三名大厅角色、手持喷罐与投掷物全部回到 attract 舞台，标题模式不再跳过 `screenprint.protectFace`。`enterMenu` / `enterSelect` / `returnToLobby` 保持可见。`debugState().lobby.actorsVisible` 现在标题页与大厅都为 `true`。
- `src/style.css` 的 `.start-blur`：`inset:-56px`、`scale(1.05)`、`backdrop-filter: blur(76px) saturate(1.18) brightness(0.92) contrast(0.62)`（同时写 `-webkit-` 前缀）；背景改为烟灰蓝多段渐变 + 左上奶白、右下青柠微光；`::before` 两层奶白/钴蓝柔光（`mix-blend-mode:screen`），`::after` 3px 细霜粒（`overlay`，opacity 0.62）。`.start-screen` 保留 1px 内边光与 24px 顶部内发光。idle 静态降级从 36px 提到 **48px**（`saturate(1.12) brightness(0.82)`），逐帧 `backdrop-filter` 仍为 `none`。
- `tools/test-menu.mjs` 标题断言更新为 `actorsVisible === true`、模糊 ≥68px、`::before/::after` 径向层、idle `backdrop-filter:none` 且 `#scene` 含 blur；home 往返后角色仍可见。截图 `tools/shots/v013-430-title.png`、`v013-desktop-title.png`、`v013-430-lobby.png` 复核角色被化成柔和色块、不是剪影。

**2. 9 层丝网印涂鸦，与字标同体**

- 新增 `src/ui/title-graffiti.ts`，输出一块 `viewBox="0 0 640 340"` 的内联 SVG；9 类印刷层：撕边墨块（`feTurbulence + feDisplacementMap`）、奶白纸底、珊瑚错版、轨道环 + 星、双喷溅 + 墨影 + 半调咬边、网点尘、缎带下划线、三枚火花、胶带 `B2 INK CREW` + 圆形 `RUN CLUB` 印章 + 套准线/滴痕/虚线弧。所有颜色走 `--tg-slab / --tg-plate / --tg-accent / --tg-ink / --tg-paper`，封面用品牌色，大厅随角色换色；没有虚构作者署名。
- `src/ui/hud.ts` 把标题包进 `.title-mark`：`.title-graffiti` 绝对定位、`width:128%`、`aspect-ratio:640/340`、`z-index:1`，四字 `.start-title-cn` 在 `z-index:2`；涂鸦尺寸只由字标字号决定，**不再使用 `vw`**，旧 `.start-splatfield` / `splat-field` 未被恢复。大厅 `menu.ts` 的标题使用同一函数，`.lobby-graffiti` 为 `112%`、`translate(-50%, calc(-50% + 22%))`，并隐藏重复的 `INK CREW` 胶带，只留圆形 `RUN CLUB` 印章；430 与 1280 截图均完整不裁切。
- 入场：四字保持 `--i` 从左到右弹入，延迟改为 `0.18s + 0.11s/字`；涂鸦各层以 `tg-slab-slam / tg-spin-in / tg-splat-*-pop / tg-wash-in / tg-draw / tg-stick-in / tg-spark-pop` 等错峰落位。退场：`.start-screen.leaving` 同时触发 `title-stage-out` 0.54s、`tg-exit` 0.44s（先鼓胀到 1.07 再旋转剥离）、`start-letter-out` 0.36s（45ms/字，左到右甩出）与 `start-blur-out` 0.5s/0.08s。慢放截图 `v013-430-leaving.png` 显示前两字已淡出、后两字仍在，证明逐字错峰；`prefers-reduced-motion` 下全部压到 0.001ms。标题仍只响应点击/轻触，`text-shadow` 保持“墨边 + 单层套色板”。

**3. HUD 缩体、Titan One、哈弗币与不拉伸图标**

- `src/style.css`：分数板 86→77px、距离板 62→56px、金币板 70→64px；左栈 `clamp(136px,37vw,164px)`→`clamp(122px,33vw,148px)`、`top` 16→13px、`gap` 8→7px；右列金币板 144→128px（≤360 档 136→118px），暂停键 48→46px（≤360 档 44px）。背板 body 78→70px 宽。
- 数字：分数 `clamp(56px,15vw,66px)`→`clamp(48px,12.8vw,57px)`、距离 `38–45→34–39`、金币 `40–47→34–40`；描边 3→2.6px / 2.5→2.2px。数字字体改为 `var(--font-num)` = **Titan One**（`public/assets/fonts/TitanOne-latin.woff2` 10,732 B，OFL 1.1，`OFL-TitanOne.txt` 随包；`src/ui/menu.css` 新增 `@font-face` 与 token，`index.html` 预加载），仅用于数字；标题/正文/中文仍为 Bagel Fat One / Sour Gummy / KN Bobohei。
- 标签：`b` 8→7px、`i` 7→6px，暂停键图标 20px；金币可见文案改为“**哈弗币**”（英文仍 `COINS`），`.coin-glyph` 固定 18×18、`object-fit:contain`、`max-width/max-height:18px`，不再被 plate 拉伸；数字 `right:28px`。
- `tools/check-hud-fit.mjs` 增加 `numeralFont` 包含 `Titan One`、`coinCopyText === '哈弗币'`、图标宽高相等且 `objectFit:contain`、数字字号下限 48/34/34、背板 ≤76px 等断言；430/390/360/320 四档 `fits:true`。

**4. 选角退场 + 带描边伪 3D 圆环**

- `src/ui/menu.ts` 选角标记从竖卡改为两个 `.stat-column`（`#stat-jump` / `#stat-roll`）：纸质 `.stat-cap`、`.stat-ring`（`.stat-arc` 锥形进度 + `.stat-orbit` 虚线轨道 + `.stat-mount` 22px 内凹盘 + `.stat-icon`）、Titan One `.stat-value` 与“示意”标注；`renderStats()` 继续把跳跃 82% / 翻滚 68% 写入 `--value`，`aria-label` 明确“武器座占位、数值为示意、当前没有能力加成”。
- `src/ui/menu.css`：104px 圆座、4px 墨边奶白盘、`0 7px 0` 墨挤出 + `0 12px 0` 角色色第二层板；`conic-gradient(from 212deg, var(--stat-plate) 0 var(--value), ink/16% var(--value))`；26s 轨道旋转与端点铆钉；帽签/数值章压住盘缘。入场 `stat-mount-in` / `stat-disc-in` / `stat-cap-in` / `stat-value-in` 依次落位。
- 退场：`beginSelectRefind()` 只在旧身份已显示时加 `.leaving`，圆座 0.4s 蓄力后下沉旋转剥离（`stat-mount-out`），盘体 `stat-disc-out`、帽签 `stat-cap-out` 0.28s、数值章 `stat-value-out` 0.3s；身份贴纸 0.34s、拉丁名 0.34s、底部卡片 0.32s 同步离开；470ms 后清类，返回计时 450ms。`revealSelectInfo()` 重新触发入场，飞行中不显示旧信息。`prefers-reduced-motion` 清计时。
- 响应式：≤370 宽 96px；≤760 高 92px/底 212px；≤620 高 76px/底 196px，箭头同时上移到 45% 并缩为 44×54 避开帽签；≤560 高横屏 64px/底 56px 并隐藏帽签；≥700 宽左右圆盘收进 820px 舞台轨。430 基准左右偏移从 10px 调到 13px，帽签不再出屏；320 档箭头 228–283、帽签 284–313 不重叠。
- 参考限制：REA / INKWAVE 工程源码本机不可用，圆环依据用户文字描述与现有丝网印语言重建，**不是逐像素照搬**，需用户视觉确认。

**5. 测试与截图**

- `npm run test:hudfit`：430/390/360/320 四档 `fits:true`；分数 55.04/49.92/48/48px，距离 37.84/34.32/34/34px，金币 38.7/35.1/34/34px；字体栈含 Titan One、图标 18×18 `contain`、文案“哈弗币”。
- `npm run test:menu`：标题角色可见/毛玻璃 ≥68px/高光霜粒/idle 48px 静态模糊、home 往返、选角三档、开场、跑局、结算、设置持久化；`test:ui`：`UI_TEST_OK`、`v0.13.0 · PERSONA HUD`、三档工具列适配。
- 截图：`tools/shots/v013-430-title.png`、`v013-430-leaving.png`、`v013-430-lobby.png`、`v013-desktop-title.png`、`v013-desktop-lobby.png`、`v013-desktop-leaving.png`、`v013-select-430/390/320/desktop.png`、`v013-select-*-exit.png`、`v013-game-select-430.png`、`v013-game-select-exit-430.png`。全量回归原始输出 `tools/regression-v0130-*.log`，结果见 §11。
- 版本：`package.json` 0.13.0；设置页 `v0.13.0 · THREE r186`；纯 UI `v0.13.0 · PERSONA HUD`；`UI_VERSION` 已同步。
- 未验收：76px `backdrop-filter` 与 SVG 撕边滤镜在物理 iPhone / 低端 GPU 的帧率、发热与 DPR 3 清晰度；圆环帽签/数值章在真机的描边锐度；四字与切人退场的真实手感；桌面/横屏观感与整体商业品质。无头测试只证明状态机、几何与计算样式，不代表视觉签收；本轮未提交或推送。

### v0.12.1 大厅返回封面 + 空场毛玻璃标题页（历史）

用户要求“在大厅加个返回入口”，并“主页面后方不要看到人物，加入毛玻璃质感的高斯模糊”。此前 attract 标题页是单向入口，大厅无法回到封面；角色虽被 34px 模糊，但仍能辨认。

- 导航：`src/ui/menu.ts` 的 `.utility-rail` 顶部增加 `#menu-home` 圆形键（46px，短屏 42px），图标为同风格粗描边房子，`aria-label="返回标题页"`；顺序 **封面 → 声音 → 设置**，`onTitle` 为新增回调。`src/game/game-app.ts` 接线 `menu.onTitle = () => this.enterTitle(false)`；`src/ui-preview/main.ts` 接线 `menu.onTitle = () => goTitle()`，纯 UI 入口行为一致。返回后 `scheduleTitleIdle()` 重新计时，点击标题页再进大厅，可重复往返。
- 空场：`src/render/lobby-stage.ts` 新增私有 `roster` 组，三个 `RunnerVisual`、手持喷漆罐、每组 6 个投射物与 3 个拖影全部挂在 roster 下；墙面贴花、18 个墙泼溅与 8 个冲击痕仍在 `group`。`setActorsVisible(visible)` 只切 roster；`enterTitle()` 隐藏，`enterMenu()` / `enterSelect()` / `returnToLobby()` 恢复。标题模式跳过 `screenprint.protectFace`。`lobby.debugState()` 增加 `actorsVisible`。
- 毛玻璃：`src/style.css` 的 `.start-blur` 从 34px 提升到 56px，叠加 `saturate(1.05) brightness(0.88) contrast(0.72)`；`inset` -28 → -40px；背景为烟灰蓝渐变 + 左上奶白高光；`::before` 用 screen 混合铺奶白/钴蓝柔光，`::after` 用 3px 细霜粒（overlay）；`.start-screen` 加 1px 内边光与顶部内发光。`html.title-idle #scene` 静态模糊从 28px 提升到 36px，idle 仍关闭 per-frame `backdrop-filter`。
- 测试：`tools/test-menu.mjs` 断言标题页 `actorsVisible=false`、`backdrop-filter` 模糊 ≥40px、`::before/::after` 存在、进入大厅 `actorsVisible=true`、`#menu-home` aria-label 与可见性、点击 home 回标题后角色再次隐藏且 start 重新显示、再点击回大厅；截图 `title-attract.png`、`title-attract-idle.png`、`title-return.png`。`tools/test-ui-only.mjs` 增加纯 UI home 往返，fit 矩形加入 home（430/390/360 `fits:true`）。
- 版本：`package.json` 0.12.1；设置页 `v0.12.1 · THREE r186`；纯 UI `v0.12.1 · PERSONA HUD`；`UI_VERSION` 已同步。
- 自动验证：`typecheck`、`build`、`test:menu`、`test:ui` 通过；其余玩法/暂停/金币/车道/大厅/HUD 回归见 §11 日志。无头 Chrome + SwiftShader 只证明状态机、尺寸与计算样式，不代表 56px blur 在物理 iPhone 的发热、帧率或用户视觉签收。
- 未验收：物理 iPhone（blur 成本、home 键拇指可达性）、空场背景的最终观感、用户视觉/商业签收。

### v0.12.0 泡泡字体全站替换（历史）

用户提供 “YOU ARE THE CUTEST” 黑色气球字参考，要求把 Web 项目的数字与文字全部改为同类字体，中文也使用类似泡泡字，同时保留所有元素的粗黑描边。

- 字体系统：`Bagel Fat One`（显示 / HUD 数字 / 拉丁标题，OFL 1.1，24,376 bytes）+ 可变 `Sour Gummy`（正文与标签，OFL 1.1，100–900，31,892 bytes）+ `KN Bobohei` 荆南波波黑（中文首选，OFL 1.1，62,752 bytes 子集）。`ZCOOL KuaiLe` 与 3 字形 `Smiley Sans` 仅作末级回退。
- 中文子集含 331 个 CJK 字形及 ASCII/标点；覆盖 `src` 与 `public` 当前界面文案的 326 个 CJK，复核缺失 0；子集清单 `tools/font-subset-text.txt`，改文案后需重新子集化。
- `src/ui/menu.css` 统一四个字体 token；`src/style.css`、`src/ui-preview/ui-preview.css` 的 Titan One / Rubik / PingFang 硬编码全部改为 token；大厅 Canvas 招牌与贴纸改用 Bagel / KN；`index.html` 与 `src/main.ts` 预加载并 `document.fonts.load` 三套字体。
- 粗黑描边保留：HUD 数字继续 `paint-order: stroke fill` + 2.5–3px `-webkit-text-stroke` + 珊瑚/银硬挤出 + 半调底印 + 伪镂空幽灵；标题 `wordmark-cn` 继续 ≥8px 描边与单层套色板。
- 排版校准：距离数字 `clamp(40px, 10.4vw, 45px)`（下限 38→40px）；`test:menu` 标题断言改为 KN 加载；`test:ui` 版本标签同步。
- 授权清理：删除 `HYZhuZiMuTouRen-Title-Subset.woff2`、`LuckiestGuy-Regular.ttf`、`TitanOne-latin.woff2`、`Rubik-latin.woff2` 及其 `@font-face`；商业汉仪字体不再随包。三套 OFL 文本位于 `public/assets/fonts/OFL-*.txt`。`tools/font-eval/` 候选字体/源文件保留本机研究并加入 `.gitignore`。
- 版本标签：设置页 `v0.12.0 · THREE r186`，纯 UI `v0.12.0 · PERSONA HUD`；`package.json` 0.12.0。
- 构建：`main` JS 1,126.05 kB（gzip 301.47 kB）、`menu` JS 49.51 kB（gzip 14.31 kB）、`menu` CSS 101.91 kB（gzip 20.72 kB）、`ui` JS 5.45 kB（gzip 2.13 kB）、`ui` CSS 8.47 kB（gzip 2.35 kB）；仍有 >500 kB chunk 警告。
- 自动验证：`typecheck`、`build`、`test:hudfit`（430/390/360/320 全 `fits:true`）、`test:menu`、`test:ui`（`UI_TEST_OK`）、`test:pause`、`test:gameplay`、`test:coins`、`test:lanes`、`test:lobby` 退出码 0；430/390/320 标题/大厅/选角/暂停/结算/跑局截图复核无横向滚动。
- 未验收：物理 iPhone DPR 3 字体渲染、字体加载失败回退观感、低端 GPU 描边性能、用户视觉签收；自动测试不等于视觉/商业验收。

### v0.11.0 原笑脸、夸张身体受惊、恢复投掷与回头修复

用户明确要求去除特特新表情，受惊选择“大幅后仰＋耸肩张臂＋明显跳起，短暂停住后转身逃跑”；并重新指定 `G:/氮氮快跑/output/throw-forward-arc-rising-20261028/fast80-web.mp4` 为要恢复的投掷。此选择覆盖较早对投掷候选的否决/未采用状态，但不授权恢复其它失败原型。

- 特特原笑脸 VRM SHA-256 为 `4473d50d39b5614162fd9582d9beacfcf8085f62ae2baabc83e6128ab357ed88`，不含运行中的 O 嘴或 `expressionTracks`。v0.10.4 `20ae1e6a…` 仅留历史，不再采用。
- 通过 Blender MCP 在隔离场景烘焙特特自身骨架受惊，1.8 s / 109 帧 / 60 Hz；后仰约 22°、张臂、跳起约 0.38 m，高点 0.94–1.10 s 短停、落地转身后逃跑。作者工程 `tools/tete-review/feedback-v3/tete-startle-authoring.blend`。头略降约 3 cm、奔跑步频 2.25 倍和既有独立跳跃/落地保留。
- fast80 从研究页接入三人默认菜单时钟；57 帧 / 120 Hz 按 1.5 倍播放，约 0.311 s 一轮，特特按自己的骨架重定向。1.4 s 侧前抛留作历史，不再默认；道具仍按实际手掌锚点和相位释放。离手/凝视叠加的最终误差以本轮投掷专项记录为准。
- 特特换道作用于完整可见 `wrap`，最大约 ±0.13 m、侧倾约 7°，左切右偏/右切左偏，不改 Runner/collider，避免局部脊柱平移拉出腰缝；半回头头 65° + 胸 15°，结束后等 5–8 s 安全跑动，动作打断约 0.18 s 退出。
- 氮氮原回头结束后等 5–8 s 安全跑动，并按步频对齐；200 s 确定性实际 Web 模拟触发 22 次，等待 5.37–8.23 s。补回原 V11 的 289 个脸部边缘顶点色，UV 精确匹配、无几何/UV/权重/动作重做。打断 0.12 s 退出前先剥离上帧回头叠加，跳/换道/下滑首帧头转分别约 1.06°/1.43°/1.29°，不再重复叠加成约 89°。
- 支撑点改为与原笑脸模型匹配的 5,849 点；264 训练、256 独立姿态的最低点误差为 0（离散采样）。原 UI/HUD/金币/路线、玩法冻结数据、开场强模糊/景深/前移窗外机位保持；Unity/Charakuru 源不回写。大头套部分角度遮臂仍属可见限制，不能声称全动作穿插已清除。
- 证据：`G:/氮氮快跑/output/tete-feedback-20261030/`；完整索引、已验证范围与待验收项见 [制作记录](../design/tete-feedback-20261030.md)。`5176/` 是实际 Web 源码入口，录屏来自该渲染，不等于用户视觉最终验收。
- 2026-10-30 最终角色复跑：三选角完整八阶段、窗外实际可见、特特冷启动/并行开始/快速换角/重开/回大厅、单跳/二段跳/空中下滑通过，页面错误为 0。默认投掷 21.2 秒三人各 68 次，回大厅后 2 秒各 6 次，回头时离手误差最大约 `5.59e-8 m`。v0.12.0 批次时的构建退出 0；通用 UI 回归见该版本并行任务记录。真实 Web 开场录像 197 帧、30 fps，不能当作实时性能或视觉最终验收。

### v0.10.4 特特独立表演、跳跃稳定性与开场镜头（历史，O 嘴已否决）

> 本节保留当时的采用与技术检查记录。用户于 2026-10-30 否决 O 嘴，身体受惊和菜单投掷也已由 v0.11.0 覆盖；历史的“最终/通过”不得解读为当前视觉批准。仍沿用的镜头、跳跃稳定性与玩法限制以当前记录为准。

用户已先行讨论并确认本轮范围：特特保持外形，头部整体下移显示身高的 1.5%（跑局约 3 cm）；沙特熊来源奔跑步频提高到 2.25 倍，自身骨架烘焙单跳、二段跳、落地、受惊、选角和待机；独立投掷及原滑行接翻滚保留。情绪参考本机 V1/V2 录像，制作收笑、大 O 惊讶、小 O 怔住、微抬头收胸、受惊小跳和转身逃跑，进入逃跑后 0.8 s 恢复笑脸。最终双表情 VRM 已采用，模型、动作衔接、生命周期与必要回归均通过技术检查，实际表演观感等待用户确认。

- 氮氮仅修跳跃抽搐：`open` 左大臂/前臂共 24 个旋转采样（`public/assets/fidelity/characters/transitions/nannan.json`），以及 runtime 姿态混合输入别名；不更换其表情或动作设计。特特独立混合也修正同一别名问题。
- 开场：总裁厅总览→三人远景→约 0.15 s 快速 Bézier 推至眼平近景→怔住约 0.68 s→约 0.18 s 快速拉远到 4.2 m / FOV 65→固定位置、仅旋转跟头→保留窗外与跟随交接。
- 用户最新覆盖：配角只在主角怔住、拉远/受惊开始后沿远离镜头的方向离开，仅需看见一点离去末尾；取消横向跑姿展示及左右错峰。用户选择较强动态模糊，上限 48 px，快镜头允许脸部暂时拉伸，静止段不留运动拖影。
- 用户补充景深：复用现有 `ScreenprintPipeline` 焦距切片，推近、怔住、拉远及固定/逃跑段跟随眼部距离，焦外配角和背景模糊；三人远景不强制景深，窗外及交接恢复原配置。强 motion 采样保留散焦，未增加后处理 pass。
- 最终模型：VRM SHA-256 `20ae1e6a…`，保留全部原嵌入贴图、非头网格和原 Head 顶点属性；新增随形态展开的口腔与大/小 O 独立表情。支撑点 5,845 点，136 个训练、128 个独立姿态最低点误差为 0（离散采样）；中性画面对照仍有约三个抗锯齿边界像素差异，不写成完全无差异。
- 已技术验证：氮氮两种原跳的单跳/二段跳，特特独立跳跃/落地/空中下滑，重复换角/冷启动/重开/头部不累积，三档实际速度与投掷锚点；`typecheck`、`build`、`test:menu`、`test:pause`、`test:ui` 通过。页面与着色器 error 为 0，菜单日志仍保留既有根变换目标缺失 warning。
- 连续录像发现原窗外机位太远、旧视锥检测无法识别头部被墙挡住；已增加静态建筑真实遮挡切镜。用户选择沿现有玻璃栈道前移窗外机位，仍正对玻璃并保留既有高度/FOV，建筑和人物速度不改；最终采用 route 8 m，三选角均实际拍到主角并进入跟随，空镜约 0.63–0.70 秒；4 m 候选受外墙遮挡未采用。实际数据与完整录像由制作记录归档。
- 代码、作者资产和证据：`src/render/tete-motion.ts`、`tete-performance.ts`、`native-motion.ts`、`src/game/opening.ts`、`src/render/screenprint.ts`、`tools/tete-review/emotion-v2/`、`G:/氮氮快跑/output/tete-emotion-opening-20261029/`。详情见 [制作记录](../design/tete-emotion-opening-20261029.md)。既有 UI/HUD/金币/路线基线继续沿用；Unity 和 Charakuru 主工程不回写。技术检查不构成用户视觉、商业品质或真机验收。

### v0.10.3 特特：沙特熊奔跑和独立投掷（历史基线）

用户指定替换特特奔跑来源，并明确氮氮投掷不适用。默认 `/` 使用新特特 VRM；只调整派生模型上半身权重，原几何、UV、贴图、材质、头身比例及物理定义保持。沙特熊 FightRun 按特特自身骨架烘焙为 0.866667 秒循环；另做 1.4 秒侧前抛，0.55 秒沿真实手掌锚点释放道具。开场奔跑和正式跑局均接入新动作；跳滑/受惊/选角仍使用原状态机的派生适配。

- 代码：`src/render/tete-motion.ts`、`src/main.ts`；正式资源：`public/assets/characters/tete/`；版本同步至设置和纯 UI。
- 接入：首次开始等待特特准备；同角色复用、异步取消、退出释放；保留脚下阴影、MToon 和全局弯曲；fallback 前清除新 run 局部位移，0.12 秒衔接。
- 验证：`typecheck` / `build`；新动作数据和八项源文件哈希；新支撑点 66 训练 / 64 独立姿态；正式页面 4 连投、选角进退、三档跑速、跳滑恢复；`test:menu` / `test:pause` / `test:ui`。详细数值与范围见 [制作记录](../design/tete-bear-run-throw-20261029.md)。
- 画面：`G:/氮氮快跑/output/tete-bear-run-throw-20261029/`。演示为实际 Web 渲染并清除障碍以观察角色，不等于通关、真机性能或商业视觉验收。

### 3.0 v0.10.2 金币组路线、选角站位与哈弗币 HUD（沿用）

> 日期：2026-10-29。范围仅限金币组生成、选角左右邻居与 HUD 金币章；**未修改** `unity-rules.json`、路线几何、速度/计分/碰撞、障碍密度、角色动作或暂停状态机。验证来自无头 Chrome + SwiftShader 与自动脚本，**不等于物理 iPhone、视觉或商业品质验收**。

**1. 金币组不再横跨障碍**

- 症状：一组金币从当前排前约 10m 起、向后延伸 19.6–28m，跨过上一排；上一排的障碍会把整组切成两截，甚至只在半截里出现单枚悬浮币。
- 修复：`spawnRow` 只把组登记为 `pendingCoinGroup`（数量、图案、起始排距离与空车道掩码）；下一排落地后由 `spawnPendingCoinGroup` 在该两排之间的空隙内 stamp。可走车道 = 下一排 `freeMask`（必须为空），并优先取两排皆空的贯通车道；没有贯通车道时退回下一排空车道，起点后移 `max(coinObstacleClearance, speed × coinReactionSeconds)`（22 m/s 约 6.6m）反应净距。
- 整组先走 `canCreateCoin` 预验证，再统一创建；任一枚失败整组放弃，避免逐枚静默丢弃造成的组中洞。折叠排 `rowCollapse` 会清空待 stamp 组；`prepareConnectorCoins` 为下一排预留完整反应净距。
- 跳跃弧（`spawnJumpArc` / `spawnCollapseJumpArc`）仍允许跨过 Low 障碍；High 障碍占 1.5–3.7m，地面金币从下方通过是合法路线，不计违规。
- 新增 `tools/test-coins.mjs` 与 `npm run test:coins`：固定种子 17 / 7331 / 90210，各步进到 3000m，按车道重建连续金币段（间隔 ≤3.6m），忽略跳跃段与 High 无竖向重叠，检查障碍内金币、组中洞与贴障碍的 lead-in。结果：三组 `violationCount=0`、`holeCount=0`、`leadInCount=0`，密度 18.63 / 22.90 / 21.03 枚每 100m，普通组最长 8 枚。

**2. 左右选角按真实站位**

- 角色数据数组顺序为 `nannan(0) / lulu(1) / tete(2)`，大厅屏幕站位却是 `lulu / nannan / tete`；旧逻辑直接用数组索引找左右，方向键/滑动选到的人物与看到的邻居相反。
- 改为以 `NATIVE_MENU.actorVisualOrder` 的屏幕顺序查找左右邻居（lulu → nannan → tete → lulu 循环）；单槽方向队列与飞行中锁输入不变。`test:menu` 中方向键后为特特、滑动后为鲁鲁，与站位一致。

**3. 哈弗币金币章与银色 HUD**

- 金币章换成道具“哈弗币”2D 图：`public/assets/ui/havel-coin.png`，从外部参考图裁圆、提亮、加 `#e8eef3` 内环与 `#0a0e14` 外环，输出 128×128 调色板 PNG（约 12kB），HUD 以 20px、-8° 显示；源图为外部参考资产，公开部署前需确认授权。
- 标签改为横向 `[章] COINS/金币` 芯片，章在文案左侧、整枚落在芯片内；芯片宽约 78px，右侧墨块由 58px 加宽到 78px 完整承托，仍保持居中/右对齐与撕边。
- 新增银色变量 `--silver #cfd8e0`、`--silver-hi #f3f7fa`、`--silver-deep #5f6d7a`：数字填充、半调底印、`3px 4px` 挤出阴影、墨块 `-4px 5px` 硬影与标签边线全部改用银色；分数/距离仍为珊瑚色。
- `tools/check-hud-fit.mjs` 从旧圆章断言改为 `iconInTag`（章在标签内）、`iconBesideCopy`（章在文案左侧且不压字）、`tagOnPlate`（标签在墨块内）；430 档章 24×22（含旋转包围盒）、标签 78×27、墨块 79×60，数字右缘缩进 33px、向左越界 75px（390 64 / 360 58 / 320 58），四档 `fits:true`。

**4. 版本与验证**

- `package.json` / lockfile 0.10.2；`src/ui/menu.ts` 为 `v0.10.2 · THREE r186`；`src/ui-preview/main.ts` 与 `test-ui-only` 为 `v0.10.2 · PERSONA HUD`。
- `check-hud-fit` / `test-menu` 的开场等待改为正确的 `waitForFunction(fn, null, { timeout })` 签名，HUD 可见等待上限 120s：SwiftShader 本轮开场约 1/3 实时速度，固定 20–30s 会误报；仍按状态/动画条件等待，不靠固定 sleep。
- 全量回归与构建体积见 §11 与 `tools/regression-v0102-*.log`；**不能宣称物理 iPhone、真机性能、视觉或商业品质验收通过**。

### 3.0.1 v0.10.1 总裁厅转折修复：车道对齐、完整街区、直通道与金币章（历史）

> 日期：2026-10-29。范围仅限跑局静态落位、走廊外景、走廊变体选择与 HUD 金币章；**未修改** `unity-rules.json`、路线几何/循环、速度/计分/碰撞、生成密度、角色动作或暂停状态机。验证来自无头 Chrome + SwiftShader 与自动脚本，**不等于物理 iPhone、视觉或商业品质验收**。

**1. 总裁厅后金币/障碍对齐**

- 症状：穿过总裁厅 S 弯后，金币与障碍会整排偏离车道线。
- 根因：`placeOnRoute` 用生成时/模块距离的切线做横向偏移，S 弯后实体距离与切线不再对应。
- 修复：在实体自身路线距离取 `route.heading(distance)`，再用 `cross(heading, UP)` 求左向量；高度仍从路线采样。
- 新增 `tools/check-hall-transition.mjs` 与 `npm run test:lanes`：总裁厅前、厅内、厅后连续采样，比较实际世界坐标与按车道重建的期望坐标；横向/纵向/高度误差全部为 0。

**2. 转角街区补全与绘制合并**

- 新增 `src/render/skyline.ts`：每个走廊模块（28.5m）生成完整、确定性的临街街区，含种植平台、临街店招/窗格、退台塔楼、远景剪影与广场铺地；窗格朝向步道与来路。
- 建筑高度限制在追逐镜头的可读带内（玻璃上方约 20m 裁切），让天际线露出天空，避免连续白墙。
- 所有材质 bucket 先写顶点色再 `mergeGeometries`，整块成为单个 `corridor-skyline-surface` mesh；9 个模块从 7 calls/模块降到 1 call/模块。实测带城市 34 calls、关闭城市 25 calls，约 34k 三角形。
- `architecture.ts` 只为开场大厅保留授权外景 kit；`NativeHallMatched` 自带近景走廊，再叠加授权碎片会在玻璃外露出截断楼体，因此跳过。模块退役与 `reset()` 均调用 `disposeSkyline`。
- 视觉证据：`tools/shots/city/after-4.png`、`after-18.png`、`entry-30.png`、`tools/shots/corner/right-wide.jpg`；可读为完整楼体、窗格与绿化，无悬浮板。

**3. 总裁厅通道取直**

- `corridorArrangement` 删除 taper 参数，只返回 `NativeWideStraight` 或 `NativeCompleteAlcove`；`NativeWidenEntry` / `NativeNarrowExit` 会在 4.3–9.07m 间变形并与大厅口错位，不再可能被选中。
- 交汇处两侧实测半宽约 4.3m（`tools/shots/junction/section.json`），地板连续、侧墙直通；截图 `tools/shots/junction/entry-inside.png`、`entry-mouth.png`。

**4. 金币章不再溢出**

- `src/style.css` 把右列金币圆章定位改为 `right:6px`、金币数字改为 `right:32px`，圆章完全落在右侧墨块内，数字从圆章左侧起排。
- `tools/check-hud-fit.mjs` 新增 `.hud-side .coin-icon` 测量与 `iconInsideBody` / `iconClearValue` / `iconAboveTag` 断言；430 档圆章 20×20（392,89→413,109），完全在 59×59 墨块内，并与数字、COINS 标签分离。四档全部通过。

**5. 版本与验证**

- `package.json` / lockfile 0.10.1；`src/ui/menu.ts` 为 `v0.10.1 · THREE r186`；`src/ui-preview/main.ts` 与 `test-ui-only` 为 `v0.10.1 · PERSONA HUD`；新增 `npm run test:lanes`。
- 全量回归结果与构建体积见 §11 与 `tools/regression-v0101.log`。以上均为无头浏览器与截图审查，**不能宣称物理 iPhone、真机性能、视觉或商业品质验收通过**。

### 3.0.0 v0.10.0 跑局暂停、3 拍恢复与镜像金币 HUD（历史）

> 日期：2026-10-29。范围是跑局控制状态机、HUD 结构与暂停海报；**未修改** `unity-rules.json`、路线循环、速度/计分/碰撞、生成规则、角色动作、选角镜头或大厅演出。验证来自无头 Chrome + SwiftShader 与自动脚本，**不等于物理 iPhone、后台恢复或商业品质验收**。

**1. 暂停状态机：冻结世界，而不只是停住角色**

- `src/game/game-app.ts` 新增 `runPause: 'running' | 'paused' | 'countdown'`、`pauseAutomatic`、`resumeCountdown`，与 `menuMode` 正交：暂停不切换 `menuMode`，结算仍由 `isGameOver` 驱动。
- `pauseRun(automatic)` 在同一帧内停止 `runner`、`session`、`spawner`、`architecture`、`lobby`、`runCamera` 等所有推进，只保留渲染与 HUD；`pauseAutomatic` 记录是否由后台触发。
- `input.setEnabled(false)` 除了拦截新指针/键盘，还会清空已排队手势与进行中的滑动；恢复后不会补执行暂停期间的手势。
- 后台停靠：`window.blur` 与 `visibilitychange`（`document.hidden`）调用 `pauseRun(true)`；暂停中再次切后台不会重复弹层。
- P / Escape：暂停态下继续（进入倒计时），运行/倒计时态下重新暂停；`event.repeat` 被忽略。按钮 `#pause-button`（52px，≤360 48px）与快捷键走同一入口。
- 重开、返回大厅、结算、`dispose()` 统一调用 `clearPause()` / `hidePause()`，并移除全局监听；不会把暂停态带进下一局。

**2. 海报与 3 拍倒计时**

- `src/ui/hud.ts` 新增 `#pause-overlay`：`role="dialog"`、`aria-modal="true"`、`aria-labelledby="pause-title"`；纸面海报含胶带、`HOLD!` 印章、`RUN HELD · 跑局暂停`、标题「先喘口气」与说明行。手动暂停文案「路线、追逐与计时均已冻结」，自动暂停文案「切到后台，已为你自动暂停」。
- 三个操作保留语义图标：`#pause-resume`「继续逃跑」（play + 箭头）、`#pause-restart`「重新开始」、`#pause-lobby`「返回大厅」；打开后聚焦继续，Tab 在按钮内循环，关闭归还焦点到暂停键，暂停键 `aria-expanded` 同步。
- 继续后进入 `countdown`：同一遮罩隐藏卡片，显示 `GET READY · 准备继续` + `3 → 2 → 1`；**世界仍然冻结**，归零才 `finishResume()`。
- 倒计时每个数字都重新触发 `.beat` 弹跳：`updateResumeCountdown()` 在数值变化时移除/强制回流/加回 class，CSS 动画从 `strong` 移到 `strong.beat`。修复前只有第一拍有动画，2/1 是静态换字（截图曾拍到透明度 0 的首帧）。
- `role="status" aria-live="polite"` 输出倒计时；减弱动态下弹跳关闭；`≤360px` 卡片、倒计时与操作区压缩。

**3. HUD：左栈 + 右列镜像**

- `#hud` 从单列三行改为两列：左上 `.hud-stack` 保留分数/距离；右上 `.hud-side` 放暂停键与金币板。金币不再位于左上栈第三行。
- 金币板镜像构图：固定宽 144px（≤360 136px），数字右对齐、`transform-origin: right top`，位数增加只向左越界；430 档左越界 68px、390 57px、360/320 51px，右缘仍留 6px 在板上。标签仍在圆章下方。
- 暂停键与金币板间隔 10px；430 档 `side` 145×136（273,14→418,150），左栈 162×159（12,13→174,172），两列间 99px，分数右越界 144px 后仍留 43px；320 档两列间距 20px。
- 三层数字、半调底印、伪镂空、挤出阴影、`hud-slam` 与字体链不变；只有金币字号在窄屏仍按 `clamp` 下界 40px。
- `tools/check-hud-fit.mjs` 重写为双列模型：新增 `sideOrder`（暂停底边 + 4 ≤ 金币板顶边）、`pauseTap`（≥44×44）、`breakoutLeftOk`（金币左越界 45–120px）；`rowClear` 改为距离不压分数标签、金币板不压暂停键、金币标签不压数字；`fits` 新增 `side.left ≥ 50vw`、`side.right ≤ innerWidth - 10`、金币板底 < 47% 高度。四档全部通过。

**4. 纯 UI 与共享组件**

- `src/ui-preview/main.ts` 版本改为 `v0.10.0 · PERSONA HUD`，并补齐 `paused/countdown` 状态：点击暂停键（暂停键只在跑局出现）、P/Escape、`visibilitychange` 都会冻结模拟距离；继续后 3s 倒计时再恢复；`__dandanUi.getState().pause` 暴露 `{ state, countdown }`。
- `tools/test-ui-only.mjs` 版本断言更新，并在跑局 HUD 截图后新增暂停/冻结/继续倒计时/恢复/遮罩关闭断言；纯 UI 仍不加载 Three.js/GLB。
- `src/ui/menu.ts` 设置版本标签改为 `v0.10.0 · THREE r186`；`package.json` / lockfile 为 0.10.0。

**5. 验证与证据**

- 全量回归通过（退出码 0，`tools/regression-v0100.log`）：`typecheck`、`test:hudfit`（四档）、`test:pause`（`PAUSE_TEST_OK {"heldDistance":46.1,"resumedDistance":50.4,"afterRestart":4.3,"errors":0}`）、`test:menu`、`test:gameplay`（`best 268`）、`test:lobby`、`test:ui`（`UI_TEST_OK`，版本 `v0.10.0 · PERSONA HUD`）、`build`（`main` 938.91 kB / gzip 252.30 kB）。
- `test:pause` 覆盖：手动暂停 700ms 距离不变、暂停时滑动手势被忽略、继续后倒计时期间仍冻结、`.beat` 存在、恢复后距离增长且横向位置不变、`blur` 自动暂停标记 `automatic=true`、P 键切换、暂停中重开清距离、返回大厅隐藏海报、0 pageerror/console error。
- 截图：`tools/shots/v0100-pause/pause-430.png`、`pause-320.png`、`countdown-430.png`（修复后 320ms 拍摄，第 3 拍可见）。视觉检查：海报纸感、印章、操作层级清楚；320 档无横向溢出。
- 构建：`main` 938.91 kB（gzip 252.30）、`menu` JS 48.04 kB（gzip 13.60）、`menu` CSS 102.81 kB（gzip 20.89）、`ui` JS 5.45 kB（gzip 2.12）、`ui` CSS 8.48 kB（gzip 2.38）；仍有 >500 kB chunk 警告。**不能据此宣称真机暂停时序、iOS 后台切换、音频暂停或商业品质通过**；音频仍未接入，暂停不会操作 AudioContext。

### 3.0.1 v0.9.3 选角收缩背板与大厅/结算涂鸦图标（历史）

> 日期：2026-10-28。范围仅限选角背板、特写构图和共享 DOM UI 表现；**未修改**玩法、路线、计分、原生动画、选角镜头时长/贝塞尔规则、输入锁或单槽队列。验证来自无头 Chrome + SwiftShader、双入口截图与自动脚本，不等于真机或商业品质验收。

**1. 选角：背板收小、不规则延伸、镜头略远**

- `src/render/select-backdrop.ts` 保留六层结构、角色主色 + 180° 互补色、42s/84s 常转与 0.2s 换人剥离。主射线 Plane 从 2.72 收到 2.28m，orbit 收到 1.98m，泼溅/burst/shards 同步收紧并拉近中心。
- 20 条射线不再共用圆形外缘：`mulberry32` 为每条生成确定性的 shoulder、tip 与 reach，形成长短不一的折线尖端；不使用每帧随机，避免旋转时轮廓漂移。
- 新增 `FLIGHT_FRAME_REFERENCE = 2.72`，group 缩放仍按旧满幅参考计算；否则缩小 Plane 会反向放大 group，抵消用户要求的视觉收缩。
- `src/config/menu.ts` 三名角色特写距离改为 **3.90 / 4.02 / 3.86m**，约拉远 7%；FOV 36°、1.12/0.92/0.78s、`revealStart 0.56`、aim/roll 与原生姿态释放均不变。

**2. 大厅 CTA：局部撕纸承托，而非规整按钮框**

- `src/ui/menu.ts` 保留 `#open-select`、`#lobby-run` 及原点击回调；新增内联 SVG  roster/run 图标、独立 kicker/label 与箭头层，图标均 `aria-hidden`，中文仍承担可访问名称。
- `src/ui/menu.css` 末尾追加 v0.9.3 覆盖：不规则 `clip-path` 墨形/套色纸形、52px 角色头像与奔跑图标气泡、破框标题、±1–2° 错位；小屏图标与按钮紧凑化，保留焦点、按压和减少动态规则。

**3. 结算：图标清单、涂鸦与撕裂操作区**

- `src/ui/hud.ts` 新增 score/distance/coins/best/retry/lobby 六个内联 SVG；总分星标、三条记录图标、重试与大厅图标和文案一一对应。分数、距离、金币、最佳分仍只读取 `GameSession`，按钮行为不变。
- `src/style.css` 追加星形冲击底纹、标题珊瑚涂鸦、错位撕纸清单、图标破框、撕裂重试按钮与 44px 以上大厅气泡；未把 HUD 已删除的泼溅/斜杠/角括号恢复。
- `showGameOver()` 按格式化总分长度写 `data-size=short|long|xl`：长分数字号降档并禁止换行。压力值 `9,999,999 / 999,999m / 99,999 / 9,999,999` 在 430 与 320 均无横向溢出，总分保持单行，「分」留在墨带内。

**4. 验证与证据**

- `typecheck`、`build`、`test:menu`、`test:gameplay`、`test:lobby`、`test:ui`、`test:hudfit` 全部通过；真实入口在 430/390/360/320 的大厅→跑局→结算均使用真实 session 数据，结算无内部滚动，重试/返回高度分别约 57–67px / 46px。
- 截图：`v093-select-{nannan,lulu,tete}-430/320.png`、`v093-lobby-430/390/360/320.png`、`v093-gameover-430/390/360/320.png`、`v093-gameover-long-430/320.png`，以及 `v093-real-lobby-*`、`v093-real-gameover-*` 四档实拍。
- **未验收：** 物理 iPhone 的安全区、真实 DPR、半调/撕边抗锯齿、旋转背板帧率与发热；字体/三角洲参考资产的发布授权仍按既有红线处理。

### 3.0.2 v0.9.2 小背板 · 大数字：回退 v0.9.0 构图并重做比例（历史）

> 日期：2026-10-28。范围仅限跑局 HUD 的 DOM 结构与 CSS、对应测试与版本号；**未修改**路线循环、曲面、障碍/金币生成、玩家手感、选角镜头曲线、原生片段与输入行为。结论来自无头 Chrome + SwiftShader 的 430/390/360/320 截图与自动测试，**不等于视觉或真机验收**。

**1. 用户的明确要求与回退判断**

- 用户反馈（原话）：“HUD还是不对，说了很多次调小文字后的装饰背板，凸出文字，凸出文字，凸出文字！请回滚到我给你《女武神异闻录5》参考图之后改动的第一版，然后调小背板，调大数字。”
- 判断“参考图之后改动的第一版”= **v0.9.0** 的破框构图（数字压过饰板 → 冲出右上），而非 v0.9.1 的收紧版；v0.9.1 把数字缩到 21–25px 越界，正是用户持续不满的原因。
- v0.9.2 在 v0.9.0 构图上做两件事：**背板改成与视口无关的窄标签**，**数字恢复并超过 v0.9.0 的字号且改为左对齐**，位数增长只向右越界，不再把背板拉宽。

**2. 背板：固定 58 / 78px 的窄标签**

- `.hud-stack` 宽 `clamp(136px, 37vw, 164px)`、`top: calc(16px + var(--safe-top))`、`left: max(12px, env(safe-area-inset-left))`、`gap: 8px`、`rotate(-1.2deg)`；430 档整栈 164 × 243，底缘 256px（远低于旧版 300px+，给跑局留出视野）。
- 三个 `.hud-plate` 高度：分数 86px、距离 62px、金币 70px（+6px 行距）；`--hud-rot` 分别为 -0.6 / 0.8 / -1deg。
- `.hud-plate-body` 不再用百分比或右向外扩，改为绝对固定宽：分数 78px、距离 78px、金币 58px，全部 `right: auto` 左对齐（`left: -7/-5/-3px`）；`clip-path` 撕边改成 8–11px 的固定像素锯齿，窄标签上也能读出撕纸感。
- 背板包围盒（含旋转）实测：430 档 81 / 78 / 62px；宽度上限 ≤84px，由 `tabsTiny` 断言锁死，**任何屏宽都不再放大**。
- 标签芯片保留 `skewX(-7deg)` 与珊瑚左条：分数 `bottom: 5px`，金币移到**图标正下方**（`left: 1px; bottom: 4px`），不再向右退让，避免压住徽章。

**3. 数字：左对齐、超大、只向右越界**

- 三个数字全部 `right: auto` + 左锚（分数 6px、距离 4px、金币 32px，金币为图标留位），`transform-origin: left top`；位数增加时向右长，背板宽度恒定。
- 字号（比 v0.9.0 全面上调）：分数 `clamp(56px, 15vw, 66px)`、距离 `clamp(38px, 10.4vw, 45px)`、金币 `clamp(40px, 10.8vw, 47px)`；实测 430 档 64.5 / 44.72 / 46.44px，390 档 58.5 / 40.56 / 42.12px，360/320 档 56 / 38 / 40px（触底）。
- 数字向右越出背板实测：430 档 **144 / 91 / 96px**；390 档 124 / 76 / 84px；360/320 档 116 / 67 / 79px。数字左缘始终压在标签上（`onTab`），不会“浮空”。
- 三层印刷完整保留：本体 `Titan One` 粗斜体 + 墨描边 + 多段硬挤出、`::before` 半调底印、`::after` 伪镂空幽灵；背板仍带半调网点、撕边、`drop-shadow(4px 5px 0 珊瑚/黄)` 硬影与 10px 软影。
- 行距/碰撞：金币板 `margin-top: 6px`、金币数字 `top: -6px`，距离数字 `top: -6px`；新增 `rowClear` 断言要求每行数字顶边不得越过上一行标签底边。

**4. 有意移除的装饰**

- 删除 `.hud-plate-splat`（珊瑚泼溅 SVG）与 `.hud-score-slashes`（斜杠）的标记和 CSS，以及距离/金币 `::after` 的 L 形角括号：这些元素原本挂在 v0.9.0 的宽饰板上，窄标签没有落点，保留会变成贴边漂浮碎片（实测左上演算中出现被屏幕角裁切的红色色块）。
- 这是刻意取舍，不是遗漏：印刷感由半调、撕边、三层数字、硬影和标签芯片承担；v0.9.0 记录中的泼溅/括号描述自本版起作废。

**5. 断点与测试**

- `≤360px` 不再覆盖任何 HUD 字号与按钮尺寸，只保留标签 8px 与结算字号压缩；整个 `≤340px` HUD 覆盖块删除——固定背板 + 左锚数字在 320 上由字号 `clamp` 下界自动兜底。
- `tools/check-hud-fit.mjs` 新增/改写断言：
  - `tabsTiny`：三个背板包围盒宽度 ≤ 84px；
  - `typeLarge`：分数 ≥ 56px、距离 ≥ 38px、金币 ≥ 40px；
  - `onTab`：三个数字的左缘必须仍压在背板右缘之内；
  - `rowClear`：距离数字顶边 ≥ 分数标签底边 − 2px，金币同理；
  - `breakoutRightOk`：越界窗口改为分数 90–170px、距离 55–120px、金币 55–120px，既不许缩回去、也不许飘出视口；
  - `valuesInsideViewport / tagClear / order / fits` 保留。
- 四档全部通过；`test:menu`、`test:gameplay`、`test:lobby`、`test:ui`（`UI_TEST_OK`，版本 `v0.9.2 · PERSONA HUD`）、`build`、`typecheck` 通过。
- 构建体积：`main-C3z_SEDI.js` 936.55 kB（gzip 251.71）、`menu-C3LmXTPk.js` 40.62 kB（gzip 11.86）、`menu-Ch34YbiX.css` 83.77 kB（gzip 16.94）、`ui-BnCnfWEs.js` 4.78 kB、`ui-B3FxWSL9.css` 8.48 kB。

**6. 证据与未验收项**

- 截图：`tools/shots/v092-hud-430/390/360/320.png`、同宽 `-long.png`（12,345 / 9,999m / 999 的位数压力）、`v092-hud-430-crop.png` 与 `v092-hud-320-crop.png`（顶部 300 CSS px、2× 放大）。
- 版本标签同步：`package.json` 0.9.2、设置页 `v0.9.2 · THREE r186`、`/ui.html` 的 `v0.9.2 · PERSONA HUD`。
- **未验收：** 物理 iPhone；DPR 3 实机上 56px 数字与 78px 背板的观感是否“凸出得刚好”；`Titan One` 缺失时回退到 `Arial Black`/系统粗体的宽度与越界量变化；超大数字与场景高光重叠时的可读性；无头测试通过不等于视觉/商业品质验收。
- **历史说明：** 本版 `src/game/input.ts` 的 `enabled`/`setEnabled()` 与四处输入守卫只是暂停功能的预留地基，默认开启且未被调用；暂停/后台恢复在 **v0.10.0** 才正式接入（见 §3.0），当时不构成已实现功能。

### 3.0.3 v0.9.1 收紧 HUD 背板与主标题单层叠印（历史）

> 日期：2026-10-28。范围仅限 DOM UI 的视觉层与对应 CSS/测试；**未修改**路线循环、曲面、障碍/金币生成、玩家手感、选角镜头曲线、原生片段与输入行为。结论来自无头 Chrome + SwiftShader 的 430/390/360/320 截图与自动测试，**不等于视觉或真机验收**。

**1. HUD：背板缩小，数字压回板上**

- 用户反馈：“HUD 做的不对，和背板离得太远了，所有背板都调小，突出文字的画面感。”
- `.hud-stack` 宽度从 `clamp(158px, 46vw, 206px)` 收到 `clamp(140px, 38vw, 166px)`；分数板 88→80px，距离/金币 52→58px（为两行标签与数字留出碰撞余量，但整体包围盒更窄）。
- `.hud-plate-body` 右侧留白从 44/52/60px 收到 18/16/22px，`clip-path` 撕边仍落在数字中段；`drop-shadow` 从 5px 6px 收到 4px 5px，软影 14px→14px/30%。
- 数字位置：分数 `top:0; right:-8px`（原 -6/-12），距离 `top:-4px; right:-6px`，金币 `top:-5px; right:-2px`；五位数时数字仍覆盖背板大部分，只越界 21–25px。
- 字号：分数 `clamp(42px, 12vw, 52px)`（原 44/13vw/56），距离 `clamp(29px, 8.4vw, 36px)`（原 27/7.8vw/34），金币 `clamp(30px, 8.6vw, 36px)`（原 32/9vw/38）；保持 `Titan One` 粗斜体 + 墨描边 + 半调底印 + 伪镂空幽灵三层不变。
- 装饰同步缩小：珊瑚泼溅 86×64→76×56、斜杠 38×16、角括号 30×16→26×13、标签 9/8→8/7px、金币圆章 22→20px；金币标签右移 36px 的让位逻辑保留。
- 断点：`≤360px` 只把 gap 收到 8px，删除旧版 `width: clamp(150px, 47vw, 176px)` 的“反向外扩”；分数 42、距离 28、金币 31，标签 8/8；`≤340px` 分数 40、距离 26、金币 29。
- `tools/check-hud-fit.mjs` 把越界断言改成**有上下限**：`12px ≤ value.right − body.right ≤ 34px`、`body.top − value.top ≥ 6px`；越界过大同样失败，防止数字再次“分家”。

**2. 主标题：一个偏移套色板，其余全部描边**

- 用户反馈：“现在主标题文字后面复制叠加的图层太多了，最多就一个偏移位置的叠层凸出伪3D感，其余请作为描边。”
- `.wordmark-cn > span` 的 5 段 `text-shadow`（墨 + 青柠 + 墨 + 钴蓝 + 软影）删到 2 段：`0.105em 0.16em` 墨色边 + `0.13em 0.195em` 单层青柠/角色色套色板；板本身没有第二层填充，只有 0.025em 的墨边。
- 大厅 `.lobby-top .title-cn span` 同步：`0.073em 0.112em` 墨边 + `0.095em 0.15em` 单层角色色套色板；不再保留第二色板与额外描边幽灵。
- 字面仍由 `::before` 米白纸面与 `::after` 双频半调/角色色油墨组成，`-webkit-text-stroke: var(--wm-stroke)`（9–13px）+ `paint-order: stroke fill` 继续承担轮廓；`filter: drop-shadow(0 20px 20px …)` 只做环境软影，不是第二层字。
- `DANDAN RUN` 标签与标题的间距从 `clamp(30px, 8vw, 40px)` 收到 `clamp(22px, 6vw, 30px)`，贴合新的单层板下缘；`≤320px` 不压字形。
- 未改动：字体（汉仪铸字木头人 W / Smiley Sans 回退）、四字逐字弹入、标题随所选角色换色、10s 冻结海报与点击开始。

**3. 测试与证据**

- `npm run typecheck`、`npm run build`、`npm run test:menu`、`npm run test:gameplay`、`npm run test:lobby`、`npm run test:ui`（`UI_TEST_OK`，版本 `v0.9.1 · PERSONA HUD`）、`npm run test:hudfit` 全部通过。
- HUD 四档实测越界：430 分数 25 / 距离 21 / 金币 22px；390 24/22/22；360 24/22/22；320 24/22/22；数字最高点距顶 13px，仍高于背衬 9–10px。
- 截图：`v091-title-430/360/320.png`、`v091-lobby-430/320.png`、`v091-hud-430/360/320.png`、`v091-letter.png`（单字 4× 放大）、`v091-settings-430.png`。
- **未验收：** 物理 iPhone；`Titan One` 缺失时回退字体导致的宽度变化；新的 42px 分数在 320 上的触控/阅读距离；单层套色板在真实屏幕上的立体感是否足够；无头测试通过不等于视觉/商业品质验收。

### 3.0.4 v0.9.0 破框印刷 UI：HUD 数字越界、撕裂海报结算与全界面美术对齐（历史）

> 日期：2026-10-28。范围仅限 DOM UI 的视觉层与对应 CSS/测试；**未修改**路线循环、曲面、障碍/金币生成、玩家手感、选角镜头曲线、原生片段与输入行为。所有结论来自无头 Chrome + SwiftShader 的 430/390/360/320 截图与自动测试，**不等于视觉或真机验收**。

**1. 跑局 HUD：从“板栈”到“数字冲出饰板”**

- 用户反馈：方向对，但设计感不足；要求文字/数字超出限制框、位于右上，框只作半包围饰板，并加入 3D 纵深、半调、泼溅、描边、包裹、伪镂空、淡阴影。
- `src/ui/hud.ts` markup 重写为「`.hud-plate` + 绝对定位 `.hud-plate-body` 背衬 + 绝对定位数字 + `.hud-tag` 标签芯片」：
  - 分数板高 88px，背衬 `inset: 16px 44px 0 -5px`；数字 `top:-6px; right:-12px`；
  - 距离/金币板高 52px，背衬 `inset: 7px 52px/60px 1px -4px/-2px`；数字 `top:-6px; right:-6px/-4px`；
  - 背衬右侧提前结束，`clip-path` 做 5 段锯齿撕边；`filter: drop-shadow(5px 6px 0 珊瑚/黄)` 跟着撕边投影，另有 14px 淡软影。
- 每个数字三层：
  1. 本体 `Titan One / Arial Black` 粗斜体、`-webkit-text-stroke` 墨边、`paint-order: stroke fill`、多段硬挤出（分数 2/5/7px + 软影，距离/金币 2/4px + 软影）；
  2. `::before` 用 `data-text` + `background-clip:text` 画半调网点底印，偏移 6–9px / 7–11px；
  3. `::after` 只画描边的伪镂空幽灵（珊瑚、透明填充），向左上偏移 5–6px。
- 分数右上 86 × 64 珊瑚泼溅 SVG，左上珊瑚斜杠；距离/金币右上只有 L 形开放角括号；标签芯片 `skewX(-7deg)` 贴左下（金币改右侧黄条并右移 36px）。
- `setValue()` 统一同步 `textContent` 与 `dataset.text`，否则 `::before/::after` 会停留在旧值。
- `.hud-stack` 改为 `top: 18px + safe`、宽 `clamp(158px, 46vw, 206px)`、`rotate(-1.2deg)`；430 档整栈约 200 × 214，数字最高点距顶 5–7px；四档数字向右越界 53–63px，但仍在视口 guard 内。
- `tools/check-hud-fit.mjs` 新增 `breakout` 断言：`value.right − body.right ≥ 20`、`body.top − value.top ≥ 6`，同时保留 `valuesInsideViewport / tagClear / order / fits`。四档通过。

**2. 结算：撕裂海报拼贴**

- `showGameOver()` markup 增加 `.gameover-backdrop`（巨型 RUN/ENDED）、两条胶带、CRASH 圆章、kicker 横杠、`TOTAL / 本局得分` 分区、墨色半幅带、`NO. 001` 编号、清单 `em` 序号与黄色条纹 CTA。
- CSS：卡片不规则撕角圆角 + 顶部墨/珊瑚锯齿条 + 点阵纸面 + 墨/珊瑚双层硬影；分数 68px 黄色斜体，幽灵层描边压左上；「分」紧跟数字（`margin: 0 0 4px 2px`），修复 v0.9 初版被 `margin-left:auto` 推到卡片右缘的问题；`NO.001` 定位到墨带上（`right:58px`），避免在米白纸上不可见。
- 清单从虚线行改为独立描边纸条（珊瑚左轨 + 编号 + 中文/拉丁小标 + 右对齐数值），BEST 行整条黄底；`≤360px` 与 `≤640px` 高度断点压缩内边距/字号/印章，320 × 568 实测无滚动。

**3. 其他界面对齐**

- 大厅：`.menu-btn .btn-label` 改为 flex，右侧加 27px 墨色箭头圆章（次按钮米白、主按钮青柠）；`#lobby-run` 标签加大；`#open-select` 叠巨型镂空 `03` 水印与更重的珊瑚硬影。
- 选角：计数器变成 76 × 36 深墨芯片，`01` 数字 `top:-5px; right:-7px`、34px 青柠斜体并冲出芯片，`/03` 留左下；拉丁名每字母加 `z-index:-1` 的橙色半调底印（修复底印盖住白字的问题）；`.file-role` 用 `width:max-content` 与负右距越过卡片；`.stat-value` 24px 右移 14px 越出竖栏。
- 短屏：`max-height: 620px` 时属性栏收窄/抬高、隐藏图标与名称、拉丁名下移缩小、`.select-dots` 隐藏，解决 320 × 568 碰撞。
- 设置：撕角圆角、珊瑚硬影、黄色胶带、标题双层错位、分段控件斜切；版本 `v0.9.0 · THREE r186`。

**4. 测试与证据**

- `npm run typecheck`、`npm run build`、`npm run test:menu`、`npm run test:gameplay`、`npm run test:lobby`、`npm run test:ui`（`UI_TEST_OK`，版本 `v0.9.0 · PERSONA HUD`）、`npm run test:hudfit` 全部通过。
- `test:menu` 仍覆盖：标题 → 大厅 → 选角 → 脱离混合 → 设置 → 开场 → 跑局 → 结算 → 返回大厅 → 连点队列 → 设置持久化；结算 opacity 1、cardOpacity 1。
- 截图：`tools/shots/v090-hud-430/320.png`、`v090-gameover-430/320.png`、`v090-lobby-430/320.png`、`v090-select-430/320.png`、`v090-settings-430.png`。
- **未验收：** 物理 iPhone；半调底印、破框数字与 8–9px 英文标签在真实 DPR/亮度下的可读性；`Titan One` 缺失时回退字体导致越界量变化；软影/`drop-shadow` 在低端 GPU 的抗锯齿与性能。无头测试通过不等于视觉/商业品质验收。

### 3.0.5 v0.8.0 P5 式纵向 HUD 与选角“脱离选中”混合（历史）

> 日期：2026-10-28。范围仅限跑局 HUD、选角动作过渡与对应测试；**未修改**路线循环、曲面、障碍/金币生成、玩家手感、选角镜头曲线与原生片段。所有结论来自无头 Chrome + SwiftShader 的 430/390/360/320 截图、`test:menu` 的 `debugPause()+debugStep()` 确定性采样、`test:hudfit` 四档包围盒，**不等于视觉或真机验收**。

**1. 跑局 HUD：左上纵向 P5 印刷板栈**

- `src/ui/hud.ts` 的 markup 从「左上距离 / 右上分数+金币 / 右下角色 / 底部提示」改为 `.hud-stack` 三块 `.hud-plate`，顺序固定：**本局分数 → 奔跑米数 → 金币**。每块有 `role="group"` 与中文 `aria-label`，分数含 `SCORE / 本局分数`、右上三道斜杠；距离为 `DISTANCE / 奔跑米数` + `1,234m`；金币为圆环图标 + `87` + `COINS / 金币`。
- `reset()` 写 `0m`，`update()` 写 `${format(distance)}m`（无空格），分数仍 `toLocaleString('en-US')`；所有数字 `tabular-nums`。
- CSS 用 P5 语法重写：`.hud-plate` `skewX(-7deg)`、内层 `.hud-plate-body` 反向 `skewX(7deg)` 把文字拉正；整栈 `rotate(-1.6deg)`；`6px 7px 0` 实色「第二色版」（分数珊瑚、距离墨、金币黄）；板内 `7px` 半调网点 + 156° 高光；`hud-slam 0.58s` 从左侧 34px 甩入，延迟 0 / 0.09 / 0.17s。
- 分数 `clamp(32px, 9.6vw, 44px)`，Arial Black 粗斜体，`2px 2px` 墨影 + `5px 5px` 珊瑚影；距离 `clamp(18px, 5.2vw, 23px)` 纸票；金币 `clamp(20px, 5.8vw, 26px)` 墨板黄版。
- 底部提示改为米白纸票 + 8px 珊瑚左条；右下角色名改为墨底 + 珊瑚偏移块。两者都不接收指针事件。
- 断点：`≤360px` 分数 31px、距离 18px、金币 20px、图标 17px；`≤340px` 距离 16px、标签 7px/字距 .06em、分数 30px，距离右内边距 12px 防 `9,999m` 贴边。

**2. 选角“脱离选中”：0.56s 交叉淡出**

- 用户反馈切换人物/返回大厅时，旧角色立刻切回未选中待机，割裂。`RunnerVisual` 新增 `selectedReleaseTime / selectedReleaseTotal`、`isReleasingSelected`、`selectedReleaseProgress`、`selectedAttitude`。
- `releaseSelectedPose(0.56)`：保留暂停在 `holdFraction` 的选中 clip，把 `Nannan_ThrowLoop` 以同时长淡入，姿态 roll/shift 用 smoothstep 衰减，舌头同步缩回，描边从 0.016 回到 0.018；release 结束后才 `stop()` 选中 action 并清空。**不是**先切待机再补动画。
- `poseThrowLoop()` 在 releasing 期间保留 `selectedAction`，每帧 `advanceSelectedRelease(dt)`；`beginSelectedPose()` 清空旧 release，并在新 clip 淡入 0.28s 后停掉上一条选中 clip，避免两层叠加。
- `LobbyStage.setSelected(index, smooth)`：切人与返回大厅传 `smooth=true`；脱离期间 root 转向速率 8.5 → 4.6，投掷道具立即隐藏，身后不出现“拿着喷漆罐回大厅”。模式切换仍硬切，减弱动态也硬切。
- `GameApp.applyCharacter()` / `exitSelect()` 改为 `lobby.setSelected(..., true)`；`debugState().lobby.actors[].release` 输出 `{ releasing, progress, roll, shift }`。

**3. 测试与证据**

- `npm run typecheck`、`npm run build`、`npm run test:menu`、`npm run test:gameplay`、`npm run test:lobby`、`npm run test:ui`（`UI_TEST_OK`，版本 `v0.8.0 · PERSONA HUD`）、`npm run test:hudfit` 全部通过。
- `test:menu` 新增确定性脱离断言：切人前 `debugPause()`，`debugStep(0.18)` 得到 `progress 0.321 / roll 0.0468`，再 `debugStep(0.6)` 后 `releasing=false / roll=0`，随后 `debugResume()` 等 `.frozen`。
- `check-hud-fit.mjs` 按新结构重写：等待 `getAnimations().playState !== 'running'` 再测量（软件 WebGL 首帧会延迟约 0.6s）；四档 `fits:true`，430 包围盒 stack 181×172、score 183×75、distance 178×42、coin 175×50。
- 截图：`tools/shots/v080-hud-430/390/360/320.png`、`v080-select-release-018/040/landed.png`、`v080-select-return-024/056/lobby.png`。
- **未验收：** 物理 iPhone；斜切板与 9px 英文标签的真机可读性、硬阴影抗锯齿、半调摩尔纹、HUD 入场在低端机的掉帧均未测；无头测试通过不等于视觉/商业品质验收。

### 3.0.6 v0.7.2 汉仪木头人标题、三层叠底与动态标题（历史）

> 日期：2026-10-28。范围仅限标题页/大厅标题的字体与视觉层；**未修改**玩法、镜头、选角与 HUD。结论来自无头截图与 `test:menu`。

**1. 标题字体：汉仪铸字木头人 W**

- 用户要求改用本机已安装的「汉仪铸字木头人简」，并加深黑色描边、增加图层叠底 3D 感、加深半调丝网印刷。
- 用 fontTools 从本机字体子集出 `public/assets/fonts/HYZhuZiMuTouRen-Title-Subset.woff2`，只含「氮 / 快 / 跑 / 鲁 / 特」五个字形，约 1.3 KB；`index.html` preload 改为该文件；`--font-title` 首选 `"HY ZhuZi MuTouRen"`，Smiley Sans 保留为第一回退。
- `font-synthesis: none`；倾斜来自字形本身，不用 CSS 横向缩放。
- **许可：** 汉仪铸字木头人 W 为商业字体（copyright Beijing HANYI KEYIN，fsType=8 允许可编辑嵌入），但网页再分发仍需授权；发布前必须确认，否则换回 Smiley Sans。字体文件不得单独分发。

**2. 三层标题合成**

- `span` 本体：`-webkit-text-stroke` ≥ 8px 墨色、多层硬阴影；`::before` 米白纸面层；`::after` 网点/角色色油墨层并用 `mask-image` 裁切。三层以 1–3px 偏移模拟套印错位。
- 角色色通过 `--char-body / --char-accent` 注入，选人后标题、喷溅、纸面网点一起换色；涂鸦略微下移，让字形在视觉上上下居中。
- 大厅标题随所选角色改写：氮氮/鲁鲁/特特 →「氮氮快跑 / 鲁鲁快跑 / 特特快跑」；拉丁标签与 aria-label 同步（`DANDAN RUN / LULU RUN / TETE RUN`）。
- 测试：`test:menu` 断言字体栈含 HY、HY 已加载、Smiley 回退可加载、描边 ≥8、`::after` 使用 text clip 与渐变 mask、无 `.start-halo` / `.start-alt`；`crestDom` 在选特特后返回大厅，断言标题为「特特快跑」、色版为 `#8fffc2 / #26a24a`。
- 截图：`tools/shots/v072-*`。
- **未验收：** 真机字形、描边粗细、半调网点与安全区；商业字体授权未解决。

### 3.0.7 v0.7.1 标题字体/点击开始、10s 低功耗海报与选角单槽队列（历史）

> 日期：2026-10-28。范围仅限标题页、大厅标题字体与选角输入节奏；**未修改**路线循环、曲面、障碍/金币生成、玩家手感、原生动作片段与选角镜头曲线。所有结论来自无头 Chrome + SwiftShader 的 430 × 932 / DPR 2 与 390/360/320 截图、`test:menu` 状态断言，**不等于视觉或真机验收**。

**1. 标题中文字体：Smiley Sans Oblique 子集**

- 用户反馈 `ZCOOL QingKe` 的标题中文字被横向拉伸。v0.7.1 下载 Smiley Sans v2.0.1 官方 `SmileySans-Oblique.ttf`，用 fontTools 子集出 `public/assets/fonts/SmileySans-Title-Subset.woff2`，只含「氮 / 快 / 跑」三个字形，**1,188 bytes**；旧 `ZCOOLQingKe-Subset.woff2` 已删除，`index.html` preload 同步替换。
- `--font-title` 改为 `"Smiley Sans", "ZCOOL KuaiLe", ...`；标题页与大厅标题都加 `font-synthesis: none`，倾斜来自字体本身，**不再用 CSS 横向缩放/拉宽**。
- 标题页中文 `clamp(76px, 25.6vw, 132px)`，大厅 `clamp(80px, 25vw, 128px)`；短屏与 ≤360px 覆盖保留（大厅 56–82 / 54–76px）。
- 字体效果仍由 `-webkit-text-stroke`、多层硬阴影和喷溅 SVG 承担；`letter-pop` 逐字弹跳与 `title-bounce-in` 整体弹性入场保持不变。

**2. 标题页去掉相间条纹与“任意键”，只保留点击**

- 彻底删除 `.start-halo`（64s 双色半调风车）、`.start-screen.leaving .start-halo`、`halo-out` / `halo-spin` 与 `.start-alt`「或按任意键」。相间放射线只留在选角背板，标题页背景恢复为大厅实景 + 34px 模糊 + 喷溅。
- 开始入口改为**纯点击/轻触**：`Hud` 移除 `window.addEventListener('keydown', this.onStartKey)` 与 `onStartKey`；按 `a` 等普通键不再进入大厅。`.start-tap` 仍是原生 `<button>`，可 Tab 聚焦后 Enter/Space 激活，这是浏览器原生按钮行为，不是全局 any-key。
- 退场仍由 `.leaving` 的 `title-stage-out 0.54s`、模糊层 0.5s 与 560ms 后隐藏 DOM 承担；减弱动态仍即时切页。

**3. Attract 10s 低功耗静态海报**

- `GameApp` 新增 `frameRequest / titleIdleTimer / titleIdle`，主循环统一经 `wakeFrames()` 启动。`enterTitle()` 调 `scheduleTitleIdle()`：10s 后若仍停在标题页，`settleTitleBackdrop()` 加 `html.title-idle`、取消 rAF，WebGL 画布停在最后一帧。
- CSS：`html.title-idle #scene { filter: blur(28px) saturate(1.06) brightness(0.8); transform: scale(1.045); }`，同时把 `.start-blur` 的 `backdrop-filter` 设为 `none`，避免每帧重复采样背景；标题、标签与 CTA 保持清晰。
- `enterMenu()` / `enterSelect()` / `startRun()` 调 `wakeTitle()`：清除计时与 class，若此前 idle 则重新 `requestAnimationFrame`。`resize()` 在 idle 标题页补画一帧，避免旋转屏幕后画面缺失。
- `debugSettleTitle()` 可立即触发；`debugState()` 新增 `titleIdle`。`dispose()` 清理计时器与 `frameRequest`。
- 纯 UI `/ui.html` 没有 WebGL 循环，不实现该冻结逻辑。

**4. 选角连点：落地后再接受下一次**

- `MenuUi` 新增 `selectInputLocked` 与 `queuedShift`（单槽）。`showSelect()` 与每次 `shift()` 都上锁；飞行中再次点箭头/滑动只把**最后一次方向**写入队列，后写覆盖，绝不改当前贝塞尔目标。
- `freezeSelect()` 落地后调 `unlockSelectInput()`；若队列非空则立即执行一次方向。`resetSelectState()` 与 `requestBack()` 清空锁与队列。最多积压 1 次，快速连点不会让镜头中途急转，也不会丢失全部意图。
- `debugState().select` 增加 `inputLocked` / `queuedShift`；`test:menu` 增加同步双击断言：飞行中 `inputLocked=true`、`queuedShift=1`，落地后角色才前进到下一人。

**5. 回归测试与边界**

- 通过：`npm run typecheck`、`npm run build`、`npm run test:menu`、`npm run test:gameplay`、`npm run test:lobby`、`npm run test:ui`（`UI_TEST_OK`，版本 `v0.7.1 · INKWAVE ATTRACT`）、`npm run test:hudfit`（430/390/360/320 全部 `fits:true`）。
- `test:menu` 新增：标题字体为 `Smiley Sans` 且已加载、无 `.start-halo` / `.start-alt`、按 `a` 仍停留标题页、`debugSettleTitle()` 后 `titleIdle`/静态滤镜成立、点击后清理；切人等待改为 `character` 变化 + `.frozen`，避免软件 WebGL 跨过瞬态 `.seeking`。
- 截图证据：`tools/shots/r3-title.png`、`r3-title-idle.png`、`r3-lobby.png`、`r3-lobby-direct.png`、`r3-select-after-queue.png`，以及 `r3-*-390x844/360x800/320x568.png`。
- **未验收：** 物理 iPhone；10s 海报的省电/降温幅度、34px 模糊与选角背板旋转的发热、真机字形观感与安全区均未测。标题字子集仅 3 个字，改文案必须重新子集化。无头测试通过不等于视觉/商业品质验收。

### 3.0.8 v0.7.0 attract 标题页、大厅重排与选角背板重制（历史）

> 本节的标题页 64s 风车、ZCOOL 标题与「或按任意键」已由 v0.7.1 取代；保留原文仅用于追溯当时实现。当前状态以 §3.0 与 UI_SPEC 为准。

> 日期：2026-10-28。范围仅限菜单表现、选角印刷背板、镜头时钟与音频设置占位；**未修改**路线循环、曲面、障碍/金币生成、玩家手感与原生动作片段。所有结论来自无头 Chrome + SwiftShader 的 430 × 932 / 390 × 844 / 360 × 800 截图与脚本，**不等于视觉或真机验收**。

**1. Attract 标题页（新增启动首屏）**

- 启动链路改为「装载 → attract 标题页 → 大厅」，`menuMode` 增加 `'title'`。标题页不是独立 3D 场景：直接用原生大厅实景作舞台，三名角色在背景继续投掷，`RunCamera.setAttract(true)` 叠加一层慢速镜头呼吸（横摆 `0.20 + 0.06`、升沉 `0.05`、推拉 `0.30` m，周期约 20–40 s，并带 `0.0036 rad` 级轻微滚转）。实测 4 s 内相机从 `[19.453, 1.588, 0.165]` 漂到 `[19.375, 1.607, 0.237]`，下方裁切区约 42% 像素发生变化，画面不是静帧。
- 不透明黑底被替换为 `.start-blur` 玻璃层：`backdrop-filter: blur(34px) saturate(1.1) brightness(0.8)`，叠加中心透明、四周压暗的径向渐变与上下深色渐隐；大厅灯光和三团色块仍隐约可见，但不再与标题争夺可读性。`.start-screen` 用 `justify-content: center` 把标题组放到手机屏幕正中。
- 标题与提示同一竖排居中：`氮氮快跑` 使用 3 个字形（4 个字）的 `ZCOOL QingKe` 子集（`--font-title`，`clamp(66px, 22.6vw, 118px)`），下方是 `DANDAN / RUN` 墨底标签、`无限走廊 · 坚持更远` 珊瑚色徽章和「点击任意处即开始」纸面胶囊；提示文案由 v0.6.0 的「点击屏幕开始」改为「点击任意处即开始」，并保留「或按任意键」与操作说明。
- 入场：整组 `title-bounce-in 0.86 s`（下坠 → 过冲 1.07 → 回弹 → 落位 -2.2°），四字再以 `letter-pop 0.62 s` 逐字弹入（`0.16 s + 0.06 s × i`）；splat 色块 `0.85 s` 展开，英文标签与徽章分别 `0.52 / 0.60 s` 接入。点击/任意键：`.start-screen.leaving` 播放 `title-stage-out 0.54 s`（压缩 → 上抛 → 缩小消失）、模糊层 0.5s 淡出、halo 0.46s 淡出；`Hud.hideStart()` 在 560ms 后才隐藏 DOM，让退场完整播完再切大厅。减弱动态下延迟归零，直接切页。
- 背景另加一张 64s/圈的双色半调风车（`.start-halo`，亮绿 + 钴蓝 repeating-conic + 径向遮罩），与选角背板使用同一印刷语言；标题页不显示齿轮/声音工具列（`MenuUi.hideAll()`），设置入口只在大厅右下角，避免首屏被按钮抢占。
- 「点击任意处即开始」是真实 `<button>`，整屏 click 与 `window` keydown 都能推进；修饰键、F5/F11/F12 与纯修饰键被排除，避免误触刷新或浏览器快捷键。

**2. 大厅重排（左上大标题 / 纵向按钮 / 右下工具列）**

- 顶部改为左对齐海报：`氮氮快跑` 使用 `--font-title`，`clamp(72px, 23vw, 118px)`，直接占据上半屏；配合角色色 splat 色块（`.title-splatfield`）、角色色雾斑（`.title-blot`）、`BUOYANCY LAB · B2 STAGING`、英文标签和 live note，构成与标题页同源的巨型字标。标题沿用同一 `title-bounce-in 0.84 s` + 逐字 `letter-pop`（0.24s 起）。
- 底部行动区移到左下，宽度 `min(100vw - 104px, 344px)`；「换个人跑」与「拔腿就跑」由横排改为**纵向堆叠**（`flex-direction: column`），单个按钮最小高度 58px，保留胶带、硬阴影与轻微旋转。右下角新增固定 `.utility-rail`：声音开关（46 × 46）+ 设置齿轮（46 × 46），距右 12px、距底 16px + 安全区；声音按钮用 `aria-pressed` 与 `muted` 状态切换图标/底色。
- 大厅仍保留三人投掷演出与原生站位；`@media (max-height: 760px)` 下标题降到 `clamp(56px, 18vw, 82px)`、工具列 42px，360px 宽再降到 `21.5vw`，避免遮住角色。

**3. 选角背板：删除中文、6 层双色半调放射**

- `select-backdrop.ts` 重写为 6 层广告牌：`rays / orbit / splatPrimary / splatSecondary / burst / shards`。中文泡泡字层与旧 11 层纸板全部移除；没有任何矩形外框，透明层之间仍能看到大厅。
- `rays` 是本次主视觉：1024² Canvas 绘制 20 个交替楔形，颜色为角色 `palette.body` 与它的**真实 180° 色相互补色**（饱和度夹在 0.55–0.98、亮度 0.36–0.64，保证印刷可读）。蓝 `#1d5bff` → 橙、红 `#e62d3f` → 青、绿 `#26a24a` → 紫；角色强调色作为少量暖色点缀，不再固定黄色。楔形上叠 0.16 alpha 的错位网点、两圈半调光晕与中心墨色保护盘，整体 2.72 × 2.72 m，以 `0.15 rad/s` 连续旋转（约 42 s/圈），尺寸大于画幅，旋转时永不露出方形边缘。
- `orbit` 以 `-0.075 rad/s` 反向旋转（约 84 s/圈），提供方向对比；两块油漆 splat 分别压在左上/右下，带暗色套印边；`burst` 是恒久保留的马克笔放射与弧线（不再是一次性炸开），`shards` 提供撕纸/速度碎片。每层仍按 `easeOutBack` 错时弹出（延迟 0–0.16s、时长 0.32–0.42s），弹出后保持常驻，只有缓慢自转/漂移。
- 打印板钉在头部锚点后 `0.55 m`、始终复制相机四元数；新增**距离/FOV 自适应满幅**：`scale = max(1, 2 × distance × tan(fov/2) × 1.14 / 2.72)`，保证从 0.56 的显现拍点到定格都不会在画面里露出背板直边。此前的“方板挂在大厅里”问题由此消除。
- `setSelected()` 只负责换色/换贴图并把背板**上膛**，真正 `reveal()` 由 GameApp 在 `selectionTime ≥ revealStart` 时触发；在相机还朝大厅时不会提前闪光。换人时旧背板先做 0.2s 二次方淡出（`dismissing`/`fade`），再换下一套纹理并重新上膛；若在淡出中切回原角色，会取消剥离并恢复满不透明度。

**4. 选角节奏：更快镜头、信息提前生成、成套退场**

- `MENU_SELECTION`：进选角 `1.12 s`、切人 `0.92 s`、返回大厅 `0.78 s`（v0.6.0 为 1.55 / 1.36 / 未单独计时）。保留二次贝塞尔弧线与“先蓄力、再弹射、长减速”的空间曲线（前 14% 只走 4%，随后三次减速），姿态时钟 `1 − (1 − t)^1.7` 在 `poseArrival = 0.86` 精准到位，镜头再晚约 0.16s 停下。
- 机位收紧：FOV `36°`，三人的镜头距离 `3.64 / 3.76 / 3.60 m`，`aimHeight ≈ 0.51–0.525 × 1.75 m` 对准重心；每人独立 `side / lift / aimLift / rollDeg`，人物更大但仍全身入镜。选角描边 `0.016`（大厅 `0.020`、未选中 `0.018`）。
- `revealStart = 0.56`：镜头基本转到角色时，`GameApp.updateSelectReveal()` 同时启动 DOM 身份层与 3D 背板。CSS 最长链为按钮 `0.20s 延迟 + 0.46s 动画`，进选角约在相机落位后 0.17s 完成，切人约晚 0.26s；背板约在落位后 0.09s 落齐。身份层不再等到定格后才出现。
- 退场：切人时 `.leaving` 让档案卡/吐槽/tagline 向左下甩出（0.26–0.28s）、统计竖栏向下掉（0.27s）、拉丁名逐字放大淡出（0.28s）、底部 dock 下沉（0.26s）；标签页同时进入 `.seeking`。返回大厅时 `.back` 让整页 0.3s 淡出、顶部/箭头单独收走，`requestBack()` 等 300ms 再真正切场景。切换时若旧信息尚未显现，则不发退场，直接保持 seeking，避免空动画。
- 回归修正：`seeking` 状态只隐藏身份层，不禁用底部主按钮；`.frozen` 仍代表相机已落位；测试等待 `#select-screen.seeking` 的旧策略在 0.92s 切换下容易错过短窗口，`test:menu` 改为等待 `debugState().character` 变化后再等 `.frozen`。

**5. 定格反馈：镜头冲击 + 髋部冲击环，去掉边缘闪光**

- 删除了屏幕边缘的一圈白色/亮色闪光。定格改为三件不遮脸的物理反馈同时发生：
  - `RunCamera.punch(1)`：0.46s 衰减的横向 0.021 m 抖动、纵向 0.014 m 起伏与 0.0065 rad 滚转；
  - `SelectBackdrop.kick()`：0.52s 油墨脉冲，让 `rays` 临时加速 `+1.9 rad/s`、`orbit` 反向 `-0.9 rad/s` 并轻微放大；
  - 同一 `kick()` 在角色髋部下方（锚点 `y = -0.74`）弹出压扁的冲击环（1.18 × 0.56 m，横向扩到 1.62 倍、纵向只到 1.18 倍，0.42s 消失）。环的最终高度仍低于面部，且不经过镜头前。
- 定格不再把角色转成 2D 海报：v0.7 关闭了 `setPrintFrozen` / `style2D` 的冻结提升（`screenprint` 注释已注明“intentionally off”），保留原生 toon 受光与景深切片；只有背板与前景拉丁名是印刷层。此前“眼窝炭黑妆感偏重 / 鲁鲁外套过深”的根因因此不再由定格量化产生，但仍需美术确认当前受光观感。
- 场景景深 `focusSharp 0.6 / focusFalloff 1.5`，以人物重心为焦平面，让整身与背后 0.55 m 的印刷都留在清晰段，大厅队友退到模糊层。

**6. 声音总开关与设置**

- `.utility-rail` 的声音按钮写入 `UiSettings.sound: 'on' | 'off'`，与画质/动态一起持久化到 `dandan_ui_settings_v1`；`GameApp.applySettings()` 同步 `document.documentElement.dataset.sound` 与 `.sound-muted`，并保留内部 `audioEnabled` 字段。
- 如实说明：**v0.7.0 没有任何音频资源或播放代码**，这个开关目前只完成“可切换、可持久化、已暴露给未来音频层”的占位；不要把它描述成已经能静音音乐/音效。
- 设置面板现在具备 `role="dialog"`、`aria-modal="true"`、打开后聚焦首个选中项、`Tab` 焦点陷阱与关闭后焦点归还；版本标签 `v0.7.0 · THREE r186`，纯 UI 入口 `v0.7.0 · INKWAVE ATTRACT`。

**7. 验证与边界**

- 通过：`npm run typecheck`、`npm run test:menu`、`npm run test:gameplay`、`npm run test:lobby`、`npm run test:ui`（`UI_TEST_OK`，版本 `v0.7.0 · INKWAVE ATTRACT`）、`npm run test:hudfit`（430/390/360/320 全部 `fits:true`）。`test:menu` 覆盖 氮氮→鲁鲁→特特（箭头与滑动）、设置持久化、开场→跑局→结算→返回大厅。
- 响应式：430×932、390×844、360×800 三档标题/大厅/选角均无横向溢出；320×568 HUD 适配通过。390×844 与 360×800 的大厅标题、纵向按钮与右下工具列各自独立加载截图检查。
- 截图证据：`tools/shots/r2-title.png`、`r2-title-390x844.png`、`r2-title-360x800.png`、`r2-title-bounce.png`、`r2-title-exit-beat.png`、`r2-attract-a/b.png`、`r2-lobby.png`、`r2-lobby-390x844.png`、`r2-lobby-360x800.png`、`r2-select-seek.png`、`r2-select-reveal-early.png`、`r2-select-frozen.png`、`r2-select-next.png`、`r2-switch-peel.png`、`r2-switch-landed.png`、`r2-select-back-exit.png`、`r2-select-390x844.png`、`r2-select-360x800.png`。
- **未验收 / 未完成：** 未做物理 iPhone；SwiftShader 无法代表真机模糊性能（34px backdrop-filter）、半调网点、帧率与发热。声音只有开关。选角定格后的面部受光、背板双色在不同角色上的印刷对比仍待美术裁定。360px 下较长拉丁名与两侧竖栏的间距已压到临界，建议真机复核。

### 3.0.9 v0.6.0 INKWAVE 选角重制（历史）

> 日期：2026-10-27。范围仅限菜单、选角特写与相关后处理；**未修改**路线循环、曲面、障碍/金币生成、玩家手感与原生动作片段。所有结论来自无头 Chrome + SwiftShader 的 430 × 932 / DPR 2 截图与脚本，**不等于视觉或真机验收**。以下 11 层背板、1.55/1.36s 镜头、定格 2D 化等描述均已被 v0.7.0 取代，仅作历史记录。

**1. 镜头与站位（镜头找人）**

- 三人大厅站位、朝向与投掷演出保持原样：`(25.0119, 0.012, 0.2458)`、`(24.323, 0.012, -1.336)`、`(24.613, 0.012, 1.775)`；yaw `-0.5095 / -0.0385 / 0.2582`。选角只移动相机，不移动角色。
- `MENU_SELECTION`：进选角 `1.55 s`、角色间切换 `1.36 s`；主镜头距离 `4.68 / 4.98 / 4.62 m`（鲁鲁额外 `+0.2`），FOV `40°`；每角色独立 `side / lift / aimLift / rollDeg`，形成略不同的四分之三英雄机位。
- 空间缓动 `ease = 1 − (1 − t)^3.4`：相机离起步点最快、落位最慢；路径为二次贝塞尔弧线（from → control → target）。姿态时钟 `1 − (1 − t)^1.6`：镜头开始移动时角色即开始摆 Pose，末段速度趋近零并在 `selectionArrived` 时精确求解定格。
- 头部朝向仍由 `faceCameraYaw()` 读取实时头骨求解，根节点 yaw 以 `1 − exp(−dt · 8.5)` 收敛；三人定格误差 `0.0°`。
- UI 新增 `seeking` / `frozen` 两态：飞行中显示 `CAM FINDING / 镜头正在找人` 并隐藏身份层，定格后切换为 `队友还在扔` 并弹出身份层。

**2. 无边框近身涂鸦背板**

- 新增 `src/render/select-backdrop.ts`，11 层广告牌：`field / wash / burst / poster / splatWarm / splatCool / name / scribble / tape ×2 / shards`，整体尺寸 `2.62 × 4.8 m`，位于角色头部锚点后方 `0.58 m`（`backdropDistance`）。没有矩形外框，画布边缘由有机油漆形状吃掉。
- `field` 在锚点坐标中上抬 `+0.46 m`。鲁鲁特写最远（4.98 + 0.2 m），居中纸面会让顶部直边露出约 7% 的空白场；上抬后直边在三个特写距离都离开画面，且底部仍有约 130–200 px 余量。不放大纸面，避免纹理被拉糊。
- `field` 层为不透明且写深度的底板：保证后处理景深把整面印刷留在清晰焦段，同时阻挡后方大厅玻璃在透明层之间穿帮。其余 10 层透明、`depthWrite: false`，按 `0.00 / 0.00 / 0.05 / 0.14 / 0.22 / 0.29 / 0.20 / 0.34 / 0.40 / 0.44 / 0.32` 的延迟依次弹出。
- `field` 重绘为 56 点有机油漆块（钴蓝、角色强调色、角色底色、墨黑、橙、荧光绿、白），叠加旋转撕纸复印件（带网点照片、涂黑条）、湿漆盖印、马克笔圈线、30 道干刷、半调、喷点、滴流与污渍；`name` 为中文泡泡字，位于人物头部后方形成前后遮挡，`poster` 为排行榜/寻人复印件。
- 定格后 `reveal()` 以 `easeOutBack` 弹出背板与前景拉丁名；`reduced motion` 下直接落位。镜头飞行期间背板不可见，只保留原大厅。

**3. 定格联动与 2D 画风统一**

- `freezeSelected()` 在相机落位时：求解最终 Pose → 头部正对镜头 → 背板 `reveal()` → 隐藏开场大厅。`setPrintFrozen()` 在 `0.31 s` 左右升到 1：材质亮度量化（4 阶）、暖色低饱和皮肤保护、屏幕印刷面部阴影中和；描边从 `0.016` 增到 `0.027`，`style2D` 从选角常态 `0.24` 升到 `1`。
- 前景 `DANDAN / LULU / TETE` 为独立 DOM 大字，在定格后按动效弹出；与背板中文泡泡字、左右 JUMP/ROLL 竖栏共同构成“背板—人物—名字”的印刷层次。
- 已知取舍：冻结后眼窝呈较重炭黑妆感（不是红眼）；鲁鲁冻结外套比常态略深。二者来自亮度量化，属于当前画风选择，仍待用户视觉裁定。

**4. INKWAVE 选角 UI**

- 结构改为：顶部返回胶囊 + `01 / 03` 计数器 + `队友还在扔` 状态胶囊；左侧 `CREW FILE` 档案卡与吐槽引语；中部大幅拉丁名压在人物下缘；底部 `LOCK IN · RUN` 荧光绿主按钮、三点指示器与“技能 / 道具预留”说明。
- 左右箭头改为纸片硬框按钮；两根 JUMP / ROLL 深色玻璃竖栏贴在画面下三分之一两侧，含示数、刻度、图标与说明；全部数值标注为预留占位，不参与玩法。
- 色彩对齐 INKWAVE：墨黑 `#0c0e13`、纸米白、荧光绿、橙、钴蓝；硬边偏移阴影、点阵、胶带、贴纸切角、弹簧按压；`menu.css` 的选角环境光带改为顶部大范围柔光，去掉 8% 高度的硬横条。
- 选角页仍隐藏齿轮；设置只从大厅/标题打开。`/ui.html` 版本标签为 `v0.6.0 · INKWAVE SELECT`，正式游戏设置页为 `v0.6.0 · THREE r186`。

**5. 大厅遮挡、测试钩子与验证**

- 背景板的不透明层会与比它更近的大厅玻璃发生深度穿插。修复为只隐藏 `ArchitectureStream.openingHall`（开场大厅实例），**不再**遍历 `scene.children` 里所有以 `hall-` 开头的对象；退出选角、开跑与销毁时恢复。实测大厅 `visible:true` → 定格 `false` → 跑局 `true`，流式跑局大厅不受影响。
- 新增确定性调试：`window.__dandan.debugPause()`、`debugResume()`、`debugStep(seconds)`；SwiftShader 低帧率下用固定步进采样 1.55 s 镜头，避免墙钟截图漂移。
- `tools/test-menu.mjs` 不再用固定等待：进选角/切人/滑动后先等 `.seeking`，再等 `.frozen` 并留 1200 ms 完成 DOM 名字动画，之后才点开始；开场仍等 `screen === 'run'`。
- 本轮通过：`npm run typecheck`、`npm run build`、`npm run test:menu`、`npm run test:ui`。`test:menu` 全流程覆盖 氮氮 → 鲁鲁 → 特特 → 设置 → 开场 → 跑局 → 结算 → 返回大厅，设置持久化 `standard/reduced`，无 pageerror；`test:ui` 三档 `fits:true`、`canvas:false`、0 个 3D 请求、0 控制台错误。
- 截图证据：`tools/shots/select-v08/00-lobby.png` 与 `01-nannan-live` … `06-tete-frozen.png`；大厅/跑局/结算见 `tools/shots/menu-*.png`。
- **未验收：** 真机帧率/发热/纹理内存、安全区与触控手感；地图整体色彩与远景（#9）；开场窗口/玻璃栈道镜头（#14）；冻结面部妆感与背板撕纸边缘的最终美术裁定；10.3 的测试盲区仍然成立。

#### v0.5.0 背景（历史）

> 日期：2026-10-27。v0.5.0 由两部分组成：**2026-10-26 的原工程高保真接管**（连续蒙皮、原片段采样、相机与生成生命周期）与**该轮的选角特写、开场过场及流程缺陷修复**。两部分都只完成了代码接入与自动验证，**没有完成视觉或真机验收**。
>
> 高保真接管的逐项证据、报告与源工程 hash 检查点见 [CODEX_TAKEOVER_20261026.md](./CODEX_TAKEOVER_20261026.md)。

### 3.1 原工程角色 / 动作 / 相机 / 生成高保真接入（v0.5.0）

**角色与动作**

- 从原编辑器隔离加载 `NannanContinuous`、`LuluContinuous`、`GameplayTete`，只读提取实际层级、骨架、绑定矩阵、原 UV / 材质与原图片字节；派生数据位于 `public/assets/fidelity/characters`。没有重做源模型。
- 氮氮 / 鲁鲁使用源连续肩髋网格与 `AirStraight` 动态权重；特特使用其原 `ApprovedRoundLimbs` / `CartoonOpeningLimbs`。
- 原 `AnimatorController` 片段用原 Animator 状态采样，`ApprovedCharacterActions` 四段动作用原 `SampleAnimation` 方式采样；一般 **240 Hz**，快速滑滚 **480 Hz**。动画载荷为 Float32 无损去重，不做关键帧精简或网格量化。
- 接回两种跳跃、二段跳相位、空中下滑、俯卧 / 收团 / 翻滚、梁下低姿态、起身与落地的原时间边界；保留 12 秒跑姿交替与原地面舞步规则。修复开场交接时普通跑姿永久叠在交替跑姿之下的问题。
- PMA 增量姿态与基础动画分离，避免 Three `PropertyMixer` 对恒定轨道跳过赋值时弹性偏移逐帧累积。
- 移植原随机回头吐舌：原网格、头肩 / 舌骨数据、步频边界、检查间隔、概率、冷却与操作打断规则。

**相机、时间与生成**

- 背后相机读取当前 Main 的跳跃跟随 `.16`、下滑下降 `.16`、落地轻沉 `.055`；保留原偏移、FOV 与直道朝向。
- 帧间隔上限从 Web 的 `.05` 恢复为源 `TimeManager` 的 `.33333334`；Player 移动继续用 1/60 秒子步。
- 场景提前生成距离恢复 `max(visibleAhead, contentPrepareAhead + 48)`，当前 **288 m**；恢复路线准备、通道末端大厅生成、旧路线裁除，避免已回收的大厅每帧重建。模块选择、凹形模块不相邻、边界 / 凹形无侧墙摆件的原规则保留。
- 正式游玩去掉写死的路线种子，保留每次启动随机抽取；测试仍可显式传种子。补回进入大厅时的 `SelectedEntry` 状态更新。

**边界：** 接管当时没有改 `screenprint.ts`、`lighting.ts`、`lobby-stage.ts`、现有菜单动作资源、地图 GLB 或 Three.js 版本（仍为 `0.186.1`）。本轮随后按选角需求修改了 `lobby-stage.ts` / `screenprint.ts` 的选角部分，见 §3.2。

**原工程侧验证（摘要，不等于视觉验收）**

- `native-skin-parity-report.json`：氮氮 / 鲁鲁 24 组 Unity 顶点抽样，最大误差约 `0.275 / 0.298 mm`。
- `native-round-parity-report.json`：特特 12 组、含 54 份腾空附加网格采样，最大误差约 `0.303 mm`。
- `native-behaviour-parity-report.json`：600 帧恒定轨道增量不累积；开场只剩一个运行跑姿；滑滚 / 梁下 / 起身边界；6 组头肩与舌骨姿态及操作打断。
- `camera-parity-report.json`：30 / 60 / 120 fps 的起落跟随、下滑与相机俯仰检查。
- `generation-lifecycle-report.json`：20,007 m 生命周期的轻量模板检查、2400 组模块组合；每个大厅节段只生成一次。
- `three-character-runtime-report.json`：三角色经真实键盘输入跳跃 / 滑滚，浏览器错误 0；`lookback-render-report.json` 为显式预览，不是随机触发频率统计。
- 证据入口：`G:/氮氮快跑/output/web-fidelity-takeover-20261026/review.html`；接管时 `Main.unity` 检查点 `1D04568929AEF2BEE98273B87970769774DAB2D8225B05E2A69B0B92CCB18D4D`。源工程仍可能被外部保存，单次 hash 不能当作永久基线。

### 3.2 选角特写校正（v0.5.0）

**问题：** 选角特写中角色背对镜头。根因是 `Nannan_MenuHips` 姿态自带的头 / 髋 yaw 与投掷循环的站位相差约 **112°**；旧逻辑只按 `cameraHomeAngle` 修正了约 `2.7°`，因此头部仍朝后。

**修复：**

- `src/render/runner-visual.ts` 新增 `faceCameraYaw(cameraPosition)`：读取**实时头骨**的世界四元数，求出头部局部朝向 `atan2(dir.x, dir.z) - group.rotation.y`，再与“头骨→相机”的方位角相减，返回让 posed head 正对镜头的根节点 yaw。这样不依赖每个角色 / clip 的手写偏移。
- `src/render/lobby-stage.ts`：选中角色时优先使用 `faceCameraYaw()`，未选中时回到原 `cameraHomeAngle` 逻辑；yaw 平滑系数 `1 - exp(-dt * 8.5)`。实测三角色在定格时面部误差均为 `0.0°`。
- 构图：`src/config/menu.ts` 的 `MENU_SELECTION.closeDistance` 由 `3.4` 调到 `4.2`（鲁鲁额外 `+0.8`），保留 `fov 42°`、`focusHeight 1.45 / 1.6` 与 `displayScale = 0.875`；人物完整入镜，双属性竖栏与 DANDAN 字不被裁切。
- 聚焦：`src/render/screenprint.ts` 的 `select` profile `focusDistance` 由 `3` 调到 `3.68`；运行时仍由 `game-app` 每帧 `setFocus(实际距离, 0.55, 1.35)` 覆盖，后景与两侧队友保持高斯 / 景深模糊。
- 吐舌：原锚点 `head + forward * .31` 在近距离会把舌头压成下颌处的一圈细红环。现改为嘴部锚点 `head + dir * .22 + up * .07`，向下俯角 `0.44 rad`（约 25°），缩放 `0.9`（源几何长 `0.19 m`）；舌尖只轻触 DANDAN 字顶，不再遮挡。
- 队友位置：`lobby-stage.ts` 的 `SELECT_HELPER_DEPTH = 1.9`、`SELECT_HELPER_SIDE = 0.84`；另外两人仍留在原站位继续向玻璃栈道扔道具，只在画面边缘露出被模糊的肢体 / 半张脸。此前 `1.35 / 1.08` 会完全出画，`0.9` 又过于抢镜。
- 慢放采样：动作时间约 `0 → 0.333 → 0.667 → 0.821 → 0.948 → 0.984` 后冻结；进入特写时角色在约 1 秒内完成转向并正对镜头。

### 3.3 开场过场 OpeningDirector（v0.5.0）

- 新增 `src/game/opening.ts`：`blackout 0.4 s → overview 1.2 s → launch（近景起跑 / 反应）→ window（玻璃栈道切镜）→ approach（回到背后跟随）→ following`。`applyOverview` 机位 `(12, 3.4, -1)` 看向 `(-6, 1.5, -1)`；launch 近景 `fov 49.43°`，`CARTOON_SECONDS = 4`、`CARTOON_RELEASE = 1.8`；`applyApproach` 混合进 `runCamera.followPose` 完成交接。
- 追逐块：初始间距 `26`，随过场收拢到 `ROUTE.chaserGap`；只作为压迫感占位，不是正式敌人。
- 窗口切镜门控：目标在相机内可见、且 `hiddenTime > 0.15 s` 或已行进 `> 24 m` 才切换，避免过早 / 过晚切走。
- approach 就绪条件：可见度达到 `appearance` 且 `viewX` 达到阈值；随后把控制权交给跑局相机。
- 无头 SwiftShader 实测总时长约 **10.7 s**（`~10.68 s`），真机可能不同。
- 缺陷修复：`game-app.ts` 现在只在 `menuMode === 'run'` 时弹结算，开场期间强制 `session.gameOver()` 不再把结算叠在过场上；`returnToLobby()` 在 `opening` 期间直接返回。
- `tools/test-menu.mjs` 不再固定等待 1900 ms，而是等待 `debugState().screen === 'run'`，再验证跑局→结算→返回大厅。

### 3.4 版本、测试与验证（v0.5.0）

- `package.json` / `package-lock.json` 为 `0.5.0`；设置页版本标签 `v0.5.0 · THREE r186`；`/ui.html` 断言同步为 `v0.5.0 · UI DESIGN`。
- 启动流程：正式游戏 `menuMode` 初始为 `lobby`，加载完成直达大厅；标题页保留为显式 UI 样例（纯 UI 用 `?screen=title` 查看），不再是正式首屏。`test:menu` 首次齿轮操作发生在大厅。
- `npm run typecheck`、`npm run build` 通过；`npm run test:menu` 全流程通过：选角氮氮→鲁鲁→特特、跑局 78 m / 78 分、结算、返回大厅、设置持久化 `{"quality":"standard","motion":"reduced"}`，无 pageerror。
- 截图：`tools/shots/menu-start.png`、`menu-lobby.png`、`menu-select.png`、`menu-select-2.png`、`menu-settings.png`、`menu-run.png`、`menu-gameover.png` 等。
- **未验收：** 所有结果来自无头 Chrome + SwiftShader（430 × 932 / DPR 2）。窗口 / 玻璃栈道镜头仍偏灰白、内容偏空；地图整体色彩与远近景仍未对齐原工程；真机帧率、发热、纹理内存、触控与安全区未测。自动测试通过不等于商业视觉品质通过。

### 3.5 v0.5.0 仍未完成

- 原自然远景与海面、节点双楼、开局外楼隔离、端部原封口 / 箱堆实例（#9、#14）。
- 原 Atlas 的 UV 重复 / 颜色 alpha 语义与 UV2；实体碰撞 / 连续障碍及倒塌刚体规则；原实时投影 / 动态模糊。
- 完整菜单动作与镜头的逐段对照；窗口镜头亮度与构图重做。
- 真实手机加载、内存、帧率与长时间运行（#13）；430 × 932 竖屏全流程实机级验证（#10）。
- 特特正式设定与三视图、鲁鲁 / 特特体态与表情差异、音频 / 触觉 / PWA 等沿用 §12 的限制。

---

## 4. v0.4.0 修改明细（历史）

本版把“程序化占位角色 / 平涂场景”推进到“原工程角色 + 原动作 + 半调波普印刷渲染”，并收尾菜单弹簧反馈。**没有修改** `src/config/unity-rules.json`、路线循环、曲面生成、障碍/金币生成或玩家手感参数。

### 4.1 三角色正式 GLB 与动作接入

**产物：**

| 文件 | 大小 | 网格 / 骨架 / 动作 | 贴图 |
| --- | --- | --- | --- |
| `public/assets/characters/nannan.glb` | 1,099,836 B | `NannanBody`，5,318 verts / 10,427 polys；43 joints；13 clips | 内嵌 1024 JPEG（由源 4096 图预处理） |
| `public/assets/characters/lulu.glb` | 1,272,692 B | `LuluBody`，6,454 verts / 6,542 polys；43 joints；14 clips | 内嵌 1024 JPEG（源 `Lulu_BaseColor.jpg`） |
| `public/assets/characters/tete.glb` | 1,110,784 B | 复用 Nannan 几何；43 joints；13 clips | 内嵌 1024 JPEG；用 `TeteTemporarySuitMask.png` 将白色服装区重着色为绿色，保护脸部/墨线 |

**导出方式：** Blender headless + `tools/fbx-pipeline/export_character.py`，以源工程 `NannanReferenceThrow.fbx` / `LuluReferenceThrow.fbx` 与 `Nannan_Actions.fbx` 为基础，60 fps、无 root motion 曲线；脚本只读源工程，产物写入 Web 工程。Tete 的服装色来自源工程临时材质 `TeteTemporary.mat` 的 `_SuitColor`，是**临时配色方案**，正式三视图/设定到位后应替换。

**动作集合：** `Nannan_Curl / Dive / DiveNatural / Jump / JumpStar / Land / MenuHips / Prone / Rise / Roll / Run / ThrowIntro / ThrowLoop`；Lulu 额外含 `Nannan_MenuRaise`。源工程目前只为氮氮制作了跑酷动作，因此**三名角色共享同一套 Nannan 跑酷与投递 clip**；Lulu / Tete 的差异化动作不在本版范围内。

> 命名更正：v0.3.0 及更早文档中的“氧氧 / 氢氢”是占位名，已统一为原工程的**鲁鲁 / 特特**；历史章节保留原文，仅用于追溯。

**运行时接入：**

- `src/render/character-assets.ts`：启动时 `preloadCharacterAssets()` 并行加载三角色，`SkeletonUtils.clone()` 为每个舞台复制蒙皮骨架；材质替换为 `MeshToonMaterial`，保留原图并叠加印刷色调分阶与贴图内墨线。
- `src/main.ts`：先装载角色并显示 boot 进度，再 `new GameApp(#app)`；失败时显示“角色资源加载失败”。
- `src/game/game-app.ts`：`applyCharacter()` 同步跑局角色、HUD 名字、选角舞台；`startRun()` 按 `MenuUi.selectedIndex` 设置跑局角色；返回大厅保留上次选择。
- 选角默认氮氮；三名角色按 `nannan / lulu / tete` 循环，HUD 显示对应中文名。
- 角色尺度、车道、碰撞体仍由原规则驱动；GLB 只替换外观表现。

### 4.2 混合半调波普 screenprint 渲染

新增 `src/render/screenprint.ts`，把 3D 场景先渲染到离屏 target，再统一做印刷化处理，DOM UI 保持在 canvas 之上，不受后处理模糊/网点影响：

- ACES tone mapping + sRGB 在 shader 内完成（render target 不受 renderer 的 tone mapping 影响）；
- 限定印刷调色板：暖纸、深墨蓝、珊瑚、芥末黄；
- 半调网点（默认 `halftone 0.74`、`dotCell 5.5`）；
- 深度边缘提取的墨线，叠加轻微套印偏移（misregistration）；
- 纸张纤维/颗粒、暗角、极轻的印刷曲面与海报纸边；
- 支持 `enabled` 与参数覆盖，便于后续画质档位或调参预览。

配套表现：

- `src/render/lighting.ts`：程序化丝网印日落天空（分级晚霞、半调带、印刷太阳、光束、撕纸云），使用 `CanvasTexture`，不新增场景资产；
- `src/render/character-stage.ts`：选角背景改为“靶心”印刷圆盘（纸盘、珊瑚环、芥末内日、外圈刻度、套准十字），角色站位于中心；
- `src/render/runner-visual.ts`：角色材质改为 4 阶 `MeshToonMaterial`，纹理做 7 阶量化、提高彩度、贴图空间墨线压暗，保留源贴图文件不改。

**边界：** 后处理只影响 3D 场景；路线、几何、生成与碰撞完全未改。当前“画面质量”仍只控制 DPR，不关闭 screenprint；真机性能预算尚未测量。

### 4.3 大厅三人投递演出与镜头

- `src/config/menu.ts`：三人站位 `lateral -1.04 / 0.04 / 1.04`，`distance 4.5 / 3.35 / 4.35`，相位 `0.62 / 0.08 / 0.36`；大厅相机 `distance 12.3`、`height 2.4`、`lateral 0.12`、`lookDistance 3.9`、`lookHeight 1.34`、`fov 45°`。
- `src/render/lobby-stage.ts`：
  - 包裹增大为 `0.46 × 0.38 × 0.46`，带深色十字胶带与黄色面单，挂在角色 `throwAnchor(side)` 上；
  - `poseThrow()` 现在按 1.85 s 循环真实播放 `Nannan_ThrowIntro`（按其时长采样），再切 `Nannan_ThrowLoop`，不再出现“抬手后冻结/直接待机”的假投递；
  - 抛投参数冻结为 `releaseAt 0.36`、`flightSeconds 0.88`、`forwardReach 4.4`、`arcHeight 1.5`；包裹沿抛物线飞向玻璃走廊，带两级残影，接近落点时同时淡出；
  - 镜头收紧后复核画面，三名角色头部均完整入镜，底部按钮与「ON DUTY」票不遮挡角色。

这是**大厅演出**，不属于玩法或地图生成；跑局路线、大厅模块和碰撞未改。

### 4.4 选角舞台与贝塞尔镜头

- `src/render/character-stage.ts`：直接使用真实 `RunnerVisual` GLB；靶心盘子 + 地面阴影/黄色环；切换角色时 `popK` 弹入。
- `src/game/run-camera.ts`：`snapSelect()` / `setSelectTarget()` / `updateSelect()`；镜头方位按 `azimuthStep 0.34` 计算，0.85 s 内用 `1 - (1 - t)^5` 的 fast→slow 缓动转向，减弱动态下关闭摆镜。
- `src/ui/menu.ts`：角色名、拉丁名、tagline、点阵、技能栏、色块同步；左右箭头、滑动、键盘方向键均可切换；技能栏仍只有两槽（二段跳 / 贴地翻滚），**不显示数值属性**。
- 选角切换会立即切换 3D 模型与 `--char-accent` / `--char-body`，开始逃跑后沿用该角色。

### 4.5 弹簧按压、齿轮与版本收尾

- 新增 `src/ui/spring-press.ts`：
  - 委托 `pointerdown` / 键盘 `Enter`/`Space`；
  - 覆盖 `.menu-btn`、`.mini-btn`、`.select-arrow`、`.skill-slot`、`.gear-btn`、`.segmented button`、`.retry`、`.to-lobby`；
  - 430 ms WAAPI squash → overshoot → settle，叠加在按钮原有 CSS 旋转/静止变换上，不改变布局；
  - `.reduce-motion` 或系统 `prefers-reduced-motion` 时直接返回，不播放。
- `src/ui/hud.ts`：`Hud` 根节点接入同一委托；“点击屏幕开始”的 `.start-tap` 在整屏 pointerdown 时单独弹一下，实际开始逻辑未变。
- `src/ui/menu.ts`：设置齿轮移除文字 `<span>SET</span>`，改为 50 × 50 纯图标；`src/style.css` 删除已无用的 `.gear-btn span` 规则。
- 版本：`package.json` / `package-lock.json` 升至 `0.4.0`；正式游戏设置页 `v0.4.0 · THREE r186`；`/ui.html` 为 `v0.4.0 · UI DESIGN`；`tools/test-ui-only.mjs` 的选角断言由已不存在的 `yangyang` 改为 `lulu`。

### 4.6 源工程基线漂移与未采用的 approved 动作（重要）

**事实记录（只读核查，未写入源工程）：**

- v0.3.0 交付时核验的 `Assets/Scenes/Main.unity` 为 SHA256 `9df584a4f54d6d473fd96e5ea7e92396293a0fa65fbd0575755ea7c38ab49420`，mtime `2026-10-23 01:36:50`。
- 2026-10-26 复核时，`Main.unity` 已被**外部改动**：SHA256 变为 `a6ed4b97448a882238e3770beaf7f7abb90bc5da704947bbb18827ea6fb58311`，mtime `2026-10-25 20:00:19`；同时出现新的 `Assets/ApprovedActions/`（`GameplayNannan/Lulu/Tete.prefab`、`Menu0/1/2.prefab`）与 `output/approved-actions-20261025/`。这些变更不是本 Web 工程执行的。
- 文档收尾时再次复核（2026-10-26 00:22:16，103,888 B），`Main.unity` 又变为 SHA256 `bd2d55dcc78c4a15ee059f26289cdebcfd8c1afb220df31a6018ea268b345c10`。说明源工程仍在被外部编辑/保存；**任何单次 hash 都不能当作新的集成基线**，需用户先冻结源工程并确认目标版本。
- Web 角色 GLB 的导出时间为 `2026-10-25 19:17–19:19`，早于上述源工程变更，因此 v0.4.0 反映的是**漂移前的基线**，不包含新的 approved prefab / 动作集。

**尝试但未采用：** 曾解析源工程 `Menu0/1/2_A_KimodoBriskThrow.anim`（完整 transform 路径 + 四元数曲线，43 骨）并生成浏览器探针；结果显示角色被压到地面（头/手高度接近 0），判断为 rest pose / 骨骼朝向与 Web GLB 不一致，直接应用会破坏比例与落地。该实验的转换 JSON、转换脚本与探针截图已清理；大厅继续使用原始 `Nannan_ThrowIntro / ThrowLoop`。若后续要接入 approved 动作，必须先做骨骼重定向/rest pose 统一，并由用户确认，不能直接把 `.anim` 曲线套到现有 GLB。

**结论：** 不得把 `a6ed4b97…` / `bd2d55dc…` 的 Main 描述成“v0.4.0 已同步”或“已验证一致”；下一次资产集成前需要由用户冻结源工程、重新审计状态与 approved prefab 的目标用法。

### 4.7 自动验证与截图

本机 `G:\氮氮快跑-Web`，Vite 7.3.7，Chrome + SwiftShader，430 × 932 / DPR 2：

- `npm run typecheck`：通过；
- `npm run build`：通过；`main` JS 787.22 kB（gzip 206.96 kB），`ui` JS 4.65 kB（gzip 1.80 kB），`menu` 共享 JS 24.35 kB（gzip 7.43 kB）；`menu` CSS 29.84 kB（gzip 6.52 kB）；仍有 >500 kB chunk 警告；
- `node tools/test-menu.mjs`：通过；大厅默认氮氮，选角切鲁鲁，再滑动到特特；设置保存 `standard/reduced` 并刷新恢复；跑局 / 结算 / 返回大厅均通过；无 pageerror；
- `node tools/test-gameplay.mjs`：通过核心状态；左右车道 `lateral = 2.2 / 0`；二段跳 `feetY ≈ 2.10`；翻滚 `true`；本轮**拾取 2 枚金币**，结算 157 分、137 m；重试后距离/分数重置；最佳分 157；
- `node tools/check-hud-fit.mjs`：430/390/360/320 全部 `fits: true`；金币牌距右边缘 12 / 15 / 8 / 14 px；
- `node tools/check-lobby-run.mjs`：大厅可见 3 名 runner 与飞行包裹/残影；跑局 HUD 透明度/布局正常；
- `node tools/test-ui-only.mjs`：通过；选角 `lulu`；版本 `v0.4.0 · UI DESIGN`；`canvas:false`；0 个 `three`/`.glb`/`.gltf` 请求；0 控制台错误；430/390/360 按钮 `fits:true`；
- 弹簧按压额外探针：对 `.start-tap` 派发 `pointerdown` 后可观察到 430 ms WAAPI 动画在运行；
- 截图：`tools/shots/menu-start.png`、`menu-lobby.png`、`menu-select.png`、`menu-select-2.png`、`menu-select-skill.png`、`menu-settings.png`、`menu-run.png`、`menu-gameover.png`、`lobby-seq-0..3.png`、`ui-only-select-lulu.png` 等。

**未验收：** 所有结果均来自无头 Chrome + SwiftShader；真实 iPhone 15 Pro Max 的帧率、发热、纹理内存、触控手感、字体回退与屏幕观感尚未验收。自动测试通过不代表商业视觉品质通过。

### 4.8 构建、版本与清理

- `package.json` / `package-lock.json`：`0.3.0 → 0.4.0`；
- 正式游戏设置页版本标签 `v0.4.0 · THREE r186`；纯 UI 入口 `v0.4.0 · UI DESIGN`；
- `tools/test-ui-only.mjs`：角色断言与截图名改为 `lulu`；
- 清理本轮失败实验：删除 `tools/probe-menu-clips.mjs`、`menu-clips*.jpg`、`approved-throw-sheet.jpg`、`source-approved-gameplay.jpg`、`hud-crop.png` 等临时产物；保留 `tools/probe-throw.mjs` 作为历史研究工具（其输出仅用于结构检查）。

### 4.9 文档

- 同步更新 `MIGRATION_CHANGELOG.md`、`CODEX_HANDOFF.md`、`UI_SPEC.md` 至 v0.4.0；
- 明确区分自动测试与视觉验收，并记录源工程漂移、Tete 临时配色、三角色共享动作集等限制。

---

## 5. v0.3.0 修改明细（历史）

### 5.1 原工程核验与迁移辅助脚本清理（用户授权）

**核验结论：** `G:\氮氮快跑\Assets\Scenes\Main.unity` 的 SHA256 为 `9df584a4f54d6d473fd96e5ea7e92396293a0fa65fbd0575755ea7c38ab49420`，与交接基线完全一致；mtime 仍为 `2026-10-23 01:36:50`。场景、模型、贴图、FBX 与 `TongueLookback` 均未被 Web 迁移覆盖。

**发现的问题：** 前序迁移曾在源工程 `G:\氮氮快跑\Assets\Editor` 新增 4 个辅助文件（`WebMigrationAudit.cs/.meta`、`WebMigrationExport.cs/.meta`）。复查确认它们只读取 Unity prefab/场景并向 `G:/氮氮快跑-Web` 导出数据，不保存场景、不修改资产；但严格来说仍属于对原工程的写入，因此向用户如实说明。

**处理（用户选择“备份后删除”）：**

| 原路径 | 归档路径 | SHA256 |
| --- | --- | --- |
| `Assets/Editor/WebMigrationAudit.cs` | `tools/unity-editor-scripts/WebMigrationAudit.cs` | `ac214f828fa575290171e72da1bb6aefd0fad66e754bb8a820ac98287bf3ecd6` |
| `Assets/Editor/WebMigrationExport.cs` | `tools/unity-editor-scripts/WebMigrationExport.cs` | `acf514e496445ff081c88ea507ab54a542f0f76a4b2e0b4fc655e1b298439e34` |

- 连同 `.meta` 一起归档，保留原路径、大小、时间与移除说明于 `tools/unity-editor-scripts/manifest.txt`；
- 已从源工程删除上述 4 个文件，`Assets/Editor` 中不再存在 WebMigration 文件；
- 源工程其余 1202 个 Assets 文件保留 10/23 的时间戳，来自更早的授权 Unity 动画/资产工作，早于 Web 迁移，本次未触碰；
- 02:04 的目录 mtime 来自运行中的团结引擎写入 `Library/Temp/Logs`，不涉及源文件。

### 5.2 独立纯 UI 入口 `/ui.html`

**需求：** 用户要求“只保留所有 UI 设计”。为不破坏已完成的完整 Three.js 游戏，采用**另建纯 UI 版**：正式游戏入口 `/` 原样保留，新增一个不加载 3D、不跑玩法的 UI 设计入口，便于移植与评审。

**新增文件：**

| 文件 | 作用 |
| --- | --- |
| `ui.html` | 独立入口；与游戏共用 viewport/主题色/favicon 约定 |
| `src/ui-preview/main.ts` | 纯 UI 状态机、模拟跑局数据、URL 参数、调试接口 |
| `src/ui-preview/ui-preview.css` | CSS 货运舞台、模式切换、动效与减弱动态 |

**实现要点：**

- 复用现有 `Hud` 与 `MenuUi`（二者对 Three.js 只有类型依赖，无运行时代码），保证 UI 设计与正式游戏同源；
- 用 CSS 构建“装货区”舞台：顶棚、墙面网格、透视地板、聚光、光束、货箱剪影、传送带、水印、速度线、暗角，全部无外部素材；
- 舞台按 `title / lobby / select / run / gameover` 切换色调、水印、速度线与暗角；不创建 canvas、不加载 GLB、不引用 `three`；
- 模拟会话：`Session` 形状的 mock 对象通过 `unknown` 断言传给 `Hud.update()`；跑局以 14.2 m/s、每 2.4 s 金币、18 s 自动结算演示 HUD；
- 支持 `?screen=lobby|select|run|gameover` 直接打开对应界面；
- 调试接口：`window.__dandanUi.getState()`、`.goto(target)`、`.endRun()`；
- 设置页版本标签在此入口覆盖为 `v0.3.0 · UI DESIGN`，与正式游戏入口的 `v0.3.0 · THREE r186` 区分。

**边界声明：**

- 纯 UI 版没有 3D 角色、地图、障碍与真实玩法；选角页以大字水印代替角色模型，大厅中央保留人物演出空位；
- 它是 **UI 设计/移植样张**，不是正式游戏画面的替代品，也不用于判断动作、镜头或场景品质；
- 正式验收仍需 `/` 入口与真机。

### 5.3 构建与版本

- `vite.config.ts`：`build.rollupOptions.input` 增加 `ui: './ui.html'`，保持 `base: './'`；
- `package.json`：`0.2.1 → 0.3.0`，新增 `test:ui` 脚本；`package-lock.json` 同步；
- `src/ui/menu.ts`：正式游戏设置页版本标签改为 `v0.3.0 · THREE r186`；
- 生产构建新增 `dist/ui.html`、`ui-*.js`、`ui-*.css`；纯 UI 入口不加载 `main-*.js`（Three.js 主包）。

### 5.4 自动验证

- `npm run typecheck`：通过；
- `npm run build`：通过；`main` JS 762.08 kB（gzip 199.31 kB），`ui` JS 4.65 kB（gzip 1.81 kB），`menu` 共享 JS 23.10 kB（gzip 7.04 kB）；
- `npm run test:ui`：通过，覆盖标题 → 大厅 → 选角（氮氮/氧氧）→ 设置（流畅/减弱 + 持久化）→ 跑局 HUD → 结算 → 返回大厅；
  - 标题 `canvas: false`；全程无 `three` / `.glb` / `.gltf` 请求；
  - 控制台错误 0；
  - 430 × 932、390 × 844、360 × 800 三档大厅按钮均 `fits: true`，无横向滚动；
  - 跑局模拟距离从 0 持续增长，结算分数与 `#final-score` 一致。
- 截图：`tools/shots/ui-only-title.png`、`ui-only-lobby.png`、`ui-only-lobby-390.png`、`ui-only-select-nannan.png`、`ui-only-select-yangyang.png`（历史占位名，文件已在 v0.4.0 删除，现为 `ui-only-select-lulu.png`）、`ui-only-settings.png`、`ui-only-settings-reduced.png`、`ui-only-run-hud.png`、`ui-only-gameover.png`。

**未验收：** 纯 UI 版仅做无头 Chrome + SwiftShader 检查；未做物理 iPhone 视觉/触控验收；CSS 舞台与正式 3D 场景的观感差异需用户确认。

### 5.5 文档

- 同步更新 `MIGRATION_CHANGELOG.md`、`CODEX_HANDOFF.md`、`UI_SPEC.md` 至 v0.3.0；
- 记录纯 UI 入口、调试接口、测试命令、源工程核验与脚本归档证据。

---

## 6. v0.2.1 修改明细（历史）

### 6.1 标题页设置入口（缺陷修复）

**问题**：设置齿轮此前只在「装货区」与「选择角色」出现，标题页无法打开设置。用户要求设置位于左上方齿轮图标，未限定只在次主界面。

**实现**：

- `src/ui/menu.ts`
  - `visible` 状态扩展为 `'title' | 'lobby' | 'select' | null`；
  - 新增 `showTitle()`：收起大厅/选角层，显示齿轮，状态记为 `'title'`；
  - `openSettings()` 原有守卫继续生效，`'title'` 现在是合法状态。
- `src/game/game-app.ts`
  - 资源加载完成后由 `menu.hideAll()` 改为 `menu.showTitle()`；
  - 标题界面仍由 HUD 的 `start-screen` 负责；“点击屏幕开始”逻辑未改。
- 层级关系无需改动：`.menu-root` 的 `z-index: 12` 高于 `#ui` 的 `10`，齿轮位于标题遮罩上方；`.menu-root` 本身 `pointer-events: none`，仅齿轮接收点击，因此点齿轮不会穿透触发“开始游戏”。

**验证**：`npm run test:menu` 新增标题页步骤，结果为齿轮可见、设置面板可见、`screen === 'title'`、`started === false`。截图 `tools/shots/menu-settings-title.png`。

### 6.2 版本标识

- `package.json`：`0.2.0` → `0.2.1`。
- `src/ui/menu.ts`：设置页版本行改为 `v0.2.1 · THREE r186`。

### 6.3 HUD 适配测试加固

**问题**：旧测试在同一页面从 430px 连续缩到 390px 再测量，移动端模拟下会受到字体缩放/重排影响，曾产生一次 390px 假失败。

**修改**：`tools/check-hud-fit.mjs`

- 每个视口重新加载页面并重新进入跑局，避免 resize 残留；
- 视口列表增加 `360 × 800`；
- 继续注入最长显示值：`9999 m`、`99999`、`9999`；
- 继续检查进度牌、分数币、金币币、提示条之间的间距与右边缘保护。

**结果**：430 / 390 / 360 / 320 全部 `fits: true`，金币牌到右边缘分别为 25 / 15 / 18 / 15 px。

### 6.4 文档建立

新增：

- `docs/migration/MIGRATION_CHANGELOG.md`（本文件）
- `docs/migration/CODEX_HANDOFF.md`
- `docs/ui/UI_SPEC.md`

---

## 7. v0.2.0 修改明细（历史）

### 7.1 引入并落实的两个 GitHub UI 技能

来源（仅作为设计方法参考，未作为项目 Skill 安装）：

- `https://github.com/majidmanzarpour/threejs-game-skills`
  - `skills/threejs-game-ui-designer/SKILL.md`
  - `skills/threejs-game-ui-designer/references/ui-patterns.md`
- `https://github.com/guiguiyan930-source/game-ui-design-workflow`
  - `skills/game-ui-workflow/SKILL.md`
  - `skills/game-ui-specification/SKILL.md`

落实的审计原则：

- 先建立状态清单，再定义布局与反馈；
- HUD 分区：生存/进度信息优先，分数与货币次之，操作提示短暂出现；
- 数字使用固定最小宽度与等宽数字，避免跳动；
- 触控目标不小于 44px；
- 尊重安全区；
- 处理 `pointercancel`、失焦、切后台；
- 单一数据源，状态由 JS 驱动而不是复制 DOM 状态；
- 结算信息用“有世界观归属的清单”呈现，而不是通用数据卡片；
- 没有世界观依据时不使用编号标签；
- 组件需要有默认、聚焦、按下、选中、禁用（如适用）状态。

### 7.2 结算界面清单化

- `src/ui/hud.ts`：结算统计从通用卡片网格改为货运清单（DIST / COINS / BEST），保留总分主视觉。
- `src/style.css`：新增 `.manifest-row`、`.manifest-best`，使用虚线分隔、等宽数字与珊瑚色盖章式最佳行。

### 7.3 HUD 数字稳定与提示条重做

- `src/style.css`
  - 距离、分数、金币设置 `min-width` 与 `tabular-nums`，数字变化不挤压布局；
  - 操作提示从胶囊改为左侧黄色书签边的票券条，降低“通用胶囊按钮”感；
  - 提示条轻微旋转，贴合货运标签语言。

### 7.4 窄屏 HUD 断点

- `src/style.css` 新增 `max-width: 380px` 与 `max-width: 340px` 断点：
  - 缩小 HUD 字号、内边距、间距与金币图标；
  - 320px 宽度下仍保证三块信息不重叠、不越界。
- 另设 `max-height: 780px`，压缩选角页标题、隐藏标语、收紧技能说明，给按钮留空间。

### 7.5 设置触控区与文本对比度

- `src/style.css`
  - 分段按钮 `min-width: 48px; min-height: 44px;`；
  - 提高设置说明、版本行、结算清单辅助文本的对比度；
  - 保留齿轮 50 × 50、返回按钮 44px 高、主按钮 60–68px 高。

### 7.6 设置持久化验证

- `tools/test-menu.mjs`：返回大厅后打开设置，选择「流畅」「减弱」，检查 localStorage，再刷新页面确认设置恢复。
- 存储键：`dandan_ui_settings_v1`。
- 画面质量当前仅改变渲染像素比：高清 = `min(devicePixelRatio, 2)`，流畅 = `min(devicePixelRatio, 1.35)`；不是完整画质分级。

### 7.7 输入取消兜底

- `src/game/input.ts`：增加窗口 `blur` 与 `visibilitychange` 处理，丢失焦点/切后台时清空当前指针与手势方向，防止回来后卡在滑动手势。
- `dispose()` 同步移除监听。

### 7.8 过场首帧兜底

- `src/ui/hud.ts`：`beginCutscene()` 先移除 `hidden`，强制读取一次 `offsetWidth`，再添加 `on`；即使首帧被丢弃或派发延迟，遮罩也能进入全黑状态。
- 说明：SwiftShader 无头截图在 120ms 时仍可能读到 `opacity: 0`，这是截图时机问题，不是 DOM 未触发。该版过场为黑屏占位；v0.5.0 已由 `OpeningDirector` 替换。

### 7.9 菜单测试扩展

- `tools/test-menu.mjs` 覆盖：标题 → 设置 → 关闭 → 开始 → 大厅 → 选角（氮氮 → 氧氧 → 滑动到氢氢）→ 技能切换 → 设置 → 过场 → 跑局 → 结算 → 返回大厅 → 设置持久化 → 刷新恢复。

---

## 8. v0.1.0 迁移基线（历史）

这一版建立 Three.js 可玩工程，保留 Unity 玩法与路线规则。

### 8.1 工程与依赖

- Vite 7 + TypeScript 5.9 strict + Three.js r186；
- `three` 为唯一运行时依赖；
- 开发服务器固定 `127.0.0.1:5176`；
- 构建产物输出 `dist/`（本地，已忽略）。

### 8.2 规则导出与单一事实源

- 从 Unity 场景 `Assets/Scenes/Main.unity` 导出运行参数到 `src/config/unity-rules.json`；
- `src/config/rules.ts` 负责类型化读取，导出 `GAME`、`ROUTE`、`PLAYER`、`CAMERA`、`SPAWNER`、`MENU`、`OPENING`、`OPENING_CAMERA`；
- 规则值未在 Web 侧重写或“调优”。

### 8.3 路线与场景流式加载

- `src/game/route.ts`：按 Unity 的模块长度、前瞻、保留、弯道与走廊/大厅切换规则推进；
- `src/render/architecture.ts`：走廊与大厅 GLB 的流式实例、回收与重置；
- `src/render/curved-world.ts`：通过 `onBeforeCompile` 在原材质上注入曲面顶点变换；
- `src/render/corridor.ts`、`src/render/halls.ts`：场景模块与材质处理；
- `public/assets/architecture/corridor.glb`、`halls.glb` 及对应 `.meta.json`、`.bounds.json`。

### 8.4 跑酷玩法

- `src/game/session.ts`：速度阶梯、距离、分数、金币、最佳分与 localStorage；
- `src/game/runner.ts`：三车道、跳跃/二段跳、滑铲/翻滚、缓冲与碰撞；
- `src/game/spawner.ts`：障碍与金币的生成、组合、回收与难度爬升；
- `src/game/model.ts`：运行时实体数据；
- `src/game/input.ts`：键盘与触屏手势；
- `src/game/run-camera.ts`：跟随、过弯、跳跃跟随、选角镜头与减弱动态模式。

### 8.5 世界表现

- `src/render/game-visuals.ts`：障碍、金币等实体的可视化同步；
- `src/render/props.ts`：程序化道具/障碍基础形状；
- `src/render/lighting.ts`：场景灯光与环境；
- `src/render/runner-visual.ts`：程序化角色、跑跳滑动作与配色；
- `src/render/lobby-stage.ts`：三人向玻璃走廊投递包裹的大厅演出；
- `src/render/character-stage.ts`：选角舞台与角色切换。

### 8.6 界面层

- `src/ui/hud.ts`：加载、标题、跑局 HUD、结算、黑屏过场；
- `src/ui/menu.ts`：大厅、选角、技能清单、设置、转场擦除；
- `src/style.css`：复古波普/货运标签设计系统、半调标题、弹簧动效、响应式与减弱动态。

### 8.7 调试与验证工具

- `tools/test-menu.mjs`、`tools/test-gameplay.mjs`、`tools/check-lobby-run.mjs`、`tools/check-hud-fit.mjs`；
- `tools/check_editor.ps1`、`tools/find_tuanjie.ps1`、`tools/log_filter.ps1`、`tools/log_errors.ps1` 等 Unity 审计辅助脚本；
- `tools/*diag*`、`tools/shot*.mjs`、`tools/probe-throw.mjs` 等为研究/诊断脚本，不属于产品构建。

---

## 9. 工程目录

### 9.1 运行时代码

| 路径 | 作用 | 状态 |
| --- | --- | --- |
| `src/main.ts` | 入口；按 `?viewer=route` 切换路线查看器 | 已实现 |
| `src/game/game-app.ts` | 应用装配、启动、状态机、主循环、标题 10s 低功耗、调试接口 | 已实现 |
| `src/game/session.ts` | 局内速度/距离/分数/金币/最佳分 | 已实现 |
| `src/game/runner.ts` | 玩家状态与操作 | 已实现 |
| `src/game/input.ts` | 键盘、触屏滑动、取消与失焦兜底 | 已实现 |
| `src/game/route.ts` | 路线推进与弯道/走廊/大厅规则 | 已实现，规则冻结 |
| `src/game/spawner.ts` | 障碍/金币生成与组合 | 已实现，规则冻结 |
| `src/game/model.ts` | 局内实体容器 | 已实现 |
| `src/game/opening.ts` | 开场分镜：黑屏、总览、发射近景、窗口切镜、回到跟随 | v0.5.0 已实现；窗口镜头未验收 |
| `src/game/run-camera.ts` | 跑局、大厅、选角镜头；attract 漂移与定格冲击 | 已实现 |
| `src/config/unity-rules.json` | Unity 参数导出，单一事实源 | 已导出，冻结 |
| `src/config/rules.ts` | 参数类型与读取 | 已实现 |
| `src/config/characters.ts` | 三名角色定义、技能文案、配色 | 已定名氮氮 / 鲁鲁 / 特特 |
| `src/config/menu.ts` | 菜单舞台与投递参数 | 已实现 |
| `src/render/architecture.ts` | 建筑 GLB 流式加载与回收 | 已实现 |
| `src/render/corridor.ts` | 走廊模块 | 已实现 |
| `src/render/halls.ts` | 大厅模块 | 已实现 |
| `src/render/curved-world.ts` | 曲面世界着色器注入 | 已实现 |
| `src/render/coords.ts` | Unity/Three.js 坐标与角度换算 | 已实现 |
| `src/render/lighting.ts` | 屏幕印天空、灯光与环境 | 已实现 |
| `src/render/screenprint.ts` | 半调网点、墨线、套印偏移、纸纹与暗角后处理 | 已实现 |
| `src/render/props.ts` | 程序化道具/障碍 | 占位 |
| `src/render/game-visuals.ts` | 局内实体可视化 | 已实现 |
| `src/render/character-assets.ts` | 三角色原生数据 + 菜单 GLB 预加载、包围盒与骨架复制 | 已实现 |
| `src/render/native-character.ts` | 原生层级/蒙皮/片段/材质还原与加载 | 已实现 |
| `src/render/runner-visual.ts` | 原生 / 菜单角色、印刷材质、跑跳翻滚/投递动作、选角面向校准 | 已实现；体态与表情待补 |
| `src/render/lobby-stage.ts` | 大厅三人投递、抛物线与拖影；选角队友模糊站位；背板挂载/揭示/定格 | 已实现；正式演出待迭代 |
| `src/render/select-backdrop.ts` | 六层双色半调放射背板（`rays/orbit/splatPrimary/splatSecondary/burst/shards`）、换人剥离与定格冲击环 | 已实现 |
| `src/ui/hud.ts` | 加载 / attract 标题（纯点击）/ v0.9 破框印刷 HUD（三层数字 + 泼溅背衬）/ 撕裂海报结算 / 过场；弹簧按压接入 | 已实现 |
| `src/ui/menu.ts` | 大厅 / 选角 / 设置对话框 / 声音总开关 / 揭示与退场 / 单槽方向队列 / CTA 箭头与计数器破框 | 已实现 |
| `src/ui/splat-field.ts` | 标题与大厅标题的确定性油墨喷溅场 | 已实现 |
| `src/ui/splat-field.ts` | 标题/大厅共用确定性油墨喷溅 SVG | 已实现 |
| `src/ui/spring-press.ts` | REA/INKWAVE 风格按压弹簧与减弱动态守卫 | 已实现 |
| `src/ui-preview/main.ts` | 独立纯 UI 状态机、模拟会话、URL 参数、`__dandanUi` | 已实现 |
| `src/ui-preview/ui-preview.css` | CSS 货运舞台、模式切换、减弱动态 | 已实现 |
| `src/style.css` | 设计系统、动效、响应式、无障碍状态 | 已实现 |
| `src/debug/route-viewer.ts` | 路线调试查看器（非产品主流程） | 工具 |

### 9.2 资产

| 路径 | 内容 | 说明 |
| --- | --- | --- |
| `public/assets/fidelity/characters/*.json` | 三角色原生层级、蒙皮、片段与材质描述 | 跑局运行时数据；`nannan` 约 3.73 MB、`lulu` 约 2.26 MB、`tete` 约 2.75 MB |
| `public/assets/fidelity/characters/animation-data.bin` | 三角色共享动画 Float32 载荷 | 约 18.04 MB；三份 JSON 共享一次 fetch |
| `public/assets/fidelity/characters/textures/` | 原生材质贴图 | 由 JSON 引用；原 UV / 图片字节 |
| `public/assets/characters/nannan-menu.glb` | 氮氮原生菜单角色 + 菜单姿态 | 约 0.71 MB；大厅/选角运行时 |
| `public/assets/characters/lulu-menu.glb` | 鲁鲁原生菜单角色 + 菜单姿态 | 约 0.89 MB |
| `public/assets/characters/tete-menu.glb` | 特特原生菜单角色 + 菜单姿态 | 约 0.73 MB；源 prefab 名为 `TeteTemporary` |
| `public/assets/characters/nannan-opening.glb` | 开场卡通片段来源 | 约 0.15 MB；retarget 到跑局骨架 |
| `public/assets/characters/nannan.glb` | v0.4 跑局 GLB | 1.10 MB；保留追溯，当前跑局不作为运行时加载 |
| `public/assets/characters/lulu.glb` | v0.4 跑局 GLB | 1.27 MB；保留追溯 |
| `public/assets/characters/tete.glb` | v0.4 跑局 GLB（临时绿装） | 1.11 MB；保留追溯，不代表正式设定 |
| `public/assets/architecture/corridor.glb` | 走廊建筑 | Unity 导出后优化，约 3.95 MB |
| `public/assets/architecture/halls.glb` | 大厅建筑 | Unity 导出后优化，约 8.04 MB |
| `public/assets/architecture/*.meta.json` | 模块元数据 | 与 GLB 配套 |
| `public/assets/architecture/*.bounds.json` | 包围盒 | 与 GLB 配套 |
| `public/assets/fonts/SmileySans-Title-Subset.woff2` | 大标题中文字体子集（`氮/快/跑`） | v0.7.1 替换 `ZCOOLQingKe-Subset.woff2`；Smiley Sans Oblique v2.0.1，仅 3 字形，1,188 bytes，用于 `--font-title` 回退 |
| `public/assets/fonts/HYZhuZiMuTouRen-Title-Subset.woff2` | 大标题首选中文字体子集（`氮/快/跑/鲁/特`） | 汉仪铸字木头人 W，约 1.3 KB；**商业字体，公开部署前必须取得网页嵌入/分发授权，不得单独分发文件** |
| `public/assets/fonts/TitanOne-latin.woff2` | 展示字体（选角英文名） | `--font-display` |
| `public/assets/fonts/Rubik-latin.woff2`、`ZCOOLKuaiLe-Regular.ttf`、`LuckiestGuy-Regular.ttf` | 正文 / 中文趣味字体 / 备用展示字体 | `--font-copy`、`--font-cn` 等 |
| `tools/fbx-pipeline/` | Blender 导出脚本、源 FBX 探针报告、1024 贴图 | 只读源工程；研究/生产转换工具 |
| `tools/backup-glb/` | 早期 GLB 备份 | 研究用 |
| `tools/optimized/`、`tools/patched-glb/` | 优化/法线修补中间产物 | 研究用 |

> 资产权属：角色原始网格/贴图来自用户 Unity 工程；建筑贴图/模型来自用户提供的 Unity 工程与《三角洲行动》参考流程。按导出说明，第三方参考资产仅可用于学习与非商业验证，**发布前必须替换为有授权的正式资产**。详见第 12 节。

### 9.3 工具与测试

| 路径 | 作用 |
| --- | --- |
| `tools/test-menu.mjs` | 全菜单流、标题设置、设置持久化 |
| `tools/test-gameplay.mjs` | 跑局、车道、跳跃、翻滚、金币、结算、重试 |
| `tools/check-lobby-run.mjs` | 大厅到跑局的衔接检查 |
| `tools/check-hud-fit.mjs` | 430/390/360/320 最长值 HUD 适配 + v0.9 破框越界量断言 |
| `tools/test-ui-only.mjs` | 纯 UI 入口全流程、无 3D 资源、控制台错误与三档适配（`npm run test:ui`） |
| `tools/contact-sheet.mjs` | 大厅投递多帧接触表，检查轨迹与构图 |
| `tools/fbx-pipeline/` | Blender 角色/动作导出、源 FBX 探针与 1024 贴图预处理 |
| `tools/unity-editor-scripts/` | 从源工程归档的 4 个迁移辅助脚本与 `manifest.txt`（仅留档，不在构建中） |
| `tools/glb-json.mjs`、`tools/glb-extract.mjs` | GLB 结构/贴图检查 |
| `tools/optimize-glb.mjs` | Meshopt 优化 |
| `tools/patch-glb-normals.mjs`、`tools/make-corrected-normals.mjs` | 法线修复实验 |
| `tools/diag-*.mjs`、`tools/shot*.mjs`、`tools/probe-throw.mjs` | 诊断/截图，仅研究用 |
| `tools/unity-*.log`、`tools/unity-audit.txt` | Unity 导出审计本地日志；可能含敏感信息，**不得公开分发** |

### 9.4 文档与构建

| 路径 | 作用 |
| --- | --- |
| `docs/migration/MIGRATION_CHANGELOG.md` | 本文件，修改台账 |
| `docs/migration/CODEX_HANDOFF.md` | 工程交接、命令、架构、调试、风险 |
| `docs/migration/CODEX_TAKEOVER_20261026.md` | 原工程高保真接管记录、验证报告与源工程检查点 |
| `docs/ui/UI_SPEC.md` | UI 技能来源、界面状态、布局、响应式与已知缺口 |
| `index.html` | 正式游戏入口；移动端 viewport、主题色、内联 favicon |
| `ui.html` | 纯 UI 设计入口；同样的移动端约定 |
| `vite.config.ts` | 开发端口 5176；多页构建 `index.html` + `ui.html` |
| `tsconfig.json` | strict TypeScript |
| `package.json` / `package-lock.json` | 依赖与脚本 |
| `.gitignore` | 忽略 `node_modules/`、`dist/`、日志、`tools/shots/`、`public/assets/unity-export/` |

---

## 10. 不可更改的玩法基线

完整值以 `src/config/unity-rules.json` 为准；下表用于快速核对。任何一项要改，必须先得到用户明确批准，并同步 Unity 源工程，不能在 Web 端单方面“优化”。

### 10.1 局内成长

| 参数 | 值 |
| --- | --- |
| `baseSpeed` | 13 |
| `maxSpeed` | 22 |
| `speedIncreasePerStep` | 0.5 |
| `speedIncreaseInterval` | 15 s |
| `pointsPerMeter` | 1 |
| `pointsPerCoin` | 10 |

### 10.2 路线/循环/曲面

| 参数 | 值 |
| --- | --- |
| `moduleLength` | 28.5 |
| `visibleAhead` | 144 |
| `contentPrepareAhead` | 240 |
| `retainedBehind` | 60 |
| `curvature` | 0.004 |
| `straightNearDistance` | 12 |
| `minimumCorridorDistance` | 1000 |
| `maximumCorridorDistance` | 1500 |
| `nativeTransitionLength` | 8 |
| `exitReactionSeconds` | 0.35 |
| `hallUniformScale` | 2.13724065 |
| `openingHallUniformScale` | 1 |
| `openingCorridorSide` | 0 |
| `matchedLoopHallWidth` | true |
| `useLegacyStraightCorridors` | true |
| `leftCorridorTail` / `rightCorridorTail` | 0 / 0 |
| `leftEntryHead` / `rightEntryHead` | 0 / 0 |
| `leftEntryGateDistance` | 22.93832 |
| `rightEntryGateDistance` | 34.10621 |

### 10.3 玩家手感

| 参数 | 值 |
| --- | --- |
| `laneX` | -2.2 / 0 / 2.2 |
| `laneChangeTime` | 0.1 |
| `laneInputBufferTime` | 0.16 |
| `jumpInputBufferTime` | 0.1 |
| `jumpSpeed` | 14.25 |
| `gravity` | -39 |
| `doubleJumpMultiplier` | 0.5 |
| `maxJumpHeight` | 2.9 |
| `fastFallSpeed` | 24 |
| `swipeThreshold` | 28 |
| `slideDuration` | 0.65 |
| `minimumRollDistance` | 8.5 |
| `diveDuration` | 0.12 |
| `proneSlideDistance` | 4.5 |
| `recoveryRollDuration` | 0.36 |
| `curlDuration` | 0.12 |
| `standUpDuration` | 0.16 |
| `normalHeight` | 2 |
| `slideHeight` | 1.3 |

### 10.4 障碍/金币关键值

| 参数 | 值 |
| --- | --- |
| `firstObstacleDistance` | 35 |
| `spawnAhead` | 45 |
| `obstacleLifetime` | 20 |
| `coinSpacing` | 2.8 |
| `coinHeight` | 0.7 |
| `coinDiameter` | 0.82 |
| `coinObstacleClearance` | 4.5 |
| `highUnlockDistance` | 80 |
| `dodgeUnlockDistance` | 100 |
| `rackUnlockDistance` | 120 |
| `fullUnlockDistance` | 180 |
| `difficultyRampSeconds` | 150 |

### 10.5 相机关键值

| 参数 | 值 |
| --- | --- |
| `offset` | [0, 3.9, 7.6] |
| `runLookHeight` | 2.65 |
| `runFieldOfView` | 64 |
| `lateralFollowWeight` | 0.45 |
| `laneCameraResponse` | 0.22 |
| `turnResponse` | 0.12 |
| `smooth` | 0.1 |
| `jumpFollowWeight` | 0.1 |
| `hallFieldOfView` | 75 |

---

## 11. 验证记录

最后更新：2026-10-30（v0.13.0）。命令均在 `G:\氮氮快跑-Web` 执行。**v0.13.0 全量回归退出码全 0，原始输出 `tools/regression-v0130-*.log`；下表 v0.12.1 / v0.10.2 行保留为历史证据。**

**v0.13.0 全量回归（2026-10-30，无头 Chrome + SwiftShader）：**

| 项目 | 命令 | 结果 | 说明 |
| --- | --- | --- | --- |
| 类型检查 | `npm run typecheck` | 通过 | TypeScript strict；含 `ui-preview` |
| 生产构建 | `npm run build` | 通过 | 双入口；`main` JS 1,126.46 kB（gzip 301.53 kB），`menu` JS 58.00 kB（gzip 16.39 kB），`menu` CSS 114.46 kB（gzip 22.89 kB），`ui` JS 5.46 kB（gzip 2.13 kB），`ui` CSS 8.47 kB（gzip 2.35 kB）；仍有 >500 kB chunk 警告 |
| 菜单全流程 | `npm run test:menu` | 通过 | 标题角色可见（`actorsVisible=true`）、`blur(76px)`（断言 ≥68）、`::before/::after` 径向层、`a` 不离开标题、idle `backdrop-filter:none` + `#scene blur`；home 往返角色仍可见；选角三人与脱离混合 `progress 0.321`；`statDom` 为 `JUMP 跳跃 82` / `ROLL 翻滚 68`；开场、跑局、结算、返回大厅、单槽队列、设置持久化通过；0 pageerror，6 条既有根轨道 warning |
| HUD 适配 | `npm run test:hudfit` | 通过 | 430/390/360/320 四档 `fits:true`；最长值 `99999 / 9999m / 9999`；字号 55.04/49.92/48/48、37.84/34.32/34/34、38.7/35.1/34/34；Titan One、哈弗币、18×18 `contain`、金币板 128/118px、越界/标签/触控断言全 true |
| 暂停流程 | `npm run test:pause` | 通过 | `PAUSE_TEST_OK {"heldDistance":31.8,"resumedDistance":36.1,"afterRestart":4.3,"errors":0}` |
| 玩法回归 | `npm run test:gameplay` | 通过 | 与既有基线一致（`best 84`）；未改规则/碰撞/手感 |
| 金币组 | `npm run test:coins` | 通过 | 种子 17 / 7331 / 90210 各约 3000m；`coinsPer100m` 22.36 / 23 / 19.93；`holeCount 0`、`leadInCount 0`、`violationCount 0`；`COIN_TEST_OK` |
| 车道对齐 | `npm run test:lanes` | 通过 | 总裁厅 `start 1225.5 / length 143.6`；32 个实体（23 金币 / 9 障碍），横向/纵向/高度误差 0 |
| 大厅投递 | `npm run test:lobby` | 通过 | 三人菜单 GLB、喷漆罐飞行/残影、大厅→跑局衔接与 HUD |
| 纯 UI 流程 | `npm run test:ui` | 通过 | `UI_TEST_OK`，`v0.13.0 · PERSONA HUD`，`canvas:false`、0 个 3D 资源请求、0 控制台错误；430/390/360 `fits:true`（430 封面键 372,758→418,804）；home 往返标题页通过 |

- 证据截图：`tools/shots/title-attract.png`、`title-attract-idle.png`、`title-return.png`、`v013-430-title.png`、`v013-430-leaving.png`、`v013-select-430/390/320/desktop.png`、`v013-select-*-exit.png`、`v013-game-select-430.png`、`v013-game-select-exit-430.png`；日志 `tools/regression-v0130-*.log`。
- **不能据此宣称完成**：以上均为无头浏览器与截图审查，不是物理 iPhone、真实触控手感、76px blur / SVG 滤镜真机帧率与发热、DPR 3 圆环/描边清晰度、视觉商业品质或发布授权验收。

**v0.12.1 历史表（2026-10-30）：**

| 项目 | 命令 | 结果 | 说明 |
| --- | --- | --- | --- |
| 类型检查 / 构建 | `npm run typecheck` / `build` | 通过（v0.12.1） | `main` JS 1,126.46 kB（gzip 301.53 kB），`menu` JS 50.02 kB（gzip 14.42 kB），`menu` CSS 102.93 kB（gzip 20.93 kB） |
| 菜单全流程 | `npm run test:menu` | 通过（v0.12.1） | 标题空场（`actorsVisible=false`）、`blur(56px)`、idle `blur(36px)`；home 往返；0 pageerror，6 条根轨道 warning |
| HUD / 暂停 / 玩法 | `test:hudfit` / `test:pause` / `test:gameplay` | 通过（v0.12.1） | 四档 `fits:true`；`PAUSE_TEST_OK {"heldDistance":44.3,"resumedDistance":48.6,"afterRestart":4.3,"errors":0}`；`best 82` |
| 金币 / 车道 / 大厅 / UI | `test:coins` / `test:lanes` / `test:lobby` / `test:ui` | 通过（v0.12.1） | 561 / 579 / 541 枚；28 实体、误差 0；`UI_TEST_OK`、`v0.12.1`、三档 `fits:true` |

- **v0.12.1 不能据此宣称完成**：以上均为无头浏览器与截图审查，不是物理 iPhone、真实触控手感、56px blur 真机帧率/发热、视觉商业品质或发布授权验收。

**v0.10.2 历史表（2026-10-29）：**

| 项目 | 命令 | 结果 | 说明 |
| --- | --- | --- | --- |
| 类型检查 | `npm run typecheck` | 通过（v0.10.2） | TypeScript 5.9 strict；含 `ui-preview`；2026-10-29 全量回归首项 |
| 生产构建 | `npm run build` | 通过（v0.10.2） | Vite 7.3.7；双入口；`main` JS 945.70 kB（gzip 254.51 kB），`menu` JS 49.51 kB（gzip 14.31 kB），`menu` CSS 102.69 kB（gzip 20.88 kB），`ui` JS 5.45 kB（gzip 2.12 kB），`ui` CSS 8.48 kB（gzip 2.38 kB）；仍有 >500 kB chunk 警告 |
| 菜单全流程 | `npm run test:menu` | 通过（v0.10.2） | 标题 → 大厅 → 选角氮氮→鲁鲁→特特（箭头 + 滑动；按真实站位）→ 脱离混合断言 → 设置 → 开场 → 跑局 → 结算（opacity 1 / cardOpacity 1）→ 返回大厅 → 连点单槽队列 → 设置持久化；无 pageerror |
| 暂停流程 | `npm run test:pause` | 通过（v0.10.2） | `PAUSE_TEST_OK {"heldDistance":37,"resumedDistance":41.3,"afterRestart":0,"errors":0}`：暂停冻结距离、暂停中手势被忽略、3 拍倒计时仍冻结且 `.beat` 每拍重触发、恢复后继续、`blur` 自动暂停、`P` 切换、重开与返回大厅清理；浏览器错误 0。重开读数 0 是慢帧下首帧尚未推进，断言仍为 `< 40` |
| 金币组 | `npm run test:coins` | 通过（v0.10.2） | 种子 17 / 7331 / 90210 各 3000.6m：`violationCount 0`、`holeCount 0`、`leadInCount 0`；硬币 559 / 687 / 631，密度 18.63 / 22.90 / 21.03 每 100m，普通组最长 8 枚；`COIN_TEST_OK` |
| 车道对齐 | `npm run test:lanes` | 通过（v0.10.2） | 总裁厅 `start 1482 / length 143.6`；40 个实体（30 金币 / 10 障碍），`maxLateralError 0`、`maxAlongError 0`、`maxHeightError 0` |
| 纯 UI 流程 | `npm run test:ui` | 通过（v0.10.2） | 以 `?screen=title` 起始；版本 `v0.10.2 · PERSONA HUD`；暂停/倒计时/恢复；`canvas:false`；0 个 `three`/`.glb`/`.gltf` 请求；0 控制台错误；430/390/360 全部 `fits:true`；`UI_TEST_OK` |
| HUD 适配 | `npm run test:hudfit` | 通过（v0.10.2） | 430/390/360/320 四档独立加载，最长值全部 `fits:true`；430 金币左越界 75px、数字右缘缩进 33px；哈弗币章 24×22 在 78×27 标签内、标签在 79×60 墨块内；`iconInTag / iconBesideCopy / tagOnPlate` 四档全 true |
| 玩法回归 | `npm run test:gameplay` | 通过（v0.10.2） | 与 v0.6.0 相同的玩法断言（`best 85`）；本轮未改规则、碰撞或手感 |
| 大厅投递 | `npm run test:lobby` | 通过（v0.10.2） | 三人菜单 GLB、喷漆罐飞行/残影、大厅→跑局衔接与 HUD |
| 物理 iPhone | 未执行 | 未验收 | 需要真机验证安全区、暂停键拇指可达性、海报/倒计时 DPR 3 可读性、blur/半调/破框数字的性能、后台自动暂停真实时机与发热 |
| 视觉品质 | 人工截图审查 | 未验收 | 自动测试不代表商业品质验收；大厅入口/地图色彩、远景仍不合格；哈弗币源图授权未确认 |

**v0.10.2 关键实测数据（2026-10-29）：**

- 金币组（`test:coins`）：种子 17 / 7331 / 90210，各步进 3000.6 / 3000.5 / 3000.6m；`coinsPer100m` 18.63 / 22.90 / 21.03；`groupsChecked` 1231 / 1491 / 1343；三组障碍内金币、组中洞、贴障碍 lead-in 均为 0；普通组与含跳跃组最长连续分别为 8 / 10 枚。
- HUD 哈弗币（`test:hudfit`，430）：章 24×22（346,120→371,142），文案 37×17（373,123→409,140），标签 78×27（341,118→419,145），墨块 79×60（339,85→418,145）；数字右缘 385（距纸板右缘 33px），向左越界 **75px**（390 64 / 360 58 / 320 58）；`iconInTag / iconBesideCopy / tagOnPlate / fits` 四档全 true。
- 选角站位：屏幕顺序 lulu → nannan → tete；`test:menu` 方向键后为特特、滑动后为鲁鲁；三名角色 `selected/frozen` 状态与站位一致。
- 暂停：`heldDistance 37 → resumedDistance 41.3`、重开 0m（慢帧首帧）、0 浏览器错误。
- 纯 UI：`UI_TEST_OK`；`v0.10.2 · PERSONA HUD`；暂停键 / P / Escape / `visibilitychange` 冻结模拟距离，恢复走 3s 倒计时；不加载 Three.js/GLB，0 控制台错误。
- 构建：`main` 945.70 kB（gzip 254.51），`menu` JS 49.51 kB（gzip 14.31），`menu` CSS 102.69 kB（gzip 20.88），`ui` JS 5.45 kB（gzip 2.12），`ui` CSS 8.48 kB（gzip 2.38）。
- 证据截图：`tools/shots/coin-hud-430.png`、`coin-hud-430-zoom.png`、`coin-hud-320.png`、`coin-hud-320-zoom.png`。
- **不能据此宣称完成：** 以上均为无头浏览器与截图审查，不是物理 iPhone、真实触控手感、真机帧率/发热、视觉商业品质或发布授权验收。哈弗币源图为外部参考资产，公开部署前需替换或取得授权。

**v0.10.1 关键实测数据（2026-10-29，历史）：**

- 车道对齐（`test:lanes`）：总裁厅 `start 1026`、`length 143.6`；42 个实体（33 金币 / 9 障碍）在总裁厅前、厅内、厅后连续采样，横向/纵向/高度误差全部为 `0`。
- HUD 右列金币（`test:hudfit`）：430 圆章 20×20（392,89→413,109），在 59×59 墨块（359,85→418,145）内；数字右缘 385，距纸板右缘 33px；金币左越界 **95px**（390 84 / 360 78 / 320 78）；`iconInsideBody / iconClearValue / iconAboveTag / fits` 四档全 true。430 `side 145×136`、暂停键 53×53、`pauseToCoin 10px`、`stackToSide 99px` 不变。
- 暂停：`heldDistance 41.7 → resumedDistance 46.1`、重开 `4.3m`、0 浏览器错误；SwiftShader 约 1.5–2 fps，测试改用条件等待，避免固定延时落在同一帧。
- 城市绘制：9 个走廊模块合计 34 draw calls（关闭城市 25），约 34k 三角形；`corridor-skyline-surface` 每模块 1 call。
- 纯 UI：`UI_TEST_OK`；`v0.10.1 · PERSONA HUD`；暂停键 / P / Escape / `visibilitychange` 冻结模拟距离，恢复走 3s 倒计时；不加载 Three.js/GLB，0 控制台错误。
- 构建：`main` 945.86 kB（gzip 254.71），`menu` JS 48.04 kB（gzip 13.60），`menu` CSS 102.81 kB（gzip 20.89），`ui` JS 5.45 kB（gzip 2.12），`ui` CSS 8.48 kB（gzip 2.38）。
- 证据截图：`tools/shots/city/after-4.png`、`after-18.png`、`entry-30.png`、`tools/shots/corner/right-wide.jpg`、`tools/shots/junction/entry-inside.png`、`entry-mouth.png`、`tools/shots/v0100-pause/pause-430.png`、`tools/shots/v0101-hud-430.png`、`v0101-hud-coin-crop.png`。
- **不能据此宣称完成：** 以上均为无头浏览器与截图审查，不是物理 iPhone、真实触控手感、真机帧率/发热、视觉商业品质或发布授权验收。总裁厅 prefab 自带的米色近景墙与大厅入口灰白天花仍待视觉确认。

**v0.10.0 关键实测数据（2026-10-29，历史）：**

- HUD 双列（430）：`stack 162×159`（12,13→174,172），`side 145×136`（273,14→418,150）；背板 body 81 / 78 / 59px；字号 64.5 / 44.72 / 46.44px；分数与距离向右越界 144 / 91px，金币向左越界 **68px**、右缘留在板内 6px；暂停键 53×53、金币板 144×71、`pauseToCoin 10px`、`stackToSide 99px`。
- HUD 双列（390 / 360 / 320）：390 side 145×136、金币左越界 57px；360/320 side 137×129、暂停键 49×49、金币板 136×70、金币左越界 51px、`pauseToCoin 8px`、`stackToSide 60 / 20px`；360/320 字号触底 56 / 38 / 40px。
- 暂停：`heldDistance 46.1 → resumedDistance 50.4`（恢复只多走 4.3m）、暂停中横移与距离不变、倒计时 3→2→1 世界冻结；`blur` 后 `automatic=true`；重开 `4.3m`；返回大厅隐藏 overlay；0 浏览器错误。
- 纯 UI：`UI_TEST_OK`；`v0.10.0 · PERSONA HUD`；暂停键 / P / Escape / `visibilitychange` 冻结模拟距离，恢复走 3s 倒计时；不加载 Three.js/GLB，0 控制台错误。
- 构建：`main` 938.91 kB（gzip 252.30），`menu` JS 48.04 kB（gzip 13.60），`menu` CSS 102.81 kB（gzip 20.89），`ui` JS 5.45 kB（gzip 2.12），`ui` CSS 8.48 kB（gzip 2.38）。
- 截图：`tools/shots/v0100-pause/pause-430.png`、`pause-320.png`、`countdown-430.png`。
- **不能据此宣称完成：** 以上均为无头浏览器与截图审查，不是物理 iPhone、真实触控手感、真机帧率/发热、视觉商业品质或发布授权验收。

**v0.9.3 关键实测数据（2026-10-28，历史）：**

- 选角：三名角色在 430×932 与 320×568 均完成真实 3D 落地截图，无 pageerror、无横向溢出；背板 Plane 主尺寸 2.28m，射线使用确定性不规则尖端；特写距离 3.90/4.02/3.86m，计时与输入行为未改。
- 真实大厅/结算：430/390/360/320 四档均从 `#lobby-run` 进入跑局并触发结算，真实分数/距离/金币/最佳分正常；`scrollWidth === innerWidth`、`card.clientHeight === card.scrollHeight`；重试高度 67.3/66.6/66.2/57.2px，返回大厅均 46px。
- 长结算：430 档总分 `9,999,999` 字号 41.28px、数字高 41.31px；320 档 30.72px、高 30.74px，均单行；单位右缘在总分区内，卡片无滚动、无横向溢出。
- 纯 UI：`UI_TEST_OK`；版本 `v0.9.3 · PERSONA HUD`；430/390/360 `fits:true`；不加载 Three.js/GLB，0 控制台错误。
- 截图：`tools/shots/v093-select-{nannan,lulu,tete}-430/320.png`、`v093-{lobby,gameover}-430/390/360/320.png`（320 大厅沿用首轮同版截图）、`v093-gameover-long-430/320.png`、`v093-real-{lobby,gameover}-430/390/360/320.png`。
- **不能据此宣称完成：** 以上均为无头浏览器与截图审查，不是物理 iPhone、视觉商业品质或发布授权验收。

**v0.9.2 关键实测数据（2026-10-28，历史）：**

- HUD 背板包围盒（含 -1.2° 旋转）：430 分数 81px / 距离 78px / 金币 62px；320 同量级、全部 ≤84px。`tabsTiny=true`，背板不随视口放大。
- 字号：430 分数 64.5 / 距离 44.72 / 金币 46.44px；390 58.5 / 40.56 / 42.12px；360 与 320 触底 56 / 38 / 40px。`typeLarge=true`。
- 越界（value.right − body.right）：430 **144 / 91 / 96px**；390 124 / 76 / 84px；360 与 320 116 / 67 / 79px。`breakoutRightOk=true`、`onTab=true`、`valuesInsideViewport=true`、`tagClear=true`、`rowClear=true`、`order=true`、`fits=true`。
- HUD 整栈：430 stack 164×243（底缘 256px）；320 stack 141×243。三行依次为分数 86px / 距离 62px / 金币 70px（+6px 行距）。
- 结构：`.hud-plate-splat`、`.hud-score-slashes`、距离/金币角括号均已从 `src/ui/hud.ts` 与 `src/style.css` 移除；金币标签位于图标正下方（`left:1px; bottom:4px`）。
- 纯 UI：`UI_TEST_OK`；版本 `v0.9.2 · PERSONA HUD`；430/390/360 `fits:true`。
- 截图：`tools/shots/v092-hud-430/390/360/320.png`、同宽 `-long.png`（12,345 / 9,999m / 999）、`v092-hud-430-crop.png`、`v092-hud-320-crop.png`（顶部 300 CSS px、2× 放大）。
- **不能据此宣称完成：** 物理 iPhone 上的超大数字与窄背板比例、半调底印/伪镂空在 DPR 3 下的可读性、`Titan One` 缺失回退后的越界变化、超大数字与场景高光重叠时的对比度、安全区与真实 DPR 均未验收。

**v0.9.1 关键实测数据（2026-10-28，历史）：**

- HUD 越界（`test:hudfit`）：430 分数右越界 25px / 距离 21px / 金币 22px；390 24/22/22；360 24/22/22；320 24/22/22。所有值 `valuesInsideViewport=true`、`tagClear=true`、`order=true`、`fits=true`。
- HUD 包围盒：430 stack 168×217（14,15→182,232），score 板 166×85、distance 164×59、coin 165×64，hint 246×36；320 stack 144×215，score 板 142×84、distance 140×59、coin 142×63。
- 数字最高点：430 分数 bbox top 13px（含 -1.2° 旋转），比背衬顶高 9px；320 top 13px，比背衬顶高 10px。
- 主标题：`.wordmark-cn > span` 的 `text-shadow` 计算值只剩 2 段（`rgb(21,18,28) 10.02px 15.27px` + `rgb(217,255,67) 12.41px 18.61px`，95.46px 字号）；大厅标题为 2 段（`6.34px 9.73px` 墨 + `8.25px 13.03px` 角色色），无第三层色板。
- 结算：430 卡片 392×460（19,235→411,695），`scrollHeight 453 = clientHeight 453`；320 卡片 292×370（14,98→306,468），`scrollHeight 365 = clientHeight 365`；两档均无横向溢出（结构未改，沿用 v0.9.0）。
- 选角 320：`.select-dots` 计算值 `display:none`；拉丁名 bbox 71,404→249,448；CREW FILE 33,84→182,114；无重叠。
- 纯 UI：`UI_TEST_OK`；版本 `v0.9.1 · PERSONA HUD`；430/390/360 `fits:true`。
- 截图：`tools/shots/v091-title-430/360/320.png`、`v091-lobby-430/320.png`、`v091-hud-430/360/320.png`、`v091-letter.png`、`v091-settings-430.png`。
- **不能据此宣称完成：** 物理 iPhone 上的半调底印/紧凑数字/8px 英文标签可读性、`Titan One` 缺失回退后的越界变化、`drop-shadow` 在低端 GPU 的抗锯齿与性能、单层套色板在真实屏幕上的立体感、安全区与真实 DPR 均未验收。

**v0.9.0 关键实测数据（2026-10-28，历史）：**

- HUD 越界（`test:hudfit`）：430 分数右越界 54px / 距离 58px / 金币 63px；390 53/58/62；360 53/57/62；320 53/57/62。所有值 `valuesInsideViewport=true`、`tagClear=true`、`order=true`、`fits=true`。
- HUD 包围盒：430 stack 202×214（14,14→216,228），score 板 200×94、distance 198×53、coin 200×60，hint 246×36；320 stack 155×211，hint 246×36 可换行。
- 数字最高点：430 分数 bbox top 5px（含 -1.2° 旋转），CSS 布局 `top: 18px + safe`；320 分数 top 7px。
- 结算：430 卡片 392×460（19,235→411,695），`scrollHeight 453 = clientHeight 453`；320 卡片 292×370（14,98→306,468），`scrollHeight 365 = clientHeight 365`；两档均无横向溢出。
- 选角 320：`.select-dots` 计算值 `display:none`；拉丁名 bbox 71,404→249,448；CREW FILE 33,84→182,114；无重叠。
- 纯 UI：`UI_TEST_OK`；版本 `v0.9.0 · PERSONA HUD`；430/390/360 `fits:true`。
- 截图：`tools/shots/v090-hud-430/320.png`、`v090-gameover-430/320.png`、`v090-lobby-430/320.png`、`v090-select-430/320.png`、`v090-settings-430.png`。
- **不能据此宣称完成：** 物理 iPhone 上的半调底印/破框数字/8–9px 英文标签可读性、`Titan One` 缺失回退后的越界变化、`drop-shadow` 在低端 GPU 的抗锯齿与性能、安全区与真实 DPR 均未验收。

**v0.7.1 关键实测数据（2026-10-28，历史）：**

- 标题字体：`SmileySans-Title-Subset.woff2` 1,188 bytes；`document.fonts.check('16px "Smiley Sans"') === true`；标题 `clamp(76px, 25.6vw, 132px)`、大厅 `clamp(80px, 25vw, 128px)`；`font-synthesis: none`。
- 标题输入：`getComputedStyle` 字体匹配 `Smiley Sans`；`.start-halo` 与 `.start-alt` 均不存在；按 `a` 220ms 后 `debugState().screen` 仍为 `title`；点击整屏后进入 `lobby`。
- 10s 海报：`debugSettleTitle()` 后 `titleIdle=true`、`html.title-idle` 存在、`#scene` 的 `filter` 含 `blur`、`.start-blur` 的 `backdropFilter === 'none'`；点击开始后 `titleIdle=false` 且 class 移除。
- 选角队列：飞行中同步点两次 `#arrow-next`，`inputLocked=true`、`queuedShift=1`、`flying=true`，当前 `character` 只前进一人；落地后队列清空并再前进一人；全程没有中途改目标。
- 响应式：430/390/360/320 四档标题、大厅、选角独立加载，无横向溢出；320px 选角吐槽按既有断点隐藏。
- 截图：`tools/shots/r3-title.png`、`r3-title-idle.png`、`r3-lobby.png`、`r3-lobby-direct.png`、`r3-select-after-queue.png`，以及 `r3-*-390x844/360x800/320x568.png`。
- **不能据此宣称完成：** 真机 blur/半调/帧率/发热、10s 海报的实际省电幅度、Smiley Sans 真机观感与安全区均未验收。

**v0.7.0 关键实测数据（2026-10-28）：**

- 标题页：相机在 4 s 内由 `[19.453, 1.588, 0.165]` 漂移到 `[19.375, 1.607, 0.237]`；下方裁切区约 42% 像素发生变化，确认 attract 循环生效。标题组居中，`.start-blur` 为 34px 高斯模糊 + 三层压暗；点击退场 0.54s、DOM 560ms 后收起。
- 大厅：标题字号 `clamp(72px, 23vw, 118px)`；行动区纵向、宽度 `min(100vw - 104px, 344px)`；右下工具列声音/设置均 46 × 46，距右 12px、距底 16px + 安全区。430/390/360 三档均无横向溢出。
- 选角镜头：进选角 `1.12 s`、切人 `0.92 s`、返回 `0.78 s`；FOV `36°`；距离 `3.64 / 3.76 / 3.60 m`；姿态在 `0.86` 到位，镜头约晚 0.16s 停止；`revealStart 0.56` 触发 DOM + 背板。
- 背板：6 层、放射盘 2.72 m、角色主色 + 180° 互补色、20 个楔形；`rays` 约 42 s/圈、`orbit` 约 84 s/圈反向；距离/FOV 自适应缩放，显现到定格均不露方边；换人剥离 0.2s。
- 定格：镜头冲击 0.46s、油墨脉冲/髋部冲击环 0.52s；无边缘闪光；`setPrintFrozen`/`style2D` 冻结提升已关闭。
- 全流程：`test:menu` 滑动后角色为 `tete`；`test:ui` 输出 `UI_TEST_OK`；`test:hudfit` 四档 `fits:true`。
- 声音：`dandan_ui_settings_v1` 中新增 `sound` 字段，刷新后保持；**没有音频播放**，不能据此声称已实现静音。
- **不能据此宣称完成：** 真机 blur/半调/帧率/发热、选角面部受光、双色背板对比、360px 拉丁名与竖栏间距均未验收。

**v0.6.0 关键实测数据（2026-10-27，历史）：**

- 选角：进选角 `1.55 s`、切人 `1.36 s`；空间 `1 − (1 − t)^3.4`、姿态 `1 − (1 − t)^1.6`；三人站位与 yaw 未改；FOV `40°`，距离 `4.68 / 4.98 / 4.62 + 0.2 m`；定格头部误差 `0.0°`。
- 背板：11 层、`2.62 × 4.8 m`、后移 `0.58 m`，`field` 上抬 `0.46 m` 以在鲁鲁最远特写也保持满幅；`field` 不透明写深度，其余层透明不写深度；定格后全层 opacity `1`，无矩形边框或玻璃穿帮。
- 遮挡：`hall-NativeHallMobile` 在大厅 `visible:true` → 定格 `false` → 跑局 `true`；其他流式大厅未受影响。
- 菜单全流程：跑局 55 m / 55 分；结算与返回大厅正常；设置 `{"quality":"standard","motion":"reduced"}` 持久化；无 pageerror。
- 纯 UI：选角 `lulu`；跑局 20 m / 20 分；结算 22 分；版本 `v0.6.0 · INKWAVE SELECT`；3D 资源请求 0；控制台错误 0；三档 `fits:true`。
- 构建：`main` 927.23 kB（gzip 249.85 kB）；仍超过 Vite 500 kB 警告阈值。
- **不能据此宣称完成：** 冻结面部妆感、撕纸边缘、地图色彩、窗口镜头与真机表现仍待用户与真机验收。

**v0.5.0 关键实测数据（2026-10-27）：**

- 选角逐帧采样：动作时间约 `0 → 0.333 → 0.667 → 0.821 → 0.948 → 0.984` 后冻结；三角色定格时头部朝向误差均为 `0.0°`；`closeDistance = 4.2`、`focusDistance = 3.68`。
- 开场过场：无头 SwiftShader 下从点击开始到 `screen === 'run'` 约 `10.68 s`；结算遮罩在开场期间不再出现。
- 菜单全流程：跑局 78 m / 78 分；结算分数 `78`；返回大厅后设置仍为 `{"quality":"standard","motion":"reduced"}`；无 pageerror。
- 纯 UI：标题 `/ui.html?screen=title`；选角 `lulu`；跑局 19 m / 19 分；结算 22 分；版本标签 `v0.5.0 · UI DESIGN`；3D 资源请求 0；控制台错误 0。
- 构建：`main` 868.84 kB（gzip 231.18 kB）；Three.js 主包仍超过 Vite 500 kB 警告阈值。
- **不能据此宣称完成：** 无头 Chrome + SwiftShader 的截图与状态通过，不等于真实 iPhone 15 Pro Max 的画面、帧率、发热、加载与触控验收。

**v0.4.0 关键实测数据：**

- 菜单全流程：大厅默认 `nannan`；选角切 `lulu`；滑动到 `tete`；跑局角色 `tete`，HUD 名字「特特」；强制结算 6 分；返回大厅保持「特特」；设置持久化 `{"quality":"standard","motion":"reduced"}`；无 pageerror。
- 玩法回归：左滑 `lateral = 2.2`、右滑回中 `0`；二段跳 `feetY ≈ 2.10`；翻滚 `true`；金币 2 枚；结算 157 分 / 137m；重试后 5.96m / 5 分；最佳分 157。
- HUD 适配（最长值）：430 进度牌 `14–134`、右侧信息 `144–416`、金币牌距右边缘 `12px`；390 金币牌距右边缘 `15px`；360 `8px`；320 `14px`；全部 `fits: true`。
- 纯 UI：选角切到 `lulu`；模拟跑局距离持续增长；结算分数与 `#final-score` 一致；`canvas:false`、`threeResources:0`、`errors:[]`；430 选择按钮 `19–195 / 838–910`、开始按钮 `205–411 / 837–910`；390/360 均 `fits:true`。
- 大厅投递：日志可见 3 个 `runner` 与位于不同高度/距离的包裹对象，说明飞行阶段真实发生。
- 构建：详见上表；Three.js 主包 787.22 kB，仍超过 Vite 500 kB 警告阈值。
- 源工程：`Main.unity` 在 2026-10-26 两次复核中分别为 `a6ed4b97…`（mtime 2026-10-25 20:00）与 `bd2d55dc…`（mtime 2026-10-26 00:22），与 v0.3.0 基线 `9df584…` **不一致且仍在变动**。详见 §4.6。

**v0.3.0 关键实测数据（历史）：**

- 纯 UI 标题态：`{ screen: 'title', started: false, canvas: false }`，说明页面未创建 3D 画布。
- 纯 UI 全流程：大厅默认 `nannan`；选角切到 `yangyang`；设置 `{ quality: 'standard', motion: 'reduced' }`；返回大厅后设置保持；版本标签 `v0.3.0 · UI DESIGN`。
- 模拟跑局：`distance = 20`、`score = 20`、`coins = 0`；强制结算后 `score = 23`，`#final-score` 同为 `23`，`gameOver = true`。
- 资源请求：`threeResources = 0`，`errors = []`。
- 纯 UI 大厅适配（按钮包围盒均在视口内）：
  - 430 × 932：齿轮 `15–67`，选择 `19–838…910`，开始 `205–411 / 837–910`，`fits: true`；
  - 390 × 844：选择按钮底边 `821`、开始按钮底边 `822`，`fits: true`；
  - 360 × 800：选择按钮底边 `777`、开始按钮底边 `778`，`fits: true`。
- 源工程：`Main.unity` SHA256 与基线一致；`Assets/Editor` 已无 WebMigration 文件。

**v0.2.1 关键实测数据：**

- 标题设置：`gearHidden: false`、`settingsHidden: false`、`screen: 'title'`、`started: false`。
- 设置持久化：`{"quality":"standard","motion":"reduced"}`；刷新后激活「流畅」「减弱」，`pixelRatio = 1.35`。
- HUD 430px：金币牌右边缘 405，距屏幕右侧 25px。
- HUD 390px：金币牌右边缘 375，距右侧 15px。
- HUD 360px：金币牌右边缘 342，距右侧 18px。
- HUD 320px：进度牌 8–102，右侧信息 127–312，金币牌距右侧 15px。
- 玩法回归：左滑 `lateral = 2.2`，回中 `0`；二段跳最高 `feetY ≈ 2.87`；翻滚状态 `true`；碰撞结算 139 分、139m；重试后距离/分数清零；最佳分 139。
- 金币：本轮自动路径未拾取（0 枚）。历史轮次曾有拾取记录，但现有金币测试依赖随机路线与避障，不能作为确定性回归证据；后续应单独建立可控金币用例。

**无头截图说明：**

- SwiftShader 下 Three.js 首帧非常慢，CSS 过场/弹簧动画可能被拍到中间状态；
- `test-cutscene` 可在 120ms 时读到 `opacity: 0`，但 DOM 已是 `cutscene on`；
- 这些截图用于结构检查，不作为动效验收依据。

---

## 12. 占位内容与已知限制

### 12.1 必须替换的占位

| 项目 | 现状 | 交接要求 |
| --- | --- | --- |
| 特特正式设定 | 跑局已接原 `GameplayTete` 原生数据，菜单使用 `tete-menu.glb`；源 prefab 本名仍为 `TeteTemporary`，正式角色设定未确认 | 不覆盖源 prefab；正式设定到位后替换并复核菜单 / 跑局 |
| 角色专属动作 | 已改为各自原生动作与原生菜单姿态，不再三角色共享 Nannan clip；逐段差异仍未验收 | 按原工程逐段对照；未审查的候选动作不得接入 |
| 鲁鲁 / 特特动作差异 | 原生数据已分角色，但体态、表情与商业品质未验收 | 与用户确认角色化表演与表情素材 |
| 大厅 approved 动作 | `ApprovedActions/Menu*.prefab` 与 Kimodo 候选仍未接入；大厅使用原生菜单 GLB 的 `CorridorThrowLoop` / 选角姿态 | 需重定向、预览并由用户确认，不得直接覆盖 |
| 障碍模型 | 程序化近似形状（本轮未改） | 导出正式障碍 GLB 后替换 |
| 表情 | 随机回头吐舌已接原生网格 / 舌骨数据；选角吐舌为程序化校准；正式表情系统未做 | 用户已否决惊吓面部候选；正式表情等素材 |
| 过场 | `OpeningDirector` 已实现（黑屏→总览→发射→窗口→跟随，无头约 10.7 s）；窗口 / 玻璃栈道镜头灰白偏空，未验收 | 重做窗口镜头亮度与构图，真机核对时长与转场 |
| 音频/震动 | **只有持久化声音总开关**：`dandan_ui_settings_v1.sound` 可切换并跨刷新保存，同时写入 `data-sound`；**没有任何音频资源、播放或震动** | 接入音乐/音效时直接读取该开关；在此之前不得宣称“静音/声音可用” |
| 标题字体 | 当前使用汉仪铸字木头人 W 子集（氮/快/跑/鲁/特，约 1.3 KB；商业字体，**发布前必须确认网页授权**）；Smiley Sans Oblique 3 字形子集（1,188 bytes）仅作回退 | 改标题文案必须重新子集化；不得把字体文件单独分发；不要用 CSS 横向拉伸中文字 |
| 三角洲贴图优化 | 见 `tools/` 与建筑 GLB；未完成商业级材质重制 | 发布前必须替换授权资产 |
| screenprint 参数美术验收 | 默认网点/套印/纸纹已实现，尚未经用户或真机确认 | 截图对照后微调，不得以调参改变玩法 |

### 12.2 已知技术与体验缺口

- 未做物理 iPhone 测试；`env(safe-area-inset-*)` 已使用，但刘海/底部手势区需真机确认。
- 设置面板已是真正的对话框：`role="dialog"`、`aria-modal="true"`、`aria-labelledby`、背景 `inert`、手动 Tab 循环、`Escape` 关闭并归还焦点。剩余缺口：未用原生 `<dialog>`，读屏软件对 `inert` 的支持需真机复核。
- 标题页正常态 34px `backdrop-filter: blur()` + `saturate` + 三层压暗在 SwiftShader 下可用，但**移动端 GPU 成本、attract 循环的耗电与发热完全未测**；v0.7.1 的 10s 冻结只停止了 WebGL 帧并换静态 `blur(28px)`，实际省电/降温幅度仍需真机量化。低端机可能需要降级为 16–20px 或半透明底。
- 标题页只响应点击/轻触；`.start-tap` 虽为原生按钮、可 Tab 聚焦，但没有“跳到开始”的快捷入口，读屏用户是否容易发现未实测。10s 低功耗海报只存在于正式游戏，`/ui.html` 不实现。
- 选角输入锁为单槽队列：飞行中连点多次只保留最后一次方向，最多补一次切换；这是有意的体验取舍，不是丢输入 bug。
- 选角背板为运行时 1024² Canvas 生成的 6 层广告牌，每约 42s / 84s 各转一圈；真机上的半调摩尔纹、双色对比与长时间旋转耗电未验收。
- 选角定格**不做 2D 海报冻结**：`setPrintFrozen()` 与 `style2D` 在本版本保持 0，角色仍是原生 3D；如果后续恢复，需要重新评估与背板/描边的统一。
- 360px 宽下选角英文名 `DANDAN`（6 字母）与竖栏间距接近下限，真机需检查是否压字；`menu.css` 只有 4/5 字母分档，6 字母回落基础字号，未做逐名字体度量。
- 设置“画面质量”只控制渲染像素比，未控制阴影、材质分辨率、blur 降级或 screenprint 参数；后处理始终开启，真机 GPU/发热成本未测。
- 没有音频播放与触觉反馈；声音开关目前只是持久化状态。跑局暂停/恢复/后台自动暂停已在 v0.10.0 实现，但没有音频可暂停，也没有触觉提示。
- 没有 PWA/离线缓存；发布由外部服务器决定。
- 开场过场已接入 `OpeningDirector`，但窗口 / 玻璃栈道镜头偏灰白、内容偏空，追逐块为占位；真机时长与转场节奏未核对（#14）。
- 角色动作已改为各自原生数据与原生菜单姿态，不再共享 Nannan clip；但体态差异、表情与商业品质尚未验收。
- 特特跑局已接原 `GameplayTete`，菜单使用原生菜单 GLB；源 prefab 本身仍名 `TeteTemporary`，正式角色设定未确认。
- 地图整体色彩仍偏素，自然远景 / 海面、节点双楼、开局外楼隔离、端部封口 / 箱堆实例未完成（#9）。
- 原 Atlas 的 UV 重复 / 颜色 alpha 语义与 UV2、实体碰撞 / 连续障碍及倒塌刚体、原实时投影 / 动态模糊、完整菜单动作与镜头逐段对照仍未完成。
- 源工程在 v0.4.0 导出后发生外部漂移，2026-10-26 高保真接管又使用了新的检查点 `1D0456…`；任何单次 hash 都不能当作已冻结基线，集成前必须重新审计并由用户确认。
- 选角技能图标目前共享“二段跳/贴地翻滚”两枚；未做角色专属技能差异。
- 结算/选角文案中部分 tagline 为开发期撰写，待用户确认。
- 未做横屏适配；项目目标为竖屏。
- 纯 UI 版 `/ui.html` 使用 CSS 舞台与模拟数据，没有 3D 角色、地图、障碍与玩法；选角页以角色拉丁名大字水印代替角色模型，不能用于动作、镜头或场景品质验收。
- 纯 UI 版与正式游戏共用 `Hud` / `MenuUi` / `style.css` / `spring-press.ts`；修改共享 UI 必须同时跑 `test:menu` 与 `test:ui`，避免两个入口样式漂移。
- 纯 UI 演示跑局使用 14.2 m/s、每 2.4s 一枚金币、18s 自动结算的演示节奏，与真实玩法数值无关，不能据此调整规则；其暂停也只为 UI 样张，不驱动正式玩法。
- v0.10.0 HUD 是**双列构图**：左栈分数/距离为固定 58–78px 窄标签（包围盒 ≤84px），数字左对齐、56–66 / 38–45px、向右越界；右列暂停键（52/48px）+ 金币板（144/136px），金币数字右对齐、40–47px、向左越界 45–120px。`check-hud-fit.mjs` 的 `tabsTiny / typeLarge / onTab / rowClear / breakoutRightOk / breakoutLeftOk / sideOrder / pauseTap` 会同时拦截“背板变宽”“字号缩回”“数字浮离标签”“暂停压金币”“金币搬回左栈”和“越界出视口”。不要为了盒模型整齐把背板加宽、把数字缩小或把金币挪回左上。
- **跑局暂停的边界（v0.10.0）**：暂停由 `GameApp.runPause` 单一状态源驱动，`HUD` 只呈现；`pauseRun()` 必须同时停 `runner/session/spawner/architecture/lobby/camera` 并 `input.setEnabled(false)`，仅加 CSS 或只停角色都不算暂停。恢复必须先经过 3 拍 `countdown`，期间世界仍冻结；重开/返回/结算必须 `hidePause()` 并清除队列。音频尚未接入，暂停不处理 AudioContext。
- HUD 珊瑚泼溅、斜杠与角括号在 v0.9.2 **有意删除**，因为窄标签没有落点；不要以“装饰更丰富”为由恢复，除非同时重新设计背板结构并重跑 fit 断言。
- **主标题只允许一个偏移套色叠层。** 用户明确要求去掉多层色板副本，其余层次用粗描边承担；`text-shadow` 只保留墨边 + 单层套色板两段，不要恢复 v0.9.0 之前的青柠/钴蓝/墨四层堆叠或额外描边幽灵。
- HUD 数字依赖 `Titan One` → `Arial Black` → `Impact` 回退链；目标设备缺字时数字宽度与越界量会变化，当前只在测试机字体环境验证。
- 半调底印、伪镂空幽灵与单层套色 `text-shadow` 在低端 GPU/浏览器的抗锯齿、摩尔纹与可读性未验收；HUD 英文标签为 8px，在真实 DPR 下可能偏小。
- 暂停键进入右上后，v0.9.2 的“右上可能加暂停/连击”已变成事实；再新增右上元素必须重跑 `test:hudfit`，并检查 `sideOrder` 与金币板空间。
- 结算海报在 320 × 568 依赖 `≤360px` / `≤640px` 断点压缩；新增更多清单行会触发纵向滚动，需重新验收。
- 自动测试覆盖与视觉验收是两件事，不能把测试通过当作最终品质验收。

### 12.3 源工程安全约束

- 本 Web 工程不写回 `G:\氮氮快跑`；Unity `Main` 场景、源资产、源 FBX 不得覆盖。
- **基线已漂移，禁止再引用旧 hash 作为“当前一致”证据：**
  - v0.3.0 核验基线：`9df584a4f54d6d473fd96e5ea7e92396293a0fa65fbd0575755ea7c38ab49420`（mtime `2026-10-23 01:36:50`）；
  - 2026-10-26 复查：`a6ed4b97448a882238e3770beaf7f7abb90bc5da704947bbb18827ea6fb58311`（mtime `2026-10-25 20:00:19`），并出现 `Assets/ApprovedActions/` 与 `output/approved-actions-20261025/`；
  - 文档收尾再复查：`bd2d55dcc78c4a15ee059f26289cdebcfd8c1afb220df31a6018ea268b345c10`（mtime `2026-10-26 00:22:16`），说明源工程仍在被外部编辑，单次 hash 不能作为集成基线；
  - 2026-10-26 高保真接管检查点：`1D04568929AEF2BEE98273B87970769774DAB2D8225B05E2A69B0B92CCB18D4D`；只读派生数据位于 `public/assets/fidelity/characters`（`nannan/lulu/tete.json`、`animation-data.bin`、`textures/`），原 `Assets/Editor/WebFidelityReadOnlyExport.cs` 仅作显式请求驱动的导出，不保存 Main / prefab / mesh / clip / 材质；
  - v0.4 的角色 GLB（19:17–19:19）早于该漂移；v0.5 菜单 GLB（10-26 01:56）与原生派生数据（10-26 20:53–21:32）来自不同时点，**不能混称“与当前 Main 一致”**；
  - 下一次资产/规则同步前，必须重新审计源工程并由用户确认目标基线。
- 前序迁移新增的 4 个 `Assets/Editor` 辅助脚本已归档至 `tools/unity-editor-scripts/` 并从源工程移除；源工程 `Assets/Editor` 不再含 WebMigration 文件。
- 未经用户审查的候选模型/动作不得安装进 Main，也不得直接接入 Web 运行时。
- `TongueLookback` 资源不得损坏或覆盖。
- Unity 日志可能包含许可证/认证信息，只允许过滤后的编译错误或指定标记对外提供；不要整份分发。
- 三角洲地图参考资产仅用于学习/非商业验证，发布前必须替换为有授权的正式资产。

---

## 13. 下一步优先级（交给 Codex）

1. **标题页 / 大厅 / HUD 与暂停真机验收（当前最高优先级）**：真机检查 34px 高斯模糊的 GPU 成本与发热、10s 冻结海报的实际省电/降温、attract 相机循环是否可感知；汉仪标题（及 Smiley 回退）在 9:16 各档是否居中不压刘海、单层套色板的立体感是否成立；**v0.10.0 双列 HUD** 的 78px 窄标签 + 56–66px 超大数字在真实 DPR 下是否“凸出得刚好”、144px 分数越界是否压到场景关键信息、右列暂停键与 144px 金币板是否遮挡追逐/障碍、7–8px 英文标签是否仍可读；暂停海报的纸感/印章/倒计时在真机上的节奏与可读性，iOS 切后台再回来时 `blur`/`visibilitychange` 与触控恢复是否符合预期。低端机准备 blur 降级档，HUD 字号下界已由 `clamp` 锁定，不应再往下调。
2. **选角背板验收与调色**：真机查看双色半调射线的摩尔纹、旋转节奏（42s / 84s）与面部反差；确认三角色（蓝 / 红 / 绿）互补色对是否都成立，必要时只调 `paletteFor` 的饱和度/明度夹取，不动镜头与玩法。
3. **地图观感与窗口镜头**：#9 对照原工程重做自然远景 / 海面、节点双楼、开局外楼隔离、端部封口 / 箱堆，重调雾、天空、海面、光比与建筑材质，解决“整体颜色偏素”；#14 重做窗口 / 玻璃栈道镜头的亮度、内容与切镜节奏。
4. **源工程基线冻结**：高保真接管使用检查点 `1D0456…`；仍需用户冻结 Main 与 `ApprovedActions`，之后每次集成重新审计；不要覆盖 Web 现有原生派生数据。
5. **approved 动作接入**：仅在用户确认目标后做骨骼重定向 / rest pose 统一与逐帧对照，再替换菜单 / 跑局 clip。
6. **角色完整度**：`TeteTemporary` 的正式设定与三视图、鲁鲁 / 特特角色化体态、表情素材；选角与跑局逐段验收。
7. **移动端性能与拆包**：screenprint + 原生角色数据 + 背板 Canvas 的真机帧率、内存、首屏加载；主包已 933 kB，需要评估把 menu 流或 fidelity JSON 延后加载。
8. **音频接入**：读取 `UiSettings.sound`，补按钮 / 起跑 / 金币 / 碰撞音效与背景循环；接入后还需让暂停真正挂起/恢复 AudioContext（v0.10.0 只冻结模拟与输入，没有音频可停）。触觉反馈仍未做。
9. **UI 收尾**：`aria-live` 结果播报、正式文案（选角 tagline、技能说明）、设置原生 `<dialog>` 评估；改共享 UI 必须同时跑 `test:menu` 与 `test:ui`（两者现在都从标题页进入，纯 UI 用 `?screen=title`）。
10. **每次改动**：按第 1 节更新版本和三份文档；自动测试通过 ≠ 视觉 / 商业品质验收。

---

## 14. 交接检查清单

- [ ] 先读 [CURRENT_STATE.md](./CURRENT_STATE.md) 掌握当前版本、命令、红线与未验收项；需要完整历史再读本文件。
- [ ] 读 [CODEX_HANDOFF.md](./CODEX_HANDOFF.md)，确认命令、端口与调试接口。
- [ ] 读 [UI_SPEC.md](../ui/UI_SPEC.md)，确认界面状态/层级/响应式约定。
- [ ] 不改 `src/config/unity-rules.json` 中的玩法与路线值。
- [ ] 不覆盖 Unity 源工程；不从 Main 直接拷贝未审查资源。
- [ ] 处理源工程资产前先复核 Main hash / ApprovedActions；不要默认仍与 v0.4.0 / v0.5.0 导出一致，也不要覆盖 `public/assets/fidelity/characters`。
- [ ] 改 `src/` 后跑 `npm run typecheck` 与相关测试；测试期间不要再改 `src/`，避免 HMR 干扰。
- [ ] 改共享 UI（`Hud` / `MenuUi` / `style.css` / `spring-press.ts` / `splat-field.ts`）后同时跑 `npm run test:menu` 与 `npm run test:ui`；正式游戏与 UI 预览默认都进入 attract 标题页，`?screen=lobby` 可直达大厅。
- [ ] 交付前跑 `npm run build`，确认 `dist/index.html` 与 `dist/ui.html` 均生成，记录 bundle 大小与警告。
- [ ] 更新 `package.json`、设置页版本标签、本文件版本历史。
- [ ] 若改动涉及 UI，更新 UI_SPEC 的状态清单与证据；若涉及 3D 角色/渲染，补充截图与源资产来源。
- [ ] HUD 保持 v0.10.0 双列构图：左栈背板固定 78px（≤84px）、数字 ≥56/38/40px 且左对齐，分数右越界 90–170px、距离 55–120px；右列暂停键 52/48px、金币板 144/136px、金币数字右对齐并向左越界 45–120px；`sideOrder`/`pauseTap` 必须为 true；不得把背板加宽回 200px 级、不得把数字缩回板内、不得把金币搬回左上栈或恢复 HUD 泼溅/斜杠/角括号。主标题（标题页与大厅）最多“墨边 + 单层套色板”两段 `text-shadow`，不要恢复多色副本堆叠。
- [ ] 改跑局循环/输入/HUD 后跑 `npm run test:pause`：暂停与倒计时期间距离、生成、追逐、计时必须冻结；暂停期间手势不得入队；`blur`/`visibilitychange` 自动暂停；重开/返回/结算必须收起海报并清空状态。
- [ ] 若加新标题字，重新生成 `SmileySans-Title-Subset.woff2`（当前仅 3 字形），保持 `font-synthesis: none`；不要恢复标题页相间条纹、`.start-halo`、「或按任意键」或全局 any-key。
- [ ] 选角飞行中不要绕过 `inputLocked` 改目标；连点只写单槽 `queuedShift`，落地后执行。
- [ ] 标题页 10s 低功耗依赖 `GameApp.wakeFrames()`；新增渲染循环时不要用裸 `requestAnimationFrame`，否则冻结会失效。
- [ ] 声音开关目前只持久化状态，未接任何音频；对外说明时必须写清楚。
- [ ] 明确区分“自动测试通过”和“视觉/商业品质验收”；真机验收前不得宣称迁移完成。
