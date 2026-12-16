import json
from datetime import datetime, timedelta, timezone
from typing import Generator

from sqlalchemy import create_engine, text
from sqlalchemy.orm import Session, sessionmaker

from app.core.config import get_settings
from app.core.security import encrypt_social_token
from app.db.models import (
    Base,
    ContentItem,
    PublishLog,
    PublishSchedule,
    SocialAccount,
    VerificationLog,
    Workspace,
)

REAL_PILOT_PAGE_ID = "1451526404715614"
REAL_PILOT_PAGE_NAME = "أثر طيب - لا ينقطع"
LEGACY_DEMO_PAGE_ID = "104829103847100"

settings = get_settings()
connect_args = {"check_same_thread": False} if settings.DATABASE_URL.startswith("sqlite") else {}
engine = create_engine(settings.DATABASE_URL, connect_args=connect_args, pool_pre_ping=True)
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)


def init_db() -> None:
    Base.metadata.create_all(bind=engine)
    if settings.DATABASE_URL.startswith("sqlite"):
        try:
            with engine.begin() as conn:
                cols = {
                    row[1]
                    for row in conn.execute(text("PRAGMA table_info(workspaces)")).fetchall()
                }
                if "deceased_name" not in cols:
                    conn.execute(text("ALTER TABLE workspaces ADD COLUMN deceased_name VARCHAR(180) NOT NULL DEFAULT ''"))
                if "contact_email" not in cols:
                    conn.execute(text("ALTER TABLE workspaces ADD COLUMN contact_email VARCHAR(255) NOT NULL DEFAULT ''"))
        except Exception:
            pass
    else:
        try:
            with engine.begin() as conn:
                conn.execute(text("ALTER TABLE workspaces ADD COLUMN IF NOT EXISTS deceased_name VARCHAR(180) NOT NULL DEFAULT ''"))
                conn.execute(text("ALTER TABLE workspaces ADD COLUMN IF NOT EXISTS contact_email VARCHAR(255) NOT NULL DEFAULT ''"))
                conn.execute(text("ALTER TABLE publish_schedule DROP CONSTRAINT IF EXISTS ck_sched_recurrence"))
                conn.execute(
                    text(
                        "ALTER TABLE publish_schedule ADD CONSTRAINT ck_sched_recurrence "
                        "CHECK (recurrence_rule IN ('once', 'daily', 'weekly', 'fajr_adhkar', 'morning_adhkar', 'evening_adhkar', 'friday_special'))"
                    )
                )
        except Exception:
            pass


def get_db() -> Generator[Session, None, None]:
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def migrate_legacy_page_bindings(db: Session, workspace_id: str) -> None:
    """Reassign any schedules/logs tied to legacy demo page 104829103847100 to real page 1451526404715614."""
    legacy_accounts = (
        db.query(SocialAccount)
        .filter(SocialAccount.workspace_id == workspace_id, SocialAccount.page_id == LEGACY_DEMO_PAGE_ID)
        .all()
    )
    real_acc = (
        db.query(SocialAccount)
        .filter(SocialAccount.workspace_id == workspace_id, SocialAccount.page_id == REAL_PILOT_PAGE_ID)
        .first()
    )

    changed = False
    if real_acc and (not real_acc.page_name or "وضع المحاكاة" in real_acc.page_name):
        real_acc.page_name = REAL_PILOT_PAGE_NAME
        changed = True

    if legacy_accounts:
        if real_acc:
            for legacy in legacy_accounts:
                db.query(PublishSchedule).filter(
                    PublishSchedule.workspace_id == workspace_id,
                    PublishSchedule.social_account_id == legacy.id,
                ).update({"social_account_id": real_acc.id}, synchronize_session=False)
                db.query(PublishLog).filter(
                    PublishLog.workspace_id == workspace_id,
                    PublishLog.social_account_id == legacy.id,
                ).update({"social_account_id": real_acc.id}, synchronize_session=False)
                db.delete(legacy)
                changed = True
        else:
            primary = legacy_accounts[0]
            primary.page_id = REAL_PILOT_PAGE_ID
            primary.page_name = REAL_PILOT_PAGE_NAME
            primary.connection_status = "disconnected"
            primary.encrypted_access_token = encrypt_social_token("PENDING_REAL_PAGE_TOKEN")
            changed = True
            for extra in legacy_accounts[1:]:
                db.query(PublishSchedule).filter(
                    PublishSchedule.workspace_id == workspace_id,
                    PublishSchedule.social_account_id == extra.id,
                ).update({"social_account_id": primary.id}, synchronize_session=False)
                db.query(PublishLog).filter(
                    PublishLog.workspace_id == workspace_id,
                    PublishLog.social_account_id == extra.id,
                ).update({"social_account_id": primary.id}, synchronize_session=False)
                db.delete(extra)

    if changed:
        db.commit()


