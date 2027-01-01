/**
 * Support Ticket API Service
 * Handles ticket creation, listing, SLA calculation, and AI Copilot triage.
 */

import {
  Ticket,
  TicketFormData,
  TicketStatus,
  TicketPriority,
  TicketCategory,
  BackendTicketResponse,
} from '../../types';
import { INITIAL_TICKETS } from '../../data';
import {
  API_BASE_URL,
  ApiError,
  ToastNotifier,
  notifyFallback,
  fetchWithTimeout,
  getAuthHeaders,
  getAuthToken,
  isMockEnabled,
  isNetworkError,
} from './client';

// Status Mapping Helpers
export function mapBackendStatusToFrontend(backendStatus: string): TicketStatus {
  const s = (backendStatus || '').toLowerCase();
  if (s === 'in_progress') return 'Pending';
  if (s === 'resolved' || s === 'closed') return 'Resolved';
  return 'Open';
}

export function mapFrontendStatusToBackend(frontendStatus: TicketStatus): string {
  if (frontendStatus === 'Pending') return 'in_progress';
  if (frontendStatus === 'Resolved') return 'resolved';
  return 'open';
}

// SLA & Date Formatting Helpers
export function formatSla(hours: number, priority: string): string {
  const pLevel =
    priority === 'Urgent' ? 'P1' : priority === 'High' ? 'P2' : priority === 'Medium' ? 'P3' : 'P4';
  return `${hours} giờ làm việc (Cam kết SLA ${pLevel})`;
}

export function formatTicketDate(isoDate?: string | null): string {
  if (!isoDate) return 'Vừa xong';
  try {
    const d = new Date(isoDate);
    if (isNaN(d.getTime())) return 'Vừa xong';
    const now = new Date();
    const isToday = d.toDateString() === now.toDateString();
    const timeStr = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    return isToday ? `${timeStr} - Hôm nay` : `${timeStr} - ${d.toLocaleDateString()}`;
  } catch {
    return 'Vừa xong';
  }
}

