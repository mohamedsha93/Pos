import React, { useEffect, useRef, useState } from 'react';
import { Printer, X } from 'lucide-react';
import { usePos } from '../context/PosContext';
import { formatQtyDisplay, formatWeightLabel, isKilogramUnit } from '../core/posEngine';
import type { SalesInvoice, SalesReturn } from '../types/pos';

interface PrintableInvoiceModalProps {
  invoice?: SalesInvoice | null;
  salesReturn?: SalesReturn | null;
  autoPrint?: boolean;
  onClose: () => void;
}

export const PrintableInvoiceModal: React.FC<PrintableInvoiceModalProps> = ({
  invoice,
  salesReturn,
  autoPrint = false,
  onClose,
}) => {
  const { db, language, t } = usePos();
  const isAr = language === 'ar';

  const doc = invoice || salesReturn;
  const isReturn = Boolean(salesReturn && !invoice);
  const initialTemplate: 'thermal' | 'a4' =
    invoice?.printTemplate || db.machines[0]?.defaultPrintTemplate || 'thermal';

  const [template, setTemplate] = useState<'thermal' | 'a4'>(initialTemplate);
  const hasTriggeredRef = useRef(false);

  useEffect(() => {
    setTemplate(initialTemplate);
    hasTriggeredRef.current = false;
  }, [doc, initialTemplate]);

  useEffect(() => {
    if (!doc || !autoPrint || hasTriggeredRef.current) return;
    hasTriggeredRef.current = true;
    const timer = window.setTimeout(() => {
      window.print();
    }, 220);
    return () => window.clearTimeout(timer);
  }, [autoPrint, doc]);

  if (!doc) return null;

  const docNo = invoice ? invoice.invoiceNo : salesReturn!.returnNo;
  const branch = db.branches.find((b) => b.id === doc.branchId) || db.branches[0];
  const machine = db.machines.find((m) => m.id === doc.machineId) || db.machines[0];
  const currency = db.currencies.find((c) => c.code === doc.currencyCode);
  const currSymbol = currency?.symbol || doc.currencyCode;

  const companyName = isAr ? db.companyNameAr : db.companyNameEn;
  const companyTagline = isAr ? db.companyTaglineAr : db.companyTaglineEn;
  const storeAddress = db.companyAddress || branch?.address || machine?.address || '';
  const storePhone = db.companyPhone || branch?.phone || machine?.phone || '';

  const customerName = invoice
    ? invoice.payment?.customerName ||
      (invoice.payment?.customerId
        ? db.customers.find((c) => c.id === invoice.payment?.customerId)?.[isAr ? 'nameAr' : 'nameEn']
        : undefined)
    : salesReturn?.customerName;
  const customerMobile = invoice?.payment?.customerMobile;

  const paymentMethodLabel = (() => {
    if (isReturn && salesReturn) {
      return salesReturn.paymentMethod === 'credit'
        ? t('آجل (تخفيض ذمم)', 'Credit (Receivable Adjustment)')
        : t('نقدي / وسيط استبدال', 'Cash / Exchange');
    }
    if (!invoice?.payment) return t('نقداً', 'Cash');
    switch (invoice.payment.method) {
      case 'cash':
        return t('نقداً', 'Cash');
      case 'credit':
        return t('آجل (ذمم عملاء)', 'Credit Sale');
      case 'card':
        return t('شبكة / بطاقة ائتمان', 'Card / Bank POS');
      case 'mixed':
        return t('دفع متعدد', 'Mixed Tenders');
    }
  })();

  const isThermal = template === 'thermal';

  return (
    <div
      data-testid="printable-invoice-modal"
      className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4 print:static print:inset-auto print:bg-white print:p-0 print:block"
    >
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-3xl max-h-[92vh] overflow-y-auto p-5 space-y-4 shadow-2xl print:max-w-none print:max-h-none print:overflow-visible print:border-0 print:shadow-none print:p-0 print:m-0">
        {/* Controls Toolbar (hidden during print) */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3 print:hidden">
          <div className="flex items-center gap-2">
            <h3 className="font-display font-bold text-sm text-slate-900">
              {isReturn
                ? t('طباعة فاتورة مردود المبيعات', 'Print Sales Return')
                : t('طباعة فاتورة المبيعات', 'Print Sales Invoice')}
            </h3>
            <div className="flex items-center bg-slate-100 rounded-lg p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setTemplate('thermal')}
                className={`px-2.5 py-1 rounded-md font-semibold transition-colors ${
                  isThermal ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {t('حراري 80mm', 'Thermal 80mm')}
              </button>
              <button
                type="button"
                onClick={() => setTemplate('a4')}
                className={`px-2.5 py-1 rounded-md font-semibold transition-colors ${
                  !isThermal ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {t('رسمي A4', 'Official A4')}
              </button>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              data-testid="trigger-print-button"
              onClick={() => window.print()}
              className="px-4 py-1.5 bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold rounded-lg flex items-center gap-1.5"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>{t('طباعة الآن', 'Print Now')}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-1.5 border border-slate-300 hover:bg-slate-50 text-xs font-medium rounded-lg flex items-center gap-1"
            >
              <X className="w-3.5 h-3.5" />
              <span>{t('إغلاق', 'Close')}</span>
            </button>
          </div>
        </div>

        {/* Printable Document Sheet */}
        <div
          className={`mx-auto bg-white border border-slate-200 p-5 print:border-0 print:p-0 ${
            isThermal ? 'max-w-[340px] print:max-w-[78mm] print:w-[78mm] text-xs' : 'w-full text-sm'
          }`}
        >
          {/* Store / Company Header with Logo */}
          <div className="text-center border-b border-dashed border-slate-300 pb-3 mb-3 space-y-1">
            {db.companyLogoUrl && (
              <div className="flex justify-center mb-1.5">
                <img
                  src={db.companyLogoUrl}
                  alt={companyName}
                  className={
                    isThermal
                      ? 'max-h-14 max-w-[140px] object-contain mx-auto'
                      : 'max-h-16 max-w-[180px] object-contain mx-auto'
                  }
                />
              </div>
            )}
            <div className={`font-display font-bold text-slate-900 ${isThermal ? 'text-base' : 'text-xl'}`}>
              {companyName}
            </div>
            {companyTagline && (
              <div className="text-[11px] text-slate-600 font-medium">{companyTagline}</div>
            )}
            <div className="text-[11px] text-slate-600">
              {branch?.[isAr ? 'nameAr' : 'nameEn']}
              {machine ? ` · ${machine[isAr ? 'nameAr' : 'nameEn']}` : ''}
            </div>
            {(storeAddress || storePhone) && (
              <div className="text-[11px] text-slate-500">
                {storeAddress}
                {storeAddress && storePhone ? ' · ' : ''}
                {storePhone ? `${t('هاتف:', 'Tel:')} ${storePhone}` : ''}
              </div>
            )}
            {db.companyTaxNumber && (
              <div className="text-[11px] font-mono-num text-slate-600">
                {t('الرقم الضريبي:', 'VAT / Tax No:')} {db.companyTaxNumber}
              </div>
            )}

            <div className="pt-1.5">
              <span
                className={`inline-block px-2.5 py-0.5 rounded font-bold ${
                  isReturn
                    ? 'bg-rose-100 text-rose-900 border border-rose-200'
                    : invoice?.status === 'suspended'
                      ? 'bg-amber-100 text-amber-900 border border-amber-200'
                      : 'bg-slate-900 text-white print:bg-slate-900 print:text-white'
                } text-[11px]`}
              >
                {isReturn
                  ? t('فاتورة مردود مبيعات', 'Sales Return Invoice')
                  : invoice?.status === 'suspended'
                    ? t('فاتورة مبدئية / معلقة', 'Proforma / Suspended Invoice')
                    : db.companyTaxNumber
                      ? t('فاتورة ضريبية مبسطة', 'Simplified Tax Invoice')
                      : t('فاتورة مبيعات', 'Sales Invoice')}
              </span>
            </div>

            <div className="font-mono-num text-xs font-bold text-slate-900 pt-1">
              {t('رقم الفاتورة:', 'Invoice No:')} {docNo}
            </div>
            <div className="font-mono-num text-[11px] text-slate-600">
              {doc.date} {doc.time} · {t('الكاشير:', 'Cashier:')} {doc.userName}
            </div>
            {isReturn && salesReturn?.originalInvoiceNo && (
              <div className="font-mono-num text-[11px] text-rose-700 font-semibold">
                {t('مرجع فاتورة المبيعات:', 'Original Invoice:')} {salesReturn.originalInvoiceNo}
              </div>
            )}
          </div>

          {/* Customer / Payment Meta Strip */}
          <div className="border-b border-dashed border-slate-300 pb-2 mb-2.5 text-[11px] space-y-0.5">
            <div className="flex justify-between gap-2">
              <span className="text-slate-500">{t('العميل:', 'Customer:')}</span>
              <span className="font-semibold text-slate-900">
                {customerName || t('عميل نقدي عام', 'Walk-in Cash Customer')}
                {customerMobile ? ` (${customerMobile})` : ''}
              </span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-slate-500">{t('طريقة الدفع:', 'Payment Method:')}</span>
              <span className="font-semibold text-slate-900">{paymentMethodLabel}</span>
            </div>
            {doc.notes && (
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">{t('ملاحظات:', 'Notes:')}</span>
                <span className="text-slate-800">{doc.notes}</span>
              </div>
            )}
          </div>

          {/* Lines Table */}
          <table className={`w-full mb-3 ${isThermal ? 'text-[11px]' : 'text-xs'}`}>
            <thead>
              <tr className="border-b border-slate-300 text-slate-700 bg-slate-50">
                <th className="py-1.5 px-1 text-start">{t('الصنف', 'Item')}</th>
                <th className="py-1.5 px-1 text-end">{t('الكمية', 'Qty')}</th>
                <th className="py-1.5 px-1 text-end">{t('السعر', 'Price')}</th>
                {!isThermal && <th className="py-1.5 px-1 text-end">{t('الخصم', 'Disc')}</th>}
                {!isThermal && <th className="py-1.5 px-1 text-end">{t('الضريبة', 'VAT')}</th>}
                <th className="py-1.5 px-1 text-end">{t('المجموع', 'Total')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {doc.lines.map((l) => {
                const isKg = isKilogramUnit(l);
                return (
                  <tr key={l.lineId}>
                    <td className="py-1.5 px-1">
                      <div className="font-semibold text-slate-900">{isAr ? l.itemNameAr : l.itemNameEn}</div>
                      <div className="text-[10px] text-slate-500">
                        {isAr ? l.unitNameAr : l.unitNameEn}
                        {l.discountAmount > 0 && isThermal
                          ? ` · ${t('خصم:', 'Disc:')} ${l.discountAmount.toFixed(2)}`
                          : ''}
                      </div>
                    </td>
                    <td className="py-1.5 px-1 text-end font-mono-num">
                      {formatQtyDisplay(l.qty, isKg)}
                      {l.freeQty > 0 ? `+${l.freeQty}` : ''}
                      {isKg && (
                        <span className="block text-[9px] text-slate-500">
                          {formatWeightLabel(l.qty, isAr)}
                        </span>
                      )}
                    </td>
                    <td className="py-1.5 px-1 text-end font-mono-num">{l.unitPrice.toFixed(2)}</td>
                    {!isThermal && (
                      <td className="py-1.5 px-1 text-end font-mono-num">{l.discountAmount.toFixed(2)}</td>
                    )}
                    {!isThermal && (
                      <td className="py-1.5 px-1 text-end font-mono-num">{l.vatAmount.toFixed(2)}</td>
                    )}
                    <td className="py-1.5 px-1 text-end font-mono-num font-bold text-slate-900">
                      {l.lineTotalNet.toFixed(2)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>

          {/* Totals Summary */}
          <div className="border-t border-dashed border-slate-300 pt-2.5 space-y-1 text-xs">
            <div className="flex justify-between">
              <span className="text-slate-600">{t('إجمالي الكمية', 'Total Qty')}</span>
              <span className="font-mono-num font-semibold">{doc.totalQty}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-600">{t('الإجمالي قبل الخصم', 'Gross Total')}</span>
              <span className="font-mono-num">{doc.grossTotal.toFixed(2)}</span>
            </div>
            {doc.totalDiscount > 0 && (
              <div className="flex justify-between text-rose-700">
                <span>{t('إجمالي الخصم', 'Total Discount')}</span>
                <span className="font-mono-num">-{doc.totalDiscount.toFixed(2)}</span>
              </div>
            )}
            <div className="flex justify-between">
              <span className="text-slate-600">{t('ضريبة القيمة المضافة', 'VAT Total')}</span>
              <span className="font-mono-num">{doc.vatTotal.toFixed(2)}</span>
            </div>
            <div className="flex justify-between font-bold text-sm border-t border-slate-300 pt-1.5 text-slate-900">
              <span>{isReturn ? t('صافي المردود', 'Net Return') : t('الإجمالي الصافي المطلوب', 'Net Total Due')}</span>
              <span className="font-mono-num">
                {doc.netTotal.toFixed(2)} {currSymbol}
              </span>
            </div>

            {invoice?.payment && invoice.payment.method !== 'credit' && (
              <div className="border-t border-dashed border-slate-200 pt-1.5 mt-1.5 space-y-0.5 text-[11px] text-slate-700">
                {invoice.payment.cashPaidInInvoiceCurrency > 0 && (
                  <div className="flex justify-between">
                    <span>{t('المدفوع نقداً:', 'Cash Paid:')}</span>
                    <span className="font-mono-num">{invoice.payment.cashPaidInInvoiceCurrency.toFixed(2)}</span>
                  </div>
                )}
                {invoice.payment.cardSplits.map((cs, idx) => (
                  <div key={idx} className="flex justify-between">
                    <span>{t(`شبكة (${cs.cardName}):`, `Card (${cs.cardName}):`)}</span>
                    <span className="font-mono-num">{cs.amount.toFixed(2)}</span>
                  </div>
                ))}
                {invoice.payment.couponAmountUsed > 0 && (
                  <div className="flex justify-between">
                    <span>{t('كوبون خصم:', 'Coupon:')}</span>
                    <span className="font-mono-num">{invoice.payment.couponAmountUsed.toFixed(2)}</span>
                  </div>
                )}
                {invoice.payment.loyaltyAmountRedeemed > 0 && (
                  <div className="flex justify-between">
                    <span>{t('استبدال نقاطي:', 'Loyalty Redeemed:')}</span>
                    <span className="font-mono-num">{invoice.payment.loyaltyAmountRedeemed.toFixed(2)}</span>
                  </div>
                )}
                {invoice.payment.returnAmountUsed > 0 && (
                  <div className="flex justify-between">
                    <span>{t('استبدال بمردود:', 'Return Exchange:')}</span>
                    <span className="font-mono-num">{invoice.payment.returnAmountUsed.toFixed(2)}</span>
                  </div>
                )}
                <div className="flex justify-between font-semibold">
                  <span>{t('المتبقي للعميل:', 'Change Returned:')}</span>
                  <span className="font-mono-num">{invoice.payment.changeReturned.toFixed(2)}</span>
                </div>
              </div>
            )}
          </div>

          {/* Receipt Footer */}
          <div className="text-center text-[11px] text-slate-600 border-t border-dashed border-slate-300 mt-3 pt-2.5 space-y-1">
            {db.variables.receiptFooterText && <div>{db.variables.receiptFooterText}</div>}
            {!isReturn && db.variables.useLoyaltyPoints && (
              <div className="text-blue-800 font-medium">
                {invoice?.payment?.customerId
                  ? db.variables.loyaltyMemberNote
                  : db.variables.loyaltyNonMemberNote}
              </div>
            )}
            {db.variables.invoiceReportFooter && (
              <div className="text-[10px] text-slate-400">{db.variables.invoiceReportFooter}</div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
