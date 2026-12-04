# UI 规范 · 氮氮快跑 DANDAN RUN（Web / Three.js）
> **2026-11-15 全局 UI 第二轮收尾（当前，覆盖下文 INKWAVE / INK GLASS 在大厅、选角、设置、道具说明、加载页上的皮肤）**：新文件 `src/ui/menu-pop.css`（`main.ts` / `ui-preview/main.ts` 在 `ink.css` 之后引入），与跑局 `pop-hud.css` 同一套语法：规则圆角 + 厚黑描边 + 硬投影，纸白卡片、白填充厚黑描边漫画字，去掉全部墨团（`.ink-splat`）、歪斜（按钮 / 提示 / 字标签 / 分数栈 / 右侧栈 / 名牌）与毛玻璃。间距体系 8 / 12 / 16 / 24px，屏幕安全边距手机 16px、电脑 max(24px, 3.4vu)；主按钮 72px、次按钮 60px、提示条 44px、图标按钮 48px、最小可点 44px（选角切换钮 34→44，设置分段钮 38→44）。加载页改用标题页同一张波普追逐背景 + 白字厚黑描边，进度条规则胶囊。结算 / 暂停按钮全部收进卡内等距排列。审计工具 `tools/kiro-ui-pass/shots.mjs <out> both`（逐屏截图 + 重叠 / 出屏 / 贴边 / 小目标审计，弹窗打开时只审弹窗内），改前 `output/ui-pass-20261115/before/`，改后 `a4/`：除标题 `!!/?!` 两个装饰泡泡外重叠 0、出屏 0、小目标 0。验证：`tsc -b`、build、`test:hudfit`（四档）、`test:ui`、`test:pause`、`test:lobby` 通过；`test:menu` 仍只在第 383 行失败（改动前就有）。用户视觉待确认。

> **2026-11-13 跑局 HUD 增补（当前）**：顶部追击距离圆弧（`src/ui/chase-hud.ts/.css`，手机在分数栈下方 top 166px、宽 min(360px, 94vw)；横屏 ≥ 700px 贴顶）；右侧公用道具栏（`reward-dock.ts/.css`，3 格，镜像左侧）；左侧专属道具栏去掉 ITEMS 标签、充能圈变为大招按钮（Q）、EMP 锁斜纹遮罩；预警横幅下移到 262px；墨滴加到距离板、金币板、两侧道具栏与结算卡；暂停 / 结算改 INKWAVE 深色网点面板（`ink-hud.css` 末尾两节）。所有新 HUD 入场都是弹性动效。细节见 [chase-rework-20261113.md](../design/chase-rework-20261113.md)。`test:hudfit` 四档仍通过。

> 规范版本：**v0.15.0** · 更新日期：2026-10-30
> 目标屏幕：iPhone 15 Pro Max 竖屏，430 × 932 CSS px（DPR 3；渲染按 DPR ≤ 2）
> 工程：`G:\氮氮快跑-Web`
> 关联：[CURRENT_STATE.md](../migration/CURRENT_STATE.md)（先读）· [MIGRATION_CHANGELOG.md](../migration/MIGRATION_CHANGELOG.md) · [CODEX_HANDOFF.md](../migration/CODEX_HANDOFF.md)

---

## 2026-11-12：跑局 HUD / 道具栏 / 暂停 / 结算换成 INKWAVE 墨贴纸 × 涂鸦（当前）

用户第三轮：UI 要用 INKWAVE 的效果结合美式涂鸦，高级不杂乱；名字介绍特效（分镜一登场卡）和游戏内 HUD 是主要统一点；大厅、选角、设置不用改。本节覆盖 2026-11-11 美式街头涂鸦皮肤（`street-hud.css` / `run-gadgets.css`）在这几处的配色与材质；大厅、选角、设置、标题仍按下文 v0.15.0 INK GLASS。

- **只换皮**：新文件 `src/ui/ink-hud.css`，由 `hud.ts` 在 `street-hud.css` 之后引入，选择器都带 `#ui` / `#hud`，与引入顺序无关。DOM、id、尺寸基线（分数板 83 / 距离 60 / 金币 68 / 暂停 50 / 背板 75px）、数字越界构图、Titan One 数字、哈弗币章与文案都不变，`test:hudfit` 的全部断言照旧。
- **与登场卡同一套语法**：
  - 墨块贴纸：INKWAVE 墨团的不规则圆角（窄背板压扁成墨块，圆按钮用计时器墨团原形）+ 2.5px 白色刀模线 + 外圈墨线 + 角色深色硬投影；分数墨块右肩和暂停键各挂一条下垂墨滴（4.2 s 缓慢伸缩，减少动态效果时静止）。
  - 数字：白字 + 0.15em 墨边 + 角色色硬挤出（分数），距离用角色浅色字 + 墨挤出，哈弗币银字 + 墨挤出。
  - 点阵玻璃：INKWAVE 面板的 1.1px / 7px 网点，135° 渐隐，用在背板、暂停键、道具栏、预警条。
  - 标签：Titan One 9–10px 大写（角色浅色）+ KN Bobohei 7px 灰紫中文；不再用手写体小标签。
- **颜色**：中性色只有墨 `#15121c`、面板 `#1f1a2c / #2c2540`、白 `#fff`、灰紫 `#c3bdd6`；强调色只有当前角色色（`Hud.setRunnerName(name, id)` 在 `#ui` 上写 `data-runner`）：
  | 角色 | `--ra` | `--ra-light` | `--ra-deep` | 角色色上的字 |
  | --- | --- | --- | --- | --- |
  | 氮氮 | `#2f6bff` | `#a3bdff` | `#0b2a7a` | 白 |
  | 鲁鲁 | `#ff3b4e` | `#ffa7ae` | `#6e0d18` | 白 |
  | 特特 | `#b4e61e` | `#e4ff94` | `#3a5208` | 墨 |
  保留语义色：哈弗币银、疾风预警与暂停胶带的危险黄、道具槽的道具色、“最佳”金色。
- **各处**：角色名“HELLO my name is”贴纸的抬头换成角色色；操作提示改成墨色药丸 + 白刀模线；道具栏去掉胶带，换成点阵玻璃面板，“ITEMS”压在道具模型之上；预警 / 增益条去掉喷漆飞点；暂停海报与结算卡保留涂鸦海报纸和版式，粉 / 荧光绿强调换成角色色，标题和总分用“白字 + 墨边 + 角色色挤出”，主按钮是 INKWAVE 的“角色色 + 斜纹 + 深色厚度”。
- **去掉**：喷漆色带与飞点、塑料高光、粉色网点残影、道具栏胶带、金币标签的银色竖条。
- **验证（2026-11-12，本机 Chrome）**：`tsc -b`、`test:hudfit`（430 / 390 / 360 / 320 四档 `fits: true`）、`test:pause`、`test:ui` 通过。截图：`tools/kiro-hud-ink/shots.mjs` → `output/hud-ink-20261112/before/`（换皮前）、`after3/`（三名角色跑局、疾风预警、暂停、三张结算，手机与 `--desktop`）。
- **未验收**：用户视觉确认（尤其三种角色色在 HUD 上的强度、墨滴数量、结算卡与暂停海报是否还要再收）；物理 iPhone 上 `backdrop-filter` 药丸与墨滴动画的成本。

## v0.15.0：INK GLASS 界面、选人道具盘与技能详情、大厅玻璃通道漫画特效

正式入口 / 纯 UI 版本标签为 `v0.15.0 · THREE r186` / `v0.15.0 · PERSONA HUD`；加载页与 HUD 角标 `v0.15.0`。本节覆盖下文 v0.14.0 及更早章节里与之冲突的规定（尤其 §4.4 的 JUMP / ROLL 数值圆环与 76px 标题毛玻璃）；未提到的部分（HUD 尺寸、字体栈、标题涂鸦分层、出口屋面等）继续有效。

### INK GLASS 设计语言

- 参考 INKWAVE（DevFrancois/inkwave，MIT，Three.js r186）的界面语法：墨是唯一材质。深色玻璃面板 + 点阵网、粗描边字、硬偏移投影、圆润墨团、弹簧动效，以及只在键盘 / 手柄式导航时出现的白色弹簧焦点环（`InkCursor`）。
- 样式在 `src/ui/ink.css`（排在 `style.css` / `menu.css` 之后，只作用于 `ink-*` 新钩子和少数测试仍依赖的旧钩子 `#lobby-title-cn`、`.start-*`）；图形件在 `src/ui/ink-art.ts`：24×24 双粗细图标、按种子生成的双色墨团 `inkSplat()`、点击墨爆 `attachInkBursts()`、焦点环。全部是 DOM + 内联 SVG，没有位图。
- 令牌：墨 `--k #15121c`（`--k2 #1f1a2c`、`--k3 #2c2540`），柔字 `--ink-muted #c3bdd6`，主黄 `--ink-yellow #ffd21a`，葡萄紫 `--ink-grape #6b4dff`；`--u = min(2.3256vw, 1.073vh)`（430×932 手机上 1u = 10px，1440×900 桌面约 9.7px）。界面正文字体 `--ink-font-ui` 首选 **Rubik**（OFL 1.1，`Rubik-latin-var.woff2` 35,348 B，`OFL-Rubik.txt` 随包），中文落系统黑体 / KN Bobohei，数字 Titan One。
- 加载页：小号 logo 压在墨团上、粗条纹进度条 + 定宽百分比、当前阶段文字、一张 TIP 卡与版本角标。大厅：底部 TIP 跑马条（只写冻结规则里的事实），宽屏（≥900px 且 ≥4:3）改为 INKWAVE 的左栏构图。设置：`ink-modal` 深色玻璃弹窗。

### 标题毛玻璃（候选 C）

- 一条配方同时用于两种状态：`:root { --title-frost: blur(56px) saturate(1.4) brightness(0.84); }`。活页面把它作为 `.start-blur` 的逐帧 `backdrop-filter` 叠在 WebGL 画布上；10s 低功耗海报把同一串滤镜作为静态 `filter` 放在冻结的 `#scene` 上。共用变量让两种状态不再漂移（探针：活页面 / idle 平均像素差 3.9/255）。不加 `contrast()`，三人化成干净的色块而不是灰片。
- 去掉 v0.14 的 `.start-screen::after` soft-light 半调层（`.ink-title.start-screen::after { content: none; }`）：它让 `#ui` 成为隔离混合组，也就成了 Backdrop Root，`.start-blur` 只能看到空的 UI 层而看不到 WebGL 画布，Chrome 里角色一直清晰，直到 10s idle 海报才突然变糊。霜粒改由 `.start-blur::after` 自带。不要再给 `.start-screen` 或 `#ui` 加混合模式 / 隔离层。
- `test:menu` 的下限相应改为 `blur ≥ 52px`；不要再按 v0.13.0 / v0.14.0 的 76px 描述验收。

### 选人页道具盘（替代 JUMP / ROLL 数值圆环）

- 用户决定：所有角色都不再显示跳跃 / 翻滚数值，两侧圆框改成缓慢自转的道具模型，下方写道具名，点按弹出技能详情副窗口。数据在 `src/config/lobby-fx.ts` 的 `CHARACTER_PROPS`：特特 = 哨兵母巢（投掷道具，无属性）+ 寻猎蜘蛛（侦察道具）；氮氮 = 冰霜罐 + 冰晶核；鲁鲁 = 火焰罐 + 火种（氮氮、鲁鲁四件为程序化占位模型）。所有文案只是展示，不影响跑酷。
- DOM：`button.ink-prop.ink-prop--left/right`（`#prop-left` / `#prop-right`，`aria-haspopup="dialog"`，`aria-label` = “名称，种类，查看技能详情”）内含 `.ink-prop__ring`（角色身体色径向填充 + 下半部半调网点 + 3px 墨边 + 5px 墨挤出）、`.ink-prop__glyph`（无 WebGL 时的首字替身）、`.ink-prop__meta`（`.ink-prop__name` 名称 + `.ink-prop__kind` 种类）。模型画布 `canvas.ink-prop__model` 由 `MenuUi` 在注入了真实转台时插到圆环后面。
- 尺寸：圆环 `--ring` 74px（≤360 宽 64px；≤740 高 60px 且隐藏种类签；≤600 高整个隐藏；≥900 宽且 ≥4:3 时 `max(74px, 8.6u)`，盘位收到 `50% ± 34u`）；模型画布 = 圆环 ×**1.5**，绝对居中在圆环中心，`pointer-events: none`。悬停时圆环和模型一起放大 1.07。
- 转台（`src/ui/prop-badges.ts` 的 `PropBadgeRenderer`）：一台离屏 `WebGLRenderer` 依次画每个视图，每个视图的 2D 画布上依次叠：由模型 alpha 剪影膨胀出的**平面墨描边**（16 次偏移绘制，2.6 CSS px）+ 3.2px 硬墨投影 + 彩色渲染。只描外轮廓，内部折线不描黑（用户要求“仅 2D 平面图层描边”）。材质转为 `MeshToonMaterial`，不走 curved-world。
- 取景：把模型顶点（≤2400 个采样）在一整圈 20 个转角下做透视投影，求最宽姿态，使其宽 = 圆环直径 × `overhang`，再把取景中心抬高 `lift` 个圆环直径（道具主要向上破框，不压名字）。选人盘 `overhang 1.18 / lift 0.07`，详情页 `sheetOverhang 1.12 / sheetLift 0.04`；圆环与画布的比例在运行时从布局量出，CSS 改尺寸不用同步改 JS。自转 0.56 rad/s（约 11s 一圈），左右盘相差 90° 起转，三分之四视角起始 -0.62 rad，相机仰角 22°，重绘上限 30fps；只在选人页可见时运行。
- 减弱动态：模型停在起始三分之四姿态，只在内容变化时重绘；`.menu-root *` 的全局减弱规则覆盖盘体入场 / 退场和详情弹窗过渡。
- 进退场沿用名卡节奏：`.revealing` 时 `ink-stat-in` 0.6s（右盘晚 0.08s），`.leaving` 时 `ink-stat-out` 0.42s。
- 主按钮副标题改为“点两侧道具，看技能详情”。

### 道具技能详情副窗口 `#prop-sheet`

- `section#prop-sheet.overlay.ink-modal.ink-prop-modal`（`role="dialog"`、`aria-modal`、`aria-labelledby="prop-sheet-title"`、`aria-describedby="prop-sheet-summary"`）。背后变灰暗：遮罩 `rgb(10 9 14 / 64%)` + `backdrop-filter: blur(4px) grayscale(0.78) brightness(0.8)`。
- 卡片 `width: min(100%, 380px)`：标题（中文名 28px + 墨团 + 拉丁小字）→ 160px 圆台（模型画布 224px；≤740 高时 132 / 185px）→ 标签芯片（种类 / 属性 / 角色；特特哨兵母巢为“无属性”）→ 简介 → 要点列表 → 注释（占位模型额外写“占位模型 · 正式美术待补”，统一以“仅展示，不影响跑酷”结尾）。没有底部主按钮：用户要求去掉“知道了”，改为卡片右上角的圆形关闭键 `button#prop-sheet-close.ink-close`（白底、3px 墨色描边、黑叉，44×44 触控区，距卡片右上 12px，3px 硬墨影；悬停转 90° 并变黄，`aria-label="关闭"`、`title="关闭（Esc）"`）。标题区右侧留 52px 避开它。
- 交互：打开时 `#select-screen` 与工具列设为 `inert`，焦点落到关闭键，Tab 锁在它上面，左右方向键不会在弹窗下切换角色；Esc、点遮罩或关闭键都能关，焦点回到触发的道具盘，`hidden` 在 200ms 过渡后加回。弹窗打开时两侧盘停转，只转详情页模型。

### 大厅玻璃通道漫画特效（UI 相关规则）

- 三人投出的罐子落点 `NATIVE_MENU.throwTarget` 在任何大厅镜头之外，特效改在通往玻璃通道的过道口 `LOBBY_FX.anchor (26.4, 2.85, 3.0)` 演出：手机画面右缘露出一部分“拐角”，桌面在三人头顶上方。美式伪 3D 漫画厚黑描边爆炸 + 拟声字（冰“咔嚓! / 冻住!”、火“呼轰! / 燃!”、特特“轰! / 嘭!”），拟声字顶端受 `wordTop 0.6` 限制，不压手机右上的设置键。
- 晃动只转 3D 镜头的四元数（`GameApp.present()`，仅大厅），**DOM 与按钮从不晃动**。元素光以屏幕混合叠在半调分层之后，不会把色带边缘拖过大理石地面。

### 纯 UI 入口

- `/ui.html` 不注入转台：`MenuUi` 用 `GlyphTurntables` 替身，道具盘和详情页显示首字替身（`.no-badge-gl`），DOM 里没有任何 `<canvas>`，也不加载 three.js / GLB（`test:ui` 断言 `canvas:false` 与 0 个 3D 请求）。

### 未验收

物理 iPhone 上离屏转台 + 2D 膨胀描边的 CPU/GPU 成本与发热；DPR 3 下道具描边和破框量的观感；占位模型（冰霜罐 / 冰晶核 / 火焰罐 / 火种）的美术品质；详情页文案；INK GLASS 整体与 INKWAVE 的接近程度；56px 毛玻璃的真机成本；用户视觉与商业签收。自动测试只证明状态机、尺寸与计算样式。

## v0.14.0（历史）：HUD 回调放大、樱桃气泡字、分层标题与出口屋面

正式入口 / 纯 UI 版本标签为 `v0.14.0 · THREE r186` / `v0.14.0 · PERSONA HUD`。本轮回应五项用户反馈：跑局 HUD 回调放大；修补出总裁厅拐角的屋面空缺；拉丁字母换成更胖的儿童卡通气泡字；标题背景增加泼溅、2D 卡通爆炸与右上角氮氮剪影跑圈，并要求每层独立进退场；尽量使用高级工具与素材。

### 跑局 HUD（回调放大）

- 分数板 77→**83px**、距离板 56→**60px**、金币板 64→**68px**；左栈 `clamp(132px, 35.5vw, 158px)`、gap 8px；右列金币板 128→**138px**（≤360 档 126px）；暂停键 46→**50px**（≤360 档 46px）；三块背板体统一 70→**75px** 宽。板高较 v0.12.1 大版低约 4%，比 v0.13.0 高 8–13%。
- 分数数字 `clamp(53px, 14.2vw, 62px)`、距离 `clamp(37px, 9.7vw, 43px)`、哈弗币 `clamp(37px, 9.9vw, 44px)`；标签仍 8px / 6.5px，不随数字一起放大。数字继续只用 `var(--font-num)` = **Titan One**。
- 金币位图 `havel-coin.png` 计算尺寸 20×20、`object-fit: contain`，标签内位于 `COINS` 文案左侧；可见文案与结算统一“**哈弗币**”。
- 四档实测：分数 61.06 / 55.38 / 53 / 53px，距离 41.71 / 37.83 / 37 / 37px，金币 42.57 / 38.61 / 37 / 37px；全部 `fits:true`，数字未越出视口。左栈 + 右列镜像构图、暂停海报、倒计时与结算布局不变。

