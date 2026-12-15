// Date helpers for Dagens Tal. All calculations use UTC calendar dates so the
// local timezone / DST can never shift a day. The reporting date is always the
// one the user selects — never the computer's current date.

const pad = (n) => String(n).padStart(2, '0');

/** "2026-12-15" -> { y: 2026, m: 12, d: 15 } or null if invalid. */
export function parseIsoDate(iso) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || '').trim());
  if (!match) return null;
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  return { y, m, d };
}

export function toIso({ y, m, d }) {
  return `${y}-${pad(m)}-${pad(d)}`;
}

/** Adds whole days, handling month and year changes. Returns ISO string or null. */
export function addDaysIso(iso, days) {
  const p = parseIsoDate(iso);
  if (!p) return null;
  const dt = new Date(Date.UTC(p.y, p.m - 1, p.d + days));
  return toIso({ y: dt.getUTCFullYear(), m: dt.getUTCMonth() + 1, d: dt.getUTCDate() });
}

/** "2026-12-15" -> "15.12.2026" */
export function formatDanishDate(iso) {
  const p = parseIsoDate(iso);
  return p ? `${pad(p.d)}.${pad(p.m)}.${p.y}` : '';
}

/** Opera short date "15.12.26" (DD.MM.YY) -> "2026-12-15" or null. */
export function parseOperaShortDate(text) {
  const match = /^(\d{2})\.(\d{2})\.(\d{2}|\d{4})$/.exec(String(text || '').trim());
  if (!match) return null;
  const year = match[3].length === 2 ? 2000 + Number(match[3]) : Number(match[3]);
  const iso = `${year}-${match[2]}-${match[1]}`;
  return parseIsoDate(iso) ? iso : null;
}

const MONTHS = {
  january: 1, february: 2, march: 3, april: 4, may: 5, june: 6, july: 7,
  august: 8, september: 9, october: 10, november: 11, december: 12,
  januar: 1, februar: 2, marts: 3, maj: 5, juni: 6, juli: 7,
  oktober: 10,
};

/** Opera long date heading "15th December 2026" -> "2026-12-15" or null. */
export function parseOperaLongDate(text) {
  const match = /^(\d{1,2})(?:st|nd|rd|th|\.)?\s+([A-Za-zæøåÆØÅ]+)\s+(\d{4})$/.exec(String(text || '').trim());
  if (!match) return null;
  const month = MONTHS[match[2].toLowerCase()];
  if (!month) return null;
  const iso = `${match[3]}-${pad(month)}-${pad(Number(match[1]))}`;
  return parseIsoDate(iso) ? iso : null;
}
