import React, { useState } from 'react';
import { Lock, Server, ShieldCheck, Building2, UserCheck, Eye, EyeOff } from 'lucide-react';
import { usePos } from '../context/PosContext';
import type { ConnectionMode, Language } from '../types/pos';

export const LoginScreen: React.FC = () => {
  const { db, login } = usePos();

  const [accountingUnit, setAccountingUnit] = useState(db.accountingUnit);
  const [userId, setUserId] = useState('');
  const [password, setPassword] = useState('');
  const [branchId, setBranchId] = useState(db.branches[0]?.id || '1');
  const [language, setLanguage] = useState<Language>('ar');
  const [serverNo, setServerNo] = useState(db.servers[0]?.serverNo || '1');
  const [connectionMode, setConnectionMode] = useState<ConnectionMode>('main_server');
  const [showAdvanced, setShowAdvanced] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isAr = language === 'ar';

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const res = login({
      accountingUnit,
      userId,
      password,
      branchId,
      language,
      serverNo,
      connectionMode,
    });
    if (!res.ok) {
      setError(res.error || (isAr ? 'خطأ في تسجيل الدخول' : 'Login failed'));
    }
  };

  return (
    <div
      dir={isAr ? 'rtl' : 'ltr'}
      className="min-h-screen bg-slate-100 flex items-center justify-center p-4 sm:p-8"
    >
      <div className="w-full max-w-4xl bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden grid grid-cols-1 md:grid-cols-12">
        {/* Brand & Identity Column */}
        <div className="md:col-span-5 bg-slate-900 text-slate-100 p-8 flex flex-col justify-between">
          <div>
            <div className="flex items-center gap-3 mb-6">
              {db.companyLogoUrl ? (
                <img
                  src={db.companyLogoUrl}
                  alt={isAr ? db.companyNameAr : db.companyNameEn}
                  className="w-14 h-14 rounded-xl object-contain bg-white p-1.5 border border-slate-700 shrink-0"
                />
              ) : (
                <div className="w-12 h-12 rounded-xl bg-red-700 flex items-center justify-center text-white font-display font-bold text-lg shrink-0">
                  OX
                </div>
              )}
              <div>
                <h1 className="font-display text-xl font-bold tracking-tight text-white">
                  {isAr ? db.companyNameAr : db.companyNameEn}
                </h1>
                <p className="text-xs text-slate-400 mt-0.5">
                  {isAr
                    ? db.companyTaglineAr || 'نظام نقاط البيع والمحاسبة V2'
                    : db.companyTaglineEn || 'Point of Sale & ERP System V2'}
                </p>
              </div>
            </div>

            <div className="space-y-4 mt-8 text-sm text-slate-300 leading-relaxed">
              {(db.companyPhone || db.companyAddress || db.companyTaxNumber) && (
                <div className="text-xs text-slate-300 space-y-1 bg-slate-800/70 rounded-lg p-3 border border-slate-800">
                  {db.companyAddress && <div>{db.companyAddress}</div>}
                  {db.companyPhone && <div className="font-mono-num">{db.companyPhone}</div>}
                  {db.companyTaxNumber && (
                    <div className="font-mono-num text-slate-400">
                      {isAr ? 'الرقم الضريبي:' : 'Tax No:'} {db.companyTaxNumber}
                    </div>
                  )}
                </div>
              )}
              <p className="text-xs text-slate-400">
                {isAr
                  ? 'حل متكامل لإدارة فواتير المبيعات السريعة، المردودات، العروض الترويجية، نقاطي، تصفية الكاشيرات، والترحيل الآلي لقيود اليومية والمخزون.'
                  : 'Integrated retail POS with rapid invoicing, sales returns, promotions, loyalty points, cashier settlement, and automated GL & inventory posting.'}
              </p>
            </div>
          </div>

          <div className="pt-8 border-t border-slate-800 text-xs text-slate-400">
            {isAr
              ? 'يرجى تسجيل الدخول باستخدام بيانات المستخدم المعتمدة من مدير النظام.'
              : 'Please sign in with user credentials assigned by your system administrator.'}
          </div>
        </div>

        {/* POSLGN Form Column */}
        <div className="md:col-span-7 p-8">
          <div className="flex items-center justify-between border-b border-slate-200 pb-4 mb-6">
            <div>
              <h2 className="font-display text-lg font-bold text-slate-900">
                {isAr ? 'دخول نظام نقاط البيع (POSLGN)' : 'POS System Login (POSLGN)'}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {isAr
                  ? 'أدخل بيانات الوحدة المحاسبية والمستخدم والفرع للدخول'
                  : 'Enter accounting unit, user credentials, and branch'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowAdvanced((v) => !v)}
              className="text-xs font-medium text-blue-700 hover:text-blue-800 px-3 py-1.5 rounded-md border border-slate-200 hover:bg-slate-50 transition-colors"
            >
              {showAdvanced
                ? isAr
                  ? 'إخفاء الخيارات'
                  : 'Hide Options'
                : isAr
                ? 'إظهار الخيارات'
                : 'Show Options'}
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {error && (
              <div
                role="alert"
                className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-800 text-xs font-medium"
              >
                {error}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="login-unit"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  {isAr ? 'الوحدة المحاسبية' : 'Accounting Unit'}
                </label>
                <div className="relative">
                  <Building2 className="w-4 h-4 text-slate-400 absolute top-2.5 start-3 pointer-events-none" />
                  <input
                    id="login-unit"
                    type="text"
                    value={accountingUnit}
                    onChange={(e) => setAccountingUnit(e.target.value)}
                    className="w-full ps-9 pe-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 font-mono-num"
                    required
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="login-userid"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  {isAr ? 'رقم المستخدم' : 'User ID'}
                </label>
                <div className="relative">
                  <UserCheck className="w-4 h-4 text-slate-400 absolute top-2.5 start-3 pointer-events-none" />
                  <input
                    id="login-userid"
                    type="text"
                    value={userId}
                    onChange={(e) => setUserId(e.target.value)}
                    placeholder={isAr ? 'أدخل رقم المستخدم' : 'Enter User ID'}
                    className="w-full ps-9 pe-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 font-mono-num"
                    required
                  />
                </div>
              </div>
            </div>

            <div>
              <label
                htmlFor="login-password"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                {isAr ? 'كلمة السر' : 'Password'}
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute top-2.5 start-3 pointer-events-none" />
                <input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={isAr ? 'أدخل كلمة السر' : 'Enter Password'}
                  className="w-full ps-9 pe-10 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  required
                />
                <button
                  type="button"
                  aria-label={isAr ? 'إظهار كلمة السر' : 'Toggle password visibility'}
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute top-2 end-2.5 text-slate-400 hover:text-slate-700 p-0.5"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {showAdvanced && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-slate-100">
                <div>
                  <label
                    htmlFor="login-branch"
                    className="block text-xs font-semibold text-slate-700 mb-1.5"
                  >
                    {isAr ? 'الفرع' : 'Branch'}
                  </label>
                  <select
                    id="login-branch"
                    value={branchId}
                    onChange={(e) => setBranchId(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                  >
                    {db.branches.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.id} - {isAr ? b.nameAr : b.nameEn}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="login-lang"
                    className="block text-xs font-semibold text-slate-700 mb-1.5"
                  >
                    {isAr ? 'اللغة' : 'Language'}
                  </label>
                  <select
                    id="login-lang"
                    value={language}
                    onChange={(e) => setLanguage(e.target.value as Language)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                  >
                    <option value="ar">1 - عربي</option>
                    <option value="en">2 - English</option>
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="login-server"
                    className="block text-xs font-semibold text-slate-700 mb-1.5"
                  >
                    {isAr ? 'السيرفر' : 'Server'}
                  </label>
                  <div className="relative">
                    <Server className="w-4 h-4 text-slate-400 absolute top-2.5 start-3 pointer-events-none" />
                    <select
                      id="login-server"
                      value={serverNo}
                      onChange={(e) => setServerNo(e.target.value)}
                      className="w-full ps-9 pe-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                    >
                      {db.servers.map((s) => (
                        <option key={s.serverNo} value={s.serverNo}>
                          {s.serverName}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="login-conn"
                    className="block text-xs font-semibold text-slate-700 mb-1.5"
                  >
                    {isAr ? 'نوع الاتصال' : 'Connection Mode'}
                  </label>
                  <select
                    id="login-conn"
                    value={connectionMode}
                    onChange={(e) => setConnectionMode(e.target.value as ConnectionMode)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                  >
                    <option value="main_server">
                      {isAr ? 'السيرفر الرسمي' : 'Main Official Server'}
                    </option>
                    <option value="branch_server">
                      {isAr ? 'سيرفر فرعي منفصل' : 'Separated Branch Server'}
                    </option>
                  </select>
                </div>
              </div>
            )}

            <div className="pt-4 flex items-center justify-end gap-3">
              <button
                type="submit"
                className="w-full sm:w-auto px-8 py-2.5 bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold rounded-lg transition-colors flex items-center justify-center gap-2 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:ring-offset-2"
              >
                <ShieldCheck className="w-4 h-4" />
                <span>{isAr ? 'موافق / دخول للنظام' : 'OK / Login to System'}</span>
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};
