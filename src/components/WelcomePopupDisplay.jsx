import React from 'react';

const SHADOW_CLASS = { none: '', sm: 'wp-shadow-sm', lg: 'wp-shadow-lg', xl: 'wp-shadow-xl' };

export default function WelcomePopupDisplay({ config, onDismiss, preview = false }) {
  if (!config) return null;

  const boxStyle = {
    ...(config.backgroundColor && { background: config.backgroundColor }),
    ...(config.textColor && { color: config.textColor }),
    ...(config.fontFamily && { fontFamily: config.fontFamily }),
    ...(config.fontSize && { fontSize: `${config.fontSize}px` }),
    ...(config.borderRadius !== undefined && { borderRadius: `${config.borderRadius}px` }),
    ...(config.maxWidth && { maxWidth: `${config.maxWidth}px` }),
  };

  const headingStyle = config.headingColor ? { color: config.headingColor } : {};
  const footerStyle = config.footerColor ? { color: config.footerColor } : {};
  const buttonStyle = {
    ...(config.buttonBg && { background: config.buttonBg }),
    ...(config.buttonColor && { color: config.buttonColor }),
  };

  const shadowCls = SHADOW_CLASS[config.shadow || 'lg'] || SHADOW_CLASS.lg;
  const canDismiss = config.allowDismissal !== false;

  const box = (
    <div
      className={`welcome-popup-box ${shadowCls}${preview ? ' welcome-popup-preview-box' : ''}`}
      style={boxStyle}
      onClick={(e) => e.stopPropagation()}
    >
      {canDismiss && !preview && (
        <button
          type="button"
          className="welcome-popup-close"
          onClick={onDismiss}
          aria-label="Close welcome popup"
        >
          ×
        </button>
      )}

      {config.title && (
        <h3 className="welcome-popup-title" style={headingStyle}>{config.title}</h3>
      )}

      <div className="welcome-popup-content">
        {config.message && (
          <p className="welcome-popup-message">{config.message}</p>
        )}
        {config.paragraphs?.filter(Boolean).map((p, i) => (
          <p key={i} className="welcome-popup-para">{p}</p>
        ))}
        {config.footerMessage && (
          <p className="welcome-popup-footer" style={footerStyle}>{config.footerMessage}</p>
        )}
      </div>

      {config.showButton !== false && config.buttonLabel && (
        <div className="welcome-popup-actions">
          <button
            type="button"
            className="welcome-popup-btn"
            style={buttonStyle}
            onClick={onDismiss}
          >
            {config.buttonLabel}
          </button>
        </div>
      )}
    </div>
  );

  if (preview) return box;

  return (
    <div
      className="info-modal-overlay"
      onClick={canDismiss ? onDismiss : undefined}
    >
      {box}
    </div>
  );
}
