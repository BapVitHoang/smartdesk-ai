import React, { useState, useEffect } from 'react';
import { Inbox, Activity } from 'lucide-react';
import { Ticket, UIState, TicketStatus, ToastType } from '../types';
import {
  getTickets,
  getTicketsWithCount,
  getLastTotalTicketCount,
  updateTicketStatus,
  regenerateAiDraft,
  deleteTicket,
} from '../services/api';
import { TicketToolbar, TicketList, TicketDetail, TicketSortField } from '../features/agent';
import { TelemetryPanel } from '../features/telemetry';

interface AgentDashboardViewProps {
  tickets: Ticket[];
  setTickets?: React.Dispatch<React.SetStateAction<Ticket[]>>;
  selectedTicket: Ticket | null;
  setSelectedTicket: (ticket: Ticket | null) => void;
  demoState: UIState;
  setDemoState: (state: UIState) => void;
  onUpdateTicketStatus: (ticketId: string, newStatus: TicketStatus, draftReply?: string) => void;
  onToast: (msg: string, type?: ToastType) => void;
  currentWorkspaceId?: number;
}

export const AgentDashboardView: React.FC<AgentDashboardViewProps> = ({
  tickets,
  setTickets,
  selectedTicket,
  setSelectedTicket,
  demoState,
  setDemoState,
  onUpdateTicketStatus,
  onToast,
  currentWorkspaceId,
}) => {
  const [dashboardView, setDashboardView] = useState<'tickets' | 'telemetry'>('tickets');
  const [filterType, setFilterType] = useState<'all' | 'open' | 'urgent'>('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [sortBy, setSortBy] = useState<TicketSortField>('created_at');
  const [currentPage, setCurrentPage] = useState<number>(1);
  const pageSize = 8;

  const [agentReplyText, setAgentReplyText] = useState(selectedTicket?.draftReply || '');
  const [agentSending, setAgentSending] = useState(false);
  const [isRegeneratingDraft, setIsRegeneratingDraft] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);

  useEffect(() => {
    if (selectedTicket) {
      setAgentReplyText(selectedTicket.draftReply);
    }
  }, [selectedTicket]);

  // Reset pagination to first page whenever filters or sorting changes
  useEffect(() => {
    setCurrentPage(1);
  }, [filterType, selectedCategory, searchTerm, sortBy]);

  // Combined real-time filtering: Status + Category + Search term
  const filteredTickets = tickets.filter((t) => {
    // 1. Status / Urgency filter
    if (filterType === 'open' && t.status !== 'Open') return false;
    if (filterType === 'urgent' && t.priority !== 'Urgent') return false;

    // 2. Category filter
    if (selectedCategory !== 'all' && t.category !== selectedCategory) {
      return false;
    }

    // 3. Search query: Ticket ID, customer name, or subject
    if (searchTerm.trim()) {
      const term = searchTerm.trim().toLowerCase();
      const idMatch =
        t.id.toLowerCase().includes(term) ||
        (t.ticket_code && t.ticket_code.toLowerCase().includes(term));
      const customerMatch = t.customer.toLowerCase().includes(term);
      const subjectMatch = t.subject.toLowerCase().includes(term);
      if (!idMatch && !customerMatch && !subjectMatch) return false;
    }

    return true;
  });

  // Sorting logic based on selected sortBy
  const sortedTickets = [...filteredTickets].sort((a, b) => {
    if (sortBy === 'priority') {
      const priorityWeights: Record<string, number> = { Urgent: 4, High: 3, Medium: 2, Low: 1 };
      return (priorityWeights[b.priority] || 0) - (priorityWeights[a.priority] || 0);
    }
    if (sortBy === 'status') {
      return a.status.localeCompare(b.status);
    }
    if (sortBy === 'sla_hours') {
      return (a.estimated_response_hours || 0) - (b.estimated_response_hours || 0);
    }
    // Default created_at descending
    const timeA = a.created_at ? new Date(a.created_at).getTime() : 0;
    const timeB = b.created_at ? new Date(b.created_at).getTime() : 0;
    return timeB - timeA;
  });

  // Server-side total count & paginated items tracking via X-Total-Count header
  const [serverTotalCount, setServerTotalCount] = useState<number>(getLastTotalTicketCount() || tickets.length);
  const [serverPageMode, setServerPageMode] = useState<boolean>(false);

  // Sync detail pane: if the selected ticket is filtered out, pick the first matching ticket or clear selection
  useEffect(() => {
    if (selectedTicket && !filteredTickets.some((t) => t.id === selectedTicket.id)) {
      setSelectedTicket(filteredTickets[0] || null);
    }
  }, [filterType, selectedCategory, searchTerm, tickets]);

  useEffect(() => {
    const lastCount = getLastTotalTicketCount();
    if (lastCount > 0) {
      setServerTotalCount(lastCount);
    }
  }, [tickets]);

  const effectiveTotal = serverTotalCount > 0 ? serverTotalCount : sortedTickets.length;
  const totalPages = Math.max(1, Math.ceil(effectiveTotal / pageSize));
  // When serverPageMode is active, `tickets` already holds the exact slice for `currentPage`.
  const paginatedTickets = serverPageMode
    ? sortedTickets
    : sortedTickets.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  const fetchServerTickets = async (targetPage: number, silent = false) => {
    setIsRefreshing(true);
    try {
      const filters: {
        status?: string;
        category?: string;
        priority?: string;
        search?: string;
        workspace_id?: number;
        sort_by?: string;
        page?: number;
        limit?: number;
      } = { sort_by: sortBy, page: targetPage, limit: pageSize };
      if (filterType === 'open') filters.status = 'open';
      if (filterType === 'urgent') filters.priority = 'Urgent';
      if (selectedCategory !== 'all') filters.category = selectedCategory;
      if (searchTerm.trim()) filters.search = searchTerm.trim();
      if (currentWorkspaceId) filters.workspace_id = currentWorkspaceId;

      const { tickets: fresh, totalCount } = await getTicketsWithCount(filters, silent ? undefined : onToast);
      setServerPageMode(true);
      setServerTotalCount(totalCount);
      if (setTickets) {
        setTickets(fresh);
        if (selectedTicket) {
          const matched = fresh.find((t) => t.id === selectedTicket.id);
          setSelectedTicket(matched ?? (fresh[0] || null));
        } else {
          setSelectedTicket(fresh[0] || null);
        }
      }
      if (fresh.length === 0) {
        setSelectedTicket(null);
      } else if (!selectedTicket || !fresh.some((t) => t.id === selectedTicket.id)) {
        setSelectedTicket(fresh[0]);
      }
      if (!silent) {
        onToast('Đã cập nhật danh sách yêu cầu từ máy chủ.', 'success');
      }
      setLoadFailed(false);
    } catch {
      setServerPageMode(false);
      setLoadFailed(true);
      if (!silent) {
        onToast('Không làm mới được danh sách yêu cầu. Kiểm tra kết nối rồi thử lại.', 'warning');
      }
    } finally {
      setIsRefreshing(false);
    }
  };

  // Fetch matching tickets from backend whenever search/filter/sort/page/workspace changes
  useEffect(() => {
    if (dashboardView !== 'tickets') return;
    const timer = setTimeout(() => {
      fetchServerTickets(currentPage, true);
    }, searchTerm.trim() ? 250 : 0);
    return () => clearTimeout(timer);
  }, [dashboardView, currentPage, filterType, selectedCategory, searchTerm, sortBy, currentWorkspaceId]);

  // Real list state; the header preview switcher (dev builds only) can still force a state for demos.
  const listState: UIState =
    demoState !== 'success'
      ? demoState
      : isRefreshing && tickets.length === 0
        ? 'loading'
        : loadFailed && tickets.length === 0
          ? 'error'
          : filteredTickets.length === 0
            ? 'empty'
            : 'success';

  const handleRefreshTickets = async () => {
    await fetchServerTickets(currentPage, false);
  };

  const handleDeleteTicket = async (ticketId: string) => {
    try {
      await deleteTicket(ticketId, onToast);
      if (setTickets) {
        setTickets((prev) => prev.filter((t) => t.id !== ticketId && t.ticket_code !== `#${ticketId}`));
      }
      onToast(`Đã xóa phiếu hỗ trợ #${ticketId} thành công!`, 'success');
      if (selectedTicket && (selectedTicket.id === ticketId || selectedTicket.ticket_code === `#${ticketId}`)) {
        const remaining = tickets.filter((t) => t.id !== ticketId && t.ticket_code !== `#${ticketId}`);
        setSelectedTicket(remaining.length > 0 ? remaining[0] : null);
      }
    } catch (err: any) {
      onToast(err?.detail || err?.message || `Không xóa được yêu cầu #${ticketId}. Vui lòng thử lại.`, 'error');
    }
  };

  const handleStatusChange = async (newStatus: TicketStatus) => {
    if (!selectedTicket || selectedTicket.status === newStatus) return;
    try {
      const updated = await updateTicketStatus(selectedTicket.id, newStatus, agentReplyText, onToast);
      onUpdateTicketStatus(selectedTicket.id, newStatus, agentReplyText);
      setSelectedTicket(updated);
      onToast(`Đã cập nhật trạng thái #${selectedTicket.id} sang ${newStatus}!`, 'info');
    } catch (err: any) {
      // Keep UI state synchronized with server truth; do not apply status change when API call fails
      onToast(
        err?.detail || err?.message || `Không thể cập nhật trạng thái #${selectedTicket.id}.`,
        'error'
      );
    }
  };

  const handleSendAgentReply = async () => {
    if (!selectedTicket || !agentReplyText.trim()) return;

    setAgentSending(true);
    try {
      const updated = await updateTicketStatus(selectedTicket.id, 'Resolved', agentReplyText, onToast);
      onUpdateTicketStatus(selectedTicket.id, 'Resolved', agentReplyText);
      setSelectedTicket(updated);
      onToast(`Đã gửi phản hồi đến ${selectedTicket.customer} (#${selectedTicket.id}) và đánh dấu Resolved!`, 'success');
    } catch (err: any) {
      onToast(err?.detail || err?.message || `Không thể gửi phản hồi cho #${selectedTicket.id}.`, 'warning');
    } finally {
      setAgentSending(false);
    }
  };

  const handleRegenerateDraft = async () => {
    if (!selectedTicket || isRegeneratingDraft) return;

    setIsRegeneratingDraft(true);
    try {
      const updated = await regenerateAiDraft(selectedTicket.id, onToast);
      setAgentReplyText(updated.draftReply);
      setSelectedTicket(updated);
      onUpdateTicketStatus(selectedTicket.id, selectedTicket.status, updated.draftReply);
      onToast(`Đã tạo lại bản nháp AI cho #${selectedTicket.id}.`, 'success');
    } catch {
      onToast('Chưa tạo lại được bản nháp AI. Vui lòng thử lại sau ít giây.', 'error');
    } finally {
      setIsRegeneratingDraft(false);
    }
  };

  return (
    <div id="screen-agent-dashboard" className="flex-1 flex flex-col h-full overflow-hidden bg-slate-200">
      {/* Thanh điều hướng chế độ xem: Hàng đợi Ticket vs Giám sát AI Telemetry */}
      <div className="bg-white border-b border-slate-200 px-4 py-2.5 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-2">
          <button
            onClick={() => setDashboardView('tickets')}
            className={`flex items-center gap-2 px-3 py-1.5 text-xs font-bold rounded-xl transition-all cursor-pointer ${
              dashboardView === 'tickets'
                ? 'bg-indigo-50 text-indigo-700 border border-indigo-200 shadow-2xs'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100 border border-transparent'
            }`}
          >
            <Inbox className="w-3.5 h-3.5" />
            <span>Hàng đợi Ticket</span>
            <span
              className={`px-1.5 py-0.2 rounded-full text-[10px] font-bold ${
                dashboardView === 'tickets' ? 'bg-indigo-600 text-white' : 'bg-slate-200 text-slate-700'
              }`}
            >
              {filteredTickets.length}
            </span>
          </button>

          <button
            onClick={() => setDashboardView('telemetry')}
            className={`flex items-center gap-2 px-3 py-1.5 text-xs font-bold rounded-xl transition-all cursor-pointer ${
              dashboardView === 'telemetry'
                ? 'bg-indigo-50 text-indigo-700 border border-indigo-200 shadow-2xs'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100 border border-transparent'
            }`}
          >
            <Activity className="w-3.5 h-3.5" />
            <span>Giám sát AI &amp; Chi phí (Telemetry)</span>
            <span className="px-1.5 py-0.2 bg-emerald-100 text-emerald-700 rounded-full text-[10px] font-bold">
              Cost-Guard
            </span>
          </button>
        </div>
      </div>

      {dashboardView === 'telemetry' ? (
        <div className="flex-1 overflow-y-auto custom-scrollbar p-4 sm:p-6">
          <div className="max-w-6xl mx-auto">
            <TelemetryPanel onToast={onToast} />
          </div>
        </div>
      ) : (
        <div className="flex-1 flex flex-col md:flex-row h-full overflow-hidden">
          {/* CỘT TRÁI: DANH SÁCH TICKET HOẶC TRẠNG THÁI SKELETON / EMPTY / ERROR (Responsive: h-1/2 md:h-full) */}
          <div className="w-full md:w-5/12 lg:w-4/12 border-r border-slate-200 bg-white flex flex-col h-1/2 md:h-full overflow-hidden shrink-0">
            <TicketToolbar
              searchTerm={searchTerm}
              setSearchTerm={setSearchTerm}
              selectedCategory={selectedCategory}
              setSelectedCategory={setSelectedCategory}
              filterType={filterType}
              setFilterType={setFilterType}
              sortBy={sortBy}
              setSortBy={setSortBy}
              ticketCount={filteredTickets.length}
              demoState={listState}
              isRefreshing={isRefreshing}
              onRefresh={handleRefreshTickets}
            />

            <TicketList
              tickets={paginatedTickets}
              selectedTicket={selectedTicket}
              onSelectTicket={setSelectedTicket}
              demoState={listState}
              onRetry={async () => {
                setDemoState('success');
                await handleRefreshTickets();
              }}
            />

            {/* Pagination Controls */}
            {totalPages > 1 && (
              <div className="p-2.5 bg-white border-t border-slate-200 flex items-center justify-between text-xs text-slate-500 shrink-0">
                <span>
                  Trang <strong>{currentPage}</strong> / {totalPages} (Tổng cộng {effectiveTotal} yêu cầu)
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    disabled={currentPage <= 1}
                    onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                    className="px-2.5 py-1 rounded-lg border border-slate-200 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer font-medium transition-colors"
                  >
                    Trang trước
                  </button>
                  <button
                    disabled={currentPage >= totalPages}
                    onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                    className="px-2.5 py-1 rounded-lg border border-slate-200 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer font-medium transition-colors"
                  >
                    Trang sau
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* CỘT PHẢI: CHI TIẾT TICKET, XÓA TICKET & AI SUGGESTED DRAFT REPLY */}
          <div className="flex-1 flex flex-col h-full overflow-y-auto custom-scrollbar p-4 sm:p-6">
            <TicketDetail
              selectedTicket={selectedTicket}
              demoState={listState}
              agentReplyText={agentReplyText}
              setAgentReplyText={setAgentReplyText}
              isRegeneratingDraft={isRegeneratingDraft}
              agentSending={agentSending}
              onRegenerateDraft={handleRegenerateDraft}
              onStatusChange={handleStatusChange}
              onSendReply={handleSendAgentReply}
              onDeleteTicket={handleDeleteTicket}
              onResetOriginalDraft={() => {
                if (selectedTicket) {
                  setAgentReplyText(selectedTicket.draftReply);
                  onToast('Đã khôi phục câu trả lời mẫu từ AI');
                }
              }}
            />
          </div>
        </div>
      )}
    </div>
  );
};
