import type { Plugin } from 'vite';
import postcss, { AtRule, ChildNode, Container, Declaration, Rule, Root } from 'postcss';

/**
 * Production CSS compatibility transform for older Android WebViews.
 *
 * Tailwind v4 emits modern CSS (cascade layers, oklch(), color-mix(),
 * :where()/:is(), media range syntax, logical properties, individual
 * transform properties and 4/8-digit hex colours). The Huawei P9 Lite's
 * original WebView predates most of these. This plugin rewrites the generated
 * stylesheet to equivalent, older-CSS-safe output while keeping the modern
 * declarations in place for current browsers.
 */

function splitTopLevel(input: string, separator = ','): string[] {
  const parts: string[] = [];
  let current = '';
  let depth = 0;
  let quote = '';
  for (let i = 0; i < input.length; i += 1) {
    const char = input[i];
    if (quote) {
      current += char;
      if (char === quote && input[i - 1] !== '\\') quote = '';
      continue;
    }
    if (char === '"' || char === "'") {
      quote = char;
      current += char;
      continue;
    }
    if (char === '(' || char === '[') depth += 1;
    else if (char === ')' || char === ']') depth = Math.max(0, depth - 1);
    if (char === separator && depth === 0) {
      parts.push(current.trim());
      current = '';
      continue;
    }
    current += char;
  }
  if (current.trim()) parts.push(current.trim());
  return parts;
}

function splitWhitespace(input: string): string[] {
  const parts: string[] = [];
  let current = '';
  let depth = 0;
  let quote = '';
  for (let i = 0; i < input.length; i += 1) {
    const char = input[i];
    if (quote) {
      current += char;
      if (char === quote && input[i - 1] !== '\\') quote = '';
      continue;
    }
    if (char === '"' || char === "'") {
      quote = char;
      current += char;
      continue;
    }
    if (char === '(' || char === '[') depth += 1;
    else if (char === ')' || char === ']') depth = Math.max(0, depth - 1);
    if (/\s/.test(char) && depth === 0) {
      if (current.trim()) parts.push(current.trim());
      current = '';
      continue;
    }
    current += char;
  }
  if (current.trim()) parts.push(current.trim());
  return parts;
}

function findMatchingParen(input: string, openIndex: number): number {
  let depth = 0;
  let quote = '';
  for (let i = openIndex; i < input.length; i += 1) {
    const char = input[i];
    if (quote) {
      if (char === quote && input[i - 1] !== '\\') quote = '';
      continue;
    }
    if (char === '"' || char === "'") {
      quote = char;
      continue;
    }
    if (char === '(') depth += 1;
    else if (char === ')') {
      depth -= 1;
      if (depth === 0) return i;
    }
  }
  return -1;
}

function removeBackdropSelector(selector: string): string {
  return splitTopLevel(selector)
    .filter((part) => part.trim() !== '::backdrop')
    .join(', ');
}

function expandModernSelectors(selector: string): string {
  let selectors = [selector];
  for (let pass = 0; pass < 8; pass += 1) {
    let changed = false;
    const next: string[] = [];
    for (let s = 0; s < selectors.length; s += 1) {
      const current = selectors[s];
      let matchIndex = -1;
      let matchLength = 0;
      for (let i = 0; i < current.length - 1; i += 1) {
        if (current[i] !== ':') continue;
        if (current[i - 1] === '\\') continue;
        const lower = current.slice(i).toLowerCase();
        const isWhere = lower.startsWith(':where(');
        const isIs = lower.startsWith(':is(');
        if (!isWhere && !isIs) continue;
        const open = current.indexOf('(', i + 1);
        if (open === -1) continue;
        matchIndex = i;
        matchLength = open;
        break;
      }
      if (matchIndex === -1) {
        next.push(current);
        continue;
      }
      const close = findMatchingParen(current, matchLength);
      if (close === -1) {
        next.push(current);
        continue;
      }
      changed = true;
      const prefix = current.slice(0, matchIndex);
      const inner = current.slice(matchLength + 1, close);
      const suffix = current.slice(close + 1);
      const options = splitTopLevel(inner);
      for (let o = 0; o < options.length; o += 1) {
        next.push(`${prefix}${options[o]}${suffix}`);
      }
      if (next.length > 96) break;
    }
    selectors = next;
    if (!changed || selectors.length > 96) break;
  }
  return selectors.join(', ');
}

