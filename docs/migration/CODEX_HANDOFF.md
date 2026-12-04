# CODEX 交接说明 · 氮氮快跑 Web（Three.js）

> 文档版本：**v0.14.0** · 更新日期：2026-10-30
> 工程根目录：`G:\氮氮快跑-Web`
> Unity / 团结引擎源工程：`G:\氮氮快跑`（只读）
> 精简上下文（先读）：[CURRENT_STATE.md](./CURRENT_STATE.md)
> 修改台账：[MIGRATION_CHANGELOG.md](./MIGRATION_CHANGELOG.md) · UI 规范：[UI_SPEC.md](../ui/UI_SPEC.md) · 高保真接管记录：[CODEX_TAKEOVER_20261026.md](./CODEX_TAKEOVER_20261026.md)

---

## 1. 交接摘要

这是 Unity 竖屏跑酷《氮氮快跑 DANDAN RUN》的 Three.js 迁移工程。当前可完整走通：加载 → **attract 标题页（默认首屏）** → 大厅 → 选角特写 → 开场过场 → 跑局 → 结算 → 重试/返回大厅。

- 玩法、路线循环、走廊/大厅切换、曲面生成规则均来自 Unity 导出参数，**不允许在 Web 端擅自变更**。
- v0.5.0 接入原工程高保真数据：跑局使用 `NannanContinuous` / `LuluContinuous` / `GameplayTete` 的原生连续蒙皮与片段采样，大厅/选角使用原生菜单 GLB。
- v0.6.0 重制选角镜头与近身涂鸦背板，并把 UI 对齐 INKWAVE；该版本的 11 层背板、1.55/1.36s 镜头、定格 2D 海报化已被 v0.7.0 取代。
- **v0.7.0** 新增 attract 标题页：背后是真实大厅 + 漂移镜头 + 34px 高斯模糊；标题居中、0.86s 弹性入场、0.54s 弹性退场。大厅改为左上超大标题、纵向双按钮、右下声音/设置工具列。选角背板重制为六层「角色主色 + 180° 互补色」半调放射系统，常转（约 42s / 84s 圈）；镜头缩短到 1.12 / 0.92 / 0.78s，信息从 0.56 开始生成，切换与返回都有退场；定格改为镜头冲击 + 髋部冲击环，去掉边缘闪光与 2D 冻结。详见台账 §3.0.8。
- **v0.7.1** 标题中文改用 Smiley Sans Oblique 3 字形子集（`font-synthesis: none`，不再横向拉伸），删除标题页相间条纹与「或按任意键」，只允许点击/轻触开始；attract 停留 10s 后取消 rAF、冻结 WebGL 帧并换静态 `blur(28px)`，点击唤醒；选角增加单槽方向队列，飞行中连点只记录最后一次方向，落地后才切换，绝不在贝塞尔中途改目标。详见台账 §3.0.7。
- **v0.7.2** 主标题中文换成汉仪铸字木头人 W 子集（氮/快/跑/鲁/特），墨色描边 ≥8px、纸面 `::before` + 网点/角色色 `::after` 两层叠底与套印错位；涂鸦下移让字形上下居中；大厅标题随所选角色改写「鲁鲁快跑 / 特特快跑」。**汉仪为商业字体，公开部署前必须确认网页授权或换回 Smiley Sans。** 详见台账 §3.0.6。
- **v0.8.0** 跑局 HUD 重做为左上纵向 P5 式印刷板栈：分数（最大）→ 距离 → 金币，斜切 7°、硬色版偏移、半调网点、`hud-slam` 依次甩入；右下角色块与底部提示纸票同步换装。选角补齐「脱离选中」混合：`releaseSelectedPose(0.56)` + ThrowLoop 交叉淡入，切人与返回大厅不再瞬切待机；`debugState().lobby.actors[].release` 可观测。详见台账 §3.0.5。
- **v0.9.0** UI 美术全量对齐「文字突破饰板」：HUD 数字/单位冲出撕边背衬并悬在右上，三层印刷（本色 + 半调底印 + 伪镂空幽灵）加套色挤出与软影；结算改为撕裂海报拼贴（背景 RUN ENDED、胶带、CRASH 印章、总分区墨带 + NO.001、编号清单、黄色条纹 CTA）；大厅 CTA 加箭头圆章与 `03` 水印；选角计数器破框、拉丁名橙色半调毛边、属性值越出竖栏、短屏隐藏 dots；设置卡换撕角/胶带/双层标题。**破框是有意设计，不要回退成完整卡片。** 详见台账 §3.0.4。
- **v0.9.1** 按用户两条反馈收紧（**HUD 部分已被 v0.9.2 取代，仅标题规则保留**）：背板整体收小（宽 206→166 / 320 档 140），数字越界压到 21–25px；主标题 `text-shadow` 从 5 段压到 **2 段**（0.025em 墨色描边 + 单层偏移套色板），去掉青柠/钴蓝/墨多层副本，其余层次由 9–13px 粗描边与纸面/半调 `::before`/`::after` 承担。**标题只允许一个偏移叠层。** 详见台账 §3.0.3。
- **v0.9.2** 按用户要求**回退到 v0.9.0 的破框构图并重做比例**：HUD 背板改为固定 **78 / 78 / 58px** 的窄标签（与视口无关，包围盒 ≤84px），数字改为**左对齐并放大**到分数 56–66px、距离 38–45px、金币 40–47px，位数增加只向右越界（430 档 144 / 91 / 96px），三行按标签/数字分层重排；金币标签移到图标下方 +6px 行距。HUD 的珊瑚泼溅、斜杠与角括号因窄标签无落点而**有意删除**。`check-hud-fit` 新增 `tabsTiny / typeLarge / onTab / rowClear` 断言，越界窗口改为 90–170 / 55–120px。**背板不得加宽、数字不得缩小。** 详见台账 §3.0.2。
- **v0.9.3** 选角六层背板整体收小，20 条射线改为确定性不规则折线尖端；group 飞行缩放固定使用 2.72m 参考，避免缩小被抵消。三人特写距离拉远到 3.90/4.02/3.86m，**镜头时长、FOV、曲线、输入锁不变**。大厅双 CTA 改为撕纸 + 图标气泡 + 破框文字；结算加入六个语义 SVG 图标、涂鸦、错位清单与撕裂操作区，长总分用 `data-size` 降档保持单行。详见台账 §3.0.1。
- **v0.10.0** 新增跑局控制：右上暂停键（52/48px）、全屏 HOLD 海报（继续/重开/返回大厅）、3 拍恢复倒计时、P/Escape、窗口失焦/切后台自动暂停。暂停时距离、生成、追逐、计时、世界更新全部冻结，输入被禁用并清空队列；恢复必须走完倒计时。金币读数移到右列暂停键下方，形成左栈（分数/距离）+ 右列（暂停/金币）的镜像 HUD，金币数字右对齐向左越界。新增 `npm run test:pause`，`test:hudfit` 新增 `sideOrder/pauseTap/breakoutLeftOk`。**无头自动验证通过；真机后台恢复与倒计时读屏未验收。** 详见台账 §3.0.0。
- **v0.10.1** 修复总裁厅转折的四项问题：金币/障碍在 S 弯后按实体自身路线距离的切线落位（新增 `npm run test:lanes`，横向/纵向/高度误差 0）；新增 `src/render/skyline.ts`，每个 28.5m 走廊模块生成完整临街街区并合并为单个顶点色 mesh（1 draw call/模块），`NativeHallMatched` 不再叠加授权外景碎片；通道只选直通/壁龛两种原生变体，收窄适配器不再命中；右侧金币圆章收入墨块（`right:6px`）、数字 `right:32px`，HUD 测试新增圆章断言。**无头自动验证通过；视觉与真机未验收。** 详见台账 §3.0.1。
- **v0.10.2** 修复金币组被障碍截断：金币组改为「排队 → 下一排落地后 stamp」，只走下一排空车道，优先两排皆空的贯通车道；无贯通车道时起点后移一个反应净距（约 6.6m）；整组预验证、组中不再出现洞，折叠排清空待生成组。跳跃弧仍可越过 Low 障碍，High 障碍从上方跨过。左右选角改为按真实站位 `lulu → nannan → tete` 取邻居。金币 HUD 换成哈弗币 2D 图并放进 `COINS` 标签左侧，数字/标签/阴影改为银色，墨块加宽到 78px；新增 `npm run test:coins`，`test:hudfit` 断言改为 `iconInTag / iconBesideCopy / tagOnPlate`。**无头自动验证通过；真机、视觉与哈弗币素材授权未验收。** 详见台账 §3.0。
- **v0.10.3** 默认入口接入新特特；用户沙特熊 FightRun 适配到特特骨架，独立重做 1.4 秒侧前投掷，0.55 秒离手。肩肘权重只改派生 VRM；纹理/UV/MToon/比例保留，氮氮/鲁鲁和冻结玩法哈希不变。首次特特开场等待模型；支持快速切换取消和释放资源。新 run/throw 已接入，其余跳滑/选角仍沿原状态机适配。制作源、专项测试与限制见 [特特记录](../design/tete-bear-run-throw-20261029.md)。
- **v0.10.4（历史，O 嘴已否决）** 特特头部下移显示身高的 1.5%、跑步频率 2.25 倍，接入自身骨架的单跳/二段跳/落地/受惊/选角/待机及两套惊讶形态；滑滚和当时独立投掷保留。氮氮修 `open` 两骨共 24 个四元数采样及 runtime 旋转混合输入别名。该版 `20ae1e6a…` 双表情 VRM 虽通过技术检查，已被用户于 2026-10-30 否决；不能因旧记录“采用/通过”再次装回。身体受惊与投掷也由下一条覆盖，镜头规则保留。历史见 [制作记录](../design/tete-emotion-opening-20261029.md)。
- **v0.11.0（历史人物反馈基线）** 特特恢复原笑脸 `4473d50d…58d88`，移除 O 嘴和 `expressionTracks`；保留头略降约 3 cm、奔跑步频 2.25 倍、独立跳跃/落地与滑滚映射。新身体受惊为自身骨架 1.8 s / 109 帧 / 60 Hz，后仰约 22°、耸肩张臂、跳起 0.38 m 并短停，再落地转身逃跑。三人菜单恢复用户本轮指定 fast80 来源，57 帧 / 120 Hz 按 1.5 倍播放，约 0.311 s 一轮；旧 1.4 s 特特投掷不再默认。特特完整显示层换道滞后约 ±0.13 m、侧倾 7°，半回头头 65° + 胸 15°；动作打断约 0.18 s 退出。氮氮原回头结束后等 5–8 s 安全跑动；恢复原 V11 边缘顶点色修复白模，并在动画采样前剥离回头叠加，0.12 s 退出，消除跳/滑时约 89° 的首帧重复旋转。原规则、碰撞、建筑及 Unity / Charakuru 源工程不改。当前证据与验收状态见 [v0.11.0 记录](../design/tete-feedback-20261030.md)。
- **v0.12.0（历史）：泡泡字体全站替换。** 数字与拉丁标题用 **Bagel Fat One**，正文/标签用 **Sour Gummy**，中文用 **荆南波波黑 KN Bobohei** 子集（331 个 CJK 字形，覆盖当前界面 326 个，缺字 0），末位保留 ZCOOL KuaiLe / 3 字 Smiley Sans 兜底。三款主字体均为 OFL 1.1，`public/assets/fonts/` 随包附 OFL 全文；商业汉仪字体及 Luckiest Guy / Titan One / Rubik 引用已删除。HUD 2.5–3px、标题 ≥8px 的 `-webkit-text-stroke` + `paint-order: stroke fill` 粗黑描边不变，单层套色板 `text-shadow` 规则不变。HUD 字号下限（分数 ≥56 / 距离 ≥38 / 金币 ≥40）写入 `check-hud-fit`。**无头验证通过；物理 iPhone 的 DPR 3 描边、回退命中和低端 GPU 描边成本未验收。** 见 §8.6、§12 红线与 UI_SPEC。
- **v0.12.1（历史）：封面空场毛玻璃 + 大厅返回入口。** `LobbyStage` 新增 `roster` 演员组，v0.12.1 时 `enterTitle()` 调 `setActorsVisible(false)` 隐藏演员；`.start-blur` 提到 56px，idle 静态 `blur(36px)`；大厅右下 `.utility-rail` 扩为**封面 → 声音 → 设置**三键，`#menu-home` 经 `Menu.onTitle` → `GameApp.enterTitle(false)` 回封面。该版的空场封面与 56px 已由 v0.13.0 覆盖，**home 三键保留**。
- **v0.14.0（当前）：HUD 回调放大、出口屋面收边、Cherry Bomb One 与分层标题演出。** ① HUD 分数/距离/金币板 77→**83 / 60 / 68px**，右列金币板 128→**138px**（≤360 档 **126px**），暂停键 46→**50px**（≤360 档 46px），背板体 70→**75px**；数字 `clamp(53px,14.2vw,62px)` / `clamp(37px,9.7vw,43px)` / `clamp(37px,9.9vw,44px)`，标签仍 8 / 6.5px；四档 `fits:true`。板高较大版低约 4%，比 v0.13.0 高 8–13%。② `src/render/architecture.ts` 在每个走廊模块两端新加 `canopy-collar`（过梁 + 顶盖 + 两侧立柱 + 内凹接缝），修补 `Video Project 6` 00:04–00:05 出总裁厅后看到的悬空玻璃/屋面空缺；所有大厅接口同时受益。③ 拉丁显示字体换 **Cherry Bomb One**（OFL 1.1，22,752 B），`--font-display` / `--font-bubble` 首选，Bagel Fat One 退为后备；英文贴纸/标签保持 0.085em 黑描边、单段硬墨影与裁进字形的伪高光，中文标题仍走 KN Bobohei + 9–13px 粗描边与单层套色板，数字仍用 Titan One。④ `title-graffiti.ts` 新增 4 枚 2D 卡通爆炸（a/b/c/d，其中 a/b/d 各 4 根动作射线，共 12 根；c 为无射线纯芯）、14 圆点 + 3 条速度线喷漆雾、湿漆滴与右上角青柠色氮氮剪影跑者（140 单位短轨道、两帧摆腿）；每层独立入场/待机/退场，涂鸦整场只在 0.34s 后淡出。⑤ 新增 `#ui.title-exiting { z-index: 20 }`，修复大厅 z-index 15 盖住逐层退场导致动画看似消失的问题。**无头回归 0；物理 iPhone、视频同角度屋面观感、真机 GPU 成本与视觉商业签收未验收。**
- **v0.13.0（历史）：字标同体涂鸦、恢复角色毛玻璃、HUD 缩体与伪 3D 数值圆环。** ① 标题页恢复三名大厅角色（`enterTitle()` → `setActorsVisible(true)`，`protectFace` 恢复），`.start-blur` 升到 **76px** `blur` + 奶白 `::before` + 3px 霜粒 `::after`，idle 静态 `#scene blur(48px)` 且逐帧 `backdrop-filter:none`。② 新增 `src/ui/title-graffiti.ts`：9 层丝网印 SVG（撕边墨块/纸底/珊瑚错版/轨道环/喷溅/网点/缎带/火花/胶带印章），挂在 `.title-mark` 内、`width:128%`，大厅 112% 下移 22% 并隐藏重复胶带；四字按 `--i` 左到右弹入，点击后涂鸦 `tg-exit` 0.44s + 四字 0.36s/45ms 错峰 + 整页 0.54s 退场。③ HUD 缩条约 13%：板 86→77 / 62→56 / 70→64px、右列 144→128（≤360 118），数字 48–57 / 34–39 / 34–40px 并恢复 **Titan One**（OFL，`--font-num`，仅数字），标签 7/6px，文案“哈弗币”，图标 18×18 `contain`。**该组 HUD 尺寸已被 v0.14.0 覆盖为 83/60/68、138/126，图标为 20×20；字体与圆环规则继续有效。**④ 选角切人 `.leaving` 退场（470ms），左右数值改为 **104px 伪 3D 圆环**（4px 墨边奶白盘 + 墨/角色色挤出、`conic-gradient(from 212deg, … var(--value))`、26s 虚线轨道、22px 内凹 3D 武器座、Titan 数值章 + “示意”）；响应式 96/92/76/64px，桌面收进 820px 轨。REA / INKWAVE 源码本机不可用，圆环按描述重建，**非逐像素**。**无头回归与截图通过；物理 iPhone、76px blur/SVG 滤镜真机成本、视觉商业签收未验收。**
- **开场最新覆盖**：三人远景→0.15 s 快速眼平推近→怔住0.68 s→0.18 s 快速拉远→4.2 m / FOV65 固定位置跟头→原窗外→跟随。配角在怔住后的拉远开始时向远离镜头方向离开，只露离去末尾；不要恢复横向跑姿展示或左右错峰。较强动态模糊上限48 px，只在快速段开启，硬切/重开重置；复用原景深，以实际眼部距离保持主角清楚、配角焦外，窗外/交接复位。现有 UI、金币、路线与冻结玩法继续沿用。
- **窗外最新覆盖**：头部被静态原建筑遮挡约 0.1 秒后切镜，不能只测视锥。按用户选择前移至现有玻璃栈道 route 8 m，仍正对玻璃并保留既有高度/FOV；三选角的窗外空镜约 0.63–0.70 秒，均实际拍到人物并进入跟随，0 error。4 m 机位被原外墙遮挡未采用。不能恢复旧超时并在人物尚未出现时跳过窗外，也不能改建筑或角色速度掩盖问题。
- **声音目前只有持久化总开关**（`UiSettings.sound`，可切换、跨刷新保存、写入 `data-sound`），没有任何音频资源或播放；不得对外宣称“静音/声音已完成”。
- 仍含占位：旧 Unity 特特源 prefab 本名 `TeteTemporary`（Web 默认已改为上述原笑脸新 VRM）；障碍仍为程序化形状；窗口/玻璃栈道美术及地图色彩与远景未对齐；其余角色正式表情未做。特特 O 嘴已否决，新身体动作与投掷等观感等待用户确认，大头套在部分角度仍会遮住手臂。
- **源工程基线已多次漂移：** v0.3.0 核验的 `Main.unity` 为 `9df584…`；2026-10-26 先后观测到 `a6ed4b97…`、`bd2d55dc…`；高保真接管使用检查点 `1D045689…`。这些都不能当作已冻结基线，集成前必须重新审计。详见 §8.5。
- 正式目标机型为 iPhone 15 Pro Max 竖屏；当前只在 Chrome + SwiftShader 无头环境做过自动化验证，未做物理 iPhone 验收。
- `/ui.html` 为独立纯 UI 入口：复用 `Hud` / `MenuUi`，CSS 货运舞台 + 模拟数据，不加载 Three.js/GLB；**默认也进入标题页**，`?screen=lobby` 直达大厅；版本标签 `v0.14.0 · PERSONA HUD`；跑局暂停与倒计时为同一套状态机样张；大厅封面键同样可回标题页；选角数值圆环与正式入口共用同一套 CSS。5176 的 `/` 是实际正式源码游戏入口，录屏来自它的渲染；入口名称不构成用户视觉最终验收。

