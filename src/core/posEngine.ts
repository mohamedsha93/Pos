import type {
  Account,
  AuditLogEntry,
  CashierSettlement,
  Currency,
  Customer,
  DiscountCard,
  ExpenseDisbursementVoucher,
  IntermediateAccounts,
  InventoryAdjustmentRecord,
  InvoiceLine,
  Item,
  ItemUnit,
  JournalEntry,
  JournalLine,
  LoyaltyProgram,
  OperationPermissions,
  PosDatabase,
  PosMachine,
  PosUser,
  PosVariables,
  Promotion,
  ReturnCashPayout,
  SalesInvoice,
  SalesReturn,
  ScreenPermission,
} from '../types/pos';

export function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export function round3(n: number): number {
  return Math.round((n + Number.EPSILON) * 1000) / 1000;
}

export function isKilogramUnit(
  unit?: { unitId?: string; unitNameAr?: string; unitNameEn?: string } | null,
  item?: { isWeighted?: boolean } | null
): boolean {
  if (item?.isWeighted) return true;
  if (!unit) return false;
  const uid = (unit.unitId || '').trim().toUpperCase();
  const ar = (unit.unitNameAr || '').trim();
  const en = (unit.unitNameEn || '').trim().toLowerCase();
  return uid === 'KG' || ar.includes('كيلو') || en.includes('kilo') || en === 'kg';
}

export function kgAndGramsToDecimal(kg: number, grams: number): number {
  const safeKg = Number.isFinite(kg) ? Math.max(0, kg) : 0;
  const safeGrams = Number.isFinite(grams) ? Math.max(0, grams) : 0;
  return round3(safeKg + safeGrams / 1000);
}

export function decimalToKgAndGrams(qtyKg: number): { kg: number; grams: number } {
  const safe = Number.isFinite(qtyKg) ? Math.max(0, round3(qtyKg)) : 0;
  const totalGrams = Math.round(safe * 1000);
  return {
    kg: Math.floor(totalGrams / 1000),
    grams: totalGrams % 1000,
  };
}

export function formatWeightLabel(qtyKg: number, isAr: boolean): string {
  const { kg, grams } = decimalToKgAndGrams(qtyKg);
  if (kg > 0 && grams > 0) {
    return isAr ? `${kg} كجم + ${grams} جم` : `${kg} kg + ${grams} g`;
  }
  if (kg === 0 && grams > 0) {
    return isAr ? `${grams} جم` : `${grams} g`;
  }
  return isAr ? `${kg} كجم` : `${kg} kg`;
}

export function formatQtyDisplay(qty: number, isKg = false): string {
  const r = round3(qty);
  if (isKg) {
    return r.toFixed(3);
  }
  return Number.isInteger(r) ? String(r) : String(r);
}

export function roundDiscountValue(
  val: number,
  mode: PosVariables['itemDiscountRounding']
): number {
  if (mode === 'nearest') return Math.round(val);
  if (mode === 'ceil') return Math.ceil(val);
  if (mode === 'floor') return Math.floor(val);
  return round2(val);
}

export function generateDocumentNumber(params: {
  fiscalYear: string;
  serverNo: string;
  machineCode: string;
  userId: string;
  sequence: number;
  variables: Pick<
    PosVariables,
    'invoiceSeqMode' | 'machineDigits' | 'userDigits' | 'sequenceDigits'
  >;
}): string {
  const yy = params.fiscalYear.slice(-2);
  const srv = params.serverNo.slice(0, 1) || '1';
  const machinePart = params.machineCode
    .replace(/\D/g, '')
    .padStart(params.variables.machineDigits, '0')
    .slice(-params.variables.machineDigits);
  const userPart =
    params.variables.invoiceSeqMode === 'machine_and_user'
      ? params.userId
          .replace(/\D/g, '')
          .padStart(params.variables.userDigits, '0')
          .slice(-params.variables.userDigits)
      : '';
  const seqPart = String(params.sequence).padStart(
    params.variables.sequenceDigits,
    '0'
  );
  return `${yy}${srv}${machinePart}${userPart}${seqPart}`;
}

export function getEffectiveInvoiceDate(
  now: Date,
  variables: Pick<PosVariables, 'shiftOffsetHours'>
): string {
  const adjusted = new Date(now.getTime());
  if (variables.shiftOffsetHours > 0 && adjusted.getHours() < variables.shiftOffsetHours) {
    adjusted.setDate(adjusted.getDate() - 1);
  }
  return adjusted.toISOString().slice(0, 10);
}

export interface ParsedScaleBarcode {
  isScaleBarcode: boolean;
  itemCodeOrBarcode: string;
  weightOrQty: number;
}

/**
 * Parses standard 13-digit EAN/Onyx weighted scale barcodes.
 * Format: [2-digit prefix e.g. 21 or 27][5-digit item code][5-digit weight in grams or qty * 1000][1 check digit]
 */
export function parseScaleBarcode(
  rawBarcode: string,
  scalePrefix = '21'
): ParsedScaleBarcode {
  const clean = rawBarcode.trim();
  const prefixes = scalePrefix
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  if (
    clean.length === 13 &&
    /^\d{13}$/.test(clean) &&
    prefixes.some((p) => clean.startsWith(p))
  ) {
    const itemCode = clean.slice(2, 7);
    const weightRaw = parseInt(clean.slice(7, 12), 10);
    const weightKg = round3(weightRaw / 1000);
    return {
      isScaleBarcode: true,
      itemCodeOrBarcode: itemCode,
      weightOrQty: weightKg > 0 ? weightKg : 1,
    };
  }
  return {
    isScaleBarcode: false,
    itemCodeOrBarcode: clean,
    weightOrQty: 1,
  };
}

export function matchesSearchMode(
  target: string,
  query: string,
  mode: OperationPermissions['searchMatchMode']
): boolean {
  const t = target.toLowerCase();
  const q = query.trim().toLowerCase();
  if (!q) return true;
  switch (mode) {
    case 'starts_with':
      return t.startsWith(q);
    case 'ends_with':
      return t.endsWith(q);
    case 'exact':
      return t === q;
    case 'word_parts':
      return q.split(/\s+/).every((part) => t.includes(part));
    case 'contains':
    default:
      return t.includes(q);
  }
}

export function findItemAndUnitByInput(
  items: Item[],
  input: string,
  scalePrefix = '21'
): { item: Item; unit: ItemUnit; qty: number; hasExplicitQty?: boolean; batchNo?: string; expiryDate?: string } | null {
  const clean = input.trim();
  if (!clean) return null;

  // Support fast cashier quantity-multiplier syntax: e.g. "1.1*01777" or "0.1*01777"
  if (clean.includes('*')) {
    const starIdx = clean.indexOf('*');
    const qtyRaw = Number(clean.slice(0, starIdx).trim());
    const codePart = clean.slice(starIdx + 1).trim();
    if (Number.isFinite(qtyRaw) && qtyRaw > 0 && codePart) {
      const inner = findItemAndUnitByInput(items, codePart, scalePrefix);
      if (inner) {
        return {
          ...inner,
          qty: round3(qtyRaw),
          hasExplicitQty: true,
        };
      }
    }
  }

  // Check exact barcode or item id first
  for (const item of items) {
    for (const unit of item.units) {
      if (unit.barcode === clean) {
        return { item, unit, qty: 1 };
      }
    }
    if (item.id === clean) {
      return { item, unit: item.units[0], qty: 1 };
    }
  }

  // Check batch barcode format: ITEMBARCODE#BATCH#EXPIRY
  if (clean.includes('#')) {
    const [code, batchNo, expiryDate] = clean.split('#');
    for (const item of items) {
      const unit = item.units.find((u) => u.barcode === code || item.id === code);
      if (unit) {
        return { item, unit, qty: 1, batchNo, expiryDate };
      }
    }
  }

  // Check weighted scale barcode
  const parsed = parseScaleBarcode(clean, scalePrefix);
  if (parsed.isScaleBarcode) {
    const item = items.find(
      (it) =>
        it.isWeighted &&
        (it.id.replace(/\D/g, '').endsWith(parsed.itemCodeOrBarcode) ||
          it.units.some((u) => u.barcode === parsed.itemCodeOrBarcode))
    );
    if (item) {
      return {
        item,
        unit: item.units[0],
        qty: parsed.weightOrQty,
        hasExplicitQty: true,
      };
    }
  }

  return null;
}

export function isPromoActiveOnDate(promo: Promotion, date: string): boolean {
  if (!promo.isActive) return false;
  return date >= promo.fromDate && date <= promo.toDate;
}

export function computeLineAmounts(params: {
  qty: number;
  unitPrice: number;
  discountPct: number;
  vatRatePct: number;
  useVat: boolean;
  vatCalcMethod: 'exclusive' | 'inclusive';
  discountRounding: PosVariables['itemDiscountRounding'];
}): {
  lineTotalGross: number;
  discountAmount: number;
  vatAmount: number;
  lineTotalNet: number;
} {
  const lineTotalGross = round2(params.qty * params.unitPrice);
  const rawDiscount = (lineTotalGross * params.discountPct) / 100;
  const discountAmount = roundDiscountValue(rawDiscount, params.discountRounding);
  const afterDiscount = round2(lineTotalGross - discountAmount);

  if (!params.useVat || params.vatRatePct <= 0) {
    return {
      lineTotalGross,
      discountAmount,
      vatAmount: 0,
      lineTotalNet: afterDiscount,
    };
  }

  if (params.vatCalcMethod === 'inclusive') {
    const vatAmount = round2(
      afterDiscount - afterDiscount / (1 + params.vatRatePct / 100)
    );
    return {
      lineTotalGross,
      discountAmount,
      vatAmount,
      lineTotalNet: afterDiscount,
    };
  }

  const vatAmount = round2((afterDiscount * params.vatRatePct) / 100);
  return {
    lineTotalGross,
    discountAmount,
    vatAmount,
    lineTotalNet: round2(afterDiscount + vatAmount),
  };
}

export function applyPromotionsToLines(params: {
  lines: InvoiceLine[];
  promotions: Promotion[];
  date: string;
  variables: Pick<PosVariables, 'useFreeQty' | 'autoApplyPromoFreeQty' | 'aggregateQtyForPromo' | 'itemDiscountRounding'>;
  machine: Pick<PosMachine, 'useVat' | 'vatCalcMethod'>;
}): {
  lines: InvoiceLine[];
  invoicePromoDiscountAmount: number;
  appliedPromoNames: string[];
} {
  const activePromos = params.promotions.filter((p) => isPromoActiveOnDate(p, params.date));
  const appliedPromoNames: string[] = [];

  // Aggregate qty by itemId if needed
  const qtyByItem: Record<string, number> = {};
  for (const line of params.lines) {
    qtyByItem[line.itemId] = (qtyByItem[line.itemId] || 0) + line.qty;
  }

  let updatedLines = params.lines.map((line) => {
    let unitPrice = line.unitPrice;
    let freeQty = 0;
    let discountPct = line.discountPct;
    let promoAppliedId: string | undefined;

    for (const promo of activePromos) {
      if (promo.type === 'item_price' && promo.itemId === line.itemId && promo.promoPrice !== undefined) {
        unitPrice = promo.promoPrice;
        promoAppliedId = promo.id;
        if (!appliedPromoNames.includes(promo.nameAr)) appliedPromoNames.push(promo.nameAr);
      }

      if (
        promo.type === 'item_qty_free' &&
        promo.itemId === line.itemId &&
        params.variables.useFreeQty &&
        params.variables.autoApplyPromoFreeQty &&
        promo.minQty &&
        promo.freeQty
      ) {
        const effectiveQty = params.variables.aggregateQtyForPromo
          ? qtyByItem[line.itemId]
          : line.qty;
        if (effectiveQty >= promo.minQty) {
          const multiplier = Math.floor(line.qty / promo.minQty);
          freeQty += multiplier * promo.freeQty;
          promoAppliedId = promo.id;
          if (!appliedPromoNames.includes(promo.nameAr)) appliedPromoNames.push(promo.nameAr);
        }
      }
    }

    const amounts = computeLineAmounts({
      qty: line.qty,
      unitPrice,
      discountPct,
      vatRatePct: line.vatRatePct,
      useVat: params.machine.useVat,
      vatCalcMethod: params.machine.vatCalcMethod,
      discountRounding: params.variables.itemDiscountRounding,
    });

    return {
      ...line,
      unitPrice,
      freeQty,
      promoAppliedId,
      ...amounts,
    };
  });

  // Same-item lowest/highest discount promos (when >= 2 distinct lines or qty >= 2)
  for (const promo of activePromos) {
    if (
      (promo.type === 'same_item_discount_lowest' || promo.type === 'same_item_discount_highest') &&
      updatedLines.length >= 2 &&
      promo.invoiceDiscountPct
    ) {
      const sorted = [...updatedLines].sort((a, b) => a.unitPrice - b.unitPrice);
      const targetLine =
        promo.type === 'same_item_discount_lowest' ? sorted[0] : sorted[sorted.length - 1];
      updatedLines = updatedLines.map((l) => {
        if (l.lineId !== targetLine.lineId) return l;
        const amounts = computeLineAmounts({
          qty: l.qty,
          unitPrice: l.unitPrice,
          discountPct: Math.max(l.discountPct, promo.invoiceDiscountPct || 0),
          vatRatePct: l.vatRatePct,
          useVat: params.machine.useVat,
          vatCalcMethod: params.machine.vatCalcMethod,
          discountRounding: params.variables.itemDiscountRounding,
        });
        return {
          ...l,
          discountPct: Math.max(l.discountPct, promo.invoiceDiscountPct || 0),
          promoAppliedId: promo.id,
          ...amounts,
        };
      });
      if (!appliedPromoNames.includes(promo.nameAr)) appliedPromoNames.push(promo.nameAr);
    }
  }

  // Invoice total promos
  const subTotal = updatedLines.reduce((s, l) => s + l.lineTotalNet, 0);
  let invoicePromoDiscountAmount = 0;
  for (const promo of activePromos) {
    if (promo.type === 'invoice_total' && promo.minInvoiceTotal && subTotal >= promo.minInvoiceTotal) {
      if (promo.invoiceDiscountPct) {
        invoicePromoDiscountAmount = round2((subTotal * promo.invoiceDiscountPct) / 100);
      } else if (promo.invoiceDiscountAmount) {
        invoicePromoDiscountAmount = promo.invoiceDiscountAmount;
      }
      if (!appliedPromoNames.includes(promo.nameAr)) appliedPromoNames.push(promo.nameAr);
    }
  }

  return { lines: updatedLines, invoicePromoDiscountAmount, appliedPromoNames };
}

