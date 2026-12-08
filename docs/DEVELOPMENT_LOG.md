# ClearForm Development Log

## 2026-12-08 — Initial Build (Phases 1–5)

### Environment Inspection
- Verified local toolchain: Rust `1.100.0` (`x86_64-pc-windows-msvc`), MSVC VS 2019/18, Node `v22.22.0`, pnpm `10.33.0`, Tauri CLI, Git `2.54.0`, and Ollama.
- Generated valid PNG & ICO application icons (`scripts/generate-icons.mjs`) and 4 synthetic fictional PDF fixtures (`scripts/generate-test-pdfs.ts`): flat Power of Attorney form, interactive AcroForm, rotated/cropped mixed-size PDF (0°/90°/180°/270°), and a companion guidance booklet.

### Phase 1 — Core PDF Editor, Coordinate Engine & Rust Backend
- Built Rust + Tauri v2 backend (`src-tauri/src/`) with AES-256-GCM + Argon2id encryption (`crypto.rs`), atomic writes & zero-overwrite draft deletion (`storage.rs`), loopback-guarded OpenAI-compatible HTTP proxy (`ai_proxy.rs`), and secure temp-file Whisper bridge (`whisper_bridge.rs`).
- Verified `cargo test`: **9/9 Rust unit tests passing**.
- Built canonical PDF coordinate transform engine (`src/pdf/coordinates.ts`), safe PDF.js renderer (`src/pdf/renderer.ts`), and non-destructive `pdf-lib` exporter (`src/pdf/exporter.ts`).
- Built Zustand project store with 100-step undo/redo, copy/paste, tremor-friendly nudge/resize, and auto-recovery serialization.
- Verified `vitest`: **15/15 Phase 1 tests passing**.

### Phase 2 — Automatic Form Detection & Local OCR
- Implemented native AcroForm widget extractor (`src/detection/acroform.ts`), CTM-aware PDF vector geometry detector (`src/detection/geometry.ts`), semantic field classifier (`src/detection/classifier.ts`), and local `tesseract.js` OCR worker (`src/detection/ocr.ts`).
- Caught and resolved two issues during real-fixture testing:
  1. `pdf-lib` comb check method is `isCombed()` rather than `isComb()`.
  2. Real PDF generators (`pdf-lib`, Word, Chrome) emit rectangles via CTM `cm` transforms and 4-segment `m l l l h` paths rather than bare `re` operators; upgraded `parseVectorPrimitivesFromStream` with a full CTM matrix stack.
- Verified `vitest`: **19/19 tests passing**.

### Phase 3 — Local AI Integration & Supporting Guidance Documents
- Built prompt-injection sanitizer (`src/ai/sanitizer.ts`), local BM25 guidance indexer with `[Document, Page, Section]` citations (`src/ai/guidanceIndex.ts`), and provider-agnostic OpenAI-compatible AI client (`src/ai/client.ts`).
- Verified `vitest`: **23/23 tests passing**.

### Phase 4 — Voice Dictation, TTS, Multilingual & Guided Mode
- Built pure-TS 16-kHz mono PCM WAV recorder/encoder (`src/speech/wavEncoder.ts`), hands-free voice command parser (`src/speech/commands.ts`), unified Whisper HTTP / CLI / Browser Speech runner (`src/speech/stt.ts`), local OS TTS controller (`src/speech/tts.ts`), and side-by-side verified multilingual translator (`src/speech/translator.ts`).
- Built accessible 3-panel workspace, Field Inspector with tremor-friendly controls, AI/Voice/Guidance Assistant panel, full-screen Guided Completion Mode, Settings modal, and Legal Disclaimer modal.
- Verified `vitest`: **26/26 tests passing**.

### Phase 5 — Validation, Security Hardening, Packaging & Docs
- Built offline deterministic document validator (`src/validation/validator.ts`) separating confirmed formatting issues from optional AI consistency suggestions.
- Added React accessibility/disclaimer UI integration test (`tests/app-ui.test.tsx`).
- Verified `tsc --noEmit` (0 errors), `vitest` (**29/29 tests passing**), and `vite build` (clean production bundle with Cloudflare Pages `_headers` CSP).
- Added GitHub Actions cross-platform build workflow for Windows (`.msi`/NSIS), macOS (universal `.dmg`/`.app`), and Browser Edition (`dist/`).

### Feature Expansion — Paper Photo Capture & Connected Guidance Hub
- **Feature 1 (Photo/Camera Paper Form Capture & Raster Detection)**:
  - Built local 4-corner perspective homography warp & integral-image lighting/shadow cleanup (`src/scan/imageEnhance.ts`) and multi-page A4/Letter PDF generator (`src/scan/photoToPdf.ts`).
  - Built pure-pixel bitmap line/box/comb/checkbox detector (`src/detection/rasterGeometry.ts`) wired into `src/detection/pipeline.ts` as an automatic fallback for photographed paper forms and scanned PDFs.
  - Built accessible `PhotoCaptureModal.tsx` with live webcam capture, tremor-friendly 3-second steady timer, multi-page staging, 4-corner handles, and auto-OCR + field detection.
  - Updated `public/_headers` `Permissions-Policy` to allow local `camera=(self)`.
- **Feature 2 (Connected Accompanying Guidance Documentation Hub)**:
  - Added `fflate` for 100% local Word `.docx` XML parsing alongside PDF (+ OCR fallback), sanitized HTML, Markdown, and plain text importers (`src/guidance/importers.ts`) plus a built-in Practice POA official-style guide.
  - Built offline structural question/section ID matcher (`src/guidance/matcher.ts`) with manual field pinning, integrated directly into `FieldInspector.tsx`, `GuidedModeView.tsx`, and the searchable `GuidanceHubPanel.tsx`.
