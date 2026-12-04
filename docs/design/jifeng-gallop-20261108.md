# 疾风大幅度疾驰 · 2026-11-08

用户在上一轮小跑之外要求制作大幅度奔跑，继续寻找大量四足动物奔跑案例、动画技术参考和动作模板说明。当前 Web 默认持续追击已使用本轮大幅疾驰；前轮小跑保留在独立预览中作对照。

## 查看与资源

- 交互预览：`http://127.0.0.1:5176/jifeng.html`。默认“大幅度疾驰（本轮）”，可切“小步快跑（对照）”；支持四角度、0.25×慢放、逐帧、录像。
- 实际 Web 录像：`output/jifeng-gallop-20261108/jifeng-gallop.mp4`，约9秒、270个实际捕获帧、正面/侧面/背面。MP4 规范为30fps。
- Blender：`output/jifeng-gallop-20261108/jifeng-authoring-gallop.blend`。
- 动画：`public/assets/pursuer/jifeng-gallop.glb`，约46KB，33条旋转轨道及1条根平移轨道。
- 原模型、贴图和12权重文件 SHA256 与前轮一致，整体比例仍为0.46。开场 Leap、Pounce、Bite、抓捕机位及碰撞规则沿用现有版本。

## 动作选择和制作

继续使用已实际下载的七组 Hyper3D 犬类模板对照数据，重点检查三组大动作：

| 模板 | 原始数据特征 | 本轮取舍 |
| --- | --- | --- |
| Canine/run | 四爪前后约0.72–0.88m，髋部起伏约0.188m，首尾闭合 | 保留为大幅动作比较；不复用早期为此模板添加的后腿根部外移 |
| **Canine/gallop** | 前爪约0.37–0.48m、后爪约0.69–0.71m，髋部起伏约0.107m；不同肢落脚有相位差 | **本轮采用其肢序、足端轨迹和躯干动作作为基础**，修复首尾漂移并适配短躯干 |
| Canine/loco_run-ip | 多步片段，左右幅度不完全对称，需要选循环及处理相位 | 留作比较，本轮未直接安装 |
| Trot、Loco Trot | 小跑及另一套运动节奏 | Trot 派生的小跑完整保留为对照 |
| Walk、Loco Walk L | 步行及带转向偏移片段 | 不以单纯加速替代疾驰 |

本轮不是对小跑整体乘振幅。制作分为：模板关键姿态审查 → 周期轨迹与躯干屈伸 → 固定骨长 IK → 收腿净空修正 → 连续骨骼朝向与时间平滑 → 足底检查 → Blender 烘焙及 NLA 导出 → Web 检查。

身体与肩背保留更大的模板屈伸，头部仍作为完整刚体跟随位置和转动。四肢目标保持模板相位；前肢更前伸、后肢更后蹬，回收时用平滑限制保留间隔。厚爪无法照搬瘦长赛犬的交叉回收轨迹，因此后肢纵向回收仍有约束，主要通过更大的屈伸、抬爪和躯干变化增强奔跑感。没有通过移动腿根或改变骨长获得幅度。

在连续性检查中曾检出逐帧膝肘朝向翻转；本轮最终对沿运动轨迹的肢体朝向使用离散最小旋转传递，闭合周期扭转，再做周期四元数平滑。这里借鉴 RMF 的稳定朝向思想，实际实现是旋转传递方法，**未声称实现论文的双反射算法**。足底修正之后仍以相同骨长重建。

## 最终实际运动幅度

下表是 IK、净空限制、平滑之后的**实际骨骼轨迹**，不是输入目标值；单位为整体缩放前模型空间。

| 测量 | 前轮小跑 | 本轮疾驰 |
| --- | --- | --- |
| 前爪纵向范围 | 0.245m | 0.295–0.378m |
| 后爪纵向范围 | 0.245m | 0.205–0.229m，保留交接净空 |
| 四爪上下范围 | 0.105–0.117m | 0.175–0.233m |
| 髋部上下范围 | 0.022m | 0.091m |
| 循环时长 | 0.8s | 约0.667s，继续使用游戏速度系数 |

这是风格化的原地疾驰，没有宣称脚速与15m/s跑酷道路速度严格物理一致，也没有把动作更大等同于整个身体必须跳得更高。

## 本轮补充的17项一手参考

基础步态、重定向、接触修正、其他动画案例另见 `jifeng-gait-polish-20261108.md` 中的26项资料。下表说明本轮查阅范围及实际用途，区分图像观察、文档阅读、摘要和未导入的系统。

