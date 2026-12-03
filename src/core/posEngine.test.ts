import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyBulkCostPercentageUpdate,
  applyCreditReceiptToInvoicesAndCustomer,
  applyInventoryItemUpdate,
  applyPromotionsToLines,
  buildCustomerCreditReceiptJournalEntry,
  buildReturnCashPayoutJournalEntry,
  buildSalesInvoiceJournalEntry,
  buildSalesReturnJournalEntry,
  buildSuggestedUnitPricesFromCost,
  buildSurplusShortageJournalEntry,
  calculateInvoiceTotals,
  calculateLoyaltyPointsEarned,
  calculateLoyaltyRedemptionValue,
  canReprintSalesInvoice,
  canUserEditCompanyBranding,
  canUserEditCustomers,
  canUserManageUsers,
  computeLineAmounts,
  computeSalesDashboardAnalytics,
  computeSalesRevenueReport,
  createExpenseDisbursementVoucherAndJournal,
  createUserAccount,
  decimalToKgAndGrams,
  deductInvoiceStockFromItems,
  evaluateInventoryAlerts,
  findItemAndUnitByInput,
  formatWeightLabel,
  generateDocumentNumber,
  getCreditInvoiceRemaining,
  getEffectiveExpenseAccounts,
  getItemReorderLevel,
  getItemStockStatus,
  getItemTotalStock,
  getPeriodDateRange,
  isKilogramUnit,
  kgAndGramsToDecimal,
  parseScaleBarcode,
  reconcilePendingInvoiceStock,
  restoreReturnStockToItems,
  round3,
  updateCompanyBrandingInDatabase,
  updateCustomerInDatabase,
  validateCompanyLogoDataUrl,
  validateItemCardPricing,
} from './posEngine';
import { createDemoSeedDatabase, createSeedDatabase } from '../data/seedData';
import type { CashierSettlement, InvoiceLine, ReturnCashPayout, SalesInvoice, SalesReturn } from '../types/pos';

test('generateDocumentNumber builds exact Onyx YY+Server+Machine+User+Seq format', () => {
  const db = createDemoSeedDatabase();
  const invNo = generateDocumentNumber({
    fiscalYear: '2026',
    serverNo: '1',
    machineCode: '001',
    userId: '1',
    sequence: 25,
    variables: db.variables,
  });
  assert.equal(invNo, '261001100025');

  const machineOnlyNo = generateDocumentNumber({
    fiscalYear: '2026',
    serverNo: '1',
    machineCode: '001',
    userId: '1',
    sequence: 25,
    variables: { ...db.variables, invoiceSeqMode: 'machine_only' },
  });
  assert.equal(machineOnlyNo, '26100100025');
});

test('parseScaleBarcode extracts item code and kilogram weight', () => {
  const parsed = parseScaleBarcode('2101777012508', '21,27');
  assert.equal(parsed.isScaleBarcode, true);
  assert.equal(parsed.itemCodeOrBarcode, '01777');
  assert.equal(parsed.weightOrQty, 1.25);

  const nonScale = parseScaleBarcode('6291001000011', '21,27');
  assert.equal(nonScale.isScaleBarcode, false);
});

test('promotions apply free quantity (ك.م) and invoice totals calculate VAT & rounding', () => {
  const db = createDemoSeedDatabase();
  const machine = db.machines[0];
  const baseAmounts = computeLineAmounts({
    qty: 5,
    unitPrice: 120,
    discountPct: 0,
    vatRatePct: 5,
    useVat: true,
    vatCalcMethod: 'exclusive',
    discountRounding: 'nearest',
  });
  const line: InvoiceLine = {
    lineId: '1',
    itemId: '001-0001',
    itemNameAr: 'عصير برتقال طبيعي',
    itemNameEn: 'Orange Juice',
    unitId: 'PIECE',
    unitNameAr: 'حبة',
    unitNameEn: 'Piece',
    unitFactor: 1,
    qty: 5,
    freeQty: 0,
    unitPrice: 120,
    costPerUnit: 90,
    discountPct: 0,
    vatRatePct: 5,
    barcode: '6291001000011',
    ...baseAmounts,
  };

  const promoResult = applyPromotionsToLines({
    lines: [line],
    promotions: db.promotions,
    date: '2026-06-01',
    variables: db.variables,
    machine,
  });

  assert.equal(promoResult.lines[0].freeQty, 1);
  assert.equal(promoResult.lines[0].lineTotalGross, 600);
  assert.equal(promoResult.lines[0].vatAmount, 30);
  assert.equal(promoResult.lines[0].lineTotalNet, 630);

  const totals = calculateInvoiceTotals({
    lines: promoResult.lines,
    invoiceDiscountPct: 10,
    discountInputMode: 'pct',
    variables: db.variables,
  });
  assert.equal(totals.totalQty, 6); // 5 + 1 free
  assert.equal(totals.invoiceDiscountAmount, 63);
  assert.equal(totals.netTotal, 567);
});

test('loyalty program earns and redeems points accurately', () => {
  const db = createDemoSeedDatabase();
  const amountProgram = db.loyaltyPrograms[0]; // 1000 = 1 pt, 1 pt = 100 YER
  const pts = calculateLoyaltyPointsEarned(8000, amountProgram, '2026-06-01');
  assert.equal(pts, 8);

  const redemption = calculateLoyaltyRedemptionValue(8, amountProgram, 2000);
  assert.equal(redemption.redeemableAmount, 800);

  const tierProgram = db.loyaltyPrograms[1];
  assert.equal(calculateLoyaltyPointsEarned(10000, tierProgram, '2026-06-01'), 20);
});

