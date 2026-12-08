# ClearForm Architecture Specification

## 1. Dual-Target Architecture

ClearForm uses a **Rust + Tauri v2** desktop shell paired with a **TypeScript + React 19 + Vite** frontend. This delivers:
1. **Standalone native desktop applications** for Windows (`.msi` / NSIS) and macOS (`.dmg` / `.app`) with Rust-powered cryptography, atomic filesystem writes, zero-overwrite sensitive temp-file cleanup, CORS-free local AI networking, and native Whisper CLI orchestration.
2. **A zero-backend Browser Edition** deployable as static files on Cloudflare Pages from the exact same frontend codebase.
3. **Full WCAG 2.2 AA accessibility**, leveraging OS-native screen readers (NVDA, JAWS, Windows Narrator, macOS VoiceOver) over semantic HTML and ARIA landmarks.

All OS/browser differences are isolated behind `src/platform/adapter.ts`.

---

## 2. Canonical PDF Coordinate System (`src/pdf/coordinates.ts`)

Every overlay field is stored in **Visual Page Points** (`1 pt = 1/72 inch`), measured from the **top-left corner of the visually upright `CropBox`** of its page.

- **Zoom & DPI Independence**: Rendering at any zoom scale `z` multiplies directly (`px = pt * z`). Resizing windows or moving across HiDPI monitors never shifts field coordinates.
- **Rotation & CropBox Transform on Export**: Given `cropBox = (cx, cy, cw, ch)` and page rotation `R ∈ {0, 90, 180, 270}`:
  - `R = 0°`: `px = cx + vx`, `py = cy + ch - vy`, text rotate `0°`
  - `R = 90°`: `px = cx + vy`, `py = cy + vx`, text rotate `90°`
  - `R = 180°`: `px = cx + cw - vx`, `py = cy + vy`, text rotate `180°`
  - `R = 270°`: `px = cx + cw - vy`, `py = cy + ch - vx`, text rotate `270°`
- **Non-Destructive Guarantee**: Original PDF bytes are never mutated; exporting clones the source buffer into a fresh `PDFDocument` via `pdf-lib` and embeds only the completed overlay layer. `signature_marker` fields are intentionally skipped on export so ClearForm never draws fake signatures.

---

## 3. Intelligent Detection & Local OCR Pipeline (`src/detection/`)

1. **Native AcroForm Extractor (`acroform.ts`)**: Parses interactive PDF text fields, multiline fields, combed character fields, checkboxes, radio groups, and dropdowns via `pdf-lib`.
2. **CTM-Aware Vector Geometry Detector (`geometry.ts`)**: Parses PDF content stream operators (`q`, `Q`, `cm`, `re`, `m`, `l`, `h`, `S`, `f`) with a full affine CTM stack to recover blank lines, entry boxes, checkboxes, and adjacent equal-width square comb grids.
3. **Local OCR (`ocr.ts`)**: Detects image-only pages (< 25 embedded alphanumeric chars) and runs local `tesseract.js` in a Web Worker, mapping word bounding boxes back to Visual Page Points.
4. **Semantic Classifier (`classifier.ts`)**: Associates nearest left/right/above text labels and classifies Name, Date, Address, Postcode, Phone, Email, Checkbox, Signature, and Witness regions.

---

## 4. Security, Privacy & Prompt-Injection Hardening

| Threat | Mitigation |
|---|---|
| Malicious PDF scripts / XFA | `pdfjs-dist` initialized with `isEvalSupported: false`, scripting disabled, `disableAutoFetch: true`, strict CSP |
| Unintended cloud data exfiltration | Zero telemetry; Rust (`ai_proxy.rs`) and TS (`adapter.ts`) enforce strict loopback-only checks (`localhost`, `127.0.0.1`, `::1`); external URLs rejected unless user explicitly opts in |
| Prompt injection inside PDFs | All PDF and guidance text sanitized and fenced inside `<untrusted_document_data>` / `<untrusted_guidance_data>` blocks with hardened system instructions |
| AI hallucination / unauthorized edits | AI never writes directly to form fields; translations require side-by-side user approval; Official Guidance is displayed separately from AI Interpretation |
| Sensitive draft / audio files on disk | Atomic temp-then-rename project saves; optional AES-256-GCM + Argon2id encryption (`crypto.rs`); zero-overwrite deletion before unlink for drafts and Whisper temp WAV files (`TempAudioGuard`) |
| Path traversal in draft recovery | Draft IDs strictly validated to `[A-Za-z0-9_-]{1,128}` |

---

## 5. Open-Source License Compatibility

All dependencies use permissive MIT, Apache-2.0, ISC, or BSD licenses compatible with MIT distribution:
- Frontend: `react`, `react-dom`, `zustand`, `pdf-lib`, `@pdf-lib/fontkit`, `lucide-react`, `vite`, `vitest` (MIT/ISC); `pdfjs-dist`, `tesseract.js` (Apache-2.0).
- Rust Backend: `tauri`, `tauri-plugin-dialog`, `tauri-plugin-fs`, `serde`, `tokio`, `reqwest`, `aes-gcm`, `argon2`, `zeroize`, `directories`, `sha2`, `url`, `thiserror` (MIT / Apache-2.0).
