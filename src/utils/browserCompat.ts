/**
 * Small browser-compatibility helpers for older Android WebViews / browsers
 * (for example the Huawei P9 Lite on Android 7 / EMUI 5).
 *
 * The build also ships a legacy JS bundle and CSS fallbacks. These runtime
 * helpers cover two layout features that cannot be emulated reliably with
 * pure CSS on very old Chromium WebViews: flexbox `gap` and `aspect-ratio`.
 */

export async function copyText(value: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(value);
      return true;
    }
  } catch {
    // Fall through to the legacy execCommand path.
  }
  try {
    const textarea = document.createElement('textarea');
    textarea.value = value;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.top = '-1000px';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    textarea.setSelectionRange(0, value.length);
    const ok = document.execCommand('copy');
    textarea.remove();
    return ok;
  } catch {
    return false;
  }
}

export function cloneData<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

const ASPECT_CLASS_PATTERN = /^aspect-\[(\d+(?:\.\d+)?)\/(\d+(?:\.\d+)?)\]$/;

function viewportMatches(prefix: string): boolean {
  if (!window.matchMedia) return true;
  switch (prefix) {
    case 'sm':
      return window.matchMedia('(min-width: 40rem)').matches;
    case 'md':
      return window.matchMedia('(min-width: 48rem)').matches;
    case 'lg':
      return window.matchMedia('(min-width: 64rem)').matches;
    case 'xl':
      return window.matchMedia('(min-width: 80rem)').matches;
    case '2xl':
      return window.matchMedia('(min-width: 96rem)').matches;
    case 'print':
      return window.matchMedia('print').matches;
    default:
      return false;
  }
}

function isUtilityActive(classToken: string): boolean {
  const parts = classToken.split(':');
  parts.pop();
  for (let i = 0; i < parts.length; i += 1) {
    if (!viewportMatches(parts[i])) return false;
  }
  return true;
}

function rootFontSize(): number {
  const size = parseFloat(window.getComputedStyle(document.documentElement).fontSize);
  return Number.isFinite(size) && size > 0 ? size : 16;
}

function spacingUnitPx(): number {
  const value = window
    .getComputedStyle(document.documentElement)
    .getPropertyValue('--spacing')
    .trim();
  if (value.endsWith('rem')) {
    const number = parseFloat(value);
    if (Number.isFinite(number)) return number * rootFontSize();
  }
  if (value.endsWith('px')) {
    const number = parseFloat(value);
    if (Number.isFinite(number)) return number;
  }
  return rootFontSize() * 0.25;
}

function cssLengthToPx(raw: string): number | null {
  const value = raw.trim();
  if (!value) return null;
  if (value === 'px') return 1;
  if (value.startsWith('[') && value.endsWith(']')) {
    const inner = value.slice(1, -1).replace(/_/g, ' ');
    const match = /^(-?\d*\.?\d+)(px|rem|em)?$/.exec(inner);
    if (!match) return null;
    const number = parseFloat(match[1]);
    if (!Number.isFinite(number)) return null;
    if (match[2] === 'rem') return number * rootFontSize();
    if (match[2] === 'em') return number * rootFontSize();
    return number;
  }
  const number = Number(value);
  if (!Number.isFinite(number)) return null;
  return number * spacingUnitPx();
}

function flexGapSupported(): boolean {
  try {
    const probe = document.createElement('div');
    probe.style.display = 'flex';
    probe.style.position = 'absolute';
    probe.style.visibility = 'hidden';
    probe.style.width = '40px';
    probe.style.columnGap = '10px';
    const first = document.createElement('span');
    const second = document.createElement('span');
    first.style.width = '5px';
    second.style.width = '5px';
    probe.appendChild(first);
    probe.appendChild(second);
    document.body.appendChild(probe);
    const supported =
      Math.abs(second.getBoundingClientRect().left - first.getBoundingClientRect().left - 15) < 1;
    probe.remove();
    return supported;
  } catch {
    return true;
  }
}

