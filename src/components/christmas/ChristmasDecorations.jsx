import React, { useState, useEffect } from 'react';
import { subscribeAppTheme } from '../../firebase/appTheme';
import './christmas.css';

const SNOW_COUNTS = { subtle: 12, normal: 25, festive: 50 };

function getFlakeStyle(i, total) {
  return {
    left: `${((i * 100) / total + i * 3.7) % 98}%`,
    animationDelay: `${(i * 1.37) % 10}s`,
    animationDuration: `${(8 + (i * 0.73) % 8).toFixed(1)}s`,
    fontSize: `${10 + Math.floor((i * 2.3) % 8)}px`,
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

  const count = SNOW_COUNTS[xmas.intensity] ?? 12;
  const flakes = Array.from({ length: count }, (_, i) => getFlakeStyle(i, count));

  return (
    <div className={`xmas-layer xmas-intensity--${xmas.intensity}`} aria-hidden="true">
      <div className="xmas-lights-strip" />
      {flakes.map((style, i) => (
        <div key={i} className="xmas-flake" style={style}>❄</div>
      ))}
    </div>
  );
}
