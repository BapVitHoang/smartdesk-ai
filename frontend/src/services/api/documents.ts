/**
 * Document Knowledge Base & Active Verification API Service
 */

import {
  KnowledgeArticle,
  DocumentItem,
  DocumentChunk,
  VerificationReport,
  VerificationItem,
  AgentTraceStep,
} from '../../types';
import {
  INITIAL_FAQ_ARTICLES,
  INITIAL_DOCUMENTS,
  INITIAL_DOCUMENT_CHUNKS,
  INITIAL_VERIFICATION_REPORTS,
} from '../../data';
import {
  API_BASE_URL,
  ApiError,
  ToastNotifier,
  notifyFallback,
  fetchWithTimeout,
  getAuthHeaders,
  isMockEnabled,
  isNetworkError,
} from './client';

const DOCS_STORAGE_KEY = 'smartdesk_fallback_documents_v1';
const CHUNKS_STORAGE_KEY = 'smartdesk_fallback_chunks_v1';
const REPORTS_STORAGE_KEY = 'smartdesk_fallback_reports_v1';

const REQUEST_TIMEOUT_MS = 20000;
const UPLOAD_TIMEOUT_MS = 45000;
const RECONCILE_TIMEOUT_MS = 12000;
const VERIFY_TIMEOUT_MS = 60000;

const ALLOWED_EXTENSIONS = ['.pdf', '.txt', '.md'];
const MAX_FILE_SIZE = 10 * 1024 * 1024; // 10MB
const DIRECT_UPLOAD_LIMIT = 3.5 * 1024 * 1024; // Stay safely under Vercel's 4.5MB serverless request body limit
const TEXT_PREFIX_CHAR_LIMIT = 200_000;
const MAX_PDF_PAGES = 15;
const CHUNK_SIZE = 700;
const CHUNK_OVERLAP = 100;
const MAX_CHUNKS = 40;

function generateLocalId(): number {
  return Math.floor(100000 + Math.random() * 899999);
}

function parseErrorDetail(err: any, status: number): string {
  if (typeof err?.detail === 'string') return err.detail;
  if (Array.isArray(err?.detail)) {
    return err.detail.map((d: any) => d?.msg || String(d)).join('; ');
  }
  return `HTTP ${status}`;
}

function cloneInitialChunks(): Record<number, DocumentChunk[]> {
  const copy: Record<number, DocumentChunk[]> = {};
  for (const [key, list] of Object.entries(INITIAL_DOCUMENT_CHUNKS)) {
    copy[Number(key)] = list.map((chunk) => ({ ...chunk }));
  }
  return copy;
}

function cloneInitialReports(): Record<number, VerificationReport> {
  const copy: Record<number, VerificationReport> = {};
  for (const [key, report] of Object.entries(INITIAL_VERIFICATION_REPORTS)) {
    copy[Number(key)] = {
      ...report,
      items: report.items.map((item) => ({ ...item })),
      agent_trace: report.agent_trace ? report.agent_trace.map((step) => ({ ...step })) : undefined,
    };
  }
  return copy;
}

function loadFallbackDocuments(): DocumentItem[] {
  try {
    const raw = localStorage.getItem(DOCS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed;
      }
    }
  } catch {
    // Ignore localStorage access or parse errors
  }
  return INITIAL_DOCUMENTS.map((doc) => ({ ...doc }));
}

function saveFallbackDocuments(list: DocumentItem[]): void {
  try {
    localStorage.setItem(DOCS_STORAGE_KEY, JSON.stringify(list));
  } catch {
    // Ignore localStorage quota or private-mode errors
  }
}

function loadFallbackChunks(): Record<number, DocumentChunk[]> {
  try {
    const raw = localStorage.getItem(CHUNKS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed;
      }
    }
  } catch {
    // Ignore localStorage access or parse errors
  }
  return cloneInitialChunks();
}

function saveFallbackChunks(map: Record<number, DocumentChunk[]>): void {
  try {
    localStorage.setItem(CHUNKS_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore localStorage quota or private-mode errors
  }
}

function loadFallbackReports(): Record<number, VerificationReport> {
  try {
    const raw = localStorage.getItem(REPORTS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed;
      }
    }
  } catch {
    // Ignore localStorage access or parse errors
  }
  return cloneInitialReports();
}

