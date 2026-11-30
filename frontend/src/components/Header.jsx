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
} from "lucide-react";
import { useState, useRef, useEffect, useCallback } from "react";
import "./Header.css";
import { logout, getUserData } from "../utils/userData";
import { useNavigate } from "react-router-dom";
import {
  getCurrentFarmerId,
  getCropsByFarmerId,
  getFieldsByFarmerId,
  getCompletedTasks,
  getSettings,
} from "../services/api";
import { getAllTaskConfigs } from "../services/taskConfigService";
import { getCurrentWeather } from "../services/weatherService";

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
  const userData = getUserData();
  const farmerId = getCurrentFarmerId();
  const rawName = userData?.profile?.name ?? "";
  const displayName = rawName ? `${rawName.trim()} जी` : "किसान जी";

  const [showNotifications, setShowNotifications] = useState(false);
  const [showProfileMenu, setShowProfileMenu] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const [notifLoading, setNotifLoading] = useState(false);
  const [notifError, setNotifError] = useState("");
  const [hasUnread, setHasUnread] = useState(false);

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
        [userData?.profile?.district, userData?.profile?.state].filter(Boolean).join(", ") ||
        userData?.profile?.location?.trim() ||
        "";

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
  }, [farmerId, userData?.profile?.district, userData?.profile?.state, userData?.profile?.location]);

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

  return (
    <header className="top-header">
      <div className="header-left">
        <button
          type="button"
          className="mobile-menu-btn"
          onClick={onMenuClick}
          aria-label="मेनू खोलें"
        >
          <Menu size={22} />
        </button>

        <div className="greeting">
          <h1>नमस्ते, {displayName} 👋</h1>
          <p>आपके खेत और फसल की पूरी जानकारी यहाँ उपलब्ध है</p>
        </div>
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
            className="header-icon-btn header-profile-avatar"
            onClick={handleToggleProfileMenu}
            aria-label="प्रोफ़ाइल मेनू"
            aria-expanded={showProfileMenu}
            title={displayName}
          >
            <UserCircle size={24} strokeWidth={1.8} />
          </button>

          {showProfileMenu && (
            <div className="header-dropdown profile-dropdown" role="menu">
              <div className="dropdown-header">
                <strong>{displayName}</strong>
                <span>किसान खाता</span>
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
