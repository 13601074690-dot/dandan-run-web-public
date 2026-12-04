# 氮氮快跑 Web → Kiro 开发交接

日期：2026-10-30。当前唯一开发方向：Web / Three.js。项目根 `G:\氮氮快跑-Web`，交接时版本 v0.14.0。此前误写在 `G:\氮氮快跑\docs\handoff` 的 Unity 交接已作废，不应用于本项目。

> **Kiro 接手后的更新（v0.15.0）**：本页是交接当时的快照。当前状态以 `docs/migration/CURRENT_STATE.md` 为准，Kiro 的逐步记录在 `docs/handoff/KIRO-PROGRESS-20261030.md`。与本页冲突的部分：选角“伪 3D 数值圆环”已按用户决定换成两侧自转道具盘 + 技能详情；标题毛玻璃改为 56px 共用配方；界面改为 INK GLASS；`npm` 在 Kiro 会话里被拒绝时，直接用 `node node_modules/typescript/bin/tsc -b`、`node node_modules/vite/bin/vite.js build`、`node tools/<脚本>.mjs`。第二轮（2026-10-31）后，本页“角色”一节里的开场分镜（三人远景 → 快推 → 怔住 → 快拉、配角向远离镜头离开）已被三人共用的惊慌表演和新配角退场取代，开场加入了震惊脸投影层；详见 `docs/handoff/KIRO-PROGRESS-20261030.md` §8。氮氮 / 鲁鲁换精细模型前，先读 `archive/character-baseline-v0.15.0-20261031/README.md`。

## 工程与启动

技术栈来自实际 package.json：Three.js 0.186.1、TypeScript ^5.9.3、Vite ^7.1.12；原生DOM/CSS界面，无React依赖。本机观察 Node v24.18.0、npm 11.16.0，是当前环境记录，不是已验证的最低版本要求。保留 package-lock.json。

```powershell
cd 'G:\氮氮快跑-Web'
# 首次安装或依赖缺失时执行；已有依赖可直接启动
npm ci
npm run dev
```

正式游戏：`http://127.0.0.1:5176/`；纯UI：`http://127.0.0.1:5176/ui.html`。Vite strictPort=true，端口被占用会报错，先确认现有服务，不杀不明进程。构建 `npm run build`，输出 dist；本地预览 `npm run preview`（127.0.0.1:4173）。Vite base='./'、目标es2022、开启sourcemap，正式部署需评估源码映射策略。不要直接双击HTML加载资源。

## 阅读顺序与规格

1. `README.md`：v0.14.0摘要、运行入口与命令。
2. `docs/migration/CURRENT_STATE.md`：当前结果、红线与待验收事项；含历史章节，先读当前版本。
3. `docs/migration/CODEX_HANDOFF.md`：详细架构、调试接口和既有决策。文件虽名CODEX，内容适用于Kiro。
4. `docs/migration/MIGRATION_CHANGELOG.md`：按版本追溯覆盖关系。
5. `docs/ui/UI_SPEC.md`：界面结构与视觉规范。
6. `docs/design/tete-feedback-20261030.md`：最新角色、fast80、开场、回头修复；20261029两份角色记录是历史来源。

最新用户指令优先。旧Unity项目、导出工具与配置中的unity字样仅说明迁移来源；不得将旧Unity技能或AGENTS作为当前开发流程，更不能重新初始化Unity工程。本次不修改既有玩法和视觉。

## 当前保留结果

完整流程：加载 → attract标题 → 大厅 → 选角 → 开场 → 跑局 → 暂停/三拍恢复 → 结算 → 重试/大厅。失焦/切后台自动暂停。标题停留10秒进入低功耗态，冻结WebGL并切静态模糊。

v0.14.0界面：标题同体矢量涂鸦，多层卡通爆炸、飞雾、湿漆滴、青柠氮氮剪影；560ms退场期间修复层级遮挡。Cherry Bomb One为拉丁标题首选，中文KN Bobohei，数字Titan One，正文Sour Gummy。HUD分数/距离/金币板83/60/68px，右列金币板138px（小屏126px），暂停50px（窄屏另有覆盖）；以CSS与UI_SPEC为准。金币文案“哈弗币”。选角伪3D数值圆环中的技能/武器仍为示意占位，不能当已实现技能差异。

建筑：当前Web已在走廊首尾加入canopy-collar屋面收边；有Web街区skyline实现。不要按Unity时期禁止方案擅自撤回当前Web实现。玩法/路线/生成/曲率冻结在 `src/config/unity-rules.json`；需要改变时先明确任务范围。

角色：特特使用新模型、原笑脸；被否决的大O/小O表情不得恢复。保留沙特熊来源奔跑2.25倍步频、独立跳跃/落地、1.8秒身体受惊及换道反向视觉惯性/约80°半回头。三人大厅投掷按最新用户选择恢复fast80，57帧/120Hz，1.5倍播放约0.311秒一轮；旧特特1.4秒侧前抛不再默认。Unity阶段的投掷否决不适用于这次重新明确选择。

氮氮保留原跳跃/吐舌/回头，已修复Tongue Expression Rim缺顶点色白模、打断回头首帧瞬转；不要破坏基础姿态与叠加层顺序。开场保留三人远景→眼平快推→怔住→快拉→固定机位跟头→窗外→背后跟随，配角在拉远后离去，快镜头动态模糊上限48px、眼部景深、硬切/重开清理；窗外对准route 8m现有玻璃栈道。

## 模块导航

