# Palette — theme families

Inspired by light oiloil.org article covers (paper grounds + soft accent capsules).  
Pick **2–3 colors from one family**, then optionally **+1 accent from another family**.  
Do not bind to the blog CSS design-system palette.  
选色时用 Hex / Name；表中 `#` 仅方便引用。

## Paper (grounds)

| # | Hex | Name |
|---|-----|------|
| 1 | `#F7F5F0` | 暖纸 |
| 2 | `#F4F6FA` | 冷纸 |
| 3 | `#EEF1F6` | 雾灰底 |

## Highlight capsules (soft fills behind keywords)

| # | Hex | Name |
|---|-----|------|
| 4 | `#E8D5FF` | 浅紫 |
| 5 | `#D4E8FF` | 浅蓝 |
| 6 | `#D8F3E8` | 薄荷 |
| 7 | `#FFE0C8` | 桃橘 |
| 8 | `#FDE7B0` | 浅金 |
| 9 | `#FFD6DE` | 浅玫 |
| 10 | `#E0E7FF` | 靛雾 |
| 11 | `#CFFAFE` | 电青浅 |
| 12 | `#D1FAE5` | 终端绿浅 |
| 13 | `#F3E8FF` | 模型紫浅 |
| 14 | `#E0F2FE` | 链路蓝浅 |

## Primary accents (text / stroke / icons — deeper)

| # | Hex | Name |
|---|-----|------|
| 15 | `#6B5CE0` | 靛紫 |
| 16 | `#3B82F6` | 蓝 |
| 17 | `#0D9488` | 青苔 |
| 18 | `#EA580C` | 橙 |
| 19 | `#DB2777` | 玫红 |
| 20 | `#4F46E5` | 靛蓝 |
| 21 | `#0891B2` | 青蓝 |
| 22 | `#65A30D` | 草绿 |
| 23 | `#B45309` | 琥珀 |
| 24 | `#7C3AED` | 紫罗兰 |
| 25 | `#DC2626` | 红 |
| 26 | `#06B6D4` | 电青 |
| 27 | `#8B5CF6` | 智能紫 |
| 28 | `#10B981` | 运行绿 |

## Family → default picks

| Family | Paper | Capsule + primary (examples) | Typical topics |
|--------|-------|------------------------------|----------------|
| AI / 模型 | 2 | 13+27 或 10+20 | 模型实测、Prompt、多模态 |
| Agent / 工具链 | 2 | 11+26 或 5+21 | Agent、Skill、CLI、工作流 |
| 后端 / 基础设施 | 3 | 5+21 或 3+17 | 微服务、JVM、并发、中间件 |
| 数据 / 缓存 | 1 | 7+25 或 9+19 | Redis、MySQL、锁、存储 |
| 前端 / UI | 1 | 4+15 或 6+17 | UI、设计稿、动效 |
| 工程 / Git | 3 | 3+18 或 雾灰底+21 | Git、CI、工程化 |
| 商业 / 增长 | 1 | 8+23 | 商业化、增长、支付 |
| 通用笔记 | 2 | 2+21 | 未归类技术笔记 |

## Script families

`scripts/render_cover.py --family` 使用上表第一组默认色。名称：`ai` `agent` `backend` `data` `frontend` `engineering` `business` `notes`。  
手写 `--paper` / `--capsule` / `--primary` / `--accent` 时，色值必须仍是本文件中的 Hex。脚本会拒绝表外色。

## Mixing rules

1. Same-family first.  
2. At most **one** cross-family accent.  
3. Title text stays near-black / deep charcoal on paper — accents color the pill, mist, icon, card chrome, and soft bottom geometry, not the whole background.  
4. Corner mist / orbs use **capsule** (or the single cross-family accent at ≤30% opacity). Never neon glow.

## preset 选色提示

mood 目录里的 jpg 只给人眼对照。出图时用 `--preset`，不要把 jpg 送给生图模型。

| preset | 更搭的族 |
|--------|----------|
| `redis` / `dense` | 数据 / 缓存、商业 / 增长（暖纸） |
| `aqs` | 后端 / 基础设施、Agent / 工具链（冷纸） |
| `airy` | 任意族；装饰更少时优先 |
