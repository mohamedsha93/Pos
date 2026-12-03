import React, { useState } from 'react';
import { Building2, Database, Download, Eye, EyeOff, ImagePlus, Lock, Plus, RefreshCw, Save, Settings, ShieldCheck, Trash2, Upload, UserPlus, X } from 'lucide-react';
import { usePos } from '../../context/PosContext';
import {
  buildDefaultOperationPermissions,
  buildDefaultScreenPermissions,
  canUserEditCompanyBranding,
  canUserManageUsers,
  createUserAccount,
  getNextUserId,
  updateCompanyBrandingInDatabase,
} from '../../core/posEngine';
import type { ConnectionMode, PosDatabase, PosUser, PosVariables } from '../../types/pos';

async function resizeLogoFileToDataUrl(file: File): Promise<string> {
  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read image file'));
    reader.readAsDataURL(file);
  });

  // Resize large images down to crisp max 400px box so DB JSON stays fast & lightweight
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('Invalid image format'));
    image.src = rawDataUrl;
  });

  const maxDim = 400;
  let targetW = img.width || maxDim;
  let targetH = img.height || maxDim;
  if (targetW > maxDim || targetH > maxDim) {
    const ratio = Math.min(maxDim / targetW, maxDim / targetH);
    targetW = Math.max(1, Math.round(targetW * ratio));
    targetH = Math.max(1, Math.round(targetH * ratio));
  }

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) return rawDataUrl;
  ctx.drawImage(img, 0, 0, targetW, targetH);
  return canvas.toDataURL('image/png');
}

