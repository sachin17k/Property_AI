"""Media validation, EXIF stripping, rotation, redaction, and private storage."""

import hashlib
import io
import uuid
from pathlib import Path
from typing import Iterable

from fastapi import HTTPException, status
from PIL import Image, ImageDraw, ImageFilter, ImageOps, UnidentifiedImageError

from ..config import get_settings
from ..models import PhotoRecord, RedactionBox, utc_now_iso

ALLOWED_FORMATS = {
    "JPEG": ("image/jpeg", "jpg"),
    "PNG": ("image/png", "png"),
    "WEBP": ("image/webp", "webp"),
}


def _ensure_dir(path: Path) -> None:
    path.mkdir(parents=True, exist_ok=True)


def _s3_client():
    import boto3

    settings = get_settings()
    kwargs = {"region_name": settings.s3_region} if settings.s3_region else {}
    return boto3.client("s3", **kwargs)


def save_bytes(key: str, data: bytes) -> None:
    settings = get_settings()
    if settings.s3_bucket:
        _s3_client().put_object(Bucket=settings.s3_bucket, Key=key, Body=data)
        return
    target = settings.media_path / key
    _ensure_dir(target.parent)
    target.write_bytes(data)


def load_bytes(key: str) -> bytes:
    settings = get_settings()
    if settings.s3_bucket:
        obj = _s3_client().get_object(Bucket=settings.s3_bucket, Key=key)
        return obj["Body"].read()
    target = (settings.media_path / key).resolve()
    if settings.media_path not in target.parents or not target.exists():
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Media file not found.")
    return target.read_bytes()


def delete_photo_media(photo: PhotoRecord) -> None:
    """Delete a single photo's private objects while keeping the inspection intact."""
    settings = get_settings()
    keys = [photo.storage_key, photo.thumb_key]
    if settings.s3_bucket:
        _s3_client().delete_objects(
            Bucket=settings.s3_bucket,
            Delete={"Objects": [{"Key": key} for key in keys]},
        )
        return
    for key in keys:
        target = (settings.media_path / key).resolve()
        if settings.media_path in target.parents and target.exists() and target.is_file():
            target.unlink()


def delete_inspection_media(inspection_id: str) -> None:
    settings = get_settings()
    if settings.s3_bucket:
        s3 = _s3_client()
        prefix = f"inspections/{inspection_id}/"
        paginator = s3.get_paginator("list_objects_v2")
        for page in paginator.paginate(Bucket=settings.s3_bucket, Prefix=prefix):
            objs = [{"Key": o["Key"]} for o in page.get("Contents", [])]
            if objs:
                s3.delete_objects(Bucket=settings.s3_bucket, Delete={"Objects": objs})
        return
    folder = (settings.media_path / "inspections" / inspection_id).resolve()
    if settings.media_path in folder.parents and folder.exists():
        for p in sorted(folder.rglob("*"), reverse=True):
            if p.is_file():
                p.unlink()
            elif p.is_dir():
                p.rmdir()
        if folder.exists():
            folder.rmdir()


def _encode_image(img: Image.Image, fmt: str) -> bytes:
    buf = io.BytesIO()
    if fmt == "JPEG":
        if img.mode in ("RGBA", "P", "LA"):
            img = img.convert("RGB")
        img.save(buf, format="JPEG", quality=88, optimize=True)
    elif fmt == "PNG":
        img.save(buf, format="PNG", optimize=True)
    elif fmt == "WEBP":
        img.save(buf, format="WEBP", quality=86)
    else:
        img.convert("RGB").save(buf, format="JPEG", quality=88)
    return buf.getvalue()


def _make_thumbnail(img: Image.Image) -> bytes:
    thumb = img.copy()
    thumb.thumbnail((480, 360), Image.Resampling.LANCZOS)
    if thumb.mode in ("RGBA", "P", "LA"):
        thumb = thumb.convert("RGB")
    buf = io.BytesIO()
    thumb.save(buf, format="JPEG", quality=80, optimize=True)
    return buf.getvalue()


