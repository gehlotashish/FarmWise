import {
  Home,
  Sprout,
  MapPin,
  CalendarDays,
  ChartNoAxesCombined,
  Store,
  Bot,
  Stethoscope,
  Landmark,
  Settings,
  X,
} from "lucide-react";

import { NavLink } from "react-router-dom";
import farmwiseLogo from "../assets/farmwise-logo.svg";

import "./Sidebar.css";

function Sidebar({ isOpen = false, onClose }) {
  const menu = [
    {
      icon: Home,
      label: "Home",
      path: "/",
    },
    {
      icon: Sprout,
      label: "मेरी फसल",
      path: "/crops",
    },
    {
      icon: MapPin,
      label: "मेरे खेत",
      path: "/fields",
    },
    {
      icon: CalendarDays,
      label: "फसल कैलेंडर",
      path: "/calendar",
    },
    {
      icon: ChartNoAxesCombined,
      label: "लाभ योजना",
      path: "/profit",
    },
    {
      icon: Store,
      label: "मंडी भाव",
      path: "/mandi",
    },
    {
      icon: Bot,
      label: "AI सहायक",
      path: "/ai",
    },
    {
      icon: Stethoscope,
      label: "AI फसल डॉक्टर",
      path: "/crop-doctor",
    },
  ];

  const bottomMenu = [
    {
      icon: Landmark,
      label: "सरकारी योजनाएँ",
      path: "/schemes",
    },
    {
      icon: Settings,
      label: "सेटिंग्स",
      path: "/settings",
    },
  ];

  const handleSidebarClose = () => {
    if (onClose) onClose();
  };

  return (
    <>
      <aside
        className={`sidebar ${isOpen ? "active" : ""}`}
        aria-label="मुख्य नेविगेशन"
      >
        <div className="sidebar-content">
          {/* Branding */}
          <div className="logo">
            <div className="logo-mark">
              <img src={farmwiseLogo} alt="FarmWise" className="logo-mark-img" />
            </div>

            <div className="logo-text">
              <h2>FarmWise</h2>
              <span>Smart Farming for Better Harvest</span>
            </div>

            <button
              type="button"
              className="sidebar-close-btn"
              onClick={handleSidebarClose}
              aria-label="मेनू बंद करें"
            >
              <X size={20} />
            </button>
          </div>

          {/* Main Navigation */}
          <nav>
            {menu.map(({ icon: Icon, label, path }) => (
              <NavLink
                key={path}
                to={path}
                end={path === "/"}
                onClick={handleSidebarClose}
              >
                <Icon size={20} />
                <span>{label}</span>
              </NavLink>
            ))}
          </nav>

          {/* Bottom Navigation */}
          <div className="sidebar-bottom">
            {bottomMenu.map(({ icon: Icon, label, path }) => (
              <NavLink
                key={path}
                to={path}
                onClick={handleSidebarClose}
              >
                <Icon size={20} />
                <span>{label}</span>
              </NavLink>
            ))}
          </div>
        </div>
      </aside>

      {/* Mobile Sidebar Overlay */}
      <div
        className={`sidebar-overlay ${isOpen ? "active" : ""}`}
        onClick={handleSidebarClose}
        aria-hidden="true"
      />
    </>
  );
}

export default Sidebar;
