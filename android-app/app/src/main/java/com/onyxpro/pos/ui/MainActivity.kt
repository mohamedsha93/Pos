package com.onyxpro.pos.ui

import android.content.Intent
import android.os.Bundle
import android.view.View
import android.widget.Toast
import androidx.appcompat.app.AppCompatActivity
import androidx.lifecycle.lifecycleScope
import com.onyxpro.pos.databinding.ActivityMainBinding
import com.onyxpro.pos.network.ApiClient
import com.onyxpro.pos.network.SessionManager
import com.onyxpro.pos.util.ImageUtils
import kotlinx.coroutines.launch
import java.util.Locale

class MainActivity : AppCompatActivity() {
    private lateinit var binding: ActivityMainBinding
    private lateinit var session: SessionManager

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        binding = ActivityMainBinding.inflate(layoutInflater)
        setContentView(binding.root)

        session = SessionManager(this)
        if (!session.isLoggedIn()) {
            goToLogin()
            return
        }

        setupClicks()
        bindHeaderAndCaps()
        loadBootstrap()
    }

    override fun onResume() {
        super.onResume()
        if (session.isLoggedIn()) {
            bindHeaderAndCaps()
            loadBootstrap()
        }
    }

    private fun setupClicks() {
        binding.swipeRefresh.setOnRefreshListener { loadBootstrap() }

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
            "${user?.nameAr ?: ""} · وحدة ${branding?.accountingUnit ?: "001"}"
        ImageUtils.bindStoreLogo(binding.ivHeaderLogo, branding?.companyLogoUrl)

        binding.cardStoreBranding.visibility =
            if (caps?.canEditBranding == true || user?.id == "1") View.VISIBLE else View.GONE
        binding.cardUsers.visibility =
            if (caps?.canManageUsers == true || user?.id == "1") View.VISIBLE else View.GONE
    }

    private fun loadBootstrap() {
        binding.swipeRefresh.isRefreshing = true
        lifecycleScope.launch {
            try {
                val res = ApiClient.create(session).getBootstrap()
                if (res.code() == 401) {
                    session.clearSession()
                    goToLogin()
                    return@launch
                }
                if (res.isSuccessful && res.body()?.ok == true) {
                    val body = res.body()!!
                    body.branding?.let { session.saveBranding(it) }
                    bindHeaderAndCaps()
                    body.summary?.let { s ->
                        val curr = body.branding?.defaultCurrencyCode ?: "YER"
                        binding.tvMonthSales.text =
                            String.format(Locale.US, "%,.2f %s", s.monthTotalSales, curr)
                        binding.tvNetProfit.text =
                            String.format(Locale.US, "%,.2f %s", s.monthNetProfit, curr)
                        binding.tvAlertCount.text = "${s.reorderAlertCount}"
                        binding.tvInvoicesCount.text = "${s.invoicesCount}"
                    }
                }
            } catch (e: Exception) {
                Toast.makeText(
                    this@MainActivity,
                    "تعذر تحديث البيانات من السيرفر",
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
