import React, { useEffect, useMemo, useState } from 'react';
import HotelInfoPanel from './HotelInfoPanel';
import HskMessagesPanel from './HskMessagesPanel';
import HskRequestsPanel from './HskRequestsPanel';
import HskRoomsPanel from './HskRoomsPanel';
import HskPanelContent from './HskPanelContent';
import HskMobilePortal from './mobile/HskMobilePortal';
import TeamHandoverPanel from '../TeamHandoverPanel';
import ThemeToggle from '../ThemeToggle';
import { useDashboardConfig } from '../../hooks/useDashboardConfig';
import { useAnnouncements } from '../../hooks/useAnnouncements';
import AnnouncementOverlay from '../announcement/AnnouncementOverlay';
import AnnouncementBell from '../announcement/AnnouncementBell';
import { useIsMobile } from '../../hooks/useIsMobile';
import {
  subscribeRooms,
  subscribeMessages,
  subscribeRequests,
  countUnreadMessages,
  countPendingRequests,
} from '../../firebase/hsk';
import '../team-handover.css';

export default function HskPortalLayout({
  user,
  role,
  canManageRooms = false,
  isAdmin = false,
  onLogout,
  onSwitchToReception,
  isAdminView = false,
  displayName,
}) {
  const isMobile = useIsMobile();
  const { hotelInfo, isHskWidgetVisible } = useDashboardConfig();

  const { toShow: annToShow, bellAnnouncements, conferences: annConferences, dismiss: annDismiss, acknowledge: annAck, reopen: annReopen } =
    useAnnouncements(user, role, isAdmin);

  const showHotelInfo = isHskWidgetVisible('hotel-info');
  const showHandovers = isHskWidgetVisible('team-handovers');
  const showChat = isHskWidgetVisible('chat');
  const showTools = isHskWidgetVisible('tools');

  // Portal-level subscriptions for badge counts
  const [messages, setMessages] = useState([]);
  const [requests, setRequests] = useState([]);
  const [rooms, setRooms] = useState([]);
  const userId = user?.uid;

  useEffect(() => subscribeMessages(setMessages), []);
  useEffect(() => subscribeRequests(setRequests), []);
  useEffect(() => subscribeRooms(setRooms), []);

  const badges = useMemo(() => ({
    chat: countUnreadMessages(messages, userId, role),
    requests: countPendingRequests(requests, role),
  }), [messages, requests, userId, role]);

  // Build nav items based on visibility settings
  const navItems = useMemo(() => {
    const items = [];
    if (showChat) items.push({ id: 'chat', label: 'Chat', icon: 'chat_bubble' });
    if (showTools) {
      items.push({ id: 'requests', label: 'Requests', icon: 'checklist' });
      items.push({ id: 'rooms', label: 'Rooms', icon: 'meeting_room' });
      items.push({ id: 'alerts', label: 'Alerts', icon: 'notifications' });
    }
    if (showHandovers) items.push({ id: 'handovers', label: 'Handovers', icon: 'assignment' });
    if (showHotelInfo) items.push({ id: 'info', label: 'Hotel Info', icon: 'hotel' });
    return items;
  }, [showChat, showTools, showHandovers, showHotelInfo]);

  const [activeSection, setActiveSection] = useState(() => navItems[0]?.id || 'chat');

  // Keep activeSection valid if visibility settings change
  useEffect(() => {
    if (navItems.length && !navItems.some(i => i.id === activeSection)) {
      setActiveSection(navItems[0].id);
    }
  }, [navItems, activeSection]);

  if (isMobile) {
    return (
      <>
        <HskMobilePortal
          user={user}
          role={role}
          canManageRooms={canManageRooms}
          isAdmin={isAdmin}
          onLogout={onLogout}
          displayName={displayName}
          isAdminView={isAdminView}
          onSwitchToReception={onSwitchToReception}
        />
        <AnnouncementOverlay
          announcements={annToShow}
          onDismiss={annDismiss}
          onAcknowledge={annAck}
        />
      </>
    );
  }

  return (
    <div className="hsk-nav-portal-shell">
      <aside className="hsk-nav-sidebar">
        <div className="hsk-nav-brand">
          <div className="hsk-nav-brand-row">
            <div className="hsk-nav-logo">
              <span className="material-symbols-outlined">cleaning_services</span>
            </div>
            <h1 className="hsk-nav-title">HSK</h1>
          </div>
          <p className="hsk-nav-subtitle">Housekeeping Portal</p>
          {displayName && <p className="hsk-nav-user">{displayName}</p>}
        </div>

        <nav className="hsk-nav-list" aria-label="HSK navigation">
          {navItems.map(item => (
            <button
              key={item.id}
              type="button"
              className={`hsk-nav-link${activeSection === item.id ? ' is-active' : ''}`}
              onClick={() => setActiveSection(item.id)}
            >
              <span className="material-symbols-outlined">{item.icon}</span>
              <span className="hsk-nav-link-label">{item.label}</span>
              {badges[item.id] > 0 && (
                <span className="hsk-nav-link-badge">
                  {badges[item.id] > 99 ? '99+' : badges[item.id]}
                </span>
              )}
            </button>
          ))}
        </nav>

        <div className="hsk-nav-footer">
          <div className="hsk-nav-footer-theme">
            <ThemeToggle />
            <AnnouncementBell announcements={bellAnnouncements} conferences={annConferences} onReopen={annReopen} />
          </div>
          {isAdminView && onSwitchToReception && (
            <button type="button" className="hsk-nav-switch-btn" onClick={onSwitchToReception}>
              <span className="material-symbols-outlined">arrow_back</span>
              <span>Reception</span>
            </button>
          )}
          {onLogout && (
            <button type="button" className="hsk-nav-logout-btn" onClick={onLogout}>
              <span className="material-symbols-outlined">logout</span>
              <span>Log Out</span>
            </button>
          )}
        </div>
      </aside>

      <main className="hsk-nav-portal-main">
        {activeSection === 'chat' && showChat && (
          <div className="hsk-nav-panel">
            <header className="hsk-nav-panel-header">
              <div className="hsk-nav-panel-header-title">
                <span className="material-symbols-outlined">chat_bubble</span>
                <div>
                  <h2>Messages</h2>
                  <p>Real-time messaging with Reception and team</p>
                </div>
              </div>
            </header>
            <div className="hsk-nav-panel-body--fill hsk-messages--primary">
              <HskMessagesPanel user={user} role={role} primary canManage={isAdmin} />
            </div>
          </div>
        )}

        {activeSection === 'requests' && showTools && (
          <div className="hsk-nav-panel">
            <HskRequestsPanel
              user={user}
              role={role}
              rooms={rooms}
              canCreate={canManageRooms}
              isAdmin={isAdmin}
            />
          </div>
        )}

        {activeSection === 'rooms' && showTools && (
          <div className="hsk-nav-panel">
            <HskRoomsPanel user={user} role={role} canManage={canManageRooms} />
          </div>
        )}

        {activeSection === 'alerts' && showTools && (
          <div className="hsk-nav-panel">
            <HskPanelContent
              user={user}
              role={role}
              canManageRooms={canManageRooms}
              isAdmin={isAdmin}
              visibleTabs={['alerts']}
            />
          </div>
        )}

        {activeSection === 'handovers' && showHandovers && (
          <div className="hsk-nav-panel">
            <header className="hsk-nav-panel-header">
              <div className="hsk-nav-panel-header-title">
                <span className="material-symbols-outlined">assignment</span>
                <div>
                  <h2>Team Handovers</h2>
                  <p>Shift notes shared between HSK and Reception</p>
                </div>
              </div>
            </header>
            <div className="hsk-nav-panel-body">
              <TeamHandoverPanel user={user} role={role} isAdmin={isAdmin} embedded />
            </div>
          </div>
        )}

        {activeSection === 'info' && showHotelInfo && (
          <div className="hsk-nav-panel">
            <header className="hsk-nav-panel-header">
              <div className="hsk-nav-panel-header-title">
                <span className="material-symbols-outlined">hotel</span>
                <div>
                  <h2>Hotel Information</h2>
                  <p>Property details, facilities and contacts</p>
                </div>
              </div>
            </header>
            <div className="hsk-nav-panel-body">
              <HotelInfoPanel hotelInfo={hotelInfo} />
            </div>
          </div>
        )}
      </main>

      <AnnouncementOverlay
        announcements={annToShow}
        onDismiss={annDismiss}
        onAcknowledge={annAck}
      />
    </div>
  );
}
