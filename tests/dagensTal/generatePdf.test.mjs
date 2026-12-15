import test from 'node:test';
import assert from 'node:assert/strict';
import { PDFDocument } from 'pdf-lib';
import { loadFixture, loadBytes } from './helpers.mjs';
import { generateDagensTalPdf, assessDagensTalFit, A4_LANDSCAPE } from '../../src/utils/dagensTal/generatePdf.js';
import { parsePackageForecast, forecastSummary } from '../../src/utils/dagensTal/packageForecast.js';
import { parseEventList } from '../../src/utils/dagensTal/eventList.js';
import { conferenceFromBlock, conferenceRowsForPdf } from '../../src/utils/dagensTal/conference.js';

const pf = forecastSummary(parsePackageForecast(await loadFixture('Package Forecast.PDF')), '2026-12-16');
const ev = parseEventList(await loadFixture('event.PDF'));

const baseData = {
  dateText: '16.12.2026',
  manual: { afrejser: '151', ankomster: '175', oos: '0', ooo: '80', ledige: '18', belaegning: '92.91%' },
  totals: { paxInhouse: pf.paxInhouse.total, blivere: pf.blivere.total },
  conferences: conferenceRowsForPdf(ev.blocks.map(conferenceFromBlock)),
};

const textOf = async (bytes) => {
  const { pages } = await loadBytes(bytes);
  return pages.map((p) => p.items.map((i) => i.str).join(' '));
};

const FOOTER_Y = 24;
const isA4L = (p) => Math.abs(p.width - A4_LANDSCAPE[0]) < 0.01 && Math.abs(p.height - A4_LANDSCAPE[1]) < 0.01;

/** Every text item inside the page margins; table text above the footer; footer at the bottom. */
function assertLayoutSound(p) {
  for (const it of p.items) {
    assert.ok(it.x >= 30 && it.x + it.w <= p.width - 30, `"${it.str}" outside horizontal margins on page ${p.page}`);
    assert.ok(it.y >= 20 && it.y <= p.height - 20, `"${it.str}" outside vertical margins on page ${p.page}`);
    const isFooter = /^Dagens tal · |^Side \d+ af \d+$/.test(it.str);
    const baseline = p.height - it.y; // the extractor measures y from the top
    if (isFooter) assert.ok(Math.abs(baseline - FOOTER_Y) < 1, `footer "${it.str}" misplaced`);
    else assert.ok(baseline > FOOTER_Y + 12, `"${it.str}" runs into the footer on page ${p.page}`);
  }
}

/** Items in the same column must not overlap vertically. */
function assertNoOverlap(p) {
  const byCol = new Map();
  for (const it of p.items) {
    const key = Math.round(it.x / 4);
    if (!byCol.has(key)) byCol.set(key, []);
    byCol.get(key).push(it);
  }
  for (const items of byCol.values()) {
    const sorted = [...items].sort((a, b) => b.y - a.y);
    for (let i = 1; i < sorted.length; i += 1) {
      const gap = sorted[i - 1].y - sorted[i].y;
      if (gap === 0 && sorted[i - 1].str !== sorted[i].str) continue; // same baseline, different column start
      assert.ok(gap >= 6.5 || gap === 0, `"${sorted[i - 1].str}" and "${sorted[i].str}" overlap (${gap.toFixed(1)}pt) on page ${p.page}`);
    }
  }
}

const synth = (n, long = false) => Array.from({ length: n }, (_, i) => ({
  name: long
    ? `${i + 1}. European Lifecare Group A/S-SGM — Strategisk ledelsesseminar for regionale direktører og afdelingsledere`
    : `Konference ${i + 1}`,
  time: '08:00–17:00',
  rooms: long ? 'Falkoner Salen + Flexi Room + Pauseområde + Restaurant + 101 + 102 + 103 + 104 + 105' : 'Flexi Room + 107',
  pax: String(10 + i),
}));

test('generates an A4 landscape PDF with all Dagens Tal fields', async () => {
  const bytes = await generateDagensTalPdf(baseData);
  const doc = await PDFDocument.load(bytes);
  assert.equal(doc.getPageCount(), 1);
  const { width, height } = doc.getPage(0).getSize();
  assert.ok(Math.abs(width - A4_LANDSCAPE[0]) < 0.01 && Math.abs(height - A4_LANDSCAPE[1]) < 0.01);
  assert.ok(width > height, 'landscape');

  const [text] = await textOf(bytes);
  for (const s of [
    'Dagens tal', '16.12.2026', 'onsdag', 'Afrejser & Ankomster', 'Afrejser', 'Ankomster', 'OOS', 'OOO',
    'Belægning i dag', 'Ledige værelser', 'Belægnings %', '92.91%', 'Gæster', 'Antal pax inh. total', '177',
    'Blivere (pax)', '209', 'Conference', 'Time', 'Function Rooms', 'Pax', 'Frederiksberg Kommune', '13:00–19:00',
    'Flexi Room + 107 + Pauseområde + Restaurant', '21', 'Side 1 af 1',
  ]) {
    assert.ok(text.includes(s), `missing "${s}"`);
  }
});

