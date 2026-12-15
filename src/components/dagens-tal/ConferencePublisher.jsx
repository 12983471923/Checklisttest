import React, { useEffect, useMemo, useState } from 'react';
import {
  AUDIENCE_OPTIONS, getAnnouncement, getDagensTalConferences,
  updateAnnouncement, writeConferenceAnnouncement,
} from '../../firebase/announcements';
import {
  preparePublishItems, publishConferences, findMissingConferences, reportIncompleteReason, DAGENS_TAL_SOURCE,
} from '../../utils/dagensTal/publishConferences';
import { formatConferenceTime } from '../../utils/announcementCategories';
import { formatDanishDate } from '../../utils/dagensTal/dates';

// Step 6 of Dagens Tal (admins only — the Firestore rules allow announcement
// writes for admins only). Publishes the reviewed conferences as Conference
// announcements. Only the final reviewed values are written; the PDFs never
// leave the browser.

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

export default function ConferencePublisher({ conferences, eventDate, reportDate, parsed, selection }) {
  const items = useMemo(
    () => (eventDate ? preparePublishItems(conferences, eventDate) : []),
    [conferences, eventDate],
  );
  const [picked, setPicked] = useState({});
  const [audience, setAudience] = useState('all');
  const [confirmed, setConfirmed] = useState(false);
  const [existing, setExisting] = useState(null);
  const [loadError, setLoadError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const [actionError, setActionError] = useState(null);
  const [refresh, setRefresh] = useState(0);

  // Already published Dagens Tal conferences for this event date (to show New / Update).
  useEffect(() => {
    if (!eventDate) return undefined;
    let live = true;
    setLoadError(null);
    getDagensTalConferences(eventDate)
      .then((docs) => { if (live) setExisting(docs); })
      .catch((err) => { if (live) { setExisting(null); setLoadError(err.message); } });
    return () => { live = false; };
  }, [eventDate, refresh]);

  // Any change to the reviewed data needs a fresh confirmation.
  useEffect(() => { setConfirmed(false); }, [conferences, eventDate, audience, picked]);
  useEffect(() => { setResult(null); setPicked({}); }, [eventDate]);

  const existingById = useMemo(() => new Map((existing || []).map((a) => [a.id, a])), [existing]);
  const isPicked = (item) => item.values.blocking.length === 0 && (picked[item.conf.id] ?? true);
  const selected = items.filter(isPicked);
  const audienceLabel = AUDIENCE_OPTIONS.find((o) => o.value === audience)?.label || audience;

  const incomplete = reportIncompleteReason({ parsed, selection, eventDate });
  const missing = existing && !incomplete ? findMissingConferences(existing, items.map((i) => i.id), eventDate) : [];

  if (!eventDate) return <p className="dt-empty">Choose the Dagens Tal date first.</p>;

  const publish = async () => {
    const n = selected.length;
    if (!window.confirm(`Publish ${plural(n, 'conference')} for ${formatDanishDate(eventDate)} to ${audienceLabel}?\n\nAlready published conferences are updated, not duplicated.`)) return;
    setBusy(true);
    setActionError(null);
    setResult(null);
    try {
      const res = await publishConferences(selected, { eventDate, reportDate, audience }, {
        get: getAnnouncement,
        write: writeConferenceAnnouncement,
      });
      setResult(res);
      setPicked({});
    } catch (err) {
      setActionError(`Publishing failed: ${err.message}`);
    } finally {
      setBusy(false);
      setRefresh((r) => r + 1);
    }
  };

  const deactivateMissing = async () => {
    const names = missing.map((a) => `• ${a.title}`).join('\n');
    if (!window.confirm(`Mark ${plural(missing.length, 'conference')} as inactive? Staff will no longer see ${missing.length === 1 ? 'it' : 'them'}. Nothing is deleted.\n\n${names}`)) return;
    setBusy(true);
    setActionError(null);
    try {
      for (const a of missing) {
        if (a.source === DAGENS_TAL_SOURCE) await updateAnnouncement(a.id, { isActive: false });
      }
    } catch (err) {
      setActionError(`Could not update: ${err.message}`);
    } finally {
      setBusy(false);
      setRefresh((r) => r + 1);
    }
  };

  const statusOf = (item) => {
    const prev = existingById.get(item.id);
    if (!existing) return null;
    if (!prev) return { cls: 'is-new', label: 'New' };
    if (prev.source !== DAGENS_TAL_SOURCE) return { cls: 'is-blocked', label: 'ID in use' };
    return { cls: 'is-update', label: prev.isActive === false ? 'Update · inactive' : 'Update' };
  };

  const done = result && (result.created.length + result.updated.length);

  return (
    <>
      {items.length === 0 ? (
        <p className="dt-empty">No conferences to publish for {formatDanishDate(eventDate)}.</p>
      ) : (
        <ul className="dt-pub-list">
          {items.map((item) => {
            const blocked = item.values.blocking.length > 0;
            const status = statusOf(item);
            const v = item.values;
            const time = formatConferenceTime(v);
            return (
              <li key={item.conf.id} className={`dt-pub-row${blocked ? ' is-blocked' : ''}`}>
                <label className="dt-pub-main">
                  <input
                    type="checkbox"
                    className="dt-check"
                    checked={isPicked(item)}
                    disabled={blocked || busy}
                    onChange={(e) => setPicked((p) => ({ ...p, [item.conf.id]: e.target.checked }))}
                  />
                  <span className="dt-pub-text">
                    <strong>{v.title || 'Unnamed conference'}</strong>
                    <span className="dt-pub-meta">
                      {[formatDanishDate(eventDate), time || 'no time', v.functionRooms.join(' · ') || 'no rooms', v.expectedPax ? `${v.expectedPax} pax` : 'no pax'].join('  ·  ')}
                    </span>
                    {blocked && <span className="dt-pub-why">Fix in step 3 first: {v.blocking.join(' ')}</span>}
                    {!blocked && v.notes.length > 0 && <span className="dt-pub-note">{plural(v.notes.length, 'review note')} — see step 3.</span>}
                  </span>
                </label>
                {status && <span className={`dt-pub-status ${status.cls}`}>{status.label}</span>}
              </li>
            );
          })}
        </ul>
      )}

      {loadError && (
        <div className="dt-banner is-warning" role="status">
          <span className="material-symbols-outlined" aria-hidden="true">cloud_off</span>
          <div>Could not check already published conferences: {loadError}</div>
        </div>
      )}

      {items.length > 0 && (
        <div className="dt-pub-controls">
          <div className="dt-field">
            <div className="dt-field-head"><label htmlFor="dt-pub-audience">Audience</label></div>
            <select id="dt-pub-audience" className="dt-input" value={audience} onChange={(e) => setAudience(e.target.value)} disabled={busy}>
              {AUDIENCE_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          </div>
          <label className="dt-ack">
            <input type="checkbox" className="dt-check" checked={confirmed} disabled={selected.length === 0 || busy} onChange={(e) => setConfirmed(e.target.checked)} />
            I have reviewed the selected conferences.
          </label>
          <div className="dt-generate-actions">
            <button type="button" className="ft-btn-primary" disabled={!confirmed || selected.length === 0 || busy} onClick={publish}>
              <span className="material-symbols-outlined" aria-hidden="true">campaign</span>
              {busy ? 'Publishing…' : `Publish ${plural(selected.length, 'conference')}`}
            </button>
          </div>
        </div>
      )}

      <div role="status" aria-live="polite">
        {result && (
          <div className={`dt-summary ${result.failed.length || result.skipped.length ? 'is-warning' : 'is-ok'}`}>
            <strong>
              {done ? `Published to ${audienceLabel}: ${result.created.length} new, ${result.updated.length} updated.` : 'Nothing was published.'}
            </strong>
            {result.skipped.length + result.failed.length > 0 && (
              <ul>
                {result.skipped.map((r) => <li key={`s-${r.id}`}>Skipped {r.title}: {r.reason}</li>)}
                {result.failed.map((r) => <li key={`f-${r.id}`}>Failed {r.title}: {r.reason}</li>)}
              </ul>
            )}
          </div>
        )}
      </div>
      {actionError && (
        <div className="dt-banner is-error" role="alert">
          <span className="material-symbols-outlined" aria-hidden="true">error</span>
          <div>{actionError}</div>
        </div>
      )}

      {missing.length > 0 && (
        <div className="dt-banner is-warning" role="status">
          <span className="material-symbols-outlined" aria-hidden="true">event_busy</span>
          <div>
            <strong>{plural(missing.length, 'published conference')} for {formatDanishDate(eventDate)} {missing.length === 1 ? 'is' : 'are'} no longer in this Event List:</strong>{' '}
            {missing.map((a) => a.title).join(', ')}. Check Opera before removing {missing.length === 1 ? 'it' : 'them'}.
            <div className="dt-banner-actions">
              <button type="button" className="ft-btn-ghost dt-btn-sm" disabled={busy} onClick={deactivateMissing}>Mark as inactive…</button>
            </div>
          </div>
        </div>
      )}
      {existing && existing.some((a) => a.isActive !== false) && incomplete && (
        <p className="dt-events-note">Removed conferences are not checked: {incomplete}</p>
      )}
    </>
  );
}
