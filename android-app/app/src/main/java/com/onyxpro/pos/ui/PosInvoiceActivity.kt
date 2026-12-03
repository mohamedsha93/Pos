package com.onyxpro.pos.ui

import android.graphics.Color
import android.os.Bundle
import android.text.InputType
import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import android.widget.ArrayAdapter
import android.widget.EditText
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.TextView
import android.widget.Toast
import androidx.appcompat.app.AlertDialog
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat
import androidx.lifecycle.lifecycleScope
import androidx.recyclerview.widget.GridLayoutManager
import androidx.recyclerview.widget.LinearLayoutManager
import androidx.recyclerview.widget.RecyclerView
import com.onyxpro.pos.R
import com.onyxpro.pos.data.LocalPosRepository
import com.onyxpro.pos.data.RepoResult
import com.onyxpro.pos.databinding.ActivityPosInvoiceBinding
import com.onyxpro.pos.databinding.ItemCartLineBinding
import com.onyxpro.pos.databinding.ItemPickerRowBinding
import com.onyxpro.pos.model.*
import com.onyxpro.pos.network.SessionManager
import com.onyxpro.pos.util.ImageUtils
import com.onyxpro.pos.util.NativeReceiptPrinter
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.util.Locale
import kotlin.math.abs
import kotlin.math.roundToLong

class PosInvoiceActivity : AppCompatActivity() {
    private lateinit var binding: ActivityPosInvoiceBinding
    private lateinit var session: SessionManager
    private lateinit var repo: LocalPosRepository
    private var allItems: List<ItemDto> = emptyList()
    private var customers: List<CustomerDto> = emptyList()
    private val cartLines = mutableListOf<CartLineUi>()

    data class CartLineUi(
        val item: ItemDto,
        val unit: ItemUnitDto,
        val unitPrice: Double,
        var qty: Double
    )

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        binding = ActivityPosInvoiceBinding.inflate(layoutInflater)
        setContentView(binding.root)
        session = SessionManager(this)
        repo = LocalPosRepository(this)

        binding.btnBack.setOnClickListener { finish() }
        binding.rvItemPicker.layoutManager = GridLayoutManager(this, 3)
        binding.rvCartLines.layoutManager = LinearLayoutManager(this)

        binding.spinnerPaymentMethod.adapter = ArrayAdapter(
            this,
            android.R.layout.simple_spinner_dropdown_item,
            listOf("نقداً (Cash)", "آجل على عميل (Credit)", "بطاقة شبكة (Card)")
        )

        binding.btnSearchItem.setOnClickListener {
            loadItems(binding.etSearchItem.text?.toString()?.trim())
        }

        binding.btnSaveAndPrint.setOnClickListener { submitInvoice(autoPrint = true) }
        binding.btnSaveOnly.setOnClickListener { submitInvoice(autoPrint = false) }