// Backend -> Frontend Ticket Mapper
export function mapBackendTicketToFrontend(item: BackendTicketResponse): Ticket {
  const priority = (item.priority || 'Medium') as TicketPriority;
  const category = (item.category || 'Authentication') as TicketCategory;
  const slaHours =
    item.estimated_response_hours ||
    (priority === 'Urgent' ? 2 : priority === 'High' ? 4 : priority === 'Medium' ? 8 : 24);

  const cleanId = item.ticket_code ? item.ticket_code.replace(/^#/, '') : `TICK-${item.id}`;

  return {
    id: cleanId,
    ticket_code: item.ticket_code || `#${cleanId}`,
    workspace_id: item.workspace_id,
    raw_id: item.id,
    customer: item.customer_name,
    email: item.customer_email,
    subject: item.subject,
    category,
    priority,
    status: mapBackendStatusToFrontend(item.status),
    aiTag:
      item.ai_tags && item.ai_tags.length > 0
        ? item.ai_tags.slice(0, 2).join(' / ')
        : `${category} / ${priority}`,
    ai_tags: item.ai_tags || [],
    date: formatTicketDate(item.created_at),
    slaTime: formatSla(slaHours, priority),
    summary: `Yêu cầu từ ${item.customer_name}. Phân tích: ${category} (${priority}).`,
    draftReply: item.ai_draft_reply || '',
    message: item.description,
    estimated_response_hours: slaHours,
    created_at: item.created_at,
    updated_at: item.updated_at || undefined,
  };
}

// Persistent fallback ticket store (localStorage-backed) to preserve offline created/updated tickets
const FALLBACK_TICKETS_STORAGE_KEY = 'smartdesk_fallback_tickets_v1';
const CREATE_TICKET_TIMEOUT_MS = 30000;
const RECONCILE_TICKET_TIMEOUT_MS = 12000;

interface ReconcileTicketResult {
  ticket: Ticket | null;
  networkError: boolean;
}

function getSlaCommitmentByPriority(priority: TicketPriority): string {
  return priority === 'Urgent'
    ? '2 giờ làm việc (Cam kết SLA P1)'
    : priority === 'High'
    ? '4 giờ làm việc (Cam kết SLA P2)'
    : priority === 'Medium'
    ? '8 giờ làm việc (Cam kết SLA P3)'
    : '24 giờ làm việc (Cam kết SLA P4)';
}

async function reconcileCreatedTicket(
  workspaceId: number,
  subject: string,
  submitStartedAt: number
): Promise<ReconcileTicketResult> {
  const normalizedSubject = subject.trim().toLowerCase();
  if (!normalizedSubject) {
    return { ticket: null, networkError: false };
  }

  try {
    const params = new URLSearchParams({
      workspace_id: String(workspaceId),
      search: subject.trim(),
      limit: '10',
    });
    const res = await fetchWithTimeout(
      `${API_BASE_URL}/tickets?${params.toString()}`,
      { method: 'GET', headers: getAuthHeaders() },
      RECONCILE_TICKET_TIMEOUT_MS
    );
    if (!res.ok) {
      return { ticket: null, networkError: false };
    }
    const items: BackendTicketResponse[] = await res.json();
    if (!Array.isArray(items) || items.length === 0) {
      return { ticket: null, networkError: false };
    }

    const windowStart = submitStartedAt - 120_000;
    const windowEnd = Date.now() + 60_000;
    const matches = items.filter((item) => {
      if (item.workspace_id !== undefined && item.workspace_id !== workspaceId) {
        return false;
      }
      if ((item.subject || '').trim().toLowerCase() !== normalizedSubject) {
        return false;
      }
      if (!item.created_at) return false;
      const createdMs = new Date(item.created_at).getTime();
      if (Number.isNaN(createdMs)) return false;
      return createdMs >= windowStart && createdMs <= windowEnd;
    });

    if (matches.length === 0) {
      return { ticket: null, networkError: false };
    }

    const newest = matches.reduce((best, cur) => (cur.id > best.id ? cur : best));
    return { ticket: mapBackendTicketToFrontend(newest), networkError: false };
  } catch (err: any) {
    return { ticket: null, networkError: isNetworkError(err) };
  }
}

function buildUnconfirmedTicket(
  formData: TicketFormData,
  mode: 'offline' | 'uncertain'
): { ticket: Ticket; toastMessage: string } {
  const randomCode = `TICK-${Math.floor(1000 + Math.random() * 9000)}`;
  const slaCommitment = getSlaCommitmentByPriority(formData.priority);
  const isOffline = mode === 'offline';

  const statusTag = isOffline ? 'Local Offline' : 'Uncertain Sync';
  const summary = isOffline
    ? `[Chưa gửi lên máy chủ] Lưu tạm cục bộ cho ${formData.fullName}.`
    : `[Chưa xác định kết quả gửi] Cần kiểm tra Hàng đợi yêu cầu trước khi gửi lại.`;
  const draftReply = isOffline
    ? `[Chưa gửi lên máy chủ - Chế độ ngoại tuyến] Yêu cầu "${formData.subject}" (mã tạm #${randomCode}) hiện chưa được tiếp nhận vì mất kết nối mạng. Vui lòng kiểm tra kết nối Internet và gửi lại biểu mẫu khi máy chủ hoạt động trở lại để đội ngũ kỹ thuật tiếp nhận (SLA dự kiến sau khi gửi thành công: ${slaCommitment}).`
    : `[Chưa xác định trạng thái gửi] Kết nối bị gián đoạn hoặc quá thời gian phản hồi khi gửi yêu cầu "${formData.subject}" (mã tham chiếu tạm #${randomCode}). Yêu cầu có thể đã được ghi nhận trên máy chủ. Vui lòng kiểm tra trạng thái trong Hàng đợi yêu cầu trước khi thử gửi lại để tránh tạo phiếu trùng lặp.`;
  const toastMessage = isOffline
    ? 'Hiện không kết nối được máy chủ. Yêu cầu chưa được gửi và mới lưu tạm cục bộ — vui lòng kiểm tra mạng rồi gửi lại.'
    : 'Chưa xác định được kết quả gửi yêu cầu do gián đoạn kết nối hoặc hết thời gian chờ. Vui lòng kiểm tra trạng thái trong Hàng đợi yêu cầu trước khi gửi lại để tránh trùng lặp.';

  const ticket: Ticket = {
    id: randomCode,
    ticket_code: `#${randomCode}`,
    workspace_id: formData.workspace_id || 1,
    customer: formData.fullName,
    email: formData.email,
    subject: formData.subject,
    category: formData.category,
    priority: formData.priority,
    status: 'Open',
    aiTag: `${formData.category.slice(0, 4)} / ${formData.priority}`,
    ai_tags: [formData.category, formData.priority, statusTag],
    date: 'Vừa xong',
    slaTime: slaCommitment,
    summary,
    draftReply,
    message: formData.message,
  };

  return { ticket, toastMessage };
}

interface TicketFilters {
  workspace_id?: number;
  status?: string;
  category?: string;
  priority?: string;
  search?: string;
  page?: number;
  skip?: number;
  limit?: number;
  sort_by?: string;
  sort_order?: string;
}

function loadFallbackTickets(): Ticket[] {
  try {
    const raw = localStorage.getItem(FALLBACK_TICKETS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed as Ticket[];
      }
    }
  } catch {
    // Ignore localStorage read/parse errors
  }
  return [...INITIAL_TICKETS];
}