function mediaRangeToLegacy(params: string): string {
  return params.replace(
    /\(\s*(width|height)\s*(>=|<=|>|<)\s*([^)]+?)\s*\)/gi,
    (_match, property: string, operator: string, rawValue: string) => {
      const value = rawValue.trim();
      if (operator === '>=') return `(min-${property}: ${value})`;
      if (operator === '<=') return `(max-${property}: ${value})`;
      if (operator === '>') {
        const number = parseFloat(value);
        if (Number.isFinite(number)) {
          const unit = value.replace(/^[-\d.]+/, '');
          return `(min-${property}: ${number + (unit === 'px' ? 0.5 : 0.01)}${unit})`;
        }
        return `(min-${property}: ${value})`;
      }
      const number = parseFloat(value);
      if (Number.isFinite(number)) {
        const unit = value.replace(/^[-\d.]+/, '');
        return `(max-${property}: ${Math.max(0, number - (unit === 'px' ? 0.5 : 0.01))}${unit})`;
      }
      return `(max-${property}: ${value})`;
    },
  );
}

function oklchToRgb(value: string): { r: number; g: number; b: number; a: number } | null {
  const match = /^oklch\(\s*([^)]+)\)$/i.exec(value.trim());
  if (!match) return null;
  const parts = match[1].split('/');
  const channels = parts[0].trim().split(/\s+/);
  if (channels.length < 3) return null;
  const lightnessRaw = channels[0];
  const lightness = lightnessRaw.endsWith('%')
    ? parseFloat(lightnessRaw) / 100
    : parseFloat(lightnessRaw);
  const chroma = parseFloat(channels[1]);
  const hue = parseFloat(channels[2]);
  if (!Number.isFinite(lightness) || !Number.isFinite(chroma) || !Number.isFinite(hue)) {
    return null;
  }
  const alpha = parts[1]
    ? parts[1].trim().endsWith('%')
      ? parseFloat(parts[1]) / 100
      : parseFloat(parts[1])
    : 1;
  const rad = (hue * Math.PI) / 180;
  const a = chroma * Math.cos(rad);
  const b = chroma * Math.sin(rad);
  const lPrime = lightness + 0.3963377774 * a + 0.2158037573 * b;
  const mPrime = lightness - 0.1055613458 * a - 0.0638541728 * b;
  const sPrime = lightness - 0.0894841775 * a - 1.291485548 * b;
  const l = lPrime ** 3;
  const m = mPrime ** 3;
  const s = sPrime ** 3;
  const linear = [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
  const encode = (channel: number): number => {
    const clamped = Math.max(0, Math.min(1, channel));
    return clamped <= 0.0031308
      ? 12.92 * clamped
      : 1.055 * clamped ** (1 / 2.4) - 0.055;
  };
  return {
    r: Math.round(encode(linear[0]) * 255),
    g: Math.round(encode(linear[1]) * 255),
    b: Math.round(encode(linear[2]) * 255),
    a: Math.max(0, Math.min(1, Number.isFinite(alpha) ? alpha : 1)),
  };
}

function rgbaString(color: { r: number; g: number; b: number; a: number }): string {
  if (color.a >= 0.999) {
    const hex = (value: number) => value.toString(16).padStart(2, '0');
    return `#${hex(color.r)}${hex(color.g)}${hex(color.b)}`;
  }
  return `rgba(${color.r}, ${color.g}, ${color.b}, ${Number(color.a.toFixed(3))})`;
}