先读顺序：

0. [CURRENT_STATE.md](./CURRENT_STATE.md)（一页纸：当前版本、命令、红线、未验收项）
1. 本文件
2. `src/game/game-app.ts`
3. `src/config/rules.ts` + `src/config/unity-rules.json`
4. `src/game/route.ts` + `src/render/architecture.ts`
5. `src/game/runner.ts` + `src/game/spawner.ts`
6. `src/render/character-assets.ts` + `src/render/runner-visual.ts` + `src/render/select-backdrop.ts` + `src/render/screenprint.ts`
7. `src/ui/hud.ts` + `src/ui/menu.ts` + `src/ui/title-graffiti.ts` + `src/ui/spring-press.ts` + `src/style.css` + `src/ui/menu.css`
8. [UI_SPEC.md](../ui/UI_SPEC.md) 与 [MIGRATION_CHANGELOG.md](./MIGRATION_CHANGELOG.md)

---

## 2. 环境与命令

已验证环境：Windows、Node.js 24.18.0、npm、Chrome（Playwright `channel: 'chrome'`）、Three.js r186。

```powershell
cd G:\氮氮快跑-Web
npm install
npm run dev          # http://127.0.0.1:5176/
```

| 命令 | 作用 |
| --- | --- |
| `npm run dev` | Vite 开发服务器，固定 `127.0.0.1:5176`，`strictPort` |
| `npm run typecheck` | `tsc -b --pretty false`，strict |
| `npm run build` | 类型检查 + 生产构建到 `dist/`（双入口） |
| `npm run preview` | 预览构建，`127.0.0.1:4173` |
| `npm run test:menu` | 菜单全流程 + 设置持久化（正式游戏 `/`） |
| `npm run test:gameplay` | 跑局玩法回归 |
| `npm run test:lobby` | 大厅→跑局衔接检查 |
| `npm run test:hudfit` | HUD 双列最长值适配，430/390/360/320；含哈弗币章/标签/墨块断言 |
| `npm run test:pause` | 跑局暂停/倒计时/自动暂停/重开/返回与输入门控 |
| `npm run test:lanes` | 总裁厅前后金币/障碍车道对齐 |
| `npm run test:coins` | 3 种子 × 3000m：金币组不被障碍截断、无组中洞、无贴障碍 lead-in（新） |
| `npm run test:ui` | 纯 UI 入口 `/ui.html` 全流程、暂停样张、无 3D 资源、三档适配 |

**入口：**

| URL | 内容 |
| --- | --- |
| `http://127.0.0.1:5176/` | 正式 Three.js 游戏（默认 attract 标题页） |
| `http://127.0.0.1:5176/ui.html` | 纯 UI 设计入口（无 3D、无玩法，默认标题页） |

**测试前置条件：**

- 先启动 `npm run dev`；测试默认访问 `http://127.0.0.1:5176/`（`test:ui` 为 `/ui.html`），也可用 `node tools/test-menu.mjs http://...` 覆盖。
- 本机需安装 Chrome，且允许 SwiftShader 软件渲染。
- **测试运行期间不要修改 `src/`**：Vite HMR 会刷新页面，导致跑局测试在中间状态丢失（表现为 `ready:false`、退回标题页）。这不是玩法回归。
- 无头渲染非常慢，过场/弹簧动画可能出现截图时序偏差；结构检查优先看 DOM 状态与数值。

---

## 3. 启动链路与状态机

### 3.1 启动链路

```
index.html
  └─ src/main.ts
       ├─ ?viewer=route → src/debug/route-viewer.ts
       ├─ preloadCharacterAssets()    ← 三角色原生数据 + 菜单 GLB（先于 GameApp）
       │    ├─ boot-screen 进度
       │    └─ 失败时显示“角色资源加载失败”
       └─ new GameApp(#app)
            ├─ 创建 renderer / scene / camera
            ├─ new ScreenprintPipeline(renderer)  ← 半调波普后处理
            ├─ new RouteWorld(seed)      路线
            ├─ new RunnerInput(canvas)  输入
            ├─ new Runner(...)          玩家
            ├─ new ObstacleSpawner(...) 障碍/金币
            ├─ new ArchitectureStream(...) 建筑
            ├─ new GameVisuals(...)     实体表现
            ├─ new LobbyStage(...)      大厅三人投递 + 选角背板挂载
            ├─ new RunCamera(...)       镜头（含 attract 漂移与冲击）
            ├─ new Hud(host)            加载/标题/HUD/结算/过场
            ├─ new MenuUi(host)         大厅/选角/设置/声音/三键工具列（含返回封面）
            ├─ applySettings(...)
            └─ boot()
                 ├─ await architecture.load(progress)
                 ├─ await document.fonts.ready   ← 标题字体就绪后才显示标题
                 ├─ enterTitle(true)             ← 默认首屏（attract，演员隐藏）
                 ├─ ?screen=lobby → 立即 enterMenu(true)
                 ├─ ?autostart=1 → 120ms 后 startRun()
                 └─ ?screen=select → 120ms 后 enterSelect(true)
```

`window.__dandan` 在构造期挂载，供自动化测试与现场调试使用。

### 3.2 状态

没有独立的 FSM 枚举，状态由以下字段组合：

- `GameApp.menuMode: 'title' | 'lobby' | 'select' | 'opening' | 'run'`
- `GameApp.runPause: 'running' | 'paused' | 'countdown'`（v0.10.0，仅跑局；`pauseAutomatic` 记录是否后台触发）
- `GameSession.hasStarted`
- `GameSession.isGameOver`
- `GameApp.gameOverShown`
- `Hud` / `MenuUi` 的 DOM overlay

主流程：

```
title（默认，点击/轻触任意处；10s 后静态低功耗；演员隐藏）
  ├─ 点击/轻触 → 标题弹性退场 → lobby（演员恢复）
  │    ├─ 换个人跑 → select
  │    │    ├─ 返回（.back 退场）→ lobby
  │    │    └─ 就你了，开跑 → startRun()
  │    ├─ 拔腿就跑 → startRun()
  │    ├─ 封面键 → title（隐藏演员、隐藏工具列）
  │    └─ 右下工具列 → 声音开/关 / settings
  │         settings 关闭 → lobby
  └─ 标题页没有齿轮/声音/封面键，不会误触设置

run（opening 黑屏 0.4s → 分镜 → HUD）
  ├─ 暂停键 / P / Escape / blur / 切后台
  │    → paused（世界、计时、输入全冻结）
  │       ├─ 继续 → countdown 3→2→1（仍冻结）→ running
  │       ├─ 重新开始 → restart() → opening/run
  │       └─ 返回大厅 → returnToLobby() → lobby
  ├─ 碰撞 → session.gameOver() → gameover overlay
  │    ├─ 再跑一次 → restart() → run
  │    └─ 返回大厅 → returnToLobby() → lobby
  └─ 正在跑时菜单全部隐藏
```

注意：

- 结算时 `menuMode` 仍是 `'run'`，由 `isGameOver` 驱动结算浮层。
- **暂停不改变 `menuMode`**（v0.10.0）：`pauseRun()` 停住 `runner/session/spawner/architecture/lobby/camera`，调用 `input.setEnabled(false)` 清空手势队列，并打开 `Hud` 暂停海报；`beginResumeCountdown()` 进入 `countdown`，世界继续冻结，`finishResume()` 才恢复输入与更新。`blur` / `visibilitychange` 自动暂停并置 `pauseAutomatic=true`；重开/返回/结算/`dispose` 必须 `clearPause()` / `hidePause()`。不要只停角色或只加 CSS 遮罩。
- `startRun()` 在 `session.hasStarted` 后不可重入；重开必须 `restart()` / `resetRun()`（二者都会清暂停）。
- 标题页没有工具键；开始监听挂在 `#start-screen` 的点击上，不再监听全局键盘，也不会与设置冲突。
- 选角飞行期间 `MenuUi.selectInputLocked = true`；连点/滑动只写 `queuedShift`（单槽，后写覆盖），`freezeSelect()` 落地后执行一次。不要改成飞行途中 retarget。
- 从选角返回时，`MenuUi` 先播 `.back` 0.3s，再回调 `onBack`；应用等待 300ms（减弱动态为 0）后才切大厅。
- **选角选中的进出都是混合，不是开关（v0.8.0）**：`applyCharacter()` 与 `exitSelect()` 调 `lobby.setSelected(index, true)`；旧角色走 `releaseSelectedPose(0.56)`（暂停定格帧 + ThrowLoop 淡入 + 姿态/舌头/描边同钟衰减 + 转向降速），新角色走 `beginSelectedPose()` 0.28s 淡入。只有模式切换（标题/大厅/跑局）才用 `smooth=false` 硬复位。减弱动态时保持硬切。

### 3.3 主循环顺序（`GameApp.frame`）

