// Turns parsed business blocks into editable Dagens Tal conference entries and
// derives the displayed values. Extracted values are never replaced silently:
// a manual edit is stored as an override next to the extracted value.

import { formatMinutes } from './eventList.js';

export const CANCELLED_STATUSES = new Set(['CXL', 'CAN', 'CANC', 'CNL', 'LOST', 'CANCELLED']);
export const UNCONFIRMED_STATUSES = new Set(['TEN', 'OPT', 'INQ', 'WAIT', 'PRO']);

export const STATUS_LABELS = {
  DEF: 'Definite', ACT: 'Actual', TEN: 'Tentative', OPT: 'Optional', INQ: 'Inquiry',
  WAIT: 'Waitlist', PRO: 'Prospect', CXL: 'Cancelled', CAN: 'Cancelled', LOST: 'Lost',
};

let seq = 0;
const nextId = (prefix) => `${prefix}-${Date.now().toString(36)}-${(seq += 1)}`;

/** Zero or missing EXP = ancillary row (special diets, setup, etc.). */
export const isAncillary = (event) => !(event.exp > 0);

export function conferenceFromBlock(block) {
  return {
    id: nextId('conf'),
    source: 'pdf',
    accountName: block.accountName,
    businessBlockName: block.businessBlockName,
    blockStatus: block.blockStatus,
    busBlockId: block.busBlockId,
    representedBy: block.representedBy,
    pages: block.pages,
    blockWarnings: block.warnings || [],
    events: block.events.map((e) => ({
      ...e,
      id: nextId('evt'),
      included: !CANCELLED_STATUSES.has(e.status),
      countTime: !isAncillary(e),
    })),
    overrides: {},
  };
}

export function manualConference() {
  return {
    id: nextId('conf'),
    source: 'manual',
    accountName: '', businessBlockName: '', blockStatus: '', busBlockId: '', representedBy: '',
    pages: [], blockWarnings: [], events: [],
    overrides: { name: '', time: '', rooms: '', pax: '' },
  };
}

/** Field edit: stores an override. `undefined` restores the extracted value. */
export function setOverride(conf, field, value) {
  const overrides = { ...conf.overrides };
  if (value === undefined && conf.source !== 'manual') delete overrides[field];
  else overrides[field] = value ?? '';
  return { ...conf, overrides };
}

export function setEventFlag(conf, eventId, flag, value) {
  return { ...conf, events: conf.events.map((e) => (e.id === eventId ? { ...e, [flag]: value } : e)) };
}

/** Values calculated from the PDF rows only (no overrides). */
export function extractedValues(conf) {
  const included = conf.events.filter((e) => e.included);

  let name = conf.businessBlockName;
  let nameFrom = 'Business Block Name';
  if (!name) { name = conf.accountName; nameFrom = 'Account Name'; }
  if (!name) { name = included[0]?.name || conf.events[0]?.name || ''; nameFrom = 'Event name'; }

  const timed = included.filter((e) => e.countTime && e.time);
  let time = '';
  if (timed.length) {
    const start = Math.min(...timed.map((e) => e.time.start));
    const end = Math.max(...timed.map((e) => e.time.end));
    time = `${formatMinutes(start)}–${formatMinutes(end)}`;
  }

  const rooms = [];
  const seen = new Set();
  for (const e of included) {
    const room = e.functionRoom.trim();
    const key = room.toLowerCase();
    if (room && !seen.has(key)) { seen.add(key); rooms.push(room); }
  }

  const paxValues = [...new Set(included.map((e) => e.exp).filter((v) => v > 0))];
  const pax = paxValues.length === 1 ? String(paxValues[0]) : '';

  return { name, nameFrom, time, rooms, roomsText: rooms.join(' + '), pax, paxValues, included, timed };
}

const TIME_INPUT = /^\d{1,2}[:.]\d{2}\s*[-–]\s*\d{1,2}[:.]\d{2}$/;

/**
 * Final values + review issues for one conference.
 * Each field: { value, source: 'pdf' | 'edited' | 'manual', extracted }.
 */
