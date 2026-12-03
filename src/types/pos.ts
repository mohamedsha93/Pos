export type Language = 'ar' | 'en';

export type ConnectionMode = 'main_server' | 'branch_server';

export interface PosVariables {
  // Tab 1: المتغيرات
  configDate: string;
  configName: string;
  userDigits: number;
  machineDigits: number;
  sequenceDigits: number;
  shiftOffsetHours: number;
  shiftOffsetFrom: string;
  shiftOffsetTo: string;
  invoiceSeqMode: 'machine_and_user' | 'machine_only';
  pricingScope: 'general' | 'per_machine';
  defaultPriceLevel: number;
  f12Action: 'cash_payment' | 'multi_payment';
  returnExchangeScope: 'general' | 'per_machine';
  defaultReturnDays: number;
  defaultExchangeDays: number;
  suspendAlertCount: number;
  maxChangeAmount: number;
  itemDiscountRounding: 'none' | 'nearest' | 'ceil' | 'floor';
  maxSuspendedCount: number;
  customerNoLength: number;
  mobileNoLength: number;
  maxItemQty: number;
  viewInvoicesDays: number;
  invoiceRoundingMode:
    | 'none'
    | 'nearest_discount'
    | 'fraction_discount'
    | 'lower_discount_upper_burden';
  invoiceRoundingDenom: number;
  itemSearchMode: 'disabled' | 'f9_list' | 'f9_advanced';
  defaultCurrencyCode: string;

  // Checkboxes Tab 1
  allowSuspendedInvoices: boolean;
  allowPrintSuspended: boolean;
  auditSuspendedInvoices: boolean;
  printAfterSave: boolean;
  allowPrintBeforeSave: boolean;
  allowChangeCurrency: boolean;
  autoFillPaymentByCurrency: boolean;
  allowShiftF6Delete: boolean;
  allowMultiRowDeleteAfterSwitch: boolean;
  auditDeletedItems: boolean;
  allowMultipleAppInstances: boolean;
  openDrawerOnPayment: boolean;
  groupDuplicateItemsOnPrint: boolean;
  showAvailableQtyInInvoice: boolean;
  autoSaveRecovery: boolean;
  showItemImageInInvoice: boolean;

  // Tab 2: خيارات متقدمة
  returnCashHandling: 'on_return_save' | 'cash_or_exchange' | 'exchange_only';
  returnIntermediateCashboxId: string;
  returnIntermediateAccountCode: string;
  couponAccountCode: string;
  barcodeOnlySales: boolean;
  stockCheckMode: 'allow' | 'deny' | 'warn';
  returnCouponInvoiceMode: 'allow' | 'deny' | 'warn';
  employeeInputMode: 'optional' | 'required' | 'by_commission';
  expiryBatchMode: 'barcode_required' | 'barcode_or_manual';
  customerOrderMode: 'disabled' | 'optional' | 'required';
  settlementPeriodMode: 'single_day' | 'multi_period';
  returnApprovalMode: 'on_open' | 'on_save';
  returnThemeColor: 'rose' | 'amber' | 'indigo' | 'teal';
  promoReturnMode: 'optional_items' | 'all_items' | 'promo_items_only';
  issueSlipPostingMode: 'immediate' | 'available_qty_only' | 'no_issue_slip';
  separateCashPaymentScreen: boolean;
  blockSaleIfUnsettled: boolean;
  showQtyInDeleteDialog: boolean;
  requireCustomerPinOnCredit: boolean;
  requireMobileOnPayment: boolean;
  requireCustomerOnCash: boolean;
  promptCustomerOnPayment: boolean;
  allowAddCashCustomerFromInvoice: boolean;
  checkCreditLimitInPos: boolean;
  requireCardNoOnCreditCard: boolean;
  requireRefNoOnCreditCard: boolean;
  autoShowCreditCardsInInvoice: boolean;
  usePrepaidCardsAndCoupons: boolean;
  requirePrepaidDateRange: boolean;
  useFreeQty: boolean;
  autoApplyPromoFreeQty: boolean;
  aggregateQtyForPromo: boolean;
  showCashierSurplusShortageEntry: boolean;
  allowEditPrice: boolean;
  allowEditUnit: boolean;
  postItemBurdensForCash: boolean;
  useMedicalPrescription: boolean;
  showItemNetTotal: boolean;
  useDiscountCards: boolean;
  discountCardCustomerLink: 'required' | 'optional';
  discountCardCalcBase:
    | 'no_promo_or_discount_items'
    | 'no_discount_items'
    | 'invoice_total';
  hideNetSalesComparisonInSettlement: boolean;
  enableRepField: boolean;
  enableEmployeeField: boolean;
  scaleBarcodePrefix: string;
  receiptFooterText: string;

