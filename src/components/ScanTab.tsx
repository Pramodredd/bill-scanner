import React, { useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Edit3,
  FileText,
  Loader2,
  PenLine,
  Plus,
  RotateCcw,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type {
  AppSettings,
  Receipt,
  ScanDuplicateResult,
  ScanSavedResult,
  StagedFile,
} from '../types';
import { prepareBillFiles } from '../lib/filePrep';
import { deleteReceipt, saveReceipt, scanAndSaveBill } from '../lib/api';
import { formatMoney } from '../lib/receiptUtils';

interface ScanTabProps {
  settings: AppSettings;
  configured: boolean;
  onGoSettings: () => void;
  onDataChanged: () => Promise<void>;
  onOpenEditor: (receipt: Receipt | null, mode: 'manual' | 'edit' | 'save-duplicate') => void;
  onToast: (message: string, tone?: 'success' | 'error' | 'info') => void;
}

export const ScanTab: React.FC<ScanTabProps> = ({
  settings,
  configured,
  onGoSettings,
  onDataChanged,
  onOpenEditor,
  onToast,
}) => {
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const galleryInputRef = useRef<HTMLInputElement>(null);

  const [stagedFiles, setStagedFiles] = useState<StagedFile[]>([]);
  const [preparing, setPreparing] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [scanStage, setScanStage] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [savedResult, setSavedResult] = useState<ScanSavedResult | null>(null);
  const [duplicateResult, setDuplicateResult] = useState<ScanDuplicateResult | null>(null);
  const [undoing, setUndoing] = useState(false);

  const handleFilesSelected = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setError(null);
    setPreparing(true);
    try {
      const prepared = await prepareBillFiles(fileList);
      setStagedFiles((prev) => [...prev, ...prepared]);
      setSavedResult(null);
      setDuplicateResult(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to prepare file.');
    } finally {
      setPreparing(false);
      if (cameraInputRef.current) cameraInputRef.current.value = '';
      if (galleryInputRef.current) galleryInputRef.current.value = '';
    }
  };

  const removeStagedFile = (id: string) => {
    setStagedFiles((prev) => prev.filter((f) => f.id !== id));
  };

  const runScanAndSave = async () => {
    if (!configured) {
      onGoSettings();
      return;
    }
    if (stagedFiles.length === 0) return;

    setError(null);
    setScanning(true);
    setScanStage(
      stagedFiles.length > 1
        ? `Reading ${stagedFiles.length} pages with Gemini AI & saving to Google Sheets…`
        : 'Reading bill with Gemini AI & saving to Google Sheets…'
    );

    try {
      const result = await scanAndSaveBill(settings, stagedFiles);
      if (result.status === 'duplicate_detected') {
        setDuplicateResult(result);
        setStagedFiles([]);
        onToast('Possible duplicate bill detected — please confirm.', 'info');
      } else {
        setSavedResult(result);
        setStagedFiles([]);
        onToast(`Saved ${result.receipt.store} to Google Sheets!`, 'success');
        void onDataChanged();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Scan failed.');
    } finally {
      setScanning(false);
      setScanStage('');
    }
  };

  const handleForceSaveDuplicate = async () => {
    if (!duplicateResult) return;
    setScanning(true);
    setScanStage('Saving receipt to Google Sheets…');
    setError(null);
    try {
      const res = await saveReceipt(settings, duplicateResult.parsed, { forceSave: true });
      if (res.status === 'saved') {
        setDuplicateResult(null);
        setSavedResult(res);
        onToast(`Saved ${res.receipt.store} to Google Sheets.`, 'success');
        void onDataChanged();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save duplicate.');
    } finally {
      setScanning(false);
      setScanStage('');
    }
  };

  const handleUndoSaved = async () => {
    if (!savedResult) return;
    setUndoing(true);
    setError(null);
    try {
      await deleteReceipt(settings, savedResult.receipt.id);
      setSavedResult(null);
      onToast('Receipt undone and removed from Google Sheets.', 'info');
      void onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not undo receipt.');
    } finally {
      setUndoing(false);
    }
  };

  const resetForNext = () => {
    setSavedResult(null);
    setDuplicateResult(null);
    setStagedFiles([]);
    setError(null);
  };

  return (
    <div className="tab-stack">
      {!configured && (
        <div className="card setup-banner">
          <div>
            <h3>Connect your Google Sheet first</h3>
            <p className="muted">
              Paste your Google Apps Script Web App URL and passcode in Settings to start scanning bills.
            </p>
          </div>
          <button type="button" className="btn btn-primary" onClick={onGoSettings}>
            Open Settings
          </button>
        </div>
      )}

      {error && (
        <div className="alert alert-danger">
          <AlertTriangle size={18} />
          <span>{error}</span>
        </div>
      )}

      {/* Duplicate Guard Card */}
      {duplicateResult && (
        <div className="card duplicate-card">
          <div className="card-badge badge-amber">
            <AlertTriangle size={15} />
            Possible Duplicate Detected
          </div>
          <h3>{duplicateResult.parsed.store}</h3>
          <p className="muted">
            A bill from <strong>{duplicateResult.duplicateOf.store}</strong> on{' '}
            <strong>{duplicateResult.duplicateOf.date}</strong> for{' '}
            <strong>
              {formatMoney(duplicateResult.duplicateOf.total, duplicateResult.duplicateOf.currency)}
            </strong>{' '}
            is already in your Google Sheet.
          </p>
          <div className="inline-actions">
            <button
              type="button"
              className="btn btn-primary"
              onClick={handleForceSaveDuplicate}
              disabled={scanning}
            >
              Save Anyway
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => {
                onOpenEditor(duplicateResult.parsed, 'save-duplicate');
                setDuplicateResult(null);
              }}
              disabled={scanning}
            >
              <Edit3 size={15} />
              Edit First
            </button>
            <button type="button" className="btn btn-ghost" onClick={resetForNext}>
              Discard
            </button>
          </div>
        </div>
      )}

      {/* Saved Summary Card (Fast Auto-Save result) */}
      {savedResult && (
        <div className="card saved-card">
          <div className="saved-header">
            <div className="card-badge badge-emerald">
              <CheckCircle2 size={15} />
              Auto-Saved to Google Sheets
            </div>
            {savedResult.mathMismatch && (
              <div className="card-badge badge-amber">
                <AlertTriangle size={14} />
                Items sum ({formatMoney(savedResult.itemsSum, savedResult.receipt.currency)}) ≠ Total
              </div>
            )}
          </div>

          <div className="saved-summary-row">
            <div>
              <h2>{savedResult.receipt.store}</h2>
              <p className="muted">
                {savedResult.receipt.date} · {savedResult.receipt.category} ·{' '}
                {savedResult.receipt.paymentMethod}
              </p>
            </div>
            <div className="saved-total">
              {formatMoney(savedResult.receipt.total, savedResult.receipt.currency)}
            </div>
          </div>

          {savedResult.receipt.items.length > 0 && (
            <div className="saved-items-list">
              <div className="saved-items-title">
                Extracted Items ({savedResult.receipt.items.length})
              </div>
              {savedResult.receipt.items.map((it, idx) => (
                <div key={idx} className="line-item-row">
                  <div className="line-item-main">
                    <div className="line-item-name">{it.normalizedName}</div>
                    {it.rawName && it.rawName.toLowerCase() !== it.normalizedName.toLowerCase() && (
                      <div className="line-item-raw">{it.rawName}</div>
                    )}
                  </div>
                  <div className="line-item-price">
                    <strong>{formatMoney(it.lineTotal, savedResult.receipt.currency)}</strong>
                    <span className="muted-xs">
                      {it.qty} {it.unit} × {formatMoney(it.unitPrice, savedResult.receipt.currency)}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="inline-actions">
            <button type="button" className="btn btn-primary" onClick={resetForNext}>
              <Camera size={16} />
              Scan Next Bill
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => onOpenEditor(savedResult.receipt, 'edit')}
            >
              <Edit3 size={15} />
              Edit
            </button>
            <button
              type="button"
              className="btn btn-ghost-danger"
              onClick={handleUndoSaved}
              disabled={undoing}
            >
              <RotateCcw size={15} />
              {undoing ? 'Undoing…' : 'Undo & Delete'}
            </button>
          </div>
        </div>
      )}

      {/* Main Capture Card */}
      {!savedResult && !duplicateResult && (
        <div className="card capture-card">
          <div className="capture-hero">
            <div className="capture-icon">
              <Sparkles size={24} />
            </div>
            <h2>Scan a Bill or Receipt</h2>
            <p className="muted">
              Snap a photo, upload multiple pages of a long receipt, or attach a PDF bill. Items and
              prices are extracted automatically and saved straight to your Google Sheet.
            </p>
          </div>

          <input
            ref={cameraInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            className="sr-only"
            onChange={(e) => void handleFilesSelected(e.target.files)}
          />
          <input
            ref={galleryInputRef}
            type="file"
            accept="image/*,application/pdf"
            multiple
            className="sr-only"
            onChange={(e) => void handleFilesSelected(e.target.files)}
          />

          <div className="capture-buttons">
            <button
              type="button"
              className="capture-tile capture-tile-primary"
              onClick={() => cameraInputRef.current?.click()}
              disabled={preparing || scanning}
            >
              <Camera size={24} />
              <span>Take Photo</span>
              <small>Open camera</small>
            </button>

            <button
              type="button"
              className="capture-tile"
              onClick={() => galleryInputRef.current?.click()}
              disabled={preparing || scanning}
            >
              <Upload size={24} />
              <span>Photos / PDF</span>
              <small>Multi-page supported</small>
            </button>
          </div>

          {preparing && (
            <div className="status-row">
              <Loader2 size={16} className="spin" />
              <span>Optimizing image for fast scanning…</span>
            </div>
          )}

          {stagedFiles.length > 0 && (
            <div className="staged-section">
              <div className="staged-header">
                <span>
                  Ready to scan ({stagedFiles.length}{' '}
                  {stagedFiles.length === 1 ? 'page' : 'pages'})
                </span>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => galleryInputRef.current?.click()}
                  disabled={scanning}
                >
                  <Plus size={14} />
                  Add Page
                </button>
              </div>

              <div className="staged-grid">
                {stagedFiles.map((file, idx) => (
                  <div key={file.id} className="staged-thumb">
                    {file.previewUrl ? (
                      <img src={file.previewUrl} alt={`Page ${idx + 1}`} />
                    ) : (
                      <div className="staged-pdf">
                        <FileText size={26} />
                        <span>{file.name}</span>
                      </div>
                    )}
                    <span className="staged-meta">
                      #{idx + 1} · {file.sizeKb} KB
                    </span>
                    <button
                      type="button"
                      className="staged-remove"
                      onClick={() => removeStagedFile(file.id)}
                      disabled={scanning}
                      aria-label={`Remove ${file.name}`}
                    >
                      <X size={14} />
                    </button>
                  </div>
                ))}
              </div>

              <div className="scan-cta-row">
                <button
                  type="button"
                  className="btn btn-primary btn-lg grow"
                  onClick={runScanAndSave}
                  disabled={scanning || preparing}
                >
                  {scanning ? (
                    <>
                      <Loader2 size={18} className="spin" />
                      <span>{scanStage || 'Scanning…'}</span>
                    </>
                  ) : (
                    <>
                      <Sparkles size={18} />
                      <span>Scan & Auto-Save to Sheet</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() => setStagedFiles([])}
                  disabled={scanning}
                  aria-label="Clear staged files"
                >
                  <Trash2 size={16} />
                </button>
              </div>
            </div>
          )}

          <div className="divider-row">
            <span>or</span>
          </div>

          <button
            type="button"
            className="btn btn-secondary btn-full"
            onClick={() => onOpenEditor(null, 'manual')}
            disabled={scanning}
          >
            <PenLine size={16} />
            Add Bill Manually
          </button>
        </div>
      )}
    </div>
  );
};