### 拉丁显示字体（Cherry Bomb One）

- `--font-display` / `--font-bubble` 首选 **Cherry Bomb One**（OFL 1.1，`CherryBombOne-latin.woff2` 22,752 B，许可 `OFL-CherryBombOne.txt`），`Bagel Fat One` 退为同栈后备。用于标题英文贴纸、大厅英文报头、选角 `CREW FILE` / 拉丁名 / 计数 / 属性帽与数值、设置版本标签、结算英文与印章编号。
- 描边分层：中文标题 `.wordmark-cn` 用 `--wm-stroke: clamp(9px, 2.15vw, 13px)` 墨色 `-webkit-text-stroke` + `paint-order: stroke fill`，`text-shadow` 两段（`0.105em 0.16em` 墨边 + `0.13em 0.195em` 套色板）；英文 `.title-en` 为 **0.085em** 墨色描边 + 单段 `0.05em 0.062em` 硬墨影，`::after` 用 176° 白渐变 `background-clip: text` 裁进字形做伪高光；橙底贴纸保留半调网点、3px 墨边、6×7px 硬影与倾斜。标题 `text-shadow` 仍最多两段。
- Cherry Bomb 没有 CJK：中文标题、按钮与 HUD 中文继续落 **KN Bobohei**，数字继续 **Titan One**，正文继续 **Sour Gummy**。`index.html` / `ui.html` 预加载 Cherry Bomb，`main.ts` 的字体 gate 同时等待 Cherry Bomb / Bagel / Sour Gummy / KN / Titan。
- 选角拉丁名保持 4px 深墨描边 + 角色色/钴蓝/深墨三段硬影（紧凑档 3px）；320 档与 reduced-motion 也不得回退成 Arial Black。

### 标题分层演出

- 涂鸦仍锁 `.title-mark`：封面 `width:128%`、`aspect-ratio:640/340`，大厅 `112%` 并下移 22% 自身高度，不使用 `vw`。
- 在原有撕边墨块、纸底、珊瑚错版、轨道环、双喷溅、半调网点、缎带、火花、胶带/印章/套准之外，v0.14.0 新增：**4 枚手剪 8 角卡通爆炸**（a/b/c/d；a/b/d 各 4 根动作射线，共 12 根，c 为无射线纯芯）、**17 个喷漆飞沫/喷线**（逐点 `--d` 错峰，2.6s 闪烁）、**4 条湿漆滴 + 1 个滴点**（`scaleY` 长出，退场下坠 36px）、**右上角氮氮纯色剪影跑圈**（140 单位短跑道、两帧交替腿、围巾、3 道速度线、3 团尘点、滚动虚线，`translate(520 42) scale(0.66)`，只用 `--tg-plate` + 墨线）。
- 每类图层有独立入场、待机与退场：爆炸按 a 膨胀 1.5×、b 内爆 0.32×、c/d 缩到 0.18×；喷漆放大淡出；漆滴坠落；剪影向右 62px 跑出且跑道压到 14%。涂鸦整场只在 **0.34s 后淡出 0.16s**，四个汉字仍按 45ms/字从左到右甩出，整页 0.54s 下沉。`prefers-reduced-motion` 下剪影停在单帧，其余动画压到 0.001ms。
- **交接层级**：`#ui` 为 z-index 10，大厅 `.menu-root` 为 15；`#ui.title-exiting { z-index: 20; }` 只在点击退场的 560ms 内抬升 HUD 根层，`hideStart()` 加类、收起后移除，`showStart()` 清残留。不要删除或改成常驻高层，否则会改变大厅与设置层级。

### 出口屋面收边

- `src/render/architecture.ts` 的 `addCanopyCollar()` 在每个走廊模块两端加混凝土领口：9.35×0.92×0.62m 过梁（y 5.66）、9.5×0.34×1.24m 顶盖（y 6.24）、两侧 0.46×5.36×0.62m 立柱（x ±4.56）、9.1×0.12×0.68m 内凹阴影缝（y 5.16）；材质 `#a3a098`、roughness 0.92，阴影件 ×0.82，均走 `applyCurvedWorld`。
- 它修补 `Video Project 6.mp4` 00:04–00:05 出总裁厅拐角后看到的“悬空玻璃/屋面空缺”，并同时覆盖所有大厅接口；不改路线、碰撞、生成、镜头或冻结玩法。

### 未验收

物理 iPhone 的安全区、HUD 拇指遮挡与 DPR 3 观感；Cherry Bomb One 的字面重心、缺字与商业观感；4 枚爆炸 + 17 点喷漆 + 剪影跑圈的动效密度；76px `backdrop-filter`、SVG 撕边滤镜、伪高光与分层退场的真机 GPU/发热；视频同角度屋面观感；用户视觉与商业签收。自动测试只证明状态机、尺寸与计算样式，不代表视觉验收。

## v0.13.0（历史）：字标同体涂鸦、恢复角色毛玻璃、HUD 缩体与伪 3D 数值圆环

> v0.14.0 已覆盖本节的 HUD 尺寸（77/56/64→83/60/68、128→138）与整场退场方式（`tg-exit` → 分层退场 + 0.34s 后整场淡出）；圆环、毛玻璃、角色可见与字标同体规则继续有效。

### 标题页与涂鸦

- **角色保留**：`enterTitle()` 不再隐藏大厅演员组，三人、手持罐与投掷物都在场；`.start-blur` 用 `backdrop-filter: blur(76px) saturate(1.18) brightness(0.92) contrast(0.62)`、`inset: -56px`、`scale(1.05)`，叠奶白 `::before` 光晕与 3px `::after` 霜粒，把角色化成柔和色块而不是剪影。10s 低功耗态冻结 WebGL，`#scene` 静态 `blur(48px) saturate(1.12) brightness(0.82)`，逐帧 `backdrop-filter` 为 `none`。
- **一体涂鸦**：`Hud` 输出 `.title-mark > .title-graffiti + .wordmark-cn`；`titleGraffiti()` 生成 9 套印刷图层（撕边墨块、奶白纸底、珊瑚错版、轨道环、双喷溅、半调网点、缎带下划线、火花、胶带/印章/套准滴痕），无虚构署名。`.title-graffiti` 绝对定位于字标中心，`width: 128%`、`aspect-ratio: 640/340`，只由字标字号驱动，不再使用 `vw`。大厅 `.lobby-graffiti` 改为 `112%` 并 `translateY(-50% + 22%)`，顶部不再被裁切；大厅页隐藏重复的 `INK CREW` 胶带，只保留圆形 `RUN CLUB` 印章。
- **进出场**：四字按 `--i` 0→3 逐字弹入；点击后 `.start-screen.leaving` 同时触发 `title-stage-out` 0.54s、`tg-exit` 0.44s、`start-letter-out` 0.36s（每字延迟 45ms）与 `start-blur-out` 0.5s/0.08s。涂鸦先鼓胀到 1.07 再旋转剥离，四个汉字从左到右错峰甩出，整页最后下沉。`prefers-reduced-motion` 下动画时长压到 0.001ms。
- **只响应点击**：标题页不接受键盘任意键，不恢复已删除的 `.start-halo` / `.start-alt`。

### HUD

- 分数板 86→**77px**、距离板 62→**56px**、金币板 70→**64px**；左栈宽 `clamp(122px, 33vw, 148px)`，右列金币板 144→**128px**（≤360 档 136→**118px**），标签与英文小字同步缩小（`COINS` 7px、中文 6px、距离英文 7px）。
- 分数数字 `clamp(48px, 12.8vw, 57px)`、距离 `clamp(34px, 8.8vw, 39px)`、哈弗币 `clamp(34px, 9vw, 40px)`，仍满足 `check-hud-fit` 的四档几何、触控与字号下限。
- 数字改用 `var(--font-num)` = **Titan One**（OFL 1.1，`TitanOne-latin.woff2`，`OFL-TitanOne.txt` 随包），仅作用数字；标题、正文、中文继续用 Bagel Fat One / Sour Gummy / KN Bobohei。
- 金币位图 `havel-coin.png` 固定 18×18、`object-fit: contain`、`max-width: 18px`，不再被 plate 拉伸；可见文案与结算行统一为“**哈弗币**”，英文保留 `COINS`。
- 暂停、倒计时与结算布局未改；HUD 缩体后仍为左栈 + 右列镜像构图。

### 选角数值圆环

- `.stat-column` 由竖卡改为 **104px** 圆座：`.stat-ring` 4px 墨边奶白盘、`0 7px 0` 墨色挤出、`0 12px 0` 角色色第二层板、柔软投影；`.stat-arc` 用 `conic-gradient(from 212deg, var(--stat-plate) 0 var(--value), ink/16% var(--value))` 画进度弧，`--value` 仍由 `renderStats()` 写入（跳跃 82% / 翻滚 68%）。
- 内层 `.stat-ring::before` 为 9px 内缩墨盘与内阴影；`.stat-orbit` 在 -8px 处画缓慢旋转的虚线轨道和两颗端点铆钉；`.stat-mount` 内缩 22px，深墨底 + 网点 + 虚线内圈，是未来旋转 3D 武器模型的凹槽，当前放跳跃/翻滚图标。外圈纸质 `JUMP / 跳跃`、`ROLL / 翻滚` 帽签与底部 Titan One `82 / 68` 数值章；数值章下永久标注“示意”，避免被误读为真实加成。
- 响应式：≤370 宽 96px；≤760 高 92px/底 212px；≤620 高 76px/底 196px，箭头同时上移到 45% 并缩为 44×54，避开帽签；≤560 高横屏 64px/底 56px 且隐藏帽签。桌面 ≥700 宽时左右圆盘收进 820px 舞台轨，不再贴视口边缘。
- 入场：圆座 `stat-mount-in` 弹性落位、盘体 `stat-disc-in`、帽签/数值章依次落下。切人退场：`.select-screen.leaving` 下圆座 0.4s 先蓄力再下沉旋转剥离，盘体/帽签/数值章分层退出，身份贴纸、拉丁名、底部卡片在 0.32–0.36s 内同步离开；离开计时 470ms。
- 参考说明：用户提到的 REA / INKWAVE 工程源码在本机不可用，圆环造型依据文字描述与现有丝网印语言重建，**不是逐像素照搬**，需用户视觉确认。

### 未验收

76px `backdrop-filter` 在真实 iPhone 的 GPU 成本/发热、SVG 滤镜在低端机的栅格化成本、圆盘帽签与数值章在 DPR 3 的描边清晰度、4 字退场与切人退场的真实手感、以及整体商业视觉品质均未验收；自动测试只证明状态机、几何与样式计算，不代表视觉签收。

## v0.12.1（历史）：封面空场毛玻璃 + 大厅返回入口

> v0.13.0 已撤销“空场封面”：角色重新保留，模糊从 56px 提到 76px，idle 静态模糊从 36px 提到 48px；返回入口仍然有效。

标题页背后不再出现大厅三名角色：整个演员组（骨架、手持罐、投掷物与拖影）挂在 `LobbyStage.roster` 子组下，attract 时由 `setActorsVisible(false)` 整体隐藏，墙面贴纸、漆斑与冲击印保留，仍是同一台大厅相机、同一套舞台，不额外加载场景。毛玻璃层加强为 **56px** 高斯模糊（`saturate(1.05) brightness(0.88) contrast(0.72)`），叠奶白高光 `::before`、3px 网点颗粒 `::after` 与内描边，`inset: -40px` 防止边缘透明；10s 低功耗态仍冻结 WebGL 并换静态 `blur(36px)`。大厅右下工具列从两键扩为三键，新增最上方「返回标题页」封面键（46 × 46，短屏 42 × 42），与声音、设置同列，形成 标题页 ⇄ 大厅 的可逆入口。正式入口与纯 UI 版本标签分别为 `v0.12.1 · THREE r186` / `v0.12.1 · PERSONA HUD`。本轮只改标题页背景、毛玻璃与大厅工具列，不改字体、玩法、镜头或角色动作，也未获物理 iPhone 与视觉商业品质验收。

- **空场封面**：`GameApp.enterTitle()` 在 `lobby.setVisible(true)` 后调用 `lobby.setActorsVisible(false)`；`enterMenu`、`enterSelect`、`returnToLobby` 恢复 `true`。`debugState().lobby.actorsVisible` 暴露当前状态，供测试断言 标题 false / 大厅 true。
- **毛玻璃**：`.start-blur` 使用 `backdrop-filter: blur(56px) saturate(1.05) brightness(0.88) contrast(0.72)`；`::before` 为屏幕混合的奶白光晕与底部乳白渐变（opacity 0.9），`::after` 为 `radial-gradient` 3px 网点（overlay，opacity 0.5）；`.start-screen` 增加 1px 内描边与顶部 24px 内高光。四层径向/线性压暗从 26%→90% 递增，保证标题对比度。
- **低功耗态**：`title-idle` 下 `#scene` 用静态 `filter: blur(36px) saturate(1.08) brightness(0.76)`，逐帧 `backdrop-filter` 关闭（测试断言计算值为 `none`），点击唤醒后恢复。
- **返回入口**：`#menu-home` 位于 `.utility-rail` 最上方，图标为描边房屋，`aria-label="返回标题页"`、`title="返回标题页"`；`Menu.onTitle` → `GameApp.enterTitle(false)`，纯 UI 入口映射到 `goTitle()`。大厅 `home` 与声音、设置同为圆形工具键，选择页 / 标题页 / 跑局 / 结算时整列隐藏。
- **未验收**：56px `backdrop-filter` 在移动 GPU 上的帧成本与发热、奶白光晕在真实屏幕上的“毛玻璃”观感、封面键的拇指可达性都只在无头 Chrome + SwiftShader 检查过；自动测试通过不等于视觉/商业验收。

## v0.12.0（历史）：泡泡字体全站替换

按用户提供的 “YOU ARE THE CUTEST” 黑色气球字参考，全站数字、拉丁文与中文统一为泡泡/气球字形，并保留所有既有粗黑描边、套色、半调与硬影层级。正式入口与纯 UI 版本标签分别为 `v0.12.0 · THREE r186` / `v0.12.0 · PERSONA HUD`。本轮只改字体及为字宽服务的极小排版校准，不改布局、玩法、镜头、角色动作或交互，也未获物理 iPhone 与视觉商业品质验收。

- **显示/数字**：`Bagel Fat One`（OFL 1.1，`BagelFatOne-latin.woff2` 24 KB）替换原 Titan One / Luckiest Guy；HUD 大数字、`DANDAN RUN` 标签、选角拉丁名、版本数字等使用该字。
- **正文/标签**：`Sour Gummy` 可变字重 100–900（OFL 1.1，`SourGummy-latin-var.woff2` 32 KB）替换 Rubik；`SCORE / DISTANCE / COINS / LOCK IN · RUN` 与小号说明使用该字。
- **中文泡泡字**：`KN Bobohei`（荆南波波黑，OFL 1.1，`KNBobohei-Subset.woff2` 62 KB）替换汉仪铸字木头人与 ZCOOL 作为首选；子集含 331 个 CJK 字形 + ASCII/标点，覆盖当前界面文案的 326 个 CJK，复核缺失为 0。ZCOOL KuaiLe 与 Smiley Sans 仅保留为末级回退。
- **旧商业字体已移除**：汉仪子集、Titan One、Luckiest Guy、Rubik 的 `@font-face` 与文件已删除，字体授权不再成为公开发布的阻塞项（OFL 文本随包于 `public/assets/fonts/OFL-*.txt`）。
- **描边保留**：所有元素继续使用 `paint-order: stroke fill` + `-webkit-text-stroke`（HUD 2.5–3px，标题 ≥8px）+ 多层 `text-shadow` 硬挤出；仅替换字形，不降低描边、不改成柔光或纯色字。
- **排版校准**：距离数字字号下限由 38px 提至 40px（`clamp(40px, 10.4vw, 45px)`），避免 Bagel Fat One 在 320 宽度下视觉偏小；HUD 四档 `check-hud-fit` 全 `fits:true`，菜单/选角/结算/暂停在 430、390、320 截图复核无横向滚动，窄屏长文案沿用既有换行/隐藏规则。
- **尚未验收**：物理 iPhone DPR 3 下的字体渲染、加载失败回退观感、低端 GPU 描边性能与最终视觉签收；自动测试通过不等于视觉/商业验收。

## v0.11.0（历史）：原笑脸、身体受惊、投掷与回头反馈

本轮沿用既有标题、CTA、选角邻居、HUD、暂停、哈弗币和纯 UI 布局；修改范围是角色表演及投掷/回头修复。正式入口与纯 UI 版本标签分别为 `v0.11.0 · THREE r186` / `v0.11.0 · PERSONA HUD`。5176 的 `/` 是实际 Web 源码入口，录屏是此渲染证据；不因称为正式入口而视作视觉最终验收。

