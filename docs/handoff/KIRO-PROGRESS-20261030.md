# Kiro 进度记录 · 2026-10-30（重启前暂停点）

## 1. 已完成：接手、复现与低风险优化

### 代码改动（玩法、资源、模型、外观均未改）

| 文件 | 改动 | 证据 |
| --- | --- | --- |
| `src/render/runner-visual.ts` | `buildSkinAtlas` 的形态学闭运算由逐像素 O(半径) 嵌套循环改为滑动窗口（`boxRows` / `boxColumns`）。 | 离线对 5 张角色贴图（4×4096²、1×1024²）和 400 组随机掩码逐像素比对，结果完全一致；4096² 单张 1.3–2.1 s → 0.16–0.34 s。启动 CPU 采样里该函数 3,145 ms → 约 900 ms（含基础掩码与读像素）。 |
| `src/render/exterior-isolation.ts` | 小端机直接 `new Float32Array(bytes)`；半精度转换改为普通循环。数值相同。 | 该文件启动自耗时 481 ms → 179 ms。 |
| `vite.config.ts` | `sourcemap: 'hidden'`（仍生成 .map，但 JS 不再引用）；Three.js 与 `src/vendor/` 拆为 `vendor-three` chunk。 | 构建：`main` 298 kB（gzip 91 kB）+ `vendor-three` 829 kB（gzip 210 kB）；原 `main` 1,127 kB。`ui.html` 仍不加载 Three。vendor 仍超 500 kB 警告。 |

备份：`tools/kiro-backup-20261030/`（`runner-visual.ts.bak`、`exterior-isolation.ts.bak`、`vite.config.ts.bak`，均为改动前原文）。

已试并撤回：地图 GLB 提前预取。40 Mbps 限速下就绪时间 38.3 s 对 37.2 s，没有收益（瓶颈是总下载量，不是启动顺序），已完整还原，相关文件已删除。

未完成的验证：浏览器内逐角色 `aOutlineMask` 新旧对比脚本被中断，未跑完；离线逐像素等价已证明。

### 实测（本机，无头 Chrome + SwiftShader，非真机）

- `typecheck`、`build` 退出 0。8 项回归在当前代码上全部通过：`ui`、`hudfit`、`coins`、`lanes`、`lobby`、`gameplay`（批次内），`pause`（`PAUSE_TEST_OK heldDistance 39.6`）、`menu`（0 pageerror）单独重跑通过。日志 `tools/kiro-v014-*.log`。
  - 注意：`pause` / `menu` 在同时运行其它 SwiftShader 或 Blender 时会超时或读到 `blur 0px`，属于测试环境负载问题；回归必须独占 CPU 运行。
  - 既有 6 条 `PropertyBinding` 根轨道 warning 仍在（`GameplayTete.*`、`Nannan_Actions.*`）。
- 首屏前下载约 **134 MB / 48 个资源**：角色贴图 4 张 4096²（PNG 18.8 / 9.2 MB）、`animation-data.bin` 17.2 MB、`tete/avatar.vrm` 15.1 MB、`obstacles.json` 7.4 MB、障碍贴图 5×2048² PNG 约 22 MB、地图 GLB 19.7 MB。
- JS 堆 330–480 MB；跑局单帧约 1.3M 三角形、226 draw call（关闭 `info.autoReset` 统计）；1.5 km 跑局几何体 282→292、纹理 60→61，无泄漏迹象。
- 启动 CPU（加载完成前）剩余大头：Three 的 `onFirstUse`（着色器编译）约 2.3 s、`texSubImage2D`（大贴图上传）约 1.7 s。

## 2. 新任务的准备状态

