import React, { useState, useRef, useEffect } from 'react';
import { ANNOUNCEMENT_TYPES } from '../../firebase/announcements';

export default function AnnouncementBell({ announcements, onReopen }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  // Close on outside click
  useEffect(() => {
    if (!open) return;
    const handleOutside = (e) => {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [open]);

  if (!announcements || announcements.length === 0) return null;

  const count = announcements.length;

  return (
    <div className="ann-bell-wrap" ref={ref}>
      <button
        type="button"
        className="ft-icon-btn ann-bell-btn"
        onClick={() => setOpen(o => !o)}
        title={`${count} dismissed notice${count !== 1 ? 's' : ''}`}
        aria-label={`${count} dismissed notification${count !== 1 ? 's' : ''}, click to review`}
        aria-expanded={open}
      >
        <span className="material-symbols-outlined">notifications</span>
        <span className="ann-bell-badge" aria-hidden="true">{count}</span>
      </button>

      {open && (
        <div className="ann-bell-panel" role="menu" aria-label="Dismissed notices">
          <div className="ann-bell-panel-header">
            <span>Dismissed Notices</span>
            <span className="ann-bell-panel-count">{count}</span>
          </div>
          {announcements.map(a => {
            const typeInfo = ANNOUNCEMENT_TYPES[a.type] || ANNOUNCEMENT_TYPES.info;
            return (
              <button
                key={a.id}
                type="button"
                className="ann-bell-item"
                role="menuitem"
                onClick={() => { onReopen(a.id); setOpen(false); }}
              >
                <span
                  className="material-symbols-outlined ann-bell-item-icon"
                  style={{ color: typeInfo.color }}
                >
                  {typeInfo.icon}
                </span>
                <span className="ann-bell-item-title">{a.title}</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
