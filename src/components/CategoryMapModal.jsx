import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import { MapContainer, TileLayer, Marker, Popup, Polyline, useMap } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import { useExploreContent } from '../hooks/useExploreContent';
import { formatLastUpdated } from '../firebase/exploreContent';
import { useAuth } from '../hooks/useAuth';
import ExploreAdminSection from './ExploreAdminSection';
import './FloatingMapButton.css';
import './explore-ui.css';

const HOTEL_COORDS = [55.6816, 12.5290];
const HOTEL_ADDRESS = 'Scandic Falkoner, Falkoner Alle 9, 2000 Frederiksberg, Denmark';

const REGIONS = [
  { id: 'all', label: 'All regions' },
  { id: 'greater-copenhagen', label: 'Copenhagen' },
  { id: 'north-zealand', label: 'North Zealand' },
  { id: 'south-zealand', label: 'South Zealand' },
  { id: 'funen', label: 'Funen' },
  { id: 'jutland', label: 'Jutland' },
  { id: 'bornholm', label: 'Bornholm' },
];

const haversineKm = ([lat1, lng1], [lat2, lng2]) => {
  const R = 6371;
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLng = (lng2 - lng1) * Math.PI / 180;
  const a = Math.sin(dLat / 2) ** 2
    + Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.asin(Math.sqrt(a));
};

const getDirectionsUrl = (place) => {
  const destination = place.mapQuery || place.address || place.name;
  return `https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(HOTEL_ADDRESS)}&destination=${encodeURIComponent(destination)}&travelmode=${place.travelMode || 'transit'}`;
};

const makeMarkerIcon = (emoji, isActive) => L.divIcon({
  className: '',
  html: `<div class="explore-map-marker${isActive ? ' is-active' : ''}" role="img" aria-label="${emoji}">${emoji}</div>`,
  iconSize: [32, 32],
  iconAnchor: [16, 32],
  popupAnchor: [0, -32],
});

const hotelIcon = L.divIcon({
  className: '',
  html: `<div class="explore-map-marker explore-map-marker--hotel" role="img" aria-label="Hotel">H</div>`,
  iconSize: [32, 32],
  iconAnchor: [16, 32],
  popupAnchor: [0, -32],
});

const MapViewController = ({ selectedPlace }) => {
  const map = useMap();
  useEffect(() => {
    if (selectedPlace && Array.isArray(selectedPlace.coords) && selectedPlace.coords.length === 2) {
      map.flyToBounds(
        [HOTEL_COORDS, selectedPlace.coords],
        { padding: [60, 60], maxZoom: 14, duration: 1.0 }
      );
    }
  }, [selectedPlace, map]);
  return null;
};

const includesSearchTerm = (place, term) => {
  const haystack = [place.name, place.summary, place.staffTip, place.address, place.distance, ...(place.tags || [])]
    .filter(Boolean).join(' ').toLowerCase();
  return haystack.includes(term.toLowerCase());
};

const DistanceRow = ({ place }) => {
  if (!Array.isArray(place.coords) || place.coords.length !== 2) return null;
  const km = haversineKm(HOTEL_COORDS, place.coords);
  const label = km < 1 ? `${Math.round(km * 1000)} m` : `${km.toFixed(1)} km`;
  return (
    <span className="explore-straight-line" title="Direct distance from hotel">
      <span className="material-symbols-outlined" aria-hidden="true">straighten</span>
      Direct distance: {label}
      {!place.coordsVerified && <span className="explore-approx"> (approx.)</span>}
    </span>
  );
};

const PlaceDetail = ({ place, onBack }) => {
  const updated = formatLastUpdated(place.lastUpdated, place.updateSource);
  return (
    <article className="explore-detail-panel">
      <div className="explore-detail-header">
        <button type="button" className="explore-detail-back" onClick={onBack} aria-label="Back to list">
          <span className="material-symbols-outlined">arrow_back</span>
        </button>
        <div className="explore-detail-icon" aria-hidden="true">{place.icon}</div>
        <div>
          <h3 className="explore-detail-name">{place.name}</h3>
          {place.distance && <p className="explore-detail-dist">{place.distance}</p>}
        </div>
      </div>

      <div className="explore-detail-body">
        <DistanceRow place={place} />

        {place.summary && <p className="explore-detail-summary">{place.summary}</p>}

        {place.staffTip && (
          <div className="explore-staff-tip">
            <span>Staff tip</span>
            <p>{place.staffTip}</p>
          </div>
        )}

        {place.tags?.length > 0 && (
          <div className="explore-tags">
            {place.tags.map((tag) => (
              <span key={tag}>{tag}</span>
            ))}
          </div>
        )}

        <div className="explore-contact-list">
          {place.address && <span className="explore-contact-row"><span className="material-symbols-outlined" aria-hidden="true">location_on</span>{place.address}</span>}
          {place.openingHours && <span className="explore-contact-row"><span className="material-symbols-outlined" aria-hidden="true">schedule</span>{place.openingHours}</span>}
          {place.phone && <a className="explore-contact-row" href={`tel:${place.phone.replace(/\s/g, '')}`}><span className="material-symbols-outlined" aria-hidden="true">call</span>{place.phone}</a>}
          {place.email && <a className="explore-contact-row" href={`mailto:${place.email}`}><span className="material-symbols-outlined" aria-hidden="true">mail</span>{place.email}</a>}
        </div>

        {place.lastUpdated && (
          <span className={`explore-card-updated ${updated.type}`}>{updated.label}</span>
        )}

        <div className="explore-detail-actions">
          <a className="explore-btn explore-btn-primary" href={getDirectionsUrl(place)} target="_blank" rel="noopener noreferrer">
            <span className="material-symbols-outlined" aria-hidden="true">directions</span>
            Get directions
          </a>
          {place.website && (
            <a className="explore-btn" href={place.website} target="_blank" rel="noopener noreferrer">
              <span className="material-symbols-outlined" aria-hidden="true">open_in_new</span>
              Website
            </a>
          )}
        </div>
      </div>
    </article>
  );
};

