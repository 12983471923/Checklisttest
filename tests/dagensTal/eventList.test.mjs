import test from 'node:test';
import assert from 'node:assert/strict';
import { loadFixture, slice } from './helpers.mjs';
import { parseEventList, blocksForDate } from '../../src/utils/dagensTal/eventList.js';
import {
  conferenceFromBlock, deriveConference, setOverride, setEventFlag, manualConference, conferenceRowsForPdf,
} from '../../src/utils/dagensTal/conference.js';
import { addDaysIso } from '../../src/utils/dagensTal/dates.js';

const real = await loadFixture('event.PDF');
const page = real.pages[0];
const I = page.items;

// Vertical bands of the real event.PDF page (top-based y, PDF points).
const CHROME = [0, 60];
const DATE_HEADING = [75, 85];
const BLOCK = [88, 126];        // block header labels + wrapped values
const EVENT_HEADER = [128, 135];
const ROWS = [[140, 157], [160, 176], [180, 196], [199, 215]];
const FOOTER = [530, 600];

const mkPage = (n, items) => ({ page: n, width: page.width, height: 1200, items });
const chrome = () => slice(I, ...CHROME);
const footer = () => slice(I, ...FOOTER, 600);

/** One synthetic business block cloned from the real one, starting at y offset dy. */
function cloneBlock(dy, { account, bbName, busId, expFor = () => null, wrap = null }) {
  const nameSwap = (i) => {
    if (i.str === 'Frederiksberg Kommune') return i.x < 100 ? account : bbName;
    if (i.str === '98310305') return busId;
    return i.str;
  };
  const items = [...slice(I, ...BLOCK, dy, nameSwap), ...slice(I, ...EVENT_HEADER, dy)];
  if (wrap) {
    items.push({ str: wrap, x: 32.4, y: 122 + dy, w: 20 }, { str: wrap, x: 260.2, y: 122 + dy, w: 20 });
  }
  ROWS.forEach(([a, b], r) => {
    items.push(...slice(I, a, b, dy, (i) => {
      const isExp = /^\d+$/.test(i.str) && i.x > 620 && i.x < 645;
      const v = isExp ? expFor(r, i.str) : null;
      return v ?? i.str;
    }));
  });
  return items;
}

// ---------------------------------------------------------------- real fixture
const parsed = parseEventList(real);

test('real fixture: one page, one business block, four event rows', () => {
  assert.equal(parsed.ok, true, parsed.errors.join('; '));
  assert.equal(parsed.pageCount, 1);
  assert.deepEqual(parsed.dates, ['2026-12-15']);
  assert.equal(parsed.blocks.length, 1);
  const b = parsed.blocks[0];
  assert.equal(b.accountName, 'Frederiksberg Kommune');
  assert.equal(b.businessBlockName, 'Frederiksberg Kommune');
  assert.equal(b.blockStatus, 'DEF/DEF');
  assert.equal(b.representedBy, 'Stefan Rasmussen');
  assert.equal(b.busBlockId, '98310305');
  assert.deepEqual(b.events.map((e) => e.name), ['Special diets', 'Conference room', 'Afternoon coffee break', 'Conference dinner']);
  assert.deepEqual(b.events.map((e) => e.status), ['DEF', 'DEF', 'DEF', 'DEF']);
  assert.deepEqual(b.events.map((e) => e.eventId), ['152257521', '152154677', '152154676', '152154675']);
  assert.deepEqual(b.events.map((e) => e.exp), [0, 21, 21, 21]);
  assert.equal(parsed.warnings.length, 0, parsed.warnings.join('; '));
});

test('real fixture: Event Time (not Total Time) is read', () => {
  const conf = parsed.blocks[0].events[1];
  assert.equal(conf.eventTime, '13:00-19:00');
  assert.equal(conf.totalTime, '12:31-19:29');
});

test('real fixture: Doorcard is never read as a function room', () => {
  const e = parsed.blocks[0].events;
  assert.deepEqual(e.map((x) => x.functionRoom), ['Flexi Room', '107', 'Pauseområde', 'Restaurant']);
  assert.ok(e.every((x) => x.doorcard === 'Frederiksberg Parkering'));
});

