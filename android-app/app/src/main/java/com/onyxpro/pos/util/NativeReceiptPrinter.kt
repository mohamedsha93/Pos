package com.onyxpro.pos.util

import android.content.Context
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Rect
import android.graphics.Typeface
import android.graphics.pdf.PdfDocument
import android.os.Bundle
import android.os.CancellationSignal
import android.os.ParcelFileDescriptor
import android.print.PageRange
import android.print.PrintAttributes
import android.print.PrintDocumentAdapter
import android.print.PrintDocumentInfo
import android.print.PrintManager
import android.print.pdf.PrintedPdfDocument
import com.onyxpro.pos.model.InvoiceLineDto
import com.onyxpro.pos.model.SalesInvoiceDto
import com.onyxpro.pos.model.SalesReturnDto
import com.onyxpro.pos.model.StoreBranding
import java.io.FileOutputStream
import java.util.Locale

object NativeReceiptPrinter {
    fun printSalesInvoice(context: Context, branding: StoreBranding?, invoice: SalesInvoiceDto) {
        printDocument(
            context = context,
            jobName = "Invoice_${invoice.invoiceNo}",
            title = "فاتورة مبيعات ضريبية مبسطة",
            docNo = invoice.invoiceNo,
            date = "${invoice.date}  ${invoice.time}",
            cashier = invoice.userName,
            customer = invoice.payment?.customerName ?: "عميل نقدي عام",
            paymentMethod = when (invoice.payment?.method) {
                "credit" -> "آجل"
                "card" -> "بطاقة شبكة"
                else -> "نقداً"
            },
            currency = invoice.currencyCode,
            lines = invoice.lines,
            grossTotal = invoice.grossTotal,
            totalDiscount = invoice.totalDiscount,
            vatTotal = invoice.vatTotal,
            netTotal = invoice.netTotal,
            branding = branding
        )
    }

    fun printSalesReturn(context: Context, branding: StoreBranding?, ret: SalesReturnDto) {
        printDocument(
            context = context,
            jobName = "Return_${ret.returnNo}",
            title = "إشعار دائن / مردود مبيعات",
            docNo = ret.returnNo,
            date = "${ret.date}  ${ret.time}",
            cashier = ret.userName,
            customer = ret.customerName ?: "عميل نقدي عام",
            paymentMethod = if (ret.paymentMethod == "credit") "خصم من الذمة" else "مرتجع نقدي",
            currency = ret.currencyCode,
            lines = ret.lines,
            grossTotal = ret.netTotal,
            totalDiscount = 0.0,
            vatTotal = ret.vatTotal,
            netTotal = ret.netTotal,
            branding = branding
        )
    }

    private fun printDocument(
        context: Context,
        jobName: String,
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
        branding: StoreBranding?
    ) {
        val printManager = context.getSystemService(Context.PRINT_SERVICE) as? PrintManager ?: return
        val adapter = object : PrintDocumentAdapter() {
            private var pdfDoc: PrintedPdfDocument? = null

            override fun onLayout(
                oldAttributes: PrintAttributes?,
                newAttributes: PrintAttributes,
                cancellationSignal: CancellationSignal?,
                callback: LayoutResultCallback,
                extras: Bundle?
            ) {
                pdfDoc = PrintedPdfDocument(context, newAttributes)
                if (cancellationSignal?.isCanceled == true) {
                    callback.onLayoutCancelled()
                    return
                }
                val info = PrintDocumentInfo.Builder("$jobName.pdf")
                    .setContentType(PrintDocumentInfo.CONTENT_TYPE_DOCUMENT)
                    .setPageCount(1)
                    .build()
                callback.onLayoutFinished(info, true)
            }

            override fun onWrite(
                pages: Array<out PageRange>,
                destination: ParcelFileDescriptor,
                cancellationSignal: CancellationSignal?,
                callback: WriteResultCallback
            ) {
                val doc = pdfDoc ?: return
                val page: PdfDocument.Page = doc.startPage(0)
                drawReceiptPage(
                    canvas = page.canvas,
                    pageWidth = page.info.pageWidth,
                    title = title,
                    docNo = docNo,
                    date = date,
                    cashier = cashier,
                    customer = customer,
                    paymentMethod = paymentMethod,
                    currency = currency,
                    lines = lines,
                    grossTotal = grossTotal,
                    totalDiscount = totalDiscount,
                    vatTotal = vatTotal,
                    netTotal = netTotal,
                    branding = branding
                )
                doc.finishPage(page)

                runCatching {
                    doc.writeTo(FileOutputStream(destination.fileDescriptor))
                    callback.onWriteFinished(arrayOf(PageRange.ALL_PAGES))
                }.onFailure {
                    callback.onWriteFailed(it.message)
                }
                doc.close()
                pdfDoc = null
            }
        }
        printManager.print(jobName, adapter, PrintAttributes.Builder().build())
    }

