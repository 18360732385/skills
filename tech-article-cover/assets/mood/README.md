# Layout locks（强制）

本目录存放 **左右分栏版式锁定图**。生图时 `reference_image_paths` **必须**包含其中 **恰好 1** 张。  
**不要**把字标 PNG / 字体加进 reference（字标由 `scripts/composite_wordmark.py` 用 MingCai Brush 后渲染）。

| 文件 | 何时选 |
|------|--------|
| `layout-lock-redis.jpg` | 默认；暖纸 / 数据缓存 / 流程窗 |
| `layout-lock-aqs.jpg` | 冷纸 / 并发后端 / 列表卡 |
| `layout-lock-redis-dense.jpg` | 需要更密一点的底角几何（球、方块、星芒） |
| `layout-lock-oiloil-split.jpg` | 更克制、装饰更少的左右分栏 |

用途：**只锁版式**（左文右图、字标位置、底角软几何、色雾密度）。  
禁止：复制参考图标题文字、人像、日期、编号；禁止把参考图主题内容当成当前文章主视觉。

目录无 jpg/png → **停止出图**并告知，勿外网抓图。
