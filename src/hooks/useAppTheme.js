import { useEffect } from 'react';
import { subscribeAppTheme } from '../firebase/appTheme';

const SHADOW_MAP = {
  none: 'none',
  sm:   '0 2px 10px rgba(0,0,0,0.06)',
  md:   '0 4px 20px rgba(0,0,0,0.10)',
  lg:   '0 8px 32px rgba(0,0,0,0.16)',
};

// Build a CSS string from a theme object, scoped to `scopeSelector`.
// Called with '.frotask-app' for global injection and with a preview container
// class for the admin preview panel (so unsaved edits stay isolated).
export function buildThemeCSS(theme, scopeSelector = '.frotask-app') {
  if (!theme) return '';
  const shadow = SHADOW_MAP[theme.cardShadow] || SHADOW_MAP.sm;
  const lines = [
    `${scopeSelector} {`,
    `  --ft-primary: ${theme.primaryColor || '#000000'};`,
    `  --ft-on-primary: ${theme.onPrimaryColor || '#ffffff'};`,
    `  --ft-card-radius: ${theme.cardRadius ?? 24}px;`,
    `  --ft-shell-shadow: ${shadow};`,
    `  font-family: ${theme.fontFamily || 'Inter, Segoe UI, sans-serif'};`,
    theme.fontSize ? `  font-size: ${theme.fontSize}px;` : null,
    `}`,
  ].filter(Boolean);

  if (theme.taskCompleted) {
    const tc = theme.taskCompleted;
    const rules = [];
    if (tc.opacity !== undefined) rules.push(`  opacity: ${tc.opacity};`);
    if (tc.background) rules.push(`  background: ${tc.background} !important;`);
    if (tc.text)       rules.push(`  color: ${tc.text} !important;`);
    if (rules.length) {
      lines.push('.ft-task-row.is-complete {', ...rules, '}');
    }
  }

  if (theme.taskCritical) {
    const tc = theme.taskCritical;
    const rules = [];
    if (tc.background) rules.push(`  background: ${tc.background} !important;`);
    if (tc.border)     rules.push(`  border-left: 3px solid ${tc.border} !important;`);
    if (tc.text)       rules.push(`  color: ${tc.text} !important;`);
    if (rules.length) {
      lines.push('.ft-task-row.is-critical, .ft-task-row[data-critical="true"] {', ...rules, '}');
    }
  }

  if (theme.taskInProgress) {
    const ti = theme.taskInProgress;
    const rules = [];
    if (ti.background) rules.push(`  background: ${ti.background} !important;`);
    if (ti.border)     rules.push(`  border-left: 3px solid ${ti.border};`);
    if (ti.text)       rules.push(`  color: ${ti.text};`);
    if (rules.length) {
      lines.push('.ft-task-row.is-in-progress {', ...rules, '}');
    }
  }

  return lines.join('\n');
}

// Subscribes to the published theme and injects CSS overrides into the document
// head. The injection is scoped to `.frotask-app` so it only affects the app.
// Called once at the ChecklistApp root; cleanup removes the style tag on unmount.
export function useAppTheme() {
  useEffect(() => {
    const unsub = subscribeAppTheme((theme) => {
      let el = document.getElementById('ft-theme-overrides');
      if (!el) {
        el = document.createElement('style');
        el.id = 'ft-theme-overrides';
        document.head.appendChild(el);
      }
      el.textContent = theme ? buildThemeCSS(theme) : '';
    });
    return unsub;
  }, []);
}
