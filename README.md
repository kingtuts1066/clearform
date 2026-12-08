# ClearForm — AI-Assisted Accessible PDF Reader & Overwriter

**ClearForm** is an open-source, privacy-first, accessible PDF reader, automatic form detector, and non-destructive text overlay application designed for people who experience difficulties completing paper-based legal, medical, or government forms (such as Powers of Attorney) due to physical disabilities, hand tremors, visual impairments, limited literacy, or language barriers.

Built with **Rust + Tauri v2** for **Windows (PC) & macOS** standalone desktop applications, sharing a single **TypeScript + React** frontend that also deploys as a static **Browser Edition** on Cloudflare Pages.

---

## Key Capabilities

- **Non-Destructive PDF Viewing & Overlay Editing**
  - Opens standard digital, interactive AcroForm, and scanned PDFs without ever modifying the original file.
  - Supports single-line text, multiline wrapped text, individual character **comb boxes** (e.g., `DDMMYYYY` dates and postcodes), checkboxes (`✓`, `✕`, `●`), dates, and physical signature reminders.
  - Exact coordinate transformations across all PDF rotations (`0°`, `90°`, `180°`, `270°`), arbitrary page dimensions (A4, US Letter, etc.), and cropped `CropBox` regions.
  - Undo/Redo, Copy/Paste, automatic local draft recovery, and printable PDF export.
- **Physical Paper Form Photo & Camera Scanning**
  - Photograph a paper form directly with a webcam/device camera (with a tremor-friendly 3-second steady timer) or import phone photos (JPG, PNG, WebP).
  - Local 4-corner perspective straightening, shadow/lighting cleanup (*Clean Document Scan* and *High-Contrast B&W*), and multi-page conversion into printable A4 or US Letter PDFs.
  - Pixel-level **raster form field detection** + local Tesseract OCR automatically finds blank lines, entry boxes, comb character grids, checkboxes, and signature areas on photographed and scanned paper forms.
- **Connected Accompanying Guidance Documentation Hub**
  - Import accompanying *"How to fill in this form"* booklets in **PDF** (with automatic OCR for scanned guides), **Word (`.docx`)**, **HTML**, **Markdown (`.md`)**, and **Text (`.txt`)** formats 100% locally.
  - Automatically links each form field to matching official instructions by question/section number (`1.2`, `Section 2`, `Part A`) and keyword relevance — working completely offline with zero AI required, plus manual section pinning, Read Aloud (TTS), full-text search, and one-click AI plain-language simplification.
- **Intelligent Automatic Form Detection & Local OCR**
  - Extracts native AcroForm widgets automatically.
  - Analyzes PDF vector geometry (with full CTM graphics-state tracking) to detect horizontal blank lines, rectangular entry boxes, adjacent character comb grids, and checkboxes.
  - Built-in local **Tesseract.js** OCR Web Worker for scanned/image-only PDF pages.
  - All auto-detected fields become fully editable overlays; users can manually add, move, resize, lock, or delete any field.
- **Optional Local AI Document Assistant & Official Guidance Citations**
  - Connects to any local OpenAI-compatible inference server: **Ollama**, **LM Studio**, **llama.cpp**, **WiCi Infer**, or custom endpoints.
  - Load companion **official guidance PDFs** (e.g., government LP1F guidance booklets) indexed locally with BM25 retrieval so explanations cite exact `[Document, Page, Section]`.
  - Clearly distinguishes **Official Guidance** from **AI Interpretation**, treats document text as untrusted data (prompt-injection hardened), and never invents personal information.
- **Voice Dictation, Local Text-to-Speech & Multilingual Support**
  - Records 16-kHz mono PCM WAV locally for **Whisper** (`whisper.cpp` HTTP server or Desktop `whisper-cli` binary with secure temp-file wiping) plus optional OS/Browser Speech fallback.
  - Hands-free voice commands (`"next field"`, `"previous field"`, `"explain this field"`, `"read question"`, `"tick box"`, `"clear field"`, `"undo"`).
  - Local OS Text-to-Speech reads questions, explanations, and entered answers aloud.
  - Side-by-side multilingual translation with back-translation verification and explicit user approval before insertion.