1. `runner.update(dt, session)`
2. `session.update(dt)`
3. `spawner.update(dt)`（未结算时）
4. `architecture.update()`（流式放置/回收）
5. `visuals.sync(model, spawner.clock)`
6. 按 `menuMode` 更新大厅/选角/跑局表现与镜头
7. `updateSelectReveal()`（选角，`selectionTime >= 0.56` 触发 DOM + 背板）
8. `lobby.update(...)`（背板旋转、投递、定格后冲击环）
9. `updateSelectFreeze()`（`selectionArrived` 后求解 pose、`menu.freezeSelect()`、`runCamera.punch(1)`）
10. `updateCurve(route.position, route.heading)`（曲面着色器）
11. 结算检查 → `hud.showGameOver`
12. `hud.update(session, dt)`（数字、提示计时）
13. `screenprint.render(scene, camera, time)`（离屏渲染 + 半调/墨线/纸纹合成）

`dt` 上限 0.05s，避免切后台返回时大步长穿透碰撞。

**v0.10.0 暂停：** `frame()` 在 `runPause !== 'running'` 时跳过 `runner/session/spawner/architecture/lobby/camera` 的所有推进，只保留 HUD 与渲染；`countdown` 也走冻结分支，仅递减 `resumeCountdown` 并更新数字。恢复时重置 `lastFrame`，避免把暂停时长算进下一帧。

**v0.7.1 低功耗：** 主循环入口改为 `wakeFrames()` 管理 `frameRequest`。`enterTitle()` 起 10s 计时；`settleTitleBackdrop()` 在仍停留标题页时加 `html.title-idle`、取消 rAF、冻结最后一帧。`enterMenu()` / `enterSelect()` / `startRun()` 调 `wakeTitle()`；若此前 idle，会重新 `requestAnimationFrame`。`resize()` 在 idle 标题页只补画一帧。调试可用 `debugSettleTitle()` 立即触发。**v0.13.0：** `enterTitle()` 在 `lobby.setVisible(true)` 后调用 `lobby.setActorsVisible(true)`，三名角色留在标题页，由 76px 毛玻璃软化；`enterMenu` / `enterSelect` / `returnToLobby` 同样为 `true`；idle 静态层为 `#scene { filter: blur(48px) … }`，`.start-blur` 的逐帧 `backdrop-filter` 关闭。

### 3.4 纯 UI 入口

```
ui.html
  └─ src/ui-preview/main.ts
       ├─ 插入 CSS 货运舞台 #ui-preview-stage
       ├─ new Hud(host)            ← 复用正式 UI 组件
       ├─ new MenuUi(host)         ← 复用正式 UI 组件
       ├─ mock session             ← 与 GameSession 同形状，不导入玩法运行时代码
       ├─ 620ms 模拟加载 → hud.showStart() + menu.showTitle()
       ├─ 默认 title；?screen=lobby|select|run|gameover 直达
       └─ window.__dandanUi = { getState, goto, endRun }
```

- 文件：`ui.html`、`src/ui-preview/main.ts`、`src/ui-preview/ui-preview.css`；构建入口在 `vite.config.ts` 的 `rollupOptions.input.ui`。
- 舞台为纯 CSS：顶棚、墙面网格、透视地板、聚光/光束、货箱剪影、传送带、水印、速度线、暗角；`data-mode="title|lobby|select|run|gameover"` 驱动色调与装饰。
- **不创建 canvas，不加载 Three.js / GLB，不实例化 RouteWorld / Runner / Spawner / 输入系统**；`test:ui` 会断言 `canvas: false` 与 `threeResources.length === 0`。
- 模拟跑局：14.2 m/s、每 2.4 s 一枚金币、18 s 自动结算，`score = floor(distance) + coins * 10`；只用于演示 HUD，**不是玩法数值**。
- 暂停样张（v0.10.0）：暂停键 / `P` / `Escape` / `visibilitychange` 冻结模拟距离，继续后 3s 倒计时；`getState().pause = { state, countdown }`。
- 无 3D 角色：大厅中央保留演出空位，选角页以角色拉丁名大字水印代替模型；这是 UI 移植样张，不是游戏画面验收。
- 设置版本标签覆盖为 `v0.14.0 · PERSONA HUD`；正式游戏为 `v0.14.0 · THREE r186`。
- `Hud` / `MenuUi` / `style.css` / `menu.css` 为两个入口共享；改共享 UI 必须同时跑 `npm run test:menu` 与 `npm run test:ui`。

---

## 4. 模块职责

| 模块 | 职责 | 改动注意 |
| --- | --- | --- |
| `src/config/unity-rules.json` | Unity 导出参数 | **冻结**；不要直接改数值 |
| `src/config/rules.ts` | 类型化读取参数 | 只读包装；新增字段不要改既有值 |
| `src/config/characters.ts` | 角色名、配色、技能文案 | 已定名氮氮 / 鲁鲁 / 特特 |
| `src/config/menu.ts` | 选角/大厅舞台、投递、背板参数 | 表现层可调；不改玩法 |
| `src/game/route.ts` | 路线采样、模块推进、弯道/大厅/走廊入口选择 | **规则冻结**；改动需用户批准 |
| `src/game/session.ts` | 速度、距离、分数、金币、最佳分 | 计分规则冻结 |
| `src/game/runner.ts` | 三车道、跳跃/二段跳、滑铲/翻滚、碰撞状态 | 手感参数来自规则，不可擅改 |
| `src/game/input.ts` | 键盘、触屏手势、取消与失焦清理、暂停门控 | 新增输入时保持 `pointercancel`/`blur` 清理；`setEnabled(false)` 必须清空队列与进行中的手势，恢复后不得补执行 |
| `src/game/spawner.ts` | 障碍/金币生成、组合、回收 | **规则冻结**；金币组先在 `spawnRow` 排队，下一排落地后按 `freeMask` stamp；只走下一排空车道，优先两排皆空；没有贯通车道时后移反应净距；整组预验证，禁止逐枚静默丢弃；跳跃弧可越 Low，High 从顶部跨过；改后必须跑 `test:coins` |
| `src/game/model.ts` | 运行时障碍/金币实体 | 改动会影响测试与可视化 |
| `src/game/run-camera.ts` | 跑局、大厅、选角镜头；attract 漂移；定格冲击 | 可继续优化体感；不得改变玩法判定 |
| `src/game/opening.ts` | 三人远景、眼平推近、怔住、拉远、固定位置跟头、原窗外/跟随交接 | 配角在怔住后的拉远开始时向远离相机方向离开，仅露末尾；不得恢复横跑展示。快速段强模糊，主体眼部景深跟踪；硬切/结束复位 |
| `src/render/architecture.ts` | GLB 建筑流式实例与回收；每个走廊模块挂载程序化完整街区 | 不能破坏 moduleLength/retention 语义；`NativeHallMatched` 自带近景走廊，不再叠加授权外景 kit；模块退役必须 `disposeSkyline` |
| `src/render/skyline.ts` | 每走廊模块的确定性完整街区（临街楼/塔楼/远景/铺地），顶点色合并为单个 `corridor-skyline-surface` | 保持 1 draw call/模块；窗格朝向步道与来路；高度受追逐镜头裁切带约束，不要做成连续白墙 |
| `src/render/coords.ts` | 路线距离 → 世界坐标、实体横向/高度落位 | **按实体自身路线距离取切线**；不要用模块起点或镜头距离的切线，否则总裁厅 S 弯后整排偏移 |
| `src/render/curved-world.ts` | 在材质上注入曲面顶点变换 | 不能改曲率语义 |
| `src/render/character-assets.ts` | 三角色原生派生数据 + 菜单 GLB 预加载、包围盒、蒙皮复制 | 加载失败必须可见；不要静默回退 |
| `src/render/runner-visual.ts` | 原生 / 菜单角色、印刷材质、跑跳翻滚/投递动作、选中/脱离混合 | 原生动画采样前调用回头层 `preparePose()`，避免捕获叠加两次；保留源材质顶点色。选角 yaw 由 `faceCameraYaw()` 校准；不要绕过 `releaseSelectedPose()` |
| `src/render/tete-motion.ts` / `tete-performance.ts` | 原笑脸特特 VRM、独立身体 TRS、2.25 倍跑频、头部下移、接地、fast80 重定向和状态混合 | O 嘴及 expressionTracks 已否决；接地支撑点必须匹配当前模型。头部偏移不累加，重开清理旧状态；保留 run/跳跃及滑滚映射 |
| `src/render/tete-secondary-motion.ts` | 完整显示层换道惯性、7° 侧倾和约 80° 半回头 | 只移动 presentationRoot/wrap，不能局部平移脊柱拉开腰缝；不改变 Runner/collider；动作打断平滑退出、暂停不推进、不累积 |
| `src/render/native-tongue-lookback.ts` | 氮氮原回头/吐舌与高频安全调度 | 回头结束后等 5–8 秒安全跑动并对齐步频；打断 0.12 秒退出；剥离上帧 additive 后才能采样/捕获新动作，不改原表情数据 |
| `src/config/lobby-wheel.ts` / `src/render/menu-wheel-throw.ts` | 当前默认 fast80 菜单动作及时钟 | 用户本轮明确指定来源，旧 1.4 秒特特候选不再默认；道具离手时刻与实际手掌锚点必须共同验证 |
| `src/render/native-motion.ts` | 原生动作状态混合 | 旋转混合不得让第二输入与目的对象别名相同；保留 v0.10.4 的跳跃和混合稳定性修复 |
| `src/render/select-backdrop.ts` | 六层双色半调放射背板、确定性不规则射线、常转、换人剥离、定格冲击环 | 颜色只由角色主色 + 180° 互补色生成；缩小后 group 仍以 `FLIGHT_FRAME_REFERENCE=2.72` 适配；不改镜头/玩法 |
| `src/render/screenprint.ts` | 半调网点、墨线、套印、纸纹、暗角、现有景深与相机速度模糊 | 只作用于 3D；DOM UI 保持清晰。开场快速段模糊上限48 px，静止为0；眼部焦距景深与强motion同时保留，硬切重置历史 |
| `src/render/lobby-stage.ts` | 三人投递演出、`roster` 演员组与 `setActorsVisible`、背板挂载/揭示/定格 | 抛物线/残影/镜头参数在 `menu.ts`；墙面贴纸/漆斑/冲击印不进 `roster`，只有角色、手持罐、投掷物与拖影进；v0.13.0 标题页必须保持演员可见（`enterTitle()` 传 `true`），由 76px 毛玻璃软化；不要恢复 v0.12.1 的空场封面 |
| `src/game/game-app.ts` | 主循环、标题 attract / 10s 低功耗冻结与唤醒、菜单状态机、跑局暂停状态机与自动暂停、调试接口 | 不要用裸 `requestAnimationFrame` 绕开 `wakeFrames()`；标题 idle 只能在 `menuMode==='title'` 成立；暂停必须走 `advance()` 闸门，不能只停角色；`enterTitle` 保持演员可见并重新计 idle，其余菜单态也恢复演员 |
| `src/ui/hud.ts` | 加载 / attract 标题（点击开始、原生 `.start-tap` 按钮、`.title-mark` 同体涂鸦）/ v0.10.0 左右双列 HUD（左栈分数/距离，右列暂停/金币）/ 暂停海报与 3 拍倒计时 / v0.9.3 图标涂鸦结算 / 黑屏；弹簧按压 | 数字顺序固定为 分数 → 距离（左栈）→ 暂停键 → 金币（右列）；v0.14.0 后左栈 83/60px、右列金币板 138px（≤360 档 126px），数字左对齐 53–62 / 37–43 / 37–44px，必须用 `--font-num`（Titan One）；哈弗币章 20×20 `contain` 在 `COINS` 文案左侧、整枚落在标签内，可见文案“哈弗币”；`tabsTiny/typeLarge/onTab/rowClear/breakoutRightOk/breakoutLeftOk/sideOrder/pauseTap/iconInTag/iconBesideCopy/tagOnPlate` 拦截；`setValue()` 必须同时写 `dataset.text`；暂停必须同步 `aria-expanded`、焦点与 `.beat` 重触发；结算长总分写 `data-size` 保持单行；不要恢复全局 any-key、`.start-halo`、HUD 泼溅/斜杠/角括号、旧金色圆章或拉伸图标 |
| `src/ui/title-graffiti.ts` | 标题/大厅共用的多层丝网印涂鸦 SVG（撕边墨块、纸底、珊瑚错版、轨道环、双喷溅、网点、缎带、火花、胶带/印章/套准；v0.14.0 加 4 枚卡通爆炸、17 点喷漆飞沫、4 条湿漆滴、右上角氮氮剪影跑圈） | 一块 640×340 内联 SVG，颜色走 `--tg-*` token；必须由 `.title-mark` 字号驱动，不要改回 `vw` 或独立装饰层；封面 128%、大厅 112% 且下移 22%；不要恢复 `.splat-field`；每类图层必须有独立入场/待机/退场，涂鸦整场只允许在 0.34s 后 0.16s 淡出，不得盖住分层动作；`.tg-runner` 只用于装饰，不得抢夺字标层级 |
| `src/ui/menu.ts` | 大厅 / 选角（`.stat-ring` 伪 3D 圆环 + 切人退场）/ 设置对话框 / 声音开关 / 三键工具列（封面 → 声音 → 设置）/ `onTitle` 返回封面 / 揭示与退场 / 单槽方向队列 | 两个入口共享；保留 `#open-select` / `#lobby-run` / `#menu-home` 与原回调；`#menu-home` 的 `aria-label="返回标题页"` 与 `onTitle` 不要删除；无擦除转场；飞行中不要改目标；左右邻居按 `NATIVE_MENU.actorVisualOrder`（lulu → nannan → tete）取屏幕站位；`renderStats()` 必须写 `--value`；切人 470ms、返回 450ms；版本标签 `v0.14.0 · THREE r186` |
| `src/ui/spring-press.ts` | WAAPI 弹簧按压 | 减弱动态时禁用；选择器见文件 |
| `src/ui-preview/main.ts` | 纯 UI 状态机、模拟会话、暂停样张、URL 参数、调试接口 | 不得导入玩法/Three.js 运行时；暂停只影响模拟距离与 HUD |
| `src/ui-preview/ui-preview.css` | CSS 货运舞台与模式切换 | 无外部素材 |
| `ui.html` | 纯 UI 设计入口 | 多页构建第二入口 |
| `src/style.css` | 设计系统、标题页（v0.13.0 角色可见 + 76px 毛玻璃 / 奶白光晕 / 霜粒 / 内描边；v0.14.0 逐层退场与 `#ui.title-exiting`）、v0.10.0 双列 HUD 与暂停海报/倒计时、v0.14.0 HUD 回调尺寸、v0.10.2 哈弗币银色金币板、v0.9.3 图标涂鸦结算、响应式、状态 | 修改需同步 UI_SPEC，并双入口回归；硬币板在右列且数字右对齐，是刻意镜像；金币标签落 75px 墨块、数字 `right:30px`；哈弗币章 20×20 在标签左侧；银色 `--silver / --silver-hi / --silver-deep` 不要改回金色；结算长分数 `data-size=long|xl` 不得换行或把单位挤出墨带；`.start-blur` 的 76px blur、`::before` 光晕与 `::after` 霜粒是封面毛玻璃本体，idle 下必须落到 `#scene` 静态 `blur(48px)` 且逐帧 `backdrop-filter` 为 `none`；四字 `start-letter-out` 必须保持 45ms/字错峰；`#ui.title-exiting` 是交接必需层，不得删除或改成长期 z-index |
| `src/ui/menu.css` | 大厅、选角、设置、三键工具列（`.home-btn` / `.sound-btn` / `.gear-btn`）、伪 3D 数值圆环、v0.7–v0.9 追加覆盖与退场 | 修改需同步 UI_SPEC，并双入口回归；不要在文件开头重写旧分层，只在末尾追加新版本覆盖；三个工具键同尺寸同列，封面键在最上方；`.stat-column` 104/96/92/76/64px 与 820px 桌面轨是 v0.13.0 基线，`.stat-mount` 22px 内凹盘预留给 3D 武器，不要填死；帽签/数值章必须保留“示意” |

