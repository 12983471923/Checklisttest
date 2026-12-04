import { useState, useEffect, useCallback } from 'react';
import {
  subscribeAnnouncements,
  subscribeUserAcks,
  acknowledgeAnnouncement,
} from '../firebase/announcements';

// Builds the audience filter values for a Firestore 'in' query.
// The query must only request documents the security rules will allow,
// so we explicitly filter by role here.
function audienceFor(role, isAdmin) {
  if (isAdmin) return ['all', 'reception', 'hsk'];
  if (role === 'housekeeping') return ['all', 'hsk'];
  return ['all', 'reception']; // staff / manager / admin portal
}

export function useAnnouncements(user, role, isAdmin) {
  const [activeAnnouncements, setActiveAnnouncements] = useState([]);
  const [userAcks, setUserAcks] = useState([]);
  // Dismissed this session (not persisted — bell lets users reopen)
  const [dismissed, setDismissed] = useState(new Set());
  // Re-opened from bell (overrides dismissed)
  const [reopened, setReopened] = useState(new Set());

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

  const ackedIds = new Set(userAcks.map(a => a.announcementId));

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
  const toShow = activeAnnouncements.filter(a => {
    if (dismissed.has(a.id) && !reopened.has(a.id)) return false;
    if (ackedIds.has(a.id)) {
      if (a.displayMode === 'once') return false;
      if (a.displayMode === 'until_acknowledged') return false;
    }
    return true;
  });

  // Announcements dismissed this session, still active, not yet acked → bell.
  const bellAnnouncements = activeAnnouncements.filter(
    a => dismissed.has(a.id) && !reopened.has(a.id) && !ackedIds.has(a.id)
  );

  return { toShow, bellAnnouncements, activeAnnouncements, dismiss, acknowledge, reopen };
}
