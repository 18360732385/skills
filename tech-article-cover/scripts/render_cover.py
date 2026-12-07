#!/usr/bin/env python3
"""Render a 16:9 tech-article cover as SVG paths. Does not call any image API.

Wordmark geometry matches composite_wordmark.py (left 3.5% / top 4.5% /
size 4.2% of height / tracking 0.05em) and is drawn as MingCai Brush outlines.
Do not run composite_wordmark.py on this output — the mark is already there.

Usage (from tech-article-cover/):

  python scripts/render_cover.py ^
    --slug jvm-gc --family backend --preset aqs ^
    --title "JVM垃圾回收" --highlight "垃圾回收" ^
    --caption "分代、可达性与三种算法" --chip "JVM" ^
    --visual lanes --items "Eden::8|Survivor 0::1|Survivor 1::1|Tenured::晋升" ^
    --note "新生代复制，老年代标记"
"""

from __future__ import annotations

import argparse
import hashlib
import html
import math
import re
from dataclasses import dataclass, field
from pathlib import Path

from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.ttLib import TTFont

from composite_wordmark import (
    FONT_SIZE_FRAC,
    LEFT_FRAC,
    LETTER_SPACING_EM,
    TOP_FRAC,
    WORDMARK,
    _ensure_ttf,
)

ROOT = Path(__file__).resolve().parents[1]
W, H = 1920, 1080
TEXT = "#20242C"
MUTED = "#5E6978"
ROW = "#F4F6FA"
CARD = "#FFFFFF"

# 与 palette.md 同步。脚本拒绝表外色值。
PAPER = {"#F7F5F0", "#F4F6FA", "#EEF1F6"}
CAPSULE = {
    "#E8D5FF",
    "#D4E8FF",
    "#D8F3E8",
    "#FFE0C8",
    "#FDE7B0",
    "#FFD6DE",
    "#E0E7FF",
    "#CFFAFE",
    "#D1FAE5",
    "#F3E8FF",
    "#E0F2FE",
}
PRIMARY = {
    "#6B5CE0",
    "#3B82F6",
    "#0D9488",
    "#EA580C",
    "#DB2777",
    "#4F46E5",
    "#0891B2",
    "#65A30D",
    "#B45309",
    "#7C3AED",
    "#DC2626",
    "#06B6D4",
    "#8B5CF6",
    "#10B981",
}

# paper, capsule, primary — palette.md「Family → default picks」第一组
FAMILIES: dict[str, tuple[str, str, str]] = {
    "ai": ("#F4F6FA", "#F3E8FF", "#8B5CF6"),
    "agent": ("#F4F6FA", "#CFFAFE", "#06B6D4"),
    "backend": ("#EEF1F6", "#D4E8FF", "#0891B2"),
    "data": ("#F7F5F0", "#FFE0C8", "#DC2626"),
    "frontend": ("#F7F5F0", "#E8D5FF", "#6B5CE0"),
    "engineering": ("#EEF1F6", "#E0F2FE", "#EA580C"),
    "business": ("#F7F5F0", "#FDE7B0", "#B45309"),
    "notes": ("#F4F6FA", "#E0F2FE", "#0891B2"),
}
FAMILY_PRESET = {
    "ai": "airy",
    "agent": "aqs",
    "backend": "aqs",
    "data": "redis",
    "frontend": "airy",
    "engineering": "airy",
    "business": "redis",
    "notes": "airy",
}
# 右栏图形种类对齐 myblog tools/generate-article-covers.py 的 kind，
# 但画在浅色 mac 卡里，不使用那份脚本的深色底。
VISUALS = {
    "flow": (2, 5),
    "list": (2, 5),
    "cards": (2, 5),
    "bands": (2, 5),
    "lanes": (2, 5),
    "pipeline": (3, 3),
    "steps": (2, 4),
    "tree": (2, 5),
    "table": (2, 6),
    "bars": (2, 5),
    "kv": (2, 4),
    "code": (2, 8),
    "ring": (3, 5),
    "funnel": (2, 5),
}
_DRAW = {
    "list": "cards",
    "bands": "lanes",
}
_WORD = set("abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_-.#+")
PRESETS = ("airy", "redis", "aqs", "dense")
GEMS = {"diamond", "lock", "cube", "none"}
PRESET_GEM = {"airy": "", "redis": "diamond", "aqs": "", "dense": "diamond"}


@dataclass
class Node:
    label: str
    sub: str = ""
    ratio: float | None = None
    cells: tuple[str, ...] = field(default_factory=tuple)


@dataclass
class Face:
    font: TTFont
    upem: int
    ascent: int
    descent: int
    cmap: dict
    glyphs: object
    hmtx: object

    @classmethod
    def load(cls, path: Path | str, font_number: int = 0) -> Face:
        font = TTFont(path, fontNumber=font_number)
        return cls(
            font=font,
            upem=font["head"].unitsPerEm,
            ascent=font["hhea"].ascent,
            descent=font["hhea"].descent,
            cmap=font.getBestCmap(),
            glyphs=font.getGlyphSet(),
            hmtx=font["hmtx"],
        )

    def _gid(self, ch: str) -> str | None:
        return self.cmap.get(ord(ch))

    def advance(self, ch: str, size: float) -> float:
        gid = self._gid(ch)
        if gid is None:
            if ch == " ":
                return size * 0.33
            raise SystemExit(f"字体缺少字形：{ch!r}")
        adv, _lsb = self.hmtx[gid]
        return adv * size / self.upem

    def width(self, text: str, size: float, tracking: float = 0) -> float:
        if not text:
            return 0.0
        total = sum(self.advance(ch, size) for ch in text)
        if len(text) > 1 and tracking:
            total += tracking * (len(text) - 1)
        return total

    def paths(self, text: str, x: float, baseline: float, size: float, fill: str, tracking: float = 0) -> str:
        scale = size / self.upem
        cursor = x
        chunks: list[str] = []
        for i, ch in enumerate(text):
            gid = self._gid(ch)
            if gid is None:
                cursor += self.advance(ch, size)
                continue
            pen = SVGPathPen(self.glyphs)
            self.glyphs[gid].draw(pen)
            d = pen.getCommands()
            if d:
                d = d.replace('"', "")
                chunks.append(
                    f'<path d="{d}" fill="{fill}" '
                    f'transform="translate({cursor:.2f},{baseline:.2f}) scale({scale:.6f},{-scale:.6f})"/>'
                )
            cursor += self.advance(ch, size)
            if tracking and i < len(text) - 1:
                cursor += tracking
        return "".join(chunks)


