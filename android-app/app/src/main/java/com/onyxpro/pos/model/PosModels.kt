package com.onyxpro.pos.model

data class BrandingResponse(
    val ok: Boolean = false,
    val branding: StoreBranding? = null
)

data class StoreBranding(
    val accountingUnit: String = "001",
    val companyNameAr: String = "أونكس برو ERP",
    val companyNameEn: String = "Onyx Pro ERP",
    val companyLogoUrl: String = "",
    val companyTaglineAr: String = "",
    val companyTaglineEn: String = "",
    val companyTaxNumber: String = "",
    val companyPhone: String = "",
    val companyAddress: String = "",
    val defaultCurrencyCode: String = "YER",
    val branches: List<BranchDto> = emptyList(),
    val currencies: List<CurrencyDto> = emptyList()
)

data class BranchDto(
    val id: String = "1",
    val nameAr: String = "",
    val nameEn: String = ""
)

data class CurrencyDto(
    val code: String = "YER",
    val nameAr: String = "",
    val nameEn: String = "",
    val symbol: String = "ر.ي",
    val exchangeRate: Double = 1.0
)

data class LoginRequest(
    val accountingUnit: String,
    val userId: String,
    val password: String,
    val branchId: String
)

data class LoginResponse(
    val ok: Boolean = false,
    val token: String = "",
    val user: UserDto? = null,
    val branding: StoreBranding? = null,
    val capabilities: UserCapabilities? = null,
    val error: String? = null
)

data class UserCapabilities(
    val canEditBranding: Boolean = false,
    val canEditCustomers: Boolean = false,
    val canManageUsers: Boolean = false
)

data class UserDto(
    val id: String = "",
    val nameAr: String = "",
    val nameEn: String = "",
    val userType: String = "pos_only",
    val branchId: String = "1",
    val machineId: String = "1",
    val isActive: Boolean = true
)

data class BootstrapResponse(
    val ok: Boolean = false,
    val branding: StoreBranding? = null,
    val user: UserDto? = null,
    val capabilities: UserCapabilities? = null,
    val branch: BranchDto? = null,
    val summary: DashboardSummary? = null,
    val expenseAccounts: List<AccountDto> = emptyList(),
    val cashboxes: List<CashboxDto> = emptyList()
)

data class DashboardSummary(
    val itemsCount: Int = 0,
    val customersCount: Int = 0,
    val invoicesCount: Int = 0,
    val returnsCount: Int = 0,
    val reorderAlertCount: Int = 0,
    val outOfStockCount: Int = 0,
    val monthTotalSales: Double = 0.0,
    val monthTotalReturns: Double = 0.0,
    val monthNetRevenue: Double = 0.0,
    val monthExpenses: Double = 0.0,
    val monthNetProfit: Double = 0.0
)

data class ItemUnitDto(
    val unitId: String = "PCS",
    val unitNameAr: String = "حبة",
    val unitNameEn: String = "Piece",
    val factor: Double = 1.0,
    val barcode: String = "",
    val prices: Map<String, Double> = emptyMap()
)

data class ItemDto(
    val id: String = "",
    val nameAr: String = "",
    val nameEn: String = "",
    val cost: Double = 0.0,
    val vatRatePct: Double = 0.0,
    val isWeighted: Boolean = false,
    val reorderLevel: Double = 20.0,
    val totalStock: Double = 0.0,
    val stockStatus: String = "ok",
    val imageUrl: String = "",
    val units: List<ItemUnitDto> = emptyList()
)

data class ItemsResponse(
    val ok: Boolean = false,
    val items: List<ItemDto> = emptyList(),
    val alerts: InventoryAlertSummary? = null
)

data class ItemSingleResponse(
    val ok: Boolean = false,
    val item: ItemDto? = null,
    val error: String? = null
)

data class InventoryAlertSummary(
    val alertCount: Int = 0,
    val lowStockCount: Int = 0,
    val outOfStockCount: Int = 0,
    val totalStockValue: Double = 0.0
)

data class CreateItemRequest(
    val id: String?,
    val nameAr: String,
    val nameEn: String,
    val cost: Double,
    val retailPrice: Double,
    val unitNameAr: String,
    val factor: Double,
    val barcode: String?,
    val initialStock: Double,
    val reorderLevel: Double,
    val isWeighted: Boolean,
    val allowBelowCost: Boolean = false,
    val imageUrl: String = ""
)

