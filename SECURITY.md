# Security Policy — ClearForm

ClearForm is designed to handle sensitive personal, housing, medical, and legal documents locally on the user's device. We take security and privacy vulnerabilities seriously.

## Supported Versions

Security fixes are applied to the latest commit on the `main` branch and the current live deployment at `https://clear-form.uk`.

## Reporting a Vulnerability (Please Report Privately)

Please **do not** open a public GitHub issue for suspected security or privacy vulnerabilities.

Instead, report privately using **GitHub Private Vulnerability Reporting**:

1. Go to **https://github.com/kingtuts1066/clearform/security/advisories/new**
2. Describe the issue, steps to reproduce, and potential impact.
3. Please **never include real personal documents, medical records, or sensitive personal information** in your report — use synthetic sample files only.

You may also send a private heads-up via https://clear-form.uk/feedback (selecting *"Report a problem"* — without sensitive details).

## What to Expect

- **Acknowledgement:** Within 5 business days (solo-maintained open-source project).
- **Assessment & Fix:** Confirmed vulnerabilities are prioritized and patched as quickly as possible.
- **Credit:** With your permission, we are happy to credit reporters in the release notes after a fix is published.

## Security & Privacy Architecture Highlights

- **Local-first document processing:** PDF rendering, photo scanning, OCR, field detection, encryption, and PDF export run locally on the user's device.
- **PDF script hardening:** `pdfjs-dist` runs with `isEvalSupported: false` and embedded PDF JavaScript disabled.
- **Strict Content Security Policy (CSP):** Configured in `public/_headers` (web) and `src-tauri/tauri.conf.json` (desktop).
- **Loopback-only local AI enforcement:** Non-loopback AI endpoints are blocked by default in both the Rust desktop backend (`src-tauri/src/ai_proxy.rs`) and browser adapter (`src/platform/adapter.ts`) unless explicitly opted in.
- **Prompt-injection isolation:** Untrusted PDF and guidance text is sanitized and wrapped in explicit `<untrusted_document_data>` delimiters.
- **Project encryption & secure cleanup:** AES-256-GCM encryption (Argon2id on Desktop, PBKDF2-SHA256 WebCrypto in Browser) and zero-overwrite temp/draft deletion on Desktop.