---

## 5. 玩法规则与单一事实源

**唯一事实源：** `src/config/unity-rules.json`
**原始场景：** `Assets/Scenes/Main.unity`（Unity 源工程）

> `unity-rules.json` 是 v0.1.0 迁移时从源工程导出的冻结副本，**不会随源工程当前编辑自动同步**。源 `Main.unity` 已外部漂移（见 §8.5）；在用户冻结基线并明确要求重新导出前，不要用当前源工程反推或改写这组数值。

`src/config/rules.ts` 导出：

- `GAME`（GameManager）
- `ROUTE`（PresidentRouteWorld）
- `PLAYER`（PlayerController）
- `CAMERA`（CameraFollow）
- `SPAWNER`（ObstacleSpawner）
- `MENU`（MainMenuPresentation）
- `OPENING`（OpeningSequence）
- `OPENING_CAMERA`（OpeningCameraSequence）

关键不变量（完整值见 [MIGRATION_CHANGELOG.md §10](./MIGRATION_CHANGELOG.md)）：

- 速度 13 → 22，每 15s +0.5；
- 1 分/米，10 分/金币；
- 模块长 28.5，前视 144，预留 240，保留 60；
- 曲率 0.004，近直段 12；
- 走廊 1000–1500；
- 大厅缩放 2.13724065，开场大厅 1；
- 玩家车道 -2.2 / 0 / 2.2，跳跃 14.25，重力 -39，滑铲 0.65s。

**修改规则的正确流程**（仅在用户明确要求时）：

1. 在 Unity 源工程修改并重新导出 `unity-rules.json`；
2. 更新本 Web 工程的 JSON 与类型；
3. 更新 CHANGELOG、UI_SPEC（如涉及）与测试；
4. 重新验证路线/生成/手感；
5. 不得只在 Web 端改一个“看起来更好”的数值。

---

## 6. 输入

### 6.1 键盘（`src/game/input.ts`）

| 按键 | 指令 |
| --- | --- |
| `A` / `ArrowLeft` | 左车道（code 1） |
| `D` / `ArrowRight` | 右车道（code 2） |
| `Space` / `ArrowUp` | 跳跃（code 3） |
| `S` / `ArrowDown` | 翻滚/滑铲（code 4） |
| `P` / `Escape` | 跑局暂停 / 继续（v0.10.0；`event.repeat` 忽略） |

- `event.repeat` 被忽略；
- 事件会 `preventDefault()`，避免页面滚动。
- 暂停时 `input.setEnabled(false)` 同时清空 `queue`、指针与当前手势；`pointercancel`、`blur`、`visibilitychange` 仍照常清理。恢复后不会补执行暂停期间的手势。
- **标题页不监听全局键盘**（v0.7.1 起）。只有 `#start-screen` 的点击/轻触会开始；`.start-tap` 是原生按钮，Tab 聚焦后 Enter/Space 也可触发，但不再有“按任意键开始”。

### 6.2 触屏/鼠标

- 在 `#scene` canvas 上 `pointerdown`，将手势起点与指针记录下来；
- 位移超过 `PLAYER.swipeThreshold`（按屏幕短边缩放，最低 0.5×）时触发方向：
  - 左滑 → 1
  - 右滑 → 2
  - 上滑 → 3
  - 下滑 → 4
- 同一连续手势方向只消费一次；再次改变方向需要超过阈值。
- `pointercancel`、窗口 `blur`、页面 `visibilitychange` 会清空指针与手势方向。
- `input.reset()` 在开局/重开/返回大厅时调用，防止旧输入穿透。
- 选角页的左右滑动由 `MenuUi` 自己监听，阈值 `max(30px, 5vw)`，且水平位移需明显大于垂直位移。

> 输入队列由 `poll()` 拉取（splice 清空），不要在外部直接读私有 queue。

---

## 7. 设置、持久化与无障碍

### 7.1 localStorage

| 键 | 内容 | 写入 |
| --- | --- | --- |
| `dandan_ui_settings_v1` | `{"quality":"high\|standard","motion":"full\|reduced","sound":"on\|off"}` | 设置面板 / 声音键 |
| `dandan_best_score` | 最佳分数字符串 | 结算刷新最佳时 |

- 读取失败（隐私模式/禁用存储）使用内存内回退，不阻塞游戏。
- `UiSettings` 默认值：quality `high`；motion 跟随 `prefers-reduced-motion`；sound `on`。
- **`sound` 只是持久化状态**，`applySettings()` 会写 `data-sound` 与 `.sound-muted`，但工程内没有任何 `AudioContext`、音频文件或播放调用。

### 7.2 设置项行为

- **画面质量**
  - 高清：`pixelRatio = min(devicePixelRatio, 2)`
  - 流畅：`pixelRatio = min(devicePixelRatio, 1.35)`
  - 仅像素比，不是完整画质档；不会关闭 screenprint、blur 或半调。
- **动态效果**
  - `full`：正常弹簧/晃动/标题 bounce/选角背板旋转；
  - `reduced`：根 html 加 `.reduce-motion`，关闭多数循环动画，缩短卡片入场，标题退场即时，镜头 `setReducedMotion(true)`；**没有**菜单擦除（该转场已删除）。
- **声音**
  - 大厅右下 `.utility-rail` 中间按钮直接切换 `on/off`（自上而下：封面 / 声音 / 设置）；
  - `aria-pressed` 与 `aria-label` 同步；无音频播放。
  - 标题页、选角页、跑局与结算都不显示该按钮。

### 7.3 设置入口

- **仅大厅右下工具列**的齿轮（`#menu-gear`，46 × 46；≤760h 为 42 × 42）打开设置；
- 同一工具列最上方是封面键 `#menu-home`（同尺寸，`aria-label="返回标题页"`），经 `Menu.onTitle` → `GameApp.enterTitle(false)` 回到 attract；纯 UI 入口映射 `goTitle()`；
- 标题页、选角页、跑局、结算、过场：工具列隐藏（`menu.hideAll()`）；
- 关闭方式：关闭按钮、点击遮罩空白、`Escape`；
- 设置是真正的对话框：`role="dialog"`、`aria-modal="true"`、`aria-labelledby`、背景 `inert`、手动 Tab 循环、打开后聚焦首个选中项、关闭后焦点回到齿轮；
- 已知缺口：不是原生 `<dialog>`，读屏器对 `inert` 的支持需复核。

### 7.4 状态样式

- 按钮有 `:hover`、`:active`、`:focus-visible`；分段按钮带 `aria-pressed`；
- `spring-press.ts` 为菜单按钮、箭头、技能槽、工具键、分段按钮、重试/返回与开始点击提供 430ms WAAPI 弹性反馈；`reduce-motion` / 系统减少动态时禁用；
- 工具键为 46 × 46 纯图标，封面/声音/设置三键同列同尺寸；声音键有 `.sound-muted` 反色状态；
- 主按钮最小高度 58px（大厅）/约 54–58px（选角）；`mini-btn` 44px；分段按钮 48×44px；
- UI 目标基于 430 × 932，安全区使用 `env(safe-area-inset-*)`。

---

## 8. 渲染与资产

### 8.1 Three.js 与 screenprint

- `WebGLRenderer`：`antialias: true`、`powerPreference: 'high-performance'`、`outputColorSpace = SRGBColorSpace`、ACES Filmic tone mapping；关闭实时阴影。
- 相机：`PerspectiveCamera(CAMERA.runFieldOfView, aspect, 0.06, 520)`。
- 曲面：`updateCurve(position, heading)` 每帧更新，`curved-world.ts` 用 `onBeforeCompile` 注入顶点位移；不要把曲率改成别的值。
- 屏幕适配：canvas 覆盖全屏，`resize` 更新 renderer 尺寸与相机 aspect。
- `screenprint.ts`：场景先渲染到离屏 target，再在 shader 内做 ACES/sRGB、限定调色板、半调网点、深度墨线、套印偏移、纸纹、暗角与印刷边框；DOM UI 在 canvas 上方，不受影响。
- `lighting.ts`：程序化丝网印天空（半调日落、印刷太阳、光束、云条）。
- `select-backdrop.ts`：运行时 1024² Canvas 生成 20 楔形放射盘 + 5 层喷溅/碎片，CanvasTexture 双色（主色 + 180° 互补），不是外部图片；真机摩尔纹与色带需检查。
- 标题页的 76px 高斯模糊是 DOM `backdrop-filter`（v0.13.0），不是后处理；低端机降级策略未做。

### 8.2 建筑与角色资产

```
public/assets/architecture/
  corridor.glb          3,953,572 bytes
  corridor.meta.json
  corridor.bounds.json
  halls.glb             8,040,764 bytes
  halls.meta.json
  halls.bounds.json

public/assets/fidelity/characters/
  nannan.json           ~3.73 MB
  lulu.json             ~2.26 MB
  tete.json             ~2.75 MB
  animation-data.bin    ~18.04 MB（三份 JSON 共享一次 fetch）
  textures/

public/assets/characters/
  nannan-menu.glb       ~0.71 MB
  lulu-menu.glb         ~0.89 MB
  tete-menu.glb         ~0.73 MB（源 prefab 名 TeteTemporary）
  nannan-opening.glb    ~0.15 MB
  nannan.glb            1,099,836 bytes（v0.4 追溯，当前跑局不加载）
  lulu.glb              1,272,692 bytes（v0.4 追溯）
  tete.glb              1,110,784 bytes（v0.4 追溯，临时绿装）
```

- `ArchitectureStream.load()` 并行加载走廊/大厅，进度用于加载界面；
- 走廊按 `ROUTE.moduleLength` 放置，模块位置通过路线采样与朝向计算；
- 大厅按路线 section 放置，普通大厅缩放 `hallUniformScale`，开场大厅 `openingHallUniformScale`；
- 回收：走廊超出 `retainedBehind`，大厅额外留 120；
- `reset()` 清空实例并按当前路线重建，重开时调用；
- 测试可看 `__dandan.architecture.debugCounts()` 的 `modules/halls/through`。
- 角色：跑局使用原生派生 JSON（43 joints；Nannan/Tete 13 clips、Lulu 14 clips；1024 JPEG）；大厅/选角使用菜单 GLB 与 `SkeletonUtils.clone()`；
- 导出管线：`tools/fbx-pipeline/export_character.py`（Blender headless，60 fps，移除对象级 root track）、`prepare_textures.mjs`（1024 JPEG）、`make_tete.mjs`（临时绿装重着色）；源工程只读。

### 8.3 资产来源与发布风险

- 角色原始网格/贴图来自用户 Unity 工程；Lulu 使用独立 `LuluBody` 与 `Lulu_BaseColor.jpg`；Tete 的正式设定仍未确认；
- 建筑来自用户 Unity 工程的导出与后续优化；
- 场景贴图优化在开发期参考了《三角洲行动》的“航天基地”地图，但**当前仍未完成商业级材质重制**；
- 按导出说明，第三方参考资产只允许学习/非商业验证；**发布前必须替换为有授权的正式资产**；
- 不得覆盖或回写 Unity 源资产、源 FBX、`TongueLookback` 资源；
- `public/assets/unity-export/` 已在 `.gitignore` 中忽略；`public/assets/architecture/` 与 `characters/` 未忽略，提交前需确认授权与仓库策略；
- UI 字体（Bagel Fat One / Titan One / Sour Gummy / KN Bobohei）均为 OFL 1.1，可随 Web 包分发，OFL 全文在 `public/assets/fonts/`；商业汉仪字体已删除，不再构成发布阻塞；Titan One 于 v0.13.0 以 OFL 版本恢复，仅用于数字；
- `tools/unity-*.log`、`tools/unity-audit.txt` 可能含许可证/认证信息，禁止整份公开。

### 8.4 角色、障碍与动作

- 跑局使用原生派生角色（`public/assets/fidelity/characters`），大厅/选角使用原生菜单 GLB（`*-menu.glb`）；障碍/道具仍为程序化形状（`props.ts`）；
- 三名角色使用各自原生跑酷动作与原生菜单姿态，不再共享 Nannan clip；逐段差异、体态与商业品质仍未验收；
- 随机回头吐舌已接原生网格/舌骨；选角吐舌为程序化校准；正式表情系统仍待素材；
- 不要安装未审查的候选模型到 Unity Main，也不要直接把未经重定向的 `.anim` 曲线套到 Web 角色；
- 大厅投递参数位于 `src/config/menu.ts`（`MENU_THROW`）：循环 `7/30 s`、释放相位 `2/7`、飞行 `0.65 s`、重力 `28`、罐体 `0.085 × 0.047 × 0.149`；大厅相机 `(19.2641, 1.7548, 0.517)`，水平 FOV `78.57881°`；
- 选角特写见 `MENU_SELECTION`：`duration 1.12`、`switchDuration 0.92`、`backDuration 0.78`、`fov 36`、`revealStart 0.56`、`poseArrival 0.86`、`backdropDistance 0.55`、v0.9.3 距离 `3.90 / 4.02 / 3.86 m`；
- 定格反馈：`runCamera.punch(1)` + `select-backdrop.kick()`；**不要恢复边缘闪光或 2D 海报冻结**，除非用户明确要求并重新验收。

