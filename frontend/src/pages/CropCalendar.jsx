import { useCallback, useEffect, useMemo, useState } from "react";
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Droplets,
  FlaskConical,
  Search,
  Sprout,
  Bug,
  CheckCircle2,
  Clock3,
  AlertTriangle,
  Check,
} from "lucide-react";
import {
  getCropsByFarmerId,
  getCurrentFarmerId,
  getFieldsByFarmerId,
  getCompletedTasks,
  markTaskCompleted,
  markTaskIncomplete,
} from "../services/api";
import { getAllCropConfigs } from "../services/cropConfigService";
import { getAllTaskConfigs } from "../services/taskConfigService";
import {
  PageHeader,
  SummaryCard,
  FilterDropdown,
  StatusBadge,
  EmptyState,
  LoadingSkeleton,
  ErrorState,
} from "../components/ui";
import "./CropCalendar.css";

const TASK_META = {
  water: { icon: Droplets, label: "सिंचाई", cls: "water" },
  fertilizer: { icon: FlaskConical, label: "खाद/पोषण", cls: "fertilizer" },
  inspection: { icon: Search, label: "निरीक्षण", cls: "inspection" },
  pest: { icon: Bug, label: "रोग/कीट", cls: "pest" },
  weed: { icon: Sprout, label: "निराई-गुड़ाई", cls: "weed" },
};

const parseLocalDate = (dateString) => {
  if (!dateString) return null;
  const [year, month, day] = String(dateString).slice(0, 10).split("-").map(Number);
  const start = new Date(year, month - 1, day);
  if (!year || !month || !day || Number.isNaN(start.getTime()) || start.getFullYear() !== year || start.getMonth() !== month - 1 || start.getDate() !== day) {
    return null;
  }
  return start;
};

const getCropAge = (sowingDate) => {
  const start = parseLocalDate(sowingDate);
  if (!start) return null;
  const today = new Date();
  start.setHours(0, 0, 0, 0);
  today.setHours(0, 0, 0, 0);
  return Math.floor((today.getTime() - start.getTime()) / 86400000);
};

const getStage = (cropConfig, age) => {
  if (age === null) return "अवस्था उपलब्ध नहीं";
  if (age < 0) return "आगामी फसल";
  const stages = cropConfig?.stages || [];
  return stages.find((s) => age >= s.minDay && (s.maxDay === undefined || age <= s.maxDay))?.stage || "अवस्था उपलब्ध नहीं";
};

const isSameDay = (a, b) =>
  a.getFullYear() === b.getFullYear() &&
  a.getMonth() === b.getMonth() &&
  a.getDate() === b.getDate();

