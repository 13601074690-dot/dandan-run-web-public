# 疾风小跑视觉修正 · 2026-11-08

用户反馈：动作幅度过大、前后肢交接穿模、整体不协调；要求查阅大量动物步态、成熟模板及高级动画技术。

## 交付与查看

- Web 游戏默认 Run 已替换为本轮派生小跑。比例仍为 0.46。
- 独立预览：`http://127.0.0.1:5176/jifeng.html`，含正面、侧面、背面、斜侧、0.25×慢放、逐帧滑杆、上一版对照及录像。
- 实际 Web 三视角录像：`output/jifeng-gait-polish-20261108/jifeng-run-polished.mp4`。
- Blender 工程：`output/jifeng-gait-polish-20261108/jifeng-authoring-polished.blend`。
- 新运行资源仅为约 49 KB 的 `public/assets/pursuer/jifeng-run-polished.glb`。原模型文件 SHA256 与本轮修改前一致；模型、贴图、12 权重与其余四组动作保持。

## 问题与处理

上一版以 Canine/run 为基底，为避免大毛绒爪碰撞，添加了左右各约 0.33 m 的后腿根部外移和较大的抬爪补偿。这既改变了髋部关系，也加重了外八及腾跃感。此处数值为缩放前模型空间。

本轮改用实测对角交替的 Canine/trot。保留模板相位和轨迹形状，用受控步幅及两节 IK 适配原体型；所有非根骨骼局部偏移固定到原绑定值，骨长不靠缩放改变。髋部恢复原附着关系；脚底使用实际蒙皮顶点做地面修正，膝肘弯曲面保留模板方向。肩背、颈头起伏按比例收敛。人头仍整体跟随 Head，脸部没有独立软变形。

| 模型空间测量 | 上一版 | 本轮 |
| --- | ---: | ---: |
| 四爪前后摆动范围 | 0.508–0.589 m | 0.245 m |
| 四爪上下摆动范围 | 0.206–0.338 m | 0.105–0.117 m |
| 髋部上下范围 | 0.188 m | 0.022 m |
| 后腿根部额外侧移 | 左右约 0.33 m | 0 |

循环为 0.8 s，按原游戏速度系数播放。它是配合现有跑酷速度的风格化小跑，没有声称达到真实动物的速度、步幅和地面速度一致性。

## 实际下载、采样与选择的模板

本轮通过 Rodin 现有绑定页面导出五组模板；并与此前已下载的 Run、Gallop 比较。没有重新生成模型或骨架。五组新模板的绑定矩阵与当前骨架最大差值为 0。

| Rodin 模板 | 原始四爪前后幅度 | 原始髋部起伏 | 选择依据 |
| --- | --- | --- | --- |
| Run | 0.716–0.884 m | 0.188 m | 前后肢成组腾跃，幅度过大，撤出持续追击 |
| Gallop | 0.373–0.707 m | 0.107 m | 不对称疾驰，首尾也需要处理，不用作本轮稳定小跑 |
| **Trot** | **0.452–0.487 m** | **0.073 m** | 对角肢落脚相位明确；选作基底，进一步缩步和压低起伏 |
| Loco Trot | 0.448–0.551 m | 0.133 m | 实际适配后的触地相位与 Trot 不同，起伏偏大，不仅凭名称选取 |
| Loco Run Ip | 0.331–0.683 m | 0.049 m | 多步片段、左右摆幅不对称，回收高度仍大，本轮未选 |
| Walk | 0.481–0.584 m | 0.045 m | 稳定但为步行节奏，不以单纯加速冒充奔跑 |
| Loco Walk L | 0.366–0.617 m | 0.031 m | 带转向偏移，不适合作为直线追击循环 |

模板测量保存在 `template-measurements.json`；原始数据在 `candidate-poses.npz` 与前轮 `stock-poses.npz`。

## 一手参考及本轮用途

下表区分实际动作数据、已查看的摄影序列、文档/论文及会议案例摘要。研究方法作为分析依据，不表示已在项目内训练神经网络、运行机器人动力学求解器，或安装整套第三方控制器。

