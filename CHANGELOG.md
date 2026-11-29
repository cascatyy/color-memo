# Changelog

All notable changes to **ColorMemo** are documented in this file.

## [3.5.0] - 2026-11-29

### Added
- **On-Device Offline OCR (`localOcr.ts`)**: Added privacy-preserving client-side screenshot text extraction powered by lazy-loaded `tesseract.js` WASM with `chi_sim` + `eng` language data, automatic dark-UI inversion preprocessing, and bundled `/ocr/` static assets via `vite.config.ts`.
- **Editorial Archive Stamp & Proofing Polish**: Added archive receipt stamp feedback on save, card highlight locator, and follow-along completion proof stamp.
- **Film Sprocket Stage Transitions**: Added animated film-frame advance transitions with sprocket rails when switching Hero showcase scenes.
- **Persistent Draft Recovery (`MemoDraft`)**: Added IndexedDB `drafts` store (`colormemo-db` v2) and a dog-ear resume card in `SmartNoteBento` to recover unfinished recipes across refreshes.
- **Optical Rangefinder Backdrop & Tactile Motion**: Added interactive pointer-reactive canvas backdrop (`InteractiveBackdrop`), spotlight borders, 3D card print tilt, and magnetic controls with `prefers-reduced-motion` support.
- **Social Note Link Proxy**: Added `/api/parse-social-note` Vite middleware (`vite.config.ts`) for extracting public Xiaohongshu / Douyin note metadata and preview images.

## [3.0.0] - 2026-11-28

### Changed
- **Bold Editorial Zine Redesign**: Replaced SaaS card styling with a mixed-script editorial typography system (`Noto Serif SC`, `Fraunces`, `Syne`, `Noto Sans SC`, `JetBrains Mono`), split before/after hero photo stage with negative loupe, and tactile swatch cards.

## [2.0.0] - 2026-11-28

### Added
- **Local Smart Note Parser & Auto-Categorizer**: Added offline regex/alias extraction for Chinese & English color-grading recipes and 7-category style inference.

## [1.0.0] - 2026-11-28

### Added
- Initial **ColorMemo** release with multi-image import (up to 9 images), BYOK multimodal vision extraction, calibration workbench, film contact-sheet gallery, follow-along mode, and IndexedDB + JSON backup persistence.