test('date validation: the 15.12.2026 list matches only a selected date of 15.12.2026', () => {
  const ok = blocksForDate(parsed, '2026-12-15');
  assert.equal(ok.error, null);
  assert.equal(ok.blocks.length, 1);
  const bad = blocksForDate(parsed, '2026-12-16');
  assert.equal(bad.blocks.length, 0);
  assert.match(bad.error, /does not contain 16\.12\.2026\. Dates in the uploaded list: 15\.12\.2026/);
  assert.equal(blocksForDate(parsed, addDaysIso('2026-12-15', -1)).blocks.length, 0);
});

test('conference: name, time (ancillary 04:00-23:00 excluded), unique rooms, pax 21 not 63', () => {
  const conf = conferenceFromBlock(parsed.blocks[0]);
  const { fields, issues } = deriveConference(conf);
  assert.equal(fields.name.value, 'Frederiksberg Kommune');
  assert.equal(fields.time.value, '13:00–19:00');
  assert.equal(fields.rooms.value, 'Flexi Room + 107 + Pauseområde + Restaurant');
  assert.equal(fields.pax.value, '21');
  assert.equal(issues.filter((i) => i.level === 'error').length, 0);
  assert.equal(conf.events[0].countTime, false); // Special diets, EXP 0
});

test('ancillary time can be included manually', () => {
  let conf = conferenceFromBlock(parsed.blocks[0]);
  conf = setEventFlag(conf, conf.events[0].id, 'countTime', true);
  assert.equal(deriveConference(conf).fields.time.value, '04:00–23:00');
});

test('excluding an event removes it from time, rooms and pax', () => {
  let conf = conferenceFromBlock(parsed.blocks[0]);
  conf = setEventFlag(conf, conf.events[3].id, 'included', false); // dinner 18-19, Restaurant
  const { fields } = deriveConference(conf);
  assert.equal(fields.time.value, '13:00–19:00'); // conference room still runs to 19:00
  assert.equal(fields.rooms.value, 'Flexi Room + 107 + Pauseområde');
});

test('editing extracted information keeps the PDF value and marks the field edited', () => {
  let conf = conferenceFromBlock(parsed.blocks[0]);
  conf = setOverride(conf, 'name', 'Frederiksberg Kommune – Ledermøde');
  conf = setOverride(conf, 'pax', '24');
  conf = setOverride(conf, 'time', '12:30-19:00');
  let d = deriveConference(conf);
  assert.equal(d.fields.name.value, 'Frederiksberg Kommune – Ledermøde');
  assert.equal(d.fields.name.source, 'edited');
  assert.equal(d.fields.name.extracted, 'Frederiksberg Kommune');
  assert.equal(d.fields.pax.value, '24');
  assert.equal(d.fields.pax.extracted, '21');
  assert.equal(d.fields.rooms.source, 'pdf');
  assert.equal(conferenceRowsForPdf([conf])[0].time, '12:30–19:00');
  conf = setOverride(conf, 'pax', undefined); // reset to PDF
  d = deriveConference(conf);
  assert.equal(d.fields.pax.value, '21');
  assert.equal(d.fields.pax.source, 'pdf');
});

test('manual conference starts empty and is flagged until filled', () => {
  let conf = manualConference();
  assert.ok(deriveConference(conf).issues.some((i) => i.field === 'name' && i.level === 'error'));
  for (const [f, v] of [['name', 'Walk-in møde'], ['time', '09:00-12:00'], ['rooms', '101'], ['pax', '8']]) conf = setOverride(conf, f, v);
  const d = deriveConference(conf);
  assert.equal(d.issues.length, 0);
  assert.equal(d.fields.name.source, 'manual');
});

