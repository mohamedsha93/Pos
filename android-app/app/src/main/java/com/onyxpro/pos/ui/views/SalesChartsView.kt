package com.onyxpro.pos.ui.views

import android.content.Context
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Path
import android.graphics.RectF
import android.graphics.Typeface
import android.util.AttributeSet
import android.view.View
import com.onyxpro.pos.model.DailySalesPoint
import com.onyxpro.pos.model.PaymentMixDto
import com.onyxpro.pos.model.TopItemStatDto
import java.util.Locale
import kotlin.math.max

class SalesBarLineChartView @JvmOverloads constructor(
    context: Context,
    attrs: AttributeSet? = null
) : View(context, attrs) {

    private var points: List<DailySalesPoint> = emptyList()

    private val gridPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = Color.parseColor("#E2E8F0")
        strokeWidth = 2f
    }
    private val salesBarPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = Color.parseColor("#1D4ED8")
        style = Paint.Style.FILL
    }
    private val returnsBarPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = Color.parseColor("#BE123C")
        style = Paint.Style.FILL
    }
    private val trendLinePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = Color.parseColor("#047857")
        strokeWidth = 5f
        style = Paint.Style.STROKE
        strokeCap = Paint.Cap.ROUND
        strokeJoin = Paint.Join.ROUND
    }
    private val dotPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = Color.parseColor("#047857")
        style = Paint.Style.FILL
    }
    private val labelPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = Color.parseColor("#475569")
        textSize = 26f
        textAlign = Paint.Align.CENTER
    }
    private val axisPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = Color.parseColor("#64748B")
        textSize = 24f
        textAlign = Paint.Align.LEFT
    }
    private val emptyPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = Color.parseColor("#64748B")
        textSize = 32f
        textAlign = Paint.Align.CENTER
    }

    fun setData(data: List<DailySalesPoint>) {
        points = data.takeLast(10)
        invalidate()
    }

    override fun onDraw(canvas: Canvas) {
        super.onDraw(canvas)
        val w = width.toFloat()
        val h = height.toFloat()
        if (w <= 0f || h <= 0f) return

        if (points.isEmpty()) {
            canvas.drawText("لا توجد حركة مبيعات في هذه الفترة بعد", w / 2f, h / 2f, emptyPaint)
            return
        }

        val leftPad = 88f
        val rightPad = 24f
        val topPad = 28f
        val bottomPad = 56f
        val chartW = (w - leftPad - rightPad).coerceAtLeast(40f)
        val chartH = (h - topPad - bottomPad).coerceAtLeast(40f)

        val maxVal = max(10.0, points.maxOf { max(it.sales, max(it.returns, it.net)) })

        // Draw 4 horizontal gridlines
        for (step in 0..3) {
            val ratio = step / 3f
            val y = topPad + chartH * (1f - ratio)
            canvas.drawLine(leftPad, y, w - rightPad, y, gridPaint)
            val valLabel = formatCompact(maxVal * ratio)
            canvas.drawText(valLabel, 8f, y + 8f, axisPaint)
        }

        val slotW = chartW / points.size.coerceAtLeast(1)
        val barW = (slotW * 0.28f).coerceIn(8f, 32f)
        val path = Path()

        points.forEachIndexed { idx, p ->
            val cx = leftPad + slotW * idx + slotW / 2f
            val salesH = ((p.sales / maxVal) * chartH).toFloat()
            val retH = ((p.returns / maxVal) * chartH).toFloat()
            val netY = topPad + chartH - ((p.net / maxVal) * chartH).toFloat()

            // Sales bar
            val sRect = RectF(cx - barW - 3f, topPad + chartH - salesH, cx - 3f, topPad + chartH)
            canvas.drawRoundRect(sRect, 6f, 6f, salesBarPaint)

            // Returns bar
            if (retH > 1f) {
                val rRect = RectF(cx + 3f, topPad + chartH - retH, cx + barW + 3f, topPad + chartH)
                canvas.drawRoundRect(rRect, 6f, 6f, returnsBarPaint)
            }

            if (idx == 0) path.moveTo(cx, netY) else path.lineTo(cx, netY)
            canvas.drawText(p.label, cx, h - 16f, labelPaint)
        }

        if (points.size > 1) {
            canvas.drawPath(path, trendLinePaint)
        }
        points.forEachIndexed { idx, p ->
            val cx = leftPad + slotW * idx + slotW / 2f
            val netY = topPad + chartH - ((p.net / maxVal) * chartH).toFloat()
            canvas.drawCircle(cx, netY, 7f, dotPaint)
        }
    }

    private fun formatCompact(v: Double): String {
        return when {
            v >= 1_000_000 -> String.format(Locale.US, "%.1fM", v / 1_000_000.0)
            v >= 1_000 -> String.format(Locale.US, "%.0fK", v / 1_000.0)
            else -> String.format(Locale.US, "%.0f", v)
        }
    }
}

