import {
  Bell,
  UserCircle,
  LogOut,
  HelpCircle,
  Menu,
  CalendarDays,
  Store,
  CloudRain,
  Settings,
  AlertTriangle,
  MapPin,
  ChevronRight,
  Home as HomeIcon,
  RotateCcw,
} from "lucide-react";
import { useState, useRef, useEffect, useCallback, useMemo } from "react";
import "./Header.css";
import { logout, getUserData, updateUserData } from "../utils/userData";
import { useLocation, useNavigate } from "react-router-dom";
import {
  getCurrentFarmerId,
  getCropsByFarmerId,
  getFieldsByFarmerId,
  getCompletedTasks,
  getSettings,
  resetDemoData,
} from "../services/api";
import { getAllTaskConfigs } from "../services/taskConfigService";
import { getCurrentWeather } from "../services/weatherService";

const ROUTE_TITLES = {
  "/": "डैशबोर्ड",
  "/crops": "मेरी फसल",
  "/fields": "मेरे खेत",
  "/calendar": "फसल कैलेंडर",
  "/profit": "लाभ योजना",
  "/mandi": "मंडी भाव",
  "/ai": "AI सहायक",
  "/crop-doctor": "AI फसल डॉक्टर",
  "/schemes": "सरकारी योजनाएँ",
  "/settings": "सेटिंग्स",
  "/help": "सहायता केंद्र",
};

const getTimeGreeting = (hour) => {
  if (hour >= 4 && hour < 12) return "सुप्रभात";
  if (hour >= 16 && hour < 21) return "शुभ संध्या";
  return "नमस्ते";
};

const getTodayHindiLabel = () => {
  try {
    return new Intl.DateTimeFormat("hi-IN", {
      weekday: "short",
      day: "numeric",
      month: "short",
    }).format(new Date());
  } catch {
    return "";
  }
};

const getInitials = (name) => {
  const parts = String(name || "").trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
};

const getCropAgeDays = (sowingDate) => {
  if (!sowingDate) return null;
  const [y, m, d] = String(sowingDate).slice(0, 10).split("-").map(Number);
  const start = new Date(y, m - 1, d);
  if (!y || !m || !d || Number.isNaN(start.getTime())) return null;
  const today = new Date();
  start.setHours(0, 0, 0, 0);
  today.setHours(0, 0, 0, 0);
  return Math.floor((today.getTime() - start.getTime()) / 86400000);
};

