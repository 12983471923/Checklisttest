import React, { useEffect, useState } from 'react';
import { Timestamp } from 'firebase/firestore';
import {
  subscribeWelcomePopup,
  publishWelcomePopup,
  DEFAULT_WELCOME_POPUP,
} from '../../firebase/welcomePopup';
import WelcomePopupDisplay from '../WelcomePopupDisplay';
import './welcome-popup-admin.css';

const DRAFT_KEY = 'wp_admin_draft';

const AUDIENCE_OPTIONS = [
  { value: 'all',       label: 'All staff' },
  { value: 'reception', label: 'Reception only' },
  { value: 'hsk',       label: 'Housekeeping only' },
];

const DISPLAY_MODE_OPTIONS = [
  { value: 'always',           label: 'Every time the app opens' },
  { value: 'once_per_session', label: 'Once per browser session' },
  { value: 'once_per_user',    label: 'Once per user (remembered)' },
];

const SHADOW_OPTIONS = [
  { value: 'none', label: 'None' },
  { value: 'sm',   label: 'Small' },
  { value: 'lg',   label: 'Large' },
  { value: 'xl',   label: 'Extra large' },
];

const FONT_OPTIONS = [
  { value: '', label: 'Inherit (app default)' },
  { value: 'Inter, sans-serif', label: 'Inter' },
  { value: 'Georgia, serif', label: 'Georgia' },
  { value: 'Merriweather, serif', label: 'Merriweather' },
  { value: "'Playfair Display', serif", label: 'Playfair Display' },
  { value: 'system-ui, sans-serif', label: 'System UI' },
];

