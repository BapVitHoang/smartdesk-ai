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
  getAuthHeaders,
} from './client';

let localFallbackWorkspaces: Workspace[] = [...INITIAL_WORKSPACES];

export async function getWorkspaces(onToast?: ToastNotifier): Promise<Workspace[]> {
  try {
    const res = await fetchWithTimeout(`${API_BASE_URL}/workspaces`, { method: 'GET' }, 3500);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data: Workspace[] = await res.json();
    localFallbackWorkspaces = [...data];
    return [...data];
  } catch {
    const toastFn = onToast || notifyFallback;
    toastFn('Chế độ ngoại tuyến: Nạp danh sách doanh nghiệp cục bộ.', 'info');
    return [...localFallbackWorkspaces];
  }
}

export async function createWorkspace(
  payload: Partial<Workspace>,
  onToast?: ToastNotifier
): Promise<Workspace> {
  const toastFn = onToast || notifyFallback;
  const cleanSlug = (payload.slug || '').trim().toLowerCase();
  const cleanName = (payload.name || '').trim();
  const cleanPayload = { ...payload, slug: cleanSlug, name: cleanName };

  try {
    const headers = getAuthHeaders({ 'Content-Type': 'application/json' });
    const res = await fetchWithTimeout(
      `${API_BASE_URL}/workspaces`,
      {
        method: 'POST',
        headers,
        body: JSON.stringify(cleanPayload),
      },
      4000
    );
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new ApiError(res.status, err.detail || `Lỗi tạo workspace: HTTP ${res.status}`);
    }
    const data: Workspace = await res.json();
    localFallbackWorkspaces = [
      ...localFallbackWorkspaces.filter((w) => w.id !== data.id && w.slug !== data.slug),
      data,
    ];
    return data;
  } catch (error: any) {
    if (error instanceof ApiError) {
      toastFn(error.detail || `Lỗi tạo doanh nghiệp: HTTP ${error.statusCode}`, 'warning');
      throw error;
    }
    if (!cleanSlug || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(cleanSlug)) {
      const msg = 'Mã slug không hợp lệ. Chỉ dùng chữ thường, số và dấu gạch ngang.';
      toastFn(msg, 'warning');
      throw new ApiError(400, msg);
    }
    if (localFallbackWorkspaces.some((w) => w.slug.toLowerCase() === cleanSlug)) {
      const msg = `Slug '${cleanSlug}' đã tồn tại trong hệ thống.`;
      toastFn(msg, 'warning');
      throw new ApiError(400, msg);
    }
    toastFn(`Tạo doanh nghiệp cục bộ: ${error.message || ''}`, 'warning');
    const newWs: Workspace = {
      id: Date.now(),
      slug: cleanSlug,
      name: cleanName || 'Doanh Nghiệp Mới',
      industry: (payload.industry || 'Chung').trim() || 'Chung',
      persona_name: (payload.persona_name || 'AI Assistant').trim() || 'AI Assistant',
      tone_of_voice: (payload.tone_of_voice || 'Chuyên nghiệp').trim() || 'Chuyên nghiệp',
      business_rules: (payload.business_rules || '').trim(),
      created_at: new Date().toISOString(),
    };
    localFallbackWorkspaces = [...localFallbackWorkspaces, newWs];
    return newWs;
  }
}

export async function updateWorkspace(
  id: number,
  payload: Partial<Workspace>,
  onToast?: ToastNotifier
): Promise<Workspace> {
  const toastFn = onToast || notifyFallback;
  try {
    const headers = getAuthHeaders({ 'Content-Type': 'application/json' });
    const res = await fetchWithTimeout(
      `${API_BASE_URL}/workspaces/${id}`,
      {
        method: 'PUT',
        headers,
        body: JSON.stringify(payload),
      },
      4000
    );
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new ApiError(res.status, err.detail || `Lỗi cập nhật workspace: HTTP ${res.status}`);
    }
    const updated: Workspace = await res.json();
    const idx = localFallbackWorkspaces.findIndex((w) => w.id === id);
    if (idx !== -1) {
      localFallbackWorkspaces[idx] = updated;
    }
    return updated;
  } catch (error: any) {
    if (error instanceof ApiError) {
      toastFn(error.detail || `Lỗi cập nhật doanh nghiệp: HTTP ${error.statusCode}`, 'warning');
      throw error;
    }
    toastFn('Đã cập nhật thông số doanh nghiệp (Chế độ Ngoại tuyến).', 'info');
    const idx = localFallbackWorkspaces.findIndex((w) => w.id === id);
    if (idx !== -1) {
      localFallbackWorkspaces[idx] = { ...localFallbackWorkspaces[idx], ...payload };
      return localFallbackWorkspaces[idx];
    }
    throw new Error('Workspace not found');
  }
}
