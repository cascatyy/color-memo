# ColorMemo V2.0 Specification — 小红书笔记一键智能归类 + 苹果/小米官网级极简 Bento 与精致微交互

## 1. Design Philosophy: Apple (`apple.com`) & Xiaomi (`mi.com` / HyperOS) Flagship Official Website Aesthetic
**CRITICAL VISUAL DIRECTION**:
- **简约大方，绝不做廉价炫彩霓虹/跑马灯彩虹激光！** (Clean, spacious, architectural minimalism — NO gaudy neon rainbows, NO cyberpunk clutter, NO busy background noise!)
- **色彩与材质体系（双旗舰主题，默认「纯净银白 Studio Light」，一键丝滑切换「深空钛黑 Titanium Dark」）**：
  - **Studio Light（默认，Apple 官网经典 `#F5F5F7` 浅灰画布 + `#FFFFFF` 纯白大圆角 Bento 卡片）**：
    - `--bg-canvas`: `#F5F5F7`
    - `--bg-surface`: `#FFFFFF`
    - `--bg-elevated`: `#F0F1F5`
    - `--bg-glass`: `rgba(255, 255, 255, 0.76)` with `backdrop-filter: saturate(180%) blur(22px)`
    - `--border-subtle`: `rgba(0, 0, 0, 0.06)`
    - `--text-primary`: `#1D1D1F` (Apple Graphite Ink)
    - `--text-secondary`: `#6E6E73`
    - `--accent-primary`: `#0071E3` (Flagship Precision Blue) & subtle secondary warm tone `#FF6900` / `#D97706` ONLY for positive exposure boost indicators (`+`) vs cool slate-blue `#0071E3` for negative pull (`-`).
    - Soft multi-layered architectural elevation shadows (`0 4px 20px rgba(0, 0, 0, 0.04), 0 1px 2px rgba(0, 0, 0, 0.03)` -> hover `0 18px 42px rgba(0, 0, 0, 0.09)`).
  - **Titanium Dark（深空钛黑模式，`#000000` / `#0A0A0C` 纯黑画布 + `#161618` 钛灰 Bento 卡片 + `rgba(28,28,31,0.78)` 毛玻璃）**：
    - `--bg-canvas`: `#0A0A0C`
    - `--bg-surface`: `#151518`
    - `--bg-elevated`: `#1F1F24`
    - `--border-subtle`: `rgba(255, 255, 255, 0.08)`
    - `--text-primary`: `#F5F5F7`
    - `--text-secondary`: `#86868B`
    - `--accent-primary`: `#2997FF`
- **版式与圆角**：
  - 超大呼吸感标题（`clamp(40px, 5vw, 64px)`, 紧凑负字距 `-0.035em`, 干净利落的 `Plus Jakarta Sans` + `Noto Sans SC` 旗舰无衬线字体，搭配 `JetBrains Mono` 精密等宽数字 `tabular-nums`）。
  - Bento 卡片统一采用苹果/澎湃 OS 标志性的 **大曲率圆角（`22px–26px` 外圆角，内部图片 `16px` 同心圆角）** 与充裕内边距。

---

## 2. Rich, Refined Flagship Micro-Interactions ("互动效果多一点、动画精致一点")
Every interaction should feel **physical, responsive, tactile, and effortlessly smooth** using Apple/HyperOS spring-like easing (`cubic-bezier(0.22, 1, 0.36, 1)` and `cubic-bezier(0.32, 0.72, 0, 1)`), strictly keeping animations on GPU compositor properties (`transform`, `translate`, `scale`, `opacity`) and respecting `modern-web-guidance`:

1. **顶部悬浮毛玻璃导航 + 灵动岛动态反馈胶囊 (Sticky Frosted Nav & Dynamic Island Status Pill)**:
   - Sticky translucent glass header (`backdrop-filter: saturate(180%) blur(20px)`) that subtly tightens height and deepens its hairline border on scroll.
   - Center/top **灵动岛通知胶囊 (Dynamic Island Toast)**: When a Xiaohongshu note is parsed, saved, copied, or favorited, a sleek pill smoothly expands from compact width (`scaleX` / `transform` + `@starting-style`), displaying a live icon/thumbnail, status text, and optional quick action (`查看配方`), before gently collapsing back!

