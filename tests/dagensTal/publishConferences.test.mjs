// Publishing Dagens Tal conferences as announcements, with duplicate
// prevention. Uses the REAL Event List for 17.12.2026 (event 17.PDF) and an
// in-memory stand-in for the announcements collection.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadFixture } from './helpers.mjs';
import { parseEventList, blocksForDate } from '../../src/utils/dagensTal/eventList.js';
import { conferenceFromBlock, deriveConference, manualConference, setOverride, setEventFlag } from '../../src/utils/dagensTal/conference.js';
import {
  preparePublishItems, publishConferences, conferenceDocId, conferenceIdentity,
  findMissingConferences, reportIncompleteReason, DOC_PREFIX,
} from '../../src/utils/dagensTal/publishConferences.js';

const parsed = parseEventList(await loadFixture('event 17.PDF'));
const DATE = '2026-12-17';
const fresh = () => blocksForDate(parsed, DATE).blocks.map(conferenceFromBlock);

function memoryStore(initial = {}) {
  const docs = new Map(Object.entries(initial).map(([k, v]) => [k, structuredClone(v)]));
  const writes = [];
  return {
    docs, writes,
    get: async (id) => (docs.has(id) ? structuredClone(docs.get(id)) : null),
    write: async (id, data, { isNew }) => {
      writes.push({ id, isNew });
      docs.set(id, { ...(docs.get(id) || {}), ...structuredClone(data), ...(isNew ? { createdAt: 'T0' } : {}) });
    },
  };
}
const opts = (audience = 'all') => ({ eventDate: DATE, reportDate: DATE, audience });

test('first publish: Business Block IDs give deterministic IDs; Pax conflicts are held back', async () => {
  const items = preparePublishItems(fresh(), DATE);
  assert.deepEqual(items.map((i) => i.id), [
    `${DOC_PREFIX}2026-12-17_bb-98240071`,
    `${DOC_PREFIX}2026-12-17_bb-98314199`,
    `${DOC_PREFIX}2026-12-17_bb-98323695`,
  ]);
  const store = memoryStore();
  const res = await publishConferences(items, opts(), store);
  assert.deepEqual(res.created.map((r) => r.title), ['Banedanmark SGM', 'Rigspolitiet']);
  assert.equal(res.skipped.length, 1, 'Dansk Industri has conflicting EXP values (2, 11)');
  assert.match(res.skipped[0].reason, /Conflicting EXP values/);

  const bane = store.docs.get(`${DOC_PREFIX}2026-12-17_bb-98240071`);
  assert.equal(bane.type, 'conference');
  assert.equal(bane.source, 'dagens-tal');
  assert.equal(bane.eventDate, DATE);
  assert.equal(bane.reportDate, DATE);
  assert.equal(bane.startTime, '08:30');
  assert.equal(bane.endTime, '16:00');
  assert.deepEqual(bane.functionRooms, ['Pauseområde', '105', 'Restaurant']);
  assert.equal(bane.expectedPax, 8);
  assert.equal(bane.businessBlockId, '98240071');
  assert.equal(bane.startAt, null);
  assert.equal(bane.expiresAt.toISOString(), '2026-12-17T23:00:00.000Z');
  assert.equal(bane.requireAcknowledgement, false);
});

test('republishing updates instead of duplicating; corrections change the same document', async () => {
  const store = memoryStore();
  await publishConferences(preparePublishItems(fresh(), DATE), opts(), store);
  assert.equal(store.docs.size, 2);

  let list = fresh();
  list[0] = setOverride(list[0], 'pax', '9');                       // Pax
  list[0] = setOverride(list[0], 'rooms', 'Pauseområde + 105');     // rooms
  list[2] = setOverride(list[2], 'time', '12:00–15:45');            // time
  list[1] = setOverride(list[1], 'pax', '11');                      // resolve DI conflict
  list[0] = setOverride(list[0], 'name', 'Banedanmark');            // even a renamed card keeps its ID
  const res = await publishConferences(preparePublishItems(list, DATE), opts(), store);

  assert.deepEqual(res.updated.map((r) => r.title), ['Banedanmark', 'Rigspolitiet']);
  assert.deepEqual(res.created.map((r) => r.title), ['Dansk Industri']);
  assert.equal(store.docs.size, 3, 'no duplicates');
  const bane = store.docs.get(`${DOC_PREFIX}2026-12-17_bb-98240071`);
  assert.equal(bane.expectedPax, 9);
  assert.deepEqual(bane.functionRooms, ['Pauseområde', '105']);
  assert.equal(bane.createdAt, 'T0', 'creation time kept');
  assert.equal(store.docs.get(`${DOC_PREFIX}2026-12-17_bb-98323695`).startTime, '12:00');

  // Publishing the identical list again changes nothing in size.
  await publishConferences(preparePublishItems(list, DATE), opts(), store);
  assert.equal(store.docs.size, 3);
});

