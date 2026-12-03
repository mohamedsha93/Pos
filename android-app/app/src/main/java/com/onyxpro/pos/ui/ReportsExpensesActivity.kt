package com.onyxpro.pos.ui

import android.os.Bundle
import android.text.InputType
import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import android.widget.*
import androidx.appcompat.app.AlertDialog
import androidx.appcompat.app.AppCompatActivity
import androidx.lifecycle.lifecycleScope
import androidx.recyclerview.widget.LinearLayoutManager
import androidx.recyclerview.widget.RecyclerView
import com.onyxpro.pos.data.LocalPosRepository
import com.onyxpro.pos.data.RepoResult
import com.onyxpro.pos.databinding.ActivityReportsExpensesBinding
import com.onyxpro.pos.databinding.ItemExpenseRowBinding
import com.onyxpro.pos.model.*
import com.onyxpro.pos.network.SessionManager
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.util.Locale

class ReportsExpensesActivity : AppCompatActivity() {
    private lateinit var binding: ActivityReportsExpensesBinding
    private lateinit var session: SessionManager
    private lateinit var repo: LocalPosRepository
    private var expenseAccounts: List<AccountDto> = emptyList()
    private var sourceAccounts: List<SourceAccountDto> = emptyList()
    private val periods = listOf("today", "week", "month", "year")

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        binding = ActivityReportsExpensesBinding.inflate(layoutInflater)
        setContentView(binding.root)
        session = SessionManager(this)
        repo = LocalPosRepository(this)
        expenseAccounts = repo.getExpenseAccounts()
        sourceAccounts = repo.getSourceAccounts()

        binding.btnBack.setOnClickListener { finish() }
        binding.rvExpenses.layoutManager = LinearLayoutManager(this)

        binding.spinnerPeriod.adapter = ArrayAdapter(
            this,
            android.R.layout.simple_spinner_dropdown_item,
            listOf("اليوم", "الأسبوع الحالي", "الشهر الحالي", "السنة الحالية")
        )
        binding.spinnerPeriod.setSelection(2)
        binding.spinnerPeriod.onItemSelectedListener = object : AdapterView.OnItemSelectedListener {
            override fun onItemSelected(parent: AdapterView<*>?, view: View?, position: Int, id: Long) {
                loadReport(periods.getOrElse(position) { "month" })
            }
            override fun onNothingSelected(parent: AdapterView<*>?) {}
        }

        binding.btnNewExpense.setOnClickListener { showNewExpenseDialog() }

