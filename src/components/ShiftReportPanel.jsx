import React, { useEffect, useState, useMemo } from 'react';
import {
  submitShiftReport,
  acknowledgeReport,
  addReportCorrection,
  resolveIssue,
  deleteReport,
  deleteAllReports,
  getReportTotalCount,
  subscribeToPreviousShiftReport,
  subscribeToCurrentShiftReports,
  subscribeToUnresolvedIssues,
  subscribeToReportHistory,
  isExpectedPreviousReport,
  formatReportTime,
  PREVIOUS_SHIFT,
} from '../firebase/shiftReports';
import './shift-report.css';

const SECTION_LABELS = {
  summary: 'Shift Summary',
  guestMatters: 'Guest Matters & Special Requests',
  outstandingTasks: 'Outstanding Tasks',
  incidents: 'Incidents & Maintenance',
  reminders: 'Reminders for Next Shift',
  notes: 'Additional Notes',
};

const EMPTY_FORM = {
  summary: '',
  guestMatters: '',
  outstandingTasks: '',
  incidents: '',
  reminders: '',
  notes: '',
};

function ShiftBadge({ shift }) {
  return (
    <span className={`sr-shift-badge sr-shift-badge--${(shift || '').toLowerCase()}`}>
      {shift}
    </span>
  );
}

