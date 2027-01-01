import React, { useState, useRef, useEffect } from 'react';
import { 
  Bot, 
  Send, 
  AlertTriangle, 
  BookOpen, 
  ExternalLink, 
  ThumbsUp, 
  ThumbsDown, 
  ArrowRight,
  Sparkles,
  Search,
  X,
  Loader2,
  ShieldCheck,
  Building2,
  CheckCircle2,
  ChevronDown,
} from 'lucide-react';
import { 
  ChatMessage, 
  TabType, 
  ToastType, 
  Citation, 
  KnowledgeArticle, 
  TicketFormData, 
  TicketCategory, 
  TicketPriority,
  Workspace,
  DemoState
} from '../types';
import { getRagResponse } from '../data';
import { ChatMarkdown } from '../features/chat/ChatMarkdown';
import { 
  sendChatMessage, 
  streamChatMessage,
  confirmChatAction,
  getKnowledgeArticle, 
  getWorkspaces,
  getCachedWorkspaces
} from '../services/api';
import { ApiError } from '../services/api/client';

interface ChatViewProps {
  chatMessages: ChatMessage[];
  setChatMessages: React.Dispatch<React.SetStateAction<ChatMessage[]>>;
  setActiveTab: (tab: TabType) => void;
  onEscalateToTicket?: (prefill?: Partial<TicketFormData>) => void;
  onToast: (msg: string, type?: ToastType) => void;
  currentWorkspaceId?: number;
  setCurrentWorkspaceId?: (id: number) => void;
  demoState?: DemoState;
}

