import { useState, useEffect } from "react";
import Sidebar from "./Sidebar";
import Header from "./Header";
import GlobalVoiceAssistant from "./GlobalVoiceAssistant";

function Layout({ children }) {
  const [sidebarOpen, setSidebarOpen] = useState(false);

  useEffect(() => {
    if (!sidebarOpen) return;
    const handleKeyDown = (e) => {
      if (e.key === "Escape") setSidebarOpen(false);
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [sidebarOpen]);

  return (
    <div className="app">
      <Sidebar isOpen={sidebarOpen} onClose={() => setSidebarOpen(false)} />

      <main className="main-content">
        <Header onMenuClick={() => setSidebarOpen((open) => !open)} />

        {children}
      </main>

      <GlobalVoiceAssistant />
    </div>
  );
}

export default Layout;