function saveFallbackTickets(tickets: Ticket[]): void {
  try {
    localStorage.setItem(FALLBACK_TICKETS_STORAGE_KEY, JSON.stringify(tickets));
  } catch {
    // Ignore localStorage quota/privacy errors
  }
}

let localFallbackTickets: Ticket[] = loadFallbackTickets();

function setFallbackTickets(tickets: Ticket[]): void {
  localFallbackTickets = tickets;
  saveFallbackTickets(tickets);
}

function matchesTicketId(ticket: Ticket, cleanId: string): boolean {
  return ticket.id === cleanId || ticket.ticket_code === `#${cleanId}`;
}

function applyTicketFilters(list: Ticket[], filters?: TicketFilters): Ticket[] {
  let filtered = [...list];
  if (filters?.workspace_id !== undefined) {
    filtered = filtered.filter(
      (t) => t.workspace_id === undefined || t.workspace_id === filters.workspace_id
    );
  }
  if (filters?.status) {
    const targetStatus = mapBackendStatusToFrontend(filters.status).toLowerCase();
    const rawStatus = filters.status.toLowerCase();
    filtered = filtered.filter(
      (t) => t.status.toLowerCase() === targetStatus || t.status.toLowerCase() === rawStatus
    );
  }
  if (filters?.category) {
    const targetCategory = filters.category.toLowerCase();
    filtered = filtered.filter((t) => t.category.toLowerCase() === targetCategory);
  }
  if (filters?.priority) {
    const targetPriority = filters.priority.toLowerCase();
    filtered = filtered.filter((t) => t.priority.toLowerCase() === targetPriority);
  }
  if (filters?.search) {
    const q = filters.search.trim().toLowerCase();
    if (q) {
      filtered = filtered.filter(
        (t) =>
          t.subject.toLowerCase().includes(q) ||
          t.customer.toLowerCase().includes(q) ||
          t.id.toLowerCase().includes(q) ||
          (t.ticket_code ? t.ticket_code.toLowerCase().includes(q) : false) ||
          t.message.toLowerCase().includes(q)
      );
    }
  }
  return filtered;
}

/**
 * Create Support Ticket
 * Endpoint: POST /api/v1/tickets
 * Requires Bearer auth per REQ-SEC-03 (CR-DEVC-01).
 */
