#!/usr/bin/env node
/**
 * build-guide-html — 由 guide/使用手册.md 生成 guide/使用手册.html（零依赖）。
 *
 * Usage:
 *   node scripts/build-guide-html.mjs           # 写 guide/使用手册.html
 *   node scripts/build-guide-html.mjs --check   # 磁盘 html 与 md 不同步 → exit 1
 *   node scripts/build-guide-html.mjs --help
 *
 * 单一来源是 Markdown，HTML 勿手改；<style> 与页面壳沿用既有手册页。
 * scripts/sync-skill-version.mjs 用 renderGuideHtml() 在同步后重生成，其 --check 也会因 html 落后而失败。
 *
 * 支持的 Markdown 构造 = 使用手册.md 实际用到的那些（其余构造不渲染，先改 md）：
 *   ATX 标题 #–####（H1 进 hero，H2 分节并进目录，H3/H4 带锚点）· 段落（行尾两空格 = <br />）
 *   有序 / 无序列表（按缩进嵌套）· 表格（单元格内 \| 转义）· 围栏代码块（语言 → language-*）
 *   引用块 · 分隔线 --- · 行内代码 · **粗体** · *斜体* · [链接](…)
 *   行内原生 HTML / 实体（如 &lt;）原样透传
 * 版本号取 _meta/manifest.yaml；`vX` 形式出现在 <title> / .ver / 页脚（sync-skill-version 的替换目标）。
 */
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { isCliMain } from "./lib/cli-main.mjs";
import { readSkillVersion } from "./lib/skill-version.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const SKILL_ROOT = path.resolve(__dirname, "..");
export const GUIDE_MD_REL = "guide/使用手册.md";
export const GUIDE_HTML_REL = "guide/使用手册.html";

