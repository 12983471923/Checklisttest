import React, { useState, useEffect } from 'react';
import { subscribeAppTheme } from '../../firebase/appTheme';
import './christmas.css';

const SNOW_COUNTS = { subtle: 0, normal: 10, festive: 20 };

function getFlakeStyle(i, total) {
  const size = 2 + Math.floor((i * 1.7) % 3); // 2–4 px
  return {
    left: `${((i * 100) / total + i * 4.1) % 96}%`,
    animationDelay: `${(i * 2.5) % 20}s`,
    animationDuration: `${(22 + (i * 1.1) % 14).toFixed(1)}s`,
    width: `${size}px`,
    height: `${size}px`,
  };
}

export default function ChristmasDecorations() {
  const [xmas, setXmas] = useState({ enabled: false, intensity: 'subtle' });

  useEffect(() => {
    return subscribeAppTheme((theme) => {
      setXmas({
        enabled: theme?.xmasEnabled ?? false,
        intensity: theme?.xmasIntensity ?? 'subtle',
      });
    });
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    if (xmas.enabled) {
      root.dataset.xmas = xmas.intensity;
    } else {
      delete root.dataset.xmas;
    }
    return () => { delete root.dataset.xmas; };
  }, [xmas.enabled, xmas.intensity]);

  if (!xmas.enabled) return null;

  const count = SNOW_COUNTS[xmas.intensity] ?? 0;
  const flakes = count > 0
    ? Array.from({ length: count }, (_, i) => getFlakeStyle(i, count))
    : [];

  return (
    <div className={`xmas-layer xmas-intensity--${xmas.intensity}`} aria-hidden="true">
      {flakes.map((style, i) => (
        <div key={i} className="xmas-flake" style={style} />
      ))}
    </div>
  );
}
