// Layout-aware text extraction shared by both Opera Cloud parsers.
// PDF.js is injected (browser build in the app, legacy build in Node tests),
// so this module has no environment-specific imports.

export const MAX_PDF_BYTES = 15 * 1024 * 1024;

/**
 * Reads a PDF into positioned text items, one entry per page.
 * Coordinates are in PDF points with y measured from the TOP of the page.
 * @returns {Promise<{ pages: Array<{ page:number, width:number, height:number, items:Array }> }>}
 */
export async function extractPdfPages(data, pdfjs) {
  const task = pdfjs.getDocument({
    data,
    isEvalSupported: false,
    disableFontFace: true,
    useSystemFonts: false,
  });
  const doc = await task.promise;
  try {
    const pages = [];
    for (let p = 1; p <= doc.numPages; p += 1) {
      const page = await doc.getPage(p);
      const viewport = page.getViewport({ scale: 1 });
      const content = await page.getTextContent();
      const items = content.items
        .filter((it) => typeof it.str === 'string' && it.str.trim() !== '')
        .map((it) => ({
          str: it.str.replace(/\s+/g, ' ').trim(),
          x: it.transform[4],
          y: viewport.height - it.transform[5],
          w: it.width,
        }));
      pages.push({ page: p, width: viewport.width, height: viewport.height, items });
      page.cleanup();
    }
    return { pages };
  } finally {
    await task.destroy();
  }
}

/** Groups items into visual lines (top to bottom, left to right). */
export function groupLines(items, tolerance = 2.5) {
  const sorted = [...items].sort((a, b) => a.y - b.y || a.x - b.x);
  const lines = [];
  for (const item of sorted) {
    const last = lines[lines.length - 1];
    if (last && Math.abs(item.y - last.y) <= tolerance) {
      last.items.push(item);
    } else {
      lines.push({ y: item.y, items: [item] });
    }
  }
  for (const line of lines) {
    line.items.sort((a, b) => a.x - b.x);
    line.text = line.items.map((i) => i.str).join(' ');
  }
  return lines;
}

export const norm = (s) => String(s || '').toLowerCase().replace(/\s+/g, ' ').trim();

export const isInteger = (s) => /^\d{1,3}(?:[.,]\d{3})*$|^\d+$/.test(String(s).trim());
export const toInteger = (s) => Number(String(s).replace(/[.,]/g, ''));

/**
 * Builds columns from header items.
 * `rightAligned` keys are numeric columns matched on their right edge.
 */
export function buildColumns(headerItems, labelToKey, rightAligned = new Set()) {
  const columns = [];
  for (const item of headerItems) {
    const key = labelToKey[norm(item.str)];
    if (!key) continue;
    columns.push({ key, label: item.str, x: item.x, right: item.x + item.w, rightAligned: rightAligned.has(key) });
  }
  columns.sort((a, b) => a.x - b.x);
  return columns;
}

/**
 * Assigns one text item to a column key.
 * Numbers sitting under a right-aligned numeric header are matched by right
 * edge; everything else goes to the left-aligned column whose header starts
 * at or just before the item.
 */
export function assignColumn(item, columns, { leftTolerance = 4, rightTolerance = 7 } = {}) {
  const right = item.x + item.w;
  if (isInteger(item.str)) {
    let best = null;
    for (const col of columns) {
      if (!col.rightAligned) continue;
      const dist = Math.abs(right - col.right);
      if (dist <= rightTolerance && (!best || dist < best.dist)) best = { col, dist };
    }
    if (best) return best.col.key;
  }
  let chosen = null;
  for (const col of columns) {
    if (col.rightAligned) continue;
    if (col.x <= item.x + leftTolerance) chosen = col;
  }
  return chosen ? chosen.key : null;
}

/** Joins wrapped text; a trailing hyphen joins without a space ("A/S-" + "SGM"). */
export function joinWrapped(parts) {
  return parts.reduce((acc, part) => {
    if (!acc) return part;
    return acc.endsWith('-') ? acc + part : `${acc} ${part}`;
  }, '');
}