def _hex(value: str, allowed: set[str], label: str) -> str:
    color = value.strip().upper()
    if not color.startswith("#"):
        color = "#" + color
    if color not in allowed:
        raise SystemExit(f"{label} {color} 不在 palette.md 中")
    return color


def _load_ui_faces() -> tuple[Face, Face]:
    bold_path = Path(r"C:\Windows\Fonts\msyhbd.ttc")
    regular_path = Path(r"C:\Windows\Fonts\msyh.ttc")
    if not bold_path.exists() or not regular_path.exists():
        raise SystemExit("需要 Windows 微软雅黑：msyhbd.ttc 与 msyh.ttc")
    return Face.load(bold_path, 0), Face.load(regular_path, 0)


def _piece_text(piece: str | tuple) -> str:
    return piece[1] if isinstance(piece, tuple) else piece


def _scan(text: str) -> list[str]:
    """英文单词和数字整段保留，避免把 ZooKeeper 拆成两行。"""
    out: list[str] = []
    i = 0
    while i < len(text):
        ch = text[i]
        if ch in _WORD:
            j = i + 1
            while j < len(text) and text[j] in _WORD:
                j += 1
            out.append(text[i:j])
            i = j
        elif ch == " ":
            out.append(" ")
            i += 1
        else:
            out.append(ch)
            i += 1
    return out


def _tokenize(title: str, highlight: str) -> list:
    highlight = highlight.strip()
    flat = title.replace("\n", "")
    if highlight and highlight not in flat:
        raise SystemExit(f"高亮短语不在标题中：{highlight}")
    pieces: list = []
    found = False
    for i, para in enumerate(title.split("\n")):
        if i:
            pieces.append(None)
        if highlight and highlight in para:
            pre, _, post = para.partition(highlight)
            pieces.extend(_scan(pre))
            pieces.append(("hl", highlight))
            pieces.extend(_scan(post))
            found = True
        else:
            pieces.extend(_scan(para))
    if highlight and not found:
        return _tokenize(flat, highlight)
    return pieces


def _width_of(face: Face, pieces: list, size: float) -> float:
    return sum(face.width(_piece_text(p), size) for p in pieces)


def _wrap(pieces: list, face: Face, size: float, max_w: float) -> list[list]:
    lines: list[list] = [[]]
    for piece in pieces:
        if piece is None:
            lines.append([])
            continue
        if lines[-1] and _width_of(face, lines[-1] + [piece], size) > max_w:
            lines.append([piece])
        else:
            lines[-1].append(piece)
    return [ln for ln in lines if ln]


def _line_ok(face: Face, lines: list[list], size: float, max_w: float) -> bool:
    return len(lines) <= 3 and all(_width_of(face, ln, size) <= max_w + 0.5 for ln in lines)


def _fit_title(title: str, highlight: str, face: Face, max_w: float) -> tuple[float, list[list]]:
    """优先两行且不留孤字；放不下再降字号。"""
    pieces = _tokenize(title, highlight)
    fallback: tuple[float, list[list]] | None = None
    for size in (112, 100, 88, 76, 64):
        lines = _wrap(pieces, face, size, max_w)
        if not _line_ok(face, lines, size, max_w):
            continue
        fallback = (size, lines)
        if len(lines) == 2 and _width_of(face, lines[1], size) < max_w * 0.30:
            continue
        if len(lines) == 3 and (size > 80 or _width_of(face, lines[2], size) < max_w * 0.42):
            continue
        return size, lines
    if fallback:
        return fallback
    raise SystemExit("标题过长，缩到 3 行仍放不下。缩短标题或高亮短语。")


def _baseline_box(face: Face, baseline: float, size: float) -> tuple[float, float]:
    scale = size / face.upem
    top = baseline - face.ascent * scale
    bottom = baseline - face.descent * scale
    return top, bottom


def _star(cx: float, cy: float, r: float, fill: str) -> str:
    pts = []
    for i in range(8):
        ang = -math.pi / 2 + i * math.pi / 4
        rad = r if i % 2 == 0 else r * 0.32
        pts.append(f"{cx + rad * math.cos(ang):.1f},{cy + rad * math.sin(ang):.1f}")
    return f'<polygon points="{" ".join(pts)}" fill="{fill}"/>'


def _iso_cube(cx: float, cy: float, s: float, primary: str, capsule: str, opacity: float) -> str:
    top = f"{cx},{cy - s} {cx + s},{cy - s / 2} {cx},{cy} {cx - s},{cy - s / 2}"
    left = f"{cx - s},{cy - s / 2} {cx},{cy} {cx},{cy + s} {cx - s},{cy + s / 2}"
    right = f"{cx + s},{cy - s / 2} {cx},{cy} {cx},{cy + s} {cx + s},{cy + s / 2}"
    return (
        f'<g opacity="{opacity}">'
        f'<polygon points="{top}" fill="{capsule}"/>'
        f'<polygon points="{left}" fill="{primary}" opacity="0.78"/>'
        f'<polygon points="{right}" fill="{primary}"/>'
        f"</g>"
    )