test('blank optional fields and missing totals do not break generation', async () => {
  const bytes = await generateDagensTalPdf({ ...baseData, manual: {}, totals: { paxInhouse: null, blivere: '' }, conferences: [] });
  const { pages } = await loadBytes(bytes);
  assert.equal(pages.length, 1);
  assert.ok(pages[0].items.some((i) => i.str === 'Ingen konferencer.'));
  assertLayoutSound(pages[0]);
});

for (const [label, conferences] of [
  ['3 conferences', synth(3)],
  ['6 conferences', synth(6)],
  ['10 conferences', synth(10)],
  ['25 short conferences', synth(25)],
  ['16 long conferences with many rooms', synth(16, true)],
]) {
  test(`${label} fit on ONE A4 landscape page, nothing clipped or overlapping`, async () => {
    assert.equal((await assessDagensTalFit(conferences)).fits, true);
    const { pages } = await loadBytes(await generateDagensTalPdf({ ...baseData, conferences }));
    assert.equal(pages.length, 1);
    assert.ok(isA4L(pages[0]));
    assertLayoutSound(pages[0]);
    assertNoOverlap(pages[0]);
    const strs = pages[0].items.map((i) => i.str);
    const all = strs.join(' ');
    conferences.forEach((c) => {
      assert.ok(all.includes(c.name.split(' — ')[0]), `"${c.name}" missing`);
      assert.ok(strs.includes(c.pax), `pax ${c.pax} missing`);
    });
    assert.ok(strs.includes('Side 1 af 1'));
    for (const v of ['177', '209', '151', '175', '92.91%']) assert.ok(strs.includes(v), `figure ${v} missing`);
  });
}

test('short lists keep comfortable sizes; long lists are compacted gradually', async () => {
  assert.equal((await assessDagensTalFit(synth(3))).level, 0);
  const mid = (await assessDagensTalFit(synth(16, true))).level;
  assert.ok(mid > 0 && mid < 1, `expected partial compaction, got ${mid}`);
});

test('only when one page is physically impossible does the table continue — nothing dropped', async () => {
  const conferences = synth(40, true);
  assert.equal((await assessDagensTalFit(conferences)).fits, false, 'the UI warns before generating');
  const { pages } = await loadBytes(await generateDagensTalPdf({ ...baseData, conferences }));
  assert.ok(pages.length > 1);
  const all = pages.map((p) => p.items.map((i) => i.str).join(' ')).join(' ');
  for (let i = 1; i <= 40; i += 1) assert.ok(all.includes(`${i}. European Lifecare`), `conference ${i} missing`);
  pages.forEach((p, i) => {
    assert.ok(isA4L(p));
    assertLayoutSound(p);
    const strs = p.items.map((it) => it.str);
    for (const h of ['Conference', 'Time', 'Function Rooms', 'Pax']) assert.ok(strs.includes(h), `"${h}" header missing on page ${i + 1}`);
    assert.ok(strs.includes(`Side ${i + 1} af ${pages.length}`));
  });
  assert.ok(pages[1].items.some((it) => it.str.includes('(fortsat)')));
});

test('characters outside the PDF font are replaced instead of crashing', async () => {
  const bytes = await generateDagensTalPdf({ ...baseData, conferences: [{ name: 'Møde 😀 Ærø', time: '', rooms: 'Å', pax: '3' }] });
  const [text] = await textOf(bytes);
  assert.ok(text.includes('Ærø') && text.includes('Møde'));
});

test('empty optional manual fields leave labels with blank values', async () => {
  const { pages } = await loadBytes(await generateDagensTalPdf({ ...baseData, manual: {} }));
  const strs = pages[0].items.map((i) => i.str);
  for (const label of ['Afrejser', 'Ankomster', 'OOS', 'OOO', 'Ledige værelser', 'Belægnings %']) assert.ok(strs.includes(label));
  for (const v of ['151', '175', '80', '92.91%', '–']) assert.ok(!strs.includes(v), `unexpected value "${v}"`);
  assert.ok(strs.includes('177') && strs.includes('209'));
});
