import asyncio
import base64
import logging
from datetime import datetime, timedelta, timezone
from typing import Dict, Optional, Set, Tuple
from zoneinfo import ZoneInfo

import httpx
from sqlalchemy import asc, func
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.security import decrypt_social_token
from app.db.models import (
    CardDesign,
    ContentItem,
    PublishLog,
    PublishSchedule,
    SocialAccount,
    Workspace,
)

logger = logging.getLogger("athar.scheduler")
_TICK_LOCK = asyncio.Lock()

ADEN_TZ = timezone(timedelta(hours=3))


def resolve_timezone(tz_name: Optional[str]) -> ZoneInfo | timezone:
    tz_label = (tz_name or "Asia/Aden").strip() or "Asia/Aden"
    if tz_label in {"Asia/Aden", "Asia/Riyadh", "Asia/Kuwait"}:
        return ADEN_TZ
    if tz_label == "UTC":
        return timezone.utc
    try:
        return ZoneInfo(tz_label)
    except Exception:
        return ADEN_TZ


def ensure_utc(dt: datetime) -> datetime:
    """Ensure any DB datetime is timezone-aware UTC (handles naive SQLite reads cleanly)."""
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def format_utc_iso(dt: Optional[datetime]) -> Optional[str]:
    if dt is None:
        return None
    return ensure_utc(dt).isoformat().replace("+00:00", "Z")


def normalize_to_utc(dt: datetime, tz_name: Optional[str] = "Asia/Aden") -> datetime:
    """
    Convert client-provided datetime to UTC exactly once:
    - If dt already carries an offset (e.g. +03:00 or Z), convert directly to UTC.
    - If dt is naive, attach the workspace timezone (default Asia/Aden +03:00) and convert to UTC.
    """
    if dt.tzinfo is None:
        return dt.replace(tzinfo=resolve_timezone(tz_name)).astimezone(timezone.utc)
    return dt.astimezone(timezone.utc)


def get_workspace_today_start_utc(tz_name: str) -> datetime:
    tz = resolve_timezone(tz_name)
    local_now = datetime.now(tz)
    local_midnight = local_now.replace(hour=0, minute=0, second=0, microsecond=0)
    return local_midnight.astimezone(timezone.utc)


def compute_next_schedule(
    current: datetime,
    rule: str,
    tz_name: Optional[str] = "Asia/Aden",
) -> Optional[datetime]:
    tz = resolve_timezone(tz_name)
    base_local = ensure_utc(current).astimezone(tz)
    now_local = datetime.now(tz)

    if rule in {"daily", "fajr_adhkar", "morning_adhkar", "evening_adhkar"}:
        nxt_local = base_local + timedelta(days=1)
        while nxt_local <= now_local:
            nxt_local += timedelta(days=1)
        return nxt_local.astimezone(timezone.utc)

    if rule in {"weekly", "friday_special"}:
        nxt_local = base_local + timedelta(days=7)
        while nxt_local <= now_local:
            nxt_local += timedelta(days=7)
        return nxt_local.astimezone(timezone.utc)

    return None


def format_post_message(content: ContentItem, dedication_note: str) -> str:
    lines = [content.body_text.strip()]
    if content.source_reference:
        suffix = f" ({content.hadith_grade})" if content.hadith_grade else ""
        lines.append(f"— {content.source_reference}{suffix}")
    if dedication_note:
        lines.append(f"\n{dedication_note}")
    return "\n".join(lines)


async def dispatch_to_meta(
    social: SocialAccount,
    message: str,
    rendered_image_url: str = "",
) -> Tuple[bool, str, str]:
    try:
        plain_token = decrypt_social_token(social.encrypted_access_token)
    except ValueError:
        return False, "", "تعذر فك تشفير رمز الوصول الخاص بالصفحة"

    if not plain_token:
        return False, "", "لم يتم حفظ رمز وصول حقيقي للصفحة بعد"

    if plain_token.startswith(("MOCK_", "TEST_", "DEMO_")):
        sim_id = f"{social.page_id}_{int(datetime.now(timezone.utc).timestamp())}"
        return True, sim_id, ""

    settings = get_settings()
    version = settings.META_GRAPH_API_VERSION
    try:
        async with httpx.AsyncClient(timeout=25.0) as client:
            if rendered_image_url.startswith("data:image/") and "," in rendered_image_url:
                b64_part = rendered_image_url.split(",", 1)[1]
                img_bytes = base64.b64decode(b64_part)
                resp = await client.post(
                    f"https://graph.facebook.com/{version}/{social.page_id}/photos",
                    data={"caption": message, "access_token": plain_token},
                    files={"source": ("athar-card.png", img_bytes, "image/png")},
                )
            elif rendered_image_url.startswith("http"):
                resp = await client.post(
                    f"https://graph.facebook.com/{version}/{social.page_id}/photos",
                    data={"url": rendered_image_url, "caption": message, "access_token": plain_token},
                )
            else:
                resp = await client.post(
                    f"https://graph.facebook.com/{version}/{social.page_id}/feed",
                    data={"message": message, "access_token": plain_token},
                )
            payload = resp.json()
            if resp.status_code >= 400 or "error" in payload:
                err_msg = payload.get("error", {}).get("message", f"Meta HTTP {resp.status_code}")
                return False, "", err_msg
            return True, payload.get("post_id") or payload.get("id") or "", ""
    except Exception as exc:
        return False, "", str(exc)


