# 封面字段（矢量渲染）

不要写生图 prompt，不要调用 GenerateImage。填下面的字段后运行：

```bash
python scripts/render_cover.py \
  --slug redisson-lock \
  --family data \
  --preset redis \
  --title "Redisson 分布式锁" \
  --highlight "Redisson" \
  --caption "后台续期，避免业务未完成就过期" \
  --chip "Redis与缓存" \
  --visual flow \
  --items "加锁 Lua::hash + 过期|Watchdog 续期::每 10s|可重入解锁::计数归零" \
  --note "续期靠后台线程，避免业务未完就过期" \
  --gem diamond
```

工作目录是 `tech-article-cover/`。默认同时写出：

- `covers/{slug}-a.svg` — 矢量源（文字与图形都是路径）
- `covers/{slug}-a.png` — 1920×1080，本机 Edge / Chrome 截取，不是生图接口

PNG 导出失败时留下 SVG，并说明浏览器没启动。**不要**改用生图接口补一张。

依赖：Windows 微软雅黑（`msyh.ttc` / `msyhbd.ttc`）、本目录 `assets/mingshan-brush.ttf`（缺失时脚本从 woff2 生成）、本机 Playwright 能启动 Edge 或 Chrome。

## 字段

| 字段 | 规则 |
|------|------|
| `--slug` | 小写字母、数字、连字符。文件名 `{slug}-a` |
| `--variant` | 默认 `a`。用户明确要第二张时才 `b` |
| `--title` | 必填，≤32 字。需要强制换行时用 `\n` |
| `--highlight` | 标题中的一段，至多一个。脚本在该段后面铺胶囊。空则不铺 |
| `--caption` | 可选，≤32 字，不要整句复述标题 |
| `--chip` | 可选，≤12 字 |
| `--visual` | 右栏只有一种，见下表 |
| `--items` | 用 `\|` 分隔。说明写成 `标签::说明`。条形/漏斗可再加 `::0.8` 这种 0–1 的比例。表的每一行用 `::` 分列 | 
| `--note` | 可选，右卡底部一句结论，≤36 字。不要写日期或编号 |
| `--family` | 见下表。或改用 `--paper --capsule --primary`，色值必须在 `palette.md` |
| `--accent` | 可选，调色板内至多一个额外色，只用于一颗星 |
| `--preset` | `airy` / `redis` / `aqs` / `dense`。省略时随 family |
| `--gem` | `diamond` / `lock` / `cube` / `none`。锁只在文章确实关于锁时用 |
| `--dest` | 可选输出目录。默认 `covers/` |

## 右栏 `--visual`

只选一个。不要在左栏再放一块要点卡。

种类来自 myblog `generate-article-covers.py` 的 kind，画进浅色 mac 窗。`list` 等同 `cards`，`bands` 等同 `lanes`。

| visual | 条数 | 画面 | 条目 |
|--------|------|------|------|
| `flow` | 2–5 | 纵向步骤，左侧序号只表示顺序 | `标题::说明` |
| `cards` / `list` | 2–5 | 并列说明卡 | `标题::说明` |
| `lanes` / `bands` | 2–5 | 左标签、右数值 | `Eden::8` |
| `steps` | 2–4 | 横向箭头链路 | `无锁::Mark Word` |
| `tree` | 2–5 | 第 1 条是根，其余是子节点 | `Topic order\|P0\|P1` |
| `table` | 2–6 | 第 1 行是表头 | `算法::平均::稳定` |
| `bars` | 2–5 | 标签 + 比例条 + 数值 | `core::8::0.34` |
| `kv` | 2–4 | 左项箭头指向右项 | `select *::写明字段` |
| `code` | 2–8 | 等宽代码行 | `$ tail -f app.log` |
| `ring` | 3–5 | 第 1 条在圆心 | `CAS\|读取 V\|比较 E` |
| `funnel` | 2–5 | 由宽到窄 | `CDN::1\|限流::0.8` |
| `pipeline` | 正好 3 | 三列并排 | `标题::说明` |

封面不要印日期，不要印 `NO.xxx`。流程卡里的 1、2、3 只表示步骤顺序。

## 色族 `--family`

与 `palette.md` 第一组默认一致。脚本拒绝表外色。

| family | 纸 / 胶囊 / 主色 | 默认 preset |
|--------|------------------|-------------|
| `data` | `#F7F5F0` / `#FFE0C8` / `#DC2626` | redis |
| `backend` | `#EEF1F6` / `#D4E8FF` / `#0891B2` | aqs |
| `ai` | `#F4F6FA` / `#F3E8FF` / `#8B5CF6` | airy |
| `agent` | `#F4F6FA` / `#CFFAFE` / `#06B6D4` | aqs |
| `frontend` | `#F7F5F0` / `#E8D5FF` / `#6B5CE0` | airy |
| `engineering` | `#EEF1F6` / `#E0F2FE` / `#EA580C` | airy |
| `business` | `#F7F5F0` / `#FDE7B0` / `#B45309` | redis |
| `notes` | `#F4F6FA` / `#E0F2FE` / `#0891B2` | airy |

## `--preset`（取代把 mood 图喂给模型）

| preset | 何时 | 装饰 |
|--------|------|------|
| `airy` | 装饰要少 | 2 球、2 星，无角方块，无宝石 |
| `redis` | 暖纸、数据、流程 | 2 球、3 星、角方块、默认菱形 |
| `aqs` | 冷纸、后端、列表 | 2 球、2 星、角方块，默认无宝石 |
| `dense` | 底角再密一点 | 3 球、3 星、角方块、默认菱形 |

`assets/mood/layout-lock-*.jpg` 只给人眼对照，渲染脚本不读取它们。

## 变体 B

用户明确要求对比时：

- `--variant b`
- 只改一项：`--items` / `--visual`，或 `--highlight`
- 分栏、字标槽位、色族保持不变

## QA

- [ ] 跑的是 `render_cover.py`，没有调用生图接口
- [ ] 同时有 svg 与 1920×1080 png（浏览器导出失败时，交付物仍是 svg，并说明原因）
- [ ] 没有对产物运行 `composite_wordmark.py`
- [ ] 左标题、右一块卡；不是居中海报
- [ ] 左上是「明菜の笔记」毛笔轮廓，不是贴图、不是模型仿写
- [ ] 高亮胶囊只罩住标题里的那一个短语
- [ ] 底角有克制软几何，没有线网或粒子
- [ ] 色在 `palette.md` 内
- [ ] 无人像、日期、`NO.xxx`

文案或条目不合适 → 改字段重跑。版式错了 → 改 `render_cover.py`。**不要**为了修一张图去调用生图。