  // Tab 3: خيارات متقدمة (نقاطي والرسائل)
  useLoyaltyPoints: boolean;
  sendOtpOnPointsRedeem: boolean;
  customerIdSource: 'loyalty_card' | 'mobile';
  loyaltyMemberNote: string;
  loyaltyNonMemberNote: string;
  smsChannel: 'none' | 'sms' | 'email' | 'telegram';
  smsSendTarget: 'all' | 'by_group' | 'optional';
  msgOpenAccount: string;
  msgSalesInvoice: string;
  msgReturnInvoice: string;
  msgLoyaltyMember: string;
  invoiceReportFooter: string;
}

export interface ServerConnectionConfig {
  serverNo: string;
  serverName: string;
  description: string;
  dbLink: string;
  serviceName: string;
  branchId: string;
  branchName: string;
  isMainServer: boolean;
}

export interface ScreenPermission {
  screenId: string;
  screenNameAr: string;
  screenNameEn: string;
  category: 'setup' | 'inputs' | 'operations' | 'erp' | 'reports';
  include: boolean;
  add: boolean;
  edit: boolean;
  delete: boolean;
  view: boolean;
  print: boolean;
  exportReport: boolean;
}

export interface OperationPermissions {
  canEditDiscountedItemDiscount: boolean;
  canUndoCtrlU: boolean;
  canPrintPreviousInvoicesCtrlT: boolean;
  canPrintLastInvoiceOnly: boolean;
  requireSalesInvoiceNoInReturn: boolean;
  canUseSuspendedInvoices: boolean;
  canDeleteItemF3: boolean;
  canEditQtyF8: boolean;
  canDecreaseQty: boolean;
  canApproveSalesReturn: boolean;
  canLoadAllInvoiceItemsToReturn: boolean;
  canOpenMultipleInstances: boolean;
  maxInvoiceDiscountPct: number;
  maxItemExtraDiscountPct: number;
  maxTotalDiscountPct: number;
  sellBelowCost: 'deny' | 'allow' | 'warn';
  sellAboveMaxPrice: 'deny' | 'allow' | 'warn';
  sellBelowMinPrice: 'deny' | 'allow' | 'warn';
  priceEditPermission: 'deny' | 'allow' | 'by_allowed_levels';
  searchMatchMode: 'starts_with' | 'contains' | 'ends_with' | 'exact' | 'word_parts';
  maxPrintCount: number;
}

export interface PosUser {
  id: string; // e.g. '1', '2'
  nameAr: string;
  nameEn: string;
  password: string;
  authMethod: 'password' | 'fingerprint' | 'password_and_fingerprint';
  userType: 'general' | 'accounting' | 'pos_only';
  employeeId: string;
  branchId: string;
  cashboxId: string;
  advanceAccountCode: string; // حساب السلف (له أولوية عند العجز)
  analyticalAccountCode: string;
  surplusAccountCode: string; // حساب فائض مبيعات نقاط البيع للمستخدم
  connectionType: 'network' | 'remote';
  machineId: string;
  barcodePrinterName: string;
  barcodePrinterPath: string;
  allowedMachineIds: string[];
  screenPermissions: ScreenPermission[];
  operationPermissions: OperationPermissions;
  isActive: boolean;
}

export interface Branch {
  id: string;
  nameAr: string;
  nameEn: string;
  address: string;
  phone: string;
}

export interface Account {
  code: string;
  nameAr: string;
  nameEn: string;
  parentCode?: string;
  classification: 'asset' | 'liability' | 'revenue' | 'expense';
  nature: 'debit' | 'credit';
  isAnalytical?: boolean;
}

export interface IntermediateAccounts {
  exchangeDiffAccount: string;
  posShortageAccount: string;
  posSurplusAccount: string;
  creditCustomerIntermediateAccount: string;
  couponIntermediateAccount: string;
  pointsRedemptionAccount: string;
  returnExchangeIntermediateAccount: string;
  salesRevenueAccount: string;
  salesReturnAccount: string;
  cogsAccount: string;
  inventoryAccount: string;
  vatPayableAccount: string;
  bankCommissionExpenseAccount: string;
  cardClearingAccount: string;
  interBranchAccount: string;
}

export interface CurrencyDenomination {
  value: number;
  labelAr: string;
  labelEn: string;
}