function CropCalendar() {
  const farmerId = getCurrentFarmerId();
  const [crops, setCrops] = useState([]);
  const [fields, setFields] = useState([]);
  const [cropConfigs, setCropConfigs] = useState({});
  const [taskConfigs, setTaskConfigs] = useState({});
  const [completedTasks, setCompletedTasks] = useState([]);

  const [selectedCrop, setSelectedCrop] = useState("all");
  const [typeFilter, setTypeFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [viewMode, setViewMode] = useState("month"); // "month" | "week" | "day"
  const [cursorDate, setCursorDate] = useState(() => new Date());
  const [selectedDate, setSelectedDate] = useState(() => new Date());

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [completedTasksError, setCompletedTasksError] = useState("");
  const [savingTasks, setSavingTasks] = useState({});
  const [failedTaskToggle, setFailedTaskToggle] = useState(null);

  const loadCompletedTasks = useCallback(async () => {
    if (!farmerId) return;
    setCompletedTasksError("");
    try {
      const response = await getCompletedTasks();
      setCompletedTasks(Array.isArray(response?.data) ? response.data : []);
    } catch (err) {
      setCompletedTasksError(err.message || "पूर्ण कार्यों की स्थिति लोड नहीं हो सकी।");
    }
  }, [farmerId]);

  const loadData = useCallback(async () => {
    if (!farmerId) {
      setError("आपका किसान प्रोफाइल उपलब्ध नहीं है।");
      setLoading(false);
      return;
    }
    setLoading(true);
    setError("");
    try {
      const [cropRes, fieldRes, cropCfgRes, taskCfgRes] = await Promise.all([
        getCropsByFarmerId(farmerId),
        getFieldsByFarmerId(farmerId),
        getAllCropConfigs().catch(() => ({})),
        getAllTaskConfigs().catch(() => ({})),
      ]);
      setCrops(cropRes.data || []);
      setFields(fieldRes.data || []);
      setCropConfigs(cropCfgRes || {});
      setTaskConfigs(taskCfgRes || {});
      await loadCompletedTasks();
    } catch (err) {
      setError(err.message || "फसल कैलेंडर लोड नहीं हो सका।");
    } finally {
      setLoading(false);
    }
  }, [farmerId, loadCompletedTasks]);

  useEffect(() => {
    const timer = setTimeout(() => {
      loadData();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadData]);

  const isActivityCompleted = useCallback(
    (activity) =>
      completedTasks.some(
        (ct) =>
          String(ct.cropId) === String(activity.crop?._id) &&
          String(ct.taskId) === String(activity.id)
      ),
    [completedTasks]
  );

  const visibleCrops = useMemo(
    () => (selectedCrop === "all" ? crops : crops.filter((c) => c._id === selectedCrop)),
    [crops, selectedCrop]
  );

  const allActivities = useMemo(() => {
    return visibleCrops.flatMap((crop) => {
      const sowingDate = parseLocalDate(crop.sowingDate);
      const age = getCropAge(crop.sowingDate);
      if (!sowingDate || age === null || age < 0) return [];
      const config = cropConfigs[crop.crop] || cropConfigs.default;
      const field = fields.find((f) => String(f._id) === String(crop.fieldId));
      const taskConfig = taskConfigs[crop.crop] || taskConfigs.default;
      if (!taskConfig) return [];

      const flatTasks = Object.values(taskConfig || {}).flat();
      return flatTasks.map((task) => {
        const dueDate = new Date(sowingDate);
        dueDate.setDate(dueDate.getDate() + Number(task.startDay || 0));
        const meta = TASK_META[task.type] || TASK_META.inspection;
        return {
          ...task,
          icon: meta.icon,
          typeLabel: meta.label,
          typeClass: meta.cls,
          crop,
          field,
          age,
          config,
          dueDate,
          overdue: age > Number(task.endDay || 0),
        };
      });
    });
  }, [visibleCrops, fields, cropConfigs, taskConfigs]);

  const enrichedActivities = useMemo(() => {
    return allActivities
      .map((act) => ({ ...act, completed: isActivityCompleted(act) }))
      .filter((act) => {
        if (typeFilter !== "all" && act.type !== typeFilter) return false;
        if (statusFilter === "completed" && !act.completed) return false;
        if (statusFilter === "pending" && act.completed) return false;
        return true;
      })
      .sort((a, b) => a.dueDate - b.dueDate);
  }, [allActivities, isActivityCompleted, typeFilter, statusFilter]);

  const completedCount = useMemo(
    () => allActivities.filter((a) => isActivityCompleted(a)).length,
    [allActivities, isActivityCompleted]
  );
  const overdueCount = useMemo(
    () => allActivities.filter((a) => a.overdue && !isActivityCompleted(a)).length,
    [allActivities, isActivityCompleted]
  );
  const pendingCount = allActivities.length - completedCount;

  const toggleActivityComplete = async (activity) => {
    const cropId = activity.crop?._id;
    const fieldId = activity.crop?.fieldId || activity.field?._id;
    const taskId = activity.id;
    if (!cropId || !taskId) return;

    const taskKey = `${cropId}::${taskId}`;
    if (savingTasks[taskKey]) return;

    const currentlyCompleted = isActivityCompleted(activity);
    setFailedTaskToggle(null);
    setSavingTasks((prev) => ({ ...prev, [taskKey]: true }));

    try {
      if (!currentlyCompleted) {
        const res = await markTaskCompleted({
          cropId,
          fieldId,
          taskId,
          taskTitle: activity.title,
          taskType: activity.type,
        });
        const created = res?.data || {
          cropId,
          fieldId,
          taskId,
          completedAt: new Date().toISOString(),
        };
        setCompletedTasks((prev) => {
          const exists = prev.some(
            (ct) => String(ct.cropId) === String(cropId) && String(ct.taskId) === String(taskId)
          );
          return exists ? prev : [created, ...prev];
        });
      } else {
        await markTaskIncomplete(cropId, taskId);
        setCompletedTasks((prev) =>
          prev.filter(
            (ct) => !(String(ct.cropId) === String(cropId) && String(ct.taskId) === String(taskId))
          )
        );
      }
    } catch (err) {
      if (err.status === 409 && !currentlyCompleted) {
        await loadCompletedTasks();
      } else if (err.status === 404 && currentlyCompleted) {
        setCompletedTasks((prev) =>
          prev.filter(
            (ct) => !(String(ct.cropId) === String(cropId) && String(ct.taskId) === String(taskId))
          )
        );
      } else {
        setFailedTaskToggle({
          activity,
          message: err.message || "गतिविधि की स्थिति सेव नहीं हो सकी।",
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

  // Calendar grid builders
  const monthDays = useMemo(() => {
    const year = cursorDate.getFullYear();
    const monthIdx = cursorDate.getMonth();
    const firstWeekday = new Date(year, monthIdx, 1).getDay();
    const totalDays = new Date(year, monthIdx + 1, 0).getDate();
    const cells = Array.from({ length: firstWeekday }, (_, i) => ({ muted: true, key: `pad-${i}` }));
    for (let d = 1; d <= totalDays; d++) {
      const dateObj = new Date(year, monthIdx, d);
      const dayActs = enrichedActivities.filter((a) => isSameDay(a.dueDate, dateObj));
      cells.push({ muted: false, day: d, dateObj, activities: dayActs, key: `day-${d}` });
    }
    return cells;
  }, [cursorDate, enrichedActivities]);

  const weekDays = useMemo(() => {
    const start = new Date(cursorDate);
    start.setDate(start.getDate() - start.getDay());
    return Array.from({ length: 7 }, (_, idx) => {
      const d = new Date(start);
      d.setDate(start.getDate() + idx);
      return {
        dateObj: d,
        activities: enrichedActivities.filter((a) => isSameDay(a.dueDate, d)),
      };
    });
  }, [cursorDate, enrichedActivities]);

  const selectedDayActivities = useMemo(
    () => enrichedActivities.filter((a) => isSameDay(a.dueDate, selectedDate)),
    [enrichedActivities, selectedDate]
  );

  const shiftPeriod = (dir) => {
    const next = new Date(cursorDate);
    if (viewMode === "month") next.setMonth(next.getMonth() + dir);
    else if (viewMode === "week") next.setDate(next.getDate() + dir * 7);
    else next.setDate(next.getDate() + dir);
    setCursorDate(next);
    if (viewMode === "day") setSelectedDate(next);
  };

  const today = new Date();
  const formatDateShort = (date) =>
    date.toLocaleDateString("hi-IN", { day: "numeric", month: "short" });

  const renderTaskRow = (activity) => {
    const Icon = activity.icon;
    const taskKey = `${activity.crop._id}::${activity.id}`;
    const isSaving = Boolean(savingTasks[taskKey]);
    return (
      <div
        key={`${activity.crop._id}-${activity.id}`}
        className={`cal-task-row ${activity.completed ? "completed" : ""}`}
      >
        <div className={`cal-task-icon ${activity.typeClass}`}>
          <Icon size={18} />
        </div>
        <div className="cal-task-body">
          <div className="cal-task-top">
            <strong>{activity.title}</strong>
            <span>{formatDateShort(activity.dueDate)}</span>
          </div>
          <div className="cal-task-meta">
            <StatusBadge variant={activity.completed ? "success" : activity.overdue ? "danger" : "neutral"}>
              {activity.completed ? "पूर्ण" : activity.overdue ? "बकाया" : activity.typeLabel}
            </StatusBadge>
            <span>{activity.crop.crop} • {activity.field?.name || "खेत"}</span>
          </div>
          {activity.description && <p>{activity.description}</p>}
        </div>
        <button
          type="button"
          className={`cal-check-btn ${activity.completed ? "done" : ""}`}
          onClick={() => toggleActivityComplete(activity)}
          disabled={isSaving}
          aria-busy={isSaving}
          aria-label="कार्य स्थिति बदलें"
        >
          {isSaving ? "..." : activity.completed ? <Check size={16} /> : null}
        </button>
      </div>
    );
  };

  return (
    <section className="fw-page calendar-page-v2">
      <PageHeader
        eyebrow="कृषि समय-सारणी"
        title="फसल कैलेंडर"
        subtitle="फसल-वार सिंचाई, खाद, निराई और रोग/कीट निरीक्षण कार्य।"
        actions={
          <FilterDropdown
            icon={Sprout}
            value={selectedCrop}
            onChange={setSelectedCrop}
            options={[
              { value: "all", label: "सभी फसलें" },
              ...crops.map((c) => ({ value: c._id, label: c.crop })),
            ]}
            ariaLabel="फसल चुनें"
          />
        }
      />

      <div className="fw-grid-4">
        <SummaryCard icon={CalendarDays} label="कुल कार्य" value={String(allActivities.length)} tone="green" />
        <SummaryCard icon={CheckCircle2} label="पूर्ण कार्य" value={String(completedCount)} tone="dark" highlight />
        <SummaryCard icon={Clock3} label="लंबित कार्य" value={String(pendingCount)} tone="blue" />
        <SummaryCard icon={AlertTriangle} label="बकाया (Overdue)" value={String(overdueCount)} tone="amber" />
      </div>

      {error && <ErrorState inline message={error} onRetry={loadData} />}
      {completedTasksError && <ErrorState inline message={completedTasksError} onRetry={loadCompletedTasks} />}
      {failedTaskToggle && (
        <ErrorState
          inline
          message={failedTaskToggle.message}
          onRetry={() => toggleActivityComplete(failedTaskToggle.activity)}
        />
      )}

      {loading ? (
        <LoadingSkeleton count={3} />
      ) : visibleCrops.length === 0 ? (
        <EmptyState
          icon={Sprout}
          title="कोई फसल उपलब्ध नहीं"
          description="पहले अपनी फसल जोड़ें, फिर उसका पूरा कार्य कैलेंडर यहाँ दिखाई देगा।"
        />
      ) : (
        <>
          {/* Crop stage summary */}
          <div className="cal-crop-chips">
            {visibleCrops.map((crop) => {
              const age = getCropAge(crop.sowingDate);
              const stage = getStage(cropConfigs[crop.crop] || cropConfigs.default, age);
              const fieldName = fields.find((f) => String(f._id) === String(crop.fieldId))?.name || "खेत";
              return (
                <div key={crop._id} className="fw-card cal-crop-mini">
                  <div>
                    <strong>{crop.crop}</strong>
                    <span>{fieldName} • {stage}</span>
                  </div>
                  <StatusBadge variant="success">
                    {age === null ? "—" : age < 0 ? "आगामी" : `${age} दिन`}
                  </StatusBadge>
                </div>
              );
            })}
          </div>

          {/* Filters & View Tabs */}
          <div className="fw-toolbar cal-toolbar">
            <div className="cal-view-tabs" role="tablist">
              {[
                { id: "month", label: "मासिक" },
                { id: "week", label: "साप्ताहिक" },
                { id: "day", label: "दैनिक" },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  className={`cal-tab-btn ${viewMode === tab.id ? "active" : ""}`}
                  onClick={() => setViewMode(tab.id)}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="cal-filter-group">
              <FilterDropdown
                value={typeFilter}
                onChange={setTypeFilter}
                options={[
                  { value: "all", label: "सभी कार्य प्रकार" },
                  { value: "water", label: "सिंचाई" },
                  { value: "fertilizer", label: "खाद/पोषण" },
                  { value: "inspection", label: "निरीक्षण" },
                  { value: "pest", label: "रोग/कीट" },
                  { value: "weed", label: "निराई-गुड़ाई" },
                ]}
              />
              <FilterDropdown
                value={statusFilter}
                onChange={setStatusFilter}
                options={[
                  { value: "all", label: "सभी स्थिति" },
                  { value: "pending", label: "लंबित" },
                  { value: "completed", label: "पूर्ण" },
                ]}
              />
            </div>
          </div>

          <div className="cal-main-grid">
            {/* LEFT: Calendar View */}
            <div className="fw-card cal-surface">
              <div className="cal-nav-header">
                <button type="button" className="fw-icon-btn" onClick={() => shiftPeriod(-1)} aria-label="पिछला">
                  <ChevronLeft size={18} />
                </button>
                <h2>
                  {viewMode === "day"
                    ? cursorDate.toLocaleDateString("hi-IN", { day: "numeric", month: "long", year: "numeric" })
                    : cursorDate.toLocaleDateString("hi-IN", { month: "long", year: "numeric" })}
                </h2>
                <button type="button" className="fw-icon-btn" onClick={() => shiftPeriod(1)} aria-label="अगला">
                  <ChevronRight size={18} />
                </button>
              </div>

              {viewMode === "month" && (
                <>
                  <div className="cal-weekdays">
                    <span>रवि</span><span>सोम</span><span>मंगल</span><span>बुध</span><span>गुरु</span><span>शुक्र</span><span>शनि</span>
                  </div>
                  <div className="cal-month-grid">
                    {monthDays.map((cell) => {
                      if (cell.muted) return <div key={cell.key} className="cal-day muted" />;
                      const isToday = isSameDay(cell.dateObj, today);
                      const isSelected = isSameDay(cell.dateObj, selectedDate);
                      return (
                        <button
                          key={cell.key}
                          type="button"
                          className={`cal-day ${isToday ? "today" : ""} ${isSelected ? "selected" : ""}`}
                          onClick={() => setSelectedDate(cell.dateObj)}
                        >
                          <span className="cal-day-num">{cell.day}</span>
                          {cell.activities.length > 0 && (
                            <div className="cal-dots">
                              {cell.activities.slice(0, 3).map((act, idx) => (
                                <span key={idx} className={`cal-dot ${act.typeClass}`} />
                              ))}
                            </div>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </>
              )}

              {viewMode === "week" && (
                <div className="cal-week-grid">
                  {weekDays.map(({ dateObj, activities: dayActs }) => {
                    const isSelected = isSameDay(dateObj, selectedDate);
                    return (
                      <div
                        key={dateObj.toISOString()}
                        className={`cal-week-col ${isSelected ? "selected" : ""}`}
                        onClick={() => setSelectedDate(dateObj)}
                        role="button"
                        tabIndex={0}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") setSelectedDate(dateObj);
                        }}
                      >
                        <div className="cal-week-head">
                          <span>{dateObj.toLocaleDateString("hi-IN", { weekday: "short" })}</span>
                          <strong>{dateObj.getDate()}</strong>
                        </div>
                        <div className="cal-week-items">
                          {dayActs.length === 0 ? (
                            <small>कोई कार्य नहीं</small>
                          ) : (
                            dayActs.map((act) => (
                              <span key={`${act.crop._id}-${act.id}`} className={`cal-week-pill ${act.typeClass}`}>
                                {act.title}
                              </span>
                            ))
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {viewMode === "day" && (
                <div className="cal-day-agenda">
                  {selectedDayActivities.length === 0 ? (
                    <p className="cal-empty-msg">इस तिथि के लिए कोई कृषि कार्य निर्धारित नहीं है।</p>
                  ) : (
                    selectedDayActivities.map(renderTaskRow)
                  )}
                </div>
              )}

              {/* Selected Date Details below Month/Week */}
              {viewMode !== "day" && (
                <div className="cal-selected-box">
                  <h3>
                    तिथि {selectedDate.toLocaleDateString("hi-IN", { day: "numeric", month: "long", year: "numeric" })} के कार्य
                  </h3>
                  {selectedDayActivities.length === 0 ? (
                    <p className="cal-empty-msg">इस तिथि पर कोई कार्य नहीं है।</p>
                  ) : (
                    <div className="cal-task-stack">{selectedDayActivities.map(renderTaskRow)}</div>
                  )}
                </div>
              )}
            </div>

            {/* RIGHT: Task List */}
            <aside className="fw-card cal-side-list">
              <div className="fw-card-header">
                <div>
                  <h2 className="fw-card-title">कार्य सूची</h2>
                  <p className="fw-card-subtitle">पूर्ण या लंबित कार्यों को चिह्नित करें</p>
                </div>
                <CalendarDays size={20} color="#237A45" />
              </div>

              {enrichedActivities.length === 0 ? (
                <p className="cal-empty-msg">चयनित फ़िल्टर के लिए कोई कार्य उपलब्ध नहीं है।</p>
              ) : (
                <div className="cal-task-stack">
                  {enrichedActivities.slice(0, 12).map(renderTaskRow)}
                </div>
              )}
            </aside>
          </div>
        </>
      )}
    </section>
  );
}

export default CropCalendar;
