import { useCallback, useEffect, useMemo, useState } from 'react';
import { subscribeWelcomePopup, DEFAULT_WELCOME_POPUP } from '../firebase/welcomePopup';
import { useAuth } from './useAuth';

export const useWelcomePopup = () => {
  const [config, setConfig] = useState(DEFAULT_WELCOME_POPUP);
  const [dismissed, setDismissed] = useState(false);
  const { isHousekeeping, isReception, isAuthenticated } = useAuth();

  useEffect(() => {
    if (!isAuthenticated) return;
    return subscribeWelcomePopup(setConfig);
  }, [isAuthenticated]);

  // Key changes when the popup is re-published, clearing old dismissal entries.
  const dismissKey = `wp_${config.updatedAt?.seconds ?? 'default'}`;

  const shouldShow = useMemo(() => {
    if (!config.isEnabled) return false;
    if (dismissed) return false;

    const now = new Date();
    if (config.startAt?.toDate && config.startAt.toDate() > now) return false;
    if (config.endAt?.toDate && config.endAt.toDate() < now) return false;

    if (config.audience === 'hsk' && !isHousekeeping) return false;
    if (config.audience === 'reception' && !isReception) return false;

    if (config.displayMode === 'once_per_user' && localStorage.getItem(dismissKey)) return false;
    if (config.displayMode === 'once_per_session' && sessionStorage.getItem(dismissKey)) return false;

    return true;
  }, [config, dismissed, dismissKey, isHousekeeping, isReception]);

  const dismiss = useCallback(() => {
    if (config.displayMode === 'once_per_user') {
      localStorage.setItem(dismissKey, '1');
    } else if (config.displayMode === 'once_per_session') {
      sessionStorage.setItem(dismissKey, '1');
    }
    setDismissed(true);
  }, [config.displayMode, dismissKey]);

  // Reset dismissed state when config changes (e.g. admin re-publishes)
  useEffect(() => { setDismissed(false); }, [dismissKey]);

  return { config, shouldShow, dismiss };
};
