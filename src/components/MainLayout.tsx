import React, { useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Database,
  FileText,
  FolderOpen,
  Globe,
  Home,
  Lock,
  LogOut,
  Menu,
  Monitor,
  Receipt,
  RotateCcw,
  Settings,
  ShieldAlert,
  UserCheck,
  X,
} from 'lucide-react';
import { usePos } from '../context/PosContext';
import { canUserEditCompanyBranding, evaluateInventoryAlerts } from '../core/posEngine';
import type { ScreenPermission } from '../types/pos';
import { PosInvoiceScreen } from './screens/PosInvoiceScreen';
import { SalesReturnScreen } from './screens/SalesReturnScreen';
import {
  CashPaymentInvoicesScreen,
  CashPaymentReturnsScreen,
  InvoiceMovementScreen,
  PriceReaderScreen,
  SuspendedInvoicesScreen,
} from './screens/CoreOperationsScreens';
import {
  CashierCustodyScreen,
  CashierSalesSummaryScreen,
  CashierSettlementScreen,
  ReturnInventoryCountScreen,
  SurplusShortageScreen,
  TerminalInfoScreen,
} from './screens/CashierOpsScreens';
import {
  BarcodePrintScreen,
  LinkInvoiceLoyaltyScreen,
  LoyaltyProgramSetupScreen,
  MedicalPrescriptionScreen,
  PointsMovementScreen,
} from './screens/LoyaltyPrescriptionBarcodeScreens';
import {
  BackupRestoreScreen,
  PosVariablesScreen,
  UpdateDatabaseScreen,
  UserPermissionsScreen,
} from './screens/SetupScreens';
import {
  CouponsScreen,
  CustomerGroupsAndDataScreen,
  ExtraKeyboardsScreen,
  HelpKeysScreen,
  MachinesScreen,
  ScaleSetupScreen,
} from './screens/MasterDataScreens';
import {
  AuditReportsScreen,
  BranchSyncScreen,
  CardReceivablesScreen,
  ErpAccountsScreen,
  ErpInventoryPricingPromosScreen,
  GeneralLedgerScreen,
  PostCashPayoutsScreen,
  PostReturnsScreen,
  PostSalesScreen,
  ReceiptsAndPaymentsScreen,
} from './screens/ErpIntegrationScreens';
import { InventoryManagementScreen } from './screens/InventoryManagementScreen';
import { SalesAnalyticsDashboard } from './screens/SalesAnalyticsDashboard';

