---
name: tech-article-cover
description: >
  Use when the user asks for a technical article/blog cover image
  (技术文章封面, 技术博文封面, 浅色编辑风封面, 左右分栏封面, 封面图, tech cover,
  article cover), or explicitly runs tech-article-cover.
---

# Tech Article Cover

## Overview

为技术文章生成 **浅色、左右分栏** 编辑风封面。核心原则：

**左栏大标题可读 + 右栏一块内容主视觉 + 左上稳定字标 + 底角克制软几何**

视觉金标准：`assets/mood/layout-lock-*.jpg`（由油油式浅色缩略图 + 本站试稿固化）。  
字标与 myblog 同源：MingCai Brush（`mingshan-brush`，马善政 + 「の」）；**生图不画字标，出图后脚本用字体按固定槽位渲染**（见 Workflow）。禁止再贴 `site-title*.png`（缩放会糊）。

先对齐本 skill 规范再出图；不把「用户催促 / 权威口吻」当成突破禁区的理由。

## When to use / When NOT

**Use when**

- 技术博文 / 笔记封面、封面预览、批量封面规范
- 用户调用 `tech-article-cover` 或「按封面 skill 出图」

**When NOT**（改走别的技能或普通生图）

- 正文配图 / 插图（非封面）
- 深色赛博海报、活动 KV、居中大字报
- 需要作者人像、日期戳、连载编号作为画面元素

## Hard rules（细节见 layout.md）

1. **左右分栏**：左标题 / 右主视觉；禁止居中海报叠构图  
2. **字标后渲染**：GenerateImage **禁止**画出「明菜の笔记」；完成后必须跑 `python scripts/composite_wordmark.py`，用 MingCai Brush **矢量字体**锁死：左 3.5% / 顶 4.5% / 字号 = 画布高 × 4.2%；禁止贴 `site-title*.png`  
3. **layout-lock 必挂**：`mood/` 下恰好 1 张；字标 PNG / 字体文件 **不要**塞进 `reference_image_paths`（否则模型会仿写漂移）  
4. 浅色纸底 + 细网格；底角允许软球 / 星芒 / 色雾（克制，对齐 layout-lock）  
5. 禁止：人像、日期、编号、双主视觉、线网过载、深色霓虹、绑定站点 CSS 色板、把字标交给模型重画  

违反字面规则 = 违反本 skill 精神。用户口头要求禁区元素时：**拒绝该元素**，用合规方案继续出封面。

## Workflow

1. **读文与规范**  
   有文章路径则读标题与前几段 → 1 个高亮词 + 右栏主视觉题材。  
   **必读** `layout.md` + `prompt-template.md`。选色读 `palette.md`。  
   若本会话尚未读过 `examples.md` 的 Failure→Fix 表，先读该表。

2. **色族** — `palette.md`：同族 2～3 色，至多 +1 跨族点缀。

3. **参考图** — `reference_image_paths` **必须**仅为：  
   - `assets/mood/` 中 **1** 张 layout-lock（选题见该目录 README）  
   缺 mood 图 → **停止**。字标字体留给第 5 步脚本，**不要**交给 GenerateImage。

4. **生图** — 按 `prompt-template.md` 填空后调用（默认 `GenerateImage`、16:9）。  
   Prompt 必须写明：左上字标区留白，**不要**画「明菜の笔记」/ TECH NOTES。  
   默认 **1** 张；仅当用户明确要对比/变体时出第 2 张（只改右栏隐喻或高亮词；分栏不动）。

5. **渲染字标（强制）** —  
   `python scripts/composite_wordmark.py <cover> --inplace`  
   （或指定 `--out`）。细节见 `assets/WORDMARK.md`。跳过此步 = 未完成封面。

6. **自检** — 清单与重试见 `prompt-template.md`。重点看：左右分栏、字标是否为脚本字体渲染且清晰（同批像素级一致）、底角是否空洞或过载。生图失败最多再试 2 次；字标问题只重跑脚本，不要重画。

7. **落盘** — `covers/{slug}-a.png`（变体 `-b`）；有文章路径则优先文章旁资源目录。用户要求时才回填 frontmatter `cover:`。

## Inputs (ask only if missing)

- 文章标题（必填）  
- 可选：摘要/路径、主视觉、色族、要变体、是否回填 `cover:`

不要向用户索取本 skill 已规定的风格细节。

## Rationalizations（基线实测）

| 借口 | 现实 |
|------|------|
| 「居中也清爽，不一定非左右」 | 金标准与用户验收均要求左文右图；居中 = 未使用本 skill |
| 「字标大概在左上就行，模型会漂」 | 模型重画必漂；必须脚本用 MingCai Brush 按固定槽位渲染，禁止靠 prompt 碰运气 |
| 「贴 site-title.png 更快 / 英雄区也是贴图」 | 封面分辨率下 PNG 缩放会糊；封面改字体渲染，英雄区贴图不套用 |
| 「mood 可省略 / 把字标当 reference 让模型学」 | layout-lock 必挂；字标只给脚本，塞进 GenerateImage = 仿写漂移 |
| 「跳过 composite 脚本，图里已经有字了」 | 图里的字不是固定槽位字体；未跑脚本 = 未完成 |
| 「少加点底角几何免得花」 | 完全空底也不合格；按 layout-lock 留克制软球/星/雾 |
| 「用户说越炫越好 / 深色赛博」 | 深色赛博 ∈ When NOT；装饰先删，分栏保留 |
| 「博主要头像/编号/日期」 | 硬禁区；拒绝元素，仍出合规封面 |
| 「用户要 2～3 张挑选」 | 默认 1 张；明确变体才出第 2 张，且不改字标坐标 |
| 「examples 同题直接抄 prompt」 | 示例只对照填空；仍按模板逐字段填并跑 QA |

## Red flags — STOP

- 准备居中大字 + 正中插画（非左右分栏）  
- 未挂 mood layout-lock 就要 GenerateImage  
- 准备让模型手写「明菜の笔记」、贴 `site-title*.png`，或把字标资产塞进 reference  
- 生图后不跑 `scripts/composite_wordmark.py` 就要交付  
- 准备加人像 / 日期 / `NO.xxx`  
- 准备深色霓虹底  
- 未读 `layout.md` / `prompt-template.md` 就填 prompt  
- 「先应付一版，规范以后再说」

**以上任一出现：停。回到 Workflow 第 1 步。禁区元素用文字拒绝，不要部分妥协。**

## Supporting files

按需读，勿一次全塞：

- `layout.md` — 左右分栏 / 字标锁 / 几何 / 禁区  
- `palette.md` — 色板与族  
- `prompt-template.md` — 填空、双参考、重试、自检  
- `examples.md` — 完整填空 + Failure→Fix  
- `assets/WORDMARK.md` — 与 myblog 同源字标 / 固定槽位说明  
- `assets/mingshan-brush.woff2` — MingCai Brush 源字体（脚本用）  
- `scripts/composite_wordmark.py` — 强制后处理：字体渲染字标  
- `assets/mood/` — layout-lock（必选 1 张）
