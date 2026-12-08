import React, { useState, useEffect, useRef } from 'react';
import {
  DEFAULT_THEME,
  FONT_OPTIONS,
  SHADOW_OPTIONS,
  BUILT_IN_PRESETS,
  CHRISTMAS_PRESETS,
  subscribeAppTheme,
  saveAppTheme,
  resetAppTheme,
} from '../../firebase/appTheme';
import { buildThemeCSS } from '../../hooks/useAppTheme';

// ─── Reusable form controls ────────────────────────────────────────────────

function ColorRow({ label, value, onChange, hint }) {
  const [inputVal, setInputVal] = useState(value || '#000000');

  useEffect(() => { setInputVal(value || '#000000'); }, [value]);

  const isValidHex = (v) => /^#[0-9A-Fa-f]{6}$/.test(v);

  const handleHex = (e) => {
    const v = e.target.value;
    setInputVal(v);
    if (isValidHex(v)) onChange(v);
  };

  const handleBlur = () => {
    if (!isValidHex(inputVal)) setInputVal(value || '#000000');
  };

  const safeVal = isValidHex(inputVal) ? inputVal : (value || '#000000');

  return (
    <div className="ts-row">
      <span className="ts-label">
        {label}
        {hint && <span className="ts-row-hint">{hint}</span>}
      </span>
      <div className="ts-color-wrap">
        <input
          type="color"
          value={safeVal}
          onChange={e => { setInputVal(e.target.value); onChange(e.target.value); }}
        />
        <input
          type="text"
          className="ts-hex-input"
          value={inputVal}
          onChange={handleHex}
          onBlur={handleBlur}
          maxLength={7}
          spellCheck={false}
          aria-label={`${label} hex value`}
        />
      </div>
    </div>
  );
}

function SliderRow({ label, value, min, max, step = 1, unit = '', hint, onChange }) {
  return (
    <div className="ts-row">
      <span className="ts-label">
        {label}
        {hint && <span className="ts-row-hint">{hint}</span>}
      </span>
      <div className="ts-slider-wrap">
        <input
          type="range"
          min={min} max={max} step={step} value={value}
          onChange={e => onChange(Number(e.target.value))}
        />
        <span className="ts-slider-value">
          {unit === 'px' && value >= 50 && max >= 50 ? 'Pill' : `${value}${unit}`}
        </span>
      </div>
    </div>
  );
}

