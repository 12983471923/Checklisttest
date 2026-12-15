import {
  collection, doc, addDoc, updateDoc, deleteDoc, getDoc, getDocs,
  onSnapshot, query, where, orderBy, setDoc, serverTimestamp, Timestamp,
} from 'firebase/firestore';
import { db } from './config';

export const ANNOUNCEMENT_TYPES = {
  info:      { label: 'Information', icon: 'info',      color: '#1a73e8' },
  important: { label: 'Important',   icon: 'warning',   color: '#f59e0b' },
  urgent:    { label: 'Urgent',      icon: 'emergency', color: '#ba1a1a' },
  news:      { label: 'News',        icon: 'newspaper', color: '#10b981' },
  conference: { label: 'Conferences', icon: 'event',     color: '#5b63b7' },
};

export const AUDIENCE_OPTIONS = [
  { value: 'all',       label: 'All Staff' },
  { value: 'reception', label: 'Reception Only' },
  { value: 'hsk',       label: 'Housekeeping Only' },
];

export const DISPLAY_MODES = [
  { value: 'once',                label: 'Show once per staff member' },
  { value: 'always',              label: 'Show every time app opens' },
  { value: 'until_acknowledged',  label: 'Keep visible until acknowledged' },
];

const COL = 'announcements';
const ACK_COL = 'announcementAcks';

// Staff subscription — audience-filtered so Firestore rules can enforce access.
// audienceValues must be a subset the user is allowed to read
// (e.g. ['all','reception'] for a reception user).
export const subscribeAnnouncements = (audienceValues, callback) => {
  if (!audienceValues || audienceValues.length === 0) {
    callback([]);
    return () => {};
  }
  const q = query(
    collection(db, COL),
    where('audience', 'in', audienceValues),
    where('isActive', '==', true)
  );
  return onSnapshot(q, (snap) => {
    const now = new Date();
    const docs = snap.docs
      .map(d => ({ id: d.id, ...d.data() }))
      .filter(a => {
        if (a.startAt?.toDate && a.startAt.toDate() > now) return false;
        if (a.expiresAt?.toDate && a.expiresAt.toDate() < now) return false;
        return true;
      })
      .sort((a, b) => (b.priority || 0) - (a.priority || 0));
    callback(docs);
  }, (err) => { console.error('announcements sub error', err); callback([]); });
};

// Admin subscription — all announcements regardless of audience or active state.
export const subscribeAllAnnouncements = (callback) => {
  const q = query(collection(db, COL), orderBy('createdAt', 'desc'));
  return onSnapshot(q, (snap) => {
    callback(snap.docs.map(d => ({ id: d.id, ...d.data() })));
  }, (err) => { console.error('admin announcements sub error', err); callback([]); });
};

export const createAnnouncement = (data) =>
  addDoc(collection(db, COL), { ...data, createdAt: Timestamp.now(), updatedAt: Timestamp.now() });

export const updateAnnouncement = (id, data) =>
  updateDoc(doc(db, COL, id), { ...data, updatedAt: Timestamp.now() });

export const deleteAnnouncement = (id) =>
  deleteDoc(doc(db, COL, id));

// ---- Dagens Tal conference announcements (admin only, enforced by the rules) ----
// Deterministic document IDs prevent duplicates — see utils/dagensTal/publishConferences.js.

export const getAnnouncement = async (id) => {
  const snap = await getDoc(doc(db, COL, id));
  return snap.exists() ? snap.data() : null;
};

export const writeConferenceAnnouncement = (id, data, { isNew }) => {
  const now = Timestamp.now();
  const payload = {
    ...data,
    expiresAt: data.expiresAt instanceof Date ? Timestamp.fromDate(data.expiresAt) : data.expiresAt,
    updatedAt: now,
    ...(isNew ? { createdAt: now } : {}),
  };
  return setDoc(doc(db, COL, id), payload, { merge: true });
};

// Equality filters only, so no composite index is needed.
export const getDagensTalConferences = async (eventDate) => {
  const q = query(
    collection(db, COL),
    where('source', '==', 'dagens-tal'),
    where('eventDate', '==', eventDate)
  );
  const snap = await getDocs(q);
  return snap.docs.map(d => ({ id: d.id, ...d.data() }));
};

// Acknowledgement — flat collection with deterministic compound doc ID.
// userId is the Firebase Auth UID, so the rule can verify isSelf().
export const acknowledgeAnnouncement = async (announcementId, userId, userName, role) => {
  const ackId = `${userId}_${announcementId}`;
  await setDoc(doc(db, ACK_COL, ackId), {
    userId,
    announcementId,
    userName: userName || 'Unknown',
    role: role || 'staff',
    acknowledgedAt: serverTimestamp(),
  });
};

// User's own acks — to know which announcements have been acknowledged already.
export const subscribeUserAcks = (userId, callback) => {
  if (!userId) { callback([]); return () => {}; }
  const q = query(collection(db, ACK_COL), where('userId', '==', userId));
  return onSnapshot(q, (snap) => {
    callback(snap.docs.map(d => d.data()));
  }, (err) => { console.error('userAcks sub error', err); callback([]); });
};

// Admin — acks for a specific announcement (for the admin receipt view).
export const subscribeAnnouncementAcks = (announcementId, callback) => {
  const q = query(collection(db, ACK_COL), where('announcementId', '==', announcementId));
  return onSnapshot(q, (snap) => {
    callback(snap.docs.map(d => d.data()));
  }, (err) => { console.error('announcementAcks sub error', err); callback([]); });
};