2. **Bento 级联错峰入场与跨分类物理飞入重排 (Staggered Cascade & Shared-Element View Transitions)**:
   - Initial Bento modules (Hero Title Bento, Smart Xiaohongshu Paste Bento, Live Metrics Bento, Category Strip, and Preset Cards) enter with a refined staggered upward spring glide (`translate: 0 16px` -> `0`, `--stagger` delay `40ms` per item, inside `@media (prefers-reduced-motion: no-preference)`).
   - **Smooth Sliding Pill Segmented Control (滑动胶囊指示器)**: Both the **7 大风格智能归类栏** and **软件筛选栏** feature a real **sliding background pill indicator** (`transform: translateX(...)` + `width` or CSS anchor/offset calculation via `ResizeObserver` / `offsetLeft`) that glides smoothly like iOS / Xiaomi HyperOS segmented tabs when clicked!
   - **Flying Card Grid Rearrangement (`group-element-transitions`)**: Each `<article class="memo-card">` gets a unique `viewTransitionName: memo-${safeId}` and `view-transition-class: memo-item` (with `:root:not([data-theme-switching]) { view-transition-name: none }` and `::view-transition { pointer-events: none }`) so filtering categories or adding a new Xiaohongshu card makes cards **glide smoothly across the grid into their new slots**!

3. **互动式 Bento 调色卡片 (Interactive Tactile Bento Cards with Hover Peek & Interactive Dial Preview)**:
   - **Subtle 3D Spring Hover & Cover Parallax**: Hovering a card smoothly elevates it (`translate: 0 -6px`), gently scales the photo (`scale: 1.04` over `480ms cubic-bezier(0.22, 1, 0.36, 1)`), and illuminates a subtle soft specular border highlight tracking pointer position (`--mx`, `--my` radial highlight — clean subtle white/blue sheen, NOT rainbow!).
   - **Interactive Quick-Peek Parameter Drawer on Card**: Hovering or focusing a card smoothly reveals a crisp **毛玻璃参数速览浮层 / 快捷复制按钮** (`一键复制` / `进入跟调`), and clicking the favorite star plays a crisp elastic pop (`scale: 1 -> 1.28 -> 1`)!
   - **Card Layout Switcher (视图密度切换)**: Include a sleek 2-mode Bento layout toggle right beside the gallery count (**舒适大图视图** vs **紧凑速览视图**), animating smoothly via `runWithViewTransition`!

4. **沉浸式「修图跟调工作台」的苹果级细节动效 (`FollowAlongDialog.tsx`)**:
   - **Apple Watch / HyperOS 风格环形完成度进度环 (Animated SVG Progress Ring)**: Smoothly animates `stroke-dashoffset` as you check off parameters (`0% -> 100%`), paired with `已调 X / Y 项` and a crisp `重置打勾` button!
   - **SVG 路径描边打勾 + 参数拨盘滑条生长动画**: Each parameter row animates its双向刻度条 (`center-zero dial bar`) smoothly from `0` to its target magnitude on open, and clicking a row draws the checkmark SVG stroke smoothly with a subtle tactile highlight!

---

## 3. Core New Feature: 小红书 / 抖音笔记一键复制识别 + 自动归类

### 3.1 7 Smart Style Categories (`StyleCategory` in `src/types/memo.ts`)
Add `category: StyleCategory` (and optional `sourceUrl?: string`) to `ColorMemo` and `ExtractedMemo`:
- `'portrait'` — `清透人像`（冷白皮、人像、肤色、自拍、写真、通透）
- `'film'` — `胶片复古`（胶片、富士、复古、Portra、Classic Neg、颗粒、港风）
- `'airy'` — `日系晴空`（日系、海边、镰仓、蓝天、晴天、夏日、清新）
- `'sunset'` — `落日暖金`（落日、夕阳、暖调、琥珀、逆光、秋日、黄昏）
- `'nature'` — `森系自然`（森系、雨天、绿植、阴天、山野、草地、哑光绿）
- `'night'` — `暗调夜景`（夜景、霓虹、赛博、蓝紫、暗调、街拍夜）
- `'lifestyle'` — `静物日常`（咖啡馆、美食、探店、室内、静物、日常）

Ensure backward compatibility in `db.ts`: existing IndexedDB memos or imported v1 JSON backups without `category` automatically get categorized via `inferStyleCategory(memo)`!

### 3.2 Dual-Engine Xiaohongshu / Douyin Note Parser (`src/services/socialNoteParser.ts`)
1. **Link Proxy Fetch (Optional Enhancement)**:
   - If the pasted text contains a Xiaohongshu/Douyin share link (`xhslink.com`, `xiaohongshu.com`, `v.douyin.com`, `douyin.com`), call `POST /api/parse-social-note` (`vite.config.ts` middleware) to fetch `{ title, description, images, resolvedUrl }`. Merge any returned SSR text and `data:image/...` images cleanly!
