import React, { useState, useEffect, useRef } from 'react';

const CPH_URL = 'https://www.cph.dk/en/flight-information';

const LiveClock = () => {
  const [t, setT] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setT(new Date()), 1000);
    return () => clearInterval(id);
  }, []);
  return (
    <span>
      {t.toLocaleString('en-GB', {
        timeZone: 'Europe/Copenhagen',
        weekday: 'short', day: 'numeric', month: 'short',
        hour: '2-digit', minute: '2-digit',
      })}
    </span>
  );
};

const FloatingFlightsButton = () => {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState('dep');
  const wrapperRef = useRef(null);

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
    <div className="flights-fab-wrapper" ref={wrapperRef}>
      {open && (
        <div className="flights-popup" role="dialog" aria-label="Copenhagen Airport flight information">
          <div className="flights-popup-head">
            <div className="flights-popup-airport">
              <span className="material-symbols-outlined" aria-hidden="true">flight</span>
              <div>
                <span className="flights-popup-name">Copenhagen Airport</span>
                <span className="flights-popup-iata">CPH · EKCH</span>
              </div>
            </div>
            <button
              type="button"
              className="flights-popup-close"
              onClick={() => setOpen(false)}
              aria-label="Close flight information"
            >
              <span className="material-symbols-outlined">close</span>
            </button>
          </div>

          <div className="flights-popup-time">
            <span className="material-symbols-outlined" aria-hidden="true">schedule</span>
            <LiveClock />
          </div>

          <div className="flights-popup-tabs" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'dep'}
              className={`flights-tab${tab === 'dep' ? ' is-active' : ''}`}
              onClick={() => setTab('dep')}
            >
              <span className="material-symbols-outlined" aria-hidden="true">flight_takeoff</span>
              Departures
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'arr'}
              className={`flights-tab${tab === 'arr' ? ' is-active' : ''}`}
              onClick={() => setTab('arr')}
            >
              <span className="material-symbols-outlined" aria-hidden="true">flight_land</span>
              Arrivals
            </button>
          </div>

          <div className="flights-popup-body">
            <div className="flights-no-api">
              <span className="material-symbols-outlined flights-no-api-icon" aria-hidden="true">info</span>
              <p>
                No free API provides real-time CPH {tab === 'dep' ? 'departure' : 'arrival'} data for commercial use
                without backend infrastructure. Live data is available on the official airport board.
              </p>
            </div>

            <a
              href={CPH_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="flights-cph-btn"
            >
              <span className="material-symbols-outlined" aria-hidden="true">
                {tab === 'dep' ? 'flight_takeoff' : 'flight_land'}
              </span>
              View Live {tab === 'dep' ? 'Departures' : 'Arrivals'}
              <span className="material-symbols-outlined flights-external" aria-hidden="true">open_in_new</span>
            </a>

            <p className="flights-cph-note">
              Opens the official Copenhagen Airport flight board at cph.dk in a new tab.
            </p>
          </div>
        </div>
      )}

      <button
        type="button"
        className="floating-flights-button"
        onClick={() => setOpen((v) => !v)}
        title="Airport Flights"
        aria-label="Airport Flights — Copenhagen Airport"
        aria-expanded={open}
      >
        <span className="material-symbols-outlined" aria-hidden="true">flight</span>
        <span className="floating-flights-label">Flights</span>
      </button>
    </div>
  );
};

export default FloatingFlightsButton;
