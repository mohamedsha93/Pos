package com.onyxpro.pos.ui

import android.os.Bundle
import android.view.LayoutInflater
import android.view.ViewGroup
import android.widget.ArrayAdapter
import android.widget.Toast
import androidx.appcompat.app.AppCompatActivity
import androidx.lifecycle.lifecycleScope
import androidx.recyclerview.widget.LinearLayoutManager
import androidx.recyclerview.widget.RecyclerView
import com.onyxpro.pos.databinding.ActivitySalesReturnBinding
import com.onyxpro.pos.databinding.ItemInvoiceRowBinding
import com.onyxpro.pos.model.*
import com.onyxpro.pos.network.ApiClient
import com.onyxpro.pos.network.SessionManager
import com.onyxpro.pos.util.NativeReceiptPrinter
import kotlinx.coroutines.launch
import java.util.Locale

class SalesReturnActivity : AppCompatActivity() {
    private lateinit var binding: ActivitySalesReturnBinding
    private lateinit var session: SessionManager
    private var items: List<ItemDto> = emptyList()

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        binding = ActivitySalesReturnBinding.inflate(layoutInflater)
        setContentView(binding.root)
        session = SessionManager(this)

        binding.btnBack.setOnClickListener { finish() }
        binding.rvReturns.layoutManager = LinearLayoutManager(this)
        binding.spinnerReturnMethod.adapter = ArrayAdapter(
            this,
            android.R.layout.simple_spinner_dropdown_item,
            listOf("مرتجع نقدي (Cash)", "تخفيض ذمة آجل (Credit)")
        )

        binding.btnSubmitReturnPrint.setOnClickListener { submitReturn(autoPrint = true) }
        binding.btnSubmitReturnOnly.setOnClickListener { submitReturn(autoPrint = false) }

        loadData()
    }

    private fun loadData() {
        lifecycleScope.launch {
            runCatching {
                val api = ApiClient.create(session)
                val itemsRes = api.getItems()
                if (itemsRes.isSuccessful && itemsRes.body()?.ok == true) {
                    items = itemsRes.body()!!.items
                    val labels = items.map { "${it.id} - ${it.nameAr}" }
                    binding.spinnerReturnItem.adapter = ArrayAdapter(
                        this@SalesReturnActivity,
                        android.R.layout.simple_spinner_dropdown_item,
                        labels
                    )
                }
                val retRes = api.getReturns()
                if (retRes.isSuccessful && retRes.body()?.ok == true) {
                    binding.rvReturns.adapter = ReturnsAdapter(retRes.body()!!.returns) { ret ->
                        NativeReceiptPrinter.printSalesReturn(
                            this@SalesReturnActivity,
                            session.getBranding(),
                            ret
                        )
                    }
                }
            }
        }
    }

    private fun submitReturn(autoPrint: Boolean) {
        val pos = binding.spinnerReturnItem.selectedItemPosition
        val item = items.getOrNull(pos)
        if (item == null) {
            Toast.makeText(this, "لا توجد أصناف متاحة للإرجاع", Toast.LENGTH_SHORT).show()
            return
        }
        val unitId = item.units.firstOrNull()?.unitId ?: "PCS"
        val qty = binding.etReturnQty.text?.toString()?.toDoubleOrNull() ?: 0.0
        if (qty <= 0.0) {
            Toast.makeText(this, "أدخل كمية مرتجعة صحيحة", Toast.LENGTH_SHORT).show()
            return
        }
        val method = if (binding.spinnerReturnMethod.selectedItemPosition == 1) "credit" else "cash"
        val origNo = binding.etOrigInvoiceNo.text?.toString()?.trim()?.ifEmpty { null }
        val notes = binding.etReturnNotes.text?.toString()?.trim().orEmpty()

        lifecycleScope.launch {
            try {
                val res = ApiClient.create(session).createReturn(
                    CreateReturnRequest(
                        originalInvoiceNo = origNo,
                        paymentMethod = method,
                        customerId = null,
                        notes = notes,
                        lines = listOf(CreateInvoiceLineRequest(item.id, unitId, qty))
                    )
                )
                if (res.isSuccessful && res.body()?.ok == true) {
                    val savedRet = res.body()!!.salesReturn!!
                    Toast.makeText(
                        this@SalesReturnActivity,
                        "تم حفظ المردود ${savedRet.returnNo} وإعادة الكمية للمخزون",
                        Toast.LENGTH_LONG
                    ).show()
                    loadData()
                    if (autoPrint) {
                        NativeReceiptPrinter.printSalesReturn(
                            this@SalesReturnActivity,
                            session.getBranding(),
                            savedRet
                        )
                    }
                } else {
                    val msg = ApiClient.extractErrorMessage(res.errorBody()?.string(), "تعذر حفظ المردود")
                    Toast.makeText(this@SalesReturnActivity, msg, Toast.LENGTH_LONG).show()
                }
            } catch (e: Exception) {
                Toast.makeText(this@SalesReturnActivity, "خطأ شبكة", Toast.LENGTH_SHORT).show()
            }
        }
    }

    private class ReturnsAdapter(
        private val list: List<SalesReturnDto>,
        private val onPrint: (SalesReturnDto) -> Unit
    ) : RecyclerView.Adapter<ReturnsAdapter.VH>() {
        class VH(val b: ItemInvoiceRowBinding) : RecyclerView.ViewHolder(b.root)

        override fun onCreateViewHolder(parent: ViewGroup, viewType: Int) =
            VH(ItemInvoiceRowBinding.inflate(LayoutInflater.from(parent.context), parent, false))

        override fun getItemCount() = list.size

        override fun onBindViewHolder(holder: VH, position: Int) {
            val r = list[position]
            holder.b.tvDocNo.text = r.returnNo
            holder.b.tvDocMeta.text = "${r.date} · ${r.userName}"
            holder.b.tvDocTotal.text = String.format(Locale.US, "%,.2f %s", r.netTotal, r.currencyCode)
            holder.b.btnPrintDoc.setOnClickListener { onPrint(r) }
        }
    }
}
