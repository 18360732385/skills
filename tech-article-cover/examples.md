# Examples

出图前若尚未读过本文件，至少读 **Failure → Fix**。完整填空只需对照一份。

## One filled prompt — 数据 / 缓存（左右分栏）

Slug: `redisson-distributed-lock` → `covers/redisson-distributed-lock-a.png`  
Family: 数据 / 缓存 · `#F7F5F0` / `#FFE0C8` / `#DC2626`  
Refs: `assets/mood/layout-lock-redis.jpg` only → then `python scripts/composite_wordmark.py … --inplace`

```text
16:9 technical article cover. STRICT left-right editorial layout matching the attached layout-lock reference (composition only — do NOT copy its title text or topic content).
Light oiloil-style: paper #F7F5F0 + subtle graph-paper grid, soft quiet corner mist using #FFE0C8. Clean, readable, NOT dark-cyber, NOT a centered poster.

LAYOUT LOCK:
- Left ~45%: title stack. Right ~55%: ONE floating content card.
- Title and main visual must NOT both sit in the canvas center.
- Match the layout-lock’s margins, card scale, and airy density.

WORDMARK: NONE in this generation.
- Do NOT draw 「明菜の笔记」 or any top-left logo text. Leave top-left margin blank for later PNG composite.

TITLE (left column, hero):
- Large bold near-black Chinese headline 「Redisson 分布式锁」 stacked on the left third.
- Highlight only 「Redisson」 in a soft rounded pill filled #FFE0C8.
- Optional muted support line: 「后台续期，避免业务未完成就过期」.
- Optional chip 「Redis与缓存」.
Chinese primary; do not bilingual-spam the same keywords.

MAIN VISUAL (right column, one only):
- mac-style white window with a 3-step lock flow (加锁 Lua → Watchdog 续期 → 可重入解锁), soft drop shadow and slight 3D tilt, vertically centered on the right.
- No second competing hero card.

3D / GEOMETRY (required, restrained — match layout-lock mood):
- ONE small 3D red diamond near the card.
- Bottom/corner soft décor: a few translucent peach orbs, ≤3 sparkles, optional one soft cube. Quiet pastel, not neon.
- No wireframe nets, no particle storms, no heavy footer bar.

COLORS: paper #F7F5F0, capsule #FFE0C8, primary #DC2626; omit cross-family accent.

FORBIDDEN: any top-left site wordmark/logo text, centered-only poster, human/author cutout, any date, any serial like NO.xxx / TEST 01, dark neon gradients.

Hierarchy: left title > right visual > chip/caption/geometry. (Wordmark added in post.)
```

然后：`python scripts/composite_wordmark.py covers/redisson-distributed-lock-a.png --inplace`

Variant B：同色同标题，右栏改为 notebook + sticky lock steps；文件名 `-b.png`；字标同一脚本。

## Field delta — 后端 / 基础设施（勿再贴全文）

| Field | Value |
|-------|--------|
| Title | AQS 组件原理及使用 |
| Highlight | 原理 |
| Family | 后端 / 基础设施 |
| Colors | paper `#EEF1F6`, capsule `#D4E8FF`, primary `#0891B2` |
| layout-lock | `layout-lock-aqs.jpg` |
| Main visual | right-side card listing Semaphore / CountDownLatch / CyclicBarrier |
| 3D cap | one small lock badge on card corner |
| Slug | `aqs-components` |

## Failure → Fix（本轮基线翻车）

| 翻车 | 改法（一次只动一项） |
|------|----------------------|
| 居中海报、无左右分栏 | 重申 LAYOUT LOCK；左 45% 标题、右 55% 卡片；挂 layout-lock |
| 字标忽大忽小 / 字体不一 / 糊边 | **不要重画**；跑 `scripts/composite_wordmark.py`（MingCai Brush 固定槽位，禁止 PNG 贴图） |
| 模型仿写毛笔字 / 黑体横幅 | prompt 写 WORDMARK: NONE；reference 勿挂字标；出图后脚本字体渲染 |
| 跳过合成脚本 | 未完成；补跑脚本再交付 |
| 只挂字标不挂 mood / 把字标塞进 GenerateImage | layout-lock 必挂；字标只给脚本 |
| 底角全空、像空白幻灯片 | 按 layout-lock 加 1–3 软球 + ≤3 星 + 色雾 |
| 装饰过载（线网、粒子） | 删线网；只留雾+球+星；先减装饰不缩标题 |
| 中文错字 / 乱码 | 强化 TITLE；标题用「」；去掉可选英文行 |
| 双主视觉 / 关键词列表重复 | 删左栏第二张要点卡；右栏只留一个隐喻 |
| 深色赛博风 | 重申 paper hex + NOT dark-cyber；回族内浅胶囊 |
| 被人像/日期/编号带偏 | 拒绝该元素；其余按模板重出 |