        loadReport("month")
        loadExpenses()
    }

    private fun loadReport(period: String) {
        lifecycleScope.launch {
            runCatching {
                val (rev, charts) = withContext(Dispatchers.IO) {
                    repo.getRevenueReport(period) to repo.getSalesChartData(period)
                }
                val curr = session.getBranding()?.defaultCurrencyCode ?: "YER"
                binding.tvRepSales.text =
                    "إجمالي المبيعات (${rev.invoiceCount}): ${String.format(Locale.US, "%,.2f %s", rev.totalSales, curr)}"
                binding.tvRepReturns.text =
                    "إجمالي المرتجعات (${rev.returnCount}): ${String.format(Locale.US, "%,.2f %s", rev.totalReturns, curr)}"
                binding.tvRepNetRev.text =
                    "صافي الإيرادات: ${String.format(Locale.US, "%,.2f %s", rev.netRevenueInclVat, curr)}"
                binding.tvRepExpenses.text =
                    "المخروجات والمرتبات (${rev.expenseCount}): ${String.format(Locale.US, "%,.2f %s", rev.expensesTotal, curr)}"
                binding.tvRepNetProfit.text =
                    "صافي الربح المحاسبي: ${String.format(Locale.US, "%,.2f %s", rev.netProfit, curr)}"

                binding.salesBarLineChart.setData(charts.points)
                binding.salesBreakdownChart.setData(charts.paymentMix, charts.topItems)
            }
        }
    }

    private fun loadExpenses() {
        lifecycleScope.launch {
            runCatching {
                val vouchers = withContext(Dispatchers.IO) {
                    repo.getExpenses()
                }
                binding.rvExpenses.adapter = ExpAdapter(vouchers)
            }
        }
    }

    private fun showNewExpenseDialog() {
        val box = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(40, 20, 40, 10)
        }
        val spAcct = Spinner(this).apply {
            adapter = ArrayAdapter(
                this@ReportsExpensesActivity,
                android.R.layout.simple_spinner_dropdown_item,
                expenseAccounts.map { "${it.code} - ${it.nameAr}" }
            )
        }
        val spSource = Spinner(this).apply {
            adapter = ArrayAdapter(
                this@ReportsExpensesActivity,
                android.R.layout.simple_spinner_dropdown_item,
                sourceAccounts.map { it.nameAr }
            )
        }
        val etBeneficiary = EditText(this).apply { hint = "اسم المستفيد / الموظف" }
        val etAmount = EditText(this).apply {
            hint = "المبلغ المصروف"
            inputType = InputType.TYPE_CLASS_NUMBER or InputType.TYPE_NUMBER_FLAG_DECIMAL
        }
        val etDesc = EditText(this).apply { hint = "البيان (مثل: صرف مرتب موظف)" }
        listOf(spAcct, spSource, etBeneficiary, etAmount, etDesc).forEach { box.addView(it) }

        AlertDialog.Builder(this)
            .setTitle("قيد مخروجات / صرف مرتب جديد")
            .setView(box)
            .setPositiveButton("اعتماد السند والقيد") { _, _ ->
                val expAcct = expenseAccounts.getOrNull(spAcct.selectedItemPosition)?.code ?: "5211010001"
                val srcAcct = sourceAccounts.getOrNull(spSource.selectedItemPosition)?.code ?: "1111010000"
                val amount = etAmount.text.toString().toDoubleOrNull() ?: 0.0
                val curr = session.getBranding()?.defaultCurrencyCode ?: "YER"

                lifecycleScope.launch {
                    val result = withContext(Dispatchers.IO) {
                        repo.createExpense(
                            session.getUser(),
                            CreateExpenseRequest(
                                expenseAccountCode = expAcct,
                                beneficiaryName = etBeneficiary.text.toString().trim(),
                                paymentMethod = "cash",
                                sourceAccountCode = srcAcct,
                                currencyCode = curr,
                                amount = amount,
                                description = etDesc.text.toString().trim()
                            )
                        )
                    }
                    when (result) {
                        is RepoResult.Success -> {
                            Toast.makeText(
                                this@ReportsExpensesActivity,
                                "تم قيد سند الصرف رقم ${result.data.voucherNo}",
                                Toast.LENGTH_LONG
                            ).show()
                            loadExpenses()
                            loadReport(periods.getOrElse(binding.spinnerPeriod.selectedItemPosition) { "month" })
                        }
                        is RepoResult.Error -> {
                            Toast.makeText(this@ReportsExpensesActivity, result.message, Toast.LENGTH_LONG).show()
                        }
                    }
                }
            }
            .setNegativeButton("إلغاء", null)
            .show()
    }

    private class ExpAdapter(private val list: List<ExpenseVoucherDto>) :
        RecyclerView.Adapter<ExpAdapter.VH>() {
        class VH(val b: ItemExpenseRowBinding) : RecyclerView.ViewHolder(b.root)

        override fun onCreateViewHolder(parent: ViewGroup, viewType: Int) =
            VH(ItemExpenseRowBinding.inflate(LayoutInflater.from(parent.context), parent, false))

        override fun getItemCount() = list.size

        override fun onBindViewHolder(holder: VH, position: Int) {
            val v = list[position]
            holder.b.tvExpTitle.text = "${v.voucherNo} · ${v.expenseAccountName}"
            holder.b.tvExpDesc.text = "${v.date} · ${v.description}"
            holder.b.tvExpAmount.text = String.format(Locale.US, "%,.2f %s", v.amountInCurrency, v.currencyCode)
        }
    }
}
