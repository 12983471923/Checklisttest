import React from 'react';
import { signOutUser } from '../../firebase/auth';
import { useAuth } from '../../hooks/useAuth';
import HskPortalLayout from './HskPortalLayout';
import './hsk.css';
import './mobile/hsk-mobile.css';

export default function HskDashboard({ currentUser, userProfile, isAdminView = false, onSwitchToReception }) {
  const { isAdmin } = useAuth();
  const displayName =
    userProfile?.displayName || currentUser?.displayName || currentUser?.email || 'Housekeeping';

  const handleLogout = async () => {
    await signOutUser();
  };

  return (
    <div className="hsk-app hsk-app--portal">
      <HskPortalLayout
        user={currentUser}
        role="housekeeping"
        canManageRooms={false}
        isAdmin={isAdmin}
        onLogout={handleLogout}
        onSwitchToReception={isAdminView ? onSwitchToReception : undefined}
        isAdminView={isAdminView}
        displayName={displayName}
      />
    </div>
  );
}
