import asyncio
import logging
from contextlib import asynccontextmanager
from datetime import datetime, timedelta, timezone
from typing import Optional

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

try:
    from apscheduler.schedulers.asyncio import AsyncIOScheduler
    from apscheduler.triggers.interval import IntervalTrigger
except ImportError:  # Fallback if APScheduler is not installed in minimal local env
    AsyncIOScheduler = None  # type: ignore[assignment]
    IntervalTrigger = None  # type: ignore[assignment]

from app.api.routes import router
from app.core.config import get_settings
from app.db.database import SessionLocal, init_db
from app.services.publisher import run_due_schedules_tick

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
logger = logging.getLogger("athar.main")

settings = get_settings()
_SCHEDULER_INTERVAL_SEC = max(15, int(getattr(settings, "SCHEDULER_INTERVAL_SECONDS", 60) or 60))
_apscheduler: Optional["AsyncIOScheduler"] = None
_fallback_task: Optional[asyncio.Task] = None


async def scheduled_tick_job() -> None:
    try:
        with SessionLocal() as db:
            await run_due_schedules_tick(db)
    except asyncio.CancelledError:
        raise
    except Exception as exc:
        logger.exception("ATHAR ENGINE scheduled tick error: %s", exc)


async def fallback_scheduler_worker() -> None:
    logger.info("ATHAR ENGINE fallback asyncio worker started (interval=%ds)", _SCHEDULER_INTERVAL_SEC)
    await asyncio.sleep(5)
    while True:
        try:
            await scheduled_tick_job()
        except asyncio.CancelledError:
            logger.info("ATHAR ENGINE fallback asyncio worker stopped")
            raise
        await asyncio.sleep(_SCHEDULER_INTERVAL_SEC)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    global _apscheduler, _fallback_task
    init_db()

    if AsyncIOScheduler is not None and IntervalTrigger is not None:
        _apscheduler = AsyncIOScheduler(timezone="UTC")
        _apscheduler.add_job(
            scheduled_tick_job,
            trigger=IntervalTrigger(seconds=_SCHEDULER_INTERVAL_SEC),
            id="athar_auto_publish_tick",
            name="ATHAR ENGINE Auto-Publisher",
            max_instances=1,
            coalesce=True,
            misfire_grace_time=30,
            replace_existing=True,
            next_run_time=datetime.now(timezone.utc) + timedelta(seconds=5),
        )
        _apscheduler.start()
        logger.info("ATHAR ENGINE APScheduler started (interval=%ds)", _SCHEDULER_INTERVAL_SEC)
    else:
        _fallback_task = asyncio.create_task(fallback_scheduler_worker())

    try:
        yield
    finally:
        if _apscheduler is not None:
            _apscheduler.shutdown(wait=False)
            _apscheduler = None
            logger.info("ATHAR ENGINE APScheduler stopped")
        if _fallback_task is not None:
            _fallback_task.cancel()
            try:
                await _fallback_task
            except asyncio.CancelledError:
                pass
            _fallback_task = None


app = FastAPI(
    title=settings.APP_NAME,
    description="منصة نشر محتوى إيماني آلي متعدد المساحات كصدقة جارية",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/")
@app.get("/health")
def root_health():
    scheduler_active = bool(
        (_apscheduler is not None and _apscheduler.running)
        or (_fallback_task is not None and not _fallback_task.done())
    )
    return {
        "status": "ok",
        "service": settings.APP_NAME,
        "scheduler": "active" if scheduler_active else "idle",
        "interval_seconds": _SCHEDULER_INTERVAL_SEC,
    }


app.include_router(router)
