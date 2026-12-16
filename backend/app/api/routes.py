import csv
import io
import json
import re
import secrets
from datetime import datetime, timedelta, timezone
from typing import List, Optional

import httpx
from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import AliasChoices, BaseModel, Field
from sqlalchemy import desc, func
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.security import (
    create_access_token,
    decode_access_token,
    decrypt_social_token,
    encrypt_social_token,
    hash_password,
    mask_token_hint,
    verify_password,
)
from app.db.database import (
    DEFAULT_DEDICATION_NOTE,
    DEFAULT_GET_COPY_URL,
    DEFAULT_WORKSPACE_NAME,
    get_db,
    seed_starter_workspace,
)
from app.db.models import (
    CardDesign,
    ContentItem,
    PublishLog,
    PublishSchedule,
    SocialAccount,
    User,
    VerificationLog,
    Workspace,
)
from app.services.publisher import (
    execute_schedule_item,
    format_utc_iso,
    get_workspace_today_start_utc,
    normalize_to_utc,
    run_due_schedules_tick,
)
from app.services.verifier import run_athar_verify

router = APIRouter(prefix="/api/v1")
bearer_scheme = HTTPBearer(auto_error=False)

ALLOWED_RECURRENCE_RULES = {
    "once",
    "daily",
    "weekly",
    "fajr_adhkar",
    "morning_adhkar",
    "evening_adhkar",
    "friday_special",
}

ALLOWED_CATEGORIES = {"quran", "hadith", "athkar_dua", "sermon_quote", "general"}
EMAIL_REGEX = re.compile(r"^[^\s@]+@[^\s@]+\.[^\s@]+$")
ARABIC_DIGITS_MAP = str.maketrans("٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹", "01234567890123456789")


# --- Pydantic Schemas ---
class RegisterRequest(BaseModel):
    full_name: str = Field(min_length=2, max_length=150)
    email: str = Field(min_length=5, max_length=255)
    password: str = Field(min_length=6, max_length=128)


class LoginRequest(BaseModel):
    email: str
    password: str


class WorkspaceCreateRequest(BaseModel):
    name: str = ""
    show_deceased_field: bool = True
    deceased_name: str = ""
    dedication_note: str = ""
    contact_email: str = ""
    get_copy_url: str = DEFAULT_GET_COPY_URL
    timezone: str = "Asia/Aden"
    daily_post_limit: int = Field(default=6, ge=1, le=50)


class WorkspaceUpdateRequest(BaseModel):
    name: Optional[str] = None
    show_deceased_field: Optional[bool] = None
    deceased_name: Optional[str] = None
    dedication_note: Optional[str] = None
    contact_email: Optional[str] = None
    get_copy_url: Optional[str] = None
    update_account_email: bool = False
    timezone: Optional[str] = None
    daily_post_limit: Optional[int] = Field(default=None, ge=1, le=50)
    engine_status: Optional[str] = None


class ContentCreateRequest(BaseModel):
    category: str = "general"
    title: str = Field(min_length=2, max_length=255)
    body_text: str = Field(min_length=5)
    source_reference: str = ""
    hadith_grade: str = ""
    tags: str = ""


class ContentUpdateRequest(BaseModel):
    category: Optional[str] = None
    title: Optional[str] = None
    body_text: Optional[str] = None
    source_reference: Optional[str] = None
    hadith_grade: Optional[str] = None
    tags: Optional[str] = None


class BulkImportRequest(BaseModel):
    items: List[ContentCreateRequest]


class VerifyCheckRequest(BaseModel):
    content_id: Optional[str] = None
    category: str = "general"
    title: str = ""
    body_text: str = ""
    source_reference: str = ""
    hadith_grade: str = ""


class VerifyDecisionRequest(BaseModel):
    status: str  # verified | rejected | needs_review
    reviewer_notes: str = ""


class CardCreateRequest(BaseModel):
    content_id: str
    template_name: str = "emerald_classic"
    aspect_ratio: str = "1:1"
    custom_footer: str = ""
    rendered_image_url: str = ""


class SocialConnectRequest(BaseModel):
    account_id: Optional[str] = None
    platform: str = "facebook"
    page_id: str = ""
    page_name: str = ""
    access_token: str = ""


class SocialTestPostRequest(BaseModel):
    account_id: Optional[str] = None
    platform: str = "facebook"
    page_id: str = ""
    access_token: str = ""
    message: str = "منشور تجريبي مباشر عبر منصة ATHAR AI2 | أثر"


class ScheduleCreateRequest(BaseModel):
    content_id: Optional[str] = None
    social_account_id: str
    card_design_id: Optional[str] = None
    scheduled_for: Optional[datetime] = Field(
        default=None,
        validation_alias=AliasChoices("scheduled_for", "scheduled_at"),
    )
    recurrence_rule: str = "once"
    publish_now: bool = False


class ScheduleUpdateRequest(BaseModel):
    content_id: Optional[str] = None
    social_account_id: Optional[str] = None
    card_design_id: Optional[str] = None
    scheduled_for: Optional[datetime] = Field(
        default=None,
        validation_alias=AliasChoices("scheduled_for", "scheduled_at"),
    )
    recurrence_rule: Optional[str] = None
    status: Optional[str] = None


# --- Dependencies ---
def get_current_user(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> User:
    if not credentials:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="يرجى تسجيل الدخول")
    payload = decode_access_token(credentials.credentials)
    if not payload or "sub" not in payload:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="انتهت صلاحية الجلسة")
    user = db.get(User, payload["sub"])
    if not user or not user.is_active:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="الحساب غير نشط")
    return user


def get_owned_workspace(
    workspace_id: str,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Workspace:
    ws = (
        db.query(Workspace)
        .filter(Workspace.id == workspace_id, Workspace.owner_user_id == user.id)
        .first()
    )
    if not ws:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="مساحة العمل غير موجودة")
    return ws


def serialize_workspace(ws: Workspace, owner: Optional[User] = None) -> dict:
    return {
        "id": ws.id,
        "owner_user_id": ws.owner_user_id,
        "name": ws.name or DEFAULT_WORKSPACE_NAME,
        "show_deceased_field": bool(getattr(ws, "show_deceased_field", True)),
        "deceased_name": getattr(ws, "deceased_name", "") or "",
        "dedication_note": ws.dedication_note or "",
        "contact_email": (getattr(ws, "contact_email", "") or "").strip() or (owner.email if owner else ""),
        "get_copy_url": (getattr(ws, "get_copy_url", "") or "").strip(),
        "timezone": ws.timezone or "Asia/Aden",
        "engine_status": ws.engine_status or "running",
        "daily_post_limit": ws.daily_post_limit or 6,
        "created_at": format_utc_iso(ws.created_at),
    }


