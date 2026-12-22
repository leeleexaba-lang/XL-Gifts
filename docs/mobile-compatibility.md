# Mobile & older-device compatibility (Huawei P9 Lite / Android 7)

The storefront and admin are built to remain usable on older Android WebViews
such as the Huawei P9 Lite (VNS-L31, Android 7 / EMUI 5.0.1), while keeping
modern browsers on the standard bundle.

## What the build does

- **Legacy JavaScript bundle** — `@vitejs/plugin-legacy` produces a modern
  bundle plus a SystemJS legacy bundle targeting `Android >= 5`, `Chrome >= 49`,
  `ChromeAndroid >= 49`, `Safari >= 10`, `iOS >= 10`, `Firefox >= 52` and
  `Edge >= 15`. Legacy chunks are transpiled and polyfilled (including
  `globalThis`). Terser is used so the legacy output is valid on those engines.
- **Early polyfills** — `src/polyfills.ts` is imported before React/app code in
  `src/main.tsx` and adds guards for `globalThis`, `structuredClone`,
  `TextEncoder`/`TextDecoder`, `Array.prototype.flat`/`flatMap`,
  `Object.fromEntries`, `String.prototype.padStart`, `Element.closest`,
  `NodeList.forEach` and `Promise.finally` where missing. This also prevents the
  legacy runtime from needing `Function(...)`, which the production CSP blocks.
- **CSS fallbacks** — the production build runs `build/cssCompat.ts`, which:
  - flattens `@layer` blocks (Tailwind v4 emits cascade layers);
  - removes `@property` rules;
  - rewrites `:where()` / `:is()` selectors into plain selectors;
  - converts media range syntax (`(width >= 40rem)`) to `min-width`;
  - adds older-browser fallbacks for `oklch()`, `color-mix()`, 4/8-digit hex
    colours, logical properties (`padding-inline`, `margin-block`, `inset`,
    `text-align: start/end`), `position: sticky`, `appearance`,
    `user-select`, `backdrop-filter`, and the individual `translate`/`rotate`/
    `scale` properties (`transform` fallback under `@supports not (...)`).
- **Runtime layout helpers** — `src/utils/browserCompat.ts` detects missing
  flexbox `gap` and `aspect-ratio` support and applies margin/height fallbacks
  to utility-class elements, updating on resize, orientation change and DOM
  mutations. It also provides a clipboard fallback for non-secure contexts and
  old WebViews.
- **Crypto fallback** — `src/utils/crypto.ts` uses Web Crypto for SHA-256 and
  CSPRNG when present, with a pure-JavaScript SHA-256 implementation when
  `crypto.subtle` is missing or rejects. Order lookup hashes stay correct on old
  WebViews.
- **No physical P9 test performed** — these changes are verified by
  TypeScript/lint, full tests, production build inspection and automated CSS
  transform tests. A real Huawei P9 Lite device/WebView has not been physically
  tested in this environment. Complete the owner checklist below on the actual
  phone before relying on it for live orders.

## Latest static/build audit (2026-12-22)

This was a simulated audit, not physical device testing:

- Production build emits `index-legacy-*.js` (~1.47 MB, ~384 kB gzip) plus
  `polyfills-legacy-*.js`; `dist/index.html` contains `nomodule` and
  `System.import` legacy loaders alongside the modern module.
- Post-build CSS scan found no remaining `@layer`, `@property`, `oklch(`,
  `:where(` or `:is(` tokens. Modern-only `aspect-ratio`, flex `gap` and
  individual `translate`/`rotate`/`scale` still appear with `@supports`
  fallbacks or are handled by `src/utils/browserCompat.ts` at runtime.
- Product, cart, checkout and logo images use `SafeImage`/`StoreLogo`, which
  default to `loading="lazy"` and `decoding="async"` (the header logo opts into
  eager loading). The only raw `<img>` is the admin proof-preview modal, which
  displays an already-fetched blob.