/* ==================== POSS001: متغيرات وإعدادات نقاط البيع وهوية المتجر ==================== */
export const PosVariablesScreen: React.FC = () => {
  const { db, t, language, updateDb, showToast, currentUser } = usePos();
  const isAr = language === 'ar';
  const canEditBranding = canUserEditCompanyBranding(currentUser);
  const [tab, setTab] = useState<'branding' | 'general' | 'advanced' | 'loyalty_sms' | 'connection'>('branding');
  const [draft, setDraft] = useState<PosVariables>({ ...db.variables });

  const [branding, setBranding] = useState({
    companyNameAr: db.companyNameAr || '',
    companyNameEn: db.companyNameEn || '',
    companyLogoUrl: db.companyLogoUrl || '',
    companyTaglineAr: db.companyTaglineAr || '',
    companyTaglineEn: db.companyTaglineEn || '',
    companyTaxNumber: db.companyTaxNumber || '',
    companyPhone: db.companyPhone || db.branches[0]?.phone || '',
    companyAddress: db.companyAddress || db.branches[0]?.address || '',
  });
  const [logoUploading, setLogoUploading] = useState(false);

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!canEditBranding) {
      showToast(t('تغيير الشعار متاح لمسؤول النظام فقط', 'Only System Admin can change the logo'), 'error');
      return;
    }
    if (!/^image\/(png|jpeg|jpg|webp|gif)$/i.test(file.type)) {
      showToast(t('يرجى اختيار ملف صورة صالح (PNG / JPG / WEBP)', 'Please select a valid PNG, JPG, or WEBP image'), 'error');
      return;
    }
    try {
      setLogoUploading(true);
      const dataUrl = await resizeLogoFileToDataUrl(file);
      setBranding((prev) => ({ ...prev, companyLogoUrl: dataUrl }));
      showToast(t('تم تحميل الشعار بنجاح — اضغط حفظ لاعتماده في النظام والفواتير', 'Logo loaded — click Save to apply'), 'info');
    } catch {
      showToast(t('تعذر قراءة ملف الصورة', 'Failed to load image file'), 'error');
    } finally {
      setLogoUploading(false);
    }
  };

  const handleSaveAll = async () => {
    if (canEditBranding) {
      const check = updateCompanyBrandingInDatabase({
        db,
        actorUser: currentUser,
        patch: branding,
      });
      if (!check.ok) {
        showToast(isAr ? check.errorAr : check.errorEn, 'error');
        return;
      }
      await updateDb((prev) => {
        const res = updateCompanyBrandingInDatabase({
          db: { ...prev, variables: draft },
          actorUser: currentUser,
          patch: branding,
        });
        return res.ok ? res.db : { ...prev, variables: draft };
      });
      showToast(t('تم حفظ بيانات المتجر والشعار وإعدادات نقاط البيع بنجاح', 'Saved Store Identity, Logo, and POS Settings'), 'success');
      return;
    }

    await updateDb((prev) => ({ ...prev, variables: draft }));
    showToast(t('تم حفظ متغيرات نظام نقاط البيع (POSS001)', 'Saved POS Variables (POSS001)'), 'success');
  };

  const toggle = (key: keyof PosVariables) => {
    setDraft((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Settings className="w-5 h-5 text-blue-700" />
          <div>
            <h2 className="font-display font-bold text-base text-slate-900">
              {t('إعدادات المتجر ومتغيرات نقاط البيع (POSS001)', 'Store Identity & POS Settings (POSS001)')}
            </h2>
            <p className="text-xs text-slate-500">
              {t('تغيير اسم المؤسسة/المتجر والشعار، والطباعة، والترقيم، والضرائب، والاتصال', 'Configure store name, logo, invoice printing, numbering, tax, and connection settings')}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={handleSaveAll}
          data-testid="save-poss001-button"
          className="px-4 py-2 bg-blue-700 hover:bg-blue-800 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5"
        >
          <Save className="w-4 h-4" />
          <span>{t('حفظ جميع الإعدادات', 'Save All Settings')}</span>
        </button>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="flex flex-wrap border-b border-slate-200 bg-slate-50 text-xs font-semibold">
          {[
            { id: 'branding', label: t('هوية المتجر والشعار', 'Store Name & Logo') },
            { id: 'general', label: t('1. المتغيرات', '1. Variables') },
            { id: 'advanced', label: t('2. خيارات متقدمة', '2. Advanced Options') },
            { id: 'loyalty_sms', label: t('3. خيارات إضافية (نقاطي والرسائل)', '3. Loyalty & Messaging') },
            { id: 'connection', label: t('4. نوع الاتصال والسيرفرات', '4. Server Connection') },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id as typeof tab)}
              className={`px-4 py-3 border-b-2 transition-colors ${
                tab === item.id
                  ? 'border-blue-700 text-blue-700 bg-white'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="p-4 text-xs space-y-5">
          {tab === 'branding' && (
            <div className="space-y-5">
              {!canEditBranding && (
                <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-amber-900 flex items-center gap-2">
                  <Lock className="w-4 h-4 shrink-0" />
                  <span>
                    {t(
                      'تغيير اسم المؤسسة والشعار متاح لمسؤول النظام فقط.',
                      'Editing organization name and logo is restricted to System Administrator.'
                    )}
                  </span>
                </div>
              )}

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                {/* Identity Fields */}
                <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label htmlFor="brand-name-ar" className="block font-semibold text-slate-700 mb-1">
                      {t('اسم المؤسسة / المتجر (بالعربي) *', 'Organization / Store Name (Arabic) *')}
                    </label>
                    <input
                      id="brand-name-ar"
                      type="text"
                      disabled={!canEditBranding}
                      value={branding.companyNameAr}
                      onChange={(e) => setBranding({ ...branding, companyNameAr: e.target.value })}
                      placeholder={t('مثال: متجر العسل الأصلي', 'Store name in Arabic')}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg disabled:bg-slate-100"
                    />
                  </div>
                  <div>
                    <label htmlFor="brand-name-en" className="block font-semibold text-slate-700 mb-1">
                      {t('اسم المؤسسة / المتجر (بالإنجليزية)', 'Organization / Store Name (English)')}
                    </label>
                    <input
                      id="brand-name-en"
                      type="text"
                      disabled={!canEditBranding}
                      value={branding.companyNameEn}
                      onChange={(e) => setBranding({ ...branding, companyNameEn: e.target.value })}
                      placeholder={t('اختياري — يُستخدم عند عرض الواجهة بالإنجليزية', 'Optional English name')}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg disabled:bg-slate-100"
                    />
                  </div>
                  <div>
                    <label htmlFor="brand-tagline-ar" className="block font-semibold text-slate-700 mb-1">
                      {t('الوصف المختصر / النشاط التجاري', 'Tagline / Store Subtitle')}
                    </label>
                    <input
                      id="brand-tagline-ar"
                      type="text"
                      disabled={!canEditBranding}
                      value={branding.companyTaglineAr}
                      onChange={(e) => setBranding({ ...branding, companyTaglineAr: e.target.value })}
                      placeholder={t('مثال: للعسل الطبيعي والمنتجات الغذائية', 'e.g. Organic Honey & Retail Store')}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg disabled:bg-slate-100"
                    />
                  </div>
                  <div>
                    <label htmlFor="brand-tax" className="block font-semibold text-slate-700 mb-1">
                      {t('الرقم الضريبي / السجل التجاري', 'Tax / VAT Registration No')}
                    </label>
                    <input
                      id="brand-tax"
                      type="text"
                      disabled={!canEditBranding}
                      value={branding.companyTaxNumber}
                      onChange={(e) => setBranding({ ...branding, companyTaxNumber: e.target.value })}
                      placeholder="300XXXXXXXXX003"
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-num disabled:bg-slate-100"
                    />
                  </div>
                  <div>
                    <label htmlFor="brand-phone" className="block font-semibold text-slate-700 mb-1">
                      {t('رقم هاتف المتجر', 'Store Phone')}
                    </label>
                    <input
                      id="brand-phone"
                      type="text"
                      disabled={!canEditBranding}
                      value={branding.companyPhone}
                      onChange={(e) => setBranding({ ...branding, companyPhone: e.target.value })}
                      placeholder="01-234567 / 77XXXXXXX"
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-num disabled:bg-slate-100"
                    />
                  </div>
                  <div>
                    <label htmlFor="brand-address" className="block font-semibold text-slate-700 mb-1">
                      {t('عنوان المؤسسة / المتجر', 'Store Address')}
                    </label>
                    <input
                      id="brand-address"
                      type="text"
                      disabled={!canEditBranding}
                      value={branding.companyAddress}
                      onChange={(e) => setBranding({ ...branding, companyAddress: e.target.value })}
                      placeholder={t('المدينة - الشارع - الحي', 'City, Street')}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg disabled:bg-slate-100"
                    />
                  </div>
                </div>

                {/* Logo Upload & Preview */}
                <div className="lg:col-span-5 bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-800 flex items-center gap-1.5">
                      <Building2 className="w-4 h-4 text-blue-700" />
                      <span>{t('شعار المؤسسة / المتجر (Logo)', 'Organization / Store Logo')}</span>
                    </span>
                    {branding.companyLogoUrl && canEditBranding && (
                      <button
                        type="button"
                        onClick={() => setBranding((prev) => ({ ...prev, companyLogoUrl: '' }))}
                        className="text-rose-700 hover:underline flex items-center gap-1 text-[11px] font-semibold"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>{t('إزالة الشعار', 'Remove')}</span>
                      </button>
                    )}
                  </div>

                  <div className="bg-white border border-slate-200 rounded-lg p-4 flex items-center gap-3">
                    {branding.companyLogoUrl ? (
                      <img
                        src={branding.companyLogoUrl}
                        alt={branding.companyNameAr || 'Logo'}
                        className="w-16 h-16 object-contain rounded-lg border border-slate-100 bg-white shrink-0"
                      />
                    ) : (
                      <div className="w-16 h-16 rounded-lg bg-slate-900 text-white flex items-center justify-center font-display font-bold text-lg shrink-0">
                        OX
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="font-display font-bold text-sm text-slate-900 truncate">
                        {branding.companyNameAr || t('اسم المؤسسة', 'Store Name')}
                      </div>
                      {branding.companyTaglineAr && (
                        <div className="text-[11px] text-slate-500 truncate">{branding.companyTaglineAr}</div>
                      )}
                      <div className="text-[10px] text-slate-400 mt-1">
                        {t('يظهر في أعلى النظام وشاشة الدخول والفواتير المطبوعة', 'Shown in top bar, login screen, and printed invoices')}
                      </div>
                    </div>
                  </div>

                  {canEditBranding && (
                    <div className="space-y-2">
                      <label className="flex items-center justify-center gap-2 px-4 py-2.5 bg-white border-2 border-dashed border-blue-300 hover:border-blue-500 rounded-lg cursor-pointer text-blue-800 font-semibold transition-colors">
                        <ImagePlus className="w-4 h-4" />
                        <span>
                          {logoUploading
                            ? t('جاري معالجة الشعار...', 'Processing logo...')
                            : t('رفع صورة الشعار (PNG / JPG / WEBP)', 'Upload Logo Image (PNG / JPG / WEBP)')}
                        </span>
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp,image/gif"
                          onChange={handleLogoUpload}
                          className="hidden"
                        />
                      </label>
                      <div>
                        <label htmlFor="brand-logo-url" className="block text-[11px] text-slate-500 mb-1">
                          {t('أو أدخل رابط الشعار مباشرة (اختياري):', 'Or paste logo image URL (optional):')}
                        </label>
                        <input
                          id="brand-logo-url"
                          type="text"
                          value={branding.companyLogoUrl.startsWith('data:') ? '' : branding.companyLogoUrl}
                          onChange={(e) => setBranding({ ...branding, companyLogoUrl: e.target.value })}
                          placeholder="https://example.com/logo.png"
                          className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg font-mono-num bg-white text-[11px]"
                        />
                      </div>
                    </div>
                  )}

                  {canEditBranding && (
                    <button
                      type="button"
                      onClick={handleSaveAll}
                      className="w-full py-2.5 bg-blue-700 hover:bg-blue-800 text-white font-semibold rounded-lg flex items-center justify-center gap-1.5"
                    >
                      <Save className="w-4 h-4" />
                      <span>{t('اعتماد وحفظ اسم المتجر والشعار', 'Save Store Name & Logo')}</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}

          {tab === 'general' && (
            <>
              <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                <div>
                  <label className="block font-medium text-slate-600 mb-1">{t('مكونات رقم الفاتورة - المستخدم', 'User Digits')}</label>
                  <input
                    type="number"
                    min={1}
                    max={4}
                    value={draft.userDigits}
                    onChange={(e) => setDraft({ ...draft, userDigits: Number(e.target.value) })}
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-lg font-mono-num"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">{t('مكونات رقم الفاتورة - النقطة', 'Machine Digits')}</label>
                  <input
                    type="number"
                    min={1}
                    max={5}
                    value={draft.machineDigits}
                    onChange={(e) => setDraft({ ...draft, machineDigits: Number(e.target.value) })}
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-lg font-mono-num"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">{t('مكونات رقم الفاتورة - التسلسل', 'Sequence Digits')}</label>
                  <input
                    type="number"
                    min={3}
                    max={8}
                    value={draft.sequenceDigits}
                    onChange={(e) => setDraft({ ...draft, sequenceDigits: Number(e.target.value) })}
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-lg font-mono-num"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">{t('تسلسل الفواتير حسب', 'Sequence Scope')}</label>
                  <select
                    value={draft.invoiceSeqMode}
                    onChange={(e) => setDraft({ ...draft, invoiceSeqMode: e.target.value as PosVariables['invoiceSeqMode'] })}
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-lg"
                  >
                    <option value="machine_and_user">{t('حسب الآلة والمستخدم', 'Machine & User')}</option>
                    <option value="machine_only">{t('حسب الآلة فقط', 'Machine Only')}</option>
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">{t('فترة ترحيل تاريخ اليومية (ساعات)', 'Shift Offset Hours')}</label>
                  <input
                    type="number"
                    min={0}
                    max={12}
                    value={draft.shiftOffsetHours}
                    onChange={(e) => setDraft({ ...draft, shiftOffsetHours: Number(e.target.value) })}
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-lg font-mono-num"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">{t('مستوى التسعيرة الافتراضي', 'Default Price Level')}</label>
                  <select
                    value={draft.defaultPriceLevel}
                    onChange={(e) => setDraft({ ...draft, defaultPriceLevel: Number(e.target.value) })}
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-lg"
                  >
                    {db.priceLevels.map((pl) => (
                      <option key={pl.id} value={pl.id}>
                        {pl.id} - {pl[isAr ? 'nameAr' : 'nameEn']}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">{t('وظيفة زر F12', 'F12 Button Action')}</label>
                  <select
                    value={draft.f12Action}
                    onChange={(e) => setDraft({ ...draft, f12Action: e.target.value as PosVariables['f12Action'] })}
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-lg"
                  >
                    <option value="multi_payment">{t('الدفع المتعدد', 'Multi-Tender Payment')}</option>
                    <option value="cash_payment">{t('الدفع النقدي', 'Cash Payment')}</option>
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">{t('تقريب إجمالي الفاتورة', 'Invoice Rounding')}</label>
                  <select
                    value={draft.invoiceRoundingMode}
                    onChange={(e) => setDraft({ ...draft, invoiceRoundingMode: e.target.value as PosVariables['invoiceRoundingMode'] })}
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-lg"
                  >
                    <option value="none">{t('بدون تقريب', 'None')}</option>
                    <option value="nearest_discount">{t('لأقرب قيمة كخصم', 'Nearest as Discount')}</option>
                    <option value="fraction_discount">{t('إلغاء الكسر كخصم', 'Drop Fraction as Discount')}</option>
                    <option value="lower_discount_upper_burden">{t('أدنى خصم / أعلى أعباء', 'Lower Discount / Upper Burden')}</option>
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">{t('فئة تقريب الفاتورة', 'Rounding Denom')}</label>
                  <input
                    type="number"
                    min={0}
                    value={draft.invoiceRoundingDenom}
                    onChange={(e) => setDraft({ ...draft, invoiceRoundingDenom: Number(e.target.value) })}
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-lg font-mono-num"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">{t('مدة السماح بالارتجاع (أيام)', 'Default Return Days')}</label>
                  <input
                    type="number"
                    min={0}
                    value={draft.defaultReturnDays}
                    onChange={(e) => setDraft({ ...draft, defaultReturnDays: Number(e.target.value) })}
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-lg font-mono-num"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">{t('البحث عن الأصناف F9', 'F9 Search Mode')}</label>
                  <select
                    value={draft.itemSearchMode}
                    onChange={(e) => setDraft({ ...draft, itemSearchMode: e.target.value as PosVariables['itemSearchMode'] })}
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-lg"
                  >
                    <option value="f9_advanced">{t('شاشة البحث المتقدمة', 'Advanced Search')}</option>
                    <option value="f9_list">{t('قائمة أساسية', 'Basic List')}</option>
                    <option value="disabled">{t('معطل', 'Disabled')}</option>
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">{t('بادئة باركود الميزان', 'Scale Barcode Prefix')}</label>
                  <input
                    type="text"
                    value={draft.scaleBarcodePrefix}
                    onChange={(e) => setDraft({ ...draft, scaleBarcodePrefix: e.target.value })}
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-lg font-mono-num"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 border-t border-slate-200 pt-4">
                {[
                  ['allowSuspendedInvoices', t('استخدام الفواتير المعلقة (F4)', 'Allow Suspended Invoices (F4)')],
                  ['allowPrintSuspended', t('السماح بطباعة الفاتورة المعلقة', 'Allow Print Suspended')],
                  ['auditSuspendedInvoices', t('رقابة الفواتير المعلقة والملغاة', 'Audit Suspended Invoices')],
                  ['printAfterSave', t('طباعة الفاتورة تلقائياً بعد الحفظ', 'Print After Save')],
                  ['allowPrintBeforeSave', t('السماح بالطباعة قبل الحفظ', 'Allow Print Before Save')],
                  ['allowChangeCurrency', t('السماح بتغيير العملة في الفاتورة', 'Allow Currency Change')],
                  ['autoFillPaymentByCurrency', t('إنزال المبلغ آلياً حسب العملة', 'Auto-fill Payment Amount')],
                  ['auditDeletedItems', t('رقابة الأصناف المحذوفة (F3)', 'Audit Deleted Items (F3)')],
                  ['showAvailableQtyInInvoice', t('إظهار الكمية المتوفرة بالفاتورة', 'Show Available Qty')],
                  ['autoSaveRecovery', t('الحفظ التلقائي للاستعادة (Ctrl+4)', 'Auto-Save Crash Recovery')],
                  ['openDrawerOnPayment', t('فتح درج النقدية عند الدفع', 'Open Cash Drawer on Pay')],
                  ['groupDuplicateItemsOnPrint', t('تجميع الأصناف المكررة بالطباعة', 'Group Duplicate Items')],
                ].map(([k, label]) => (
                  <label key={k} className="flex items-center gap-2 p-2 bg-slate-50 rounded-lg border border-slate-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(draft[k as keyof PosVariables])}
                      onChange={() => toggle(k as keyof PosVariables)}
                    />
                    <span>{label}</span>
                  </label>
                ))}
              </div>
            </>
          )}

          {tab === 'advanced' && (
            <>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div>
                  <label className="block font-medium text-slate-600 mb-1">{t('آلية صرف نقدية مردود المبيعات', 'Return Cash Handling')}</label>
                  <select
                    value={draft.returnCashHandling}
                    onChange={(e) => setDraft({ ...draft, returnCashHandling: e.target.value as PosVariables['returnCashHandling'] })}
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-lg"
                  >
                    <option value="on_return_save">{t('دفع نقدي مباشر عند حفظ المردود', 'Direct Cash on Return Save')}</option>
                    <option value="cash_or_exchange">{t('دفع عبر سند صرف (POST006) أو استبدال', 'Payout Voucher (POST006) or Exchange')}</option>
                    <option value="exchange_only">{t('استبدال بفاتورة مبيعات فقط', 'Exchange Only')}</option>
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">{t('طريقة التحقق من توفر الكمية', 'Stock Check Mode')}</label>
                  <select
                    value={draft.stockCheckMode}
                    onChange={(e) => setDraft({ ...draft, stockCheckMode: e.target.value as PosVariables['stockCheckMode'] })}
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-lg"
                  >
                    <option value="allow">{t('السماح بدون فحص', 'Allow')}</option>
                    <option value="warn">{t('تحذير عند نفاد الكمية', 'Warn')}</option>
                    <option value="deny">{t('منع البيع بدون توفر الكمية', 'Deny')}</option>
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">{t('اعتماد مردود المبيعات', 'Return Approval Mode')}</label>
                  <select
                    value={draft.returnApprovalMode}
                    onChange={(e) => setDraft({ ...draft, returnApprovalMode: e.target.value as PosVariables['returnApprovalMode'] })}
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-lg"
                  >
                    <option value="on_open">{t('عند فتح الشاشة', 'On Screen Open')}</option>
                    <option value="on_save">{t('عند حفظ المردود', 'On Save')}</option>
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">{t('لون تمييز شاشة المرتجعات', 'Return Screen Theme Color')}</label>
                  <select
                    value={draft.returnThemeColor}
                    onChange={(e) => setDraft({ ...draft, returnThemeColor: e.target.value as PosVariables['returnThemeColor'] })}
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-lg"
                  >
                    <option value="rose">{t('أحمر قرمزي (Rose)', 'Rose')}</option>
                    <option value="amber">{t('عنبر تحذيري (Amber)', 'Amber')}</option>
                    <option value="indigo">{t('نيلي (Indigo)', 'Indigo')}</option>
                    <option value="teal">{t('أخضر مزرق (Teal)', 'Teal')}</option>
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">{t('تطبيق بطائق الخصم على', 'Discount Card Base')}</label>
                  <select
                    value={draft.discountCardCalcBase}
                    onChange={(e) => setDraft({ ...draft, discountCardCalcBase: e.target.value as PosVariables['discountCardCalcBase'] })}
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-lg"
                  >
                    <option value="no_promo_or_discount_items">{t('أصناف بدون عروض أو خصم', 'No Promo/Discount Items')}</option>
                    <option value="no_discount_items">{t('أصناف بدون خصم', 'No Discount Items')}</option>
                    <option value="invoice_total">{t('إجمالي الفاتورة', 'Invoice Total')}</option>
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">{t('صرف سندات الدفع النقدي', 'Cash Payment Mode')}</label>
                  <select
                    value={draft.separateCashPaymentScreen ? 'separate' : 'integrated'}
                    onChange={(e) => setDraft({ ...draft, separateCashPaymentScreen: e.target.value === 'separate' })}
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-lg"
                  >
                    <option value="integrated">{t('مباشر من شاشة الفاتورة', 'Direct from Invoice')}</option>
                    <option value="separate">{t('عبر شاشة الدفع النقدي المنفصلة (POST010)', 'Separate Screen (POST010)')}</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 border-t border-slate-200 pt-4">
                {[
                  ['barcodeOnlySales', t('البيع بالباركود فقط (منع الإدخال اليدوي)', 'Barcode Only Sales')],
                  ['blockSaleIfUnsettled', t('منع البيع عند وجود مبالغ غير مصفاة', 'Block Sale if Unsettled')],
                  ['requireCustomerPinOnCredit', t('طلب الرقم السري للعميل عند البيع الآجل', 'Require PIN on Credit')],
                  ['requireMobileOnPayment', t('إجبارية رقم الجوال عند الدفع', 'Require Mobile on Pay')],
                  ['requireCustomerOnCash', t('إلزامية تحديد العميل في الفاتورة النقدية', 'Require Customer on Cash')],
                  ['allowAddCashCustomerFromInvoice', t('إضافة عميل نقدي سريع من الفاتورة', 'Allow Quick Add Cash Customer')],
                  ['checkCreditLimitInPos', t('فحص سقف الائتمان للعميل الآجل', 'Check Credit Limit')],
                  ['requireCardNoOnCreditCard', t('إلزامية إدخال رقم بطاقة الشبكة', 'Require Card Number')],
                  ['requireRefNoOnCreditCard', t('إلزامية رقم المرجع لبطاقة الشبكة', 'Require Bank Ref No')],
                  ['usePrepaidCardsAndCoupons', t('تفعيل بطائق الدفع المسبق والكوبونات', 'Enable Prepaid Coupons')],
                  ['useFreeQty', t('استخدام الكميات المجانية (ك.م)', 'Use Free Qty')],
                  ['autoApplyPromoFreeQty', t('إنزال الكمية المجانية للعرض آلياً', 'Auto-Apply Promo Free Qty')],
                  ['allowEditPrice', t('السماح بتعديل السعر في الفاتورة (Ctrl+P)', 'Allow Edit Price (Ctrl+P)')],
                  ['allowEditUnit', t('السماح بتغيير وحدة الصنف', 'Allow Edit Unit')],
                  ['useMedicalPrescription', t('تفعيل نظام الوصفة الطبية (POST023)', 'Enable Medical Rx')],
                  ['useDiscountCards', t('تفعيل بطائق الخصم', 'Enable Discount Cards')],
                  ['hideNetSalesComparisonInSettlement', t('إخفاء مقارنة المبيعات في شاشة التصفية', 'Hide Expected Sales in Settlement')],
                  ['enableRepField', t('إظهار حقل المندوب بالفاتورة', 'Enable Rep Field')],
                ].map(([k, label]) => (
                  <label key={k} className="flex items-center gap-2 p-2 bg-slate-50 rounded-lg border border-slate-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(draft[k as keyof PosVariables])}
                      onChange={() => toggle(k as keyof PosVariables)}
                    />
                    <span>{label}</span>
                  </label>
                ))}
              </div>
            </>
          )}

          {tab === 'loyalty_sms' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <label className="flex items-center gap-2 p-2.5 bg-slate-50 rounded-lg border border-slate-200">
                  <input type="checkbox" checked={draft.useLoyaltyPoints} onChange={() => toggle('useLoyaltyPoints')} />
                  <span>{t('تفعيل برنامج ولاء العملاء (نقاطي)', 'Enable Loyalty Points System')}</span>
                </label>
                <label className="flex items-center gap-2 p-2.5 bg-slate-50 rounded-lg border border-slate-200">
                  <input type="checkbox" checked={draft.sendOtpOnPointsRedeem} onChange={() => toggle('sendOtpOnPointsRedeem')} />
                  <span>{t('إرسال رمز تحقق OTP عند استبدال النقاط', 'Send OTP on Points Redeem')}</span>
                </label>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">{t('قناة إرسال الرسائل', 'Messaging Channel')}</label>
                  <select
                    value={draft.smsChannel}
                    onChange={(e) => setDraft({ ...draft, smsChannel: e.target.value as PosVariables['smsChannel'] })}
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-lg"
                  >
                    <option value="sms">SMS</option>
                    <option value="email">Email</option>
                    <option value="telegram">Telegram</option>
                    <option value="none">{t('بدون', 'None')}</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-600 mb-1">{t('ملاحظة عضو نقاطي على الفاتورة', 'Loyalty Member Receipt Note')}</label>
                  <input
                    type="text"
                    value={draft.loyaltyMemberNote}
                    onChange={(e) => setDraft({ ...draft, loyaltyMemberNote: e.target.value })}
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">{t('تذييل الفاتورة الحرارية', 'Thermal Receipt Footer')}</label>
                  <input
                    type="text"
                    value={draft.receiptFooterText}
                    onChange={(e) => setDraft({ ...draft, receiptFooterText: e.target.value })}
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">{t('رسالة فاتورة المبيعات', 'Sales Invoice SMS Template')}</label>
                  <input
                    type="text"
                    value={draft.msgSalesInvoice}
                    onChange={(e) => setDraft({ ...draft, msgSalesInvoice: e.target.value })}
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">{t('رسالة فاتورة المردود', 'Return Invoice SMS Template')}</label>
                  <input
                    type="text"
                    value={draft.msgReturnInvoice}
                    onChange={(e) => setDraft({ ...draft, msgReturnInvoice: e.target.value })}
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
            </div>
          )}

          {tab === 'connection' && (
            <div className="space-y-4">
              <div className="p-3 bg-blue-50 border border-blue-200 rounded-lg text-blue-900">
                {t(
                  'قائمة السيرفرات المربوطة بنظام الأونكس ERP (السيرفر الرئيسي + سيرفرات الفروع المنفصلة)',
                  'Configured servers connected to Onyx ERP (Main Server + Disconnected Branch Servers)'
                )}
              </div>
              <table className="w-full text-xs border border-slate-200 rounded-lg overflow-hidden">
                <thead className="bg-slate-100 border-b border-slate-200">
                  <tr>
                    <th className="py-2 px-3 text-start">{t('رقم السيرفر', 'Server No')}</th>
                    <th className="py-2 px-3 text-start">{t('اسم السيرفر', 'Name')}</th>
                    <th className="py-2 px-3 text-start">{t('رابط قاعدة البيانات', 'DB Link')}</th>
                    <th className="py-2 px-3 text-start">{t('الخدمة', 'Service')}</th>
                    <th className="py-2 px-3 text-start">{t('الفرع', 'Branch')}</th>
                    <th className="py-2 px-3 text-center">{t('النوع', 'Role')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {db.servers.map((s) => (
                    <tr key={s.serverNo}>
                      <td className="py-2 px-3 font-mono-num font-bold">{s.serverNo}</td>
                      <td className="py-2 px-3 font-semibold">{s.serverName}</td>
                      <td className="py-2 px-3 font-mono-num">{s.dbLink}</td>
                      <td className="py-2 px-3 font-mono-num">{s.serviceName}</td>
                      <td className="py-2 px-3">{s.branchName}</td>
                      <td className="py-2 px-3 text-center">
                        {s.isMainServer ? t('سيرفر رئيسي', 'Main Server') : t('سيرفر فرع منفصل', 'Branch Server')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

/* ==================== POSS002: صلاحيات المستخدمين ==================== */
export const UserPermissionsScreen: React.FC = () => {
  const { db, t, language, updateDb, showToast, currentUser } = usePos();
  const isAr = language === 'ar';
  const canManageUsers = canUserManageUsers(currentUser);
  const [selectedUserId, setSelectedUserId] = useState(db.users[0]?.id || '1');
  const [tab, setTab] = useState<'screens' | 'machines' | 'operations'>('screens');
  const [showProfilePwd, setShowProfilePwd] = useState(false);

  // Add New User Modal State
  const [showAddModal, setShowAddModal] = useState(false);
  const [showNewUserPwd, setShowNewUserPwd] = useState(false);
  const [newUserForm, setNewUserForm] = useState({
    id: '',
    nameAr: '',
    nameEn: '',
    password: '',
    roleTemplate: 'cashier' as 'cashier' | 'supervisor' | 'admin',
    branchId: db.branches[0]?.id || '1',
    machineId: db.machines[0]?.id || '1',
    cashboxId: db.cashboxes[0]?.id || '1',
    advanceAccountCode: '1161010001',
    surplusAccountCode: db.intermediateAccounts.posSurplusAccount || '4191010001',
    isActive: true,
  });

  const user = db.users.find((u) => u.id === selectedUserId) || db.users[0];

  const updateUser = async (updater: (u: PosUser) => PosUser) => {
    if (!canManageUsers) return;
    await updateDb((prev) => ({
      ...prev,
      users: prev.users.map((u) => (u.id === user.id ? updater(u) : u)),
    }));
  };

  const openAddUserModal = () => {
    setNewUserForm({
      id: getNextUserId(db.users),
      nameAr: '',
      nameEn: '',
      password: '',
      roleTemplate: 'cashier',
      branchId: db.branches[0]?.id || '1',
      machineId: db.machines[0]?.id || '1',
      cashboxId: db.cashboxes[0]?.id || '1',
      advanceAccountCode: '1161010001',
      surplusAccountCode: db.intermediateAccounts.posSurplusAccount || '4191010001',
      isActive: true,
    });
    setShowNewUserPwd(false);
    setShowAddModal(true);
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    const preview = createUserAccount({
      db,
      actorUser: currentUser,
      input: newUserForm,
    });

    if (!preview.ok) {
      showToast(isAr ? preview.errorAr : preview.errorEn, 'error');
      return;
    }

    await updateDb((prev) => {
      const res = createUserAccount({
        db: prev,
        actorUser: currentUser,
        input: newUserForm,
      });
      if (!res.ok) return prev;
      return {
        ...res.db,
        auditLogs: [
          {
            id: `AUD-${Date.now()}`,
            type: 'db_update',
            timestamp: new Date().toISOString(),
            userId: currentUser?.id || '1',
            userName: currentUser?.nameAr || 'مدير النظام',
            machineId: currentUser?.machineId || '1',
            details: `إضافة حساب مستخدم جديد: ${res.user.id} - ${res.user.nameAr} (${newUserForm.roleTemplate})`,
          },
          ...res.db.auditLogs,
        ],
      };
    });

    setSelectedUserId(preview.user.id);
    setShowAddModal(false);
    showToast(
      t(
        `تم إنشاء حساب المستخدم (${preview.user.id} - ${preview.user.nameAr}) وتحديد صلاحياته بنجاح`,
        `Created user (${preview.user.id} - ${preview.user.nameEn}) successfully`
      ),
      'success'
    );
  };

  const applyRolePreset = async (role: 'admin' | 'supervisor' | 'cashier') => {
    if (!user || !canManageUsers) return;
    await updateUser((u) => ({
      ...u,
      userType: role === 'cashier' ? 'pos_only' : 'general',
      screenPermissions: buildDefaultScreenPermissions(role),
      operationPermissions: buildDefaultOperationPermissions(role),
      allowedMachineIds: role === 'cashier' ? [u.machineId] : db.machines.map((m) => m.id),
    }));
    showToast(
      t('تم تطبيق قالب الصلاحيات المحدد على المستخدم', 'Applied permission template to user'),
      'success'
    );
  };

  if (!user) return null;

  if (!canManageUsers) {
    return (
      <div className="bg-white border border-amber-200 rounded-xl p-6 text-center space-y-2">
        <Lock className="w-8 h-8 text-amber-600 mx-auto" />
        <h2 className="font-display font-bold text-base text-slate-900">
          {t('صلاحيات المستخدمين (POSS002)', 'User Permissions (POSS002)')}
        </h2>
        <p className="text-xs text-slate-600">
          {t(
            'إدارة وإضافة حسابات المستخدمين وتعديل الصلاحيات متاحة لمدير النظام فقط.',
            'Adding and managing user accounts & permissions is restricted to the System Administrator.'
          )}
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <ShieldCheck className="w-5 h-5 text-blue-700" />
          <div>
            <h2 className="font-display font-bold text-base text-slate-900">
              {t('إدارة المستخدمين والصلاحيات (POSS002)', 'User Accounts & Permissions (POSS002)')}
            </h2>
            <p className="text-xs text-slate-500">
              {t('إضافة حسابات مستخدمين جدد وتعديل بياناتهم وصلاحيات الشاشات والآلات والعمليات وسقوف الخصم', 'Create user accounts and configure screen rights, allowed terminals, and operation limits')}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={user.id}
            onChange={(e) => setSelectedUserId(e.target.value)}
            aria-label={t('اختر المستخدم', 'Select User')}
            className="px-3 py-2 text-xs border border-slate-300 rounded-lg font-semibold"
          >
            {db.users.map((u) => (
              <option key={u.id} value={u.id}>
                {u.id} - {u[isAr ? 'nameAr' : 'nameEn']} ({u.isActive ? t('نشط', 'Active') : t('موقوف', 'Inactive')})
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={openAddUserModal}
            data-testid="add-user-button"
            className="px-3.5 py-2 bg-blue-700 hover:bg-blue-800 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5"
          >
            <UserPlus className="w-4 h-4" />
            <span>{t('إضافة مستخدم جديد', 'Add New User')}</span>
          </button>
        </div>
      </div>

      {/* User Profile & Accounting Row */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
          <span className="font-bold text-slate-800">
            {t(`بيانات الحساب رقم ${user.id}`, `Account #${user.id} Profile`)}
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-slate-500">{t('تطبيق قالب سريع:', 'Apply Preset:')}</span>
            <button
              type="button"
              onClick={() => applyRolePreset('cashier')}
              className="px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded font-medium"
            >
              {t('قالب كاشير', 'Cashier Preset')}
            </button>
            <button
              type="button"
              onClick={() => applyRolePreset('supervisor')}
              className="px-2.5 py-1 bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 rounded font-medium"
            >
              {t('قالب مشرف', 'Supervisor Preset')}
            </button>
            <button
              type="button"
              onClick={() => applyRolePreset('admin')}
              className="px-2.5 py-1 bg-blue-50 hover:bg-blue-100 text-blue-800 border border-blue-200 rounded font-medium"
            >
              {t('قالب مدير كامل', 'Full Admin Preset')}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
          <div>
            <label className="block text-slate-500 mb-1">{t('اسم المستخدم (عربي)', 'Name (AR)')}</label>
            <input
              type="text"
              value={user.nameAr}
              onChange={(e) => updateUser((u) => ({ ...u, nameAr: e.target.value }))}
              className="w-full px-2.5 py-2 border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-slate-500 mb-1">{t('اسم المستخدم (إنجليزي)', 'Name (EN)')}</label>
            <input
              type="text"
              value={user.nameEn}
              onChange={(e) => updateUser((u) => ({ ...u, nameEn: e.target.value }))}
              className="w-full px-2.5 py-2 border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-slate-500 mb-1">{t('كلمة السر', 'Password')}</label>
            <div className="relative">
              <input
                type={showProfilePwd ? 'text' : 'password'}
                value={user.password}
                onChange={(e) => updateUser((u) => ({ ...u, password: e.target.value }))}
                className="w-full ps-2.5 pe-8 py-2 border border-slate-300 rounded-lg font-mono-num"
              />
              <button
                type="button"
                onClick={() => setShowProfilePwd((v) => !v)}
                aria-label={t('إظهار كلمة السر', 'Toggle password')}
                className="absolute top-2 end-2 text-slate-400 hover:text-slate-700"
              >
                {showProfilePwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-slate-500 mb-1">{t('نوع المستخدم', 'User Type')}</label>
              <select
                value={user.userType}
                onChange={(e) =>
                  updateUser((u) => ({ ...u, userType: e.target.value as PosUser['userType'] }))
                }
                className="w-full px-2 py-2 border border-slate-300 rounded-lg"
              >
                <option value="general">{t('عام / إداري', 'General')}</option>
                <option value="pos_only">{t('نقاط بيع فقط', 'POS Only')}</option>
                <option value="accounting">{t('محاسبي', 'Accounting')}</option>
              </select>
            </div>
            <div>
              <label className="block text-slate-500 mb-1">{t('الحالة', 'Status')}</label>
              <button
                type="button"
                disabled={user.id === '1'}
                onClick={() => updateUser((u) => ({ ...u, isActive: !u.isActive }))}
                className={`w-full py-2 px-2 rounded-lg font-semibold border ${
                  user.isActive
                    ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                    : 'bg-rose-50 text-rose-800 border-rose-200'
                } disabled:opacity-75`}
              >
                {user.isActive ? t('نشط', 'Active') : t('موقوف', 'Stopped')}
              </button>
            </div>
          </div>

          <div>
            <label className="block text-slate-500 mb-1">{t('نقطة البيع الافتراضية', 'Assigned Terminal')}</label>
            <select
              value={user.machineId}
              onChange={(e) => updateUser((u) => ({ ...u, machineId: e.target.value }))}
              className="w-full px-2.5 py-2 border border-slate-300 rounded-lg"
            >
              {db.machines.map((m) => (
                <option key={m.id} value={m.id}>{m.code} - {m.nameAr}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-slate-500 mb-1">{t('صندوق المستخدم', 'User Cashbox')}</label>
            <select
              value={user.cashboxId}
              onChange={(e) => updateUser((u) => ({ ...u, cashboxId: e.target.value }))}
              className="w-full px-2.5 py-2 border border-slate-300 rounded-lg"
            >
              {db.cashboxes.map((c) => (
                <option key={c.id} value={c.id}>{c[isAr ? 'nameAr' : 'nameEn']}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-slate-500 mb-1">{t('حساب السلف (للعجز أولاً)', 'Advance Acct (Shortage)')}</label>
            <input
              type="text"
              value={user.advanceAccountCode}
              onChange={(e) => updateUser((u) => ({ ...u, advanceAccountCode: e.target.value }))}
              className="w-full px-2.5 py-2 border border-slate-300 rounded-lg font-mono-num"
            />
          </div>
          <div>
            <label className="block text-slate-500 mb-1">{t('حساب الفائض للمستخدم', 'User Surplus Acct')}</label>
            <input
              type="text"
              value={user.surplusAccountCode}
              onChange={(e) => updateUser((u) => ({ ...u, surplusAccountCode: e.target.value }))}
              className="w-full px-2.5 py-2 border border-slate-300 rounded-lg font-mono-num"
            />
          </div>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="flex border-b border-slate-200 bg-slate-50 text-xs font-semibold">
          {[
            { id: 'screens', label: t('صلاحيات الشاشات', 'Screen Permissions') },
            { id: 'machines', label: t('صلاحيات الآلات', 'Terminal Permissions') },
            { id: 'operations', label: t('صلاحيات العمليات وسقوف الخصم', 'Operation Permissions') },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id as typeof tab)}
              className={`px-4 py-3 border-b-2 ${
                tab === item.id ? 'border-blue-700 text-blue-700 bg-white' : 'border-transparent text-slate-600'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="p-4 text-xs">
          {tab === 'screens' && (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2">
                <span className="text-slate-500">
                  {t('حدد الشاشات والعمليات المسموحة لهذا المستخدم:', 'Select allowed screens and actions for this user:')}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      updateUser((u) => ({
                        ...u,
                        screenPermissions: u.screenPermissions.map((row) => ({
                          ...row,
                          include: true,
                          add: true,
                          edit: true,
                          delete: true,
                          view: true,
                          print: true,
                          exportReport: true,
                        })),
                      }))
                    }
                    className="px-2.5 py-1 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 rounded font-medium"
                  >
                    {t('منح الكل', 'Grant All')}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      updateUser((u) => ({
                        ...u,
                        screenPermissions: u.screenPermissions.map((row) => ({
                          ...row,
                          include: row.screenId === 'POST001',
                          add: row.screenId === 'POST001',
                          edit: false,
                          delete: false,
                          view: row.screenId === 'POST001',
                          print: row.screenId === 'POST001',
                          exportReport: false,
                        })),
                      }))
                    }
                    className="px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 rounded font-medium"
                  >
                    {t('مبيعات فقط', 'POS Invoice Only')}
                  </button>
                </div>
              </div>
              <div className="overflow-x-auto max-h-[420px]">
                <table className="w-full text-xs">
                  <thead className="bg-slate-100 border-b border-slate-200 sticky top-0">
                    <tr>
                      <th className="py-2 px-3 text-start">{t('رمز الشاشة', 'Code')}</th>
                      <th className="py-2 px-3 text-start">{t('اسم الشاشة', 'Screen')}</th>
                      <th className="py-2 px-2 text-center">{t('إدراج', 'Include')}</th>
                      <th className="py-2 px-2 text-center">{t('إضافة', 'Add')}</th>
                      <th className="py-2 px-2 text-center">{t('تعديل', 'Edit')}</th>
                      <th className="py-2 px-2 text-center">{t('حذف', 'Delete')}</th>
                      <th className="py-2 px-2 text-center">{t('عرض', 'View')}</th>
                      <th className="py-2 px-2 text-center">{t('طباعة', 'Print')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {user.screenPermissions.map((sp) => (
                      <tr key={sp.screenId} className="hover:bg-slate-50">
                        <td className="py-1.5 px-3 font-mono-num font-bold">{sp.screenId}</td>
                        <td className="py-1.5 px-3">{sp[isAr ? 'screenNameAr' : 'screenNameEn']}</td>
                        {(['include', 'add', 'edit', 'delete', 'view', 'print'] as const).map((field) => (
                          <td key={field} className="py-1.5 px-2 text-center">
                            <input
                              type="checkbox"
                              checked={sp[field]}
                              onChange={() =>
                                updateUser((u) => ({
                                  ...u,
                                  screenPermissions: u.screenPermissions.map((row) =>
                                    row.screenId === sp.screenId ? { ...row, [field]: !row[field] } : row
                                  ),
                                }))
                              }
                            />
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {tab === 'machines' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {db.machines.map((m) => {
                const allowed = user.allowedMachineIds.includes(m.id);
                return (
                  <label
                    key={m.id}
                    className="flex items-center justify-between p-3 border border-slate-200 rounded-lg cursor-pointer hover:bg-slate-50"
                  >
                    <div>
                      <div className="font-bold">{m.code} - {m[isAr ? 'nameAr' : 'nameEn']}</div>
                      <div className="text-slate-500">{m.ipAddress}</div>
                    </div>
                    <input
                      type="checkbox"
                      checked={allowed}
                      onChange={() =>
                        updateUser((u) => ({
                          ...u,
                          allowedMachineIds: allowed
                            ? u.allowedMachineIds.filter((id) => id !== m.id)
                            : [...u.allowedMachineIds, m.id],
                        }))
                      }
                    />
                  </label>
                );
              })}
            </div>
          )}

          {tab === 'operations' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                <div>
                  <label className="block text-slate-600 mb-1">{t('سقف خصم الفاتورة (%)', 'Max Invoice Disc %')}</label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={user.operationPermissions.maxInvoiceDiscountPct}
                    onChange={(e) =>
                      updateUser((u) => ({
                        ...u,
                        operationPermissions: { ...u.operationPermissions, maxInvoiceDiscountPct: Number(e.target.value) },
                      }))
                    }
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-lg font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">{t('سقف الخصم الكلي (%)', 'Max Total Disc %')}</label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={user.operationPermissions.maxTotalDiscountPct}
                    onChange={(e) =>
                      updateUser((u) => ({
                        ...u,
                        operationPermissions: { ...u.operationPermissions, maxTotalDiscountPct: Number(e.target.value) },
                      }))
                    }
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-lg font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">{t('البيع بأقل من التكلفة', 'Sell Below Cost')}</label>
                  <select
                    value={user.operationPermissions.sellBelowCost}
                    onChange={(e) =>
                      updateUser((u) => ({
                        ...u,
                        operationPermissions: {
                          ...u.operationPermissions,
                          sellBelowCost: e.target.value as PosUser['operationPermissions']['sellBelowCost'],
                        },
                      }))
                    }
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-lg"
                  >
                    <option value="deny">{t('عدم السماح', 'Deny')}</option>
                    <option value="warn">{t('السماح مع التنبيه', 'Warn')}</option>
                    <option value="allow">{t('السماح', 'Allow')}</option>
                  </select>
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">{t('آلية البحث في F9', 'F9 Match Mode')}</label>
                  <select
                    value={user.operationPermissions.searchMatchMode}
                    onChange={(e) =>
                      updateUser((u) => ({
                        ...u,
                        operationPermissions: {
                          ...u.operationPermissions,
                          searchMatchMode: e.target.value as PosUser['operationPermissions']['searchMatchMode'],
                        },
                      }))
                    }
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-lg"
                  >
                    <option value="contains">{t('في أي مكان بالاسم', 'Contains')}</option>
                    <option value="starts_with">{t('بداية الاسم', 'Starts With')}</option>
                    <option value="ends_with">{t('نهاية الاسم', 'Ends With')}</option>
                    <option value="exact">{t('تطابق تام', 'Exact')}</option>
                    <option value="word_parts">{t('بمقطع معين', 'Word Parts')}</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {[
                  ['canDeleteItemF3', t('حذف الأصناف في الفاتورة (F3)', 'Delete Line (F3)')],
                  ['canEditQtyF8', t('تعديل الكمية في الفاتورة (F8)', 'Edit Qty (F8)')],
                  ['canDecreaseQty', t('إنقاص الكمية بعد الإدخال', 'Decrease Qty')],
                  ['canUseSuspendedInvoices', t('استخدام الفواتير المعلقة (F4)', 'Use Suspended (F4)')],
                  ['canApproveSalesReturn', t('اعتماد فواتير مردود المبيعات', 'Approve Sales Return')],
                  ['requireSalesInvoiceNoInReturn', t('إلزامية رقم فاتورة المبيعات بالمردود', 'Require Original Invoice in Return')],
                  ['canLoadAllInvoiceItemsToReturn', t('جلب جميع أصناف الفاتورة للمردود', 'Load All Return Items')],
                  ['canPrintPreviousInvoicesCtrlT', t('إعادة طباعة الفواتير (Ctrl+T)', 'Reprint Invoices (Ctrl+T)')],
                  ['canUndoCtrlU', t('التراجع عن الإجراء (Ctrl+U)', 'Undo Action (Ctrl+U)')],
                ].map(([k, label]) => (
                  <label key={k} className="flex items-center gap-2 p-2 bg-slate-50 border border-slate-200 rounded-lg cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(user.operationPermissions[k as keyof PosUser['operationPermissions']])}
                      onChange={() => {
                        updateUser((u) => ({
                          ...u,
                          operationPermissions: {
                            ...u.operationPermissions,
                            [k]: !u.operationPermissions[k as keyof PosUser['operationPermissions']],
                          },
                        }));
                        showToast(t('تم تحديث الصلاحية', 'Permission updated'), 'info');
                      }}
                    />
                    <span>{label}</span>
                  </label>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Add New User Modal */}
      {showAddModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label={t('إضافة حساب مستخدم جديد', 'Add New User Account')}
        >
          <div className="bg-white border border-slate-200 rounded-2xl shadow-xl w-full max-w-2xl max-h-[90vh] overflow-y-auto">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50 rounded-t-2xl">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-blue-700 text-white flex items-center justify-center">
                  <UserPlus className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-display font-bold text-sm text-slate-900">
                    {t('إضافة حساب مستخدم جديد', 'Create New User Account')}
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    {t('أنشئ الحساب واختر قالب الصلاحيات ثم خصصه حسب الحاجة', 'Create the account, choose a role template, and customize permissions')}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-200"
                aria-label={t('إغلاق', 'Close')}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateUser} className="p-5 space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-700 font-semibold mb-1">
                    {t('رقم المستخدم (للدخول) *', 'User ID (Login) *')}
                  </label>
                  <input
                    type="text"
                    required
                    value={newUserForm.id}
                    onChange={(e) => setNewUserForm({ ...newUserForm, id: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-slate-700 font-semibold mb-1">
                    {t('كلمة السر *', 'Password *')}
                  </label>
                  <div className="relative">
                    <input
                      type={showNewUserPwd ? 'text' : 'password'}
                      required
                      value={newUserForm.password}
                      onChange={(e) => setNewUserForm({ ...newUserForm, password: e.target.value })}
                      placeholder={t('أدخل كلمة السر...', 'Enter password...')}
                      className="w-full ps-3 pe-9 py-2 border border-slate-300 rounded-lg font-mono-num"
                    />
                    <button
                      type="button"
                      onClick={() => setShowNewUserPwd((v) => !v)}
                      aria-label={t('إظهار كلمة السر', 'Toggle password')}
                      className="absolute top-2 end-2 text-slate-400 hover:text-slate-700"
                    >
                      {showNewUserPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
                <div>
                  <label className="block text-slate-700 font-semibold mb-1">
                    {t('الاسم بالعربي *', 'Full Name (Arabic) *')}
                  </label>
                  <input
                    type="text"
                    required
                    value={newUserForm.nameAr}
                    onChange={(e) => setNewUserForm({ ...newUserForm, nameAr: e.target.value })}
                    placeholder={t('مثال: أحمد علي - كاشير مسائي', 'e.g. Ahmed Ali - Evening Cashier')}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-slate-700 font-semibold mb-1">
                    {t('الاسم بالإنجليزي', 'Full Name (English)')}
                  </label>
                  <input
                    type="text"
                    value={newUserForm.nameEn}
                    onChange={(e) => setNewUserForm({ ...newUserForm, nameEn: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-slate-700 font-semibold mb-1">
                    {t('قالب الصلاحيات المبدئي', 'Role & Permission Template')}
                  </label>
                  <select
                    value={newUserForm.roleTemplate}
                    onChange={(e) =>
                      setNewUserForm({
                        ...newUserForm,
                        roleTemplate: e.target.value as 'cashier' | 'supervisor' | 'admin',
                      })
                    }
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  >
                    <option value="cashier">{t('كاشير مبيعات (نقاط البيع فقط)', 'Cashier (POS Operations Only)')}</option>
                    <option value="supervisor">{t('مشرف مبيعات (صلاحيات إشرافية)', 'Sales Supervisor')}</option>
                    <option value="admin">{t('مدير نظام (كامل الصلاحيات)', 'System Administrator (Full Access)')}</option>
                  </select>
                </div>
                <div>
                  <label className="block text-slate-700 font-semibold mb-1">
                    {t('الفرع', 'Branch')}
                  </label>
                  <select
                    value={newUserForm.branchId}
                    onChange={(e) => setNewUserForm({ ...newUserForm, branchId: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  >
                    {db.branches.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.id} - {b[isAr ? 'nameAr' : 'nameEn']}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-slate-700 font-semibold mb-1">
                    {t('نقطة البيع الافتراضية', 'Default Terminal')}
                  </label>
                  <select
                    value={newUserForm.machineId}
                    onChange={(e) => setNewUserForm({ ...newUserForm, machineId: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  >
                    {db.machines.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.code} - {m[isAr ? 'nameAr' : 'nameEn']}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-slate-700 font-semibold mb-1">
                    {t('الصندوق المرتبط', 'Cashbox')}
                  </label>
                  <select
                    value={newUserForm.cashboxId}
                    onChange={(e) => setNewUserForm({ ...newUserForm, cashboxId: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  >
                    {db.cashboxes.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c[isAr ? 'nameAr' : 'nameEn']}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <label className="flex items-center gap-2 cursor-pointer text-slate-700 font-medium">
                <input
                  type="checkbox"
                  checked={newUserForm.isActive}
                  onChange={(e) => setNewUserForm({ ...newUserForm, isActive: e.target.checked })}
                />
                <span>{t('تفعيل الحساب للسماح بتسجيل الدخول فوراً', 'Activate account immediately')}</span>
              </label>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="px-4 py-2 rounded-lg border border-slate-300 text-slate-700 font-semibold hover:bg-slate-50"
                >
                  {t('إلغاء', 'Cancel')}
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white font-semibold flex items-center gap-1.5"
                >
                  <Plus className="w-4 h-4" />
                  <span>{t('إنشاء المستخدم', 'Create User')}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

/* ==================== POSS003: النسخ الاحتياطية والاسترجاع ==================== */
export const BackupRestoreScreen: React.FC = () => {
  const { db, t, replaceDb, showToast, updateDb } = usePos();
  const [backups, setBackups] = useState<Array<{ file: string; size: number; createdAt: string }>>([]);
  const [unitVerify, setUnitVerify] = useState(db.accountingUnit);
  const [passwordVerify, setPasswordVerify] = useState('');
  const [loaded, setLoaded] = useState(false);
  const adminPassword = db.users.find((u) => u.id === '1')?.password || '123';

  const loadBackups = async () => {
    const res = await fetch('/api/backups');
    const data = await res.json();
    setBackups(data.backups || []);
    setLoaded(true);
  };

  if (!loaded) {
    void loadBackups();
  }

  const handleCreateBackup = async () => {
    const res = await fetch('/api/backup', { method: 'POST' });
    const data = await res.json();
    if (data.ok) {
      await loadBackups();
      await updateDb((prev) => ({
        ...prev,
        auditLogs: [
          {
            id: `AUD-${Date.now()}`,
            type: 'backup',
            timestamp: new Date().toISOString(),
            userId: '1',
            userName: 'مدير النظام',
            machineId: '1',
            details: `إنشاء نسخة احتياطية: ${data.file}`,
          },
          ...prev.auditLogs,
        ],
      }));
      showToast(t(`تم إنشاء النسخة الاحتياطية ${data.file}`, `Created backup ${data.file}`), 'success');
    }
  };

  const handleDownloadJson = () => {
    const blob = new Blob([JSON.stringify(db, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `onyx-pos-backup-${db.accountingUnit}-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleRestoreFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (unitVerify !== db.accountingUnit || passwordVerify !== adminPassword) {
      showToast(t('الوحدة المحاسبية أو كلمة سر مدير النظام غير صحيحة', 'Invalid unit or admin password'), 'error');
      return;
    }
    const txt = await file.text();
    const parsed = JSON.parse(txt) as PosDatabase;
    const res = await fetch('/api/restore', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(parsed),
    });
    if (res.ok) {
      replaceDb(parsed);
      showToast(t('تم استرجاع النسخة الاحتياطية بنجاح', 'Backup restored successfully'), 'success');
    }
  };

  const handleResetToEmpty = async () => {
    if (unitVerify !== db.accountingUnit || passwordVerify !== adminPassword) {
      showToast(
        t('يرجى إدخال الوحدة المحاسبية وكلمة سر مدير النظام الصحيحة قبل تصفير البيانات', 'Enter valid accounting unit and admin password before resetting'),
        'error'
      );
      return;
    }
    const res = await fetch('/api/reset', { method: 'POST' });
    if (res.ok) {
      const data = await res.json();
      if (data.database) {
        replaceDb(data.database);
      }
      showToast(t('تم تصفير قاعدة البيانات بنجاح والنظام جاهز للبدء من جديد', 'System database reset to clean empty state'), 'success');
    }
  };

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Database className="w-5 h-5 text-blue-700" />
          <div>
            <h2 className="font-display font-bold text-base text-slate-900">
              {t('النسخ الاحتياطية والاسترجاع (POSS003)', 'Backup & Restore (POSS003)')}
            </h2>
            <p className="text-xs text-slate-500">
              {t('إنشاء نسخ احتياطية على الخادم أو تنزيلها واسترجاعها مع التحقق من الوحدة المحاسبية', 'Create server backups, export JSON snapshots, and restore safely')}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={handleCreateBackup}
            className="px-3.5 py-2 bg-blue-700 hover:bg-blue-800 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5"
          >
            <Database className="w-4 h-4" />
            <span>{t('إنشاء نسخة احتياطية بالخادم', 'Create Server Backup')}</span>
          </button>
          <button
            type="button"
            onClick={handleDownloadJson}
            className="px-3.5 py-2 bg-slate-800 hover:bg-slate-900 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5"
          >
            <Download className="w-4 h-4" />
            <span>{t('تنزيل ملف Backup', 'Download Backup File')}</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3 text-xs">
          <h3 className="font-bold text-slate-800">{t('استرجاع نسخة احتياطية أو تصفير البيانات', 'Restore Backup or Reset Data')}</h3>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-slate-600 mb-1">{t('تأكيد الوحدة المحاسبية', 'Verify Unit')}</label>
              <input
                type="text"
                value={unitVerify}
                onChange={(e) => setUnitVerify(e.target.value)}
                className="w-full px-2.5 py-2 border border-slate-300 rounded-lg font-mono-num"
              />
            </div>
            <div>
              <label className="block text-slate-600 mb-1">{t('كلمة سر المدير', 'Admin Password')}</label>
              <input
                type="password"
                value={passwordVerify}
                onChange={(e) => setPasswordVerify(e.target.value)}
                className="w-full px-2.5 py-2 border border-slate-300 rounded-lg font-mono-num"
              />
            </div>
          </div>
          <label className="flex items-center justify-center gap-2 p-4 border-2 border-dashed border-slate-300 rounded-xl cursor-pointer hover:bg-slate-50">
            <Upload className="w-4 h-4 text-blue-700" />
            <span>{t('اختر ملف النسخة الاحتياطية (.json) للاسترجاع', 'Choose .json backup file to restore')}</span>
            <input type="file" accept=".json" onChange={handleRestoreFile} className="hidden" />
          </label>
          <div className="pt-2 border-t border-slate-200 flex items-center justify-between gap-2">
            <span className="text-[11px] text-slate-500">
              {t('مسح جميع الأصناف والفواتير والعملاء والبدء بقاعدة بيانات فارغة', 'Clear all items, invoices & customers to start clean')}
            </span>
            <button
              type="button"
              onClick={handleResetToEmpty}
              className="px-3 py-1.5 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 rounded-lg font-semibold shrink-0"
            >
              {t('تصفير النظام', 'Reset to Empty')}
            </button>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-2 text-xs">
          <div className="flex items-center justify-between">
            <h3 className="font-bold text-slate-800">{t('النسخ الاحتياطية المحفوظة بالخادم', 'Server Backups')}</h3>
            <button type="button" onClick={loadBackups} className="text-blue-700 hover:underline">
              {t('تحديث', 'Refresh')}
            </button>
          </div>
          {backups.length === 0 ? (
            <div className="py-6 text-center text-slate-400">{t('لا توجد نسخ محفوظة بعد', 'No server backups yet')}</div>
          ) : (
            <div className="space-y-1.5">
              {backups.map((b) => (
                <div key={b.file} className="flex justify-between p-2 bg-slate-50 border border-slate-200 rounded">
                  <span className="font-mono-num font-semibold">{b.file}</span>
                  <span className="font-mono-num text-slate-500">{(b.size / 1024).toFixed(1)} KB</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

/* ==================== POSI014: تحديث قاعدة البيانات ==================== */
export const UpdateDatabaseScreen: React.FC = () => {
  const { db, t, updateDb, showToast } = usePos();
  const [targetVersion, setTargetVersion] = useState('V7.2.2026.02');

  const handleRunUpdate = async () => {
    await updateDb((prev) => ({
      ...prev,
      lastDbUpdateVersion: targetVersion,
      auditLogs: [
        {
          id: `AUD-${Date.now()}`,
          type: 'db_update',
          timestamp: new Date().toISOString(),
          userId: '1',
          userName: 'مدير النظام',
          machineId: '1',
          details: `تحديث بنية قاعدة البيانات والإجراءات إلى الإصدار ${targetVersion}`,
        },
        ...prev.auditLogs,
      ],
    }));
    showToast(t(`تم تحديث قاعدة البيانات إلى ${targetVersion}`, `Updated DB schema to ${targetVersion}`), 'success');
  };

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <RefreshCw className="w-5 h-5 text-blue-700" />
          <div>
            <h2 className="font-display font-bold text-base text-slate-900">
              {t('تحديث قاعدة البيانات (POSI014)', 'Update Database (POSI014)')}
            </h2>
            <p className="text-xs text-slate-500">
              {t('تحديث الدوال والجداول والقيود في قاعدة بيانات نقطة البيع مع الأونكس ERP', 'Sync database functions, views, and ERP constraints')}
            </p>
          </div>
        </div>
        <span className="text-xs font-mono-num font-bold text-emerald-700">
          {t('الإصدار الحالي:', 'Current:')} {db.lastDbUpdateVersion}
        </span>
      </div>

      <div className="flex items-center gap-3">
        <input
          type="text"
          value={targetVersion}
          onChange={(e) => setTargetVersion(e.target.value)}
          className="px-3 py-2 text-xs border border-slate-300 rounded-lg font-mono-num"
        />
        <button
          type="button"
          onClick={handleRunUpdate}
          className="px-4 py-2 bg-blue-700 hover:bg-blue-800 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5"
        >
          <RefreshCw className="w-4 h-4" />
          <span>{t('تحديث الآن', 'Run Update')}</span>
        </button>
      </div>
    </div>
  );
};
