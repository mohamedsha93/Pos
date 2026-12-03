package com.onyxpro.pos.ui

import android.os.Bundle
import android.text.Editable
import android.text.InputType
import android.text.TextWatcher
import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import android.widget.AdapterView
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
import com.onyxpro.pos.databinding.ActivityCustomersBinding
import com.onyxpro.pos.databinding.ItemCustomerRowBinding
import com.onyxpro.pos.model.CustomerDto
import com.onyxpro.pos.model.CustomerMutationRequest
import com.onyxpro.pos.model.SalesInvoiceDto
import com.onyxpro.pos.model.SettleCreditRequest
import com.onyxpro.pos.network.SessionManager
import com.onyxpro.pos.util.NativeReceiptPrinter
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.util.Locale
import kotlin.math.max

class CustomersActivity : AppCompatActivity() {
    private lateinit var binding: ActivityCustomersBinding
    private lateinit var session: SessionManager
    private lateinit var repo: LocalPosRepository
    private var allCustomers: List<CustomerDto> = emptyList()

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        binding = ActivityCustomersBinding.inflate(layoutInflater)
        setContentView(binding.root)
        session = SessionManager(this)
        repo = LocalPosRepository(this)

        binding.btnBack.setOnClickListener { finish() }
        binding.rvCustomers.layoutManager = LinearLayoutManager(this)
        binding.btnAddCustomer.setOnClickListener { showCustomerDialog(null) }
        binding.btnReceiptsHistory.setOnClickListener { showReceiptsHistoryDialog() }
        binding.etSearchCustomers.addTextChangedListener(object : TextWatcher {
            override fun beforeTextChanged(s: CharSequence?, start: Int, count: Int, after: Int) {}
            override fun onTextChanged(s: CharSequence?, start: Int, before: Int, count: Int) {
                renderFiltered()
            }
            override fun afterTextChanged(s: Editable?) {}
        })

