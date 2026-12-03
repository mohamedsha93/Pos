package com.onyxpro.pos.data

import android.content.ContentValues
import android.content.Context
import android.database.Cursor
import android.database.sqlite.SQLiteDatabase
import com.onyxpro.pos.model.*
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Date
import java.util.Locale
import kotlin.math.max
import kotlin.math.roundToLong

sealed class RepoResult<out T> {
    data class Success<T>(val data: T) : RepoResult<T>()
    data class Error(val message: String) : RepoResult<Nothing>()
}

class LocalPosRepository(context: Context) {
    private val dbHelper = PosSqliteHelper.getInstance(context)

    private fun round2(v: Double): Double = (v * 100.0).roundToLong() / 100.0
    private fun round3(v: Double): Double = (v * 1000.0).roundToLong() / 1000.0
    private fun Cursor.optString(idx: Int): String? = if (isNull(idx)) null else getString(idx)

    private fun todayDate(): String = SimpleDateFormat("yyyy-MM-dd", Locale.US).format(Date())
    private fun nowTime(): String = SimpleDateFormat("HH:mm:ss", Locale.US).format(Date())

    private fun nextSeq(db: SQLiteDatabase, key: String): Long {
        var current = 1L
        db.rawQuery("SELECT next_val FROM app_sequences WHERE seq_key = ?", arrayOf(key)).use { c ->
            if (c.moveToFirst()) current = c.getLong(0)
        }
        val cv = ContentValues().apply { put("next_val", current + 1) }
        val updated = db.update("app_sequences", cv, "seq_key = ?", arrayOf(key))
        if (updated == 0) {
            val ins = ContentValues().apply {
                put("seq_key", key)
                put("next_val", 2L)
            }
            db.insert("app_sequences", null, ins)
        }
        return current
    }

    fun getBranding(): StoreBranding {
        val db = dbHelper.readableDatabase
        val branches = mutableListOf<BranchDto>()
        db.rawQuery("SELECT id, name_ar, name_en FROM branches ORDER BY id", null).use { bc ->
            while (bc.moveToNext()) {
                branches.add(BranchDto(bc.getString(0), bc.getString(1), bc.getString(2)))
            }
        }
        db.rawQuery(
            """
            SELECT accounting_unit, company_name_ar, company_name_en, company_logo_url,
                   company_tagline_ar, company_tagline_en, company_tax_number,
                   company_phone, company_address, default_currency_code
            FROM store_settings WHERE id = 1
            """.trimIndent(),
            null
        ).use { c ->
            if (c.moveToFirst()) {
                return StoreBranding(
                    accountingUnit = c.getString(0),
                    companyNameAr = c.getString(1),
                    companyNameEn = c.getString(2),
                    companyLogoUrl = c.getString(3),
                    companyTaglineAr = c.getString(4),
                    companyTaglineEn = c.getString(5),
                    companyTaxNumber = c.getString(6),
                    companyPhone = c.getString(7),
                    companyAddress = c.getString(8),
                    defaultCurrencyCode = c.getString(9),
                    branches = branches
                )
            }
        }
        return StoreBranding(branches = branches)
    }

    fun login(unit: String, userId: String, password: String, branchId: String): RepoResult<LoginResponse> {
        val branding = getBranding()
        val cleanUnit = unit.trim()
        if (cleanUnit.isNotEmpty() && cleanUnit != branding.accountingUnit) {
            return RepoResult.Error("رقم الوحدة المحاسبية غير صحيح (الوحدة الحالية: ${branding.accountingUnit})")
        }
        val cleanId = userId.trim()
        if (cleanId.isEmpty() || password.isEmpty()) {
            return RepoResult.Error("يرجى إدخال رقم المستخدم وكلمة السر")
        }

        val db = dbHelper.readableDatabase
        db.rawQuery(
            """
            SELECT id, name_ar, name_en, password_salt, password_hash, user_type, branch_id, machine_id, is_active
            FROM users WHERE id = ?
            """.trimIndent(),
            arrayOf(cleanId)
        ).use { c ->
            if (!c.moveToFirst()) {
                return RepoResult.Error("رقم المستخدم أو كلمة السر غير صحيحة")
            }
            val isActive = c.getInt(8) == 1
            if (!isActive) {
                return RepoResult.Error("حساب المستخدم موقوف")
            }
            val salt = c.getString(3)
            val hash = c.getString(4)
            if (!PosSqliteHelper.verifyPassword(password, salt, hash)) {
                return RepoResult.Error("رقم المستخدم أو كلمة السر غير صحيحة")
            }
            val user = UserDto(
                id = c.getString(0),
                nameAr = c.getString(1),
                nameEn = c.getString(2),
                userType = c.getString(5),
                branchId = branchId.ifEmpty { c.getString(6) },
                machineId = c.getString(7),
                isActive = true
            )
            val isAdminOrGeneral = user.id == "1" || user.userType == "general"
            val caps = UserCapabilities(
                canEditBranding = isAdminOrGeneral,
                canEditCustomers = isAdminOrGeneral,
                canManageUsers = user.id == "1" || user.userType == "general"
            )
            return RepoResult.Success(
                LoginResponse(
                    ok = true,
                    token = "local-sqlite-${user.id}",
                    user = user,
                    branding = branding,
                    capabilities = caps
                )
            )
        }
    }

    fun getUserById(userId: String): UserDto? {
        val db = dbHelper.readableDatabase
        db.rawQuery(
            "SELECT id, name_ar, name_en, user_type, branch_id, machine_id, is_active FROM users WHERE id = ?",
            arrayOf(userId)
        ).use { c ->
            if (c.moveToFirst()) {
                return UserDto(
                    id = c.getString(0),
                    nameAr = c.getString(1),
                    nameEn = c.getString(2),
                    userType = c.getString(3),
                    branchId = c.getString(4),
                    machineId = c.getString(5),
                    isActive = c.getInt(6) == 1
                )
            }
        }
        return null
    }

    fun getDashboardSummary(): DashboardSummary {
        val db = dbHelper.readableDatabase
        val itemsCount = countRows(db, "items")
        val customersCount = countRows(db, "customers")
        val invoicesCount = countRows(db, "invoices")
        val returnsCount = countRows(db, "sales_returns")

        var alertsCount = 0
        var outCount = 0
        db.rawQuery("SELECT stock, reorder_level FROM items", null).use { c ->
            while (c.moveToNext()) {
                val stock = c.getDouble(0)
                val reorder = c.getDouble(1)
                if (stock <= 0.0) {
                    outCount++
                    alertsCount++
                } else if (stock <= reorder) {
                    alertsCount++
                }
            }
        }

        val rev = getRevenueReport("month")
        return DashboardSummary(
            itemsCount = itemsCount,
            customersCount = customersCount,
            invoicesCount = invoicesCount,
            returnsCount = returnsCount,
            reorderAlertCount = alertsCount,
            outOfStockCount = outCount,
            monthTotalSales = rev.totalSales,
            monthTotalReturns = rev.totalReturns,
            monthNetRevenue = rev.netRevenueInclVat,
            monthExpenses = rev.expensesTotal,
            monthNetProfit = rev.netProfit
        )
    }