data class UpdateItemRequest(
    val newCost: Double? = null,
    val newWarehouseStock: Double? = null,
    val newReorderLevel: Double? = null,
    val newRetailPrice: Double? = null,
    val newImageUrl: String? = null,
    val reason: String? = null
)

data class InvoiceLineDto(
    val lineId: String = "",
    val itemId: String = "",
    val itemNameAr: String = "",
    val itemNameEn: String = "",
    val unitId: String = "",
    val unitNameAr: String = "",
    val unitFactor: Double = 1.0,
    val qty: Double = 0.0,
    val freeQty: Double = 0.0,
    val unitPrice: Double = 0.0,
    val discountAmount: Double = 0.0,
    val vatAmount: Double = 0.0,
    val lineTotalNet: Double = 0.0
)

data class PaymentDetailsDto(
    val method: String = "cash",
    val customerId: String? = null,
    val customerName: String? = null,
    val customerMobile: String? = null,
    val totalPaid: Double = 0.0,
    val changeReturned: Double = 0.0
)

data class SalesInvoiceDto(
    val invoiceNo: String = "",
    val date: String = "",
    val time: String = "",
    val userName: String = "",
    val currencyCode: String = "YER",
    val totalQty: Double = 0.0,
    val grossTotal: Double = 0.0,
    val totalDiscount: Double = 0.0,
    val vatTotal: Double = 0.0,
    val netTotal: Double = 0.0,
    val status: String = "paid",
    val isPosted: Boolean = false,
    val printTemplate: String = "thermal",
    val creditSettledAmount: Double = 0.0,
    val lines: List<InvoiceLineDto> = emptyList(),
    val payment: PaymentDetailsDto? = null
)

data class InvoicesResponse(
    val ok: Boolean = false,
    val invoices: List<SalesInvoiceDto> = emptyList()
)

data class CreateInvoiceLineRequest(
    val itemId: String,
    val unitId: String,
    val qty: Double
)

data class CreateInvoiceRequest(
    val lines: List<CreateInvoiceLineRequest>,
    val paymentMethod: String,
    val customerId: String?,
    val invoiceDiscountPct: Double = 0.0,
    val notes: String = ""
)

data class CreateInvoiceResponse(
    val ok: Boolean = false,
    val invoice: SalesInvoiceDto? = null,
    val error: String? = null
)

data class SalesReturnDto(
    val returnNo: String = "",
    val date: String = "",
    val time: String = "",
    val userName: String = "",
    val originalInvoiceNo: String? = null,
    val currencyCode: String = "YER",
    val totalQty: Double = 0.0,
    val vatTotal: Double = 0.0,
    val netTotal: Double = 0.0,
    val paymentMethod: String = "cash",
    val customerName: String? = null,
    val lines: List<InvoiceLineDto> = emptyList()
)

data class ReturnsResponse(
    val ok: Boolean = false,
    val returns: List<SalesReturnDto> = emptyList()
)

data class CreateReturnRequest(
    val originalInvoiceNo: String?,
    val paymentMethod: String,
    val customerId: String?,
    val notes: String,
    val lines: List<CreateInvoiceLineRequest>
)

data class CreateReturnResponse(
    val ok: Boolean = false,
    val salesReturn: SalesReturnDto? = null,
    val error: String? = null
)

data class CustomerDto(
    val id: String = "",
    val mobile: String = "",
    val nameAr: String = "",
    val nameEn: String = "",
    val customerType: String = "cash",
    val creditLimit: Double = 0.0,
    val currentBalance: Double = 0.0,
    val loyaltyPointsBalance: Double = 0.0,
    val address: String = ""
)

data class CustomersResponse(
    val ok: Boolean = false,
    val customers: List<CustomerDto> = emptyList()
)

data class CustomerSingleResponse(
    val ok: Boolean = false,
    val customer: CustomerDto? = null,
    val error: String? = null
)

data class CustomerMutationRequest(
    val nameAr: String,
    val nameEn: String,
    val mobile: String,
    val customerType: String,
    val creditLimit: Double,
    val address: String
)

data class AccountDto(
    val code: String = "",
    val nameAr: String = "",
    val nameEn: String = "",
    val classification: String = "expense"
)