export function calculateInvoiceTotals(params: {
  lines: InvoiceLine[];
  invoiceDiscountPct: number;
  invoiceDiscountAmountInput?: number;
  discountInputMode: 'pct' | 'amount';
  variables: Pick<PosVariables, 'invoiceRoundingMode' | 'invoiceRoundingDenom'>;
  discountCard?: DiscountCard;
  discountCardCalcBase?: PosVariables['discountCardCalcBase'];
}): {
  totalQty: number;
  grossTotal: number;
  itemsDiscountTotal: number;
  invoiceDiscountPct: number;
  invoiceDiscountAmount: number;
  discountCardDiscountAmount: number;
  discountAfterTax: number;
  totalDiscount: number;
  vatTotal: number;
  roundingAdjustment: number;
  netTotal: number;
} {
  const totalQty = round3(params.lines.reduce((s, l) => s + l.qty + l.freeQty, 0));
  const grossTotal = round2(params.lines.reduce((s, l) => s + l.lineTotalGross, 0));
  const itemsDiscountTotal = round2(params.lines.reduce((s, l) => s + l.discountAmount, 0));
  const vatTotal = round2(params.lines.reduce((s, l) => s + l.vatAmount, 0));
  const linesNetSum = round2(params.lines.reduce((s, l) => s + l.lineTotalNet, 0));

  let invoiceDiscountPct = params.invoiceDiscountPct;
  let invoiceDiscountAmount = 0;

  if (params.discountInputMode === 'amount' && params.invoiceDiscountAmountInput !== undefined) {
    invoiceDiscountAmount = round2(Math.min(params.invoiceDiscountAmountInput, linesNetSum));
    invoiceDiscountPct = linesNetSum > 0 ? round2((invoiceDiscountAmount / linesNetSum) * 100) : 0;
  } else {
    invoiceDiscountAmount = round2((linesNetSum * invoiceDiscountPct) / 100);
  }

  // Discount card calculation
  let discountCardDiscountAmount = 0;
  if (params.discountCard && params.discountCard.isActive) {
    const baseMode = params.discountCardCalcBase || 'invoice_total';
    let eligibleSum = 0;
    if (baseMode === 'invoice_total') {
      eligibleSum = round2(linesNetSum - invoiceDiscountAmount);
    } else if (baseMode === 'no_discount_items') {
      eligibleSum = round2(
        params.lines
          .filter((l) => l.discountPct === 0)
          .reduce((s, l) => s + l.lineTotalNet, 0)
      );
    } else {
      eligibleSum = round2(
        params.lines
          .filter((l) => l.discountPct === 0 && !l.promoAppliedId)
          .reduce((s, l) => s + l.lineTotalNet, 0)
      );
    }
    discountCardDiscountAmount = round2((eligibleSum * params.discountCard.discountPct) / 100);
  }

  const rawNet = round2(Math.max(0, linesNetSum - invoiceDiscountAmount - discountCardDiscountAmount));
  let roundingAdjustment = 0;
  let netTotal = rawNet;

  const denom = params.variables.invoiceRoundingDenom || 0;
  if (params.variables.invoiceRoundingMode !== 'none' && denom > 0) {
    if (params.variables.invoiceRoundingMode === 'nearest_discount') {
      const rounded = Math.round(rawNet / denom) * denom;
      roundingAdjustment = round2(rawNet - rounded);
      netTotal = round2(rounded);
    } else if (params.variables.invoiceRoundingMode === 'fraction_discount') {
      const floored = Math.floor(rawNet / denom) * denom;
      roundingAdjustment = round2(rawNet - floored);
      netTotal = round2(floored);
    } else if (params.variables.invoiceRoundingMode === 'lower_discount_upper_burden') {
      const rounded = Math.round(rawNet / denom) * denom;
      roundingAdjustment = round2(rawNet - rounded);
      netTotal = round2(rounded);
    }
  }

  const totalDiscount = round2(
    itemsDiscountTotal + invoiceDiscountAmount + discountCardDiscountAmount + Math.max(0, roundingAdjustment)
  );
  const discountAfterTax = round2(invoiceDiscountAmount + discountCardDiscountAmount);

  return {
    totalQty,
    grossTotal,
    itemsDiscountTotal,
    invoiceDiscountPct,
    invoiceDiscountAmount,
    discountCardDiscountAmount,
    discountAfterTax,
    totalDiscount,
    vatTotal,
    roundingAdjustment,
    netTotal,
  };
}

export function calculateLoyaltyPointsEarned(
  netTotal: number,
  program: LoyaltyProgram | undefined,
  date: string
): number {
  if (!program || program.isStopped) return 0;
  if (date < program.activationDate || date > program.expiryDate) return 0;
  if (netTotal < program.minEarnAmount) return 0;

  if (program.calcMethod === 'amount') {
    const pv = program.pointValue || 0;
    if (pv <= 0) return 0;
    return Math.floor(netTotal / pv);
  }

  if (program.calcMethod === 'amount_multiples') {
    const baseAmt = program.baseEarnAmount || 0;
    const basePts = program.baseEarnPoints || 0;
    if (baseAmt <= 0 || basePts <= 0) return 0;
    return Math.floor(netTotal / baseAmt) * basePts;
  }

  if (program.calcMethod === 'tiers' && program.earnTiers) {
    const tier = program.earnTiers.find(
      (t) => netTotal >= t.fromAmount && netTotal <= t.toAmount
    );
    return tier ? tier.points : 0;
  }

  return 0;
}

export function calculateLoyaltyRedemptionValue(
  pointsBalance: number,
  program: LoyaltyProgram | undefined,
  invoiceTotal: number
): { maxRedeemablePoints: number; redeemableAmount: number } {
  if (!program || program.isStopped || pointsBalance <= 0) {
    return { maxRedeemablePoints: 0, redeemableAmount: 0 };
  }
  if (invoiceTotal < program.minRedeemAmount) {
    return { maxRedeemablePoints: 0, redeemableAmount: 0 };
  }

  let fullValue = 0;
  if (program.calcMethod === 'amount') {
    fullValue = pointsBalance * (program.redeemValuePerPoint || 0);
  } else if (program.calcMethod === 'amount_multiples') {
    const reqPts = program.baseRedeemPoints || 1;
    const val = program.baseRedeemAmount || 0;
    fullValue = Math.floor(pointsBalance / reqPts) * val;
  } else if (program.calcMethod === 'tiers' && program.redeemTiers) {
    const tier = program.redeemTiers.find(
      (t) => pointsBalance >= t.fromPoints && pointsBalance <= t.toPoints
    );
    fullValue = tier ? tier.amount : 0;
  }

  const cappedAmount = round2(Math.min(fullValue, invoiceTotal));
  return {
    maxRedeemablePoints: pointsBalance,
    redeemableAmount: cappedAmount,
  };
}

function getAccountName(accounts: Account[], code: string): string {
  return accounts.find((a) => a.code === code)?.nameAr || code;
}

function makeBalancedEntry(params: {
  entryNo: string;
  date: string;
  branchId: string;
  sourceModule: JournalEntry['sourceModule'];
  sourceDocNo: string;
  description: string;
  lines: JournalLine[];
  createdBy: string;
}): JournalEntry {
  const filtered = params.lines.filter((l) => l.debit > 0 || l.credit > 0);
  const totalDebit = round2(filtered.reduce((s, l) => s + l.debit, 0));
  const totalCredit = round2(filtered.reduce((s, l) => s + l.credit, 0));
  return {
    entryNo: params.entryNo,
    date: params.date,
    branchId: params.branchId,
    sourceModule: params.sourceModule,
    sourceDocNo: params.sourceDocNo,
    description: params.description,
    lines: filtered,
    totalDebit,
    totalCredit,
    createdBy: params.createdBy,
    createdAtIso: new Date().toISOString(),
  };
}

export function buildSalesInvoiceJournalEntry(params: {
  invoice: SalesInvoice;
  entryNo: string;
  userCashboxAccountCode: string;
  accounts: Account[];
  intermediate: IntermediateAccounts;
  customers: Customer[];
  creditCardTypes: Array<{
    id: string;
    bankAccountCode: string;
    clearingAccountCode: string;
  }>;
  createdBy: string;
}): JournalEntry {
  const { invoice, intermediate, accounts } = params;
  const exRate = invoice.exchangeRate || 1;
  const curr = invoice.currencyCode;
  const lines: JournalLine[] = [];

  const totalCost = round2(
    invoice.lines.reduce((s, l) => s + (l.qty + l.freeQty) * l.unitFactor * l.costPerUnit, 0)
  );
  const salesNetExVat = round2(invoice.netTotal - invoice.vatTotal);
  const p = invoice.payment;

  if (!p || p.method === 'cash') {
    const cashAmt = round2(invoice.netTotal * exRate);
    lines.push({
      accountCode: params.userCashboxAccountCode,
      accountName: getAccountName(accounts, params.userCashboxAccountCode),
      description: `مبيعات نقدية فاتورة ${invoice.invoiceNo}`,
      currencyCode: curr,
      exchangeRate: exRate,
      debit: cashAmt,
      credit: 0,
    });
  } else if (p.method === 'credit') {
    const cust = params.customers.find((c) => c.id === p.customerId);
    const custAcct = cust?.accountCode || intermediate.creditCustomerIntermediateAccount;
    lines.push({
      accountCode: custAcct,
      accountName: cust?.nameAr || getAccountName(accounts, custAcct),
      analyticalCode: cust?.id,
      description: `مبيعات آجلة فاتورة ${invoice.invoiceNo}`,
      currencyCode: curr,
      exchangeRate: exRate,
      debit: round2(invoice.netTotal * exRate),
      credit: 0,
    });
  } else {
    // Mixed / Card / Points / Coupon / Exchange
    const cashNet = round2(Math.max(0, p.cashPaidInInvoiceCurrency - p.changeReturned));
    if (cashNet > 0) {
      lines.push({
        accountCode: params.userCashboxAccountCode,
        accountName: getAccountName(accounts, params.userCashboxAccountCode),
        description: `متحصل نقدي فاتورة ${invoice.invoiceNo}`,
        currencyCode: curr,
        exchangeRate: exRate,
        debit: round2(cashNet * exRate),
        credit: 0,
      });
    }

    for (const cs of p.cardSplits) {
      if (cs.amount > 0) {
        const cardCfg = params.creditCardTypes.find((c) => c.id === cs.cardTypeId);
        const bankAcct = cardCfg?.clearingAccountCode || cardCfg?.bankAccountCode || intermediate.cardClearingAccount;
        lines.push({
          accountCode: bankAcct,
          accountName: getAccountName(accounts, bankAcct),
          description: `مبيعات شبكة (${cs.cardName}) فاتورة ${invoice.invoiceNo}`,
          currencyCode: curr,
          exchangeRate: exRate,
          debit: round2(cs.amount * exRate),
          credit: 0,
        });
        if (cs.commissionAmount > 0 && cs.commissionBorneBy === 'company') {
          lines.push({
            accountCode: intermediate.bankCommissionExpenseAccount,
            accountName: getAccountName(accounts, intermediate.bankCommissionExpenseAccount),
            description: `عمولة شبكة فاتورة ${invoice.invoiceNo}`,
            currencyCode: curr,
            exchangeRate: exRate,
            debit: round2(cs.commissionAmount * exRate),
            credit: 0,
          });
          lines.push({
            accountCode: bankAcct,
            accountName: getAccountName(accounts, bankAcct),
            description: `استقطاع عمولة شبكة فاتورة ${invoice.invoiceNo}`,
            currencyCode: curr,
            exchangeRate: exRate,
            debit: 0,
            credit: round2(cs.commissionAmount * exRate),
          });
        }
      }
    }

    if (p.loyaltyAmountRedeemed > 0) {
      lines.push({
        accountCode: intermediate.pointsRedemptionAccount,
        accountName: getAccountName(accounts, intermediate.pointsRedemptionAccount),
        description: `استبدال رصيد نقاطي فاتورة ${invoice.invoiceNo}`,
        currencyCode: curr,
        exchangeRate: exRate,
        debit: round2(p.loyaltyAmountRedeemed * exRate),
        credit: 0,
      });
    }

    if (p.couponAmountUsed > 0) {
      lines.push({
        accountCode: intermediate.couponIntermediateAccount,
        accountName: getAccountName(accounts, intermediate.couponIntermediateAccount),
        description: `تسديد بكوبون ${p.couponNo || ''} فاتورة ${invoice.invoiceNo}`,
        currencyCode: curr,
        exchangeRate: exRate,
        debit: round2(p.couponAmountUsed * exRate),
        credit: 0,
      });
    }

    if (p.returnAmountUsed > 0) {
      lines.push({
        accountCode: intermediate.returnExchangeIntermediateAccount,
        accountName: getAccountName(accounts, intermediate.returnExchangeIntermediateAccount),
        description: `استبدال بمردود ${p.returnVoucherNo || ''} فاتورة ${invoice.invoiceNo}`,
        currencyCode: curr,
        exchangeRate: exRate,
        debit: round2(p.returnAmountUsed * exRate),
        credit: 0,
      });
    }
  }

  // Credit Sales Revenue + VAT
  lines.push({
    accountCode: intermediate.salesRevenueAccount,
    accountName: getAccountName(accounts, intermediate.salesRevenueAccount),
    description: `إيراد مبيعات فاتورة ${invoice.invoiceNo}`,
    currencyCode: curr,
    exchangeRate: exRate,
    debit: 0,
    credit: round2(salesNetExVat * exRate),
  });

  if (invoice.vatTotal > 0) {
    lines.push({
      accountCode: intermediate.vatPayableAccount,
      accountName: getAccountName(accounts, intermediate.vatPayableAccount),
      description: `ضريبة مبيعات فاتورة ${invoice.invoiceNo}`,
      currencyCode: curr,
      exchangeRate: exRate,
      debit: 0,
      credit: round2(invoice.vatTotal * exRate),
    });
  }

  // COGS & Inventory
  if (totalCost > 0) {
    lines.push({
      accountCode: intermediate.cogsAccount,
      accountName: getAccountName(accounts, intermediate.cogsAccount),
      description: `تكلفة مبيعات فاتورة ${invoice.invoiceNo}`,
      currencyCode: curr,
      exchangeRate: 1,
      debit: totalCost,
      credit: 0,
    });
    lines.push({
      accountCode: intermediate.inventoryAccount,
      accountName: getAccountName(accounts, intermediate.inventoryAccount),
      description: `تخفيض مخزون فاتورة ${invoice.invoiceNo}`,
      currencyCode: curr,
      exchangeRate: 1,
      debit: 0,
      credit: totalCost,
    });
  }

  return makeBalancedEntry({
    entryNo: params.entryNo,
    date: invoice.date,
    branchId: invoice.branchId,
    sourceModule: 'pos_sales',
    sourceDocNo: invoice.invoiceNo,
    description: `قيد ترحيل فاتورة مبيعات رقم ${invoice.invoiceNo}`,
    lines,
    createdBy: params.createdBy,
  });
}

