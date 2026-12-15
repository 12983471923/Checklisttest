// Review cards per selected date, kept in memory only.
//
// Changing the Dagens Tal date never carries corrections to another date:
// edited cards are put aside under their own date, the new date gets fresh
// cards from the already-parsed Event List, and switching back restores the
// corrections (flagged, with a reset option in the UI). Loading a different
// Event List discards everything put aside, because it may no longer match.

import { conferenceFromBlock } from './conference.js';

export function createReviewSession() {
  return { parsed: null, date: null, list: [], dirty: false, restored: false, discarded: false, stash: {} };
}

/**
 * @param session  current session
 * @param parsed   parsed Event List object (identity marks "same upload") or null
 * @param date     selected Dagens Tal date (ISO) or ''
 * @param blocks   business blocks to show for that date
 */
export function selectReviewDate(session, { parsed, date, blocks }) {
  const sameUpload = session.parsed === parsed;
  const fresh = () => blocks.map(conferenceFromBlock);

  // Same upload and same date, but the block selection changed (e.g. "use anyway"):
  // rebuild the PDF cards and keep cards the user added by hand.
  if (sameUpload && session.date === date) {
    const manual = session.list.filter((c) => c.source === 'manual');
    return { ...session, list: [...fresh(), ...manual], dirty: manual.length > 0, restored: false };
  }

  const stash = sameUpload ? { ...session.stash } : {};
  const hadEdits = session.dirty || Object.keys(session.stash).length > 0;
  if (sameUpload && session.dirty && session.date) stash[session.date] = session.list;

  const base = { parsed, date, stash, discarded: !sameUpload && session.parsed !== null && hadEdits };
  if (date && stash[date]) {
    const list = stash[date];
    delete stash[date];
    return { ...base, list, dirty: true, restored: true };
  }
  return { ...base, list: fresh(), dirty: false, restored: false };
}

/** Any change made by the user to the current date's cards. */
export function editReviewList(session, list) {
  return { ...session, list, dirty: true };
}

/** Throws away the current date's corrections and rebuilds from the PDF. */
export function resetReviewDate(session, blocks) {
  return { ...session, list: blocks.map(conferenceFromBlock), dirty: false, restored: false };
}
