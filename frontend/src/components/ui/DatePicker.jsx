import { CalendarDays } from "lucide-react";
import "./ui.css";

function DatePicker({ id, label, value, onChange, min, max, required = false }) {
  return (
    <div className="fw-field">
      {label && <label htmlFor={id}>{label}</label>}
      <div className="fw-date-box">
        <CalendarDays size={17} />
        <input
          id={id}
          type="date"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          min={min}
          max={max}
          required={required}
        />
      </div>
    </div>
  );
}

export default DatePicker;
