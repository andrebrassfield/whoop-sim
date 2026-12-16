# Whoop Sim: Windows quickstart pass

## 1. Objective
The owner's friend plays on Windows, not macOS. Ship a zero-install Windows launcher and README instructions so he can run the sim straight from the public repo, and cover the DJI FPV Remote Controller 2 on Windows.

## 2. Paths
- Repo: the checkout this brief lives in, branch agent/agy/windows-quickstart
- Commit all work on that branch. No remotes, no push, do not touch main.

## 3. Scope
- serve.ps1: PowerShell static server using System.Net.HttpListener bound to 127.0.0.1, first free port from 4173, correct MIME types (html, css, js as text/javascript, mjs, json, png, jpg, svg, ico, woff2), serves the repo root, opens the default browser at the URL, clean Ctrl-C stop. Windows PowerShell 5.1 compatible, no modules, no admin rights (loopback only), no network beyond localhost.
- serve.bat: double-clickable wrapper: powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0serve.ps1".
- README.md: add a "Playing on Windows" section: download the repo ZIP from GitHub (Code button, Download ZIP, unzip) or git clone, then double-click serve.bat. Include the Python fallback for anyone who has it: python -m http.server 4173 then open http://127.0.0.1:4173/. Add Windows controller notes: DualSense pairs over Bluetooth or USB on Windows Chrome or Edge; DJI FPV RC2: use a real USB-C data cable, power the controller on after plugging in, close DJI Assistant 2 first if installed, then run the Bind Sticks wizard in settings, and use the Connect DJI WebHID fallback in Chrome or Edge if the pad does not appear in the gamepad list. Reframe the intro from macOS-only to macOS and Windows without breaking the existing Mac quickstart or the DJI section.

## 4. Constraints (hard)
- Zero build step, offline, no runtime network calls, repo under 30 MB, no em dashes, do not break play.sh, do not touch the Mac flow.
- Everything stays in this repo. No credentials. No remote operations.

## 5. Verification (do what you can on macOS and be honest about the rest)
- Parse-check serve.ps1 if pwsh exists on this Mac; if it does not, state plainly it was not executed here and list exactly what the friend must check on Windows.
- node --check on every JS file must still pass unchanged; serve the repo and confirm HTTP 200 on index.html and every src and vendor route.
- Return format: files with byte sizes, what was verified, what was not, and one line on how the friend launches on Windows.

## 6. Zero-history
This brief plus the existing repo are the entire context. v3 is committed and working on main; do not break it.
