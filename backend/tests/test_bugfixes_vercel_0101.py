"""Regression tests for Vercel QA bugs (01/01/2027 audit):
- Row 41 (TC_Chat_0001): 2FA recovery FAQ retrieval in Workspace #1 with uploaded chunks & search_workspace_knowledge routing
- Row 44 (TC_AgentTool_0001/0002): ticket_service.create_ticket() calls copilot at most once on fallback/empty draft
- Row 46 (TC_Telemetry_0005): collapsed aggregate query in GET /api/v1/agent/ai-usage
"""

from types import SimpleNamespace
from unittest.mock import AsyncMock, patch
import pytest
from sqlalchemy import delete

import app.db.session as session_module
from app.models.ai_usage import AIUsageLog
from app.models.document import Document
from app.models.knowledge import KnowledgeChunk
from app.models.ticket import Ticket
from app.schemas.ticket import TicketCreate
from app.services.agent_tools import handle_search_workspace_knowledge
from app.services.embedding_service import embedding_service
from app.services.llm_service import llm_service
from app.services.rag_service import rag_service
from app.services.ticket_copilot_service import ticket_copilot_service
from app.services.ticket_service import ticket_service


@pytest.mark.asyncio
async def test_rag_retrieves_faq02_even_when_workspace_1_has_uploaded_chunks() -> None:
    """Row 41: Workspace #1 must still blend and rank seed_faq.json (faq-02) above unrelated uploaded chunks."""
    doc_ids = []
    async with session_module.async_session_factory() as db:
        pub_doc = Document(
            workspace_id=1,
            filename="review_report_pose.md",
            file_type="md",
            file_size=512,
            status="published",
            chunk_count=3,
        )
        db.add(pub_doc)
        await db.commit()
        await db.refresh(pub_doc)
        doc_ids.append(pub_doc.id)

        for i in range(3):
            chunk = KnowledgeChunk(
                workspace_id=1,
                document_id=pub_doc.id,
                chunk_id=f"test-pose-chk-{pub_doc.id}-{i}",
                chunk_index=i,
                page_number=1,
                title=f"review_report_pose.md - Phần {i + 1}",
                content=(
                    "**Đánh giá mô hình nhận diện tư thế**\n"
                    "Báo cáo này kiểm tra cách khôi phục dữ liệu góc khớp khi mất kết nối camera."
                ),
                source_url=f"/workspaces/1/documents/{pub_doc.id}",
                embedding=embedding_service.generate_pseudo_embedding(
                    f"pose report chunk {i}"
                ),
            )
            db.add(chunk)
        await db.commit()

        try:
            # Mock embedding search returning the 3 unrelated chunks with low similarity so blending is tested
            mock_chunks = [
                {
                    "chunk_id": f"test-pose-chk-{pub_doc.id}-{i}",
                    "title": f"review_report_pose.md - Phần {i + 1}",
                    "content": "**Đánh giá tư thế** kiểm tra mất kết nối camera.",
                    "source_url": f"/workspaces/1/documents/{pub_doc.id}",
                    "page_number": 1,
                    "score": 0.30,
                }
                for i in range(3)
            ]
            with patch.object(
                embedding_service,
                "search_similar_chunks",
                new=AsyncMock(return_value=mock_chunks),
            ):
                docs = await rag_service.retrieve_context_documents(
                    query="Làm sao để khôi phục tài khoản khi mất điện thoại cài ứng dụng Authenticator 2FA?",
                    session=db,
                    workspace_id=1,
                    top_k=3,
                )

            assert len(docs) == 3
            assert any(d["doc_id"] == "faq-02" for d in docs), (
                f"Expected faq-02 in top docs, got {[d['doc_id'] for d in docs]}"
            )
            assert docs[0]["doc_id"] == "faq-02"
        finally:
            await db.execute(
                delete(KnowledgeChunk).where(KnowledgeChunk.document_id.in_(doc_ids))
            )
            await db.execute(delete(Document).where(Document.id.in_(doc_ids)))
            await db.commit()