- **INKWAVE 参考**：确认为 DevFrancois/inkwave（MIT，Three.js r186）。已在本机运行并截图：`tools/shots/ref-inkwave/`（desktop/phone 的 title、menu、locker、settings）。源码临时克隆在 `%TEMP%\kiro-ref\inkwave`（临时目录，可能被清理）。“REA” 仍未确认指什么。
- **skill**：`threejs-game-ui-designer`（majidmanzarpour/threejs-game-skills，MIT）已装到 `.kiro/skills/threejs-game-ui-designer/`。名为 `game-ui-design` 的 skill 没找到确切同名项，候选：gamedev-skills/awesome-gamedev-agent-skills 的 `game-ui-ux`。
- **Blender**：程序 `G:\Blender\blender.exe`（5.2.2 LTS）。用户自己开的实例 PID 91456 已加载 `blender_mcp.py` v1.8（协议 13），在 127.0.0.1:9876 监听；`tools/blender_bridge.py` 已能读场景、执行代码（当前打开 `G:\氮氮快跑\output\throw-leg-support-20261028\Nannan_Leg_Support_Study.blend`）。
  - **版本不匹配**：PyPI 最新 `blender-mcp` 2.0.0 期望插件协议 15，本机插件是 13。配置 Kiro MCP 时要么固定一个协议 13 的旧版服务端，要么升级 Blender 插件，二选一，待定。
  - `uv` / `uvx` 已装在 `C:\Users\13601\AppData\Roaming\Python\Python314\Scripts\`（未加入 PATH）；ffmpeg 来自 `imageio-ffmpeg`。
- **动作参考视频**：找到的两段新视频（`Downloads\Video Project 6.mp4`、`Videos\NVIDIA\Desktop\Desktop 2026.10.30 - 03.50.20.11.mp4`）都是总裁厅出口一段的跑局录屏，不是动作参考。联系表：`tools/shots/ref-motion/`。
- 当前界面截图：`tools/shots/kiro-audit/before-phone-*.png`（标题、大厅、三人选角）；桌面档未截。

## 3. 待用户回答

1. 动作参考视频的确切路径（受惊、跳起逃跑、大厅投掷各是哪段）？
2. “REA” 是指什么（另一个项目、工作室还是 INKWAVE 的某个界面）？INKWAVE 要参考的是哪一部分：深紫底 + 双色泼墨 logo + 圆角暗色面板 + 黄色主按钮这套系统，还是别的？
3. Blender MCP：升级插件到协议 15，还是保持插件不动、服务端固定旧版？

## 4. 新增的工具文件

- `tools/blender_bridge.py`：直接连 9876 的最小客户端（`info` / `exec <file>` / `code "<py>"`）。
- `tools/kiro-ui-audit.mjs`：标题 → 大厅 → 三人选角截图（`VP=phone|desktop`，参数为文件名前缀）。
- `tools/kiro-run-regression.ps1`：顺序跑 8 项回归，汇总写 `tools/kiro-regression-summary.txt`。

测试会覆盖 `tools/shots/` 下的通用截图（`test-*.png`、`menu-*.png`、`lobby-seq-*.png`、`run-hud-late.png`、`v0100-pause/`），带版本号的证据截图不受影响。未提交 Git、未推送。

## 5. v0.15 道具 / 选人道具盘 / 玻璃通道特效（2026-10-30 晚，本轮已完成，待用户视觉确认）
用户决定（最新，覆盖此前的“跳跃 / 翻滚示意数值”方案）：
- 三人投掷道具：氮氮 = 冰霜道具，鲁鲁 = 火焰道具（暂用普通占位模型），特特 = `G:\比特道具\…哨兵母巢收束.blend`（缩小、风格化、适配手持）。投掷道具自带辉光（参考 10/27 视频：橙色火、青色冰拖尾，大厅被落点光染色）。
- 落点在玻璃通道入口（`NATIVE_MENU.throwTarget`），手机画面外 34°。特效放在通往玻璃通道的过道口：手机画面右边缘露出一部分“拐角”即可；美式伪 3D 漫画、厚黑描边，加元素色光效。
- 晃动只晃 3D 画面，按钮不晃。
- 选人页两个圆框：所有角色都不再显示跳跃 / 翻滚数值。改成缓慢自转的道具模型（可略超出黑描边圆框），道具只做 2D 平面图层的黑描边轮廓（不是 3D 所有边描黑），下方换成道具名；点按弹出道具详情副窗口，弹出时背后变灰暗。特特 = 哨兵母巢 + 寻猎蜘蛛；鲁鲁 / 氮氮暂用普通占位模型。
- 资源仅学习交流、非商用，不再追问授权。之后继续：人物动作、镜头丝滑度、场景贴图与渲染优化。
已完成：
- 模型管线 `tools/props/build_props.py`（Blender 5.2.2 后台：烘焙姿态 → 归一化 → 焊接 + 有限融并 + Collapse 减面 → 只留 BaseColor/Emissive 小图 → `build/<key>.raw.glb`）+ `tools/optimize-glb.mjs`（meshopt + WebP）→ `public/assets/props/`：`tete-hive-closed.glb` 115 KB（4k 面）、`tete-hive.glb` 255 KB（8k）、`tete-spider.glb` 235 KB（8k）。对比脚本 `tools/props/lod_test.py`：源网格是上千块独立零件，2k 面会揉皱、体素重构 + 烘焙发糊，所以选保留原 UV 的减面。
- 空间探针 `tools/kiro-probe-fx-anchor.mjs`：特效锚点 (26.4, 2.85, 3.0) 在手机约 NDC (0.88, 0.28)、桌面约 (0.48, 0.53)，都在三人头顶上方。
- 本轮误触回退的研究脚本已按原文重建（`inspect_blend.py`、`kiro-probe-lobby-space.mjs`、`preview_sources.py`、`preview_hive_detail.py`、`lod_test.py`、`build_props.py`、`kiro-probe-fx-anchor.mjs`）；`kiro-probe-lobby-plan.mjs` 退回旧版，plan2 原文无法恢复，输出图 `plan2-*.png` 仍在。

### 5.1 特效与手持道具调参（fx1 → lfx2，prop1 → prop2）

备份：`tools/kiro-backup-20261030/fx1/`（首次接入后、调参前的 `lobby-fx.ts`、`lobby-impact-fx.ts`、`screenprint.ts`、`lobby-stage.ts`、`game-app.ts`、`main.ts`、`opening.ts`）。

| fx1 / prop1 看到的问题 | 改法 |
| --- | --- |
| 大爆炸占手机画面三分之一 | `burstScreen 0.46 × min(宽, burstBasis 0.44 × 高)`：手机约 189px、桌面约 182px |
| 小烟团连成一片在“沸腾” | 小冲击最多每 `smallHitGap` 0.15s 一次，光脉冲仍按每个罐计 |
| 冰烟团像灰雪球、看得出多面体 | 固定自发光 `PUFF_BASE`（冰 0.46 / 火 0.2 / 爆炸 0.22）+ 更亮的冰色阶；二十面体细分 1 → 2 |
| 特特爆炸 7 瓣糊成一块黄石头，吞掉“嘭!” | 9 瓣更小的爆团；拟声字板 `depthTest:false` 叠加层 |
| “冻住!”压在手机设置键下面 | 字顶 `wordTop 0.6`、字宽 `wordWidth 0.74`，锚点偏移 (-0.42, 0.1, -0.3) |
| 光溢出在大理石地面留白斑 | 溢光移到 `shadowK` 分层之后，屏幕混合 `1-(1-c)(1-light)`，上限 0.88，按亮度加权；`flashSmall 0.1` / `flashBig 0.5` |
| 手持 / 飞行道具在手机上只有 4–5 CSS px | `PROP_STYLE.size` 0.125 → 0.19m，光晕 0.44m，彗尾头宽 0.085m |
| 特特青柠光晕融进绿衣服 | 改琥珀 `0xffc24a` |

### 5.2 选人页道具盘与技能详情（props1 → props4）

备份：`tools/kiro-backup-20261030/discs/`（改盘前的 `menu.ts`、`ink.css`、`test-menu.mjs`、ui-preview `main.ts`、`style.css`）；`discs2/`（取景 / 火苗 / 注入改动前的 `prop-badges.ts`、`prop-models.ts`、`lobby-fx.ts`、`menu.ts`、`ink.css`、`game-app.ts`、ui-preview `main.ts`、字体子集与字表）。

- 实现：`src/ui/prop-badges.ts`（离屏 WebGL 转台 + 平面墨描边）、`src/ui/prop-turntables.ts`（无 three.js 的接口与 `GlyphTurntables` 替身）、`menu.ts` 的 `button.ink-prop` 与 `#prop-sheet`、`ink.css` 的 `.ink-prop*` / PROP SHEET 段、`config/lobby-fx.ts` 的 `CHARACTER_PROPS` / `BADGE_STYLE`。
- props1 发现：道具都缩在圈里（按包围盒取景，扁平的母巢和蜘蛛尤其小）；火种上方有两圈虚线小圆。
  - 取景改成顶点透视投影：≤2400 个顶点 × 一圈 20 个角度，最宽姿态 = 圆环 × `overhang 1.18`，中心上抬 `lift 0.07`（详情页 1.12 / 0.04）；圆环 / 画布比例运行时从布局读；画布 1.3 → 1.5 倍圆环（详情页 200 → 224px）。悬停时模型随圆环一起放大。
  - 虚线小圆的根因：`flameProfile()` 在 65% 高处就闭合，余下一根零宽“针”，描边把它的抗锯齿杂点膨胀成 16 点小圈。轮廓改为在高度内两端闭合；火焰罐火苗 0.36 → 0.30；火种改为四条火舌的小火堆。
