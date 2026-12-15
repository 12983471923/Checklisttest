// Authoritative date mapping, end to end, using REAL Opera Cloud PDFs only.
// Selected Dagens Tal date 17.12.2026:
//   heading 17.12.2026 · Antal pax inh. total 16.12 (previous day)
//   Blivere (pax) 17.12 (selected) · conferences 17.12 (selected)
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadFixture, loadBytes } from './helpers.mjs';
import { addDaysIso, formatDanishDate } from '../../src/utils/dagensTal/dates.js';
import { parsePackageForecast, forecastSummary } from '../../src/utils/dagensTal/packageForecast.js';
import { parseEventList, blocksForDate } from '../../src/utils/dagensTal/eventList.js';
import { conferenceFromBlock, conferenceRowsForPdf } from '../../src/utils/dagensTal/conference.js';
import { generateDagensTalPdf } from '../../src/utils/dagensTal/generatePdf.js';

const forecast = parsePackageForecast(await loadFixture('Package Forecast.PDF'));
const events15 = parseEventList(await loadFixture('event.PDF'));     // real, 15.12.2026
const events17 = parseEventList(await loadFixture('event 17.PDF'));  // real, 17.12.2026

const SELECTED = '2026-12-17';

test('selected 17.12.2026 -> previous day 16.12.2026', () => {
  assert.equal(addDaysIso(SELECTED, -1), '2026-12-16');
  assert.equal(formatDanishDate(SELECTED), '17.12.2026');
});

test('Antal pax inh. total reads 16.12.2026 (previous day): 198 + 11 = 209', () => {
  const s = forecastSummary(forecast, SELECTED);
  assert.equal(s.paxInhouse.date, '2026-12-16');
  assert.deepEqual([s.paxInhouse.adults, s.paxInhouse.children, s.paxInhouse.total], [198, 11, 209]);
});

test('Blivere (pax) reads 17.12.2026 (selected date): 164 + 7 = 171', () => {
  // Note: the real Package Forecast row for 17.12.26 is 164 adults + 7 children.
  const s = forecastSummary(forecast, SELECTED);
  assert.equal(s.blivere.date, '2026-12-17');
  assert.deepEqual([s.blivere.adults, s.blivere.children, s.blivere.total], [164, 7, 171]);
});

test('conferences read 17.12.2026 (selected date), never the previous or following day', () => {
  const sel = blocksForDate(events17, SELECTED);
  assert.equal(sel.error, null);
  assert.deepEqual(sel.blocks.map((b) => b.businessBlockName), ['Banedanmark SGM', 'Dansk Industri', 'Rigspolitiet']);
  assert.ok(blocksForDate(events17, addDaysIso(SELECTED, -1)).error);
  assert.ok(blocksForDate(events17, addDaysIso(SELECTED, 1)).error);
  // A 15.12 list is not used for 17.12.
  assert.match(blocksForDate(events15, SELECTED).error, /does not contain 17\.12\.2026/);
});

test('generated PDF for 17.12.2026: heading 17.12, 209 from 16.12, 171 from 17.12, 17.12 conferences', async () => {
  const s = forecastSummary(forecast, SELECTED);
  const bytes = await generateDagensTalPdf({
    dateText: formatDanishDate(SELECTED),
    manual: {},
    totals: { paxInhouse: s.paxInhouse.total, blivere: s.blivere.total },
    conferences: conferenceRowsForPdf(blocksForDate(events17, SELECTED).blocks.map(conferenceFromBlock)),
  });
  const { pages } = await loadBytes(bytes);
  const items = pages[0].items;
  const text = items.map((i) => i.str).join(' ');

  const headerDates = items.filter((i) => i.y < 90 && /^\d{2}\.\d{2}\.\d{4}$/.test(i.str)).map((i) => i.str);
  assert.deepEqual([...new Set(headerDates)], ['17.12.2026']);
  assert.ok(!text.includes('16.12.2026'), 'previous day must not appear as a date in the report');
  assert.ok(text.includes('torsdag'), 'weekday of 17.12.2026');

  // Figures in the Gæster group, read by position (value directly below its label).
  const value = (label) => {
    const l = items.find((i) => i.str === label);
    return items.filter((i) => Math.abs(i.x - l.x) < 2 && i.y > l.y + 4 && i.y < l.y + 30).map((i) => i.str)[0];
  };
  assert.equal(value('Antal pax inh. total'), '209');
  assert.equal(value('Blivere (pax)'), '171');
  for (const name of ['Banedanmark SGM', 'Dansk Industri', 'Rigspolitiet']) assert.ok(text.includes(name), name);
});