export interface Currency {
  code: string;
  nameAr: string;
  nameEn: string;
  symbol: string;
  fractionNameAr: string;
  fractionNameEn: string;
  exchangeRate: number; // relative to base currency (YER = 1)
  posExchangeRate: number;
  decimalPlaces: number;
  isLocal: boolean;
  denominations: CurrencyDenomination[];
}

export interface Cashbox {
  id: string;
  nameAr: string;
  nameEn: string;
  accountCode: string;
  branchId: string;
  isPosCashbox: boolean;
  isIntermediateCashbox: boolean;
  allowedCurrencies: string[];
  isActive: boolean;
}

export interface Warehouse {
  id: string;
  nameAr: string;
  nameEn: string;
  branchId: string;
  isActive: boolean;
}

export interface PriceLevel {
  id: number;
  nameAr: string;
  nameEn: string;
}

export interface CreditCardType {
  id: string;
  nameAr: string;
  nameEn: string;
  networkType: string;
  bankAccountCode: string;
  clearingAccountCode: string;
  commissionRatePct: number;
  commissionBorneBy: 'company' | 'customer';
}

export interface PosMachine {
  id: string; // e.g. '1'
  code: string; // e.g. '001'
  nameAr: string; // e.g. 'POS1'
  nameEn: string;
  connectionName: string;
  salesSeqStart: number;
  returnSeqStart: number;
  defaultCurrencyCode: string;
  branchId: string;
  salesType: string;
  returnType: string;
  defaultWarehouseId: string;
  costCenterId: string;
  projectId: string;
  activityId: string;
  defaultRepId: string;
  extraKeyboardId: string;
  defaultCardTypeId: string;
  priceLevelId: number;
  customerDisplayPort: string;
  drawerPort: string;
  ipAddress: string;
  defaultPrintTemplate: 'thermal' | 'a4';
  useVat: boolean;
  vatCalcMethod: 'exclusive' | 'inclusive';
  cashboxId: string;
  useTouchScreen: boolean;
  linkBankTerminal: boolean;
  bankWaitSeconds: number;
  maxCashPrintCount: number;
  maxCreditPrintCount: number;
  returnDays: number;
  exchangeDays: number;
  address: string;
  phone: string;
  email: string;
  showCustomerDisplayAd: boolean;
  customerDisplayAdLines: string[];
  applyAdToAllMachines: boolean;
  isStopped: boolean;
}

export interface ItemUnit {
  unitId: string;
  unitNameAr: string;
  unitNameEn: string;
  factor: number; // base unit multiplier (e.g. PIECE=1, CARTON=24)
  barcode: string;
  prices: Record<number, number>; // priceLevelId -> price
  minPrice: number;
  maxPrice: number;
}

export interface ItemBatch {
  batchNo: string;
  expiryDate: string;
  qty: number;
}

export interface Item {
  id: string; // e.g. '001-0001'
  nameAr: string;
  nameEn: string;
  groupId: string;
  groupNameAr: string;
  groupNameEn: string;
  cost: number; // cost per base unit
  vatRatePct: number; // e.g. 5 or 15 or 0
  defaultDiscountPct: number;
  isWeighted: boolean;
  scaleTypeId?: string;
  scaleHotkey?: string;
  isLengthItem?: boolean;
  usesExpiryBatch?: boolean;
  imageUrl?: string;
  units: ItemUnit[];
  stockByWarehouse: Record<string, number>; // warehouseId -> qty in base units
  reorderLevel?: number; // حد الطلب بالوحدة الأساسية
  batches?: ItemBatch[];
}

export interface Promotion {
  id: string;
  nameAr: string;
  nameEn: string;
  type:
    | 'item_price'
    | 'item_qty_free'
    | 'invoice_total'
    | 'same_item_discount_lowest'
    | 'same_item_discount_highest';
  fromDate: string;
  toDate: string;
  isActive: boolean;
  itemId?: string;
  promoPrice?: number;
  minQty?: number;
  freeQty?: number;
  freeItemId?: string;
  minInvoiceTotal?: number;
  invoiceDiscountPct?: number;
  invoiceDiscountAmount?: number;
}

export interface CustomerGroup {
  id: string;
  nameAr: string;
  nameEn: string;
  sendSms: boolean;
}

export interface DiscountCard {
  cardNo: string;
  nameAr: string;
  discountPct: number;
  fromDate: string;
  toDate: string;
  isActive: boolean;
}