def _gem(kind: str, cx: float, cy: float, primary: str, paper: str) -> str:
    if kind == "diamond":
        return (
            f'<polygon points="{cx},{cy - 34} {cx + 28},{cy} {cx},{cy + 34} {cx - 28},{cy}" '
            f'fill="url(#gemGrad)"/>'
        )
    if kind == "lock":
        return (
            f'<path d="M {cx - 12} {cy - 2} v-9 a 12 12 0 0 1 24 0 v 9" fill="none" '
            f'stroke="{primary}" stroke-width="4" stroke-linecap="round"/>'
            f'<rect x="{cx - 18}" y="{cy - 2}" width="36" height="28" rx="7" fill="{primary}"/>'
            f'<circle cx="{cx}" cy="{cy + 11}" r="3.2" fill="{paper}"/>'
        )
    if kind == "cube":
        return _iso_cube(cx, cy, 22, primary, "#FFFFFF", 1)
    return ""


def _fit(face: Face, text: str, max_w: float, start: float, floor: float) -> float:
    size = start
    while size > floor and text and face.width(text, size) > max_w:
        size -= 1
    return size


def _place(
    face: Face,
    text: str,
    x: float,
    cy: float,
    size: float,
    fill: str,
    align: str = "left",
    box_w: float = 0.0,
) -> str:
    if not text:
        return ""
    width = face.width(text, size)
    if align == "center":
        x = x + (box_w - width) / 2
    elif align == "right":
        x = x + box_w - width
    top, bottom = _baseline_box(face, 0, size)
    baseline = cy - (top + bottom) / 2
    return face.paths(text, x, baseline, size, fill)


def _arrow(x1: float, y1: float, x2: float, y2: float, color: str) -> str:
    ang = math.atan2(y2 - y1, x2 - x1)
    gap = 8
    x2e = x2 - math.cos(ang) * gap
    y2e = y2 - math.sin(ang) * gap
    head = 9
    spread = 0.45
    p2 = (x2 - head * math.cos(ang - spread), y2 - head * math.sin(ang - spread))
    p3 = (x2 - head * math.cos(ang + spread), y2 - head * math.sin(ang + spread))
    return (
        f'<line x1="{x1:.1f}" y1="{y1:.1f}" x2="{x2e:.1f}" y2="{y2e:.1f}" '
        f'stroke="{color}" stroke-width="2.4" stroke-linecap="round" opacity="0.72"/>'
        f'<polygon points="{x2:.1f},{y2:.1f} {p2[0]:.1f},{p2[1]:.1f} {p3[0]:.1f},{p3[1]:.1f}" '
        f'fill="{color}" opacity="0.78"/>'
    )


def _panel(x: float, y: float, w: float, h: float, primary: str, *, strong: bool = False) -> str:
    return (
        f'<rect x="{x:.1f}" y="{y:.1f}" width="{w:.1f}" height="{h:.1f}" rx="14" '
        f'fill="{ROW}" stroke="{primary}" stroke-opacity="{"0.45" if strong else "0.18"}" '
        f'stroke-width="{"2" if strong else "1.2"}"/>'
    )


def _label_block(
    node: Node,
    x: float,
    y: float,
    w: float,
    h: float,
    bold: Face,
    regular: Face,
    primary: str,
    *,
    bar: bool = True,
) -> str:
    tx = x + (26 if bar else 16)
    max_w = w - (tx - x) - 14
    parts = [_panel(x, y, w, h, primary)]
    if bar:
        parts.append(
            f'<rect x="{x + 10:.1f}" y="{y + 12:.1f}" width="4" height="{max(8, h - 24):.1f}" '
            f'rx="2" fill="{primary}"/>'
        )
    if node.sub:
        ts = _fit(bold, node.label, max_w, 26, 15)
        ss = _fit(regular, node.sub, max_w, 18, 13)
        parts.append(_place(bold, node.label, tx, y + h * 0.36, ts, TEXT))
        parts.append(_place(regular, node.sub, tx, y + h * 0.70, ss, primary))
    else:
        ts = _fit(bold, node.label, max_w, 28, 15)
        parts.append(_place(bold, node.label, tx, y + h / 2, ts, TEXT))
    return "".join(parts)


def _stack(area: tuple, nodes: list[Node], bold: Face, regular: Face, primary: str, gap: float) -> str:
    x, y, w, h = area
    n = len(nodes)
    rh = (h - gap * (n - 1)) / n
    return "".join(
        _label_block(node, x, y + i * (rh + gap), w, rh, bold, regular, primary)
        for i, node in enumerate(nodes)
    )


def _flow(area: tuple, nodes: list[Node], bold: Face, regular: Face, primary: str) -> str:
    x, y, w, h = area
    n = len(nodes)
    gap = 16
    rh = (h - gap * (n - 1)) / n
    parts: list[str] = []
    for i, node in enumerate(nodes):
        ry = y + i * (rh + gap)
        cx, cy = x + 16, ry + rh / 2
        parts.append(f'<circle cx="{cx:.1f}" cy="{cy:.1f}" r="15" fill="{primary}" opacity="0.12"/>')
        parts.append(
            f'<circle cx="{cx:.1f}" cy="{cy:.1f}" r="15" fill="none" stroke="{primary}" stroke-width="1.6"/>'
        )
        num = str(i + 1)
        parts.append(_place(bold, num, cx - bold.width(num, 16) / 2, cy, 16, primary))
        parts.append(_label_block(node, x + 40, ry, w - 40, rh, bold, regular, primary, bar=False))
        if i < n - 1:
            parts.append(
                f'<line x1="{cx:.1f}" y1="{cy + 15:.1f}" x2="{cx:.1f}" y2="{ry + rh + gap - 15:.1f}" '
                f'stroke="{primary}" stroke-width="2" opacity="0.35"/>'
            )
    return "".join(parts)