function Header({ onMenuClick }) {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const userData = getUserData();
  const farmerId = getCurrentFarmerId();
  const rawName = String(userData?.profile?.name ?? "").trim();
  const displayName = rawName ? `${rawName} जी` : "किसान जी";
  const isDemoAccount = Boolean(userData?.isDemo || userData?.profile?.email === "demo@farmwise.in");
  const initials = getInitials(rawName);
  const isHome = pathname === "/";
  const currentSection = ROUTE_TITLES[pathname] || "फार्म पोर्टल";
  const greetingWord = useMemo(() => getTimeGreeting(new Date().getHours()), []);
  const todayLabel = useMemo(() => getTodayHindiLabel(), []);

  const profileLocation = useMemo(
    () =>
      [userData?.profile?.district, userData?.profile?.state].filter(Boolean).join(", ") ||
      userData?.profile?.location?.trim() ||
      "",
    [userData?.profile?.district, userData?.profile?.state, userData?.profile?.location]
  );

  const [locationLabel, setLocationLabel] = useState(profileLocation);
  const [showNotifications, setShowNotifications] = useState(false);
  const [showProfileMenu, setShowProfileMenu] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const [notifLoading, setNotifLoading] = useState(false);
  const [notifError, setNotifError] = useState("");
  const [hasUnread, setHasUnread] = useState(false);
  const [resettingDemo, setResettingDemo] = useState(false);

  const notificationRef = useRef(null);
  const profileRef = useRef(null);

  const loadNotifications = useCallback(async () => {
    if (!farmerId) {
      setNotifications([]);
      setHasUnread(false);
      return;
    }

    setNotifLoading(true);
    setNotifError("");
    try {
      const [cropsRes, fieldsRes, taskConfigs, completedRes, settingsRes] = await Promise.all([
        getCropsByFarmerId(farmerId),
        getFieldsByFarmerId(farmerId),
        getAllTaskConfigs().catch(() => ({})),
        getCompletedTasks().catch(() => ({ data: [] })),
        getSettings().catch(() => null),
      ]);

      const crops = cropsRes?.data || [];
      const fields = fieldsRes?.data || [];
      const completed = completedRes?.data || [];
      const notifPrefs = settingsRes?.data?.notifications || {};
      const activeCrops = crops.filter((c) => c.status === "active");

      const items = [];

      // 1. Live uncompleted upcoming/overdue task reminders
      if (notifPrefs.cropCalendarReminders !== false) {
        for (const crop of activeCrops) {
          const age = getCropAgeDays(crop.sowingDate);
          if (age === null || age < 0) continue;
          const cfg = taskConfigs[crop.crop] || taskConfigs.default;
          if (!cfg) continue;

          for (const list of Object.values(cfg)) {
            for (const task of list || []) {
              const isDone = completed.some(
                (ct) => String(ct.cropId) === String(crop._id) && String(ct.taskId) === String(task.id)
              );
              if (isDone) continue;

              const isDueNow = age >= task.startDay && age <= task.endDay;
              const isUpcomingSoon = task.startDay > age && task.startDay - age <= 3;

              if (isDueNow || isUpcomingSoon) {
                items.push({
                  id: `task-${crop._id}-${task.id}`,
                  icon: isDueNow ? AlertTriangle : CalendarDays,
                  title: `${task.title} (${crop.crop})`,
                  subtitle: isDueNow ? "आज करने योग्य कार्य" : `${task.startDay - age} दिन में निर्धारित`,
                  route: "/calendar",
                });
              }
            }
          }
        }
      }

      // 2. Live weather alert for farmer's field/profile location
      const locationStr =
        fields[0]?.location?.trim() ||
        profileLocation;

      if (locationStr) {
        setLocationLabel(locationStr);
      }

      if (locationStr && notifPrefs.weatherAlerts !== false) {
        try {
          const weather = await getCurrentWeather(locationStr);
          if (weather) {
            if (weather.rainChance >= 60) {
              items.unshift({
                id: "weather-rain",
                icon: CloudRain,
                title: `${locationStr}: बारिश की संभावना (${weather.rainChance}%)`,
                subtitle: "सिंचाई व छिड़काव की योजना मौसम के अनुसार समायोजित करें",
                route: "/ai",
              });
            } else if (weather.temperature >= 40) {
              items.unshift({
                id: "weather-heat",
                icon: AlertTriangle,
                title: `${locationStr}: तेज़ तापमान (${weather.temperature}°C)`,
                subtitle: "फसल में हल्की सिंचाई व नमी की जाँच करें",
                route: "/ai",
              });
            }
          }
        } catch {
          // Ignore optional weather failure inside notification bell
        }
      }

      // 3. Mandi price link for farmer's primary crop
      if (activeCrops.length > 0 && notifPrefs.mandiPriceAlerts !== false) {
        items.push({
          id: "mandi-primary",
          icon: Store,
          title: `${activeCrops[0].crop} का आज का मंडी भाव देखें`,
          subtitle: "AGMARKNET से ताज़ा मंडी दरें जाँचें",
          route: "/mandi",
        });
      }

      const finalItems = items.slice(0, 5);
      setNotifications(finalItems);
      setHasUnread(finalItems.length > 0);
    } catch (err) {
      setNotifError(err.message || "सूचनाएँ लोड नहीं हो सकीं।");
    } finally {
      setNotifLoading(false);
    }
  }, [farmerId, profileLocation]);

  useEffect(() => {
    const timer = setTimeout(() => {
      loadNotifications();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadNotifications]);

  useEffect(() => {
    function handleClickOutside(e) {
      if (notificationRef.current && !notificationRef.current.contains(e.target)) {
        setShowNotifications(false);
      }
      if (profileRef.current && !profileRef.current.contains(e.target)) {
        setShowProfileMenu(false);
      }
    }
    function handleKeyDown(e) {
      if (e.key === "Escape") {
        setShowNotifications(false);
        setShowProfileMenu(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, []);

  const handleToggleNotifications = () => {
    setShowNotifications((prev) => !prev);
    setShowProfileMenu(false);
    setHasUnread(false);
  };

  const handleToggleProfileMenu = () => {
    setShowProfileMenu((prev) => !prev);
    setShowNotifications(false);
  };

  const handleLogout = () => {
    logout();
    navigate("/login", { replace: true });
  };

  const handleResetDemo = async () => {
    if (resettingDemo) return;
    setResettingDemo(true);
    try {
      const response = await resetDemoData();
      if (response?.profile) {
        updateUserData({
          email: response.profile.email || "demo@farmwise.in",
          farmerId: response.farmerId,
          profile: response.profile,
          hasExistingData: true,
          isDemo: true,
        });
      }
      setShowProfileMenu(false);
      window.location.reload();
    } catch {
      setShowProfileMenu(false);
    } finally {
      setResettingDemo(false);
    }
  };

  return (
    <header className={`top-header ${isHome ? "" : "top-header-compact"}`}>
      <div className="header-left">
        <button
          type="button"
          className="mobile-menu-btn"
          onClick={onMenuClick}
          aria-label="मेनू खोलें"
        >
          <Menu size={22} />
        </button>

        {isHome ? (
          <div className="greeting">
            <h1>
              <span className="greeting-salutation">{greetingWord},</span>{" "}
              <span className="greeting-name">{displayName}</span>{" "}
              <span className="greeting-wave" aria-hidden="true">👋</span>
            </h1>
            <div className="greeting-meta">
              <p className="greeting-subtitle">आपके खेत, फसल और मंडी की ताज़ा जानकारी</p>
              <div className="greeting-chips">
                {todayLabel && (
                  <span className="header-meta-chip">
                    <CalendarDays size={13} />
                    <span>{todayLabel}</span>
                  </span>
                )}
                {locationLabel && (
                  <span className="header-meta-chip">
                    <MapPin size={13} />
                    <span>{locationLabel}</span>
                  </span>
                )}
                {isDemoAccount && (
                  <span className="header-meta-chip header-demo-badge">
                    Demo Preview
                  </span>
                )}
              </div>
            </div>
          </div>
        ) : (
          <nav className="header-breadcrumb" aria-label="पेज नेविगेशन">
            <button
              type="button"
              className="breadcrumb-home-btn"
              onClick={() => navigate("/")}
            >
              <HomeIcon size={14} />
              <span>डैशबोर्ड</span>
            </button>
            <ChevronRight size={14} className="breadcrumb-sep" aria-hidden="true" />
            <span className="breadcrumb-current">{currentSection}</span>
            {locationLabel && (
              <span className="header-meta-chip header-meta-chip-compact">
                <MapPin size={12} />
                <span>{locationLabel}</span>
              </span>
            )}
            {isDemoAccount && (
              <span className="header-meta-chip header-demo-badge">
                Demo Preview
              </span>
            )}
          </nav>
        )}
      </div>

      <div className="header-right">
        <div className="notification-wrapper" ref={notificationRef}>
          <button
            type="button"
            className="header-icon-btn"
            onClick={handleToggleNotifications}
            aria-label="सूचनाएँ"
            aria-expanded={showNotifications}
            title="सूचनाएँ"
          >
            <Bell size={21} strokeWidth={1.9} />
            {hasUnread && <span className="notification-dot" />}
          </button>

          {showNotifications && (
            <div className="header-dropdown notification-dropdown" role="menu">
              <div className="dropdown-header">
                <strong>सूचनाएँ और रिमाइंडर</strong>
                <span>{notifications.length > 0 ? `${notifications.length} अपडेट` : "आज"}</span>
              </div>

              {notifLoading ? (
                <div className="dropdown-status">सूचनाएँ लोड हो रही हैं...</div>
              ) : notifError ? (
                <div className="dropdown-status error">
                  <span>{notifError}</span>
                  <button type="button" className="dropdown-retry-btn" onClick={loadNotifications}>
                    पुनः प्रयास करें
                  </button>
                </div>
              ) : notifications.length === 0 ? (
                <div className="dropdown-status">
                  अभी कोई लंबित चेतावनी नहीं है।
                </div>
              ) : (
                notifications.map(({ id, icon: Icon, title, subtitle, route }) => (
                  <button
                    type="button"
                    key={id}
                    className="dropdown-item"
                    onClick={() => {
                      setShowNotifications(false);
                      navigate(route);
                    }}
                  >
                    <span className="dropdown-item-icon">
                      <Icon size={17} />
                    </span>
                    <div className="dropdown-item-text">
                      <strong>{title}</strong>
                      <span>{subtitle}</span>
                    </div>
                  </button>
                ))
              )}
            </div>
          )}
        </div>

        <button
          type="button"
          className="header-icon-btn"
          onClick={() => navigate("/help")}
          aria-label="सहायता"
          title="सहायता केंद्र"
        >
          <HelpCircle size={21} strokeWidth={1.9} />
        </button>

        <div className="profile-wrapper" ref={profileRef}>
          <button
            type="button"
            className="header-profile-pill"
            onClick={handleToggleProfileMenu}
            aria-label="प्रोफ़ाइल मेनू"
            aria-expanded={showProfileMenu}
            title={displayName}
          >
            <span className="header-avatar-badge">
              {initials ? initials : <UserCircle size={20} strokeWidth={1.8} />}
            </span>
            <span className="header-profile-name">{displayName}</span>
          </button>

          {showProfileMenu && (
            <div className="header-dropdown profile-dropdown" role="menu">
              <div className="dropdown-header">
                <strong>{displayName}</strong>
                <span>{isDemoAccount ? "Demo किसान खाता" : "किसान खाता"}</span>
              </div>
              <button
                type="button"
                className="dropdown-item"
                onClick={() => {
                  setShowProfileMenu(false);
                  navigate("/settings");
                }}
              >
                <span className="dropdown-item-icon">
                  <Settings size={17} />
                </span>
                <div className="dropdown-item-text">
                  <strong>प्रोफ़ाइल और सेटिंग्स</strong>
                  <span>खाता व भाषा बदलें</span>
                </div>
              </button>
              {isDemoAccount && (
                <button
                  type="button"
                  className="dropdown-item"
                  onClick={handleResetDemo}
                  disabled={resettingDemo}
                >
                  <span className="dropdown-item-icon">
                    <RotateCcw size={17} />
                  </span>
                  <div className="dropdown-item-text">
                    <strong>{resettingDemo ? "रीसेट हो रहा है..." : "Demo डेटा रीसेट करें"}</strong>
                    <span>डिफ़ॉल्ट खेत व फसलें वापस लाएँ</span>
                  </div>
                </button>
              )}
              <button
                type="button"
                className="dropdown-item danger"
                onClick={handleLogout}
              >
                <span className="dropdown-item-icon danger">
                  <LogOut size={17} />
                </span>
                <div className="dropdown-item-text">
                  <strong>लॉगआउट</strong>
                  <span>खाते से बाहर निकलें</span>
                </div>
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}

export default Header;