test('missing event data: row without Event Time is kept and flagged', () => {
  const items = I.filter((i) => !(i.str === '13:00-19:00' && i.x < 350));
  const p = parseEventList({ pages: [{ ...page, items }] });
  const ev = p.blocks[0].events;
  assert.equal(ev.length, 4);
  assert.ok(ev[1].warnings.includes('Event Time missing'));
  const d = deriveConference(conferenceFromBlock(p.blocks[0]));
  assert.equal(d.fields.time.value, '14:00–19:00');
  assert.ok(d.issues.some((i) => /uncertainty/.test(i.message)));
});

// ------------------------------------------------- synthetic multi-page tests
// Built from the real event.PDF text positions; NOT a real Opera multi-page export.

test('synthetic: block continuing across a page boundary stays one block', () => {
  const p1 = mkPage(1, [...chrome(), ...slice(I, 75, 176), ...footer()]);
  const p2 = mkPage(2, [...chrome(), ...slice(I, ...EVENT_HEADER, -48), ...slice(I, 180, 215, -48), ...footer()]);
  const p = parseEventList({ pages: [p1, p2] });
  assert.equal(p.ok, true, p.errors.join('; '));
  assert.equal(p.blocks.length, 1);
  assert.equal(p.blocks[0].events.length, 4);
  assert.deepEqual(p.blocks[0].pages, [1, 2]);
  assert.equal(p.blocks[0].events[3].page, 2);
});

test('synthetic: repeated date heading + block header on the next page does not duplicate', () => {
  const p1 = mkPage(1, [...chrome(), ...slice(I, 75, 176), ...footer()]);
  const p2 = mkPage(2, [...chrome(), ...slice(I, 75, 135), ...slice(I, 180, 215), ...footer()]);
  const p = parseEventList({ pages: [p1, p2] });
  assert.equal(p.blocks.length, 1);
  assert.equal(p.blocks[0].events.length, 4);
});

test('synthetic: four business blocks over two pages, wrapped names, EXP conflict and zero-pax block', () => {
  const p1 = mkPage(1, [
    ...chrome(), ...slice(I, ...DATE_HEADING),
    ...cloneBlock(0, { account: 'DMC Nordic Denmark A/S', bbName: 'DMC Nordic Kick-off', busId: '1001' }),
    ...cloneBlock(140, { account: 'European Lifecare Group A/S-', bbName: 'European Lifecare Group A/S-', busId: '1002', wrap: 'SGM' }),
    ...footer(),
  ]);
  const p2 = mkPage(2, [
    ...chrome(),
    ...cloneBlock(0, { account: 'FOA SOSU', bbName: 'FOA SOSU', busId: '1003', expFor: (r, v) => (r === 2 ? '25' : v) }),
    ...cloneBlock(140, { account: 'Koebenhavns Kommune SGM', bbName: '', busId: '1004', expFor: () => '0' }),
    ...footer(),
  ]);
  const p = parseEventList({ pages: [p1, p2] });
  assert.equal(p.ok, true, p.errors.join('; '));
  assert.equal(p.blocks.length, 4);
  assert.deepEqual(p.blocks.map((b) => b.accountName), [
    'DMC Nordic Denmark A/S', 'European Lifecare Group A/S-SGM', 'FOA SOSU', 'Koebenhavns Kommune SGM',
  ]);
  assert.ok(p.blocks.every((b) => b.events.length === 4));
  assert.ok(p.blocks.every((b) => b.date === '2026-12-15'));

  const [dmc, elg, foa, kk] = p.blocks.map((b) => deriveConference(conferenceFromBlock(b)));
  assert.equal(dmc.fields.name.value, 'DMC Nordic Kick-off');
  assert.equal(dmc.fields.pax.value, '21');
  assert.equal(elg.fields.name.value, 'European Lifecare Group A/S-SGM');

  // Conflicting EXP (21 vs 25) -> flagged, no pax invented
  assert.equal(foa.fields.pax.value, '');
  assert.ok(foa.issues.some((i) => i.field === 'pax' && /21, 25/.test(i.message)));

  // Zero-pax only block: no time, no pax, Account Name used as fallback name
  assert.equal(kk.fields.name.value, 'Koebenhavns Kommune SGM');
  assert.ok(kk.issues.some((i) => i.field === 'name' && /Account Name used/.test(i.message)));
  assert.equal(kk.fields.time.value, '');
  assert.ok(kk.issues.some((i) => i.field === 'time' && /Only zero-pax rows/.test(i.message)));
  assert.ok(kk.issues.some((i) => i.field === 'pax' && i.level === 'error'));
  assert.equal(kk.fields.rooms.value, 'Flexi Room + 107 + Pauseområde + Restaurant'); // rooms kept
});

