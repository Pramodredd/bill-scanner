/**
 * Bill Scanner — Google Apps Script Backend
 *
 * Setup:
 * 1. Create a new Google Sheet, then open Extensions -> Apps Script.
 * 2. Paste this entire file into Code.gs and save.
 * 3. Go to Project Settings (gear icon) -> Script Properties and add:
 *      - APP_PASSCODE    : A strong secret passphrase of your choice
 *      - GEMINI_API_KEY  : Your Google AI Studio Gemini API key
 *      - GEMINI_MODEL    : (Optional) Defaults to "gemini-2.5-flash"
 * 4. Run setupSpreadsheet() once from the toolbar (accept permissions).
 * 5. Click Deploy -> New deployment -> Web app:
 *      - Execute as: Me
 *      - Who has access: Anyone
 * 6. Copy the Web App URL into the Bill Scanner web app Settings tab.
 */

const SHEET_RECEIPTS = 'Receipts';
const SHEET_ITEMS = 'Items';
const SHEET_SUMMARY = 'Summary & Price Tracker';
const DEFAULT_GEMINI_MODEL = 'gemini-2.5-flash';

const CATEGORIES = [
  'Groceries',
  'Dining',
  'Household',
  'Pharmacy',
  'Electronics',
  'Clothing',
  'Transport',
  'Utilities',
  'Entertainment',
  'Other',
];

const RECEIPT_HEADERS = [
  'Receipt ID',
  'Date',
  'Store',
  'Category',
  'Subtotal',
  'Tax',
  'Discount',
  'Total',
  'Currency',
  'Payment Method',
  'Notes',
  'Created At',
  'Updated At',
];

const ITEM_HEADERS = [
  'Receipt ID',
  'Date',
  'Store',
  'Raw Item Name',
  'Normalized Item',
  'Category',
  'Qty',
  'Unit',
  'Unit Price',
  'Line Total',
  'Currency',
];

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('Bill Scanner')
    .addItem('Initialize / Repair Tabs', 'setupSpreadsheet')
    .addItem('Rebuild Summary & Price Tracker', 'rebuildSummarySheet')
    .addToUi();
}

/**
 * Creates and formats the 3 tabs if they do not exist yet.
 * Safe to run multiple times without overwriting existing data.
 */
function setupSpreadsheet() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();

  // 1. Receipts tab
  let receiptsSheet = ss.getSheetByName(SHEET_RECEIPTS);
  if (!receiptsSheet) {
    const firstSheet = ss.getSheets()[0];
    if (firstSheet && firstSheet.getLastRow() === 0 && firstSheet.getName() === 'Sheet1') {
      receiptsSheet = firstSheet;
      receiptsSheet.setName(SHEET_RECEIPTS);
    } else {
      receiptsSheet = ss.insertSheet(SHEET_RECEIPTS);
    }
  }
  ensureHeaders_(receiptsSheet, RECEIPT_HEADERS);
  receiptsSheet.getRange('B2:B').setNumberFormat('@'); // Keep YYYY-MM-DD as plain text
  receiptsSheet.getRange('E2:H').setNumberFormat('#,##0.00');
  setColumnWidths_(receiptsSheet, [130, 105, 180, 120, 95, 85, 95, 100, 80, 120, 220, 165, 165]);

  // 2. Items tab
  let itemsSheet = ss.getSheetByName(SHEET_ITEMS);
  if (!itemsSheet) {
    itemsSheet = ss.insertSheet(SHEET_ITEMS);
  }
  ensureHeaders_(itemsSheet, ITEM_HEADERS);
  itemsSheet.getRange('B2:B').setNumberFormat('@');
  itemsSheet.getRange('G2:G').setNumberFormat('#,##0.###');
  itemsSheet.getRange('I2:J').setNumberFormat('#,##0.00');
  setColumnWidths_(itemsSheet, [130, 105, 160, 220, 210, 120, 75, 70, 95, 100, 80]);

  // 3. Summary & Price Tracker tab
  let summarySheet = ss.getSheetByName(SHEET_SUMMARY);
  if (!summarySheet) {
    summarySheet = ss.insertSheet(SHEET_SUMMARY);
  }
  rebuildSummarySheet();

  return {
    spreadsheetId: ss.getId(),
    spreadsheetName: ss.getName(),
  };
}

function ensureHeaders_(sheet, headers) {
  const existing = sheet.getLastRow() > 0
    ? sheet.getRange(1, 1, 1, headers.length).getValues()[0]
    : [];
  const matches = headers.every(function (h, i) {
    return String(existing[i] || '').trim() === h;
  });

  if (!matches) {
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
  }
  const headerRange = sheet.getRange(1, 1, 1, headers.length);
  headerRange
    .setFontWeight('bold')
    .setBackground('#0f766e')
    .setFontColor('#ffffff')
    .setHorizontalAlignment('left');
  sheet.setFrozenRows(1);
}