function saveFallbackReports(map: Record<number, VerificationReport>): void {
  try {
    localStorage.setItem(REPORTS_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore localStorage quota or private-mode errors
  }
}

let localFallbackDocuments: DocumentItem[] = loadFallbackDocuments();
let localFallbackChunks: Record<number, DocumentChunk[]> = loadFallbackChunks();
let localFallbackReports: Record<number, VerificationReport> = loadFallbackReports();

function getFileExtension(filename: string): string {
  const idx = filename.lastIndexOf('.');
  return idx >= 0 ? filename.slice(idx).toLowerCase() : '';
}

function countPdfPages(latin1Text: string): number {
  const pageMatches = latin1Text.match(/\/Type\s*\/Page\b(?!s)/g);
  const pageObjCount = pageMatches ? pageMatches.length : 0;

  let maxPagesCount = 0;
  const pagesPatternA = /\/Type\s*\/Pages\b[\s\S]{0,400}?\/Count\s+(\d+)/g;
  let match: RegExpExecArray | null;
  while ((match = pagesPatternA.exec(latin1Text)) !== null) {
    const count = parseInt(match[1], 10);
    if (!Number.isNaN(count) && count > maxPagesCount) {
      maxPagesCount = count;
    }
  }

  const pagesPatternB = /\/Count\s+(\d+)[\s\S]{0,400}?\/Type\s*\/Pages\b/g;
  while ((match = pagesPatternB.exec(latin1Text)) !== null) {
    const count = parseInt(match[1], 10);
    if (!Number.isNaN(count) && count > maxPagesCount) {
      maxPagesCount = count;
    }
  }

  return Math.max(pageObjCount, maxPagesCount);
}

/**
 * Client-side upload validation matching backend DocumentService limits
 */
async function validateUploadFile(file: File): Promise<void> {
  const ext = getFileExtension(file.name);
  if (!ALLOWED_EXTENSIONS.includes(ext)) {
    throw new ApiError(
      400,
      'Định dạng tệp không được hỗ trợ. Vui lòng tải lên tệp .pdf, .txt hoặc .md.'
    );
  }

  if (file.size === 0) {
    throw new ApiError(400, 'Nội dung tệp trống.');
  }

  if (file.size > MAX_FILE_SIZE) {
    throw new ApiError(
      400,
      'Dung lượng tệp vượt quá giới hạn cho phép (Tối đa 10MB).'
    );
  }

  if (ext === '.pdf') {
    const buf = await file.arrayBuffer();
    const raw = new TextDecoder('latin1').decode(buf);
    const pageCount = countPdfPages(raw);
    if (pageCount > MAX_PDF_PAGES) {
      throw new ApiError(
        400,
        `Tệp PDF vượt quá giới hạn số trang cho phép (Tối đa ${MAX_PDF_PAGES} trang, tệp có ${pageCount} trang).`
      );
    }
  }
}

/**
 * Stack-safe iterative recursive character splitter matching backend DocumentService limits
 */
function splitTextIntoChunks(
  text: string,
  filename: string,
  docId: number,
  pageNumber: number = 1
): DocumentChunk[] {
  const trimmedFull = text.trim();
  if (!trimmedFull) return [];

  // Limit scanned prefix to what is more than sufficient for MAX_CHUNKS (avoids multi-MB scans)
  const scanLimit = MAX_CHUNKS * CHUNK_SIZE * 6;
  const cleanText = trimmedFull.length > scanLimit ? trimmedFull.slice(0, scanLimit) : trimmedFull;

  const separators = ['\n\n', '\n', '. ', ', ', ' '];
  const rawPieces: string[] = [];
  const pieceLimit = MAX_CHUNKS * 40;
  const stack: Array<{ content: string; sepIdx: number }> = [{ content: cleanText, sepIdx: 0 }];

  while (stack.length > 0 && rawPieces.length < pieceLimit) {
    const frame = stack.pop()!;
    const content = frame.content;
    const sepIdx = frame.sepIdx;

    if (content.length <= CHUNK_SIZE) {
      const trimmed = content.trim();
      if (trimmed) rawPieces.push(trimmed);
      continue;
    }

    if (sepIdx >= separators.length) {
      for (let start = 0; start < content.length && rawPieces.length < pieceLimit; start += CHUNK_SIZE) {
        const sliceStr = content.slice(start, start + CHUNK_SIZE).trim();
        if (sliceStr) rawPieces.push(sliceStr);
      }
      continue;
    }

    const sep = separators[sepIdx];
    const splits = content.split(sep);
    if (splits.length === 1) {
      stack.push({ content, sepIdx: sepIdx + 1 });
      continue;
    }

    // Push in reverse order so popping preserves original document order
    for (let i = splits.length - 1; i >= 0; i--) {
      const part = splits[i].trim();
      if (!part) continue;
      if (part.length > CHUNK_SIZE) {
        stack.push({ content: part, sepIdx: sepIdx + 1 });
      } else {
        stack.push({ content: part, sepIdx: separators.length });
      }
    }
  }

  if (rawPieces.length === 0) return [];

  const chunkStrings: string[] = [];
  let currentChunk = '';

  for (let i = 0; i < rawPieces.length; i++) {
    const piece = rawPieces[i];
    if (!currentChunk) {
      currentChunk = piece;
    } else if (currentChunk.length + piece.length + 1 <= CHUNK_SIZE) {
      currentChunk += ' ' + piece;
    } else {
      chunkStrings.push(currentChunk);
      if (chunkStrings.length >= MAX_CHUNKS) {
        currentChunk = '';
        break;
      }
      const overlapLen = Math.min(currentChunk.length, CHUNK_OVERLAP);
      const overlapText = currentChunk.slice(-overlapLen).trim();
      currentChunk = `${overlapText} ${piece}`.trim();
    }
  }

  if (currentChunk && chunkStrings.length < MAX_CHUNKS && !chunkStrings.includes(currentChunk)) {
    chunkStrings.push(currentChunk);
  }

  return chunkStrings.slice(0, MAX_CHUNKS).map((content, idx) => ({
    id: docId * 100 + idx + 1,
    chunk_id: `doc-${docId}-chk-${idx + 1}`,
    chunk_index: idx,
    page_number: pageNumber,
    title: `${filename} - Trang ${pageNumber} (Mục ${idx + 1})`,
    content,
  }));
}

async function gzipBytes(blob: Blob): Promise<Blob | null> {
  try {
    const CompressionStreamCtor = (globalThis as any).CompressionStream;
    if (typeof CompressionStreamCtor !== 'function') return null;
    const stream = blob.stream().pipeThrough(new CompressionStreamCtor('gzip'));
    const compressedBlob = await new Response(stream).blob();
    return compressedBlob.size > 0 ? compressedBlob : null;
  } catch {
    return null;
  }
}

function unescapePdfString(raw: string): string {
  return raw
    .replace(/\\n/g, '\n')
    .replace(/\\r/g, '\r')
    .replace(/\\t/g, '\t')
    .replace(/\\\(/g, '(')
    .replace(/\\\)/g, ')')
    .replace(/\\\\/g, '\\');
}

function extractPdfPagesLocally(
  buf: ArrayBuffer,
  filename: string
): Array<{ text: string; pageNumber: number }> {
  const raw = new TextDecoder('latin1').decode(buf);
  const pageCount = countPdfPages(raw);

  // Extract readable text strings from uncompressed PDF text operators (Tj / TJ)
  const extractedParts: string[] = [];
  const streamRegex = /stream\r?\n([\s\S]*?)\r?\nendstream/g;
  let streamMatch: RegExpExecArray | null;

  while ((streamMatch = streamRegex.exec(raw)) !== null) {
    const headerStart = Math.max(0, streamMatch.index - 250);
    const header = raw.slice(headerStart, streamMatch.index);
    if (/\/FlateDecode\b/.test(header)) {
      continue;
    }
    const body = streamMatch[1];

    const tjRegex = /\(([^()\\]*(?:\\.[^()\\]*)*)\)\s*Tj/g;
    let tjMatch: RegExpExecArray | null;
    while ((tjMatch = tjRegex.exec(body)) !== null) {
      const text = unescapePdfString(tjMatch[1]).trim();
      if (text) extractedParts.push(text);
    }

    const tjArrRegex = /\[([\s\S]*?)\]\s*TJ/g;
    let arrMatch: RegExpExecArray | null;
    while ((arrMatch = tjArrRegex.exec(body)) !== null) {
      const innerStrRegex = /\(([^()\\]*(?:\\.[^()\\]*)*)\)/g;
      let innerMatch: RegExpExecArray | null;
      const lineParts: string[] = [];
      while ((innerMatch = innerStrRegex.exec(arrMatch[1])) !== null) {
        const text = unescapePdfString(innerMatch[1]);
        if (text) lineParts.push(text);
      }
      const joined = lineParts.join('').trim();
      if (joined) extractedParts.push(joined);
    }
  }

  const combined = extractedParts.join(' ').replace(/\s+/g, ' ').trim();
  if (combined.length >= 20) {
    return [{ text: combined, pageNumber: 1 }];
  }

  // Fallback for FlateDecode-compressed or image-based PDFs when offline without pdf.js
  const pageLabel = pageCount > 0 ? `${pageCount} trang` : 'chưa rõ số trang';
  return [
    {
      text: `Tài liệu PDF "${filename}" (${pageLabel}) đã được lưu tạm ở chế độ ngoại tuyến. Nội dung PDF nén (FlateDecode) không thể giải mã trực tiếp trên trình duyệt khi thiếu bộ phân tích PDF; vui lòng kết nối máy chủ để bóc tách văn bản đầy đủ.`,
      pageNumber: 1,
    },
  ];
}

async function storeLocalFallbackDocument(
  workspaceId: number,
  file: File
): Promise<DocumentItem> {
  const ext = getFileExtension(file.name);
  const docId = generateLocalId();
  let pages: Array<{ text: string; pageNumber: number }>;

  if (ext === '.pdf') {
    const buf = await file.arrayBuffer();
    pages = extractPdfPagesLocally(buf, file.name);
  } else {
    const text = (await file.text()).trim();
    if (!text) {
      throw new ApiError(400, 'Nội dung tệp trống.');
    }
    pages = [{ text, pageNumber: 1 }];
  }

  const chunks: DocumentChunk[] = [];
  for (const page of pages) {
    if (chunks.length >= MAX_CHUNKS) break;
    const pageChunks = splitTextIntoChunks(page.text, file.name, docId, page.pageNumber);
    for (const chunk of pageChunks) {
      if (chunks.length >= MAX_CHUNKS) break;
      const idx = chunks.length;
      chunks.push({
        ...chunk,
        id: docId * 100 + idx + 1,
        chunk_id: `doc-${docId}-chk-${idx + 1}`,
        chunk_index: idx,
        title: `${file.name} - Trang ${page.pageNumber} (Mục ${idx + 1})`,
      });
    }
  }

  const doc: DocumentItem = {
    id: docId,
    workspace_id: workspaceId,
    filename: file.name,
    file_type: ext.replace('.', '') || 'txt',
    file_size: file.size,
    status: 'pending',
    chunk_count: chunks.length,
    created_at: new Date().toISOString(),
  };

  localFallbackDocuments = [doc, ...localFallbackDocuments];
  localFallbackChunks = { ...localFallbackChunks, [docId]: chunks };
  saveFallbackDocuments(localFallbackDocuments);
  saveFallbackChunks(localFallbackChunks);
  return doc;
}

function tokenizeVietnamese(text: string): Set<string> {
  const matches = text.toLowerCase().match(/[\p{L}\p{N}_]+/gu);
  return new Set(matches || []);
}

/**
 * Deterministic local 3-agent verification matching backend VerificationService._deterministic_judge
 */
function runLocalVerification(documentId: number): VerificationReport {
  const chunks = localFallbackChunks[documentId] || [];
  if (chunks.length === 0) {
    throw new ApiError(400, 'Tài liệu chưa có đoạn dữ liệu (chunks) để sát hạch.');
  }

  const doc = localFallbackDocuments.find((d) => d.id === documentId);
  const t1Start = performance.now();

  // Step 1: SyntheticQAExamAgent (rule-based extraction from actual chunk sentences)
  const qaPairs = chunks.slice(0, 3).map((chunk) => {
    const sentences = chunk.content
      .split(/[.!?\n]+/)
      .map((s) => s.trim())
      .filter((s) => s.length > 15);
    const firstSentence = sentences[0] || chunk.content.slice(0, 100);
    const secondSentence = sentences[1] || firstSentence;
    const groundTruth =
      firstSentence === secondSentence ? firstSentence : `${firstSentence}. ${secondSentence}`;
    return {
      question: `Thông tin chính được nêu trong ${chunk.title} là gì?`,
      ground_truth: groundTruth,
      targetChunk: chunk,
    };
  });
  const t1Ms = Number((performance.now() - t1Start).toFixed(2));

  // Step 2: SandboxRAGAgent (token-overlap retrieval over document chunks)
  const t2Start = performance.now();
  const ragAnswers = qaPairs.map((qa) => {
    const qTokens = tokenizeVietnamese(qa.question);
    let bestChunk = chunks[0];
    let bestOverlap = -1;
    for (const chunk of chunks) {
      const cTokens = tokenizeVietnamese(`${chunk.title} ${chunk.content}`);
      let overlap = 0;
      qTokens.forEach((tok) => {
        if (cTokens.has(tok)) overlap += 1;
      });
      if (overlap > bestOverlap) {
        bestOverlap = overlap;
        bestChunk = chunk;
      }
    }
    return bestChunk.content;
  });
  const t2Ms = Number((performance.now() - t2Start).toFixed(2));

  // Step 3: FaithfulnessJudgeAgent (deterministic token-overlap scoring)
  const t3Start = performance.now();
  let totalScore = 0;
  let hasFailed = false;
  let hasWarning = false;

  const items: VerificationItem[] = qaPairs.map((qa, idx) => {
    const ragAnswer = ragAnswers[idx];
    const gtTokens = tokenizeVietnamese(qa.ground_truth);
    const ragTokens = tokenizeVietnamese(ragAnswer);

    let score = 0.3;
    let status: 'passed' | 'warning' | 'failed' = 'failed';
    let reason = 'Dữ liệu đối soát không đủ token để thẩm định.';

    if (gtTokens.size > 0 && ragTokens.size > 0) {
      let overlap = 0;
      gtTokens.forEach((tok) => {
        if (ragTokens.has(tok)) overlap += 1;
      });
      const ratio = overlap / gtTokens.size;
      score = Number(Math.min(0.95, ratio).toFixed(2));
      if (score >= 0.7) {
        status = 'passed';
      } else if (score >= 0.4) {
        status = 'warning';
      } else {
        status = 'failed';
      }
      reason = `Đối soát tự động nội bộ: Độ khớp từ vựng đạt ${Math.round(ratio * 100)}%.`;
    }

    totalScore += score;
    if (status === 'failed') hasFailed = true;
    else if (status === 'warning') hasWarning = true;

    return {
      id: generateLocalId() + idx,
      question: qa.question,
      ground_truth: qa.ground_truth,
      rag_answer: ragAnswer,
      score,
      status,
      reason,
    };
  });
  const t3Ms = Number((performance.now() - t3Start).toFixed(2));

  const avgScore = Number((totalScore / Math.max(1, items.length)).toFixed(2));
  const reportStatus: 'passed' | 'warning' | 'failed' =
    hasFailed || avgScore < 0.6
      ? 'failed'
      : hasWarning || avgScore < 0.85
      ? 'warning'
      : 'passed';

  const nowIso = new Date().toISOString();
  const agentTrace: AgentTraceStep[] = [
    {
      agent: 'SyntheticQAExamAgent',
      action: 'generate_evaluation_questions',
      input_summary: `${chunks.length} document chunks (${doc?.filename || `#${documentId}`})`,
      output_summary: `${items.length} rule-based synthetic QA pairs generated locally`,
      latency_ms: t1Ms,
      status: 'success',
      timestamp: nowIso,
    },
    {
      agent: 'SandboxRAGAgent',
      action: 'answer_synthetic_questions',
      input_summary: `${items.length} synthetic questions`,
      output_summary: `${ragAnswers.length} answers retrieved from local document chunks`,
      latency_ms: t2Ms,
      status: 'success',
      timestamp: nowIso,
    },
    {
      agent: 'FaithfulnessJudgeAgent',
      action: 'evaluate_faithfulness',
      input_summary: `${items.length} RAG answers vs ground truth`,
      output_summary: `Faithfulness score: ${avgScore} (${reportStatus})`,
      latency_ms: t3Ms,
      status: reportStatus === 'failed' ? 'failed' : 'success',
      timestamp: nowIso,
    },
  ];

  const report: VerificationReport = {
    id: generateLocalId(),
    document_id: documentId,
    workspace_id: doc?.workspace_id || 1,
    faithfulness_score: avgScore,
    status: reportStatus,
    created_at: nowIso,
    items,
    agent_trace: agentTrace,
  };

  localFallbackReports = { ...localFallbackReports, [documentId]: report };
  saveFallbackReports(localFallbackReports);

  localFallbackDocuments = localFallbackDocuments.map((d) =>
    d.id === documentId
      ? { ...d, status: reportStatus === 'failed' ? 'failed' : 'verified' }
      : d
  );
  saveFallbackDocuments(localFallbackDocuments);

  return report;
}

/**
 * Get Knowledge Base Article by ID
 * Endpoint: GET /api/v1/knowledge/{doc_id}
 */
export async function getKnowledgeArticle(
  docId: string,
  onToast?: ToastNotifier
): Promise<KnowledgeArticle> {
  const toastFn = onToast || notifyFallback;

  // Normalize candidate doc_ids without turning workspace chunk/page numbers into faq-01
  const cleanDocId = (docId || '').split(':')[0].trim().toLowerCase().replace(/^#/, '');
  const candidates: string[] = cleanDocId ? [cleanDocId] : [];
  const exactFaqOrDocMatch = cleanDocId.match(/^(faq|doc)-?(\d{1,3})$/);
  if (exactFaqOrDocMatch) {
    const num = parseInt(exactFaqOrDocMatch[2], 10);
    const paddedFaq = num < 10 ? `faq-0${num}` : `faq-${num}`;
    const paddedDoc = num < 10 ? `doc-0${num}` : `doc-${num}`;
    if (!candidates.includes(paddedFaq)) candidates.push(paddedFaq);
    if (!candidates.includes(paddedDoc)) candidates.push(paddedDoc);
  }

  // Attempt backend API call with candidate doc_ids
  if (!isMockEnabled()) {
    for (const candidate of candidates) {
      try {
        const res = await fetchWithTimeout(
          `${API_BASE_URL}/knowledge/${encodeURIComponent(candidate)}`,
          { method: 'GET' },
          3000
        );
        if (res.ok) {
          const article: KnowledgeArticle = await res.json();
          return article;
        }
      } catch {
        // Continue to next candidate or fallback
      }
    }
    toastFn('Đang xem bài viết từ kho tri thức nội bộ SmartDesk (Chế độ Ngoại tuyến).', 'info');
  }

  // Fallback to local INITIAL_FAQ_ARTICLES only when strictly matching the requested article
  const localMatch = INITIAL_FAQ_ARTICLES.find((art) => {
    const artId = art.doc_id.toLowerCase();
    const artTitle = art.title.toLowerCase();
    return (
      candidates.some((c) => artId === c) ||
      (cleanDocId.length >= 4 && artTitle.includes(cleanDocId))
    );
  });

  if (localMatch) {
    toastFn('Đang xem bài viết từ kho tri thức nội bộ SmartDesk (Chế độ Ngoại tuyến).', 'info');
    return localMatch;
  }

  throw new ApiError(404, `Không tìm thấy toàn văn tài liệu cho mã '${docId}'.`);
}

/**
 * Get Documents of Workspace
 * Endpoint: GET /api/v1/workspaces/{workspace_id}/documents
 */
export async function getDocuments(
  workspaceId: number,
  onToast?: ToastNotifier,
  signal?: AbortSignal
): Promise<DocumentItem[]> {
  if (isMockEnabled()) {
    return localFallbackDocuments.filter((d) => d.workspace_id === workspaceId);
  }
  try {
    const res = await fetchWithTimeout(
      `${API_BASE_URL}/workspaces/${workspaceId}/documents`,
      { method: 'GET', signal },
      REQUEST_TIMEOUT_MS
    );
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new ApiError(res.status, parseErrorDetail(err, res.status));
    }
    const data: DocumentItem[] = await res.json();
    const otherDocs = localFallbackDocuments.filter((d) => d.workspace_id !== workspaceId);
    localFallbackDocuments = [...data, ...otherDocs];
    saveFallbackDocuments(localFallbackDocuments);
    return data;
  } catch (error: any) {
    if (signal?.aborted) {
      throw error;
    }
    const toastFn = onToast || notifyFallback;
    toastFn('Chế độ ngoại tuyến: Nạp danh sách tài liệu từ bộ nhớ đệm.', 'info');
    return localFallbackDocuments.filter((d) => d.workspace_id === workspaceId);
  }
}

/**
 * Get Document Chunks
 * Endpoint: GET /api/v1/documents/{document_id}/chunks
 */
export async function getDocumentChunks(
  documentId: number,
  onToast?: ToastNotifier
): Promise<DocumentChunk[]> {
  if (isMockEnabled()) {
    return localFallbackChunks[documentId] ? [...localFallbackChunks[documentId]] : [];
  }
  try {
    const res = await fetchWithTimeout(
      `${API_BASE_URL}/documents/${documentId}/chunks`,
      { method: 'GET' },
      REQUEST_TIMEOUT_MS
    );
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new ApiError(res.status, parseErrorDetail(err, res.status));
    }
    const data: DocumentChunk[] = await res.json();
    localFallbackChunks = { ...localFallbackChunks, [documentId]: data };
    saveFallbackChunks(localFallbackChunks);
    return data;
  } catch (error: any) {
    const toastFn = onToast || notifyFallback;
    if (error instanceof ApiError) {
      if (
        documentId >= 100000 &&
        Array.isArray(localFallbackChunks[documentId]) &&
        localFallbackChunks[documentId].length > 0
      ) {
        toastFn('Hiển thị các đoạn trích từ bộ nhớ đệm ngoại tuyến.', 'info');
        return [...localFallbackChunks[documentId]];
      }
      throw error;
    }
    if (isNetworkError(error)) {
      const cached = localFallbackChunks[documentId];
      if (Array.isArray(cached) && cached.length > 0) {
        toastFn('Hiển thị các đoạn trích từ bộ nhớ đệm ngoại tuyến.', 'info');
        return [...cached];
      }
      toastFn('Không thể tải các đoạn trích từ máy chủ ngoại tuyến.', 'warning');
      return [];
    }
    throw error;
  }
}

