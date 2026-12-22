import test from 'node:test';
import assert from 'node:assert/strict';
import { transformCss } from './cssCompat.ts';

test('CSS compatibility transform removes modern syntax and emits legacy fallbacks', () => {
  const input = `
    @layer utilities {
      .a {
        color: oklch(0.5 0.1 200);
        color: #0000;
        background: color-mix(in oklab, #fff 50%, transparent);
        padding-inline: 1rem;
        margin-block: 2rem;
        text-align: start;
        position: sticky;
        appearance: none;
        user-select: none;
        backdrop-filter: blur(4px);
        inset: 0;
        translate: 10px 5px;
        rotate: 2deg;
        scale: 1.1;
      }
    }
    @property --tw-x {
      syntax: '*';
      inherits: false;
      initial-value: 0;
    }
    .x:where(.y) .z:is(.p, .q) { color: red; }
    @media (width >= 40rem) { .m { display: flex; } }
    @supports (display: grid) { .g { display: grid; } }
  `;

  const output = transformCss(input);
  const compact = output.replace(/\s+/g, ' ').trim();

  // Modern-only constructs must not reach a Huawei P9 Lite WebView.
  for (const modern of ['@layer', '@property', 'oklch(', ':where(', ':is(', '#0000', 'width >=']) {
    assert.equal(output.includes(modern), false, `unexpected modern syntax: ${modern}`);
  }

  // Equivalent older CSS fallbacks must be present.
  assert.match(compact, /#00747a/);
  assert.match(compact, /rgba\(0, 0, 0, 0\)/);
  assert.match(compact, /rgba\(255, 255, 255, 0\.5\)/);
  assert.match(compact, /padding-left: 1rem; padding-right: 1rem/);
  assert.match(compact, /margin-top: 2rem; margin-bottom: 2rem/);
  assert.match(compact, /text-align: left; text-align: start/);
  assert.match(compact, /position: relative; position: sticky/);
  assert.match(compact, /-webkit-appearance: none; appearance: none/);
  assert.match(compact, /-webkit-user-select: none; user-select: none/);
  assert.match(compact, /-webkit-backdrop-filter: blur\(4px\); backdrop-filter: blur\(4px\)/);
  assert.match(compact, /top: 0; right: 0; bottom: 0; left: 0; inset: 0/);
  assert.match(compact, /@media \(min-width: 40rem\)/);
  assert.match(compact, /\.x\.y \.z\.p, \.x\.y \.z\.q/);
  assert.match(compact, /@supports not \(translate: 1px\) and not \(rotate: 1deg\) and not \(scale: 1\)/);
  assert.match(compact, /transform: translate\(10px, 5px\) rotate\(2deg\) scale\(1\.1\)/);
});
