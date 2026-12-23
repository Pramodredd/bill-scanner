import type { AppSettings } from '../types';

const STORAGE_KEY = 'bill_scanner_settings_v1';

export const DEFAULT_SETTINGS: AppSettings = {
  scriptUrl: '',
  passcode: '',
  defaultCurrency: 'EUR',
};

export function loadSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<AppSettings>;
    return {
      scriptUrl: typeof parsed.scriptUrl === 'string' ? parsed.scriptUrl.trim() : '',
      passcode: typeof parsed.passcode === 'string' ? parsed.passcode.trim() : '',
      defaultCurrency:
        typeof parsed.defaultCurrency === 'string' && parsed.defaultCurrency.trim().length === 3
          ? parsed.defaultCurrency.trim().toUpperCase()
          : 'EUR',
    };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(settings: AppSettings): void {
  const cleaned: AppSettings = {
    scriptUrl: settings.scriptUrl.trim(),
    passcode: settings.passcode.trim(),
    defaultCurrency: (settings.defaultCurrency.trim().toUpperCase() || 'EUR').slice(0, 3),
  };
  localStorage.setItem(STORAGE_KEY, JSON.stringify(cleaned));
}

export function clearSettings(): void {
  localStorage.removeItem(STORAGE_KEY);
}

export function isConfigured(settings: AppSettings): boolean {
  return settings.scriptUrl.trim().startsWith('https://') && settings.passcode.trim().length > 0;
}

function toBase64Url(input: string): string {
  const bytes = new TextEncoder().encode(input);
  let binary = '';
  bytes.forEach((b) => {
    binary += String.fromCharCode(b);
  });
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(encoded: string): string {
  const padded = encoded.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((encoded.length + 3) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

/**
 * Encodes settings into a URL hash fragment (#setup=...) so credentials are never sent to GitHub Pages servers.
 */
export function buildPairingLink(baseUrl: string, settings: AppSettings): string {
  const payload = JSON.stringify({
    u: settings.scriptUrl.trim(),
    p: settings.passcode.trim(),
    c: settings.defaultCurrency.trim().toUpperCase() || 'EUR',
  });
  const cleanBase = baseUrl.split('#')[0];
  return `${cleanBase}#setup=${toBase64Url(payload)}`;
}

export function parsePairingHash(hash: string): AppSettings | null {
  if (!hash || !hash.includes('setup=')) return null;
  const match = hash.match(/setup=([A-Za-z0-9_-]+)/);
  if (!match) return null;
  try {
    const decoded = JSON.parse(fromBase64Url(match[1])) as {
      u?: unknown;
      p?: unknown;
      c?: unknown;
    };
    if (typeof decoded.u !== 'string' || typeof decoded.p !== 'string') return null;
    if (!decoded.u.trim().startsWith('https://') || !decoded.p.trim()) return null;
    return {
      scriptUrl: decoded.u.trim(),
      passcode: decoded.p.trim(),
      defaultCurrency:
        typeof decoded.c === 'string' && decoded.c.trim().length === 3
          ? decoded.c.trim().toUpperCase()
          : 'EUR',
    };
  } catch {
    return null;
  }
}
