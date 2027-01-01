"""Document ingestion, recursive chunking, text extraction, and cascade deletion."""

import io
import logging
from typing import Any, Dict, List, Tuple, Optional
from pathlib import Path
import pypdf
from sqlalchemy import select, delete
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.document import Document
from app.models.knowledge import KnowledgeChunk
from app.models.verification import VerificationReport, VerificationItem
from app.services.embedding_service import embedding_service
from app.core.config import settings

logger = logging.getLogger("smartdesk.document")

MAX_FILE_SIZE = 10 * 1024 * 1024  # 10MB
MAX_PAGES = 15
MAX_CHUNKS = 40


class DocumentService:
    """Service handling file extraction, text chunking, and database persistence."""

    @staticmethod
    def extract_text_from_file(file_bytes: bytes, filename: str) -> List[Tuple[str, int]]:
        """
        Extracts text content per page from supported file types (.pdf, .txt, .md).
        
        Returns:
            List[Tuple[str, int]]: List of (page_text, page_number) pairs (1-indexed).
        """
        if len(file_bytes) > MAX_FILE_SIZE:
            raise ValueError(f"Dung lượng tệp vượt quá giới hạn cho phép (Tối đa {MAX_FILE_SIZE // (1024 * 1024)}MB).")

        ext = Path(filename).suffix.lower()

        if ext == ".pdf":
            try:
                reader = pypdf.PdfReader(io.BytesIO(file_bytes))
            except Exception as e:
                raise ValueError(f"Không thể đọc cấu trúc tệp PDF: {e}")

            num_pages = len(reader.pages)
            if num_pages > MAX_PAGES:
                raise ValueError(f"Tệp PDF vượt quá giới hạn số trang cho phép (Tối đa {MAX_PAGES} trang, tệp có {num_pages} trang).")

            pages: List[Tuple[str, int]] = []
            has_content = False
            for page_idx, page in enumerate(reader.pages):
                try:
                    text = page.extract_text() or ""
                except Exception:
                    text = ""
                clean_text = text.strip()
                if clean_text:
                    has_content = True
                pages.append((clean_text, page_idx + 1))

            if not has_content:
                raise ValueError("Tệp PDF scan dạng hình ảnh không chứa text layer có thể bóc tách.")

            return pages

        elif ext in [".txt", ".md"]:
            # Try multiple encodings
            text = None
            for encoding in ["utf-8", "utf-8-sig", "latin-1"]:
                try:
                    text = file_bytes.decode(encoding)
                    break
                except UnicodeDecodeError:
                    continue

            if text is None:
                raise ValueError("Không thể giải mã nội dung văn bản. Vui lòng đảm bảo tệp định dạng UTF-8.")

            clean_text = text.strip()
            if not clean_text:
                raise ValueError("Nội dung tệp trống.")

            return [(clean_text, 1)]

        else:
            raise ValueError("Định dạng tệp không được hỗ trợ. Vui lòng tải lên tệp .pdf, .txt hoặc .md.")

    @staticmethod
    def recursive_character_splitter(
        text: str,
        page_number: int = 1,
        chunk_size: Optional[int] = None,
        chunk_overlap: Optional[int] = None,
        max_chunks: Optional[int] = None,
    ) -> List[Dict[str, Any]]:
        """
        Hierarchically splits text using recursive delimiters [\\n\\n, \\n, . , , , space]
        with an iterative character-slice fallback and optional early cap.
        """
        if not text:
            return []
        if max_chunks is not None and max_chunks <= 0:
            return []

        eff_chunk_size = chunk_size if chunk_size is not None else getattr(settings, "CHUNK_SIZE", 700)
        eff_chunk_overlap = chunk_overlap if chunk_overlap is not None else getattr(settings, "CHUNK_OVERLAP", 100)
        if eff_chunk_size <= 0:
            eff_chunk_size = 700

        separators = ["\n\n", "\n", ". ", ", ", " "]
        # Bound scanned text when max_chunks is set so 10MB files finish in milliseconds
        work_text = text.strip()
        if not work_text:
            return []
        if max_chunks is not None:
            scan_limit = max(eff_chunk_size * 4, max_chunks * eff_chunk_size * 6)
            if len(work_text) > scan_limit:
                work_text = work_text[:scan_limit]

        pieces: List[str] = []
        stack: List[Tuple[str, int]] = [(work_text, 0)]
        piece_limit = (max_chunks * 40) if max_chunks is not None else None
        while stack:
            if piece_limit is not None and len(pieces) >= piece_limit:
                break
            content, sep_idx = stack.pop()
            if len(content) <= eff_chunk_size:
                if content.strip():
                    pieces.append(content.strip())
                continue
            if sep_idx >= len(separators):
                for start in range(0, len(content), eff_chunk_size):
                    slice_str = content[start:start + eff_chunk_size].strip()
                    if slice_str:
                        pieces.append(slice_str)
                        if piece_limit is not None and len(pieces) >= piece_limit:
                            break
                continue

            sep = separators[sep_idx]
            splits = content.split(sep)
            if len(splits) == 1:
                stack.append((content, sep_idx + 1))
                continue
            # Push in reverse so stack pops in original document order
            for i in range(len(splits) - 1, -1, -1):
                s_strip = splits[i].strip()
                if not s_strip:
                    continue
                if len(s_strip) > eff_chunk_size:
                    stack.append((s_strip, sep_idx + 1))
                else:
                    stack.append((s_strip, len(separators)))

        if not pieces:
            return []

        chunks: List[str] = []
        current_chunk = ""

        for piece in pieces:
            if not current_chunk:
                current_chunk = piece
            elif len(current_chunk) + len(piece) + 1 <= eff_chunk_size:
                current_chunk += " " + piece
            else:
                chunks.append(current_chunk)
                if max_chunks is not None and len(chunks) >= max_chunks:
                    current_chunk = ""
                    break
                # Keep overlap from the end of current_chunk
                overlap_len = min(len(current_chunk), eff_chunk_overlap)
                overlap_text = current_chunk[-overlap_len:].strip()
                current_chunk = (overlap_text + " " + piece).strip()

        if current_chunk and (max_chunks is None or len(chunks) < max_chunks) and current_chunk not in chunks:
            chunks.append(current_chunk)

        result: List[Dict[str, Any]] = []
        for idx, chunk_str in enumerate(chunks):
            result.append({
                "content": chunk_str,
                "page_number": page_number,
                "chunk_index": idx,
                "token_estimate": max(1, len(chunk_str) // 4)
            })

        return result

    async def process_and_store_document(
        self,
        file_bytes: bytes,
        filename: str,
        workspace_id: int,
        session: AsyncSession,
        reported_file_size: Optional[int] = None,
    ) -> Document:
        """
        Full pipeline: text extraction -> recursive chunking -> throttled embedding -> database storage.
        """
        effective_size = reported_file_size if reported_file_size is not None else len(file_bytes)
        if effective_size > MAX_FILE_SIZE:
            raise ValueError(
                f"Dung lượng tệp vượt quá giới hạn cho phép (Tối đa {MAX_FILE_SIZE // (1024 * 1024)}MB)."
            )

        # 1. Text Extraction
        pages = self.extract_text_from_file(file_bytes, filename)
        ext = Path(filename).suffix.lower()

        # 2. Chunking
        all_chunks: List[Dict[str, Any]] = []
        full_text_parts: List[str] = []

        chunk_counter = 0
        for page_text, page_num in pages:
            if not page_text:
                continue
            full_text_parts.append(page_text)
            remaining = MAX_CHUNKS - chunk_counter
            page_chunks = self.recursive_character_splitter(
                page_text,
                page_number=page_num,
                chunk_size=settings.CHUNK_SIZE,
                chunk_overlap=settings.CHUNK_OVERLAP,
                max_chunks=remaining,
            )
            for chk in page_chunks:
                chk["chunk_index"] = chunk_counter
                all_chunks.append(chk)
                chunk_counter += 1
                if chunk_counter >= MAX_CHUNKS:
                    break
            if chunk_counter >= MAX_CHUNKS:
                logger.info(f"Reached MAX_CHUNKS cap ({MAX_CHUNKS}) for document {filename}.")
                break

        if not all_chunks:
            raise ValueError("Không thể tạo các đoạn kiến thức (chunks) từ tệp này.")

        # 3. Create Document Record (cap raw_text to prevent multi-MB DB writes)
        doc = Document(
            workspace_id=workspace_id,
            filename=filename,
            file_type=ext.replace(".", ""),
            file_size=effective_size,
            status="pending",
            chunk_count=len(all_chunks),
            raw_text="\n\n".join(full_text_parts)[:200_000]
        )
        session.add(doc)
        await session.flush()  # Flush to get doc.id

        # 4. Compute embeddings in throttled batches
        chunk_texts = [c["content"] for c in all_chunks]
        embeddings = await embedding_service.get_text_embeddings_batch(chunk_texts, batch_size=5)

        # 5. Store Knowledge Chunks
        for idx, (chunk_data, emb) in enumerate(zip(all_chunks, embeddings)):
            kc = KnowledgeChunk(
                chunk_id=f"doc-{doc.id}-chk-{idx + 1}",
                parent_doc_id=f"doc-{doc.id}",
                workspace_id=workspace_id,
                document_id=doc.id,
                chunk_index=chunk_data["chunk_index"],
                page_number=chunk_data["page_number"],
                title=f"{filename} - Trang {chunk_data['page_number']} (Mục {idx + 1})",
                content=chunk_data["content"],
                source_url=f"/documents/{doc.id}/page/{chunk_data['page_number']}",
                embedding=emb
            )
            session.add(kc)

        await session.commit()
        await session.refresh(doc)
        logger.info(f"Stored document ID={doc.id} ({filename}) with {len(all_chunks)} chunks.")
        return doc

    async def delete_document_safely(self, document_id: int, session: AsyncSession) -> bool:
        """
        Safely deletes document and cascades deletion of chunks, reports, and report items
        to prevent orphan records on SQLite.
        """
        # Find document
        doc_result = await session.execute(select(Document).where(Document.id == document_id))
        doc = doc_result.scalar_one_or_none()
        if not doc:
            return False

        # Find verification reports to delete their items
        report_result = await session.execute(
            select(VerificationReport).where(VerificationReport.document_id == document_id)
        )
        reports = report_result.scalars().all()
        for r in reports:
            await session.execute(
                delete(VerificationItem).where(VerificationItem.report_id == r.id)
            )
            await session.delete(r)

        # Delete knowledge chunks
        await session.execute(
            delete(KnowledgeChunk).where(KnowledgeChunk.document_id == document_id)
        )

        # Delete document
        await session.delete(doc)
        await session.commit()
        logger.info(f"Safely deleted document {document_id} and all cascaded chunks/reports.")
        return True


document_service = DocumentService()
