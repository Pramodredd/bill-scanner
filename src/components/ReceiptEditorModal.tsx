import React, { useMemo, useState } from 'react';
import { AlertTriangle, Plus, Save, Trash2, X } from 'lucide-react';
import {
  CATEGORIES,
  COMMON_CURRENCIES,
  PAYMENT_METHODS,
  type Receipt,
  type ReceiptItem,
} from '../types';
import { computeReceiptMath, formatMoney, round2, todayIsoDate } from '../lib/receiptUtils';

interface ReceiptEditorModalProps {
  title: string;
  initialReceipt: Receipt | null;
  defaultCurrency: string;
  knownItemNames: string[];
  saving: boolean;
  onClose: () => void;
  onSave: (receipt: Receipt) => Promise<void>;
}

function createEmptyItem(category: string): ReceiptItem {
  return {
    rawName: '',
    normalizedName: '',
    category,
    qty: 1,
    unit: 'pcs',
    unitPrice: 0,
    lineTotal: 0,
  };
}

function createEmptyReceipt(defaultCurrency: string): Receipt {
  return {
    id: '',
    date: todayIsoDate(),
    store: '',
    category: 'Groceries',
    subtotal: 0,
    tax: 0,
    discount: 0,
    total: 0,
    currency: defaultCurrency || 'EUR',
    paymentMethod: 'Card',
    notes: '',
    items: [createEmptyItem('Groceries')],
  };
}