test('all accounting journal entries strictly balance (Debit === Credit)', () => {
  const db = createDemoSeedDatabase();

  // 1. Mixed payment sale (Cash + Card with company-borne commission + Points + Coupon + Exchange)
  const mixedInvoice: SalesInvoice = {
    ...db.invoices[0],
    invoiceNo: '261001100002',
    grossTotal: 10000,
    vatTotal: 500,
    netTotal: 10500,
    lines: [
      {
        ...db.invoices[0].lines[0],
        qty: 5,
        unitFactor: 24,
        costPerUnit: 90, // COGS = 5 * 24 * 90 = 10800
        lineTotalGross: 10000,
        vatAmount: 500,
        lineTotalNet: 10500,
      },
    ],
    payment: {
      method: 'mixed',
      customerId: '775305201',
      loyaltyPointsUsed: 5,
      loyaltyAmountRedeemed: 500,
      couponNo: 'CPN-1001',
      couponAmountUsed: 2000,
      returnVoucherNo: '261001100001-R',
      returnAmountUsed: 1000,
      cashPaidInInvoiceCurrency: 4000,
      currencySplits: [{ currencyCode: 'YER', exchangeRate: 1, amountInCurrency: 4000, amountInInvoiceCurrency: 4000 }],
      cardSplits: [
        {
          cardTypeId: 'VISA',
          cardName: 'فيزا',
          cardNumber: '4111****1111',
          amount: 3000,
          commissionAmount: 45,
          commissionBorneBy: 'company',
          refNo: 'REF123',
        },
      ],
      totalPaid: 10500,
      changeReturned: 0,
    },
  };

  const saleEntry = buildSalesInvoiceJournalEntry({
    invoice: mixedInvoice,
    entryNo: 'JV-0001',
    userCashboxAccountCode: '1111010001',
    accounts: db.accounts,
    intermediate: db.intermediateAccounts,
    customers: db.customers,
    creditCardTypes: db.creditCardTypes,
    createdBy: '1',
  });
  assert.equal(saleEntry.totalDebit, saleEntry.totalCredit);
  assert.ok(saleEntry.totalDebit > 0);

  // 2. Sales Return entry
  const retDoc: SalesReturn = {
    returnNo: '261001100001',
    date: '2026-06-01',
    time: '12:00:00',
    createdAtIso: new Date().toISOString(),
    branchId: '1',
    machineId: '1',
    warehouseId: '1',
    userId: '1',
    userName: 'مدير النظام',
    priceMode: 'invoice_price',
    taxPeriod: 'current',
    isPreviousYears: false,
    currencyCode: 'YER',
    exchangeRate: 1,
    notes: 'مرتجع',
    lines: [db.invoices[0].lines[0]],
    totalQty: 1,
    grossTotal: 2200,
    itemsDiscountTotal: 0,
    invoiceDiscountPct: 0,
    invoiceDiscountAmount: 0,
    totalDiscount: 0,
    vatTotal: 110,
    netTotal: 2310,
    paymentMethod: 'cash',
    cashPaidOut: false,
    isPosted: false,
  };

  const retEntry = buildSalesReturnJournalEntry({
    ret: retDoc,
    entryNo: 'JV-0002',
    userCashboxAccountCode: '1111010001',
    returnCashHandling: 'cash_or_exchange',
    accounts: db.accounts,
    intermediate: db.intermediateAccounts,
    customers: db.customers,
    createdBy: '1',
  });
  assert.equal(retEntry.totalDebit, retEntry.totalCredit);

  // 3. Return Cash Payout entry
  const payout: ReturnCashPayout = {
    payoutNo: 'PO-1',
    date: '2026-06-01',
    time: '12:05:00',
    branchId: '1',
    machineId: '1',
    userId: '1',
    userName: 'مدير النظام',
    returnNo: '261001100001',
    currencyCode: 'YER',
    exchangeRate: 1,
    amount: 2310,
    notes: '',
    isPosted: false,
  };
  const payoutEntry = buildReturnCashPayoutJournalEntry({
    payout,
    entryNo: 'JV-0003',
    userCashboxAccountCode: '1111010001',
    accounts: db.accounts,
    intermediate: db.intermediateAccounts,
    createdBy: '1',
  });
  assert.equal(payoutEntry.totalDebit, payoutEntry.totalCredit);
  assert.equal(payoutEntry.totalDebit, 2310);

  // 4. Cashier Shortage entry (uses user's advanceAccountCode with priority over intermediate)
  const settlement: CashierSettlement = {
    settlementNo: 'STL-1',
    date: '2026-06-01',
    fromDate: '2026-06-01',
    toDate: '2026-06-01',
    fromTime: '00:00',
    toTime: '23:59',
    branchId: '1',
    userId: '1',
    userName: 'مدير النظام',
    notes: '',
    localDenominations: [],
    localCashTotal: 2000,
    foreignCashEntries: [],
    cardTotal: 0,
    otherTotal: 0,
    totalCountedCash: 2000,
    expectedCashNetSales: 2500,
    expectedCardSales: 0,
    expectedExchangeUsed: 0,
    expectedReturnPayouts: 0,
    variance: -500,
  };
  const shortageEntry = buildSurplusShortageJournalEntry({
    settlement,
    user: db.users[0],
    userCashboxAccountCode: '1111010001',
    entryNo: 'JV-0004',
    accounts: db.accounts,
    intermediate: db.intermediateAccounts,
    createdBy: '1',
  });
  assert.ok(shortageEntry);
  assert.equal(shortageEntry.totalDebit, shortageEntry.totalCredit);
  assert.equal(shortageEntry.lines[0].accountCode, db.users[0].advanceAccountCode);
  assert.equal(shortageEntry.totalDebit, 500);
});

