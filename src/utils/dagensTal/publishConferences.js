// Turns reviewed Dagens Tal conferences into Conference announcements in the
// existing `announcements` collection, without creating duplicates.
//
// Duplicate prevention: every published conference gets a deterministic
// document ID built from the actual event date and the Opera Cloud Business
// Block ID:
//     dagens-tal_conf_<YYYY-MM-DD>_bb-<busBlockId>
// Fallback when the Business Block ID is missing: a hash of the booking
// identity read from the PDF (Account Name + Business Block Name), or of the
// conference name for conferences added by hand on the review screen:
//     dagens-tal_conf_<YYYY-MM-DD>_n-<hash>
// The identity comes from the extracted PDF values, never from corrections, so
// correcting Pax, time, rooms or even the name updates the same document.
// Manually created announcements use random IDs and are never touched; an
// existing document with this ID is only updated when its source is
// 'dagens-tal'.

import { deriveConference } from './conference.js';
import {
  CONFERENCE_TYPE, conferenceExpiry, parsePax, parseRooms, parseTimeRange,
} from '../announcementCategories.js';

export const DAGENS_TAL_SOURCE = 'dagens-tal';
export const DOC_PREFIX = 'dagens-tal_conf_';
const DEFAULT_PRIORITY = 2;

const normaliseKey = (s) => String(s || '').toLowerCase().replace(/\s+/g, ' ').trim();

/** FNV-1a 32-bit, hex. Deterministic and dependency free. */
export function stableHash(text) {
  let h = 0x811c9dc5;
  for (const ch of String(text)) {
    h ^= ch.codePointAt(0);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

/** Identity of a review-screen conference, taken from PDF values only. */
export function conferenceIdentity(conf) {
  if (conf.source === 'pdf') {
    return {
      businessBlockId: String(conf.busBlockId || '').trim() || null,
      key: `${normaliseKey(conf.accountName)}|${normaliseKey(conf.businessBlockName)}`,
    };
  }
  return { businessBlockId: null, key: `manual|${normaliseKey(conf.overrides?.name)}` };
}

export function conferenceDocId(eventDate, identity) {
  if (identity.businessBlockId) {
    const safe = identity.businessBlockId.replace(/[^A-Za-z0-9-]/g, '_');
    return `${DOC_PREFIX}${eventDate}_bb-${safe}`;
  }
  return `${DOC_PREFIX}${eventDate}_n-${stableHash(identity.key)}`;
}

/** Final reviewed values of a conference, ready for publishing. */
export function publishValues(conf) {
  const { fields, issues } = deriveConference(conf);
  const { startTime, endTime } = parseTimeRange(fields.time.value);
  return {
    title: fields.name.value.trim(),
    startTime,
    endTime,
    functionRooms: parseRooms(fields.rooms.value),
    expectedPax: parsePax(fields.pax.value),
    blocking: issues.filter((i) => i.level === 'error').map((i) => i.message),
    notes: issues.filter((i) => i.level !== 'error').map((i) => i.message),
  };
}

/** Announcement document fields for one conference. */
export function buildConferenceAnnouncement({ values, identity, eventDate, reportDate, audience }) {
  return {
    type: CONFERENCE_TYPE,
    source: DAGENS_TAL_SOURCE,
    title: values.title,
    message: '',
    audience,
    priority: DEFAULT_PRIORITY,
    isActive: true,
    // Visible from publishing (also before the event day) until the end of the event day.
    startAt: null,
    expiresAt: conferenceExpiry(eventDate),
    displayMode: 'once',
    requireAcknowledgement: false,
    allowDismissal: true,
    reportDate,
    eventDate,
    startTime: values.startTime,
    endTime: values.endTime,
    functionRooms: values.functionRooms,
    expectedPax: values.expectedPax,
    businessBlockId: identity.businessBlockId,
  };
}

/**
 * Prepares the publish list for the review screen.
 * Returns [{ conf, id, values, identity }].
 */
export function preparePublishItems(conferences, eventDate) {
  return conferences.map((conf) => {
    const identity = conferenceIdentity(conf);
    return { conf, identity, id: conferenceDocId(eventDate, identity), values: publishValues(conf) };
  });
}

/**
 * Writes the selected conferences.
 * store.get(id) → existing document data or null; store.write(id, data, { isNew }).
 * Returns { created, updated, skipped, failed } (arrays of { id, title, reason? }).
 */
export async function publishConferences(items, { eventDate, reportDate, audience }, store) {
  const result = { created: [], updated: [], skipped: [], failed: [] };
  const seen = new Set();
  for (const item of items) {
    const entry = { id: item.id, title: item.values.title };
    if (seen.has(item.id)) { result.skipped.push({ ...entry, reason: 'Same booking listed twice in this report.' }); continue; }
    seen.add(item.id);
    if (item.values.blocking.length) { result.skipped.push({ ...entry, reason: item.values.blocking.join(' ') }); continue; }
    try {
      const existing = await store.get(item.id);
      if (existing && existing.source !== DAGENS_TAL_SOURCE) {
        result.skipped.push({ ...entry, reason: 'An announcement that was not created by Dagens Tal already uses this ID.' });
        continue;
      }
      const data = buildConferenceAnnouncement({ values: item.values, identity: item.identity, eventDate, reportDate, audience });
      await store.write(item.id, data, { isNew: !existing });
      (existing ? result.updated : result.created).push(entry);
    } catch (err) {
      result.failed.push({ ...entry, reason: err?.message || String(err) });
    }
  }
  return result;
}

/**
 * Previously published, still active Dagens Tal conferences for `eventDate`
 * that are not in the current report. Only meaningful when the report is
 * complete for that date — the caller must check that first.
 */
export function findMissingConferences(existing, currentIds, eventDate) {
  const ids = new Set(currentIds);
  return (existing || []).filter((a) =>
    a.source === DAGENS_TAL_SOURCE
    && a.type === CONFERENCE_TYPE
    && a.eventDate === eventDate
    && a.isActive !== false
    && !ids.has(a.id));
}

/** Why the uploaded Event List cannot prove that a conference was removed ('' = complete). */
export function reportIncompleteReason({ parsed, selection, eventDate }) {
  if (!parsed?.ok) return 'No readable Event List is loaded.';
  if (selection?.error) return selection.error;
  if (!parsed.dates?.includes(eventDate)) return 'The Event List has no heading for this date.';
  if (parsed.warnings?.length) return 'The Event List was read with warnings, so it may be incomplete.';
  if (selection?.blocks?.some((b) => b.date === eventDate && b.warnings?.length)) {
    return 'Some bookings for this date were read with warnings.';
  }
  if (selection?.undated > 0) return 'Some bookings in the Event List have no date heading.';
  return '';
}
