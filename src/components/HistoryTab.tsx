import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Download,
  Edit3,
  RefreshCw,
  Search,
  Trash2,
} from 'lucide-react';
import { CATEGORIES, type Receipt, type ReceiptItem, type SpreadsheetMeta } from '../types';
import {
  computeReceiptMath,
  downloadLocalXlsx,
  formatMoney,
  getMonthSpendByCurrency,
  todayIsoDate,
} from '../lib/receiptUtils';

interface HistoryTabProps {
  receipts: Receipt[];
  items: Required<ReceiptItem>[];
  meta: SpreadsheetMeta | null;
  loading: boolean;
  configured: boolean;
  onRefresh: () => Promise<void>;
  onEdit: (receipt: Receipt) => void;
  onDelete: (receipt: Receipt) => Promise<void>;
  onGoSettings: () => void;
}

export const HistoryTab: React.FC<HistoryTabProps> = ({
  receipts,
  items,
  meta,
  loading,
  configured,
  onRefresh,
  onEdit,
  onDelete,
  onGoSettings,
}) => {
  const [query, setQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const currentMonth = todayIsoDate().slice(0, 7);
  const monthSpend = useMemo(
    () => getMonthSpendByCurrency(receipts, currentMonth),
    [receipts, currentMonth]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return receipts.filter((r) => {
      if (selectedCategory !== 'All' && r.category !== selectedCategory) return false;
      if (!q) return true;
      if (r.store.toLowerCase().includes(q)) return true;
      if (r.category.toLowerCase().includes(q)) return true;
      if (r.notes.toLowerCase().includes(q)) return true;
      if (r.date.includes(q)) return true;
      return r.items.some(
        (it) =>
          it.normalizedName.toLowerCase().includes(q) || it.rawName.toLowerCase().includes(q)
      );
    });
  }, [receipts, query, selectedCategory]);

  const handleDeleteClick = async (receipt: Receipt) => {
    const ok = window.confirm(
      `Delete receipt from ${receipt.store} (${receipt.date}, ${formatMoney(
        receipt.total,
        receipt.currency
      )}) from Google Sheets?`
    );
    if (!ok) return;
    setDeletingId(receipt.id);
    try {
      await onDelete(receipt);
    } finally {
      setDeletingId(null);
    }
  };

  if (!configured) {
    return (
      <div className="card setup-banner">
        <div>
          <h3>No Google Sheet connected</h3>
          <p className="muted">Configure your Apps Script URL and passcode in Settings to view saved receipts.</p>
        </div>
        <button type="button" className="btn btn-primary" onClick={onGoSettings}>
          Open Settings
        </button>
      </div>
    );
  }

  return (
    <div className="tab-stack">
      {/* KPI & Export Strip */}
      <div className="card summary-strip">
        <div className="summary-strip-metrics">
          <div>
            <span className="muted-xs">This Month ({currentMonth})</span>
            <div className="metric-values">
              {monthSpend.length > 0 ? (
                monthSpend.map((m) => (
                  <strong key={m.currency} className="metric-pill">
                    {formatMoney(m.total, m.currency)}
                  </strong>
                ))
              ) : (
                <strong>No bills yet</strong>
              )}
            </div>
          </div>
          <div>
            <span className="muted-xs">Total Saved</span>
            <div className="metric-sub">
              <strong>{receipts.length}</strong> bills · <strong>{items.length}</strong> items
            </div>
          </div>
        </div>

        <div className="inline-actions">
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => void onRefresh()}
            disabled={loading}
          >
            <RefreshCw size={14} className={loading ? 'spin' : ''} />
            Sync
          </button>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => downloadLocalXlsx(receipts, items)}
            disabled={receipts.length === 0}
          >
            <Download size={14} />
            Export .xlsx
          </button>
          {meta?.exportXlsxUrl && (
            <a
              href={meta.exportXlsxUrl}
              target="_blank"
              rel="noreferrer"
              className="btn btn-ghost btn-sm"
            >
              Sheet .xlsx
            </a>
          )}
        </div>
      </div>

      {/* Search & Category Filters */}
      <div className="search-bar">
        <Search size={17} className="search-icon" />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search store, item, date, or note…"
        />
      </div>

      <div className="chip-row">
        {['All', ...CATEGORIES].map((cat) => (
          <button
            key={cat}
            type="button"
            className={`chip ${selectedCategory === cat ? 'chip-active' : ''}`}
            onClick={() => setSelectedCategory(cat)}
          >
            {cat}
          </button>
        ))}
      </div>

      {/* Receipt List */}
      {filtered.length === 0 ? (
        <div className="card empty-state">
          <p className="muted">
            {loading
              ? 'Loading receipts from Google Sheets…'
              : receipts.length === 0
                ? 'No bills saved yet. Scan your first receipt in the Scan tab!'
                : 'No receipts match your filter.'}
          </p>
        </div>
      ) : (
        <div className="list-stack">
          {filtered.map((receipt) => {
            const isExpanded = expandedId === receipt.id;
            const math = computeReceiptMath(receipt);
            return (
              <div key={receipt.id} className="card receipt-card">
                <button
                  type="button"
                  className="receipt-card-toggle"
                  onClick={() => setExpandedId(isExpanded ? null : receipt.id)}
                >
                  <div className="receipt-card-left">
                    <div className="receipt-store-row">
                      <strong>{receipt.store}</strong>
                      <span className="pill-cat">{receipt.category}</span>
                      {math.mathMismatch && (
                        <span className="pill-warn" title="Items sum differs from receipt total">
                          <AlertTriangle size={12} /> Check sum
                        </span>
                      )}
                    </div>
                    <div className="muted-sm">
                      {receipt.date} · {receipt.items.length}{' '}
                      {receipt.items.length === 1 ? 'item' : 'items'} · {receipt.paymentMethod}
                    </div>
                  </div>
                  <div className="receipt-card-right">
                    <strong className="receipt-amount">
                      {formatMoney(receipt.total, receipt.currency)}
                    </strong>
                    {isExpanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                  </div>
                </button>

                {isExpanded && (
                  <div className="receipt-details">
                    {receipt.notes && <p className="receipt-notes">Note: {receipt.notes}</p>}

                    <div className="receipt-subtotals">
                      <span>Subtotal: {formatMoney(receipt.subtotal, receipt.currency)}</span>
                      <span>Tax: {formatMoney(receipt.tax, receipt.currency)}</span>
                      {receipt.discount > 0 && (
                        <span>Discount: -{formatMoney(receipt.discount, receipt.currency)}</span>
                      )}
                    </div>

                    {receipt.items.length > 0 ? (
                      <div className="saved-items-list">
                        {receipt.items.map((it, idx) => (
                          <div key={idx} className="line-item-row">
                            <div className="line-item-main">
                              <div className="line-item-name">{it.normalizedName}</div>
                              {it.rawName &&
                                it.rawName.toLowerCase() !== it.normalizedName.toLowerCase() && (
                                  <div className="line-item-raw">{it.rawName}</div>
                                )}
                            </div>
                            <div className="line-item-price">
                              <strong>{formatMoney(it.lineTotal, receipt.currency)}</strong>
                              <span className="muted-xs">
                                {it.qty} {it.unit} × {formatMoney(it.unitPrice, receipt.currency)}
                              </span>
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="muted-sm">No individual line items recorded.</p>
                    )}

                    <div className="inline-actions">
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => onEdit(receipt)}
                      >
                        <Edit3 size={14} />
                        Edit Receipt
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost-danger btn-sm"
                        onClick={() => void handleDeleteClick(receipt)}
                        disabled={deletingId === receipt.id}
                      >
                        <Trash2 size={14} />
                        {deletingId === receipt.id ? 'Deleting…' : 'Delete'}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