export interface Customer {
  id: string;
  mobile: string;
  nameAr: string;
  nameEn: string;
  email: string;
  groupId: string;
  branchId: string;
  customerType: 'cash' | 'credit';
  accountCode: string;
  creditLimit: number;
  currentBalance: number;
  creditPin: string;
  loyaltyProgramId: string;
  loyaltyActivationDate: string;
  loyaltyPointsBalance: number;
  loyaltyTotalEarned: number;
  loyaltyTotalRedeemed: number;
  discountCardNo: string;
  address: string;
  idType: string;
  idNumber: string;
  idIssueDate: string;
  idExpiryDate: string;
  idIssuePlace: string;
  isStopped: boolean;
  extraFields: Record<string, string>;
}

export interface LoyaltyAmountTier {
  fromAmount: number;
  toAmount: number;
  points: number;
}

export interface LoyaltyRedeemTier {
  fromPoints: number;
  toPoints: number;
  amount: number;
}

export interface LoyaltyProgram {
  id: string;
  nameAr: string;
  nameEn: string;
  activationDate: string;
  expiryDate: string;
  minEarnAmount: number;
  minRedeemAmount: number;
  calcMethod: 'amount' | 'amount_multiples' | 'tiers';
  // Method 1: amount
  pointValue?: number; // e.g. 1000 currency = 1 point
  redeemValuePerPoint?: number; // e.g. 1 point = 100 currency
  // Method 2: amount_multiples
  baseEarnAmount?: number;
  baseEarnPoints?: number;
  baseRedeemAmount?: number;
  baseRedeemPoints?: number;
  // Method 3: tiers
  earnTiers?: LoyaltyAmountTier[];
  redeemTiers?: LoyaltyRedeemTier[];
  isStopped: boolean;
}

export interface PrepaidCoupon {
  cardNo: string;
  currencyCode: string;
  amount: number;
  remainingAmount: number;
  fromDate: string;
  toDate: string;
  isFree: boolean;
  customerId?: string;
  customerName?: string;
  description: string;
  refNo: string;
  password: string;
  isUsed: boolean;
}

export interface ExtraKeyboard {
  id: string;
  nameAr: string;
  nameEn: string;
}

export interface ExtraKeyboardGroup {
  keyboardId: string;
  groupId: string;
  groupNameAr: string;
  groupNameEn: string;
  itemIds: string[];
}

export interface ScaleType {
  id: string;
  nameAr: string;
  nameEn: string;
}

export interface InvoiceLine {
  lineId: string;
  itemId: string;
  itemNameAr: string;
  itemNameEn: string;
  unitId: string;
  unitNameAr: string;
  unitNameEn: string;
  unitFactor: number;
  qty: number;
  freeQty: number;
  unitPrice: number;
  costPerUnit: number;
  discountPct: number;
  discountAmount: number;
  vatRatePct: number;
  vatAmount: number;
  lineTotalGross: number;
  lineTotalNet: number;
  barcode: string;
  batchNo?: string;
  expiryDate?: string;
  promoAppliedId?: string;
}

export interface CardPaymentSplit {
  cardTypeId: string;
  cardName: string;
  cardNumber: string;
  amount: number;
  commissionAmount: number;
  commissionBorneBy: 'company' | 'customer';
  refNo: string;
  settled?: boolean;
}

export interface CurrencyPaymentSplit {
  currencyCode: string;
  exchangeRate: number;
  amountInCurrency: number;
  amountInInvoiceCurrency: number;
}

export interface InvoicePaymentDetails {
  method: 'cash' | 'credit' | 'card' | 'mixed';
  customerId?: string;
  customerName?: string;
  customerMobile?: string;
  discountCardNo?: string;
  discountCardDiscountAmount?: number;
  loyaltyPointsUsed: number;
  loyaltyAmountRedeemed: number;
  returnVoucherNo?: string;
  returnAmountUsed: number;
  couponNo?: string;
  couponAmountUsed: number;
  cashPaidInInvoiceCurrency: number;
  currencySplits: CurrencyPaymentSplit[];
  cardSplits: CardPaymentSplit[];
  totalPaid: number;
  changeReturned: number;
}

