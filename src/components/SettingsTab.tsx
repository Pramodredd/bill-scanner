import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  KeyRound,
  LogOut,
  QrCode,
  ShieldCheck,
  Wifi,
} from 'lucide-react';
import {
  COMMON_CURRENCIES,
  type AppSettings,
  type PingResponse,
  type Receipt,
  type ReceiptItem,
  type SpreadsheetMeta,
} from '../types';
import { buildPairingLink, isConfigured } from '../lib/storage';
import { downloadLocalXlsx } from '../lib/receiptUtils';

interface SettingsTabProps {
  settings: AppSettings;
  connectionStatus: PingResponse | null;
  meta: SpreadsheetMeta | null;
  receipts: Receipt[];
  items: Required<ReceiptItem>[];
  testing: boolean;
  onSaveAndTest: (next: AppSettings) => Promise<void>;
  onClearCredentials: () => void;
  onToast: (message: string, tone?: 'success' | 'error' | 'info') => void;
}

export const SettingsTab: React.FC<SettingsTabProps> = ({
  settings,
  connectionStatus,
  meta,
  receipts,
  items,
  testing,
  onSaveAndTest,
  onClearCredentials,
  onToast,
}) => {
  const [form, setForm] = useState<AppSettings>(settings);
  const [showQr, setShowQr] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [showGuide, setShowGuide] = useState(!isConfigured(settings));

  useEffect(() => {
    setForm(settings);
  }, [settings]);

  const configured = isConfigured(settings);
  const pairingLink = configured
    ? buildPairingLink(`${window.location.origin}${window.location.pathname}`, settings)
    : '';

  useEffect(() => {
    if (!showQr || !pairingLink) {
      setQrDataUrl('');
      return;
    }
    let cancelled = false;
    QRCode.toDataURL(pairingLink, { width: 240, margin: 2 })
      .then((url) => {
        if (!cancelled) setQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setQrDataUrl('');
      });
    return () => {
      cancelled = true;
    };
  }, [showQr, pairingLink]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await onSaveAndTest(form);
  };

  const handleCopyPairingLink = async () => {
    if (!pairingLink) return;
    try {
      await navigator.clipboard.writeText(pairingLink);
      onToast('Pairing link copied! Open it on your phone to connect instantly.', 'success');
    } catch {
      onToast('Could not copy automatically — copy the URL manually.', 'error');
    }
  };

  return (
    <div className="tab-stack">
      {/* Connection Card */}
      <form className="card settings-card" onSubmit={handleSubmit}>
        <div className="settings-header">
          <div>
            <h2>Google Sheets Connection</h2>
            <p className="muted-sm">
              Stored only in this browser&apos;s localStorage. Never sent to GitHub.
            </p>
          </div>
          {connectionStatus ? (
            <span className="card-badge badge-emerald">
              <CheckCircle2 size={14} /> Connected
            </span>
          ) : (
            <span className="card-badge badge-slate">Not Connected</span>
          )}
        </div>

        <div className="form-stack">
          <label className="field">
            <span>Apps Script Web App URL</span>
            <input
              type="url"
              value={form.scriptUrl}
              onChange={(e) => setForm({ ...form, scriptUrl: e.target.value })}
              placeholder="https://script.google.com/macros/s/.../exec"
              required
            />
          </label>

          <label className="field">
            <span>Secret Passcode (APP_PASSCODE)</span>
            <input
              type="password"
              value={form.passcode}
              onChange={(e) => setForm({ ...form, passcode: e.target.value })}
              placeholder="Your private Apps Script passcode"
              required
            />
          </label>

          <label className="field">
            <span>Default Currency (fallback if not shown on bill)</span>
            <input
              type="text"
              list="settings-currencies"
              maxLength={3}
              value={form.defaultCurrency}
              onChange={(e) =>
                setForm({ ...form, defaultCurrency: e.target.value.toUpperCase() })
              }
            />
            <datalist id="settings-currencies">
              {COMMON_CURRENCIES.map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
          </label>
        </div>

        {connectionStatus && (
          <div className="connection-info">
            <div>
              <strong>{connectionStatus.spreadsheetName}</strong>
              <span className="muted-xs">
                {' '}
                · {connectionStatus.totalReceipts} bills · {connectionStatus.totalItems} items ·
                Model: {connectionStatus.geminiModel}
              </span>
            </div>
            {!connectionStatus.hasGeminiKey && (
              <p className="mismatch-inline">
                Warning: GEMINI_API_KEY is not set in Apps Script Script Properties yet (manual
                entry still works).
              </p>
            )}
          </div>
        )}

        <div className="inline-actions">
          <button type="submit" className="btn btn-primary" disabled={testing}>
            <Wifi size={15} />
            {testing ? 'Testing…' : 'Save & Test Connection'}
          </button>
          {configured && (
            <button
              type="button"
              className="btn btn-ghost-danger"
              onClick={() => {
                if (window.confirm('Clear saved Apps Script URL and passcode from this browser?')) {
                  onClearCredentials();
                  setShowQr(false);
                }
              }}
            >
              <LogOut size={15} />
              Lock / Clear Device
            </button>
          )}
        </div>
      </form>

      {/* Pair Phone via QR / Setup Link */}
      {configured && (
        <div className="card settings-card">
          <div className="settings-header">
            <div>
              <h3>Pair Another Device</h3>
              <p className="muted-sm">
                Scan the QR code from your phone to import your URL & passcode in 1 second. Uses a{' '}
                <code>#setup=</code> fragment that never touches GitHub servers.
              </p>
            </div>
            <ShieldCheck size={20} className="accent-icon" />
          </div>

          <div className="inline-actions">
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setShowQr((v) => !v)}
            >
              <QrCode size={15} />
              {showQr ? 'Hide Pairing QR' : 'Show Pairing QR'}
            </button>
            <button type="button" className="btn btn-ghost" onClick={() => void handleCopyPairingLink()}>
              <Copy size={15} />
              Copy Setup Link
            </button>
          </div>

          {showQr && qrDataUrl && (
            <div className="qr-box">
              <img src={qrDataUrl} alt="Device pairing QR code" />
              <p className="muted-xs">
                Keep this QR code private — it grants access to your Google Sheet scanner.
              </p>
            </div>
          )}
        </div>
      )}

      {/* Export & Google Sheet Links */}
      {configured && (
        <div className="card settings-card">
          <h3>Excel Export & Spreadsheet</h3>
          <p className="muted-sm">
            Download a 3-tab Excel workbook (Receipts, Items, Summary/Price Tracker) anytime for
            offline backups.
          </p>
          <div className="inline-actions">
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => downloadLocalXlsx(receipts, items)}
              disabled={receipts.length === 0}
            >
              <Download size={15} />
              Download .xlsx (Instant)
            </button>
            {meta?.exportXlsxUrl && (
              <a
                href={meta.exportXlsxUrl}
                target="_blank"
                rel="noreferrer"
                className="btn btn-secondary"
              >
                <Download size={15} />
                Google Sheets .xlsx (with Formulas)
              </a>
            )}
            {meta?.spreadsheetUrl && (
              <a
                href={meta.spreadsheetUrl}
                target="_blank"
                rel="noreferrer"
                className="btn btn-ghost"
              >
                <ExternalLink size={15} />
                Open Google Sheet
              </a>
            )}
          </div>
        </div>
      )}

      {/* Collapsible 1-Time Setup Guide */}
      <div className="card settings-card">
        <button
          type="button"
          className="guide-toggle"
          onClick={() => setShowGuide((v) => !v)}
        >
          <span className="guide-title">
            <KeyRound size={16} />
            1-Time Google Apps Script Setup Guide (~3 min)
          </span>
          <span className="muted-xs">{showGuide ? 'Hide' : 'Show'}</span>
        </button>

        {showGuide && (
          <ol className="setup-steps">
            <li>
              Create a new <strong>Google Sheet</strong> in Google Drive.
            </li>
            <li>
              Open <strong>Extensions → Apps Script</strong>, paste <code>gas/Code.gs</code> from
              the GitHub repo, and click <strong>Save</strong>.
            </li>
            <li>
              In <strong>Project Settings → Script Properties</strong>, add:
              <ul>
                <li>
                  <code>APP_PASSCODE</code> — your secret passphrase
                </li>
                <li>
                  <code>GEMINI_API_KEY</code> — free key from{' '}
                  <a href="https://aistudio.google.com/apikey" target="_blank" rel="noreferrer">
                    Google AI Studio
                  </a>
                </li>
              </ul>
            </li>
            <li>
              In the Editor toolbar, select <code>setupSpreadsheet</code> and click{' '}
              <strong>Run</strong> once (authorize your own Google account).
            </li>
            <li>
              Click <strong>Deploy → New deployment → Web app</strong> (Execute as: <em>Me</em>,
              Who has access: <em>Anyone</em>), then paste the <code>/exec</code> URL above.
            </li>
          </ol>
        )}
      </div>
    </div>
  );
};
