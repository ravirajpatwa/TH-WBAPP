import React from 'react';
import {
  downloadBackupJson,
  downloadBackupOfflineHtml,
  formatBackupReadableTime,
  loadLocalBackupSnapshot,
} from '../utils/backupEngine';
import type { BackupArchive } from '../utils/backupSchema';

interface State {
  hasError: boolean;
  message: string;
  cachedBackup: BackupArchive | null;
  checkingCache: boolean;
  exportNotice: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  State
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = {
      hasError: false,
      message: '',
      cachedBackup: null,
      checkingCache: false,
      exportNotice: '',
    };
  }

  static getDerivedStateFromError(error: Error): Partial<State> {
    let readable = error.message || 'An unexpected error occurred.';
    try {
      const parsed = JSON.parse(error.message);
      if (parsed && typeof parsed.error === 'string') {
        readable = `Access or database error (${parsed.operationType} on ${parsed.path || 'workspace'}): ${parsed.error}`;
      }
    } catch {
      // Plain error message
    }
    return {
      hasError: true,
      message: readable,
      checkingCache: true,
      exportNotice: '',
    };
  }

  componentDidCatch(error: Error) {
    console.error('Application ErrorBoundary:', error);
    void loadLocalBackupSnapshot()
      .then((snap) => {
        this.setState({ cachedBackup: snap, checkingCache: false });
      })
      .catch(() => {
        this.setState({ cachedBackup: null, checkingCache: false });
      });
  }

  private handleEmergencyHtmlDownload = () => {
    const { cachedBackup } = this.state;
    if (!cachedBackup) return;
    const filename = downloadBackupOfflineHtml(cachedBackup);
    this.setState({ exportNotice: `Downloaded offline viewer: ${filename}` });
  };

  private handleEmergencyJsonDownload = () => {
    const { cachedBackup } = this.state;
    if (!cachedBackup) return;
    const filename = downloadBackupJson(
      cachedBackup,
      'OrderBook_Emergency_Crash_Backup'
    );
    this.setState({ exportNotice: `Downloaded emergency JSON backup: ${filename}` });
  };

  render() {
    if (this.state.hasError) {
      const { cachedBackup, checkingCache, exportNotice } = this.state;

      return (
        <div className="min-h-screen bg-[#F4F6FA] flex items-center justify-center p-6">
          <div className="max-w-lg w-full bg-white border border-[#D5DDEC] rounded-xl overflow-hidden">
            <div className="h-[3px] w-full bg-[#C8102E]" aria-hidden="true" />
            <div className="p-6 space-y-4">
              <div className="space-y-1">
                <h2 className="text-base font-semibold text-[#14204A]">
                  Workspace interrupted — your saved data is safe
                </h2>
                <p className="text-sm text-[#5C6B8A] leading-relaxed">
                  {this.state.message}
                </p>
              </div>

              <div className="p-3.5 rounded-lg border border-[#E5ECF6] bg-[#F8FAFD] space-y-2.5">
                <div className="text-xs font-semibold text-[#14204A]">
                  Emergency Local Crash Backup
                </div>
                {checkingCache ? (
                  <p className="text-xs text-[#5C6B8A]">
                    Checking browser storage for your cached Super Admin backup…
                  </p>
                ) : cachedBackup ? (
                  <div className="space-y-2.5">
                    <p className="text-xs text-[#5C6B8A] font-mono tabular-nums">
                      Cached snapshot ready ·{' '}
                      {formatBackupReadableTime(cachedBackup.exportedAt)} ·{' '}
                      {cachedBackup.totalRecords.toLocaleString('en-IN')} ERP records
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={this.handleEmergencyHtmlDownload}
                        className="px-3.5 py-2 text-xs font-semibold text-white bg-[#14204A] hover:bg-[#1B2A5E] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                      >
                        Download Offline HTML Viewer
                      </button>
                      <button
                        type="button"
                        onClick={this.handleEmergencyJsonDownload}
                        className="px-3.5 py-2 text-xs font-semibold text-[#14204A] bg-white hover:bg-[#EEF2F8] border border-[#D5DDEC] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                      >
                        Download Emergency JSON
                      </button>
                    </div>
                  </div>
                ) : (
                  <p className="text-xs text-[#5C6B8A]">
                    Your ERP records remain safely stored in Cloud SQL PostgreSQL. Reload below to reconnect.
                  </p>
                )}

                {exportNotice && (
                  <p className="text-xs font-medium text-[#16A34A]">
                    {exportNotice}
                  </p>
                )}
              </div>

              <div className="pt-1 flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => window.location.reload()}
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#C8102E] hover:bg-[#A51931] rounded-lg transition-colors cursor-pointer"
                >
                  Reload Workspace
                </button>
              </div>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