export const ReceiptEditorModal: React.FC<ReceiptEditorModalProps> = ({
  title,
  initialReceipt,
  defaultCurrency,
  knownItemNames,
  saving,
  onClose,
  onSave,
}) => {
  const [draft, setDraft] = useState<Receipt>(() => {
    if (!initialReceipt) return createEmptyReceipt(defaultCurrency);
    return {
      ...initialReceipt,
      items: initialReceipt.items.map((it) => ({ ...it })),
    };
  });
  const [error, setError] = useState<string | null>(null);

  const math = useMemo(() => computeReceiptMath(draft), [draft]);

  const updateField = <K extends keyof Receipt>(key: K, value: Receipt[K]) => {
    setDraft((prev) => ({ ...prev, [key]: value }));
  };

  const updateItem = (idx: number, patch: Partial<ReceiptItem>) => {
    setDraft((prev) => {
      const nextItems = prev.items.map((it, i) => {
        if (i !== idx) return it;
        const updated = { ...it, ...patch };
        if ('qty' in patch || 'unitPrice' in patch) {
          updated.lineTotal = round2((Number(updated.qty) || 0) * (Number(updated.unitPrice) || 0));
        }
        return updated;
      });
      return { ...prev, items: nextItems };
    });
  };

  const addItem = () => {
    setDraft((prev) => ({
      ...prev,
      items: [...prev.items, createEmptyItem(prev.category || 'Groceries')],
    }));
  };

  const removeItem = (idx: number) => {
    setDraft((prev) => ({
      ...prev,
      items: prev.items.filter((_, i) => i !== idx),
    }));
  };

  const syncTotalFromItems = () => {
    const computed = round2(math.itemsSum - (Number(draft.discount) || 0));
    setDraft((prev) => ({
      ...prev,
      subtotal: math.itemsSum,
      total: Math.max(0, computed),
    }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!draft.store.trim()) {
      setError('Please enter a store or merchant name.');
      return;
    }

    const cleanedItems = draft.items
      .filter((it) => it.normalizedName.trim() || it.rawName.trim())
      .map((it) => {
        const normalizedName = it.normalizedName.trim() || it.rawName.trim();
        const rawName = it.rawName.trim() || normalizedName;
        return {
          ...it,
          rawName,
          normalizedName,
          category: it.category || draft.category || 'Other',
          qty: Number(it.qty) || 1,
          unit: it.unit.trim() || 'pcs',
          unitPrice: round2(Number(it.unitPrice) || 0),
          lineTotal: round2(Number(it.lineTotal) || 0),
        };
      });

    const payload: Receipt = {
      ...draft,
      store: draft.store.trim(),
      currency: (draft.currency.trim().toUpperCase() || defaultCurrency || 'EUR').slice(0, 3),
      subtotal: round2(Number(draft.subtotal) || 0),
      tax: round2(Number(draft.tax) || 0),
      discount: round2(Number(draft.discount) || 0),
      total: round2(Number(draft.total) || 0),
      notes: draft.notes.trim(),
      items: cleanedItems,
    };

    try {
      await onSave(payload);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save receipt.');
    }
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label={title}>
      <div className="modal-sheet">
        <div className="modal-header">
          <h2>{title}</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={20} />
          </button>
        </div>

        <form className="modal-body" onSubmit={handleSubmit}>
          {error && (
            <div className="alert alert-danger">
              <AlertTriangle size={16} />
              <span>{error}</span>
            </div>
          )}

          <div className="form-grid">
            <label className="field field-span-2">
              <span>Store / Merchant</span>
              <input
                type="text"
                value={draft.store}
                onChange={(e) => updateField('store', e.target.value)}
                placeholder="e.g., REWE, Lidl, Trader Joe's"
                required
              />
            </label>

            <label className="field">
              <span>Date</span>
              <input
                type="date"
                value={draft.date}
                onChange={(e) => updateField('date', e.target.value)}
                required
              />
            </label>

            <label className="field">
              <span>Category</span>
              <select
                value={draft.category}
                onChange={(e) => updateField('category', e.target.value)}
              >
                {CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </label>

            <label className="field">
              <span>Currency</span>
              <input
                type="text"
                list="currency-options"
                maxLength={3}
                value={draft.currency}
                onChange={(e) => updateField('currency', e.target.value.toUpperCase())}
              />
              <datalist id="currency-options">
                {COMMON_CURRENCIES.map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
            </label>

            <label className="field">
              <span>Payment Method</span>
              <select
                value={draft.paymentMethod}
                onChange={(e) => updateField('paymentMethod', e.target.value)}
              >
                {PAYMENT_METHODS.map((pm) => (
                  <option key={pm} value={pm}>
                    {pm}
                  </option>
                ))}
              </select>
            </label>

            <label className="field">
              <span>Total Paid</span>
              <input
                type="number"
                step="0.01"
                value={draft.total}
                onChange={(e) => updateField('total', parseFloat(e.target.value) || 0)}
                required
              />
            </label>

            <label className="field">
              <span>Tax</span>
              <input
                type="number"
                step="0.01"
                min="0"
                value={draft.tax}
                onChange={(e) => updateField('tax', parseFloat(e.target.value) || 0)}
              />
            </label>

            <label className="field">
              <span>Discount</span>
              <input
                type="number"
                step="0.01"
                min="0"
                value={draft.discount}
                onChange={(e) => updateField('discount', parseFloat(e.target.value) || 0)}
              />
            </label>

            <label className="field field-span-2">
              <span>Notes</span>
              <input
                type="text"
                value={draft.notes}
                onChange={(e) => updateField('notes', e.target.value)}
                placeholder="Optional note (e.g. weekly shop, warranty)"
              />
            </label>
          </div>

          <div className="editor-section-header">
            <div>
              <h3>Line Items ({draft.items.length})</h3>
              <p className="muted-sm">
                Items sum: <strong>{formatMoney(math.itemsSum, draft.currency)}</strong>
                {math.mathMismatch && (
                  <span className="mismatch-inline">
                    {' '}
                    · differs from total by {formatMoney(Math.abs(math.difference), draft.currency)}
                  </span>
                )}
              </p>
            </div>
            <div className="editor-header-actions">
              {math.mathMismatch && (
                <button type="button" className="btn btn-ghost btn-sm" onClick={syncTotalFromItems}>
                  Match Total
                </button>
              )}
              <button type="button" className="btn btn-secondary btn-sm" onClick={addItem}>
                <Plus size={15} />
                Add Item
              </button>
            </div>
          </div>

          <datalist id="known-normalized-items">
            {knownItemNames.map((name) => (
              <option key={name} value={name} />
            ))}
          </datalist>

          <div className="editor-items-list">
            {draft.items.map((item, idx) => (
              <div key={idx} className="editor-item-card">
                <div className="editor-item-top">
                  <label className="field grow">
                    <span>Normalized Product Name (for Price Tracker)</span>
                    <input
                      type="text"
                      list="known-normalized-items"
                      value={item.normalizedName}
                      onChange={(e) => updateItem(idx, { normalizedName: e.target.value })}
                      placeholder="e.g., Whole Milk 1L"
                    />
                  </label>
                  <button
                    type="button"
                    className="icon-btn icon-btn-danger"
                    onClick={() => removeItem(idx)}
                    aria-label="Remove item"
                  >
                    <Trash2 size={16} />
                  </button>
                </div>

                <div className="editor-item-row-2">
                  <label className="field grow">
                    <span>Receipt Text</span>
                    <input
                      type="text"
                      value={item.rawName}
                      onChange={(e) => updateItem(idx, { rawName: e.target.value })}
                      placeholder="Raw label printed on bill"
                    />
                  </label>
                  <label className="field">
                    <span>Category</span>
                    <select
                      value={item.category || draft.category}
                      onChange={(e) => updateItem(idx, { category: e.target.value })}
                    >
                      {CATEGORIES.map((cat) => (
                        <option key={cat} value={cat}>
                          {cat}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                <div className="editor-item-nums">
                  <label className="field">
                    <span>Qty</span>
                    <input
                      type="number"
                      step="0.001"
                      value={item.qty}
                      onChange={(e) => updateItem(idx, { qty: parseFloat(e.target.value) || 0 })}
                    />
                  </label>
                  <label className="field">
                    <span>Unit</span>
                    <input
                      type="text"
                      value={item.unit}
                      onChange={(e) => updateItem(idx, { unit: e.target.value })}
                      placeholder="pcs"
                    />
                  </label>
                  <label className="field">
                    <span>Unit Price</span>
                    <input
                      type="number"
                      step="0.01"
                      value={item.unitPrice}
                      onChange={(e) =>
                        updateItem(idx, { unitPrice: parseFloat(e.target.value) || 0 })
                      }
                    />
                  </label>
                  <label className="field">
                    <span>Line Total</span>
                    <input
                      type="number"
                      step="0.01"
                      value={item.lineTotal}
                      onChange={(e) =>
                        updateItem(idx, { lineTotal: parseFloat(e.target.value) || 0 })
                      }
                    />
                  </label>
                </div>
              </div>
            ))}
          </div>

          <div className="modal-footer">
            <button type="button" className="btn btn-ghost" onClick={onClose} disabled={saving}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={saving}>
              <Save size={16} />
              {saving ? 'Saving…' : 'Save to Google Sheet'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
