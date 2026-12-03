import React, { useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  BarChart3,
  Calendar,
  Download,
  FileText,
  Package,
  PieChart as PieChartIcon,
  Printer,
  Receipt,
  TrendingUp,
  Users,
} from 'lucide-react';
import { usePos } from '../../context/PosContext';
import {
  computeSalesDashboardAnalytics,
  computeSalesRevenueReport,
  getPeriodDateRange,
  type DashboardPeriodKey,
} from '../../core/posEngine';

const CHART_COLORS = [
  '#1d4ed8', // blue-700
  '#059669', // emerald-600
  '#d97706', // amber-600
  '#7c3aed', // violet-600
  '#e11d48', // rose-600
  '#0891b2', // cyan-600
  '#475569', // slate-600
];

export const SalesAnalyticsDashboard: React.FC<{ compactHeader?: boolean }> = ({
  compactHeader = false,
}) => {
  const { db, t, language, currentBranch, currentUser } = usePos();
  const isAr = language === 'ar';

  // Anchor default reference date to the latest invoice date or today so period analytics always show active period cleanly
  const latestInvoiceDate = useMemo(() => {
    const dates = db.invoices.map((i) => i.date).filter(Boolean).sort();
    return dates[dates.length - 1] || new Date().toISOString().slice(0, 10);
  }, [db.invoices]);

  const [period, setPeriod] = useState<DashboardPeriodKey | 'custom'>('month');
  const [customRange, setCustomRange] = useState<{ fromDate: string; toDate: string }>(() =>
    getPeriodDateRange('month', latestInvoiceDate)
  );
  const [itemMetric, setItemMetric] = useState<'revenue' | 'qty'>('revenue');
  const [salesChartKind, setSalesChartKind] = useState<'area' | 'bar'>('bar');

  const activeRange = useMemo(() => {
    if (period === 'custom') return customRange;
    return getPeriodDateRange(period, latestInvoiceDate);
  }, [customRange, latestInvoiceDate, period]);

  const analytics = useMemo(
    () =>
      computeSalesDashboardAnalytics({
        invoices: db.invoices,
        returns: db.returns,
        customers: db.customers,
        fromDate: activeRange.fromDate,
        toDate: activeRange.toDate,
        isAr,
      }),
    [activeRange.fromDate, activeRange.toDate, db.customers, db.invoices, db.returns, isAr]
  );

  const revenueReport = useMemo(
    () =>
      computeSalesRevenueReport({
        invoices: db.invoices,
        returns: db.returns,
        expenseVouchers: db.expenseVouchers,
        fromDate: activeRange.fromDate,
        toDate: activeRange.toDate,
      }),
    [activeRange.fromDate, activeRange.toDate, db.expenseVouchers, db.invoices, db.returns]
  );

  const currencyCode = db.variables.defaultCurrencyCode || 'YER';
  const topItemsData = useMemo(
    () => (itemMetric === 'revenue' ? analytics.topItemsByRevenue : analytics.topItemsByQty).slice(0, 7),
    [analytics.topItemsByQty, analytics.topItemsByRevenue, itemMetric]
  );
  const customerChartData = useMemo(() => analytics.salesByCustomer.slice(0, 7), [analytics.salesByCustomer]);

  const handleSelectPeriod = (next: DashboardPeriodKey) => {
    setPeriod(next);
    setCustomRange(getPeriodDateRange(next, latestInvoiceDate));
  };

  const handleExportRevenueCsv = () => {
    const rows: (string | number)[][] = [
      ['Date', 'Invoices', 'Gross Sales', 'Discounts', 'VAT', 'Returns', 'Net Revenue'],
      ...revenueReport.dailyRows.map((r) => [
        r.date,
        r.invoiceCount,
        r.grossSales.toFixed(2),
        r.discounts.toFixed(2),
        r.vat.toFixed(2),
        r.returns.toFixed(2),
        r.netRevenue.toFixed(2),
      ]),
      [
        'TOTAL',
        revenueReport.invoiceCount,
        revenueReport.grossSales.toFixed(2),
        revenueReport.totalDiscounts.toFixed(2),
        revenueReport.vatTotal.toFixed(2),
        revenueReport.totalReturns.toFixed(2),
        revenueReport.netRevenueInclVat.toFixed(2),
      ],
    ];
    const csv = rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `sales-revenue-${activeRange.fromDate}-to-${activeRange.toDate}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4">
      {/* Formal Printable Header (shown when printing A4 report) */}
      <div className="hidden print:block bg-white border-b-2 border-slate-800 pb-3 mb-4">
        <div className="flex items-start justify-between">
          <div className="flex items-center gap-3">
            {db.companyLogoUrl && (
              <img
                src={db.companyLogoUrl}
                alt={isAr ? db.companyNameAr : db.companyNameEn}
                className="w-14 h-14 object-contain rounded border border-slate-200 p-1 bg-white"
              />
            )}
            <div>
              <h1 className="text-lg font-bold text-slate-900">
                {isAr ? db.companyNameAr : db.companyNameEn}
              </h1>
              {(isAr ? db.companyTaglineAr : db.companyTaglineEn) && (
                <div className="text-xs text-slate-600">
                  {isAr ? db.companyTaglineAr : db.companyTaglineEn}
                </div>
              )}
              <div className="text-xs text-slate-600">{currentBranch?.[isAr ? 'nameAr' : 'nameEn']}</div>
              {db.companyTaxNumber && (
                <div className="text-[11px] font-mono-num text-slate-500">
                  {t('الرقم الضريبي:', 'Tax No:')} {db.companyTaxNumber}
                </div>
              )}
            </div>
          </div>
          <div className="text-end">
            <div className="text-base font-bold text-slate-900">
              {t('تقرير إيرادات المبيعات والأرباح', 'Sales Revenue & Profit Report')}
            </div>
            <div className="text-xs font-mono-num text-slate-700">
              {t('الفترة:', 'Period:')} {activeRange.fromDate} → {activeRange.toDate}
            </div>
            <div className="text-[11px] text-slate-500">
              {t('طُبع بواسطة:', 'Printed by:')} {currentUser?.nameAr || 'Admin'} · {new Date().toISOString().slice(0, 16).replace('T', ' ')}
            </div>
          </div>
        </div>
      </div>

      {/* Header & Period Filter Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3 print:hidden">
        <div className="flex items-center gap-2.5">
          <BarChart3 className="w-5 h-5 text-blue-700" />
          <div>
            <h2 className="font-display font-bold text-base text-slate-900">
              {compactHeader
                ? t('لوحة تحليل مبيعات الفترة الحالية', 'Current Period Sales Analytics Dashboard')
                : t('لوحة تحكم ومخططات المبيعات (POSR002)', 'Sales Analytics & Charts Dashboard (POSR002)')}
            </h2>
            <p className="text-xs text-slate-500">
              {t('الفترة المعروضة:', 'Period:')}{' '}
              <span dir="ltr" className="inline-block font-mono-num font-semibold text-slate-700">
                {activeRange.fromDate} → {activeRange.toDate}
              </span>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          {(
            [
              { id: 'today', label: t('اليوم', 'Today') },
              { id: 'week', label: t('آخر 7 أيام', 'Last 7 Days') },
              { id: 'month', label: t('الشهر الحالي', 'This Month') },
              { id: 'year', label: t('السنة الحالية', 'This Year') },
            ] as Array<{ id: DashboardPeriodKey; label: string }>
          ).map((btn) => (
            <button
              key={btn.id}
              type="button"
              onClick={() => handleSelectPeriod(btn.id)}
              className={`px-3 py-1.5 rounded-lg font-semibold transition-colors ${
                period === btn.id
                  ? 'bg-blue-700 text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              {btn.label}
            </button>
          ))}

          <div className="flex items-center gap-1.5 border border-slate-200 rounded-lg px-2 py-1 bg-slate-50">
            <Calendar className="w-3.5 h-3.5 text-slate-500" />
            <input
              type="date"
              aria-label={t('من تاريخ', 'From date')}
              value={activeRange.fromDate}
              onChange={(e) => {
                setPeriod('custom');
                setCustomRange((prev) => ({ ...prev, fromDate: e.target.value }));
              }}
              className="bg-transparent text-xs font-mono-num outline-none"
            />
            <span className="text-slate-400">—</span>
            <input
              type="date"
              aria-label={t('إلى تاريخ', 'To date')}
              value={activeRange.toDate}
              onChange={(e) => {
                setPeriod('custom');
                setCustomRange((prev) => ({ ...prev, toDate: e.target.value }));
              }}
              className="bg-transparent text-xs font-mono-num outline-none"
            />
          </div>

          <button
            type="button"
            onClick={handleExportRevenueCsv}
            className="px-3 py-1.5 bg-slate-800 hover:bg-slate-900 text-white rounded-lg font-semibold flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" />
            <span>CSV</span>
          </button>

          <button
            type="button"
            onClick={() => window.print()}
            className="px-3 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white rounded-lg font-semibold flex items-center gap-1.5"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>{t('طباعة تقرير الإيرادات', 'Print Revenue Report')}</span>
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>{t('إجمالي مبيعات الفترة', 'Period Total Sales')}</span>
            <TrendingUp className="w-4 h-4 text-blue-700" />
          </div>
          <div className="text-2xl font-bold text-slate-900 mt-1">
            <span className="font-mono-num">{analytics.totalSales.toFixed(2)}</span>{' '}
            <span className="text-xs font-normal text-slate-500">{currencyCode}</span>
          </div>
          {analytics.totalReturns > 0 && (
            <div className="text-[11px] text-rose-700 mt-1">
              {t('صافي بعد المرتجعات:', 'Net after returns:')}{' '}
              <span className="font-mono-num font-bold">{analytics.netSales.toFixed(2)}</span>
            </div>
          )}
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>{t('عدد الفواتير المعتمدة', 'Paid Invoices Count')}</span>
            <Receipt className="w-4 h-4 text-emerald-700" />
          </div>
          <div className="text-2xl font-bold font-mono-num text-blue-700 mt-1">
            {analytics.invoiceCount}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>{t('متوسط قيمة الفاتورة', 'Average Invoice Value')}</span>
            <BarChart3 className="w-4 h-4 text-amber-600" />
          </div>
          <div className="text-2xl font-bold text-emerald-700 mt-1">
            <span className="font-mono-num">{analytics.averageInvoiceValue.toFixed(2)}</span>{' '}
            <span className="text-xs font-normal text-slate-500">{currencyCode}</span>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>{t('إجمالي الكميات المباعة', 'Total Units Sold')}</span>
            <Package className="w-4 h-4 text-violet-700" />
          </div>
          <div className="text-2xl font-bold font-mono-num text-slate-900 mt-1">
            {analytics.totalQtySold}
          </div>
        </div>
      </div>

      {/* Chart 1: Total Period Sales Trend / Daily Breakdown */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-display font-bold text-sm text-slate-900">
              {t('إجمالي المبيعات خلال الفترة الحالية', 'Total Sales Over Current Period')}
            </h3>
            <p className="text-xs text-slate-500">
              {t('تطور المبيعات اليومية وصافي المبيعات مقارنة بالمرتجعات', 'Daily sales & net revenue across selected dates')}
            </p>
          </div>
          <div className="flex items-center gap-1.5 text-xs">
            <button
              type="button"
              onClick={() => setSalesChartKind('bar')}
              className={`px-2.5 py-1 rounded-lg font-medium ${
                salesChartKind === 'bar' ? 'bg-blue-700 text-white' : 'bg-slate-100 text-slate-700'
              }`}
            >
              {t('أعمدة يومية', 'Daily Bars')}
            </button>
            <button
              type="button"
              onClick={() => setSalesChartKind('area')}
              className={`px-2.5 py-1 rounded-lg font-medium ${
                salesChartKind === 'area' ? 'bg-blue-700 text-white' : 'bg-slate-100 text-slate-700'
              }`}
            >
              {t('منحنى مساحي', 'Area Trend')}
            </button>
          </div>
        </div>

        {analytics.dailySales.length === 0 ? (
          <div className="h-52 flex items-center justify-center text-xs text-slate-400 border border-dashed border-slate-200 rounded-lg">
            {t('لا توجد مبيعات مسجلة في الفترة المحددة', 'No sales recorded in the selected date range')}
          </div>
        ) : (
          <div dir="ltr" className="w-full h-52">
            <ResponsiveContainer width="100%" height="100%">
              {salesChartKind === 'bar' ? (
                <BarChart data={analytics.dailySales} margin={{ top: 10, right: 20, left: 10, bottom: 5 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#475569' }} />
                  <YAxis tick={{ fontSize: 11, fill: '#475569' }} />
                  <Tooltip
                    content={({ active, payload }) => {
                      if (!active || !payload?.length) return null;
                      const d = payload[0].payload;
                      return (
                        <div
                          dir={isAr ? 'rtl' : 'ltr'}
                          className="bg-white border border-slate-200 rounded-lg shadow-lg px-3 py-2 text-xs space-y-1"
                        >
                          <div className="font-mono-num font-bold text-slate-900">{d.date}</div>
                          <div className="text-blue-700">
                            {t('إجمالي المبيعات:', 'Gross Sales:')}{' '}
                            <span className="font-mono-num font-bold">{d.sales.toFixed(2)} {currencyCode}</span>
                          </div>
                          {d.returns > 0 && (
                            <div className="text-rose-700">
                              {t('المرتجعات:', 'Returns:')}{' '}
                              <span className="font-mono-num font-bold">{d.returns.toFixed(2)} {currencyCode}</span>
                            </div>
                          )}
                          <div className="text-slate-600">
                            {t('عدد الفواتير:', 'Invoices:')}{' '}
                            <span className="font-mono-num font-bold">{d.invoiceCount}</span>
                          </div>
                        </div>
                      );
                    }}
                  />
                  <Bar
                    dataKey="sales"
                    name={t('إجمالي المبيعات', 'Total Sales')}
                    fill="#1d4ed8"
                    radius={[6, 6, 0, 0]}
                    maxBarSize={56}
                  />
                  {analytics.totalReturns > 0 && (
                    <Bar
                      dataKey="returns"
                      name={t('المرتجعات', 'Returns')}
                      fill="#e11d48"
                      radius={[6, 6, 0, 0]}
                      maxBarSize={56}
                    />
                  )}
                </BarChart>
              ) : (
                <AreaChart data={analytics.dailySales} margin={{ top: 10, right: 20, left: 10, bottom: 5 }}>
                  <defs>
                    <linearGradient id="salesFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#1d4ed8" stopOpacity={0.28} />
                      <stop offset="95%" stopColor="#1d4ed8" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#475569' }} />
                  <YAxis tick={{ fontSize: 11, fill: '#475569' }} />
                  <Tooltip
                    content={({ active, payload }) => {
                      if (!active || !payload?.length) return null;
                      const d = payload[0].payload;
                      return (
                        <div
                          dir={isAr ? 'rtl' : 'ltr'}
                          className="bg-white border border-slate-200 rounded-lg shadow-lg px-3 py-2 text-xs space-y-1"
                        >
                          <div className="font-mono-num font-bold text-slate-900">{d.date}</div>
                          <div className="text-blue-700">
                            {t('إجمالي المبيعات:', 'Total Sales:')}{' '}
                            <span className="font-mono-num font-bold">{d.sales.toFixed(2)} {currencyCode}</span>
                          </div>
                          <div className="text-slate-600">
                            {t('عدد الفواتير:', 'Invoices:')}{' '}
                            <span className="font-mono-num font-bold">{d.invoiceCount}</span>
                          </div>
                        </div>
                      );
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="sales"
                    stroke="#1d4ed8"
                    strokeWidth={2.5}
                    fillOpacity={1}
                    fill="url(#salesFill)"
                    dot={{ r: 5, fill: '#1d4ed8', strokeWidth: 2, stroke: '#ffffff' }}
                  />
                </AreaChart>
              )}
            </ResponsiveContainer>
          </div>
        )}
      </div>

      {/* Row 2: Top Selling Items + Sales Distribution by Customer */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Chart 2: Top Selling Items */}
        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Package className="w-4 h-4 text-emerald-700" />
              <div>
                <h3 className="font-display font-bold text-sm text-slate-900">
                  {t('أكثر الأصناف مبيعًا', 'Top Selling Items')}
                </h3>
                <p className="text-xs text-slate-500">
                  {t('ترتيب الأصناف الأكثر مبيعاً في الفترة الحالية', 'Best performing items in current period')}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1.5 text-xs">
              <button
                type="button"
                onClick={() => setItemMetric('revenue')}
                className={`px-2.5 py-1 rounded-lg font-medium ${
                  itemMetric === 'revenue' ? 'bg-emerald-700 text-white' : 'bg-slate-100 text-slate-700'
                }`}
              >
                {t('حسب القيمة', 'By Revenue')}
              </button>
              <button
                type="button"
                onClick={() => setItemMetric('qty')}
                className={`px-2.5 py-1 rounded-lg font-medium ${
                  itemMetric === 'qty' ? 'bg-emerald-700 text-white' : 'bg-slate-100 text-slate-700'
                }`}
              >
                {t('حسب الكمية', 'By Quantity')}
              </button>
            </div>
          </div>

          {topItemsData.length === 0 ? (
            <div className="h-56 flex items-center justify-center text-xs text-slate-400 border border-dashed border-slate-200 rounded-lg">
              {t('لا توجد بيانات أصناف في الفترة المحددة', 'No item sales data for this period')}
            </div>
          ) : (
            <div dir="ltr" className="w-full h-56">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={topItemsData}
                  layout="vertical"
                  margin={{ top: 5, right: 20, left: 10, bottom: 5 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" horizontal={false} />
                  <XAxis type="number" tick={{ fontSize: 11, fill: '#475569' }} />
                  <YAxis
                    type="category"
                    dataKey="itemName"
                    width={165}
                    tick={{ fontSize: 11, fill: '#0f172a' }}
                    tickFormatter={(val: string) => (val.length > 26 ? `${val.slice(0, 25)}…` : val)}
                  />
                  <Tooltip
                    content={({ active, payload }) => {
                      if (!active || !payload?.length) return null;
                      const it = payload[0].payload;
                      return (
                        <div
                          dir={isAr ? 'rtl' : 'ltr'}
                          className="bg-white border border-slate-200 rounded-lg shadow-lg px-3 py-2 text-xs space-y-1"
                        >
                          <div className="font-bold text-slate-900">{it.itemName}</div>
                          <div className="text-emerald-700">
                            {t('قيمة المبيعات:', 'Revenue:')}{' '}
                            <span className="font-mono-num font-bold">{it.revenue.toFixed(2)} {currencyCode}</span>
                          </div>
                          <div className="text-blue-700">
                            {t('الكمية المباعة:', 'Qty Sold:')}{' '}
                            <span className="font-mono-num font-bold">{it.qty}</span>
                          </div>
                          <div className="text-slate-600">
                            {t('عدد الفواتير:', 'Invoices:')}{' '}
                            <span className="font-mono-num font-bold">{it.invoiceCount}</span>
                          </div>
                        </div>
                      );
                    }}
                  />
                  <Bar
                    dataKey={itemMetric}
                    radius={[0, 6, 6, 0]}
                    maxBarSize={28}
                  >
                    {topItemsData.map((entry, idx) => (
                      <Cell key={entry.itemId} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {/* Chart 3: Sales Distribution by Customer */}
        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Users className="w-4 h-4 text-blue-700" />
              <div>
                <h3 className="font-display font-bold text-sm text-slate-900">
                  {t('توزيع المبيعات حسب العميل', 'Sales Distribution by Customer')}
                </h3>
                <p className="text-xs text-slate-500">
                  {t('حصة كل عميل من إجمالي مبيعات الفترة الحالية', 'Share of total sales per customer')}
                </p>
              </div>
            </div>
            <PieChartIcon className="w-4 h-4 text-slate-400" />
          </div>

          {customerChartData.length === 0 ? (
            <div className="h-56 flex items-center justify-center text-xs text-slate-400 border border-dashed border-slate-200 rounded-lg">
              {t('لا توجد مبيعات عملاء في الفترة المحددة', 'No customer sales data for this period')}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-center">
              <div dir="ltr" className="sm:col-span-6 h-56">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={customerChartData}
                      dataKey="revenue"
                      nameKey="customerName"
                      cx="50%"
                      cy="50%"
                      innerRadius={48}
                      outerRadius={80}
                      paddingAngle={3}
                    >
                      {customerChartData.map((entry, idx) => (
                        <Cell key={entry.customerId} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip
                      content={({ active, payload }) => {
                        if (!active || !payload?.length) return null;
                        const c = payload[0].payload;
                        return (
                          <div
                            dir={isAr ? 'rtl' : 'ltr'}
                            className="bg-white border border-slate-200 rounded-lg shadow-lg px-3 py-2 text-xs space-y-1"
                          >
                            <div className="font-bold text-slate-900">{c.customerName}</div>
                            <div className="text-blue-700">
                              {t('المبلغ:', 'Sales:')}{' '}
                              <span className="font-mono-num font-bold">{c.revenue.toFixed(2)} {currencyCode}</span>
                            </div>
                            <div className="text-emerald-700">
                              {t('النسبة:', 'Share:')}{' '}
                              <span className="font-mono-num font-bold">{c.sharePct.toFixed(1)}%</span>
                            </div>
                            <div className="text-slate-600">
                              {t('الفواتير:', 'Invoices:')}{' '}
                              <span className="font-mono-num font-bold">{c.invoiceCount}</span>
                            </div>
                          </div>
                        );
                      }}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>

              <div className="sm:col-span-6 space-y-2 max-h-64 overflow-y-auto pe-1">
                {customerChartData.map((cust, idx) => (
                  <div
                    key={cust.customerId}
                    className="p-2 rounded-lg border border-slate-100 bg-slate-50 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: CHART_COLORS[idx % CHART_COLORS.length] }}
                      />
                      <div className="min-w-0">
                        <div className="font-semibold text-slate-900 truncate">{cust.customerName}</div>
                        <div className="text-[11px] text-slate-500">
                          <span className="font-mono-num">{cust.invoiceCount}</span> {t('فاتورة', 'inv')}
                        </div>
                      </div>
                    </div>
                    <div className="text-end shrink-0">
                      <div className="font-mono-num font-bold text-slate-900">{cust.revenue.toFixed(2)}</div>
                      <div className="font-mono-num text-[11px] font-semibold text-blue-700">
                        {cust.sharePct.toFixed(1)}%
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Printable Detailed Sales Revenue & Profit Report Section */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2.5">
          <div className="flex items-center gap-2">
            <FileText className="w-4 h-4 text-blue-700" />
            <div>
              <h3 className="font-display font-bold text-sm text-slate-900">
                {t('تقرير إيرادات المبيعات وصافي الدخل التفصيلي', 'Detailed Sales Revenue & Net Income Report')}
              </h3>
              <p className="text-xs text-slate-500">
                {t('بيان الإيرادات حسب وسيلة الدفع وتكلفة المبيعات والمخروجات للفترة المحددة', 'Revenue by payment tender, COGS, expenses, and net profit for selected period')}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => window.print()}
            className="px-3 py-1.5 bg-blue-700 hover:bg-blue-800 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 print:hidden"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>{t('طباعة التقرير', 'Print Report')}</span>
          </button>
        </div>

        {/* Summary Statement Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-2.5 text-xs">
          <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
            <div className="text-slate-500">{t('إجمالي قبل الخصم', 'Gross Sales')}</div>
            <div className="font-mono-num font-bold text-slate-900 mt-0.5">{revenueReport.grossSales.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</div>
          </div>
          <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
            <div className="text-slate-500">{t('الخصومات', 'Discounts')}</div>
            <div className="font-mono-num font-bold text-amber-700 mt-0.5">{revenueReport.totalDiscounts.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</div>
          </div>
          <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
            <div className="text-slate-500">{t('المرتجعات', 'Returns')}</div>
            <div className="font-mono-num font-bold text-rose-700 mt-0.5">{revenueReport.totalReturns.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</div>
          </div>
          <div className="p-2.5 rounded-lg bg-blue-50 border border-blue-200">
            <div className="text-blue-800">{t('صافي إيراد المبيعات', 'Net Sales Revenue')}</div>
            <div className="font-mono-num font-bold text-blue-900 mt-0.5">{revenueReport.netRevenueInclVat.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</div>
          </div>
          <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
            <div className="text-slate-500">{t('التكلفة والمخروجات', 'COGS + Expenses')}</div>
            <div className="font-mono-num font-bold text-slate-900 mt-0.5">{(revenueReport.cogsTotal + revenueReport.expensesTotal).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</div>
          </div>
          <div className={`p-2.5 rounded-lg border ${revenueReport.netProfit >= 0 ? 'bg-emerald-50 border-emerald-200' : 'bg-rose-50 border-rose-200'}`}>
            <div className={revenueReport.netProfit >= 0 ? 'text-emerald-800' : 'text-rose-800'}>{t('صافي الربح', 'Net Profit')}</div>
            <div className={`font-mono-num font-bold mt-0.5 ${revenueReport.netProfit >= 0 ? 'text-emerald-900' : 'text-rose-900'}`}>
              {revenueReport.netProfit.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </div>
          </div>
        </div>

        {/* Tender & Expense Breakdown */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 text-xs">
          <div className="px-3 py-2 rounded-lg border border-slate-200 flex justify-between">
            <span className="text-slate-600">{t('مبيعات نقدية:', 'Cash:')}</span>
            <span className="font-mono-num font-bold text-emerald-700">{revenueReport.cashRevenue.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
          </div>
          <div className="px-3 py-2 rounded-lg border border-slate-200 flex justify-between">
            <span className="text-slate-600">{t('مبيعات شبكة:', 'Card:')}</span>
            <span className="font-mono-num font-bold text-blue-700">{revenueReport.cardRevenue.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
          </div>
          <div className="px-3 py-2 rounded-lg border border-slate-200 flex justify-between">
            <span className="text-slate-600">{t('مبيعات آجلة:', 'Credit:')}</span>
            <span className="font-mono-num font-bold text-amber-700">{revenueReport.creditRevenue.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
          </div>
          <div className="px-3 py-2 rounded-lg border border-slate-200 flex justify-between">
            <span className="text-slate-600">{t('الضريبة:', 'VAT:')}</span>
            <span className="font-mono-num font-bold">{revenueReport.vatTotal.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
          </div>
          <div className="px-3 py-2 rounded-lg border border-slate-200 flex justify-between">
            <span className="text-slate-600">{t('المخروجات:', 'Expenses:')}</span>
            <span className="font-mono-num font-bold text-rose-700">{revenueReport.expensesTotal.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
          </div>
        </div>

        {/* Daily Sales Revenue Table */}
        <div className="overflow-x-auto border border-slate-200 rounded-lg">
          <table className="w-full text-xs">
            <thead className="bg-slate-100 border-b border-slate-200">
              <tr>
                <th className="py-2 px-3 text-start">{t('التاريخ', 'Date')}</th>
                <th className="py-2 px-3 text-end">{t('عدد الفواتير', 'Invoices')}</th>
                <th className="py-2 px-3 text-end">{t('إجمالي المبيعات', 'Gross Sales')}</th>
                <th className="py-2 px-3 text-end">{t('الخصومات', 'Discounts')}</th>
                <th className="py-2 px-3 text-end">{t('الضريبة', 'VAT')}</th>
                <th className="py-2 px-3 text-end">{t('المرتجعات', 'Returns')}</th>
                <th className="py-2 px-3 text-end">{t('صافي الإيراد', 'Net Revenue')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {revenueReport.dailyRows.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-6 text-center text-slate-400">
                    {t('لا توجد حركة مبيعات في الفترة المحددة', 'No sales activity for this period')}
                  </td>
                </tr>
              ) : (
                <>
                  {revenueReport.dailyRows.map((row) => (
                    <tr key={row.date} className="hover:bg-slate-50">
                      <td className="py-2 px-3 font-mono-num font-semibold">{row.date}</td>
                      <td className="py-2 px-3 text-end font-mono-num">{row.invoiceCount}</td>
                      <td className="py-2 px-3 text-end font-mono-num">{row.grossSales.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                      <td className="py-2 px-3 text-end font-mono-num text-amber-700">{row.discounts.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                      <td className="py-2 px-3 text-end font-mono-num">{row.vat.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                      <td className="py-2 px-3 text-end font-mono-num text-rose-700">{row.returns.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                      <td className="py-2 px-3 text-end font-mono-num font-bold text-slate-900">{row.netRevenue.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                    </tr>
                  ))}
                  <tr className="bg-slate-100 font-bold border-t-2 border-slate-300">
                    <td className="py-2 px-3">{t('الإجمالي', 'TOTAL')}</td>
                    <td className="py-2 px-3 text-end font-mono-num">{revenueReport.invoiceCount}</td>
                    <td className="py-2 px-3 text-end font-mono-num">{revenueReport.grossSales.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                    <td className="py-2 px-3 text-end font-mono-num text-amber-800">{revenueReport.totalDiscounts.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                    <td className="py-2 px-3 text-end font-mono-num">{revenueReport.vatTotal.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                    <td className="py-2 px-3 text-end font-mono-num text-rose-800">{revenueReport.totalReturns.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                    <td className="py-2 px-3 text-end font-mono-num text-blue-900">{revenueReport.netRevenueInclVat.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} {currencyCode}</td>
                  </tr>
                </>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