// 既有手册页的 <style> 正文（原样复用）+ 生成体需要的补充规则。
const STYLE_BODY = `    :root {
      --bg: #0f1419;
      --bg-elev: #171e26;
      --bg-soft: #1c2530;
      --ink: #e8eef4;
      --muted: #8b9aab;
      --line: rgba(232, 238, 244, 0.1);
      --accent: #2dd4bf;
      --accent-dim: rgba(45, 212, 191, 0.14);
      --accent-hot: #5eead4;
      --warn: #f0b429;
      --danger: #f07178;
      --ok: #7fd962;
      --code-bg: #0a0e12;
      --radius: 10px;
      --max: 1120px;
      --nav-w: 248px;
      --font-display: "Outfit", "Segoe UI", sans-serif;
      --font-body: "Source Serif 4", "Noto Serif SC", Georgia, serif;
      --font-mono: "IBM Plex Mono", "Cascadia Code", Consolas, monospace;
      --shadow: 0 20px 50px rgba(0, 0, 0, 0.35);
    }

    * { box-sizing: border-box; }
    html { scroll-behavior: smooth; }
    body {
      margin: 0;
      color: var(--ink);
      font-family: var(--font-body);
      font-size: 17px;
      line-height: 1.7;
      background:
        radial-gradient(1200px 600px at 12% -10%, rgba(45, 212, 191, 0.16), transparent 55%),
        radial-gradient(900px 500px at 100% 0%, rgba(56, 189, 248, 0.1), transparent 50%),
        linear-gradient(180deg, #121820 0%, var(--bg) 28%, #0c1015 100%);
      min-height: 100vh;
    }

    a { color: var(--accent-hot); text-decoration-thickness: 1px; text-underline-offset: 3px; }
    a:hover { color: #99f6e4; }

    .topbar {
      position: sticky;
      top: 0;
      z-index: 40;
      backdrop-filter: blur(14px);
      background: rgba(15, 20, 25, 0.82);
      border-bottom: 1px solid var(--line);
      display: flex;
      align-items: center;
      gap: 1rem;
      padding: 0.7rem 1.25rem;
    }
    .brand {
      font-family: var(--font-display);
      font-weight: 800;
      letter-spacing: -0.03em;
      font-size: 1.05rem;
      color: var(--ink);
      text-decoration: none;
      white-space: nowrap;
    }
    .brand span { color: var(--accent); }
    .search {
      flex: 1;
      max-width: 420px;
      position: relative;
    }
    .search input {
      width: 100%;
      border: 1px solid var(--line);
      background: var(--bg-elev);
      color: var(--ink);
      border-radius: 999px;
      padding: 0.55rem 1rem 0.55rem 2.35rem;
      font-family: var(--font-mono);
      font-size: 0.82rem;
      outline: none;
    }
    .search input:focus { border-color: var(--accent); box-shadow: 0 0 0 3px var(--accent-dim); }
    .search::before {
      content: "⌕";
      position: absolute;
      left: 0.9rem;
      top: 50%;
      transform: translateY(-50%);
      color: var(--muted);
      font-size: 0.95rem;
    }
    .ver {
      font-family: var(--font-mono);
      font-size: 0.75rem;
      color: var(--muted);
      border: 1px solid var(--line);
      padding: 0.25rem 0.55rem;
      border-radius: 999px;
      white-space: nowrap;
    }
    .menu-btn {
      display: none;
      border: 1px solid var(--line);
      background: var(--bg-elev);
      color: var(--ink);
      border-radius: 8px;
      padding: 0.4rem 0.65rem;
      font-family: var(--font-mono);
      font-size: 0.75rem;
      cursor: pointer;
    }

    .shell {
      max-width: calc(var(--max) + var(--nav-w) + 3rem);
      margin: 0 auto;
      display: grid;
      grid-template-columns: var(--nav-w) minmax(0, 1fr);
      gap: 2rem;
      padding: 1.5rem 1.25rem 4rem;
    }

    .nav {
      position: sticky;
      top: 4.2rem;
      align-self: start;
      max-height: calc(100vh - 5rem);
      overflow: auto;
      padding-right: 0.35rem;
    }
    .nav h2 {
      font-family: var(--font-display);
      font-size: 0.72rem;
      text-transform: uppercase;
      letter-spacing: 0.12em;
      color: var(--muted);
      margin: 0 0 0.75rem;
      font-weight: 600;
    }
    .nav a {
      display: block;
      color: var(--muted);
      text-decoration: none;
      font-family: var(--font-display);
      font-size: 0.88rem;
      padding: 0.38rem 0.55rem;
      border-radius: 8px;
      border-left: 2px solid transparent;
      margin-bottom: 0.15rem;
      transition: color .2s, background .2s, border-color .2s;
    }
    .nav a:hover, .nav a.active {
      color: var(--ink);
      background: var(--accent-dim);
      border-left-color: var(--accent);
    }

    .hero {
      position: relative;
      padding: 2.4rem 0 2rem;
      margin-bottom: 1.5rem;
      border-bottom: 1px solid var(--line);
      animation: rise .7s ease both;
    }
    .hero::before {
      content: "";
      position: absolute;
      inset: -10% -5% auto auto;
      width: min(420px, 70vw);
      height: 220px;
      background:
        linear-gradient(135deg, rgba(45, 212, 191, 0.18), transparent 60%),
        radial-gradient(circle at 70% 40%, rgba(56, 189, 248, 0.2), transparent 55%);
      filter: blur(2px);
      pointer-events: none;
      animation: drift 10s ease-in-out infinite alternate;
    }
    .kicker {
      font-family: var(--font-mono);
      font-size: 0.78rem;
      color: var(--accent);
      letter-spacing: 0.08em;
      text-transform: uppercase;
      margin: 0 0 0.85rem;
    }
    .hero h1 {
      font-family: var(--font-display);
      font-weight: 800;
      font-size: clamp(2.4rem, 6vw, 3.6rem);
      letter-spacing: -0.045em;
      line-height: 1.05;
      margin: 0 0 0.9rem;
    }
    .hero h1 em {
      font-style: normal;
      color: var(--accent);
    }
    .lede {
      max-width: 40rem;
      color: var(--muted);
      font-size: 1.08rem;
      margin: 0 0 1.25rem;
    }
    .chips {
      display: flex;
      flex-wrap: wrap;
      gap: 0.5rem;
    }
    .chip {
      font-family: var(--font-mono);
      font-size: 0.72rem;
      color: var(--ink);
      background: var(--bg-soft);
      border: 1px solid var(--line);
      border-radius: 999px;
      padding: 0.35rem 0.7rem;
    }
    .chip.ok { border-color: rgba(127, 217, 98, 0.35); color: var(--ok); }
    .chip.warn { border-color: rgba(240, 180, 41, 0.35); color: var(--warn); }

    section {
      scroll-margin-top: 4.5rem;
      padding: 1.6rem 0 0.6rem;
      animation: rise .55s ease both;
    }
    section h2 {
      font-family: var(--font-display);
      font-size: 1.55rem;
      letter-spacing: -0.03em;
      margin: 0 0 0.85rem;
      padding-bottom: 0.45rem;
      border-bottom: 1px solid var(--line);
    }
    section h3 {
      font-family: var(--font-display);
      font-size: 1.12rem;
      margin: 1.5rem 0 0.55rem;
      letter-spacing: -0.02em;
    }
    p { margin: 0.7rem 0; }
    strong { font-weight: 700; }
    ol, ul { margin: 0.55rem 0 0.9rem; padding-left: 1.25rem; }
    li { margin: 0.28rem 0; }
    li::marker { color: var(--accent); }

    .callout {
      border: 1px solid rgba(45, 212, 191, 0.28);
      background: linear-gradient(120deg, var(--accent-dim), transparent 70%), var(--bg-elev);
      border-radius: var(--radius);
      padding: 0.95rem 1.1rem;
      margin: 1rem 0;
      box-shadow: var(--shadow);
    }
    .callout.warn {
      border-color: rgba(240, 180, 41, 0.35);
      background: linear-gradient(120deg, rgba(240, 180, 41, 0.1), transparent 70%), var(--bg-elev);
    }
    .callout .label {
      font-family: var(--font-mono);
      font-size: 0.72rem;
      letter-spacing: 0.06em;
      text-transform: uppercase;
      color: var(--accent);
      margin-bottom: 0.25rem;
    }
    .callout.warn .label { color: var(--warn); }

    .table-wrap {
      overflow-x: auto;
      margin: 0.9rem 0 1.2rem;
      border: 1px solid var(--line);
      border-radius: var(--radius);
      background: var(--bg-elev);
    }
    table {
      width: 100%;
      border-collapse: collapse;
      font-size: 0.92rem;
      min-width: 560px;
    }
    th, td {
      text-align: left;
      padding: 0.7rem 0.85rem;
      border-bottom: 1px solid var(--line);
      vertical-align: top;
    }
    th {
      font-family: var(--font-display);
      font-weight: 600;
      font-size: 0.8rem;
      color: var(--muted);
      background: var(--bg-soft);
      letter-spacing: 0.02em;
    }
    tr:last-child td { border-bottom: none; }
    tr:hover td { background: rgba(45, 212, 191, 0.04); }
    code, .mono {
      font-family: var(--font-mono);
      font-size: 0.86em;
      background: var(--code-bg);
      border: 1px solid var(--line);
      border-radius: 5px;
      padding: 0.08em 0.35em;
    }
    pre {
      margin: 0.9rem 0;
      padding: 1rem 1.1rem;
      overflow-x: auto;
      background: var(--code-bg);
      border: 1px solid var(--line);
      border-radius: var(--radius);
      font-family: var(--font-mono);
      font-size: 0.82rem;
      line-height: 1.55;
      color: #d7e2ec;
    }
    pre code { background: none; border: none; padding: 0; font-size: inherit; }

    .faq details {
      border: 1px solid var(--line);
      border-radius: var(--radius);
      background: var(--bg-elev);
      margin: 0.55rem 0;
      overflow: hidden;
    }
    .faq summary {
      cursor: pointer;
      list-style: none;
      font-family: var(--font-display);
      font-weight: 600;
      padding: 0.85rem 1rem;
      position: relative;
    }
    .faq summary::-webkit-details-marker { display: none; }
    .faq summary::after {
      content: "+";
      position: absolute;
      right: 1rem;
      top: 50%;
      transform: translateY(-50%);
      color: var(--accent);
      font-family: var(--font-mono);
    }
    .faq details[open] summary::after { content: "–"; }
    .faq .ans {
      padding: 0 1rem 1rem;
      color: var(--muted);
      border-top: 1px solid var(--line);
    }
    .faq .ans p:first-child { margin-top: 0.85rem; }

    .steps {
      counter-reset: step;
      list-style: none;
      padding: 0;
    }
    .steps li {
      counter-increment: step;
      position: relative;
      padding: 0.55rem 0 0.55rem 2.6rem;
      border-left: 1px dashed rgba(45, 212, 191, 0.35);
      margin-left: 0.7rem;
    }
    .steps li::before {
      content: counter(step);
      position: absolute;
      left: -0.7rem;
      top: 0.55rem;
      width: 1.4rem;
      height: 1.4rem;
      border-radius: 50%;
      background: var(--accent);
      color: #06241f;
      font-family: var(--font-mono);
      font-size: 0.72rem;
      font-weight: 600;
      display: grid;
      place-items: center;
    }

    .tool-grid {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 0.75rem;
      margin: 1rem 0 1.25rem;
    }
    .tool {
      border: 1px solid var(--line);
      background: var(--bg-elev);
      border-radius: var(--radius);
      padding: 0.9rem 1rem;
      transition: transform .2s ease, border-color .2s ease;
    }
    .tool:hover {
      transform: translateY(-2px);
      border-color: rgba(45, 212, 191, 0.4);
    }
    .tool .name {
      font-family: var(--font-display);
      font-weight: 700;
      margin-bottom: 0.2rem;
    }
    .tool .id {
      font-family: var(--font-mono);
      font-size: 0.72rem;
      color: var(--accent);
      margin-bottom: 0.45rem;
    }
    .tool p {
      margin: 0;
      font-size: 0.88rem;
      color: var(--muted);
    }

    .dash-preview {
      margin: 1.25rem 0 0;
      border: 1px solid rgba(45, 212, 191, 0.28);
      border-radius: var(--radius);
      background:
        linear-gradient(160deg, rgba(45, 212, 191, 0.08), transparent 45%),
        var(--bg-elev);
      overflow: hidden;
      box-shadow: var(--shadow);
    }
    .dash-preview .dash-head {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0.5rem 0.75rem;
      padding: 0.75rem 1rem;
      border-bottom: 1px solid var(--line);
      font-family: var(--font-mono);
      font-size: 0.72rem;
      color: var(--muted);
    }
    .dash-preview .dash-tabs {
      display: flex;
      gap: 0.35rem;
      flex-wrap: wrap;
    }
    .dash-preview .dash-tab {
      border: 1px solid var(--line);
      border-radius: 6px;
      padding: 0.2rem 0.5rem;
      color: var(--muted);
    }
    .dash-preview .dash-tab.on {
      color: #06241f;
      background: var(--accent);
      border-color: var(--accent);
      font-weight: 600;
    }
    .dash-preview .dash-body { padding: 1rem 1.1rem 1.15rem; }
    .dash-preview .verdict-row {
      display: grid;
      grid-template-columns: auto 1fr;
      gap: 0.85rem;
      align-items: start;
      margin-bottom: 0.9rem;
    }
    .dash-preview .badge {
      font-family: var(--font-display);
      font-weight: 700;
      font-size: 0.92rem;
      padding: 0.55rem 0.75rem;
      border-radius: 8px;
      background: rgba(127, 217, 98, 0.15);
      border: 1px solid rgba(127, 217, 98, 0.45);
      color: var(--ok);
      white-space: nowrap;
    }
    .dash-preview .badge.no {
      background: rgba(240, 180, 41, 0.12);
      border-color: rgba(240, 180, 41, 0.4);
      color: var(--warn);
    }
    .dash-preview .verdict-row p {
      margin: 0 0 0.35rem;
      font-size: 0.95rem;
    }
    .dash-preview .verdict-row .sub {
      color: var(--muted);
      font-size: 0.86rem;
    }
    .dash-kpis {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 0.55rem;
    }
    .dash-kpi {
      border: 1px solid var(--line);
      border-radius: 8px;
      padding: 0.65rem 0.75rem;
      background: var(--bg-soft);
    }
    .dash-kpi .k {
      font-family: var(--font-mono);
      font-size: 0.68rem;
      color: var(--muted);
      margin-bottom: 0.2rem;
    }
    .dash-kpi .v {
      font-family: var(--font-display);
      font-weight: 700;
      font-size: 1.05rem;
    }
    .dash-kpi .v.ok { color: var(--ok); }
    .dash-kpi .v.warn { color: var(--warn); }
    .dash-kpi .note {
      margin-top: 0.25rem;
      font-size: 0.78rem;
      color: var(--muted);
    }
    .dash-legend {
      margin: 0.9rem 0 0;
      font-size: 0.88rem;
      color: var(--muted);
    }
    .dash-legend strong { color: var(--ink); }

    @media (max-width: 720px) {
      .dash-preview .verdict-row { grid-template-columns: 1fr; }
      .dash-kpis { grid-template-columns: 1fr; }
    }

    .footer {
      margin-top: 2.5rem;
      padding-top: 1.2rem;
      border-top: 1px solid var(--line);
      color: var(--muted);
      font-size: 0.9rem;
    }

    .mark { background: rgba(240, 180, 41, 0.35); color: inherit; border-radius: 3px; }

    @keyframes rise {
      from { opacity: 0; transform: translateY(10px); }
      to { opacity: 1; transform: none; }
    }
    @keyframes drift {
      from { transform: translate(0, 0); opacity: 0.85; }
      to { transform: translate(-18px, 10px); opacity: 1; }
    }

    @media (max-width: 920px) {
      .shell { grid-template-columns: 1fr; padding-top: 0.75rem; }
      .nav {
        position: fixed;
        inset: 3.3rem auto 0 0;
        width: min(86vw, 300px);
        background: rgba(15, 20, 25, 0.96);
        border-right: 1px solid var(--line);
        padding: 1rem;
        z-index: 35;
        transform: translateX(-105%);
        transition: transform .25s ease;
        max-height: none;
      }
      body.nav-open .nav { transform: none; }
      .menu-btn { display: inline-block; }
      .tool-grid { grid-template-columns: 1fr; }
      .search { max-width: none; }
    }

    @media print {
      .topbar, .nav, .menu-btn { display: none !important; }
      .shell { display: block; max-width: none; }
      body { background: #fff; color: #111; }
      a { color: #0f766e; }
      .hero::before { display: none; }
      .callout, .table-wrap, .tool, .faq details { box-shadow: none; background: #f7f7f7; color: #111; }
    }

    /* —— 生成体（build-guide-html：正文来自 guide/使用手册.md）—— */
    section h4 { font-family: var(--font-display); font-size: 1rem; margin: 1.25rem 0 0.45rem; letter-spacing: -0.01em; }
    section h5, section h6 { font-family: var(--font-display); font-size: 0.95rem; margin: 1.1rem 0 0.4rem; }
    section blockquote, .hero blockquote {
      border-left: 3px solid var(--accent);
      background: var(--bg-elev);
      color: var(--muted);
      margin: 1rem 0;
      padding: 0.6rem 1rem;
      border-radius: 0 var(--radius) var(--radius) 0;
    }
    blockquote p { margin: 0.25rem 0; }
    hr { border: 0; border-top: 1px solid var(--line); margin: 1.6rem 0; }
    li > ul, li > ol { margin: 0.25rem 0; }
    li > p { margin: 0.3rem 0; }`
