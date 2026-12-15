import React, { useEffect, useState } from 'react';
import HskMessagesPanel from './HskMessagesPanel';
import HskMessengerMobile from './mobile/HskMessengerMobile';
import HskRequestsPanel from './HskRequestsPanel';
import HskRoomsPanel from './HskRoomsPanel';
import HskNotificationToasts from './HskNotificationToasts';
import TeamHandoverPanel from '../TeamHandoverPanel';
import {
  subscribeRooms,
  subscribeRequests,
  subscribeMessages,
  countPendingRequests,
  countUnreadMessages,
  isMessageActive,
  isRequestActive,
} from '../../firebase/hsk';
import { useHskNotifications } from '../../hooks/useHskNotifications';
import { useIsMobile } from '../../hooks/useIsMobile';

const ALL_TABS = [
  { id: 'messages', label: 'Messages', icon: 'chat_bubble' },
  { id: 'handovers', label: 'Handovers', icon: 'assignment' },
  { id: 'requests', label: 'Requests', icon: 'checklist' },
  { id: 'rooms', label: 'Rooms', icon: 'meeting_room' },
  { id: 'alerts', label: 'Alerts', icon: 'notifications' },
];

export default function HskPanelContent({
  user,
  role,
  canManageRooms = false,
  onBadgeChange,
  visibleTabs,
  isAdmin = false,
}) {
  const isMobile = useIsMobile();
  const tabs = visibleTabs
    ? ALL_TABS.filter((t) => visibleTabs.includes(t.id))
    : ALL_TABS;
  const [tab, setTab] = useState(tabs[0]?.id || 'messages');
  useEffect(() => {
    if (!tabs.some((t) => t.id === tab)) {
      setTab(tabs[0]?.id || 'messages');
    }
  }, [tabs, tab]);

  const [rooms, setRooms] = useState([]);
  const [requests, setRequests] = useState([]);
  const [messages, setMessages] = useState([]);
  const {
    toasts,
    unreadCount,
    notifyIfNew,
    markAllRead,
  } = useHskNotifications();

  const userId = user?.uid;

  useEffect(() => subscribeRooms(setRooms), []);
  useEffect(() => subscribeRequests(setRequests), []);
  useEffect(() => subscribeMessages(setMessages), []);

  useEffect(() => {
    requests.forEach((r) => {
      if (r.status === 'Pending' && !r.archivedAt) {
        notifyIfNew(`req-${r.id}`, {
          type: 'request',
          title: 'New request',
          body: `${r.requestType} · Room ${r.roomNumber || '—'}`,
        });
      }
    });
  }, [requests, notifyIfNew]);

  const msgUnread = countUnreadMessages(messages, userId, role);
  const reqPending = countPendingRequests(requests, role);
  const badgeTotal = msgUnread + reqPending + unreadCount;

  useEffect(() => {
    onBadgeChange?.(badgeTotal);
  }, [badgeTotal, onBadgeChange]);

  const alerts = [
    ...messages
      .filter((m) => isMessageActive(m) && m.senderId !== userId)
      .slice(-5)
      .reverse()
      .map((m) => ({ id: m.id, type: 'message', title: 'Message', body: m.text })),
    ...requests
      .filter((r) => isRequestActive(r))
      .slice(0, 5)
      .map((r) => ({
        id: r.id,
        type: 'request',
        title: r.requestType,
        body: `Room ${r.roomNumber} · ${r.status}`,
      })),
  ];

  const canManageMessages = canManageRooms;

  return (
    <>
      <HskNotificationToasts toasts={toasts} />

      <div className="hsk-panel-content">
        <div className="hsk-right-tabs">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              className={tab === t.id ? 'active' : ''}
              onClick={() => setTab(t.id)}
            >
              <span className="material-symbols-outlined">{t.icon}</span>
              {t.label}
              {t.id === 'messages' && msgUnread > 0 && (
                <span className="hsk-tab-badge">{msgUnread}</span>
              )}
              {t.id === 'requests' && reqPending > 0 && (
                <span className="hsk-tab-badge">{reqPending}</span>
              )}
            </button>
          ))}
        </div>

        <div className="hsk-right-body">
          {tab === 'messages' && (
            isMobile ? (
              <HskMessengerMobile user={user} role={role} canManage={canManageMessages} />
            ) : (
              <HskMessagesPanel user={user} role={role} canManage={canManageMessages} />
            )
          )}
          {tab === 'handovers' && (
            <TeamHandoverPanel
              user={user}
              role={role}
              isAdmin={isAdmin}
              compact
              embedded
            />
          )}
          {tab === 'requests' && (
            <HskRequestsPanel
              user={user}
              role={role}
              rooms={rooms}
              canCreate={canManageRooms}
              isAdmin={isAdmin}
            />
          )}
          {tab === 'rooms' && (
            <HskRoomsPanel user={user} role={role} canManage={canManageRooms} />
          )}
          {tab === 'alerts' && (
            <div className="hsk-alerts">
              <div className="hsk-panel-head">
                <h4>Notification Center</h4>
                <button type="button" className="hsk-mark-read-btn" onClick={markAllRead}>
                  <span className="material-symbols-outlined" aria-hidden="true">done_all</span>
                  Mark all read
                </button>
              </div>
              {alerts.length === 0 && <p className="hsk-empty">No notifications.</p>}
              {alerts.map((a) => (
                <div key={`${a.type}-${a.id}`} className="hsk-alert-item">
                  <strong>{a.title}</strong>
                  <p>{a.body}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </>
  );
}