- **特特表情以原笑脸为准**。v0.10.4 大 O / 小 O 嘴已被用户否决，正式 VRM 恢复 `4473d50d…58d88`，不再有运行中的 O 嘴或 `expressionTracks`。头部下移身高 1.5%（跑局约 3 cm）、奔跑步频 2.25 倍、既有独立跳跃/二段跳/落地保留。
- 用户选定的受惊回答 1 以身体完成：自身骨架 1.8 秒表演，大幅后仰约 22°、耸肩张臂、跳起约 0.38 m、高点短停，再落地转身逃跑。脸仍保持原笑容，不能再用 O 嘴强化惊讶。
- 三人大厅默认恢复用户指定 `fast80-web.mp4` 来源，57 帧 / 120 Hz 以 1.5 倍播放，约 0.311 秒一轮。旧 1.4 秒特特侧前抛不再默认；原站位、选角方向、按钮和 UI 布局保持。大头套在部分角度可能遮臂，未宣称所有穿插清零。
- 特特换道采用完整显示层反方向惯性（最大约 ±0.13 m、侧倾 7°），左切右滞后/右切左滞后，轨道和碰撞不变；半回头头 65° + 胸 15°，回头结束后等 5–8 秒安全跑动，操作打断约 0.18 秒退出。
- 氮氮保留原表情/吐舌/动作设计和上轮跳跃修复；本轮提高原回头频率，恢复原脸部边缘顶点色消除白模，跳跃/换道/下滑打断回头以 0.12 秒退出，并在采样前移除上帧叠加，避免瞬转。
- 开始后保留黑屏/总裁厅总览，接三人远景；0.15 s 快速 Bézier 推近至选定角色眼平，怔住0.68 s，0.18 s 快速拉远至4.2 m / FOV65，之后相机固定位置，仅视线跟头；原窗外分镜与跟随交接保留。
- 配角仅在主角怔住后的拉远/受惊开始时向远离镜头方向离开，短暂露出离去末尾；不展示横向跑姿，不通过左右错峰或宽镜头追拍配角。
- 较强动态模糊上限48 px，仅快速推近/拉远启用，允许短暂脸部拉伸，怔住/固定段关闭，硬切及重开重置历史。按用户补充，复用原景深：推近、怔住、拉远、固定与逃跑段焦距追眼部，主角眼镜、眼睛和嘴处于清楚的焦距范围，焦外配角与背景柔化；三人远景可无景深，窗外与交接恢复原设置。DOM UI 保持锐利。
- 窗外分镜按用户选择前移至现有玻璃栈道 route 8 m，保持正对玻璃、既有高度和 FOV；切出由连续约 0.1 秒真实建筑遮挡判定，不能用“点在视锥内”代替人物实际可见。三选角均拍到人物并进入跟随，空镜约 0.63–0.70 秒；原建筑和角色速度保持。

镜头规则沿用 v0.10.4；2026-10-30 角色任务已在当前共享工程复跑三选角完整八阶段开场，确认眼平、固定机位、配角起跑时点、窗外实际可见及景深/模糊复位。细节、录像与生命周期验证见 [角色制作记录](../design/tete-feedback-20261030.md)。v0.12.0 字体任务只替换字体与描边适配，不改变角色动作、镜头、玩法或布局；字体替换的自动测试与剩余风险见下一节。技术检查不代表用户视觉、商业品质或真机验收。

---

## 1. 设计来源与技能依据

本规范在 v0.2.0 依据两个 GitHub 设计技能做了界面审计，v0.3.0 增加独立纯 UI 入口 `/ui.html`，v0.4.0 接入原工程三角色 GLB 与半调波普 screenprint 渲染，v0.5.0 接入原生角色数据与开场分镜，v0.6.0 重制选角镜头与近身无框涂鸦背板。**v0.7.0** 新增加载完成后的 attract 标题页（大厅实景 + 高斯模糊 + 弹性出入场），把大厅改成左上超大标题 / 纵向双按钮 / 右下声音与设置，并将选角背板重制为六层双色半调旋转放射系统，加快镜头、提前生成信息、补齐切换与返回退场。**v0.7.1** 把标题中文换成倾斜手写感的 Smiley Sans 子集（不再横向拉伸），彻底移除标题页相间条纹，只保留选角的放射背板；标题页改为纯点击/轻触开始并去掉“任意键”；attract 停留 10s 后冻结 WebGL 帧、换成静态模糊海报以降低功耗；选角连点改为“落地后再接受下一次”的单槽意图队列，绝不在贝塞尔飞行中改目标。**v0.7.2** 主标题中文换成汉仪铸字木头人 W（本机商业字体，子集 5 字形），加深墨色描边、增加纸面/网点两层叠底与套印错位，涂鸦下移令字形上下居中；标题随所选角色改写（氮氮/鲁鲁/特特快跑）。**v0.8.0** 跑局 HUD 重做为左上角纵向 P5 式印刷板（分数 → 距离 → 金币），并给选角“被选中 ↔ 脱离选中”补齐 0.56s 姿态交叉淡出。**v0.9.0** 把印刷语法推到“文字突破饰板”：HUD 数字/单位冲出纸板并悬在右上，饰板只做半包围的破损背衬，配半调底印、伪镂空幽灵层、套色挤出与软投影；结算改成撕裂海报拼贴（巨型 RUN ENDED 背景字、胶带、CRASH 印章、总分区、编号清单）；大厅 CTA、选角计数器、拉丁名、属性值与设置卡统一到同一套破框/错位/半调规则。**v0.9.1** 收紧了破框尺度：HUD 背板宽度从 206px 压到 166px 上限（320 档 140px），数字只在右上短促越界 21–25px，不再与背板“分家”；主标题去掉多层色板堆叠，只保留**一个**偏移套色叠层，其余层次全部交给粗描边（字面仍保留纸面/半调两层）。**v0.9.2** 按用户要求回退到 v0.9.0 的“数字压过饰板”构图重做比例：HUD 背板改为固定 78/78/58px 的窄标签（与视口无关），数字改为左对齐并放大到 56–66px，位数增加只向右越界（430 档 144px），金币标签移到图标下方并加 6px 行距；HUD 的泼溅/斜杠/角括号因窄标签无落点而有意删除，标题的单层套色规则不变。**v0.9.3** 将选角背板收小并加入确定性不规则射线，特写镜头略拉远；大厅双 CTA 与结算改为撕纸、涂鸦、图标气泡和错位操作区，长总分按长度降档保持单行，与 HUD 共用破框印刷语言。**v0.10.0** 新增跑局控制：右上 52px 暂停键 + 全屏「HOLD」暂停海报、3 拍恢复倒计时、P/Escape 与后台自动暂停；金币读数从左上栈移到右侧暂停键下方，形成左右对称的双列 HUD，左栈只保留分数与距离；纯 UI 入口同步暂停状态机与版本标签。**v0.10.1** 把右侧金币圆章收入墨块（`right:6px`），金币数字改为 `right:32px`，数字右缘不再贴板；`check-hud-fit` 新增圆章在墨块内、避让数字与标签的断言，430 档金币向左越界增至 95px。**v0.10.2** 金币章换成“哈弗币”2D 图并移入 `COINS / 金币` 标签左侧，数字/标签/墨块阴影视层改为银色（`--silver #cfd8e0`）；标签约 78px，金币墨块 58→78px 以完整承托，数字仍 `right:32px`、430 档向左越界 75px；`check-hud-fit` 断言改为 `iconInTag / iconBesideCopy / tagOnPlate`。选角左右邻居改按真实站位 lulu → nannan → tete 计算。

**入口现状：** 正式游戏 `/` 与纯 UI `/ui.html` 都默认进入 attract 标题页；`?screen=lobby` 直达大厅，`?screen=select` 直达选角，`?autostart=1` 直接开场。

### 1.1 技能来源

**A. `threejs-game-ui-designer`**

- 仓库：`https://github.com/majidmanzarpour/threejs-game-skills`
- 文件：
  - `skills/threejs-game-ui-designer/SKILL.md`
  - `skills/threejs-game-ui-designer/references/ui-patterns.md`

**B. `game-ui-design` / `game-ui-workflow`**

- 仓库：`https://github.com/guiguiyan930-source/game-ui-design-workflow`
- 文件：
  - `skills/game-ui-workflow/SKILL.md`
  - `skills/game-ui-specification/SKILL.md`

> 两个技能只作为设计方法与审计依据，没有作为项目 Skill 安装，也没有引入第三方运行时代码。

### 1.2 已落实的原则

- 先盘点界面状态，再设计布局与反馈；
- HUD 信息按优先级分区：生存/进度 → 目标 → 反馈 → 装饰性信息；
- 数字固定宽度 + 等宽数字，避免布局跳动；
- 触控目标 ≥ 44px；
- 使用安全区；
- 处理 `pointercancel`、窗口失焦、切后台；
- 单一状态源，JS 状态驱动 DOM；
- 组件具备默认、悬停、按下、聚焦、选中状态；
- 按下反馈用 Web Animations API 叠加在静态旋转之上，不改布局；
- 结算用“世界内物件”叙事（货运清单），而非通用数据卡片；
- 不使用无世界观依据的编号标签；
- 不把角色属性做成通用数值卡；
- 第一屏先给“活的画面”，再要求操作：标题页背后保留真实大厅与缓慢镜头，不播放预制视频。
- 信息层可以“破框”：文字/数字允许越过饰板边界，饰板退为半包围背衬；3D 纵深来自套色错位、半调底印与伪镂空幽灵层，而不是加厚卡片。

### 1.3 设计语言

**主题：浮力实验室 B2 / 玻璃栈道 / 喷漆罐恶作剧 / 无限走廊。**

- 半调波点 + 复古波普标题 + 美式印刷放射线；
- 货运清单、纸标签、胶带、订书钉、印章；
- 墨紫黑底 + 米白纸面 + 珊瑚橙 + 酸性青柠 + 钴蓝；
- 轻微旋转、弹簧回弹、晃动，来自 INKWAVE/REA 的界面动效语言；
- 3D 场景使用混合丝网印刷后处理（限定调色板、半调网点、墨线、套印偏移、纸纹），DOM UI 保持锐利并浮在画布之上；
- 选角背板使用角色主色 + 其 180° 互补色，形成两位一体的印刷套色，而不是固定黄色。

---

## 2. 设计令牌

### 2.1 颜色

| Token | 值 | 用途 |
| --- | --- | --- |
| `--menu-ink` / `--ink-deep` | `#15121c` | 文字、描边、硬阴影 |
| `--menu-paper` / `--ink-cream` | `#f7efdf` | 按钮/卡片纸面 |
| `--menu-coral` / `--ink-orange` | `#ff8a14` | 主行动、套印阴影、印章 |
| `--menu-yellow` / `--ink-lime` | `#d9ff43` | 选角主按钮、强调、放射层 |
| `--menu-blue` / `--ink-cobalt` | `#2f5bff` | 焦点环、辅助套色、次级阴影 |
| `--menu-mint` | `#a8ff43` | 辅助色 |
| `--menu-grape` | `#6b4dff` | 辅助色 |
| 页面底 | `#07080b` | 画布背景 |
| `--safe-top` | `env(safe-area-inset-top, 0px)` | 顶部安全区 |
| `--safe-bottom` | `env(safe-area-inset-bottom, 0px)` | 底部安全区 |
| `--char-accent` | 运行时角色强调色 | 技能选中边框/图标、选角标题阴影、背板副色参考 |
| `--char-body` | 运行时角色身体色 | 大厅色块、选角背板主色 |

角色色（来自 `src/config/characters.ts`，同时用于 GLB 着色和 UI 变量）：

- 氮氮：身体 `#1d5bff`，强调 `#ffcf3f`
- 鲁鲁：身体 `#e62d3f`，强调 `#ffd34e`
- 特特：身体 `#26a24a`，强调 `#8fffc2`（**临时绿色方案**，等待正式设定）

### 2.2 字体

| Token | 字体栈 | 用途 |
| --- | --- | --- |
| `--font-title` | `"KN Bobohei", "ZCOOL KuaiLe", "Bagel Fat One", "Smiley Sans", "PingFang SC", "Microsoft YaHei", sans-serif` | 标题页与大厅主标题「氮氮快跑 / 鲁鲁快跑 / 特特快跑」 |
| `--font-num` | `"Titan One", "Bagel Fat One", "Arial Black", Impact, sans-serif` | HUD / 结算 / 计数等纯数字（v0.13.0 起） |
| `--font-display` | `"Cherry Bomb One", "Bagel Fat One", "KN Bobohei", "Arial Black", Impact, sans-serif` | 拉丁标题、选角英文名、非数字的展示字（v0.14.0） |
| `--font-bubble` | 同上 | 英文贴纸、大厅报头等最胖的展示字 |
| `--font-cn` | `"KN Bobohei", "ZCOOL KuaiLe", "Sour Gummy", "PingFang SC", "Microsoft YaHei", sans-serif` | 按钮中文、吐槽、正文标题 |
| `--font-copy` | `"Sour Gummy", "KN Bobohei", "ZCOOL KuaiLe", "PingFang SC", "Noto Sans SC", "Microsoft YaHei", system-ui, sans-serif` | 正文、说明、版本 |
| 调试等宽 | `ui-monospace, "SFMono-Regular", Menlo, monospace` | 仅 `#debug`；HUD 数字使用 Titan One，不再是等宽字体 |

- **首选五套均为 OFL 1.1**：Cherry Bomb One（v0.14.0 拉丁显示）、Bagel Fat One（后备/大厅 Canvas 涂鸦板）、Titan One（数字）、Sour Gummy（正文）、KN Bobohei 荆南波波黑（中文）。授权文本随包：`public/assets/fonts/OFL-CherryBombOne.txt`、`OFL-BagelFatOne.txt`、`OFL-TitanOne.txt`、`OFL-SourGummy.txt`、`OFL-KNBobohei.txt`。
- **中文子集**：`KNBobohei-Subset.woff2` 62,752 bytes，含 331 个 CJK 字形 + ASCII/标点；覆盖 `src` / `public` 当前界面文案的 326 个 CJK，缺失 0。子集文本见 `tools/font-subset-text.txt`；改文案后必须重新子集化并复跑缺字检查，否则新字会回退到 ZCOOL / 系统字体。
- **回退策略**：ZCOOL KuaiLe（OFL 1.1，站酷快乐体）与 Smiley Sans（OFL 1.1，得意黑 3 字形子集）仅在中国首选字加载失败或出现子集外字符时启用；它们不参与正常渲染。
- **许可状态**：汉仪铸字木头人 W、Luckiest Guy、Rubik 的 `@font-face` 与文件已删除；Titan One 以 OFL 1.1 合法回归，仅数字使用。字体授权不阻塞发布；仍需确认角色、建筑与哈弗币源图等其他资产授权。
- 四种首选字体都**不使用 CSS 横向缩放或 `font-stretch` 拉宽**；标题 `font-synthesis: none` 禁止浏览器伪造字形。
- 标题效果继续依靠 `-webkit-text-stroke`（≥ 8px）、多层硬阴影、纸面 `::before`、半调网点/角色色油墨 `::after` 与喷溅 SVG；字形本身不加可变字重。
- 中文和拉丁统一走上述字体栈；世界内 Canvas 字单独固定：大厅涂鸦板 `BUOYANCY LAB` 仍用 `Bagel Fat One`（86px + 14px 字距，避免 Cherry Bomb 更宽的字面溢出板面），中文贴纸用 `KN Bobohei`。DOM 英文全部走 Cherry Bomb。

### 2.3 形状与层级

- 硬描边：2–4px `--ink-deep`；
- 硬阴影：实色偏移 3–8px，允许第二层角色色/珊瑚色套印；
- 圆角：主按钮 5–12px，芯片 16px，圆形工具键 12px，纸卡 2–20px；
- 轻微旋转：按钮 ±1–2°，纸签 -2.4°～3°，标题 -0.6°；
- 层级（z-index）：
  - `#ui` = 10（HUD、标题、结算、过场）
  - `.menu-root` = 15（大厅、选角）
  - `.utility-rail` / `.gear-btn` = 40
  - `#debug` = 40
  - `#settings-screen` = 50（在 `.menu-root` 内）
  - `.cutscene` = 60
  - boot 屏 = 200
  - 菜单擦除已移除，不再占用层级。

### 2.4 动效

| 场景 | 曲线/时长 |
| --- | --- |
| 菜单/按钮弹簧按压 | WAAPI 430ms，`cubic-bezier(.22,.9,.32,1)`，squash → overshoot → settle |
| 标题入场 | `title-bounce-in` 0.86s（`cubic-bezier(.18,1.42,.36,1)`，延迟 0.08s）；逐字 `letter-pop` 0.62s，延迟 `0.16s + i × 0.06s` |
| 标题退场 | `title-stage-out` 0.54s；模糊层 0.5s（延迟 0.08s）；DOM 560ms 后隐藏 |
| 标题低功耗 | attract 显示 10s 后冻结 WebGL 帧，叠加 `title-idle`：`#scene` 静态 `blur(48px)`、`.start-blur` 关闭 `backdrop-filter`；任意点击立即唤醒 |
| 大厅标题 | `title-bounce-in` 0.84s（延迟 0.1s）；逐字 `letter-pop` 延迟 `0.24s + i × 0.06s` |
| 大厅喷溅 | `lobby-splat-in` 0.84s（延迟 0.05s） |
| 选角镜头 | 进选角 1120ms / 切人 920ms / 返回 780ms；二次贝塞尔 + 前 14% 蓄力 4%，姿态 `1 − (1 − t)^1.7`，0.86 到位 |
| 选角信息 | `revealStart 0.56` 起错峰 0.04–0.20s，单项 0.44–0.52s；镜头落位后约 0.17–0.26s 全部完成 |
| 选角背板 | 6 层 0.42s 显现，延迟 0–0.16s；换人剥离 0.2s；`rays` +0.15 rad/s、`orbit` −0.075 rad/s 常转 |
| 定格反馈 | 镜头冲击 0.46s；髋部冲击环 0.42s；无边缘闪光、无 2D 海报冻结 |
| 选角退场 | `.leaving` 贴纸 0.26–0.28s、拉丁名逐字 0.28s、底栏 0.26s；`.back` 整层 0.3s，应用等待 300ms |
| 选角脱离选中 | `releaseSelectedPose(0.56)`：暂停的定格 clip 保持原位，ThrowLoop 以同时长淡入；姿态 roll/shift/舌头/描边按 smoothstep 同钟衰减；选中进入 clip 淡入 0.28s |
| 设置卡片 | 450ms，`cubic-bezier(.18,1.6,.35,1)` |
| HUD 数字跳动 | 320ms，`cubic-bezier(.22,1.4,.36,1)` |
| HUD 入场 | 三块板 `hud-slam` 0.58s，`cubic-bezier(.2,1.45,.32,1)`，延迟 0 / 0.09 / 0.17s；从左侧 34px 甩入并回弹 |

弹簧按压覆盖 `.menu-btn`、`.mini-btn`、`.select-arrow`、`.stat-column`、`.select-run`、`.gear-btn`、`.segmented button`、`.retry`、`.to-lobby`；标题页点击任意处时 `.start-tap` 单独弹一下。键盘 `Enter`/`Space` 只在焦点落到原生 `.start-tap` 按钮时触发同类反馈；不再监听全局“任意键”。

**选角镜头细节（`src/game/run-camera.ts`）：**

- FOV `36°`；距离 `3.90 / 4.02 / 3.86 m`（v0.9.3 拉远约 7%）；各自 `side / lift / aimHeight / aimLift / rollDeg` 不同；
- 空间缓动先 14% 只走 4%，随后三次方减速到终点；
- `selectionTime = 0.86` 时姿态完全到位，镜头约 0.16s 后停止；
- 背板与信息在 `0.56`（镜头已基本转到位）开始显现，允许比镜头略晚收尾。