async def execute_schedule_item_detailed(
    db: Session,
    schedule_id: str,
    bypass_engine_check: bool = False,
) -> Tuple[bool, str, str, str]:
    schedule = db.get(PublishSchedule, schedule_id)
    if not schedule:
        return False, "مهمة الجدولة غير موجودة", "", "not_found"

    if not bypass_engine_check and schedule.status != "pending":
        return False, "المهمة قيد المعالجة أو تم تنفيذها مسبقاً", "", "already_claimed"

    workspace = db.get(Workspace, schedule.workspace_id)
    if not workspace:
        return False, "مساحة العمل غير موجودة", "", "not_found"

    if not bypass_engine_check and workspace.engine_status != "running":
        return False, "محرك النشر متوقف أو في حالة إيقاف مؤقت", "", "engine_paused"

    today_start = get_workspace_today_start_utc(workspace.timezone)
    today_count = (
        db.query(func.count(PublishLog.id))
        .filter(
            PublishLog.workspace_id == workspace.id,
            PublishLog.status == "success",
            PublishLog.published_at >= today_start,
        )
        .scalar()
        or 0
    )
    if today_count >= workspace.daily_post_limit:
        return False, f"تم بلوغ الحد اليومي للنشر ({workspace.daily_post_limit})", "", "daily_limit"

    social = (
        db.query(SocialAccount)
        .filter(SocialAccount.id == schedule.social_account_id, SocialAccount.workspace_id == workspace.id)
        .first()
    )
    if not social or social.connection_status != "connected":
        now = datetime.now(timezone.utc)
        schedule.status = "failed"
        schedule.retry_count += 1
        db.add(
            PublishLog(
                workspace_id=workspace.id,
                schedule_id=schedule.id,
                social_account_id=social.id if social else schedule.social_account_id,
                status="failed",
                error_message="الصفحة غير متصلة أو انتهت صلاحية رمز الوصول",
                published_at=now,
            )
        )
        db.commit()
        return False, "الصفحة غير متصلة أو انتهت صلاحية رمز الوصول", "", "social_disconnected"

    content: Optional[ContentItem] = None
    if schedule.content_id:
        content = (
            db.query(ContentItem)
            .filter(ContentItem.id == schedule.content_id, ContentItem.workspace_id == workspace.id)
            .first()
        )
    else:
        content = (
            db.query(ContentItem)
            .filter(ContentItem.workspace_id == workspace.id, ContentItem.verification_status == "verified")
            .order_by(asc(ContentItem.publish_count), asc(ContentItem.last_published_at))
            .first()
        )

    if not content:
        return False, "لا يوجد محتوى موثق متاح للنشر", "", "no_content"

    now = datetime.now(timezone.utc)
    if content.verification_status != "verified":
        schedule.status = "failed"
        db.add(
            PublishLog(
                workspace_id=workspace.id,
                schedule_id=schedule.id,
                social_account_id=social.id,
                status="failed",
                error_message="ممنوع النشر: المحتوى لم يجتز التدقيق الشرعي ATHAR VERIFY",
                published_at=now,
            )
        )
        db.commit()
        return False, "ممنوع النشر: المحتوى غير موثق شرعياً", "", "unverified_content"

    image_url = ""
    if schedule.card_design_id:
        card = db.get(CardDesign, schedule.card_design_id)
        if card and card.rendered_image_url:
            image_url = card.rendered_image_url

    if not bypass_engine_check:
        claimed = (
            db.query(PublishSchedule)
            .filter(PublishSchedule.id == schedule.id, PublishSchedule.status == "pending")
            .update({"status": "processing"}, synchronize_session=False)
        )
        db.commit()
        if claimed == 0:
            return False, "المهمة قيد المعالجة بالفعل", "", "already_claimed"
        db.refresh(schedule)
    else:
        schedule.status = "processing"
        db.commit()

    ok = False
    post_id = ""
    error_msg = ""
    try:
        message = format_post_message(content, workspace.dedication_note)
        ok, post_id, error_msg = await dispatch_to_meta(social, message, image_url)
    except Exception as exc:
        logger.exception("Unexpected error publishing schedule %s: %s", schedule.id, exc)
        ok = False
        error_msg = str(exc) or "حدث خطأ غير متوقع أثناء الإرسال إلى Meta"

    finish_time = datetime.now(timezone.utc)
    if ok:
        schedule.status = "published"
        content.publish_count += 1
        content.last_published_at = finish_time
        db.add(
            PublishLog(
                workspace_id=workspace.id,
                schedule_id=schedule.id,
                social_account_id=social.id,
                platform_post_id=post_id,
                status="success",
                published_at=finish_time,
            )
        )
        next_run = compute_next_schedule(schedule.scheduled_for, schedule.recurrence_rule, workspace.timezone)
        if next_run:
            duplicate_pending = (
                db.query(PublishSchedule.id)
                .filter(
                    PublishSchedule.workspace_id == workspace.id,
                    PublishSchedule.social_account_id == social.id,
                    PublishSchedule.recurrence_rule == schedule.recurrence_rule,
                    PublishSchedule.scheduled_for == next_run,
                    PublishSchedule.status == "pending",
                )
                .first()
            )
            if not duplicate_pending:
                db.add(
                    PublishSchedule(
                        workspace_id=workspace.id,
                        content_id=None,
                        social_account_id=social.id,
                        scheduled_for=next_run,
                        recurrence_rule=schedule.recurrence_rule,
                        status="pending",
                    )
                )
        db.commit()
        logger.info("Published schedule %s to page %s (post_id=%s)", schedule.id, social.page_id, post_id)
        return True, "تم النشر بنجاح", post_id, "published"

    schedule.status = "failed"
    schedule.retry_count += 1
    db.add(
        PublishLog(
            workspace_id=workspace.id,
            schedule_id=schedule.id,
            social_account_id=social.id,
            status="failed",
            error_message=error_msg,
            published_at=finish_time,
        )
    )
    db.commit()
    logger.warning("Failed schedule %s for page %s: %s", schedule.id, social.page_id, error_msg)
    return False, error_msg, "", "failed"


