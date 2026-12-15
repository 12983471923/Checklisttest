import React, { useState, useMemo, useCallback, useEffect } from "react";
import { checklists } from "./Checklists";
import { useRealtimeChecklist } from "./hooks/useRealtimeChecklist";
import { useAuth } from "./hooks/useAuth";
import { useDashboardConfig } from "./hooks/useDashboardConfig";
import { useIsMobile } from "./hooks/useIsMobile";
import ReceptionPanels from "./components/reception/ReceptionPanels";
import MobileBottomNav from "./components/reception/MobileBottomNav";
import { validateUserInput } from "./utils/security";
import { 
  saveHandoverNotes as saveHandoverNotesToDB,
  getHandoverNotes,
  deleteHandoverNotes as deleteHandoverNotesFromDB,
  subscribeToHandoverNotes,
  saveWakeUpCalls,
  subscribeToWakeUpCalls,
  saveBreakfastTimes as saveBreakfastTimesToDB,
  getBreakfastTimes,
  subscribeToBreakfastSchedule,
  getActiveTimesFromSchedule,
  updateActiveBreakfastTimes,
  DEFAULT_WEEKDAY_TIMES,
  subscribeToPricingInfo,
  DEFAULT_PRICING,
} from "./firebase/database";
import { signOutUser, updateUserInitials } from "./firebase/auth";
import { isAdminEmail } from "./config/admin";
import { useAppTheme } from "./hooks/useAppTheme";
import { useAnnouncements } from "./hooks/useAnnouncements";
import AnnouncementOverlay from "./components/announcement/AnnouncementOverlay";
import AnnouncementBell from "./components/announcement/AnnouncementBell";
import ChristmasDecorations from "./components/christmas/ChristmasDecorations";
import "./components/announcement/announcement.css";
import AuthLoginForm from "./components/AuthLoginForm";
import HskLoginForm from "./components/hsk/HskLoginForm";
import HskDashboard from "./components/hsk/HskDashboard";
import FloatingHskWidget from "./components/hsk/FloatingHskWidget";
import AdminPanel from "./components/AdminPanel";
import WeatherWidget from "./components/WeatherWidget";
import FloatingMapButton from "./components/FloatingMapButton";
import ThemeToggle from "./components/ThemeToggle";
import WelcomePopupDisplay from "./components/WelcomePopupDisplay";
import { useWelcomePopup } from "./hooks/useWelcomePopup";
import 'leaflet/dist/leaflet.css';
import "./App.css";
import "./frotask-shell.css";
import "./responsive.css";
import "./components/auth.css";
import "./components/hsk/hsk.css";
import "./components/team-handover.css";

function ProfileMissingScreen({ currentUser, loginPortal, onUseHskLogin, onLogout }) {
  return (
    <div className="app-loading-screen">
      <div className="profile-missing-card">
        <h2>Profile not found</h2>
        <p>
          You are signed in as <strong>{currentUser.email}</strong>, but Firestore has no
          matching profile at <code>users/{currentUser.uid}</code>.
        </p>
        <ul>
          <li>In Firestore, create document <strong>users/{currentUser.uid}</strong> (use the UID from Authentication, not the email).</li>
          <li>Add fields: <strong>role</strong>, <strong>isActive</strong> (true), <strong>email</strong>, <strong>displayName</strong>.</li>
          <li>Housekeeping staff: set <strong>role</strong> to <code>housekeeping</code> and use the <strong>Housekeeping (HSK)</strong> login.</li>
          <li>Admin: set <strong>role</strong> to <code>admin</code> and use the main Sign In (Reception) or HSK login for the HSK Dashboard.</li>
        </ul>
        {loginPortal !== "housekeeping" && (
          <button type="button" className="hsk-portal-switch" onClick={onUseHskLogin}>
            Switch to Housekeeping (HSK) login
          </button>
        )}
        <button type="button" className="hsk-login-back" onClick={onLogout}>
          Back to login
        </button>
      </div>
    </div>
  );
}

function App() {
  const { currentUser, userProfile, loading, error } = useAuth();
  const [loginError, setLoginError] = useState("");
  const [loginPortal, setLoginPortal] = useState(
    () => sessionStorage.getItem("loginPortal") || "reception"
  );
  const [profileWait, setProfileWait] = useState(true);

  useEffect(() => {
    sessionStorage.setItem("loginPortal", loginPortal);
  }, [loginPortal]);

  useEffect(() => {
    if (!currentUser) {
      setProfileWait(false);
      return undefined;
    }
    if (userProfile) {
      setProfileWait(false);
      return undefined;
    }
    setProfileWait(true);
    const timer = window.setTimeout(() => setProfileWait(false), 1500);
    return () => window.clearTimeout(timer);
  }, [currentUser, userProfile]);

  const handleLogout = async () => {
    await signOutUser();
    setLoginError("");
    sessionStorage.removeItem("loginPortal");
    setLoginPortal("reception");
  };

  const role = userProfile?.role ?? userProfile?.Role;
  const useHskDashboard =
    role === "housekeeping" || (role === "admin" && loginPortal === "housekeeping");

  if (loading || (currentUser && !userProfile && profileWait)) {
    return (
      <div className="app-loading-screen">
        <div className="app-loading-text">Loading…</div>
      </div>
    );
  }

  if (!currentUser) {
    if (loginPortal === "housekeeping") {
      return (
        <HskLoginForm
          onLogin={() => setLoginError("")}
          onBack={() => setLoginPortal("reception")}
          externalError={loginError || error}
        />
      );
    }
    return (
      <AuthLoginForm
        onLogin={() => setLoginError("")}
        onError={setLoginError}
        externalError={loginError || error}
        onShowHsk={() => setLoginPortal("housekeeping")}
      />
    );
  }

  if (!userProfile) {
    return (
      <ProfileMissingScreen
        currentUser={currentUser}
        loginPortal={loginPortal}
        onUseHskLogin={() => {
          handleLogout();
          setLoginPortal("housekeeping");
        }}
        onLogout={handleLogout}
      />
    );
  }

  if (useHskDashboard) {
    return (
      <HskDashboard
        currentUser={currentUser}
        userProfile={userProfile}
        isAdminView={role === "admin"}
        onSwitchToReception={() => setLoginPortal("reception")}
      />
    );
  }

  return <ChecklistApp userProfile={userProfile} currentUser={currentUser} />;
}

