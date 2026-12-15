import test from 'node:test';
import assert from 'node:assert/strict';
import { PDFDocument } from 'pdf-lib';
import { loadFixture, loadBytes } from './helpers.mjs';
import { generateDagensTalPdf, A4_LANDSCAPE } from '../../src/utils/dagensTal/generatePdf.js';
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

test('generates an A4 landscape PDF with all Dagens Tal fields', async () => {
  const bytes = await generateDagensTalPdf(baseData);
  const doc = await PDFDocument.load(bytes);
  assert.equal(doc.getPageCount(), 1);
  const { width, height } = doc.getPage(0).getSize();
  assert.ok(Math.abs(width - A4_LANDSCAPE[0]) < 0.01 && Math.abs(height - A4_LANDSCAPE[1]) < 0.01);
  assert.ok(width > height, 'landscape');

  const [text] = await textOf(bytes);
  for (const s of [
    'Dagens tal', 'Dato', '16.12.2026', 'Afrejser & Ankomster', 'Afrejser', 'Ankomster', 'OOS', 'OOO',
    'Belægning i dag', 'Ledige værelser', 'Belægnings %', '92.91%', 'Antal pax inh. total', '177',
    'Blivere (pax)', '209', 'Conference', 'Room', 'Pax', 'Frederiksberg Kommune', '13:00–19:00',
    'Flexi Room + 107 + Pauseområde + Restaurant', '21',
  ]) {
    assert.ok(text.includes(s), `missing "${s}"`);
  }
});

test('blank optional fields and missing totals do not break generation', async () => {
  const bytes = await generateDagensTalPdf({ ...baseData, manual: {}, totals: { paxInhouse: null, blivere: '' }, conferences: [] });
  const [text] = await textOf(bytes);
  assert.ok(text.includes('Ingen konferencer.'));
});

test('many conferences overflow onto further A4 landscape pages', async () => {
  const conferences = Array.from({ length: 30 }, (_, i) => ({
    name: `Konference nummer ${i + 1} med et ret langt navn der skal kunne ombrydes pænt`,
    time: '08:00–17:00',
    rooms: 'Flexi Room + 107 + Pauseområde + Restaurant + Lokale med meget langt navn',
    pax: String(10 + i),
  }));
  const bytes = await generateDagensTalPdf({ ...baseData, conferences });
  const doc = await PDFDocument.load(bytes);
  assert.ok(doc.getPageCount() > 1);
  for (const p of doc.getPages()) {
    const { width, height } = p.getSize();
    assert.ok(Math.abs(width - 841.89) < 0.01 && Math.abs(height - 595.28) < 0.01);
  }
  const texts = await textOf(bytes);
  const all = texts.join(' ');
  for (let i = 1; i <= 30; i += 1) assert.ok(all.includes(`Konference nummer ${i} `), `conference ${i} missing`);
  assert.ok(texts[1].includes('(fortsat)') && texts[1].includes('Conference'));
});

test('characters outside the PDF font are replaced instead of crashing', async () => {
  const bytes = await generateDagensTalPdf({ ...baseData, conferences: [{ name: 'Møde 😀 Ærø', time: '', rooms: 'Å', pax: '3' }] });
  const [text] = await textOf(bytes);
  assert.ok(text.includes('Ærø') && text.includes('Møde'));
});

test('long names wrap and every text item stays inside the A4 page', async () => {
  const long = {
    name: 'European Lifecare Group A/S-SGM — Strategisk ledelsesseminar for regionale direktører og afdelingsledere',
    time: '09:00–16:30',
    rooms: 'Falkoner Salen + Flexi Room + Pauseområde + Restaurant + 101 + 102 + 103 + 104 + 105 + 106 + 107',
    pax: '145',
  };
  const conferences = Array.from({ length: 12 }, (_, i) => ({ ...long, name: `${i + 1}. ${long.name}` }));
  const { pages } = await loadBytes(await generateDagensTalPdf({ ...baseData, conferences }));
  assert.ok(pages.length > 1);
  for (const p of pages) {
    for (const it of p.items) {
      assert.ok(it.x >= 30 && it.x + it.w <= p.width - 30, `"${it.str}" outside horizontal margins on page ${p.page}`);
      assert.ok(it.y >= 20 && it.y <= p.height - 20, `"${it.str}" outside vertical margins on page ${p.page}`);
    }
  }
  const all = pages.map((p) => p.items.map((i) => i.str).join(' ')).join(' ');
  for (let i = 1; i <= 12; i += 1) assert.ok(all.includes(`${i}. European Lifecare`), `conference ${i} missing`);
});

test('every page has the table header and discreet page numbering', async () => {
  const conferences = Array.from({ length: 30 }, (_, i) => ({ name: `Møde ${i + 1}`, time: '08:00–12:00', rooms: 'Flexi Room', pax: '10' }));
  const { pages } = await loadBytes(await generateDagensTalPdf({ ...baseData, conferences }));
  assert.ok(pages.length > 1);
  pages.forEach((p, i) => {
    const strs = p.items.map((it) => it.str);
    for (const h of ['Conference', 'Room', 'Pax']) assert.ok(strs.includes(h), `"${h}" header missing on page ${i + 1}`);
    assert.ok(strs.includes(`Side ${i + 1} af ${pages.length}`), `page number missing on page ${i + 1}`);
  });
});

test('empty optional manual fields leave labels with blank values', async () => {
  const { pages } = await loadBytes(await generateDagensTalPdf({ ...baseData, manual: {} }));
  const strs = pages[0].items.map((i) => i.str);
  for (const label of ['Afrejser', 'Ankomster', 'OOS', 'OOO', 'Ledige værelser', 'Belægnings %']) assert.ok(strs.includes(label));
  for (const v of ['151', '175', '80', '92.91%', '–']) assert.ok(!strs.includes(v), `unexpected value "${v}"`);
  assert.ok(strs.includes('177') && strs.includes('209'));
});
