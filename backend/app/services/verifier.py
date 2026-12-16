import json
import re
from dataclasses import dataclass
from typing import List

import httpx

from app.core.config import get_settings

SURAH_PATTERN = re.compile(
    r"سورة|البقرة|آل عمران|النساء|المائدة|الأنعام|الأعراف|التوبة|يونس|يوسف|الرعد|النحل|الإسراء|الكهف|مريم|طه|النور|الزمر|الحشر|الملك|الإخلاص|الفلق|الناس"
)
HADITH_COLLECTIONS = re.compile(
    r"البخاري|مسلم|متفق عليه|الترمذي|أبو داود|النسائي|ابن ماجه|أحمد|موطأ مالك|رياض الصالحين|الألباني"
)
REJECTED_PATTERNS = re.compile(r"موضوع|مكذوب|منكر جداً|لا أصل له|باطل")


@dataclass
class VerificationResult:
    status: str  # verified | needs_review | rejected
    reasons: List[str]
    notes: str
    provider_used: str


def deterministic_verify(
    category: str,
    title: str,
    body_text: str,
    source_reference: str,
    hadith_grade: str,
) -> VerificationResult:
    text = body_text.strip()
    ref = source_reference.strip()
    grade = hadith_grade.strip()

    if len(text) < 10:
        return VerificationResult(
            status="rejected",
            reasons=["النص قصير جداً ولا يصلح للنشر"],
            notes="رفض آلي لعدم اكتمال النص",
            provider_used="rule_engine",
        )

    if REJECTED_PATTERNS.search(grade) or REJECTED_PATTERNS.search(ref):
        return VerificationResult(
            status="rejected",
            reasons=["الحديث مصنف كموضوع أو مكذوب أو لا أصل له"],
            notes="محظور التزاماً بسياسة صفر اختلاق",
            provider_used="rule_engine",
        )

    if category == "quran":
        if SURAH_PATTERN.search(ref) and re.search(r"\d+", ref):
            return VerificationResult(
                status="verified",
                reasons=["اسم السورة ورقم الآية مذكوران بوضوح"],
                notes="تم التحقق المبدئي بنجاح",
                provider_used="rule_engine",
            )
        return VerificationResult(
            status="needs_review",
            reasons=["ينقص المرجع اسم السورة أو رقم الآية الدقيق"],
            notes="يلزم إكمال مرجع السورة والآية",
            provider_used="rule_engine",
        )

    if category == "hadith":
        if "ضعيف" in grade:
            return VerificationResult(
                status="needs_review",
                reasons=["الحديث ضعيف ويحتاج مراجعة شرعية متخصصة"],
                notes="تحت المراجعة",
                provider_used="rule_engine",
            )
        has_collection = bool(HADITH_COLLECTIONS.search(ref))
        has_grade = bool(re.search(r"صحيح|حسن|متفق عليه", grade))
        if has_collection and has_grade:
            return VerificationResult(
                status="verified",
                reasons=["المصدر الحديثي المعتمد مذكور", f"الدرجة: {grade}"],
                notes="حديث موثق ومؤهل للنشر الآلي",
                provider_used="rule_engine",
            )
        reasons = []
        if not has_collection:
            reasons.append("المصدر الحديثي غير محدد")
        if not has_grade:
            reasons.append("درجة الحديث غير محددة")
        return VerificationResult(
            status="needs_review",
            reasons=reasons,
            notes="يتطلب مراجعة بشرية لتأكيد التخريج والدرجة",
            provider_used="rule_engine",
        )

    if category == "athkar_dua" and len(ref) >= 4:
        return VerificationResult(
            status="verified",
            reasons=["الذكر أو الدعاء مذيّل بمرجع واضح"],
            notes="معتمد ضمن الأذكار المأثورة",
            provider_used="rule_engine",
        )

    return VerificationResult(
        status="needs_review",
        reasons=["يتطلب النص اعتماد المراجع البشري قبل النشر الآلي"],
        notes="بانتظار مراجعة المشرف",
        provider_used="rule_engine",
    )


async def run_athar_verify(
    category: str,
    title: str,
    body_text: str,
    source_reference: str,
    hadith_grade: str,
) -> VerificationResult:
    baseline = deterministic_verify(category, title, body_text, source_reference, hadith_grade)
    if baseline.status == "rejected":
        return baseline

    settings = get_settings()
    provider = settings.AI_PROVIDER.lower().strip()

    if provider == "gemini" and settings.GEMINI_API_KEY:
        try:
            url = (
                "https://generativelanguage.googleapis.com/v1beta/models/"
                f"gemini-2.5-flash:generateContent?key={settings.GEMINI_API_KEY}"
            )
            prompt = (
                f"افحص النص التالي وفق سياسة صفر اختلاق (ATHAR VERIFY). "
                f"أعد JSON فقط بالحقول status (verified|needs_review|rejected), reasons (list), notes (string).\n"
                f"التصنيف: {category}\nالعنوان: {title}\nالنص: {body_text}\n"
                f"المرجع: {source_reference}\nالدرجة: {hadith_grade}"
            )
            async with httpx.AsyncClient(timeout=15.0) as client:
                resp = await client.post(
                    url,
                    json={
                        "contents": [{"parts": [{"text": prompt}]}],
                        "generationConfig": {"responseMimeType": "application/json"},
                    },
                )
                if resp.status_code == 200:
                    data = resp.json()
                    text_out = data["candidates"][0]["content"]["parts"][0]["text"]
                    parsed = json.loads(text_out)
                    status = parsed.get("status", baseline.status)
                    if status in {"verified", "needs_review", "rejected"}:
                        return VerificationResult(
                            status=status,
                            reasons=parsed.get("reasons") or baseline.reasons,
                            notes=parsed.get("notes") or baseline.notes,
                            provider_used="gemini",
                        )
        except Exception:
            pass

    if provider == "openai_compatible" and settings.OPENAI_COMPATIBLE_BASE_URL and settings.OPENAI_COMPATIBLE_API_KEY:
        try:
            endpoint = settings.OPENAI_COMPATIBLE_BASE_URL.rstrip("/") + "/chat/completions"
            async with httpx.AsyncClient(timeout=15.0) as client:
                resp = await client.post(
                    endpoint,
                    headers={"Authorization": f"Bearer {settings.OPENAI_COMPATIBLE_API_KEY}"},
                    json={
                        "model": settings.OPENAI_COMPATIBLE_MODEL,
                        "response_format": {"type": "json_object"},
                        "messages": [
                            {
                                "role": "system",
                                "content": "أنت المدقق الشرعي ATHAR VERIFY. أعد JSON فقط بالحقول status, reasons, notes ولا تخترع آيات أو أحاديث.",
                            },
                            {
                                "role": "user",
                                "content": f"التصنيف: {category}\nالنص: {body_text}\nالمرجع: {source_reference}\nالدرجة: {hadith_grade}",
                            },
                        ],
                    },
                )
                if resp.status_code == 200:
                    content = resp.json()["choices"][0]["message"]["content"]
                    parsed = json.loads(content)
                    status = parsed.get("status", baseline.status)
                    if status in {"verified", "needs_review", "rejected"}:
                        return VerificationResult(
                            status=status,
                            reasons=parsed.get("reasons") or baseline.reasons,
                            notes=parsed.get("notes") or baseline.notes,
                            provider_used="openai_compatible",
                        )
        except Exception:
            pass

    return baseline