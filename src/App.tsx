import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Camera, Receipt as ReceiptIcon, Settings, Tag } from 'lucide-react';
import type {
  ActiveTab,
  AppSettings,
  PingResponse,
  Receipt,
  ReceiptItem,
  SpreadsheetMeta,
} from './types';
import {
  clearSettings,
  isConfigured,
  loadSettings,
  parsePairingHash,
  saveSettings,
} from './lib/storage';
import {
  deleteReceipt,
  listSheetData,
  pingBackend,
  saveReceipt,
  updateReceipt,
} from './lib/api';
import { getUniqueNormalizedItemNames, hydrateReceipts } from './lib/receiptUtils';
import { ScanTab } from './components/ScanTab';
import { HistoryTab } from './components/HistoryTab';
import { PricesTab } from './components/PricesTab';
import { SettingsTab } from './components/SettingsTab';
import { ReceiptEditorModal } from './components/ReceiptEditorModal';

interface ToastState {
  message: string;
  tone: 'success' | 'error' | 'info';
}

interface EditorState {
  open: boolean;
  mode: 'manual' | 'edit' | 'save-duplicate';
  receipt: Receipt | null;
}

export const App: React.FC = () => {
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());
  const [activeTab, setActiveTab] = useState<ActiveTab>(() =>
    isConfigured(loadSettings()) ? 'scan' : 'settings'
  );
  const [receipts, setReceipts] = useState<Receipt[]>([]);
  const [items, setItems] = useState<Required<ReceiptItem>[]>([]);
  const [meta, setMeta] = useState<SpreadsheetMeta | null>(null);
  const [connectionStatus, setConnectionStatus] = useState<PingResponse | null>(null);
  const [loadingData, setLoadingData] = useState(false);
  const [testingConnection, setTestingConnection] = useState(false);
  const [savingEditor, setSavingEditor] = useState(false);
  const [toast, setToast] = useState<ToastState | null>(null);
  const [editor, setEditor] = useState<EditorState>({
    open: false,
    mode: 'manual',
    receipt: null,
  });

  const configured = isConfigured(settings);

  const showToast = useCallback((message: string, tone: 'success' | 'error' | 'info' = 'info') => {
    setToast({ message, tone });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 4000);
    return () => window.clearTimeout(t);
  }, [toast]);

  const fetchData = useCallback(
    async (activeSettings: AppSettings) => {
      if (!isConfigured(activeSettings)) return;
      setLoadingData(true);
      try {
        const res = await listSheetData(activeSettings);
        setReceipts(hydrateReceipts(res.receipts, res.items));
        setItems(res.items);
        setMeta({
          spreadsheetId: res.spreadsheetId,
          spreadsheetName: res.spreadsheetName,
          spreadsheetUrl: res.spreadsheetUrl,
          exportXlsxUrl: res.exportXlsxUrl,
        });
      } catch (err) {
        showToast(
          err instanceof Error ? err.message : 'Failed to sync with Google Sheets.',
          'error'
        );
      } finally {
        setLoadingData(false);
      }
    },
    [showToast]
  );

  const handleSaveAndTest = useCallback(
    async (next: AppSettings) => {
      saveSettings(next);
      const saved = loadSettings();
      setSettings(saved);
      setTestingConnection(true);
      try {
        const ping = await pingBackend(saved);
        setConnectionStatus(ping);
        setMeta({
          spreadsheetId: ping.spreadsheetId,
          spreadsheetName: ping.spreadsheetName,
          spreadsheetUrl: ping.spreadsheetUrl,
          exportXlsxUrl: ping.exportXlsxUrl,
        });
        showToast(`Connected to "${ping.spreadsheetName}"!`, 'success');
        await fetchData(saved);
      } catch (err) {
        setConnectionStatus(null);
        showToast(err instanceof Error ? err.message : 'Connection failed.', 'error');
      } finally {
        setTestingConnection(false);
      }
    },
    [fetchData, showToast]
  );

  // Auto-import #setup=... pairing link on initial load and clear hash immediately
  useEffect(() => {
    const paired = parsePairingHash(window.location.hash);
    if (paired) {
      window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`);
      setActiveTab('scan');
      void handleSaveAndTest(paired);
      return;
    }

    const current = loadSettings();
    if (isConfigured(current)) {
      void (async () => {
        try {
          const ping = await pingBackend(current);
          setConnectionStatus(ping);
          setMeta({
            spreadsheetId: ping.spreadsheetId,
            spreadsheetName: ping.spreadsheetName,
            spreadsheetUrl: ping.spreadsheetUrl,
            exportXlsxUrl: ping.exportXlsxUrl,
          });
          await fetchData(current);
        } catch {
          // Silent on boot; user can test explicitly in Settings
        }
      })();
    }
  }, [fetchData, handleSaveAndTest]);

  const knownItemNames = useMemo(() => getUniqueNormalizedItemNames(items), [items]);

  const handleClearCredentials = () => {
    clearSettings();
    setSettings(loadSettings());
    setConnectionStatus(null);
    setReceipts([]);
    setItems([]);
    setMeta(null);
    showToast('Credentials cleared from this device.', 'info');
  };

  const handleDeleteReceipt = async (receipt: Receipt) => {
    try {
      await deleteReceipt(settings, receipt.id);
      showToast(`Deleted receipt from ${receipt.store}.`, 'info');
      await fetchData(settings);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to delete receipt.', 'error');
    }
  };

  const handleSaveEditor = async (payload: Receipt) => {
    setSavingEditor(true);
    try {
      if (editor.mode === 'edit' && payload.id) {
        await updateReceipt(settings, payload);
        showToast(`Updated ${payload.store} in Google Sheets.`, 'success');
      } else {
        const res = await saveReceipt(settings, payload, { forceSave: true });
        if (res.status === 'saved') {
          showToast(`Saved ${res.receipt.store} to Google Sheets.`, 'success');
        }
      }
      setEditor({ open: false, mode: 'manual', receipt: null });
      await fetchData(settings);
    } finally {
      setSavingEditor(false);
    }
  };

  return (
    <div className="app-shell">
      <header className="top-bar">
        <div className="top-bar-inner">
          <div className="brand">
            <img src="./icon.svg" alt="" className="brand-icon" />
            <div>
              <h1>Bill Scanner</h1>
              <span className="brand-sub">
                {connectionStatus ? connectionStatus.spreadsheetName : 'Finance & Price Tracker'}
              </span>
            </div>
          </div>

          <nav className="desktop-nav" aria-label="Main navigation">
            <button
              type="button"
              className={`nav-pill ${activeTab === 'scan' ? 'nav-pill-active' : ''}`}
              onClick={() => setActiveTab('scan')}
            >
              <Camera size={16} /> Scan
            </button>
            <button
              type="button"
              className={`nav-pill ${activeTab === 'history' ? 'nav-pill-active' : ''}`}
              onClick={() => setActiveTab('history')}
            >
              <ReceiptIcon size={16} /> History
            </button>
            <button
              type="button"
              className={`nav-pill ${activeTab === 'prices' ? 'nav-pill-active' : ''}`}
              onClick={() => setActiveTab('prices')}
            >
              <Tag size={16} /> Prices
            </button>
            <button
              type="button"
              className={`nav-pill ${activeTab === 'settings' ? 'nav-pill-active' : ''}`}
              onClick={() => setActiveTab('settings')}
            >
              <Settings size={16} /> Settings
            </button>
          </nav>
        </div>
      </header>

      <main className="main-content">
        {activeTab === 'scan' && (
          <ScanTab
            settings={settings}
            configured={configured}
            onGoSettings={() => setActiveTab('settings')}
            onDataChanged={() => fetchData(settings)}
            onOpenEditor={(receipt, mode) => setEditor({ open: true, mode, receipt })}
            onToast={showToast}
          />
        )}

        {activeTab === 'history' && (
          <HistoryTab
            receipts={receipts}
            items={items}
            meta={meta}
            loading={loadingData}
            configured={configured}
            onRefresh={() => fetchData(settings)}
            onEdit={(receipt) => setEditor({ open: true, mode: 'edit', receipt })}
            onDelete={handleDeleteReceipt}
            onGoSettings={() => setActiveTab('settings')}
          />
        )}

        {activeTab === 'prices' && (
          <PricesTab
            items={items}
            loading={loadingData}
            configured={configured}
            onRefresh={() => fetchData(settings)}
            onGoSettings={() => setActiveTab('settings')}
          />
        )}

        {activeTab === 'settings' && (
          <SettingsTab
            settings={settings}
            connectionStatus={connectionStatus}
            meta={meta}
            receipts={receipts}
            items={items}
            testing={testingConnection}
            onSaveAndTest={handleSaveAndTest}
            onClearCredentials={handleClearCredentials}
            onToast={showToast}
          />
        )}
      </main>

      <nav className="bottom-nav" aria-label="Mobile navigation">
        <button
          type="button"
          className={`bottom-tab ${activeTab === 'scan' ? 'bottom-tab-active' : ''}`}
          onClick={() => setActiveTab('scan')}
        >
          <Camera size={20} />
          <span>Scan</span>
        </button>
        <button
          type="button"
          className={`bottom-tab ${activeTab === 'history' ? 'bottom-tab-active' : ''}`}
          onClick={() => setActiveTab('history')}
        >
          <ReceiptIcon size={20} />
          <span>History</span>
        </button>
        <button
          type="button"
          className={`bottom-tab ${activeTab === 'prices' ? 'bottom-tab-active' : ''}`}
          onClick={() => setActiveTab('prices')}
        >
          <Tag size={20} />
          <span>Prices</span>
        </button>
        <button
          type="button"
          className={`bottom-tab ${activeTab === 'settings' ? 'bottom-tab-active' : ''}`}
          onClick={() => setActiveTab('settings')}
        >
          <Settings size={20} />
          <span>Settings</span>
        </button>
      </nav>

      {editor.open && (
        <ReceiptEditorModal
          title={
            editor.mode === 'edit'
              ? 'Edit Saved Receipt'
              : editor.mode === 'save-duplicate'
                ? 'Review & Save Receipt'
                : 'Add Bill Manually'
          }
          initialReceipt={editor.receipt}
          defaultCurrency={settings.defaultCurrency}
          knownItemNames={knownItemNames}
          saving={savingEditor}
          onClose={() => setEditor({ open: false, mode: 'manual', receipt: null })}
          onSave={handleSaveEditor}
        />
      )}

      {toast && (
        <div className={`toast toast-${toast.tone}`} role="status" aria-live="polite">
          {toast.message}
        </div>
      )}
    </div>
  );
};

export default App;
