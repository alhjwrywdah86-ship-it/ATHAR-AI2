import React, { useCallback, useEffect, useState } from 'react';
import {
  LayoutDashboard,
  BookOpen,
  ShieldCheck,
  Palette,
  CalendarClock,
  BarChart3,
  HelpCircle,
  Plus,
  LogOut,
  Menu,
  X
} from 'lucide-react';
import { apiRequest } from './api';
import {
  CardDesign,
  ContentItem,
  DashboardData,
  ScheduleItem,
  SocialAccount,
  UserProfile,
  Workspace
} from './types';
import { AuthScreen } from './components/AuthScreen';
import { DashboardView } from './components/DashboardView';
import { LibraryView } from './components/LibraryView';
import { VerifierView } from './components/VerifierView';
import { CardDesignerView } from './components/CardDesignerView';
import { SchedulerView } from './components/SchedulerView';
import { AnalyticsView } from './components/AnalyticsView';
import { GuideView } from './components/GuideView';

type TabId = 'dashboard' | 'library' | 'verifier' | 'cards' | 'scheduler' | 'analytics' | 'guide';

const NAV_ITEMS: Array<{ id: TabId; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'dashboard', label: 'لوحة التحكم', icon: LayoutDashboard },
  { id: 'library', label: 'مكتبة المحتوى', icon: BookOpen },
  { id: 'verifier', label: 'المدقق الشرعي', icon: ShieldCheck },
  { id: 'cards', label: 'مصمم البطاقات', icon: Palette },
  { id: 'scheduler', label: 'الصفحات والجدولة', icon: CalendarClock },
  { id: 'analytics', label: 'التحليلات والسجلات', icon: BarChart3 },
  { id: 'guide', label: 'دليل الاستخدام', icon: HelpCircle }
];

