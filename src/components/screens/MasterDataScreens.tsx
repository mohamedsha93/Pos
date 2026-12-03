import React, { useMemo, useState } from 'react';
import {
  CreditCard,
  Edit3,
  Keyboard,
  Lock,
  Monitor,
  Plus,
  Printer,
  Save,
  Scale,
  Search,
  ShieldCheck,
  Ticket,
  Users,
  X,
} from 'lucide-react';
import { usePos } from '../../context/PosContext';
import { canUserEditCustomers, updateCustomerInDatabase } from '../../core/posEngine';
import type { Customer, PosMachine, PrepaidCoupon } from '../../types/pos';

/* ==================== POSI001: أجهزة وآلات نقاط البيع ==================== */
export const MachinesScreen: React.FC = () => {
  const { db, t, language, updateDb, showToast } = usePos();
  const isAr = language === 'ar';
  const [selectedId, setSelectedId] = useState(db.machines[0]?.id || '1');
  const [tab, setTab] = useState<'main' | 'other'>('main');

  const machine = db.machines.find((m) => m.id === selectedId) || db.machines[0];
  if (!machine) return null;

  const updateMachine = (patch: Partial<PosMachine>) => {
    void updateDb((prev) => ({
      ...prev,
      machines: prev.machines.map((m) => (m.id === machine.id ? { ...m, ...patch } : m)),
    }));
  };

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Monitor className="w-5 h-5 text-blue-700" />
          <div>
            <h2 className="font-display font-bold text-base text-slate-900">
              {t('أجهزة وآلات نقاط البيع (POSI001)', 'POS Terminals & Machines (POSI001)')}
            </h2>
            <p className="text-xs text-slate-500">
              {t('ربط الآلة بالمخزن والصندوق والعملة والضريبة وشاشة العميل والدرج والبنك', 'Configure machine warehouse, cashbox, VAT, customer display, drawer, and bank link')}
            </p>
          </div>
        </div>
        <select
          value={machine.id}
          onChange={(e) => setSelectedId(e.target.value)}
          className="px-3 py-2 text-xs border border-slate-300 rounded-lg font-semibold"
        >
          {db.machines.map((m) => (
            <option key={m.id} value={m.id}>
              {m.code} - {m[isAr ? 'nameAr' : 'nameEn']}
            </option>
          ))}
        </select>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="flex border-b border-slate-200 bg-slate-50 text-xs font-semibold">
          <button
            type="button"
            onClick={() => setTab('main')}
            className={`px-4 py-3 border-b-2 ${tab === 'main' ? 'border-blue-700 text-blue-700 bg-white' : 'border-transparent text-slate-600'}`}
          >
            {t('البيانات الرئيسية', 'Main Data')}
          </button>
          <button
            type="button"
            onClick={() => setTab('other')}
            className={`px-4 py-3 border-b-2 ${tab === 'other' ? 'border-blue-700 text-blue-700 bg-white' : 'border-transparent text-slate-600'}`}
          >
            {t('بيانات أخرى وشاشة العميل', 'Other Data & Display Ads')}
          </button>
        </div>

        <div className="p-4 text-xs">
          {tab === 'main' ? (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div>
                <label className="block text-slate-600 mb-1">{t('اسم الآلة', 'Machine Name')}</label>
                <input
                  type="text"
                  value={machine.nameAr}
                  onChange={(e) => updateMachine({ nameAr: e.target.value })}
                  className="w-full px-2.5 py-2 border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-slate-600 mb-1">{t('المخزن الافتراضي', 'Default Warehouse')}</label>
                <select
                  value={machine.defaultWarehouseId}
                  onChange={(e) => updateMachine({ defaultWarehouseId: e.target.value })}
                  className="w-full px-2.5 py-2 border border-slate-300 rounded-lg"
                >
                  {db.warehouses.map((w) => (
                    <option key={w.id} value={w.id}>{w[isAr ? 'nameAr' : 'nameEn']}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-slate-600 mb-1">{t('الصندوق المرتبط', 'Linked Cashbox')}</label>
                <select
                  value={machine.cashboxId}
                  onChange={(e) => updateMachine({ cashboxId: e.target.value })}
                  className="w-full px-2.5 py-2 border border-slate-300 rounded-lg"
                >
                  {db.cashboxes.map((c) => (
                    <option key={c.id} value={c.id}>{c[isAr ? 'nameAr' : 'nameEn']}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-slate-600 mb-1">{t('مستوى التسعيرة', 'Price Level')}</label>
                <select
                  value={machine.priceLevelId}
                  onChange={(e) => updateMachine({ priceLevelId: Number(e.target.value) })}
                  className="w-full px-2.5 py-2 border border-slate-300 rounded-lg"
                >
                  {db.priceLevels.map((p) => (
                    <option key={p.id} value={p.id}>{p[isAr ? 'nameAr' : 'nameEn']}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-slate-600 mb-1">{t('قالب الطباعة الافتراضي', 'Default Print Template')}</label>
                <select
                  value={machine.defaultPrintTemplate}
                  onChange={(e) => updateMachine({ defaultPrintTemplate: e.target.value as PosMachine['defaultPrintTemplate'] })}
                  className="w-full px-2.5 py-2 border border-slate-300 rounded-lg"
                >
                  <option value="thermal">{t('فاتورة حرارية 80mm', 'Thermal 80mm')}</option>
                  <option value="a4">{t('ورق A4', 'A4 Invoice')}</option>
                </select>
              </div>
              <div>
                <label className="block text-slate-600 mb-1">{t('طريقة احتساب الضريبة', 'VAT Calculation Method')}</label>
                <select
                  value={machine.vatCalcMethod}
                  onChange={(e) => updateMachine({ vatCalcMethod: e.target.value as PosMachine['vatCalcMethod'] })}
                  className="w-full px-2.5 py-2 border border-slate-300 rounded-lg"
                >
                  <option value="exclusive">{t('السعر غير شامل الضريبة', 'Tax Exclusive')}</option>
                  <option value="inclusive">{t('السعر شامل الضريبة', 'Tax Inclusive')}</option>
                </select>
              </div>
              <div>
                <label className="block text-slate-600 mb-1">{t('منفذ شاشة العميل', 'Customer Display Port')}</label>
                <input
                  type="text"
                  value={machine.customerDisplayPort}
                  onChange={(e) => updateMachine({ customerDisplayPort: e.target.value })}
                  className="w-full px-2.5 py-2 border border-slate-300 rounded-lg font-mono-num"
                />
              </div>
              <div>
                <label className="block text-slate-600 mb-1">{t('منفذ درج النقدية', 'Drawer Port')}</label>
                <input
                  type="text"
                  value={machine.drawerPort}
                  onChange={(e) => updateMachine({ drawerPort: e.target.value })}
                  className="w-full px-2.5 py-2 border border-slate-300 rounded-lg font-mono-num"
                />
              </div>
              <div>
                <label className="block text-slate-600 mb-1">{t('عنوان IP الآلة', 'Machine IP')}</label>
                <input
                  type="text"
                  value={machine.ipAddress}
                  onChange={(e) => updateMachine({ ipAddress: e.target.value })}
                  className="w-full px-2.5 py-2 border border-slate-300 rounded-lg font-mono-num"
                />
              </div>
              <div className="md:col-span-3 flex flex-wrap gap-3 pt-2">
                <label className="flex items-center gap-2 p-2 bg-slate-50 border border-slate-200 rounded-lg">
                  <input type="checkbox" checked={machine.useVat} onChange={(e) => updateMachine({ useVat: e.target.checked })} />
                  <span>{t('استخدام ضريبة القيمة المضافة', 'Enable VAT')}</span>
                </label>
                <label className="flex items-center gap-2 p-2 bg-slate-50 border border-slate-200 rounded-lg">
                  <input type="checkbox" checked={machine.useTouchScreen} onChange={(e) => updateMachine({ useTouchScreen: e.target.checked })} />
                  <span>{t('دعم شاشة اللمس', 'Touch Screen Mode')}</span>
                </label>
                <label className="flex items-center gap-2 p-2 bg-slate-50 border border-slate-200 rounded-lg">
                  <input type="checkbox" checked={machine.linkBankTerminal} onChange={(e) => updateMachine({ linkBankTerminal: e.target.checked })} />
                  <span>{t('الربط مع جهاز نقاط البيع البنكي', 'Bank POS Terminal Link')}</span>
                </label>
                <label className="flex items-center gap-2 p-2 bg-slate-50 border border-slate-200 rounded-lg">
                  <input type="checkbox" checked={machine.isStopped} onChange={(e) => updateMachine({ isStopped: e.target.checked })} />
                  <span>{t('آلة موقوفة', 'Machine Stopped')}</span>
                </label>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <input
                  type="text"
                  value={machine.address}
                  onChange={(e) => updateMachine({ address: e.target.value })}
                  placeholder={t('العنوان...', 'Address...')}
                  className="px-2.5 py-2 border border-slate-300 rounded-lg"
                />
                <input
                  type="text"
                  value={machine.phone}
                  onChange={(e) => updateMachine({ phone: e.target.value })}
                  placeholder={t('الهاتف...', 'Phone...')}
                  className="px-2.5 py-2 border border-slate-300 rounded-lg font-mono-num"
                />
                <input
                  type="number"
                  value={machine.bankWaitSeconds}
                  onChange={(e) => updateMachine({ bankWaitSeconds: Number(e.target.value) })}
                  placeholder={t('مهلة انتظار البنك (ثانية)', 'Bank timeout (s)')}
                  className="px-2.5 py-2 border border-slate-300 rounded-lg font-mono-num"
                />
              </div>
              <div>
                <label className="block text-slate-600 mb-1">
                  {t('أسطر إعلان شاشة العميل', 'Customer Display Ad Lines (one per line)')}
                </label>
                <textarea
                  rows={3}
                  value={machine.customerDisplayAdLines.join('\n')}
                  onChange={(e) => updateMachine({ customerDisplayAdLines: e.target.value.split('\n') })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
              <button
                type="button"
                onClick={() => showToast(t('تم حفظ بيانات الآلة', 'Machine settings saved'), 'success')}
                className="px-4 py-2 bg-blue-700 text-white rounded-lg font-semibold flex items-center gap-1.5"
              >
                <Save className="w-4 h-4" />
                <span>{t('اعتماد البيانات', 'Save Changes')}</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

/* ==================== POSI002 + POSI003: لوحة المفاتيح الإضافية وأصنافها ==================== */
export const ExtraKeyboardsScreen: React.FC = () => {
  const { db, t, language, updateDb, showToast } = usePos();
  const isAr = language === 'ar';
  const [selectedKbId, setSelectedKbId] = useState(db.extraKeyboards[0]?.id || '1');
  const [selectedGroupId, setSelectedGroupId] = useState(db.extraKeyboardGroups[0]?.groupId || '');

  const groups = db.extraKeyboardGroups.filter((g) => g.keyboardId === selectedKbId);
  const currentGroup = groups.find((g) => g.groupId === selectedGroupId) || groups[0];

  const toggleItemInGroup = async (itemId: string) => {
    if (!currentGroup) return;
    await updateDb((prev) => ({
      ...prev,
      extraKeyboardGroups: prev.extraKeyboardGroups.map((g) =>
        g.keyboardId === currentGroup.keyboardId && g.groupId === currentGroup.groupId
          ? {
              ...g,
              itemIds: g.itemIds.includes(itemId)
                ? g.itemIds.filter((x) => x !== itemId)
                : [...g.itemIds, itemId],
            }
          : g
      ),
    }));
    showToast(t('تم تحديث أصناف لوحة المفاتيح', 'Updated keyboard items'), 'success');
  };

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Keyboard className="w-5 h-5 text-blue-700" />
          <div>
            <h2 className="font-display font-bold text-base text-slate-900">
              {t('لوحة المفاتيح الإضافية وأصنافها (POSI002 / POSI003)', 'Extra Keyboards & Items (POSI002 / POSI003)')}
            </h2>
            <p className="text-xs text-slate-500">
              {t('تخصيص أزرار الاختصار والمجموعات السريعة التي تظهر عند الضغط على Ctrl+K أو وضع اللمس', 'Configure touch groups and quick item buttons for Ctrl+K and Touch mode')}
            </p>
          </div>
        </div>
        <select
          value={selectedKbId}
          onChange={(e) => setSelectedKbId(e.target.value)}
          className="px-3 py-2 text-xs border border-slate-300 rounded-lg font-semibold"
        >
          {db.extraKeyboards.map((k) => (
            <option key={k.id} value={k.id}>{k[isAr ? 'nameAr' : 'nameEn']}</option>
          ))}
        </select>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-2">
          <h3 className="text-xs font-bold text-slate-700">{t('المجموعات المربوطة باللوحة', 'Keyboard Groups')}</h3>
          {groups.map((g) => (
            <button
              key={g.groupId}
              type="button"
              onClick={() => setSelectedGroupId(g.groupId)}
              className={`w-full text-start px-3 py-2.5 rounded-lg border text-xs flex justify-between ${
                currentGroup?.groupId === g.groupId
                  ? 'border-blue-700 bg-blue-50 font-bold text-blue-800'
                  : 'border-slate-200 hover:bg-slate-50'
              }`}
            >
              <span>{g[isAr ? 'groupNameAr' : 'groupNameEn']}</span>
              <span className="font-mono-num">{g.itemIds.length}</span>
            </button>
          ))}
        </div>

        <div className="md:col-span-2 bg-white border border-slate-200 rounded-xl p-4">
          <h3 className="text-xs font-bold text-slate-700 mb-3">
            {t('الأصناف المدرجة في المجموعة', 'Items Assigned to Group')}
          </h3>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
            {db.items.map((item) => {
              const checked = currentGroup?.itemIds.includes(item.id) || false;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => toggleItemInGroup(item.id)}
                  className={`p-2.5 rounded-lg border text-start transition-colors ${
                    checked
                      ? 'border-blue-700 bg-blue-50 text-blue-900 font-semibold'
                      : 'border-slate-200 hover:bg-slate-50 text-slate-700'
                  }`}
                >
                  <div className="truncate">{item[isAr ? 'nameAr' : 'nameEn']}</div>
                  <div className="text-[11px] font-mono-num text-slate-500">{item.id}</div>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};

/* ==================== POSI004: مفاتيح المساعدة ==================== */
export const HelpKeysScreen: React.FC = () => {
  const { t } = usePos();
  const shortcuts = [
    ['F2', t('تفعيل حقل الباركود', 'Focus Barcode Input'), t('فاتورة المبيعات', 'Sales Invoice')],
    ['F3', t('حذف الصنف الحالي (مع الرقابة)', 'Delete Current Line (Audited)'), t('فاتورة المبيعات', 'Sales Invoice')],
    ['F4', t('تعليق الفاتورة الحالية', 'Suspend Current Invoice'), t('فاتورة المبيعات', 'Sales Invoice')],
    ['F5', t('إدخال خصم على الفاتورة (نسبة %)', 'Invoice Discount (%)'), t('فاتورة المبيعات', 'Sales Invoice')],
    ['F6', t('إدخال خصم على الفاتورة (مبلغ)', 'Invoice Discount (Amount)'), t('فاتورة المبيعات', 'Sales Invoice')],
    ['F7', t('البحث عن العملاء / ربط عميل', 'Select / Link Customer'), t('فاتورة المبيعات', 'Sales Invoice')],
    ['F8', t('تعديل كمية الصنف المحدد', 'Edit Line Quantity'), t('فاتورة المبيعات', 'Sales Invoice')],
    ['F9', t('البحث عن الأصناف', 'Advanced Item Search'), t('الفاتورة والمرتجعات', 'Invoice & Returns')],
    ['F10', t('شاشة الدفع النقدي المباشر', 'Cash Payment Dialog'), t('فاتورة المبيعات', 'Sales Invoice')],
    ['F12', t('شاشة الدفع المتعدد (نقد/شبكة/نقاط/كوبون/استبدال)', 'Multi-Tender Payment Dialog'), t('فاتورة المبيعات', 'Sales Invoice')],
    ['Ctrl+P', t('تعديل سعر الصنف', 'Override Item Price'), t('فاتورة المبيعات', 'Sales Invoice')],
    ['Ctrl+K', t('فتح لوحة المفاتيح الإضافية', 'Open Extra Keyboard'), t('فاتورة المبيعات', 'Sales Invoice')],
    ['Ctrl+W', t('فتح شاشة الأصناف الموزونة', 'Open Weighted Items'), t('فاتورة المبيعات', 'Sales Invoice')],
    ['Ctrl+E', t('إدخال صنف بالمتر والطول', 'Length-based Item Entry'), t('فاتورة المبيعات', 'Sales Invoice')],
    ['Ctrl+4', t('استعادة الفاتورة المحفوظة تلقائياً', 'Auto-Save Crash Recovery'), t('فاتورة المبيعات', 'Sales Invoice')],
    ['Ctrl+R', t('التبديل المؤقت لصلاحية المشرف', 'Temporary Supervisor Override'), t('الشاشة الرئيسية', 'Main Shell')],
    ['Ctrl+L', t('قفل الشاشة (Lock Screen)', 'Lock POS Screen'), t('الشاشة الرئيسية', 'Main Shell')],
  ];

  return (
    <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
      <div className="p-4 border-b border-slate-200 flex items-center justify-between">
        <div>
          <h2 className="font-display font-bold text-base text-slate-900">
            {t('مفاتيح المساعدة واختصارات لوحة المفاتيح (POSI004)', 'Keyboard Help Shortcuts (POSI004)')}
          </h2>
          <p className="text-xs text-slate-500">
            {t('دليل اختصارات العمل السريع للكاشير في نظام نقاط البيع', 'Quick reference for POS cashier keyboard shortcuts')}
          </p>
        </div>
        <button
          type="button"
          onClick={() => window.print()}
          className="px-3 py-1.5 border border-slate-300 rounded-lg text-xs flex items-center gap-1"
        >
          <Printer className="w-3.5 h-3.5" />
          <span>{t('طباعة الدليل', 'Print Guide')}</span>
        </button>
      </div>
      <table className="w-full text-xs">
        <thead className="bg-slate-100 border-b border-slate-200">
          <tr>
            <th className="py-2.5 px-4 text-start">{t('المفتاح', 'Shortcut Key')}</th>
            <th className="py-2.5 px-4 text-start">{t('الوظيفة', 'Function')}</th>
            <th className="py-2.5 px-4 text-start">{t('الشاشة', 'Context')}</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {shortcuts.map(([key, desc, ctx]) => (
            <tr key={key} className="hover:bg-slate-50">
              <td className="py-2 px-4 font-mono-num font-bold text-blue-700">{key}</td>
              <td className="py-2 px-4 font-medium">{desc}</td>
              <td className="py-2 px-4 text-slate-500">{ctx}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};

/* ==================== POSI005 + POSI006: الميازين ومفاتيح الموزونات ==================== */
export const ScaleSetupScreen: React.FC = () => {
  const { db, t, language, updateDb, showToast } = usePos();
  const isAr = language === 'ar';
  const weightedItems = db.items.filter((i) => i.isWeighted);

  const updateHotkey = async (itemId: string, hotkey: string) => {
    await updateDb((prev) => ({
      ...prev,
      items: prev.items.map((it) => (it.id === itemId ? { ...it, scaleHotkey: hotkey } : it)),
    }));
    showToast(t('تم تحديث مفتاح الصنف الموزون', 'Updated weighted item hotkey'), 'success');
  };

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex items-center gap-2">
        <Scale className="w-5 h-5 text-blue-700" />
        <div>
          <h2 className="font-display font-bold text-base text-slate-900">
            {t('أنواع الميازين ومفاتيح الأصناف الموزونة (POSI005 / POSI006)', 'Scales & Weighted Hotkeys (POSI005 / POSI006)')}
          </h2>
          <p className="text-xs text-slate-500">
            {t('الميازين المعتمدة وربط الأصناف الموزونة بأرقام البحث السريع والباركود 21/27', 'Configured scale drivers and weighted item hotkey bindings')}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-2 text-xs">
          <h3 className="font-bold text-slate-800">{t('أنواع الميازين المعرفة', 'Configured Scale Types')}</h3>
          {db.scaleTypes.map((st) => (
            <div key={st.id} className="p-2.5 border border-slate-200 rounded-lg flex justify-between">
              <span className="font-mono-num font-bold">{st.id}</span>
              <span>{st[isAr ? 'nameAr' : 'nameEn']}</span>
            </div>
          ))}
        </div>

        <div className="md:col-span-2 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <table className="w-full text-xs">
            <thead className="bg-slate-100 border-b border-slate-200">
              <tr>
                <th className="py-2.5 px-3 text-start">{t('كود الصنف', 'Item Code')}</th>
                <th className="py-2.5 px-3 text-start">{t('اسم الصنف', 'Item Name')}</th>
                <th className="py-2.5 px-3 text-start">{t('الباركود', 'Barcode')}</th>
                <th className="py-2.5 px-3 text-center">{t('مفتاح الاختصار (PLU)', 'PLU / Hotkey')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {weightedItems.map((it) => (
                <tr key={it.id}>
                  <td className="py-2 px-3 font-mono-num font-bold">{it.id}</td>
                  <td className="py-2 px-3 font-semibold">{it[isAr ? 'nameAr' : 'nameEn']}</td>
                  <td className="py-2 px-3 font-mono-num">{it.units[0]?.barcode}</td>
                  <td className="py-2 px-3 text-center">
                    <input
                      type="text"
                      defaultValue={it.scaleHotkey || ''}
                      onBlur={(e) => updateHotkey(it.id, e.target.value)}
                      className="w-20 px-2 py-1 text-center border border-slate-300 rounded font-mono-num"
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

/* ==================== POSI007: بطائق الدفع المسبق والكوبونات ==================== */
export const CouponsScreen: React.FC = () => {
  const { db, t, updateDb, showToast, currentBranch, currentUser } = usePos();
  const [form, setForm] = useState({
    cardNo: `CPN-${Math.floor(1000 + Math.random() * 9000)}`,
    amount: 5000,
    currencyCode: db.variables.defaultCurrencyCode || 'YER',
    fromDate: new Date().toISOString().slice(0, 10),
    toDate: '2026-12-31',
    isFree: false,
    description: '',
    generateGlJournal: true,
  });

  const handleIssueCoupon = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.cardNo.trim()) return;
    const coupon: PrepaidCoupon = {
      cardNo: form.cardNo.trim(),
      currencyCode: form.currencyCode,
      amount: form.amount,
      remainingAmount: form.amount,
      fromDate: form.fromDate,
      toDate: form.toDate,
      isFree: form.isFree,
      description: form.description || t('قسيمة شراء مسبقة الدفع', 'Prepaid Shopping Voucher'),
      refNo: `REF-${Date.now().toString().slice(-4)}`,
      password: '',
      isUsed: false,
    };

    await updateDb((prev) => {
      const cashboxAcct = prev.cashboxes[0]?.accountCode || '111101';
      const couponAcct = prev.intermediateAccounts.couponIntermediateAccount;
      const entry =
        form.generateGlJournal && !form.isFree
          ? {
              entryNo: `JV-${Date.now().toString().slice(-6)}`,
              date: form.fromDate,
              branchId: currentBranch?.id || '1',
              sourceModule: 'pos_coupon_issue' as const,
              sourceDocNo: coupon.cardNo,
              description: `إصدار بطاقة دفع مسبق / كوبون رقم ${coupon.cardNo}`,
              lines: [
                {
                  accountCode: cashboxAcct,
                  accountName: prev.accounts.find((a) => a.code === cashboxAcct)?.nameAr || cashboxAcct,
                  description: `تحصيل قيمة كوبون ${coupon.cardNo}`,
                  currencyCode: form.currencyCode,
                  exchangeRate: 1,
                  debit: form.amount,
                  credit: 0,
                },
                {
                  accountCode: couponAcct,
                  accountName: prev.accounts.find((a) => a.code === couponAcct)?.nameAr || couponAcct,
                  description: `التزام بطاقة دفع مسبق ${coupon.cardNo}`,
                  currencyCode: form.currencyCode,
                  exchangeRate: 1,
                  debit: 0,
                  credit: form.amount,
                },
              ],
              totalDebit: form.amount,
              totalCredit: form.amount,
              createdBy: currentUser?.nameAr || 'Admin',
              createdAtIso: new Date().toISOString(),
            }
          : null;

      return {
        ...prev,
        coupons: [coupon, ...prev.coupons],
        journalEntries: entry ? [entry, ...prev.journalEntries] : prev.journalEntries,
      };
    });

    showToast(t(`تم إصدار الكوبون رقم ${coupon.cardNo}`, `Issued coupon ${coupon.cardNo}`), 'success');
    setForm((p) => ({ ...p, cardNo: `CPN-${Math.floor(1000 + Math.random() * 9000)}`, description: '' }));
  };

  return (
    <div className="space-y-4">
      <form onSubmit={handleIssueCoupon} className="bg-white border border-slate-200 rounded-xl p-4 space-y-4">
        <div className="flex items-center gap-2">
          <Ticket className="w-5 h-5 text-blue-700" />
          <div>
            <h2 className="font-display font-bold text-base text-slate-900">
              {t('بطائق الدفع المسبق والكوبونات (POSI007)', 'Prepaid Cards & Coupons (POSI007)')}
            </h2>
            <p className="text-xs text-slate-500">
              {t('إصدار بطاقات الدفع المسبق وتوليد قيد التحصيل في حساب وسيط الكوبونات', 'Issue prepaid vouchers and generate GL collection entries')}
            </p>
          </div>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-6 gap-3 text-xs">
          <input
            type="text"
            value={form.cardNo}
            onChange={(e) => setForm({ ...form, cardNo: e.target.value })}
            placeholder={t('رقم البطاقة/الكوبون', 'Coupon No')}
            className="px-2.5 py-2 border border-slate-300 rounded-lg font-mono-num"
          />
          <input
            type="number"
            min={1}
            value={form.amount}
            onChange={(e) => setForm({ ...form, amount: Number(e.target.value) })}
            placeholder={t('القيمة', 'Amount')}
            className="px-2.5 py-2 border border-slate-300 rounded-lg font-mono-num"
          />
          <input
            type="date"
            value={form.fromDate}
            onChange={(e) => setForm({ ...form, fromDate: e.target.value })}
            className="px-2.5 py-2 border border-slate-300 rounded-lg font-mono-num"
          />
          <input
            type="date"
            value={form.toDate}
            onChange={(e) => setForm({ ...form, toDate: e.target.value })}
            className="px-2.5 py-2 border border-slate-300 rounded-lg font-mono-num"
          />
          <label className="flex items-center gap-2 px-2.5 py-2 border border-slate-200 rounded-lg bg-slate-50">
            <input
              type="checkbox"
              checked={form.generateGlJournal}
              onChange={(e) => setForm({ ...form, generateGlJournal: e.target.checked })}
            />
            <span>{t('توليد قيد قبض', 'Post GL Receipt')}</span>
          </label>
          <button
            type="submit"
            className="py-2 bg-blue-700 hover:bg-blue-800 text-white rounded-lg font-semibold flex items-center justify-center gap-1"
          >
            <Plus className="w-4 h-4" />
            <span>{t('إصدار الكوبون', 'Issue')}</span>
          </button>
        </div>
      </form>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <table className="w-full text-xs">
          <thead className="bg-slate-100 border-b border-slate-200">
            <tr>
              <th className="py-2.5 px-3 text-start">{t('رقم الكوبون', 'Coupon No')}</th>
              <th className="py-2.5 px-3 text-start">{t('البيان', 'Description')}</th>
              <th className="py-2.5 px-3 text-start">{t('الصلاحية', 'Validity')}</th>
              <th className="py-2.5 px-3 text-end">{t('القيمة الأصلية', 'Amount')}</th>
              <th className="py-2.5 px-3 text-end">{t('المتبقي', 'Remaining')}</th>
              <th className="py-2.5 px-3 text-center">{t('الحالة', 'Status')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {db.coupons.map((c) => (
              <tr key={c.cardNo} className="hover:bg-slate-50">
                <td className="py-2.5 px-3 font-mono-num font-bold">{c.cardNo}</td>
                <td className="py-2.5 px-3">{c.description}</td>
                <td className="py-2.5 px-3 font-mono-num">{c.fromDate} → {c.toDate}</td>
                <td className="py-2.5 px-3 text-end font-mono-num">{c.amount.toFixed(2)}</td>
                <td className="py-2.5 px-3 text-end font-mono-num font-bold text-blue-700">{c.remainingAmount.toFixed(2)}</td>
                <td className="py-2.5 px-3 text-center">
                  {c.isUsed ? t('مستخدم بالكامل', 'Used') : t('متاح', 'Available')}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

/* ==================== POSI009 + POSI010: مجموعات وبيانات عملاء نقاط البيع ==================== */
export const CustomerGroupsAndDataScreen: React.FC = () => {
  const { db, t, language, updateDb, showToast, currentBranch, currentUser, navigateTo } = usePos();
  const isAr = language === 'ar';
  const canEditCustomers = canUserEditCustomers(currentUser);

  const [groupName, setGroupName] = useState('');
  const [customerSearch, setCustomerSearch] = useState('');
  const [customerTypeFilter, setCustomerTypeFilter] = useState<'all' | 'cash' | 'credit'>('all');

  const [newCustomer, setNewCustomer] = useState({
    nameAr: '',
    mobile: '',
    customerType: 'cash' as Customer['customerType'],
    groupId: db.customerGroups[0]?.id || '1',
    loyaltyProgramId: db.loyaltyPrograms[0]?.id || '',
    creditLimit: 0,
    creditPin: '1234',
    discountCardNo: '',
    address: '',
    idNumber: '',
  });

  const [editingCustomerId, setEditingCustomerId] = useState<string | null>(null);
  const [syncHistoricalRecords, setSyncHistoricalRecords] = useState(true);
  const [editForm, setEditForm] = useState<{
    nameAr: string;
    nameEn: string;
    mobile: string;
    email: string;
    groupId: string;
    customerType: Customer['customerType'];
    accountCode: string;
    creditLimit: number;
    creditPin: string;
    loyaltyProgramId: string;
    discountCardNo: string;
    address: string;
    idType: string;
    idNumber: string;
    isStopped: boolean;
  }>({
    nameAr: '',
    nameEn: '',
    mobile: '',
    email: '',
    groupId: '1',
    customerType: 'cash',
    accountCode: '',
    creditLimit: 0,
    creditPin: '',
    loyaltyProgramId: '',
    discountCardNo: '',
    address: '',
    idType: 'بطاقة شخصية',
    idNumber: '',
    isStopped: false,
  });

  const editingCustomer = useMemo(
    () => (editingCustomerId ? db.customers.find((c) => c.id === editingCustomerId) || null : null),
    [db.customers, editingCustomerId]
  );

  const filteredCustomers = useMemo(() => {
    const q = customerSearch.trim().toLowerCase();
    return db.customers.filter((c) => {
      if (customerTypeFilter !== 'all' && c.customerType !== customerTypeFilter) return false;
      if (!q) return true;
      return (
        c.id.toLowerCase().includes(q) ||
        c.nameAr.toLowerCase().includes(q) ||
        c.nameEn.toLowerCase().includes(q) ||
        c.mobile.toLowerCase().includes(q) ||
        (c.address || '').toLowerCase().includes(q)
      );
    });
  }, [db.customers, customerSearch, customerTypeFilter]);

  const openEditModal = (customer: Customer) => {
    if (!canEditCustomers) {
      showToast(
        t(
          'تعديل بيانات العملاء متاح لمدير النظام أو المستخدمين المخولين فقط',
          'Customer editing is restricted to System Administrator or authorized managers'
        ),
        'warning'
      );
      return;
    }
    setEditingCustomerId(customer.id);
    setSyncHistoricalRecords(true);
    setEditForm({
      nameAr: customer.nameAr,
      nameEn: customer.nameEn,
      mobile: customer.mobile,
      email: customer.email || '',
      groupId: customer.groupId || db.customerGroups[0]?.id || '1',
      customerType: customer.customerType,
      accountCode: customer.accountCode || '',
      creditLimit: customer.creditLimit,
      creditPin: customer.creditPin || '',
      loyaltyProgramId: customer.loyaltyProgramId || '',
      discountCardNo: customer.discountCardNo || '',
      address: customer.address || '',
      idType: customer.idType || 'بطاقة شخصية',
      idNumber: customer.idNumber || '',
      isStopped: Boolean(customer.isStopped),
    });
  };

  const handleSaveCustomerEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingCustomerId) return;

    const previewResult = updateCustomerInDatabase({
      db,
      customerId: editingCustomerId,
      patch: editForm,
      actorUser: currentUser,
      syncHistoricalRecords,
    });

    if (!previewResult.ok) {
      showToast(isAr ? previewResult.errorAr : previewResult.errorEn, 'error');
      return;
    }

    await updateDb((prev) => {
      const nextResult = updateCustomerInDatabase({
        db: prev,
        customerId: editingCustomerId,
        patch: editForm,
        actorUser: currentUser,
        syncHistoricalRecords,
      });
      return nextResult.ok ? nextResult.db : prev;
    });

    showToast(
      t(
        `تم تحديث بيانات العميل "${previewResult.updatedCustomer.nameAr}" بنجاح`,
        `Updated customer "${previewResult.updatedCustomer.nameEn}" successfully`
      ),
      'success'
    );
    setEditingCustomerId(null);
  };

  const handleAddGroup = async () => {
    if (!groupName.trim()) return;
    await updateDb((prev) => ({
      ...prev,
      customerGroups: [
        ...prev.customerGroups,
        { id: String(prev.customerGroups.length + 1), nameAr: groupName.trim(), nameEn: groupName.trim(), sendSms: true },
      ],
    }));
    setGroupName('');
    showToast(t('تم إضافة مجموعة العملاء', 'Customer group added'), 'success');
  };

  const handleAddCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCustomer.nameAr.trim()) return;
    const cleanMobile = newCustomer.mobile.trim();
    if (cleanMobile && db.customers.some((c) => c.mobile.trim() === cleanMobile)) {
      showToast(t('رقم الهاتف مسجل مسبقاً لعميل آخر', 'Mobile number is already assigned to another customer'), 'error');
      return;
    }
    const id = String(10000 + db.customers.length + 1);
    const created: Customer = {
      id,
      mobile: cleanMobile,
      nameAr: newCustomer.nameAr.trim(),
      nameEn: newCustomer.nameAr.trim(),
      email: '',
      groupId: newCustomer.groupId,
      branchId: currentBranch?.id || '1',
      customerType: newCustomer.customerType,
      accountCode:
        newCustomer.customerType === 'credit'
          ? db.intermediateAccounts.creditCustomerIntermediateAccount
          : '',
      creditLimit: newCustomer.creditLimit,
      currentBalance: 0,
      creditPin: newCustomer.creditPin,
      loyaltyProgramId: newCustomer.loyaltyProgramId,
      loyaltyActivationDate: new Date().toISOString().slice(0, 10),
      loyaltyPointsBalance: 0,
      loyaltyTotalEarned: 0,
      loyaltyTotalRedeemed: 0,
      discountCardNo: newCustomer.discountCardNo,
      address: newCustomer.address,
      idType: 'هوية وطنية',
      idNumber: newCustomer.idNumber,
      idIssueDate: '',
      idExpiryDate: '',
      idIssuePlace: '',
      isStopped: false,
      extraFields: {},
    };
    await updateDb((prev) => ({ ...prev, customers: [created, ...prev.customers] }));
    setNewCustomer((p) => ({ ...p, nameAr: '', mobile: '', address: '', idNumber: '' }));
    showToast(t(`تم حفظ العميل رقم ${id}`, `Customer ${id} saved`), 'success');
  };

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Users className="w-5 h-5 text-blue-700" />
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-display font-bold text-base text-slate-900">
                {t('مجموعات وبيانات عملاء نقاط البيع (POSI009 / POSI010)', 'Customer Groups & Master Data (POSI009 / POSI010)')}
              </h2>
              {canEditCustomers ? (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  {t('صلاحية التعديل مفعّلة (مدير النظام)', 'Edit Enabled (System Admin)')}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-800 border border-amber-200">
                  <Lock className="w-3.5 h-3.5" />
                  {t('تعديل بيانات العملاء محصور بمدير النظام', 'Customer Edit Restricted to System Admin')}
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              {t('إدارة وتعديل بيانات العملاء النقديين والآجلين وأرقام الهاتف وبطائق الخصم وبرنامج نقاطي والرقم السري', 'Manage & edit cash/credit customers, phone numbers, credit limits, PINs, loyalty programs, and discount cards')}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 text-xs">
          <input
            type="text"
            value={groupName}
            onChange={(e) => setGroupName(e.target.value)}
            placeholder={t('مجموعة عملاء جديدة...', 'New group name...')}
            className="px-2.5 py-1.5 border border-slate-300 rounded-lg"
          />
          <button
            type="button"
            onClick={handleAddGroup}
            className="px-3 py-1.5 bg-slate-800 text-white rounded-lg font-medium"
          >
            {t('إضافة مجموعة', 'Add Group')}
          </button>
        </div>
      </div>

      <form onSubmit={handleAddCustomer} className="bg-white border border-slate-200 rounded-xl p-4 grid grid-cols-1 md:grid-cols-6 gap-3 text-xs">
        <input
          type="text"
          required
          value={newCustomer.nameAr}
          onChange={(e) => setNewCustomer({ ...newCustomer, nameAr: e.target.value })}
          placeholder={t('اسم العميل *', 'Customer Name *')}
          className="px-2.5 py-2 border border-slate-300 rounded-lg"
        />
        <input
          type="text"
          value={newCustomer.mobile}
          onChange={(e) => setNewCustomer({ ...newCustomer, mobile: e.target.value })}
          placeholder={t('رقم الجوال / الهاتف', 'Mobile / Phone')}
          className="px-2.5 py-2 border border-slate-300 rounded-lg font-mono-num"
        />
        <select
          value={newCustomer.customerType}
          onChange={(e) => setNewCustomer({ ...newCustomer, customerType: e.target.value as Customer['customerType'] })}
          className="px-2.5 py-2 border border-slate-300 rounded-lg"
        >
          <option value="cash">{t('عميل نقدي / نقاطي', 'Cash / Loyalty')}</option>
          <option value="credit">{t('عميل آجل', 'Credit Customer')}</option>
        </select>
        <input
          type="number"
          value={newCustomer.creditLimit}
          onChange={(e) => setNewCustomer({ ...newCustomer, creditLimit: Number(e.target.value) })}
          placeholder={t('سقف الائتمان', 'Credit Limit')}
          className="px-2.5 py-2 border border-slate-300 rounded-lg font-mono-num"
        />
        <select
          value={newCustomer.loyaltyProgramId}
          onChange={(e) => setNewCustomer({ ...newCustomer, loyaltyProgramId: e.target.value })}
          className="px-2.5 py-2 border border-slate-300 rounded-lg"
        >
          <option value="">{t('بدون برنامج نقاطي', 'No Loyalty')}</option>
          {db.loyaltyPrograms.map((lp) => (
            <option key={lp.id} value={lp.id}>{lp[isAr ? 'nameAr' : 'nameEn']}</option>
          ))}
        </select>
        <button
          type="submit"
          className="py-2 bg-blue-700 hover:bg-blue-800 text-white rounded-lg font-semibold flex items-center justify-center gap-1"
        >
          <Plus className="w-4 h-4" />
          <span>{t('إضافة العميل', 'Add Customer')}</span>
        </button>
      </form>

      {/* Search & Filter Toolbar */}
      <div className="bg-white border border-slate-200 rounded-xl p-3 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="relative flex-1 min-w-[220px] max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute top-2.5 start-3" />
          <input
            type="text"
            value={customerSearch}
            onChange={(e) => setCustomerSearch(e.target.value)}
            placeholder={t('بحث باسم العميل أو رقم الهاتف أو رقم العميل...', 'Search by customer name, phone, or ID...')}
            className="w-full ps-9 pe-3 py-2 border border-slate-300 rounded-lg"
          />
        </div>
        <div className="flex items-center gap-1.5">
          {(
            [
              { id: 'all', label: t('الكل', 'All') },
              { id: 'cash', label: t('نقدي', 'Cash') },
              { id: 'credit', label: t('آجل', 'Credit') },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setCustomerTypeFilter(f.id)}
              className={`px-3 py-1.5 rounded-lg font-semibold ${
                customerTypeFilter === f.id
                  ? 'bg-slate-900 text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              {f.label}
            </button>
          ))}
          <span className="ms-2 text-slate-500 font-mono-num">
            {filteredCustomers.length} / {db.customers.length}
          </span>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
        <table className="w-full text-xs">
          <thead className="bg-slate-100 border-b border-slate-200">
            <tr>
              <th className="py-2.5 px-3 text-start">{t('الرقم', 'ID')}</th>
              <th className="py-2.5 px-3 text-start">{t('اسم العميل', 'Customer Name')}</th>
              <th className="py-2.5 px-3 text-start">{t('الجوال / الهاتف', 'Mobile / Phone')}</th>
              <th className="py-2.5 px-3 text-start">{t('النوع', 'Type')}</th>
              <th className="py-2.5 px-3 text-end">{t('السقف', 'Credit Limit')}</th>
              <th className="py-2.5 px-3 text-end">{t('الرصيد القائم', 'Balance')}</th>
              <th className="py-2.5 px-3 text-end">{t('نقاطي', 'Points')}</th>
              <th className="py-2.5 px-3 text-start">{t('بطاقة خصم', 'Discount Card')}</th>
              <th className="py-2.5 px-3 text-center">{t('تحصيل الآجل', 'Settle')}</th>
              <th className="py-2.5 px-3 text-center">{t('تعديل البيانات', 'Edit')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filteredCustomers.map((c) => (
              <tr key={c.id} className={`hover:bg-slate-50 ${c.isStopped ? 'bg-red-50/40' : ''}`}>
                <td className="py-2.5 px-3 font-mono-num font-bold">{c.id}</td>
                <td className="py-2.5 px-3">
                  <div className="flex items-center gap-1.5 font-semibold text-slate-900">
                    <span>{c[isAr ? 'nameAr' : 'nameEn']}</span>
                    {c.isStopped && (
                      <span className="px-1.5 py-0.5 text-[10px] rounded bg-red-100 text-red-700 font-semibold">
                        {t('موقوف', 'Stopped')}
                      </span>
                    )}
                  </div>
                  {(c.address || c.email) && (
                    <div className="text-[11px] text-slate-500">
                      {[c.address, c.email].filter(Boolean).join(' • ')}
                    </div>
                  )}
                </td>
                <td className="py-2.5 px-3 font-mono-num">{c.mobile || '—'}</td>
                <td className="py-2.5 px-3">
                  <span
                    className={`px-2 py-0.5 rounded font-semibold ${
                      c.customerType === 'credit'
                        ? 'bg-amber-100 text-amber-800'
                        : 'bg-slate-100 text-slate-700'
                    }`}
                  >
                    {c.customerType === 'credit' ? t('آجل', 'Credit') : t('نقدي', 'Cash')}
                  </span>
                </td>
                <td className="py-2.5 px-3 text-end font-mono-num">{c.creditLimit.toFixed(2)}</td>
                <td className="py-2.5 px-3 text-end font-mono-num font-semibold">{c.currentBalance.toFixed(2)}</td>
                <td className="py-2.5 px-3 text-end font-mono-num text-emerald-700 font-bold">{c.loyaltyPointsBalance}</td>
                <td className="py-2.5 px-3 font-mono-num">{c.discountCardNo || '—'}</td>
                <td className="py-2.5 px-3 text-center">
                  {c.currentBalance > 0 ? (
                    <button
                      type="button"
                      onClick={() => navigateTo('GLST004')}
                      className="px-2.5 py-1 bg-emerald-700 hover:bg-emerald-800 text-white rounded text-xs font-semibold"
                    >
                      {t('سداد / سند قبض', 'Collect')}
                    </button>
                  ) : (
                    <span className="text-slate-400">—</span>
                  )}
                </td>
                <td className="py-2.5 px-3 text-center">
                  {canEditCustomers ? (
                    <button
                      type="button"
                      onClick={() => openEditModal(c)}
                      data-testid={`edit-customer-${c.id}`}
                      className="inline-flex items-center gap-1 px-2.5 py-1 bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 rounded-lg font-semibold"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>{t('تعديل', 'Edit')}</span>
                    </button>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-[11px] text-slate-400">
                      <Lock className="w-3 h-3" />
                      <span>{t('للمدير', 'Admin')}</span>
                    </span>
                  )}
                </td>
              </tr>
            ))}
            {filteredCustomers.length === 0 && (
              <tr>
                <td colSpan={10} className="py-6 text-center text-slate-500">
                  {t('لا توجد نتائج مطابقة للبحث', 'No matching customers found')}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Edit Customer Modal (System Administrator / Authorized Manager) */}
      {editingCustomer && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label={t('تعديل بيانات العميل', 'Edit Customer Data')}
        >
          <div className="bg-white border border-slate-200 rounded-2xl shadow-xl w-full max-w-3xl max-h-[90vh] overflow-y-auto">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50 rounded-t-2xl">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-blue-700 text-white flex items-center justify-center">
                  <Edit3 className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-display font-bold text-sm text-slate-900">
                    {t('تعديل بيانات العميل', 'Edit Customer Data')} —{' '}
                    <span className="font-mono-num text-blue-700">#{editingCustomer.id}</span>
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    {t(
                      'تحديث الاسم ورقم الهاتف والعنوان وإعدادات الائتمان ونقاطي مع الحفاظ على الرصيد القائم',
                      'Update name, phone, address, credit, and loyalty settings while preserving balances'
                    )}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setEditingCustomerId(null)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-200"
                aria-label={t('إغلاق', 'Close')}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveCustomerEdit} className="p-5 space-y-4 text-xs">
              {/* Read-only Financial & Loyalty Summary */}
              <div className="grid grid-cols-3 gap-3 bg-slate-50 border border-slate-200 rounded-xl p-3">
                <div>
                  <div className="text-[11px] text-slate-500">{t('رقم العميل', 'Customer ID')}</div>
                  <div className="font-mono-num font-bold text-slate-900">{editingCustomer.id}</div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-500">{t('الرصيد القائم (ذمم)', 'Current Balance')}</div>
                  <div className="font-mono-num font-bold text-slate-900">{editingCustomer.currentBalance.toFixed(2)}</div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-500">{t('رصيد نقاطي', 'Loyalty Points')}</div>
                  <div className="font-mono-num font-bold text-emerald-700">{editingCustomer.loyaltyPointsBalance}</div>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-700 font-semibold mb-1">
                    {t('اسم العميل بالعربي *', 'Customer Name (Arabic) *')}
                  </label>
                  <input
                    type="text"
                    required
                    value={editForm.nameAr}
                    onChange={(e) => setEditForm({ ...editForm, nameAr: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-slate-700 font-semibold mb-1">
                    {t('اسم العميل بالإنجليزي', 'Customer Name (English)')}
                  </label>
                  <input
                    type="text"
                    value={editForm.nameEn}
                    onChange={(e) => setEditForm({ ...editForm, nameEn: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-slate-700 font-semibold mb-1">
                    {t('رقم الهاتف / الجوال', 'Phone / Mobile Number')}
                  </label>
                  <input
                    type="text"
                    value={editForm.mobile}
                    onChange={(e) => setEditForm({ ...editForm, mobile: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-num focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-slate-700 font-semibold mb-1">
                    {t('البريد الإلكتروني', 'Email')}
                  </label>
                  <input
                    type="email"
                    value={editForm.email}
                    onChange={(e) => setEditForm({ ...editForm, email: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div className="md:col-span-2">
                  <label className="block text-slate-700 font-semibold mb-1">
                    {t('العنوان', 'Address')}
                  </label>
                  <input
                    type="text"
                    value={editForm.address}
                    onChange={(e) => setEditForm({ ...editForm, address: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div>
                  <label className="block text-slate-700 font-semibold mb-1">
                    {t('مجموعة العملاء', 'Customer Group')}
                  </label>
                  <select
                    value={editForm.groupId}
                    onChange={(e) => setEditForm({ ...editForm, groupId: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  >
                    {db.customerGroups.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g[isAr ? 'nameAr' : 'nameEn']}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-slate-700 font-semibold mb-1">
                    {t('نوع العميل', 'Customer Type')}
                  </label>
                  <select
                    value={editForm.customerType}
                    onChange={(e) =>
                      setEditForm({ ...editForm, customerType: e.target.value as Customer['customerType'] })
                    }
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  >
                    <option value="cash">{t('عميل نقدي / نقاطي', 'Cash / Loyalty')}</option>
                    <option value="credit">{t('عميل آجل', 'Credit Customer')}</option>
                  </select>
                </div>
                <div>
                  <label className="block text-slate-700 font-semibold mb-1">
                    {t('سقف الائتمان', 'Credit Limit')}
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={editForm.creditLimit}
                    onChange={(e) => setEditForm({ ...editForm, creditLimit: Number(e.target.value) })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-slate-700 font-semibold mb-1">
                    {t('الرقم السري للآجل', 'Credit PIN')}
                  </label>
                  <input
                    type="text"
                    value={editForm.creditPin}
                    onChange={(e) => setEditForm({ ...editForm, creditPin: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-slate-700 font-semibold mb-1">
                    {t('رقم الحساب المحاسبي', 'GL Account Code')}
                  </label>
                  <input
                    type="text"
                    value={editForm.accountCode}
                    onChange={(e) => setEditForm({ ...editForm, accountCode: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-slate-700 font-semibold mb-1">
                    {t('برنامج نقاطي', 'Loyalty Program')}
                  </label>
                  <select
                    value={editForm.loyaltyProgramId}
                    onChange={(e) => setEditForm({ ...editForm, loyaltyProgramId: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  >
                    <option value="">{t('بدون برنامج نقاطي', 'No Loyalty')}</option>
                    {db.loyaltyPrograms.map((lp) => (
                      <option key={lp.id} value={lp.id}>
                        {lp[isAr ? 'nameAr' : 'nameEn']}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-slate-700 font-semibold mb-1">
                    {t('بطاقة الخصم', 'Discount Card No')}
                  </label>
                  <input
                    type="text"
                    value={editForm.discountCardNo}
                    onChange={(e) => setEditForm({ ...editForm, discountCardNo: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-slate-700 font-semibold mb-1">
                    {t('نوع الهوية', 'ID Type')}
                  </label>
                  <input
                    type="text"
                    value={editForm.idType}
                    onChange={(e) => setEditForm({ ...editForm, idType: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-slate-700 font-semibold mb-1">
                    {t('رقم الهوية / السجل', 'ID / CR Number')}
                  </label>
                  <input
                    type="text"
                    value={editForm.idNumber}
                    onChange={(e) => setEditForm({ ...editForm, idNumber: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-num"
                  />
                </div>
              </div>

              <div className="space-y-2 pt-2 border-t border-slate-200">
                <label className="flex items-center gap-2 cursor-pointer text-slate-700">
                  <input
                    type="checkbox"
                    checked={syncHistoricalRecords}
                    onChange={(e) => setSyncHistoricalRecords(e.target.checked)}
                    className="rounded border-slate-300 text-blue-700"
                  />
                  <span>
                    {t(
                      'تحديث اسم العميل ورقم الهاتف في الفواتير وسندات القبض المرتبطة به',
                      'Sync updated customer name and phone on linked invoices and receipts'
                    )}
                  </span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer text-red-700 font-medium">
                  <input
                    type="checkbox"
                    checked={editForm.isStopped}
                    onChange={(e) => setEditForm({ ...editForm, isStopped: e.target.checked })}
                    className="rounded border-slate-300 text-red-600"
                  />
                  <span>{t('إيقاف التعامل مع العميل مؤقتاً (موقوف)', 'Suspend / Stop Customer Account')}</span>
                </label>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setEditingCustomerId(null)}
                  className="px-4 py-2 rounded-lg border border-slate-300 text-slate-700 font-semibold hover:bg-slate-50"
                >
                  {t('إلغاء', 'Cancel')}
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white font-semibold flex items-center gap-1.5"
                >
                  <Save className="w-4 h-4" />
                  <span>{t('حفظ التعديلات', 'Save Changes')}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
