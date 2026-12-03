package com.onyxpro.pos.util

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.net.Uri
import android.util.Base64
import android.view.View
import android.widget.ImageView
import java.io.ByteArrayOutputStream
import kotlin.math.min

object ImageUtils {
    fun decodeLogoBitmap(logoUrl: String?): Bitmap? {
        if (logoUrl.isNullOrBlank()) return null
        val trimmed = logoUrl.trim()
        if (!trimmed.startsWith("data:image/")) return null
        val commaIdx = trimmed.indexOf(",")
        if (commaIdx == -1) return null
        val base64Part = trimmed.substring(commaIdx + 1)
        return runCatching {
            val bytes = Base64.decode(base64Part, Base64.DEFAULT)
            BitmapFactory.decodeByteArray(bytes, 0, bytes.size)
        }.getOrNull()
    }

    fun bindStoreLogo(imageView: ImageView, logoUrl: String?) {
        val bmp = decodeLogoBitmap(logoUrl)
        if (bmp != null) {
            imageView.setImageBitmap(bmp)
            imageView.visibility = View.VISIBLE
        } else {
            imageView.visibility = View.GONE
        }
    }

    fun uriToResizedPngDataUrl(context: Context, uri: Uri, maxDim: Int = 400): String? {
        return runCatching {
            context.contentResolver.openInputStream(uri)?.use { stream ->
                val raw = BitmapFactory.decodeStream(stream) ?: return@runCatching null
                val scale = min(maxDim.toFloat() / raw.width.coerceAtLeast(1), maxDim.toFloat() / raw.height.coerceAtLeast(1))
                val targetW = if (scale < 1f) (raw.width * scale).toInt().coerceAtLeast(1) else raw.width
                val targetH = if (scale < 1f) (raw.height * scale).toInt().coerceAtLeast(1) else raw.height
                val scaled = Bitmap.createScaledBitmap(raw, targetW, targetH, true)
                val out = ByteArrayOutputStream()
                scaled.compress(Bitmap.CompressFormat.PNG, 92, out)
                val b64 = Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP)
                "data:image/png;base64,$b64"
            }
        }.getOrNull()
    }
}