test('choosing different audiences', async () => {
  const store = memoryStore();
  const items = preparePublishItems(fresh(), DATE);
  await publishConferences(items, opts('hsk'), store);
  assert.ok([...store.docs.values()].every((d) => d.audience === 'hsk'));
  await publishConferences(items, opts('reception'), store);
  assert.ok([...store.docs.values()].every((d) => d.audience === 'reception'));
  assert.equal(store.docs.size, 2);
});

test('only selected conferences are published', async () => {
  const store = memoryStore();
  const [bane] = preparePublishItems(fresh(), DATE);
  const res = await publishConferences([bane], opts(), store);
  assert.equal(res.created.length, 1);
  assert.deepEqual([...store.docs.keys()], [bane.id]);
});

test('same business block on different dates = separate records', () => {
  const identity = { businessBlockId: '98240071', key: 'x' };
  assert.notEqual(conferenceDocId('2026-12-16', identity), conferenceDocId('2026-12-17', identity));
});

test('missing Business Block ID: deterministic fallback from the PDF booking identity', () => {
  const [conf] = fresh();
  const noId = { ...conf, busBlockId: '' };
  const id1 = conferenceDocId(DATE, conferenceIdentity(noId));
  const id2 = conferenceDocId(DATE, conferenceIdentity({ ...noId, id: 'other-session-id' }));
  const id3 = conferenceDocId(DATE, conferenceIdentity(setOverride(noId, 'pax', '12')));
  assert.match(id1, /^dagens-tal_conf_2026-12-17_n-[0-9a-f]{8}$/);
  assert.equal(id1, id2, 'stable across sessions');
  assert.equal(id1, id3, 'stable across corrections');
  assert.notEqual(id1, conferenceDocId(DATE, conferenceIdentity({ ...noId, businessBlockName: 'Other' })));
  const manual = setOverride(manualConference(), 'name', 'Julefrokost');
  assert.match(conferenceDocId(DATE, conferenceIdentity(manual)), /_n-[0-9a-f]{8}$/);
});

test('manually created announcements are never overwritten', async () => {
  const [bane] = preparePublishItems(fresh(), DATE);
  const manualDoc = { type: 'conference', source: 'manual', title: 'Hand-made', expectedPax: 99 };
  const unrelated = { type: 'urgent', title: 'Fire drill' };
  const store = memoryStore({ [bane.id]: manualDoc, 'random123': unrelated });
  const res = await publishConferences([bane], opts(), store);
  assert.equal(res.skipped.length, 1);
  assert.deepEqual(store.docs.get(bane.id), manualDoc);
  assert.deepEqual(store.docs.get('random123'), unrelated);
  assert.equal(store.writes.length, 0);
});

test('special-diets row that widens the time is flagged for review, not dropped', () => {
  const di = fresh()[1];
  const { issues, fields } = deriveConference(di);
  assert.equal(fields.time.value, '04:00–23:00', 'still counted until the user unticks it');
  assert.ok(issues.some((i) => i.field === 'time' && /widened by .*Special diets/i.test(i.message)), JSON.stringify(issues));
  const dietRow = di.events.find((e) => /special diets/i.test(e.name));
  const fixed = deriveConference(setEventFlag(di, dietRow.id, 'countTime', false));
  assert.ok(!fixed.issues.some((i) => /widened/.test(i.message)));
  assert.notEqual(fixed.fields.time.value, '04:00–23:00');
});

test('removed conferences: only offered when the report is complete', () => {
  const items = preparePublishItems(fresh(), DATE);
  const existing = [
    { id: items[0].id, source: 'dagens-tal', type: 'conference', eventDate: DATE, isActive: true },
    { id: `${DOC_PREFIX}2026-12-17_bb-1`, source: 'dagens-tal', type: 'conference', eventDate: DATE, isActive: true, title: 'Gone' },
    { id: `${DOC_PREFIX}2026-12-17_bb-2`, source: 'dagens-tal', type: 'conference', eventDate: DATE, isActive: false },
    { id: 'manual', source: 'manual', type: 'conference', eventDate: DATE, isActive: true },
    { id: `${DOC_PREFIX}2026-12-18_bb-3`, source: 'dagens-tal', type: 'conference', eventDate: '2026-12-18', isActive: true },
  ];
  assert.deepEqual(findMissingConferences(existing, items.map((i) => i.id), DATE).map((a) => a.title), ['Gone']);

  const selection = blocksForDate(parsed, DATE);
  assert.equal(reportIncompleteReason({ parsed, selection, eventDate: DATE }), '');
  assert.match(reportIncompleteReason({ parsed, selection: blocksForDate(parsed, '2026-12-18'), eventDate: '2026-12-18' }), /does not contain/);
  assert.match(reportIncompleteReason({ parsed: { ...parsed, warnings: ['x'] }, selection, eventDate: DATE }), /warnings/);
  assert.match(reportIncompleteReason({ parsed: null, selection: null, eventDate: DATE }), /No readable/);
});
