import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { validatePdfFile, readPdfFile } from '../../utils/dagensTal/browserPdf';
import { parsePackageForecast, forecastSummary } from '../../utils/dagensTal/packageForecast';
import { parseEventList, blocksForDate } from '../../utils/dagensTal/eventList';
import {
  manualConference, deriveConference, setOverride, setEventFlag,
  conferenceRowsForPdf, isAncillary, STATUS_LABELS, CANCELLED_STATUSES, UNCONFIRMED_STATUSES,
} from '../../utils/dagensTal/conference';
import { addDaysIso, formatDanishDate } from '../../utils/dagensTal/dates';
import { createReviewSession, selectReviewDate, editReviewList, resetReviewDate } from '../../utils/dagensTal/reviewSession';
import { generateDagensTalPdf, assessDagensTalFit } from '../../utils/dagensTal/generatePdf';
import ConferencePublisher from './ConferencePublisher';
import './dagens-tal.css';

// All report data lives in component state only: nothing is written to
// localStorage or any server, and the PDFs never leave the browser. The only
// write is the explicit "Publish conferences" step (admins), which stores the
// reviewed conference values as announcements. Leaving the page or pressing
// "New report" discards everything else.

const EMPTY_SLOT = { file: null, status: 'empty', error: null, pages: null };
const EMPTY_MANUAL = { afrejser: '', ankomster: '', oos: '', ooo: '', ledige: '', belaegning: '' };