function parseColor(value: string, variables: Map<string, string>): {
  r: number;
  g: number;
  b: number;
  a: number;
} | null {
  let input = value.trim();
  if (!input) return null;
  const varMatch = /^var\(\s*(--[^,\s)]+)(?:\s*,\s*([^)]+))?\)$/i.exec(input);
  if (varMatch) {
    const resolved = variables.get(varMatch[1]);
    if (resolved) input = resolved;
    else if (varMatch[2]) input = varMatch[2].trim();
    else return null;
  }
  const oklch = oklchToRgb(input);
  if (oklch) return oklch;
  if (/^transparent$/i.test(input)) return { r: 0, g: 0, b: 0, a: 0 };
  if (/^currentcolor$/i.test(input)) return null;
  if (/^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(input)) {
    let hex = input.slice(1);
    if (hex.length === 3 || hex.length === 4) {
      hex = hex
        .split('')
        .map((part) => part + part)
        .join('');
    }
    const r = parseInt(hex.slice(0, 2), 16);
    const g = parseInt(hex.slice(2, 4), 16);
    const b = parseInt(hex.slice(4, 6), 16);
    const a = hex.length === 8 ? parseInt(hex.slice(6, 8), 16) / 255 : 1;
    return { r, g, b, a };
  }
  const rgb = /^rgba?\(\s*([^)]+)\)$/i.exec(input);
  if (rgb) {
    const pieces = rgb[1].split(/[,/\s]+/).filter(Boolean);
    if (pieces.length >= 3) {
      const parseChannel = (part: string): number =>
        part.endsWith('%') ? (parseFloat(part) / 100) * 255 : parseFloat(part);
      const r = parseChannel(pieces[0]);
      const g = parseChannel(pieces[1]);
      const b = parseChannel(pieces[2]);
      const a = pieces[3]
        ? pieces[3].endsWith('%')
          ? parseFloat(pieces[3]) / 100
          : parseFloat(pieces[3])
        : 1;
      if ([r, g, b].every((channel) => Number.isFinite(channel))) {
        return {
          r: Math.round(r),
          g: Math.round(g),
          b: Math.round(b),
          a: Number.isFinite(a) ? Math.max(0, Math.min(1, a)) : 1,
        };
      }
    }
  }
  const named: Record<string, { r: number; g: number; b: number; a: number }> = {
    white: { r: 255, g: 255, b: 255, a: 1 },
    black: { r: 0, g: 0, b: 0, a: 1 },
    red: { r: 255, g: 0, b: 0, a: 1 },
  };
  return named[input.toLowerCase()] ?? null;
}

function mixColors(first: string, second: string, variables: Map<string, string>): string | null {
  const args = splitTopLevel(first);
  if (args.length < 3) return null;
  const space = args[0].trim();
  if (!/^in\s+(oklab|lab|srgb|srgb-linear)$/i.test(space)) return null;
  const parsePart = (part: string): { color: string; percentage: number | null } => {
    const pieces = splitWhitespace(part);
    if (pieces.length === 0) return { color: part, percentage: null };
    const last = pieces[pieces.length - 1];
    if (last.endsWith('%')) {
      return {
        color: pieces.slice(0, -1).join(' '),
        percentage: parseFloat(last) / 100,
      };
    }
    return { color: part, percentage: null };
  };
  const firstPart = parsePart(args[1]);
  const secondPart = parsePart(args[2]);
  const firstColor = parseColor(firstPart.color, variables);
  const secondColor = parseColor(secondPart.color, variables);
  if (!firstColor || !secondColor) return null;

  const firstPercentage = firstPart.percentage;
  const secondPercentage = secondPart.percentage;
  let firstWeight: number;
  let secondWeight: number;
  if (firstPercentage === null && secondPercentage === null) {
    firstWeight = 0.5;
    secondWeight = 0.5;
  } else if (firstPercentage === null) {
    secondWeight = secondPercentage as number;
    firstWeight = 1 - secondWeight;
  } else if (secondPercentage === null) {
    firstWeight = firstPercentage;
    secondWeight = 1 - firstWeight;
  } else {
    firstWeight = firstPercentage;
    secondWeight = secondPercentage;
  }
  const total = firstWeight + secondWeight;
  if (total <= 0) return null;
  const normalizedFirst = firstWeight / total;
  const normalizedSecond = secondWeight / total;
  const alpha = firstColor.a * normalizedFirst + secondColor.a * normalizedSecond;
  if (alpha <= 0.0001) return 'rgba(0, 0, 0, 0)';
  const r =
    (firstColor.r * firstColor.a * normalizedFirst +
      secondColor.r * secondColor.a * normalizedSecond) /
    alpha;
  const g =
    (firstColor.g * firstColor.a * normalizedFirst +
      secondColor.g * secondColor.a * normalizedSecond) /
    alpha;
  const b =
    (firstColor.b * firstColor.a * normalizedFirst +
      secondColor.b * secondColor.a * normalizedSecond) /
    alpha;
  return rgbaString({ r: Math.round(r), g: Math.round(g), b: Math.round(b), a: alpha });
}