- 纯 UI 合约：`menu.ts` 直接 import `prop-badges.ts` 会把 three.js 带进 `/ui.html`，`test:ui` 的 `canvas:false` 也会失败。现在 `GameApp` 注入 `PropBadgeRenderer`，`/ui.html` 用 `GlyphTurntables`，模型画布只在有真实转台时才插进 DOM。构建确认 `ui.html` 只引用 `ui-*.js` + `menu-*.js`，`menu` chunk 不含 `vendor-three`。
- 首次进入选人页的卡顿（`kiro-probe-select-hitch.mjs`、`kiro-probe-select-profile.mjs`）：转台的 `getContext` 在点击里同步执行，SwiftShader 下 1.3s，`.seeking` 晚到 767ms，`test:menu` 的 `waitSeek` 因此超时。新增 `warm()`：大厅空闲时（`requestIdleCallback`，超时 2.5s）建上下文、`compileAsync` 编译程序、`initTexture` 上传贴图。之后 `enterSelect` 43ms（原 1,340ms），`.seeking` 52ms 出现。
  - **仍在的卡顿**：主渲染器首次画选人页时 `onFirstUse` 编译着色器约 2.3s（SwiftShader）。推测是既有问题（选人页材质第一次被画时才编译），但没有用 v0.14 代码复测。留给“镜头丝滑度”任务：大厅空闲时用主渲染器 `compileAsync` 预编译选人页首次用到的材质。