def sanitize_copy_url(raw_url: str) -> str:
    clean = (raw_url or "").strip()
    if not clean:
        return ""
    if not re.match(r"^(https?://|mailto:|tel:)", clean, re.IGNORECASE):
        raise HTTPException(
            status_code=422,
            detail="رابط زر «احصل على نسختك الخاصة» يجب أن يبدأ بـ https:// أو http:// أو mailto: أو tel:",
        )
    return clean[:500]


# --- Health & Concise Cron Tick ---
@router.get("/health")
def health_check(db: Session = Depends(get_db)):
    settings = get_settings()
    db.query(func.count(User.id)).scalar()
    return {
        "status": "ok",
        "service": settings.APP_NAME,
        "database": "connected",
        "ai_provider": settings.AI_PROVIDER,
        "meta_graph_version": settings.META_GRAPH_API_VERSION,
        "scheduler": "active",
    }


@router.api_route("/cron/tick", methods=["GET", "POST"])
async def cron_tick(
    request: Request,
    key: Optional[str] = Query(default=None),
    db: Session = Depends(get_db),
):
    settings = get_settings()
    expected_key = (settings.CRON_SECRET_KEY or "").strip()
    if expected_key:
        header_key = (request.headers.get("X-Cron-Key") or "").strip()
        auth_header = (request.headers.get("Authorization") or "").strip()
        bearer_key = auth_header[7:].strip() if auth_header.lower().startswith("bearer ") else ""
        provided = (key or "").strip() or header_key or bearer_key
        if not provided or not secrets.compare_digest(provided, expected_key):
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Unauthorized cron key")

    summary = await run_due_schedules_tick(db)
    # Ultra-concise JSON (< 200 bytes) for external cron services (e.g., cron-job.org)
    return {
        "ok": True,
        "scheduler": "active",
        "due": int(summary.get("due", 0)),
        "published": int(summary.get("published", 0)),
        "failed": int(summary.get("failed", 0)),
    }


# --- Auth ---
@router.get("/auth/status")
def auth_status(db: Session = Depends(get_db)):
    cnt = db.query(func.count(User.id)).scalar() or 0
    return {"needsSetup": cnt == 0}


@router.post("/auth/register", status_code=201)
def register(payload: RegisterRequest, db: Session = Depends(get_db)):
    email = payload.email.strip().lower()
    if not EMAIL_REGEX.fullmatch(email):
        raise HTTPException(status_code=422, detail="صيغة البريد الإلكتروني غير صحيحة")
    if db.query(User).filter(User.email == email).first():
        raise HTTPException(status_code=409, detail="البريد الإلكتروني مسجل مسبقاً")

    user = User(
        full_name=payload.full_name.strip(),
        email=email,
        password_hash=hash_password(payload.password),
    )
    db.add(user)
    db.commit()
    db.refresh(user)

    starter_ws = seed_starter_workspace(db, user.id, user.email)
    token = create_access_token(user.id, user.email, user.full_name)
    workspaces = db.query(Workspace).filter(Workspace.owner_user_id == user.id).all()
    return {
        "access_token": token,
        "user": {"id": user.id, "full_name": user.full_name, "email": user.email},
        "workspaces": [serialize_workspace(w, user) for w in workspaces],
        "active_workspace_id": starter_ws.id,
    }


@router.post("/auth/login")
def login(payload: LoginRequest, db: Session = Depends(get_db)):
    email = payload.email.strip().lower()
    user = db.query(User).filter(User.email == email).first()
    if not user or not verify_password(payload.password, user.password_hash):
        raise HTTPException(status_code=401, detail="بيانات الدخول غير صحيحة")

    token = create_access_token(user.id, user.email, user.full_name)
    workspaces = db.query(Workspace).filter(Workspace.owner_user_id == user.id).all()
    return {
        "access_token": token,
        "user": {"id": user.id, "full_name": user.full_name, "email": user.email},
        "workspaces": [serialize_workspace(w, user) for w in workspaces],
        "active_workspace_id": workspaces[0].id if workspaces else None,
    }