/**
 * Upload Document
 * Endpoint: POST /api/v1/workspaces/{workspace_id}/documents/upload
 */
export async function uploadDocument(
  workspaceId: number,
  file: File,
  onToast?: ToastNotifier
): Promise<DocumentItem> {
  // Always validate file type, size, empty check, and PDF page limit first
  await validateUploadFile(file);

  if (isMockEnabled()) {
    return await storeLocalFallbackDocument(workspaceId, file);
  }
  const toastFn = onToast || notifyFallback;
  try {
    const formData = new FormData();
    const ext = getFileExtension(file.name);

    if (file.size <= DIRECT_UPLOAD_LIMIT) {
      formData.append('file', file);
    } else {
      const compressed = await gzipBytes(file);
      if (compressed && compressed.size <= DIRECT_UPLOAD_LIMIT) {
        formData.append('file', compressed, file.name);
        formData.append('content_encoding', 'gzip');
        formData.append('original_size', String(file.size));
      } else if (ext === '.txt' || ext === '.md') {
        const text = await file.text();
        const trimmed = text.trim();
        if (!trimmed) {
          throw new ApiError(400, 'Nội dung tệp trống.');
        }
        const prefixBlob = new Blob([trimmed.slice(0, TEXT_PREFIX_CHAR_LIMIT)], {
          type: 'text/plain;charset=utf-8',
        });
        const compressedPrefix = await gzipBytes(prefixBlob);
        if (compressedPrefix && compressedPrefix.size <= DIRECT_UPLOAD_LIMIT) {
          formData.append('file', compressedPrefix, file.name);
          formData.append('content_encoding', 'text_prefix_gzip');
          formData.append('original_size', String(file.size));
        } else {
          formData.append('file', prefixBlob, file.name);
          formData.append('content_encoding', 'text_prefix');
          formData.append('original_size', String(file.size));
        }
      } else {
        formData.append('file', file);
      }
    }

    const headers = getAuthHeaders();
    const res = await fetchWithTimeout(
      `${API_BASE_URL}/workspaces/${workspaceId}/documents/upload`,
      {
        method: 'POST',
        headers,
        body: formData,
      },
      UPLOAD_TIMEOUT_MS
    );
    if (!res.ok) {
      if (res.status === 413) {
        throw new ApiError(
          413,
          'Dung lượng tệp vượt quá giới hạn cho phép của máy chủ (HTTP 413).'
        );
      }
      const err = await res.json().catch(() => ({}));
      throw new ApiError(res.status, parseErrorDetail(err, res.status));
    }
    const doc: DocumentItem = await res.json();
    localFallbackDocuments = [
      doc,
      ...localFallbackDocuments.filter((d) => d.id !== doc.id),
    ];
    saveFallbackDocuments(localFallbackDocuments);
    return doc;
  } catch (error: any) {
    if (error instanceof ApiError || !isNetworkError(error)) {
      throw error;
    }
    if (error?.name === 'AbortError') {
      try {
        const reconcileRes = await fetchWithTimeout(
          `${API_BASE_URL}/workspaces/${workspaceId}/documents`,
          { method: 'GET', headers: getAuthHeaders() },
          RECONCILE_TIMEOUT_MS
        );
        if (reconcileRes.ok) {
          const serverDocs: DocumentItem[] = await reconcileRes.json();
          if (Array.isArray(serverDocs)) {
            const matches = serverDocs.filter(
              (d) => d.filename === file.name && d.file_size === file.size
            );
            if (matches.length > 0) {
              const newest = matches.reduce((best, cur) =>
                cur.id > best.id ? cur : best
              );
              const serverIds = new Set(serverDocs.map((d) => d.id));
              localFallbackDocuments = [
                newest,
                ...serverDocs.filter((d) => d.id !== newest.id),
                ...localFallbackDocuments.filter(
                  (d) => d.workspace_id !== workspaceId && !serverIds.has(d.id)
                ),
              ];
              saveFallbackDocuments(localFallbackDocuments);
              return newest;
            }
          }
        }
      } catch {
        // Ignore reconciliation errors and proceed to offline fallback
      }
    }
    toastFn(`Ngoại tuyến: Lưu tạm tệp ${file.name} vào kho cục bộ.`, 'warning');
    return await storeLocalFallbackDocument(workspaceId, file);
  }
}

