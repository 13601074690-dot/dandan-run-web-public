# 角色参考材质正式接入

用户授权：撤回整块身体重建后，将已认可材质应用到 Web 项目。只安装材质调整，保留原身体、比例、绑定和动作。腋下局部修复尚未完成。

已认可参考：`output/character-material-review-20261110/`，对应用户视频 `Desktop 2026.11.10 - 19.29.52.02.mp4`。

## 安装范围

- `src/render/character-reference-materials.ts`：从已认可预览移植皮肤 sRGB 对比压缩、氮氮非金属蓝色皮套、鲁鲁有限透射红色果冻皮套。
- `lulu-presentation.ts`：氮氮/鲁鲁正式菜单、选角和游戏呈现实例调用上述材质。沿用原有弯曲世界和脸部着色链。
- `tete-motion.ts`：只追加已认可的皮肤对比压缩，特特原绿色皮套保留。
- 鲁鲁头套与脸共用原图集：原脸着色通道剔除明确饱和红区，再用红区专用物理材质通道显示皮套。附加显示通道共享原网格、骨架、绑定矩阵和形变权重，不生成或替换身体几何。
- 保留原材质名称用于既有 AvatarInk 分类，保留轮廓效果；未修改全场景后处理。

## 明确撤回的内容

用户已否决整块身体重建。`output/shoulder-relax-review-20261110/` 中的 `Lulu_CleanT_ContinuousBody`、`Lulu_Armpit_JoinedShell`、修复 GLB/JSON 及肩关节位移均不得接入正式页面。当前 `src` 无这些候选的引用。独立肩腋页面已恢复原身体并标明修复未完成。

## 验证

- `npm run build` 通过（TypeScript + Vite）。保留现有打包体积提示，没有编译错误。
- `node tools/check-material-install-20261110.mjs` 通过：材质参数与认可预览一致，附加头套通道共享几何和绑定，原骨骼/权重未修改，物理材质保留弯曲世界着色。
- 三个原 VRM、原 `face-skin-tone.ts`、`runner-visual.ts`、`screenprint.ts` 的 SHA256 与材质调整前基线一致。
- 正式页面实际检查三人选角；鲁鲁完成开场、进入跑局、结算、重开、暂停、返回大厅。检查时浏览器 error 日志为空。
- 实际截图及检查结果：`output/material-install-20261110/`。`before/` 保留本次改动前的两个接入文件，`.diff` 仅记录本次增量。
- 该接入沿用正式场景灯光和后处理；不等同于与独立预览/原视频像素一致，也不代表真机性能或腋下穿模已验收。

查看：打开 `http://127.0.0.1:5176/?screen=lobby` → 选择角色 → 鲁鲁；可双向切换另外两人并开跑。
