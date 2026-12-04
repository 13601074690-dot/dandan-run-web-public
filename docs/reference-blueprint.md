# 原工程蓝本（单一事实来源）

来源：`G:/氮氮快跑`（团结引擎工程）。本文件固化"还原"所需的精确数据与参考影像，所有 Web 侧改动以此为准。最后审阅：2026-10-26（补充朝向映射实测与大厅标牌区实测）。

## 1. 主界面大厅（初始场景首帧）

### 1.1 NativeCornerLayout（`Assets/Art/NativeCorner/NativeHall.prefab` 与 `NativeHallMobile.prefab` 数值一致）

```
actorPositions(Unity 局部, 米)
  Nannan  (-25.011942, 0.011999,  0.245804)
  Lulu    (-24.323010, 0.011999, -1.336017)
  Tete    (-24.613008, 0.011999,  1.775032)
actorYaw   -60.806572 / -87.792060 / -104.792050
actorScale 1.75 / 1.75 / 1.75
actorPhase 0.42857143 / -0.071428575 / 0.9285714
cameraPosition (-19.264072, 1.754831, 0.516985)
cameraForward  (-0.9997426, 0.022687584, 0.000039607286)
cameraUp       (0.022687614, 0.9997411, 0.0017449409)
throwTarget    (-25.535748, 0.123838425, 10.583984)
horizontalFov  78.57881
```

Web 坐标：X 取反（镜像），Y/Z 不变。镜像后 Lulu 在画面左、Tete 在右，与参考图一致。

**朝向映射（实测钉死，勿回改）**：原生三段链表情 = 站位 Euler(0, actorYaw, 0) → 包装层 180°Y → 网格 120°xyz；GLB 烘焙后根节点为 −90° yaw。Web 侧最终验证映射为

```
rotation.y = −actorYaw(度)·π/180 + π/2
```

即 `-actorYaw + 90°`。实测依据：偏移扫描（`tools/tmp-yaw-fix.mjs`）、面部切片比对、6 次相位采样稳定测试，最终三人全部正对镜头且外摆角（−60.8°/−87.8°/−104.8°）与 `menu-current-2000.jpg` 一致；探针 `tools/tmp-lobby-check.mjs` 复验通过。曾经试过的 `−yawDeg`、`θ−90°` 均把角色转向背面，禁止回退。

**投掷目标落点（实测）**：镜像后 throwTarget = (+25.535748, 0.123838425, 10.583984)，位于竖屏取景右缘之外（NDC x≈3.72，2026-10-26 in-page 投影实测）。原生罐头均精确飞向该点（无散布）、到达即隐藏；Web 按用户决策 #3 在该点补溅漆+拟声词，同样处于画面右缘外。

### 1.2 MainMenuPresentation（`Assets/Scenes/Main.unity` 实例覆盖值）

```
menuActorScale 1.85          menuDisplayScaleMultiplier 0.8
useDeeperReferenceFraming 0  referenceLobbyRetreat 14
actorSpacing 2.4             luluDepthOffset 1.8   teteDepthOffset 1.2
propFlightDuration 0.65      propGravity 28
selectionDuration 0.7        blackoutDuration 0.4  overviewDuration 1.2
lobbyDistance 18  lobbyHeight 3.6  lobbyLateralOffset 3.8  lobbyFov 49.426353
closeDistance 3.4  selectionLateralOffset 2.5
overviewCamera (14,3.4,-3.3)  overviewFocus (-6,1.6,-3.6)
```

有 nativeLayout 时上述多数被覆盖：站位=actorPositions、镜头=cameraPosition/Rotation、
FOV=`VerticalFov(aspect)`，竖屏再走 `FitPortraitLobby`。`menuDisplayScaleMultiplier`
仅在无 nativeLayout 时生效。

### 1.3 演出逻辑（`MainMenuPresentation.cs` / `MenuActorPerformance`）

- 三人播 `NannanThrowLoop`（7 帧@30fps，0.233s），起始相位 `actorPhase[i]`。
- 释放相位 `ReferenceReleasePhase = 2/7`；每循环从 `R_Hand` 抛出池化道具，抛物线 0.65s 精确落向 `throwTarget`（无散布），自旋 (610,330,470)°/s，命中即隐藏（原生无命中特效；Web 决策 #3 在命中点补溅漆+拟声词）。
- 手持道具仅在相位 <2/7 或 ≥0.82 时显示。
- 点选后：0.7s 推镜；被选者 `CrossFadeInFixedTime("MenuHips"/"MenuRaise", 0.30s, 0)`（Lulu 用 MenuRaise），0.7s 内转身面向镜头；氮氮吐舌 mesh 在 pose 0.18s 后出现（弹性放大 1+2.2v³+1.2v²）。
- 未选中者保持原站位继续投掷；`ApplyCamera` 中选角机位：focus=actor+up*((1.45|1.6)*displayScale)，distance=(3.4|+0.8)*displayScale，fov 42。
- 开始游戏：黑屏 0.4s → 总览机位 1.2s → `LaunchSelected`（所选角色受惊逃跑接入跑酷，`OpeningSequence` startledDuration 1.05s，镜头 `OpeningCameraSequence.BeginReaction()`）。

