---
inclusion: always
---

# 氮氮快跑 Web 开发规则

当前项目是 G:/氮氮快跑-Web，Three.js + TypeScript + Vite，package.json 当前 v0.14.0。用户已明确转向 Web，禁止套用 G:/氮氮快跑 的旧 Unity AGENTS.md、安装器或技能作为当前开发规格；Unity目录仅是历史源资产/证据，不能回写。不要创建或要求 Unity Main 场景验证。

先读 docs/handoff/KIRO-HANDOFF.md、docs/migration/CURRENT_STATE.md，再按任务读 docs/migration/CODEX_HANDOFF.md、MIGRATION_CHANGELOG.md、docs/ui/UI_SPEC.md 和 docs/design/tete-feedback-20261030.md。按最新用户指令及明确覆盖关系判定历史方案。不得将旧版本记录当当前行为。

运行 npm run dev，正式入口 http://127.0.0.1:5176/；/ui.html 是复用界面的纯UI入口；web/ 不应误认作正式游戏主入口。规则冻结源 src/config/unity-rules.json 虽保留unity名称，实际为Web配置；不要据名字恢复Unity开发。未经具体任务授权不改变物理、路线、生成、碰撞、曲率或角色外形。

最新角色基线：特特原笑脸、新模型与2.25倍奔跑步频，禁止恢复被否决O嘴；三人默认菜单投掷是用户重新指定fast80，1.5倍播放；保留最新开场/窗外分镜与氮氮原回头及顶点色修复。不要用Unity时期的投掷否决覆盖Web的新选择。

当前工作区有大量未提交/未跟踪成果，禁止 git reset/clean 或以HEAD覆盖工作区。仅改任务相关文件，先记录差异和必要备份；研究脚本、作者.blend、VRM、资源JSON可能不可再生成，勿当缓存删除。不要同时让两个IDE写同一批文件。

验证按任务运行 typecheck、build 及相关 test:*；浏览器测试先开dev server，使用playwright-core和本机Chrome，测试期间不编辑源码以免HMR重置状态。分清本次实测与历史结果。自动检查不能代替用户视觉确认、物理iPhone性能/发热、授权与商业视觉验收。Codex聊天与MCP连接不会自动继承。