export function deriveConference(conf) {
  const x = extractedValues(conf);
  const o = conf.overrides;
  const pick = (field, extracted) => {
    if (o[field] !== undefined) return { value: o[field], source: conf.source === 'manual' ? 'manual' : 'edited', extracted };
    return { value: extracted, source: 'pdf', extracted };
  };
  const fields = {
    name: pick('name', x.name),
    time: pick('time', x.time),
    rooms: pick('rooms', x.roomsText),
    pax: pick('pax', x.pax),
  };

  const issues = [];
  const add = (level, field, message) => issues.push({ level, field, message });

  if (conf.source === 'pdf') {
    for (const w of conf.blockWarnings) add('warning', 'block', w);
    if (x.included.length === 0) add('warning', 'events', 'All event rows are excluded.');
    const unconfirmed = [...new Set(x.included.map((e) => e.status).filter((s) => UNCONFIRMED_STATUSES.has(s)))];
    if (unconfirmed.length) add('warning', 'events', `Includes ${unconfirmed.join('/')} (not definite) events — confirm they belong on Dagens Tal.`);
    if (x.included.some((e) => e.warnings.length)) add('warning', 'events', 'Some event rows were read with uncertainty — see the row notes.');
  }

  // Name
  if (!fields.name.value.trim()) add('error', 'name', 'Conference name is missing.');
  else if (fields.name.source === 'pdf' && x.nameFrom !== 'Business Block Name') {
    add('warning', 'name', `Business Block Name missing — ${x.nameFrom} used instead.`);
  }

  // Time
  if (fields.time.source === 'pdf') {
    if (!x.time) {
      const zeroOnly = x.included.length > 0 && x.included.every(isAncillary);
      add('error', 'time', zeroOnly
        ? 'Only zero-pax rows — enter the time manually or tick “Count time” on a row.'
        : 'No event time available — enter the time manually.');
    } else {
      // Broad special-diets rows (e.g. 04:00–23:00) can stretch the time: keep them, but flag for review.
      const diet = (e) => /diet|diæt|allerg|kost/i.test(e.name || '');
      const main = x.timed.filter((e) => !diet(e));
      if (main.length) {
        const start = Math.min(...main.map((e) => e.time.start));
        const end = Math.max(...main.map((e) => e.time.end));
        for (const e of x.timed.filter(diet)) {
          if (e.time.start < start || e.time.end > end) {
            add('warning', 'time', `Time is widened by “${e.name}” (${formatMinutes(e.time.start)}–${formatMinutes(e.time.end)}) — untick “Count time” on that row if it is not part of the conference.`);
          }
        }
      }
    }
  } else if (!fields.time.value.trim()) add('error', 'time', 'Time is missing.');
  else if (!TIME_INPUT.test(fields.time.value.trim())) add('warning', 'time', 'Time format not recognised (expected e.g. 08:00–17:00).');

  // Rooms
  if (!fields.rooms.value.trim()) add('warning', 'rooms', 'No function room.');

  // Pax
  if (fields.pax.source === 'pdf') {
    if (x.paxValues.length > 1) add('error', 'pax', `Conflicting EXP values (${x.paxValues.join(', ')}) — enter Pax manually.`);
    else if (x.paxValues.length === 0) add('error', 'pax', 'EXP is zero or missing — enter Pax manually.');
  } else if (!String(fields.pax.value).trim()) add('error', 'pax', 'Pax is missing.');
  else if (!/^\d+$/.test(String(fields.pax.value).trim())) add('warning', 'pax', 'Pax is not a whole number.');

  return { fields, issues, extracted: x };
}

/** Conference rows in the shape the PDF generator expects. */
export function conferenceRowsForPdf(conferences) {
  return conferences.map((c) => {
    const { fields } = deriveConference(c);
    return {
      name: fields.name.value.trim(),
      time: fields.time.value.trim().replace(/\s*-\s*/, '–'),
      rooms: fields.rooms.value.trim(),
      pax: String(fields.pax.value).trim(),
    };
  });
}