test('kilogram and gram weight helpers, scale barcodes, and invoice totals preserve 3-decimal precision', () => {
  const db = createDemoSeedDatabase();
  const machine = db.machines[0];

  assert.equal(round3(0.1254), 0.125);
  assert.equal(kgAndGramsToDecimal(1, 100), 1.1);
  assert.equal(kgAndGramsToDecimal(0, 100), 0.1);
  assert.equal(kgAndGramsToDecimal(0, 125), 0.125);
  assert.deepEqual(decimalToKgAndGrams(1.1), { kg: 1, grams: 100 });
  assert.deepEqual(decimalToKgAndGrams(0.1), { kg: 0, grams: 100 });
  assert.deepEqual(decimalToKgAndGrams(0.125), { kg: 0, grams: 125 });

  assert.equal(formatWeightLabel(1.1, true), '1 كجم + 100 جم');
  assert.equal(formatWeightLabel(0.1, true), '100 جم');
  assert.equal(formatWeightLabel(1.1, false), '1 kg + 100 g');

  assert.equal(isKilogramUnit({ unitId: 'KG', unitNameAr: 'كيلو جرام', unitNameEn: 'Kilogram' }, { isWeighted: false }), true);
  assert.equal(isKilogramUnit({ unitId: 'PCS', unitNameAr: 'حبة', unitNameEn: 'Piece' }, { isWeighted: false }), false);

  // 3-decimal scale barcodes (e.g. 125g -> 0.125 kg, 1100g -> 1.1 kg, 100g -> 0.1 kg)
  assert.equal(parseScaleBarcode('2101777001259', '21,27').weightOrQty, 0.125);
  assert.equal(parseScaleBarcode('2101777011004', '21,27').weightOrQty, 1.1);
  assert.equal(parseScaleBarcode('2101777001007', '21,27').weightOrQty, 0.1);

  // Fast cashier multiplier syntax: 1.1*01777 and 0.1*01057
  const pepperMatch = findItemAndUnitByInput(db.items, '1.1*01777', '21,27');
  assert.ok(pepperMatch);
  assert.equal(pepperMatch.qty, 1.1);
  assert.equal(pepperMatch.hasExplicitQty, true);

  const cardamomMatch = findItemAndUnitByInput(db.items, '0.1*01057', '21,27');
  assert.ok(cardamomMatch);
  assert.equal(cardamomMatch.qty, 0.1);

  const line1Amounts = computeLineAmounts({
    qty: 1.1,
    unitPrice: 4500,
    discountPct: 0,
    vatRatePct: 5,
    useVat: true,
    vatCalcMethod: 'exclusive',
    discountRounding: 'nearest',
  });
  assert.equal(line1Amounts.lineTotalGross, 4950);
  assert.equal(line1Amounts.vatAmount, 247.5);
  assert.equal(line1Amounts.lineTotalNet, 5197.5);

  const line2Amounts = computeLineAmounts({
    qty: 0.1,
    unitPrice: 6000,
    discountPct: 0,
    vatRatePct: 5,
    useVat: true,
    vatCalcMethod: 'exclusive',
    discountRounding: 'nearest',
  });
  assert.equal(line2Amounts.lineTotalGross, 600);
  assert.equal(line2Amounts.vatAmount, 30);
  assert.equal(line2Amounts.lineTotalNet, 630);

  const line1: InvoiceLine = {
    lineId: 'W1',
    itemId: pepperMatch.item.id,
    itemNameAr: pepperMatch.item.nameAr,
    itemNameEn: pepperMatch.item.nameEn,
    unitId: pepperMatch.unit.unitId,
    unitNameAr: pepperMatch.unit.unitNameAr,
    unitNameEn: pepperMatch.unit.unitNameEn,
    unitFactor: 1,
    qty: 1.1,
    freeQty: 0,
    unitPrice: 4500,
    costPerUnit: pepperMatch.item.cost,
    discountPct: 0,
    vatRatePct: 5,
    barcode: '01777',
    ...line1Amounts,
  };

  const line2: InvoiceLine = {
    lineId: 'W2',
    itemId: cardamomMatch.item.id,
    itemNameAr: cardamomMatch.item.nameAr,
    itemNameEn: cardamomMatch.item.nameEn,
    unitId: cardamomMatch.unit.unitId,
    unitNameAr: cardamomMatch.unit.unitNameAr,
    unitNameEn: cardamomMatch.unit.unitNameEn,
    unitFactor: 1,
    qty: 0.125,
    freeQty: 0,
    unitPrice: 6000,
    costPerUnit: cardamomMatch.item.cost,
    discountPct: 0,
    vatRatePct: 5,
    barcode: '01057',
    ...computeLineAmounts({
      qty: 0.125,
      unitPrice: 6000,
      discountPct: 0,
      vatRatePct: 5,
      useVat: machine.useVat,
      vatCalcMethod: machine.vatCalcMethod,
      discountRounding: db.variables.itemDiscountRounding,
    }),
  };

  const totals = calculateInvoiceTotals({
    lines: [line1, line2],
    invoiceDiscountPct: 0,
    discountInputMode: 'pct',
    variables: db.variables,
  });
  assert.equal(totals.totalQty, 1.225);

  const weightedInv: SalesInvoice = {
    ...db.invoices[0],
    invoiceNo: '261001100099',
    lines: [line1, line2],
    totalQty: totals.totalQty,
    grossTotal: totals.grossTotal,
    vatTotal: totals.vatTotal,
    netTotal: totals.netTotal,
    payment: {
      method: 'cash',
      loyaltyPointsUsed: 0,
      loyaltyAmountRedeemed: 0,
      couponAmountUsed: 0,
      returnAmountUsed: 0,
      cashPaidInInvoiceCurrency: totals.netTotal,
      currencySplits: [],
      cardSplits: [],
      totalPaid: totals.netTotal,
      changeReturned: 0,
    },
  };

  const journal = buildSalesInvoiceJournalEntry({
    invoice: weightedInv,
    entryNo: 'JV-WEIGHT-1',
    userCashboxAccountCode: '1111010001',
    accounts: db.accounts,
    intermediate: db.intermediateAccounts,
    customers: db.customers,
    creditCardTypes: db.creditCardTypes,
    createdBy: '1',
  });
  assert.equal(journal.totalDebit, journal.totalCredit);
});

test('credit sales invoice settlement supports partial/full payment, FIFO allocation, and balanced GL receipt entry', () => {
  const db = createDemoSeedDatabase();
  const customer = db.customers.find((c) => c.id === '10001')!;
  const initialCustomerBalance = customer.currentBalance;

  const creditInv1: SalesInvoice = {
    ...db.invoices[0],
    invoiceNo: '261001100201',
    netTotal: 5000,
    currencyCode: 'YER',
    exchangeRate: 1,
    status: 'paid',
    creditSettledAmount: 0,
    payment: {
      method: 'credit',
      customerId: customer.id,
      loyaltyPointsUsed: 0,
      loyaltyAmountRedeemed: 0,
      couponAmountUsed: 0,
      returnAmountUsed: 0,
      cashPaidInInvoiceCurrency: 0,
      currencySplits: [],
      cardSplits: [],
      totalPaid: 0,
      changeReturned: 0,
    },
  };

  const creditInv2: SalesInvoice = {
    ...creditInv1,
    invoiceNo: '261001100202',
    netTotal: 3000,
  };

  assert.equal(getCreditInvoiceRemaining(creditInv1), 5000);
  assert.equal(getCreditInvoiceRemaining(db.invoices[0]), 0); // cash invoice has 0 credit remaining

  // 1. Partial settlement of a specific invoice (2000 out of 5000)
  const partialRes = applyCreditReceiptToInvoicesAndCustomer({
    invoices: [creditInv1, creditInv2],
    customers: [{ ...customer, currentBalance: initialCustomerBalance + 8000 }],
    customerId: customer.id,
    amountInLocal: 2000,
    targetInvoiceNo: '261001100201',
  });
  assert.equal(getCreditInvoiceRemaining(partialRes.invoices[0]), 3000);
  assert.equal(getCreditInvoiceRemaining(partialRes.invoices[1]), 3000);
  assert.equal(partialRes.customers[0].currentBalance, initialCustomerBalance + 6000);
  assert.deepEqual(partialRes.allocatedInvoices, [{ invoiceNo: '261001100201', appliedAmount: 2000 }]);

  // 2. General FIFO payment of 4500 settles remaining 3000 on inv1 and 1500 on inv2
  const fifoRes = applyCreditReceiptToInvoicesAndCustomer({
    invoices: partialRes.invoices,
    customers: partialRes.customers,
    customerId: customer.id,
    amountInLocal: 4500,
  });
  assert.equal(getCreditInvoiceRemaining(fifoRes.invoices[0]), 0);
  assert.equal(getCreditInvoiceRemaining(fifoRes.invoices[1]), 1500);
  assert.equal(fifoRes.customers[0].currentBalance, initialCustomerBalance + 1500);
  assert.deepEqual(fifoRes.allocatedInvoices, [
    { invoiceNo: '261001100201', appliedAmount: 3000 },
    { invoiceNo: '261001100202', appliedAmount: 1500 },
  ]);

  // 3. Balanced GL receipt journal entry (Dr Cashbox / Bank, Cr Customer Receivable with analyticalCode)
  const receiptEntry = buildCustomerCreditReceiptJournalEntry({
    receiptNo: 'RV-1001',
    date: '2026-06-05',
    branchId: '1',
    customer,
    targetAccountCode: '1111010000',
    currencyCode: 'YER',
    exchangeRate: 1,
    amountInCurrency: 2000,
    invoiceNo: '261001100201',
    accounts: db.accounts,
    intermediate: db.intermediateAccounts,
    createdBy: '1',
  });
  assert.equal(receiptEntry.totalDebit, receiptEntry.totalCredit);
  assert.equal(receiptEntry.totalDebit, 2000);
  assert.equal(receiptEntry.sourceModule, 'gl_receipt');
  assert.equal(receiptEntry.lines[0].accountCode, '1111010000');
  assert.equal(receiptEntry.lines[1].accountCode, customer.accountCode);
  assert.equal(receiptEntry.lines[1].analyticalCode, customer.id);
});

