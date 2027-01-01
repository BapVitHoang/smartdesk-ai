/**
 * HTTP Client, Error Handling, and Authentication State for SmartDesk AI
 */

import { ToastType } from '../../types';

// 1. Base URL Configuration
export const API_BASE_URL: string =
  (import.meta as any).env?.VITE_API_URL || 'http://localhost:8000/api/v1';

// 2. Global Toast Notifier for graceful fallback warnings
export type ToastNotifier = (msg: string, type?: ToastType) => void;
let globalToastNotifier: ToastNotifier | null = null;

export function registerApiToastHandler(fn: ToastNotifier | null): void {
  globalToastNotifier = fn;
}

export function notifyFallback(msg: string, type: ToastType = 'warning'): void {
  if (globalToastNotifier) {
    globalToastNotifier(msg, type);
  }
}

// 3. API Error Definition
export function formatApiErrorDetail(detail: any, fallback: string): string {
  if (!detail) return fallback;
  if (typeof detail === 'string') return detail;
  if (Array.isArray(detail)) {
    const messages = detail
      .map((item) => {
        if (typeof item === 'string') return item;
        if (item && typeof item === 'object') {
          const field = Array.isArray(item.loc)
            ? item.loc.filter((p: any) => p !== 'body').join('.')
            : '';
          const msg = item.msg || item.message || JSON.stringify(item);
          return field ? `${field}: ${msg}` : msg;
        }
        return String(item);
      })
      .filter(Boolean);
    return messages.length > 0 ? messages.join('; ') : fallback;
  }
  if (typeof detail === 'object') {
    return detail.message || detail.detail || fallback;
  }
  return String(detail);
}

export class ApiError extends Error {
  statusCode: number;
  detail: string;

  constructor(statusCode: number, detail: any) {
    const formatted = formatApiErrorDetail(detail, `HTTP ${statusCode}`);
    super(formatted);
    this.name = 'ApiError';
    this.statusCode = statusCode;
    this.detail = formatted;
  }
}

export function isNetworkError(error: any): boolean {
  return (
    error instanceof TypeError ||
    error?.name === 'AbortError' ||
    (typeof error?.message === 'string' &&
      (error.message.includes('Failed to fetch') ||
        error.message.includes('NetworkError') ||
        error.message.includes('aborted') ||
        error.message.includes('fetch failed')))
  );
}

// 4. Token & Auth Storage
const AUTH_TOKEN_KEY = 'smartdesk_access_token';

export function getAuthToken(): string | null {
  try {
    return localStorage.getItem(AUTH_TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setAuthToken(token: string | null): void {
  try {
    if (token) {
      localStorage.setItem(AUTH_TOKEN_KEY, token);
    } else {
      localStorage.removeItem(AUTH_TOKEN_KEY);
    }
  } catch {
    // Ignore localStorage errors in private browsing
  }
}

export function getAuthHeaders(customHeaders: Record<string, string> = {}): Record<string, string> {
  const headers: Record<string, string> = {
    ...customHeaders,
  };
  const token = getAuthToken();
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }
  return headers;
}

// 5. Mock Mode Switch Check
export function isMockEnabled(): boolean {
  return (import.meta as any).env?.VITE_USE_MOCKS === 'true';
}

// 6. Fetch With Timeout Helper
export async function fetchWithTimeout(
  url: string,
  options: RequestInit = {},
  timeoutMs = 5000
): Promise<Response> {
  const controller = new AbortController();
  const externalSignal = options.signal;
  const handleExternalAbort = () => controller.abort();

  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort();
    } else {
      externalSignal.addEventListener('abort', handleExternalAbort, { once: true });
    }
  }

  const timer = setTimeout(() => controller.abort(), timeoutMs);

  // Merge auth headers if available
  const existingHeaders = (options.headers || {}) as Record<string, string>;
  const mergedHeaders = getAuthHeaders(existingHeaders);

  try {
    return await fetch(url, {
      ...options,
      headers: mergedHeaders,
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
    if (externalSignal) {
      externalSignal.removeEventListener('abort', handleExternalAbort);
    }
  }
}
