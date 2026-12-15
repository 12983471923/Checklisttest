import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { extractPdfPages } from '../../src/utils/dagensTal/pdfText.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

export const fixture = (name) => path.join(root, 'test-fixtures', name);

export async function loadFixture(name) {
  const data = new Uint8Array(fs.readFileSync(fixture(name)));
  return extractPdfPages(data, pdfjs);
}

export async function loadBytes(bytes) {
  return extractPdfPages(new Uint8Array(bytes), pdfjs);
}

/**
 * Items of a real page whose y lies in [from, to], shifted by dy.
 * `replace` is a map of exact strings or a function (item) => new string.
 */
export function slice(items, from, to, dy = 0, replace = {}) {
  const swap = typeof replace === 'function' ? replace : (i) => replace[i.str] ?? i.str;
  return items
    .filter((i) => i.y >= from && i.y <= to)
    .map((i) => ({ ...i, y: i.y + dy, str: swap(i) }));
}
