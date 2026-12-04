# 分镜二：氮氮震惊脸第六轮、两侧推搡软体挤压与后仰跑参考（2026-11-25）

用户本轮三项任务：

1. 分镜二里氮氮的震惊脸，颜色、光泽与咧嘴笑脸一致，修复眉毛模糊。
2. 左右两人在镜头前推搡时，皮套挤压只是“共同削减部分”，要做真实的推搡挤压物理模拟。
3. 氮氮新增的“身体后仰、双臂后甩”跑姿很诡异：理解动作、找参考，用户确认细节后再重做。

三项都已接入。第三项先交付参考，用户确认方向二后重做。改动前的文件备份在 `archive/round-20261125-before/`（`SHA256SUMS.txt`，UTF-16 编码）。

## 1. 氮氮震惊脸第六轮

覆盖 11-14 / 11-15 的氮氮 `shock-v2` 贴图（第五轮）。鲁鲁、特特的震惊脸未改。

| 项 | 做法 |
|---|---|
| 表情 | 眼睛、O 嘴和下半脸细节取原视频 2.80 s 那一帧（视频路径与裁切框在 `tools/kiro-shock-face/r6_common.py`） |
| 肤色、光泽、鼻子、眉毛 | 取游戏内咧嘴笑脸的 2048² 高清采集，用薄板样条变形到震惊脸五官位置；脸外轮廓按笑脸布局固定，鼻子不变形 |
| 被兜帽挡住的眉毛 | 视频里人物左眉（画面右侧）被兜帽挡住，按脸中线镜像另一侧眉毛重建 |
| 配色 | 线性 RGB 逐通道乘性增益，`robust_field` 在几个模糊尺度间回退。否决：Lab 加性迁移（出橙线）、普通归一化模糊（下唇下方灰条） |
| 明暗 | refinedFaceMaterial 的卡通分阶按网格局部法线烘进贴图；随镜头变化的 25 % 边缘压暗放在运行时着色器里 |
| 贴花网格 | 256² 高度场，取自笑脸正面深度：闭合窄缝、边缘模糊、整体抬高 2 mm，鼻下挖空让原笑脸的鼻子露出来；挂在 `frame.head` 下。否决：复用 1,222,651 顶点的笑脸网格（唇缝和鼻孔出黑白噪点，挂载约 820 ms） |

结果：跑局实测贴花网格 42,504 顶点，挂载 10–18 ms，唇缝与鼻孔的噪点消失。

文件与重新生成：

- 运行时 `src/render/shock-face-decal.ts`，着色器缓存键 `nannan-shock-decal-rim-v1`；没有高度场时退回旧的逐网格路径。
- 资源 `public/assets/characters/faces/nannan-shock-v2.webp`（2048²）、`nannan-shock-height.bin`，以及 `shock-v2.json` 里的 `nannan.height`。
- 重新生成：dev server 开着时先 `node tools/kiro-shock-face/capture-nannan-hd.mjs`，再 `python tools/kiro-shock-face/build-nannan-r6.py`。MediaPipe 会往 stderr 打日志，PowerShell 里可能显示为错误，以脚本最后几行输出为准。
- **注意**：`tools/kiro-shock-face/build.py` 不带参数会重建三个人，并整条替换 `shock-v2.json` 里的氮氮条目（丢掉 `height`，贴图回到第五轮做法）；`build-nannan-video.py` 也会覆盖氮氮贴图。只重建鲁鲁、特特时用 `python tools/kiro-shock-face/build.py lulu,tete`。

证据（本次实测）：

- `output/shock-face-r6-20261125/board_task1_shock_face.jpg`，“之前”一列用的是 11-24 的原始采集。
- `verify.json`：桌面、手机各 4 个时刻，震惊贴花可见，无页面错误。
- `inrun-shock.png`：跑局被电刺击中；`inrun-shock-nodecal.png` 是同一帧隐藏贴花。两张图里兜帽左上都有一条细虚线，隐藏贴花后仍在，与震惊脸无关。

## 2. 两侧推搡：软体挤压

覆盖 `src/render/companion-soft-collision.ts` 的共享切平面和预设回弹曲线。该文件已无代码引用，保留未删。

- `src/render/companion-squash.ts`（`CompanionSquash`）：每个配角的兜帽是一个 642 粒子的二十面球壳 XPBD 软体，有形状匹配、接近不可压缩的体积约束、可拉伸的表皮、颈部弹簧和扭转弹簧，两人双向碰撞，步长 1/240 s。参数集中在 `SQUASH_PHYSICS`。
- 碰撞在屏幕平面里按轮廓做，并做透视校正。两颗头前后相差 10–25 cm，纯 3D 接触会让两人互相滑过、一个挡住另一个。
- 碰撞壳按真实兜帽外表面拟合（每个方向取 98 百分位半径），排除隐藏的驱动骨架。`reach` 为 1.0，尖刺和火焰不会被放大；脸部区域额外加刚度（`faceStiff`）。
- 稳定性：每步推量上限 0.016、两遍接触、相对速度上限 2.6、推搡窗口外持续跟踪头部速度。
- `src/game/opening.ts` 只给“意图”：`SCRAMBLE.shoves` 里的三次推，推人的一方变硬（`firm`）。位移和挤压形变都来自模拟。`PANIC.companionBolt`（镜头冲出）之后关掉接触，软体继续模拟，回弹自然停下。
- 形变写在两侧配角材质的顶点着色器里（接在 `curveWorldPosition` 计算之后，程序缓存键加 `|squash-v1`），`uSqActive` 为 0 时不起作用。

