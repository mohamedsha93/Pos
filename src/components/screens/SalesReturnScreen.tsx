import React, { useEffect, useMemo, useState } from 'react';
import { RotateCcw, Search, CheckCircle2, Trash2, ShieldAlert, Printer } from 'lucide-react';
import { usePos } from '../../context/PosContext';
import {
  calculateInvoiceTotals,
  computeLineAmounts,
  findItemAndUnitByInput,
  formatWeightLabel,
  generateDocumentNumber,
  getEffectiveInvoiceDate,
  isKilogramUnit,
  restoreReturnStockToItems,
  round3,
} from '../../core/posEngine';
import { PrintableInvoiceModal } from '../PrintableInvoiceModal';
import type { InvoiceLine, SalesReturn } from '../../types/pos';

export const SalesReturnScreen: React.FC<{ onOpenUserSwitch: () => void }> = ({
  onOpenUserSwitch,
}) => {
  const { db, session, currentUser, currentMachine, t, language, updateDb, showToast } = usePos();
  const isAr = language === 'ar';

  const [returnNo, setReturnNo] = useState('');
  const [date] = useState(() => getEffectiveInvoiceDate(new Date(), db.variables));
  const [time] = useState(() => new Date().toTimeString().slice(0, 8));
  const [originalInvoiceNo, setOriginalInvoiceNo] = useState('');
  const [priceMode, setPriceMode] = useState<'invoice_price' | 'current_price'>('invoice_price');
  const [isPreviousYears, setIsPreviousYears] = useState(false);
  const [taxPeriod, setTaxPeriod] = useState<'current' | 'previous_years'>('current');
  const [notes, setNotes] = useState('');
  const [lines, setLines] = useState<InvoiceLine[]>([]);
  const [barcodeInput, setBarcodeInput] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<'cash' | 'credit'>('cash');
  const [customerId, setCustomerId] = useState('');
  const [showPaymentModal, setShowPaymentModal] = useState(false);
  const [printingReturn, setPrintingReturn] = useState<SalesReturn | null>(null);

  const nextReturnSeq = useMemo(() => {
    const mReturns = db.returns.filter((r) => r.machineId === (currentMachine?.id || '1'));
    return (currentMachine?.returnSeqStart || 1) + mReturns.length;
  }, [currentMachine, db.returns]);

  const initReturn = () => {
    if (!currentMachine || !currentUser || !session) return;
    setReturnNo(
      generateDocumentNumber({
        fiscalYear: db.fiscalYear,
        serverNo: session.serverNo,
        machineCode: currentMachine.code,
        userId: currentUser.id,
        sequence: nextReturnSeq,
        variables: db.variables,
      })
    );
    setOriginalInvoiceNo('');
    setLines([]);
    setNotes('');
    setCustomerId('');
  };

  useEffect(() => {
    if (!returnNo && currentMachine && currentUser) {
      initReturn();
    }
  });

  useEffect(() => {
    setTaxPeriod(isPreviousYears ? 'previous_years' : 'current');
  }, [isPreviousYears]);

  const themeBg =
    db.variables.returnThemeColor === 'amber'
      ? 'bg-amber-50 border-amber-200'
      : db.variables.returnThemeColor === 'indigo'
      ? 'bg-indigo-50 border-indigo-200'
      : db.variables.returnThemeColor === 'teal'
      ? 'bg-teal-50 border-teal-200'
      : 'bg-rose-50 border-rose-200';

  const needsApprovalOnOpen =
    db.variables.returnApprovalMode === 'on_open' && !currentUser?.operationPermissions.canApproveSalesReturn;

  const originalInvoice = useMemo(
    () => db.invoices.find((i) => i.invoiceNo === originalInvoiceNo.trim()),
    [db.invoices, originalInvoiceNo]
  );

  const handleLoadOriginalInvoice = () => {
    if (!originalInvoice) {
      showToast(t('رقم فاتورة المبيعات غير موجود', 'Sales invoice number not found'), 'error');
      return;
    }
    if (
      db.variables.returnCouponInvoiceMode === 'deny' &&
      (originalInvoice.payment?.couponAmountUsed || 0) > 0
    ) {
      showToast(t('لا يسمح بإرجاع فاتورة دفعت بكوبون', 'Cannot return coupon-paid invoice'), 'error');
      return;
    }
    if (
      db.variables.returnCouponInvoiceMode === 'warn' &&
      (originalInvoice.payment?.couponAmountUsed || 0) > 0
    ) {
      showToast(t('تنبيه: هذه الفاتورة مدفوعة بكوبون', 'Warning: Coupon-paid invoice'), 'warning');
    }

    // Check return days window
    const invTime = new Date(originalInvoice.date).getTime();
    const retTime = new Date(date).getTime();
    const diffDays = Math.floor((retTime - invTime) / (1000 * 60 * 60 * 24));
    const maxDays =
      db.variables.returnExchangeScope === 'per_machine'
        ? currentMachine?.returnDays || 14
        : db.variables.defaultReturnDays;

    if (diffDays > maxDays) {
      showToast(
        t(`تم تجاوز فترة الإرجاع المحددة (${maxDays} يوم)`, `Return period (${maxDays} days) exceeded`),
        'error'
      );
      return;
    }

    if (!currentUser?.operationPermissions.canLoadAllInvoiceItemsToReturn) {
      showToast(
        t('لا تملك صلاحية إنزال كل الأصناف تلقائياً، امسح الأصناف يدوياً', 'Scan items manually'),
        'info'
      );
      return;
    }

    const loaded = originalInvoice.lines.map((l) => {
      if (priceMode === 'current_price') {
        const item = db.items.find((it) => it.id === l.itemId);
        const unit = item?.units.find((u) => u.unitId === l.unitId);
        const currPrice = unit?.prices[currentMachine?.priceLevelId || 1] ?? l.unitPrice;
        const amounts = computeLineAmounts({
          qty: l.qty,
          unitPrice: currPrice,
          discountPct: l.discountPct,
          vatRatePct: l.vatRatePct,
          useVat: currentMachine?.useVat ?? true,
          vatCalcMethod: currentMachine?.vatCalcMethod ?? 'exclusive',
          discountRounding: db.variables.itemDiscountRounding,
        });
        return { ...l, unitPrice: currPrice, ...amounts };
      }
      return { ...l };
    });
    setLines(loaded);
    if (originalInvoice.payment?.method === 'credit' && originalInvoice.payment.customerId) {
      setPaymentMethod('credit');
      setCustomerId(originalInvoice.payment.customerId);
    }
    showToast(t(`تم إنزال أصناف الفاتورة ${originalInvoice.invoiceNo}`, 'Invoice items loaded'), 'success');
  };

  const handleAddReturnItem = (e: React.FormEvent) => {
    e.preventDefault();
    if (!barcodeInput.trim() || !currentMachine) return;

    if (currentUser?.operationPermissions.requireSalesInvoiceNoInReturn && !originalInvoiceNo.trim()) {
      showToast(t('إدخال رقم فاتورة المبيعات إجباري في المردود', 'Sales invoice number is required'), 'error');
      return;
    }

    const found = findItemAndUnitByInput(db.items, barcodeInput, db.variables.scaleBarcodePrefix);
    if (!found) {
      showToast(t('رقم الصنف أو الباركود غير موجود', 'Item not found'), 'error');
      return;
    }

    if (originalInvoice) {
      const origLine = originalInvoice.lines.find((l) => l.itemId === found.item.id);
      if (!origLine) {
        showToast(t('رقم الصنف غير موجود في هذه الفاتورة', 'Item not in original invoice'), 'error');
        return;
      }
      const price =
        priceMode === 'invoice_price'
          ? origLine.unitPrice
          : found.unit.prices[currentMachine.priceLevelId] ?? found.unit.prices[1];
      const amounts = computeLineAmounts({
        qty: found.qty,
        unitPrice: price,
        discountPct: origLine.discountPct,
        vatRatePct: origLine.vatRatePct,
        useVat: currentMachine.useVat,
        vatCalcMethod: currentMachine.vatCalcMethod,
        discountRounding: db.variables.itemDiscountRounding,
      });
      setLines((prev) => [
        ...prev,
        {
          ...origLine,
          lineId: `RL-${Date.now()}`,
          qty: found.qty,
          unitPrice: price,
          ...amounts,
        },
      ]);
    } else {
      const price = found.unit.prices[currentMachine.priceLevelId] ?? found.unit.prices[1];
      const amounts = computeLineAmounts({
        qty: found.qty,
        unitPrice: price,
        discountPct: 0,
        vatRatePct: found.item.vatRatePct,
        useVat: currentMachine.useVat,
        vatCalcMethod: currentMachine.vatCalcMethod,
        discountRounding: db.variables.itemDiscountRounding,
      });
      setLines((prev) => [
        ...prev,
        {
          lineId: `RL-${Date.now()}`,
          itemId: found.item.id,
          itemNameAr: found.item.nameAr,
          itemNameEn: found.item.nameEn,
          unitId: found.unit.unitId,
          unitNameAr: found.unit.unitNameAr,
          unitNameEn: found.unit.unitNameEn,
          unitFactor: found.unit.factor,
          qty: found.qty,
          freeQty: 0,
          unitPrice: price,
          costPerUnit: found.item.cost,
          discountPct: 0,
          vatRatePct: found.item.vatRatePct,
          barcode: found.unit.barcode,
          ...amounts,
        },
      ]);
    }
    setBarcodeInput('');
  };

  const totals = useMemo(
    () =>
      calculateInvoiceTotals({
        lines,
        invoiceDiscountPct: 0,
        discountInputMode: 'pct',
        variables: db.variables,
      }),
    [db.variables, lines]
  );

  const submitReturnDoc = async (forcePrint?: boolean) => {
    if (!currentUser || !currentMachine || !session) return;
    if (
      db.variables.returnApprovalMode === 'on_save' &&
      !currentUser.operationPermissions.canApproveSalesReturn
    ) {
      showToast(
        t('حفظ المردود يتطلب اعتماد مشرف المبيعات (اضغط تبديل المستخدم Ctrl+R)', 'Supervisor approval required'),
        'error'
      );
      return;
    }

    const retDoc: SalesReturn = {
      returnNo,
      date,
      time,
      createdAtIso: new Date().toISOString(),
      branchId: session.branchId,
      machineId: currentMachine.id,
      warehouseId: currentMachine.defaultWarehouseId,
      userId: currentUser.id,
      userName: currentUser.nameAr,
      approvedByUserId: currentUser.id,
      originalInvoiceNo: originalInvoiceNo.trim() || undefined,
      priceMode,
      taxPeriod,
      isPreviousYears,
      currencyCode: currentMachine.defaultCurrencyCode,
      exchangeRate: 1,
      notes,
      lines,
      totalQty: totals.totalQty,
      grossTotal: totals.grossTotal,
      itemsDiscountTotal: totals.itemsDiscountTotal,
      invoiceDiscountPct: 0,
      invoiceDiscountAmount: 0,
      totalDiscount: totals.totalDiscount,
      vatTotal: totals.vatTotal,
      netTotal: totals.netTotal,
      paymentMethod,
      customerId: paymentMethod === 'credit' ? customerId : undefined,
      customerName:
        paymentMethod === 'credit'
          ? db.customers.find((c) => c.id === customerId)?.nameAr
          : undefined,
      cashPaidOut: db.variables.returnCashHandling === 'on_return_save' && paymentMethod === 'cash',
      stockRestored: true,
      isPosted: false,
    };

    await updateDb((prev) => {
      const stockResult = restoreReturnStockToItems(prev.items, {
        ...retDoc,
        stockRestored: false,
      });
      return {
        ...prev,
        items: stockResult.items,
        customers:
          paymentMethod === 'credit' && customerId
            ? prev.customers.map((c) =>
                c.id === customerId
                  ? { ...c, currentBalance: Math.max(0, c.currentBalance - totals.netTotal) }
                  : c
              )
            : prev.customers,
        returns: [...prev.returns, retDoc],
      };
    });

    setShowPaymentModal(false);
    showToast(
      db.variables.returnCashHandling === 'on_return_save'
        ? t(`تم حفظ فاتورة المردود ${returnNo} وصرف المبلغ نقداً`, `Return ${returnNo} saved & refunded`)
        : t(
            `تم حفظ فاتورة المردود ${returnNo} (جاهزة للاستبدال أو الصرف من شاشة الدفع النقدي للمرتجعات)`,
            `Return ${returnNo} saved (ready for Exchange or Return Cash Payout)`
          ),
      'success'
    );
    if (forcePrint || db.variables.printAfterSave) {
      setPrintingReturn(retDoc);
    }
    initReturn();
  };

  const handleSaveReturn = (e: React.FormEvent) => {
    e.preventDefault();
    void submitReturnDoc(true);
  };

  if (needsApprovalOnOpen) {
    return (
      <div className="bg-white border border-rose-200 rounded-xl p-8 text-center space-y-3">
        <ShieldAlert className="w-10 h-10 text-rose-600 mx-auto" />
        <h3 className="font-display font-bold text-base text-slate-900">
          {t('مطلوب اعتماد مشرف المبيعات لفتح شاشة مردود المبيعات', 'Supervisor Approval Required')}
        </h3>
        <p className="text-xs text-slate-600">
          {t(
            'بحسب متغير (نوع اعتماد مردود المبيعات: عند فتح الشاشة)، لا يملك الكاشير الحالي صلاحية اعتماد المردود.',
            'Per return approval setting (On Open), current cashier lacks return approval permission.'
          )}
        </p>
        <button
          type="button"
          onClick={onOpenUserSwitch}
          className="px-4 py-2 bg-rose-700 text-white text-xs font-semibold rounded-lg"
        >
          {t('تبديل المستخدم للمشرف (Ctrl+R)', 'Switch to Supervisor (Ctrl+R)')}
        </button>
      </div>
    );
  }

  return (
    <>
    <div className={printingReturn ? 'space-y-4 print:hidden' : 'space-y-4'}>
      <div className={`border rounded-xl p-4 ${themeBg}`}>
        <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
          <div className="flex items-center gap-2">
            <RotateCcw className="w-5 h-5 text-rose-700" />
            <h2 className="font-display font-bold text-base text-slate-900">
              {t('فاتورة مردود المبيعات (POST002)', 'Sales Return Invoice (POST002)')}
            </h2>
          </div>
          <span className="text-xs font-medium text-rose-800">
            {t(
              `آلية المعالجة الحالية: ${
                db.variables.returnCashHandling === 'on_return_save'
                  ? 'دفع فوري عند الحفظ'
                  : db.variables.returnCashHandling === 'cash_or_exchange'
                  ? 'دفع نقدي من شاشة المرتجعات أو استبدال'
                  : 'استبدال فقط'
              }`,
              `Handling: ${db.variables.returnCashHandling}`
            )}
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3 text-xs">
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
              {t('رقم المردود', 'Return No')}
            </label>
            <input
              type="text"
              readOnly
              value={returnNo}
              className="w-full px-2.5 py-1.5 font-mono-num font-bold bg-white border border-rose-200 rounded"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
              {t('التاريخ / الوقت', 'Date / Time')}
            </label>
            <div className="px-2.5 py-1.5 font-mono-num bg-white border border-rose-200 rounded">
              {date} · {time}
            </div>
          </div>
          <div className="col-span-2">
            <label htmlFor="ret-orig-inv" className="block text-[11px] font-semibold text-slate-600 mb-1">
              {t('رقم فاتورة المبيعات المردودة', 'Original Sales Invoice No')}
            </label>
            <div className="flex gap-1.5">
              <select
                id="ret-orig-inv"
                value={originalInvoiceNo}
                onChange={(e) => setOriginalInvoiceNo(e.target.value)}
                className="flex-1 px-2.5 py-1.5 border border-rose-200 rounded bg-white font-mono-num"
              >
                <option value="">{t('-- اختياري / أو اختر فاتورة --', '-- Select Invoice --')}</option>
                {db.invoices
                  .filter((i) => i.status === 'paid')
                  .map((i) => (
                    <option key={i.invoiceNo} value={i.invoiceNo}>
                      {i.invoiceNo} ({i.date} · {i.netTotal.toFixed(2)})
                    </option>
                  ))}
              </select>
              <button
                type="button"
                onClick={handleLoadOriginalInvoice}
                className="px-3 py-1.5 bg-rose-700 hover:bg-rose-800 text-white rounded font-semibold whitespace-nowrap"
              >
                {t('إنزال الأصناف', 'Load Items')}
              </button>
            </div>
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
              {t('نوع سعر الإرجاع', 'Return Price Mode')}
            </label>
            <select
              value={priceMode}
              onChange={(e) => setPriceMode(e.target.value as typeof priceMode)}
              className="w-full px-2.5 py-1.5 border border-rose-200 rounded bg-white"
            >
              <option value="invoice_price">{t('1 - سعر البيع بالفاتورة', '1 - Invoice Price')}</option>
              <option value="current_price">{t('2 - السعر الحالي', '2 - Current Price')}</option>
            </select>
          </div>
          <div className="flex flex-col justify-end pb-1">
            <label className="flex items-center gap-1.5 font-semibold text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={isPreviousYears}
                onChange={(e) => setIsPreviousYears(e.target.checked)}
              />
              <span>{t('مردود سنوات سابقة', 'Previous Years')}</span>
            </label>
            <span className="text-[10px] text-slate-500">
              {t('الفترة الضريبية:', 'Tax Period:')}{' '}
              {taxPeriod === 'current' ? t('فترة حالية', 'Current') : t('فترة سابقة', 'Previous')}
            </span>
          </div>
        </div>
      </div>

      {/* Add Return Item */}
      <form
        onSubmit={handleAddReturnItem}
        className="bg-white border border-slate-200 rounded-xl p-3 flex gap-2"
      >
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute top-2.5 start-3 pointer-events-none" />
          <input
            type="text"
            value={barcodeInput}
            onChange={(e) => setBarcodeInput(e.target.value)}
            placeholder={t('أدخل رقم الصنف أو الباركود لإرجاعه...', 'Enter item ID or barcode to return...')}
            className="w-full ps-9 pe-3 py-2 text-xs border border-slate-300 rounded-lg font-mono-num"
          />
        </div>
        <button
          type="submit"
          className="px-4 py-2 bg-rose-700 hover:bg-rose-800 text-white text-xs font-semibold rounded-lg"
        >
          {t('إضافة للمردود', 'Add Return Item')}
        </button>
      </form>

      {/* Return Lines Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <table className="w-full text-xs">
          <thead className="bg-rose-50 border-b border-rose-200 text-rose-950">
            <tr>
              <th className="py-2.5 px-3 text-start">{t('رقم الصنف', 'Item ID')}</th>
              <th className="py-2.5 px-3 text-start">{t('اسم الصنف', 'Item Name')}</th>
              <th className="py-2.5 px-3 text-start">{t('الوحدة', 'Unit')}</th>
              <th className="py-2.5 px-3 text-end">{t('الكمية المردودة', 'Return Qty')}</th>
              <th className="py-2.5 px-3 text-end">{t('السعر', 'Price')}</th>
              <th className="py-2.5 px-3 text-end">{t('الخصم', 'Disc')}</th>
              <th className="py-2.5 px-3 text-end">{t('الضريبة', 'VAT')}</th>
              <th className="py-2.5 px-3 text-end">{t('الإجمالي', 'Total')}</th>
              <th className="py-2.5 px-3 text-center">{t('حذف', 'Del')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {lines.length === 0 ? (
              <tr>
                <td colSpan={9} className="py-10 text-center text-slate-400">
                  {t('اختر فاتورة المبيعات واضغط إنزال الأصناف، أو أدخل الصنف يدوياً', 'Load an invoice or scan item')}
                </td>
              </tr>
            ) : (
              lines.map((l) => (
                <tr key={l.lineId}>
                  <td className="py-2 px-3 font-mono-num">{l.itemId}</td>
                  <td className="py-2 px-3 font-medium">{isAr ? l.itemNameAr : l.itemNameEn}</td>
                  <td className="py-2 px-3">{isAr ? l.unitNameAr : l.unitNameEn}</td>
                  <td className="py-2 px-3 text-end">
                    <div className="inline-flex flex-col items-end gap-0.5">
                      <input
                        type="number"
                        min={0.001}
                        step="0.001"
                        value={l.qty}
                        onChange={(e) => {
                          const q = round3(Math.max(0.001, Number(e.target.value)));
                          const amounts = computeLineAmounts({
                            qty: q,
                            unitPrice: l.unitPrice,
                            discountPct: l.discountPct,
                            vatRatePct: l.vatRatePct,
                            useVat: currentMachine?.useVat ?? true,
                            vatCalcMethod: currentMachine?.vatCalcMethod ?? 'exclusive',
                            discountRounding: db.variables.itemDiscountRounding,
                          });
                          setLines((prev) =>
                            prev.map((row) => (row.lineId === l.lineId ? { ...row, qty: q, ...amounts } : row))
                          );
                        }}
                        className="w-24 px-2 py-1 border border-slate-300 rounded text-end font-mono-num"
                      />
                      {isKilogramUnit(l) && (
                        <span className="text-[10px] font-medium text-emerald-700">
                          {formatWeightLabel(l.qty, isAr)}
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="py-2 px-3 text-end font-mono-num">{l.unitPrice.toFixed(2)}</td>
                  <td className="py-2 px-3 text-end font-mono-num">{l.discountAmount.toFixed(2)}</td>
                  <td className="py-2 px-3 text-end font-mono-num">{l.vatAmount.toFixed(2)}</td>
                  <td className="py-2 px-3 text-end font-mono-num font-bold">{l.lineTotalNet.toFixed(2)}</td>
                  <td className="py-2 px-3 text-center">
                    <button
                      type="button"
                      onClick={() => setLines((prev) => prev.filter((row) => row.lineId !== l.lineId))}
                      className="p-1 text-red-600 hover:bg-red-50 rounded"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Totals & Save */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap gap-6 text-xs">
          <div>
            <span className="text-slate-500 block">{t('عدد القطع', 'Pieces')}</span>
            <span className="font-mono-num font-bold text-sm">{totals.totalQty}</span>
          </div>
          <div>
            <span className="text-slate-500 block">{t('الضريبة', 'VAT')}</span>
            <span className="font-mono-num font-bold text-sm">{totals.vatTotal.toFixed(2)}</span>
          </div>
          <div>
            <span className="text-slate-500 block">{t('صافي المردود', 'Net Return')}</span>
            <span className="font-mono-num font-bold text-xl text-rose-700">{totals.netTotal.toFixed(2)}</span>
          </div>
        </div>

        <button
          type="button"
          disabled={lines.length === 0}
          onClick={() => setShowPaymentModal(true)}
          className="px-6 py-2.5 bg-rose-700 hover:bg-rose-800 disabled:opacity-40 text-white text-xs font-semibold rounded-lg flex items-center gap-1.5"
        >
          <CheckCircle2 className="w-4 h-4" />
          <span>{t('اعتماد وتدفيع المردود (F12)', 'Approve & Save Return (F12)')}</span>
        </button>
      </div>

      {/* Return Tender Modal */}
      {showPaymentModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveReturn}
            className="bg-white border border-slate-200 rounded-xl w-full max-w-md p-6 space-y-4"
          >
            <h3 className="font-display font-bold text-base text-slate-900">
              {t('تدفيع فاتورة مردود المبيعات', 'Return Tender Details')}
            </h3>
            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold mb-1">{t('طريقة الدفع', 'Method')}</label>
                <select
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value as 'cash' | 'credit')}
                  className="w-full px-3 py-2 border border-slate-300 rounded bg-white"
                >
                  <option value="cash">{t('1 - نقد / وسيط استبدال', '1 - Cash / Exchange Intermediate')}</option>
                  <option value="credit">{t('2 - آجل (خصم من رصيد العميل)', '2 - Credit Customer')}</option>
                </select>
              </div>
              {paymentMethod === 'credit' && (
                <div>
                  <label className="block font-semibold mb-1">{t('العميل الآجل', 'Credit Customer')}</label>
                  <select
                    required
                    value={customerId}
                    onChange={(e) => setCustomerId(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded bg-white"
                  >
                    <option value="">{t('-- اختر العميل --', '-- Select Customer --')}</option>
                    {db.customers
                      .filter((c) => c.customerType === 'credit')
                      .map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.id} - {c.nameAr}
                        </option>
                      ))}
                  </select>
                </div>
              )}
              <div className="p-3 bg-rose-50 border border-rose-200 rounded flex justify-between items-center">
                <span className="font-semibold text-rose-900">{t('إجمالي المردود', 'Return Net')}</span>
                <span className="font-mono-num font-bold text-lg text-rose-800">
                  {totals.netTotal.toFixed(2)}
                </span>
              </div>
            </div>
            <div className="flex flex-wrap justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowPaymentModal(false)}
                className="px-4 py-2 text-xs border border-slate-300 rounded-lg"
              >
                {t('رجوع', 'Cancel')}
              </button>
              <button
                type="button"
                onClick={() => void submitReturnDoc(false)}
                className="px-4 py-2 text-xs bg-slate-100 hover:bg-slate-200 text-slate-800 font-semibold rounded-lg"
              >
                {t('حفظ فقط', 'Save Only')}
              </button>
              <button
                type="submit"
                className="px-5 py-2 text-xs bg-rose-700 hover:bg-rose-800 text-white font-semibold rounded-lg flex items-center gap-1.5"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>{t('حفظ وطباعة المردود', 'Save & Print Return')}</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
    {printingReturn && (
      <PrintableInvoiceModal
        salesReturn={printingReturn}
        autoPrint
        onClose={() => setPrintingReturn(null)}
      />
    )}
    </>
  );
};
