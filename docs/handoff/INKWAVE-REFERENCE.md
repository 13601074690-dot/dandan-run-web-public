# INKWAVE / REA 参考路径（给 Kiro）

日期：2026-10-30  
用途：给 Kiro 提供 INKWAVE 的 UI / 交互参考入口。  
当前项目：`G:\氮氮快跑-Web`（v0.14.0，Three.js + TypeScript + Vite）

## 0. 先澄清两个概念

- **REA** 是 **Reverse Engineer Anything** 方法论/工具（GitHub `morluto/rea`，<https://rea.tools>），不是一个叫 REA 的游戏工程。
- **INKWAVE** 才是参考对象：一个 Three.js 浏览器游戏，之前的“REA 拆解”指按 REA 方法对它的 UI/交互做逆向拆解与复刻。
- 本参考**不参与**氮氮快跑的运行、构建或打包；不要把它复制进 `src/`、`public/`，也不要让 Vite 引用它。

## 1. 路径总表

| 用途 | 路径 | 说明 |
| --- | --- | --- |
| 主拆解文档 | `C:\Users\13601\Documents\Qoder\2026-10-24\03854fa0\docs\inkwave-ui-teardown.md` | 设计系统、组件、焦点/弹簧、墨浪转场、菜单/HUD 结构 |
| 原始采集源码 | `C:\Users\13601\Documents\Qoder\2026-10-24\03854fa0\analysis\inkwave` | 原站采集的 `src/`、`styles/`、`assets/`、截图与证据清单 |
| 可运行 UI 复刻 | `C:\Users\13601\Documents\Qoder\2026-10-24\03854fa0\replica` | 纯静态、无构建；保留并重写了 UI/交互层，玩法为 mock |
| 会话总说明 | `C:\Users\13601\Documents\Qoder\2026-10-24\03854fa0\README.md` | 复刻范围、运行方式、操作说明、已复刻屏幕清单 |
| 上游完整仓库 | `C:\Users\13601\AppData\Local\Temp\kiro-ref\inkwave` | 临时 clone，**可能被清理**；完整 `src/`、`styles/`、`assets/`、`vendor/` |
| 上游仓库地址 | <https://github.com/DevFrancois/inkwave> | MIT，Three.js r186，commit `2a32efe`（INKWAVE 1.0） |
| 当前项目内参考截图 | `G:\氮氮快跑-Web\tools\shots\ref-inkwave` | desktop/phone 的 title、menu、locker、settings，共 7 张 |

如果临时 clone 已不存在，重新获取：

```bash
git clone https://github.com/DevFrancois/inkwave.git
```

## 2. 推荐阅读顺序

1. `docs\inkwave-ui-teardown.md`：先看设计结论与证据链，不要直接抄代码。
2. `analysis\inkwave\EVIDENCE.md`：确认采集时间、文件与 SHA-256 清单。
3. `analysis\inkwave\styles\ui.css`、`hud.css`：设计令牌、组件、焦点环、HUD。
4. `analysis\inkwave\src\ui\menus.js`、`hud.js`、`menu-art.js`、`ui-icons.js`：菜单/设置/结算、HUD、墨浪转场与图标。
5. 运行 `replica`，对照截图看真实交互节奏。
6. 最后看 `G:\氮氮快跑-Web\tools\shots\ref-inkwave` 的桌面/手机截图。

主拆解文档里的关键文件对应关系：

```text
tokens / 组件      analysis\inkwave\styles\ui.css
HUD                analysis\inkwave\styles\hud.css
菜单与设置         analysis\inkwave\src\ui\menus.js
HUD 逻辑           analysis\inkwave\src\ui\hud.js
墨浪转场 / 奖项    analysis\inkwave\src\ui\menu-art.js
图标 / 武器 / Logo analysis\inkwave\src\ui\ui-icons.js
内容与武器配置     analysis\inkwave\src\config.js
中文层             analysis\inkwave\src\i18n.js
```

## 3. 可运行复刻

复刻是**纯静态站点，无构建步骤**。不要把 `replica` 当作 Vite 工程，也不要直接双击 `index.html`（使用 ES module + importmap，必须经 HTTP 提供）。

```bash
cd "C:\Users\13601\Documents\Qoder\2026-10-24\03854fa0\replica"
python -m http.server 8123
```

