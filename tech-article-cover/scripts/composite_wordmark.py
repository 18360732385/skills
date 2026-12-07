#!/usr/bin/env python3
"""Legacy repair: draw 明菜の笔记 onto an existing raster cover.

New covers are SVG paths from scripts/render_cover.py, which already draws
this wordmark. Do not run this script on render_cover output (it would
stack a second mark).

Render 明菜の笔记 onto covers with the locked MingCai Brush face.

Why: image models redraw calligraphy inconsistently. Raster PNG paste also
goes soft when scaled onto 16:9 covers. Covers must leave the top-left empty
during GenerateImage, then this script draws the wordmark with the same
TrueType face myblog ships (Ma Shan Zheng + 「の」), at fixed geometry.

Canonical assets (from myblog):
  - assets/mingshan-brush.woff2  source face (preferred)
  - assets/mingshan-brush.woff   fallback source
  - assets/mingshan-brush.ttf    auto-derived for Pillow (generated if missing)

Locked geometry (16:9 covers) — keep in sync with layout.md / WORDMARK.md:
  left      = 3.5% of canvas width
  top       = 4.5% of canvas height
  font size = 4.2% of canvas height
  tracking  = 0.05em between glyphs (nav wordmark)

Usage:
  python scripts/composite_wordmark.py cover.jpg
  python scripts/composite_wordmark.py cover.jpg --out covers/fixed.jpg
  python scripts/composite_wordmark.py a.jpg b.jpg --inplace
"""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = Path(__file__).resolve().parents[1]
FONT_WOFF2 = ROOT / "assets" / "mingshan-brush.woff2"
FONT_WOFF = ROOT / "assets" / "mingshan-brush.woff"
FONT_TTF = ROOT / "assets" / "mingshan-brush.ttf"

WORDMARK = "明菜の笔记"
# Charcoal fill for light paper covers (matches prior site-title-dark tone)
FILL_DARK = (32, 36, 44, 230)
FILL_LIGHT = (247, 245, 240, 235)

# Locked slot — keep in sync with layout.md / prompt-template.md / WORDMARK.md
LEFT_FRAC = 0.035
TOP_FRAC = 0.045
FONT_SIZE_FRAC = 0.042
LETTER_SPACING_EM = 0.05
# Draw at 3× then downscale so brush edges stay crisp on 1280×720 covers
RENDER_SCALE = 3

# Clear only a tight pad around the locked wordmark slot (avoid milky paper patch)
CLEAR_PAD_X_FRAC = 0.012
CLEAR_PAD_Y_FRAC = 0.012


def _ensure_ttf() -> Path:
    if FONT_TTF.exists() and FONT_TTF.stat().st_size > 0:
        return FONT_TTF
    src = FONT_WOFF2 if FONT_WOFF2.exists() else FONT_WOFF
    if not src.exists():
        raise SystemExit(
            f"missing MingCai Brush under {ROOT / 'assets'} "
            "(need mingshan-brush.woff2 or .woff)"
        )
    try:
        from fontTools.ttLib import TTFont
    except ImportError as exc:
        raise SystemExit(
            "fontTools is required to convert woff→ttf once; "
            "pip install fonttools[woff]"
        ) from exc
    font = TTFont(src)
    font.flavor = None
    FONT_TTF.parent.mkdir(parents=True, exist_ok=True)
    font.save(FONT_TTF)
    return FONT_TTF


def _wordmark_metrics(canvas_w: int, canvas_h: int) -> tuple[ImageFont.FreeTypeFont, int, int, int]:
    """Return (font@1x, left, top, font_size) for the locked slot."""
    font_size = max(1, int(canvas_h * FONT_SIZE_FRAC))
    font = ImageFont.truetype(str(_ensure_ttf()), size=font_size)
    left = int(canvas_w * LEFT_FRAC)
    top = int(canvas_h * TOP_FRAC)
    return font, left, top, font_size


def _wordmark_bbox(canvas_w: int, canvas_h: int) -> tuple[int, int, int, int]:
    """Axis-aligned bbox of the locked wordmark, used for a tight clear pad."""
    font, left, top, font_size = _wordmark_metrics(canvas_w, canvas_h)
    spacing = font_size * LETTER_SPACING_EM
    # Measure on a throwaway draw context
    probe = Image.new("RGBA", (canvas_w, canvas_h), (0, 0, 0, 0))
    draw = ImageDraw.Draw(probe)
    x = left
    x0 = left
    y0 = top
    x1 = left
    y1 = top
    for ch in WORDMARK:
        bbox = draw.textbbox((x, top), ch, font=font)
        x0 = min(x0, bbox[0])
        y0 = min(y0, bbox[1])
        x1 = max(x1, bbox[2])
        y1 = max(y1, bbox[3])
        x = bbox[2] + spacing
    pad_x = max(2, int(canvas_w * CLEAR_PAD_X_FRAC))
    pad_y = max(2, int(canvas_h * CLEAR_PAD_Y_FRAC))
    return (
        max(0, x0 - pad_x),
        max(0, y0 - pad_y),
        min(canvas_w, x1 + pad_x),
        min(canvas_h, y1 + pad_y),
    )


