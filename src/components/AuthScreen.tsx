import React, { useState } from 'react';
import { ShieldCheck, BookOpenCheck, Sparkles } from 'lucide-react';
import { apiRequest } from '../api';
import { UserProfile, Workspace } from '../types';

interface AuthScreenProps {
  needsSetup: boolean;
  onAuthenticated: (data: {
    access_token: string;
    user: UserProfile;
    workspaces: Workspace[];
  }) => void;
}

export const AuthScreen: React.FC<AuthScreenProps> = ({ needsSetup, onAuthenticated }) => {
  const [mode, setMode] = useState<'login' | 'register'>(needsSetup ? 'register' : 'login');
  const [fullName, setFullName] = useState(needsSetup ? 'مشرف أثر طيب' : '');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      if (mode === 'register') {
        const res = await apiRequest<{
          access_token: string;
          user: UserProfile;
          workspaces: Workspace[];
        }>('/api/v1/auth/register', null, {
          method: 'POST',
          body: JSON.stringify({ full_name: fullName, email, password })
        });
        onAuthenticated(res);
      } else {
        const res = await apiRequest<{
          access_token: string;
          user: UserProfile;
          workspaces: Workspace[];
        }>('/api/v1/auth/login', null, {
          method: 'POST',
          body: JSON.stringify({ email, password })
        });
        onAuthenticated(res);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر إتمام العملية');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#f5f7f6] flex flex-col justify-center items-center px-4 py-10">
      <div className="w-full max-w-4xl grid grid-cols-1 lg:grid-cols-12 bg-white border border-emerald-950/10 rounded-xl overflow-hidden">
        {/* Editorial Side Panel */}
        <div className="lg:col-span-5 bg-[#14532d] text-white p-8 flex flex-col justify-between">
          <div>
            <p className="text-sm text-amber-300 font-semibold">ATHAR AI · منصة أثر</p>
            <h1 className="mt-3 text-3xl font-extrabold leading-snug font-cairo" style={{ textWrap: 'balance' }}>
              اجعل الخير أثراً لا ينقطع
            </h1>
            <p className="mt-4 text-sm text-emerald-100/90 leading-relaxed">
              منصة نشر إيماني آلي متعددة المساحات مصممة كصدقة جارية، مع مدقق شرعي ثلاثي المراحل لحفظ قدسية النصوص ومنع الاختلاق، ومصمم بطاقات دعوية مدمج.
            </p>
          </div>

          <div className="mt-10 pt-6 border-t border-white/15 space-y-4 text-sm text-emerald-50">
            <div className="flex items-start gap-3">
              <ShieldCheck className="w-5 h-5 text-amber-300 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold">توثيق شرعي صارم</p>
                <p className="text-xs text-emerald-100/80 mt-0.5">
                  لا ينشر المحرك أي نص ما لم يجتز فحص المصدر والدرجة.
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <BookOpenCheck className="w-5 h-5 text-amber-300 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold">مساحة «أثر طيب | لا ينقطع»</p>
                <p className="text-xs text-emerald-100/80 mt-0.5">
                  تُنشأ تلقائياً كصدقة جارية مهيأة بمكتبة موثقة جاهزة للعمل.
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Auth Form Panel */}
        <div className="lg:col-span-7 p-8">
          <div className="flex items-center justify-between border-b border-slate-200 pb-4">
            <div>
              <h2 className="text-xl font-bold text-slate-900">
                {needsSetup && mode === 'register'
                  ? 'التهيئة الأولى لحساب المشرف'
                  : mode === 'register'
                    ? 'إنشاء حساب جديد'
                    : 'تسجيل الدخول إلى مساحتك'}
              </h2>
              <p className="text-xs text-slate-500 mt-1">
                {needsSetup && mode === 'register'
                  ? 'أنشئ حسابك لتفعيل مساحة «أثر طيب | لا ينقطع» والبدء فوراً'
                  : 'أدخل بياناتك للوصول إلى مساحات الصدقة الجارية الخاصة بك'}
              </p>
            </div>
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg shrink-0">
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setError('');
                }}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  mode === 'login' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                دخول
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('register');
                  setError('');
                }}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  mode === 'register' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                حساب جديد
              </button>
            </div>
          </div>

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            {mode === 'register' && (
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">الاسم الكامل</label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="مثال: عبد الله السالم"
                  className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#14532d]"
                />
              </div>
            )}

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1.5">البريد الإلكتروني</label>
              <input
                type="email"
                required
                dir="ltr"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@example.com"
                className="w-full px-3.5 py-2.5 text-sm text-left bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#14532d]"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1.5">كلمة المرور</label>
              <input
                type="password"
                required
                minLength={6}
                dir="ltr"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="6 أحرف على الأقل"
                className="w-full px-3.5 py-2.5 text-sm text-left bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#14532d]"
              />
            </div>

            {error && (
              <div className="p-3 text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 px-4 bg-[#14532d] hover:bg-[#114525] disabled:opacity-60 text-white text-sm font-semibold rounded-lg transition-colors flex items-center justify-center gap-2"
            >
              <Sparkles className="w-4 h-4" />
              <span>
                {loading
                  ? 'جاري المعالجة...'
                  : mode === 'register'
                    ? 'إنشاء الحساب وتفعيل مساحة أثر طيب'
                    : 'تسجيل الدخول'}
              </span>
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
