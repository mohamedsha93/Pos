package com.onyxpro.pos.ui

import android.os.Bundle
import android.text.Editable
import android.text.InputType
import android.text.TextWatcher
import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import android.widget.Button
import android.widget.CheckBox
import android.widget.EditText
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.Toast
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AlertDialog
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat
import androidx.lifecycle.lifecycleScope
import androidx.recyclerview.widget.LinearLayoutManager
import androidx.recyclerview.widget.RecyclerView
import com.onyxpro.pos.R
import com.onyxpro.pos.data.LocalPosRepository
import com.onyxpro.pos.data.RepoResult
import com.onyxpro.pos.databinding.ActivityInventoryBinding
import com.onyxpro.pos.databinding.ItemInventoryRowBinding
import com.onyxpro.pos.model.*
import com.onyxpro.pos.util.ImageUtils
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.util.Locale

class InventoryActivity : AppCompatActivity() {
    private lateinit var binding: ActivityInventoryBinding
    private lateinit var repo: LocalPosRepository
    private var allItems: List<ItemDto> = emptyList()

    private var activeImagePreview: ImageView? = null
    private var activePickedImageUrl: String = ""

    private val pickItemPhotoLauncher =
        registerForActivityResult(ActivityResultContracts.GetContent()) { uri ->
            if (uri != null) {
                val encoded = ImageUtils.uriToResizedPngDataUrl(this, uri, maxDim = 360)
                if (encoded != null) {
                    activePickedImageUrl = encoded
                    activeImagePreview?.let { img ->
                        ImageUtils.bindStoreLogo(img, encoded)
                    }
                } else {
                    Toast.makeText(this, "تعذر قراءة الصورة المختارة", Toast.LENGTH_SHORT).show()
                }
            }
        }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        binding = ActivityInventoryBinding.inflate(layoutInflater)
        setContentView(binding.root)
        repo = LocalPosRepository(this)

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
                val res = withContext(Dispatchers.IO) {
                    repo.getItems()
                }
                allItems = res.items
                val alerts = res.alerts
                binding.tvInventoryStats.text =
                    "الأصناف: ${allItems.size} · تحت حد الطلب: ${alerts?.lowStockCount ?: 0} · نافد: ${alerts?.outOfStockCount ?: 0}"
                renderFiltered()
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

