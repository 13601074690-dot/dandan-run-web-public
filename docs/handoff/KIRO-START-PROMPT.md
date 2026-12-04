# 氮氮快跑 Web · Kiro 开发交接

请接手 **`G:\氮氮快跑-Web`**，继续优化现有项目。

## 项目概况

- 当前版本：**v0.14.0**。
- 技术栈：**Three.js + TypeScript + Vite**，原生 DOM/CSS 界面。
- 当前方向：**Web 游戏**。旧 `G:\氮氮快跑` 是 Unity 来源工程，不作为当前开发规范，也不要回写。
- 已有流程：加载 → 标题 → 大厅 → 选角 → 开场 → 跑局 → 暂停/恢复 → 结算 → 重试/大厅。

## 先读这些文档

1. `.kiro/steering/dandan-web.md`：开发约束。
2. `docs/handoff/KIRO-HANDOFF.md`：完整交接与模块导航。
3. `docs/migration/CURRENT_STATE.md`：最新状态。
4. 按任务查阅 `docs/ui/UI_SPEC.md`、`docs/design/tete-feedback-20261030.md`、`docs/migration/CODEX_HANDOFF.md`。

以最新用户要求和文档中的明确覆盖关系为准，不要把历史方案当成当前结果。

## 必须保留

- v0.14.0 标题涂鸦、字体、HUD、选角界面与屋面收边。
- 新特特模型与原笑脸、最新身体动作；不要恢复已否决的 O 嘴。
- 三人当前 fast80 投掷、最新开场与窗外分镜。
- 氮氮原回头、顶点色及动作打断修复。
- `src/config/unity-rules.json` 中冻结的玩法规则。文件名保留 unity 不代表继续 Unity 开发。

## 工作方式

- 当前工作区有大量**未提交、未跟踪的最新成果**，直接接手本地目录；不要用 Git HEAD 覆盖，不执行 `git reset --hard` 或 `git clean`。
- 只修改当前任务相关文件，保留必要备份；不擅自改变玩法、角色外形或删除模型、作者工程与证据。
- 先复现当前版本，再根据实际问题优化。首次报告工程状态、运行结果及有证据的优化建议，由我指定下一步重点。
- 后续明确任务后直接实施、验证并交付；涉及新的外形、骨架或外景显示取舍，先与我商讨。

## 启动与验证

```powershell
cd 'G:\氮氮快跑-Web'
# 仅在缺少依赖时安装
npm ci
npm run dev
```

- 游戏：`http://127.0.0.1:5176/`
- 纯 UI：`http://127.0.0.1:5176/ui.html`
- 检查：`npm run typecheck`、`npm run build`。
- 按改动选用：`test:menu`、`test:gameplay`、`test:coins`、`test:lanes`、`test:lobby`、`test:pause`、`test:hudfit`、`test:ui`，均通过 `npm run` 执行。

浏览器测试需要 dev 服务与本机 Chrome，测试期间不要编辑源码，避免 HMR 中断。交接时 typecheck 与 build 已通过，构建有大 chunk 警告；浏览器回归本次未重跑。

## 交付要求

说明改了什么、原因、实际验证结果及剩余问题。自动测试通过不代表用户视觉签收或真机性能达标；未验证的项目明确标注。Codex 聊天和 MCP 连接不会自动继承，需要工具时另行核对。