export interface SalesInvoice {
  invoiceNo: string;
  date: string; // YYYY-MM-DD
  time: string; // HH:mm:ss
  createdAtIso: string;
  branchId: string;
  machineId: string;
  warehouseId: string;
  userId: string;
  userName: string;
  employeeId?: string;
  repId?: string;
  currencyCode: string;
  exchangeRate: number;
  notes: string;
  lines: InvoiceLine[];
  totalQty: number;
  grossTotal: number;
  itemsDiscountTotal: number;
  invoiceDiscountPct: number;
  invoiceDiscountAmount: number;
  discountAfterTax: number;
  totalDiscount: number;
  vatTotal: number;
  roundingAdjustment: number;
  netTotal: number;
  status: 'paid' | 'suspended' | 'awaiting_cash_payment';
  stockDeducted?: boolean;
  isPosted: boolean;
  postedAt?: string;
  printCount: number;
  printTemplate: 'thermal' | 'a4';
  payment?: InvoicePaymentDetails;
  creditSettledAmount?: number;
  loyaltyPointsEarned: number;
}

export interface SalesReturn {
  returnNo: string;
  date: string;
  time: string;
  createdAtIso: string;
  branchId: string;
  machineId: string;
  warehouseId: string;
  userId: string;
  userName: string;
  approvedByUserId?: string;
  originalInvoiceNo?: string;
  priceMode: 'invoice_price' | 'current_price';
  taxPeriod: 'current' | 'previous_years';
  isPreviousYears: boolean;
  currencyCode: string;
  exchangeRate: number;
  notes: string;
  lines: InvoiceLine[];
  totalQty: number;
  grossTotal: number;
  itemsDiscountTotal: number;
  invoiceDiscountPct: number;
  invoiceDiscountAmount: number;
  totalDiscount: number;
  vatTotal: number;
  netTotal: number;
  paymentMethod: 'cash' | 'credit';
  customerId?: string;
  customerName?: string;
  cashPaidOut: boolean;
  usedInExchangeInvoiceNo?: string;
  stockRestored?: boolean;
  isPosted: boolean;
  postedAt?: string;
}

export interface ReturnCashPayout {
  payoutNo: string;
  date: string;
  time: string;
  branchId: string;
  machineId: string;
  userId: string;
  userName: string;
  returnNo: string;
  currencyCode: string;
  exchangeRate: number;
  amount: number;
  notes: string;
  isPosted: boolean;
  postedAt?: string;
}

export interface CreditCollectionReceipt {
  receiptNo: string;
  date: string;
  time: string;
  branchId: string;
  customerId: string;
  customerName: string;
  invoiceNo?: string;
  paymentMethod: 'cash' | 'bank';
  targetAccountCode: string;
  targetAccountName: string;
  currencyCode: string;
  exchangeRate: number;
  amountInCurrency: number;
  amountInLocal: number;
  notes: string;
  journalEntryNo: string;
  createdBy: string;
}

export interface ExpenseDisbursementVoucher {
  voucherNo: string;
  date: string;
  time: string;
  branchId: string;
  expenseAccountCode: string;
  expenseAccountName: string;
  beneficiaryName: string;
  paymentMethod: 'cash' | 'bank';
  sourceAccountCode: string;
  sourceAccountName: string;
  currencyCode: string;
  exchangeRate: number;
  amountInCurrency: number;
  amountInLocal: number;
  description: string;
  journalEntryNo: string;
  createdBy: string;
}

export interface CashierCustody {
  id: string;
  date: string;
  branchId: string;
  userId: string;
  userName: string;
  currencyCode: string;
  custodyAmount: number;
  settledAmount: number;
  notes: string;
}

export interface DenominationCount {
  value: number;
  count: number;
  total: number;
}

export interface CashierSettlement {
  settlementNo: string;
  date: string;
  fromDate: string;
  toDate: string;
  fromTime: string;
  toTime: string;
  branchId: string;
  userId: string;
  userName: string;
  notes: string;
  localDenominations: DenominationCount[];
  localCashTotal: number;
  foreignCashEntries: Array<{
    currencyCode: string;
    exchangeRate: number;
    denominations: DenominationCount[];
    totalInCurrency: number;
    totalInLocal: number;
  }>;
  cardTotal: number;
  otherTotal: number;
  totalCountedCash: number;
  expectedCashNetSales: number;
  expectedCardSales: number;
  expectedExchangeUsed: number;
  expectedReturnPayouts: number;
  variance: number; // counted - expected (positive = surplus, negative = shortage)
  usedInSurplusShortageId?: string;
}

export interface SurplusShortageVoucher {
  voucherNo: string;
  date: string;
  branchId: string;
  userId: string;
  userName: string;
  settlementNo: string;
  varianceAmount: number; // positive=surplus, negative=shortage
  type: 'surplus' | 'shortage' | 'balanced';
  debitAccountCode: string;
  creditAccountCode: string;
  amount: number;
  postedToGlJournalNo?: string;
}

