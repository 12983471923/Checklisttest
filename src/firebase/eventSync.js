// Event synchronisation — fetches iCal feeds, merges with Firestore, archives expired events.
// Runs client-side, triggered by an authorised staff member.
// Never modifies events where source === 'manual' or source is absent.
// Safe to call repeatedly — idempotent by externalId.
// No Firebase Blaze plan required.

import { saveExploreContent } from './exploreContent';

// Copenhagen timezone for expiry comparisons
const CPH_TZ = 'Europe/Copenhagen';

// ----------------------------------------------------------------
// iCal feed registry
// Add entries here after verifying:
//   1. The URL is publicly accessible (no auth required).
//   2. The server sets CORS headers (Access-Control-Allow-Origin: *).
//      Test: open browser console, run fetch(url).then(r => r.text()).then(console.log)
//   3. The terms of service permit display in a third-party staff app.
//   4. The feed reliably includes BEGIN:VEVENT blocks.
// ----------------------------------------------------------------
export const ICAL_FEEDS = [
  // No feeds are active by default. Add verified feeds here. Example format:
  // {
  //   id: 'feed-id',                           // unique slug, used as externalId prefix
  //   name: 'Venue or Organisation Name',       // shown in staffTip and source badge
  //   url: 'https://example.com/events.ics',    // publicly accessible iCal URL
  //   attribution: 'Source: Venue Name',        // displayed to staff
  //   categoryId: 'events',                     // target Explore category
  // },
];

// ----------------------------------------------------------------
// Date helpers
// ----------------------------------------------------------------

const nowInCph = () => {
  // Returns a Date representing the current moment in Europe/Copenhagen
  return new Date(new Date().toLocaleString('en-US', { timeZone: CPH_TZ }));
};

const parseIcalDateValue = (value) => {
  // Input: "20241215", "20241215T120000", "20241215T120000Z", or "Europe/Copenhagen:20241215T120000"
  // Output: ISO string "2024-12-15T12:00:00" or null
  const clean = value.split(':').pop().replace(/Z$/, '').trim();
  if (!clean || clean.length < 8) return null;
  const datePart = clean.slice(0, 8);
  const timePart = clean.length >= 15 ? clean.slice(9, 15) : '000000';
  return (
    `${datePart.slice(0, 4)}-${datePart.slice(4, 6)}-${datePart.slice(6, 8)}` +
    `T${timePart.slice(0, 2)}:${timePart.slice(2, 4)}:${timePart.slice(4, 6)}`
  );
};

export const isEventExpired = (place) => {
  // Returns true if an auto-sourced event's end (or start) date has passed in Copenhagen time.
  // Manual events are never considered expired here.
  if (!place.source || place.source === 'manual') return false;
  if (place.type !== 'event') return false;
  const dateStr = place.endDate || place.startDate;
  if (!dateStr) return false;
  try {
    const end = new Date(dateStr);
    // Allow until end of day: add 1 day grace period
    end.setDate(end.getDate() + 1);
    return end < nowInCph();
  } catch {
    return false;
  }
};

// ----------------------------------------------------------------
// Minimal iCal parser
// Handles: folded lines, DTSTART/DTEND with and without TZID, SUMMARY,
// DESCRIPTION, LOCATION, URL, GEO, UID. Ignores unsupported properties.
// ----------------------------------------------------------------
const parseIcal = (text) => {
  // Unfold lines (RFC 5545 §3.1: continuation lines begin with space or tab)
  const unfolded = text
    .replace(/\r\n/g, '\n')
    .replace(/\n[ \t]/g, '');

  const events = [];
  let current = null;

  for (const rawLine of unfolded.split('\n')) {
    const line = rawLine.trimEnd();
    if (!line) continue;

    if (line === 'BEGIN:VEVENT') {
      current = {};
    } else if (line === 'END:VEVENT') {
      if (current && current.uid) events.push(current);
      current = null;
    } else if (current) {
      const sep = line.indexOf(':');
      if (sep < 0) continue;
      const rawKey = line.slice(0, sep).toUpperCase();
      const val = line.slice(sep + 1);
      const baseKey = rawKey.split(';')[0];

      switch (baseKey) {
        case 'UID':
          current.uid = val.trim();
          break;
        case 'SUMMARY':
          current.name = val.replace(/\\,/g, ',').replace(/\\;/g, ';').replace(/\\n/g, ' ').trim();
          break;
        case 'DTSTART':
          current.startDate = parseIcalDateValue(rawKey.includes(';') ? `${rawKey.split(';').slice(1).join(';')}:${val}` : val);
          break;
        case 'DTEND':
          current.endDate = parseIcalDateValue(rawKey.includes(';') ? `${rawKey.split(';').slice(1).join(';')}:${val}` : val);
          break;
        case 'DESCRIPTION':
          current.summary = val
            .replace(/\\n/g, ' ')
            .replace(/\\,/g, ',')
            .replace(/\\;/g, ';')
            .trim();
          break;
        case 'LOCATION':
          current.address = val.replace(/\\,/g, ',').trim();
          break;
        case 'URL':
          current.website = val.trim();
          break;
        case 'GEO': {
          // Format: lat;lng (semicolon-separated)
          const parts = val.split(';').map(Number);
          if (parts.length === 2 && !parts.some(isNaN)) {
            current.coords = parts;
          }
          break;
        }
        default:
          break;
      }
    }
  }

  return events.filter((e) => e.name && e.startDate);
};