### 8.5 源工程核验与基线漂移（v0.4.0 / v0.5.0 重要）

- **v0.3.0 基线：** `Main.unity` SHA256 `9df584a4f54d6d473fd96e5ea7e92396293a0fa65fbd0575755ea7c38ab49420`，mtime `2026-10-23 01:36:50`。
- **2026-10-26 首次复核：** SHA256 `a6ed4b97448a882238e3770beaf7f7abb90bc5da704947bbb18827ea6fb58311`，mtime `2026-10-25 20:00:19`；新增 `Assets/ApprovedActions/`（`GameplayNannan/Lulu/Tete.prefab`、`Menu0/1/2.prefab`）与 `output/approved-actions-20261025/`。
- **文档收尾时再次复核：** SHA256 `bd2d55dcc78c4a15ee059f26289cdebcfd8c1afb220df31a6018ea268b345c10`，mtime `2026-10-26 00:22:16`，大小 103,888 B。源工程仍在被外部编辑/保存。
- **v0.5.0 高保真接管检查点：** `Main.unity` SHA256 `1D04568929AEF2BEE98273B87970769774DAB2D8225B05E2A69B0B92CCB18D4D`；只读派生数据落在 `public/assets/fidelity/characters`（角色 JSON、`animation-data.bin`、`textures/`），导出脚本 `WebFidelityReadOnlyExport.cs` 仅响应显式请求，不保存 Main / prefab / mesh / clip / 材质。报告入口 `G:/氮氮快跑/output/web-fidelity-takeover-20261026/review.html`。
- v0.4 的角色 GLB 于 `2026-10-25 19:17–19:19` 导出，早于上述改动；v0.5 菜单 GLB（10-26 01:56）与原生派生数据（10-26 20:53–21:32）来自不同时点，**不能混称与当前 Main 一致**。**不要用单次 hash 作为新基线**；集成前需用户冻结源工程并确认目标版本。
- 曾尝试将 `Menu0/1/2_A_KimodoBriskThrow.anim` 的完整 transform/四元数曲线套到 43 骨 GLB；浏览器探针出现角色压到地面、头/手高度接近 0，判定 rest pose/骨骼朝向不兼容。实验转换文件已清理，未进入构建。
- 前序迁移曾在源工程 `Assets/Editor` 新增 4 个只读导出/审计脚本；经复查不保存场景、不修改资产，但仍已按用户批准归档并移除：
  - 归档目录：`tools/unity-editor-scripts/`（含 `.meta` 与 `manifest.txt`）；
  - `WebMigrationAudit.cs` SHA256 `ac214f828fa575290171e72da1bb6aefd0fad66e754bb8a820ac98287bf3ecd6`；
  - `WebMigrationExport.cs` SHA256 `acf514e496445ff081c88ea507ab54a542f0f76a4b2e0b4fc655e1b298439e34`；
  - 源工程 `Assets/Editor` 中已无 WebMigration 文件；场景、模型、贴图、FBX、`TongueLookback` 未动。
- 归档脚本不属于构建，不要重新导入源工程；任何新导出/重定向前先与用户确认当前基线。

### 8.6 字体与描边（v0.14.0）

- 文件（`public/assets/fonts/`）：`CherryBombOne-latin.woff2` 22,752 B（v0.14.0 拉丁显示主字）；`BagelFatOne-latin.woff2` 24,376 B（后备）；`TitanOne-latin.woff2` 10,732 B（数字专用）；`SourGummy-latin-var.woff2` 31,892 B（100–900 可变）；`KNBobohei-Subset.woff2` 62,752 B（331 个 CJK 字形 + ASCII/标点；覆盖当前界面 326 个，缺字 0）；OFL 全文五份（含 `OFL-CherryBombOne.txt`）；兜底 `ZCOOLKuaiLe-Regular.ttf` 与 `SmileySans-Title-Subset.woff2`（3 字）。
- 角色：
  - `--font-num`：Titan One（仅数字：HUD、结算、计数、圆环数值章）；
  - `--font-display` / `--font-bubble`：Cherry Bomb One（拉丁标题、英文贴纸、大厅标题、选角拉丁名/计数/属性帽、设置版本、结算英文），后接 Bagel Fat One；
  - `--font-copy`：Sour Gummy（正文、按钮、说明、小标签）；
  - `--font-title` / `--font-cn`：KN Bobohei（中文标题、选角中文名、界面中文），后接 ZCOOL / Smiley 兜底。Cherry Bomb 没有 CJK，中文必须继续落到 KN，不得用拉丁字强行排中文。
- 描边与高光：中文标题 `.wordmark-cn` 保持 `--wm-stroke: clamp(9px, 2.15vw, 13px)` `-webkit-text-stroke` + `paint-order: stroke fill`，`text-shadow` 两段（`0.105em 0.16em` 墨边 + `0.13em 0.195em` 套色板）；英文 `.title-en` 为 **0.085em 墨边 + 单段 `0.05em 0.062em` 硬墨影**，`::after` 用 176° 白渐变裁进字形做伪高光；HUD 数字 2.2–2.8px；选角拉丁名 4px 深墨边（紧凑档 3px）；所有文字保留墨黑边，不得为了“更干净”移除描边或改成投影。标题 `text-shadow` 仍最多两段。
- 加载：`index.html` / `ui.html` 预加载 Cherry Bomb + Bagel + Titan + Sour Gummy + KN；`src/main.ts` 的 `document.fonts.load` 现在同时覆盖 **Cherry Bomb / Bagel / Sour Gummy / KN / Titan** 后再显示标题，避免首帧回退到 Arial Black。
- 子集流程：`tools/font-subset-text.txt` 收集当前界面用字，pyftsubset 生成 woff2；新增中文文案后若缺字，先补文本再重建子集，`test:menu` 的 `document.fonts.check` 只覆盖「氮氮快跑」。
- 未验收：物理 iPhone DPR 3 描边清晰度、Safari 对可变字重的插值、低端 GPU 上大量描边的光栅化成本、Cherry Bomb One 的字面重心与最终商业观感。

### 8.7 标题页：保留角色、76px 毛玻璃、分层涂鸦与返回入口（v0.14.0）

- **保留角色**：`LobbyStage` 的 `roster` 子组收拢全部角色相关对象（三副骨架、手持喷漆罐、每角色 6 个投掷物与 3 个拖影），墙面贴纸、18 个漆斑与 8 个冲击印仍在 `group` 上。`GameApp.enterTitle()` 在 `lobby.setVisible(true)` 后调 `setActorsVisible(true)`；`enterMenu` / `enterSelect` / `returnToLobby` 同样为 `true`。`present()` 在 `actorsVisible` 时为大厅/选角注册 `protectFace()`；标题模式不再跳过。v0.12.1 的“空场封面”已撤销，测试断言标题页 `actorsVisible === true`。
- **毛玻璃**：`.start-blur` = `backdrop-filter: blur(76px) saturate(1.18) brightness(0.92) contrast(0.62)`，`inset: -56px`、`transform: scale(1.05)`，烟灰蓝多层压暗 + 左上奶白/右下青柠微光；`::before` 两段 screen 混合奶白/钴蓝柔光，`::after` 3px `radial-gradient` 霜粒（overlay，opacity 0.62）。`.start-screen` 有 1px 内描边与 24px 顶部内高光。
- **低功耗**：`html.title-idle #scene` 用 `filter: blur(48px) saturate(1.12) brightness(0.82)`；`.start-blur` 的 `backdrop-filter` 在 idle 下计算为 `none`。`test:menu` 断言正常态 blur ≥68px、`::before/::after` 为径向渐变、idle 态为 `none`。
- **同体涂鸦**：`src/ui/title-graffiti.ts` 生成 640×340 的丝网印 SVG，挂到 `.title-mark` 的 `.title-graffiti`（`width:128%`、绝对定位、`z-index:1`），四字 `.start-title-cn` 在 `z-index:2`；大厅 `.lobby-graffiti` 为 112%、下移 22% 自身高度并隐藏重复胶带。禁止使用 `vw`；旧 `.splat-field` 已删除，不要恢复。入场四字 `0.18s + 0.11s/字`；整页 0.54s + 模糊 0.5s/0.08s，`reduce-motion` 压到 0.001ms。
- **v0.14.0 新增层**：4 枚手剪 8 角卡通爆炸（左下/右中/上中/右下；a/b/d 各 4 根动作射线，共 12 根，c 为无射线纯芯；`tg-burst-in` 回弹 + 3.4s 呼吸）；17 个喷漆点/喷线（逐点 `--d`、2.6s 闪烁）；4 条湿漆滴 + 1 个滴点（`scaleY` 长出、退场下坠 36px）；右上角 `.tg-runner` 青柠色氮氮剪影在 140 单位短跑道上持续奔跑（两帧腿交替、围巾/速度线/尘点/滚动虚线，`translate(520 42) scale(0.66)`）。每类都有独立退场：爆炸按 a 膨胀 1.5×、b 内爆 0.32×、c/d 缩到 0.18×，喷漆放大淡出，漆滴坠落，剪影向右 62px 跑出且跑道压到 14%；涂鸦整场只在 **0.34s 后淡出 0.16s**，四字仍 45ms/字甩出。`reduce-motion` 下剪影停在单帧。
- **交接层级**：`.start-screen` 在 `#ui`（z-index 10）内，而大厅 `.menu-root` 在点击瞬间以 z-index 15 挂载；`src/style.css` 的 `#ui.title-exiting { z-index: 20; }` 在 `hideStart()` 退场期间把 HUD 根层抬到大厅之上，560ms 收起后移除，`showStart()` 清残留。删除它会让逐层退场被大厅盖住（Chromium 也会剔除被遮挡的合成动画），看起来像“没有退场”。
- **返回入口**：`.utility-rail` 三键固定顺序 封面 → 声音 → 设置；`#menu-home` 为 46 × 46（≤760h 42 × 42）圆形描边房屋图标，`aria-label` / `title` 均为「返回标题页」。`Menu.onTitle` 是唯一回调，两个入口分别接到 `enterTitle(false)` 与 `goTitle()`。
- **已知缺口**：76px blur + 两层伪元素 + SVG `feDisplacementMap` 在移动 GPU 的真实帧成本、发热与低端机降级未测；封面键拇指可达性、涂鸦在物理屏的细节、四字退场手感未验收。

### 8.8 跑局 HUD 回调尺寸与选角伪 3D 圆环（v0.14.0）

- **HUD**：分数板 83px / 距离板 60px / 金币板 68px，左栈 `clamp(132px, 35.5vw, 158px)`、gap 8px，右列金币板 138px（≤360 档 126px），暂停键 50px（≤360 档 46px），背板体统一 75px；数字 `font-family: var(--font-num)`（Titan One），字号 `clamp(53px,14.2vw,62px)` / `clamp(37px,9.7vw,43px)` / `clamp(37px,9.9vw,44px)`，描边 2.8 / 2.4 / 2.4px。金币标签文案“哈弗币”，`.coin-glyph` 20×20 `contain`，位于 `COINS` 文案左侧。板高较 v0.12.1 大版低约 4%，比 v0.13.0 高 8–13%，**不要擅自缩回 v0.13.0 的 77/56/64**。
- **圆环**：`MenuUi` 输出两个 `.stat-column`（`#stat-jump` / `#stat-roll`），内部 `.stat-ring`（`.stat-arc` 锥形进度、`.stat-orbit` 26s 虚线轨道、`.stat-mount` 22px 内凹盘 + 图标）、`.stat-cap`、`.stat-value`（Titan One，`::after` = “示意”）。`renderStats()` 写 `--value`（跳跃 82% / 翻滚 68%），不得把数值当真实加成。入场 `stat-mount-in` 等；切人 `.select-screen.leaving` 圆座 0.4s 下沉剥离，离开计时 470ms、返回 450ms；`revealSelectInfo()` 重新触发入场。
- **响应式**：104px 基准；≤370 窄 96px；≤760 高 92px/底 212px；≤620 高 76px/底 196px 且箭头 44×54、top 45%；≤560 高横屏 64px/底 56px 并隐藏帽签；≥700 宽收进 820px 轨道（`#stat-jump left: max(24px, calc((100vw - 820px)/2))`，右侧对称）。
- **参考限制**：REA / INKWAVE 源码本机不可用，圆环按用户描述与现有丝印语言重建，**不是逐像素照搬**；`.stat-mount` 是未来旋转 3D 技能/武器模型的位置。

---

## 9. 调试接口

浏览器控制台或 Playwright：

```js
window.__dandan.debugState()
// { ready, screen, character, audio, titleIdle, select: { frozenShown, revealShown,
//   freezeTime, style2d, flying, poseProgress, selectionTime, inputLocked, queuedShift },
//   started, opening: { active, phase, elapsed }, chaser, gameOver,
//   pause: { state, countdown, automatic },           ← v0.10.0
//   distance, lateral, feetY, speed, score, coins, obstacles, coinEntities,
//   visuals, architecture, lobby, motion, camera: { position, fov }, calls, triangles }

window.__dandan.startForTest()      // 直接开始跑局（跳过菜单），测试用
window.__dandan.debugAdvance(80)    // 路线推进 80m，测试金币/障碍
window.__dandan.debugPause()        // 暂停模拟，仅保留渲染（v0.6.0）
window.__dandan.debugStep(0.25)     // 固定步进 0.25s，确定性采样镜头/姿态（v0.6.0）
window.__dandan.debugResume()       // 恢复实时模拟（v0.6.0）
window.__dandan.openSelectForTest() // 直接打开选角（v0.7.0 已有）
window.__dandan.debugSettleTitle()  // 立即进入标题 10s 低功耗海报（v0.7.1）
window.__dandan.session.gameOver()  // 强制结算
window.__dandan.runner.isRolling    // 当前是否翻滚
window.__dandan.renderer            // Three.js renderer
window.__dandan.route               // RouteWorld
window.__dandan.model               // 障碍/金币实体
```