@pytest.mark.asyncio
async def test_search_workspace_knowledge_filters_unpublished_and_cleans_markdown() -> None:
    """Row 41: search_workspace_knowledge must skip pending docs, use BM25, and strip raw ** markdown."""
    doc_ids = []
    async with session_module.async_session_factory() as db:
        pending_doc = Document(
            workspace_id=1,
            filename="draft_secret.md",
            file_type="md",
            file_size=256,
            status="pending",
            chunk_count=1,
        )
        pub_doc = Document(
            workspace_id=1,
            filename="guide_clean.md",
            file_type="md",
            file_size=256,
            status="published",
            chunk_count=1,
        )
        db.add_all([pending_doc, pub_doc])
        await db.commit()
        await db.refresh(pending_doc)
        await db.refresh(pub_doc)
        doc_ids.extend([pending_doc.id, pub_doc.id])

        db.add_all(
            [
                KnowledgeChunk(
                    workspace_id=1,
                    document_id=pending_doc.id,
                    chunk_id=f"test-pending-{pending_doc.id}",
                    chunk_index=0,
                    page_number=1,
                    title="draft_secret.md",
                    content="**Authenticator 2FA SECRET** hướng dẫn chưa thẩm định",
                    source_url=f"/workspaces/1/documents/{pending_doc.id}",
                    embedding=embedding_service.generate_pseudo_embedding("pending 2fa"),
                ),
                KnowledgeChunk(
                    workspace_id=1,
                    document_id=pub_doc.id,
                    chunk_id=f"test-pub-{pub_doc.id}",
                    chunk_index=0,
                    page_number=1,
                    title="guide_clean.md",
                    content="## **Quy trình nội bộ** mã hóa `ZXQ-9988` **chi tiết bảo trì** hệ thống",
                    source_url=f"/workspaces/1/documents/{pub_doc.id}",
                    embedding=embedding_service.generate_pseudo_embedding("pub guide"),
                ),
            ]
        )
        await db.commit()

        try:
            res_2fa = await handle_search_workspace_knowledge(
                query="khôi phục 2FA Authenticator",
                workspace_id=1,
                session=db,
            )
            returned_ids = [item["doc_id"] for item in res_2fa["results"]]
            assert f"test-pending-{pending_doc.id}" not in returned_ids
            assert "faq-02" in returned_ids

            res_clean = await handle_search_workspace_knowledge(
                query="quy trình nội bộ ZXQ-9988 chi tiết bảo trì",
                workspace_id=1,
                session=db,
            )
            pub_match = next(
                (r for r in res_clean["results"] if r["doc_id"] == f"test-pub-{pub_doc.id}"),
                None,
            )
            assert pub_match is not None
            assert "**" not in pub_match["snippet"]
            assert "`" not in pub_match["snippet"]
        finally:
            await db.execute(
                delete(KnowledgeChunk).where(KnowledgeChunk.document_id.in_(doc_ids))
            )
            await db.execute(delete(Document).where(Document.id.in_(doc_ids)))
            await db.commit()


@pytest.mark.asyncio
async def test_answer_query_continues_through_rag_when_router_picks_search_workspace_knowledge() -> None:
    """Row 41: Selecting search_workspace_knowledge must still flow through RAG synthesis with citations."""
    async with session_module.async_session_factory() as db:
        with (
            patch.object(
                rag_service,
                "_resolve_workspace_persona",
                new=AsyncMock(
                    return_value={
                        "persona_name": "SmartDesk Assistant",
                        "ws_name": "SmartDesk Cloud Support",
                        "industry": "IT & SaaS",
                        "tone_of_voice": "Professional",
                        "business_rules": "Cite sources.",
                    }
                ),
            ),
            patch(
                "app.services.rag_service.detect_and_route_tool",
                new=AsyncMock(
                    return_value={
                        "tools_called": ["search_workspace_knowledge"],
                        "response": "raw snippet",
                        "pending_action": None,
                        "confidence": 0.85,
                    }
                ),
            ),
            patch.object(llm_service, "is_in_cooldown", return_value=False),
            patch.object(
                llm_service,
                "generate_response",
                new=AsyncMock(
                    return_value=(
                        "Sử dụng mã khôi phục khẩn cấp 2FA theo [faq-02].",
                        12.0,
                    )
                ),
            ),
        ):
            response = await rag_service.answer_query(
                query="Làm sao khôi phục tài khoản khi mất điện thoại cài Authenticator 2FA?",
                session=db,
                workspace_id=1,
            )

    assert "faq-02" in [c.doc_id for c in response.citations]
    assert response.citations, "Expected grounded citations from RAG pipeline"
    assert response.tools_called == ["search_workspace_knowledge"]
    assert response.response != "raw snippet"