    private fun drawReceiptPage(
        canvas: Canvas,
        pageWidth: Int,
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
        branding: StoreBranding?
    ) {
        val margin = 32f
        val rightEdge = pageWidth - margin
        val centerX = pageWidth / 2f
        var y = 40f

        val boldCenter = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = Color.BLACK
            textSize = 16f
            typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
            textAlign = Paint.Align.CENTER
        }
        val regularCenter = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = Color.DKGRAY
            textSize = 11f
            textAlign = Paint.Align.CENTER
        }
        val textRight = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = Color.BLACK
            textSize = 11f
            textAlign = Paint.Align.RIGHT
        }
        val textLeft = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = Color.BLACK
            textSize = 11f
            textAlign = Paint.Align.LEFT
        }
        val linePaint = Paint().apply {
            color = Color.GRAY
            strokeWidth = 1f
        }

        // Store Logo
        ImageUtils.decodeLogoBitmap(branding?.companyLogoUrl)?.let { bmp ->
            val logoSize = 54
            val left = (centerX - logoSize / 2f).toInt()
            val dest = Rect(left, y.toInt(), left + logoSize, y.toInt() + logoSize)
            canvas.drawBitmap(bmp, null, dest, null)
            y += logoSize + 14f
        }

        // Store Identity
        canvas.drawText(branding?.companyNameAr ?: "أونكس برو ERP", centerX, y, boldCenter)
        y += 18f
        if (!branding?.companyTaglineAr.isNullOrBlank()) {
            canvas.drawText(branding!!.companyTaglineAr, centerX, y, regularCenter)
            y += 15f
        }
        if (!branding?.companyPhone.isNullOrBlank()) {
            canvas.drawText("هاتف: ${branding!!.companyPhone}", centerX, y, regularCenter)
            y += 15f
        }
        if (!branding?.companyTaxNumber.isNullOrBlank()) {
            canvas.drawText("الرقم الضريبي: ${branding!!.companyTaxNumber}", centerX, y, regularCenter)
            y += 15f
        }

        canvas.drawLine(margin, y, rightEdge, y, linePaint)
        y += 18f

        canvas.drawText(title, centerX, y, boldCenter.apply { textSize = 13f })
        y += 18f
        canvas.drawText("رقم المستند: $docNo", rightEdge, y, textRight)
        canvas.drawText(date, margin, y, textLeft)
        y += 16f
        canvas.drawText("العميل: $customer", rightEdge, y, textRight)
        canvas.drawText("الدفع: $paymentMethod", margin, y, textLeft)
        y += 16f
        canvas.drawText("الكاشير: $cashier", rightEdge, y, textRight)
        y += 12f
        canvas.drawLine(margin, y, rightEdge, y, linePaint)
        y += 18f

        // Table Header
        canvas.drawText("الصنف (الكمية × السعر)", rightEdge, y, textRight.apply {
            typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
        })
        canvas.drawText("الإجمالي", margin, y, textLeft.apply {
            typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
        })
        y += 10f
        canvas.drawLine(margin, y, rightEdge, y, linePaint)
        y += 16f

        textRight.typeface = Typeface.DEFAULT
        textLeft.typeface = Typeface.DEFAULT

        for (line in lines) {
            val qtyStr = String.format(Locale.US, "%.3f", line.qty).trimEnd('0').trimEnd('.')
            canvas.drawText("${line.itemNameAr} (${line.unitNameAr})", rightEdge, y, textRight)
            canvas.drawText(String.format(Locale.US, "%.2f", line.lineTotalNet), margin, y, textLeft)
            y += 14f
            canvas.drawText(
                "$qtyStr × ${String.format(Locale.US, "%.2f", line.unitPrice)}",
                rightEdge,
                y,
                textRight.apply { textSize = 9.5f; color = Color.DKGRAY }
            )
            textRight.textSize = 11f
            textRight.color = Color.BLACK
            y += 16f
        }

        canvas.drawLine(margin, y, rightEdge, y, linePaint)
        y += 18f
        canvas.drawText("الإجمالي قبل الخصم:", rightEdge, y, textRight)
        canvas.drawText(String.format(Locale.US, "%.2f %s", grossTotal, currency), margin, y, textLeft)
        y += 16f
        if (totalDiscount > 0.0) {
            canvas.drawText("الخصم:", rightEdge, y, textRight)
            canvas.drawText(String.format(Locale.US, "-%.2f %s", totalDiscount, currency), margin, y, textLeft)
            y += 16f
        }
        if (vatTotal > 0.0) {
            canvas.drawText("الضريبة:", rightEdge, y, textRight)
            canvas.drawText(String.format(Locale.US, "%.2f %s", vatTotal, currency), margin, y, textLeft)
            y += 16f
        }

        canvas.drawText("الصافي المطلوب:", rightEdge, y, textRight.apply {
            textSize = 13f
            typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
        })
        canvas.drawText(String.format(Locale.US, "%.2f %s", netTotal, currency), margin, y, textLeft.apply {
            textSize = 13f
            typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
        })
        y += 28f
        canvas.drawText("شكراً لزيارتكم — طُبع من تطبيق الأندرويد الأصلي", centerX, y, regularCenter)
    }
}