打开：<http://127.0.0.1:8123/>

如果 8123 被占用，换一个端口即可。可选参数：

- `?skipTitle`：跳过标题页直接进主菜单
- `?autostart`：直接开始

复刻范围只包括 UI/交互（标题、主菜单、对战准备、配装、设置、HUD、暂停、结算）；射击、涂地、物理、AI、联网、账号不在范围内，比赛由本地 mock 驱动。

## 4. 对当前氮氮快跑可参考什么

优先参考“设计语言与交互机制”，不是照搬具体屏幕：

- **统一空间尺度**：`--u = min(1vw, 1.7778vh)` 的 16:9 比例单位，使 UI 像贴在镜头前的贴纸，窗口缩放时整体比例不变。
- **“墨”作为唯一材质**：硬描边、厚投影、不规则墨滴、点阵半调玻璃、喷溅形遮罩、液体计量表；没有塑料渐变高光。
- **弹簧焦点系统**：焦点不是 outline，而是四条临界阻尼弹簧追逐目标框的白色墨环；控件有 hover 倾斜、按压回弹、点击点墨水涌入。
- **转场即玩法**：全屏 canvas 墨浪覆盖—换屏—退去的统一节奏，可用于标题/大厅/选角/结算的衔接参考。
- **DOM + CSS 覆盖 Three.js**：3D 只负责场景/角色/镜头，UI 全部是 DOM/CSS，动画只碰 `transform / opacity / CSS 变量`，不触发布局。
- **选角数值圆环**：v0.13.0 参考过的“带描边伪 3D 圆环 + 未来旋转武器/技能模型座”可继续从这里找空间关系与焦点反馈，但当前项目的圆环是重建版，**不是逐像素照搬**。

不建议参考/移植：

- 射击、涂地、网络、物理、AI、账号系统；
- 原站音效/音乐/3D 模型（采集时未取，复刻用合成音效与程序化几何体替代）；
- 任何与氮氮快跑冻结规则冲突的玩法、路线、生成、碰撞或曲率。

## 5. 边界与授权

- 上游仓库为 **MIT**（随仓库 `LICENSE`）；代码可参考/复用，但若复用原站品牌、角色、图片、字体等素材，仍需单独确认素材授权。
- 本参考只读：不要回写 `analysis\inkwave` 或 `replica`，不要覆盖原站采集证据。
- 不要把 INKWAVE 源码复制进氮氮快跑的 `src/`、`public/` 或构建入口；它是项目外参考。
- 氮氮快跑的玩法、路线、生成、碰撞、曲率以 `src/config/unity-rules.json` 为准；视觉改动需用户明确授权，不能因为“参考项目这样做”就擅自改。
- `C:\Users\13601\AppData\Local\Temp\kiro-ref\inkwave` 是临时目录，长期交接优先使用 `Documents\Qoder\2026-10-24\03854fa0\...` 下的稳定副本，或重新 clone。

## 6. 给 Kiro 的开场提示（可直接粘贴）

```text
请先读 G:\氮氮快跑-Web\docs\handoff\INKWAVE-REFERENCE.md。

INKWAVE 仅作为 UI/交互参考，不参与当前游戏运行：
- 拆解文档：C:\Users\13601\Documents\Qoder\2026-10-24\03854fa0\docs\inkwave-ui-teardown.md
- 原始采集源码：C:\Users\13601\Documents\Qoder\2026-10-24\03854fa0\analysis\inkwave
- 可运行复刻：C:\Users\13601\Documents\Qoder\2026-10-24\03854fa0\replica

不要复制进 src/public，不要让 Vite 打包；不要改氮氮快跑的玩法、路线、生成、碰撞、曲率或角色外形。
先复现当前 v0.14.0 并给出证据，再等我指定参考范围。
```

## 7. 来源记录

- INKWAVE 原站：<https://inkwave.teable.app/>（游戏 iframe `/game/index.html`，three.js r186 + 原生 ES Module）
- 采集日期：2026-10-24
- 上游仓库：<https://github.com/DevFrancois/inkwave>，commit `2a32efe`
- 证据清单：`C:\Users\13601\Documents\Qoder\2026-10-24\03854fa0\analysis\inkwave\EVIDENCE.md`
- 当前项目内参考截图：`G:\氮氮快跑-Web\tools\shots\ref-inkwave\`