def _lanes(area: tuple, nodes: list[Node], bold: Face, regular: Face, primary: str) -> str:
    x, y, w, h = area
    n = len(nodes)
    gap = 12
    rh = (h - gap * (n - 1)) / n
    parts: list[str] = []
    for i, node in enumerate(nodes):
        ry = y + i * (rh + gap)
        parts.append(_panel(x, ry, w, rh, primary))
        parts.append(
            f'<rect x="{x + 10:.1f}" y="{ry + 12:.1f}" width="4" height="{max(8, rh - 24):.1f}" '
            f'rx="2" fill="{primary}"/>'
        )
        value = node.sub
        label_w = w * (0.58 if value else 0.86)
        ts = _fit(bold, node.label, label_w, 26, 15)
        parts.append(_place(bold, node.label, x + 26, ry + rh / 2, ts, TEXT))
        if value:
            vs = _fit(regular, value, w * 0.32, 22, 14)
            parts.append(_place(regular, value, x + w - 18 - regular.width(value, vs), ry + rh / 2, vs, primary))
    return "".join(parts)


def _steps(area: tuple, nodes: list[Node], bold: Face, regular: Face, primary: str) -> str:
    x, y, w, h = area
    n = len(nodes)
    gap = 26
    bw = (w - gap * (n - 1)) / n
    bh = min(168, h * 0.72)
    by = y + (h - bh) / 2
    parts: list[str] = []
    for i, node in enumerate(nodes):
        bx = x + i * (bw + gap)
        parts.append(_panel(bx, by, bw, bh, primary, strong=i == 0))
        if node.sub:
            ts = _fit(bold, node.label, bw - 16, 22, 13)
            ss = _fit(regular, node.sub, bw - 16, 15, 11)
            parts.append(_place(bold, node.label, bx, by + bh * 0.38, ts, TEXT, "center", bw))
            parts.append(_place(regular, node.sub, bx, by + bh * 0.68, ss, primary, "center", bw))
        else:
            ts = _fit(bold, node.label, bw - 16, 24, 13)
            parts.append(_place(bold, node.label, bx, by + bh / 2, ts, TEXT, "center", bw))
        if i:
            parts.append(_arrow(bx - gap + 3, by + bh / 2, bx - 2, by + bh / 2, primary))
    return "".join(parts)


def _tree(area: tuple, nodes: list[Node], bold: Face, regular: Face, primary: str) -> str:
    x, y, w, h = area
    root, kids = nodes[0], nodes[1:]
    rw, rh = min(240, w * 0.46), 78
    rx = x + (w - rw) / 2
    ry = y + 4
    parts = [_label_block(root, rx, ry, rw, rh, bold, regular, primary, bar=False)]
    n = len(kids)
    gap = 12
    cw = (w - gap * (n - 1)) / n
    ch = 84
    cy = y + h - ch
    root_cx = rx + rw / 2
    root_bot = ry + rh
    for i, kid in enumerate(kids):
        bx = x + i * (cw + gap)
        parts.append(
            f'<line x1="{root_cx:.1f}" y1="{root_bot:.1f}" x2="{bx + cw / 2:.1f}" y2="{cy:.1f}" '
            f'stroke="{primary}" stroke-width="1.6" opacity="0.45"/>'
        )
        parts.append(_label_block(kid, bx, cy, cw, ch, bold, regular, primary, bar=False))
    return "".join(parts)


def _table(area: tuple, nodes: list[Node], bold: Face, regular: Face, primary: str) -> str:
    x, y, w, h = area
    rows = [node.cells or (node.label,) for node in nodes]
    cols = max(len(row) for row in rows)
    rh = h / len(rows)
    cw = w / cols
    parts: list[str] = []
    for r, row in enumerate(rows):
        ry = y + r * rh
        if r == 0:
            parts.append(f'<line x1="{x:.1f}" y1="{ry + rh:.1f}" x2="{x + w:.1f}" y2="{ry + rh:.1f}" stroke="{primary}" stroke-width="2" opacity="0.7"/>')
        elif r % 2 == 1:
            parts.append(f'<rect x="{x:.1f}" y="{ry:.1f}" width="{w:.1f}" height="{rh:.1f}" fill="{ROW}"/>')
        face = bold if r == 0 else regular
        fill = primary if r == 0 else TEXT
        for c in range(cols):
            cell = row[c] if c < len(row) else ""
            size = _fit(face, cell, cw - 16, 22 if r == 0 else 20, 13)
            parts.append(_place(face, cell, x + c * cw + 8, ry + rh / 2, size, fill))
    return "".join(parts)


def _bars(area: tuple, nodes: list[Node], bold: Face, regular: Face, primary: str) -> str:
    x, y, w, h = area
    n = len(nodes)
    gap = 12
    rh = (h - gap * (n - 1)) / n
    label_w = w * 0.30
    value_w = w * 0.16
    bar_x = x + label_w
    bar_w = w - label_w - value_w
    parts: list[str] = []
    for i, node in enumerate(nodes):
        ry = y + i * (rh + gap)
        ratio = 0.35 + 0.12 * i if node.ratio is None else max(0.08, min(1.0, node.ratio))
        ts = _fit(bold, node.label, label_w - 8, 22, 13)
        parts.append(_place(bold, node.label, x, ry + rh / 2, ts, TEXT))
        parts.append(
            f'<rect x="{bar_x:.1f}" y="{ry + rh / 2 - 11:.1f}" width="{bar_w:.1f}" height="22" rx="11" fill="{primary}" opacity="0.12"/>'
        )
        parts.append(
            f'<rect x="{bar_x:.1f}" y="{ry + rh / 2 - 11:.1f}" width="{max(22, bar_w * ratio):.1f}" height="22" rx="11" fill="{primary}" opacity="0.72"/>'
        )
        if node.sub:
            vs = _fit(regular, node.sub, value_w - 8, 18, 12)
            parts.append(_place(regular, node.sub, bar_x + bar_w + 8, ry + rh / 2, vs, primary))
    return "".join(parts)