- `select.style2d` 在**进入选角后**应被强制为 `0`；大厅 profile 下读到 `0.25` 属于场景印刷参数，不是定格 2D 冻结。若选角期间非 0，说明误接了旧的海报化。
- `select.revealShown` 在 `selectionTime >= 0.56` 时变 `true`；`frozenShown` 只在镜头落位后变 `true`。
- `select.inputLocked` 在进选角与每次 `shift()` 后为 `true`，`freezeSelect()` 落地才解除；`queuedShift` 是飞行中的单槽方向（-1/0/1），最多 1 次。
- `lobby.actors[].release = { releasing, progress, roll, shift }`（v0.8.0）：切人或返回大厅的 0.56s 内 `releasing=true`，`progress` 从 0 走到 1；结束后 `roll/shift` 必须归 0。用 `debugPause()` + `debugStep()` 采样，软件 WebGL 的墙钟会跨过整段混合。
- `titleIdle` 只在标题页停留满 10s（或调试触发）后为 `true`；为 `true` 时 `html` 带 `.title-idle`、rAF 已取消。点击后应立即回到 `false` 并恢复渲染。
- `audio` 只反映持久化开关，不代表有声音。

纯 UI 入口使用独立命名空间，避免与正式游戏混淆：

```js
window.__dandanUi.getState()
// { screen, ready, started, gameOver, character, characterIndex,
//   score, coins, distance, pause: { state, countdown }, settings, canvas }
window.__dandanUi.goto('lobby' | 'select' | 'run' | 'gameover' | 'title')
window.__dandanUi.endRun()          // 强制结束模拟跑局
```

URL 参数：

| URL | 行为 |
| --- | --- |
| `/` | attract 标题页（默认） |
| `/?autostart=1` | 加载后 120ms 直接开始跑局 |
| `/?screen=lobby` | 加载后直接进入大厅 |
| `/?screen=select` | 加载后直接打开选角 |
| `/?viewer=route` | 路线调试查看器（非产品 UI） |
| `/ui.html` | 纯 UI 标题页（无 3D，默认） |
| `/ui.html?screen=lobby` | 纯 UI 大厅 |
| `/ui.html?screen=select` | 纯 UI 选角 |
| `/ui.html?screen=run` | 纯 UI 模拟跑局 |
| `/ui.html?screen=gameover` | 纯 UI 结算 |

自动化测试脚本会生成 `tools/shots/*.png`（已 gitignore），用于结构检查，不作为视觉验收。纯 UI 截图前缀为 `ui-only-*.png`。

---

## 10. 测试说明

### 10.1 测试清单

- `test:menu`：启动即标题页，点击进入大厅；选角箭头/滑动切换（鲁鲁/特特）、等 `.seeking` → `.frozen`、设置与持久化、开场过场、跑局 HUD、结算、返回大厅、刷新恢复。
- `test:gameplay`：开始跑局、左/右滑、二段跳、翻滚、前进 80m、金币收集、障碍闪避、结算、重试、最佳分。
- `test:lobby`：大厅三名 GLB 角色、喷漆罐飞行/残影、大厅到跑局衔接与 HUD。
- `test:hudfit`：四个宽度，每档独立加载后进入跑局，注入最长数字，统计双列越界：分数右越界 90–170px、距离 55–120px、金币左越界 45–120px；左栈墨块 75px 宽、字号下限 53/37/37px、数字压标签、右列金币板固定 138/126px、`sideOrder`、暂停键 ≥44px、哈弗币章在 `COINS` 标签内且位于文案左侧（`iconInTag/iconBesideCopy`）、标签在墨块内（`tagOnPlate`）、视口 guard 与顺序、数字字体栈含 Titan One、图标 20×20 `contain`、文案“哈弗币”。
- `test:coins`（v0.10.2）：固定 `Math.random` 种子 17 / 7331 / 90210，`?autostart=1` 后暂停模拟并 `ensureRoute(4200)`，按 1/30s 步进到 3000m；按车道重建连续金币段（间隔 ≤3.6m），忽略跳跃段与 High 无竖向重叠，断言障碍内金币 `violations`、组中洞 `holes`、贴障碍 lead-in 均为 0，密度 >6/100m，`COIN_TEST_OK`。
- `test:pause`：`?autostart=1` 进入跑局，验证暂停冻结距离、暂停时手势被忽略、继续后的 3 拍倒计时仍冻结、恢复后距离继续且横向不变、`blur` 自动暂停、P 键切换、暂停中重开与返回大厅、0 pageerror；恢复等待为 `distance > heldDistance`，截图写入 `tools/shots/v0100-pause/`。
- `test:lanes`（v0.10.1）：总裁厅前、厅内、厅后读取 `debugState()` 的实体与路线，比较实际世界坐标与按车道重建的期望坐标；横向/纵向/高度误差必须为 0，防止 S 弯后整排漂移。
- `test:ui`：`/ui.html?screen=title` 标题→大厅→选角→返回大厅→设置→再进选角→跑局→暂停/倒计时/恢复→结算→返回；校验 `canvas:false`、0 个 3D 资源请求、0 控制台错误、430/390/360 三档适配、封面键往返标题页、当前版本 `v0.14.0 · PERSONA HUD`。
- v0.11.0 专项入口：`tools/tete-review/feedback-v3/check-startle.mjs`、`test-secondary-integrated.mjs`、`test-secondary-timing.mjs`；氮氮为 `tools/test-nannan-lookback.mjs`、`nannan-lookback-audit.mjs`、`nannan-lookback-report.mjs`。当前事实和证据索引集中在 [v0.11.0 记录](../design/tete-feedback-20261030.md)。
- 2026-10-30 角色任务已在当前共享工程完成三选角八阶段开场、窗外实际可见、特特冷启动/重开/快速换角/回大厅再开始，以及单跳/二段跳/空中下滑复跑，页面错误为 0；默认 fast80 与回大厅后持续投掷通过。当前 v0.12.1 构建退出 0。见 [角色记录](../design/tete-feedback-20261030.md) 与 `output/tete-feedback-20261030/checks/`；字体通用回归由并行 UI 任务维护，以下旧版本结果仍只作历史证据。
- `test:menu` 的选角等待：进选角仍可等 `.seeking` → `.frozen`；**切人不要等 `.seeking`**，软件 WebGL 帧可能瞬间跨过 `revealStart`。v0.7.1 改为先记录 `character`、点击后等它变化，再等 `.frozen`。
- `test:menu` 的标题断言：字体栈含 `KN Bobohei`、`document.fonts.check('16px "KN Bobohei"', '氮氮快跑')` 为真、Smiley 回退仍能显式加载、无 `.start-halo`、无 `.start-alt`；**v0.13.0 改为** `lobby.actorsVisible === true`（标题、home 往返、再进大厅三处）、`.start-blur` 的 `backdrop-filter` `blur() ≥ 68px`（当前 76px）、`::before/::after` 为 `radial-gradient`；按 `a` 后仍停在 `title`；`debugSettleTitle()` 后 `titleIdle`、`backdrop-filter: none` 与静态 `blur(48px)` 成立，点击后清除。`test:menu` 未断言涂鸦比例、四字退场或 `.stat-ring` 几何，这些仍靠截图复核（见 §10.4）。
- `test:menu` 的脱离混合断言（v0.8.0）：点击切人前 `debugPause()`，`debugStep(0.18)` 后断言旧角色 `release.releasing=true`、`0.1 < progress < 0.6`、`roll ≠ 0`；再 `debugStep(0.6)` 断言 `releasing=false` 且 `roll=0`，然后 `debugResume()` 等落地。

### 10.2.0 v0.14.0 HUD 回调、出口屋面、Cherry Bomb One 与分层标题（当前，2026-10-30）

全量无头回归退出码 0；原始输出 `tools/menu-v014b.log`、`tools/gameplay-v014b.log`、`tools/coins-v014.log`、`tools/lanes-v014.log`、`tools/lobby-v014.log`、`tools/pause-v014.log`、`tools/hudfit-v014.log`、`tools/ui-v014.log`。

- `typecheck`、`build`：`main` JS 1,127.13 kB（gzip 301.78 kB），`menu` JS 67.23 kB（gzip 18.33 kB），`menu` CSS 124.88 kB（gzip 24.80 kB），`ui` JS 5.46 kB（gzip 2.13 kB），`ui` CSS 8.47 kB（gzip 2.35 kB）；Vite 仍有 >500 kB 警告。
- `test:menu`（退出码 0）：标题 `lobby.actorsVisible === true`、`.start-blur` `blur(76px)`、`::before/::after` 径向层；按 `a` 仍停在标题；`debugSettleTitle()` 后 `titleIdle`、`backdrop-filter:none`、`#scene blur(48px)`；`#menu-home` 往返后角色仍为 `true` 且工具列在标题页隐藏。选角三人、`select-release-mid {"releasing":true,"progress":0.321,"roll":0.0468,"shift":0.0153}`、`statDom` 为 `JUMP 跳跃 82` / `ROLL 翻滚 68`；开场、跑局、结算、返回大厅、单槽队列 `queued:1`、`standard/reduced` 持久化通过；0 pageerror，6 条既有 `PropertyBinding` 根轨道 warning（不能写成“控制台无任何消息”）。
- `test:ui`：`UI_TEST_OK`，`v0.14.0 · PERSONA HUD`；430/390/360 三档 `fits:true`，430 封面键 `372,758→418,804`（46×46）；`canvas:false`、0 个 3D 资源请求、0 控制台错误。
- `test:hudfit`：430/390/360/320 四档 `fits:true`；数字字体栈含 Titan One，字号 61.06/55.38/53/53、41.71/37.83/37/37、42.57/38.61/37/37；金币板 138/138/126/126px，金币左越界 66/55/47/47px（右缘距墨块 30px），分数右越界 133/115/107/107px，距离 81/67/65/65px；左栈 156/142/131/131px、右列 139/139/127/127px；`iconInTag / iconBesideCopy / tagOnPlate / sideOrder / pauseTap` 全 true，图标计算 20×20 `contain`，文案“哈弗币”；暂停键 51/51/46/46px（含旋转包围盒）。
- `test:pause`：`PAUSE_TEST_OK {"heldDistance":30.6,"resumedDistance":34.9,"afterRestart":4.3,"errors":0}`（`tools/pause-v014.log`）。
- `test:gameplay`：`best 83`（`tools/gameplay-v014b.log`，退出码 0）；`test:coins`：种子 17 / 7331 / 90210，各 3000.2 / 3000.2 / 3000.3m，`coinsSeen` 575 / 643 / 543，`coinsPer100m` 19.17 / 21.43 / 18.1，`holes / leadIns / violations` 全 0；`test:lanes`：总裁厅 `length 143.6` 固定，`start` 随流式推进观测为 1368 / 1425（两次重跑），44–49 个实体（34–39 金币 / 10 障碍），横向/纵向/高度误差 0；`test:lobby` 通过（三人 `native-lobby-roster`、开场 launch、HUD display 正常）。
- 屋面：`canopy-collar` 在每个走廊模块两端生成过梁/顶盖/立柱/接缝，`tools/shots/roof-probe/*.png` 截图确认连续；未做 `Video Project 6` 同角度实拍对照，观感未验收。
- 标题/字体/选角证据：`tools/shots/v014-graffiti-430.png`、`v014-runner-430.png`、`v014-leaving-a/b/c-430.png`、`v014-exit-{90,180,280,380}.png`、`v014-handoff-{140,250,370}.png`、`v014-select-430.png`、`v014-select-late-430.png`、`v014-select-desktop.png`、`v014-run-hud-430.png`、`v014-title-320-final.png`、`title-attract.png`、`title-attract-idle.png`、`title-return.png`、`menu-start.png`、`menu-select.png`。
- 未验收：76px blur + 1 个 SVG 撕边滤镜 + 12 根爆炸射线 + 两帧剪影在物理 iPhone / 低端 GPU 的帧成本与发热、DPR 3 下 Cherry Bomb One 0.085em 描边与 Titan One 数字的清晰度、剪影在 70×46px 的识别度、`Video Project 6` 同角度屋面观感、桌面/横屏排版、商业品质与字体以外资产授权；自动测试通过 ≠ 视觉/商业验收。

### 10.2 v0.12.0 字体回归（历史，2026-10-30）

- `typecheck`、`build` 退出码 0；`main` JS 1,126.05 kB（gzip 301.47 kB），`menu` JS 49.51 kB（gzip 14.31 kB），`menu` CSS 101.91 kB（gzip 20.72 kB），`ui` JS 5.45 kB（gzip 2.13 kB），`ui` CSS 8.47 kB（gzip 2.35 kB）；Vite 仍有 >500 kB 警告。
- `test:hudfit`：430/390/360/320 四档独立加载后全部 `fits:true`，`valuesInsideViewport / tagClear / tabsTiny / typeLarge / rowClear / onTab / sideOrder / pauseTap / iconInTag / iconBesideCopy / tagOnPlate` 全 true；注入 `99999 / 9999m / 9999` 时仍不出视口、不压标签。
- `test:menu`：标题字体栈为 `"KN Bobohei", "ZCOOL KuaiLe", "Bagel Fat One", "Smiley Sans", ...`，`document.fonts.check('16px "KN Bobohei"', '氮氮快跑')` 为真，Smiley 兜底仍可显式加载；标题 `strokeWidth 9.245px`、墨色 `rgb(21, 18, 28)`，单层套色板保留。选角、开场、跑局、结算、设置持久化、单槽队列均通过；0 pageerror。日志仍有 6 条既有 `PropertyBinding: No target node found` warning（Tete/Nannan 根轨道），不是本轮字体引入，不能写成“控制台无任何消息”。
- `test:ui`：`v0.12.0 · PERSONA HUD`，`UI_TEST_OK`，`canvas:false`、0 个 3D 资源请求、0 控制台错误，430/390/360 三档 `fits:true`。
- 其余玩法回归（`test:pause`、`test:gameplay`、`test:lobby`、`test:lanes`、`test:coins`）在 v0.12.0 字体改动后复跑通过；字体只影响 DOM/CSS 与 Canvas 文字，不进入碰撞、生成、镜头或角色动作。证据截图：`tools/shots/menu-start.png`、`menu-select.png`、`menu-run.png`、`mobile-320-*.png`、`mobile-390-*.png`。
- 中文字形覆盖复核：`KNBobohei-Subset.woff2` 含 331 个 CJK 字形；`src` 与 `public` 当前界面文案的 326 个 CJK 全部命中，缺失 0（OFL 许可文本中的版权汉字不参与渲染）。`test:menu` 的 `document.fonts.check` 只覆盖「氮氮快跑」，不等于全量文案缺字检查。
- 未验收：物理 iPhone DPR 3 描边清晰度、Safari 可变字重插值、低端 GPU 描边成本、用户视觉签收；自动测试通过 ≠ 视觉/商业验收。

