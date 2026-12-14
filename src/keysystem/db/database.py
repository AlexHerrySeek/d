"""Database engine, session factory and health checks."""

from __future__ import annotations

from typing import Generator

from fastapi import Request
from sqlalchemy import text
from sqlalchemy.engine import Engine
from sqlalchemy.orm import Session, sessionmaker

from ..config import Settings
from .models import Base


def create_engine(settings: Settings) -> Engine:
    from sqlalchemy import create_engine as _create_engine

    connect_args: dict = {}
    engine = _create_engine(
        settings.database_url,
        pool_pre_ping=True,
        pool_size=settings.database_pool_size,
        max_overflow=settings.database_max_overflow,
        echo=settings.database_echo,
        future=True,
        connect_args=connect_args,
    )
    return engine


def create_session_factory(engine: Engine) -> sessionmaker[Session]:
    return sessionmaker(bind=engine, class_=Session, expire_on_commit=False, autoflush=False)


def get_session_factory(request: Request) -> sessionmaker[Session]:
    factory = getattr(request.app.state, "session_factory", None)
    if factory is None:  # pragma: no cover - defensive
        raise RuntimeError("database session factory is not configured")
    return factory


def get_db(request: Request) -> Generator[Session, None, None]:
    session = get_session_factory(request)()
    try:
        yield session
        session.commit()
    except Exception:
        session.rollback()
        raise
    finally:
        session.close()


def health_check(engine: Engine) -> bool:
    try:
        with engine.connect() as connection:
            connection.execute(text("SELECT 1"))
        return True
    except Exception:
        return False


def create_all_metadata(engine: Engine) -> None:
    """Used by integration tests and disposable local environments.

    Production schema changes are applied with Alembic, never implicitly at
    startup.
    """

    Base.metadata.create_all(engine)
