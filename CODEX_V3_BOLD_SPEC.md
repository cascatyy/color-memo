# ColorMemo V3.0 — 先锋摄影画报风 (Bold Editorial Zine × Leica Tactile Studio — 彻底去 AI 味与灵动混排字体重构)

## 1. Why V2 Looked "Too AI" & How V3 Completely Fixes It
The user pointed out that V2 still felt too "AI-generated" ("AI味还是太重了，有些字体可以更灵动一点，可以把风格弄得更大胆一点").
Specifically, **REMOVE ALL SaaS clichés**:
- **NO** `#0071E3` tech-SaaS blue buttons, **NO** symmetric `border-radius: 24px` white SaaS boxes on `#F5F5F7` gray, and **ZERO `<Sparkles>` icons anywhere in the app** (replace with `<Scissors>`, `<Aperture>`, `<Film>`, `<Compass>`, `<SlidersHorizontal>`, `<ArrowUpRight>`)!
- **REPLACE** flat uniform sans-serif headings with a **Bold 4-Voice Mixed-Script Editorial Typography System** (inspired by *Casa Brutus*, *Kinfolk*, *Leica Camera*, *Nothing*, and *Readymag* editorial zines, matching Figma Page 2 `6:15` in `GbXIVFl5Dm8ksYyEAjcADc`)!

---

## 2. Four-Voice Expressive Typography System (`index.html` + `src/styles/index.css`)

Load from Google Fonts in `index.html`:
`Noto+Serif+SC:wght@300;600;700;900`, `Fraunces:ital,opsz,wght@0,9..144,600..800;1,9..144,400..700`, `Syne:wght@700;800`, `Ma+Shan+Zheng`, `Noto+Sans+SC:wght@400;500;700`, `JetBrains+Mono:wght@400;500;600;700`.

Define 5 distinct typographic voices:
1. `--font-serif-zh`: `'Noto Serif SC', 'Songti SC', 'SimSun', serif` — Literary high-contrast Chinese Song-style serif. Mix **Light `300`** and **Black `900`** within headlines for dramatic editorial contrast!
2. `--font-editorial-en`: `'Fraunces', Georgia, serif` — Expressive variable soft-serif Italic for English editorial accents (*`Memo.`*, *`Pinned as`*, *`Curated Contact Prints`*, and oversized italic catalog numbers *`01`*, *`02`*, *`03`*!).
3. `--font-display`: `'Syne', 'Noto Sans SC', sans-serif` — Bold avant-garde geometric display for masthead `COLOR`, section badges, and issue stamps.
4. `--font-hand`: `'Ma Shan Zheng', cursive` — Calligraphic handwritten photographer's margin annotation (ONLY used for short decorative margin callouts like `“↙ 把小红书文案丢进来，秒拆配方归档！”` tilted `-2deg` — NEVER on body paragraphs, per `typography` guide!).
5. `--font-sans` & `--font-mono`: `'Noto Sans SC'` & `'JetBrains Mono'` (`tabular-nums`) for crisp UI controls, notes, and camera parameters.

### Mandatory `modern-web-guidance` Typography Rules (`typography` & `visually-stable-mixed-fonts`):
- Use `rem` (never raw `px`) for `font-size`, unitless `line-height`, and `clamp(minRem, ...vw + ...rem, maxRem)` where **max is ≤ 2.5× min** so browser zoom can always reach 200% (WCAG 1.4.4).
- Never set fixed `height` on buttons, badges, tabs, or cards containing text — use `min-block-size` (`min-height`) and padding so text never clips under WCAG 1.4.12 spacing.
- Use `text-wrap: balance` on open headlines without visible box borders, and `text-wrap: pretty` on note paragraphs (`max-width: 62ch`).
- Apply `font-size-adjust: from-font` on mixed-font headline/prose lockups (`.mixed-type`, `.hero-headline`, `.sheet-title-lockup`) AND include the mandatory `@supports not (font-size-adjust: from-font)` fallback block!

---

## 3. Bold Editorial Color & Swiss Print Architecture

