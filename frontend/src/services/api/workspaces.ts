/**
 * Workspaces & Multi-Tenant Persona API Service
 */

import { Workspace } from '../../types';
import { INITIAL_WORKSPACES } from '../../data';
import {
  API_BASE_URL,
  ApiError,
  ToastNotifier,
  notifyFallback,
  fetchWithTimeout,
  isMockEnabled,
  isNetworkError,
} from './client';

const WORKSPACES_STORAGE_KEY = 'smartdesk_fallback_workspaces_v1';
const REQUEST_TIMEOUT_MS = 25000;
const RECONCILE_TIMEOUT_MS = 12000;

function generateLocalId(): number {
  return Math.floor(100000 + Math.random() * 899999);
}

function loadFallbackWorkspaces(): Workspace[] {
  try {
    const raw = localStorage.getItem(WORKSPACES_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed;
      }
    }
  } catch {
    // Ignore localStorage access or parse errors
  }
  return INITIAL_WORKSPACES.map((ws) => ({ ...ws }));
}

function saveFallbackWorkspaces(list: Workspace[]): void {
  try {
    localStorage.setItem(WORKSPACES_STORAGE_KEY, JSON.stringify(list));
  } catch {
    // Ignore localStorage quota or private-mode errors
  }
}

function parseErrorDetail(err: any, status: number): string {
  if (typeof err?.detail === 'string') return err.detail;
  if (Array.isArray(err?.detail)) {
    return err.detail.map((d: any) => d?.msg || String(d)).join('; ');
  }
  return `HTTP ${status}`;
}

let localFallbackWorkspaces: Workspace[] = loadFallbackWorkspaces();

export async function getWorkspaces(onToast?: ToastNotifier): Promise<Workspace[]> {
  if (isMockEnabled()) {
    return localFallbackWorkspaces;
  }
  try {
    const res = await fetchWithTimeout(
      `${API_BASE_URL}/workspaces`,
      { method: 'GET' },
      REQUEST_TIMEOUT_MS
    );
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new ApiError(res.status, parseErrorDetail(err, res.status));
    }
    const data: Workspace[] = await res.json();
    localFallbackWorkspaces = data;
    saveFallbackWorkspaces(localFallbackWorkspaces);
    return data;
  } catch (error: any) {
    if (error instanceof ApiError && !isNetworkError(error)) {
      const toastFn = onToast || notifyFallback;
      toastFn(
        `Không thể tải danh sách doanh nghiệp (${error.detail}). Đang dùng dữ liệu cục bộ.`,
        'warning'
      );
      return localFallbackWorkspaces;
    }
    const toastFn = onToast || notifyFallback;
    toastFn('Chế độ ngoại tuyến: Nạp danh sách doanh nghiệp cục bộ.', 'info');
    return localFallbackWorkspaces;
  }
}

export async function createWorkspace(
  payload: Partial<Workspace>,
  onToast?: ToastNotifier
): Promise<Workspace> {
  const toastFn = onToast || notifyFallback;
  const normalizedPayload: Partial<Workspace> = {
    ...payload,
    name: typeof payload.name === 'string' ? payload.name.trim() : payload.name,
    slug: typeof payload.slug === 'string' ? payload.slug.trim() : payload.slug,
  };
  const normalizedSlug = (normalizedPayload.slug || '').trim().toLowerCase();

  const buildLocalWorkspace = (): Workspace => {
    const id = generateLocalId();
    return {
      id,
      slug: normalizedPayload.slug || `ws-${id}`,
      name: normalizedPayload.name || 'Doanh Nghiệp Mới',
      industry: normalizedPayload.industry || 'Chung',
      persona_name: normalizedPayload.persona_name || 'AI Assistant',
      tone_of_voice: normalizedPayload.tone_of_voice || 'Chuyên nghiệp',
      business_rules: normalizedPayload.business_rules || '',
      created_at: new Date().toISOString(),
    };
  };

  if (isMockEnabled()) {
    const newWs = buildLocalWorkspace();
    localFallbackWorkspaces = [...localFallbackWorkspaces, newWs];
    saveFallbackWorkspaces(localFallbackWorkspaces);
    return newWs;
  }
  try {
    const res = await fetchWithTimeout(
      `${API_BASE_URL}/workspaces`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(normalizedPayload),
      },
      REQUEST_TIMEOUT_MS
    );
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new ApiError(res.status, parseErrorDetail(err, res.status));
    }
    const data: Workspace = await res.json();
    localFallbackWorkspaces = [
      ...localFallbackWorkspaces.filter((w) => w.id !== data.id),
      data,
    ];
    saveFallbackWorkspaces(localFallbackWorkspaces);
    return data;
  } catch (error: any) {
    if (error instanceof ApiError || !isNetworkError(error)) {
      throw error;
    }
    if (error?.name === 'AbortError' && normalizedSlug) {
      try {
        const reconcileRes = await fetchWithTimeout(
          `${API_BASE_URL}/workspaces`,
          { method: 'GET' },
          RECONCILE_TIMEOUT_MS
        );
        if (reconcileRes.ok) {
          const serverWorkspaces: Workspace[] = await reconcileRes.json();
          if (Array.isArray(serverWorkspaces)) {
            const matched = serverWorkspaces.find(
              (ws) => (ws.slug || '').trim().toLowerCase() === normalizedSlug
            );
            if (matched) {
              localFallbackWorkspaces = serverWorkspaces;
              saveFallbackWorkspaces(localFallbackWorkspaces);
              return matched;
            }
          }
        }
      } catch {
        // Ignore reconciliation errors and proceed to offline fallback
      }
    }
    toastFn(`Tạo doanh nghiệp cục bộ: ${error?.message || 'Mất kết nối máy chủ'}`, 'warning');
    const newWs = buildLocalWorkspace();
    localFallbackWorkspaces = [...localFallbackWorkspaces, newWs];
    saveFallbackWorkspaces(localFallbackWorkspaces);
    return newWs;
  }
}

export async function updateWorkspace(
  id: number,
  payload: Partial<Workspace>,
  onToast?: ToastNotifier
): Promise<Workspace> {
  const toastFn = onToast || notifyFallback;
  const applyLocalUpdate = (): Workspace => {
    const idx = localFallbackWorkspaces.findIndex((w) => w.id === id);
    if (idx === -1) {
      throw new ApiError(404, 'Không tìm thấy doanh nghiệp.');
    }
    const updated = { ...localFallbackWorkspaces[idx], ...payload };
    localFallbackWorkspaces = localFallbackWorkspaces.map((w) =>
      w.id === id ? updated : w
    );
    saveFallbackWorkspaces(localFallbackWorkspaces);
    return updated;
  };

  if (isMockEnabled()) {
    return applyLocalUpdate();
  }
  try {
    const res = await fetchWithTimeout(
      `${API_BASE_URL}/workspaces/${id}`,
      {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      },
      REQUEST_TIMEOUT_MS
    );
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new ApiError(res.status, parseErrorDetail(err, res.status));
    }
    const updated: Workspace = await res.json();
    const exists = localFallbackWorkspaces.some((w) => w.id === updated.id);
    localFallbackWorkspaces = exists
      ? localFallbackWorkspaces.map((w) => (w.id === updated.id ? updated : w))
      : [...localFallbackWorkspaces, updated];
    saveFallbackWorkspaces(localFallbackWorkspaces);
    return updated;
  } catch (error: any) {
    if (error instanceof ApiError || !isNetworkError(error)) {
      throw error;
    }
    toastFn('Đã cập nhật thông số doanh nghiệp (Chế độ Ngoại tuyến).', 'info');
    return applyLocalUpdate();
  }
}