export const ChatView: React.FC<ChatViewProps> = ({
  chatMessages,
  setChatMessages,
  setActiveTab,
  onEscalateToTicket,
  onToast,
  currentWorkspaceId = 1,
  setCurrentWorkspaceId,
  demoState,
}) => {
  const [workspaces, setWorkspaces] = useState<Workspace[]>(() => getCachedWorkspaces());
  const [chatInput, setChatInput] = useState('');
  const [isBotTyping, setIsBotTyping] = useState(false);
  const [actionLoadingId, setActionLoadingId] = useState<string | null>(null);
  const chatEndRef = useRef<HTMLDivElement>(null);
  const lastQueryByWorkspaceRef = useRef<Record<number, string>>({});

  // Modal State for viewing full FAQ / Knowledge Article
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [articleLoading, setArticleLoading] = useState(false);
  const [selectedCitation, setSelectedCitation] = useState<Citation | null>(null);
  const [articleData, setArticleData] = useState<KnowledgeArticle | null>(null);
  const [isWorkspaceMenuOpen, setIsWorkspaceMenuOpen] = useState(false);
  const workspaceMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (workspaceMenuRef.current && !workspaceMenuRef.current.contains(event.target as Node)) {
        setIsWorkspaceMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(() => {
    async function loadWs() {
      const ws = await getWorkspaces(onToast);
      setWorkspaces(ws);
    }
    loadWs();
  }, []);

  useEffect(() => {
    setChatInput('');
  }, [currentWorkspaceId]);

  const currentWorkspace = workspaces.find((w) => w.id === currentWorkspaceId) || workspaces[0];

  const getSuggestionChips = () => {
    const slug = currentWorkspace?.slug;
    const ind = (currentWorkspace?.industry || '').toLowerCase();

    if (slug === 'smilecare' || ind.includes('nha khoa') || ind.includes('y tế')) {
      return [
        { label: '🦷 Giá cạo vôi & Trám răng', query: 'Chi phí cạo vôi răng và trám răng thẩm mỹ là bao nhiêu?' },
        { label: '✨ Niềng răng Invisalign', query: 'Chính sách trả góp và chi phí niềng răng trong suốt Invisalign?' },
        { label: '🏥 Cấy ghép Implant', query: 'Trụ Implant Dentium và Straumann được bảo hành bao lâu?' },
      ];
    }

    if (slug === 'techstore' || ind.includes('bán lẻ') || ind.includes('điện máy') || ind.includes('công nghệ')) {
      return [
        { label: '🔄 Đổi mới 30 ngày', query: 'Quy định 1 đổi 1 trong vòng 30 ngày đầu tiên nếu sản phẩm bị lỗi?' },
        { label: '📦 Điều kiện tiếp nhận', query: 'Điều kiện về vỏ hộp và phụ kiện khi gửi đổi trả sản phẩm?' },
        { label: '🛠️ Bảo hành điện tử', query: 'Thời gian bảo hành điện tử theo Serial/IMEI là bao lâu?' },
      ];
    }

    return [
      { label: '💳 Hoàn tiền lỗi giao dịch', query: 'Chính sách hoàn tiền khi thanh toán bị trừ 2 lần?' },
      { label: '🔑 Cấp API Key mới', query: 'Cách tạo API Token để tích hợp webhook?' },
      { label: '⏱️ SLA cam kết hỗ trợ', query: 'Thời gian phản hồi SLA của gói Pro là bao lâu?' },
    ];
  };

  const getPlaceholderText = () => {
    const slug = currentWorkspace?.slug;
    const ind = (currentWorkspace?.industry || '').toLowerCase();
    if (slug === 'smilecare' || ind.includes('nha khoa') || ind.includes('y tế')) {
      return 'Hỏi trợ lý ảo SmileCare về bảng giá, niềng răng, cấy implant, đặt lịch hẹn...';
    }
    if (slug === 'techstore' || ind.includes('bán lẻ') || ind.includes('điện máy')) {
      return 'Hỏi TechStore về đổi trả 30 ngày, bảo hành IMEI, phụ kiện...';
    }
    return 'Nhập câu hỏi cần tra cứu tài liệu hỗ trợ (vd: lỗi 2FA, thanh toán, export)...';
  };

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [chatMessages, isBotTyping]);

  // Handle ESC key to close modal
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isModalOpen) {
        handleCloseModal();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isModalOpen]);

  const handleOpenCitation = async (citation: Citation) => {
    setSelectedCitation(citation);
    setIsModalOpen(true);
    setArticleLoading(true);

    try {
      const docId = citation.doc_id || citation.code;
      const article = await getKnowledgeArticle(docId, onToast);
      setArticleData(article);
    } catch {
      if (citation.snippet || citation.title) {
        setArticleData({
          doc_id: citation.doc_id || citation.code,
          title: citation.title || citation.code,
          category: currentWorkspace?.name || 'Tài liệu Workspace',
          content: citation.snippet || `Trích dẫn từ tài liệu "${citation.title || citation.code}". Hiện không tải được toàn văn từ máy chủ.`,
          source_url: citation.source_url || citation.link || '#',
        });
      } else {
        setArticleData(null);
        onToast('Không mở được tài liệu nguồn. Vui lòng thử lại sau ít phút.', 'warning');
      }
    } finally {
      setArticleLoading(false);
    }
  };

  const handleCloseModal = () => {
    setIsModalOpen(false);
    setSelectedCitation(null);
    setArticleData(null);
  };

  // Helper for One-Click Escalation with workspace-scoped context pre-filling
  const handleEscalateWithContext = (customPriority?: TicketPriority) => {
    // 1. Only use the latest question asked inside the CURRENTLY selected workspace
    const userQuery = (lastQueryByWorkspaceRef.current[currentWorkspaceId] || '').trim();

    // 2. Generate concise subject from query
    let subject = 'Yêu cầu hỗ trợ kỹ thuật từ phiên AI Chat';
    if (userQuery) {
      const firstLine = userQuery.split(/[.\n?!]/)[0].trim();
      subject = firstLine.length > 80 ? `${firstLine.substring(0, 77)}...` : firstLine;
      if (subject.length < 5) {
        subject = `Yêu cầu hỗ trợ: ${userQuery.substring(0, 50)}`;
      }
    }

    // 3. Infer category based on query keywords
    let inferredCategory: TicketCategory = 'Authentication';
    const lower = userQuery.toLowerCase();
    if (
      lower.includes('thanh toán') ||
      lower.includes('tiền') ||
      lower.includes('billing') ||
      lower.includes('hoàn tiền') ||
      lower.includes('hóa đơn') ||
      lower.includes('vnpay') ||
      lower.includes('momo') ||
      lower.includes('visa')
    ) {
      inferredCategory = 'Billing';
    } else if (
      lower.includes('lỗi') ||
      lower.includes('crash') ||
      lower.includes('bug') ||
      lower.includes('timeout') ||
      lower.includes('429') ||
      lower.includes('không hoạt động') ||
      lower.includes('hỏng')
    ) {
      inferredCategory = 'Bug Report';
    } else if (
      lower.includes('tính năng') ||
      lower.includes('đề xuất') ||
      lower.includes('export') ||
      lower.includes('csv') ||
      lower.includes('feature') ||
      lower.includes('yêu cầu mới')
    ) {
      inferredCategory = 'Feature Request';
    }

    const prefillData: Partial<TicketFormData> = {
      subject,
      message: userQuery || 'Tôi cần chuyên viên hỗ trợ giải quyết sự cố này.',
      category: inferredCategory,
      priority: customPriority || 'High',
      workspace_id: currentWorkspaceId,
    };

    if (onEscalateToTicket) {
      onEscalateToTicket(prefillData);
    } else {
      setActiveTab('ticket');
    }
  };

  const handleConfirmAction = async (msgId: string, actionId: string, confirmed: boolean) => {
    setActionLoadingId(actionId);
    try {
      const outcome = await confirmChatAction(actionId, confirmed, onToast);
      const formattedTicketId = outcome.ticket_id
        ? outcome.ticket_id.startsWith('#')
          ? outcome.ticket_id
          : `#${outcome.ticket_id}`
        : '';
      setChatMessages((prev) =>
        prev.map((m) => {
          if (m.id === msgId && m.pending_action) {
            const ticketText = formattedTicketId ? ` (Mã: ${formattedTicketId})` : '';
            return {
              ...m,
              pending_action: {
                ...m.pending_action,
                requires_confirmation: false,
              },
              text: `${m.text}\n\n**${confirmed ? '✅ Đã xác nhận:' : '❌ Đã hủy thao tác:'}** ${outcome.result_message || outcome.message}${ticketText}`,
            };
          }
          return m;
        })
      );
      if (confirmed) {
        onToast(
          outcome.result_message ||
            `Đã thực thi thành công thao tác ${formattedTicketId ? `(${formattedTicketId})` : ''}`,
          'success'
        );
      } else {
        onToast('Đã hủy thao tác theo yêu cầu.', 'info');
      }
    } catch (err: any) {
      onToast(err?.detail || 'Lỗi khi xử lý thao tác xác nhận.', 'error');
    } finally {
      setActionLoadingId(null);
    }
  };

  const handleSendChat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatInput.trim() || isBotTyping) return;

    const userText = chatInput.trim();
    lastQueryByWorkspaceRef.current[currentWorkspaceId] = userText;
    const userMsg: ChatMessage = {
      id: `user-${Date.now()}`,                                               
      sender: 'user',
      text: userText,
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    const botMsgId = `bot-${Date.now()}`;
    const initialBotReply: ChatMessage = {
      id: botMsgId,
      sender: 'bot',
      text: '',
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      feedbackGiven: null,
    };

    setChatMessages((prev) => [...prev, userMsg, initialBotReply]);
    setChatInput('');
    setIsBotTyping(true);

    try {
      const ragAnswer = await streamChatMessage(
        userText,
        (chunk) => {
          setChatMessages((prev) =>
            prev.map((m) => (m.id === botMsgId ? { ...m, text: m.text + chunk } : m))
          );
        },
        undefined,
        currentWorkspaceId,
        onToast
      );

      setChatMessages((prev) =>
        prev.map((m) =>
          m.id === botMsgId
            ? {
                ...m,
                text: ragAnswer.response || m.text,
                bulletPoints: ragAnswer.bulletPoints,
                citations: ragAnswer.citations,
                latency_ms: ragAnswer.latency_ms,
                confidence: ragAnswer.confidence,
                is_fallback: ragAnswer.is_fallback,
                fallback_reason: ragAnswer.fallback_reason,
                escalation_recommended: ragAnswer.escalation_recommended,
                pending_action: ragAnswer.pending_action,
                tools_called: ragAnswer.tools_called,
              }
            : m
        )
      );
    } catch (err: any) {
      // Do NOT fallback to SmartDesk FAQ when guardrail / validation rejects the prompt (4xx)
      if (err instanceof ApiError && err.statusCode >= 400 && err.statusCode < 500) {
        setChatMessages((prev) =>
          prev.map((m) =>
            m.id === botMsgId
              ? {
                  ...m,
                  text: `⚠️ Yêu cầu đã bị từ chối bởi bộ lọc an toàn: ${err.detail}`,
                  bulletPoints: undefined,
                  citations: [],
                  time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
                  feedbackGiven: null,
                  is_fallback: false,
                  escalation_recommended: false,
                }
              : m
          )
        );
        return;
      }

      const fallbackAns = getRagResponse(userText, currentWorkspaceId);
      setChatMessages((prev) =>
        prev.map((m) =>
          m.id === botMsgId
            ? {
                ...m,
                text: fallbackAns.text,
                bulletPoints: fallbackAns.bulletPoints,
                citations: fallbackAns.citations,
                time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
                feedbackGiven: null,
                is_fallback: true,
              }
            : m
        )
      );
    } finally {
      setIsBotTyping(false);
    }
  };

  const handleFeedback = (index: number, type: 'thumb_up' | 'thumb_down') => {
    setChatMessages((prev) => {
      const next = [...prev];
      next[index] = { ...next[index], feedbackGiven: type };
      return next;
    });
    onToast(
      type === 'thumb_up'
        ? 'Cảm ơn đánh giá tích cực của bạn!'
        : 'Đã ghi nhận phản hồi để hoàn thiện mô hình RAG.'
    );
  };

  return (
    <div id="screen-chatbot" className="flex-1 max-w-7xl w-full mx-auto p-3 sm:p-4 flex flex-col h-full overflow-hidden relative">
      <div className="flex flex-col lg:flex-row gap-4 flex-1 min-h-0">
      <div className="bg-white border border-slate-300 rounded-2xl shadow-sm flex flex-col flex-1 min-w-0 overflow-hidden">

        {/* Chat Messages List */}
        <div id="chat-messages-container" className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4 custom-scrollbar bg-slate-100">
          {chatMessages.map((msg, idx) => (
            <div
              key={msg.id || idx}
              className={`flex gap-3 max-w-3xl ${msg.sender === 'user' ? 'ml-auto flex-row-reverse' : ''}`}
            >
              <div
                className={`w-8 h-8 rounded-lg flex items-center justify-center text-xs font-bold shrink-0 shadow-xs ${
                  msg.sender === 'user' ? 'bg-slate-800 text-white' : 'bg-indigo-600 text-white'
                }`}
              >
                {msg.sender === 'user' ? 'ME' : 'AI'}
              </div>

              <div
                className={`rounded-2xl p-4 text-sm shadow-xs ${
                  msg.sender === 'user'
                    ? 'bg-indigo-600 text-white rounded-tr-none'
                    : 'bg-indigo-50 border border-indigo-200 text-slate-800 rounded-tl-none space-y-3'
                }`}
              >
                {msg.is_fallback && (
                  <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-50 border border-amber-300/80 text-amber-800 text-xs font-semibold w-fit">
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                    <span>AI đang tạm gián đoạn — câu trả lời lấy từ bộ câu hỏi thường gặp nên có thể chưa sát ý bạn. Bấm “Gửi yêu cầu hỗ trợ” để gặp nhân viên.</span>
                  </div>
                )}

                {msg.tools_called && msg.tools_called.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 mb-1.5">
                    {msg.tools_called.map((tool, tIdx) => (
                      <span
                        key={tIdx}
                        className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-violet-50 text-violet-700 border border-violet-200 text-[11px] font-semibold"
                      >
                        <Sparkles className="w-3 h-3 text-violet-500 shrink-0" />
                        <span>Công cụ AI: {tool}</span>
                      </span>
                    ))}
                  </div>
                )}

                {msg.sender === 'user' ? (
                  <div className="leading-relaxed font-normal whitespace-pre-wrap">{msg.text}</div>
                ) : (
                  <div className="leading-relaxed font-normal">
                    <ChatMarkdown text={msg.text} />
                    {isBotTyping && idx === chatMessages.length - 1 && (
                      <span className="inline-block w-1.5 h-4 ml-1 bg-indigo-600 animate-pulse align-middle" />
                    )}
                  </div>
                )}

                {msg.pending_action && msg.pending_action.requires_confirmation && (
                  <div className="p-3.5 my-2.5 rounded-xl bg-slate-50 border border-indigo-200/90 shadow-2xs space-y-2.5">
                    <div className="flex items-center justify-between gap-2 border-b border-slate-200/60 pb-2">
                      <div className="flex items-center gap-1.5 text-xs font-bold text-indigo-700">
                        <ShieldCheck className="w-4 h-4 text-indigo-600 shrink-0" />
                        <span>Yêu cầu xác nhận thao tác (Agent Tool Action)</span>
                      </div>
                      <span className="text-[10px] bg-indigo-100 text-indigo-800 font-semibold px-2 py-0.5 rounded-md uppercase tracking-wider">
                        {msg.pending_action.action_type === 'create_escalation_ticket' ? 'Tạo phiếu hỗ trợ' : 'Cập nhật phiếu'}
                      </span>
                    </div>

                    <p className="text-xs text-slate-700 font-medium leading-relaxed">
                      {msg.pending_action.summary}
                    </p>

                    {msg.pending_action.parameters && Object.keys(msg.pending_action.parameters).length > 0 && (
                      <div className="text-[11px] text-slate-600 bg-white p-2.5 rounded-lg border border-slate-200 space-y-1 font-mono">
                        {Object.entries(msg.pending_action.parameters).map(([k, v]) => (
                          <div key={k} className="flex items-start gap-1.5 truncate">
                            <span className="font-semibold text-slate-500">{k}:</span>
                            <span className="text-slate-800 truncate">{String(v)}</span>
                          </div>
                        ))}
                      </div>
                    )}

                    <div className="flex items-center gap-2 pt-1">
                      <button
                        type="button"
                        disabled={actionLoadingId === msg.pending_action.action_id}
                        onClick={() => handleConfirmAction(msg.id!, msg.pending_action!.action_id, true)}
                        className="px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold shadow-xs transition-colors cursor-pointer flex items-center gap-1.5 disabled:opacity-50"
                      >
                        {actionLoadingId === msg.pending_action.action_id ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <CheckCircle2 className="w-3.5 h-3.5" />
                        )}
                        <span>Xác nhận thực thi</span>
                      </button>
                      <button
                        type="button"
                        disabled={actionLoadingId === msg.pending_action.action_id}
                        onClick={() => handleConfirmAction(msg.id!, msg.pending_action!.action_id, false)}
                        className="px-3 py-1.5 rounded-lg bg-slate-200 hover:bg-slate-300 text-slate-700 text-xs font-medium transition-colors cursor-pointer disabled:opacity-50"
                      >
                        Hủy bỏ
                      </button>
                    </div>
                  </div>
                )}

                {msg.bulletPoints && msg.bulletPoints.length > 0 && (
                  <ul className="space-y-1.5 my-2 pl-4 list-disc text-slate-700 text-xs sm:text-sm">
                    {msg.bulletPoints.map((item, bIdx) => (
                      <li key={bIdx} className="leading-relaxed">
                        {item}
                      </li>
                    ))}
                  </ul>
                )}

                {msg.citations && msg.citations.length > 0 && (
                  <div className="pt-2.5 border-t border-slate-100">
                    <div className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider mb-1.5 flex items-center gap-1.5">
                      <BookOpen className="w-3.5 h-3.5 text-indigo-500" />
                      <span>Trích dẫn tài liệu tham chiếu (RAG Citations):</span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {msg.citations.map((cite, cIdx) => (
                        <button
                          key={cIdx}
                          type="button"
                          onClick={() => handleOpenCitation(cite)}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-violet-50 hover:bg-violet-100 text-violet-700 text-xs font-medium border border-violet-200/80 cursor-pointer transition-all hover:shadow-xs active:scale-95"
                          title={`Bấm để đọc toàn văn: ${cite.title || cite.code}`}
                        >
                          <BookOpen className="w-3 h-3 text-violet-600 shrink-0" />
                          <span>[{cite.code}]</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {msg.escalation_recommended && (
                  <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                      <span>Câu hỏi cần nhân viên hỗ trợ thêm. Bạn có thể gửi yêu cầu hỗ trợ kèm nội dung cuộc trò chuyện:</span>
                    </div>
                    <button
                      onClick={() => handleEscalateWithContext('Urgent')}
                      className="px-3.5 py-1.5 bg-amber-600 hover:bg-amber-700 text-white font-semibold rounded-lg text-xs shrink-0 shadow-xs transition-colors cursor-pointer"
                    >
                      Gửi yêu cầu hỗ trợ ưu tiên
                    </button>
                  </div>
                )}

                {msg.sender === 'bot' && (
                  <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                    <div className="flex items-center gap-2">
                      <span>Câu trả lời này có hữu ích không?</span>
                      <button
                        onClick={() => handleFeedback(idx, 'thumb_up')}
                        className={`p-1.5 rounded-md hover:bg-slate-100 transition-colors flex items-center gap-1 ${
                          msg.feedbackGiven === 'thumb_up' ? 'bg-emerald-100 text-emerald-700 font-bold' : ''
                        }`}
                        title="Hữu ích"
                      >
                        <ThumbsUp className="w-3.5 h-3.5" />
                        <span>Có</span>
                      </button>
                      <button
                        onClick={() => handleFeedback(idx, 'thumb_down')}
                        className={`p-1.5 rounded-md hover:bg-slate-100 transition-colors flex items-center gap-1 ${
                          msg.feedbackGiven === 'thumb_down' ? 'bg-rose-100 text-rose-700 font-bold' : ''
                        }`}
                        title="Chưa hữu ích"
                      >
                        <ThumbsDown className="w-3.5 h-3.5" />
                        <span>Chưa</span>
                      </button>
                    </div>

                    <button
                      onClick={() => handleEscalateWithContext('High')}
                      className="text-indigo-600 hover:text-indigo-800 font-medium underline inline-flex items-center gap-1 cursor-pointer"
                    >
                      <span>Chưa giải quyết được? Gửi yêu cầu hỗ trợ</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}

                <div
                  className={`text-[10px] mt-1 flex items-center justify-between gap-2 ${
                    msg.sender === 'user' ? 'text-indigo-200 text-right' : 'text-slate-400'
                  }`}
                >
                  {msg.sender === 'bot' && msg.latency_ms !== undefined ? (
                    <div className="flex items-center gap-2 font-mono">
                      <span>⚡ {msg.latency_ms}ms</span>
                      {msg.confidence !== undefined && (
                        <span>• Tin cậy: {(msg.confidence * 100).toFixed(0)}%</span>
                      )}
                    </div>
                  ) : (
                    <span />
                  )}
                  <span>{msg.time}</span>
                </div>
              </div>
            </div>
          ))}

          {isBotTyping && !chatMessages[chatMessages.length - 1]?.text && (
            <div className="flex gap-3 max-w-md">
              <div className="w-8 h-8 rounded-lg bg-indigo-600 text-white flex items-center justify-center text-xs font-bold shrink-0">
                AI
              </div>
              <div className="bg-white border border-slate-200 rounded-2xl rounded-tl-none p-3.5 text-xs text-slate-500 flex items-center gap-2 shadow-xs">
                <span className="w-2 h-2 rounded-full bg-indigo-600 animate-ping"></span>
                <span>Đang tra cứu Vector Database và tổng hợp trích dẫn...</span>
              </div>
            </div>
          )}

          <div ref={chatEndRef} />
        </div>

        {/* Suggestion Chips */}
        <div className="px-4 py-2 bg-slate-200 border-t border-slate-300 flex items-center gap-2 overflow-x-auto text-xs text-slate-700">
          <span className="font-semibold text-slate-400 shrink-0 text-[11px] flex items-center gap-1">
            <Sparkles className="w-3 h-3 text-indigo-500" />
            Gợi ý câu hỏi:
          </span>
          {getSuggestionChips().map((chip, idx) => (
            <button
              key={idx}
              type="button"
              onClick={() => setChatInput(chip.query)}
              className="px-2.5 py-1 bg-white hover:bg-indigo-50 hover:text-indigo-700 rounded-lg border border-slate-200 shrink-0 text-slate-700 transition-colors cursor-pointer"
            >
              {chip.label}
            </button>
          ))}
        </div>

        {/* Chat Input Bar */}
        <form onSubmit={handleSendChat} className="p-3 sm:p-4 bg-white border-t border-slate-200 flex items-center gap-2">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              id="chat-query-input"
              type="text"
              aria-label="Nhập câu hỏi cho trợ lý AI"
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              placeholder={getPlaceholderText()}
              className="w-full pl-10 pr-4 py-2.5 text-sm bg-slate-100 border border-slate-400 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:bg-white transition-all text-slate-900 placeholder:text-slate-500"
            />
          </div>
          <button
            id="chat-submit-button"
            type="submit"
            disabled={!chatInput.trim() || isBotTyping}
            className={`px-5 py-2.5 rounded-xl font-medium text-sm flex items-center gap-2 transition-all ${
              !chatInput.trim() || isBotTyping
                ? 'bg-slate-100 text-slate-400 cursor-not-allowed'
                : 'bg-indigo-600 text-white hover:bg-indigo-700 shadow-md shadow-indigo-100 active:scale-95 cursor-pointer'
            }`}
          >
            <span>Gửi</span>
            <Send className="w-4 h-4" />
          </button>
        </form>
        <p className="px-4 pb-3 -mt-1 bg-white text-[11px] text-slate-500">
          Trợ lý AI trả lời dựa trên tài liệu của doanh nghiệp và có thể sai. Hãy kiểm tra nguồn trích dẫn hoặc gửi yêu cầu hỗ trợ khi cần.
        </p>
      </div>

        <aside className="bg-white border border-slate-300 rounded-2xl shadow-sm p-4 flex flex-col gap-4 lg:w-72 shrink-0">
          <div className="flex items-center gap-3">
            <div className="relative shrink-0">
              <div className="w-10 h-10 rounded-xl bg-indigo-600 text-white flex items-center justify-center font-bold shadow-md shadow-indigo-100">
                <Bot className="w-5 h-5" />
              </div>
              <span className="absolute -bottom-0.5 -right-0.5 w-3.5 h-3.5 bg-emerald-500 border-2 border-white rounded-full"></span>
            </div>
            <div className="min-w-0">
              <h2 className="font-bold text-slate-800 text-sm sm:text-base truncate">
                {currentWorkspace?.persona_name || "SmartDesk RAG Assistant"}
              </h2>
              <span className="inline-block mt-0.5 bg-indigo-100 text-indigo-700 text-[11px] font-semibold px-2 py-0.5 rounded-full">
                {currentWorkspace?.industry || "Enterprise RAG"}
              </span>
            </div>
          </div>

          <p className="text-xs text-slate-500 leading-relaxed">
            {currentWorkspace?.tone_of_voice || "Tra cứu tự động từ dữ liệu tri thức được kiểm định"}
          </p>

          {/* Workspace Selector */}
          <div className="flex flex-col gap-1.5 bg-slate-100 px-3 py-2.5 rounded-xl border border-slate-300">
            <div className="flex items-center gap-1.5">
              <Building2 className="w-3.5 h-3.5 text-slate-400" />
              <span className="text-[11px] font-semibold text-slate-600">Lĩnh vực:</span>
            </div>
            <div className="relative" ref={workspaceMenuRef}>
              <button
                type="button"
                onClick={() => setIsWorkspaceMenuOpen((open) => !open)}
                aria-haspopup="listbox"
                aria-expanded={isWorkspaceMenuOpen}
                className="w-full flex items-center justify-between gap-2 text-sm font-semibold text-indigo-700 bg-white border border-slate-400 hover:border-indigo-500 rounded-lg pl-3 pr-2.5 py-2 shadow-xs focus:outline-none focus:ring-2 focus:ring-indigo-500 transition-colors cursor-pointer"
              >
                <span className="truncate">{currentWorkspace?.name ?? ''}</span>
                <ChevronDown
                  className={`w-4 h-4 text-indigo-500 shrink-0 transition-transform ${isWorkspaceMenuOpen ? 'rotate-180' : ''}`}
                />
              </button>
              {isWorkspaceMenuOpen && (
                <ul
                  role="listbox"
                  className="absolute z-20 mt-1.5 w-full bg-white border border-slate-200 rounded-xl shadow-lg py-1 max-h-60 overflow-y-auto animate-in fade-in zoom-in-95 duration-100"
                >
                  {workspaces.map((ws) => {
                    const isSelected = ws.id === currentWorkspaceId;
                    return (
                      <li key={ws.id} role="option" aria-selected={isSelected}>
                        <button
                          type="button"
                          onClick={() => {
                            setCurrentWorkspaceId?.(ws.id);
                            setIsWorkspaceMenuOpen(false);
                          }}
                          className={`w-full text-left px-3 py-2 text-sm flex items-center gap-2 transition-colors cursor-pointer ${
                            isSelected
                              ? 'bg-indigo-50 text-indigo-700 font-semibold'
                              : 'text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          <span
                            className={`w-1.5 h-1.5 rounded-full shrink-0 ${isSelected ? 'bg-indigo-600' : 'bg-transparent'}`}
                          ></span>
                          <span className="truncate">{ws.name}</span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </div>

          {/* One-Click Escalation Button */}
          <button
            id="btn-escalate-from-chat"
            onClick={() => handleEscalateWithContext('High')}
            className="flex items-center justify-center gap-1.5 w-full px-3 py-2 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-300/80 font-medium text-xs transition-colors shadow-xs cursor-pointer"
            title="Mở biểu mẫu gửi yêu cầu hỗ trợ với nội dung được điền sẵn"
          >
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
            <span>Gửi yêu cầu hỗ trợ</span>
          </button>
        </aside>
      </div>

      {/* MODAL XEM TOÀN VĂN TÀI LIỆU FAQ / CITATION (Feature 2) */}
      {isModalOpen && (
        <div
          id="citation-article-modal"
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs transition-opacity duration-200"
          onClick={handleCloseModal}
        >
          <div
            className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-2xl w-full max-h-[85vh] flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-200"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="px-6 py-4 border-b border-slate-100 bg-slate-50/80 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-violet-100 text-violet-700 flex items-center justify-center shrink-0 shadow-xs">
                  <BookOpen className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-slate-900 text-base line-clamp-1">
                    {articleData ? articleData.title : selectedCitation?.title || selectedCitation?.code || 'Chi tiết tài liệu'}
                  </h3>
                  <div className="flex items-center gap-2 mt-0.5">
                    <span className="text-[11px] font-semibold text-violet-700 bg-violet-100/70 border border-violet-200 px-2 py-0.5 rounded-md">
                      {articleData?.category || 'Knowledge Base'}
                    </span>
                    <span className="text-[11px] font-mono text-slate-400">
                      ID: {articleData?.doc_id || selectedCitation?.doc_id || 'FAQ'}
                    </span>
                  </div>
                </div>
              </div>

              <button
                onClick={handleCloseModal}
                className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 transition-colors focus:outline-none cursor-pointer"
                aria-label="Đóng modal"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-6 overflow-y-auto custom-scrollbar flex-1 space-y-4 text-slate-700 text-sm leading-relaxed">
              {articleLoading ? (
                <div className="py-12 flex flex-col items-center justify-center text-center space-y-3">
                  <Loader2 className="w-8 h-8 text-violet-600 animate-spin" />
                  <p className="text-xs text-slate-500 font-medium">
                    Đang tải toàn văn bài viết từ kho tri thức SmartDesk...
                  </p>
                </div>
              ) : articleData ? (
                <>
                  <div className="p-3 bg-violet-50/60 border border-violet-100 rounded-xl text-xs text-violet-900 flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-violet-600 shrink-0" />
                    <span>Nội dung đã được chuẩn hóa và lập chỉ mục trong hệ thống RAG Knowledge Base.</span>
                  </div>

                  <div className="prose prose-slate max-w-none text-slate-800 text-sm leading-relaxed whitespace-pre-line">
                    {articleData.content}
                  </div>
                </>
              ) : (
                <div className="py-8 text-center text-slate-400 text-xs">
                  Không tìm thấy bài viết tương ứng trong cơ sở dữ liệu.
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div className="px-6 py-3.5 border-t border-slate-100 bg-slate-50/60 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs text-slate-500">
                <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                <span className="font-medium text-slate-700">Nguồn tri thức SmartDesk (Đã xác thực)</span>
                {articleData?.source_url && (
                  <>
                    <span>•</span>
                    <a
                      href={articleData.source_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-indigo-600 hover:text-indigo-800 underline inline-flex items-center gap-1"
                    >
                      <span>{articleData.source_url}</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </>
                )}
              </div>

              <button
                type="button"
                onClick={handleCloseModal}
                className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold shadow-xs transition-colors cursor-pointer"
              >
                Đã hiểu / Đóng
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