**减弱动态：**

- 根元素 `.reduce-motion`；
- 关闭循环动画、菜单入场、标题 bounce、背板旋转与弹出；
- 标题退场改为即时隐藏（`hideStart(0)`）；
- 卡片入场缩短到 0.01s；
- 弹簧反馈直接返回、不播放；
- 镜头 `setReducedMotion(true)`，选角摆镜/漂移关闭；
- 系统 `prefers-reduced-motion` 影响初始设置默认值。

---

## 3. 界面状态清单

| ID | 界面 | 状态/入口 | 主要交互 | 关闭/离开 |
| --- | --- | --- | --- | --- |
| boot | 角色装载 | 页面启动，`main.ts` 预载原生角色数据 + 菜单 GLB | 进度条与「正在装载角色 x / y」 | 成功后进入正式加载 |
| loading | 地图加载 | 角色就绪后创建 `GameApp` | 进度条、MB 文本、错误文本 | 加载成功自动隐藏 |
| title | **attract 标题页（默认）** | 加载完成后自动进入；`/` 与 `/ui.html` 默认 | 点击/轻触任意处开始；标题弹性退场；10s 后进入静态低功耗海报 | 进入大厅 |
| lobby | 装货区（副主页） | 标题页点击后进入；`?screen=lobby` 直达 | 三人原生菜单 GLB 投递演出；换人；开跑；右下声音/设置 | 选角/跑局 |
| select | 角色选择 | 大厅「换个人跑」或 `?screen=select` | 左右箭头、滑动、技能槽、返回、开始逃跑 | 退场回大厅 / 开始 |
| settings | 设置 | **仅大厅右下齿轮** | 画面质量、动态效果、关闭；遮罩/Esc | 回到大厅 |
| cutscene | 开场分镜 | 点击开始逃跑后，约 10.7s（无头） | 无交互 | 自动进入跑局 HUD |
| run | 跑局 | 过场结束或 `?autostart=1` | 滑动/键盘操作；HUD 数字；5.2s 操作提示；右上暂停键 / P / Escape | 碰撞进入结算 |
| pause | 跑局暂停 | 跑局中按暂停键 / P / Escape，或窗口失焦、切后台自动触发 | 全屏 HOLD 海报；继续 / 重新开始 / 返回大厅；继续后 3 拍倒计时 | 恢复跑局 / 重开 / 大厅 |
| gameover | 结算 | 碰撞后 | 分数、清单、再跑一次、返回大厅 | 重开/大厅 |
| loading-error | 加载错误 | 角色或地图 GLB 加载失败 | 显示错误文本 | 刷新页面 |

### 3.1 各状态不可互串的规则

- `menuMode='run'` 且未结算时，菜单、齿轮、选角全部隐藏；
- **跑局暂停不改变 `menuMode`**：由 `runPause: 'running' | 'paused' | 'countdown'` 驱动。暂停时世界更新、计时、输入全部冻结，HUD 保留为背景；`countdown` 期间世界仍冻结，3 拍结束才恢复；
- 窗口失焦（`blur`）或 `visibilitychange` 隐藏时自动暂停，标记 `pause.automatic=true`；手动暂停与自动暂停共用同一海报，自动暂停不额外弹系统提示；
- 暂停中禁止开始新的手势；暂停前已入队的输入在暂停时清空（`input.setEnabled(false)`），恢复后不会“补做”一次转向/跳跃；
- 结算浮层打开时，跑局 HUD 保留为模糊背景，结算卡片抢占视觉焦点；HUD 不接收指针事件；
- 返回大厅后 `session.hasStarted=false`，路线、模型、镜头重置；
- 设置不改变 `menuMode`，关闭后回到大厅；
- **标题页没有齿轮与声音按钮**，点击/轻触任意处只负责开始，不会误触设置；不再响应全局键盘；
- 选角页齿轮与声音全部隐藏，设置只从大厅打开；
- 选角飞行中输入被锁定：连点只把**最后一次方向**存入单槽队列，落地后才执行，绝不在贝塞尔途中改目标；
- 选角选择会同步跑局角色、HUD 名字与大厅色块，返回大厅保留上次选择；
- 大厅 → 选角、选角 → 大厅都没有全屏擦除动画；选角用自身 `.leaving` / `.back` 退场，避免“闪没”。

---

## 4. 屏幕规范

### 4.1 角色装载 `boot-screen` 与地图加载 `#loading`

**角色装载（`src/main.ts`）：**

- 页面启动即插入 `.boot-screen`，`role="status"` + `aria-live="polite"`；
- 品牌字「氮氮快跑 / DANDAN RUN」+ 进度条 + 「正在装载角色 x / y」；
- 并行加载三角色原生数据（`public/assets/fidelity/characters` 的 JSON / 共享动画 bin / 贴图）、三角色菜单 GLB（`*-menu.glb`）与开场 GLB；
- 失败时显示「角色资源加载失败：…」，`.failed` 状态保留错误信息，不进入游戏；
- 成功后淡出 460ms 并移除，再创建 `GameApp`。

**地图加载 `#loading`：**

- 居中：品牌字「氮氮快跑」+ 英文 + 进度条 + 文本；
- 背景：深蓝径向渐变；
- 进度条 10px 高、圆角、黄→珊瑚渐变；
- 文本显示「加载地图资源… x / y MB」；
- 加载失败时 `showError()` 把文本替换为「资源加载失败：…」且进度条归零；
- 装饰标题有 bob 动画，减弱动态下关闭。

### 4.2 attract 标题页 `#start-screen`

> 加载完成后**默认**进入。背后是真实大厅 3D 场景，不是静态图或预制视频。

**层级（自后向前）：**

1. 大厅实景 + attract 镜头漂移（与大厅同一台相机，不额外加载场景）；**三名角色与投掷物全部在场**，由毛玻璃软化，不再隐藏；
2. `.start-blur`：**76px** 高斯模糊 + `saturate(1.18)` + `brightness(0.92)` + `contrast(0.62)`，再叠四层径向/线性压暗；上方叠奶白高光 `::before`（screen 混合）与 3px 网点颗粒 `::after`（overlay），`inset: -56px`、`scale(1.05)` 避免边缘透明；`.start-screen` 自身带 1px 内描边与顶部内高光；
3. `.title-mark` 内的字标同体涂鸦 SVG + 四字标题锁组；不再有独立 `.start-splatfield`；
4. 顶部无工具键、无齿轮、无声音按钮。

> **v0.7.1：** 标题页不再有 `.start-halo` 相间条纹/风车，也不再有 `.start-alt`「或按任意键」。**v0.13.0：** 角色组重新可见，`debugState().lobby.actorsVisible` 在标题与大厅都为 `true`；attract 显示 10s 后 `title-idle` 启动：取消 rAF、冻结最后一帧 WebGL、用静态 CSS `filter: blur(48px) saturate(1.12) brightness(0.82)` 替代每帧 `backdrop-filter`（计算值为 `none`），点击立即恢复。

**字标同体涂鸦（v0.13.0 起，v0.14.0 扩展）：**

- `Hud` 输出 `.title-mark > .title-graffiti.start-graffiti + .start-title-cn.wordmark-cn`；`.title-mark` 为 `position: relative; isolation: isolate`，涂鸦 `position: absolute; left/top: 50%; z-index: 1; width: 128%; aspect-ratio: 640/340; transform: translate(-50%, -50%) rotate(-0.8deg)`，字标 `z-index: 2`。**宽度只由字标宽决定，绝不用 `vw` 或 `100vw`**，因此桌面放大字号时装饰按比例增长，不会糊满整屏。
- `titleGraffiti(prefix)` 生成 9 套印刷层：撕边墨块（rough 滤镜）+ 奶白纸底 + 珊瑚错版、轨道环 + 星形、双喷溅、半调网点、缎带下划线、火花、`B2 / INK CREW` 胶带、`RUN CLUB` 圆印章、套准十字与滴痕。左/右边缘的胶带、印章、轨道已收进安全区；不写虚构署名。
- **v0.14.0 新增四枚 2D 卡通爆炸**（`.tg-burst` a/b/c/d；a/b/d 各 4 根动作射线，共 12 根，c 只有外圈与内芯）、**14 个圆点 + 3 条速度线的喷漆雾**（`.tg-spray`）与右上角**氮氮纯色剪影跑者**（`.tg-runner`，`translate(520 42) scale(0.66)`，140 单位轨道、两帧交替摆腿、围巾/速度线/尘土，头脸统一 `var(--tg-plate)` 纯色，不描五官）。剪影只作装饰，不接入玩法、不占 HUD 热区；430 宽下约占字标右上角 70 × 46px。
- 大厅 `.lobby-graffiti` 使用 112% 紧凑版，`translate(-50%, calc(-50% + 22%))` 整体下移自身高度的 22%，使顶部轨道/胶带不再被页顶裁切；大厅隐藏重复的 `INK CREW` 胶带，只留圆印章。
- **分层进退场（v0.14.0）**：入场按墨块 → 轨道/星 → 爆炸 → 喷溅/网点 → 缎带/滴痕 → 胶带/印章/套准 → 火花 → 跑者/轨道的顺序错峰，单层 0.30–0.60s；idle 阶段爆炸轻呼吸、喷溅闪烁、滴痕缓慢渗下、跑者两帧摆动配合轨道滚动。退场每层各有独立关键帧（`tg-burst-out-a/b/c`，d 复用 c 并单独排期；`tg-spray-out`、`tg-drips-out`、`tg-slab-out`、`tg-sticker-out`、`tg-runner-out`、`tg-track-out` 等），与四字 `start-letter-out` 同时开始、各自 0.24–0.40s 离开；整张只用 `tg-field-fade` 0.16s 延迟 0.34s 收尾，不再是整层一起淡出。
- `#ui.title-exiting { z-index: 20 }`：退场 560ms 内把 UI 层抬到 `.menu-root`（z-index 15）之上，否则擦除/甩出会被大厅层盖住而不可见；`showStart()` 时清除该类。这是 v0.14.0 修复“点击后标题直接消失”的关键，不要改回固定 z-index。
- 减弱动态：所有进场/退场动画压到 0.001ms，直接切到终态；标题页仍只响应点击/轻触。

**布局：**

- `.start-screen` 使用 `justify-content: center`，标题组**在手机屏幕正中**，不靠 9vh 顶部内边距定位；
- `.start-stage` 纵向居中，`gap: clamp(20px, 4.8vh, 44px)`，宽 `min(100%, 430px)`；
- 中文标题 `font-size: clamp(64px, 22.2vw, 118px)`，`--font-title`（首选 KN Bobohei，回退 ZCOOL / Smiley Sans），`font-synthesis: none`，4 个字逐字弹入，整体轻微旋转；不再横向拉伸字形；
- 英文 `DANDAN / RUN` 为墨底纸字标签；徽章「无限走廊 · 坚持更远」珊瑚底；主提示「**点击任意处开始**」为米白胶囊 + 橙色圆点 + 浮动；v0.9.1 起英文标签的间距收紧到 `clamp(22px, 6vw, 30px)`，跟着单层套色板的下缘走；
- **标题印刷层（v0.9.1）：只允许一个偏移套色叠层。** 字面 = 米白纸面 + 半调网点（`::before` / `::after`，`background-clip:text`）；深度 = 粗墨描边（`--wm-stroke` 9–13px）+ 一层角色色/青柠色套色板（偏移 `0.13em / 0.195em`），板自身只带 `0.025em` 墨色边；不再叠加第二、第三层彩色实心副本，也不再额外复制描边幽灵。大厅标题沿用同一规则，套色板随所选角色换色。
- 底部仍保留低对比操作说明「滑动转向 · 上滑跳跃 · 下滑翻滚」，它只作提示，不承担开始入口；
- 10s 低功耗海报由正式游戏的 `GameApp` 驱动；`/ui.html` 没有 WebGL 渲染循环，不实现该冻结逻辑；
- 标题整体有 `drop-shadow`；背后角色被 76px 模糊与奶白玻璃软化成色块，不再有清晰面部与标题抢读。

**交互/状态：**

- 整屏（`#start-screen`）监听点击，任意位置开始；**不再监听全局键盘**，也不显示「或按任意键」；
- 点击后 `.leaving`：涂鸦各层独立退场（0.24–0.40s，`tg-field-fade` 仅 0.16s 收尾）+ 四字 `start-letter-out` 0.36s 错峰 + 标题组 `title-stage-out` 0.54s（压扁 → 上抛 → 缩小旋转消失），模糊层 0.5s 后淡出；`#ui` 在退场期加 `.title-exiting`（z-index 20），560ms 后 DOM 隐藏，减弱动态为 0ms；
- attract 显示满 10s 且仍在标题页时进入 `title-idle`：`titleIdle=true`、根元素 `.title-idle`、取消 rAF、冻结 WebGL 最后一帧；点击先唤醒再开始，切到大厅后不会重新触发；
- 无加载/禁用态；`enterMenu()` 幂等；
- 键盘可访问性：`.start-tap` 是原生 `<button>`，可用 Tab 聚焦后 Enter/Space 激活；整屏仍由点击监听承担主要入口。读屏用户是否容易发现该按钮仍未实测（见 §7.2）。

**已知缺口：**

- 76px `backdrop-filter` 在移动 GPU 上的成本、发热与低端机降级策略未验证；奶白 `::before` 与网点 `::after` 的叠加观感也只在无头截图里看过；
- 10s 冻结海报只在 SwiftShader 无头环境验证了状态与帧停止（含 `title-idle` 下 `backdrop-filter: none` 与静态 `blur(48px)`），真实 iPhone 的省电/降温幅度未测；冻结帧不含动态细节，画面会静止；
- 涂鸦的 SVG `feTurbulence` / 多重半调 / 12 根爆炸射线 / 剪影跑者两帧切换在低端 GPU 的栅格化与合成成本未测；无头 SwiftShader 在重滤镜下截图会延迟，不能把首帧缺字当作运行时缺陷；
- 剪影只证明是纯色装饰与独立图层，真实屏幕上 70 × 46px 的识别度、围巾与速度线是否糊成一团需真机判断；
- attract 漂移很轻（4 s 内约 0.1 m），小屏上是否“看得出来”需真机判断；
- 标题 4 字、涂鸦与英文/徽章在 320px 宽下的换行与视觉密度已截图，但仍需真机检查。

### 4.3 大厅 `#lobby-screen`（副主页）

**层级：**

1. 左上：`BUOYANCY LAB · B2 STAGING` 小标签 + **超大「氮氮快跑」** + 英文标签 + LED 状态条；
2. 左下：`ON DECK` 船员票（色块、中文名、拉丁名、吐槽引语）；
3. 左下行动区：「换个人跑」(ROSTER · 03，纸面) 与「拔腿就跑」(ESCAPE NOW，荧光绿) **纵向排列**；
4. 右下：`.utility-rail`，自上而下为**封面（返回标题页）→ 声音 → 设置**，三个 46 × 46 圆形工具键（`#menu-home` / `#menu-sound` / `#menu-gear`）；
5. 底部提示在小屏隐藏，不再占位。

**视觉：**

- 标题使用 `--font-title`（首选 KN Bobohei，回退 ZCOOL / Smiley Sans Oblique），`clamp(80px, 25vw, 128px)`，`font-synthesis: none`，描边 `clamp(3.4px, 1.08vw, 6px)`，两层硬阴影：角色强调色 + 墨黑；
- 标题后与标题同宽的 `.title-graffiti.lobby-graffiti`（112% 字标宽、整体下移 22% 自身高度；隐藏重复 `INK CREW` 胶带，只留圆印章），不再是按视口铺开的 `.title-blot` / `.title-splatfield`；外加 `letter-pop` 逐字入场；
- 标题锁组 `title-bounce-in` 0.84s，占住屏幕上半部分，左侧起点 18px + 安全区；
- 行动区宽 `min(calc(100vw - 104px), 344px)`，v0.9.3 按钮默认 `min-height: 76px`（短屏/≤360px 约 68px），纵向排列并给右下工具列留出走廊；
- **v0.9.3 CTA**：不再是完整规矩卡片。`::before/::after` 只提供不规则墨形、珊瑚套色与纸面/青柠半调承托；左侧 52px 角色 roster / 奔跑 run SVG 图标气泡、独立 `ROSTER · 03 / ESCAPE NOW` kicker、破框中文与右侧开放箭头组成横向锁组；两按钮分别旋转 −1.8° / +1.1°。保留 `#open-select` / `#lobby-run` 和原点击逻辑；
- 右下工具列 `right: max(12px, safe-right)`、`bottom: 16px + safe-bottom`，纵向 `gap: 10px`，三键同尺寸、图标 20px 描边。

**3D 演出（背景层）：**

- 三名真实原生菜单 GLB 角色按大厅原站位站立：`(25.0119, 0.012, 0.2458)`、`(24.323, 0.012, -1.336)`、`(24.613, 0.012, 1.775)`；yaw `-0.5095 / -0.0385 / 0.2582`；角色缩放 `1.75`；
- 投掷为 `Nannan_ThrowLoop`：循环 `7/30 s`、释放相位 `2/7`，飞行 `0.65 s`、重力 `28`，全部飞向同一 `throwTarget (25.5357, 0.1238, 10.584)`；
- 喷漆罐 `0.085 × 0.047 × 0.149`，同色残影，落地生成漆斑与拟声字；
- 大厅相机 `(19.2641, 1.7548, 0.517)` 朝 +X；水平 FOV `78.57881°`，430 × 932 下约 `91.43°` 垂直 FOV；
- 标题页复用同一场景与相机，只叠加 attract 漂移；v0.13.0 起角色组在所有菜单状态都可见（v0.12.1 曾隐藏，已撤销），开始后不会出现“换了一套背景”的跳变；

**交互/状态：**

- 「换个人跑」进入选角；「拔腿就跑」进入开场过场；
- v0.12.1 封面键返回 attract 标题页（`Menu.onTitle` → `GameApp.enterTitle(false)`，纯 UI 为 `goTitle()`）；返回后角色仍在玻璃后、工具列隐藏，点击标题再回大厅时演员恢复；这是大厅唯一的封面入口，不要删除；
- 右下声音键切换 `UiSettings.sound` 并持久化；设置键打开对话框；
- 角色名/色块与选角选择同步（单一 `selected` 状态）；
- 按钮依次 `card-pop` 0.55s（延迟 0.18 / 0.26s）；标题页点击后的入场与大厅自身入场共用同一弹性语言。

**响应式：**

