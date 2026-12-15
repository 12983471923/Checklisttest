// Builds the Dagens Tal PDF locally with pdf-lib (A4 landscape, vector text).
// Black-and-white, typeset layout: header, a compact band of daily figures,
// then the conference schedule as the main content.
//
// One-page fitting: every size and spacing value is interpolated between a
// comfortable level (t = 0) and a compact floor (t = 1, still legible in
// print). The roomiest level at which every conference fits on one page is
// used. Only if even the floor cannot hold all rows does the table continue on
// a further page — nothing is ever clipped or dropped. assessDagensTalFit()
// lets the UI warn about that before generating.

import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';

export const A4_LANDSCAPE = [841.89, 595.28];

const INK = rgb(0.07, 0.07, 0.07);
const MUTED = rgb(0.4, 0.4, 0.4);
const RULE = rgb(0.07, 0.07, 0.07);
const HAIRLINE = rgb(0.8, 0.8, 0.8);

const MARGIN_X = 36;
const MARGIN_TOP = 30;
const FOOTER_BASELINE = 24;
const TABLE_LIMIT = FOOTER_BASELINE + 16; // lowest y a table row may reach

// Column split of the content width.
const COLS = { conference: 0.36, time: 0.12, rooms: 0.42, pax: 0.10 };
const COL_GAP = 14;

// Comfortable → compact floor. Floor sizes: 8 pt names, 7.5 pt body.
const LEVELS = {
  titleSize: [17, 14],
  dateSize: [12, 10.5],
  afterHeader: [16, 9],
  groupSize: [8, 7],
  labelSize: [8, 7],
  valueSize: [12, 9.5],
  guestSize: [13, 10.5],
  sectionGap: [20, 10],
  thSize: [8, 7],
  thPad: [6, 3.5],
  nameSize: [10.5, 8],
  bodySize: [9.5, 7.5],
  timeSize: [9, 7.5],
  padY: [6.5, 2.2],
  lead: [1.28, 1.15],
};
const STEPS = 20;

const levelAt = (t) => Object.fromEntries(
  Object.entries(LEVELS).map(([k, [a, b]]) => [k, a + (b - a) * t]),
);

const WEEKDAYS = ['søndag', 'mandag', 'tirsdag', 'onsdag', 'torsdag', 'fredag', 'lørdag'];

/** "16.12.2026" -> "onsdag" (calendar maths in UTC), or '' if not a date. */
function weekdayFor(dateText) {
  const m = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(String(dateText || ''));
  if (!m) return '';
  const d = new Date(Date.UTC(Number(m[3]), Number(m[2]) - 1, Number(m[1])));
  return Number.isNaN(d.getTime()) ? '' : WEEKDAYS[d.getUTCDay()];
}

/** Replaces characters the standard WinAnsi fonts cannot encode. */
function makeSafe(font) {
  const supported = new Set(font.getCharacterSet());
  return (text) => Array.from(String(text ?? ''))
    .map((ch) => {
      if (supported.has(ch.codePointAt(0))) return ch;
      if (ch === '−') return '-';
      return '?';
    })
    .join('');
}

function wrap(text, font, size, maxWidth) {
  const words = String(text || '').split(/\s+/).filter(Boolean);
  const lines = [];
  let line = '';
  const fits = (s) => font.widthOfTextAtSize(s, size) <= maxWidth;
  for (let word of words) {
    while (!fits(word)) {
      // Break very long words.
      let cut = word.length - 1;
      while (cut > 1 && !fits(word.slice(0, cut))) cut -= 1;
      if (line) { lines.push(line); line = ''; }
      lines.push(word.slice(0, cut));
      word = word.slice(cut);
    }
    const candidate = line ? `${line} ${word}` : word;
    if (fits(candidate)) line = candidate;
    else { lines.push(line); line = word; }
  }
  if (line) lines.push(line);
  return lines.length ? lines : [''];
}

/** Wraps "A + B + C" keeping each room name whole where possible. */
function wrapRooms(text, font, size, maxWidth) {
  const rooms = String(text || '').split(/\s+\+\s+/).filter(Boolean);
  if (rooms.length < 2) return wrap(text, font, size, maxWidth);
  const lines = [];
  let line = '';
  const fits = (s) => font.widthOfTextAtSize(s, size) <= maxWidth;
  rooms.forEach((room, i) => {
    const piece = i < rooms.length - 1 ? `${room} +` : room;
    const candidate = line ? `${line} ${piece}` : piece;
    if (fits(candidate)) { line = candidate; return; }
    if (line) lines.push(line);
    if (fits(piece)) { line = piece; return; }
    const parts = wrap(piece, font, size, maxWidth);
    lines.push(...parts.slice(0, -1));
    line = parts[parts.length - 1];
  });
  if (line) lines.push(line);
  return lines.length ? lines : [''];
}

async function setupFonts(doc) {
  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  return { regular, bold, safe: makeSafe(regular) };
}

