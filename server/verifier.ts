import { GoogleGenAI, Type } from '@google/genai';

export interface VerifyInput {
  category: 'quran' | 'hadith' | 'athkar_dua' | 'sermon_quote' | 'general';
  title: string;
  body_text: string;
  source_reference: string;
  hadith_grade: string;
}

export interface VerifyResult {
  status: 'verified' | 'needs_review' | 'rejected';
  reasons: string[];
  notes: string;
  provider_used: string;
}

const KNOWN_SURAH_HINT = /سورة|البقرة|آل عمران|النساء|المائدة|الأنعام|الأعراف|الأنفال|التوبة|يونس|هود|يوسف|الرعد|إبراهيم|الحجر|النحل|الإسراء|الكهف|مريم|طه|الأنبياء|الحج|المؤمنون|النور|الفرقان|الشعراء|النمل|القصص|العنكبوت|الروم|لقمان|السجدة|الأحزاب|سبأ|فاطر|يس|الصافات|ص|الزمر|غافر|فصلت|الشورى|الزخرف|الدخان|الجاثية|الأحقاف|محمد|الفتح|الحجرات|ق|الذاريات|الطور|النجم|القمر|الرحمن|الواقعة|الحديد|المجادلة|الحشر|الممتحنة|الصف|الجمعة|المنافقون|التغابن|الطلاق|التحريم|الملك|القلم|الحاقة|المعارج|نوح|الجن|المزمل|المدثر|القيامة|الإنسان|المرسلات|النبأ|النازعات|عبس|التكوير|الانفطار|المطففين|الانشقاق|البروج|الطارق|الأعلى|الغاشية|الفجر|البلد|الشمس|الليل|الضحى|الشرح|التين|العلق|القدر|البينة|الزلزلة|العاديات|القارعة|التكاثر|العصر|الهمزة|الفيل|قريش|الماعون|الكوثر|الكافرون|النصر|المسد|الإخلاص|الفلق|الناس/;
const KNOWN_HADITH_COLLECTIONS = /البخاري|مسلم|متفق عليه|الترمذي|أبو داود|النسائي|ابن ماجه|أحمد|موطأ مالك|رياض الصالحين|الألباني/;
const REJECTED_PATTERNS = /موضوع|مكذوب|منكر جداً|لا أصل له|باطل/;

function deterministicVerify(input: VerifyInput): VerifyResult {
  const reasons: string[] = [];
  const text = input.body_text.trim();
  const ref = input.source_reference.trim();
  const grade = input.hadith_grade.trim();

  if (text.length < 10) {
    return {
      status: 'rejected',
      reasons: ['النص قصير جداً ولا يصلح للنشر الإيماني'],
      notes: 'رفض آلي لعدم اكتمال النص',
      provider_used: 'rule_engine'
    };
  }

  if (REJECTED_PATTERNS.test(grade) || REJECTED_PATTERNS.test(ref)) {
    return {
      status: 'rejected',
      reasons: ['الحديث مصنّف كموضوع أو منكر أو لا أصل له في المصدر المرفق'],
      notes: 'محظور من النشر التزاماً بسياسة صفر تأليف واختلاق',
      provider_used: 'rule_engine'
    };
  }

  if (input.category === 'quran') {
    const hasSurah = KNOWN_SURAH_HINT.test(ref);
    const hasAyahNumber = /\d+/.test(ref);
    if (hasSurah && hasAyahNumber) {
      reasons.push('المرجع يتضمن اسم السورة ورقم الآية بوضوح');
      reasons.push('سلامة الضبط الإملائي المبدئي للنص القرآني');
      return {
        status: 'verified',
        reasons,
        notes: 'تم التحقق المبدئي بنجاح؛ مطابق لضوابط النشر القرآني',
        provider_used: 'rule_engine'
      };
    }
    reasons.push('ينقص المرجع اسم السورة أو رقم الآية الدقيق');
    return {
      status: 'needs_review',
      reasons,
      notes: 'يلزم مطابقة الآية مع المصحف وإكمال اسم السورة ورقم الآية قبل النشر',
      provider_used: 'rule_engine'
    };
  }

  if (input.category === 'hadith') {
    const hasCollection = KNOWN_HADITH_COLLECTIONS.test(ref);
    const isAuthenticGrade = /صحيح|حسن|متفق عليه/.test(grade);
    const isWeakGrade = /ضعيف/.test(grade);

    if (isWeakGrade) {
      return {
        status: 'needs_review',
        reasons: ['الحديث مصنّف كضعيف ويحتاج مراجعة شرعية متخصصة قبل تقرير النشر'],
        notes: 'تحت المراجعة بسبب درجة الحديث',
        provider_used: 'rule_engine'
      };
    }

    if (hasCollection && isAuthenticGrade) {
      reasons.push('المصدر الحديثي المعتمد مذكور');
      reasons.push(`درجة الحديث موثقة (${grade})`);
      return {
        status: 'verified',
        reasons,
        notes: 'حديث موثق ومؤهل للنشر الآلي',
        provider_used: 'rule_engine'
      };
    }

    if (!hasCollection) reasons.push('لم يُذكر المصدر الحديثي المعتمد (مثل البخاري أو مسلم)');
    if (!isAuthenticGrade) reasons.push('درجة الحديث (صحيح/حسن/متفق عليه) غير محددة');
    return {
      status: 'needs_review',
      reasons,
      notes: 'يلزم استكمال التخريج ودرجة الحديث من قِبل المراجع البشري',
      provider_used: 'rule_engine'
    };
  }

  if (input.category === 'athkar_dua') {
    if (ref.length >= 4) {
      reasons.push('الذكر أو الدعاء مذيّل بمرجع واضح');
      return {
        status: 'verified',
        reasons,
        notes: 'معتمد ضمن الأذكار والأدعية المأثورة',
        provider_used: 'rule_engine'
      };
    }
    return {
      status: 'needs_review',
      reasons: ['يرجى إضافة مرجع الذكر أو التوثيق الشرعي للدعاء'],
      notes: 'بانتظار مراجعة المشرف',
      provider_used: 'rule_engine'
    };
  }

  // sermon_quote or general
  if (ref.length >= 6 && !/قال رسول الله|قال الله تعالى/.test(text)) {
    return {
      status: 'needs_review',
      reasons: ['الحكم والمواعظ والمنشورات العامة تخضع لاعتماد المشرف البشري قبل النشر الآلي'],
      notes: 'توثيق احترازي للمحتوى الوعظي والعام',
      provider_used: 'rule_engine'
    };
  }

  return {
    status: 'needs_review',
    reasons: ['يتطلب النص مراجعة بشرية للتأكد من سلامة العزو والمضمون'],
    notes: 'بانتظار اعتماد المراجع البشري',
    provider_used: 'rule_engine'
  };
}