/**
 * Delete Document
 * Endpoint: DELETE /api/v1/documents/{document_id}
 */
export async function deleteDocument(
  documentId: number,
  onToast?: ToastNotifier
): Promise<boolean> {
  const toastFn = onToast || notifyFallback;

  const deleteLocally = (): boolean => {
    localFallbackDocuments = localFallbackDocuments.filter((d) => d.id !== documentId);
    const nextChunks = { ...localFallbackChunks };
    delete nextChunks[documentId];
    localFallbackChunks = nextChunks;
    const nextReports = { ...localFallbackReports };
    delete nextReports[documentId];
    localFallbackReports = nextReports;

    saveFallbackDocuments(localFallbackDocuments);
    saveFallbackChunks(localFallbackChunks);
    saveFallbackReports(localFallbackReports);
    return true;
  };

  if (isMockEnabled()) {
    return deleteLocally();
  }

  try {
    const headers = getAuthHeaders();
    const res = await fetchWithTimeout(
      `${API_BASE_URL}/documents/${documentId}`,
      { method: 'DELETE', headers },
      REQUEST_TIMEOUT_MS
    );
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new ApiError(res.status, parseErrorDetail(err, res.status));
    }
    return deleteLocally();
  } catch (error: any) {
    if (error instanceof ApiError) {
      toastFn(error.detail || `Lỗi xóa tài liệu: HTTP ${error.statusCode}`, 'warning');
      throw error;
    }
    if (isNetworkError(error)) {
      toastFn('Chế độ ngoại tuyến: Đã xóa tài liệu khỏi kho cục bộ.', 'warning');
      return deleteLocally();
    }
    toastFn('Không thể kết nối máy chủ để xóa tài liệu.', 'warning');
    throw error;
  }
}