    private fun buildPhotoPickerSection(initialUrl: String): LinearLayout {
        activePickedImageUrl = initialUrl
        val section = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            setPadding(0, 8, 0, 12)
        }
        val ivPreview = ImageView(this).apply {
            layoutParams = LinearLayout.LayoutParams(120, 120)
            scaleType = ImageView.ScaleType.CENTER_CROP
            setBackgroundColor(ContextCompat.getColor(context, R.color.slate_100))
        }
        activeImagePreview = ivPreview
        if (initialUrl.isNotBlank()) {
            ImageUtils.bindStoreLogo(ivPreview, initialUrl)
        } else {
            ivPreview.visibility = View.GONE
        }
        val btnPick = Button(this).apply {
            text = "اختيار صورة"
            setOnClickListener { pickItemPhotoLauncher.launch("image/*") }
        }
        val btnClear = Button(this).apply {
            text = "حذف"
            setOnClickListener {
                activePickedImageUrl = ""
                ivPreview.setImageDrawable(null)
                ivPreview.visibility = View.GONE
            }
        }
        section.addView(ivPreview)
        section.addView(btnPick)
        section.addView(btnClear)
        return section
    }

    private fun showAddItemDialog() {
        val box = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(40, 20, 40, 10)
        }
        val photoSection = buildPhotoPickerSection("")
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
        box.addView(photoSection)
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
                val req = CreateItemRequest(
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
                    isWeighted = cbWeighted.isChecked,
                    imageUrl = activePickedImageUrl
                )
                saveItemRequest(req)
            }
            .setNegativeButton("إلغاء", null)
            .show()
    }

    private fun saveItemRequest(req: CreateItemRequest) {
        lifecycleScope.launch {
            val result = withContext(Dispatchers.IO) {
                repo.createItem(req)
            }
            when (result) {
                is RepoResult.Success -> {
                    Toast.makeText(this@InventoryActivity, "تم حفظ الصنف بنجاح", Toast.LENGTH_SHORT).show()
                    loadInventory()
                }
                is RepoResult.Error -> {
                    if (!req.allowBelowCost && result.message.contains("أقل من تكلفة الوحدة")) {
                        AlertDialog.Builder(this@InventoryActivity)
                            .setTitle("تنبيه تسعير")
                            .setMessage(result.message)
                            .setPositiveButton("تأكيد الحفظ رغم ذلك") { _, _ ->
                                saveItemRequest(req.copy(allowBelowCost = true))
                            }
                            .setNegativeButton("تراجع", null)
                            .show()
                    } else {
                        Toast.makeText(this@InventoryActivity, result.message, Toast.LENGTH_LONG).show()
                    }
                }
            }
        }
    }

    private fun showEditItemDialog(item: ItemDto) {
        val box = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(40, 20, 40, 10)
        }
        val photoSection = buildPhotoPickerSection(item.imageUrl)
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
            setText(String.format(Locale.US, "%.3f", item.totalStock).trimEnd('0').trimEnd('.'))
        }
        val etReorder = EditText(this).apply {
            hint = "حد الطلب"
            inputType = InputType.TYPE_CLASS_NUMBER or InputType.TYPE_NUMBER_FLAG_DECIMAL
            setText(item.reorderLevel.toString())
        }
        box.addView(photoSection)
        listOf(etCost, etPrice, etStock, etReorder).forEach { box.addView(it) }

        AlertDialog.Builder(this)
            .setTitle("تعديل: ${item.nameAr}")
            .setView(box)
            .setPositiveButton("تحديث") { _, _ ->
                lifecycleScope.launch {
                    val result = withContext(Dispatchers.IO) {
                        repo.updateItem(
                            item.id,
                            UpdateItemRequest(
                                newCost = etCost.text.toString().toDoubleOrNull(),
                                newRetailPrice = etPrice.text.toString().toDoubleOrNull(),
                                newWarehouseStock = etStock.text.toString().toDoubleOrNull(),
                                newReorderLevel = etReorder.text.toString().toDoubleOrNull(),
                                newImageUrl = activePickedImageUrl,
                                reason = "تحديث محلي من تطبيق الأندرويد"
                            )
                        )
                    }
                    when (result) {
                        is RepoResult.Success -> {
                            Toast.makeText(this@InventoryActivity, "تم تحديث الصنف", Toast.LENGTH_SHORT).show()
                            loadInventory()
                        }
                        is RepoResult.Error -> {
                            Toast.makeText(this@InventoryActivity, result.message, Toast.LENGTH_LONG).show()
                        }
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
            val stockText = String.format(Locale.US, "%.3f", it.totalStock).trimEnd('0').trimEnd('.')

            val bmp = ImageUtils.decodeLogoBitmap(it.imageUrl)
            if (bmp != null) {
                holder.b.ivInvThumb.setImageBitmap(bmp)
                holder.b.ivInvThumb.visibility = View.VISIBLE
            } else {
                holder.b.ivInvThumb.setImageDrawable(null)
                holder.b.ivInvThumb.visibility = View.VISIBLE
            }

            holder.b.tvInvItemName.text = "${it.id} - ${it.nameAr}"
            holder.b.tvInvItemDetails.text =
                "التكلفة: ${String.format(Locale.US, "%,.2f", it.cost)} · التجزئة: ${String.format(Locale.US, "%,.2f", price)}"
            holder.b.tvInvStockBadge.text =
                "الرصيد: $stockText (حد الطلب: ${it.reorderLevel})"
            val colorRes = when (it.stockStatus) {
                "out" -> R.color.rose_700
                "reorder" -> R.color.amber_700
                else -> R.color.emerald_700
            }
            holder.b.tvInvStockBadge.setTextColor(ContextCompat.getColor(holder.itemView.context, colorRes))
            holder.b.btnEditStockCost.setOnClickListener {
                val pos = holder.bindingAdapterPosition
                if (pos != RecyclerView.NO_POSITION) onEdit(list[pos])
            }
        }
    }
}
