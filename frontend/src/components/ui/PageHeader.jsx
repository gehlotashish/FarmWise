import "./ui.css";

function PageHeader({ eyebrow, title, subtitle, actions }) {
  return (
    <div className="fw-page-header">
      <div className="fw-page-header-left">
        {eyebrow && <span className="fw-page-eyebrow">{eyebrow}</span>}
        <h1 className="fw-page-title">{title}</h1>
        {subtitle && <p className="fw-page-subtitle">{subtitle}</p>}
      </div>
      {actions && <div className="fw-page-actions">{actions}</div>}
    </div>
  );
}

export default PageHeader;
