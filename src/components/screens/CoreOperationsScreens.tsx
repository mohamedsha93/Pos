import React, { useMemo, useState } from 'react';
import {
  Play,
  Trash2,
  Download,
  Barcode,
  DollarSign,
  CheckCircle2,
  Search,
  Printer,
} from 'lucide-react';
import { usePos } from '../../context/PosContext';
import {
  applyCreditReceiptToInvoicesAndCustomer,
  buildCustomerCreditReceiptJournalEntry,
  canReprintSalesInvoice,
  deductInvoiceStockFromItems,
  findItemAndUnitByInput,
  getCreditInvoiceRemaining,
  round2,
} from '../../core/posEngine';
import { PrintableInvoiceModal } from '../PrintableInvoiceModal';
import type { CreditCollectionReceipt, SalesInvoice, SalesReturn } from '../../types/pos';

/* ==================== POST003: استعراض الفواتير المعلقة ==================== */
export const SuspendedInvoicesScreen: React.FC = () => {
  const { db, t, language, updateDb, navigateTo, setResumeInvoiceNo, showToast, currentUser, currentMachine } = usePos();
  const isAr = language === 'ar';
  const [filterText, setFilterText] = useState('');

  const suspended = useMemo(
    () =>
      db.invoices.filter(
        (i) =>
          i.status === 'suspended' &&
          (!filterText.trim() || i.invoiceNo.includes(filterText.trim()))
      ),
    [db.invoices, filterText]
  );

  const handleResume = (invoiceNo: string) => {
    setResumeInvoiceNo(invoiceNo);
    navigateTo('POST001');
  };

  const handleCancelSuspended = async (invoiceNo: string) => {
    await updateDb((prev) => ({
      ...prev,
      invoices: prev.invoices.filter((i) => i.invoiceNo !== invoiceNo),
      auditLogs: prev.variables.auditSuspendedInvoices
        ? [
            {
              id: `AUD-${Date.now()}`,
              type: 'suspended_action',
              timestamp: new Date().toISOString(),
              userId: currentUser?.id || '1',
              userName: currentUser?.nameAr || '',
              machineId: currentMachine?.id || '1',
              docNo: invoiceNo,
              details: `إلغاء وحذف الفاتورة المعلقة رقم ${invoiceNo}`,
            },
            ...prev.auditLogs,
          ]
        : prev.auditLogs,
    }));
    showToast(t(`تم إلغاء الفاتورة المعلقة ${invoiceNo}`, `Cancelled suspended invoice ${invoiceNo}`), 'info');
  };

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display font-bold text-base text-slate-900">
            {t('استعراض الفواتير المعلقة (POST003)', 'Suspended Invoices (POST003)')}
          </h2>
          <p className="text-xs text-slate-500">
            {t('استرجاع الفاتورة لإتمام تدفيعها أو إلغائها', 'Resume suspended invoice for payment or cancel')}
          </p>
        </div>
        <input
          type="text"
          value={filterText}
          onChange={(e) => setFilterText(e.target.value)}
          placeholder={t('بحث برقم الفاتورة...', 'Filter by invoice no...')}
          className="px-3 py-2 text-xs border border-slate-300 rounded-lg font-mono-num"
        />
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <table className="w-full text-xs">
          <thead className="bg-slate-100 border-b border-slate-200">
            <tr>
              <th className="py-2.5 px-3 text-start">{t('رقم الفاتورة', 'Invoice No')}</th>
              <th className="py-2.5 px-3 text-start">{t('التاريخ / الوقت', 'Date / Time')}</th>
              <th className="py-2.5 px-3 text-start">{t('المستخدم', 'User')}</th>
              <th className="py-2.5 px-3 text-start">{t('النقطة', 'Machine')}</th>
              <th className="py-2.5 px-3 text-end">{t('عدد الأصناف', 'Lines')}</th>
              <th className="py-2.5 px-3 text-end">{t('المبلغ', 'Amount')}</th>
              <th className="py-2.5 px-3 text-center">{t('إجراءات', 'Actions')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {suspended.length === 0 ? (
              <tr>
                <td colSpan={7} className="py-10 text-center text-slate-400">
                  {t('لا توجد فواتير معلقة حالياً', 'No suspended invoices')}
                </td>
              </tr>
            ) : (
              suspended.map((inv) => (
                <tr key={inv.invoiceNo} className="hover:bg-slate-50">
                  <td className="py-2.5 px-3 font-mono-num font-bold">{inv.invoiceNo}</td>
                  <td className="py-2.5 px-3 font-mono-num">
                    {inv.date} {inv.time}
                  </td>
                  <td className="py-2.5 px-3">{inv.userName}</td>
                  <td className="py-2.5 px-3 font-mono-num">{inv.machineId}</td>
                  <td className="py-2.5 px-3 text-end font-mono-num">{inv.lines.length}</td>
                  <td className="py-2.5 px-3 text-end font-mono-num font-bold">{inv.netTotal.toFixed(2)}</td>
                  <td className="py-2.5 px-3 text-center">
                    <div className="inline-flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleResume(inv.invoiceNo)}
                        className="px-3 py-1 bg-blue-700 hover:bg-blue-800 text-white rounded flex items-center gap-1"
                      >
                        <Play className="w-3 h-3" />
                        <span>{t('استعادة', 'Resume')}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleCancelSuspended(inv.invoiceNo)}
                        className="px-2.5 py-1 bg-red-50 hover:bg-red-100 text-red-700 rounded flex items-center gap-1"
                      >
                        <Trash2 className="w-3 h-3" />
                        <span>{t('إلغاء (Ctrl+X)', 'Cancel')}</span>
                      </button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};

/* ==================== POST017: استعراض حركة الفواتير ==================== */
export const InvoiceMovementScreen: React.FC = () => {
  const { db, t, language, navigateTo, currentUser, updateDb, showToast } = usePos();
  const isAr = language === 'ar';

  const [docType, setDocType] = useState<'sales' | 'returns'>('sales');
  const [viewMode, setViewMode] = useState<'summary' | 'analytical'>('summary');
  const [fromDate, setFromDate] = useState('2026-01-01');
  const [toDate, setToDate] = useState('2026-12-31');
  const [invoiceNoFilter, setInvoiceNoFilter] = useState('');
  const [itemIdFilter, setItemIdFilter] = useState('');
  const [userFilter, setUserFilter] = useState('');
  const [machineFilter, setMachineFilter] = useState('');
  const [printingInvoice, setPrintingInvoice] = useState<SalesInvoice | null>(null);
  const [printingReturn, setPrintingReturn] = useState<SalesReturn | null>(null);

  const filteredDocs = useMemo(() => {
    const source = docType === 'sales' ? db.invoices : db.returns;
    return source.filter((doc) => {
      const no = 'invoiceNo' in doc ? doc.invoiceNo : doc.returnNo;
      if (doc.date < fromDate || doc.date > toDate) return false;
      if (invoiceNoFilter.trim() && !no.includes(invoiceNoFilter.trim())) return false;
      if (userFilter && doc.userId !== userFilter) return false;
      if (machineFilter && doc.machineId !== machineFilter) return false;
      if (itemIdFilter.trim() && !doc.lines.some((l) => l.itemId.includes(itemIdFilter.trim()))) {
        return false;
      }
      return true;
    });
  }, [db.invoices, db.returns, docType, fromDate, invoiceNoFilter, itemIdFilter, machineFilter, toDate, userFilter]);

  const exportCsv = () => {
    const headers = ['DocNo', 'Date', 'User', 'Machine', 'Currency', 'Discount', 'VAT', 'NetTotal', 'Posted'];
    const rows = filteredDocs.map((d) => {
      const no = 'invoiceNo' in d ? d.invoiceNo : d.returnNo;
      return [no, d.date, d.userName, d.machineId, d.currencyCode, d.totalDiscount, d.vatTotal, d.netTotal, d.isPosted ? 'Yes' : 'No'].join(',');
    });
    const csv = '\uFEFF' + [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `onyx_${docType}_movement.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const totals = useMemo(
    () => ({
      discount: round2(filteredDocs.reduce((s, d) => s + d.totalDiscount, 0)),
      vat: round2(filteredDocs.reduce((s, d) => s + d.vatTotal, 0)),
      net: round2(filteredDocs.reduce((s, d) => s + d.netTotal, 0)),
    }),
    [filteredDocs]
  );

  const handlePrintDoc = async (doc: SalesInvoice | SalesReturn) => {
    if ('invoiceNo' in doc) {
      const latestInv = db.invoices.filter((i) => i.status === 'paid').slice(-1)[0]?.invoiceNo;
      const check = canReprintSalesInvoice({
        invoice: doc,
        user: currentUser,
        latestInvoiceNo: latestInv,
      });
      if (!check.ok) {
        showToast(isAr ? check.errorAr : check.errorEn, 'warning');
        return;
      }
      const nextInv: SalesInvoice = { ...doc, printCount: (doc.printCount || 0) + 1 };
      await updateDb((prev) => ({
        ...prev,
        invoices: prev.invoices.map((i) => (i.invoiceNo === doc.invoiceNo ? nextInv : i)),
      }));
      setPrintingReturn(null);
      setPrintingInvoice(nextInv);
    } else {
      setPrintingInvoice(null);
      setPrintingReturn(doc);
    }
  };

  return (
    <>
    <div className={printingInvoice || printingReturn ? 'space-y-4 print:hidden' : 'space-y-4'}>
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display font-bold text-base text-slate-900">
            {t('استعراض حركة الفواتير (POST017)', 'Invoice Movement Inquiry (POST017)')}
          </h2>
          <div className="flex items-center gap-2 print:hidden">
            <button
              type="button"
              onClick={() => window.print()}
              className="px-3.5 py-2 bg-slate-800 hover:bg-slate-900 text-white text-xs font-semibold rounded-lg flex items-center gap-1.5"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>{t('طباعة الكشف', 'Print List')}</span>
            </button>
            <button
              type="button"
              onClick={exportCsv}
              className="px-3.5 py-2 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold rounded-lg flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{t('تصدير إلى إكسل (CSV)', 'Export to Excel')}</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5 text-xs">
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">{t('نوع الوثيقة', 'Doc Type')}</label>
            <select
              value={docType}
              onChange={(e) => setDocType(e.target.value as 'sales' | 'returns')}
              className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
            >
              <option value="sales">{t('1 - فواتير المبيعات', '1 - Sales Invoices')}</option>
              <option value="returns">{t('2 - مردود المبيعات', '2 - Sales Returns')}</option>
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">{t('طريقة العرض', 'View Mode')}</label>
            <select
              value={viewMode}
              onChange={(e) => setViewMode(e.target.value as 'summary' | 'analytical')}
              className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
            >
              <option value="summary">{t('1 - إجمالي', '1 - Summary')}</option>
              <option value="analytical">{t('2 - تحليلي', '2 - Analytical')}</option>
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">{t('رقم الفاتورة', 'Doc No')}</label>
            <input
              type="text"
              value={invoiceNoFilter}
              onChange={(e) => setInvoiceNoFilter(e.target.value)}
              className="w-full px-2.5 py-1.5 border border-slate-300 rounded font-mono-num"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">{t('رقم الصنف', 'Item ID')}</label>
            <input
              type="text"
              value={itemIdFilter}
              onChange={(e) => setItemIdFilter(e.target.value)}
              className="w-full px-2.5 py-1.5 border border-slate-300 rounded font-mono-num"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">{t('من تاريخ', 'From Date')}</label>
            <input
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              className="w-full px-2.5 py-1.5 border border-slate-300 rounded font-mono-num"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">{t('إلى تاريخ', 'To Date')}</label>
            <input
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              className="w-full px-2.5 py-1.5 border border-slate-300 rounded font-mono-num"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">{t('المستخدم', 'User')}</label>
            <select
              value={userFilter}
              onChange={(e) => setUserFilter(e.target.value)}
              className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
            >
              <option value="">{t('الكل', 'All')}</option>
              {db.users.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.nameAr}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <table className="w-full text-xs">
          <thead className="bg-slate-100 border-b border-slate-200">
            <tr>
              <th className="py-2.5 px-3 text-start">{t('رقم الوثيقة', 'Doc No')}</th>
              <th className="py-2.5 px-3 text-start">{t('التاريخ', 'Date')}</th>
              <th className="py-2.5 px-3 text-start">{t('الكاشير', 'Cashier')}</th>
              <th className="py-2.5 px-3 text-start">{t('العملة', 'Curr')}</th>
              <th className="py-2.5 px-3 text-end">{t('مبلغ الفاتورة', 'Gross')}</th>
              <th className="py-2.5 px-3 text-end">{t('الخصم', 'Discount')}</th>
              <th className="py-2.5 px-3 text-end">{t('الضريبة', 'VAT')}</th>
              <th className="py-2.5 px-3 text-end">{t('الصافي', 'Net')}</th>
              <th className="py-2.5 px-3 text-center">{t('السداد / الترحيل', 'Payment / Post')}</th>
              <th className="py-2.5 px-3 text-center print:hidden">{t('طباعة', 'Print')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filteredDocs.map((d) => {
              const no = 'invoiceNo' in d ? d.invoiceNo : d.returnNo;
              const isCreditInv = 'invoiceNo' in d && d.payment?.method === 'credit';
              const creditRem = 'invoiceNo' in d ? getCreditInvoiceRemaining(d) : 0;
              return (
                <React.Fragment key={no}>
                  <tr className="hover:bg-slate-50 font-medium">
                    <td className="py-2 px-3 font-mono-num font-bold text-blue-800">{no}</td>
                    <td className="py-2 px-3 font-mono-num">{d.date}</td>
                    <td className="py-2 px-3">{d.userName}</td>
                    <td className="py-2 px-3 font-mono-num">{d.currencyCode}</td>
                    <td className="py-2 px-3 text-end font-mono-num">{d.grossTotal.toFixed(2)}</td>
                    <td className="py-2 px-3 text-end font-mono-num text-red-700">{d.totalDiscount.toFixed(2)}</td>
                    <td className="py-2 px-3 text-end font-mono-num">{d.vatTotal.toFixed(2)}</td>
                    <td className="py-2 px-3 text-end font-mono-num font-bold">{d.netTotal.toFixed(2)}</td>
                    <td className="py-2 px-3 text-center">
                      <div className="flex flex-col items-center gap-0.5">
                        {isCreditInv && creditRem > 0 ? (
                          <button
                            type="button"
                            onClick={() => navigateTo('POST010')}
                            className="px-2 py-0.5 bg-amber-100 hover:bg-amber-200 text-amber-900 rounded text-[11px] font-semibold"
                          >
                            {t(`آجل (متبقي ${creditRem.toFixed(2)}) · سداد`, `Credit Due ${creditRem.toFixed(2)} · Pay`)}
                          </button>
                        ) : isCreditInv ? (
                          <span className="text-emerald-700 text-[11px] font-semibold">
                            {t('آجل — مسددة', 'Credit Paid')}
                          </span>
                        ) : null}
                        {d.isPosted ? (
                          <span className="text-emerald-700 font-semibold text-[11px]">{t('مرحل', 'Posted')}</span>
                        ) : (
                          <span className="text-slate-500 text-[11px]">{t('غير مرحل', 'Unposted')}</span>
                        )}
                      </div>
                    </td>
                    <td className="py-2 px-3 text-center print:hidden">
                      <button
                        type="button"
                        onClick={() => void handlePrintDoc(d)}
                        className="px-2.5 py-1 bg-slate-100 hover:bg-blue-50 hover:text-blue-700 text-slate-700 rounded text-[11px] font-semibold inline-flex items-center gap-1"
                      >
                        <Printer className="w-3 h-3" />
                        <span>{t('طباعة', 'Print')}</span>
                      </button>
                    </td>
                  </tr>
                  {viewMode === 'analytical' &&
                    d.lines.map((l) => (
                      <tr key={l.lineId} className="bg-slate-50/70 text-[11px] text-slate-600">
                        <td className="py-1 px-6 font-mono-num" colSpan={2}>
                          ↳ {l.itemId}
                        </td>
                        <td className="py-1 px-3" colSpan={2}>
                          {isAr ? l.itemNameAr : l.itemNameEn} ({isAr ? l.unitNameAr : l.unitNameEn})
                        </td>
                        <td className="py-1 px-3 text-end font-mono-num">
                          {l.qty} × {l.unitPrice}
                        </td>
                        <td className="py-1 px-3 text-end font-mono-num">{l.discountAmount.toFixed(2)}</td>
                        <td className="py-1 px-3 text-end font-mono-num">{l.vatAmount.toFixed(2)}</td>
                        <td className="py-1 px-3 text-end font-mono-num">{l.lineTotalNet.toFixed(2)}</td>
                        <td />
                        <td className="print:hidden" />
                      </tr>
                    ))}
                </React.Fragment>
              );
            })}
          </tbody>
          <tfoot className="bg-slate-100 border-t border-slate-300 font-bold text-xs">
            <tr>
              <td colSpan={5} className="py-2.5 px-3 text-end">
                {t('الإجماليات:', 'Totals:')}
              </td>
              <td className="py-2.5 px-3 text-end font-mono-num">{totals.discount.toFixed(2)}</td>
              <td className="py-2.5 px-3 text-end font-mono-num">{totals.vat.toFixed(2)}</td>
              <td className="py-2.5 px-3 text-end font-mono-num text-blue-900">{totals.net.toFixed(2)}</td>
              <td />
              <td className="print:hidden" />
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
    {(printingInvoice || printingReturn) && (
      <PrintableInvoiceModal
        invoice={printingInvoice}
        salesReturn={printingReturn}
        autoPrint
        onClose={() => {
          setPrintingInvoice(null);
          setPrintingReturn(null);
        }}
      />
    )}
    </>
  );
};

/* ==================== POST016: قارئ الأسعار ==================== */
export const PriceReaderScreen: React.FC = () => {
  const { db, t, language, currentMachine } = usePos();
  const isAr = language === 'ar';
  const [query, setQuery] = useState('001-0001');
  const found = useMemo(
    () => findItemAndUnitByInput(db.items, query, db.variables.scaleBarcodePrefix),
    [db.items, db.variables.scaleBarcodePrefix, query]
  );

  return (
    <div className="max-w-3xl mx-auto space-y-5">
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="text-center space-y-1">
          <h2 className="font-display font-bold text-xl text-slate-900">
            {t('شاشة قارئ الأسعار للعملاء (POST016)', 'Customer Price Checker (POST016)')}
          </h2>
          <p className="text-xs text-slate-500">
            {t('امسح باركود المنتج أو أدخل رقمه لعرض الأسعار والوحدات', 'Scan barcode or enter item ID to check price')}
          </p>
        </div>

        <div className="relative">
          <Barcode className="w-5 h-5 text-slate-400 absolute top-3 start-3.5 pointer-events-none" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t('رقم الصنف أو الباركود...', 'Item ID or Barcode...')}
            className="w-full ps-11 pe-4 py-3 text-base font-mono-num border border-slate-300 rounded-xl focus:ring-2 focus:ring-blue-600 focus:outline-none"
          />
        </div>

        {found ? (
          <div className="border border-slate-200 rounded-xl p-5 bg-slate-50 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
              <div>
                <div className="text-xs font-mono-num text-slate-500">{found.item.id}</div>
                <div className="font-display font-bold text-xl text-slate-900">
                  {isAr ? found.item.nameAr : found.item.nameEn}
                </div>
              </div>
              <span className="text-xs text-slate-600">
                {isAr ? found.item.groupNameAr : found.item.groupNameEn}
              </span>
            </div>

            <table className="w-full text-xs bg-white border border-slate-200 rounded-lg overflow-hidden">
              <thead className="bg-slate-100">
                <tr>
                  <th className="py-2 px-3 text-start">{t('الوحدة', 'Unit')}</th>
                  <th className="py-2 px-3 text-end">{t('العبوة', 'Factor')}</th>
                  <th className="py-2 px-3 text-end">{t('السعر', 'Price')}</th>
                  <th className="py-2 px-3 text-end">{t('الضريبة', 'VAT %')}</th>
                  <th className="py-2 px-3 text-end">{t('إجمالي السعر', 'Final Price')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {found.item.units.map((u) => {
                  const p = u.prices[currentMachine?.priceLevelId || 1] ?? u.prices[1] ?? 0;
                  const vatAmt = round2((p * found.item.vatRatePct) / 100);
                  return (
                    <tr key={u.unitId}>
                      <td className="py-2.5 px-3 font-semibold">{isAr ? u.unitNameAr : u.unitNameEn}</td>
                      <td className="py-2.5 px-3 text-end font-mono-num">{u.factor}</td>
                      <td className="py-2.5 px-3 text-end font-mono-num">{p.toFixed(2)}</td>
                      <td className="py-2.5 px-3 text-end font-mono-num">{found.item.vatRatePct}%</td>
                      <td className="py-2.5 px-3 text-end font-mono-num font-bold text-blue-700 text-sm">
                        {(p + vatAmt).toFixed(2)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="py-8 text-center text-xs text-slate-400">
            {t('لم يتم العثور على الصنف', 'Item not found')}
          </div>
        )}
      </div>
    </div>
  );
};

/* ==================== POST010: الدفع النقدي للفواتير وسداد الآجل ==================== */
export const CashPaymentInvoicesScreen: React.FC = () => {
  const { db, t, language, currentUser, currentBranch, updateDb, showToast } = usePos();
  const isAr = language === 'ar';

  const pendingInvoices = useMemo(
    () => db.invoices.filter((i) => i.status === 'awaiting_cash_payment'),
    [db.invoices]
  );

  const unpaidCreditInvoices = useMemo(
    () =>
      db.invoices
        .filter((i) => getCreditInvoiceRemaining(i) > 0)
        .sort((a, b) => b.createdAtIso.localeCompare(a.createdAtIso)),
    [db.invoices]
  );

  const [tab, setTab] = useState<'credit_collect' | 'cash_desk'>(() =>
    pendingInvoices.length > 0 ? 'cash_desk' : 'credit_collect'
  );
  const [searchInvNo, setSearchInvNo] = useState('');
  const [paidAmount, setPaidAmount] = useState<number>(0);

  // Credit invoice settlement state
  const [creditSearch, setCreditSearch] = useState('');
  const [selectedCreditInvNo, setSelectedCreditInvNo] = useState('');
  const [creditPaidAmount, setCreditPaidAmount] = useState<number>(0);
  const [creditMethod, setCreditMethod] = useState<'cash' | 'bank'>('cash');
  const [creditCashboxId, setCreditCashboxId] = useState(
    db.cashboxes.find((c) => c.id === currentUser?.cashboxId)?.id || db.cashboxes[0]?.id || '1'
  );
  const [creditNotes, setCreditNotes] = useState('');

  const filteredCreditInvoices = useMemo(() => {
    const q = creditSearch.trim().toLowerCase();
    if (!q) return unpaidCreditInvoices;
    return unpaidCreditInvoices.filter(
      (i) =>
        i.invoiceNo.toLowerCase().includes(q) ||
        (i.payment?.customerName || '').toLowerCase().includes(q) ||
        (i.payment?.customerId || '').toLowerCase().includes(q)
    );
  }, [creditSearch, unpaidCreditInvoices]);

  const selectedCreditInv = useMemo(
    () =>
      filteredCreditInvoices.find((i) => i.invoiceNo === selectedCreditInvNo) ||
      filteredCreditInvoices[0] ||
      null,
    [filteredCreditInvoices, selectedCreditInvNo]
  );

  const selectedInvoice = useMemo(
    () => pendingInvoices.find((i) => i.invoiceNo === searchInvNo.trim()) || pendingInvoices[0] || null,
    [pendingInvoices, searchInvNo]
  );

  const handleConfirmPayment = async () => {
    if (!selectedInvoice || !currentUser) return;
    if (paidAmount < selectedInvoice.netTotal) {
      showToast(t('المبلغ المدفوع أقل من صافي الفاتورة', 'Paid amount less than invoice net'), 'error');
      return;
    }
    const change = round2(paidAmount - selectedInvoice.netTotal);
    await updateDb((prev) => {
      const stockResult = deductInvoiceStockFromItems(prev.items, {
        ...selectedInvoice,
        status: 'paid',
      });
      return {
        ...prev,
        items: stockResult.items,
        invoices: prev.invoices.map((i) =>
          i.invoiceNo === selectedInvoice.invoiceNo
            ? {
                ...i,
                status: 'paid',
                stockDeducted: true,
                payment: {
                  method: 'cash',
                  loyaltyPointsUsed: 0,
                  loyaltyAmountRedeemed: 0,
                  returnAmountUsed: 0,
                  couponAmountUsed: 0,
                  cashPaidInInvoiceCurrency: paidAmount,
                  currencySplits: [
                    {
                      currencyCode: i.currencyCode,
                      exchangeRate: i.exchangeRate,
                      amountInCurrency: paidAmount,
                      amountInInvoiceCurrency: paidAmount,
                    },
                  ],
                  cardSplits: [],
                  totalPaid: paidAmount,
                  changeReturned: change,
                },
              }
            : i
        ),
      };
    });
    showToast(
      t(`تم تسديد الفاتورة ${selectedInvoice.invoiceNo} بنجاح`, `Invoice ${selectedInvoice.invoiceNo} paid`),
      'success'
    );
    setPaidAmount(0);
  };

  const handleCollectCreditInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCreditInv || !currentUser) return;
    const custId = selectedCreditInv.payment?.customerId;
    const customer = db.customers.find((c) => c.id === custId);
    if (!customer) {
      showToast(t('تعذر العثور على سجل العميل المرتبط بالفاتورة', 'Customer record not found'), 'error');
      return;
    }
    const remaining = getCreditInvoiceRemaining(selectedCreditInv);
    const amtToPay = creditPaidAmount > 0 ? round2(creditPaidAmount) : remaining;
    if (amtToPay <= 0 || amtToPay > round2(remaining + 0.01)) {
      showToast(
        t(`المبلغ يجب أن يكون بين 0.01 و ${remaining.toFixed(2)}`, `Amount must be between 0.01 and ${remaining.toFixed(2)}`),
        'error'
      );
      return;
    }

    const cashbox = db.cashboxes.find((c) => c.id === creditCashboxId) || db.cashboxes[0];
    const bankCode = db.creditCardTypes[0]?.bankAccountCode || '1112010001';
    const targetAccountCode = creditMethod === 'cash' ? (cashbox?.accountCode || '1111010000') : bankCode;
    const targetAccountName =
      creditMethod === 'cash'
        ? cashbox?.[isAr ? 'nameAr' : 'nameEn'] || targetAccountCode
        : db.accounts.find((a) => a.code === bankCode)?.[isAr ? 'nameAr' : 'nameEn'] || bankCode;

    const receiptNo = `CR-${Date.now().toString().slice(-6)}`;
    const now = new Date();
    const dateStr = now.toISOString().slice(0, 10);
    const timeStr = now.toTimeString().slice(0, 8);
    const exRate = selectedCreditInv.exchangeRate || 1;
    const localAmt = round2(amtToPay * exRate);

    const je = buildCustomerCreditReceiptJournalEntry({
      receiptNo,
      date: dateStr,
      branchId: currentBranch?.id || '1',
      customer,
      targetAccountCode,
      targetAccountName,
      currencyCode: selectedCreditInv.currencyCode,
      exchangeRate: exRate,
      amountInCurrency: amtToPay,
      invoiceNo: selectedCreditInv.invoiceNo,
      notes: creditNotes,
      accounts: db.accounts,
      intermediate: db.intermediateAccounts,
      createdBy: currentUser.nameAr,
    });

    const receiptRecord: CreditCollectionReceipt = {
      receiptNo,
      date: dateStr,
      time: timeStr,
      branchId: currentBranch?.id || '1',
      customerId: customer.id,
      customerName: customer.nameAr,
      invoiceNo: selectedCreditInv.invoiceNo,
      paymentMethod: creditMethod,
      targetAccountCode,
      targetAccountName,
      currencyCode: selectedCreditInv.currencyCode,
      exchangeRate: exRate,
      amountInCurrency: amtToPay,
      amountInLocal: localAmt,
      notes: creditNotes.trim() || je.description,
      journalEntryNo: je.entryNo,
      createdBy: currentUser.nameAr,
    };

    await updateDb((prev) => {
      const applied = applyCreditReceiptToInvoicesAndCustomer({
        invoices: prev.invoices,
        customers: prev.customers,
        customerId: customer.id,
        amountInLocal: localAmt,
        targetInvoiceNo: selectedCreditInv.invoiceNo,
      });
      return {
        ...prev,
        invoices: applied.invoices,
        customers: applied.customers,
        creditReceipts: [receiptRecord, ...(prev.creditReceipts || [])],
        journalEntries: [je, ...prev.journalEntries],
      };
    });

    showToast(
      t(
        `تم سداد ${amtToPay.toFixed(2)} من الفاتورة الآجلة ${selectedCreditInv.invoiceNo} بسند قبض ${receiptNo}`,
        `Collected ${amtToPay.toFixed(2)} for invoice ${selectedCreditInv.invoiceNo} (Receipt ${receiptNo})`
      ),
      'success'
    );
    setCreditPaidAmount(0);
    setCreditNotes('');
    setSelectedCreditInvNo('');
  };

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display font-bold text-base text-slate-900">
              {t('الدفع النقدي وتحصيل الفواتير الآجلة (POST010)', 'Invoice Cash Payment & Credit Collection (POST010)')}
            </h2>
            <p className="text-xs text-slate-500">
              {t(
                'سداد فواتير المبيعات الآجلة عند قيام العميل بالدفع لاحقاً، أو تسديد الفواتير المحفوظة بانتظار الصندوق.',
                'Collect deferred credit sales invoices when customers pay later, or settle separated cash-desk invoices.'
              )}
            </p>
          </div>
          <div className="flex gap-2 text-xs">
            <button
              type="button"
              onClick={() => setTab('credit_collect')}
              className={`px-3.5 py-2 rounded-lg font-semibold ${
                tab === 'credit_collect' ? 'bg-blue-700 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              {t(`سداد الفواتير الآجلة (${unpaidCreditInvoices.length})`, `Credit Invoices (${unpaidCreditInvoices.length})`)}
            </button>
            <button
              type="button"
              onClick={() => setTab('cash_desk')}
              className={`px-3.5 py-2 rounded-lg font-semibold ${
                tab === 'cash_desk' ? 'bg-blue-700 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              {t(`بانتظار الصندوق (${pendingInvoices.length})`, `Awaiting Cash Desk (${pendingInvoices.length})`)}
            </button>
          </div>
        </div>
      </div>

      {tab === 'credit_collect' ? (
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-xl p-3 flex flex-wrap items-center gap-3">
            <input
              type="text"
              value={creditSearch}
              onChange={(e) => setCreditSearch(e.target.value)}
              placeholder={t('ابحث برقم الفاتورة أو اسم/رقم العميل...', 'Search by invoice no or customer...')}
              className="w-full sm:w-80 px-3 py-2 text-xs border border-slate-300 rounded-lg"
            />
          </div>

          {selectedCreditInv ? (
            <form onSubmit={handleCollectCreditInvoice} className="bg-white border border-emerald-200 rounded-xl p-5 space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                <div>
                  <span className="text-slate-500 block">{t('الفاتورة الآجلة', 'Credit Invoice')}</span>
                  <span className="font-mono-num font-bold text-sm text-blue-800">{selectedCreditInv.invoiceNo}</span>
                </div>
                <div>
                  <span className="text-slate-500 block">{t('العميل', 'Customer')}</span>
                  <span className="font-semibold text-sm text-slate-900">
                    {selectedCreditInv.payment?.customerName || selectedCreditInv.payment?.customerId}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block">{t('إجمالي الفاتورة / المسدد', 'Total / Settled')}</span>
                  <span className="font-mono-num font-semibold">
                    {selectedCreditInv.netTotal.toFixed(2)} / {(selectedCreditInv.creditSettledAmount || 0).toFixed(2)}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block">{t('المتبقي للسداد', 'Remaining Due')}</span>
                  <span className="font-mono-num font-bold text-base text-rose-700">
                    {getCreditInvoiceRemaining(selectedCreditInv).toFixed(2)} {selectedCreditInv.currencyCode}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs pt-2 border-t border-slate-100">
                <div>
                  <label className="block text-slate-600 mb-1">{t('المبلغ المدفوع (جزئي أو كامل)', 'Amount Paid')}</label>
                  <div className="flex gap-1.5">
                    <input
                      type="number"
                      min={0.01}
                      step="0.01"
                      value={creditPaidAmount || getCreditInvoiceRemaining(selectedCreditInv)}
                      onChange={(e) => setCreditPaidAmount(Number(e.target.value))}
                      className="w-full px-2.5 py-2 border border-slate-300 rounded-lg font-mono-num font-bold"
                    />
                    <button
                      type="button"
                      onClick={() => setCreditPaidAmount(getCreditInvoiceRemaining(selectedCreditInv))}
                      className="px-2.5 py-1 bg-slate-100 hover:bg-slate-200 rounded-lg whitespace-nowrap font-medium"
                    >
                      {t('كامل', 'Full')}
                    </button>
                  </div>
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">{t('طريقة التحصيل', 'Method')}</label>
                  <select
                    value={creditMethod}
                    onChange={(e) => setCreditMethod(e.target.value as 'cash' | 'bank')}
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="cash">{t('نقداً (صندوق)', 'Cash (Cashbox)')}</option>
                    <option value="bank">{t('بنك / تحويل / شبكة', 'Bank / Transfer')}</option>
                  </select>
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">{t('الصندوق المستلم', 'Cashbox')}</label>
                  <select
                    disabled={creditMethod === 'bank'}
                    value={creditCashboxId}
                    onChange={(e) => setCreditCashboxId(e.target.value)}
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-lg bg-white disabled:bg-slate-50"
                  >
                    {db.cashboxes.map((c) => (
                      <option key={c.id} value={c.id}>{c[isAr ? 'nameAr' : 'nameEn']}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">{t('ملاحظات السند', 'Notes')}</label>
                  <input
                    type="text"
                    value={creditNotes}
                    onChange={(e) => setCreditNotes(e.target.value)}
                    placeholder={t('سداد آجل...', 'Credit payment...')}
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="flex justify-end">
                <button
                  type="submit"
                  className="px-5 py-2 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold rounded-lg flex items-center gap-1.5"
                >
                  <DollarSign className="w-4 h-4" />
                  <span>{t('تحصيل وترحيل سند القبض', 'Collect & Post Receipt')}</span>
                </button>
              </div>
            </form>
          ) : (
            <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-xs text-slate-400">
              {t('لا توجد فواتير مبيعات آجلة مستحقة السداد حالياً', 'No unpaid credit invoices found')}
            </div>
          )}

          {filteredCreditInvoices.length > 0 && (
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <table className="w-full text-xs">
                <thead className="bg-slate-100 border-b border-slate-200">
                  <tr>
                    <th className="py-2 px-3 text-start">{t('رقم الفاتورة', 'Invoice No')}</th>
                    <th className="py-2 px-3 text-start">{t('التاريخ', 'Date')}</th>
                    <th className="py-2 px-3 text-start">{t('العميل', 'Customer')}</th>
                    <th className="py-2 px-3 text-end">{t('الصافي', 'Net')}</th>
                    <th className="py-2 px-3 text-end">{t('المسدد', 'Paid')}</th>
                    <th className="py-2 px-3 text-end">{t('المتبقي', 'Remaining')}</th>
                    <th className="py-2 px-3 text-center">{t('اختيار', 'Select')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredCreditInvoices.map((inv) => {
                    const rem = getCreditInvoiceRemaining(inv);
                    const isSel = selectedCreditInv?.invoiceNo === inv.invoiceNo;
                    return (
                      <tr key={inv.invoiceNo} className={isSel ? 'bg-blue-50/70' : 'hover:bg-slate-50'}>
                        <td className="py-2 px-3 font-mono-num font-bold text-blue-800">{inv.invoiceNo}</td>
                        <td className="py-2 px-3 font-mono-num">{inv.date}</td>
                        <td className="py-2 px-3 font-semibold">{inv.payment?.customerName || inv.payment?.customerId}</td>
                        <td className="py-2 px-3 text-end font-mono-num">{inv.netTotal.toFixed(2)}</td>
                        <td className="py-2 px-3 text-end font-mono-num text-emerald-700">{(inv.creditSettledAmount || 0).toFixed(2)}</td>
                        <td className="py-2 px-3 text-end font-mono-num font-bold text-rose-700">{rem.toFixed(2)}</td>
                        <td className="py-2 px-3 text-center">
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedCreditInvNo(inv.invoiceNo);
                              setCreditPaidAmount(rem);
                            }}
                            className="px-2.5 py-1 bg-blue-700 text-white rounded text-xs"
                          >
                            {t('سداد', 'Pay')}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : (
        <>
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <input
              type="text"
              value={searchInvNo}
              onChange={(e) => setSearchInvNo(e.target.value)}
              placeholder={t('أدخل رقم الفاتورة...', 'Enter Invoice No...')}
              className="w-64 px-3 py-2 text-xs border border-slate-300 rounded-lg font-mono-num"
            />
          </div>

          {selectedInvoice ? (
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                <div>
                  <span className="text-slate-500 block">{t('رقم الفاتورة', 'Invoice No')}</span>
                  <span className="font-mono-num font-bold text-sm">{selectedInvoice.invoiceNo}</span>
                </div>
                <div>
                  <span className="text-slate-500 block">{t('مبلغ الفاتورة', 'Invoice Net')}</span>
                  <span className="font-mono-num font-bold text-sm text-blue-700">
                    {selectedInvoice.netTotal.toFixed(2)}
                  </span>
                </div>
                <div>
                  <label className="text-slate-500 block mb-1">{t('المبلغ المدفوع', 'Paid Amount')}</label>
                  <input
                    type="number"
                    value={paidAmount}
                    onChange={(e) => setPaidAmount(Number(e.target.value))}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded font-mono-num"
                  />
                </div>
                <div>
                  <span className="text-slate-500 block">{t('المبلغ المتبقي', 'Change')}</span>
                  <span className="font-mono-num font-bold text-sm text-emerald-700">
                    {round2(paidAmount - selectedInvoice.netTotal).toFixed(2)}
                  </span>
                </div>
              </div>

              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => void handleConfirmPayment()}
                  className="px-5 py-2 bg-emerald-700 text-white text-xs font-semibold rounded-lg flex items-center gap-1.5"
                >
                  <DollarSign className="w-4 h-4" />
                  <span>{t('تسديد وحفظ', 'Pay & Save')}</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-xs text-slate-400">
              {t(
                'لا توجد فواتير بانتظار الدفع النقدي حالياً (فعّل متغير "تدفيع الفواتير من شاشة التدفيع" لتجربة الفصل بين البيع والصندوق).',
                'No invoices awaiting cash payment.'
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
};

/* ==================== POST006: الدفع النقدي للمرتجعات ==================== */
export const CashPaymentReturnsScreen: React.FC = () => {
  const { db, session, currentUser, currentMachine, t, updateDb, showToast } = usePos();
  const [returnNoInput, setReturnNoInput] = useState('');
  const [notes, setNotes] = useState('');

  const unpaidReturns = useMemo(
    () =>
      db.returns.filter(
        (r) => r.paymentMethod === 'cash' && !r.cashPaidOut && !r.usedInExchangeInvoiceNo
      ),
    [db.returns]
  );

  const selectedReturn = useMemo(
    () => unpaidReturns.find((r) => r.returnNo === returnNoInput.trim()) || unpaidReturns[0] || null,
    [returnNoInput, unpaidReturns]
  );

  const handlePayoutReturn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedReturn || !currentUser || !currentMachine || !session) return;

    const payoutNo = `PO-${Date.now().toString().slice(-6)}`;
    await updateDb((prev) => ({
      ...prev,
      returns: prev.returns.map((r) =>
        r.returnNo === selectedReturn.returnNo ? { ...r, cashPaidOut: true } : r
      ),
      returnPayouts: [
        ...prev.returnPayouts,
        {
          payoutNo,
          date: new Date().toISOString().slice(0, 10),
          time: new Date().toTimeString().slice(0, 8),
          branchId: session.branchId,
          machineId: currentMachine.id,
          userId: currentUser.id,
          userName: currentUser.nameAr,
          returnNo: selectedReturn.returnNo,
          currencyCode: selectedReturn.currencyCode,
          exchangeRate: selectedReturn.exchangeRate,
          amount: selectedReturn.netTotal,
          notes,
          isPosted: false,
        },
      ],
    }));

    showToast(
      t(
        `تم صرف مبلغ ${selectedReturn.netTotal.toFixed(2)} نقداً للمردود ${selectedReturn.returnNo} (سند ${payoutNo})`,
        `Cash payout ${payoutNo} saved for return ${selectedReturn.returnNo}`
      ),
      'success'
    );
    setReturnNoInput('');
    setNotes('');
  };

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-xl p-4">
        <h2 className="font-display font-bold text-base text-slate-900">
          {t('الدفع النقدي للمرتجعات (POST006)', 'Cash Payment for Returns (POST006)')}
        </h2>
        <p className="text-xs text-slate-500 mt-0.5">
          {t(
            'صرف قيمة فاتورة المردود نقداً للعميل وإقفال حساب وسيط المرتجعات والاستبدالات إلى صندوق نقطة البيع عند الترحيل.',
            'Issue cash refund voucher for an approved sales return.'
          )}
        </p>
      </div>

      <form onSubmit={handlePayoutReturn} className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              {t('رقم فاتورة المردود', 'Return Invoice No')}
            </label>
            <select
              value={selectedReturn?.returnNo || ''}
              onChange={(e) => setReturnNoInput(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white font-mono-num"
            >
              {unpaidReturns.length === 0 ? (
                <option value="">{t('لا توجد مرتجعات بانتظار الصرف', 'No pending returns')}</option>
              ) : (
                unpaidReturns.map((r) => (
                  <option key={r.returnNo} value={r.returnNo}>
                    {r.returnNo} - {r.netTotal.toFixed(2)} ({r.date})
                  </option>
                ))
              )}
            </select>
          </div>

          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              {t('قيمة المردود المستحقة للصرف', 'Refund Amount')}
            </label>
            <div className="px-3 py-2 bg-rose-50 border border-rose-200 rounded-lg font-mono-num font-bold text-rose-800">
              {selectedReturn ? `${selectedReturn.netTotal.toFixed(2)} ${selectedReturn.currencyCode}` : '0.00'}
            </div>
          </div>

          <div>
            <label className="block font-semibold text-slate-700 mb-1">{t('ملاحظات', 'Notes')}</label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg"
            />
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={!selectedReturn}
            className="px-5 py-2 bg-rose-700 hover:bg-rose-800 disabled:opacity-40 text-white text-xs font-semibold rounded-lg flex items-center gap-1.5"
          >
            <CheckCircle2 className="w-4 h-4" />
            <span>{t('حفظ وصرف سند الإرجاع النقدي', 'Save & Issue Cash Refund')}</span>
          </button>
        </div>
      </form>

      {db.returnPayouts.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-700">
            {t('سندات الدفع النقدي للمرتجعات الصادرة', 'Issued Return Cash Payouts')}
          </div>
          <table className="w-full text-xs">
            <thead className="bg-slate-50 border-b border-slate-200">
              <tr>
                <th className="py-2 px-3 text-start">{t('رقم السند', 'Payout No')}</th>
                <th className="py-2 px-3 text-start">{t('رقم المردود', 'Return No')}</th>
                <th className="py-2 px-3 text-start">{t('التاريخ', 'Date')}</th>
                <th className="py-2 px-3 text-end">{t('المبلغ', 'Amount')}</th>
                <th className="py-2 px-3 text-center">{t('الترحيل', 'Posted')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {db.returnPayouts.map((po) => (
                <tr key={po.payoutNo}>
                  <td className="py-2 px-3 font-mono-num font-bold">{po.payoutNo}</td>
                  <td className="py-2 px-3 font-mono-num">{po.returnNo}</td>
                  <td className="py-2 px-3 font-mono-num">{po.date}</td>
                  <td className="py-2 px-3 text-end font-mono-num font-semibold">{po.amount.toFixed(2)}</td>
                  <td className="py-2 px-3 text-center">
                    {po.isPosted ? t('مرحل', 'Posted') : t('غير مرحل', 'Unposted')}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