### Palette: Warm Archival Cotton Zine Paper × Espresso Ink × Leica Vermilion
- **Editorial Paper Mode (`light`, default)**:
  - `--bg-canvas`: `#F3EFE6` (Warm Cotton Rag Paper with subtle SVG noise/paper grain texture)
  - `--bg-surface`: `#FFFDF9` (Warm Archival Print Stock)
  - `--bg-elevated`: `#EAE3D5`
  - `--bg-glass`: `rgba(243, 239, 230, 0.86)` with `backdrop-filter: blur(16px)`
  - `--text-primary`: `#141311` (Deep Espresso Ink)
  - `--text-secondary`: `#5C5852`
  - `--border-ink`: `rgba(20, 19, 17, 0.82)` (Crisp `1.25px` architectural print frame lines!)
  - `--border-subtle`: `rgba(20, 19, 17, 0.15)` (Full-bleed Swiss grid hairlines!)
  - `--accent-primary`: `#E63B2E` (Leica Vermilion Red-Orange)
  - `--on-accent`: `#FFFDF9`
  - `--param-pos-text`: `#B45309` (Warm Amber Boost `+`)
  - `--param-neg-text`: `#0F5E8C` (Prussian Cyan-Blue Pull `-`)
  - `--success`: `#1F6F54` (Darkroom Safe-Green)
  - Tactile print offset shadow on framed cards/buttons: `4px 4px 0 rgba(20, 19, 17, 0.88)` -> hover `7px 7px 0 var(--accent-primary)` with `translate: -2px -3px`!
- **Velvet Darkroom Mode (`dark` toggle)**:
  - `--bg-canvas`: `#0F0E0D`
  - `--bg-surface`: `#181614`
  - `--bg-elevated`: `#24211E`
  - `--bg-glass`: `rgba(15, 14, 13, 0.86)`
  - `--text-primary`: `#F3EFE6`
  - `--text-secondary`: `#A09A90`
  - `--border-ink`: `rgba(243, 239, 230, 0.34)`
  - `--border-subtle`: `rgba(243, 239, 230, 0.12)`
  - `--accent-primary`: `#FF5242`
  - `--on-accent`: `#14100E`
  - `--param-pos-text`: `#FBBF24`
  - `--param-neg-text`: `#67C4FF`
  - `--success`: `#5EEAD4`
  - Tactile dark offset shadow: `4px 4px 0 rgba(255, 82, 66, 0.32)` -> hover `6px 6px 0 var(--accent-primary)`.

---

## 4. Bold Asymmetric Layout & Tactile Camera Interactions

1. **Swiss Magazine Masthead (`HeaderBar.tsx`)**:
   - Full-width architectural grid bar with `1px solid var(--border-subtle)` bottom hairline.
   - Left lockup: Solid vermilion Leica dot `●` + **`COLOR`** (`Syne 800`) + ***`Memo.`*** (`Fraunces Bold Italic` in vermilion) + `ISSUE № 01 / 影像调色志` tag.
   - Right controls: Clean editorial rectangular-chamfered buttons (`border-radius: 4px–6px`, NOT generic SaaS pills!) with crisp ink borders & tactile press states (`+ 贴入截图 [Ctrl+V]`).