- `max-height: 760px`：标题降到 `clamp(56px, 18vw, 82px)`，行动区宽 `min(100vw - 96px, 320px)`，按钮 54px，工具键 42px（含封面键）；
- `max-width: 360px`：标题 `clamp(54px, 21.5vw, 76px)`，行动区 `min(100vw - 92px, 300px)`；
- 横屏兜底：标题 `clamp(40px, 9vh, 56px)`，按钮恢复横排；**横屏不是目标形态**。

### 4.4 角色选择 `#select-screen`

**层级（自后向前）：**

1. 3D 原生大厅舞台与三人投掷演出（站位、朝向、投掷目标不变）；
2. **六层双色半调放射背板**（`SelectBackdrop`，位于角色头部锚点后 `0.55 m`）；
3. 3D 选中角色（原生菜单 GLB + 粗墨线，描边 0.016）；
4. 前景巨型拉丁名 `DANDAN / LULU / TETE`（Cherry Bomb One，回退 Bagel Fat One，压在角色下缘）；
5. 左右 JUMP / ROLL 深色玻璃竖栏与纸片箭头；
6. 左上 `CREW FILE` 档案卡、吐槽引语与 tagline；
7. 顶部返回胶囊、`01 / 03` 计数器、`队友还在扔` 状态胶囊；
8. 底部三点指示器、`技能 / 道具预留` 说明与 `LOCK IN · RUN` 青柠主按钮。

**背板（v0.9.3 收缩与不规则射线）：**

- 六层广告牌：`rays / orbit / splatPrimary / splatSecondary / burst / shards`；主色 = 角色身体色，副色 = 其 180° 互补色（蓝→橙、红→青、绿→紫），饱和度 0.55–0.98、明度 0.36–0.64 夹取；
- `rays` 为 1024² Canvas 绘制的 20 楔形中心放射盘，Plane 从旧版 2.72 收为 **2.28 × 2.28m**；orbit 1.98m，两个泼溅 1.24/1.12m，burst 1.54×1.36m，shards 1.82×1.66m，让角色轮廓外留出更多场景；
- 每条射线用 `mulberry32` 生成固定 shoulder/tip/reach，外缘为长短不一的折线尖端；不是每帧随机，旋转时不会抖动或漂移；
- `rays` 以 `0.15 rad/s` 连续旋转（约 42s/圈），`orbit` 以 `-0.075 rad/s` 反向（约 84s/圈）；**不是一次性炸开**；
- 其余层依次延迟 0.02 / 0.05 / 0.11 / 0.16 / 0.10s 显现，单层 0.42s；没有任何矩形外框，透明间隙仍能看到大厅；
- group 缩放仍按相机距离/FOV 与固定 `FLIGHT_FRAME_REFERENCE = 2.72` 计算：`max(1, 2 × distance × tan(fov/2) × 1.14 / 2.72)`。**分母不得改成缩小后的 `SPECS[0].width`**，否则 group 会逆向放大并抵消美术收缩；
- 显现：`setSelected()` 先“上膛”，镜头到 `revealStart 0.56` 时才 `reveal()`；换人旧层 0.2s 剥离，新层同时上膛。

**镜头与站位：**

- 舞台站位沿用大厅；选角只移动相机，**人不动、镜头找人**；
- 进选角 `1.12s`、切人 `0.92s`、返回 `0.78s`；二次贝塞尔弧线；前 14% 只走 4%，随后长减速；
- FOV `36°`，距离 `3.90 / 4.02 / 3.86 m`（v0.9.3 拉远约 7%）；每角色独立 `side / lift / aimHeight / aimLift / rollDeg`；`aimHeight` 为身高的 0.51–0.525；
- Pose 使用原生菜单片段；`selectionPoseProgress = 1 − (1 − min(1, t/0.86))^1.7`，在 `0.86` 精准到位；镜头再晚约 0.16s 停止；
- `faceCameraYaw()` 让头骨正对镜头；定格后描边 `0.016`，不做 2D 海报化。

**选中 / 脱离选中的动作（v0.8.0）：**

- **进入**：`beginSelectedPose()` 用 0.28s 淡入原生菜单片段，暂停在 `holdFraction 0.985`；姿态（roll/shift）、面向、吐舌与描边由镜头进度同钟驱动。若有人在切换途中被选中，上一段选中 clip 会 `stop()`，不会两层叠加。
- **脱离**：`releaseSelectedPose(0.56)` 保留暂停的定格帧，同时让 `Nannan_ThrowLoop` 以 0.56s 淡入（与 release 同时长），姿态按 `smoothstep` 衰减；舌头缩回、描边从 0.016 回到 0.018。结束后才清空选中 action，并把 root roll/shift 归零。
- **触发点**：`GameApp.applyCharacter()`（切人）与 `exitSelect()`（返回大厅）都调用 `lobby.setSelected(index, true)`；只有选角界面使用 smooth，标题/大厅/跑局的模式切换仍是硬切（`smooth=false`）。减弱动态时跳过混合，直接复位。
- **朝向**：脱离期间 root 转向大厅站位的速率从 8.5 降到 4.6，看起来像“收势回队”，不是瞬间拧回；投掷道具立即隐藏，避免把特写道具带回大厅。
- **可观测**：`debugState().lobby.actors[].release` 返回 `{ releasing, progress, roll, shift }`；`test:menu` 用 `debugPause()` + `debugStep()` 确定性断言 0.18s 时 `progress≈0.32`、0.78s 后归零。

**布局（430 × 932 基准）：**

- 全屏；顶部按钮/胶囊避让安全区；选角页隐藏齿轮与声音；
- `CREW FILE`：`top: 70px + safe-top`，左 14px，深墨 88% 底，左侧 6px 角色色条，`rotate(-2.4deg)`；
- 吐槽卡：`top: 122px + safe-top`，左 18px，米白纸面，最大宽 `min(61vw, 248px)`；
- tagline：`top: 197px + safe-top`，9.5px，纸面 86%；
- 拉丁名：`bottom: 21.5% + safe-bottom`，基础 `clamp(46px, 14.6vw, 68px)`；4 字母 `clamp(64px, 20vw, 92px)`，5 字母 `clamp(56px, 17vw, 80px)`；6 字母 `DANDAN` 回落基础字号；白色填充 + 4px 墨描边 + 角色色/钴蓝/墨黑三层硬阴影；v0.9.0 每个字母 `<span data-ch>` 带一层 `z-index:-1` 的橙色半调底印（偏移 6px/7px），只做套印毛边，不盖住白字；
- 计数器（v0.9.0）：外框是 76 × 36 的深墨芯片，`01` 数字绝对定位 `top:-5px; right:-7px`，34px 青柠粗斜体 + 墨描边 + 珊瑚/墨双层挤出 + 橙色描边幽灵，明显冲出芯片；`/03` 留在左下；
- 档案卡（v0.9.0）：`.file-role` 使用 `width:max-content` 与负右外边距，中文名越过卡片右缘；tagline 字号 18px；
- 数值圆环（v0.13.0）：`.stat-column` 为 104px 圆座，`bottom: 244px + safe-bottom`，左/右 13px，跳跃 -3.4°、翻滚 +3°；奶白 `.stat-ring`（4px 墨边、内高光、`0 7px 0` 墨挤出 + `0 12px 0` 角色色板）、`conic-gradient(from 212deg)` 进度弧、-8px 虚线轨道、内缩 22px 的深墨 `stat-mount`（未来旋转 3D 武器位）、纸质 `JUMP/跳跃`、`ROLL/翻滚` 帽签、底部 Titan One 数值章 82 / 68 + “示意”。不再有 56px 竖栏、玻璃背板与滚动距离条；
- 桌面 ≥700 宽：圆盘收进 820px 舞台轨（`left/right: max(24px, calc((100vw - 820px)/2))`），不再贴视口边缘；
- 箭头：46 × 58px，`top: 48%`，纸面 + 5px 墨阴影 + 橙色第二层；≤620 高短屏上移到 45% 并缩为 44 × 54，让开圆盘帽签；
- 主按钮：`min-width: min(76vw, 306px)`，青柠底，`LOCK IN · RUN`，0.46s 延迟 0.20s 弹入；v0.9.0 标签右侧是墨色箭头圆章；
- 信息错峰：file 0.06 / quip 0.10 / tagline 0.14 / stats 0.12、0.16 / 拉丁名 0.04 + 0.03×字序 / 按钮 0.20；单项 0.44–0.52s。镜头落位时信息基本收齐，最多晚约 0.26s。

**短屏兜底（v0.9.0，`max-height: 620px`）：**

- 数值圆环收至 76px、列底抬到 196px；帽签/数值章/图标同步缩小；箭头缩为 44 × 54 并上移到 45%，避免与帽签相接；
- 拉丁名降到 `bottom: 120px` 并整体缩小；底部三点指示器 `.select-dots` 直接隐藏（320 × 568 上会与名字/CTA 抢位）；
- `就你了，开跑` 按钮与提示条同步缩小，保证 320 × 568 无横向滚动、无重叠。

**交互/状态：**

- `.seeking`：身份层、吐槽、tagline、竖栏、拉丁名、底栏全部收起，只显示 `CAM FINDING / 镜头正在找人`；底部按钮保持可点，避免锁死流程；
- `.revealing`：从 `revealStart` 开始错峰入场；`revealSelectInfo()` 由镜头时间驱动，不等定格；
- `.frozen`：定格后移除 seeking，保留已入场信息；镜头冲击、油墨脉冲、髋部冲击环同时发生；
- 切换退场（v0.13.0）：旧信息 `.leaving` 下身份贴纸/吐槽/名字/底栏 0.32–0.36s 左滑或下坠；两侧圆座 0.4s 先蓄力再下沉旋转剥离，盘体/帽签/数值章分层退出；新信息在镜头基本转到位后重新入场（`revealStart 0.56`），没有闪没；
- **输入锁与单槽队列（v0.7.1）**：`showSelect()` 与每次 `shift()` 都把 `selectInputLocked` 置 true；飞行中再次点箭头/滑动只把最后一次方向写入 `queuedShift`，不改当前贝塞尔目标；`freezeSelect()` 落地后调用 `unlockSelectInput()`，若队列非空则立即执行那一次方向；最多积压 1 次，且不会出现“镜头中途急转”；
- 返回大厅：`.back` 整层 0.4s 淡出 + 顶部上移 + 箭头淡出，应用在 450ms 后换场景；
- 左右箭头循环切换（`clampCharacterIndex` 取模）；非按钮区域水平滑动超过 `max(30px, 5vw)` 且明显大于垂直位移时切换；
- 切换同步 3D 模型、`--char-accent`、`--char-body`、中文名、拉丁名、吐槽、tagline、点阵、大厅色块与跑局角色；
- JUMP / ROLL 圆环是**未来技能 / 道具 / 旋转 3D 武器占位**，不参与玩法；数值章与底部说明标注“示意 / 当前无属性加成”。

**定格反馈：**

- 相机冲击 0.46s：横向 ±0.021 m、纵向 0.014 m、roll 0.0065 rad，指数衰减；
- 油墨脉冲：`rays` 短暂 +1.9 rad/s、`orbit` −0.9 rad/s，随后回到常速；
- 髋部冲击环：角色髋部下方 1.18 × 0.56 m 的压扁环形墨迹，0.42s 内扩到 1.62 × 1.18 并淡出；
- **没有**“一圈边缘闪光”，**没有** 2D 海报冻结（`setPrintFrozen()` / `style2D` 在 v0.7 保持 0）；反馈不遮脸。

**已知缺口：**

- 背板双色在真机上的对比、摩尔纹与面部补光未验收；
- 360px 宽下 6 字母 `DANDAN` 与竖栏间距接近下限（CSS 只有 4/5 字母分档，6 字母回落基础字号）；
- 特特源 prefab 仍名 `TeteTemporary`；
- 吐槽、tagline 与技能占位为开发期创作。

### 4.5 设置 `#settings-screen`

**层级：**

1. `CONTROL PANEL` +「设置」；
2. 画面质量：流畅 / 高清；
3. 动态效果：标准 / 减弱；
4. 持久化说明 + 版本号；
5. 关闭设置。

**布局：**

- 全屏遮罩，`backdrop-filter: blur(9px)`；
- 卡片宽 `min(88vw, 352px)`，4px 硬边，纸面点阵，顶部胶带；v0.9.0 起改为不规则撕角圆角、珊瑚硬影 + 黄色胶带，标题带黄色/墨色双层错位，分段控件轻微斜切；
- 行间虚线分隔；
- 分段按钮最小 48 × 44px，选中为墨色底米白字；
- 关闭按钮为主按钮，占满卡片宽度。

**交互/状态：**

- **只从大厅右下齿轮打开**；关闭按钮、点击遮罩、Esc；
- 选择即保存（`dandan_ui_settings_v1`）并立即应用；
- `role="dialog"`、`aria-modal="true"`、`aria-labelledby`；打开后聚焦首个选中项，背景 `inert`，`Tab` 在面板内循环，关闭后焦点回到齿轮；
- 版本标签：正式游戏 `v0.14.0 · THREE r186`；纯 UI 入口覆盖为 `v0.14.0 · PERSONA HUD`；
- 默认值：高清 + 标准；系统减少动态时默认减弱；
- **声音不在此面板**，由大厅右下 `.utility-rail` 的声音键直接切换（持久化 `sound: on|off`）。

**已知缺口：**

- 不是原生 `<dialog>`，读屏器对 `inert` 的支持需复核；
- 对比度已提高，但未做 WCAG 全量审计。

### 4.6 开场分镜 `#cutscene`

- 点击开始逃跑后由 `OpeningDirector` 接管：`blackout 0.4s → overview 1.2s → launch → window → approach → following`；
- 黑屏使用 `beginBlackout()` 的硬切 0.4s，不做淡入；
- 后续为 3D 分镜（总览、近景起跑、玻璃栈道切镜、回到背后跟随），无头环境总时长约 10.7s；
- `#cutscene` DOM 只承担开场黑屏；结束进入跑局 HUD；
- 窗口 / 玻璃栈道镜头的亮度与内容仍未验收。

### 4.7 跑局 HUD `#hud`

**分区（v0.14.0 回调放大，左右双列）：**

1. 左上纵向栈 `.hud-stack`（自上而下，顺序固定）：
   1. 本局分数 `SCORE / 本局分数` —— 最大、最亮，数字**左对齐压在小标签上、向右大幅冲出**；
   2. 奔跑米数 `DISTANCE / 奔跑米数` —— 同款窄标签，数字同样向右越界；
2. 右上纵列 `.hud-side`（自上而下）：
   1. 暂停键 `#pause-button` —— 50px 方形（≤360 为 46px），鲑红/墨色印刷章，44px 以上点击区，`aria-label="暂停跑局"`、`aria-haspopup="dialog"`、`aria-expanded` 随海报同步；
   2. 金币 `COINS / 哈弗币` —— 窄标签 + 哈弗币章（DOM 为 20×20、`object-fit:contain`；`<img>` 标记仍写 18，但 CSS 覆盖为 20），**镜像构图**：数字右对齐、向左冲出轨面，背板固定 138 × 68px（≤360 为 126 × 68px）；
3. 右下：角色名 + LED（随所选角色更新，撕裂墨块 + 珊瑚硬影）；
4. 底部居中：5.2s 操作提示纸票（左 8px 珊瑚边、drop-shadow 跟随撕边）。

**核心构图（v0.14.0 回调放大，左栈 + 右列镜像）：**

- 左栈保持 v0.9.2 规则：分数/距离背板为**固定像素窄标签**（宽 75px，分数板高 83px、距离板高 60px），数字左对齐、只向右越界；`.hud-stack` 宽 `clamp(132px, 35.5vw, 158px)`、gap 8px；
- 右列 `right: max(10px, safe-right)`、`top: calc(14px + safe-top)`，暂停键与金币板间隔 11px；430 档 `side` 包围盒 139 × 130（左缘 281、右缘 420），与左栈右缘 168 之间保留 113px 空隙，不遮挡角色；
- 金币板固定宽度（138px；≤360 为 126px），数字**右对齐**（`right: 30px`、`transform-origin: right top`；≤360 为 26px），位数增加只向左越界：430 档左越界 66px、390 55px、360/320 47px，数字右缘距墨块右缘 30px；标签 `[哈弗币章] COINS/哈弗币` 宽约 66px，贴在墨块右下，墨块固定 75px 宽，标签与章都完整落在墨块内；
- `check-hud-fit.mjs` 的 `breakoutLeftOk`（45–120px）、`sideOrder`（暂停键底边不得压金币板）、`pauseTap`（≥44 × 44px）、`iconInTag`（章在标签内）、`iconBesideCopy`（章在 `COINS` 文案左侧且不压字）、`tagOnPlate`（标签在墨块内）、`typeLarge`（≥48/34/34px）与 `onTab` 共同锁住镜像构图；
- 每个数字仍是三层印刷：
  1. 本色填充 + `-webkit-text-stroke` 墨描边 + `paint-order: stroke fill`（分数 2.8px、距离/金币 2.4px）；
  2. `::before` 用 `data-text` 重排一层**半调网点底印**（`background-clip:text`，偏移 5–7px / 6–8px）；
  3. `::after` 只用 `-webkit-text-stroke` 画**伪镂空幽灵**（珊瑚描边、无填充、向左上偏移）；
- 挤出阴影：分数 `2px 3px 墨 → 4px 5px 珊瑚 → 6px 8px 墨 → 9px 12px 13px 软影`；距离为 `2px 2px 墨 → 4px 5px 珊瑚` + 10px 软影；金币改用银色 `2px 2px 墨 → 4px 5px --silver-deep` + 10px 软影；字体为 `var(--font-num)`（Titan One）粗斜体 + `tabular-nums`，仅数字使用；
- **有意删除**：v0.9.0/v0.9.1 的珊瑚泼溅 SVG、分数斜杠与距离/金币 L 形角括号已移除——窄标签没有落点，保留会变成贴边漂浮碎片；不要再恢复；
- 标签芯片 `.hud-tag` 贴标签左下，英文 8px / 中文 6.5px（≤360 提到 8/8px），`skewX(-7deg)`、左侧 2.5px 强调色条；金币标签为横向 `[章] COINS/哈弗币` 芯片，强调色为银色、右侧 2.5px 银条；
- 三块板 `hud-slam` 依次甩入（0 / 0.09 / 0.17s）；`.hud` 仍 `pointer-events: none`，只有暂停键恢复 `pointer-events: auto`。

**尺寸与数字稳定性：**

