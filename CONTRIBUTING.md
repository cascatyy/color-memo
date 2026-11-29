# 参与贡献 · Contributing to ColorMemo

感谢你对 **ColorMemo（影像调色志）** 的关注！欢迎提交 Bug 反馈、功能建议或 Pull Request。

## 开发环境准备

1. Fork 本仓库并克隆到本地。
2. 安装 **Node.js `>= 20`** 与 **pnpm**。
3. 安装依赖并启动开发服务器：
   ```bash
   pnpm install
   pnpm run dev
   ```

## 开发规范

- 修改代码前，请先阅读 [AGENTS.md](./AGENTS.md) 与 [docs/specs/CODEX_SPEC.md](./docs/specs/CODEX_SPEC.md)。
- **保持克制运行时依赖**：除 `react`、`react-dom`、`lucide-react`、`idb` 及按需延迟加载的 `tesseract.js` 外，请勿随意引入重型 UI 框架或第三方状态管理库。
- **Web 平台与无障碍规范**：
  - 模态弹窗使用原生 `<dialog>` + `.showModal()`（通过 `DialogShell`），不要在 `<html>` 或 `<body>` 上锁定滚动。
  - 动效需尊重 `@media (prefers-reduced-motion: reduce)`。
- 提交 PR 前请确保类型检查与生产构建完全通过：
  ```bash
  pnpm run build
  ```

## 提交信息规范（Conventional Commits）

建议使用语义化提交前缀：
- `feat:` 新功能
- `fix:` Bug 修复
- `docs:` 文档更新
- `style:` 样式或排版调整
- `refactor:` 代码重构
- `chore:` 构建配置、工程规范与依赖维护