const PlaceRow = ({ place, isActive, onClick }) => (
  <button
    type="button"
    className={`explore-place-row${isActive ? ' is-active' : ''}${place.pinned ? ' is-pinned' : ''}`}
    onClick={onClick}
  >
    <span className="explore-row-icon" aria-hidden="true">{place.icon}</span>
    <span className="explore-row-body">
      <strong className="explore-row-name">{place.name}</strong>
      {place.distance && <small className="explore-row-dist">{place.distance}</small>}
    </span>
    {Array.isArray(place.coords) && place.coords.length === 2 && (
      <span className="explore-row-map-pin material-symbols-outlined" aria-label="Has map location">location_on</span>
    )}
  </button>
);

const CategoryMapModal = ({ isOpen, onClose }) => {
  const { isAuthenticated } = useAuth();
  const { categories, getPlacesByCategory, loading, content, usingLocalFallback } = useExploreContent();
  const [selectedCategory, setSelectedCategory] = useState('attractions');
  const [selectedPlace, setSelectedPlace] = useState(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [showEditor, setShowEditor] = useState(false);
  const [selectedRegion, setSelectedRegion] = useState('all');

  useEffect(() => {
    if (categories.length && !categories.find((c) => c.id === selectedCategory)) {
      setSelectedCategory(categories[0].id);
      setSelectedPlace(null);
    }
  }, [categories, selectedCategory]);

  useEffect(() => {
    setSelectedPlace(null);
    setSelectedRegion('all');
  }, [selectedCategory]);

  useEffect(() => {
    if (!isOpen) return undefined;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const handleKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', handleKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener('keydown', handleKey);
    };
  }, [isOpen, onClose]);

  const activeCategory = categories.find((c) => c.id === selectedCategory) || categories[0];

  const visiblePlaces = useMemo(() => {
    let places = getPlacesByCategory(selectedCategory);
    if (searchTerm.trim()) places = places.filter((p) => includesSearchTerm(p, searchTerm.trim()));
    if (selectedRegion !== 'all') {
      places = places.filter((p) => (p.region || 'greater-copenhagen') === selectedRegion);
    }
    return places;
  }, [getPlacesByCategory, selectedCategory, searchTerm, selectedRegion]);

  const availableRegions = useMemo(() => {
    const catPlaces = getPlacesByCategory(selectedCategory);
    const regionSet = new Set(catPlaces.map((p) => p.region || 'greater-copenhagen'));
    return REGIONS.filter((r) => r.id === 'all' || regionSet.has(r.id));
  }, [getPlacesByCategory, selectedCategory]);

  const mappablePlaces = useMemo(
    () => visiblePlaces.filter((p) => Array.isArray(p.coords) && p.coords.length === 2 && p.coords[0] && p.coords[1]),
    [visiblePlaces]
  );

  const handleSelectPlace = useCallback((place) => {
    setSelectedPlace(place);
  }, []);

  const totalPlaces = useMemo(
    () => categories.reduce((sum, cat) => sum + (cat.count || 0), 0),
    [categories]
  );

  if (!isOpen) return null;

  if (showEditor && isAuthenticated) {
    return (
      <div className="map-modal-overlay explore-overlay" onClick={onClose}>
        <div className="explore-staff-editor explore-premium" onClick={(e) => e.stopPropagation()}>
          <header className="explore-staff-editor-header">
            <div>
              <h2>Manage Explore Denmark</h2>
              <p>Edit recommendations, events, and categories.</p>
            </div>
            <div className="explore-staff-editor-actions">
              <button type="button" className="explore-secondary-link" onClick={() => setShowEditor(false)}>
                Back
              </button>
              <button type="button" className="map-modal-close explore-close" onClick={onClose} aria-label="Close">
                ×
              </button>
            </div>
          </header>
          <div className="explore-staff-editor-body">
            <ExploreAdminSection />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="map-modal-overlay explore-overlay" onClick={onClose}>
      <div className="explore-modal explore-premium" onClick={(e) => e.stopPropagation()}>

        {/* Header */}
        <header className="explore-modal-header">
          <div className="explore-modal-header-left">
            <h2>Explore Denmark</h2>
            <span className="explore-modal-meta">{categories.length} categories · {totalPlaces} places</span>
          </div>
          <div className="explore-modal-header-right">
            <label className="explore-search-label">
              <span className="material-symbols-outlined" aria-hidden="true">search</span>
              <input
                type="search"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search…"
                className="explore-search-input"
              />
            </label>
            {isAuthenticated && (
              <button type="button" className="explore-manage-btn" onClick={() => setShowEditor(true)}>
                Manage
              </button>
            )}
            <button type="button" className="map-modal-close explore-close" onClick={onClose} aria-label="Close">
              <span className="material-symbols-outlined">close</span>
            </button>
          </div>
        </header>

        {usingLocalFallback && (
          <div className="explore-offline-banner" role="status">
            Offline — showing saved content on this device.
          </div>
        )}

        {/* 3-panel body */}
        <div className="explore-3panel">

          {/* Panel 1: Category nav */}
          <aside className="explore-cat-nav" aria-label="Categories">
            {categories.map((cat) => (
              <button
                key={cat.id}
                type="button"
                className={`explore-cat-btn${selectedCategory === cat.id ? ' is-active' : ''}`}
                onClick={() => { setSelectedCategory(cat.id); setSearchTerm(''); }}
              >
                <span className="explore-cat-icon" aria-hidden="true">{cat.icon}</span>
                <span className="explore-cat-label">{cat.name}</span>
                <span className="explore-cat-count">{cat.count || 0}</span>
              </button>
            ))}
          </aside>

          {/* Panel 2: Map */}
          <div className="explore-map-pane">
            {loading ? (
              <div className="explore-map-loading">
                <div className="explore-loading-spinner" />
              </div>
            ) : (
              <MapContainer
                center={HOTEL_COORDS}
                zoom={13}
                className="explore-leaflet-map"
                zoomControl={true}
                scrollWheelZoom={true}
              >
                <TileLayer
                  attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
                  url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                />
                <MapViewController selectedPlace={selectedPlace} />
                {/* Hotel marker */}
                <Marker position={HOTEL_COORDS} icon={hotelIcon}>
                  <Popup>
                    <strong>Scandic Falkoner</strong><br />
                    Falkoner Alle 9, Frederiksberg
                  </Popup>
                </Marker>
                {/* Direct distance line */}
                {selectedPlace && Array.isArray(selectedPlace.coords) && selectedPlace.coords.length === 2 && (
                  <Polyline
                    positions={[HOTEL_COORDS, selectedPlace.coords]}
                    pathOptions={{ color: '#1a73e8', weight: 2.5, dashArray: '7 9', dashOffset: '0', opacity: 0.75 }}
                  />
                )}
                {/* Place markers */}
                {mappablePlaces.map((place) => (
                  <Marker
                    key={place.id}
                    position={place.coords}
                    icon={makeMarkerIcon(place.icon || '📍', selectedPlace?.id === place.id)}
                    eventHandlers={{ click: () => handleSelectPlace(place) }}
                  >
                    <Popup>
                      <strong>{place.name}</strong>
                      {place.distance && <><br /><small>{place.distance}</small></>}
                    </Popup>
                  </Marker>
                ))}
              </MapContainer>
            )}
            {activeCategory?.note && (
              <div className="explore-map-advisory">
                <span className="material-symbols-outlined" aria-hidden="true">info</span>
                {activeCategory.note}
              </div>
            )}
          </div>

          {/* Panel 3: Place list / detail */}
          <div className="explore-right-pane">
            {selectedPlace ? (
              <PlaceDetail place={selectedPlace} onBack={() => setSelectedPlace(null)} />
            ) : (
              <div className="explore-place-list">
                <div className="explore-list-header">
                  <h3>{activeCategory?.name}</h3>
                  <span className="explore-count">{visiblePlaces.length}</span>
                </div>
                {activeCategory?.description && (
                  <p className="explore-list-desc">{activeCategory.description}</p>
                )}
                {availableRegions.length > 1 && (
                  <div className="explore-region-filter" role="group" aria-label="Filter by region">
                    {availableRegions.map((r) => (
                      <button
                        key={r.id}
                        type="button"
                        className={`explore-region-chip${selectedRegion === r.id ? ' is-active' : ''}`}
                        onClick={() => setSelectedRegion(r.id)}
                      >
                        {r.label}
                      </button>
                    ))}
                  </div>
                )}
                {loading ? (
                  <div className="explore-loading">
                    <div className="explore-loading-spinner" />
                  </div>
                ) : visiblePlaces.length > 0 ? (
                  visiblePlaces.map((place) => (
                    <PlaceRow
                      key={place.id}
                      place={place}
                      isActive={selectedPlace?.id === place.id}
                      onClick={() => handleSelectPlace(place)}
                    />
                  ))
                ) : (
                  <div className="explore-empty-state">
                    <p>{searchTerm ? `No results for "${searchTerm}"` : 'No places in this region.'}</p>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        <footer className="explore-modal-footer">
          <span>Scandic Falkoner · Falkoner Alle 9, Frederiksberg</span>
          <span>Confirm hours and prices before booking</span>
        </footer>
      </div>
    </div>
  );
};

export default CategoryMapModal;