function setColumnWidths_(sheet, widths) {
  widths.forEach(function (w, idx) {
    sheet.setColumnWidth(idx + 1, w);
  });
}

function doGet() {
  return jsonResponse_({
    ok: true,
    service: 'bill-scanner',
    version: '1.0.0',
    message: 'Bill Scanner Apps Script Web App is running. Send authenticated POST requests from the web app.',
  });
}

function doPost(e) {
  try {
    if (!e || !e.postData || !e.postData.contents) {
      return jsonResponse_({ ok: false, error: 'Empty request body.' });
    }

    const body = JSON.parse(e.postData.contents);
    const props = PropertiesService.getScriptProperties();
    const configuredPasscode = (props.getProperty('APP_PASSCODE') || '').trim();

    if (!configuredPasscode) {
      return jsonResponse_({
        ok: false,
        error: 'APP_PASSCODE is not configured in Apps Script Project Settings -> Script Properties.',
      });
    }

    const providedPasscode = String(body.passcode || '').trim();
    if (!safeEqual_(providedPasscode, configuredPasscode)) {
      return jsonResponse_({ ok: false, error: 'Invalid passcode.' });
    }

    const action = String(body.action || '');
    switch (action) {
      case 'ping':
        return jsonResponse_(handlePing_());
      case 'list_data':
        return jsonResponse_(handleListData_());
      case 'scan_and_save':
        return jsonResponse_(handleScanAndSave_(body));
      case 'save_receipt':
        return jsonResponse_(handleSaveReceipt_(body));
      case 'update_receipt':
        return jsonResponse_(handleUpdateReceipt_(body));
      case 'delete_receipt':
        return jsonResponse_(handleDeleteReceipt_(body));
      default:
        return jsonResponse_({ ok: false, error: 'Unknown action: ' + action });
    }
  } catch (err) {
    return jsonResponse_({
      ok: false,
      error: err && err.message ? err.message : String(err),
    });
  }
}

function jsonResponse_(payload) {
  return ContentService.createTextOutput(JSON.stringify(payload)).setMimeType(
    ContentService.MimeType.JSON
  );
}

