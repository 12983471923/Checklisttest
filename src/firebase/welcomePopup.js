import { doc, setDoc, onSnapshot, Timestamp } from 'firebase/firestore';
import { db } from './config';

// Stored as appTheme/welcomePopup — covered by the existing appTheme/{document} rule.
// Admin write, all active staff read. No rule changes needed.
const COL = 'appTheme';
const DOC_ID = 'welcomePopup';

export const DEFAULT_WELCOME_POPUP = {
  isEnabled: true,
  audience: 'all',         // 'all' | 'reception' | 'hsk'
  displayMode: 'always',   // 'always' | 'once_per_session' | 'once_per_user'
  startAt: null,
  endAt: null,
  allowDismissal: true,

  // Content
  title: '🎉 Welcome to the Digital Checklist System!',
  message: 'Welcome to the new digital way of doing checklists.',
  paragraphs: [
    'This is the test week - I am evaluating how well this system works for our daily operations.',
    'If you find any bugs, errors, or have suggestions for improvement, please contact Ayush.',
  ],
  footerMessage: 'Your feedback will help make this system even better! 🚀',
  buttonLabel: "Let's Get Started!",
  showButton: true,

  // Appearance
  backgroundColor: '#ffffff',
  headingColor: '#2c3e50',
  textColor: '#4a5568',
  footerColor: '#7f8c8d',
  buttonBg: '#2d3748',
  buttonColor: '#ffffff',
  fontFamily: '',
  fontSize: 16,
  maxWidth: 500,
  borderRadius: 12,
  shadow: 'lg',

  updatedAt: null,
};

export const subscribeWelcomePopup = (callback) =>
  onSnapshot(
    doc(db, COL, DOC_ID),
    (snap) => callback(snap.exists() ? { ...DEFAULT_WELCOME_POPUP, ...snap.data() } : DEFAULT_WELCOME_POPUP),
    (err) => { console.error('welcomePopup sub error', err); callback(DEFAULT_WELCOME_POPUP); }
  );

export const publishWelcomePopup = (data) =>
  setDoc(doc(db, COL, DOC_ID), { ...data, updatedAt: Timestamp.now() });