### 10.2.1 v0.13.0 字标同体涂鸦、角色毛玻璃、HUD 缩体与伪 3D 圆环（历史，2026-10-30）

全量无头回归全部退出码 0，原始输出 `tools/regression-v0130-*.log`。

- `typecheck`、`build`：`main` JS 1,126.46 kB（gzip 301.53 kB），`menu` JS 58.00 kB（gzip 16.39 kB），`menu` CSS 114.46 kB（gzip 22.89 kB），`ui` JS 5.46 kB（gzip 2.13 kB），`ui` CSS 8.47 kB（gzip 2.35 kB）；Vite 仍有 >500 kB 警告。
- `test:menu`：标题 `lobby.actorsVisible === true`、`.start-blur` `blur(76px)`（断言 ≥68px）、`::before/::after` 径向层；按 `a` 仍停在标题；`debugSettleTitle()` 后 `titleIdle`、`backdrop-filter:none`、`#scene blur`；`#menu-home` 往返后角色仍为 `true` 且工具列在标题页隐藏。选角三人、`select-release-mid {"releasing":true,"progress":0.321,"roll":0.0468,"shift":0.0153}`、`statDom` 为 `JUMP 跳跃 82` / `ROLL 翻滚 68`；开场、跑局、结算、返回大厅、单槽队列 `queued:1`、`standard/reduced` 持久化通过；0 pageerror，6 条既有 `PropertyBinding` 根轨道 warning（不能写成“控制台无任何消息”）。
- `test:ui`：`UI_TEST_OK`，`v0.13.0 · PERSONA HUD`；430/390/360 三档 `fits:true`，430 封面键 `372,758→418,804`（46×46）；`canvas:false`、0 个 3D 资源请求、0 控制台错误。
- `test:hudfit`：430/390/360/320 四档 `fits:true`；数字字体栈含 Titan One，字号 55.04/49.92/48/48、37.84/34.32/34/34、38.7/35.1/34/34；金币板 128/128/118/118px，金币左越界 59/49/46/46px（右缘距墨块 28px），分数右越界 119/102/96/96px，距离 72/60/59/59px；`iconInTag / iconBesideCopy / tagOnPlate / sideOrder / pauseTap` 全 true，图标计算 18×18 `contain`，文案“哈弗币”；暂停键 46/46/44/44px。
- `test:pause`：`PAUSE_TEST_OK {"heldDistance":31.8,"resumedDistance":36.1,"afterRestart":4.3,"errors":0}`。
- `test:gameplay`：`best 84`；`test:coins`：种子 17 / 7331 / 90210，各约 3000.3/3000.6/3000.1m，`coinsPer100m` 22.36 / 23 / 19.93，`holes / leadIns / violations` 全 0；`test:lanes`：总裁厅 `start 1225.5 / length 143.6`，32 个实体（23 金币 / 9 障碍），横向/纵向/高度误差 0；`test:lobby` 通过。
- 证据：`tools/regression-v0130-*.log`；标题/涂鸦/圆环截图 `tools/shots/v013-430-title.png`、`v013-430-leaving.png`、`v013-desktop-title.png`、`v013-desktop-leaving.png`、`v013-select-430/390/320/desktop.png`、`v013-select-*-exit.png`、`v013-game-select-430.png`、`v013-game-select-exit-430.png`；菜单回归截图 `title-attract.png`、`title-attract-idle.png`、`title-return.png`、`menu-select.png`。
- 未验收：76px blur + SVG 撕边滤镜 + 霜粒在物理 iPhone / 低端 GPU 的成本与发热、DPR 3 下圆环帽签/数值章与 Titan One 的描边清晰度、四字退场与切人退场的真实手感、桌面/横屏涂鸦比例、用户视觉签收；自动测试通过 ≠ 视觉/商业验收。

### 10.2.2 v0.12.1 封面隐藏人物与大厅返回入口（历史，2026-10-30）

- 全量无头回归退出码 0，原始输出 `tools/regression-v0121-*.log`。
- `test:menu`：标题页 `lobby.actorsVisible === false`（三名角色整组隐藏）；`.start-blur` 为 `blur(56px)` 磨砂层 + `::before` 乳白/蓝光 + `3px` 颗粒 `::after`；`debugSettleTitle()` 后 `backdrop-filter:none`、静态 `blur(36px)`。`#menu-home` 往返通过；0 pageerror，6 条既有 `PropertyBinding` warning。
- `test:ui`：`UI_TEST_OK`，`v0.12.1 · PERSONA HUD`；430 封面键 `372,758→418,804`（46×46），390/360 均 `fits:true`。
- `test:hudfit`：四档 `fits:true`；`test:pause`：`PAUSE_TEST_OK {"heldDistance":44.3,"resumedDistance":48.6,"afterRestart":4.3,"errors":0}`；`test:gameplay`：`best 82`；`test:coins`：561 / 579 / 541 枚；`test:lanes`：28 实体；`test:lobby` 通过。
- 证据：`tools/regression-v0121-*.log`、`tools/shots/title-attract.png`、`title-attract-idle.png`、`title-return.png`。
- 未验收：56px blur 与磨砂颗粒在真机的成本/观感、封面键拇指可达性、DPR 3 模糊清晰度、用户视觉签收。

### 10.3 v0.10.2 历史回归（不含 v0.12.0 字体）

全量回归退出码 0，原始输出 `tools/regression-v0102-*.log`（typecheck/build 结果另见本页）。

- `npm run typecheck`：通过。
- `npm run build`：通过；双入口；`main` JS 945.70 kB（gzip 254.51 kB）、`menu` JS 49.51 kB（gzip 14.31 kB）、`menu` CSS 102.69 kB（gzip 20.88 kB）、`ui` JS 5.45 kB（gzip 2.12 kB）、`ui` CSS 8.48 kB（gzip 2.38 kB）；Vite 仍警告主包 >500 kB。
- `npm run test:menu`：通过；标题 → 大厅 → 设置 → 选角氮氮→鲁鲁→特特（箭头 + 滑动，按真实站位）→ 脱离混合 `progress 0.321 @0.18s`、`releasing=false @0.78s` → 返回大厅 → 设置 → 开场 → 跑局 → 结算（opacity 1 / cardOpacity 1）→ 返回大厅 → 连点单槽队列 → `standard/reduced` 持久化；无 pageerror。开场等待上限放宽到 120s（SwiftShader 本轮约 1/3 实时速度）。
- `npm run test:pause`：通过；`PAUSE_TEST_OK {"heldDistance":37,"resumedDistance":41.3,"afterRestart":0,"errors":0}`；暂停冻结、手势忽略、3 拍倒计时仍冻结且 `.beat` 每拍重触发、恢复继续、`blur` 自动暂停、`P` 切换、重开与返回大厅清理；0 浏览器错误。重开读数 0 是慢帧首帧未推进，断言为 `<40`。
- `npm run test:hudfit`：通过；430/390/360/320 四档独立加载，注入 `99999 / 9999m / 9999` 后全部 `fits:true`。430 金币板 144×71，哈弗币章 24×22、文案 37×17、标签 78×27、墨块 79×60；金币左越界 75px、数字右缘距纸板右缘 33px；390/360/320 左越界 64/58/58px；`iconInTag/iconBesideCopy/tagOnPlate` 四档全 true；320 暂停键 49×49、`stackToSide 20px`，字号触底 56/38/40px。
- `npm run test:coins`：通过；种子 17 / 7331 / 90210 各 3000.6m；`coinsPer100m` 18.63 / 22.90 / 21.03；`violationCount=0`、`holeCount=0`、`leadInCount=0`；普通组最长 8 枚；`COIN_TEST_OK`。
- `npm run test:lanes`：通过；总裁厅 `start 1482 / length 143.6`，40 个实体（30 金币 / 10 障碍）；`maxLateralError 0`、`maxAlongError 0`、`maxHeightError 0`。
- `npm run test:ui`：通过；`?screen=title` 起始；版本 `v0.10.2 · PERSONA HUD`；暂停键 / P / Escape / `visibilitychange` 冻结模拟距离，恢复走 3 秒倒计时；`canvas:false`、无 `three`/`.glb`/`.gltf` 请求、0 控制台错误、三档 `fits:true`；`UI_TEST_OK`。
- `npm run test:gameplay`：通过；玩法断言与 v0.6.0 相同（`best 85`），本轮未改规则、碰撞或手感。
- `npm run test:lobby`：通过；三人菜单 GLB、喷漆罐飞行/残影、大厅→跑局衔接与 HUD。
- 证据截图：`tools/shots/coin-hud-430.png`、`coin-hud-430-zoom.png`、`coin-hud-320.png`、`coin-hud-320-zoom.png`；暂停截图沿用 `tools/shots/v0100-pause/`（v0.10.2 未改暂停外观）。
- 物理 iPhone：未执行，未验收；暂停键拇指可达性、海报/倒计时 DPR 3 可读性、后台自动暂停时机、blur/半调帧率与发热、总裁厅 prefab 米色近景墙与大厅入口灰白天花均未解决或未验收。哈弗币源图为外部参考资产，公开部署前需确认授权。

### 10.4 已知测试盲区

- 无头 SwiftShader 的动画时序、半调网点、76px blur、SVG `feTurbulence/feDisplacementMap` 撕边与套印偏移观感不能代表真机；
- 字体测试只验证字体加载、字体栈与 DOM 几何；没有逐个字形截图比对，也没有覆盖物理 iPhone DPR 3 的 `-webkit-text-stroke` 发虚/变粗、系统回退字体命中与可变字重插值；`test:hudfit` 只断言数字字体栈含 Titan One，不验证 Titan One / Cherry Bomb One 是否真的完成加载；
- 涂鸦没有几何断言：`test:menu` 不检查 `.title-graffiti` 宽度是否等于字标 128%/112%，也不检查爆炸/喷溅/跑者的层数、滤镜或退场时序；比例、剪影与退场靠 `v014-*.png` 截图人工复核；
- 选角圆环没有 DOM 断言：`test:menu` 只读取 `.stat-column` 文本，不检查 `--value` 锥形弧角度、22px 武器座、帽签位置或切人退场时序；`test:ui` 只覆盖 430/390/360 的按钮矩形，未覆盖 320 与横屏圆环；
- `test:coins` 只验证平面几何与间距，不验证金币在屏幕上的可读性、Jump 弧高度与角色实际起跳时机的匹配，也不覆盖 Low/High 组合的视觉拥挤度；
- 没有帧率/内存/发热基准，screenprint 全屏后处理、标题 SVG 滤镜与选角 Canvas 旋转开销未在设备上测量；
- 没有视觉回归 diff；
- 没有可访问性自动扫描（axe 等）；
- 没有真机安全区测试。

---

## 11. 性能与构建

- 建筑 GLB 合计约 12 MB；角色侧首屏加载原生派生数据（JSON 约 8.74 MB、共享 `animation-data.bin` 18.04 MB、贴图）与菜单 GLB 约 2.33 MB；`preloadCharacterAssets()` 全量加载，网络与内存风险大，尚未真机测量。
- 渲染像素比上限 2（高清）/ 1.35（流畅）；iPhone 15 Pro Max DPR 3，因此高清档按 2 渲染。
- `screenprint.ts` 新增一次全屏离屏渲染 + 全屏 shader 采样（半调/墨线/纸纹），是全屏像素成本，未做设备预算与降级档；当前“画面质量”只改 DPR，不关闭后处理。
- 标题页正常态有 76px `backdrop-filter: blur()`（v0.13.0）加奶白 `::before` 与 3px 霜粒 `::after`；attract 10s 后取消 rAF、冻结 WebGL 帧，换 `#scene` 静态 `blur(48px)`；选角 6 层 Canvas 广告牌的每帧轻微旋转仍持续消耗 GPU；**76px 模糊与毛玻璃层在真机的发热/耗电，以及 10s 海报的省电幅度未测**。
- 标题涂鸦是内联 SVG，含 1 个 `feTurbulence + feDisplacementMap` 撕边滤镜、3 个 pattern 网点/排线、12 根爆炸射线、14 圆点喷漆与一个两帧跑者；它只覆盖字标 128% 的区域，不是全屏，但仍会在首次绘制/退场动画时触发重整张 SVG 的滤镜栅格化，低端 GPU 成本未测。大厅版 112% 且隐藏一块胶带，滤镜数量相同。
- 主 JS bundle 1,127.13 kB（gzip 301.78 kB，Three.js 占主要部分），Vite 提示超 500 kB；`menu` JS 67.23 kB（gzip 18.33 kB），`menu` CSS 124.88 kB（gzip 24.80 kB，v0.10.0 暂停海报/倒计时、v0.9.3 CTA/结算、v0.13.0 圆环/涂鸦与 v0.14.0 分层动效累积）；`ui` JS 5.46 kB（gzip 2.13）、`ui` CSS 8.47 kB（gzip 2.35）。UI 字体五份合计 152,504 B（约 152 kB：Cherry Bomb 22,752 + Bagel 24,376 + Sour Gummy 31,892 + KN Bobohei 62,752 + Titan One 10,732），OFL 文本不计入构建。
- 字体描边成本：标题与 HUD 仍用 `-webkit-text-stroke` + `paint-order`，不是后处理；大量描边/套色在低端 GPU 上的光栅化成本未测。字体已本地化，无外部 CDN 请求。
- 程序化街区（v0.10.1）：9 个走廊模块合计 34 draw calls、约 34k 三角形；关闭城市为 25 calls。每个模块的花坛/临街楼/塔楼/远景/铺地先写顶点色再合并为单个 `corridor-skyline-surface`，因此每模块 1 call；不使用贴图，不启用阴影。
- 纯 UI 入口不加载 Three.js 主包、角色或建筑 GLB：`ui` JS 5.46 kB + 共享 `menu` JS 58.00 kB；适合快速评审 UI 与移植。
- 若优化：先评估真机 screenprint/blur/背板成本，再考虑角色按需加载、调试/路线查看器拆分与 Three.js tree-shaking；不要破坏首屏进度与建筑流式加载。
- 未启用实时阴影；继续加效果前先做真机性能预算。

