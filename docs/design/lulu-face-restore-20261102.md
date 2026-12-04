# 鲁鲁脸部按主视图还原（v0.15.4）

2026-11-02。用户要求：「导入了使用 Tripo 新制作的鲁鲁模型，但是面部细节相较我给你的图片主视图还是差距非常大，你能否为我还原优化脸部建模，不限制你使用任何高级工具」；追加：「我不清楚现在是建模问题还是贴图问题，现在只要你完全还原我给你的图片人物面部。不用做任何表情」。本轮只做脸部外观，不做表情，不改物理、路线、生成、碰撞、曲率、骨架、动作和头套形状。

## 1. 结论：两个原因都有，主要是贴图

- **参照图**：用户的主视图是 Charakuru 项目 `work/candidates-8b061ff3/input/assets/three-view/51b44697-c5a2-4b31-b939-511e2eadc767.png`（与 `work/revision-compact/three-view-front.png` 逐像素相同）。按脖子最窄处切出头部，存为 `tools/kiro-lulu-face-20261102/mv/zhushitu-head.png`。
- **贴图**：Charakuru 的 AI 重贴参考 `work/retexture-references/head-front.png` 重画了一个人（眉更粗、眼更窄、发际线和胡子都不同），Tripo 再按这张图上色。原模型的脸因此不像主视图。
- **建模**：头部网格的轮廓与 `parts-corrected/head-front.png` 的剪影重合 98.4%，但五官位置与主视图不完全一致。用 MediaPipe 478 点比较（以模型自身贴图的渲染为几何参照，眼外角距 393 px）：主视图的眼睛整体高约 10 px、两眼更开（外角距 +6%，内角距 +22%），眉高约 25 px，鼻和嘴高约 20 px，五官中线偏右约 23 px。只换贴图时，主视图的眼睛会画到模型的眼皮上（原型 tA）。

## 2. 做法

全部在 `tools/kiro-lulu-face-20261102/` 完成；Blender 脚本只在内存里改，不保存 `character.blend`。

1. **对齐**：头部剪影相似变换（`fit_ref.py` → `mv/fitA`，IoU 0.93）再接五官相似变换（`feature_align.py` → `mv/alignB`，缩放 1.034、旋转 0.56°）。
2. **五官几何**（`geo_controls.py` → `geo/c2`，`deform_face.py` → `geo/deform-c2.npz`）：
   - 脸皮和牙齿按正面平面的薄板样条位移场移动，控制点是两眼（几何眼裂整体平移到主视图眼裂）、两眉、鼻（仿射）、内外唇（仿射），脸部边界固定；离正面越深的顶点权重越小，后脑和头套不动。
   - 眼球整体刚体平移（画面左眼 −19.4 / −13.7 px，右眼 +15.0 / −9.2 px，约 12–17 mm），保持球形。
   - 抬高后仍在镜片或镜框顶梁前面的脸皮沿视线往后推到其后 4 mm，推量在画面上平滑扩散（1,052 个顶点，最大 44 mm）。
   - 主视图中线偏右约 23 px，脸板按居中场平移（中心 22.7 px，脸部边界处为 0），网格不随它横移。
   - 结果：脸 5,047 个 Blender 顶点平均移动 7.2 mm、最大 45 mm；头套、镜框、镜片、发套、骨架、权重都没动。
3. **烘投影数据**（`bake_proj.py`，`KIRO_DEFORM` + `KIRO_TWO_SIDED=1` + `KIRO_HEAD_IGNORE_HAIR=1` → `geo/proj-c2e`）：正交正面相机下每个贴素的世界坐标和可见度。双面可见度：材质本来就是双面渲染，背向但看得见的面也要上色。烘脸皮时不把发套当遮挡体：发套下沿与脸皮间隙约 0，否则发套下的旧贴图会透出来。
4. **UV 重叠**：头部 UV 有 2,875 个贴素被两个三角面共用。`fix_overlap.py` 让共用贴素取正面真正看得见的那一面（`geo/proj-c2f`）。鼻翼根部有 10 个三角面与鼻尖共用贴素，而且两处都能从正面看见；`reuv.py` 把这 10 个面整体搬到贴图空白处（`geo/proj-c2g/reuv.json`）。不搬的话，鼻尖会出现暗三角，或者鼻孔阴影里出现亮三角。
5. **脸板**（`build_mv_plate.py` → `geo/plateC4`）：以主视图为主，主视图没覆盖的边缘用 head-front 投影垫底并做低频调色。画出来的镜框、镜片下沿和镜片反光会补掉，眼睛高光保留。镜片色保留在贴图里。鼻孔、唇线这类暗红皮肤只在脸部边界附近才按头套色排除。
6. **投影合成**（`proj_composite.py` → `geo/tL/head.jpg`、`hair.jpg`，4096 JPG q95）：按可见度羽化，脸部内区阈值放低到 0.02–0.10（鼻翼、眼睑、牙缝是斜面）。发套阈值也是 0.02–0.10。发套下沿与脸皮之间露出的一条头套缝也按脸板上色，只限正面 z-buffer 判定看得见的贴素，皮肤或头发色以外不上。
7. **写回 VRM**（`export_corners.py` → `geo/corners-c2.npz`，`patch_vrm.py`）：
   - 按「原位置 + UV」把 Blender 角对应到 VRM 顶点，改 Head 网格第 0 个图元 11,181 个顶点的 POSITION / NORMAL（法线取 Blender 形变后的角法线），其余顶点逐字节保留。
   - 为 10 个搬走的三角面复制 18 个顶点（JOINTS / WEIGHTS 原字节复制），改 UV 与索引。
   - 只替换 `head_textured`、`hair_textured` 两张贴图。
   - `Lulu Amber Lens` 去掉贴图，改纯色：线性 (0.80, 0.42, 0.08)，透明度 0.05，单面。原来是透明度 0.35 加贴图：主视图的镜片色已经在脸贴图里，3D 镜片只留一层很薄的琥珀色。glTF 颜色是线性值，按 sRGB 填写会发橄榄绿。
   - 骨骼、蒙皮、表情、LookAt、元数据与原文件相同（`vrm_summary.py` 对照）。