export const MainLayout: React.FC = () => {
  const {
    db,
    session,
    currentUser,
    currentBranch,
    currentMachine,
    language,
    setLanguage,
    t,
    activeScreenId,
    openScreenIds,
    navigateTo,
    closeScreen,
    logout,
    lockScreen,
    unlockScreen,
    switchUserTemporarily,
    revertTemporaryUser,
    toasts,
    dismissToast,
    customerDisplayOpen,
    setCustomerDisplayOpen,
    liveCartPreview,
  } = usePos();

  const isAr = language === 'ar';
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [expandedCats, setExpandedCats] = useState<Record<string, boolean>>({
    setup: true,
    inputs: false,
    operations: true,
    erp: true,
    reports: false,
  });
  const [treeSearch, setTreeSearch] = useState('');

  // Lock & User Switch Modals
  const [unlockPwd, setUnlockPwd] = useState('');
  const [unlockError, setUnlockError] = useState('');
  const [switchModalOpen, setSwitchModalOpen] = useState(false);
  const [switchUserId, setSwitchUserId] = useState('1');
  const [switchPwd, setSwitchPwd] = useState('');
  const [switchError, setSwitchError] = useState('');

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey && (e.key === 'l' || e.key === 'L')) {
        e.preventDefault();
        lockScreen();
      } else if (e.ctrlKey && (e.key === 'r' || e.key === 'R')) {
        e.preventDefault();
        setSwitchModalOpen(true);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [lockScreen]);

  const categories: Array<{
    key: ScreenPermission['category'];
    labelAr: string;
    labelEn: string;
    icon: React.ReactNode;
  }> = [
    { key: 'operations', labelAr: 'عمليات النظام', labelEn: 'POS Operations', icon: <Receipt className="w-4 h-4" /> },
    { key: 'erp', labelAr: 'الترحيل والأونكس ERP', labelEn: 'Posting & Onyx ERP', icon: <BookOpen className="w-4 h-4" /> },
    { key: 'inputs', labelAr: 'مدخلات النظام', labelEn: 'Master Inputs', icon: <FolderOpen className="w-4 h-4" /> },
    { key: 'setup', labelAr: 'تهيئة النظام', labelEn: 'System Setup', icon: <Settings className="w-4 h-4" /> },
    { key: 'reports', labelAr: 'التقارير والرقابة', labelEn: 'Audit Reports', icon: <ShieldAlert className="w-4 h-4" /> },
  ];

  const inventoryAlertsSummary = useMemo(
    () => evaluateInventoryAlerts(db.items),
    [db.items]
  );

  const allowedScreens = useMemo(() => {
    const perms = currentUser?.screenPermissions || [];
    return perms.filter(
      (p) =>
        p.include &&
        (!treeSearch.trim() ||
          p.screenId.toLowerCase().includes(treeSearch.toLowerCase()) ||
          p.screenNameAr.includes(treeSearch) ||
          p.screenNameEn.toLowerCase().includes(treeSearch.toLowerCase()))
    );
  }, [currentUser?.screenPermissions, treeSearch]);

  const getScreenTitle = (screenId: string) => {
    if (screenId === 'HOME') return t('الرئيسية', 'Home');
    const sp = currentUser?.screenPermissions.find((p) => p.screenId === screenId);
    return sp ? `${sp[isAr ? 'screenNameAr' : 'screenNameEn']}` : screenId;
  };

  const renderScreen = () => {
    switch (activeScreenId) {
      case 'POST001':
        return (
          <PosInvoiceScreen
            onOpenUserSwitch={() => setSwitchModalOpen(true)}
            onLockScreen={lockScreen}
          />
        );
      case 'POST002':
        return <SalesReturnScreen onOpenUserSwitch={() => setSwitchModalOpen(true)} />;
      case 'POST003':
        return <SuspendedInvoicesScreen />;
      case 'POST017':
        return <InvoiceMovementScreen />;
      case 'POST016':
        return <PriceReaderScreen />;
      case 'POST010':
        return <CashPaymentInvoicesScreen />;
      case 'POST006':
        return <CashPaymentReturnsScreen />;
      case 'POST009':
        return <TerminalInfoScreen />;
      case 'POST012':
        return <CashierSalesSummaryScreen />;
      case 'POST014':
        return <CashierCustodyScreen />;
      case 'POST013':
        return <CashierSettlementScreen />;
      case 'POST015':
        return <SurplusShortageScreen />;
      case 'POST022':
        return <ReturnInventoryCountScreen />;
      case 'POST020':
        return <LinkInvoiceLoyaltyScreen />;
      case 'POST021':
        return <PointsMovementScreen />;
      case 'POSI008':
        return <LoyaltyProgramSetupScreen />;
      case 'POST023':
        return <MedicalPrescriptionScreen />;
      case 'GENR030':
        return <BarcodePrintScreen />;
      case 'POSS001':
        return <PosVariablesScreen />;
      case 'POSS002':
        return <UserPermissionsScreen />;
      case 'POSS003':
        return <BackupRestoreScreen />;
      case 'POSI014':
        return <UpdateDatabaseScreen />;
      case 'POSI001':
        return <MachinesScreen />;
      case 'POSI002':
      case 'POSI003':
        return <ExtraKeyboardsScreen />;
      case 'POSI004':
        return <HelpKeysScreen />;
      case 'POSI005':
      case 'POSI006':
        return <ScaleSetupScreen />;
      case 'POSI007':
        return <CouponsScreen />;
      case 'POSI009':
      case 'POSI010':
        return <CustomerGroupsAndDataScreen />;
      case 'POST004':
        return <PostSalesScreen />;
      case 'POST005':
        return <PostReturnsScreen />;
      case 'POST011':
        return <PostCashPayoutsScreen />;
      case 'POSSYNC':
        return <BranchSyncScreen />;
      case 'GLST001':
        return <GeneralLedgerScreen />;
      case 'GLST004':
        return <ReceiptsAndPaymentsScreen />;
      case 'ARST017':
        return <CardReceivablesScreen />;
      case 'ERPINV':
        return <ErpInventoryPricingPromosScreen />;
      case 'INVMGT':
        return <InventoryManagementScreen />;
      case 'ERPACC':
        return <ErpAccountsScreen />;
      case 'POSR001':
        return <AuditReportsScreen />;
      case 'POSR002':
        return <SalesAnalyticsDashboard />;
      case 'HOME':
      default:
        return <HomeDashboard />;
    }
  };

  const handleUnlockSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (unlockScreen(unlockPwd)) {
      setUnlockPwd('');
      setUnlockError('');
    } else {
      setUnlockError(t('كلمة السر غير صحيحة', 'Incorrect password'));
    }
  };

  const handleSwitchUserSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const res = switchUserTemporarily(switchUserId, switchPwd);
    if (res.ok) {
      setSwitchModalOpen(false);
      setSwitchPwd('');
      setSwitchError('');
    } else {
      setSwitchError(res.error || 'Error');
    }
  };

  return (
    <div className="h-screen overflow-hidden flex flex-col bg-slate-100 text-slate-900 print:h-auto print:overflow-visible">
      {/* Top 3-zone header */}
      <header className="h-14 bg-slate-900 text-white px-4 flex items-center justify-between border-b border-slate-800 shrink-0 print:hidden">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setSidebarOpen((p) => !p)}
            aria-label={t('إظهار أو إخفاء القائمة', 'Toggle navigation sidebar')}
            className="p-2 rounded-lg hover:bg-slate-800 text-slate-200"
          >
            <Menu className="w-5 h-5" />
          </button>
          <div className="flex items-center gap-2.5">
            {db.companyLogoUrl && (
              <img
                src={db.companyLogoUrl}
                alt={isAr ? db.companyNameAr : db.companyNameEn}
                className="w-9 h-9 rounded-lg object-contain bg-white p-0.5 border border-slate-700 shrink-0"
              />
            )}
            <div>
              <div className="font-display font-bold text-sm leading-tight truncate max-w-[220px] sm:max-w-[320px]">
                {isAr ? db.companyNameAr : db.companyNameEn}
              </div>
              <div className="text-[11px] text-slate-400 font-mono-num">
                {t('الوحدة', 'Unit')} {db.accountingUnit} · {currentBranch?.[isAr ? 'nameAr' : 'nameEn']} ·{' '}
                {currentMachine?.nameAr}
              </div>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => navigateTo('POST001')}
            className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5"
          >
            <Receipt className="w-3.5 h-3.5" />
            <span>{t('فاتورة مبيعات', 'Sales POS')}</span>
          </button>
          <button
            type="button"
            onClick={() => navigateTo('POST002')}
            className="px-3 py-1.5 bg-rose-700 hover:bg-rose-800 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>{t('مردود مبيعات', 'Return')}</span>
          </button>
          <button
            type="button"
            onClick={() => setCustomerDisplayOpen(!customerDisplayOpen)}
            title={t('شاشة العميل', 'Customer Display')}
            className="px-2.5 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-lg text-xs flex items-center gap-1"
          >
            <Monitor className="w-3.5 h-3.5" />
            <span className="hidden md:inline">{t('شاشة العميل', 'Display')}</span>
          </button>
          <button
            type="button"
            onClick={() => setLanguage(language === 'ar' ? 'en' : 'ar')}
            className="px-2.5 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-lg text-xs flex items-center gap-1"
          >
            <Globe className="w-3.5 h-3.5" />
            <span>{language === 'ar' ? 'EN' : 'AR'}</span>
          </button>
          {session?.originalCashierUserId ? (
            <button
              type="button"
              onClick={revertTemporaryUser}
              className="px-2.5 py-1.5 bg-amber-600 hover:bg-amber-700 text-white rounded-lg text-xs font-semibold flex items-center gap-1"
            >
              <UserCheck className="w-3.5 h-3.5" />
              <span>{t('العودة للكاشير', 'Revert Cashier')}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setSwitchModalOpen(true)}
              title="Ctrl+R"
              className="px-2.5 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-lg text-xs flex items-center gap-1"
            >
              <UserCheck className="w-3.5 h-3.5" />
              <span className="hidden lg:inline">{currentUser?.[isAr ? 'nameAr' : 'nameEn']}</span>
            </button>
          )}
          <button
            type="button"
            onClick={lockScreen}
            title="Ctrl+L"
            aria-label={t('قفل الشاشة', 'Lock screen')}
            className="p-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-lg"
          >
            <Lock className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={logout}
            title={t('تسجيل الخروج من النظام', 'Sign out')}
            aria-label={t('تسجيل الخروج', 'Sign out')}
            data-testid="logout-button"
            className="px-2.5 py-1.5 bg-slate-800 hover:bg-rose-700 text-slate-100 rounded-lg text-xs font-medium flex items-center gap-1.5 transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>{t('تسجيل خروج', 'Logout')}</span>
          </button>
        </div>
      </header>

      <div className="flex-1 flex min-h-0">
        {/* Onyx Tree Sidebar */}
        {sidebarOpen && (
          <aside className="w-64 bg-white border-e border-slate-200 flex flex-col shrink-0 print:hidden">
            <div className="p-3 border-b border-slate-200">
              <input
                type="text"
                value={treeSearch}
                onChange={(e) => setTreeSearch(e.target.value)}
                placeholder={t('بحث في الشاشات (مثل POST004)...', 'Search screens (e.g. POST004)...')}
                className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
              />
            </div>
            <div className="flex-1 overflow-y-auto p-2 space-y-1 text-xs">
              <button
                type="button"
                onClick={() => navigateTo('HOME')}
                className={`w-full flex items-center gap-2 px-3 py-2 rounded-lg font-semibold ${
                  activeScreenId === 'HOME'
                    ? 'bg-blue-50 text-blue-700'
                    : 'text-slate-700 hover:bg-slate-100'
                }`}
              >
                <Home className="w-4 h-4" />
                <span>{t('لوحة التحكم الرئيسية', 'Main Workspace')}</span>
              </button>

              {categories.map((cat) => {
                const items = allowedScreens.filter((s) => s.category === cat.key);
                if (items.length === 0) return null;
                const isExp = treeSearch.trim() ? true : expandedCats[cat.key];
                return (
                  <div key={cat.key} className="pt-1">
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedCats((prev) => ({ ...prev, [cat.key]: !prev[cat.key] }))
                      }
                      className="w-full flex items-center justify-between px-2.5 py-2 rounded-lg font-bold text-slate-700 hover:bg-slate-100"
                    >
                      <span className="flex items-center gap-2">
                        {cat.icon}
                        <span>{isAr ? cat.labelAr : cat.labelEn}</span>
                      </span>
                      {isExp ? (
                        <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
                      ) : isAr ? (
                        <ChevronLeft className="w-3.5 h-3.5 text-slate-400" />
                      ) : (
                        <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
                      )}
                    </button>
                    {isExp && (
                      <div className="mt-0.5 space-y-0.5 ps-3">
                        {items.map((scr) => (
                          <button
                            key={scr.screenId}
                            type="button"
                            onClick={() => navigateTo(scr.screenId)}
                            className={`w-full text-start px-2.5 py-1.5 rounded-lg flex items-center justify-between gap-2 ${
                              activeScreenId === scr.screenId
                                ? 'bg-blue-700 text-white font-semibold'
                                : 'text-slate-600 hover:bg-slate-100'
                            }`}
                          >
                            <span className="truncate">{scr[isAr ? 'screenNameAr' : 'screenNameEn']}</span>
                            <span className="flex items-center gap-1.5 shrink-0">
                              {scr.screenId === 'INVMGT' && inventoryAlertsSummary.alertCount > 0 && (
                                <span
                                  title={t('تنبيهات حد الطلب', 'Reorder alerts')}
                                  className="px-1.5 py-0.5 rounded bg-amber-500 text-white text-[10px] font-mono-num font-bold leading-none"
                                >
                                  {inventoryAlertsSummary.alertCount}
                                </span>
                              )}
                              <span
                                className={`text-[10px] font-mono-num ${
                                  activeScreenId === scr.screenId ? 'text-blue-100' : 'text-slate-400'
                                }`}
                              >
                                {scr.screenId}
                              </span>
                            </span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </aside>
        )}

        {/* Main Workspace + Open Screen Tabs */}
        <div className="flex-1 flex flex-col min-w-0">
          <div className="bg-white border-b border-slate-200 px-3 pt-2 flex items-center gap-1.5 overflow-x-auto print:hidden">
            {openScreenIds.map((sid) => {
              const active = sid === activeScreenId;
              return (
                <div
                  key={sid}
                  className={`flex items-center gap-2 px-3 py-1.5 rounded-t-lg border border-b-0 text-xs whitespace-nowrap ${
                    active
                      ? 'bg-slate-100 border-slate-300 font-bold text-slate-900'
                      : 'bg-white border-transparent text-slate-500 hover:text-slate-800'
                  }`}
                >
                  <button type="button" onClick={() => navigateTo(sid)}>
                    {getScreenTitle(sid)}
                  </button>
                  {sid !== 'HOME' && (
                    <button
                      type="button"
                      onClick={() => closeScreen(sid)}
                      aria-label={`Close ${sid}`}
                      className="text-slate-400 hover:text-rose-600"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          <main className="flex-1 overflow-y-auto p-4 print:overflow-visible print:p-0">{renderScreen()}</main>
        </div>
      </div>

      {/* Customer Display Floating Drawer */}
      {customerDisplayOpen && (
        <div className="fixed bottom-4 end-4 w-80 bg-slate-950 text-white border border-slate-700 rounded-xl shadow-2xl p-4 z-40 print:hidden">
          <div className="flex items-center justify-between border-b border-slate-800 pb-2 mb-3">
            <span className="text-xs font-bold text-emerald-400">
              {t('شاشة العميل (VFD / Second Display)', 'Customer Pole Display')}
            </span>
            <button type="button" onClick={() => setCustomerDisplayOpen(false)} className="text-slate-400 hover:text-white">
              <X className="w-4 h-4" />
            </button>
          </div>
          {liveCartPreview && liveCartPreview.lines.length > 0 ? (
            <div className="space-y-2 text-xs">
              <div className="text-slate-400 font-mono-num">#{liveCartPreview.invoiceNo}</div>
              <div className="max-h-36 overflow-y-auto space-y-1">
                {liveCartPreview.lines.map((l, i) => (
                  <div key={i} className="flex justify-between">
                    <span className="truncate">{l[isAr ? 'nameAr' : 'nameEn']} × {l.qty}</span>
                    <span className="font-mono-num">{l.lineTotalNet.toFixed(2)}</span>
                  </div>
                ))}
              </div>
              <div className="border-t border-slate-800 pt-2 flex justify-between text-base font-bold text-emerald-400 font-mono-num">
                <span>{t('المطلوب:', 'TOTAL:')}</span>
                <span>{liveCartPreview.netTotal.toFixed(2)} {liveCartPreview.currencySymbol}</span>
              </div>
            </div>
          ) : (
            <div className="py-4 text-center space-y-2">
              {db.companyLogoUrl && (
                <img
                  src={db.companyLogoUrl}
                  alt={isAr ? db.companyNameAr : db.companyNameEn}
                  className="w-12 h-12 mx-auto rounded-lg object-contain bg-white p-1"
                />
              )}
              {(currentMachine?.customerDisplayAdLines?.length
                ? currentMachine.customerDisplayAdLines
                : [isAr ? db.companyNameAr : db.companyNameEn]
              ).map((line, i) => (
                <div key={i} className="text-xs text-slate-300 font-medium">{line}</div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Lock Screen Modal */}
      {session?.isLocked && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <form onSubmit={handleUnlockSubmit} className="bg-white rounded-xl p-6 w-full max-w-sm space-y-4 shadow-2xl">
            <div className="flex items-center gap-2 text-slate-900">
              <Lock className="w-5 h-5 text-blue-700" />
              <h3 className="font-display font-bold text-base">{t('الشاشة مقفلة', 'POS Screen Locked')}</h3>
            </div>
            <p className="text-xs text-slate-500">
              {t('أدخل كلمة سر المستخدم الحالي للمتابعة:', 'Enter password for current user to unlock:')}
            </p>
            <input
              type="password"
              autoFocus
              value={unlockPwd}
              onChange={(e) => setUnlockPwd(e.target.value)}
              placeholder={t('كلمة السر...', 'Password...')}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono-num"
            />
            {unlockError && <div className="text-xs text-rose-700">{unlockError}</div>}
            <button type="submit" className="w-full py-2.5 bg-blue-700 text-white rounded-lg text-xs font-bold">
              {t('فتح الشاشة', 'Unlock')}
            </button>
          </form>
        </div>
      )}

      {/* Ctrl+R Temporary User Switch Modal */}
      {switchModalOpen && (
        <div className="fixed inset-0 bg-slate-950/60 z-50 flex items-center justify-center p-4">
          <form onSubmit={handleSwitchUserSubmit} className="bg-white rounded-xl p-6 w-full max-w-sm space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="font-display font-bold text-base text-slate-900">
                {t('التبديل المؤقت للمستخدم (Ctrl+R)', 'Temporary Supervisor Override (Ctrl+R)')}
              </h3>
              <button type="button" onClick={() => setSwitchModalOpen(false)} className="text-slate-400">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-2.5 text-xs">
              <select
                value={switchUserId}
                onChange={(e) => setSwitchUserId(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              >
                {db.users.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.id} - {u[isAr ? 'nameAr' : 'nameEn']}
                  </option>
                ))}
              </select>
              <input
                type="password"
                value={switchPwd}
                onChange={(e) => setSwitchPwd(e.target.value)}
                placeholder={t('أدخل كلمة السر...', 'Enter password...')}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-num"
              />
              {switchError && <div className="text-rose-700">{switchError}</div>}
            </div>
            <button type="submit" className="w-full py-2.5 bg-blue-700 text-white rounded-lg text-xs font-bold">
              {t('تنفيذ التبديل المؤقت', 'Switch User')}
            </button>
          </form>
        </div>
      )}

      {/* Toasts */}
      <div className="fixed bottom-4 start-4 z-50 space-y-2 max-w-sm print:hidden">
        {toasts.map((toast) => (
          <div
            key={toast.id}
            className={`px-4 py-2.5 rounded-lg shadow-lg border text-xs font-medium flex items-center justify-between gap-3 ${
              toast.type === 'success'
                ? 'bg-emerald-900 text-white border-emerald-700'
                : toast.type === 'error'
                  ? 'bg-rose-900 text-white border-rose-700'
                  : toast.type === 'warning'
                    ? 'bg-amber-900 text-white border-amber-700'
                    : 'bg-slate-900 text-white border-slate-700'
            }`}
          >
            <span>{toast.text}</span>
            <button type="button" onClick={() => dismissToast(toast.id)} className="opacity-75 hover:opacity-100">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
};

const HomeDashboard: React.FC = () => {
  const { db, currentUser, t, navigateTo } = usePos();
  const inventoryAlerts = evaluateInventoryAlerts(db.items);
  const canEditBranding = canUserEditCompanyBranding(currentUser);

  const quickCards = [
    { id: 'POST001', title: t('فاتورة المبيعات', 'Sales Invoice'), sub: 'F2 / F10 / F12', accent: 'bg-blue-700 text-white' },
    { id: 'POST002', title: t('فاتورة مردود المبيعات', 'Sales Return'), sub: 'POST002', accent: 'bg-rose-700 text-white' },
    {
      id: 'INVMGT',
      title: t('إدارة المخزون والتكاليف', 'Inventory & Reorder'),
      sub:
        inventoryAlerts.alertCount > 0
          ? t(`INVMGT · ${inventoryAlerts.alertCount} تنبيه حد طلب`, `INVMGT · ${inventoryAlerts.alertCount} alerts`)
          : 'INVMGT',
      accent:
        inventoryAlerts.alertCount > 0
          ? 'bg-amber-50 text-amber-950 border border-amber-300'
          : 'bg-white text-slate-900 border border-slate-200',
    },
    { id: 'POST017', title: t('استعراض حركة الفواتير', 'Invoice Inquiry'), sub: 'POST017', accent: 'bg-white text-slate-900 border border-slate-200' },
    { id: 'POST013', title: t('تصفية مبيعات الكاشيرات', 'Cashier Settlement'), sub: 'POST013', accent: 'bg-white text-slate-900 border border-slate-200' },
    { id: 'POST004', title: t('ترحيل فواتير المبيعات', 'Post Sales to ERP'), sub: 'POST004', accent: 'bg-white text-slate-900 border border-slate-200' },
    { id: 'GLST004', title: t('سندات القبض والصرف (المخروجات)', 'Receipts & Expenses'), sub: 'GLST004', accent: 'bg-white text-slate-900 border border-slate-200' },
    { id: 'POSR002', title: t('تقارير إيرادات المبيعات والطباعة', 'Sales Revenue Reports'), sub: 'POSR002', accent: 'bg-white text-slate-900 border border-slate-200' },
    ...(canEditBranding
      ? [
          {
            id: 'POSS001',
            title: t('اسم المتجر والشعار والإعدادات', 'Store Name, Logo & Settings'),
            sub: 'POSS001',
            accent: 'bg-slate-900 text-white',
          },
        ]
      : []),
  ];

  return (
    <div className="space-y-5">
      <SalesAnalyticsDashboard compactHeader />

      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
        <h2 className="font-display font-bold text-sm text-slate-900">
          {t('الوصول السريع لشاشات النظام', 'Quick Launch POS Modules')}
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {quickCards.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => navigateTo(c.id)}
              className={`p-4 rounded-xl text-start transition-colors hover:opacity-95 ${c.accent}`}
            >
              <div className="text-xs opacity-75 font-mono-num">{c.sub}</div>
              <div className="font-display font-bold text-sm mt-1">{c.title}</div>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};