---

## 12. 交接红线

1. **不改玩法/地图循环/曲面规则。** 原始值以 `unity-rules.json` 为准。
2. **不覆盖 Unity 源工程、Main 场景、源资产、源 FBX、TongueLookback。**
3. **不把当前 Web 资产说成与当前源工程一致。** 源 `Main.unity` 自 2026-10-25 20:00 起发生外部漂移，并在 2026-10-26 00:22 继续变化（`a6ed4b97…` → `bd2d55dc…`）；v0.5 高保真接管使用 `1D045689…` 检查点，但源工程仍可能被保存。下一次资产同步前必须由用户冻结源工程、重新审计并确认目标基线。
4. **不在未审查情况下把候选模型/动作安装进 Main，也不直接把源工程 `.anim` 曲线套到 Web GLB。** 必须先统一 rest pose/骨骼朝向并做浏览器验证。
5. **Tete 源 prefab 本名 `TeteTemporary`，绿色方案仍属临时**，不是正式设定；不得把 `TeteTemporarySuitMask.png` 当作最终外观。
6. **不把 Delta Force 参考资产带入商业发布包；发布前替换并完成授权审查。**
7. **不整份分发 Unity 日志**（可能含许可证/认证信息），只提供过滤后的错误/标记。
8. **不把自动测试通过说成视觉/商业品质验收。**
9. 每次改动更新版本与三份文档（CHANGELOG / CODEX_HANDOFF / UI_SPEC）。
10. 表情改动暂停，等用户提供素材与方向。
11. 不创建与源工程命名冲突的资源覆盖流程；新增资产放 Web 工程并记录来源。
12. 不删除运行时资产、自动测试与导出管线，除非用户明确要求。2026-10-29 已按用户要求清理研究脚本与可再生的 GLB/贴图中间产物（`backup-glb`、`patched-glb`、`optimized` 等）；需要追溯时从 Git 历史或 Unity 源工程重建，不要恢复整批研究脚本。
13. **纯 UI 入口 `/ui.html` 不是玩法分支**：不要在其中加入路线/生成/碰撞规则，也不要用它的模拟数值反向修改 `unity-rules.json`。
14. 共享菜单/HUD 的弹簧反馈必须保留 `reduce-motion` 与系统偏好短路，不得为动画改布局或玩法输入。
15. **声音开关不是音频系统**：只持久化 `sound` 状态；接入音频前不得把“关闭声音”描述为已实现静音。
16. **不要恢复已删除的效果**：菜单擦除、选角边缘闪光、定格 2D 海报化、标题页齿轮/声音键、标题页相间条纹/`.start-halo`、标题页「或按任意键」；如需恢复，先向用户确认并重新验收。
17. **标题页只响应点击/轻触**：不要重新加全局 any-key 监听；也不要为了“中文字更宽”用 CSS 横向拉伸中文字。
18. **选角输入锁不可绕过**：飞行中连点只能写入 `queuedShift`，不得在贝塞尔途中改目标；队列上限 1 是用户体验决定，不是 bug。
19. **全站字体是 OFL 1.1，不是可随意改写的自有字体**：Cherry Bomb One / Bagel Fat One / Titan One / Sour Gummy / KN Bobohei 均随包附 OFL 全文（`public/assets/fonts/OFL-*.txt`），分发时可保留版权与许可；不得删除许可文件或把字体单独售卖。Titan One 仅用于数字，不得替换回标题/中文。中文子集缺字时重跑 pyftsubset（`tools/font-subset-text.txt`），不要用 CSS 拉伸/合成字重代替缺字。商业汉仪字体已删除，不要重新引入。
20. **不要拆掉 v0.10.0 起的双列 HUD，也不要退回 v0.13.0 的缩体尺寸**：左栈顺序固定为 分数 → 距离，右列为 暂停键 → 金币。左栈背板固定 75px 宽（分数板高 83px、距离板高 60px、金币板高 68px，不得加宽）；数字左对齐，字号下限 53 / 37 / 37px，分数/距离向右越界；右列金币板固定 138px（≤360 档 126px），数字右对齐、`right:30px`（≤360 26px）、向左越界 45–120px 且右缘不得越过墨块；哈弗币章 20×20 `contain` 必须在标签内、位于 `COINS` 文案左侧（标记里的 18 属性不代表计算尺寸）。数字必须用 Titan One（`--font-num`），可见文案必须是“哈弗币”，不得把图标拉伸或恢复旧金色圆章。`check-hud-fit` 会拦“板变宽”“字缩回”“浮离标签”“暂停压金币”“金币搬回左栈”“圆章出墨块/压数字”“越界出视口”。三层印刷与套色挤出是识别度的一部分，不要换成通用玻璃卡片、完整边框或柔光阴影；不要恢复已删除的 HUD 泼溅/斜杠/角括号。
21. **选角脱离混合不要退回硬切**：`releaseSelectedPose()` 是用户明确要求的“被选中 ↔ 脱离选中”顺滑过渡；只有减弱动态或模式切换才允许 `resetSelectedAttitude()`。
22. **短屏选角不要再塞回被隐藏的元素**：`max-height: 620px` 下隐藏 `.select-dots`、属性图标/名称并抬高属性栏，是为了 320 × 568 不碰撞；新增信息块前先重建该断点并截图复核。
23. **拉丁名的半调底印必须在文字下层**：`::before` 用 `z-index:-1`，否则会盖住白字（v0.9.0 已修复一次，禁止回退）。
24. **主标题只允许一个偏移叠层**：`.wordmark-cn > span` 的 `text-shadow` 只保留墨色 rim + 单层套色板两段（大厅同规则），其余立体感由 9–13px 粗描边、纸面 `::before`、半调 `::after` 承担；不要恢复 v0.9.0 之前的多色副本堆叠或再加描边幽灵。`v091-letter.png` 是字形净度基准。
25. **暂停必须冻结整个世界**：`advance()` 在 `runPause !== 'running'` 时直接返回（`countdown` 只递减倒计时），并调用 `input.setEnabled(false)` 清空队列；只停角色、只加遮罩或只暂停渲染都不算。恢复必须经过 3 拍倒计时；重开/返回/结算/`dispose` 必须 `hidePause()` 并清状态。`test:pause` 是这条红线的回归锁。
26. **纯 UI 暂停只是样张**：`src/ui-preview/main.ts` 的模拟距离与状态机不能反向影响正式玩法，也不能据此宣称真实碰撞/追逐可暂停。
27. **静态落位必须用实体自身路线切线**：金币/障碍的世界位置由 `placeOnRoute` 按实体距离取 `route.heading(distance)`；不要改回模块起点或镜头距离的切线。`test:lanes` 是总裁厅 S 弯后车道对齐的回归锁。
28. **走廊外景不要退回授权碎片**：`NativeHallMatched` 自带近景走廊，不要再给它叠加 `OriginalNodeTowers` / `OriginalOpeningSurroundings`；完整街区由 `skyline.ts` 每模块单个合并 mesh 提供。也不要恢复 `NativeWidenEntry` / `NativeNarrowExit` 收窄适配器（会在 4.3–9.07m 间变形并与大厅口错位）。
29. **封面必须保留人物、加强毛玻璃且可逆**：标题页必须 `lobby.setActorsVisible(true)`（三人、手持罐、投掷物都在场），由 `.start-blur` 的 76px `backdrop-filter` + 奶白 `::before` + 3px 霜粒 `::after` 隔开；不得退回 v0.12.1 的空场封面，也不得把人物重新加进毛玻璃层之外的清晰前景。进入大厅/选角必须保持 `true`。大厅 `.utility-rail` 必须保留最上方的 `#menu-home`（封面 → 声音 → 设置）与 `Menu.onTitle`，这是唯一返回封面的入口，不要删除或与设置键交换顺序。idle 态必须关闭逐帧 `backdrop-filter` 并落到 `#scene` 静态 `blur(48px)`。
30. **标题涂鸦必须与字标同体，且每层独立进退场**：`.title-graffiti` 只能绝对定位于 `.title-mark` 内，宽度 128%（大厅 112%）、`aspect-ratio: 640/340`；不得改回 `vw`/`vh` 尺寸、不得恢复 `.splat-field` 或任何视口铺满层；桌面宽屏不能糊住整片画面。九层印刷（撕边墨块、纸底、珊瑚错版、轨道环、双喷溅、半调、缎带、火花、胶带/印章/套准）加上 v0.14.0 的 4 枚卡通爆炸（a/b/d 共 12 根射线）、喷漆雾与右上角纯色跑者剪影是当前视觉本体，不要压平成单层贴图，也不要把剪影接进玩法。四字必须按 `--i` 从左到右弹入；点击后每层各有退场关键帧，与四字 `start-letter-out`（45ms/字）同时开始，整体只由 `tg-field-fade` 0.16s 延迟 0.34s 收尾；退场 560ms 内必须保留 `#ui.title-exiting`（z-index 20），否则会被 `.menu-root` 盖住。
31. **选角数值必须是伪 3D 圆环，不能退回竖卡**：左右 `.stat-column` 为 104px（≤370 宽 96、≤760 高 92、≤620 高 76、≤560 高横屏 64）；`.stat-ring` 保留 4px 墨边、奶白盘、墨色硬挤出 + 角色色第二层板；`--value` 锥形弧必须保持 `conic-gradient(from 212deg)`，由 `renderStats()` 写入；`.stat-mount` 22px 内凹盘是未来旋转 3D 武器位，不要填死；数值章必须保留 Titan One 与“示意”标注。切人必须有 `.select-screen.leaving` 退场（圆座 0.4s，离开计时 470ms），不得恢复瞬切。
32. **标题与 HUD 的字体分工固定**：数字（HUD、结算、计数、圆环数值）用 Titan One；拉丁显示/标题用 Cherry Bomb One（后备 Bagel Fat One）；正文/标签用 Sour Gummy；中文用 KN Bobohei。不得为了让数字更“泡泡”把 Titan One 换掉，也不得给中文字加 CSS 横向拉伸。`main.ts` 的首屏字体 gate 必须同时加载五套字体（含 Cherry Bomb One 与 Titan One），缺一套会先绘制系统回退字。

---

## 13. 建议的下一步

按商业品质优先级：

1. **标题页 / 涂鸦 / 选角圆环 / HUD 真机验收（最高优先级）**：76px `backdrop-filter` 与 3px 霜粒、10s 静态海报的实际省电/降温、attract 漂移的可感知度；准备低端机 blur 降级档；核对 9:16 各档标题居中与安全区，确认 Cherry Bomb One + KN 中文 + Titan One 数字在 DPR 3 下的描边净度、回退字体命中、单层套色板是否够立体；确认 9 层 SVG 涂鸦 + 4 枚爆炸（12 根射线）+ 喷漆雾 + 右上角跑者剪影在 430/390/320、桌面与横屏都不糊屏，逐层进退场与点击退场手感；检查回调后双列 HUD 是否“凸出得刚好”、右侧 138/126px 金币板与 20×20 哈弗币章是否可读、Titan One 数字在 53–62px 的字面重心；检查 104px 圆环的伪 3D 厚度、22px 武器座预留、帽签/数值章与“示意”在 DPR 3 的清晰度、切人 0.4s 退场手感；暂停海报纸感/印章/倒计时节奏与 iOS 切后台恢复是否符合预期。
2. **选角背板调色与真机视觉**：双色半调射线的摩尔纹、面部反差、42s/84s 旋转节奏；三角色互补色是否都成立，只调 `paletteFor` 夹取，不动镜头与玩法。REA/INKWAVE 源码不可用，圆环只按描述重建，需用户确认是否接近参考，不可宣称逐像素照搬。
3. **地图观感与窗口镜头**：对照原工程重做自然远景 / 海面、节点双楼、开局外楼隔离、端部封口 / 箱堆；重调雾、天空、海面、光比与建筑材质；重做窗口 / 玻璃栈道镜头的亮度、内容与切镜。
4. **源工程冻结与 approved 动作**：先由用户冻结基线；若确认接 `Assets/ApprovedActions`，做 rest pose/骨骼重定向并用浏览器探针验证落地与比例，再接入菜单/跑局。
5. **角色完整度**：`TeteTemporary` 正式设定、鲁鲁/特特体态与表情差异、逐段动作对照。
6. **授权贴图与障碍**：走廊/大厅材质重制，清理第三方参考资产；障碍替换程序化占位。
7. **真机性能与安全区**：iPhone 15 Pro Max 实测 screenprint + 原生角色数据 + blur + 背板旋转，记录帧率、发热、首屏、纹理内存与触控；必要时增加后处理/模糊降级档。
8. **音频/触觉**：读取 `UiSettings.sound`，补按钮/起跑/金币/碰撞音效与背景循环；接入后让暂停真正挂起/恢复 AudioContext（v0.10.0 只冻结模拟与输入）。再决定触觉反馈。
9. **可访问性**：标题开始层的读屏语义、aria-live 分数/结算、减少动态的完整覆盖；设置已具备焦点陷阱与 dialog 语义。
10. **UI 样张与移植**：以 `/ui.html` 评审界面与动效；修改共享 `Hud` / `MenuUi` / `style.css` / `menu.css` 后同时回归 `/` 与 `/ui.html`。

所有改动按 [MIGRATION_CHANGELOG.md](./MIGRATION_CHANGELOG.md) 的版本流程执行。
