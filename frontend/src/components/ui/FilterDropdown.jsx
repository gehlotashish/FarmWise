import "./ui.css";

function FilterDropdown({
  icon: Icon,
  value,
  onChange,
  options = [],
  placeholder,
  disabled = false,
  ariaLabel,
}) {
  return (
    <label className="fw-filter-dropdown">
      {Icon && <Icon size={17} color="#237A45" />}
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        disabled={disabled}
        aria-label={ariaLabel || placeholder || "फ़िल्टर"}
      >
        {placeholder && <option value="">{placeholder}</option>}
        {options.map((opt) => {
          const optValue = typeof opt === "object" ? opt.value : opt;
          const optLabel = typeof opt === "object" ? opt.label : opt;
          return (
            <option key={optValue} value={optValue}>
              {optLabel}
            </option>
          );
        })}
      </select>
    </label>
  );
}

export default FilterDropdown;
