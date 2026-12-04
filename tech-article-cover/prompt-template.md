# Prompt template

Fill brackets, then call Cursor `GenerateImage`（默认）:

| Param | Value |
|-------|--------|
| `aspect_ratio` | `"16:9"`（用户另指定则从其） |
| `reference_image_paths` | **恰好 1 张**：`assets/mood/` 下 1 张 layout-lock。**不要**挂字标 PNG / 字体 |
| `filename` | `covers/{slug}-a.png`（变体 `-b`） |
| `description` | 下方填空全文 |

生图完成后 **必须**：

```bash
python scripts/composite_wordmark.py covers/{slug}-a.png --inplace
```

默认 **1** 张。用户明确要对比/变体时再出第 2 张：只改右栏主视觉隐喻或高亮短语；**分栏与字标槽位保持不变**（字标一律脚本字体渲染）。

## Template

```text
16:9 technical article cover. STRICT left-right editorial layout matching the attached layout-lock reference (composition only — do NOT copy its title text, topic content, or its top-left wordmark).
Light oiloil-style: paper [PAPER_HEX] + subtle graph-paper grid, soft quiet corner mist using [CAPSULE_HEX]. Clean, readable, NOT dark-cyber, NOT a centered poster.

LAYOUT LOCK:
- Left ~45%: title stack. Right ~55%: ONE floating content card.
- Title and main visual must NOT both sit in the canvas center.
- Match the layout-lock’s margins, card scale, and airy density.
- Reserve empty top-left margin (~12% width × ~10% height) — leave blank paper/grid only.

WORDMARK: NONE in this generation.
- Do NOT draw 「明菜の笔记」, 明菜, brush calligraphy site title, TECH NOTES, or any logo text in the top-left.
- A real wordmark PNG will be composited later. Leave that corner clean.

TITLE (left column, hero):
- Large bold near-black Chinese headline 「[TITLE_CN]」 stacked on the left third, below the empty wordmark reserve.
- Highlight only 「[HIGHLIGHT_PHRASE]」 in a soft rounded pill filled [CAPSULE_HEX].
- Optional muted support line: 「[EN_OR_CAPTION_OR_OMIT]」.
- Optional chip 「[CHIP_OR_OMIT]」.
Chinese primary; do not bilingual-spam the same keywords.

MAIN VISUAL (right column, one only):
- [VISUAL_METAPHOR_DESCRIPTION]
- Single floating mac-style / soft-UI card with soft drop shadow and slight 3D tilt, vertically centered on the right.
- No second competing hero card. Do not restate the title as another bullet list on the left.

3D / GEOMETRY (required, restrained — match layout-lock mood):
- At most ONE extra small 3D object near the card: [SMALL_OBJECT_OR_OMIT].
- Bottom/corner soft décor: 1–3 translucent orbs/blobs, ≤3 four-point sparkles, optional one soft cube, optional one thin wavy line. Quiet pastel, not neon.
- No wireframe nets, no particle storms, no heavy footer bar.

COLORS: paper [PAPER_HEX], capsule [CAPSULE_HEX], primary [PRIMARY_HEX]; optional single cross-family accent [ACCENT_OR_OMIT]. Accents on pill/mist/icon/chrome/geometry only. Title text stays near-black.

FORBIDDEN: any top-left site wordmark/logo text, centered-only poster, human/author cutout, any date, any serial like NO.xxx / TEST 01, dark neon gradients.

Hierarchy: left title > right visual > chip/caption/geometry. (Wordmark added in post.)
```

## Post step（强制）

```bash
python scripts/composite_wordmark.py <cover> [--inplace | --out <path>]
```

几何锁在脚本内：左 3.5% / 顶 4.5% / 字号 = 高 × 4.2% / 字距 0.05em；字体 `mingshan-brush`（禁止 PNG 贴图）。

## Variant B（仅用户要求）

只改一项：右栏隐喻 **或** pill 高亮短语。  
Filename: `covers/{slug}-b.png`。  
禁止改分栏；字标只跑同一脚本。

## QA checklist

- [ ] **左右分栏**：左标题、右主视觉；不是居中海报  
- [ ] **字标**：已跑 `composite_wordmark.py`（字体渲染，非 PNG）；同批多图像素级一致且笔锋清晰  
- [ ] reference 只挂 1 张 layout-lock；未把字标交给模型  
- [ ] 生图结果左上无仿写毛笔字残留；若有残留再 `--clear` 重跑脚本，勿大面积清底  
- [ ] 仅一块右栏主视觉；底角有克制软几何  
- [ ] 色来自 `palette.md`；浅色编辑风  

任一项失败 → 生图问题用下方 knobs；**字标问题只重跑脚本**。

## Retry knobs

每次只改一项：

1. 重申 LAYOUT LOCK + WORDMARK: NONE；左标题右卡片  
2. 换另一张同色气质的 layout-lock；或删过多几何只留色雾+2 星+1 球  
3. 两次仍中文/分栏翻车 → 换会话内其它生图工具，prompt 骨架不变  

字标字体/大小不一致 → **不要**重试 GenerateImage；检查是否跳过了 `composite_wordmark.py`。

## Field cheat sheet

| Field | Example |
|-------|---------|
| `TITLE_CN` | Redisson 分布式锁 |
| `HIGHLIGHT_PHRASE` | Redisson |
| `VISUAL_METAPHOR_DESCRIPTION` | right-side mac window with 3-step lock flow |
| `PAPER_HEX` | `#F7F5F0` |
| `CAPSULE_HEX` | `#FFE0C8` |
| `PRIMARY_HEX` | `#DC2626` |
| layout-lock | `assets/mood/layout-lock-redis.jpg` |
| Family | 数据 / 缓存 |
