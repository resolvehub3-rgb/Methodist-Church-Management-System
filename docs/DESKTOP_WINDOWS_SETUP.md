# Nazareth Church System — Windows Desktop Setup

This guide covers building, publishing, and verifying `Nazareth-Church-System-Setup.exe` without changing the existing Vercel web application or Supabase database.

## Architecture Overview

- **Web App:** Remains deployed on Vercel (`https://nazos-one.vercel.app/`).
- **Desktop App:** Electron wrapper (`electron/main.cjs`, `electron/preload.cjs`, `electron/biometricBridge.cjs`) with `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`, and single-instance locking.
- **Shared Database & Auth:** Connects directly to the existing Supabase & Vercel API backend — zero duplicate databases or tables.
- **Offline Handling:** Branded offline recovery screen (`electron/offline.html`) when internet access is unavailable, plus a deduplicated local biometric event queue inside `%APPDATA%\Nazareth Church System\biometric-offline-queue.json`.
- **Biometric Layer:** Vendor-neutral adapter registry (`electron/biometricBridge.cjs`) aligned with `src/utils/biometric.ts` and `docs/BIOMETRIC_HARDWARE_BRIDGE.md`. No simulated verification or raw fingerprint storage.

## Option 1: Build the Windows Installer via GitHub Actions (Recommended, No Local Tools Needed)

1. Push this repository to GitHub.
2. In GitHub, open **Actions → Build Windows Desktop Installer → Run workflow** (or push a tag such as `v1.0.0` to auto-publish a GitHub Release).
3. Wait for the `windows-latest` job to complete.
4. Download `Nazareth-Church-System-Setup.exe` from the workflow artifacts (or GitHub Releases if tagged), and note the exact **Size (MB)** and **SHA-256** printed in the job summary.

## Option 2: Build Locally on a Windows 10/11 Machine

```powershell
npm install
npm run build
npm install --no-save electron electron-builder
npx electron-builder --win nsis --x64 --config electron-builder.yml --publish never
```

The installer is output to `release\Nazareth-Church-System-Setup.exe`.

To test the desktop window locally on Windows before packaging:

```powershell
npx electron electron/main.cjs
```

(Set `NAZARETH_LOAD_LOCAL=1` to load the local `dist/index.html` instead of `https://nazos-one.vercel.app/`.)

## Activating the Public `/download` Page

Once `Nazareth-Church-System-Setup.exe` is uploaded to a public HTTPS release URL (e.g., GitHub Releases):

Set these environment variables in **Vercel → Project Settings → Environment Variables** and redeploy:

- `VITE_WINDOWS_INSTALLER_URL` = direct HTTPS URL to `Nazareth-Church-System-Setup.exe`
- `VITE_WINDOWS_INSTALLER_SIZE` = verified file size (e.g., `84.2 MB`)
- `VITE_APP_VERSION` = release version (e.g., `1.0.0`)

Until `VITE_WINDOWS_INSTALLER_URL` is set to a real HTTPS URL, `/download` honestly displays **"Installer Pending Release"** instead of a fake link.

## Connecting Real Biometric Hardware Later

When the physical terminal manufacturer and model are confirmed:

1. Implement an adapter matching `BiometricTerminalAdapter` (`checkConnection`, `initiateEnrollment`, `revokeEnrollment`) using only the vendor's official Windows SDK or documented bridge protocol.
2. Register it in `electron/biometricBridge.cjs` via `biometricBridge.registerAdapter(id, adapter)`.
3. Keep all raw fingerprint capture/matching on the device itself and submit only verified `deviceEventId`, `deviceUserId`, and `eventTimestamp` payloads to `/api/biometric/checkin` or `/api/biometric/sync-offline`.
