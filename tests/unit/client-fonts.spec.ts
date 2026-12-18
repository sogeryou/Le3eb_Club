import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * English and Turkish use Figtree, the prototype v4 typeface. The files are served from this
 * origin under the SIL Open Font License; no font service is contacted and the CSP stays as it is.
 * Arabic keeps its own typeface for every glyph.
 */
const client = path.resolve(__dirname, '../../client');
const css = readFileSync(path.join(client, 'index.css'), 'utf8');
const faces = [...css.matchAll(/@font-face\s*{[^}]*font-family:\s*'Figtree'[^}]*}/g)].map(match => match[0]);

describe('self-hosted Figtree', () => {
  it('ships the latin and latin-ext subsets with their licence, within a small budget', () => {
    const files = ['figtree-latin.woff2', 'figtree-latin-ext.woff2'].map(name => path.join(client, 'public', name));
    for (const file of files) expect(readFileSync(file).subarray(0, 4).toString('latin1'), file).toBe('wOF2');
    expect(files.reduce((sum, file) => sum + statSync(file).size, 0)).toBeLessThan(40_000);
    expect(readFileSync(path.join(client, 'public/figtree-OFL.txt'), 'utf8')).toContain('SIL OPEN FONT LICENSE Version 1.1');
  });

  it('declares both subsets from this origin with font-display: swap and only the prototype weights', () => {
    expect(faces).toHaveLength(2);
    for (const face of faces) {
      expect(face).toMatch(/src:\s*url\('\/figtree-latin(-ext)?\.woff2'\)\s*format\('woff2'\)/);
      expect(face).toContain('font-display: swap');
      expect(face).toContain('font-weight: 400 800');
    }
  });

  it('covers the Turkish letters between the two subsets', () => {
    const ranges = (face: string) => [...face.matchAll(/U\+([0-9A-F]{4})(?:-([0-9A-F]{4}))?/g)].map(([, from, to]) => [parseInt(from, 16), parseInt(to ?? from, 16)]);
    const covered = (code: number) => faces.some(face => ranges(face).some(([from, to]) => code >= from && code <= to));
    for (const letter of 'ğĞşŞıİçÇöÖüÜ') expect(covered(letter.codePointAt(0)!), letter).toBe(true);
  });

  it('is applied to every language except Arabic', () => {
    expect(css).toMatch(/:root:not\(:lang\(ar\)\)\s*{[^}]*--font-app:\s*'Figtree'/);
    expect(css.match(/:root\s*{[^}]*--font-app:[^;]*;/)?.[0]).not.toContain('Figtree');
  });

  it('references no external font service anywhere in the client', () => {
    const external = /fonts\.googleapis\.com|fonts\.gstatic\.com|use\.typekit\.net|fonts\.bunny\.net|@import\s+url\(\s*['"]?https?:/;
    const offenders: string[] = [];
    (function walk(dir: string) {
      for (const name of readdirSync(dir)) {
        if (name === 'dist' || name === 'node_modules') continue;
        const file = path.join(dir, name);
        if (statSync(file).isDirectory()) walk(file);
        else if (/\.(css|html|tsx?|svg)$/.test(name) && external.test(readFileSync(file, 'utf8'))) offenders.push(path.relative(client, file));
      }
    })(client);
    expect(offenders).toEqual([]);
  });
});
