"""Regression tests covering backend requirements for Bug!A2:E18."""

import io
import uuid
import pypdf
import pytest
from httpx import AsyncClient


def _build_blank_pdf(num_pages: int) -> bytes:
    """Builds an in-memory PDF with the requested number of blank pages."""
    writer = pypdf.PdfWriter()
    for _ in range(num_pages):
        writer.add_blank_page(width=72, height=72)
    buf = io.BytesIO()
    writer.write(buf)
    return buf.getvalue()


@pytest.mark.asyncio
async def test_workspace_create_and_refetch_persists(client: AsyncClient):
    """POST /api/v1/workspaces persists and appears in subsequent GET /api/v1/workspaces."""
    slug = f"bugfix-ws-{uuid.uuid4().hex[:8]}"
    payload = {
        "slug": slug,
        "name": "Không gian Kiểm thử A2",
        "industry": "Phần mềm SaaS",
        "persona_name": "Trợ lý Kiểm thử",
        "tone_of_voice": "Rõ ràng, chuyên nghiệp.",
        "business_rules": "Chỉ trả lời từ tài liệu đã xuất bản.",
    }

    create_resp = await client.post("/api/v1/workspaces", json=payload)
    assert create_resp.status_code == 201
    created = create_resp.json()
    assert created["slug"] == slug
    assert created["name"] == payload["name"]

    list_resp = await client.get("/api/v1/workspaces")
    assert list_resp.status_code == 200
    workspaces = list_resp.json()
    matched = [ws for ws in workspaces if ws["id"] == created["id"]]
    assert len(matched) == 1
    assert matched[0]["slug"] == slug
    assert matched[0]["name"] == payload["name"]


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "field,value",
    [
        ("name", "   "),
        ("slug", "   "),
    ],
)
async def test_workspace_create_rejects_whitespace_only_fields(
    client: AsyncClient, field: str, value: str
):
    """POST /api/v1/workspaces rejects whitespace-only name or slug with HTTP 422."""
    payload = {
        "slug": f"ws-valid-{uuid.uuid4().hex[:8]}",
        "name": "Workspace Hợp lệ",
        "industry": "Thương mại điện tử",
        "persona_name": "Trợ lý CSKH",
        "tone_of_voice": "Thân thiện, ngắn gọn.",
        "business_rules": "",
    }
    payload[field] = value

    resp = await client.post("/api/v1/workspaces", json=payload)
    assert resp.status_code == 422


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "field,value",
    [
        ("name", "   "),
        ("industry", "   "),
        ("persona_name", "   "),
        ("tone_of_voice", "   "),
    ],
)
async def test_workspace_update_rejects_whitespace_only_fields(
    client: AsyncClient, field: str, value: str
):
    """PUT /api/v1/workspaces/{id} rejects whitespace-only values when fields are provided."""
    resp = await client.put("/api/v1/workspaces/1", json={field: value})
    assert resp.status_code == 422


@pytest.mark.asyncio
async def test_document_upload_rejects_invalid_formats_and_limits(client: AsyncClient):
    """Upload rejects .png, .docx, TXT > 10MB, and 16-page PDF with HTTP 400."""
    cases = [
        ("image.png", b"\x89PNG\r\n\x1a\nfake", "image/png"),
        ("report.docx", b"PK\x03\x04fake-docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"),
        ("oversized.txt", b"a" * (10 * 1024 * 1024 + 1), "text/plain"),
        ("sixteen_pages.pdf", _build_blank_pdf(16), "application/pdf"),
    ]

    for filename, content, mime_type in cases:
        resp = await client.post(
            "/api/v1/workspaces/1/documents/upload",
            files={"file": (filename, io.BytesIO(content), mime_type)},
        )
        assert resp.status_code == 400, f"Expected 400 for {filename}, got {resp.status_code}: {resp.text}"


