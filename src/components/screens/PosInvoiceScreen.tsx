import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Barcode,
  CreditCard,
  DollarSign,
  Keyboard,
  PauseCircle,
  PlayCircle,
  Plus,
  Printer,
  RotateCcw,
  Scale,
  Search,
  Trash2,
  UserPlus,
  Monitor,
  CheckCircle2,
  AlertTriangle,
  Percent,
  X,
} from 'lucide-react';
import { usePos } from '../../context/PosContext';
import {
  applyPromotionsToLines,
  calculateInvoiceTotals,
  calculateLoyaltyPointsEarned,
  calculateLoyaltyRedemptionValue,
  canReprintSalesInvoice,
  computeLineAmounts,
  decimalToKgAndGrams,
  deductInvoiceStockFromItems,
  findItemAndUnitByInput,
  formatQtyDisplay,
  formatWeightLabel,
  generateDocumentNumber,
  getEffectiveInvoiceDate,
  isKilogramUnit,
  kgAndGramsToDecimal,
  matchesSearchMode,
  round2,
  round3,
} from '../../core/posEngine';
import { PrintableInvoiceModal } from '../PrintableInvoiceModal';
import type {
  CardPaymentSplit,
  CurrencyPaymentSplit,
  Customer,
  InvoiceLine,
  InvoicePaymentDetails,
  Item,
  SalesInvoice,
} from '../../types/pos';

const DRAFT_STORAGE_KEY = 'onyx_pos_autosave_draft_v2';

