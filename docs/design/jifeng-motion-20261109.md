# 疾风奔跑微增幅与前后收腿跃起 · 2026-11-09

本轮以已经过平滑与交接净空修正的 Canine/Gallop 适配为基础，略增抬爪和髋部起伏；开局另从原始 Canine/JumpRun 模板重新适配起跳、收腿与落地，取消早期版本为了避让添加的髋部左右外移。原模型、33 骨绑定、12 影响权重、贴图和材质不改，完整人头继续刚性跟随 Head。角色实例 .46→.51 的等比调整由 Web 主任务完成，不烘进动画或源模型。

## 文件与接入

| 文件 | 内容 |
| --- | --- |
| `public/assets/pursuer/jifeng-gallop-v2.glb` | 46,188 B；`AN_Jifeng_Run`；约 0.666667 秒；循环 |
| `public/assets/pursuer/jifeng-leap-v2.glb` | 55,240 B；`AN_Jifeng_LeapV2`；约 0.866667 秒；一次性动作 |
| `public/assets/pursuer/leap-v2-motion.json` | 60fps、53 个 `roots.leapv2` 样本；竖直根运动侧车 |
| `output/jifeng-motion-20261109/jifeng-motion-v2.blend` | 派生制作工程，含 RunV2 与 LeapV2；修改前现场另存为 before-motion.blend |

两个动画文件均只含 33 条旋转和 Hips 根位移，不含网格、贴图、骨骼缩放或非根平移。Leap 单独保留新名字，供开场使用，避免顺带改写抓捕动作。

Leap 原始模板是 27 帧、30fps 的跑跳片段，适配为 53 帧、60fps。正向位移交由开场路线控制，竖直运动通过侧车单独施加；**不要在骨架与实例上重复叠加同一条竖直轨迹**。源单位最高点 1.655519m，时间 0.433333 秒，乘 .51 实例尺度后约 0.8443m。开场超级慢速可将动作时间缓慢趋近该点，并同时采样竖直根轨迹；路线应于门口完成起跳，构图和切镜由 Web 验证。

## 参考与本轮实际采用

前轮 [26 项步态/重定向/接触修正资料](jifeng-gait-polish-20261108.md) 和 [17 项疾驰摄影/运动学/模板资料](jifeng-gallop-20261108.md) 继续有效，包括 Muybridge 赛犬摄影、明尼苏达大学旋转式疾驰、UBC/Disney 四足动作控制、RMF 稳定朝向、Runevision 脚掌接触及动物动作包说明。前轮文档分别注明已看图、全文、摘要与仅查规格的范围；这些资料不是本轮新增下载的动作。

本轮额外检查跑跳所需的动物运动学资料：