@pytest.mark.asyncio
async def test_valid_txt_upload_persists_matching_chunks(client: AsyncClient):
    """Valid TXT upload stores chunks matching chunk_count and preserving content marker."""
    marker = f"BUGFIX_MARKER_{uuid.uuid4().hex[:10]}"
    text = (
        f"TÀI LIỆU KIỂM THỬ {marker}\n\n"
        "Mục 1: Chính sách bảo hành tiêu chuẩn áp dụng trong 12 tháng kể từ ngày mua hàng. "
        "Khách hàng cần cung cấp mã đơn hàng hoặc hóa đơn điện tử khi yêu cầu hỗ trợ.\n\n"
        "Mục 2: Thời gian phản hồi yêu cầu kỹ thuật tối đa là 4 giờ làm việc đối với gói ưu tiên."
    )

    upload_resp = await client.post(
        "/api/v1/workspaces/1/documents/upload",
        files={"file": ("bugfix_valid.txt", io.BytesIO(text.encode("utf-8")), "text/plain")},
    )
    assert upload_resp.status_code == 201
    doc = upload_resp.json()
    assert doc["chunk_count"] > 0

    chunks_resp = await client.get(f"/api/v1/documents/{doc['id']}/chunks")
    assert chunks_resp.status_code == 200
    chunks = chunks_resp.json()
    assert len(chunks) == doc["chunk_count"]
    assert any(marker in c["content"] for c in chunks)


@pytest.mark.asyncio
async def test_document_verify_returns_items_and_three_step_trace(client: AsyncClient):
    """POST /api/v1/documents/{id}/verify returns 200 with items, 3-step agent_trace, and updates doc status."""
    text = (
        "QUY TRÌNH HỖ TRỢ KHÁCH HÀNG VIP\n\n"
        "1. Khách hàng VIP được ưu tiên xử lý phiếu hỗ trợ trong vòng 2 giờ làm việc.\n\n"
        "2. Mọi yêu cầu hoàn tiền trên 5.000.000 VNĐ cần được trưởng bộ phận phê duyệt."
    )
    upload_resp = await client.post(
        "/api/v1/workspaces/1/documents/upload",
        files={"file": ("vip_policy.txt", io.BytesIO(text.encode("utf-8")), "text/plain")},
    )
    assert upload_resp.status_code == 201
    doc = upload_resp.json()
    doc_id = doc["id"]
    assert doc["status"] == "pending"

    verify_resp = await client.post(f"/api/v1/documents/{doc_id}/verify")
    assert verify_resp.status_code == 200
    report = verify_resp.json()
    assert report["document_id"] == doc_id
    assert report["status"] in {"passed", "warning", "failed"}
    assert len(report["items"]) > 0
    assert len(report["agent_trace"]) == 3
    assert [step["step_order"] for step in report["agent_trace"]] == [1, 2, 3]
    assert [step["agent"] for step in report["agent_trace"]] == [
        "SyntheticQAExamAgent",
        "SandboxRAGAgent",
        "FaithfulnessJudgeAgent",
    ]

    # Confirm document status updated in workspace document listing
    docs_resp = await client.get("/api/v1/workspaces/1/documents")
    assert docs_resp.status_code == 200
    updated_doc = next(d for d in docs_resp.json() if d["id"] == doc_id)
    assert updated_doc["status"] in {"verified", "failed"}

    # Confirm GET verification-report also returns valid 3-step agent_trace
    get_report_resp = await client.get(f"/api/v1/documents/{doc_id}/verification-report")
    assert get_report_resp.status_code == 200
    fetched_report = get_report_resp.json()
    assert fetched_report["id"] == report["id"]
    assert len(fetched_report["agent_trace"]) == 3


