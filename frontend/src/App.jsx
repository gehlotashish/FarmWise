import { lazy, Suspense } from "react";
import {
  BrowserRouter,
  Routes,
  Route,
  Navigate,
} from "react-router-dom";

import Layout from "./components/Layout";
import ProtectedRoute from "./components/ProtectedRoute";
import ErrorBoundary from "./components/ErrorBoundary";

import Login from "./pages/auth/Login";
import OTP from "./pages/auth/OTP";
import Onboarding from "./pages/auth/Onboarding";

const Home = lazy(() => import("./pages/Home"));
const MyCrops = lazy(() => import("./pages/MyCrops"));
const CropCalendar = lazy(() => import("./pages/CropCalendar"));
const ProfitPlan = lazy(() => import("./pages/ProfitPlan"));
const AIAssistant = lazy(() => import("./pages/AIAssistant"));
const CropDoctor = lazy(() => import("./pages/CropDoctor"));
const MyFields = lazy(() => import("./pages/MyFields"));
const MandiPrices = lazy(() => import("./pages/MandiPrices"));
const Settings = lazy(() => import("./pages/Settings"));
const Help = lazy(() => import("./pages/Help"));
const Schemes = lazy(() => import("./pages/Schemes"));

function PageLoading() {
  return (
    <div className="page-loading" role="status" aria-live="polite">
      <div className="page-loading-mark">🌱</div>
      <p>FarmWise लोड हो रहा है...</p>
    </div>
  );
}

function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/otp" element={<OTP />} />

        {/* Protected Onboarding Routes (redirect to / if already completed) */}
        <Route
          path="/onboarding"
          element={
            <ProtectedRoute key="onboarding" mode="onboarding">
              <Onboarding />
            </ProtectedRoute>
          }
        />
        <Route
          path="/profile"
          element={
            <ProtectedRoute key="onboarding" mode="onboarding">
              <Onboarding />
            </ProtectedRoute>
          }
        />
        <Route
          path="/crop-preferences"
          element={
            <ProtectedRoute key="onboarding" mode="onboarding">
              <Navigate to="/profile" replace />
            </ProtectedRoute>
          }
        />
        <Route
          path="/fields-setup"
          element={
            <ProtectedRoute key="onboarding" mode="onboarding">
              <Navigate to="/profile" replace />
            </ProtectedRoute>
          }
        />
        <Route
          path="/current-crop"
          element={
            <ProtectedRoute key="onboarding" mode="onboarding">
              <Navigate to="/profile" replace />
            </ProtectedRoute>
          }
        />

        {/* Protected Dashboard & Sidebar Routes (redirect to /profile if onboarding incomplete) */}
        <Route
          path="*"
          element={
            <ProtectedRoute key="dashboard" mode="dashboard">
              <Layout>
                <ErrorBoundary>
                  <Suspense fallback={<PageLoading />}>
                    <Routes>
                      <Route path="/" element={<Home />} />
                      <Route path="/crops" element={<MyCrops />} />
                      <Route path="/calendar" element={<CropCalendar />} />
                      <Route path="/profit" element={<ProfitPlan />} />
                      <Route path="/ai" element={<AIAssistant />} />
                      <Route path="/crop-doctor" element={<CropDoctor />} />
                      <Route path="/fields" element={<MyFields />} />
                      <Route path="/mandi" element={<MandiPrices />} />
                      <Route path="/settings" element={<Settings />} />
                      <Route path="/schemes" element={<Schemes />} />
                      <Route path="/help" element={<Help />} />
                    </Routes>
                  </Suspense>
                </ErrorBoundary>
              </Layout>
            </ProtectedRoute>
          }
        />
      </Routes>
    </BrowserRouter>
  );
}

export default App;