function aspectRatioSupported(): boolean {
  try {
    if (window.CSS && typeof window.CSS.supports === 'function') {
      return window.CSS.supports('aspect-ratio', '4 / 3');
    }
    const probe = document.createElement('div');
    probe.style.position = 'absolute';
    probe.style.visibility = 'hidden';
    probe.style.width = '40px';
    probe.style.setProperty('aspect-ratio', '4 / 3');
    document.body.appendChild(probe);
    const supported = probe.offsetHeight > 0;
    probe.remove();
    return supported;
  } catch {
    return true;
  }
}

function elementClasses(element: Element): string[] {
  if (element.classList) return Array.from(element.classList);
  return String(element.getAttribute('class') ?? '')
    .split(/\s+/)
    .filter(Boolean);
}

function hasMarginUtility(element: Element): boolean {
  return elementClasses(element).some((token) => {
    const utility = token.split(':').pop() ?? '';
    return /^-?m[trblxy]?-/.test(utility) || utility === 'mx-auto' || utility === 'ml-auto';
  });
}

function restoreChildMargins(element: Element): void {
  const children = element.children;
  for (let i = 0; i < children.length; i += 1) {
    const child = children[i] as HTMLElement;
    const stored = child.getAttribute('data-gap-original-margins');
    if (!stored) continue;
    try {
      const original = JSON.parse(stored) as Record<string, string>;
      child.style.marginLeft = original.marginLeft ?? '';
      child.style.marginTop = original.marginTop ?? '';
      child.style.marginRight = original.marginRight ?? '';
      child.style.marginBottom = original.marginBottom ?? '';
    } catch {
      // Ignore malformed state and clear our own markers below.
    }
    child.removeAttribute('data-gap-original-margins');
    child.removeAttribute('data-gap-child');
  }
}

function clearGapFallback(element: HTMLElement): void {
  restoreChildMargins(element);
  element.removeAttribute('data-gap-fallback');
}

function applyFlexGapFallbacks(): void {
  const existing = document.querySelectorAll('[data-gap-fallback]');
  for (let i = 0; i < existing.length; i += 1) {
    const element = existing[i] as HTMLElement;
    const stillHasGap = elementClasses(element).some((token) => {
      const utility = token.split(':').pop() ?? '';
      return /^gap(?:-[xy])?-/.test(utility);
    });
    if (!stillHasGap) clearGapFallback(element);
  }

  const candidates = document.querySelectorAll('[class*="gap"]');
  for (let i = 0; i < candidates.length; i += 1) {
    const element = candidates[i] as HTMLElement;
    const computed = window.getComputedStyle(element);
    if (computed.display !== 'flex' && computed.display !== 'inline-flex') continue;

    let gapX: number | null = null;
    let gapY: number | null = null;
    const tokens = elementClasses(element);
    for (let t = 0; t < tokens.length; t += 1) {
      const token = tokens[t];
      if (!isUtilityActive(token)) continue;
      const utility = token.split(':').pop() ?? '';
      const match = /^gap(-[xy])?-(.+)$/.exec(utility);
      if (!match) continue;
      const value = cssLengthToPx(match[2]);
      if (value === null) continue;
      if (match[1] === '-x') gapX = value;
      else if (match[1] === '-y') gapY = value;
      else {
        gapX = value;
        gapY = value;
      }
    }
    if (gapX === null && gapY === null) {
      if (element.hasAttribute('data-gap-fallback')) clearGapFallback(element);
      continue;
    }

    const direction = computed.flexDirection || 'row';
    const isRow = direction.indexOf('row') === 0;
    const wraps = computed.flexWrap === 'wrap' || computed.flexWrap === 'wrap-reverse';
    const key = `${isRow ? 'row' : 'column'}:${gapX ?? 0}:${gapY ?? 0}:${wraps ? 'wrap' : 'nowrap'}`;
    if (element.getAttribute('data-gap-fallback') === key) continue;

    restoreChildMargins(element);
    const children = element.children;
    for (let c = 0; c < children.length; c += 1) {
      const child = children[c] as HTMLElement;
      if (hasMarginUtility(child)) continue;
      if (!child.hasAttribute('data-gap-original-margins')) {
        child.setAttribute(
          'data-gap-original-margins',
          JSON.stringify({
            marginLeft: child.style.marginLeft,
            marginTop: child.style.marginTop,
            marginRight: child.style.marginRight,
            marginBottom: child.style.marginBottom,
          }),
        );
      }
      child.setAttribute('data-gap-child', '1');
      if (isRow) {
        if (c > 0 && gapX !== null) child.style.marginLeft = `${gapX}px`;
        if (wraps && gapY !== null && c < children.length - 1) {
          child.style.marginBottom = `${gapY}px`;
        }
      } else {
        if (c > 0 && gapY !== null) child.style.marginTop = `${gapY}px`;
        if (wraps && gapX !== null && c < children.length - 1) {
          child.style.marginLeft = `${gapX}px`;
        }
      }
    }
    element.setAttribute('data-gap-fallback', key);
  }
}

