import crypto from 'crypto';
import express, { type Request, type Response, type NextFunction } from 'express';
import type {
  Account,
  Customer,
  InvoiceLine,
  Item,
  PosDatabase,
  PosUser,
  SalesInvoice,
  SalesReturn,
} from '../types/pos';
import {
  applyInventoryItemUpdate,
  calculateInvoiceTotals,
  canUserEditCompanyBranding,
  canUserEditCustomers,
  canUserManageUsers,
  computeLineAmounts,
  computeSalesDashboardAnalytics,
  computeSalesRevenueReport,
  createExpenseDisbursementVoucherAndJournal,
  createUserAccount,
  deductInvoiceStockFromItems,
  evaluateInventoryAlerts,
  generateDocumentNumber,
  getEffectiveExpenseAccounts,
  getEffectiveInvoiceDate,
  getItemStockStatus,
  getItemTotalStock,
  getPeriodDateRange,
  restoreReturnStockToItems,
  round2,
  round3,
  updateCompanyBrandingInDatabase,
  updateCustomerInDatabase,
  validateItemCardPricing,
} from './posEngine';

const EPHEMERAL_SECRET = crypto.randomBytes(32);

function getSigningSecret(): Buffer {
  const configured = process.env.MOBILE_AUTH_SECRET?.trim();
  if (configured && configured.length >= 16) {
    return Buffer.from(configured, 'utf8');
  }
  return EPHEMERAL_SECRET;
}

export interface MobileTokenPayload {
  sub: string;
  branchId: string;
  unit: string;
  iat: number;
  exp: number;
}

