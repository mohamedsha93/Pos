package com.onyxpro.pos.ui

import android.os.Bundle
import android.text.Editable
import android.text.TextWatcher
import android.view.LayoutInflater
import android.view.ViewGroup
import android.widget.Toast
import androidx.appcompat.app.AppCompatActivity
import androidx.lifecycle.lifecycleScope
import androidx.recyclerview.widget.LinearLayoutManager
import androidx.recyclerview.widget.RecyclerView
import com.onyxpro.pos.data.LocalPosRepository
import com.onyxpro.pos.databinding.ActivityInvoicesBinding
import com.onyxpro.pos.databinding.ItemInvoiceRowBinding
import com.onyxpro.pos.model.SalesInvoiceDto
import com.onyxpro.pos.model.SalesReturnDto
import com.onyxpro.pos.network.SessionManager
import com.onyxpro.pos.util.NativeReceiptPrinter
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.util.Locale

class InvoicesActivity : AppCompatActivity() {
    private lateinit var binding: ActivityInvoicesBinding
    private lateinit var session: SessionManager
    private lateinit var repo: LocalPosRepository
    private var showReturns = false
    private var invoices: List<SalesInvoiceDto> = emptyList()
    private var returns: List<SalesReturnDto> = emptyList()

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        binding = ActivityInvoicesBinding.inflate(layoutInflater)
        setContentView(binding.root)
        session = SessionManager(this)
        repo = LocalPosRepository(this)

        binding.btnBack.setOnClickListener { finish() }
        binding.rvInvoices.layoutManager = LinearLayoutManager(this)

        binding.btnTabSales.setOnClickListener {
            showReturns = false
            renderList()
        }
        binding.btnTabReturns.setOnClickListener {
            showReturns = true
            renderList()
        }
        binding.etSearchInvoices.addTextChangedListener(object : TextWatcher {
            override fun beforeTextChanged(s: CharSequence?, start: Int, count: Int, after: Int) {}
            override fun onTextChanged(s: CharSequence?, start: Int, before: Int, count: Int) {
                renderList()
            }
            override fun afterTextChanged(s: Editable?) {}
        })

        loadDocs()
    }

    private fun loadDocs() {
        lifecycleScope.launch {
            try {
                val (invList, retList) = withContext(Dispatchers.IO) {
                    repo.getInvoices() to repo.getReturns()
                }
                invoices = invList
                returns = retList
                renderList()
            } catch (_: Exception) {
                Toast.makeText(this@InvoicesActivity, "تعذر تحميل الفواتير", Toast.LENGTH_SHORT).show()
            }
        }
    }

    private fun renderList() {
        val q = binding.etSearchInvoices.text?.toString()?.trim()?.lowercase().orEmpty()
        if (!showReturns) {
            val filtered = invoices.filter {
                q.isEmpty() ||
                    it.invoiceNo.lowercase().contains(q) ||
                    (it.payment?.customerName ?: "").lowercase().contains(q)
            }
            binding.rvInvoices.adapter = SalesAdapter(filtered) { inv ->
                NativeReceiptPrinter.printSalesInvoice(this, session.getBranding(), inv)
            }
        } else {
            val filtered = returns.filter {
                q.isEmpty() ||
                    it.returnNo.lowercase().contains(q) ||
                    (it.customerName ?: "").lowercase().contains(q)
            }
            binding.rvInvoices.adapter = ReturnsAdapter(filtered) { ret ->
                NativeReceiptPrinter.printSalesReturn(this, session.getBranding(), ret)
            }
        }
    }

    private class SalesAdapter(
        private val list: List<SalesInvoiceDto>,
        private val onPrint: (SalesInvoiceDto) -> Unit
    ) : RecyclerView.Adapter<SalesAdapter.VH>() {
        class VH(val b: ItemInvoiceRowBinding) : RecyclerView.ViewHolder(b.root)

        override fun onCreateViewHolder(parent: ViewGroup, viewType: Int) =
            VH(ItemInvoiceRowBinding.inflate(LayoutInflater.from(parent.context), parent, false))

        override fun getItemCount() = list.size

        override fun onBindViewHolder(holder: VH, position: Int) {
            val inv = list[position]
            holder.b.tvDocNo.text = "فاتورة #${inv.invoiceNo}"
            holder.b.tvDocMeta.text = "${inv.date} ${inv.time} · ${inv.payment?.customerName ?: "عميل نقدي"}"
            holder.b.tvDocTotal.text = String.format(Locale.US, "%,.2f %s", inv.netTotal, inv.currencyCode)
            holder.b.btnPrintDoc.setOnClickListener {
                val pos = holder.bindingAdapterPosition
                if (pos != RecyclerView.NO_POSITION) onPrint(list[pos])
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
            val ret = list[position]
            holder.b.tvDocNo.text = "مردود #${ret.returnNo}"
            holder.b.tvDocMeta.text = "${ret.date} ${ret.time} · ${ret.customerName ?: "عميل نقدي"}"
            holder.b.tvDocTotal.text = String.format(Locale.US, "%,.2f %s", ret.netTotal, ret.currencyCode)
            holder.b.btnPrintDoc.setOnClickListener {
                val pos = holder.bindingAdapterPosition
                if (pos != RecyclerView.NO_POSITION) onPrint(list[pos])
            }
        }
    }
}
