package com.onyxpro.pos.ui

import android.os.Bundle
import android.text.InputType
import android.view.LayoutInflater
import android.view.ViewGroup
import android.widget.ArrayAdapter
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.Spinner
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
import com.onyxpro.pos.network.SessionManager
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.util.Locale

class CustomersActivity : AppCompatActivity() {
    private lateinit var binding: ActivityCustomersBinding
    private lateinit var session: SessionManager
    private lateinit var repo: LocalPosRepository

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        binding = ActivityCustomersBinding.inflate(layoutInflater)
        setContentView(binding.root)
        session = SessionManager(this)
        repo = LocalPosRepository(this)

        binding.btnBack.setOnClickListener { finish() }
        binding.rvCustomers.layoutManager = LinearLayoutManager(this)
        binding.btnAddCustomer.setOnClickListener { showCustomerDialog(null) }

        loadCustomers()
    }

    private fun loadCustomers() {
        lifecycleScope.launch {
            runCatching {
                val list = withContext(Dispatchers.IO) {
                    repo.getCustomers()
                }
                binding.rvCustomers.adapter = CustAdapter(list) { cust ->
                    showCustomerDialog(cust)
                }
            }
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
        private val onEdit: (CustomerDto) -> Unit
    ) : RecyclerView.Adapter<CustAdapter.VH>() {
        class VH(val b: ItemCustomerRowBinding) : RecyclerView.ViewHolder(b.root)

        override fun onCreateViewHolder(parent: ViewGroup, viewType: Int) =
            VH(ItemCustomerRowBinding.inflate(LayoutInflater.from(parent.context), parent, false))

        override fun getItemCount() = list.size

        override fun onBindViewHolder(holder: VH, position: Int) {
            val c = list[position]
            holder.b.tvCustName.text = "${c.id} - ${c.nameAr}"
            holder.b.tvCustMeta.text =
                "هاتف: ${c.mobile.ifEmpty { "-" }} · الرصيد: ${String.format(Locale.US, "%,.2f", c.currentBalance)}"
            holder.b.btnEditCustomer.setOnClickListener {
                val pos = holder.bindingAdapterPosition
                if (pos != RecyclerView.NO_POSITION) onEdit(list[pos])
            }
        }
    }
}
