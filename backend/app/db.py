"""Database connection management with PyMongo and optional mongomock fallback."""

from typing import Any
import mongomock
from pymongo import ASCENDING, DESCENDING, MongoClient
from pymongo.database import Database

from .config import get_settings

_client: Any = None
_db: Database | None = None


def get_db() -> Database:
    """Return the configured MongoDB database (or mongomock in offline dev/tests)."""
    global _client, _db
    if _db is not None:
        return _db

    settings = get_settings()
    if settings.use_mock_db:
        _client = mongomock.MongoClient()
    else:
        _client = MongoClient(settings.mongodb_uri, serverSelectionTimeoutMS=5000)

    _db = _client[settings.mongodb_db]
    ensure_indexes(_db)
    return _db


def reset_db_for_tests() -> Database:
    """Reset the in-memory mock database for isolated unit/integration tests."""
    global _client, _db
    settings = get_settings()
    _client = mongomock.MongoClient()
    _db = _client[settings.mongodb_db]
    ensure_indexes(_db)
    return _db


def ensure_indexes(db: Database) -> None:
    """Create required collection indexes idempotently."""
    db.users.create_index([("email", ASCENDING)], unique=True)
    db.inspections.create_index([("owner_id", ASCENDING), ("updated_at", DESCENDING)])
    db.inspections.create_index([("id", ASCENDING)], unique=True)
    db.analysis_jobs.create_index([("id", ASCENDING)], unique=True)
    db.analysis_jobs.create_index([("inspection_id", ASCENDING), ("created_at", DESCENDING)])
    db.analysis_jobs.create_index(
        [("inspection_id", ASCENDING), ("idempotency_key", ASCENDING)],
        unique=True,
        partialFilterExpression={"idempotency_key": {"$type": "string"}},
    )
    db.inspection_revisions.create_index(
        [("inspection_id", ASCENDING), ("revision", ASCENDING)],
        unique=True,
    )
    db.audit_logs.create_index([("inspection_id", ASCENDING), ("created_at", DESCENDING)])
