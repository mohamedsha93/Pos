package com.onyxpro.pos.ui

import android.content.Intent
import android.os.Bundle
import android.view.View
import android.widget.ArrayAdapter
import androidx.appcompat.app.AppCompatActivity
import androidx.lifecycle.lifecycleScope
import com.onyxpro.pos.databinding.ActivityLoginBinding
import com.onyxpro.pos.model.BranchDto
import com.onyxpro.pos.model.LoginRequest
import com.onyxpro.pos.network.ApiClient
import com.onyxpro.pos.network.SessionManager
import com.onyxpro.pos.util.ImageUtils
import kotlinx.coroutines.launch

class LoginActivity : AppCompatActivity() {
    private lateinit var binding: ActivityLoginBinding
    private lateinit var session: SessionManager
    private var branches: List<BranchDto> = listOf(BranchDto("1", "المركز الرئيسي", "Main Branch"))

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        binding = ActivityLoginBinding.inflate(layoutInflater)
        setContentView(binding.root)

        session = SessionManager(this)
        binding.etServerUrl.setText(session.getBaseUrl())
        bindBranding()
        fetchServerBranding()

        binding.btnLogin.setOnClickListener {
            performLogin()
        }
    }

    private fun bindBranding() {
        val b = session.getBranding() ?: return
        binding.tvLoginStoreName.text = b.companyNameAr
        if (b.companyTaglineAr.isNotBlank()) {
            binding.tvLoginTagline.text = b.companyTaglineAr
        }
        binding.etUnit.setText(b.accountingUnit)
        ImageUtils.bindStoreLogo(binding.ivLoginLogo, b.companyLogoUrl)
        binding.tvLoginBadge.visibility =
            if (binding.ivLoginLogo.visibility == View.VISIBLE) View.GONE else View.VISIBLE
        if (b.branches.isNotEmpty()) {
            branches = b.branches
        }
        setupBranchSpinner()
    }

    private fun setupBranchSpinner() {
        val labels = branches.map { "${it.id} - ${it.nameAr}" }
        binding.spinnerBranch.adapter =
            ArrayAdapter(this, android.R.layout.simple_spinner_dropdown_item, labels)
    }

    private fun fetchServerBranding() {
        lifecycleScope.launch {
            runCatching {
                val res = ApiClient.create(session).getBranding()
                if (res.isSuccessful) {
                    res.body()?.branding?.let {
                        session.saveBranding(it)
                        bindBranding()
                    }
                }
            }
        }
    }

    private fun performLogin() {
        val serverUrl = binding.etServerUrl.text?.toString()?.trim().orEmpty()
        if (serverUrl.isNotEmpty()) {
            session.setBaseUrl(serverUrl)
        }
        val unit = binding.etUnit.text?.toString()?.trim().orEmpty()
        val userId = binding.etUserId.text?.toString()?.trim().orEmpty()
        val password = binding.etPassword.text?.toString().orEmpty()
        val branchIdx = binding.spinnerBranch.selectedItemPosition.coerceAtLeast(0)
        val branchId = branches.getOrNull(branchIdx)?.id ?: "1"

        if (userId.isEmpty() || password.isEmpty()) {
            showError("يرجى إدخال رقم المستخدم وكلمة السر")
            return
        }

        binding.tvLoginError.visibility = View.GONE
        binding.progressLogin.visibility = View.VISIBLE
        binding.btnLogin.isEnabled = false

        lifecycleScope.launch {
            try {
                val api = ApiClient.create(session)
                val res = api.login(LoginRequest(unit, userId, password, branchId))
                if (res.isSuccessful && res.body()?.ok == true) {
                    val body = res.body()!!
                    session.saveAuth(
                        token = body.token,
                        user = body.user!!,
                        branding = body.branding,
                        capabilities = body.capabilities,
                        language = "ar"
                    )
                    startActivity(Intent(this@LoginActivity, MainActivity::class.java))
                    finish()
                } else {
                    val msg = ApiClient.extractErrorMessage(
                        res.errorBody()?.string(),
                        "فشل تسجيل الدخول، تأكد من البيانات"
                    )
                    showError(msg)
                }
            } catch (e: Exception) {
                showError("تعذر الاتصال بالسيرفر: ${e.localizedMessage ?: "خطأ شبكة"}")
            } finally {
                binding.progressLogin.visibility = View.GONE
                binding.btnLogin.isEnabled = true
            }
        }
    }

    private fun showError(msg: String) {
        binding.tvLoginError.text = msg
        binding.tvLoginError.visibility = View.VISIBLE
    }
}