def _kv(area: tuple, nodes: list[Node], bold: Face, regular: Face, primary: str) -> str:
    x, y, w, h = area
    n = len(nodes)
    gap = 14
    rh = min(78, (h - gap * (n - 1)) / n)
    block = rh * n + gap * (n - 1)
    y += (h - block) / 2
    lw = w * 0.40
    parts: list[str] = []
    for i, node in enumerate(nodes):
        ry = y + i * (rh + gap)
        parts.append(_panel(x, ry, lw, rh, primary, strong=True))
        ts = _fit(bold, node.label, lw - 20, 22, 13)
        parts.append(_place(bold, node.label, x, ry + rh / 2, ts, TEXT, "center", lw))
        parts.append(_arrow(x + lw + 8, ry + rh / 2, x + lw + 46, ry + rh / 2, primary))
        ss = _fit(regular, node.sub or node.label, w - lw - 60, 20, 13)
        parts.append(_place(regular, node.sub or node.label, x + lw + 56, ry + rh / 2, ss, MUTED))
    return "".join(parts)


def _code_face(regular: Face, lines: list[str]) -> Face:
    path = Path(r"C:\Windows\Fonts\consola.ttf")
    if not path.exists():
        return regular
    face = Face.load(path, 0)
    if all(face._gid(ch) or ch == " " for line in lines for ch in line):
        return face
    return regular


def _code(area: tuple, nodes: list[Node], regular: Face, primary: str) -> str:
    x, y, w, h = area
    lines = [node.label for node in nodes]
    face = _code_face(regular, lines)
    size = 22.0
    while size > 14 and any(face.width(line, size) > w - 28 for line in lines):
        size -= 1
    lh = min(36, h / len(lines))
    block = lh * len(lines)
    y0 = y + (h - block) / 2
    parts: list[str] = []
    for i, line in enumerate(lines):
        fill = primary if line.strip().startswith("$") else TEXT
        parts.append(_place(face, line, x + 8, y0 + i * lh + lh / 2, size, fill))
    return "".join(parts)


def _ring(area: tuple, nodes: list[Node], bold: Face, regular: Face, primary: str) -> str:
    x, y, w, h = area
    center, labs = nodes[0], nodes[1:]
    cx, cy = x + w / 2, y + h / 2
    n = len(labs)
    radius = min(w / 2 - 78, h / 2 - 48)
    bw, bh = 118, 52
    parts = [
        f'<circle cx="{cx:.1f}" cy="{cy:.1f}" r="{radius:.1f}" fill="none" stroke="{primary}" stroke-opacity="0.28" stroke-width="2"/>'
    ]
    for i, lab in enumerate(labs):
        ang = -math.pi / 2 + i * math.tau / n
        px = cx + math.cos(ang) * radius
        py = cy + math.sin(ang) * radius
        parts.append(_panel(px - bw / 2, py - bh / 2, bw, bh, primary, strong=True))
        ts = _fit(bold, lab.label, bw - 12, 18, 12)
        parts.append(_place(bold, lab.label, px - bw / 2, py, ts, TEXT, "center", bw))
    parts.append(f'<circle cx="{cx:.1f}" cy="{cy:.1f}" r="40" fill="#FFFFFF" stroke="{primary}" stroke-width="2"/>')
    cs = _fit(bold, center.label, 68, 18, 12)
    parts.append(_place(bold, center.label, cx - 34, cy, cs, primary, "center", 68))
    return "".join(parts)


def _funnel(area: tuple, nodes: list[Node], bold: Face, regular: Face, primary: str) -> str:
    x, y, w, h = area
    n = len(nodes)
    gap = 18
    rh = (h - gap * (n - 1)) / n
    parts: list[str] = []
    for i, node in enumerate(nodes):
        ratio = 1 - i * 0.16 if node.ratio is None else max(0.28, min(1.0, node.ratio))
        bw = w * (0.46 + 0.54 * ratio)
        bx = x + (w - bw) / 2
        by = y + i * (rh + gap)
        parts.append(
            f'<rect x="{bx:.1f}" y="{by:.1f}" width="{bw:.1f}" height="{rh:.1f}" rx="14" '
            f'fill="{primary}" opacity="{0.10 + i * 0.08:.2f}" stroke="{primary}" stroke-opacity="0.35"/>'
        )
        ts = _fit(bold, node.label, bw - 20, 22, 13)
        parts.append(_place(bold, node.label, bx, by + rh / 2, ts, TEXT, "center", bw))
        if i < n - 1:
            parts.append(_arrow(x + w / 2, by + rh + 1, x + w / 2, by + rh + gap - 1, primary))
    return "".join(parts)


def _pipeline(area: tuple, nodes: list[Node], bold: Face, regular: Face, primary: str) -> str:
    x, y, w, h = area
    gap = 28
    col_w = (w - gap * 2) / 3
    parts: list[str] = []
    for i, node in enumerate(nodes):
        bx = x + i * (col_w + gap)
        parts.append(_label_block(node, bx, y, col_w, h, bold, regular, primary, bar=False))
        if i < 2:
            parts.append(_arrow(bx + col_w + 4, y + h / 2, bx + col_w + gap - 4, y + h / 2, primary))
    return "".join(parts)


