import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRightLeft,
  BookOpen,
  CheckCircle2,
  CreditCard,
  Edit3,
  FileSpreadsheet,
  Image as ImageIcon,
  Layers,
  Package,
  Plus,
  Printer,
  RefreshCw,
  Save,
  ShieldAlert,
  Trash2,
  X,
} from 'lucide-react';
import { usePos } from '../../context/PosContext';
import {
  applyCreditReceiptToInvoicesAndCustomer,
  buildCustomerCreditReceiptJournalEntry,
  buildReturnCashPayoutJournalEntry,
  buildSalesInvoiceJournalEntry,
  buildSalesReturnJournalEntry,
  buildSuggestedUnitPricesFromCost,
  createExpenseDisbursementVoucherAndJournal,
  deductInvoiceStockFromItems,
  getCreditInvoiceRemaining,
  getEffectiveExpenseAccounts,
  isKilogramUnit,
  restoreReturnStockToItems,
  round2,
  round3,
  validateItemCardPricing,
} from '../../core/posEngine';
import type {
  CreditCollectionReceipt,
  ExpenseDisbursementVoucher,
  Item,
  ItemUnit,
  JournalEntry,
} from '../../types/pos';

/* ==================== POST004: ترحيل فواتير المبيعات ==================== */
export const PostSalesScreen: React.FC = () => {
  const { db, t, language, updateDb, showToast, currentUser } = usePos();
  const isAr = language === 'ar';
  const unposted = db.invoices.filter((i) => !i.isPosted && i.status === 'paid');
  const unpostedReturnsCount = db.returns.filter((r) => !r.isPosted).length;

  const missingStockItems = useMemo(() => {
    const required: Record<string, { itemName: string; whId: string; needed: number; available: number }> = {};
    for (const inv of unposted) {
      // Skip invoices whose stock was already deducted at POS sale time
      if (inv.stockDeducted) continue;
      for (const l of inv.lines) {
        const key = `${inv.warehouseId}-${l.itemId}`;
        const item = db.items.find((it) => it.id === l.itemId);
        const avail = item?.stockByWarehouse[inv.warehouseId] || 0;
        if (!required[key]) {
          required[key] = {
            itemName: l[isAr ? 'itemNameAr' : 'itemNameEn'],
            whId: inv.warehouseId,
            needed: 0,
            available: avail,
          };
        }
        required[key].needed += (l.qty + l.freeQty) * l.unitFactor;
      }
    }
    return Object.values(required).filter((x) => x.needed > x.available);
  }, [db.items, isAr, unposted]);

  const handlePostAll = async () => {
    if (unposted.length === 0) return;

    await updateDb((prev) => {
      let nextItems = prev.items.map((it) => ({ ...it, stockByWarehouse: { ...it.stockByWarehouse } }));
      const newJournals: JournalEntry[] = [];
      const postedNos = new Set<string>();

      for (const inv of unposted) {
        // Only deduct inventory if not already deducted at POS save time
        if (!inv.stockDeducted) {
          const stockRes = deductInvoiceStockFromItems(nextItems, inv);
          nextItems = stockRes.items;
        }
        const user = prev.users.find((u) => u.id === inv.userId);
        const cashbox = prev.cashboxes.find((c) => c.id === user?.cashboxId) || prev.cashboxes[0];
        const entryNo = `JV-${inv.invoiceNo.slice(-6)}-${newJournals.length + 1}`;
        const journal = buildSalesInvoiceJournalEntry({
          invoice: inv,
          entryNo,
          userCashboxAccountCode: cashbox?.accountCode || '111102',
          accounts: prev.accounts,
          intermediate: prev.intermediateAccounts,
          customers: prev.customers,
          creditCardTypes: prev.creditCardTypes,
          createdBy: currentUser?.nameAr || 'Admin',
        });
        newJournals.push(journal);
        postedNos.add(inv.invoiceNo);
      }

      return {
        ...prev,
        items: nextItems,
        invoices: prev.invoices.map((i) =>
          postedNos.has(i.invoiceNo)
            ? { ...i, isPosted: true, stockDeducted: true, postedAt: new Date().toISOString() }
            : i
        ),
        journalEntries: [...newJournals, ...prev.journalEntries],
      };
    });

    showToast(
      t(`تم ترحيل ${unposted.length} فاتورة وتوليد القيود المحاسبية`, `Posted ${unposted.length} sales invoices to GL & Inventory`),
      'success'
    );
  };

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <CheckCircle2 className="w-5 h-5 text-blue-700" />
          <div>
            <h2 className="font-display font-bold text-base text-slate-900">
              {t('ترحيل فواتير المبيعات (POST004)', 'Post Sales Invoices to ERP (POST004)')}
            </h2>
            <p className="text-xs text-slate-500">
              {t('فحص الكميات بالمخازن، خصم المخزون، وتوليد قيود اليومية للأونكس ERP', 'Verify warehouse stock, deduct quantities, and post double-entry sales journals')}
            </p>
          </div>
        </div>
        <button
          type="button"
          disabled={unposted.length === 0}
          onClick={handlePostAll}
          className="px-4 py-2 bg-blue-700 hover:bg-blue-800 disabled:opacity-40 text-white rounded-lg text-xs font-semibold"
        >
          {t(`ترحيل الكل (${unposted.length})`, `Post All (${unposted.length})`)}
        </button>
      </div>

      {unpostedReturnsCount > 0 && (
        <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-900 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>
            {t(
              `تنبيه: يوجد (${unpostedReturnsCount}) فواتير مردود مبيعات غير مرحلة، يفضل ترحيلها لضمان دقة أرصدة المخازن.`,
              `Warning: ${unpostedReturnsCount} unposted sales returns exist.`
            )}
          </span>
        </div>
      )}

      {missingStockItems.length > 0 && (
        <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-900 space-y-1">
          <div className="font-bold flex items-center gap-1.5">
            <AlertTriangle className="w-4 h-4" />
            <span>{t('تقرير الأصناف غير المتوفرة قبل الترحيل:', 'Stock Deficit Warning:')}</span>
          </div>
          {missingStockItems.map((m, idx) => (
            <div key={idx}>
              {m.itemName} — {t('المطلوب:', 'Needed:')} {m.needed} / {t('المتوفر:', 'Avail:')} {m.available}
            </div>
          ))}
        </div>
      )}

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <table className="w-full text-xs">
          <thead className="bg-slate-100 border-b border-slate-200">
            <tr>
              <th className="py-2.5 px-3 text-start">{t('رقم الفاتورة', 'Invoice No')}</th>
              <th className="py-2.5 px-3 text-start">{t('التاريخ', 'Date')}</th>
              <th className="py-2.5 px-3 text-start">{t('الكاشير', 'Cashier')}</th>
              <th className="py-2.5 px-3 text-start">{t('الطريقة', 'Method')}</th>
              <th className="py-2.5 px-3 text-end">{t('الضريبة', 'VAT')}</th>
              <th className="py-2.5 px-3 text-end">{t('الصافي', 'Net Total')}</th>
              <th className="py-2.5 px-3 text-center">{t('حالة الترحيل', 'Status')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {db.invoices
              .filter((i) => i.status === 'paid')
              .map((inv) => (
                <tr key={inv.invoiceNo} className="hover:bg-slate-50">
                  <td className="py-2.5 px-3 font-mono-num font-bold">{inv.invoiceNo}</td>
                  <td className="py-2.5 px-3 font-mono-num">{inv.date}</td>
                  <td className="py-2.5 px-3">{inv.userName}</td>
                  <td className="py-2.5 px-3">{inv.payment?.method || 'cash'}</td>
                  <td className="py-2.5 px-3 text-end font-mono-num">{inv.vatTotal.toFixed(2)}</td>
                  <td className="py-2.5 px-3 text-end font-mono-num font-bold">{inv.netTotal.toFixed(2)}</td>
                  <td className="py-2.5 px-3 text-center">
                    {inv.isPosted ? (
                      <span className="text-emerald-700 font-semibold">{t('مرحل', 'Posted')}</span>
                    ) : (
                      <span className="text-amber-700 font-semibold">{t('غير مرحل', 'Pending')}</span>
                    )}
                  </td>
                </tr>
              ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

/* ==================== POST005: ترحيل فواتير مردود المبيعات ==================== */
export const PostReturnsScreen: React.FC = () => {
  const { db, t, updateDb, showToast, currentUser } = usePos();
  const unposted = db.returns.filter((r) => !r.isPosted);

  const handlePostReturns = async () => {
    if (unposted.length === 0) return;

    await updateDb((prev) => {
      let nextItems = prev.items.map((it) => ({ ...it, stockByWarehouse: { ...it.stockByWarehouse } }));
      const newJournals: JournalEntry[] = [];
      const postedNos = new Set<string>();

      for (const ret of unposted) {
        if (!ret.stockRestored) {
          const stockRes = restoreReturnStockToItems(nextItems, ret);
          nextItems = stockRes.items;
        }
        const user = prev.users.find((u) => u.id === ret.userId);
        const cashbox = prev.cashboxes.find((c) => c.id === user?.cashboxId) || prev.cashboxes[0];
        const journal = buildSalesReturnJournalEntry({
          ret,
          entryNo: `JVR-${ret.returnNo.slice(-6)}-${newJournals.length + 1}`,
          userCashboxAccountCode: cashbox?.accountCode || '111102',
          returnCashHandling: prev.variables.returnCashHandling,
          accounts: prev.accounts,
          intermediate: prev.intermediateAccounts,
          customers: prev.customers,
          createdBy: currentUser?.nameAr || 'Admin',
        });
        newJournals.push(journal);
        postedNos.add(ret.returnNo);
      }

      return {
        ...prev,
        items: nextItems,
        returns: prev.returns.map((r) =>
          postedNos.has(r.returnNo)
            ? { ...r, isPosted: true, stockRestored: true, postedAt: new Date().toISOString() }
            : r
        ),
        journalEntries: [...newJournals, ...prev.journalEntries],
      };
    });

    showToast(t(`تم ترحيل ${unposted.length} فاتورة مردود مبيعات`, `Posted ${unposted.length} sales returns`), 'success');
  };

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex items-center justify-between">
        <div>
          <h2 className="font-display font-bold text-base text-slate-900">
            {t('ترحيل فواتير مردود المبيعات (POST005)', 'Post Sales Returns (POST005)')}
          </h2>
          <p className="text-xs text-slate-500">
            {t('إرجاع الكميات للمخازن وتوليد القيود العكسية للمردود والضريبة والتكلفة', 'Restore returned inventory and post reversal GL journals')}
          </p>
        </div>
        <button
          type="button"
          disabled={unposted.length === 0}
          onClick={handlePostReturns}
          className="px-4 py-2 bg-rose-700 hover:bg-rose-800 disabled:opacity-40 text-white rounded-lg text-xs font-semibold"
        >
          {t(`ترحيل المرتجعات (${unposted.length})`, `Post Returns (${unposted.length})`)}
        </button>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <table className="w-full text-xs">
          <thead className="bg-slate-100 border-b border-slate-200">
            <tr>
              <th className="py-2.5 px-3 text-start">{t('رقم المردود', 'Return No')}</th>
              <th className="py-2.5 px-3 text-start">{t('التاريخ', 'Date')}</th>
              <th className="py-2.5 px-3 text-start">{t('الفاتورة الأصلية', 'Original Invoice')}</th>
              <th className="py-2.5 px-3 text-end">{t('الصافي', 'Net Total')}</th>
              <th className="py-2.5 px-3 text-center">{t('حالة الترحيل', 'Status')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {db.returns.length === 0 ? (
              <tr>
                <td colSpan={5} className="py-8 text-center text-slate-400">{t('لا توجد فواتير مردود', 'No returns')}</td>
              </tr>
            ) : (
              db.returns.map((r) => (
                <tr key={r.returnNo}>
                  <td className="py-2.5 px-3 font-mono-num font-bold">{r.returnNo}</td>
                  <td className="py-2.5 px-3 font-mono-num">{r.date}</td>
                  <td className="py-2.5 px-3 font-mono-num">{r.originalInvoiceNo || '—'}</td>
                  <td className="py-2.5 px-3 text-end font-mono-num font-bold">{r.netTotal.toFixed(2)}</td>
                  <td className="py-2.5 px-3 text-center">
                    {r.isPosted ? <span className="text-emerald-700 font-semibold">{t('مرحل', 'Posted')}</span> : t('غير مرحل', 'Pending')}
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

/* ==================== POST011: ترحيل الدفع النقدي والاستبدالات ==================== */
export const PostCashPayoutsScreen: React.FC = () => {
  const { db, t, updateDb, showToast, currentUser } = usePos();
  const unposted = db.returnPayouts.filter((p) => !p.isPosted);

  const handlePost = async () => {
    if (unposted.length === 0) return;
    await updateDb((prev) => {
      const newJournals: JournalEntry[] = [];
      const postedNos = new Set<string>();
      for (const payout of unposted) {
        const user = prev.users.find((u) => u.id === payout.userId);
        const cashbox = prev.cashboxes.find((c) => c.id === user?.cashboxId) || prev.cashboxes[0];
        newJournals.push(
          buildReturnCashPayoutJournalEntry({
            payout,
            entryNo: `JVP-${payout.payoutNo.slice(-5)}-${newJournals.length + 1}`,
            userCashboxAccountCode: cashbox?.accountCode || '111102',
            accounts: prev.accounts,
            intermediate: prev.intermediateAccounts,
            createdBy: currentUser?.nameAr || 'Admin',
          })
        );
        postedNos.add(payout.payoutNo);
      }
      return {
        ...prev,
        returnPayouts: prev.returnPayouts.map((p) =>
          postedNos.has(p.payoutNo) ? { ...p, isPosted: true, postedAt: new Date().toISOString() } : p
        ),
        journalEntries: [...newJournals, ...prev.journalEntries],
      };
    });
    showToast(t('تم ترحيل سندات صرف المرتجعات للأستاذ العام', 'Posted return cash payouts to GL'), 'success');
  };

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex items-center justify-between">
        <div>
          <h2 className="font-display font-bold text-base text-slate-900">
            {t('ترحيل الدفع النقدي للمرتجعات والاستبدالات (POST011)', 'Post Cash Payouts & Exchanges (POST011)')}
          </h2>
          <p className="text-xs text-slate-500">
            {t('إقفال حساب وسيط المرتجعات مقابل الصندوق عند ترحيل سندات الصرف', 'Clear return intermediate account against cashier cashbox')}
          </p>
        </div>
        <button
          type="button"
          disabled={unposted.length === 0}
          onClick={handlePost}
          className="px-4 py-2 bg-blue-700 hover:bg-blue-800 disabled:opacity-40 text-white rounded-lg text-xs font-semibold"
        >
          {t(`ترحيل السندات (${unposted.length})`, `Post Payouts (${unposted.length})`)}
        </button>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <table className="w-full text-xs">
          <thead className="bg-slate-100 border-b border-slate-200">
            <tr>
              <th className="py-2.5 px-3 text-start">{t('رقم السند', 'Payout No')}</th>
              <th className="py-2.5 px-3 text-start">{t('رقم المردود', 'Return No')}</th>
              <th className="py-2.5 px-3 text-start">{t('الكاشير', 'User')}</th>
              <th className="py-2.5 px-3 text-end">{t('المبلغ', 'Amount')}</th>
              <th className="py-2.5 px-3 text-center">{t('الحالة', 'Status')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {db.returnPayouts.length === 0 ? (
              <tr>
                <td colSpan={5} className="py-8 text-center text-slate-400">{t('لا توجد سندات صرف', 'No payouts')}</td>
              </tr>
            ) : (
              db.returnPayouts.map((p) => (
                <tr key={p.payoutNo}>
                  <td className="py-2.5 px-3 font-mono-num font-bold">{p.payoutNo}</td>
                  <td className="py-2.5 px-3 font-mono-num">{p.returnNo}</td>
                  <td className="py-2.5 px-3">{p.userName}</td>
                  <td className="py-2.5 px-3 text-end font-mono-num font-bold">{p.amount.toFixed(2)}</td>
                  <td className="py-2.5 px-3 text-center">
                    {p.isPosted ? <span className="text-emerald-700 font-semibold">{t('مرحل', 'Posted')}</span> : t('معلق', 'Pending')}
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

/* ==================== POSSYNC: مزامنة البيانات (نقاط البيع المنفصل) ==================== */
export const BranchSyncScreen: React.FC = () => {
  const { db, t, updateDb, showToast, currentUser } = usePos();
  const [direction, setDirection] = useState<'main_to_branch' | 'branch_to_main'>('main_to_branch');
  const [targetServer, setTargetServer] = useState(db.servers[1]?.serverNo || '2');

  const handleSync = async () => {
    const srv = db.servers.find((s) => s.serverNo === targetServer);
    const msg =
      direction === 'main_to_branch'
        ? `مزامنة من السيرفر الرئيسي إلى ${srv?.serverName || targetServer}: تم تحديث (${db.items.length}) صنف و(${db.promotions.length}) عرض و(${db.customers.length}) عميل`
        : `استقبال من سيرفر الفرع ${srv?.serverName || targetServer} إلى الرئيسي: تم رفع (${db.invoices.length}) فاتورة و(${db.returns.length}) مردود`;

    await updateDb((prev) => ({
      ...prev,
      auditLogs: [
        {
          id: `AUD-${Date.now()}`,
          type: 'sync',
          timestamp: new Date().toISOString(),
          userId: currentUser?.id || '1',
          userName: currentUser?.nameAr || 'Admin',
          machineId: '1',
          details: msg,
        },
        ...prev.auditLogs,
      ],
    }));

    showToast(t('تمت عملية المزامنة بنجاح', 'Synchronization completed'), 'success');
  };

  const syncLogs = db.auditLogs.filter((l) => l.type === 'sync');

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-4">
        <div className="flex items-center gap-2">
          <ArrowRightLeft className="w-5 h-5 text-blue-700" />
          <div>
            <h2 className="font-display font-bold text-base text-slate-900">
              {t('مزامنة البيانات - نظام نقاط البيع المنفصل (POSSYNC)', 'Branch Server Data Sync (POSSYNC)')}
            </h2>
            <p className="text-xs text-slate-500">
              {t('تبادل الأصناف والتسعيرات والعروض من السيرفر الرئيسي، واستلام الفواتير والقيود من الفروع المنفصلة', 'Two-way replication between Main ERP server and disconnected Branch servers')}
            </p>
          </div>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
          <select
            value={targetServer}
            onChange={(e) => setTargetServer(e.target.value)}
            className="px-3 py-2 border border-slate-300 rounded-lg"
          >
            {db.servers.map((s) => (
              <option key={s.serverNo} value={s.serverNo}>
                {s.serverNo} - {s.serverName} ({s.branchName})
              </option>
            ))}
          </select>
          <select
            value={direction}
            onChange={(e) => setDirection(e.target.value as typeof direction)}
            className="px-3 py-2 border border-slate-300 rounded-lg"
          >
            <option value="main_to_branch">{t('إنزال البيانات: الرئيسي ← الفرع المنفصل', 'Pull: Main → Branch')}</option>
            <option value="branch_to_main">{t('رفع العمليات: الفرع المنفصل ← الرئيسي', 'Push: Branch → Main')}</option>
          </select>
          <button
            type="button"
            onClick={handleSync}
            className="py-2 bg-blue-700 hover:bg-blue-800 text-white rounded-lg font-semibold flex items-center justify-center gap-1.5"
          >
            <RefreshCw className="w-4 h-4" />
            <span>{t('تنفيذ المزامنة الآن', 'Execute Sync Now')}</span>
          </button>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-2 text-xs">
        <h3 className="font-bold text-slate-800">{t('سجل عمليات المزامنة', 'Sync History')}</h3>
        {syncLogs.length === 0 ? (
          <div className="py-6 text-center text-slate-400">{t('لا توجد عمليات مزامنة مسجلة', 'No sync logs yet')}</div>
        ) : (
          syncLogs.map((l) => (
            <div key={l.id} className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg flex justify-between">
              <span>{l.details}</span>
              <span className="font-mono-num text-slate-500">{l.timestamp.slice(0, 19).replace('T', ' ')}</span>
            </div>
          ))
        )}
      </div>
    </div>
  );
};

/* ==================== GLST001: قيود اليومية والأستاذ العام ==================== */
export const GeneralLedgerScreen: React.FC = () => {
  const { db, t } = usePos();
  const [expandedNo, setExpandedNo] = useState<string | null>(db.journalEntries[0]?.entryNo || null);

  const totals = useMemo(() => {
    const debit = round2(db.journalEntries.reduce((s, e) => s + e.totalDebit, 0));
    const credit = round2(db.journalEntries.reduce((s, e) => s + e.totalCredit, 0));
    return { debit, credit };
  }, [db.journalEntries]);

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <BookOpen className="w-5 h-5 text-blue-700" />
          <div>
            <h2 className="font-display font-bold text-base text-slate-900">
              {t('قيود اليومية والأستاذ العام (GLST001)', 'General Ledger & Journal Entries (GLST001)')}
            </h2>
            <p className="text-xs text-slate-500">
              {t('استعراض جميع القيود المحاسبية المتولدة من الترحيل والفائض والعجز والشبكة والكوبونات', 'Inspect all balanced double-entry accounting journals')}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-4 text-xs font-mono-num">
          <div>
            <span className="text-slate-500">{t('إجمالي المدين:', 'Total Debit:')} </span>
            <span className="font-bold text-blue-700">{totals.debit.toFixed(2)}</span>
          </div>
          <div>
            <span className="text-slate-500">{t('إجمالي الدائن:', 'Total Credit:')} </span>
            <span className="font-bold text-emerald-700">{totals.credit.toFixed(2)}</span>
          </div>
          <button
            type="button"
            onClick={() => window.print()}
            className="px-3 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white rounded-lg font-semibold flex items-center gap-1.5 print:hidden font-sans"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>{t('طباعة القيود', 'Print Journals')}</span>
          </button>
        </div>
      </div>

      <div className="space-y-2.5">
        {db.journalEntries.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-xs text-slate-400">
            {t('لا توجد قيود يومية مرحلة بعد — قم بترحيل الفواتير من POST004', 'No journal entries yet — post invoices from POST004')}
          </div>
        ) : (
          db.journalEntries.map((je) => {
            const isOpen = expandedNo === je.entryNo;
            return (
              <div key={je.entryNo} className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <button
                  type="button"
                  onClick={() => setExpandedNo(isOpen ? null : je.entryNo)}
                  className="w-full px-4 py-3 text-xs flex flex-wrap items-center justify-between gap-2 hover:bg-slate-50"
                >
                  <div className="flex items-center gap-3">
                    <span className="font-mono-num font-bold text-blue-700">{je.entryNo}</span>
                    <span className="font-mono-num text-slate-500">{je.date}</span>
                    <span className="font-semibold text-slate-800">{je.description}</span>
                  </div>
                  <div className="flex items-center gap-4 font-mono-num">
                    <span>Dr: <strong>{je.totalDebit.toFixed(2)}</strong></span>
                    <span>Cr: <strong>{je.totalCredit.toFixed(2)}</strong></span>
                    <span className={je.totalDebit === je.totalCredit ? 'text-emerald-700 font-bold' : 'text-rose-700'}>
                      {je.totalDebit === je.totalCredit ? t('متزن', 'Balanced') : t('غير متزن', 'Unbalanced')}
                    </span>
                  </div>
                </button>
                {isOpen && (
                  <table className="w-full text-xs border-t border-slate-200 bg-slate-50">
                    <thead>
                      <tr className="border-b border-slate-200 text-slate-600">
                        <th className="py-2 px-3 text-start">{t('رقم الحساب', 'Acct Code')}</th>
                        <th className="py-2 px-3 text-start">{t('اسم الحساب', 'Account Name')}</th>
                        <th className="py-2 px-3 text-start">{t('البيان', 'Description')}</th>
                        <th className="py-2 px-3 text-end">{t('مدين', 'Debit')}</th>
                        <th className="py-2 px-3 text-end">{t('دائن', 'Credit')}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 bg-white">
                      {je.lines.map((line, i) => (
                        <tr key={i}>
                          <td className="py-2 px-3 font-mono-num">{line.accountCode}</td>
                          <td className="py-2 px-3 font-semibold">{line.accountName}</td>
                          <td className="py-2 px-3 text-slate-600">{line.description}</td>
                          <td className="py-2 px-3 text-end font-mono-num text-blue-700">
                            {line.debit > 0 ? line.debit.toFixed(2) : ''}
                          </td>
                          <td className="py-2 px-3 text-end font-mono-num text-emerald-700">
                            {line.credit > 0 ? line.credit.toFixed(2) : ''}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};

/* ==================== GLST004: سندات القبض والصرف وسداد الفواتير الآجلة ==================== */
export const ReceiptsAndPaymentsScreen: React.FC = () => {
  const { db, t, language, updateDb, showToast, currentBranch, currentUser } = usePos();
  const isAr = language === 'ar';
  const [mode, setMode] = useState<'credit_receipt' | 'expense_voucher' | 'cashbox_transfer'>('credit_receipt');

  // Expense / Disbursement Voucher state (قيد مخروجات)
  const effectiveAccounts = useMemo(() => getEffectiveExpenseAccounts(db.accounts), [db.accounts]);
  const [expDate, setExpDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [expAccountCode, setExpAccountCode] = useState('5211010001');
  const [expCustomAccountName, setExpCustomAccountName] = useState('');
  const [expBeneficiary, setExpBeneficiary] = useState('');
  const [expMethod, setExpMethod] = useState<'cash' | 'bank'>('cash');
  const [expCashboxId, setExpCashboxId] = useState(
    db.cashboxes.find((c) => !c.isPosCashbox && !c.isIntermediateCashbox)?.id || db.cashboxes[0]?.id || '1'
  );
  const [expCurrencyCode, setExpCurrencyCode] = useState(db.variables.defaultCurrencyCode || 'YER');
  const [expAmount, setExpAmount] = useState<number>(0);
  const [expDescription, setExpDescription] = useState('');
  const [printingVoucher, setPrintingVoucher] = useState<ExpenseDisbursementVoucher | null>(null);

  // Cashbox transfer state
  const [fromCashboxId, setFromCashboxId] = useState(db.cashboxes.find((c) => c.isPosCashbox)?.id || '2');
  const [toCashboxId, setToCashboxId] = useState(db.cashboxes[0]?.id || '1');
  const [amount, setAmount] = useState(0);
  const [notes, setNotes] = useState('');

  // Customer credit receipt state
  const creditCustomers = useMemo(
    () =>
      db.customers.filter(
        (c) =>
          c.customerType === 'credit' ||
          c.currentBalance > 0 ||
          db.invoices.some((i) => i.payment?.method === 'credit' && i.payment.customerId === c.id)
      ),
    [db.customers, db.invoices]
  );

  const unpaidCreditInvoices = useMemo(
    () =>
      db.invoices
        .filter((i) => getCreditInvoiceRemaining(i) > 0)
        .sort((a, b) => b.createdAtIso.localeCompare(a.createdAtIso)),
    [db.invoices]
  );

  const [selectedCustomerId, setSelectedCustomerId] = useState<string>(
    () => creditCustomers.find((c) => c.currentBalance > 0)?.id || creditCustomers[0]?.id || ''
  );
  const [selectedInvoiceNo, setSelectedInvoiceNo] = useState<string>('');
  const [collectMethod, setCollectMethod] = useState<'cash' | 'bank'>('cash');
  const [collectCashboxId, setCollectCashboxId] = useState(
    db.cashboxes.find((c) => !c.isPosCashbox && !c.isIntermediateCashbox)?.id || db.cashboxes[0]?.id || '1'
  );
  const [collectCurrencyCode, setCollectCurrencyCode] = useState(db.variables.defaultCurrencyCode || 'YER');
  const [collectAmount, setCollectAmount] = useState<number>(0);
  const [collectNotes, setCollectNotes] = useState('');

  const selectedCustomer = useMemo(
    () => db.customers.find((c) => c.id === selectedCustomerId) || null,
    [db.customers, selectedCustomerId]
  );

  const customerOpenInvoices = useMemo(
    () => unpaidCreditInvoices.filter((i) => i.payment?.customerId === selectedCustomerId),
    [selectedCustomerId, unpaidCreditInvoices]
  );

  const activeCollectCurrency = useMemo(
    () => db.currencies.find((c) => c.code === collectCurrencyCode) || db.currencies[0],
    [collectCurrencyCode, db.currencies]
  );

  const handleSelectInvoiceToPay = (invNo: string, custId: string, remaining: number) => {
    setMode('credit_receipt');
    setSelectedCustomerId(custId);
    setSelectedInvoiceNo(invNo);
    const rate = activeCollectCurrency?.posExchangeRate || 1;
    setCollectAmount(round2(remaining / rate));
    setCollectNotes(`سداد فاتورة مبيعات آجلة رقم ${invNo}`);
  };

  const handleCustomerChange = (custId: string) => {
    setSelectedCustomerId(custId);
    setSelectedInvoiceNo('');
    const cust = db.customers.find((c) => c.id === custId);
    const rate = activeCollectCurrency?.posExchangeRate || 1;
    setCollectAmount(cust ? round2(cust.currentBalance / rate) : 0);
  };

  const handleInvoiceChange = (invNo: string) => {
    setSelectedInvoiceNo(invNo);
    const rate = activeCollectCurrency?.posExchangeRate || 1;
    if (!invNo) {
      setCollectAmount(selectedCustomer ? round2(selectedCustomer.currentBalance / rate) : 0);
      return;
    }
    const inv = customerOpenInvoices.find((i) => i.invoiceNo === invNo);
    if (inv) {
      setCollectAmount(round2(getCreditInvoiceRemaining(inv) / rate));
    }
  };

  const handlePostCustomerReceipt = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCustomer) {
      showToast(t('يرجى اختيار العميل', 'Please select a customer'), 'error');
      return;
    }
    if (collectAmount <= 0) {
      showToast(t('يرجى إدخال مبلغ سداد أكبر من صفر', 'Please enter a positive payment amount'), 'error');
      return;
    }

    const exRate = activeCollectCurrency?.posExchangeRate || 1;
    const localAmt = round2(collectAmount * exRate);

    if (selectedInvoiceNo) {
      const targetInv = customerOpenInvoices.find((i) => i.invoiceNo === selectedInvoiceNo);
      if (targetInv) {
        const rem = getCreditInvoiceRemaining(targetInv);
        if (localAmt > round2(rem + 0.01)) {
          showToast(
            t(`المبلغ المدخل (${localAmt}) أكبر من المتبقي على الفاتورة (${rem})`, 'Amount exceeds remaining invoice balance'),
            'error'
          );
          return;
        }
      }
    }

    const cashbox = db.cashboxes.find((c) => c.id === collectCashboxId) || db.cashboxes[0];
    const bankCode = db.creditCardTypes[0]?.bankAccountCode || '1112010001';
    const targetAccountCode = collectMethod === 'cash' ? (cashbox?.accountCode || '1111010000') : bankCode;
    const targetAccountName =
      collectMethod === 'cash'
        ? cashbox?.[isAr ? 'nameAr' : 'nameEn'] || targetAccountCode
        : db.accounts.find((a) => a.code === bankCode)?.[isAr ? 'nameAr' : 'nameEn'] || bankCode;

    const receiptNo = `CR-${Date.now().toString().slice(-6)}`;
    const now = new Date();
    const dateStr = now.toISOString().slice(0, 10);
    const timeStr = now.toTimeString().slice(0, 8);

    const je = buildCustomerCreditReceiptJournalEntry({
      receiptNo,
      date: dateStr,
      branchId: currentBranch?.id || '1',
      customer: selectedCustomer,
      targetAccountCode,
      targetAccountName,
      currencyCode: collectCurrencyCode,
      exchangeRate: exRate,
      amountInCurrency: collectAmount,
      invoiceNo: selectedInvoiceNo || undefined,
      notes: collectNotes,
      accounts: db.accounts,
      intermediate: db.intermediateAccounts,
      createdBy: currentUser?.nameAr || 'Admin',
    });

    const receiptRecord: CreditCollectionReceipt = {
      receiptNo,
      date: dateStr,
      time: timeStr,
      branchId: currentBranch?.id || '1',
      customerId: selectedCustomer.id,
      customerName: selectedCustomer.nameAr,
      invoiceNo: selectedInvoiceNo || undefined,
      paymentMethod: collectMethod,
      targetAccountCode,
      targetAccountName,
      currencyCode: collectCurrencyCode,
      exchangeRate: exRate,
      amountInCurrency: collectAmount,
      amountInLocal: localAmt,
      notes: collectNotes.trim() || je.description,
      journalEntryNo: je.entryNo,
      createdBy: currentUser?.nameAr || 'Admin',
    };

    await updateDb((prev) => {
      const applied = applyCreditReceiptToInvoicesAndCustomer({
        invoices: prev.invoices,
        customers: prev.customers,
        customerId: selectedCustomer.id,
        amountInLocal: localAmt,
        targetInvoiceNo: selectedInvoiceNo || undefined,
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
        `تم حفظ وترحيل سند القبض رقم ${receiptNo} بمبلغ ${localAmt.toFixed(2)} وتحديث رصيد العميل`,
        `Posted receipt ${receiptNo} for ${localAmt.toFixed(2)} and updated customer balance`
      ),
      'success'
    );
    setSelectedInvoiceNo('');
    setCollectAmount(0);
    setCollectNotes('');
  };

  const loadCashierNet = () => {
    const total = db.invoices
      .filter((i) => i.status === 'paid')
      .reduce((s, i) => s + (i.payment?.method === 'cash' ? i.netTotal : i.payment?.cashPaidInInvoiceCurrency || 0), 0);
    setAmount(round2(total));
  };

  const handlePostTransferReceipt = async (e: React.FormEvent) => {
    e.preventDefault();
    if (amount <= 0) return;
    const fromCb = db.cashboxes.find((c) => c.id === fromCashboxId);
    const toCb = db.cashboxes.find((c) => c.id === toCashboxId);
    if (!fromCb || !toCb) return;

    const entryNo = `RV-${Date.now().toString().slice(-6)}`;
    const je: JournalEntry = {
      entryNo,
      date: new Date().toISOString().slice(0, 10),
      branchId: currentBranch?.id || '1',
      sourceModule: 'gl_receipt',
      sourceDocNo: entryNo,
      description: notes || `توريد نقدية مبيعات من ${fromCb.nameAr} إلى ${toCb.nameAr}`,
      lines: [
        {
          accountCode: toCb.accountCode,
          accountName: db.accounts.find((a) => a.code === toCb.accountCode)?.nameAr || toCb.nameAr,
          description: `إيداع بالصندوق الرئيسي ${toCb.nameAr}`,
          currencyCode: 'YER',
          exchangeRate: 1,
          debit: amount,
          credit: 0,
        },
        {
          accountCode: fromCb.accountCode,
          accountName: db.accounts.find((a) => a.code === fromCb.accountCode)?.nameAr || fromCb.nameAr,
          description: `تسليم عهدة مبيعات من ${fromCb.nameAr}`,
          currencyCode: 'YER',
          exchangeRate: 1,
          debit: 0,
          credit: amount,
        },
      ],
      totalDebit: amount,
      totalCredit: amount,
      createdBy: currentUser?.nameAr || 'Admin',
      createdAtIso: new Date().toISOString(),
    };

    await updateDb((prev) => ({
      ...prev,
      journalEntries: [je, ...prev.journalEntries],
    }));
    showToast(t(`تم ترحيل سند القبض ${entryNo}`, `Posted receipt voucher ${entryNo}`), 'success');
    setAmount(0);
    setNotes('');
  };

  const activeExpCurrency = useMemo(
    () => db.currencies.find((c) => c.code === expCurrencyCode) || db.currencies[0],
    [db.currencies, expCurrencyCode]
  );

  const handleSelectExpensePreset = (preset: {
    code: string;
    descAr: string;
    descEn: string;
  }) => {
    setExpAccountCode(preset.code);
    setExpCustomAccountName('');
    if (!expDescription.trim() || expDescription.startsWith('صرف ')) {
      setExpDescription(isAr ? preset.descAr : preset.descEn);
    }
  };

  const handlePostExpenseVoucher = async (e: React.FormEvent) => {
    e.preventDefault();
    const cashbox = db.cashboxes.find((c) => c.id === expCashboxId) || db.cashboxes[0];
    const bankCode = db.creditCardTypes[0]?.bankAccountCode || '1112010001';
    const sourceAccountCode = expMethod === 'cash' ? (cashbox?.accountCode || '1111010000') : bankCode;
    const sourceAccountName =
      expMethod === 'cash'
        ? cashbox?.[isAr ? 'nameAr' : 'nameEn'] || sourceAccountCode
        : db.accounts.find((a) => a.code === bankCode)?.[isAr ? 'nameAr' : 'nameEn'] || bankCode;

    const exRate = activeExpCurrency?.posExchangeRate || 1;
    let createdVoucher: ExpenseDisbursementVoucher | null = null;
    let errMsg = '';

    const dryCheck = createExpenseDisbursementVoucherAndJournal({
      db,
      date: expDate,
      branchId: currentBranch?.id || '1',
      expenseAccountCode: expAccountCode,
      customExpenseAccountName: expAccountCode === 'CUSTOM' ? expCustomAccountName : undefined,
      beneficiaryName: expBeneficiary,
      paymentMethod: expMethod,
      sourceAccountCode,
      sourceAccountName,
      currencyCode: expCurrencyCode,
      exchangeRate: exRate,
      amountInCurrency: expAmount,
      description: expDescription,
      createdBy: currentUser?.nameAr || 'Admin',
    });

    if (!dryCheck.ok) {
      showToast(isAr ? dryCheck.errorAr : dryCheck.errorEn, 'error');
      return;
    }

    const finalExpCode =
      expAccountCode === 'CUSTOM'
        ? `5219${Date.now().toString().slice(-6)}`
        : expAccountCode;

    await updateDb((prev) => {
      const res = createExpenseDisbursementVoucherAndJournal({
        db: prev,
        date: expDate,
        branchId: currentBranch?.id || '1',
        expenseAccountCode: finalExpCode,
        customExpenseAccountName: expAccountCode === 'CUSTOM' ? expCustomAccountName : undefined,
        beneficiaryName: expBeneficiary,
        paymentMethod: expMethod,
        sourceAccountCode,
        sourceAccountName,
        currencyCode: expCurrencyCode,
        exchangeRate: exRate,
        amountInCurrency: expAmount,
        description: expDescription,
        createdBy: currentUser?.nameAr || 'Admin',
      });
      if (!res.ok) {
        errMsg = isAr ? res.errorAr : res.errorEn;
        return prev;
      }
      createdVoucher = res.voucher;
      return res.db;
    });

    if (errMsg) {
      showToast(errMsg, 'error');
      return;
    }

    if (createdVoucher) {
      const v: ExpenseDisbursementVoucher = createdVoucher;
      showToast(
        t(
          `تم ترحيل سند الصرف رقم ${v.voucherNo} والقيد المحاسبي ${v.journalEntryNo} بنجاح`,
          `Posted Expense Voucher ${v.voucherNo} (${v.journalEntryNo})`
        ),
        'success'
      );
    }
    setExpAmount(0);
    setExpBeneficiary('');
    setExpDescription('');
    setExpCustomAccountName('');
  };

  const creditReceipts = db.creditReceipts || [];
  const expenseVouchers = db.expenseVouchers || [];

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3 print:hidden">
        <div>
          <h2 className="font-display font-bold text-base text-slate-900">
            {t('سندات القبض والصرف (المخروجات) وسداد الآجل (GLST004)', 'Receipts, Expenses & Credit Settlement (GLST004)')}
          </h2>
          <p className="text-xs text-slate-500">
            {t(
              'سداد فواتير الآجل من العملاء، تسجيل قيود المخروجات وسندات صرف الرواتب والمصروفات، أو توريد نقدية الكاشيرات',
              'Collect credit invoices, post salary/expense disbursement vouchers to GL, or transfer POS cash to treasury'
            )}
          </p>
        </div>
        <div className="flex flex-wrap gap-2 text-xs">
          <button
            type="button"
            onClick={() => setMode('credit_receipt')}
            className={`px-3.5 py-2 rounded-lg font-semibold ${
              mode === 'credit_receipt' ? 'bg-blue-700 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            {t(`سداد فاتورة آجلة / سند قبض (${unpaidCreditInvoices.length})`, `Credit Receipt (${unpaidCreditInvoices.length})`)}
          </button>
          <button
            type="button"
            onClick={() => setMode('expense_voucher')}
            className={`px-3.5 py-2 rounded-lg font-semibold ${
              mode === 'expense_voucher' ? 'bg-rose-700 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            {t(`سند صرف / قيد مخروجات (${expenseVouchers.length})`, `Expense / Salary Voucher (${expenseVouchers.length})`)}
          </button>
          <button
            type="button"
            onClick={() => setMode('cashbox_transfer')}
            className={`px-3.5 py-2 rounded-lg font-semibold ${
              mode === 'cashbox_transfer' ? 'bg-blue-700 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            {t('توريد نقدية الكاشيرات', 'Cashier Treasury Deposit')}
          </button>
        </div>
      </div>

      {mode === 'expense_voucher' ? (
        <>
          <form onSubmit={handlePostExpenseVoucher} className="bg-white border border-slate-200 rounded-xl p-4 space-y-4 print:hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
              <div>
                <h3 className="font-display font-bold text-sm text-slate-900">
                  {t('إصدار سند صرف / قيد مخروجات (رواتب ومصروفات عامة)', 'Create Expense / Salary Disbursement Entry')}
                </h3>
                <p className="text-[11px] text-slate-500">
                  {t('يقوم تلقائياً بخصم المبلغ من الصندوق/البنك وإثباته في حساب المصروف بالأستاذ العام (GLST001)', 'Credits paying cashbox/bank and debits expense account in General Ledger')}
                </p>
              </div>
              <div className="flex flex-wrap gap-1.5 text-[11px]">
                {[
                  { code: '5211010001', label: t('مرتب موظف', 'Salary'), descAr: 'صرف مرتب الموظف', descEn: 'Employee salary payment' },
                  { code: '5211010002', label: t('إيجار', 'Rent'), descAr: 'صرف إيجار المحل / المخزن', descEn: 'Premises rent payment' },
                  { code: '5211010003', label: t('كهرباء ومياه', 'Utilities'), descAr: 'سداد فاتورة كهرباء ومياه', descEn: 'Electricity & water bill' },
                  { code: '5211010004', label: t('مصروفات نثرية', 'Petty Cash'), descAr: 'صرف مصروفات تشغيلية ونثرية', descEn: 'General operating expense' },
                  { code: '1161010001', label: t('سلفة موظف', 'Advance'), descAr: 'صرف سلفة مالية للموظف', descEn: 'Employee cash advance' },
                ].map((preset) => (
                  <button
                    key={preset.code}
                    type="button"
                    onClick={() => handleSelectExpensePreset(preset)}
                    className={`px-2.5 py-1 rounded border font-semibold ${
                      expAccountCode === preset.code
                        ? 'bg-rose-50 border-rose-400 text-rose-800'
                        : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-6 gap-3 text-xs">
              <div className="lg:col-span-2">
                <label htmlFor="exp-account" className="block font-semibold text-slate-600 mb-1">
                  {t('بند المخروج / الحساب المدين *', 'Expense Account *')}
                </label>
                <select
                  id="exp-account"
                  value={expAccountCode}
                  onChange={(e) => setExpAccountCode(e.target.value)}
                  className="w-full px-2.5 py-2 border border-slate-300 rounded-lg bg-white"
                >
                  {effectiveAccounts.map((a) => (
                    <option key={a.code} value={a.code}>
                      {a.code} - {a[isAr ? 'nameAr' : 'nameEn']}
                    </option>
                  ))}
                  <option value="CUSTOM">{t('+ حساب مصروف مخصص جديد...', '+ Custom Expense Account...')}</option>
                </select>
              </div>

              {expAccountCode === 'CUSTOM' && (
                <div className="lg:col-span-2">
                  <label htmlFor="exp-custom-name" className="block font-semibold text-slate-600 mb-1">
                    {t('اسم بند المخروج الجديد *', 'Custom Expense Name *')}
                  </label>
                  <input
                    id="exp-custom-name"
                    type="text"
                    required
                    value={expCustomAccountName}
                    onChange={(e) => setExpCustomAccountName(e.target.value)}
                    placeholder={t('مثال: صيانة / مواصلات...', 'e.g. Maintenance / Transport...')}
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
              )}

              <div>
                <label htmlFor="exp-beneficiary" className="block font-semibold text-slate-600 mb-1">
                  {t('المستفيد / الموظف', 'Beneficiary / Employee')}
                </label>
                <input
                  id="exp-beneficiary"
                  type="text"
                  value={expBeneficiary}
                  onChange={(e) => setExpBeneficiary(e.target.value)}
                  placeholder={t('اسم الموظف أو الجهة...', 'Employee / Payee name...')}
                  className="w-full px-2.5 py-2 border border-slate-300 rounded-lg"
                />
              </div>

              <div>
                <label htmlFor="exp-method" className="block font-semibold text-slate-600 mb-1">
                  {t('طريقة الصرف', 'Payment Method')}
                </label>
                <select
                  id="exp-method"
                  value={expMethod}
                  onChange={(e) => setExpMethod(e.target.value as 'cash' | 'bank')}
                  className="w-full px-2.5 py-2 border border-slate-300 rounded-lg bg-white"
                >
                  <option value="cash">{t('نقداً من الصندوق', 'Cash from Cashbox')}</option>
                  <option value="bank">{t('تحويل / شيك بنكي', 'Bank Transfer')}</option>
                </select>
              </div>

              <div>
                <label htmlFor="exp-source" className="block font-semibold text-slate-600 mb-1">
                  {expMethod === 'cash' ? t('الصندوق الدافع', 'Paying Cashbox') : t('الحساب البنكي', 'Bank Account')}
                </label>
                {expMethod === 'cash' ? (
                  <select
                    id="exp-source"
                    value={expCashboxId}
                    onChange={(e) => setExpCashboxId(e.target.value)}
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-lg bg-white"
                  >
                    {db.cashboxes.map((cb) => (
                      <option key={cb.id} value={cb.id}>
                        {cb[isAr ? 'nameAr' : 'nameEn']}
                      </option>
                    ))}
                  </select>
                ) : (
                  <div className="px-2.5 py-2 bg-slate-50 border border-slate-200 rounded-lg font-mono-num">
                    {db.creditCardTypes[0]?.bankAccountCode || '1112010001'}
                  </div>
                )}
              </div>

              <div>
                <label htmlFor="exp-date" className="block font-semibold text-slate-600 mb-1">
                  {t('التاريخ', 'Date')}
                </label>
                <input
                  id="exp-date"
                  type="date"
                  value={expDate}
                  onChange={(e) => setExpDate(e.target.value)}
                  className="w-full px-2.5 py-2 border border-slate-300 rounded-lg font-mono-num"
                />
              </div>

              <div>
                <label htmlFor="exp-currency" className="block font-semibold text-slate-600 mb-1">
                  {t('العملة', 'Currency')}
                </label>
                <select
                  id="exp-currency"
                  value={expCurrencyCode}
                  onChange={(e) => setExpCurrencyCode(e.target.value)}
                  className="w-full px-2.5 py-2 border border-slate-300 rounded-lg bg-white"
                >
                  {db.currencies.map((cur) => (
                    <option key={cur.code} value={cur.code}>
                      {cur.code} ({cur.posExchangeRate})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="exp-amount" className="block font-semibold text-slate-600 mb-1">
                  {t('المبلغ المصروف *', 'Amount *')}
                </label>
                <input
                  id="exp-amount"
                  type="number"
                  min={0.01}
                  step="0.01"
                  required
                  value={expAmount}
                  onChange={(e) => setExpAmount(Number(e.target.value))}
                  className="w-full px-2.5 py-2 border border-slate-300 rounded-lg font-mono-num font-bold text-rose-800"
                />
              </div>

              <div className="lg:col-span-3">
                <label htmlFor="exp-desc" className="block font-semibold text-slate-600 mb-1">
                  {t('البيان / تفاصيل القيد *', 'Description *')}
                </label>
                <input
                  id="exp-desc"
                  type="text"
                  required
                  value={expDescription}
                  onChange={(e) => setExpDescription(e.target.value)}
                  placeholder={t('مثال: مخروج مرتب الموظف أحمد لشهر نوفمبر...', 'e.g. Salary payment for employee...')}
                  className="w-full px-2.5 py-2 border border-slate-300 rounded-lg"
                />
              </div>

              <div className="flex items-end">
                <button
                  type="submit"
                  className="w-full py-2 bg-rose-700 hover:bg-rose-800 text-white rounded-lg font-semibold"
                >
                  {t('حفظ وترحيل قيد المخروجات', 'Post Expense Entry')}
                </button>
              </div>
            </div>
          </form>

          {/* Expense Vouchers Log */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden print:hidden">
            <div className="px-4 py-2.5 bg-slate-100 border-b border-slate-200 flex items-center justify-between text-xs">
              <span className="font-bold text-slate-800">
                {t('سجل سندات الصرف وقيود المخروجات المرحلة', 'Posted Expense & Salary Disbursement Vouchers')}
              </span>
              <span className="font-mono-num font-bold text-rose-800">
                {t('الإجمالي:', 'Total:')}{' '}
                {expenseVouchers.reduce((s, v) => s + v.amountInLocal, 0).toLocaleString('en-US', {
                  minimumFractionDigits: 2,
                  maximumFractionDigits: 2,
                })}
              </span>
            </div>
            <table className="w-full text-xs">
              <thead className="bg-slate-50 border-b border-slate-200">
                <tr>
                  <th className="py-2 px-3 text-start">{t('رقم السند', 'Voucher No')}</th>
                  <th className="py-2 px-3 text-start">{t('التاريخ', 'Date')}</th>
                  <th className="py-2 px-3 text-start">{t('حساب المصروف', 'Expense Account')}</th>
                  <th className="py-2 px-3 text-start">{t('المستفيد / البيان', 'Payee & Description')}</th>
                  <th className="py-2 px-3 text-start">{t('جهة الصرف', 'Source')}</th>
                  <th className="py-2 px-3 text-end">{t('المبلغ', 'Amount')}</th>
                  <th className="py-2 px-3 text-start">{t('رقم القيد', 'GL Journal')}</th>
                  <th className="py-2 px-3 text-center">{t('طباعة', 'Print')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {expenseVouchers.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-6 text-center text-slate-400">
                      {t('لم يتم تسجيل أي قيود مخروجات بعد', 'No expense vouchers recorded yet')}
                    </td>
                  </tr>
                ) : (
                  expenseVouchers.map((ev) => (
                    <tr key={ev.voucherNo} className="hover:bg-slate-50">
                      <td className="py-2 px-3 font-mono-num font-bold text-rose-700">{ev.voucherNo}</td>
                      <td className="py-2 px-3 font-mono-num">{ev.date}</td>
                      <td className="py-2 px-3 font-semibold">{ev.expenseAccountName}</td>
                      <td className="py-2 px-3 text-slate-700">{ev.description}</td>
                      <td className="py-2 px-3">{ev.sourceAccountName}</td>
                      <td className="py-2 px-3 text-end font-mono-num font-bold text-rose-800">
                        {ev.amountInLocal.toLocaleString('en-US', {
                          minimumFractionDigits: 2,
                          maximumFractionDigits: 2,
                        })}
                      </td>
                      <td className="py-2 px-3 font-mono-num text-blue-700">{ev.journalEntryNo}</td>
                      <td className="py-2 px-3 text-center">
                        <button
                          type="button"
                          onClick={() => setPrintingVoucher(ev)}
                          className="px-2.5 py-1 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded text-xs inline-flex items-center gap-1"
                        >
                          <Printer className="w-3 h-3" />
                          <span>{t('طباعة السند', 'Print')}</span>
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {/* Printable Expense Voucher Modal */}
          {printingVoucher && (
            <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4 print:static print:bg-white print:p-0">
              <div className="bg-white border border-slate-200 rounded-xl w-full max-w-lg p-6 space-y-4 shadow-2xl print:shadow-none print:border-0">
                <div className="flex items-start justify-between border-b-2 border-slate-800 pb-3">
                  <div className="flex items-center gap-2.5">
                    {db.companyLogoUrl && (
                      <img
                        src={db.companyLogoUrl}
                        alt={isAr ? db.companyNameAr : db.companyNameEn}
                        className="w-12 h-12 object-contain rounded border border-slate-200 p-0.5 bg-white"
                      />
                    )}
                    <div>
                      <div className="font-bold text-base text-slate-900">
                        {isAr ? db.companyNameAr : db.companyNameEn}
                      </div>
                      <div className="text-xs text-slate-600">{currentBranch?.[isAr ? 'nameAr' : 'nameEn']}</div>
                      {db.companyTaxNumber && (
                        <div className="text-[11px] font-mono-num text-slate-500">
                          {t('ضريبي:', 'Tax:')} {db.companyTaxNumber}
                        </div>
                      )}
                    </div>
                  </div>
                  <div className="text-end">
                    <div className="font-bold text-base text-rose-800">{t('سند صرف نقدي / بنكي', 'Cash / Bank Payment Voucher')}</div>
                    <div className="text-xs font-mono-num font-bold">{printingVoucher.voucherNo}</div>
                    <div className="text-[11px] font-mono-num text-slate-500">
                      {printingVoucher.date} · {printingVoucher.time}
                    </div>
                  </div>
                </div>

                <div className="space-y-2 text-xs">
                  <div className="flex justify-between p-2.5 bg-rose-50 border border-rose-200 rounded-lg">
                    <span className="font-semibold text-rose-900">{t('المبلغ المصروف:', 'Disbursed Amount:')}</span>
                    <span className="font-mono-num font-bold text-base text-rose-900">
                      {printingVoucher.amountInLocal.toLocaleString('en-US', {
                        minimumFractionDigits: 2,
                        maximumFractionDigits: 2,
                      })}{' '}
                      {db.variables.defaultCurrencyCode}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2 p-2.5 bg-slate-50 rounded-lg border border-slate-200">
                    <div>
                      <span className="text-slate-500">{t('الحساب المدين (المصروف):', 'Expense Account:')}</span>
                      <div className="font-semibold text-slate-900 mt-0.5">
                        {printingVoucher.expenseAccountCode} - {printingVoucher.expenseAccountName}
                      </div>
                    </div>
                    <div>
                      <span className="text-slate-500">{t('جهة الصرف (الدائن):', 'Paid From:')}</span>
                      <div className="font-semibold text-slate-900 mt-0.5">{printingVoucher.sourceAccountName}</div>
                    </div>
                  </div>
                  <div className="p-2.5 bg-slate-50 rounded-lg border border-slate-200">
                    <span className="text-slate-500">{t('البيان / التفاصيل:', 'Description:')}</span>
                    <div className="font-semibold text-slate-900 mt-0.5">{printingVoucher.description}</div>
                  </div>
                  <div className="flex justify-between text-[11px] text-slate-500 pt-2">
                    <span>
                      {t('رقم القيد:', 'Journal No:')} <span className="font-mono-num font-bold">{printingVoucher.journalEntryNo}</span>
                    </span>
                    <span>
                      {t('حُرّر بواسطة:', 'Prepared by:')} {printingVoucher.createdBy}
                    </span>
                  </div>
                </div>

                <div className="flex justify-end gap-2 pt-2 print:hidden">
                  <button
                    type="button"
                    onClick={() => setPrintingVoucher(null)}
                    className="px-4 py-2 text-xs border border-slate-300 rounded-lg"
                  >
                    {t('إغلاق', 'Close')}
                  </button>
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="px-4 py-2 text-xs bg-blue-700 text-white rounded-lg font-semibold flex items-center gap-1.5"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>{t('طباعة السند', 'Print Voucher')}</span>
                  </button>
                </div>
              </div>
            </div>
          )}
        </>
      ) : mode === 'credit_receipt' ? (
        <>
          {/* Customer Credit Settlement Form */}
          <form onSubmit={handlePostCustomerReceipt} className="bg-white border border-slate-200 rounded-xl p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
              <h3 className="font-display font-bold text-sm text-slate-900">
                {t('إصدار سند قبض لتحصيل مديونية عميل آجل', 'Issue Customer Credit Collection Receipt')}
              </h3>
              {selectedCustomer && (
                <div className="text-xs">
                  <span className="text-slate-500">{t('الرصيد القائم على العميل:', 'Customer Balance:')} </span>
                  <span className="font-mono-num font-bold text-rose-700">{selectedCustomer.currentBalance.toFixed(2)}</span>
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-6 gap-3 text-xs">
              <div className="lg:col-span-2">
                <label htmlFor="cr-customer" className="block font-semibold text-slate-600 mb-1">
                  {t('العميل الآجل *', 'Credit Customer *')}
                </label>
                <select
                  id="cr-customer"
                  value={selectedCustomerId}
                  onChange={(e) => handleCustomerChange(e.target.value)}
                  className="w-full px-2.5 py-2 border border-slate-300 rounded-lg bg-white"
                >
                  <option value="">{t('اختر العميل...', 'Select Customer...')}</option>
                  {creditCustomers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.id} - {c[isAr ? 'nameAr' : 'nameEn']} ({t('رصيد:', 'Bal:')} {c.currentBalance.toFixed(2)})
                    </option>
                  ))}
                </select>
              </div>

              <div className="lg:col-span-2">
                <label htmlFor="cr-invoice" className="block font-semibold text-slate-600 mb-1">
                  {t('الفاتورة المراد سدادها', 'Target Credit Invoice')}
                </label>
                <select
                  id="cr-invoice"
                  value={selectedInvoiceNo}
                  onChange={(e) => handleInvoiceChange(e.target.value)}
                  className="w-full px-2.5 py-2 border border-slate-300 rounded-lg bg-white font-mono-num"
                >
                  <option value="">
                    {t('دفعة على الحساب العام (تُخصم تلقائياً من أقدم الفواتير)', 'On Account (Auto-allocate FIFO)')}
                  </option>
                  {customerOpenInvoices.map((inv) => {
                    const rem = getCreditInvoiceRemaining(inv);
                    return (
                      <option key={inv.invoiceNo} value={inv.invoiceNo}>
                        {inv.invoiceNo} · {inv.date} · {t('متبقي:', 'Rem:')} {rem.toFixed(2)} {inv.currencyCode}
                      </option>
                    );
                  })}
                </select>
              </div>

              <div>
                <label htmlFor="cr-method" className="block font-semibold text-slate-600 mb-1">
                  {t('طريقة التحصيل', 'Collection Method')}
                </label>
                <select
                  id="cr-method"
                  value={collectMethod}
                  onChange={(e) => setCollectMethod(e.target.value as 'cash' | 'bank')}
                  className="w-full px-2.5 py-2 border border-slate-300 rounded-lg bg-white"
                >
                  <option value="cash">{t('نقداً في الصندوق', 'Cash to Cashbox')}</option>
                  <option value="bank">{t('إيداع / تحويل بنكي', 'Bank Transfer / Card')}</option>
                </select>
              </div>

              <div>
                <label htmlFor="cr-cashbox" className="block font-semibold text-slate-600 mb-1">
                  {collectMethod === 'cash' ? t('الصندوق المستلم', 'Receiving Cashbox') : t('الحساب البنكي', 'Bank Account')}
                </label>
                {collectMethod === 'cash' ? (
                  <select
                    id="cr-cashbox"
                    value={collectCashboxId}
                    onChange={(e) => setCollectCashboxId(e.target.value)}
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-lg bg-white"
                  >
                    {db.cashboxes.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c[isAr ? 'nameAr' : 'nameEn']}
                      </option>
                    ))}
                  </select>
                ) : (
                  <div className="px-2.5 py-2 bg-slate-50 border border-slate-200 rounded-lg font-mono-num">
                    {db.creditCardTypes[0]?.bankAccountCode || '1112010001'}
                  </div>
                )}
              </div>

              <div>
                <label htmlFor="cr-currency" className="block font-semibold text-slate-600 mb-1">
                  {t('العملة', 'Currency')}
                </label>
                <select
                  id="cr-currency"
                  value={collectCurrencyCode}
                  onChange={(e) => setCollectCurrencyCode(e.target.value)}
                  className="w-full px-2.5 py-2 border border-slate-300 rounded-lg bg-white"
                >
                  {db.currencies.map((cur) => (
                    <option key={cur.code} value={cur.code}>
                      {cur.code} ({cur.posExchangeRate})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="cr-amount" className="block font-semibold text-slate-600 mb-1">
                  {t('المبلغ المسدد *', 'Payment Amount *')}
                </label>
                <input
                  id="cr-amount"
                  type="number"
                  min={0.01}
                  step="0.01"
                  required
                  value={collectAmount}
                  onChange={(e) => setCollectAmount(Number(e.target.value))}
                  className="w-full px-2.5 py-2 border border-slate-300 rounded-lg font-mono-num font-bold text-emerald-800"
                />
              </div>

              <div className="lg:col-span-3">
                <label htmlFor="cr-notes" className="block font-semibold text-slate-600 mb-1">
                  {t('البيان / الملاحظات', 'Receipt Description / Notes')}
                </label>
                <input
                  id="cr-notes"
                  type="text"
                  value={collectNotes}
                  onChange={(e) => setCollectNotes(e.target.value)}
                  placeholder={t('سداد دفعة من مستحقات العميل...', 'Customer credit settlement...')}
                  className="w-full px-2.5 py-2 border border-slate-300 rounded-lg"
                />
              </div>

              <div className="flex items-end">
                <button
                  type="submit"
                  className="w-full py-2 bg-emerald-700 hover:bg-emerald-800 text-white rounded-lg font-semibold"
                >
                  {t('حفظ وترحيل سند القبض', 'Post Credit Receipt')}
                </button>
              </div>
            </div>
          </form>

          {/* Unpaid Credit Invoices Table */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-2.5 bg-amber-50 border-b border-amber-200 flex items-center justify-between text-xs">
              <span className="font-bold text-amber-950">
                {t('فواتير المبيعات الآجلة غير المسددة أو المسددة جزئياً', 'Unpaid / Partially Settled Credit Sales Invoices')}
              </span>
              <span className="text-amber-800 font-semibold">
                <span className="font-mono-num">{unpaidCreditInvoices.length}</span> {t('فاتورة', 'invoices')}
              </span>
            </div>
            <table className="w-full text-xs">
              <thead className="bg-slate-100 border-b border-slate-200">
                <tr>
                  <th className="py-2 px-3 text-start">{t('رقم الفاتورة', 'Invoice No')}</th>
                  <th className="py-2 px-3 text-start">{t('التاريخ', 'Date')}</th>
                  <th className="py-2 px-3 text-start">{t('العميل', 'Customer')}</th>
                  <th className="py-2 px-3 text-end">{t('قيمة الفاتورة', 'Net Total')}</th>
                  <th className="py-2 px-3 text-end">{t('المسدد سابقاً', 'Settled')}</th>
                  <th className="py-2 px-3 text-end">{t('المتبقي للسداد', 'Remaining')}</th>
                  <th className="py-2 px-3 text-center">{t('إجراء', 'Action')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {unpaidCreditInvoices.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-6 text-center text-slate-400">
                      {t('لا توجد فواتير مبيعات آجلة مفتوحة غير مسددة', 'No open unpaid credit invoices')}
                    </td>
                  </tr>
                ) : (
                  unpaidCreditInvoices.map((inv) => {
                    const rem = getCreditInvoiceRemaining(inv);
                    return (
                      <tr key={inv.invoiceNo} className="hover:bg-slate-50">
                        <td className="py-2 px-3 font-mono-num font-bold text-blue-800">{inv.invoiceNo}</td>
                        <td className="py-2 px-3 font-mono-num">{inv.date}</td>
                        <td className="py-2 px-3 font-semibold">{inv.payment?.customerName || inv.payment?.customerId || '—'}</td>
                        <td className="py-2 px-3 text-end font-mono-num">{inv.netTotal.toFixed(2)}</td>
                        <td className="py-2 px-3 text-end font-mono-num text-emerald-700">
                          {(inv.creditSettledAmount || 0).toFixed(2)}
                        </td>
                        <td className="py-2 px-3 text-end font-mono-num font-bold text-rose-700">{rem.toFixed(2)}</td>
                        <td className="py-2 px-3 text-center">
                          <button
                            type="button"
                            onClick={() =>
                              handleSelectInvoiceToPay(inv.invoiceNo, inv.payment?.customerId || '', rem)
                            }
                            className="px-3 py-1 bg-emerald-700 hover:bg-emerald-800 text-white rounded text-xs font-semibold"
                          >
                            {t('سداد الفاتورة', 'Collect Payment')}
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* Credit Collection Receipts Log */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-2.5 bg-slate-100 border-b border-slate-200 text-xs font-bold text-slate-800">
              {t('سجل سندات قبض سداد الآجل المرحّلة للأستاذ العام', 'Posted Customer Credit Collection Receipts')}
            </div>
            <table className="w-full text-xs">
              <thead className="bg-slate-50 border-b border-slate-200">
                <tr>
                  <th className="py-2 px-3 text-start">{t('رقم السند', 'Receipt No')}</th>
                  <th className="py-2 px-3 text-start">{t('التاريخ', 'Date')}</th>
                  <th className="py-2 px-3 text-start">{t('العميل', 'Customer')}</th>
                  <th className="py-2 px-3 text-start">{t('الفاتورة', 'Invoice')}</th>
                  <th className="py-2 px-3 text-start">{t('الصندوق / البنك', 'Account')}</th>
                  <th className="py-2 px-3 text-end">{t('المبلغ المسدد', 'Amount')}</th>
                  <th className="py-2 px-3 text-start">{t('رقم القيد', 'GL Journal')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {creditReceipts.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-6 text-center text-slate-400">
                      {t('لم يتم إصدار سندات قبض آجل بعد', 'No credit receipts issued yet')}
                    </td>
                  </tr>
                ) : (
                  creditReceipts.map((rc) => (
                    <tr key={rc.receiptNo} className="hover:bg-slate-50">
                      <td className="py-2 px-3 font-mono-num font-bold text-emerald-700">{rc.receiptNo}</td>
                      <td className="py-2 px-3 font-mono-num">{rc.date}</td>
                      <td className="py-2 px-3 font-semibold">{rc.customerName}</td>
                      <td className="py-2 px-3 font-mono-num">{rc.invoiceNo || t('على الحساب', 'On Account')}</td>
                      <td className="py-2 px-3">{rc.targetAccountName}</td>
                      <td className="py-2 px-3 text-end font-mono-num font-bold">{rc.amountInLocal.toFixed(2)}</td>
                      <td className="py-2 px-3 font-mono-num text-blue-700">{rc.journalEntryNo}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-display font-bold text-sm text-slate-900">
                {t('توريد نقدية مبيعات الكاشيرات إلى الصندوق الرئيسي', 'Transfer Cashier Sales Cash to Main Treasury')}
              </h3>
              <p className="text-xs text-slate-500">
                {t('سحب صافي مبيعات الكاشيرات وتوريدها من صندوق نقطة البيع إلى الصندوق الرئيسي', 'Pull POS net cash sales into the main treasury cashbox')}
              </p>
            </div>
            <button
              type="button"
              onClick={loadCashierNet}
              className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-lg text-xs font-medium"
            >
              {t('إنزال صافي مبيعات الكاشيرات', 'Pull Cashier Net Cash')}
            </button>
          </div>

          <form onSubmit={handlePostTransferReceipt} className="grid grid-cols-1 md:grid-cols-5 gap-3 text-xs">
            <div>
              <label className="block text-slate-600 mb-1">{t('من صندوق (الكاشير)', 'From POS Cashbox')}</label>
              <select
                value={fromCashboxId}
                onChange={(e) => setFromCashboxId(e.target.value)}
                className="w-full px-2.5 py-2 border border-slate-300 rounded-lg"
              >
                {db.cashboxes.map((c) => (
                  <option key={c.id} value={c.id}>{c[isAr ? 'nameAr' : 'nameEn']}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-slate-600 mb-1">{t('إلى صندوق (الرئيسي)', 'To Main Cashbox')}</label>
              <select
                value={toCashboxId}
                onChange={(e) => setToCashboxId(e.target.value)}
                className="w-full px-2.5 py-2 border border-slate-300 rounded-lg"
              >
                {db.cashboxes.map((c) => (
                  <option key={c.id} value={c.id}>{c[isAr ? 'nameAr' : 'nameEn']}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-slate-600 mb-1">{t('المبلغ', 'Amount')}</label>
              <input
                type="number"
                min={0}
                value={amount}
                onChange={(e) => setAmount(Number(e.target.value))}
                className="w-full px-2.5 py-2 border border-slate-300 rounded-lg font-mono-num"
              />
            </div>
            <div>
              <label className="block text-slate-600 mb-1">{t('البيان', 'Description')}</label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder={t('توريد مبيعات اليوم...', 'Daily POS deposit...')}
                className="w-full px-2.5 py-2 border border-slate-300 rounded-lg"
              />
            </div>
            <div className="flex items-end">
              <button type="submit" className="w-full py-2 bg-blue-700 hover:bg-blue-800 text-white rounded-lg font-semibold">
                {t('حفظ وترحيل السند', 'Post Voucher')}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

/* ==================== ARST017: تسوية مبيعات الشبكة (بطائق الائتمان) ==================== */
export const CardReceivablesScreen: React.FC = () => {
  const { db, t, updateDb, showToast, currentBranch, currentUser } = usePos();

  const cardInvoices = db.invoices.filter(
    (i) => i.status === 'paid' && (i.payment?.cardSplits.some((c) => !c.settled) || false)
  );

  const settleAllCardSlips = async () => {
    if (cardInvoices.length === 0) return;
    await updateDb((prev) => {
      const totalAmt = round2(
        cardInvoices.reduce(
          (s, i) => s + (i.payment?.cardSplits.filter((c) => !c.settled).reduce((a, b) => a + b.amount, 0) || 0),
          0
        )
      );
      const bankAcct = prev.creditCardTypes[0]?.bankAccountCode || '111201';
      const clearingAcct = prev.intermediateAccounts.cardClearingAccount;
      const entryNo = `CRD-${Date.now().toString().slice(-6)}`;
      const je: JournalEntry = {
        entryNo,
        date: new Date().toISOString().slice(0, 10),
        branchId: currentBranch?.id || '1',
        sourceModule: 'pos_card_settlement',
        sourceDocNo: entryNo,
        description: `تسوية مبيعات الشبكة إلى حساب البنك (${cardInvoices.length} فواتير)`,
        lines: [
          {
            accountCode: bankAcct,
            accountName: prev.accounts.find((a) => a.code === bankAcct)?.nameAr || bankAcct,
            description: 'إيداع متحصلات الشبكة بالبنك',
            currencyCode: 'YER',
            exchangeRate: 1,
            debit: totalAmt,
            credit: 0,
          },
          {
            accountCode: clearingAcct,
            accountName: prev.accounts.find((a) => a.code === clearingAcct)?.nameAr || clearingAcct,
            description: 'إقفال وسيط مقاصة بطائق الشبكة',
            currencyCode: 'YER',
            exchangeRate: 1,
            debit: 0,
            credit: totalAmt,
          },
        ],
        totalDebit: totalAmt,
        totalCredit: totalAmt,
        createdBy: currentUser?.nameAr || 'Admin',
        createdAtIso: new Date().toISOString(),
      };

      return {
        ...prev,
        invoices: prev.invoices.map((inv) =>
          inv.payment
            ? {
                ...inv,
                payment: {
                  ...inv.payment,
                  cardSplits: inv.payment.cardSplits.map((cs) => ({ ...cs, settled: true })),
                },
              }
            : inv
        ),
        journalEntries: [je, ...prev.journalEntries],
      };
    });
    showToast(t('تم تسوية قسائم الشبكة وتوليد قيد الإيداع البنكي', 'Card slips settled to bank account'), 'success');
  };

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <CreditCard className="w-5 h-5 text-blue-700" />
          <div>
            <h2 className="font-display font-bold text-base text-slate-900">
              {t('فواتير الشبكة مستحقة السداد (ARST017)', 'Card Receivables Settlement (ARST017)')}
            </h2>
            <p className="text-xs text-slate-500">
              {t('تسوية قسائم نقاط البيع البنكية من حساب المقاصة إلى حساب البنك الفعلي', 'Clear POS card receivables from clearing account into Bank GL account')}
            </p>
          </div>
        </div>
        <button
          type="button"
          disabled={cardInvoices.length === 0}
          onClick={settleAllCardSlips}
          className="px-4 py-2 bg-blue-700 hover:bg-blue-800 disabled:opacity-40 text-white rounded-lg text-xs font-semibold"
        >
          {t(`تسوية وإيداع بالبنك (${cardInvoices.length})`, `Settle to Bank (${cardInvoices.length})`)}
        </button>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <table className="w-full text-xs">
          <thead className="bg-slate-100 border-b border-slate-200">
            <tr>
              <th className="py-2.5 px-3 text-start">{t('رقم الفاتورة', 'Invoice No')}</th>
              <th className="py-2.5 px-3 text-start">{t('التاريخ', 'Date')}</th>
              <th className="py-2.5 px-3 text-start">{t('الشبكة والمرجع', 'Card & Ref')}</th>
              <th className="py-2.5 px-3 text-end">{t('المبلغ', 'Amount')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {cardInvoices.length === 0 ? (
              <tr>
                <td colSpan={4} className="py-8 text-center text-slate-400">
                  {t('لا توجد قسائم شبكة بانتظار التسوية', 'No unsettled card slips')}
                </td>
              </tr>
            ) : (
              cardInvoices.map((inv) =>
                inv.payment?.cardSplits.map((cs, idx) => (
                  <tr key={`${inv.invoiceNo}-${idx}`}>
                    <td className="py-2.5 px-3 font-mono-num font-bold">{inv.invoiceNo}</td>
                    <td className="py-2.5 px-3 font-mono-num">{inv.date}</td>
                    <td className="py-2.5 px-3">
                      {cs.cardName} — <span className="font-mono-num">{cs.refNo || cs.cardNumber}</span>
                    </td>
                    <td className="py-2.5 px-3 text-end font-mono-num font-bold">{cs.amount.toFixed(2)}</td>
                  </tr>
                ))
              )
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};

/* ==================== ERPINV: الأصناف والمخازن والتسعيرة والعروض ==================== */
const STANDARD_UNITS: Array<{ unitId: string; nameAr: string; nameEn: string }> = [
  { unitId: 'PCS', nameAr: 'حبة', nameEn: 'Piece' },
  { unitId: 'PKT', nameAr: 'باكت', nameEn: 'Packet' },
  { unitId: 'BOX', nameAr: 'علبة', nameEn: 'Box' },
  { unitId: 'CTN', nameAr: 'كرتون', nameEn: 'Carton' },
  { unitId: 'KG', nameAr: 'كيلو جرام', nameEn: 'Kilogram' },
  { unitId: 'GRM', nameAr: 'جرام', nameEn: 'Gram' },
  { unitId: 'MTR', nameAr: 'متر', nameEn: 'Meter' },
];

export const ErpInventoryPricingPromosScreen: React.FC = () => {
  const { db, t, language, updateDb, showToast, navigateTo } = usePos();
  const isAr = language === 'ar';
  const [tab, setTab] = useState<'items' | 'promos' | 'cards'>('items');
  const [searchQuery, setSearchQuery] = useState('');
  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [showItemForm, setShowItemForm] = useState(false);

  const emptyItemForm = (): Item => {
    const nextNum = db.items.length + 1;
    const autoId = `001-${String(nextNum).padStart(4, '0')}`;
    const autoBarcode = `628100${String(nextNum).padStart(4, '0')}1`;
    return {
      id: autoId,
      nameAr: '',
      nameEn: '',
      groupId: 'G1',
      groupNameAr: 'المشروبات والأغذية',
      groupNameEn: 'Beverages & Foods',
      cost: 0,
      vatRatePct: 0,
      defaultDiscountPct: 0,
      isWeighted: false,
      isLengthItem: false,
      usesExpiryBatch: false,
      units: [
        {
          unitId: 'PCS',
          unitNameAr: 'حبة',
          unitNameEn: 'Piece',
          factor: 1,
          barcode: autoBarcode,
          prices: { 1: 0, 2: 0, 3: 0 },
          minPrice: 0,
          maxPrice: 0,
        },
      ],
      stockByWarehouse: Object.fromEntries(db.warehouses.map((w) => [w.id, 0])),
      reorderLevel: 5,
    };
  };

  const [itemForm, setItemForm] = useState<Item>(emptyItemForm);
  const [markupPct, setMarkupPct] = useState<number>(10);
  const [retailManuallyEdited, setRetailManuallyEdited] = useState<boolean>(false);
  const [allowSellBelowCost, setAllowSellBelowCost] = useState<boolean>(false);

  const openAddItem = () => {
    setEditingItemId(null);
    setItemForm(emptyItemForm());
    setMarkupPct(10);
    setRetailManuallyEdited(false);
    setAllowSellBelowCost(false);
    setShowItemForm(true);
  };

  const openEditItem = (it: Item) => {
    setEditingItemId(it.id);
    setItemForm({
      ...it,
      units: it.units.map((u) => ({ ...u, prices: { ...u.prices } })),
      stockByWarehouse: { ...it.stockByWarehouse },
    });
    setRetailManuallyEdited(true);
    setAllowSellBelowCost(false);
    setShowItemForm(true);
  };

  const handleBaseCostChange = (rawCost: number) => {
    const safeCost = Number.isFinite(rawCost) ? Math.max(0, rawCost) : 0;
    setItemForm((prev) => {
      if (!editingItemId && !retailManuallyEdited) {
        return {
          ...prev,
          cost: safeCost,
          units: prev.units.map((u) => {
            const suggested = buildSuggestedUnitPricesFromCost(safeCost, u.factor, markupPct);
            return {
              ...u,
              prices: suggested.prices,
              minPrice: 0,
              maxPrice: 0,
            };
          }),
        };
      }
      return { ...prev, cost: safeCost };
    });
  };

  const applySuggestedPricesFromCost = (targetMarkupPct = markupPct) => {
    setItemForm((prev) => ({
      ...prev,
      units: prev.units.map((u) => {
        const suggested = buildSuggestedUnitPricesFromCost(prev.cost, u.factor, targetMarkupPct);
        return {
          ...u,
          prices: suggested.prices,
        };
      }),
    }));
    setRetailManuallyEdited(false);
  };

  const handleAddUnitRow = () => {
    const nextUnit = STANDARD_UNITS[itemForm.units.length % STANDARD_UNITS.length];
    const basePrice1 = itemForm.units[0]?.prices[1] || 0;
    const defaultFactor = itemForm.units.length === 1 ? 12 : 24;
    const suggested =
      basePrice1 > 0
        ? {
            prices: {
              1: round2(basePrice1 * defaultFactor),
              2: round2(basePrice1 * defaultFactor * 0.92),
              3: round2(basePrice1 * defaultFactor * 0.88),
            },
          }
        : buildSuggestedUnitPricesFromCost(itemForm.cost, defaultFactor, markupPct);

    const newUnit: ItemUnit = {
      unitId: nextUnit.unitId,
      unitNameAr: nextUnit.nameAr,
      unitNameEn: nextUnit.nameEn,
      factor: defaultFactor,
      barcode: `${itemForm.id.replace(/\D/g, '').slice(0, 6)}${Math.floor(1000 + Math.random() * 9000)}`,
      prices: suggested.prices,
      minPrice: 0,
      maxPrice: 0,
    };
    setItemForm((prev) => ({ ...prev, units: [...prev.units, newUnit] }));
  };

  const handleUpdateUnit = (idx: number, patch: Partial<ItemUnit>) => {
    setItemForm((prev) => ({
      ...prev,
      units: prev.units.map((u, i) => (i === idx ? { ...u, ...patch } : u)),
    }));
  };

  const handleRemoveUnit = (idx: number) => {
    if (itemForm.units.length <= 1) {
      showToast(t('يجب أن يحتوي الصنف على وحدة بيع واحدة على الأقل', 'Item must have at least 1 unit'), 'warning');
      return;
    }
    setItemForm((prev) => ({
      ...prev,
      units: prev.units.filter((_, i) => i !== idx),
    }));
  };

  const handleSaveItem = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanId = itemForm.id.trim();
    if (!editingItemId && db.items.some((i) => i.id === cleanId)) {
      showToast(t('رقم الصنف موجود مسبقاً، اختر رقماً آخر أو عدل الصنف', 'Item Code already exists'), 'error');
      return;
    }

    const validation = validateItemCardPricing(itemForm, { allowSellBelowCost });
    if (!validation.valid) {
      showToast(
        isAr ? validation.errorAr || 'بيانات الصنف غير مكتملة' : validation.errorEn || 'Invalid item pricing',
        'error'
      );
      return;
    }

    const finalItem: Item = {
      ...itemForm,
      id: cleanId,
      nameEn: itemForm.nameEn.trim() || itemForm.nameAr.trim(),
    };

    await updateDb((prev) => ({
      ...prev,
      items: editingItemId
        ? prev.items.map((it) => (it.id === editingItemId ? finalItem : it))
        : [finalItem, ...prev.items],
    }));

    showToast(
      editingItemId
        ? t(`تم تحديث بيانات الصنف ${finalItem.nameAr}`, `Updated item ${finalItem.nameEn}`)
        : t(`تم إضافة الصنف ${finalItem.nameAr} بوحداته وتسعيرته بنجاح`, `Added item ${finalItem.nameEn}`),
      'success'
    );
    setShowItemForm(false);
    setEditingItemId(null);
  };

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return db.items;
    return db.items.filter(
      (it) =>
        it.id.toLowerCase().includes(q) ||
        it.nameAr.includes(searchQuery.trim()) ||
        it.nameEn.toLowerCase().includes(q) ||
        it.units.some((u) => u.barcode.toLowerCase().includes(q))
    );
  }, [db.items, searchQuery]);

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Package className="w-5 h-5 text-blue-700" />
          <div>
            <h2 className="font-display font-bold text-base text-slate-900">
              {t('الأصناف والمخازن والتسعيرة والعروض (ERPINV)', 'Items, Warehouses, Pricing & Promotions (ERPINV)')}
            </h2>
            <p className="text-xs text-slate-500">
              {t('إضافة وتعديل الأصناف وتحديد وحدات البيع والعبوة والباركود ومستويات الأسعار والضريبة والمخزون', 'Add/edit items, define multiple sales units, conversion factors, barcodes, pricing tiers, VAT & stock')}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <button
            type="button"
            onClick={() => setTab('items')}
            className={`px-3 py-1.5 rounded-lg font-medium ${tab === 'items' ? 'bg-blue-700 text-white' : 'bg-slate-100 text-slate-700'}`}
          >
            {t('الأصناف والمخزون', 'Items & Stock')}
          </button>
          <button
            type="button"
            onClick={() => setTab('promos')}
            className={`px-3 py-1.5 rounded-lg font-medium ${tab === 'promos' ? 'bg-blue-700 text-white' : 'bg-slate-100 text-slate-700'}`}
          >
            {t('العروض الترويجية', 'Promotions')}
          </button>
          <button
            type="button"
            onClick={() => setTab('cards')}
            className={`px-3 py-1.5 rounded-lg font-medium ${tab === 'cards' ? 'bg-blue-700 text-white' : 'bg-slate-100 text-slate-700'}`}
          >
            {t('بطائق الخصم', 'Discount Cards')}
          </button>
          <button
            type="button"
            onClick={() => navigateTo('INVMGT')}
            className="px-3 py-1.5 rounded-lg font-semibold bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300"
          >
            {t('إدارة المخزون وحد الطلب (INVMGT)', 'Inventory & Reorder (INVMGT)')}
          </button>
        </div>
      </div>

      {tab === 'items' && (
        <div className="space-y-4">
          {/* Toolbar */}
          <div className="bg-white border border-slate-200 rounded-xl p-3 flex flex-wrap items-center justify-between gap-3">
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t('بحث بالكود أو الاسم أو الباركود...', 'Search by code, name or barcode...')}
              className="w-full sm:w-80 px-3 py-2 text-xs border border-slate-300 rounded-lg"
            />
            <button
              type="button"
              onClick={openAddItem}
              className="px-4 py-2 bg-blue-700 hover:bg-blue-800 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5"
            >
              <Plus className="w-4 h-4" />
              <span>{t('إضافة صنف جديد', 'Add New Item')}</span>
            </button>
          </div>

          {/* Item Editor Modal / Panel */}
          {showItemForm && (
            <form onSubmit={handleSaveItem} className="bg-white border border-blue-300 rounded-xl p-4 space-y-4 shadow-sm">
              <div className="flex items-center justify-between border-b border-slate-200 pb-2.5">
                <h3 className="font-display font-bold text-sm text-slate-900">
                  {editingItemId
                    ? t(`تعديل بطاقة الصنف (${editingItemId})`, `Edit Item Card (${editingItemId})`)
                    : t('إضافة بطاقة صنف جديدة وتحديد وحدات البيع', 'New Item Card & Sales Units')}
                </h3>
                <button
                  type="button"
                  onClick={() => setShowItemForm(false)}
                  className="text-slate-400 hover:text-slate-700"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Basic Item Details */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                <div>
                  <label className="block font-medium text-slate-600 mb-1">{t('رقم الصنف *', 'Item Code *')}</label>
                  <input
                    type="text"
                    required
                    disabled={Boolean(editingItemId)}
                    value={itemForm.id}
                    onChange={(e) => setItemForm({ ...itemForm, id: e.target.value })}
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-lg font-mono-num disabled:bg-slate-100"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">{t('اسم الصنف (عربي) *', 'Item Name (AR) *')}</label>
                  <input
                    type="text"
                    required
                    value={itemForm.nameAr}
                    onChange={(e) => setItemForm({ ...itemForm, nameAr: e.target.value })}
                    placeholder={t('مثال: أرز بسمتي 5 كجم', 'e.g. Basmati Rice 5kg')}
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">{t('اسم الصنف (إنجليزي)', 'Item Name (EN)')}</label>
                  <input
                    type="text"
                    value={itemForm.nameEn}
                    onChange={(e) => setItemForm({ ...itemForm, nameEn: e.target.value })}
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">{t('مجموعة الصنف', 'Item Group')}</label>
                  <input
                    type="text"
                    value={itemForm.groupNameAr}
                    onChange={(e) =>
                      setItemForm({
                        ...itemForm,
                        groupNameAr: e.target.value,
                        groupNameEn: e.target.value,
                      })
                    }
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">{t('التكلفة (للوحدة الأساسية) *', 'Base Unit Cost *')}</label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={itemForm.cost}
                    onChange={(e) => handleBaseCostChange(Number(e.target.value))}
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-lg font-mono-num"
                  />
                </div>
                <div>
                  <label className="block font-medium text-blue-800 mb-1">
                    {t('سعر البيع الرئيسي - تجزئة (1) *', 'Primary Retail Price (1) *')}
                  </label>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="number"
                      min={0}
                      step="0.01"
                      value={itemForm.units[0]?.prices[1] ?? 0}
                      onChange={(e) => {
                        setRetailManuallyEdited(true);
                        const val = Math.max(0, Number(e.target.value));
                        handleUpdateUnit(0, {
                          prices: { ...(itemForm.units[0]?.prices || { 1: 0, 2: 0, 3: 0 }), 1: val },
                        });
                      }}
                      className="w-full px-2.5 py-2 border border-blue-400 bg-blue-50/40 rounded-lg font-mono-num font-bold text-blue-900"
                    />
                    <button
                      type="button"
                      onClick={() => applySuggestedPricesFromCost(markupPct)}
                      title={t('حساب الأسعار تلقائياً من التكلفة + نسبة الربح', 'Auto-calculate prices from cost + markup')}
                      className="px-2 py-2 bg-slate-100 hover:bg-blue-100 border border-slate-300 rounded-lg text-[11px] font-semibold whitespace-nowrap text-slate-700"
                    >
                      +{markupPct}%
                    </button>
                  </div>
                </div>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">{t('هامش الربح المقترح %', 'Suggested Markup %')}</label>
                  <input
                    type="number"
                    min={0}
                    max={500}
                    step="1"
                    value={markupPct}
                    onChange={(e) => {
                      const pct = Math.max(0, Number(e.target.value));
                      setMarkupPct(pct);
                      if (!editingItemId && !retailManuallyEdited && itemForm.cost > 0) {
                        applySuggestedPricesFromCost(pct);
                      }
                    }}
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-lg font-mono-num"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">{t('نسبة الضريبة %', 'VAT Rate %')}</label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    step="0.5"
                    value={itemForm.vatRatePct}
                    onChange={(e) => setItemForm({ ...itemForm, vatRatePct: Number(e.target.value) })}
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-lg font-mono-num"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">{t('الخصم الافتراضي %', 'Default Discount %')}</label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    step="0.5"
                    value={itemForm.defaultDiscountPct}
                    onChange={(e) => setItemForm({ ...itemForm, defaultDiscountPct: Number(e.target.value) })}
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-lg font-mono-num"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">{t('رصيد المخزن الرئيسي (1)', 'Main Warehouse Stock')}</label>
                  <input
                    type="number"
                    min={0}
                    step="0.001"
                    value={itemForm.stockByWarehouse['1'] ?? 0}
                    onChange={(e) =>
                      setItemForm({
                        ...itemForm,
                        stockByWarehouse: { ...itemForm.stockByWarehouse, '1': Number(e.target.value) },
                      })
                    }
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-lg font-mono-num"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">{t('حد الطلب (تنبيه المخزون)', 'Reorder Alert Level')}</label>
                  <input
                    type="number"
                    min={0}
                    step="0.001"
                    value={itemForm.reorderLevel ?? 5}
                    onChange={(e) =>
                      setItemForm({
                        ...itemForm,
                        reorderLevel: Math.max(0, Number(e.target.value)),
                      })
                    }
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-lg font-mono-num"
                  />
                </div>
              </div>

              {/* Item Photo Upload (Samsung Gallery Style POS Display) */}
              <div className="flex flex-wrap items-center gap-3 p-3 bg-slate-50 border border-slate-200 rounded-xl text-xs">
                <div className="w-16 h-16 rounded-xl border border-slate-300 bg-white overflow-hidden flex items-center justify-center shrink-0">
                  {itemForm.imageUrl ? (
                    <img
                      src={itemForm.imageUrl}
                      alt={itemForm.nameAr || 'Item'}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <ImageIcon className="w-6 h-6 text-slate-400" />
                  )}
                </div>
                <div className="flex-1 min-w-[200px] space-y-1.5">
                  <div className="font-semibold text-slate-700">
                    {t('صورة الصنف (تُعرض في معرض صور فاتورة المبيعات)', 'Item Photo (Shown in POS Gallery Grid)')}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="px-3 py-1.5 bg-blue-700 hover:bg-blue-800 text-white rounded-lg cursor-pointer font-semibold">
                      {t('اختيار صورة من الجهاز', 'Choose Image')}
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (!file) return;
                          const reader = new FileReader();
                          reader.onload = () => {
                            const img = new Image();
                            img.onload = () => {
                              const maxDim = 360;
                              const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
                              const canvas = document.createElement('canvas');
                              canvas.width = Math.max(1, Math.round(img.width * scale));
                              canvas.height = Math.max(1, Math.round(img.height * scale));
                              const ctx = canvas.getContext('2d');
                              if (ctx) {
                                ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
                                setItemForm((prev) => ({
                                  ...prev,
                                  imageUrl: canvas.toDataURL('image/png'),
                                }));
                              }
                            };
                            if (typeof reader.result === 'string') {
                              img.src = reader.result;
                            }
                          };
                          reader.readAsDataURL(file);
                          e.target.value = '';
                        }}
                      />
                    </label>
                    {itemForm.imageUrl && (
                      <button
                        type="button"
                        onClick={() => setItemForm((prev) => ({ ...prev, imageUrl: '' }))}
                        className="px-3 py-1.5 border border-rose-300 text-rose-700 hover:bg-rose-50 rounded-lg font-medium"
                      >
                        {t('حذف الصورة', 'Remove Photo')}
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* Special POS behavior flags */}
              <div className="flex flex-wrap gap-3 text-xs">
                <label className="flex items-center gap-2 px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg cursor-pointer">
                  <input
                    type="checkbox"
                    checked={itemForm.isWeighted}
                    onChange={(e) => setItemForm({ ...itemForm, isWeighted: e.target.checked })}
                  />
                  <span>{t('صنف موزن (ميزان إلكتروني / باركود 21)', 'Weighted Scale Item')}</span>
                </label>
                <label className="flex items-center gap-2 px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(itemForm.isLengthItem)}
                    onChange={(e) => setItemForm({ ...itemForm, isLengthItem: e.target.checked })}
                  />
                  <span>{t('صنف أطوال (متر / Ctrl+E)', 'Length Item (Ctrl+E)')}</span>
                </label>
                <label className="flex items-center gap-2 px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(itemForm.usesExpiryBatch)}
                    onChange={(e) => setItemForm({ ...itemForm, usesExpiryBatch: e.target.checked })}
                  />
                  <span>{t('يخضع لتاريخ الانتهاء ورقم التشغيلة', 'Expiry & Batch Tracking')}</span>
                </label>
              </div>

              {/* Sales Units Table */}
              <div className="border border-slate-200 rounded-xl overflow-hidden">
                <div className="px-3 py-2 bg-slate-100 border-b border-slate-200 flex items-center justify-between text-xs">
                  <span className="font-bold text-slate-800">
                    {t('وحدات البيع والعبوة والباركود ومستويات الأسعار', 'Sales Units, Conversion Factors, Barcodes & Price Levels')}
                  </span>
                  <button
                    type="button"
                    onClick={handleAddUnitRow}
                    className="px-2.5 py-1 bg-slate-800 hover:bg-slate-900 text-white rounded text-xs flex items-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{t('إضافة وحدة بيع أخرى', 'Add Sales Unit')}</span>
                  </button>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead className="bg-slate-50 border-b border-slate-200">
                      <tr>
                        <th className="py-2 px-2 text-start">{t('الوحدة', 'Unit')}</th>
                        <th className="py-2 px-2 text-center">{t('العبوة (المعامل)', 'Factor')}</th>
                        <th className="py-2 px-2 text-start">{t('الباركود', 'Barcode')}</th>
                        <th className="py-2 px-2 text-end">{t('سعر تجزئة (1)', 'Retail (1)')}</th>
                        <th className="py-2 px-2 text-end">{t('سعر جملة (2)', 'Wholesale (2)')}</th>
                        <th className="py-2 px-2 text-end">{t('سعر VIP (3)', 'VIP (3)')}</th>
                        <th className="py-2 px-2 text-end">{t('أدنى سعر', 'Min')}</th>
                        <th className="py-2 px-2 text-end">{t('أعلى سعر', 'Max')}</th>
                        <th className="py-2 px-2 text-center">{t('حذف', 'Del')}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {itemForm.units.map((u, idx) => (
                        <tr key={idx}>
                          <td className="py-1.5 px-2">
                            <select
                              value={u.unitId}
                              onChange={(e) => {
                                const preset = STANDARD_UNITS.find((s) => s.unitId === e.target.value);
                                if (preset) {
                                  const nextFactor =
                                    preset.unitId === 'GRM' && itemForm.units.some((un) => un.unitId === 'KG')
                                      ? 0.001
                                      : preset.unitId === 'KG' && idx === 0
                                      ? 1
                                      : u.factor;
                                  const nextPrices =
                                    preset.unitId === 'GRM' && itemForm.units[0]?.unitId === 'KG'
                                      ? {
                                          1: round2((itemForm.units[0].prices[1] || 0) * 0.001),
                                          2: round2((itemForm.units[0].prices[2] || 0) * 0.001),
                                          3: round2((itemForm.units[0].prices[3] || 0) * 0.001),
                                        }
                                      : u.prices;
                                  handleUpdateUnit(idx, {
                                    unitId: preset.unitId,
                                    unitNameAr: preset.nameAr,
                                    unitNameEn: preset.nameEn,
                                    factor: nextFactor,
                                    prices: nextPrices,
                                  });
                                  if (preset.unitId === 'KG') {
                                    setItemForm((prev) => ({ ...prev, isWeighted: true }));
                                  }
                                }
                              }}
                              className="px-2 py-1 border border-slate-300 rounded"
                            >
                              {STANDARD_UNITS.map((su) => (
                                <option key={su.unitId} value={su.unitId}>
                                  {su[isAr ? 'nameAr' : 'nameEn']}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="py-1.5 px-2 text-center">
                            <input
                              type="number"
                              min={0.001}
                              step="0.001"
                              value={u.factor}
                              onChange={(e) => {
                                const nextFactor = Math.max(0.001, Number(e.target.value));
                                if (!editingItemId && !retailManuallyEdited && itemForm.cost > 0) {
                                  const suggested = buildSuggestedUnitPricesFromCost(itemForm.cost, nextFactor, markupPct);
                                  handleUpdateUnit(idx, { factor: nextFactor, prices: suggested.prices });
                                } else {
                                  handleUpdateUnit(idx, { factor: nextFactor });
                                }
                              }}
                              className="w-20 px-2 py-1 text-center border border-slate-300 rounded font-mono-num"
                            />
                          </td>
                          <td className="py-1.5 px-2">
                            <input
                              type="text"
                              required
                              value={u.barcode}
                              onChange={(e) => handleUpdateUnit(idx, { barcode: e.target.value })}
                              className="w-32 px-2 py-1 border border-slate-300 rounded font-mono-num"
                            />
                          </td>
                          <td className="py-1.5 px-2">
                            <input
                              type="number"
                              min={0}
                              step="0.01"
                              value={u.prices[1] ?? 0}
                              onChange={(e) => {
                                setRetailManuallyEdited(true);
                                handleUpdateUnit(idx, { prices: { ...u.prices, 1: Math.max(0, Number(e.target.value)) } });
                              }}
                              className={`w-28 px-2 py-1 text-end border rounded font-mono-num font-bold ${
                                itemForm.cost * u.factor > 0 && (u.prices[1] ?? 0) < itemForm.cost * u.factor
                                  ? 'border-rose-500 bg-rose-50 text-rose-900'
                                  : 'border-slate-300'
                              }`}
                            />
                          </td>
                          <td className="py-1.5 px-2">
                            <input
                              type="number"
                              min={0}
                              step="0.01"
                              value={u.prices[2] ?? 0}
                              onChange={(e) => {
                                setRetailManuallyEdited(true);
                                handleUpdateUnit(idx, { prices: { ...u.prices, 2: Math.max(0, Number(e.target.value)) } });
                              }}
                              className="w-28 px-2 py-1 text-end border border-slate-300 rounded font-mono-num"
                            />
                          </td>
                          <td className="py-1.5 px-2">
                            <input
                              type="number"
                              min={0}
                              step="0.01"
                              value={u.prices[3] ?? 0}
                              onChange={(e) => {
                                setRetailManuallyEdited(true);
                                handleUpdateUnit(idx, { prices: { ...u.prices, 3: Math.max(0, Number(e.target.value)) } });
                              }}
                              className="w-28 px-2 py-1 text-end border border-slate-300 rounded font-mono-num"
                            />
                          </td>
                          <td className="py-1.5 px-2">
                            <input
                              type="number"
                              min={0}
                              step="0.01"
                              value={u.minPrice}
                              onChange={(e) => handleUpdateUnit(idx, { minPrice: Math.max(0, Number(e.target.value)) })}
                              className="w-24 px-2 py-1 text-end border border-slate-300 rounded font-mono-num"
                            />
                          </td>
                          <td className="py-1.5 px-2">
                            <input
                              type="number"
                              min={0}
                              step="0.01"
                              value={u.maxPrice}
                              onChange={(e) => handleUpdateUnit(idx, { maxPrice: Math.max(0, Number(e.target.value)) })}
                              className="w-24 px-2 py-1 text-end border border-slate-300 rounded font-mono-num"
                            />
                          </td>
                          <td className="py-1.5 px-2 text-center">
                            <button
                              type="button"
                              onClick={() => handleRemoveUnit(idx)}
                              aria-label={t('حذف الوحدة', 'Remove unit')}
                              className="p-1 text-rose-600 hover:bg-rose-50 rounded"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Below-cost protection warning / override */}
              {itemForm.units.some((u) => itemForm.cost * u.factor > 0 && (u.prices[1] ?? 0) < itemForm.cost * u.factor) && (
                <div className="p-3 bg-rose-50 border border-rose-300 rounded-lg text-xs text-rose-900 space-y-2">
                  <div className="flex items-center gap-2 font-bold">
                    <AlertTriangle className="w-4 h-4 text-rose-700 shrink-0" />
                    <span>
                      {t(
                        'تنبيه: سعر البيع (تجزئة 1) المحدد حالياً أقل من تكلفة الوحدة! لن يتم الحفظ إلا بعد تعديل السعر أو تأكيد البيع بأقل من التكلفة.',
                        'Warning: Retail (1) price is below unit cost! Adjust the price or confirm below-cost selling.'
                      )}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="flex items-center gap-2 cursor-pointer font-medium">
                      <input
                        type="checkbox"
                        checked={allowSellBelowCost}
                        onChange={(e) => setAllowSellBelowCost(e.target.checked)}
                      />
                      <span>{t('أقر بالسماح بالبيع بأقل من التكلفة لهذا الصنف', 'Confirm selling below cost')}</span>
                    </label>
                    {itemForm.cost > 0 && (
                      <button
                        type="button"
                        onClick={() => applySuggestedPricesFromCost(markupPct)}
                        className="px-3 py-1 bg-rose-700 hover:bg-rose-800 text-white rounded font-semibold"
                      >
                        {t(
                          `تصحيح تلقائي (+${markupPct}%): ${round2(itemForm.cost * (itemForm.units[0]?.factor || 1) * (1 + markupPct / 100)).toLocaleString('en-US')}`,
                          `Auto-fix (+${markupPct}%)`
                        )}
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* Live Weight Pricing Preview for KG / Weighted items */}
              {(itemForm.units.some((u) => isKilogramUnit(u, itemForm)) && (itemForm.units[0]?.prices[1] || 0) > 0) && (() => {
                const kgUnit = itemForm.units.find((u) => isKilogramUnit(u, itemForm)) || itemForm.units[0];
                const kgPrice = kgUnit?.prices[1] || 0;
                const vatMult = itemForm.vatRatePct > 0 ? 1 + itemForm.vatRatePct / 100 : 1;
                return (
                  <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-950 flex flex-wrap items-center justify-between gap-2">
                    <div className="font-semibold">
                      {t('معاينة التسعيرة في نقطة البيع (الكيلو والكسور):', 'Live POS Price Preview (KG & Fractions):')}
                    </div>
                    <div className="flex flex-wrap gap-3 font-mono-num">
                      <span>
                        1 {t('كجم', 'KG')}: <strong>{round2(kgPrice * vatMult).toLocaleString('en-US')}</strong>
                      </span>
                      <span>
                        0.500 {t('كجم (نصف كيلو)', 'KG')}: <strong>{round2(kgPrice * 0.5 * vatMult).toLocaleString('en-US')}</strong>
                      </span>
                      <span>
                        0.100 {t('كجم (100 جم)', 'KG')}: <strong>{round2(kgPrice * 0.1 * vatMult).toLocaleString('en-US')}</strong>
                      </span>
                    </div>
                  </div>
                );
              })()}

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowItemForm(false)}
                  className="px-4 py-2 border border-slate-300 rounded-lg text-xs font-medium"
                >
                  {t('إلغاء', 'Cancel')}
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-blue-700 hover:bg-blue-800 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5"
                >
                  <Save className="w-4 h-4" />
                  <span>{editingItemId ? t('حفظ التعديلات', 'Save Changes') : t('حفظ الصنف الجديد', 'Save New Item')}</span>
                </button>
              </div>
            </form>
          )}

          {/* Existing Items Table */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-100 border-b border-slate-200">
                <tr>
                  <th className="py-2.5 px-3 text-start">{t('كود الصنف', 'ID')}</th>
                  <th className="py-2.5 px-3 text-start">{t('اسم الصنف', 'Item Name')}</th>
                  <th className="py-2.5 px-3 text-start">{t('وحدات البيع والباركود', 'Units & Barcodes')}</th>
                  <th className="py-2.5 px-3 text-end">{t('التكلفة', 'Cost')}</th>
                  <th className="py-2.5 px-3 text-end">{t('تجزئة (1)', 'Retail (1)')}</th>
                  <th className="py-2.5 px-3 text-end">{t('جملة (2)', 'Wholesale (2)')}</th>
                  <th className="py-2.5 px-3 text-end">{t('الضريبة %', 'VAT %')}</th>
                  <th className="py-2.5 px-3 text-end">{t('الرصيد (م1)', 'Stock W1')}</th>
                  <th className="py-2.5 px-3 text-center">{t('إجراء', 'Edit')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredItems.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="py-8 text-center text-slate-500">
                      {db.items.length === 0
                        ? t('لا توجد أصناف مسجلة بعد — اضغط على "إضافة صنف جديد" للبدء', 'No items registered yet — click "Add New Item" to get started')
                        : t('لا توجد أصناف مطابقة للبحث', 'No matching items found')}
                    </td>
                  </tr>
                ) : (
                  filteredItems.map((it) => (
                    <tr key={it.id} className="hover:bg-slate-50">
                      <td className="py-2 px-3 font-mono-num font-bold">{it.id}</td>
                      <td className="py-2 px-3 font-semibold">{it[isAr ? 'nameAr' : 'nameEn']}</td>
                      <td className="py-2 px-3">
                        <div className="space-y-0.5">
                          {it.units.map((u, i) => (
                            <div key={i} className="text-[11px]">
                              <span className="font-semibold">{u[isAr ? 'unitNameAr' : 'unitNameEn']}</span>{' '}
                              <span className="text-slate-500 font-mono-num">(×{u.factor})</span> ·{' '}
                              <span className="font-mono-num text-blue-700">{u.barcode}</span>
                            </div>
                          ))}
                        </div>
                      </td>
                      <td className="py-2 px-3 text-end font-mono-num">
                        {it.cost.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </td>
                      <td className="py-2 px-3 text-end font-mono-num font-bold">
                        <span
                          className={
                            it.cost * (it.units[0]?.factor || 1) > 0 &&
                            (it.units[0]?.prices[1] || 0) < it.cost * (it.units[0]?.factor || 1)
                              ? 'text-rose-700'
                              : 'text-slate-900'
                          }
                        >
                          {(it.units[0]?.prices[1] || 0).toLocaleString('en-US', {
                            minimumFractionDigits: 2,
                            maximumFractionDigits: 2,
                          })}
                        </span>
                        {it.cost * (it.units[0]?.factor || 1) > 0 &&
                          (it.units[0]?.prices[1] || 0) < it.cost * (it.units[0]?.factor || 1) && (
                            <span className="block text-[10px] text-rose-600 font-semibold">
                              {t('أقل من التكلفة!', 'Below cost!')}
                            </span>
                          )}
                      </td>
                      <td className="py-2 px-3 text-end font-mono-num">
                        {(it.units[0]?.prices[2] || 0).toLocaleString('en-US', {
                          minimumFractionDigits: 2,
                          maximumFractionDigits: 2,
                        })}
                      </td>
                      <td className="py-2 px-3 text-end font-mono-num">{it.vatRatePct}%</td>
                      <td className="py-2 px-3 text-end font-mono-num font-bold text-blue-700">
                        {it.stockByWarehouse['1'] || 0}
                      </td>
                      <td className="py-2 px-3 text-center">
                        <button
                          type="button"
                          onClick={() => openEditItem(it)}
                          className="px-2.5 py-1 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded text-xs inline-flex items-center gap-1"
                        >
                          <Edit3 className="w-3 h-3" />
                          <span>{t('تعديل', 'Edit')}</span>
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'promos' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <table className="w-full text-xs">
            <thead className="bg-slate-100 border-b border-slate-200">
              <tr>
                <th className="py-2.5 px-3 text-start">{t('الرمز', 'ID')}</th>
                <th className="py-2.5 px-3 text-start">{t('اسم العرض', 'Promotion')}</th>
                <th className="py-2.5 px-3 text-start">{t('النوع', 'Type')}</th>
                <th className="py-2.5 px-3 text-start">{t('الفترة', 'Period')}</th>
                <th className="py-2.5 px-3 text-center">{t('الحالة', 'Active')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {db.promotions.map((p) => (
                <tr key={p.id}>
                  <td className="py-2.5 px-3 font-mono-num font-bold">{p.id}</td>
                  <td className="py-2.5 px-3 font-semibold">{p[isAr ? 'nameAr' : 'nameEn']}</td>
                  <td className="py-2.5 px-3">{p.type}</td>
                  <td className="py-2.5 px-3 font-mono-num">{p.fromDate} → {p.toDate}</td>
                  <td className="py-2.5 px-3 text-center">{p.isActive ? t('فعال', 'Active') : t('موقف', 'Inactive')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'cards' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <table className="w-full text-xs">
            <thead className="bg-slate-100 border-b border-slate-200">
              <tr>
                <th className="py-2.5 px-3 text-start">{t('رقم البطاقة', 'Card No')}</th>
                <th className="py-2.5 px-3 text-start">{t('الاسم', 'Name')}</th>
                <th className="py-2.5 px-3 text-end">{t('نسبة الخصم %', 'Discount %')}</th>
                <th className="py-2.5 px-3 text-start">{t('الصلاحية', 'Validity')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {db.discountCards.map((dc) => (
                <tr key={dc.cardNo}>
                  <td className="py-2.5 px-3 font-mono-num font-bold">{dc.cardNo}</td>
                  <td className="py-2.5 px-3 font-semibold">{dc.nameAr}</td>
                  <td className="py-2.5 px-3 text-end font-mono-num font-bold text-emerald-700">{dc.discountPct}%</td>
                  <td className="py-2.5 px-3 font-mono-num">{dc.fromDate} → {dc.toDate}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};

/* ==================== ERPACC: الدليل المحاسبي والحسابات الوسيطة ==================== */
export const ErpAccountsScreen: React.FC = () => {
  const { db, t, language } = usePos();
  const isAr = language === 'ar';

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex items-center gap-2">
        <Layers className="w-5 h-5 text-blue-700" />
        <div>
          <h2 className="font-display font-bold text-base text-slate-900">
            {t('الدليل المحاسبي والحسابات الوسيطة والعملات (ERPACC)', 'Chart of Accounts, Intermediates & Currencies (ERPACC)')}
          </h2>
          <p className="text-xs text-slate-500">
            {t('مراجعة حسابات الأونكس ERP المربوطة بعمليات نقاط البيع والصناديق وأسعار الصرف', 'Review Onyx ERP GL accounts, intermediate clearing accounts, cashboxes, and POS currency rates')}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-4 py-2.5 bg-slate-100 border-b border-slate-200 text-xs font-bold">
            {t('الحسابات الوسيطة لنقاط البيع (GENI003)', 'POS Intermediate Accounts (GENI003)')}
          </div>
          <div className="p-3 space-y-1.5 text-xs">
            {Object.entries(db.intermediateAccounts).map(([k, code]) => {
              const acct = db.accounts.find((a) => a.code === code);
              return (
                <div key={k} className="flex justify-between p-2 bg-slate-50 rounded border border-slate-200">
                  <span className="text-slate-700">{acct ? acct[isAr ? 'nameAr' : 'nameEn'] : k}</span>
                  <span className="font-mono-num font-bold text-blue-700">{code}</span>
                </div>
              );
            })}
          </div>
        </div>

        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-2.5 bg-slate-100 border-b border-slate-200 text-xs font-bold">
              {t('العملات وأسعار الصرف لنقاط البيع (GENS004)', 'Currencies & POS Exchange Rates (GENS004)')}
            </div>
            <table className="w-full text-xs">
              <thead className="bg-slate-50 border-b border-slate-200">
                <tr>
                  <th className="py-2 px-3 text-start">{t('الرمز', 'Code')}</th>
                  <th className="py-2 px-3 text-start">{t('العملة', 'Currency')}</th>
                  <th className="py-2 px-3 text-end">{t('سعر الصرف العام', 'General Rate')}</th>
                  <th className="py-2 px-3 text-end">{t('سعر الصرف لنقاط البيع', 'POS Rate')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {db.currencies.map((c) => (
                  <tr key={c.code}>
                    <td className="py-2 px-3 font-mono-num font-bold">{c.code}</td>
                    <td className="py-2 px-3">{c[isAr ? 'nameAr' : 'nameEn']}</td>
                    <td className="py-2 px-3 text-end font-mono-num">{c.exchangeRate}</td>
                    <td className="py-2 px-3 text-end font-mono-num font-bold text-blue-700">{c.posExchangeRate}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-2.5 bg-slate-100 border-b border-slate-200 text-xs font-bold">
              {t('دليل الحسابات (GENI001)', 'Chart of Accounts (GENI001)')}
            </div>
            <div className="max-h-64 overflow-y-auto divide-y divide-slate-100 text-xs">
              {db.accounts.map((a) => (
                <div key={a.code} className="px-3 py-2 flex justify-between">
                  <span className="font-mono-num font-bold text-slate-700">{a.code}</span>
                  <span className="flex-1 mx-3">{a[isAr ? 'nameAr' : 'nameEn']}</span>
                  <span className="text-slate-500">{a.nature}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

/* ==================== POSR001: تقارير الرقابة (الحذف والمعلقة) ==================== */
export const AuditReportsScreen: React.FC = () => {
  const { db, t } = usePos();
  const [filterType, setFilterType] = useState<string>('ALL');

  const logs = db.auditLogs.filter((l) => filterType === 'ALL' || l.type === filterType);

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <ShieldAlert className="w-5 h-5 text-rose-700" />
          <div>
            <h2 className="font-display font-bold text-base text-slate-900">
              {t('تقارير الرقابة والتدقيق (POSR001)', 'Audit & Control Reports (POSR001)')}
            </h2>
            <p className="text-xs text-slate-500">
              {t('رقابة الأصناف المحذوفة (F3)، الفواتير المعلقة والملغاة، تعديلات الأسعار، والنسخ الاحتياطي', 'Audit deleted lines, cancelled suspended invoices, price overrides, and system events')}
            </p>
          </div>
        </div>
        <select
          value={filterType}
          onChange={(e) => setFilterType(e.target.value)}
          className="px-3 py-2 text-xs border border-slate-300 rounded-lg"
        >
          <option value="ALL">{t('كل أحداث الرقابة', 'All Audit Events')}</option>
          <option value="deleted_item">{t('الأصناف المحذوفة (F3)', 'Deleted Items')}</option>
          <option value="suspended_action">{t('الفواتير المعلقة والملغاة', 'Suspended Invoices')}</option>
          <option value="price_override">{t('تعديلات الأسعار', 'Price Overrides')}</option>
          <option value="sync">{t('المزامنة', 'Branch Sync')}</option>
          <option value="backup">{t('النسخ الاحتياطي', 'Backups')}</option>
        </select>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <table className="w-full text-xs">
          <thead className="bg-slate-100 border-b border-slate-200">
            <tr>
              <th className="py-2.5 px-3 text-start">{t('الوقت', 'Timestamp')}</th>
              <th className="py-2.5 px-3 text-start">{t('النوع', 'Type')}</th>
              <th className="py-2.5 px-3 text-start">{t('المستخدم', 'User')}</th>
              <th className="py-2.5 px-3 text-start">{t('النقطة', 'Machine')}</th>
              <th className="py-2.5 px-3 text-start">{t('التفاصيل', 'Details')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {logs.length === 0 ? (
              <tr>
                <td colSpan={5} className="py-8 text-center text-slate-400">
                  {t('لا توجد سجلات رقابة مطابقة', 'No matching audit events')}
                </td>
              </tr>
            ) : (
              logs.map((l) => (
                <tr key={l.id} className="hover:bg-slate-50">
                  <td className="py-2.5 px-3 font-mono-num">{l.timestamp.slice(0, 19).replace('T', ' ')}</td>
                  <td className="py-2.5 px-3 font-semibold">{l.type}</td>
                  <td className="py-2.5 px-3">{l.userName}</td>
                  <td className="py-2.5 px-3 font-mono-num">{l.machineId}</td>
                  <td className="py-2.5 px-3">{l.details}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
