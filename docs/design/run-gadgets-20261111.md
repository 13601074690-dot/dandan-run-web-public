# Web 跑局道具与疾风电刺

本次在既有 Three.js 跑局上扩展，不改变开场、选角、角色脸部、身材、跑步步态或地图。资产清单：[assets.csv](../../design/assets.csv)。

**STYLE FORMULA — inkwave-run-gadgets:** InkWave arcade print, warm paper on dark ink, beveled tactical marks, cool glass and material-first props, crisp hand-drawn silhouettes with restrained energy accents, high legibility at phone scale.

| 情况 | 行为 |
| --- | --- |
| 道具拾取 | 每局只生成所选角色的专属道具。复用选角的 GLB 和转速，在可行走且不与障碍/币重合的位置放置透明泡泡。库存上限 9，装满后经过不消耗拾取物。 |
| 电刺预警 | 第一次在跑局计时约 22 秒，确保先有拾取机会；之后每轮间隔约 33 秒。前方路线和追击状态允许时开始，提示 5 秒。键盘 E 或点左侧道具。 |
| 电刺已掷出 | 失去拦截机会，2 秒后命中。走现有首次撞击的受击和疾风逼近状态；如果已处于逼近状态，则不叠成第二次撞击。 |
| 氮氮 | 预警期间向后抛冷罐，立刻取消电刺；冰爆、微震、底部结霜。 |
| 鲁鲁 | 预警期间向后投弹拦截；平时主动向前投。燃烧弹离手 0.8 秒爆炸。主动使用时 6 秒内随着玩家前进清除前方的动态障碍和碰撞道具，保留建筑和哈芙币；烟雾退场，逐个以 40 × 2 计分。 |
| 特特 | 拍下母巢拦截；主动使用进入 8 秒 Fever，四周墨紫淤泥与读条；哈芙币分数 ×2，金币数量不翻倍。 |
| 充能 | 目前只有 UI，30 秒充满并亮一下；没有可执行技能，所以无扣除、效果持续或充能恢复事件。 |

同一按键/按钮在预警时优先拦截，投出后暂时禁用，平时只允许鲁鲁和特特主动使用。所有计时在暂停、恢复倒计时期间冻结，重开清空。动作只覆盖投掷臂，用现有角色骨架和手部挂点，滚动或受击姿态优先。提前取消属于玩法事件，画面会继续播完抛物线与爆炸。移动中热清场的碰撞检查在角色本帧运动前执行。

参考核对：

