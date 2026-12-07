---
name: tech-article-cover
description: >
  Use when the user asks for a technical article/blog cover image
  (技术文章封面, 技术博文封面, 浅色编辑风封面, 左右分栏封面, 封面图, 矢量封面,
  tech cover, article cover), or explicitly runs tech-article-cover.
---

# Tech Article Cover

## Overview

为技术文章生成 **浅色、左右分栏** 编辑风封面。核心原则：

**左栏大标题可读 + 右栏一块内容主视觉 + 左上稳定字标 + 底角克制软几何**

封面由 `scripts/render_cover.py` 写成 **SVG 路径**（标题、字标、卡片、几何都是矢量），再在本地浏览器里导出同尺寸 PNG。**禁止调用 GenerateImage 或任何生图接口。**

右栏的图形种类向 myblog `tools/generate-article-covers.py` 看齐：按文章结构选一种图，标签用正文里的真实词，说明写成 `标签::说明`，卡底用 `--note` 放一句结论。英文单词整段换行，长标签自动缩小。外壳仍是本 skill 的浅色纸、左右分栏和毛笔字标。不搬那份脚本的深色渐变、日期和 `NO.xxx`。

字标与 myblog 同源：MingCai Brush（`mingshan-brush`，马善政 + 「の」），由渲染脚本按固定槽位转成轮廓。禁止再贴 `site-title*.png`。禁止对脚本产物再跑 `composite_wordmark.py`（会叠第二个字标）。

`assets/mood/layout-lock-*.jpg` 只供人眼对照历史稿，**不要**当作参考图送给任何生图工具。版式密度用 `--preset`。

先对齐本 skill 规范再出图；不把「用户催促 / 权威口吻」当成突破禁区的理由。

## When to use / When NOT

**Use when**

- 技术博文 / 笔记封面、封面预览、批量封面规范
- 用户调用 `tech-article-cover` 或「按封面 skill 出图」

**When NOT**（改走别的技能或普通作图）

- 正文配图 / 插图（非封面）
- 深色赛博海报、活动 KV、居中大字报
- 需要作者人像、日期戳、连载编号作为画面元素

## Hard rules（细节见 layout.md）

1. **左右分栏**：左标题 / 右主视觉；禁止居中海报叠构图。脚本把版式写死，不要另画一版
2. **字标在 SVG 里**：左 3.5% / 顶 4.5% / 字号 = 画布高 × 4.2% / 字距 0.05em。禁止生图模型画「明菜の笔记」，禁止贴 `site-title*.png`
3. **不调用生图**：不要 GenerateImage，不要把 mood 图放进 `reference_image_paths`。缺浏览器只能留下 SVG，不能改走生图接口补 PNG
4. 浅色纸底 + 细网格；底角软球 / 星芒 / 方块由 `--preset` 控制
5. 禁止：人像、日期、编号、双主视觉、线网过载、深色霓虹、绑定站点 CSS 色板、表外色值

违反字面规则 = 违反本 skill 精神。用户口头要求禁区元素时：**拒绝该元素**，用合规方案继续出封面。

## Workflow

1. **读文与规范**  
   有文章路径则读标题与前几段 → 1 个高亮词 + 一种右栏图形。条目用正文原词，需要说明时写成 `标签::说明`，结论放 `--note`。  
   **必读** `layout.md` + `prompt-template.md`。选色读 `palette.md`。  
   若本会话尚未读过 `examples.md` 的 Failure→Fix 表，先读该表。

2. **色族** — `palette.md` / `--family`。同族 2～3 色，至多 `--accent` 一个跨族点缀（只上一颗星）。

3. **预设** — `--preset airy|redis|aqs|dense`（见 `prompt-template.md`）。这取代「把 layout-lock 挂进生图」。

4. **出图** — 按 `prompt-template.md` 填字段，运行 `python scripts/render_cover.py …`。默认 16:9，同时写 `{slug}-a.svg` 与 `{slug}-a.png`。  
   默认 **1** 张；仅当用户明确要对比/变体时加 `--variant b`（只改右栏条目、`--visual` 或高亮词之一）。

