# ColorMemo — Engineering & Aesthetic Specification (V1.0 MVP)

## 1. Product Goal
Build **ColorMemo (暗房调色备忘录)**, a high-craft client-side web application for photographers and creators who collect color-grading tutorials from Xiaohongshu (小红书) and Douyin (抖音).

Core V1.0 loop:
1. **Multi-Image Import & AI Vision Extraction**: Drop, select, or `Ctrl+V` / `Cmd+V` paste 1–9 tutorial screenshots anywhere on the page. An AI multimodal vision client extracts structured grading parameters, suggested title, source software, tags, and author notes — OR users can click a one-click **"✨ 体验智能解析演示"** button (or manually create/edit with software parameter templates) even before setting an API key!
2. **Side-by-Side Calibration Workbench**: Left side displays an interactive screenshot viewer (with zoom & "设为封面" cover selector); right side displays grouped editable parameter key-value rows (`光效`, `颜色`, `HSL / 混色器`, `曲线与细节`, `配方备注`).
3. **Film Contact-Sheet Gallery**: Searchable, filterable gallery of saved color memos with cover photo, film frame index (`FRM 01A`), source app badge (`Lightroom`, `iPhone 相册`, `醒图`, `富士胶片`, `PS / ACR`, `通用`), polarity-coded quick parameter chips, favorite star toggle, and darkroom/daylight theme switcher.
4. **Follow-Along Darkroom Mode (修图跟调模式)**: Clicking a card opens an uncluttered, high-legibility modal sheet where clicking any parameter row toggles a temporary checkmark (`✓ 已调`), shows a live completion progress bar (`已调 X / Y 项`), visualizes relative `+`/`-` magnitude with a subtle center-zero bar, lets users copy formatted plain text, or inspect original tutorial screenshots (crucial for curves!).
5. **Zero-Backend IndexedDB Persistence + Full JSON Backup**: Store all memos and compressed image DataURLs/Blobs in `IndexedDB` (`colormemo-db`), seeded on first launch with 4 curated editorial sample presets (`/samples/kamakura-daylight.jpg`, `/samples/golden-cafe.jpg`, `/samples/misty-cedar.jpg`, `/samples/tokyo-neon.jpg`). Support 1-click **导出备份包 (`.json`)** and **导入恢复备份**.

---

## 2. Aesthetic & Design System Tokens (Synced with Figma `GbXIVFl5Dm8ksYyEAjcADc`)

**Visual Direction**: *Leica Darkroom × Editorial Film Contact Sheet* — refined obsidian surfaces that never bias color perception, warm Kodak safelight amber accents, tabular monospace numbers, and warm cotton-paper Daylight mode.

### Fonts (Load via Google Fonts in `index.html` with graceful local fallbacks)
- Display Brand Serif: `'Instrument Serif', Georgia, serif`
- UI Sans: `'Plus Jakarta Sans', 'Noto Sans SC', -apple-system, BlinkMacSystemFont, 'PingFang SC', 'Microsoft YaHei', sans-serif`
- Precision Monospace (ALL parameter numbers, frame indices, counts): `'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace` with `font-variant-numeric: tabular-nums`

### Semantic CSS Custom Properties
- `--bg-canvas`: Dark `#0B0C0E` | Light `#F6F4F0`
- `--bg-surface`: Dark `#131519` | Light `#FFFFFF`
- `--bg-elevated`: Dark `#1B1E24` | Light `#ECE8E1`
- `--border-subtle`: Dark `rgba(255, 255, 255, 0.08)` | Light `rgba(24, 25, 28, 0.10)`
- `--text-primary`: Dark `#F4F4F6` | Light `#18191C`
- `--text-secondary`: Dark `#A1A6B3` | Light `#5E6470`
- `--accent-primary`: Dark `#FBBF24` | Light `#D97706`
- **Polarity Parameter Coding (Signature Detail)**:
  - Positive boost (`+` values like `+25`, `+0.40`): warm amber pill (`--param-pos-bg`, `--param-pos-text: #FCD34D` in dark / `#B45309` in light)
  - Negative pull (`-` values like `-35`, `-0.50`): cool cyan pill (`--param-neg-bg`, `--param-neg-text: #7DD3FC` in dark / `#0369A1` in light)
  - Neutral / non-signed (`0`, `NC`, `R+2 B-4`): neutral slate pill