    private fun countRows(db: SQLiteDatabase, table: String): Int {
        db.rawQuery("SELECT COUNT(*) FROM $table", null).use { c ->
            return if (c.moveToFirst()) c.getInt(0) else 0
        }
    }

    fun updateBranding(actor: UserDto?, req: UpdateBrandingRequest): RepoResult<StoreBranding> {
        if (actor == null || (actor.id != "1" && actor.userType != "general")) {
            return RepoResult.Error("تعديل اسم المؤسسة والشعار متاح لمسؤول النظام فقط")
        }
        val nameAr = req.companyNameAr.trim()
        if (nameAr.isEmpty()) {
            return RepoResult.Error("يرجى إدخال اسم المؤسسة أو المتجر")
        }
        val logo = req.companyLogoUrl.trim()
        if (logo.isNotEmpty() && !logo.startsWith("data:image/")) {
            return RepoResult.Error("صيغة الشعار غير صالحة")
        }
        val db = dbHelper.writableDatabase
        val cv = ContentValues().apply {
            put("company_name_ar", nameAr)
            put("company_name_en", req.companyNameEn.trim().ifEmpty { nameAr })
            put("company_logo_url", logo)
            put("company_tagline_ar", req.companyTaglineAr.trim())
            put("company_tagline_en", req.companyTaglineEn.trim().ifEmpty { req.companyTaglineAr.trim() })
            put("company_tax_number", req.companyTaxNumber.trim())
            put("company_phone", req.companyPhone.trim())
            put("company_address", req.companyAddress.trim())
        }
        db.update("store_settings", cv, "id = 1", null)
        return RepoResult.Success(getBranding())
    }

    fun getItems(query: String? = null): ItemsResponse {
        val db = dbHelper.readableDatabase
        val cleanQ = query?.trim().orEmpty()
        val sql = if (cleanQ.isEmpty()) {
            "SELECT id, name_ar, name_en, cost, retail_price, unit_id, unit_name_ar, unit_name_en, factor, barcode, stock, reorder_level, is_weighted, vat_rate_pct, image_url FROM items ORDER BY created_at DESC"
        } else {
            "SELECT id, name_ar, name_en, cost, retail_price, unit_id, unit_name_ar, unit_name_en, factor, barcode, stock, reorder_level, is_weighted, vat_rate_pct, image_url FROM items WHERE LOWER(id) LIKE ? OR LOWER(name_ar) LIKE ? OR LOWER(barcode) LIKE ? ORDER BY created_at DESC"
        }
        val args = if (cleanQ.isEmpty()) null else {
            val pat = "%${cleanQ.lowercase(Locale.US)}%"
            arrayOf(pat, pat, pat)
        }

        val list = mutableListOf<ItemDto>()
        var lowCount = 0
        var outCount = 0
        var stockValue = 0.0

        db.rawQuery(sql, args).use { c ->
            while (c.moveToNext()) {
                val stock = round3(c.getDouble(10))
                val reorder = round3(c.getDouble(11))
                val cost = round2(c.getDouble(3))
                val retail = round2(c.getDouble(4))
                val status = when {
                    stock <= 0.0 -> { outCount++; "out" }
                    stock <= reorder -> { lowCount++; "reorder" }
                    else -> "ok"
                }
                stockValue = round2(stockValue + max(0.0, stock) * cost)
                val unit = ItemUnitDto(
                    unitId = c.getString(5),
                    unitNameAr = c.getString(6),
                    unitNameEn = c.getString(7),
                    factor = c.getDouble(8),
                    barcode = c.getString(9),
                    prices = mapOf("1" to retail, "2" to round2(retail * 0.95), "3" to round2(retail * 0.92))
                )
                list.add(
                    ItemDto(
                        id = c.getString(0),
                        nameAr = c.getString(1),
                        nameEn = c.getString(2),
                        cost = cost,
                        vatRatePct = c.getDouble(13),
                        isWeighted = c.getInt(12) == 1,
                        reorderLevel = reorder,
                        totalStock = stock,
                        stockStatus = status,
                        imageUrl = c.optString(14).orEmpty(),
                        units = listOf(unit)
                    )
                )
            }
        }
        return ItemsResponse(
            ok = true,
            items = list,
            alerts = InventoryAlertSummary(
                alertCount = lowCount + outCount,
                lowStockCount = lowCount,
                outOfStockCount = outCount,
                totalStockValue = stockValue
            )
        )
    }

    fun createItem(req: CreateItemRequest): RepoResult<ItemDto> {
        val nameAr = req.nameAr.trim()
        if (nameAr.isEmpty()) return RepoResult.Error("يرجى إدخال اسم الصنف بالعربي")
        val cost = round2(max(0.0, req.cost))
        val factor = max(0.001, req.factor)
        val retail = round2(req.retailPrice)
        if (retail <= 0.0) {
            return RepoResult.Error("يرجى إدخال سعر البيع (التجزئة) أكبر من صفر")
        }
        val unitCost = round2(cost * factor)
        if (unitCost > 0.0 && retail < unitCost && !req.allowBelowCost) {
            return RepoResult.Error(
                "تنبيه: سعر التجزئة ($retail) أقل من تكلفة الوحدة ($unitCost)! يرجى رفع سعر البيع أو تأكيد البيع بأقل من التكلفة."
            )
        }

        val db = dbHelper.writableDatabase
        db.beginTransaction()
        try {
            val seq = nextSeq(db, "item")
            val itemId = req.id?.trim()?.ifEmpty { null } ?: "001-${seq.toString().padStart(4, '0')}"
            db.rawQuery("SELECT id FROM items WHERE id = ?", arrayOf(itemId)).use { chk ->
                if (chk.moveToFirst()) return RepoResult.Error("رقم الصنف ($itemId) موجود مسبقاً")
            }
            val unitId = if (req.isWeighted) "KG" else "PCS"
            val unitNameAr = req.unitNameAr.trim().ifEmpty { if (req.isWeighted) "كيلو جرام" else "حبة" }
            val unitNameEn = if (req.isWeighted) "Kilogram" else "Piece"
            val barcode = req.barcode?.trim()?.ifEmpty { null } ?: "628100${seq.toString().padStart(5, '0')}"
            val stock = round3(max(0.0, req.initialStock))
            val reorder = round3(max(0.0, req.reorderLevel))

            val cleanImg = req.imageUrl.trim().let { if (it.startsWith("data:image/")) it else "" }
            val cv = ContentValues().apply {
                put("id", itemId)
                put("name_ar", nameAr)
                put("name_en", req.nameEn.trim().ifEmpty { nameAr })
                put("cost", cost)
                put("retail_price", retail)
                put("unit_id", unitId)
                put("unit_name_ar", unitNameAr)
                put("unit_name_en", unitNameEn)
                put("factor", factor)
                put("barcode", barcode)
                put("stock", stock)
                put("reorder_level", reorder)
                put("is_weighted", if (req.isWeighted) 1 else 0)
                put("vat_rate_pct", 0.0)
                put("image_url", cleanImg)
                put("created_at", "${todayDate()} ${nowTime()}")
            }
            db.insertOrThrow("items", null, cv)
            db.setTransactionSuccessful()
            val created = getItems(itemId).items.first { it.id == itemId }
            return RepoResult.Success(created)
        } finally {
            db.endTransaction()
        }
    }

