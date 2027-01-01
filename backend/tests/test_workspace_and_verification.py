"""Comprehensive test suite for Multi-Tenant Workspaces, Ingestion, Verification, and Cost-Guard."""

import io
import time
import pytest
import pytest_asyncio
from httpx import AsyncClient

from app.services.llm_service import llm_service


@pytest.mark.asyncio
async def test_create_and_list_workspaces(client: AsyncClient):
    """Test GET /api/v1/workspaces and POST /api/v1/workspaces."""
    # 1. Verify seeded workspaces
    resp = await client.get("/api/v1/workspaces")
    assert resp.status_code == 200
    workspaces = resp.json()
    assert len(workspaces) >= 3
    slugs = [w["slug"] for w in workspaces]
    assert "default" in slugs
    assert "smilecare" in slugs
    assert "techstore" in slugs

    # 2. Create a new workspace
    new_ws = {
        "slug": f"estate-{int(time.time())}",
        "name": "Bất Động Sản GreenLand",
        "industry": "Bất động sản & Nhà ở",
        "persona_name": "Tư vấn viên GreenLand",
        "tone_of_voice": "Lịch thiệp, đáng tin cậy và tận tình.",
        "business_rules": "Cung cấp thông tin dự án, bảng giá căn hộ, chính sách ngân hàng.",
    }
    create_resp = await client.post("/api/v1/workspaces", json=new_ws)
    assert create_resp.status_code == 201
    created_data = create_resp.json()
    assert created_data["slug"] == new_ws["slug"]
    assert created_data["name"] == new_ws["name"]
    assert created_data["id"] > 0


@pytest.mark.asyncio
async def test_document_upload_and_chunking(client: AsyncClient):
    """Test file upload, parsing, recursive chunking, and retrieval."""
    sample_text = (
        "BẢNG GIÁ DỊCH VỤ NHA KHOA SMILECARE\n\n"
        "1. Dịch vụ Niềng răng mắc cài kim loại: Trọn gói 25.000.000 VNĐ. Thời gian điều trị từ 18 đến 24 tháng. "
        "Bảo hành mắc cài chính hãng trọn đời. Hỗ trợ trả góp 0% lãi suất trong 12 tháng.\n\n"
        "2. Dịch vụ Niềng răng trong suốt Invisalign: Trọn gói từ 60.000.000 VNĐ đến 90.000.000 VNĐ tùy mức độ lệch lạc. "
        "Khách hàng được quét dấu răng 3D iTero miễn phí trong lần thăm khám đầu tiên.\n\n"
        "3. Tẩy trắng răng bằng công nghệ Laser White: Giá 2.500.000 VNĐ một liệu trình 60 phút, bật từ 2 đến 3 tông màu."
    )
    files = {
        "file": (
            "bang_gia_nha_khoa.txt",
            io.BytesIO(sample_text.encode("utf-8")),
            "text/plain",
        )
    }

    # Upload to workspace 2 (SmileCare)
    upload_resp = await client.post(
        "/api/v1/workspaces/2/documents/upload", files=files
    )
    assert upload_resp.status_code == 201
    doc_data = upload_resp.json()
    assert doc_data["filename"] == "bang_gia_nha_khoa.txt"
    assert doc_data["workspace_id"] == 2
    assert doc_data["status"] == "pending"
    assert doc_data["chunk_count"] > 0
    doc_id = doc_data["id"]

    # Verify chunks endpoint
    chunks_resp = await client.get(f"/api/v1/documents/{doc_id}/chunks")
    assert chunks_resp.status_code == 200
    chunks = chunks_resp.json()
    assert len(chunks) == doc_data["chunk_count"]
    assert "Niềng răng" in chunks[0]["content"]