export function signMobileToken(payload: Omit<MobileTokenPayload, 'iat' | 'exp'>, ttlSeconds = 60 * 60 * 24 * 7): string {
  const now = Math.floor(Date.now() / 1000);
  const fullPayload: MobileTokenPayload = {
    ...payload,
    iat: now,
    exp: now + ttlSeconds,
  };
  const encoded = Buffer.from(JSON.stringify(fullPayload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifyMobileToken(token: string): MobileTokenPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, providedSig] = parts;
  if (!encoded || !providedSig) return null;

  const expectedSig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(encoded)
    .digest('base64url');

  const a = Buffer.from(providedSig, 'utf8');
  const b = Buffer.from(expectedSig, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as MobileTokenPayload;
    if (!parsed || typeof parsed.sub !== 'string' || typeof parsed.exp !== 'number') {
      return null;
    }
    if (Math.floor(Date.now() / 1000) > parsed.exp) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function sanitizeUserForClient(user: PosUser): Omit<PosUser, 'password'> {
  const { password: _omitted, ...safe } = user;
  return safe;
}

function hasScreenPermission(
  user: PosUser,
  screenId: string,
  action: 'include' | 'add' | 'edit' | 'view' = 'include'
): boolean {
  if (user.id === '1') return true;
  const perm = user.screenPermissions?.find((p) => p.screenId === screenId);
  if (!perm || !perm.include) return false;
  return Boolean(perm[action]);
}

function buildPublicBranding(db: PosDatabase) {
  return {
    accountingUnit: db.accountingUnit,
    companyNameAr: db.companyNameAr,
    companyNameEn: db.companyNameEn,
    companyLogoUrl: db.companyLogoUrl || '',
    companyTaglineAr: db.companyTaglineAr || '',
    companyTaglineEn: db.companyTaglineEn || '',
    companyTaxNumber: db.companyTaxNumber || '',
    companyPhone: db.companyPhone || '',
    companyAddress: db.companyAddress || '',
    defaultCurrencyCode: db.variables?.defaultCurrencyCode || 'YER',
    branches: (db.branches || []).map((b) => ({
      id: b.id,
      nameAr: b.nameAr,
      nameEn: b.nameEn,
    })),
    currencies: (db.currencies || []).map((c) => ({
      code: c.code,
      nameAr: c.nameAr,
      nameEn: c.nameEn,
      symbol: c.symbol,
      exchangeRate: c.posExchangeRate || c.exchangeRate || 1,
    })),
  };
}

interface AuthedRequest extends Request {
  authPayload?: MobileTokenPayload;
  authUser?: PosUser;
  authDb?: PosDatabase;
}

export function createMobileApiRouter(deps: {
  readDb: () => PosDatabase;
  writeDb: (db: PosDatabase) => void;
}) {
  const router = express.Router();

  const requireAuth = (req: AuthedRequest, res: Response, next: NextFunction) => {
    const header = req.headers.authorization || '';
    const match = /^Bearer\s+(.+)$/i.exec(header.trim());
    if (!match) {
      res.status(401).json({ error: 'يرجى تسجيل الدخول أولاً', errorEn: 'Authentication required' });
      return;
    }
    const payload = verifyMobileToken(match[1]);
    if (!payload) {
      res.status(401).json({ error: 'انتهت صلاحية الجلسة، أعد تسجيل الدخول', errorEn: 'Invalid or expired session token' });
      return;
    }
    const db = deps.readDb();
    const user = db.users.find((u) => u.id === payload.sub && u.isActive);
    if (!user) {
      res.status(401).json({ error: 'المستخدم غير متاح أو موقوف', errorEn: 'User unavailable or inactive' });
      return;
    }
    req.authPayload = payload;
    req.authUser = user;
    req.authDb = db;
    next();
  };

  // Public Branding & Login Dropdown Info (no secrets, no users, no invoices)
  router.get('/branding', (_req, res) => {
    const db = deps.readDb();
    res.json({
      ok: true,
      branding: buildPublicBranding(db),
    });
  });

  // Native Mobile Login
  router.post('/login', (req, res) => {
    const body = (req.body || {}) as {
      accountingUnit?: string;
      userId?: string;
      password?: string;
      branchId?: string;
    };
    const db = deps.readDb();
    const unit = (body.accountingUnit || db.accountingUnit || '').trim();
    const userId = (body.userId || '').trim();
    const password = String(body.password ?? '');

    if (!userId || !password) {
      res.status(400).json({ error: 'يرجى إدخال رقم المستخدم وكلمة السر', errorEn: 'User ID and password are required' });
      return;
    }
    if (unit && unit !== db.accountingUnit) {
      res.status(401).json({ error: 'رقم الوحدة المحاسبية غير صحيح', errorEn: 'Invalid accounting unit' });
      return;
    }

    const user = db.users.find((u) => u.id === userId);
    if (!user || !user.isActive || user.password !== password) {
      res.status(401).json({ error: 'رقم المستخدم أو كلمة السر غير صحيحة', errorEn: 'Invalid credentials or inactive account' });
      return;
    }

    const branchId = body.branchId && db.branches.some((b) => b.id === body.branchId)
      ? body.branchId
      : user.branchId || db.branches[0]?.id || '1';

    const token = signMobileToken({
      sub: user.id,
      branchId,
      unit: db.accountingUnit,
    });

    res.json({
      ok: true,
      token,
      user: sanitizeUserForClient(user),
      branding: buildPublicBranding(db),
      capabilities: {
        canEditBranding: canUserEditCompanyBranding(user),
        canEditCustomers: canUserEditCustomers(user),
        canManageUsers: canUserManageUsers(user),
      },
    });
  });

  // Protected Bootstrap Summary
  router.get('/bootstrap', requireAuth, (req: AuthedRequest, res) => {
    const db = req.authDb!;
    const user = req.authUser!;
    const today = new Date().toISOString().slice(0, 10);
    const monthRange = getPeriodDateRange('month', today);
    const monthReport = computeSalesRevenueReport({
      invoices: db.invoices,
      returns: db.returns,
      expenseVouchers: db.expenseVouchers || [],
      fromDate: monthRange.fromDate,
      toDate: monthRange.toDate,
    });
    const alerts = evaluateInventoryAlerts(db.items);
    const machine = db.machines.find((m) => m.id === user.machineId) || db.machines[0] || null;
    const branch = db.branches.find((b) => b.id === (req.authPayload?.branchId || user.branchId)) || db.branches[0] || null;

    res.json({
      ok: true,
      branding: buildPublicBranding(db),
      user: sanitizeUserForClient(user),
      capabilities: {
        canEditBranding: canUserEditCompanyBranding(user),
        canEditCustomers: canUserEditCustomers(user),
        canManageUsers: canUserManageUsers(user),
      },
      branch,
      machine,
      warehouses: db.warehouses,
      cashboxes: db.cashboxes,
      creditCardTypes: db.creditCardTypes,
      expenseAccounts: getEffectiveExpenseAccounts(db.accounts),
      summary: {
        itemsCount: db.items.length,
        customersCount: db.customers.length,
        invoicesCount: db.invoices.length,
        returnsCount: db.returns.length,
        reorderAlertCount: alerts.alertCount,
        outOfStockCount: alerts.outOfStockCount,
        monthTotalSales: monthReport.totalSales,
        monthTotalReturns: monthReport.totalReturns,
        monthNetRevenue: monthReport.netRevenueInclVat,
        monthExpenses: monthReport.expensesTotal,
        monthNetProfit: monthReport.netProfit,
      },
    });
  });

  // Update Store Identity & Logo (System Admin Only)
  router.put('/branding', requireAuth, (req: AuthedRequest, res) => {
    const db = req.authDb!;
    const user = req.authUser!;
    const body = (req.body || {}) as {
      companyNameAr?: string;
      companyNameEn?: string;
      companyLogoUrl?: string;
      companyTaglineAr?: string;
      companyTaglineEn?: string;
      companyTaxNumber?: string;
      companyPhone?: string;
      companyAddress?: string;
    };

    const result = updateCompanyBrandingInDatabase({
      db,
      actorUser: user,
      patch: {
        companyNameAr: String(body.companyNameAr || ''),
        companyNameEn: body.companyNameEn,
        companyLogoUrl: body.companyLogoUrl,
        companyTaglineAr: body.companyTaglineAr,
        companyTaglineEn: body.companyTaglineEn,
        companyTaxNumber: body.companyTaxNumber,
        companyPhone: body.companyPhone,
        companyAddress: body.companyAddress,
      },
    });

    if (!result.ok) {
      res.status(canUserEditCompanyBranding(user) ? 400 : 403).json({
        error: result.errorAr,
        errorEn: result.errorEn,
      });
      return;
    }

    deps.writeDb(result.db);
    res.json({
      ok: true,
      branding: buildPublicBranding(result.db),
    });
  });

  // Items List + Alerts
  router.get('/items', requireAuth, (req: AuthedRequest, res) => {
    const db = req.authDb!;
    const alerts = evaluateInventoryAlerts(db.items);
    const q = String(req.query.q || '').trim().toLowerCase();

    const items = db.items
      .filter((it) => {
        if (!q) return true;
        return (
          it.id.toLowerCase().includes(q) ||
          it.nameAr.toLowerCase().includes(q) ||
          it.nameEn.toLowerCase().includes(q) ||
          it.units.some((u) => u.barcode.toLowerCase().includes(q))
        );
      })
      .map((it) => ({
        ...it,
        totalStock: getItemTotalStock(it, 'ALL'),
        stockStatus: getItemStockStatus(it, 'ALL'),
      }));

    res.json({
      ok: true,
      items,
      alerts: {
        alertCount: alerts.alertCount,
        lowStockCount: alerts.lowStockCount,
        outOfStockCount: alerts.outOfStockCount,
        totalStockValue: alerts.totalStockValue,
      },
    });
  });

  // Add New Item
  router.post('/items', requireAuth, (req: AuthedRequest, res) => {
    const db = req.authDb!;
    const user = req.authUser!;
    if (!hasScreenPermission(user, 'ERPINV', 'add') && !hasScreenPermission(user, 'INVMGT', 'add')) {
      res.status(403).json({ error: 'لا تملك صلاحية إضافة أصناف', errorEn: 'Permission denied to add items' });
      return;
    }

    const body = (req.body || {}) as {
      id?: string;
      nameAr?: string;
      nameEn?: string;
      cost?: number;
      retailPrice?: number;
      unitNameAr?: string;
      unitNameEn?: string;
      unitId?: string;
      factor?: number;
      barcode?: string;
      initialStock?: number;
      reorderLevel?: number;
      isWeighted?: boolean;
      vatRatePct?: number;
      warehouseId?: string;
      allowBelowCost?: boolean;
    };

    const nextSeq = db.items.length + 1;
    const itemId = (body.id || `001-${String(nextSeq).padStart(4, '0')}`).trim();
    if (db.items.some((i) => i.id === itemId)) {
      res.status(400).json({ error: `رقم الصنف (${itemId}) موجود مسبقاً`, errorEn: 'Item ID already exists' });
      return;
    }

    const cost = round2(Math.max(0, Number(body.cost || 0)));
    const factor = Math.max(0.001, Number(body.factor || 1));
    const unitNameAr = (body.unitNameAr || (body.isWeighted ? 'كيلو جرام' : 'حبة')).trim();
    const unitNameEn = (body.unitNameEn || (body.isWeighted ? 'Kilogram' : 'Piece')).trim();
    const unitId = (body.unitId || (body.isWeighted ? 'KG' : 'PCS')).trim().toUpperCase();
    const barcode = (body.barcode || `628100${String(nextSeq).padStart(5, '0')}`).trim();
    const retailPrice = round2(Number(body.retailPrice || 0));

    const newItem: Item = {
      id: itemId,
      nameAr: (body.nameAr || '').trim(),
      nameEn: (body.nameEn || body.nameAr || '').trim(),
      groupId: '1',
      groupNameAr: 'أصناف عامة',
      groupNameEn: 'General Items',
      cost,
      vatRatePct: Math.max(0, Number(body.vatRatePct || 0)),
      defaultDiscountPct: 0,
      isWeighted: Boolean(body.isWeighted) || unitId === 'KG',
      units: [
        {
          unitId,
          unitNameAr,
          unitNameEn,
          factor,
          barcode,
          prices: {
            1: retailPrice,
            2: round2(retailPrice * 0.95),
            3: round2(retailPrice * 0.92),
          },
          minPrice: 0,
          maxPrice: 0,
        },
      ],
      stockByWarehouse: {
        [body.warehouseId || db.warehouses[0]?.id || '1']: round3(Math.max(0, Number(body.initialStock || 0))),
      },
      reorderLevel: round3(Math.max(0, Number(body.reorderLevel ?? 10))),
    };

    const validation = validateItemCardPricing(newItem, { allowSellBelowCost: Boolean(body.allowBelowCost) });
    if (!validation.valid) {
      res.status(400).json({ error: validation.errorAr, errorEn: validation.errorEn });
      return;
    }

    const nextDb: PosDatabase = {
      ...db,
      items: [newItem, ...db.items],
    };
    deps.writeDb(nextDb);
    res.status(201).json({
      ok: true,
      item: {
        ...newItem,
        totalStock: getItemTotalStock(newItem, 'ALL'),
        stockStatus: getItemStockStatus(newItem, 'ALL'),
      },
    });
  });

  // Update Item Cost / Stock / Reorder Level
  router.patch('/items/:id', requireAuth, (req: AuthedRequest, res) => {
    const db = req.authDb!;
    const user = req.authUser!;
    if (!hasScreenPermission(user, 'INVMGT', 'edit') && !hasScreenPermission(user, 'ERPINV', 'edit')) {
      res.status(403).json({ error: 'لا تملك صلاحية تعديل المخزون أو التكاليف', errorEn: 'Permission denied' });
      return;
    }

    const itemId = req.params.id;
    const targetItem = db.items.find((i) => i.id === itemId);
    if (!targetItem) {
      res.status(404).json({ error: 'الصنف غير موجود', errorEn: 'Item not found' });
      return;
    }

    const body = (req.body || {}) as {
      newCost?: number;
      newReorderLevel?: number;
      warehouseId?: string;
      newWarehouseStock?: number;
      newRetailPrice?: number;
      reason?: string;
    };

    const whId = body.warehouseId || db.warehouses[0]?.id || '1';
    const wh = db.warehouses.find((w) => w.id === whId);

    const invUpdate = applyInventoryItemUpdate({
      items: db.items,
      itemId,
      newCost: typeof body.newCost === 'number' ? body.newCost : undefined,
      newReorderLevel: typeof body.newReorderLevel === 'number' ? body.newReorderLevel : undefined,
      warehouseId: typeof body.newWarehouseStock === 'number' ? whId : undefined,
      warehouseNameAr: wh?.nameAr,
      newWarehouseStock: typeof body.newWarehouseStock === 'number' ? body.newWarehouseStock : undefined,
      reason: body.reason,
      userId: user.id,
      userName: user.nameAr,
    });

    let updatedItems = invUpdate.items;
    if (typeof body.newRetailPrice === 'number' && body.newRetailPrice > 0) {
      updatedItems = updatedItems.map((it) =>
        it.id === itemId
          ? {
              ...it,
              units: it.units.map((u, idx) =>
                idx === 0 ? { ...u, prices: { ...u.prices, 1: round2(body.newRetailPrice!) } } : u
              ),
            }
          : it
      );
    }

    const nextDb: PosDatabase = {
      ...db,
      items: updatedItems,
      inventoryAdjustments: [...invUpdate.records, ...(db.inventoryAdjustments || [])],
    };
    deps.writeDb(nextDb);
    const updatedItem = updatedItems.find((i) => i.id === itemId)!;
    res.json({
      ok: true,
      item: {
        ...updatedItem,
        totalStock: getItemTotalStock(updatedItem, 'ALL'),
        stockStatus: getItemStockStatus(updatedItem, 'ALL'),
      },
    });
  });

  // Invoices List
  router.get('/invoices', requireAuth, (req: AuthedRequest, res) => {
    const db = req.authDb!;
    const q = String(req.query.q || '').trim().toLowerCase();
    const list = db.invoices.filter((inv) => {
      if (!q) return true;
      return (
        inv.invoiceNo.toLowerCase().includes(q) ||
        (inv.payment?.customerName || '').toLowerCase().includes(q) ||
        inv.userName.toLowerCase().includes(q)
      );
    });
    res.json({ ok: true, invoices: list });
  });

  // Create & Save Paid POS Sales Invoice (real stock deduction + sequence increment)
  router.post('/invoices', requireAuth, (req: AuthedRequest, res) => {
    const db = req.authDb!;
    const user = req.authUser!;
    if (!hasScreenPermission(user, 'POST001', 'add')) {
      res.status(403).json({ error: 'لا تملك صلاحية إصدار فواتير مبيعات', errorEn: 'Permission denied' });
      return;
    }

    const body = (req.body || {}) as {
      lines?: Array<{
        itemId: string;
        unitId?: string;
        qty: number;
        discountPct?: number;
        unitPriceOverride?: number;
      }>;
      paymentMethod?: 'cash' | 'credit' | 'card';
      customerId?: string;
      invoiceDiscountPct?: number;
      notes?: string;
      printTemplate?: 'thermal' | 'a4';
      currencyCode?: string;
      cashPaid?: number;
    };

    const reqLines = body.lines || [];
    if (reqLines.length === 0) {
      res.status(400).json({ error: 'لا توجد أصناف في الفاتورة', errorEn: 'Invoice must include at least one item' });
      return;
    }

    const branchId = req.authPayload?.branchId || user.branchId || db.branches[0]?.id || '1';
    const machine = db.machines.find((m) => m.id === user.machineId) || db.machines[0];
    const warehouseId = machine?.defaultWarehouseId || db.warehouses[0]?.id || '1';
    const currencyCode = body.currencyCode || machine?.defaultCurrencyCode || db.variables.defaultCurrencyCode || 'YER';
    const currency = db.currencies.find((c) => c.code === currencyCode) || db.currencies[0];
    const exchangeRate = currency?.posExchangeRate || currency?.exchangeRate || 1;
    const vatCalcMethod = machine?.vatCalcMethod || 'exclusive';
    const useVat = machine?.useVat ?? true;

    const invoiceLines: InvoiceLine[] = [];
    for (let idx = 0; idx < reqLines.length; idx++) {
      const rl = reqLines[idx];
      const item = db.items.find((i) => i.id === rl.itemId);
      if (!item) {
        res.status(404).json({ error: `الصنف (${rl.itemId}) غير موجود`, errorEn: `Item ${rl.itemId} not found` });
        return;
      }
      const unit =
        item.units.find((u) => u.unitId === rl.unitId) ||
        item.units[0];
      if (!unit) {
        res.status(400).json({ error: `لا توجد وحدة معرفة للصنف (${item.nameAr})`, errorEn: 'Item has no sales unit' });
        return;
      }
      const qty = round3(Number(rl.qty || 0));
      if (!Number.isFinite(qty) || qty <= 0) {
        res.status(400).json({ error: `كمية الصنف (${item.nameAr}) يجب أن تكون أكبر من صفر`, errorEn: 'Quantity must be positive' });
        return;
      }

      const unitPrice =
        typeof rl.unitPriceOverride === 'number' && rl.unitPriceOverride > 0
          ? round2(rl.unitPriceOverride)
          : round2(unit.prices[machine?.priceLevelId || 1] || unit.prices[1] || 0);

      const discPct = Math.max(0, Math.min(100, Number(rl.discountPct || 0)));
      const amounts = computeLineAmounts({
        qty,
        unitPrice,
        discountPct: discPct,
        vatRatePct: item.vatRatePct || 0,
        useVat,
        vatCalcMethod,
        discountRounding: db.variables.itemDiscountRounding,
      });

      invoiceLines.push({
        lineId: `${Date.now()}-${idx + 1}`,
        itemId: item.id,
        itemNameAr: item.nameAr,
        itemNameEn: item.nameEn,
        unitId: unit.unitId,
        unitNameAr: unit.unitNameAr,
        unitNameEn: unit.unitNameEn,
        unitFactor: unit.factor,
        qty,
        freeQty: 0,
        unitPrice,
        costPerUnit: item.cost,
        discountPct: discPct,
        discountAmount: amounts.discountAmount,
        vatRatePct: item.vatRatePct || 0,
        vatAmount: amounts.vatAmount,
        lineTotalGross: amounts.lineTotalGross,
        lineTotalNet: amounts.lineTotalNet,
        barcode: unit.barcode,
      });
    }

    const totals = calculateInvoiceTotals({
      lines: invoiceLines,
      invoiceDiscountPct: Math.max(0, Math.min(100, Number(body.invoiceDiscountPct || 0))),
      discountInputMode: 'pct',
      variables: db.variables,
    });

    const method = body.paymentMethod || 'cash';
    const customer = body.customerId ? db.customers.find((c) => c.id === body.customerId) : undefined;
    if (method === 'credit' && !customer) {
      res.status(400).json({ error: 'يجب تحديد عميل للفاتورة الآجلة', errorEn: 'Customer is required for credit sales' });
      return;
    }

    const seq = machine?.salesSeqStart || db.invoices.length + 1;
    const invoiceNo = generateDocumentNumber({
      fiscalYear: db.fiscalYear,
      serverNo: db.servers[0]?.serverNo || '1',
      machineCode: machine?.code || '001',
      userId: user.id,
      sequence: seq,
      variables: db.variables,
    });

    const nowIso = new Date().toISOString();
    const date = getEffectiveInvoiceDate(new Date(nowIso), db.variables);
    const time = nowIso.slice(11, 19);
    const totalPaid = method === 'credit' ? 0 : round2(Math.max(totals.netTotal, Number(body.cashPaid || totals.netTotal)));
    const changeReturned = method === 'credit' ? 0 : round2(Math.max(0, totalPaid - totals.netTotal));

    const newInvoice: SalesInvoice = {
      invoiceNo,
      date,
      time,
      createdAtIso: nowIso,
      branchId,
      machineId: machine?.id || '1',
      warehouseId,
      userId: user.id,
      userName: user.nameAr,
      currencyCode,
      exchangeRate,
      notes: (body.notes || '').trim(),
      lines: invoiceLines,
      totalQty: totals.totalQty,
      grossTotal: totals.grossTotal,
      itemsDiscountTotal: totals.itemsDiscountTotal,
      invoiceDiscountPct: totals.invoiceDiscountPct,
      invoiceDiscountAmount: totals.invoiceDiscountAmount,
      discountAfterTax: totals.discountAfterTax,
      totalDiscount: totals.totalDiscount,
      vatTotal: totals.vatTotal,
      roundingAdjustment: totals.roundingAdjustment,
      netTotal: totals.netTotal,
      status: 'paid',
      stockDeducted: false,
      isPosted: false,
      printCount: 1,
      printTemplate: body.printTemplate || machine?.defaultPrintTemplate || 'thermal',
      loyaltyPointsEarned: 0,
      payment: {
        method,
        customerId: customer?.id,
        customerName: customer?.nameAr,
        customerMobile: customer?.mobile,
        loyaltyPointsUsed: 0,
        loyaltyAmountRedeemed: 0,
        returnAmountUsed: 0,
        couponAmountUsed: 0,
        cashPaidInInvoiceCurrency: method === 'cash' ? totalPaid : 0,
        currencySplits: [],
        cardSplits:
          method === 'card'
            ? [
                {
                  cardTypeId: db.creditCardTypes[0]?.id || '1',
                  cardName: db.creditCardTypes[0]?.nameAr || 'بطاقة شبكة',
                  cardNumber: '',
                  amount: totals.netTotal,
                  commissionAmount: 0,
                  commissionBorneBy: 'company',
                  refNo: invoiceNo,
                },
              ]
            : [],
        totalPaid,
        changeReturned,
      },
    };

    const stockRes = deductInvoiceStockFromItems(db.items, newInvoice);
    const savedInvoice: SalesInvoice = { ...newInvoice, stockDeducted: stockRes.deducted };

    const nextCustomers =
      method === 'credit' && customer
        ? db.customers.map((c) =>
            c.id === customer.id
              ? { ...c, currentBalance: round2(c.currentBalance + round2(totals.netTotal * exchangeRate)) }
              : c
          )
        : db.customers;

    const nextMachines = db.machines.map((m) =>
      m.id === (machine?.id || '1') ? { ...m, salesSeqStart: seq + 1 } : m
    );

    const nextDb: PosDatabase = {
      ...db,
      items: stockRes.items,
      customers: nextCustomers,
      machines: nextMachines,
      invoices: [savedInvoice, ...db.invoices],
    };
    deps.writeDb(nextDb);

    res.status(201).json({
      ok: true,
      invoice: savedInvoice,
    });
  });

  // Returns List
  router.get('/returns', requireAuth, (req: AuthedRequest, res) => {
    const db = req.authDb!;
    res.json({ ok: true, returns: db.returns });
  });

  // Create Sales Return
  router.post('/returns', requireAuth, (req: AuthedRequest, res) => {
    const db = req.authDb!;
    const user = req.authUser!;
    if (!hasScreenPermission(user, 'POST002', 'add')) {
      res.status(403).json({ error: 'لا تملك صلاحية عمل مردود مبيعات', errorEn: 'Permission denied' });
      return;
    }

    const body = (req.body || {}) as {
      originalInvoiceNo?: string;
      paymentMethod?: 'cash' | 'credit';
      customerId?: string;
      notes?: string;
      lines?: Array<{ itemId: string; unitId?: string; qty: number; unitPriceOverride?: number }>;
    };

    const reqLines = body.lines || [];
    if (reqLines.length === 0) {
      res.status(400).json({ error: 'يرجى تحديد أصناف المردود', errorEn: 'Return lines required' });
      return;
    }

    const branchId = req.authPayload?.branchId || user.branchId || db.branches[0]?.id || '1';
    const machine = db.machines.find((m) => m.id === user.machineId) || db.machines[0];
    const warehouseId = machine?.defaultWarehouseId || db.warehouses[0]?.id || '1';
    const currencyCode = machine?.defaultCurrencyCode || db.variables.defaultCurrencyCode || 'YER';
    const currency = db.currencies.find((c) => c.code === currencyCode) || db.currencies[0];
    const exchangeRate = currency?.posExchangeRate || currency?.exchangeRate || 1;
    const origInv = body.originalInvoiceNo
      ? db.invoices.find((i) => i.invoiceNo === body.originalInvoiceNo)
      : undefined;

    const retLines: InvoiceLine[] = [];
    for (let idx = 0; idx < reqLines.length; idx++) {
      const rl = reqLines[idx];
      const item = db.items.find((i) => i.id === rl.itemId);
      if (!item) {
        res.status(404).json({ error: `الصنف (${rl.itemId}) غير موجود`, errorEn: 'Item not found' });
        return;
      }
      const unit = item.units.find((u) => u.unitId === rl.unitId) || item.units[0];
      if (!unit) continue;
      const qty = round3(Number(rl.qty || 0));
      if (qty <= 0) continue;
      const origLine = origInv?.lines.find((l) => l.itemId === item.id && l.unitId === unit.unitId);
      const unitPrice =
        typeof rl.unitPriceOverride === 'number' && rl.unitPriceOverride > 0
          ? round2(rl.unitPriceOverride)
          : round2(origLine?.unitPrice || unit.prices[1] || 0);
      const amounts = computeLineAmounts({
        qty,
        unitPrice,
        discountPct: 0,
        vatRatePct: item.vatRatePct || 0,
        useVat: machine?.useVat ?? true,
        vatCalcMethod: machine?.vatCalcMethod || 'exclusive',
        discountRounding: db.variables.itemDiscountRounding,
      });

      retLines.push({
        lineId: `RET-${Date.now()}-${idx + 1}`,
        itemId: item.id,
        itemNameAr: item.nameAr,
        itemNameEn: item.nameEn,
        unitId: unit.unitId,
        unitNameAr: unit.unitNameAr,
        unitNameEn: unit.unitNameEn,
        unitFactor: unit.factor,
        qty,
        freeQty: 0,
        unitPrice,
        costPerUnit: item.cost,
        discountPct: 0,
        discountAmount: 0,
        vatRatePct: item.vatRatePct || 0,
        vatAmount: amounts.vatAmount,
        lineTotalGross: amounts.lineTotalGross,
        lineTotalNet: amounts.lineTotalNet,
        barcode: unit.barcode,
      });
    }

    if (retLines.length === 0) {
      res.status(400).json({ error: 'لا توجد كميات صالحة للمردود', errorEn: 'No valid return quantities' });
      return;
    }

    const totals = calculateInvoiceTotals({
      lines: retLines,
      invoiceDiscountPct: 0,
      discountInputMode: 'pct',
      variables: db.variables,
    });

    const seq = machine?.returnSeqStart || db.returns.length + 1;
    const returnNo = `R-${generateDocumentNumber({
      fiscalYear: db.fiscalYear,
      serverNo: db.servers[0]?.serverNo || '1',
      machineCode: machine?.code || '001',
      userId: user.id,
      sequence: seq,
      variables: db.variables,
    })}`;
    const nowIso = new Date().toISOString();
    const customer = body.customerId ? db.customers.find((c) => c.id === body.customerId) : undefined;

    const newRet: SalesReturn = {
      returnNo,
      date: nowIso.slice(0, 10),
      time: nowIso.slice(11, 19),
      createdAtIso: nowIso,
      branchId,
      machineId: machine?.id || '1',
      warehouseId,
      userId: user.id,
      userName: user.nameAr,
      originalInvoiceNo: origInv?.invoiceNo || body.originalInvoiceNo,
      priceMode: origInv ? 'invoice_price' : 'current_price',
      taxPeriod: 'current',
      isPreviousYears: false,
      currencyCode,
      exchangeRate,
      notes: (body.notes || '').trim(),
      lines: retLines,
      totalQty: totals.totalQty,
      grossTotal: totals.grossTotal,
      itemsDiscountTotal: 0,
      invoiceDiscountPct: 0,
      invoiceDiscountAmount: 0,
      totalDiscount: 0,
      vatTotal: totals.vatTotal,
      netTotal: totals.netTotal,
      paymentMethod: body.paymentMethod === 'credit' ? 'credit' : 'cash',
      customerId: customer?.id,
      customerName: customer?.nameAr,
      cashPaidOut: body.paymentMethod !== 'credit',
      stockRestored: false,
      isPosted: false,
    };

    const stockRes = restoreReturnStockToItems(db.items, newRet);
    const savedReturn: SalesReturn = { ...newRet, stockRestored: stockRes.restored };
    const nextMachines = db.machines.map((m) =>
      m.id === (machine?.id || '1') ? { ...m, returnSeqStart: seq + 1 } : m
    );

    const nextDb: PosDatabase = {
      ...db,
      items: stockRes.items,
      machines: nextMachines,
      returns: [savedReturn, ...db.returns],
    };
    deps.writeDb(nextDb);

    res.status(201).json({ ok: true, salesReturn: savedReturn });
  });

  // Customers List, Add, Admin Edit
  router.get('/customers', requireAuth, (req: AuthedRequest, res) => {
    const db = req.authDb!;
    res.json({ ok: true, customers: db.customers });
  });

  router.post('/customers', requireAuth, (req: AuthedRequest, res) => {
    const db = req.authDb!;
    const user = req.authUser!;
    if (!hasScreenPermission(user, 'POSI010', 'add') && !hasScreenPermission(user, 'POST001', 'add')) {
      res.status(403).json({ error: 'لا تملك صلاحية إضافة عملاء', errorEn: 'Permission denied' });
      return;
    }

    const body = (req.body || {}) as {
      nameAr?: string;
      nameEn?: string;
      mobile?: string;
      customerType?: 'cash' | 'credit';
      creditLimit?: number;
      address?: string;
    };
    const nameAr = (body.nameAr || '').trim();
    if (!nameAr) {
      res.status(400).json({ error: 'اسم العميل مطلوب', errorEn: 'Customer name is required' });
      return;
    }
    const mobile = (body.mobile || '').trim();
    if (mobile && db.customers.some((c) => c.mobile.trim() === mobile)) {
      res.status(400).json({ error: 'رقم الهاتف مسجل لعميل آخر', errorEn: 'Mobile already registered' });
      return;
    }

    const nextNum =
      db.customers.reduce((max, c) => {
        const n = Number(c.id);
        return Number.isInteger(n) && n > max ? n : max;
      }, 10000) + 1;

    const newCustomer: Customer = {
      id: String(nextNum),
      mobile,
      nameAr,
      nameEn: (body.nameEn || '').trim() || nameAr,
      email: '',
      groupId: db.customerGroups[0]?.id || '1',
      branchId: req.authPayload?.branchId || '1',
      customerType: body.customerType === 'credit' ? 'credit' : 'cash',
      accountCode:
        body.customerType === 'credit'
          ? db.intermediateAccounts.creditCustomerIntermediateAccount
          : '',
      creditLimit: round2(Math.max(0, Number(body.creditLimit || 0))),
      currentBalance: 0,
      creditPin: '',
      loyaltyProgramId: '',
      loyaltyActivationDate: '',
      loyaltyPointsBalance: 0,
      loyaltyTotalEarned: 0,
      loyaltyTotalRedeemed: 0,
      discountCardNo: '',
      address: (body.address || '').trim(),
      idType: '',
      idNumber: '',
      idIssueDate: '',
      idExpiryDate: '',
      idIssuePlace: '',
      isStopped: false,
      extraFields: {},
    };

    const nextDb: PosDatabase = {
      ...db,
      customers: [...db.customers, newCustomer],
    };
    deps.writeDb(nextDb);
    res.status(201).json({ ok: true, customer: newCustomer });
  });

  router.patch('/customers/:id', requireAuth, (req: AuthedRequest, res) => {
    const db = req.authDb!;
    const user = req.authUser!;
    const result = updateCustomerInDatabase({
      db,
      customerId: req.params.id,
      patch: (req.body || {}) as Partial<Customer>,
      actorUser: user,
      syncHistoricalRecords: true,
    });
    if (!result.ok) {
      res.status(canUserEditCustomers(user) ? 400 : 403).json({
        error: result.errorAr,
        errorEn: result.errorEn,
      });
      return;
    }
    deps.writeDb(result.db);
    res.json({ ok: true, customer: result.updatedCustomer });
  });

  // Sales Revenue & Analytics Report
  router.get('/reports/revenue', requireAuth, (req: AuthedRequest, res) => {
    const db = req.authDb!;
    const today = new Date().toISOString().slice(0, 10);
    const period = (req.query.period as 'today' | 'week' | 'month' | 'year') || 'month';
    const defRange = getPeriodDateRange(period, today);
    const fromDate = String(req.query.fromDate || defRange.fromDate);
    const toDate = String(req.query.toDate || defRange.toDate);
    const isAr = req.query.lang !== 'en';

    const revenue = computeSalesRevenueReport({
      invoices: db.invoices,
      returns: db.returns,
      expenseVouchers: db.expenseVouchers || [],
      fromDate,
      toDate,
    });

    const analytics = computeSalesDashboardAnalytics({
      invoices: db.invoices,
      returns: db.returns,
      customers: db.customers,
      fromDate,
      toDate,
      isAr,
    });

    res.json({
      ok: true,
      fromDate,
      toDate,
      revenue,
      topItems: analytics.topItemsByRevenue.slice(0, 10),
      topCustomers: analytics.salesByCustomer.slice(0, 10),
    });
  });

  // Expense Disbursements (المخروجات والمرتبات)
  router.get('/expenses', requireAuth, (req: AuthedRequest, res) => {
    const db = req.authDb!;
    const effectiveAccounts: Account[] = getEffectiveExpenseAccounts(db.accounts);
    const expenseAccounts = effectiveAccounts.filter(
      (a) => a.classification === 'expense' || a.code.startsWith('1161')
    );
    const sourceAccounts = db.cashboxes
      .filter((c) => c.isActive)
      .map((c) => ({ code: c.accountCode, nameAr: c.nameAr, nameEn: c.nameEn, type: 'cash' as const }));

    res.json({
      ok: true,
      vouchers: db.expenseVouchers || [],
      expenseAccounts,
      sourceAccounts,
    });
  });

  router.post('/expenses', requireAuth, (req: AuthedRequest, res) => {
    const db = req.authDb!;
    const user = req.authUser!;
    if (!hasScreenPermission(user, 'GLST004', 'add')) {
      res.status(403).json({ error: 'لا تملك صلاحية إنشاء سندات صرف', errorEn: 'Permission denied' });
      return;
    }

    const body = (req.body || {}) as {
      date?: string;
      expenseAccountCode?: string;
      customExpenseAccountName?: string;
      beneficiaryName?: string;
      paymentMethod?: 'cash' | 'bank';
      sourceAccountCode?: string;
      currencyCode?: string;
      amount?: number;
      description?: string;
    };

    const cashbox = db.cashboxes.find((c) => c.accountCode === body.sourceAccountCode) || db.cashboxes[0];
    const sourceAccountCode = body.sourceAccountCode || cashbox?.accountCode || '1111010000';
    const sourceAccountName = cashbox?.nameAr || 'الصندوق الرئيسي';
    const currencyCode = body.currencyCode || db.variables.defaultCurrencyCode || 'YER';
    const currency = db.currencies.find((c) => c.code === currencyCode) || db.currencies[0];
    const exchangeRate = currency?.posExchangeRate || currency?.exchangeRate || 1;

    const result = createExpenseDisbursementVoucherAndJournal({
      db,
      date: body.date || new Date().toISOString().slice(0, 10),
      branchId: req.authPayload?.branchId || user.branchId || '1',
      expenseAccountCode: body.expenseAccountCode || '5211010001',
      customExpenseAccountName: body.customExpenseAccountName,
      beneficiaryName: body.beneficiaryName,
      paymentMethod: body.paymentMethod === 'bank' ? 'bank' : 'cash',
      sourceAccountCode,
      sourceAccountName,
      currencyCode,
      exchangeRate,
      amountInCurrency: Number(body.amount || 0),
      description: String(body.description || ''),
      createdBy: user.id,
    });

    if (!result.ok) {
      res.status(400).json({ error: result.errorAr, errorEn: result.errorEn });
      return;
    }

    deps.writeDb(result.db);
    res.status(201).json({
      ok: true,
      voucher: result.voucher,
      journalEntry: result.journalEntry,
    });
  });

  // Users List & Create (System Admin Only)
  router.get('/users', requireAuth, (req: AuthedRequest, res) => {
    const db = req.authDb!;
    const user = req.authUser!;
    if (!canUserManageUsers(user)) {
      res.status(403).json({ error: 'عرض المستخدمين متاح لمدير النظام فقط', errorEn: 'Admin access required' });
      return;
    }
    res.json({
      ok: true,
      users: db.users.map(sanitizeUserForClient),
    });
  });

  router.post('/users', requireAuth, (req: AuthedRequest, res) => {
    const db = req.authDb!;
    const user = req.authUser!;
    const body = (req.body || {}) as {
      id?: string;
      nameAr?: string;
      nameEn?: string;
      password?: string;
      roleTemplate?: 'admin' | 'supervisor' | 'cashier';
      branchId?: string;
    };

    const result = createUserAccount({
      db,
      actorUser: user,
      input: {
        id: body.id,
        nameAr: String(body.nameAr || ''),
        nameEn: body.nameEn,
        password: String(body.password || ''),
        roleTemplate: body.roleTemplate || 'cashier',
        branchId: body.branchId,
      },
    });

    if (!result.ok) {
      res.status(canUserManageUsers(user) ? 400 : 403).json({
        error: result.errorAr,
        errorEn: result.errorEn,
      });
      return;
    }

    deps.writeDb(result.db);
    res.status(201).json({
      ok: true,
      user: sanitizeUserForClient(result.user),
    });
  });

  return router;
}