class SalesBreakdownChartView @JvmOverloads constructor(
    context: Context,
    attrs: AttributeSet? = null
) : View(context, attrs) {

    private var mix: PaymentMixDto = PaymentMixDto()
    private var topItems: List<TopItemStatDto> = emptyList()

    private val titlePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = Color.parseColor("#0F172A")
        textSize = 30f
        typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
        textAlign = Paint.Align.RIGHT
    }
    private val textPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = Color.parseColor("#334155")
        textSize = 26f
        textAlign = Paint.Align.RIGHT
    }
    private val valuePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = Color.parseColor("#0F172A")
        textSize = 25f
        typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
        textAlign = Paint.Align.LEFT
    }
    private val trackPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = Color.parseColor("#E2E8F0")
        style = Paint.Style.FILL
    }
    private val barPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.FILL
    }

    fun setData(paymentMix: PaymentMixDto, items: List<TopItemStatDto>) {
        mix = paymentMix
        topItems = items.take(5)
        requestLayout()
        invalidate()
    }

    override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
        val w = MeasureSpec.getSize(widthMeasureSpec)
        val rows = 3 + max(1, topItems.size)
        val desiredH = 140 + rows * 68
        setMeasuredDimension(w, resolveSize(desiredH, heightMeasureSpec))
    }

    override fun onDraw(canvas: Canvas) {
        super.onDraw(canvas)
        val w = width.toFloat()
        if (w <= 0f) return
        val pad = 20f
        var y = 38f

        canvas.drawText("توزيع طرق الدفع", w - pad, y, titlePaint)
        y += 28f

        val totalMix = max(1.0, mix.cashTotal + mix.creditTotal + mix.cardTotal)
        val mixRows = listOf(
            Triple("نقدي (Cash)", mix.cashTotal, "#047857"),
            Triple("آجل (Credit)", mix.creditTotal, "#BE123C"),
            Triple("شبكة (Card)", mix.cardTotal, "#1D4ED8")
        )
        for ((label, amt, hex) in mixRows) {
            canvas.drawText(label, w - pad, y, textPaint)
            val pct = if (mix.cashTotal + mix.creditTotal + mix.cardTotal > 0) (amt / totalMix * 100).toInt() else 0
            canvas.drawText(String.format(Locale.US, "%,.0f (%d%%)", amt, pct), pad, y, valuePaint)
            y += 14f
            canvas.drawRoundRect(RectF(pad, y, w - pad, y + 18f), 9f, 9f, trackPaint)
            val fillW = ((w - pad * 2f) * (amt / totalMix).toFloat()).coerceAtLeast(if (amt > 0) 12f else 0f)
            if (fillW > 0f) {
                barPaint.color = Color.parseColor(hex)
                canvas.drawRoundRect(RectF(w - pad - fillW, y, w - pad, y + 18f), 9f, 9f, barPaint)
            }
            y += 42f
        }

        y += 14f
        canvas.drawText("أكثر الأصناف مبيعاً", w - pad, y, titlePaint)
        y += 30f

        if (topItems.isEmpty()) {
            canvas.drawText("لا توجد أصناف مباعة في هذه الفترة", w - pad, y, textPaint)
            return
        }

        val maxItemRev = max(1.0, topItems.maxOf { it.revenue })
        val palette = listOf("#1D4ED8", "#047857", "#B45309", "#7C3AED", "#0891B2")
        topItems.forEachIndexed { idx, item ->
            canvas.drawText(item.itemName, w - pad, y, textPaint)
            canvas.drawText(String.format(Locale.US, "%,.2f", item.revenue), pad, y, valuePaint)
            y += 14f
            canvas.drawRoundRect(RectF(pad, y, w - pad, y + 18f), 9f, 9f, trackPaint)
            val fillW = ((w - pad * 2f) * (item.revenue / maxItemRev).toFloat()).coerceAtLeast(12f)
            barPaint.color = Color.parseColor(palette[idx % palette.size])
            canvas.drawRoundRect(RectF(w - pad - fillW, y, w - pad, y + 18f), 9f, 9f, barPaint)
            y += 44f
        }
    }
}
