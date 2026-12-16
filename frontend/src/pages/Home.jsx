import "./Home.css";
import { useLocation, useNavigate } from "react-router-dom";
import { useState, useEffect, useRef, useMemo, useCallback } from "react";
import { PlusCircle, Camera, Calculator, Landmark } from "lucide-react";
import { getUserData } from "../utils/userData";
import {
  getCropsByFarmerId,
  getCurrentFarmerId,
  getFieldsByFarmerId,
  isTokenExpired,
  getMandiPrices,
  getCompletedTasks,
  markTaskCompleted,
  markTaskIncomplete,
  getSettings,
} from "../services/api";
import { normalizeAreaUnit } from "../utils/areaUnits";
import { normalizeMandiDistrictName, normalizeMandiStateName } from "../utils/mandiFilters";
import { getAllCropConfigs } from "../services/cropConfigService";
import { getAllTaskConfigs, getDefaultTaskConfig } from "../services/taskConfigService";
import { getCurrentWeather, getWeatherForecast } from "../services/weatherService";
import { ErrorState } from "../components/ui";
import TopHeroSection from "../components/dashboard/TopHeroSection";
import StatCards from "../components/dashboard/StatCards";
import CropOverviewCard from "../components/dashboard/CropOverviewCard";
import UpcomingTasksCard from "../components/dashboard/UpcomingTasksCard";
import ForecastAndAICard from "../components/dashboard/ForecastAndAICard";

const CROP_MANDI_ALIASES = {
  "लहसुन": ["garlic", "lahsun", "लहसुन"],
  "गेहूँ": ["wheat", "gehu", "गेहूँ", "गेहूं"],
  "चना": ["gram", "chana", "bengal gram", "चना"],
  "सोयाबीन": ["soybean", "soyabean", "soya", "सोयाबीन"],
  "सरसों": ["mustard", "sarson", "सरसों"],
  "धान": ["paddy", "rice", "dhan", "धान"],
  "मक्का": ["maize", "corn", "makka", "मक्का"],
  "प्याज": ["onion", "pyaz", "प्याज"],
};

const parseLocalDate = (dateString) => {
  if (!dateString) return null;
  const [year, month, day] = String(dateString).slice(0, 10).split("-").map(Number);
  const parsed = new Date(year, month - 1, day);
  if (
    !year ||
    !month ||
    !day ||
    Number.isNaN(parsed.getTime()) ||
    parsed.getFullYear() !== year ||
    parsed.getMonth() !== month - 1 ||
    parsed.getDate() !== day
  ) {
    return null;
  }
  return parsed;
};

const getCropAge = (sowingDate) => {
  const sowing = parseLocalDate(sowingDate);
  if (!sowing) return null;
  const today = new Date();
  sowing.setHours(0, 0, 0, 0);
  today.setHours(0, 0, 0, 0);
  return Math.floor((today.getTime() - sowing.getTime()) / 86400000);
};

