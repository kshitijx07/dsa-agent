import React from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';

export default class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, errorMessage: error?.message || 'Unexpected UI error' };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-[50vh] flex items-center justify-center p-6">
          <div className="max-w-md w-full rounded-2xl surface-card border border-[var(--accent-red)]/40 p-6 text-center space-y-4">
            <AlertTriangle className="w-8 h-8 text-[var(--accent-red)] mx-auto" />
            <h2 className="text-lg font-bold text-[var(--text-primary)]">Component Error Recovered</h2>
            <p className="text-xs font-mono text-[var(--text-secondary)] break-words">{this.state.errorMessage}</p>
            <button
              type="button"
              onClick={() => this.setState({ hasError: false, errorMessage: '' })}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-[var(--primary)] text-[var(--primary-ink)] text-xs font-semibold hover:opacity-90"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Reload View
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