// 既有手册页的 <script> 正文（目录高亮 / 搜索，原样复用）。
const SCRIPT_BODY = `    (function () {
      const btn = document.getElementById("menuBtn");
      const nav = document.getElementById("sideNav");
      const links = [...nav.querySelectorAll("a")];
      const sections = links.map((a) => document.querySelector(a.getAttribute("href"))).filter(Boolean);

      btn.addEventListener("click", () => document.body.classList.toggle("nav-open"));
      links.forEach((a) => a.addEventListener("click", () => document.body.classList.remove("nav-open")));

      const io = new IntersectionObserver((entries) => {
        entries.forEach((e) => {
          if (!e.isIntersecting) return;
          const id = "#" + e.target.id;
          links.forEach((a) => a.classList.toggle("active", a.getAttribute("href") === id));
        });
      }, { rootMargin: "-30% 0px -55% 0px", threshold: 0.01 });
      sections.forEach((s) => io.observe(s));

      const input = document.getElementById("q");
      let marks = [];
      function clearMarks() {
        marks.forEach((m) => {
          const p = m.parentNode;
          if (!p) return;
          p.replaceChild(document.createTextNode(m.textContent), m);
          p.normalize();
        });
        marks = [];
      }
      function walk(node, q) {
        if (node.nodeType === Node.TEXT_NODE) {
          const text = node.nodeValue;
          const idx = text.toLowerCase().indexOf(q);
          if (idx < 0 || !text.trim()) return;
          const range = document.createRange();
          range.setStart(node, idx);
          range.setEnd(node, idx + q.length);
          const mark = document.createElement("span");
          mark.className = "mark";
          range.surroundContents(mark);
          marks.push(mark);
          return;
        }
        if (node.nodeType !== Node.ELEMENT_NODE) return;
        if (["SCRIPT", "STYLE", "NAV", "INPUT"].includes(node.tagName)) return;
        [...node.childNodes].forEach((c) => walk(c, q));
      }
      input.addEventListener("input", () => {
        clearMarks();
        const q = input.value.trim().toLowerCase();
        if (q.length < 2) return;
        walk(document.querySelector("main"), q);
        if (marks[0]) marks[0].scrollIntoView({ behavior: "smooth", block: "center" });
      });
    })();`;