    fun updateItem(itemId: String, req: UpdateItemRequest): RepoResult<ItemDto> {
        val db = dbHelper.writableDatabase
        val cv = ContentValues()
        req.newCost?.let { cv.put("cost", round2(max(0.0, it))) }
        req.newRetailPrice?.let { if (it > 0) cv.put("retail_price", round2(it)) }
        req.newWarehouseStock?.let { cv.put("stock", round3(max(0.0, it))) }
        req.newReorderLevel?.let { cv.put("reorder_level", round3(max(0.0, it))) }
        req.newImageUrl?.let { img ->
            val trimmed = img.trim()
            if (trimmed.isEmpty() || trimmed.startsWith("data:image/")) {
                cv.put("image_url", trimmed)
            }
        }
        if (cv.size() > 0) {
            val rows = db.update("items", cv, "id = ?", arrayOf(itemId))
            if (rows == 0) return RepoResult.Error("الصنف غير موجود")
        }
        val updated = getItems(itemId).items.find { it.id == itemId }
            ?: return RepoResult.Error("الصنف غير موجود")
        return RepoResult.Success(updated)
    }

    fun createInvoice(actor: UserDto?, req: CreateInvoiceRequest): RepoResult<SalesInvoiceDto> {
        if (actor == null) return RepoResult.Error("يرجى تسجيل الدخول أولاً")
        if (req.lines.isEmpty()) return RepoResult.Error("أضف صنفاً واحداً على الأقل")
        val branding = getBranding()
        val db = dbHelper.writableDatabase
        db.beginTransaction()
        try {
            var customerName: String? = null
            var customerMobile: String? = null
            if (req.paymentMethod == "credit") {
                val cid = req.customerId ?: return RepoResult.Error("يجب تحديد عميل للفاتورة الآجلة")
                db.rawQuery("SELECT name_ar, mobile FROM customers WHERE id = ?", arrayOf(cid)).use { cc ->
                    if (!cc.moveToFirst()) return RepoResult.Error("العميل المحدد غير موجود")
                    customerName = cc.getString(0)
                    customerMobile = cc.getString(1)
                }
            } else if (!req.customerId.isNullOrBlank()) {
                db.rawQuery("SELECT name_ar, mobile FROM customers WHERE id = ?", arrayOf(req.customerId)).use { cc ->
                    if (cc.moveToFirst()) {
                        customerName = cc.getString(0)
                        customerMobile = cc.getString(1)
                    }
                }
            }

            val seq = nextSeq(db, "invoice")
            val invoiceNo = "261001${actor.id}${seq.toString().padStart(5, '0')}"
            val date = todayDate()
            val time = nowTime()

            var totalQty = 0.0
            var grossTotal = 0.0
            var vatTotal = 0.0
            val savedLines = mutableListOf<InvoiceLineDto>()

            req.lines.forEachIndexed { idx, lineReq ->
                val qty = round3(lineReq.qty)
                if (qty <= 0.0) return RepoResult.Error("الكمية يجب أن تكون أكبر من صفر")

                var itemNameAr = ""
                var itemNameEn = ""
                var unitId = ""
                var unitNameAr = ""
                var factor = 1.0
                var retail = 0.0
                var cost = 0.0
                var vatRate = 0.0
                var currStock = 0.0

                db.rawQuery(
                    "SELECT name_ar, name_en, unit_id, unit_name_ar, factor, retail_price, cost, vat_rate_pct, stock FROM items WHERE id = ?",
                    arrayOf(lineReq.itemId)
                ).use { ic ->
                    if (!ic.moveToFirst()) return RepoResult.Error("الصنف (${lineReq.itemId}) غير موجود")
                    itemNameAr = ic.getString(0)
                    itemNameEn = ic.getString(1)
                    unitId = ic.getString(2)
                    unitNameAr = ic.getString(3)
                    factor = ic.getDouble(4)
                    retail = ic.getDouble(5)
                    cost = ic.getDouble(6)
                    vatRate = ic.getDouble(7)
                    currStock = ic.getDouble(8)
                }

                val lineGross = round2(qty * retail)
                val lineVat = round2(lineGross * vatRate / 100.0)
                val lineNet = round2(lineGross + lineVat)
                totalQty = round3(totalQty + qty)
                grossTotal = round2(grossTotal + lineGross)
                vatTotal = round2(vatTotal + lineVat)

                val lineId = "$invoiceNo-${idx + 1}"
                savedLines.add(
                    InvoiceLineDto(
                        lineId = lineId,
                        itemId = lineReq.itemId,
                        itemNameAr = itemNameAr,
                        itemNameEn = itemNameEn,
                        unitId = unitId,
                        unitNameAr = unitNameAr,
                        unitFactor = factor,
                        qty = qty,
                        unitPrice = retail,
                        vatAmount = lineVat,
                        lineTotalNet = lineNet
                    )
                )

                // Deduct inventory immediately in SQLite (3-decimal precision for weighted items)
                val nextStock = round3(currStock - qty * factor)
                val stkCv = ContentValues().apply { put("stock", nextStock) }
                db.update("items", stkCv, "id = ?", arrayOf(lineReq.itemId))

                // Keep insertion queued after header
                savedLines[idx] = savedLines[idx].copy(lineId = lineId)
            }

            val netTotal = round2(grossTotal + vatTotal)
            val hcv = ContentValues().apply {
                put("invoice_no", invoiceNo)
                put("date", date)
                put("time", time)
                put("user_id", actor.id)
                put("user_name", actor.nameAr)
                put("payment_method", req.paymentMethod)
                put("customer_id", req.customerId)
                put("customer_name", customerName)
                put("customer_mobile", customerMobile)
                put("currency_code", branding.defaultCurrencyCode)
                put("total_qty", totalQty)
                put("gross_total", grossTotal)
                put("total_discount", 0.0)
                put("vat_total", vatTotal)
                put("net_total", netTotal)
                put("notes", req.notes)
            }
            db.insertOrThrow("invoices", null, hcv)

            savedLines.forEachIndexed { idx, sl ->
                val itemCost = req.lines[idx].let { lr ->
                    var c = 0.0
                    db.rawQuery("SELECT cost FROM items WHERE id = ?", arrayOf(lr.itemId)).use { q ->
                        if (q.moveToFirst()) c = q.getDouble(0)
                    }
                    c
                }
                val lcv = ContentValues().apply {
                    put("line_id", sl.lineId)
                    put("invoice_no", invoiceNo)
                    put("item_id", sl.itemId)
                    put("item_name_ar", sl.itemNameAr)
                    put("item_name_en", sl.itemNameEn)
                    put("unit_id", sl.unitId)
                    put("unit_name_ar", sl.unitNameAr)
                    put("unit_factor", sl.unitFactor)
                    put("qty", sl.qty)
                    put("unit_price", sl.unitPrice)
                    put("cost_per_unit", itemCost)
                    put("vat_amount", sl.vatAmount)
                    put("line_total_net", sl.lineTotalNet)
                }
                db.insertOrThrow("invoice_lines", null, lcv)
            }

            if (req.paymentMethod == "credit" && !req.customerId.isNullOrBlank()) {
                db.execSQL(
                    "UPDATE customers SET current_balance = ROUND(current_balance + ?, 2) WHERE id = ?",
                    arrayOf(netTotal, req.customerId)
                )
            }

            db.setTransactionSuccessful()
            return RepoResult.Success(
                SalesInvoiceDto(
                    invoiceNo = invoiceNo,
                    date = date,
                    time = time,
                    userName = actor.nameAr,
                    currencyCode = branding.defaultCurrencyCode,
                    totalQty = totalQty,
                    grossTotal = grossTotal,
                    totalDiscount = 0.0,
                    vatTotal = vatTotal,
                    netTotal = netTotal,
                    lines = savedLines,
                    payment = PaymentDetailsDto(
                        method = req.paymentMethod,
                        customerId = req.customerId,
                        customerName = customerName,
                        customerMobile = customerMobile,
                        totalPaid = if (req.paymentMethod == "credit") 0.0 else netTotal
                    )
                )
            )
        } finally {
            db.endTransaction()
        }
    }

