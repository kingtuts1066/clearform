# Maintaining, Backing Up & Securing ClearForm (Zero-Cost Guide)

This runbook documents zero-cost operational practices for keeping **ClearForm** (`clear-form.uk`, Windows & macOS desktop builds, and GitHub repository) reliable, backed up, and secure.

---

## 1. Automated Security & Dependency Maintenance (£0)

- **GitHub Dependabot (`.github/dependabot.yml`):** Automatically opens weekly PRs for outdated or vulnerable dependencies across:
  - Frontend / npm (`package.json` & `pnpm-lock.yaml`)
  - Rust Desktop Backend (`src-tauri/Cargo.toml`)
  - GitHub Actions workflows (`.github/workflows/`)
- **CI Vulnerability Gate (`.github/workflows/build.yml`):** Runs `pnpm audit --prod --audit-level=high` on every push and pull request.
- **Local Manual Checks:**
  ```bash
  pnpm audit --prod
  cargo test --manifest-path src-tauri/Cargo.toml
  ```
- **Private Vulnerability Reporting:** Published in [`SECURITY.md`](../SECURITY.md) and [`public/.well-known/security.txt`](../public/.well-known/security.txt). Enable **Private Vulnerability Reporting** in GitHub repo **Settings → Code security** if not already toggled on.

---

## 2. Backups (£0)

### Source Code
- Primary remote: `https://github.com/kingtuts1066/clearform`
- Keep at least one local clone (`git pull`) as an offline mirror, and tag milestone releases (`git tag v0.1.0 && git push --tags`).

### Cloudflare D1 Feedback Database (`clearform-feedback`)
- **Automatic 30-Day Point-in-Time Recovery:** Cloudflare D1 includes free **Time Travel** (restore to any minute within the last 30 days).
- **Periodic Local SQLite Backup:** Export an encrypted or local backup snapshot anytime with:
  ```bash
  npx wrangler d1 export clearform-feedback --remote --output=clearform-feedback-backup.sql
  ```
  *(Never commit feedback exports to Git — keep them strictly in a private encrypted local backup folder and delete old feedback records when no longer needed under UK GDPR.)*

---

## 3. Desktop Code Signing (Zero-Cost First, Paid Optional Later)

Unsigned Windows and macOS executables show OS security warnings (*Windows SmartScreen* / *macOS Gatekeeper*). When you are ready to publish pre-built desktop downloads:

### Windows — Free Open-Source Code Signing via SignPath Foundation (£0)
- **SignPath Foundation** (https://signpath.org) provides **free code signing certificates and GitHub Actions integration** for qualifying open-source projects (MIT-licensed, public repo, reproducible CI builds).
- Once approved, you add a signing step to `.github/workflows/build.yml` after `tauri-action` builds the `.msi` / NSIS installer.

### macOS — Deferred Until Needed
- Apple Developer ID signing and notarization requires an Apple Developer Program membership (\$99/year).
- Until needed, macOS users can either use the **Browser Edition at `https://clear-form.uk`** (zero warnings, works immediately in Safari/Chrome with Built-In Browser AI!) or build locally from source with `pnpm run tauri:build`.
- When ready later, `tauri-apps/tauri-action` in `.github/workflows/build.yml` natively supports `APPLE_CERTIFICATE`, `APPLE_CERTIFICATE_PASSWORD`, `APPLE_ID`, `APPLE_PASSWORD`, and `APPLE_TEAM_ID` GitHub Actions secrets.

---

## 4. Verifying Privacy Claims After Changes

Whenever adding a new feature or third-party package:
1. Check `public/_headers` (`Content-Security-Policy` `connect-src`) and `src-tauri/tauri.conf.json` (`csp`). Every allowed domain must be documented honestly in `public/privacy.html`.
2. Open DevTools **Network** tab on `https://clear-form.uk`, load a synthetic practice PDF, run Detect Fields, fill fields, and export — confirm **zero outbound requests** occur during document editing and export.
3. Confirm `pnpm test` and `cargo test --manifest-path src-tauri/Cargo.toml` pass before pushing.