test('inventory management monitors stock, flags reorder/out alerts, and audits cost & stock updates', () => {
  const db = createDemoSeedDatabase();

  // Seed has 01777 (60 <= 65 reorder), 01057 (42 <= 50 reorder), 04-4001 (125 <= 130 reorder)
  const initialEval = evaluateInventoryAlerts(db.items);
  assert.equal(initialEval.totalItems, db.items.length);
  assert.equal(initialEval.lowStockCount, 3);
  assert.equal(initialEval.outOfStockCount, 0);
  assert.ok(initialEval.totalStockValue > 0);

  // Check per-warehouse stock & status
  const pepper = db.items.find((i) => i.id === '01777')!;
  assert.equal(getItemTotalStock(pepper, 'ALL'), 60);
  assert.equal(getItemTotalStock(pepper, '1'), 45);
  assert.equal(getItemReorderLevel(pepper), 65);
  assert.equal(getItemStockStatus(pepper, 'ALL'), 'reorder');

  // Update cost, reorder level, and 3-decimal weighted stock on warehouse 1
  const singleRes = applyInventoryItemUpdate({
    items: db.items,
    itemId: '01777',
    newCost: 3450.55,
    newReorderLevel: 50,
    warehouseId: '1',
    warehouseNameAr: 'المخزن الرئيسي',
    newWarehouseStock: 60.25, // total becomes 60.25 + 15 = 75.25 (> 50)
    reason: 'تحديث تكلفة وتوريد شحنة فلفل',
    userId: '1',
    userName: 'مدير النظام',
    nowIso: '2026-11-30T10:00:00.000Z',
  });

  const updatedPepper = singleRes.items.find((i) => i.id === '01777')!;
  assert.equal(updatedPepper.cost, 3450.55);
  assert.equal(updatedPepper.reorderLevel, 50);
  assert.equal(updatedPepper.stockByWarehouse['1'], 60.25);
  assert.equal(getItemTotalStock(updatedPepper, 'ALL'), 75.25);
  assert.equal(getItemStockStatus(updatedPepper, 'ALL'), 'ok');
  assert.equal(singleRes.records.length, 3);

  // Simulate an out-of-stock item and verify it sorts first in alertItems
  const outRes = applyInventoryItemUpdate({
    items: singleRes.items,
    itemId: '01057',
    warehouseId: '1',
    warehouseNameAr: 'المخزن الرئيسي',
    newWarehouseStock: 0,
    userId: '1',
    userName: 'مدير النظام',
  });
  const outRes2 = applyInventoryItemUpdate({
    items: outRes.items,
    itemId: '01057',
    warehouseId: '2',
    warehouseNameAr: 'مخزن الفرع',
    newWarehouseStock: 0,
    userId: '1',
    userName: 'مدير النظام',
  });
  const evalAfterOut = evaluateInventoryAlerts(outRes2.items);
  assert.equal(evalAfterOut.outOfStockCount, 1);
  assert.equal(evalAfterOut.alertItems[0].item.id, '01057');
  assert.equal(evalAfterOut.alertItems[0].status, 'out');

  // Bulk cost percentage update (+10%) on two items
  const bulkRes = applyBulkCostPercentageUpdate({
    items: outRes2.items,
    targetItemIds: ['001-0001', '001-0002'],
    percentageDelta: 10,
    reason: 'زيادة أسعار المورد 10%',
    userId: '1',
    userName: 'مدير النظام',
  });
  assert.equal(bulkRes.items.find((i) => i.id === '001-0001')!.cost, 99);
  assert.equal(bulkRes.items.find((i) => i.id === '001-0002')!.cost, 143);
  assert.equal(bulkRes.records.length, 2);
  assert.equal(bulkRes.records[0].type, 'bulk_cost_update');
});

test('sales analytics computes period range, daily sales totals, top items, and customer distribution', () => {
  const db = createDemoSeedDatabase();
  assert.deepEqual(getPeriodDateRange('month', '2026-11-30'), {
    fromDate: '2026-11-01',
    toDate: '2026-11-30',
  });
  assert.deepEqual(getPeriodDateRange('week', '2026-11-30'), {
    fromDate: '2026-11-24',
    toDate: '2026-11-30',
  });

  const baseInv = db.invoices[0];
  const inv1: SalesInvoice = {
    ...baseInv,
    invoiceNo: 'INV-A1',
    date: '2026-11-28',
    netTotal: 2000,
    lines: [
      { ...baseInv.lines[0], itemId: '001-0001', itemNameAr: 'عصير برتقال طبيعي', qty: 10, freeQty: 0, unitFactor: 1, lineTotalNet: 2000 },
    ],
    payment: { ...baseInv.payment!, customerId: '775305201', customerName: 'عميل نقدي 775 (أحمد المنصور)' },
  };
  const inv2: SalesInvoice = {
    ...baseInv,
    invoiceNo: 'INV-A2',
    date: '2026-11-29',
    netTotal: 5000,
    lines: [
      { ...baseInv.lines[0], itemId: '01777', itemNameAr: 'فلفل أسود حب (موزن)', qty: 1.5, freeQty: 0, unitFactor: 1, lineTotalNet: 5000 },
    ],
    payment: { ...baseInv.payment!, method: 'credit', customerId: '10001', customerName: 'شركة الرواد للتجارة (عميل آجل)' },
  };
  const inv3WalkIn: SalesInvoice = {
    ...baseInv,
    invoiceNo: 'INV-A3',
    date: '2026-11-29',
    netTotal: 1000,
    lines: [
      { ...baseInv.lines[0], itemId: '001-0001', itemNameAr: 'عصير برتقال طبيعي', qty: 5, freeQty: 0, unitFactor: 1, lineTotalNet: 1000 },
    ],
    payment: { ...baseInv.payment!, customerId: undefined, customerName: undefined },
  };

  const analytics = computeSalesDashboardAnalytics({
    invoices: [inv1, inv2, inv3WalkIn],
    returns: [],
    customers: db.customers,
    fromDate: '2026-11-01',
    toDate: '2026-11-30',
    isAr: true,
  });

  assert.equal(analytics.totalSales, 8000);
  assert.equal(analytics.invoiceCount, 3);
  assert.equal(analytics.dailySales.length, 2);
  assert.equal(analytics.dailySales[0].sales, 2000);
  assert.equal(analytics.dailySales[1].sales, 6000);

  // Top item by revenue: 01777 (5000) then 001-0001 (3000)
  assert.equal(analytics.topItemsByRevenue[0].itemId, '01777');
  assert.equal(analytics.topItemsByRevenue[1].itemId, '001-0001');
  assert.equal(analytics.topItemsByRevenue[1].revenue, 3000);

  // Top item by qty: 001-0001 (15) then 01777 (1.5)
  assert.equal(analytics.topItemsByQty[0].itemId, '001-0001');
  assert.equal(analytics.topItemsByQty[0].qty, 15);

  // Sales by customer: 10001 (5000 = 62.5%), 775305201 (2000 = 25%), WALK_IN (1000 = 12.5%)
  assert.equal(analytics.salesByCustomer.length, 3);
  assert.equal(analytics.salesByCustomer[0].customerId, '10001');
  assert.equal(analytics.salesByCustomer[0].sharePct, 62.5);
  assert.equal(analytics.salesByCustomer[2].customerId, 'WALK_IN');
});

