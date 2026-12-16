import {
  CalendarCheck2,
  Droplets,
  FlaskConical,
  Sprout,
  Bug,
  Search,
  Check,
  ArrowRight,
} from "lucide-react";

const TYPE_ICON = {
  water: Droplets,
  fertilizer: FlaskConical,
  inspection: Search,
  pest: Bug,
  weed: Sprout,
};

const TYPE_TONE = {
  water: "blue",
  fertilizer: "green",
  inspection: "emerald",
  pest: "amber",
  weed: "emerald",
};

function UpcomingTasksCard({
  activities,
  loading = false,
  error = "",
  onRetry,
  actionError = "",
  onRetryAction,
  savingTasks = {},
  onToggleTask,
  onViewCalendar,
}) {
  const completedCount = activities.filter((t) => t.completed).length;

  return (
    <section className="panel-card tasks-panel" aria-label="आगामी कृषि कार्य">
      <div className="panel-header">
        <div className="panel-title">
          <CalendarCheck2 size={19} className="panel-title-icon" />
          <h2>आगामी कृषि कार्य</h2>
        </div>
        <span className="panel-subtitle-tag">
          {activities.length > 0 ? `${completedCount}/${activities.length} पूर्ण` : "अगले 7 दिन"}
        </span>
      </div>

      {error && (
        <div className="tasks-inline-alert" role="alert">
          <span>{error}</span>
          {onRetry && (
            <button type="button" className="tasks-retry-btn" onClick={onRetry}>
              पुनः प्रयास करें
            </button>
          )}
        </div>
      )}

      {actionError && (
        <div className="tasks-inline-alert" role="alert">
          <span>{actionError}</span>
          {onRetryAction && (
            <button type="button" className="tasks-retry-btn" onClick={onRetryAction}>
              पुनः प्रयास करें
            </button>
          )}
        </div>
      )}

      <div className="tasks-list">
        {loading && activities.length === 0 ? (
          <p className="panel-status-text">कृषि कार्य लोड हो रहे हैं...</p>
        ) : activities.length > 0 ? (
          activities.map((task) => {
            const Icon = TYPE_ICON[task.type] || Sprout;
            const tone = TYPE_TONE[task.type] || "emerald";
            const taskKey = `${task.cropId}::${task.taskId}`;
            const isSaving = Boolean(savingTasks[taskKey]);
            return (
              <button
                key={task.id}
                type="button"
                className={`activity-row ${task.completed ? "completed" : ""} ${isSaving ? "saving" : ""}`}
                onClick={() => onToggleTask(task)}
                disabled={isSaving}
                aria-busy={isSaving}
                aria-pressed={task.completed}
              >
                <span className={`activity-icon ${tone}`}>
                  {task.completed ? <Check size={16} /> : <Icon size={17} />}
                </span>

                <span className="activity-title">
                  {task.title}
                  {task.cropName ? ` (${task.cropName})` : ""}
                </span>

                <span className={`activity-date-pill ${task.priority || "normal"}`}>
                  {isSaving ? "सेव..." : task.dueLabel}
                </span>
              </button>
            );
          })
        ) : (
          <div className="panel-empty">
            <p>अभी कोई आगामी कृषि कार्य नहीं है। नई फसल जोड़ने पर कार्य अपने आप दिखेंगे।</p>
          </div>
        )}
      </div>

      <div className="panel-footer-link">
        <button type="button" className="text-link-btn" onClick={onViewCalendar}>
          पूरा कैलेंडर देखें
          <ArrowRight size={15} />
        </button>
      </div>
    </section>
  );
}

export default UpcomingTasksCard;