- `test:menu` 的标题毛玻璃竞态：标题页 10s 后自动进入低功耗海报，SwiftShader 在 `ready` 后会卡主线程数秒，测试读到的是 idle 态（`backdrop-filter: none` → 0px）。实测 `idleAtRead: true`。测试改为在任何 `await` 之前读，并按当前状态读同一条 `--title-frost`（活页面读 `.start-blur`，idle 读 `#scene`）。
- `tools/kiro-run-regression.ps1` 新增 `-Tag`（日志 `tools/kiro-<tag>-<name>.log`）与 `-Only`。
- 字体子集：712 字（582 CJK，新增 93），103,264 B；新文案所在文件缺字 0。

### 5.3 本轮验证（2026-10-30 20:10，本机无头 Chrome + SwiftShader）

- `tsc -b`、`vite build` 退出 0；`main` 330.27 kB + `vendor-three` 837.08 kB；`ui.html` / `menu` chunk 不引用 three。
- 8 项回归一次批量 EXIT=0、0 pageerror：`tools/kiro-v015e-*.log`，汇总 `tools/kiro-regression-summary.txt`。第一次批量里 `ui`（DOM 有 canvas）和 `menu`（标题毛玻璃竞态、首次进入选人页卡顿）失败，修完后整批重跑通过。
- `props4`：两档设备三人六盘就绪，详情交互全过，0 错误。
- 本轮新增工具：`tools/kiro-crop.py`（截图局部放大拼图）、`tools/kiro-probe-title-frost.mjs`（标题毛玻璃 / idle 时间线）、`tools/kiro-probe-select-hitch.mjs`（选人页类变化与长任务）、`tools/kiro-probe-select-profile.mjs`（CDP CPU 剖析，按函数统计包含时间）。
- 仍待用户：视觉确认（见 CURRENT_STATE §5 第 6 条）；真机。
- 下一步（用户已排期）：参考 10/27 视频的皮克斯式动作（氮氮、特特）→ 镜头丝滑度（先处理选人页首次着色器编译卡顿）→ 场景贴图、光照与渲染 → Blender MCP。

## 6. 第二轮反馈（2026-10-31 凌晨）

用户反馈原文要点：详情页去掉“知道了”换右上角圆形叉；特特爆炸缺紫色腐蚀污渍并配“吼~~~!!”，火焰弹字幕改“我的浮木**!!”；预加载可以更长；“镜头丝滑度”指选角开跑后的开场；开场分镜按皮克斯顿挫节奏重做（总裁厅视角后：厅内动态模糊快推到脸部近特写 → 快速小幅抬头点头（被吓）→ 怔住 → 震惊脸（嘴微张、眼睛瞪大、瞳孔缩小）→ 快速拉远一点特写慌乱动作，机位固定只转头跟随 → 跑进主跑道切窗外）；用高级动作工具 / 成熟预设做 Q 版大头小身的惊慌逃跑（夸张跳起、蓄力拉伸后冲出，或手忙脚乱的 S 型缓冲跑），参考小黄人；特特投掷像砸地，要抬高往高处扔、右手往回收；三人收紧、略左移、三角站位、切人镜头走弧线；场景贴图以后再做；先连上 Blender MCP。补充：现有镜头和动作都是按用户以前的描述做的，但生硬，需要优化甚至重做；`C:\Users\13601\Downloads\Video Project 5.mp4` 是循环投掷参考。

