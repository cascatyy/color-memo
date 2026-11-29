<div align="center">

# COLOR*Memo.* · 影像调色志 | Editorial Color-Grading Archive

**把散落的光影配方，Pin 成一册私人暗房画报。**

*A local-first editorial zine web app for collecting, parsing, organizing, and following photography color-grading recipes.*

[![Live Demo](https://img.shields.io/badge/Live_Demo-GitHub_Pages-C93B2B?style=flat-square&logo=githubpages)](https://cascatyy.github.io/color-memo/)
[![React](https://img.shields.io/badge/React-19-141414?style=flat-square&logo=react)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.7-141414?style=flat-square&logo=typescript)](https://www.typescriptlang.org/)
[![Vite](https://img.shields.io/badge/Vite-6.1-141414?style=flat-square&logo=vite)](https://vite.dev/)
[![CI](https://github.com/cascatyy/color-memo/actions/workflows/ci.yml/badge.svg)](https://github.com/cascatyy/color-memo/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-C93B2B?style=flat-square)](./LICENSE)

**[在线体验 Live Demo](https://cascatyy.github.io/color-memo/)** · [核心特性](#-核心特性) · [界面预览](#-界面预览) · [快速开始](#-快速开始) · [项目结构](#-项目结构) · [作者与致谢](#-作者与致谢) · [English Summary](#-english-summary)

</div>

---

## 📖 项目简介

**ColorMemo（影像调色志 / 调色备忘录）** 是一款面向摄影与后期创作者的**纯本地优先（Local-First）** Web 应用。它帮你把散落在小红书、抖音教程或相册截图里的调色参数，整理成可检索、可对照、可逐步勾选跟调的私人胶片印相集（Contact Sheet）。

应用采用 **先锋摄影画报（Editorial Zine）× 徕卡暗房（Leica Darkroom）** 双主题视觉语言，无需后端数据库，所有配方、参考截图与未保存草稿均持久化保存在浏览器 `IndexedDB` 中，并支持一键导入导出完整 JSON 备份包。

---

## ✨ 核心特性

### 1. 杂志封面与光学互动体验
- **双栏画报首屏**：左侧为示例色调对比滑块（支持 `01 镰仓晴空` / `02 琥珀咖啡` / `03 新宿雨夜` 胶片过片切换与**底片放大镜**细节检视），右侧为「笔记拆解器」快速入口。
- **双主题切换**：支持暖棉纸质感的 **纸本模式（Light）** 与低干扰观片 **暗房模式（Dark）**。
- **交互动效体系**：全屏光学取景微棱镜点阵背景（`InteractiveBackdrop`）、卡片 3D 倾斜、磁性按钮与聚光灯描边（尊重 `prefers-reduced-motion`）。

### 2. 智能笔记拆解、本机离线 OCR 与云端识图（BYOK）
- **免 Key 本地拆解**：粘贴小红书 / 抖音教程文案、评论区参数或拖入/粘贴（`Ctrl+V` / `Cmd+V`）最多 9 张截图，内置 `socialNoteParser` 可离线识别中英文参数名、正负号、单位（`EV` / `K` / `%`）、HSL 通道与富士白平衡偏移（如 `R+2 B-4`），并自动推断调色软件与风格分类。
- **本机离线截图识字（OCR）**：基于延迟加载的 `tesseract.js` WASM 引擎与中英文字库（`chi_sim` + `eng`），针对暗色修图界面做了自动反色、放大与对比度增强预处理，截图全程留在本机浏览器中识别，首次加载后支持断网离线复用。
- **分享链接元数据抓取**：开发与预览服务器内置 `/api/parse-social-note` 中间件（`vite.config.ts`），支持解析小红书 / 抖音公开分享链接的标题、正文与配图。
- **可选云端多模态识图（BYOK）**：支持自带 API Key（仅存储在浏览器本地 `localStorage`），内置 **通义千问（`qwen-vl-max`）**、**Gemini（`gemini-2.5-flash`）**、**硅基流动**、**OpenAI** 与自定义 OpenAI 兼容接口预设。

### 3. 校对工作台与跟调模式
- **6 大主流调色工具模板**：覆盖 `iPhone 相册`、`Lightroom`、`醒图`、`富士胶片`、`PS / ACR` 与 `通用` 参数结构。
- **7 大自动风格归类**：`清透人像`、`胶片复古`、`日系晴空`、`落日暖金`、`森系自然`、`暗调夜景`、`静物日常`。
- **草稿续页保护**：新建编辑中途退出或刷新页面时，草稿自动保存到 `IndexedDB`，首页呈现「未完草稿续页」折角卡，一键恢复截图与参数。
- **修图跟调清单（Follow-Along Mode）**：独立清单视图支持逐项打勾、实时进度环、参数零点对比条、查看放大参考图（Lightbox）、一键复制纯文本配方，且跟调进度按配方独立持久化。

### 4. 纯本地存储与原生 Web 平台实践
- **零后端持久化**：基于 `idb` 封装的 `IndexedDB`（`colormemo-db`），首次启动内置 4 套精选示例配方，支持一键导出/导入完整 JSON 备份包。
- **Modern Web Baseline**：严格采用原生 `<dialog>` + `showModal()`、`closedby` 轻关闭、Top-Layer `@starting-style` 出入场动画、Container Queries（`@container`）、View Transitions 与 CSS `light-dark()`。

---

## 📸 界面预览

| 桌面端 · 纸本模式（Light） | 桌面端 · 暗房模式（Dark） |
| :---: | :---: |
| ![桌面端纸本模式](./docs/screenshots/desktop-light.png) | ![桌面端暗房模式](./docs/screenshots/desktop-darkroom.png) |

| 底片放大镜对比演示 | 移动端首页（390px） | 移动端修图跟调模式 |
| :---: | :---: | :---: |
| ![底片放大镜](./docs/screenshots/film-loupe.png) | ![移动端首页](./docs/screenshots/mobile-home.png) | ![移动端修图跟调](./docs/screenshots/follow-along-mobile.png) |

---

## 🚀 快速开始

### 环境要求
- **Node.js** `>= 20.0.0`
- **pnpm** `>= 9`（或使用 `corepack enable`）

### 安装与运行

```bash
# 1. 克隆仓库
git clone https://github.com/cascatyy/color-memo.git
cd color-memo

# 2. 安装依赖
pnpm install

# 3. 启动开发服务器（默认 http://127.0.0.1:5173）
pnpm run dev
```

### 常用命令

```bash
# 类型检查与生产构建（输出至 dist/）
pnpm run build

# 仅执行 TypeScript 类型检查
pnpm run typecheck

# 本地预览生产构建（默认 http://127.0.0.1:4173）
pnpm run preview
```

> **提示**：如果你计划使用「从分享链接抓取小红书/抖音元数据」功能，请使用 `pnpm run dev` 或 `pnpm run preview` 启动服务（该功能由 `vite.config.ts` 中的服务端中间件提供；纯静态托管时仍可正常使用本地文案拆解、截图导入、BYOK 云端识图及全部离线归档能力）。

---

## 📂 项目结构

```text
color-memo/
├── .github/
│   ├── ISSUE_TEMPLATE/         # Bug 反馈与功能建议模板
│   ├── workflows/ci.yml        # GitHub Actions 自动类型检查与构建
│   └── PULL_REQUEST_TEMPLATE.md
├── docs/
│   ├── screenshots/            # README 预览截图
│   └── specs/                  # 工程与视觉迭代规范文档 (V1 ~ V3.5)
├── public/samples/             # 内置示例样张（4 张内置配方封面）
├── src/
│   ├── components/             # UI 组件（双栏舞台、笔记拆解器、工作台、跟调弹窗等）
│   ├── data/                   # 初始示例配方数据 (seedMemos.ts)
│   ├── services/               # IndexedDB 存储、本地解析器、离线 OCR、BYOK 视觉识图客户端
│   ├── styles/                 # 全局样式与双主题 Design Tokens (index.css)
│   ├── types/                  # 核心数据结构与软件/风格元数据 (memo.ts)
│   ├── utils/                  # 指针位置、磁性动效、Web 平台工具与图片压缩
│   ├── App.tsx                 # 应用主状态与布局编排
│   └── main.tsx                # React 19 入口
├── index.html
├── package.json
├── tsconfig.json
├── vite.config.ts              # Vite 配置与 /api/parse-social-note 中间件
├── CONTRIBUTING.md
├── SECURITY.md
└── LICENSE
```

---

## 🌐 English Summary

**ColorMemo** is a local-first, editorial-zine-inspired web application built with **React 19**, **TypeScript**, **Vite 6**, and **IndexedDB (`idb`)** for photographers and colorists.

- **Collect & Parse**: Paste Xiaohongshu / Douyin tutorial notes, public share links, or up to 9 screenshots. A built-in offline parser (`src/services/socialNoteParser.ts`) extracts parameters, HSL channels, and Fujifilm WB shifts, and auto-classifies source apps (`Lightroom`, `iPhone Photos`, `Xingtu`, `Fujifilm`, `PS / ACR`) and aesthetic categories.
- **Optional BYOK Vision**: Bring your own API key (stored locally in `localStorage`) for Qwen-VL, Gemini, SiliconFlow, OpenAI, or any OpenAI-compatible multimodal endpoint.
- **Follow-Along Checklist**: Check off adjustments step by step with persistent per-recipe progress, center-zero magnitude bars, lightbox screenshot zoom, and one-click plain-text export.
- **Zero-Backend Privacy**: Recipes, compressed screenshots, and active drafts live in your browser's `IndexedDB` (`colormemo-db`), with full JSON backup export/import.

---

## 👥 作者与致谢 · Authors & Credits

本项目由人类创作者与多智能体协同共创完成：

- **[@cascatyy](https://github.com/cascatyy)** — 项目发起人、产品创意与审美验收
- **Gemini (Google Antigravity)** — 联合创作：整体架构搭建、画报风多字体排版与双主题视觉系统、光学交互动效、GitHub 工程化与 CI 配置
- **ChatGPT (OpenAI Codex)** — 联合创作：工程稳健性打磨、移动端/窄屏交互细节优化、草稿续页保护与本机离线截图 OCR（`tesseract.js`）

*Built through collaborative human-AI engineering with **Gemini** (Google Antigravity) & **ChatGPT** (OpenAI Codex).*

---

## 🤝 参与贡献与开源协议

- 欢迎阅读 [CONTRIBUTING.md](./CONTRIBUTING.md) 提交 Issue 或 Pull Request。
- 安全问题反馈请参见 [SECURITY.md](./SECURITY.md)。
- 本项目基于 [MIT License](./LICENSE) 开源。
