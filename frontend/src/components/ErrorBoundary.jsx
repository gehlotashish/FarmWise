import React from "react";
import "./ErrorBoundary.css";

/**
 * ErrorBoundary — catches JavaScript errors anywhere in its child component tree
 * and renders a fallback UI instead of crashing the whole app.
 *
 * Usage: <ErrorBoundary><SomePage /></ErrorBoundary>
 * Or wrap the whole app at the root: <ErrorBoundary><App /></ErrorBoundary>
 */
class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = {
      hasError: false,
      error: null,
      errorInfo: null,
    };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidCatch(error, errorInfo) {
    // Keep diagnostic logging safe — never log sensitive data
    console.error("[ErrorBoundary] Caught an error:", error, errorInfo);
    this.setState({ errorInfo });
  }

  handleReset = () => {
    this.setState({ hasError: false, error: null, errorInfo: null });
  };

  render() {
    if (this.state.hasError) {
      if (this.props.fallback) {
        return this.props.fallback;
      }
      return (
        <div className="error-boundary">
          <div className="error-boundary-card">
            <div className="error-boundary-icon" aria-hidden="true">
              ⚠️
            </div>
            <h2 className="error-boundary-title">
              कुछ गलत हो गया
            </h2>
            <p className="error-boundary-message">
              ऐप्लीकेशन में एक त्रुटि हुई है। कृपया पृष्ठ को रीलोड करें या
              पुनः प्रयास करें।
            </p>
            {import.meta.env.DEV && this.state.error && (
              <details className="error-boundary-details">
                <summary>तकनीकी विवरण (केवल डेवलपमेंट)</summary>
                <pre className="error-boundary-stack">
                  {this.state.error.message}
                  {"\n\n"}
                  {this.state.errorInfo?.componentStack}
                </pre>
              </details>
            )}
            <div className="error-boundary-actions">
              <button
                className="error-boundary-btn error-boundary-btn-primary"
                onClick={this.handleReset}
              >
                पुनः प्रयास करें
              </button>
              <button
                className="error-boundary-btn error-boundary-btn-secondary"
                onClick={() => window.location.reload()}
              >
                पृष्ठ रीलोड करें
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

export default ErrorBoundary;