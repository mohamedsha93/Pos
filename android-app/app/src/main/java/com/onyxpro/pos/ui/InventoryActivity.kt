package com.onyxpro.pos.ui

import android.os.Bundle
import android.text.Editable
import android.text.InputType
import android.text.TextWatcher
import android.view.LayoutInflater
import android.view.ViewGroup
import android.widget.CheckBox
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.Toast
import androidx.appcompat.app.AlertDialog
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat
import androidx.lifecycle.lifecycleScope
import androidx.recyclerview.widget.LinearLayoutManager
import androidx.recyclerview.widget.RecyclerView
import com.onyxpro.pos.R
import com.onyxpro.pos.databinding.ActivityInventoryBinding
import com.onyxpro.pos.databinding.ItemInventoryRowBinding
import com.onyxpro.pos.model.*
import com.onyxpro.pos.network.ApiClient
import com.onyxpro.pos.network.SessionManager
import kotlinx.coroutines.launch
import java.util.Locale

class InventoryActivity : AppCompatActivity() {
    private lateinit var binding: ActivityInventoryBinding
    private lateinit var session: SessionManager
    private var allItems: List<ItemDto> = emptyList()

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        binding = ActivityInventoryBinding.inflate(layoutInflater)
        setContentView(binding.root)
        session = SessionManager(this)

        binding.btnBack.setOnClickListener { finish() }
        binding.rvInventory.layoutManager = LinearLayoutManager(this)
        binding.btnAddItem.setOnClickListener { showAddItemDialog() }
        binding.etSearchInventory.addTextChangedListener(object : TextWatcher {
            override fun beforeTextChanged(s: CharSequence?, start: Int, count: Int, after: Int) {}
            override fun onTextChanged(s: CharSequence?, start: Int, before: Int, count: Int) {
                renderFiltered()
            }
            override fun afterTextChanged(s: Editable?) {}
        })

