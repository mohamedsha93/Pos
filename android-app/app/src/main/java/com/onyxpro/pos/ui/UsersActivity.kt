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
import com.onyxpro.pos.databinding.ActivityUsersBinding
import com.onyxpro.pos.databinding.ItemUserRowBinding
import com.onyxpro.pos.model.CreateUserRequest
import com.onyxpro.pos.model.UserDto
import com.onyxpro.pos.network.SessionManager
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

class UsersActivity : AppCompatActivity() {
    private lateinit var binding: ActivityUsersBinding
    private lateinit var session: SessionManager
    private lateinit var repo: LocalPosRepository

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        binding = ActivityUsersBinding.inflate(layoutInflater)
        setContentView(binding.root)
        session = SessionManager(this)
        repo = LocalPosRepository(this)

        binding.btnBack.setOnClickListener { finish() }
        binding.rvUsers.layoutManager = LinearLayoutManager(this)
        binding.btnAddUser.setOnClickListener { showCreateUserDialog() }

        loadUsers()
    }

    private fun loadUsers() {
        lifecycleScope.launch {
            val result = withContext(Dispatchers.IO) {
                repo.getUsers(session.getUser())
            }
            when (result) {
                is RepoResult.Success -> {
                    binding.rvUsers.adapter = UsersAdapter(result.data)
                }
                is RepoResult.Error -> {
                    Toast.makeText(this@UsersActivity, result.message, Toast.LENGTH_LONG).show()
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
        val etPassword = EditText(this).apply {
            hint = "كلمة السر"
            inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_PASSWORD
        }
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
                    val result = withContext(Dispatchers.IO) {
                        repo.createUser(
                            session.getUser(),
                            CreateUserRequest(customId, name, name, pwd, role)
                        )
                    }
                    when (result) {
                        is RepoResult.Success -> {
                            Toast.makeText(this@UsersActivity, "تم إنشاء المستخدم بنجاح", Toast.LENGTH_SHORT).show()
                            loadUsers()
                        }
                        is RepoResult.Error -> {
                            Toast.makeText(this@UsersActivity, result.message, Toast.LENGTH_LONG).show()
                        }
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
