package com.onyxpro.pos.util

import android.Manifest
import android.app.Activity
import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Rect
import android.graphics.pdf.PdfDocument
import android.os.Build
import android.os.Bundle
import android.os.CancellationSignal
import android.os.ParcelFileDescriptor
import android.print.PageRange
import android.print.PrintAttributes
import android.print.PrintDocumentAdapter
import android.print.PrintDocumentInfo
import android.print.PrintManager
import android.print.pdf.PrintedPdfDocument
import android.widget.Toast
import androidx.appcompat.app.AlertDialog
import androidx.core.app.ActivityCompat
import com.onyxpro.pos.model.CreditReceiptDto
import com.onyxpro.pos.model.SalesInvoiceDto
import com.onyxpro.pos.model.SalesReturnDto
import com.onyxpro.pos.model.StoreBranding
import com.onyxpro.pos.network.SessionManager
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.FileOutputStream

object NativeReceiptPrinter {

    fun printSalesInvoice(context: Context, branding: StoreBranding?, invoice: SalesInvoiceDto) {
        presentThermalPrintOptions(
            context = context,
            jobName = "Thermal_Invoice_${invoice.invoiceNo}",
            bitmapProvider = { widthMm ->
                BluetoothThermalPrinter.renderSalesInvoiceBitmap(branding, invoice, widthMm)
            }
        )
    }

    fun printSalesReturn(context: Context, branding: StoreBranding?, ret: SalesReturnDto) {
        presentThermalPrintOptions(
            context = context,
            jobName = "Thermal_Return_${ret.returnNo}",
            bitmapProvider = { widthMm ->
                BluetoothThermalPrinter.renderSalesReturnBitmap(branding, ret, widthMm)
            }
        )
    }

    fun printCreditReceipt(context: Context, branding: StoreBranding?, receipt: CreditReceiptDto) {
        presentThermalPrintOptions(
            context = context,
            jobName = "Thermal_Receipt_${receipt.receiptNo}",
            bitmapProvider = { widthMm ->
                BluetoothThermalPrinter.renderCreditReceiptBitmap(branding, receipt, widthMm)
            }
        )
    }

    private fun presentThermalPrintOptions(
        context: Context,
        jobName: String,
        bitmapProvider: (widthMm: Int) -> Bitmap
    ) {
        val session = SessionManager(context)
        val savedMac = session.getThermalPrinterMac()
        val savedName = session.getThermalPrinterName()
        val savedWidth = session.getThermalPaperWidthMm()

        val options = mutableListOf<String>()
        if (!savedMac.isNullOrBlank()) {
            options.add("طباعة حرارية مباشرة (${savedName ?: savedMac} · ${savedWidth}mm)")
        }
        options.add("طباعة / معاينة حرارية PDF (80mm)")
        options.add("طباعة / معاينة حرارية PDF (58mm)")
        options.add("اختيار طابعة حرارية بلوتوث (ESC/POS)")

        AlertDialog.Builder(context)
            .setTitle("الطباعة الحرارية للفاتورة")
            .setItems(options.toTypedArray()) { _, which ->
                val chosen = options[which]
                when {
                    !savedMac.isNullOrBlank() && which == 0 -> {
                        executeBluetoothPrint(context, savedMac, savedWidth, bitmapProvider)
                    }
                    chosen.contains("80mm") -> {
                        printBitmapAsThermalPdf(context, jobName, 80, bitmapProvider(80))
                    }
                    chosen.contains("58mm") -> {
                        printBitmapAsThermalPdf(context, jobName, 58, bitmapProvider(58))
                    }
                    else -> {
                        showBluetoothPrinterPicker(context, session) { mac, widthMm ->
                            executeBluetoothPrint(context, mac, widthMm, bitmapProvider)
                        }
                    }
                }
            }
            .setNegativeButton("إغلاق", null)
            .show()
    }