已完成：
- 详情页关闭键（`props5` 两档设备、Esc 与点叉两种关闭都验证）。
- Blender MCP：后台 Blender 桥 `G:\Blender\blender.exe --online-mode --addons bl_ext.user_default.mcp --command blender_mcp --host localhost --port 9876`（不打开任何 .blend，不碰用户 PID 91456 的实例）；Blender Lab 服务端 `C:\blender_mcp\mcp` 经 `tools/blender_mcp_client.py` 实测 26 个工具、`execute_blender_code` 返回 `5.2.2 LTS True 3`。Kiro 的 `~/.kiro/settings/mcp.json` 被权限规则禁止写入，需要用户自己粘贴配置。
- 预热：见 CHANGELOG v0.15.0 §6b。备份 `tools/kiro-backup-20261030/r3-close/`。
- 参考视频：`Video Project 5.mp4` 161 帧 / 5.36s，联系表 `tools/shots/ref-motion/vp5-sheet.png`（鲁鲁、氮氮在 BUOYANCY LAB 大厅循环侧投，罐子高弧线飞向右侧画外）。`G:\NVIDIA\Desktop\Desktop 2026.10.27 - 12.55.59.02.mp4` 是同一段的屏幕录制。

待用户确认后再做：特特紫色腐蚀特效与新字幕、开场分镜重做、惊慌逃跑动作、特特投掷姿势、三人站位与切人弧线。动作工具调研：本机 RTX 4070 Laptop 8GB、内存 15.6GB；NVIDIA Kimodo 本地需约 17GB 显存（文本编码器可放 CPU，需 HuggingFace 申请 LLaMA-3-8B）；腾讯 HY-Motion 1.0 官方最低 24–26GB 显存，本机跑不动；Quaternius Universal Animation Library 1+2（CC0，250+ 段）可直接下载。

补充调查（2026-10-31，只读探针，未改源码）：
- **脸部能力**（`tools/kiro-probe-face-morphs.mjs` → `tools/kiro-face-morphs.log`）：氮氮、鲁鲁、特特的 GLB 都没有 morph target，脸是单一 Tripo 材质贴图里的照片脸；特特 VRM 虽列出 `surprised / oh / aa` 等 18 个预设，但全部没有绑定（无 morph、无贴图/材质绑定），且特特戴墨镜，眼睛与瞳孔不可见。“嘴微张、瞪眼、瞳孔缩小”只能靠贴图换脸、漫画叠层或新增几何来做；新增嘴部几何 + O 嘴是 v0.10.4 被否决的方案。
- **特特投掷量化**（`tools/kiro-probe-throw-bones.mjs` → `tools/kiro-throw-bones.log`，大厅 fast80 一个周期 24 步）：头套顶约 1.68–1.71 m。氮氮右手高度 0.57–0.82 m、鲁鲁 0.51–0.81 m；特特右手只有 0.36–0.69 m，比它重定向来源骨架的右手（0.57–0.82 m）低约 0.13–0.21 m。出手后右手落到身前 0.36–0.46 m（约胯部）停留近半个周期，这是“像砸地”的原因；蓄力段右手向身体右侧外展约 0.42 m。
- **REA**：`docs/handoff/INKWAVE-REFERENCE.md` 已说明 REA 是 Reverse Engineer Anything 逆向工具/方法，之前的“REA 拆解”指用它拆 INKWAVE 的 UI；本轮任务不需要安装它。
- **站位示意**：Kiro 会话 artifact “三人站位方案（俯视示意）”，方案 A 氮氮在前、方案 B 氮氮在后，间距 1.56 → 1.25 m、整体左移 0.35 m、前后错开 0.9 m。

## 7. 第二轮实施（2026-10-31，用户已全权交给 Kiro 决定）

用户最终回答：火焰字幕的 `**` 用马赛克糊住（恶搞）；腐蚀色暗褐紫、不突兀；站位方案 A；去掉三人远景停顿；“抬头点头”理解正确；选氮氮时另两人从镜头两侧离开，选鲁鲁/特特时另两人同侧远离镜头跑开、只露一点背影；三人同一分镜；震惊脸参考 p1/p2 氮氮、p3/p4 鲁鲁、p5 特特（特特为龇牙惊恐，不是 O 嘴；此为用户新指令，覆盖“特特只用原笑脸”的旧限制，但仍不恢复 v0.10.4 O 嘴）；尝试云端 Kimodo；Mixamo 合集在 `C:\Users\13601\Downloads\动作模板合集`；特特问题是不投掷的左手悬在外面、道具从身后投出、整体像砸地。参考图已从 `%TEMP%\ScreenShot_2026-10-31_02*.png` 复制到 `tools/shots/face-ref/src-*.png`。

