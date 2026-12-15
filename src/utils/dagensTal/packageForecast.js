// Parser for the Opera Cloud "Package Forecast - Summary" report.
//
// Layout (verified on test-fixtures/Package Forecast.PDF):
//   a two-line column header ("Rooms"/"Occ.", "Adults"/"in Hse.", ...), then one
//   row per date starting with DD.MM.YY + weekday, numbers RIGHT-aligned under
//   their header, closing with a "Totals" row. The print date/time in the top
//   right corner is page chrome and is never read as a data row.

import { groupLines, norm, isInteger, toInteger, buildColumns } from './pdfText.js';
import { parseOperaShortDate, addDaysIso, formatDanishDate } from './dates.js';

const LABELS = {
  date: 'date',
  'rooms occ.': 'roomsOcc',
  'adults in hse.': 'adults',
  'children in hse.': 'children',
  'arr. prs.': 'arrPrs',
  'dep. prs.': 'depPrs',
  'arr. rms.': 'arrRms',
  'dep. rms.': 'depRms',
  bre: 'bre',
  total: 'total',
};
const NUMERIC = new Set(['roomsOcc', 'adults', 'children', 'arrPrs', 'depPrs', 'arrRms', 'depRms', 'bre', 'total']);

/** Merges the two stacked header lines into labelled header items. */
function combineHeader(line1, line2) {
  return line1.items.map((top) => {
    const topCenter = top.x + top.w / 2;
    const below = line2
      ? line2.items.find((b) => b.x <= topCenter + 4 && b.x + b.w >= topCenter - 4)
      : null;
    if (!below) return { ...top };
    const x = Math.min(top.x, below.x);
    const right = Math.max(top.x + top.w, below.x + below.w);
    return { str: `${top.str} ${below.str}`, x, w: right - x };
  });
}

export function parsePackageForecast({ pages }) {
  const result = { ok: false, errors: [], warnings: [], rows: {}, rowOrder: [], fromDate: null, toDate: null };
  const allText = pages.flatMap((p) => p.items.map((i) => i.str)).join(' ');

  if (!pages.some((p) => p.items.length > 0)) {
    result.errors.push('No text could be read from this PDF. It may be a scanned image — please export the report from Opera Cloud again as a PDF.');
    return result;
  }
  if (!/package forecast/i.test(allText)) {
    result.errors.push('This does not look like a Package Forecast report (the title "Package Forecast" was not found). Check that the right file was uploaded.');
    return result;
  }

  const range = /From Date\s+(\d{2}\.\d{2}\.\d{2})\s+To Date\s+(\d{2}\.\d{2}\.\d{2})/i.exec(allText);
  if (range) {
    result.fromDate = parseOperaShortDate(range[1]);
    result.toDate = parseOperaShortDate(range[2]);
  }

  for (const page of pages) {
    const lines = groupLines(page.items);
    const headerIdx = lines.findIndex((l) => {
      const words = l.items.map((i) => norm(i.str));
      return words.includes('adults') && words.includes('children') && words.includes('date');
    });
    if (headerIdx === -1) continue;
    const next = lines[headerIdx + 1];
    const secondLine = next && next.y - lines[headerIdx].y < 16 ? next : null;
    const columns = buildColumns(combineHeader(lines[headerIdx], secondLine), LABELS, NUMERIC);
    const keys = new Set(columns.map((c) => c.key));
    if (!keys.has('adults') || !keys.has('children') || !keys.has('date')) {
      result.errors.push(`Page ${page.page}: could not identify the "Adults in Hse." / "Children in Hse." columns.`);
      continue;
    }
    const dateCol = columns.find((c) => c.key === 'date');
    const startIdx = secondLine ? headerIdx + 2 : headerIdx + 1;

    for (const line of lines.slice(startIdx)) {
      const first = line.items[0];
      if (/^totals?$/i.test(first.str)) break;
      const iso = parseOperaShortDate(first.str);
      if (!iso || first.x > dateCol.x + 20) continue;

      const row = { date: iso, page: page.page, values: {}, warnings: [] };
      for (const item of line.items.slice(1)) {
        if (!isInteger(item.str)) continue; // weekday name
        const right = item.x + item.w;
        let best = null;
        for (const col of columns) {
          if (!col.rightAligned) continue;
          const dist = Math.abs(right - col.right);
          if (dist <= 7 && (!best || dist < best.dist)) best = { col, dist };
        }
        if (!best) {
          row.warnings.push(`Value "${item.str}" could not be matched to a column.`);
        } else if (row.values[best.col.key] !== undefined) {
          row.warnings.push(`Two values found for ${best.col.label}.`);
        } else {
          row.values[best.col.key] = toInteger(item.str);
        }
      }
      if (result.rows[iso]) {
        result.warnings.push(`Date ${formatDanishDate(iso)} appears more than once; the first row is used.`);
        continue;
      }
      result.rows[iso] = row;
      result.rowOrder.push(iso);
    }
  }

  if (result.rowOrder.length === 0 && result.errors.length === 0) {
    result.errors.push('No date rows were found in the Package Forecast table.');
  }
  result.ok = result.errors.length === 0;
  return result;
}

/**
 * Adults in Hse. + Children in Hse. for one date. BRE, Total, arrivals and
 * departures are deliberately never used.
 */
export function guestTotalForDate(parsed, iso) {
  const out = { date: iso, adults: null, children: null, total: null, error: null, warnings: [] };
  const row = parsed?.rows?.[iso];
  if (!row) {
    out.error = `The Package Forecast has no row for ${formatDanishDate(iso)}.`;
    return out;
  }
  out.warnings = [...row.warnings];
  out.adults = Number.isInteger(row.values.adults) ? row.values.adults : null;
  out.children = Number.isInteger(row.values.children) ? row.values.children : null;
  if (out.adults === null || out.children === null) {
    const missing = [out.adults === null && 'Adults in Hse.', out.children === null && 'Children in Hse.'].filter(Boolean).join(' and ');
    out.error = `${missing} is missing for ${formatDanishDate(iso)} — the total was not calculated.`;
    return out;
  }
  out.total = out.adults + out.children;
  return out;
}

/**
 * Guest totals for a selected Dagens Tal date:
 *   Antal pax inh. total = the PREVIOUS calendar day's row
 *   Blivere (pax)        = the SELECTED date's row
 */
export function forecastSummary(parsed, dagensTalIso) {
  const previousIso = addDaysIso(dagensTalIso, -1);
  return {
    paxInhouse: guestTotalForDate(parsed, previousIso),
    blivere: guestTotalForDate(parsed, dagensTalIso),
  };
}