| # | 一手来源 | 阅读范围与用途 |
| --- | --- | --- |
| 1 | [Hyper3D Rigging API](https://docs.hyper3d.ai/en/api-specification/rigging) | 官方绑定与模板目录；实际使用本角色同骨架导出数据 |
| 2 | [明尼苏达大学兽医学院 Gaits](https://vanat.ahc.umn.edu/gaits/) | 步态教学说明：区分 trot、pace、canter、两类 gallop；关注肢序，不能用示意动画推断躯干力学 |
| 3 | [Muybridge 犬小跑摄影序列，NGA 馆藏 705](https://www.nga.gov/artworks/221203-plate-number-705-dog-trotting-mastiff-dread) | 已查看正面/背面连续摄影：肢体交接与负重方向；图像为馆藏开放资源 |
| 4 | [VDH Dogs in Motion](https://www.vdh.de/en/dogs-in-motion/) | 大规模犬类运动研究背景；书附 400 余段影片需要书码，本轮没有声称已观看这些影片 |
| 5 | [耶拿大学研究发布](https://nachrichten.idw-online.de/2011/05/27/dogs-in-motion) | 犬类关节耦合与品种差异；避免只凭短腿外观臆造动作 |
| 6 | [AKC 犬构型与动作](https://www.akc.org/expert-advice/sports/basics-canine-conformation-anatomy/) | 对角节奏、前肢离地后后肢接续，以及前后视图检查 |
| 7 | [AKC German Shepherd](https://www.akc.org/dog-breeds/german-shepherd-dog/) | 犬类自由小跑的品种案例；不复制其长步幅到短躯干毛绒角色 |
| 8 | [AKC Miniature Pinscher](https://www.akc.org/expert-advice/lifestyle/fun-facts-miniature-pinscher/) | 高抬步属于特定品种表现，未将其作为疾风默认步态 |
| 9 | [RVC 河马运动研究](https://www.rvc.ac.uk/research/research-centres-and-facilities/structure-and-motion/news/rvc-research-discovers-hippos-ability-to-become-airborne) | 紧凑厚重动物的对角小跑与短腾空比较；未套用河马动作数据 |
| 10 | [RVC 疾驰外部功研究](https://www.rvc.ac.uk/research/research-centres-and-facilities/structure-and-motion/news/a-novel-method-of-measuring-external-mechanical-work-in-the-galloping-racehorse) | 疾驰与小跑的支撑、腾空差异，避免混淆两种机制 |
| 11 | [Mode-Adaptive Neural Networks，作者研究记录](https://www.research.ed.ac.uk/en/publications/mode-adaptive-neural-networks-for-quadruped-motion-control/) | 四足多模式运动与相位思路，作为动作选择依据；未训练模型 |
| 12 | [AI4Animation 作者代码](https://github.com/sebastianstarke/AI4Animation) | 四足数据与研究实现入口；本轮没有以其代码替换运行时 |
| 13 | [Disney/ETH DOC 论文](https://la.disneyresearch.com/wp-content/uploads/DOC_paper.pdf) | 不同比例及质量分布重定向的约束思路；未运行 DOC 控制器 |
| 14 | [UW Footskate Cleanup](https://research.cs.wisc.edu/graphics/Gallery/kovar.vol/Cleanup/) | 接触约束和平滑修正；注意逐帧独立 IK 会引起跳变。未采用论文中的腿长拉伸策略 |
| 15 | [Simple Two Joint IK，作者说明](https://www.theorangeduck.com/page/simple-two-joint) | 固定骨长、余弦定理、可达范围及弯曲平面；用于本轮离线适配 |
| 16 | [Epic Pose Warping](https://dev.epicgames.com/documentation/en-us/unreal-engine/pose-warping-in-unreal-engine) | 区分步幅、方向、坡面补偿；借鉴步幅控制概念，没有引入 Unreal 插件 |
| 17 | [Autodesk MotionBuilder Retargeting](https://help.autodesk.com/cloudhelp/2025/ENU/MotionBuilder-Reference/files/Character-Settings-Reference/GUID-877F937B-21C2-472F-AA43-0099DBF08B75.html) | 动作空间与关节空间的比例补偿，避免直接复制大动物步幅 |
| 18 | [Autodesk MotionMaker Quick Start](https://help.autodesk.com/cloudhelp/2026/ENU/Maya-MotionMaker/files/GUID-473B9D09-124C-4A5C-94F8-F3B4B89FAB18.html) | 官方预制运动生成流程说明；本轮未使用其生成服务 |
| 19 | [Autodesk MotionMaker FAQ](https://blogs.autodesk.com/media-and-entertainment/2025/10/15/ai-powered-motionmaker-for-animation-your-top-questions-answered/) | 四足骨架适配与重定向约束；没有将人形模板硬套四足 |
| 20 | [Cascadeur 2025.3](https://cascadeur.com/blog/view/cascadeur-2025-3-new-inbetweening-quadrupeds) | 四足姿态与中间帧工作流参考；本轮用 Blender 完成 |
| 21 | [Cascadeur 2026.1](https://cascadeur.com/blog/view/cascadeur-2026-1-new-renderer-ue-live-link) | 接触/相交清理的工具案例；没有宣称已运行其自动物理解算 |
| 22 | [PlayerMotion Quadruped Trot 说明](https://playermotion.games/animations/animal-core-quadruped/quadruped-trot-root-motion) | 厂商模板规格与对角肢说明；其骨架独立、下载收费，未购买或导入 |
| 23 | [Malbers Animal Controller General](https://malbersanimations.gitbook.io/animal-controller/main-components/manimal-controller/general) | 动画速度与位移参数分开；避免用改播放速度掩盖步幅问题 |
| 24 | [Malbers States](https://malbersanimations.gitbook.io/animal-controller/main-components/manimal-controller/states) | 动作状态与进入/退出逻辑参考；未替换已确认玩法状态机 |
| 25 | [GDC：The Flame in the Flood 四足动画](https://www.gdcvault.com/play/1023209/Animating-Quadruped-Characters-in-The) | 阅读会议摘要：刚性脊柱野猪与程序脊柱狼的不同处理；未声称完整观看讲座 |
| 26 | [GDC：On All Fours](https://www.gdcvault.com/play/1023433/On-All-Fours-Creating-Realistic) | 阅读会议摘要：四足长形占地与寻路；属于后续路径案例，本轮没有扩大到改追击路线 |

## 验证范围与结果

- Blender：120 Hz、完整 0.8 s 循环 97 个时刻，包含肘、膝及上肢，检查六种腿对。每顶点按最大链影响唯一分区，防止把同一片共享身体表面当成两条腿互穿。区域门槛从旧的 60% 降到 35%，前肢范围从 0.58 m 扩至 0.76 m，后肢从 0.63 m 扩至 0.86 m。未检出不同腿区三角面相交；共同躯干不纳入腿间测试。
- 最低采样爪底约 0.0066 m（游戏乘 0.46 后约 3 mm）。腾空期允许短暂离地。
- 人头相对 Head 的最大顶点误差约 0.00000057 m；骨长误差约 0.00000074 m。
- 真实导出的文件用 Three.js GLTFLoader + AnimationMixer 采样 193 次，33 条旋转目标均可绑定，循环首尾矩阵差约 1.25e-7。最终资源不含骨缩放与非根骨平移轨道。
- Web 实际录制三视角约 9 s、269 帧；查看接触页及连续帧。预览与游戏共用新 Run。
- 氮氮/鲁鲁/特特追击加载，首次碰撞逼近，开场定格复查运行错误为 0。玩法机制回归通过；构建通过，仍有现有大 bundle 提示。

离散采样、单独动作检查及桌面 Web 播放不能证明所有随机状态混合或真机情况下绝无穿插，也不能替代用户对动作风格的最终视觉验收。本轮是针对被指出问题的实际修正版，非“最高级品质已验收”声明。

## 复现

在本轮输出目录依次运行 `adapt_trot.py` → Blender MCP 执行 `bake_run.py` → `finalize_clip.py` → `check_export.mjs`。Blender MCP 可执行 `audit_run.py` 重做完整腿区采样。不要重新运行前轮 `optimize_stock.py` 覆盖本轮。
