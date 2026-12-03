import React, { useMemo, useState } from 'react';
import {
  Calculator,
  CheckCircle2,
  ClipboardCheck,
  Download,
  Monitor,
  Printer,
  Save,
  Scale,
  Wallet,
} from 'lucide-react';
import { usePos } from '../../context/PosContext';
import {
  buildSurplusShortageJournalEntry,
  computeExpectedCashForUser,
  round2,
} from '../../core/posEngine';
import type {
  CashierCustody,
  CashierSettlement,
  DenominationCount,
  ReturnInventoryCount,
  SurplusShortageVoucher,
} from '../../types/pos';

function exportCsv(filename: string, headers: string[], rows: (string | number)[][]) {
  const csv = [headers, ...rows]
    .map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(','))
    .join('\n');
  const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

/* ==================== POST009: معلومات الآلات (نقطة البيع) ==================== */
export const TerminalInfoScreen: React.FC = () => {
  const { db, t, language } = usePos();
  const isAr = language === 'ar';
  const [fromDate, setFromDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [toDate, setToDate] = useState(() => new Date().toISOString().slice(0, 10));

  const machineRows = useMemo(() => {
    return db.machines.map((m) => {
      const mInvoices = db.invoices.filter(
        (i) => i.machineId === m.id && i.status === 'paid' && i.date >= fromDate && i.date <= toDate
      );
      const mReturns = db.returns.filter(
        (r) => r.machineId === m.id && r.date >= fromDate && r.date <= toDate
      );
      let cashSales = 0;
      let creditSales = 0;
      let cardSales = 0;
      let discountTotal = 0;
      let vatTotal = 0;
      for (const inv of mInvoices) {
        discountTotal += inv.totalDiscount;
        vatTotal += inv.vatTotal;
        const p = inv.payment;
        if (!p || p.method === 'cash') {
          cashSales += inv.netTotal;
        } else if (p.method === 'credit') {
          creditSales += inv.netTotal;
        } else {
          cashSales += Math.max(0, p.cashPaidInInvoiceCurrency - p.changeReturned);
          cardSales += p.cardSplits.reduce((s, c) => s + c.amount, 0);
        }
      }
      const returnsTotal = mReturns.reduce((s, r) => s + r.netTotal, 0);
      const totalSales = cashSales + creditSales + cardSales;
      const netSales = totalSales - returnsTotal;
      return {
        machine: m,
        branchName: db.branches.find((b) => b.id === m.branchId)?.[isAr ? 'nameAr' : 'nameEn'] || m.branchId,
        invoiceCount: mInvoices.length,
        returnCount: mReturns.length,
        cashSales: round2(cashSales),
        creditSales: round2(creditSales),
        cardSales: round2(cardSales),
        discountTotal: round2(discountTotal),
        vatTotal: round2(vatTotal),
        returnsTotal: round2(returnsTotal),
        netSales: round2(netSales),
      };
    });
  }, [db.branches, db.invoices, db.machines, db.returns, fromDate, isAr, toDate]);

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Monitor className="w-5 h-5 text-blue-700" />
          <div>
            <h2 className="font-display font-bold text-base text-slate-900">
              {t('معلومات الآلات ونقاط البيع (POST009)', 'Terminal Info Summary (POST009)')}
            </h2>
            <p className="text-xs text-slate-500">
              {t('عرض ملخص المبيعات والمرتجعات والضريبة لكل نقطة بيع', 'Sales, returns and tax breakdown per POS terminal')}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="date"
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
            className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg font-mono-num"
          />
          <span className="text-xs text-slate-400">→</span>
          <input
            type="date"
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
            className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg font-mono-num"
          />
          <button
            type="button"
            onClick={() =>
              exportCsv(
                `terminal-info-${fromDate}.csv`,
                ['Code', 'Terminal', 'Branch', 'Invoices', 'Cash', 'Credit', 'Card', 'Returns', 'Net'],
                machineRows.map((r) => [
                  r.machine.code,
                  r.machine.nameAr,
                  r.branchName,
                  r.invoiceCount,
                  r.cashSales,
                  r.creditSales,
                  r.cardSales,
                  r.returnsTotal,
                  r.netSales,
                ])
              )
            }
            className="px-3 py-1.5 bg-slate-800 hover:bg-slate-900 text-white rounded-lg text-xs flex items-center gap-1"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{t('تصدير CSV', 'Export CSV')}</span>
          </button>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
        <table className="w-full text-xs">
          <thead className="bg-slate-100 border-b border-slate-200">
            <tr>
              <th className="py-2.5 px-3 text-start">{t('الرمز', 'Code')}</th>
              <th className="py-2.5 px-3 text-start">{t('نقطة البيع', 'Terminal')}</th>
              <th className="py-2.5 px-3 text-start">{t('الفرع', 'Branch')}</th>
              <th className="py-2.5 px-3 text-end">{t('فواتير', 'Invoices')}</th>
              <th className="py-2.5 px-3 text-end">{t('نقدي', 'Cash')}</th>
              <th className="py-2.5 px-3 text-end">{t('آجل', 'Credit')}</th>
              <th className="py-2.5 px-3 text-end">{t('شبكة', 'Card')}</th>
              <th className="py-2.5 px-3 text-end">{t('الخصم', 'Discount')}</th>
              <th className="py-2.5 px-3 text-end">{t('الضريبة', 'VAT')}</th>
              <th className="py-2.5 px-3 text-end">{t('المرتجعات', 'Returns')}</th>
              <th className="py-2.5 px-3 text-end">{t('الصافي', 'Net Sales')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {machineRows.map((r) => (
              <tr key={r.machine.id} className="hover:bg-slate-50">
                <td className="py-2.5 px-3 font-mono-num">{r.machine.code}</td>
                <td className="py-2.5 px-3 font-semibold">{r.machine[isAr ? 'nameAr' : 'nameEn']}</td>
                <td className="py-2.5 px-3">{r.branchName}</td>
                <td className="py-2.5 px-3 text-end font-mono-num">{r.invoiceCount}</td>
                <td className="py-2.5 px-3 text-end font-mono-num">{r.cashSales.toFixed(2)}</td>
                <td className="py-2.5 px-3 text-end font-mono-num">{r.creditSales.toFixed(2)}</td>
                <td className="py-2.5 px-3 text-end font-mono-num">{r.cardSales.toFixed(2)}</td>
                <td className="py-2.5 px-3 text-end font-mono-num text-amber-700">{r.discountTotal.toFixed(2)}</td>
                <td className="py-2.5 px-3 text-end font-mono-num">{r.vatTotal.toFixed(2)}</td>
                <td className="py-2.5 px-3 text-end font-mono-num text-rose-700">{r.returnsTotal.toFixed(2)}</td>
                <td className="py-2.5 px-3 text-end font-mono-num font-bold text-slate-900">{r.netSales.toFixed(2)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

/* ==================== POST012: ملخص مبيعات الكاشيرات ==================== */
export const CashierSalesSummaryScreen: React.FC = () => {
  const { db, t, language } = usePos();
  const isAr = language === 'ar';
  const [fromDate, setFromDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [toDate, setToDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [currencyCode, setCurrencyCode] = useState('ALL');

  const rows = useMemo(() => {
    return db.users.map((user) => {
      const invs = db.invoices.filter(
        (i) =>
          i.userId === user.id &&
          i.status === 'paid' &&
          i.date >= fromDate &&
          i.date <= toDate &&
          (currencyCode === 'ALL' || i.currencyCode === currencyCode)
      );
      const rets = db.returns.filter(
        (r) =>
          r.userId === user.id &&
          r.date >= fromDate &&
          r.date <= toDate &&
          (currencyCode === 'ALL' || r.currencyCode === currencyCode)
      );
      const payouts = db.returnPayouts.filter(
        (p) =>
          p.userId === user.id &&
          p.date >= fromDate &&
          p.date <= toDate &&
          (currencyCode === 'ALL' || p.currencyCode === currencyCode)
      );

      let cash = 0;
      let credit = 0;
      let card = 0;
      let coupon = 0;
      let loyalty = 0;
      let exchange = 0;
      let discounts = 0;

      for (const inv of invs) {
        discounts += inv.totalDiscount;
        const p = inv.payment;
        if (!p || p.method === 'cash') {
          cash += inv.netTotal;
        } else if (p.method === 'credit') {
          credit += inv.netTotal;
        } else {
          cash += Math.max(0, p.cashPaidInInvoiceCurrency - p.changeReturned);
          card += p.cardSplits.reduce((s, c) => s + c.amount, 0);
          coupon += p.couponAmountUsed;
          loyalty += p.loyaltyAmountRedeemed;
          exchange += p.returnAmountUsed;
        }
      }

      const returnsTotal = rets.reduce((s, r) => s + r.netTotal, 0);
      const cashPayouts = payouts.reduce((s, p) => s + p.amount, 0) +
        (db.variables.returnCashHandling === 'on_return_save'
          ? rets.filter((r) => r.paymentMethod === 'cash').reduce((s, r) => s + r.netTotal, 0)
          : 0);
      const netCash = round2(cash - cashPayouts);
      const netSales = round2(cash + credit + card + coupon + loyalty - returnsTotal);

      return {
        user,
        invCount: invs.length,
        cash: round2(cash),
        credit: round2(credit),
        card: round2(card),
        coupon: round2(coupon),
        loyalty: round2(loyalty),
        exchange: round2(exchange),
        discounts: round2(discounts),
        returnsTotal: round2(returnsTotal),
        cashPayouts: round2(cashPayouts),
        netCash,
        netSales,
      };
    });
  }, [currencyCode, db.invoices, db.returnPayouts, db.returns, db.users, db.variables.returnCashHandling, fromDate, toDate]);

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display font-bold text-base text-slate-900">
            {t('ملخص مبيعات الكاشيرات (POST012)', 'Cashier Sales Summary (POST012)')}
          </h2>
          <p className="text-xs text-slate-500">
            {t('إجمالي النقدي، الآجل، الشبكة، الاستبدالات، مدفوعات المرتجعات وصافي الصندوق لكل كاشير', 'Detailed tender, refund, exchange, and net cash breakdown by cashier')}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="date"
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
            className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg font-mono-num"
          />
          <input
            type="date"
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
            className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg font-mono-num"
          />
          <select
            value={currencyCode}
            onChange={(e) => setCurrencyCode(e.target.value)}
            className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
          >
            <option value="ALL">{t('كل العملات', 'All Currencies')}</option>
            {db.currencies.map((c) => (
              <option key={c.code} value={c.code}>
                {c.code} - {c[isAr ? 'nameAr' : 'nameEn']}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() =>
              exportCsv(
                `cashier-summary-${fromDate}.csv`,
                ['User ID', 'Name', 'Invoices', 'Cash', 'Credit', 'Card', 'Returns', 'Cash Payouts', 'Net Cash', 'Net Sales'],
                rows.map((r) => [
                  r.user.id,
                  r.user.nameAr,
                  r.invCount,
                  r.cash,
                  r.credit,
                  r.card,
                  r.returnsTotal,
                  r.cashPayouts,
                  r.netCash,
                  r.netSales,
                ])
              )
            }
            className="px-3 py-1.5 bg-slate-800 hover:bg-slate-900 text-white rounded-lg text-xs flex items-center gap-1 print:hidden"
          >
            <Download className="w-3.5 h-3.5" />
            <span>CSV</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="px-3 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white rounded-lg text-xs flex items-center gap-1 font-semibold print:hidden"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>{t('طباعة', 'Print')}</span>
          </button>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
        <table className="w-full text-xs">
          <thead className="bg-slate-100 border-b border-slate-200">
            <tr>
              <th className="py-2.5 px-3 text-start">{t('رقم الكاشير', 'ID')}</th>
              <th className="py-2.5 px-3 text-start">{t('اسم الكاشير', 'Cashier')}</th>
              <th className="py-2.5 px-3 text-end">{t('فواتير', 'Count')}</th>
              <th className="py-2.5 px-3 text-end">{t('نقدي', 'Cash')}</th>
              <th className="py-2.5 px-3 text-end">{t('آجل', 'Credit')}</th>
              <th className="py-2.5 px-3 text-end">{t('شبكة', 'Card')}</th>
              <th className="py-2.5 px-3 text-end">{t('نقاط/كوبون', 'Pts/Coupon')}</th>
              <th className="py-2.5 px-3 text-end">{t('استبدال', 'Exchange')}</th>
              <th className="py-2.5 px-3 text-end">{t('الخصم', 'Discount')}</th>
              <th className="py-2.5 px-3 text-end">{t('مدفوع مرتجع', 'Refund Out')}</th>
              <th className="py-2.5 px-3 text-end">{t('صافي النقدية', 'Net Cash')}</th>
              <th className="py-2.5 px-3 text-end">{t('صافي المبيعات', 'Net Sales')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.map((r) => (
              <tr key={r.user.id} className="hover:bg-slate-50">
                <td className="py-2.5 px-3 font-mono-num">{r.user.id}</td>
                <td className="py-2.5 px-3 font-semibold">{r.user[isAr ? 'nameAr' : 'nameEn']}</td>
                <td className="py-2.5 px-3 text-end font-mono-num">{r.invCount}</td>
                <td className="py-2.5 px-3 text-end font-mono-num">{r.cash.toFixed(2)}</td>
                <td className="py-2.5 px-3 text-end font-mono-num">{r.credit.toFixed(2)}</td>
                <td className="py-2.5 px-3 text-end font-mono-num">{r.card.toFixed(2)}</td>
                <td className="py-2.5 px-3 text-end font-mono-num">{(r.coupon + r.loyalty).toFixed(2)}</td>
                <td className="py-2.5 px-3 text-end font-mono-num">{r.exchange.toFixed(2)}</td>
                <td className="py-2.5 px-3 text-end font-mono-num">{r.discounts.toFixed(2)}</td>
                <td className="py-2.5 px-3 text-end font-mono-num text-rose-700">{r.cashPayouts.toFixed(2)}</td>
                <td className="py-2.5 px-3 text-end font-mono-num font-bold text-emerald-700">{r.netCash.toFixed(2)}</td>
                <td className="py-2.5 px-3 text-end font-mono-num font-bold text-slate-900">{r.netSales.toFixed(2)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

/* ==================== POST014: العهد المالية للكاشيرات ==================== */
export const CashierCustodyScreen: React.FC = () => {
  const { db, t, language, updateDb, showToast, currentBranch } = usePos();
  const isAr = language === 'ar';
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [userId, setUserId] = useState(db.users[0]?.id || '1');
  const [currencyCode, setCurrencyCode] = useState(db.variables.defaultCurrencyCode || 'YER');
  const [custodyAmount, setCustodyAmount] = useState(10000);
  const [settledAmount, setSettledAmount] = useState(0);
  const [notes, setNotes] = useState('');

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const user = db.users.find((u) => u.id === userId);
    if (!user) return;
    const record: CashierCustody = {
      id: `CUS-${Date.now().toString().slice(-6)}`,
      date,
      branchId: currentBranch?.id || '1',
      userId,
      userName: user.nameAr,
      currencyCode,
      custodyAmount,
      settledAmount,
      notes,
    };
    await updateDb((prev) => ({
      ...prev,
      custodies: [record, ...prev.custodies],
    }));
    showToast(t('تم حفظ العهدة المالية للكاشير', 'Cashier custody saved'), 'success');
    setNotes('');
  };

  return (
    <div className="space-y-4">
      <form onSubmit={handleSave} className="bg-white border border-slate-200 rounded-xl p-4 space-y-4">
        <div className="flex items-center gap-2">
          <Wallet className="w-5 h-5 text-blue-700" />
          <div>
            <h2 className="font-display font-bold text-base text-slate-900">
              {t('العهد المالية للكاشيرات (POST014)', 'Cashier Financial Custody (POST014)')}
            </h2>
            <p className="text-xs text-slate-500">
              {t('إثبات عهدة بداية الوردية والمبالغ المصفاة للكاشير عند نهاية الدوام', 'Record start-of-shift float and end-of-shift settled cash')}
            </p>
          </div>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-6 gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">{t('التاريخ', 'Date')}</label>
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-lg font-mono-num"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">{t('الكاشير', 'Cashier')}</label>
            <select
              value={userId}
              onChange={(e) => setUserId(e.target.value)}
              className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-lg"
            >
              {db.users.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.id} - {u[isAr ? 'nameAr' : 'nameEn']}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">{t('العملة', 'Currency')}</label>
            <select
              value={currencyCode}
              onChange={(e) => setCurrencyCode(e.target.value)}
              className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-lg"
            >
              {db.currencies.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.code}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">{t('مبلغ العهدة', 'Custody Float')}</label>
            <input
              type="number"
              min={0}
              value={custodyAmount}
              onChange={(e) => setCustodyAmount(Number(e.target.value))}
              className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-lg font-mono-num"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">{t('المبلغ المصفى', 'Settled Amount')}</label>
            <input
              type="number"
              min={0}
              value={settledAmount}
              onChange={(e) => setSettledAmount(Number(e.target.value))}
              className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-lg font-mono-num"
            />
          </div>
          <div className="flex items-end">
            <button
              type="submit"
              className="w-full py-2 px-3 bg-blue-700 hover:bg-blue-800 text-white rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5"
            >
              <Save className="w-4 h-4" />
              <span>{t('حفظ العهدة', 'Save Custody')}</span>
            </button>
          </div>
        </div>
        <div>
          <input
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder={t('البيان / الملاحظات...', 'Notes...')}
            className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
          />
        </div>
      </form>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <table className="w-full text-xs">
          <thead className="bg-slate-100 border-b border-slate-200">
            <tr>
              <th className="py-2.5 px-3 text-start">{t('المرجع', 'ID')}</th>
              <th className="py-2.5 px-3 text-start">{t('التاريخ', 'Date')}</th>
              <th className="py-2.5 px-3 text-start">{t('الكاشير', 'Cashier')}</th>
              <th className="py-2.5 px-3 text-start">{t('العملة', 'Curr')}</th>
              <th className="py-2.5 px-3 text-end">{t('العهدة', 'Float')}</th>
              <th className="py-2.5 px-3 text-end">{t('المصفى', 'Settled')}</th>
              <th className="py-2.5 px-3 text-start">{t('ملاحظات', 'Notes')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {db.custodies.map((c) => (
              <tr key={c.id} className="hover:bg-slate-50">
                <td className="py-2.5 px-3 font-mono-num font-bold">{c.id}</td>
                <td className="py-2.5 px-3 font-mono-num">{c.date}</td>
                <td className="py-2.5 px-3">{c.userName}</td>
                <td className="py-2.5 px-3 font-mono-num">{c.currencyCode}</td>
                <td className="py-2.5 px-3 text-end font-mono-num font-semibold">{c.custodyAmount.toFixed(2)}</td>
                <td className="py-2.5 px-3 text-end font-mono-num">{c.settledAmount.toFixed(2)}</td>
                <td className="py-2.5 px-3 text-slate-600">{c.notes}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

/* ==================== POST013: تصفية مبيعات الكاشيرات ==================== */
export const CashierSettlementScreen: React.FC = () => {
  const { db, t, language, updateDb, showToast, currentBranch, currentUser, navigateTo } = usePos();
  const isAr = language === 'ar';
  const today = new Date().toISOString().slice(0, 10);

  const [userId, setUserId] = useState(currentUser?.id || db.users[0]?.id || '1');
  const [fromDate, setFromDate] = useState(today);
  const [toDate, setToDate] = useState(today);
  const [fromTime, setFromTime] = useState('00:00');
  const [toTime, setToTime] = useState('23:59');
  const [notes, setNotes] = useState('');

  const localCurrency = db.currencies.find((c) => c.isLocal) || db.currencies[0];
  const foreignCurrencies = db.currencies.filter((c) => !c.isLocal);

  const [localCounts, setLocalCounts] = useState<Record<number, number>>(() => {
    const map: Record<number, number> = {};
    localCurrency?.denominations.forEach((d) => {
      map[d.value] = 0;
    });
    return map;
  });

  const [foreignCounts, setForeignCounts] = useState<Record<string, Record<number, number>>>(() => {
    const out: Record<string, Record<number, number>> = {};
    foreignCurrencies.forEach((fc) => {
      out[fc.code] = {};
      fc.denominations.forEach((d) => {
        out[fc.code][d.value] = 0;
      });
    });
    return out;
  });

  const [cardTotalInput, setCardTotalInput] = useState(0);
  const [otherTotalInput, setOtherTotalInput] = useState(0);

  const localDenominations: DenominationCount[] = useMemo(() => {
    return (localCurrency?.denominations || []).map((d) => {
      const count = localCounts[d.value] || 0;
      return { value: d.value, count, total: round2(d.value * count) };
    });
  }, [localCounts, localCurrency]);

  const localCashTotal = useMemo(
    () => round2(localDenominations.reduce((s, d) => s + d.total, 0)),
    [localDenominations]
  );

  const foreignCashEntries = useMemo(() => {
    return foreignCurrencies.map((fc) => {
      const counts = foreignCounts[fc.code] || {};
      const denominations: DenominationCount[] = fc.denominations.map((d) => {
        const count = counts[d.value] || 0;
        return { value: d.value, count, total: round2(d.value * count) };
      });
      const totalInCurrency = round2(denominations.reduce((s, d) => s + d.total, 0));
      const totalInLocal = round2(totalInCurrency * fc.posExchangeRate);
      return {
        currencyCode: fc.code,
        exchangeRate: fc.posExchangeRate,
        denominations,
        totalInCurrency,
        totalInLocal,
      };
    });
  }, [foreignCounts, foreignCurrencies]);

  const foreignLocalTotal = useMemo(
    () => round2(foreignCashEntries.reduce((s, f) => s + f.totalInLocal, 0)),
    [foreignCashEntries]
  );

  const totalCountedCash = round2(localCashTotal + foreignLocalTotal + otherTotalInput);

  const expected = useMemo(
    () =>
      computeExpectedCashForUser({
        userId,
        fromDate,
        toDate,
        invoices: db.invoices,
        returns: db.returns,
        returnPayouts: db.returnPayouts,
        returnCashHandling: db.variables.returnCashHandling,
        currencies: db.currencies,
      }),
    [db.currencies, db.invoices, db.returnPayouts, db.returns, db.variables.returnCashHandling, fromDate, toDate, userId]
  );

  const variance = round2(totalCountedCash - expected.expectedCashNetSales);

  const fillExactExpected = () => {
    // Quick helper to populate 1000/500/100 denominations matching expected cash
    const remaining = Math.max(0, expected.expectedCashNetSales);
    const denoms = [...(localCurrency?.denominations || [])].sort((a, b) => b.value - a.value);
    const next: Record<number, number> = {};
    let rem = remaining;
    for (const d of denoms) {
      const cnt = Math.floor(rem / d.value);
      next[d.value] = cnt;
      rem = round2(rem - cnt * d.value);
    }
    setLocalCounts(next);
    setCardTotalInput(expected.expectedCardSales);
  };

  const handleSaveSettlement = async () => {
    const user = db.users.find((u) => u.id === userId);
    if (!user) return;
    const settlementNo = `STL-${Date.now().toString().slice(-6)}`;
    const settlement: CashierSettlement = {
      settlementNo,
      date: toDate,
      fromDate,
      toDate,
      fromTime,
      toTime,
      branchId: currentBranch?.id || '1',
      userId,
      userName: user.nameAr,
      notes,
      localDenominations,
      localCashTotal,
      foreignCashEntries,
      cardTotal: cardTotalInput,
      otherTotal: otherTotalInput,
      totalCountedCash,
      expectedCashNetSales: expected.expectedCashNetSales,
      expectedCardSales: expected.expectedCardSales,
      expectedExchangeUsed: expected.expectedExchangeUsed,
      expectedReturnPayouts: expected.expectedReturnPayouts,
      variance,
    };

    await updateDb((prev) => ({
      ...prev,
      settlements: [settlement, ...prev.settlements],
    }));

    showToast(
      t(
        `تم حفظ تصفية الكاشير رقم ${settlementNo} (الفارق: ${variance.toFixed(2)})`,
        `Saved settlement ${settlementNo} (Variance: ${variance.toFixed(2)})`
      ),
      'success'
    );
  };

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Calculator className="w-5 h-5 text-blue-700" />
          <div>
            <h2 className="font-display font-bold text-base text-slate-900">
              {t('تصفية مبيعات الكاشيرات (POST013)', 'Cashier Sales Settlement (POST013)')}
            </h2>
            <p className="text-xs text-slate-500">
              {t('جرد الفئات النقدية المحلية والأجنبية والشبكة ومقارنتها بصافي مبيعات الكاشير', 'Count local/foreign currency denominations and POS card slips')}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={fillExactExpected}
            className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-lg text-xs font-medium"
          >
            {t('مطابقة آلية بالمفترض', 'Auto-Match Expected')}
          </button>
          <button
            type="button"
            onClick={handleSaveSettlement}
            className="px-4 py-1.5 bg-blue-700 hover:bg-blue-800 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5"
          >
            <Save className="w-4 h-4" />
            <span>{t('حفظ التصفية', 'Save Settlement')}</span>
          </button>
          <button
            type="button"
            onClick={() => navigateTo('POST015')}
            className="px-3 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white rounded-lg text-xs font-medium"
          >
            {t('ترحيل للفائض/العجز ←', 'Go to Surplus/Shortage →')}
          </button>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-4 grid grid-cols-1 md:grid-cols-6 gap-3">
        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">{t('الكاشير', 'Cashier')}</label>
          <select
            value={userId}
            onChange={(e) => setUserId(e.target.value)}
            className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-lg"
          >
            {db.users.map((u) => (
              <option key={u.id} value={u.id}>
                {u.id} - {u[isAr ? 'nameAr' : 'nameEn']}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">{t('من تاريخ', 'From Date')}</label>
          <input
            type="date"
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
            className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-lg font-mono-num"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">{t('إلى تاريخ', 'To Date')}</label>
          <input
            type="date"
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
            className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-lg font-mono-num"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">{t('من وقت', 'From Time')}</label>
          <input
            type="time"
            value={fromTime}
            onChange={(e) => setFromTime(e.target.value)}
            className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-lg font-mono-num"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">{t('إلى وقت', 'To Time')}</label>
          <input
            type="time"
            value={toTime}
            onChange={(e) => setToTime(e.target.value)}
            className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-lg font-mono-num"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">{t('ملاحظات', 'Notes')}</label>
          <input
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder={t('بيان التصفية...', 'Settlement notes...')}
            className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-lg"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Local currency denominations */}
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-4 py-2.5 bg-slate-100 border-b border-slate-200 flex items-center justify-between">
            <span className="text-xs font-bold text-slate-800">
              {t(`فئات العملة المحلية (${localCurrency?.code})`, `Local Currency (${localCurrency?.code})`)}
            </span>
            <span className="text-xs font-mono-num font-bold text-blue-700">{localCashTotal.toFixed(2)}</span>
          </div>
          <table className="w-full text-xs">
            <thead className="bg-slate-50 border-b border-slate-200">
              <tr>
                <th className="py-2 px-3 text-start">{t('الفئة', 'Denom')}</th>
                <th className="py-2 px-3 text-center">{t('العدد', 'Count')}</th>
                <th className="py-2 px-3 text-end">{t('الإجمالي', 'Total')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {localDenominations.map((d) => (
                <tr key={d.value}>
                  <td className="py-1.5 px-3 font-mono-num font-semibold">{d.value}</td>
                  <td className="py-1.5 px-3 text-center">
                    <input
                      type="number"
                      min={0}
                      value={d.count}
                      onChange={(e) =>
                        setLocalCounts((prev) => ({ ...prev, [d.value]: Math.max(0, Number(e.target.value)) }))
                      }
                      className="w-20 px-2 py-1 text-center border border-slate-300 rounded font-mono-num"
                    />
                  </td>
                  <td className="py-1.5 px-3 text-end font-mono-num">{d.total.toFixed(2)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Foreign currencies */}
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden space-y-3 p-4">
          <div className="flex items-center justify-between border-b border-slate-200 pb-2">
            <span className="text-xs font-bold text-slate-800">
              {t('العملات الأجنبية والشبكة', 'Foreign Currencies & Card Slips')}
            </span>
            <span className="text-xs font-mono-num font-bold text-slate-700">{foreignLocalTotal.toFixed(2)}</span>
          </div>
          {foreignCashEntries.map((fc) => (
            <div key={fc.currencyCode} className="border border-slate-200 rounded-lg p-2.5 space-y-2">
              <div className="flex items-center justify-between text-xs font-semibold">
                <span>
                  {fc.currencyCode} (× {fc.exchangeRate})
                </span>
                <span className="font-mono-num text-blue-700">
                  {fc.totalInCurrency.toFixed(2)} = {fc.totalInLocal.toFixed(2)}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                {fc.denominations.map((d) => (
                  <label key={d.value} className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-mono-num">{d.value}</span>
                    <input
                      type="number"
                      min={0}
                      value={d.count}
                      onChange={(e) =>
                        setForeignCounts((prev) => ({
                          ...prev,
                          [fc.currencyCode]: {
                            ...(prev[fc.currencyCode] || {}),
                            [d.value]: Math.max(0, Number(e.target.value)),
                          },
                        }))
                      }
                      className="w-16 px-2 py-1 text-center border border-slate-300 rounded font-mono-num"
                    />
                  </label>
                ))}
              </div>
            </div>
          ))}

          <div className="grid grid-cols-2 gap-3 pt-2 border-t border-slate-200">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">{t('إجمالي قسائم الشبكة', 'Card Slips Total')}</label>
              <input
                type="number"
                min={0}
                value={cardTotalInput}
                onChange={(e) => setCardTotalInput(Number(e.target.value))}
                className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg font-mono-num"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">{t('مبالغ نقدية أخرى', 'Other Cash')}</label>
              <input
                type="number"
                min={0}
                value={otherTotalInput}
                onChange={(e) => setOtherTotalInput(Number(e.target.value))}
                className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg font-mono-num"
              />
            </div>
          </div>
        </div>

        {/* Comparison Summary */}
        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
          <h3 className="text-xs font-bold text-slate-800 border-b border-slate-200 pb-2">
            {t('ملخص مطابقة التصفية', 'Settlement Reconciliation Summary')}
          </h3>
          <div className="space-y-2 text-xs">
            <div className="flex justify-between">
              <span className="text-slate-500">{t('إجمالي النقد المحلي', 'Local Cash Counted')}</span>
              <span className="font-mono-num font-semibold">{localCashTotal.toFixed(2)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">{t('المعادل للعملات الأجنبية', 'Foreign Cash (Local Eq)')}</span>
              <span className="font-mono-num font-semibold">{foreignLocalTotal.toFixed(2)}</span>
            </div>
            <div className="flex justify-between border-t border-slate-200 pt-2">
              <span className="font-semibold text-slate-800">{t('إجمالي النقدية الفعلية', 'Total Counted Cash')}</span>
              <span className="font-mono-num font-bold text-blue-700">{totalCountedCash.toFixed(2)}</span>
            </div>

            {!db.variables.hideNetSalesComparisonInSettlement ? (
              <>
                <div className="flex justify-between pt-2">
                  <span className="text-slate-500">{t('المبيعات النقدية المفترضة (الصافي)', 'Expected Net Cash Sales')}</span>
                  <span className="font-mono-num font-semibold">{expected.expectedCashNetSales.toFixed(2)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">{t('مبيعات الشبكة المفترضة', 'Expected Card Sales')}</span>
                  <span className="font-mono-num">{expected.expectedCardSales.toFixed(2)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">{t('مدفوعات المرتجعات النقدية', 'Return Cash Payouts')}</span>
                  <span className="font-mono-num text-rose-700">{expected.expectedReturnPayouts.toFixed(2)}</span>
                </div>
                <div
                  className={`flex justify-between border-t pt-2 font-bold text-sm ${
                    variance === 0
                      ? 'text-emerald-700 border-emerald-200'
                      : variance > 0
                        ? 'text-blue-700 border-blue-200'
                        : 'text-rose-700 border-rose-200'
                  }`}
                >
                  <span>
                    {variance === 0
                      ? t('مطابق (لا يوجد فارق)', 'Balanced')
                      : variance > 0
                        ? t('فائض الكاشير', 'Surplus')
                        : t('عجز الكاشير', 'Shortage')}
                  </span>
                  <span className="font-mono-num">{variance.toFixed(2)}</span>
                </div>
              </>
            ) : (
              <div className="p-2.5 bg-amber-50 border border-amber-200 rounded text-amber-800">
                {t('تم إخفاء مقارنة المبيعات في شاشة التصفية حسب إعدادات المتغيرات (POSS001)', 'Sales comparison hidden per POSS001 setting')}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Previous Settlements */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-4 py-2.5 bg-slate-100 border-b border-slate-200 text-xs font-bold">
          {t('التصفيات المحفوظة', 'Saved Settlements')}
        </div>
        <table className="w-full text-xs">
          <thead className="bg-slate-50 border-b border-slate-200">
            <tr>
              <th className="py-2 px-3 text-start">{t('رقم التصفية', 'Settlement No')}</th>
              <th className="py-2 px-3 text-start">{t('التاريخ', 'Date')}</th>
              <th className="py-2 px-3 text-start">{t('الكاشير', 'Cashier')}</th>
              <th className="py-2 px-3 text-end">{t('النقد المجرد', 'Counted Cash')}</th>
              <th className="py-2 px-3 text-end">{t('النقد المفترض', 'Expected Cash')}</th>
              <th className="py-2 px-3 text-end">{t('الفارق', 'Variance')}</th>
              <th className="py-2 px-3 text-center">{t('الحالة', 'Status')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {db.settlements.length === 0 ? (
              <tr>
                <td colSpan={7} className="py-6 text-center text-slate-400">
                  {t('لا توجد تصفيات مسجلة بعد', 'No settlements recorded yet')}
                </td>
              </tr>
            ) : (
              db.settlements.map((s) => (
                <tr key={s.settlementNo} className="hover:bg-slate-50">
                  <td className="py-2 px-3 font-mono-num font-bold">{s.settlementNo}</td>
                  <td className="py-2 px-3 font-mono-num">{s.date}</td>
                  <td className="py-2 px-3">{s.userName}</td>
                  <td className="py-2 px-3 text-end font-mono-num">{s.totalCountedCash.toFixed(2)}</td>
                  <td className="py-2 px-3 text-end font-mono-num">{s.expectedCashNetSales.toFixed(2)}</td>
                  <td
                    className={`py-2 px-3 text-end font-mono-num font-bold ${
                      s.variance < 0 ? 'text-rose-700' : s.variance > 0 ? 'text-blue-700' : 'text-emerald-700'
                    }`}
                  >
                    {s.variance.toFixed(2)}
                  </td>
                  <td className="py-2 px-3 text-center">
                    {s.usedInSurplusShortageId
                      ? t(`مرحل (${s.usedInSurplusShortageId})`, `Posted (${s.usedInSurplusShortageId})`)
                      : t('بانتظار إثبات الفارق', 'Pending voucher')}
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

/* ==================== POST015: فائض وعجز مبيعات الكاشيرات ==================== */
export const SurplusShortageScreen: React.FC = () => {
  const { db, t, updateDb, showToast, currentUser } = usePos();
  const pendingSettlements = db.settlements.filter((s) => !s.usedInSurplusShortageId);
  const [selectedSettlementNo, setSelectedSettlementNo] = useState(
    pendingSettlements[0]?.settlementNo || ''
  );

  const selectedSettlement = db.settlements.find((s) => s.settlementNo === selectedSettlementNo) || pendingSettlements[0];

  const handleGenerateVoucher = async () => {
    if (!selectedSettlement) return;
    const user = db.users.find((u) => u.id === selectedSettlement.userId);
    if (!user) return;
    const cashbox = db.cashboxes.find((c) => c.id === user.cashboxId) || db.cashboxes[0];
    const entryNo = `JV-${Date.now().toString().slice(-6)}`;
    const journal = buildSurplusShortageJournalEntry({
      settlement: selectedSettlement,
      user,
      userCashboxAccountCode: cashbox?.accountCode || '111102',
      entryNo,
      accounts: db.accounts,
      intermediate: db.intermediateAccounts,
      createdBy: currentUser?.nameAr || 'Admin',
    });

    const voucherNo = `SSV-${Date.now().toString().slice(-6)}`;
    const absAmt = Math.abs(selectedSettlement.variance);
    const voucherType: SurplusShortageVoucher['type'] =
      selectedSettlement.variance === 0
        ? 'balanced'
        : selectedSettlement.variance > 0
          ? 'surplus'
          : 'shortage';

    const shortageAccount = user.advanceAccountCode || db.intermediateAccounts.posShortageAccount;
    const surplusAccount = user.surplusAccountCode || db.intermediateAccounts.posSurplusAccount;
    const cashboxAcct = cashbox?.accountCode || '111102';

    const voucher: SurplusShortageVoucher = {
      voucherNo,
      date: selectedSettlement.date,
      branchId: selectedSettlement.branchId,
      userId: user.id,
      userName: user.nameAr,
      settlementNo: selectedSettlement.settlementNo,
      varianceAmount: selectedSettlement.variance,
      type: voucherType,
      debitAccountCode: voucherType === 'shortage' ? shortageAccount : cashboxAcct,
      creditAccountCode: voucherType === 'shortage' ? cashboxAcct : surplusAccount,
      amount: absAmt,
      postedToGlJournalNo: journal?.entryNo,
    };

    await updateDb((prev) => ({
      ...prev,
      surplusShortages: [voucher, ...prev.surplusShortages],
      settlements: prev.settlements.map((s) =>
        s.settlementNo === selectedSettlement.settlementNo
          ? { ...s, usedInSurplusShortageId: voucherNo }
          : s
      ),
      journalEntries: journal ? [journal, ...prev.journalEntries] : prev.journalEntries,
    }));

    showToast(
      journal
        ? t(`تم إنشاء مستند ${voucherNo} وترحيل القيد ${journal.entryNo}`, `Created ${voucherNo} and GL entry ${journal.entryNo}`)
        : t(`تم اعتماد مطابقة التصفية ${voucherNo} بدون فارق`, `Approved balanced settlement ${voucherNo}`),
      'success'
    );
  };

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Scale className="w-5 h-5 text-blue-700" />
          <div>
            <h2 className="font-display font-bold text-base text-slate-900">
              {t('فائض وعجز مبيعات الكاشيرات (POST015)', 'Cashier Surplus & Shortage (POST015)')}
            </h2>
            <p className="text-xs text-slate-500">
              {t('توليد القيد المحاسبي للعجز (حساب السلف أولاً ثم وسيط العجز) أو الفائض (حساب فائض المستخدم أو الفائض العام)', 'Generates balanced GL entries prioritizing user advance/surplus accounts')}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <select
            value={selectedSettlement?.settlementNo || ''}
            onChange={(e) => setSelectedSettlementNo(e.target.value)}
            className="px-3 py-2 text-xs border border-slate-300 rounded-lg font-mono-num"
          >
            {pendingSettlements.length === 0 ? (
              <option value="">{t('لا توجد تصفيات معلقة', 'No pending settlements')}</option>
            ) : (
              pendingSettlements.map((s) => (
                <option key={s.settlementNo} value={s.settlementNo}>
                  {s.settlementNo} - {s.userName} ({s.variance.toFixed(2)})
                </option>
              ))
            )}
          </select>
          <button
            type="button"
            disabled={!selectedSettlement}
            onClick={handleGenerateVoucher}
            className="px-4 py-2 bg-blue-700 hover:bg-blue-800 disabled:opacity-40 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5"
          >
            <CheckCircle2 className="w-4 h-4" />
            <span>{t('إنشاء وترحيل قيد الفارق', 'Create & Post Variance JV')}</span>
          </button>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <table className="w-full text-xs">
          <thead className="bg-slate-100 border-b border-slate-200">
            <tr>
              <th className="py-2.5 px-3 text-start">{t('رقم السند', 'Voucher')}</th>
              <th className="py-2.5 px-3 text-start">{t('التاريخ', 'Date')}</th>
              <th className="py-2.5 px-3 text-start">{t('الكاشير', 'Cashier')}</th>
              <th className="py-2.5 px-3 text-start">{t('رقم التصفية', 'Settlement')}</th>
              <th className="py-2.5 px-3 text-start">{t('النوع', 'Type')}</th>
              <th className="py-2.5 px-3 text-start">{t('من حـ (مدين)', 'Debit Acct')}</th>
              <th className="py-2.5 px-3 text-start">{t('إلى حـ (دائن)', 'Credit Acct')}</th>
              <th className="py-2.5 px-3 text-end">{t('المبلغ', 'Amount')}</th>
              <th className="py-2.5 px-3 text-start">{t('القيد المرحل', 'GL Entry')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {db.surplusShortages.length === 0 ? (
              <tr>
                <td colSpan={9} className="py-8 text-center text-slate-400">
                  {t('لا توجد مستندات فائض أو عجز بعد', 'No surplus/shortage vouchers generated yet')}
                </td>
              </tr>
            ) : (
              db.surplusShortages.map((v) => (
                <tr key={v.voucherNo} className="hover:bg-slate-50">
                  <td className="py-2.5 px-3 font-mono-num font-bold">{v.voucherNo}</td>
                  <td className="py-2.5 px-3 font-mono-num">{v.date}</td>
                  <td className="py-2.5 px-3">{v.userName}</td>
                  <td className="py-2.5 px-3 font-mono-num">{v.settlementNo}</td>
                  <td className="py-2.5 px-3 font-semibold">
                    {v.type === 'shortage'
                      ? t('عجز', 'Shortage')
                      : v.type === 'surplus'
                        ? t('فائض', 'Surplus')
                        : t('مطابق', 'Balanced')}
                  </td>
                  <td className="py-2.5 px-3 font-mono-num">{v.debitAccountCode}</td>
                  <td className="py-2.5 px-3 font-mono-num">{v.creditAccountCode}</td>
                  <td className="py-2.5 px-3 text-end font-mono-num font-bold">{v.amount.toFixed(2)}</td>
                  <td className="py-2.5 px-3 font-mono-num text-emerald-700">{v.postedToGlJournalNo || '—'}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};

/* ==================== POST022: جرد أصناف مردود المبيعات ==================== */
export const ReturnInventoryCountScreen: React.FC = () => {
  const { db, t, language, updateDb, showToast, currentBranch, currentMachine, currentUser } = usePos();
  const isAr = language === 'ar';
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [machineId, setMachineId] = useState(currentMachine?.id || '1');
  const [warehouseId, setWarehouseId] = useState(currentMachine?.defaultWarehouseId || '1');
  const [refNo, setRefNo] = useState('');
  const [notes, setNotes] = useState('');
  const [counts, setCounts] = useState<Record<string, number>>({});

  const returnedSummary = useMemo(() => {
    const map: Record<
      string,
      { itemId: string; itemName: string; unitName: string; barcode: string; qty: number }
    > = {};
    db.returns
      .filter((r) => r.machineId === machineId && r.date === date)
      .forEach((ret) => {
        ret.lines.forEach((l) => {
          const key = `${l.itemId}-${l.unitId}`;
          if (!map[key]) {
            map[key] = {
              itemId: l.itemId,
              itemName: l[isAr ? 'itemNameAr' : 'itemNameEn'],
              unitName: l[isAr ? 'unitNameAr' : 'unitNameEn'],
              barcode: l.barcode,
              qty: 0,
            };
          }
          map[key].qty += l.qty;
        });
      });
    return Object.entries(map).map(([key, v]) => {
      const actual = counts[key] ?? v.qty;
      return {
        key,
        ...v,
        actual,
        variance: round2(actual - v.qty),
      };
    });
  }, [counts, date, db.returns, isAr, machineId]);

  const handleSaveCount = async () => {
    const docNo = `RIC-${Date.now().toString().slice(-6)}`;
    const record: ReturnInventoryCount = {
      docNo,
      date,
      time: new Date().toTimeString().slice(0, 8),
      branchId: currentBranch?.id || '1',
      machineId,
      userId: currentUser?.id || '1',
      warehouseId,
      refNo,
      notes,
      lines: returnedSummary.map((r) => ({
        itemId: r.itemId,
        itemName: r.itemName,
        unitName: r.unitName,
        barcode: r.barcode,
        systemReturnQty: r.qty,
        actualCountedQty: r.actual,
        variance: r.variance,
        notes: '',
      })),
    };
    await updateDb((prev) => ({
      ...prev,
      returnInventoryCounts: [record, ...prev.returnInventoryCounts],
    }));
    showToast(t(`تم حفظ محضر جرد المرتجعات ${docNo}`, `Saved return inventory count ${docNo}`), 'success');
  };

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <ClipboardCheck className="w-5 h-5 text-blue-700" />
          <div>
            <h2 className="font-display font-bold text-base text-slate-900">
              {t('جرد أصناف مردود المبيعات (POST022)', 'Return Items Inventory Count (POST022)')}
            </h2>
            <p className="text-xs text-slate-500">
              {t('جرد الأصناف المرتجعة ومقارنة الكمية الفعلية بكمية مردود النظام', 'Reconcile physical returned items against system return quantities')}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={handleSaveCount}
          disabled={returnedSummary.length === 0}
          className="px-4 py-2 bg-blue-700 hover:bg-blue-800 disabled:opacity-40 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5"
        >
          <Printer className="w-4 h-4" />
          <span>{t('حفظ واعتماد الجرد', 'Save Return Count')}</span>
        </button>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-4 grid grid-cols-1 md:grid-cols-5 gap-3">
        <input
          type="date"
          value={date}
          onChange={(e) => setDate(e.target.value)}
          className="px-2.5 py-2 text-xs border border-slate-300 rounded-lg font-mono-num"
        />
        <select
          value={machineId}
          onChange={(e) => setMachineId(e.target.value)}
          className="px-2.5 py-2 text-xs border border-slate-300 rounded-lg"
        >
          {db.machines.map((m) => (
            <option key={m.id} value={m.id}>
              {m.code} - {m.nameAr}
            </option>
          ))}
        </select>
        <select
          value={warehouseId}
          onChange={(e) => setWarehouseId(e.target.value)}
          className="px-2.5 py-2 text-xs border border-slate-300 rounded-lg"
        >
          {db.warehouses.map((w) => (
            <option key={w.id} value={w.id}>
              {w[isAr ? 'nameAr' : 'nameEn']}
            </option>
          ))}
        </select>
        <input
          type="text"
          value={refNo}
          onChange={(e) => setRefNo(e.target.value)}
          placeholder={t('رقم المرجع...', 'Reference no...')}
          className="px-2.5 py-2 text-xs border border-slate-300 rounded-lg font-mono-num"
        />
        <input
          type="text"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder={t('ملاحظات الجرد...', 'Notes...')}
          className="px-2.5 py-2 text-xs border border-slate-300 rounded-lg"
        />
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <table className="w-full text-xs">
          <thead className="bg-slate-100 border-b border-slate-200">
            <tr>
              <th className="py-2.5 px-3 text-start">{t('كود الصنف', 'Item ID')}</th>
              <th className="py-2.5 px-3 text-start">{t('اسم الصنف', 'Item Name')}</th>
              <th className="py-2.5 px-3 text-start">{t('الوحدة', 'Unit')}</th>
              <th className="py-2.5 px-3 text-end">{t('كمية المردود بالنظام', 'System Return Qty')}</th>
              <th className="py-2.5 px-3 text-center">{t('الكمية المجردة فعلياً', 'Physical Count')}</th>
              <th className="py-2.5 px-3 text-end">{t('الفارق', 'Variance')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {returnedSummary.length === 0 ? (
              <tr>
                <td colSpan={6} className="py-8 text-center text-slate-400">
                  {t('لا توجد فواتير مردود لهذا التاريخ والنقطة', 'No return invoices for selected date and terminal')}
                </td>
              </tr>
            ) : (
              returnedSummary.map((r) => (
                <tr key={r.key} className="hover:bg-slate-50">
                  <td className="py-2.5 px-3 font-mono-num">{r.itemId}</td>
                  <td className="py-2.5 px-3 font-semibold">{r.itemName}</td>
                  <td className="py-2.5 px-3">{r.unitName}</td>
                  <td className="py-2.5 px-3 text-end font-mono-num">{r.qty}</td>
                  <td className="py-2.5 px-3 text-center">
                    <input
                      type="number"
                      min={0}
                      value={r.actual}
                      onChange={(e) =>
                        setCounts((prev) => ({ ...prev, [r.key]: Math.max(0, Number(e.target.value)) }))
                      }
                      className="w-20 px-2 py-1 text-center border border-slate-300 rounded font-mono-num"
                    />
                  </td>
                  <td
                    className={`py-2.5 px-3 text-end font-mono-num font-bold ${
                      r.variance !== 0 ? 'text-rose-700' : 'text-emerald-700'
                    }`}
                  >
                    {r.variance}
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