        loadItems(null)
        loadCustomers()
    }

    private fun loadItems(query: String?) {
        lifecycleScope.launch {
            try {
                val res = withContext(Dispatchers.IO) {
                    repo.getItems(query)
                }
                allItems = res.items
                bindGalleryPicker()
            } catch (_: Exception) {
                Toast.makeText(this@PosInvoiceActivity, "خطأ في تحميل الأصناف", Toast.LENGTH_SHORT).show()
            }
        }
    }

    private fun bindGalleryPicker() {
        val qtyByItem = cartLines.groupBy { it.item.id }.mapValues { (_, list) ->
            list.sumOf { it.qty }
        }
        binding.rvItemPicker.adapter = PickerAdapter(
            items = allItems,
            cartQuantities = qtyByItem,
            currencyCode = session.getBranding()?.defaultCurrencyCode ?: "YER",
            onTap = { item -> addToCart(item) },
            onLongPress = { item -> showGalleryQuickPreview(item) }
        )
    }

    private fun loadCustomers() {
        lifecycleScope.launch {
            runCatching {
                val list = withContext(Dispatchers.IO) {
                    repo.getCustomers()
                }
                customers = list
                val names = listOf("عميل نقدي عام") + customers.map { "${it.id} - ${it.nameAr}" }
                binding.spinnerCustomer.adapter = ArrayAdapter(
                    this@PosInvoiceActivity,
                    android.R.layout.simple_spinner_dropdown_item,
                    names
                )
            }
        }
    }

    private fun round3(v: Double): Double = (v * 1000.0).roundToLong() / 1000.0

    private fun addToCart(item: ItemDto, customQty: Double? = null) {
        val unit = item.units.firstOrNull() ?: return
        val price = unit.prices["1"] ?: 0.0
        val step = customQty ?: if (item.isWeighted || unit.unitId.equals("KG", true)) 0.25 else 1.0
        val existing = cartLines.find { it.item.id == item.id && it.unit.unitId == unit.unitId }
        if (existing != null) {
            existing.qty = round3(existing.qty + step)
        } else {
            cartLines.add(CartLineUi(item, unit, price, round3(step)))
        }
        refreshCart()
    }

    private fun showGalleryQuickPreview(item: ItemDto) {
        val unit = item.units.firstOrNull() ?: return
        val price = unit.prices["1"] ?: 0.0
        val curr = session.getBranding()?.defaultCurrencyCode ?: "YER"
        val defaultQty = if (item.isWeighted || unit.unitId.equals("KG", true)) "0.25" else "1"
        val stockText = String.format(Locale.US, "%.3f", item.totalStock).trimEnd('0').trimEnd('.')

        val container = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(36, 20, 36, 12)
        }
        val bmp = ImageUtils.decodeLogoBitmap(item.imageUrl)
        if (bmp != null) {
            val img = ImageView(this).apply {
                layoutParams = LinearLayout.LayoutParams(
                    LinearLayout.LayoutParams.MATCH_PARENT,
                    440
                )
                scaleType = ImageView.ScaleType.CENTER_CROP
                setImageBitmap(bmp)
            }
            container.addView(img)
        }
        val tvInfo = TextView(this).apply {
            text = "السعر: ${String.format(Locale.US, "%,.2f %s", price, curr)}\nالرصيد المتاح: $stockText (${unit.unitNameAr})"
            textSize = 14f
            setPadding(0, 16, 0, 12)
        }
        val etQty = EditText(this).apply {
            hint = "الكمية المطلوب إضافتها"
            inputType = InputType.TYPE_CLASS_NUMBER or InputType.TYPE_NUMBER_FLAG_DECIMAL
            setText(defaultQty)
            setSelection(text.length)
        }
        container.addView(tvInfo)
        container.addView(etQty)

        AlertDialog.Builder(this)
            .setTitle(item.nameAr)
            .setView(container)
            .setPositiveButton("إضافة للسلة") { _, _ ->
                val q = round3(etQty.text?.toString()?.toDoubleOrNull() ?: 0.0)
                if (q > 0.0) {
                    addToCart(item, q)
                }
            }
            .setNegativeButton("إغلاق", null)
            .show()
    }

    private fun showEditQtyDialog(idx: Int) {
        if (idx !in cartLines.indices) return
        val line = cartLines[idx]
        val etQty = EditText(this).apply {
            inputType = InputType.TYPE_CLASS_NUMBER or InputType.TYPE_NUMBER_FLAG_DECIMAL
            setText(String.format(Locale.US, "%.3f", line.qty).trimEnd('0').trimEnd('.'))
            setSelection(text.length)
        }
        AlertDialog.Builder(this)
            .setTitle("تعديل الكمية: ${line.item.nameAr}")
            .setView(etQty)
            .setPositiveButton("تطبيق") { _, _ ->
                val entered = round3(etQty.text?.toString()?.toDoubleOrNull() ?: 0.0)
                if (entered <= 0.0) {
                    cartLines.removeAt(idx)
                } else {
                    line.qty = entered
                }
                refreshCart()
            }
            .setNegativeButton("إلغاء", null)
            .show()
    }

    private fun refreshCart() {
        binding.rvCartLines.adapter = CartAdapter(
            lines = cartLines,
            onDelta = { idx, delta ->
                if (idx !in cartLines.indices) return@CartAdapter
                val line = cartLines[idx]
                val step = if (line.item.isWeighted || line.unit.unitId.equals("KG", true)) 0.25 else 1.0
                val next = round3(line.qty + delta * step)
                if (next <= 0.0) {
                    cartLines.removeAt(idx)
                } else {
                    line.qty = next
                }
                refreshCart()
            },
            onEditQty = { idx -> showEditQtyDialog(idx) },
            onRemove = { idx ->
                if (idx !in cartLines.indices) return@CartAdapter
                cartLines.removeAt(idx)
                refreshCart()
            }
        )
        bindGalleryPicker()
        val total = cartLines.sumOf { it.qty * it.unitPrice }
        val curr = session.getBranding()?.defaultCurrencyCode ?: "YER"
        binding.tvNetTotal.text = String.format(Locale.US, "%,.2f %s", total, curr)
    }

    private fun submitInvoice(autoPrint: Boolean) {
        if (cartLines.isEmpty()) {
            Toast.makeText(this, "أضف صنفاً واحداً على الأقل", Toast.LENGTH_SHORT).show()
            return
        }
        val methodIdx = binding.spinnerPaymentMethod.selectedItemPosition
        val method = when (methodIdx) {
            1 -> "credit"
            2 -> "card"
            else -> "cash"
        }
        val custPos = binding.spinnerCustomer.selectedItemPosition
        val customerId = if (custPos > 0) customers.getOrNull(custPos - 1)?.id else null
        if (method == "credit" && customerId == null) {
            Toast.makeText(this, "اختر عميلاً للفاتورة الآجلة", Toast.LENGTH_SHORT).show()
            return
        }

        binding.progressPos.visibility = View.VISIBLE
        binding.btnSaveAndPrint.isEnabled = false
        binding.btnSaveOnly.isEnabled = false

        lifecycleScope.launch {
            try {
                val req = CreateInvoiceRequest(
                    lines = cartLines.map { CreateInvoiceLineRequest(it.item.id, it.unit.unitId, it.qty) },
                    paymentMethod = method,
                    customerId = customerId
                )
                val result = withContext(Dispatchers.IO) {
                    repo.createInvoice(session.getUser(), req)
                }
                when (result) {
                    is RepoResult.Success -> {
                        val savedInv = result.data
                        Toast.makeText(
                            this@PosInvoiceActivity,
                            "تم حفظ الفاتورة رقم ${savedInv.invoiceNo} وخصم المخزون محلياً",
                            Toast.LENGTH_LONG
                        ).show()
                        cartLines.clear()
                        refreshCart()
                        loadItems(binding.etSearchItem.text?.toString()?.trim())
                        loadCustomers()
                        if (autoPrint) {
                            NativeReceiptPrinter.printSalesInvoice(
                                this@PosInvoiceActivity,
                                session.getBranding(),
                                savedInv
                            )
                        }
                    }
                    is RepoResult.Error -> {
                        Toast.makeText(this@PosInvoiceActivity, result.message, Toast.LENGTH_LONG).show()
                    }
                }
            } catch (e: Exception) {
                Toast.makeText(
                    this@PosInvoiceActivity,
                    "خطأ في الحفظ المحلي: ${e.localizedMessage}",
                    Toast.LENGTH_SHORT
                ).show()
            } finally {
                binding.progressPos.visibility = View.GONE
                binding.btnSaveAndPrint.isEnabled = true
                binding.btnSaveOnly.isEnabled = true
            }
        }
    }

    private class PickerAdapter(
        private val items: List<ItemDto>,
        private val cartQuantities: Map<String, Double>,
        private val currencyCode: String,
        private val onTap: (ItemDto) -> Unit,
        private val onLongPress: (ItemDto) -> Unit
    ) : RecyclerView.Adapter<PickerAdapter.VH>() {
        class VH(val b: ItemPickerRowBinding) : RecyclerView.ViewHolder(b.root)

        private val tileTints = listOf(
            "#DBEAFE" to "#1D4ED8",
            "#D1FAE5" to "#047857",
            "#FEF3C7" to "#B45309",
            "#FCE7F3" to "#BE123C",
            "#E0E7FF" to "#4338CA",
            "#CFFAFE" to "#0E7490"
        )

        override fun onCreateViewHolder(parent: ViewGroup, viewType: Int) =
            VH(ItemPickerRowBinding.inflate(LayoutInflater.from(parent.context), parent, false))

        override fun getItemCount() = items.size

        override fun onBindViewHolder(holder: VH, position: Int) {
            val it = items[position]
            val u = it.units.firstOrNull()
            val price = u?.prices?.get("1") ?: 0.0
            val stockText = String.format(Locale.US, "%.3f", it.totalStock).trimEnd('0').trimEnd('.')

            val bmp = ImageUtils.decodeLogoBitmap(it.imageUrl)
            if (bmp != null) {
                holder.b.ivPickerPhoto.setImageBitmap(bmp)
                holder.b.ivPickerPhoto.visibility = View.VISIBLE
                holder.b.tvPickerFallbackIcon.visibility = View.GONE
            } else {
                holder.b.ivPickerPhoto.visibility = View.GONE
                holder.b.tvPickerFallbackIcon.visibility = View.VISIBLE
                val (bgHex, fgHex) = tileTints[abs(it.id.hashCode()) % tileTints.size]
                holder.b.tvPickerFallbackIcon.setBackgroundColor(Color.parseColor(bgHex))
                holder.b.tvPickerFallbackIcon.setTextColor(Color.parseColor(fgHex))
                holder.b.tvPickerFallbackIcon.text = it.nameAr.trim().take(2).ifEmpty { "📦" }
            }

            holder.b.tvPickerName.text = it.nameAr
            holder.b.tvPickerMeta.text = "${String.format(Locale.US, "%,.0f", price)} $currencyCode"
            holder.b.tvPickerStockBadge.text = if (it.totalStock <= 0.0) "نافد" else "$stockText ${u?.unitNameAr ?: ""}"

            val inCartQty = cartQuantities[it.id] ?: 0.0
            val ctx = holder.itemView.context
            if (inCartQty > 0.0) {
                val qtyStr = String.format(Locale.US, "%.3f", inCartQty).trimEnd('0').trimEnd('.')
                holder.b.tvPickerSelectedQty.text = qtyStr
                holder.b.tvPickerSelectedQty.visibility = View.VISIBLE
                holder.b.cardGalleryTile.strokeColor = ContextCompat.getColor(ctx, R.color.blue_700)
                holder.b.cardGalleryTile.strokeWidth = 6
            } else {
                holder.b.tvPickerSelectedQty.visibility = View.GONE
                holder.b.cardGalleryTile.strokeColor = ContextCompat.getColor(ctx, R.color.slate_200)
                holder.b.cardGalleryTile.strokeWidth = 2
            }

            holder.b.cardGalleryTile.setOnClickListener {
                val pos = holder.bindingAdapterPosition
                if (pos != RecyclerView.NO_POSITION) onTap(items[pos])
            }
            holder.b.cardGalleryTile.setOnLongClickListener {
                val pos = holder.bindingAdapterPosition
                if (pos != RecyclerView.NO_POSITION) onLongPress(items[pos])
                true
            }
        }
    }

    private class CartAdapter(
        private val lines: List<CartLineUi>,
        private val onDelta: (Int, Int) -> Unit,
        private val onEditQty: (Int) -> Unit,
        private val onRemove: (Int) -> Unit
    ) : RecyclerView.Adapter<CartAdapter.VH>() {
        class VH(val b: ItemCartLineBinding) : RecyclerView.ViewHolder(b.root)

        override fun onCreateViewHolder(parent: ViewGroup, viewType: Int) =
            VH(ItemCartLineBinding.inflate(LayoutInflater.from(parent.context), parent, false))

        override fun getItemCount() = lines.size

        override fun onBindViewHolder(holder: VH, position: Int) {
            val line = lines[position]
            holder.b.tvCartItemName.text = "${line.item.nameAr} (${line.unit.unitNameAr})"
            holder.b.tvCartUnitPrice.text = "سعر الوحدة: ${String.format(Locale.US, "%,.2f", line.unitPrice)}"
            holder.b.tvCartQty.text = String.format(Locale.US, "%.3f", line.qty).trimEnd('0').trimEnd('.')
            holder.b.tvCartLineNet.text = String.format(Locale.US, "%,.2f", line.qty * line.unitPrice)
            holder.b.tvCartQty.setOnClickListener {
                val pos = holder.bindingAdapterPosition
                if (pos != RecyclerView.NO_POSITION) onEditQty(pos)
            }
            holder.b.btnQtyPlus.setOnClickListener {
                val pos = holder.bindingAdapterPosition
                if (pos != RecyclerView.NO_POSITION) onDelta(pos, 1)
            }
            holder.b.btnQtyMinus.setOnClickListener {
                val pos = holder.bindingAdapterPosition
                if (pos != RecyclerView.NO_POSITION) onDelta(pos, -1)
            }
            holder.b.btnRemoveLine.setOnClickListener {
                val pos = holder.bindingAdapterPosition
                if (pos != RecyclerView.NO_POSITION) onRemove(pos)
            }
        }
    }
}