/**
 * Verify Document with Active Verification Engine
 */
export async function verifyDocument(
  documentId: number,
  onToast?: ToastNotifier
): Promise<VerificationReport> {
  const toastFn = onToast || notifyFallback;

  if (isMockEnabled()) {
    return runLocalVerification(documentId);
  }

  try {
    const headers = getAuthHeaders();
    const res = await fetchWithTimeout(
      `${API_BASE_URL}/documents/${documentId}/verify`,
      { method: 'POST', headers },
      // 3 sequential agent stages, each may make several LLM calls (4s timeout + retries).
      VERIFY_TIMEOUT_MS
    );
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new ApiError(res.status, parseErrorDetail(err, res.status));
    }
    const report: VerificationReport = await res.json();
    localFallbackReports = { ...localFallbackReports, [documentId]: report };
    saveFallbackReports(localFallbackReports);
    localFallbackDocuments = localFallbackDocuments.map((d) =>
      d.id === documentId
        ? { ...d, status: report.status === 'failed' ? 'failed' : 'verified' }
        : d
    );
    saveFallbackDocuments(localFallbackDocuments);
    return report;
  } catch (error: any) {
    if (error instanceof ApiError) {
      toastFn(error.detail || `Lỗi sát hạch tài liệu: HTTP ${error.statusCode}`, 'warning');
      throw error;
    }
    if (isNetworkError(error)) {
      toastFn(
        'Không thể kết nối máy chủ AI, chạy sát hạch cục bộ trên dữ liệu tài liệu.',
        'warning'
      );
      return runLocalVerification(documentId);
    }
    toastFn('Không thể kết nối máy chủ để sát hạch tài liệu.', 'warning');
    throw error;
  }
}