- `.hud-stack`：`width: clamp(132px, 35.5vw, 158px)`，`top: calc(14px + var(--safe-top))`，`left: max(12px, env(safe-area-inset-left))`，gap 8px，整体 `rotate(-1.2deg)`；430 档包围盒 156 × 154（底缘 165px），390 档 142 × 154，320 档 131 × 154；
- 分数板高 83px、距离 60px（`--hud-rot` 分别 -0.6 / 0.8deg）；分数/距离背板体为 75px 窄标签；分数字形 `clamp(53px, 14.2vw, 62px)`、距离 `clamp(37px, 9.7vw, 43px)`、金币 `clamp(37px, 9.9vw, 44px)`；
- `.hud-side`：`right: max(10px, env(safe-area-inset-right))`、`top: calc(14px + var(--safe-top))`、固定 138px 宽（≤360 为 126px）；暂停键 50px（≤360 为 46px），与金币板间隔 11px；430 档整列 139 × 130（包围盒含 0.6° 旋转）、暂停键 51 × 51（含旋转）、金币板 138 × 68；
- 金币数字 `right: 30px`、标签右贴 0、`transform-origin: right top`，`top: -5px`；分数/距离数字仍左锚；四档字号不会因换列而缩小；
- 距离无空格后缀，如 `1,234m`；分数 `toLocaleString('en-US')`；金币整数；`setValue()` 同步 `textContent` 与 `dataset.text`，保证半调底印与实时值一致；
- 四档最长值（`12,345 / 9,999m / 999`）见 §5.2。

**断点：**

- `≤360px`：金币板收为 126 × 68px、暂停键 46px、金币数字右缘 26px；左栈 128px；分数/距离字号回到 53 / 37px，金币 37px；标签 b/i 提到 8/8px；结算继续压缩；
- v0.9.1 的 `≤340px` HUD 覆盖块已删除；
- `.hud-stack { max-width: calc(100vw - 20px) }` 兜底；`max-height` 不收缩 HUD。

**提示：**

- 文案：左滑/右滑 转向 · 上滑 跳跃 · 下滑 翻滚；
- 展示 5.2s 后隐藏；
- 票券造型：米白纸面、2px 墨边、左侧 8px 珊瑚边、撕角 `clip-path`、`drop-shadow(4px 4px 0 墨)`、`rotate(-0.7deg)`；`≤360px` 允许换行。

**层级关系：**

- HUD 不接收指针事件（`pointer-events: none`），不阻挡滑动手势；只有 50px 暂停键恢复指针事件；
- 430 档左栈底缘约 165px、右列底缘约 143px，均不进入角色/障碍主视野；分数向右越界约 133px 后右缘约 217px，与右列左缘 281px 仍留 64px 空隙；
- 右列与右下角色标签、底部提示不重叠。

**暂停海报 `#pause-overlay`（v0.10.0）：**

- 全屏遮罩 + 纸面海报卡：顶部胶带、珊瑚 `HOLD!` 印章、`RUN HELD · 跑局暂停` kicker、超大标题「先喘口气」、说明行；手动暂停文案为「路线、追逐与计时均已冻结」，自动暂停为「切到后台，已为你自动暂停」；
- 三个操作：`#pause-resume`「继续逃跑」主按钮（play 图标 + 开放箭头）、`#pause-restart`「重新开始」、`#pause-lobby`「返回大厅」；高度均 ≥44px，键盘 `Escape` / `P` 可继续；
- 继续后同一海报切为 `counting` 态：卡片隐藏，只显示 `GET READY · 准备继续`、`3 → 2 → 1` 与「稳住，马上开跑」。每个数字重触发 `pause-count` 弹跳（`.beat`），不是静态换字；倒计时期间世界仍冻结，归零才恢复；
- `role="dialog"`、`aria-modal="true"`、`aria-labelledby="pause-title"`；打开后焦点到「继续逃跑」，Tab 在海报内循环，关闭后焦点回暂停键；`#pause-countdown` 为 `role="status" aria-live="polite"` 并在继续时接管焦点；
- 暂停键 `aria-expanded` 与海报同步；海报盖在 `#hud` 上方，结算/大厅/重开时统一调用 `hidePause()`，不残留焦点或计数；
- 减弱动态下弹跳/胶带摆动关闭，计数改为静态换字；`≤360px` 卡片与倒计时缩小（倒计时数字下限 116px）。

### 4.8 结算 `#gameover`

**层级（v0.9.3，涂鸦图标 + 撕裂海报拼贴）：**

1. 背景巨型淡墨 `RUN / ENDED`、两张黄色胶带、`CRASH / 撞击结算` 印章与星形冲击底纹；
2. `RUN ENDED · 本局记录` 与「这次跑到这里」，标题下压珊瑚涂鸦线，右侧有手绘箭头/星形 SVG；
3. 总分区：星形 score 图标 + `TOTAL / 本局得分`、巨型黄色分数、紧贴的「分」和 `NO. 001`，数字后压不规则墨色带；
4. 三条错位货运标签：距离 route、金币 coins、最佳 trophy 图标从撕纸标签左侧破框；最佳行保留黄色高亮；
5. 「再跑一次」撕裂黄色条纹 CTA（retry 图标气泡 + 开放箭头）与「返回大厅」独立纸面气泡（lobby 图标），均不小于 44px 高。

**布局与长值：**

- 遮罩 `rgb(6 7 10 / 52%)` + `backdrop-filter: blur(8px) saturate(0.85)`；卡片宽 `min(100%, 392px)`、`max-height: calc(100dvh - 44px - safe)`，纵向可滚动但 `overflow-x: hidden`；
- 卡片纸面点阵、不规则撕角圆角、墨/珊瑚硬影与顶部锯齿条保留；清单不再使用规整矩形底，而由 `::before` 画局部撕纸标签，三行分别旋转/横移；
- 常规总分沿用响应式大数字与 `::before` 幽灵描边。`showGameOver()` 按格式化文本长度写 `data-size`：`short < 8`、`long = 8–11`、`xl ≥ 12`；long 字号 `clamp(30px,9.6vw,46px)`，xl 为 `clamp(23px,7.2vw,34px)`，两者 `white-space:nowrap`，防止七位带千分位分数换成两行或把「分」挤出墨带；
- 清单数值右对齐，图标配文字双重编码，不依赖颜色区分；重试按钮 `::before/::after` 分别承担墨形与黄色撕纸，返回按钮用不规则圆角/硬影，不使用 emoji；
- `≤360px` 与 `≤640px` 高度断点压缩图标、标签、行高和操作区；320×568 常规与长值均无内部滚动、无横向溢出。

**状态：**

- 最佳分来自 `session.bestScore`，刷新页面后持久化；分数可能低于历史最佳，BEST 行始终显示历史最佳；
- 分数、距离、金币、最佳分仍由 `showGameOver(session)` 单一数据源写入；重试/返回沿用原事件，不在 UI 内复制玩法规则；
- `data-text` 由 `setValue()` 同步，大号分数与伪镂空幽灵不会脱节；`data-size` 只影响表现，不改数值。

### 4.9 界面转场与退场

- 大厅 ↔ 选角：**没有全屏擦除**（`#menu-wipe` 已删除）；进入选角由镜头飞行承担，返回大厅由选角层 `.back` 0.3s 退场承担；
- 标题 → 大厅：标题组 0.54s 弹性退场，模糊层同步淡出，DOM 560ms 后移除；场景本身不切黑；
- 选角切人：信息 `.leaving` 退场与相机重新定位并行，新信息在 `revealStart` 后入场；
- 开场：0.4s 硬切黑屏，不做淡入；
- 减弱动态：以上退场缩短/直接执行，不播放大幅位移动画。

### 4.10 纯 UI 入口舞台 `/ui.html`

**目的：** 在不改动正式游戏入口 `/` 的前提下，提供一份可直接评审、可移植的 UI 设计样张。

**共用组件：**

- `Hud`：加载、attract 标题、跑局 HUD、结算、黑屏过场；
- `MenuUi`：大厅、选角、技能栏、设置、声音总开关、揭示与退场；
- `src/style.css` + `src/ui/menu.css` 全部令牌、按钮、纸张、点阵、响应式、减弱动态与弹簧按压；
- `src/ui-preview/main.ts` 提供与正式游戏一致的标题 → 大厅 → 选角 → 跑局状态机与模拟数据；
- 只替换背景与数据源，不复制一套 UI DOM/CSS。

**CSS 货运舞台 `#ui-preview-stage`：**

| 图层 | 表现 |
| --- | --- |
| 顶棚 / 墙面 | 深墨蓝渐变、网格线、顶部灯带 |
| 地板 | 透视网格与渐隐，模拟装货区纵深 |
| 聚光 / 光柱 / 地面圆盘 | 角色位打光，大厅中央空位 |
| 水印 | 巨型描边 `DANDAN RUN`，选角时更明显 |
| 货箱 / 传送带 | 左右货箱剪影与动态传送带，强化货运主题 |
| 速度线 / 暗角 | 跑局加速感；结算时暗角加重 |

- 模式由 `data-mode="title|lobby|select|run|gameover"` 切换；标题模式复用 `.start-blur`（作用于 CSS 舞台而非 3D）；
- 强调色随所选角色变化（`--stage-accent` / `--stage-body`）；
- 无外部图片、无 WebGL、无 GLB。

**暂停样张（v0.10.0）：**

- 纯 UI 入口复用同一 `Hud` 暂停海报与 3 拍倒计时；`#pause-button`、`P` / `Escape`、`visibilitychange` 都会进入 `paused`，模拟距离冻结，继续后先走 3s 倒计时再恢复；
- `window.__dandanUi.getState().pause` 暴露 `{ state, countdown }`，供 `test:ui` 断言暂停/倒计时/恢复；
- 仍不模拟真实碰撞、追逐或路线；暂停样张只验证 UI 与状态机移植。

**内容边界：**

- 大厅中央与选角页**没有 3D 角色**；选角以角色拉丁名大字水印承担主视觉，属于有意的 UI 样张处理；
- 模拟跑局为演示：14.2 m/s、每 2.4 s 金币、18 s 自动结算，分数算法仅用于展示 HUD；
- 不含真实输入、碰撞、路线或镜头；不可用于动作/场景品质验收。

**入口与调试：**

- **默认进入标题页**；`?screen=title|lobby|select|run|gameover` 可直达；
- `window.__dandanUi.getState()` / `.goto(target)` / `.endRun()`；
- 设置标签 `v0.15.0 · PERSONA HUD`；
- v0.15.0 起 `MenuUi` 在这里拿到 `GlyphTurntables` 替身：选人道具盘与详情页只显示首字替身，不创建 `<canvas>`、不加载 three.js / GLB；
- 自动测试 `npm run test:ui` 从 `?screen=title` 开始，断言 `canvas:false`、无 3D 资源请求、无控制台错误、430/390/360 适配与暂停/倒计时/恢复。

**已知缺口：**

- 只做无头 Chrome 验证，未做物理 iPhone 与真机动效；
- CSS 舞台的观感与正式 3D 场景不同，评审时需明确“这是 UI 设计样张”；
- 共用组件的改动会同时影响两个入口，必须双入口回归。

---

## 5. 响应式与适配证据

### 5.1 目标断点

| 宽度 | 场景 | HUD 边距（测试 guard） |
| --- | --- | --- |
| 430px | iPhone 15 Pro Max 逻辑宽度 / 基准 | 14px |
| 390px | iPhone 14/15 / 常见竖屏 | 14px |
| 360px | 中小屏 Android/旧 iPhone | 10px（≤380 断点） |
| 320px | 极窄屏兜底 | 8px（≤340 断点） |

安全区：`.start-screen`、`.menu-screen`、`.utility-rail`、HUD、结算、提示均使用 `env(safe-area-inset-*)`；`index.html` 设 `viewport-fit=cover`。

### 5.2 HUD / 标题 / 圆环实测（v0.14.0 当前；v0.13.0 及更早为历史）

**v0.14.0 HUD / 标题 / 纯 UI 实测（`npm run test:menu` / `test:hudfit` / `test:ui`）：**

| 项目 | 视口 | 结果 |
| --- | --- | --- |
| 标题角色与毛玻璃 | 430 × 932 | `actorsVisible === true`（标题、home 往返、再进大厅三处）；`.start-blur` 计算 `blur(76px)`（断言 ≥68px），`::before` / `::after` 为 `radial-gradient`；按 `a` 仍停在标题；`debugSettleTitle()` 后 `backdrop-filter:none`、`#scene` 静态 `blur(48px)`（截图 `title-attract-idle.png`） |
| 分层涂鸦与退场 | 430 / 桌面 | 9 类印刷层内新增 a/b/c/d 四枚爆炸（a/b/d 各 4 根动作射线，共 12 根）、14 圆点 + 3 速度线喷溅、右上角两帧纯色跑者剪影与 140 单位轨道；各层独立退场，`#ui.title-exiting` 退场期 z-index 20；截图 `v014-graffiti-430.png`、`v014-runner-430.png`、`v014-leaving-a/b/c-430.png`、`v014-exit-{90,180,280,380}.png`、`v014-handoff-{140,250,370}.png`；层数与 z-index 为 DOM/截图复核，无逐层几何断言 |
| HUD 四档 | 430 / 390 / 360 / 320 | 注入 `99999 / 9999m / 9999` 后 `fits:true`；字号 61.06/55.38/53/53（分数）、41.71/37.83/37/37（距离）、42.57/38.61/37/37（哈弗币）；字体栈含 Titan One；金币板 138/138/126/126px；哈弗币文案、20×20 `contain` 图标、`iconInTag/iconBesideCopy/tagOnPlate/sideOrder/pauseTap` 全 true |
| HUD 越界（430） | 430 × 932 | 分数右越界 133px、距离 81px、金币左越界 66px（390 55 / 360 47 / 320 47）；金币数字右缘距墨块右缘 30px；暂停键 51×51 包围盒（≤360 46×46）；整栈 156×154、右列 139×130 |
| 选角圆环 | 430 / 390 / 320 / 桌面 | `statDom` 为 `JUMP 跳跃 82` / `ROLL 翻滚 68`；切人 `.leaving` 圆座 0.4s；v0.14.0 未改动圆盘结构，截图 `v014-select-430.png`、`v014-select-late-430.png`、`v014-select-desktop.png`；锥形弧角度、22px 武器座与帽签无 DOM 断言 |
| 纯 UI | 430 / 390 / 360 | `UI_TEST_OK`，版本 `v0.14.0 · PERSONA HUD`；封面/声音/设置三键均在视口内、无横向滚动；430 封面键 372,758→418,804（46×46）；`canvas:false`、0 个 3D 资源请求、0 控制台错误 |
| 全量回归 | 全部 | `typecheck`、`build`、`test:menu`、`test:hudfit`、`test:pause`、`test:gameplay`、`test:coins`、`test:lanes`、`test:lobby`、`test:ui` 均为 0；HUD/金币/车道/暂停数据见 `tools/*-v014.log` |

- 以上为无头 Chrome + SwiftShader；76px blur、SVG 撕边与 12 射线滤镜、剪影两帧、DPR 3 圆环/描边清晰度、真机发热与用户视觉签收均未验收；自动测试通过 ≠ 视觉/商业验收。

**v0.13.0 圆环 / HUD 缩体实测（历史）：**

| 项目 | 视口 | 结果 |
| --- | --- | --- |
| 标题角色与毛玻璃 | 430 × 932 | `actorsVisible === true`（标题、home 往返、再进大厅三处）；`.start-blur` 计算 `blur(76px)`（断言 ≥68px），`::before` / `::after` 为 `radial-gradient`；按 `a` 仍停在标题；`debugSettleTitle()` 后 `backdrop-filter:none`、`#scene` 静态 `blur(48px)`（截图 `title-attract-idle.png`） |
| 字标同体涂鸦 | 430 / 桌面 | `.title-mark` 内 9 层 SVG，标题 128% / 大厅 112%，四字逐字弹入；`v013-430-title.png`、`v013-430-leaving.png`、`v013-desktop-title.png`、`v013-desktop-leaving.png`；比例与退场为截图复核，无 DOM 几何断言 |
| HUD 四档 | 430 / 390 / 360 / 320 | 注入 `99999 / 9999m / 9999` 后 `fits:true`；字号 55.04/49.92/48/48（分数）、37.84/34.32/34/34（距离）、38.7/35.1/34/34（哈弗币）；字体栈含 Titan One；金币板 128/128/118/118px；哈弗币文案、18×18 `contain` 图标、`iconInTag/iconBesideCopy/tagOnPlate/sideOrder/pauseTap` 全 true |
| HUD 越界（430） | 430 × 932 | 分数右越界 119px、距离 72px、金币左越界 59px（390 49 / 360 46 / 320 46）；金币数字右缘距墨块右缘 28px；暂停键 46×46（≤360 44×44）；整栈 145×143、右列 129×121 |
| 选角圆环 | 430 / 390 / 320 / 桌面 | `statDom` 为 `JUMP 跳跃 82` / `ROLL 翻滚 68`；脱离混合 `progress 0.321 / roll 0.0468`；切人 `.leaving` 圆座 0.4s；截图 `v013-select-430/390/320/desktop.png`、`v013-select-*-exit.png`；锥形弧角度、22px 武器座与帽签无 DOM 断言 |
| 正式游戏选角 | 430 | `v013-game-select-430.png`、`v013-game-select-exit-430.png`；三选角与切人退场通过 |
| 纯 UI | 430 / 390 / 360 | `UI_TEST_OK`，版本 `v0.13.0 · PERSONA HUD`；封面/声音/设置三键均在视口内、无横向滚动；430 封面键 372,758→418,804（46×46）；`canvas:false`、0 个 3D 资源请求、0 控制台错误 |
| 全量回归 | 全部 | `typecheck`、`build`、`test:menu`、`test:hudfit`、`test:pause`、`test:gameplay`、`test:coins`、`test:lanes`、`test:lobby`、`test:ui` 全部退出码 0（`tools/regression-v0130-*.log`）；`best 84`；`PAUSE_TEST_OK {"heldDistance":31.8,"resumedDistance":36.1,"afterRestart":4.3,"errors":0}` |

- 以上为无头 Chrome + SwiftShader；76px blur、SVG 撕边滤镜、DPR 3 圆环/描边清晰度、真机发热与用户视觉签收均未验收；自动测试通过 ≠ 视觉/商业验收。

**v0.12.1 封面与返回入口实测（历史）：**

