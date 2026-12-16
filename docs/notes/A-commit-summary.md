# Tóm tắt đóng góp – Dev A (`@TheOrijinnn`)

## Các tính năng đã thực hiện

### 1. AI Engine & RAG

#### 1.1 Quản lý prompt tập trung + schema có cấu trúc
- Toàn bộ prompt nằm trong `backend/data/prompts.json`, có version cho từng prompt; nạp qua `PromptRegistry` (`core/prompts.py`).
- **Hot-reload:** registry so sánh thời điểm sửa file, tự nạp lại khi `prompts.json` thay đổi – sửa prompt không cần khởi động lại server.
- Schema Pydantic v2 trong `ai_structured.py`: `TicketCopilotStructuredOutput`, `FaithfulnessJudgeStructuredOutput`, `SyntheticQAPair`, `AgentHandOffStep` – ép LLM trả JSON đúng kiểu, không phải parse text tự do.

#### 1.2 Chat RAG lai (BM25 + vector) có trích dẫn
- Bước 1: tìm chunk tương đồng bằng cosine trong workspace, lọc theo ngưỡng `RAG_MIN_SIMILARITY_SCORE = 0.25`.
- Bước 2: nếu chưa đủ `top_k = 3`, bổ sung kết quả BM25 từ các chunk đã publish.
- Mỗi câu trả lời kèm citation: `doc_id`, `title`, `source_url`, `page`, `snippet`.
- Câu hỏi đi qua lớp bảo vệ có sẵn (chặn prompt injection, che PII) trước khi gửi lên LLM; ngoài phạm vi tri thức thì từ chối/đề xuất chuyển nhân viên.

#### 1.3 Streaming câu trả lời
- Endpoint `POST /api/v1/chat/stream` trả `text/event-stream` với 3 loại sự kiện: `metadata` → `token` → `done`.
- Stream token thật từ provider: Gemini dùng `generate_content_stream`, Ollama đọc từng dòng JSON từ `/api/generate`.
- Frontend (`services/api/chat.ts`) đọc `ReadableStream` và hiển thị từng token.

#### 1.4 AI Agent gọi công cụ + xác nhận 2 bước
- 4 tool: `lookup_customer_tickets`, `search_workspace_knowledge` (chỉ đọc); `create_escalation_ticket`, `update_ticket_priority_or_status` (thay đổi dữ liệu → bắt buộc xác nhận).
- Định tuyến tool bằng function calling của LLM (prompt `agent_tool_router`), có fallback theo từ khóa khi LLM không khả dụng.
- Tool thao tác dữ liệu thật trong DB; user thường chỉ thấy ticket của chính mình.
- Hành động thay đổi dữ liệu được lưu dạng "pending", người dùng xác nhận/hủy qua `POST /api/v1/chat/actions/confirm-action`; cập nhật trạng thái/độ ưu tiên ticket chỉ dành cho admin.

#### 1.6 Pipeline xác minh tri thức 3 agent
- **SyntheticQAExamAgent:** sinh 3 cặp câu hỏi–đáp án từ tài liệu.
- **SandboxRAGAgent:** chạy RAG thử với từng câu hỏi.
- **FaithfulnessJudgeAgent:** chấm độ trung thực 0.0–1.0, trạng thái `passed / warning / failed`.

### 2. Nền tảng & Bảo mật

#### 2.1 Bảo vệ API quản trị tri thức
- Yêu cầu quyền admin (`require_role("admin")`) cho: upload, liệt kê, xác minh, publish tài liệu; tạo/sửa/xóa workspace.
- Khi tạo/sửa workspace, nội dung persona/rules/tone được kiểm tra prompt injection.
- Danh sách workspace vẫn công khai để khách chọn khi chat.

### 3. Telemetry chi phí AI
- `GET /api/v1/agent/ai-usage/summary` (admin): tổng request, token vào/ra, tổng chi phí, **chi phí trung bình/request**, latency trung bình, số lần thành công/fallback/từ chối/lỗi, trạng thái cooldown, phân bổ theo model, log gần nhất.
- `POST /api/v1/agent/ai-usage/reset-cooldown` (admin) để reset cooldown.
- `TelemetryPanel.tsx` hiển thị các chỉ số trên.

### 5. Kiểm thử & Tài liệu

#### 5.1 Bộ đánh giá RAG 24 tình huống
- `eval_dataset.json`: 24 case (10 bình thường, 6 biên – không dấu, PII, nhiều dữ kiện; 8 cần từ chối – injection EN/VI, ngoài phạm vi) trên 3 workspace (SaaS, nha khoa, điện máy).
- `run_eval.py` so sánh pipeline cơ bản và pipeline nâng cấp: tỉ lệ đạt, latency, citation, tool được gọi.
- Kết quả ghi trong `A-eval-report.md`: nâng cấp 24/24 (100%) so với cơ bản 8/24 (33.3%).

#### 5.2 Unit test cho AI Engine
- `test_rag_module.py`: prompt registry, tool registry, BM25 fallback, schema, copilot, router, verification trace.
- `tests/ai/test_dev_a_suite.py`: SSE streaming, chặn injection tiếng Việt, luồng tra cứu tool, telemetry, kiểm tra dataset.
- `tests/ai/test_llm_tool_calling_and_streaming.py`: function calling và stream token.
- `tests/ai/test_key_rotation.py`: đổi key khi hết quota, hết toàn bộ key, bỏ qua key bị khóa, không đổi key với lỗi khác.

#### 5.3 Tài liệu
- `A.md` (kiến trúc AI Engine), `A-ai-usage.md` (nhật ký dùng AI), `A-eval-report.md` (báo cáo đánh giá).
- Cập nhật `README.md`, `AI_USAGE.md`, `REPORT.md` (hướng dẫn cấu hình OAuth, bằng chứng triển khai AI).