/**
 * Get Document Verification Report
 */
export async function getVerificationReport(
  documentId: number,
  onToast?: ToastNotifier
): Promise<VerificationReport> {
  if (isMockEnabled()) {
    if (localFallbackReports[documentId]) {
      return localFallbackReports[documentId];
    }
    throw new Error('Chưa có báo cáo sát hạch cho tài liệu này.');
  }
  try {
    const res = await fetchWithTimeout(
      `${API_BASE_URL}/documents/${documentId}/verification-report`,
      { method: 'GET' },
      REQUEST_TIMEOUT_MS
    );
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new ApiError(res.status, parseErrorDetail(err, res.status));
    }
    const report: VerificationReport = await res.json();
    localFallbackReports = { ...localFallbackReports, [documentId]: report };
    saveFallbackReports(localFallbackReports);
    return report;
  } catch {
    if (localFallbackReports[documentId]) {
      return localFallbackReports[documentId];
    }
    throw new Error('Chưa có báo cáo sát hạch cho tài liệu này.');
  }
}

/**
 * Publish Document
 */
export async function publishDocument(
  documentId: number,
  onToast?: ToastNotifier
): Promise<boolean> {
  const toastFn = onToast || notifyFallback;

  const publishLocally = (): boolean => {
    const doc = localFallbackDocuments.find((d) => d.id === documentId);
    if (!doc) {
      throw new ApiError(404, 'Không tìm thấy tài liệu để xuất bản.');
    }
    localFallbackDocuments = localFallbackDocuments.map((d) =>
      d.id === documentId ? { ...d, status: 'published' } : d
    );
    saveFallbackDocuments(localFallbackDocuments);
    return true;
  };

  if (isMockEnabled()) {
    return publishLocally();
  }

  try {
    const headers = getAuthHeaders();
    const res = await fetchWithTimeout(
      `${API_BASE_URL}/documents/${documentId}/publish`,
      { method: 'POST', headers },
      REQUEST_TIMEOUT_MS
    );
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new ApiError(res.status, parseErrorDetail(err, res.status));
    }
    localFallbackDocuments = localFallbackDocuments.map((d) =>
      d.id === documentId ? { ...d, status: 'published' } : d
    );
    saveFallbackDocuments(localFallbackDocuments);
    return true;
  } catch (error: any) {
    if (error instanceof ApiError) {
      toastFn(error.detail || `Lỗi xuất bản: HTTP ${error.statusCode}`, 'warning');
      throw error;
    }
    if (isNetworkError(error)) {
      toastFn('Chế độ ngoại tuyến: Đã xuất bản tài liệu cục bộ.', 'warning');
      return publishLocally();
    }
    toastFn('Không thể kết nối máy chủ để xuất bản tài liệu.', 'warning');
    throw error;
  }
}