export const PosInvoiceScreen: React.FC<{
  onOpenUserSwitch: () => void;
  onLockScreen: () => void;
}> = ({ onOpenUserSwitch, onLockScreen }) => {
  const {
    db,
    session,
    currentUser,
    currentBranch,
    currentMachine,
    t,
    language,
    updateDb,
    showToast,
    navigateTo,
    resumeInvoiceNo,
    setResumeInvoiceNo,
    customerDisplayOpen,
    setCustomerDisplayOpen,
    setLiveCartPreview,
  } = usePos();

  const isAr = language === 'ar';
  const barcodeInputRef = useRef<HTMLInputElement>(null);

  // Invoice header state
  const [invoiceNo, setInvoiceNo] = useState('');
  const [invoiceDate, setInvoiceDate] = useState(() =>
    getEffectiveInvoiceDate(new Date(), db.variables)
  );
  const [invoiceTime, setInvoiceTime] = useState(() =>
    new Date().toTimeString().slice(0, 8)
  );
  const [currencyCode, setCurrencyCode] = useState(
    currentMachine?.defaultCurrencyCode || db.variables.defaultCurrencyCode || 'YER'
  );
  const [notes, setNotes] = useState('');
  const [employeeId, setEmployeeId] = useState(currentUser?.employeeId || '');
  const [repId, setRepId] = useState(currentMachine?.defaultRepId || '');

  // Cart & Lines
  const [rawLines, setRawLines] = useState<InvoiceLine[]>([]);
  const [selectedLineId, setSelectedLineId] = useState<string | null>(null);
  const [invoiceDiscountPct, setInvoiceDiscountPct] = useState(0);
  const [invoiceDiscountAmountInput, setInvoiceDiscountAmountInput] = useState(0);
  const [discountInputMode, setDiscountInputMode] = useState<'pct' | 'amount'>('pct');

  // Input & Touch Panel
  const [barcodeInput, setBarcodeInput] = useState('');
  const [touchGroupId, setTouchGroupId] = useState<string>('ALL');
  const [showTouchPanel, setShowTouchPanel] = useState(
    Boolean(currentMachine?.useTouchScreen)
  );

  // Modals
  const [searchModalMode, setSearchModalMode] = useState<
    null | 'items' | 'weighted' | 'length' | 'extra_kb'
  >(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [deleteDialogLine, setDeleteDialogLine] = useState<InvoiceLine | null>(null);
  const [deleteQtyInput, setDeleteQtyInput] = useState<number>(1);
  const [editQtyLine, setEditQtyLine] = useState<InvoiceLine | null>(null);
  const [editQtyValue, setEditQtyValue] = useState<number>(1);
  const [editQtyKg, setEditQtyKg] = useState<number>(1);
  const [editQtyGrams, setEditQtyGrams] = useState<number>(0);
  const [editPriceLine, setEditPriceLine] = useState<InvoiceLine | null>(null);
  const [editPriceValue, setEditPriceValue] = useState<number>(0);
  const [weightPrompt, setWeightPrompt] = useState<{
    item: Item;
    unitId: string;
    unitPrice: number;
    batchNo?: string;
    expiryDate?: string;
  } | null>(null);
  const [promptKg, setPromptKg] = useState<number>(1);
  const [promptGrams, setPromptGrams] = useState<number>(0);
  const [promptDecimalKg, setPromptDecimalKg] = useState<number>(1);

  // Payment Modals
  const [paymentModal, setPaymentModal] = useState<null | 'regular' | 'multi'>(null);
  const [printPreviewInvoice, setPrintPreviewInvoice] = useState<SalesInvoice | null>(null);
  const [printAutoTrigger, setPrintAutoTrigger] = useState(false);

  // Regular Payment state
  const [regCashPaid, setRegCashPaid] = useState<number>(0);
  const [regCardPaid, setRegCardPaid] = useState<number>(0);
  const [regPrintTemplate, setRegPrintTemplate] = useState<'thermal' | 'a4'>(
    currentMachine?.defaultPrintTemplate || 'thermal'
  );

  // Multi Payment state
  const [multiMethod, setMultiMethod] = useState<'cash' | 'credit' | 'card' | 'mixed'>('cash');
  const [multiCustomerQuery, setMultiCustomerQuery] = useState('');
  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null);
  const [customerCreditPin, setCustomerCreditPin] = useState('');
  const [usePointsRedeem, setUsePointsRedeem] = useState(false);
  const [discountCardInput, setDiscountCardInput] = useState('');
  const [couponCodeInput, setCouponCodeInput] = useState('');
  const [couponPasswordInput, setCouponPasswordInput] = useState('');
  const [couponAppliedAmt, setCouponAppliedAmt] = useState(0);
  const [returnNoInput, setReturnNoInput] = useState('');
  const [returnAppliedAmt, setReturnAppliedAmt] = useState(0);
  const [currencySplits, setCurrencySplits] = useState<CurrencyPaymentSplit[]>([]);
  const [cardSplits, setCardSplits] = useState<CardPaymentSplit[]>([]);
  const [quickAddCustModal, setQuickAddCustModal] = useState(false);
  const [quickCustMobile, setQuickCustMobile] = useState('');
  const [quickCustName, setQuickCustName] = useState('');

  // Generate fresh invoice number
  const nextSeqNumber = useMemo(() => {
    const mInvoices = db.invoices.filter((i) => i.machineId === (currentMachine?.id || '1'));
    return (currentMachine?.salesSeqStart || 1) + mInvoices.length;
  }, [currentMachine, db.invoices]);

  const initNewInvoice = useCallback(() => {
    if (!currentMachine || !currentUser || !session) return;
    const docNo = generateDocumentNumber({
      fiscalYear: db.fiscalYear,
      serverNo: session.serverNo,
      machineCode: currentMachine.code,
      userId: currentUser.id,
      sequence: nextSeqNumber,
      variables: db.variables,
    });
    setInvoiceNo(docNo);
    setInvoiceDate(getEffectiveInvoiceDate(new Date(), db.variables));
    setInvoiceTime(new Date().toTimeString().slice(0, 8));
    setCurrencyCode(currentMachine.defaultCurrencyCode || db.variables.defaultCurrencyCode);
    setRawLines([]);
    setSelectedLineId(null);
    setInvoiceDiscountPct(0);
    setInvoiceDiscountAmountInput(0);
    setDiscountInputMode('pct');
    setNotes('');
    setSelectedCustomer(null);
    setMultiCustomerQuery('');
    setDiscountCardInput('');
    setCouponCodeInput('');
    setCouponAppliedAmt(0);
    setReturnNoInput('');
    setReturnAppliedAmt(0);
    setUsePointsRedeem(false);
    setCardSplits([]);
    setCurrencySplits([]);
  }, [currentMachine, currentUser, db.fiscalYear, db.variables, nextSeqNumber, session]);

  useEffect(() => {
    if (!invoiceNo && currentMachine && currentUser) {
      initNewInvoice();
    }
  }, [currentMachine, currentUser, initNewInvoice, invoiceNo]);

  // Resume suspended invoice if requested
  useEffect(() => {
    if (!resumeInvoiceNo) return;
    const found = db.invoices.find(
      (i) => i.invoiceNo === resumeInvoiceNo && i.status === 'suspended'
    );
    if (found) {
      setInvoiceNo(found.invoiceNo);
      setInvoiceDate(found.date);
      setInvoiceTime(found.time);
      setCurrencyCode(found.currencyCode);
      setNotes(found.notes);
      setRawLines(found.lines);
      setInvoiceDiscountPct(found.invoiceDiscountPct);
      setInvoiceDiscountAmountInput(found.invoiceDiscountAmount);
      showToast(
        t(`تم استرجاع الفاتورة المعلقة ${found.invoiceNo}`, `Resumed suspended invoice ${found.invoiceNo}`),
        'info'
      );
    }
    setResumeInvoiceNo(null);
  }, [db.invoices, resumeInvoiceNo, setResumeInvoiceNo, showToast, t]);

  // Auto-save draft for power recovery
  useEffect(() => {
    if (!db.variables.autoSaveRecovery || !invoiceNo) return;
    if (rawLines.length > 0) {
      localStorage.setItem(
        DRAFT_STORAGE_KEY,
        JSON.stringify({ invoiceNo, rawLines, notes, invoiceDiscountPct, savedAt: new Date().toISOString() })
      );
    }
  }, [db.variables.autoSaveRecovery, invoiceDiscountPct, invoiceNo, notes, rawLines]);

  const activeCurrency = useMemo(
    () => db.currencies.find((c) => c.code === currencyCode) || db.currencies[0],
    [currencyCode, db.currencies]
  );

  const promoResult = useMemo(() => {
    if (!currentMachine) {
      return { lines: rawLines, invoicePromoDiscountAmount: 0, appliedPromoNames: [] };
    }
    return applyPromotionsToLines({
      lines: rawLines,
      promotions: db.promotions,
      date: invoiceDate,
      variables: db.variables,
      machine: currentMachine,
    });
  }, [currentMachine, db.promotions, db.variables, invoiceDate, rawLines]);

  const activeDiscountCard = useMemo(() => {
    if (!db.variables.useDiscountCards) return undefined;
    const cardNo = discountCardInput.trim() || selectedCustomer?.discountCardNo || '';
    if (!cardNo) return undefined;
    return db.discountCards.find(
      (c) => c.cardNo === cardNo && c.isActive && invoiceDate >= c.fromDate && invoiceDate <= c.toDate
    );
  }, [db.discountCards, db.variables.useDiscountCards, discountCardInput, invoiceDate, selectedCustomer]);

  const totals = useMemo(() => {
    const promoExtraAmt =
      promoResult.invoicePromoDiscountAmount > 0 && discountInputMode === 'pct' && invoiceDiscountPct === 0
        ? promoResult.invoicePromoDiscountAmount
        : undefined;
    return calculateInvoiceTotals({
      lines: promoResult.lines,
      invoiceDiscountPct,
      invoiceDiscountAmountInput: promoExtraAmt ?? invoiceDiscountAmountInput,
      discountInputMode: promoExtraAmt !== undefined ? 'amount' : discountInputMode,
      variables: db.variables,
      discountCard: activeDiscountCard,
      discountCardCalcBase: db.variables.discountCardCalcBase,
    });
  }, [
    activeDiscountCard,
    db.variables,
    discountInputMode,
    invoiceDiscountAmountInput,
    invoiceDiscountPct,
    promoResult.invoicePromoDiscountAmount,
    promoResult.lines,
  ]);

  // Sync live Customer Display preview
  useEffect(() => {
    setLiveCartPreview({
      invoiceNo,
      lines: promoResult.lines.map((l) => ({
        nameAr: l.itemNameAr,
        nameEn: l.itemNameEn,
        qty: l.qty,
        unitPrice: l.unitPrice,
        lineTotalNet: l.lineTotalNet,
      })),
      netTotal: totals.netTotal,
      currencySymbol: activeCurrency?.symbol || 'ر.ي',
    });
  }, [activeCurrency?.symbol, invoiceNo, promoResult.lines, setLiveCartPreview, totals.netTotal]);

  const suspendedCount = useMemo(
    () => db.invoices.filter((i) => i.status === 'suspended').length,
    [db.invoices]
  );

  // Check if user has unsettled previous-day invoices when blockSaleIfUnsettled is enabled
  const hasUnsettledPreviousDay = useMemo(() => {
    if (!db.variables.blockSaleIfUnsettled || !currentUser) return false;
    const prevDays = new Set(
      db.invoices
        .filter((i) => i.userId === currentUser.id && i.status === 'paid' && i.date < invoiceDate)
        .map((i) => i.date)
    );
    for (const d of prevDays) {
      const settled = db.settlements.some(
        (s) => s.userId === currentUser.id && d >= s.fromDate && d <= s.toDate
      );
      if (!settled) return true;
    }
    return false;
  }, [currentUser, db.invoices, db.settlements, db.variables.blockSaleIfUnsettled, invoiceDate]);

  const addItemToCart = useCallback(
    (item: Item, unitId?: string, qtyToAdd = 1, batchNo?: string, expiryDate?: string) => {
      if (!currentMachine || !currentUser) return;
      if (hasUnsettledPreviousDay) {
        showToast(
          t(
            'لم تتم تصفية المبيعات السابقة لهذا المستخدم - يرجى التصفية أولاً',
            'Previous day sales have not been settled for this user'
          ),
          'error'
        );
        return;
      }

      const unit = item.units.find((u) => u.unitId === unitId) || item.units[0];
      const priceLevel =
        db.variables.pricingScope === 'per_machine'
          ? currentMachine.priceLevelId
          : db.variables.defaultPriceLevel;
      const unitPrice = unit.prices[priceLevel] ?? unit.prices[1] ?? 0;

      if (unitPrice <= 0) {
        showToast(
          t('الصنف غير مسعر لهذا المستوى ولا يمكن بيعه', 'Item has no price configured'),
          'error'
        );
        return;
      }

      const availableBase = item.stockByWarehouse[currentMachine.defaultWarehouseId] || 0;
      const existingQtyBase = rawLines
        .filter((l) => l.itemId === item.id)
        .reduce((s, l) => s + l.qty * l.unitFactor, 0);
      const requestedBase = existingQtyBase + qtyToAdd * unit.factor;

      if (requestedBase > availableBase) {
        if (db.variables.stockCheckMode === 'deny') {
          showToast(
            t(
              `الكمية المطلوبة تتجاوز المتوفر في المخزن (${availableBase})`,
              `Requested quantity exceeds available stock (${availableBase})`
            ),
            'error'
          );
          return;
        }
        if (db.variables.stockCheckMode === 'warn') {
          showToast(
            t(
              `تنبيه: الكمية المتوفرة في المخزن (${availableBase}) أقل من المطلوب`,
              `Warning: Available warehouse stock (${availableBase}) is below requested`
            ),
            'warning'
          );
        }
      }

      if (qtyToAdd > db.variables.maxItemQty) {
        showToast(
          t(
            `تجاوز الحد الأعلى للكمية (${db.variables.maxItemQty})`,
            `Exceeds max item quantity (${db.variables.maxItemQty})`
          ),
          'error'
        );
        return;
      }

      setRawLines((prev) => {
        const existingIdx = prev.findIndex(
          (l) => l.itemId === item.id && l.unitId === unit.unitId && l.batchNo === batchNo
        );
        if (existingIdx >= 0 && db.variables.groupDuplicateItemsOnPrint) {
          const updated = [...prev];
          const target = updated[existingIdx];
          const newQty = round3(target.qty + qtyToAdd);
          const amounts = computeLineAmounts({
            qty: newQty,
            unitPrice: target.unitPrice,
            discountPct: target.discountPct,
            vatRatePct: target.vatRatePct,
            useVat: currentMachine.useVat,
            vatCalcMethod: currentMachine.vatCalcMethod,
            discountRounding: db.variables.itemDiscountRounding,
          });
          updated[existingIdx] = { ...target, qty: newQty, ...amounts };
          setSelectedLineId(target.lineId);
          return updated;
        }

        const amounts = computeLineAmounts({
          qty: qtyToAdd,
          unitPrice,
          discountPct: item.defaultDiscountPct,
          vatRatePct: item.vatRatePct,
          useVat: currentMachine.useVat,
          vatCalcMethod: currentMachine.vatCalcMethod,
          discountRounding: db.variables.itemDiscountRounding,
        });
        const newLine: InvoiceLine = {
          lineId: `LN-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          itemId: item.id,
          itemNameAr: item.nameAr,
          itemNameEn: item.nameEn,
          unitId: unit.unitId,
          unitNameAr: unit.unitNameAr,
          unitNameEn: unit.unitNameEn,
          unitFactor: unit.factor,
          qty: qtyToAdd,
          freeQty: 0,
          unitPrice,
          costPerUnit: item.cost,
          discountPct: item.defaultDiscountPct,
          vatRatePct: item.vatRatePct,
          barcode: unit.barcode,
          batchNo: batchNo || item.batches?.[0]?.batchNo,
          expiryDate: expiryDate || item.batches?.[0]?.expiryDate,
          ...amounts,
        };
        setSelectedLineId(newLine.lineId);
        return [...prev, newLine];
      });
    },
    [
      currentMachine,
      currentUser,
      db.variables,
      hasUnsettledPreviousDay,
      rawLines,
      showToast,
      t,
    ]
  );

  const requestAddItem = useCallback(
    (item: Item, unitId?: string, explicitQty?: number, batchNo?: string, expiryDate?: string) => {
      if (!currentMachine || !currentUser) return;
      const unit = item.units.find((u) => u.unitId === unitId) || item.units[0];
      if (explicitQty === undefined && isKilogramUnit(unit, item)) {
        const priceLevel =
          db.variables.pricingScope === 'per_machine'
            ? currentMachine.priceLevelId
            : db.variables.defaultPriceLevel;
        const unitPrice = unit.prices[priceLevel] ?? unit.prices[1] ?? 0;
        setPromptKg(1);
        setPromptGrams(0);
        setPromptDecimalKg(1);
        setWeightPrompt({
          item,
          unitId: unit.unitId,
          unitPrice,
          batchNo,
          expiryDate,
        });
        return;
      }
      addItemToCart(item, unit.unitId, explicitQty ?? 1, batchNo, expiryDate);
    },
    [addItemToCart, currentMachine, currentUser, db.variables.defaultPriceLevel, db.variables.pricingScope]
  );

  const confirmWeightPrompt = (e: React.FormEvent) => {
    e.preventDefault();
    if (!weightPrompt) return;
    const finalQty = round3(promptDecimalKg);
    if (finalQty <= 0) {
      showToast(t('يرجى إدخال وزن أكبر من صفر', 'Please enter a positive weight'), 'error');
      return;
    }
    addItemToCart(
      weightPrompt.item,
      weightPrompt.unitId,
      finalQty,
      weightPrompt.batchNo,
      weightPrompt.expiryDate
    );
    setWeightPrompt(null);
  };

  const handleBarcodeSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!barcodeInput.trim()) return;
    const rawTrimmed = barcodeInput.trim();
    const codePart = rawTrimmed.includes('*') ? rawTrimmed.split('*')[1]?.trim() || '' : rawTrimmed;
    if (db.variables.barcodeOnlySales) {
      const isDirectBarcode = db.items.some((it) =>
        it.units.some((u) => u.barcode === codePart)
      );
      if (!isDirectBarcode && !codePart.startsWith('21') && !codePart.startsWith('27')) {
        showToast(
          t('النظام مضبوط على البيع برقم الباركود فقط', 'Barcode-only sales mode is active'),
          'error'
        );
        return;
      }
    }
    const found = findItemAndUnitByInput(
      db.items,
      barcodeInput,
      db.variables.scaleBarcodePrefix
    );
    if (!found) {
      showToast(t('لم يتم العثور على الصنف أو الباركود', 'Item or barcode not found'), 'error');
      return;
    }
    if (found.hasExplicitQty) {
      addItemToCart(found.item, found.unit.unitId, found.qty, found.batchNo, found.expiryDate);
    } else {
      requestAddItem(found.item, found.unit.unitId, undefined, found.batchNo, found.expiryDate);
    }
    setBarcodeInput('');
  };

  const handleRequestDeleteLine = (line: InvoiceLine) => {
    if (!currentUser?.operationPermissions.canDeleteItemF3) {
      showToast(
        t(
          'لا تملك صلاحية حذف الأصناف - استخدم Ctrl+R لتبديل المستخدم إلى المشرف',
          'No delete permission - press Ctrl+R to switch to Supervisor'
        ),
        'warning'
      );
      return;
    }
    setDeleteDialogLine(line);
    setDeleteQtyInput(line.qty);
  };

  const confirmDeleteLine = () => {
    if (!deleteDialogLine || !currentUser || !currentMachine) return;
    const qtyToRemove = db.variables.showQtyInDeleteDialog
      ? Math.min(deleteQtyInput, deleteDialogLine.qty)
      : deleteDialogLine.qty;

    setRawLines((prev) => {
      if (qtyToRemove >= deleteDialogLine.qty) {
        return prev.filter((l) => l.lineId !== deleteDialogLine.lineId);
      }
      return prev.map((l) => {
        if (l.lineId !== deleteDialogLine.lineId) return l;
        const nextQty = round3(l.qty - qtyToRemove);
        const amounts = computeLineAmounts({
          qty: nextQty,
          unitPrice: l.unitPrice,
          discountPct: l.discountPct,
          vatRatePct: l.vatRatePct,
          useVat: currentMachine.useVat,
          vatCalcMethod: currentMachine.vatCalcMethod,
          discountRounding: db.variables.itemDiscountRounding,
        });
        return { ...l, qty: nextQty, ...amounts };
      });
    });

    if (db.variables.auditDeletedItems) {
      void updateDb((prev) => ({
        ...prev,
        auditLogs: [
          {
            id: `AUD-${Date.now()}`,
            type: 'deleted_item',
            timestamp: new Date().toISOString(),
            userId: currentUser.id,
            userName: currentUser.nameAr,
            machineId: currentMachine.id,
            docNo: invoiceNo,
            itemId: deleteDialogLine.itemId,
            itemName: deleteDialogLine.itemNameAr,
            qty: qtyToRemove,
            details: `حذف ${qtyToRemove} من ${deleteDialogLine.itemNameAr} في فاتورة ${invoiceNo}`,
          },
          ...prev.auditLogs,
        ],
      }));
    }
    setDeleteDialogLine(null);
  };

  const handleOpenEditQty = (line: InvoiceLine) => {
    if (!currentUser?.operationPermissions.canEditQtyF8) {
      showToast(t('لا تملك صلاحية تعديل الكمية (F8)', 'No permission to edit quantity'), 'warning');
      return;
    }
    const split = decimalToKgAndGrams(line.qty);
    setEditQtyLine(line);
    setEditQtyValue(line.qty);
    setEditQtyKg(split.kg);
    setEditQtyGrams(split.grams);
  };

  const confirmEditQty = () => {
    if (!editQtyLine || !currentUser || !currentMachine) return;
    const normalizedQty = round3(editQtyValue);
    if (normalizedQty <= 0) {
      showToast(t('الكمية يجب أن تكون أكبر من صفر', 'Quantity must be positive'), 'error');
      return;
    }
    if (normalizedQty < editQtyLine.qty && !currentUser.operationPermissions.canDecreaseQty) {
      showToast(t('لا تملك صلاحية إنقاص الكمية', 'You do not have permission to decrease quantity'), 'error');
      return;
    }
    if (normalizedQty > db.variables.maxItemQty) {
      showToast(t(`تجاوز الحد الأعلى للكمية (${db.variables.maxItemQty})`, 'Exceeds max qty'), 'error');
      return;
    }
    setRawLines((prev) =>
      prev.map((l) => {
        if (l.lineId !== editQtyLine.lineId) return l;
        const amounts = computeLineAmounts({
          qty: normalizedQty,
          unitPrice: l.unitPrice,
          discountPct: l.discountPct,
          vatRatePct: l.vatRatePct,
          useVat: currentMachine.useVat,
          vatCalcMethod: currentMachine.vatCalcMethod,
          discountRounding: db.variables.itemDiscountRounding,
        });
        return { ...l, qty: normalizedQty, ...amounts };
      })
    );
    setEditQtyLine(null);
  };

  const handleOpenEditPrice = (line: InvoiceLine) => {
    if (!db.variables.allowEditPrice || currentUser?.operationPermissions.priceEditPermission === 'deny') {
      showToast(t('تعديل السعر غير مسموح', 'Price editing is disabled'), 'warning');
      return;
    }
    setEditPriceLine(line);
    setEditPriceValue(line.unitPrice);
  };

  const confirmEditPrice = () => {
    if (!editPriceLine || !currentUser || !currentMachine) return;
    const item = db.items.find((i) => i.id === editPriceLine.itemId);
    const unit = item?.units.find((u) => u.unitId === editPriceLine.unitId);
    const perms = currentUser.operationPermissions;

    if (item && editPriceValue < item.cost * editPriceLine.unitFactor) {
      if (perms.sellBelowCost === 'deny') {
        showToast(t('ممنوع البيع بأقل من التكلفة حسب صلاحياتك', 'Selling below cost is denied'), 'error');
        return;
      }
      if (perms.sellBelowCost === 'warn') {
        showToast(t('تنبيه: البيع بأقل من التكلفة!', 'Warning: Selling below cost'), 'warning');
      }
    }
    if (unit && unit.minPrice > 0 && editPriceValue < unit.minPrice && perms.sellBelowMinPrice === 'deny') {
      showToast(t(`السعر أقل من الحد الأدنى (${unit.minPrice})`, 'Below min price'), 'error');
      return;
    }
    if (unit && unit.maxPrice > 0 && editPriceValue > unit.maxPrice && perms.sellAboveMaxPrice === 'deny') {
      showToast(t(`السعر أعلى من الحد الأعلى (${unit.maxPrice})`, 'Above max price'), 'error');
      return;
    }

    setRawLines((prev) =>
      prev.map((l) => {
        if (l.lineId !== editPriceLine.lineId) return l;
        const amounts = computeLineAmounts({
          qty: l.qty,
          unitPrice: editPriceValue,
          discountPct: l.discountPct,
          vatRatePct: l.vatRatePct,
          useVat: currentMachine.useVat,
          vatCalcMethod: currentMachine.vatCalcMethod,
          discountRounding: db.variables.itemDiscountRounding,
        });
        return { ...l, unitPrice: editPriceValue, ...amounts };
      })
    );
    setEditPriceLine(null);
  };

  const handleChangeLineUnit = (line: InvoiceLine, newUnitId: string) => {
    if (!db.variables.allowEditUnit || !currentMachine) {
      showToast(t('تعديل الوحدة غير مفعل', 'Unit editing is disabled'), 'warning');
      return;
    }
    const item = db.items.find((i) => i.id === line.itemId);
    const unit = item?.units.find((u) => u.unitId === newUnitId);
    if (!item || !unit) return;
    const priceLevel =
      db.variables.pricingScope === 'per_machine'
        ? currentMachine.priceLevelId
        : db.variables.defaultPriceLevel;
    const newPrice = unit.prices[priceLevel] ?? unit.prices[1] ?? line.unitPrice;
    const amounts = computeLineAmounts({
      qty: line.qty,
      unitPrice: newPrice,
      discountPct: line.discountPct,
      vatRatePct: line.vatRatePct,
      useVat: currentMachine.useVat,
      vatCalcMethod: currentMachine.vatCalcMethod,
      discountRounding: db.variables.itemDiscountRounding,
    });
    setRawLines((prev) =>
      prev.map((l) =>
        l.lineId === line.lineId
          ? {
              ...l,
              unitId: unit.unitId,
              unitNameAr: unit.unitNameAr,
              unitNameEn: unit.unitNameEn,
              unitFactor: unit.factor,
              unitPrice: newPrice,
              barcode: unit.barcode,
              ...amounts,
            }
          : l
      )
    );
  };

  const handleSuspendInvoice = useCallback(() => {
    if (!currentUser || !currentMachine) return;
    if (!db.variables.allowSuspendedInvoices || !currentUser.operationPermissions.canUseSuspendedInvoices) {
      showToast(t('تعليق الفواتير غير مسموح', 'Suspending invoices is not permitted'), 'error');
      return;
    }
    if (promoResult.lines.length === 0) {
      showToast(t('لا يمكن تعليق فاتورة فارغة', 'Cannot suspend an empty invoice'), 'warning');
      return;
    }
    if (suspendedCount >= db.variables.maxSuspendedCount) {
      showToast(
        t('لا يمكن تجاوز الحد الأقصى من الفواتير المعلقة', 'Maximum suspended invoices limit reached'),
        'error'
      );
      return;
    }

    const suspendedDoc: SalesInvoice = {
      invoiceNo,
      date: invoiceDate,
      time: invoiceTime,
      createdAtIso: new Date().toISOString(),
      branchId: session?.branchId || '1',
      machineId: currentMachine.id,
      warehouseId: currentMachine.defaultWarehouseId,
      userId: currentUser.id,
      userName: currentUser.nameAr,
      employeeId,
      repId,
      currencyCode,
      exchangeRate: activeCurrency?.posExchangeRate || 1,
      notes,
      lines: promoResult.lines,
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
      status: 'suspended',
      isPosted: false,
      printCount: 0,
      printTemplate: currentMachine.defaultPrintTemplate,
      loyaltyPointsEarned: 0,
    };

    void updateDb((prev) => ({
      ...prev,
      invoices: [...prev.invoices.filter((i) => i.invoiceNo !== invoiceNo), suspendedDoc],
      auditLogs: db.variables.auditSuspendedInvoices
        ? [
            {
              id: `AUD-${Date.now()}`,
              type: 'suspended_action',
              timestamp: new Date().toISOString(),
              userId: currentUser.id,
              userName: currentUser.nameAr,
              machineId: currentMachine.id,
              docNo: invoiceNo,
              details: `تعليق الفاتورة رقم ${invoiceNo} بمبلغ ${totals.netTotal}`,
            },
            ...prev.auditLogs,
          ]
        : prev.auditLogs,
    }));

    showToast(t(`تم تعليق الفاتورة رقم ${invoiceNo}`, `Invoice ${invoiceNo} suspended`), 'success');
    initNewInvoice();
  }, [
    activeCurrency?.posExchangeRate,
    currencyCode,
    currentMachine,
    currentUser,
    db.variables,
    employeeId,
    initNewInvoice,
    invoiceDate,
    invoiceNo,
    invoiceTime,
    notes,
    promoResult.lines,
    repId,
    session?.branchId,
    showToast,
    suspendedCount,
    t,
    totals,
    updateDb,
  ]);

  const openPaymentModal = useCallback(
    (mode: 'regular' | 'multi') => {
      if (promoResult.lines.length === 0) {
        showToast(t('أضف أصنافاً للفاتورة أولاً', 'Add items to the invoice first'), 'warning');
        return;
      }
      if (db.variables.employeeInputMode === 'required' && !employeeId.trim()) {
        showToast(t('إدخال رقم الموظف إجباري في الفاتورة', 'Employee ID is required'), 'error');
        return;
      }
      if (mode === 'regular') {
        setRegCashPaid(db.variables.autoFillPaymentByCurrency ? totals.netTotal : 0);
        setRegCardPaid(0);
        setRegPrintTemplate(currentMachine?.defaultPrintTemplate || 'thermal');
      } else {
        setMultiMethod('cash');
        setCurrencySplits([
          {
            currencyCode,
            exchangeRate: activeCurrency?.posExchangeRate || 1,
            amountInCurrency: db.variables.autoFillPaymentByCurrency ? totals.netTotal : 0,
            amountInInvoiceCurrency: db.variables.autoFillPaymentByCurrency ? totals.netTotal : 0,
          },
        ]);
        setCardSplits([]);
        setCouponAppliedAmt(0);
        setReturnAppliedAmt(0);
        setUsePointsRedeem(false);
      }
      setPaymentModal(mode);
    },
    [
      activeCurrency?.posExchangeRate,
      currencyCode,
      currentMachine?.defaultPrintTemplate,
      db.variables.autoFillPaymentByCurrency,
      db.variables.employeeInputMode,
      employeeId,
      promoResult.lines.length,
      showToast,
      t,
      totals.netTotal,
    ]
  );

  const finalizeAndSaveInvoice = async (
    paymentDetails: InvoicePaymentDetails,
    printTemplate: 'thermal' | 'a4',
    forcePrint?: boolean
  ) => {
    if (!currentUser || !currentMachine) return;
    if (db.variables.openDrawerOnPayment) {
      showToast(t(`فتح درج النقدية (${currentMachine.drawerPort})`, `Cash drawer opened (${currentMachine.drawerPort})`), 'info');
    }

    const loyaltyProg = selectedCustomer
      ? db.loyaltyPrograms.find((p) => p.id === selectedCustomer.loyaltyProgramId)
      : undefined;
    const pointsEarned =
      db.variables.useLoyaltyPoints && selectedCustomer
        ? calculateLoyaltyPointsEarned(totals.netTotal, loyaltyProg, invoiceDate)
        : 0;

    const status: SalesInvoice['status'] = db.variables.separateCashPaymentScreen
      ? 'awaiting_cash_payment'
      : 'paid';

    const shouldPrintNow = Boolean(forcePrint ?? db.variables.printAfterSave);

    const finalInvoice: SalesInvoice = {
      invoiceNo,
      date: invoiceDate,
      time: invoiceTime,
      createdAtIso: new Date().toISOString(),
      branchId: session?.branchId || '1',
      machineId: currentMachine.id,
      warehouseId: currentMachine.defaultWarehouseId,
      userId: currentUser.id,
      userName: currentUser.nameAr,
      employeeId,
      repId,
      currencyCode,
      exchangeRate: activeCurrency?.posExchangeRate || 1,
      notes,
      lines: promoResult.lines,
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
      status,
      stockDeducted: status === 'paid',
      isPosted: false,
      printCount: shouldPrintNow ? 1 : 0,
      printTemplate,
      payment: paymentDetails,
      loyaltyPointsEarned: pointsEarned,
    };

    await updateDb((prev) => {
      // Deduct inventory immediately for paid sales invoices (prevents stale stock display)
      const stockResult =
        status === 'paid'
          ? deductInvoiceStockFromItems(prev.items, {
              ...finalInvoice,
              stockDeducted: false,
            })
          : { items: prev.items, deducted: false };

      // Update customer loyalty & credit balance
      const nextCustomers = prev.customers.map((c) => {
        if (!selectedCustomer || c.id !== selectedCustomer.id) return c;
        const nextPoints = c.loyaltyPointsBalance - paymentDetails.loyaltyPointsUsed + pointsEarned;
        const nextCredit =
          paymentDetails.method === 'credit'
            ? round2(c.currentBalance + totals.netTotal)
            : c.currentBalance;
        return {
          ...c,
          loyaltyPointsBalance: Math.max(0, nextPoints),
          loyaltyTotalEarned: c.loyaltyTotalEarned + pointsEarned,
          loyaltyTotalRedeemed: c.loyaltyTotalRedeemed + paymentDetails.loyaltyPointsUsed,
          currentBalance: nextCredit,
        };
      });

      // Deduct coupon balance if used
      const nextCoupons = prev.coupons.map((cp) => {
        if (!paymentDetails.couponNo || cp.cardNo !== paymentDetails.couponNo) return cp;
        const rem = round2(Math.max(0, cp.remainingAmount - paymentDetails.couponAmountUsed));
        return { ...cp, remainingAmount: rem, isUsed: rem === 0 };
      });

      // Mark return voucher as used in exchange if used
      const nextReturns = prev.returns.map((r) => {
        if (!paymentDetails.returnVoucherNo || r.returnNo !== paymentDetails.returnVoucherNo) return r;
        return { ...r, usedInExchangeInvoiceNo: invoiceNo };
      });

      return {
        ...prev,
        items: stockResult.items,
        customers: nextCustomers,
        coupons: nextCoupons,
        returns: nextReturns,
        invoices: [...prev.invoices.filter((i) => i.invoiceNo !== invoiceNo), finalInvoice],
      };
    });

    localStorage.removeItem(DRAFT_STORAGE_KEY);
    setPaymentModal(null);
    showToast(
      status === 'awaiting_cash_payment'
        ? t(`تم حفظ الفاتورة ${invoiceNo} وإرسالها لشاشة الدفع النقدي`, `Invoice ${invoiceNo} queued for Cash Payment`)
        : t(`تم حفظ الفاتورة رقم ${invoiceNo} بنجاح`, `Invoice ${invoiceNo} saved`),
      'success'
    );

    if (shouldPrintNow) {
      setPrintAutoTrigger(true);
      setPrintPreviewInvoice(finalInvoice);
    }
    initNewInvoice();
  };

  const handleReprintLastInvoice = useCallback(async () => {
    const paidList = db.invoices.filter((i) => i.status === 'paid');
    const latest = paidList[paidList.length - 1];
    if (!latest) {
      showToast(t('لا توجد فواتير مبيعات محفوظة لإعادة طباعتها', 'No saved invoices available to reprint'), 'info');
      return;
    }
    const check = canReprintSalesInvoice({
      invoice: latest,
      user: currentUser,
      latestInvoiceNo: latest.invoiceNo,
    });
    if (!check.ok) {
      showToast(isAr ? check.errorAr : check.errorEn, 'warning');
      return;
    }
    const updatedInv: SalesInvoice = { ...latest, printCount: (latest.printCount || 0) + 1 };
    await updateDb((prev) => ({
      ...prev,
      invoices: prev.invoices.map((inv) =>
        inv.invoiceNo === latest.invoiceNo ? updatedInv : inv
      ),
    }));
    setPrintAutoTrigger(true);
    setPrintPreviewInvoice(updatedInv);
  }, [currentUser, db.invoices, isAr, showToast, t, updateDb]);

  const submitRegularPayment = (forcePrint?: boolean) => {
    const totalPaid = round2(regCashPaid + regCardPaid);
    if (totalPaid < totals.netTotal) {
      showToast(t('المبلغ المدفوع أقل من صافي الفاتورة', 'Paid amount is less than net total'), 'error');
      return;
    }
    const change = round2(totalPaid - totals.netTotal);
    if (change > db.variables.maxChangeAmount) {
      showToast(
        t(
          `المبلغ المتبقي (${change}) يجب أن يكون أقل من أو يساوي حد المبالغ المردودة (${db.variables.maxChangeAmount})`,
          `Change (${change}) exceeds max change limit (${db.variables.maxChangeAmount})`
        ),
        'error'
      );
      return;
    }
    const cardCfg = db.creditCardTypes.find((c) => c.id === currentMachine?.defaultCardTypeId) || db.creditCardTypes[0];
    const cardSplitsList: CardPaymentSplit[] =
      regCardPaid > 0 && cardCfg
        ? [
            {
              cardTypeId: cardCfg.id,
              cardName: cardCfg.nameAr,
              cardNumber: '****',
              amount: regCardPaid,
              commissionAmount: round2((regCardPaid * cardCfg.commissionRatePct) / 100),
              commissionBorneBy: cardCfg.commissionBorneBy,
              refNo: `POS-${Date.now().toString().slice(-5)}`,
            },
          ]
        : [];

    void finalizeAndSaveInvoice(
      {
        method: regCardPaid > 0 && regCashPaid > 0 ? 'mixed' : regCardPaid > 0 ? 'card' : 'cash',
        loyaltyPointsUsed: 0,
        loyaltyAmountRedeemed: 0,
        returnAmountUsed: 0,
        couponAmountUsed: 0,
        cashPaidInInvoiceCurrency: regCashPaid,
        currencySplits: regCashPaid > 0 ? [{ currencyCode, exchangeRate: activeCurrency?.posExchangeRate || 1, amountInCurrency: regCashPaid, amountInInvoiceCurrency: regCashPaid }] : [],
        cardSplits: cardSplitsList,
        totalPaid,
        changeReturned: change,
      },
      regPrintTemplate,
      forcePrint
    );
  };

  const handleRegularPaymentSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    submitRegularPayment(true);
  };

  const multiLoyaltySummary = useMemo(() => {
    if (!selectedCustomer) return { maxRedeemablePoints: 0, redeemableAmount: 0 };
    const prog = db.loyaltyPrograms.find((p) => p.id === selectedCustomer.loyaltyProgramId);
    return calculateLoyaltyRedemptionValue(
      selectedCustomer.loyaltyPointsBalance,
      prog,
      totals.netTotal
    );
  }, [db.loyaltyPrograms, selectedCustomer, totals.netTotal]);

  const multiPointsAmount = usePointsRedeem ? multiLoyaltySummary.redeemableAmount : 0;

  const multiCashTotal = useMemo(
    () => round2(currencySplits.reduce((s, c) => s + c.amountInInvoiceCurrency, 0)),
    [currencySplits]
  );
  const multiCardTotal = useMemo(
    () => round2(cardSplits.reduce((s, c) => s + c.amount, 0)),
    [cardSplits]
  );

  const multiTotalSettled = useMemo(
    () => round2(multiCashTotal + multiCardTotal + multiPointsAmount + couponAppliedAmt + returnAppliedAmt),
    [couponAppliedAmt, multiCardTotal, multiCashTotal, multiPointsAmount, returnAppliedAmt]
  );

  const handleApplyCoupon = () => {
    const cp = db.coupons.find((c) => c.cardNo === couponCodeInput.trim());
    if (!cp) {
      showToast(t('رقم الكوبون غير موجود', 'Coupon not found'), 'error');
      return;
    }
    if (cp.remainingAmount <= 0) {
      showToast(t('الكوبون مستنفذ الرصيد بالكامل', 'Coupon has zero remaining balance'), 'error');
      return;
    }
    if (db.variables.requirePrepaidDateRange && (invoiceDate < cp.fromDate || invoiceDate > cp.toDate)) {
      showToast(t('الكوبون خارج فترة الصلاحية المحددة', 'Coupon is expired or not yet active'), 'error');
      return;
    }
    if (cp.password && cp.password !== couponPasswordInput) {
      showToast(t('كلمة سر الكوبون غير صحيحة', 'Incorrect coupon password'), 'error');
      return;
    }
    const usable = round2(Math.min(cp.remainingAmount, Math.max(0, totals.netTotal - multiTotalSettled + couponAppliedAmt)));
    setCouponAppliedAmt(usable);
    showToast(t(`تم تفعيل الكوبون بمبلغ ${usable}`, `Applied coupon amount ${usable}`), 'success');
  };

  const handleApplyReturnVoucher = () => {
    const ret = db.returns.find((r) => r.returnNo === returnNoInput.trim());
    if (!ret) {
      showToast(t('رقم فاتورة المردود غير موجود', 'Return invoice number not found'), 'error');
      return;
    }
    if (ret.cashPaidOut || ret.usedInExchangeInvoiceNo) {
      showToast(
        t('فاتورة المردود تم استخدامها أو صرفها مسبقاً ولا تستخدم إلا مرة واحدة', 'Return invoice already paid or exchanged'),
        'error'
      );
      return;
    }
    const usable = round2(Math.min(ret.netTotal, totals.netTotal));
    setReturnAppliedAmt(usable);
    showToast(t(`تم ربط مردود الاستبدال بمبلغ ${usable}`, `Exchange return applied: ${usable}`), 'success');
  };

  const submitMultiPayment = (forcePrint?: boolean) => {
    if (multiMethod === 'credit') {
      if (!selectedCustomer || selectedCustomer.customerType !== 'credit') {
        showToast(t('يرجى اختيار عميل آجل', 'Select a credit customer'), 'error');
        return;
      }
      if (db.variables.requireCustomerPinOnCredit && customerCreditPin !== selectedCustomer.creditPin) {
        showToast(t('الرقم السري للعميل الآجل غير صحيح', 'Invalid customer PIN'), 'error');
        return;
      }
      if (
        db.variables.checkCreditLimitInPos &&
        selectedCustomer.currentBalance + totals.netTotal > selectedCustomer.creditLimit
      ) {
        showToast(
          t(
            `تجاوز حد الدين للعميل (${selectedCustomer.creditLimit})`,
            `Exceeds customer credit limit (${selectedCustomer.creditLimit})`
          ),
          'error'
        );
        return;
      }
      void finalizeAndSaveInvoice(
        {
          method: 'credit',
          customerId: selectedCustomer.id,
          customerName: selectedCustomer.nameAr,
          customerMobile: selectedCustomer.mobile,
          discountCardNo: activeDiscountCard?.cardNo,
          discountCardDiscountAmount: totals.discountCardDiscountAmount,
          loyaltyPointsUsed: 0,
          loyaltyAmountRedeemed: 0,
          returnAmountUsed: 0,
          couponAmountUsed: 0,
          cashPaidInInvoiceCurrency: 0,
          currencySplits: [],
          cardSplits: [],
          totalPaid: totals.netTotal,
          changeReturned: 0,
        },
        regPrintTemplate,
        forcePrint
      );
      return;
    }

    if (db.variables.requireCustomerOnCash && !selectedCustomer) {
      showToast(t('إدخال رقم العميل إجباري في الفاتورة النقدية', 'Customer is required'), 'error');
      return;
    }
    if (db.variables.requireMobileOnPayment && !selectedCustomer?.mobile) {
      showToast(t('إدخال رقم جوال العميل إجباري عند التدفيع', 'Customer mobile is required'), 'error');
      return;
    }
    if (multiTotalSettled < totals.netTotal) {
      showToast(t('إجمالي المبالغ المسددة أقل من صافي الفاتورة', 'Total paid is less than net total'), 'error');
      return;
    }
    const change = round2(multiTotalSettled - totals.netTotal);
    if (change > db.variables.maxChangeAmount) {
      showToast(
        t(`المبلغ المتبقي (${change}) يتجاوز الحد المسموح (${db.variables.maxChangeAmount})`, 'Exceeds max change'),
        'error'
      );
      return;
    }

    void finalizeAndSaveInvoice(
      {
        method:
          cardSplits.length > 0 || couponAppliedAmt > 0 || multiPointsAmount > 0 || returnAppliedAmt > 0
            ? 'mixed'
            : 'cash',
        customerId: selectedCustomer?.id,
        customerName: selectedCustomer?.nameAr,
        customerMobile: selectedCustomer?.mobile,
        discountCardNo: activeDiscountCard?.cardNo,
        discountCardDiscountAmount: totals.discountCardDiscountAmount,
        loyaltyPointsUsed: usePointsRedeem ? multiLoyaltySummary.maxRedeemablePoints : 0,
        loyaltyAmountRedeemed: multiPointsAmount,
        returnVoucherNo: returnAppliedAmt > 0 ? returnNoInput.trim() : undefined,
        returnAmountUsed: returnAppliedAmt,
        couponNo: couponAppliedAmt > 0 ? couponCodeInput.trim() : undefined,
        couponAmountUsed: couponAppliedAmt,
        cashPaidInInvoiceCurrency: multiCashTotal,
        currencySplits,
        cardSplits,
        totalPaid: multiTotalSettled,
        changeReturned: change,
      },
      regPrintTemplate,
      forcePrint
    );
  };

  const handleMultiPaymentSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    submitMultiPayment(true);
  };

  // Keyboard shortcuts matching POSI004 / p. 59
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'F12') {
        e.preventDefault();
        openPaymentModal(db.variables.f12Action === 'cash_payment' ? 'regular' : 'multi');
      } else if (e.key === 'F10') {
        e.preventDefault();
        openPaymentModal(db.variables.f12Action === 'cash_payment' ? 'multi' : 'regular');
      } else if (e.key === 'F9') {
        e.preventDefault();
        if (db.variables.itemSearchMode !== 'disabled') {
          setSearchModalMode('items');
        }
      } else if (e.key === 'F8') {
        e.preventDefault();
        const target = promoResult.lines.find((l) => l.lineId === selectedLineId) || promoResult.lines[0];
        if (target) handleOpenEditQty(target);
      } else if (e.key === 'F3') {
        e.preventDefault();
        const target = promoResult.lines.find((l) => l.lineId === selectedLineId) || promoResult.lines[0];
        if (target) handleRequestDeleteLine(target);
      } else if (e.key === 'F4') {
        e.preventDefault();
        handleSuspendInvoice();
      } else if (e.key === 'F11') {
        e.preventDefault();
        initNewInvoice();
      } else if (e.key === 'F2') {
        e.preventDefault();
        navigateTo('POST006');
      } else if (e.ctrlKey && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchModalMode('extra_kb');
      } else if (e.ctrlKey && e.key.toLowerCase() === 'w') {
        e.preventDefault();
        setSearchModalMode('weighted');
      } else if (e.ctrlKey && e.key.toLowerCase() === 'e') {
        e.preventDefault();
        setSearchModalMode('length');
      } else if (e.ctrlKey && e.key.toLowerCase() === 'r') {
        e.preventDefault();
        onOpenUserSwitch();
      } else if (e.ctrlKey && e.key.toLowerCase() === 'l') {
        e.preventDefault();
        onLockScreen();
      } else if (e.ctrlKey && e.key.toLowerCase() === 'u') {
        e.preventDefault();
        if (currentUser?.operationPermissions.canUndoCtrlU) {
          initNewInvoice();
          showToast(t('تم التراجع عن الفاتورة', 'Invoice cleared'), 'info');
        }
      } else if (e.ctrlKey && e.key === '3') {
        e.preventDefault();
        navigateTo('POST003');
      } else if (e.ctrlKey && e.key === '4') {
        e.preventDefault();
        const saved = localStorage.getItem(DRAFT_STORAGE_KEY);
        if (saved) {
          const parsed = JSON.parse(saved);
          if (parsed.rawLines) {
            setRawLines(parsed.rawLines);
            setNotes(parsed.notes || '');
            showToast(t('تم استرجاع الفاتورة المحفوظة تلقائياً', 'Recovered auto-saved draft'), 'success');
          }
        }
      } else if (e.ctrlKey && e.key.toLowerCase() === 't') {
        e.preventDefault();
        void handleReprintLastInvoice();
      } else if (e.ctrlKey && e.key.toLowerCase() === 'o') {
        e.preventDefault();
        showToast(t(`فتح الدرج (${currentMachine?.drawerPort || 'COM2'})`, 'Cash drawer opened'), 'info');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  const filteredModalItems = useMemo(() => {
    const mode = currentUser?.operationPermissions.searchMatchMode || 'contains';
    return db.items.filter((it) => {
      if (
        searchModalMode === 'weighted' &&
        !it.isWeighted &&
        !it.units.some((u) => isKilogramUnit(u, it))
      ) {
        return false;
      }
      if (searchModalMode === 'length' && !it.isLengthItem) return false;
      if (!searchQuery.trim()) return true;
      return (
        matchesSearchMode(it.id, searchQuery, mode) ||
        matchesSearchMode(it.nameAr, searchQuery, mode) ||
        matchesSearchMode(it.nameEn, searchQuery, mode) ||
        it.units.some((u) => matchesSearchMode(u.barcode, searchQuery, mode))
      );
    });
  }, [currentUser?.operationPermissions.searchMatchMode, db.items, searchModalMode, searchQuery]);

  const touchGroups = useMemo(() => {
    const map = new Map<string, string>();
    for (const it of db.items) {
      map.set(it.groupId, isAr ? it.groupNameAr : it.groupNameEn);
    }
    return Array.from(map.entries());
  }, [db.items, isAr]);

  const touchItems = useMemo(
    () => (touchGroupId === 'ALL' ? db.items : db.items.filter((i) => i.groupId === touchGroupId)),
    [db.items, touchGroupId]
  );

  const handleInvoiceDiscountPctChange = (val: number) => {
    const maxPct = currentUser?.operationPermissions.maxInvoiceDiscountPct ?? 100;
    if (val > maxPct) {
      showToast(t(`الحد الأقصى لنسبة الخصم المسموحة لك هو ${maxPct}%`, `Max allowed discount is ${maxPct}%`), 'warning');
      return;
    }
    setDiscountInputMode('pct');
    setInvoiceDiscountPct(Math.max(0, val));
  };

  const handleInvoiceDiscountAmtChange = (val: number) => {
    setDiscountInputMode('amount');
    setInvoiceDiscountAmountInput(Math.max(0, val));
  };

  return (
    <>
      <div className={printPreviewInvoice ? 'space-y-4 print:hidden' : 'space-y-4'}>
      {/* Suspended Invoices Alert Banner */}
      {suspendedCount >= db.variables.suspendAlertCount && suspendedCount > 0 && (
        <div className="flex items-center justify-between px-4 py-2.5 bg-amber-50 border border-amber-200 rounded-lg text-amber-900 text-xs">
          <div className="flex items-center gap-2 font-medium">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
            <span>
              {t(
                `توجد فواتير مبيعات معلقة (${suspendedCount})، تحقق من الفواتير.`,
                `There are ${suspendedCount} suspended sales invoices.`
              )}
            </span>
          </div>
          <button
            type="button"
            onClick={() => navigateTo('POST003')}
            className="px-3 py-1 bg-amber-600 hover:bg-amber-700 text-white rounded font-medium whitespace-nowrap"
          >
            {t('استعراض المعلقة (Ctrl+3)', 'View Suspended')}
          </button>
        </div>
      )}

      {/* Invoice Header Strip */}
      <div className="bg-white border border-slate-200 rounded-xl p-4">
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3">
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">
              {t('رقم الفاتورة', 'Invoice No')}
            </label>
            <input
              type="text"
              readOnly
              value={invoiceNo}
              className="w-full px-2.5 py-1.5 text-sm font-mono-num font-bold bg-slate-50 border border-slate-200 rounded-md text-slate-900"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">
              {t('التاريخ / الوقت', 'Date / Time')}
            </label>
            <div className="px-2.5 py-1.5 text-xs font-mono-num bg-slate-50 border border-slate-200 rounded-md text-slate-700 truncate">
              {invoiceDate} · {invoiceTime}
            </div>
          </div>
          <div>
            <label htmlFor="inv-currency" className="block text-[11px] font-semibold text-slate-500 mb-1">
              {t('العملة / سعر التحويل', 'Currency / Rate')}
            </label>
            <select
              id="inv-currency"
              disabled={!db.variables.allowChangeCurrency}
              value={currencyCode}
              onChange={(e) => setCurrencyCode(e.target.value)}
              className="w-full px-2.5 py-1.5 text-xs font-medium bg-white border border-slate-300 rounded-md disabled:bg-slate-50"
            >
              {db.currencies.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.code} ({c.posExchangeRate})
                </option>
              ))}
            </select>
          </div>
          {db.variables.enableEmployeeField && (
            <div>
              <label htmlFor="inv-emp" className="block text-[11px] font-semibold text-slate-500 mb-1">
                {t('رقم الموظف', 'Employee')}
              </label>
              <input
                id="inv-emp"
                type="text"
                value={employeeId}
                onChange={(e) => setEmployeeId(e.target.value)}
                className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-md font-mono-num"
              />
            </div>
          )}
          {db.variables.enableRepField && (
            <div>
              <label htmlFor="inv-rep" className="block text-[11px] font-semibold text-slate-500 mb-1">
                {t('رقم المندوب', 'Sales Rep')}
              </label>
              <input
                id="inv-rep"
                type="text"
                value={repId}
                onChange={(e) => setRepId(e.target.value)}
                className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-md font-mono-num"
              />
            </div>
          )}
          <div>
            <label htmlFor="inv-notes" className="block text-[11px] font-semibold text-slate-500 mb-1">
              {t('ملاحظات الفاتورة', 'Notes')}
            </label>
            <input
              id="inv-notes"
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder={t('ملاحظات اختيارية...', 'Optional notes...')}
              className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-md"
            />
          </div>
        </div>
      </div>

      {/* Main Split: Invoice Table + Touch Screen Catalog */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Left/Right Primary Invoice Grid */}
        <div className={`${showTouchPanel ? 'lg:col-span-8' : 'lg:col-span-12'} space-y-3`}>
          {/* Barcode Scanner & Quick Actions Bar */}
          <div className="bg-white border border-slate-200 rounded-xl p-3 flex flex-wrap items-center gap-2">
            <form onSubmit={handleBarcodeSubmit} className="flex-1 min-w-[220px] flex gap-2">
              <div className="relative flex-1">
                <Barcode className="w-4 h-4 text-slate-400 absolute top-2.5 start-3 pointer-events-none" />
                <input
                  ref={barcodeInputRef}
                  type="text"
                  value={barcodeInput}
                  onChange={(e) => setBarcodeInput(e.target.value)}
                  placeholder={t(
                    'امسح الباركود أو أدخل رقم الصنف أو الوزن*الكود (مثلاً 1.1*01777 أو 0.1*01777)...',
                    'Scan barcode, item code, or qty*code (e.g. 1.1*01777)...'
                  )}
                  aria-label={t('إدخال الباركود أو رقم الصنف', 'Barcode or Item Input')}
                  className="w-full ps-9 pe-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 font-mono-num"
                />
              </div>
              <button
                type="submit"
                className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg whitespace-nowrap"
              >
                {t('إضافة', 'Add')}
              </button>
            </form>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setSearchModalMode('items')}
                className="px-3 py-2 text-xs font-medium bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-lg flex items-center gap-1.5 whitespace-nowrap"
              >
                <Search className="w-3.5 h-3.5" />
                <span>{t('بحث (F9)', 'Search (F9)')}</span>
              </button>
              <button
                type="button"
                onClick={() => setSearchModalMode('extra_kb')}
                className="px-3 py-2 text-xs font-medium bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-lg flex items-center gap-1.5 whitespace-nowrap"
              >
                <Keyboard className="w-3.5 h-3.5" />
                <span>{t('لوحة إضافية (Ctrl+K)', 'Extra KB')}</span>
              </button>
              <button
                type="button"
                onClick={() => setSearchModalMode('weighted')}
                className="px-3 py-2 text-xs font-medium bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-lg flex items-center gap-1.5 whitespace-nowrap"
              >
                <Scale className="w-3.5 h-3.5" />
                <span>{t('الموزنات (Ctrl+W)', 'Weighted')}</span>
              </button>
              <button
                type="button"
                onClick={() => setShowTouchPanel((v) => !v)}
                className={`px-3 py-2 text-xs font-medium rounded-lg flex items-center gap-1.5 whitespace-nowrap ${
                  showTouchPanel ? 'bg-blue-700 text-white' : 'bg-slate-100 text-slate-800 hover:bg-slate-200'
                }`}
              >
                <Monitor className="w-3.5 h-3.5" />
                <span>{t('شاشة اللمس', 'Touch Panel')}</span>
              </button>
            </div>
          </div>

          {/* Lines Table */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-100 border-b border-slate-200 text-slate-700">
                  <tr>
                    <th className="py-2.5 px-3 text-start font-semibold">{t('رقم الصنف', 'Item ID')}</th>
                    <th className="py-2.5 px-3 text-start font-semibold">{t('اسم الصنف', 'Item Name')}</th>
                    <th className="py-2.5 px-3 text-start font-semibold">{t('الوحدة', 'Unit')}</th>
                    <th className="py-2.5 px-3 text-end font-semibold">{t('الكمية', 'Qty')}</th>
                    {db.variables.useFreeQty && (
                      <th className="py-2.5 px-3 text-end font-semibold">{t('ك.م', 'Free')}</th>
                    )}
                    <th className="py-2.5 px-3 text-end font-semibold">{t('السعر', 'Price')}</th>
                    <th className="py-2.5 px-3 text-end font-semibold">{t('الخصم %', 'Disc%')}</th>
                    <th className="py-2.5 px-3 text-end font-semibold">{t('الضريبة', 'VAT')}</th>
                    <th className="py-2.5 px-3 text-end font-semibold">{t('الإجمالي', 'Total')}</th>
                    <th className="py-2.5 px-3 text-center font-semibold">{t('إجراء', 'Act')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {promoResult.lines.length === 0 ? (
                    <tr>
                      <td colSpan={10} className="py-12 text-center text-slate-400">
                        {t(
                          'لا توجد أصناف في الفاتورة الحالية. امسح الباركود أو اختر من شاشة اللمس أو اضغط F9 للبحث.',
                          'No items in current invoice. Scan barcode, pick from touch panel, or press F9.'
                        )}
                      </td>
                    </tr>
                  ) : (
                    promoResult.lines.map((line) => {
                      const itemObj = db.items.find((i) => i.id === line.itemId);
                      const availQty = currentMachine
                        ? itemObj?.stockByWarehouse[currentMachine.defaultWarehouseId] || 0
                        : 0;
                      const isSelected = selectedLineId === line.lineId;
                      return (
                        <tr
                          key={line.lineId}
                          onClick={() => setSelectedLineId(line.lineId)}
                          className={`cursor-pointer transition-colors ${
                            isSelected ? 'bg-blue-50/70' : 'hover:bg-slate-50'
                          }`}
                        >
                          <td className="py-2 px-3 font-mono-num font-medium text-slate-700">
                            {line.itemId}
                            {db.variables.showAvailableQtyInInvoice && (
                              <span className="block text-[10px] text-slate-400">
                                {t(`متوفر: ${availQty}`, `Stock: ${availQty}`)}
                              </span>
                            )}
                          </td>
                          <td className="py-2 px-3 font-medium text-slate-900">
                            {isAr ? line.itemNameAr : line.itemNameEn}
                            {line.batchNo && (
                              <span className="block text-[10px] text-slate-500 font-mono-num">
                                {t(`دفعة: ${line.batchNo} · انتهاء: ${line.expiryDate}`, `Batch: ${line.batchNo}`)}
                              </span>
                            )}
                          </td>
                          <td className="py-2 px-3">
                            {db.variables.allowEditUnit && itemObj && itemObj.units.length > 1 ? (
                              <select
                                value={line.unitId}
                                onChange={(e) => handleChangeLineUnit(line, e.target.value)}
                                className="px-1.5 py-1 border border-slate-200 rounded bg-white text-xs"
                              >
                                {itemObj.units.map((u) => (
                                  <option key={u.unitId} value={u.unitId}>
                                    {isAr ? u.unitNameAr : u.unitNameEn}
                                  </option>
                                ))}
                              </select>
                            ) : (
                              <span>{isAr ? line.unitNameAr : line.unitNameEn}</span>
                            )}
                          </td>
                          <td className="py-2 px-3 text-end font-mono-num">
                            {(() => {
                              const isKg = isKilogramUnit(line, itemObj);
                              return (
                                <div className="inline-flex flex-col items-end gap-0.5">
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleOpenEditQty(line);
                                    }}
                                    className="px-2 py-0.5 rounded bg-slate-100 hover:bg-blue-100 font-semibold text-slate-900"
                                    title={t('تعديل الكمية / الوزن (F8)', 'Edit Qty / Weight (F8)')}
                                  >
                                    {formatQtyDisplay(line.qty, isKg)}
                                  </button>
                                  {isKg && (
                                    <span className="text-[10px] font-medium text-emerald-700 whitespace-nowrap">
                                      {formatWeightLabel(line.qty, isAr)}
                                    </span>
                                  )}
                                </div>
                              );
                            })()}
                          </td>
                          {db.variables.useFreeQty && (
                            <td className="py-2 px-3 text-end font-mono-num text-emerald-700 font-semibold">
                              {line.freeQty > 0 ? `+${line.freeQty}` : '0'}
                            </td>
                          )}
                          <td className="py-2 px-3 text-end font-mono-num">
                            <button
                              type="button"
                              onClick={() => handleOpenEditPrice(line)}
                              className="hover:underline text-slate-800"
                              title={t('تعديل السعر (Ctrl+P)', 'Edit Price')}
                            >
                              {line.unitPrice.toFixed(2)}
                            </button>
                          </td>
                          <td className="py-2 px-3 text-end font-mono-num text-slate-700">
                            {line.discountPct}%
                          </td>
                          <td className="py-2 px-3 text-end font-mono-num text-slate-600">
                            {line.vatAmount.toFixed(2)}
                          </td>
                          <td className="py-2 px-3 text-end font-mono-num font-bold text-slate-900">
                            {db.variables.showItemNetTotal
                              ? line.lineTotalNet.toFixed(2)
                              : line.lineTotalGross.toFixed(2)}
                          </td>
                          <td className="py-2 px-3 text-center">
                            <button
                              type="button"
                              aria-label={`${t('حذف', 'Delete')} ${line.itemNameAr}`}
                              onClick={(e) => {
                                e.stopPropagation();
                                handleRequestDeleteLine(line);
                              }}
                              className="p-1 text-red-600 hover:bg-red-50 rounded"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {promoResult.appliedPromoNames.length > 0 && (
              <div className="px-4 py-2 bg-emerald-50 border-t border-emerald-100 text-xs text-emerald-800 font-medium">
                {t('العروض المطبقة: ', 'Applied Promotions: ')}
                {promoResult.appliedPromoNames.join(' · ')}
              </div>
            )}
          </div>

          {/* Totals & Actions Bar */}
          <div className="bg-white border border-slate-200 rounded-xl p-4 grid grid-cols-1 md:grid-cols-12 gap-4 items-center">
            <div className="md:col-span-7 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div>
                <span className="text-slate-500 block">{t('إجمالي الكمية', 'Total Qty')}</span>
                <span className="font-mono-num font-bold text-sm text-slate-900">
                  {totals.totalQty}
                </span>
              </div>
              <div>
                <span className="text-slate-500 block">{t('الإجمالي قبل الخصم', 'Gross Total')}</span>
                <span className="font-mono-num font-bold text-sm text-slate-900">
                  {totals.grossTotal.toFixed(2)}
                </span>
              </div>
              <div>
                <label htmlFor="inv-disc-pct" className="text-slate-500 block mb-0.5">
                  {t('نسبة خصم الفاتورة (F6)%', 'Invoice Disc (F6)%')}
                </label>
                <input
                  id="inv-disc-pct"
                  type="number"
                  min={0}
                  max={100}
                  step="0.5"
                  value={totals.invoiceDiscountPct}
                  onChange={(e) => handleInvoiceDiscountPctChange(Number(e.target.value))}
                  className="w-full px-2 py-1 border border-slate-300 rounded font-mono-num text-xs"
                />
              </div>
              <div>
                <label htmlFor="inv-disc-amt" className="text-slate-500 block mb-0.5">
                  {t('خصم الفاتورة مبلغ (F5)', 'Invoice Disc Amt (F5)')}
                </label>
                <input
                  id="inv-disc-amt"
                  type="number"
                  min={0}
                  step="1"
                  value={totals.invoiceDiscountAmount}
                  onChange={(e) => handleInvoiceDiscountAmtChange(Number(e.target.value))}
                  className="w-full px-2 py-1 border border-slate-300 rounded font-mono-num text-xs"
                />
              </div>
              <div>
                <span className="text-slate-500 block">{t('صافي الخصم', 'Total Discount')}</span>
                <span className="font-mono-num font-semibold text-red-700">
                  {totals.totalDiscount.toFixed(2)}
                </span>
              </div>
              <div>
                <span className="text-slate-500 block">{t('ضريبة المبيعات', 'Sales VAT')}</span>
                <span className="font-mono-num font-semibold text-slate-800">
                  {totals.vatTotal.toFixed(2)}
                </span>
              </div>
              <div className="col-span-2">
                <span className="text-slate-500 block">{t('الصافي المطلوب من العميل', 'Net Total Due')}</span>
                <span
                  data-testid="invoice-net-total"
                  className="font-mono-num font-bold text-2xl text-blue-800"
                >
                  {totals.netTotal.toFixed(2)} {activeCurrency?.symbol}
                </span>
              </div>
            </div>

            {/* Primary Operations */}
            <div className="md:col-span-5 flex flex-wrap justify-end gap-2">
              <button
                type="button"
                onClick={handleSuspendInvoice}
                className="px-3.5 py-2.5 bg-amber-100 hover:bg-amber-200 text-amber-900 text-xs font-semibold rounded-lg flex items-center gap-1.5 whitespace-nowrap"
              >
                <PauseCircle className="w-4 h-4" />
                <span>{t('تعليق (F4)', 'Suspend (F4)')}</span>
              </button>

              {db.variables.allowPrintBeforeSave && (
                <button
                  type="button"
                  onClick={() => {
                    setPrintAutoTrigger(true);
                    setPrintPreviewInvoice({
                      invoiceNo,
                      date: invoiceDate,
                      time: invoiceTime,
                      createdAtIso: new Date().toISOString(),
                      branchId: session?.branchId || '1',
                      machineId: currentMachine?.id || '1',
                      warehouseId: currentMachine?.defaultWarehouseId || '1',
                      userId: currentUser?.id || '1',
                      userName: currentUser?.nameAr || '',
                      currencyCode,
                      exchangeRate: activeCurrency?.posExchangeRate || 1,
                      notes,
                      lines: promoResult.lines,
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
                      status: 'suspended',
                      isPosted: false,
                      printCount: 0,
                      printTemplate: currentMachine?.defaultPrintTemplate || 'thermal',
                      loyaltyPointsEarned: 0,
                    });
                  }}
                  className="px-3.5 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold rounded-lg flex items-center gap-1.5 whitespace-nowrap"
                >
                  <Printer className="w-4 h-4" />
                  <span>{t('طباعة مبدئية', 'Preview Print')}</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => openPaymentModal('regular')}
                className="px-4 py-2.5 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold rounded-lg flex items-center gap-1.5 whitespace-nowrap"
              >
                <DollarSign className="w-4 h-4" />
                <span>{t('التدفيع العادي (F10)', 'Cash Pay (F10)')}</span>
              </button>

              <button
                type="button"
                onClick={() => openPaymentModal('multi')}
                className="px-5 py-2.5 bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold rounded-lg flex items-center gap-1.5 whitespace-nowrap"
              >
                <CreditCard className="w-4 h-4" />
                <span>{t('التدفيع المتعدد (F12)', 'Multi-Tender (F12)')}</span>
              </button>
            </div>
          </div>

          {/* Bottom Toolbar Actions matching PDF p. 84-85 */}
          <div className="bg-white border border-slate-200 rounded-xl px-3 py-2 flex flex-wrap items-center gap-2 text-xs">
            <button
              type="button"
              onClick={initNewInvoice}
              className="px-2.5 py-1.5 rounded hover:bg-slate-100 text-slate-700 flex items-center gap-1"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{t('جديد (F11)', 'New (F11)')}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                if (currentUser?.operationPermissions.canUndoCtrlU) initNewInvoice();
              }}
              className="px-2.5 py-1.5 rounded hover:bg-slate-100 text-slate-700 flex items-center gap-1"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>{t('تراجع (Ctrl+U)', 'Undo')}</span>
            </button>
            <button
              type="button"
              onClick={() => navigateTo('POST003')}
              className="px-2.5 py-1.5 rounded hover:bg-slate-100 text-slate-700 flex items-center gap-1"
            >
              <PlayCircle className="w-3.5 h-3.5" />
              <span>{t('المعلقة (Ctrl+3)', 'Suspended')}</span>
            </button>
            <button
              type="button"
              onClick={() => void handleReprintLastInvoice()}
              className="px-2.5 py-1.5 rounded hover:bg-slate-100 text-slate-700 flex items-center gap-1"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>{t('طباعة آخر فاتورة (Ctrl+T)', 'Reprint Last (Ctrl+T)')}</span>
            </button>
            <button
              type="button"
              onClick={() => navigateTo('POST017')}
              className="px-2.5 py-1.5 rounded hover:bg-slate-100 text-slate-700"
            >
              {t('استعراض الفواتير', 'Browse Invoices')}
            </button>
            <button
              type="button"
              onClick={() => navigateTo('POST006')}
              className="px-2.5 py-1.5 rounded hover:bg-slate-100 text-slate-700"
            >
              {t('دفع نقدي للمرتجعات (F2)', 'Return Payout (F2)')}
            </button>
            <button
              type="button"
              onClick={() => navigateTo('POSI010')}
              className="px-2.5 py-1.5 rounded hover:bg-slate-100 text-slate-700"
            >
              {t('بيانات العملاء', 'Customers')}
            </button>
            <button
              type="button"
              onClick={() => setCustomerDisplayOpen(!customerDisplayOpen)}
              className="px-2.5 py-1.5 rounded hover:bg-slate-100 text-blue-700 font-medium ms-auto"
            >
              {customerDisplayOpen
                ? t('إغلاق شاشة العميل', 'Close Customer Display')
                : t('شاشة عرض العميل', 'Customer Display')}
            </button>
          </div>
        </div>

        {/* Touch Screen Catalog Panel */}
        {showTouchPanel && (
          <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-3 space-y-3">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2">
              <h3 className="text-xs font-bold text-slate-800">
                {t('أصناف شاشة اللمس السريعة', 'Touch Screen Quick Items')}
              </h3>
              <span className="text-[11px] text-slate-500">
                {touchItems.length} {t('صنف', 'items')}
              </span>
            </div>

            <div className="flex flex-wrap gap-1">
              <button
                type="button"
                onClick={() => setTouchGroupId('ALL')}
                className={`px-2.5 py-1.5 text-xs rounded-md font-medium ${
                  touchGroupId === 'ALL'
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                {t('الكل', 'All')}
              </button>
              {touchGroups.map(([gid, gname]) => (
                <button
                  key={gid}
                  type="button"
                  onClick={() => setTouchGroupId(gid)}
                  className={`px-2.5 py-1.5 text-xs rounded-md font-medium ${
                    touchGroupId === gid
                      ? 'bg-slate-900 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  {gname}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-3 gap-1.5 max-h-[460px] overflow-y-auto">
              {touchItems.length === 0 ? (
                <div className="col-span-3 py-8 px-4 text-center border border-dashed border-slate-200 rounded-lg space-y-2.5">
                  <p className="text-xs text-slate-500">
                    {t(
                      'لا توجد أصناف مسجلة في النظام بعد. أضف أصنافك الأولى للبدء بالبيع.',
                      'No items registered yet. Add your first items to start selling.'
                    )}
                  </p>
                  <button
                    type="button"
                    onClick={() => navigateTo('ERPINV')}
                    className="px-3 py-1.5 bg-blue-700 hover:bg-blue-800 text-white rounded-lg text-xs font-semibold"
                  >
                    {t('إضافة أصناف (ERPINV)', 'Add Items (ERPINV)')}
                  </button>
                </div>
              ) : (
                touchItems.map((item) => {
                  const u = item.units[0];
                  const price = u.prices[currentMachine?.priceLevelId || 1] ?? u.prices[1] ?? 0;
                  const isKg = isKilogramUnit(u, item);
                  const totalStock = round3(
                    Object.values(item.stockByWarehouse || {}).reduce((s, v) => s + v, 0)
                  );
                  const inCartQty = round3(
                    rawLines
                      .filter((l) => l.itemId === item.id)
                      .reduce((s, l) => s + l.qty, 0)
                  );
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => requestAddItem(item, u.unitId)}
                      className={`group relative aspect-square rounded-xl overflow-hidden text-start transition-all ${
                        inCartQty > 0
                          ? 'ring-2 ring-blue-600 shadow-sm'
                          : 'border border-slate-200 hover:ring-2 hover:ring-blue-400'
                      }`}
                    >
                      {item.imageUrl ? (
                        <img
                          src={item.imageUrl}
                          alt={isAr ? item.nameAr : item.nameEn}
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                        />
                      ) : (
                        <div className="w-full h-full bg-gradient-to-br from-blue-50 via-slate-100 to-indigo-100 flex items-center justify-center pb-6">
                          <span className="text-xl font-bold text-blue-700/80 select-none">
                            {(isAr ? item.nameAr : item.nameEn).trim().slice(0, 2) || '📦'}
                          </span>
                        </div>
                      )}

                      {/* Top-start Stock Pill */}
                      <span className="absolute top-1.5 start-1.5 px-1.5 py-0.5 rounded-md bg-slate-900/75 text-white text-[9.5px] font-mono-num font-semibold flex items-center gap-0.5">
                        {isKg && <Scale className="w-2.5 h-2.5 text-emerald-300" />}
                        <span>{totalStock <= 0 ? t('نافد', 'Out') : totalStock}</span>
                      </span>

                      {/* Top-end Samsung Gallery Selection Count Badge */}
                      {inCartQty > 0 && (
                        <span className="absolute top-1.5 end-1.5 min-w-[20px] h-5 px-1.5 rounded-full bg-blue-600 text-white border border-white text-[10px] font-mono-num font-bold flex items-center justify-center shadow">
                          {inCartQty}
                        </span>
                      )}

                      {/* Bottom Dark Scrim Overlay */}
                      <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-slate-950/90 via-slate-900/60 to-transparent pt-5 pb-1.5 px-2">
                        <div className="text-[11px] font-bold text-white truncate">
                          {isAr ? item.nameAr : item.nameEn}
                        </div>
                        <div className="text-[10px] font-mono-num font-bold text-blue-200">
                          {price} {currencyCode}
                        </div>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        )}
      </div>

      {/* Search / Extra Keyboard / Weighted Modal */}
      {searchModalMode && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-3xl max-h-[85vh] flex flex-col overflow-hidden shadow-lg">
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
              <h3 className="font-display font-bold text-sm text-slate-900">
                {searchModalMode === 'extra_kb'
                  ? t('لوحة المفاتيح الإضافية (Ctrl+K)', 'Extra Keyboard (Ctrl+K)')
                  : searchModalMode === 'weighted'
                  ? t('البحث عن الأصناف الموزنة (Ctrl+W)', 'Weighted Items (Ctrl+W)')
                  : searchModalMode === 'length'
                  ? t('البحث عن أصناف الأطوال (Ctrl+E)', 'Length Items (Ctrl+E)')
                  : t('البحث عن الأصناف (F9)', 'Item Search (F9)')}
              </h3>
              <button
                type="button"
                aria-label={t('إغلاق', 'Close')}
                onClick={() => {
                  setSearchModalMode(null);
                  setSearchQuery('');
                }}
                className="p-1 text-slate-500 hover:text-slate-900"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {searchModalMode === 'extra_kb' ? (
              <div className="p-4 overflow-y-auto space-y-4">
                {db.extraKeyboardGroups.map((grp) => (
                  <div key={grp.groupId} className="space-y-2">
                    <h4 className="text-xs font-bold text-slate-700 border-b border-slate-100 pb-1">
                      {isAr ? grp.groupNameAr : grp.groupNameEn}
                    </h4>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                      {grp.itemIds.map((iid) => {
                        const item = db.items.find((i) => i.id === iid);
                        if (!item) return null;
                        return (
                          <button
                            key={iid}
                            type="button"
                            onClick={() => {
                              setSearchModalMode(null);
                              requestAddItem(item, item.units[0].unitId);
                            }}
                            className="p-3 border border-slate-200 hover:border-blue-600 rounded-lg text-start"
                          >
                            <div className="text-xs font-semibold text-slate-900">
                              {isAr ? item.nameAr : item.nameEn}
                            </div>
                            <div className="text-[11px] font-mono-num text-slate-500 mt-1">
                              {item.id} · {item.units[0].prices[1]}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <>
                <div className="p-3 border-b border-slate-100">
                  <input
                    type="text"
                    autoFocus
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={t('اكتب رقم الصنف أو الاسم أو الباركود...', 'Type code, name, or barcode...')}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div className="overflow-y-auto flex-1">
                  <table className="w-full text-xs">
                    <thead className="bg-slate-50 border-b border-slate-200">
                      <tr>
                        <th className="py-2 px-3 text-start">{t('رقم الصنف', 'ID')}</th>
                        <th className="py-2 px-3 text-start">{t('الاسم', 'Name')}</th>
                        <th className="py-2 px-3 text-start">{t('الوحدة', 'Unit')}</th>
                        <th className="py-2 px-3 text-end">{t('المتوفر', 'Stock')}</th>
                        <th className="py-2 px-3 text-end">{t('السعر', 'Price')}</th>
                        <th className="py-2 px-3 text-center">{t('إضافة', 'Add')}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredModalItems.map((item) =>
                        item.units.map((u) => (
                          <tr key={`${item.id}-${u.unitId}`} className="hover:bg-slate-50">
                            <td className="py-2 px-3 font-mono-num">{item.id}</td>
                            <td className="py-2 px-3 font-medium">
                              {isAr ? item.nameAr : item.nameEn}
                            </td>
                            <td className="py-2 px-3">{isAr ? u.unitNameAr : u.unitNameEn}</td>
                            <td className="py-2 px-3 text-end font-mono-num">
                              {item.stockByWarehouse[currentMachine?.defaultWarehouseId || '1'] || 0}
                            </td>
                            <td className="py-2 px-3 text-end font-mono-num font-bold">
                              {u.prices[currentMachine?.priceLevelId || 1] ?? u.prices[1]}
                            </td>
                            <td className="py-2 px-3 text-center">
                              <button
                                type="button"
                                onClick={() => {
                                  setSearchModalMode(null);
                                  setSearchQuery('');
                                  requestAddItem(item, u.unitId);
                                }}
                                className="px-2.5 py-1 bg-blue-700 text-white rounded text-xs"
                              >
                                {t('موافق', 'Select')}
                              </button>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* Delete Item Confirmation Dialog (F3) */}
      {deleteDialogLine && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-sm p-5 space-y-4">
            <h3 className="font-display font-bold text-sm text-slate-900">
              {t('حذف صنف (Delete Item)', 'Delete Item')}
            </h3>
            <div className="text-xs space-y-2 text-slate-700">
              <div>
                {t('الصنف:', 'Item:')}{' '}
                <span className="font-semibold">{deleteDialogLine.itemNameAr}</span>
              </div>
              <div>
                {t('الباركود:', 'Barcode:')}{' '}
                <span className="font-mono-num">{deleteDialogLine.barcode}</span>
              </div>
              {db.variables.showQtyInDeleteDialog && (
                <div>
                  <label className="block text-xs font-semibold mb-1">
                    {t('الكمية المراد حذفها:', 'Quantity to delete:')}
                  </label>
                  <input
                    type="number"
                    min={0.001}
                    max={deleteDialogLine.qty}
                    step="0.001"
                    value={deleteQtyInput}
                    onChange={(e) => setDeleteQtyInput(Number(e.target.value))}
                    className="w-full px-3 py-1.5 border border-slate-300 rounded font-mono-num"
                  />
                </div>
              )}
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteDialogLine(null)}
                className="px-4 py-2 text-xs border border-slate-300 rounded-lg"
              >
                {t('لا', 'Cancel')}
              </button>
              <button
                type="button"
                onClick={confirmDeleteLine}
                className="px-4 py-2 text-xs bg-red-700 text-white font-semibold rounded-lg"
              >
                {t('نعم - حذف', 'Yes - Delete')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Edit Qty / Weight Modal (F8) */}
      {editQtyLine && (() => {
        const itemObj = db.items.find((i) => i.id === editQtyLine.itemId);
        const isKg = isKilogramUnit(editQtyLine, itemObj);
        return (
          <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
            <div className={`bg-white border border-slate-200 rounded-xl w-full ${isKg ? 'max-w-md' : 'max-w-xs'} p-5 space-y-4 shadow-xl`}>
              <div className="flex items-center justify-between">
                <h3 className="font-display font-bold text-sm text-slate-900 flex items-center gap-1.5">
                  {isKg && <Scale className="w-4 h-4 text-emerald-700" />}
                  <span>
                    {isKg
                      ? t('تعديل الوزن (كيلو + جرام)', 'Edit Weight (KG + Grams)')
                      : t('تعديل الكمية (F8)', 'Edit Quantity (F8)')}
                  </span>
                </h3>
                <button
                  type="button"
                  onClick={() => setEditQtyLine(null)}
                  aria-label={t('إغلاق', 'Close')}
                  className="text-slate-400 hover:text-slate-700"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {isKg ? (
                <div className="space-y-3 text-xs">
                  <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg flex justify-between items-center">
                    <span className="font-semibold text-slate-900">
                      {isAr ? editQtyLine.itemNameAr : editQtyLine.itemNameEn}
                    </span>
                    <span className="font-mono-num text-blue-700 font-bold">
                      {editQtyLine.unitPrice.toFixed(2)} / {t('كجم', 'KG')}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="edit-kg-input" className="block font-semibold text-slate-600 mb-1">
                        {t('الكيلو (كجم)', 'Kilograms (KG)')}
                      </label>
                      <input
                        id="edit-kg-input"
                        type="number"
                        min={0}
                        step={1}
                        value={editQtyKg}
                        onChange={(e) => {
                          const nextKg = Math.max(0, Math.floor(Number(e.target.value) || 0));
                          setEditQtyKg(nextKg);
                          setEditQtyValue(kgAndGramsToDecimal(nextKg, editQtyGrams));
                        }}
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-num text-sm"
                      />
                    </div>
                    <div>
                      <label htmlFor="edit-gram-input" className="block font-semibold text-slate-600 mb-1">
                        {t('الجرام (جم)', 'Grams (g)')}
                      </label>
                      <input
                        id="edit-gram-input"
                        type="number"
                        min={0}
                        step={1}
                        value={editQtyGrams}
                        onChange={(e) => {
                          const nextG = Math.max(0, Math.floor(Number(e.target.value) || 0));
                          setEditQtyGrams(nextG);
                          setEditQtyValue(kgAndGramsToDecimal(editQtyKg, nextG));
                        }}
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-num text-sm"
                      />
                    </div>
                  </div>

                  <div>
                    <span className="block text-[11px] font-medium text-slate-500 mb-1.5">
                      {t('أوزان سريعة:', 'Quick Presets:')}
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {[
                        { kg: 0, g: 100, label: t('100 جم', '100g') },
                        { kg: 0, g: 250, label: t('ربع كيلو (250 جم)', '250g') },
                        { kg: 0, g: 500, label: t('نصف كيلو (500 جم)', '500g') },
                        { kg: 0, g: 750, label: t('750 جم', '750g') },
                        { kg: 1, g: 0, label: t('1 كجم', '1 kg') },
                        { kg: 1, g: 100, label: t('1 كجم + 100 جم', '1.1 kg') },
                      ].map((p) => (
                        <button
                          key={p.label}
                          type="button"
                          onClick={() => {
                            setEditQtyKg(p.kg);
                            setEditQtyGrams(p.g);
                            setEditQtyValue(kgAndGramsToDecimal(p.kg, p.g));
                          }}
                          className="px-2.5 py-1 bg-slate-100 hover:bg-emerald-100 hover:text-emerald-900 rounded border border-slate-200 font-medium"
                        >
                          {p.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label htmlFor="edit-decimal-kg-input" className="block font-semibold text-slate-600 mb-1">
                      {t('صافي الوزن بالكيلو (مباشر)', 'Exact Decimal Weight (KG)')}
                    </label>
                    <input
                      id="edit-decimal-kg-input"
                      type="number"
                      autoFocus
                      min={0.001}
                      step="0.001"
                      value={editQtyValue}
                      onChange={(e) => {
                        const v = Math.max(0, Number(e.target.value));
                        const split = decimalToKgAndGrams(v);
                        setEditQtyValue(v);
                        setEditQtyKg(split.kg);
                        setEditQtyGrams(split.grams);
                      }}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-num text-sm font-bold"
                    />
                  </div>

                  <div className="p-2.5 bg-emerald-50 border border-emerald-200 rounded-lg flex items-center justify-between">
                    <span className="text-emerald-900 font-medium">{formatWeightLabel(editQtyValue, isAr)}</span>
                    <span className="font-mono-num font-bold text-emerald-900">
                      {round2(editQtyValue * editQtyLine.unitPrice).toFixed(2)} {activeCurrency?.symbol}
                    </span>
                  </div>
                </div>
              ) : (
                <input
                  type="number"
                  autoFocus
                  min={0.001}
                  step="any"
                  value={editQtyValue}
                  onChange={(e) => setEditQtyValue(Number(e.target.value))}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-num text-sm"
                />
              )}

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditQtyLine(null)}
                  className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
                >
                  {t('إلغاء', 'Cancel')}
                </button>
                <button
                  type="button"
                  onClick={confirmEditQty}
                  className="px-4 py-1.5 text-xs bg-blue-700 text-white rounded-lg font-semibold"
                >
                  {t('حفظ', 'Apply')}
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Weight Entry Modal when Adding Kilogram/Weighted Item */}
      {weightPrompt && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form
            onSubmit={confirmWeightPrompt}
            className="bg-white border border-slate-200 rounded-xl w-full max-w-md p-5 space-y-4 shadow-xl"
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-2.5">
              <div className="flex items-center gap-2">
                <Scale className="w-4 h-4 text-emerald-700" />
                <h3 className="font-display font-bold text-sm text-slate-900">
                  {t('تحديد الوزن بالكيلو والجرام', 'Specify Weight (KG & Grams)')}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setWeightPrompt(null)}
                aria-label={t('إغلاق', 'Close')}
                className="text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg flex items-center justify-between text-xs">
              <div>
                <div className="font-bold text-slate-900">
                  {isAr ? weightPrompt.item.nameAr : weightPrompt.item.nameEn}
                </div>
                <div className="text-[11px] text-slate-500 font-mono-num">{weightPrompt.item.id}</div>
              </div>
              <div className="text-end font-mono-num">
                <div className="font-bold text-blue-700">
                  {weightPrompt.unitPrice.toFixed(2)} {activeCurrency?.symbol}
                </div>
                <div className="text-[11px] text-slate-500">{t('سعر الكيلو', 'Price / KG')}</div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <label htmlFor="weight-kg-input" className="block font-semibold text-slate-700 mb-1">
                  {t('الكيلو (كجم)', 'Kilograms (KG)')}
                </label>
                <input
                  id="weight-kg-input"
                  type="number"
                  min={0}
                  step={1}
                  value={promptKg}
                  onChange={(e) => {
                    const nextKg = Math.max(0, Math.floor(Number(e.target.value) || 0));
                    setPromptKg(nextKg);
                    setPromptDecimalKg(kgAndGramsToDecimal(nextKg, promptGrams));
                  }}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-num text-sm font-bold"
                />
              </div>
              <div>
                <label htmlFor="weight-gram-input" className="block font-semibold text-slate-700 mb-1">
                  {t('الجرام (جم)', 'Grams (g)')}
                </label>
                <input
                  id="weight-gram-input"
                  type="number"
                  autoFocus
                  min={0}
                  step={1}
                  value={promptGrams}
                  onChange={(e) => {
                    const nextG = Math.max(0, Math.floor(Number(e.target.value) || 0));
                    setPromptGrams(nextG);
                    setPromptDecimalKg(kgAndGramsToDecimal(promptKg, nextG));
                  }}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-num text-sm font-bold"
                />
              </div>
            </div>

            <div className="text-xs">
              <span className="block text-[11px] font-medium text-slate-500 mb-1.5">
                {t('اختيار سريع للأوزان الشائعة:', 'Quick Weight Presets:')}
              </span>
              <div className="flex flex-wrap gap-1.5">
                {[
                  { kg: 0, g: 100, label: t('100 جم', '100g') },
                  { kg: 0, g: 250, label: t('ربع كيلو (250 جم)', '250g') },
                  { kg: 0, g: 500, label: t('نصف كيلو (500 جم)', '500g') },
                  { kg: 0, g: 750, label: t('750 جم', '750g') },
                  { kg: 1, g: 0, label: t('1 كجم', '1 kg') },
                  { kg: 1, g: 100, label: t('1 كجم + 100 جم', '1.1 kg') },
                  { kg: 1, g: 500, label: t('1.5 كجم', '1.5 kg') },
                ].map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => {
                      setPromptKg(preset.kg);
                      setPromptGrams(preset.g);
                      setPromptDecimalKg(kgAndGramsToDecimal(preset.kg, preset.g));
                    }}
                    className="px-2.5 py-1 bg-slate-100 hover:bg-emerald-100 hover:text-emerald-900 rounded border border-slate-200 font-medium"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="text-xs">
              <label htmlFor="weight-decimal-input" className="block font-semibold text-slate-700 mb-1">
                {t('أو أدخل الوزن عشرياً بالكيلو (مثلاً 0.100 أو 1.100)', 'Or Decimal KG (e.g. 0.100 or 1.100)')}
              </label>
              <input
                id="weight-decimal-input"
                type="number"
                min={0.001}
                step="0.001"
                value={promptDecimalKg}
                onChange={(e) => {
                  const val = Math.max(0, Number(e.target.value));
                  const split = decimalToKgAndGrams(val);
                  setPromptDecimalKg(val);
                  setPromptKg(split.kg);
                  setPromptGrams(split.grams);
                }}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-num text-sm"
              />
            </div>

            <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg flex items-center justify-between text-xs">
              <div>
                <div className="font-bold text-emerald-900">{formatWeightLabel(promptDecimalKg, isAr)}</div>
                <div className="font-mono-num text-[11px] text-emerald-700">
                  {round3(promptDecimalKg).toFixed(3)} {t('كجم', 'KG')}
                </div>
              </div>
              <div className="text-end">
                <div className="text-[11px] text-emerald-700">{t('قيمة السطر قبل الضريبة', 'Line Gross')}</div>
                <div className="font-mono-num font-bold text-base text-emerald-900">
                  {round2(promptDecimalKg * weightPrompt.unitPrice).toFixed(2)} {activeCurrency?.symbol}
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setWeightPrompt(null)}
                className="px-4 py-2 text-xs border border-slate-300 rounded-lg"
              >
                {t('إلغاء', 'Cancel')}
              </button>
              <button
                type="submit"
                className="px-5 py-2 text-xs bg-emerald-700 hover:bg-emerald-800 text-white rounded-lg font-semibold"
              >
                {t('إضافة للفاتورة', 'Add to Invoice')}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Edit Price Modal (Ctrl+P) */}
      {editPriceLine && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-xs p-5 space-y-4">
            <h3 className="font-display font-bold text-sm text-slate-900">
              {t('تعديل سعر الصنف (Ctrl+P)', 'Edit Unit Price')}
            </h3>
            <input
              type="number"
              autoFocus
              min={0}
              step="any"
              value={editPriceValue}
              onChange={(e) => setEditPriceValue(Number(e.target.value))}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-num text-sm"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditPriceLine(null)}
                className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
              >
                {t('إلغاء', 'Cancel')}
              </button>
              <button
                type="button"
                onClick={confirmEditPrice}
                className="px-4 py-1.5 text-xs bg-blue-700 text-white rounded-lg font-semibold"
              >
                {t('تطبيق', 'Apply')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Regular Payment Modal (التدفيع العادي) */}
      {paymentModal === 'regular' && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleRegularPaymentSubmit}
            className="bg-white border border-slate-200 rounded-xl w-full max-w-md p-6 space-y-4 shadow-lg"
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h3 className="font-display font-bold text-base text-slate-900">
                {t('التدفيع العادي (Payment Details)', 'Regular Payment')}
              </h3>
              <button
                type="button"
                onClick={() => setPaymentModal(null)}
                className="text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 text-sm">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  {t('نموذج الطباعة', 'Print Template')}
                </label>
                <select
                  value={regPrintTemplate}
                  onChange={(e) => setRegPrintTemplate(e.target.value as 'thermal' | 'a4')}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs"
                >
                  <option value="thermal">{t('1 - نموذج مصغر (حراري 80mm)', '1 - Thermal Receipt')}</option>
                  <option value="a4">{t('2 - النموذج الرسمي (A4)', '2 - Official A4')}</option>
                </select>
              </div>

              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg flex justify-between items-center">
                <span className="text-xs font-semibold text-slate-600">
                  {t('المبلغ المطلوب', 'Amount Due')}
                </span>
                <span className="font-mono-num font-bold text-lg text-slate-900">
                  {totals.netTotal.toFixed(2)} {activeCurrency?.symbol}
                </span>
              </div>

              <div>
                <label htmlFor="reg-cash" className="block text-xs font-semibold text-slate-700 mb-1">
                  {t('مبلغ النقدية', 'Cash Amount')}
                </label>
                <input
                  id="reg-cash"
                  type="number"
                  step="any"
                  min={0}
                  value={regCashPaid}
                  onChange={(e) => setRegCashPaid(Number(e.target.value))}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-num text-sm"
                />
              </div>

              <div>
                <label htmlFor="reg-card" className="block text-xs font-semibold text-slate-700 mb-1">
                  {t('مبلغ الشبكة (الفيزا الافتراضية)', 'Card / Visa Amount')}
                </label>
                <input
                  id="reg-card"
                  type="number"
                  step="any"
                  min={0}
                  value={regCardPaid}
                  onChange={(e) => setRegCardPaid(Number(e.target.value))}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-num text-sm"
                />
              </div>

              <div className="p-3 bg-blue-50 border border-blue-100 rounded-lg flex justify-between items-center">
                <span className="text-xs font-semibold text-blue-900">
                  {t('المبلغ المتبقي للعميل', 'Change to Customer')}
                </span>
                <span className="font-mono-num font-bold text-lg text-blue-800">
                  {round2(regCashPaid + regCardPaid - totals.netTotal).toFixed(2)}
                </span>
              </div>
            </div>

            <div className="flex flex-wrap justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setPaymentModal(null)}
                className="px-3.5 py-2 text-xs border border-slate-300 rounded-lg"
              >
                {t('إلغاء', 'Cancel')}
              </button>
              <button
                type="button"
                onClick={() => submitRegularPayment(false)}
                className="px-4 py-2 text-xs bg-slate-100 hover:bg-slate-200 text-slate-800 font-semibold rounded-lg"
              >
                {t('حفظ فقط', 'Save Only')}
              </button>
              <button
                type="submit"
                className="px-5 py-2 text-xs bg-emerald-700 hover:bg-emerald-800 text-white font-semibold rounded-lg flex items-center gap-1.5"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>{t('حفظ وطباعة الفاتورة', 'Save & Print Invoice')}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Multi-Tender Payment Modal (التدفيع المتعدد - PDF p. 78-83) */}
      {paymentModal === 'multi' && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleMultiPaymentSubmit}
            className="bg-white border border-slate-200 rounded-xl w-full max-w-4xl max-h-[92vh] overflow-y-auto p-5 space-y-4 shadow-xl"
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h3 className="font-display font-bold text-base text-slate-900">
                {t('التدفيع المتعدد (Multi-Tender Payment)', 'Multi-Tender Payment')}
              </h3>
              <button
                type="button"
                onClick={() => setPaymentModal(null)}
                className="text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              {/* Left Summary Column */}
              <div className="lg:col-span-4 bg-slate-50 border border-slate-200 rounded-lg p-4 space-y-3 text-xs">
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">
                    {t('طريقة الدفع', 'Payment Method')}
                  </label>
                  <select
                    value={multiMethod}
                    onChange={(e) => setMultiMethod(e.target.value as typeof multiMethod)}
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-md bg-white font-semibold"
                  >
                    <option value="cash">{t('1 - نقد', '1 - Cash')}</option>
                    <option value="credit">{t('2 - آجل', '2 - Credit')}</option>
                    <option value="card">{t('3 - شبكة / بطاقة ائتمان', '3 - Card')}</option>
                    <option value="mixed">{t('4 - متعدد (عملات / كوبون / نقاطي / استبدال)', '4 - Mixed / Points / Coupon')}</option>
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-slate-600 mb-1">
                    {t('نموذج الطباعة', 'Print Template')}
                  </label>
                  <select
                    value={regPrintTemplate}
                    onChange={(e) => setRegPrintTemplate(e.target.value as 'thermal' | 'a4')}
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-md bg-white"
                  >
                    <option value="thermal">{t('1 - نموذج مصغر', '1 - Thermal')}</option>
                    <option value="a4">{t('2 - النموذج الرسمي A4', '2 - Official A4')}</option>
                  </select>
                </div>

                <div className="border-t border-slate-200 pt-3 space-y-2">
                  <div className="flex justify-between">
                    <span className="text-slate-500">{t('الإجمالي', 'Gross')}</span>
                    <span className="font-mono-num font-semibold">{totals.grossTotal.toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">{t('صافي الخصم', 'Discount')}</span>
                    <span className="font-mono-num text-red-700">{totals.totalDiscount.toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">{t('المبلغ المطلوب', 'Net Due')}</span>
                    <span className="font-mono-num font-bold text-slate-900">{totals.netTotal.toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">{t('استبدال نقاطي', 'Loyalty Redeemed')}</span>
                    <span className="font-mono-num text-emerald-700">{multiPointsAmount.toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">{t('مبلغ الكوبون', 'Coupon')}</span>
                    <span className="font-mono-num text-emerald-700">{couponAppliedAmt.toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">{t('مبلغ المردود (استبدال)', 'Return Exchange')}</span>
                    <span className="font-mono-num text-emerald-700">{returnAppliedAmt.toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between border-t border-slate-200 pt-2">
                    <span className="font-bold text-slate-800">{t('إجمالي المسدد', 'Total Paid')}</span>
                    <span className="font-mono-num font-bold text-blue-700">{multiTotalSettled.toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="font-bold text-slate-800">{t('المتبقي للعميل', 'Change')}</span>
                    <span className="font-mono-num font-bold text-emerald-700">
                      {round2(multiTotalSettled - totals.netTotal).toFixed(2)}
                    </span>
                  </div>
                </div>
              </div>

              {/* Right Details Column */}
              <div className="lg:col-span-8 space-y-4 text-xs">
                {/* Customer & Loyalty & Discount Card */}
                <div className="border border-slate-200 rounded-lg p-3 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-800">
                      {t('بيانات العميل وبرنامج نقاطي وبطاقة الخصم', 'Customer, Loyalty & Discount Card')}
                    </span>
                    {db.variables.allowAddCashCustomerFromInvoice && (
                      <button
                        type="button"
                        onClick={() => setQuickAddCustModal(true)}
                        className="text-blue-700 hover:underline flex items-center gap-1 font-medium"
                      >
                        <UserPlus className="w-3.5 h-3.5" />
                        <span>{t('إضافة عميل نقدي سريع', 'Quick Add Cash Customer')}</span>
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[11px] text-slate-500 mb-1">
                        {t('اختر العميل (رقم الجوال أو الرقم)', 'Select Customer')}
                      </label>
                      <select
                        value={selectedCustomer?.id || ''}
                        onChange={(e) => {
                          const c = db.customers.find((x) => x.id === e.target.value) || null;
                          setSelectedCustomer(c);
                          if (c?.discountCardNo) setDiscountCardInput(c.discountCardNo);
                        }}
                        className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                      >
                        <option value="">{t('-- عميل نقدي عام --', '-- Walk-in Cash Customer --')}</option>
                        {db.customers
                          .filter((c) => (multiMethod === 'credit' ? c.customerType === 'credit' : true))
                          .map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.id} - {c.nameAr} ({c.customerType === 'credit' ? t('آجل', 'Credit') : t('نقدي', 'Cash')})
                            </option>
                          ))}
                      </select>
                    </div>

                    {db.variables.useDiscountCards && (
                      <div>
                        <label className="block text-[11px] text-slate-500 mb-1">
                          {t('رقم بطاقة الخصم', 'Discount Card No')}
                        </label>
                        <input
                          type="text"
                          value={discountCardInput}
                          onChange={(e) => setDiscountCardInput(e.target.value)}
                          placeholder={t('مثال: 21', 'e.g. 21')}
                          className="w-full px-2.5 py-1.5 border border-slate-300 rounded font-mono-num"
                        />
                      </div>
                    )}
                  </div>

                  {multiMethod === 'credit' && db.variables.requireCustomerPinOnCredit && (
                    <div>
                      <label className="block text-[11px] font-semibold text-red-700 mb-1">
                        {t('الرقم السري للعميل الآجل (مطلوب)', 'Customer Credit PIN (Required)')}
                      </label>
                      <input
                        type="password"
                        value={customerCreditPin}
                        onChange={(e) => setCustomerCreditPin(e.target.value)}
                        placeholder="4321"
                        className="w-full sm:w-48 px-2.5 py-1.5 border border-red-300 rounded font-mono-num"
                      />
                    </div>
                  )}

                  {selectedCustomer && db.variables.useLoyaltyPoints && (
                    <div className="p-2.5 bg-blue-50/60 border border-blue-100 rounded flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="font-semibold text-slate-800">
                          {t('رصيد النقاط الحالي:', 'Points Balance:')}{' '}
                          <span className="font-mono-num text-blue-700">{selectedCustomer.loyaltyPointsBalance}</span>
                        </span>
                        <span className="text-slate-500 mx-2">|</span>
                        <span>
                          {t('قيمة الاستبدال المتاحة:', 'Redeemable Value:')}{' '}
                          <span className="font-mono-num font-bold text-emerald-700">
                            {multiLoyaltySummary.redeemableAmount.toFixed(2)}
                          </span>
                        </span>
                      </div>
                      <label className="flex items-center gap-1.5 font-semibold cursor-pointer">
                        <input
                          type="checkbox"
                          disabled={multiLoyaltySummary.redeemableAmount <= 0}
                          checked={usePointsRedeem}
                          onChange={(e) => setUsePointsRedeem(e.target.checked)}
                        />
                        <span>{t('استبدال برصيد النقاط', 'Redeem Loyalty Points')}</span>
                      </label>
                    </div>
                  )}
                </div>

                {/* Credit Card / Bank Terminal Section */}
                {multiMethod !== 'credit' && (
                  <div className="border border-slate-200 rounded-lg p-3 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-slate-800">
                        {t('بطائق الائتمان (الشبكة)', 'Credit Cards / Bank POS')}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          const defaultCard = db.creditCardTypes[0];
                          if (!defaultCard) return;
                          const rem = Math.max(0, round2(totals.netTotal - multiTotalSettled));
                          setCardSplits((prev) => [
                            ...prev,
                            {
                              cardTypeId: defaultCard.id,
                              cardName: defaultCard.nameAr,
                              cardNumber: '',
                              amount: rem,
                              commissionAmount: round2((rem * defaultCard.commissionRatePct) / 100),
                              commissionBorneBy: defaultCard.commissionBorneBy,
                              refNo: '',
                            },
                          ]);
                        }}
                        className="px-2.5 py-1 bg-slate-100 hover:bg-slate-200 rounded text-xs font-medium"
                      >
                        + {t('إضافة دفع شبكة', 'Add Card Split')}
                      </button>
                    </div>
                    {cardSplits.map((cs, idx) => (
                      <div key={idx} className="grid grid-cols-2 sm:grid-cols-5 gap-2 items-center">
                        <select
                          value={cs.cardTypeId}
                          onChange={(e) => {
                            const cfg = db.creditCardTypes.find((c) => c.id === e.target.value);
                            if (!cfg) return;
                            setCardSplits((prev) =>
                              prev.map((row, i) =>
                                i === idx
                                  ? {
                                      ...row,
                                      cardTypeId: cfg.id,
                                      cardName: cfg.nameAr,
                                      commissionBorneBy: cfg.commissionBorneBy,
                                      commissionAmount: round2((row.amount * cfg.commissionRatePct) / 100),
                                    }
                                  : row
                              )
                            );
                          }}
                          className="px-2 py-1 border border-slate-300 rounded bg-white"
                        >
                          {db.creditCardTypes.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.nameAr}
                            </option>
                          ))}
                        </select>
                        <input
                          type="text"
                          placeholder={t('رقم البطاقة', 'Card No')}
                          value={cs.cardNumber}
                          onChange={(e) =>
                            setCardSplits((prev) =>
                              prev.map((row, i) => (i === idx ? { ...row, cardNumber: e.target.value } : row))
                            )
                          }
                          className="px-2 py-1 border border-slate-300 rounded font-mono-num"
                        />
                        <input
                          type="number"
                          step="any"
                          min={0}
                          placeholder={t('المبلغ', 'Amount')}
                          value={cs.amount}
                          onChange={(e) => {
                            const amt = Number(e.target.value);
                            const cfg = db.creditCardTypes.find((c) => c.id === cs.cardTypeId);
                            setCardSplits((prev) =>
                              prev.map((row, i) =>
                                i === idx
                                  ? {
                                      ...row,
                                      amount: amt,
                                      commissionAmount: round2((amt * (cfg?.commissionRatePct || 0)) / 100),
                                    }
                                  : row
                              )
                            );
                          }}
                          className="px-2 py-1 border border-slate-300 rounded font-mono-num"
                        />
                        <input
                          type="text"
                          placeholder={t('رقم المرجع', 'Ref No')}
                          value={cs.refNo}
                          onChange={(e) =>
                            setCardSplits((prev) =>
                              prev.map((row, i) => (i === idx ? { ...row, refNo: e.target.value } : row))
                            )
                          }
                          className="px-2 py-1 border border-slate-300 rounded font-mono-num"
                        />
                        <button
                          type="button"
                          onClick={() => setCardSplits((prev) => prev.filter((_, i) => i !== idx))}
                          className="text-red-600 text-xs hover:underline"
                        >
                          {t('إزالة', 'Remove')}
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                {/* Multi-Currency Cash, Coupon & Return Exchange */}
                {multiMethod !== 'credit' && (
                  <div className="border border-slate-200 rounded-lg p-3 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-slate-800">
                        {t('الدفع النقدي بعدة عملات / الكوبونات / الاستبدال بمردود', 'Multi-Currency Cash, Coupons & Exchange')}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          const nextCurr = db.currencies.find(
                            (c) => !currencySplits.some((s) => s.currencyCode === c.code)
                          );
                          if (!nextCurr) return;
                          const remInv = Math.max(0, round2(totals.netTotal - multiTotalSettled));
                          const amtInCurr = round2(remInv / nextCurr.posExchangeRate);
                          setCurrencySplits((prev) => [
                            ...prev,
                            {
                              currencyCode: nextCurr.code,
                              exchangeRate: nextCurr.posExchangeRate,
                              amountInCurrency: db.variables.autoFillPaymentByCurrency ? amtInCurr : 0,
                              amountInInvoiceCurrency: db.variables.autoFillPaymentByCurrency ? remInv : 0,
                            },
                          ]);
                        }}
                        className="px-2.5 py-1 bg-slate-100 hover:bg-slate-200 rounded text-xs font-medium"
                      >
                        + {t('إضافة عملة دفع', 'Add Currency')}
                      </button>
                    </div>

                    {currencySplits.map((cs, idx) => (
                      <div key={idx} className="grid grid-cols-4 gap-2 items-center">
                        <select
                          value={cs.currencyCode}
                          onChange={(e) => {
                            const curr = db.currencies.find((c) => c.code === e.target.value);
                            if (!curr) return;
                            setCurrencySplits((prev) =>
                              prev.map((row, i) =>
                                i === idx
                                  ? {
                                      ...row,
                                      currencyCode: curr.code,
                                      exchangeRate: curr.posExchangeRate,
                                      amountInInvoiceCurrency: round2(row.amountInCurrency * curr.posExchangeRate),
                                    }
                                  : row
                              )
                            );
                          }}
                          className="px-2 py-1 border border-slate-300 rounded bg-white"
                        >
                          {db.currencies.map((c) => (
                            <option key={c.code} value={c.code}>
                              {c.code} ({c.posExchangeRate})
                            </option>
                          ))}
                        </select>
                        <input
                          type="number"
                          step="any"
                          min={0}
                          value={cs.amountInCurrency}
                          onChange={(e) => {
                            const val = Number(e.target.value);
                            setCurrencySplits((prev) =>
                              prev.map((row, i) =>
                                i === idx
                                  ? {
                                      ...row,
                                      amountInCurrency: val,
                                      amountInInvoiceCurrency: round2(val * row.exchangeRate),
                                    }
                                  : row
                              )
                            );
                          }}
                          className="px-2 py-1 border border-slate-300 rounded font-mono-num"
                        />
                        <div className="font-mono-num text-slate-600">
                          = {cs.amountInInvoiceCurrency.toFixed(2)} {currencyCode}
                        </div>
                        <button
                          type="button"
                          onClick={() => setCurrencySplits((prev) => prev.filter((_, i) => i !== idx))}
                          className="text-red-600 hover:underline text-end"
                        >
                          {t('حذف', 'Remove')}
                        </button>
                      </div>
                    ))}

                    {db.variables.usePrepaidCardsAndCoupons && (
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2 border-t border-slate-100">
                        <input
                          type="text"
                          value={couponCodeInput}
                          onChange={(e) => setCouponCodeInput(e.target.value)}
                          placeholder={t('رقم الكوبون (مثلاً CPN-1001)', 'Coupon No')}
                          className="px-2.5 py-1.5 border border-slate-300 rounded font-mono-num"
                        />
                        <input
                          type="password"
                          value={couponPasswordInput}
                          onChange={(e) => setCouponPasswordInput(e.target.value)}
                          placeholder={t('كلمة سر الكوبون (إن وجدت)', 'Coupon Password')}
                          className="px-2.5 py-1.5 border border-slate-300 rounded"
                        />
                        <button
                          type="button"
                          onClick={handleApplyCoupon}
                          className="px-3 py-1.5 bg-slate-800 text-white rounded font-medium"
                        >
                          {t('تطبيق الكوبون', 'Apply Coupon')}
                        </button>
                      </div>
                    )}

                    {db.variables.returnCashHandling !== 'on_return_save' && (
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2 border-t border-slate-100">
                        <input
                          type="text"
                          value={returnNoInput}
                          onChange={(e) => setReturnNoInput(e.target.value)}
                          placeholder={t('رقم فاتورة المردود (للاستبدال)', 'Return Voucher No')}
                          className="sm:col-span-2 px-2.5 py-1.5 border border-slate-300 rounded font-mono-num"
                        />
                        <button
                          type="button"
                          onClick={handleApplyReturnVoucher}
                          className="px-3 py-1.5 bg-rose-700 text-white rounded font-medium"
                        >
                          {t('تسديد بالمردود (استبدال)', 'Apply Exchange')}
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>

            <div className="flex flex-wrap justify-end gap-2 pt-2 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setPaymentModal(null)}
                className="px-4 py-2 text-xs border border-slate-300 rounded-lg"
              >
                {t('رجوع', 'Back')}
              </button>
              <button
                type="button"
                onClick={() => submitMultiPayment(false)}
                className="px-4 py-2 text-xs bg-slate-100 hover:bg-slate-200 text-slate-800 font-semibold rounded-lg"
              >
                {t('حفظ فقط', 'Save Only')}
              </button>
              <button
                type="submit"
                className="px-6 py-2 text-xs bg-blue-700 hover:bg-blue-800 text-white font-semibold rounded-lg flex items-center gap-1.5"
              >
                <Printer className="w-4 h-4" />
                <span>{t('حفظ وطباعة الفاتورة', 'Save & Print Invoice')}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Quick Add Cash Customer Modal */}
      {quickAddCustModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-sm p-5 space-y-3">
            <h4 className="font-display font-bold text-sm text-slate-900">
              {t('إضافة عميل نقدي سريع', 'Quick Add Cash Customer')}
            </h4>
            <input
              type="text"
              value={quickCustMobile}
              onChange={(e) => setQuickCustMobile(e.target.value)}
              placeholder={t('رقم الجوال (يعمل كرقم العميل)', 'Mobile Number')}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg font-mono-num"
            />
            <input
              type="text"
              value={quickCustName}
              onChange={(e) => setQuickCustName(e.target.value)}
              placeholder={t('اسم العميل', 'Customer Name')}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setQuickAddCustModal(false)}
                className="px-3 py-1.5 text-xs border border-slate-300 rounded"
              >
                {t('إلغاء', 'Cancel')}
              </button>
              <button
                type="button"
                onClick={() => {
                  if (!quickCustMobile.trim() || !quickCustName.trim()) return;
                  const newCust: Customer = {
                    id: quickCustMobile.trim(),
                    mobile: quickCustMobile.trim(),
                    nameAr: quickCustName.trim(),
                    nameEn: quickCustName.trim(),
                    email: '',
                    groupId: db.customerGroups[0]?.id || '1',
                    branchId: session?.branchId || '1',
                    customerType: 'cash',
                    accountCode: db.intermediateAccounts.creditCustomerIntermediateAccount,
                    creditLimit: 0,
                    currentBalance: 0,
                    creditPin: '',
                    loyaltyProgramId: db.loyaltyPrograms[0]?.id || '',
                    loyaltyActivationDate: invoiceDate,
                    loyaltyPointsBalance: 0,
                    loyaltyTotalEarned: 0,
                    loyaltyTotalRedeemed: 0,
                    discountCardNo: '',
                    address: '',
                    idType: '',
                    idNumber: '',
                    idIssueDate: '',
                    idExpiryDate: '',
                    idIssuePlace: '',
                    isStopped: false,
                    extraFields: {},
                  };
                  void updateDb((prev) => ({
                    ...prev,
                    customers: [...prev.customers, newCust],
                  }));
                  setSelectedCustomer(newCust);
                  setQuickAddCustModal(false);
                  setQuickCustMobile('');
                  setQuickCustName('');
                }}
                className="px-4 py-1.5 text-xs bg-blue-700 text-white rounded font-semibold"
              >
                {t('حفظ واختيار', 'Save & Select')}
              </button>
            </div>
          </div>
        </div>
      )}

    </div>

    {/* Printable Receipt / Official A4 Modal */}
    {printPreviewInvoice && (
      <PrintableInvoiceModal
        invoice={printPreviewInvoice}
        autoPrint={printAutoTrigger}
        onClose={() => {
          setPrintPreviewInvoice(null);
          setPrintAutoTrigger(false);
        }}
      />
    )}
    </>
  );
};