- **Guided Form Completion Mode & WCAG 2.2 AA Accessibility**
  - Simplified full-screen one-question-at-a-time wizard synced live with the PDF preview.
  - Light, Dark, High-Contrast Light, and High-Contrast Dark themes; 100%–175% interface scaling; wide-spaced high-legibility typography; 48×48px+ hit targets; tremor-friendly Nudge & Resize buttons; keyboard navigation; and ARIA live-region announcements.
- **Pre-Export Validation & Privacy-First Security**
  - Separates confirmed offline formatting checks (empty fields, text/comb overflow, impossible dates, unchecked checkbox groups, physical signature & witness reminders) from optional AI consistency suggestions.
  - Zero telemetry, zero accounts, local-only by default; non-loopback AI endpoints are blocked in both Rust and TypeScript until explicitly opted in.
  - Optional **AES-256-GCM** encrypted project saving (Argon2id on Desktop, PBKDF2-SHA256 WebCrypto in Browser) and zero-overwrite secure draft deletion on Desktop.

---

## Important Legal Disclaimer

> ClearForm assists with reading and completing documents only. It does **not** provide legal, medical, or professional advice. Optional AI explanations and translations may contain mistakes. Users remain solely responsible for verifying every entry. ClearForm **never** generates or inserts handwritten signatures, witness declarations, or certifications — documents such as Powers of Attorney must be printed and physically signed in ink according to official rules. Exporting a completed PDF does not guarantee acceptance by any government authority or organisation.

---

## Prerequisites & Installation

### Requirements
- **Node.js 22+** and **pnpm 10+**
- **Rust toolchain (`rustc` / `cargo`)** for the standalone Desktop app:
  - **Windows**: Visual Studio Build Tools (MSVC) & WebView2 (pre-installed on Windows 10/11)
  - **macOS**: Xcode Command Line Tools (`xcode-select --install`)

### 1. Install Dependencies
```bash
pnpm install
pnpm run generate:icons
```

### 2. Run in Development
- **Desktop Edition (Windows or macOS via Rust + Tauri v2):**
  ```bash
  pnpm run tauri:dev
  ```
- **Browser Edition (Local Dev Server):**
  ```bash
  pnpm run dev
  ```

### 3. Build Standalone Desktop Installers (Windows & macOS)
```bash
pnpm run tauri:build
```
Outputs native bundles in `src-tauri/target/release/bundle/`:
- **Windows**: `.msi` and NSIS `.exe` installer
- **macOS**: `.dmg` and `.app` bundle (supports `--target universal-apple-darwin` on macOS)

### 4. Deploy Browser Edition to Cloudflare Pages
Build the static site:
```bash
pnpm run build
```
Publish the `dist/` folder directly to **Cloudflare Pages** (includes `public/_headers` with strict CSP and privacy headers).

> **Browser Edition Local AI Note:** Browsers enforce CORS when contacting `http://localhost`.
> - For **Ollama**, start with: `OLLAMA_ORIGINS=* ollama serve`
> - For **LM Studio**, enable **CORS** in the Local Server settings.
> - The **Desktop Edition** routes local AI calls through the Rust backend and requires no CORS setup.

### 5. Run Automated Tests
```bash
# Generate synthetic fictional test PDFs
pnpm run generate:fixtures

# Frontend, PDF geometry, export, detection, AI, speech & validation tests
pnpm test

# Rust backend crypto, atomic storage, loopback privacy & Whisper cleanup tests
cargo test --manifest-path src-tauri/Cargo.toml
```

---

## License

Released under the [MIT License](LICENSE). All runtime dependencies use permissive open-source licenses (MIT, Apache-2.0, ISC, BSD).