| # | 来源 | 本轮用途与阅读范围 |
| --- | --- | --- |
| 1 | [NGA：Muybridge Plate 710，赛犬 Maggie 疾驰](https://www.nga.gov/artworks/220618-plate-number-710-dog-galloping-white-racing-hound-maggie) | 已查看侧面与背面连续摄影。观察伸展、收腿和四肢交接。开放馆藏图保存在本轮参考目录 |
| 2 | [明尼苏达大学：Rotary Gallop](https://vanat.ahc.umn.edu/run/plate9.html) | 已查看旋转式疾驰的接地/腾空图；用于区分疾驰肢序与对角小跑，不能把示意图当躯干动力学证据 |
| 3 | [Hudson等：猎豹与赛犬高速疾驰](https://pubmed.ncbi.nlm.nih.gov/22723482/) | 检索获得作者摘要；步频/步长、前后肢承重分配与速度的关系。不将真实赛犬的速度数值硬套到Q版角色 |
| 4 | [SICB：Gearing of galloping in the cheetah and racing greyhound](https://sicb.org/abstracts/gearing-of-galloping-in-the-cheetah-and-racing-greyhound/) | 作者会议摘要，含高速摄影与测力实验；动作更大并不等于把所有关节伸直 |
| 5 | [Kamimura等2022：脊柱运动与猎豹疾驰](https://pmc.ncbi.nlm.nih.gov/articles/PMC9049215/) | 阅读模型研究；大脊柱屈伸可与较小整体俯仰、较稳头部并存。本轮保留完整人头形状，没有放大面部变形 |
| 6 | [Scientific Reports 2021：两类腾空与脊柱运动](https://www.nature.com/articles/s41598-021-88879-0) | 已检索摘要，正文访问受限；只作为伸展/收拢两类腾空的补充，不声称已复现动力学模型 |
| 7 | [Scientific Reports 2022：柔性脊柱的腿部动力学模型](https://www.nature.com/articles/s41598-022-18536-7) | 阅读摘要及说明；猎豹、赛犬、猞猁与马、羚羊、羊驼的两类疾驰对照。用于避免混用六种动物的运动机制，未导入其仿真 |
| 8 | [Mammal Study 2018：猎豹/赛犬直线与弯道](https://petit.lib.yamaguchi-u.ac.jp/27997/files/159218) | 阅读论文中的肢序及接触期说明。拐弯可改变支撑策略；本轮不扩大范围改写已确认路线系统 |
| 9 | [UBC/Disney/INRIA：Locomotion Skills for Simulated Quadrupeds](https://www.cs.ubc.ca/~van/papers/2011-TOG-quadruped/paper.pdf) | 四足双腿框架、柔性脊柱和步态图方法；参考阶段和相位组织，未在游戏中运行该物理控制器 |
| 10 | [Microsoft Research：Computation of Rotation Minimizing Frames](https://www.microsoft.com/en-us/research/publication/computation-rotation-minimizing-frames/) | 稳定朝向与最小扭转依据；本轮用离散旋转传递避免固定世界轴及逐帧 IK 的翻转，未使用双反射公式 |
| 11 | [Runevision LocomotionSystem 文档](https://github.com/runevision/LocomotionSystem/blob/master/Assets/Locomotion%20System%20Files/Documentation/documentation.html) | 实际脚掌宽度/长度/偏移与非人形支撑说明。以蒙皮脚底范围检查，不只把骨骼原点当脚底 |
| 12 | [Runevision：周期自动同步与落脚](https://blog.runevision.com/2008/06/3-new-features_22.html) | 按支撑相位同步及避免错误混合；保留模板肢序，不混合不同步态的同一时间索引 |
| 13 | [Ragdoll Locomotion 官方文档](https://learn.ragdolldynamics.com/documentation/locomotion/) | Step Sequence、脚部活动范围及方法局限。作为约束组织案例，没有安装或运行其生成器 |
| 14 | [Epic 社区：Wolf Locomotor 教程](https://dev.epicgames.com/community/learning/tutorials/EkxO/unreal-engine-procedural-animation-with-a-locomotor) | 查到作者教程说明中的狼、相位、身体领先控制；网页正文不可完整读取，未声称完整观看教程或导入其资源 |
| 15 | [PlayerMotion：Quadruped Gallop 规格](https://playermotion.games/animations/animal-core-quadruped/quadruped-gallop-root-motion) | 厂商给出的循环长度、动物 Generic 骨架及伸展/收拢描述。本轮仅查阅模板说明，未购买、下载或作为本轮动作数据 |
| 16 | [Malbers：Speeds 官方文档](https://malbersanimations.gitbook.io/animal-controller/main-components/manimal-controller/speeds) | 区分位移参数与动画播放参数；不单靠加速播放制造大幅动作 |
| 17 | [Met：Hound Running 馆藏目录](https://www.metmuseum.org/art/collection/search/285580) | 目录核验；页面无可用图像，因此不计为已观察的摄影序列 |

## 验证结果及边界

- 最终 Blender 循环按120Hz采样81个时刻，四个腿区、六种腿对，保留前轮的扩展上肢区域和相同分类，不以缩小检查区域取得通过。不同腿区的三角面相交采样为0。共享躯干不属于腿间相交测试。
- 最低采样爪底约0.014m，乘0.46后约6mm；腾空段允许离地。整个人头对 Head 的最大顶点误差约5.7e-7m，骨长误差约8.6e-7m。
- 导出实际 GLB 用 Three.js GLTFLoader + AnimationMixer 采样193次，33个旋转目标均可绑定，首尾矩阵差约1.1e-7；没有骨缩放或非根骨平移轨道。原模型文件校验值保持。
- 最终局部关节最大相邻帧变化记录在 `final-motion-metrics.json`。此前候选中的肘膝突然翻转已排除，没有把早期“相交为0”的候选直接视为动画合格。
- Web 正常速度、0.25×慢放、四角度和小跑切换已检查。三视角实际捕获270帧并解码，另查看侧面连续帧。
- 游戏内三位选定角色追击、首次碰撞逼近、二次碰撞转抓捕检查运行错误为0；构建及原碰撞机制回归通过。开场和抓捕动作资产未替换。

采样和桌面预览通过不等于所有随机状态、所有过渡混合与真机情况均无穿插，也不代替用户对冲刺风格的视觉验收。

## 制作文件与复现

本轮输出目录内 `adapt_gallop.py` 为固定骨长轨迹适配和周期稳定处理；通过 Blender MCP 执行 `bake_gallop.py` 创建动作及 NLA 导出；`finalize_clip.py` 删除缩放/非根平移数值噪声并安装动画；`check_export.mjs` 做实际 Three.js 文件验证；`audit_gallop.py` 做完整腿区检查。旧小跑的制作文件和资源保持，可直接对照。