| 项目 | 视口 | 结果 |
| --- | --- | --- |
| 空场封面 | 430 × 932 | 标题页 `debugState().lobby.actorsVisible === false`，点击开始进大厅后为 `true`；截图 `tools/shots/title-attract.png` 无人物剪影 |
| 毛玻璃 | 430 × 932 | `.start-blur` 计算 `backdrop-filter` 含 `blur(56px)`；`::before` / `::after` 均为 `radial-gradient`；`title-idle` 下 `backdrop-filter` 为 `none`、`#scene` 静态 `blur(36px)`（截图 `title-attract-idle.png`） |
| 返回入口 | 430 / 390 / 360 | `#menu-home` 与声音/设置同列、`aria-label="返回标题页"`；大厅可见（`hidden=false`），选角标题跑局隐藏；点击后回到标题页，再点击开始可回到大厅，`actorsVisible` 按 false → true 切换，0 pageerror（截图 `title-return.png`） |
| 纯 UI | 430 / 390 / 360 | `UI_TEST_OK`，封面/声音/设置三键均在视口内、无横向滚动；版本 `v0.12.1 · PERSONA HUD` |
| 320 布局 | 320 × 568 | 工具键 42 × 42（封面键 x 266–308、y 414–456），与「拔腿就跑」x 13–243 / y 491–556 不重叠，截图复核 |

| 项目 | 视口 | 结果 |
| --- | --- | --- |
| HUD 双列最长值 | 430 / 390 / 360 / 320 | 注入 `99999 / 9999m / 9999` 后四档独立加载全部 `fits:true`；`sideOrder / pauseTap / breakoutLeftOk / iconInTag / iconBesideCopy / tagOnPlate` 全 true；430 `stack` 162×159（12,13→174,172）、`side` 145×136（273,14→418,150）；stack 与 side 间距 99px；320 间距 20px |
| HUD 字体与越界（430） | 430 × 932 | 分数 64.5px / 距离 44.72px / 金币 46.44px；分数右越界 144px、距离 91px；金币**左越界 75px**；数字右缘距纸板右缘 33px；哈弗币章 24×22（含 -8° 包围盒）、文案 37×17、标签 78×27、墨块 79×60 |
| HUD 越界（390 / 360 / 320） | 390 / 360 / 320 | 分数右越界 124 / 116 / 116px；距离 76 / 67 / 67px；金币左越界 64 / 58 / 58px；标签与章四档均在墨块内；全部在视口 guard 内 |
| 暂停键 | 430 / 320 | 含旋转包围盒 53×53 / 49×49，≥44px；`pauseToCoin` 10px，`sideOrder:true` |
| 暂停冻结 | 430 × 932（`?autostart=1`） | `#pause-button` 后 `pause.state=paused`，700ms 内 `distance` 不变；暂停时手势不入队；截图 `pause-430.png`、`pause-320.png` |
| 恢复倒计时 | 430 × 932 | 继续后 `countdown` 3→2→1，世界与距离保持冻结；`.beat` 每个数字都重新弹跳；归零后 overlay 隐藏、距离继续、横向位置不变；截图 `countdown-430.png`（320ms 处） |
| 自动暂停 / 键盘 | 430 × 932 | `blur` 后 `pause.automatic=true`；`P` 可暂停/继续；暂停中「重新开始」距离 <40m；「返回大厅」隐藏 overlay |
| 纯 UI | 430 / 390 / 360 | `UI_TEST_OK`，版本 `v0.10.2 · PERSONA HUD`；暂停/倒计时/恢复各状态断言通过；不加载 3D 资源、0 控制台错误 |
| 回归 | 全部 | `typecheck`、`test:hudfit`、`test:coins`、`test:pause`、`test:menu`、`test:gameplay`、`test:lobby`、`test:lanes`、`test:ui`、`build` 全部通过（2026-10-29，`tools/regression-v0102-*.log`）；`main` JS 945.70 kB（gzip 254.51） |

- 证据：`tools/shots/coin-hud-430.png`、`coin-hud-430-zoom.png`、`coin-hud-320.png`、`coin-hud-320-zoom.png`、`tools/shots/v0100-pause/pause-430.png`、`pause-320.png`、`countdown-430.png`；HUD 数据来自 `npm run test:hudfit` 的 JSON 输出；暂停流程数据 `PAUSE_TEST_OK {"heldDistance":37,"resumedDistance":41.3,"afterRestart":0,"errors":0}`。
- 以上为无头 Chrome + SwiftShader，不是物理 iPhone 或商业品质验收；暂停海报的纸感、胶带/印章层、哈弗币章与银色数字在 DPR 3 下的清晰度、倒计时节奏需真机复核；哈弗币源图为外部参考资产，公开部署前需确认授权。

### 5.2.1 v0.9.3 实测（历史）

| 项目 | 视口 | 结果 |
| --- | --- | --- |
| 真实选角 | 430 / 320 | 氮氮、鲁鲁、特特均等待 `.frozen` 后截图；背板收小并露出不规则射线外缘，拉远后面部/姿态可读；无 pageerror、无横向溢出 |
| 真实大厅 → 结算 | 430 / 390 / 360 / 320 | 每档独立加载，点击 `#lobby-run`，用真实 session 结算；四项数据正常，`scrollWidth === innerWidth`，卡片 `clientHeight === scrollHeight` |
| 结算触控 | 430 / 390 / 360 / 320 | 重试高度 67.3 / 66.6 / 66.2 / 57.2px；返回大厅均 46px，均 ≥44px |
| 纯 UI 大厅 | 430 / 390 / 360 / 320 | 撕纸 CTA、图标气泡与右下工具列无横向溢出；430/390/360 由 `test:ui` 断言 `fits:true`，320 截图复核 |
| 长结算 | 430 × 932 | `9,999,999 / 999,999m / 99,999 / 9,999,999` 全部可见；总分 41.28px、单行，单位在总分区内；无卡片滚动或横向溢出 |
| 长结算 | 320 × 568 | 同组压力值；总分 30.72px、单行，单位在总分区内；无卡片滚动或横向溢出 |
| 回归 | 全部 | `typecheck`、`build`、`test:menu`、`test:gameplay`、`test:lobby`、`test:ui`、`test:hudfit` 全部通过 |

- 证据：`v093-select-{nannan,lulu,tete}-430/320.png`、`v093-{lobby,gameover}-430/390/360/320.png`、`v093-gameover-long-430/320.png`、`v093-real-{lobby,gameover}-430/390/360/320.png`。
- 以上为无头 Chrome + SwiftShader 和人工截图检查，不是物理 iPhone 或商业品质验收；安全区、DPR 3、半调抗锯齿与设备性能仍需真机复核。

### 5.2.2 v0.9.2 实测（历史）

| 项目 | 视口 | 结果 |
| --- | --- | --- |
| HUD 最长值 | 430 / 390 / 360 / 320 | 注入 `99999 / 9999m / 9999` 后四档独立加载全部 `fits:true`；`valuesInsideViewport / tagClear / tabsTiny / typeLarge / rowClear / onTab / order` 全 true（`npm run test:hudfit`） |
| HUD 字号 | 430 / 390 / 360 / 320 | 64.5 / 58.5 / 56 / 56px（分数）；44.72 / 40.56 / 38 / 38px（距离）；46.44 / 42.12 / 40 / 40px（金币）；下限由 `clamp` 锁死 |
| HUD 越界量 | 430 | 分数 144px / 距离 91px / 金币 96px；数字最高点距背板顶 32 / 16 / 19px（包围盒含 -1.2° 旋转） |
| HUD 越界量 | 390 / 360 / 320 | 分数 124 / 116 / 116px；距离 76 / 67 / 67px；金币 84 / 79 / 79px；全部在视口 guard 内 |
| HUD 包围盒（430） | 430 × 932 | stack 12,13→176,256（164×243，底缘 256）；score 板 162×91、distance 160×63、coin 162×76；背板 body 81×61 / 78×50 / 62×60；hint 246×36 |
| HUD 包围盒（320） | 320 × 568 | stack 12,13→153,256（141×243）；score 板 139×90、distance 136×63、coin 139×75；hint 246×36 |
| 标题单层叠印 | 430 / 360 / 320 | 截图检查（自 v0.9.1 未改）：中文主标题只剩一层青柠/角色色套色板 + 粗墨描边，纸面与半调仍在字面；`DANDAN RUN` 标签不再压住字形 |
| 纯 UI 大厅 | 430 / 390 / 360 | 全部 `fits:true`，无横向滚动；当版标签 `v0.9.2 · PERSONA HUD`（`npm run test:ui`，`UI_TEST_OK`） |
| 结算卡片 | 430 × 932 | 卡 392×460（19,235→411,695），`scrollHeight 453 = clientHeight 453`，无滚动；分数「分」紧跟数字（score 右 189 → 单位左 198） |
| 结算卡片 | 320 × 568 | 卡 292×370（14,98→306,468），`scrollHeight 365 = clientHeight 365`，无滚动、无横向溢出 |
| 选角 320 | 320 × 568 | `.select-dots` 计算样式 `display:none`；拉丁名 y 404–448、CREW FILE y 84–114，与属性栏/CTA 无重叠 |
| 选角视觉 | 430 / 320 | 截图检查：计数器 `01` 冲出芯片、拉丁名白字 + 橙色半调毛边、属性值越出竖栏；320 短屏无碰撞 |
| 大厅视觉 | 430 / 320 | 截图检查：标题未压刘海，CTA 箭头圆章与 `03` 水印正常，纵向按钮未与右下工具列重叠 |
| 回归 | 全部 | `typecheck`、`build`、`test:menu`、`test:gameplay`、`test:lobby`、`test:ui`、`test:hudfit` 全部通过 |

- 测试必须在每个视口**独立加载页面**后测量，避免移动端字体缩放造成假失败；
- HUD 的“越界”是**设计要求**：v0.9.2 的窗口为分数 90–170px、距离/金币 55–120px（实测 67–144px）；`check-hud-fit.mjs` 同时断言背板 ≤84px、字号 ≥56/38/40px、数字左缘仍压在标签上（`onTab`）、距离/金币数字不压上一行标签（`rowClear`）、值不越过视口 guard、不与标签碰撞；越界过小或过大都会失败；
- v0.9.2 与 v0.9.1 的 HUD 包围盒不可直接比较（背板从 166px 级收到固定 78/78/58px，数字反而放大并改为左对齐）；v0.9.1、v0.9.0 及更早的四档数据仅作历史参照（详见 CHANGELOG §11）；
- 软件 WebGL 下 CSS 动画首帧会延迟约 0.6s；`test:hudfit` 用 `getAnimations().playState !== 'running'` 等待，再测量，避免量到 `translateX(-30px)` 的入场起点。

### 5.3 触控尺寸

| 控件 | 尺寸 |
| --- | --- |
| 封面 / 声音 / 设置工具键 | 46 × 46（≤760h 为 42 × 42，三键同尺寸） |
| 分段按钮 | ≥48 × 44 |
| 返回 | 高度 ≥44 |
| 技能槽 | 高度 ≥54 |
| 大厅 CTA | v0.9.3 最小高度 76（短屏/≤360px 为 68；实际包围盒受旋转与内容影响） |
| 选角箭头 | 46 × 58 |
| 选角主按钮 | 高度约 54–58，宽 `min(76vw, 306px)` |
| 跑局暂停键 | 52 × 52（≤360 为 48 × 48，含旋转实测 ≥49px） |
| 暂停海报按钮 | 继续 / 重开 / 大厅均 ≥44px；≤360 略缩小 |
| 结算重试 / 返回大厅 | 实测重试 57–67px；返回 46px，均 ≥44px |

---

## 6. 内容与文案

### 6.1 已确定

- 中文主标题「氮氮快跑」、英文「DANDAN RUN」；
- **「点击任意处即开始」**（v0.7.1 起只响应点击/轻触；不再显示或响应「或按任意键」）；
- 「选择角色」「开始逃跑」；
- 三名角色：氮氮、鲁鲁、特特（来自原工程）；
- 技能：二段跳、贴地翻滚（三角色共用，不显示数值）。

### 6.2 开发期文案 / 待确认

- 标题副标签「无限走廊 · 坚持更远」；
- 大厅「BUOYANCY LAB · B2 STAGING」「三个欠揍的家伙正在往玻璃栈道扔喷漆罐」「ON DECK」「换个人跑」「拔腿就跑」；
- 三条选角 tagline；
- 结算「这次跑到这里」「再跑一次」「返回大厅」；
- 设置说明文案；
- 选角 `LOCK IN · RUN` 与 `CAM FINDING` 等英文标签。

这些文案符合货运/分拣主题，但未经用户最终确认，后续可替换。

---

## 7. 可访问性与输入

### 7.1 已有

- 大部分操作使用原生 `<button>`；
- 声音键有 `aria-pressed` 与动态 `aria-label="开启/关闭声音"`；
- 封面键有 `aria-label="返回标题页"` 与同文 `title`，齿轮有 `aria-label="打开设置"`、`aria-haspopup="dialog"`；
- 选角左右箭头、返回、主按钮均有 `aria-label`；
- 分段按钮有 `aria-pressed`；
- 选角身份区 `aria-live="polite"`；
- 角色装载屏 `role="status"` + `aria-live="polite"`；
- 设置面板 `role="dialog"`、`aria-modal="true"`、`aria-labelledby`、背景 `inert`、Tab 循环、Esc 关闭并归还焦点；
- 暂停海报 `role="dialog"`、`aria-modal="true"`、`aria-labelledby="pause-title"`，打开聚焦「继续逃跑」、Tab 在三个操作间循环、关闭回暂停键；倒计时 `role="status" aria-live="polite"`；暂停键同步 `aria-expanded`；
- 所有关键按钮有 `:focus-visible` 样式；
- 菜单按钮、箭头、技能槽、工具键、分段按钮、结算按钮在键盘 `Enter`/`Space` 时播放弹簧反馈；
- 标题页只响应点击/轻触；`.start-tap` 是原生按钮，可 Tab 聚焦后 Enter/Space 激活；不监听全局键盘；
- 触屏取消、失焦、切后台会清理手势；
- `touch-action: manipulation` 用于按钮，减少双击缩放延迟；
- 动态可减弱，兼容系统偏好。

### 7.2 缺口

- 标题开始层仍以整屏点击为主；`.start-tap` 虽可 Tab 聚焦，但没有“跳到开始”的快捷方式，读屏用户是否容易发现仍未实测；
- 大厅封面键有 `aria-label="返回标题页"`，返回后焦点去向与读屏播报未实测；
- 分数、金币变化没有 `aria-live` 播报；
- 结算标题不是焦点目标，打开后焦点不转移；
- 没有屏幕阅读器全流程测试；
- 没做 WCAG AA 全量对比度审计，只是提高了辅助文本对比度；
- 没有高对比度/大字体系统设置专门适配。

---

## 8. 已知视觉与体验限制

1. 跑局使用原生连续蒙皮与原生片段，大厅/选角使用原生菜单 GLB；体态与表情差异、逐段对照仍未验收。
2. 特特源 prefab 仍名 `TeteTemporary`，正式角色设定未确认。
3. 源工程 `Main.unity` 在导出后多次漂移（`9df584…` → `a6ed4b97…` → `bd2d55dc…` → `1D0456…`）；Web 资产来自不同时点，不能声称与当前 Main 一致。
4. 场景贴图未完成商业级重制；第三方参考资产发布前必须替换。
5. 障碍仍为程序化形状；开场分镜已接入，但窗口 / 玻璃栈道镜头灰白偏空，地图色彩与远景未对齐。
6. **无音频播放、无触觉**；只有持久化声音总开关。
7. 未做真机竖屏验收；无头截图不代表真机半调网点、套印偏移与动效观感；screenprint 全屏后处理未做设备性能预算。
8. 标题页 76px `backdrop-filter`（含奶白光晕/霜粒叠层）、SVG `feTurbulence/feDisplacementMap` 涂鸦、12 根爆炸射线、两帧剪影与选角背板双色旋转的实际 GPU/发热成本未测，无低端机降级档；10s 后虽然冻结 WebGL 并换静态 `blur(48px)`，但省电/降温幅度未在真机量化。
9. 选角背板为运行时 Canvas 生成，真机摩尔纹与色带需检查。
10. 结算/选角文案部分为开发期创作。
11. 目标外横屏不保证可用。
12. 设置“画面质量”只影响像素比，不关闭 screenprint 或 blur，不代表完整画质。
13. 标题开始层与设置的完整无障碍语义仍待补。
14. 纯 UI 版 `/ui.html` 是 CSS 舞台，没有 3D 角色、地图与真实跑局；选角水印与大厅空位是界面样张，不代表正式游戏画面。
15. 纯 UI 版与正式游戏共用组件与样式，修改共享 UI 后需双入口回归，否则容易产生样式漂移。
16. 自动测试全通过不等于视觉/商业品质验收。
17. KN Bobohei 子集含 331 个 CJK 字形、覆盖当前文案的 326 个；标题或按钮文案一变，新字会回退到 ZCOOL / Smiley Sans / 系统字体。改字必须用 `tools/font-subset-text.txt` 重新子集化并复核缺字为 0。
18. 拉丁显示字（Cherry Bomb One）、中文泡泡字（KN）、后备显示字（Bagel Fat One）与正文（Sour Gummy）均为 OFL 1.1，许可文本已随包；仍需在公开发布前复核字体文件未声明 Reserved Font Name，并保留 OFL 文本。角色、建筑等其他资产授权另计。
19. HUD 的超大数字（最高 61.06px、越界约 133px）与 75px 窄墨块的比例在部分低端 GPU/浏览器上的抗锯齿与文字清晰度未验收；Titan One 在 DPR 3 下的字面重心、8px 英文 / 6.5px 中文标签、半调底印与「数字压标签」的可读性需复核；超大数字与场景高光重叠时的对比度也未验证。
20. 结算海报的撕边、胶带、印章与背景 `RUN ENDED` 在 320 × 568 上依赖压缩断点；若后续加入更长的本局记录或成就行，卡片会进入纵向滚动，需重新验收。
21. `Cherry Bomb One` / `Bagel Fat One` / `Titan One` / `KN Bobohei` / `Sour Gummy` 在当前测试机加载通过；缺失时拉丁回退 `Arial Black / Impact`，中文回退系统字体，数字宽度与越界量会变化，`check-hud-fit` 只在测试机的字体环境下成立。物理 iPhone 的字体加载失败与回退观感未验收；启动时 `document.fonts.load` 只等字体或 2.2s 超时，不保证五套字全部到位。
22. 暂停海报、3 拍倒计时、自动暂停与后台恢复已实现（v0.10.0），但只在无头 Chrome 中验证过状态机与时序；真机切后台的 AudioContext/触控恢复、iOS 对 `blur`/`visibilitychange` 的触发差异、倒计时读屏播报节奏仍需物理设备复核。暂停不清空最佳分/设置，也不改变 `menuMode`。