    fun getInvoices(query: String? = null): List<SalesInvoiceDto> {
        val db = dbHelper.readableDatabase
        val cleanQ = query?.trim().orEmpty()
        val sql = if (cleanQ.isEmpty()) {
            "SELECT invoice_no, date, time, user_name, payment_method, customer_id, customer_name, customer_mobile, currency_code, total_qty, gross_total, total_discount, vat_total, net_total, credit_settled_amount FROM invoices ORDER BY date DESC, time DESC"
        } else {
            "SELECT invoice_no, date, time, user_name, payment_method, customer_id, customer_name, customer_mobile, currency_code, total_qty, gross_total, total_discount, vat_total, net_total, credit_settled_amount FROM invoices WHERE LOWER(invoice_no) LIKE ? OR LOWER(COALESCE(customer_name, '')) LIKE ? ORDER BY date DESC, time DESC"
        }
        val args = if (cleanQ.isEmpty()) null else {
            val pat = "%${cleanQ.lowercase(Locale.US)}%"
            arrayOf(pat, pat)
        }
        val list = mutableListOf<SalesInvoiceDto>()
        db.rawQuery(sql, args).use { c ->
            while (c.moveToNext()) {
                val invNo = c.getString(0)
                val lines = mutableListOf<InvoiceLineDto>()
                db.rawQuery(
                    "SELECT line_id, item_id, item_name_ar, item_name_en, unit_id, unit_name_ar, unit_factor, qty, unit_price, vat_amount, line_total_net FROM invoice_lines WHERE invoice_no = ?",
                    arrayOf(invNo)
                ).use { lc ->
                    while (lc.moveToNext()) {
                        lines.add(
                            InvoiceLineDto(
                                lineId = lc.getString(0),
                                itemId = lc.getString(1),
                                itemNameAr = lc.getString(2),
                                itemNameEn = lc.getString(3),
                                unitId = lc.getString(4),
                                unitNameAr = lc.getString(5),
                                unitFactor = lc.getDouble(6),
                                qty = lc.getDouble(7),
                                unitPrice = lc.getDouble(8),
                                vatAmount = lc.getDouble(9),
                                lineTotalNet = lc.getDouble(10)
                            )
                        )
                    }
                }
                val method = c.getString(4)
                val netTotal = c.getDouble(13)
                val settled = c.getDouble(14)
                list.add(
                    SalesInvoiceDto(
                        invoiceNo = invNo,
                        date = c.getString(1),
                        time = c.getString(2),
                        userName = c.getString(3),
                        currencyCode = c.getString(8),
                        totalQty = c.getDouble(9),
                        grossTotal = c.getDouble(10),
                        totalDiscount = c.getDouble(11),
                        vatTotal = c.getDouble(12),
                        netTotal = netTotal,
                        creditSettledAmount = settled,
                        lines = lines,
                        payment = PaymentDetailsDto(
                            method = method,
                            customerId = c.optString(5),
                            customerName = c.optString(6),
                            customerMobile = c.optString(7),
                            totalPaid = if (method == "credit") settled else netTotal
                        )
                    )
                )
            }
        }
        return list
    }

    fun createReturn(actor: UserDto?, req: CreateReturnRequest): RepoResult<SalesReturnDto> {
        if (actor == null) return RepoResult.Error("يرجى تسجيل الدخول أولاً")
        if (req.lines.isEmpty()) return RepoResult.Error("يرجى تحديد أصناف المردود")
        val branding = getBranding()
        val db = dbHelper.writableDatabase
        db.beginTransaction()
        try {
            val seq = nextSeq(db, "return")
            val returnNo = "R-261001${actor.id}${seq.toString().padStart(5, '0')}"
            val date = todayDate()
            val time = nowTime()
            var totalQty = 0.0
            var vatTotal = 0.0
            var netTotal = 0.0
            val savedLines = mutableListOf<InvoiceLineDto>()

            req.lines.forEachIndexed { idx, lr ->
                val qty = round3(lr.qty)
                if (qty <= 0.0) return RepoResult.Error("الكمية المرتجعة يجب أن تكون أكبر من صفر")

                var itemNameAr = ""
                var itemNameEn = ""
                var unitId = ""
                var unitNameAr = ""
                var factor = 1.0
                var retail = 0.0
                var cost = 0.0
                var vatRate = 0.0
                var currStock = 0.0

                db.rawQuery(
                    "SELECT name_ar, name_en, unit_id, unit_name_ar, factor, retail_price, cost, vat_rate_pct, stock FROM items WHERE id = ?",
                    arrayOf(lr.itemId)
                ).use { ic ->
                    if (!ic.moveToFirst()) return RepoResult.Error("الصنف غير موجود")
                    itemNameAr = ic.getString(0)
                    itemNameEn = ic.getString(1)
                    unitId = ic.getString(2)
                    unitNameAr = ic.getString(3)
                    factor = ic.getDouble(4)
                    retail = ic.getDouble(5)
                    cost = ic.getDouble(6)
                    vatRate = ic.getDouble(7)
                    currStock = ic.getDouble(8)
                }

                val gross = round2(qty * retail)
                val vat = round2(gross * vatRate / 100.0)
                val net = round2(gross + vat)
                totalQty = round3(totalQty + qty)
                vatTotal = round2(vatTotal + vat)
                netTotal = round2(netTotal + net)

                savedLines.add(
                    InvoiceLineDto(
                        lineId = "$returnNo-${idx + 1}",
                        itemId = lr.itemId,
                        itemNameAr = itemNameAr,
                        itemNameEn = itemNameEn,
                        unitId = unitId,
                        unitNameAr = unitNameAr,
                        unitFactor = factor,
                        qty = qty,
                        unitPrice = retail,
                        vatAmount = vat,
                        lineTotalNet = net
                    )
                )

                val stkCv = ContentValues().apply { put("stock", round3(currStock + qty * factor)) }
                db.update("items", stkCv, "id = ?", arrayOf(lr.itemId))
            }

            val rcv = ContentValues().apply {
                put("return_no", returnNo)
                put("date", date)
                put("time", time)
                put("user_id", actor.id)
                put("user_name", actor.nameAr)
                put("original_invoice_no", req.originalInvoiceNo)
                put("payment_method", req.paymentMethod)
                put("customer_id", req.customerId)
                put("customer_name", null as String?)
                put("currency_code", branding.defaultCurrencyCode)
                put("total_qty", totalQty)
                put("vat_total", vatTotal)
                put("net_total", netTotal)
                put("notes", req.notes)
            }
            db.insertOrThrow("sales_returns", null, rcv)

            savedLines.forEachIndexed { idx, sl ->
                var cost = 0.0
                db.rawQuery("SELECT cost FROM items WHERE id = ?", arrayOf(sl.itemId)).use { q ->
                    if (q.moveToFirst()) cost = q.getDouble(0)
                }
                val lcv = ContentValues().apply {
                    put("line_id", sl.lineId)
                    put("return_no", returnNo)
                    put("item_id", sl.itemId)
                    put("item_name_ar", sl.itemNameAr)
                    put("item_name_en", sl.itemNameEn)
                    put("unit_id", sl.unitId)
                    put("unit_name_ar", sl.unitNameAr)
                    put("unit_factor", sl.unitFactor)
                    put("qty", sl.qty)
                    put("unit_price", sl.unitPrice)
                    put("cost_per_unit", cost)
                    put("vat_amount", sl.vatAmount)
                    put("line_total_net", sl.lineTotalNet)
                }
                db.insertOrThrow("sales_return_lines", null, lcv)
            }

            db.setTransactionSuccessful()
            return RepoResult.Success(
                SalesReturnDto(
                    returnNo = returnNo,
                    date = date,
                    time = time,
                    userName = actor.nameAr,
                    originalInvoiceNo = req.originalInvoiceNo,
                    currencyCode = branding.defaultCurrencyCode,
                    totalQty = totalQty,
                    vatTotal = vatTotal,
                    netTotal = netTotal,
                    paymentMethod = req.paymentMethod,
                    lines = savedLines
                )
            )
        } finally {
            db.endTransaction()
        }
    }