- [任天堂《马力欧卡丁车 8 豪华版》道具说明](https://www.nintendo.com/jp/ichikara/aabpa/index.html)：经过赛道容器获得库存，保留至合适时机使用；泡泡材质与内容物采用项目自身设计。
- [Three.js 动画系统](https://threejs.org/manual/pages/animation-system.html)：现有跑步采样与独立动作层；本项目对现有跑步骨架叠加两段式手臂 IK。
- [Three.js 透明材质](https://threejs.org/manual/pages/transparency.html)：泡泡为单面边缘着色，不写入深度，内层模型保留原材质。
- [Adobe Mixamo 动画适配说明](https://helpx.adobe.com/sg/creative-cloud/faq/mixamo-faq.html)：通用动作主要适用双足人形。三位跑者四肢比例差异大，保留项目已适配的跑步底层；参考本地投掷模板的蓄势、离手、回收节拍，另做短上肢动作。

本地验证：`node tools/test-run-gadgets.mjs`；Vite 5176 运行后可用 `node tools/review-run-gadgets.mjs` 采样实际 WebGL 跑局。默认数值位于 `src/config/run-gadgets.ts`。视觉、手感和真机帧率独立于逻辑检查。


## v2 · 2026-11-11 晚（Kiro）——覆盖上面的部分行为

用户本轮回答：只刷自选角色道具；**电刺命中等效一次碰撞，逼近期内命中直接结束本局（选项 b）**；Fever 8 s / 哈芙币 ×2 / 清场 40×2 保留；燃烧期间**不**自动烧掉电刺；动效越细越好；所有新增 UI 与 HUD 分数 / 米数 / 金币、暂停、结算统一为美式街头涂鸦。

| 项 | v2 行为（覆盖上表） |
| --- | --- |
| 电刺命中 | `PursuitState.spikeImpact()` 返回 `ignored / stumble / capture`：受击保护期内忽略；平时开始 15 s 逼近；逼近期内命中 = 被抓（`session.gameOver()` + 原抓捕演出）。逼近期间疾风照常预警和掷出电刺，只在锁定控制的路段暂缓。 |
| 出手帧 | `gadgetRelease()`：反手后抛 0.21 s、过肩前抛 0.22 s、特特拍地 0.25 s；拦截在点击时立即生效，动作与爆炸照常播完。 |
| 动作 | `run-gadget-pose.ts` 重写：右臂两段 IK + 脊柱 / 胸俯仰、扭转、侧倾，颈部反向补偿 85% 扭转（不回头）。实测可见右手位移：氮氮后抛 z 0.37→−0.18 m；鲁鲁前抛手举到 0.84 m 后向前 0.48 m；特特弯腰把手压到 0.26 m。 |
| 拾取泡泡 | 半径 0.92 m 薄膜干涉色（余弦色板）+ 墨边 + 双硬高光 + 果冻摆动，内光晕、3 颗环绕星芒、地面投影；拾取时鼓胀破裂、水珠与冲击环，道具图标沿弧线飞进道具栏，槽位回弹、数字翻牌。 |
| 电刺 | 螺旋钻头 + 套环 + 双发光线圈 + 能量核，墨色外壳描边，三条闪烁电弧与拖尾；命中电光闪屏 + “ZAP!”。 |
| 屏幕特效 | 新增 `gadget-screen-fx.ts`：丝网印之后用主渲染器叠画，不新增 WebGL 上下文。结霜（Voronoi 冰晶 + 冰凌 + 角落加厚）、燃烧（fbm 火舌 + 火星）、淤泥（梯度高光 + 冒泡）三阶平涂 + 生长前沿墨线，约 1.7–2.0 s 褪去；Fever 四边淤泥蠕动 + 顶边垂滴。底部中央复用大厅漫画爆炸贴图、冲击环、拟声字（咔嚓! / 轰!! / 啪叽! 等）与火花。 |
| 清场 | 烟团在移除障碍的同一帧满尺寸盖住，再鼓胀、上飘、缩散，附“噗!”和星芒。 |
| UI | `street.css` 共用语法（墨边 + 硬墨影 + 喷漆飞点 + 漆滴 + 胶带 + 皇冠），签名笔迹字体新增 **Sedgwick Ave Display**（OFL 1.1，`public/assets/fonts/OFL-SedgwickAveDisplay.txt`）。道具栏槽内为选角同款 3D 转台（共用同一个 `PropBadgeRenderer`），预警为危险胶带横幅 + 泡泡倒计时（≤2 s 变红抖动），拦截成功盖章，Fever / 燃烧读条，贴纸提示，充能环满格闪光 + 皇冠。`street-hud.css` 只换 HUD / 暂停 / 结算 / 角色名 / 操作提示 / 逼近徽章的皮，尺寸基线与 DOM 不变。 |

验证（本次实测，2026-11-11）：`tsc -b`、`vite build` 通过；`node tools/test-run-gadgets.mjs`（含新的 b 规则断言）通过；`node tools/kiro-gadget-v2/review.mjs` 15 项实机检查全部通过，截图在 `output/run-gadgets-v2-20261111/shots/`；`test:hudfit`、`test:ui`、`test:pause`、`test:gameplay`、`test:lobby` 通过。`test:menu` 在第 383 行（选角连点输入锁）失败，用本轮改动前的源码副本复测同样失败，属既有问题，未在本轮处理。改动前备份在 `output/run-gadgets-v2-20261111/backup-before/`。

未验收：用户视觉签收、物理 iPhone 的帧率 / 发热（全屏边框着色器只在效果期间绘制，但每像素做 Voronoi + fbm）、DPR 3 下涂鸦描边、横屏桌面构图细节。