---

## 3. Mandatory Modern Web Platform Compliance (`modern-web-guidance`)

You MUST strictly follow every rule below:

1. **Native `<dialog>` Modals (`dialog`, `light-dismiss-a-dialog`)**:
   - All modal overlays (Import/Edit Workbench Dialog, Follow-Along Detail Dialog, API Settings Dialog) MUST use native `<dialog>` elements opened via `.showModal()` (via React `useEffect` / ref helper, NEVER via the `open` HTML attribute or `.show()`).
   - **NEVER** add `role="dialog"`, `aria-modal="true"`, or `overflow: hidden` / `position: fixed` on `<html>` or `<body>`.
   - Name every `<dialog>` with `aria-labelledby` pointing to an `<h1>` inside the modal.
   - Include mandatory scroll-containment CSS:
     ```css
     dialog:modal { overscroll-behavior: contain; }
     dialog::backdrop { overflow: hidden; overscroll-behavior: contain; }
     ```
   - Scope `display` on `dialog` strictly to `dialog[open]` (never set unconditional `display: flex` or `display: grid` on bare `dialog`).
   - Add `closedby="any"` on light-dismissable dialogs (Follow-Along Detail & API Settings) and `closedby="closerequest"` on the Import/Edit Workbench. Implement the mandatory JS bounding-rect light-dismiss fallback when `!('closedBy' in HTMLDialogElement.prototype)` (checking pointerdown + pointerup outside `dialog.getBoundingClientRect()`). Reset `dialog.returnValue = ''` on `close`.

2. **Top-Layer Entry & Exit Animations (`animate-to-from-top-layer`)**:
   - Animate `dialog` and `dialog::backdrop` using `transition-property: opacity, transform, display, overlay;`, `transition-duration: 0.26s;`, `transition-timing-function: cubic-bezier(0.22, 1, 0.36, 1);`, followed by a **separate** `transition-behavior: allow-discrete;` rule (NEVER put `allow-discrete` inside the `transition` shorthand!).
   - Define `@starting-style` inside `:is(dialog[open]):where(:not([data-closing]))`.
   - Wrap `transform` transitions inside `@media (prefers-reduced-motion: no-preference)` and shorten `transition-duration: 0.1s` inside `@media (prefers-reduced-motion: reduce)`.
   - Implement the `closeTopLayer(dialogEl)` helper using `data-closing` + `getAnimations()` fallback when `!(window.CSS?.supports?.('overlay', 'auto') && canTransitionDisplay())`, routing `cancel` events and close buttons through `closeTopLayer`.

3. **Color Scheme & Browser UI Theming (`dark-mode`, `browser-ui-theming`)**:
   - Include `<meta name="color-scheme" content="dark light">` in `index.html`.
   - Set `color-scheme` on `:root` (`html`) — default to `dark` ("暗房模式") with a 3-way or 2-way theme toggle (`dark` / `light` / `system`) setting `color-scheme` and `data-theme` on `document.documentElement`.
   - Define raw light/dark custom properties, `@media (prefers-color-scheme: dark)` fallback, and `@supports (color: light-dark(white, black))` `light-dark(...)` tokens.
   - Set `accent-color` and `scrollbar-color` (with ≥3:1 thumb contrast, NEVER transition `scrollbar-color`, and do NOT set `scrollbar-width: thin` — keep `scrollbar-width: auto`).
   - Style `::selection`, use `:user-invalid` (never `:invalid`), and use `resize: vertical` on `<textarea>` (never bare `resize: none`).

4. **Semantic Container-Query Cards (`card`)**:
   - Each preset card in the gallery MUST use `<article class="memo-card">` as its root with `container-type: inline-size` and `@container` layout adaptation.
   - Keep `<img>` as a direct child or clean top media element with `aspect-ratio: 3 / 2; object-fit: cover;`.
   - Use a primary button/link inside the heading with `.card-primary-trigger::after { position: absolute; inset: 0; content: ""; }` and elevate secondary buttons (Favorite ★, Quick Edit, Delete) with `position: relative; z-index: 1`. Never alter `border-width` or `padding` on hover/selection.

