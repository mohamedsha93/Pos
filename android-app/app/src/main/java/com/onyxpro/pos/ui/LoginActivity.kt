package com.onyxpro.pos.ui

import android.content.Intent
import android.os.Bundle
import android.view.View
import android.widget.ArrayAdapter
import androidx.appcompat.app.AppCompatActivity
import androidx.lifecycle.lifecycleScope
import com.onyxpro.pos.data.LocalPosRepository
import com.onyxpro.pos.data.RepoResult
import com.onyxpro.pos.databinding.ActivityLoginBinding
import com.onyxpro.pos.model.BranchDto
import com.onyxpro.pos.model.StoreBranding
import com.onyxpro.pos.network.SessionManager
import com.onyxpro.pos.util.ImageUtils
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

class LoginActivity : AppCompatActivity() {
    private lateinit var binding: ActivityLoginBinding
    private lateinit var session: SessionManager
    private lateinit var repo: LocalPosRepository
    private var branches: List<BranchDto> = listOf(BranchDto("1", "المركز الرئيسي", "Main Branch"))

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        binding = ActivityLoginBinding.inflate(layoutInflater)
        setContentView(binding.root)

        session = SessionManager(this)
        repo = LocalPosRepository(this)
        loadLocalBranding()

        binding.btnLogin.setOnClickListener {
            performLogin()
        }
    }

    private fun loadLocalBranding() {
        lifecycleScope.launch {
            val branding = withContext(Dispatchers.IO) {
                repo.getBranding()
            }
            session.saveBranding(branding)
            bindBranding(branding)
        }
    }

    private fun bindBranding(b: StoreBranding) {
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
        val labels = branches.map { "${it.id} - ${it.nameAr}" }
        binding.spinnerBranch.adapter =
            ArrayAdapter(this, android.R.layout.simple_spinner_dropdown_item, labels)
    }

    private fun performLogin() {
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
                val result = withContext(Dispatchers.IO) {
                    repo.login(unit, userId, password, branchId)
                }
                when (result) {
                    is RepoResult.Success -> {
                        val body = result.data
                        session.saveAuth(
                            token = body.token,
                            user = body.user!!,
                            branding = body.branding,
                            capabilities = body.capabilities,
                            language = "ar"
                        )
                        startActivity(Intent(this@LoginActivity, MainActivity::class.java))
                        finish()
                    }
                    is RepoResult.Error -> {
                        showError(result.message)
                    }
                }
            } catch (e: Exception) {
                showError("تعذر تسجيل الدخول: ${e.localizedMessage ?: "خطأ في قاعدة البيانات"}")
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