- Motion is CSS-only (`transition-*`, hover transforms) with a
  `prefers-reduced-motion` override. The `motion` package is not imported by the
  app and is not in the runtime bundle.
- Responsive breakpoints are standard `sm`/`md`/`lg`/`xl`; admin navigation and
  storefront controls use `min-h-[44px]` touch targets.

Still required: the owner checklist below on the actual Huawei P9 Lite before
relying on it for live orders. Physical-device results must be recorded
separately from these build checks.

## Practical owner test procedure on the Huawei P9 Lite

Do this on the phone you will actually use, over both Wi-Fi and mobile data.

1. **Open the live store** in Chrome (or the built-in browser) and wait for the
   first Render free-tier wake-up (30–60 s). Confirm the home page loads and is
   readable without horizontal scrolling.
2. **Browse & search**: open a department, open a product, change colour/size,
   scroll through photos. Confirm the stacked layout appears even if older CSS
   Grid is unsupported (content may be single-column, but must not overlap or
   hide buttons).
3. **Cart & checkout**: add a standard item to the cart, open the basket, change
   quantity and remove it. Confirm the cart drawer and checkout buttons are
   reachable and at least 44px tall. Do not submit a real order while testing;
   when checkout is live, verify the policy checkboxes, order review and
   correction controls are visible and usable.
4. **Mobile admin**: open `/#/admin`, sign in with the allowlisted Google
   account. Check that the navigation menu opens, tabs scroll, forms can be
   completed and saved, and image uploads from the phone (camera/gallery) work.
   Update a harmless field (for example support hours) and save; then restore
   the real value if needed.
5. **Copy & PDF/proof flows**: use the copy button on order tracking or admin
   messages; confirm text is copied. Open a legal page and the PAIA manual link
   `/#/policy/paia` and the download link `/api/legal/paia-manual?download=1`.
6. **Newsletter & unsubscribe**: enter an email, tick the separate consent box
   (it must start unticked), subscribe, then open the unsubscribe page and test
   the flow. Re-subscribing the same address must show the blocked message.
7. **Phone layout checks**: rotate portrait/landscape; confirm no clipped inputs,
   product cards, admin tables or modal buttons. Open Admin → Backup & Restore
   and confirm the export passphrase field and file picker are reachable (do not
   restore production data from the phone without a fresh backup).
8. **If something fails**: capture a screenshot, note the Android WebView
   version (Chrome app → Settings → About Chrome or `chrome://version`), and
   check whether updating **Android System WebView** in the Play Store fixes it.
   If the phone cannot be updated, use a current phone/PC for admin tasks while
   the storefront remains usable in the fallback layout.

## Known limitations to expect

- If the P9's WebView is so old that CSS Grid is unsupported, Tailwind grid
  classes are ignored and layouts fall back to a stacked/block flow. The store
  remains usable, but admin tables and side-by-side forms may be taller.
- Flex `gap` and `aspect-ratio` are applied by JavaScript helpers after render;
  a brief layout adjustment on first paint is possible.
- `position: sticky` is approximated as `position: relative` on older engines.
- Android 7 WebView may block third-party cookies or show Google sign-in
  differently; if admin Google popup sign-in fails, update Android System
  WebView or use a modern phone/PC for admin while keeping the storefront
  readable on the P9.
- Camera/file upload on Android 7 may require granting storage/camera
  permissions to the browser. Use JPG/PNG/PDF proof files under 5MB.
- Render free tier sleeps when idle; the first load on the phone can take up to
  a minute.

## Commands to re-check before each deploy

```bash
npm run lint          # TypeScript check
npm test              # unit/API tests, including CSS and crypto fallback tests
npm run build         # production build with modern + legacy chunks
# Optional inspection after build:
grep -R "@layer\|@property\|oklch(\|:where(\|:is(" dist/assets/*.css
ls dist/assets | grep legacy
```
