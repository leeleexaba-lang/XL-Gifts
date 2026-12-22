/**
 * Legacy-browser polyfills for the XL Media storefront.
 *
 * This module must be imported before any application code (see main.tsx).
 * It covers the small set of ES2019+ / platform APIs used by the React app
 * that are missing from older Android WebViews such as the Huawei P9 Lite
 * (Android 7 / EMUI 5) when its system WebView has not been updated.
 *
 * The Vite legacy build also injects core-js polyfills; these explicit guards
 * keep the modern bundle working on browsers that support modules but are
 * missing an individual helper.
 */

type AnyWindow = Window & {
  globalThis?: unknown;
  structuredClone?: <T>(value: T) => T;
  TextEncoder?: new () => { encode(input: string): Uint8Array };
  TextDecoder?: new (label?: string) => { decode(input?: Uint8Array): string };
};

const legacyWindow = window as AnyWindow;

// Some very old engines do not expose globalThis. The legacy plugin's
// regenerator runtime falls back to dynamic Function(...) without it, which
// would violate the production CSP, so define it as early as possible.
if (typeof legacyWindow.globalThis === 'undefined') {
  legacyWindow.globalThis = window;
}

const arrayPrototype = Array.prototype as unknown as {
  flat?: (depth?: number) => unknown[];
  flatMap?: (callback: (value: unknown, index: number, array: unknown[]) => unknown) => unknown[];
  includes?: (value: unknown, fromIndex?: number) => boolean;
};

if (typeof arrayPrototype.flat !== 'function') {
  arrayPrototype.flat = function flat(this: unknown[], depth?: number): unknown[] {
    const maxDepth = depth === undefined ? 1 : Math.max(0, Math.floor(Number(depth)));
    const out: unknown[] = [];
    const walk = (items: unknown[], remaining: number) => {
      for (let i = 0; i < items.length; i += 1) {
        const value = items[i];
        if (Array.isArray(value) && remaining > 0) {
          walk(value, remaining - 1);
        } else {
          out.push(value);
        }
      }
    };
    walk(this, maxDepth);
    return out;
  };
}

if (typeof arrayPrototype.flatMap !== 'function') {
  arrayPrototype.flatMap = function flatMap(
    this: unknown[],
    callback: (value: unknown, index: number, array: unknown[]) => unknown,
  ): unknown[] {
    const mapped: unknown[] = [];
    for (let i = 0; i < this.length; i += 1) {
      mapped.push(callback(this[i], i, this));
    }
    return (arrayPrototype.flat as (depth?: number) => unknown[]).call(mapped, 1);
  };
}

const objectConstructor = Object as unknown as {
  fromEntries?: (entries: Iterable<readonly [PropertyKey, unknown]>) => Record<PropertyKey, unknown>;
  entries?: (value: object) => Array<[string, unknown]>;
  values?: (value: object) => unknown[];
};

if (typeof objectConstructor.fromEntries !== 'function') {
  objectConstructor.fromEntries = function fromEntries(
    entries: Iterable<readonly [PropertyKey, unknown]>,
  ): Record<PropertyKey, unknown> {
    const result: Record<PropertyKey, unknown> = {};
    const list = Array.from(entries as Iterable<readonly [PropertyKey, unknown]>);
    for (let i = 0; i < list.length; i += 1) {
      const entry = list[i];
      if (!entry || typeof entry.length !== 'number' || entry.length < 2) {
        throw new TypeError('Iterator value is not an entry object');
      }
      result[entry[0]] = entry[1];
    }
    return result;
  };
}

if (typeof objectConstructor.entries !== 'function') {
  objectConstructor.entries = function entries(value: object): Array<[string, unknown]> {
    const out: Array<[string, unknown]> = [];
    for (const key in value) {
      if (Object.prototype.hasOwnProperty.call(value, key)) {
        out.push([key, (value as Record<string, unknown>)[key]]);
      }
    }
    return out;
  };
}

if (typeof objectConstructor.values !== 'function') {
  objectConstructor.values = function values(value: object): unknown[] {
    return (objectConstructor.entries as (input: object) => Array<[string, unknown]>)(value).map(
      (entry) => entry[1],
    );
  };
}

const stringPrototype = String.prototype as unknown as {
  replaceAll?: (searchValue: string | RegExp, replaceValue: string) => string;
  padStart?: (targetLength: number, padString?: string) => string;
  padEnd?: (targetLength: number, padString?: string) => string;
};

if (typeof stringPrototype.replaceAll !== 'function') {
  stringPrototype.replaceAll = function replaceAll(
    this: string,
    searchValue: string | RegExp,
    replaceValue: string,
  ): string {
    if (searchValue instanceof RegExp) {
      if (!searchValue.global) {
        throw new TypeError('replaceAll must be called with a global RegExp');
      }
      return this.replace(searchValue, replaceValue);
    }
    return this.split(String(searchValue)).join(String(replaceValue));
  };
}

if (typeof stringPrototype.padStart !== 'function') {
  stringPrototype.padStart = function padStart(
    this: string,
    targetLength: number,
    padString?: string,
  ): string {
    const target = Math.max(0, Math.floor(Number(targetLength)) || 0);
    if (this.length >= target) return String(this);
    const fill = padString === undefined ? ' ' : String(padString);
    if (!fill) return String(this);
    let padding = '';
    while (padding.length < target - this.length) padding += fill;
    return padding.slice(0, target - this.length) + String(this);
  };
}

