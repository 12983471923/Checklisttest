import React, { useState, useEffect } from 'react';
import {
  DEFAULT_THEME,
  FONT_OPTIONS,
  SHADOW_OPTIONS,
  subscribeAppTheme,
  saveAppTheme,
  resetAppTheme,
} from '../../firebase/appTheme';
import { buildThemeCSS } from '../../hooks/useAppTheme';

function ColorRow({ label, value, onChange }) {
  return (
    <div className="ts-row">
      <span className="ts-label">{label}</span>
      <div className="ts-color-wrap">
        <input type="color" value={value || '#000000'} onChange={e => onChange(e.target.value)} />
        <span className="ts-color-hex">{value || '#000000'}</span>
      </div>
    </div>
  );
}

function SliderRow({ label, value, min, max, step = 1, unit = '', onChange }) {
  return (
    <div className="ts-row">
      <span className="ts-label">{label}</span>
      <div className="ts-slider-wrap">
        <input
          type="range"
          min={min}
          max={max}
          step={step}
          value={value}
          onChange={e => onChange(Number(e.target.value))}
        />
        <span className="ts-slider-value">{value}{unit}</span>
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

// Preview panel renders sample tasks scoped to its own container so the admin's
// unsaved edits only affect this panel, not the live app.
function ThemePreview({ theme }) {
  const css = buildThemeCSS(theme, '.ts-preview-root');
  return (
    <div className="ts-preview-root">
      <style>{css}</style>
      <div className="ts-preview-label">Live Preview</div>
      <div className="ts-preview-tasks">
        {[
          { id: 1, label: 'Check guest check-ins', cls: '' },
          { id: 2, label: 'Complete room inspection', cls: 'is-complete' },
          { id: 3, label: 'Fire alarm test — urgent', cls: 'is-critical' },
          { id: 4, label: 'Preparing breakfast setup', cls: 'is-in-progress' },
        ].map(t => (
          <div key={t.id} className={`ts-preview-task ft-task-row ${t.cls}`}>
            <span className="material-symbols-outlined ts-preview-task-check">
              {t.cls === 'is-complete' ? 'check_circle' : 'radio_button_unchecked'}
            </span>
            <span className="ts-preview-task-text">{t.label}</span>
            {t.cls === 'is-critical' && (
              <span className="material-symbols-outlined ts-preview-task-warn">priority_high</span>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

export default function ThemeStudioSection() {
  const [publishedTheme, setPublishedTheme] = useState(null);
  const [form, setForm] = useState({ ...DEFAULT_THEME });
  const [isDirty, setIsDirty] = useState(false);
  const [status, setStatus] = useState(null);

  useEffect(() => {
    return subscribeAppTheme((theme) => {
      setPublishedTheme(theme);
      setForm(theme ? { ...DEFAULT_THEME, ...theme } : { ...DEFAULT_THEME });
      setIsDirty(false);
    });
  }, []);

  const set = (key, value) => {
    setForm(prev => ({ ...prev, [key]: value }));
    setIsDirty(true);
  };

  const setNested = (key, sub, value) => {
    setForm(prev => ({ ...prev, [key]: { ...(prev[key] || {}), [sub]: value } }));
    setIsDirty(true);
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

  return (
    <div className="ts-wrapper">
      <div className="ts-page-header">
        <div className="ts-page-header-title">
          <span className="material-symbols-outlined">palette</span>
          <div>
            <h2>Theme Studio</h2>
            <p>Customise the appearance for all Reception staff. Publish to apply changes globally.</p>
          </div>
        </div>
        <div className="ts-page-header-actions">
          {status === 'saving' && <span className="admin-save-status saving">Saving…</span>}
          {status === 'saved'  && <span className="admin-save-status saved">Published ✓</span>}
          {status === 'error'  && <span className="admin-save-status error">Save failed</span>}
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

      <div className="ts-body">
        <div className="ts-form-col">

          <section className="ts-section">
            <h3 className="ts-section-title">Colours</h3>
            <ColorRow label="Accent / Primary"   value={form.primaryColor}   onChange={v => set('primaryColor', v)} />
            <ColorRow label="Text on Accent"      value={form.onPrimaryColor} onChange={v => set('onPrimaryColor', v)} />
          </section>

          <section className="ts-section">
            <h3 className="ts-section-title">Typography</h3>
            <SelectRow label="Font Family" value={form.fontFamily} options={FONT_OPTIONS} onChange={v => set('fontFamily', v)} />
            <SliderRow label="Font Size" value={form.fontSize || 15} min={12} max={20} unit="px" onChange={v => set('fontSize', v)} />
          </section>

          <section className="ts-section">
            <h3 className="ts-section-title">Card Style</h3>
            <SliderRow label="Corner Radius" value={form.cardRadius ?? 24} min={0} max={32} unit="px" onChange={v => set('cardRadius', v)} />
            <SelectRow label="Card Shadow"   value={form.cardShadow || 'sm'} options={SHADOW_OPTIONS} onChange={v => set('cardShadow', v)} />
          </section>

          <section className="ts-section">
            <h3 className="ts-section-title">Task States</h3>
            <p className="ts-section-hint">Override colours for specific task states. Leave blank to use defaults.</p>

            <div className="ts-subsection">
              <h4>Completed tasks</h4>
              <SliderRow
                label="Opacity"
                value={form.taskCompleted?.opacity ?? 0.55}
                min={0.2} max={1} step={0.05}
                onChange={v => setNested('taskCompleted', 'opacity', v)}
              />
              <ColorRow
                label="Background"
                value={form.taskCompleted?.background || '#ffffff'}
                onChange={v => setNested('taskCompleted', 'background', v === '#ffffff' ? '' : v)}
              />
            </div>

            <div className="ts-subsection">
              <h4>Critical / Urgent tasks</h4>
              <ColorRow label="Background"    value={form.taskCritical?.background || '#fce8e6'} onChange={v => setNested('taskCritical', 'background', v)} />
              <ColorRow label="Accent/Border" value={form.taskCritical?.border     || '#ba1a1a'} onChange={v => setNested('taskCritical', 'border', v)} />
            </div>

            <div className="ts-subsection">
              <h4>In-progress tasks</h4>
              <ColorRow label="Background"    value={form.taskInProgress?.background || '#e8f0fe'} onChange={v => setNested('taskInProgress', 'background', v)} />
              <ColorRow label="Accent/Border" value={form.taskInProgress?.border     || '#1a73e8'} onChange={v => setNested('taskInProgress', 'border', v)} />
            </div>
          </section>

          <section className="ts-section">
            <h3 className="ts-section-title">Saved Presets</h3>
            <button type="button" className="ts-btn ts-btn-ghost ts-btn-sm" onClick={handleSavePreset}>
              <span className="material-symbols-outlined">bookmark_add</span>
              Save current as preset
            </button>
            {(!form.presets || form.presets.length === 0) && (
              <p className="ts-empty-hint">No presets saved yet</p>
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

        </div>

        <div className="ts-preview-col">
          <ThemePreview theme={form} />
        </div>
      </div>
    </div>
  );
}
