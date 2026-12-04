# 特特：沙特熊奔跑与独立投掷

2026-10-29，Web v0.10.3。用户明确否决继续用氮氮奔跑和投掷驱动新特特，指定使用本机沙特熊动作源，并重新制作特特投掷。本轮只更新 Web 派生资源，不写回 Unity 或 Charakuru 主项目。

## 已接入的行为

- 默认 `/` 中特特改用 Charakuru 新模型，保留其脸、笑容、头套、比例、原纹理、UV、透明度和 MToon。原模型文件未覆盖。
- 奔跑采用用户目录 `C:/Users/13601/Downloads/沙特熊_3ds Max动作源文件8个_爱给网_aigei_com/沙特熊/fbx/ShaTeXiong_FightRun.fbx`；中性绑定参考为同目录 `ShaTeXiong.fbx`。使用已有 FBX，未尝试改写 Max 文件。只取动画，不导入熊的外形。
- 将 Biped 动作映射、校准并烘焙到特特自己的骨架：22 条 raw node 轨道，0.866667 秒循环，60 Hz / 53 帧；按短腿比例适配位移，关闭源动作的前进累积，游戏路线继续控制整体移动。播放速度随原跑局速度变化。
- 投掷直接在特特骨架上重新制作，未读取氮氮投掷曲线：低位持物、小幅蓄力、从头套下方侧前送出、随挥、回位。21 条轨道，1.4 秒循环，0.55 秒离手。手掌锚点位于 `handR` 本地 `(0, .022, 0)`；沿用原场景的目标和弹道参数，单独使用特特的新释放时钟。
- 开场进入奔跑阶段和正式跑局均使用新奔跑。跳跃、滑滚、受惊与选角姿态继续由原状态机映射到新模型；它们未在本轮重新创作。转换时以 0.12 秒混合姿态，并在 fallback 前恢复局部位置和缩放，避免叠加新奔跑的接地位移。
- 派生 VRM 仅调整 Body 的上半身肩肘权重。独立字节核验确认所有变化均在 `JOINTS_0` / `WEIGHTS_0`，其余 JSON、几何、UV、纹理、材质和春骨定义完全相同；下半身权重未变。原文件保留。

## 文件与运行方式

- 正式入口安装：`src/main.ts` → `installTeteMotion()`。
- 适配模块：`src/render/tete-motion.ts`，只为特特覆盖可见模型、奔跑、投掷与目标手骨锚点；原状态机保留，另外两人走原实现。
- 运行资产：`public/assets/characters/tete/{avatar.vrm,run.json,throw.json,support.json}`。
- VRM loader：`src/vendor/three-vrm.module.js`，保留上游版权；与当前 Three 共用同一依赖。
- 制作源、脚本与详细检查：`tools/tete-review/new-motion/`。`tete-bear-run.blend`、`throw-character.blend` 保存动作编辑源；`refine-run-vrm.mjs` 可再现正式 VRM 权重补丁。编辑源 Blend 保留原权重，最终权重以该脚本及正式 VRM 为准。
- `window.__teteMotion.info()` 用于诊断；`ensure()` 等待当前特特游戏模型载入。快速切换使用请求版本校验；同 ID 重设复用已有模型；销毁时释放 VRM。

## 本轮验证

- `npm run typecheck`、`npm run build` 通过。
- `node tools/tete-review/new-motion/verify-data.mjs`：两条新循环的局部位置首尾误差 0，最大旋转接缝小于 0.0006 rad；八个氮氮/鲁鲁原资源及冻结玩法文件哈希不变。
- `node tools/tete-review/new-motion/prepare-runtime-assets.mjs`：更新派生 VRM 哈希与全部支撑点权重；在旧支撑点集合之外补充新奔跑/投掷最低点。66 个训练姿态、64 个独立半间隔姿态中，支撑点与全网格最低高度差为 0。该检查为离散采样，不代表所有连续姿态均已验证。
- `node tools/tete-review/new-motion/test-formal.mjs`：正式页面连续 4 次投掷，间隔 1.4 秒，手持锚点距离误差 0；实际进入选角并返回后恢复投掷；六次角色设置无重复特特实例；开场交接进入新奔跑；13 / 17.5 / 22 速度样本均使用新奔跑，未调用额外接地抬高；键盘跳跃与滑滚均触发并恢复新奔跑；0 页面和着色器错误。
- 实际画面在 `G:/氮氮快跑/output/tete-bear-run-throw-20261029/`。录像来自默认 Web 页面的实际渲染帧，模拟时钟按 30 Hz 步进；为连续观察角色，录制时清除了障碍列表。录像不作为障碍通关、真机帧率或商业视觉验收依据。

## 仍需视觉确认的范围

本轮已完成指定的奔跑与投掷接入。角色大头、短肢体和肩袖原有折线仍保留；新增权重缓和弯曲，但没有重建拓扑。原跳滑映射及此前接地处理仍是后续可继续优化的动作。未经用户查看实际动态效果，不宣称动作已达到商业成片品质；也未验证物理 iPhone 的性能与发热。