    fun getReturns(): List<SalesReturnDto> {
        val db = dbHelper.readableDatabase
        val list = mutableListOf<SalesReturnDto>()
        db.rawQuery(
            "SELECT return_no, date, time, user_name, original_invoice_no, currency_code, total_qty, vat_total, net_total, payment_method, customer_name FROM sales_returns ORDER BY date DESC, time DESC",
            null
        ).use { c ->
            while (c.moveToNext()) {
                val retNo = c.getString(0)
                val lines = mutableListOf<InvoiceLineDto>()
                db.rawQuery(
                    "SELECT line_id, item_id, item_name_ar, item_name_en, unit_id, unit_name_ar, unit_factor, qty, unit_price, vat_amount, line_total_net FROM sales_return_lines WHERE return_no = ?",
                    arrayOf(retNo)
                ).use { lc ->
                    while (lc.moveToNext()) {
                        lines.add(
                            InvoiceLineDto(
                                lineId = lc.getString(0),
                                itemId = lc.getString(1),
                                itemNameAr = lc.getString(2),
                                itemNameEn = lc.getString(3),
                                unitId = lc.getString(4),
                                unitNameAr = lc.getString(5),
                                unitFactor = lc.getDouble(6),
                                qty = lc.getDouble(7),
                                unitPrice = lc.getDouble(8),
                                vatAmount = lc.getDouble(9),
                                lineTotalNet = lc.getDouble(10)
                            )
                        )
                    }
                }
                list.add(
                    SalesReturnDto(
                        returnNo = retNo,
                        date = c.getString(1),
                        time = c.getString(2),
                        userName = c.getString(3),
                        originalInvoiceNo = c.optString(4),
                        currencyCode = c.getString(5),
                        totalQty = c.getDouble(6),
                        vatTotal = c.getDouble(7),
                        netTotal = c.getDouble(8),
                        paymentMethod = c.getString(9),
                        customerName = c.optString(10),
                        lines = lines
                    )
                )
            }
        }
        return list
    }

    fun getCustomers(): List<CustomerDto> {
        val db = dbHelper.readableDatabase
        val list = mutableListOf<CustomerDto>()
        db.rawQuery(
            "SELECT id, mobile, name_ar, name_en, customer_type, credit_limit, current_balance, loyalty_points, address FROM customers ORDER BY id",
            null
        ).use { c ->
            while (c.moveToNext()) {
                list.add(
                    CustomerDto(
                        id = c.getString(0),
                        mobile = c.getString(1),
                        nameAr = c.getString(2),
                        nameEn = c.getString(3),
                        customerType = c.getString(4),
                        creditLimit = c.getDouble(5),
                        currentBalance = c.getDouble(6),
                        loyaltyPointsBalance = c.getDouble(7),
                        address = c.getString(8)
                    )
                )
            }
        }
        return list
    }

    fun createCustomer(req: CustomerMutationRequest): RepoResult<CustomerDto> {
        val name = req.nameAr.trim()
        if (name.isEmpty()) return RepoResult.Error("يرجى إدخال اسم العميل")
        val mobile = req.mobile.trim()
        val db = dbHelper.writableDatabase
        if (mobile.isNotEmpty()) {
            db.rawQuery("SELECT id FROM customers WHERE mobile = ?", arrayOf(mobile)).use { c ->
                if (c.moveToFirst()) return RepoResult.Error("رقم الهاتف مسجل لعميل آخر")
            }
        }
        val id = nextSeq(db, "customer").toString()
        val cv = ContentValues().apply {
            put("id", id)
            put("name_ar", name)
            put("name_en", req.nameEn.trim().ifEmpty { name })
            put("mobile", mobile)
            put("customer_type", if (req.customerType == "credit") "credit" else "cash")
            put("credit_limit", round2(max(0.0, req.creditLimit)))
            put("current_balance", 0.0)
            put("loyalty_points", 0.0)
            put("address", req.address.trim())
        }
        db.insertOrThrow("customers", null, cv)
        return RepoResult.Success(getCustomers().first { it.id == id })
    }

    fun updateCustomer(actor: UserDto?, customerId: String, req: CustomerMutationRequest): RepoResult<CustomerDto> {
        if (actor == null || (actor.id != "1" && actor.userType != "general")) {
            return RepoResult.Error("تعديل بيانات العملاء متاح لمدير النظام فقط")
        }
        val name = req.nameAr.trim()
        if (name.isEmpty()) return RepoResult.Error("اسم العميل مطلوب")
        val mobile = req.mobile.trim()
        val db = dbHelper.writableDatabase
        if (mobile.isNotEmpty()) {
            db.rawQuery("SELECT id FROM customers WHERE mobile = ? AND id != ?", arrayOf(mobile, customerId)).use { c ->
                if (c.moveToFirst()) return RepoResult.Error("رقم الهاتف مسجل لعميل آخر")
            }
        }
        val cv = ContentValues().apply {
            put("name_ar", name)
            put("name_en", req.nameEn.trim().ifEmpty { name })
            put("mobile", mobile)
            put("customer_type", if (req.customerType == "credit") "credit" else "cash")
            put("credit_limit", round2(max(0.0, req.creditLimit)))
            put("address", req.address.trim())
        }
        val rows = db.update("customers", cv, "id = ?", arrayOf(customerId))
        if (rows == 0) return RepoResult.Error("العميل غير موجود")
        // Sync name on historical invoices
        val invCv = ContentValues().apply {
            put("customer_name", name)
            put("customer_mobile", mobile)
        }
        db.update("invoices", invCv, "customer_id = ?", arrayOf(customerId))
        return RepoResult.Success(getCustomers().first { it.id == customerId })
    }

