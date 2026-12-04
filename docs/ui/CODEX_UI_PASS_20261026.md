# 2026-10-26 Web UI 接管与验证记录

用户最新准则：严格还原原团结工程与最新确认。其他模型的 Web 实现只作迁移起点，不能作为玩法、资产、动作或3D视觉的验收基线。用户确认另一模型仍在修改非UI部分，并会避开UI文件。

## 本轮已实施

- 正式入口与纯UI预览共用 menu.css；纯UI默认大厅，与实际启动一致，标题保留为显式样例。修正加载层残留。
- 保留现有UI的纸面、深墨描边、黄/珊瑚红语言，仅用于本轮UI维护；这不构成对现有3D半调、描边、调色的批准。
- 大厅标题居中、底部操作栏桌面限宽；触控目标48/44px，辅助文字增大。
- 设置具备dialog语义、Tab循环、Escape关闭、焦点恢复、背景inert，短屏内部滚动。
- 菜单/结算键盘事件不传给全局游戏输入。减少动态时跳过JS动效；快速选角取消前一组动效。
- HUD改为稳定网格并适配最长测试值，短横屏分离属性栏/箭头、角色名/分页点。结算按钮具备焦点和可达性。
- 新增 src/types/three-compat.d.ts，补齐现有Three r186动态工厂成员的类型缺项；只含声明，不生成运行时代码，不更改动作算法。

## 验证与边界

- 类型检查及生产构建通过。主包约830kB（gzip约220kB），原有分包告警保留，未为消除告警改变运行架构。
- UI回归：17/17项通过；Chrome/SwiftShader、DPR1。
- 尺寸：430×932、390×844、360×800、320×568、1280×800、844×390、568×320。
- 真实流程：大厅/选角/设置→原Opening自然结束→HUD→自然障碍碰撞结算→重试→再次自然碰撞→返回大厅。没有强制gameOver或跳过开场。
- 最后短横屏CSS修正另在568×320、844×390通过间距断言；功能JS未变。
- 纯UI页是明确标记的模拟数据与CSS舞台，不能作为3D还原证据。无真实iPhone性能或视觉验收。
- 本轮基线内玩法文件9个、配置4个、资源15个；逐文件结果见 integrity-report.json。
- 已观察到非UI外部变化：src/render/character-assets.ts。这些变化由另一方写入，本轮保留，不能宣称整个共享工程哈希未变。

## 六项规范与工具

- Three.js：官方 mrdoob/three.js；现有three包0.186.1未升级。 https://github.com/mrdoob/three.js
- threejs-game-ui-designer：状态清单、优先级、触控、安全区、最长值和实际入口验证。 https://github.com/majidmanzarpour/threejs-game-skills/blob/main/skills/threejs-game-ui-designer/SKILL.md
- game-ui-design-workflow：采用既有UI迭代/规范维护路径，本轮不启动生图、Atlas或整套风格重做，不把草稿标为用户视觉批准。 https://github.com/guiguiyan930-source/game-ui-design-workflow/blob/main/skills/game-ui-workflow/SKILL.md
- gsap-skills：保留适合的CSS/WAAPI；落实可打断、清理、transform/opacity、减少动态规范。没有为调用skill强装GSAP运行库。 https://github.com/greensock/gsap-skills
- higgsfield-game-generation：读取官方历史入口与合并后的game-*规范，应用既有资产保留/范围控制/真实游戏QA。未执行生成、CLI登录、托管或发布。 https://github.com/higgsfield-ai/skills/blob/9db2e5b/higgsfield-game-generation/SKILL.md
- Blender skill + Blender MCP：本机规范已读，MCP连接确认5.2.2 LTS；本轮未编辑/导出模型、材质或动作。

## 严格还原待办

- 当前Web与原工程最新连续肩髋绑定及已批准跳滑资源不完全一致。必须建立差异清单，不能把现有GLB当成正确基线。
- 现有3D印刷半调、人物/建筑着色、镜头与开场必须逐项对照原工程；UI维护不代表这些结果已批准。
- 用户补充完整修改文档后归并；进入非UI修复前协调另一模型的写入归属。

## 重现

在 G:/氮氮快跑-Web 运行 npm run dev，访问 http://127.0.0.1:5176/。纯UI样例为 /ui.html，不能代替真实游戏入口。
本轮报告、源文件修改前副本与固定构建快照：G:/氮氮快跑/output/web-ui-polish-20261026/。