已完成（均有探针截图）：
- **拟声字/腐蚀**：`ELEMENT_WORDS` 支持 `\n` 换行、`[..]` 马赛克、`{..}` 小字；火焰 `我的浮木\n[哔哔]!!`（哔哔被像素化成马赛克贴条）、特特 `吼{～～～}!!`（挤出色改为腐蚀紫）。`CORROSION`（`config/lobby-fx.ts`）+ `lobby-impact-fx.ts` 的 Goo 池：大爆炸在通道口左下贴暗褐紫泼溅（主斑+4 卫星+3 下流滴+5 气泡+2 缕腐蚀烟），2.0 s 停留 + 0.6 s 淡出；飞溅团随爆炸甩出，小落点 45% 概率甩小团。字库子集 718 字 104,164 B。探针 `tools/kiro-probe-goo.mjs`（goo2：两档设备 0 错误）。备份 `tools/kiro-backup-20261030/r4-fx/`。
- **特特投掷 v2**：`tools/kiro-tete-throw-edit.mjs` 在原 fast80 重定向上只改特特骨骼（躯干侧弯保留 30%、出手扭转/后仰/提胯、右锁骨上耸、右/左臂两骨 IK），节奏与出手相位不变。右手全程 0.24–0.43 m（原 0.36–0.69 但最低落到胯部），出手点在头套正前方下巴高度、z 0.435，随后继续上扬再收回胸前；左手收在胸前 x 0.09–0.16（原外悬 0.30）。已安装到 `public/assets/characters/tete/throw.json`，原文件备份 `tools/kiro-backup-20261030/r4-throw/throw.json`（与 `tools/tete-review/fast80-20261030/throw.json` 同哈希）。分析工具 `kiro-tete-throw-fk.mjs`、`kiro-tete-hood-profile.mjs`。
- **三角站位 + 弧线切人**：`NATIVE_MENU.actors[].position` 改为方案 A（氮氮 24.2/−0.104，鲁鲁 25.1/−1.354，特特 25.1/1.146；间距 1.25、整体左移 0.35、前后 0.9），原坐标保留为 `sourcePosition`，大厅镜头仍按原布局取景（所以画面上三人更紧、更靠左）。选人镜头 `shots[].yawDeg` 0/−16/16，切人时 `run-camera.ts` 绕三角质心后方 0.6 m 的枢轴做极坐标插值 + 中段外摆/抬升（实测偏离弦线 0.47 m / 1.40 m）。探针 `tools/kiro-probe-staging.mjs`。备份 `tools/kiro-backup-20261030/r4-staging/`。
- **Kimodo 云端**：官方 Space `nvidia-kimodo.hf.space`（L40S，单次 5 分钟会话，免费）。`tools/kiro-kimodo-gen.mjs <name> "<prompt>"` 自动 Start Demo → 改提示词 → Generate → 导出 BVH；已得 `tools/motion-src/kimodo/{panic1,sprintA,zigzagB,frightC}.bvh`（SOMA 骨架、30 fps、6 s）。`tools/kiro-bvh.mjs` 解析（位置通道为绝对值）+ 火柴人联系表。

开场分镜重做、惊慌逃跑动作、配角退场已完成；震惊脸做到可用，剩余细化暂停。见 §8。

## 8. 第二轮收尾：动作完成、表情暂停、角色基线存档（2026-10-31 深夜 → 11-01 凌晨）

用户在本轮的指令（按时间）：“先完成所有的动作相关任务，之后再修改表情”；“鲁鲁和氮氮的震惊表情嘴部略微上调，且注意要删除原表情的嘴部。特特震惊嘴部不要张开那么大，微张开”；“特特可以嘴惊恐地向下咧嘴，咧开幅度不大，注意整个嘴部是向下向后弯曲”；“因为后续氮氮和鲁鲁要更改精细化人物模型，请你完成任务后保存现有的人物动作骨架以及表情，存好并写好详细说明”；最后：“确认是否现在任务只差改表情？若是，则停下并保存进度，写好所有修改记录至最新一版文档，整理好项目。”

**结论：动作相关任务全部完成并验证；只剩表情细化（见 §8.4）。已按指令停下。**

### 8.1 开场分镜与惊慌逃跑（已完成）

