// Announcement categories, manual Conference announcements and the staff-side
// split (conferences never reach the popup overlay). Pure logic, no Firebase.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  CONFERENCE_TYPE, audienceValuesFor, conferenceExpiry, copenhagenMidnight, copenhagenTodayIso,
  countByCategory, filterByCategory, isUpcomingConference, manualConferenceFields,
  parseRooms, parseTimeRange, parsePax, splitStaffAnnouncements, relativeDayLabel,
} from '../../src/utils/announcementCategories.js';

const TYPE_KEYS = ['info', 'important', 'urgent', 'news', 'conference'];

test('ANNOUNCEMENT_TYPES keeps the four existing types and adds Conferences', () => {
  const src = fs.readFileSync(new URL('../../src/firebase/announcements.js', import.meta.url), 'utf8');
  for (const line of [
    "info:      { label: 'Information', icon: 'info',      color: '#1a73e8' }",
    "important: { label: 'Important',   icon: 'warning',   color: '#f59e0b' }",
    "urgent:    { label: 'Urgent',      icon: 'emergency', color: '#ba1a1a' }",
    "news:      { label: 'News',        icon: 'newspaper', color: '#10b981' }",
  ]) assert.ok(src.includes(line), `unchanged: ${line}`);
  assert.match(src, /conference: \{ label: 'Conferences', icon: 'event',\s+color: '#[0-9a-f]{6}' \}/);
});

const list = [
  { id: 'a', type: 'info' }, { id: 'b', type: 'info' },
  { id: 'c', type: 'important' }, { id: 'd', type: 'urgent' },
  { id: 'e', type: 'news' }, { id: 'f', type: 'conference' }, { id: 'g', type: 'conference' },
  { id: 'h', type: 'legacy-unknown' }, // shown with the Information icon, so filtered as Information
];

test('category counts', () => {
  assert.deepEqual(countByCategory(list, TYPE_KEYS), { all: 8, info: 3, important: 1, urgent: 1, news: 1, conference: 2 });
  assert.deepEqual(countByCategory([], TYPE_KEYS), { all: 0, info: 0, important: 0, urgent: 0, news: 0, conference: 0 });
});

test('filtering each category', () => {
  assert.equal(filterByCategory(list, 'all', TYPE_KEYS).length, 8);
  assert.deepEqual(filterByCategory(list, 'info', TYPE_KEYS).map((a) => a.id), ['a', 'b', 'h']);
  assert.deepEqual(filterByCategory(list, 'important', TYPE_KEYS).map((a) => a.id), ['c']);
  assert.deepEqual(filterByCategory(list, 'urgent', TYPE_KEYS).map((a) => a.id), ['d']);
  assert.deepEqual(filterByCategory(list, 'news', TYPE_KEYS).map((a) => a.id), ['e']);
  assert.deepEqual(filterByCategory(list, 'conference', TYPE_KEYS).map((a) => a.id), ['f', 'g']);
});

const form = {
  title: '  Frederiksberg Kommune ', message: '', audience: 'reception', priority: 3, isActive: true,
  eventDate: '2026-12-17', startTime: '13:00', endTime: '19:00',
  functionRoomsStr: 'Flexi Room, 107, Pauseområde, Restaurant, 107', expectedPaxStr: '21',
};

test('manually creating a Conference announcement', () => {
  const doc = manualConferenceFields(form);
  assert.equal(doc.type, CONFERENCE_TYPE);
  assert.equal(doc.source, 'manual');
  assert.equal(doc.title, 'Frederiksberg Kommune');
  assert.deepEqual(doc.functionRooms, ['Flexi Room', '107', 'Pauseområde', 'Restaurant']);
  assert.equal(doc.expectedPax, 21);
  assert.equal(doc.startTime, '13:00');
  assert.equal(doc.endTime, '19:00');
  assert.equal(doc.audience, 'reception');
  assert.equal(doc.startAt, null, 'visible immediately, also before the event day');
  assert.equal(doc.expiresAt.toISOString(), '2026-12-17T23:00:00.000Z', 'end of 17.12 in Copenhagen');
  assert.equal(doc.requireAcknowledgement, false);
});

test('editing a Conference announcement keeps its source and recomputes expiry', () => {
  const edited = manualConferenceFields({ ...form, source: 'dagens-tal', eventDate: '2026-12-18', expectedPaxStr: '25', functionRoomsStr: '105' });
  assert.equal(edited.source, 'dagens-tal');
  assert.equal(edited.expectedPax, 25);
  assert.deepEqual(edited.functionRooms, ['105']);
  assert.equal(edited.expiresAt.toISOString(), '2026-12-18T23:00:00.000Z');
  assert.equal(manualConferenceFields({ ...form, expectedPaxStr: '' }).expectedPax, null, 'no invented Pax');
});

