// src/components/ErrorBoundary.jsx — last line of defence.
// Without this, one bad render white-screens the whole app with no way back —
// unacceptable when the screen behind it might be Emergency. Catches the error,
// keeps the emergency phone path reachable, and offers a reload.
import { Component } from 'react';

export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    console.error('SYNAPSE crashed:', error, info?.componentStack);
  }

  render() {
    if (!this.state.error) return this.props.children;

    return (
      <div className="crash">
        <div className="crash-card">
          <i className="ti ti-alert-triangle crash-ic" />
          <h1 className="crash-h">Something went wrong</h1>
          <p className="crash-p">
            The app hit an unexpected error. Your saved data is safe — reloading usually fixes it.
          </p>
          <button className="bp2 crash-btn" onClick={() => window.location.reload()}>
            <i className="ti ti-refresh" /> Reload SYNAPSE
          </button>
          <p className="crash-em">
            If you are having a medical emergency, call{' '}
            <a href="tel:911">911</a> now.
          </p>
          <details className="crash-det">
            <summary>Technical details</summary>
            <pre>{String(this.state.error?.stack || this.state.error)}</pre>
          </details>
        </div>
      </div>
    );
  }
}