function safeEqual_(a, b) {
  if (a.length !== b.length) return false;
  var diff = 0;
  for (var i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

function ensureTabsReady_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  if (
    !ss.getSheetByName(SHEET_RECEIPTS) ||
    !ss.getSheetByName(SHEET_ITEMS) ||
    !ss.getSheetByName(SHEET_SUMMARY)
  ) {
    setupSpreadsheet();
  }
  return ss;
}

function getSpreadsheetMeta_(ss) {
  const id = ss.getId();
  return {
    spreadsheetId: id,
    spreadsheetName: ss.getName(),
    spreadsheetUrl: ss.getUrl(),
    exportXlsxUrl: 'https://docs.google.com/spreadsheets/d/' + id + '/export?format=xlsx',
  };
}

function handlePing_() {
  const ss = ensureTabsReady_();
  const receiptsSheet = ss.getSheetByName(SHEET_RECEIPTS);
  const itemsSheet = ss.getSheetByName(SHEET_ITEMS);
  const props = PropertiesService.getScriptProperties();

  return Object.assign(
    {
      ok: true,
      hasGeminiKey: Boolean((props.getProperty('GEMINI_API_KEY') || '').trim()),
      geminiModel: (props.getProperty('GEMINI_MODEL') || DEFAULT_GEMINI_MODEL).trim(),
      totalReceipts: Math.max(0, receiptsSheet.getLastRow() - 1),
      totalItems: Math.max(0, itemsSheet.getLastRow() - 1),
    },
    getSpreadsheetMeta_(ss)
  );
}

function handleListData_() {
  const ss = ensureTabsReady_();
  const receipts = readAllReceipts_(ss);
  const items = readAllItems_(ss);

  return Object.assign(
    {
      ok: true,
      receipts: receipts,
      items: items,
    },
    getSpreadsheetMeta_(ss)
  );
}

function handleScanAndSave_(body) {
  const files = Array.isArray(body.files) ? body.files : [];
  if (files.length === 0) {
    throw new Error('No receipt image or PDF provided.');
  }

  const ss = ensureTabsReady_();
  const defaultCurrency = sanitizeCurrency_(body.defaultCurrency || 'EUR');
  const existingItems = readAllItems_(ss);
  const knownNormalizedNames = extractTopKnownItemNames_(existingItems, 80);

  const parsed = callGeminiReceiptParser_(files, defaultCurrency, knownNormalizedNames);

  const lock = LockService.getScriptLock();
  lock.waitLock(25000);
  try {
    const existingReceipts = readAllReceipts_(ss);
    const duplicate = findDuplicateReceipt_(existingReceipts, parsed);
    const mathInfo = computeReceiptMath_(parsed);

    if (duplicate && !body.forceSave) {
      return {
        ok: true,
        status: 'duplicate_detected',
        parsed: parsed,
        duplicateOf: duplicate,
        itemsSum: mathInfo.itemsSum,
        mathMismatch: mathInfo.mathMismatch,
      };
    }

    const saved = insertReceiptAndItems_(ss, parsed);
    rebuildSummarySheet();

    return Object.assign(
      {
        ok: true,
        status: 'saved',
        receipt: saved,
        itemsSum: mathInfo.itemsSum,
        mathMismatch: mathInfo.mathMismatch,
      },
      getSpreadsheetMeta_(ss)
    );
  } finally {
    lock.releaseLock();
  }
}

function handleSaveReceipt_(body) {
  if (!body.receipt) {
    throw new Error('Missing receipt payload.');
  }

  const ss = ensureTabsReady_();
  const normalized = sanitizeReceiptPayload_(body.receipt, body.defaultCurrency || 'EUR');
  const mathInfo = computeReceiptMath_(normalized);

  const lock = LockService.getScriptLock();
  lock.waitLock(25000);
  try {
    if (!body.forceSave) {
      const existingReceipts = readAllReceipts_(ss);
      const duplicate = findDuplicateReceipt_(existingReceipts, normalized);
      if (duplicate) {
        return {
          ok: true,
          status: 'duplicate_detected',
          parsed: normalized,
          duplicateOf: duplicate,
          itemsSum: mathInfo.itemsSum,
          mathMismatch: mathInfo.mathMismatch,
        };
      }
    }

    const saved = insertReceiptAndItems_(ss, normalized);
    rebuildSummarySheet();

    return Object.assign(
      {
        ok: true,
        status: 'saved',
        receipt: saved,
        itemsSum: mathInfo.itemsSum,
        mathMismatch: mathInfo.mathMismatch,
      },
      getSpreadsheetMeta_(ss)
    );
  } finally {
    lock.releaseLock();
  }
}

function handleUpdateReceipt_(body) {
  if (!body.receipt || !body.receipt.id) {
    throw new Error('Missing receipt or receipt.id for update.');
  }

  const ss = ensureTabsReady_();
  const receiptId = String(body.receipt.id).trim();
  const normalized = sanitizeReceiptPayload_(body.receipt, body.defaultCurrency || 'EUR');
  normalized.id = receiptId;

  const lock = LockService.getScriptLock();
  lock.waitLock(25000);
  try {
    const existing = readAllReceipts_(ss).filter(function (r) {
      return r.id === receiptId;
    })[0];

    const nowIso = new Date().toISOString();
    normalized.createdAt = existing ? existing.createdAt : nowIso;
    normalized.updatedAt = nowIso;

    deleteRowsByReceiptId_(ss.getSheetByName(SHEET_RECEIPTS), receiptId);
    deleteRowsByReceiptId_(ss.getSheetByName(SHEET_ITEMS), receiptId);

    const saved = writeReceiptAndItemsRows_(ss, normalized);
    rebuildSummarySheet();

    return {
      ok: true,
      receipt: saved,
    };
  } finally {
    lock.releaseLock();
  }
}

function handleDeleteReceipt_(body) {
  const receiptId = String(body.receiptId || '').trim();
  if (!receiptId) {
    throw new Error('Missing receiptId.');
  }

  const ss = ensureTabsReady_();
  const lock = LockService.getScriptLock();
  lock.waitLock(25000);
  try {
    const deletedReceipts = deleteRowsByReceiptId_(ss.getSheetByName(SHEET_RECEIPTS), receiptId);
    const deletedItems = deleteRowsByReceiptId_(ss.getSheetByName(SHEET_ITEMS), receiptId);
    rebuildSummarySheet();

    return {
      ok: true,
      receiptId: receiptId,
      deletedReceipts: deletedReceipts,
      deletedItems: deletedItems,
    };
  } finally {
    lock.releaseLock();
  }
}

function insertReceiptAndItems_(ss, parsed) {
  const nowIso = new Date().toISOString();
  const receipt = Object.assign({}, parsed, {
    id: generateReceiptId_(parsed.date),
    createdAt: nowIso,
    updatedAt: nowIso,
  });
  return writeReceiptAndItemsRows_(ss, receipt);
}

function writeReceiptAndItemsRows_(ss, receipt) {
  const receiptsSheet = ss.getSheetByName(SHEET_RECEIPTS);
  const itemsSheet = ss.getSheetByName(SHEET_ITEMS);

  const receiptRow = [
    receipt.id,
    receipt.date,
    receipt.store,
    receipt.category,
    receipt.subtotal,
    receipt.tax,
    receipt.discount,
    receipt.total,
    receipt.currency,
    receipt.paymentMethod,
    receipt.notes,
    receipt.createdAt,
    receipt.updatedAt,
  ];

  const nextReceiptRow = receiptsSheet.getLastRow() + 1;
  receiptsSheet.getRange(nextReceiptRow, 1, 1, RECEIPT_HEADERS.length).setValues([receiptRow]);
  receiptsSheet.getRange(nextReceiptRow, 2).setNumberFormat('@');
  receiptsSheet.getRange(nextReceiptRow, 5, 1, 4).setNumberFormat('#,##0.00');

  const items = Array.isArray(receipt.items) ? receipt.items : [];
  if (items.length > 0) {
    const itemRows = items.map(function (item) {
      return [
        receipt.id,
        receipt.date,
        receipt.store,
        item.rawName,
        item.normalizedName,
        item.category,
        item.qty,
        item.unit,
        item.unitPrice,
        item.lineTotal,
        receipt.currency,
      ];
    });
    const nextItemRow = itemsSheet.getLastRow() + 1;
    itemsSheet.getRange(nextItemRow, 1, itemRows.length, ITEM_HEADERS.length).setValues(itemRows);
    itemsSheet.getRange(nextItemRow, 2, itemRows.length, 1).setNumberFormat('@');
    itemsSheet.getRange(nextItemRow, 7, itemRows.length, 1).setNumberFormat('#,##0.###');
    itemsSheet.getRange(nextItemRow, 9, itemRows.length, 2).setNumberFormat('#,##0.00');
  }

  return receipt;
}

function deleteRowsByReceiptId_(sheet, receiptId) {
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return 0;

  const ids = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
  var deleted = 0;
  for (var i = ids.length - 1; i >= 0; i--) {
    if (String(ids[i][0]).trim() === receiptId) {
      sheet.deleteRow(i + 2);
      deleted++;
    }
  }
  return deleted;
}

function readAllReceipts_(ss) {
  const sheet = ss.getSheetByName(SHEET_RECEIPTS);
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return [];

  const values = sheet.getRange(2, 1, lastRow - 1, RECEIPT_HEADERS.length).getValues();
  const tz = ss.getSpreadsheetTimeZone();

  return values
    .filter(function (row) {
      return String(row[0] || '').trim() !== '';
    })
    .map(function (row) {
      return {
        id: String(row[0] || '').trim(),
        date: formatDateCell_(row[1], tz),
        store: String(row[2] || '').trim(),
        category: String(row[3] || 'Other').trim(),
        subtotal: toNumber_(row[4]),
        tax: toNumber_(row[5]),
        discount: toNumber_(row[6]),
        total: toNumber_(row[7]),
        currency: sanitizeCurrency_(row[8] || 'EUR'),
        paymentMethod: String(row[9] || 'Unknown').trim(),
        notes: String(row[10] || '').trim(),
        createdAt: String(row[11] || ''),
        updatedAt: String(row[12] || ''),
      };
    });
}

function readAllItems_(ss) {
  const sheet = ss.getSheetByName(SHEET_ITEMS);
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return [];

  const values = sheet.getRange(2, 1, lastRow - 1, ITEM_HEADERS.length).getValues();
  const tz = ss.getSpreadsheetTimeZone();

  return values
    .filter(function (row) {
      return String(row[0] || '').trim() !== '';
    })
    .map(function (row) {
      return {
        receiptId: String(row[0] || '').trim(),
        date: formatDateCell_(row[1], tz),
        store: String(row[2] || '').trim(),
        rawName: String(row[3] || '').trim(),
        normalizedName: String(row[4] || row[3] || '').trim(),
        category: String(row[5] || 'Other').trim(),
        qty: toNumber_(row[6], 1),
        unit: String(row[7] || 'pcs').trim(),
        unitPrice: toNumber_(row[8]),
        lineTotal: toNumber_(row[9]),
        currency: sanitizeCurrency_(row[10] || 'EUR'),
      };
    });
}

function formatDateCell_(val, tz) {
  if (val instanceof Date) {
    return Utilities.formatDate(val, tz, 'yyyy-MM-dd');
  }
  const s = String(val || '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const parsed = new Date(s);
  if (!isNaN(parsed.getTime())) {
    return Utilities.formatDate(parsed, tz, 'yyyy-MM-dd');
  }
  return Utilities.formatDate(new Date(), tz, 'yyyy-MM-dd');
}

function generateReceiptId_(dateStr) {
  const compactDate = String(dateStr || '').replace(/[^0-9]/g, '').slice(0, 8) || '00000000';
  const rand = Utilities.getUuid().replace(/-/g, '').slice(0, 6).toUpperCase();
  return 'RCP-' + compactDate + '-' + rand;
}

function normalizeStoreKey_(store) {
  return String(store || '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

function findDuplicateReceipt_(existingReceipts, candidate) {
  const candStore = normalizeStoreKey_(candidate.store);
  const candDate = String(candidate.date || '').trim();
  const candTotal = toNumber_(candidate.total);

  for (var i = 0; i < existingReceipts.length; i++) {
    var r = existingReceipts[i];
    if (
      r.date === candDate &&
      normalizeStoreKey_(r.store) === candStore &&
      Math.abs(toNumber_(r.total) - candTotal) <= 0.02
    ) {
      return r;
    }
  }
  return null;
}

function computeReceiptMath_(receipt) {
  const items = Array.isArray(receipt.items) ? receipt.items : [];
  const itemsSum = round2_(
    items.reduce(function (sum, item) {
      return sum + toNumber_(item.lineTotal);
    }, 0)
  );

  // Prices on receipts may already include tax (e.g. EU VAT) or exclude tax (e.g. US)
  const total = toNumber_(receipt.total);
  const tax = toNumber_(receipt.tax);
  const discount = toNumber_(receipt.discount);

  const diffInclusive = Math.abs(itemsSum - discount - total);
  const diffExclusive = Math.abs(itemsSum + tax - discount - total);
  const diffPlain = Math.abs(itemsSum - total);
  const minDiff = Math.min(diffInclusive, diffExclusive, diffPlain);

  return {
    itemsSum: itemsSum,
    mathMismatch: items.length > 0 && minDiff > 0.05,
  };
}

function extractTopKnownItemNames_(items, limit) {
  const counts = {};
  items.forEach(function (it) {
    const name = String(it.normalizedName || '').trim();
    if (!name) return;
    counts[name] = (counts[name] || 0) + 1;
  });
  return Object.keys(counts)
    .sort(function (a, b) {
      return counts[b] - counts[a];
    })
    .slice(0, limit);
}

/**
 * Calls Gemini API with strict JSON schema to extract receipt header and line items.
 */
function callGeminiReceiptParser_(files, defaultCurrency, knownNormalizedNames) {
  const props = PropertiesService.getScriptProperties();
  const apiKey = (props.getProperty('GEMINI_API_KEY') || '').trim();
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in Apps Script Project Settings -> Script Properties.');
  }

  const model = (props.getProperty('GEMINI_MODEL') || DEFAULT_GEMINI_MODEL).trim();
  const todayStr = Utilities.formatDate(
    new Date(),
    SpreadsheetApp.getActiveSpreadsheet().getSpreadsheetTimeZone(),
    'yyyy-MM-dd'
  );

  const knownHint =
    knownNormalizedNames.length > 0
      ? '\nExisting normalized item names already in the user\'s sheet (REUSE an exact name from this list whenever a receipt item is clearly the same product):\n- ' +
        knownNormalizedNames.join('\n- ')
      : '';

  const prompt = [
    'You are an expert financial receipt and invoice parser.',
    'Extract all structured fields and every individual line item from the attached receipt image(s) or PDF.',
    'Rules:',
    '1. If multiple images are attached, they are sequential photos of ONE long receipt — stitch them together and deduplicate any overlapping lines.',
    '2. Date must be YYYY-MM-DD. If the receipt has no readable date, use ' + todayStr + '.',
    '3. Currency must be a 3-letter ISO 4217 code (e.g., EUR, USD, GBP, INR, CHF). If unclear, default to ' + defaultCurrency + '.',
    '4. Category must be one of: ' + CATEGORIES.join(', ') + '.',
    '5. For each item:',
    '   - rawName: exact text printed on the receipt.',
    '   - normalizedName: clean, human-readable product name in Title Case with pack size if shown (e.g., "Whole Milk 1L", "Bananas", "Extra Virgin Olive Oil 500ml"), stripping store codes/abbreviations.',
    '   - qty: numeric quantity (use weight in kg/g/lb if sold by weight; otherwise item count, default 1).',
    '   - unit: short unit like "pcs", "kg", "g", "L", "ml", "lb", "pack".',
    '   - unitPrice: price per single unit/kg (always positive unless it is a discount/deposit return line).',
    '   - lineTotal: final line amount (qty * unitPrice, negative for discounts/deposit returns like Pfand return).',
    '6. Make sure total reflects the final amount paid on the receipt. Discount should be a positive number if a receipt-level discount is shown.',
    '7. Never invent items that are not on the bill.',
    knownHint,
  ].join('\n');

  const parts = [{ text: prompt }];
  files.forEach(function (file) {
    parts.push({
      inline_data: {
        mime_type: String(file.mimeType || 'image/jpeg'),
        data: String(file.base64 || ''),
      },
    });
  });

  const payload = {
    contents: [{ role: 'user', parts: parts }],
    generationConfig: {
      temperature: 0.1,
      responseMimeType: 'application/json',
      responseSchema: {
        type: 'OBJECT',
        properties: {
          store: { type: 'STRING' },
          date: { type: 'STRING' },
          category: { type: 'STRING' },
          currency: { type: 'STRING' },
          subtotal: { type: 'NUMBER' },
          tax: { type: 'NUMBER' },
          discount: { type: 'NUMBER' },
          total: { type: 'NUMBER' },
          paymentMethod: { type: 'STRING' },
          notes: { type: 'STRING' },
          items: {
            type: 'ARRAY',
            items: {
              type: 'OBJECT',
              properties: {
                rawName: { type: 'STRING' },
                normalizedName: { type: 'STRING' },
                category: { type: 'STRING' },
                qty: { type: 'NUMBER' },
                unit: { type: 'STRING' },
                unitPrice: { type: 'NUMBER' },
                lineTotal: { type: 'NUMBER' },
              },
              required: ['rawName', 'normalizedName', 'qty', 'unit', 'unitPrice', 'lineTotal'],
            },
          },
        },
        required: ['store', 'date', 'category', 'currency', 'total', 'items'],
      },
    },
  };

  const url =
    'https://generativelanguage.googleapis.com/v1beta/models/' +
    encodeURIComponent(model) +
    ':generateContent?key=' +
    encodeURIComponent(apiKey);

  const response = UrlFetchApp.fetch(url, {
    method: 'post',
    contentType: 'application/json',
    payload: JSON.stringify(payload),
    muteHttpExceptions: true,
  });

  const code = response.getResponseCode();
  const text = response.getContentText();
  if (code < 200 || code >= 300) {
    throw new Error('Gemini API error (' + code + '): ' + text.slice(0, 400));
  }

  const parsedResp = JSON.parse(text);
  const candidate = parsedResp.candidates && parsedResp.candidates[0];
  const rawJson =
    candidate &&
    candidate.content &&
    candidate.content.parts &&
    candidate.content.parts[0] &&
    candidate.content.parts[0].text;

  if (!rawJson) {
    throw new Error('Gemini returned an empty response. Try a clearer photo.');
  }

  const extracted = JSON.parse(rawJson);
  return sanitizeReceiptPayload_(extracted, defaultCurrency);
}

function sanitizeReceiptPayload_(raw, defaultCurrency) {
  const tz = SpreadsheetApp.getActiveSpreadsheet().getSpreadsheetTimeZone();
  const currency = sanitizeCurrency_(raw.currency || defaultCurrency || 'EUR');
  const receiptCategory = sanitizeCategory_(raw.category);

  const items = (Array.isArray(raw.items) ? raw.items : [])
    .filter(function (it) {
      return it && (String(it.rawName || '').trim() || String(it.normalizedName || '').trim());
    })
    .map(function (it) {
      const qty = toNumber_(it.qty, 1) || 1;
      var unitPrice = toNumber_(it.unitPrice, 0);
      var lineTotal = toNumber_(it.lineTotal, 0);
      if (lineTotal === 0 && unitPrice !== 0) {
        lineTotal = round2_(qty * unitPrice);
      } else if (unitPrice === 0 && lineTotal !== 0 && qty !== 0) {
        unitPrice = round2_(lineTotal / qty);
      }

      const rawName = String(it.rawName || it.normalizedName || '').trim();
      const normalizedName = String(it.normalizedName || rawName).trim();

      return {
        rawName: rawName,
        normalizedName: normalizedName,
        category: sanitizeCategory_(it.category || receiptCategory),
        qty: round3_(qty),
        unit: String(it.unit || 'pcs').trim() || 'pcs',
        unitPrice: round2_(unitPrice),
        lineTotal: round2_(lineTotal),
      };
    });

  const itemsSum = round2_(
    items.reduce(function (acc, it) {
      return acc + it.lineTotal;
    }, 0)
  );

  const total = round2_(toNumber_(raw.total, itemsSum));
  const tax = round2_(Math.max(0, toNumber_(raw.tax, 0)));
  const discount = round2_(Math.max(0, toNumber_(raw.discount, 0)));
  const subtotal = round2_(toNumber_(raw.subtotal, itemsSum || total));

  return {
    id: raw.id ? String(raw.id).trim() : '',
    store: String(raw.store || 'Unknown Store').trim() || 'Unknown Store',
    date: formatDateCell_(raw.date, tz),
    category: receiptCategory,
    currency: currency,
    subtotal: subtotal,
    tax: tax,
    discount: discount,
    total: total,
    paymentMethod: String(raw.paymentMethod || 'Unknown').trim() || 'Unknown',
    notes: String(raw.notes || '').trim(),
    items: items,
  };
}

function sanitizeCategory_(cat) {
  const c = String(cat || '').trim();
  const found = CATEGORIES.filter(function (allowed) {
    return allowed.toLowerCase() === c.toLowerCase();
  })[0];
  return found || 'Other';
}

function sanitizeCurrency_(cur) {
  const c = String(cur || 'EUR')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z]/g, '');
  return c.length === 3 ? c : 'EUR';
}

function toNumber_(val, fallback) {
  if (typeof val === 'number' && !isNaN(val)) return val;
  if (typeof val === 'string') {
    const cleaned = val.replace(/[^0-9.,-]/g, '').replace(',', '.');
    const n = parseFloat(cleaned);
    if (!isNaN(n)) return n;
  }
  return typeof fallback === 'number' ? fallback : 0;
}

function round2_(n) {
  return Math.round(n * 100) / 100;
}

function round3_(n) {
  return Math.round(n * 1000) / 1000;
}

/**
 * Rebuilds the "Summary & Price Tracker" tab with Excel-compatible live formulas
 * (COUNTIFS / SUMIFS / MINIFS / AVERAGEIFS / MAXIFS) plus latest & lowest-price store metadata.
 */
function rebuildSummarySheet() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const summarySheet = ss.getSheetByName(SHEET_SUMMARY) || ss.insertSheet(SHEET_SUMMARY);
  const receipts = readAllReceipts_(ss);
  const items = readAllItems_(ss);

  summarySheet.clear();

  // Header & KPI Strip
  summarySheet.getRange('A1').setValue('Bill Scanner — Finance Summary & Item Price Tracker');
  summarySheet.getRange('A1:J1').merge().setFontSize(14).setFontWeight('bold').setFontColor('#0f766e');

  summarySheet
    .getRange('A3:H3')
    .setValues([
      [
        'Total Receipts',
        '=COUNTA(Receipts!A2:A)',
        'Total Tracked Items',
        '=COUNTA(Items!A2:A)',
        'Distinct Products',
        0,
        'Last Updated',
        Utilities.formatDate(new Date(), ss.getSpreadsheetTimeZone(), 'yyyy-MM-dd HH:mm'),
      ],
    ]);
  summarySheet.getRange('A3').setFontWeight('bold');
  summarySheet.getRange('C3').setFontWeight('bold');
  summarySheet.getRange('E3').setFontWeight('bold');
  summarySheet.getRange('G3').setFontWeight('bold');
  summarySheet.getRange('A3:H3').setBackground('#f1f5f9');

  // Section 1: Monthly Spend by Category & Currency
  var rowCursor = 5;
  summarySheet.getRange(rowCursor, 1).setValue('Monthly Spend by Category & Currency');
  summarySheet.getRange(rowCursor, 1, 1, 5).merge().setFontWeight('bold').setFontSize(11).setFontColor('#0f172a');
  rowCursor++;

  const monthlyHeaders = ['Month (YYYY-MM)', 'Category', 'Currency', 'Receipts', 'Total Spend'];
  summarySheet
    .getRange(rowCursor, 1, 1, monthlyHeaders.length)
    .setValues([monthlyHeaders])
    .setFontWeight('bold')
    .setBackground('#0f766e')
    .setFontColor('#ffffff');
  rowCursor++;

  const monthlyMap = {};
  receipts.forEach(function (r) {
    const month = String(r.date || '').slice(0, 7);
    if (!month) return;
    const key = month + '||' + r.category + '||' + r.currency;
    if (!monthlyMap[key]) {
      monthlyMap[key] = { month: month, category: r.category, currency: r.currency };
    }
  });

  const monthlyKeys = Object.keys(monthlyMap).sort(function (a, b) {
    const ma = monthlyMap[a];
    const mb = monthlyMap[b];
    if (ma.month !== mb.month) return mb.month.localeCompare(ma.month);
    if (ma.currency !== mb.currency) return ma.currency.localeCompare(mb.currency);
    return ma.category.localeCompare(mb.category);
  });

  if (monthlyKeys.length > 0) {
    const monthlyRows = monthlyKeys.map(function (k, idx) {
      const m = monthlyMap[k];
      const rNum = rowCursor + idx;
      return [
        m.month,
        m.category,
        m.currency,
        '=COUNTIFS(Receipts!$B$2:$B$20000, A' + rNum + '&"*", Receipts!$D$2:$D$20000, B' + rNum + ', Receipts!$I$2:$I$20000, C' + rNum + ')',
        '=SUMIFS(Receipts!$H$2:$H$20000, Receipts!$B$2:$B$20000, A' + rNum + '&"*", Receipts!$D$2:$D$20000, B' + rNum + ', Receipts!$I$2:$I$20000, C' + rNum + ')',
      ];
    });
    summarySheet.getRange(rowCursor, 1, monthlyRows.length, 5).setValues(monthlyRows);
    summarySheet.getRange(rowCursor, 1, monthlyRows.length, 1).setNumberFormat('@');
    summarySheet.getRange(rowCursor, 5, monthlyRows.length, 1).setNumberFormat('#,##0.00');
    rowCursor += monthlyRows.length;
  } else {
    summarySheet.getRange(rowCursor, 1).setValue('No receipts saved yet.').setFontStyle('italic').setFontColor('#64748b');
    rowCursor++;
  }

  // Section 2: Item Price Tracker
  rowCursor += 2;
  summarySheet.getRange(rowCursor, 1).setValue('Item Price Tracker (Live Formulas + Lowest/Latest Store)');
  summarySheet.getRange(rowCursor, 1, 1, 10).merge().setFontWeight('bold').setFontSize(11).setFontColor('#0f172a');
  rowCursor++;

  const priceHeaders = [
    'Normalized Item',
    'Currency',
    'Purchases',
    'Min Unit Price',
    'Avg Unit Price',
    'Max Unit Price',
    'Latest Unit Price',
    'Latest Date',
    'Latest Store',
    'Lowest Price Store',
  ];
  summarySheet
    .getRange(rowCursor, 1, 1, priceHeaders.length)
    .setValues([priceHeaders])
    .setFontWeight('bold')
    .setBackground('#0f766e')
    .setFontColor('#ffffff');
  rowCursor++;

  const itemMap = {};
  items.forEach(function (it) {
    if (!it.normalizedName || it.unitPrice <= 0) return;
    const key = it.normalizedName + '||' + it.currency;
    if (!itemMap[key]) {
      itemMap[key] = {
        normalizedName: it.normalizedName,
        currency: it.currency,
        latestDate: it.date,
        latestPrice: it.unitPrice,
        latestStore: it.store,
        lowestPrice: it.unitPrice,
        lowestStore: it.store,
      };
    } else {
      const entry = itemMap[key];
      if (it.date >= entry.latestDate) {
        entry.latestDate = it.date;
        entry.latestPrice = it.unitPrice;
        entry.latestStore = it.store;
      }
      if (it.unitPrice < entry.lowestPrice) {
        entry.lowestPrice = it.unitPrice;
        entry.lowestStore = it.store;
      }
    }
  });

  const itemKeys = Object.keys(itemMap).sort(function (a, b) {
    return itemMap[a].normalizedName.localeCompare(itemMap[b].normalizedName);
  });

  summarySheet.getRange('F3').setValue(itemKeys.length);

  if (itemKeys.length > 0) {
    const priceRows = itemKeys.map(function (k, idx) {
      const e = itemMap[k];
      const rNum = rowCursor + idx;
      return [
        e.normalizedName,
        e.currency,
        '=COUNTIFS(Items!$E$2:$E$50000, A' + rNum + ', Items!$K$2:$K$50000, B' + rNum + ')',
        '=MINIFS(Items!$I$2:$I$50000, Items!$E$2:$E$50000, A' + rNum + ', Items!$K$2:$K$50000, B' + rNum + ')',
        '=AVERAGEIFS(Items!$I$2:$I$50000, Items!$E$2:$E$50000, A' + rNum + ', Items!$K$2:$K$50000, B' + rNum + ')',
        '=MAXIFS(Items!$I$2:$I$50000, Items!$E$2:$E$50000, A' + rNum + ', Items!$K$2:$K$50000, B' + rNum + ')',
        e.latestPrice,
        e.latestDate,
        e.latestStore,
        e.lowestStore,
      ];
    });
    summarySheet.getRange(rowCursor, 1, priceRows.length, 10).setValues(priceRows);
    summarySheet.getRange(rowCursor, 4, priceRows.length, 4).setNumberFormat('#,##0.00');
    summarySheet.getRange(rowCursor, 8, priceRows.length, 1).setNumberFormat('@');
  } else {
    summarySheet.getRange(rowCursor, 1).setValue('No items tracked yet.').setFontStyle('italic').setFontColor('#64748b');
  }

  setColumnWidths_(summarySheet, [220, 110, 95, 115, 115, 115, 120, 110, 150, 150]);
  summarySheet.setFrozenRows(1);
}
