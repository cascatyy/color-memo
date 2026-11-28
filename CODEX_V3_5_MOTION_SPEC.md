# ColorMemo V3.5 — 全站指针互动动效与高雅批注字体升级规范 (Optical Rangefinder Interactive Motion Suite)

## 1. 必改项一：彻底移除俗气手写体 `Ma Shan Zheng`，升级为徕卡/画报级衬线批注
用户在截图中专门圈出右上角 `把小红书文案丢进来，秒拆配方归档！` 指出：**“这一段中文字体换一下，不要用这种字体，太俗了”**。
1. **`index.html`**：从 Google Fonts `<link>` 中**彻底删除 `Ma+Shan+Zheng`**（保留 `Noto Serif SC`、`Fraunces`、`Syne`、`Noto Sans SC`、`JetBrains Mono` 五套高品质字体）。
2. **`src/styles/index.css`**：彻底删除 `--font-hand`，严禁在任何地方使用手写体/楷体/行书或 `-2deg` 歪斜文字。
3. **`src/components/SmartNoteBento.tsx` (`.clipper-annotation`)**：
   - 将原本歪斜的文字替换为克制、高级的**瑞士画报双语批注栏**（水平对齐，绝不倾斜）：
     ```tsx
     <p className="clipper-annotation mixed-type">
       <span className="annotation-kicker mono">01 // QUICK CLIP</span>
       <span className="annotation-copy">粘贴小红书文案，自动拆解参数归档</span>
       <svg className="annotation-arrow" viewBox="0 0 28 16" aria-hidden="true">
         <path d="M2 2v8h22m-4-4 5 4-5 4" />
       </svg>
     </p>
     ```
   - 样式要求：
     - `.annotation-kicker`：`JetBrains Mono` `0.6875rem`（`600`，`letter-spacing: 0.08em`），朱砂红文字配 `1px` 细框线小标签（`padding: 0.14rem 0.42rem; border: 1px solid var(--accent-primary); color: var(--accent-ink); background: var(--accent-wash)`）。
     - `.annotation-copy`：**`Noto Serif SC` SemiBold (`600`)**，`font-size: clamp(0.875rem, 0.8rem + 0.28vw, 1.02rem)`，`letter-spacing: 0.03em`，颜色 `var(--text-primary)`，雅致利落、毫无廉价感。
     - `.annotation-arrow`：精致直角取景导引箭头（`stroke-width: 1.4`），当鼠标靠近 `.clipper-column` 时箭头轻盈向右下方微移响应。

---

## 2. 必改项二：全屏可互动鼠标响应背景 (`src/components/InteractiveBackdrop.tsx`)
用户明确要求：**“在背景加一个可互动的动效，就是鼠标移动就可以动的这种，类似于这种动效，你多加一点”**，同时保持苹果/徕卡画报的简约高级克制感（绝不炫彩刺眼）。

新建 `src/components/InteractiveBackdrop.tsx` 并在 `src/App.tsx` 根节点挂载：
1. **视觉与物理机制（Optical Rangefinder Field · 光学取景微棱镜矩阵）**：
   - 渲染 `<canvas className="optical-backdrop" aria-hidden="true" />`（`position: fixed; inset: 0; z-index: 0; width: 100%; height: 100%; pointer-events: none;`；确保 `.site-header` 为 `z-index: 3`，`.main-shell` 为 `position: relative; z-index: 1`）。
   - 画布按约 `42px` 间距生成整齐的微距网格节点（大多数节点为 `1.15px` 半径精密圆点，每 `3` 行 `× 3` 列交点处绘制 `3.5px` 十字微棱镜准星 `+`）。
   - **鼠标移动物理场（核心互动）**：
     - 监听 `window` 的 `pointermove`、`pointerdown`、`pointerleave`（`passive: true`）。
     - 光标周围 `240px` 半径形成**光学透镜引力/折射场**：范围内的网格点与十字准星受到平滑的径向推开 + 轻微切向旋动目标位移（最大位移约 `11px`），每个节点拥有独立的弹簧速度与阻尼（`vx`, `vy`，stiffness `~0.12`, damping `~0.78`），鼠标划过时如同手指拂过精密光学棱镜水面，产生细腻丝滑的波纹回弹！
     - 靠近光标中心的节点透明度自然提亮，并从纸墨灰平滑过渡渲染为徕卡朱砂红（`light` 模式 `#E63B2E`，`dark` 模式 `#FF5242`），光标中心还伴随一圈柔和的 `radial-gradient` 暖色暗房追光光晕（使用平滑插值跟随光标）。
     - **鼠标点击快门涟漪**：每次在页面任意位置 `pointerdown` 时，在点击坐标生成一圈扩散的光学光圈细环（半径从 `8px` 扩散至 `130px` 并渐隐，持续约 `620ms`）。
2. **零空闲功耗与无障碍合规（`motion` 规范）**：
   - **按需唤醒（On-Demand RAF）**：不要无限空转循环！仅当 `pointermove` / `pointerdown` / `resize` / `theme` 变化时唤醒 `requestAnimationFrame`；当鼠标静止且所有节点速度与位移收敛（`< 0.04px`）且无活跃点击涟漪时，自动停止 RAF（`rafId = 0`），静止绘制一帧静态精密微网格，空闲 CPU 占用为 0%，完全符合 WCAG 2.2.2（无自动持续超过 5 秒的无控动画）！
   - 当 `prefers-reduced-motion: reduce` 或 `document.hidden` 时，仅绘制静态微距点阵，不运行物理动画。