test('Copenhagen midnight handles winter, summer and DST change days', () => {
  assert.equal(copenhagenMidnight('2026-12-18').toISOString(), '2026-12-17T23:00:00.000Z');
  assert.equal(copenhagenMidnight('2026-07-01').toISOString(), '2026-06-30T22:00:00.000Z');
  assert.equal(copenhagenMidnight('2026-03-29').toISOString(), '2026-03-28T23:00:00.000Z');
  assert.equal(copenhagenMidnight('2026-10-25').toISOString(), '2026-10-24T22:00:00.000Z');
  assert.equal(conferenceExpiry('2026-12-31').toISOString(), '2026-12-31T23:00:00.000Z');
  assert.equal(copenhagenTodayIso(new Date('2026-12-16T23:30:00Z')), '2026-12-17', 'after local midnight');
  assert.equal(relativeDayLabel('2026-12-17', new Date('2026-12-16T12:00:00Z')), 'Tomorrow');
});

const conf = (id, eventDate, extra = {}) => ({ id, type: 'conference', isActive: true, eventDate, startTime: '09:00', expiresAt: conferenceExpiry(eventDate), ...extra });

test('upcoming conferences are visible before and through the event day, then disappear', () => {
  const c = conf('x', '2026-12-17');
  assert.equal(isUpcomingConference(c, new Date('2026-12-10T08:00:00Z')), true, 'a week before');
  assert.equal(isUpcomingConference(c, new Date('2026-12-17T22:59:00Z')), true, '23:59 Copenhagen on the day');
  assert.equal(isUpcomingConference(c, new Date('2026-12-17T23:00:00Z')), false, '00:00 the next day');
  assert.equal(isUpcomingConference({ ...c, isActive: false }, new Date('2026-12-10T08:00:00Z')), false);
  // Firestore Timestamp shape
  assert.equal(isUpcomingConference({ ...c, expiresAt: { toDate: () => c.expiresAt } }, new Date('2026-12-17T12:00:00Z')), true);
});

test('staff split: conferences never reach the popup; other types unchanged', () => {
  const now = new Date('2026-12-16T10:00:00Z');
  const active = [
    { id: 'u', type: 'urgent', priority: 5 }, { id: 'i', type: 'important' },
    { id: 'n', type: 'info' }, { id: 'w', type: 'news' },
    conf('late', '2026-12-18', { startTime: '13:00' }), conf('early', '2026-12-17'), conf('old', '2026-12-15'),
  ];
  const { notices, conferences } = splitStaffAnnouncements(active, now);
  assert.deepEqual(notices.map((a) => a.id), ['u', 'i', 'n', 'w'], 'normal announcements keep their order');
  assert.deepEqual(conferences.map((a) => a.id), ['early', 'late'], 'sorted by date; expired dropped');
});

test('conferences reach the right audience (query values per role)', () => {
  assert.deepEqual(audienceValuesFor('staff', false), ['all', 'reception']);
  assert.deepEqual(audienceValuesFor('housekeeping', false), ['all', 'hsk']);
  assert.deepEqual(audienceValuesFor('housekeeping', true), ['all', 'reception', 'hsk']);
  const visibleTo = (role, audience) => audienceValuesFor(role, false).includes(audience);
  assert.equal(visibleTo('staff', 'hsk'), false);
  assert.equal(visibleTo('housekeeping', 'hsk'), true);
  assert.equal(visibleTo('housekeeping', 'reception'), false);
  assert.equal(visibleTo('housekeeping', 'all'), true);
});

test('field parsing', () => {
  assert.deepEqual(parseTimeRange('13:00–19:00'), { startTime: '13:00', endTime: '19:00' });
  assert.deepEqual(parseTimeRange('8.30 - 16.00'), { startTime: '08:30', endTime: '16:00' });
  assert.deepEqual(parseTimeRange(''), { startTime: '', endTime: '' });
  assert.deepEqual(parseRooms('Flexi Room + 107 + Pauseområde + Restaurant'), ['Flexi Room', '107', 'Pauseområde', 'Restaurant']);
  assert.equal(parsePax('0'), null);
  assert.equal(parsePax('2, 11'), null);
  assert.equal(parsePax(' 21 '), 21);
});