def _card_body(
    visual: str,
    nodes: list[Node],
    bold: Face,
    regular: Face,
    primary: str,
    note: str,
) -> str:
    kind = _DRAW.get(visual, visual)
    bottom = 508 if note else 552
    area = (28, 68, 624, bottom - 68)
    drawers = {
        "cards": lambda: _stack(area, nodes, bold, regular, primary, 12),
        "flow": lambda: _flow(area, nodes, bold, regular, primary),
        "lanes": lambda: _lanes(area, nodes, bold, regular, primary),
        "steps": lambda: _steps(area, nodes, bold, regular, primary),
        "tree": lambda: _tree(area, nodes, bold, regular, primary),
        "table": lambda: _table(area, nodes, bold, regular, primary),
        "bars": lambda: _bars(area, nodes, bold, regular, primary),
        "kv": lambda: _kv(area, nodes, bold, regular, primary),
        "code": lambda: _code(area, nodes, regular, primary),
        "ring": lambda: _ring(area, nodes, bold, regular, primary),
        "funnel": lambda: _funnel(area, nodes, bold, regular, primary),
        "pipeline": lambda: _pipeline(area, nodes, bold, regular, primary),
    }
    body = drawers[kind]()
    if not note:
        return body
    size = _fit(regular, note, 600, 20, 14)
    return body + _place(regular, note, 32, 538, size, MUTED)


def _title_svg(
    lines: list[list],
    size: float,
    face: Face,
    x: float,
    y: float,
    capsule: str,
) -> tuple[str, float]:
    parts: list[str] = []
    cursor_y = y
    for line in lines:
        scale = size / face.upem
        baseline = cursor_y + face.ascent * scale
        top, bottom = _baseline_box(face, baseline, size)
        cx = x
        for piece in line:
            text = _piece_text(piece)
            tw = face.width(text, size)
            if isinstance(piece, tuple):
                pad_x = size * 0.12
                pad_y = size * 0.08
                parts.append(
                    f'<rect x="{cx - pad_x:.1f}" y="{top - pad_y:.1f}" '
                    f'width="{tw + pad_x * 2:.1f}" height="{bottom - top + pad_y * 2:.1f}" '
                    f'rx="{(bottom - top + pad_y * 2) / 2:.1f}" fill="{capsule}"/>'
                )
            parts.append(face.paths(text, cx, baseline, size, TEXT))
            cx += tw
        cursor_y = bottom + size * 0.16
    return "".join(parts), cursor_y


def _nudge(title: str, slot: int, span: int = 14) -> tuple[int, int]:
    digest = hashlib.md5(title.encode("utf-8")).hexdigest()
    a = int(digest[slot * 2 : slot * 2 + 2], 16)
    b = int(digest[slot * 2 + 8 : slot * 2 + 10], 16)
    return (a % (span * 2 + 1)) - span, (b % (span * 2 + 1)) - span


def _decor(preset: str, capsule: str, primary: str, accent: str | None, title: str) -> str:
    orbs = 2 if preset != "dense" else 3
    sparkles = {"airy": 2, "redis": 3, "aqs": 2, "dense": 3}[preset]
    corner_cube = preset != "airy"
    spark_colors = [accent or primary, capsule, primary]
    spots = [(560, 196, 13), (1688, 250, 11), (980, 980, 12)]
    parts = [
        f'<circle cx="150" cy="980" r="210" fill="url(#orbA)"/>',
        f'<circle cx="1760" cy="120" r="170" fill="url(#orbB)"/>',
    ]
    if orbs == 3:
        parts.append('<circle cx="1760" cy="960" r="120" fill="url(#orbC)"/>')
    for i in range(sparkles):
        sx, sy, sr = spots[i]
        dx, dy = _nudge(title, i)
        sx, sy = sx + dx, sy + dy
        if sx < 980 and 240 < sy < 860:
            sy = 188 if sy < 520 else 948
        parts.append(_star(sx, sy, sr, spark_colors[i]))
    parts.append(
        f'<path d="M 80 1008 Q 230 948 420 1002" fill="none" stroke="{capsule}" '
        f'stroke-width="3" stroke-linecap="round" opacity="0.8"/>'
    )
    if corner_cube:
        parts.append(_iso_cube(1810, 990, 26, primary, capsule, 0.9))
    return "".join(parts)