function replaceOklch(value: string): string {
  return value.replace(/oklch\(([^()]*)\)/gi, (match) => {
    const color = oklchToRgb(match);
    return color ? rgbaString(color) : match;
  });
}

function replaceColorMix(value: string, variables: Map<string, string>): string {
  let output = value;
  for (let pass = 0; pass < 4; pass += 1) {
    const index = output.toLowerCase().indexOf('color-mix(');
    if (index === -1) break;
    const open = output.indexOf('(', index);
    const close = findMatchingParen(output, open);
    if (close === -1) break;
    const inner = output.slice(open + 1, close);
    const mixed = mixColors(inner, inner, variables);
    if (!mixed) break;
    output = output.slice(0, index) + mixed + output.slice(close + 1);
  }
  return output;
}

function convertLegacyHex(value: string): string {
  return value.replace(/#([0-9a-f]{4}|[0-9a-f]{8})(?![0-9a-f])/gi, (match, hex: string) => {
    const expanded =
      hex.length === 4
        ? hex
            .split('')
            .map((part) => part + part)
            .join('')
        : hex;
    const r = parseInt(expanded.slice(0, 2), 16);
    const g = parseInt(expanded.slice(2, 4), 16);
    const b = parseInt(expanded.slice(4, 6), 16);
    const a = parseInt(expanded.slice(6, 8), 16) / 255;
    return a >= 0.999 ? `rgb(${r}, ${g}, ${b})` : `rgba(${r}, ${g}, ${b}, ${Number(a.toFixed(3))})`;
  });
}

function insetFallbacks(decl: Declaration): Array<{ prop: string; value: string }> {
  const parts = splitWhitespace(decl.value);
  const value = (index: number): string => {
    if (parts.length === 1) return parts[0];
    if (parts.length === 2) return index % 2 === 0 ? parts[0] : parts[1];
    if (parts.length === 3) return index === 0 ? parts[0] : index === 1 ? parts[1] : parts[2];
    return parts[index] ?? parts[0];
  };
  if (decl.value.trim() === 'initial') {
    return [
      { prop: 'top', value: 'auto' },
      { prop: 'right', value: 'auto' },
      { prop: 'bottom', value: 'auto' },
      { prop: 'left', value: 'auto' },
    ];
  }
  return [
    { prop: 'top', value: value(0) },
    { prop: 'right', value: value(1) },
    { prop: 'bottom', value: value(2) },
    { prop: 'left', value: value(3) },
  ];
}

