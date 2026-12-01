import React, { useState, useEffect, useRef, useCallback } from 'react';

const HOTEL_LAT = 55.6816;
const HOTEL_LNG = 12.5290;
const CACHE_KEY = 'frotask_weather_v1';
const CACHE_TTL_MS = 30 * 60 * 1000;

const WMO_ICON = (code) => {
  if (code === 0) return '☀️';
  if (code <= 2) return '🌤️';
  if (code === 3) return '☁️';
  if (code <= 48) return '🌫️';
  if (code <= 57) return '🌦️';
  if (code <= 67) return '🌧️';
  if (code <= 77) return '🌨️';
  if (code <= 82) return '🌦️';
  if (code <= 86) return '🌨️';
  if (code <= 99) return '⛈️';
  return '🌡️';
};

const WMO_DESC = (code) => {
  if (code === 0) return 'Clear sky';
  if (code === 1) return 'Mainly clear';
  if (code === 2) return 'Partly cloudy';
  if (code === 3) return 'Overcast';
  if (code <= 48) return 'Foggy';
  if (code <= 55) return 'Drizzle';
  if (code <= 57) return 'Freezing drizzle';
  if (code <= 65) return 'Rain';
  if (code <= 67) return 'Freezing rain';
  if (code <= 75) return 'Snow';
  if (code === 77) return 'Snow grains';
  if (code <= 82) return 'Rain showers';
  if (code <= 86) return 'Snow showers';
  if (code === 95) return 'Thunderstorm';
  return 'Heavy thunderstorm';
};

const DAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const readCache = () => {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const { ts, data } = JSON.parse(raw);
    if (Date.now() - ts > CACHE_TTL_MS) return null;
    return data;
  } catch {
    return null;
  }
};

const writeCache = (data) => {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify({ ts: Date.now(), data }));
  } catch {}
};

const getForecast = async (force = false) => {
  if (!force) {
    const cached = readCache();
    if (cached) return cached;
  }
  const url =
    `https://api.open-meteo.com/v1/forecast` +
    `?latitude=${HOTEL_LAT}&longitude=${HOTEL_LNG}` +
    `&current=temperature_2m,weather_code,wind_speed_10m` +
    `&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max` +
    `&timezone=Europe%2FCopenhagen&forecast_days=7`;
  const res = await fetch(url);
  if (!res.ok) throw new Error('Weather data unavailable');
  const json = await res.json();
  const data = {
    current: {
      temp: Math.round(json.current.temperature_2m),
      code: json.current.weather_code,
      wind: Math.round(json.current.wind_speed_10m),
    },
    daily: json.daily.time.map((dateStr, i) => ({
      date: dateStr,
      code: json.daily.weather_code[i],
      max: Math.round(json.daily.temperature_2m_max[i]),
      min: Math.round(json.daily.temperature_2m_min[i]),
      rain: json.daily.precipitation_probability_max[i] ?? 0,
    })),
  };
  writeCache(data);
  return data;
};

const WeatherWidget = () => {
  const [open, setOpen] = useState(false);
  const [forecast, setForecast] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const wrapperRef = useRef(null);

  const loadData = useCallback(async (force = false) => {
    setLoading(true);
    setError(null);
    try {
      const data = await getForecast(force);
      setForecast(data);
    } catch {
      setError('Could not load weather. Tap to retry.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
    const id = setInterval(() => loadData(true), CACHE_TTL_MS);
    return () => clearInterval(id);
  }, [loadData]);

  useEffect(() => {
    if (!open) return;
    const close = (e) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('touchstart', close);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('touchstart', close);
    };
  }, [open]);

  return (
    <div className="wx-wrapper" ref={wrapperRef}>
      <button
        type="button"
        className="wx-pill"
        onClick={() => setOpen((v) => !v)}
        aria-label="Weather forecast"
        aria-expanded={open}
      >
        <span className="wx-pill-icon" aria-hidden="true">
          {forecast ? WMO_ICON(forecast.current.code) : '🌡️'}
        </span>
        <span className="wx-pill-temp">
          {forecast ? `${forecast.current.temp}°C` : loading ? '…' : '--°'}
        </span>
      </button>

      {open && (
        <div className="wx-popup" role="dialog" aria-label="Weekly weather forecast for Frederiksberg, Copenhagen">
          <div className="wx-head">
            <span className="wx-loc">
              <span className="material-symbols-outlined" aria-hidden="true">location_on</span>
              Frederiksberg, Copenhagen
            </span>
            <button type="button" className="wx-close" onClick={() => setOpen(false)} aria-label="Close forecast">
              <span className="material-symbols-outlined">close</span>
            </button>
          </div>

          {loading && (
            <div className="wx-loading">
              <span className="wx-spinner" aria-hidden="true" />
              Loading forecast…
            </div>
          )}

          {error && !loading && (
            <div className="wx-error">
              <span className="material-symbols-outlined">cloud_off</span>
              {error}
              <button type="button" className="wx-retry" onClick={() => loadData(true)}>Retry</button>
            </div>
          )}

          {forecast && !loading && (
            <>
              <div className="wx-current">
                <span className="wx-cur-icon" aria-hidden="true">{WMO_ICON(forecast.current.code)}</span>
                <div className="wx-cur-info">
                  <span className="wx-cur-temp">{forecast.current.temp}°C</span>
                  <span className="wx-cur-desc">{WMO_DESC(forecast.current.code)}</span>
                </div>
                <span className="wx-cur-wind">
                  <span className="material-symbols-outlined" aria-hidden="true">air</span>
                  {forecast.current.wind} km/h
                </span>
              </div>

              <div className="wx-rule" />

              <ul className="wx-days" aria-label="7-day forecast">
                {forecast.daily.map((day, i) => {
                  const d = new Date(day.date + 'T12:00:00');
                  const label = i === 0 ? 'Today' : i === 1 ? 'Tomorrow' : DAY_SHORT[d.getDay()];
                  const dateLabel = d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
                  return (
                    <li key={day.date} className={`wx-day${i === 0 ? ' wx-day--today' : ''}`}>
                      <span className="wx-day-name">{label}</span>
                      <span className="wx-day-date">{dateLabel}</span>
                      <span className="wx-day-icon" aria-hidden="true">{WMO_ICON(day.code)}</span>
                      <span className="wx-day-desc">{WMO_DESC(day.code)}</span>
                      <span className="wx-day-temps">
                        <span className="wx-hi">{day.max}°</span>
                        <span className="wx-lo">{day.min}°</span>
                      </span>
                      {day.rain > 0 ? (
                        <span className="wx-day-rain">
                          <span className="material-symbols-outlined" aria-hidden="true">water_drop</span>
                          {day.rain}%
                        </span>
                      ) : (
                        <span className="wx-day-rain wx-day-rain--nil" aria-hidden="true" />
                      )}
                    </li>
                  );
                })}
              </ul>

              <div className="wx-attr">
                Data: <a href="https://open-meteo.com/" target="_blank" rel="noopener noreferrer">Open-Meteo</a>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
};

export default WeatherWidget;
