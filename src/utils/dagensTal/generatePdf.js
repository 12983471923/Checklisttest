// Builds the Dagens Tal PDF locally with pdf-lib (A4 landscape, vector text).
// Layout follows the Excel form: title + date, three summary groups, then the
// Conference / Room / Pax table, which continues onto further pages if needed.

import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';

export const A4_LANDSCAPE = [841.89, 595.28];

// Palette: charcoal type on white, light grey panels, a restrained red accent.
const INK = rgb(0.13, 0.13, 0.14);
const MUTED = rgb(0.42, 0.42, 0.45);
const HAIRLINE = rgb(0.88, 0.88, 0.9);
const PANEL = rgb(0.962, 0.962, 0.968);
const HEADER_BAND = rgb(0.935, 0.935, 0.942);
const ACCENT = rgb(0.784, 0.063, 0.18);

const MARGIN_X = 40;
const MARGIN_TOP = 34;
const MARGIN_BOTTOM = 40;
const COLS = { conference: 0.42, room: 0.46, pax: 0.12 };
const CELL_PAD = 12;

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
  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const safe = makeSafe(regular);

  const [W, H] = A4_LANDSCAPE;
  const left = MARGIN_X;
  const right = W - MARGIN_X;
  const contentW = right - left;
  const pages = [];

  const width = (str, font, size) => font.widthOfTextAtSize(safe(str), size);
  const text = (page, str, x, y, { font = regular, size = 10, color = INK, align = 'left', w = 0 } = {}) => {
    const s = safe(str);
    let dx = x;
    if (align === 'right') dx = x + w - font.widthOfTextAtSize(s, size);
    page.drawText(s, { x: dx, y, size, font, color });
  };
  const hline = (page, y, x1 = left, x2 = right, color = HAIRLINE, thickness = 0.6) => {
    page.drawLine({ start: { x: x1, y }, end: { x: x2, y }, thickness, color });
  };
  const rect = (page, x, y, w, h, color) => page.drawRectangle({ x, y, width: w, height: h, color });

  const val = (v) => (v === null || v === undefined ? '' : String(v));
  const dateText = data.dateText || '';
  const weekday = weekdayFor(dateText);

  // ---- Page 1 header -------------------------------------------------------
  let page = doc.addPage(A4_LANDSCAPE);
  pages.push(page);
  let y = H - MARGIN_TOP;

  rect(page, left, y - 3, 34, 3, ACCENT);
  y -= 34;
  text(page, 'Dagens tal', left, y, { font: bold, size: 28 });

  // Date block, right aligned: small label, prominent date, weekday.
  text(page, 'Dato', right - 200, y + 24, { size: 9, color: MUTED, align: 'right', w: 200 });
  text(page, dateText, right - 260, y, { font: bold, size: 24, align: 'right', w: 260 });
  if (weekday) {
    const dateW = width(dateText, bold, 24);
    text(page, weekday, right - dateW - 10 - width(weekday, regular, 10), y + 1, { size: 10, color: MUTED });
  }
  y -= 16;
  hline(page, y, left, right, INK, 0.9);

  // ---- Summary groups ------------------------------------------------------
  const gap = 14;
  const panelW = (contentW - gap * 2) / 3;
  const panelH = 124;
  const panelTop = y - 16;
  const panelBottom = panelTop - panelH;
  const pad = 16;

  const panelTitle = (x, title) => {
    rect(page, x + pad, panelTop - pad - 9, 2, 9, ACCENT);
    text(page, title, x + pad + 8, panelTop - pad - 8, { font: bold, size: 10 });
  };

  // 1. Afrejser & Ankomster — label/value list.
  {
    const x = left;
    rect(page, x, panelBottom, panelW, panelH, PANEL);
    panelTitle(x, 'Afrejser & Ankomster');
    const rows = [
      ['Afrejser', val(data.manual.afrejser)],
      ['Ankomster', val(data.manual.ankomster)],
      ['OOS', val(data.manual.oos)],
      ['OOO', val(data.manual.ooo)],
    ];
    const rowH = 20;
    let ry = panelTop - pad - 22;
    rows.forEach(([label, value], i) => {
      ry -= rowH;
      text(page, label, x + pad, ry + 6, { size: 10.5 });
      text(page, value, x + pad, ry + 5.5, { font: bold, size: 12.5, align: 'right', w: panelW - pad * 2 });
      if (i < rows.length - 1) hline(page, ry, x + pad, x + panelW - pad, HAIRLINE, 0.5);
    });
  }

  // 2 & 3. Stat panels — two figures side by side.
  const statPanel = (x, title, stats, valueSize, emphasise) => {
    rect(page, x, panelBottom, panelW, panelH, PANEL);
    if (emphasise) rect(page, x, panelBottom, 2.5, panelH, ACCENT);
    panelTitle(x, title);
    const innerW = panelW - pad * 2;
    const colW = (innerW - 16) / 2;
    stats.forEach(([label, value], i) => {
      const sx = x + pad + i * (colW + 16);
      if (i > 0) page.drawLine({ start: { x: sx - 8, y: panelBottom + pad }, end: { x: sx - 8, y: panelTop - pad - 26 }, thickness: 0.5, color: HAIRLINE });
      const labelLines = wrap(safe(label), regular, 10, colW);
      let ly = panelTop - pad - 40;
      labelLines.forEach((l) => { text(page, l, sx, ly, { size: 10, color: MUTED }); ly -= 12; });
      text(page, value, sx, panelBottom + pad + 6, { font: bold, size: valueSize });
    });
  };
  statPanel(left + panelW + gap, 'Belægning i dag', [
    ['Ledige værelser', val(data.manual.ledige)],
    ['Belægnings %', val(data.manual.belaegning)],
  ], 24, false);
  statPanel(left + (panelW + gap) * 2, 'Gæster', [
    ['Antal pax inh. total', val(data.totals.paxInhouse)],
    ['Blivere (pax)', val(data.totals.blivere)],
  ], 30, true);

  y = panelBottom - 22;

  // ---- Conference table ----------------------------------------------------
  const colX = {
    conference: left + CELL_PAD,
    room: left + contentW * COLS.conference,
    pax: left + contentW * (COLS.conference + COLS.room),
  };
  const colW = {
    conference: contentW * COLS.conference - CELL_PAD - 18,
    room: contentW * COLS.room - 18,
    pax: contentW * COLS.pax - CELL_PAD,
  };
  const HEADER_H = 24;
  const footerTop = MARGIN_BOTTOM;

  const drawTableHeader = () => {
    rect(page, left, y - HEADER_H, contentW, HEADER_H, HEADER_BAND);
    const ty = y - HEADER_H + 8.5;
    text(page, 'Conference', colX.conference, ty, { font: bold, size: 9.5 });
    text(page, 'Room', colX.room, ty, { font: bold, size: 9.5 });
    text(page, 'Pax', colX.pax, ty, { font: bold, size: 9.5, align: 'right', w: colW.pax });
    y -= HEADER_H;
  };

  // Row metrics at a given scale; scale > 1 spreads a short list over the page.
  const metrics = (c, s) => {
    const nameSize = 12.5 * s;
    const timeSize = 10 * s;
    const roomSize = 11 * s;
    const paxSize = 15 * s;
    const lead = 1.25;
    const padY = 10 * s;
    const nameLines = wrap(safe(c.name), bold, nameSize, colW.conference);
    const roomLines = wrap(safe(c.rooms), regular, roomSize, colW.room);
    const leftH = nameLines.length * nameSize * lead + (c.time ? timeSize * lead + 2 : 0);
    const rightH = roomLines.length * roomSize * lead;
    const height = Math.max(leftH, rightH, paxSize) + padY * 2;
    return { nameSize, timeSize, roomSize, paxSize, lead, padY, nameLines, roomLines, height };
  };

  const conferences = data.conferences || [];
  const firstPageSpace = y - HEADER_H - footerTop - 8;
  let scale = 1;
  for (const s of [1.3, 1.2, 1.1]) {
    const total = conferences.reduce((sum, c) => sum + metrics(c, s).height, 0);
    if (conferences.length && total <= firstPageSpace) { scale = s; break; }
  }

  let freshPage = false; // true right after a continuation page starts
  const startContinuationPage = () => {
    freshPage = true;
    page = doc.addPage(A4_LANDSCAPE);
    pages.push(page);
    y = H - MARGIN_TOP;
    rect(page, left, y - 3, 34, 3, ACCENT);
    y -= 22;
    text(page, 'Dagens tal', left, y, { font: bold, size: 15 });
    text(page, `${dateText} (fortsat)`, right - 300, y, { size: 11, color: MUTED, align: 'right', w: 300 });
    y -= 10;
    hline(page, y, left, right, INK, 0.9);
    y -= 14;
    drawTableHeader();
  };

  drawTableHeader();

  if (conferences.length === 0) {
    y -= 24;
    text(page, 'Ingen konferencer.', colX.conference, y, { size: 11, color: MUTED });
  }

  conferences.forEach((c) => {
    const m = metrics(c, scale);
    if (y - m.height < footerTop + 8 && !freshPage) startContinuationPage();
    freshPage = false;

    const top = y - m.padY;
    // Conference name + time underneath
    let ny = top - m.nameSize * 0.8;
    m.nameLines.forEach((l) => { text(page, l, colX.conference, ny, { font: bold, size: m.nameSize }); ny -= m.nameSize * m.lead; });
    if (c.time) text(page, c.time, colX.conference, ny + 1, { size: m.timeSize, color: MUTED });
    // Rooms, aligned with the first line of the name
    let ry = top - m.nameSize * 0.8;
    m.roomLines.forEach((l) => { text(page, l, colX.room, ry, { size: m.roomSize }); ry -= m.roomSize * m.lead; });
    // Pax, right aligned on the name baseline
    text(page, c.pax, colX.pax, top - m.nameSize * 0.8 - (m.paxSize - m.nameSize) * 0.15, {
      font: bold, size: m.paxSize, align: 'right', w: colW.pax,
    });

    y -= m.height;
    hline(page, y, left, right, HAIRLINE, 0.6);
  });

  // ---- Footer on every page -----------------------------------------------
  pages.forEach((p, i) => {
    const fy = MARGIN_BOTTOM - 16;
    p.drawLine({ start: { x: left, y: fy + 11 }, end: { x: right, y: fy + 11 }, thickness: 0.5, color: HAIRLINE });
    text(p, `Dagens tal · ${dateText}`, left, fy, { size: 8, color: MUTED });
    text(p, `Side ${i + 1} af ${pages.length}`, left, fy, { size: 8, color: MUTED, align: 'right', w: contentW });
  });

  return doc.save();
}