export async function createTicket(
  formData: TicketFormData,
  onToast?: ToastNotifier
): Promise<Ticket> {
  const toastFn = onToast || notifyFallback;

  if (isMockEnabled()) {
    const randomCode = `TICK-${Math.floor(1000 + Math.random() * 9000)}`;
    const slaCommitment =
      formData.priority === 'Urgent'
        ? '2 giờ làm việc (Cam kết SLA P1)'
        : formData.priority === 'High'
        ? '4 giờ làm việc (Cam kết SLA P2)'
        : formData.priority === 'Medium'
        ? '8 giờ làm việc (Cam kết SLA P3)'
        : '24 giờ làm việc (Cam kết SLA P4)';

    const localTicket: Ticket = {
      id: randomCode,
      ticket_code: `#${randomCode}`,
      workspace_id: formData.workspace_id || 1,
      customer: formData.fullName,
      email: formData.email,
      subject: formData.subject,
      category: formData.category,
      priority: formData.priority,
      status: 'Open',
      aiTag: `${formData.category.slice(0, 4)} / ${formData.priority}`,
      ai_tags: [formData.category, formData.priority],
      date: 'Vừa xong',
      slaTime: slaCommitment,
      summary: `Ticket tạo bởi ${formData.fullName}. Phân loại sơ bộ: ${formData.category}.`,
      draftReply: `Xin chào ${formData.fullName}, SmartDesk AI đã tiếp nhận yêu cầu #${randomCode} về vấn đề "${formData.subject}". Đội ngũ kỹ thuật đang xử lý theo cam kết SLA ${slaCommitment}.`,
      message: formData.message,
    };

    setFallbackTickets([localTicket, ...localFallbackTickets]);
    return localTicket;
  }
  // REQ-SEC-03 / CR-DEVC-01: Authenticated ticket creation & prompt unauthenticated visitors
  const token = getAuthToken();
  if (!token) {
    const authRequiredMsg = 'Vui lòng đăng nhập để gửi phiếu hỗ trợ kỹ thuật (yêu cầu Bearer auth).';
    toastFn(authRequiredMsg, 'warning');
    throw new ApiError(401, authRequiredMsg);
  }
  const workspaceId = formData.workspace_id || 1;
  const submitStartedAt = Date.now();
  try {
    const headers = getAuthHeaders({ 'Content-Type': 'application/json' });
    const res = await fetchWithTimeout(
      `${API_BASE_URL}/tickets`,
      {
        method: 'POST',
        headers,
        body: JSON.stringify({
          workspace_id: workspaceId,
          customer_name: formData.fullName,
          customer_email: formData.email,
          category: formData.category,
          priority: formData.priority,
          subject: formData.subject,
          description: formData.message,
        }),
      },
      CREATE_TICKET_TIMEOUT_MS
    );

    if (!res.ok) {
      if (res.status === 401) {
        const unauthMsg = 'Phiên làm việc đã hết hạn hoặc chưa đăng nhập. Vui lòng đăng nhập lại.';
        toastFn(unauthMsg, 'warning');
        throw new ApiError(401, unauthMsg);
      }
      if (res.status === 504) {
        const reconciled = await reconcileCreatedTicket(
          workspaceId,
          formData.subject,
          submitStartedAt
        );
        if (reconciled.ticket) {
          setFallbackTickets([
            reconciled.ticket,
            ...localFallbackTickets.filter((t) => t.id !== reconciled.ticket!.id),
          ]);
          return reconciled.ticket;
        }
        const { ticket, toastMessage } = buildUnconfirmedTicket(formData, 'uncertain');
        toastFn(toastMessage, 'warning');
        setFallbackTickets([ticket, ...localFallbackTickets]);
        return ticket;
      }
      const errData = await res.json().catch(() => ({}));
      throw new ApiError(res.status, errData.detail || `Lỗi tạo ticket: HTTP ${res.status}`);
    }

    const data: BackendTicketResponse = await res.json();
    const mappedTicket = mapBackendTicketToFrontend(data);

    setFallbackTickets([
      mappedTicket,
      ...localFallbackTickets.filter((t) => t.id !== mappedTicket.id),
    ]);
    return mappedTicket;
  } catch (error: any) {
    if (error instanceof ApiError) {
      if (error.statusCode !== 401) {
        toastFn(error.detail || `Lỗi tạo ticket: HTTP ${error.statusCode}`, 'warning');
      }
      throw error;
    }

    const elapsedMs = Date.now() - submitStartedAt;
    const isBrowserOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
    let reconcileNetworkError = false;

    if (!isBrowserOffline) {
      const reconciled = await reconcileCreatedTicket(
        workspaceId,
        formData.subject,
        submitStartedAt
      );
      if (reconciled.ticket) {
        setFallbackTickets([
          reconciled.ticket,
          ...localFallbackTickets.filter((t) => t.id !== reconciled.ticket!.id),
        ]);
        return reconciled.ticket;
      }
      reconcileNetworkError = reconciled.networkError;
    }

    const isConfirmedOffline =
      isBrowserOffline ||
      (error?.name !== 'AbortError' && elapsedMs < 1500 && reconcileNetworkError);

    const { ticket, toastMessage } = buildUnconfirmedTicket(
      formData,
      isConfirmedOffline ? 'offline' : 'uncertain'
    );
    toastFn(toastMessage, 'warning');
    setFallbackTickets([ticket, ...localFallbackTickets]);
    return ticket;
  }
}

// Track last known X-Total-Count response header from server
let lastTotalTicketCount: number = 0;

export function getLastTotalTicketCount(): number {
  return lastTotalTicketCount;
}

export interface PaginatedTicketsResult {
  tickets: Ticket[];
  totalCount: number;
}