放弃的做法：把特特的外壳换给鲁鲁（火焰更短更圆，脸、胡子、护目镜、头发都要重新嫁接到特特的脸型上）；只换贴图不动几何（眼睛错位，tA）；把镜片色从贴图里去掉、全靠 3D 镜片上色（`build_mv_plate.py --detint`，透明混合做不出琥珀乘色，眼睛发灰发雾）；Poisson 融合去色（边界被镜框和头套带偏，整片发橙）。

## 3. 文件

- 运行资源：`public/assets/characters/lulu/avatar.vrm`，18,456,016 字节，SHA256 `b9fd61dd1af1d8a32d3c8ba2ba4db4be60d4dc769096bf4b1f2c7956bdf28980`。
- 原文件备份：`archive/lulu-face-v0.15.4-20261102/payload/before/avatar.vrm`（16,761,984 字节，SHA256 `f0fa6f76…d074e287`，与接入时记录一致）。
- 研究目录 `tools/kiro-lulu-face-20261102/`：脚本、投影数据、脸板、原型 VRM（`vrm/tA … tL.vrm`）和对照图都在这里，`review-lulu-face-v0154b.png` 是总对照。`.npy` / `.npz` 可以重新生成，但要走完第 2 节的流程；作者 Blend 在 Charakuru 项目里。
- 代码：没有改运行时代码。`tools/lulu-import-20261102/check.mjs` 的镜片透明度断言从 0.35 改为 0.05（原脚本备份在存档 `payload/before/check.mjs`）。

## 4. 验证（本次实测）

- `tsc -b`、`vite build`：退出 0（仍有原来的大 chunk 提示）。
- `node tools/lulu-import-20261102/check.mjs`：退出 0，页面错误 0。覆盖大厅、选角、开场、跑动、跳、二段跳、滑铲、换道、反复切人。运行前已把旧证据截图和报告复制到存档 `payload/before/lulu-import-evidence/`。
- 全量回归 `tools/kiro-run-regression.ps1 -Tag v0154`：结果见 `docs/migration/CURRENT_STATE.md` §2.0.14。
- Blender 正面、45°、侧面、背面渲染：后脑和头套背面没有投影漏色。游戏内选角（DPR 3 / 6）、大厅、开场近景和漫画定格截图都已逐张查看。
- 开场取景读的是眼骨中点，眼骨没动，所以取景不变。可见眼球上移约 8 mm，相对约 0.9 m 高的头部可以忽略。

## 5. 未完成 / 待确认

- **用户视觉签收**；物理 iPhone 上的观感与性能。
- 3D 护目镜没有改形状。主视图的镜片比 3D 镜片小、偏上，3D 镜片的下沿在脸颊上留一道很淡的边（透明度 0.05）。若要完全一致，需要改护目镜几何，属于另一项改动。
- 主视图只有正面。45° 与侧面靠模型几何和原贴图过渡，侧面轮廓是模型自己的。
- 不做表情（用户要求）。旧鲁鲁震惊脸本来就不用在新模型上，本轮不变。
- 主视图是写实真人脸。商用前需要确认肖像授权。

## 6. 回退

把 `archive/lulu-face-v0.15.4-20261102/payload/before/avatar.vrm` 复制回 `public/assets/characters/lulu/avatar.vrm`，`check.mjs` 用同目录的备份还原，版本号退回 0.15.3。重跑流程时，`proj_composite.py` 和 `patch_vrm.py` 的输入 VRM 必须是这份原文件：两者从原文件读取未投影区域的旧贴图和原始顶点。