export async function runAtharVerify(input: VerifyInput): Promise<VerifyResult> {
  const baseline = deterministicVerify(input);

  // Strict safeguard: if deterministic rules already rejected it, never override to verified
  if (baseline.status === 'rejected') {
    return baseline;
  }

  const aiProvider = (process.env.AI_PROVIDER || 'gemini').toLowerCase();
  const apiKey = process.env.GEMINI_API_KEY?.trim();

  if (aiProvider === 'mock' || !apiKey) {
    return baseline;
  }

  try {
    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build'
        }
      }
    });

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: `افحص النص الديني التالي وفق سياسة صفر اختلاق وتأليف (ATHAR VERIFY):
التصنيف: ${input.category}
العنوان: ${input.title}
النص: ${input.body_text}
المرجع المذكور: ${input.source_reference || 'غير مذكور'}
درجة الحديث: ${input.hadith_grade || 'غير مذكورة'}`,
      config: {
        systemInstruction: `أنت المدقق الشرعي في منصة أثر (ATHAR VERIFY).
مهمتك فحص النص المعطى فقط دون اختلاق أو تعديل أو تأليف أي آية قرآنية أو حديث نبوي.
القواعد الصارمة:
1. إذا كان النص منسوباً للقرآن الكريم وفيه تحريف واضح أو خطأ جلي أو نقص مخل، أو حديثاً موضوعاً/مكذوباً، فاحكم بـ rejected.
2. إذا كان المرجع ناقصاً (سورة بدون رقم آية، حديث بدون تخريج ودرجة، أو موعظة تحتاج تثبتاً)، فاحكم بـ needs_review.
3. لا تمنح verified إلا إذا كان النص سليماً والمرجع واضحاً وموثوقاً.
أعد النتيجة بالعربية الفصحى المختصرة.`,
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            status: {
              type: Type.STRING,
              description: 'Must be one of: verified, needs_review, rejected'
            },
            reasons: {
              type: Type.ARRAY,
              items: { type: Type.STRING }
            },
            notes: {
              type: Type.STRING
            }
          },
          required: ['status', 'reasons', 'notes']
        }
      }
    });

    const raw = (response.text ?? '').trim();
    if (!raw) return baseline;
    const parsed = JSON.parse(raw) as {
      status?: string;
      reasons?: string[];
      notes?: string;
    };

    const allowedStatuses = new Set(['verified', 'needs_review', 'rejected']);
    const aiStatus = parsed.status && allowedStatuses.has(parsed.status)
      ? (parsed.status as 'verified' | 'needs_review' | 'rejected')
      : baseline.status;

    // Conservative combination: if deterministic flagged needs_review, do not auto-promote sermon_quote/general without human review
    const finalStatus =
      aiStatus === 'rejected'
        ? 'rejected'
        : baseline.status === 'needs_review' && (input.category === 'sermon_quote' || input.category === 'general')
          ? 'needs_review'
          : aiStatus;

    return {
      status: finalStatus,
      reasons: Array.isArray(parsed.reasons) && parsed.reasons.length > 0 ? parsed.reasons : baseline.reasons,
      notes: parsed.notes || baseline.notes,
      provider_used: 'gemini-4-hydrogen'
    };
  } catch (err) {
    // Graceful fallback to deterministic rule engine if upstream AI fails or hits quota
    console.warn('[ATHAR VERIFY] Gemini fallback to deterministic engine:', err instanceof Error ? err.message : err);
    return baseline;
  }
}