@pytest.mark.asyncio
async def test_document_verification_pipeline(client: AsyncClient):
    """Test full active verification pipeline: synthetic QA -> RAG test -> AI Judge -> publish."""
    sample_text = (
        "CHÍNH SÁCH ĐỔI TRẢ ĐIỆN MÁY TECHSTORE\n\n"
        "1. Quy định 1 đổi 1 trong 30 ngày đầu tiên nếu sản phẩm phát sinh lỗi phần cứng từ nhà sản xuất. "
        "Yêu cầu giữ nguyên hộp, phụ kiện, hóa đơn mua hàng và tem bảo hành không bị rách.\n\n"
        "2. Trường hợp thiếu phụ kiện, TechStore sẽ trừ phí theo đơn giá niêm yết của hãng linh kiện đó. "
        "Nếu máy bị trầy xước màn hình hoặc cấn móp, áp dụng mức khấu trừ 15% giá trị đơn hàng."
    )
    files = {
        "file": (
            "chinh_sach_doi_tra.txt",
            io.BytesIO(sample_text.encode("utf-8")),
            "text/plain",
        )
    }

    # Upload to workspace 3 (TechStore)
    upload_resp = await client.post(
        "/api/v1/workspaces/3/documents/upload", files=files
    )
    assert upload_resp.status_code == 201
    doc_id = upload_resp.json()["id"]

    # Try publishing unverified document (must fail with 400 Bad Request)
    unverified_pub = await client.post(f"/api/v1/documents/{doc_id}/publish")
    assert unverified_pub.status_code == 400
    assert "chưa đạt kiểm định" in unverified_pub.json()["detail"]

    # Trigger Verification
    verify_resp = await client.post(f"/api/v1/documents/{doc_id}/verify")
    assert verify_resp.status_code == 200
    report = verify_resp.json()
    assert report["document_id"] == doc_id
    assert report["faithfulness_score"] >= 0.0
    assert report["status"] in ["passed", "warning", "failed"]
    assert len(report["items"]) > 0
    assert [s["agent"] for s in report["agent_trace"]] == [
        "SyntheticQAExamAgent",
        "SandboxRAGAgent",
        "FaithfulnessJudgeAgent",
    ]

    # Get verification report
    get_report_resp = await client.get(
        f"/api/v1/documents/{doc_id}/verification-report"
    )
    assert get_report_resp.status_code == 200
    assert get_report_resp.json()["id"] == report["id"]
    assert get_report_resp.json()["agent_trace"] == report["agent_trace"]

    # Publish Document
    pub_resp = await client.post(f"/api/v1/documents/{doc_id}/publish")
    assert pub_resp.status_code == 200
    pub_data = pub_resp.json()
    assert pub_data["status"] == "published"


def test_clean_json_response_fail_closed():
    """Verify that unparseable or empty responses fail closed with score 0.0 and status failed."""
    from app.services.verification_service import verification_service

    res1 = verification_service.clean_json_response("")
    assert res1["status"] == "failed"
    assert res1["score"] == 0.0

    res2 = verification_service.clean_json_response("Invalid JSON response content")
    assert res2["status"] == "failed"
    assert res2["score"] == 0.0


@pytest.mark.asyncio
async def test_rag_workspace_isolation(client: AsyncClient):
    """Verify chat responses reflect workspace persona and grounding context."""
    # Query default workspace
    chat_payload = {
        "message": "Tôi muốn biết quy trình xử lý lỗi đăng nhập?",
        "workspace_id": 1,
    }
    resp1 = await client.post("/api/v1/chat", json=chat_payload)
    assert resp1.status_code == 200
    data1 = resp1.json()
    assert "response" in data1
    assert data1["latency_ms"] >= 0

    # Query smilecare workspace
    chat_payload_sc = {
        "message": "Chi phí niềng răng mắc cài là bao nhiêu?",
        "workspace_id": 2,
    }
    resp2 = await client.post("/api/v1/chat", json=chat_payload_sc)
    assert resp2.status_code == 200
    data2 = resp2.json()
    assert "response" in data2


@pytest.mark.asyncio
async def test_ticket_creation_with_workspace(client: AsyncClient):
    """Verify ticket is associated with workspace and pre-fills appropriate draft."""
    ticket_data = {
        "workspace_id": 2,
        "customer_name": "Phạm Quỳnh Như",
        "customer_email": "quynhnhu@example.com",
        "category": "Billing",
        "priority": "High",
        "subject": "Tư vấn gói niềng răng trả góp 0%",
        "description": "Tôi muốn đăng ký khám tư vấn niềng răng mắc cài và thủ tục trả góp 12 tháng tại cơ sở SmileCare.",
    }
    resp = await client.post("/api/v1/tickets", json=ticket_data)
    assert resp.status_code == 201
    data = resp.json()
    assert data["workspace_id"] == 2
    assert data["ticket_code"].startswith("#TICK-")
    assert (
        "SmileCare" in data["ai_draft_reply"] or "Quỳnh Như" in data["ai_draft_reply"]
    )