function strToTs(str) {
  if (!str) return null;
  return Timestamp.fromDate(new Date(str));
}
function tsToStr(ts) {
  if (!ts) return '';
  const d = ts.toDate ? ts.toDate() : new Date(ts.seconds * 1000);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

function ColorRow({ label, value, onChange, hint }) {
  const [hex, setHex] = useState(value || '#000000');
  useEffect(() => setHex(value || '#000000'), [value]);
  const valid = (v) => /^#[0-9A-Fa-f]{6}$/.test(v);
  return (
    <div className="wp-row">
      <span className="wp-label">{label}{hint && <span className="wp-hint">{hint}</span>}</span>
      <div className="wp-color-wrap">
        <input type="color" value={valid(hex) ? hex : '#000000'}
          onChange={e => { setHex(e.target.value); onChange(e.target.value); }} />
        <input type="text" className="wp-hex-input" value={hex} maxLength={7}
          onChange={e => { setHex(e.target.value); if (valid(e.target.value)) onChange(e.target.value); }}
          onBlur={() => { if (!valid(hex)) setHex(value || '#000000'); }} />
      </div>
    </div>
  );
}

function SliderRow({ label, min, max, step = 1, unit = 'px', value, onChange, hint }) {
  return (
    <div className="wp-row">
      <span className="wp-label">{label}{hint && <span className="wp-hint">{hint}</span>}</span>
      <div className="wp-slider-wrap">
        <input type="range" min={min} max={max} step={step} value={value}
          onChange={e => onChange(Number(e.target.value))} />
        <span className="wp-slider-val">{value}{unit}</span>
      </div>
    </div>
  );
}

function ToggleRow({ label, value, onChange, hint }) {
  return (
    <div className="wp-row wp-row-toggle">
      <span className="wp-label">{label}{hint && <span className="wp-hint">{hint}</span>}</span>
      <button type="button"
        className={`wp-toggle ${value ? 'wp-toggle-on' : ''}`}
        onClick={() => onChange(!value)}
        aria-pressed={value}
      >
        <span className="wp-toggle-knob" />
      </button>
    </div>
  );
}

export default function WelcomePopupSection() {
  const [published, setPublished] = useState(null);
  const [form, setForm] = useState(DEFAULT_WELCOME_POPUP);
  const [isDirty, setIsDirty] = useState(false);
  const [saveStatus, setSaveStatus] = useState(null); // null | 'saving' | 'saved' | 'error'
  const [startAtStr, setStartAtStr] = useState('');
  const [endAtStr, setEndAtStr] = useState('');

  // Load published config
  useEffect(() => {
    return subscribeWelcomePopup((cfg) => {
      setPublished(cfg);
      // On first load only — if no draft saved
      const draft = loadDraft();
      if (!draft) {
        setForm(cfg);
        setStartAtStr(tsToStr(cfg.startAt));
        setEndAtStr(tsToStr(cfg.endAt));
        setIsDirty(false);
      }
    });
  }, []);

  // Draft helpers
  const loadDraft = () => {
    try {
      const raw = localStorage.getItem(DRAFT_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch { return null; }
  };
  const saveDraftToStorage = (data) => {
    try { localStorage.setItem(DRAFT_KEY, JSON.stringify(data)); } catch {}
  };
  const clearDraft = () => { try { localStorage.removeItem(DRAFT_KEY); } catch {} };

  // Load draft on mount if present
  useEffect(() => {
    const draft = loadDraft();
    if (draft) {
      setForm({ ...DEFAULT_WELCOME_POPUP, ...draft });
      setStartAtStr(draft._startAtStr || '');
      setEndAtStr(draft._endAtStr || '');
      setIsDirty(true);
    }
  }, []);

  const set = (key, val) => {
    setForm(prev => {
      const next = { ...prev, [key]: val };
      saveDraftToStorage({ ...next, _startAtStr: startAtStr, _endAtStr: endAtStr });
      return next;
    });
    setIsDirty(true);
  };

  const setParagraph = (i, val) => {
    const next = [...(form.paragraphs || [])];
    next[i] = val;
    set('paragraphs', next);
  };

  const addParagraph = () => set('paragraphs', [...(form.paragraphs || []), '']);
  const removeParagraph = (i) => {
    const next = [...(form.paragraphs || [])];
    next.splice(i, 1);
    set('paragraphs', next);
  };

  const handleDateChange = (which, val) => {
    if (which === 'start') {
      setStartAtStr(val);
      setForm(prev => {
        const next = { ...prev, startAt: strToTs(val) };
        saveDraftToStorage({ ...next, _startAtStr: val, _endAtStr: endAtStr });
        return next;
      });
    } else {
      setEndAtStr(val);
      setForm(prev => {
        const next = { ...prev, endAt: strToTs(val) };
        saveDraftToStorage({ ...next, _startAtStr: startAtStr, _endAtStr: val });
        return next;
      });
    }
    setIsDirty(true);
  };

  const handlePublish = async () => {
    setSaveStatus('saving');
    try {
      const { _startAtStr: _s, _endAtStr: _e, ...data } = form;
      await publishWelcomePopup(data);
      clearDraft();
      setSaveStatus('saved');
      setIsDirty(false);
      setTimeout(() => setSaveStatus(null), 3000);
    } catch (err) {
      console.error('publishWelcomePopup error', err);
      setSaveStatus('error');
    }
  };

  const handleSaveDraft = () => {
    saveDraftToStorage({ ...form, _startAtStr: startAtStr, _endAtStr: endAtStr });
    setIsDirty(true);
    setSaveStatus('saved');
    setTimeout(() => setSaveStatus(null), 2000);
  };

  const handleDiscard = () => {
    clearDraft();
    if (published) {
      setForm(published);
      setStartAtStr(tsToStr(published.startAt));
      setEndAtStr(tsToStr(published.endAt));
    }
    setIsDirty(false);
    setSaveStatus(null);
  };

  const handleRestoreDefault = () => {
    clearDraft();
    setForm(DEFAULT_WELCOME_POPUP);
    setStartAtStr('');
    setEndAtStr('');
    setIsDirty(true);
    saveDraftToStorage({ ...DEFAULT_WELCOME_POPUP, _startAtStr: '', _endAtStr: '' });
  };

  return (
    <div className="wp-editor">
      <div className="wp-editor-header">
        <div>
          <h2 className="ts-section-title">
            <span className="material-symbols-outlined">waving_hand</span>
            Welcome Popup
          </h2>
          <p className="ts-section-desc">
            Customize the popup shown to staff when they first sign in.
            Publish to make changes live for all staff.
          </p>
        </div>
        <div className="wp-toolbar">
          {saveStatus && (
            <span className={`wp-status wp-status-${saveStatus}`}>
              {saveStatus === 'saving' ? 'Publishing…' : saveStatus === 'saved' ? '✓ Done' : '✗ Error'}
            </span>
          )}
          {isDirty && (
            <span className="wp-draft-badge">Draft</span>
          )}
          <button type="button" className="ts-btn-secondary" onClick={handleSaveDraft} title="Save draft to browser">
            Save Draft
          </button>
          <button type="button" className="ts-btn-secondary" onClick={handleDiscard} disabled={!isDirty}>
            Discard
          </button>
          <button type="button" className="ts-btn-secondary" onClick={handleRestoreDefault}>
            Restore Default
          </button>
          <button
            type="button"
            className="ts-btn-primary"
            onClick={handlePublish}
            disabled={saveStatus === 'saving'}
          >
            <span className="material-symbols-outlined">publish</span>
            Publish
          </button>
        </div>
      </div>

      <div className="wp-editor-body">
        {/* ── Left: controls ── */}
        <div className="wp-controls">

          {/* Visibility */}
          <section className="wp-section">
            <h3 className="wp-section-title">Visibility</h3>
            <ToggleRow label="Enable popup" value={form.isEnabled} onChange={v => set('isEnabled', v)} hint="Disable to hide from all staff" />
            <div className="wp-row">
              <span className="wp-label">Show to</span>
              <select className="wp-select" value={form.audience} onChange={e => set('audience', e.target.value)}>
                {AUDIENCE_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
            </div>
            <div className="wp-row">
              <span className="wp-label">Display frequency</span>
              <select className="wp-select" value={form.displayMode} onChange={e => set('displayMode', e.target.value)}>
                {DISPLAY_MODE_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
            </div>
            <div className="wp-row">
              <span className="wp-label">Start date <span className="wp-hint">optional</span></span>
              <input type="datetime-local" className="wp-date-input" value={startAtStr}
                onChange={e => handleDateChange('start', e.target.value)} />
            </div>
            <div className="wp-row">
              <span className="wp-label">End date <span className="wp-hint">optional</span></span>
              <input type="datetime-local" className="wp-date-input" value={endAtStr}
                onChange={e => handleDateChange('end', e.target.value)} />
            </div>
            <ToggleRow label="Allow dismissal" value={form.allowDismissal} onChange={v => set('allowDismissal', v)} hint="Show × close button" />
          </section>

          {/* Content */}
          <section className="wp-section">
            <h3 className="wp-section-title">Content</h3>
            <div className="wp-row wp-row-tall">
              <span className="wp-label">Title</span>
              <input type="text" className="wp-text-input" value={form.title}
                onChange={e => set('title', e.target.value)} placeholder="Popup title" maxLength={120} />
            </div>
            <div className="wp-row wp-row-tall">
              <span className="wp-label">Main message</span>
              <textarea className="wp-textarea" rows={3} value={form.message}
                onChange={e => set('message', e.target.value)} placeholder="Opening message…" maxLength={500} />
            </div>
            <div className="wp-paragraphs">
              <span className="wp-label" style={{ display: 'block', marginBottom: 6 }}>Additional paragraphs</span>
              {(form.paragraphs || []).map((p, i) => (
                <div key={i} className="wp-para-row">
                  <textarea className="wp-textarea" rows={2} value={p}
                    onChange={e => setParagraph(i, e.target.value)} placeholder={`Paragraph ${i + 1}…`} maxLength={500} />
                  <button type="button" className="wp-para-remove" onClick={() => removeParagraph(i)} aria-label="Remove paragraph">
                    <span className="material-symbols-outlined">delete</span>
                  </button>
                </div>
              ))}
              <button type="button" className="wp-add-para" onClick={addParagraph}>
                <span className="material-symbols-outlined">add</span> Add paragraph
              </button>
            </div>
            <div className="wp-row wp-row-tall">
              <span className="wp-label">Footer message</span>
              <input type="text" className="wp-text-input" value={form.footerMessage}
                onChange={e => set('footerMessage', e.target.value)} placeholder="Footer / sign-off text" maxLength={200} />
            </div>
            <ToggleRow label="Show button" value={form.showButton} onChange={v => set('showButton', v)} />
            {form.showButton && (
              <div className="wp-row wp-row-tall">
                <span className="wp-label">Button label</span>
                <input type="text" className="wp-text-input" value={form.buttonLabel}
                  onChange={e => set('buttonLabel', e.target.value)} placeholder="Let's Get Started!" maxLength={60} />
              </div>
            )}
          </section>

          {/* Appearance */}
          <section className="wp-section">
            <h3 className="wp-section-title">Appearance</h3>
            <ColorRow label="Background" value={form.backgroundColor} onChange={v => set('backgroundColor', v)} />
            <ColorRow label="Heading color" value={form.headingColor} onChange={v => set('headingColor', v)} />
            <ColorRow label="Text color" value={form.textColor} onChange={v => set('textColor', v)} />
            <ColorRow label="Footer color" value={form.footerColor} onChange={v => set('footerColor', v)} />
            {form.showButton && <>
              <ColorRow label="Button background" value={form.buttonBg} onChange={v => set('buttonBg', v)} />
              <ColorRow label="Button text" value={form.buttonColor} onChange={v => set('buttonColor', v)} />
            </>}
            <div className="wp-row">
              <span className="wp-label">Font family</span>
              <select className="wp-select" value={form.fontFamily} onChange={e => set('fontFamily', e.target.value)}>
                {FONT_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
            </div>
            <SliderRow label="Font size" min={12} max={22} value={form.fontSize} unit="px" onChange={v => set('fontSize', v)} />
            <SliderRow label="Max width" min={300} max={800} step={10} value={form.maxWidth} unit="px" onChange={v => set('maxWidth', v)} />
            <SliderRow label="Border radius" min={0} max={32} value={form.borderRadius} unit="px" onChange={v => set('borderRadius', v)} />
            <div className="wp-row">
              <span className="wp-label">Shadow</span>
              <select className="wp-select" value={form.shadow} onChange={e => set('shadow', e.target.value)}>
                {SHADOW_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
            </div>
          </section>
        </div>

        {/* ── Right: preview ── */}
        <div className="wp-preview-col">
          <div className="wp-preview-label">
            <span className="material-symbols-outlined">visibility</span>
            Live Preview
          </div>
          <div className="wp-preview-stage">
            <WelcomePopupDisplay config={form} onDismiss={() => {}} preview />
          </div>
          {!form.isEnabled && (
            <p className="wp-preview-disabled">Popup is disabled — staff will not see it.</p>
          )}
        </div>
      </div>
    </div>
  );
}