2. **Instant Local Smart Regex & Semantic Parser (`parseNoteLocally`) — Works 0ms with ZERO API Key!**:
   - Strip Xiaohongshu share noise (`复制后打开【小红书】查看笔记！`, `复制本条信息...`, leading share digits like `89 `, URLs).
   - Extract `#话题标签`, clean noise tags.
   - Accurately parse 60+ Chinese/English color-grading parameters across **iPhone 相册** (`曝光`, `鲜明度`, `高光`, `阴影`, `对比度`, `亮度`, `黑点`, `饱和度`, `自然饱和度`, `色温`, `色调`, `锐度`, `清晰度`, `降噪`, `晕影`), **Lightroom** (`曝光度`, `白色色阶`, `黑色色阶`, `纹理`, `清晰度`, `去朦胧`, `颗粒`, `暗角`, 8-color HSL), **醒图** (`光感`, `结构`, `滤镜`, `智能优化`), and **富士胶片** (`胶片模拟`, `动态范围`, `白平衡`, `白平衡偏移`, `色彩效果`, `蓝色彩效果`, `颗粒效果`, `高光色调`, `阴影色调`, `曝光补偿`).
   - Parse compound HSL lines like `橙色：色相-4 饱和度-10 明度+18` or `蓝色HSL：H-8 S+15 L-10` into individual parameter items!
   - Auto-detect `sourceApp` (`iphone` / `lightroom` / `xingtu` / `fujifilm` / `ps_acr` / `other`) and auto-classify `category: StyleCategory`!
   - If a text-only note has no cover image, render a clean, Apple-editorial **Minimalist Color Swatch Cover Card** on `<canvas>` (soft gradient matching its `StyleCategory` + subtle typography/grain) so every saved memo looks cohesive and refined in the Bento grid!
3. **AI Multimodal Deep Parser (`aiVision.ts`)**:
   - If `settings.apiKey.trim()` IS configured (and images exist or local parser found < 2 params), send combined note text + images to the AI model to extract parameters + `category`!

### 3.3 Hero Bento "小红书 / 抖音笔记智能解析舱" (`src/components/SmartNoteBento.tsx`)
Design the top section as an **Apple / Xiaomi Flagship Bento Hero Grid** (2 asymmetric Bento cards side-by-side on desktop):
- **Left Bento Card (Brand & Live Overview)**:
  - Clean flagship headline (`调色备忘录` + refined subtitle `复制小红书笔记或粘贴教程截图，自动提炼参数并智能归类`), live animated number counters (`配方归档` / `风格分类` / `灵感收藏`), and quick action to upload screenshots.
- **Right Bento Card (`SmartNoteBento` — 小红书 / 抖音笔记智能解析舱)**:
  - Clean rounded input box where users paste a Xiaohongshu post (caption text, comment parameters, or share口令链接) — also accepts pasting/dropping images!
  - **3 Refined 1-Click Demo Note Chips ("试试示例笔记")** right below the textarea:
    - `海边清透冷白皮 (iPhone)`
    - `富士 Classic Neg 街拍 (胶片)`
    - `落日橘子海氛围感 (醒图)`
  - Clicking **`智能识别并归类`** runs a smooth 3-step choreographed progress animation (`解析笔记文案` → `提炼调色参数` → `自动归入对应分类`), saves the memo to `IndexedDB`, glides the Category Segmented Pill to the matched category (or highlights the newly flown-in card at the top of the Bento grid!), and expands the **Dynamic Island Result Pill** (`已归入「清透人像」 · 识别 10 项参数` + `[打开跟调]` + `[编辑微调]`)!

---

## 4. Mandatory `modern-web-guidance` Compliance
- Keep native `<dialog>` `showModal()`, `closedby`, `overscroll-behavior: contain`, separate `transition-behavior: allow-discrete`, `@starting-style`, and `closeTopLayer()` intact.
- Keep `<meta name="color-scheme" content="light dark">`, `:root` `color-scheme`, `light-dark()` tokens, static `scrollbar-color` with `@supports not (scrollbar-color: auto)` fallback, `resize: vertical` on `<textarea>`, and `:is(input:not([type='range']), textarea, select):user-invalid`.
- Opt into spatial/entrance animations inside `@media (prefers-reduced-motion: no-preference)` and avoid any persistent >5s auto-scrolling marquee so the interface stays serene, focused, and WCAG 2.2.2 compliant without visual noise!
