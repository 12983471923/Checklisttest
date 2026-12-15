import { useState, useEffect, useCallback } from 'react';
import {
  subscribeAnnouncements,
  subscribeUserAcks,
  acknowledgeAnnouncement,
} from '../firebase/announcements';
import { audienceValuesFor as audienceFor, splitStaffAnnouncements } from '../utils/announcementCategories';

export function useAnnouncements(user, role, isAdmin) {
  const [activeAnnouncements, setActiveAnnouncements] = useState([]);
  const [userAcks, setUserAcks] = useState([]);
  // Dismissed this session (not persisted — bell lets users reopen)
  const [dismissed, setDismissed] = useState(new Set());
  // Re-opened from bell (overrides dismissed)
  const [reopened, setReopened] = useState(new Set());
  // Clock tick so conferences drop out of the list once they expire.
  const [now, setNow] = useState(() => new Date());

  const userId = user?.uid;
  const userDisplayName = user?.displayName || user?.email || 'Unknown';

  useEffect(() => {
    if (!user) return;
    const values = audienceFor(role, isAdmin);
    return subscribeAnnouncements(values, setActiveAnnouncements);
  }, [userId, role, isAdmin]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!userId) return;
    return subscribeUserAcks(userId, setUserAcks);
  }, [userId]);

  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 5 * 60 * 1000);
    return () => clearInterval(t);
  }, []);

  const ackedIds = new Set(userAcks.map(a => a.announcementId));

  // Conferences are operational information: never in the popup overlay and
  // never need acknowledgement. They are listed in the bell's Conferences tab.
  const { notices, conferences } = splitStaffAnnouncements(activeAnnouncements, now);

  const dismiss = useCallback((id) => {
    setDismissed(prev => new Set([...prev, id]));
    setReopened(prev => { const s = new Set(prev); s.delete(id); return s; });
  }, []);

  const acknowledge = useCallback(async (id) => {
    if (!userId) return;
    await acknowledgeAnnouncement(id, userId, userDisplayName, role);
    setDismissed(prev => new Set([...prev, id]));
    setReopened(prev => { const s = new Set(prev); s.delete(id); return s; });
  }, [userId, userDisplayName, role]); // eslint-disable-line react-hooks/exhaustive-deps

  const reopen = useCallback((id) => {
    setReopened(prev => new Set([...prev, id]));
    setDismissed(prev => { const s = new Set(prev); s.delete(id); return s; });
  }, []);

  // Announcements to display in the overlay — not dismissed (unless reopened),
  // not already acknowledged for modes that stop after one ack.
  const toShow = notices.filter(a => {
    if (dismissed.has(a.id) && !reopened.has(a.id)) return false;
    if (ackedIds.has(a.id)) {
      if (a.displayMode === 'once') return false;
      if (a.displayMode === 'until_acknowledged') return false;
    }
    return true;
  });

  // Announcements dismissed this session, still active, not yet acked → bell.
  const bellAnnouncements = notices.filter(
    a => dismissed.has(a.id) && !reopened.has(a.id) && !ackedIds.has(a.id)
  );

  return { toShow, bellAnnouncements, conferences, activeAnnouncements, dismiss, acknowledge, reopen };
}
