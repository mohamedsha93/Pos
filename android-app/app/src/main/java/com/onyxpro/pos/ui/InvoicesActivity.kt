package com.onyxpro.pos.ui

import android.os.Bundle
import android.text.Editable
import android.text.InputType
import android.text.TextWatcher
import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import android.widget.ArrayAdapter
import android.widget.CheckBox
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.Spinner
import android.widget.TextView
import android.widget.Toast
import androidx.appcompat.app.AlertDialog
import androidx.appcompat.app.AppCompatActivity
import androidx.lifecycle.lifecycleScope
import androidx.recyclerview.widget.LinearLayoutManager
import androidx.recyclerview.widget.RecyclerView
import com.onyxpro.pos.data.LocalPosRepository
import com.onyxpro.pos.data.RepoResult
import com.onyxpro.pos.databinding.ActivityInvoicesBinding
import com.onyxpro.pos.databinding.ItemInvoiceRowBinding
import com.onyxpro.pos.model.SalesInvoiceDto
import com.onyxpro.pos.model.SalesReturnDto
import com.onyxpro.pos.model.SettleCreditRequest
import com.onyxpro.pos.network.SessionManager
import com.onyxpro.pos.util.NativeReceiptPrinter
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.util.Locale
import kotlin.math.max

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
            binding.rvInvoices.adapter = SalesAdapter(
                list = filtered,
                onPrint = { inv -> NativeReceiptPrinter.printSalesInvoice(this, session.getBranding(), inv) },
                onSettle = { inv -> showSettleCreditInvoiceDialog(inv) }
            )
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

    private fun showSettleCreditInvoiceDialog(inv: SalesInvoiceDto) {
        val custId = inv.payment?.customerId
        if (custId.isNullOrBlank()) {
            Toast.makeText(this, "الفاتورة غير مرتبطة بحساب عميل", Toast.LENGTH_SHORT).show()
            return
        }
        val remaining = max(0.0, inv.netTotal - inv.creditSettledAmount)
        if (remaining <= 0.0) {
            Toast.makeText(this, "تم تسديد هذه الفاتورة بالكامل", Toast.LENGTH_SHORT).show()
            return
        }

        val box = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(40, 20, 40, 10)
        }
        val tvInfo = TextView(this).apply {
            text = "العميل: ${inv.payment.customerName ?: custId}\nالمتبقي للسداد: ${String.format(Locale.US, "%,.2f %s", remaining, inv.currencyCode)}"
            textSize = 14f
            setPadding(0, 0, 0, 12)
        }
        val etAmount = EditText(this).apply {
            hint = "المبلغ المدفوع"
            inputType = InputType.TYPE_CLASS_NUMBER or InputType.TYPE_NUMBER_FLAG_DECIMAL
            setText(String.format(Locale.US, "%.2f", remaining))
        }
        val spMethod = Spinner(this).apply {
            adapter = ArrayAdapter(
                this@InvoicesActivity,
                android.R.layout.simple_spinner_dropdown_item,
                listOf("تحصيل نقدي (الصندوق)", "تحويل بنكي / شبكة")
            )
        }
        val etNotes = EditText(this).apply { hint = "ملاحظات السند" }
        val cbPrint = CheckBox(this).apply {
            text = "طباعة سند قبض حراري"
            isChecked = true
        }
        listOf(tvInfo, etAmount, spMethod, etNotes, cbPrint).forEach { box.addView(it) }

        AlertDialog.Builder(this)
            .setTitle("تسديد فاتورة آجلة #${inv.invoiceNo}")
            .setView(box)
            .setPositiveButton("اعتماد السداد") { _, _ ->
                val amt = etAmount.text.toString().toDoubleOrNull() ?: 0.0
                val method = if (spMethod.selectedItemPosition == 1) "bank" else "cash"
                val notes = etNotes.text.toString().trim()

                lifecycleScope.launch {
                    val result = withContext(Dispatchers.IO) {
                        repo.settleCustomerCredit(
                            session.getUser(),
                            SettleCreditRequest(
                                customerId = custId,
                                invoiceNo = inv.invoiceNo,
                                amount = amt,
                                paymentMethod = method,
                                notes = notes
                            )
                        )
                    }
                    when (result) {
                        is RepoResult.Success -> {
                            Toast.makeText(
                                this@InvoicesActivity,
                                "تم تسديد الفاتورة بنجاح (سند ${result.data.receiptNo})",
                                Toast.LENGTH_LONG
                            ).show()
                            loadDocs()
                            if (cbPrint.isChecked) {
                                NativeReceiptPrinter.printCreditReceipt(
                                    this@InvoicesActivity,
                                    session.getBranding(),
                                    result.data
                                )
                            }
                        }
                        is RepoResult.Error -> {
                            Toast.makeText(this@InvoicesActivity, result.message, Toast.LENGTH_LONG).show()
                        }
                    }
                }
            }
            .setNegativeButton("إلغاء", null)
            .show()
    }

    private class SalesAdapter(
        private val list: List<SalesInvoiceDto>,
        private val onPrint: (SalesInvoiceDto) -> Unit,
        private val onSettle: (SalesInvoiceDto) -> Unit
    ) : RecyclerView.Adapter<SalesAdapter.VH>() {
        class VH(val b: ItemInvoiceRowBinding) : RecyclerView.ViewHolder(b.root)

        override fun onCreateViewHolder(parent: ViewGroup, viewType: Int) =
            VH(ItemInvoiceRowBinding.inflate(LayoutInflater.from(parent.context), parent, false))

        override fun getItemCount() = list.size

        override fun onBindViewHolder(holder: VH, position: Int) {
            val inv = list[position]
            val isCredit = inv.payment?.method == "credit"
            val rem = max(0.0, inv.netTotal - inv.creditSettledAmount)
            val statusPart = if (isCredit) {
                if (rem <= 0.01) " · آجل (مسدد بالكامل)" else " · آجل (متبقي: ${String.format(Locale.US, "%,.2f", rem)})"
            } else {
                ""
            }
            holder.b.tvDocNo.text = "فاتورة #${inv.invoiceNo}"
            holder.b.tvDocMeta.text = "${inv.date} ${inv.time} · ${inv.payment?.customerName ?: "عميل نقدي"}$statusPart"
            holder.b.tvDocTotal.text = String.format(Locale.US, "%,.2f %s", inv.netTotal, inv.currencyCode)
            holder.b.btnSettleDoc.visibility = if (isCredit && rem > 0.01) View.VISIBLE else View.GONE
            holder.b.btnSettleDoc.setOnClickListener {
                val pos = holder.bindingAdapterPosition
                if (pos != RecyclerView.NO_POSITION) onSettle(list[pos])
            }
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
            holder.b.btnSettleDoc.visibility = View.GONE
            holder.b.btnPrintDoc.setOnClickListener {
                val pos = holder.bindingAdapterPosition
                if (pos != RecyclerView.NO_POSITION) onPrint(list[pos])
            }
        }
    }
}
