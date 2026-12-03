package com.onyxpro.pos.ui

import android.os.Bundle
import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import android.widget.ArrayAdapter
import android.widget.Toast
import androidx.appcompat.app.AppCompatActivity
import androidx.lifecycle.lifecycleScope
import androidx.recyclerview.widget.LinearLayoutManager
import androidx.recyclerview.widget.RecyclerView
import com.onyxpro.pos.databinding.ActivityPosInvoiceBinding
import com.onyxpro.pos.databinding.ItemCartLineBinding
import com.onyxpro.pos.databinding.ItemPickerRowBinding
import com.onyxpro.pos.model.*
import com.onyxpro.pos.network.ApiClient
import com.onyxpro.pos.network.SessionManager
import com.onyxpro.pos.util.NativeReceiptPrinter
import kotlinx.coroutines.launch
import java.util.Locale
import kotlin.math.roundToInt

class PosInvoiceActivity : AppCompatActivity() {
    private lateinit var binding: ActivityPosInvoiceBinding
    private lateinit var session: SessionManager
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

        binding.btnBack.setOnClickListener { finish() }
        binding.rvItemPicker.layoutManager = LinearLayoutManager(this)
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
                val res = ApiClient.create(session).getItems(query)
                if (res.isSuccessful && res.body()?.ok == true) {
                    allItems = res.body()!!.items
                    binding.rvItemPicker.adapter = PickerAdapter(allItems) { item ->
                        addToCart(item)
                    }
                }
            } catch (_: Exception) {
                Toast.makeText(this@PosInvoiceActivity, "خطأ في تحميل الأصناف", Toast.LENGTH_SHORT).show()
            }
        }
    }

    private fun loadCustomers() {
        lifecycleScope.launch {
            runCatching {
                val res = ApiClient.create(session).getCustomers()
                if (res.isSuccessful && res.body()?.ok == true) {
                    customers = res.body()!!.customers
                    val names = listOf("عميل نقدي عام") + customers.map { "${it.id} - ${it.nameAr}" }
                    binding.spinnerCustomer.adapter = ArrayAdapter(
                        this@PosInvoiceActivity,
                        android.R.layout.simple_spinner_dropdown_item,
                        names
                    )
                }
            }
        }
    }

    private fun addToCart(item: ItemDto) {
        val unit = item.units.firstOrNull() ?: return
        val price = unit.prices["1"] ?: 0.0
        val step = if (item.isWeighted || unit.unitId.equals("KG", true)) 0.25 else 1.0
        val existing = cartLines.find { it.item.id == item.id && it.unit.unitId == unit.unitId }
        if (existing != null) {
            existing.qty = ((existing.qty + step) * 1000.0).roundToInt() / 1000.0
        } else {
            cartLines.add(CartLineUi(item, unit, price, step))
        }
        refreshCart()
    }

    private fun refreshCart() {
        binding.rvCartLines.adapter = CartAdapter(
            lines = cartLines,
            onDelta = { idx, delta ->
                val line = cartLines[idx]
                val step = if (line.item.isWeighted || line.unit.unitId.equals("KG", true)) 0.25 else 1.0
                val next = ((line.qty + delta * step) * 1000.0).roundToInt() / 1000.0
                if (next <= 0.0) {
                    cartLines.removeAt(idx)
                } else {
                    line.qty = next
                }
                refreshCart()
            },
            onRemove = { idx ->
                cartLines.removeAt(idx)
                refreshCart()
            }
        )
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
                val res = ApiClient.create(session).createInvoice(req)
                if (res.isSuccessful && res.body()?.ok == true) {
                    val savedInv = res.body()!!.invoice!!
                    Toast.makeText(
                        this@PosInvoiceActivity,
                        "تم حفظ الفاتورة رقم ${savedInv.invoiceNo} وخصم المخزون",
                        Toast.LENGTH_LONG
                    ).show()
                    cartLines.clear()
                    refreshCart()
                    loadItems(binding.etSearchItem.text?.toString()?.trim())
                    if (autoPrint) {
                        NativeReceiptPrinter.printSalesInvoice(
                            this@PosInvoiceActivity,
                            session.getBranding(),
                            savedInv
                        )
                    }
                } else {
                    val msg = ApiClient.extractErrorMessage(res.errorBody()?.string(), "تعذر حفظ الفاتورة")
                    Toast.makeText(this@PosInvoiceActivity, msg, Toast.LENGTH_LONG).show()
                }
            } catch (e: Exception) {
                Toast.makeText(this@PosInvoiceActivity, "خطأ شبكة: ${e.localizedMessage}", Toast.LENGTH_SHORT).show()
            } finally {
                binding.progressPos.visibility = View.GONE
                binding.btnSaveAndPrint.isEnabled = true
                binding.btnSaveOnly.isEnabled = true
            }
        }
    }

    private class PickerAdapter(
        private val items: List<ItemDto>,
        private val onAdd: (ItemDto) -> Unit
    ) : RecyclerView.Adapter<PickerAdapter.VH>() {
        class VH(val b: ItemPickerRowBinding) : RecyclerView.ViewHolder(b.root)

        override fun onCreateViewHolder(parent: ViewGroup, viewType: Int) =
            VH(ItemPickerRowBinding.inflate(LayoutInflater.from(parent.context), parent, false))

        override fun getItemCount() = items.size

        override fun onBindViewHolder(holder: VH, position: Int) {
            val it = items[position]
            val u = it.units.firstOrNull()
            val price = u?.prices?.get("1") ?: 0.0
            holder.b.tvPickerName.text = it.nameAr
            holder.b.tvPickerMeta.text =
                "السعر: ${String.format(Locale.US, "%,.2f", price)} · الرصيد: ${String.format(Locale.US, "%.2f", it.totalStock)} (${u?.unitNameAr ?: ""})"
            holder.b.btnAddItem.setOnClickListener { _ -> onAdd(it) }
        }
    }

    private class CartAdapter(
        private val lines: List<CartLineUi>,
        private val onDelta: (Int, Int) -> Unit,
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
            holder.b.tvCartQty.text = String.format(Locale.US, "%.2f", line.qty).trimEnd('0').trimEnd('.')
            holder.b.tvCartLineNet.text = String.format(Locale.US, "%,.2f", line.qty * line.unitPrice)
            holder.b.btnQtyPlus.setOnClickListener { onDelta(holder.bindingAdapterPosition, 1) }
            holder.b.btnQtyMinus.setOnClickListener { onDelta(holder.bindingAdapterPosition, -1) }
            holder.b.btnRemoveLine.setOnClickListener { onRemove(holder.bindingAdapterPosition) }
        }
    }
}