def _feathered_paper_patch(
    base: Image.Image, box: tuple[int, int, int, int]
) -> Image.Image:
    """Soft-erase a tight wordmark pad using nearby paper (minimal blur)."""
    w, h = base.size
    x0, y0, x1, y1 = box
    zw, zh = max(1, x1 - x0), max(1, y1 - y0)

    # Sample just below the pad — usually clean paper/grid
    sy0 = min(h - 2, y1 + 2)
    sy1 = min(h, sy0 + max(zh, 24))
    sx0 = max(0, x0)
    sx1 = min(w, x1)
    if sy1 <= sy0 or sx1 <= sx0:
        sx0, sy0 = int(w * 0.04), int(h * 0.22)
        sx1, sy1 = int(w * 0.22), int(h * 0.40)

    sample = base.crop((sx0, sy0, sx1, sy1)).resize((zw, zh), Image.Resampling.LANCZOS)

    mask = Image.new("L", (zw, zh), 0)
    draw = ImageDraw.Draw(mask)
    draw.rounded_rectangle((0, 0, zw - 1, zh - 1), radius=max(4, min(zw, zh) // 12), fill=255)
    mask = mask.filter(ImageFilter.GaussianBlur(radius=2))

    layer = Image.new("RGBA", base.size, (0, 0, 0, 0))
    sample_rgba = sample.convert("RGBA")
    sample_rgba.putalpha(mask)
    layer.paste(sample_rgba, (x0, y0), sample_rgba)
    return Image.alpha_composite(base.convert("RGBA"), layer)


def _draw_wordmark_layer(
    canvas_w: int,
    canvas_h: int,
    *,
    dark: bool = True,
) -> Image.Image:
    """Brush text on a transparent layer, supersampled for sharpness."""
    scale = RENDER_SCALE
    tw, th = canvas_w * scale, canvas_h * scale
    layer = Image.new("RGBA", (tw, th), (0, 0, 0, 0))
    draw = ImageDraw.Draw(layer)

    font_size = max(1, int(canvas_h * FONT_SIZE_FRAC * scale))
    font = ImageFont.truetype(str(_ensure_ttf()), size=font_size)
    fill = FILL_DARK if dark else FILL_LIGHT

    x = int(canvas_w * LEFT_FRAC * scale)
    y = int(canvas_h * TOP_FRAC * scale)
    spacing = font_size * LETTER_SPACING_EM

    for ch in WORDMARK:
        # Fill only — hairline stroke at this size fattens and softens the brush
        draw.text((x, y), ch, font=font, fill=fill)
        bbox = draw.textbbox((x, y), ch, font=font)
        x = bbox[2] + spacing

    return layer.resize((canvas_w, canvas_h), Image.Resampling.LANCZOS)


def composite(
    cover_path: Path,
    out_path: Path | None = None,
    *,
    clear_ai_mark: bool = False,
    dark: bool = True,
) -> Path:
    cover = Image.open(cover_path).convert("RGBA")
    cw, ch = cover.size

    if clear_ai_mark:
        # Keep clear pad above the main title — never wipe into hero headline
        cx0, cy0, cx1, cy1 = _wordmark_bbox(cw, ch)
        title_safe = int(ch * 0.16)
        cy1 = min(cy1, title_safe)
        cover = _feathered_paper_patch(cover, (cx0, cy0, cx1, cy1))

    mark = _draw_wordmark_layer(cw, ch, dark=dark)
    cover.alpha_composite(mark)

    dest = out_path or cover_path
    dest.parent.mkdir(parents=True, exist_ok=True)
    if dest.suffix.lower() in {".jpg", ".jpeg"}:
        cover.convert("RGB").save(dest, quality=98, subsampling=0, optimize=True)
    else:
        cover.save(dest)
    return dest


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("covers", nargs="+", type=Path, help="cover image(s)")
    p.add_argument("--out", type=Path, help="single-input output path")
    p.add_argument("--inplace", action="store_true", help="overwrite each input")
    p.add_argument("--light", action="store_true", help="light glyphs (dark heroes)")
    p.add_argument(
        "--clear",
        action="store_true",
        help="erase a tight pad around the slot before drawing (only if AI left fake glyphs)",
    )
    args = p.parse_args(argv)

    if args.out and len(args.covers) != 1:
        p.error("--out requires exactly one cover")

    _ensure_ttf()

    for src in args.covers:
        if not src.exists():
            print(f"missing: {src}", file=sys.stderr)
            return 1
        if args.out:
            dest = args.out
        elif args.inplace:
            dest = src
        else:
            dest = src.with_name(src.stem + "-wm" + src.suffix)
        out = composite(
            src,
            dest,
            clear_ai_mark=args.clear,
            dark=not args.light,
        )
        print(f"ok {src.name} -> {out}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
