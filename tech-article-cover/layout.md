# Layout — 强制左右分栏（oiloil / layout-lock）

术语：正文称「字标」；英文 prompt 用 `wordmark`。二者指「明菜の笔记」。

金标准：`assets/mood/layout-lock-*.jpg`（尤其 `layout-lock-redis.jpg` / `layout-lock-aqs.jpg`）。  
气质对齐 [oiloil.org/articles](https://www.oiloil.org/articles) 的浅色编辑风缩略图，但本 skill 固定为 **左文右图**，不是居中海报。

## Canvas

- Aspect: **16:9**
- Background: light paper + **subtle graph-paper grid**
- Soft corner color mist from chosen palette（安静、大块、低对比）
- Mood: editorial tech thumbnail；never dark-cyber poster；never title-centered-only poster

## Mandatory grid（像素直觉，按比例锁死）

把画布当成两栏，**禁止**标题+主视觉都挤在正中：

```text
┌──────────────────────────────────────────────────────────┐
│ [字标]                                                    │
│                                                           │
│  TITLE BLOCK          │          MAIN VISUAL CARD         │
│  (left ~42–48%)       │          (right ~48–55%)          │
│  highlight pill       │          one floating window      │
│  chip + caption       │          + 1 small 3D accent      │
│                                                           │
│  soft geometry / mist along bottom & far corners          │
└──────────────────────────────────────────────────────────┘
```

| Zone | 规则 |
|------|------|
| **字标** | 固定左上；见下方 Wordmark lock |
| **左栏** | 大中文标题（可两行）+ 可选高亮 pill + 可选 chip + 一句 caption；垂直大致居中偏上 |
| **右栏** | **一块**内容主视觉（mac 窗 / 卡片组 / 流程窗），轻微透视倾斜 + 软阴影；垂直居中 |
| **底角几何** | 必须有，但是「软装饰」：见 Geometry |

左右比例约 **45 : 55**。左栏不要压到右卡；右卡不要越过中线太多。

## Wordmark lock（与 myblog 同源 — 禁止模型重画 / 禁止 PNG 贴图）

站点真相：导航与标题文字用 `MingCai Brush`（`mingshan-brush.woff2`，马善政 + 「の」）。首页英雄仍可用 `site-title.png` 贴图，但**封面禁止贴该 PNG**（缩放到 16:9 封面会糊）。详见 `assets/WORDMARK.md`。

1. **GenerateImage 阶段**：左上字标区留白；禁止画「明菜の笔记」、禁止 TECH NOTES 横幅、禁止自造毛笔字  
2. **`reference_image_paths` 不要挂字标 PNG / 字体文件**（挂了模型会仿写并漂移）；只挂 1 张 layout-lock  
3. **出图后强制**：`python scripts/composite_wordmark.py <cover> --inplace`  
   - 字体：`assets/mingshan-brush.woff2`（脚本派生 `.ttf` 后用 Pillow 渲染）  
   - 左 = 画布宽 × **3.5%**；顶 = 画布高 × **4.5%**；字号 = 画布高 × **4.2%**；字距 **0.05em**（脚本写死，勿手调）  
4. 可选细色条 / TECH NOTES：**不要**再让模型画；需要时以后单独合成，默认省略  
5. 同批多图字标必须像素级一致；若不一致 → 重跑脚本，**不要**重跑生图碰运气

## Title block（左栏）

1. 大号近黑中文主标题；可读优先
2. 至多 **一个** 高亮 pill，罩住 **一个** 关键词/短语，填充色用 capsule hex
3. 可选一行短英文 support（≤1 行）或中文 caption（一句）；不要中英关键词互抄
4. 可选一枚 category chip
5. 标题区禁止再贴第二块「要点列表卡」与右栏内容复述同一组词

## Main visual（右栏，一块）

内容驱动，例如：流程窗、组件列表卡、notebook、文件夹、git 树、模块块、mini diagram（mac chrome OK）。

- 软投影 + 轻微 3D 倾斜
- 至多 **1** 个额外小立体物件（锁、钻石、方块图标等）叠在卡缘
- 禁止第二块与标题抢戏的大内容卡

## Geometry（底角 / 环境 — 必须有且克制）

参考 layout-lock：画面要有「空气感」，不是空白板，也不是装饰堆。

**允许（建议组合，不要全开）：**

- 两角安静色雾（capsule / 跨族点缀的浅色）
- 底角 **1–3** 个半透明软球 / 椭圆光斑
- **≤3** 个四角星芒（sparkle）
- **≤1** 个软圆角小方块或小立方体
- **≤1** 条细软曲线 / 细环（低对比）

**禁止：**

- 线网、密集线框、粒子风暴
- 底边一条沉重色带或 PPT 页脚栏
- 装饰数量压过标题可读性（闪就先删装饰，不缩标题）

## Forbidden

- 居中海报构图（标题正中、主视觉正中叠在一起）
- 作者人像 / 真人抠图
- 日期戳、连载编号（`NO.xxx` / `TEST 01`）
- 绑定站点 CSS 设计系统色板（只用 `palette.md`）
- 深色赛博 / 霓虹信息海报
- 无 layout-lock 参考图就出图

## Hierarchy

1. 左栏中文标题  
2. 右栏主视觉  
3. chip / caption / 几何点缀  
4. 字标（最小）
