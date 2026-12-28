# Security Hardening

This document tracks the client-side security posture of Chord Sheet Maker Pro
(a static, no-backend app deployed to GitHub Pages) and the steps applied.

## 1. Content-Security-Policy (DONE)

A CSP is shipped as a `<meta http-equiv="Content-Security-Policy">` tag at the
top of `index.html` (it must appear before any resource loads).

Because the app is static (no server to mint per-request nonces) and ships
inline `<script>`/`<style>` blocks, inline event handlers, and CDN libraries
that use `eval`, the policy keeps `'unsafe-inline'`/`'unsafe-eval'`. It still
provides real defense-in-depth by:

- **Origin-allowlisting scripts** — an injected `<script src="https://evil…">`
  is blocked; only `cdn.jsdelivr.net` is allowed.
- **`object-src 'none'`** — blocks `<object>`/`<embed>` plugin vectors.
- **`base-uri 'self'`** — blocks `<base>`-tag hijacking of relative URLs.

Allowed origins are the only four the app contacts at runtime:

| Origin | Used for |
|---|---|
| `cdn.jsdelivr.net` | the libraries in `cdnLibs.js`, AlphaTab + its SMuFL font |
| `fonts.googleapis.com` | Google Fonts stylesheet |
| `fonts.gstatic.com` | Google Fonts font files |
| `fonts.cdnfonts.com` | FreeSerif stylesheet + font files |

### ⚠️ Device verification required

This change cannot be exercised in CI (which only lints/builds/tests `src/` +
`tests/`). After deploy, verify on **iOS Safari** (the primary target) that the
following still work — each touches a CSP-governed resource:

1. App loads, fonts render (style/font-src).
2. **Import a UG Pro PDF** (pdf.js worker, a `blob:` URL → `worker-src`).
3. **Import a Guitar Pro file** (AlphaTab + SMuFL font from jsdelivr).
4. **Import an ABC / .mxl file** (abcjs / jszip from jsdelivr).
5. **Export PDF / PNG** (html2canvas + jsPDF; canvas `data:`/`blob:` URLs).

If any feature breaks, the browser console will name the blocked URL and the
violated directive — add that origin to the matching directive in `index.html`.

## 2. Subresource Integrity (SRI) (DONE 2026-12-28)

`cdnLibs.js` and `importGuitarPro.js` pin one exact npm version per library with its
SHA-384, and the browser refuses a file that doesn't match. pdf.js's worker is fetched
with its hash and handed over as a blob, because browsers don't check worker URLs.
After changing a version, on a machine with a network:

```bash
node scripts/check-cdn-hashes.mjs
```

It compares every pin with the published npm package and prints the right hash.

## 3. PDFs can't run code (DONE 2026-12-28)

pdf.js before 4.2.67 runs JavaScript hidden in a PDF's font unless `isEvalSupported` is
`false` (CVE-2024-4367). All four family apps share one origin, so such code could read
every app's data. Every `getDocument` call sets it; `tests/cdnLibs.test.mjs` fails otherwise.

## 4. Other client-side notes

- **`localStorage` writes** (settings, library, setlist) swallow quota errors
  silently. Consider surfacing a "couldn't save — storage full" status on a
  caught `QuotaExceededError` so users aren't misled into thinking large
  imported charts were persisted.