    fun getCustomerUnpaidCreditInvoices(customerId: String): List<SalesInvoiceDto> {
        return getInvoices().filter {
            it.payment?.method == "credit" &&
                it.payment.customerId == customerId &&
                round2(it.netTotal - it.creditSettledAmount) > 0.0
        }.sortedWith(compareBy({ it.date }, { it.time }))
    }

    fun getCreditReceipts(customerId: String? = null): List<CreditReceiptDto> {
        val db = dbHelper.readableDatabase
        val sql = if (customerId.isNullOrBlank()) {
            "SELECT receipt_no, date, time, customer_id, customer_name, invoice_no, payment_method, amount, currency_code, notes, user_name FROM credit_receipts ORDER BY date DESC, time DESC"
        } else {
            "SELECT receipt_no, date, time, customer_id, customer_name, invoice_no, payment_method, amount, currency_code, notes, user_name FROM credit_receipts WHERE customer_id = ? ORDER BY date DESC, time DESC"
        }
        val args = if (customerId.isNullOrBlank()) null else arrayOf(customerId)
        val list = mutableListOf<CreditReceiptDto>()
        db.rawQuery(sql, args).use { c ->
            while (c.moveToNext()) {
                list.add(
                    CreditReceiptDto(
                        receiptNo = c.getString(0),
                        date = c.getString(1),
                        time = c.getString(2),
                        customerId = c.getString(3),
                        customerName = c.getString(4),
                        invoiceNo = c.optString(5),
                        paymentMethod = c.getString(6),
                        amount = c.getDouble(7),
                        currencyCode = c.getString(8),
                        notes = c.getString(9),
                        userName = c.getString(10)
                    )
                )
            }
        }
        return list
    }

    fun settleCustomerCredit(actor: UserDto?, req: SettleCreditRequest): RepoResult<CreditReceiptDto> {
        if (actor == null) return RepoResult.Error("يرجى تسجيل الدخول أولاً")
        val amount = round2(req.amount)
        if (amount <= 0.0) return RepoResult.Error("يرجى إدخال مبلغ سداد أكبر من صفر")

        val branding = getBranding()
        val db = dbHelper.writableDatabase
        db.beginTransaction()
        try {
            var customerName = ""
            var currentBalance = 0.0
            db.rawQuery(
                "SELECT name_ar, current_balance FROM customers WHERE id = ?",
                arrayOf(req.customerId)
            ).use { cc ->
                if (!cc.moveToFirst()) return RepoResult.Error("العميل غير موجود")
                customerName = cc.getString(0)
                currentBalance = round2(cc.getDouble(1))
            }

            if (currentBalance <= 0.0) {
                return RepoResult.Error("لا يوجد رصيد آجل مستحق على العميل ($customerName)")
            }

            if (!req.invoiceNo.isNullOrBlank()) {
                var netTotal = 0.0
                var settled = 0.0
                db.rawQuery(
                    "SELECT net_total, credit_settled_amount FROM invoices WHERE invoice_no = ? AND customer_id = ? AND payment_method = 'credit'",
                    arrayOf(req.invoiceNo, req.customerId)
                ).use { ic ->
                    if (!ic.moveToFirst()) return RepoResult.Error("الفاتورة الآجلة المحددة غير موجودة لهذا العميل")
                    netTotal = ic.getDouble(0)
                    settled = ic.getDouble(1)
                }
                val rem = round2(netTotal - settled)
                if (rem <= 0.0) return RepoResult.Error("تم تسديد هذه الفاتورة بالكامل مسبقاً")
                if (amount > rem + 0.01) {
                    return RepoResult.Error("المبلغ ($amount) أكبر من المتبقي على الفاتورة ($rem)")
                }
                db.execSQL(
                    "UPDATE invoices SET credit_settled_amount = ROUND(credit_settled_amount + ?, 2) WHERE invoice_no = ?",
                    arrayOf(amount, req.invoiceNo)
                )
            } else {
                if (amount > currentBalance + 0.01) {
                    return RepoResult.Error("المبلغ ($amount) أكبر من إجمالي رصيد العميل ($currentBalance)")
                }
                // Allocate FIFO across unpaid credit invoices of this customer
                var left = amount
                val targets = mutableListOf<Pair<String, Double>>()
                db.rawQuery(
                    "SELECT invoice_no, net_total, credit_settled_amount FROM invoices WHERE customer_id = ? AND payment_method = 'credit' AND ROUND(net_total - credit_settled_amount, 2) > 0 ORDER BY date ASC, time ASC",
                    arrayOf(req.customerId)
                ).use { lc ->
                    while (lc.moveToNext() && left > 0.001) {
                        val invNo = lc.getString(0)
                        val rem = round2(lc.getDouble(1) - lc.getDouble(2))
                        if (rem > 0.0) {
                            val alloc = round2(kotlin.math.min(left, rem))
                            targets.add(invNo to alloc)
                            left = round2(left - alloc)
                        }
                    }
                }
                for ((invNo, alloc) in targets) {
                    db.execSQL(
                        "UPDATE invoices SET credit_settled_amount = ROUND(credit_settled_amount + ?, 2) WHERE invoice_no = ?",
                        arrayOf(alloc, invNo)
                    )
                }
            }

            val nextBal = round2(max(0.0, currentBalance - amount))
            val custCv = ContentValues().apply { put("current_balance", nextBal) }
            db.update("customers", custCv, "id = ?", arrayOf(req.customerId))

            val seq = nextSeq(db, "credit_receipt")
            val receiptNo = "RCV-${seq.toString().padStart(5, '0')}"
            val date = todayDate()
            val time = nowTime()
            val method = if (req.paymentMethod == "bank" || req.paymentMethod == "card") "bank" else "cash"
            val notes = req.notes.trim().ifEmpty {
                if (!req.invoiceNo.isNullOrBlank()) "تسديد فاتورة آجلة #${req.invoiceNo}" else "سداد دفعة من الحساب الآجل"
            }

            val rcv = ContentValues().apply {
                put("receipt_no", receiptNo)
                put("date", date)
                put("time", time)
                put("customer_id", req.customerId)
                put("customer_name", customerName)
                put("invoice_no", req.invoiceNo)
                put("payment_method", method)
                put("amount", amount)
                put("currency_code", branding.defaultCurrencyCode)
                put("notes", notes)
                put("user_id", actor.id)
                put("user_name", actor.nameAr)
            }
            db.insertOrThrow("credit_receipts", null, rcv)
            db.setTransactionSuccessful()

            return RepoResult.Success(
                CreditReceiptDto(
                    receiptNo = receiptNo,
                    date = date,
                    time = time,
                    customerId = req.customerId,
                    customerName = customerName,
                    invoiceNo = req.invoiceNo,
                    paymentMethod = method,
                    amount = amount,
                    currencyCode = branding.defaultCurrencyCode,
                    notes = notes,
                    userName = actor.nameAr
                )
            )
        } finally {
            db.endTransaction()
        }
    }

