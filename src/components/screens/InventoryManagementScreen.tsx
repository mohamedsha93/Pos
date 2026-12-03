import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpDown,
  Boxes,
  CheckCircle2,
  History,
  PackagePlus,
  Percent,
  Save,
  Search,
  SlidersHorizontal,
  TrendingUp,
  Warehouse as WarehouseIcon,
  X,
} from 'lucide-react';
import { usePos } from '../../context/PosContext';
import {
  applyBulkCostPercentageUpdate,
  applyInventoryItemUpdate,
  evaluateInventoryAlerts,
  getItemReorderLevel,
  getItemStockStatus,
  getItemTotalStock,
  round2,
  round3,
  type InventoryStockStatus,
} from '../../core/posEngine';
import type { Item } from '../../types/pos';

type StatusFilter = 'all' | 'alerts' | InventoryStockStatus;

export const InventoryManagementScreen: React.FC = () => {
  const { db, t, language, updateDb, showToast, currentUser } = usePos();
  const isAr = language === 'ar';

  const [activeTab, setActiveTab] = useState<'monitoring' | 'history'>('monitoring');
  const [searchQuery, setSearchQuery] = useState('');
  const [warehouseFilter, setWarehouseFilter] = useState<string>('ALL');
  const [groupFilter, setGroupFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');

  // Inline edits per item: itemId -> { cost, reorderLevel }
  const [rowDrafts, setRowDrafts] = useState<Record<string, { cost?: string; reorderLevel?: string }>>({});

  // Bulk Cost Update panel
  const [showBulkPanel, setShowBulkPanel] = useState(false);
  const [bulkScope, setBulkScope] = useState<'filtered' | 'group' | 'all'>('filtered');
  const [bulkGroupId, setBulkGroupId] = useState<string>('ALL');
  const [bulkPct, setBulkPct] = useState<string>('5');
  const [bulkReason, setBulkReason] = useState<string>('');

  // Stock adjustment / replenishment modal
  const [adjustItem, setAdjustItem] = useState<Item | null>(null);
  const [adjustWarehouseId, setAdjustWarehouseId] = useState<string>(db.warehouses[0]?.id || '1');
  const [adjustMode, setAdjustMode] = useState<'add' | 'set'>('add');
  const [adjustQty, setAdjustQty] = useState<string>('50');
  const [adjustCost, setAdjustCost] = useState<string>('');
  const [adjustReason, setAdjustReason] = useState<string>('');

  const groups = useMemo(() => {
    const map = new Map<string, { id: string; nameAr: string; nameEn: string }>();
    for (const it of db.items) {
      if (!map.has(it.groupId)) {
        map.set(it.groupId, { id: it.groupId, nameAr: it.groupNameAr, nameEn: it.groupNameEn });
      }
    }
    return Array.from(map.values());
  }, [db.items]);

  const inventorySummary = useMemo(
    () => evaluateInventoryAlerts(db.items, warehouseFilter),
    [db.items, warehouseFilter]
  );

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return db.items.filter((item) => {
      if (groupFilter !== 'ALL' && item.groupId !== groupFilter) return false;
      const status = getItemStockStatus(item, warehouseFilter);
      if (statusFilter === 'alerts' && status === 'ok') return false;
      if (
        (statusFilter === 'out' || statusFilter === 'reorder' || statusFilter === 'ok') &&
        status !== statusFilter
      ) {
        return false;
      }
      if (!q) return true;
      return (
        item.id.toLowerCase().includes(q) ||
        item.nameAr.includes(searchQuery.trim()) ||
        item.nameEn.toLowerCase().includes(q) ||
        item.units.some((u) => u.barcode.toLowerCase().includes(q))
      );
    });
  }, [db.items, groupFilter, searchQuery, statusFilter, warehouseFilter]);

  const formatQty = (item: Item, qty: number) => {
    const clean = round3(qty);
    if (item.isWeighted) return clean.toFixed(3).replace(/\.?0+$/, (m) => (m.startsWith('.') ? '' : m));
    return Number.isInteger(clean) ? String(clean) : String(clean);
  };

  const getDraftCost = (item: Item) =>
    rowDrafts[item.id]?.cost !== undefined ? rowDrafts[item.id]!.cost! : String(item.cost);

  const getDraftReorder = (item: Item) =>
    rowDrafts[item.id]?.reorderLevel !== undefined
      ? rowDrafts[item.id]!.reorderLevel!
      : String(getItemReorderLevel(item));

  const isRowDirty = (item: Item) => {
    const draft = rowDrafts[item.id];
    if (!draft) return false;
    const costChanged = draft.cost !== undefined && round2(Number(draft.cost)) !== item.cost;
    const reorderChanged =
      draft.reorderLevel !== undefined &&
      round3(Number(draft.reorderLevel)) !== getItemReorderLevel(item);
    return costChanged || reorderChanged;
  };

  const handleRowFieldChange = (
    itemId: string,
    field: 'cost' | 'reorderLevel',
    value: string
  ) => {
    setRowDrafts((prev) => ({
      ...prev,
      [itemId]: {
        ...prev[itemId],
        [field]: value,
      },
    }));
  };

  const handleSaveRow = async (item: Item) => {
    const nextCostRaw = Number(getDraftCost(item));
    const nextReorderRaw = Number(getDraftReorder(item));

    if (Number.isNaN(nextCostRaw) || nextCostRaw < 0) {
      showToast(t('يرجى إدخال تكلفة صالحة غير سالبة', 'Enter a valid non-negative cost'), 'error');
      return;
    }
    if (Number.isNaN(nextReorderRaw) || nextReorderRaw < 0) {
      showToast(t('يرجى إدخال حد طلب صالح غير سالب', 'Enter a valid non-negative reorder level'), 'error');
      return;
    }

    const result = applyInventoryItemUpdate({
      items: db.items,
      itemId: item.id,
      newCost: nextCostRaw,
      newReorderLevel: nextReorderRaw,
      reason: t('تحديث التكلفة وحد الطلب من شاشة إدارة المخزون', 'Updated cost/reorder level in Inventory Management'),
      userId: currentUser?.id || '1',
      userName: currentUser?.nameAr || 'Admin',
    });

    if (result.records.length === 0) {
      setRowDrafts((prev) => {
        const next = { ...prev };
        delete next[item.id];
        return next;
      });
      return;
    }

    await updateDb((prev) => {
      const updated = applyInventoryItemUpdate({
        items: prev.items,
        itemId: item.id,
        newCost: nextCostRaw,
        newReorderLevel: nextReorderRaw,
        reason: t('تحديث التكلفة وحد الطلب من شاشة إدارة المخزون', 'Updated cost/reorder level in Inventory Management'),
        userId: currentUser?.id || '1',
        userName: currentUser?.nameAr || 'Admin',
      });
      return {
        ...prev,
        items: updated.items,
        inventoryAdjustments: [...updated.records, ...(prev.inventoryAdjustments || [])],
      };
    });

    setRowDrafts((prev) => {
      const next = { ...prev };
      delete next[item.id];
      return next;
    });

    showToast(
      t(
        `تم تحديث بيانات الصنف ${item.nameAr} بنجاح`,
        `Updated ${item.nameEn} successfully`
      ),
      'success'
    );
  };

  const handleSaveAllDirtyRows = async () => {
    const dirtyItems = db.items.filter((it) => isRowDirty(it));
    if (dirtyItems.length === 0) return;

    for (const item of dirtyItems) {
      const c = Number(getDraftCost(item));
      const r = Number(getDraftReorder(item));
      if (Number.isNaN(c) || c < 0 || Number.isNaN(r) || r < 0) {
        showToast(
          t(`قيمة غير صالحة للصنف ${item.nameAr}`, `Invalid value for ${item.nameEn}`),
          'error'
        );
        return;
      }
    }

    await updateDb((prev) => {
      let currentItems = prev.items;
      const newRecords = [];
      for (const item of dirtyItems) {
        const res = applyInventoryItemUpdate({
          items: currentItems,
          itemId: item.id,
          newCost: Number(getDraftCost(item)),
          newReorderLevel: Number(getDraftReorder(item)),
          reason: t('حفظ جماعي لتعديلات التكلفة وحد الطلب', 'Batch save of cost & reorder edits'),
          userId: currentUser?.id || '1',
          userName: currentUser?.nameAr || 'Admin',
        });
        currentItems = res.items;
        newRecords.push(...res.records);
      }
      return {
        ...prev,
        items: currentItems,
        inventoryAdjustments: [...newRecords, ...(prev.inventoryAdjustments || [])],
      };
    });

    setRowDrafts({});
    showToast(
      t(`تم حفظ التعديلات لعدد ${dirtyItems.length} صنف`, `Saved changes for ${dirtyItems.length} items`),
      'success'
    );
  };

  const bulkTargetIds = useMemo(() => {
    if (bulkScope === 'all') return db.items.map((i) => i.id);
    if (bulkScope === 'group') {
      return db.items
        .filter((i) => bulkGroupId === 'ALL' || i.groupId === bulkGroupId)
        .map((i) => i.id);
    }
    return filteredItems.map((i) => i.id);
  }, [bulkGroupId, bulkScope, db.items, filteredItems]);

  const handleApplyBulkCost = async (e: React.FormEvent) => {
    e.preventDefault();
    const pct = Number(bulkPct);
    if (Number.isNaN(pct) || pct === 0) {
      showToast(t('أدخل نسبة تعديل غير صفرية (مثلاً 5 أو -5)', 'Enter a non-zero percentage'), 'warning');
      return;
    }
    if (bulkTargetIds.length === 0) {
      showToast(t('لا توجد أصناف مطابقة للنطاق المحدد', 'No matching items in selected scope'), 'warning');
      return;
    }

    await updateDb((prev) => {
      const res = applyBulkCostPercentageUpdate({
        items: prev.items,
        targetItemIds: bulkTargetIds,
        percentageDelta: pct,
        reason: bulkReason,
        userId: currentUser?.id || '1',
        userName: currentUser?.nameAr || 'Admin',
      });
      return {
        ...prev,
        items: res.items,
        inventoryAdjustments: [...res.records, ...(prev.inventoryAdjustments || [])],
      };
    });

    setRowDrafts({});
    showToast(
      t(
        `تم تحديث تكلفة ${bulkTargetIds.length} صنف بنسبة ${pct > 0 ? '+' : ''}${pct}%`,
        `Updated cost for ${bulkTargetIds.length} items by ${pct > 0 ? '+' : ''}${pct}%`
      ),
      'success'
    );
    setShowBulkPanel(false);
    setBulkReason('');
  };

  const openAdjustModal = (item: Item) => {
    const whId = warehouseFilter !== 'ALL' ? warehouseFilter : db.warehouses[0]?.id || '1';
    const currentWhStock = getItemTotalStock(item, whId);
    const reorder = getItemReorderLevel(item);
    const suggestedTopUp = currentWhStock < reorder ? round3(Math.max(10, reorder * 2 - currentWhStock)) : 25;

    setAdjustItem(item);
    setAdjustWarehouseId(whId);
    setAdjustMode('add');
    setAdjustQty(String(suggestedTopUp));
    setAdjustCost(String(item.cost));
    setAdjustReason('');
  };

  const handleSubmitStockAdjustment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjustItem) return;

    const qtyVal = Number(adjustQty);
    const costVal = Number(adjustCost);
    if (Number.isNaN(qtyVal) || qtyVal < 0) {
      showToast(t('يرجى إدخال كمية صالحة', 'Enter a valid quantity'), 'error');
      return;
    }
    if (Number.isNaN(costVal) || costVal < 0) {
      showToast(t('يرجى إدخال تكلفة صالحة', 'Enter a valid cost'), 'error');
      return;
    }

    const wh = db.warehouses.find((w) => w.id === adjustWarehouseId);
    const currentWhStock = getItemTotalStock(adjustItem, adjustWarehouseId);
    const nextStock = adjustMode === 'add' ? round3(currentWhStock + qtyVal) : round3(qtyVal);

    await updateDb((prev) => {
      const res = applyInventoryItemUpdate({
        items: prev.items,
        itemId: adjustItem.id,
        newCost: costVal,
        warehouseId: adjustWarehouseId,
        warehouseNameAr: wh?.nameAr || adjustWarehouseId,
        newWarehouseStock: nextStock,
        reason:
          adjustReason.trim() ||
          (adjustMode === 'add'
            ? t(`توريد / إضافة كمية (${qtyVal}) للمخزن`, `Stock replenishment (+${qtyVal})`)
            : t(`جرد فعلي وتعديل رصيد المخزن إلى ${nextStock}`, `Physical count adjustment to ${nextStock}`)),
        userId: currentUser?.id || '1',
        userName: currentUser?.nameAr || 'Admin',
      });
      return {
        ...prev,
        items: res.items,
        inventoryAdjustments: [...res.records, ...(prev.inventoryAdjustments || [])],
      };
    });

    showToast(
      t(
        `تم تحديث رصيد ${adjustItem.nameAr} في ${wh?.nameAr || 'المخزن'} إلى ${nextStock}`,
        `Updated ${adjustItem.nameEn} stock to ${nextStock}`
      ),
      'success'
    );
    setAdjustItem(null);
  };

  const dirtyCount = useMemo(
    () => db.items.filter((it) => isRowDirty(it)).length,
    [db.items, rowDrafts]
  );

  const adjustmentHistory = db.inventoryAdjustments || [];

  return (
    <div className="space-y-4">
      {/* Header Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <Boxes className="w-5 h-5 text-blue-700" />
          <div>
            <h2 className="font-display font-bold text-base text-slate-900">
              {t('إدارة المخزون ومراقبة الأرصدة والتكاليف (INVMGT)', 'Inventory Management, Reorder Alerts & Cost Control (INVMGT)')}
            </h2>
            <p className="text-xs text-slate-500">
              {t(
                'مراقبة أرصدة المخازن لحظياً، التنبيه التلقائي عند وصول الرصيد لحد الطلب، وتحديث تكاليف الأصناف إفرادياً وجماعياً',
                'Monitor multi-warehouse stock levels, receive automatic reorder-point alerts, and update item costs'
              )}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <button
            type="button"
            onClick={() => setActiveTab('monitoring')}
            className={`px-3.5 py-2 rounded-lg font-semibold flex items-center gap-1.5 ${
              activeTab === 'monitoring'
                ? 'bg-blue-700 text-white'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>{t('الأرصدة والتكاليف وحد الطلب', 'Stock, Reorder & Costs')}</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('history')}
            className={`px-3.5 py-2 rounded-lg font-semibold flex items-center gap-1.5 ${
              activeTab === 'history'
                ? 'bg-blue-700 text-white'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            <History className="w-3.5 h-3.5" />
            <span>
              {t('سجل حركات التكلفة والأرصدة', 'Audit Log')} (
              <span className="font-mono-num">{adjustmentHistory.length}</span>)
            </span>
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <button
          type="button"
          onClick={() => {
            setActiveTab('monitoring');
            setStatusFilter('all');
          }}
          className="bg-white border border-slate-200 rounded-xl p-4 text-start hover:border-blue-300 transition-colors"
        >
          <div className="text-xs text-slate-500">{t('إجمالي الأصناف المراقبة', 'Monitored Items')}</div>
          <div className="text-2xl font-bold font-mono-num text-slate-900 mt-1">
            {inventorySummary.totalItems}
          </div>
        </button>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">{t('قيمة المخزون بالتكلفة', 'Inventory Cost Value')}</div>
          <div className="text-2xl font-bold text-blue-700 mt-1">
            <span className="font-mono-num">{inventorySummary.totalStockValue.toFixed(2)}</span>{' '}
            <span className="text-xs font-normal text-slate-500">{db.variables.defaultCurrencyCode}</span>
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            setActiveTab('monitoring');
            setStatusFilter('reorder');
          }}
          className={`rounded-xl p-4 text-start border transition-colors ${
            inventorySummary.lowStockCount > 0
              ? 'bg-amber-50 border-amber-300 hover:border-amber-400'
              : 'bg-white border-slate-200'
          }`}
        >
          <div className="flex items-center justify-between text-xs text-amber-800 font-semibold">
            <span>{t('تنبيهات حد الطلب', 'Reorder Point Alerts')}</span>
            <AlertTriangle className="w-4 h-4 text-amber-600" />
          </div>
          <div className="text-2xl font-bold font-mono-num text-amber-800 mt-1">
            {inventorySummary.lowStockCount}
          </div>
        </button>

        <button
          type="button"
          onClick={() => {
            setActiveTab('monitoring');
            setStatusFilter('out');
          }}
          className={`rounded-xl p-4 text-start border transition-colors ${
            inventorySummary.outOfStockCount > 0
              ? 'bg-rose-50 border-rose-300 hover:border-rose-400'
              : 'bg-white border-slate-200'
          }`}
        >
          <div className="flex items-center justify-between text-xs text-rose-800 font-semibold">
            <span>{t('أصناف نفد رصيدها', 'Out of Stock Items')}</span>
            <AlertTriangle className="w-4 h-4 text-rose-600" />
          </div>
          <div className="text-2xl font-bold font-mono-num text-rose-700 mt-1">
            {inventorySummary.outOfStockCount}
          </div>
        </button>
      </div>

      {activeTab === 'monitoring' ? (
        <>
          {/* Live Reorder Alerts Panel */}
          {inventorySummary.alertCount > 0 && (
            <div className="bg-amber-50 border border-amber-300 rounded-xl p-3.5 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-amber-950 font-bold text-xs">
                  <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
                  <span>
                    {t(
                      `تنبيه المخزون: يوجد ${inventorySummary.alertCount} صنف وصل إلى حد الطلب أو نفد رصيده`,
                      `Inventory Alert: ${inventorySummary.alertCount} item(s) reached reorder level or are out of stock`
                    )}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setStatusFilter(statusFilter === 'alerts' ? 'all' : 'alerts')}
                  className="px-3 py-1 bg-amber-700 hover:bg-amber-800 text-white rounded-lg text-xs font-semibold"
                >
                  {statusFilter === 'alerts'
                    ? t('عرض كل الأصناف', 'Show All Items')
                    : t('تصفية أصناف التنبيه فقط', 'Filter Alert Items Only')}
                </button>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2">
                {inventorySummary.alertItems.slice(0, 6).map(({ item, stock, reorderLevel, status }) => (
                  <div
                    key={item.id}
                    className={`px-3 py-2 rounded-lg border text-xs flex items-center justify-between gap-2 ${
                      status === 'out'
                        ? 'bg-rose-50 border-rose-200 text-rose-950'
                        : 'bg-white border-amber-200 text-slate-900'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="font-bold truncate">{item[isAr ? 'nameAr' : 'nameEn']}</div>
                      <div className="text-[11px] text-slate-600">
                        {t('الرصيد:', 'Stock:')}{' '}
                        <span className="font-mono-num font-bold text-rose-700">{formatQty(item, stock)}</span> ·{' '}
                        {t('حد الطلب:', 'Reorder:')}{' '}
                        <span className="font-mono-num font-semibold">{formatQty(item, reorderLevel)}</span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => openAdjustModal(item)}
                      className="px-2.5 py-1 bg-emerald-700 hover:bg-emerald-800 text-white rounded text-[11px] font-semibold shrink-0"
                    >
                      {t('تغذية الرصيد', 'Replenish')}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Filters & Actions Toolbar */}
          <div className="bg-white border border-slate-200 rounded-xl p-3 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[260px]">
                <div className="relative flex-1 min-w-[220px] max-w-sm">
                  <Search className="w-4 h-4 text-slate-400 absolute top-2.5 start-2.5 pointer-events-none" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={t('بحث برقم الصنف أو الاسم أو الباركود...', 'Search by ID, name or barcode...')}
                    className="w-full ps-8 pe-3 py-2 text-xs border border-slate-300 rounded-lg"
                  />
                </div>

                <div className="flex items-center gap-1.5 text-xs">
                  <WarehouseIcon className="w-3.5 h-3.5 text-slate-500" />
                  <select
                    aria-label={t('تصفية حسب المخزن', 'Filter by warehouse')}
                    value={warehouseFilter}
                    onChange={(e) => setWarehouseFilter(e.target.value)}
                    className="px-2.5 py-2 border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="ALL">{t('جميع المخازن (الإجمالي)', 'All Warehouses (Total)')}</option>
                    {db.warehouses.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.id} - {w[isAr ? 'nameAr' : 'nameEn']}
                      </option>
                    ))}
                  </select>
                </div>

                <select
                  aria-label={t('تصفية حسب المجموعة', 'Filter by group')}
                  value={groupFilter}
                  onChange={(e) => setGroupFilter(e.target.value)}
                  className="px-2.5 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  <option value="ALL">{t('كل المجموعات', 'All Groups')}</option>
                  {groups.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g[isAr ? 'nameAr' : 'nameEn']}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex flex-wrap items-center gap-2 text-xs">
                {dirtyCount > 0 && (
                  <button
                    type="button"
                    onClick={handleSaveAllDirtyRows}
                    className="px-3.5 py-2 bg-emerald-700 hover:bg-emerald-800 text-white rounded-lg font-semibold flex items-center gap-1.5"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>
                      {t('حفظ التعديلات المعلقة', 'Save Pending Changes')} (
                      <span className="font-mono-num">{dirtyCount}</span>)
                    </span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setShowBulkPanel((p) => !p)}
                  className={`px-3.5 py-2 rounded-lg font-semibold flex items-center gap-1.5 border ${
                    showBulkPanel
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-slate-50 hover:bg-slate-100 text-slate-800 border-slate-300'
                  }`}
                >
                  <Percent className="w-3.5 h-3.5" />
                  <span>{t('تحديث جماعي للتكاليف', 'Bulk Cost Update')}</span>
                </button>
              </div>
            </div>

            {/* Status Filter Pills */}
            <div className="flex flex-wrap items-center gap-1.5 text-xs pt-1 border-t border-slate-100">
              {(
                [
                  { id: 'all', label: t('الكل', 'All') },
                  { id: 'alerts', label: t(`التنبيهات (${inventorySummary.alertCount})`, `Alerts (${inventorySummary.alertCount})`) },
                  { id: 'reorder', label: t(`عند حد الطلب (${inventorySummary.lowStockCount})`, `At Reorder (${inventorySummary.lowStockCount})`) },
                  { id: 'out', label: t(`نفد الرصيد (${inventorySummary.outOfStockCount})`, `Out of Stock (${inventorySummary.outOfStockCount})`) },
                  { id: 'ok', label: t('متوفر وآمن', 'Healthy Stock') },
                ] as Array<{ id: StatusFilter; label: string }>
              ).map((pill) => (
                <button
                  key={pill.id}
                  type="button"
                  onClick={() => setStatusFilter(pill.id)}
                  className={`px-3 py-1 rounded-lg font-medium ${
                    statusFilter === pill.id
                      ? 'bg-blue-700 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  {pill.label}
                </button>
              ))}
            </div>

            {/* Bulk Cost Update Form */}
            {showBulkPanel && (
              <form
                onSubmit={handleApplyBulkCost}
                className="bg-slate-50 border border-slate-200 rounded-xl p-3 grid grid-cols-1 md:grid-cols-5 gap-3 text-xs items-end"
              >
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">
                    {t('نطاق التحديث', 'Update Scope')}
                  </label>
                  <select
                    value={bulkScope}
                    onChange={(e) => setBulkScope(e.target.value as 'filtered' | 'group' | 'all')}
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="filtered">
                      {t(`الأصناف المعروضة حالياً (${filteredItems.length})`, `Current Filtered (${filteredItems.length})`)}
                    </option>
                    <option value="group">{t('مجموعة محددة', 'Specific Group')}</option>
                    <option value="all">{t(`جميع الأصناف (${db.items.length})`, `All Items (${db.items.length})`)}</option>
                  </select>
                </div>

                {bulkScope === 'group' && (
                  <div>
                    <label className="block font-semibold text-slate-600 mb-1">
                      {t('المجموعة', 'Item Group')}
                    </label>
                    <select
                      value={bulkGroupId}
                      onChange={(e) => setBulkGroupId(e.target.value)}
                      className="w-full px-2.5 py-2 border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="ALL">{t('كل المجموعات', 'All Groups')}</option>
                      {groups.map((g) => (
                        <option key={g.id} value={g.id}>
                          {g[isAr ? 'nameAr' : 'nameEn']}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div>
                  <label className="block font-semibold text-slate-600 mb-1">
                    {t('نسبة التعديل % (+ زيادة / - خصم)', 'Percentage Delta %')}
                  </label>
                  <input
                    type="number"
                    step="0.5"
                    value={bulkPct}
                    onChange={(e) => setBulkPct(e.target.value)}
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-lg font-mono-num font-bold"
                  />
                </div>

                <div className={bulkScope === 'group' ? '' : 'md:col-span-2'}>
                  <label className="block font-semibold text-slate-600 mb-1">
                    {t('سبب التحديث (اختياري)', 'Reason (optional)')}
                  </label>
                  <input
                    type="text"
                    value={bulkReason}
                    onChange={(e) => setBulkReason(e.target.value)}
                    placeholder={t('مثلاً: تحديث أسعار الموردين للشهر الحالي...', 'e.g. Supplier price list update...')}
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-lg bg-white"
                  />
                </div>

                <div className="flex gap-2">
                  <button
                    type="submit"
                    className="flex-1 py-2 px-3 bg-blue-700 hover:bg-blue-800 text-white rounded-lg font-semibold"
                  >
                    {t(`تطبيق (${bulkTargetIds.length})`, `Apply (${bulkTargetIds.length})`)}
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowBulkPanel(false)}
                    aria-label={t('إغلاق لوحة التحديث الجماعي', 'Close bulk update panel')}
                    className="p-2 border border-slate-300 rounded-lg bg-white text-slate-600 hover:bg-slate-100"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </form>
            )}
          </div>

          {/* Inventory & Cost Control Table */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-100 border-b border-slate-200">
                <tr>
                  <th className="py-2.5 px-3 text-start">{t('كود الصنف', 'ID')}</th>
                  <th className="py-2.5 px-3 text-start">{t('اسم الصنف / المجموعة', 'Item & Group')}</th>
                  <th className="py-2.5 px-3 text-end">{t('الرصيد الحالي', 'Current Stock')}</th>
                  <th className="py-2.5 px-3 text-center">{t('حد الطلب', 'Reorder Level')}</th>
                  <th className="py-2.5 px-3 text-center">{t('حالة الرصيد', 'Status')}</th>
                  <th className="py-2.5 px-3 text-center">{t('التكلفة (للوحدة الأساسية)', 'Base Unit Cost')}</th>
                  <th className="py-2.5 px-3 text-end">{t('سعر التجزئة / الهامش', 'Retail / Margin')}</th>
                  <th className="py-2.5 px-3 text-end">{t('قيمة الرصيد', 'Stock Value')}</th>
                  <th className="py-2.5 px-3 text-center">{t('إجراءات', 'Actions')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredItems.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="py-8 text-center text-slate-400">
                      {t('لا توجد أصناف مطابقة للبحث أو التصفية الحالية', 'No matching items found')}
                    </td>
                  </tr>
                ) : (
                  filteredItems.map((item) => {
                    const stock = getItemTotalStock(item, warehouseFilter);
                    const status = getItemStockStatus(item, warehouseFilter);
                    const draftCostNum = Number(getDraftCost(item));
                    const effectiveCost = Number.isNaN(draftCostNum) ? item.cost : draftCostNum;
                    const retailPrice = item.units[0]?.prices[1] || 0;
                    const marginPct =
                      retailPrice > 0 ? round2(((retailPrice - effectiveCost) / retailPrice) * 100) : 0;
                    const stockValue = round2(Math.max(0, stock) * effectiveCost);
                    const baseUnitName = item.units[0]?.[isAr ? 'unitNameAr' : 'unitNameEn'] || '';
                    const dirty = isRowDirty(item);

                    return (
                      <tr
                        key={item.id}
                        className={
                          status === 'out'
                            ? 'bg-rose-50/40 hover:bg-rose-50/70'
                            : status === 'reorder'
                              ? 'bg-amber-50/40 hover:bg-amber-50/70'
                              : 'hover:bg-slate-50'
                        }
                      >
                        <td className="py-2.5 px-3 font-mono-num font-bold text-slate-800">{item.id}</td>
                        <td className="py-2.5 px-3">
                          <div className="font-semibold text-slate-900">{item[isAr ? 'nameAr' : 'nameEn']}</div>
                          <div className="text-[11px] text-slate-500">
                            {item[isAr ? 'groupNameAr' : 'groupNameEn']} · {baseUnitName}
                            {item.isWeighted ? ` · ${t('موزن', 'Weighted')}` : ''}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-end">
                          <div
                            className={`font-mono-num font-bold text-sm ${
                              status === 'out'
                                ? 'text-rose-700'
                                : status === 'reorder'
                                  ? 'text-amber-700'
                                  : 'text-slate-900'
                            }`}
                          >
                            {formatQty(item, stock)}
                          </div>
                          {warehouseFilter === 'ALL' && db.warehouses.length > 1 && (
                            <div className="text-[10px] text-slate-500 font-mono-num whitespace-nowrap">
                              {db.warehouses
                                .map((w) => `${t('م', 'W')}${w.id}:${formatQty(item, item.stockByWarehouse[w.id] || 0)}`)
                                .join(' · ')}
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-center">
                          <input
                            type="number"
                            min={0}
                            step={item.isWeighted ? '0.001' : '1'}
                            aria-label={`${t('حد الطلب للصنف', 'Reorder level for')} ${item.nameAr}`}
                            value={getDraftReorder(item)}
                            onChange={(e) => handleRowFieldChange(item.id, 'reorderLevel', e.target.value)}
                            className="w-20 px-2 py-1 text-center border border-slate-300 rounded-lg font-mono-num bg-white"
                          />
                        </td>
                        <td className="py-2.5 px-3 text-center">
                          {status === 'out' ? (
                            <span className="inline-flex items-center gap-1 px-2 py-1 rounded bg-rose-100 text-rose-800 font-bold text-[11px]">
                              <AlertTriangle className="w-3 h-3" />
                              <span>{t('نفد الرصيد', 'Out')}</span>
                            </span>
                          ) : status === 'reorder' ? (
                            <span className="inline-flex items-center gap-1 px-2 py-1 rounded bg-amber-100 text-amber-900 font-bold text-[11px]">
                              <AlertTriangle className="w-3 h-3" />
                              <span>{t('وصل لحد الطلب', 'Reorder Alert')}</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-1 rounded bg-emerald-100 text-emerald-800 font-semibold text-[11px]">
                              <CheckCircle2 className="w-3 h-3" />
                              <span>{t('متوفر', 'In Stock')}</span>
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-center">
                          <input
                            type="number"
                            min={0}
                            step="0.01"
                            aria-label={`${t('تكلفة الصنف', 'Cost for')} ${item.nameAr}`}
                            value={getDraftCost(item)}
                            onChange={(e) => handleRowFieldChange(item.id, 'cost', e.target.value)}
                            className={`w-24 px-2 py-1 text-end border rounded-lg font-mono-num font-bold bg-white ${
                              dirty ? 'border-blue-500 ring-1 ring-blue-300' : 'border-slate-300'
                            }`}
                          />
                        </td>
                        <td className="py-2.5 px-3 text-end">
                          <div className="font-mono-num font-semibold text-slate-800">{retailPrice.toFixed(2)}</div>
                          <div
                            className={`text-[11px] font-mono-num ${
                              marginPct <= 0 ? 'text-rose-700 font-bold' : 'text-emerald-700'
                            }`}
                          >
                            {marginPct.toFixed(1)}%
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-end font-mono-num font-semibold text-blue-800">
                          {stockValue.toFixed(2)}
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="flex items-center justify-center gap-1.5 whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => handleSaveRow(item)}
                              disabled={!dirty}
                              className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap ${
                                dirty
                                  ? 'bg-blue-700 hover:bg-blue-800 text-white'
                                  : 'bg-slate-100 text-slate-400 cursor-not-allowed'
                              }`}
                            >
                              <Save className="w-3 h-3" />
                              <span>{t('حفظ', 'Save')}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => openAdjustModal(item)}
                              className="px-2.5 py-1 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap"
                            >
                              <PackagePlus className="w-3 h-3" />
                              <span>{t('تعديل رصيد', 'Adjust')}</span>
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </>
      ) : (
        /* Audit History Tab */
        <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
          <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between text-xs">
            <span className="font-bold text-slate-900">
              {t('سجل تحديثات التكاليف والأرصدة وحدود الطلب', 'Inventory Cost, Reorder & Stock Adjustment Log')}
            </span>
            <span className="text-slate-500">
              <span className="font-mono-num">{adjustmentHistory.length}</span> {t('حركة', 'entries')}
            </span>
          </div>
          <table className="w-full text-xs">
            <thead className="bg-slate-100 border-b border-slate-200">
              <tr>
                <th className="py-2 px-3 text-start">{t('التاريخ والوقت', 'Date / Time')}</th>
                <th className="py-2 px-3 text-start">{t('نوع الحركة', 'Type')}</th>
                <th className="py-2 px-3 text-start">{t('الصنف', 'Item')}</th>
                <th className="py-2 px-3 text-start">{t('المخزن', 'Warehouse')}</th>
                <th className="py-2 px-3 text-center">{t('قبل -> بعد', 'Before -> After')}</th>
                <th className="py-2 px-3 text-start">{t('السبب', 'Reason')}</th>
                <th className="py-2 px-3 text-start">{t('المستخدم', 'User')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {adjustmentHistory.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-400">
                    {t('لا توجد تعديلات مسجلة بعد', 'No cost or stock adjustments recorded yet')}
                  </td>
                </tr>
              ) : (
                adjustmentHistory.map((rec) => {
                  const typeLabel =
                    rec.type === 'cost_update'
                      ? t('تحديث تكلفة', 'Cost Update')
                      : rec.type === 'bulk_cost_update'
                        ? t('تحديث جماعي للتكلفة', 'Bulk Cost Update')
                        : rec.type === 'reorder_level_update'
                          ? t('تحديث حد الطلب', 'Reorder Level Update')
                          : t('تعديل رصيد مخزن', 'Stock Adjustment');

                  const [beforeVal, afterVal] =
                    rec.type === 'cost_update' || rec.type === 'bulk_cost_update'
                      ? [(rec.previousCost ?? 0).toFixed(2), (rec.newCost ?? 0).toFixed(2)]
                      : rec.type === 'reorder_level_update'
                        ? [String(rec.previousReorderLevel ?? 0), String(rec.newReorderLevel ?? 0)]
                        : [String(rec.previousStock ?? 0), String(rec.newStock ?? 0)];

                  return (
                    <tr key={rec.id} className="hover:bg-slate-50">
                      <td className="py-2 px-3 font-mono-num text-slate-600">
                        {rec.date} · {rec.time}
                      </td>
                      <td className="py-2 px-3">
                        <span
                          className={`px-2 py-0.5 rounded font-semibold text-[11px] ${
                            rec.type === 'stock_adjustment'
                              ? 'bg-emerald-100 text-emerald-800'
                              : rec.type === 'reorder_level_update'
                                ? 'bg-amber-100 text-amber-800'
                                : 'bg-blue-100 text-blue-800'
                          }`}
                        >
                          {typeLabel}
                        </span>
                      </td>
                      <td className="py-2 px-3 font-semibold">
                        <span className="font-mono-num text-slate-500 me-1">{rec.itemId}</span>
                        {rec[isAr ? 'itemNameAr' : 'itemNameEn']}
                      </td>
                      <td className="py-2 px-3 text-slate-600">{rec.warehouseNameAr || '—'}</td>
                      <td className="py-2 px-3 text-center whitespace-nowrap">
                        <span className="font-mono-num text-slate-500">{beforeVal}</span>
                        <span className="mx-1.5 text-slate-400">{isAr ? '←' : '→'}</span>
                        <span className="font-mono-num font-bold text-slate-900">{afterVal}</span>
                      </td>
                      <td className="py-2 px-3 text-slate-600">{rec.reason}</td>
                      <td className="py-2 px-3 text-slate-700">{rec.userName}</td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Stock Replenishment / Physical Count Modal */}
      {adjustItem && (
        <div className="fixed inset-0 bg-slate-950/60 z-50 flex items-center justify-center p-4">
          <form
            onSubmit={handleSubmitStockAdjustment}
            className="bg-white rounded-xl p-5 w-full max-w-md space-y-4 shadow-2xl border border-slate-200"
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-2.5">
              <div className="flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-emerald-700" />
                <h3 className="font-display font-bold text-sm text-slate-900">
                  {t('توريد / تسوية رصيد وتكلفة الصنف', 'Replenish / Adjust Item Stock & Cost')}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setAdjustItem(null)}
                aria-label={t('إغلاق نافذة التعديل', 'Close adjustment modal')}
                className="text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 text-xs space-y-1">
              <div className="font-bold text-slate-900">
                {adjustItem[isAr ? 'nameAr' : 'nameEn']}{' '}
                <span className="font-mono-num text-slate-500">({adjustItem.id})</span>
              </div>
              <div className="text-slate-600">
                {t('الرصيد الحالي في المخزن المختار:', 'Current stock in selected warehouse:')}{' '}
                <span className="font-mono-num font-bold text-blue-700">
                  {formatQty(adjustItem, getItemTotalStock(adjustItem, adjustWarehouseId))}
                </span>{' '}
                · {t('حد الطلب:', 'Reorder:')}{' '}
                <span className="font-mono-num font-semibold">{getItemReorderLevel(adjustItem)}</span>
              </div>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-600 mb-1">
                  {t('المخزن', 'Warehouse')}
                </label>
                <select
                  value={adjustWarehouseId}
                  onChange={(e) => setAdjustWarehouseId(e.target.value)}
                  className="w-full px-2.5 py-2 border border-slate-300 rounded-lg bg-white"
                >
                  {db.warehouses.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.id} - {w[isAr ? 'nameAr' : 'nameEn']} (
                      {formatQty(adjustItem, adjustItem.stockByWarehouse[w.id] || 0)})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setAdjustMode('add')}
                  className={`py-2 px-3 rounded-lg border font-semibold flex items-center justify-center gap-1 ${
                    adjustMode === 'add'
                      ? 'bg-emerald-700 text-white border-emerald-700'
                      : 'bg-white text-slate-700 border-slate-300'
                  }`}
                >
                  <PackagePlus className="w-3.5 h-3.5" />
                  <span>{t('توريد / إضافة كمية (+)', 'Add Receipt (+)')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAdjustMode('set');
                    setAdjustQty(String(getItemTotalStock(adjustItem, adjustWarehouseId)));
                  }}
                  className={`py-2 px-3 rounded-lg border font-semibold flex items-center justify-center gap-1 ${
                    adjustMode === 'set'
                      ? 'bg-blue-700 text-white border-blue-700'
                      : 'bg-white text-slate-700 border-slate-300'
                  }`}
                >
                  <ArrowUpDown className="w-3.5 h-3.5" />
                  <span>{t('تحديد الرصيد الفعلي', 'Set Exact Stock')}</span>
                </button>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">
                    {adjustMode === 'add'
                      ? t('الكمية المضافة *', 'Added Quantity *')
                      : t('الرصيد الفعلي الجديد *', 'New Exact Stock *')}
                  </label>
                  <input
                    type="number"
                    min={0}
                    step={adjustItem.isWeighted ? '0.001' : '1'}
                    required
                    value={adjustQty}
                    onChange={(e) => setAdjustQty(e.target.value)}
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-lg font-mono-num font-bold"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">
                    {t('تكلفة الشراء / الوحدة', 'Unit Cost')}
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    required
                    value={adjustCost}
                    onChange={(e) => setAdjustCost(e.target.value)}
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-lg font-mono-num font-bold"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-600 mb-1">
                  {t('البيان / سبب التعديل', 'Reason / Reference')}
                </label>
                <input
                  type="text"
                  value={adjustReason}
                  onChange={(e) => setAdjustReason(e.target.value)}
                  placeholder={t('مثلاً: توريد فاتورة مشتريات أو جرد دوري...', 'e.g. Purchase receipt or cycle count...')}
                  className="w-full px-2.5 py-2 border border-slate-300 rounded-lg"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setAdjustItem(null)}
                className="px-4 py-2 border border-slate-300 rounded-lg text-xs font-medium"
              >
                {t('إلغاء', 'Cancel')}
              </button>
              <button
                type="submit"
                className="px-4 py-2 bg-emerald-700 hover:bg-emerald-800 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{t('اعتماد التحديث', 'Apply Update')}</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