证据（本次实测）：

- `output/squash-20261125/board_task2_desktop.jpg`、`board_task2_mobile.jpg`、`pairs-desktop-v10.jpg`、`pairs-mobile-v10.jpg`。
- 三种配角组合（sel0 特特+鲁鲁、sel1 氮氮+特特、sel2 氮氮+鲁鲁）× 桌面 / 手机：原速 `shove-*.mp4`，1/3 慢放 `*-slow3x.mp4`，逐帧数据 `capture-sel{0,1,2}.json`。采集 `tools/kiro-squash/capture-shove.mjs`，编码 `tools/kiro-squash/encode.py`。
- 耗时（桌面无头 Chrome，不代表 iPhone）：推搡窗口内每帧模拟平均 1.5–2.1 ms，接触开始前后两三帧 6–10.6 ms；最大穿透 1–3 mm。

## 3. 后仰甩臂跑：按方向二重做

用户先看了参考板（`output/run-ref-20261125/board_task3_run_refs.jpg`，来源与看点在同目录 `README.md`），回复“按你说的来”，即采用建议：方向二（艾德式仰身跑），上身后仰约 25°、头再多仰 10–15°，手臂接近原长、垂在身后随步子甩，膝盖弯着的小快步。出现时机不变：与普通跑按约 5.8 s / 6.2 s 交替，兴奋时提前触发。

改动在 `src/render/nannan-noodle-run.ts` 的样式 `a`，参数集中在 `LEAN_BACK`；样式 `b`、`c` 未动。

- 上身：髋、腰、胸合计后仰 38°，髋→颈连线实测约 25°。每步轻微前后点头，骨盆与肩反向扭 7°，向支撑脚一侧摆 3°。
- 头：比上身再多仰约 10°，晚半拍点头。回头吐舌时头往前收 28°，不然转过去的脸会朝下藏进兜帽。
- 手臂：长度 1.14 倍（改前 1.93 倍）。上臂在身后 36°–88° 之间随步子甩（0 为下垂），甩到最后时向外张到 28°，背后跟拍才看得到。前臂晚一拍跟上，肘只往前弯、不反折，手腕跟着甩。
- 腿：与普通跑同相位（`stridePhase`，左脚最前时 sin = 1），步频随速度变化，切入切出时两条腿不会乱。大腿摆幅 −12°–36°，膝盖始终弯着，摆腿时最多再弯 50°；支撑时脚掌放平，摆腿时脚尖朝下。
- 落地：`src/render/lulu-presentation.ts` 的地面修正在样式 A 跑动时也把悬空的脚拉回地面（`groundLock`），再加每步最多 2.2 cm 的小跳（`hop`）。起跳、下滑时拉地立即停止。鲁鲁和样式 `b`、`c` 不受影响。

实测（`tools/kiro-run-ref/probe-current-run.mjs --tag=before|after` → `analyze_metrics.py`）：

| 量 | 改前（11-24 样式 A） | 改后 |
|---|---|---|
| 上身后仰（髋→颈） | 18° | 25° |
| 头相对上身 | 前折 12° | 后仰 10° |
| 手臂长度 | 1.93 倍 | 1.14 倍 |
| 手臂方向（0 为下垂，90 为水平向后） | 91°–119°，几乎不摆 | 35°–84°，随步子甩 |
| 两脚前后最大距离 | 0.74 m | 0.33 m |
| 步频（速度 16.5） | 每秒 5.3 步 | 每秒 6.6 步，与普通跑一致 |

回头吐舌期间露脸的帧数（`face_visibility.py`，按肤色像素粗估）：电脑 29/47 → 32/41，手机 31/46 → 30/46。

证据：

- 对比板 `output/run-ref-20261125/board_task3_run_after.jpg`。
- 对比视频（左改前、右改后）：`task3-run-compare.mp4`（侧面、后上方 3/4、局内跟拍、回头吐舌）、1/3 慢放 `task3-run-compare-slow3x.mp4`、手机 `task3-run-compare-mobile.mp4`；改后的切入切出、起跳、落地、下滑：`task3-run-after-transitions.mp4`。
- 采集 `tools/kiro-run-ref/capture-run-style.mjs --tag=before|after [--mobile]`，合成 `make_compare.py`。改前的两个源文件在 `archive/round-20261125-before/src/render/`。

## 4. 验证与未验收

本次实测（2026-11-25，本机无头 Chrome，dev server 5176）：第一、二项完成后和第三项重做后各跑一遍 `node node_modules/typescript/bin/tsc -b --pretty false`、`node node_modules/vite/bin/vite.js build`，以及 `tools/check-lobby-run.mjs`、`tools/test-gameplay.mjs`、`tools/test-shot1-opening.mjs`、`tools/test-run-gadgets.mjs`，都通过。

未验收：三项的用户视觉确认；物理 iPhone 的性能与发热（软体耗时只在桌面测过）。