export function buildSalesReturnJournalEntry(params: {
  ret: SalesReturn;
  entryNo: string;
  userCashboxAccountCode: string;
  returnCashHandling: PosVariables['returnCashHandling'];
  accounts: Account[];
  intermediate: IntermediateAccounts;
  customers: Customer[];
  createdBy: string;
}): JournalEntry {
  const { ret, intermediate, accounts } = params;
  const exRate = ret.exchangeRate || 1;
  const curr = ret.currencyCode;
  const lines: JournalLine[] = [];

  const totalCost = round2(
    ret.lines.reduce((s, l) => s + (l.qty + l.freeQty) * l.unitFactor * l.costPerUnit, 0)
  );
  const netExVat = round2(ret.netTotal - ret.vatTotal);

  // Dr Sales Return + VAT
  lines.push({
    accountCode: intermediate.salesReturnAccount,
    accountName: getAccountName(accounts, intermediate.salesReturnAccount),
    description: `مردودات مبيعات فاتورة ${ret.returnNo}`,
    currencyCode: curr,
    exchangeRate: exRate,
    debit: round2(netExVat * exRate),
    credit: 0,
  });

  if (ret.vatTotal > 0) {
    lines.push({
      accountCode: intermediate.vatPayableAccount,
      accountName: getAccountName(accounts, intermediate.vatPayableAccount),
      description: `عكس ضريبة مردود ${ret.returnNo}`,
      currencyCode: curr,
      exchangeRate: exRate,
      debit: round2(ret.vatTotal * exRate),
      credit: 0,
    });
  }

  // Cr Customer / Intermediate / Cashbox
  if (ret.paymentMethod === 'credit') {
    const cust = params.customers.find((c) => c.id === ret.customerId);
    const custAcct = cust?.accountCode || intermediate.creditCustomerIntermediateAccount;
    lines.push({
      accountCode: custAcct,
      accountName: cust?.nameAr || getAccountName(accounts, custAcct),
      analyticalCode: cust?.id,
      description: `تخفيض ذمة عميل لمردود ${ret.returnNo}`,
      currencyCode: curr,
      exchangeRate: exRate,
      debit: 0,
      credit: round2(ret.netTotal * exRate),
    });
  } else if (params.returnCashHandling === 'on_return_save') {
    lines.push({
      accountCode: params.userCashboxAccountCode,
      accountName: getAccountName(accounts, params.userCashboxAccountCode),
      description: `صرف نقدي مباشر لمردود ${ret.returnNo}`,
      currencyCode: curr,
      exchangeRate: exRate,
      debit: 0,
      credit: round2(ret.netTotal * exRate),
    });
  } else {
    lines.push({
      accountCode: intermediate.returnExchangeIntermediateAccount,
      accountName: getAccountName(accounts, intermediate.returnExchangeIntermediateAccount),
      description: `وسيط مرتجعات واستبدالات لمردود ${ret.returnNo}`,
      currencyCode: curr,
      exchangeRate: exRate,
      debit: 0,
      credit: round2(ret.netTotal * exRate),
    });
  }

  // Dr Inventory / Cr COGS
  if (totalCost > 0) {
    lines.push({
      accountCode: intermediate.inventoryAccount,
      accountName: getAccountName(accounts, intermediate.inventoryAccount),
      description: `إعادة مخزون مردود ${ret.returnNo}`,
      currencyCode: curr,
      exchangeRate: 1,
      debit: totalCost,
      credit: 0,
    });
    lines.push({
      accountCode: intermediate.cogsAccount,
      accountName: getAccountName(accounts, intermediate.cogsAccount),
      description: `عكس تكلفة مبيعات مردود ${ret.returnNo}`,
      currencyCode: curr,
      exchangeRate: 1,
      debit: 0,
      credit: totalCost,
    });
  }

  return makeBalancedEntry({
    entryNo: params.entryNo,
    date: ret.date,
    branchId: ret.branchId,
    sourceModule: 'pos_return',
    sourceDocNo: ret.returnNo,
    description: `قيد ترحيل فاتورة مردود مبيعات رقم ${ret.returnNo}`,
    lines,
    createdBy: params.createdBy,
  });
}

export function buildReturnCashPayoutJournalEntry(params: {
  payout: ReturnCashPayout;
  entryNo: string;
  userCashboxAccountCode: string;
  accounts: Account[];
  intermediate: IntermediateAccounts;
  createdBy: string;
}): JournalEntry {
  const { payout, intermediate, accounts } = params;
  const amt = round2(payout.amount * (payout.exchangeRate || 1));
  return makeBalancedEntry({
    entryNo: params.entryNo,
    date: payout.date,
    branchId: payout.branchId,
    sourceModule: 'pos_return_payout',
    sourceDocNo: payout.payoutNo,
    description: `قيد الدفع النقدي لمردود المبيعات ${payout.returnNo}`,
    lines: [
      {
        accountCode: intermediate.returnExchangeIntermediateAccount,
        accountName: getAccountName(accounts, intermediate.returnExchangeIntermediateAccount),
        description: `إقفال وسيط المرتجعات لسند ${payout.payoutNo}`,
        currencyCode: payout.currencyCode,
        exchangeRate: payout.exchangeRate,
        debit: amt,
        credit: 0,
      },
      {
        accountCode: params.userCashboxAccountCode,
        accountName: getAccountName(accounts, params.userCashboxAccountCode),
        description: `صرف نقدي من الصندوق لسند ${payout.payoutNo}`,
        currencyCode: payout.currencyCode,
        exchangeRate: payout.exchangeRate,
        debit: 0,
        credit: amt,
      },
    ],
    createdBy: params.createdBy,
  });
}

export function buildSurplusShortageJournalEntry(params: {
  settlement: CashierSettlement;
  user: PosUser;
  userCashboxAccountCode: string;
  entryNo: string;
  accounts: Account[];
  intermediate: IntermediateAccounts;
  createdBy: string;
}): JournalEntry | null {
  const { settlement, user, intermediate, accounts } = params;
  const variance = round2(settlement.variance);
  if (variance === 0) return null;

  const absAmt = Math.abs(variance);
  const isShortage = variance < 0;

  // Priority: user-level advanceAccountCode / surplusAccountCode overrides intermediate accounts (PDF p. 15, 108)
  const shortageAccount = user.advanceAccountCode || intermediate.posShortageAccount;
  const surplusAccount = user.surplusAccountCode || intermediate.posSurplusAccount;

  const lines: JournalLine[] = isShortage
    ? [
        {
          accountCode: shortageAccount,
          accountName: getAccountName(accounts, shortageAccount),
          analyticalCode: user.analyticalAccountCode || user.id,
          description: `عجز تصفية الكاشير ${user.nameAr} لتاريخ ${settlement.date}`,
          currencyCode: 'YER',
          exchangeRate: 1,
          debit: absAmt,
          credit: 0,
        },
        {
          accountCode: params.userCashboxAccountCode,
          accountName: getAccountName(accounts, params.userCashboxAccountCode),
          description: `تسوية عجز صندوق نقطة البيع - ${user.nameAr}`,
          currencyCode: 'YER',
          exchangeRate: 1,
          debit: 0,
          credit: absAmt,
        },
      ]
    : [
        {
          accountCode: params.userCashboxAccountCode,
          accountName: getAccountName(accounts, params.userCashboxAccountCode),
          description: `إثبات فائض صندوق نقطة البيع - ${user.nameAr}`,
          currencyCode: 'YER',
          exchangeRate: 1,
          debit: absAmt,
          credit: 0,
        },
        {
          accountCode: surplusAccount,
          accountName: getAccountName(accounts, surplusAccount),
          analyticalCode: user.analyticalAccountCode || user.id,
          description: `فائض تصفية الكاشير ${user.nameAr} لتاريخ ${settlement.date}`,
          currencyCode: 'YER',
          exchangeRate: 1,
          debit: 0,
          credit: absAmt,
        },
      ];

  return makeBalancedEntry({
    entryNo: params.entryNo,
    date: settlement.date,
    branchId: settlement.branchId,
    sourceModule: 'pos_surplus_shortage',
    sourceDocNo: settlement.settlementNo,
    description: isShortage
      ? `قيد عجز مبيعات الكاشير ${user.nameAr} - مستند ${settlement.settlementNo}`
      : `قيد فائض مبيعات الكاشير ${user.nameAr} - مستند ${settlement.settlementNo}`,
    lines,
    createdBy: params.createdBy,
  });
}

export function computeExpectedCashForUser(params: {
  userId: string;
  fromDate: string;
  toDate: string;
  invoices: SalesInvoice[];
  returns: SalesReturn[];
  returnPayouts: ReturnCashPayout[];
  returnCashHandling: PosVariables['returnCashHandling'];
  currencies: Currency[];
}): {
  expectedCashNetSales: number;
  expectedCardSales: number;
  expectedExchangeUsed: number;
  expectedReturnPayouts: number;
} {
  const rateOf = (code: string) =>
    params.currencies.find((c) => c.code === code)?.posExchangeRate || 1;

  const userInvoices = params.invoices.filter(
    (inv) =>
      inv.userId === params.userId &&
      inv.status === 'paid' &&
      inv.date >= params.fromDate &&
      inv.date <= params.toDate
  );

  let cashIn = 0;
  let cardIn = 0;
  let exchangeUsed = 0;

  for (const inv of userInvoices) {
    const r = inv.exchangeRate || rateOf(inv.currencyCode);
    const p = inv.payment;
    if (!p || p.method === 'cash') {
      cashIn += inv.netTotal * r;
    } else {
      cashIn += Math.max(0, p.cashPaidInInvoiceCurrency - p.changeReturned) * r;
      cardIn += p.cardSplits.reduce((s, c) => s + c.amount, 0) * r;
      exchangeUsed += p.returnAmountUsed * r;
    }
  }

  let cashOut = 0;
  if (params.returnCashHandling === 'on_return_save') {
    const directCashReturns = params.returns.filter(
      (r) =>
        r.userId === params.userId &&
        r.paymentMethod === 'cash' &&
        r.date >= params.fromDate &&
        r.date <= params.toDate
    );
    cashOut += directCashReturns.reduce(
      (s, r) => s + r.netTotal * (r.exchangeRate || rateOf(r.currencyCode)),
      0
    );
  } else {
    const payouts = params.returnPayouts.filter(
      (po) =>
        po.userId === params.userId &&
        po.date >= params.fromDate &&
        po.date <= params.toDate
    );
    cashOut += payouts.reduce(
      (s, po) => s + po.amount * (po.exchangeRate || rateOf(po.currencyCode)),
      0
    );
  }

  return {
    expectedCashNetSales: round2(cashIn - cashOut),
    expectedCardSales: round2(cardIn),
    expectedExchangeUsed: round2(exchangeUsed),
    expectedReturnPayouts: round2(cashOut),
  };
}