| 领域 | 入口 |
| --- | --- |
| 启动与加载 | index.html → src/main.ts；预加载角色、障碍、坍塌动画、菜单投掷并安装特特动作 |
| 游戏编排与生命周期 | src/game/game-app.ts、session.ts |
| 输入与运动 | src/game/input.ts、runner.ts、model.ts |
| 路线、生成、坍塌 | src/game/route.ts、spawner.ts、collapse-physics.ts |
| 开场与跟随 | src/game/opening.ts、run-camera.ts、chaser.ts |
| 规则与角色配置 | src/config/unity-rules.json、rules.ts、characters.ts、menu.ts、lobby-wheel.ts |
| 大厅投掷、凝视 | src/render/lobby-stage.ts、menu-wheel-throw.ts、menu-head-look.ts |
| 原角色与动作 | src/render/native-character.ts、native-motion.ts、native-continuous-skin.ts、native-tongue-lookback.ts、runner-visual.ts |
| 特特VRM及身体动作 | src/render/tete-motion.ts、tete-performance.ts、tete-secondary-motion.ts；src/vendor/three-vrm.module.js |
| 场景与渲染 | src/render/architecture.ts、corridor.ts、halls.ts、skyline.ts、curved-world.ts、lighting.ts、screenprint.ts |
| 界面 | src/ui/hud.ts、menu.ts、menu.css、title-graffiti.ts、src/style.css |
| 纯UI入口 | ui.html → src/ui-preview/main.ts；不应加载Three.js/GLB |
| 运行时资源 | public/assets/：fidelity、architecture、characters、fonts、ui等 |
| 检查与作者工程 | tools/，尤其tete-review/、nannan-jump/与回归脚本 |

`web/index.html`、`web/site.js`、`web/styles.css` 是目录内另一套页面；当前Vite生产输入仅根index.html和ui.html，不以web/目录作为游戏主入口。进一步编辑该目录前先确认用途。

## 测试与证据

基础命令：`npm run typecheck`、`npm run build`。浏览器回归先启动dev服务，再按改动范围选择：

| 命令 | 范围 |
| --- | --- |
| npm run test:menu | 菜单/选角 |
| npm run test:gameplay | 跑局 |
| npm run test:coins | 金币布局 |
| npm run test:lanes | 大厅转折与轨道落位 |
| npm run test:lobby | 大厅/跑局衔接 |
| npm run test:pause | 暂停、倒计时、生命周期 |
| npm run test:hudfit | 小屏HUD尺寸 |
| npm run test:ui | 纯UI入口 |

测试使用playwright-core与本机Chrome，例如test-gameplay以channel:'chrome'启动无头浏览器，使用软件渲染参数；这不等于真机GPU性能。测试时保持源码稳定，HMR会中断跑局。截图通常写tools/shots，运行前检查是否覆盖重要证据。调试使用 `window.__dandan.debugState()` 等既有接口，完整接口查CODEX_HANDOFF，不编造可调用方法。

专项工具包括tools/test-nannan-lookback.mjs、throw-feedback-check.mjs、throw-gaze-release-check.mjs及tools/tete-review/feedback-v3/下检查；先读脚本了解端口、资源和输出路径。部分证据位于工程外 `G:/氮氮快跑/output/tete-feedback-20261030/`，作者工程在Web的tools/tete-review内。它们是Web工作证据，不意味着恢复Unity开发。

README/CURRENT_STATE记录v0.14.0的typecheck、build与八项回归历史通过；本次交接若重跑结果，单独记录，不能冒充历史已在当前设备重验。仍未完成用户视觉签收、物理iPhone性能/发热、DPR3描边、重模糊与SVG成本、商业视觉品质及发布授权。截图/逐帧录像不等于实时帧率证据。

## 工作区与搬迁

当前Git HEAD检查为 `216c0bb`（chore: prune research tooling and regenerable artifacts），但工作区存在大量未提交修改、删除和未跟踪文件，包括最新特特资源、字体、界面和渲染实现。**当前工作目录才是本次交接对象，仅克隆HEAD会遗漏最新成果。** 禁止reset/clean或按HEAD覆盖工作区。本次不代用户提交、不推送远程。

同机：Kiro直接打开本项目根，避免两个IDE同时写同一文件。跨机：先完整备份当前工作区（含未跟踪文件、.git和必要作者资源），保留package-lock、public/assets、src、tools、docs、specs、.kiro及入口/配置。node_modules与dist可重新生成；不要把.blend、VRM、资源JSON和专项报告当缓存删除。核对.gitignore：tools/shots、public/assets/unity-export等可能不进仓库，需要证据时另备份。

外部参考视频、原始FBX/Blender资产、Unity来源工程和工程外output证据按后续任务保留路径清单；它们不是当前Web运行命令的先决条件。不要回写这些源文件。角色/建筑/哈弗币等授权沿用README的待核实状态，字体OFL许可文件随资源保留。

## Kiro首次任务与后续优化

Kiro打开本目录后载入 `.kiro/steering/dandan-web.md`，粘贴 `docs/handoff/KIRO-START-PROMPT.md`。先复现当前版本，再由用户选择具体优化项。优先通过浏览器Performance/内存采样确认加载、逐帧分配、渲染或CSS滤镜瓶颈，再决定修改，不能预设删模型/降画质。

MCP与聊天历史不会自动转移；需要Blender时在Kiro中单独连接并先读取场景。Web代码/构建/浏览器验证不依赖Unity编辑器；只有明确的源资产导出任务才考虑历史工具。任何实现都应交付改动文件、原因、实际检查、可见差异和未验证项。

## 本次交接实测（2026-10-30）

npm run typecheck 与 npm run build 均退出0。实际构建器输出 Vite 7.3.7（package.json声明范围 ^7.1.12，以锁文件/安装版本为准）。主JS约1,127.13kB、gzip约301.78kB，保留超过500kB的chunk警告；构建成功不代表加载/真机性能已验收。本次未重跑浏览器回归、未做视觉与物理iPhone测试。构建重新生成dist，没有修改业务源代码。

