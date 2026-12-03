import React, { useMemo, useState } from 'react';
import { Award, Barcode, Link2, Plus, Printer, Search, Stethoscope } from 'lucide-react';
import { usePos } from '../../context/PosContext';
import { calculateLoyaltyPointsEarned } from '../../core/posEngine';
import type { LoyaltyProgram, MedicalPrescription, SalesInvoice } from '../../types/pos';

/* ==================== POST020: ربط الفاتورة بعميل نقاطي ==================== */
export const LinkInvoiceLoyaltyScreen: React.FC = () => {
  const { db, t, language, updateDb, showToast } = usePos();
  const isAr = language === 'ar';
  const [invoiceNo, setInvoiceNo] = useState('');
  const [customerKey, setCustomerKey] = useState('');

  const unlinkedInvoices = db.invoices.filter(
    (i) => i.status === 'paid' && !i.payment?.customerId
  );

  const handleLink = async (e: React.FormEvent) => {
    e.preventDefault();
    const inv = db.invoices.find((i) => i.invoiceNo === invoiceNo.trim());
    if (!inv) {
      showToast(t('رقم الفاتورة غير موجود', 'Invoice not found'), 'error');
      return;
    }
    if (inv.payment?.customerId) {
      showToast(t('الفاتورة مرتبطة مسبقاً بعميل', 'Invoice already linked to a customer'), 'warning');
      return;
    }
    const cust = db.customers.find(
      (c) => c.id === customerKey.trim() || c.mobile === customerKey.trim()
    );
    if (!cust) {
      showToast(t('لم يتم العثور على عميل نقاطي مطابق', 'Loyalty customer not found'), 'error');
      return;
    }
    const prog = db.loyaltyPrograms.find((p) => p.id === cust.loyaltyProgramId);
    const earned = calculateLoyaltyPointsEarned(inv.netTotal, prog, inv.date);

    await updateDb((prev) => ({
      ...prev,
      invoices: prev.invoices.map((i) =>
        i.invoiceNo === inv.invoiceNo
          ? {
              ...i,
              loyaltyPointsEarned: earned,
              payment: {
                ...(i.payment || {
                  method: 'cash',
                  loyaltyPointsUsed: 0,
                  loyaltyAmountRedeemed: 0,
                  returnAmountUsed: 0,
                  couponAmountUsed: 0,
                  cashPaidInInvoiceCurrency: i.netTotal,
                  currencySplits: [],
                  cardSplits: [],
                  totalPaid: i.netTotal,
                  changeReturned: 0,
                }),
                customerId: cust.id,
                customerName: cust.nameAr,
                customerMobile: cust.mobile,
              },
            }
          : i
      ),
      customers: prev.customers.map((c) =>
        c.id === cust.id
          ? {
              ...c,
              loyaltyPointsBalance: c.loyaltyPointsBalance + earned,
              loyaltyTotalEarned: c.loyaltyTotalEarned + earned,
            }
          : c
      ),
    }));

    showToast(
      t(`تم ربط الفاتورة بالعميل ${cust.nameAr} وإضافة ${earned} نقطة`, `Linked invoice and added ${earned} points`),
      'success'
    );
    setInvoiceNo('');
    setCustomerKey('');
  };

  return (
    <div className="space-y-4">
      <form onSubmit={handleLink} className="bg-white border border-slate-200 rounded-xl p-4 space-y-4">
        <div className="flex items-center gap-2">
          <Link2 className="w-5 h-5 text-blue-700" />
          <div>
            <h2 className="font-display font-bold text-base text-slate-900">
              {t('ربط الفاتورة بعميل نقاطي (POST020)', 'Link Invoice to Loyalty Customer (POST020)')}
            </h2>
            <p className="text-xs text-slate-500">
              {t('ربط فاتورة مبيعات نقدية غير مرتبطة بعميل نقاطي واحتساب نقاطها تلقائياً', 'Link an unassigned cash invoice to a loyalty customer and award points')}
            </p>
          </div>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">{t('رقم الفاتورة', 'Invoice No')}</label>
            <input
              type="text"
              value={invoiceNo}
              onChange={(e) => setInvoiceNo(e.target.value)}
              placeholder={unlinkedInvoices[0]?.invoiceNo || '261001100001'}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg font-mono-num"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">{t('رقم الجوال أو رقم العميل', 'Mobile or Customer ID')}</label>
            <input
              type="text"
              value={customerKey}
              onChange={(e) => setCustomerKey(e.target.value)}
              placeholder="775305201"
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg font-mono-num"
            />
          </div>
          <div className="flex items-end">
            <button
              type="submit"
              className="w-full py-2 bg-blue-700 hover:bg-blue-800 text-white rounded-lg text-xs font-semibold"
            >
              {t('ربط الفاتورة واحتساب النقاط', 'Link Invoice & Award Points')}
            </button>
          </div>
        </div>
      </form>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <h3 className="text-xs font-bold text-slate-700 mb-2">
            {t('فواتير غير مرتبطة بعميل', 'Unlinked Invoices (Click to Select)')}
          </h3>
          <div className="space-y-1.5 max-h-64 overflow-y-auto">
            {unlinkedInvoices.map((inv) => (
              <button
                key={inv.invoiceNo}
                type="button"
                onClick={() => setInvoiceNo(inv.invoiceNo)}
                className="w-full text-start px-3 py-2 border border-slate-200 hover:bg-blue-50 rounded-lg text-xs flex justify-between"
              >
                <span className="font-mono-num font-bold">{inv.invoiceNo}</span>
                <span>{inv.date}</span>
                <span className="font-mono-num font-semibold">{inv.netTotal.toFixed(2)}</span>
              </button>
            ))}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <h3 className="text-xs font-bold text-slate-700 mb-2">
            {t('عملاء نقاطي المسجلين', 'Registered Loyalty Customers')}
          </h3>
          <div className="space-y-1.5 max-h-64 overflow-y-auto">
            {db.customers.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => setCustomerKey(c.mobile || c.id)}
                className="w-full text-start px-3 py-2 border border-slate-200 hover:bg-blue-50 rounded-lg text-xs flex justify-between"
              >
                <span className="font-semibold">{c[isAr ? 'nameAr' : 'nameEn']}</span>
                <span className="font-mono-num text-slate-500">{c.mobile || c.id}</span>
                <span className="font-mono-num text-emerald-700 font-bold">{c.loyaltyPointsBalance} pts</span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};

/* ==================== POST021: استعراض حركة النقاط ==================== */
export const PointsMovementScreen: React.FC = () => {
  const { db, t, language } = usePos();
  const isAr = language === 'ar';
  const [query, setQuery] = useState('');
  const [selectedCustomerId, setSelectedCustomerId] = useState<string | null>(null);

  const filtered = useMemo(
    () =>
      db.customers.filter(
        (c) =>
          !query.trim() ||
          c.nameAr.includes(query) ||
          c.nameEn.toLowerCase().includes(query.toLowerCase()) ||
          c.mobile.includes(query) ||
          c.id.includes(query)
      ),
    [db.customers, query]
  );

  const selectedCustomer = db.customers.find((c) => c.id === selectedCustomerId);
  const customerInvoices: SalesInvoice[] = useMemo(() => {
    if (!selectedCustomer) return [];
    return db.invoices.filter(
      (i) =>
        i.payment?.customerId === selectedCustomer.id &&
        (i.loyaltyPointsEarned > 0 || (i.payment?.loyaltyPointsUsed || 0) > 0)
    );
  }, [db.invoices, selectedCustomer]);

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Award className="w-5 h-5 text-blue-700" />
          <div>
            <h2 className="font-display font-bold text-base text-slate-900">
              {t('استعراض حركة النقاط (POST021)', 'Loyalty Points Movement (POST021)')}
            </h2>
            <p className="text-xs text-slate-500">
              {t('عرض أرصدة النقاط المكتسبة والمستبدلة والمتبقية وتفاصيل الفواتير المرتبطة', 'View earned, redeemed, and available loyalty point balances per customer')}
            </p>
          </div>
        </div>
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute start-3 top-2.5" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t('بحث باسم العميل أو الجوال...', 'Search customer or mobile...')}
            className="ps-9 pe-3 py-2 text-xs border border-slate-300 rounded-lg"
          />
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <table className="w-full text-xs">
          <thead className="bg-slate-100 border-b border-slate-200">
            <tr>
              <th className="py-2.5 px-3 text-start">{t('رقم العميل', 'Customer ID')}</th>
              <th className="py-2.5 px-3 text-start">{t('اسم العميل', 'Name')}</th>
              <th className="py-2.5 px-3 text-start">{t('الجوال', 'Mobile')}</th>
              <th className="py-2.5 px-3 text-end">{t('النقاط المكتسبة', 'Earned')}</th>
              <th className="py-2.5 px-3 text-end">{t('النقاط المستبدلة', 'Redeemed')}</th>
              <th className="py-2.5 px-3 text-end">{t('الرصيد المتاح', 'Available Balance')}</th>
              <th className="py-2.5 px-3 text-center">{t('تفاصيل', 'Details')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filtered.map((c) => (
              <tr key={c.id} className="hover:bg-slate-50">
                <td className="py-2.5 px-3 font-mono-num">{c.id}</td>
                <td className="py-2.5 px-3 font-semibold">{c[isAr ? 'nameAr' : 'nameEn']}</td>
                <td className="py-2.5 px-3 font-mono-num">{c.mobile}</td>
                <td className="py-2.5 px-3 text-end font-mono-num text-blue-700">{c.loyaltyTotalEarned}</td>
                <td className="py-2.5 px-3 text-end font-mono-num text-amber-700">{c.loyaltyTotalRedeemed}</td>
                <td className="py-2.5 px-3 text-end font-mono-num font-bold text-emerald-700">{c.loyaltyPointsBalance}</td>
                <td className="py-2.5 px-3 text-center">
                  <button
                    type="button"
                    onClick={() => setSelectedCustomerId(c.id)}
                    className="px-3 py-1 bg-slate-800 text-white rounded text-xs"
                  >
                    {t('استعراض الحركة', 'Inspect')}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {selectedCustomer && (
        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-bold text-slate-900">
              {t(`حركة فواتير النقاط للعميل: ${selectedCustomer.nameAr}`, `Points Invoices: ${selectedCustomer.nameEn}`)}
            </h3>
            <button
              type="button"
              onClick={() => setSelectedCustomerId(null)}
              className="text-xs text-slate-500 hover:text-slate-800"
            >
              {t('إغلاق', 'Close')}
            </button>
          </div>
          <table className="w-full text-xs">
            <thead className="bg-slate-50 border-b border-slate-200">
              <tr>
                <th className="py-2 px-3 text-start">{t('رقم الفاتورة', 'Invoice No')}</th>
                <th className="py-2 px-3 text-start">{t('التاريخ', 'Date')}</th>
                <th className="py-2 px-3 text-end">{t('قيمة الفاتورة', 'Invoice Net')}</th>
                <th className="py-2 px-3 text-end">{t('نقاط مكتسبة', 'Points Earned')}</th>
                <th className="py-2 px-3 text-end">{t('نقاط مستبدلة', 'Points Used')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {customerInvoices.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-4 text-center text-slate-400">
                    {t('لا توجد حركات فواتير مسجلة', 'No invoice transactions')}
                  </td>
                </tr>
              ) : (
                customerInvoices.map((inv) => (
                  <tr key={inv.invoiceNo}>
                    <td className="py-2 px-3 font-mono-num font-bold">{inv.invoiceNo}</td>
                    <td className="py-2 px-3 font-mono-num">{inv.date}</td>
                    <td className="py-2 px-3 text-end font-mono-num">{inv.netTotal.toFixed(2)}</td>
                    <td className="py-2 px-3 text-end font-mono-num text-emerald-700">+{inv.loyaltyPointsEarned}</td>
                    <td className="py-2 px-3 text-end font-mono-num text-rose-700">-{inv.payment?.loyaltyPointsUsed || 0}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};

/* ==================== POSI008: ترميز برامج نقاطي ==================== */
export const LoyaltyProgramSetupScreen: React.FC = () => {
  const { db, t, language, updateDb, showToast } = usePos();
  const isAr = language === 'ar';
  const [form, setForm] = useState<LoyaltyProgram>({
    id: `LP-${db.loyaltyPrograms.length + 1}`,
    nameAr: '',
    nameEn: '',
    activationDate: '2026-01-01',
    expiryDate: '2026-12-31',
    minEarnAmount: 1000,
    minRedeemAmount: 1000,
    calcMethod: 'amount',
    pointValue: 1000,
    redeemValuePerPoint: 50,
    baseEarnAmount: 5000,
    baseEarnPoints: 10,
    baseRedeemAmount: 500,
    baseRedeemPoints: 10,
    isStopped: false,
  });

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.nameAr.trim()) return;
    await updateDb((prev) => ({
      ...prev,
      loyaltyPrograms: [...prev.loyaltyPrograms, form],
    }));
    showToast(t('تم إضافة برنامج نقاطي بنجاح', 'Loyalty program added'), 'success');
    setForm((p) => ({ ...p, id: `LP-${db.loyaltyPrograms.length + 2}`, nameAr: '', nameEn: '' }));
  };

  return (
    <div className="space-y-4">
      <form onSubmit={handleAdd} className="bg-white border border-slate-200 rounded-xl p-4 space-y-4">
        <div className="flex items-center gap-2">
          <Award className="w-5 h-5 text-blue-700" />
          <h2 className="font-display font-bold text-base text-slate-900">
            {t('ترميز برامج نقاطي (POSI008)', 'Loyalty Programs Setup (POSI008)')}
          </h2>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3 text-xs">
          <div>
            <label className="block font-medium text-slate-600 mb-1">{t('الاسم بالعربي', 'Arabic Name')}</label>
            <input
              type="text"
              required
              value={form.nameAr}
              onChange={(e) => setForm({ ...form, nameAr: e.target.value })}
              placeholder={t('مثال: البرنامج الذهبي', 'e.g. Gold Loyalty')}
              className="w-full px-2.5 py-2 border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-600 mb-1">{t('الاسم بالإنجليزي', 'English Name')}</label>
            <input
              type="text"
              value={form.nameEn}
              onChange={(e) => setForm({ ...form, nameEn: e.target.value })}
              className="w-full px-2.5 py-2 border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-600 mb-1">{t('طريقة الاحتساب', 'Calculation Method')}</label>
            <select
              value={form.calcMethod}
              onChange={(e) => setForm({ ...form, calcMethod: e.target.value as LoyaltyProgram['calcMethod'] })}
              className="w-full px-2.5 py-2 border border-slate-300 rounded-lg"
            >
              <option value="amount">{t('مبلغ (كل X = 1 نقطة)', 'Amount (Fixed per point)')}</option>
              <option value="amount_multiples">{t('مضاعفات المبلغ', 'Amount Multiples')}</option>
              <option value="tiers">{t('شرائح المبالغ', 'Amount Tiers')}</option>
            </select>
          </div>
          <div>
            <label className="block font-medium text-slate-600 mb-1">{t('قيمة النقطة للاكتساب', 'Point Earn Value')}</label>
            <input
              type="number"
              value={form.pointValue || 1000}
              onChange={(e) => setForm({ ...form, pointValue: Number(e.target.value) })}
              className="w-full px-2.5 py-2 border border-slate-300 rounded-lg font-mono-num"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-600 mb-1">{t('قيمة الاستبدال لكل نقطة', 'Redeem Value / Point')}</label>
            <input
              type="number"
              value={form.redeemValuePerPoint || 50}
              onChange={(e) => setForm({ ...form, redeemValuePerPoint: Number(e.target.value) })}
              className="w-full px-2.5 py-2 border border-slate-300 rounded-lg font-mono-num"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-600 mb-1">{t('أقل مبلغ فاتورة للاكتساب', 'Min Earn Invoice')}</label>
            <input
              type="number"
              value={form.minEarnAmount}
              onChange={(e) => setForm({ ...form, minEarnAmount: Number(e.target.value) })}
              className="w-full px-2.5 py-2 border border-slate-300 rounded-lg font-mono-num"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-600 mb-1">{t('تاريخ الانتهاء', 'Expiry Date')}</label>
            <input
              type="date"
              value={form.expiryDate}
              onChange={(e) => setForm({ ...form, expiryDate: e.target.value })}
              className="w-full px-2.5 py-2 border border-slate-300 rounded-lg font-mono-num"
            />
          </div>
          <div className="flex items-end">
            <button
              type="submit"
              className="w-full py-2 bg-blue-700 hover:bg-blue-800 text-white rounded-lg font-semibold flex items-center justify-center gap-1"
            >
              <Plus className="w-4 h-4" />
              <span>{t('إضافة برنامج', 'Add Program')}</span>
            </button>
          </div>
        </div>
      </form>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <table className="w-full text-xs">
          <thead className="bg-slate-100 border-b border-slate-200">
            <tr>
              <th className="py-2.5 px-3 text-start">{t('الرمز', 'ID')}</th>
              <th className="py-2.5 px-3 text-start">{t('اسم البرنامج', 'Program')}</th>
              <th className="py-2.5 px-3 text-start">{t('طريقة الاحتساب', 'Method')}</th>
              <th className="py-2.5 px-3 text-end">{t('تاريخ الصلاحية', 'Valid To')}</th>
              <th className="py-2.5 px-3 text-center">{t('موقف', 'Stopped')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {db.loyaltyPrograms.map((p) => (
              <tr key={p.id} className="hover:bg-slate-50">
                <td className="py-2.5 px-3 font-mono-num font-bold">{p.id}</td>
                <td className="py-2.5 px-3 font-semibold">{p[isAr ? 'nameAr' : 'nameEn']}</td>
                <td className="py-2.5 px-3">{p.calcMethod}</td>
                <td className="py-2.5 px-3 text-end font-mono-num">{p.expiryDate}</td>
                <td className="py-2.5 px-3 text-center">
                  <button
                    type="button"
                    onClick={() =>
                      updateDb((prev) => ({
                        ...prev,
                        loyaltyPrograms: prev.loyaltyPrograms.map((lp) =>
                          lp.id === p.id ? { ...lp, isStopped: !lp.isStopped } : lp
                        ),
                      }))
                    }
                    className={`px-2.5 py-1 rounded text-xs font-medium ${
                      p.isStopped ? 'bg-rose-100 text-rose-800' : 'bg-emerald-100 text-emerald-800'
                    }`}
                  >
                    {p.isStopped ? t('موقوف', 'Stopped') : t('نشط', 'Active')}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

/* ==================== POST023: الوصفة الطبية ==================== */
export const MedicalPrescriptionScreen: React.FC = () => {
  const { db, t, language, updateDb, showToast } = usePos();
  const isAr = language === 'ar';
  const [invoiceNo, setInvoiceNo] = useState(db.invoices[0]?.invoiceNo || '');
  const [patientName, setPatientName] = useState('');
  const [doctorName, setDoctorName] = useState('');
  const [lines, setLines] = useState<MedicalPrescription['lines']>([]);

  const loadFromInvoice = () => {
    const inv = db.invoices.find((i) => i.invoiceNo === invoiceNo.trim());
    if (!inv) {
      showToast(t('الفاتورة غير موجودة', 'Invoice not found'), 'error');
      return;
    }
    setLines(
      inv.lines.map((l) => ({
        itemId: l.itemId,
        itemName: l[isAr ? 'itemNameAr' : 'itemNameEn'],
        unitName: l[isAr ? 'unitNameAr' : 'unitNameEn'],
        qty: l.qty,
        dosage: t('قرص واحد', '1 tablet'),
        usageTiming: t('كل 8 ساعات بعد الأكل', 'Every 8 hours after meals'),
        duration: t('5 أيام', '5 days'),
        instructions: '',
      }))
    );
  };

  const handleSave = async () => {
    if (!patientName.trim() || lines.length === 0) {
      showToast(t('يرجى إدخال اسم المريض وأصناف الوصفة', 'Enter patient name and load items'), 'warning');
      return;
    }
    const rx: MedicalPrescription = {
      id: `RX-${Date.now().toString().slice(-6)}`,
      date: new Date().toISOString().slice(0, 10),
      time: new Date().toTimeString().slice(0, 8),
      invoiceNo,
      patientName,
      doctorName,
      currencyCode: db.variables.defaultCurrencyCode,
      lines,
    };
    await updateDb((prev) => ({
      ...prev,
      prescriptions: [rx, ...prev.prescriptions],
    }));
    showToast(t(`تم حفظ الوصفة الطبية رقم ${rx.id}`, `Saved prescription ${rx.id}`), 'success');
  };

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Stethoscope className="w-5 h-5 text-blue-700" />
            <div>
              <h2 className="font-display font-bold text-base text-slate-900">
                {t('الوصفة الطبية (POST023)', 'Medical Prescription (POST023)')}
              </h2>
              <p className="text-xs text-slate-500">
                {t('توثيق الجرعة ومواعيد الاستخدام والمدة للأصناف الدوائية المباعة', 'Document dosage, frequency, and duration for dispensed medication')}
              </p>
            </div>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="px-3 py-2 border border-slate-300 rounded-lg text-xs flex items-center gap-1"
            >
              <Printer className="w-4 h-4" />
              <span>{t('طباعة الوصفة', 'Print Rx')}</span>
            </button>
            <button
              type="button"
              onClick={handleSave}
              className="px-4 py-2 bg-blue-700 hover:bg-blue-800 text-white rounded-lg text-xs font-semibold"
            >
              {t('حفظ الوصفة الطبية', 'Save Prescription')}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-3 text-xs">
          <div className="flex gap-1.5">
            <input
              type="text"
              value={invoiceNo}
              onChange={(e) => setInvoiceNo(e.target.value)}
              placeholder={t('رقم الفاتورة...', 'Invoice no...')}
              className="flex-1 px-2.5 py-2 border border-slate-300 rounded-lg font-mono-num"
            />
            <button
              type="button"
              onClick={loadFromInvoice}
              className="px-3 py-2 bg-slate-800 text-white rounded-lg font-medium"
            >
              {t('جلب', 'Load')}
            </button>
          </div>
          <input
            type="text"
            value={patientName}
            onChange={(e) => setPatientName(e.target.value)}
            placeholder={t('اسم المريض...', 'Patient Name...')}
            className="px-2.5 py-2 border border-slate-300 rounded-lg"
          />
          <input
            type="text"
            value={doctorName}
            onChange={(e) => setDoctorName(e.target.value)}
            placeholder={t('اسم الطبيب...', 'Doctor Name...')}
            className="px-2.5 py-2 border border-slate-300 rounded-lg"
          />
          <div className="flex items-center text-slate-500">
            {t('الأصناف المحملة:', 'Loaded items:')} <span className="font-mono-num font-bold ms-1">{lines.length}</span>
          </div>
        </div>

        {lines.length > 0 && (
          <table className="w-full text-xs border border-slate-200 rounded-lg overflow-hidden">
            <thead className="bg-slate-100 border-b border-slate-200">
              <tr>
                <th className="py-2 px-3 text-start">{t('الدواء / الصنف', 'Item')}</th>
                <th className="py-2 px-3 text-center">{t('الكمية', 'Qty')}</th>
                <th className="py-2 px-3 text-start">{t('الجرعة', 'Dosage')}</th>
                <th className="py-2 px-3 text-start">{t('مواعيد الاستخدام', 'Timing')}</th>
                <th className="py-2 px-3 text-start">{t('المدة', 'Duration')}</th>
                <th className="py-2 px-3 text-start">{t('تعليمات', 'Instructions')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {lines.map((l, idx) => (
                <tr key={l.itemId + idx}>
                  <td className="py-2 px-3 font-semibold">{l.itemName}</td>
                  <td className="py-2 px-3 text-center font-mono-num">{l.qty} {l.unitName}</td>
                  <td className="py-2 px-3">
                    <input
                      type="text"
                      value={l.dosage}
                      onChange={(e) =>
                        setLines((prev) => prev.map((x, i) => (i === idx ? { ...x, dosage: e.target.value } : x)))
                      }
                      className="w-full px-2 py-1 border border-slate-300 rounded"
                    />
                  </td>
                  <td className="py-2 px-3">
                    <input
                      type="text"
                      value={l.usageTiming}
                      onChange={(e) =>
                        setLines((prev) => prev.map((x, i) => (i === idx ? { ...x, usageTiming: e.target.value } : x)))
                      }
                      className="w-full px-2 py-1 border border-slate-300 rounded"
                    />
                  </td>
                  <td className="py-2 px-3">
                    <input
                      type="text"
                      value={l.duration}
                      onChange={(e) =>
                        setLines((prev) => prev.map((x, i) => (i === idx ? { ...x, duration: e.target.value } : x)))
                      }
                      className="w-full px-2 py-1 border border-slate-300 rounded"
                    />
                  </td>
                  <td className="py-2 px-3">
                    <input
                      type="text"
                      value={l.instructions}
                      onChange={(e) =>
                        setLines((prev) => prev.map((x, i) => (i === idx ? { ...x, instructions: e.target.value } : x)))
                      }
                      className="w-full px-2 py-1 border border-slate-300 rounded"
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-4 py-2.5 bg-slate-100 border-b border-slate-200 text-xs font-bold">
          {t('سجل الوصفات الطبية', 'Saved Medical Prescriptions')}
        </div>
        <table className="w-full text-xs">
          <thead className="bg-slate-50 border-b border-slate-200">
            <tr>
              <th className="py-2 px-3 text-start">{t('رقم الوصفة', 'Rx ID')}</th>
              <th className="py-2 px-3 text-start">{t('التاريخ', 'Date')}</th>
              <th className="py-2 px-3 text-start">{t('المريض', 'Patient')}</th>
              <th className="py-2 px-3 text-start">{t('الطبيب', 'Doctor')}</th>
              <th className="py-2 px-3 text-start">{t('الفاتورة', 'Invoice')}</th>
              <th className="py-2 px-3 text-end">{t('الأصناف', 'Items')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {db.prescriptions.map((p) => (
              <tr key={p.id}>
                <td className="py-2 px-3 font-mono-num font-bold">{p.id}</td>
                <td className="py-2 px-3 font-mono-num">{p.date}</td>
                <td className="py-2 px-3 font-semibold">{p.patientName}</td>
                <td className="py-2 px-3">{p.doctorName}</td>
                <td className="py-2 px-3 font-mono-num">{p.invoiceNo}</td>
                <td className="py-2 px-3 text-end font-mono-num">{p.lines.length}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

/* ==================== GENR030: طباعة الباركود ==================== */
export const BarcodePrintScreen: React.FC = () => {
  const { db, t, language } = usePos();
  const isAr = language === 'ar';
  const [groupFilter, setGroupFilter] = useState('ALL');
  const [copiesMap, setCopiesMap] = useState<Record<string, number>>({});
  const [showPrice, setShowPrice] = useState(true);
  const [showCompany, setShowCompany] = useState(true);

  const groups = useMemo(
    () => Array.from(new Set(db.items.map((i) => i.groupId))),
    [db.items]
  );

  const items = db.items.filter((i) => groupFilter === 'ALL' || i.groupId === groupFilter);

  const labelsToPrint = useMemo(() => {
    const out: Array<{ itemName: string; barcode: string; price: number; key: string }> = [];
    items.forEach((it) => {
      const cnt = copiesMap[it.id] ?? 1;
      for (let i = 0; i < cnt; i++) {
        out.push({
          itemName: it[isAr ? 'nameAr' : 'nameEn'],
          barcode: it.units[0]?.barcode || it.id,
          price: it.units[0]?.prices[db.variables.defaultPriceLevel] || 0,
          key: `${it.id}-${i}`,
        });
      }
    });
    return out.slice(0, 36);
  }, [copiesMap, db.variables.defaultPriceLevel, isAr, items]);

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Barcode className="w-5 h-5 text-blue-700" />
          <div>
            <h2 className="font-display font-bold text-base text-slate-900">
              {t('طباعة الباركود (GENR030)', 'Barcode Label Printing (GENR030)')}
            </h2>
            <p className="text-xs text-slate-500">
              {t('توليد ومعاينة ملصقات الباركود للأصناف والكميات المطلوبة', 'Generate and print item barcode sticker labels')}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-xs">
          <select
            value={groupFilter}
            onChange={(e) => setGroupFilter(e.target.value)}
            className="px-2.5 py-1.5 border border-slate-300 rounded-lg"
          >
            <option value="ALL">{t('كل المجموعات', 'All Groups')}</option>
            {groups.map((g) => (
              <option key={g} value={g}>{g}</option>
            ))}
          </select>
          <label className="flex items-center gap-1.5">
            <input type="checkbox" checked={showCompany} onChange={(e) => setShowCompany(e.target.checked)} />
            <span>{t('اسم المنشأة', 'Company')}</span>
          </label>
          <label className="flex items-center gap-1.5">
            <input type="checkbox" checked={showPrice} onChange={(e) => setShowPrice(e.target.checked)} />
            <span>{t('السعر', 'Price')}</span>
          </label>
          <button
            type="button"
            onClick={() => window.print()}
            className="px-3 py-1.5 bg-blue-700 hover:bg-blue-800 text-white rounded-lg font-semibold flex items-center gap-1.5"
          >
            <Printer className="w-4 h-4" />
            <span>{t('طباعة الملصقات', 'Print Labels')}</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <table className="w-full text-xs">
            <thead className="bg-slate-100 border-b border-slate-200">
              <tr>
                <th className="py-2 px-3 text-start">{t('الصنف', 'Item')}</th>
                <th className="py-2 px-3 text-start">{t('الباركود', 'Barcode')}</th>
                <th className="py-2 px-3 text-end">{t('السعر', 'Price')}</th>
                <th className="py-2 px-3 text-center">{t('عدد الملصقات', 'Copies')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {items.map((it) => (
                <tr key={it.id}>
                  <td className="py-2 px-3 font-semibold">{it[isAr ? 'nameAr' : 'nameEn']}</td>
                  <td className="py-2 px-3 font-mono-num">{it.units[0]?.barcode}</td>
                  <td className="py-2 px-3 text-end font-mono-num">
                    {(it.units[0]?.prices[db.variables.defaultPriceLevel] || 0).toFixed(2)}
                  </td>
                  <td className="py-2 px-3 text-center">
                    <input
                      type="number"
                      min={0}
                      max={20}
                      value={copiesMap[it.id] ?? 1}
                      onChange={(e) =>
                        setCopiesMap((prev) => ({ ...prev, [it.id]: Math.max(0, Number(e.target.value)) }))
                      }
                      className="w-16 px-2 py-1 text-center border border-slate-300 rounded font-mono-num"
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <h3 className="text-xs font-bold text-slate-700 mb-3">
            {t('معاينة ملصقات الباركود', 'Barcode Stickers Preview')} ({labelsToPrint.length})
          </h3>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            {labelsToPrint.map((lbl) => (
              <div
                key={lbl.key}
                className="border border-slate-300 rounded-lg p-2.5 text-center bg-white space-y-1"
              >
                {showCompany && (
                  <div className="text-[10px] font-bold text-slate-700 truncate">
                    {isAr ? db.companyNameAr : db.companyNameEn}
                  </div>
                )}
                <div className="text-[11px] font-semibold text-slate-900 truncate">{lbl.itemName}</div>
                <div className="h-7 flex items-center justify-center gap-[1.5px] px-2">
                  {lbl.barcode.split('').map((ch, idx) => (
                    <span
                      key={idx}
                      className="inline-block bg-slate-900 h-full"
                      style={{ width: (Number(ch) % 2 === 0 ? 2 : 1) + 'px' }}
                    />
                  ))}
                </div>
                <div className="text-[10px] font-mono-num tracking-wider text-slate-700">{lbl.barcode}</div>
                {showPrice && (
                  <div className="text-xs font-mono-num font-bold text-slate-900">
                    {lbl.price.toFixed(2)} {db.variables.defaultCurrencyCode}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