function geometry() {
  const [W, H] = A4_LANDSCAPE;
  const left = MARGIN_X;
  const right = W - MARGIN_X;
  const contentW = right - left;
  let x = left;
  const col = {};
  for (const [k, share] of Object.entries(COLS)) {
    col[k] = { x, w: contentW * share - (k === 'pax' ? 0 : COL_GAP) };
    x += contentW * share;
  }
  return { W, H, left, right, contentW, col };
}

/** Vertical positions of the header and daily figures for level g. */
function topLayout(g, H) {
  const titleBase = H - MARGIN_TOP - g.titleSize * 0.75;
  const divider = titleBase - 8;
  const groupBase = divider - g.afterHeader - g.groupSize * 0.75;
  const groupRule = groupBase - 4.5;
  const labelBase = groupRule - 5 - g.labelSize * 0.75;
  const valueBase = labelBase - 4 - Math.max(g.valueSize, g.guestSize) * 0.75;
  const tableTop = valueBase - Math.max(g.valueSize, g.guestSize) * 0.25 - g.sectionGap;
  const thBase = tableTop - g.thPad - g.thSize * 0.75;
  const thRule = thBase - g.thPad - g.thSize * 0.25;
  return { titleBase, divider, groupBase, groupRule, labelBase, valueBase, tableTop, thBase, thRule };
}

function rowMetrics(c, g, fonts, col) {
  const { regular, bold, safe } = fonts;
  const nameLines = wrap(safe(c.name), bold, g.nameSize, col.conference.w);
  const timeLines = c.time ? wrap(safe(c.time), regular, g.timeSize, col.time.w) : [];
  const roomLines = wrapRooms(safe(c.rooms), regular, g.bodySize, col.rooms.w);
  const first = g.nameSize * 0.75; // cap height of the first line; all columns share its baseline
  const block = (n, size) => first + (n - 1) * size * g.lead + size * 0.25;
  const contentH = Math.max(
    block(nameLines.length, g.nameSize),
    block(roomLines.length, g.bodySize),
    block(Math.max(1, timeLines.length), g.timeSize),
  );
  return { nameLines, timeLines, roomLines, first, height: contentH + g.padY * 2 };
}

/** Chooses the roomiest level at which all conferences fit on page 1. */
function planFit(conferences, fonts) {
  const geo = geometry();
  for (let i = 0; i <= STEPS; i += 1) {
    const t = i / STEPS;
    const g = levelAt(t);
    const rows = conferences.map((c) => rowMetrics(c, g, fonts, geo.col));
    const used = rows.reduce((s, r) => s + r.height, 0);
    const space = topLayout(g, geo.H).thRule - TABLE_LIMIT;
    if (used <= space) return { t, g, rows, fits: true };
  }
  const g = levelAt(1);
  return { t: 1, g, rows: conferences.map((c) => rowMetrics(c, g, fonts, geo.col)), fits: false };
}

/**
 * Checks before generating whether every conference fits legibly on one page.
 * @returns {Promise<{ fits: boolean, level: number }>}  level 0 = comfortable, 1 = compact floor
 */
export async function assessDagensTalFit(conferences) {
  const doc = await PDFDocument.create();
  const fonts = await setupFonts(doc);
  const { fits, t } = planFit(conferences || [], fonts);
  return { fits, level: t };
}

/**
 * @param {object} data
 * @param {string} data.dateText     "15.12.2026"
 * @param {object} data.manual       { afrejser, ankomster, oos, ooo, ledige, belaegning }
 * @param {object} data.totals       { paxInhouse, blivere } (numbers or '')
 * @param {Array}  data.conferences  [{ name, time, rooms, pax }]
 * @returns {Promise<Uint8Array>}
 */