SEED_ITEMS = [
    {
        "category": "quran",
        "title": "فضل الصدقة ومضاعفة الأجر",
        "body_text": "﴿مَّثَلُ الَّذِينَ يُنفِقُونَ أَمْوَالَهُمْ فِي سَبِيلِ اللَّهِ كَمَثَلِ حَبَّةٍ أَنبَتَتْ سَبْعَ سَنَابِلَ فِي كُلِّ سُنبُلَةٍ مِّائَةُ حَبَّةٍ ۗ وَاللَّهُ يُضَاعِفُ لِمَن يَشَاءُ ۗ وَاللَّهُ وَاسِعٌ عَلِيمٌ﴾",
        "source_reference": "سورة البقرة - الآية 261",
        "hadith_grade": "",
        "tags": "الصدقة,الإنفاق,القرآن",
        "verification_status": "verified",
        "notes": "آية قرآنية محكمة موثقة بالسورة ورقم الآية",
        "reasons": ["نص قرآني مطابق", "توثيق السورة ورقم الآية مكتمل"],
    },
    {
        "category": "quran",
        "title": "ألا بذكر الله تطمئن القلوب",
        "body_text": "﴿الَّذِينَ آمَنُوا وَتَطْمَئِنُّ قُلُوبُهُم بِذِكْرِ اللَّهِ ۗ أَلَا بِذِكْرِ اللَّهِ تَطْمَئِنُّ الْقُلُوبُ﴾",
        "source_reference": "سورة الرعد - الآية 28",
        "hadith_grade": "",
        "tags": "الذكر,الطمأنينة,القرآن",
        "verification_status": "verified",
        "notes": "آية قرآنية موثقة بسورة الرعد",
        "reasons": ["نص قرآني مطابق", "مرجع السورة والآية مكتمل"],
    },
    {
        "category": "hadith",
        "title": "الصدقة الجارية وأثرها بعد الممات",
        "body_text": "عن أبي هريرة رضي الله عنه أن رسول الله ﷺ قال: «إِذَا مَاتَ الإنْسَانُ انْقَطَعَ عنْه عَمَلُهُ إِلَّا مِن ثَلَاثَةٍ: إِلَّا مِن صَدَقَةٍ جَارِيَةٍ، أَوْ عِلْمٍ يُنْتَفَعُ بِهِ، أَوْ وَلَدٍ صَالِحٍ يَدْعُو لَهُ».",
        "source_reference": "صحيح مسلم - رقم 1631",
        "hadith_grade": "صحيح",
        "tags": "الصدقة الجارية,العلم,الدعاء",
        "verification_status": "verified",
        "notes": "حديث أصل في باب الصدقة الجارية",
        "reasons": ["مخرج في صحيح مسلم برقم 1631", "الدرجة: صحيح"],
    },
    {
        "category": "hadith",
        "title": "الدال على الخير كفاعله",
        "body_text": "عن أبي مسعود الأنصاري رضي الله عنه قال: قال رسول الله ﷺ: «مَن دَلَّ علَى خَيْرٍ فَلَهُ مِثْلُ أَجْرِ فَاعِلِهِ».",
        "source_reference": "صحيح مسلم - رقم 1893",
        "hadith_grade": "صحيح",
        "tags": "نشر الخير,الدعوة",
        "verification_status": "verified",
        "notes": "حديث صحيح",
        "reasons": ["مخرج في صحيح مسلم برقم 1893", "الدرجة: صحيح"],
    },
    {
        "category": "hadith",
        "title": "كلمتان خفيفتان على اللسان",
        "body_text": "عن أبي هريرة رضي الله عنه قال: قال النبي ﷺ: «كَلِمَتَانِ حَبِيبَتَانِ إِلَى الرَّحْمَنِ، خَفِيفَتَانِ عَلَى اللِّسَانِ، ثَقِيلَتَانِ فِي المِيزَانِ: سُبْحَانَ اللَّهِ وَبِحَمْدِهِ، سُبْحَانَ اللَّهِ العَظِيمِ».",
        "source_reference": "صحيح البخاري - رقم 7563",
        "hadith_grade": "متفق عليه",
        "tags": "التسبيح,الذكر",
        "verification_status": "verified",
        "notes": "متفق عليه",
        "reasons": ["مخرج في الصحيحين", "متفق عليه"],
    },
    {
        "category": "athkar_dua",
        "title": "سيد الاستغفار",
        "body_text": "«اللَّهُمَّ أَنْتَ رَبِّي لاَ إِلَهَ إِلَّا أَنْتَ، خَلَقْتَنِي وَأَنَا عَبْدُكَ، وَأَنَا عَلَى عَهْدِكَ وَوَعْدِكَ مَا اسْتَطَعْتُ، أَعُوذُ بِكَ مِنْ شَرِّ مَا صَنَعْتُ، أَبُوءُ لَكَ بِنِعْمَتِكَ عَلَيَّ، وَأَبُوءُ لَكَ بِذَنْبِي فَاغْفِرْ لِي، فَإِنَّهُ لاَ يَغْفِرُ الذُّنُوبَ إِلَّا أَنْتَ».",
        "source_reference": "صحيح البخاري - رقم 6306",
        "hadith_grade": "صحيح",
        "tags": "أذكار الصباح,الاستغفار",
        "verification_status": "verified",
        "notes": "سيد الاستغفار",
        "reasons": ["مخرج في صحيح البخاري رقم 6306"],
    },
    {
        "category": "athkar_dua",
        "title": "دعاء للفقيد بالمغفرة والرحمة",
        "body_text": "«اللَّهُمَّ اغْفِرْ لَهُ وَارْحَمْهُ، وَعَافِهِ وَاعْفُ عَنْهُ، وَأَكْرِمْ نُزُلَهُ، وَوَسِّعْ مُدْخَلَهُ، وَاغْسِلْهُ بِالْمَاءِ وَالثَّلْجِ وَالْبَرَدِ، وَنَقِّهِ مِنَ الْخَطَايَا كَمَا نَقَّيْتَ الثَّوْبَ الأَبْيَضَ مِنَ الدَّنَسِ».",
        "source_reference": "صحيح مسلم - رقم 963",
        "hadith_grade": "صحيح",
        "tags": "دعاء للميت,الصدقة الجارية",
        "verification_status": "verified",
        "notes": "دعاء نبوي مأثور للمتوفى",
        "reasons": ["مخرج في صحيح مسلم رقم 963"],
    },
    {
        "category": "sermon_quote",
        "title": "أثر الاستغفار في تفريج الهموم",
        "body_text": "قال الحسن البصري رحمه الله: «أكثروا من الاستغفار في بيوتكم، وعلى موائدكم، وفي طرقكم، وفي أسواقكم، وفي مجالسكم؛ فإنكم لا تدرون متى تنزل المغفرة».",
        "source_reference": "مصنف ابن أبي شيبة",
        "hadith_grade": "",
        "tags": "الاستغفار,السلف",
        "verification_status": "needs_review",
        "notes": "يتطلب مراجعة بشرية لتوثيق رقم الأثر",
        "reasons": ["قول منسوب للتابعين ينتظر اعتماد المشرف"],
    },
]


