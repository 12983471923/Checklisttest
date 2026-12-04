import { doc, setDoc, deleteDoc, onSnapshot, Timestamp } from 'firebase/firestore';
import { db } from './config';

const COLLECTION = 'appTheme';
const DOC_ID = 'published';

export const DEFAULT_THEME = {
  primaryColor: '#000000',
  onPrimaryColor: '#ffffff',
  cardRadius: 24,
  cardShadow: 'sm',
  fontFamily: 'Inter, Segoe UI, sans-serif',
  fontSize: 15,
  taskCompleted: { opacity: 0.55, background: '', text: '' },
  taskCritical: { background: '#fce8e6', text: '#ba1a1a', border: '#ba1a1a' },
  taskInProgress: { background: '#e8f0fe', text: '#1a73e8', border: '#1a73e8' },
  presets: [],
};

export const FONT_OPTIONS = [
  { label: 'Inter (Default)', value: 'Inter, Segoe UI, sans-serif' },
  { label: 'System UI', value: 'system-ui, -apple-system, sans-serif' },
  { label: 'Georgia', value: "Georgia, 'Times New Roman', serif" },
  { label: 'Verdana', value: 'Verdana, Geneva, sans-serif' },
  { label: 'Trebuchet MS', value: "'Trebuchet MS', Helvetica, sans-serif" },
  { label: 'Courier New', value: "'Courier New', Courier, monospace" },
];

export const SHADOW_OPTIONS = [
  { label: 'None', value: 'none' },
  { label: 'Subtle (default)', value: 'sm' },
  { label: 'Medium', value: 'md' },
  { label: 'Prominent', value: 'lg' },
];

export const subscribeAppTheme = (callback) =>
  onSnapshot(
    doc(db, COLLECTION, DOC_ID),
    (snap) => callback(snap.exists() ? { ...DEFAULT_THEME, ...snap.data() } : null),
    (err) => { console.error('appTheme sub error', err); callback(null); }
  );

export const saveAppTheme = async (theme) => {
  await setDoc(doc(db, COLLECTION, DOC_ID), { ...theme, updatedAt: Timestamp.now() });
};

export const resetAppTheme = async () => {
  await deleteDoc(doc(db, COLLECTION, DOC_ID));
};
