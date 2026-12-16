# Đánh giá hệ thống SmartDesk AI theo tiêu chí đồ án cuối kỳ

- **Tài liệu tiêu chí:** `Final_Project_Assignment_2026-2027.docx` (đã đọc toàn văn, mục 1–11).
- **Mã nguồn được đánh giá:** nhánh `master`, commit `4f03542` ("Merge pull request #1 from BapVitHoang/Hoang").
- **Phương pháp:** chỉ đọc mã nguồn, tài liệu và lịch sử Git. Web **không chạy** khi đánh giá: `localhost:3000`, `localhost:5173` và `localhost:8000/api/v1/health` đều không phản hồi. Vì vậy toàn bộ phần UI **chưa được kiểm tra trên giao diện chạy thật**.

---

## 1. Kết luận

**Hệ thống: ĐỦ MỘT PHẦN tiêu chuẩn.** Trên 56 tiêu chí: **29 Đạt**, **19 Đạt một phần**, **2 Chưa đạt**, **6 Không xác định**. Phần tài liệu (user story, RTM, ADR, AI_USAGE, báo cáo, slide) và lõi RAG, structured output, guardrail, eval, telemetry đều tốt.

3 thiếu sót nghiêm trọng nhất:
1. **Tool agent không do LLM gọi.** Việc chọn công cụ hoàn toàn bằng regex ([agent_tools.py](backend/app/services/agent_tools.py#L577-L717)), trái với yêu cầu 4.1-B "The LLM calls at least 3 tools". Điều này kéo theo yêu cầu "nhóm 3 người phải có ≥ 3 năng lực".
2. **API tài liệu và workspace không có JWT.** Upload, xóa, sát hạch và publish tài liệu, cùng tạo/sửa workspace, đều gọi được mà không cần đăng nhập. Vi phạm yêu cầu "APIs secured with JWT" và bảo mật dữ liệu.
3. **Đăng nhập OAuth2 Google không có trên giao diện.** Backend đã xác thực ID token, nhưng frontend chỉ có nút đăng nhập demo.

---

## 2. Bảng tiêu chí (A)

| ID | Tiêu chí (sát nguyên văn) | Loại | Mục nguồn | Điểm/Trọng số |
|---|---|---|---|---|
| C01 | Nhóm 1–3 thành viên | Bắt buộc | §1 | – |
| C02 | Prototype chạy được của ứng dụng dùng AI, giải quyết vấn đề thực cho nhóm người dùng rõ ràng | Bắt buộc | §1 | – |
| C03 | Phần AI phải làm việc thật: trả lời từ dữ liệu của app, hành động qua tool, hoặc ra quyết định người dùng dựa vào; chat box chỉ chuyển tiếp tới LLM là không đủ | Bắt buộc | §1 | – |
| C04 | Đề tài có người dùng thật, vấn đề thật và dữ liệu để AI làm việc | Bắt buộc | §2 | – |
| C05 | Chọn Web hoặc Mobile; frontend dùng React/Next.js/Angular/Vue/Blazor (web) | Bắt buộc | §3 Frontend | – |
| C06 | Có ít nhất một tính năng hiện đại (streaming AI trong UI, SSR/SSG, PWA offline, camera/GPS…) | Bắt buộc | §3 Frontend | – |
| C07 | Backend là Node.js, Python (FastAPI/Flask), ASP.NET Core hoặc Spring Boot | Bắt buộc | §3 Backend | – |
| C08 | RESTful API có ít nhất CRUD cơ bản, bảo vệ bằng JWT | Bắt buộc | §3 Backend | – |
| C09 | Có database (SQL/NoSQL); nếu dùng RAG thì có vector store | Bắt buộc | §3 Backend | – |
| C10 | Mọi lời gọi LLM đi qua backend; API key không bao giờ nằm trong frontend hay Git repo | Bắt buộc | §3 Backend | – |
| C11 | Đăng nhập OAuth2 (Google/GitHub/Facebook) có phân quyền theo vai trò (tối thiểu admin và user) | Bắt buộc | §3 Integration | – |
| C12 | Cập nhật thời gian thực (WebSocket/SignalR/SSE/Firebase); streaming câu trả lời AI từng token được tính | Bắt buộc | §3 Integration | – |
| C13 | Triển khai bằng Docker Compose cục bộ hoặc hosting miễn phí; demo phải chạy từ bản đã triển khai hoặc container hóa | Bắt buộc | §3 Integration | – |
| C14 | Cài ít nhất 2 năng lực AI; nhóm 3 người phải có ít nhất 3 | Bắt buộc | §4.1 | – |
| C15 | A. RAG: chunking, embedding, vector search, câu trả lời hiển thị nguồn; bot nói không biết khi dữ liệu không có | Tùy chọn trong 4.1 | §4.1 | – |
| C16 | B. Tool agent: LLM gọi ít nhất 3 tool đọc hoặc thay đổi dữ liệu thật; mọi hành động thay đổi dữ liệu phải hỏi xác nhận trước | Tùy chọn trong 4.1 | §4.1 | – |
| C17 | C. Structured output: LLM trả JSON được kiểm tra theo schema, và app dùng kết quả trong logic | Tùy chọn trong 4.1 | §4.1 | – |
| C18 | D. Multimodal: ảnh/PDF/giọng nói được AI xử lý, kết quả được lưu và sử dụng | Tùy chọn trong 4.1 | §4.1 | – |
| C19 | E. Multi-agent: ≥ 2 agent khác vai trò, bàn giao rõ ràng, thể hiện trong log | Tùy chọn trong 4.1 | §4.1 | – |
| C20 | Giải thích model đã chọn và lý do (chất lượng, chi phí, tốc độ, riêng tư) | Bắt buộc | §4.2 | – |
| C21 | Prompt lưu trong file/config, có lịch sử phiên bản trong Git, không hard-code rải rác | Bắt buộc | §4.2 | – |
| C22 | Guardrail xử lý (1) prompt injection, (2) yêu cầu ngoài phạm vi, (3) phản hồi AI sai/lỗi (timeout, JSON sai, rỗng); trình diễn từng trường hợp trong demo | Bắt buộc | §4.2 | – |
| C23 | Bộ eval ≥ 20 case có kết quả mong đợi (normal, edge, should-refuse); chạy và báo pass rate trước/sau ít nhất một cải tiến | Bắt buộc | §4.2 | – |
| C24 | Log mỗi request AI (phiên bản prompt, tool đã gọi, token, latency); hiển thị chi phí và thời gian phản hồi trung bình mỗi request | Bắt buộc | §4.2 | – |
| C25 | Khi dịch vụ AI ngừng, các tính năng không dùng AI vẫn chạy và có thông báo rõ ràng | Bắt buộc | §4.2 | – |
| C26 | 8–15 user story, mỗi story có acceptance criteria | Bắt buộc | §5.1 | – |
| C27 | Bảng truy vết: User story → API/component → file nguồn → test case | Bắt buộc | §5.1 | – |
| C28 | Sơ đồ kiến trúc gồm frontend, backend, database, vector store, LLM provider và luồng dữ liệu của một request AI | Bắt buộc | §5.2 | – |
| C29 | ≥ 3 ADR (quyết định, phương án đã xét, lý do chọn), ít nhất 1 ADR về thiết kế AI | Bắt buộc | §5.2 | – |
| C30 | AI_USAGE.md liệt kê phần chính sinh bằng AI, công cụ, **prompt chính**, và những gì đã kiểm tra/sửa | Bắt buộc | §5.3 | – |
| C31 | AI_USAGE.md có ≥ 2 trường hợp code AI sinh ra sai/chưa tốt và cách phát hiện, sửa | Bắt buộc | §5.3 | – |
| C32 | Mỗi thành viên sở hữu ít nhất một module | Bắt buộc | §5.4 | – |
| C33 | Lịch sử Git có commit của mọi thành viên; thành viên gần như không có commit phải giải thích trong báo cáo | Bắt buộc | §5.4 | – |
| C34 | Quản lý người dùng: OAuth2 + JWT, phân quyền admin/user | Bắt buộc | §6 | – |
| C35 | CRUD cho dữ liệu chính của app | Bắt buộc | §6 | – |
| C36 | Tìm kiếm, lọc, sắp xếp có phân trang | Bắt buộc | §6 | – |
| C37 | Cập nhật thời gian thực hoặc streaming | Bắt buộc | §6 | – |
| C38 | Upload file, dùng làm đầu vào cho AI khi có thể | Bắt buộc | §6 | – |
| C39 | Admin dashboard có số liệu AI: số request, chi phí, latency trung bình, request lỗi/bị từ chối | Bắt buộc | §6 | – |
| C40 | UI responsive (desktop và mobile) | Bắt buộc | §7 | – |
| C41 | Dữ liệu lưu bền vững trong database | Bắt buộc | §7 | – |
| C42 | Bảo mật: không có secret trong repo, validate input ở mọi API, user chỉ thấy dữ liệu của mình (kể cả trong kết quả RAG) | Bắt buộc | §7 | – |
| C43 | Quyền riêng tư: nêu dữ liệu người dùng nào được gửi tới LLM provider và cách giới hạn | Bắt buộc | §7 | – |
| C44 | Kiểm thử: unit test cho logic nghiệp vụ cốt lõi, cộng bộ eval AI | Bắt buộc | §7 | – |
| C45 | Nộp milestone M1 (proposal) và M2 (demo giữa kỳ: 1 năng lực AI end-to-end, 10 case eval, ≥ 1 ADR, AI_USAGE.md đã bắt đầu) | Bắt buộc | §8 | – |
| C46 | Repo có README: cách chạy (Docker hoặc link deploy), biến môi trường cần thiết (không kèm giá trị), tài khoản test | Bắt buộc | §9 | – |
| C47 | Báo cáo PDF 10–20 trang gồm user story + RTM, sơ đồ kiến trúc, ADR, thiết kế AI, kết quả eval, tóm tắt chi phí/latency, hạn chế | Bắt buộc | §9 | – |
| C48 | AI_USAGE.md trong repo (§5.3) | Bắt buộc | §9 | – |
| C49 | Slide thuyết trình tối đa 15 slide | Bắt buộc | §9 | – |
| C50 | Video demo 3–5 phút làm dự phòng | Bắt buộc | §9 | – |
| C51 | Demo 8 phút: luồng chính và tính năng AI, có ít nhất một case guardrail | Bắt buộc | §10 | Demo & Presentation 10% |
| C52 | Live change 10 phút: chủ module thực hiện thay đổi nhỏ do giảng viên yêu cầu và giải thích | Bắt buộc | §10 | Demo & Presentation 10% |
| C53 | Q&A cá nhân 12 phút; mọi thành viên phải có mặt | Bắt buộc | §10 | Individual Understanding 20% |
| C54 | Understanding gate: không giải thích được module của mình → điểm bị chặn ở 50% điểm nhóm | Luật chấm | §11 | Trần 50% |
| C55 | Thiếu hoặc thiếu rõ ràng AI_USAGE.md → trừ 10% điểm nhóm | Luật chấm (phạt) | §11 | −10% |
| C56 | Có secret (API key, mật khẩu) trong lịch sử Git → trừ 5% điểm nhóm | Luật chấm (phạt) | §11 | −5% |

**Trọng số (§11):** Requirements & Design 15% · Technical Implementation 15% · AI Features 25% · AI Quality & Safety 10% · Demo & Presentation 10% · Individual Understanding 20% · UI/UX 5%.

✅ A — Trích xuất tiêu chí — 56 tiêu chí

---

## 3. Đánh giá theo tiêu chí (B)

Công sức: S ≤ nửa ngày · M ≤ 2 ngày · L > 2 ngày.

| ID | Trạng thái | Bằng chứng | Còn thiếu | Ưu tiên | Công sức |
|---|---|---|---|---|---|
| C01 | Đạt | 3 thành viên: [AI_USAGE.md](AI_USAGE.md#L7-L9), `docs/TEAM_ROSTER.md` | – | – | – |
| C02 | Đạt | Đủ frontend, backend, DB; 130 hàm test trong 20 file `backend/tests/` | Chưa chạy thật trong lần đánh giá này | Thấp | – |
| C03 | Đạt | RAG trên tài liệu workspace ([rag_service.py](backend/app/services/rag_service.py#L90-L135)), triage ticket bằng structured output ([ticket_copilot_service.py](backend/app/services/ticket_copilot_service.py#L164)). Bỏ AI đi thì vẫn còn CRUD ticket và FAQ BM25, nhưng giá trị chính (trả lời có nguồn, tự phân loại) mất đi, nên AI đúng là lõi | – | – | – |
| C04 | Đạt | User story cho khách hàng, nhân viên hỗ trợ, admin: [docs/PROPOSAL.md](docs/PROPOSAL.md#L26-L41); dữ liệu mẫu `backend/data/sample_documents/*`, `seed_faq.json` | – | – | – |
| C05 | Đạt | React 19 + Vite 6: `frontend/package.json` | – | – | – |
| C06 | Đạt một phần | Frontend đọc SSE bằng `getReader()` ([chat.ts](frontend/src/services/api/chat.ts#L161-L177)). Nhưng backend **chờ có đủ câu trả lời rồi mới cắt theo dấu cách** để gửi ([rag_service.py](backend/app/services/rag_service.py#L503-L534); [llm_service.py](backend/app/services/llm_service.py#L778-L792)). Đây là streaming giả lập, không phải token thật từ LLM | Stream thật từ LLM (`generate_content_stream` của Gemini, `stream: true` của Ollama) | Trung bình | M |
| C07 | Đạt | FastAPI: [backend/app/main.py](backend/app/main.py#L81) | – | – | – |
| C08 | Đạt một phần | Ticket có đủ CRUD + JWT ([tickets.py](backend/app/api/v1/endpoints/tickets.py#L23-L38), [L193-L204](backend/app/api/v1/endpoints/tickets.py#L193-L204), [L236-L245](backend/app/api/v1/endpoints/tickets.py#L236-L245)). **Toàn bộ endpoint tài liệu không có `get_current_user`** ([documents.py](backend/app/api/v1/endpoints/documents.py#L35-L229)); tạo/sửa workspace cũng không có ([workspaces.py](backend/app/api/v1/endpoints/workspaces.py#L32-L36), [L91-L95](backend/app/api/v1/endpoints/workspaces.py#L91-L95)) | Thêm `Depends(require_role("admin"))` cho upload/xóa/verify/publish tài liệu và tạo/sửa workspace | **Cao** | S |
| C09 | Đạt | `pgvector/pgvector:pg16` + volume ([docker-compose.yml](docker-compose.yml#L3)); truy vấn `cosine_distance` ([embedding_service.py](backend/app/services/embedding_service.py#L295)) | – | – | – |
| C10 | Đạt một phần | LLM chỉ được gọi từ backend; không tìm thấy `AIza`/`GEMINI` trong `frontend/src`. Lịch sử Git: commit `c221813` gỡ một **JWT secret mặc định dạng chữ** khỏi `backend/.env.example` và `config.py`; commit `cb404fe` có một chuỗi dạng `AIzaSy…` trong file test (giá trị đã được che khi quét) | Xác nhận chuỗi `AIzaSy…` trong test là giả; ghi rõ trong báo cáo rằng JWT mặc định chỉ là placeholder và đã thay | Trung bình | S |
| C11 | Đạt một phần | Backend xác thực chữ ký Google ID token ([security.py](backend/app/core/security.py#L317-L322), [auth.py](backend/app/api/v1/endpoints/auth.py#L152-L165)); RBAC `require_role` ([deps.py](backend/app/core/deps.py#L71)). **Frontend có hàm `loginWithGoogle` ([auth.ts](frontend/src/services/api/auth.ts#L46)) nhưng không chỗ nào gọi tới**; UI chỉ có nút demo ([LoginSwitcher.tsx](frontend/src/features/auth/LoginSwitcher.tsx#L115-L123)) | Thêm nút "Đăng nhập bằng Google" (Google Identity Services) gọi `loginWithGoogle` | **Cao** | M |
| C12 | Đạt một phần | Như C06: SSE `POST /chat/stream` ([chat_stream.py](backend/app/api/v1/endpoints/chat_stream.py#L25-L75)) nhưng token là giả lập | Như C06 | Trung bình | M |
| C13 | Đạt một phần | Có `docker-compose.yml` (postgres, backend, frontend) và 2 Dockerfile. **README chỉ hướng dẫn chạy bằng `.bat` hoặc `uvicorn`/`npm`** ([README.md](README.md#L113-L127)); không có `docker compose up`, không có link deploy | Thêm mục "Chạy bằng Docker Compose" vào README; demo từ container | **Cao** | S |
| C14 | Đạt một phần | A Đạt, C Đạt; B và E chỉ Đạt một phần (xem C16, C19). Nhóm 3 người cần ≥ 3 năng lực đạt đầy đủ | Hoàn thiện B (LLM gọi tool thật) | **Cao** | M |
| C15 | Đạt | Chunking 700/100 ([document_service.py](backend/app/services/document_service.py#L90), [config.py](backend/app/core/config.py#L65-L66)); embedding `gemini-embedding-001`; pgvector; schema citation ([schemas/chat.py](backend/app/schemas/chat.py#L7-L17)); từ chối khi không có tài liệu ([rag_service.py](backend/app/services/rag_service.py#L310-L347)) | – | – | – |
| C16 | Đạt một phần | Có 4 tool, tool thay đổi dữ liệu có `requires_confirmation=True` ([agent_tools.py](backend/app/services/agent_tools.py#L513-L575)) và endpoint xác nhận ([chat_actions.py](backend/app/api/v1/endpoints/chat_actions.py#L56)). **Nhưng `detect_and_route_tool` chọn tool bằng regex và trích tham số bằng từ khóa** ([agent_tools.py](backend/app/services/agent_tools.py#L577-L717)); LLM không quyết định gọi tool nào. Tool `search_workspace_knowledge` không có đường gọi trong router | Dùng function calling thật (`tools=[FunctionDeclaration…]` của Gemini, `tools` của Ollama), giữ regex làm fallback khi AI ngừng; log `tools_called` từ phản hồi của LLM | **Cao** | M |
| C17 | Đạt | `TicketCopilotStructuredOutput` (`backend/app/schemas/ai_structured.py`); `model_validate_json` ([llm_service.py](backend/app/services/llm_service.py#L756)); kết quả dùng để gán category/priority/tags ([ticket_copilot_service.py](backend/app/services/ticket_copilot_service.py#L164)) | – | – | – |
| C18 | Chưa đạt (không chọn, không bắt buộc) | Báo cáo ghi rõ "NOT SELECTED" ([REPORT.md](docs/REPORT.md#L351)). PDF chỉ được trích text rồi embedding, không qua model đa phương thức | Không bắt buộc nếu B, C, E đạt | Thấp | L |
| C19 | Đạt một phần | Có pipeline 3 agent thật kèm trace ([verification_service.py](backend/app/services/verification_service.py#L383-L545)). Nhưng `get_agent_trace` **trả về trace dựng sẵn với latency cố định 42.5/68.2/35.1 ms** khi không có trong cache bộ nhớ ([verification_service.py](backend/app/services/verification_service.py#L43-L84)); restart server là mất trace thật | Lưu trace vào DB (`Verification`); trả 404 hoặc "chưa sát hạch" thay vì dựng trace giả | Trung bình | M |
| C20 | Đạt | ADR-001 (Gemini 3.5 Flash Lite / Ollama / BM25; tốc độ, chi phí, offline): `docs/adr/ADR-001-dual-ai-provider-and-bm25-fallback.md` | – | – | – |
| C21 | Đạt một phần | `backend/data/prompts.json` + `backend/app/core/prompts.py` (có version, hot-reload). Còn hard-code `SYSTEM_INSTRUCTION` ([llm_service.py](backend/app/services/llm_service.py#L41)) và câu từ chối ([agent_tools.py](backend/app/services/agent_tools.py#L609-L613)) | Đưa 2 chuỗi trên vào `prompts.json` | Trung bình | S |
| C22 | Đạt (theo mã) | (1) injection → HTTP 400 ([security.py](backend/app/core/security.py#L51-L82), [chat_stream.py](backend/app/api/v1/endpoints/chat_stream.py#L45-L61)); (2) ngoài phạm vi ([rag_service.py](backend/app/services/rag_service.py#L310-L347)); (3) timeout ([llm_service.py](backend/app/services/llm_service.py#L394)), rỗng ([L601](backend/app/services/llm_service.py#L601)), JSON sai ([L756](backend/app/services/llm_service.py#L756)) | Chưa kiểm chứng kịch bản demo có đủ cả 3 case | Thấp | S |
| C23 | Đạt | 24 case (10 normal / 6 edge / 8 should_refuse) trong `backend/data/eval_dataset.json`; `backend/scripts/run_eval.py`; 8/24 → 24/24 ([A-eval-report.md](docs/notes/A-eval-report.md#L20-L27)) | Chưa chạy lại trong lần đánh giá này. Nên chuẩn bị giải thích nguồn gốc baseline ([REPORT.md](docs/REPORT.md#L315-L320)) vì 100% dễ bị hỏi | Thấp | S |
| C24 | Đạt một phần | Model `AIUsageLog` (prompt_version, tools_called, tokens, cost, latency, status): `backend/app/models/ai_usage.py`; UI hiển thị **tổng** chi phí và latency trung bình ([TelemetryPanel.tsx](frontend/src/features/telemetry/TelemetryPanel.tsx#L172-L230)) | Hiển thị **chi phí trung bình mỗi request** (`total_cost_usd / total_requests`) | Trung bình | S |
| C25 | Đạt | BM25 (`backend/app/services/fallback_service.py`); cờ `is_fallback`; nhãn trong chat ([ChatView.tsx](frontend/src/components/ChatView.tsx#L431-L435)); CRUD ticket không phụ thuộc LLM | Câu thông báo chưa rõ (xem mục 6) | Thấp | S |
| C26 | Đạt | 12 user story có acceptance criteria ([PROPOSAL.md](docs/PROPOSAL.md#L26-L41)) | – | – | – |
| C27 | Đạt | RTM ([PROPOSAL.md](docs/PROPOSAL.md#L112-L127)); [REPORT.md](docs/REPORT.md#L100-L142) | – | – | – |
| C28 | Đạt | Sơ đồ Mermaid gồm FE, API, guardrail, RAG, LLM, embedding, pgvector, fallback ([PROPOSAL.md](docs/PROPOSAL.md#L75-L110)) | – | – | – |
| C29 | Đạt | 4 ADR trong `docs/adr/`; ADR-001 và ADR-003 về thiết kế AI | – | – | – |
| C30 | Đạt một phần | Bảng công cụ và phạm vi ([AI_USAGE.md](AI_USAGE.md#L13-L23)), quy trình kiểm tra ([L27-L35](AI_USAGE.md#L27-L35)). **Không có cột hoặc mục "prompt chính"** | Thêm prompt chính cho từng phần lớn (RAG, tools, auth, UI) | **Cao** (dính luật −10% và điểm cá nhân 20%) | S |
| C31 | Đạt | 5 case study kèm commit ([AI_USAGE.md](AI_USAGE.md#L37-L76)) | – | – | – |
| C32 | Đạt | Phân quyền module trong `AGENTS.md` §6 và `docs/ARCHITECTURE.md` | – | – | – |
| C33 | Đạt một phần | `git shortlog HEAD`: Bap 121, TheOrijinnn 9, TKhanhJK 8. Báo cáo có giải thích ([REPORT.md](docs/REPORT.md#L53-L61)), nhưng số liệu trong báo cáo (114/124, 9/10, 8/8) không khớp với `master` hiện tại | Cập nhật số commit theo nhánh nộp; giải thích cụ thể phần việc của Dev A và Dev C bị commit dưới tài khoản người tích hợp | Trung bình | S |
| C34 | Đạt một phần | Như C11 | Như C11 | Cao | M |
| C35 | Đạt | Ticket: POST/GET/PATCH/DELETE ([tickets.py](backend/app/api/v1/endpoints/tickets.py#L23-L245)) | – | – | – |
| C36 | Đạt | `search`, `status`, `category`, `priority`, `sort_by`, `page`, `limit`, `X-Total-Count` ([tickets.py](backend/app/api/v1/endpoints/tickets.py#L67-L150)); UI phân trang ([AgentDashboardView.tsx](frontend/src/components/AgentDashboardView.tsx#L43-L118)) | – | – | – |
| C37 | Đạt một phần | Như C12 | Như C06 | Trung bình | M |
| C38 | Đạt | Upload `.pdf/.txt/.md` → chunk → embedding → sát hạch → publish → RAG ([documents.py](backend/app/api/v1/endpoints/documents.py#L35-L57)) | Endpoint thiếu xác thực (C08) | Cao | S |
| C39 | Đạt | API chỉ cho admin ([ai_usage.py](backend/app/api/v1/endpoints/ai_usage.py#L127-L166)); UI hiển thị số request, lỗi, chi phí, latency TB, fallback, refused ([TelemetryPanel.tsx](frontend/src/features/telemetry/TelemetryPanel.tsx#L172-L230)) | – | – | – |
| C40 | Đạt một phần | Có breakpoint `sm:/md:/lg:` ở các view chính (ví dụ [AgentDashboardView.tsx](frontend/src/components/AgentDashboardView.tsx#L266-L268)); có file bằng chứng `docs/audit/06-evidence/item-K-mobile-ui.txt` | Chưa kiểm tra trên giao diện thật ở 375px/1440px | Thấp | S |
| C41 | Đạt | PostgreSQL có volume `pgdata` ([docker-compose.yml](docker-compose.yml#L21)) | – | – | – |
| C42 | Đạt một phần | `.env` nằm trong `.gitignore`; schema Pydantic; ticket lọc theo email cho user ([tickets.py](backend/app/api/v1/endpoints/tickets.py#L97-L99), [L184](backend/app/api/v1/endpoints/tickets.py#L184)); tool tra cứu giới hạn đúng chủ sở hữu ([agent_tools.py](backend/app/services/agent_tools.py#L332-L333)). Endpoint tài liệu và workspace mở (C08); secret mặc định trong lịch sử Git (C10) | Như C08 và C10 | **Cao** | S |
| C43 | Đạt | `redact_pii` trước khi gọi LLM ([llm_service.py](backend/app/services/llm_service.py#L548)); chính sách trong [README.md](README.md#L172) và [REPORT.md](docs/REPORT.md#L276-L290) | – | – | – |
| C44 | Đạt | 130 hàm `test_` trong 20 file; bộ eval 24 case | Chưa chạy pytest (lệnh sẽ ghi DB SQLite) | Thấp | – |
| C45 | Không xác định | Không có bằng chứng nộp M1/M2 trong repo (tài liệu để trống tuần) | Kiểm tra trên LMS của môn | Thấp | S |
| C46 | Đạt một phần | Biến môi trường ([README.md](README.md#L96-L104)); `backend/.env.example` đủ tên biến; tài khoản test ([README.md](README.md#L163-L168)). Thiếu hướng dẫn Docker (C13); README gốc không liệt kê `JWT_SECRET_KEY`, `GOOGLE_OAUTH_CLIENT_ID`, `DEMO_LOGIN_ENABLED` | Bổ sung mục Docker và bảng đầy đủ tên biến (không kèm giá trị) | Cao | S |
| C47 | Đạt | `docs/REPORT.pdf` **11 trang** (đếm object trang); `docs/REPORT.md` có đủ các chương, gồm hạn chế ([L345](docs/REPORT.md#L345)) | Cập nhật PDF sau khi sửa C33 | Thấp | S |
| C48 | Đạt một phần | Như C30 | Như C30 | Cao | S |
| C49 | Đạt | `docs/SLIDES.pptx` **15 slide**; `docs/SLIDES.pdf` 15 trang | – | – | – |
| C50 | **Chưa đạt** | Chỉ có kế hoạch quay ([DEMO_VIDEO_CHECKLIST.md](docs/DEMO_VIDEO_CHECKLIST.md#L1)); không tìm thấy link hay file video | Quay video 3–5 phút, đưa link vào README và REPORT | **Cao** | S |
| C51 | Không xác định | Có kịch bản demo trong `docs/PRESENTATION_AND_DEMO.md` | Diễn tập có case guardrail (prompt injection) | Trung bình | S |
| C52 | Không xác định | Diễn ra tại buổi bảo vệ | Mỗi chủ module tập: đổi chunk size, thêm trường structured output, thêm tool | Trung bình | S |
| C53 | Không xác định | Diễn ra tại buổi bảo vệ | Tập truy vết US → code, nhất là khi phải giải thích vì sao tool dùng regex | Trung bình | S |
| C54 | Không xác định | Phụ thuộc vấn đáp | Dev A và Dev C cần nắm module của mình vì số commit thấp | Cao | M |
| C55 | Đạt (không bị trừ) | AI_USAGE.md có đủ và chi tiết | Thiếu "prompt chính" có thể bị coi là chưa đầy đủ (C30) | Cao | S |
| C56 | Không xác định (rủi ro) | JWT secret mặc định dạng chữ trong lịch sử (`c221813`); chuỗi dạng API key trong test (`cb404fe`); mật khẩu demo trong [backend/README.md](backend/README.md#L137-L144) | Xác minh và giải thích trong báo cáo; đổi mật khẩu demo khi triển khai | Trung bình | S |

✅ B — Đánh giá theo tiêu chí — 56 tiêu chí (29 Đạt / 19 Đạt một phần / 2 Chưa đạt / 6 Không xác định)

---

## 4. Danh sách còn thiếu theo ưu tiên (C)

| # | Thiếu gì | Ảnh hưởng | Việc cụ thể | Ưu tiên | Công sức |
|---|---|---|---|---|---|
| 2 | JWT cho API tài liệu và workspace | C08, C38, C42 | Thêm `admin: User = Depends(require_role("admin"))` vào 7 endpoint trong `documents.py` và vào POST/PUT trong `workspaces.py`; thêm test 401/403 | Cao | S |
| 3 | Hướng dẫn chạy bằng Docker | C13, C46 | Thêm vào README: `docker compose up --build`, cổng 3000/8000, bảng đủ tên biến môi trường | Cao | S |
| 4 | "Prompt chính" trong AI_USAGE.md | C30, C48, C55, C54 | Thêm cột hoặc mục "Prompt chính" cho mỗi phần lớn, theo từng thành viên | Cao | S |
| 5 | Đăng nhập Google trên UI | C11, C34 | Nút Google Identity Services → lấy `credential` → gọi `loginWithGoogle()`; ẩn nút demo khi `DEMO_LOGIN_ENABLED=false` | Cao | M |
| 6 | LLM gọi tool thật | C16, C14 | Khai báo 4 tool dạng function declaration; LLM chọn tool và tham số; tool thay đổi dữ liệu vẫn qua `pending_action`; regex chỉ dùng khi AI ngừng; log `tools_called` từ LLM | Cao | M |
| 7 | Prompt còn hard-code | C21 | Chuyển `SYSTEM_INSTRUCTION` và câu từ chối quyền vào `prompts.json` | Trung bình | S |
| 8 | Chi phí trung bình mỗi request | C24 | Thêm `avg_cost_usd` vào response `/agent/ai-usage` và một thẻ trong TelemetryPanel | Trung bình | S |
| 9 | Rủi ro secret trong lịch sử | C10, C56 | Xác minh chuỗi `AIzaSy…` trong test `cb404fe` là giả; ghi trong REPORT rằng JWT mặc định chỉ là placeholder đã thay ở `c221813` | Trung bình | S |
| 10 | Số commit trong báo cáo lệch | C33 | Cập nhật số liệu theo `master`; nêu cụ thể phần việc của Dev A và Dev C | Trung bình | S |
| 11 | Streaming giả lập | C06, C12, C37 | Dùng API stream của Gemini/Ollama trong `answer_query_stream`, phát token khi nhận được | Trung bình | M |
| 12 | Trace multi-agent dựng sẵn | C19 | Lưu trace vào DB; bỏ trace cố định trong `get_agent_trace` | Trung bình | M |
| 13 | Diễn tập bảo vệ | C51–C54 | Mỗi người tập 2 lần live change trên module của mình và truy vết 1 user story | Trung bình | S |
| 14 | UI/từ ngữ | UI/UX 5% | Sửa theo mục 5 và 6 (ưu tiên các mục Nghiêm trọng) | Trung bình | M |
| 15 | Kiểm tra responsive thật | C40 | Chụp màn hình 375px và 1440px cho 4 tab, đưa vào REPORT | Thấp | S |
| 16 | Bằng chứng milestone | C45 | Đính kèm minh chứng nộp M1/M2 nếu môn yêu cầu | Thấp | S |
| 17 | Multimodal (tùy chọn) | C18 | Không cần nếu đã hoàn thiện mục 6 | Thấp | L |

✅ C — Danh sách còn thiếu — 17 mục

---

## 5. Đánh giá UI (D)

> Chưa kiểm tra trên giao diện chạy thật. Toàn bộ phân tích dựa trên mã nguồn `frontend/src`.

**Tổng quan:** có 4 tab (Chat AI, Gửi ticket, Bảng điều khiển agent cho admin, Quản lý tri thức cho admin), nút chính dùng thống nhất `indigo-600`, input có `focus:ring`, có trạng thái loading/empty/error cho danh sách ticket, có badge nguồn và badge tool trong chat, có breakpoint `sm/md/lg`. Các vấn đề:

| # | Màn hình + vị trí | Hiện tại | Vấn đề | Đề xuất | Mức độ |
|---|---|---|---|---|---|
| U1 | Mọi màn hình: [Header.tsx](frontend/src/components/Header.tsx#L238-L318); [TicketList.tsx](frontend/src/features/agent/TicketList.tsx#L23-L89) | Thanh "Mô phỏng Trạng thái Hệ thống (System States)" với 4 nút Success/Loading/Empty/Error | Hiện với mọi người dùng. Loading/Empty/Error của danh sách ticket **chỉ đổi khi bấm tay**, không gắn với kết quả gọi API; lỗi thật chỉ hiện toast ([AgentDashboardView.tsx](frontend/src/components/AgentDashboardView.tsx#L150-L151)) | Lấy trạng thái từ `isLoading`/`error` thật; chỉ hiện thanh mô phỏng khi `import.meta.env.DEV` | Nghiêm trọng |
| U2 | Agent, chi tiết ticket: [TicketDetail.tsx](frontend/src/features/agent/TicketDetail.tsx#L138) | `Confidence Score: 98.4%` | Con số AI **cố định**, giống nhau với mọi ticket; dễ bị coi là số liệu giả | Lấy từ dữ liệu ticket, ví dụ "Độ tin cậy AI: {x}% (tham khảo)", hoặc bỏ | Nghiêm trọng |
| U3 | Đăng nhập: [LoginSwitcher.tsx](frontend/src/features/auth/LoginSwitcher.tsx#L115-L123) | Chỉ có nút Demo Admin / Demo User | Không có luồng OAuth2 trên UI | Thêm nút "Đăng nhập bằng Google" | Nghiêm trọng |
| U4 | Chat, ô nhập: [ChatView.tsx](frontend/src/components/ChatView.tsx#L653-L660) | `<input id="chat-query-input" … placeholder=…>` | Không có `<label>` hay `aria-label`; trình đọc màn hình không biết đây là ô gì | Thêm `aria-label="Nhập câu hỏi cho trợ lý AI"` | Trung bình |
| U5 | Header, nút trạng thái: [Header.tsx](frontend/src/components/Header.tsx#L293), [L309](frontend/src/components/Header.tsx#L309); mức ưu tiên: [TicketFormView.tsx](frontend/src/components/TicketFormView.tsx#L604), [TicketDetail.tsx](frontend/src/features/agent/TicketDetail.tsx#L63) | `bg-blue-600`, `bg-red-600`, `bg-orange-50/100` | Lệch token DESIGN.md (indigo/amber/rose); màu ưu tiên "High" khác nhau giữa form và trang chi tiết | Empty → `bg-indigo-600`; Error → `bg-rose-600`; High → `bg-amber-50 text-amber-700` thống nhất | Trung bình |
| U6 | Header mobile: [Header.tsx](frontend/src/components/Header.tsx#L172) | `aria-label="Toggle Menu"` | Nhãn trợ năng bằng tiếng Anh | `aria-label="Mở/đóng menu"` | Nhẹ |
| U7 | Footer: [Footer.tsx](frontend/src/components/Footer.tsx#L8) | `© 2025 • Enterprise Edition` | Năm không khớp năm học 2026–2027; "Enterprise Edition" không có ý nghĩa với đồ án | `© 2026 SmartDesk AI` | Nhẹ |

---

## 6. Đánh giá cách dùng từ (D)

| # | Màn hình + vị trí | Nguyên văn hiện tại | Vấn đề | Đề xuất (viết sẵn) | Mức độ |
|---|---|---|---|---|---|
| W1 | Thanh tab: [Header.tsx](frontend/src/components/Header.tsx#L82), [L95](frontend/src/components/Header.tsx#L95), [L110](frontend/src/components/Header.tsx#L110), [L205](frontend/src/components/Header.tsx#L205) | "1. Customer AI Chatbot" · "2. Submit Ticket (Form)" · "3. Agent Triage Dashboard" · "2. Submit Ticket (Form kiểm tra RFC)" | Điều hướng chính bằng tiếng Anh, lẫn thuật ngữ nội bộ ("RFC") | "Hỏi trợ lý AI" · "Gửi yêu cầu hỗ trợ" · "Điều phối yêu cầu" | Nghiêm trọng |
| W2 | Agent, lỗi tải: [TicketList.tsx](frontend/src/features/agent/TicketList.tsx#L74-L84) | "(Simulated Network Error 503) – Đường truyền gateway gặp gián đoạn tạm thời." · "Thử lại (Retry Connection)" | Lộ chữ "Simulated" và mã kỹ thuật; không nói người dùng nên làm gì | "Không kết nối được máy chủ. Kiểm tra mạng rồi bấm **Thử lại**. Nếu vẫn lỗi, hãy báo quản trị viên." · Nút: "Thử lại" | Nghiêm trọng |
| W3 | Quản lý tri thức, sát hạch: [VerificationTrace.tsx](frontend/src/features/knowledge/VerificationTrace.tsx#L35) | "100% các câu khẳng định khớp với dữ liệu gốc, không phát hiện hallucination." | Hứa quá mức ("100%", "không phát hiện"), dùng từ tiếng Anh | "Tất cả câu trả lời thử nghiệm trong lần sát hạch này đều khớp với tài liệu gốc. Kết quả chỉ áp dụng cho bộ câu hỏi đã kiểm tra." | Nghiêm trọng |
| W4 | Chat, persona phòng khám: [data.ts](frontend/src/data.ts#L184) | "Bác sĩ SmileCare Bot xin chào quý khách!" | Bot tự xưng "Bác sĩ", ngụ ý có thẩm quyền y khoa | "Trợ lý ảo SmileCare xin chào quý khách! Thông tin chỉ mang tính tham khảo, không thay thế tư vấn của bác sĩ." | Nghiêm trọng |
| W5 | Chat, toàn màn hình (không có chuỗi nào chứa "có thể sai") | – | Không có dòng nào nêu giới hạn của AI | Dưới ô nhập: "Trợ lý AI trả lời dựa trên tài liệu của doanh nghiệp và có thể sai. Hãy kiểm tra nguồn trích dẫn hoặc gửi yêu cầu hỗ trợ khi cần." | Trung bình |
| W6 | Chat, nhãn fallback: [ChatView.tsx](frontend/src/components/ChatView.tsx#L434) | "Chế độ Dự phòng (Deterministic Fallback Active)" | Thuật ngữ kỹ thuật, không nêu nguyên nhân và bước tiếp theo | "AI đang tạm gián đoạn. Câu trả lời lấy từ bộ câu hỏi thường gặp nên có thể chưa sát ý bạn. Bấm **Gửi yêu cầu hỗ trợ** để gặp nhân viên." | Trung bình |
| W7 | Chat, phản hồi: [ChatView.tsx](frontend/src/components/ChatView.tsx#L563) | "Was this helpful?" | Tiếng Anh giữa giao diện tiếng Việt | "Câu trả lời này có hữu ích không?" | Trung bình |
| W8 | Agent, chi tiết: [TicketDetail.tsx](frontend/src/features/agent/TicketDetail.tsx#L153) | "AI Suggested Draft Reply" | Tiếng Anh; không nhắc nhân viên kiểm tra lại | "Bản nháp phản hồi do AI gợi ý, hãy đọc lại trước khi gửi" | Trung bình |
| W9 | Agent, nút gửi: [TicketDetail.tsx](frontend/src/features/agent/TicketDetail.tsx#L241) | "Send Response & Mark Resolved" | Nút chính bằng tiếng Anh | "Gửi phản hồi và đóng yêu cầu" | Trung bình |
| W10 | Agent, nhãn khách: [TicketDetail.tsx](frontend/src/features/agent/TicketDetail.tsx#L113) | "Verified User" | Tiếng Anh | "Đã xác minh" | Nhẹ |
| W11 | Thuật ngữ "ticket": [TicketToolbar.tsx](frontend/src/features/agent/TicketToolbar.tsx#L41), [TicketFormView.tsx](frontend/src/components/TicketFormView.tsx#L267), [ChatView.tsx](frontend/src/components/ChatView.tsx#L555), [AgentDashboardView.tsx](frontend/src/components/AgentDashboardView.tsx#L163-L169) | "Hàng đợi Ticket (Triage Queue)" · "Gửi Phiếu Hỗ Trợ Kỹ Thuật (Escalate Ticket)" · "Leo thang sự cố (Gửi Ticket ưu tiên)" · "Đã xóa phiếu hỗ trợ…" / "Không thể xóa ticket…" | Một khái niệm có 3–4 tên gọi: ticket / phiếu hỗ trợ / sự cố / yêu cầu | Chọn một từ là **"yêu cầu hỗ trợ"**: "Hàng đợi yêu cầu" · "Gửi yêu cầu hỗ trợ" · "Chuyển cho nhân viên" · "Đã xóa yêu cầu…" / "Không xóa được yêu cầu…" | Trung bình |
| W12 | Form, chưa đăng nhập: [TicketFormView.tsx](frontend/src/components/TicketFormView.tsx#L291) | "Yêu cầu xác thực tài khoản (REQ-SEC-03): " | Lộ mã yêu cầu nội bộ | "Bạn cần đăng nhập để gửi yêu cầu hỗ trợ." | Trung bình |
| W13 | Form, lỗi gửi: [TicketFormView.tsx](frontend/src/components/TicketFormView.tsx#L250) | "Không thể tạo ticket. Vui lòng kiểm tra kết nối!" | Chưa rõ kết nối nào; không cho biết nội dung đã nhập có bị mất không | "Chưa gửi được yêu cầu vì không kết nối được máy chủ. Nội dung bạn nhập vẫn được giữ, hãy kiểm tra mạng rồi bấm **Gửi** lại." | Trung bình |
| W14 | Tri thức, upload: [KnowledgeManagerView.tsx](frontend/src/components/KnowledgeManagerView.tsx#L433) | "Đang bóc tách văn bản, chia đoạn và tính vector embedding (Throttled Free-Tier Guard)..." | Thuật ngữ kỹ thuật, không cho biết phải chờ bao lâu | "Đang xử lý tài liệu (trích nội dung, chia đoạn, tạo chỉ mục tìm kiếm). Việc này có thể mất vài phút…" | Trung bình |
| W15 | Tri thức, tiêu đề: [KnowledgeManagerView.tsx](frontend/src/components/KnowledgeManagerView.tsx#L300); [VerificationTrace.tsx](frontend/src/features/knowledge/VerificationTrace.tsx#L81) | "…& Sát Hạch AI (Active Verification Studio)" · "Quy Trình Sát Hạch Đa Tác Tử (3-Agent Multi-Verification Trace)" | Lặp nghĩa Anh–Việt trong ngoặc; viết hoa mọi chữ | "Quản lý tri thức và sát hạch AI" · "Nhật ký sát hạch của 3 tác tử AI" | Nhẹ |
| W16 | Chat, mở nguồn: [ChatView.tsx](frontend/src/components/ChatView.tsx#L147) | "Không thể tải bài viết tri thức." | Không nói bước tiếp theo | "Không mở được tài liệu nguồn. Vui lòng thử lại sau ít phút." | Nhẹ |
| W17 | Giọng điệu: [data.ts](frontend/src/data.ts#L184-L188) và [chatMocks.ts](frontend/src/services/mocks/chatMocks.ts#L5) | "quý khách" và "bạn" | Cách xưng hô thay đổi giữa các persona và câu mặc định | Quy ước: persona dịch vụ (phòng khám, cửa hàng) dùng "quý khách"; giao diện hệ thống dùng "bạn"; ghi quy ước vào DESIGN.md | Nhẹ |

✅ D — UI và cách dùng từ — 24 phát hiện (7 UI + 17 từ ngữ)

---

## 7. Giới hạn của đánh giá

- **Không chạy web, backend, pytest hay `run_eval.py`.** Dịch vụ không chạy sẵn; khởi động cần `.env`/DB, và pytest/eval sẽ ghi file SQLite, nằm ngoài phạm vi chỉ đọc. Vì vậy C02, C22 (phần demo), C23 (pass rate), C40, C44 (kết quả test) chỉ được xác nhận qua mã và tài liệu.
- **UI chưa kiểm tra trên giao diện chạy thật.** Chưa đo tương phản, chưa thử 375px/1440px, chưa kiểm tra focus bằng bàn phím.
- **Không đọc nội dung `.env`.** Tôi chỉ ghi nhận có `backend/.env.example` (liệt kê tên biến) và `.env` nằm trong `.gitignore`.
- **Quét secret trong lịch sử Git dùng regex** (`AIzaSy…`, `JWT_SECRET_KEY = "…"`) và che giá trị khi in. Chưa quét toàn diện (gitleaks/trufflehog), chưa xác minh chuỗi trong `cb404fe` là thật hay giả.
- **REPORT.pdf và SLIDES.pdf chỉ được đếm số trang**, không đọc nội dung PDF. Nội dung được đối chiếu qua `docs/REPORT.md` và `docs/PRESENTATION_AND_DEMO.md`.
- Các mục liên quan buổi bảo vệ và milestone (C45, C51–C54) không thể đánh giá từ repo.
- `master` được cập nhật lên `4f03542` trong lúc đánh giá; mọi số dòng tham chiếu theo commit này.

### Ngoài tiêu chí (bảo mật / hiệu năng)
- Mật khẩu tài khoản demo được ghi công khai trong [backend/README.md](backend/README.md#L137-L144); cần đổi khi triển khai thật.
- `GET /knowledge/*` và `GET /workspaces` không cần đăng nhập. Chấp nhận được nếu tri thức là công khai, nhưng nên ghi rõ trong ADR.
- Cache trace sát hạch nằm trong RAM ([verification_service.py](backend/app/services/verification_service.py#L33)), sẽ mất khi restart và không dùng được khi chạy nhiều worker.