function logicalFallbacks(decl: Declaration): Array<{ prop: string; value: string }> {
  const prop = decl.prop;
  const value = decl.value;
  const map: Record<string, string[]> = {
    'inset-block-start': ['top'],
    'inset-block-end': ['bottom'],
    'inset-inline-start': ['left'],
    'inset-inline-end': ['right'],
    'margin-block-start': ['margin-top'],
    'margin-block-end': ['margin-bottom'],
    'margin-inline-start': ['margin-left'],
    'margin-inline-end': ['margin-right'],
    'padding-block-start': ['padding-top'],
    'padding-block-end': ['padding-bottom'],
    'padding-inline-start': ['padding-left'],
    'padding-inline-end': ['padding-right'],
    'border-block-start': ['border-top'],
    'border-block-end': ['border-bottom'],
    'border-inline-start': ['border-left'],
    'border-inline-end': ['border-right'],
    'border-block-start-width': ['border-top-width'],
    'border-block-end-width': ['border-bottom-width'],
    'border-inline-start-width': ['border-left-width'],
    'border-inline-end-width': ['border-right-width'],
    'border-block-start-style': ['border-top-style'],
    'border-block-end-style': ['border-bottom-style'],
    'border-inline-start-style': ['border-left-style'],
    'border-inline-end-style': ['border-right-style'],
    'border-start-start-radius': ['border-top-left-radius'],
    'border-start-end-radius': ['border-top-right-radius'],
    'border-end-start-radius': ['border-bottom-left-radius'],
    'border-end-end-radius': ['border-bottom-right-radius'],
    'inline-size': ['width'],
    'block-size': ['height'],
    'min-inline-size': ['min-width'],
    'min-block-size': ['min-height'],
    'max-inline-size': ['max-width'],
    'max-block-size': ['max-height'],
  };
  if (map[prop]) return map[prop].map((target) => ({ prop: target, value }));
  if (prop === 'inset-block') {
    return [
      { prop: 'top', value },
      { prop: 'bottom', value },
    ];
  }
  if (prop === 'inset-inline') {
    return [
      { prop: 'left', value },
      { prop: 'right', value },
    ];
  }
  if (prop === 'margin-block') {
    return [
      { prop: 'margin-top', value },
      { prop: 'margin-bottom', value },
    ];
  }
  if (prop === 'margin-inline') {
    return [
      { prop: 'margin-left', value },
      { prop: 'margin-right', value },
    ];
  }
  if (prop === 'padding-block') {
    return [
      { prop: 'padding-top', value },
      { prop: 'padding-bottom', value },
    ];
  }
  if (prop === 'padding-inline') {
    return [
      { prop: 'padding-left', value },
      { prop: 'padding-right', value },
    ];
  }
  if (prop === 'border-block') {
    return [
      { prop: 'border-top', value },
      { prop: 'border-bottom', value },
    ];
  }
  if (prop === 'border-inline') {
    return [
      { prop: 'border-left', value },
      { prop: 'border-right', value },
    ];
  }
  if (prop === 'border-block-width') {
    return [
      { prop: 'border-top-width', value },
      { prop: 'border-bottom-width', value },
    ];
  }
  if (prop === 'border-block-style') {
    return [
      { prop: 'border-top-style', value },
      { prop: 'border-bottom-style', value },
    ];
  }
  if (prop === 'border-inline-width') {
    return [
      { prop: 'border-left-width', value },
      { prop: 'border-right-width', value },
    ];
  }
  if (prop === 'border-inline-style') {
    return [
      { prop: 'border-left-style', value },
      { prop: 'border-right-style', value },
    ];
  }
  return [];
}

function transformValue(value: string): string {
  const args = splitWhitespace(value);
  if (args.length === 0) return '';
  if (args.length === 1) return `translate(${args[0]}, 0)`;
  return `translate(${args[0]}, ${args[1]})`;
}

function ruleTransformFallback(rule: Rule): string | null {
  const parts: string[] = [];
  rule.each((node) => {
    if (node.type !== 'decl') return;
    if (node.prop === 'translate') {
      const translated = transformValue(node.value);
      if (translated) parts.push(translated);
    } else if (node.prop === 'rotate') {
      parts.push(`rotate(${node.value})`);
    } else if (node.prop === 'scale') {
      parts.push(`scale(${node.value})`);
    }
  });
  return parts.length ? parts.join(' ') : null;
}

function addTransformFallbacks(root: Root): void {
  const rules: Rule[] = [];
  root.walkRules((rule) => {
    rules.push(rule);
  });
  for (let i = 0; i < rules.length; i += 1) {
    const rule = rules[i];
    const transform = ruleTransformFallback(rule);
    if (!transform) continue;
    const supports = postcss.atRule({
      name: 'supports',
      params: 'not (translate: 1px) and not (rotate: 1deg) and not (scale: 1)',
    });
    const fallbackRule = postcss.rule({ selector: rule.selector });
    fallbackRule.append(postcss.decl({ prop: 'transform', value: transform }));
    supports.append(fallbackRule);
    rule.parent?.insertAfter(rule, supports);
  }
}