export async function generateDagensTalPdf(data) {
  const doc = await PDFDocument.create();
  doc.setTitle(`Dagens tal ${data.dateText}`);
  doc.setCreator('FROTASK');
  doc.setProducer('FROTASK Dagens Tal Generator');
  const fonts = await setupFonts(doc);
  const { regular, bold, safe } = fonts;
  const { H, left, right, contentW, col } = geometry();
  const pages = [];

  const text = (page, str, x, y, { font = regular, size = 9, color = INK, align = 'left', w = 0 } = {}) => {
    const s = safe(str);
    let dx = x;
    if (align === 'right') dx = x + w - font.widthOfTextAtSize(s, size);
    page.drawText(s, { x: dx, y, size, font, color });
  };
  const hline = (page, y, x1 = left, x2 = right, color = HAIRLINE, thickness = 0.5) => {
    page.drawLine({ start: { x: x1, y }, end: { x: x2, y }, thickness, color });
  };

  const val = (v) => (v === null || v === undefined ? '' : String(v));
  const dateText = data.dateText || '';
  const weekday = weekdayFor(dateText);
  const manual = data.manual || {};
  const totals = data.totals || {};
  const conferences = data.conferences || [];

  const { g, rows } = planFit(conferences, fonts);
  const L = topLayout(g, H);

  // ---- Header ----------------------------------------------------------------
  let page = doc.addPage(A4_LANDSCAPE);
  pages.push(page);
  text(page, 'Dagens tal', left, L.titleBase, { font: bold, size: g.titleSize });
  text(page, dateText, left, L.titleBase, { font: bold, size: g.dateSize, align: 'right', w: contentW });
  if (weekday) {
    const dateW = bold.widthOfTextAtSize(safe(dateText), g.dateSize);
    text(page, weekday, left, L.titleBase, { size: g.dateSize - 1.5, color: MUTED, align: 'right', w: contentW - dateW - 6 });
  }
  hline(page, L.divider, left, right, RULE, 0.75);

  // ---- Daily figures: three groups on one aligned band ------------------------
  const groupGap = 22;
  const cellW = (contentW - groupGap * 2) / 8;
  const groups = [
    { title: 'Afrejser & Ankomster', size: g.valueSize, cells: [
      ['Afrejser', manual.afrejser], ['Ankomster', manual.ankomster], ['OOS', manual.oos], ['OOO', manual.ooo],
    ] },
    { title: 'Belægning i dag', size: g.valueSize, cells: [
      ['Ledige værelser', manual.ledige], ['Belægnings %', manual.belaegning],
    ] },
    { title: 'Gæster', size: g.guestSize, cells: [
      ['Antal pax inh. total', totals.paxInhouse], ['Blivere (pax)', totals.blivere],
    ] },
  ];
  let gx = left;
  for (const group of groups) {
    const gw = cellW * group.cells.length;
    text(page, group.title, gx, L.groupBase, { font: bold, size: g.groupSize });
    hline(page, L.groupRule, gx, gx + gw, HAIRLINE, 0.5);
    group.cells.forEach(([label, value], i) => {
      const cx = gx + i * cellW;
      text(page, label, cx, L.labelBase, { size: g.labelSize, color: MUTED });
      text(page, val(value), cx, L.valueBase, { font: bold, size: group.size });
    });
    gx += gw + groupGap;
  }

  // ---- Conference schedule ----------------------------------------------------
  let y;
  const drawTableHeader = (top) => {
    const thBase = top - g.thPad - g.thSize * 0.75;
    text(page, 'Conference', col.conference.x, thBase, { font: bold, size: g.thSize });
    text(page, 'Time', col.time.x, thBase, { font: bold, size: g.thSize });
    text(page, 'Function Rooms', col.rooms.x, thBase, { font: bold, size: g.thSize });
    text(page, 'Pax', col.pax.x, thBase, { font: bold, size: g.thSize, align: 'right', w: col.pax.w });
    const rule = thBase - g.thPad - g.thSize * 0.25;
    hline(page, rule, left, right, RULE, 0.75);
    return rule;
  };

  // Fallback only: the floor level could not hold every row on one page.
  const startContinuationPage = () => {
    page = doc.addPage(A4_LANDSCAPE);
    pages.push(page);
    const base = H - MARGIN_TOP - g.titleSize * 0.6;
    text(page, 'Dagens tal', left, base, { font: bold, size: g.titleSize * 0.75 });
    text(page, `${dateText} (fortsat)`, left, base, { size: g.dateSize - 1, color: MUTED, align: 'right', w: contentW });
    hline(page, base - 7, left, right, RULE, 0.75);
    y = drawTableHeader(base - 7 - g.afterHeader * 0.6);
  };

  y = drawTableHeader(L.tableTop);

  if (conferences.length === 0) {
    text(page, 'Ingen konferencer.', col.conference.x, y - g.padY - g.bodySize * 1.5, { size: g.bodySize, color: MUTED });
  }

  let rowsOnPage = 0;
  conferences.forEach((c, i) => {
    const m = rows[i];
    if (y - m.height < TABLE_LIMIT && rowsOnPage > 0) {
      hline(page, y, left, right, RULE, 0.5);
      startContinuationPage();
      rowsOnPage = 0;
    }
    rowsOnPage += 1;

    const base = y - g.padY - m.first;
    m.nameLines.forEach((l, k) => text(page, l, col.conference.x, base - k * g.nameSize * g.lead, { font: bold, size: g.nameSize }));
    m.timeLines.forEach((l, k) => text(page, l, col.time.x, base - k * g.timeSize * g.lead, { size: g.timeSize, color: MUTED }));
    m.roomLines.forEach((l, k) => text(page, l, col.rooms.x, base - k * g.bodySize * g.lead, { size: g.bodySize }));
    text(page, c.pax, col.pax.x, base, { font: bold, size: g.bodySize, align: 'right', w: col.pax.w });

    y -= m.height;
    if (i < conferences.length - 1) hline(page, y, left, right, HAIRLINE, 0.5);
  });
  if (conferences.length) hline(page, y, left, right, RULE, 0.5);

  // ---- Footer on every page ---------------------------------------------------
  pages.forEach((p, i) => {
    text(p, `Dagens tal · ${dateText}`, left, FOOTER_BASELINE, { size: 7, color: MUTED });
    text(p, `Side ${i + 1} af ${pages.length}`, left, FOOTER_BASELINE, { size: 7, color: MUTED, align: 'right', w: contentW });
  });

  return doc.save();
}
