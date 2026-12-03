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
import com.onyxpro.pos.data.LocalPosRepository
import com.onyxpro.pos.data.RepoResult
import com.onyxpro.pos.databinding.ActivitySalesReturnBinding
import com.onyxpro.pos.databinding.ItemInvoiceRowBinding
import com.onyxpro.pos.model.*
import com.onyxpro.pos.network.SessionManager
import com.onyxpro.pos.util.NativeReceiptPrinter
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.util.Locale

class SalesReturnActivity : AppCompatActivity() {
    private lateinit var binding: ActivitySalesReturnBinding
    private lateinit var session: SessionManager
    private lateinit var repo: LocalPosRepository
    private var items: List<ItemDto> = emptyList()

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        binding = ActivitySalesReturnBinding.inflate(layoutInflater)
        setContentView(binding.root)
        session = SessionManager(this)
        repo = LocalPosRepository(this)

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
                val (itemsList, returnsList) = withContext(Dispatchers.IO) {
                    repo.getItems().items to repo.getReturns()
                }
                items = itemsList
                val labels = items.map { "${it.id} - ${it.nameAr}" }
                binding.spinnerReturnItem.adapter = ArrayAdapter(
                    this@SalesReturnActivity,
                    android.R.layout.simple_spinner_dropdown_item,
                    labels
                )
                binding.rvReturns.adapter = ReturnsAdapter(returnsList) { ret ->
                    NativeReceiptPrinter.printSalesReturn(
                        this@SalesReturnActivity,
                        session.getBranding(),
                        ret
                    )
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
                val result = withContext(Dispatchers.IO) {
                    repo.createReturn(
                        session.getUser(),
                        CreateReturnRequest(
                            originalInvoiceNo = origNo,
                            paymentMethod = method,
                            customerId = null,
                            notes = notes,
                            lines = listOf(CreateInvoiceLineRequest(item.id, unitId, qty))
                        )
                    )
                }
                when (result) {
                    is RepoResult.Success -> {
                        val savedRet = result.data
                        Toast.makeText(
                            this@SalesReturnActivity,
                            "تم حفظ المردود ${savedRet.returnNo} وإعادة الكمية للمخزون",
                            Toast.LENGTH_LONG
                        ).show()
                        binding.etReturnQty.setText("")
                        binding.etReturnNotes.setText("")
                        loadData()
                        if (autoPrint) {
                            NativeReceiptPrinter.printSalesReturn(
                                this@SalesReturnActivity,
                                session.getBranding(),
                                savedRet
                            )
                        }
                    }
                    is RepoResult.Error -> {
                        Toast.makeText(this@SalesReturnActivity, result.message, Toast.LENGTH_LONG).show()
                    }
                }
            } catch (e: Exception) {
                Toast.makeText(this@SalesReturnActivity, "تعذر حفظ المردود محلياً", Toast.LENGTH_SHORT).show()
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
            holder.b.btnPrintDoc.setOnClickListener {
                val pos = holder.bindingAdapterPosition
                if (pos != RecyclerView.NO_POSITION) onPrint(list[pos])
            }
        }
    }
}