        loadInventory()
    }

    private fun loadInventory() {
        lifecycleScope.launch {
            try {
                val res = ApiClient.create(session).getItems()
                if (res.isSuccessful && res.body()?.ok == true) {
                    val body = res.body()!!
                    allItems = body.items
                    val alerts = body.alerts
                    binding.tvInventoryStats.text =
                        "الأصناف: ${allItems.size} · تحت حد الطلب: ${alerts?.lowStockCount ?: 0} · نافد: ${alerts?.outOfStockCount ?: 0}"
                    renderFiltered()
                }
            } catch (_: Exception) {
                Toast.makeText(this@InventoryActivity, "تعذر تحميل المخزون", Toast.LENGTH_SHORT).show()
            }
        }
    }

    private fun renderFiltered() {
        val q = binding.etSearchInventory.text?.toString()?.trim()?.lowercase().orEmpty()
        val list = allItems.filter {
            q.isEmpty() || it.nameAr.lowercase().contains(q) || it.id.lowercase().contains(q)
        }
        binding.rvInventory.adapter = InvAdapter(list) { item ->
            showEditItemDialog(item)
        }
    }

    private fun showAddItemDialog() {
        val box = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(40, 20, 40, 10)
        }
        val etName = EditText(this).apply { hint = "اسم الصنف بالعربي" }
        val etUnit = EditText(this).apply { hint = "اسم الوحدة (مثلاً: كيلو جرام أو حبة)"; setText("كيلو جرام") }
        val etCost = EditText(this).apply {
            hint = "سعر التكلفة للوحدة الأساسية"
            inputType = InputType.TYPE_CLASS_NUMBER or InputType.TYPE_NUMBER_FLAG_DECIMAL
        }
        val etPrice = EditText(this).apply {
            hint = "سعر البيع (التجزئة)"
            inputType = InputType.TYPE_CLASS_NUMBER or InputType.TYPE_NUMBER_FLAG_DECIMAL
        }
        val etQty = EditText(this).apply {
            hint = "الرصيد الافتتاحي"
            inputType = InputType.TYPE_CLASS_NUMBER or InputType.TYPE_NUMBER_FLAG_DECIMAL
            setText("0")
        }
        val etReorder = EditText(this).apply {
            hint = "حد الطلب للتنبيه"
            inputType = InputType.TYPE_CLASS_NUMBER or InputType.TYPE_NUMBER_FLAG_DECIMAL
            setText("10")
        }
        val cbWeighted = CheckBox(this).apply {
            text = "صنف موزون (بالكيلو جرام)"
            isChecked = true
        }
        listOf(etName, etUnit, etCost, etPrice, etQty, etReorder, cbWeighted).forEach { box.addView(it) }

        AlertDialog.Builder(this)
            .setTitle("إضافة صنف جديد")
            .setView(box)
            .setPositiveButton("حفظ الصنف") { _, _ ->
                val name = etName.text.toString().trim()
                val cost = etCost.text.toString().toDoubleOrNull() ?: 0.0
                val price = etPrice.text.toString().toDoubleOrNull() ?: 0.0
                val qty = etQty.text.toString().toDoubleOrNull() ?: 0.0
                val reorder = etReorder.text.toString().toDoubleOrNull() ?: 10.0
                val unitName = etUnit.text.toString().trim().ifEmpty { "حبة" }
                lifecycleScope.launch {
                    val res = ApiClient.create(session).createItem(
                        CreateItemRequest(
                            id = null,
                            nameAr = name,
                            nameEn = name,
                            cost = cost,
                            retailPrice = price,
                            unitNameAr = unitName,
                            factor = 1.0,
                            barcode = null,
                            initialStock = qty,
                            reorderLevel = reorder,
                            isWeighted = cbWeighted.isChecked
                        )
                    )
                    if (res.isSuccessful && res.body()?.ok == true) {
                        Toast.makeText(this@InventoryActivity, "تم حفظ الصنف بنجاح", Toast.LENGTH_SHORT).show()
                        loadInventory()
                    } else {
                        val msg = ApiClient.extractErrorMessage(res.errorBody()?.string(), "تعذر إضافة الصنف")
                        Toast.makeText(this@InventoryActivity, msg, Toast.LENGTH_LONG).show()
                    }
                }
            }
            .setNegativeButton("إلغاء", null)
            .show()
    }

    private fun showEditItemDialog(item: ItemDto) {
        val box = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(40, 20, 40, 10)
        }
        val etCost = EditText(this).apply {
            hint = "التكلفة"
            inputType = InputType.TYPE_CLASS_NUMBER or InputType.TYPE_NUMBER_FLAG_DECIMAL
            setText(item.cost.toString())
        }
        val etPrice = EditText(this).apply {
            hint = "سعر التجزئة"
            inputType = InputType.TYPE_CLASS_NUMBER or InputType.TYPE_NUMBER_FLAG_DECIMAL
            setText((item.units.firstOrNull()?.prices?.get("1") ?: 0.0).toString())
        }
        val etStock = EditText(this).apply {
            hint = "الرصيد الحالي"
            inputType = InputType.TYPE_CLASS_NUMBER or InputType.TYPE_NUMBER_FLAG_DECIMAL
            setText(item.totalStock.toString())
        }
        val etReorder = EditText(this).apply {
            hint = "حد الطلب"
            inputType = InputType.TYPE_CLASS_NUMBER or InputType.TYPE_NUMBER_FLAG_DECIMAL
            setText(item.reorderLevel.toString())
        }
        listOf(etCost, etPrice, etStock, etReorder).forEach { box.addView(it) }

        AlertDialog.Builder(this)
            .setTitle("تعديل: ${item.nameAr}")
            .setView(box)
            .setPositiveButton("تحديث") { _, _ ->
                lifecycleScope.launch {
                    val res = ApiClient.create(session).updateItem(
                        item.id,
                        UpdateItemRequest(
                            newCost = etCost.text.toString().toDoubleOrNull(),
                            newRetailPrice = etPrice.text.toString().toDoubleOrNull(),
                            newWarehouseStock = etStock.text.toString().toDoubleOrNull(),
                            newReorderLevel = etReorder.text.toString().toDoubleOrNull(),
                            reason = "تحديث من تطبيق الأندرويد"
                        )
                    )
                    if (res.isSuccessful && res.body()?.ok == true) {
                        Toast.makeText(this@InventoryActivity, "تم تحديث الصنف", Toast.LENGTH_SHORT).show()
                        loadInventory()
                    } else {
                        val msg = ApiClient.extractErrorMessage(res.errorBody()?.string(), "فشل التحديث")
                        Toast.makeText(this@InventoryActivity, msg, Toast.LENGTH_LONG).show()
                    }
                }
            }
            .setNegativeButton("إلغاء", null)
            .show()
    }

    private class InvAdapter(
        private val list: List<ItemDto>,
        private val onEdit: (ItemDto) -> Unit
    ) : RecyclerView.Adapter<InvAdapter.VH>() {
        class VH(val b: ItemInventoryRowBinding) : RecyclerView.ViewHolder(b.root)

        override fun onCreateViewHolder(parent: ViewGroup, viewType: Int) =
            VH(ItemInventoryRowBinding.inflate(LayoutInflater.from(parent.context), parent, false))

        override fun getItemCount() = list.size

        override fun onBindViewHolder(holder: VH, position: Int) {
            val it = list[position]
            val price = it.units.firstOrNull()?.prices?.get("1") ?: 0.0
            holder.b.tvInvItemName.text = "${it.id} - ${it.nameAr}"
            holder.b.tvInvItemDetails.text =
                "التكلفة: ${String.format(Locale.US, "%,.2f", it.cost)} · التجزئة: ${String.format(Locale.US, "%,.2f", price)}"
            holder.b.tvInvStockBadge.text =
                "الرصيد: ${String.format(Locale.US, "%.2f", it.totalStock)} (حد الطلب: ${it.reorderLevel})"
            val colorRes = when (it.stockStatus) {
                "out" -> R.color.rose_700
                "reorder" -> R.color.amber_700
                else -> R.color.emerald_700
            }
            holder.b.tvInvStockBadge.setTextColor(ContextCompat.getColor(holder.itemView.context, colorRes))
            holder.b.btnEditStockCost.setOnClickListener { _ -> onEdit(it) }
        }
    }
}