test('10. System Admin customer editing permissions, validation, and historical record sync', () => {
  const db = createDemoSeedDatabase();
  const adminUser = db.users.find((u) => u.id === '1')!;
  const cashierUser = db.users.find((u) => u.id === '2')!;
  const supervisorUser = db.users.find((u) => u.id === '3')!;

  assert.equal(canUserEditCustomers(adminUser), true);
  assert.equal(canUserEditCustomers(cashierUser), false);
  assert.equal(canUserEditCustomers(supervisorUser), true);
  assert.equal(canUserEditCustomers(null), false);

  // Cashier cannot edit customer master data
  const denied = updateCustomerInDatabase({
    db,
    customerId: '775305201',
    patch: { nameAr: 'اسم معدل' },
    actorUser: cashierUser,
  });
  assert.equal(denied.ok, false);

  // Admin cannot assign duplicate phone number already belonging to another customer
  const dupMobile = updateCustomerInDatabase({
    db,
    customerId: '775305201',
    patch: { mobile: '777100001' },
    actorUser: adminUser,
  });
  assert.equal(dupMobile.ok, false);

  // Admin cannot switch credit customer with open balance to cash
  const switchBlocked = updateCustomerInDatabase({
    db,
    customerId: '10001',
    patch: { customerType: 'cash' },
    actorUser: adminUser,
  });
  assert.equal(switchBlocked.ok, false);

  // Admin updates name & phone and syncs linked invoices while preserving balance & loyalty points
  const initialCustomer = db.customers.find((c) => c.id === '775305201')!;
  const updated = updateCustomerInDatabase({
    db,
    customerId: '775305201',
    patch: {
      nameAr: 'أحمد المنصور - المحدّث',
      nameEn: 'Ahmed Al-Mansour Updated',
      mobile: '770009988',
      address: 'صنعاء - شارع الخمسين',
    },
    actorUser: adminUser,
    syncHistoricalRecords: true,
  });

  assert.equal(updated.ok, true);
  if (updated.ok) {
    assert.equal(updated.updatedCustomer.nameAr, 'أحمد المنصور - المحدّث');
    assert.equal(updated.updatedCustomer.mobile, '770009988');
    assert.equal(updated.updatedCustomer.loyaltyPointsBalance, initialCustomer.loyaltyPointsBalance);
    assert.equal(updated.updatedCustomer.currentBalance, initialCustomer.currentBalance);
    const linkedInv = updated.db.invoices.find((i) => i.payment?.customerId === '775305201');
    if (linkedInv) {
      assert.equal(linkedInv.payment?.customerName, 'أحمد المنصور - المحدّث');
      assert.equal(linkedInv.payment?.customerMobile, '770009988');
    }
  }
});

test('11. Fresh install createSeedDatabase starts empty of items, customers, invoices, and operational records', () => {
  const cleanDb = createSeedDatabase();

  // Transactional and user master operational collections must be empty
  assert.equal(cleanDb.items.length, 0);
  assert.equal(cleanDb.customers.length, 0);
  assert.equal(cleanDb.invoices.length, 0);
  assert.equal(cleanDb.returns.length, 0);
  assert.equal(cleanDb.promotions.length, 0);
  assert.equal(cleanDb.discountCards.length, 0);
  assert.equal(cleanDb.loyaltyPrograms.length, 0);
  assert.equal(cleanDb.coupons.length, 0);
  assert.equal(cleanDb.extraKeyboards.length, 0);
  assert.equal(cleanDb.extraKeyboardGroups.length, 0);
  assert.equal(cleanDb.custodies.length, 0);
  assert.equal(cleanDb.settlements.length, 0);
  assert.equal(cleanDb.journalEntries.length, 0);
  assert.equal(cleanDb.auditLogs.length, 0);
  assert.equal((cleanDb.creditReceipts || []).length, 0);
  assert.equal((cleanDb.inventoryAdjustments || []).length, 0);

  // Core login & system infrastructure must remain ready for immediate work
  assert.ok(cleanDb.users.length >= 1);
  assert.ok(cleanDb.branches.length >= 1);
  assert.ok(cleanDb.machines.length >= 1);
  assert.equal(cleanDb.machines[0].salesSeqStart, 1);
  assert.ok(cleanDb.warehouses.length >= 1);
  assert.ok(cleanDb.cashboxes.length >= 1);
  assert.ok(cleanDb.currencies.length >= 1);
  assert.ok(cleanDb.accounts.length >= 1);
});

