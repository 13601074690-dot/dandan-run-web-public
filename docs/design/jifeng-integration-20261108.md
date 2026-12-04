# 疾风追击者接入 · 2026-11-08

## 已确认行为

用户指定最终贴图 ZIP `C:/Users/13601/Downloads/0d9d1333-5177-4e9a-9363-0b6b427f4091.zip`，使用 Web 项目。疾风在按“开跑”后的第一分镜跃出并腾空定格。正常追击面向前进方向，从后面看见头套后背，上半身露在画面下方；首撞踉跄、震屏、停止向前穿过障碍并移向安全侧道。35 秒内第二次独立撞击进入扑倒、前爪按住、短促啃咬，整个人脸刚性、无血，随后显示结算。连续35秒无撞击退回正常距离。短暂无敌1.2秒，同一障碍去重；暂停使用既有模拟时钟门控。

## 资产来源与外观

源FBX为静态模型，500,982个顶点、1,000,000个三角面，没有骨架或动作，也没有Rodin卡通预览着色。通过当前模型Rodin页面实际切到“卡通”模式保存 `output/jifeng-integration-20261108/rodin-toon-reference.png`。新模型几何与先前修正人头权重的模型位置最大匹配差约8.94e-8米，直接迁移已验证绑定，避免再次自动绑骨改变脸部。

派生工作网格使用Decimate减到约95k面，人头12,070个唯一位置受保护。导出GLB含94,478三角面（Blender重新导入时剔除3个退化面），原2K贴图不重画。Web使用分层明暗、原色贴图、原法线贴图和薄描边，外观对照 `web-toon-front.png`。运行灯光与Rodin预览灯光不同，不能据此宣称逐像素相同。开场定格仍受到原漫画后处理调色影响。

## 动作与绑定

通过Rodin现有Canine动作模板导出Run、JumpRun、AttackAgressiveLegs、Eating、Eating2、Gallop、Idle等候选；最终选Run、JumpRun、AttackAgressiveLegs、Eating第50至125帧、Idle。保留模板节奏、骨骼方向和爪部朝向，在Blender MCP中采用两关节解析IK、摆动轨迹分离、后肢恢复站距、膝弯曲平面及落脚保护适配短身体与大毛绒爪。没有重新生成动作或消费Rodin生成额度。

人头为Head单骨刚性；颈口过渡、头发、狗头套、耳朵仍保持软权重。保留原有12个蒙皮影响。源权重压缩为4个影响会丢失最多约37%的权重质量，故Web补足JOINTS_1/2和WEIGHTS_1/2的GPU蒙皮，并撤销GLTFLoader对首4权重的独立归一化。表面和描边共享相同12权重着色。

踉跄和倒地来自用户已有 `Downloads/动作模板合集/Stumble Backwards.fbx` 与 `Shoulder Hit And Fall.fbx`。通过Blender采样世界姿态，以中性姿势规范坐标系重定向到三名角色原有41骨驱动；不直接复制不同绑定的局部四元数。踉跄截取早期失衡步，倒地截到稳定着地，进入和退出做旋转插值混合。可见VRM继续跟随原驱动，特特受击期间暂停自身跑步覆盖层，倒地时按实际模型表面贴地。

抓捕采用模板跃起、扑击和低头动作之间的姿态混合，根运动在接触窗口对齐选定角色。接触位置只在短窗口解算，之后保留模板低头起伏，不逐帧抵消头部动作。用户于2026-11-08明确确认采用“稍微侧移并靠近的抓捕机位”：镜头在抓捕开始后连续偏向跑道中间并靠近，避免背影完全遮挡双方。此机位已由现有 `GameApp.frameCapture()` 实现，本次确认保留当前实现，无需重新调整运行参数。开场后续分镜和正常跑动镜头继续沿用原设置。