@pytest.mark.asyncio
async def test_ticket_patch_status_and_draft_persist(client: AsyncClient):
    """PATCH /api/v1/tickets/{id} persists open -> in_progress -> resolved with edited ai_draft_reply."""
    subject_marker = f"Kiểm thử cập nhật phiếu {uuid.uuid4().hex[:8]}"
    create_resp = await client.post(
        "/api/v1/tickets",
        json={
            "workspace_id": 1,
            "customer_name": "Trần Thị Minh",
            "customer_email": "minh.tran@example.com",
            "category": "Billing",
            "priority": "High",
            "subject": subject_marker,
            "description": "Tôi gặp sự cố khi thanh toán gia hạn gói doanh nghiệp tháng này.",
        },
    )
    assert create_resp.status_code == 201
    created = create_resp.json()
    ticket_id = created["id"]
    assert created["status"] == "open"

    # Transition: open -> in_progress
    patch_in_progress = await client.patch(
        f"/api/v1/tickets/{ticket_id}",
        json={"status": "in_progress"},
    )
    assert patch_in_progress.status_code == 200
    assert patch_in_progress.json()["status"] == "in_progress"

    get_mid = await client.get(f"/api/v1/tickets/{ticket_id}")
    assert get_mid.status_code == 200
    assert get_mid.json()["status"] == "in_progress"

    list_mid = await client.get("/api/v1/tickets", params={"search": subject_marker})
    assert list_mid.status_code == 200
    assert any(t["id"] == ticket_id and t["status"] == "in_progress" for t in list_mid.json())

    # Transition: in_progress -> resolved with edited ai_draft_reply
    edited_reply = f"Chào chị Minh, bộ phận thanh toán đã xác nhận giao dịch ({subject_marker})."
    patch_resolved = await client.patch(
        f"/api/v1/tickets/{ticket_id}",
        json={"status": "resolved", "ai_draft_reply": edited_reply},
    )
    assert patch_resolved.status_code == 200
    assert patch_resolved.json()["status"] == "resolved"
    assert patch_resolved.json()["ai_draft_reply"] == edited_reply

    get_final = await client.get(f"/api/v1/tickets/{ticket_id}")
    assert get_final.status_code == 200
    assert get_final.json()["status"] == "resolved"
    assert get_final.json()["ai_draft_reply"] == edited_reply

    list_final = await client.get("/api/v1/tickets", params={"search": subject_marker})
    assert list_final.status_code == 200
    matched = [t for t in list_final.json() if t["id"] == ticket_id]
    assert len(matched) == 1
    assert matched[0]["status"] == "resolved"
    assert matched[0]["ai_draft_reply"] == edited_reply


@pytest.mark.asyncio
async def test_workspace_out_of_range_int32_ids_return_404(client: AsyncClient):
    """Oversized workspace IDs outside PostgreSQL INT4 bounds return HTTP 404 instead of 500."""
    oversized_ws_id = 1798646119201

    get_resp = await client.get(f"/api/v1/workspaces/{oversized_ws_id}")
    assert get_resp.status_code == 404

    put_resp = await client.put(
        f"/api/v1/workspaces/{oversized_ws_id}",
        json={"name": "Workspace Out Of Range"},
    )
    assert put_resp.status_code == 404

    list_docs_resp = await client.get(f"/api/v1/workspaces/{oversized_ws_id}/documents")
    assert list_docs_resp.status_code == 404

    upload_resp = await client.post(
        f"/api/v1/workspaces/{oversized_ws_id}/documents/upload",
        files={"file": ("probe.txt", io.BytesIO(b"test content"), "text/plain")},
    )
    assert upload_resp.status_code == 404


@pytest.mark.asyncio
async def test_document_out_of_range_int32_ids_return_404(client: AsyncClient):
    """Oversized document IDs outside PostgreSQL INT4 bounds return HTTP 404 instead of 500."""
    oversized_doc_id = 1798646146322

    chunks_resp = await client.get(f"/api/v1/documents/{oversized_doc_id}/chunks")
    assert chunks_resp.status_code == 404

    verify_resp = await client.post(f"/api/v1/documents/{oversized_doc_id}/verify")
    assert verify_resp.status_code == 404

    report_resp = await client.get(f"/api/v1/documents/{oversized_doc_id}/verification-report")
    assert report_resp.status_code == 404

    publish_resp = await client.post(f"/api/v1/documents/{oversized_doc_id}/publish")
    assert publish_resp.status_code == 404

    delete_resp = await client.delete(f"/api/v1/documents/{oversized_doc_id}")
    assert delete_resp.status_code == 404