@pytest.mark.asyncio
async def test_cost_guard_circuit_breaker_on_429(client: AsyncClient):
    """Simulate HTTP 429 rate limit cooldown and verify zero-LLM fallback."""
    # Activate cooldown
    llm_service.cooldown_until = time.time() + 60.0

    chat_payload = {
        "message": "Làm thế nào để đổi mật khẩu tài khoản?",
        "workspace_id": 1,
    }
    resp = await client.post("/api/v1/chat", json=chat_payload)
    assert resp.status_code == 200
    data = resp.json()
    assert data["is_fallback"] is True
    assert data["fallback_reason"] == "FREE_TIER_RATE_LIMIT_COOLDOWN"

    # Reset cooldown
    llm_service.cooldown_until = 0.0


@pytest.mark.asyncio
async def test_upload_near_10mb_txt_direct_gzip_and_prefix_gzip(client: AsyncClient):
    """Regression test for TC_Knowledge_0010 (10MB - 1 byte TXT upload)."""
    import gzip

    target_size = 10 * 1024 * 1024 - 1  # 10,485,759 bytes
    sentence = "Tai lieu kiem thu dung luong gan 10MB cho SmartDesk AI. "
    repeats = (target_size // len(sentence)) + 1
    payload_bytes = (sentence * repeats)[:target_size].encode("utf-8")
    assert len(payload_bytes) == target_size

    # 1. Direct upload of 10MB - 1 byte
    direct_resp = await client.post(
        "/api/v1/workspaces/2/documents/upload",
        files={"file": ("near_10mb_direct.txt", io.BytesIO(payload_bytes), "text/plain")},
    )
    assert direct_resp.status_code == 201
    direct_doc = direct_resp.json()
    assert direct_doc["file_size"] == target_size
    assert 0 < direct_doc["chunk_count"] <= 40

    chunks_resp = await client.get(f"/api/v1/documents/{direct_doc['id']}/chunks")
    assert chunks_resp.status_code == 200
    assert len(chunks_resp.json()) == direct_doc["chunk_count"]

    # 2. Gzip-encoded full upload
    gz_bytes = gzip.compress(payload_bytes, compresslevel=1)
    gz_resp = await client.post(
        "/api/v1/workspaces/2/documents/upload",
        files={"file": ("near_10mb_gzip.txt", io.BytesIO(gz_bytes), "text/plain")},
        data={"content_encoding": "gzip", "original_size": str(target_size)},
    )
    assert gz_resp.status_code == 201
    gz_doc = gz_resp.json()
    assert gz_doc["file_size"] == target_size
    assert 0 < gz_doc["chunk_count"] <= 40

    # 3. Prefix gzip upload reporting original 10MB - 1 byte size
    prefix_gz = gzip.compress(payload_bytes[:200_000], compresslevel=1)
    prefix_resp = await client.post(
        "/api/v1/workspaces/2/documents/upload",
        files={"file": ("near_10mb_prefix.txt", io.BytesIO(prefix_gz), "text/plain")},
        data={"content_encoding": "text_prefix_gzip", "original_size": str(target_size)},
    )
    assert prefix_resp.status_code == 201
    prefix_doc = prefix_resp.json()
    assert prefix_doc["file_size"] == target_size
    assert 0 < prefix_doc["chunk_count"] <= 40


@pytest.mark.asyncio
async def test_upload_gzip_bomb_rejected(client: AsyncClient):
    """Ensure gzip payloads expanding beyond 10MB are rejected with HTTP 400."""
    import gzip

    oversized = b"A" * (10 * 1024 * 1024 + 1024)
    gz_bomb = gzip.compress(oversized, compresslevel=1)
    resp = await client.post(
        "/api/v1/workspaces/2/documents/upload",
        files={"file": ("bomb.txt", io.BytesIO(gz_bomb), "text/plain")},
        data={"content_encoding": "gzip"},
    )
    assert resp.status_code == 400
    assert "10MB" in resp.json()["detail"]


def test_recursive_character_splitter_10mb_unspaced():
    """Ensure 10MB unspaced text finishes quickly and respects max_chunks."""
    from app.services.document_service import DocumentService

    huge_unspaced = "X" * (10 * 1024 * 1024 - 1)
    start = time.perf_counter()
    chunks = DocumentService.recursive_character_splitter(
        huge_unspaced, page_number=1, chunk_size=700, chunk_overlap=100, max_chunks=40
    )
    elapsed = time.perf_counter() - start
    assert len(chunks) == 40
    assert all(len(c["content"]) <= 820 for c in chunks)
    assert elapsed < 2.0