const formatSize = (bytes) => (bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`);

function SourceBadge({ source }) {
  const map = { pdf: ['From PDF', 'is-pdf'], edited: ['Edited', 'is-edited'], manual: ['Manual', 'is-manual'] };
  const [label, cls] = map[source] || map.pdf;
  return <span className={`dt-source ${cls}`}>{label}</span>;
}

function IssueList({ issues, id }) {
  if (!issues.length) return null;
  return (
    <ul className="dt-issues" id={id}>
      {issues.map((issue, i) => (
        <li key={i} className={`dt-issue is-${issue.level}`}>
          <span className="material-symbols-outlined" aria-hidden="true">{issue.level === 'error' ? 'error' : 'warning'}</span>
          <span>{issue.message}</span>
        </li>
      ))}
    </ul>
  );
}

/* ── Upload slot ───────────────────────────────────────────── */

function UploadSlot({ title, hint, slot, onFile, onRemove, parseErrors, summary }) {
  const inputRef = useRef(null);
  const [dragging, setDragging] = useState(false);

  const pick = () => inputRef.current?.click();
  const handleFiles = (files) => {
    if (files && files[0]) onFile(files[0]);
  };

  const hasFile = Boolean(slot.file);
  const errors = [slot.error, ...(parseErrors || [])].filter(Boolean);
  const state = slot.status === 'reading' ? 'reading' : errors.length ? 'error' : hasFile ? 'done' : 'empty';

  return (
    <div
      className={`dt-drop is-${state} ${dragging ? 'is-dragging' : ''}`}
      onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => { e.preventDefault(); setDragging(false); handleFiles(e.dataTransfer.files); }}
    >
      <input
        ref={inputRef}
        type="file"
        accept="application/pdf,.pdf"
        className="dt-visually-hidden"
        tabIndex={-1}
        onChange={(e) => { handleFiles(e.target.files); e.target.value = ''; }}
      />
      <div className="dt-drop-head">
        <span className="dt-drop-icon material-symbols-outlined" aria-hidden="true">
          {state === 'done' ? 'task' : state === 'error' ? 'error' : state === 'reading' ? 'hourglass_top' : 'upload_file'}
        </span>
        <div className="dt-drop-titles">
          <span className="dt-drop-title">{title}</span>
          <span className="dt-drop-hint">{hint}</span>
        </div>
      </div>

      {!hasFile ? (
        <button type="button" className="dt-drop-target" onClick={pick}>
          <span>Drag the PDF here or <u>browse files</u></span>
          <small>PDF only · max 15 MB</small>
        </button>
      ) : (
        <div className="dt-file">
          <div className="dt-file-info">
            <span className="dt-file-name" title={slot.file.name}>{slot.file.name}</span>
            <span className="dt-file-meta">
              {formatSize(slot.file.size)} ·{' '}
              <span role="status">
                {state === 'reading' && 'Reading…'}
                {state === 'done' && 'Read successfully'}
                {state === 'error' && 'Could not be used'}
              </span>
            </span>
            {summary && state === 'done' && <span className="dt-file-meta">{summary}</span>}
          </div>
          <div className="dt-file-actions">
            <button type="button" className="ft-btn-ghost dt-btn-sm" onClick={pick}>Replace</button>
            <button type="button" className="ft-btn-ghost dt-btn-sm" onClick={onRemove}>Remove</button>
          </div>
        </div>
      )}
      {errors.length > 0 && (
        <IssueList issues={errors.map((message) => ({ level: 'error', message }))} />
      )}
    </div>
  );
}

/* ── Guest total tile ──────────────────────────────────────── */

function TotalTile({ label, result, dayLabel }) {
  return (
    <div className={`dt-total ${result?.error ? 'is-error' : ''}`}>
      <span className="ft-label-caps">{label}</span>
      <div className="dt-total-value">{result?.total ?? '—'}</div>
      {result && !result.error && (
        <p className="dt-total-calc">
          {result.adults} adults + {result.children} children · {dayLabel} {formatDanishDate(result.date)}
        </p>
      )}
      {result?.error && <IssueList issues={[{ level: 'error', message: result.error }]} />}
      {result?.warnings?.length > 0 && <IssueList issues={result.warnings.map((message) => ({ level: 'warning', message }))} />}
      {!result && <p className="dt-total-calc">Upload the Package Forecast and choose a date.</p>}
      {result && !result.error && <SourceBadge source="pdf" />}
    </div>
  );
}

/* ── Conference review card ────────────────────────────────── */

function ConferenceCard({ conf, index, count, onChange, onMove, onRemove }) {
  const { fields, issues, extracted } = deriveConference(conf);
  const byField = (f) => issues.filter((i) => i.field === f);
  const general = issues.filter((i) => !['name', 'time', 'rooms', 'pax'].includes(i.field));
  const hasError = issues.some((i) => i.level === 'error');
  const base = `dt-conf-${conf.id}`;

  const edit = (field) => (e) => {
    const value = e.target.value;
    if (conf.source === 'pdf' && value === fields[field].extracted) onChange(setOverride(conf, field, undefined));
    else onChange(setOverride(conf, field, value));
  };

  const fieldRow = (field, label, opts = {}) => {
    const f = fields[field];
    const fieldIssues = byField(field);
    const issueId = fieldIssues.length ? `${base}-${field}-issues` : undefined;
    return (
      <div className={`dt-field ${opts.className || ''}`}>
        <div className="dt-field-head">
          <label htmlFor={`${base}-${field}`}>{label}</label>
          <SourceBadge source={f.source} />
        </div>
        <input
          id={`${base}-${field}`}
          className={`dt-input ${fieldIssues.some((i) => i.level === 'error') ? 'is-invalid' : ''}`}
          type="text"
          inputMode={opts.inputMode}
          value={f.value}
          placeholder={opts.placeholder}
          onChange={edit(field)}
          aria-describedby={issueId}
          aria-invalid={fieldIssues.some((i) => i.level === 'error') || undefined}
        />
        {f.source === 'edited' && (
          <div className="dt-field-extracted">
            <span>PDF: {f.extracted || '—'}</span>
            <button type="button" className="dt-link-btn" onClick={() => onChange(setOverride(conf, field, undefined))}>Reset</button>
          </div>
        )}
        <IssueList issues={fieldIssues} id={issueId} />
      </div>
    );
  };

  return (
    <article id={base} className={`dt-conf ${hasError ? 'has-error' : ''}`} aria-label={`Conference ${index + 1}: ${fields.name.value || 'unnamed'}`}>
      <header className="dt-conf-head">
        <span className="dt-conf-num">{index + 1}</span>
        <div className="dt-conf-meta">
          {conf.source === 'pdf' ? (
            <span>
              {conf.accountName && <>Account: <strong>{conf.accountName}</strong></>}
              {conf.blockStatus && <> · Block status {conf.blockStatus}</>}
              {conf.busBlockId && <> · Bus. Block {conf.busBlockId}</>}
              {conf.pages.length > 0 && <> · PDF page {conf.pages.join(', ')}</>}
            </span>
          ) : (
            <span>Added manually</span>
          )}
        </div>
        <div className="dt-conf-actions">
          <button type="button" className="dt-icon-btn" onClick={() => onMove(-1)} disabled={index === 0} aria-label="Move up" title="Move up">
            <span className="material-symbols-outlined" aria-hidden="true">arrow_upward</span>
          </button>
          <button type="button" className="dt-icon-btn" onClick={() => onMove(1)} disabled={index === count - 1} aria-label="Move down" title="Move down">
            <span className="material-symbols-outlined" aria-hidden="true">arrow_downward</span>
          </button>
          <button type="button" className="dt-icon-btn is-danger" onClick={onRemove} aria-label="Remove conference" title="Remove conference">
            <span className="material-symbols-outlined" aria-hidden="true">delete</span>
          </button>
        </div>
      </header>

      <div className="dt-conf-grid">
        {fieldRow('name', 'Conference', { className: 'dt-span-2', placeholder: 'Business block name' })}
        {fieldRow('time', 'Time', { placeholder: '08:00–17:00' })}
        {fieldRow('pax', 'Pax (EXP)', { inputMode: 'numeric', placeholder: '0' })}
        {fieldRow('rooms', 'Room', { className: 'dt-span-full', placeholder: 'Flexi Room + 107' })}
      </div>

      <IssueList issues={general} />

      {conf.events.length > 0 && (
        <details className="dt-events" open={hasError || undefined}>
          <summary>
            Event rows ({extracted.included.length} of {conf.events.length} included)
          </summary>
          <div className="dt-events-list" role="table" aria-label="Event rows">
            <div className="dt-event dt-event-head" role="row">
              <span role="columnheader">Use</span>
              <span role="columnheader">Event</span>
              <span role="columnheader">Status</span>
              <span role="columnheader">Event Time</span>
              <span role="columnheader">Function room</span>
              <span role="columnheader">EXP</span>
              <span role="columnheader">Count time</span>
            </div>
            {conf.events.map((ev) => {
              const zero = isAncillary(ev);
              const statusCls = CANCELLED_STATUSES.has(ev.status) ? 'is-cancelled' : UNCONFIRMED_STATUSES.has(ev.status) ? 'is-unconfirmed' : '';
              return (
                <div key={ev.id} className={`dt-event ${ev.included ? '' : 'is-excluded'}`} role="row">
                  <span role="cell">
                    <input
                      type="checkbox"
                      className="dt-check"
                      checked={ev.included}
                      onChange={(e) => onChange(setEventFlag(conf, ev.id, 'included', e.target.checked))}
                      aria-label={`Include ${ev.name || 'event'}`}
                    />
                  </span>
                  <span role="cell" className="dt-event-name">
                    {ev.name || <em>No name</em>}
                    {ev.eventId && <small>ID {ev.eventId}</small>}
                    {ev.warnings.length > 0 && <small className="dt-event-warn">{ev.warnings.join(' · ')}</small>}
                  </span>
                  <span role="cell">
                    <span className={`dt-status ${statusCls}`} title={STATUS_LABELS[ev.status] || ev.status}>{ev.status || '—'}</span>
                  </span>
                  <span role="cell" className="dt-mono">{ev.eventTime || '—'}</span>
                  <span role="cell">{ev.functionRoom || '—'}</span>
                  <span role="cell" className="dt-mono">
                    {ev.exp ?? '—'}
                    {zero && <small className="dt-zero">0 pax</small>}
                  </span>
                  <span role="cell">
                    <input
                      type="checkbox"
                      className="dt-check"
                      checked={ev.countTime}
                      disabled={!ev.included || !ev.time}
                      onChange={(e) => onChange(setEventFlag(conf, ev.id, 'countTime', e.target.checked))}
                      aria-label={`Count ${ev.name || 'event'} in the time range`}
                    />
                  </span>
                </div>
              );
            })}
          </div>
          <p className="dt-events-note">
            Rows with 0 or missing EXP (special diets, setup, etc.) are left out of the time range by default but their rooms are kept. Tick “Count time” to include them.
          </p>
        </details>
      )}
    </article>
  );
}

/* ── Main panel ────────────────────────────────────────────── */

export default function DagensTalPanel({ isAdmin = false }) {
  const [dateIso, setDateIso] = useState('');
  const [forecast, setForecast] = useState(EMPTY_SLOT);
  const [events, setEvents] = useState(EMPTY_SLOT);
  const [session, setSession] = useState(createReviewSession);
  const conferences = session.list;
  const [acceptedEventDate, setAcceptedEventDate] = useState(null);
  const [manual, setManual] = useState(EMPTY_MANUAL);
  const [acknowledged, setAcknowledged] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [generateError, setGenerateError] = useState(null);
  const [generated, setGenerated] = useState(null);
  const readSeq = useRef({ forecast: 0, events: 0 });

  // Date mapping: Antal pax inh. total = previous day; Blivere, conferences and heading = selected date.
  const previousIso = dateIso ? addDaysIso(dateIso, -1) : null;

  const loadFile = useCallback(async (kind, file) => {
    const set = kind === 'forecast' ? setForecast : setEvents;
    const invalid = validatePdfFile(file);
    if (invalid) {
      set({ file, status: 'error', error: invalid, pages: null });
      return;
    }
    const seq = (readSeq.current[kind] += 1);
    set({ file, status: 'reading', error: null, pages: null });
    try {
      const { pages } = await readPdfFile(file);
      if (readSeq.current[kind] !== seq) return;
      set({ file, status: 'done', error: null, pages });
    } catch (err) {
      if (readSeq.current[kind] !== seq) return;
      set({ file, status: 'error', error: err.message, pages: null });
    }
  }, []);

  const removeFile = (kind) => {
    readSeq.current[kind] += 1;
    (kind === 'forecast' ? setForecast : setEvents)(EMPTY_SLOT);
  };

  const forecastParsed = useMemo(() => (forecast.pages ? parsePackageForecast({ pages: forecast.pages }) : null), [forecast.pages]);
  const eventsParsed = useMemo(() => (events.pages ? parseEventList({ pages: events.pages }) : null), [events.pages]);

  const totals = useMemo(
    () => (forecastParsed?.ok && dateIso ? forecastSummary(forecastParsed, dateIso) : null),
    [forecastParsed, dateIso],
  );

  const eventSelection = useMemo(() => {
    if (!eventsParsed?.ok || !dateIso) return null;
    const sel = blocksForDate(eventsParsed, dateIso);
    const accepted = acceptedEventDate
      && acceptedEventDate.parsed === eventsParsed
      && acceptedEventDate.selected === dateIso ? acceptedEventDate.date : null;
    if (sel.error && accepted) {
      return { ...blocksForDate(eventsParsed, accepted), error: null, overridden: accepted };
    }
    return sel;
  }, [eventsParsed, dateIso, acceptedEventDate]);

  const selectedBlocks = eventSelection && !eventSelection.error ? eventSelection.blocks : [];

  // Re-filter the already-parsed Event List whenever the date (or the file) changes.
  // Corrections stay with the date they were made for — see reviewSession.js.
  useEffect(() => {
    setSession((s) => selectReviewDate(s, { parsed: eventsParsed, date: dateIso, blocks: selectedBlocks }));
    setAcknowledged(false);
  }, [eventSelection, eventsParsed, dateIso]);

  useEffect(() => { setGenerated(null); }, [dateIso, conferences, manual, totals]);

  // Warn before generating if the conferences cannot fit legibly on one A4 page.
  const [fitsOnePage, setFitsOnePage] = useState(true);
  useEffect(() => {
    let live = true;
    assessDagensTalFit(conferenceRowsForPdf(conferences))
      .then((r) => { if (live) setFitsOnePage(r.fits); })
      .catch(() => { if (live) setFitsOnePage(true); });
    return () => { live = false; };
  }, [conferences]);

  const resetAll = () => {
    const hasData = forecast.file || events.file || dateIso || conferences.length || Object.values(manual).some(Boolean);
    if (hasData && !window.confirm('Start a new report? Uploaded files and all entered data will be cleared.')) return;
    readSeq.current.forecast += 1;
    readSeq.current.events += 1;
    setDateIso('');
    setForecast(EMPTY_SLOT);
    setEvents(EMPTY_SLOT);
    setSession(createReviewSession());
    setAcceptedEventDate(null);
    setManual(EMPTY_MANUAL);
    setAcknowledged(false);
    setGenerateError(null);
    setGenerated(null);
  };

  const editList = (fn) => setSession((s) => editReviewList(s, fn(s.list)));
  const updateConf = (id, next) => editList((list) => list.map((c) => (c.id === id ? next : c)));
  const moveConf = (index, dir) => editList((list) => {
    const next = [...list];
    const target = index + dir;
    if (target < 0 || target >= next.length) return list;
    [next[index], next[target]] = [next[target], next[index]];
    return next;
  });
  const removeConf = (id) => editList((list) => list.filter((c) => c.id !== id));
  const addConf = () => editList((list) => [...list, manualConference()]);
  const resetCorrections = () => {
    if (window.confirm(`Discard all corrections for ${formatDanishDate(dateIso)} and rebuild the conferences from the Event List?`)) {
      setSession((s) => resetReviewDate(s, selectedBlocks));
    }
  };

  // ---- Review summary ---------------------------------------------------
  const allIssues = useMemo(() => {
    const out = [];
    if (!dateIso) out.push({ level: 'error', message: 'Choose the Dagens Tal date.', target: 'dt-date' });
    if (!forecast.pages) out.push({ level: 'warning', message: 'No Package Forecast — guest totals will be blank.', target: 'dt-step-upload' });
    else if (forecastParsed && !forecastParsed.ok) out.push({ level: 'error', message: 'The Package Forecast could not be read.', target: 'dt-step-upload' });
    if (totals?.paxInhouse.error) out.push({ level: 'error', message: `Antal pax inh. total: ${totals.paxInhouse.error}`, target: 'dt-step-totals' });
    if (totals?.blivere.error) out.push({ level: 'error', message: `Blivere (pax): ${totals.blivere.error}`, target: 'dt-step-totals' });
    if (!events.pages) out.push({ level: 'warning', message: 'No Event List — only manually added conferences will be included.', target: 'dt-step-upload' });
    else if (eventsParsed && !eventsParsed.ok) out.push({ level: 'error', message: 'The Event List could not be read.', target: 'dt-step-upload' });
    if (eventSelection?.error) out.push({ level: 'error', message: eventSelection.error, target: 'dt-step-conf' });
    if (eventSelection?.overridden) out.push({ level: 'warning', message: `Event List for ${formatDanishDate(eventSelection.overridden)} is used instead of the selected date (${formatDanishDate(dateIso)}).`, target: 'dt-step-conf' });
    conferences.forEach((c, i) => {
      const { fields, issues } = deriveConference(c);
      issues.forEach((issue) => out.push({
        level: issue.level,
        message: `${i + 1}. ${fields.name.value || 'Unnamed conference'}: ${issue.message}`,
        target: `dt-conf-${c.id}`,
      }));
    });
    return out;
  }, [dateIso, forecast.pages, forecastParsed, totals, events.pages, eventsParsed, eventSelection, conferences]);

  const errorCount = allIssues.filter((i) => i.level === 'error').length;
  const needsAck = allIssues.length > 0;
  const canGenerate = Boolean(dateIso) && (!needsAck || acknowledged) && !generating;

  const buildPdf = async () => {
    const pct = manual.belaegning.trim();
    const bytes = await generateDagensTalPdf({
      dateText: formatDanishDate(dateIso),
      manual: { ...manual, belaegning: pct ? `${pct.replace(/\s*%$/, '')}%` : '' },
      totals: { paxInhouse: totals?.paxInhouse.total ?? '', blivere: totals?.blivere.total ?? '' },
      conferences: conferenceRowsForPdf(conferences),
    });
    return new Blob([bytes], { type: 'application/pdf' });
  };

  const runGenerate = async (mode) => {
    setGenerateError(null);
    setGenerating(true);
    const printWindow = mode === 'print' ? window.open('', '_blank') : null;
    try {
      const blob = await buildPdf();
      const url = URL.createObjectURL(blob);
      const fileName = `Dagens-tal-${formatDanishDate(dateIso)}.pdf`;
      if (printWindow) {
        printWindow.location.href = url;
      } else {
        const a = document.createElement('a');
        a.href = url;
        a.download = fileName;
        document.body.appendChild(a);
        a.click();
        a.remove();
      }
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
      setGenerated(fileName);
    } catch (err) {
      if (printWindow) printWindow.close();
      setGenerateError(`The PDF could not be generated: ${err.message}`);
    } finally {
      setGenerating(false);
    }
  };

  const jump = (target) => {
    const el = document.getElementById(target);
    if (!el) return;
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    const focusable = el.matches('input, button') ? el : el.querySelector('input, button');
    focusable?.focus({ preventScroll: true });
  };

  const manualField = (key, label, opts = {}) => (
    <div className="dt-field">
      <div className="dt-field-head"><label htmlFor={`dt-m-${key}`}>{label}</label></div>
      <input
        id={`dt-m-${key}`}
        className="dt-input"
        type="text"
        inputMode={opts.inputMode || 'numeric'}
        value={manual[key]}
        placeholder={opts.placeholder || ''}
        onChange={(e) => setManual((m) => ({ ...m, [key]: e.target.value }))}
      />
    </div>
  );

  const forecastSummaryText = forecastParsed?.ok
    ? `${forecastParsed.rowOrder.length} days · ${formatDanishDate(forecastParsed.rowOrder[0])} – ${formatDanishDate(forecastParsed.rowOrder.at(-1))}`
    : null;
  const eventDates = eventsParsed?.ok ? [...eventsParsed.dates].sort() : [];
  const eventDatesText = eventDates.length > 3
    ? `${formatDanishDate(eventDates[0])} – ${formatDanishDate(eventDates.at(-1))} (${eventDates.length} dates)`
    : eventDates.map(formatDanishDate).join(', ');
  const eventsSummaryText = eventsParsed?.ok
    ? `${eventsParsed.pageCount} page${eventsParsed.pageCount > 1 ? 's' : ''} · ${eventsParsed.blocks.length} booking${eventsParsed.blocks.length === 1 ? '' : 's'} · ${eventDatesText || 'no date found'}`
    : null;
  const stashedDates = Object.keys(session.stash).filter((d) => d !== dateIso).sort();

  return (
    <div className="ft-page dt-page">
      <header className="ft-page-header">
        <div className="ft-page-header-text">
          <span className="ft-page-eyebrow">Reception</span>
          <h1 className="ft-display-title">Dagens Tal</h1>
          <p className="ft-page-subtitle">Upload the Opera Cloud reports, review the figures and download the daily report. Files are processed in this browser only.</p>
        </div>
        <button type="button" className="ft-btn-ghost" onClick={resetAll}>
          <span className="material-symbols-outlined" aria-hidden="true">restart_alt</span>
          New report
        </button>
      </header>

      {/* Step 1 */}
      <section className="ft-card dt-step" id="dt-step-upload" aria-labelledby="dt-step-upload-title">
        <div className="dt-step-head">
          <span className="dt-step-num">1</span>
          <div>
            <h2 className="ft-card-title" id="dt-step-upload-title">Date & reports</h2>
            <p className="dt-step-sub">Choose the date first, then add both PDFs in any order.</p>
          </div>
        </div>

        <div className="dt-date-row">
          <div className="dt-field">
            <div className="dt-field-head"><label htmlFor="dt-date">Dato for Dagens Tal</label></div>
            <input
              id="dt-date"
              type="date"
              className={`dt-input ft-date-input ${!dateIso ? 'is-empty' : ''}`}
              value={dateIso}
              onChange={(e) => setDateIso(e.target.value)}
              aria-describedby="dt-date-help dt-date-map"
            />
            <p className="dt-date-help" id="dt-date-help">
              Select the date this Dagens Tal report is being prepared for. The guest figures and conferences will be calculated using their respective dates.
            </p>
          </div>
          <dl className={`dt-date-map ${dateIso ? '' : 'is-empty'}`} id="dt-date-map" aria-live="polite">
            <div className="dt-date-map-row is-primary">
              <dt>Report date (Dato)</dt>
              <dd>{dateIso ? formatDanishDate(dateIso) : '—'}</dd>
            </div>
            <div className="dt-date-map-row">
              <dt>Antal pax inh. total</dt>
              <dd>{previousIso ? formatDanishDate(previousIso) : '—'} <span>previous day</span></dd>
            </div>
            <div className="dt-date-map-row">
              <dt>Blivere (pax)</dt>
              <dd>{dateIso ? formatDanishDate(dateIso) : '—'} <span>selected date</span></dd>
            </div>
            <div className="dt-date-map-row">
              <dt>Conferences (Event List)</dt>
              <dd>{dateIso ? formatDanishDate(dateIso) : '—'} <span>selected date</span></dd>
            </div>
          </dl>
        </div>

        <div className="dt-drop-grid">
          <UploadSlot
            title="Package Forecast"
            hint="Adults and children in house"
            slot={forecast}
            parseErrors={forecastParsed?.errors}
            summary={forecastSummaryText}
            onFile={(f) => loadFile('forecast', f)}
            onRemove={() => removeFile('forecast')}
          />
          <UploadSlot
            title="Event List Detailed"
            hint="Conferences for the selected date — one or several dates"
            slot={events}
            parseErrors={eventsParsed?.errors}
            summary={eventsSummaryText}
            onFile={(f) => loadFile('events', f)}
            onRemove={() => removeFile('events')}
          />
        </div>
      </section>

      {/* Step 2 */}
      <section className="ft-card dt-step" id="dt-step-totals" aria-labelledby="dt-step-totals-title">
        <div className="dt-step-head">
          <span className="dt-step-num">2</span>
          <div>
            <h2 className="ft-card-title" id="dt-step-totals-title">Guest totals</h2>
            <p className="dt-step-sub">Adults in Hse. + Children in Hse. from the Package Forecast — Antal pax inh. total from the previous day, Blivere (pax) from the selected date. BRE and Total are not used.</p>
          </div>
        </div>
        <div className="dt-total-grid">
          <TotalTile label="Antal pax inh. total" result={totals?.paxInhouse} dayLabel="Previous day" />
          <TotalTile label="Blivere (pax)" result={totals?.blivere} dayLabel="Selected date" />
        </div>
      </section>

      {/* Step 3 */}
      <section className="ft-card dt-step" id="dt-step-conf" aria-labelledby="dt-step-conf-title">
        <div className="dt-step-head">
          <span className="dt-step-num">3</span>
          <div>
            <h2 className="ft-card-title" id="dt-step-conf-title">Conferences{dateIso ? ` · ${formatDanishDate(dateIso)}` : ''}</h2>
            <p className="dt-step-sub">Events scheduled on the selected date{dateIso ? ` (${formatDanishDate(dateIso)})` : ''}. One card per business block — check names, times, rooms and Pax before generating.</p>
          </div>
        </div>

        {eventSelection?.error && (
          <div className="dt-banner is-error" role="alert">
            <span className="material-symbols-outlined" aria-hidden="true">event_busy</span>
            <div>
              <strong>Wrong date in the Event List.</strong> {eventSelection.error} Choose a date covered by the list, or upload an Event List that includes {formatDanishDate(dateIso)}.
              {eventsParsed.dates.length === 1 && (
                <div className="dt-banner-actions">
                  <button type="button" className="ft-btn-ghost dt-btn-sm" onClick={() => setAcceptedEventDate({ parsed: eventsParsed, selected: dateIso, date: eventsParsed.dates[0] })}>
                    Use the {formatDanishDate(eventsParsed.dates[0])} list anyway
                  </button>
                </div>
              )}
            </div>
          </div>
        )}
        {eventSelection?.overridden && (
          <div className="dt-banner is-warning" role="status">
            <span className="material-symbols-outlined" aria-hidden="true">warning</span>
            <div>Using the Event List for <strong>{formatDanishDate(eventSelection.overridden)}</strong>, not the selected date ({formatDanishDate(dateIso)}).</div>
          </div>
        )}
        {eventSelection && !eventSelection.error && eventSelection.otherDates.length > 0 && (
          <div className="dt-banner is-info" role="status">
            <span className="material-symbols-outlined" aria-hidden="true">date_range</span>
            <div>
              The uploaded Event List also covers {[...eventSelection.otherDates].sort().map(formatDanishDate).join(', ')}. Only {formatDanishDate(eventSelection.overridden || dateIso)} is shown — change the date above to see another day, no re-upload needed.
            </div>
          </div>
        )}
        {eventsParsed?.ok && eventSelection && eventSelection.undated > 0 && (
          <div className="dt-banner is-warning" role="status">
            <span className="material-symbols-outlined" aria-hidden="true">warning</span>
            <div>
              {eventSelection.undated} booking(s) in the Event List have no readable date heading and are not shown on any date. Check the PDF and add them manually if needed.
            </div>
          </div>
        )}
        {session.restored && (
          <div className="dt-banner is-warning" role="status">
            <span className="material-symbols-outlined" aria-hidden="true">history</span>
            <div>
              Your earlier corrections for <strong>{formatDanishDate(dateIso)}</strong> have been restored. Review them, or start again from the Event List.
              <div className="dt-banner-actions">
                <button type="button" className="ft-btn-ghost dt-btn-sm" onClick={resetCorrections}>Reset to PDF values</button>
              </div>
            </div>
          </div>
        )}
        {stashedDates.length > 0 && (
          <div className="dt-banner is-info" role="status">
            <span className="material-symbols-outlined" aria-hidden="true">info</span>
            <div>
              Corrections are kept in memory for {stashedDates.map(formatDanishDate).join(', ')} and come back when you select {stashedDates.length > 1 ? 'those dates' : 'that date'}. Only the selected date is included in the PDF.
            </div>
          </div>
        )}
        {session.discarded && (
          <div className="dt-banner is-warning" role="status">
            <span className="material-symbols-outlined" aria-hidden="true">warning</span>
            <div>A different Event List was loaded, so conference corrections made with the previous file were discarded.</div>
          </div>
        )}
        {eventsParsed?.ok && eventsParsed.warnings.length > 0 && (
          <IssueList issues={eventsParsed.warnings.map((message) => ({ level: 'warning', message }))} />
        )}

        {conferences.length === 0 ? (
          <p className="dt-empty">
            {events.pages ? 'No conferences for this date.' : 'Upload the Event List to see the selected date’s conferences, or add one manually.'}
          </p>
        ) : (
          <div className="dt-conf-list">
            {conferences.map((c, i) => (
              <ConferenceCard
                key={c.id}
                conf={c}
                index={i}
                count={conferences.length}
                onChange={(next) => updateConf(c.id, next)}
                onMove={(dir) => moveConf(i, dir)}
                onRemove={() => removeConf(c.id)}
              />
            ))}
          </div>
        )}
        <button type="button" className="ft-btn-ghost dt-add-btn" onClick={addConf}>
          <span className="material-symbols-outlined" aria-hidden="true">add</span>
          Add conference
        </button>
      </section>

      {/* Step 4 */}
      <section className="ft-card dt-step" id="dt-step-manual" aria-labelledby="dt-step-manual-title">
        <div className="dt-step-head">
          <span className="dt-step-num">4</span>
          <div>
            <h2 className="ft-card-title" id="dt-step-manual-title">Remaining figures</h2>
            <p className="dt-step-sub">Optional — blank fields stay blank on the report.</p>
          </div>
        </div>
        <div className="dt-manual-grid">
          <fieldset className="dt-fieldset">
            <legend>Afrejser & Ankomster</legend>
            <div className="dt-manual-fields">
              {manualField('afrejser', 'Afrejser')}
              {manualField('ankomster', 'Ankomster')}
              {manualField('oos', 'OOS')}
              {manualField('ooo', 'OOO')}
            </div>
          </fieldset>
          <fieldset className="dt-fieldset">
            <legend>Belægning i dag</legend>
            <div className="dt-manual-fields">
              {manualField('ledige', 'Ledige værelser')}
              {manualField('belaegning', 'Belægnings %', { inputMode: 'decimal', placeholder: '92.91' })}
            </div>
          </fieldset>
        </div>
      </section>

      {/* Step 5 */}
      <section className="ft-card dt-step" id="dt-step-generate" aria-labelledby="dt-step-generate-title">
        <div className="dt-step-head">
          <span className="dt-step-num">5</span>
          <div>
            <h2 className="ft-card-title" id="dt-step-generate-title">Generate</h2>
            <p className="dt-step-sub">A4 landscape PDF, ready to print or email.</p>
          </div>
        </div>

        {allIssues.length > 0 ? (
          <div className={`dt-summary ${errorCount ? 'is-error' : 'is-warning'}`}>
            <strong>
              {errorCount > 0 ? `${errorCount} item${errorCount > 1 ? 's' : ''} need${errorCount > 1 ? '' : 's'} attention` : 'Review the notes below'}
              {allIssues.length - errorCount > 0 && ` · ${allIssues.length - errorCount} note${allIssues.length - errorCount > 1 ? 's' : ''}`}
            </strong>
            <ul>
              {allIssues.map((issue, i) => (
                <li key={i} className={`dt-issue is-${issue.level}`}>
                  <span className="material-symbols-outlined" aria-hidden="true">{issue.level === 'error' ? 'error' : 'warning'}</span>
                  <button type="button" className="dt-link-btn" onClick={() => jump(issue.target)}>{issue.message}</button>
                </li>
              ))}
            </ul>
            {dateIso && (
              <label className="dt-ack">
                <input type="checkbox" className="dt-check" checked={acknowledged} onChange={(e) => setAcknowledged(e.target.checked)} />
                I have reviewed these items and want to generate the report anyway.
              </label>
            )}
          </div>
        ) : (
          <div className="dt-summary is-ok">
            <span className="material-symbols-outlined" aria-hidden="true">check_circle</span>
            <strong>Everything is ready.</strong>
          </div>
        )}

        {!fitsOnePage && (
          <div className="dt-banner is-warning" role="status">
            <span className="material-symbols-outlined" aria-hidden="true">warning</span>
            <div>
              <strong>{conferences.length} conferences do not fit legibly on one A4 page.</strong> Even at the smallest readable text size the schedule continues on a second page. Nothing is left out — shorten long names or room lists in step 3 to keep it on one page.
            </div>
          </div>
        )}

        <div className="dt-generate-actions">
          <button type="button" className="ft-btn-primary" disabled={!canGenerate} onClick={() => runGenerate('download')}>
            <span className="material-symbols-outlined" aria-hidden="true">download</span>
            {generating ? 'Generating…' : 'Download PDF'}
          </button>
          <button type="button" className="ft-btn-ghost" disabled={!canGenerate} onClick={() => runGenerate('print')}>
            <span className="material-symbols-outlined" aria-hidden="true">print</span>
            Open for printing
          </button>
        </div>
        <div role="status" aria-live="polite">
          {generated && <p className="dt-done">Created {generated}.</p>}
        </div>
        {generateError && <IssueList issues={[{ level: 'error', message: generateError }]} />}
      </section>

      {/* Step 6 — admins only (announcement writes are admin-only in the Firestore rules) */}
      {isAdmin && (
        <section className="ft-card dt-step" id="dt-step-publish" aria-labelledby="dt-step-publish-title">
          <div className="dt-step-head">
            <span className="dt-step-num">6</span>
            <div>
              <h2 className="ft-card-title" id="dt-step-publish-title">Publish conferences</h2>
              <p className="dt-step-sub">Share the reviewed conferences with staff. They appear in the Conferences tab of the announcement bell, without a popup. Publishing again updates the same announcements instead of creating duplicates.</p>
            </div>
          </div>
          <ConferencePublisher
            conferences={conferences}
            eventDate={dateIso ? (eventSelection?.overridden || dateIso) : ''}
            reportDate={dateIso}
            parsed={eventsParsed}
            selection={eventSelection}
          />
        </section>
      )}
    </div>
  );
}
