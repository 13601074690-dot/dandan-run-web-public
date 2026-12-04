# Three.js 迁移接管记录 — 2026-10-26

## 用户最新确认

保留现有美式涂鸦、复古半调的 3D 与 UI 风格：Toon、墨线轮廓、半调网点、纸面颗粒、套印偏移和涂鸦界面继续使用。人物模型和骨架、动作、演出安排、场景生成与玩法，以 `G:/氮氮快跑` 的 Main 和用户最新确认还原；允许修复错误迁移，不重新设计动作、模型或玩法。

新快投掷、惊吓逃跑候选及其惊恐面部不应用。菜单继续既有原投掷；批准的两种芭蕾跳跃、滑滚和背后镜头的轻微起落跟随保留。原版已有的随机回头吐舌属于原运行层，与被否决的惊吓面部候选不同。

`output/web-fidelity-takeover-20261026/architecture-audit.md` 中“删除印刷后处理”的旧建议已被用户覆盖，没有执行。不得依据旧建议移除用户确认的风格。

## 本次实际接入

- 从原编辑器隔离加载 `NannanContinuous`、`LuluContinuous`、`GameplayTete`，只读提取实际层级、骨架、绑定矩阵、原 UV/材质及原图片字节；派生数据位于 `public/assets/fidelity/characters`。源模型未重做。氮氮/鲁鲁用源连续肩髋网格和 AirStraight 动态权重，特特使用其原 ApprovedRoundLimbs / CartoonOpeningLimbs。
- 对 AnimatorController 内的原片段用原 Animator 状态采样，对 ApprovedCharacterActions 的四段动作按原 `SampleAnimation` 方式采样，避免两种采样方式产生不同骨架变换。一般 240 Hz，快速滑滚 480 Hz；共享动画载荷是 Float32 无损去重，不使用关键帧精简或网格量化。
- 接回两种跳跃、二段跳相位、空中下滑、俯卧/收团/翻滚、梁下维持低姿态、起身与落地片段的原时间边界。保留 12 秒跑姿交替与原地面舞步规则；修复开场交接时普通跑姿永久叠在交替跑姿之下的问题。
- 将原 PMA 的增量姿态与基础动画分开恢复，防止 Three PropertyMixer 对恒定轨道跳过赋值时，弹性偏移逐帧累积。移植原随机回头吐舌的原网格、头肩/舌骨数据、步频边界、检查间隔、概率、冷却与操作打断规则。
- 背后相机读取当前 Main 的跳跃跟随 `.16`、下滑下降 `.16`、落地轻沉 `.055`；保留原偏移、FOV 与直道朝向。
- 帧间隔上限从 Web 的 `.05` 恢复为源 TimeManager 的 `.33333334`；Player 移动继续用原 1/60 秒子步，避免低帧率时游戏时间变慢。
- 场景提前生成距离恢复 `max(visibleAhead, contentPrepareAhead + 48)`，当前为 288 m；恢复配套路线准备、通道末端大厅生成、旧路线裁除，防止已经回收的大厅每帧重新创建。完整模块选择、凹形模块不相邻、边界/凹形无侧墙摆件的原规则保留。
- 正式游玩去掉 Web 写死的路线初始随机种子，保留原来每次启动随机抽取路线的含义；测试仍可显式传种子以复现。补回进入大厅时的 SelectedEntry 状态更新。

没有改 `screenprint.ts`、`lighting.ts`、`lobby-stage.ts`、现有菜单动作资源、地图 GLB 或 Three.js 版本。继续使用当前官方 Three.js 包 `0.186.1`。

## 验证与证据

原项目输出目录：`G:/氮氮快跑/output/web-fidelity-takeover-20261026`，入口 `review.html`。

- `native-skin-parity-report.json`：氮氮/鲁鲁 24 组 Unity 顶点抽样，最大误差约 0.275/0.298 mm。
- `native-round-parity-report.json`：特特 12 组，含 54 份腾空附加网格采样，最大误差约 0.303 mm；检查原腾空开启/关闭边界。
- `native-behaviour-parity-report.json`：600 帧恒定轨道增量不累积；开场只剩一个运行跑姿；源滑滚关键边界、梁下保持、起身；6 组 Unity 头肩与舌骨姿态及操作打断。
- `camera-parity-report.json`：30/60/120 fps 的轻微起落跟随、下滑和相机俯仰检查。
- `generation-lifecycle-report.json`：20,007 m 的轻量模板生命周期检查、2400 组原模块组合条件；每个大厅节段生成一次。此检查不是场景视觉验收。
- `three-character-runtime-report.json`：三角色自然开场后经真实键盘输入跳跃/滑滚，重测浏览器错误为 0；`air-pose-inspection-report.json` 为实际腾空帧暂停截图，明确标记暂停检查。
- `lookback-render-report.json`：使用原版已有的显式编辑预览请求，仍等待真实步频边界进入，检查原回看网格/遮罩及描边显示，浏览器错误为 0。这是渲染检查，不是随机触发频率统计，未改游戏概率。

原 `Assets/Scenes/Main.unity` SHA256 检查点：`1D04568929AEF2BEE98273B87970769774DAB2D8225B05E2A69B0B92CCB18D4D`。原工程新增 `Assets/Editor/WebFidelityReadOnlyExport.cs` 仅作显式请求驱动的只读派生导出，不保存 Main、prefab、mesh、clip 或材质；工作 Blender 工程未编辑。

## 尚未完成的迁移验收

不能宣称完整迁移或商业视觉验收已完成。当前仍需继续处理/核验：原自然远景与海面、节点双楼与开局外楼隔离、端部原封口/箱堆实例；原 Atlas 的 UV 重复/颜色 alpha 语义和 UV2；实体碰撞/连续障碍及倒塌刚体规则；原实时投影/动态模糊；完整菜单动作与镜头逐段对照；真实手机加载、内存、帧率和长时间运行。

保留印刷风格是明确的设计决定，不能拿“还原原版”作为撤回该风格的理由。软件渲染浏览器录制和抽样通过不代表真机性能、全部连续接触或原版逐帧完全等价。

验证：在此 Web 根目录运行 `npm run dev`，打开本机页面 → 主界面开始 → 保留原开场至背后视角 → 空格/↑ 跳跃、↓ 下滑 → 选另一个角色重复。构建：`npm run build`。
