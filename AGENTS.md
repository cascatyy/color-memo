# Workspace Guidelines (`color-memo`)

- Read `CODEX_SPEC.md` before writing or modifying any files.
- **Browser Support:** Baseline 2025+ modern web features with the exact lightweight fallbacks specified in `CODEX_SPEC.md` Section 3 (no external UI framework bloat; keep zero extra runtime dependencies beyond `react`, `react-dom`, `lucide-react`, `idb`).
- Ensure `pnpm run build` passes with zero TypeScript or Vite errors before finishing.
