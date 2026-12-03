package com.onyxpro.pos.ui

import android.os.Bundle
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
import com.onyxpro.pos.databinding.ActivityUsersBinding
import com.onyxpro.pos.databinding.ItemUserRowBinding
import com.onyxpro.pos.model.CreateUserRequest
import com.onyxpro.pos.model.UserDto
import com.onyxpro.pos.network.ApiClient
import com.onyxpro.pos.network.SessionManager
import kotlinx.coroutines.launch

class UsersActivity : AppCompatActivity() {
    private lateinit var binding: ActivityUsersBinding
    private lateinit var session: SessionManager

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        binding = ActivityUsersBinding.inflate(layoutInflater)
        setContentView(binding.root)
        session = SessionManager(this)

        binding.btnBack.setOnClickListener { finish() }
        binding.rvUsers.layoutManager = LinearLayoutManager(this)
        binding.btnAddUser.setOnClickListener { showCreateUserDialog() }

        loadUsers()
    }

    private fun loadUsers() {
        lifecycleScope.launch {
            runCatching {
                val res = ApiClient.create(session).getUsers()
                if (res.isSuccessful && res.body()?.ok == true) {
                    binding.rvUsers.adapter = UsersAdapter(res.body()!!.users)
                }
            }
        }
    }

    private fun showCreateUserDialog() {
        val box = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(40, 20, 40, 10)
        }
        val etId = EditText(this).apply { hint = "رقم المستخدم (اتركه فارغاً للترقيم التلقائي)" }
        val etName = EditText(this).apply { hint = "الاسم بالعربي" }
        val etPassword = EditText(this).apply { hint = "كلمة السر" }
        val spRole = Spinner(this).apply {
            adapter = ArrayAdapter(
                this@UsersActivity,
                android.R.layout.simple_spinner_dropdown_item,
                listOf("كاشير (POS Only)", "مشرف مبيعات (Supervisor)", "مدير نظام (Admin)")
            )
        }
        listOf(etId, etName, etPassword, spRole).forEach { box.addView(it) }

        AlertDialog.Builder(this)
            .setTitle("إضافة مستخدم جديد")
            .setView(box)
            .setPositiveButton("إنشاء الحساب") { _, _ ->
                val role = when (spRole.selectedItemPosition) {
                    1 -> "supervisor"
                    2 -> "admin"
                    else -> "cashier"
                }
                val name = etName.text.toString().trim()
                val pwd = etPassword.text.toString().trim()
                val customId = etId.text.toString().trim().ifEmpty { null }

                lifecycleScope.launch {
                    val res = ApiClient.create(session).createUser(
                        CreateUserRequest(customId, name, name, pwd, role)
                    )
                    if (res.isSuccessful && res.body()?.ok == true) {
                        Toast.makeText(this@UsersActivity, "تم إنشاء المستخدم بنجاح", Toast.LENGTH_SHORT).show()
                        loadUsers()
                    } else {
                        val msg = ApiClient.extractErrorMessage(res.errorBody()?.string(), "تعذر إضافة المستخدم")
                        Toast.makeText(this@UsersActivity, msg, Toast.LENGTH_LONG).show()
                    }
                }
            }
            .setNegativeButton("إلغاء", null)
            .show()
    }

    private class UsersAdapter(private val list: List<UserDto>) :
        RecyclerView.Adapter<UsersAdapter.VH>() {
        class VH(val b: ItemUserRowBinding) : RecyclerView.ViewHolder(b.root)

        override fun onCreateViewHolder(parent: ViewGroup, viewType: Int) =
            VH(ItemUserRowBinding.inflate(LayoutInflater.from(parent.context), parent, false))

        override fun getItemCount() = list.size

        override fun onBindViewHolder(holder: VH, position: Int) {
            val u = list[position]
            holder.b.tvUserName.text = "${u.id} - ${u.nameAr}"
            holder.b.tvUserRole.text = "${u.userType} · ${if (u.isActive) "نشط" else "موقوف"}"
        }
    }
}