function ReportSections({ report }) {
  return (
    <div className="sr-sections">
      {Object.entries(SECTION_LABELS).map(([key, label]) => {
        if (!report[key]) return null;
        return (
          <div key={key} className="sr-section">
            <span className="sr-section-label ft-label-caps">{label}</span>
            <p className="sr-section-body">{report[key]}</p>
          </div>
        );
      })}
      {report.corrections?.length > 0 && (
        <div className="sr-section sr-section--corrections">
          <span className="sr-section-label ft-label-caps">Corrections &amp; Additions</span>
          {report.corrections.map((c, i) => (
            <div key={i} className="sr-correction">
              <p className="sr-section-body">{c.text}</p>
              <span className="sr-correction-meta">
                {c.addedBy?.displayName || 'Staff'} · {formatReportTime(c.addedAt)}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function AckBanner({ report, onAcknowledge, acknowledging }) {
  if (report.acknowledged) {
    return (
      <div className="sr-ack-banner sr-ack-banner--done">
        <span className="material-symbols-outlined">verified</span>
        <span>
          Acknowledged by <strong>{report.acknowledgedBy?.displayName || 'Staff'}</strong>
          {report.acknowledgedAt ? ` · ${formatReportTime(report.acknowledgedAt)}` : ''}
        </span>
      </div>
    );
  }
  return (
    <div className="sr-ack-banner sr-ack-banner--pending">
      <span className="material-symbols-outlined">pending</span>
      <span>Awaiting acknowledgement</span>
      <button
        type="button"
        className="sr-ack-btn ft-btn-primary"
        onClick={onAcknowledge}
        disabled={acknowledging}
      >
        {acknowledging ? 'Acknowledging…' : 'Acknowledge Report'}
      </button>
    </div>
  );
}

function PreviousReportTab({
  report,
  currentShift,
  onAcknowledge,
  acknowledging,
  onCorrect,
}) {
  const [showCorrectionForm, setShowCorrectionForm] = useState(false);
  const [correctionText, setCorrectionText] = useState('');
  const [savingCorrection, setSavingCorrection] = useState(false);

  if (report === undefined) {
    return <p className="ft-muted sr-empty">Loading previous shift report…</p>;
  }

  if (!report) {
    return (
      <div className="sr-no-report ft-card">
        <span className="material-symbols-outlined">history_edu</span>
        <p>No report submitted by {PREVIOUS_SHIFT[currentShift]} shift yet.</p>
        <span className="ft-muted">When they submit, it will appear here automatically.</span>
      </div>
    );
  }

  const isExpected = isExpectedPreviousReport(report, currentShift);

  const handleSaveCorrection = async () => {
    if (!correctionText.trim() || savingCorrection) return;
    setSavingCorrection(true);
    try {
      await onCorrect(report.id, correctionText);
      setCorrectionText('');
      setShowCorrectionForm(false);
    } finally {
      setSavingCorrection(false);
    }
  };

  return (
    <div className="sr-prev-report">
      {!isExpected && (
        <div className="sr-stale-warning">
          <span className="material-symbols-outlined">warning</span>
          <span>
            No report submitted by {PREVIOUS_SHIFT[currentShift]} shift today.
            Showing last available report from <strong>{report.date}</strong>.
          </span>
        </div>
      )}

      <article className="ft-card sr-report-card">
        <div className="sr-report-header">
          <div className="sr-report-header-left">
            <ShiftBadge shift={report.shift} />
            <div>
              <span className="ft-label-caps">{report.date}</span>
              <p className="sr-submitted-by">
                Submitted by <strong>{report.submittedBy?.displayName || 'Staff'}</strong>
                {report.submittedAt ? ` · ${formatReportTime(report.submittedAt)}` : ''}
              </p>
            </div>
          </div>
          <button
            type="button"
            className="ft-btn-ghost"
            style={{ fontSize: '12px', padding: '6px 12px' }}
            onClick={() => setShowCorrectionForm((v) => !v)}
          >
            <span className="material-symbols-outlined" style={{ fontSize: '15px', verticalAlign: 'middle', marginRight: '4px' }}>edit_note</span>
            Add Correction
          </button>
        </div>

        <AckBanner report={report} onAcknowledge={onAcknowledge} acknowledging={acknowledging} />

        {showCorrectionForm && (
          <div className="sr-form-section" style={{ marginTop: '8px' }}>
            <label className="sr-form-label">Correction or Additional Note</label>
            <textarea
              className="sr-form-textarea"
              value={correctionText}
              onChange={(e) => setCorrectionText(e.target.value)}
              placeholder="Describe the correction or addition — the original report is preserved."
              rows={3}
            />
            <div style={{ display: 'flex', gap: '8px', marginTop: '8px' }}>
              <button
                type="button"
                className="ft-btn-primary"
                style={{ fontSize: '13px', padding: '8px 16px' }}
                onClick={handleSaveCorrection}
                disabled={savingCorrection || !correctionText.trim()}
              >
                {savingCorrection ? 'Saving…' : 'Save Correction'}
              </button>
              <button
                type="button"
                className="ft-btn-ghost"
                style={{ fontSize: '13px', padding: '8px 16px' }}
                onClick={() => { setShowCorrectionForm(false); setCorrectionText(''); }}
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        <ReportSections report={report} />
      </article>
    </div>
  );
}

function NewReportTab({
  shift,
  form,
  onFormChange,
  issueInputs,
  onIssueChange,
  onAddIssue,
  onRemoveIssue,
  onSubmit,
  submitting,
  alreadySubmitted,
}) {
  if (alreadySubmitted) {
    return (
      <div className="sr-already-submitted ft-card">
        <span className="material-symbols-outlined">task_alt</span>
        <h3>Report already submitted today</h3>
        <p className="ft-muted">
          A <strong>{shift}</strong> shift report has already been submitted for today.
          Switch to the <strong>{PREVIOUS_SHIFT[shift]} Report</strong> tab to view the incoming handover,
          or <strong>History</strong> to review past reports.
        </p>
      </div>
    );
  }

  return (
    <form className="sr-form ft-card" onSubmit={onSubmit}>
      <div className="sr-form-header">
        <ShiftBadge shift={shift} />
        <span className="ft-label-caps" style={{ marginBottom: 0 }}>New {shift} Report</span>
      </div>

      {Object.entries(SECTION_LABELS).map(([key, label]) => (
        <div key={key} className="sr-form-section">
          <label className="sr-form-label" htmlFor={`sr-${key}`}>{label}</label>
          <textarea
            id={`sr-${key}`}
            className="sr-form-textarea"
            value={form[key]}
            onChange={(e) => onFormChange(key, e.target.value)}
            placeholder={`Enter ${label.toLowerCase()}…`}
            rows={3}
          />
        </div>
      ))}

      <div className="sr-form-section sr-form-issues">
        <label className="sr-form-label">Issues to Flag</label>
        <span className="sr-form-hint ft-muted">
          Flagged issues persist until explicitly resolved by any shift.
        </span>
        {issueInputs.map((text, i) => (
          <div key={i} className="sr-issue-row">
            <input
              type="text"
              className="sr-issue-input"
              value={text}
              onChange={(e) => onIssueChange(i, e.target.value)}
              placeholder={`Describe issue ${i + 1}…`}
            />
            {issueInputs.length > 1 && (
              <button
                type="button"
                className="ft-icon-btn"
                onClick={() => onRemoveIssue(i)}
                aria-label="Remove issue"
              >
                <span className="material-symbols-outlined">close</span>
              </button>
            )}
          </div>
        ))}
        <button type="button" className="ft-btn-ghost sr-add-issue-btn" onClick={onAddIssue}>
          <span className="material-symbols-outlined">add</span>
          Add Issue
        </button>
      </div>

      <button
        type="submit"
        className="ft-btn-primary sr-submit-btn"
        disabled={submitting}
      >
        {submitting ? 'Submitting…' : `Submit ${shift} Report`}
      </button>
    </form>
  );
}

function HistoryTab({ history, isAdmin, onDelete, onClearAll }) {
  const [expanded, setExpanded] = useState(null);
  const [openMenuId, setOpenMenuId] = useState(null);
  const [deletingId, setDeletingId] = useState(null);
  const [confirmClearAll, setConfirmClearAll] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [totalCount, setTotalCount] = useState(null);
  const [fetchingCount, setFetchingCount] = useState(false);

  // Close dropdown on any outside click
  useEffect(() => {
    if (!openMenuId) return;
    const close = () => setOpenMenuId(null);
    document.addEventListener('click', close);
    return () => document.removeEventListener('click', close);
  }, [openMenuId]);

  const handleDelete = async (report) => {
    setOpenMenuId(null);
    if (!window.confirm(
      `Delete the ${report.shift} shift report from ${report.date}?\nThis also removes associated issues and cannot be undone.`
    )) return;
    setDeletingId(report.id);
    try {
      await onDelete(report.id);
    } finally {
      setDeletingId(null);
    }
  };

  const handleShowClearConfirm = async () => {
    setConfirmClearAll(true);
    setTotalCount(null);
    setFetchingCount(true);
    try {
      setTotalCount(await getReportTotalCount());
    } catch {
      setTotalCount(null); // falls back to "all reports" wording
    } finally {
      setFetchingCount(false);
    }
  };

  const handleClearAll = async () => {
    setClearing(true);
    try {
      await onClearAll();
      setConfirmClearAll(false);
    } finally {
      setClearing(false);
    }
  };

  if (history.length === 0) {
    return <p className="ft-muted sr-empty">No shift reports have been submitted yet.</p>;
  }

  return (
    <div className="sr-history-list">
      {isAdmin && (
        <div className="sr-history-actions">
          {!confirmClearAll ? (
            <button
              type="button"
              className="ft-btn-ghost sr-clear-all-btn"
              onClick={handleShowClearConfirm}
            >
              <span className="material-symbols-outlined">delete_sweep</span>
              Clear All Reports
            </button>
          ) : (
            <div className="sr-clear-confirm">
              <span className="material-symbols-outlined">warning</span>
              <div className="sr-clear-confirm-body">
                <span className="sr-clear-confirm-text">
                  {fetchingCount
                    ? 'Counting reports…'
                    : totalCount !== null
                      ? <>Permanently delete all <strong>{totalCount}</strong> shift report{totalCount !== 1 ? 's' : ''} and all associated issues? <strong>This cannot be undone.</strong></>
                      : <>Permanently delete <strong>all shift reports</strong> — including any older reports not shown in this view — and all associated issues? <strong>This cannot be undone.</strong></>
                  }
                </span>
                <div className="sr-clear-confirm-actions">
                  <button
                    type="button"
                    className="ft-btn-ghost"
                    onClick={() => setConfirmClearAll(false)}
                    disabled={clearing}
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    className="sr-btn-danger"
                    onClick={handleClearAll}
                    disabled={clearing}
                  >
                    {clearing
                      ? 'Deleting…'
                      : totalCount !== null
                        ? `Delete All ${totalCount} Reports`
                        : 'Delete All Reports'
                    }
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {history.map((report) => (
        <article
          key={report.id}
          className={`ft-card sr-history-item ${expanded === report.id ? 'is-expanded' : ''}`}
        >
          <div className="sr-history-item-header-row">
            <button
              type="button"
              className="sr-history-item-header"
              onClick={() => setExpanded(expanded === report.id ? null : report.id)}
            >
              <div className="sr-history-item-left">
                <ShiftBadge shift={report.shift} />
                <div>
                  <span className="sr-history-date">{report.date}</span>
                  <span className="sr-history-by ft-muted">
                    {report.submittedBy?.displayName || 'Staff'} · {formatReportTime(report.submittedAt)}
                  </span>
                </div>
              </div>
              <div className="sr-history-item-right">
                {report.acknowledged && (
                  <span className="sr-ack-pill">
                    <span className="material-symbols-outlined">check_circle</span>
                    Acknowledged
                  </span>
                )}
                <span className="material-symbols-outlined sr-history-chevron">
                  {expanded === report.id ? 'expand_less' : 'expand_more'}
                </span>
              </div>
            </button>

            {isAdmin && (
              <div className="sr-report-menu" onClick={(e) => e.stopPropagation()}>
                <button
                  type="button"
                  className="ft-icon-btn sr-report-menu-btn"
                  onClick={() => setOpenMenuId(openMenuId === report.id ? null : report.id)}
                  disabled={deletingId === report.id}
                  aria-label="Report actions"
                >
                  <span className="material-symbols-outlined">
                    {deletingId === report.id ? 'hourglass_empty' : 'more_vert'}
                  </span>
                </button>
                {openMenuId === report.id && (
                  <div className="sr-report-menu-dropdown">
                    <button
                      type="button"
                      className="sr-report-menu-item sr-report-menu-item--danger"
                      onClick={() => handleDelete(report)}
                    >
                      <span className="material-symbols-outlined">delete</span>
                      Delete Report
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          {expanded === report.id && <ReportSections report={report} />}
        </article>
      ))}
    </div>
  );
}

export default function ShiftReportPanel({ shift, currentUser, userProfile, isAdmin, initials }) {
  const [activeTab, setActiveTab] = useState('previous');
  const [prevReport, setPrevReport] = useState(undefined); // undefined = still loading
  const [currentShiftReports, setCurrentShiftReports] = useState([]);
  const [unresolvedIssues, setUnresolvedIssues] = useState([]);
  const [history, setHistory] = useState([]);
  const [form, setForm] = useState({ ...EMPTY_FORM });
  const [issueInputs, setIssueInputs] = useState(['']);
  const [submitting, setSubmitting] = useState(false);
  const [acknowledging, setAcknowledging] = useState(false);

  const user = {
    uid: currentUser?.uid || '',
    displayName: userProfile?.displayName || currentUser?.displayName || 'Staff',
    initials: userProfile?.initials || initials || '',
  };

  useEffect(() => {
    setPrevReport(undefined);
    const unsubs = [
      subscribeToPreviousShiftReport(shift, setPrevReport),
      subscribeToCurrentShiftReports(shift, setCurrentShiftReports),
      subscribeToUnresolvedIssues(setUnresolvedIssues),
      subscribeToReportHistory(setHistory),
    ];
    return () => unsubs.forEach((u) => u());
  }, [shift]);

  const alreadySubmittedToday = useMemo(() => {
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Copenhagen' }).format(new Date());
    return currentShiftReports.some((r) => r.date === today);
  }, [currentShiftReports]);

  const handleFormChange = (key, value) => {
    setForm((f) => ({ ...f, [key]: value }));
  };

  const handleIssueChange = (index, value) => {
    setIssueInputs((arr) => arr.map((v, i) => (i === index ? value : v)));
  };

  const handleAddIssue = () => setIssueInputs((arr) => [...arr, '']);

  const handleRemoveIssue = (index) => setIssueInputs((arr) => arr.filter((_, i) => i !== index));

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submitting) return;
    const hasContent =
      Object.values(form).some((v) => v.trim()) || issueInputs.some((v) => v.trim());
    if (!hasContent) {
      alert('Please fill in at least one section before submitting.');
      return;
    }
    setSubmitting(true);
    try {
      await submitShiftReport(shift, form, issueInputs, user);
      setForm({ ...EMPTY_FORM });
      setIssueInputs(['']);
      setActiveTab('previous');
    } catch (err) {
      console.error('Error submitting shift report:', err);
      alert('Failed to submit report. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleAcknowledge = async () => {
    if (!prevReport || acknowledging) return;
    setAcknowledging(true);
    try {
      await acknowledgeReport(prevReport.id, user);
    } catch (err) {
      console.error('Error acknowledging report:', err);
      alert(`Failed to acknowledge report. (${err.code ?? err.message ?? 'unknown error'})`);
    } finally {
      setAcknowledging(false);
    }
  };

  const handleCorrect = async (reportId, text) => {
    await addReportCorrection(reportId, text, user);
  };

  const handleResolveIssue = async (issueId) => {
    try {
      await resolveIssue(issueId, user);
    } catch (err) {
      console.error('Error resolving issue:', err);
      alert('Failed to resolve issue. Please try again.');
    }
  };

  const handleDeleteReport = async (reportId) => {
    try {
      await deleteReport(reportId);
    } catch (err) {
      console.error('Error deleting report:', err);
      alert(`Failed to delete report. (${err.code ?? err.message ?? 'unknown error'})`);
    }
  };

  const handleClearAllReports = async () => {
    try {
      await deleteAllReports();
    } catch (err) {
      console.error('Error clearing reports:', err);
      alert(`Failed to clear reports. (${err.code ?? err.message ?? 'unknown error'})`);
    }
  };

  const tabs = [
    { id: 'previous', label: `${PREVIOUS_SHIFT[shift]} Report`, icon: 'history_edu' },
    { id: 'write', label: 'New Report', icon: 'edit_note' },
    { id: 'history', label: 'History', icon: 'schedule' },
  ];

  return (
    <div className="ft-page sr-page">
      <header className="ft-page-header">
        <div className="ft-page-header-text">
          <span className="ft-page-eyebrow">Reception</span>
          <h1 className="ft-display-title">Shift Report</h1>
          <p className="ft-page-subtitle">
            Submit and review digital handover reports between shifts.
          </p>
        </div>
        <ShiftBadge shift={shift} />
      </header>

      {unresolvedIssues.length > 0 && (
        <div className="sr-issues-banner">
          <div className="sr-issues-banner-head">
            <span className="material-symbols-outlined">flag</span>
            <strong>
              {unresolvedIssues.length} Unresolved{' '}
              {unresolvedIssues.length === 1 ? 'Issue' : 'Issues'}
            </strong>
          </div>
          <div className="sr-issues-list">
            {unresolvedIssues.map((issue) => (
              <div key={issue.id} className="sr-issue-item">
                <div className="sr-issue-item-info">
                  <span className="sr-issue-item-text">{issue.text}</span>
                  <span className="sr-issue-item-meta ft-muted">
                    <ShiftBadge shift={issue.shift} />
                    &nbsp;· {issue.date} · {issue.reportedBy?.displayName || 'Staff'}
                  </span>
                </div>
                <button
                  type="button"
                  className="ft-btn-ghost sr-resolve-btn"
                  onClick={() => handleResolveIssue(issue.id)}
                >
                  <span className="material-symbols-outlined">check</span>
                  Resolve
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="sr-tabs">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            className={`sr-tab-btn ${activeTab === tab.id ? 'is-active' : ''}`}
            onClick={() => setActiveTab(tab.id)}
          >
            <span className="material-symbols-outlined">{tab.icon}</span>
            <span>{tab.label}</span>
          </button>
        ))}
      </div>

      <div className="sr-tab-content">
        {activeTab === 'previous' && (
          <PreviousReportTab
            report={prevReport}
            currentShift={shift}
            onAcknowledge={handleAcknowledge}
            acknowledging={acknowledging}
            onCorrect={handleCorrect}
          />
        )}
        {activeTab === 'write' && (
          <NewReportTab
            shift={shift}
            form={form}
            onFormChange={handleFormChange}
            issueInputs={issueInputs}
            onIssueChange={handleIssueChange}
            onAddIssue={handleAddIssue}
            onRemoveIssue={handleRemoveIssue}
            onSubmit={handleSubmit}
            submitting={submitting}
            alreadySubmitted={alreadySubmittedToday}
          />
        )}
        {activeTab === 'history' && (
          <HistoryTab
            history={history}
            isAdmin={isAdmin}
            onDelete={handleDeleteReport}
            onClearAll={handleClearAllReports}
          />
        )}
      </div>
    </div>
  );
}