/**
 * Wrapper exposing both ticket list and X-Total-Count header from Backend.
 * (MRG-DEF-09 / CONTRACTS.md §8.10)
 */
export async function getTicketsWithCount(
  filters?: TicketFilters,
  onToast?: ToastNotifier
): Promise<PaginatedTicketsResult> {
  const toastFn = onToast || notifyFallback;

  if (isMockEnabled()) {
    const filtered = applyTicketFilters(localFallbackTickets, filters);
    return { tickets: filtered, totalCount: filtered.length };
  }
  try {
    const params = new URLSearchParams();
    if (filters?.workspace_id !== undefined) params.append('workspace_id', String(filters.workspace_id));
    if (filters?.status) params.append('status', filters.status);
    if (filters?.category) params.append('category', filters.category);
    if (filters?.priority) params.append('priority', filters.priority);
    if (filters?.search) params.append('search', filters.search);

    // CONTRACTS.md §8.10: limit default is 20
    const limit = filters?.limit !== undefined ? filters.limit : 20;
    params.append('limit', String(limit));

    if (filters?.page !== undefined) {
      params.append('page', String(filters.page));
      const calculatedSkip = filters.skip !== undefined ? filters.skip : Math.max(0, (filters.page - 1) * limit);
      params.append('skip', String(calculatedSkip));
    } else if (filters?.skip !== undefined) {
      params.append('skip', String(filters.skip));
    }

    if (filters?.sort_by) params.append('sort_by', filters.sort_by);
    if (filters?.sort_order) params.append('sort_order', filters.sort_order);

    const url = `${API_BASE_URL}/tickets${params.toString() ? `?${params.toString()}` : ''}`;
    const headers = getAuthHeaders();
    const res = await fetchWithTimeout(url, { method: 'GET', headers }, 20000);

    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      throw new ApiError(res.status, errData.detail || `Lỗi máy chủ: HTTP ${res.status}`);
    }

    const totalHeader = res.headers.get('X-Total-Count');
    const data: BackendTicketResponse[] = await res.json();
    const mapped = data.map(mapBackendTicketToFrontend);
    const totalCount = totalHeader ? parseInt(totalHeader, 10) : mapped.length;
    lastTotalTicketCount = totalCount;

    const hasNarrowingFilters = Boolean(
      filters?.status ||
        filters?.category ||
        filters?.priority ||
        filters?.search ||
        filters?.skip !== undefined ||
        filters?.limit !== undefined
    );
    if (!hasNarrowingFilters) {
      setFallbackTickets(mapped);
    }

    return { tickets: mapped, totalCount };
  } catch (error: any) {
    if (error instanceof ApiError) {
      toastFn(error.detail || `Lỗi tải danh sách ticket: HTTP ${error.statusCode}`, 'warning');
      throw error;
    }

    if (isNetworkError(error)) {
      toastFn(
        'Không thể kết nối Backend để tải danh sách ticket. Đang sử dụng dữ liệu dự phòng.',
        'warning'
      );
      const filtered = applyTicketFilters(localFallbackTickets, filters);
      lastTotalTicketCount = filtered.length;
      return {
        tickets: filtered,
        totalCount: filtered.length,
      };
    }

    toastFn(
      error?.message || 'Đã xảy ra lỗi không xác định khi tải danh sách ticket.',
      'warning'
    );
    const filtered = applyTicketFilters(localFallbackTickets, filters);
    return {
      tickets: filtered,
      totalCount: filtered.length,
    };
  }
}

/**
 * List and Filter Tickets
 * Endpoint: GET /api/v1/tickets
 * Supports server-side filtering, sorting, and pagination (CR-DEVC-02, REQ-30, REQ-31, MRG-DEF-09).
 * Defaults limit to 20 per contract specification (CONTRACTS.md §8.10).
 */
export async function getTickets(
  filters?: {
    workspace_id?: number;
    status?: string;
    category?: string;
    priority?: string;
    search?: string;
    page?: number;
    skip?: number;
    limit?: number;
    sort_by?: string;
    sort_order?: string;
  },
  onToast?: ToastNotifier
): Promise<Ticket[]> {
  const result = await getTicketsWithCount(filters, onToast);
  return result.tickets;
}

/**
 * Delete Support Ticket (Admin only)
 * Endpoint: DELETE /api/v1/tickets/{id}
 */
