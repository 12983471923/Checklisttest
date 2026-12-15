import React, { useState, useRef, useEffect } from 'react';
import { ANNOUNCEMENT_TYPES } from '../../firebase/announcements';
import ConferenceCard from './ConferenceCard';

export default function AnnouncementBell({ announcements, conferences = [], onReopen }) {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState('notices');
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

  const count = announcements?.length || 0;
  const confCount = conferences.length;
  if (count === 0 && confCount === 0) return null;

  // Notices tab only when there are dismissed notices; otherwise straight to Conferences.
  const activeTab = count === 0 ? 'conferences' : confCount === 0 ? 'notices' : tab;
  const toggle = () => {
    if (!open) setTab(count > 0 ? 'notices' : 'conferences');
    setOpen(o => !o);
  };

  const label = [
    count > 0 && `${count} dismissed notice${count !== 1 ? 's' : ''}`,
    confCount > 0 && `${confCount} upcoming conference${confCount !== 1 ? 's' : ''}`,
  ].filter(Boolean).join(', ');

  return (
    <div className="ann-bell-wrap" ref={ref}>
      <button
        type="button"
        className="ft-icon-btn ann-bell-btn"
        onClick={toggle}
        title={label}
        aria-label={`${label}, click to review`}
        aria-expanded={open}
      >
        <span className="material-symbols-outlined">notifications</span>
        {count > 0 && <span className="ann-bell-badge" aria-hidden="true">{count}</span>}
      </button>

      {open && (
        <div className={`ann-bell-panel${confCount > 0 ? ' ann-bell-panel--wide' : ''}`} aria-label="Announcements">
          {count > 0 && confCount > 0 ? (
            <div className="ann-bell-tabs" role="tablist" aria-label="Announcement categories">
              <button
                type="button" role="tab" aria-selected={activeTab === 'notices'}
                className={`ann-bell-tab${activeTab === 'notices' ? ' is-active' : ''}`}
                onClick={() => setTab('notices')}
              >
                Notices <span className="ann-bell-tab-count">{count}</span>
              </button>
              <button
                type="button" role="tab" aria-selected={activeTab === 'conferences'}
                className={`ann-bell-tab${activeTab === 'conferences' ? ' is-active' : ''}`}
                onClick={() => setTab('conferences')}
              >
                Conferences <span className="ann-bell-tab-count">{confCount}</span>
              </button>
            </div>
          ) : (
            <div className="ann-bell-panel-header">
              <span>{activeTab === 'notices' ? 'Dismissed Notices' : 'Upcoming Conferences'}</span>
              <span className={`ann-bell-panel-count${activeTab === 'conferences' ? ' is-neutral' : ''}`}>
                {activeTab === 'notices' ? count : confCount}
              </span>
            </div>
          )}

          {activeTab === 'notices' ? (
            <div role="menu" aria-label="Dismissed notices">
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
          ) : (
            <div className="ann-bell-conf-list">
              {conferences.map(c => <ConferenceCard key={c.id} conference={c} compact />)}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
