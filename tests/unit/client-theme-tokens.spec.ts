import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * The client takes its colours from the prototype v4 tokens in client/index.css.
 * This guard keeps the old palette from coming back: the purple-black page background,
 * Tailwind's purple/violet scales, grey text scales, white-alpha panels and loose hex colours.
 * Convert offending code with `node scripts/client-theme/codemod.mjs <path>`.
 */
const root = path.resolve(__dirname, '../../client');

/** Files that keep colours outside the tokens, each with the reason. */
const allowed: Record<string, RegExp[]> = {
  // The admin sign-in gate belongs to the admin console, which keeps its own palette.
  'app/AdminRoute.tsx': [/.*/],
  // Third-party brand colours of the linked account providers.
  'original/pages/LinkedAccountsPage.tsx': [/bg-\[#(?:3f4ba6|a6453f|3f61a6|4d4d4d)\]/],
  // The le3eb mark uses the prototype's own logo colours.
  'components/BrandLogo.tsx': [/#bba6ff|#171426/],
};

const files: string[] = [];
(function walk(dir: string) {
  for (const name of readdirSync(dir)) {
    const file = path.join(dir, name);
    if (statSync(file).isDirectory()) { if (!['public', 'dist', 'node_modules'].includes(name)) walk(file); continue; }
    if (/\.(tsx?|css)$/.test(name)) files.push(file);
  }
})(root);
// Placeholder artwork drawn in the app palette (default avatar and cover, text-only game covers).
for (const name of readdirSync(path.join(root, 'public'))) if (name.endsWith('.svg')) files.push(path.join(root, 'public', name));

const rules: [string, RegExp][] = [
  ['old page or panel background', /#(?:0f071a|1a0b2e|1a102a|1a102d|1a1027|1a1225|1a0f2e|180e27|11091d|0a0514|211034|160c22|21132e|11101a|a855f7|9333ea|e9d5ff)\b/gi],
  ['Tailwind purple/violet/indigo/fuchsia class (use brand, brand-ink, brand-soft)', /(?<![\w-])(?:bg|text|border|ring|outline|fill|stroke|shadow|accent|from|via|to|divide|decoration|caret)-(?:[tblrsexy]-)?(?:purple|violet|indigo|fuchsia)-\d+/g],
  ['Tailwind grey text or fill (use ink, ink-2, ink-3, surface-N)', /(?<![\w-])(?:bg|text|border|divide)-(?:gray|slate|zinc|neutral|stone)-\d+/g],
  ['white-alpha panel or hairline (use surface-N, line)', /(?<![\w-])(?:bg|border|divide)-(?:[tblrsexy]-)?white\/(?:\d+|\[[\d.]+\])/g],
  ['old purple as a raw rgb value (glows and tints come from brand)', /rgba?\(\s*(?:168,\s*85,\s*247|147,\s*51,\s*234|139,\s*92,\s*246|124,\s*58,\s*237|192,\s*132,\s*252)/g],
  ['hex colour in a class (add a token to client/index.css instead)', /(?<![\w-])(?:bg|text|border|ring|outline|fill|stroke|from|via|to)-\[#[0-9a-f]{3,8}\]/gi],
];

describe('client colour tokens', () => {
  it('defines the prototype v4 palette in one place', () => {
    const css = readFileSync(path.join(root, 'index.css'), 'utf8');
    for (const [name, value] of Object.entries({
      canvas: '#101114', 'surface-1': '#181a1f', 'surface-2': '#22252b', 'surface-3': '#2c3038',
      ink: '#f2f3f5', 'ink-2': '#9ca2ad', 'ink-3': '#6c727d', brand: '#7b5cff', 'brand-ink': '#b3a2ff', gold: '#f2b01e',
    })) expect(css).toContain(`--color-${name}: ${value};`);
  });

  it('keeps the old palette out of client code', () => {
    const found: string[] = [];
    for (const file of files) {
      const relative = path.relative(root, file).split(path.sep).join('/');
      const exceptions = allowed[relative] ?? [];
      readFileSync(file, 'utf8').split('\n').forEach((line, index) => {
        for (const [label, pattern] of rules) for (const match of line.match(pattern) ?? []) {
          if (!exceptions.some(exception => exception.test(match))) found.push(`client/${relative}:${index + 1}  ${match}  (${label})`);
        }
      });
    }
    expect(found, 'Run: node scripts/client-theme/codemod.mjs <path>').toEqual([]);
  });
});