function printHelp() {
  console.log(`Usage: node scripts/build-guide-html.mjs [--check] [--help]

SSOT: guide/使用手册.md → guide/使用手册.html（版本取 _meta/manifest.yaml）
--check  磁盘 html 与按 md 重新生成的结果不一致 → exit 1（CRLF/LF 差异忽略）`);
}

// ---------- 文本工具 ----------

function escapeHtml(s) {
  return String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** GitHub 风格锚点：小写；去掉字母 / 数字 / 空格 / 连字符 / 下划线以外的字符；空格 → 连字符。 */
export function slugify(text) {
  const plain = String(text)
    .replace(/`([^`]*)`/g, "$1")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\*\*|__/g, "")
    .toLowerCase();
  return plain
    .replace(/[^\p{L}\p{M}\p{N}\p{Pc} -]/gu, "")
    .trim()
    .replace(/ /g, "-");
}

/** 同一页内重名锚点依次加 -1 / -2（与 GitHub 一致）；`used` 跨调用累计。 */
function anchorId(text, used) {
  const base = slugify(text) || "section";
  const n = used.get(base) || 0;
  used.set(base, n + 1);
  return n === 0 ? base : `${base}-${n}`;
}

export function normalizeEol(text) {
  return String(text).replace(/\r\n/g, "\n");
}

function eolOf(text) {
  return text.includes("\r\n") ? "\r\n" : "\n";
}

function withEol(text, eol) {
  return eol === "\r\n" ? text.replace(/\n/g, "\r\n") : text;
}

/** 整块缩进；<pre> 内部的续行不动（代码内容逐字保留）。 */
function indentBlock(html, n) {
  const pad = " ".repeat(n);
  let inPre = false;
  return html
    .split("\n")
    .map((l) => {
      if (inPre) {
        if (l.includes("</pre>")) inPre = false;
        return l;
      }
      if (/<pre>/.test(l) && !l.includes("</pre>")) inPre = true;
      return l ? pad + l : l;
    })
    .join("\n");
}

// ---------- 行内 ----------

const CODE_SPAN_RE = /(`+)([\s\S]*?)\1(?!`)/g;
const RAW_HTML_RE = /(<\/?[a-zA-Z][^>]*>|<!--[\s\S]*?-->)/g;
const LINK_RE = /\[([^\]\n]*)\]\(([^)\s]+)(?:\s+"([^"]*)")?\)/g;
const STRONG_RE = /\*\*(?=\S)([\s\S]*?\S)\*\*/g;
const EM_RE = /\*(?=\S)([^*\n]*?\S)\*(?!\*)/g;

/** 行内渲染：代码 / 粗体 / 斜体 / 链接；原生 HTML 与实体原样透传。 */
function renderInline(src) {
  // 生成的标签、代码段、原生 HTML、实体、反斜杠转义都先存入 stash 并换成占位符，
  // 最后只转义剩下的纯文本，再还原占位符（避免标签被二次转义或 * 被二次解析）。
  const stash = [];
  const keep = (html) => {
    stash.push(html);
    return `\u0000${stash.length - 1}\u0000`;
  };
  const inline = (text) => {
    let out = text.replace(LINK_RE, (_, label, url, title) => {
      const t = title ? ` title="${escapeHtml(title)}"` : "";
      return keep(`<a href="${escapeHtml(url)}"${t}>${escapeHtml(inline(label))}</a>`);
    });
    out = out.replace(STRONG_RE, (_, body) => keep(`<strong>${escapeHtml(inline(body))}</strong>`));
    out = out.replace(EM_RE, (_, body) => keep(`<em>${escapeHtml(inline(body))}</em>`));
    return out;
  };
  let text = String(src).replace(CODE_SPAN_RE, (_, tick, body) => keep("<code>" + escapeHtml(body.replace(/^ (.*) $/s, "$1")) + "</code>"));
  text = text.replace(RAW_HTML_RE, (m) => keep(m));
  text = text.replace(/\\([\\`*_{}[\]()#+\-.!|>~])/g, (_, ch) => keep(escapeHtml(ch)));
  text = text.replace(/&#?\w+;/g, (m) => keep(m));
  let out = escapeHtml(inline(text));
  // 嵌套的标签（链接内含粗体 / 代码等）要逐层还原
  for (let guard = 0; /\u0000\d+\u0000/.test(out) && guard < 50; guard++) {
    out = out.replace(/\u0000(\d+)\u0000/g, (_, k) => stash[k]);
  }
  return out;
}

// ---------- 块级解析 ----------

const RE_HEADING = /^(#{1,6})\s+(.*?)\s*#*\s*$/;
const RE_FENCE = /^\s{0,3}(`{3,}|~{3,})\s*([\w+-]*)\s*$/;
const RE_HR = /^\s{0,3}([-*_])(\s*\1){2,}\s*$/;
const RE_LIST_ITEM = /^(\s*)([-*+]|\d{1,9}[.)])\s+(.*)$/;
const RE_QUOTE = /^\s{0,3}>\s?(.*)$/;
const RE_TABLE_ROW = /^\s*\|/;
const RE_TABLE_SEP = /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/;
const RE_HTML_BLOCK =
  /^\s{0,3}(<!--|<\/?(?:div|p|ul|ol|li|table|thead|tbody|tr|td|th|pre|blockquote|details|summary|section|article|aside|figure|hr|br|h[1-6])\b|[a-zA-Z][^>]*>\s*$)/;

function leadingSpaces(line) {
  return line.length - line.trimStart().length;
}

function splitRow(line) {
  return line
    .trim()
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split(/(?<!\\)\|/)
    .map((c) => c.trim().replace(/\\\|/g, "|"));
}

function isTableStart(lines, i) {
  return RE_TABLE_ROW.test(lines[i]) && i + 1 < lines.length && RE_TABLE_SEP.test(lines[i + 1]);
}

function isBlockStart(line) {
  return (
    RE_HEADING.test(line) ||
    RE_FENCE.test(line) ||
    RE_HR.test(line) ||
    RE_QUOTE.test(line) ||
    RE_LIST_ITEM.test(line) ||
    RE_HTML_BLOCK.test(line)
  );
}

/** 从 `start` 起解析一个列表；返回 [block, 下一起始行号]。 */
function parseList(lines, start) {
  const first = RE_LIST_ITEM.exec(lines[start]);
  const listIndent = first[1].length;
  const ordered = /\d/.test(first[2]);
  const startNum = ordered ? parseInt(first[2], 10) : 1;
  const items = [];
  let i = start;
  while (i < lines.length) {
    const m = RE_LIST_ITEM.exec(lines[i]);
    if (!m || m[1].length !== listIndent || /\d/.test(m[2]) !== ordered) break;
    const contentIndent = listIndent + m[2].length + 1;
    const itemLines = [" ".repeat(contentIndent) + m[3]];
    i++;
    while (i < lines.length) {
      const l = lines[i];
      if (!l.trim()) {
        // 空行后若仍有本项缩进的续行 → 仍在本项内；否则列表项结束
        let j = i;
        while (j < lines.length && !lines[j].trim()) j++;
        if (j < lines.length && leadingSpaces(lines[j]) >= contentIndent) {
          itemLines.push("");
          i++;
          continue;
        }
        break;
      }
      const ind = leadingSpaces(l);
      if (ind >= contentIndent) {
        itemLines.push(l.slice(contentIndent));
      } else if (ind > listIndent) {
        itemLines.push(" ".repeat(contentIndent - ind) + l);
      } else if (RE_LIST_ITEM.test(l)) {
        break;
      } else {
        // 惰性续行：未缩进的正文行紧随列表项 → 归入该项
        itemLines.push(l);
      }
      i++;
    }
    items.push({ blocks: parseBlocks(itemLines) });
  }
  return [{ type: "list", ordered, start: startNum, items }, i];
}

function parseBlocks(lines) {
  const blocks = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) {
      i++;
      continue;
    }
    let m;
    if ((m = RE_FENCE.exec(line))) {
      const close = new RegExp(`^\\s{0,3}${m[1][0]}{${m[1].length},}\\s*$`);
      const body = [];
      i++;
      while (i < lines.length && !close.test(lines[i])) {
        body.push(lines[i]);
        i++;
      }
      i++; // 收尾围栏（缺失则已到文末）
      blocks.push({ type: "code", lang: m[2], lines: body });
    } else if ((m = RE_HEADING.exec(line))) {
      blocks.push({ type: "heading", level: m[1].length, text: m[2].trim() });
      i++;
    } else if (RE_HR.test(line)) {
      blocks.push({ type: "hr" });
      i++;
    } else if (RE_QUOTE.test(line)) {
      const inner = [];
      while (i < lines.length && RE_QUOTE.test(lines[i])) {
        inner.push(lines[i].replace(RE_QUOTE, "$1"));
        i++;
      }
      blocks.push({ type: "quote", lines: inner });
    } else if (isTableStart(lines, i)) {
      const header = splitRow(line);
      i += 2;
      const rows = [];
      while (i < lines.length && RE_TABLE_ROW.test(lines[i])) {
        rows.push(splitRow(lines[i]));
        i++;
      }
      blocks.push({ type: "table", header, rows });
    } else if (RE_HTML_BLOCK.test(line)) {
      const buf = [];
      while (i < lines.length && lines[i].trim()) {
        buf.push(lines[i]);
        i++;
      }
      blocks.push({ type: "html", lines: buf });
    } else if (RE_LIST_ITEM.test(line)) {
      const [block, next] = parseList(lines, i);
      blocks.push(block);
      i = next;
    } else {
      const para = [];
      while (i < lines.length && lines[i].trim() && !isBlockStart(lines[i]) && !isTableStart(lines, i)) {
        para.push(lines[i].trimStart());
        i++;
      }
      blocks.push({ type: "para", lines: para });
    }
  }
  return blocks;
}

// ---------- 块级渲染 ----------

function renderParagraph(lines) {
  const parts = [];
  lines.forEach((line, k) => {
    parts.push(renderInline(line.trimEnd()));
    if (k < lines.length - 1) parts.push(/\s{2,}$/.test(line) ? "<br />\n" : "\n");
  });
  return "<p>" + parts.join("") + "</p>";
}

function renderTable(block) {
  const head = block.header.map((c) => `<th>${renderInline(c)}</th>`).join("");
  const rows = block.rows
    .map((r) => `      <tr>${r.map((c) => `<td>${renderInline(c)}</td>`).join("")}</tr>`)
    .join("\n");
  return [
    '<div class="table-wrap">',
    "  <table>",
    "    <thead>",
    `      <tr>${head}</tr>`,
    "    </thead>",
    "    <tbody>",
    rows,
    "    </tbody>",
    "  </table>",
    "</div>",
  ].join("\n");
}

function renderList(block) {
  const tag = block.ordered ? "ol" : "ul";
  const open = block.ordered && block.start !== 1 ? `<ol start="${block.start}">` : `<${tag}>`;
  const items = block.items.map((item) => {
    // 紧凑列表：首段不包 <p>；其后的段落 / 嵌套列表原样渲染
    const inner = item.blocks
      .map((b, k) => (b.type === "para" && k === 0 ? renderParagraph(b.lines).replace(/^<p>|<\/p>$/g, "") : renderBlock(b)))
      .join("\n");
    return `  <li>${inner}</li>`;
  });
  return [open, ...items, `</${tag}>`].join("\n");
}

function renderBlock(block) {
  switch (block.type) {
    case "heading":
      return `<h${block.level}${block.id ? ` id="${block.id}"` : ""}>${renderInline(block.text)}</h${block.level}>`;
    case "para":
      return renderParagraph(block.lines);
    case "code": {
      const cls = block.lang ? ` class="language-${escapeHtml(block.lang)}"` : "";
      return `<pre><code${cls}>${escapeHtml(block.lines.join("\n"))}</code></pre>`;
    }
    case "hr":
      return "<hr />";
    case "quote":
      return `<blockquote>\n${indentBlock(parseBlocks(block.lines).map(renderBlock).join("\n"), 2)}\n</blockquote>`;
    case "list":
      return renderList(block);
    case "table":
      return renderTable(block);
    case "html":
      return block.lines.join("\n");
    default:
      return "";
  }
}

function renderTitle(title) {
  const m = /^(harness-eng)\s+(.+)$/.exec(title);
  return m ? `harness<em>-eng</em><br />${escapeHtml(m[2])}` : escapeHtml(title);
}

// ---------- 页面 ----------

/**
 * Markdown → 完整 HTML 页（LF 行尾）。`version` 只用于 <title> / .ver / 页脚的 `vX`。
 * @param {string} mdText
 * @param {string} version
 */
export function renderGuideHtml(mdText, version) {
  const blocks = parseBlocks(normalizeEol(mdText).split("\n"));
  const h1 = blocks.find((b) => b.type === "heading" && b.level === 1);
  const title = h1 ? h1.text : "harness-eng 使用手册";
  const firstH2 = blocks.findIndex((b) => b.type === "heading" && b.level === 2);
  const split = firstH2 < 0 ? blocks.length : firstH2;
  const preamble = blocks.slice(0, split).filter((b) => b !== h1 && b.type !== "hr");
  const rest = blocks.slice(split);

  // 锚点：带编号的 H2 → s<N>（沿用 #s6 等既有外链）；其余 H2 与 H3+ → GitHub 风格 slug（重名加 -1）。
  const used = new Map();
  for (const b of rest) {
    if (b.type !== "heading" || b.level < 2) continue;
    const numbered = b.level === 2 && /^(\d+)[.、]\s/.exec(b.text);
    b.id = numbered ? `s${numbered[1]}` : anchorId(b.text, used);
  }

  const sections = [];
  for (const b of rest) {
    if (b.type === "heading" && b.level === 2) sections.push({ id: b.id, title: b.text, blocks: [] });
    else if (sections.length) sections[sections.length - 1].blocks.push(b);
    else preamble.push(b);
  }
  for (const sec of sections) {
    // 分节处的分隔线不渲染（<section> 已是分节）
    const last = sec.blocks[sec.blocks.length - 1];
    if (last && last.type === "hr") sec.blocks.pop();
  }

  const ver = escapeHtml(version);
  const nav = sections.map((sec) => `      <a href="#${sec.id}">${renderInline(sec.title)}</a>`).join("\n");
  const hero = preamble.map((b) => indentBlock(renderBlock(b), 8)).join("\n");
  const body = sections
    .map((sec) => {
      const lines = [`      <section id="${sec.id}">`, `        <h2>${renderInline(sec.title)}</h2>`];
      const inner = sec.blocks.map(renderBlock).join("\n");
      if (inner) lines.push(indentBlock(inner, 8));
      lines.push("      </section>");
      return lines.join("\n");
    })
    .join("\n\n");

  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(title)} · v${ver}</title>
  <meta name="description" content="harness-eng：把 AI 编程脚手架工程化落地到目标仓库的使用手册。" />
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;500;600&family=Outfit:wght@400;500;600;700;800&family=Source+Serif+4:opsz,wght@8..60,400;8..60,600;8..60,700&display=swap" rel="stylesheet" />
  <style>
${STYLE_BODY}
  </style>
</head>
<body>
  <header class="topbar">
    <button class="menu-btn" type="button" id="menuBtn" aria-label="打开目录">目录</button>
    <a class="brand" href="#top">harness<span>-eng</span></a>
    <div class="search">
      <input id="q" type="search" placeholder="搜索手册内容…" autocomplete="off" />
    </div>
    <div class="ver">v${ver}</div>
  </header>

  <div class="shell">
    <nav class="nav" id="sideNav" aria-label="章节目录">
      <h2>目录</h2>
${nav}
    </nav>

    <main id="top">
      <header class="hero">
        <p class="kicker">Agent Harness · Field Guide</p>
        <h1>${renderTitle(title)}</h1>
${hero}
        <div class="chips">
          <span class="chip">施工产物 · docs/harness-eng/</span>
          <span class="chip ok">开干只看 ai_coding_ready</span>
          <span class="chip warn">写盘前须确认闸门</span>
          <span class="chip">SSOT · AGENTS + docs/**</span>
          <span class="chip ok">CLI · harness.mjs + fill --domain</span>
        </div>
      </header>

${body}

      <div class="footer">
        本页由 <code>guide/使用手册.md</code> 生成（<code>node scripts/build-guide-html.mjs</code>），勿手改。<br />
        harness-eng v${ver}
      </div>
    </main>
  </div>

  <script>
${SCRIPT_BODY}
  </script>
</body>
</html>
`;
}

// ---------- 读写 ----------

/** 按 md 重新生成并与磁盘 html 对比（行尾归一后比较）。 */
export function guideHtmlStatus(skillRoot = SKILL_ROOT) {
  const version = readSkillVersion(skillRoot);
  const htmlPath = path.join(skillRoot, GUIDE_HTML_REL);
  const onDisk = fs.existsSync(htmlPath) ? fs.readFileSync(htmlPath, "utf8") : null;
  const fresh = renderGuideHtml(fs.readFileSync(path.join(skillRoot, GUIDE_MD_REL), "utf8"), version);
  return { version, onDisk, fresh, current: onDisk != null && normalizeEol(onDisk) === fresh };
}

/** 写出 html（沿用磁盘上既有的行尾风格）；返回是否发生写入。 */
export function writeGuideHtml(skillRoot = SKILL_ROOT) {
  const st = guideHtmlStatus(skillRoot);
  if (st.current) return false;
  fs.writeFileSync(path.join(skillRoot, GUIDE_HTML_REL), withEol(st.fresh, st.onDisk == null ? "\n" : eolOf(st.onDisk)), "utf8");
  return true;
}

if (isCliMain(import.meta.url)) {
  const args = process.argv.slice(2);
  if (args.includes("--help") || args.includes("-h")) {
    printHelp();
  } else {
    try {
      const st = guideHtmlStatus();
      if (st.current) {
        console.log(`[build-guide-html] ok — ${GUIDE_HTML_REL} 与 ${GUIDE_MD_REL} 同步（v${st.version}）`);
      } else if (args.includes("--check")) {
        console.error(
          `[build-guide-html] ${GUIDE_HTML_REL} 与 ${GUIDE_MD_REL} 不同步（md 已改或 html 被手改）。` +
            `运行：node scripts/build-guide-html.mjs`
        );
        process.exitCode = 1;
      } else {
        writeGuideHtml();
        console.log(`[build-guide-html] wrote ${GUIDE_HTML_REL}（v${st.version}）`);
      }
    } catch (e) {
      console.error(`[build-guide-html] ${e && e.message ? e.message : e}`);
      process.exitCode = 1;
    }
  }
}
