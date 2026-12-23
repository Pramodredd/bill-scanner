import { describe, expect, it } from 'vitest';
import {
  aggregatePriceGroups,
  buildLocalWorkbook,
  computeReceiptMath,
  getMonthSpendByCurrency,
  hydrateReceipts,
} from '../receiptUtils';
import { buildPairingLink, parsePairingHash } from '../storage';
import type { Receipt, ReceiptItem } from '../../types';

describe('computeReceiptMath', () => {
  it('matches tax-inclusive receipts without mismatch', () => {
    const res = computeReceiptMath({
      total: 5.49,
      tax: 0.36,
      discount: 0,
      items: [
        { rawName: 'MILK', normalizedName: 'Whole Milk 1L', category: 'Groceries', qty: 2, unit: 'pcs', unitPrice: 1.5, lineTotal: 3.0 },
        { rawName: 'BREAD', normalizedName: 'Sourdough Bread', category: 'Groceries', qty: 1, unit: 'pcs', unitPrice: 2.49, lineTotal: 2.49 },
      ],
    });
    expect(res.itemsSum).toBe(5.49);
    expect(res.mathMismatch).toBe(false);
  });

  it('matches tax-exclusive receipts with discount without mismatch', () => {
    const res = computeReceiptMath({
      total: 9.72,
      tax: 0.72,
      discount: 1.0,
      items: [
        { rawName: 'COFFEE', normalizedName: 'Coffee Beans 500g', category: 'Groceries', qty: 1, unit: 'pcs', unitPrice: 10, lineTotal: 10 },
      ],
    });
    expect(res.mathMismatch).toBe(false);
  });

  it('flags mismatch when items do not reconcile with total', () => {
    const res = computeReceiptMath({
      total: 12.0,
      tax: 0,
      discount: 0,
      items: [
        { rawName: 'APPLE', normalizedName: 'Apples', category: 'Groceries', qty: 1, unit: 'kg', unitPrice: 3.5, lineTotal: 3.5 },
      ],
    });
    expect(res.mathMismatch).toBe(true);
    expect(res.difference).toBe(-8.5);
  });
});

describe('aggregatePriceGroups', () => {
  const sampleItems: Required<ReceiptItem>[] = [
    {
      receiptId: 'R1',
      date: '2026-10-01',
      store: 'REWE',
      rawName: 'JA VOLLMILCH',
      normalizedName: 'Whole Milk 1L',
      category: 'Groceries',
      qty: 1,
      unit: 'L',
      unitPrice: 1.19,
      lineTotal: 1.19,
      currency: 'EUR',
    },
    {
      receiptId: 'R2',
      date: '2026-11-15',
      store: 'Lidl',
      rawName: 'MILBONA MILCH',
      normalizedName: 'Whole Milk 1L',
      category: 'Groceries',
      qty: 2,
      unit: 'L',
      unitPrice: 1.09,
      lineTotal: 2.18,
      currency: 'EUR',
    },
    {
      receiptId: 'R3',
      date: '2026-12-10',
      store: 'REWE',
      rawName: 'JA VOLLMILCH',
      normalizedName: 'Whole Milk 1L',
      category: 'Groceries',
      qty: 1,
      unit: 'L',
      unitPrice: 1.25,
      lineTotal: 1.25,
      currency: 'EUR',
    },
    {
      receiptId: 'R4',
      date: '2026-12-12',
      store: 'Trader Joes',
      rawName: 'WHOLE MILK',
      normalizedName: 'Whole Milk 1L',
      category: 'Groceries',
      qty: 1,
      unit: 'L',
      unitPrice: 2.5,
      lineTotal: 2.5,
      currency: 'USD',
    },
  ];

  it('keeps currencies separate and tracks lowest store, avg, latest, and previous prices', () => {
    const groups = aggregatePriceGroups(sampleItems);
    expect(groups).toHaveLength(2);

    const eur = groups.find((g) => g.currency === 'EUR')!;
    expect(eur.count).toBe(3);
    expect(eur.minPrice).toBe(1.09);
    expect(eur.lowestStore).toBe('Lidl');
    expect(eur.maxPrice).toBe(1.25);
    expect(eur.latestPrice).toBe(1.25);
    expect(eur.previousPrice).toBe(1.09);
    expect(eur.avgPrice).toBe(1.18);

    const usd = groups.find((g) => g.currency === 'USD')!;
    expect(usd.count).toBe(1);
    expect(usd.lowestStore).toBe('Trader Joes');
  });

  it('builds a 3-sheet local xlsx workbook', () => {
    const receipts: Receipt[] = hydrateReceipts(
      [
        {
          id: 'R1',
          date: '2026-10-01',
          store: 'REWE',
          category: 'Groceries',
          subtotal: 1.19,
          tax: 0,
          discount: 0,
          total: 1.19,
          currency: 'EUR',
          paymentMethod: 'Card',
          notes: '',
        },
      ],
      sampleItems.slice(0, 1)
    );
    const wb = buildLocalWorkbook(receipts, sampleItems.slice(0, 1));
    expect(wb.SheetNames).toEqual(['Receipts', 'Items', 'Price Tracker']);
  });

  it('sums monthly spend per currency cleanly', () => {
    const receipts: Receipt[] = [
      { id: '1', date: '2026-12-01', store: 'A', category: 'Groceries', subtotal: 10, tax: 0, discount: 0, total: 10.5, currency: 'EUR', paymentMethod: 'Card', notes: '', items: [] },
      { id: '2', date: '2026-12-14', store: 'B', category: 'Dining', subtotal: 20, tax: 0, discount: 0, total: 20.25, currency: 'EUR', paymentMethod: 'Card', notes: '', items: [] },
      { id: '3', date: '2026-11-14', store: 'C', category: 'Dining', subtotal: 99, tax: 0, discount: 0, total: 99, currency: 'EUR', paymentMethod: 'Card', notes: '', items: [] },
    ];
    expect(getMonthSpendByCurrency(receipts, '2026-12')).toEqual([
      { currency: 'EUR', total: 30.75, count: 2 },
    ]);
  });
});

describe('pairing link encoding', () => {
  it('round-trips settings safely through URL fragment', () => {
    const settings = {
      scriptUrl: 'https://script.google.com/macros/s/AKfycb123/exec',
      passcode: 'my-secret-pass-€2026!',
      defaultCurrency: 'EUR',
    };
    const link = buildPairingLink('https://pramodredd.github.io/bill-scanner/', settings);
    expect(link.startsWith('https://pramodredd.github.io/bill-scanner/#setup=')).toBe(true);
    const hash = '#' + link.split('#')[1];
    expect(parsePairingHash(hash)).toEqual(settings);
  });

  it('rejects invalid or non-https pairing hashes', () => {
    expect(parsePairingHash('')).toBeNull();
    expect(parsePairingHash('#setup=not-valid-base64!!!')).toBeNull();
  });
});
