// Pure helpers for announcement categories and Conference announcements.
// No Firebase imports, so the logic can be unit tested in Node.

export const CONFERENCE_TYPE = 'conference';
export const TIME_ZONE = 'Europe/Copenhagen';

export const isConference = (a) => a?.type === CONFERENCE_TYPE;

/**
 * Audience values a user may read, for the Firestore 'in' query.
 * The query must only request documents the security rules will allow.
 */
export function audienceValuesFor(role, isAdmin) {
  if (isAdmin) return ['all', 'reception', 'hsk'];
  if (role === 'housekeeping') return ['all', 'hsk'];
  return ['all', 'reception']; // staff / manager / admin portal
}

/** Firestore Timestamp, Date, { seconds } or null → Date | null. */
export function toDate(value) {
  if (!value) return null;
  if (value instanceof Date) return value;
  if (typeof value.toDate === 'function') return value.toDate();
  if (typeof value.seconds === 'number') return new Date(value.seconds * 1000);
  return null;
}

const ISO_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

function zoneParts(date, timeZone = TIME_ZONE) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone, hourCycle: 'h23',
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
  }).formatToParts(date);
  const get = (t) => Number(parts.find((p) => p.type === t).value);
  return { y: get('year'), m: get('month'), d: get('day'), h: get('hour'), min: get('minute'), s: get('second') };
}

/** Offset of the time zone from UTC at `date`, in minutes (Copenhagen: 60 or 120). */
function zoneOffsetMinutes(date, timeZone = TIME_ZONE) {
  const p = zoneParts(date, timeZone);
  const asUtc = Date.UTC(p.y, p.m - 1, p.d, p.h, p.min, p.s);
  return Math.round((asUtc - Math.floor(date.getTime() / 1000) * 1000) / 60000);
}

/** 00:00 Copenhagen time on the given YYYY-MM-DD date, as a Date. */
export function copenhagenMidnight(iso) {
  const m = ISO_RE.exec(iso || '');
  if (!m) return null;
  const guess = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  let result = guess - zoneOffsetMinutes(new Date(guess)) * 60000;
  const check = zoneOffsetMinutes(new Date(result));
  result = guess - check * 60000;
  return new Date(result);
}

/** Today's date in Copenhagen as YYYY-MM-DD. */
export function copenhagenTodayIso(now = new Date()) {
  const p = zoneParts(now);
  return `${p.y}-${String(p.m).padStart(2, '0')}-${String(p.d).padStart(2, '0')}`;
}

export function addDaysToIso(iso, days) {
  const m = ISO_RE.exec(iso || '');
  if (!m) return null;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + days));
  return d.toISOString().slice(0, 10);
}

/** A conference stays visible through its event day: it expires at 00:00 Copenhagen the next day. */
export const conferenceExpiry = (eventDate) => copenhagenMidnight(addDaysToIso(eventDate, 1));

/** Active, not yet expired conference. Visible before and throughout its event day. */
export function isUpcomingConference(a, now = new Date()) {
  if (!isConference(a) || a.isActive === false) return false;
  const expires = toDate(a.expiresAt) || conferenceExpiry(a.eventDate);
  if (!expires) return false;
  return expires > now;
}

export function sortConferences(list) {
  return [...list].sort((a, b) =>
    String(a.eventDate || '').localeCompare(String(b.eventDate || ''))
    || String(a.startTime || '').localeCompare(String(b.startTime || ''))
    || String(a.title || '').localeCompare(String(b.title || '')));
}

/**
 * Staff side: conferences never go to the popup overlay. They are listed
 * separately (upcoming only) in the announcement bell.
 */
export function splitStaffAnnouncements(list, now = new Date()) {
  const notices = [];
  const conferences = [];
  for (const a of list || []) {
    if (isConference(a)) { if (isUpcomingConference(a, now)) conferences.push(a); }
    else notices.push(a);
  }
  return { notices, conferences: sortConferences(conferences) };
}

/** Category of an announcement for filtering; unknown types fall back to 'info' like the card icon. */
export const categoryOf = (a, typeKeys) => (typeKeys.includes(a?.type) ? a.type : 'info');

export function countByCategory(list, typeKeys) {
  const counts = { all: (list || []).length };
  for (const k of typeKeys) counts[k] = 0;
  for (const a of list || []) counts[categoryOf(a, typeKeys)] += 1;
  return counts;
}

export function filterByCategory(list, category, typeKeys) {
  if (!category || category === 'all') return list || [];
  return (list || []).filter((a) => categoryOf(a, typeKeys) === category);
}

// ---- Conference field parsing / formatting ------------------------------

const TIME_RE = /^(\d{1,2})[:.](\d{2})$/;

export function normaliseTime(value) {
  const m = TIME_RE.exec(String(value || '').trim());
  if (!m) return '';
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 24 || min > 59) return '';
  return `${String(h).padStart(2, '0')}:${m[2]}`;
}

/** '13:00–19:00' / '13.00 - 19.00' → { startTime, endTime } ('' when unreadable). */
export function parseTimeRange(text) {
  const parts = String(text || '').split(/\s*[–—-]\s*/);
  if (parts.length !== 2) return { startTime: '', endTime: '' };
  return { startTime: normaliseTime(parts[0]), endTime: normaliseTime(parts[1]) };
}

/** 'Flexi Room + 107 · Restaurant' → unique room names in order. */
export function parseRooms(text) {
  const out = [];
  const seen = new Set();
  for (const raw of String(text || '').split(/\s*[+·,;\n]\s*/)) {
    const room = raw.trim();
    const key = room.toLowerCase();
    if (room && !seen.has(key)) { seen.add(key); out.push(room); }
  }
  return out;
}

/** Whole positive number or null. */
export function parsePax(value) {
  const s = String(value ?? '').trim();
  if (!/^\d+$/.test(s)) return null;
  const n = Number(s);
  return n > 0 ? n : null;
}

export function formatConferenceDate(iso) {
  const m = ISO_RE.exec(iso || '');
  if (!m) return '';
  return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])))
    .toLocaleDateString('en-GB', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
}

export function formatConferenceTime(a) {
  if (a?.startTime && a?.endTime) return `${a.startTime}–${a.endTime}`;
  return a?.startTime || a?.endTime || '';
}

/** 'Today' / 'Tomorrow' relative to Copenhagen, else ''. */
export function relativeDayLabel(iso, now = new Date()) {
  const today = copenhagenTodayIso(now);
  if (iso === today) return 'Today';
  if (iso === addDaysToIso(today, 1)) return 'Tomorrow';
  return '';
}

/**
 * Fields of a Conference announcement created or edited in Admin → Announcements.
 * expiresAt is a Date (end of the event day, Copenhagen); the caller converts it.
 */
export function manualConferenceFields(form) {
  return {
    type: CONFERENCE_TYPE,
    source: form.source || 'manual',
    title: String(form.title || '').trim(),
    message: String(form.message || '').trim(),
    audience: form.audience,
    priority: form.priority,
    isActive: form.isActive,
    eventDate: form.eventDate,
    startTime: normaliseTime(form.startTime),
    endTime: normaliseTime(form.endTime),
    functionRooms: parseRooms(form.functionRoomsStr),
    expectedPax: parsePax(form.expectedPaxStr),
    startAt: null,
    expiresAt: conferenceExpiry(form.eventDate),
    displayMode: 'once',
    requireAcknowledgement: false,
    allowDismissal: true,
  };
}