- **表演资源**：`tools/kiro-panic-author.mjs`（+ `tools/kiro-pose-lib.mjs`）在原生氮氮骨架上手工关键姿态 + 程序层制作“受惊 → 怔住 → 蓄力跳转身 → 手忙脚乱 S 形冲出”，烘焙为 `public/assets/characters/panic/shared.json`（3.733 s，60 fps，43 根骨骼）。三人逐人烘焙的结果字节相同，所以合并成一份，`src/config/opening-panic.json → clipFiles` 映射三人。镜头 / 路线共用的曲线（转身 yaw、前进 travel、S 形 sway、挤压拉伸 stretch、空中权重 air、震惊脸 face）也写在这个 JSON 里，由 `src/config/opening-panic.ts` 读取。放弃的方案：Kimodo 云端生成重定向（太平静）、Mixamo FBX（未转换）、逐人烘焙（字节相同）。
- **节拍**（开场 launch 计时，秒）：快推 0–0.30（动态模糊）→ 受惊抬头点头 0.36–0.53 → 怔住 0.54–1.04 → 快拉 1.04–1.24 → 下蹲 1.24 → 蓄力 1.35（Spine01 [27, 8, 0]、上臂 X 74、髋 [0, −0.2, −0.035]，15–19 Hz 颤抖）→ 起跳 1.40 → 最高点 1.53（髋 0.58）→ 空中转身 1.60（髋 0.47）→ 着地 1.73 → 落地慌乱 1.79 → 起跑 1.97 → 挥臂最大 2.63 → 收 3.48。S 形横摆幅度 0.2、1.55 Hz，1.83 起、2.09 满、2.68→3.23 淡出。删掉了三人远景 0.24 s 停顿。
- **镜头**（`src/game/opening.ts` 的 `timing`）：按开场时钟逐帧取样（不再受实时帧率影响）；快拉停在主角原位前 `pullDistance` 4.0 m、`pullFov` 62；之后机位固定，只用 `followRate` 11 /s 的阻尼转动跟头。特特近景距离 `closeDistance` 1.85（VRM 头套显小），原生两人 1.75。追逐者离镜头不足 8 m 时隐藏。
- **配角退场**：`planCompanionExits()` 用 CatmullRom 路线。选氮氮 / 特特时，另两人斜向跑过镜头两侧出画（左侧那人 `Math.max(-2.05, …)` 夹住，避开 (21.4, −2.4) 附近的机器）；选鲁鲁时，另两人走后墙门洞 `HALL_DOOR (27.55, 3.0)`，`doorZ = HALL_DOOR.z ± 0.25`，过门后拐到后墙背面，只露一点背影。`companionBolt = pullEnd − 0.08`，速度 6.4 m/s。放弃 r6 的深纵向路线（会在跳起的鲁鲁旁边并排跑半秒，探针 op11）。
- 备份：`tools/kiro-backup-20261030/r5-face/`、`r6-panic/`、`r7-coil/`。

### 8.2 震惊脸（做到可用）

管线：`tools/kiro-face-capture.mjs`（头骨绑定空间正交采集 → `tools/shots/face-cap/`）→ `tools/kiro-lp-expr.py`（本机 LivePortrait，参数 `tools/motion-src/face-shock-spec.json`）→ `tools/kiro-face-relief.mjs`（正面深度）→ `tools/kiro-face-build.mjs`（嘴部变形、遮罩、relief、图集）→ `public/assets/characters/faces/<id>-shock.{jpg,json}`、`-mask.png`、`-relief.bin` → 运行时 `src/render/face-shock.ts`（原生两人在 `runner-visual.ts` 的 toon 材质里注入，特特在 `tete-motion.ts` 的 MToon 里注入）。

本轮修正（每项都有探针截图，`tools/shots/kv/`）：
- **特特阴影里透出原笑脸**（fa3）：VRM MToon 的 `shadeMultiplyTexture` 用的是同一张照片，阴影区仍显示原图。`patchMToonFaceShock` 把阴影采样也混入投影表情。
- **特特拱形嘴中心偏高、镜框下沿被拉弯**（fa4）：表情差异图也包含眼镜框和胡子，把中心拉高约 35 px。改为以惊恐帧的牙齿像素定中心（`lo > 125 && hi − lo < 55`），并且鼻底以上不动（`archTop = cy − 0.2 faceH` → `archFull = cy − 0.11 faceH`）；`mouthArch` 0.05 → 0.034。
- **特特睁大的眼睛被镜框排除区盖回原图**（fa6）：排除区改为从图像边界沿非镜框像素泛洪，只排除镜片外和镜框本身。
- **投影朝向阈值**：`smoothstep(0.12, 0.36)` → `smoothstep(-0.35, -0.05)`，原嘴凹陷的侧壁也能拿到投影。
- **删除原表情的嘴部**（用户要求）：原笑嘴不只在贴图里，也雕在脸网格上，唇缝、牙缝的几何会画出描边、印刷线和阴影褶（fs8、fa10、fs11）。做法：`kiro-face-relief.mjs` 渲染正面深度，`kiro-face-build.mjs` 做形态学闭运算得到平滑面，写入 `-relief.bin`（128²，[目标深度, 权重]）；运行时惊吓期间把原嘴凹陷的顶点沿正面方向抬到平滑面，法线换成平滑面梯度算出的法线（按 relief 权重 × 0.92 混合），投影朝向也用弯过的法线。
  - 顶点诊断 `tools/kiro-probe-relief-verts.mjs` 发现两个问题并已修：① 权重椭圆以新嘴为中心，原嘴唇线高约 40 px、宽约 60% 脸宽，两端只拿到 0.1–0.6 权重，留下一条贯穿两颊的暗线；现在另加一个按原嘴凹陷自动拟合的椭圆（氮氮 162×70 px、鲁鲁 206×68、特特 144×63），鼻底以上清零。② 同一像素后面还有口腔内壁（深 0.2–0.35 q）和后脑勺（≈ 1.0–1.3 q），原逻辑会把它们拉到脸前；现在只抬浅层（≤ 0.16 q 全量，0.24 q 以上为 0），并要求法线朝前（`dot(n, front) > −0.45` 起渐入）。
  - relief 预览：`tools/shots/face-lp/<id>-final/relief-preview.png`；结果 fs12 / fs13：氮氮那条暗唇线消失。