if (typeof stringPrototype.padEnd !== 'function') {
  stringPrototype.padEnd = function padEnd(
    this: string,
    targetLength: number,
    padString?: string,
  ): string {
    const target = Math.max(0, Math.floor(Number(targetLength)) || 0);
    if (this.length >= target) return String(this);
    const fill = padString === undefined ? ' ' : String(padString);
    if (!fill) return String(this);
    let padding = '';
    while (padding.length < target - this.length) padding += fill;
    return String(this) + padding.slice(0, target - this.length);
  };
}

const promiseConstructor = Promise as unknown as {
  allSettled?: (values: Iterable<unknown>) => Promise<Array<Record<string, unknown>>>;
};

if (typeof promiseConstructor.allSettled !== 'function') {
  promiseConstructor.allSettled = function allSettled(
    values: Iterable<unknown>,
  ): Promise<Array<Record<string, unknown>>> {
    const list = Array.from(values);
    return Promise.all(
      list.map((value) =>
        Promise.resolve(value).then(
          (result) => ({ status: 'fulfilled', value: result }),
          (reason) => ({ status: 'rejected', reason }),
        ),
      ),
    );
  };
}

const promisePrototype = Promise.prototype as unknown as {
  finally?: (callback?: (() => void) | null) => Promise<unknown>;
};

if (typeof promisePrototype.finally !== 'function') {
  promisePrototype.finally = function finallyPolyfill(
    this: Promise<unknown>,
    callback?: (() => void) | null,
  ): Promise<unknown> {
    const constructor = (this.constructor ?? Promise) as PromiseConstructor;
    return this.then(
      (value) =>
        constructor.resolve(callback ? callback() : undefined).then(() => value),
      (reason) =>
        constructor.resolve(callback ? callback() : undefined).then(() => {
          throw reason;
        }),
    );
  };
}

if (typeof legacyWindow.structuredClone !== 'function') {
  legacyWindow.structuredClone = function structuredClone<T>(value: T): T {
    if (value === undefined) return value;
    return JSON.parse(JSON.stringify(value)) as T;
  };
}

function utf8Encode(input: string): Uint8Array {
  const bytes: number[] = [];
  for (let i = 0; i < input.length; i += 1) {
    let code = input.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff && i + 1 < input.length) {
      const next = input.charCodeAt(i + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        code = 0x10000 + ((code - 0xd800) << 10) + (next - 0xdc00);
        i += 1;
      } else {
        code = 0xfffd;
      }
    } else if (code >= 0xdc00 && code <= 0xdfff) {
      code = 0xfffd;
    }

    if (code < 0x80) {
      bytes.push(code);
    } else if (code < 0x800) {
      bytes.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
    } else if (code < 0x10000) {
      bytes.push(
        0xe0 | (code >> 12),
        0x80 | ((code >> 6) & 0x3f),
        0x80 | (code & 0x3f),
      );
    } else {
      bytes.push(
        0xf0 | (code >> 18),
        0x80 | ((code >> 12) & 0x3f),
        0x80 | ((code >> 6) & 0x3f),
        0x80 | (code & 0x3f),
      );
    }
  }
  return new Uint8Array(bytes);
}

if (typeof legacyWindow.TextEncoder === 'undefined') {
  function LegacyTextEncoder(this: { encode: (input: string) => Uint8Array }) {
    this.encode = utf8Encode;
  }
  legacyWindow.TextEncoder = LegacyTextEncoder as unknown as new () => {
    encode(input: string): Uint8Array;
  };
}

if (typeof legacyWindow.TextDecoder === 'undefined') {
  function LegacyTextDecoder(this: { decode: (input?: Uint8Array) => string }) {
    this.decode = function decode(input?: Uint8Array): string {
      if (!input || input.length === 0) return '';
      let out = '';
      for (let i = 0; i < input.length; ) {
        const first = input[i];
        if (first < 0x80) {
          out += String.fromCharCode(first);
          i += 1;
        } else if (first < 0xe0 && i + 1 < input.length) {
          out += String.fromCharCode(((first & 0x1f) << 6) | (input[i + 1] & 0x3f));
          i += 2;
        } else if (first < 0xf0 && i + 2 < input.length) {
          out += String.fromCharCode(
            ((first & 0x0f) << 12) | ((input[i + 1] & 0x3f) << 6) | (input[i + 2] & 0x3f),
          );
          i += 3;
        } else if (i + 3 < input.length) {
          const code =
            ((first & 0x07) << 18) |
            ((input[i + 1] & 0x3f) << 12) |
            ((input[i + 2] & 0x3f) << 6) |
            (input[i + 3] & 0x3f);
          const adjusted = code - 0x10000;
          out += String.fromCharCode(0xd800 + (adjusted >> 10), 0xdc00 + (adjusted & 0x3ff));
          i += 4;
        } else {
          i = input.length;
        }
      }
      return out;
    };
  }
  legacyWindow.TextDecoder = LegacyTextDecoder as unknown as new (
    label?: string,
  ) => { decode(input?: Uint8Array): string };
}

if (typeof (NodeList.prototype as unknown as { forEach?: unknown }).forEach !== 'function') {
  (NodeList.prototype as unknown as { forEach: unknown }).forEach = Array.prototype.forEach;
}