    private fun showBluetoothPrinterPicker(
        context: Context,
        session: SessionManager,
        onSelectedAndPrint: (mac: String, widthMm: Int) -> Unit
    ) {
        if (!BluetoothThermalPrinter.hasConnectPermission(context)) {
            if (context is Activity && Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                ActivityCompat.requestPermissions(
                    context,
                    arrayOf(Manifest.permission.BLUETOOTH_CONNECT, Manifest.permission.BLUETOOTH_SCAN),
                    2044
                )
            }
            Toast.makeText(context, "يرجى الموافقة على صلاحية البلوتوث ثم المحاولة مجدداً", Toast.LENGTH_LONG).show()
            return
        }

        val printers = BluetoothThermalPrinter.getPairedPrinters(context)
        if (printers.isEmpty()) {
            AlertDialog.Builder(context)
                .setTitle("لا توجد طابعات مقترنة")
                .setMessage("يرجى إقران الطابعة الحرارية من إعدادات البلوتوث في الهاتف أولاً، أو استخدام الطباعة الحرارية PDF (80mm / 58mm).")
                .setPositiveButton("حسناً", null)
                .show()
            return
        }

        val labels = printers.map { "${it.name} (${it.address})" }.toTypedArray()
        AlertDialog.Builder(context)
            .setTitle("اختر الطابعة الحرارية المقترنة")
            .setItems(labels) { _, idx ->
                val chosen = printers[idx]
                AlertDialog.Builder(context)
                    .setTitle("مقاس ورق الطابعة (${chosen.name})")
                    .setItems(arrayOf("رول 80 مم (80mm)", "رول 58 مم (58mm)")) { _, wIdx ->
                        val widthMm = if (wIdx == 1) 58 else 80
                        session.saveThermalPrinter(chosen.address, chosen.name, widthMm)
                        onSelectedAndPrint(chosen.address, widthMm)
                    }
                    .show()
            }
            .setNegativeButton("إلغاء", null)
            .show()
    }

    private fun executeBluetoothPrint(
        context: Context,
        mac: String,
        widthMm: Int,
        bitmapProvider: (Int) -> Bitmap
    ) {
        Toast.makeText(context, "جارٍ إرسال الفاتورة للطابعة الحرارية...", Toast.LENGTH_SHORT).show()
        CoroutineScope(Dispatchers.Main).launch {
            val res = withContext(Dispatchers.IO) {
                val bmp = bitmapProvider(widthMm)
                BluetoothThermalPrinter.printBitmapOverBluetooth(context, mac, bmp)
            }
            res.onSuccess {
                Toast.makeText(context, "تمت الطباعة الحرارية بنجاح", Toast.LENGTH_SHORT).show()
            }.onFailure { err ->
                Toast.makeText(
                    context,
                    "تعذر الطباعة عبر البلوتوث: ${err.localizedMessage ?: "تأكد من تشغيل الطابعة"}",
                    Toast.LENGTH_LONG
                ).show()
            }
        }
    }

    private fun printBitmapAsThermalPdf(
        context: Context,
        jobName: String,
        widthMm: Int,
        receiptBitmap: Bitmap
    ) {
        val printManager = context.getSystemService(Context.PRINT_SERVICE) as? PrintManager ?: return
        val widthMils = if (widthMm <= 58) 2280 else 3150
        val aspectHeightMils = ((receiptBitmap.height.toFloat() / receiptBitmap.width.coerceAtLeast(1)) * widthMils)
            .toInt()
            .coerceIn(3200, 18000)

        val mediaSize = PrintAttributes.MediaSize(
            "THERMAL_${widthMm}MM",
            "Thermal ${widthMm}mm Roll",
            widthMils,
            aspectHeightMils
        )
        val attrs = PrintAttributes.Builder()
            .setMediaSize(mediaSize)
            .setMinMargins(PrintAttributes.Margins.NO_MARGINS)
            .build()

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
                val canvas: Canvas = page.canvas
                canvas.drawColor(Color.WHITE)
                val pageW = page.info.pageWidth
                val pageH = page.info.pageHeight
                val scale = pageW.toFloat() / receiptBitmap.width.coerceAtLeast(1)
                val drawH = (receiptBitmap.height * scale).toInt().coerceAtMost(pageH)
                val paint = Paint(Paint.FILTER_BITMAP_FLAG)
                canvas.drawBitmap(receiptBitmap, null, Rect(0, 0, pageW, drawH), paint)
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
        printManager.print(jobName, adapter, attrs)
    }
}