- **换模保护**：`faces/<id>-shock.json` 新增 `faceVertices`（采集时的脸网格顶点数：氮氮 8,232、鲁鲁 10,410、特特 16,793），`bindFaceShock()` 顶点数不符就不绑定并打印警告。换模后不会出现贴错位的脸，只是在重新采集前没有震惊脸。
- 备份：`tools/kiro-backup-20261030/r7-face/`、`r8-face/`、`r9-relief/`。

### 8.3 角色基线存档（用户要求，换精细模型前）

- 目录：`archive/character-baseline-v0.15.0-20261031/`。`README.md` 是换模说明（骨骼名与写死名字的位置、动作数据的坐标空间、三种换模路线、检查清单、震惊脸重做步骤）；`rig-manifest.json` 是三人骨骼层级、绑定、片段与驱动骨骼、特特 VRM humanoid 映射、震惊脸投影参数；`SHA256SUMS.txt` 是每个文件的哈希与原路径。
- `payload/`（227 个文件，约 151 MB）：运行资源（`public/assets/characters/`、`public/assets/fidelity/characters/`）、震惊脸采集与 LivePortrait 帧、动作 / 表情制作脚本、相关运行时代码快照。`.gitignore` 新增 `archive/*/payload/`。注意：`public/assets/characters/{faces,menu-fast80,panic,tete}/` 目前不在 Git 里，存档是它们唯一的副本。
- 生成脚本：`tools/kiro-rig-archive.mjs`（只读复制；重跑要加 `--force`）。

### 8.4 暂停的表情任务（下一步）

1. **鲁鲁**：惊恐峰值帧里，原笑脸的上排牙仍比新张开的嘴宽，嘴上沿露出一条白边（LivePortrait 保留了原牙）。需要在图集里收窄或盖掉这排牙。
2. **氮氮 / 鲁鲁嘴部上移**（`mouthLift` 0.045 / 0.04 × 脸高，约 23 px）：已生效，幅度待用户看。
3. **特特**：龇牙、小幅咧开、嘴角下压后拉，待用户看是否符合“微张、向下向后弯曲”。
4. 外描边（`ink-outline` 外壳）没有跟着 relief 抬平；fs10h 对比有无外壳没有差别，暂不处理。
5. 氮氮、鲁鲁换精细模型后，震惊脸要按存档 README §4.2 重新采集。

### 8.5 本轮验证（本机无头 Chrome + SwiftShader）

- `tsc -b` 退出 0；`vite build` 退出 0（`main` 367.47 kB / gzip 114.62，`vendor-three` 843.44 kB / gzip 214.60，`menu` JS 64.18 kB，`menu` CSS 164.15 kB；日志 `tools/kiro-build-v015k.log`）。
- 8 项回归一次批量全部 EXIT=0、0 pageerror：`tools/kiro-v015k-*.log`（加换模保护之后）；之前 `v015j` 也是 8/8。
- 开场：`kiro-probe-opening-frames.mjs op12`（三人 2.3–4.0 s）推近、怔住、拉远、起跳、转身、冲出都在；`kiro-probe-opening-actors.mjs` 三人 3.0 / 3.5 / 4.0 s 的 `blocked` 全为 `null`。
- 震惊脸：`kiro-probe-face-shock.mjs fs12 / fs13`（三人，DSF 2）均绑定、0 错误。
- 测试中途 dev server 曾因一次被中断的构建退出，已在 5176 重启；`v015k` 回归是在重启后的服务上跑的。
- 仍未验收：用户视觉（表情、开场节奏、配角退场）、物理 iPhone 性能与发热。
