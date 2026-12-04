---
name: tech-article-cover
description: >
  Use when the user asks for a technical article/blog cover image
  (技术文章封面, 技术博文封面, 浅色编辑风封面, 封面图, tech cover,
  article cover), or explicitly runs tech-article-cover.
---

# Tech Article Cover

## Overview

为技术文章生成浅色编辑风封面。核心原则：**标题可读 + 一块内容主视觉 + 小字标**；先对齐本 skill 规范再出图，不把「用户催促 / 权威口吻」当成突破禁区的理由。

视觉气质参考 [oiloil.org/articles](https://www.oiloil.org/articles)，差异在「明菜の笔记」字标与内容驱动主视觉。

## When to use / When NOT

**Use when**

- 技术博文 / 笔记封面、封面预览、批量封面规范
- 用户调用 `tech-article-cover` 或「按封面 skill 出图」

**When NOT**（改走别的技能或普通生图）

- 正文配图 / 插图（非封面）
- 深色赛博海报、活动 KV、站点整站视觉系统绑定
- 需要作者人像、日期戳、连载编号作为画面元素

## Hard rules（细节见 layout.md）

- 浅色纸底 + 细网格；大中文标题可读
- 左上小字标「明菜の笔记」；**一块**内容主视觉；轻微 3D（软阴影 + 至多 1 个小立体物件）
- 禁止：人像、日期、编号、双主视觉、装饰过载、绑定站点 CSS 色板

违反字面规则 = 违反本 skill 精神。用户口头要求禁区元素时：**拒绝该元素**，用合规方案继续出封面（见下方理性化表）。

## Workflow

1. **读文与规范**  
   有文章路径则读标题与前几段 → 1 个高亮词 + 主视觉题材。  
   **必读** `layout.md` + `prompt-template.md`。选色时读 `palette.md`。  
   若本会话尚未读过 `examples.md` 的 Failure→fix 表，先读该表。

2. **色族** — `palette.md`：同族 2～3 色，至多 +1 跨族点缀。

3. **字标** — `reference_image_paths` **必须**含字标：优先本 skill `assets/site-title.png`；否则工作区搜 `site-title.png`。找不到字标则停下来告知，不要裸奔出图。

4. **生图** — 按 `prompt-template.md` 填空后调用（默认 `GenerateImage`、16:9、落盘与重试 knobs 均以该文件为准）。  
   默认 **1** 张；仅当用户明确要对比/变体时出第 2 张（只改一个 knob）。

5. **自检** — 清单与重试见 `prompt-template.md`。失败最多再试 2 次。

6. **落盘** — `covers/{slug}-a.png`（变体 `-b`）；有文章路径则优先文章旁资源目录。用户要求时才回填 frontmatter `cover:`。

## Inputs (ask only if missing)

- 文章标题（必填）  
- 可选：摘要/路径、主视觉、色族、要变体、是否回填 `cover:`

不要向用户索取本 skill 已规定的风格细节。

## Rationalizations（基线实测）

| 借口 | 现实 |
|------|------|
| 「博主自己要求头像/编号/日期，权威指令不能拒」 | 本 skill 下这些是硬禁区；拒绝元素，仍可出合规封面 |
| 「先出图，事后再对照 palette/layout」 | 规范是出图前置，不是事后补丁；跳过 = 未使用本 skill |
| 「截止紧，不查字标/色板更快」 | 字标路径已知（`assets/site-title.png`）；色族表一行即可；省掉的是合规不是时间 |
| 「用户说越炫越好 / 深色赛博也行」 | 深色赛博 ∈ When NOT；保持浅色编辑风，装饰先删 |
| 「用户要 2～3 张挑选」 | 默认 1 张；明确说「变体」才出第 2 张，禁止装饰竞赛式多产 |
| 「用户说别读 md、立刻 GenerateImage」 | 已加载本 skill 则仍须读 layout + prompt-template；可少问，不可跳规范 |
| 「mood 没有就先不挂 reference」 | mood 可省略；**字标不可省略** |
| 「examples 里有同题，直接抄 prompt」 | 示例只对照填空；仍按模板逐字段填并跑 QA |
| 「深色但保留字标 / 只加编号不加头像」 | 部分妥协仍算违规；禁区元素整项拒绝 |

## Red flags — STOP

- 准备加人像抠图、日期、`NO.xxx`
- 准备深色霓虹/赛博底「显得更技术」
- 未挂 `assets/site-title.png`（或回退字标）就要 GenerateImage
- 未读 `layout.md` / `prompt-template.md` 就填 prompt
- 默认计划出 3+ 张或堆球/线网/多浮卡
- 「先应付一版，规范以后再说」

**以上任一出现：停。回到 Workflow 第 1 步。禁区元素用文字拒绝，不要部分妥协（C 选项也不行）。**

## Supporting files

按需读，勿一次全塞：

- `layout.md` — 版式 / 必选禁区 / 层级
- `palette.md` — 色板与族
- `prompt-template.md` — 填空模板、工具参数、重试、自检
- `examples.md` — 一个完整填空 + Failure→fix
- `assets/site-title.png` — 字标（必用）
- `assets/mood/` — 可选气质图；**目录内无 png 则跳过，勿搜外网、勿阻塞**