export function getCreditInvoiceRemaining(inv: SalesInvoice): number {
  if (inv.status !== 'paid' || inv.payment?.method !== 'credit') return 0;
  return round2(Math.max(0, inv.netTotal - (inv.creditSettledAmount || 0)));
}

export function applyCreditReceiptToInvoicesAndCustomer(params: {
  invoices: SalesInvoice[];
  customers: Customer[];
  customerId: string;
  amountInLocal: number;
  targetInvoiceNo?: string;
}): {
  invoices: SalesInvoice[];
  customers: Customer[];
  allocatedInvoices: Array<{ invoiceNo: string; appliedAmount: number }>;
} {
  let remainingToApply = round2(Math.max(0, params.amountInLocal));
  const allocatedInvoices: Array<{ invoiceNo: string; appliedAmount: number }> = [];

  const nextInvoices = params.invoices.map((inv) => {
    if (remainingToApply <= 0) return inv;
    if (inv.status !== 'paid' || inv.payment?.method !== 'credit') return inv;
    if (inv.payment.customerId !== params.customerId) return inv;
    if (params.targetInvoiceNo && inv.invoiceNo !== params.targetInvoiceNo) return inv;

    const invRate = inv.exchangeRate || 1;
    const invRemainingLocal = round2(getCreditInvoiceRemaining(inv) * invRate);
    if (invRemainingLocal <= 0) return inv;

    const applyLocal = round2(Math.min(remainingToApply, invRemainingLocal));
    const applyInvCurrency = round2(applyLocal / invRate);
    const nextSettled = round2(Math.min(inv.netTotal, (inv.creditSettledAmount || 0) + applyInvCurrency));
    remainingToApply = round2(Math.max(0, remainingToApply - applyLocal));
    allocatedInvoices.push({ invoiceNo: inv.invoiceNo, appliedAmount: applyInvCurrency });

    return {
      ...inv,
      creditSettledAmount: nextSettled,
    };
  });

  const nextCustomers = params.customers.map((c) =>
    c.id === params.customerId
      ? { ...c, currentBalance: round2(Math.max(0, c.currentBalance - params.amountInLocal)) }
      : c
  );

  return {
    invoices: nextInvoices,
    customers: nextCustomers,
    allocatedInvoices,
  };
}

export function buildCustomerCreditReceiptJournalEntry(params: {
  receiptNo: string;
  date: string;
  branchId: string;
  customer: Customer;
  targetAccountCode: string;
  targetAccountName?: string;
  currencyCode: string;
  exchangeRate: number;
  amountInCurrency: number;
  invoiceNo?: string;
  notes?: string;
  accounts: Account[];
  intermediate: IntermediateAccounts;
  createdBy: string;
}): JournalEntry {
  const exRate = params.exchangeRate || 1;
  const localAmount = round2(params.amountInCurrency * exRate);
  const custAcct = params.customer.accountCode || params.intermediate.creditCustomerIntermediateAccount;
  const targetName =
    params.targetAccountName || getAccountName(params.accounts, params.targetAccountCode);
  const custAcctName = getAccountName(params.accounts, custAcct);
  const invoiceSuffix = params.invoiceNo ? ` لفاتورة ${params.invoiceNo}` : '';

  return makeBalancedEntry({
    entryNo: params.receiptNo,
    date: params.date,
    branchId: params.branchId,
    sourceModule: 'gl_receipt',
    sourceDocNo: params.receiptNo,
    description:
      params.notes?.trim() ||
      `سند قبض سداد مبيعات آجلة من العميل ${params.customer.nameAr}${invoiceSuffix}`,
    lines: [
      {
        accountCode: params.targetAccountCode,
        accountName: targetName,
        description: `تحصيل نقدي/بنكي من العميل ${params.customer.nameAr}${invoiceSuffix}`,
        currencyCode: params.currencyCode,
        exchangeRate: exRate,
        debit: localAmount,
        credit: 0,
      },
      {
        accountCode: custAcct,
        accountName: custAcctName,
        analyticalCode: params.customer.id,
        description: `تخفيض مديونية العميل ${params.customer.nameAr}${invoiceSuffix}`,
        currencyCode: params.currencyCode,
        exchangeRate: exRate,
        debit: 0,
        credit: localAmount,
      },
    ],
    createdBy: params.createdBy,
  });
}

export const DEFAULT_ITEM_REORDER_LEVEL = 20;

export function getItemReorderLevel(item: Pick<Item, 'reorderLevel'>): number {
  const val = item.reorderLevel;
  if (typeof val !== 'number' || Number.isNaN(val)) return DEFAULT_ITEM_REORDER_LEVEL;
  return round3(Math.max(0, val));
}

export function getItemTotalStock(
  item: Pick<Item, 'stockByWarehouse'>,
  warehouseId?: string
): number {
  if (warehouseId && warehouseId !== 'ALL') {
    return round3(Number(item.stockByWarehouse?.[warehouseId] || 0));
  }
  const total = Object.values(item.stockByWarehouse || {}).reduce(
    (sum, qty) => sum + Number(qty || 0),
    0
  );
  return round3(total);
}

export type InventoryStockStatus = 'out' | 'reorder' | 'ok';

export function getItemStockStatus(
  item: Pick<Item, 'stockByWarehouse' | 'reorderLevel'>,
  warehouseId?: string
): InventoryStockStatus {
  const stock = getItemTotalStock(item, warehouseId);
  if (stock <= 0) return 'out';
  const reorder = getItemReorderLevel(item);
  if (stock <= reorder) return 'reorder';
  return 'ok';
}

export function evaluateInventoryAlerts(
  items: Item[],
  warehouseId?: string
): {
  totalItems: number;
  lowStockCount: number;
  outOfStockCount: number;
  alertCount: number;
  totalStockValue: number;
  alertItems: Array<{
    item: Item;
    stock: number;
    reorderLevel: number;
    status: Exclude<InventoryStockStatus, 'ok'>;
    deficit: number;
  }>;
} {
  let lowStockCount = 0;
  let outOfStockCount = 0;
  let totalStockValue = 0;
  const alertItems: Array<{
    item: Item;
    stock: number;
    reorderLevel: number;
    status: Exclude<InventoryStockStatus, 'ok'>;
    deficit: number;
  }> = [];

  for (const item of items) {
    const stock = getItemTotalStock(item, warehouseId);
    const reorderLevel = getItemReorderLevel(item);
    totalStockValue = round2(totalStockValue + Math.max(0, stock) * (item.cost || 0));

    const status = getItemStockStatus(item, warehouseId);
    if (status === 'out') {
      outOfStockCount++;
      alertItems.push({
        item,
        stock,
        reorderLevel,
        status: 'out',
        deficit: round3(Math.max(0, reorderLevel - stock)),
      });
    } else if (status === 'reorder') {
      lowStockCount++;
      alertItems.push({
        item,
        stock,
        reorderLevel,
        status: 'reorder',
        deficit: round3(Math.max(0, reorderLevel - stock)),
      });
    }
  }

  alertItems.sort((a, b) => {
    if (a.status !== b.status) return a.status === 'out' ? -1 : 1;
    const ratioA = a.stock / Math.max(a.reorderLevel, 1);
    const ratioB = b.stock / Math.max(b.reorderLevel, 1);
    return ratioA - ratioB;
  });

  return {
    totalItems: items.length,
    lowStockCount,
    outOfStockCount,
    alertCount: lowStockCount + outOfStockCount,
    totalStockValue,
    alertItems,
  };
}

