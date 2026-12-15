import React, { useEffect, useState } from 'react';
import {
  subscribeToBreakfastTimes,
  subscribeToHandoverNotes,
} from '../../../firebase/database';
import { DEFAULT_HOTEL_INFO } from '../../../firebase/dashboardConfig';

export default function HskMobileInfoPanel({ hotelInfo: hotelInfoProp }) {
  const [breakfastTimes, setBreakfastTimes] = useState({ start: '07:00', end: '11:00' });
  const [savedHandovers, setSavedHandovers] = useState({});
  const today = new Date().toISOString().split('T')[0];

  useEffect(() => {
    const u1 = subscribeToBreakfastTimes(setBreakfastTimes);
    const u2 = subscribeToHandoverNotes(setSavedHandovers);
    return () => {
      u1();
      u2();
    };
  }, []);

  const todayHandover = savedHandovers[today];
  const hotel = { ...DEFAULT_HOTEL_INFO, ...hotelInfoProp };

  return (
    <div className="him-scroll">
      {/* ── Hotel identity ── */}
      <div className="him-card him-identity">
        <div className="him-hotel-icon">
          <span className="material-symbols-outlined">domain</span>
        </div>
        <div className="him-hotel-meta">
          <h2 className="him-hotel-name">{hotel.name}</h2>
          <p className="him-hotel-city">Frederiksberg, Denmark</p>
        </div>
      </div>

      {/* ── Contact ── */}
      <div className="him-card">
        <p className="him-section-label">Contact</p>
        <ul className="him-contact-list">
          <li className="him-contact-row">
            <span className="him-contact-icon">
              <span className="material-symbols-outlined">location_on</span>
            </span>
            <div className="him-contact-info">
              <span className="him-contact-label">Address</span>
              <span className="him-contact-value">{hotel.address}</span>
            </div>
          </li>
          <li className="him-contact-row">
            <span className="him-contact-icon">
              <span className="material-symbols-outlined">phone</span>
            </span>
            <div className="him-contact-info">
              <span className="him-contact-label">Phone</span>
              <a href={`tel:${hotel.phone}`} className="him-contact-value him-link">
                {hotel.phone}
              </a>
            </div>
          </li>
          <li className="him-contact-row">
            <span className="him-contact-icon">
              <span className="material-symbols-outlined">mail</span>
            </span>
            <div className="him-contact-info">
              <span className="him-contact-label">Email</span>
              <a href={`mailto:${hotel.email}`} className="him-contact-value him-link">
                {hotel.email}
              </a>
            </div>
          </li>
        </ul>
      </div>

      {/* ── Hotel times ── */}
      <div className="him-card">
        <p className="him-section-label">Hotel Times</p>
        <div className="him-times-grid">
          <div className="him-time-tile">
            <span className="him-time-icon">
              <span className="material-symbols-outlined">restaurant</span>
            </span>
            <span className="him-time-label">Breakfast</span>
            <span className="him-time-value">{breakfastTimes.start}–{breakfastTimes.end}</span>
          </div>
          <div className="him-time-tile">
            <span className="him-time-icon">
              <span className="material-symbols-outlined">meeting_room</span>
            </span>
            <span className="him-time-label">Check-out</span>
            <span className="him-time-value">{hotel.checkOut}</span>
          </div>
          <div className="him-time-tile">
            <span className="him-time-icon">
              <span className="material-symbols-outlined">key</span>
            </span>
            <span className="him-time-label">Check-in</span>
            <span className="him-time-value">{hotel.checkIn}</span>
          </div>
        </div>
      </div>

      {/* ── Today's handover ── */}
      <div className="him-card">
        <div className="him-handover-head">
          <span className="him-handover-head-icon">
            <span className="material-symbols-outlined">assignment</span>
          </span>
          <p className="him-section-label him-section-label--flush">Today&apos;s Handover</p>
        </div>
        {todayHandover ? (
          <p className="him-handover-text">{todayHandover}</p>
        ) : (
          <div className="him-handover-empty">
            <span className="material-symbols-outlined">notes</span>
            <p>No handover notes for today.</p>
          </div>
        )}
      </div>
    </div>
  );
}
