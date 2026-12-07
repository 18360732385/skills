# Examples

出图前若尚未读过本文件，至少读 **Failure → Fix**。完整命令只需对照一份。

## One command — 数据 / 缓存（左右分栏）

Slug: `redisson-lock` → `covers/redisson-lock-a.svg` 与 `.png`  
Family: `data` · `#F7F5F0` / `#FFE0C8` / `#DC2626` · preset `redis`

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

不要把 `layout-lock-redis.jpg` 交给生图模型。不要再跑 `composite_wordmark.py`。右栏用文章里的词，不要三个没有说明的圆点。深色底、日期、`NO.xxx` 不属于本 skill。

Variant B：同色同标题，`--variant b --visual list --items "看门狗|可重入|Lua 解锁"`。只改右栏。

## Field delta — 后端 / 基础设施

| Field | Value |
|-------|--------|
| Title | AQS 组件原理及使用 |
| Highlight | 原理及使用 |
| Family | `backend` |
| Preset | `aqs` |
| Visual | `list` |
| Items | `Semaphore 许可数\|CountDownLatch 倒数到零\|CyclicBarrier 到齐会合` |
| Gem | `lock`（这篇就是锁；其它后端文章不要默认加锁） |
| Slug | `aqs-components` |

## Failure → Fix

| 翻车 | 改法（一次只动一项） |
|------|----------------------|
| 调用了 GenerateImage / 生图接口 | 停。改跑 `scripts/render_cover.py` |
| 把 mood jpg 或字标 PNG 当参考图 | 删掉。密度用 `--preset`，字标由脚本写路径 |
| 居中海报、无左右分栏 | 不要另画。查是否绕过了脚本；版式只在 `render_cover.py` 里改 |
| 字标糊、字体不一、叠了两个 | 新封面不要跑 `composite_wordmark.py`。旧位图才用那个脚本修补 |
| 贴了 `site-title.png` | 去掉贴图，重新跑 `render_cover.py` |
| 底角全空 | 换 `--preset redis` 或 `dense`，不要手加装饰图 |
| 装饰过载（线网、粒子） | 换 `--preset airy` |
| 高亮不在标题里 / 标题放不下 | 缩短标题，或让高亮成为标题中的连续一段 |
| 右栏像第二份标题，或只有圆点单词 | 换一种 visual；条目写成 `标签::说明`；结论放 `--note` |
| 英文单词被拆成两行 | 脚本已按词换行。若仍拆开，缩短该行，不要在单词中间加空格 |
| 深色赛博风 | 本脚本只出浅色纸底。不要改去生图 |
| 被人像/日期/编号带偏 | 拒绝该元素。脚本没有这些字段 |
| PNG 没导出 | 留下 SVG，检查本机 Edge/Chrome。不要用生图补 PNG |