---

## 9. UI 文件索引

| 文件 | 内容 |
| --- | --- |
| `src/main.ts` | 角色预载 boot 屏、失败态、进入 GameApp |
| `src/ui/hud.ts` | 加载、attract 标题（点击开始、无风车/无任意键）、v0.14.0 左栈 83/60 + 右列 50 暂停/68 金币的 HUD（138/126 金币板、20×20 `contain` 章）、暂停海报与 3 拍倒计时、v0.9.3 图标涂鸦结算与长分数降档、黑屏、错误、开始点击弹簧 |
| `src/game/game-app.ts` | 主循环、标题 10s 低功耗冻结/唤醒、标题页保留演员（`lobby.setActorsVisible(true)`）、菜单状态机、跑局暂停状态机（`running/paused/countdown`、自动暂停、输入门控）、选角输入锁/脱离过渡调试字段、`#ui.title-exiting` 交接 |
| `src/ui/menu.ts` | 大厅、选角、设置对话框、三键工具列（封面 / 声音 / 设置）、`onTitle` 返回封面、CTA 语义图标/箭头、计数器破框、揭示与退场、版本标签 `v0.14.0` |
| `src/ui/title-graffiti.ts` | 标题/大厅字标的丝网印矢量化涂鸦：撕边墨块、轨道环、双喷溅、网点、缎带、火花、胶带/印章、套准滴痕，以及 v0.14.0 的 a/b/c/d 四枚爆炸（其中 a/b/d 共 12 根动作射线）、14 圆点 + 3 速度线喷漆、右上角两帧纯色跑者剪影与 140 单位轨道 |
| `src/ui/spring-press.ts` | 委托式 WAAPI 弹簧按压、减弱动态短路 |
| `src/style.css` | 设计令牌、标题页（角色可见 + 76px 毛玻璃 + 字标同体涂鸦 / 奶白光晕 / 网点 / 内描边 / `#ui.title-exiting` 交接）、v0.14.0 双列 HUD（83/60/68、138/126、50/46、20×20 章、2.8/2.4/2.4 描边）与暂停海报、v0.9.3 图标涂鸦结算、动效、响应式、减弱动态 |
| `src/ui/menu.css` | 大厅、选角、设置、三键工具列（含 `.home-btn`）、v0.9.3 撕纸 CTA 与图标气泡、涂鸦各层入场/idle/退场关键帧、覆盖与退场 |
| `src/config/characters.ts` | 角色名、GLB、配色、tagline、技能文案 |
| `src/config/menu.ts` | 大厅/选角舞台、镜头、`MENU_SELECTION`、背板参数 |
| `src/render/character-assets.ts` | 三角色原生数据 + 菜单 GLB 预载、包围盒测量、SkeletonUtils 克隆 |
| `src/render/runner-visual.ts` | 原生 / 菜单角色、toon/墨线材质、跑酷/菜单/投递动作、选角面向校准、选中/脱离交叉淡出 |
| `src/render/lobby-stage.ts` | 三人投掷演出（`roster` 演员组：骨架/手持罐/投掷物/拖影）、喷漆罐道具与拖影、`setActorsVisible` 空场封面、选角定格、背板挂载/揭示、脱离过渡时的朝向/描边/道具收势 |
| `src/render/select-backdrop.ts` | 收缩后的六层双色半调背板、不规则射线、常转、换人剥离、定格冲击环 |
| `src/render/screenprint.ts` | 半调/墨线/纸纹/套印后处理 |
| `src/render/lighting.ts` | 程序化丝网印天空与灯光 |
| `src/game/run-camera.ts` | 选角/大厅/跑局镜头、attract 漂移、定格冲击、减弱动态 |
| `src/game/input.ts` | 键盘、手势、取消兜底 |
| `index.html` | 正式游戏入口：viewport-fit=cover、主题色、favicon、五套字体 preload（Cherry Bomb / Bagel / Titan / Sour Gummy / KN） |
| `public/assets/fonts/CherryBombOne-latin.woff2` | Cherry Bomb One 拉丁显示字（OFL 1.1，22,752 bytes，v0.14.0） |
| `public/assets/fonts/TitanOne-latin.woff2` | Titan One 数字字（OFL 1.1，10,732 bytes） |
| `public/assets/fonts/BagelFatOne-latin.woff2` | Bagel Fat One 后备显示字 / 大厅 Canvas 涂鸦板（OFL 1.1，24,376 bytes） |
| `public/assets/fonts/SourGummy-latin-var.woff2` | Sour Gummy 可变正文（OFL 1.1，100–900，31,892 bytes） |
| `public/assets/fonts/KNBobohei-Subset.woff2` | 荆南波波黑中文子集（OFL 1.1，331 个 CJK 字形 + ASCII，62,752 bytes） |
| `public/assets/fonts/OFL-CherryBombOne.txt` / `OFL-BagelFatOne.txt` / `OFL-TitanOne.txt` / `OFL-SourGummy.txt` / `OFL-KNBobohei.txt` | 五套首选字体的 OFL 1.1 许可文本 |
| `public/assets/fonts/ZCOOLKuaiLe-Regular.ttf` | 中文末级回退（OFL 1.1） |
| `public/assets/fonts/SmileySans-Title-Subset.woff2` | Smiley Sans Oblique 末级回退子集（氮/快/跑，1,188 bytes） |
| `tools/font-subset-text.txt` | KN 子集字符清单；改文案后重新生成子集 |
| `ui.html` | 纯 UI 入口（无 3D） |
| `src/ui-preview/main.ts` | 纯 UI 状态机、模拟会话、`__dandanUi` |
| `src/ui-preview/ui-preview.css` | CSS 货运舞台、模式切换、减弱动态 |
| `tools/test-ui-only.mjs` | 纯 UI 自动验证 |
| `tools/test-pause.mjs` | 跑局暂停/倒计时/自动暂停/重开/返回的大厅验证（截图写入 `tools/shots/v0100-pause/`） |

截图（本地，gitignore）：

v0.10.2 证据：

- `tools/shots/coin-hud-430.png`、`coin-hud-430-zoom.png`、`coin-hud-320.png`、`coin-hud-320-zoom.png`（哈弗币章、银色数字与标签）；
- 金币生成规则由 `npm run test:coins` 覆盖（3 种子 × 3000m，`COIN_TEST_OK`）；车道对齐见 `npm run test:lanes`。

v0.10.1 证据：

- `tools/shots/city/after-4.png`、`after-18.png`、`entry-30.png`、`tools/shots/corner/right-wide.jpg`（玻璃栈道外完整街区）；
- `tools/shots/junction/entry-inside.png`、`entry-mouth.png`（总裁厅通道直通）。

v0.10.0 证据：

- `tools/shots/v0100-pause/pause-430.png`、`pause-320.png`（HOLD 海报、胶带、印章、三操作）；
- `tools/shots/v0100-pause/countdown-430.png`（继续后 3 拍倒计时的第 3 拍，320ms 处）；
- HUD 双列数据见 §5.2；正式游戏与纯 UI 暂停均通过自动断言。

> 2026-10-29 目录瘦身：保留 v0.10.0 暂停证据、v0.10.1 城市/转角/交汇证据、入口/大厅诊断证据（`tools/shots/entry-forward/`、`hall-run/`）与回归日志。以下 v0.9.x 及更早截图已清理，相关历史结论仍保留在文字记录中。

v0.9.3 证据（真实 3D / 正式游戏与纯 UI 双入口）：

- `tools/shots/v093-select-{nannan,lulu,tete}-430/320.png`（收缩背板、不规则射线与拉远后的三人特写）；
- `tools/shots/v093-real-{lobby,gameover}-430/390/360/320.png`（真实大厅 → 跑局 → 结算；真实 session 数据）；
- `tools/shots/v093-{lobby,gameover}-430/390/360/320.png`（纯 UI 四档布局）与 `v093-gameover-long-430/320.png`（长总分单行压力样张）。

v0.9.2 证据（430 × 932 / 390 × 844 / 360 × 800 / 320 × 568，DPR 2）：

- `tools/shots/v092-hud-430.png` / `v092-hud-390.png` / `v092-hud-360.png` / `v092-hud-320.png`（固定窄标签 + 左对齐超大数字，越界 116–144px）
- 同宽 `-long.png`（`12,345 / 9,999m / 999` 位数压力：只向右长，背板不变宽）
- `tools/shots/v092-hud-430-crop.png` / `v092-hud-320-crop.png`（顶部 300 CSS px、2× 放大：标签芯片、金币标签在图标下方、行距）
- v0.9.2 未改标题/大厅/选角/结算，沿用下方 `v091-*` 与 `v090-*` 截图。

v0.9.1 证据（历史；430 × 932 / 360 × 800 / 320 × 568，DPR 2）：

- `tools/shots/v091-title-430.png` / `v091-title-360.png` / `v091-title-320.png`（主标题只留一层青柠套色板 + 粗描边，英文标签贴紧）
- `tools/shots/v091-lobby-430.png` / `v091-lobby-320.png`（大厅标题同样单层叠印，随角色换色）
- `tools/shots/v091-hud-430.png` / `v091-hud-360.png` / `v091-hud-320.png`（背板收紧、数字压板、越界 21–25px）
- `tools/shots/v091-letter.png`（单字 4× 放大：套色板、墨边、纸面/半调层）
- `tools/shots/v091-settings-430.png`（版本标签 v0.9.1）

v0.9.0 证据（430 × 932 / 320 × 568，DPR 2）：

- `tools/shots/v090-hud-430.png` / `v090-hud-320.png`（数字冲出饰板、半调底印、泼溅、角括号）
- `tools/shots/v090-gameover-430.png` / `v090-gameover-320.png`（撕裂海报、胶带、CRASH/NO.001、紧贴的「分」）
- `tools/shots/v090-lobby-430.png` / `v090-lobby-320.png`（CTA 箭头圆章、`03` 水印）
- `tools/shots/v090-select-430.png` / `v090-select-320.png`（计数器破框、拉丁名半调毛边、短屏隐藏 dots）
- `tools/shots/v090-settings-430.png`（撕角卡片、胶带、黄色/墨色双层标题）

v0.8.0 证据：

- `tools/shots/v080-hud-430.png`（左上纵向 P5 板栈、最长值、底部纸票）
- `tools/shots/v080-hud-390.png` / `v080-hud-360.png` / `v080-hud-320.png`
- `tools/shots/v080-select-release-018.png` / `v080-select-release-040.png`（切人中段）
- `tools/shots/v080-select-release-landed.png`
- `tools/shots/v080-select-return-024.png` / `v080-select-return-056.png` / `v080-select-return-lobby.png`（返回大厅脱离过渡）

v0.7.2 证据见 `tools/shots/v072-*`：标题纸面/网点叠底、角色色套印、涂鸦下移，以及鲁鲁/特特在大厅的动态标题。

v0.7.1 证据（430 × 932，DPR 2）：

- `tools/shots/r3-title.png`（Smiley Sans 标题、无相间条纹、纯点击）
- `tools/shots/r3-title-idle.png`（10s 静态低功耗海报）
- `tools/shots/r3-lobby.png`
- `tools/shots/r3-lobby-direct.png`
- `tools/shots/r3-select-after-queue.png`（连点两次、落地后执行队列）
- `tools/shots/r3-title-390x844.png` / `r3-title-360x800.png` / `r3-title-320x568.png`
- `tools/shots/r3-lobby-390x844.png` / `r3-lobby-360x800.png` / `r3-lobby-320x568.png`
- `tools/shots/r3-select-390x844.png` / `r3-select-360x800.png` / `r3-select-320x568.png`

v0.7.0 证据：

- `tools/shots/r2-title.png`
- `tools/shots/r2-title-390x844.png`
- `tools/shots/r2-title-360x800.png`
- `tools/shots/r2-title-bounce.png`
- `tools/shots/r2-title-exit-beat.png`
- `tools/shots/r2-attract-a.png` / `r2-attract-b.png`（4s 间隔对比）
- `tools/shots/r2-lobby.png`
- `tools/shots/r2-lobby-390x844.png`
- `tools/shots/r2-lobby-360x800.png`
- `tools/shots/r2-select-seek.png`
- `tools/shots/r2-select-reveal-early.png`
- `tools/shots/r2-select-frozen.png`
- `tools/shots/r2-select-next.png`
- `tools/shots/r2-switch-peel.png`
- `tools/shots/r2-switch-landed.png`
- `tools/shots/r2-select-back-exit.png`
- `tools/shots/r2-select-390x844.png`
- `tools/shots/r2-select-360x800.png`

历史截图：

- `tools/shots/menu-start.png`、`menu-settings-title.png`、`menu-lobby.png`
- `tools/shots/lobby-seq-0.png` ～ `lobby-seq-3.png`（投递连拍）
- `tools/shots/menu-select.png`、`menu-select-2.png`、`menu-select-skill.png`
- `tools/shots/menu-settings.png`、`menu-run.png`、`menu-gameover.png`、`menu-return-lobby.png`
- `tools/shots/screenprint-tune.png`（后处理调参）
- `tools/shots/ui-only-title.png`、`ui-only-lobby.png`、`ui-only-lobby-390.png`
- `tools/shots/ui-only-select-nannan.png`、`ui-only-select-lulu.png`
- `tools/shots/ui-only-settings.png`、`ui-only-settings-reduced.png`
- `tools/shots/ui-only-run-hud.png`、`ui-only-gameover.png`

---

## 10. UI 修改检查清单

- [ ] 新界面先列出状态：默认/加载/错误/选中/禁用/返回。
- [ ] 数字使用 `tabular-nums` 和最小宽度；用最长值测试。
- [ ] 新按钮 ≥44px 触控；提供 `focus-visible`。
- [ ] 使用安全区；右下工具列与左下按钮之间保留 104px 走廊。
- [ ] 保留单一状态源，不做 DOM 状态复制。
- [ ] 移动端每个宽度独立加载测试，避免 resize 造成误判。
- [ ] 减弱动态模式下关闭循环/大幅动画，弹簧反馈短路，标题退场即时。
- [ ] 文案符合装货区/货运主题，不引入无依据的编号或通用卡片。
- [ ] 修改共享 UI（`Hud` / `MenuUi` / `spring-press` / `title-graffiti` / `style.css` / `menu.css`）后同时跑 `test:menu` 与 `test:ui`。
- [ ] 纯 UI 入口只允许 CSS/UI 改动，不引入 Three.js、GLB 或玩法规则。
- [ ] 修改标题文案时用 `tools/font-subset-text.txt` 重新子集化 `KNBobohei-Subset.woff2`，复核缺字为 0，保持 `font-synthesis: none`，不要用 CSS 横向拉伸中文字；同时保留 OFL 许可文本。
- [ ] HUD 数值顺序固定为 分数 → 距离（左栈）→ 暂停键 → 金币（右列）；用 `99999 / 9999m / 9999` 跑 `test:hudfit`；左栈墨块 75px 宽、数字 ≥53/37/37px 且左对齐，右列金币板固定 138/126px、数字右对齐（`right:30px`；≤360 为 26px）并向左越界 45–120px，哈弗币章在 `COINS` 标签内、文案左侧，标签在墨块内；分数右越界 90–170px、距离 55–120px；`sideOrder`/`pauseTap`/`iconInTag`/`iconBesideCopy`/`tagOnPlate` 必须为 true；数字必须使用 Titan One、显示字必须首选 Cherry Bomb One、可见文案必须是“哈弗币”、图标 20×20 `contain`；不得把背板放大回 200px 级、把数字缩回板内、把金币搬回左上栈、拉伸图标或恢复旧金色圆章。
- [ ] HUD 数字更新必须走 `setValue()`（同步 `textContent` 与 `dataset.text`），否则半调底印/伪镂空会停在旧值。
- [ ] 跑局改动后跑 `npm run test:pause`：世界/计时/输入在暂停与倒计时期间必须冻结；继续前不得消费暂停期间的手势；后台 `blur`/`visibilitychange` 必须自动暂停；重开/返回/结算必须 `hidePause()` 且焦点不残留。
- [ ] 结算保持撕裂海报层级（背景 RUN ENDED / 胶带 / 印章 / 总分区 / 编号清单）；新增清单行后重测 430 与 320 是否滚动或溢出。
- [ ] 选角拉丁名的 `::before` 半调底印必须 `z-index:-1`；`max-height: 620px` 下保持 dots 隐藏与属性栏抬升。
- [ ] 标题页保持纯点击/轻触开始；不要恢复「或按任意键」、全局 any-key 监听，也不要把选角的相间射线搬回标题页。
- [ ] 主标题（标题页与大厅）只允许一个偏移套色叠层；`text-shadow` 最多“墨边 + 单层套色板”两段，其余立体感交给描边、纸面与半调层；复核 `tools/shots/v091-letter.png`。
- [ ] 标题涂鸦每层都要有独立的入场、idle 与退场关键帧，并同时提供 `reduce-motion` 终态；退场 560ms 内保留 `#ui.title-exiting`（z-index 20），不要用整张一起淡出代替分层退场。新增装饰必须挂在 `.title-mark` 内、宽度只用百分比跟随字标，禁止 `vw`/`100vw`。
- [ ] 拉丁显示字首选 Cherry Bomb One；改字体时同步 `--font-display`、`index.html` / `ui.html` preload、`src/main.ts` 字体门与 OFL 文本，并复核大厅 Canvas 仍用 Bagel Fat One（避免溢出板面）。
- [ ] 声音开关只持久化状态；接入音频前不得写“已完成静音/声音”。
- [ ] 修改后更新本文件、CHANGELOG 与版本号。
- [ ] 自动测试通过不等于视觉验收；需要截图/真机检查。


## v0.10.3 特特可见角色与投掷（历史，投掷已覆盖）

默认 Three.js 入口的特特使用新 Charakuru 模型，原站位、角色名单与选角方向保持。大厅特特使用独立 1.4 秒侧前抛，0.55 秒离手；选择姿态结束返回后恢复此循环。开场开始等待特特就绪，避免旧模型闪现。纯 UI 页不加载 3D，版本同步为 `v0.10.3 · PERSONA HUD`。本轮不改布局、HUD、地图或菜单另两人动作。详见 `docs/design/tete-bear-run-throw-20261029.md`。

上述为该历史版本；v0.11.0 已按用户最新指定恢复三人 fast80 默认投掷，不能据此再切回 1.4 秒特特侧前抛。
