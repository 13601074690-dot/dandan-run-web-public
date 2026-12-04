# 氮氮快跑 Web 第一轮优化

实施目标为现有 Three.js 网页版。设计需求以桌面《Codex第一轮优化文档.md》为准，字体、美术模型与动作源沿用项目已有资源。

本轮新增的疾风、露娜字卡和场景、障碍的卡通渲染已按用户后续指示回退。下方为第一轮实施时的记录，对应截图和录像为回退前的历史资料。

## 美术方向

> Light cel shading over existing 3D geometry, with crisp black contours, cut-paper silhouettes and sparse screenprint dots. Warm neutrals sit behind cobalt, vermilion and citrus character accents. Amber marks anticipation, cyan marks an active counter window, and white ink carries readable numbers. Use asymmetric street-poster cuts, short hard shadows and staggered elastic motion. Keep the running lane and actor silhouettes clear in the third-person chase view, with bolder typography reserved for feedback and introductions.

字卡节奏取自用户的五条本地参考。里程的白底黑边叹号取自用户指定《鸣潮》视频 00:00–00:06 的短促回弹和错拍消散。街头配色块和斜切网点借鉴 [Capcom 的《Street Fighter 6》街头视觉介绍](https://news.capcomusa.com/2022/06/02/street-fighter-6-redefines-the-genre-in-2023/)。第二次命中的音效、字样和爆点各自承担信息，参考 [Riot 的 2XKO 终结演出分层](https://2xko.riotgames.com/en-gb/news/game-updates/progression-personalization-in-2xko/)。

## 实现

- 计分和跑程以角色色、斜排和硬边厚度表现。追击弧、距离和停步提示各占独立空间。电刺蓄势用暖黄，投出后的反制窗口用青蓝读条和倒计时。
- 拾取、使用、命中和状态分别有图标、文字和入退场。跑程每跨过 1000 米提示一次。手机道具栏收小并向底部安全区靠拢，短横屏横排。
- 疾风字卡以琥珀、钴蓝和闪电构图。露娜以浅紫、珊瑚粉和四角星构图。参考主体的位置分配字卡空间，色带、字形和装饰错拍入场。
- 无道具箱保持闭盖和原碰撞体，晃动时从箱缝透出金光。三种放大道具沿用原碰撞参数。五种障碍标志引用实际道具模型并旋转。
- 氮氮与鲁鲁通过展示模型的两只手定位发射器。两人的腾空为视觉演出，跑酷胶囊沿用原规则。氮氮保留原冷冻标记机制，展示杜瓦冷罐离膛与冷雾。鲁鲁炮弹以 62 m/s 沿路线向后行进，首次相交即开始 10 秒的 50% 减速，2 秒后爆炸停步 2 秒，原减速窗口继续倒计时。
- 场景与障碍在现有合成中加入柔边明暗分层和约 2.1 CSS 像素采样半径的黑线。线条主要来自深度边界，平面纹理和不写深度的透明区域沿用自身绘制。世界模型、地图拼接和碰撞体沿用现有资源。

## 验证入口

本地开发预览运行于 http://127.0.0.1:5176/。在大厅开始游戏，进入跑局后充满能量，按 Q 或点击充能按钮。参考截图、浏览器采样和逻辑记录在项目的 `output/codex-round-1-20261117/`、`output/codex-round1-menu/`、`output/round-one-20261117/`。