---

## 3. 必改项三：多层次指针跟随与触感微交互矩阵（全站“多加一点”精致互动）

### A. 指针聚光灯暗房蓝图显影层（`interactive-content-reveal` 规范）
- 在 `src/styles/index.css` 顶层使用 `@property` 注册：
  ```css
  @property --inner-size {
    syntax: "<length-percentage>";
    inherits: true;
    initial-value: 0px;
  }
  @property --outer-size {
    syntax: "<length-percentage>";
    inherits: true;
    initial-value: 0px;
  }
  ```
- 在 `.hero-grid`（或 `.recipe-ticket`）内放置一个纯装饰性蓝图显影层 `.spotlight-blueprint`（`aria-hidden="true"`, `pointer-events: none`），带有精密 `24px` 细格线与徕卡朱砂红微距刻度线，通过 `mask-image` 与 `-webkit-mask-image` 的 `radial-gradient(circle at var(--mouse-x, 50%) var(--mouse-y, 50%), black var(--inner-size, 0%), transparent var(--outer-size, 0%))` 实现**鼠标移入时平滑绽放聚光灯显影**（`:hover` 时 `--inner-size: 70px; --outer-size: 230px;`），仅过渡 `--inner-size, --outer-size`，座标 `--mouse-x, --mouse-y` 实时跟随无延迟（使用 `ResizeObserver` 缓存容器尺寸避免 `getBoundingClientRect` 布局抖动）！
- 严格遵循无障碍规则：所有真实文字与按钮默认 100% 清晰可见，聚光灯层仅作指针视觉增强；并在 `@media (prefers-reduced-motion: reduce)` 下为 `.spotlight-blueprint` 设置 `transition: none !important;`。

### B. 印相卡片 3D 银盐相纸倾斜 + 动态光泽掠影 + 色卡悬浮色值（`MemoCard.tsx`）
- **3D 物理倾角与相纸反光**：在精细指针设备且未开启减少动态效果时，鼠标在 `.memo-card` 上移动实时计算相对位置，写入 `--card-rx`（`±4deg`）、`--card-ry`（`±5deg`）与 `--glare-x` / `--glare-y`（百分比）：
  - `.memo-card` 平滑呈现银盐相纸立体微倾与错位版画阴影联动，`.card-media::after` 呈现一束柔和的相纸表面光学漫反射光泽随鼠标流动，离开卡片时平滑回弹归零！
  - 封面图在卡片悬停时产生细腻景深微缩放（`scale: 1.035`，基础状态显式声明 `scale: 1; translate: 0px;` 遵循 `individual-transform-properties` 规范防止悬停时层叠上下文突变）。
- **互动五色色板放大镜（Interactive Swatch Loupe）**：
  - `.card-swatches > span` 增加 `data-hex={hex}`。鼠标滑过某个色块时，该色块以物理弹簧曲线展开（`flex-grow: 2.3`）并微微上浮，同时通过伪元素 `::after`（`content: attr(data-hex)`）在色块上方/内部浮现精致等宽色值胶囊！

### C. 磁吸触感按钮（Magnetic Pull）与取景拉帘舞台升级（`HeaderBar.tsx`, `SmartNoteBento.tsx`, `HeroSplitStage.tsx`）
- 创建一个轻量复用辅助函数或 Hook（如 `src/utils/magnetic.ts`）：为顶部 `贴入截图` 主按钮、暗房切换按钮、`SmartNoteBento` 的 `拆解调色方案并归档` 主按钮提供**微磁吸跟随**（鼠标在按钮上移动时，按钮产生 `±3.5px` 的细腻磁吸位移 `--mag-x / --mag-y`，移出时以弹簧曲线回弹至 `0px`，按下 `:active` 时 `scale: 0.97` 提供清脆机械快门按压感）。
- **`HeroSplitStage.tsx` 互动升级**：
  - 鼠标在取景舞台移动时，圆型拉帘手柄 `.stage-handle` 随光标纵向位置轻微顺滑跟手偏移（`--handle-y`，范围 `32%`–`68%`，移出归位 `50%`），并在图片切换场景（`01` / `02` / `03`）时加入柔和暗房显影过渡动效！
- **物理弹簧曲线（`natural-interactions` 规范）与兄弟节点交错动画（`dynamic-sibling-animations` 规范）**：
  - 对 `.sliding-indicator`、`.memo-card` 回弹、`.card-swatches > span`、`.backup-options` 展开使用**内联 `linear(...)` 弹簧缓动**，并在同一规则前一行先写 `var(--ease-out)` 关键字过渡作为旧浏览器回退（切勿将 `linear()` 放进 CSS 变量！）。
  - 对 `.memo-grid[data-entering] > .memo-card` 的交错入场延迟，在保留 `--stagger` 回退的基础上，用字面量时间单位包裹 `@supports (animation-delay: calc(sibling-index() * 0.04s))` 启用原生 `sibling-index()`！

---

## 4. 工程与验证约束
- 保持所有既有功能（截图粘贴/拖拽、AI 识图、小红书/抖音笔记解析与 7 类自动归类、IndexedDB 存储、备份导入导出、跟调清单弹窗）100% 完好。
- **不要启动任何长驻端口或运行无头浏览器脚本**（外部已有主控浏览器质检代理在 `5173` 端口实时监听）；仅需运行 `pnpm run build` 确保 TypeScript 与 Vite 零报错通过即可！