        loadCustomers()
    }

    private fun loadCustomers() {
        lifecycleScope.launch {
            runCatching {
                allCustomers = withContext(Dispatchers.IO) {
                    repo.getCustomers()
                }
                renderFiltered()
            }
        }
    }

    private fun renderFiltered() {
        val q = binding.etSearchCustomers.text?.toString()?.trim()?.lowercase().orEmpty()
        val filtered = allCustomers.filter {
            q.isEmpty() ||
                it.nameAr.lowercase().contains(q) ||
                it.mobile.contains(q) ||
                it.id.lowercase().contains(q)
        }
        binding.rvCustomers.adapter = CustAdapter(
            list = filtered,
            onEdit = { cust -> showCustomerDialog(cust) },
            onSettle = { cust -> showCreditSettlementDialog(cust) }
        )
    }

    private fun showCreditSettlementDialog(customer: CustomerDto) {
        lifecycleScope.launch {
            val unpaidInvoices: List<SalesInvoiceDto> = withContext(Dispatchers.IO) {
                repo.getCustomerUnpaidCreditInvoices(customer.id)
            }
            val curr = session.getBranding()?.defaultCurrencyCode ?: "YER"
            val box = LinearLayout(this@CustomersActivity).apply {
                orientation = LinearLayout.VERTICAL
                setPadding(40, 20, 40, 12)
            }

            val tvHeader = TextView(this@CustomersActivity).apply {
                text = "الرصيد الآجل المستحق: ${String.format(Locale.US, "%,.2f %s", customer.currentBalance, curr)}"
                textSize = 14f
                setPadding(0, 0, 0, 12)
            }
            box.addView(tvHeader)

            val invoiceOptions = mutableListOf<String>()
            val invoiceNos = mutableListOf<String?>()
            val invoiceRemainings = mutableListOf<Double>()

            if (unpaidInvoices.isNotEmpty()) {
                invoiceOptions.add("تسديد تلقائي للأقدم فالأقدم (${String.format(Locale.US, "%,.2f", customer.currentBalance)})")
                invoiceNos.add(null)
                invoiceRemainings.add(customer.currentBalance)

                for (inv in unpaidInvoices) {
                    val rem = max(0.0, inv.netTotal - inv.creditSettledAmount)
                    invoiceOptions.add("فاتورة #${inv.invoiceNo} (${inv.date}) — متبقي: ${String.format(Locale.US, "%,.2f", rem)}")
                    invoiceNos.add(inv.invoiceNo)
                    invoiceRemainings.add(rem)
                }
            } else {
                invoiceOptions.add("سداد دفعة من الرصيد (${String.format(Locale.US, "%,.2f", customer.currentBalance)})")
                invoiceNos.add(null)
                invoiceRemainings.add(customer.currentBalance)
            }

            val spInvoice = Spinner(this@CustomersActivity).apply {
                adapter = ArrayAdapter(
                    this@CustomersActivity,
                    android.R.layout.simple_spinner_dropdown_item,
                    invoiceOptions
                )
            }
            val etAmount = EditText(this@CustomersActivity).apply {
                hint = "المبلغ المسدد (كامل أو جزئي)"
                inputType = InputType.TYPE_CLASS_NUMBER or InputType.TYPE_NUMBER_FLAG_DECIMAL
                setText(String.format(Locale.US, "%.2f", invoiceRemainings.firstOrNull() ?: customer.currentBalance))
            }
            spInvoice.onItemSelectedListener = object : AdapterView.OnItemSelectedListener {
                override fun onItemSelected(parent: AdapterView<*>?, view: View?, pos: Int, id: Long) {
                    val rem = invoiceRemainings.getOrElse(pos) { customer.currentBalance }
                    etAmount.setText(String.format(Locale.US, "%.2f", rem))
                }
                override fun onNothingSelected(parent: AdapterView<*>?) {}
            }

            val spMethod = Spinner(this@CustomersActivity).apply {
                adapter = ArrayAdapter(
                    this@CustomersActivity,
                    android.R.layout.simple_spinner_dropdown_item,
                    listOf("تحصيل نقدي (الصندوق)", "تحويل بنكي / شبكة")
                )
            }
            val etNotes = EditText(this@CustomersActivity).apply {
                hint = "ملاحظات السند (اختياري)"
            }
            val cbPrint = CheckBox(this@CustomersActivity).apply {
                text = "طباعة سند قبض حراري بعد الحفظ"
                isChecked = true
            }

            listOf(spInvoice, etAmount, spMethod, etNotes, cbPrint).forEach { box.addView(it) }

            AlertDialog.Builder(this@CustomersActivity)
                .setTitle("تسديد فاتورة / ذمة: ${customer.nameAr}")
                .setView(box)
                .setPositiveButton("اعتماد السداد") { _, _ ->
                    val selIdx = spInvoice.selectedItemPosition.coerceAtLeast(0)
                    val targetInvNo = invoiceNos.getOrNull(selIdx)
                    val paidAmt = etAmount.text.toString().toDoubleOrNull() ?: 0.0
                    val method = if (spMethod.selectedItemPosition == 1) "bank" else "cash"
                    val notes = etNotes.text.toString().trim()

                    lifecycleScope.launch {
                        val result = withContext(Dispatchers.IO) {
                            repo.settleCustomerCredit(
                                session.getUser(),
                                SettleCreditRequest(
                                    customerId = customer.id,
                                    invoiceNo = targetInvNo,
                                    amount = paidAmt,
                                    paymentMethod = method,
                                    notes = notes
                                )
                            )
                        }
                        when (result) {
                            is RepoResult.Success -> {
                                val receipt = result.data
                                Toast.makeText(
                                    this@CustomersActivity,
                                    "تم تحصيل ${String.format(Locale.US, "%,.2f %s", receipt.amount, receipt.currencyCode)} (سند ${receipt.receiptNo})",
                                    Toast.LENGTH_LONG
                                ).show()
                                loadCustomers()
                                if (cbPrint.isChecked) {
                                    NativeReceiptPrinter.printCreditReceipt(
                                        this@CustomersActivity,
                                        session.getBranding(),
                                        receipt
                                    )
                                }
                            }
                            is RepoResult.Error -> {
                                Toast.makeText(this@CustomersActivity, result.message, Toast.LENGTH_LONG).show()
                            }
                        }
                    }
                }
                .setNegativeButton("إلغاء", null)
                .show()
        }
    }

    private fun showReceiptsHistoryDialog() {
        lifecycleScope.launch {
            val receipts = withContext(Dispatchers.IO) { repo.getCreditReceipts() }
            if (receipts.isEmpty()) {
                Toast.makeText(this@CustomersActivity, "لا توجد سندات قبض آجل مسجلة بعد", Toast.LENGTH_SHORT).show()
                return@launch
            }
            val labels = receipts.map { r ->
                val invPart = r.invoiceNo?.let { " · فاتورة #$it" } ?: ""
                "${r.receiptNo} | ${r.customerName} | ${String.format(Locale.US, "%,.2f %s", r.amount, r.currencyCode)}$invPart (${r.date})"
            }.toTypedArray()

            AlertDialog.Builder(this@CustomersActivity)
                .setTitle("سندات قبض تسديد الآجل (اضغط للطباعة)")
                .setItems(labels) { _, idx ->
                    NativeReceiptPrinter.printCreditReceipt(
                        this@CustomersActivity,
                        session.getBranding(),
                        receipts[idx]
                    )
                }
                .setNegativeButton("إغلاق", null)
                .show()
        }
    }

    private fun showCustomerDialog(existing: CustomerDto?) {
        val box = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(40, 20, 40, 10)
        }
        val etName = EditText(this).apply {
            hint = "اسم العميل"
            setText(existing?.nameAr ?: "")
        }
        val etMobile = EditText(this).apply {
            hint = "رقم الهاتف"
            inputType = InputType.TYPE_CLASS_PHONE
            setText(existing?.mobile ?: "")
        }
        val etAddress = EditText(this).apply {
            hint = "العنوان"
            setText(existing?.address ?: "")
        }
        val spinnerType = Spinner(this).apply {
            adapter = ArrayAdapter(
                this@CustomersActivity,
                android.R.layout.simple_spinner_dropdown_item,
                listOf("نقدي (Cash)", "آجل (Credit)")
            )
            setSelection(if (existing?.customerType == "credit") 1 else 0)
        }
        val etLimit = EditText(this).apply {
            hint = "سقف الائتمان"
            inputType = InputType.TYPE_CLASS_NUMBER or InputType.TYPE_NUMBER_FLAG_DECIMAL
            setText((existing?.creditLimit ?: 0.0).toString())
        }
        listOf(etName, etMobile, etAddress, spinnerType, etLimit).forEach { box.addView(it) }

        AlertDialog.Builder(this)
            .setTitle(if (existing == null) "إضافة عميل جديد" else "تعديل بيانات العميل")
            .setView(box)
            .setPositiveButton("حفظ") { _, _ ->
                val name = etName.text.toString().trim()
                val mobile = etMobile.text.toString().trim()
                val addr = etAddress.text.toString().trim()
                val type = if (spinnerType.selectedItemPosition == 1) "credit" else "cash"
                val limit = etLimit.text.toString().toDoubleOrNull() ?: 0.0
                val req = CustomerMutationRequest(name, name, mobile, type, limit, addr)

                lifecycleScope.launch {
                    val result = withContext(Dispatchers.IO) {
                        if (existing == null) {
                            repo.createCustomer(req)
                        } else {
                            repo.updateCustomer(session.getUser(), existing.id, req)
                        }
                    }
                    when (result) {
                        is RepoResult.Success -> {
                            Toast.makeText(this@CustomersActivity, "تم حفظ بيانات العميل", Toast.LENGTH_SHORT).show()
                            loadCustomers()
                        }
                        is RepoResult.Error -> {
                            Toast.makeText(this@CustomersActivity, result.message, Toast.LENGTH_LONG).show()
                        }
                    }
                }
            }
            .setNegativeButton("إلغاء", null)
            .show()
    }

    private class CustAdapter(
        private val list: List<CustomerDto>,
        private val onEdit: (CustomerDto) -> Unit,
        private val onSettle: (CustomerDto) -> Unit
    ) : RecyclerView.Adapter<CustAdapter.VH>() {
        class VH(val b: ItemCustomerRowBinding) : RecyclerView.ViewHolder(b.root)

        override fun onCreateViewHolder(parent: ViewGroup, viewType: Int) =
            VH(ItemCustomerRowBinding.inflate(LayoutInflater.from(parent.context), parent, false))

        override fun getItemCount() = list.size

        override fun onBindViewHolder(holder: VH, position: Int) {
            val c = list[position]
            holder.b.tvCustName.text = "${c.id} - ${c.nameAr}"
            holder.b.tvCustMeta.text =
                "هاتف: ${c.mobile.ifEmpty { "-" }} · الرصيد الآجل: ${String.format(Locale.US, "%,.2f", c.currentBalance)}"
            holder.b.btnSettleCredit.visibility = if (c.currentBalance > 0.0) View.VISIBLE else View.GONE
            holder.b.btnSettleCredit.setOnClickListener {
                val pos = holder.bindingAdapterPosition
                if (pos != RecyclerView.NO_POSITION) onSettle(list[pos])
            }
            holder.b.btnEditCustomer.setOnClickListener {
                val pos = holder.bindingAdapterPosition
                if (pos != RecyclerView.NO_POSITION) onEdit(list[pos])
            }
        }
    }
}
