from typing import Any, List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response, status
from fastapi.responses import FileResponse
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.deps import get_db
from app.schemas.informatics.typst_note import TypstNotePublicListItem, TypstNotePublicResponse
from app.services.informatics.typst_note_state import extract_typst_toc
from app.services.informatics.typst_notes import (
    get_active_source_path_map,
    get_cached_note_pdf_source,
    get_note,
    list_published_notes,
)
from app.services.informatics.typst_pdf_ready import (
    get_cached_notes_pdf_ready_map,
    has_cached_note_pdf,
)

router = APIRouter(prefix="/public/informatics/typst-notes")

NO_CACHE_HEADERS = {
    "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0",
    "Pragma": "no-cache",
    "Expires": "0",
}


def _resolve_note_toc(note: Any) -> list:
    if isinstance(getattr(note, "toc", None), list) and note.toc:
        return list(note.toc)
    files = getattr(note, "files", None)
    entry_path = getattr(note, "entry_path", None) or "main.typ"
    entry_source = files.get(entry_path) if isinstance(files, dict) else None
    source_text = str(entry_source or getattr(note, "content_typst", "") or "")
    return extract_typst_toc(source_text)


def _etag_matches(if_none_match: Optional[str], etag: str) -> bool:
    if not if_none_match:
        return False
    target = etag.strip().strip('"')
    for part in if_none_match.split(","):
        token = part.strip()
        if token == "*":
            return True
        if token.startswith("W/"):
            token = token[2:].strip()
        if token.strip('"') == target:
            return True
    return False


@router.get("", response_model=List[TypstNotePublicListItem])
async def public_list_notes(
    skip: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=500),
    search: Optional[str] = None,
    category: Optional[str] = None,
    db: AsyncSession = Depends(get_db),
    response: Response = None,
):
    if response is not None:
        response.headers.update(NO_CACHE_HEADERS)
    notes = await list_published_notes(
        db=db, skip=skip, limit=limit, search=search, category=category,
    )
    note_ids = [int(n.id) for n in notes if n.id is not None]
    source_path_map = await get_active_source_path_map(db, note_ids)
    ready_map = await get_cached_notes_pdf_ready_map(db, notes)
    return [
        TypstNotePublicListItem(
            id=n.id,
            title=n.title,
            summary=n.summary or "",
            category_path=n.category_path or "",
            source_path=source_path_map.get(int(n.id), ""),
            updated_at=n.updated_at,
            compiled_at=n.compiled_at,
            pdf_ready=ready_map.get(int(n.id), False),
        )
        for n in notes
    ]


@router.get("/{note_id}", response_model=TypstNotePublicResponse)
async def public_get_note(
    note_id: int,
    db: AsyncSession = Depends(get_db),
    response: Response = None,
):
    if response is not None:
        response.headers.update(NO_CACHE_HEADERS)
    note = await get_note(db=db, note_id=note_id)
    if not note or not note.published:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="内容不存在")
    pdf_ready = await has_cached_note_pdf(db, note)
    return TypstNotePublicResponse(
        id=note.id,
        title=note.title,
        summary=note.summary or "",
        category_path=getattr(note, "category_path", None) or "",
        toc=_resolve_note_toc(note),
        updated_at=note.updated_at,
        compiled_at=note.compiled_at,
        pdf_ready=pdf_ready,
    )


@router.get("/{note_id}/pdf")
async def public_stream_pdf(
    note_id: int,
    request: Request,
    db: AsyncSession = Depends(get_db),
):
    note = await get_note(db=db, note_id=note_id)
    if not note or not note.published:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="内容不存在")

    # 仅返回已编译 PDF 缓存，不触发在线编译或源码泄露
    source = await get_cached_note_pdf_source(db, note)
    if source is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="PDF 暂未生成，请联系管理员编译",
        )
    disk_path, pdf_bytes, etag = source
    headers = {
        "Cache-Control": "public, no-cache, must-revalidate",
        "ETag": etag,
        "Content-Disposition": f'inline; filename="typst-note-{note.id}.pdf"',
        "X-Content-Type-Options": "nosniff",
    }
    if _etag_matches(request.headers.get("if-none-match"), etag):
        return Response(status_code=status.HTTP_304_NOT_MODIFIED, headers=headers)
    if disk_path:
        return FileResponse(path=disk_path, media_type="application/pdf", headers=headers)
    return Response(
        content=pdf_bytes or b"",
        media_type="application/pdf",
        headers=headers,
    )
