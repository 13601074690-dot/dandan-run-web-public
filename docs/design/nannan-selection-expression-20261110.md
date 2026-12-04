# 氮氮吐舌选角候选 · 2026-11-10

> **用户已明确否决本次结果。候选已经从 Web 撤下，两个被修改的运行源码文件逐字节恢复至本轮接入前备份；候选模块和运行资产移至独立输出目录 rejected-web-candidate，不再加载。下面仅为失败过程归档，禁止再次安装或视为批准结果。已实际花费 4 积分，停止任何新增生成/扣款。**

用户目标：以原视频侧拍表情和已认可的 P2 正面笑脸为基准，制作吐舌、轻微偏头和后仰的可替换选角表情。当前是已接入的可审查候选，**没有通过严格还原验收**。

## Hyper3D 导出与支出

- 真实 ChatAvatar 任务：<https://hyper3d.ai/workspace/imageto3d/82e7f80b-1d7e-4c1a-97d3-2e243f6acb7a>。
- 用户最后选择：2K 基础 2 积分 + Eye & Teeth 1 积分 + Expression BlendShapes 1 积分，合计 **4 积分**。已支付一次，钱包 36→32，预算用完；禁止重复支付或追加购买。
- 下载原包：`C:/Users/13601/Downloads/1794307547486.zip`。
- 归档：`G:/氮氮快跑/output/nannan-tongue-rodin-20261110/avatar-production/hyper3d-export-original.zip`。
- 包内三个 PNG 均为 2048×2048；FBX 提供基础面部、眼牙等组件、51 个命名表情控制（另有 Basis），没有 tongueOut 控制。
- FBX 没有自动连接可用贴图；Blender 中已按附带 demo.blend 的 face_template 修复颜色、法线和高光贴图路径。缺少独立眼部贴图的测试采用临时程序材质，不作为已还原资源。

## 为什么没有直接安装生成脸

实际导出面部的眉眼、鼻形、唇形和比例与 P2 明显不同。`avatar-actual-base-front.png`、`avatar-actual-smile-jaw-front.png` 是检查证据，不是批准预览。没有把这张生成脸用于正式替换。

当前 Web 候选保留原 VRM 的 P2 脸、眉眼鼻形、皮肤贴图及头套，使用 Blender 中另做的嘴部形变、舌体和口腔内衬。**当前可见候选不等同于“Hyper3D 原生 Avatar 已严格复刻”。** 完整 Hyper3D 网格/控制仍保存在独立 Blender 工程，可继续修形。

## 实现与恢复

- `src/render/nannan-selection-face.ts` 加载 `public/assets/characters/nannan/selection/face.json` 和 `mouth.glb`，在原脸上添加相对形变，复用原 MToon 皮肤材质。保留源分裂法线。
- Blender→Web 浮点误差曾使少量嘴部顶点漏配并形成尖刺；改为相邻网格单元内 3 微米容差匹配后已在实际页面复看。
- 新舌体有闭合体积和 512² Blender 烘焙颜色贴图；当前口腔内衬仍比较简化，不能视为最终口腔资产。
- `lulu-presentation.ts` 仅氮氮添加选角面部组件。头部变换在模型坐标轴中叠加：俯仰 -0.06、偏航 0.06、侧倾 0.09 弧度，随选角权重变化；每次同步先恢复原骨骼姿态，避免累积。
- `runner-visual.ts` 在选角使用相同 progress 驱动嘴部与头部；释放沿原 0.56 秒时钟恢复。返回大厅、reset、开跑会清零并隐藏新增口腔；原跑动 V11 吐舌模块没有修改。
- 未更换 `avatar.vrm`；SHA256 保持 `E1AE07607BBCEF8677054009546161AA0F232D07355C05D694645AB71678C189`。没有修改 Unity 生产资源、鲁鲁/特特模型、地图或跑局数值。

## 已做验证与仍有差距

- `npm run build`：TypeScript 与 Vite 构建通过；仍有已有的大包体提示。
- 实际浏览器：氮氮选角、切鲁鲁、返回大厅、重新选氮氮、点击开跑并进入正常跑局。保存实际截图，没有用二维生成图冒充 Web 结果。
- 大厅截图可见氮氮恢复原笑脸；跑局截图证明进入运行，但背面机位不能单独证明所有面部细节恢复，恢复同时依据上述明确的状态清零代码。
- 对比视频，舌根与唇的接触、舌面细节、口腔深度、嘴角笑纹和眼睑挤压仍有可见差距。单个侧拍不能唯一确定全部正面细节；没有声称逐像素、全细节或商业视觉已验收。
- 未做物理手机性能和竖屏视觉验收；没有发布到外部站点。

## 文件和查看

独立工程：`G:/氮氮快跑/output/nannan-tongue-rodin-20261110/avatar-production/NannanFace_Workspace.blend`。其中原角色、Hyper3D 组件、失败研究和当前候选分集合保存；失败研究已隐藏，禁止重新选用。

预览与检查：同目录 `review.html`、`web-selection-candidate.png`、`web-selection-reentered.png`、`web-switched-lulu.png`、`web-lobby-restored.png`、`web-run-check.png` 及 `p2-expression-candidate-*.png`。

查看步骤：运行 Web 开发服务 → <http://127.0.0.1:5176/?screen=lobby> → 选择角色 → 氮氮。当前候选用于用户审查，不得将本记录解释为用户已认可还原程度。