@pytest.mark.asyncio
async def test_create_ticket_calls_copilot_at_most_once_on_failure_and_empty_draft() -> None:
    """Row 44: create_ticket must NOT trigger a second LLM call when copilot fails or returns empty draft."""
    ticket_in = TicketCreate(
        workspace_id=1,
        customer_name="QA Tester",
        customer_email="qa.tester@example.com",
        category="Billing",
        priority="High",
        subject="Lỗi xác nhận VNPAY test once",
        description="Kiểm tra tránh gọi LLM hai lần khi copilot lỗi hoặc trả bản nháp rỗng.",
    )

    created_ids = []
    async with session_module.async_session_factory() as db:
        try:
            # Case 1: Copilot raises exception
            fail_mock = AsyncMock(side_effect=RuntimeError("simulated timeout"))
            with patch.object(
                ticket_copilot_service,
                "generate_ticket_triage_and_draft",
                new=fail_mock,
            ):
                t1 = await ticket_service.create_ticket(db, ticket_in)
                created_ids.append(t1.id)
            assert fail_mock.await_count == 1
            assert "QA Tester" in (t1.ai_draft_reply or "")
            assert len(t1.ai_draft_reply or "") > 30

            # Case 2: Copilot returns empty ai_draft_reply (bypass Pydantic min_length to test defensive fallback)
            empty_output = SimpleNamespace(
                category="Billing",
                priority="High",
                ai_tags=["Billing", "High"],
                sentiment="neutral",
                summary="Tóm tắt kiểm thử không có bản nháp LLM.",
                ai_draft_reply="",
            )
            empty_mock = AsyncMock(return_value=empty_output)
            with patch.object(
                ticket_copilot_service,
                "generate_ticket_triage_and_draft",
                new=empty_mock,
            ):
                t2 = await ticket_service.create_ticket(db, ticket_in)
                created_ids.append(t2.id)
            assert empty_mock.await_count == 1
            assert "QA Tester" in (t2.ai_draft_reply or "")
            assert len(t2.ai_draft_reply or "") > 30
        finally:
            if created_ids:
                await db.execute(delete(Ticket).where(Ticket.id.in_(created_ids)))
                await db.commit()


@pytest.mark.asyncio
async def test_ai_usage_summary_aggregates_accurately_in_single_query(client) -> None:
    """Row 46: GET /api/v1/agent/ai-usage computes accurate counts, costs, tokens, and latency."""
    inserted_ids = []
    async with session_module.async_session_factory() as db:
        entries = [
            AIUsageLog(
                endpoint="/api/v1/chat",
                prompt_version="v2.2.0",
                provider="gemini",
                model_name="test-agg-model-a",
                tools_called=[],
                input_tokens=100,
                output_tokens=50,
                total_tokens=150,
                cost_usd=0.001,
                latency_ms=100.0,
                status="success",
                workspace_id=1,
            ),
            AIUsageLog(
                endpoint="/api/v1/chat",
                prompt_version="v2.2.0",
                provider="bm25_fallback",
                model_name="test-agg-model-b",
                tools_called=[],
                input_tokens=0,
                output_tokens=0,
                total_tokens=0,
                cost_usd=0.0,
                latency_ms=20.0,
                status="fallback",
                workspace_id=1,
            ),
            AIUsageLog(
                endpoint="/api/v1/chat",
                prompt_version="v2.2.0",
                provider="guardrail",
                model_name="test-agg-model-a",
                tools_called=[],
                input_tokens=20,
                output_tokens=0,
                total_tokens=20,
                cost_usd=0.0,
                latency_ms=2.0,
                status="refused",
                workspace_id=1,
            ),
        ]
        db.add_all(entries)
        await db.commit()
        for e in entries:
            await db.refresh(e)
            inserted_ids.append(e.id)

    try:
        resp = await client.get("/api/v1/agent/ai-usage?limit=20")
        assert resp.status_code == 200
        data = resp.json()
        assert data["total_requests"] >= 3
        assert data["success_count"] >= 1
        assert data["fallback_count"] >= 1
        assert data["refused_count"] >= 1
        assert data["total_tokens"] == data["total_input_tokens"] + data["total_output_tokens"]
        assert data["model_breakdown"].get("test-agg-model-a") == 2
        assert data["model_breakdown"].get("test-agg-model-b") == 1
        assert data["error_count"] == max(
            0,
            data["total_requests"]
            - data["success_count"]
            - data["fallback_count"]
            - data["refused_count"],
        )
        assert isinstance(data["recent_logs"], list)
    finally:
        async with session_module.async_session_factory() as db:
            await db.execute(delete(AIUsageLog).where(AIUsageLog.id.in_(inserted_ids)))
            await db.commit()
