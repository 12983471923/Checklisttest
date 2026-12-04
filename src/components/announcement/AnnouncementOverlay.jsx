import React from 'react';
import { ANNOUNCEMENT_TYPES } from '../../firebase/announcements';

export default function AnnouncementOverlay({ announcements, onDismiss, onAcknowledge }) {
  if (!announcements || announcements.length === 0) return null;

  const ann = announcements[0];
  const typeInfo = ANNOUNCEMENT_TYPES[ann.type] || ANNOUNCEMENT_TYPES.info;
  const remaining = announcements.length - 1;

  return (
    <div className="ann-overlay-backdrop" role="dialog" aria-modal="true" aria-labelledby="ann-overlay-title">
      <div
        className={`ann-overlay-card ann-overlay-card--${ann.type}`}
        style={{
          backgroundColor: ann.backgroundColor || undefined,
          color:           ann.textColor       || undefined,
        }}
        role="document"
      >
        <div className="ann-overlay-header">
          <div className="ann-overlay-type-row">
            <span
              className="material-symbols-outlined ann-overlay-type-icon"
              style={{ color: typeInfo.color }}
            >
              {ann.iconName || typeInfo.icon}
            </span>
            <span className="ann-overlay-type-label" style={{ color: typeInfo.color }}>
              {typeInfo.label}
            </span>
          </div>
          {ann.allowDismissal !== false && (
            <button
              type="button"
              className="ann-overlay-close-btn"
              onClick={() => onDismiss(ann.id)}
              aria-label="Dismiss announcement"
            >
              <span className="material-symbols-outlined">close</span>
            </button>
          )}
        </div>

        <h2 id="ann-overlay-title" className="ann-overlay-title">{ann.title}</h2>
        <p className="ann-overlay-message">{ann.message}</p>

        {remaining > 0 && (
          <p className="ann-overlay-more-count">
            +{remaining} more notice{remaining !== 1 ? 's' : ''} pending
          </p>
        )}

        <div className="ann-overlay-footer">
          {ann.requireAcknowledgement ? (
            <button
              type="button"
              className="ann-overlay-ack-btn"
              onClick={() => onAcknowledge(ann.id)}
            >
              <span className="material-symbols-outlined">verified</span>
              I acknowledge this notice
            </button>
          ) : ann.allowDismissal !== false ? (
            <button
              type="button"
              className="ann-overlay-dismiss-btn"
              onClick={() => onDismiss(ann.id)}
            >
              Close
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}