export default function App() {
  const [booting, setBooting] = useState(true);
  const [needsSetup, setNeedsSetup] = useState(false);

  // Security: Keep JWT token strictly in React memory (never localStorage)
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [activeWorkspaceId, setActiveWorkspaceId] = useState<string>('');

  const [activeTab, setActiveTab] = useState<TabId>('dashboard');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  // Workspace data
  const [dashboard, setDashboard] = useState<DashboardData | null>(null);
  const [items, setItems] = useState<ContentItem[]>([]);
  const [accounts, setAccounts] = useState<SocialAccount[]>([]);
  const [schedules, setSchedules] = useState<ScheduleItem[]>([]);
  const [cards, setCards] = useState<CardDesign[]>([]);
  const [loadingWorkspace, setLoadingWorkspace] = useState(false);

  // Cross-module bridges
  const [cardDesignerContentId, setCardDesignerContentId] = useState<string | null>(null);
  const [attachedCardId, setAttachedCardId] = useState<string | null>(null);

  // Create workspace modal
  const [showNewWsModal, setShowNewWsModal] = useState(false);
  const [newWsName, setNewWsName] = useState('');
  const [newWsDeceased, setNewWsDeceased] = useState('');
  const [newWsNote, setNewWsNote] = useState('صدقة جارية — اللهم تقبّل هذا العمل واجعله أثراً طيباً لا ينقطع');
  const [newWsEmail, setNewWsEmail] = useState('');
  const [newWsLimit, setNewWsLimit] = useState(6);
  const [creatingWs, setCreatingWs] = useState(false);

  // Toast message
  const [toast, setToast] = useState<{ msg: string; isError?: boolean } | null>(null);

  const notify = useCallback((msg: string, isError = false) => {
    setToast({ msg, isError });
    window.setTimeout(() => {
      setToast((curr) => (curr?.msg === msg ? null : curr));
    }, 4500);
  }, []);

  useEffect(() => {
    apiRequest<{ needsSetup: boolean }>('/api/v1/auth/status', null)
      .then((res) => setNeedsSetup(res.needsSetup))
      .catch(() => setNeedsSetup(false))
      .finally(() => setBooting(false));
  }, []);

  const loadWorkspaceData = useCallback(async () => {
    if (!token || !activeWorkspaceId) return;
    setLoadingWorkspace(true);
    try {
      const [dashRes, contentRes, accRes, schedRes, cardsRes] = await Promise.all([
        apiRequest<DashboardData>(`/api/v1/workspaces/${activeWorkspaceId}/dashboard`, token),
        apiRequest<{ items: ContentItem[] }>(`/api/v1/workspaces/${activeWorkspaceId}/content`, token),
        apiRequest<{ accounts: SocialAccount[] }>(`/api/v1/workspaces/${activeWorkspaceId}/social-accounts`, token),
        apiRequest<{ schedules: ScheduleItem[] }>(`/api/v1/workspaces/${activeWorkspaceId}/schedules`, token),
        apiRequest<{ cards: CardDesign[] }>(`/api/v1/workspaces/${activeWorkspaceId}/cards`, token)
      ]);
      setDashboard(dashRes);
      setItems(contentRes.items);
      setAccounts(accRes.accounts);
      setSchedules(schedRes.schedules);
      setCards(cardsRes.cards);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'تعذر تحميل بيانات المساحة', true);
    } finally {
      setLoadingWorkspace(false);
    }
  }, [token, activeWorkspaceId, notify]);

  useEffect(() => {
    loadWorkspaceData();
  }, [loadWorkspaceData]);

  async function handleEngineAction(action: 'start' | 'pause' | 'resume' | 'stop' | 'retry_failed') {
    if (!token || !activeWorkspaceId) return;
    try {
      const res = await apiRequest<{ message: string }>(
        `/api/v1/workspaces/${activeWorkspaceId}/engine/${action}`,
        token,
        { method: 'POST' }
      );
      notify(res.message);
      await loadWorkspaceData();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'تعذر تنفيذ أمر المحرك', true);
    }
  }

  async function handleUpdateWorkspaceSettings(payload: {
    name: string;
    deceased_name: string;
    dedication_note: string;
    contact_email: string;
    update_account_email?: boolean;
    timezone: string;
    daily_post_limit: number;
  }) {
    if (!token || !activeWorkspaceId) return;
    const res = await apiRequest<{
      saved?: boolean;
      message?: string;
      workspace: Workspace;
      user?: UserProfile;
      access_token?: string;
    }>(`/api/v1/workspaces/${activeWorkspaceId}/settings`, token, {
      method: 'PATCH',
      body: JSON.stringify(payload)
    });

    if (res.access_token) {
      setToken(res.access_token);
    }
    if (res.user) {
      setUser(res.user);
    }
    if (res.workspace) {
      setWorkspaces((prev) => prev.map((w) => (w.id === res.workspace.id ? res.workspace : w)));
      setDashboard((prev) => (prev ? { ...prev, workspace: res.workspace } : prev));
    }
    notify(res.message || 'تم حفظ بيانات المساحة والإعدادات بنجاح');
    await loadWorkspaceData();
  }

  async function handleCreateWorkspace(e: React.FormEvent) {
    e.preventDefault();
    if (!token) return;
    setCreatingWs(true);
    try {
      const res = await apiRequest<{ workspace: Workspace }>('/api/v1/workspaces', token, {
        method: 'POST',
        body: JSON.stringify({
          name: newWsName,
          deceased_name: newWsDeceased,
          dedication_note: newWsNote,
          contact_email: newWsEmail,
          daily_post_limit: newWsLimit,
          seed_starter_content: true
        })
      });
      setWorkspaces((prev) => [...prev, res.workspace]);
      setActiveWorkspaceId(res.workspace.id);
      setNewWsName('');
      setNewWsDeceased('');
      setNewWsEmail('');
      setShowNewWsModal(false);
      notify(`تم إنشاء مساحة «${res.workspace.name}» بنجاح`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'تعذر إنشاء المساحة', true);
    } finally {
      setCreatingWs(false);
    }
  }

  function handleLogout() {
    setToken(null);
    setUser(null);
    setWorkspaces([]);
    setActiveWorkspaceId('');
    setDashboard(null);
  }

  if (booting) {
    return (
      <div className="min-h-screen bg-[#f5f7f6] flex items-center justify-center text-sm text-slate-600">
        جاري تهيئة منصة أثر...
      </div>
    );
  }

  if (!token || !user) {
    return (
      <AuthScreen
        needsSetup={needsSetup}
        onAuthenticated={(res) => {
          setToken(res.access_token);
          setUser(res.user);
          setWorkspaces(res.workspaces);
          if (res.workspaces[0]) {
            setActiveWorkspaceId(res.workspaces[0].id);
          }
          setNeedsSetup(false);
        }}
      />
    );
  }

  const activeWorkspace = workspaces.find((w) => w.id === activeWorkspaceId) || workspaces[0];
  const pendingReviewCount = items.filter((i) => i.verification_status === 'needs_review').length;

  return (
    <div className="min-h-screen bg-[#f5f7f6] flex flex-col lg:flex-row">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col bg-white border-l border-emerald-950/10 shrink-0">
        <div className="h-16 px-6 flex items-center border-b border-slate-200">
          <span className="text-lg font-extrabold text-[#14532d] font-cairo whitespace-nowrap">
            أثر · ATHAR AI
          </span>
        </div>

        <nav className="flex-1 p-4 space-y-1">
          {NAV_ITEMS.map((nav) => {
            const Icon = nav.icon;
            const isActive = activeTab === nav.id;
            return (
              <button
                key={nav.id}
                type="button"
                onClick={() => setActiveTab(nav.id)}
                className={`w-full px-3.5 py-2.5 text-sm font-medium rounded-lg flex items-center justify-between transition-colors ${
                  isActive
                    ? 'bg-[#14532d] text-white'
                    : 'text-slate-700 hover:bg-slate-100'
                }`}
              >
                <span className="flex items-center gap-2.5 whitespace-nowrap">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{nav.label}</span>
                </span>
                {nav.id === 'verifier' && pendingReviewCount > 0 && (
                  <span
                    className={`text-xs font-mono-nums ${
                      isActive ? 'text-amber-200' : 'text-[#b45309] font-bold'
                    }`}
                  >
                    {pendingReviewCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-200 space-y-3">
          <div className="text-xs">
            <p className="font-bold text-slate-800 truncate">{user.full_name}</p>
            <p className="text-slate-500 truncate font-mono-nums">{user.email}</p>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="w-full py-2 px-3 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg flex items-center justify-center gap-1.5"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>تسجيل الخروج</span>
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar Contract: Single Row, Clean 3-Zone Header */}
        <header className="h-16 bg-white border-b border-slate-200 px-4 lg:px-8 flex items-center justify-between gap-4 sticky top-0 z-20">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(!mobileNavOpen)}
              className="lg:hidden p-2 text-slate-700 rounded-lg hover:bg-slate-100"
              aria-label="القائمة"
            >
              {mobileNavOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
            <span className="lg:hidden text-base font-extrabold text-[#14532d] whitespace-nowrap shrink-0">
              أثر
            </span>
            <select
              value={activeWorkspaceId}
              onChange={(e) => setActiveWorkspaceId(e.target.value)}
              aria-label="تبديل مساحة العمل"
              className="max-w-[230px] sm:max-w-xs px-3 py-1.5 text-xs font-semibold bg-[#f5f7f6] border border-slate-200 rounded-lg text-slate-800 truncate"
            >
              {workspaces.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            onClick={() => setShowNewWsModal(true)}
            className="px-4 py-2 text-xs font-semibold bg-[#14532d] hover:bg-[#114525] text-white rounded-lg flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>مساحة صدقة جديدة</span>
          </button>
        </header>

        {/* Mobile Drawer */}
        {mobileNavOpen && (
          <div className="lg:hidden bg-white border-b border-slate-200 px-4 py-3 space-y-1">
            {NAV_ITEMS.map((nav) => {
              const Icon = nav.icon;
              return (
                <button
                  key={nav.id}
                  type="button"
                  onClick={() => {
                    setActiveTab(nav.id);
                    setMobileNavOpen(false);
                  }}
                  className={`w-full px-3 py-2 text-sm font-medium rounded-lg flex items-center gap-2 ${
                    activeTab === nav.id ? 'bg-[#14532d] text-white' : 'text-slate-700'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  <span>{nav.label}</span>
                </button>
              );
            })}
            <button
              type="button"
              onClick={handleLogout}
              className="w-full px-3 py-2 text-xs font-medium text-red-600 text-right"
            >
              تسجيل الخروج
            </button>
          </div>
        )}

        {/* Toast Feedback */}
        {toast && (
          <div
            className={`mx-4 lg:mx-8 mt-4 px-4 py-3 rounded-lg border text-sm font-medium ${
              toast.isError
                ? 'bg-red-50 border-red-200 text-red-800'
                : 'bg-emerald-50 border-emerald-200 text-emerald-900'
            }`}
          >
            {toast.msg}
          </div>
        )}

        {/* Viewport Content */}
        <main className="flex-1 p-4 lg:p-8 max-w-7xl w-full mx-auto">
          {activeTab === 'dashboard' && (
            <DashboardView
              data={dashboard}
              loading={loadingWorkspace}
              userEmail={user.email}
              onEngineAction={handleEngineAction}
              onUpdateSettings={handleUpdateWorkspaceSettings}
              onRefresh={loadWorkspaceData}
              onNavigateTab={(t) => setActiveTab(t as TabId)}
            />
          )}

          {activeTab === 'library' && (
            <LibraryView
              workspaceId={activeWorkspaceId}
              token={token}
              items={items}
              loading={loadingWorkspace}
              onRefresh={loadWorkspaceData}
              onSendToCardDesigner={(item) => {
                setCardDesignerContentId(item.id);
                setActiveTab('cards');
              }}
              onNotify={notify}
            />
          )}

          {activeTab === 'verifier' && (
            <VerifierView
              workspaceId={activeWorkspaceId}
              token={token}
              items={items}
              onRefresh={loadWorkspaceData}
              onNotify={notify}
            />
          )}

          {activeTab === 'cards' && activeWorkspace && (
            <CardDesignerView
              workspaceId={activeWorkspaceId}
              workspaceName={activeWorkspace.name}
              dedicationNote={activeWorkspace.dedication_note}
              token={token}
              items={items}
              initialContentId={cardDesignerContentId}
              onCardSavedForSchedule={(card) => {
                setCards((prev) => [card, ...prev]);
                setAttachedCardId(card.id);
                setActiveTab('scheduler');
              }}
              onNotify={notify}
            />
          )}

          {activeTab === 'scheduler' && (
            <SchedulerView
              workspaceId={activeWorkspaceId}
              token={token}
              accounts={accounts}
              schedules={schedules}
              items={items}
              cards={cards}
              attachedCardId={attachedCardId}
              onClearAttachedCard={() => setAttachedCardId(null)}
              onRefresh={loadWorkspaceData}
              onNotify={notify}
            />
          )}

          {activeTab === 'analytics' && (
            <AnalyticsView workspaceId={activeWorkspaceId} token={token} onNotify={notify} />
          )}

          {activeTab === 'guide' && <GuideView onNavigateTab={(t) => setActiveTab(t)} />}
        </main>
      </div>

      {/* Create Workspace Modal */}
      {showNewWsModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md p-6 space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <h3 className="text-base font-bold text-slate-900">إنشاء مساحة صدقة جارية جديدة</h3>
              <button
                type="button"
                onClick={() => setShowNewWsModal(false)}
                className="text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreateWorkspace} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">اسم المساحة</label>
                <input
                  type="text"
                  required
                  value={newWsName}
                  onChange={(e) => setNewWsName(e.target.value)}
                  placeholder="مثال: صدقة جارية عن والدي رحمه الله"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">اسم الفقيد / المهدى إليه (اختياري)</label>
                <input
                  type="text"
                  value={newWsDeceased}
                  onChange={(e) => setNewWsDeceased(e.target.value)}
                  placeholder="مثال: المرحوم بإذن الله ..."
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">عبارة الإهداء والدعاء</label>
                <textarea
                  rows={2}
                  value={newWsNote}
                  onChange={(e) => setNewWsNote(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">البريد الإلكتروني للإشعارات والتواصل</label>
                <input
                  type="email"
                  dir="ltr"
                  value={newWsEmail}
                  onChange={(e) => setNewWsEmail(e.target.value)}
                  placeholder="name@example.com"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg text-left"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">الحد اليومي للنشر</label>
                <input
                  type="number"
                  min={1}
                  max={50}
                  value={newWsLimit}
                  onChange={(e) => setNewWsLimit(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono-nums"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowNewWsModal(false)}
                  className="px-4 py-2 text-xs font-medium bg-slate-100 text-slate-700 rounded-lg"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={creatingWs}
                  className="px-4 py-2 text-xs font-semibold bg-[#14532d] text-white rounded-lg"
                >
                  {creatingWs ? 'جاري الإنشاء...' : 'إنشاء المساحة'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