| 来源 | 阅读范围与本轮取舍 |
| --- | --- |
| [Huang 等 2026：Behavioral Strategies and Kinematic Mechanisms of Canine Animals Jumping Over Obstacles While Running](https://onlinelibrary.wiley.com/doi/10.1155/abb/4355136) | 本轮读取到摘要及方法正文，之后重开返回403。Malinois 多机位运动记录将动作区分为起跳、腾空、落地；用于检查前后向收腿与头尾/躯干协调，不声称复现其动力学求解。 |
| [Inkilä 等 2025：Effect of bar jump height on kinetics and kinematics of take-off in agility dogs](https://journals.plos.org/plosone/article?id=10.1371/journal.pone.0315907) | 本轮读取摘要、方法和部分结果。17 只 Border Collies、200Hz 运动采集与测力，研究矢状面关节运动和成对腿时序；用于明确抬高跳跃要保留屈伸和前后肢分工，不靠两侧摊腿制造腾空。 |
| [Pfau 等 2011：Kinetics of jump landing in agility dogs](https://pubmed.ncbi.nlm.nih.gov/21093327/) | 本轮读取作者摘要。落地角与前肢受力相关；保留模板前肢伸出准备接地的阶段，没有做全程四脚僵直悬空。 |
| [Limb dynamics in agility jumps of beginner and advanced dogs](https://pubmed.ncbi.nlm.nih.gov/32098886/) | 仅取得检索摘要，正文页面没有返回可读内容。作为起落顺应性的补充线索，未据此声称已获得作者动作数据。 |

实际动作数据仍来自此前已下载并检查的 Hyper3D **Canine/Gallop** 和 **Canine/JumpRun** 模板。Gallop 提供肢序和足端路径；JumpRun 提供起跳、飞行、收腿、着地的连续段。本轮没有用算法随意发明一套新的四足奔跑，也没有将论文中的仿真系统写成已在网页中运行。

## 适配方法与视觉取舍

Run 保留原节奏、左右落脚相位、固定腿根和骨长。目标抬爪 .20→.218m，髋部模板起伏增益 .95→1.03；厚爪交接的纵向限制继续保留。对右前爪交接附近使用一个连续的局部侧向避让包络，以消除增幅后出现的前爪面相交；没有抬宽整条腿根。肘膝朝向延续前轮最小旋转传递及周期四元数平滑，避免逐帧 IK 方向翻转。

下表为平滑、固定骨长与净空处理之后的**实际骨骼轨迹**，源单位，不把输入目标系数当实测结果：

| 测量 | 前轮 | 本轮 |
| --- | --- | --- |
| 前爪上下范围 | .175–.209m | .194–.222m，约 +6–11% |
| 后爪上下范围 | .211–.233m | .226–.251m，约 +7–8% |
| 髋部上下范围 | .09093m | .09711m，约 +6.8% |
| 前爪纵向范围 | .295–.378m | .298–.382m，约 +1% |
| 后爪纵向范围 | .205–.229m | .212–.238m，约 +3–4% |

Leap 重新读取原始模板，不沿用早期加宽髋部的适配缓存。保留模板相位和前后向运动，将横向足端变化约束在近绑定站距内；两段式固定骨长 IK 以矢状面方向作为膝肘参考。之后做非循环最小旋转传递与四元数平滑、重建固定偏移 FK。模板竖直根运动与姿态分离，对起跳/着地补脚底包络和子帧余量。腾空高点正、侧、后、斜角实际截图中，前爪向前屈收、后肢收在髋下，不使用左右八字展开的高点姿势。

## 实际检查

| 检查 | Run V2 | Leap V2 |
| --- | --- | --- |
| Blender 120Hz 离散采样 | 81 时刻 | 105 时刻 |
| 四腿完整区域、六种腿对三角面相交 | 0 | 0 |
| 最低采样爪底 | +.013971m | 合并侧车竖直根运动后 +.001954m |
| 完整人头相对 Head 顶点最大误差 | 5.66e-7m | 5.96e-7m |
| 骨长最大误差 | 9.50e-7m | 1.06e-6m |
| 60fps 最大局部关节相邻变化 | 23.93° | 24.85° |
| Three.js GLTFLoader/AnimationMixer | 193 样本、33 骨目标全部绑定 | 193 样本、33 骨目标全部绑定 |
| 首尾矩阵差 | 1.36e-7，循环闭合 | 一次性片段，不要求闭合 |

腿区沿用前轮检查范围：主导腿链权重超过35%，前腿包含到源高度 .76m、后腿到 .86m 的上肢区域，BVH 候选后使用三角形 SAT 检查；不靠缩小为脚掌区域获得通过，共享躯干不算腿间相交。面部检查覆盖之前固定到 Head 的整个刚性人头集合。

原 `jifeng.glb` SHA256 仍为 `05d80d15af52edfbd9bbcccc6f1dbf0918ce2284f4790c846b0aceaa52646bfa`，与前轮备份一致。导出移除骨缩放与非根平移的数值噪声，静态绑定变换精确复用正式模型。Blender 已实际查看 Run 侧面八个关键帧、Leap 侧面连续帧及高点四角度，另保存七张800px PNG。

## 证据与复现

`output/jifeng-motion-20261109/` 内：`adapt_run.py`、`adapt_leap.py` 是轨迹适配；`bake_*.py` 通过 Blender MCP 创建动作并 NLA 导出；`finalize_*.py` 保留静态绑定并规范通道；`audit_*.py` 检查腿区、人头、骨长和脚底；`measure_motion.py` 记录最终轨迹与逐帧关节变化；`check_export.mjs` 用实际 Three.js 加载并采样导出文件。结果为 `run-v2-audit.json`、`leap-v2-audit.json`、`motion-metrics.json`、`export-runtime-check.json`。

主要图像：`leap-apex-front.png`、`leap-apex-back.png`、`leap-apex-side.png`、`leap-apex-quarter.png`、`run-reach-side.png`、`run-recovery-front.png`、`run-contact-back.png`。这些是 Blender 的造型/动作检查；最终 Web 描边、机位、门口起跳时机与其他角色交互需由主任务的实机检查确认。

离散采样不能证明任意混合、任意状态或随机运行全程零穿插。源动作与Q版厚爪的比例差异仍存在，本轮保留净空而没有无限扩张纵向步幅；未将检查通过宣称为用户视觉验收或商业成片质量完成。