// ----------------------------------------------------------------
// Feed fetcher
// Wraps each fetch in try/catch — a failed feed never affects existing data.
// ----------------------------------------------------------------
const fetchFeed = async (feed) => {
  try {
    const res = await fetch(feed.url, {
      cache: 'no-cache',
      headers: { Accept: 'text/calendar, text/plain, */*' },
    });
    if (!res.ok) {
      console.warn(`[EventSync] Feed "${feed.name}" returned ${res.status}`);
      return [];
    }
    const text = await res.text();
    if (!text.includes('BEGIN:VCALENDAR') || !text.includes('BEGIN:VEVENT')) {
      console.warn(`[EventSync] Feed "${feed.name}" does not appear to be a valid iCal feed`);
      return [];
    }

    return parseIcal(text).map((evt) => ({
      id: `ical-${feed.id}-${evt.uid.replace(/[^a-z0-9]/gi, '-').slice(0, 48).toLowerCase()}`,
      categoryId: feed.categoryId || 'events',
      type: 'event',
      source: `ical-${feed.id}`,
      externalId: `${feed.id}::${evt.uid}`,
      name: evt.name,
      icon: '🎟️',
      distance: '',
      address: evt.address || '',
      phone: '',
      email: '',
      website: evt.website || '',
      openingHours: '',
      summary: evt.summary || '',
      staffTip: feed.attribution || `Source: ${feed.name}`,
      tags: [],
      mapQuery: '',
      travelMode: 'transit',
      coords: evt.coords || null,
      coordsVerified: !!evt.coords,
      startDate: evt.startDate,
      endDate: evt.endDate || evt.startDate,
      syncedAt: new Date().toISOString(),
      order: 999,
      hidden: false,
      pinned: false,
      featured: false,
      status: 'published',
      updateSource: 'ical',
      lastUpdated: new Date().toISOString(),
      lastUpdatedBy: null,
      manualOverrides: {},
      pendingUpdate: null,
    }));
  } catch (err) {
    console.warn(`[EventSync] Feed "${feed.name}" fetch failed:`, err.message);
    return [];
  }
};

// ----------------------------------------------------------------
// Archive expired events (client-side, no Firestore write)
// Called on every Explore load to immediately hide stale events from display.
// ----------------------------------------------------------------
export const archiveExpiredEvents = (content) => {
  if (!content?.places) return content;

  let changed = false;
  const places = content.places.map((place) => {
    if (isEventExpired(place) && !place.hidden) {
      changed = true;
      return { ...place, hidden: true, status: 'archived' };
    }
    return place;
  });

  return changed ? { ...content, places } : content;
};

// ----------------------------------------------------------------
// Full event sync — fetches feeds, deduplicates, merges, archives expired.
// Writes updated content to Firestore via saveExploreContent.
// If any step fails, existing Firestore content is not overwritten.
// ----------------------------------------------------------------
export const runEventSync = async (existingContent) => {
  const now = new Date().toISOString();
  const places = existingContent?.places || [];

  // Step 1: Archive expired auto-sourced events
  const withExpiry = places.map((place) => {
    if (!place.source || place.source === 'manual') return place;
    if (place.type !== 'event' || place.hidden) return place;
    if (isEventExpired(place)) return { ...place, hidden: true, status: 'archived' };
    return place;
  });

  // Step 2: Fetch new events from verified iCal feeds
  let feedEvents = [];
  for (const feed of ICAL_FEEDS) {
    const events = await fetchFeed(feed);
    feedEvents = feedEvents.concat(events);
  }

  // Step 3: Build dedup sets
  const existingExtIds = new Set(withExpiry.filter((p) => p.externalId).map((p) => p.externalId));
  const existingNameDates = new Set(
    withExpiry
      .filter((p) => p.type === 'event' && p.name && p.startDate)
      .map((p) => `${p.name.toLowerCase().trim()}::${p.startDate.slice(0, 10)}`)
  );

  const genuinelyNew = feedEvents.filter((evt) => {
    if (existingExtIds.has(evt.externalId)) return false;
    return !existingNameDates.has(`${evt.name.toLowerCase().trim()}::${evt.startDate.slice(0, 10)}`);
  });

  // Step 4: Update existing auto-sourced events (name/dates may change upstream)
  const extIdToFeedEvent = Object.fromEntries(feedEvents.map((e) => [e.externalId, e]));
  const updated = withExpiry.map((place) => {
    if (!place.externalId || !place.source || place.source === 'manual') return place;
    const fresh = extIdToFeedEvent[place.externalId];
    if (!fresh) return place;
    return {
      ...place,
      name: fresh.name || place.name,
      summary: fresh.summary || place.summary,
      startDate: fresh.startDate,
      endDate: fresh.endDate || fresh.startDate,
      website: fresh.website || place.website,
      address: fresh.address || place.address,
      syncedAt: now,
      hidden: isEventExpired(fresh) ? true : place.hidden,
    };
  });

  // Step 5: Append genuinely new events
  const merged = [...updated, ...genuinelyNew];

  // Step 6: Save to Firestore
  return saveExploreContent({
    ...(existingContent || {}),
    places: merged,
    lastEventSync: now,
    lastEventSyncStatus: 'ok',
  });
};
