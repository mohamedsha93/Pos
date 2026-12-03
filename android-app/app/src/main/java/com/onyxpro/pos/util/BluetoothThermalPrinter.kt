package com.onyxpro.pos.util

import android.Manifest
import android.annotation.SuppressLint
import android.bluetooth.BluetoothAdapter
import android.bluetooth.BluetoothDevice
import android.bluetooth.BluetoothManager
import android.content.Context
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Rect
import android.graphics.Typeface
import android.os.Build
import androidx.core.content.ContextCompat
import com.onyxpro.pos.model.CreditReceiptDto
import com.onyxpro.pos.model.InvoiceLineDto
import com.onyxpro.pos.model.SalesInvoiceDto
import com.onyxpro.pos.model.SalesReturnDto
import com.onyxpro.pos.model.StoreBranding
import java.io.ByteArrayOutputStream
import java.util.Locale
import java.util.UUID

object BluetoothThermalPrinter {
    private val SPP_UUID: UUID = UUID.fromString("00001101-0000-1000-8000-00805F9B34F9")

    data class PairedPrinter(
        val name: String,
        val address: String
    )

    fun hasConnectPermission(context: Context): Boolean {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            ContextCompat.checkSelfPermission(
                context,
                Manifest.permission.BLUETOOTH_CONNECT
            ) == PackageManager.PERMISSION_GRANTED
        } else {
            true
        }
    }

    @SuppressLint("MissingPermission")
    fun getPairedPrinters(context: Context): List<PairedPrinter> {
        if (!hasConnectPermission(context)) return emptyList()
        val btManager = context.getSystemService(Context.BLUETOOTH_SERVICE) as? BluetoothManager ?: return emptyList()
        val adapter: BluetoothAdapter = btManager.adapter ?: return emptyList()
        if (!adapter.isEnabled) return emptyList()
        return runCatching {
            adapter.bondedDevices
                ?.map { dev: BluetoothDevice ->
                    PairedPrinter(
                        name = dev.name?.ifBlank { dev.address } ?: dev.address,
                        address = dev.address
                    )
                }
                ?.sortedBy { it.name }
                ?: emptyList()
        }.getOrDefault(emptyList())
    }

    @SuppressLint("MissingPermission")
    fun printBitmapOverBluetooth(
        context: Context,
        macAddress: String,
        bitmap: Bitmap
    ): Result<Unit> {
        if (!hasConnectPermission(context)) {
            return Result.failure(IllegalStateException("يرجى منح صلاحية البلوتوث للطباعة الحرارية"))
        }
        val btManager = context.getSystemService(Context.BLUETOOTH_SERVICE) as? BluetoothManager
            ?: return Result.failure(IllegalStateException("البلوتوث غير متاح على هذا الجهاز"))
        val adapter = btManager.adapter
            ?: return Result.failure(IllegalStateException("محول البلوتوث غير متاح"))
        if (!adapter.isEnabled) {
            return Result.failure(IllegalStateException("يرجى تشغيل البلوتوث أولاً"))
        }

        val device = adapter.getRemoteDevice(macAddress)
        val escPosPayload = encodeBitmapToEscPosRaster(bitmap)

        return runCatching {
            adapter.cancelDiscovery()
            val socket = device.createRfcommSocketToServiceRecord(SPP_UUID)
            socket.use { sock ->
                sock.connect()
                val out = sock.outputStream
                // Send in chunks to avoid printer buffer overflow
                val chunkSize = 1024
                var offset = 0
                while (offset < escPosPayload.size) {
                    val end = minOf(offset + chunkSize, escPosPayload.size)
                    out.write(escPosPayload, offset, end - offset)
                    offset = end
                }
                out.flush()
            }
        }
    }

    fun renderSalesInvoiceBitmap(
        branding: StoreBranding?,
        invoice: SalesInvoiceDto,
        widthMm: Int = 80
    ): Bitmap {
        val methodLabel = when (invoice.payment?.method) {
            "credit" -> "آجل (ذمم عملاء)"
            "card" -> "بطاقة شبكة"
            else -> "نقداً"
        }
        val extraFooter = if (invoice.payment?.method == "credit") {
            val rem = kotlin.math.max(0.0, invoice.netTotal - invoice.creditSettledAmount)
            "المسدد: ${String.format(Locale.US, "%.2f", invoice.creditSettledAmount)} · المتبقي ذمة: ${String.format(Locale.US, "%.2f", rem)} ${invoice.currencyCode}"
        } else null

        return renderReceiptBitmap(
            widthPx = if (widthMm <= 58) 384 else 576,
            branding = branding,
            title = if (branding?.companyTaxNumber?.isNotBlank() == true) "فاتورة ضريبية مبسطة" else "فاتورة مبيعات",
            docNo = invoice.invoiceNo,
            date = "${invoice.date} ${invoice.time}",
            cashier = invoice.userName,
            customer = invoice.payment?.customerName ?: "عميل نقدي عام",
            paymentMethod = methodLabel,
            currency = invoice.currencyCode,
            lines = invoice.lines,
            grossTotal = invoice.grossTotal,
            totalDiscount = invoice.totalDiscount,
            vatTotal = invoice.vatTotal,
            netTotal = invoice.netTotal,
            extraNote = extraFooter
        )
    }

    fun renderSalesReturnBitmap(
        branding: StoreBranding?,
        ret: SalesReturnDto,
        widthMm: Int = 80
    ): Bitmap {
        return renderReceiptBitmap(
            widthPx = if (widthMm <= 58) 384 else 576,
            branding = branding,
            title = "إشعار دائن / مردود مبيعات",
            docNo = ret.returnNo,
            date = "${ret.date} ${ret.time}",
            cashier = ret.userName,
            customer = ret.customerName ?: "عميل نقدي عام",
            paymentMethod = if (ret.paymentMethod == "credit") "خصم من الذمة" else "مرتجع نقدي",
            currency = ret.currencyCode,
            lines = ret.lines,
            grossTotal = ret.netTotal,
            totalDiscount = 0.0,
            vatTotal = ret.vatTotal,
            netTotal = ret.netTotal,
            extraNote = ret.originalInvoiceNo?.let { "مرجع الفاتورة: $it" }
        )
    }

    fun renderCreditReceiptBitmap(
        branding: StoreBranding?,
        receipt: CreditReceiptDto,
        widthMm: Int = 80
    ): Bitmap {
        val widthPx = if (widthMm <= 58) 384 else 576
        val margin = 16f
        val centerX = widthPx / 2f
        val rightEdge = widthPx - margin
        val scale = widthPx / 576f

        val boldCenter = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = Color.BLACK
            textSize = 26f * scale
            typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
            textAlign = Paint.Align.CENTER
        }
        val regCenter = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = Color.BLACK
            textSize = 18f * scale
            textAlign = Paint.Align.CENTER
        }
        val textRight = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = Color.BLACK
            textSize = 20f * scale
            textAlign = Paint.Align.RIGHT
        }
        val boldRight = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = Color.BLACK
            textSize = 24f * scale
            typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
            textAlign = Paint.Align.RIGHT
        }
        val linePaint = Paint().apply {
            color = Color.BLACK
            strokeWidth = 2f
        }

        val logoBmp = ImageUtils.decodeLogoBitmap(branding?.companyLogoUrl)
        val totalHeight = (540 * scale + if (logoBmp != null) 96 * scale else 0f).toInt().coerceAtLeast(420)
        val bmp = Bitmap.createBitmap(widthPx, totalHeight, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(bmp)
        canvas.drawColor(Color.WHITE)

        var y = 26f * scale
        logoBmp?.let { lb ->
            val ls = (84 * scale).toInt()
            val left = (centerX - ls / 2f).toInt()
            canvas.drawBitmap(lb, null, Rect(left, y.toInt(), left + ls, y.toInt() + ls), null)
            y += ls + 18f * scale
        }

        canvas.drawText(branding?.companyNameAr ?: "أونكس برو ERP", centerX, y, boldCenter)
        y += 28f * scale
        if (!branding?.companyPhone.isNullOrBlank()) {
            canvas.drawText("هاتف: ${branding!!.companyPhone}", centerX, y, regCenter)
            y += 24f * scale
        }
        canvas.drawLine(margin, y, rightEdge, y, linePaint)
        y += 28f * scale
        canvas.drawText("سند قبض / تسديد فاتورة آجلة", centerX, y, boldCenter.apply { textSize = 22f * scale })
        y += 30f * scale

        canvas.drawText("رقم السند: ${receipt.receiptNo}", rightEdge, y, textRight)
        y += 26f * scale
        canvas.drawText("التاريخ: ${receipt.date}  ${receipt.time}", rightEdge, y, textRight)
        y += 26f * scale
        canvas.drawText("العميل: ${receipt.customerName}", rightEdge, y, boldRight.apply { textSize = 21f * scale })
        y += 26f * scale
        if (!receipt.invoiceNo.isNullOrBlank()) {
            canvas.drawText("الفاتورة المسددة: #${receipt.invoiceNo}", rightEdge, y, textRight)
            y += 26f * scale
        }
        canvas.drawText(
            "طريقة التحصيل: ${if (receipt.paymentMethod == "bank") "تحويل / شبكة" else "نقداً"}",
            rightEdge,
            y,
            textRight
        )
        y += 26f * scale
        if (receipt.notes.isNotBlank()) {
            canvas.drawText("البيان: ${receipt.notes}", rightEdge, y, textRight)
            y += 26f * scale
        }
        canvas.drawLine(margin, y, rightEdge, y, linePaint)
        y += 32f * scale
        canvas.drawText(
            "المبلغ المستلم: ${String.format(Locale.US, "%,.2f %s", receipt.amount, receipt.currencyCode)}",
            centerX,
            y,
            boldCenter.apply { textSize = 26f * scale }
        )
        y += 34f * scale
        canvas.drawText("المستلم: ${receipt.userName}", centerX, y, regCenter)
        y += 28f * scale
        canvas.drawText("تم القيد والاعتماد محلياً", centerX, y, regCenter)
        return Bitmap.createBitmap(bmp, 0, 0, widthPx, (y + 30f * scale).toInt().coerceAtMost(bmp.height))
    }

    private fun renderReceiptBitmap(
        widthPx: Int,
        branding: StoreBranding?,
        title: String,
        docNo: String,
        date: String,
        cashier: String,
        customer: String,
        paymentMethod: String,
        currency: String,
        lines: List<InvoiceLineDto>,
        grossTotal: Double,
        totalDiscount: Double,
        vatTotal: Double,
        netTotal: Double,
        extraNote: String?
    ): Bitmap {
        val scale = widthPx / 576f
        val margin = 14f * scale
        val rightEdge = widthPx - margin
        val centerX = widthPx / 2f

        val logoBmp = ImageUtils.decodeLogoBitmap(branding?.companyLogoUrl)
        val estimatedHeight = (
            520 +
                (if (logoBmp != null) 110 else 0) +
                (lines.size * 58) +
                (if (!extraNote.isNullOrBlank()) 40 else 0)
            ) * scale

        val bmp = Bitmap.createBitmap(widthPx, estimatedHeight.toInt().coerceAtLeast(480), Bitmap.Config.ARGB_8888)
        val canvas = Canvas(bmp)
        canvas.drawColor(Color.WHITE)

        val boldCenter = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = Color.BLACK
            textSize = 26f * scale
            typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
            textAlign = Paint.Align.CENTER
        }
        val regCenter = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = Color.BLACK
            textSize = 18f * scale
            textAlign = Paint.Align.CENTER
        }
        val textRight = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = Color.BLACK
            textSize = 19f * scale
            textAlign = Paint.Align.RIGHT
        }
        val textLeft = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = Color.BLACK
            textSize = 19f * scale
            textAlign = Paint.Align.LEFT
        }
        val linePaint = Paint().apply {
            color = Color.BLACK
            strokeWidth = 2f
        }

        var y = 26f * scale
        logoBmp?.let { lb ->
            val ls = (84 * scale).toInt()
            val left = (centerX - ls / 2f).toInt()
            canvas.drawBitmap(lb, null, Rect(left, y.toInt(), left + ls, y.toInt() + ls), null)
            y += ls + 16f * scale
        }

        canvas.drawText(branding?.companyNameAr ?: "أونكس برو ERP", centerX, y, boldCenter)
        y += 28f * scale
        if (!branding?.companyTaglineAr.isNullOrBlank()) {
            canvas.drawText(branding!!.companyTaglineAr, centerX, y, regCenter)
            y += 22f * scale
        }
        if (!branding?.companyPhone.isNullOrBlank()) {
            canvas.drawText("هاتف: ${branding!!.companyPhone}", centerX, y, regCenter)
            y += 22f * scale
        }
        if (!branding?.companyTaxNumber.isNullOrBlank()) {
            canvas.drawText("الرقم الضريبي: ${branding!!.companyTaxNumber}", centerX, y, regCenter)
            y += 22f * scale
        }

        canvas.drawLine(margin, y, rightEdge, y, linePaint)
        y += 26f * scale

        canvas.drawText(title, centerX, y, boldCenter.apply { textSize = 22f * scale })
        y += 28f * scale
        canvas.drawText("رقم: $docNo", rightEdge, y, textRight)
        canvas.drawText(date, margin, y, textLeft.apply { textSize = 16f * scale })
        textLeft.textSize = 19f * scale
        y += 24f * scale
        canvas.drawText("العميل: $customer", rightEdge, y, textRight)
        canvas.drawText(paymentMethod, margin, y, textLeft)
        y += 24f * scale
        canvas.drawText("الكاشير: $cashier", rightEdge, y, textRight)
        y += 16f * scale
        canvas.drawLine(margin, y, rightEdge, y, linePaint)
        y += 24f * scale

        textRight.typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
        textLeft.typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
        canvas.drawText("الصنف (الكمية × السعر)", rightEdge, y, textRight)
        canvas.drawText("الإجمالي", margin, y, textLeft)
        y += 12f * scale
        canvas.drawLine(margin, y, rightEdge, y, linePaint)
        y += 24f * scale

        textRight.typeface = Typeface.DEFAULT
        textLeft.typeface = Typeface.DEFAULT

        for (line in lines) {
            val qtyStr = String.format(Locale.US, "%.3f", line.qty).trimEnd('0').trimEnd('.')
            canvas.drawText("${line.itemNameAr} (${line.unitNameAr})", rightEdge, y, textRight)
            canvas.drawText(String.format(Locale.US, "%.2f", line.lineTotalNet), margin, y, textLeft)
            y += 22f * scale
            canvas.drawText(
                "$qtyStr × ${String.format(Locale.US, "%.2f", line.unitPrice)}",
                rightEdge,
                y,
                textRight.apply { textSize = 16f * scale }
            )
            textRight.textSize = 19f * scale
            y += 24f * scale
        }

        canvas.drawLine(margin, y, rightEdge, y, linePaint)
        y += 24f * scale
        canvas.drawText("الإجمالي:", rightEdge, y, textRight)
        canvas.drawText(String.format(Locale.US, "%.2f %s", grossTotal, currency), margin, y, textLeft)
        y += 24f * scale
        if (totalDiscount > 0.0) {
            canvas.drawText("الخصم:", rightEdge, y, textRight)
            canvas.drawText(String.format(Locale.US, "-%.2f %s", totalDiscount, currency), margin, y, textLeft)
            y += 24f * scale
        }
        if (vatTotal > 0.0) {
            canvas.drawText("الضريبة:", rightEdge, y, textRight)
            canvas.drawText(String.format(Locale.US, "%.2f %s", vatTotal, currency), margin, y, textLeft)
            y += 24f * scale
        }

        textRight.textSize = 23f * scale
        textRight.typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
        textLeft.textSize = 23f * scale
        textLeft.typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
        canvas.drawText("الصافي المطلوب:", rightEdge, y, textRight)
        canvas.drawText(String.format(Locale.US, "%.2f %s", netTotal, currency), margin, y, textLeft)
        y += 28f * scale

        if (!extraNote.isNullOrBlank()) {
            canvas.drawText(extraNote, centerX, y, regCenter.apply { textSize = 17f * scale })
            y += 24f * scale
        }
        canvas.drawText("شكراً لتعاملكم معنا", centerX, y, regCenter)
        val finalH = (y + 32f * scale).toInt().coerceIn(320, bmp.height)
        return Bitmap.createBitmap(bmp, 0, 0, widthPx, finalH)
    }

    private fun encodeBitmapToEscPosRaster(bitmap: Bitmap): ByteArray {
        val width = bitmap.width
        val height = bitmap.height
        val widthBytes = (width + 7) / 8

        val out = ByteArrayOutputStream()
        // ESC @ - Initialize printer
        out.write(byteArrayOf(0x1B, 0x40))
        // ESC a 1 - Center alignment
        out.write(byteArrayOf(0x1B, 0x61, 0x01))

        // Print in horizontal strips of up to 240 rows to ensure compatibility across all printers
        val maxSliceHeight = 240
        var yStart = 0
        while (yStart < height) {
            val sliceH = minOf(maxSliceHeight, height - yStart)
            // GS v 0 m xL xH yL yH
            out.write(
                byteArrayOf(
                    0x1D,
                    0x76,
                    0x30,
                    0x00,
                    (widthBytes and 0xFF).toByte(),
                    ((widthBytes shr 8) and 0xFF).toByte(),
                    (sliceH and 0xFF).toByte(),
                    ((sliceH shr 8) and 0xFF).toByte()
                )
            )
            val rowBuf = ByteArray(widthBytes)
            for (y in 0 until sliceH) {
                java.util.Arrays.fill(rowBuf, 0.toByte())
                for (x in 0 until width) {
                    val px = bitmap.getPixel(x, yStart + y)
                    val lum = (Color.red(px) * 299 + Color.green(px) * 587 + Color.blue(px) * 114) / 1000
                    if (Color.alpha(px) > 128 && lum < 160) {
                        val byteIdx = x / 8
                        val bitMask = 1 shl (7 - (x % 8))
                        rowBuf[byteIdx] = (rowBuf[byteIdx].toInt() or bitMask).toByte()
                    }
                }
                out.write(rowBuf)
            }
            yStart += sliceH
        }

        // Feed 4 lines & partial cut (GS V 66 3)
        out.write(byteArrayOf(0x1B, 0x64, 0x04))
        out.write(byteArrayOf(0x1D, 0x56, 0x42, 0x03))
        return out.toByteArray()
    }
}
