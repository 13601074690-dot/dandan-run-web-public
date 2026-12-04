# 疾风介绍画面候选（2026-11-10）

用户否决第一镜疾风定格时的红黑放射爆炸背景和强烈色阶、网点处理。要求沿用 Web 项目的 UI 风格完全换版，介绍追击者：画外窜入后弹性推近并有动态模糊，人物身后横向展开“疾风”介绍 UI，延长定格。用户先偏好奶油白底＋墨黑条，随后要求两版实机静帧，再决定最终配色。目前两版均为候选，未将用户选择视为已完成。

新增 `src/render/pursuer-intro.ts`，沿用项目 Ink Glass 的 KN Bobohei 字体、墨黑、奶油白、葡萄紫、警示黄和硬边错位阴影。A 为奶油底＋墨黑条；B 为深墨底＋紫条，通过 `introTheme=cream|dark` 预览。新字体文件仅补充“疾风追击者登场”七字，来自项目已有、OFL 许可的同一字体，不替换全局字体。

第一镜使用单独的介绍合成分支，模型走自然色 beauty pass，移除该镜旧的红黑爆炸与色阶网点。静态 UI 纹理位于真实人物轮廓后方；横竖屏分别排版，尺寸变化时依照 Three.js 规范销毁并重建纹理。场景、模型和材质源文件不覆盖。

原画外路径与腾空姿态保留。停留从 0.7 延长至 3 秒；先用阻尼弹簧驱动镜头向表演区域推近 0.75 米，带一次小幅超调回稳，速度驱动模糊在移动时出现并在静止后清除。0.28 秒后横向揭开名牌，文字本身不缩放拉伸。之后继续原三人反应，切镜与取消均清除介绍合成状态。

参考：Google 官方[弹簧参数与阻尼](https://developer.android.com/develop/ui/compose/animation/customize)，Three.js 官方[动态模糊示例](https://threejs.org/examples/webgpu_postprocessing_motion_blur.html)、[CanvasTexture](https://threejs.org/docs/pages/CanvasTexture.html)、[纹理尺寸生命周期](https://threejs.org/docs/pages/Texture.html)。弹簧与速度模糊是在本项目 WebGL 管线中实现的，不把 WebGPU 示例直接混入现有渲染器。

预览脚本 `tools/preview-pursuer-intro.mjs`，两种配色与真实横竖屏截图在 `output/pursuer-intro-20261110/review.html`。镜头、字体、字间距与色彩仍待用户视觉选择；不以构建或运行通过代替审美验收。
