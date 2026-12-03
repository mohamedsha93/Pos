package com.onyxpro.pos.ui

import android.content.Intent
import android.os.Bundle
import android.view.View
import android.widget.Toast
import androidx.appcompat.app.AppCompatActivity
import androidx.lifecycle.lifecycleScope
import com.onyxpro.pos.data.LocalPosRepository
import com.onyxpro.pos.databinding.ActivityMainBinding
import com.onyxpro.pos.network.SessionManager
import com.onyxpro.pos.util.ImageUtils
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.util.Locale

class MainActivity : AppCompatActivity() {
    private lateinit var binding: ActivityMainBinding
    private lateinit var session: SessionManager
    private lateinit var repo: LocalPosRepository

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        binding = ActivityMainBinding.inflate(layoutInflater)
        setContentView(binding.root)

        session = SessionManager(this)
        repo = LocalPosRepository(this)
        if (!session.isLoggedIn()) {
            goToLogin()
            return
        }

        setupClicks()
        bindHeaderAndCaps()
        loadLocalDashboard()
    }

    override fun onResume() {
        super.onResume()
        if (session.isLoggedIn()) {
            bindHeaderAndCaps()
            loadLocalDashboard()
        }
    }

    private fun setupClicks() {
        binding.swipeRefresh.setOnRefreshListener { loadLocalDashboard() }

        binding.btnLogout.setOnClickListener {
            session.clearSession()
            goToLogin()
        }

        binding.cardPosInvoice.setOnClickListener {
            startActivity(Intent(this, PosInvoiceActivity::class.java))
        }
        binding.cardSalesReturn.setOnClickListener {
            startActivity(Intent(this, SalesReturnActivity::class.java))
        }
        binding.cardInvoices.setOnClickListener {
            startActivity(Intent(this, InvoicesActivity::class.java))
        }
        binding.cardInventory.setOnClickListener {
            startActivity(Intent(this, InventoryActivity::class.java))
        }
        binding.cardCustomers.setOnClickListener {
            startActivity(Intent(this, CustomersActivity::class.java))
        }
        binding.cardReportsExpenses.setOnClickListener {
            startActivity(Intent(this, ReportsExpensesActivity::class.java))
        }
        binding.cardStoreBranding.setOnClickListener {
            startActivity(Intent(this, StoreBrandingActivity::class.java))
        }
        binding.cardUsers.setOnClickListener {
            startActivity(Intent(this, UsersActivity::class.java))
        }
    }

    private fun bindHeaderAndCaps() {
        val branding = session.getBranding()
        val user = session.getUser()
        val caps = session.getCapabilities()

        binding.tvHeaderStoreName.text = branding?.companyNameAr ?: "أونكس برو ERP"
        binding.tvHeaderUserInfo.text =
            "${user?.nameAr ?: ""} · وحدة ${branding?.accountingUnit ?: "99"}"
        ImageUtils.bindStoreLogo(binding.ivHeaderLogo, branding?.companyLogoUrl)

        val isAdmin = user?.id == "1" || user?.userType == "general"
        binding.cardStoreBranding.visibility =
            if (caps?.canEditBranding == true || isAdmin) View.VISIBLE else View.GONE
        binding.cardUsers.visibility =
            if (caps?.canManageUsers == true || isAdmin) View.VISIBLE else View.GONE
    }

    private fun loadLocalDashboard() {
        binding.swipeRefresh.isRefreshing = true
        lifecycleScope.launch {
            try {
                val currentUserId = session.getUser()?.id
                val data = withContext(Dispatchers.IO) {
                    val activeUser = currentUserId?.let { repo.getUserById(it) }
                    val branding = repo.getBranding()
                    val summary = repo.getDashboardSummary()
                    Triple(activeUser, branding, summary)
                }
                val (activeUser, branding, summary) = data
                if (activeUser == null || !activeUser.isActive) {
                    session.clearSession()
                    goToLogin()
                    return@launch
                }
                session.saveBranding(branding)
                bindHeaderAndCaps()

                val curr = branding.defaultCurrencyCode.ifBlank { "YER" }
                binding.tvMonthSales.text =
                    String.format(Locale.US, "%,.2f %s", summary.monthTotalSales, curr)
                binding.tvNetProfit.text =
                    String.format(Locale.US, "%,.2f %s", summary.monthNetProfit, curr)
                binding.tvAlertCount.text = "${summary.reorderAlertCount}"
                binding.tvInvoicesCount.text = "${summary.invoicesCount}"
            } catch (e: Exception) {
                Toast.makeText(
                    this@MainActivity,
                    "تعذر تحديث البيانات المحلية",
                    Toast.LENGTH_SHORT
                ).show()
            } finally {
                binding.swipeRefresh.isRefreshing = false
            }
        }
    }

    private fun goToLogin() {
        startActivity(Intent(this, LoginActivity::class.java))
        finish()
    }
}
