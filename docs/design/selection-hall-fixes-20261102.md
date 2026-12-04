# 特特返回选角异常与大厅饮料机残片修复

2026-11-02，Web / Three.js 工程，基于当前 v0.15.4 工作区。

## 特特：开跑、返回大厅后再次选中会背对抽动

已按用户指出的路径复现：先以氮氮开跑，特特作为开场配角借用原大厅模型；开场结束后返回大厅，再选中特特。常规首次进入选角没有出现相同问题。

`OpeningDirector` 原来保存和恢复 `group.quaternion`。特特大厅根节点原本是 XYZ Euler `[0, -1.6917825505, 0]`。同一个四元数重新写回时，Three.js 将 Euler 规范化为 `[PI, -1.4498101030, PI]`，朝向数学上相同，但大厅选角每帧只调整 `rotation.y`。额外的 x/z 翻转使后续调向沿错误分支持续反馈，表现为背对和抽动。

修复仅修改 `src/game/opening.ts`：配角快照保存 `rotation.clone()`，正常释放及 `debugSeek` 恢复时采用 `rotation.copy()`。正常结束、取消与重新开始都经过同一释放函数。开场每帧的四元数姿态、表演、镜头时钟、材质与模型保持。没有在动作层增加朝向补丁。

实际复测 `tools/tete-select-fix-20261102/probe.mjs`：

| 项目 | 修复前 | 修复后 |
| --- | --- | --- |
| 返回后的根节点 Euler x/z | PI / PI | 0 / 0 |
| 选角稳定阶段最大相邻帧 yaw 变化 | 约 0.41494 rad（23.77°） | 约 2.73e-9 rad |
| 稳定阶段最大镜头调向误差 | 约 3.14133 rad | 约 1.79e-8 rad |
| 页面错误 | 0（视觉/状态错误） | 0 |

相同路径各采样 12 秒、720 帧，截图和原始数据在 `tools/tete-select-fix-20261102/before-return*` 与 `after-return*`。另检查 11 个跨越 ±90° 的朝向，Euler 恢复与原四元数相同，差异为 0。源码备份在同目录 `before/`。

已损坏的内存状态不能靠热更新补回历史值，使用完整刷新后的页面验证。

## 总裁厅连接口右侧：移除单个残缺饮料机

源实例为 `SM-H-Government-Office-CoffeeMachine-01-ATLASSC2.046`。它在源导出拼接口被裁成 113 个三角面，GLB 又按材质合并，不能直接删除整个网格或隐藏整种材质。

`src/render/hall-connector-props.ts` 按大厅根名称、`MI_Emission_ATLAS_000SC2` 材质、精确局部范围以及恰好 113 面的门槛识别；`src/render/halls.ts` 在模板加载后、整组放置前调用。只剔除此残片的索引，保留原位置、法线、UV 和其他属性。

开局、循环两个模板均从对应网格 1907 面变为 1794 面，残片为 113→0；每个模板其他四台完整机器均维持 143→143 面。30 个网格的所有属性逐值相同，其余索引原序保持。原始 `halls.glb` SHA256 保持 `029B63CF2BAAD8F0AAD170284CBDC13B3DF911E01D5D0A61F934A1299B438F23`。

证据：`output/hall-connector-vending-20261102/verification.json`、同入口机位 `entry-close-before.png` / `entry-close-after.png`。这些是使用真实大厅加载流程的独立检查场景；没有把无效的游戏追随补拍当作验证。另一入口前后截图字节相同。详见该目录 `README.md`。

## 验证范围

`npm run typecheck`、`npm run build`、`npm run test:menu` 均已通过；构建仍有既有大 chunk 提示。专项选角和大厅几何检查均通过。完整菜单回归覆盖选角切换、开跑、结算返回大厅、再次选角及设置持久化，重跑退出码为 0，日志为 `tools/tete-select-fix-20261102/menu-regression-retry.log`。首次在软件渲染首张截图时 30 秒超时；停止并发诊断渲染后重跑通过，首次日志仍保留供追溯。

这些检查不代表物理手机性能或商业视觉品质验收。玩法数值、路线与角色源模型不在本次修改范围。