### 1.4 墙面标牌（GLB 实测区域，Web 按此重绘）

导出的 `halls.glb`（`NativeHallMobile`）中墙面有四块平板四边形，材质名 `* Reference color calibration`，即当年用于校色的色板：
`_11` 蓝 (0.018,0.19,0.34)≈#24799e、`_13/_14` 琥珀 (0.58,0.24,0.015)≈#c88621、`_15` 墨色 (0.022,0.025,0.027)≈#292c2e；四块正好覆盖三处标牌区域：

```
菱形徽记区  z -1.82..0.38, y 1.52..3.74（蓝）
琥珀箭簇区  z  0.85..1.54, y 0.80..1.11（三枚 ">"）
字标条带区  z -2.88..0.91, y 0.82..1.09（BUOYANCY LAB 字标）
```

原生运行时由贴花着色器在色板上绘制图形（导出丢贴图），玩家看到的是图形而非色块（`menu-current-2000.jpg`/`unity-approved-reference.png` 均证）。Web 口径：`halls.ts` 加载时隐藏这四个色板网格；`lobby-stage.ts#createNativeWallDecal` 在上述精确区域用同色调重绘菱形徽记（双菱形+波浪线+上下三角）、"BUOYANCY LAB" 字标与三枚琥珀箭簇，贴到射线实测墙面（x≈27.55，decal x≈27.515）。大厅墙面本身是原生灰白板墙；右侧门洞与箱堆为原生几何（容器贴花板条箱），**不要**再引入玻璃栈道展位/独立标牌卡纸（已删除的臆造物）。

### 1.5 参考影像（对照验收）

- `output/approved-actions-20261025/menu-current-2000.jpg`：三人朝镜头、站位/机位基准（720×1280）。
- `output/approved-actions-20261025/menu-frames/00000..00239`：完整循环投掷序列。
- `output/character-original-restore/02-selection-0/1.png`：氮氮/鲁鲁原始选角特写（叉腰、吐舌、举道具）。
- `output/approved-integration/unity-approved-reference.png`：大厅内景（BUOYANCY LAB 标牌墙、售货机、门洞、黑色箱堆）。
- `output/approved-integration/unity-gameplay.png`：跑酷走廊原貌（白瓷砖、黑柜列、玻璃幕墙、透明障碍环）。

## 2. 地图（跑酷走廊）

- 模块来源：`Assets/Art/NativeCorner/NativeWideStraight/NativeCompleteAlcove/NativeWidenEntry/NativeNarrowExit`，道具节奏用 System.Random 种子还原（见 `src/render/corridor.ts`）。
- 大厅几何：`NativeHallMobile` / `NativeHallMatched`（`public/assets/architecture/halls.glb`，73 万三角面）。
- 原生视觉：白瓷砖地面、灰白墙板、右侧玻璃幕墙、左侧黑色行李柜/货架、顶部深色格栅与灯带、透明障碍环与塌方箱堆。参考图 `unity-gameplay.png`。

## 3. 角色与动作（Web 侧已导出）

- `public/assets/characters/*.glb`：menu 版含 `Nannan_ThrowLoop`(0.233s) + `Nannan_MenuHips`(0.999s)，Lulu 另有 `Nannan_MenuRaise`(0.999s)；gameplay 版含 Run/Jump/Roll/Prone/Rise/Land/Curl/Dive/ThrowIntro 等。
- 菜单模型导出高度归一到 1.0m；原工程显示高度 = 1.0 × actorScale(1.75) ≈ 1.75m（Web 现值即 1.75，保持）。
- 配色（Web `CHARACTERS`）：氮氮蓝、鲁鲁红（胡须+护目镜）、特特绿；与 `02-selection-1.png` 的"鲁鲁=红"一致。

## 4. 用户 2026-10-26 决策

1. 环境：**内容按原工程还原**，但**保留并加强现在的风格化质感**（用户认为当前颜色偏素，要更饱满、更够味）。角色始终保留黑色粗描边 + 漫画化。
2. 选角背板：**半幅涂鸦背板 + 四周露出高斯模糊大厅与两名队友**。
3. 命中：按原生 throwTarget 飞行（精确落点，竖屏取景右缘外，见 1.1 实测），命中处**溅漆 + 拟声词**。
4. 初始场景：**主界面首帧与完整开场过场（黑屏0.4s→总览1.2s→受惊逃跑→跟随）都要做**。