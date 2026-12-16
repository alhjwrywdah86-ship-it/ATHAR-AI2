import json
from typing import Generator

from sqlalchemy import create_engine, text
from sqlalchemy.orm import Session, sessionmaker

from app.core.config import get_settings
from app.db.models import Base, ContentItem, VerificationLog, Workspace

DEFAULT_WORKSPACE_NAME = "مساحة الصدقة الجارية"
DEFAULT_DEDICATION_NOTE = "اللهم تقبّل هذا العمل واجعله علماً يُنتفع به وأثراً طيباً لا ينقطع"
DEFAULT_GET_COPY_URL = "https://wa.me/967717763050"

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
                if "show_deceased_field" not in cols:
                    conn.execute(text("ALTER TABLE workspaces ADD COLUMN show_deceased_field BOOLEAN NOT NULL DEFAULT 1"))
                if "deceased_name" not in cols:
                    conn.execute(text("ALTER TABLE workspaces ADD COLUMN deceased_name VARCHAR(180) NOT NULL DEFAULT ''"))
                if "contact_email" not in cols:
                    conn.execute(text("ALTER TABLE workspaces ADD COLUMN contact_email VARCHAR(255) NOT NULL DEFAULT ''"))
                if "get_copy_url" not in cols:
                    conn.execute(text("ALTER TABLE workspaces ADD COLUMN get_copy_url VARCHAR(500) NOT NULL DEFAULT ''"))
        except Exception:
            pass
    else:
        try:
            with engine.begin() as conn:
                conn.execute(text("ALTER TABLE workspaces ADD COLUMN IF NOT EXISTS show_deceased_field BOOLEAN NOT NULL DEFAULT TRUE"))
                conn.execute(text("ALTER TABLE workspaces ADD COLUMN IF NOT EXISTS deceased_name VARCHAR(180) NOT NULL DEFAULT ''"))
                conn.execute(text("ALTER TABLE workspaces ADD COLUMN IF NOT EXISTS contact_email VARCHAR(255) NOT NULL DEFAULT ''"))
                conn.execute(text("ALTER TABLE workspaces ADD COLUMN IF NOT EXISTS get_copy_url VARCHAR(500) NOT NULL DEFAULT ''"))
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


STARTER_CONTENT_LIBRARY = [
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
        "category": "quran",
        "title": "الدعاء للمؤمنين والمغفرة",
        "body_text": "﴿رَبَّنَا اغْفِرْ لَنَا وَلِإِخْوَانِنَا الَّذِينَ سَبَقُونَا بِالْإِيمَانِ وَلَا تَجْعَلْ فِي قُلُوبِنَا غِلًّا لِّلَّذِينَ آمَنُوا رَبَّنَا إِنَّكَ رَءُوفٌ رَّحِيمٌ﴾",
        "source_reference": "سورة الحشر - الآية 10",
        "hadith_grade": "",
        "tags": "الدعاء,المغفرة,القرآن",
        "verification_status": "verified",
        "notes": "دعاء قرآني مبارك للراحلين والمؤمنين",
        "reasons": ["نص قرآني مطابق", "توثيق سورة الحشر الآية 10"],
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
        "title": "دعاء جامع للمغفرة والرحمة",
        "body_text": "«اللَّهُمَّ اغْفِرْ لَهُ وَارْحَمْهُ، وَعَافِهِ وَاعْفُ عَنْهُ، وَأَكْرِمْ نُزُلَهُ، وَوَسِّعْ مُدْخَلَهُ، وَاغْسِلْهُ بِالْمَاءِ وَالثَّلْجِ وَالْبَرَدِ، وَنَقِّهِ مِنَ الْخَطَايَا كَمَا نَقَّيْتَ الثَّوْبَ الأَبْيَضَ مِنَ الدَّنَسِ».",
        "source_reference": "صحيح مسلم - رقم 963",
        "hadith_grade": "صحيح",
        "tags": "الدعاء,الصدقة الجارية",
        "verification_status": "verified",
        "notes": "دعاء نبوي مأثور",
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
        "notes": "يتطلب مراجعة بشرية لتوثيق رقم الأثر قبل النشر",
        "reasons": ["قول منسوب للتابعين ينتظر اعتماد المشرف"],
    },
]


def seed_starter_workspace(db: Session, owner_user_id: str, owner_email: str = "") -> Workspace:
    """Create a clean white-label starter workspace with verified Islamic content and zero demo accounts/logs."""
    ws = Workspace(
        owner_user_id=owner_user_id,
        name=DEFAULT_WORKSPACE_NAME,
        show_deceased_field=True,
        deceased_name="",
        dedication_note=DEFAULT_DEDICATION_NOTE,
        contact_email=(owner_email or "").strip().lower(),
        get_copy_url=DEFAULT_GET_COPY_URL,
        timezone="Asia/Aden",
        engine_status="running",
        daily_post_limit=6,
    )
    db.add(ws)
    db.flush()

    for item in STARTER_CONTENT_LIBRARY:
        c = ContentItem(
            workspace_id=ws.id,
            category=item["category"],
            title=item["title"],
            body_text=item["body_text"],
            source_reference=item["source_reference"],
            hadith_grade=item["hadith_grade"],
            tags=item["tags"],
            verification_status=item["verification_status"],
            publish_count=0,
            last_published_at=None,
        )
        db.add(c)
        db.flush()

        db.add(
            VerificationLog(
                workspace_id=ws.id,
                content_id=c.id,
                checked_by="athar_verify_ai",
                status=item["verification_status"],
                reasons=json.dumps(item["reasons"], ensure_ascii=False),
                reviewer_notes=item["notes"],
            )
        )

    db.commit()
    db.refresh(ws)
    return ws