function flattenLayers(container: Container): void {
  const nodes = [...(container.nodes ?? [])];
  for (let i = 0; i < nodes.length; i += 1) {
    const node = nodes[i];
    if (node.type === 'atrule' && node.name.toLowerCase() === 'layer') {
      const atRule = node as AtRule;
      if (atRule.params.trim() === 'properties' && atRule.nodes) {
        const children: ChildNode[] = [];
        for (const child of [...atRule.nodes]) {
          if (child.type === 'atrule' && child.name.toLowerCase() === 'supports' && child.nodes) {
            children.push(...([...child.nodes] as ChildNode[]));
          } else {
            children.push(child as ChildNode);
          }
        }
        atRule.replaceWith(...children);
      } else if (atRule.nodes) {
        atRule.replaceWith(...([...atRule.nodes] as ChildNode[]));
      } else {
        atRule.remove();
      }
      flattenLayers(container);
      return;
    }
    if ('nodes' in node && node.nodes) flattenLayers(node as Container);
  }
}

function processRoot(root: Root): void {
  // Remove @property rules; the universal fallback below supplies the custom
  // property defaults that Tailwind relies on.
  root.walkAtRules('property', (rule) => {
    rule.remove();
  });

  flattenLayers(root);

  root.walkRules((rule) => {
    const selector = removeBackdropSelector(rule.selector);
    rule.selector = expandModernSelectors(selector);
  });

  root.walkAtRules('media', (rule) => {
    rule.params = mediaRangeToLegacy(rule.params);
  });

  const variables = new Map<string, string>();
  root.walkDecls((decl) => {
    if (decl.prop.startsWith('--')) {
      const converted = replaceOklch(decl.value);
      decl.value = converted;
      if (decl.prop.startsWith('--color-') || decl.prop.startsWith('--font-')) {
        variables.set(decl.prop, converted.trim());
      }
    }
  });
  for (let pass = 0; pass < 3; pass += 1) {
    variables.forEach((value, key) => {
      const resolved = value.replace(/var\(\s*(--[^,\s)]+)(?:\s*,\s*([^)]+))?\)/g, (match, name, fallback) => {
        return variables.get(name) ?? fallback ?? match;
      });
      variables.set(key, resolved);
    });
  }

  root.walkDecls((decl) => {
    if (decl.prop === 'src' || decl.prop === 'content') return;
    let value = replaceOklch(decl.value);
    value = replaceColorMix(value, variables);
    value = convertLegacyHex(value);
    if (value !== decl.value) decl.value = value;
  });

  root.walkDecls((decl) => {
    if (decl.prop === 'inset') {
      const fallbacks = insetFallbacks(decl);
      for (const fallback of fallbacks) decl.cloneBefore(fallback);
      return;
    }
    if (decl.prop === 'text-align' && /^(start|end)$/i.test(decl.value.trim())) {
      decl.cloneBefore({ prop: 'text-align', value: /^start$/i.test(decl.value.trim()) ? 'left' : 'right' });
      return;
    }
    if (decl.prop === 'position' && decl.value.trim() === 'sticky') {
      decl.cloneBefore({ prop: 'position', value: 'relative' });
      return;
    }
    if (decl.prop === 'appearance') {
      decl.cloneBefore({ prop: '-webkit-appearance', value: decl.value });
      return;
    }
    if (decl.prop === 'user-select') {
      decl.cloneBefore({ prop: '-webkit-user-select', value: decl.value });
      return;
    }
    if (decl.prop === 'backdrop-filter') {
      decl.cloneBefore({ prop: '-webkit-backdrop-filter', value: decl.value });
      return;
    }
    const logical = logicalFallbacks(decl);
    for (const fallback of logical) decl.cloneBefore(fallback);
  });

  addTransformFallbacks(root);
}

export function transformCss(css: string): string {
  try {
    const root = postcss.parse(css);
    processRoot(root);
    return root.toString();
  } catch (error) {
    // A CSS transform must never break the production build. If parsing fails,
    // ship the original stylesheet and report the issue.
    console.warn('[css-compat] unable to transform CSS:', error instanceof Error ? error.message : error);
    return css;
  }
}

export function cssCompatibilityPlugin(): Plugin {
  return {
    name: 'xl-css-compatibility',
    apply: 'build',
    enforce: 'post',
    generateBundle(_options, bundle) {
      for (const [fileName, output] of Object.entries(bundle)) {
        if (output.type === 'asset' && fileName.endsWith('.css')) {
          output.source = transformCss(String(output.source));
        }
      }
    },
  };
}