def validate_and_process_upload(
    *,
    inspection_id: str,
    filename: str,
    raw_bytes: bytes,
    category: str,
    caption: str,
    existing_hashes: Iterable[str],
    existing_count: int,
) -> PhotoRecord:
    """Validate decoded image, strip EXIF, auto-orient, generate thumbnail, and store privately."""
    settings = get_settings()

    if existing_count >= settings.max_photos_per_inspection:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Maximum {settings.max_photos_per_inspection} photos allowed per inspection.",
        )

    if len(raw_bytes) == 0:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Uploaded file is empty.")

    if len(raw_bytes) > settings.max_photo_bytes:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail=f"File '{filename}' exceeds {settings.max_photo_size_mb} MB limit.",
        )

    try:
        with Image.open(io.BytesIO(raw_bytes)) as probe:
            probe.verify()
        with Image.open(io.BytesIO(raw_bytes)) as img:
            fmt = (img.format or "").upper()
            if fmt not in ALLOWED_FORMATS:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=f"Unsupported image format '{fmt or 'unknown'}'. Use JPEG, PNG, or WebP.",
                )
            width, height = img.size
            if width * height > settings.max_photo_pixels:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=f"Image '{filename}' exceeds {settings.max_photo_pixels:,} pixel limit.",
                )
            # Auto-orient from EXIF, then drop all EXIF metadata by re-encoding
            clean_img = ImageOps.exif_transpose(img)
            if clean_img is None:
                clean_img = img
            clean_img = clean_img.copy()
    except HTTPException:
        raise
    except (UnidentifiedImageError, OSError, ValueError) as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"File '{filename}' is not a valid image: {exc}",
        ) from exc

    sanitized_bytes = _encode_image(clean_img, fmt)
    sha256 = hashlib.sha256(sanitized_bytes).hexdigest()
    if sha256 in set(existing_hashes):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Duplicate photo detected for '{filename}'.",
        )

    thumb_bytes = _make_thumbnail(clean_img)
    mime_type, ext = ALLOWED_FORMATS[fmt]
    photo_id = f"pho_{uuid.uuid4().hex[:12]}"
    storage_key = f"inspections/{inspection_id}/{photo_id}.{ext}"
    thumb_key = f"inspections/{inspection_id}/{photo_id}_thumb.jpg"

    save_bytes(storage_key, sanitized_bytes)
    save_bytes(thumb_key, thumb_bytes)

    return PhotoRecord(
        photo_id=photo_id,
        filename=filename[:160],
        mime_type=mime_type,
        category=category,
        caption=caption[:300],
        order_index=existing_count,
        width=clean_img.width,
        height=clean_img.height,
        size_bytes=len(sanitized_bytes),
        sha256=sha256,
        rotation_applied=0,
        redacted=False,
        exif_stripped=True,
        storage_key=storage_key,
        thumb_key=thumb_key,
    )


def rotate_stored_photo(photo: PhotoRecord, degrees: int) -> PhotoRecord:
    """Rotate stored image by 90, 180, or 270 degrees clockwise while preserving photo_id."""
    if degrees not in (90, 180, 270):
        raise HTTPException(status_code=400, detail="Rotation must be 90, 180, or 270 degrees.")

    raw = load_bytes(photo.storage_key)
    with Image.open(io.BytesIO(raw)) as img:
        fmt = (img.format or "JPEG").upper()
        # Pillow rotate is counter-clockwise, so negate for clockwise rotation
        rotated = img.rotate(-degrees, expand=True)

    new_bytes = _encode_image(rotated, fmt)
    new_thumb = _make_thumbnail(rotated)
    save_bytes(photo.storage_key, new_bytes)
    save_bytes(photo.thumb_key, new_thumb)

    return photo.model_copy(
        update={
            "width": rotated.width,
            "height": rotated.height,
            "size_bytes": len(new_bytes),
            "sha256": hashlib.sha256(new_bytes).hexdigest(),
            "rotation_applied": (photo.rotation_applied + degrees) % 360,
            "updated_at": utc_now_iso(),
        }
    )


def redact_stored_photo(photo: PhotoRecord, boxes: list[RedactionBox]) -> PhotoRecord:
    """Apply permanent pixelation/blur redaction boxes to stored image and thumbnail."""
    if not boxes:
        raise HTTPException(status_code=400, detail="Provide at least one redaction region.")

    raw = load_bytes(photo.storage_key)
    with Image.open(io.BytesIO(raw)) as img:
        fmt = (img.format or "JPEG").upper()
        work = img.convert("RGB").copy()
        w, h = work.size
        draw = ImageDraw.Draw(work)
        for box in boxes:
            x0 = max(0, int(box.x * w))
            y0 = max(0, int(box.y * h))
            x1 = min(w, int((box.x + box.width) * w))
            y1 = min(h, int((box.y + box.height) * h))
            if x1 <= x0 or y1 <= y0:
                continue
            region = work.crop((x0, y0, x1, y1)).filter(ImageFilter.GaussianBlur(radius=18))
            work.paste(region, (x0, y0))
            draw.rectangle([x0, y0, x1, y1], outline=(15, 23, 42), width=2)

    new_bytes = _encode_image(work, fmt)
    new_thumb = _make_thumbnail(work)
    save_bytes(photo.storage_key, new_bytes)
    save_bytes(photo.thumb_key, new_thumb)

    return photo.model_copy(
        update={
            "size_bytes": len(new_bytes),
            "sha256": hashlib.sha256(new_bytes).hexdigest(),
            "redacted": True,
            "redaction_boxes": [*photo.redaction_boxes, *boxes],
            "updated_at": utc_now_iso(),
        }
    )