    fun getExpenseAccounts(): List<AccountDto> = listOf(
        AccountDto("5211010001", "رواتب وأجور الموظفين", "Employee Salaries", "expense"),
        AccountDto("5211010002", "إيجارات المعارض والمخازن", "Rent Expense", "expense"),
        AccountDto("5211010003", "كهرباء ومياه واتصالات", "Utilities & Telecom", "expense"),
        AccountDto("5211010004", "مصروفات تشغيلية ونثرية أخرى", "Operating Expenses", "expense"),
        AccountDto("1161010001", "سلف الموظفين والكاشيرات", "Employee Advances", "asset")
    )

    fun getSourceAccounts(): List<SourceAccountDto> = listOf(
        SourceAccountDto("1111010000", "الصندوق الرئيسي", "Main Cashbox"),
        SourceAccountDto("1111010001", "صندوق الكاشير 1", "Cashier 1 Cashbox"),
        SourceAccountDto("1112010001", "الحساب البنكي", "Bank Account")
    )

    fun getExpenses(): List<ExpenseVoucherDto> {
        val db = dbHelper.readableDatabase
        val list = mutableListOf<ExpenseVoucherDto>()
        db.rawQuery(
            "SELECT voucher_no, date, time, expense_account_code, expense_account_name, beneficiary_name, payment_method, source_account_name, currency_code, amount, description FROM expense_vouchers ORDER BY date DESC, time DESC",
            null
        ).use { c ->
            while (c.moveToNext()) {
                val amt = c.getDouble(9)
                list.add(
                    ExpenseVoucherDto(
                        voucherNo = c.getString(0),
                        date = c.getString(1),
                        time = c.getString(2),
                        expenseAccountCode = c.getString(3),
                        expenseAccountName = c.getString(4),
                        beneficiaryName = c.getString(5),
                        paymentMethod = c.getString(6),
                        sourceAccountName = c.getString(7),
                        currencyCode = c.getString(8),
                        amountInCurrency = amt,
                        amountInLocal = amt,
                        description = c.getString(10)
                    )
                )
            }
        }
        return list
    }

    fun createExpense(actor: UserDto?, req: CreateExpenseRequest): RepoResult<ExpenseVoucherDto> {
        if (actor == null) return RepoResult.Error("يرجى تسجيل الدخول")
        if (req.amount <= 0.0) return RepoResult.Error("يرجى إدخال مبلغ أكبر من صفر")
        if (req.description.trim().isEmpty()) return RepoResult.Error("يرجى كتابة البيان")
        val acct = getExpenseAccounts().find { it.code == req.expenseAccountCode }
            ?: AccountDto(req.expenseAccountCode, "مصروف عام", "Expense", "expense")
        val src = getSourceAccounts().find { it.code == req.sourceAccountCode }
            ?: SourceAccountDto("1111010000", "الصندوق الرئيسي", "Main Cashbox")
        val branding = getBranding()
        val db = dbHelper.writableDatabase
        val seq = nextSeq(db, "voucher")
        val voucherNo = "PV-${seq.toString().padStart(5, '0')}"
        val date = todayDate()
        val time = nowTime()
        val amt = round2(req.amount)

        val cv = ContentValues().apply {
            put("voucher_no", voucherNo)
            put("date", date)
            put("time", time)
            put("expense_account_code", acct.code)
            put("expense_account_name", acct.nameAr)
            put("beneficiary_name", req.beneficiaryName.trim())
            put("payment_method", req.paymentMethod)
            put("source_account_code", src.code)
            put("source_account_name", src.nameAr)
            put("currency_code", branding.defaultCurrencyCode)
            put("amount", amt)
            put("description", req.description.trim())
            put("user_id", actor.id)
        }
        db.insertOrThrow("expense_vouchers", null, cv)
        return RepoResult.Success(
            ExpenseVoucherDto(
                voucherNo = voucherNo,
                date = date,
                time = time,
                expenseAccountCode = acct.code,
                expenseAccountName = acct.nameAr,
                beneficiaryName = req.beneficiaryName.trim(),
                paymentMethod = req.paymentMethod,
                sourceAccountName = src.nameAr,
                currencyCode = branding.defaultCurrencyCode,
                amountInCurrency = amt,
                amountInLocal = amt,
                description = req.description.trim()
            )
        )
    }

    fun getRevenueReport(period: String): RevenueMetricsDto {
        val db = dbHelper.readableDatabase
        val (fromDate, toDate) = periodBounds(period)
        var invCount = 0
        var grossSales = 0.0
        var totalDiscounts = 0.0
        var vatSales = 0.0
        var totalSales = 0.0

        db.rawQuery(
            "SELECT COUNT(*), COALESCE(SUM(gross_total),0), COALESCE(SUM(total_discount),0), COALESCE(SUM(vat_total),0), COALESCE(SUM(net_total),0) FROM invoices WHERE date >= ? AND date <= ?",
            arrayOf(fromDate, toDate)
        ).use { c ->
            if (c.moveToFirst()) {
                invCount = c.getInt(0)
                grossSales = round2(c.getDouble(1))
                totalDiscounts = round2(c.getDouble(2))
                vatSales = round2(c.getDouble(3))
                totalSales = round2(c.getDouble(4))
            }
        }

        var retCount = 0
        var vatRet = 0.0
        var totalReturns = 0.0
        db.rawQuery(
            "SELECT COUNT(*), COALESCE(SUM(vat_total),0), COALESCE(SUM(net_total),0) FROM sales_returns WHERE date >= ? AND date <= ?",
            arrayOf(fromDate, toDate)
        ).use { c ->
            if (c.moveToFirst()) {
                retCount = c.getInt(0)
                vatRet = round2(c.getDouble(1))
                totalReturns = round2(c.getDouble(2))
            }
        }

        var cogsSales = 0.0
        db.rawQuery(
            "SELECT COALESCE(SUM(il.cost_per_unit * il.qty * il.unit_factor),0) FROM invoice_lines il INNER JOIN invoices i ON il.invoice_no = i.invoice_no WHERE i.date >= ? AND i.date <= ?",
            arrayOf(fromDate, toDate)
        ).use { c ->
            if (c.moveToFirst()) cogsSales = c.getDouble(0)
        }
        var cogsRet = 0.0
        db.rawQuery(
            "SELECT COALESCE(SUM(rl.cost_per_unit * rl.qty * rl.unit_factor),0) FROM sales_return_lines rl INNER JOIN sales_returns r ON rl.return_no = r.return_no WHERE r.date >= ? AND r.date <= ?",
            arrayOf(fromDate, toDate)
        ).use { c ->
            if (c.moveToFirst()) cogsRet = c.getDouble(0)
        }
        val cogsTotal = round2(max(0.0, cogsSales - cogsRet))

        var expCount = 0
        var expensesTotal = 0.0
        db.rawQuery(
            "SELECT COUNT(*), COALESCE(SUM(amount),0) FROM expense_vouchers WHERE date >= ? AND date <= ?",
            arrayOf(fromDate, toDate)
        ).use { c ->
            if (c.moveToFirst()) {
                expCount = c.getInt(0)
                expensesTotal = round2(c.getDouble(1))
            }
        }

        val netVat = round2(vatSales - vatRet)
        val netRevIncl = round2(totalSales - totalReturns)
        val netRevExcl = round2(netRevIncl - netVat)
        val grossProfit = round2(netRevExcl - cogsTotal)
        val netProfit = round2(grossProfit - expensesTotal)

        return RevenueMetricsDto(
            invoiceCount = invCount,
            returnCount = retCount,
            expenseCount = expCount,
            grossSales = grossSales,
            totalDiscounts = totalDiscounts,
            vatTotal = netVat,
            totalSales = totalSales,
            totalReturns = totalReturns,
            netRevenueInclVat = netRevIncl,
            netRevenueExclVat = netRevExcl,
            cogsTotal = cogsTotal,
            grossProfit = grossProfit,
            expensesTotal = expensesTotal,
            netProfit = netProfit
        )
    }