function SelectRow({ label, value, options, onChange }) {
  return (
    <div className="ts-row">
      <span className="ts-label">{label}</span>
      <select className="ts-select" value={value} onChange={e => onChange(e.target.value)}>
        {options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </div>
  );
}

// ─── Live preview ──────────────────────────────────────────────────────────

function ThemePreview({ theme, isDark }) {
  const css = buildThemeCSS(theme, '.ts-preview-root');
  return (
    <div className="ts-preview-root">
      <style>{css}</style>

      <div className="ts-pv-label">{isDark ? '🌙 Dark Mode Preview' : 'Live Preview'}</div>

      {/* Typography */}
      <div className="ts-pv-block">
        <div className="ts-pv-block-title">Typography</div>
        <div className="ts-pv-heading">Falkoner Hotel</div>
        <div className="ts-pv-body">Guest services · Reception dashboard for all shift operations and task management.</div>
      </div>

      {/* Buttons */}
      <div className="ts-pv-block">
        <div className="ts-pv-block-title">Buttons</div>
        <div className="ts-pv-buttons">
          <button type="button" className="ts-pv-btn ts-pv-btn-primary">Primary</button>
          <button type="button" className="ts-pv-btn ts-pv-btn-secondary">Secondary</button>
          <button type="button" className="ts-pv-btn ts-pv-btn-ghost">Ghost</button>
        </div>
      </div>

      {/* Card */}
      <div className="ts-pv-block">
        <div className="ts-pv-block-title">Card</div>
        <div className="ts-pv-card">
          <div className="ts-pv-card-row">
            <span className="material-symbols-outlined ts-pv-card-icon">hotel</span>
            <div>
              <div className="ts-pv-card-title">Room 204 · Check-in</div>
              <div className="ts-pv-card-sub">Guest: J. Andersen · 14:00</div>
            </div>
          </div>
        </div>
      </div>

      {/* Nav item */}
      <div className="ts-pv-block">
        <div className="ts-pv-block-title">Navigation</div>
        <div className="ts-pv-nav">
          <div className="ts-pv-nav-item ts-pv-nav-active">
            <span className="material-symbols-outlined">checklist</span>
            <span>Checklist</span>
          </div>
          <div className="ts-pv-nav-item">
            <span className="material-symbols-outlined">notes</span>
            <span>Handover</span>
          </div>
        </div>
      </div>

      {/* Task list */}
      <div className="ts-pv-block">
        <div className="ts-pv-block-title">Checklist Tasks</div>
        <div className="ts-pv-tasks">
          {[
            { label: 'Check guest arrivals',     cls: '' },
            { label: 'Room 204 inspection',      cls: 'is-complete',    icon: 'check_circle' },
            { label: 'Fire alarm — urgent',      cls: 'is-critical',    icon: 'priority_high' },
            { label: 'Breakfast setup',          cls: 'is-in-progress', icon: 'pending' },
            { label: 'Key card stock',           cls: 'is-warning',     icon: 'warning' },
            { label: 'Lobby flowers replaced',   cls: 'is-success',     icon: 'check' },
          ].map((t, i) => (
            <div key={i} className={`ts-pv-task ft-task-row ${t.cls}`}>
              <span className="material-symbols-outlined ts-pv-task-icon">
                {t.icon || 'radio_button_unchecked'}
              </span>
              <span className="ts-pv-task-text">{t.label}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Form input */}
      <div className="ts-pv-block">
        <div className="ts-pv-block-title">Form Input</div>
        <input
          className="ts-pv-input"
          type="text"
          placeholder="Add a handover note…"
          readOnly
        />
      </div>

      {/* Status badges */}
      <div className="ts-pv-block">
        <div className="ts-pv-block-title">Status</div>
        <div className="ts-pv-badges">
          <span className="ts-pv-badge ts-pv-badge-success">Completed</span>
          <span className="ts-pv-badge ts-pv-badge-warning">Pending</span>
          <span className="ts-pv-badge ts-pv-badge-error">Urgent</span>
        </div>
      </div>
    </div>
  );
}

// ─── Main component ────────────────────────────────────────────────────────

const SECTION_IDS = {
  Colors:     'ts-sec-colors',
  Typography: 'ts-sec-typography',
  Shapes:     'ts-sec-shapes',
  Tasks:      'ts-sec-tasks',
  Presets:    'ts-sec-presets',
  Christmas:  'ts-sec-christmas',
};

export default function ThemeStudioSection() {
  const [publishedTheme, setPublishedTheme] = useState(null);
  const [form, setForm] = useState({ ...DEFAULT_THEME });
  const [isDirty, setIsDirty] = useState(false);
  const [status, setStatus] = useState(null);
  const [hoveredPreset, setHoveredPreset] = useState(null);
  const [activePresetName, setActivePresetName] = useState(null);
  const [modeTab, setModeTab] = useState('light');
  const formColRef = useRef(null);

  useEffect(() => {
    return subscribeAppTheme((theme) => {
      setPublishedTheme(theme);
      setForm(theme ? { ...DEFAULT_THEME, ...theme } : { ...DEFAULT_THEME });
      setIsDirty(false);
    });
  }, []);

  // Light-mode setters
  const set = (key, value) => {
    setForm(prev => ({ ...prev, [key]: value }));
    setIsDirty(true);
    setActivePresetName(null);
  };

  const setNested = (key, sub, value) => {
    setForm(prev => ({ ...prev, [key]: { ...(prev[key] || {}), [sub]: value } }));
    setIsDirty(true);
    setActivePresetName(null);
  };

  // Dark-mode setters
  const setDark = (key, value) => {
    setForm(prev => ({
      ...prev,
      dark: { ...(prev.dark || DEFAULT_THEME.dark || {}), [key]: value },
    }));
    setIsDirty(true);
    setActivePresetName(null);
  };

  const setDarkNested = (key, sub, value) => {
    setForm(prev => {
      const prevDark = prev.dark || DEFAULT_THEME.dark || {};
      return {
        ...prev,
        dark: { ...prevDark, [key]: { ...(prevDark[key] || {}), [sub]: value } },
      };
    });
    setIsDirty(true);
    setActivePresetName(null);
  };

  const flash = (s) => {
    setStatus(s);
    if (s === 'saved' || s === 'error') setTimeout(() => setStatus(null), 2500);
  };

  const handlePublish = async () => {
    flash('saving');
    try {
      await saveAppTheme(form);
      setIsDirty(false);
      flash('saved');
    } catch (e) {
      console.error('saveAppTheme', e);
      flash('error');
    }
  };

  const handleReset = async () => {
    if (!window.confirm('Reset to FROTASK defaults? This removes all appearance customisations for all staff.')) return;
    flash('saving');
    try {
      await resetAppTheme();
      setForm({ ...DEFAULT_THEME });
      setIsDirty(false);
      flash('saved');
    } catch (e) {
      console.error('resetAppTheme', e);
      flash('error');
    }
  };

  const handleDiscard = () => {
    setForm(publishedTheme ? { ...DEFAULT_THEME, ...publishedTheme } : { ...DEFAULT_THEME });
    setIsDirty(false);
    setStatus(null);
    setActivePresetName(null);
  };

  const handleRestoreLight = () => {
    if (!window.confirm('Restore Light Mode to default colors? Dark mode settings are unaffected.')) return;
    setForm(prev => ({
      ...DEFAULT_THEME,
      dark: prev.dark || DEFAULT_THEME.dark,
      presets: prev.presets || [],
      xmasEnabled: prev.xmasEnabled,
      xmasIntensity: prev.xmasIntensity,
    }));
    setIsDirty(true);
    setActivePresetName(null);
  };

  const handleRestoreDark = () => {
    if (!window.confirm('Restore Dark Mode to default colors? Light mode settings are unaffected.')) return;
    setForm(prev => ({ ...prev, dark: { ...DEFAULT_THEME.dark } }));
    setIsDirty(true);
    setActivePresetName(null);
  };

  // Applying a preset preserves the current dark config unless the preset has its own dark palette.
  const handleApplyBuiltIn = (preset) => {
    const { name: _n, description: _d, swatch: _s, mode: _m, dark: darkOverride, ...vals } = preset;
    setForm(prev => ({
      ...DEFAULT_THEME,
      ...vals,
      presets: prev.presets || [],
      dark: darkOverride !== undefined ? darkOverride : (prev.dark || DEFAULT_THEME.dark),
    }));
    setIsDirty(true);
    setActivePresetName(preset.name);
  };

  const handleSavePreset = () => {
    const name = window.prompt('Preset name:');
    if (!name?.trim()) return;
    const { presets = [], ...rest } = form;
    set('presets', [...presets, { name: name.trim(), ...rest, savedAt: Date.now() }]);
  };

  const handleLoadPreset = (preset) => {
    const { name: _n, savedAt: _s, ...vals } = preset;
    setForm(prev => ({ ...prev, ...vals }));
    setIsDirty(true);
  };

  const handleDeletePreset = (idx) => {
    const updated = [...(form.presets || [])];
    updated.splice(idx, 1);
    set('presets', updated);
  };

  const scrollTo = (id) => {
    const el = document.getElementById(id);
    if (el && formColRef.current) {
      formColRef.current.scrollTo({ top: el.offsetTop - 16, behavior: 'smooth' });
    }
  };

  // ── Mode-aware helpers ─────────────────────────────────────────────────────
  const dk = form.dark || DEFAULT_THEME.dark || {};
  // Read a color from the active mode
  const cv = (key) => modeTab === 'dark' ? (dk[key] ?? DEFAULT_THEME.dark?.[key] ?? '') : (form[key] ?? '');
  // Write a color to the active mode
  const setCV = (key, value) => modeTab === 'dark' ? setDark(key, value) : set(key, value);
  // Read a task-state object from the active mode
  const tf = (parent) => modeTab === 'dark' ? (dk[parent] || DEFAULT_THEME.dark?.[parent] || {}) : (form[parent] || {});
  // Write a task-state sub-key to the active mode
  const setTF = (parent, sub, value) => modeTab === 'dark' ? setDarkNested(parent, sub, value) : setNested(parent, sub, value);

  // Dark fallback values for display in task rows
  const DK_FALLBACKS = {
    taskCritical:  { background: '#3D1414', text: '#FF6B63', border: '#FF453A' },
    taskInProgress:{ background: '#0D1F3A', text: '#60A5FA', border: '#0A84FF' },
    taskWarning:   { background: '#3D2800', text: '#FF9F0A', border: '#FF9F0A' },
    taskSuccess:   { background: '#0D3020', text: '#30D158', border: '#30D158' },
    taskPending:   { background: '#2A2A2C', text: '', border: '#3A3A3C' },
  };

  const tfv = (parent, sub, lightFallback, darkFallback) => {
    const src = tf(parent);
    return src[sub] ?? (modeTab === 'dark' ? (DK_FALLBACKS[parent]?.[sub] ?? darkFallback ?? '') : (lightFallback ?? ''));
  };

  // ── Preview theme ──────────────────────────────────────────────────────────
  const previewTheme = (() => {
    if (hoveredPreset) {
      const base = { ...DEFAULT_THEME, ...hoveredPreset };
      if (modeTab === 'dark') return { ...base, ...(hoveredPreset.dark || base.dark || DEFAULT_THEME.dark || {}) };
      return base;
    }
    if (modeTab === 'dark') return { ...form, ...(form.dark || DEFAULT_THEME.dark || {}) };
    return form;
  })();

  return (
    <div className="ts-wrapper">
      {/* Header */}
      <div className="ts-page-header">
        <div className="ts-page-header-title">
          <span className="material-symbols-outlined">palette</span>
          <div>
            <h2>Website Customization Studio</h2>
            <p>Customise colors, typography, shapes and task states for all staff. Changes apply instantly on publish.</p>
          </div>
        </div>
        <div className="ts-page-header-actions">
          {status === 'saving' && <span className="admin-save-status saving">Saving…</span>}
          {status === 'saved'  && <span className="admin-save-status saved">Published ✓</span>}
          {status === 'error'  && <span className="admin-save-status error">Save failed</span>}
          {isDirty && <span className="ts-draft-badge">Unpublished changes</span>}
          {isDirty && (
            <button type="button" className="ts-btn ts-btn-ghost" onClick={handleDiscard}>
              Discard
            </button>
          )}
          <button type="button" className="ts-btn ts-btn-secondary" onClick={handleReset}>
            <span className="material-symbols-outlined">restart_alt</span>
            Reset Defaults
          </button>
          <button
            type="button"
            className="ts-btn ts-btn-primary"
            onClick={handlePublish}
            disabled={!isDirty || status === 'saving'}
          >
            <span className="material-symbols-outlined">publish</span>
            Publish
          </button>
        </div>
      </div>

      {/* Section tab strip */}
      <div className="ts-tab-strip">
        {Object.entries(SECTION_IDS).map(([label, id]) => (
          <button key={label} type="button" className="ts-tab" onClick={() => scrollTo(id)}>
            {label}
          </button>
        ))}
      </div>

      {/* Body */}
      <div className="ts-body">
        <div className="ts-form-col" ref={formColRef}>

          {/* ── COLORS ─────────────────────────── */}
          <section className="ts-section" id={SECTION_IDS.Colors}>

            {/* Light / Dark mode toggle */}
            <div className="ts-mode-toggle">
              <button
                type="button"
                className={`ts-mode-btn${modeTab === 'light' ? ' is-active' : ''}`}
                onClick={() => setModeTab('light')}
              >
                <span className="material-symbols-outlined">light_mode</span>
                Light Mode
              </button>
              <button
                type="button"
                className={`ts-mode-btn${modeTab === 'dark' ? ' is-active' : ''}`}
                onClick={() => setModeTab('dark')}
              >
                <span className="material-symbols-outlined">dark_mode</span>
                Dark Mode
              </button>
              <div className="ts-mode-toggle-actions">
                {modeTab === 'light' && (
                  <button type="button" className="ts-btn ts-btn-ghost ts-btn-sm" onClick={handleRestoreLight}>
                    Restore light defaults
                  </button>
                )}
                {modeTab === 'dark' && (
                  <button type="button" className="ts-btn ts-btn-ghost ts-btn-sm" onClick={handleRestoreDark}>
                    Restore dark defaults
                  </button>
                )}
              </div>
            </div>

            <h3 className="ts-section-title">Identity Colors</h3>

            <div className="ts-subsection">
              <h4>Primary</h4>
              <ColorRow label="Primary color"   hint="Buttons, links, highlights" value={cv('primaryColor')}   onChange={v => setCV('primaryColor', v)} />
              <ColorRow label="Text on primary" hint="Readable over primary bg"   value={cv('onPrimaryColor')} onChange={v => setCV('onPrimaryColor', v)} />
            </div>

            <div className="ts-subsection">
              <h4>Secondary &amp; muted</h4>
              <ColorRow label="Secondary"      hint="Nav icons, subtitles"  value={cv('secondaryColor')} onChange={v => setCV('secondaryColor', v)} />
              <ColorRow label="Error / danger" hint="Destructive actions"   value={cv('errorColor')}     onChange={v => setCV('errorColor', v)} />
            </div>

            <h3 className="ts-section-title" style={{ marginTop: 20 }}>Surface Colors</h3>
            <p className="ts-section-hint">Controls backgrounds of the page, cards and containers.</p>

            <div className="ts-subsection">
              <h4>Backgrounds</h4>
              <ColorRow label="App background"   hint="Page / outer bg"         value={cv('backgroundColor')}           onChange={v => setCV('backgroundColor', v)} />
              <ColorRow label="Surface / cards"  hint="Cards, panels, modals"   value={cv('surfaceColor')}              onChange={v => setCV('surfaceColor', v)} />
              <ColorRow label="Muted surface"    hint="Inputs, contained areas" value={cv('surfaceContainerColor')}     onChange={v => setCV('surfaceContainerColor', v)} />
              <ColorRow label="Hover surface"    hint="Hover states, dividers"  value={cv('surfaceContainerHighColor')} onChange={v => setCV('surfaceContainerHighColor', v)} />
            </div>

            <h3 className="ts-section-title" style={{ marginTop: 20 }}>Text Colors</h3>
            <div className="ts-subsection">
              <h4>Foreground</h4>
              <ColorRow label="Primary text"   hint="Headings, main copy" value={cv('onSurfaceColor')}        onChange={v => setCV('onSurfaceColor', v)} />
              <ColorRow label="Secondary text" hint="Labels, metadata"    value={cv('onSurfaceVariantColor')}  onChange={v => setCV('onSurfaceVariantColor', v)} />
            </div>

            <h3 className="ts-section-title" style={{ marginTop: 20 }}>Borders</h3>
            <div className="ts-subsection">
              <h4>Outlines</h4>
              <ColorRow label="Subtle border" hint="Cards, dividers"      value={cv('outlineVariantColor')} onChange={v => setCV('outlineVariantColor', v)} />
              <ColorRow label="Border"        hint="Inputs, strong lines" value={cv('outlineColor')}        onChange={v => setCV('outlineColor', v)} />
            </div>
          </section>

          {/* ── TYPOGRAPHY ─────────────────────────── */}
          <section className="ts-section" id={SECTION_IDS.Typography}>
            <h3 className="ts-section-title">
              Typography
              <span className="ts-shared-badge">Shared</span>
            </h3>
            <SelectRow label="Body font"    value={form.fontFamily}        options={FONT_OPTIONS}  onChange={v => set('fontFamily', v)} />
            <SelectRow
              label="Heading font"
              value={form.headingFontFamily || ''}
              options={[{ label: 'Same as body', value: '' }, ...FONT_OPTIONS]}
              onChange={v => set('headingFontFamily', v)}
            />
            <SliderRow label="Base font size" value={form.fontSize || 15}         min={12} max={20} unit="px"   onChange={v => set('fontSize', v)} />
            <SliderRow label="Line height"    value={form.lineHeight ?? 1.6}      min={1.2} max={2.2} step={0.05} unit="" onChange={v => set('lineHeight', v)} />
            <SliderRow
              label="Letter spacing"
              hint="0 = normal"
              value={form.letterSpacing ?? 0}
              min={0} max={0.1} step={0.01} unit="em"
              onChange={v => set('letterSpacing', v)}
            />
          </section>

          {/* ── SHAPES & LAYOUT ────────────────────── */}
          <section className="ts-section" id={SECTION_IDS.Shapes}>
            <h3 className="ts-section-title">
              Shapes &amp; Layout
              <span className="ts-shared-badge">Shared</span>
            </h3>
            <SliderRow label="Card radius"   value={form.cardRadius ?? 24}    min={0} max={32} unit="px" onChange={v => set('cardRadius', v)} />
            <SliderRow label="Button radius" hint="50 = pill" value={form.buttonRadius ?? 50} min={0} max={50} unit="px" onChange={v => set('buttonRadius', v)} />
            <SliderRow label="Input radius"  value={form.inputRadius ?? 8}    min={0} max={20} unit="px" onChange={v => set('inputRadius', v)} />
            <SelectRow label="Card shadow"   value={form.cardShadow || 'sm'}  options={SHADOW_OPTIONS} onChange={v => set('cardShadow', v)} />
          </section>

          {/* ── TASK STATES ────────────────────────── */}
          <section className="ts-section" id={SECTION_IDS.Tasks}>
            <h3 className="ts-section-title">
              Task States
              <span className="ts-mode-indicator">
                {modeTab === 'dark' ? '— Dark Mode' : '— Light Mode'}
              </span>
            </h3>
            <p className="ts-section-hint">Override colors for specific checklist states. Use the Light / Dark toggle above to switch modes.</p>

            <div className="ts-subsection">
              <h4>Completed tasks</h4>
              <SliderRow
                label="Opacity"
                value={tf('taskCompleted').opacity ?? (modeTab === 'dark' ? 0.4 : 0.55)}
                min={0.2} max={1} step={0.05}
                onChange={v => setTF('taskCompleted', 'opacity', v)}
              />
              <ColorRow
                label="Background"
                value={tf('taskCompleted').background || '#ffffff'}
                onChange={v => setTF('taskCompleted', 'background', v === '#ffffff' ? '' : v)}
              />
            </div>

            <div className="ts-subsection">
              <h4>
                <span className="ts-state-dot" style={{ background: tfv('taskCritical', 'border', '#ba1a1a', '#FF453A') }} />
                Critical / Urgent
              </h4>
              <ColorRow label="Background"    value={tfv('taskCritical', 'background', '#fce8e6', '#3D1414')} onChange={v => setTF('taskCritical', 'background', v)} />
              <ColorRow label="Accent/Border" value={tfv('taskCritical', 'border',     '#ba1a1a', '#FF453A')} onChange={v => setTF('taskCritical', 'border', v)} />
              <ColorRow label="Text"          value={tfv('taskCritical', 'text',       '#ba1a1a', '#FF6B63')} onChange={v => setTF('taskCritical', 'text', v)} />
            </div>

            <div className="ts-subsection">
              <h4>
                <span className="ts-state-dot" style={{ background: tfv('taskInProgress', 'border', '#1a73e8', '#0A84FF') }} />
                In-progress
              </h4>
              <ColorRow label="Background"    value={tfv('taskInProgress', 'background', '#e8f0fe', '#0D1F3A')} onChange={v => setTF('taskInProgress', 'background', v)} />
              <ColorRow label="Accent/Border" value={tfv('taskInProgress', 'border',     '#1a73e8', '#0A84FF')} onChange={v => setTF('taskInProgress', 'border', v)} />
              <ColorRow label="Text"          value={tfv('taskInProgress', 'text',       '#1a73e8', '#60A5FA')} onChange={v => setTF('taskInProgress', 'text', v)} />
            </div>

            <div className="ts-subsection">
              <h4>
                <span className="ts-state-dot" style={{ background: tfv('taskWarning', 'border', '#f59e0b', '#FF9F0A') }} />
                Warning
              </h4>
              <ColorRow label="Background"    value={tfv('taskWarning', 'background', '#fff8e1', '#3D2800')} onChange={v => setTF('taskWarning', 'background', v)} />
              <ColorRow label="Accent/Border" value={tfv('taskWarning', 'border',     '#f59e0b', '#FF9F0A')} onChange={v => setTF('taskWarning', 'border', v)} />
              <ColorRow label="Text"          value={tfv('taskWarning', 'text',       '#8a6400', '#FF9F0A')} onChange={v => setTF('taskWarning', 'text', v)} />
            </div>

            <div className="ts-subsection">
              <h4>
                <span className="ts-state-dot" style={{ background: tfv('taskSuccess', 'border', '#34a853', '#30D158') }} />
                Success
              </h4>
              <ColorRow label="Background"    value={tfv('taskSuccess', 'background', '#e6f4ea', '#0D3020')} onChange={v => setTF('taskSuccess', 'background', v)} />
              <ColorRow label="Accent/Border" value={tfv('taskSuccess', 'border',     '#34a853', '#30D158')} onChange={v => setTF('taskSuccess', 'border', v)} />
              <ColorRow label="Text"          value={tfv('taskSuccess', 'text',       '#137333', '#30D158')} onChange={v => setTF('taskSuccess', 'text', v)} />
            </div>

            <div className="ts-subsection">
              <h4>
                <span className="ts-state-dot" style={{ background: tfv('taskPending', 'border', '#888888', '#3A3A3C') }} />
                Pending (optional override)
              </h4>
              <ColorRow label="Background"    value={tf('taskPending').background || '#f5f5f5'} onChange={v => setTF('taskPending', 'background', v === '#f5f5f5' ? '' : v)} />
              <ColorRow label="Accent/Border" value={tf('taskPending').border     || '#888888'} onChange={v => setTF('taskPending', 'border', v === '#888888' ? '' : v)} />
            </div>
          </section>

          {/* ── PRESETS ────────────────────────────── */}
          <section className="ts-section" id={SECTION_IDS.Presets}>
            {/* Christmas Collection */}
            <div className="ts-preset-category-header">
              <span className="material-symbols-outlined ts-xmas-icon">ac_unit</span>
              <div>
                <h3 className="ts-section-title ts-section-title--xmas">Christmas Collection</h3>
                <p className="ts-section-hint">Six seasonal themes — hover to preview, click to apply</p>
              </div>
            </div>
            <div className="ts-preset-grid ts-preset-grid--xmas">
              {CHRISTMAS_PRESETS.map((preset) => (
                <button
                  key={preset.name}
                  type="button"
                  className={`ts-preset-card ts-preset-card--xmas${activePresetName === preset.name ? ' is-active' : ''}`}
                  onClick={() => handleApplyBuiltIn(preset)}
                  onMouseEnter={() => setHoveredPreset(preset)}
                  onMouseLeave={() => setHoveredPreset(null)}
                  title={preset.description}
                >
                  <div className="ts-preset-card-header">
                    <div className="ts-preset-swatches">
                      {preset.swatch.map((sw, i) => (
                        <span key={i} className="ts-preset-swatch" style={{ background: sw }} />
                      ))}
                    </div>
                    <span className={`ts-preset-mode ts-preset-mode--${preset.mode || 'light'}`}>
                      {preset.mode === 'dark' ? 'D' : 'L'}
                    </span>
                  </div>
                  <span className="ts-preset-card-name">{preset.name}</span>
                  <span className="ts-preset-card-desc">{preset.description}</span>
                </button>
              ))}
            </div>

            <h3 className="ts-section-title" style={{ marginTop: 20 }}>All Themes</h3>
            <p className="ts-section-hint">Hover to preview · Click to load into draft · Publish to apply to all staff</p>
            <div className="ts-preset-grid">
              {BUILT_IN_PRESETS.map((preset) => (
                <button
                  key={preset.name}
                  type="button"
                  className={`ts-preset-card${activePresetName === preset.name ? ' is-active' : ''}`}
                  onClick={() => handleApplyBuiltIn(preset)}
                  onMouseEnter={() => setHoveredPreset(preset)}
                  onMouseLeave={() => setHoveredPreset(null)}
                  title={preset.description}
                >
                  <div className="ts-preset-card-header">
                    <div className="ts-preset-swatches">
                      {preset.swatch.map((sw, i) => (
                        <span key={i} className="ts-preset-swatch" style={{ background: sw }} />
                      ))}
                    </div>
                    <span className={`ts-preset-mode ts-preset-mode--${preset.mode || 'light'}`}>
                      {preset.mode === 'dark' ? 'D' : 'L'}
                    </span>
                  </div>
                  <span className="ts-preset-card-name">{preset.name}</span>
                  <span className="ts-preset-card-desc">{preset.description}</span>
                  {preset.dark && (
                    <span className="ts-preset-mode ts-preset-mode--dark" style={{ marginTop: 2 }}>L+D</span>
                  )}
                </button>
              ))}
            </div>

            <h3 className="ts-section-title" style={{ marginTop: 24 }}>Custom Presets</h3>
            <button type="button" className="ts-btn ts-btn-ghost ts-btn-sm" onClick={handleSavePreset}>
              <span className="material-symbols-outlined">bookmark_add</span>
              Save current as preset
            </button>
            {(!form.presets || form.presets.length === 0) && (
              <p className="ts-empty-hint">No custom presets saved yet</p>
            )}
            <div className="ts-preset-list">
              {(form.presets || []).map((p, i) => (
                <div key={i} className="ts-preset-item">
                  <button type="button" className="ts-preset-name" onClick={() => handleLoadPreset(p)}>
                    {p.name}
                  </button>
                  <button type="button" className="ts-preset-delete" onClick={() => handleDeletePreset(i)} title="Remove preset">
                    <span className="material-symbols-outlined">delete</span>
                  </button>
                </div>
              ))}
            </div>
          </section>

          {/* ── CHRISTMAS DECORATIONS ──────────────── */}
          <section className="ts-section ts-section--xmas" id={SECTION_IDS.Christmas}>
            <div className="ts-xmas-header">
              <span className="material-symbols-outlined">ac_unit</span>
              <div>
                <h3 className="ts-section-title ts-section-title--xmas">Christmas Decorations</h3>
                <p className="ts-section-hint">Enable falling snow and festive lights. Independent of the color theme — publish to apply for all staff.</p>
              </div>
            </div>
            <div className="ts-subsection">
              <div className="ts-row">
                <span className="ts-label">Enable decorations</span>
                <label className="ts-xmas-toggle">
                  <input
                    type="checkbox"
                    checked={form.xmasEnabled ?? false}
                    onChange={e => set('xmasEnabled', e.target.checked)}
                  />
                  <span className="ts-xmas-toggle-track" />
                </label>
              </div>
              {(form.xmasEnabled) && (
                <div className="ts-row">
                  <span className="ts-label">Intensity</span>
                  <div className="ts-xmas-intensity">
                    {[
                      { value: 'subtle',  label: 'Subtle',  hint: 'Light snow, no lights' },
                      { value: 'normal',  label: 'Normal',  hint: 'Snow + string lights' },
                      { value: 'festive', label: 'Festive', hint: 'Full snow, lights & card shimmer' },
                    ].map(opt => (
                      <button
                        key={opt.value}
                        type="button"
                        className={`ts-xmas-intensity-btn${(form.xmasIntensity ?? 'subtle') === opt.value ? ' is-active' : ''}`}
                        onClick={() => set('xmasIntensity', opt.value)}
                        title={opt.hint}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </section>

        </div>

        {/* Preview column — shows hovered preset or current draft in the active mode */}
        <div className="ts-preview-col">
          <ThemePreview theme={previewTheme} isDark={modeTab === 'dark'} />
        </div>
      </div>
    </div>
  );
}