export async function deleteTicket(
  ticketId: string | number,
  onToast?: ToastNotifier
): Promise<boolean> {
  const toastFn = onToast || notifyFallback;
  const cleanId = String(ticketId).replace(/^#/, '');

  if (isMockEnabled()) {
    setFallbackTickets(localFallbackTickets.filter((t) => !matchesTicketId(t, cleanId)));
    return true;
  }
  try {
    const headers = getAuthHeaders();
    const res = await fetchWithTimeout(
      `${API_BASE_URL}/tickets/${encodeURIComponent(cleanId)}`,
      {
        method: 'DELETE',
        headers,
      },
      10000
    );

    if (!res.ok) {
      if (res.status === 401 || res.status === 403) {
        throw new ApiError(res.status, 'Chỉ Quản trị viên (Admin) mới có quyền xóa ticket.');
      }
      throw new ApiError(res.status, `Lỗi khi xóa ticket: HTTP ${res.status}`);
    }

    setFallbackTickets(localFallbackTickets.filter((t) => !matchesTicketId(t, cleanId)));
    return true;
  } catch (err: any) {
    if (err instanceof ApiError && (err.statusCode === 401 || err.statusCode === 403)) {
      throw err;
    }
    setFallbackTickets(localFallbackTickets.filter((t) => !matchesTicketId(t, cleanId)));
    toastFn('Máy chủ ngoại tuyến, đã xóa ticket khỏi danh sách tạm thời.', 'info');
    return true;
  }
}

/**
 * Update Ticket Status & AI Draft
 * Endpoint: PATCH /api/v1/tickets/{ticket_id}
 */
export async function updateTicketStatus(
  ticketId: string | number,
  status: TicketStatus,
  aiDraftReply?: string,
  onToast?: ToastNotifier
): Promise<Ticket> {
  const toastFn = onToast || notifyFallback;
  const cleanId = String(ticketId).replace(/^#/, '');

  if (isMockEnabled()) {
    let matchedTicket = localFallbackTickets.find((t) => matchesTicketId(t, cleanId));
    if (matchedTicket) {
      matchedTicket = {
        ...matchedTicket,
        status,
        draftReply: aiDraftReply !== undefined ? aiDraftReply : matchedTicket.draftReply,
      };
      setFallbackTickets(
        localFallbackTickets.map((t) => (matchesTicketId(t, cleanId) ? matchedTicket! : t))
      );
      return matchedTicket;
    }
  }
  try {
    const backendStatus = mapFrontendStatusToBackend(status);
    const headers = getAuthHeaders({ 'Content-Type': 'application/json' });
    const res = await fetchWithTimeout(
      `${API_BASE_URL}/tickets/${encodeURIComponent(cleanId)}`,
      {
        method: 'PATCH',
        headers,
        body: JSON.stringify({
          status: backendStatus,
          ai_draft_reply: aiDraftReply,
        }),
      },
      20000
    );

    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      throw new ApiError(res.status, errData.detail || `Lỗi máy chủ: HTTP ${res.status}`);
    }

    const data: BackendTicketResponse = await res.json();
    const updated = mapBackendTicketToFrontend(data);

    setFallbackTickets(
      localFallbackTickets.map((t) => (matchesTicketId(t, cleanId) ? updated : t))
    );

    return updated;
  } catch (error: any) {
    if (error instanceof ApiError) {
      toastFn(error.detail || `Lỗi cập nhật ticket: HTTP ${error.statusCode}`, 'warning');
      throw error;
    }

    toastFn(
      'Không thể cập nhật máy chủ. Đã ghi nhận thay đổi trên giao diện người dùng.',
      'warning'
    );

    let matchedTicket: Ticket | undefined = localFallbackTickets.find((t) =>
      matchesTicketId(t, cleanId)
    );

    if (matchedTicket) {
      matchedTicket = {
        ...matchedTicket,
        status,
        draftReply: aiDraftReply !== undefined ? aiDraftReply : matchedTicket.draftReply,
      };
      setFallbackTickets(
        localFallbackTickets.map((t) => (matchesTicketId(t, cleanId) ? matchedTicket! : t))
      );
      return matchedTicket;
    }

    return {
      id: cleanId,
      ticket_code: `#${cleanId}`,
      customer: 'Khách hàng',
      email: 'customer@example.com',
      subject: 'Yêu cầu hỗ trợ',
      category: 'Authentication',
      priority: 'Medium',
      status,
      aiTag: 'General / Medium',
      date: 'Vừa xong',
      slaTime: '8 giờ làm việc',
      summary: 'Cập nhật trạng thái ngoại tuyến',
      draftReply: aiDraftReply || '',
      message: '',
    };
  }
}

/**
 * Regenerate AI Draft Reply (Copilot)
 * Endpoint: POST /api/v1/agent/tickets/{ticket_id}/generate-draft
 */
export async function regenerateAiDraft(
  ticketId: string | number,
  onToast?: ToastNotifier
): Promise<Ticket> {
  const toastFn = onToast || notifyFallback;
  const cleanId = String(ticketId).replace(/^#/, '');

  if (isMockEnabled()) {
    let matched = localFallbackTickets.find((t) => matchesTicketId(t, cleanId));
    const generatedDraft = matched
      ? `Xin chào ${matched.customer},\n\nSmartDesk AI Copilot đã xem xét lại yêu cầu hỗ trợ #${matched.id} của bạn về "${matched.subject}".\n\n1. Đội ngũ chuyên trách đã kích hoạt kiểm tra nhật ký bảo mật và quy trình đối soát.\n2. Vui lòng cung cấp thêm ảnh chụp màn hình hoặc mã lỗi cụ thể nếu có để chúng tôi xử lý nhanh nhất.\n\nTrân trọng,\nĐội ngũ Kỹ thuật SmartDesk AI`
      : 'Xin chào, SmartDesk AI Copilot đã cập nhật câu trả lời đề xuất.';
    if (matched) {
      matched = { ...matched, draftReply: generatedDraft };
      setFallbackTickets(
        localFallbackTickets.map((t) => (matchesTicketId(t, cleanId) ? matched! : t))
      );
      return matched;
    }
  }
  try {
    const headers = getAuthHeaders();
    const res = await fetchWithTimeout(
      `${API_BASE_URL}/agent/tickets/${encodeURIComponent(cleanId)}/generate-draft`,
      {
        method: 'POST',
        headers,
      },
      15000
    );

    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      throw new ApiError(res.status, errData.detail || `Lỗi máy chủ: HTTP ${res.status}`);
    }

    const data: BackendTicketResponse = await res.json();
    const updated = mapBackendTicketToFrontend(data);

    setFallbackTickets(
      localFallbackTickets.map((t) => (matchesTicketId(t, cleanId) ? updated : t))
    );

    return updated;
  } catch (error: any) {
    if (error instanceof ApiError) {
      toastFn(error.detail || `Lỗi sinh bản thảo AI: HTTP ${error.statusCode}`, 'warning');
      throw error;
    }

    toastFn(
      'Máy chủ ngoại tuyến, AI Copilot đã tạo bản thảo phản hồi cục bộ.',
      'warning'
    );

    let matched = localFallbackTickets.find((t) => matchesTicketId(t, cleanId));

    const generatedDraft = matched
      ? `Xin chào ${matched.customer},\n\nSmartDesk AI Copilot đã xem xét lại yêu cầu hỗ trợ #${matched.id} của bạn về "${matched.subject}".\n\n1. Đội ngũ chuyên trách đã kích hoạt kiểm tra nhật ký bảo mật và quy trình đối soát.\n2. Vui lòng cung cấp thêm ảnh chụp màn hình hoặc mã lỗi cụ thể nếu có để chúng tôi xử lý nhanh nhất.\n\nTrân trọng,\nĐội ngũ Kỹ thuật SmartDesk AI`
      : 'Xin chào, SmartDesk AI Copilot đã cập nhật câu trả lời đề xuất.';

    if (matched) {
      matched = { ...matched, draftReply: generatedDraft };
      setFallbackTickets(
        localFallbackTickets.map((t) => (matchesTicketId(t, cleanId) ? matched! : t))
      );
      return matched;
    }

    return {
      id: cleanId,
      ticket_code: `#${cleanId}`,
      customer: 'Khách hàng',
      email: 'customer@example.com',
      subject: 'Yêu cầu hỗ trợ',
      category: 'Authentication',
      priority: 'Medium',
      status: 'Open',
      aiTag: 'General / Medium',
      date: 'Vừa xong',
      slaTime: '8 giờ làm việc',
      summary: 'Bản thảo tạo ngoại tuyến',
      draftReply: generatedDraft,
      message: '',
    };
  }
}