    private fun periodBounds(period: String): Pair<String, String> {
        val fmt = SimpleDateFormat("yyyy-MM-dd", Locale.US)
        val cal = Calendar.getInstance()
        val end = fmt.format(cal.time)
        return when (period) {
            "today" -> end to end
            "week" -> {
                cal.add(Calendar.DAY_OF_MONTH, -6)
                fmt.format(cal.time) to end
            }
            "year" -> {
                val y = cal.get(Calendar.YEAR)
                "$y-01-01" to "$y-12-31"
            }
            else -> {
                cal.set(Calendar.DAY_OF_MONTH, 1)
                val start = fmt.format(cal.time)
                cal.set(Calendar.DAY_OF_MONTH, cal.getActualMaximum(Calendar.DAY_OF_MONTH))
                start to fmt.format(cal.time)
            }
        }
    }

    fun getSalesChartData(period: String): SalesChartData {
        val db = dbHelper.readableDatabase
        val (fromDate, toDate) = periodBounds(period)
        val byBucket = linkedMapOf<String, Pair<Double, Double>>() // bucket -> (sales, returns)
        val groupByMonth = period == "year"

        db.rawQuery(
            "SELECT date, COALESCE(SUM(net_total), 0) FROM invoices WHERE date >= ? AND date <= ? GROUP BY date ORDER BY date ASC",
            arrayOf(fromDate, toDate)
        ).use { c ->
            while (c.moveToNext()) {
                val rawDate = c.getString(0)
                val key = if (groupByMonth && rawDate.length >= 7) rawDate.substring(0, 7) else rawDate.takeLast(5)
                val prev = byBucket[key] ?: (0.0 to 0.0)
                byBucket[key] = round2(prev.first + c.getDouble(1)) to prev.second
            }
        }

        db.rawQuery(
            "SELECT date, COALESCE(SUM(net_total), 0) FROM sales_returns WHERE date >= ? AND date <= ? GROUP BY date ORDER BY date ASC",
            arrayOf(fromDate, toDate)
        ).use { c ->
            while (c.moveToNext()) {
                val rawDate = c.getString(0)
                val key = if (groupByMonth && rawDate.length >= 7) rawDate.substring(0, 7) else rawDate.takeLast(5)
                val prev = byBucket[key] ?: (0.0 to 0.0)
                byBucket[key] = prev.first to round2(prev.second + c.getDouble(1))
            }
        }

        val points = byBucket.entries.map { (label, pair) ->
            DailySalesPoint(
                label = label,
                sales = pair.first,
                returns = pair.second,
                net = round2(max(0.0, pair.first - pair.second))
            )
        }

        val topItems = mutableListOf<TopItemStatDto>()
        db.rawQuery(
            """
            SELECT il.item_id, il.item_name_ar, COALESCE(SUM(il.qty), 0) AS total_q, COALESCE(SUM(il.line_total_net), 0) AS total_rev
            FROM invoice_lines il
            INNER JOIN invoices i ON il.invoice_no = i.invoice_no
            WHERE i.date >= ? AND i.date <= ?
            GROUP BY il.item_id, il.item_name_ar
            ORDER BY total_rev DESC
            LIMIT 5
            """.trimIndent(),
            arrayOf(fromDate, toDate)
        ).use { c ->
            while (c.moveToNext()) {
                topItems.add(
                    TopItemStatDto(
                        itemId = c.getString(0),
                        itemName = c.getString(1),
                        qty = round3(c.getDouble(2)),
                        revenue = round2(c.getDouble(3))
                    )
                )
            }
        }

        var cashTotal = 0.0
        var creditTotal = 0.0
        var cardTotal = 0.0
        db.rawQuery(
            "SELECT payment_method, COALESCE(SUM(net_total), 0) FROM invoices WHERE date >= ? AND date <= ? GROUP BY payment_method",
            arrayOf(fromDate, toDate)
        ).use { c ->
            while (c.moveToNext()) {
                when (c.getString(0)) {
                    "credit" -> creditTotal = round2(c.getDouble(1))
                    "card" -> cardTotal = round2(c.getDouble(1))
                    else -> cashTotal = round2(c.getDouble(1))
                }
            }
        }

        return SalesChartData(
            points = points,
            topItems = topItems,
            paymentMix = PaymentMixDto(cashTotal, creditTotal, cardTotal)
        )
    }

    fun getUsers(actor: UserDto?): RepoResult<List<UserDto>> {
        if (actor == null || (actor.id != "1" && actor.userType != "general")) {
            return RepoResult.Error("عرض المستخدمين متاح لمدير النظام فقط")
        }
        val db = dbHelper.readableDatabase
        val list = mutableListOf<UserDto>()
        db.rawQuery(
            "SELECT id, name_ar, name_en, user_type, branch_id, machine_id, is_active FROM users ORDER BY id",
            null
        ).use { c ->
            while (c.moveToNext()) {
                list.add(
                    UserDto(
                        id = c.getString(0),
                        nameAr = c.getString(1),
                        nameEn = c.getString(2),
                        userType = c.getString(3),
                        branchId = c.getString(4),
                        machineId = c.getString(5),
                        isActive = c.getInt(6) == 1
                    )
                )
            }
        }
        return RepoResult.Success(list)
    }

    fun createUser(actor: UserDto?, req: CreateUserRequest): RepoResult<UserDto> {
        if (actor == null || (actor.id != "1" && actor.userType != "general")) {
            return RepoResult.Error("إضافة المستخدمين متاحة لمدير النظام فقط")
        }
        val nameAr = req.nameAr.trim()
        if (nameAr.isEmpty() || req.password.trim().isEmpty()) {
            return RepoResult.Error("الاسم وكلمة السر مطلوبان")
        }
        val db = dbHelper.writableDatabase
        val uid = req.id?.trim()?.ifEmpty { null } ?: nextSeq(db, "user").toString()
        db.rawQuery("SELECT id FROM users WHERE id = ?", arrayOf(uid)).use { chk ->
            if (chk.moveToFirst()) return RepoResult.Error("رقم المستخدم ($uid) مستخدم مسبقاً")
        }

        val salt = PosSqliteHelper.generateSalt()
        val hash = PosSqliteHelper.hashPassword(req.password.trim(), salt)
        val userType = if (req.roleTemplate == "cashier") "pos_only" else "general"
        val cv = ContentValues().apply {
            put("id", uid)
            put("name_ar", nameAr)
            put("name_en", req.nameEn.trim().ifEmpty { nameAr })
            put("password_salt", salt)
            put("password_hash", hash)
            put("user_type", userType)
            put("branch_id", req.branchId)
            put("machine_id", "1")
            put("is_active", 1)
        }
        db.insertOrThrow("users", null, cv)
        return RepoResult.Success(getUserById(uid)!!)
    }
}
