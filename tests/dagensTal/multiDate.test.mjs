// Multi-date Event List support.
//
// SYNTHETIC FIXTURES: no genuine multi-date Opera Cloud Event List is available
// yet. These tests assemble multi-date / multi-page reports from the text
// positions of the REAL single-date exports (event.PDF = 15.12, event 17.PDF
// = 17.12) by relabelling date headings and moving rows between pages.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadFixture, slice } from './helpers.mjs';
import { parseEventList, blocksForDate } from '../../src/utils/dagensTal/eventList.js';
import { conferenceFromBlock, deriveConference, setOverride, manualConference } from '../../src/utils/dagensTal/conference.js';
import { createReviewSession, selectReviewDate, editReviewList, resetReviewDate } from '../../src/utils/dagensTal/reviewSession.js';
import { parseOperaLongDate } from '../../src/utils/dagensTal/dates.js';

const p15 = (await loadFixture('event.PDF')).pages[0];
const p17 = (await loadFixture('event 17.PDF')).pages[0];

const relabel = (page, map, extra = []) => ({
  ...page,
  items: [...slice(page.items, 0, 600, 0, (i) => map[i.str] ?? i.str), ...extra],
});
const filterSwap = (from, to) => (i) => (i.str.startsWith('Date: ') ? i.str.replace(from, to) : i.str);
const names = (blocks) => blocks.map((b) => b.businessBlockName);

// 3-page list covering 15.12–17.12: page 1 real 15.12, page 2 = the 17.12 page relabelled 16.12, page 3 real 17.12.
const threeDay = parseEventList({
  pages: [
    { ...p15, page: 1, items: slice(p15.items, 0, 600, 0, filterSwap('15.12.26 To 15.12.26', '15.12.26 To 17.12.26')) },
    { ...relabel(p17, { '17th December 2026': '16th December 2026' }), page: 2 },
    { ...p17, page: 3 },
  ],
});

test('synthetic multi-date: one upload, every date filtered separately', () => {
  assert.equal(threeDay.ok, true, threeDay.errors.join('; '));
  assert.deepEqual(threeDay.dates, ['2026-12-15', '2026-12-16', '2026-12-17']);
  assert.equal(threeDay.warnings.length, 0, threeDay.warnings.join('; '));
  // Same parsed object, different selected dates — no re-parsing / re-upload.
  assert.deepEqual(names(blocksForDate(threeDay, '2026-12-15').blocks), ['Frederiksberg Kommune']);
  assert.deepEqual(names(blocksForDate(threeDay, '2026-12-16').blocks), ['Banedanmark SGM', 'Dansk Industri', 'Rigspolitiet']);
  assert.deepEqual(names(blocksForDate(threeDay, '2026-12-17').blocks), ['Banedanmark SGM', 'Dansk Industri', 'Rigspolitiet']);
  assert.match(blocksForDate(threeDay, '2026-12-18').error, /does not contain 18\.12\.2026\. Dates in the uploaded list: 15\.12\.2026, 16\.12\.2026, 17\.12\.2026/);
});

test('synthetic multi-date: the same business block on two dates is never merged', () => {
  const bane = threeDay.blocks.filter((b) => b.busBlockId === '98240071');
  assert.equal(bane.length, 2);
  assert.deepEqual(bane.map((b) => b.date), ['2026-12-16', '2026-12-17']);
  assert.ok(bane.every((b) => b.events.length === 4), 'each date keeps only its own 4 events');
  for (const b of bane) {
    const d = deriveConference(conferenceFromBlock(b));
    assert.equal(d.fields.pax.value, '8'); // repeated EXP 8 -> 8, not 16 or 32
    assert.equal(d.fields.rooms.value, 'Pauseområde + 105 + Restaurant');
  }
});

test('synthetic: a new date heading in the middle of a page (no repeated label row)', () => {
  const heading = { str: '18th December 2026', x: 32.4, y: 395, w: 80 };
  const p = parseEventList({ pages: [{ ...p17, items: [...p17.items, heading] }] });
  assert.equal(p.warnings.length, 0, p.warnings.join('; '));
  assert.deepEqual(p.dates, ['2026-12-17', '2026-12-18']);
  assert.deepEqual(names(blocksForDate(p, '2026-12-17').blocks), ['Banedanmark SGM', 'Dansk Industri']);
  const r = blocksForDate(p, '2026-12-18').blocks;
  assert.deepEqual(names(r), ['Rigspolitiet']);
  assert.equal(r[0].events.length, 3);
  assert.equal(r[0].accountName, 'Rigspolitiet');
});

test('synthetic: block continuing across a page with a repeated date heading and no column headers', () => {
  const footer = slice(p17.items, 530, 600);
  const chrome = slice(p17.items, 0, 60);
  const page1 = { ...p17, page: 1, items: [...slice(p17.items, 0, 330), ...footer] };
  const page2 = {
    ...p17, page: 2,
    items: [...chrome, ...slice(p17.items, 75, 85, 0), ...slice(p17.items, 335, 390, -235), ...footer],
  };
  const p = parseEventList({ pages: [page1, page2] });
  assert.equal(p.warnings.length, 0, p.warnings.join('; '));
  const di = p.blocks.find((b) => b.businessBlockName === 'Dansk Industri');
  assert.equal(di.events.length, 5);
  assert.deepEqual(di.pages, [1, 2]);
  assert.equal(p.blocks.length, 2);

  // Same without the repeated heading.
  const page2b = { ...page2, items: [...chrome, ...slice(p17.items, 335, 390, -235), ...footer] };
  const q = parseEventList({ pages: [page1, page2b] });
  assert.equal(q.blocks.find((b) => b.businessBlockName === 'Dansk Industri').events.length, 5);
});

