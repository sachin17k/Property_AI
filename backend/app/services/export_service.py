"""Matching JSON and multipage ReportLab PDF export with draft watermark and redaction."""

import io
import json
from typing import Any, Callable
from xml.sax.saxutils import escape

from reportlab.lib import colors
from reportlab.lib.pagesizes import letter
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import inch
from reportlab.platypus import Image as RLImage
from reportlab.platypus import PageBreak, Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

from ..models import InspectionRecord, InspectionStatus, LEGAL_DISCLAIMER


def build_json_export(
    inspection: InspectionRecord,
    *,
    redact_address: bool = False,
    redact_personal: bool = False,
) -> dict[str, Any]:
    """Build a deterministic JSON export matching the PDF revision."""
    source = inspection.frozen_snapshot if inspection.frozen_snapshot else inspection.model_dump()
    payload = json.loads(json.dumps(source))
    redacted = redact_address or redact_personal
    if redacted:
        if "property" in payload:
            payload["property"] = {
                **payload["property"],
                "address": "[REDACTED]",
                "assessor": "[REDACTED]" if redact_personal else payload["property"].get("assessor", ""),
                "notes": "" if redact_personal else payload["property"].get("notes", ""),
            }
        if "location" in payload:
            payload["location"] = {
                **payload["location"],
                "formatted_address": "[REDACTED]",
                "lat": None,
                "lng": None,
                "amenities": [] if redact_personal else payload["location"].get("amenities", []),
            }
        if redact_personal:
            for comp in payload.get("components", []):
                comp["reviewer_notes"] = ""
                for defect in comp.get("defects", []):
                    defect["reviewer_notes"] = ""
            if payload.get("approval"):
                payload["approval"] = {**payload["approval"], "approved_by": "[REDACTED]"}
    payload["disclaimer"] = LEGAL_DISCLAIMER
    payload["export_redacted"] = redacted
    payload["export_redaction_scope"] = (
        "address_and_personal" if redact_personal else ("address" if redact_address else "none")
    )
    return payload


def _draw_watermark_and_footer(canvas: Any, doc: Any, is_draft: bool, inspection_id: str, revision: int) -> None:
    canvas.saveState()
    if is_draft:
        canvas.setFont("Helvetica-Bold", 46)
        canvas.setFillColorRGB(0.86, 0.15, 0.15, alpha=0.14)
        canvas.translate(306, 396)
        canvas.rotate(42)
        canvas.drawCentredString(0, 0, "DRAFT - NOT APPROVED")
        canvas.restoreState()
        canvas.saveState()

    canvas.setFont("Helvetica", 8)
    canvas.setFillColor(colors.HexColor("#64748B"))
    canvas.drawString(0.65 * inch, 0.42 * inch, LEGAL_DISCLAIMER)
    canvas.drawRightString(
        7.85 * inch,
        0.42 * inch,
        f"{inspection_id} | Rev {revision} | Page {doc.page}",
    )
    canvas.restoreState()


