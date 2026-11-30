import { Search, X } from "lucide-react";
import "./ui.css";

function SearchBar({ value, onChange, placeholder = "खोजें...", ariaLabel }) {
  return (
    <div className="fw-search-bar">
      <Search size={18} />
      <input
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label={ariaLabel || placeholder}
      />
      {value && (
        <button
          type="button"
          className="fw-search-clear"
          onClick={() => onChange("")}
          aria-label="खोज साफ़ करें"
        >
          <X size={16} />
        </button>
      )}
    </div>
  );
}

export default SearchBar;
