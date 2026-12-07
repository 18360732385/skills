# Wordmark — 与 myblog 同源（字体渲染，禁止 PNG 贴图）

封面左上「明菜の笔记」由 `scripts/render_cover.py` 用 MingCai Brush **转成 SVG 轮廓**，槽位与下表一致。**禁止**靠生图模型重画，也**禁止**再贴 `site-title*.png`（缩放到封面分辨率会糊边）。

新封面不要再跑 `scripts/composite_wordmark.py`。那个脚本只在修补**旧位图**（模型出过图、左上是空的或有仿写）时使用。

| myblog | skill 副本 | 用途 |
|--------|------------|------|
| `source/fonts/mingshan-brush.woff2` | `assets/mingshan-brush.woff2` | **封面字标源字体**（Ma Shan Zheng + 「の」） |
| （脚本派生） | `assets/mingshan-brush.ttf` | 矢量轮廓与旧位图修补共用；缺失时由脚本从 woff2 生成 |
| `source/img/site-title.png` | `assets/site-title.png` | 仅站点英雄区参考；**封面脚本不用** |
| （alpha 派生） | `assets/site-title-dark.png` | 历史资产；**封面脚本不用** |

导航/内页文字标题用 CSS `MingCai Brush`（见 myblog `source/css/brush-title.css`）。  
封面与导航一致：**同一套字体按固定槽位绘制**，不是模型仿写，也不是 PNG 贴纸。

合成几何（与 `scripts/composite_wordmark.py` / `layout.md` 一致）：

- 左 = 画布宽 × **3.5%**
- 顶 = 画布高 × **4.5%**
- 字号 = 画布高 × **4.2%**
- 字距 = **0.05em**（对齐导航 wordmark）
- 浅色封面填色：炭黑 `#20242C`（`(32, 36, 44)`）
- 新封面把字形写成 SVG 路径，不需要清底，也不要再跑合成脚本
- `--clear` 只用于旧位图左上有仿写时。默认不清底，避免纸片羽化脏画面
