import * as XLSX from 'xlsx';
import type { PriceGroup, Receipt, ReceiptItem } from '../types';

export function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function round3(n: number): number {
  return Math.round(n * 1000) / 1000;
}

export function formatMoney(amount: number, currency: string): string {
  const safeCur = (currency || 'EUR').toUpperCase();
  try {
    return new Intl.NumberFormat(undefined, {
      style: 'currency',
      currency: safeCur,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(amount);
  } catch {
    return `${safeCur} ${amount.toFixed(2)}`;
  }
}

export function todayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function computeReceiptMath(receipt: Pick<Receipt, 'items' | 'total' | 'tax' | 'discount'>): {
  itemsSum: number;
  mathMismatch: boolean;
  difference: number;
} {
  const items = receipt.items || [];
  const itemsSum = round2(items.reduce((acc, it) => acc + (Number(it.lineTotal) || 0), 0));
  const total = Number(receipt.total) || 0;
  const tax = Number(receipt.tax) || 0;
  const discount = Number(receipt.discount) || 0;

  const candidates = [
    itemsSum - total,
    itemsSum - discount - total,
    itemsSum + tax - discount - total,
  ];
  let bestDiff = candidates[0];
  for (const c of candidates) {
    if (Math.abs(c) < Math.abs(bestDiff)) {
      bestDiff = c;
    }
  }

  return {
    itemsSum,
    mathMismatch: items.length > 0 && Math.abs(bestDiff) > 0.05,
    difference: round2(bestDiff),
  };
}

export function hydrateReceipts(
  rawReceipts: Omit<Receipt, 'items'>[],
  rawItems: Required<ReceiptItem>[]
): Receipt[] {
  const byReceipt = new Map<string, ReceiptItem[]>();
  for (const item of rawItems) {
    const list = byReceipt.get(item.receiptId) ?? [];
    list.push(item);
    byReceipt.set(item.receiptId, list);
  }

  return rawReceipts
    .map((r) => ({
      ...r,
      items: byReceipt.get(r.id) ?? [],
    }))
    .sort((a, b) => {
      if (a.date !== b.date) return b.date.localeCompare(a.date);
      return (b.createdAt || '').localeCompare(a.createdAt || '');
    });
}

export function aggregatePriceGroups(items: Required<ReceiptItem>[]): PriceGroup[] {
  const map = new Map<string, PriceGroup>();

  for (const it of items) {
    const norm = (it.normalizedName || it.rawName || '').trim();
    if (!norm || !(it.unitPrice > 0)) continue;
    const currency = (it.currency || 'EUR').toUpperCase();
    const key = `${norm.toLowerCase()}||${currency}`;

    let group = map.get(key);
    if (!group) {
      group = {
        key,
        normalizedName: norm,
        currency,
        category: it.category || 'Other',
        count: 0,
        minPrice: it.unitPrice,
        maxPrice: it.unitPrice,
        avgPrice: 0,
        latestPrice: it.unitPrice,
        previousPrice: null,
        latestDate: it.date,
        latestStore: it.store,
        lowestStore: it.store,
        unit: it.unit || 'pcs',
        observations: [],
      };
      map.set(key, group);
    }

    group.observations.push({
      receiptId: it.receiptId,
      date: it.date,
      store: it.store,
      rawName: it.rawName,
      qty: it.qty,
      unit: it.unit || 'pcs',
      unitPrice: it.unitPrice,
      lineTotal: it.lineTotal,
    });
  }

  const groups: PriceGroup[] = [];
  for (const group of map.values()) {
    group.observations.sort((a, b) => a.date.localeCompare(b.date));
    group.count = group.observations.length;

    let sum = 0;
    let minP = Infinity;
    let maxP = -Infinity;
    let lowestStore = group.observations[0].store;

    for (const obs of group.observations) {
      sum += obs.unitPrice;
      if (obs.unitPrice < minP) {
        minP = obs.unitPrice;
        lowestStore = obs.store;
      }
      if (obs.unitPrice > maxP) {
        maxP = obs.unitPrice;
      }
    }

    const latest = group.observations[group.observations.length - 1];
    const prev = group.observations.length > 1 ? group.observations[group.observations.length - 2] : null;

    group.minPrice = round2(minP);
    group.maxPrice = round2(maxP);
    group.avgPrice = round2(sum / group.count);
    group.latestPrice = round2(latest.unitPrice);
    group.previousPrice = prev ? round2(prev.unitPrice) : null;
    group.latestDate = latest.date;
    group.latestStore = latest.store;
    group.lowestStore = lowestStore;
    group.unit = latest.unit || group.unit;
    groups.push(group);
  }

  return groups.sort((a, b) => {
    if (b.latestDate !== a.latestDate) return b.latestDate.localeCompare(a.latestDate);
    return a.normalizedName.localeCompare(b.normalizedName);
  });
}

export function getMonthSpendByCurrency(
  receipts: Receipt[],
  monthPrefix: string
): Array<{ currency: string; total: number; count: number }> {
  const map = new Map<string, { total: number; count: number }>();
  for (const r of receipts) {
    if (!r.date.startsWith(monthPrefix)) continue;
    const cur = (r.currency || 'EUR').toUpperCase();
    const prev = map.get(cur) ?? { total: 0, count: 0 };
    prev.total = round2(prev.total + (Number(r.total) || 0));
    prev.count += 1;
    map.set(cur, prev);
  }
  return Array.from(map.entries())
    .map(([currency, v]) => ({ currency, total: v.total, count: v.count }))
    .sort((a, b) => b.total - a.total);
}

export function getUniqueNormalizedItemNames(items: Required<ReceiptItem>[]): string[] {
  const counts = new Map<string, number>();
  for (const it of items) {
    const name = (it.normalizedName || '').trim();
    if (!name) continue;
    counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  return Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([name]) => name);
}

export function buildLocalWorkbook(
  receipts: Receipt[],
  items: Required<ReceiptItem>[]
): XLSX.WorkBook {
  const wb = XLSX.utils.book_new();

  const receiptRows = receipts.map((r) => ({
    'Receipt ID': r.id,
    Date: r.date,
    Store: r.store,
    Category: r.category,
    Subtotal: r.subtotal,
    Tax: r.tax,
    Discount: r.discount,
    Total: r.total,
    Currency: r.currency,
    'Payment Method': r.paymentMethod,
    Notes: r.notes,
    'Created At': r.createdAt || '',
    'Updated At': r.updatedAt || '',
  }));

  const itemRows = items.map((it) => ({
    'Receipt ID': it.receiptId,
    Date: it.date,
    Store: it.store,
    'Raw Item Name': it.rawName,
    'Normalized Item': it.normalizedName,
    Category: it.category,
    Qty: it.qty,
    Unit: it.unit,
    'Unit Price': it.unitPrice,
    'Line Total': it.lineTotal,
    Currency: it.currency,
  }));

  const priceGroups = aggregatePriceGroups(items);
  const priceRows = priceGroups.map((g) => ({
    'Normalized Item': g.normalizedName,
    Currency: g.currency,
    Purchases: g.count,
    'Min Unit Price': g.minPrice,
    'Avg Unit Price': g.avgPrice,
    'Max Unit Price': g.maxPrice,
    'Latest Unit Price': g.latestPrice,
    'Latest Date': g.latestDate,
    'Latest Store': g.latestStore,
    'Lowest Price Store': g.lowestStore,
  }));

  const wsReceipts = XLSX.utils.json_to_sheet(
    receiptRows.length > 0 ? receiptRows : [{ 'Receipt ID': '' }]
  );
  const wsItems = XLSX.utils.json_to_sheet(
    itemRows.length > 0 ? itemRows : [{ 'Receipt ID': '' }]
  );
  const wsPrices = XLSX.utils.json_to_sheet(
    priceRows.length > 0 ? priceRows : [{ 'Normalized Item': '' }]
  );

  XLSX.utils.book_append_sheet(wb, wsReceipts, 'Receipts');
  XLSX.utils.book_append_sheet(wb, wsItems, 'Items');
  XLSX.utils.book_append_sheet(wb, wsPrices, 'Price Tracker');

  return wb;
}

export function downloadLocalXlsx(receipts: Receipt[], items: Required<ReceiptItem>[]): void {
  const wb = buildLocalWorkbook(receipts, items);
  const filename = `bill-scanner-export-${todayIsoDate()}.xlsx`;
  XLSX.writeFile(wb, filename);
}