def seed_pilot_workspace(db: Session, owner_user_id: str, owner_email: str = "") -> Workspace:
    now = datetime.now(timezone.utc)
    ws = Workspace(
        owner_user_id=owner_user_id,
        name="أثر طيب | لا ينقطع",
        deceased_name="",
        dedication_note="صدقة جارية — اللهم اغفر له وارحمه واجعل هذا العمل خالصاً لوجهك الكريم أثراً طيباً لا ينقطع",
        contact_email=(owner_email or "").strip().lower(),
        timezone="Asia/Aden",
        engine_status="running",
        daily_post_limit=6,
    )
    db.add(ws)
    db.flush()

    social = SocialAccount(
        workspace_id=ws.id,
        platform="facebook",
        page_id=REAL_PILOT_PAGE_ID,
        page_name=REAL_PILOT_PAGE_NAME,
        encrypted_access_token=encrypt_social_token("PENDING_REAL_PAGE_TOKEN"),
        token_expires_at=None,
        connection_status="disconnected",
    )
    db.add(social)
    db.flush()

    seeded_content = []
    for idx, item in enumerate(SEED_ITEMS):
        c = ContentItem(
            workspace_id=ws.id,
            category=item["category"],
            title=item["title"],
            body_text=item["body_text"],
            source_reference=item["source_reference"],
            hadith_grade=item["hadith_grade"],
            tags=item["tags"],
            verification_status=item["verification_status"],
            publish_count=1 if idx == 0 else 0,
            last_published_at=(now - timedelta(hours=4)) if idx == 0 else None,
        )
        db.add(c)
        db.flush()
        seeded_content.append(c)

        vlog = VerificationLog(
            workspace_id=ws.id,
            content_id=c.id,
            checked_by="athar_verify_ai",
            status=item["verification_status"],
            reasons=json.dumps(item["reasons"], ensure_ascii=False),
            reviewer_notes=item["notes"],
        )
        db.add(vlog)

    hist_sched = PublishSchedule(
        workspace_id=ws.id,
        content_id=seeded_content[0].id,
        social_account_id=social.id,
        scheduled_for=now - timedelta(hours=4),
        recurrence_rule="daily",
        status="published",
    )
    db.add(hist_sched)
    db.flush()

    db.add(
        PublishLog(
            workspace_id=ws.id,
            schedule_id=hist_sched.id,
            social_account_id=social.id,
            platform_post_id=f"{REAL_PILOT_PAGE_ID}_seed_01",
            status="success",
            published_at=now - timedelta(hours=4),
        )
    )

    db.add(
        PublishSchedule(
            workspace_id=ws.id,
            content_id=seeded_content[2].id,
            social_account_id=social.id,
            scheduled_for=now + timedelta(hours=3),
            recurrence_rule="evening_adhkar",
            status="pending",
        )
    )

    db.commit()
    db.refresh(ws)
    return ws
