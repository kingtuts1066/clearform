# Known Issues & Future Enhancements

## Current Limitations

1. **Non-Latin Script PDF Export (CJK / Arabic / Devanagari / Urdu)**
   - Standard PDF Type-1 fonts (`Helvetica`, `Times`, `Courier`) only cover WinAnsi (Western European Latin). `src/pdf/exporter.ts` currently transliterates/sanitizes characters outside WinAnsi so exports never crash.
   - **Planned improvement**: Bundle an open-source subsettable Unicode TrueType font (such as Noto Sans / Noto Sans Arabic via `@pdf-lib/fontkit`, already installed in `package.json`) so Arabic, Urdu, Hindi, Chinese, and Cyrillic overlays embed natively with RTL shaping.

2. **Rasterized Scanned Form Box Detection**
   - `src/detection/geometry.ts` detects vector boxes, comb grids, checkboxes, and horizontal lines directly from PDF vector content streams. Purely rasterized scanned forms (bitmaps with zero vector drawing commands) rely on local Tesseract OCR for text extraction plus manual overlay placement until image-based line/contour detection is added.
   - **Planned improvement**: Add a pure-JS Sobel/connected-component raster box & line detector operating on the offscreen rendered canvas for 100% scanned paper forms.

3. **Zero-Config Bundled Whisper Weights**
   - Local Whisper transcription currently connects to a user-run local `whisper.cpp` HTTP server (`http://localhost:8178/inference`) or a locally installed `whisper-cli` binary + GGML model file configured in Settings (or falls back to OS/Browser Speech Recognition).
   - **Planned improvement**: Add an in-app one-click downloader/verifier (with SHA-256 checksums) for `ggml-tiny` / `ggml-base` Whisper models and optional `whisper.cpp` sidecar packaging.

4. **Cross-Format Encrypted Project Interoperability**
   - Desktop Edition encrypts `.clearform.enc` files using Rust Argon2id + AES-256-GCM (`clearform-aes256gcm-argon2id-v1`), while Browser Edition uses WebCrypto PBKDF2-SHA256 + AES-256-GCM (`clearform-aes256gcm-pbkdf2-v1`). Browser Edition cannot currently decrypt Desktop Argon2id files (and displays a clear message directing the user to open them in Desktop Edition).
   - **Planned improvement**: Support decrypting PBKDF2 envelopes in Rust (already supported via JS fallback) and optionally add a WASM Argon2id decoder in Browser Edition for bidirectional decryption.

5. **Overlay Editing While View-Rotated**
   - Display-only view rotation (`RotateCw` toolbar button) allows inspecting upside-down/sideways pages without modifying the PDF; overlay drag editing is temporarily locked until the view rotation is returned to 0° to prevent accidental coordinate confusion. Native PDF `/Rotate` pages (0°/90°/180°/270°) are fully supported for editing and export.

6. **macOS Installer Signing & Notarization**
   - `.github/workflows/build.yml` builds universal macOS `.dmg`/`.app` bundles, but distributing outside local builds requires Apple Developer ID signing and notarization secrets in CI.