test('synthetic: same name but different Bus. Block number stays separate', () => {
  const p1 = mkPage(1, [
    ...chrome(), ...slice(I, ...DATE_HEADING),
    ...cloneBlock(0, { account: 'FOA SOSU', bbName: 'FOA SOSU', busId: '2001' }),
    ...cloneBlock(140, { account: 'FOA SOSU', bbName: 'FOA SOSU', busId: '2002' }),
    ...footer(),
  ]);
  const p = parseEventList({ pages: [p1] });
  assert.equal(p.blocks.length, 2);
});

test('synthetic: blocks from another date are not used for the selected date', () => {
  const p1 = mkPage(1, [...chrome(), ...slice(I, 75, 215), ...footer()]);
  const other = slice(I, ...DATE_HEADING, 0, { '15th December 2026': '16th December 2026' });
  const p2 = mkPage(2, [...chrome(), ...other, ...cloneBlock(0, { account: 'FOA SOSU', bbName: 'FOA SOSU', busId: '3001' }), ...footer()]);
  const p = parseEventList({ pages: [p1, p2] });
  assert.deepEqual(p.dates, ['2026-12-15', '2026-12-16']);
  const sel = blocksForDate(p, '2026-12-16');
  assert.equal(sel.blocks.length, 1);
  assert.equal(sel.blocks[0].accountName, 'FOA SOSU');
  assert.deepEqual(sel.otherDates, ['2026-12-15']);
});

test('wrong report type is rejected', async () => {
  const pf = await loadFixture('Package Forecast.PDF');
  const r = parseEventList(pf);
  assert.equal(r.ok, false);
  assert.match(r.errors[0], /does not look like an Event List Detailed/);
});

// ------------------------------------------- real 17.12.2026 Event List (3 blocks)
test('real event 17.PDF: three business blocks with rooms, times and repeated EXP', async () => {
  const p = parseEventList(await loadFixture('event 17.PDF'));
  assert.equal(p.ok, true, p.errors.join('; '));
  assert.deepEqual(p.dates, ['2026-12-17']);
  assert.equal(p.warnings.length, 0, p.warnings.join('; '));
  assert.deepEqual(p.blocks.map((b) => [b.businessBlockName, b.busBlockId, b.events.length]), [
    ['Banedanmark SGM', '98240071', 4],
    ['Dansk Industri', '98314199', 5],
    ['Rigspolitiet', '98323695', 3],
  ]);
  // Three-line wrapped Doorcard (incl. phone number) stays in Doorcard.
  assert.match(p.blocks[0].events[0].doorcard, /^\S+ \S+, tlf\. \d{2} \d{2} \d{2} \d{2}$/);

  const [bane, di, rigs] = p.blocks.map((b) => deriveConference(conferenceFromBlock(b)));
  assert.deepEqual([bane.fields.time.value, bane.fields.rooms.value, bane.fields.pax.value],
    ['08:30–16:00', 'Pauseområde + 105 + Restaurant', '8']);
  assert.deepEqual([rigs.fields.time.value, rigs.fields.rooms.value, rigs.fields.pax.value],
    ['11:45–15:45', 'Restaurant + 104 + Pauseområde', '10']);
  // Special diets has EXP 2 vs 11 on the sessions -> flagged, no Pax invented.
  assert.equal(di.fields.rooms.value, 'Flexi Room + Pauseområde + 103 + Restaurant');
  assert.equal(di.fields.pax.value, '');
  assert.ok(di.issues.some((i) => i.field === 'pax' && /2, 11/.test(i.message)));
});