function applyAspectRatioFallbacks(): void {
  const elements = document.querySelectorAll('[class*="aspect-"]');
  for (let i = 0; i < elements.length; i += 1) {
    const element = elements[i] as HTMLElement;
    let ratio: { width: number; height: number } | null = null;
    const tokens = elementClasses(element);
    for (let t = 0; t < tokens.length; t += 1) {
      const token = tokens[t];
      if (!isUtilityActive(token)) continue;
      const match = ASPECT_CLASS_PATTERN.exec(token.split(':').pop() ?? '');
      if (!match) continue;
      ratio = { width: parseFloat(match[1]), height: parseFloat(match[2]) };
      break;
    }
    if (!ratio || !(ratio.width > 0) || !(ratio.height > 0)) {
      if (element.hasAttribute('data-aspect-fallback')) {
        element.style.height = '';
        element.removeAttribute('data-aspect-fallback');
      }
      continue;
    }
    const width = element.clientWidth;
    if (width <= 0) continue;
    const height = Math.round((width * ratio.height) / ratio.width);
    if (element.getAttribute('data-aspect-fallback') === String(height)) continue;
    element.style.height = `${height}px`;
    element.setAttribute('data-aspect-fallback', String(height));
  }
}

let compatInstalled = false;
let updateScheduled = false;

function scheduleLayoutFallbackUpdate(): void {
  if (updateScheduled) return;
  updateScheduled = true;
  const run = () => {
    updateScheduled = false;
    if (document.documentElement.classList.contains('legacy-no-flex-gap')) {
      applyFlexGapFallbacks();
    }
    if (document.documentElement.classList.contains('legacy-no-aspect-ratio')) {
      applyAspectRatioFallbacks();
    }
  };
  if (typeof window.requestAnimationFrame === 'function') {
    window.requestAnimationFrame(run);
  } else {
    window.setTimeout(run, 16);
  }
}

/**
 * Installs runtime fallbacks once. Safe to call in browsers with full support;
 * feature detection keeps it inert there.
 */
export function installBrowserCompat(): void {
  if (compatInstalled || typeof document === 'undefined') return;
  compatInstalled = true;

  const needsFlexGapFallback = !flexGapSupported();
  const needsAspectFallback = !aspectRatioSupported();
  if (!needsFlexGapFallback && !needsAspectFallback) return;

  if (needsFlexGapFallback) {
    document.documentElement.classList.add('legacy-no-flex-gap');
  }
  if (needsAspectFallback) {
    document.documentElement.classList.add('legacy-no-aspect-ratio');
  }

  const update = () => scheduleLayoutFallbackUpdate();
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', update);
  } else {
    update();
  }
  window.addEventListener('resize', update);
  window.addEventListener('orientationchange', update);

  if (typeof MutationObserver !== 'undefined') {
    const observer = new MutationObserver(() => update());
    observer.observe(document.documentElement, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['class'],
    });
  }
}