Blender派生工程另有可直接预览的分层明暗材质、法线贴图和薄描边壳，以及独立灯光与机位；示例图为 `blender-toon-preview.png`。GLB导出脚本临时使用保留原贴图的PBR材质，导出后恢复Blender预览材质。Web在构建疾风对象时、加入场景之前转换到12权重卡通材质，不依赖glTF保存不通用的ShaderToRGB节点。

最后增加抓捕接触IK：沿用模板全身动作，在啃咬接触窗口将两只前爪适配到倒地角色的上半身两侧，保留脚掌朝向和原肘弯曲平面；避免把低头模板的落地爪掌直接放在角色身下。人头仍不增加软变形。

## 验证与限制

`node tools/test-jifeng.mjs` 检查5种箱型碰撞类别的首次停步、沿前方逐段检查安全侧道、向前恢复、同障碍去重、短暂无敌、第二次捕获、35秒边界和重置。倒塌箱继续使用原凸体碰撞路径，其返回结果也接入同一受击状态机。浏览器实际生成倒塌箱的首撞、侧移与恢复前进亦已通过。

`output/jifeng-integration-20261108/export-validation.json` 为实际导出GLB重新导入后的120Hz采样。Run、Leap、Pounce、Bite、Idle分别93/105/121/301/429次采样，四肢表面相交帧均0；Run最低爪部约2.79mm，其他动作约5mm，Leap原地部分约110.6mm，另由运行时附加跃起根高度。网格表面检测限定四肢主影响区域，不等于任意三角面或所有动作混合中的绝对无穿插。重新导入的人头24,261个含UV重复顶点全部Head权重1，最大权重误差0；原位置最大往返差约6.07微米。

浏览器以实际WebGL渲染、实际障碍、实际状态机检查；`?jifengReview`提供显式按钮复现，`&format=portrait`使用430×932画幅，仅用于3D竖屏取景检查。原生画面/录像通过该页“保存画面”“录制6秒”下载，避免将浏览器截图重建故障误判成渲染错误。真实移动设备性能和商业视觉品质仍需后续实机验收，不能以编译或网格采样替代。

## 主要技术资料

- [Hyper3D Rigging API / 原生动作模板](https://docs.hyper3d.ai/en/api-specification/rigging)
- [Three.js MeshToonMaterial](https://threejs.org/docs/pages/MeshToonMaterial.html)
- [Three.js AnimationAction](https://threejs.org/docs/pages/AnimationAction.html)
- [Three.js 官方蒙皮混合示例](https://threejs.org/examples/webgl_animation_skinning_blending.html)
- [Epic Motion Warping：接触目标与根运动窗口](https://dev.epicgames.com/documentation/unreal-engine/motion-warping-in-unreal-engine)
- [Epic Pose Warping](https://dev.epicgames.com/documentation/unreal-engine/pose-warping-in-unreal-engine)
- [Epic IK Rig Retargeting](https://dev.epicgames.com/documentation/en-us/unreal-engine/ik-rig-animation-retargeting-in-unreal-engine)
- [The Orange Duck：两关节解析IK](https://www.theorangeduck.com/page/simple-two-joint)
- [Ryan Juckett：解析两骨IK](https://www.ryanjuckett.com/analytic-two-bone-ik-in-2d/)
- [Blender Decimate实现：零权重边保护](https://raw.githubusercontent.com/blender/blender/main/source/blender/bmesh/tools/bmesh_decimate_collapse.cc)

采用其中的根运动对齐、规范坐标重定向、IK与姿态混合方法；项目运行时仍为Three.js，没有引入Unreal运行时。全部脚本与源数据位于本轮output目录；原ZIP、原Unity场景、源模型不覆盖。已有Web脏工作区不做整体还原。

最终浏览器复查：三名角色各自完成首撞与二次捕获，1.7秒时结算层仍隐藏，3.8秒之后显示；运行错误0。暂停冻结倒计时与距离、恢复后35秒安全跑动退回、原倒塌箱凸体首撞以及开场至跑动接续均已检查。疾风在普通追击时采取略偏内侧的追击线，以适配竖屏头套与四肢宽度；扑击时连续转到选定角色的实际侧向位置。
