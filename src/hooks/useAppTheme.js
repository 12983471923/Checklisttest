import { useEffect } from 'react';
import { subscribeAppTheme } from '../firebase/appTheme';

const SHADOW_MAP = {
  none: 'none',
  sm:   '0 2px 10px rgba(0,0,0,0.06)',
  md:   '0 4px 20px rgba(0,0,0,0.10)',
  lg:   '0 8px 32px rgba(0,0,0,0.16)',
};

function isHex(v) {
  return typeof v === 'string' && /^#[0-9A-Fa-f]{6}$/.test(v);
}

function clamp(v, min, max, fallback) {
  const n = Number(v);
  return isNaN(n) ? fallback : Math.min(max, Math.max(min, n));
}

// Build a CSS string from a theme object, scoped to `scopeSelector`.
// Called with '.frotask-app' for global injection and with '.ts-preview-root'
// for the admin preview panel (so unsaved edits stay isolated).
// When scopeSelector is '.frotask-app', also emits a '[data-theme="dark"]'
// override block with the same declarations so custom theme colors take
// precedence over frotask-shell.css dark-mode defaults.
export function buildThemeCSS(theme, scopeSelector = '.frotask-app') {
  if (!theme) return '';

  const shadow = SHADOW_MAP[theme.cardShadow] || SHADOW_MAP.sm;
  const btnR   = clamp(theme.buttonRadius ?? 50,   0, 50,  50);
  const btnCSS = btnR >= 50 ? '999px' : `${btnR}px`;
  const inpR   = clamp(theme.inputRadius  ?? 8,    0, 20,   8);
  const cardR  = clamp(theme.cardRadius   ?? 24,   0, 32,  24);
  const lh     = clamp(theme.lineHeight   ?? 1.6, 1.2, 2.2, 1.6);
  const ls     = clamp(theme.letterSpacing ?? 0,   0, 0.1,   0);

  // All declarations (CSS variables + typography) reused in both light and
  // dark mode blocks. Filtered so invalid/missing values emit nothing.
  const decls = [
    `  --ft-primary: ${isHex(theme.primaryColor)   ? theme.primaryColor   : '#000000'};`,
    `  --ft-on-primary: ${isHex(theme.onPrimaryColor) ? theme.onPrimaryColor : '#ffffff'};`,

    ...(isHex(theme.backgroundColor)         ? [`  --ft-background: ${theme.backgroundColor};`]                               : []),
    ...(isHex(theme.surfaceColor)            ? [`  --ft-surface: ${theme.surfaceColor};`,
                                               `  --ft-surface-container-lowest: ${theme.surfaceColor};`]                      : []),
    ...(isHex(theme.surfaceContainerColor)   ? [`  --ft-surface-container-low: ${theme.surfaceContainerColor};`,
                                               `  --ft-surface-container: ${theme.surfaceContainerColor};`]                    : []),
    ...(isHex(theme.surfaceContainerHighColor) ? [`  --ft-surface-container-high: ${theme.surfaceContainerHighColor};`,
                                                 `  --ft-surface-variant: ${theme.surfaceContainerHighColor};`]                : []),

    ...(isHex(theme.onSurfaceColor)          ? [`  --ft-on-surface: ${theme.onSurfaceColor};`]                                 : []),
    ...(isHex(theme.onSurfaceVariantColor)   ? [`  --ft-on-surface-variant: ${theme.onSurfaceVariantColor};`]                  : []),
    ...(isHex(theme.secondaryColor)          ? [`  --ft-secondary: ${theme.secondaryColor};`]                                  : []),
    ...(isHex(theme.outlineVariantColor)     ? [`  --ft-outline-variant: ${theme.outlineVariantColor};`]                       : []),
    ...(isHex(theme.outlineColor)            ? [`  --ft-outline: ${theme.outlineColor};`]                                      : []),
    ...(isHex(theme.errorColor)              ? [`  --ft-error: ${theme.errorColor};`]                                          : []),

    `  --ft-card-radius: ${cardR}px;`,
    `  --ft-btn-radius: ${btnCSS};`,
    `  --ft-input-radius: ${inpR}px;`,
    `  --ft-shell-shadow: ${shadow};`,

    ...(theme.fontFamily ? [`  font-family: ${theme.fontFamily};`] : []),
    ...(theme.fontSize   ? [`  font-size: ${theme.fontSize}px;`]   : []),
    `  line-height: ${lh};`,
    ...(ls > 0           ? [`  letter-spacing: ${ls}em;`]          : []),
  ].filter(Boolean);

  const lines = [
    `${scopeSelector} {`, ...decls, `}`,
  ];

  // Dark-mode override: re-emit same declarations under the higher-specificity
  // dark selector so custom theme values win over frotask-shell.css defaults.
  // Not needed for the preview scope since it is always isolated.
  if (scopeSelector === '.frotask-app') {
    lines.push(`[data-theme="dark"] .frotask-app {`, ...decls, `}`);
  }

  // Heading font (only when separate from body font)
  if (theme.headingFontFamily) {
    const h = `${scopeSelector} h1, ${scopeSelector} h2, ${scopeSelector} h3, ${scopeSelector} h4`;
    lines.push(`${h} {`, `  font-family: ${theme.headingFontFamily};`, `}`);
  }

  // Task state overrides ─────────────────────────────────────────────────────
  const addTaskRule = (cls, t) => {
    if (!t) return;
    const r = [
      ...(t.opacity !== undefined             ? [`  opacity: ${t.opacity};`]                                : []),
      ...(isHex(t.background)                 ? [`  background: ${t.background} !important;`]              : []),
      ...(isHex(t.border)                     ? [`  border-left: 3px solid ${t.border} !important;`]       : []),
      ...(isHex(t.text)                       ? [`  color: ${t.text} !important;`]                         : []),
    ];
    if (r.length) lines.push(`${scopeSelector} .ft-task-row.${cls} {`, ...r, `}`);
  };

  addTaskRule('is-complete',   { ...theme.taskCompleted, border: undefined });
  addTaskRule('is-critical',   theme.taskCritical);
  // Also covers data-critical attribute used by some checklist items
  if (theme.taskCritical && (isHex(theme.taskCritical.background) || isHex(theme.taskCritical.border))) {
    const tc = theme.taskCritical;
    const r2 = [
      ...(isHex(tc.background) ? [`  background: ${tc.background} !important;`]         : []),
      ...(isHex(tc.border)     ? [`  border-left: 3px solid ${tc.border} !important;`]  : []),
      ...(isHex(tc.text)       ? [`  color: ${tc.text} !important;`]                    : []),
    ];
    if (r2.length) lines.push(`${scopeSelector} .ft-task-row[data-critical="true"] {`, ...r2, `}`);
  }
  addTaskRule('is-in-progress', theme.taskInProgress);
  addTaskRule('is-pending',     theme.taskPending);
  addTaskRule('is-warning',     theme.taskWarning);
  addTaskRule('is-success',     theme.taskSuccess);

  return lines.join('\n');
}

// Subscribes to the published theme and injects CSS overrides into the document
// head, scoped to `.frotask-app`. Cleanup removes the style tag on unmount.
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