def render_svg(spec: dict, bold: Face, regular: Face, brush: Face) -> str:
    paper, capsule, primary = spec["paper"], spec["capsule"], spec["primary"]
    accent = spec["accent"]
    title_x, title_max = 72, 860
    size, lines = _fit_title(spec["title"], spec["highlight"], bold, title_max)
    title_svg, after_title = _title_svg(lines, size, bold, title_x, 0, capsule)
    block = [title_svg]
    y = after_title + 8
    if spec["chip"]:
        csize = 26
        cw = bold.width(spec["chip"], csize)
        ch = 48
        baseline = y + ch / 2
        top, bottom = _baseline_box(bold, 0, csize)
        baseline = y + (ch - (bottom - top)) / 2 - top
        block.append(
            f'<rect x="{title_x}" y="{y:.1f}" width="{cw + 36:.1f}" height="{ch}" rx="24" fill="{capsule}"/>'
        )
        block.append(bold.paths(spec["chip"], title_x + 18, baseline, csize, primary))
        y += ch + 20
    if spec["caption"]:
        csize = 30
        scale = csize / regular.upem
        baseline = y + regular.ascent * scale
        block.append(regular.paths(spec["caption"], title_x, baseline, csize, MUTED))
        _top, bottom = _baseline_box(regular, baseline, csize)
        y = bottom
    block_h = y
    # Keep the stack clear of the wordmark and optically centered on the left.
    stack_top = max(168, (H - block_h) * 0.52)
    title_group = (
        f'<g id="title-block" transform="translate(0,{stack_top:.1f})">{"".join(block)}</g>'
    )

    card_x, card_y, card_w, card_h = 1048, 230, 680, 580
    gem_kind = spec["gem"]
    dots = [(28, 34, "#FF5F57"), (52, 34, "#FEBC2E"), (76, 34, "#28C840")]
    dot_svg = "".join(
        f'<circle cx="{dx}" cy="{dy}" r="6.5" fill="{col}"/>' for dx, dy, col in dots
    )
    body = _card_body(spec["visual"], spec["items"], bold, regular, primary, spec["note"])
    gem = _gem(gem_kind, -6, card_h - 78, primary, paper) if gem_kind else ""
    card = (
        f'<g id="main-card" transform="translate({card_x},{card_y}) rotate(-6,{card_w / 2},{card_h / 2})">'
        f'<rect width="{card_w}" height="{card_h}" rx="28" fill="{CARD}" filter="url(#cardShadow)"/>'
        f"{dot_svg}{body}{gem}</g>"
    )

    wm_size = H * FONT_SIZE_FRAC
    wm_x = W * LEFT_FRAC
    wm_baseline = H * TOP_FRAC + brush.ascent * (wm_size / brush.upem)
    tracking = wm_size * LETTER_SPACING_EM
    wordmark = (
        f'<g id="wordmark">{brush.paths(WORDMARK, wm_x, wm_baseline, wm_size, TEXT, tracking)}</g>'
    )
    desc_title = html.escape(spec["title"].replace("\n", ""))
    desc_items = html.escape(" | ".join(node.label for node in spec["items"]))
    return f'''<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" viewBox="0 0 {W} {H}">
  <desc id="wordmark-text">{WORDMARK}</desc>
  <desc id="headline">{desc_title}</desc>
  <desc id="visual">{html.escape(spec["visual"])}: {desc_items}</desc>
  <defs>
    <pattern id="grid" width="48" height="48" patternUnits="userSpaceOnUse">
      <path d="M 48 0 L 0 0 0 48" fill="none" stroke="#20242C" stroke-opacity="0.055" stroke-width="1"/>
    </pattern>
    <radialGradient id="mistBL" cx="0" cy="1" r="0.62">
      <stop offset="0" stop-color="{capsule}" stop-opacity="0.55"/>
      <stop offset="1" stop-color="{capsule}" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="mistTR" cx="1" cy="0" r="0.5">
      <stop offset="0" stop-color="{primary}" stop-opacity="0.16"/>
      <stop offset="1" stop-color="{primary}" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="orbA" cx="50%" cy="50%" r="50%">
      <stop offset="0" stop-color="{capsule}" stop-opacity="0.55"/>
      <stop offset="1" stop-color="{capsule}" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="orbB" cx="50%" cy="50%" r="50%">
      <stop offset="0" stop-color="{primary}" stop-opacity="0.20"/>
      <stop offset="1" stop-color="{primary}" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="orbC" cx="50%" cy="50%" r="50%">
      <stop offset="0" stop-color="{capsule}" stop-opacity="0.40"/>
      <stop offset="1" stop-color="{capsule}" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="gemGrad" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="{capsule}"/>
      <stop offset="1" stop-color="{primary}"/>
    </linearGradient>
    <filter id="cardShadow" x="-25%" y="-25%" width="160%" height="170%">
      <feDropShadow dx="0" dy="16" stdDeviation="20" flood-color="#1F2430" flood-opacity="0.13"/>
    </filter>
  </defs>
  <rect width="{W}" height="{H}" fill="{paper}"/>
  <rect width="{W}" height="{H}" fill="url(#mistBL)"/>
  <rect width="{W}" height="{H}" fill="url(#mistTR)"/>
  <rect width="{W}" height="{H}" fill="url(#grid)"/>
  {_decor(spec["preset"], capsule, primary, accent, spec["title"])}
  {wordmark}
  {title_group}
  {card}
  {_star(card_x + card_w - 24, card_y + 8, 12, accent or capsule)}
</svg>
'''


def _write_png(svg_text: str, dest: Path) -> None:
    from playwright.sync_api import sync_playwright

    html_doc = (
        "<!DOCTYPE html><html><head><meta charset='utf-8'></head>"
        "<body style='margin:0;padding:0;width:1920px;height:1080px;overflow:hidden'>"
        + svg_text.split("\n", 1)[1]
        + "</body></html>"
    )
    errors: list[str] = []
    with sync_playwright() as p:
        browser = None
        for kwargs in ({"channel": "msedge"}, {"channel": "chrome"}, {}):
            try:
                browser = p.chromium.launch(**kwargs)
                break
            except Exception as exc:
                errors.append(f"{kwargs or {'bundled': True}}: {exc}")
        if browser is None:
            raise SystemExit(
                "SVG 已写出，但本地浏览器导出 PNG 失败。这不是生图接口。\n" + "\n".join(errors)
            )
        page = browser.new_page(viewport={"width": W, "height": H}, device_scale_factor=1)
        page.set_content(html_doc, wait_until="load")
        page.locator("svg").screenshot(path=str(dest), omit_background=False)
        browser.close()
    from PIL import Image

    with Image.open(dest) as im:
        if im.size != (W, H):
            raise SystemExit(f"PNG 尺寸应为 {W}x{H}，实际 {im.size}")


def _as_ratio(text: str) -> float | None:
    try:
        value = float(text)
    except ValueError:
        return None
    if 0 < value <= 1:
        return value
    return None