test('synthetic: zero-pax ancillary rows on a multi-date list keep rooms but not time', () => {
  // 15.12 page of the 3-day list: Special diets EXP 0 (04:00-23:00).
  const d = deriveConference(conferenceFromBlock(blocksForDate(threeDay, '2026-12-15').blocks[0]));
  assert.equal(d.fields.time.value, '13:00–19:00');
  assert.equal(d.fields.rooms.value, 'Flexi Room + 107 + Pauseområde + Restaurant'); // deduplicated, report order
  assert.equal(d.fields.pax.value, '21');
});

test('synthetic: conflicting EXP stays flagged per date', () => {
  const di = blocksForDate(threeDay, '2026-12-16').blocks.find((b) => b.businessBlockName === 'Dansk Industri');
  const d = deriveConference(conferenceFromBlock(di));
  assert.equal(d.fields.pax.value, '');
  assert.ok(d.issues.some((i) => i.field === 'pax' && /2, 11/.test(i.message)));
});

test('synthetic: missing date heading on a multi-day report -> not assigned to any date, flagged', () => {
  const items = slice(p17.items, 0, 600, 0, filterSwap('17.12.26 To 17.12.26', '14.12.26 To 20.12.26'))
    .filter((i) => i.str !== '17th December 2026');
  const p = parseEventList({ pages: [{ ...p17, items }] });
  assert.deepEqual(p.dates, []);
  assert.ok(p.blocks.every((b) => b.date === null));
  assert.ok(p.blocks.every((b) => b.warnings.some((w) => /not assigned to any date/.test(w))));
  const sel = blocksForDate(p, '2026-12-17');
  assert.equal(sel.blocks.length, 0);
  assert.equal(sel.undated, 3);
});

test('synthetic: missing date heading on a single-day report -> filter date used, flagged', () => {
  const p = parseEventList({ pages: [{ ...p17, items: p17.items.filter((i) => i.str !== '17th December 2026') }] });
  assert.deepEqual(p.dates, ['2026-12-17']);
  assert.ok(p.blocks.every((b) => b.warnings.some((w) => /single-day report filter/.test(w))));
});

test('month and year boundaries in date headings', () => {
  assert.equal(parseOperaLongDate('31st December 2026'), '2026-12-31');
  assert.equal(parseOperaLongDate('1st January 2027'), '2027-01-01');
  assert.equal(parseOperaLongDate('30th November 2026'), '2026-11-30');
  const p = parseEventList({
    pages: [
      { ...relabel(p15, { '15th December 2026': '31st December 2026' }), page: 1 },
      { ...relabel(p17, { '17th December 2026': '1st January 2027' }), page: 2 },
    ],
  });
  assert.deepEqual(names(blocksForDate(p, '2026-12-31').blocks), ['Frederiksberg Kommune']);
  assert.deepEqual(names(blocksForDate(p, '2027-01-01').blocks), ['Banedanmark SGM', 'Dansk Industri', 'Rigspolitiet']);
});

// ------------------------------------------------ manual corrections and date changes
const pick = (date) => blocksForDate(threeDay, date).blocks;

test('date change: corrections stay with their own date and come back when selected again', () => {
  let s = createReviewSession();
  s = selectReviewDate(s, { parsed: threeDay, date: '2026-12-17', blocks: pick('2026-12-17') });
  assert.equal(s.list.length, 3);

  // Correct Pax for Dansk Industri on 17.12 and add a manual card.
  const di = s.list[1];
  s = editReviewList(s, [s.list[0], setOverride(di, 'pax', '11'), s.list[2], manualConference()]);

  // Switch to 16.12: fresh cards from the PDF, nothing carried over.
  s = selectReviewDate(s, { parsed: threeDay, date: '2026-12-16', blocks: pick('2026-12-16') });
  assert.equal(s.list.length, 3);
  assert.equal(s.restored, false);
  assert.ok(s.list.every((c) => c.source === 'pdf' && Object.keys(c.overrides).length === 0));
  assert.deepEqual(Object.keys(s.stash), ['2026-12-17']);

  // Back to 17.12: the corrections are restored and flagged.
  s = selectReviewDate(s, { parsed: threeDay, date: '2026-12-17', blocks: pick('2026-12-17') });
  assert.equal(s.restored, true);
  assert.equal(s.list.length, 4);
  assert.equal(deriveConference(s.list[1]).fields.pax.value, '11');
  assert.equal(deriveConference(s.list[1]).fields.pax.source, 'edited');

  // Reset discards them and rebuilds from the PDF.
  s = resetReviewDate(s, pick('2026-12-17'));
  assert.equal(s.list.length, 3);
  assert.equal(s.restored, false);
  assert.equal(deriveConference(s.list[1]).fields.pax.value, '');
});

test('date change without edits keeps nothing in memory', () => {
  let s = selectReviewDate(createReviewSession(), { parsed: threeDay, date: '2026-12-15', blocks: pick('2026-12-15') });
  s = selectReviewDate(s, { parsed: threeDay, date: '2026-12-16', blocks: pick('2026-12-16') });
  assert.deepEqual(s.stash, {});
});

test('loading a different Event List discards corrections and says so', () => {
  let s = selectReviewDate(createReviewSession(), { parsed: threeDay, date: '2026-12-17', blocks: pick('2026-12-17') });
  s = editReviewList(s, s.list.slice(1));
  const other = parseEventList({ pages: [p17] });
  s = selectReviewDate(s, { parsed: other, date: '2026-12-17', blocks: blocksForDate(other, '2026-12-17').blocks });
  assert.equal(s.discarded, true);
  assert.equal(s.list.length, 3);
  assert.deepEqual(s.stash, {});
});