const formatDateHi = (dateString) => {
  const date = parseLocalDate(dateString) || (dateString ? new Date(dateString) : null);
  if (!date || Number.isNaN(date.getTime())) return "—";
  return date.toLocaleDateString("hi-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
};

const formatShortDateHi = (date) => {
  if (!date || Number.isNaN(date.getTime())) return "—";
  return date.toLocaleDateString("hi-IN", {
    day: "2-digit",
    month: "short",
  });
};

function Home() {
  const navigate = useNavigate();
  const location = useLocation();
  const userData = getUserData();
  const tokenExpired = isTokenExpired();
  const farmerId = getCurrentFarmerId();

  const [fields, setFields] = useState([]);
  const [crops, setCrops] = useState([]);
  const [dataLoading, setDataLoading] = useState(true);
  const [dataError, setDataError] = useState("");
  const [completedTasks, setCompletedTasks] = useState([]);
  const [completedTasksLoading, setCompletedTasksLoading] = useState(true);
  const [completedTasksError, setCompletedTasksError] = useState("");
  const [savingTasks, setSavingTasks] = useState({});
  const [failedTaskToggle, setFailedTaskToggle] = useState(null);
  const [areaUnit, setAreaUnit] = useState("acre");

  const [cropConfigs, setCropConfigs] = useState({});
  const [taskConfigs, setTaskConfigs] = useState({});

  const [weatherData, setWeatherData] = useState(null);
  const [forecastDays, setForecastDays] = useState([]);
  const weatherDataRef = useRef(null);
  const [weatherLoading, setWeatherLoading] = useState(true);
  const [weatherError, setWeatherError] = useState(null);

  const [mandiPrices, setMandiPrices] = useState([]);
  const [mandiLoading, setMandiLoading] = useState(true);
  const [mandiError, setMandiError] = useState("");

  // Derived farm metrics from live user data
  const totalLandArea = useMemo(
    () => fields.reduce((total, field) => total + Number(field.area || 0), 0),
    [fields]
  );

  const activeCrops = useMemo(
    () => crops.filter((crop) => crop.status === "active"),
    [crops]
  );

  const orderedActiveCrops = useMemo(() => {
    const preferredId = userData?.currentCropId ? String(userData.currentCropId) : null;
    if (!preferredId) return activeCrops;
    return [...activeCrops].sort((a, b) => {
      if (String(a._id) === preferredId) return -1;
      if (String(b._id) === preferredId) return 1;
      return 0;
    });
  }, [activeCrops, userData?.currentCropId]);

  const currentCrop = orderedActiveCrops[0] || crops[0] || null;
  const currentField = useMemo(() => {
    if (currentCrop) {
      const match = fields.find((f) => String(f._id) === String(currentCrop.fieldId));
      if (match) return match;
    }
    return fields[0] || null;
  }, [currentCrop, fields]);

  const weatherLocation = useMemo(() => {
    if (currentField?.location) return currentField.location.trim();
    const district = userData?.profile?.district?.trim();
    const state = userData?.profile?.state?.trim();
    if (district && state) return `${district}, ${state}`;
    return district || state || userData?.profile?.location?.trim() || "";
  }, [currentField, userData?.profile]);

  const { estimatedYieldQuintal, estimatedProfit } = useMemo(() => {
    return activeCrops.reduce(
      (acc, crop) => {
        const area = Number(crop.area || 0);
        const cfg = cropConfigs[crop.crop] || cropConfigs.default;
        if (!cfg || area <= 0) return acc;
        const yieldPerAcre = Number(cfg.yieldPerAcre || 0);
        const pricePerQuintal = Number(cfg.pricePerQuintal || 0);
        const costPerAcre = Number(cfg.costPerAcre || 0);
        const totalYield = area * yieldPerAcre;
        const revenue = totalYield * pricePerQuintal;
        const cost = area * costPerAcre;
        return {
          estimatedYieldQuintal: acc.estimatedYieldQuintal + totalYield,
          estimatedProfit: acc.estimatedProfit + (revenue - cost),
        };
      },
      { estimatedYieldQuintal: 0, estimatedProfit: 0 }
    );
  }, [activeCrops, cropConfigs]);

  const getCropStage = (cropName, age, configOverride) => {
    const config = configOverride || cropConfigs[cropName] || cropConfigs.default || null;
    if (!config || !config.stages) return "अज्ञात अवस्था";
    const stage = config.stages.find(
      (s) =>
        (s.maxDay !== undefined && age >= s.minDay && age <= s.maxDay) ||
        (s.maxDay === undefined && age >= s.minDay)
    );
    return stage ? stage.stage : "अज्ञात अवस्था";
  };

  const getCropProgress = (cropName, age, configOverride) => {
    if (age === null || age <= 0) return 0;
    const config = configOverride || cropConfigs[cropName] || cropConfigs.default || null;
    if (!config || !config.duration) return 0;
    const expectedDuration = config.duration.average || config.duration.avg || 120;
    const progress = Math.round((age / expectedDuration) * 100);
    return Math.min(100, Math.max(0, progress));
  };

  // Redirect to login if token is expired or missing
  useEffect(() => {
    if (tokenExpired) {
      try {
        localStorage.removeItem("farmwise_token");
        localStorage.removeItem("farmwise_user");
      } catch {
        // Storage may be unavailable
      }
      navigate("/login", { replace: true, state: { from: location } });
    }
  }, [tokenExpired, navigate, location]);

  const fetchCompletedTasksFromApi = useCallback(async () => {
    if (!farmerId) {
      setCompletedTasks([]);
      setCompletedTasksLoading(false);
      return;
    }
    setCompletedTasksLoading(true);
    setCompletedTasksError("");
    try {
      const response = await getCompletedTasks();
      setCompletedTasks(Array.isArray(response?.data) ? response.data : []);
    } catch (err) {
      if (err.status === 401 || (err.message && err.message.toLowerCase().includes("invalid or expired token"))) {
        try {
          localStorage.removeItem("farmwise_token");
          localStorage.removeItem("farmwise_user");
        } catch {
          // Storage may be unavailable
        }
        navigate("/login", { replace: true, state: { from: location } });
        return;
      }
      setCompletedTasksError(err.message || "पूर्ण कार्यों की स्थिति लोड नहीं हो सकी।");
    } finally {
      setCompletedTasksLoading(false);
    }
  }, [farmerId, location, navigate]);

  // Load fields, crops, and completed tasks
  const loadData = useCallback(async () => {
    if (!farmerId) {
      setDataError("आपका किसान प्रोफाइल उपलब्ध नहीं है।");
      setDataLoading(false);
      setCompletedTasksLoading(false);
      return;
    }
    setDataLoading(true);
    setDataError("");
    try {
      const [fieldResponse, cropResponse, settingsResponse] = await Promise.all([
        getFieldsByFarmerId(farmerId),
        getCropsByFarmerId(farmerId),
        getSettings().catch(() => null),
      ]);
      setFields(fieldResponse.data || []);
      setCrops(cropResponse.data || []);
      if (settingsResponse?.success && settingsResponse?.data?.preferences?.areaUnit) {
        setAreaUnit(normalizeAreaUnit(settingsResponse.data.preferences.areaUnit));
      }
      await fetchCompletedTasksFromApi();
    } catch (loadError) {
      if (loadError.status === 401 || (loadError.message && loadError.message.toLowerCase().includes("invalid or expired token"))) {
        try {
          localStorage.removeItem("farmwise_token");
          localStorage.removeItem("farmwise_user");
        } catch {
          // Storage may be unavailable
        }
        navigate("/login", { replace: true, state: { from: location } });
        return;
      }
      setDataError(loadError.message || "खेत और फसल डेटा लोड नहीं हो सका।");
    } finally {
      setDataLoading(false);
    }
  }, [farmerId, location, navigate, fetchCompletedTasksFromApi]);

  useEffect(() => {
    Promise.resolve().then(loadData);
    const onSettingsUpdated = (e) => {
      const nextUnit = e?.detail?.preferences?.areaUnit;
      if (nextUnit) setAreaUnit(normalizeAreaUnit(nextUnit));
    };
    window.addEventListener("farmwise:settings-updated", onSettingsUpdated);
    return () => window.removeEventListener("farmwise:settings-updated", onSettingsUpdated);
  }, [loadData]);

  // Load all crop and task configs from API
  useEffect(() => {
    let active = true;
    const loadConfigs = async () => {
      try {
        const [cropsCfg, tasksCfg] = await Promise.all([
          getAllCropConfigs(),
          getAllTaskConfigs().catch(() => ({})),
        ]);
        if (active) {
          setCropConfigs(cropsCfg || {});
          setTaskConfigs(tasksCfg || {});
        }
      } catch {
        if (active) {
          setCropConfigs({});
          setTaskConfigs({});
        }
      }
    };
    loadConfigs();
    return () => {
      active = false;
    };
  }, []);

  // Fetch current weather and 5-day forecast
  useEffect(() => {
    let isMounted = true;

    const fetchWeather = async () => {
      if (!weatherLocation) {
        if (isMounted) {
          setWeatherLoading(false);
          if (weatherDataRef.current === null) {
            setWeatherData(null);
            setForecastDays([]);
            setWeatherError("Location not available");
          }
        }
        return;
      }

      try {
        if (weatherDataRef.current === null) {
          setWeatherLoading(true);
          setWeatherError(null);
        }

        const [currentWeather, forecast] = await Promise.all([
          getCurrentWeather(weatherLocation),
          getWeatherForecast(weatherLocation, 5).catch(() => null),
        ]);

        if (isMounted) {
          weatherDataRef.current = currentWeather;
          setWeatherData(currentWeather);
          setForecastDays(forecast?.days || []);
          setWeatherLoading(false);
          setWeatherError(null);
        }
      } catch (err) {
        if (isMounted) {
          setWeatherLoading(false);
          if (weatherDataRef.current === null) {
            setWeatherData(null);
            setForecastDays([]);
            setWeatherError(err.message);
          }
        }
      }
    };

    fetchWeather();
    return () => {
      isMounted = false;
    };
  }, [weatherLocation]);

  // Fetch live mandi prices (prioritizing farmer's state/district when set)
  useEffect(() => {
    let isMounted = true;
    const fetchMandiPrices = async () => {
      try {
        setMandiLoading(true);
        setMandiError("");
        const profileState = normalizeMandiStateName(userData?.profile?.state);
        let mandiData = await getMandiPrices(
          profileState ? { state: profileState } : {}
        );
        let list = Array.isArray(mandiData) ? mandiData : mandiData?.data || [];
        if (list.length === 0 && profileState) {
          mandiData = await getMandiPrices({});
          list = Array.isArray(mandiData) ? mandiData : mandiData?.data || [];
        }
        if (isMounted) {
          setMandiPrices(list);
          setMandiLoading(false);
        }
      } catch (err) {
        if (isMounted) {
          setMandiLoading(false);
          setMandiError(err.message || "Unable to fetch mandi prices. Please try again.");
        }
      }
    };
    fetchMandiPrices();
    return () => {
      isMounted = false;
    };
  }, [userData?.profile?.state]);

  // Build ordered slideshow list of distinct crops (prioritizing farmer's active crop/district first)
  const featuredMandiSlides = useMemo(() => {
    const valid = mandiPrices.filter((item) => item && item.crop && Number.isFinite(Number(item.modalPrice)));
    if (!valid.length) return [];
    const districtRaw = userData?.profile?.district || "";
    const district = normalizeMandiDistrictName(districtRaw).toLowerCase() || districtRaw.toLowerCase();
    const cropName = currentCrop?.crop;
    const aliases = cropName ? (CROP_MANDI_ALIASES[cropName] || [cropName.toLowerCase()]) : [];

    const scoreItem = (item) => {
      const inDist = district && (
        String(item.district || "").toLowerCase().includes(district) ||
        String(item.market || "").toLowerCase().includes(district)
      );
      const matchesCrop = aliases.length > 0 && aliases.some((a) => String(item.crop || "").toLowerCase().includes(a));
      if (inDist && matchesCrop) return 4;
      if (matchesCrop) return 3;
      if (inDist) return 2;
      return 1;
    };

    const sorted = [...valid].sort((a, b) => scoreItem(b) - scoreItem(a));
    const seenCrops = new Set();
    const slides = [];
    for (const item of sorted) {
      const cropKey = String(item.crop || "").trim().toLowerCase();
      if (seenCrops.has(cropKey)) continue;
      seenCrops.add(cropKey);
      slides.push(item);
      if (slides.length >= 10) break;
    }
    return slides;
  }, [mandiPrices, currentCrop?.crop, userData?.profile?.district]);

  const featuredMandi = featuredMandiSlides[0] || mandiPrices[0] || null;

  // Build upcoming activities (next 7 days prioritized) from API task configs
  const upcomingActivities = useMemo(() => {
    const completedList = completedTasks;
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const collected = [];
    for (const crop of orderedActiveCrops) {
      const sowing = parseLocalDate(crop.sowingDate);
      const age = getCropAge(crop.sowingDate);
      if (!sowing || age === null || age < 0) continue;
      const cropId = crop._id || crop.id;
      const cfg = taskConfigs[crop.crop] || taskConfigs.default;
      if (!cfg) continue;

      for (const [type, list] of Object.entries(cfg)) {
        for (const task of list || []) {
          const isCompleted = completedList.some(
            (ct) => String(ct.cropId) === String(cropId) && ct.taskId === task.id
          );
          const dueDate = new Date(sowing);
          dueDate.setDate(dueDate.getDate() + Number(task.startDay || 0));
          const diffDays = Math.round((dueDate.getTime() - today.getTime()) / 86400000);
          const inCurrentWindow = age >= task.startDay && age <= task.endDay;
          const inNextSevenDays = diffDays >= 0 && diffDays <= 7;

          if (inCurrentWindow || inNextSevenDays) {
            const priority =
              diffDays <= 2 || inCurrentWindow ? "high" : diffDays <= 4 ? "medium" : "normal";
            collected.push({
              id: `${task.id}-${cropId}`,
              taskId: task.id,
              cropId,
              fieldId: crop.fieldId,
              cropName: crop.crop,
              title: task.title,
              type: task.type || type,
              dueDate,
              dueLabel: formatShortDateHi(dueDate),
              priority,
              completed: isCompleted,
              sortKey: inCurrentWindow ? -100 + diffDays : diffDays,
            });
          }
        }
      }
    }

    if (collected.length > 0) {
      return collected.sort((a, b) => a.sortKey - b.sortKey).slice(0, 4);
    }

    // If active crops exist without an exact 7-day window match, pick nearest upcoming tasks
    const fallbackTasks = [];
    for (const crop of orderedActiveCrops) {
      const sowing = parseLocalDate(crop.sowingDate);
      const age = getCropAge(crop.sowingDate);
      if (!sowing || age === null) continue;
      const cropId = crop._id || crop.id;
      const cfg = taskConfigs[crop.crop];
      if (!cfg) continue;

      for (const [type, list] of Object.entries(cfg)) {
        for (const task of list || []) {
          if (age <= Number(task.endDay || 0)) {
            const isCompleted = completedList.some(
              (ct) => String(ct.cropId) === String(cropId) && ct.taskId === task.id
            );
            const dueDate = new Date(sowing);
            dueDate.setDate(dueDate.getDate() + Number(task.startDay || 0));
            fallbackTasks.push({
              id: `${task.id}-${cropId}`,
              taskId: task.id,
              cropId,
              fieldId: crop.fieldId,
              cropName: crop.crop,
              title: task.title,
              type: task.type || type,
              dueDate,
              dueLabel: formatShortDateHi(dueDate),
              priority: "normal",
              completed: isCompleted,
              sortKey: Number(task.startDay || 0) - age,
            });
          }
        }
      }
    }

    if (fallbackTasks.length > 0) {
      return fallbackTasks.sort((a, b) => a.sortKey - b.sortKey).slice(0, 4);
    }

    // Minimal default guidance when task config API returned empty for a crop
    if (orderedActiveCrops.length > 0) {
      const primary = orderedActiveCrops[0];
      const cropId = primary._id || primary.id;
      const defaultTasks = [
        { id: "default-water", title: "सिंचाई करें", type: "water", daysOffset: 0, priority: "high" },
        { id: "default-fertilizer", title: "खाद डालें", type: "fertilizer", daysOffset: 2, priority: "medium" },
        { id: "default-pest", title: "रोग/कीट निरीक्षण", type: "pest", daysOffset: 4, priority: "normal" },
      ];
      return defaultTasks.map((t) => {
        const d = new Date(today);
        d.setDate(d.getDate() + t.daysOffset);
        const isCompleted = completedList.some(
          (ct) => String(ct.cropId) === String(cropId) && ct.taskId === t.id
        );
        return {
          id: `${t.id}-${cropId}`,
          taskId: t.id,
          cropId,
          fieldId: primary.fieldId,
          cropName: primary.crop,
          title: t.title,
          type: t.type,
          dueDate: d,
          dueLabel: formatShortDateHi(d),
          priority: t.priority,
          completed: isCompleted,
        };
      });
    }

    return [];
  }, [orderedActiveCrops, taskConfigs, completedTasks]);

  // Keep getDefaultTaskConfig imported cleanly for fallback safety if needed
  void getDefaultTaskConfig;

  const handleToggleTask = async (task) => {
    if (!task?.cropId || !task?.taskId) return;
    const taskKey = `${task.cropId}::${task.taskId}`;
    if (savingTasks[taskKey]) return;

    setFailedTaskToggle(null);
    setSavingTasks((prev) => ({ ...prev, [taskKey]: true }));

    try {
      if (!task.completed) {
        const res = await markTaskCompleted({
          cropId: task.cropId,
          fieldId: task.fieldId,
          taskId: task.taskId,
          taskTitle: task.title,
          taskType: task.type,
        });
        const created = res?.data || {
          cropId: task.cropId,
          fieldId: task.fieldId,
          taskId: task.taskId,
          completedAt: new Date().toISOString(),
        };
        setCompletedTasks((prev) => {
          const exists = prev.some(
            (ct) => String(ct.cropId) === String(task.cropId) && ct.taskId === task.taskId
          );
          return exists ? prev : [created, ...prev];
        });
      } else {
        await markTaskIncomplete(task.cropId, task.taskId);
        setCompletedTasks((prev) =>
          prev.filter(
            (ct) => !(String(ct.cropId) === String(task.cropId) && ct.taskId === task.taskId)
          )
        );
      }
    } catch (err) {
      if (err.status === 409 && !task.completed) {
        await fetchCompletedTasksFromApi();
      } else if (err.status === 404 && task.completed) {
        setCompletedTasks((prev) =>
          prev.filter(
            (ct) => !(String(ct.cropId) === String(task.cropId) && ct.taskId === task.taskId)
          )
        );
      } else if (err.status === 401) {
        navigate("/login", { replace: true, state: { from: location } });
      } else {
        setFailedTaskToggle({
          task,
          message: err.message || "कार्य की स्थिति सेव नहीं हो सकी।",
        });
      }
    } finally {
      setSavingTasks((prev) => {
        const next = { ...prev };
        delete next[taskKey];
        return next;
      });
    }
  };

  const dueTodayCount = useMemo(
    () => upcomingActivities.filter((t) => !t.completed && t.priority === "high").length,
    [upcomingActivities]
  );

  const quickActions = [
    { icon: PlusCircle, label: "फसल जोड़ें", route: "/crops", tone: "green" },
    { icon: Camera, label: "रोग जांच (Crop Doctor)", route: "/crop-doctor", tone: "amber" },
    { icon: Calculator, label: "लाभ योजना", route: "/profit", tone: "blue" },
    { icon: Landmark, label: "सरकारी योजनाएँ", route: "/schemes", tone: "dark" },
  ];

  return (
    <div className="home-dashboard">
      {dataError && (
        <ErrorState inline message={dataError} onRetry={loadData} />
      )}

      {/* TOP 3 HORIZONTAL CARDS */}
      <TopHeroSection
        weatherLocation={weatherLocation}
        weatherData={weatherData}
        todayForecast={forecastDays[0] || null}
        weatherLoading={weatherLoading}
        weatherError={weatherError}
        featuredMandi={featuredMandi}
        mandiSlides={featuredMandiSlides}
        mandiLoading={mandiLoading}
        mandiError={mandiError}
        dueTodayCount={dueTodayCount}
        activeCropCount={activeCrops.length}
        onNavigate={navigate}
      />

      {/* QUICK FARMER ACTIONS */}
      <nav className="quick-actions-bar" aria-label="त्वरित कृषि शॉर्टकट">
        {quickActions.map(({ icon: Icon, label, route, tone }) => (
          <button
            key={route}
            type="button"
            className={`quick-action-pill ${tone}`}
            onClick={() => navigate(route)}
          >
            <Icon size={16} />
            <span>{label}</span>
          </button>
        ))}
      </nav>

      {/* 4 FARM STATISTICS CARDS */}
      <StatCards
        totalLandArea={totalLandArea}
        areaUnit={areaUnit}
        fieldCount={fields.length}
        activeCropCount={activeCrops.length}
        estimatedYieldQuintal={estimatedYieldQuintal}
        estimatedProfit={estimatedProfit}
        loading={dataLoading}
        onNavigate={navigate}
      />

      {/* MAIN 3-COLUMN DASHBOARD CONTENT */}
      <div className="main-dashboard-grid">
        <CropOverviewCard
          crops={orderedActiveCrops}
          cropConfigs={cropConfigs}
          areaUnit={areaUnit}
          loading={dataLoading}
          getCropAge={getCropAge}
          getCropStage={getCropStage}
          getCropProgress={getCropProgress}
          formatDate={formatDateHi}
          onViewAll={() => navigate("/crops")}
          onCheckDisease={(crop) => navigate("/crop-doctor", { state: { cropName: crop?.crop } })}
        />

        <UpcomingTasksCard
          activities={upcomingActivities}
          loading={dataLoading || completedTasksLoading}
          error={completedTasksError}
          onRetry={fetchCompletedTasksFromApi}
          actionError={failedTaskToggle?.message || ""}
          onRetryAction={failedTaskToggle ? () => handleToggleTask(failedTaskToggle.task) : undefined}
          savingTasks={savingTasks}
          onToggleTask={handleToggleTask}
          onViewCalendar={() => navigate("/calendar")}
        />

        <ForecastAndAICard
          forecastDays={forecastDays}
          forecastLoading={weatherLoading}
          forecastError={weatherError}
          onOpenAI={(initialPrompt) =>
            navigate("/ai", initialPrompt ? { state: { initialPrompt } } : undefined)
          }
        />
      </div>
    </div>
  );
}

export default Home;