def _parse_items(raw: str, visual: str) -> list[Node]:
    parts = [part.strip() for part in raw.split("|") if part.strip()]
    lo, hi = VISUALS[visual]
    if not lo <= len(parts) <= hi:
        raise SystemExit(f"{visual} 需要 {lo}–{hi} 条，实际 {len(parts)} 条")
    nodes: list[Node] = []
    for part in parts:
        if visual == "code":
            if len(part) > 48:
                raise SystemExit(f"代码行过长（≤48）：{part}")
            nodes.append(Node(part))
            continue
        cells = tuple(cell.strip() for cell in part.split("::"))
        label = cells[0]
        sub = cells[1] if len(cells) > 1 else ""
        ratio = _as_ratio(cells[-1]) if len(cells) > 1 else None
        if ratio is not None and visual in {"bars", "funnel"}:
            if len(cells) == 2 and visual == "funnel":
                sub = ""
            elif len(cells) >= 3:
                sub = cells[1]
        elif len(cells) == 2:
            sub = cells[1]
        if len(label) > 24:
            raise SystemExit(f"条目标题过长（≤24）：{label}")
        if sub and len(sub) > 28:
            raise SystemExit(f"条目说明过长（≤28）：{sub}")
        if visual == "table" and not 2 <= len(cells) <= 4:
            raise SystemExit("table 每一行用 :: 分成 2–4 列")
        nodes.append(Node(label, sub, ratio if visual in {"bars", "funnel"} else None, cells))
    if visual == "table":
        width = len(nodes[0].cells)
        if any(len(node.cells) != width for node in nodes):
            raise SystemExit("table 每一行的列数要相同")
    return nodes


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--slug", required=True)
    p.add_argument("--variant", default="a", choices=("a", "b"))
    p.add_argument("--title", required=True)
    p.add_argument("--highlight", default="")
    p.add_argument("--caption", default="")
    p.add_argument("--chip", default="")
    p.add_argument("--visual", required=True, choices=tuple(VISUALS))
    p.add_argument("--items", required=True, help="用 | 分隔；说明写成 标签::说明")
    p.add_argument("--note", default="", help="右卡底部的一句结论，不要写日期或编号")
    p.add_argument("--family", choices=tuple(FAMILIES))
    p.add_argument("--paper")
    p.add_argument("--capsule")
    p.add_argument("--primary")
    p.add_argument("--accent", help="可选，至多一个调色板内点缀色，只用于一颗星")
    p.add_argument("--preset", choices=PRESETS)
    p.add_argument("--gem", choices=sorted(GEMS), help="右卡旁的一个小物件；默认随 preset")
    p.add_argument("--dest", type=Path, help="输出目录，默认 covers/")
    p.add_argument("--svg-only", action="store_true")
    return p.parse_args(argv)


def build_spec(args: argparse.Namespace) -> dict:
    if not re.fullmatch(r"[a-z0-9]+(?:-[a-z0-9]+)*", args.slug):
        raise SystemExit("slug 只能是小写字母、数字和连字符")
    if args.family:
        paper, capsule, primary = FAMILIES[args.family]
    elif args.paper and args.capsule and args.primary:
        paper, capsule, primary = args.paper, args.capsule, args.primary
    else:
        raise SystemExit("指定 --family，或同时给出 --paper --capsule --primary")
    paper = _hex(args.paper or paper, PAPER, "paper")
    capsule = _hex(args.capsule or capsule, CAPSULE, "capsule")
    primary = _hex(args.primary or primary, PRIMARY, "primary")
    accent = _hex(args.accent, CAPSULE | PRIMARY, "accent") if args.accent else None
    title = args.title.replace("\\n", "\n").strip()
    if not title:
        raise SystemExit("标题为空")
    if len(title.replace("\n", "")) > 32:
        raise SystemExit("标题超过 32 字")
    chip = args.chip.strip()
    caption = args.caption.strip()
    if chip and len(chip) > 12:
        raise SystemExit("chip 超过 12 字")
    if caption and len(caption) > 32:
        raise SystemExit("caption 超过 32 字")
    if caption and caption == title.replace("\n", ""):
        raise SystemExit("caption 不要复述整句标题")
    note = args.note.strip()
    if len(note) > 36:
        raise SystemExit("note 超过 36 字")
    if re.search(r"NO\.\s*\d|TEST\s*\d|\d{4}-\d{2}-\d{2}", note + caption, re.I):
        raise SystemExit("caption / note 不要写日期或编号")
    preset = args.preset or FAMILY_PRESET.get(args.family or "", "airy")
    gem = "" if args.gem == "none" else (args.gem or PRESET_GEM[preset])
    return {
        "slug": args.slug,
        "variant": args.variant,
        "title": title,
        "highlight": args.highlight.strip(),
        "caption": caption,
        "note": note,
        "chip": chip,
        "visual": args.visual,
        "items": _parse_items(args.items, args.visual),
        "paper": paper,
        "capsule": capsule,
        "primary": primary,
        "accent": accent,
        "preset": preset,
        "gem": gem,
    }


def main(argv: list[str] | None = None) -> int:
    args = parse_args(argv)
    spec = build_spec(args)
    bold, regular = _load_ui_faces()
    brush = Face.load(_ensure_ttf(), 0)
    svg = render_svg(spec, bold, regular, brush)
    if WORDMARK not in svg or 'id="main-card"' not in svg or 'id="title-block"' not in svg:
        raise SystemExit("封面结构不完整")
    dest_dir = args.dest or (ROOT / "covers")
    dest_dir.mkdir(parents=True, exist_ok=True)
    stem = f"{spec['slug']}-{spec['variant']}"
    svg_path = dest_dir / f"{stem}.svg"
    svg_path.write_text(svg, encoding="utf-8")
    print(f"ok svg {svg_path}")
    if args.svg_only:
        return 0
    png_path = dest_dir / f"{stem}.png"
    _write_png(svg, png_path)
    print(f"ok png {png_path}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
