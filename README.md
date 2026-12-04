# 氮氮快跑 DANDAN RUN · Web

Unity 竖屏跑酷《氮氮快跑》的 Three.js Web 迁移与高保真实验工程。

**Web v0.15.4** · [在线游玩 / Play in your browser](https://dandan-run.pages.dev/)

## English quick start

Dandan Run is a portrait-oriented 3D endless runner built with Three.js, TypeScript, and Vite. Choose a runner, switch lanes, jump or roll to avoid obstacles, and collect coins as the run gets faster.

With Node.js 24 installed, run `npm ci` and `npm run dev`, then open [the local game](http://127.0.0.1:5176/). Run `npm run build` for a production build in `dist/`.

The root [`.kiro` directory](.kiro/) contains the [project steering rules](.kiro/steering/dandan-web.md) and [the game UI design skill](.kiro/skills/threejs-game-ui-designer/SKILL.md). The [UI spec](specs/dandan-run-web-ui/spec.md) and its [style contract](specs/dandan-run-web-ui/contracts/style-contract.yaml) document the interface and its validation criteria.

The project's original source code is licensed under [GNU GPL v3.0](LICENSE). Bundled third-party components retain their own licenses, including the [SIL OFL font notices](public/assets/fonts/) and the [three-vrm MIT license](src/vendor/three-vrm.LICENSE).

2026 年 12 月 5 日，特特的哨兵母巢和寻猎蜘蛛换为新低模，选角、详情和跑局道具图同步更新。大厅投掷与选角共用同一份母巢模型，跑局金币图标换为原创图案。

## 当前状态

以下功能介绍以 2026 年 10 月 30 日的 v0.15.0 为基线。近期改动见[迁移台账](docs/migration/MIGRATION_CHANGELOG.md)。

加载 → attract 标题 → 大厅 → 选角 → 开场过场 → 跑局（暂停 / 3 拍倒计时恢复）→ 结算 → 重试 / 大厅，全链路可玩。

- **INK GLASS 界面（v0.15.0）**：加载、标题、大厅、选人、设置按 INKWAVE（MIT）界面语法重做：深色玻璃面板 + 点阵、粗描边字、硬偏移投影、圆润墨团、弹簧动效与键盘焦点环（`src/ui/ink.css`、`src/ui/ink-art.ts`，正文字体 Rubik OFL）。标题毛玻璃统一为 `--title-frost: blur(56px) saturate(1.4) brightness(0.84)`，活页面与 10s 低功耗海报共用。
- **大厅投掷道具与玻璃通道特效（v0.15.0）**：氮氮扔冰霜罐、鲁鲁扔火焰罐（程序化占位），特特扔哨兵母巢（收束，用户 Blender 源转成 115 KB GLB），手持 0.19m、带元素色光晕与彗尾。罐子的落点在镜头外，所以美式伪 3D 漫画厚黑描边爆炸 + 拟声字在通往玻璃通道的过道口演出（手机画面右缘露出拐角），元素光溢进大厅；只晃 3D 镜头，按钮不晃。投掷时钟、落点、飞行与玩法不变。
- **选人道具盘（v0.15.0）**：所有角色不再显示跳跃 / 翻滚数值。两侧圆框里是缓慢自转、略破框、只有 2D 平面墨描边的道具模型，下方是道具名；点按弹出技能详情副窗口，背后变灰暗。特特 = 哨兵母巢 + 寻猎蜘蛛，氮氮 / 鲁鲁暂用占位模型。文案仅展示，不影响跑酷。
- **标题背景（v0.14.0）**：在字标同体丝网印上继续加层——四枚 2D 卡通爆炸（分层外圈、角色色核心、纸白芯与闪烁射线）、17 点喷漆飞雾、四条会“流下来”的湿漆滴、撕边墨块/轨道环/洗漆/双喷溅/缎带涂画，以及右上角一条短跑道上的**青柠色氮氮纯色剪影**（两帧交替摆腿、围巾、尘土与速度线）。所有顶层图层各有独立入场、待机与退场动画；涂鸦宽度仍锁在字标 128%（大厅 112%），只随字号缩放。退场时 HUD 根节点临时抬到 `z-index:20`（`#ui.title-exiting`），保证 560ms 交接期间每层真的可见地退出，而不是被已挂载的大厅遮住。
- 大厅右下工具列有 **封面 / 声音 / 设置** 三键，可往返 attract 标题页。标题页背后**保留三名大厅角色**，以 56px 毛玻璃（`--title-frost`）+ 霜粒隔开；10s 低功耗态冻结 WebGL，把同一条滤镜作为 `#scene` 的静态 `filter`，逐帧 `backdrop-filter` 关闭。标题页仍只响应点击/轻触。
- **跑局 HUD（v0.14.0 回调放大）**：分数板 **83px**、距离板 **60px**、金币板 **68px**、右列金币板 **138px**（≤360 档 126px），左栈 `clamp(132px, 35.5vw, 158px)`，暂停键 50px；分数数字 `clamp(53px, 14.2vw, 62px)`、距离 `37–43px`、金币 `37–44px`，标签 8 / 6.5px。比 v0.13.0 缩体大约 8–13%，仍小于 v0.12.1 的大盘。数字继续用 **Titan One**（仅数字），金币文案统一为“**哈弗币**”，20×20 `object-fit: contain` 银色硬币位图不拉伸。
- **拉丁显示字体（v0.14.0）**：新增 `Cherry Bomb One` 作为 `--font-display` / `--font-bubble` 首选——更胖、更不规则的儿童气泡字；英文标题配 0.085em 黑描边、单段硬墨影和裁进字形的伪高光，中文标题仍是 9–13px 描边 + 两段墨影，选角拉丁名为 4px 深墨边 + 三段硬影。封面 `DANDAN RUN`、大厅报头、选角 `DANDAN` 与设置/结算的拉丁标签统一。`Bagel Fat One` 退为同栈后备，正文 `Sour Gummy`、中文 `KN Bobohei`、数字 `Titan One` 不变。五套字体均为 OFL 1.1，许可文本在 `public/assets/fonts/`。
- **总裁厅出口屋面（v0.14.0）**：每个走廊模块的首尾口部补了混凝土 `canopy-collar`——9.35×0.92×0.62m 过梁、9.5×0.34×1.24m 顶盖、两侧 0.46×5.36×0.62m 立柱和一道内凹阴影缝，把原来自带 canopy 的开放玻璃壳与大厅口结构接上，消除“房顶悬空/无连接”的观感。只加结构，不改路线、碰撞或生成。
- “氮氮快跑”背后的涂鸦是**与字标同体的矢量丝网印**：宽度固定为字标的 128%，只随字号缩放；大厅页使用 112% 紧凑版并整体下移 22% 自身高度，不再被页顶裁切。四个汉字从左到右弹入，点击后退场逐层剥离、四字错峰甩出。
- 选角切人时旧信息先退场，再随镜头落位重新入场（v0.13.0 的数值圆环已在 v0.15.0 换成道具盘）。
- 特特保留原来选定的笑脸与新模型；v0.10.4 的大 O / 小 O 表情已被用户否决并移除。头部略降约 3 cm、沙特熊来源奔跑步频 2.25 倍和独立跳跃/落地继续沿用。
- 受惊改为特特自身骨架的 1.8 秒身体表演：后仰、耸肩张臂、明显跳起并短暂停住，再落地转身逃跑。换道加入反方向的视觉惯性，跑动加入约 80° 半回头；氮氮增加原回头动作频率，并修复脸部缺失顶点色造成的白模及回头被打断时的瞬转。[本轮制作与验证](docs/design/tete-feedback-20261030.md)。
- 三人大厅投掷恢复用户重新指定的 `fast80-web.mp4` 来源；57 帧 / 120 Hz 片段按 1.5 倍播放，约 0.311 秒一轮。此前特特 1.4 秒侧前抛保留为历史，不再是默认动作。
- 开场改为三人远景、快速眼平推近、怔住、快速拉远、固定位置跟头，保留窗外分镜。配角在怔住后的拉远开始时向远离相机的方向离开，仅短暂露出离去末尾；快速镜头使用用户选择的较强动态模糊（上限 48 px）。
- 开场复用现有景深，以实际眼部距离保持主角清楚、配角和背景焦外；静止段只保留景深，窗外及跟随交接恢复原设置。
- 窗外分镜按用户选择前移到现有玻璃栈道 route 8 m，保持正对玻璃、既有高度与 FOV。主角被真实建筑遮挡约 0.1 秒后切镜；三选角均实际拍到人物，空镜约 0.63–0.70 秒，再交接背后跟随。完整证据见制作记录。
- 玩法、路线循环、生成与曲率参数以 `src/config/unity-rules.json` 为冻结基线。
- 跑局暂停会冻结世界、计时、生成器与输入队列；窗口失焦 / 切后台自动暂停。
- HUD 为左栈（分数 / 距离）+ 右列（暂停键 / 哈弗币）的双列镜像构图。
- `/ui.html` 为纯 UI 入口，不加载 Three.js / GLB，复用同一套 HUD 与菜单组件；选人道具盘在这里显示首字替身，不创建 canvas。

`http://127.0.0.1:5176/` 运行本工程实际游戏源码，录屏是实际 Web 渲染证据；“正式入口”不代表视觉效果已获最终验收。本轮已完成的专项证据及整体验证状态见制作记录。**用户视觉确认、物理 iPhone、真机性能 / 发热、视觉商业品质与发布授权仍未验收**。

## 快速开始

```powershell
npm install
npm run dev        # http://127.0.0.1:5176/
```

| URL | 内容 |
| --- | --- |
| `http://127.0.0.1:5176/` | 正式 Three.js 游戏 |
| `http://127.0.0.1:5176/ui.html` | 纯 UI 设计入口 |

## 验证

```powershell
npm run typecheck
npm run test:pause
npm run test:lanes
npm run test:coins
npm run test:hudfit
npm run test:menu
npm run test:gameplay
npm run test:lobby
npm run test:ui
npm run build
```

测试需要先启动 dev server；测试期间不要修改 `src/`，HMR 会中断跑局。自动测试通过不等于视觉或真机验收。

## 目录

| 路径 | 内容 |
| --- | --- |
| `src/game/` | 主循环、路线、跑局、生成器、输入、镜头 |
| `src/render/` | 角色 / 建筑 / 半调丝网印刷 / 选角背板 |
| `src/ui/` | HUD、菜单、加载、结算、暂停海报 |
| `src/ui-preview/` | 纯 UI 入口状态机 |
| `public/assets/` | 运行时建筑、角色、字体资源 |
| `tools/` | Playwright 回归脚本、资产导出管线与当前验收证据（研究脚本已精简） |
| `docs/` | 当前状态、变更台账、架构交接与 UI 规范 |

## 文档

| 需要什么 | 读哪里 |
| --- | --- |
| 当前版本、下一步、红线 | [docs/migration/CURRENT_STATE.md](docs/migration/CURRENT_STATE.md) |
| 逐版修改与历史决策 | [docs/migration/MIGRATION_CHANGELOG.md](docs/migration/MIGRATION_CHANGELOG.md) |
| 架构、命令、调试接口 | [docs/migration/CODEX_HANDOFF.md](docs/migration/CODEX_HANDOFF.md) |
| 界面状态、尺寸与动效 | [docs/ui/UI_SPEC.md](docs/ui/UI_SPEC.md) |

## 资产与发布

- 不覆盖、不回写 Unity 源工程与源资产。
- `public/assets/fidelity/`、`public/assets/architecture/` 保存游戏所需的角色和建筑运行资源。项目原创代码采用 GPL-3.0，第三方内容保留各自的许可。
- `tools/shots/`、`dist/`、日志与 GLB 中间产物不纳入版本库，可在本机重新生成。
- UI 字体均为 SIL Open Font License 1.1，可嵌入、子集化与再分发；`tools/font-eval/` 中的候选字体与源文件仅用于本机研究，已加入 `.gitignore`，不随正式构建发布。
- 历史开发记录可查阅[迁移台账](docs/migration/MIGRATION_CHANGELOG.md)。
