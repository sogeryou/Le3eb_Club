// Converts old colour classes to the prototype v4 tokens defined in client/index.css.
//
//   node scripts/client-theme/codemod.mjs [path ...]        (default: client)
//
// Use it on client code written against the old palette (purple-*, #0f071a, white/N panels,
// gray-N text), for example a feature branch that predates the tokens. It rewrites files in
// place: review the diff, then run `pnpm vitest run tests/unit/client-theme-tokens.spec.ts`.
// What it cannot decide is listed at the end of the run and has to be fixed by hand:
//   - sheets, dialogs and toasts: the container becomes `raised`, so check the fills inside it
//   - dropdown menus: use `raised-2` instead of `raised`
//   - brand-filled buttons need `text-white` (it is added when the class string is plain)
//   - an image viewer or loading overlay that should stay darker than `bg-scrim`
import { readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';

const SKIP = new Set(['client/app/AdminRoute.tsx']); // the admin sign-in gate keeps the admin palette
const roots = process.argv.slice(2).length ? process.argv.slice(2) : ['client'];
const files = [];
const walk = target => {
  if (statSync(target).isDirectory()) {
    for (const name of readdirSync(target)) if (!['public', 'dist', 'node_modules'].includes(name)) walk(path.join(target, name));
  } else if (/\.(tsx|ts)$/.test(target) && !SKIP.has(target.split(path.sep).join('/'))) files.push(target);
};
roots.forEach(walk);

// A class token: optional variant prefixes (hover:, focus-visible:, [&>li]: …) are kept as they are.
const VARIANTS = '(?<![\\w/.-])((?:[a-z0-9-]+(?:\\[[^\\]]*\\])?:|\\[[^\\]]*\\]:)*)';
const END = '(?![\\w/.\\[-])';
const OPACITY = '(/(?:\\d+|\\[[\\d.]+\\]))?';
const rules = [];
const rule = (pattern, replacement) => rules.push([new RegExp(VARIANTS + pattern + END, 'g'), replacement]);

// Old page background and panel colours.
rule(`(bg|from|via|to|border|text|ring|outline|fill|stroke)-\\[#(?:0f071a|0a0514)\\]${OPACITY}`, (m, v, p, op = '') => `${v}${p}-canvas${op}`);
rule('bg-\\[#(?:1a0b2e|1a102a|1a102d|1a1027|1a1225|1a0f2e|180e27)\\]', (m, v) => `${v}raised`);
rule('bg-\\[#11091d\\]', (m, v) => `${v}bg-surface-1`);

// Brand purple: fills use brand, text and icons use brand-ink (brand itself is 4.36:1 on the canvas).
rule('bg-(?:purple|violet)-(?:400|500|600|700)', (m, v) => `${v}bg-brand${/hover:|active:/.test(v) ? '/90' : ''}`);
rule('bg-(?:purple|violet)-(?:400|500|600|700)/(?:5|10|15|20|25|30)', (m, v) => `${v}bg-brand-soft`);
rule('bg-(?:purple|violet)-(?:400|500|600|700)(/(?:40|50|60|70|80|90))', (m, v, op) => `${v}bg-brand${op}`);
rule(`text-(?:purple|violet)-(?:100|200|300|400|500)${OPACITY}`, (m, v, op = '') => `${v}text-brand-ink${op}`);
rule('fill-(?:purple|violet)-(?:300|400|500)', (m, v) => `${v}fill-brand-ink`);
rule(`border-(t-|b-|s-|e-|l-|r-)?(?:purple|violet)-(?:300|400|500|600)${OPACITY}`, (m, v, side = '', op = '') => `${v}border-${side}brand${op}`);
rule('outline-(?:purple|violet)-(?:300|400|500)', (m, v) => `${v}outline-brand-ink`);
rule(`ring-(?:purple|violet)-(?:300|400|500|600)${OPACITY}`, (m, v, op = '') => `${v}ring-brand${op}`);
rule(`shadow-(?:purple|violet)-(?:500|600|700|900)${OPACITY}`, (m, v) => `${v}shadow-brand/20`);
rule('accent-(?:purple|violet)-(?:400|500|600)', (m, v) => `${v}accent-brand`);

// Neutral panels and hairlines.
rule('bg-white/(?:5|\\[0\\.0(?:25|4|5|6|7)\\])', (m, v) => `${v}bg-surface-1`);
rule('bg-white/(?:10|\\[0\\.0[89]\\]|\\[0\\.1\\])', (m, v) => `${v}bg-surface-2`);
rule('bg-white/(?:15|20|25)', (m, v) => `${v}bg-surface-3`);
rule('(border|divide)-(t-|b-|s-|e-|l-|r-|x-|y-)?white/(?:5|10|15|\\[0\\.0\\d+\\])', (m, v, p, side = '') => `${v}${p}-${side}line`);
rule('border-(t-|b-|s-|e-|l-|r-)?white/(?:20|25|30)', (m, v, side = '') => `${v}border-${side}surface-3`);

// Text grey scale. ink-3 is for placeholders, inactive icons and meta text only: move readable sentences to ink-2.
rule('text-gray-(?:100|200)', (m, v) => `${v}text-ink`);
rule('text-gray-(?:300|400)', (m, v) => `${v}text-ink-2`);
rule('text-gray-(?:500|600|700)', (m, v) => `${v}text-ink-3`);
rule('text-white/(?:90|80)', (m, v) => `${v}text-ink`);
rule('text-white/(?:70|60|50)', (m, v) => `${v}text-ink-2`);
rule('bg-gray-500', (m, v) => `${v}bg-ink-3`);

// Stars and coins.
rule('text-yellow-500', (m, v) => `${v}text-gold`);

const textWhite = /(?<![\w/.:-])text-white(?![\w/.[-])/;
const onColour = /(?<![\w:-])bg-(?:brand(?![\w-])(?!\/(?:5|10|15|20|25|30)\b)|red-|rose-|emerald-|green-|blue-|sky-|amber-|orange-|black|\[#)/;
let changed = 0;
const review = [];
for (const file of files) {
  const before = readFileSync(file, 'utf8');
  let after = before;
  for (const [pattern, replacement] of rules) after = after.replace(pattern, replacement);
  // White text stays white on brand, status and scrim fills; elsewhere it becomes the primary ink.
  after = after.replace(/(["'`])((?:(?!\1)[^\\\n]|\\.)*)\1/g, (whole, quote, body) => {
    if (!textWhite.test(body) || onColour.test(body)) return whole;
    return quote + body.replace(new RegExp(textWhite.source, 'g'), 'text-ink') + quote;
  });
  // A plain class string with a brand fill and no text colour gets white text (4.36:1, as in the prototype).
  after = after.replace(/className="([^"]*)"/g, (whole, body) =>
    /(?<![\w:-])bg-brand(?![\w/-])/.test(body) && !/(?<![\w:-])text-/.test(body) && /font-|px-|py-/.test(body) ? `className="${body} text-white"` : whole);
  // Old purple glows go (the prototype's buttons are flat); full-screen scrims share one token.
  after = after.replace(/ ?shadow-\[[^\]]*rgba\((?:168,85,247|147,51,234|139,92,246)[^\]]*\]/g, '');
  after = after.split('\n').map(line => /(?:fixed|absolute) inset-0[^"'`]*bg-black\/(?:60|65|70|80)/.test(line)
    ? line.replace(/bg-black\/(?:60|65|70|80)/g, 'bg-scrim').replace(/ ?backdrop-blur-(?:sm|md)/g, '') : line).join('\n');
  after = after.replace(/backdrop:bg-black\/(?:60|65|70|80)/g, 'backdrop:bg-scrim');
  if (after === before) continue;
  writeFileSync(file, after);
  changed++;
  after.split('\n').forEach((line, index) => { if (/(?<![\w-])raised(?![\w-])/.test(line) && !before.includes(line)) review.push(`${file}:${index + 1}`); });
}
console.log(`${changed} file(s) changed.`);
if (review.length) console.log(`Check these raised surfaces (sheet or dialog: keep "raised"; dropdown menu: "raised-2"):\n  ${review.join('\n  ')}`);