export function applyInventoryItemUpdate(params: {
  items: Item[];
  itemId: string;
  newCost?: number;
  newReorderLevel?: number;
  warehouseId?: string;
  warehouseNameAr?: string;
  newWarehouseStock?: number;
  reason?: string;
  userId: string;
  userName: string;
  nowIso?: string;
}): {
  items: Item[];
  records: InventoryAdjustmentRecord[];
} {
  const iso = params.nowIso || new Date().toISOString();
  const date = iso.slice(0, 10);
  const time = iso.slice(11, 19);
  const records: InventoryAdjustmentRecord[] = [];

  const nextItems = params.items.map((item) => {
    if (item.id !== params.itemId) return item;

    let updated = { ...item, stockByWarehouse: { ...item.stockByWarehouse } };

    if (typeof params.newCost === 'number' && !Number.isNaN(params.newCost)) {
      const cleanCost = round2(Math.max(0, params.newCost));
      if (cleanCost !== item.cost) {
        records.push({
          id: `INV-COST-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          timestamp: iso,
          date,
          time,
          itemId: item.id,
          itemNameAr: item.nameAr,
          itemNameEn: item.nameEn,
          type: 'cost_update',
          previousCost: item.cost,
          newCost: cleanCost,
          reason: params.reason?.trim() || 'تحديث تكلفة الصنف من إدارة المخزون',
          userId: params.userId,
          userName: params.userName,
        });
        updated.cost = cleanCost;
      }
    }

    if (typeof params.newReorderLevel === 'number' && !Number.isNaN(params.newReorderLevel)) {
      const cleanReorder = round3(Math.max(0, params.newReorderLevel));
      const prevReorder = getItemReorderLevel(item);
      if (cleanReorder !== prevReorder) {
        records.push({
          id: `INV-REORD-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          timestamp: iso,
          date,
          time,
          itemId: item.id,
          itemNameAr: item.nameAr,
          itemNameEn: item.nameEn,
          type: 'reorder_level_update',
          previousReorderLevel: prevReorder,
          newReorderLevel: cleanReorder,
          reason: params.reason?.trim() || 'تحديث حد الطلب للصنف',
          userId: params.userId,
          userName: params.userName,
        });
        updated.reorderLevel = cleanReorder;
      }
    }

    if (
      params.warehouseId &&
      params.warehouseId !== 'ALL' &&
      typeof params.newWarehouseStock === 'number' &&
      !Number.isNaN(params.newWarehouseStock)
    ) {
      const cleanStock = round3(Math.max(0, params.newWarehouseStock));
      const prevStock = round3(Number(item.stockByWarehouse?.[params.warehouseId] || 0));
      if (cleanStock !== prevStock) {
        records.push({
          id: `INV-STK-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          timestamp: iso,
          date,
          time,
          itemId: item.id,
          itemNameAr: item.nameAr,
          itemNameEn: item.nameEn,
          type: 'stock_adjustment',
          warehouseId: params.warehouseId,
          warehouseNameAr: params.warehouseNameAr,
          previousStock: prevStock,
          newStock: cleanStock,
          reason: params.reason?.trim() || 'تسوية / تغذية رصيد المخزن',
          userId: params.userId,
          userName: params.userName,
        });
        updated.stockByWarehouse[params.warehouseId] = cleanStock;
      }
    }

    return updated;
  });

  return { items: nextItems, records };
}

export function applyBulkCostPercentageUpdate(params: {
  items: Item[];
  targetItemIds: string[];
  percentageDelta: number; // e.g. 10 for +10%, -5 for -5%
  reason?: string;
  userId: string;
  userName: string;
  nowIso?: string;
}): {
  items: Item[];
  records: InventoryAdjustmentRecord[];
} {
  const iso = params.nowIso || new Date().toISOString();
  const date = iso.slice(0, 10);
  const time = iso.slice(11, 19);
  const targetSet = new Set(params.targetItemIds);
  const factor = 1 + params.percentageDelta / 100;
  const records: InventoryAdjustmentRecord[] = [];

  if (params.percentageDelta === 0 || targetSet.size === 0) {
    return { items: params.items, records };
  }

  const nextItems = params.items.map((item) => {
    if (!targetSet.has(item.id)) return item;
    const nextCost = round2(Math.max(0, item.cost * factor));
    if (nextCost === item.cost) return item;
    records.push({
      id: `INV-BCOST-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      timestamp: iso,
      date,
      time,
      itemId: item.id,
      itemNameAr: item.nameAr,
      itemNameEn: item.nameEn,
      type: 'bulk_cost_update',
      previousCost: item.cost,
      newCost: nextCost,
      reason:
        params.reason?.trim() ||
        `تعديل جماعي للتكلفة بنسبة ${params.percentageDelta > 0 ? '+' : ''}${params.percentageDelta}%`,
      userId: params.userId,
      userName: params.userName,
    });
    return { ...item, cost: nextCost };
  });

  return { items: nextItems, records };
}

export type DashboardPeriodKey = 'today' | 'week' | 'month' | 'year';

export function getPeriodDateRange(
  period: DashboardPeriodKey,
  refDateStr?: string
): { fromDate: string; toDate: string } {
  const refStr = refDateStr || new Date().toISOString().slice(0, 10);
  const [y, m, d] = refStr.split('-').map(Number);
  const refDate = new Date(Date.UTC(y, (m || 1) - 1, d || 1));

  if (period === 'today') {
    return { fromDate: refStr, toDate: refStr };
  }
  if (period === 'week') {
    const start = new Date(refDate);
    start.setUTCDate(start.getUTCDate() - 6);
    return {
      fromDate: start.toISOString().slice(0, 10),
      toDate: refStr,
    };
  }
  if (period === 'month') {
    const monthStart = `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-01`;
    const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const monthEnd = `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
    return { fromDate: monthStart, toDate: monthEnd };
  }
  return {
    fromDate: `${String(y).padStart(4, '0')}-01-01`,
    toDate: `${String(y).padStart(4, '0')}-12-31`,
  };
}

export interface DailySalesPoint {
  date: string;
  label: string;
  sales: number;
  returns: number;
  netSales: number;
  invoiceCount: number;
}

export interface TopSellingItemPoint {
  itemId: string;
  itemName: string;
  qty: number;
  revenue: number;
  invoiceCount: number;
}

export interface CustomerSalesDistributionPoint {
  customerId: string;
  customerName: string;
  revenue: number;
  invoiceCount: number;
  sharePct: number;
}

export function computeSalesDashboardAnalytics(params: {
  invoices: SalesInvoice[];
  returns: SalesReturn[];
  customers: Customer[];
  fromDate: string;
  toDate: string;
  isAr?: boolean;
}): {
  totalSales: number;
  totalReturns: number;
  netSales: number;
  invoiceCount: number;
  averageInvoiceValue: number;
  totalQtySold: number;
  dailySales: DailySalesPoint[];
  topItemsByRevenue: TopSellingItemPoint[];
  topItemsByQty: TopSellingItemPoint[];
  salesByCustomer: CustomerSalesDistributionPoint[];
} {
  const isAr = params.isAr ?? true;
  const filteredInvoices = params.invoices.filter(
    (inv) =>
      inv.status === 'paid' &&
      inv.date >= params.fromDate &&
      inv.date <= params.toDate
  );
  const filteredReturns = params.returns.filter(
    (ret) => ret.date >= params.fromDate && ret.date <= params.toDate
  );

  let totalSales = 0;
  let totalReturns = 0;
  let totalQtySold = 0;

  const dailyMap = new Map<
    string,
    { sales: number; returns: number; invoiceCount: number }
  >();
  const itemMap = new Map<
    string,
    { itemId: string; itemName: string; qty: number; revenue: number; invoices: Set<string> }
  >();
  const customerMap = new Map<
    string,
    { customerId: string; customerName: string; revenue: number; invoiceCount: number }
  >();

  for (const inv of filteredInvoices) {
    const rate = inv.exchangeRate || 1;
    const invTotal = round2(inv.netTotal * rate);
    totalSales = round2(totalSales + invTotal);

    const dayEntry = dailyMap.get(inv.date) || {
      sales: 0,
      returns: 0,
      invoiceCount: 0,
    };
    dayEntry.sales = round2(dayEntry.sales + invTotal);
    dayEntry.invoiceCount += 1;
    dailyMap.set(inv.date, dayEntry);

    for (const line of inv.lines) {
      const lineQtyBase = round3((line.qty + line.freeQty) * (line.unitFactor || 1));
      totalQtySold = round3(totalQtySold + line.qty + line.freeQty);
      const lineRevenue = round2(line.lineTotalNet * rate);

      const existing = itemMap.get(line.itemId) || {
        itemId: line.itemId,
        itemName: isAr ? line.itemNameAr : line.itemNameEn,
        qty: 0,
        revenue: 0,
        invoices: new Set<string>(),
      };
      existing.qty = round3(existing.qty + lineQtyBase);
      existing.revenue = round2(existing.revenue + lineRevenue);
      existing.invoices.add(inv.invoiceNo);
      itemMap.set(line.itemId, existing);
    }

    const custId = inv.payment?.customerId || 'WALK_IN';
    const matchedCust = params.customers.find((c) => c.id === custId);
    const custName =
      inv.payment?.customerName ||
      (matchedCust ? (isAr ? matchedCust.nameAr : matchedCust.nameEn) : undefined) ||
      (isAr ? 'عميل نقدي عام' : 'Walk-in Cash Customer');

    const custEntry = customerMap.get(custId) || {
      customerId: custId,
      customerName: custName,
      revenue: 0,
      invoiceCount: 0,
    };
    custEntry.revenue = round2(custEntry.revenue + invTotal);
    custEntry.invoiceCount += 1;
    customerMap.set(custId, custEntry);
  }

  for (const ret of filteredReturns) {
    const rate = ret.exchangeRate || 1;
    const retTotal = round2(ret.netTotal * rate);
    totalReturns = round2(totalReturns + retTotal);

    const dayEntry = dailyMap.get(ret.date) || {
      sales: 0,
      returns: 0,
      invoiceCount: 0,
    };
    dayEntry.returns = round2(dayEntry.returns + retTotal);
    dailyMap.set(ret.date, dayEntry);
  }

  const dailySales: DailySalesPoint[] = Array.from(dailyMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, val]) => ({
      date,
      label: date.slice(5), // MM-DD
      sales: val.sales,
      returns: val.returns,
      netSales: round2(val.sales - val.returns),
      invoiceCount: val.invoiceCount,
    }));

  const allItems: TopSellingItemPoint[] = Array.from(itemMap.values()).map((it) => ({
    itemId: it.itemId,
    itemName: it.itemName,
    qty: it.qty,
    revenue: it.revenue,
    invoiceCount: it.invoices.size,
  }));

  const topItemsByRevenue = [...allItems].sort((a, b) => b.revenue - a.revenue);
  const topItemsByQty = [...allItems].sort((a, b) => b.qty - a.qty);

  const salesByCustomer: CustomerSalesDistributionPoint[] = Array.from(customerMap.values())
    .sort((a, b) => b.revenue - a.revenue)
    .map((c) => ({
      ...c,
      sharePct: totalSales > 0 ? round2((c.revenue / totalSales) * 100) : 0,
    }));

  const invoiceCount = filteredInvoices.length;
  return {
    totalSales,
    totalReturns,
    netSales: round2(totalSales - totalReturns),
    invoiceCount,
    averageInvoiceValue: invoiceCount > 0 ? round2(totalSales / invoiceCount) : 0,
    totalQtySold,
    dailySales,
    topItemsByRevenue,
    topItemsByQty,
    salesByCustomer,
  };
}

export function canUserEditCustomers(user: PosUser | null | undefined): boolean {
  if (!user || !user.isActive) return false;
  if (user.id === '1') return true;
  const posi010Perm = user.screenPermissions?.find((p) => p.screenId === 'POSI010');
  return user.userType === 'general' && Boolean(posi010Perm?.edit);
}

export function updateCustomerInDatabase(params: {
  db: PosDatabase;
  customerId: string;
  patch: Partial<Customer>;
  actorUser: PosUser | null | undefined;
  syncHistoricalRecords?: boolean;
}):
  | { ok: true; db: PosDatabase; updatedCustomer: Customer }
  | { ok: false; errorAr: string; errorEn: string } {
  if (!canUserEditCustomers(params.actorUser)) {
    return {
      ok: false,
      errorAr: 'تعديل بيانات العملاء متاح لمدير النظام أو المستخدمين المخولين فقط',
      errorEn: 'Customer editing is restricted to System Administrator or authorized managers',
    };
  }

  const existing = params.db.customers.find((c) => c.id === params.customerId);
  if (!existing) {
    return {
      ok: false,
      errorAr: 'لم يتم العثور على العميل المحدد',
      errorEn: 'Customer not found',
    };
  }

  const nextNameAr = (params.patch.nameAr ?? existing.nameAr).trim();
  if (!nextNameAr) {
    return {
      ok: false,
      errorAr: 'اسم العميل بالعربي مطلوب ولا يمكن تركه فارغاً',
      errorEn: 'Customer Arabic name is required',
    };
  }

  const nextNameEn = (params.patch.nameEn ?? existing.nameEn).trim() || nextNameAr;
  const nextMobile = (params.patch.mobile ?? existing.mobile).trim();

  if (nextMobile) {
    const duplicate = params.db.customers.find(
      (c) => c.id !== existing.id && c.mobile.trim() === nextMobile
    );
    if (duplicate) {
      return {
        ok: false,
        errorAr: `رقم الهاتف مسجل مسبقاً لعميل آخر (${duplicate.nameAr})`,
        errorEn: `Mobile number is already assigned to another customer (${duplicate.nameEn})`,
      };
    }
  }

  const nextCustomerType = params.patch.customerType ?? existing.customerType;
  if (existing.customerType === 'credit' && nextCustomerType === 'cash' && existing.currentBalance > 0) {
    return {
      ok: false,
      errorAr: 'لا يمكن تحويل عميل آجل إلى نقدي ولديه رصيد ذمم قائم',
      errorEn: 'Cannot switch a credit customer with an open balance to cash',
    };
  }

  const nextCreditLimit = Number(params.patch.creditLimit ?? existing.creditLimit);
  if (!Number.isFinite(nextCreditLimit) || nextCreditLimit < 0) {
    return {
      ok: false,
      errorAr: 'سقف الائتمان يجب أن يكون رقماً موجباً أو صفراً',
      errorEn: 'Credit limit must be zero or positive',
    };
  }

  const rawAccountCode = (params.patch.accountCode ?? existing.accountCode).trim();
  const nextAccountCode =
    nextCustomerType === 'credit' && !rawAccountCode
      ? params.db.intermediateAccounts.creditCustomerIntermediateAccount
      : rawAccountCode;

  const updatedCustomer: Customer = {
    ...existing,
    ...params.patch,
    // Preserve immutable identity and ledger balances
    id: existing.id,
    currentBalance: existing.currentBalance,
    loyaltyPointsBalance: existing.loyaltyPointsBalance,
    loyaltyTotalEarned: existing.loyaltyTotalEarned,
    loyaltyTotalRedeemed: existing.loyaltyTotalRedeemed,
    nameAr: nextNameAr,
    nameEn: nextNameEn,
    mobile: nextMobile,
    email: (params.patch.email ?? existing.email).trim(),
    address: (params.patch.address ?? existing.address).trim(),
    creditLimit: round2(nextCreditLimit),
    customerType: nextCustomerType,
    accountCode: nextAccountCode,
    creditPin: (params.patch.creditPin ?? existing.creditPin).trim(),
    discountCardNo: (params.patch.discountCardNo ?? existing.discountCardNo).trim(),
    idType: (params.patch.idType ?? existing.idType).trim(),
    idNumber: (params.patch.idNumber ?? existing.idNumber).trim(),
  };

  const syncRecords = params.syncHistoricalRecords !== false;

  const nextCustomers = params.db.customers.map((c) =>
    c.id === existing.id ? updatedCustomer : c
  );

  if (!syncRecords) {
    return {
      ok: true,
      updatedCustomer,
      db: {
        ...params.db,
        customers: nextCustomers,
      },
    };
  }

  const nextInvoices = params.db.invoices.map((inv) =>
    inv.payment?.customerId === existing.id
      ? {
          ...inv,
          payment: {
            ...inv.payment,
            customerName: updatedCustomer.nameAr,
            customerMobile: updatedCustomer.mobile,
          },
        }
      : inv
  );

  const nextReturns = params.db.returns.map((ret) =>
    ret.customerId === existing.id
      ? {
          ...ret,
          customerName: updatedCustomer.nameAr,
        }
      : ret
  );

  const nextCreditReceipts = (params.db.creditReceipts || []).map((rc) =>
    rc.customerId === existing.id
      ? {
          ...rc,
          customerName: updatedCustomer.nameAr,
        }
      : rc
  );

  return {
    ok: true,
    updatedCustomer,
    db: {
      ...params.db,
      customers: nextCustomers,
      invoices: nextInvoices,
      returns: nextReturns,
      creditReceipts: nextCreditReceipts,
    },
  };
}

export function buildDefaultScreenPermissions(role: 'admin' | 'cashier' | 'supervisor'): ScreenPermission[] {
  const allScreens: Array<{
    screenId: string;
    screenNameAr: string;
    screenNameEn: string;
    category: ScreenPermission['category'];
  }> = [
    // Setup (تهيئة النظام)
    { screenId: 'POSS001', screenNameAr: 'متغيرات وإعدادات نقاط البيع', screenNameEn: 'POS Variables & Settings', category: 'setup' },
    { screenId: 'POSS002', screenNameAr: 'صلاحيات المستخدمين', screenNameEn: 'User Permissions', category: 'setup' },
    { screenId: 'POSS003', screenNameAr: 'النسخ الاحتياطية والاسترجاع', screenNameEn: 'Backup & Restore', category: 'setup' },
    // Inputs (مدخلات النظام)
    { screenId: 'POSI009', screenNameAr: 'مجموعة عملاء نقاط البيع', screenNameEn: 'POS Customer Groups', category: 'inputs' },
    { screenId: 'POSI001', screenNameAr: 'أجهزة وآلات نقاط بيع', screenNameEn: 'POS Terminals & Machines', category: 'inputs' },
    { screenId: 'POSI002', screenNameAr: 'لوحة المفاتيح الإضافية', screenNameEn: 'Extra Keyboards', category: 'inputs' },
    { screenId: 'POSI003', screenNameAr: 'أصناف لوحة المفاتيح', screenNameEn: 'Keyboard Items', category: 'inputs' },
    { screenId: 'POSI004', screenNameAr: 'مفاتيح المساعدة', screenNameEn: 'Help Shortcut Keys', category: 'inputs' },
    { screenId: 'POSI005', screenNameAr: 'أنواع الميازين', screenNameEn: 'Scale Types', category: 'inputs' },
    { screenId: 'POSI006', screenNameAr: 'مفاتيح أصناف الموزنات', screenNameEn: 'Weighted Item Keys', category: 'inputs' },
    { screenId: 'POSI007', screenNameAr: 'بطائق الدفع المسبق والكوبونات', screenNameEn: 'Prepaid Cards & Coupons', category: 'inputs' },
    { screenId: 'POSI008', screenNameAr: 'ترميز برامج نقاطي', screenNameEn: 'Loyalty Programs Setup', category: 'inputs' },
    { screenId: 'POSI010', screenNameAr: 'بيانات عملاء نقاط البيع', screenNameEn: 'POS Customers Data', category: 'inputs' },
    { screenId: 'POSI014', screenNameAr: 'تحديث قاعدة البيانات', screenNameEn: 'Update Database', category: 'inputs' },
    // Operations (عمليات النظام)
    { screenId: 'POST001', screenNameAr: 'فاتورة المبيعات', screenNameEn: 'Sales Invoice', category: 'operations' },
    { screenId: 'POST002', screenNameAr: 'فاتورة مردود المبيعات', screenNameEn: 'Sales Return Invoice', category: 'operations' },
    { screenId: 'POST003', screenNameAr: 'استعراض الفواتير المعلقة', screenNameEn: 'Suspended Invoices', category: 'operations' },
    { screenId: 'POST017', screenNameAr: 'استعراض حركة الفواتير', screenNameEn: 'Invoice Movement Inquiry', category: 'operations' },
    { screenId: 'POST016', screenNameAr: 'قارئ الأسعار', screenNameEn: 'Price Reader', category: 'operations' },
    { screenId: 'POST010', screenNameAr: 'الدفع النقدي للفواتير', screenNameEn: 'Cash Payment for Invoices', category: 'operations' },
    { screenId: 'POST006', screenNameAr: 'الدفع النقدي للمرتجعات', screenNameEn: 'Cash Payment for Returns', category: 'operations' },
    { screenId: 'POST020', screenNameAr: 'ربط الفاتورة بعميل نقاطي', screenNameEn: 'Link Invoice to Loyalty', category: 'operations' },
    { screenId: 'POST021', screenNameAr: 'استعراض حركة النقاط', screenNameEn: 'Points Movement Inquiry', category: 'operations' },
    { screenId: 'POST009', screenNameAr: 'معلومات الآلات (نقطة البيع)', screenNameEn: 'Terminal Info', category: 'operations' },
    { screenId: 'POST012', screenNameAr: 'ملخص مبيعات الكاشيرات', screenNameEn: 'Cashier Sales Summary', category: 'operations' },
    { screenId: 'POST022', screenNameAr: 'جرد أصناف مردود المبيعات', screenNameEn: 'Return Items Inventory Count', category: 'operations' },
    { screenId: 'POST013', screenNameAr: 'تصفية مبيعات الكاشيرات', screenNameEn: 'Cashier Sales Settlement', category: 'operations' },
    { screenId: 'POST014', screenNameAr: 'العهد المالية للكاشيرات', screenNameEn: 'Cashier Financial Custody', category: 'operations' },
    { screenId: 'POST015', screenNameAr: 'فائض وعجز مبيعات الكاشيرات', screenNameEn: 'Cashier Surplus & Shortage', category: 'operations' },
    { screenId: 'POST023', screenNameAr: 'الوصفة الطبية', screenNameEn: 'Medical Prescription', category: 'operations' },
    { screenId: 'GENR030', screenNameAr: 'طباعة الباركود', screenNameEn: 'Barcode Printing', category: 'operations' },
    // ERP Integration & Posting (الترحيل والتكامل المحاسبي)
    { screenId: 'POST004', screenNameAr: 'ترحيل فواتير المبيعات', screenNameEn: 'Post Sales Invoices', category: 'erp' },
    { screenId: 'POST005', screenNameAr: 'ترحيل فواتير مردود المبيعات', screenNameEn: 'Post Sales Returns', category: 'erp' },
    { screenId: 'POST011', screenNameAr: 'ترحيل الدفع النقدي والاستبدالات', screenNameEn: 'Post Cash Payouts & Exchanges', category: 'erp' },
    { screenId: 'POSSYNC', screenNameAr: 'مزامنة البيانات (نقاط البيع المنفصل)', screenNameEn: 'Branch Server Sync', category: 'erp' },
    { screenId: 'GLST001', screenNameAr: 'قيود اليومية والأستاذ العام', screenNameEn: 'General Ledger & Journals', category: 'erp' },
    { screenId: 'GLST004', screenNameAr: 'سندات القبض والصرف', screenNameEn: 'Receipt & Payment Vouchers', category: 'erp' },
    { screenId: 'ARST017', screenNameAr: 'فواتير المبيعات مستحقة السداد (الشبكة)', screenNameEn: 'Card Receivables Settlement', category: 'erp' },
    { screenId: 'ERPINV', screenNameAr: 'الأصناف والمخازن والتسعيرة والعروض', screenNameEn: 'Items, Warehouses, Pricing & Promos', category: 'erp' },
    { screenId: 'INVMGT', screenNameAr: 'إدارة المخزون ومراقبة الأرصدة والتكاليف', screenNameEn: 'Inventory, Reorder Alerts & Cost Control', category: 'erp' },
    { screenId: 'ERPACC', screenNameAr: 'الدليل المحاسبي والحسابات الوسيطة', screenNameEn: 'Chart of Accounts & Intermediates', category: 'erp' },
    // Reports (التقارير والرقابة)
    { screenId: 'POSR001', screenNameAr: 'تقارير الرقابة (الحذف والمعلقة)', screenNameEn: 'Audit & Control Reports', category: 'reports' },
    { screenId: 'POSR002', screenNameAr: 'لوحة تحكم ومخططات المبيعات', screenNameEn: 'Sales Analytics Dashboard', category: 'reports' },
  ];

  return allScreens.map((s) => {
    const isCashierAllowed =
      role === 'admin' ||
      (role === 'supervisor' && s.screenId !== 'POSS002' && s.screenId !== 'POSS003') ||
      (role === 'cashier' &&
        [
          'POST001',
          'POST002',
          'POST003',
          'POST017',
          'POST016',
          'POST010',
          'POST006',
          'POST020',
          'POST021',
          'POST012',
          'POST013',
          'POST023',
          'POSI004',
          'POSI010',
        ].includes(s.screenId));

    return {
      ...s,
      include: isCashierAllowed,
      add: isCashierAllowed,
      edit: role !== 'cashier' || s.screenId === 'POST001',
      delete: role !== 'cashier',
      view: isCashierAllowed,
      print: isCashierAllowed,
      exportReport: role !== 'cashier',
    };
  });
}

export function buildDefaultOperationPermissions(role: 'admin' | 'cashier' | 'supervisor'): OperationPermissions {
  if (role === 'admin') {
    return {
      canEditDiscountedItemDiscount: true,
      canUndoCtrlU: true,
      canPrintPreviousInvoicesCtrlT: true,
      canPrintLastInvoiceOnly: false,
      requireSalesInvoiceNoInReturn: false,
      canUseSuspendedInvoices: true,
      canDeleteItemF3: true,
      canEditQtyF8: true,
      canDecreaseQty: true,
      canApproveSalesReturn: true,
      canLoadAllInvoiceItemsToReturn: true,
      canOpenMultipleInstances: true,
      maxInvoiceDiscountPct: 50,
      maxItemExtraDiscountPct: 50,
      maxTotalDiscountPct: 50,
      sellBelowCost: 'warn',
      sellAboveMaxPrice: 'allow',
      sellBelowMinPrice: 'warn',
      priceEditPermission: 'allow',
      searchMatchMode: 'contains',
      maxPrintCount: 5,
    };
  }
  if (role === 'supervisor') {
    return {
      canEditDiscountedItemDiscount: true,
      canUndoCtrlU: true,
      canPrintPreviousInvoicesCtrlT: true,
      canPrintLastInvoiceOnly: false,
      requireSalesInvoiceNoInReturn: false,
      canUseSuspendedInvoices: true,
      canDeleteItemF3: true,
      canEditQtyF8: true,
      canDecreaseQty: true,
      canApproveSalesReturn: true,
      canLoadAllInvoiceItemsToReturn: true,
      canOpenMultipleInstances: true,
      maxInvoiceDiscountPct: 25,
      maxItemExtraDiscountPct: 25,
      maxTotalDiscountPct: 25,
      sellBelowCost: 'warn',
      sellAboveMaxPrice: 'allow',
      sellBelowMinPrice: 'warn',
      priceEditPermission: 'by_allowed_levels',
      searchMatchMode: 'contains',
      maxPrintCount: 5,
    };
  }
  return {
    canEditDiscountedItemDiscount: false,
    canUndoCtrlU: true,
    canPrintPreviousInvoicesCtrlT: false,
    canPrintLastInvoiceOnly: true,
    requireSalesInvoiceNoInReturn: true,
    canUseSuspendedInvoices: true,
    canDeleteItemF3: false,
    canEditQtyF8: true,
    canDecreaseQty: false,
    canApproveSalesReturn: false,
    canLoadAllInvoiceItemsToReturn: true,
    canOpenMultipleInstances: false,
    maxInvoiceDiscountPct: 10,
    maxItemExtraDiscountPct: 5,
    maxTotalDiscountPct: 10,
    sellBelowCost: 'deny',
    sellAboveMaxPrice: 'deny',
    sellBelowMinPrice: 'deny',
    priceEditPermission: 'deny',
    searchMatchMode: 'starts_with',
    maxPrintCount: 2,
  };
}

export function canUserManageUsers(user: PosUser | null | undefined): boolean {
  if (!user || !user.isActive) return false;
  if (user.id === '1') return true;
  const poss002 = user.screenPermissions?.find((p) => p.screenId === 'POSS002');
  return user.userType === 'general' && Boolean(poss002?.include && (poss002?.add || poss002?.edit));
}

export function getNextUserId(users: PosUser[]): string {
  const maxNumeric = users.reduce((max, u) => {
    const n = Number(u.id);
    return Number.isInteger(n) && n > max ? n : max;
  }, 0);
  return String(maxNumeric + 1);
}

export function createUserAccount(params: {
  db: PosDatabase;
  actorUser: PosUser | null | undefined;
  input: {
    id?: string;
    nameAr: string;
    nameEn?: string;
    password: string;
    roleTemplate: 'admin' | 'supervisor' | 'cashier';
    branchId?: string;
    machineId?: string;
    cashboxId?: string;
    advanceAccountCode?: string;
    surplusAccountCode?: string;
    isActive?: boolean;
  };
}):
  | { ok: true; db: PosDatabase; user: PosUser }
  | { ok: false; errorAr: string; errorEn: string } {
  if (!canUserManageUsers(params.actorUser)) {
    return {
      ok: false,
      errorAr: 'إضافة وتعديل حسابات المستخدمين متاح لمدير النظام فقط',
      errorEn: 'Managing user accounts is restricted to System Administrator',
    };
  }

  const userId = (params.input.id ?? getNextUserId(params.db.users)).trim();
  if (!userId) {
    return {
      ok: false,
      errorAr: 'يرجى إدخال رقم المستخدم',
      errorEn: 'User ID is required',
    };
  }

  if (params.db.users.some((u) => u.id === userId)) {
    return {
      ok: false,
      errorAr: `رقم المستخدم (${userId}) مستخدم بالفعل، اختر رقماً آخر`,
      errorEn: `User ID (${userId}) already exists`,
    };
  }

  const nameAr = params.input.nameAr.trim();
  if (!nameAr) {
    return {
      ok: false,
      errorAr: 'اسم المستخدم بالعربي مطلوب',
      errorEn: 'User Arabic name is required',
    };
  }

  const password = params.input.password.trim();
  if (!password) {
    return {
      ok: false,
      errorAr: 'كلمة السر مطلوبة',
      errorEn: 'Password is required',
    };
  }

  const nameEn = (params.input.nameEn || '').trim() || nameAr;
  const branchId = params.input.branchId || params.db.branches[0]?.id || '1';
  const machineId = params.input.machineId || params.db.machines[0]?.id || '1';
  const cashboxId = params.input.cashboxId || params.db.cashboxes[0]?.id || '1';
  const role = params.input.roleTemplate;

  const allowedMachineIds =
    role === 'cashier'
      ? [machineId]
      : params.db.machines.map((m) => m.id);

  const newUser: PosUser = {
    id: userId,
    nameAr,
    nameEn,
    password,
    authMethod: 'password',
    userType: role === 'cashier' ? 'pos_only' : 'general',
    employeeId: userId,
    branchId,
    cashboxId,
    advanceAccountCode: (params.input.advanceAccountCode || '1161010001').trim(),
    analyticalAccountCode: userId,
    surplusAccountCode: (params.input.surplusAccountCode || params.db.intermediateAccounts.posSurplusAccount || '4191010001').trim(),
    connectionType: 'network',
    machineId,
    barcodePrinterName: 'XPrinter XP-365B',
    barcodePrinterPath: 'C:\\Ys_Erp\\Ys_Print_Barcode\\Ys_Print_Barcode.Btw',
    allowedMachineIds: allowedMachineIds.length > 0 ? allowedMachineIds : [machineId],
    screenPermissions: buildDefaultScreenPermissions(role),
    operationPermissions: buildDefaultOperationPermissions(role),
    isActive: params.input.isActive !== false,
  };

  return {
    ok: true,
    user: newUser,
    db: {
      ...params.db,
      users: [...params.db.users, newUser],
    },
  };
}

export interface ItemPricingValidationResult {
  valid: boolean;
  errorAr?: string;
  errorEn?: string;
  belowCostUnits: {
    unitNameAr: string;
    unitNameEn: string;
    unitCost: number;
    retailPrice: number;
  }[];
  hasZeroRetailUnit: boolean;
}

export function buildSuggestedUnitPricesFromCost(
  baseUnitCost: number,
  factor: number,
  markupPct = 10
): {
  prices: { 1: number; 2: number; 3: number };
  minPrice: number;
  maxPrice: number;
} {
  const safeCost = Number.isFinite(baseUnitCost) ? Math.max(0, baseUnitCost) : 0;
  const safeFactor = Number.isFinite(factor) && factor > 0 ? factor : 1;
  const unitCost = round2(safeCost * safeFactor);
  const safeMarkup = Number.isFinite(markupPct) ? Math.max(0, markupPct) : 10;
  const retail1 = round2(unitCost * (1 + safeMarkup / 100));
  const wholesale2 = round2(unitCost * (1 + (safeMarkup * 0.6) / 100));
  const vip3 = round2(unitCost * (1 + (safeMarkup * 0.4) / 100));
  return {
    prices: {
      1: retail1,
      2: wholesale2,
      3: vip3,
    },
    minPrice: 0,
    maxPrice: 0,
  };
}

export function validateItemCardPricing(
  item: Pick<Item, 'id' | 'nameAr' | 'cost' | 'units'>,
  options?: { allowSellBelowCost?: boolean }
): ItemPricingValidationResult {
  const cleanId = (item.id || '').trim();
  const cleanNameAr = (item.nameAr || '').trim();
  if (!cleanId || !cleanNameAr) {
    return {
      valid: false,
      errorAr: 'يرجى إدخال رقم الصنف واسم الصنف بالعربي',
      errorEn: 'Item Code and Arabic Name are required',
      belowCostUnits: [],
      hasZeroRetailUnit: false,
    };
  }

  if (!item.units || item.units.length === 0) {
    return {
      valid: false,
      errorAr: 'يجب أن يحتوي الصنف على وحدة بيع واحدة على الأقل',
      errorEn: 'Item must have at least 1 sales unit',
      belowCostUnits: [],
      hasZeroRetailUnit: true,
    };
  }

  for (const u of item.units) {
    if (!u.barcode?.trim() || !u.unitNameAr?.trim()) {
      return {
        valid: false,
        errorAr: 'يرجى تحديد اسم الوحدة والباركود لكل وحدة بيع',
        errorEn: 'Unit name and barcode are required for all units',
        belowCostUnits: [],
        hasZeroRetailUnit: false,
      };
    }
    if (!Number.isFinite(u.factor) || u.factor <= 0) {
      return {
        valid: false,
        errorAr: `معامل العبوة للوحدة (${u.unitNameAr}) يجب أن يكون أكبر من صفر`,
        errorEn: `Factor for unit (${u.unitNameEn}) must be greater than 0`,
        belowCostUnits: [],
        hasZeroRetailUnit: false,
      };
    }
    const retailPrice = Number(u.prices?.[1] ?? 0);
    if (!Number.isFinite(retailPrice) || retailPrice <= 0) {
      return {
        valid: false,
        errorAr: `يرجى إدخال سعر البيع (تجزئة 1) للوحدة (${u.unitNameAr}) بحيث يكون أكبر من صفر`,
        errorEn: `Please enter a positive Retail (1) price for unit (${u.unitNameEn})`,
        belowCostUnits: [],
        hasZeroRetailUnit: true,
      };
    }
    if (u.minPrice > 0 && u.maxPrice > 0 && u.minPrice > u.maxPrice) {
      return {
        valid: false,
        errorAr: `أدنى سعر (${u.minPrice}) أكبر من أعلى سعر (${u.maxPrice}) للوحدة (${u.unitNameAr})`,
        errorEn: `Min price (${u.minPrice}) cannot exceed max price (${u.maxPrice}) for unit (${u.unitNameEn})`,
        belowCostUnits: [],
        hasZeroRetailUnit: false,
      };
    }
  }

  const belowCostUnits = item.units
    .map((u) => {
      const unitCost = round2((item.cost || 0) * (u.factor || 1));
      const retailPrice = round2(Number(u.prices?.[1] ?? 0));
      return {
        unitNameAr: u.unitNameAr,
        unitNameEn: u.unitNameEn,
        unitCost,
        retailPrice,
      };
    })
    .filter((entry) => entry.unitCost > 0 && entry.retailPrice < entry.unitCost);

  if (belowCostUnits.length > 0 && !options?.allowSellBelowCost) {
    const first = belowCostUnits[0];
    return {
      valid: false,
      errorAr: `تنبيه: سعر التجزئة (${first.retailPrice.toLocaleString('en-US')}) للوحدة (${first.unitNameAr}) أقل من التكلفة (${first.unitCost.toLocaleString('en-US')})! يرجى تعديل سعر التجزئة أو تفعيل خيار السماح بالبيع بأقل من التكلفة.`,
      errorEn: `Retail price (${first.retailPrice}) for (${first.unitNameEn}) is lower than unit cost (${first.unitCost}). Update retail price or explicitly confirm selling below cost.`,
      belowCostUnits,
      hasZeroRetailUnit: false,
    };
  }

  return {
    valid: true,
    belowCostUnits,
    hasZeroRetailUnit: false,
  };
}

export function deductInvoiceStockFromItems(
  items: Item[],
  invoice: Pick<SalesInvoice, 'warehouseId' | 'lines' | 'status' | 'stockDeducted' | 'isPosted'>
): { items: Item[]; deducted: boolean } {
  if (invoice.status !== 'paid' || invoice.stockDeducted || invoice.isPosted) {
    return { items, deducted: false };
  }
  const nextItems = items.map((it) => ({
    ...it,
    stockByWarehouse: { ...it.stockByWarehouse },
  }));
  for (const line of invoice.lines) {
    const item = nextItems.find((it) => it.id === line.itemId);
    if (!item) continue;
    const curr = Number(item.stockByWarehouse[invoice.warehouseId] || 0);
    const qtyBase = (Number(line.qty || 0) + Number(line.freeQty || 0)) * Number(line.unitFactor || 1);
    item.stockByWarehouse[invoice.warehouseId] = round3(curr - qtyBase);
  }
  return { items: nextItems, deducted: true };
}

export function restoreReturnStockToItems(
  items: Item[],
  ret: Pick<SalesReturn, 'warehouseId' | 'lines' | 'stockRestored' | 'isPosted'>
): { items: Item[]; restored: boolean } {
  if (ret.stockRestored || ret.isPosted) {
    return { items, restored: false };
  }
  const nextItems = items.map((it) => ({
    ...it,
    stockByWarehouse: { ...it.stockByWarehouse },
  }));
  for (const line of ret.lines) {
    const item = nextItems.find((it) => it.id === line.itemId);
    if (!item) continue;
    const curr = Number(item.stockByWarehouse[ret.warehouseId] || 0);
    const qtyBase = (Number(line.qty || 0) + Number(line.freeQty || 0)) * Number(line.unitFactor || 1);
    item.stockByWarehouse[ret.warehouseId] = round3(curr + qtyBase);
  }
  return { items: nextItems, restored: true };
}

export function reconcilePendingInvoiceStock(db: PosDatabase): { db: PosDatabase; changed: boolean } {
  let nextItems = db.items;
  let changed = false;

  const nextInvoices = db.invoices.map((inv) => {
    if (inv.status === 'paid' && !inv.stockDeducted && !inv.isPosted) {
      const res = deductInvoiceStockFromItems(nextItems, inv);
      if (res.deducted) {
        nextItems = res.items;
        changed = true;
        return { ...inv, stockDeducted: true };
      }
    }
    return inv;
  });

  const nextReturns = db.returns.map((ret) => {
    if (!ret.stockRestored && !ret.isPosted) {
      const res = restoreReturnStockToItems(nextItems, ret);
      if (res.restored) {
        nextItems = res.items;
        changed = true;
        return { ...ret, stockRestored: true };
      }
    }
    return ret;
  });

  if (!changed) {
    return { db, changed: false };
  }
  return {
    changed: true,
    db: {
      ...db,
      items: nextItems,
      invoices: nextInvoices,
      returns: nextReturns,
    },
  };
}

export const DEFAULT_EXPENSE_ACCOUNTS: Account[] = [
  { code: '5211010001', nameAr: 'رواتب وأجور الموظفين', nameEn: 'Employee Salaries & Wages', classification: 'expense', nature: 'debit' },
  { code: '5211010002', nameAr: 'إيجارات المعارض والمخازن', nameEn: 'Rent Expense', classification: 'expense', nature: 'debit' },
  { code: '5211010003', nameAr: 'كهرباء ومياه واتصالات', nameEn: 'Utilities & Telecom Expense', classification: 'expense', nature: 'debit' },
  { code: '5211010004', nameAr: 'مصروفات تشغيلية ونثرية أخرى', nameEn: 'General & Operating Expenses', classification: 'expense', nature: 'debit' },
  { code: '1161010001', nameAr: 'سلف الموظفين والكاشيرات', nameEn: 'Employee Advances', classification: 'asset', nature: 'debit', isAnalytical: true },
];

export function getEffectiveExpenseAccounts(accounts: Account[]): Account[] {
  const byCode = new Map<string, Account>();
  for (const a of accounts) {
    byCode.set(a.code, a);
  }
  for (const def of DEFAULT_EXPENSE_ACCOUNTS) {
    if (!byCode.has(def.code)) {
      byCode.set(def.code, def);
    }
  }
  const all = Array.from(byCode.values());
  const preferredOrder = ['5211010001', '5211010002', '5211010003', '5211010004', '1161010001', '5211010005'];
  return all.sort((a, b) => {
    const idxA = preferredOrder.indexOf(a.code);
    const idxB = preferredOrder.indexOf(b.code);
    if (idxA !== -1 && idxB !== -1) return idxA - idxB;
    if (idxA !== -1) return -1;
    if (idxB !== -1) return 1;
    return a.code.localeCompare(b.code);
  });
}

export function createExpenseDisbursementVoucherAndJournal(params: {
  db: PosDatabase;
  date: string;
  time?: string;
  branchId: string;
  expenseAccountCode: string;
  customExpenseAccountName?: string;
  beneficiaryName?: string;
  paymentMethod: 'cash' | 'bank';
  sourceAccountCode: string;
  sourceAccountName: string;
  currencyCode: string;
  exchangeRate: number;
  amountInCurrency: number;
  description: string;
  createdBy: string;
}):
  | { ok: true; db: PosDatabase; voucher: ExpenseDisbursementVoucher; journalEntry: JournalEntry }
  | { ok: false; errorAr: string; errorEn: string } {
  const amount = round2(Number(params.amountInCurrency || 0));
  if (!Number.isFinite(amount) || amount <= 0) {
    return {
      ok: false,
      errorAr: 'يرجى إدخال مبلغ صرف أكبر من صفر',
      errorEn: 'Disbursement amount must be greater than zero',
    };
  }

  const expCode = params.expenseAccountCode.trim();
  if (!expCode) {
    return {
      ok: false,
      errorAr: 'يرجى اختيار حساب المصروف / المخروج',
      errorEn: 'Please select an expense account',
    };
  }

  const srcCode = params.sourceAccountCode.trim();
  if (!srcCode) {
    return {
      ok: false,
      errorAr: 'يرجى تحديد الصندوق أو الحساب البنكي للدفع',
      errorEn: 'Please select source cashbox or bank account',
    };
  }

  const cleanDesc = params.description.trim();
  if (!cleanDesc) {
    return {
      ok: false,
      errorAr: 'يرجى إدخال البيان / وصف المخروج',
      errorEn: 'Please enter voucher description',
    };
  }

  const rate = Number.isFinite(params.exchangeRate) && params.exchangeRate > 0 ? params.exchangeRate : 1;
  const amountInLocal = round2(amount * rate);
  const effectiveAccounts = getEffectiveExpenseAccounts(params.db.accounts);
  const matchedExp = effectiveAccounts.find((a) => a.code === expCode);
  const expenseAccountName =
    params.customExpenseAccountName?.trim() ||
    matchedExp?.nameAr ||
    expCode;

  const beneficiary = (params.beneficiaryName || '').trim();
  const fullDescription = beneficiary
    ? `${cleanDesc} — المستفيد: ${beneficiary}`
    : cleanDesc;

  const seq = ((params.db.expenseVouchers || []).length + 1).toString().padStart(4, '0');
  const suffix = Date.now().toString().slice(-4);
  const voucherNo = `PV-${seq}-${suffix}`;
  const entryNo = `JVP-${seq}-${suffix}`;
  const timeStr = params.time || new Date().toTimeString().slice(0, 8);

  const journalEntry: JournalEntry = {
    entryNo,
    date: params.date,
    branchId: params.branchId,
    sourceModule: 'gl_payment',
    sourceDocNo: voucherNo,
    description: `${expenseAccountName}: ${fullDescription}`,
    lines: [
      {
        accountCode: expCode,
        accountName: expenseAccountName,
        analyticalCode: beneficiary || undefined,
        description: fullDescription,
        currencyCode: params.currencyCode,
        exchangeRate: rate,
        debit: amountInLocal,
        credit: 0,
      },
      {
        accountCode: srcCode,
        accountName: params.sourceAccountName,
        description: `صرف نقدي/بنكي مقابل ${voucherNo} (${expenseAccountName})`,
        currencyCode: params.currencyCode,
        exchangeRate: rate,
        debit: 0,
        credit: amountInLocal,
      },
    ],
    totalDebit: amountInLocal,
    totalCredit: amountInLocal,
    createdBy: params.createdBy,
    createdAtIso: new Date().toISOString(),
  };

  const voucher: ExpenseDisbursementVoucher = {
    voucherNo,
    date: params.date,
    time: timeStr,
    branchId: params.branchId,
    expenseAccountCode: expCode,
    expenseAccountName,
    beneficiaryName: beneficiary,
    paymentMethod: params.paymentMethod,
    sourceAccountCode: srcCode,
    sourceAccountName: params.sourceAccountName,
    currencyCode: params.currencyCode,
    exchangeRate: rate,
    amountInCurrency: amount,
    amountInLocal,
    description: fullDescription,
    journalEntryNo: entryNo,
    createdBy: params.createdBy,
  };

  // Ensure account exists in db.accounts for ERP chart consistency
  const hasAccountInDb = params.db.accounts.some((a) => a.code === expCode);
  const nextAccounts = hasAccountInDb
    ? params.db.accounts
    : [
        ...params.db.accounts,
        matchedExp || {
          code: expCode,
          nameAr: expenseAccountName,
          nameEn: expenseAccountName,
          classification: 'expense',
          nature: 'debit',
        },
      ];

  return {
    ok: true,
    voucher,
    journalEntry,
    db: {
      ...params.db,
      accounts: nextAccounts,
      expenseVouchers: [voucher, ...(params.db.expenseVouchers || [])],
      journalEntries: [journalEntry, ...params.db.journalEntries],
    },
  };
}

export interface SalesRevenueReportSummary {
  fromDate: string;
  toDate: string;
  invoiceCount: number;
  returnCount: number;
  expenseCount: number;
  grossSales: number;
  totalDiscounts: number;
  vatTotal: number;
  totalSales: number;
  totalReturns: number;
  netRevenueInclVat: number;
  netRevenueExclVat: number;
  cashRevenue: number;
  cardRevenue: number;
  creditRevenue: number;
  otherRevenue: number;
  cogsTotal: number;
  grossProfit: number;
  expensesTotal: number;
  netProfit: number;
  dailyRows: Array<{
    date: string;
    invoiceCount: number;
    grossSales: number;
    discounts: number;
    vat: number;
    returns: number;
    netRevenue: number;
  }>;
}

export function computeSalesRevenueReport(params: {
  invoices: SalesInvoice[];
  returns: SalesReturn[];
  expenseVouchers?: ExpenseDisbursementVoucher[];
  fromDate: string;
  toDate: string;
}): SalesRevenueReportSummary {
  const paidInvoices = params.invoices.filter(
    (inv) =>
      inv.status === 'paid' &&
      inv.date >= params.fromDate &&
      inv.date <= params.toDate
  );
  const filteredReturns = params.returns.filter(
    (ret) => ret.date >= params.fromDate && ret.date <= params.toDate
  );
  const filteredExpenses = (params.expenseVouchers || []).filter(
    (ev) => ev.date >= params.fromDate && ev.date <= params.toDate
  );

  let grossSales = 0;
  let totalDiscounts = 0;
  let vatTotal = 0;
  let totalSales = 0;
  let cashRevenue = 0;
  let cardRevenue = 0;
  let creditRevenue = 0;
  let otherRevenue = 0;
  let cogsTotal = 0;

  const dayMap = new Map<
    string,
    {
      invoiceCount: number;
      grossSales: number;
      discounts: number;
      vat: number;
      returns: number;
      netRevenue: number;
    }
  >();

  for (const inv of paidInvoices) {
    const rate = inv.exchangeRate || 1;
    const invGross = round2(inv.grossTotal * rate);
    const invDisc = round2(inv.totalDiscount * rate);
    const invVat = round2(inv.vatTotal * rate);
    const invNet = round2(inv.netTotal * rate);

    grossSales = round2(grossSales + invGross);
    totalDiscounts = round2(totalDiscounts + invDisc);
    vatTotal = round2(vatTotal + invVat);
    totalSales = round2(totalSales + invNet);

    const p = inv.payment;
    if (!p || p.method === 'cash') {
      cashRevenue = round2(cashRevenue + invNet);
    } else if (p.method === 'credit') {
      creditRevenue = round2(creditRevenue + invNet);
    } else if (p.method === 'card') {
      cardRevenue = round2(cardRevenue + invNet);
    } else {
      const cashPart = round2(Math.max(0, (p.cashPaidInInvoiceCurrency || 0) - (p.changeReturned || 0)) * rate);
      const cardPart = round2((p.cardSplits || []).reduce((s, c) => s + c.amount, 0) * rate);
      const otherPart = round2(
        ((p.couponAmountUsed || 0) + (p.loyaltyAmountRedeemed || 0) + (p.returnAmountUsed || 0)) * rate
      );
      cashRevenue = round2(cashRevenue + cashPart);
      cardRevenue = round2(cardRevenue + cardPart);
      otherRevenue = round2(otherRevenue + otherPart);
    }

    for (const l of inv.lines) {
      cogsTotal = round2(cogsTotal + (l.costPerUnit || 0) * (l.qty + l.freeQty) * (l.unitFactor || 1));
    }

    const dEntry = dayMap.get(inv.date) || {
      invoiceCount: 0,
      grossSales: 0,
      discounts: 0,
      vat: 0,
      returns: 0,
      netRevenue: 0,
    };
    dEntry.invoiceCount += 1;
    dEntry.grossSales = round2(dEntry.grossSales + invGross);
    dEntry.discounts = round2(dEntry.discounts + invDisc);
    dEntry.vat = round2(dEntry.vat + invVat);
    dEntry.netRevenue = round2(dEntry.netRevenue + invNet);
    dayMap.set(inv.date, dEntry);
  }

  let totalReturns = 0;
  let returnVatTotal = 0;
  for (const ret of filteredReturns) {
    const rate = ret.exchangeRate || 1;
    const retNet = round2(ret.netTotal * rate);
    const retVat = round2(ret.vatTotal * rate);
    totalReturns = round2(totalReturns + retNet);
    returnVatTotal = round2(returnVatTotal + retVat);

    for (const l of ret.lines) {
      cogsTotal = round2(cogsTotal - (l.costPerUnit || 0) * (l.qty + l.freeQty) * (l.unitFactor || 1));
    }

    const dEntry = dayMap.get(ret.date) || {
      invoiceCount: 0,
      grossSales: 0,
      discounts: 0,
      vat: 0,
      returns: 0,
      netRevenue: 0,
    };
    dEntry.returns = round2(dEntry.returns + retNet);
    dEntry.netRevenue = round2(dEntry.netRevenue - retNet);
    dayMap.set(ret.date, dEntry);
  }

  const netVat = round2(vatTotal - returnVatTotal);
  const netRevenueInclVat = round2(totalSales - totalReturns);
  const netRevenueExclVat = round2(netRevenueInclVat - netVat);
  const grossProfit = round2(netRevenueExclVat - cogsTotal);
  const expensesTotal = round2(filteredExpenses.reduce((s, e) => s + e.amountInLocal, 0));
  const netProfit = round2(grossProfit - expensesTotal);

  const dailyRows = Array.from(dayMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, val]) => ({
      date,
      ...val,
    }));

  return {
    fromDate: params.fromDate,
    toDate: params.toDate,
    invoiceCount: paidInvoices.length,
    returnCount: filteredReturns.length,
    expenseCount: filteredExpenses.length,
    grossSales,
    totalDiscounts,
    vatTotal: netVat,
    totalSales,
    totalReturns,
    netRevenueInclVat,
    netRevenueExclVat,
    cashRevenue,
    cardRevenue,
    creditRevenue,
    otherRevenue,
    cogsTotal: Math.max(0, cogsTotal),
    grossProfit,
    expensesTotal,
    netProfit,
    dailyRows,
  };
}

export function canUserEditCompanyBranding(user: PosUser | null | undefined): boolean {
  if (!user || !user.isActive) return false;
  if (user.id === '1') return true;
  const poss001Perm = user.screenPermissions?.find((p) => p.screenId === 'POSS001');
  return user.userType === 'general' && Boolean(poss001Perm?.edit);
}

const MAX_COMPANY_LOGO_CHARS = 2_200_000;

export function validateCompanyLogoDataUrl(
  logoUrl: string | undefined
): { ok: true; value: string } | { ok: false; errorAr: string; errorEn: string } {
  const trimmed = (logoUrl || '').trim();
  if (!trimmed) {
    return { ok: true, value: '' };
  }
  if (trimmed.length > MAX_COMPANY_LOGO_CHARS) {
    return {
      ok: false,
      errorAr: 'حجم صورة الشعار كبير جداً، يرجى اختيار صورة أصغر من 1.5 ميجابايت',
      errorEn: 'Logo image is too large; please select an image under 1.5 MB',
    };
  }
  const isSafeDataImage = /^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(trimmed);
  const isSafeHttpUrl = /^https?:\/\/[^\s"'<>]+$/i.test(trimmed);
  if (!isSafeDataImage && !isSafeHttpUrl) {
    return {
      ok: false,
      errorAr: 'صيغة الشعار غير مدعومة، يرجى رفع صورة PNG أو JPG أو WEBP أو GIF صالحة',
      errorEn: 'Unsupported logo format; please upload a valid PNG, JPG, WEBP, or GIF image',
    };
  }
  return { ok: true, value: trimmed };
}

export function updateCompanyBrandingInDatabase(params: {
  db: PosDatabase;
  actorUser: PosUser | null | undefined;
  patch: {
    companyNameAr: string;
    companyNameEn?: string;
    companyLogoUrl?: string;
    companyTaglineAr?: string;
    companyTaglineEn?: string;
    companyTaxNumber?: string;
    companyPhone?: string;
    companyAddress?: string;
  };
}):
  | { ok: true; db: PosDatabase }
  | { ok: false; errorAr: string; errorEn: string } {
  if (!canUserEditCompanyBranding(params.actorUser)) {
    return {
      ok: false,
      errorAr: 'تعديل اسم المؤسسة والشعار متاح لمسؤول النظام فقط',
      errorEn: 'Changing organization/store name and logo is restricted to System Administrator',
    };
  }

  const nameAr = params.patch.companyNameAr.trim();
  if (!nameAr) {
    return {
      ok: false,
      errorAr: 'يرجى إدخال اسم المؤسسة أو المتجر',
      errorEn: 'Please enter organization or store name',
    };
  }

  const logoValidation = validateCompanyLogoDataUrl(params.patch.companyLogoUrl);
  if (!logoValidation.ok) {
    return logoValidation;
  }

  const nameEn = (params.patch.companyNameEn || '').trim() || nameAr;
  const taglineAr = (params.patch.companyTaglineAr || '').trim();
  const taglineEn = (params.patch.companyTaglineEn || '').trim() || taglineAr;
  const taxNumber = (params.patch.companyTaxNumber || '').trim();
  const phone = (params.patch.companyPhone || '').trim();
  const address = (params.patch.companyAddress || '').trim();

  const nextBranches = params.db.branches.map((b, idx) =>
    idx === 0
      ? {
          ...b,
          phone: phone || b.phone,
          address: address || b.address,
        }
      : b
  );

  const nextMachines = params.db.machines.map((m, idx) =>
    idx === 0
      ? {
          ...m,
          phone: phone || m.phone,
          address: address || m.address,
        }
      : m
  );

  const auditEntry: AuditLogEntry = {
    id: `AUD-BRAND-${Date.now()}`,
    type: 'db_update',
    timestamp: new Date().toISOString(),
    userId: params.actorUser?.id || '1',
    userName: params.actorUser?.nameAr || 'مدير النظام',
    machineId: params.actorUser?.machineId || '1',
    details: `تحديث اسم المؤسسة والشعار إلى: ${nameAr}`,
  };

  return {
    ok: true,
    db: {
      ...params.db,
      companyNameAr: nameAr,
      companyNameEn: nameEn,
      companyLogoUrl: logoValidation.value,
      companyTaglineAr: taglineAr,
      companyTaglineEn: taglineEn,
      companyTaxNumber: taxNumber,
      companyPhone: phone,
      companyAddress: address,
      branches: nextBranches,
      machines: nextMachines,
      auditLogs: [auditEntry, ...params.db.auditLogs],
    },
  };
}

export function canReprintSalesInvoice(params: {
  invoice: SalesInvoice;
  user: PosUser | null | undefined;
  latestInvoiceNo?: string;
}): { ok: true } | { ok: false; errorAr: string; errorEn: string } {
  const { invoice, user, latestInvoiceNo } = params;
  if (!user || !user.isActive) {
    return {
      ok: false,
      errorAr: 'لا يوجد مستخدم نشط مخول للطباعة',
      errorEn: 'No active authorized user',
    };
  }
  const perms = user.operationPermissions;
  const isLatest = Boolean(latestInvoiceNo && invoice.invoiceNo === latestInvoiceNo);

  if (
    user.id !== '1' &&
    user.userType === 'pos_only' &&
    !perms.canPrintPreviousInvoicesCtrlT &&
    !(perms.canPrintLastInvoiceOnly && isLatest)
  ) {
    return {
      ok: false,
      errorAr: 'لا تملك صلاحية إعادة طباعة الفواتير السابقة',
      errorEn: 'You do not have permission to reprint previous invoices',
    };
  }

  const maxCount = perms.maxPrintCount || 5;
  if (invoice.printCount >= maxCount) {
    return {
      ok: false,
      errorAr: `تم بلوغ الحد الأقصى لعدد مرات طباعة الفاتورة (${maxCount})`,
      errorEn: `Maximum invoice print count (${maxCount}) reached`,
    };
  }

  return { ok: true };
}