function ChecklistApp({ userProfile, currentUser }) {
  const profileInitials = userProfile?.initials?.trim().toUpperCase() || "";
  const displayName = userProfile?.displayName || currentUser?.displayName || currentUser?.email || "Authenticated user";
  // Admin requires BOTH the hardcoded admin email AND the Firestore role.
  const isAdmin = isAdminEmail(currentUser?.email) && userProfile?.role === "admin";
  const role = userProfile?.role ?? userProfile?.Role ?? 'staff';

  // Apply admin-published theme overrides globally via CSS injection.
  useAppTheme();

  // Welcome popup — config-driven from Firestore (appTheme/welcomePopup).
  const { config: wpConfig, shouldShow: wpShouldShow, dismiss: wpDismiss } = useWelcomePopup();

  // Announcement state — shared between overlay and bell.
  const { toShow: annToShow, bellAnnouncements, conferences: annConferences, dismiss: annDismiss, acknowledge: annAck, reopen: annReopen } =
    useAnnouncements(currentUser, role, isAdmin);

  const { isReceptionWidgetVisible, hotelInfo } = useDashboardConfig();
  const [showAdmin, setShowAdmin] = useState(false);
  const isMobile = useIsMobile();
  const [activeView, setActiveView] = useState(
    () => (typeof window !== 'undefined' && window.innerWidth <= 1024 ? 'hub' : 'checklist')
  );
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [initials, setInitials] = useState("");
  const [initialsSubmitted, setInitialsSubmitted] = useState(false);
  const [showChangeInitials, setShowChangeInitials] = useState(false);
  const [newInitials, setNewInitials] = useState("");
  const [shift, setShift] = useState("Night");
  const [showInfo, setShowInfo] = useState(null);
  const [showNoteModal, setShowNoteModal] = useState(null);
  const [noteText, setNoteText] = useState("");
  const [showInitialsModal, setShowInitialsModal] = useState(false);
  const [initialsError, setInitialsError] = useState('');
  const [initialsSaving, setInitialsSaving] = useState(false);
  const [initialsSuccessMsg, setInitialsSuccessMsg] = useState(false);
  const [showDowntimeInfo, setShowDowntimeInfo] = useState(false);
  const [showHandoverModal, setShowHandoverModal] = useState(false);
  const [showHandoverFullscreen, setShowHandoverFullscreen] = useState(false);
  const [handoverDate, setHandoverDate] = useState(new Date().toISOString().split('T')[0]);
  const [handoverNotes, setHandoverNotes] = useState("");
  const [handoverSaving, setHandoverSaving] = useState(false);
  const [savedHandovers, setSavedHandovers] = useState({});
  const [wakeUpCalls, setWakeUpCalls] = useState([]);
  const [showWakeUpModal, setShowWakeUpModal] = useState(false);
  const [showWakeUpFullscreen, setShowWakeUpFullscreen] = useState(false);
  const [wakeupFilter, setWakeupFilter] = useState('all');
  const [newWakeUpCall, setNewWakeUpCall] = useState({
    roomNumber: '',
    time: '',
    notes: '',
    date: new Date().toISOString().split('T')[0]
  });
  const [breakfastSchedule, setBreakfastSchedule] = useState({ weekday: DEFAULT_WEEKDAY_TIMES, weekend: { start: '07:00', end: '11:00' } });
  const [breakfastTimes, setBreakfastTimes] = useState({ ...DEFAULT_WEEKDAY_TIMES });
  const [pricingInfo, setPricingInfo] = useState({ ...DEFAULT_PRICING });
  const [showBreakfastModal, setShowBreakfastModal] = useState(false);
  const [showCelebrationModal, setShowCelebrationModal] = useState(false);
  const [lastCompletedShift, setLastCompletedShift] = useState('');

  // Use the real-time checklist hook
  const {
    tasks,
    downtimeChecklist,
    instructions,
    loading,
    error,
    toggleTask,
    toggleTaskInProgress,
    updateTaskNote,
    toggleDowntimeTask,
    resetAll
  } = useRealtimeChecklist(shift, initials);

  // Subscribe to Firebase data
  useEffect(() => {
    const unsubscribeHandovers = subscribeToHandoverNotes(setSavedHandovers);
    const unsubscribeWakeUpCalls = subscribeToWakeUpCalls(setWakeUpCalls);
    const unsubscribeBreakfastTimes = subscribeToBreakfastSchedule((schedule) => {
      setBreakfastSchedule(schedule);
      setBreakfastTimes(getActiveTimesFromSchedule(schedule));
    });
    const unsubscribePricingInfo = subscribeToPricingInfo(setPricingInfo);

    // Load handover notes for current date
    getHandoverNotes(handoverDate).then(setHandoverNotes);

    return () => {
      unsubscribeHandovers();
      unsubscribeWakeUpCalls();
      unsubscribeBreakfastTimes();
      unsubscribePricingInfo();
    };
  }, []);

  // Re-derive active breakfast times when the Copenhagen date rolls over (checked every minute).
  useEffect(() => {
    const interval = setInterval(() => {
      setBreakfastTimes(getActiveTimesFromSchedule(breakfastSchedule));
    }, 60 * 1000);
    return () => clearInterval(interval);
  }, [breakfastSchedule]);

  // Load handover notes when date changes
  useEffect(() => {
    getHandoverNotes(handoverDate).then(setHandoverNotes);
  }, [handoverDate]);

  // Check for shift completion and trigger celebration
  useEffect(() => {
    if (tasks.length > 0 && tasks.every(task => task.completed)) {
      const currentShiftKey = `${shift}-${new Date().toDateString()}`;
      if (lastCompletedShift !== currentShiftKey) {
        setShowCelebrationModal(true);
        setLastCompletedShift(currentShiftKey);
      }
    }
  }, [tasks, shift, lastCompletedShift]);

  // Enhanced scroll animations for left sidebar
  useEffect(() => {
    let scrollTimeout;
    let isScrolling = false;

    const handleScroll = () => {
      const sidebarCards = document.querySelectorAll('.left-sidebar .header-card');
      
      if (!isScrolling) {
        isScrolling = true;
        sidebarCards.forEach((card, index) => {
          setTimeout(() => {
            card.classList.add('floating');
          }, index * 50);
        });
      }

      clearTimeout(scrollTimeout);
      scrollTimeout = setTimeout(() => {
        isScrolling = false;
        sidebarCards.forEach(card => {
          card.classList.remove('floating');
        });
      }, 150);
    };

    // Add intersection observer for initial animation
    const observerOptions = {
      threshold: 0.1,
      rootMargin: '0px 0px -50px 0px'
    };

    const observer = new IntersectionObserver((entries) => {
      entries.forEach(entry => {
        if (entry.isIntersecting) {
          entry.target.classList.add('scroll-visible');
        }
      });
    }, observerOptions);

    // Observe all header cards
    const sidebarCards = document.querySelectorAll('.left-sidebar .header-card');
    sidebarCards.forEach(card => {
      observer.observe(card);
    });

    // Add scroll listener
    window.addEventListener('scroll', handleScroll, { passive: true });

    // Cleanup
    return () => {
      window.removeEventListener('scroll', handleScroll);
      observer.disconnect();
      clearTimeout(scrollTimeout);
    };
  }, []);

  // Prefer verified profile initials when they are available from Firebase.
  useEffect(() => {
    if (profileInitials) {
      setInitials(profileInitials);
      setInitialsSubmitted(true);
    }
  }, [profileInitials]);

  const handleNavSelect = useCallback((viewId) => {
    setActiveView(viewId);
    setMobileNavOpen(false);
  }, []);

  const handleMobileTasks = useCallback(() => {
    setActiveView('checklist');
  }, []);

  const handleMobileHsk = useCallback(() => {
    document.querySelector('.floating-hsk-button')?.click();
  }, []);

  const handleMobileExplore = useCallback(() => {
    document.querySelector('.floating-map-button')?.click();
  }, []);

  const navItems = useMemo(() => {
    const items = [
      ...(isMobile ? [{ id: 'hub', icon: 'dashboard', label: 'Operations Hub', always: true }] : []),
      { id: 'checklist', icon: 'checklist', label: 'Checklist', always: true },
      { id: 'pricing', icon: 'payments', label: 'Pricing', widget: 'pricing' },
      { id: 'hotel-info', icon: 'hotel', label: 'Hotel Info', widget: 'hotel-info' },
      { id: 'times', icon: 'schedule', label: 'Times', widget: 'hotel-times' },
      { id: 'wake-up', icon: 'alarm_on', label: 'Wake-Up', widget: 'wakeup' },
      { id: 'handover', icon: 'history_edu', label: 'Handover Log', widgets: ['handover-daily', 'team-handovers'] },
      { id: 'shift-report', icon: 'assignment', label: 'Shift Report', always: true },
      { id: 'dagens-tal', icon: 'summarize', label: 'Dagens Tal', always: true },
      { id: 'friends-benefits', icon: 'card_membership', label: 'Friends Benefits', always: true },
    ];
    return items.filter((item) => {
      if (item.always) return true;
      if (item.widgets) return item.widgets.some((w) => isReceptionWidgetVisible(w));
      return isReceptionWidgetVisible(item.widget);
    });
  }, [isMobile, isReceptionWidgetVisible]);

  // Handle initials submit
  const handleInitialsSubmit = (e) => {
    e.preventDefault();
    const validation = validateUserInput(initials, 'initials');
    if (!validation.valid) {
      alert(validation.error);
      return;
    }
    setInitials(validation.value);
    setInitialsSubmitted(true);
  };

  // Progress calculation - memoized for performance
  const percent = useMemo(() => 
    tasks.length ? Math.round((tasks.filter((t) => t.completed).length / tasks.length) * 100) : 0,
    [tasks]
  );

  const handleShiftChange = useCallback((newShift) => {
    setShift(newShift);
    setShowInfo(null);
  }, []);

  const handleNote = useCallback((id) => {
    const task = tasks.find(t => t.id === id);
    setNoteText(task?.note || "");
    setShowNoteModal(id);
  }, [tasks]);

  const saveNote = useCallback(() => {
    if (showNoteModal) {
      const validation = validateUserInput(noteText, 'notes');
      if (!validation.valid) {
        alert(validation.error);
        return;
      }
      updateTaskNote(showNoteModal, validation.value);
      setShowNoteModal(null);
      setNoteText("");
    }
  }, [showNoteModal, noteText, updateTaskNote]);

  const cancelNote = useCallback(() => {
    setShowNoteModal(null);
    setNoteText("");
  }, []);

  const handleResetAll = useCallback(() => {
    if (window.confirm("Are you sure you want to reset all tasks? This cannot be undone.")) {
      resetAll();
      setShowInfo(null);
    }
  }, [resetAll]);

  const handleLogout = async () => {
    await signOutUser();
    setInitials("");
    setInitialsSubmitted(false);
    setShowChangeInitials(false);
    setNewInitials("");
  };

  // Handover functions
  const loadHandoverNotes = useCallback(async (date) => {
    const notes = await getHandoverNotes(date);
    setHandoverNotes(notes);
  }, []);

  const saveHandoverNotes = useCallback(async () => {
    setHandoverSaving(true);
    try {
      const validation = validateUserInput(handoverNotes, 'longText');
      const safeNotes = validation.valid ? validation.value : handoverNotes.substring(0, 10000);
      await saveHandoverNotesToDB(handoverDate, safeNotes);
      setShowHandoverModal(false);
    } catch (error) {
      console.error('Error saving handover notes:', error);
      alert('Failed to save handover notes. Please try again.');
    } finally {
      setHandoverSaving(false);
    }
  }, [handoverDate, handoverNotes]);

  const openHandoverModal = useCallback(() => {
    setShowHandoverModal(true);
  }, []);

  const handleDateChange = useCallback((newDate) => {
    setHandoverDate(newDate);
    loadHandoverNotes(newDate);
  }, [loadHandoverNotes]);

  const deleteHandoverNotes = useCallback(async (dateToDelete) => {
    if (window.confirm(`Are you sure you want to delete handover notes for ${new Date(dateToDelete).toLocaleDateString('en-GB')}? This cannot be undone.`)) {
      try {
        await deleteHandoverNotesFromDB(dateToDelete);
        
        // If we're deleting the currently selected date, clear the notes
        if (dateToDelete === handoverDate) {
          setHandoverNotes("");
        }
        
        return true;
      } catch (error) {
        console.error('Error deleting handover notes:', error);
        alert('Failed to delete handover notes. Please try again.');
        return false;
      }
    }
    return false;
  }, [handoverDate]);

  // Bulk operations for handover notes
  const deleteAllHandoverNotes = useCallback(async () => {
    if (window.confirm(`Are you sure you want to delete ALL ${Object.keys(savedHandovers).length} handover notes? This cannot be undone.`)) {
      try {
        // Delete all handover notes by setting each one to empty
        const deletePromises = Object.keys(savedHandovers).map(date => 
          deleteHandoverNotesFromDB(date)
        );
        await Promise.all(deletePromises);
        setHandoverNotes("");
      } catch (error) {
        console.error('Error deleting all handover notes:', error);
        alert('Failed to delete all handover notes. Please try again.');
      }
    }
  }, [savedHandovers]);

  const deleteOldHandoverNotes = useCallback(async () => {
    const sevenDaysAgo = new Date();
    sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);
    const cutoffDate = sevenDaysAgo.toISOString().split('T')[0];
    
    const oldDates = Object.keys(savedHandovers).filter(date => date < cutoffDate);
    
    if (oldDates.length === 0) {
      alert('No old handover notes to delete.');
      return;
    }
    
    if (window.confirm(`Are you sure you want to delete ${oldDates.length} handover notes older than 7 days? This cannot be undone.`)) {
      try {
        const deletePromises = oldDates.map(date => deleteHandoverNotesFromDB(date));
        await Promise.all(deletePromises);
      } catch (error) {
        console.error('Error deleting old handover notes:', error);
        alert('Failed to delete old handover notes. Please try again.');
      }
    }
  }, [savedHandovers]);

  // Bulk operations for wake-up calls
  const completeAllPendingWakeUpCalls = useCallback(async () => {
    const pendingCalls = wakeUpCalls.filter(call => !call.completed);
    
    if (pendingCalls.length === 0) {
      alert('No pending wake-up calls to complete.');
      return;
    }
    
    if (window.confirm(`Are you sure you want to mark all ${pendingCalls.length} pending wake-up calls as completed?`)) {
      try {
        const updatedCalls = wakeUpCalls.map(call => 
          !call.completed ? { ...call, completed: true, completedBy: initials } : call
        );
        await saveWakeUpCalls(updatedCalls);
      } catch (error) {
        console.error('Error completing all wake-up calls:', error);
        alert('Failed to complete all wake-up calls. Please try again.');
      }
    }
  }, [wakeUpCalls, initials]);

  // Breakfast time functions
  const saveBreakfastTimes = useCallback(async () => {
    try {
      // Update only today's slot (weekday or weekend); preserve the other.
      const updatedSchedule = updateActiveBreakfastTimes(breakfastSchedule, breakfastTimes);
      await saveBreakfastTimesToDB(updatedSchedule);
      setShowBreakfastModal(false);
    } catch (error) {
      console.error('Error saving breakfast times:', error);
      alert('Failed to save breakfast times. Please try again.');
    }
  }, [breakfastSchedule, breakfastTimes]);

  const cancelBreakfastEdit = useCallback(async () => {
    try {
      const schedule = await getBreakfastTimes();
      setBreakfastSchedule(schedule);
      setBreakfastTimes(getActiveTimesFromSchedule(schedule));
      setShowBreakfastModal(false);
    } catch (error) {
      console.error('Error getting breakfast times:', error);
      setBreakfastTimes({ ...DEFAULT_WEEKDAY_TIMES });
      setShowBreakfastModal(false);
    }
  }, []);

  // Wake-up call functions
  const addWakeUpCall = useCallback(async () => {
    if (!newWakeUpCall.roomNumber || !newWakeUpCall.time) {
      alert('Please enter both room number(s) and wake-up time.');
      return;
    }

    const timeValidation = validateUserInput(newWakeUpCall.time, 'time');
    if (!timeValidation.valid) {
      alert(timeValidation.error);
      return;
    }

    // Parse and validate each room number
    const rawRooms = newWakeUpCall.roomNumber
      .split(/[,;\s]+/)
      .map(room => room.trim())
      .filter(room => room.length > 0);

    const roomNumbers = [];
    for (const room of rawRooms) {
      const roomValidation = validateUserInput(room, 'roomNumber');
      if (!roomValidation.valid) {
        alert(`Invalid room number "${room}": ${roomValidation.error}`);
        return;
      }
      roomNumbers.push(roomValidation.value);
    }

    if (roomNumbers.length === 0) {
      alert('Please enter valid room number(s).');
      return;
    }

    const notesValidation = validateUserInput(newWakeUpCall.notes || '', 'notes');
    const safeNotes = notesValidation.valid ? notesValidation.value : '';

    // Create separate wake-up call for each room
    const newCalls = roomNumbers.map(roomNumber => ({
      ...newWakeUpCall,
      id: Date.now() + Math.random(),
      roomNumber,
      time: timeValidation.value,
      notes: safeNotes,
      createdBy: initials,
      completed: false
    }));

    const updatedCalls = [...wakeUpCalls, ...newCalls].sort((a, b) => {
      // Sort by date first, then by time
      if (a.date !== b.date) {
        return new Date(a.date) - new Date(b.date);
      }
      return a.time.localeCompare(b.time);
    });

    try {
      await saveWakeUpCalls(updatedCalls);
      
      setNewWakeUpCall({
        roomNumber: '',
        time: '',
        notes: '',
        date: new Date().toISOString().split('T')[0]
      });
      setShowWakeUpModal(false);
    } catch (error) {
      console.error('Error saving wake-up calls:', error);
      alert('Failed to save wake-up call. Please try again.');
    }
  }, [newWakeUpCall, wakeUpCalls, initials]);

  const deleteWakeUpCall = useCallback(async (id) => {
    if (window.confirm('Are you sure you want to delete this wake-up call?')) {
      try {
        const updatedCalls = wakeUpCalls.filter(call => call.id !== id);
        await saveWakeUpCalls(updatedCalls);
      } catch (error) {
        console.error('Error deleting wake-up call:', error);
        alert('Failed to delete wake-up call. Please try again.');
      }
    }
  }, [wakeUpCalls]);

  const toggleWakeUpCallComplete = useCallback(async (id) => {
    try {
      const updatedCalls = wakeUpCalls.map(call => 
        call.id === id 
          ? { ...call, completed: !call.completed, completedBy: call.completed ? null : initials }
          : call
      );
      await saveWakeUpCalls(updatedCalls);
    } catch (error) {
      console.error('Error updating wake-up call:', error);
      alert('Failed to update wake-up call. Please try again.');
    }
  }, [wakeUpCalls, initials]);

  const clearOldWakeUpCalls = useCallback(async () => {
    const today = new Date().toISOString().split('T')[0];
    const activeCalls = wakeUpCalls.filter(call => call.date >= today);
    
    if (activeCalls.length === wakeUpCalls.length) {
      alert('No old wake-up calls to clear.');
      return;
    }

    if (window.confirm(`Clear ${wakeUpCalls.length - activeCalls.length} old wake-up calls?`)) {
      try {
        await saveWakeUpCalls(activeCalls);
      } catch (error) {
        console.error('Error clearing old wake-up calls:', error);
        alert('Failed to clear old wake-up calls. Please try again.');
      }
    }
  }, [wakeUpCalls]);

  // Show initials input after login if not set yet
  if (!initialsSubmitted) {
    return (
      <div style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", padding: "20px" }}>
        <form
          className="initials-form"
          style={{ textAlign: "center", maxWidth: "320px", padding: "24px", minWidth: "280px" }}
          onSubmit={handleInitialsSubmit}
        >
          <h2 className="form-title" style={{ fontSize: "1.3rem", marginBottom: "20px" }}>Enter Your Initials</h2>
          <input
            className="form-input"
            type="text"
            placeholder="e.g. AG"
            value={initials}
            onChange={e => setInitials(e.target.value.replace(/[^a-zA-Z]/g, '').toUpperCase())}
            style={{
              textAlign: "center",
              letterSpacing: "2px",
              fontSize: "1.1rem",
              fontWeight: "700",
              marginBottom: "20px",
              padding: "10px 14px"
            }}
            maxLength={4}
            required
            autoFocus
          />
          <button
            type="submit"
            className="add-note-btn"
            style={{ width: "100%", fontSize: "1rem", padding: "12px 16px", marginBottom: "10px" }}
          >
            Continue
          </button>
          <button
            type="button"
            className="reset-btn"
            style={{ width: "100%", fontSize: "0.95rem", padding: "10px 16px" }}
            onClick={handleLogout}
          >
            Log Out
          </button>
        </form>
      </div>
    );
  }

    return (
    <div className="frotask-app">
      <ChristmasDecorations />
      <aside className={`app-nav-sidebar ${mobileNavOpen ? 'is-open' : ''}`}>
        <div className="app-nav-brand">
          <div className="app-nav-brand-row">
            <div className="app-nav-logo">
              <span className="material-symbols-outlined">hotel</span>
            </div>
            <h1 className="app-nav-title">FROTASK</h1>
          </div>
        </div>

        <nav className="app-nav-list" aria-label="Main navigation">
          {navItems.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`app-nav-link ${activeView === item.id ? 'is-active' : ''}`}
              onClick={() => handleNavSelect(item.id)}
            >
              <span className="material-symbols-outlined">{item.icon}</span>
              <span>{item.label}</span>
            </button>
          ))}
        </nav>

        {isReceptionWidgetVisible('handover-daily') && (
          <div className="app-nav-footer">
            <button type="button" className="app-nav-new-handover" onClick={openHandoverModal}>
              <span className="material-symbols-outlined">add</span>
              <span>New Handover</span>
            </button>
          </div>
        )}
      </aside>

      {mobileNavOpen && (
        <button
          type="button"
          className="app-nav-overlay"
          aria-label="Close navigation"
          onClick={() => setMobileNavOpen(false)}
        />
      )}

      <header className="app-top-bar">
        <div className="app-top-bar-left">
          <button
            type="button"
            className="app-nav-mobile-toggle"
            aria-label="Open navigation"
            onClick={() => setMobileNavOpen(true)}
          >
            <span className="material-symbols-outlined">menu</span>
          </button>
          <h2 className="app-top-bar-title">
            {isMobile
              ? (activeView === 'checklist' ? `${shift} Shift` : activeView === 'hub' ? 'Operations Hub' : 'Front Desk Operations')
              : 'Front Desk Operations'}
          </h2>
          <div className="app-shift-selector app-shift-selector-top">
            {Object.keys(checklists).map((shiftName) => (
              <button
                key={shiftName}
                type="button"
                onClick={() => handleShiftChange(shiftName)}
                className={`app-shift-btn ${shift === shiftName ? 'is-active' : ''}`}
              >
                {shiftName}
              </button>
            ))}
          </div>
        </div>

        <div className="app-top-bar-right">
          <div className="app-top-bar-utilities">
            <WeatherWidget />
            <ThemeToggle />
          </div>
          <div className="app-top-bar-header-actions">
            <AnnouncementBell announcements={bellAnnouncements} conferences={annConferences} onReopen={annReopen} />
            {isAdmin && (
              <button type="button" className="ft-icon-btn" onClick={() => setShowAdmin(true)} title="Admin panel" aria-label="Admin panel">
                <span className="material-symbols-outlined">admin_panel_settings</span>
              </button>
            )}
            {activeView === 'checklist' && (
              <button type="button" className="ft-icon-btn" onClick={handleResetAll} title="Reset all tasks" aria-label="Reset all tasks">
                <span className="material-symbols-outlined">restart_alt</span>
              </button>
            )}
            <button
              type="button"
              className="ft-user-pill"
              title="Change initials"
              onClick={() => {
                setNewInitials(initials);
                setInitialsError('');
                setInitialsSaving(false);
                setShowInitialsModal(true);
              }}
            >
              {initialsSuccessMsg ? '✓ Saved' : initials} <span className="ft-user-pill-role">Front Desk</span>
            </button>
            <button type="button" className="ft-top-link" onClick={handleLogout}>Log Out</button>
          </div>
        </div>
      </header>

      <main className="frotask-main">
        {activeView === 'checklist' ? (
        <div className="frotask-main-inner">
          <section className="frotask-checklist-header">
            <div className="frotask-checklist-heading">
              <h3 className="frotask-checklist-title">{shift} Checklist</h3>
              <div className="frotask-progress-stat">
                <div className="frotask-progress-stat-top">
                  <div className="frotask-progress-stat-left">
                    <span className="frotask-progress-stat-pct">{percent}<span className="frotask-progress-stat-sign">%</span></span>
                    <span className="frotask-progress-stat-count">{tasks.filter((t) => t.completed).length} of {tasks.length} tasks</span>
                  </div>
                  <div className="frotask-progress-stat-meta">
                    <strong>{displayName}</strong>
                    <span>{new Date().toLocaleString([], { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</span>
                  </div>
                </div>
                <div className="frotask-checklist-progress-track">
                  <div className="frotask-checklist-progress-fill" style={{ width: `${percent}%` }} />
                </div>
              </div>
              <div className="app-shift-selector frotask-mobile-shift-selector">
                {Object.keys(checklists).map((shiftName) => (
                  <button
                    key={shiftName}
                    type="button"
                    onClick={() => handleShiftChange(shiftName)}
                    className={`app-shift-btn ${shift === shiftName ? 'is-active' : ''}`}
                  >
                    {shiftName}
                  </button>
                ))}
              </div>
            </div>
          </section>

          <div className="frotask-meta-strip frotask-meta-strip-compact">
            <div className="frotask-meta-strip-info">
              <span className="meta-bar-user">
                Logged in as <strong>{displayName}</strong>
              </span>
              <span>
                {new Date().toLocaleString([], { dateStyle: "full", timeStyle: "short" })}
              </span>
            </div>
          </div>

          {/* Loading and Error states */}
          {/* Loading state hidden - syncing happens silently in background */}
          {false && loading && (
            <div style={{ 
              position: "fixed",
              top: "20px",
              left: "20px",
              background: "#f7fafc", 
              border: "1px solid #e2e8f0", 
              borderRadius: "6px", 
              padding: "12px", 
              color: "#4a5568",
              fontSize: "0.95rem",
              zIndex: 1000,
              boxShadow: "0 2px 10px rgba(0, 0, 0, 0.1)",
              maxWidth: "250px"
            }}>
              🔄 Syncing with database...
            </div>
          )}
          
          {error && (
            <div style={{ 
              position: "fixed",
              top: "20px",
              left: "20px",
              background: "#fed7d7", 
              border: "1px solid #feb2b2", 
              borderRadius: "6px", 
              padding: "12px", 
              color: "#c53030",
              fontSize: "0.95rem",
              zIndex: 1000,
              boxShadow: "0 2px 10px rgba(0, 0, 0, 0.1)",
              maxWidth: "250px"
            }}>
              ⚠️ Database sync error: {error}. Changes are saved locally and will sync when reconnected.
            </div>
          )}

          {/* Shift instructions (read-only, set by admin) */}
          {instructions && instructions.trim() && (
            <div className="shift-instructions-card">
              <div className="shift-instructions-title">
                <span className="material-symbols-outlined" aria-hidden="true">assignment</span> {shift} Shift Notes
              </div>
              <p className="shift-instructions-text">{instructions}</p>
            </div>
          )}

          {/* Checklist tasks */}
          <div className="checklist-section-label">Shift tasks</div>
          <div className="task-list" role="list" aria-label={`${shift} checklist tasks`}>
            {tasks.map((task) => {
              const isInProgress = Boolean(task.inProgressBy);
              const isMine = task.inProgressBy === initials;
              const isCritical = task.highlighted;

              return (
                <article
                  key={task.id}
                  className={`task-card ${task.completed ? "is-completed" : ""} ${isInProgress ? "is-in-progress" : ""} ${isCritical ? "task-critical" : ""}`}
                  role="listitem"
                >
                  <label className="task-checkbox-control">
                    <input
                      className="ios-checkbox-input"
                      type="checkbox"
                      checked={task.completed}
                      onChange={() => toggleTask(task.id)}
                      aria-label={`Mark "${task.text}" as ${task.completed ? 'incomplete' : 'complete'}`}
                    />
                    <span className="ios-checkbox" aria-hidden="true"></span>
                  </label>

                  <div className="frotask-task-main">
                    <div
                      className={`frotask-task-icon ${isInProgress || isCritical ? 'is-active' : ''}`}
                      onClick={() => { if (!task.completed) toggleTask(task.id); }}
                      role={task.completed ? undefined : 'button'}
                      tabIndex={task.completed ? undefined : 0}
                      onKeyDown={(e) => { if (!task.completed && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); toggleTask(task.id); } }}
                      aria-label={task.completed ? undefined : `Mark "${task.text}" as complete`}
                      style={!task.completed ? { cursor: 'pointer' } : undefined}
                    >
                      {task.completed && <span className="material-symbols-outlined">task_alt</span>}
                    </div>
                    <div className="frotask-task-content">
                      <div className="frotask-task-title-row">
                        {isCritical && <span className="frotask-task-badge is-critical">Critical</span>}
                        {isInProgress && <span className="frotask-task-badge is-working">Working</span>}
                        <h3 className="task-title">{task.text}</h3>
                      </div>
                      {task.note && (
                        <p className="task-note-preview">{task.note}</p>
                      )}
                      {task.completed && task.doneBy && (
                        <p className="ft-task-completed-by">Completed by {task.doneBy}</p>
                      )}
                      {isInProgress && (
                        <span className="in-progress-indicator">
                          <span className="in-progress-dot" aria-hidden="true"></span>
                          {isMine ? "In progress" : `${task.inProgressBy} working`}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="task-card-actions">
                    {task.completed ? (
                      <>
                        <button
                          type="button"
                          className="ft-icon-btn ft-undo-btn"
                          onClick={() => toggleTask(task.id)}
                          aria-label={`Mark "${task.text}" as incomplete`}
                        >
                          <span className="material-symbols-outlined">undo</span>
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          className={`working-btn ${isMine ? "working-active" : (isInProgress ? "working-other" : "")}`}
                          onClick={() => toggleTaskInProgress(task.id)}
                          disabled={task.completed || (isInProgress && !isMine)}
                          title={isInProgress && !isMine ? `${task.inProgressBy} is working on this task` : isMine ? "Stop working on this task" : "Start working on this task"}
                        >
                          {isMine ? 'Finish Task' : isInProgress ? task.inProgressBy : 'Work'}
                        </button>
                        <button
                          className="info-btn"
                          onClick={() => setShowInfo(showInfo === task.id ? null : task.id)}
                          aria-label={`${showInfo === task.id ? 'Hide' : 'Show'} information for ${task.text}`}
                        >
                          <span className="material-symbols-outlined">info</span>
                        </button>
                        <button
                          className={task.note ? "edit-note-btn ft-btn-ghost-sm" : "add-note-btn ft-btn-ghost-sm"}
                          onClick={() => handleNote(task.id)}
                          title={task.note ? "View/Edit Note" : "Add Note"}
                        >
                          {task.note ? "Edit note" : "Add note"}
                        </button>
                      </>
                    )}
                  </div>
                </article>
              );
            })}
          </div>

          {/* Downtime Reports Mini-Checklist */}
          <div className="checklist-section-label downtime-section-label">Downtime checklist</div>
          <div className="downtime-checklist">
            <div className="downtime-header">
              <div className="downtime-header-top">
                <h3 className="downtime-title">
                  Print Downtime Every 3 Hours
                </h3>
                <button
                  className="downtime-info-icon-btn"
                  onClick={() => setShowDowntimeInfo(!showDowntimeInfo)}
                  aria-label="Show downtime report instructions"
                  data-tooltip="Downtime Instructions"
                >
                  i
                </button>
              </div>
              <p className="downtime-callout">
                Important: Print and file the new downtime report every 3 hours during your shift.
              </p>
            </div>
            <div className="downtime-items">
              {downtimeChecklist.map((item) => (
                <div key={item.id} className={`downtime-item ${item.completed ? "is-completed" : ""}`}>
                  <label className="task-checkbox-control downtime-checkbox-control">
                    <input
                      className="ios-checkbox-input"
                      type="checkbox"
                      checked={item.completed}
                      onChange={() => toggleDowntimeTask(item.id)}
                      aria-label={`Mark ${item.text} as ${item.completed ? 'incomplete' : 'complete'}`}
                    />
                    <span className="ios-checkbox" aria-hidden="true"></span>
                  </label>
                  <span className={item.completed ? "downtime-text-completed" : "downtime-text"}>
                    {item.text}
                  </span>
                  {item.completed && <span className="initials-chip">{item.doneBy}</span>}
                </div>
              ))}
            </div>
          </div>

          <div className="footer-text">
            Contact Ayush if you find issues with the page.
            <br />
            <a href="mailto:ayush.gurung@scandichotels.com">ayush.gurung@scandichotels.com</a>
          </div>
        </div>
        ) : (
        <div className="frotask-main-inner">
          <ReceptionPanels
            activeView={activeView}
            hotelInfo={hotelInfo}
            breakfastTimes={breakfastTimes}
            pricingInfo={pricingInfo}
            wakeUpCalls={wakeUpCalls}
            savedHandovers={savedHandovers}
            handoverDate={handoverDate}
            currentUser={currentUser}
            userProfile={userProfile}
            shift={shift}
            initials={initials}
            isAdmin={isAdmin}
            isReceptionWidgetVisible={isReceptionWidgetVisible}
            onBreakfastEdit={() => setShowBreakfastModal(true)}
            onHandoverDateChange={handleDateChange}
            onHandoverEdit={openHandoverModal}
            onHandoverViewAll={() => setShowHandoverFullscreen(true)}
            onWakeUpAdd={() => setShowWakeUpModal(true)}
            onWakeUpViewAll={() => setShowWakeUpFullscreen(true)}
            onWakeUpToggle={toggleWakeUpCallComplete}
            onWakeUpDelete={deleteWakeUpCall}
            onWakeUpClearOld={clearOldWakeUpCalls}
            onNavigate={handleNavSelect}
          />
        </div>
        )}
      </main>

      {isMobile && (
        <MobileBottomNav
          active={activeView === 'checklist' ? 'tasks' : activeView === 'hub' ? '' : ''}
          onTasks={handleMobileTasks}
          onHsk={handleMobileHsk}
          onExplore={handleMobileExplore}
        />
      )}

      {/* Info Modal */}
      {showInfo && (() => {
        const task = tasks.find(t => t.id === showInfo) || {};
        return (
          <div
            className="info-modal-overlay"
            onClick={() => setShowInfo(null)}
          >
            <div
              className="info-modal-box"
              onClick={e => e.stopPropagation()} // Prevent closing when clicking inside the modal
            >
              <button className="info-modal-close" onClick={() => setShowInfo(null)} title="Close">&times;</button>
              <h3>{task.text || "Task Info"}</h3>
              <div className="info-detail">{task.info}</div>
            </div>
          </div>
        );
      })()}

      {/* Note Modal */}
      {showNoteModal && (() => {
        const task = tasks.find(t => t.id === showNoteModal) || {};
        return (
          <div
            className="info-modal-overlay"
            onClick={cancelNote}
          >
            <div
              className="note-modal-box"
              onClick={e => e.stopPropagation()}
            >
              <button className="info-modal-close" onClick={cancelNote} title="Close">&times;</button>
              <h3>{task.note ? "Edit Note" : "Add Note"}</h3>
              <textarea
                className="note-textarea"
                value={noteText}
                onChange={e => setNoteText(e.target.value)}
                placeholder="Enter your note here..."
                rows={4}
                autoFocus
              />
              <div className="note-modal-buttons">
                <button className="add-note-btn" onClick={saveNote}>
                  Save Note
                </button>
                <button className="reset-btn" onClick={cancelNote} style={{ marginRight: 0 }}>
                  Cancel
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Initials Modal */}
      {showInitialsModal && (
        <div
          className="info-modal-overlay"
          onClick={() => { setShowInitialsModal(false); setInitialsError(''); }}
        >
          <div
            className="initials-modal-box"
            onClick={e => e.stopPropagation()}
          >
            <button className="info-modal-close" onClick={() => { setShowInitialsModal(false); setInitialsError(''); }} title="Close">&times;</button>
            <h3>Change Initials</h3>
            <form
              onSubmit={async e => {
                e.preventDefault();
                const trimmedInitials = newInitials.trim().toUpperCase();
                if (trimmedInitials.length < 2) {
                  setInitialsError("Please enter at least 2 letters.");
                  return;
                }
                setInitialsError('');
                setInitialsSaving(true);
                const result = await updateUserInitials(currentUser.uid, trimmedInitials);
                setInitialsSaving(false);
                if (result?.error) {
                  setInitialsError('Could not save. Please try again.');
                  return;
                }
                setInitials(trimmedInitials);
                setShowInitialsModal(false);
                setInitialsSuccessMsg(true);
                setTimeout(() => setInitialsSuccessMsg(false), 2000);
              }}
            >
              <input
                type="text"
                className="initials-input"
                value={newInitials}
                onChange={e => { setNewInitials(e.target.value.replace(/[^a-zA-Z]/g, '').toUpperCase()); setInitialsError(''); }}
                placeholder="Enter initials"
                maxLength={4}
                autoFocus
                required
                disabled={initialsSaving}
              />
              {initialsError && (
                <p style={{ margin: '6px 0 0', fontSize: '0.82rem', color: '#ff3b30' }}>{initialsError}</p>
              )}
              <div className="note-modal-buttons">
                <button type="submit" className="add-note-btn" disabled={initialsSaving}>
                  {initialsSaving ? 'Saving…' : 'Save'}
                </button>
                <button type="button" className="reset-btn" onClick={() => { setShowInitialsModal(false); setInitialsError(''); }} style={{ marginRight: 0 }} disabled={initialsSaving}>
                  Cancel
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Downtime Info Modal */}
      {showDowntimeInfo && (
        <div
          className="info-modal-overlay"
          onClick={() => setShowDowntimeInfo(false)}
        >
          <div
            className="downtime-modal-box"
            onClick={e => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-labelledby="downtime-modal-title"
          >
            <div className="downtime-modal-header">
              <div className="downtime-modal-title-row">
                <span className="downtime-modal-title-icon material-symbols-outlined" aria-hidden="true">print</span>
                <h3 className="downtime-modal-title" id="downtime-modal-title">Downtime Reports</h3>
              </div>
              <button className="downtime-modal-close" onClick={() => setShowDowntimeInfo(false)} aria-label="Close instructions">
                <span className="material-symbols-outlined">close</span>
              </button>
            </div>

            <div className="downtime-modal-body">

              <div className="downtime-modal-step">
                <div className="downtime-step-header">
                  <span className="downtime-step-number" aria-hidden="true">1</span>
                  <span className="downtime-step-icon material-symbols-outlined" aria-hidden="true">print</span>
                  <h4 className="downtime-step-title">Print New Report</h4>
                </div>
                <ol className="downtime-step-list">
                  <li>Open <strong>Cloud Opera</strong> system</li>
                  <li>Navigate to <strong>Reports</strong> → <strong>Shift reports</strong></li>
                  <li>Print the <strong>downtime</strong> from there</li>
                </ol>
              </div>

              <div className="downtime-modal-step">
                <div className="downtime-step-header">
                  <span className="downtime-step-number" aria-hidden="true">2</span>
                  <span className="downtime-step-icon material-symbols-outlined" aria-hidden="true">folder_open</span>
                  <h4 className="downtime-step-title">File the Report</h4>
                </div>
                <ol className="downtime-step-list">
                  <li>Locate the <strong>downtime report cabinet</strong></li>
                  <li>Remove the <strong>old downtime report</strong></li>
                  <li>Replace with the <strong>newly printed report</strong></li>
                  <li>Ensure proper chronological filing</li>
                </ol>
              </div>

              <div className="downtime-modal-notes">
                <div className="downtime-notes-header">
                  <span className="material-symbols-outlined" aria-hidden="true">warning</span>
                  <h4>Important Notes</h4>
                </div>
                <ul className="downtime-notes-list">
                  <li><strong>Critical for emergencies:</strong> These reports provide essential system status information</li>
                  <li><strong>Required frequency:</strong> Must be printed every 3 hours during shift</li>
                  <li><strong>Tracking:</strong> Use the checkboxes above to track each 3-hour period</li>
                  <li><strong>Compliance:</strong> Essential for audit and regulatory requirements</li>
                </ul>
              </div>

            </div>
          </div>
        </div>
      )}

      {/* Handover Modal */}
      {showHandoverModal && (
        <div
          className="handover-modal-overlay"
          onClick={() => setShowHandoverModal(false)}
        >
          <div
            className="handover-modal-container"
            onClick={e => e.stopPropagation()}
          >
            <div className="handover-modal-header">
              <div className="handover-modal-title">
                <div className="handover-modal-title-icon">
                  <span className="material-symbols-outlined">assignment</span>
                </div>
                <div>
                  <h2>Daily Handover</h2>
                  <p>Shift notes and operations log</p>
                </div>
              </div>
              <button className="handover-modal-close" onClick={() => setShowHandoverModal(false)} title="Close">
                <span className="material-symbols-outlined">close</span>
              </button>
            </div>

            <div className="handover-modal-content">
              {/* Left side - Date selection and navigation */}
              <div className="handover-sidebar">
                <div className="handover-current-date">
                  <h3>Select Date</h3>
                  <input
                    type="date"
                    value={handoverDate}
                    onChange={(e) => handleDateChange(e.target.value)}
                    className="handover-main-date-input"
                  />
                  <div className="handover-date-display">
                    <div className="handover-date-display-day">
                      {new Date(handoverDate).toLocaleDateString('en-GB', { weekday: 'long' })}
                    </div>
                    <div className="handover-date-display-full">
                      {new Date(handoverDate).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}
                    </div>
                  </div>
                </div>

                <div className="handover-quick-nav">
                  <h4>Quick Navigation</h4>
                  {(() => {
                    const today = new Date().toISOString().split('T')[0];
                    const yd = new Date(); yd.setDate(yd.getDate() - 1);
                    const yest = yd.toISOString().split('T')[0];
                    const td = new Date(); td.setDate(td.getDate() + 1);
                    const tmrw = td.toISOString().split('T')[0];
                    return (
                      <div className="handover-nav-buttons">
                        <button
                          className={`handover-nav-btn${handoverDate === yest ? ' is-active' : ''}`}
                          onClick={() => handleDateChange(yest)}
                        >
                          ← Yesterday
                        </button>
                        <button
                          className={`handover-nav-btn${handoverDate === today ? ' is-active' : ''}`}
                          onClick={() => handleDateChange(today)}
                        >
                          Today
                        </button>
                        <button
                          className={`handover-nav-btn${handoverDate === tmrw ? ' is-active' : ''}`}
                          onClick={() => handleDateChange(tmrw)}
                        >
                          Tomorrow →
                        </button>
                      </div>
                    );
                  })()}
                </div>

                <div className="handover-history">
                  <h4>Recent Days with Notes</h4>
                  <div className="handover-history-list">
                    {Object.keys(savedHandovers)
                      .sort((a, b) => new Date(b) - new Date(a))
                      .slice(0, 8)
                      .map(date => (
                        <div
                          key={date}
                          className={`handover-history-item ${date === handoverDate ? 'active' : ''}`}
                        >
                          <button
                            className="handover-history-btn"
                            onClick={() => handleDateChange(date)}
                          >
                            <div className="handover-history-date">
                              {new Date(date).toLocaleDateString('en-GB', { 
                                month: 'short', 
                                day: 'numeric' 
                              })}
                            </div>
                            <div className="handover-history-preview">
                              {savedHandovers[date].substring(0, 40)}...
                            </div>
                          </button>
                          <button
                            className="handover-history-delete"
                            onClick={(e) => {
                              e.stopPropagation();
                              deleteHandoverNotes(date);
                            }}
                            title={`Delete notes for ${new Date(date).toLocaleDateString('en-GB')}`}
                          >
                            <span className="material-symbols-outlined">delete</span>
                          </button>
                        </div>
                      ))}
                  </div>
                  
                  <div className="handover-stats-detailed">
                    <div className="handover-stat-item">
                      <span className="handover-stat-number">{Object.keys(savedHandovers).length}</span>
                      <span className="handover-stat-label">Total Days</span>
                    </div>
                    <div className="handover-stat-item">
                      <span className="handover-stat-number">
                        {Object.keys(savedHandovers).filter(date => {
                          const noteDate = new Date(date);
                          const weekAgo = new Date();
                          weekAgo.setDate(weekAgo.getDate() - 7);
                          return noteDate >= weekAgo;
                        }).length}
                      </span>
                      <span className="handover-stat-label">This Week</span>
                    </div>
                  </div>

                  {Object.keys(savedHandovers).length > 0 && (
                    <div className="handover-bulk-actions">
                      <h4>Bulk Actions</h4>
                      <button
                        className="handover-bulk-delete-btn"
                        onClick={deleteAllHandoverNotes}
                      >
                        <span className="material-symbols-outlined">delete_forever</span>
                        Delete All Notes
                      </button>
                      <button
                        className="handover-bulk-delete-old-btn"
                        onClick={deleteOldHandoverNotes}
                      >
                        <span className="material-symbols-outlined">auto_delete</span>
                        Remove Old Notes (7+ days)
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {/* Right side - Notes editing */}
              <div className="handover-editor">
                <div className="handover-editor-header">
                  <div className="handover-editor-title-group">
                    <h3>
                      <span className="material-symbols-outlined">
                        {savedHandovers[handoverDate] ? 'edit_note' : 'add_notes'}
                      </span>
                      {savedHandovers[handoverDate] ? 'Edit Notes' : 'New Notes'}
                    </h3>
                    <span className="handover-editor-date-label">
                      {new Date(handoverDate).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })}
                    </span>
                  </div>
                  <div className="handover-editor-info">
                    {handoverNotes && (
                      <span className="handover-word-count">
                        {handoverNotes.split(/\s+/).filter(Boolean).length} words
                      </span>
                    )}
                  </div>
                </div>

                <div className="handover-section-chips">
                  {[
                    { label: 'Hotel Ops', icon: 'apartment', text: '\n## Hotel Operations\n' },
                    { label: 'Guest Requests', icon: 'person', text: '\n## Guest Requests\n' },
                    { label: 'Room Status', icon: 'meeting_room', text: '\n## Room Status\n' },
                    { label: 'Maintenance', icon: 'build', text: '\n## Maintenance & Repairs\n' },
                    { label: 'Staff', icon: 'group', text: '\n## Staff & Schedule\n' },
                    { label: 'Supplies', icon: 'inventory_2', text: '\n## Supplies & Inventory\n' },
                    { label: 'Other', icon: 'info', text: '\n## Other Notes\n' },
                  ].map(chip => (
                    <button
                      key={chip.label}
                      type="button"
                      className="handover-section-chip"
                      onClick={() => setHandoverNotes(prev => prev + chip.text)}
                    >
                      <span className="material-symbols-outlined">{chip.icon}</span>
                      {chip.label}
                    </button>
                  ))}
                </div>

                <textarea
                  className="handover-main-textarea"
                  value={handoverNotes}
                  onChange={e => setHandoverNotes(e.target.value)}
                  placeholder={`Notes for ${new Date(handoverDate).toLocaleDateString('en-GB', { weekday: 'long', month: 'short', day: 'numeric' })}…\n\nUse the section chips above to structure your notes, or write freely.`}
                  rows={20}
                  autoFocus
                />

                <div className="handover-editor-actions">
                  <button className="handover-save-btn" onClick={saveHandoverNotes} disabled={handoverSaving}>
                    <span className="material-symbols-outlined">{handoverSaving ? 'hourglass_empty' : 'save'}</span>
                    {handoverSaving ? 'Saving…' : 'Save Notes'}
                  </button>
                  <button className="handover-cancel-btn" onClick={() => setShowHandoverModal(false)}>
                    <span className="material-symbols-outlined">close</span>
                    Cancel
                  </button>
                  {savedHandovers[handoverDate] && (
                    <button
                      className="handover-delete-btn"
                      onClick={() => deleteHandoverNotes(handoverDate)}
                    >
                      <span className="material-symbols-outlined">delete</span>
                      Delete Notes
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Wake-Up Call Modal */}
      {showWakeUpModal && (
        <div
          className="info-modal-overlay"
          onClick={() => setShowWakeUpModal(false)}
        >
          <div
            className="wakeup-modal-box"
            onClick={e => e.stopPropagation()}
          >
            <button className="info-modal-close" onClick={() => setShowWakeUpModal(false)} title="Close">&times;</button>
            <h3>☎️ Add Wake-Up Call</h3>
            <form
              onSubmit={e => {
                e.preventDefault();
                addWakeUpCall();
              }}
            >
              <div className="wakeup-form-group">
                <label htmlFor="roomNumber">Room Number(s)</label>
                <input
                  id="roomNumber"
                  type="text"
                  className="wakeup-input"
                  value={newWakeUpCall.roomNumber}
                  onChange={e => setNewWakeUpCall(prev => ({ ...prev, roomNumber: e.target.value }))}
                  placeholder="e.g. 102 or 102, 103, 205"
                  autoFocus
                  required
                />
                <div className="wakeup-input-help">
                  Separate multiple rooms with commas (e.g., 102, 103, 205)
                </div>
              </div>
              
              <div className="wakeup-form-group">
                <label htmlFor="wakeupTime">Wake-Up Time</label>
                <input
                  id="wakeupTime"
                  type="time"
                  className="wakeup-input"
                  value={newWakeUpCall.time}
                  onChange={e => setNewWakeUpCall(prev => ({ ...prev, time: e.target.value }))}
                  required
                />
              </div>
              
              <div className="wakeup-form-group">
                <label htmlFor="wakeupDate">Date</label>
                <input
                  id="wakeupDate"
                  type="date"
                  className="wakeup-input"
                  value={newWakeUpCall.date}
                  onChange={e => setNewWakeUpCall(prev => ({ ...prev, date: e.target.value }))}
                  min={new Date().toISOString().split('T')[0]}
                  required
                />
              </div>
              
              <div className="wakeup-form-group">
                <label htmlFor="wakeupNotes">Notes (Optional)</label>
                <textarea
                  id="wakeupNotes"
                  className="wakeup-textarea"
                  value={newWakeUpCall.notes}
                  onChange={e => setNewWakeUpCall(prev => ({ ...prev, notes: e.target.value }))}
                  placeholder="Special instructions or guest preferences..."
                  rows={3}
                />
              </div>
              
              <div className="note-modal-buttons">
                <button type="submit" className="add-note-btn">
                  Add Wake-Up Call
                </button>
                <button type="button" className="reset-btn" onClick={() => setShowWakeUpModal(false)} style={{ marginRight: 0 }}>
                  Cancel
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Wake-Up Calls Fullscreen Modal */}
      {showWakeUpFullscreen && (
        <div
          className="wakeup-fullscreen-overlay"
          onClick={() => setShowWakeUpFullscreen(false)}
        >
          <div
            className="wakeup-fullscreen-container"
            onClick={e => e.stopPropagation()}
          >
            <div className="wakeup-fullscreen-header">
              <div className="wu-title-group">
                <span className="material-symbols-outlined wu-title-icon">alarm</span>
                <h2>All Wake-Up Calls</h2>
              </div>
              <div className="wakeup-fullscreen-actions">
                <button
                  className="wakeup-add-btn"
                  onClick={() => {
                    setShowWakeUpFullscreen(false);
                    setShowWakeUpModal(true);
                  }}
                >
                  <span className="material-symbols-outlined">add</span>
                  Add New
                </button>
                <button
                  className="wakeup-fullscreen-close"
                  onClick={() => setShowWakeUpFullscreen(false)}
                  aria-label="Close"
                >
                  <span className="material-symbols-outlined">close</span>
                </button>
              </div>
            </div>

            <div className="wakeup-fullscreen-content">
              <div className="wu-stats">
                <div className="wu-stat">
                  <span className="material-symbols-outlined wu-stat-icon wu-stat-icon--pending">alarm</span>
                  <span className="wu-stat-number">{wakeUpCalls.filter(c => !c.completed && c.date >= new Date().toISOString().split('T')[0]).length}</span>
                  <span className="wu-stat-label">Pending</span>
                </div>
                <div className="wu-stat">
                  <span className="material-symbols-outlined wu-stat-icon wu-stat-icon--done">task_alt</span>
                  <span className="wu-stat-number">{wakeUpCalls.filter(c => c.completed).length}</span>
                  <span className="wu-stat-label">Completed</span>
                </div>
                <div className="wu-stat">
                  <span className="material-symbols-outlined wu-stat-icon">phone_callback</span>
                  <span className="wu-stat-number">{wakeUpCalls.length}</span>
                  <span className="wu-stat-label">Total</span>
                </div>
              </div>

              <div className="wu-filters">
                {[
                  { key: 'all', label: 'All Calls' },
                  { key: 'today', label: 'Today' },
                  { key: 'pending', label: 'Pending' },
                  { key: 'completed', label: 'Completed' },
                ].map(({ key, label }) => (
                  <button
                    key={key}
                    type="button"
                    className={`wu-filter-btn${wakeupFilter === key ? ' wu-filter-btn--active' : ''}`}
                    onClick={() => setWakeupFilter(key)}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div className="wakeup-fullscreen-table-container">
                {(() => {
                  const today = new Date().toISOString().split('T')[0];
                  const filtered = wakeUpCalls
                    .filter(call => {
                      if (wakeupFilter === 'today') return call.date === today;
                      if (wakeupFilter === 'pending') return !call.completed;
                      if (wakeupFilter === 'completed') return call.completed;
                      return true;
                    })
                    .sort((a, b) => {
                      if (a.date !== b.date) return new Date(a.date) - new Date(b.date);
                      return a.time.localeCompare(b.time);
                    });

                  if (wakeUpCalls.length === 0) {
                    return (
                      <div className="wakeup-fullscreen-empty">
                        <div className="wu-empty-icon-wrap">
                          <span className="material-symbols-outlined">alarm</span>
                        </div>
                        <h3>No Wake-Up Calls</h3>
                        <p>Schedule your first wake-up call to get started.</p>
                        <button
                          className="wakeup-add-btn"
                          onClick={() => {
                            setShowWakeUpFullscreen(false);
                            setShowWakeUpModal(true);
                          }}
                        >
                          <span className="material-symbols-outlined">add</span>
                          Add Wake-Up Call
                        </button>
                      </div>
                    );
                  }

                  if (filtered.length === 0) {
                    return (
                      <div className="wakeup-fullscreen-empty">
                        <div className="wu-empty-icon-wrap">
                          <span className="material-symbols-outlined">filter_list</span>
                        </div>
                        <h3>No results</h3>
                        <p>No calls match the current filter.</p>
                      </div>
                    );
                  }

                  return (
                    <table className="wakeup-fullscreen-table">
                      <thead>
                        <tr>
                          <th>Room</th>
                          <th>Date</th>
                          <th>Time</th>
                          <th>Notes</th>
                          <th>By</th>
                          <th>Status</th>
                          <th></th>
                        </tr>
                      </thead>
                      <tbody>
                        {filtered.map(call => (
                          <tr key={call.id} className={call.completed ? 'wu-row-done' : ''}>
                            <td className="wu-room-cell" data-label="Room">
                              <span className="wu-room-badge">
                                <span className="material-symbols-outlined">meeting_room</span>
                                {call.roomNumber}
                              </span>
                            </td>
                            <td className="wu-date-cell" data-label="Date">
                              <span className="wu-date-text">
                                {new Date(call.date).toLocaleDateString('en-GB', {
                                  weekday: 'short', month: 'short', day: 'numeric'
                                })}
                              </span>
                              {call.date === today && <span className="wu-today-badge">Today</span>}
                            </td>
                            <td className="wu-time-cell" data-label="Time">
                              <span className="wu-time-display">{call.time}</span>
                            </td>
                            <td className="wu-notes-cell" data-label="Notes">
                              {call.notes ? (
                                <span className="wu-notes-text" title={call.notes}>
                                  {call.notes.length > 30 ? call.notes.substring(0, 30) + '…' : call.notes}
                                </span>
                              ) : (
                                <span className="wu-no-notes">—</span>
                              )}
                            </td>
                            <td className="wu-by-cell" data-label="By">
                              <span className="wu-initials">{call.createdBy}</span>
                            </td>
                            <td className="wu-status-cell" data-label="Status">
                              {call.completed ? (
                                <span className="wu-badge wu-badge--done">
                                  <span className="material-symbols-outlined">task_alt</span>
                                  Done · {call.completedBy}
                                </span>
                              ) : (
                                <span className="wu-badge wu-badge--pending">
                                  <span className="material-symbols-outlined">schedule</span>
                                  Pending
                                </span>
                              )}
                            </td>
                            <td className="wu-actions-cell" data-label="">
                              <div className="wu-actions">
                                <button
                                  type="button"
                                  className={`wu-icon-btn ${call.completed ? 'wu-icon-btn--reopen' : 'wu-icon-btn--complete'}`}
                                  onClick={() => toggleWakeUpCallComplete(call.id)}
                                  title={call.completed ? 'Mark as pending' : 'Mark as completed'}
                                >
                                  <span className="material-symbols-outlined">{call.completed ? 'undo' : 'task_alt'}</span>
                                </button>
                                <button
                                  type="button"
                                  className="wu-icon-btn wu-icon-btn--delete"
                                  onClick={() => deleteWakeUpCall(call.id)}
                                  title="Delete"
                                >
                                  <span className="material-symbols-outlined">delete</span>
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  );
                })()}
              </div>

              <div className="wakeup-fullscreen-footer">
                <div className="wakeup-bulk-actions">
                  {wakeUpCalls.length > 0 && (
                    <>
                      <button className="wu-footer-btn" onClick={completeAllPendingWakeUpCalls}>
                        <span className="material-symbols-outlined">done_all</span>
                        Complete All Pending
                      </button>
                      <button className="wu-footer-btn wu-footer-btn--clear" onClick={clearOldWakeUpCalls}>
                        <span className="material-symbols-outlined">delete_sweep</span>
                        Clear Old Calls
                      </button>
                    </>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Handover Fullscreen Modal */}
      {showHandoverFullscreen && (
        <div className="handover-fullscreen-overlay" onClick={() => setShowHandoverFullscreen(false)}>
          <div className="handover-fullscreen-container" onClick={(e) => e.stopPropagation()}>
            <div className="handover-fullscreen-header">
              <div className="hn-title-group">
                <span className="material-symbols-outlined hn-title-icon">history_edu</span>
                <h2>All Handover Notes</h2>
              </div>
              <div className="handover-fullscreen-actions">
                <button
                  className="handover-add-btn"
                  onClick={() => {
                    setShowHandoverFullscreen(false);
                    setShowHandoverModal(true);
                  }}
                >
                  <span className="material-symbols-outlined">add</span>
                  Add New
                </button>
                <button
                  className="handover-fullscreen-close"
                  onClick={() => setShowHandoverFullscreen(false)}
                  aria-label="Close"
                >
                  <span className="material-symbols-outlined">close</span>
                </button>
              </div>
            </div>

            <div className="handover-fullscreen-content">
              <div className="hn-stats">
                <div className="hn-stat">
                  <span className="material-symbols-outlined hn-stat-icon">calendar_month</span>
                  <span className="hn-stat-number">{Object.keys(savedHandovers).length}</span>
                  <span className="hn-stat-label">Total Days</span>
                </div>
                <div className="hn-stat">
                  <span className="material-symbols-outlined hn-stat-icon">notes</span>
                  <span className="hn-stat-number">
                    {Object.values(savedHandovers).reduce((total, notes) => total + notes.split(' ').length, 0)}
                  </span>
                  <span className="hn-stat-label">Total Words</span>
                </div>
                <div className="hn-stat">
                  <span className={`material-symbols-outlined hn-stat-icon${
                    Object.keys(savedHandovers).some(d => new Date(d).toDateString() === new Date().toDateString())
                      ? ' hn-stat-icon--success' : ' hn-stat-icon--muted'
                  }`}>
                    {Object.keys(savedHandovers).some(d => new Date(d).toDateString() === new Date().toDateString())
                      ? 'task_alt' : 'pending'}
                  </span>
                  <span className="hn-stat-number">
                    {Object.keys(savedHandovers).some(d => new Date(d).toDateString() === new Date().toDateString())
                      ? '✓' : '—'}
                  </span>
                  <span className="hn-stat-label">Today's Notes</span>
                </div>
              </div>

              <div className="handover-fullscreen-table-container">
                {Object.keys(savedHandovers).length === 0 ? (
                  <div className="handover-fullscreen-empty">
                    <div className="hn-empty-icon-wrap">
                      <span className="material-symbols-outlined">history_edu</span>
                    </div>
                    <h3>No Handover Notes Yet</h3>
                    <p>Start documenting shift handovers to keep your team informed.</p>
                    <button
                      className="handover-add-btn"
                      onClick={() => {
                        setShowHandoverFullscreen(false);
                        setShowHandoverModal(true);
                      }}
                    >
                      <span className="material-symbols-outlined">add</span>
                      Add First Note
                    </button>
                  </div>
                ) : (
                  <div className="hn-list">
                    {Object.entries(savedHandovers)
                      .sort(([dateA], [dateB]) => new Date(dateB) - new Date(dateA))
                      .map(([date, notes]) => {
                        const dateObj = new Date(date);
                        const isToday = dateObj.toDateString() === new Date().toDateString();
                        const dayName = dateObj.toLocaleDateString('en-US', { weekday: 'long' });
                        return (
                          <article key={date} className={`hn-card${isToday ? ' hn-card--today' : ''}`}>
                            <div className="hn-card-head">
                              <div className="hn-card-date-group">
                                <span className="hn-date-pill">
                                  {dateObj.toLocaleDateString('en-US', {
                                    month: 'short',
                                    day: 'numeric',
                                    year: 'numeric'
                                  })}
                                </span>
                                {isToday && <span className="hn-today-badge">Today</span>}
                                <span className="hn-day-name">{dayName}</span>
                              </div>
                              <div className="hn-card-actions">
                                <button
                                  type="button"
                                  className="hn-icon-btn hn-edit-btn"
                                  onClick={() => {
                                    setHandoverDate(date);
                                    setShowHandoverFullscreen(false);
                                    setShowHandoverModal(true);
                                  }}
                                  title="Edit note"
                                >
                                  <span className="material-symbols-outlined">edit</span>
                                </button>
                                <button
                                  type="button"
                                  className="hn-icon-btn hn-delete-btn"
                                  onClick={() => deleteHandoverNotes(date)}
                                  title="Delete note"
                                >
                                  <span className="material-symbols-outlined">delete</span>
                                </button>
                              </div>
                            </div>
                            <p className="hn-note-text">
                              {notes.length > 150 ? `${notes.substring(0, 150)}…` : notes}
                            </p>
                          </article>
                        );
                      })}
                  </div>
                )}
              </div>
            </div>

            <div className="handover-fullscreen-footer">
              <div className="handover-bulk-actions">
                {Object.keys(savedHandovers).length > 0 && (
                  <>
                    <button
                      className="handover-export-btn"
                      onClick={() => {
                        const handoverText = Object.entries(savedHandovers)
                          .sort(([dateA], [dateB]) => new Date(dateB) - new Date(dateA))
                          .map(([date, notes]) => {
                            const dateObj = new Date(date);
                            const formattedDate = dateObj.toLocaleDateString('en-US', {
                              weekday: 'long',
                              year: 'numeric',
                              month: 'long',
                              day: 'numeric'
                            });
                            return `${formattedDate}\n${'='.repeat(formattedDate.length)}\n${notes}\n\n`;
                          }).join('');
                        const blob = new Blob([handoverText], { type: 'text/plain' });
                        const url = URL.createObjectURL(blob);
                        const a = document.createElement('a');
                        a.href = url;
                        a.download = `handover-notes-${new Date().toISOString().split('T')[0]}.txt`;
                        document.body.appendChild(a);
                        a.click();
                        document.body.removeChild(a);
                        URL.revokeObjectURL(url);
                      }}
                    >
                      <span className="material-symbols-outlined">download</span>
                      Export All
                    </button>
                    <button
                      className="handover-bulk-delete-btn"
                      onClick={deleteAllHandoverNotes}
                    >
                      <span className="material-symbols-outlined">delete_sweep</span>
                      Clear All
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Breakfast Time Modal */}
      {showBreakfastModal && (
        <div className="info-modal-overlay" onClick={() => setShowBreakfastModal(false)}>
          <div className="breakfast-modal-box" onClick={(e) => e.stopPropagation()}>
            <h3>Edit Breakfast Times</h3>
            <div className="breakfast-modal-content">
              <div className="breakfast-modal-inputs">
                <div className="breakfast-input-group">
                  <label>Start Time:</label>
                  <input
                    type="time"
                    value={breakfastTimes.start}
                    onChange={(e) => setBreakfastTimes({...breakfastTimes, start: e.target.value})}
                    className="breakfast-modal-input"
                  />
                </div>
                <div className="breakfast-input-group">
                  <label>End Time:</label>
                  <input
                    type="time"
                    value={breakfastTimes.end}
                    onChange={(e) => setBreakfastTimes({...breakfastTimes, end: e.target.value})}
                    className="breakfast-modal-input"
                  />
                </div>
              </div>
              <div className="breakfast-modal-buttons">
                <button 
                  className="breakfast-modal-save-btn"
                  onClick={saveBreakfastTimes}
                >
                  Save Times
                </button>
                <button 
                  className="breakfast-modal-cancel-btn"
                  onClick={cancelBreakfastEdit}
                >
                  Cancel
                </button>
              </div>
            </div>
            <button 
              className="info-modal-close"
              onClick={() => setShowBreakfastModal(false)}
            >
              ×
            </button>
          </div>
        </div>
      )}

      {/* Celebration Modal for Completed Shift */}
      {showCelebrationModal && (
        <div className="celebration-modal-overlay" onClick={() => setShowCelebrationModal(false)}>
          <div className="celebration-modal-box" onClick={(e) => e.stopPropagation()}>
            <div className="celebration-content">
              <div className="celebration-emoji-burst">
                🎉 🎊 ✨ 🌟 🎉 🎊 ✨ 🌟
              </div>
              <h2 className="celebration-title">
                🎉 SHIFT COMPLETED! 🎉
              </h2>
              <div className="celebration-message">
                <p className="celebration-main-text">
                  Fantastic work, <strong>{initials}</strong>! 
                </p>
                <p className="celebration-sub-text">
                  You've successfully completed all <strong>{tasks.length}</strong> tasks for the <strong>{shift}</strong> shift!
                </p>
              </div>
              
              <div className="celebration-stats">
                <div className="celebration-stat-item">
                  <span className="celebration-stat-number">{tasks.length}</span>
                  <span className="celebration-stat-label">Tasks Completed</span>
                </div>
                <div className="celebration-stat-item">
                  <span className="celebration-stat-number">100%</span>
                  <span className="celebration-stat-label">Success Rate</span>
                </div>
                <div className="celebration-stat-item">
                  <span className="celebration-stat-number">⭐</span>
                  <span className="celebration-stat-label">Excellence</span>
                </div>
              </div>

              <div className="celebration-achievement">
                <div className="celebration-badge">
                  <div className="celebration-badge-icon">🏆</div>
                  <div className="celebration-badge-text">
                    <span className="celebration-badge-title">{shift} Shift Champion</span>
                    <span className="celebration-badge-subtitle">All tasks completed flawlessly</span>
                  </div>
                </div>
              </div>

              <div className="celebration-quotes">
                <p className="celebration-quote">
                  {shift === 'Night' && '"The night team keeps the hotel running smoothly while the world sleeps."'}
                  {shift === 'Morning' && '"Every great day starts with a dedicated morning team."'}
                  {shift === 'Evening' && '"The evening team ensures every guest feels welcomed and cared for."'}
                </p>
              </div>

              <div className="celebration-actions">
                <button 
                  className="celebration-continue-btn"
                  onClick={() => setShowCelebrationModal(false)}
                >
                  🌟 Keep Up The Great Work! 🌟
                </button>
              </div>

              <div className="celebration-footer">
                <p>Thanks for your dedication to excellent guest service! 🏨</p>
              </div>
            </div>
            
            <button 
              className="celebration-modal-close"
              onClick={() => setShowCelebrationModal(false)}
            >
              ×
            </button>
          </div>
        </div>
      )}

      {/* Welcome Popup — config-driven via Admin Panel → Welcome Popup section */}
      {initialsSubmitted && wpShouldShow && (
        <WelcomePopupDisplay config={wpConfig} onDismiss={wpDismiss} />
      )}
      <div className="frotask-fab-stack">
        <FloatingMapButton />
        <FloatingHskWidget currentUser={currentUser} userProfile={userProfile} />
      </div>

      {/* Announcement overlay — renders above all content, below admin panel */}
      <AnnouncementOverlay
        announcements={annToShow}
        onDismiss={annDismiss}
        onAcknowledge={annAck}
      />

      {/* Admin Panel (admin only) */}
      {showAdmin && isAdmin && <AdminPanel onClose={() => setShowAdmin(false)} />}
    </div>
  );
}

export default App;