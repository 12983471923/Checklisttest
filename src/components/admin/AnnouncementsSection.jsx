import React, { useState, useEffect } from 'react';
import { Timestamp } from 'firebase/firestore';
import {
  subscribeAllAnnouncements,
  subscribeAnnouncementAcks,
  createAnnouncement,
  updateAnnouncement,
  deleteAnnouncement,
  ANNOUNCEMENT_TYPES,
  AUDIENCE_OPTIONS,
  DISPLAY_MODES,
} from '../../firebase/announcements';

const EMPTY_FORM = {
  title: '',
  message: '',
  type: 'info',
  audience: 'all',
  priority: 3,
  backgroundColor: '#ffffff',
  textColor: '#1a1c1c',
  iconName: '',
  displayMode: 'once',
  requireAcknowledgement: false,
  allowDismissal: true,
  isActive: true,
  startAtStr: '',
  expiresAtStr: '',
};

function strToTimestamp(str) {
  if (!str) return null;
  return Timestamp.fromDate(new Date(str));
}

function timestampToStr(ts) {
  if (!ts) return '';
  const d = ts.toDate ? ts.toDate() : new Date(ts.seconds * 1000);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

function statusFor(a) {
  if (!a.isActive) return { label: 'Inactive',  cls: 'ann-status-inactive' };
  const now = new Date();
  if (a.startAt?.toDate && a.startAt.toDate() > now)   return { label: 'Scheduled', cls: 'ann-status-scheduled' };
  if (a.expiresAt?.toDate && a.expiresAt.toDate() < now) return { label: 'Expired',   cls: 'ann-status-expired' };
  return { label: 'Active', cls: 'ann-status-active' };
}

function AcksPanel({ announcementId, onClose }) {
  const [acks, setAcks] = useState([]);
  useEffect(() => subscribeAnnouncementAcks(announcementId, setAcks), [announcementId]);
  return (
    <div className="ann-acks-panel">
      <div className="ann-acks-header">
        <h4>
          <span className="material-symbols-outlined">verified</span>
          Acknowledgements ({acks.length})
        </h4>
        <button type="button" className="ann-acks-close" onClick={onClose}>
          <span className="material-symbols-outlined">close</span>
        </button>
      </div>
      {acks.length === 0 ? (
        <p className="ann-acks-empty">No acknowledgements recorded yet</p>
      ) : (
        <ul className="ann-acks-list">
          {acks.map(a => (
            <li key={a.userId}>
              <span className="material-symbols-outlined">check_circle</span>
              <span className="ann-acks-name">{a.userName}</span>
              <span className="ann-acks-role">{a.role}</span>
              <span className="ann-acks-time">
                {a.acknowledgedAt?.toDate
                  ? a.acknowledgedAt.toDate().toLocaleString([], { dateStyle: 'short', timeStyle: 'short' })
                  : '—'}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function AnnouncementForm({ initial, onSave, onCancel, saving }) {
  const [form, setForm] = useState(initial);
  const set = (k, v) => setForm(prev => ({ ...prev, [k]: v }));

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.title.trim() || !form.message.trim()) return;
    const { startAtStr, expiresAtStr, ...rest } = form;
    await onSave({
      ...rest,
      startAt:   strToTimestamp(startAtStr),
      expiresAt: strToTimestamp(expiresAtStr),
    });
  };

  return (
    <form className="ann-form" onSubmit={handleSubmit}>

      <div className="ann-form-row ann-form-row-full">
        <label className="ann-form-label">Type</label>
        <div className="ann-type-btns">
          {Object.entries(ANNOUNCEMENT_TYPES).map(([k, v]) => (
            <button
              key={k}
              type="button"
              className={`ann-type-btn ${form.type === k ? 'is-active' : ''}`}
              style={{ '--ann-type-color': v.color }}
              onClick={() => set('type', k)}
            >
              <span className="material-symbols-outlined">{v.icon}</span>
              {v.label}
            </button>
          ))}
        </div>
      </div>

      <div className="ann-form-row ann-form-row-full">
        <label className="ann-form-label" htmlFor="ann-title">
          Title <span className="ann-required">*</span>
        </label>
        <input
          id="ann-title"
          type="text"
          className="ann-input"
          value={form.title}
          onChange={e => set('title', e.target.value)}
          maxLength={100}
          required
          placeholder="e.g. Fire drill on Tuesday 14:00"
        />
      </div>

      <div className="ann-form-row ann-form-row-full">
        <label className="ann-form-label" htmlFor="ann-message">
          Message <span className="ann-required">*</span>
        </label>
        <textarea
          id="ann-message"
          className="ann-textarea"
          value={form.message}
          onChange={e => set('message', e.target.value)}
          maxLength={1000}
          rows={3}
          required
          placeholder="Full announcement text…"
        />
      </div>

      <div className="ann-form-2col">
        <div className="ann-form-row">
          <label className="ann-form-label" htmlFor="ann-audience">Audience</label>
          <select id="ann-audience" className="ann-select" value={form.audience} onChange={e => set('audience', e.target.value)}>
            {AUDIENCE_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        </div>
        <div className="ann-form-row">
          <label className="ann-form-label">Priority (1 low – 5 high)</label>
          <div className="ann-priority-btns">
            {[1, 2, 3, 4, 5].map(n => (
              <button
                key={n}
                type="button"
                className={`ann-prio-btn ${form.priority === n ? 'is-active' : ''}`}
                onClick={() => set('priority', n)}
              >
                {n}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="ann-form-2col">
        <div className="ann-form-row">
          <label className="ann-form-label" htmlFor="ann-bg">Background Colour</label>
          <div className="ann-color-row">
            <input id="ann-bg" type="color" value={form.backgroundColor} onChange={e => set('backgroundColor', e.target.value)} />
            <span className="ann-color-hex">{form.backgroundColor}</span>
          </div>
        </div>
        <div className="ann-form-row">
          <label className="ann-form-label" htmlFor="ann-fg">Text Colour</label>
          <div className="ann-color-row">
            <input id="ann-fg" type="color" value={form.textColor} onChange={e => set('textColor', e.target.value)} />
            <span className="ann-color-hex">{form.textColor}</span>
          </div>
        </div>
      </div>

      <div className="ann-form-row ann-form-row-full">
        <label className="ann-form-label" htmlFor="ann-display-mode">Display Mode</label>
        <select id="ann-display-mode" className="ann-select" value={form.displayMode} onChange={e => set('displayMode', e.target.value)}>
          {DISPLAY_MODES.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      </div>

      <div className="ann-form-2col">
        <div className="ann-form-row">
          <label className="ann-form-label" htmlFor="ann-start">Starts</label>
          <input
            id="ann-start"
            type="datetime-local"
            className="ann-input"
            value={form.startAtStr}
            onChange={e => set('startAtStr', e.target.value)}
          />
        </div>
        <div className="ann-form-row">
          <label className="ann-form-label" htmlFor="ann-expires">Expires (optional)</label>
          <input
            id="ann-expires"
            type="datetime-local"
            className="ann-input"
            value={form.expiresAtStr}
            onChange={e => set('expiresAtStr', e.target.value)}
          />
        </div>
      </div>

      <div className="ann-form-checks">
        <label className="ann-check-label">
          <input type="checkbox" checked={form.requireAcknowledgement} onChange={e => set('requireAcknowledgement', e.target.checked)} />
          Require explicit acknowledgement from each staff member
        </label>
        <label className="ann-check-label">
          <input type="checkbox" checked={form.allowDismissal} onChange={e => set('allowDismissal', e.target.checked)} />
          Allow staff to dismiss without acknowledging
        </label>
        <label className="ann-check-label">
          <input type="checkbox" checked={form.isActive} onChange={e => set('isActive', e.target.checked)} />
          Publish immediately (uncheck to save as draft)
        </label>
      </div>

      <div className="ann-form-footer">
        <button type="button" className="ann-btn ann-btn-ghost" onClick={onCancel}>Cancel</button>
        <button type="submit" className="ann-btn ann-btn-primary" disabled={saving}>
          {saving ? 'Saving…' : initial.id ? 'Save Changes' : 'Create Announcement'}
        </button>
      </div>
    </form>
  );
}

export default function AnnouncementsSection() {
  const [announcements, setAnnouncements] = useState([]);
  const [editing, setEditing] = useState(null); // null=list, 'new'=new form, {...ann}=edit
  const [viewAcks, setViewAcks] = useState(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => subscribeAllAnnouncements(setAnnouncements), []);

  const handleCreate = async (data) => {
    setSaving(true);
    try { await createAnnouncement(data); setEditing(null); }
    finally { setSaving(false); }
  };

  const handleUpdate = async (data) => {
    setSaving(true);
    try { await updateAnnouncement(editing.id, data); setEditing(null); }
    finally { setSaving(false); }
  };

  const handleDelete = async (id) => {
    if (!window.confirm('Delete this announcement permanently? This cannot be undone.')) return;
    await deleteAnnouncement(id);
  };

  const handleToggleActive = async (a) => {
    await updateAnnouncement(a.id, { isActive: !a.isActive });
  };

  if (editing === 'new') {
    return (
      <div className="ann-wrapper">
        <div className="ann-form-page-header">
          <button type="button" className="ann-back-btn" onClick={() => setEditing(null)}>
            <span className="material-symbols-outlined">arrow_back</span> Back
          </button>
          <h2>New Announcement</h2>
        </div>
        <AnnouncementForm initial={{ ...EMPTY_FORM }} onSave={handleCreate} onCancel={() => setEditing(null)} saving={saving} />
      </div>
    );
  }

  if (editing && editing !== 'new') {
    return (
      <div className="ann-wrapper">
        <div className="ann-form-page-header">
          <button type="button" className="ann-back-btn" onClick={() => setEditing(null)}>
            <span className="material-symbols-outlined">arrow_back</span> Back
          </button>
          <h2>Edit Announcement</h2>
        </div>
        <AnnouncementForm
          initial={{
            ...EMPTY_FORM,
            ...editing,
            startAtStr:   timestampToStr(editing.startAt),
            expiresAtStr: timestampToStr(editing.expiresAt),
          }}
          onSave={handleUpdate}
          onCancel={() => setEditing(null)}
          saving={saving}
        />
      </div>
    );
  }

  return (
    <div className="ann-wrapper">
      <div className="ann-page-header">
        <div className="ann-page-header-title">
          <span className="material-symbols-outlined">campaign</span>
          <div>
            <h2>Announcements</h2>
            <p>Create and manage staff notices, alerts and operational updates</p>
          </div>
        </div>
        <button type="button" className="ann-btn ann-btn-primary" onClick={() => setEditing('new')}>
          <span className="material-symbols-outlined">add</span>
          New Announcement
        </button>
      </div>

      {announcements.length === 0 ? (
        <div className="ann-empty-state">
          <span className="material-symbols-outlined">campaign</span>
          <p>No announcements yet. Create the first one above.</p>
        </div>
      ) : (
        <div className="ann-list">
          {announcements.map(a => {
            const status   = statusFor(a);
            const typeInfo = ANNOUNCEMENT_TYPES[a.type] || ANNOUNCEMENT_TYPES.info;
            return (
              <div key={a.id} className={`ann-card ${!a.isActive ? 'ann-card-inactive' : ''}`}>
                <div className="ann-card-main">
                  <span
                    className="material-symbols-outlined ann-card-type-icon"
                    style={{ color: typeInfo.color }}
                  >
                    {typeInfo.icon}
                  </span>
                  <div className="ann-card-body">
                    <div className="ann-card-row1">
                      <span className="ann-card-title">{a.title}</span>
                      <span className={`ann-status-chip ${status.cls}`}>{status.label}</span>
                    </div>
                    <p className="ann-card-message">{a.message}</p>
                    <div className="ann-card-meta">
                      <span className="ann-meta-chip">
                        <span className="material-symbols-outlined">group</span>
                        {AUDIENCE_OPTIONS.find(o => o.value === a.audience)?.label || a.audience}
                      </span>
                      <span className="ann-meta-chip">
                        <span className="material-symbols-outlined">visibility</span>
                        {DISPLAY_MODES.find(o => o.value === a.displayMode)?.label || a.displayMode}
                      </span>
                      {a.requireAcknowledgement && (
                        <span className="ann-meta-chip ann-meta-chip-warn">
                          <span className="material-symbols-outlined">verified</span>
                          Requires ack
                        </span>
                      )}
                      {a.priority >= 4 && (
                        <span className="ann-meta-chip ann-meta-chip-urgent">
                          <span className="material-symbols-outlined">priority_high</span>
                          Priority {a.priority}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="ann-card-actions">
                    <button
                      type="button"
                      className={`ann-action-btn ${viewAcks === a.id ? 'is-active' : ''}`}
                      title="View acknowledgements"
                      onClick={() => setViewAcks(viewAcks === a.id ? null : a.id)}
                    >
                      <span className="material-symbols-outlined">verified</span>
                    </button>
                    <button
                      type="button"
                      className="ann-action-btn"
                      title={a.isActive ? 'Unpublish' : 'Publish'}
                      onClick={() => handleToggleActive(a)}
                    >
                      <span className="material-symbols-outlined">{a.isActive ? 'unpublished' : 'publish'}</span>
                    </button>
                    <button
                      type="button"
                      className="ann-action-btn"
                      title="Edit"
                      onClick={() => setEditing(a)}
                    >
                      <span className="material-symbols-outlined">edit</span>
                    </button>
                    <button
                      type="button"
                      className="ann-action-btn ann-action-btn-danger"
                      title="Delete"
                      onClick={() => handleDelete(a.id)}
                    >
                      <span className="material-symbols-outlined">delete</span>
                    </button>
                  </div>
                </div>
                {viewAcks === a.id && (
                  <AcksPanel announcementId={a.id} onClose={() => setViewAcks(null)} />
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