async def execute_schedule_item(
    db: Session,
    schedule_id: str,
    bypass_engine_check: bool = False,
) -> Tuple[bool, str, str]:
    ok, msg, post_id, _ = await execute_schedule_item_detailed(
        db,
        schedule_id,
        bypass_engine_check=bypass_engine_check,
    )
    return ok, msg, post_id


async def run_due_schedules_tick(db: Session, workspace_id: Optional[str] = None) -> Dict[str, int]:
    async with _TICK_LOCK:
        now = datetime.now(timezone.utc)
        query = (
            db.query(PublishSchedule, Workspace)
            .join(Workspace, Workspace.id == PublishSchedule.workspace_id)
            .filter(
                PublishSchedule.status == "pending",
                Workspace.engine_status == "running",
            )
        )
        if workspace_id:
            query = query.filter(PublishSchedule.workspace_id == workspace_id)

        candidates = query.order_by(asc(PublishSchedule.scheduled_for)).limit(100).all()
        due_rows = [(sched.id, ws.id) for sched, ws in candidates if ensure_utc(sched.scheduled_for) <= now]
        due_count = len(due_rows)

        published = 0
        failed = 0
        skipped_daily_limit = 0
        processed = 0
        exhausted_workspaces: Set[str] = set()

        for sched_id, ws_id in due_rows:
            if processed >= 20:
                break
            if ws_id in exhausted_workspaces:
                skipped_daily_limit += 1
                continue

            ok, _, _, code = await execute_schedule_item_detailed(db, sched_id, bypass_engine_check=False)
            if code == "daily_limit":
                exhausted_workspaces.add(ws_id)
                skipped_daily_limit += 1
                continue
            if code == "already_claimed":
                continue

            processed += 1
            if ok:
                published += 1
            else:
                failed += 1

        if processed > 0 or skipped_daily_limit > 0:
            logger.info(
                "Scheduler tick due=%d processed=%d published=%d failed=%d skipped_daily_limit=%d",
                due_count,
                processed,
                published,
                failed,
                skipped_daily_limit,
            )
        return {
            "due": due_count,
            "processed": processed,
            "published": published,
            "failed": failed,
            "skipped_daily_limit": skipped_daily_limit,
        }