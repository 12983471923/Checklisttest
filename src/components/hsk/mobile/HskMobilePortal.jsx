import React, { useEffect, useMemo, useState } from 'react';
import HotelInfoPanel from '../HotelInfoPanel';
import HskMessengerMobile from './HskMessengerMobile';
import HskPanelContent from '../HskPanelContent';
import HskMobileBottomNav, { HSK_MOBILE_NAV_ITEMS } from './HskMobileBottomNav';
import TeamHandoverPanel from '../../TeamHandoverPanel';
import ThemeToggle from '../../ThemeToggle';
import HskMobileInfoPanel from './HskMobileInfoPanel';
import { useDashboardConfig } from '../../../hooks/useDashboardConfig';
import { countUnreadMessages, countPendingRequests, subscribeMessages, subscribeRequests } from '../../../firebase/hsk';

const DEFAULT_SIDE_TABS = ['requests', 'rooms', 'alerts'];

export default function HskMobilePortal({ user, role, canManageRooms = false, isAdmin = false, onLogout, displayName, isAdminView, onSwitchToReception }) {
  const [messages, setMessages] = useState([]);
  const [requests, setRequests] = useState([]);
  const { hotelInfo, isHskWidgetVisible } = useDashboardConfig();

  const userId = user?.uid;

  useEffect(() => subscribeMessages(setMessages), []);
  useEffect(() => subscribeRequests(setRequests), []);

  const badges = useMemo(
    () => ({
      chat: countUnreadMessages(messages, userId, role),
      tasks: countPendingRequests(requests, role),
    }),
    [messages, requests, userId, role]
  );

  const showChat = isHskWidgetVisible('chat');
  const showHandovers = isHskWidgetVisible('team-handovers');
  const showTools = isHskWidgetVisible('tools');
  const showHotelInfo = isHskWidgetVisible('hotel-info');

  const navItems = useMemo(
    () =>
      HSK_MOBILE_NAV_ITEMS.filter((item) => {
        if (item.id === 'chat') return showChat;
        if (item.id === 'tasks') return showTools;
        if (item.id === 'handovers') return showHandovers;
        if (item.id === 'info') return showHotelInfo;
        return false;
      }),
    [showChat, showTools, showHandovers, showHotelInfo]
  );

  const [tab, setTab] = useState(() => navItems[0]?.id || 'chat');

  useEffect(() => {
    if (!navItems.some((item) => item.id === tab)) {
      setTab(navItems[0]?.id || 'chat');
    }
  }, [navItems, tab]);

  return (
    <>
      <div className="hsk-mobile-portal">
        <header className="hsk-mobile-header">
          <div className="hsk-mobile-header-brand">
            <div className="hsk-mobile-header-icon">
              <span className="material-symbols-outlined">cleaning_services</span>
            </div>
            <div className="hsk-mobile-header-text">
              <p className="hsk-mobile-header-title">Housekeeping</p>
              {displayName && (
                <span className="hsk-mobile-header-subtitle">{displayName}</span>
              )}
            </div>
          </div>
          <div className="hsk-mobile-header-actions">
            <ThemeToggle />
            {onLogout && (
              <button
                type="button"
                className="hsk-mobile-logout-btn"
                onClick={onLogout}
                aria-label="Log out"
              >
                <span className="material-symbols-outlined">logout</span>
              </button>
            )}
          </div>
        </header>
        <main className="hsk-mobile-content">
          {tab === 'chat' && showChat && (
            <HskMessengerMobile user={user} role={role} />
          )}
          {tab === 'tasks' && showTools && (
            <div className="hsk-mobile-panel">
              <header className="hsk-mobile-panel-header">
                <h2>
                  <span className="material-symbols-outlined hsk-mobile-panel-h2-icon" aria-hidden="true">checklist</span>
                  Tasks &amp; Rooms
                </h2>
                <p>Requests, rooms and alerts</p>
              </header>
              <HskPanelContent
                user={user}
                role={role}
                canManageRooms={canManageRooms}
                isAdmin={isAdmin}
                visibleTabs={DEFAULT_SIDE_TABS}
              />
            </div>
          )}
          {tab === 'handovers' && showHandovers && (
            <div className="hsk-mobile-panel">
              <header className="hsk-mobile-panel-header">
                <h2>
                  <span className="material-symbols-outlined hsk-mobile-panel-h2-icon" aria-hidden="true">assignment</span>
                  Team Handovers
                </h2>
                <p>Notes between shifts</p>
              </header>
              <TeamHandoverPanel user={user} role={role} isAdmin={isAdmin} compact embedded />
            </div>
          )}
          {tab === 'info' && showHotelInfo && (
            <div className="hsk-mobile-panel">
              <HskMobileInfoPanel hotelInfo={hotelInfo} />
            </div>
          )}
        </main>

        <HskMobileBottomNav active={tab} onChange={setTab} badges={badges} items={navItems} />
      </div>
    </>
  );
}