test('12. System Admin user account creation, permission templates, and authorization checks', () => {
  const db = createSeedDatabase();
  const adminUser = db.users.find((u) => u.id === '1')!;
  const cashierUser = db.users.find((u) => u.id === '2')!;

  assert.equal(canUserManageUsers(adminUser), true);
  assert.equal(canUserManageUsers(cashierUser), false);

  // Cashier cannot create new users
  const denied = createUserAccount({
    db,
    actorUser: cashierUser,
    input: {
      nameAr: 'مستخدم غير مصرح',
      password: '555',
      roleTemplate: 'cashier',
    },
  });
  assert.equal(denied.ok, false);

  // Duplicate ID should fail
  const dupId = createUserAccount({
    db,
    actorUser: adminUser,
    input: {
      id: '1',
      nameAr: 'مكرر',
      password: '555',
      roleTemplate: 'cashier',
    },
  });
  assert.equal(dupId.ok, false);

  // Admin creates a new cashier user with automatic next ID and restricted permissions
  const createdCashier = createUserAccount({
    db,
    actorUser: adminUser,
    input: {
      nameAr: 'خالد محمد - كاشير 2',
      nameEn: 'Khaled Cashier 2',
      password: '456',
      roleTemplate: 'cashier',
    },
  });
  assert.equal(createdCashier.ok, true);
  if (createdCashier.ok) {
    assert.equal(createdCashier.user.id, '4');
    assert.equal(createdCashier.user.userType, 'pos_only');
    assert.equal(createdCashier.user.password, '456');
    assert.equal(createdCashier.user.isActive, true);
    assert.equal(
      createdCashier.user.screenPermissions.find((s) => s.screenId === 'POST001')?.include,
      true
    );
    assert.equal(
      createdCashier.user.screenPermissions.find((s) => s.screenId === 'POSS002')?.include,
      false
    );
  }
});

test('13. Item pricing validation rejects below-cost retail prices (e.g. 150 vs 50000) and computes 1 KG = 55000 and 0.5 KG = 27500', () => {
  const suggested = buildSuggestedUnitPricesFromCost(50000, 1, 10);
  assert.equal(suggested.prices[1], 55000);
  assert.equal(suggested.minPrice, 0);
  assert.equal(suggested.maxPrice, 0);

  // Accidentally leaving retail price = 150 while cost = 50000 must be blocked
  const invalidBelowCost = validateItemCardPricing({
    id: '001-0001',
    nameAr: 'عسل درجة أولى',
    cost: 50000,
    units: [
      {
        unitId: 'KG',
        unitNameAr: 'كيلو جرام',
        unitNameEn: 'Kilogram',
        factor: 1,
        barcode: '62810000011',
        prices: { 1: 150, 2: 135, 3: 125 },
        minPrice: 0,
        maxPrice: 0,
      },
    ],
  });
  assert.equal(invalidBelowCost.valid, false);
  assert.equal(invalidBelowCost.belowCostUnits.length, 1);

  // Explicitly confirming below-cost is allowed
  const confirmedBelowCost = validateItemCardPricing(
    {
      id: '001-0001',
      nameAr: 'عسل درجة أولى',
      cost: 50000,
      units: [
        {
          unitId: 'KG',
          unitNameAr: 'كيلو جرام',
          unitNameEn: 'Kilogram',
          factor: 1,
          barcode: '62810000011',
          prices: { 1: 48000, 2: 48000, 3: 48000 },
          minPrice: 0,
          maxPrice: 0,
        },
      ],
    },
    { allowSellBelowCost: true }
  );
  assert.equal(confirmedBelowCost.valid, true);

  // Valid retail price 55000
  const validHoney = validateItemCardPricing({
    id: '001-0001',
    nameAr: 'عسل درجة أولى',
    cost: 50000,
    units: [
      {
        unitId: 'KG',
        unitNameAr: 'كيلو جرام',
        unitNameEn: 'Kilogram',
        factor: 1,
        barcode: '62810000011',
        prices: suggested.prices,
        minPrice: 0,
        maxPrice: 0,
      },
    ],
  });
  assert.equal(validHoney.valid, true);

  // Selling 1 KG = 55000 and 0.5 KG (half kilo) = 27500
  const oneKg = computeLineAmounts({
    qty: 1,
    unitPrice: 55000,
    discountPct: 0,
    vatRatePct: 0,
    useVat: true,
    vatCalcMethod: 'exclusive',
    discountRounding: 'nearest',
  });
  assert.equal(oneKg.lineTotalGross, 55000);
  assert.equal(oneKg.lineTotalNet, 55000);

  const halfKg = computeLineAmounts({
    qty: kgAndGramsToDecimal(0, 500),
    unitPrice: 55000,
    discountPct: 0,
    vatRatePct: 0,
    useVat: true,
    vatCalcMethod: 'exclusive',
    discountRounding: 'nearest',
  });
  assert.equal(halfKg.lineTotalGross, 27500);
  assert.equal(halfKg.lineTotalNet, 27500);
});

test('14. Real-time stock deduction subtracts 0.25 KG from 5 KG leaving 4.75 KG without double deduction on posting', () => {
  const db = createDemoSeedDatabase();
  const baseLine = db.invoices[0].lines[0];
  const honeyItem = {
    ...db.items[0],
    id: '001-0001',
    nameAr: 'عسل درجة أولى',
    isWeighted: true,
    stockByWarehouse: { '1': 5, '2': 0 },
  };

  const quarterKgInvoice: SalesInvoice = {
    ...db.invoices[0],
    invoiceNo: '261001100001',
    warehouseId: '1',
    status: 'paid',
    stockDeducted: false,
    isPosted: false,
    lines: [
      {
        ...baseLine,
        itemId: '001-0001',
        unitId: 'KG',
        unitFactor: 1,
        qty: 0.25,
        freeQty: 0,
      },
    ],
  };

  // Immediate deduction upon saving paid sale
  const afterSale = deductInvoiceStockFromItems([honeyItem], quarterKgInvoice);
  assert.equal(afterSale.deducted, true);
  assert.equal(afterSale.items[0].stockByWarehouse['1'], 4.75);

  // Subsequent posting or reconciliation must NOT double-deduct when stockDeducted=true
  const paidWithFlag = { ...quarterKgInvoice, stockDeducted: true };
  const afterReconcile = deductInvoiceStockFromItems(afterSale.items, paidWithFlag);
  assert.equal(afterReconcile.deducted, false);
  assert.equal(afterReconcile.items[0].stockByWarehouse['1'], 4.75);

  // Also test reconcilePendingInvoiceStock on legacy un-flagged paid invoices
  const legacyDb = {
    ...db,
    items: [honeyItem],
    invoices: [quarterKgInvoice],
    returns: [],
  };
  const reconciled1 = reconcilePendingInvoiceStock(legacyDb);
  assert.equal(reconciled1.changed, true);
  assert.equal(reconciled1.db.items[0].stockByWarehouse['1'], 4.75);
  assert.equal(reconciled1.db.invoices[0].stockDeducted, true);

  const reconciled2 = reconcilePendingInvoiceStock(reconciled1.db);
  assert.equal(reconciled2.changed, false);
  assert.equal(reconciled2.db.items[0].stockByWarehouse['1'], 4.75);

  // Return restores 0.25 KG back to 5 KG cleanly and does not double-restore
  const sampleReturn: SalesReturn = {
    returnNo: 'R-001',
    date: '2026-12-01',
    time: '12:00:00',
    createdAtIso: '2026-12-01T12:00:00Z',
    branchId: '1',
    machineId: '1',
    warehouseId: '1',
    userId: '1',
    userName: 'مدير النظام',
    priceMode: 'invoice_price',
    taxPeriod: 'current',
    isPreviousYears: false,
    currencyCode: 'YER',
    exchangeRate: 1,
    notes: '',
    lines: quarterKgInvoice.lines,
    totalQty: 0.25,
    grossTotal: 13750,
    itemsDiscountTotal: 0,
    invoiceDiscountPct: 0,
    invoiceDiscountAmount: 0,
    totalDiscount: 0,
    vatTotal: 0,
    netTotal: 13750,
    paymentMethod: 'cash',
    cashPaidOut: true,
    stockRestored: false,
    isPosted: false,
  };
  const restored = restoreReturnStockToItems(reconciled2.db.items, sampleReturn);
  assert.equal(restored.restored, true);
  assert.equal(restored.items[0].stockByWarehouse['1'], 5);
});

