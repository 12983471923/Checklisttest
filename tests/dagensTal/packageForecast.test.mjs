import test from 'node:test';
import assert from 'node:assert/strict';
import { loadFixture, slice } from './helpers.mjs';
import { parsePackageForecast, guestTotalForDate, forecastSummary } from '../../src/utils/dagensTal/packageForecast.js';
import { addDaysIso, formatDanishDate, parseIsoDate } from '../../src/utils/dagensTal/dates.js';

const fixture = await loadFixture('Package Forecast.PDF');
const parsed = parsePackageForecast(fixture);

test('fixture parses without errors and reads every date row (not the print timestamp)', () => {
  assert.equal(parsed.ok, true, parsed.errors.join('; '));
  assert.equal(parsed.rowOrder.length, 8);
  assert.equal(parsed.rowOrder[0], '2026-12-15');
  assert.equal(parsed.rowOrder.at(-1), '2026-12-22');
  assert.equal(parsed.fromDate, '2026-12-15');
  assert.equal(parsed.toDate, '2026-12-22');
});

test('Antal pax inh. total for 15.12.2026 = 171 adults + 6 children = 177', () => {
  const r = guestTotalForDate(parsed, '2026-12-15');
  assert.equal(r.adults, 171);
  assert.equal(r.children, 6);
  assert.equal(r.total, 177);
  assert.equal(r.error, null);
});

test('Blivere (pax) for 16.12.2026 = 198 adults + 11 children = 209', () => {
  const r = guestTotalForDate(parsed, '2026-12-16');
  assert.equal(r.adults, 198);
  assert.equal(r.children, 11);
  assert.equal(r.total, 209);
});

test('summary: Antal pax inh. total = previous day, Blivere (pax) = selected date', () => {
  const s = forecastSummary(parsed, '2026-12-16');
  assert.equal(s.paxInhouse.date, '2026-12-15');
  assert.equal(s.paxInhouse.total, 177);
  assert.equal(s.blivere.date, '2026-12-16');
  assert.equal(s.blivere.total, 209);
});

test('BRE, Total, arrivals and departures are not used', () => {
  const row = parsed.rows['2026-12-15'].values;
  assert.equal(row.bre, 132);
  assert.equal(row.total, 132);
  assert.equal(row.arrPrs, 80);
  assert.equal(row.depPrs, 93);
  assert.notEqual(guestTotalForDate(parsed, '2026-12-15').total, row.total);
});

test('year change: selected 01.01.2027 -> Antal pax inh. total from 31.12.2026', () => {
  assert.equal(addDaysIso('2026-12-31', 1), '2027-01-01');
  assert.equal(addDaysIso('2027-01-01', -1), '2026-12-31');
  // The fixture ends 22.12.26: relabel its last two real rows (21.12 / 22.12) as 31.12.26 / 01.01.27.
  const page = fixture.pages[0];
  const items = slice(page.items, 0, 600, 0, (i) => (i.x < 40 ? ({ '21.12.26': '31.12.26', '22.12.26': '01.01.27' }[i.str] ?? i.str) : i.str));
  const yearEnd = parsePackageForecast({ pages: [{ ...page, items }] });
  const s = forecastSummary(yearEnd, '2027-01-01');
  assert.equal(s.paxInhouse.date, '2026-12-31');
  assert.equal(s.paxInhouse.total, 176 + 24);
  assert.equal(s.blivere.date, '2027-01-01');
  assert.equal(s.blivere.total, 139 + 15);
});

test('month change and leap years', () => {
  assert.equal(addDaysIso('2026-11-30', 1), '2026-12-01');
  assert.equal(addDaysIso('2026-12-01', -1), '2026-11-30');
  assert.equal(addDaysIso('2028-03-01', -1), '2028-02-29');
  assert.equal(addDaysIso('2027-03-01', -1), '2027-02-28');
  assert.equal(addDaysIso('2028-02-28', 1), '2028-02-29');
  assert.equal(addDaysIso('2027-02-28', 1), '2027-03-01');
  assert.equal(parseIsoDate('2026-02-30'), null);
  assert.equal(formatDanishDate('2026-12-15'), '15.12.2026');
});

test('missing date gives an error, never another day\'s data', () => {
  // Selected 15.12: previous day 14.12 is not in the report.
  const s = forecastSummary(parsed, '2026-12-15');
  assert.equal(s.paxInhouse.total, null);
  assert.match(s.paxInhouse.error, /no row for 14\.12\.2026/);
  assert.equal(s.blivere.total, 177); // 15.12 exists

  // Selected 23.12: the selected date itself is past the end of the report.
  const end = forecastSummary(parsed, '2026-12-23');
  assert.equal(end.blivere.total, null);
  assert.match(end.blivere.error, /23\.12\.2026/);
  assert.equal(end.paxInhouse.total, 139 + 15); // 22.12
});

test('missing children value -> warning, no total', () => {
  const copy = structuredClone(parsed);
  delete copy.rows['2026-12-15'].values.children;
  const r = guestTotalForDate(copy, '2026-12-15');
  assert.equal(r.total, null);
  assert.match(r.error, /Children in Hse\. is missing/);
});

test('wrong report type is rejected', () => {
  const r = parsePackageForecast({ pages: [{ page: 1, width: 800, height: 600, items: [{ str: 'Event List Detailed', x: 10, y: 10, w: 80 }] }] });
  assert.equal(r.ok, false);
  assert.match(r.errors[0], /does not look like a Package Forecast/);
});

test('empty (scanned) PDF is reported as unreadable', () => {
  const r = parsePackageForecast({ pages: [{ page: 1, width: 800, height: 600, items: [] }] });
  assert.equal(r.ok, false);
  assert.match(r.errors[0], /scanned/);
});