2. **Asymmetric 60 / 40 Poster Hero Spread (`App.tsx` + new `HeroSplitStage.tsx` + `SmartNoteBento.tsx`)**:
   - Divided by a crisp vertical `1px solid var(--border-subtle)` Swiss column rule on desktop!
   - **Left 60% Column**:
     - Issue kicker: `№ 01 — EDITORIAL COLOR ARCHIVE & RECIPE CLIPPER`
     - **Expressive Mixed-Script Headline (`<h1 class="hero-headline mixed-type">`)**:
       - Line 1: `<span class="serif-light">把散落的</span> <strong class="serif-black highlight-brush">光影配方</strong>` (with an animated hand-drawn vermilion SVG brush-stroke underline beneath `光影配方`!)
       - Line 2: `<em class="en-italic">Pinned as</em> <span class="serif-bold">一册私人暗房画报。</span>`
     - **Interactive Before / After Split-Curtain Photo Stage (`HeroSplitStage.tsx`)**:
       - Displays a live interactive comparison viewfinder right in the hero!
       - Switch between 3 curated scenes (`01 镰仓晴空` `/samples/kamakura-daylight.jpg`, `02 琥珀咖啡` `/samples/golden-cafe.jpg`, `03 新宿雨夜` `/samples/tokyo-neon.jpg`).
       - Left side of the split curtain renders a realistic **RAW 灰片原图 (`filter: saturate(0.38) contrast(0.84) brightness(0.98)`)** labeled `RAW LOG`, while right side renders the **调色成片** labeled `GRADED`!
       - Dragging the vertical split line (`<input type="range" min="8" max="92" aria-label="左右拖动对比原片与调色效果">`) smoothly reveals Before vs After with a tactile circular viewfinder handle `◄ ►` and live camera EXIF readout (`35mm f/1.4 · ISO 160 · EV +0.35`)!
     - Clean editorial metrics strip (`04 册归档 · 04 类影调 · 02 帧星标`) in oversized `Fraunces Bold Italic` numerals!
   - **Right 40% Column (`SmartNoteBento.tsx` — Tactile Zine Tear-Off Recipe Clipper)**:
     - Top handwritten annotation in `Ma Shan Zheng` (`“↙ 把小红书文案丢进来，秒拆配方归档！”` tilted `-2deg` + curved SVG arrow).
     - **Tactile Ink-Framed Recipe Ticket** (`border: 1.5px solid var(--border-ink)`, `box-shadow: 5px 5px 0 var(--border-ink)`, subtle corner registration marks `+` and perforated dashed divider `border-top: 1px dashed var(--border-subtle)`!):
       - Header: `RECIPE CLIPPER // 笔记拆解器` + `[AUTO-SORT]` stamp.
       - Paste Xiaohongshu/Douyin note text, comment parameters, or share link + optional screenshots.
       - 3 tactile ticket stubs (`海边清透冷白皮 · iPhone`, `富士 Classic Neg · 胶片`, `落日橘子海 · 醒图`).
       - Bold vermilion full-width action stamp: **`拆解调色方案并归档  →`** (`<Scissors size={16} />` or `<Aperture size={16} />`, ZERO `<Sparkles>`!).

3. **Editorial Contact-Print Gallery (`MemoCard.tsx` + `FilterBar.tsx`)**:
   - Section header: **`精选印相集`** (`Noto Serif SC` 900) + ***`Curated Contact Prints`*** (`Fraunces Italic`) + View Density toggle (`画报特辑` / `紧凑底片`).
   - **Asymmetric Featured Spread**: When `density === 'comfortable'` and `visible.length >= 3` on desktop (`> 960px`), make the **first card (`index === 0`) span 2 columns** (`grid-column: span 2`) with a horizontal magazine-spread layout (`@container` / grid split: large photo on left, oversized italic `01`, serif headline, 5-color swatch strip, and parameter preview on right)!
   - **Every Contact-Print Card (`<article class="memo-card">`) features**:
     - Crisp `1.25px solid var(--border-ink)` architectural frame + tactile offset shadow lift on hover (`translate: -3px -4px`, shadow shifts to vermilion!).
     - Top print header: Oversized `Fraunces Bold Italic` numeral (`01`, `02`, `03`...) in vermilion + `分类 / 软件` monospace stamp.
     - **Interactive 5-Color Swatch Strip** right beneath the photo (5 color blocks derived from `STYLE_CATEGORY_META[memo.category].swatches` — hovering the card fans/expands the hovered color block Flex ratio `flex: 1 -> 1.8` smoothly!).
     - Serif card title (`Noto Serif SC` 700), parameter chips, and hover darkroom action bar (`复制配方` / `暗房跟调`).
     - Smooth **View Transitions (`view-transition-class: memo-item`)** when filtering categories + **CSS Scroll-Driven Entry Reveal** inside `@media (prefers-reduced-motion: no-preference)` and `@supports ((animation-timeline: view()) and (animation-range: entry))` (`scroll-entry-exit-effects` guide)!