test('15. Expense disbursement vouchers generate balanced GL journals and integrate with Sales Revenue & Net Profit report', () => {
  const demoDb = createDemoSeedDatabase();

  // Simulate a legacy DB missing 5211010001 in accounts
  const legacyDb = {
    ...demoDb,
    accounts: demoDb.accounts.filter((a) => a.code !== '5211010001'),
    expenseVouchers: [],
    journalEntries: [],
  };
  const effectiveAccounts = getEffectiveExpenseAccounts(legacyDb.accounts);
  const salaryAcct = effectiveAccounts.find((a) => a.code === '5211010001');
  assert.ok(salaryAcct, 'Salary account 5211010001 must be available even for legacy DBs');

  // Validation rejects <= 0 amount or empty description
  const invalidAmt = createExpenseDisbursementVoucherAndJournal({
    db: legacyDb,
    date: '2026-12-01',
    branchId: '1',
    expenseAccountCode: '5211010001',
    beneficiaryName: 'أحمد الكاشير',
    paymentMethod: 'cash',
    sourceAccountCode: '1111010000',
    sourceAccountName: 'الصندوق الرئيسي',
    currencyCode: 'YER',
    exchangeRate: 1,
    amountInCurrency: 0,
    description: 'مرتب شهر ديسمبر',
    createdBy: '1',
  });
  assert.equal(invalidAmt.ok, false);

  const emptyDesc = createExpenseDisbursementVoucherAndJournal({
    db: legacyDb,
    date: '2026-12-01',
    branchId: '1',
    expenseAccountCode: '5211010001',
    beneficiaryName: 'أحمد الكاشير',
    paymentMethod: 'cash',
    sourceAccountCode: '1111010000',
    sourceAccountName: 'الصندوق الرئيسي',
    currencyCode: 'YER',
    exchangeRate: 1,
    amountInCurrency: 150000,
    description: '   ',
    createdBy: '1',
  });
  assert.equal(emptyDesc.ok, false);

  // Valid foreign currency (SAR @ 160) employee salary voucher: 500 SAR = 80,000 YER
  const salaryRes = createExpenseDisbursementVoucherAndJournal({
    db: legacyDb,
    date: '2026-12-01',
    branchId: '1',
    expenseAccountCode: '5211010001',
    beneficiaryName: 'أحمد الكاشير',
    paymentMethod: 'cash',
    sourceAccountCode: '1111010000',
    sourceAccountName: 'الصندوق الرئيسي',
    currencyCode: 'SAR',
    exchangeRate: 160,
    amountInCurrency: 500,
    description: 'صرف مرتب موظف شهر ديسمبر',
    createdBy: '1',
  });
  assert.equal(salaryRes.ok, true);
  if (!salaryRes.ok) return;

  assert.ok(salaryRes.voucher.voucherNo.startsWith('PV-'));
  assert.equal(salaryRes.voucher.amountInCurrency, 500);
  assert.equal(salaryRes.voucher.amountInLocal, 80000);
  assert.equal(salaryRes.journalEntry.sourceModule, 'gl_payment');
  assert.equal(salaryRes.journalEntry.totalDebit, 80000);
  assert.equal(salaryRes.journalEntry.totalCredit, 80000);
  assert.equal(salaryRes.journalEntry.lines[0].accountCode, '5211010001');
  assert.equal(salaryRes.journalEntry.lines[0].debit, 80000);
  assert.equal(salaryRes.journalEntry.lines[1].accountCode, '1111010000');
  assert.equal(salaryRes.journalEntry.lines[1].credit, 80000);
  assert.ok(
    salaryRes.db.accounts.some((a) => a.code === '5211010001'),
    'Auto-adds used expense account to db.accounts'
  );

  // Custom expense voucher in local currency: 20,000 YER
  const customRes = createExpenseDisbursementVoucherAndJournal({
    db: salaryRes.db,
    date: '2026-12-02',
    branchId: '1',
    expenseAccountCode: '5211010099',
    customExpenseAccountName: 'مصروفات ضيافة ونظافة',
    paymentMethod: 'bank',
    sourceAccountCode: '1112010001',
    sourceAccountName: 'البنك الأهلي',
    currencyCode: 'YER',
    exchangeRate: 1,
    amountInCurrency: 20000,
    description: 'مستلزمات نظافة المعرض',
    createdBy: '1',
  });
  assert.equal(customRes.ok, true);
  if (!customRes.ok) return;

  // Test Sales Revenue Report integration (Gross, Discounts, VAT, Tenders, COGS, Expenses, Net Profit)
  const baseInv = demoDb.invoices[0];
  const baseLine = baseInv.lines[0];

  const invCash: SalesInvoice = {
    ...baseInv,
    invoiceNo: 'REV-1',
    date: '2026-12-01',
    currencyCode: 'YER',
    exchangeRate: 1,
    grossTotal: 200000,
    itemsDiscountTotal: 10000,
    invoiceDiscountAmount: 0,
    totalDiscount: 10000,
    vatTotal: 10000,
    netTotal: 200000,
    lines: [{ ...baseLine, costPerUnit: 50000, qty: 2, freeQty: 0, unitFactor: 1, lineTotalNet: 200000 }],
    payment: { ...baseInv.payment!, method: 'cash' },
  };
  const invCredit: SalesInvoice = {
    ...baseInv,
    invoiceNo: 'REV-2',
    date: '2026-12-02',
    currencyCode: 'YER',
    exchangeRate: 1,
    grossTotal: 60000,
    itemsDiscountTotal: 0,
    invoiceDiscountAmount: 0,
    totalDiscount: 0,
    vatTotal: 0,
    netTotal: 60000,
    lines: [{ ...baseLine, costPerUnit: 30000, qty: 1, freeQty: 0, unitFactor: 1, lineTotalNet: 60000 }],
    payment: { ...baseInv.payment!, method: 'credit', customerId: '10001' },
  };
  const ret1: SalesReturn = {
    returnNo: 'RET-REV-1',
    date: '2026-12-02',
    time: '14:00:00',
    createdAtIso: '2026-12-02T14:00:00Z',
    branchId: '1',
    machineId: '1',
    warehouseId: '1',
    userId: '1',
    userName: 'مدير النظام',
    priceMode: 'invoice_price',
    taxPeriod: 'current',
    isPreviousYears: false,
    currencyCode: 'YER',
    exchangeRate: 1,
    notes: '',
    lines: [{ ...baseLine, costPerUnit: 10000, qty: 1, freeQty: 0, unitFactor: 1, lineTotalNet: 20000 }],
    totalQty: 1,
    grossTotal: 20000,
    itemsDiscountTotal: 0,
    invoiceDiscountPct: 0,
    invoiceDiscountAmount: 0,
    totalDiscount: 0,
    vatTotal: 0,
    netTotal: 20000,
    paymentMethod: 'cash',
    cashPaidOut: true,
    isPosted: false,
  };

  const report = computeSalesRevenueReport({
    invoices: [invCash, invCredit],
    returns: [ret1],
    expenseVouchers: customRes.db.expenseVouchers,
    fromDate: '2026-12-01',
    toDate: '2026-12-31',
  });

  assert.equal(report.invoiceCount, 2);
  assert.equal(report.returnCount, 1);
  assert.equal(report.expenseCount, 2);
  assert.equal(report.grossSales, 260000);
  assert.equal(report.totalDiscounts, 10000);
  assert.equal(report.totalSales, 260000);
  assert.equal(report.totalReturns, 20000);
  assert.equal(report.netRevenueInclVat, 240000);
  assert.equal(report.vatTotal, 10000);
  assert.equal(report.netRevenueExclVat, 230000);
  assert.equal(report.cashRevenue, 200000);
  assert.equal(report.creditRevenue, 60000);
  assert.equal(report.cardRevenue, 0);
  // COGS = (50000*2 + 30000*1) - 10000*1 = 120000
  assert.equal(report.cogsTotal, 120000);
  // Gross profit = 230000 - 120000 = 110000
  assert.equal(report.grossProfit, 110000);
  // Expenses = 80000 (salary) + 20000 (cleaning) = 100000
  assert.equal(report.expensesTotal, 100000);
  // Net profit = 110000 - 100000 = 10000
  assert.equal(report.netProfit, 10000);
  assert.equal(report.dailyRows.length, 2);
  assert.equal(report.dailyRows[0].date, '2026-12-01');
  assert.equal(report.dailyRows[1].returns, 20000);
});

