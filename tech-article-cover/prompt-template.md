# Prompt template

Fill brackets, then call Cursor `GenerateImage` (default):

| Param | Value |
|-------|--------|
| `aspect_ratio` | `"16:9"`（用户另指定则从其） |
| `reference_image_paths` | **必含** `assets/site-title.png`（或回退搜到的字标）；若 `assets/mood/` 下有 `.png`/`.jpg`，可再加 **1** 张 mood |
| `filename` | `covers/{slug}-a.png`（变体 `-b`） |
| `description` | 下方填空全文 |

默认 **1** 张。用户明确要对比/变体时再出第 2 张：只改一个 knob（构图侧重 / 主视觉隐喻 / 高亮短语），不增加装饰。

`assets/mood/` 无图片文件 → 跳过 mood，**不**外网抓图、**不**因此跳过字标。

## Template

```text
16:9 technical article cover. Light oiloil-style editorial thumbnail: paper background [PAPER_HEX] with subtle graph-paper grid, soft quiet corner mist using [CAPSULE_HEX]. Clean, readable, NOT dark-cyber, NOT flashy.

WORDMARK (strict, small): Top-left wordmark exactly 「明菜の笔记」 matching the brush calligraphy reference (brush strokes for 明/菜/笔/记, thin clean 「の」). Size ~8–10% of canvas width only — secondary watermark, low contrast charcoal, must NOT compete with the title. No large TECH NOTES banner.

TITLE (hero): Large bold Chinese headline 「[TITLE_CN]」. Highlight only 「[HIGHLIGHT_PHRASE]」 inside a soft rounded pill filled [CAPSULE_HEX]. Optional one muted English line: 「[EN_LINE_OR_OMIT]」. Optional one chip 「[CHIP_OR_OMIT]」. Optional one short caption 「[CAPTION_OR_OMIT]」.
Chinese primary; do not repeat the same keywords in Chinese and English.

MAIN VISUAL (one only): [VISUAL_METAPHOR_DESCRIPTION] — a single floating content object with soft drop shadow and slight 3D tilt/perspective. Content must reflect the article (steps / components / notes / folder / git tree / blocks / etc.). No second competing content card. Do not duplicate title keywords as a second list.

3D CAP: At most ONE extra small 3D object (e.g. [SMALL_OBJECT_OR_OMIT]) with soft specular highlight. No piles of spheres, no wave-line nets, no dense geometric clutter.

COLORS: Use paper [PAPER_HEX], capsule [CAPSULE_HEX], primary accent [PRIMARY_HEX]; optional single cross-family accent [ACCENT_OR_OMIT]. Accents on pill/mist/icon/chrome only.

FORBIDDEN: human/author cutout, any date, any serial like NO.xxx / TEST 01, decorative overload, dark neon gradients.

Hierarchy: title > main visual > optional chip/caption > tiny wordmark.
```

## Variant B (only if requested)

Change only one of: main-visual metaphor | left/right balance | which single phrase is pill-highlighted.  
Filename: `covers/{slug}-b.png`. Do **not** add ornaments.

## QA checklist

- [ ] 无人像 / 无日期 / 无编号  
- [ ] 字标小且不抢眼；reference 已挂字标  
- [ ] 仅一块主视觉；标题区与卡片不复述同一组关键词  
- [ ] 3D ≤「卡片 + 至多 1 个小物件」  
- [ ] 色来自 `palette.md`，同族优先  
- [ ] 浅色编辑风，非深色信息海报  

## Retry knobs（含首图最多 3 次尝试）

每次只改一项：

1. 强化 TITLE；字标写死 ~8% canvas width  
2. 去掉 chip/caption/sparkles，或换主视觉隐喻（不增加装饰）  
3. 两次仍中文/字标翻车 → 再换会话内其它生图工具  

## Field cheat sheet

| Field | Example |
|-------|---------|
| `TITLE_CN` | Redisson 分布式锁 |
| `HIGHLIGHT_PHRASE` | Redisson |
| `VISUAL_METAPHOR_DESCRIPTION` | mac-style white window with 3-step lock flow |
| `PAPER_HEX` | `#F7F5F0` |
| `CAPSULE_HEX` | `#FFE0C8` |
| `PRIMARY_HEX` | `#DC2626` |
| Family | 数据 / 缓存 |
