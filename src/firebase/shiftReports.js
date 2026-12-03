import {
  collection,
  doc,
  addDoc,
  updateDoc,
  arrayUnion,
  onSnapshot,
  query,
  where,
  orderBy,
  limit,
  Timestamp,
} from 'firebase/firestore';
import { db } from './config';

const REPORTS_COLLECTION = 'shift-reports';
const ISSUES_COLLECTION = 'shift-issues';

export const PREVIOUS_SHIFT = {
  Morning: 'Night',
  Evening: 'Morning',
  Night: 'Evening',
};

const copenhagenDate = (offsetDays = 0) => {
  const d = new Date();
  if (offsetDays) d.setDate(d.getDate() + offsetDays);
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Copenhagen' }).format(d);
};

// Returns true if the given report is the "expected" previous-shift report
// (i.e. from today, or from yesterday for Morning whose previous shift is Night).
export const isExpectedPreviousReport = (report, currentShift) => {
  if (!report) return false;
  const today = copenhagenDate(0);
  const yesterday = copenhagenDate(-1);
  if (currentShift === 'Morning') {
    return report.date === today || report.date === yesterday;
  }
  return report.date === today;
};

// Submits a new shift report and creates independent issue documents.
export const submitShiftReport = async (shift, sections, issueTexts, user) => {
  const date = copenhagenDate(0);

  const reportRef = await addDoc(collection(db, REPORTS_COLLECTION), {
    shift,
    date,
    submittedAt: Timestamp.now(),
    submittedBy: {
      uid: user.uid || '',
      displayName: user.displayName || 'Staff',
      initials: user.initials || '',
    },
    summary: sections.summary || '',
    guestMatters: sections.guestMatters || '',
    outstandingTasks: sections.outstandingTasks || '',
    incidents: sections.incidents || '',
    reminders: sections.reminders || '',
    notes: sections.notes || '',
    acknowledged: false,
    acknowledgedAt: null,
    acknowledgedBy: null,
    corrections: [],
  });

  for (const text of issueTexts) {
    if (text.trim()) {
      await addDoc(collection(db, ISSUES_COLLECTION), {
        reportId: reportRef.id,
        shift,
        date,
        text: text.trim(),
        reportedAt: Timestamp.now(),
        reportedBy: {
          uid: user.uid || '',
          displayName: user.displayName || 'Staff',
        },
        resolved: false,
        resolvedAt: null,
        resolvedBy: null,
      });
    }
  }

  return reportRef.id;
};

// Marks a report as acknowledged; only touches acknowledgement fields.
export const acknowledgeReport = async (reportId, user) => {
  await updateDoc(doc(db, REPORTS_COLLECTION, reportId), {
    acknowledged: true,
    acknowledgedAt: Timestamp.now(),
    acknowledgedBy: {
      uid: user.uid || '',
      displayName: user.displayName || 'Staff',
      initials: user.initials || '',
    },
  });
};

// Appends a correction note to a submitted report without altering original content.
export const addReportCorrection = async (reportId, text, user) => {
  await updateDoc(doc(db, REPORTS_COLLECTION, reportId), {
    corrections: arrayUnion({
      text: text.trim(),
      addedAt: Timestamp.now(),
      addedBy: {
        uid: user.uid || '',
        displayName: user.displayName || 'Staff',
      },
    }),
  });
};

// Marks an independent issue as resolved; records who resolved it and when.
export const resolveIssue = async (issueId, user) => {
  await updateDoc(doc(db, ISSUES_COLLECTION, issueId), {
    resolved: true,
    resolvedAt: Timestamp.now(),
    resolvedBy: {
      uid: user.uid || '',
      displayName: user.displayName || 'Staff',
    },
  });
};

// Subscribes to the most recent report from the previous shift.
// Composite index required: shift-reports (shift ASC, submittedAt DESC)
export const subscribeToPreviousShiftReport = (currentShift, callback) => {
  const prevShift = PREVIOUS_SHIFT[currentShift];
  const q = query(
    collection(db, REPORTS_COLLECTION),
    where('shift', '==', prevShift),
    orderBy('submittedAt', 'desc'),
    limit(1)
  );
  return onSnapshot(
    q,
    (snap) => callback(snap.empty ? null : { id: snap.docs[0].id, ...snap.docs[0].data() }),
    (err) => console.error('shift-reports prev sub error', err)
  );
};

// Subscribes to recent reports for the current shift (used to detect same-day submission).
// Reuses the same index: shift-reports (shift ASC, submittedAt DESC)
export const subscribeToCurrentShiftReports = (currentShift, callback) => {
  const q = query(
    collection(db, REPORTS_COLLECTION),
    where('shift', '==', currentShift),
    orderBy('submittedAt', 'desc'),
    limit(5)
  );
  return onSnapshot(
    q,
    (snap) => callback(snap.docs.map((d) => ({ id: d.id, ...d.data() }))),
    (err) => console.error('shift-reports current sub error', err)
  );
};

// Subscribes to all unresolved issues across all shifts, most recent first.
// Composite index required: shift-issues (resolved ASC, reportedAt DESC)
export const subscribeToUnresolvedIssues = (callback) => {
  const q = query(
    collection(db, ISSUES_COLLECTION),
    where('resolved', '==', false),
    orderBy('reportedAt', 'desc'),
    limit(50)
  );
  return onSnapshot(
    q,
    (snap) => callback(snap.docs.map((d) => ({ id: d.id, ...d.data() }))),
    (err) => console.error('shift-issues sub error', err)
  );
};

// Subscribes to the last 30 shift reports for history display.
// Simple index: shift-reports (submittedAt DESC)
export const subscribeToReportHistory = (callback) => {
  const q = query(
    collection(db, REPORTS_COLLECTION),
    orderBy('submittedAt', 'desc'),
    limit(30)
  );
  return onSnapshot(
    q,
    (snap) => callback(snap.docs.map((d) => ({ id: d.id, ...d.data() }))),
    (err) => console.error('shift-report history sub error', err)
  );
};

export const formatReportTime = (ts) => {
  if (!ts) return '';
  const d = ts.toDate ? ts.toDate() : new Date(ts);
  return d.toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
};