@router.get("/auth/me")
def me(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    workspaces = db.query(Workspace).filter(Workspace.owner_user_id == user.id).all()
    return {
        "user": {"id": user.id, "full_name": user.full_name, "email": user.email},
        "workspaces": [serialize_workspace(w, user) for w in workspaces],
    }


# --- Workspaces & White-Label Settings ---
@router.get("/workspaces")
def list_workspaces(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    rows = db.query(Workspace).filter(Workspace.owner_user_id == user.id).all()
    return {"workspaces": [serialize_workspace(w, user) for w in rows]}


@router.post("/workspaces", status_code=201)
def create_workspace(
    payload: WorkspaceCreateRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    clean_name = (payload.name or "").strip()
    if len(clean_name) < 2 or len(clean_name) > 180:
        raise HTTPException(status_code=422, detail="يرجى إدخال اسم المساحة (من حرفين إلى 180 حرفاً)")

    clean_deceased = (payload.deceased_name or "").strip()[:180] if payload.show_deceased_field else ""
    clean_email = (payload.contact_email or "").strip().lower()
    if clean_email and not EMAIL_REGEX.fullmatch(clean_email):
        raise HTTPException(status_code=422, detail="صيغة البريد الإلكتروني غير صحيحة")

    clean_copy_url = sanitize_copy_url(payload.get_copy_url)
    default_note = (
        f"صدقة جارية على روح {clean_deceased} — اللهم اغفر له وارحمه واجعل هذا العمل خالصاً لوجهك الكريم"
        if (payload.show_deceased_field and clean_deceased)
        else DEFAULT_DEDICATION_NOTE
    )
    clean_note = (payload.dedication_note or "").strip() or default_note

    ws = Workspace(
        owner_user_id=user.id,
        name=clean_name,
        show_deceased_field=bool(payload.show_deceased_field),
        deceased_name=clean_deceased,
        dedication_note=clean_note,
        contact_email=clean_email or user.email,
        get_copy_url=clean_copy_url,
        timezone=(payload.timezone or "").strip() or "Asia/Aden",
        daily_post_limit=payload.daily_post_limit,
    )
    db.add(ws)
    db.commit()
    db.refresh(ws)
    return {"workspace": serialize_workspace(ws, user)}


@router.patch("/workspaces/{workspace_id}")
@router.put("/workspaces/{workspace_id}")
@router.patch("/workspaces/{workspace_id}/settings")
@router.put("/workspaces/{workspace_id}/settings")
@router.post("/workspaces/{workspace_id}/settings")
def update_workspace(
    payload: WorkspaceUpdateRequest,
    ws: Workspace = Depends(get_owned_workspace),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if payload.name is not None:
        clean_name = payload.name.strip()
        if len(clean_name) < 2 or len(clean_name) > 180:
            raise HTTPException(status_code=422, detail="يرجى إدخال اسم المساحة (من حرفين إلى 180 حرفاً)")
        ws.name = clean_name

    if payload.show_deceased_field is not None:
        ws.show_deceased_field = bool(payload.show_deceased_field)

    if payload.deceased_name is not None:
        ws.deceased_name = payload.deceased_name.strip()[:180]

    if payload.dedication_note is not None:
        ws.dedication_note = payload.dedication_note.strip()

    if payload.get_copy_url is not None:
        ws.get_copy_url = sanitize_copy_url(payload.get_copy_url)

    new_access_token = None
    if payload.contact_email is not None:
        clean_email = payload.contact_email.strip().lower()
        if clean_email and not EMAIL_REGEX.fullmatch(clean_email):
            raise HTTPException(status_code=422, detail="صيغة البريد الإلكتروني غير صحيحة")
        ws.contact_email = clean_email
        if payload.update_account_email and clean_email and clean_email != user.email:
            conflict = db.query(User).filter(User.email == clean_email, User.id != user.id).first()
            if conflict:
                raise HTTPException(status_code=409, detail="هذا البريد الإلكتروني مستخدم لحساب آخر")
            user.email = clean_email
            new_access_token = create_access_token(user.id, user.email, user.full_name)

    if payload.timezone is not None and payload.timezone.strip():
        ws.timezone = payload.timezone.strip()
    if payload.daily_post_limit is not None:
        ws.daily_post_limit = payload.daily_post_limit
    if payload.engine_status is not None:
        if payload.engine_status not in {"running", "paused", "stopped"}:
            raise HTTPException(status_code=400, detail="حالة المحرك غير صالحة")
        ws.engine_status = payload.engine_status

    db.commit()
    db.refresh(ws)
    db.refresh(user)
    response_data = {
        "saved": True,
        "message": "تم حفظ بيانات المساحة والإعدادات بنجاح في قاعدة البيانات السحابية",
        "workspace": serialize_workspace(ws, user),
        "user": {"id": user.id, "full_name": user.full_name, "email": user.email},
    }
    if new_access_token:
        response_data["access_token"] = new_access_token
    return response_data


# --- 1. Dashboard & Engine Control ---
@router.get("/workspaces/{workspace_id}/dashboard")
def get_dashboard(
    ws: Workspace = Depends(get_owned_workspace),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    total_lib = db.query(func.count(ContentItem.id)).filter(ContentItem.workspace_id == ws.id).scalar() or 0
    verified_cnt = (
        db.query(func.count(ContentItem.id))
        .filter(ContentItem.workspace_id == ws.id, ContentItem.verification_status == "verified")
        .scalar()
        or 0
    )
    needs_review_cnt = (
        db.query(func.count(ContentItem.id))
        .filter(ContentItem.workspace_id == ws.id, ContentItem.verification_status == "needs_review")
        .scalar()
        or 0
    )
    rejected_cnt = (
        db.query(func.count(ContentItem.id))
        .filter(ContentItem.workspace_id == ws.id, ContentItem.verification_status == "rejected")
        .scalar()
        or 0
    )
    sched_cnt = (
        db.query(func.count(PublishSchedule.id))
        .filter(PublishSchedule.workspace_id == ws.id, PublishSchedule.status == "pending")
        .scalar()
        or 0
    )
    pub_cnt = (
        db.query(func.count(PublishLog.id))
        .filter(PublishLog.workspace_id == ws.id, PublishLog.status == "success")
        .scalar()
        or 0
    )
    fail_cnt = (
        db.query(func.count(PublishLog.id))
        .filter(PublishLog.workspace_id == ws.id, PublishLog.status == "failed")
        .scalar()
        or 0
    )
    conn_pages = (
        db.query(func.count(SocialAccount.id))
        .filter(SocialAccount.workspace_id == ws.id, SocialAccount.connection_status == "connected")
        .scalar()
        or 0
    )

    today_start = get_workspace_today_start_utc(ws.timezone)
    pub_today = (
        db.query(func.count(PublishLog.id))
        .filter(PublishLog.workspace_id == ws.id, PublishLog.status == "success", PublishLog.published_at >= today_start)
        .scalar()
        or 0
    )
    last_log = (
        db.query(PublishLog)
        .filter(PublishLog.workspace_id == ws.id)
        .order_by(desc(PublishLog.published_at))
        .first()
    )
    cat_rows = (
        db.query(ContentItem.category, func.count(ContentItem.id))
        .filter(ContentItem.workspace_id == ws.id)
        .group_by(ContentItem.category)
        .all()
    )
    recent_log_rows = (
        db.query(PublishLog, SocialAccount, PublishSchedule, ContentItem)
        .outerjoin(SocialAccount, SocialAccount.id == PublishLog.social_account_id)
        .outerjoin(PublishSchedule, PublishSchedule.id == PublishLog.schedule_id)
        .outerjoin(ContentItem, ContentItem.id == PublishSchedule.content_id)
        .filter(PublishLog.workspace_id == ws.id)
        .order_by(desc(PublishLog.published_at))
        .limit(8)
        .all()
    )
    recent_logs = [
        {
            "id": log.id,
            "workspace_id": log.workspace_id,
            "schedule_id": log.schedule_id,
            "social_account_id": log.social_account_id,
            "page_id": social.page_id if social else "",
            "page_name": (social.page_name if social and social.page_name else "صفحة مرتبطة"),
            "platform": social.platform if social else "facebook",
            "content_title": content.title if content else None,
            "recurrence_rule": sched.recurrence_rule if sched else None,
            "platform_post_id": log.platform_post_id,
            "status": log.status,
            "error_message": log.error_message,
            "published_at": format_utc_iso(log.published_at),
        }
        for log, social, sched, content in recent_log_rows
    ]

    settings = get_settings()
    return {
        "workspace": serialize_workspace(ws, user),
        "kpis": {
            "total_library": total_lib,
            "verified_count": verified_cnt,
            "needs_review_count": needs_review_cnt,
            "rejected_count": rejected_cnt,
            "scheduled_count": sched_cnt,
            "published_count": pub_cnt,
            "failed_count": fail_cnt,
            "connected_pages": conn_pages,
            "published_today": pub_today,
            "daily_post_limit": ws.daily_post_limit,
            "last_published_at": format_utc_iso(last_log.published_at) if last_log else None,
        },
        "health": {
            "engine": ws.engine_status,
            "facebook_connected": conn_pages > 0,
            "database": "connected",
            "scheduler": "active",
            "ai_verifier": settings.AI_PROVIDER,
        },
        "categories": [{"category": c, "count": cnt} for c, cnt in cat_rows],
        "recent_logs": recent_logs,
    }


@router.post("/workspaces/{workspace_id}/engine/{action}")
async def engine_control(
    action: str,
    ws: Workspace = Depends(get_owned_workspace),
    db: Session = Depends(get_db),
):
    if action in {"start", "resume"}:
        ws.engine_status = "running"
        db.commit()
        await run_due_schedules_tick(db, workspace_id=ws.id)
        return {"engine_status": "running", "message": "تم تشغيل محرك النشر الآلي"}
    if action == "pause":
        ws.engine_status = "paused"
        db.commit()
        return {"engine_status": "paused", "message": "تم إيقاف المحرك مؤقتاً"}
    if action == "stop":
        ws.engine_status = "stopped"
        db.commit()
        return {"engine_status": "stopped", "message": "تم إيقاف محرك النشر"}
    if action == "retry_failed":
        failed = (
            db.query(PublishSchedule)
            .filter(PublishSchedule.workspace_id == ws.id, PublishSchedule.status == "failed")
            .all()
        )
        succeeded = 0
        for row in failed:
            row.status = "pending"
            db.commit()
            ok, _, _ = await execute_schedule_item(db, row.id, bypass_engine_check=True)
            if ok:
                succeeded += 1
        return {"retried": len(failed), "succeeded": succeeded, "message": f"تمت إعادة محاولة {len(failed)} مهمة ونجح {succeeded}"}
    raise HTTPException(status_code=400, detail="أمر المحرك غير معروف")


# --- 2. Content Library ---
@router.get("/workspaces/{workspace_id}/content")
def list_content(
    category: Optional[str] = Query(default=None),
    status_filter: Optional[str] = Query(default=None, alias="status"),
    q: Optional[str] = Query(default=None),
    ws: Workspace = Depends(get_owned_workspace),
    db: Session = Depends(get_db),
):
    query = db.query(ContentItem).filter(ContentItem.workspace_id == ws.id)
    if category and category != "all":
        query = query.filter(ContentItem.category == category)
    if status_filter and status_filter != "all":
        query = query.filter(ContentItem.verification_status == status_filter)
    if q and q.strip():
        pat = f"%{q.strip()}%"
        query = query.filter(
            (ContentItem.title.ilike(pat))
            | (ContentItem.body_text.ilike(pat))
            | (ContentItem.source_reference.ilike(pat))
            | (ContentItem.tags.ilike(pat))
        )
    return {"items": query.order_by(desc(ContentItem.created_at)).all()}


@router.post("/workspaces/{workspace_id}/content", status_code=201)
async def create_content(
    payload: ContentCreateRequest,
    ws: Workspace = Depends(get_owned_workspace),
    db: Session = Depends(get_db),
):
    clean_cat = payload.category if payload.category in ALLOWED_CATEGORIES else "general"
    verif = await run_athar_verify(
        clean_cat,
        payload.title,
        payload.body_text,
        payload.source_reference,
        payload.hadith_grade,
    )
    item = ContentItem(
        workspace_id=ws.id,
        category=clean_cat,
        title=payload.title.strip(),
        body_text=payload.body_text.strip(),
        source_reference=payload.source_reference.strip(),
        hadith_grade=payload.hadith_grade.strip(),
        tags=payload.tags.strip(),
        verification_status=verif.status,
    )
    db.add(item)
    db.flush()
    db.add(
        VerificationLog(
            workspace_id=ws.id,
            content_id=item.id,
            checked_by="athar_verify_ai",
            status=verif.status,
            reasons=json.dumps(verif.reasons, ensure_ascii=False),
            reviewer_notes=verif.notes,
        )
    )
    db.commit()
    db.refresh(item)
    return {"item": item, "verification": verif}


@router.patch("/workspaces/{workspace_id}/content/{content_id}")
async def update_content(
    content_id: str,
    payload: ContentUpdateRequest,
    ws: Workspace = Depends(get_owned_workspace),
    db: Session = Depends(get_db),
):
    item = (
        db.query(ContentItem)
        .filter(ContentItem.id == content_id, ContentItem.workspace_id == ws.id)
        .first()
    )
    if not item:
        raise HTTPException(status_code=404, detail="العنصر غير موجود")

    if payload.category is not None and payload.category in ALLOWED_CATEGORIES:
        item.category = payload.category
    if payload.title is not None and len(payload.title.strip()) >= 2:
        item.title = payload.title.strip()
    if payload.body_text is not None and len(payload.body_text.strip()) >= 5:
        item.body_text = payload.body_text.strip()
    if payload.source_reference is not None:
        item.source_reference = payload.source_reference.strip()
    if payload.hadith_grade is not None:
        item.hadith_grade = payload.hadith_grade.strip()
    if payload.tags is not None:
        item.tags = payload.tags.strip()

    verif = await run_athar_verify(
        item.category, item.title, item.body_text, item.source_reference, item.hadith_grade
    )
    item.verification_status = verif.status
    db.add(
        VerificationLog(
            workspace_id=ws.id,
            content_id=item.id,
            checked_by="athar_verify_ai",
            status=verif.status,
            reasons=json.dumps(verif.reasons, ensure_ascii=False),
            reviewer_notes=verif.notes,
        )
    )
    db.commit()
    db.refresh(item)
    return {"item": item, "verification": verif}


@router.post("/workspaces/{workspace_id}/content/import", status_code=201)
async def import_content(
    payload: BulkImportRequest,
    ws: Workspace = Depends(get_owned_workspace),
    db: Session = Depends(get_db),
):
    imported = []
    for raw in payload.items[:50]:
        clean_cat = raw.category if raw.category in ALLOWED_CATEGORIES else "general"
        verif = await run_athar_verify(
            clean_cat,
            raw.title,
            raw.body_text,
            raw.source_reference,
            raw.hadith_grade,
        )
        item = ContentItem(
            workspace_id=ws.id,
            category=clean_cat,
            title=raw.title.strip(),
            body_text=raw.body_text.strip(),
            source_reference=raw.source_reference.strip(),
            hadith_grade=raw.hadith_grade.strip(),
            tags=raw.tags.strip(),
            verification_status=verif.status,
        )
        db.add(item)
        db.flush()
        db.add(
            VerificationLog(
                workspace_id=ws.id,
                content_id=item.id,
                checked_by="athar_verify_ai",
                status=verif.status,
                reasons=json.dumps(verif.reasons, ensure_ascii=False),
                reviewer_notes=verif.notes,
            )
        )
        imported.append(item)
    db.commit()
    return {"imported_count": len(imported), "items": imported}


@router.delete("/workspaces/{workspace_id}/content/{content_id}")
def delete_content(
    content_id: str,
    ws: Workspace = Depends(get_owned_workspace),
    db: Session = Depends(get_db),
):
    item = (
        db.query(ContentItem)
        .filter(ContentItem.id == content_id, ContentItem.workspace_id == ws.id)
        .first()
    )
    if not item:
        raise HTTPException(status_code=404, detail="العنصر غير موجود")
    db.delete(item)
    db.commit()
    return {"deleted": True}


# --- 3. ATHAR VERIFY ---
@router.post("/workspaces/{workspace_id}/verify/check")
async def verify_check(
    payload: VerifyCheckRequest,
    ws: Workspace = Depends(get_owned_workspace),
    db: Session = Depends(get_db),
):
    if payload.content_id:
        item = (
            db.query(ContentItem)
            .filter(ContentItem.id == payload.content_id, ContentItem.workspace_id == ws.id)
            .first()
        )
        if not item:
            raise HTTPException(status_code=404, detail="العنصر غير موجود")
        verif = await run_athar_verify(
            item.category, item.title, item.body_text, item.source_reference, item.hadith_grade
        )
        item.verification_status = verif.status
        db.add(
            VerificationLog(
                workspace_id=ws.id,
                content_id=item.id,
                checked_by="athar_verify_ai",
                status=verif.status,
                reasons=json.dumps(verif.reasons, ensure_ascii=False),
                reviewer_notes=verif.notes,
            )
        )
        db.commit()
        return {"content_id": item.id, "verification": verif}

    verif = await run_athar_verify(
        payload.category, payload.title, payload.body_text, payload.source_reference, payload.hadith_grade
    )
    return {"verification": verif}


@router.post("/workspaces/{workspace_id}/verify/{content_id}/decision")
def verify_decision(
    content_id: str,
    payload: VerifyDecisionRequest,
    ws: Workspace = Depends(get_owned_workspace),
    db: Session = Depends(get_db),
):
    if payload.status not in {"verified", "rejected", "needs_review"}:
        raise HTTPException(status_code=400, detail="حالة غير صالحة")
    item = (
        db.query(ContentItem)
        .filter(ContentItem.id == content_id, ContentItem.workspace_id == ws.id)
        .first()
    )
    if not item:
        raise HTTPException(status_code=404, detail="العنصر غير موجود")
    item.verification_status = payload.status
    db.add(
        VerificationLog(
            workspace_id=ws.id,
            content_id=item.id,
            checked_by="human_reviewer",
            status=payload.status,
            reasons=json.dumps(["قرار المراجع البشري"], ensure_ascii=False),
            reviewer_notes=payload.reviewer_notes.strip(),
        )
    )
    db.commit()
    db.refresh(item)
    return {"item": item}


@router.get("/workspaces/{workspace_id}/verify/logs")
def verification_logs(ws: Workspace = Depends(get_owned_workspace), db: Session = Depends(get_db)):
    rows = (
        db.query(VerificationLog, ContentItem)
        .outerjoin(ContentItem, ContentItem.id == VerificationLog.content_id)
        .filter(VerificationLog.workspace_id == ws.id)
        .order_by(desc(VerificationLog.created_at))
        .limit(50)
        .all()
    )
    return {
        "logs": [
            {
                "id": log.id,
                "content_id": log.content_id,
                "content_title": item.title if item else "محتوى محذوف",
                "checked_by": log.checked_by,
                "status": log.status,
                "reasons": log.reasons,
                "reviewer_notes": log.reviewer_notes,
                "created_at": format_utc_iso(log.created_at),
            }
            for log, item in rows
        ]
    }


# --- 4. Card Designs ---
@router.get("/workspaces/{workspace_id}/cards")
def list_cards(ws: Workspace = Depends(get_owned_workspace), db: Session = Depends(get_db)):
    cards = (
        db.query(CardDesign)
        .filter(CardDesign.workspace_id == ws.id)
        .order_by(desc(CardDesign.created_at))
        .limit(30)
        .all()
    )
    return {"cards": cards}


@router.post("/workspaces/{workspace_id}/cards", status_code=201)
def create_card(
    payload: CardCreateRequest,
    ws: Workspace = Depends(get_owned_workspace),
    db: Session = Depends(get_db),
):
    card = CardDesign(
        workspace_id=ws.id,
        content_id=payload.content_id,
        template_name=payload.template_name,
        aspect_ratio=payload.aspect_ratio,
        custom_footer=payload.custom_footer or ws.name,
        rendered_image_url=payload.rendered_image_url,
    )
    db.add(card)
    db.commit()
    db.refresh(card)
    return {"card": card}


# --- 5. Social Accounts ---
def normalize_page_id(raw_page_id: str) -> str:
    translated = (raw_page_id or "").translate(ARABIC_DIGITS_MAP)
    return re.sub(r"\s+", "", translated).strip()


def normalize_access_token(raw_token: str) -> str:
    return re.sub(r"\s+", "", raw_token or "").strip()


def serialize_social_account(
    row: SocialAccount,
    hint_override: Optional[str] = None,
    is_sim_override: Optional[bool] = None,
) -> dict:
    is_sim = bool(is_sim_override) if is_sim_override is not None else False
    hint = hint_override or ""
    if not hint:
        try:
            plain = decrypt_social_token(row.encrypted_access_token)
            hint = mask_token_hint(plain)
            is_sim = plain.startswith(("MOCK_", "TEST_", "DEMO_"))
        except Exception:
            hint = "EAA••••"
    return {
        "id": row.id,
        "workspace_id": row.workspace_id,
        "platform": row.platform,
        "page_id": row.page_id,
        "page_name": row.page_name or f"صفحة {row.page_id}",
        "token_hint": hint,
        "is_simulation": is_sim,
        "token_expires_at": format_utc_iso(row.token_expires_at),
        "connection_status": row.connection_status,
        "created_at": format_utc_iso(row.created_at),
    }


@router.get("/workspaces/{workspace_id}/social-accounts")
@router.get("/workspaces/{workspace_id}/accounts")
def list_social_accounts(ws: Workspace = Depends(get_owned_workspace), db: Session = Depends(get_db)):
    rows = (
        db.query(SocialAccount)
        .filter(SocialAccount.workspace_id == ws.id)
        .order_by(desc(SocialAccount.connection_status == "connected"), desc(SocialAccount.created_at))
        .all()
    )
    return {"accounts": [serialize_social_account(row) for row in rows]}


@router.post("/workspaces/{workspace_id}/social-accounts", status_code=201)
@router.post("/workspaces/{workspace_id}/accounts", status_code=201)
@router.put("/workspaces/{workspace_id}/social-accounts")
@router.put("/workspaces/{workspace_id}/accounts")
def connect_social_account(
    payload: SocialConnectRequest,
    ws: Workspace = Depends(get_owned_workspace),
    db: Session = Depends(get_db),
):
    clean_platform = "instagram" if (payload.platform or "").strip().lower() == "instagram" else "facebook"
    clean_page_id = normalize_page_id(payload.page_id)
    clean_page_name = (payload.page_name or "").strip() or f"صفحة {clean_page_id}"
    clean_token = normalize_access_token(payload.access_token)

    if not re.fullmatch(r"\d{5,32}", clean_page_id):
        raise HTTPException(
            status_code=422,
            detail="معرّف الصفحة الرقمي (Page ID) يجب أن يتكون من أرقام صحيحة فقط",
        )
    if len(clean_token) < 8:
        raise HTTPException(
            status_code=422,
            detail="يرجى إدخال رمز الوصول الممدد (Extended Page Access Token) الصحيح وغير الفارغ",
        )

    is_sim = clean_token.startswith(("MOCK_", "TEST_", "DEMO_"))
    hint = mask_token_hint(clean_token)
    encrypted = encrypt_social_token(clean_token)
    expires = datetime.now(timezone.utc) + timedelta(days=60)

    existing: Optional[SocialAccount] = None
    if payload.account_id:
        existing = (
            db.query(SocialAccount)
            .filter(SocialAccount.id == payload.account_id, SocialAccount.workspace_id == ws.id)
            .first()
        )
    if not existing:
        existing = (
            db.query(SocialAccount)
            .filter(
                SocialAccount.workspace_id == ws.id,
                SocialAccount.platform == clean_platform,
                SocialAccount.page_id == clean_page_id,
            )
            .first()
        )

    if existing:
        duplicate = (
            db.query(SocialAccount)
            .filter(
                SocialAccount.workspace_id == ws.id,
                SocialAccount.platform == clean_platform,
                SocialAccount.page_id == clean_page_id,
                SocialAccount.id != existing.id,
            )
            .first()
        )
        if duplicate:
            existing = duplicate

        existing.platform = clean_platform
        existing.page_id = clean_page_id
        existing.page_name = clean_page_name
        existing.encrypted_access_token = encrypted
        existing.token_expires_at = expires
        existing.connection_status = "connected"
        db.commit()
        db.refresh(existing)
        return {
            "saved": True,
            "message": "تم ربط وحفظ الصفحة بنجاح في قاعدة البيانات السحابية",
            "account": serialize_social_account(existing, hint_override=hint, is_sim_override=is_sim),
        }

    acc = SocialAccount(
        workspace_id=ws.id,
        platform=clean_platform,
        page_id=clean_page_id,
        page_name=clean_page_name,
        encrypted_access_token=encrypted,
        token_expires_at=expires,
        connection_status="connected",
    )
    db.add(acc)
    db.commit()
    db.refresh(acc)
    return {
        "saved": True,
        "message": "تم ربط وحفظ الصفحة بنجاح في قاعدة البيانات السحابية",
        "account": serialize_social_account(acc, hint_override=hint, is_sim_override=is_sim),
    }


@router.post("/workspaces/{workspace_id}/social-accounts/test-post")
async def test_direct_post(
    payload: SocialTestPostRequest,
    ws: Workspace = Depends(get_owned_workspace),
    db: Session = Depends(get_db),
):
    target_page_id = normalize_page_id(payload.page_id)
    plain_token = normalize_access_token(payload.access_token)
    acc: Optional[SocialAccount] = None

    if payload.account_id:
        acc = (
            db.query(SocialAccount)
            .filter(SocialAccount.id == payload.account_id, SocialAccount.workspace_id == ws.id)
            .first()
        )
        if not acc:
            raise HTTPException(status_code=404, detail="الصفحة المحددة غير موجودة")
        if not target_page_id:
            target_page_id = acc.page_id
        if not plain_token:
            plain_token = decrypt_social_token(acc.encrypted_access_token)

    if not target_page_id or not plain_token:
        raise HTTPException(status_code=400, detail="يرجى تحديد معرّف الصفحة ورمز الوصول أولاً")

    clean_message = (payload.message or "").strip() or f"منشور تجريبي مباشر عبر {ws.name}"

    if plain_token.startswith(("MOCK_", "TEST_", "DEMO_")):
        sim_post_id = f"{target_page_id}_{int(datetime.now(timezone.utc).timestamp())}"
        return {
            "ok": True,
            "mode": "simulation",
            "status_code": 200,
            "post_id": sim_post_id,
            "message": "تم تنفيذ المنشور التجريبي بنجاح في وضع المحاكاة الآمنة",
        }

    settings = get_settings()
    async with httpx.AsyncClient(timeout=20.0) as client:
        resp = await client.post(
            f"https://graph.facebook.com/{settings.META_GRAPH_API_VERSION}/{target_page_id}/feed",
            data={"message": clean_message, "access_token": plain_token},
        )
        data = resp.json()
        if resp.status_code >= 400 or "error" in data:
            if acc:
                acc.connection_status = "expired"
                db.commit()
            err_msg = data.get("error", {}).get("message", f"فشل النشر المباشر (HTTP {resp.status_code})")
            return {
                "ok": False,
                "mode": "live_meta",
                "status_code": resp.status_code,
                "post_id": "",
                "message": err_msg,
            }
        if acc:
            acc.connection_status = "connected"
            db.add(
                PublishLog(
                    workspace_id=ws.id,
                    schedule_id=None,
                    social_account_id=acc.id,
                    platform_post_id=data.get("id") or "",
                    status="success",
                    published_at=datetime.now(timezone.utc),
                )
            )
            db.commit()
        return {
            "ok": True,
            "mode": "live_meta",
            "status_code": resp.status_code,
            "post_id": data.get("id") or "",
            "message": "تم نشر المنشور التجريبي بنجاح مباشرة على صفحة فيسبوك",
        }


@router.post("/workspaces/{workspace_id}/social-accounts/{account_id}/test")
async def test_social_account(
    account_id: str,
    ws: Workspace = Depends(get_owned_workspace),
    db: Session = Depends(get_db),
):
    acc = (
        db.query(SocialAccount)
        .filter(SocialAccount.id == account_id, SocialAccount.workspace_id == ws.id)
        .first()
    )
    if not acc:
        raise HTTPException(status_code=404, detail="الحساب غير موجود")
    plain = decrypt_social_token(acc.encrypted_access_token)
    if plain.startswith(("MOCK_", "TEST_", "DEMO_")):
        return {"ok": True, "mode": "simulation", "message": "الاتصال ناجح في وضع المحاكاة الآمنة"}

    settings = get_settings()
    async with httpx.AsyncClient(timeout=15.0) as client:
        resp = await client.get(
            f"https://graph.facebook.com/{settings.META_GRAPH_API_VERSION}/{acc.page_id}",
            params={"fields": "id,name", "access_token": plain},
        )
        data = resp.json()
        if resp.status_code >= 400 or "error" in data:
            acc.connection_status = "expired"
            db.commit()
            raise HTTPException(status_code=400, detail=data.get("error", {}).get("message", "فشل الاتصال بـ Meta"))
        acc.connection_status = "connected"
        db.commit()
        return {"ok": True, "mode": "live_meta", "message": f"تم التحقق من الصفحة: {data.get('name', acc.page_id)}"}


@router.delete("/workspaces/{workspace_id}/social-accounts/{account_id}")
@router.delete("/workspaces/{workspace_id}/accounts/{account_id}")
def delete_social_account(
    account_id: str,
    ws: Workspace = Depends(get_owned_workspace),
    db: Session = Depends(get_db),
):
    acc = (
        db.query(SocialAccount)
        .filter(SocialAccount.id == account_id, SocialAccount.workspace_id == ws.id)
        .first()
    )
    if not acc:
        raise HTTPException(status_code=404, detail="الحساب غير موجود")
    db.delete(acc)
    db.commit()
    return {"deleted": True}


# --- 6. Schedules (Asia/Aden -> UTC stored once cleanly) ---
def serialize_schedule(
    sched: PublishSchedule,
    content: Optional[ContentItem],
    social: Optional[SocialAccount],
    card: Optional[CardDesign],
) -> dict:
    return {
        "id": sched.id,
        "workspace_id": sched.workspace_id,
        "content_id": sched.content_id,
        "content_title": content.title if content else "اختيار ذكي تلقائي (من الموثق)",
        "content_category": content.category if content else None,
        "content_verification_status": content.verification_status if content else None,
        "social_account_id": sched.social_account_id,
        "page_id": social.page_id if social else "",
        "page_name": (social.page_name if social and social.page_name else "صفحة مرتبطة"),
        "platform": social.platform if social else "facebook",
        "card_design_id": sched.card_design_id,
        "card_template": card.template_name if card else None,
        "scheduled_for": format_utc_iso(sched.scheduled_for),
        "recurrence_rule": sched.recurrence_rule,
        "status": sched.status,
        "retry_count": sched.retry_count,
        "created_at": format_utc_iso(sched.created_at),
    }


def load_serialized_schedule(db: Session, schedule_id: str) -> Optional[dict]:
    row = (
        db.query(PublishSchedule, ContentItem, SocialAccount, CardDesign)
        .outerjoin(ContentItem, ContentItem.id == PublishSchedule.content_id)
        .outerjoin(SocialAccount, SocialAccount.id == PublishSchedule.social_account_id)
        .outerjoin(CardDesign, CardDesign.id == PublishSchedule.card_design_id)
        .filter(PublishSchedule.id == schedule_id)
        .first()
    )
    if not row:
        return None
    sched, content, social, card = row
    return serialize_schedule(sched, content, social, card)


@router.get("/workspaces/{workspace_id}/schedules")
def list_schedules(ws: Workspace = Depends(get_owned_workspace), db: Session = Depends(get_db)):
    rows = (
        db.query(PublishSchedule, ContentItem, SocialAccount, CardDesign)
        .outerjoin(ContentItem, ContentItem.id == PublishSchedule.content_id)
        .outerjoin(SocialAccount, SocialAccount.id == PublishSchedule.social_account_id)
        .outerjoin(CardDesign, CardDesign.id == PublishSchedule.card_design_id)
        .filter(PublishSchedule.workspace_id == ws.id)
        .order_by(desc(PublishSchedule.scheduled_for))
        .limit(100)
        .all()
    )
    return {"schedules": [serialize_schedule(s, c, sa, cd) for s, c, sa, cd in rows]}


@router.post("/workspaces/{workspace_id}/schedules", status_code=201)
async def create_schedule(
    payload: ScheduleCreateRequest,
    ws: Workspace = Depends(get_owned_workspace),
    db: Session = Depends(get_db),
):
    social = (
        db.query(SocialAccount)
        .filter(SocialAccount.id == payload.social_account_id, SocialAccount.workspace_id == ws.id)
        .first()
    )
    if not social:
        raise HTTPException(status_code=404, detail="الصفحة المستهدفة غير موجودة في هذه المساحة")

    if payload.recurrence_rule not in ALLOWED_RECURRENCE_RULES:
        raise HTTPException(status_code=400, detail="نمط التكرار غير صالح")

    if payload.content_id:
        item = (
            db.query(ContentItem)
            .filter(ContentItem.id == payload.content_id, ContentItem.workspace_id == ws.id)
            .first()
        )
        if not item:
            raise HTTPException(status_code=404, detail="المحتوى غير موجود")
        if item.verification_status != "verified":
            raise HTTPException(status_code=422, detail="لا يمكن جدولة محتوى غير موثق شرعياً")
    else:
        verified_exists = (
            db.query(ContentItem.id)
            .filter(ContentItem.workspace_id == ws.id, ContentItem.verification_status == "verified")
            .first()
        )
        if not verified_exists:
            raise HTTPException(
                status_code=422,
                detail="لا يوجد محتوى معتمد (موثق) في المكتبة حالياً. يرجى اعتماد نص واحد على الأقل أولاً.",
            )

    sched_time = (
        datetime.now(timezone.utc)
        if payload.publish_now
        else (
            normalize_to_utc(payload.scheduled_for, ws.timezone or "Asia/Aden")
            if payload.scheduled_for is not None
            else datetime.now(timezone.utc) + timedelta(minutes=5)
        )
    )
    sched = PublishSchedule(
        workspace_id=ws.id,
        content_id=payload.content_id,
        social_account_id=payload.social_account_id,
        card_design_id=payload.card_design_id,
        scheduled_for=sched_time,
        recurrence_rule=payload.recurrence_rule,
        status="pending",
    )
    db.add(sched)
    db.commit()
    db.refresh(sched)

    if payload.publish_now:
        ok, msg, post_id = await execute_schedule_item(db, sched.id, bypass_engine_check=True)
        return {
            "schedule": load_serialized_schedule(db, sched.id) or sched,
            "execution": {"success": ok, "message": msg, "post_id": post_id},
        }

    return {"schedule": load_serialized_schedule(db, sched.id) or sched}


@router.patch("/workspaces/{workspace_id}/schedules/{schedule_id}")
def update_schedule(
    schedule_id: str,
    payload: ScheduleUpdateRequest,
    ws: Workspace = Depends(get_owned_workspace),
    db: Session = Depends(get_db),
):
    sched = (
        db.query(PublishSchedule)
        .filter(PublishSchedule.id == schedule_id, PublishSchedule.workspace_id == ws.id)
        .first()
    )
    if not sched:
        raise HTTPException(status_code=404, detail="مهمة الجدولة غير موجودة")

    if payload.social_account_id is not None:
        social = (
            db.query(SocialAccount)
            .filter(SocialAccount.id == payload.social_account_id, SocialAccount.workspace_id == ws.id)
            .first()
        )
        if not social:
            raise HTTPException(status_code=404, detail="الصفحة المستهدفة غير موجودة")
        sched.social_account_id = social.id

    if "content_id" in payload.model_fields_set:
        if payload.content_id:
            item = (
                db.query(ContentItem)
                .filter(ContentItem.id == payload.content_id, ContentItem.workspace_id == ws.id)
                .first()
            )
            if not item:
                raise HTTPException(status_code=404, detail="المحتوى غير موجود")
            if item.verification_status != "verified":
                raise HTTPException(status_code=422, detail="لا يمكن جدولة محتوى غير موثق شرعياً")
            sched.content_id = item.id
        else:
            sched.content_id = None

    if payload.card_design_id is not None:
        sched.card_design_id = payload.card_design_id or None

    if payload.recurrence_rule is not None:
        if payload.recurrence_rule not in ALLOWED_RECURRENCE_RULES:
            raise HTTPException(status_code=400, detail="نمط التكرار غير صالح")
        sched.recurrence_rule = payload.recurrence_rule

    if payload.scheduled_for is not None:
        sched.scheduled_for = normalize_to_utc(payload.scheduled_for, ws.timezone or "Asia/Aden")

    if payload.status is not None:
        if payload.status not in {"pending", "cancelled"}:
            raise HTTPException(status_code=400, detail="لا يمكن تعديل الحالة إلا إلى pending أو cancelled")
        sched.status = payload.status

    db.commit()
    return {"schedule": load_serialized_schedule(db, sched.id) or sched}


@router.post("/workspaces/{workspace_id}/schedules/process-due")
async def process_due_schedules(
    ws: Workspace = Depends(get_owned_workspace),
    db: Session = Depends(get_db),
):
    if ws.engine_status != "running":
        ws.engine_status = "running"
        db.commit()
    summary = await run_due_schedules_tick(db, workspace_id=ws.id)
    return {
        "processed": summary["processed"],
        "published": summary["published"],
        "failed": summary["failed"],
        "message": (
            f"تم فحص المستحقات: معالجة {summary['processed']} مهمة (نُشرت: {summary['published']}، فشلت: {summary['failed']})"
            if summary["processed"] > 0
            else "لا توجد مهام مستحقة للتنفيذ في الوقت الحالي"
        ),
    }


@router.post("/workspaces/{workspace_id}/schedules/{schedule_id}/publish-now")
async def publish_now(
    schedule_id: str,
    ws: Workspace = Depends(get_owned_workspace),
    db: Session = Depends(get_db),
):
    sched = (
        db.query(PublishSchedule)
        .filter(PublishSchedule.id == schedule_id, PublishSchedule.workspace_id == ws.id)
        .first()
    )
    if not sched:
        raise HTTPException(status_code=404, detail="المهمة غير موجودة")
    ok, msg, post_id = await execute_schedule_item(db, sched.id, bypass_engine_check=True)
    return {"success": ok, "message": msg, "post_id": post_id}


@router.delete("/workspaces/{workspace_id}/schedules/{schedule_id}")
def delete_schedule(
    schedule_id: str,
    ws: Workspace = Depends(get_owned_workspace),
    db: Session = Depends(get_db),
):
    sched = (
        db.query(PublishSchedule)
        .filter(PublishSchedule.id == schedule_id, PublishSchedule.workspace_id == ws.id)
        .first()
    )
    if not sched:
        raise HTTPException(status_code=404, detail="المهمة غير موجودة")
    db.delete(sched)
    db.commit()
    return {"deleted": True}


# --- 7. Analytics & CSV Export ---
@router.get("/workspaces/{workspace_id}/analytics")
def get_analytics(ws: Workspace = Depends(get_owned_workspace), db: Session = Depends(get_db)):
    log_rows = (
        db.query(PublishLog, SocialAccount, PublishSchedule, ContentItem)
        .outerjoin(SocialAccount, SocialAccount.id == PublishLog.social_account_id)
        .outerjoin(PublishSchedule, PublishSchedule.id == PublishLog.schedule_id)
        .outerjoin(ContentItem, ContentItem.id == PublishSchedule.content_id)
        .filter(PublishLog.workspace_id == ws.id)
        .order_by(desc(PublishLog.published_at))
        .limit(100)
        .all()
    )
    logs = [
        {
            "id": log.id,
            "workspace_id": log.workspace_id,
            "schedule_id": log.schedule_id,
            "social_account_id": log.social_account_id,
            "page_id": social.page_id if social else "",
            "page_name": (social.page_name if social and social.page_name else "صفحة مرتبطة"),
            "platform": social.platform if social else "facebook",
            "content_title": content.title if content else None,
            "content_category": content.category if content else None,
            "recurrence_rule": sched.recurrence_rule if sched else None,
            "platform_post_id": log.platform_post_id,
            "status": log.status,
            "error_message": log.error_message,
            "published_at": format_utc_iso(log.published_at),
        }
        for log, social, sched, content in log_rows
    ]
    by_cat = (
        db.query(ContentItem.category, func.count(ContentItem.id), func.sum(ContentItem.publish_count))
        .filter(ContentItem.workspace_id == ws.id)
        .group_by(ContentItem.category)
        .all()
    )
    by_verif = (
        db.query(ContentItem.verification_status, func.count(ContentItem.id))
        .filter(ContentItem.workspace_id == ws.id)
        .group_by(ContentItem.verification_status)
        .all()
    )
    return {
        "logs": logs,
        "by_category": [{"category": c, "total": t, "total_publishes": p or 0} for c, t, p in by_cat],
        "by_verification": [{"verification_status": v, "count": cnt} for v, cnt in by_verif],
    }


@router.get("/workspaces/{workspace_id}/analytics/export.csv")
def export_analytics_csv(ws: Workspace = Depends(get_owned_workspace), db: Session = Depends(get_db)):
    logs = (
        db.query(PublishLog)
        .filter(PublishLog.workspace_id == ws.id)
        .order_by(desc(PublishLog.published_at))
        .all()
    )
    buf = io.StringIO()
    buf.write("\ufeff")
    writer = csv.writer(buf)
    writer.writerow(["published_at", "status", "platform_post_id", "error_message"])
    for log in logs:
        writer.writerow([format_utc_iso(log.published_at) or "", log.status, log.platform_post_id, log.error_message])
    return Response(
        content=buf.getvalue(),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": 'attachment; filename="athar-ai2-publish-report.csv"'},
    )