test('16. Store branding customization permissions, logo validation, and invoice reprint enforcement', () => {
  const db = createSeedDatabase();
  const adminUser = db.users.find((u) => u.id === '1')!;
  const cashierUser = db.users.find((u) => u.id === '2')!;
  const supervisorUser = db.users.find((u) => u.id === '3')!;

  assert.equal(canUserEditCompanyBranding(adminUser), true);
  assert.equal(canUserEditCompanyBranding(cashierUser), false);
  assert.equal(canUserEditCompanyBranding(supervisorUser), true);
  assert.equal(canUserEditCompanyBranding(null), false);

  // Rejects unsafe or unsupported logo URLs
  assert.equal(validateCompanyLogoDataUrl('javascript:alert(1)').ok, false);
  assert.equal(validateCompanyLogoDataUrl('data:text/html,<script>alert(1)</script>').ok, false);
  assert.equal(
    validateCompanyLogoDataUrl('data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJ').ok,
    true
  );
  assert.equal(validateCompanyLogoDataUrl('https://cdn.example.com/logo.png').ok, true);

  // Cashier cannot update store name or logo
  const denied = updateCompanyBrandingInDatabase({
    db,
    actorUser: cashierUser,
    patch: { companyNameAr: 'متجر غير مصرح' },
  });
  assert.equal(denied.ok, false);

  // Empty store name rejected
  const emptyName = updateCompanyBrandingInDatabase({
    db,
    actorUser: adminUser,
    patch: { companyNameAr: '   ' },
  });
  assert.equal(emptyName.ok, false);

  // Admin updates store name, tagline, contact details, and PNG logo
  const validLogo = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJ';
  const brandRes = updateCompanyBrandingInDatabase({
    db,
    actorUser: adminUser,
    patch: {
      companyNameAr: 'أسواق النخيل الذهبية',
      companyNameEn: 'Golden Palm Markets',
      companyLogoUrl: validLogo,
      companyTaglineAr: 'أجود المنتجات الطازجة يومياً',
      companyTaglineEn: 'Fresh Quality Everyday',
      companyTaxNumber: '300123456700003',
      companyPhone: '01-445566',
      companyAddress: 'الشارع العام - مبنى النخيل',
    },
  });
  assert.equal(brandRes.ok, true);
  if (!brandRes.ok) return;

  assert.equal(brandRes.db.companyNameAr, 'أسواق النخيل الذهبية');
  assert.equal(brandRes.db.companyNameEn, 'Golden Palm Markets');
  assert.equal(brandRes.db.companyLogoUrl, validLogo);
  assert.equal(brandRes.db.companyTaglineAr, 'أجود المنتجات الطازجة يومياً');
  assert.equal(brandRes.db.companyTaxNumber, '300123456700003');
  assert.equal(brandRes.db.branches[0].phone, '01-445566');
  assert.equal(brandRes.db.machines[0].address, 'الشارع العام - مبنى النخيل');
  assert.equal(brandRes.db.auditLogs[0].type, 'db_update');

  // Reprint rules: cashier with canPrintLastInvoiceOnly=true and maxPrintCount=2
  const demoDb = createDemoSeedDatabase();
  const sampleInv: SalesInvoice = {
    ...demoDb.invoices[0],
    invoiceNo: '261001100002',
    printCount: 1,
  };
  const olderInv: SalesInvoice = {
    ...demoDb.invoices[0],
    invoiceNo: '261001100001',
    printCount: 1,
  };

  assert.equal(
    canReprintSalesInvoice({ invoice: sampleInv, user: cashierUser, latestInvoiceNo: '261001100002' }).ok,
    true
  );
  assert.equal(
    canReprintSalesInvoice({ invoice: olderInv, user: cashierUser, latestInvoiceNo: '261001100002' }).ok,
    false
  );
  assert.equal(
    canReprintSalesInvoice({ invoice: olderInv, user: adminUser, latestInvoiceNo: '261001100002' }).ok,
    true
  );
  assert.equal(
    canReprintSalesInvoice({
      invoice: { ...sampleInv, printCount: 2 },
      user: cashierUser,
      latestInvoiceNo: '261001100002',
    }).ok,
    false
  );
});











