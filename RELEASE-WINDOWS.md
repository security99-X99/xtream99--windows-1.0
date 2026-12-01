# Windows release (X99)

1. Build: on a Windows PC (or GitHub Actions windows-latest) run `npm install` then `npm run dist` -> `dist/X99 Setup x.y.z.exe` (NSIS installer).
2. Set the server address in `config.js`: `window.X99_API = "https://your-domain";` before building.
3. **Code signing** (removes the SmartScreen warning): buy a code-signing certificate (OV is cheaper; EV gives instant reputation; check current prices) or use Microsoft Trusted Signing if available in your country. Then set `CSC_LINK` (path/base64 of .pfx) and `CSC_KEY_PASSWORD` env vars and run `npm run dist`: electron-builder signs automatically. Unsigned builds work but show "Windows protected your PC".
4. **Updates**: the app has its own signed updater (`updater.js`, `release-public.pem`, `release.json`): sign each release with your private key (kept offline), publish `release.json` + installer on your site. Never lose that private key.
5. **Microsoft Store (optional)**: electron-builder `appx` target; needs a Store developer account.
6. Not tested here: the .exe was never built or run on Windows.

## Player libraries (offline)
Before `npm run dist`, run `bash ../xtream99/tools/get-vendor.sh .` (internet needed) so `vendor/hls.min.js` and `vendor/mpegts.js` are bundled. Raw MPEG-TS streams then play through mpegts.js; HLS through hls.js. If you skip it, the app falls back to the CDN (online only).