def build_pdf_export(
    inspection: InspectionRecord,
    *,
    media_loader: Callable[[str], bytes],
    redact_address: bool = False,
    redact_personal: bool = False,
) -> bytes:
    """Render a multipage PDF inspection report with ReportLab."""
    snapshot = InspectionRecord.model_validate(
        inspection.frozen_snapshot if inspection.frozen_snapshot else inspection.model_dump()
    )
    redacted = redact_address or redact_personal
    is_draft = snapshot.status != InspectionStatus.APPROVED

    buf = io.BytesIO()
    doc = SimpleDocTemplate(
        buf,
        pagesize=letter,
        leftMargin=0.65 * inch,
        rightMargin=0.65 * inch,
        topMargin=0.65 * inch,
        bottomMargin=0.72 * inch,
        title=f"Property AI Report - {snapshot.property.name}",
    )

    styles = getSampleStyleSheet()
    h1 = ParagraphStyle("H1", parent=styles["Heading1"], fontSize=18, textColor=colors.HexColor("#0F172A"), spaceAfter=6)
    h2 = ParagraphStyle("H2", parent=styles["Heading2"], fontSize=13, textColor=colors.HexColor("#0F172A"), spaceBefore=12, spaceAfter=6)
    body = ParagraphStyle("Body", parent=styles["Normal"], fontSize=9.5, leading=13, textColor=colors.HexColor("#1E293B"))
    muted = ParagraphStyle("Muted", parent=styles["Normal"], fontSize=8.5, leading=11, textColor=colors.HexColor("#64748B"))

    story: list[Any] = []
    story.append(Paragraph(f"Property Condition Assessment: {escape(snapshot.property.name)}", h1))
    status_label = "APPROVED SNAPSHOT" if not is_draft else f"DRAFT ({snapshot.status.value.upper()})"
    demo_tag = " | OFFLINE DEMO FIXTURE" if snapshot.is_demo else ""
    story.append(Paragraph(f"Status: {status_label} | Revision: {snapshot.revision} | ID: {snapshot.id}{demo_tag}", muted))
    story.append(Spacer(1, 8))

    # Disclaimer box
    disclaimer_tbl = Table([[Paragraph(f"<b>Notice:</b> {LEGAL_DISCLAIMER}", body)]], colWidths=[7.2 * inch])
    disclaimer_tbl.setStyle(
        TableStyle([
            ("BACKGROUND", (0, 0), (-1, -1), colors.HexColor("#EFF6FF")),
            ("BOX", (0, 0), (-1, -1), 0.75, colors.HexColor("#2563EB")),
            ("TOPPADDING", (0, 0), (-1, -1), 6),
            ("BOTTOMPADDING", (0, 0), (-1, -1), 6),
            ("LEFTPADDING", (0, 0), (-1, -1), 8),
            ("RIGHTPADDING", (0, 0), (-1, -1), 8),
        ])
    )
    story.append(disclaimer_tbl)
    story.append(Spacer(1, 10))

    # Metadata & Location
    addr = "[REDACTED]" if redacted else (snapshot.property.address or "Not provided")
    coords = "[REDACTED]" if redacted else (
        f"{snapshot.location.lat:.5f}, {snapshot.location.lng:.5f}"
        if snapshot.location.lat is not None and snapshot.location.lng is not None
        else "Not set"
    )
    assessor = "[REDACTED]" if redact_personal else (snapshot.property.assessor or "Unassigned")
    meta_rows = [
        ["Property Type", snapshot.property.property_type, "Inspection Date", snapshot.property.inspection_date or snapshot.created_at[:10]],
        ["Assessor", assessor, "Address", addr],
        ["Coordinates", coords, "Location Verified", "Yes" if snapshot.location.verified else "No (Unverified)"],
        ["Elevation", f"{snapshot.location.elevation_m} m" if snapshot.location.elevation_m is not None else f"N/A ({snapshot.location.elevation_status})", "AI Model", snapshot.ai_model or "None"],
    ]
    meta_tbl = Table(meta_rows, colWidths=[1.35 * inch, 2.25 * inch, 1.35 * inch, 2.25 * inch])
    meta_tbl.setStyle(
        TableStyle([
            ("BACKGROUND", (0, 0), (0, -1), colors.HexColor("#F8FAFC")),
            ("BACKGROUND", (2, 0), (2, -1), colors.HexColor("#F8FAFC")),
            ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#E2E8F0")),
            ("FONTNAME", (0, 0), (0, -1), "Helvetica-Bold"),
            ("FONTNAME", (2, 0), (2, -1), "Helvetica-Bold"),
            ("FONTSIZE", (0, 0), (-1, -1), 8.5),
            ("VALIGN", (0, 0), (-1, -1), "TOP"),
            ("TOPPADDING", (0, 0), (-1, -1), 4),
            ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
        ])
    )
    story.append(meta_tbl)

    if snapshot.property.notes and not redact_personal:
        story.append(Spacer(1, 6))
        story.append(Paragraph(f"<b>Assessor Notes:</b> {escape(snapshot.property.notes)}", body))

    # 32-Component Summary Table
    story.append(Paragraph("32-Component Condition Summary", h2))
    comp_rows = [["Category", "Component", "Rating", "Status", "Defects", "Evidence"]]
    for comp in snapshot.components:
        comp_rows.append([
            comp.category.value,
            comp.label,
            comp.rating.value,
            comp.status.value.title(),
            str(len(comp.defects)),
            ", ".join(comp.evidence_ids) if comp.evidence_ids else "-",
        ])
    comp_tbl = Table(comp_rows, colWidths=[1.5 * inch, 1.75 * inch, 1.0 * inch, 0.85 * inch, 0.6 * inch, 1.5 * inch], repeatRows=1)
    comp_tbl.setStyle(
        TableStyle([
            ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#0F172A")),
            ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
            ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
            ("FONTSIZE", (0, 0), (-1, -1), 8),
            ("GRID", (0, 0), (-1, -1), 0.4, colors.HexColor("#E2E8F0")),
            ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#F8FAFC")]),
            ("TOPPADDING", (0, 0), (-1, -1), 3.5),
            ("BOTTOMPADDING", (0, 0), (-1, -1), 3.5),
        ])
    )
    story.append(comp_tbl)

    # Defect Register
    story.append(PageBreak())
    story.append(Paragraph("Defect Register & Reviewer Notes", h2))
    defect_count = 0
    for comp in snapshot.components:
        if not comp.defects and not comp.reviewer_notes:
            continue
        story.append(Paragraph(f"<b>{comp.label}</b> ({comp.category.value}) - Rating: {comp.rating.value}", body))
        if comp.reviewer_notes and not redact_personal:
            story.append(Paragraph(f"Reviewer Note: {escape(comp.reviewer_notes)}", muted))
        for d in comp.defects:
            defect_count += 1
            story.append(
                Paragraph(
                    f"- <b>[{d.severity.value.upper()} / {d.urgency.value}] {escape(d.title)}</b> ({d.status.value})<br/>"
                    f"Observation: {escape(d.observation)}<br/>"
                    f"Next Action: {escape(d.next_action or 'Verify on site')} | Evidence: {escape(', '.join(d.evidence_ids) or 'None')} | Provenance: {d.provenance.value}",
                    body,
                )
            )
        story.append(Spacer(1, 6))
    if defect_count == 0:
        story.append(Paragraph("No defects recorded in this revision.", muted))

    # Evidence Thumbnails
    story.append(Paragraph("Evidence Photo Reference", h2))
    for p in snapshot.photos:
        try:
            thumb_bytes = media_loader(p.thumb_key)
            rl_img = RLImage(io.BytesIO(thumb_bytes), width=2.1 * inch, height=1.55 * inch, kind="proportional")
        except Exception:
            rl_img = Paragraph("[Thumbnail unavailable]", muted)
        info = Paragraph(
            f"<b>{escape(p.photo_id)}</b> ({escape(p.category)})<br/>"
            f"File: {escape(p.filename)}<br/>"
            f"Caption: {escape(p.caption or 'None')}<br/>"
            f"EXIF Stripped: {'Yes' if p.exif_stripped else 'No'} | Redacted: {'Yes' if p.redacted else 'No'}",
            body,
        )
        row_tbl = Table([[rl_img, info]], colWidths=[2.3 * inch, 4.9 * inch])
        row_tbl.setStyle(
            TableStyle([
                ("BOX", (0, 0), (-1, -1), 0.5, colors.HexColor("#E2E8F0")),
                ("VALIGN", (0, 0), (-1, -1), "TOP"),
                ("TOPPADDING", (0, 0), (-1, -1), 6),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 6),
                ("LEFTPADDING", (0, 0), (-1, -1), 6),
            ])
        )
        story.append(row_tbl)
        story.append(Spacer(1, 6))

    # Approval & Limitations
    story.append(Paragraph("Approval & Limitations", h2))
    if snapshot.approval:
        approved_by = "[REDACTED]" if redact_personal else snapshot.approval.approved_by
        story.append(
            Paragraph(
                f"Approved by <b>{approved_by}</b> at {snapshot.approval.approved_at}.<br/>"
                f"Limitations: {escape(snapshot.approval.limitations or 'Visual assessment of provided photos only.')}",
                body,
            )
        )
    else:
        story.append(Paragraph("This revision has not yet been approved by a human reviewer.", muted))

    doc.build(
        story,
        onFirstPage=lambda c, d: _draw_watermark_and_footer(c, d, is_draft, snapshot.id, snapshot.revision),
        onLaterPages=lambda c, d: _draw_watermark_and_footer(c, d, is_draft, snapshot.id, snapshot.revision),
    )
    return buf.getvalue()