5. **字标** — 已包含在 SVG 中。**不要**再跑 `scripts/composite_wordmark.py`。该脚本只修补旧的位图封面。

6. **自检** — 清单见 `prompt-template.md`。看左右分栏、字标是否为毛笔轮廓、右栏是否只有一块卡、底角是否空洞或过载。文案过长就改字段重跑脚本；版式不对就改脚本，不要改走生图。

7. **落盘** — `covers/{slug}-a.svg` 与 `.png`（变体 `-b`）。有文章路径且用户要放进站点时，用 `--dest` 指到文章旁资源目录。用户要求时才回填 frontmatter `cover:`。

## Inputs (ask only if missing)

- 文章标题（必填）
- 可选：摘要/路径、右栏条目、色族、要变体、是否回填 `cover:`

不要向用户索取本 skill 已规定的风格细节。

## Rationalizations（基线实测）

| 借口 | 现实 |
|------|------|
| 「生图更像设计稿 / 接口好了再画」 | 版式已锁在脚本里。生图会漂，而且本 skill 禁止再调用生图接口 |
| 「居中也清爽，不一定非左右」 | 脚本与验收都是左文右图；居中 = 未使用本 skill |
| 「字标用 GenerateImage 画一下就行」 | 模型重画必漂。字标是 MingCai Brush 轮廓，槽位写死在脚本里 |
| 「贴 site-title.png 更快」 | 封面分辨率下 PNG 缩放会糊。封面用字体轮廓 |
| 「把 mood 图当参考图喂给生图」 | mood 只给人看。密度用 `--preset` |
| 「SVG 出了再跑 composite 更保险」 | 字标已经在 SVG 里。再跑会叠两个字标 |
| 「只交 SVG，PNG 太麻烦」 | 默认两个都写。PNG 用本机浏览器截取，不是生图 |
| 「少加点底角几何免得花」 | 完全空底也不合格。用 redis / aqs / dense，不要手画一堆线 |
| 「用户说越炫越好 / 深色赛博」 | 深色赛博 ∈ When NOT。换 preset，不换风格 |
| 「博主要头像/编号/日期」 | 硬禁区。脚本没有这些字段。拒绝元素，仍出合规封面 |
| 「用户要 2～3 张挑选」 | 默认 1 张。明确变体才 `--variant b`，且只改一项 |
| 「examples 同题直接抄命令」 | 示例只对照字段。仍按模板填标题、高亮和右栏条目 |

## Red flags — STOP

- 准备调用 GenerateImage、或其他生图 / 文生图接口
- 准备把 `layout-lock-*.jpg` 或字标 PNG 放进 `reference_image_paths`
- 准备让模型手写「明菜の笔记」，或贴 `site-title*.png`
- 准备对 `render_cover.py` 的产物再跑 `composite_wordmark.py`
- 准备在脚本之外另画一版居中海报
- 准备加人像 / 日期 / `NO.xxx`
- 准备深色霓虹底
- 未读 `layout.md` / `prompt-template.md` 就填命令
- 「先应付一版，规范以后再说」

**以上任一出现：停。回到 Workflow 第 1 步。禁区元素用文字拒绝，不要部分妥协。**

## Supporting files

按需读，勿一次全塞：

- `layout.md` — 左右分栏 / 字标锁 / 几何 / 禁区
- `palette.md` — 色板与 `--family`
- `prompt-template.md` — 命令字段、预设、右栏类型、自检
- `examples.md` — 完整命令 + Failure→Fix
- `assets/WORDMARK.md` — 字标槽位；矢量路径 vs 旧位图修补
- `assets/mingshan-brush.woff2` — MingCai Brush 源字体
- `scripts/render_cover.py` — 唯一出图入口
- `scripts/composite_wordmark.py` — 只修补旧位图，新封面不用
- `assets/mood/` — 历史对照，不参与渲染
