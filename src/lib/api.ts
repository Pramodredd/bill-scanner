import type {
  AppSettings,
  ListDataResponse,
  PingResponse,
  Receipt,
  ScanOrSaveResponse,
  StagedFile,
} from '../types';

/**
 * Sends a CORS-simple POST request to Google Apps Script (text/plain avoids OPTIONS preflight,
 * which Apps Script Web Apps do not handle).
 */
async function postAppsScript<T>(
  settings: AppSettings,
  payload: Record<string, unknown>
): Promise<T> {
  const url = settings.scriptUrl.trim();
  if (!url) {
    throw new Error('Configure your Google Apps Script URL in Settings first.');
  }

  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'text/plain;charset=utf-8',
    },
    body: JSON.stringify({
      ...payload,
      passcode: settings.passcode.trim(),
    }),
    redirect: 'follow',
  });

  if (!res.ok) {
    throw new Error(`Apps Script returned HTTP ${res.status}. Verify deployment access is set to "Anyone".`);
  }

  const text = await res.text();
  let data: Record<string, unknown>;
  try {
    data = JSON.parse(text) as Record<string, unknown>;
  } catch {
    throw new Error(
      'Received an unexpected HTML response from Apps Script. Make sure you deployed as Web App with access "Anyone" and pasted the /exec URL.'
    );
  }

  if (data.ok !== true) {
    throw new Error(String(data.error || 'Apps Script request failed.'));
  }

  return data as T;
}

export function pingBackend(settings: AppSettings): Promise<PingResponse> {
  return postAppsScript<PingResponse>(settings, { action: 'ping' });
}

export function listSheetData(settings: AppSettings): Promise<ListDataResponse> {
  return postAppsScript<ListDataResponse>(settings, { action: 'list_data' });
}

export function scanAndSaveBill(
  settings: AppSettings,
  files: StagedFile[],
  options?: { forceSave?: boolean }
): Promise<ScanOrSaveResponse> {
  return postAppsScript<ScanOrSaveResponse>(settings, {
    action: 'scan_and_save',
    defaultCurrency: settings.defaultCurrency,
    forceSave: Boolean(options?.forceSave),
    files: files.map((f) => ({
      mimeType: f.mimeType,
      base64: f.base64,
    })),
  });
}

export function saveReceipt(
  settings: AppSettings,
  receipt: Omit<Receipt, 'id'> & { id?: string },
  options?: { forceSave?: boolean }
): Promise<ScanOrSaveResponse> {
  return postAppsScript<ScanOrSaveResponse>(settings, {
    action: 'save_receipt',
    defaultCurrency: settings.defaultCurrency,
    forceSave: Boolean(options?.forceSave),
    receipt,
  });
}

export function updateReceipt(
  settings: AppSettings,
  receipt: Receipt
): Promise<{ ok: true; receipt: Receipt }> {
  return postAppsScript<{ ok: true; receipt: Receipt }>(settings, {
    action: 'update_receipt',
    defaultCurrency: settings.defaultCurrency,
    receipt,
  });
}

export function deleteReceipt(
  settings: AppSettings,
  receiptId: string
): Promise<{ ok: true; receiptId: string }> {
  return postAppsScript<{ ok: true; receiptId: string }>(settings, {
    action: 'delete_receipt',
    receiptId,
  });
}