export interface ReturnInventoryCount {
  docNo: string;
  date: string;
  time: string;
  branchId: string;
  machineId: string;
  userId: string;
  warehouseId: string;
  refNo: string;
  notes: string;
  lines: Array<{
    itemId: string;
    itemName: string;
    unitName: string;
    barcode: string;
    batchNo?: string;
    expiryDate?: string;
    systemReturnQty: number;
    actualCountedQty: number;
    variance: number;
    notes: string;
  }>;
}

export interface MedicalPrescription {
  id: string;
  date: string;
  time: string;
  invoiceNo: string;
  patientName: string;
  doctorName: string;
  currencyCode: string;
  lines: Array<{
    itemId: string;
    itemName: string;
    unitName: string;
    qty: number;
    dosage: string;
    usageTiming: string;
    duration: string;
    instructions: string;
  }>;
}

export interface JournalLine {
  accountCode: string;
  accountName: string;
  analyticalCode?: string;
  description: string;
  currencyCode: string;
  exchangeRate: number;
  debit: number;
  credit: number;
}

export interface JournalEntry {
  entryNo: string;
  date: string;
  branchId: string;
  sourceModule:
    | 'pos_sales'
    | 'pos_return'
    | 'pos_return_payout'
    | 'pos_surplus_shortage'
    | 'pos_card_settlement'
    | 'pos_coupon_issue'
    | 'gl_receipt'
    | 'gl_payment';
  sourceDocNo: string;
  description: string;
  lines: JournalLine[];
  totalDebit: number;
  totalCredit: number;
  createdBy: string;
  createdAtIso: string;
}

export interface AuditLogEntry {
  id: string;
  type: 'deleted_item' | 'suspended_action' | 'price_override' | 'db_update' | 'sync' | 'backup';
  timestamp: string;
  userId: string;
  userName: string;
  machineId: string;
  docNo?: string;
  itemId?: string;
  itemName?: string;
  qty?: number;
  details: string;
}

export interface InventoryAdjustmentRecord {
  id: string;
  timestamp: string;
  date: string;
  time: string;
  itemId: string;
  itemNameAr: string;
  itemNameEn: string;
  type: 'cost_update' | 'stock_adjustment' | 'reorder_level_update' | 'bulk_cost_update';
  warehouseId?: string;
  warehouseNameAr?: string;
  previousCost?: number;
  newCost?: number;
  previousStock?: number;
  newStock?: number;
  previousReorderLevel?: number;
  newReorderLevel?: number;
  reason: string;
  userId: string;
  userName: string;
}

export interface PosDatabase {
  companyNameAr: string;
  companyNameEn: string;
  companyLogoUrl?: string;
  companyTaglineAr?: string;
  companyTaglineEn?: string;
  companyTaxNumber?: string;
  companyPhone?: string;
  companyAddress?: string;
  accountingUnit: string; // '99'
  fiscalYear: string; // '2026'
  lastDbUpdateVersion: string;
  variables: PosVariables;
  servers: ServerConnectionConfig[];
  branches: Branch[];
  accounts: Account[];
  intermediateAccounts: IntermediateAccounts;
  currencies: Currency[];
  cashboxes: Cashbox[];
  warehouses: Warehouse[];
  priceLevels: PriceLevel[];
  creditCardTypes: CreditCardType[];
  machines: PosMachine[];
  users: PosUser[];
  items: Item[];
  promotions: Promotion[];
  customerGroups: CustomerGroup[];
  discountCards: DiscountCard[];
  customers: Customer[];
  loyaltyPrograms: LoyaltyProgram[];
  coupons: PrepaidCoupon[];
  extraKeyboards: ExtraKeyboard[];
  extraKeyboardGroups: ExtraKeyboardGroup[];
  scaleTypes: ScaleType[];
  invoices: SalesInvoice[];
  returns: SalesReturn[];
  returnPayouts: ReturnCashPayout[];
  custodies: CashierCustody[];
  settlements: CashierSettlement[];
  surplusShortages: SurplusShortageVoucher[];
  returnInventoryCounts: ReturnInventoryCount[];
  prescriptions: MedicalPrescription[];
  journalEntries: JournalEntry[];
  auditLogs: AuditLogEntry[];
  creditReceipts?: CreditCollectionReceipt[];
  expenseVouchers?: ExpenseDisbursementVoucher[];
  inventoryAdjustments?: InventoryAdjustmentRecord[];
}
