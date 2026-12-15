import React from 'react';
import {
  formatConferenceDate, formatConferenceTime, relativeDayLabel,
} from '../../utils/announcementCategories';

// Structured card for Conference announcements (staff bell + admin list).
// Calm, informational styling — deliberately not an alert.
export default function ConferenceCard({ conference, compact = false }) {
  const c = conference;
  const rooms = Array.isArray(c.functionRooms) ? c.functionRooms.filter(Boolean) : [];
  const time = formatConferenceTime(c);
  const day = relativeDayLabel(c.eventDate);
  const hasPax = Number.isFinite(c.expectedPax) && c.expectedPax > 0;

  return (
    <article className={`conf-card${compact ? ' conf-card--compact' : ''}`} aria-label={c.title}>
      <header className="conf-card-head">
        <h3 className="conf-card-title">{c.title}</h3>
        {day && <span className="conf-card-day">{day}</span>}
      </header>
      <p className="conf-card-when">
        <span className="material-symbols-outlined" aria-hidden="true">calendar_today</span>
        <span>{formatConferenceDate(c.eventDate) || 'Date not set'}</span>
        {time && (
          <>
            <span className="conf-card-dot" aria-hidden="true">·</span>
            <span className="conf-card-time">{time}</span>
          </>
        )}
      </p>
      <dl className="conf-card-facts">
        <div>
          <dt>Function rooms</dt>
          <dd>{rooms.length ? rooms.join(' · ') : '—'}</dd>
        </div>
        <div>
          <dt>Expected participants</dt>
          <dd className="conf-card-pax">{hasPax ? c.expectedPax : '—'}</dd>
        </div>
      </dl>
      {c.message && <p className="conf-card-notes">{c.message}</p>}
    </article>
  );
}