5. **View Transitions (`same-document-transitions`)**:
   - Wrap category/app/search filter updates and theme switches in a helper `runWithViewTransition(fn)` that checks `if (!document.startViewTransition)` for graceful fallback, and include:
     ```css
     @media (prefers-reduced-motion: reduce) {
       ::view-transition-group(*), ::view-transition-old(*), ::view-transition-new(*) {
         animation: none !important;
       }
     }
     ```

---

## 4. Data Schema (`src/types/memo.ts`) — Future-Proof for V2 Conversion & `.xmp`/`.dng` Export

```ts
export type SourceApp =
  | 'lightroom'
  | 'iphone'
  | 'xingtu'
  | 'fujifilm'
  | 'ps_acr'
  | 'other';

export interface ColorParamItem {
  id: string;
  key: string;       // e.g. "曝光", "鲜明度", "高光", "色温", "橙色明度"
  value: string;     // e.g. "-15", "+25", "-0.35", "R+2 B-4"
  hint?: string;     // optional subtle note e.g. "暗部提亮"
}

export interface ColorParamGroup {
  id: string;
  groupName: string; // e.g. "光效", "颜色", "HSL / 混色器", "曲线与细节", "滤镜与配方"
  params: ColorParamItem[];
}

export interface StoredImage {
  id: string;
  dataUrl: string;   // Compressed JPEG/WebP DataURL or `/samples/...` asset path
  name: string;
  width?: number;
  height?: number;
}

export interface ColorMemo {
  id: string;
  frameCode: string; // e.g. "FRM 01A"
  title: string;
  sourceApp: SourceApp;
  tags: string[];
  coverImageId: string;
  images: StoredImage[];
  groups: ColorParamGroup[];
  note: string;
  favorite: boolean;
  createdAt: string;
  updatedAt: string;
}

export type AIProviderType = 'openai_compatible' | 'gemini';

export interface AISettings {
  provider: AIProviderType;
  presetId: 'dashscope' | 'gemini' | 'openai' | 'siliconflow' | 'custom';
  baseUrl: string;
  apiKey: string;
  model: string;
}
```

---

## 5. AI Vision Client (`src/services/aiVision.ts`)
- Compress uploaded screenshots on an offscreen `<canvas>` (max long edge `1600px`, JPEG quality `0.86`) before sending to VLM or saving to IndexedDB so screenshots stay crisp while keeping payloads fast and compact.
- Support BOTH:
  1. **OpenAI-Compatible Chat Completions (`POST ${baseUrl}/chat/completions`)** with `image_url` content parts (works out of the box with 阿里云百炼通义千问 `https://dashscope.aliyuncs.com/compatible-mode/v1` + `qwen-vl-max`, SiliconFlow `https://api.siliconflow.cn/v1`, OpenAI `https://api.openai.com/v1` + `gpt-4o-mini` / `gpt-4o`, OpenRouter, etc.).
  2. **Google Gemini REST API (`POST https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`)** with `inline_data` base64 images and `responseMimeType: "application/json"`.
- Craft a domain-expert Chinese Vision System Prompt tailored to Xiaohongshu & Douyin color-grading screenshots:
  - Recognizes iPhone Photos circular icon-only sliders (Exposure, Brilliance 鲜明度, Highlights, Shadows, Contrast, Brightness, Black Point, Saturation, Vibrance, Warmth, Tint, Sharpness, Definition), Lightroom sliders & 8-color HSL dots, Xingtu (光感, 结构, HSL), and Fujifilm recipes.
  - Preserves exact parameter names and explicit `+` / `-` signs.
  - Identifies which uploaded image index (`coverImageIndex`, 0-based) looks most like the finished photography sample photo vs UI slider screenshots!
  - Extracts 2–4 concise Chinese style/scene tags and any author tips/filter notes.
- Robust JSON extraction (strip markdown code fences if returned by third-party OpenAI-compatible relays, validate structure, provide clear Chinese error messages if API key is missing/invalid or CORS-blocked).
- Include a **"测试连接" (Test Connection)** button in the API Settings dialog, AND a **"✨ 演示 AI 识图流程" (Demo AI Parse)** button inside the Import Workbench so users without an API key handy can still test the entire visual extraction animation + side-by-side calibration UX!