data class CashboxDto(
    val id: String = "",
    val nameAr: String = "",
    val nameEn: String = "",
    val accountCode: String = "",
    val isActive: Boolean = true
)

data class SourceAccountDto(
    val code: String = "",
    val nameAr: String = "",
    val nameEn: String = ""
)

data class ExpenseVoucherDto(
    val voucherNo: String = "",
    val date: String = "",
    val time: String = "",
    val expenseAccountCode: String = "",
    val expenseAccountName: String = "",
    val beneficiaryName: String? = null,
    val paymentMethod: String = "cash",
    val sourceAccountName: String = "",
    val currencyCode: String = "YER",
    val amountInCurrency: Double = 0.0,
    val amountInLocal: Double = 0.0,
    val description: String = ""
)

data class ExpensesResponse(
    val ok: Boolean = false,
    val vouchers: List<ExpenseVoucherDto> = emptyList(),
    val expenseAccounts: List<AccountDto> = emptyList(),
    val sourceAccounts: List<SourceAccountDto> = emptyList()
)

data class CreateExpenseRequest(
    val expenseAccountCode: String,
    val beneficiaryName: String,
    val paymentMethod: String,
    val sourceAccountCode: String,
    val currencyCode: String,
    val amount: Double,
    val description: String
)

data class CreateExpenseResponse(
    val ok: Boolean = false,
    val voucher: ExpenseVoucherDto? = null,
    val error: String? = null
)

data class RevenueMetricsDto(
    val invoiceCount: Int = 0,
    val returnCount: Int = 0,
    val expenseCount: Int = 0,
    val grossSales: Double = 0.0,
    val totalDiscounts: Double = 0.0,
    val vatTotal: Double = 0.0,
    val totalSales: Double = 0.0,
    val totalReturns: Double = 0.0,
    val netRevenueInclVat: Double = 0.0,
    val netRevenueExclVat: Double = 0.0,
    val cogsTotal: Double = 0.0,
    val grossProfit: Double = 0.0,
    val expensesTotal: Double = 0.0,
    val netProfit: Double = 0.0
)

data class TopItemStatDto(
    val itemId: String = "",
    val itemName: String = "",
    val qty: Double = 0.0,
    val revenue: Double = 0.0
)

data class RevenueReportResponse(
    val ok: Boolean = false,
    val fromDate: String = "",
    val toDate: String = "",
    val revenue: RevenueMetricsDto? = null,
    val topItems: List<TopItemStatDto> = emptyList()
)

data class UpdateBrandingRequest(
    val companyNameAr: String,
    val companyNameEn: String,
    val companyLogoUrl: String,
    val companyTaglineAr: String,
    val companyTaglineEn: String,
    val companyTaxNumber: String,
    val companyPhone: String,
    val companyAddress: String
)

data class UsersResponse(
    val ok: Boolean = false,
    val users: List<UserDto> = emptyList()
)

data class CreateUserRequest(
    val id: String?,
    val nameAr: String,
    val nameEn: String,
    val password: String,
    val roleTemplate: String,
    val branchId: String = "1"
)

data class CreateUserResponse(
    val ok: Boolean = false,
    val user: UserDto? = null,
    val error: String? = null
)

data class CreditReceiptDto(
    val receiptNo: String = "",
    val date: String = "",
    val time: String = "",
    val customerId: String = "",
    val customerName: String = "",
    val invoiceNo: String? = null,
    val paymentMethod: String = "cash",
    val amount: Double = 0.0,
    val currencyCode: String = "YER",
    val notes: String = "",
    val userName: String = ""
)

data class SettleCreditRequest(
    val customerId: String,
    val invoiceNo: String? = null,
    val amount: Double,
    val paymentMethod: String = "cash",
    val notes: String = ""
)

data class DailySalesPoint(
    val label: String,
    val sales: Double,
    val returns: Double,
    val net: Double
)

data class PaymentMixDto(
    val cashTotal: Double = 0.0,
    val creditTotal: Double = 0.0,
    val cardTotal: Double = 0.0
)

data class SalesChartData(
    val points: List<DailySalesPoint> = emptyList(),
    val topItems: List<TopItemStatDto> = emptyList(),
    val paymentMix: PaymentMixDto = PaymentMixDto()
)
