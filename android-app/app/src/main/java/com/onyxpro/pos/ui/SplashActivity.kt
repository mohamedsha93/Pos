package com.onyxpro.pos.ui

import android.content.Intent
import android.os.Bundle
import android.view.View
import androidx.appcompat.app.AppCompatActivity
import androidx.core.splashscreen.SplashScreen.Companion.installSplashScreen
import androidx.lifecycle.lifecycleScope
import com.onyxpro.pos.databinding.ActivitySplashBinding
import com.onyxpro.pos.network.ApiClient
import com.onyxpro.pos.network.SessionManager
import com.onyxpro.pos.util.ImageUtils
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

class SplashActivity : AppCompatActivity() {
    private lateinit var binding: ActivitySplashBinding
    private lateinit var session: SessionManager

    override fun onCreate(savedInstanceState: Bundle?) {
        installSplashScreen()
        super.onCreate(savedInstanceState)
        binding = ActivitySplashBinding.inflate(layoutInflater)
        setContentView(binding.root)

        session = SessionManager(this)
        bindCachedBranding()

        lifecycleScope.launch {
            runCatching {
                val api = ApiClient.create(session)
                val res = api.getBranding()
                if (res.isSuccessful) {
                    res.body()?.branding?.let { branding ->
                        session.saveBranding(branding)
                        binding.tvSplashTitle.text = branding.companyNameAr
                        if (branding.companyTaglineAr.isNotBlank()) {
                            binding.tvSplashSubtitle.text = branding.companyTaglineAr
                        }
                        if (branding.companyLogoUrl.isNotBlank()) {
                            ImageUtils.bindStoreLogo(binding.ivSplashLogo, branding.companyLogoUrl)
                            if (binding.ivSplashLogo.visibility == View.VISIBLE) {
                                binding.tvSplashFallbackBadge.visibility = View.GONE
                            }
                        }
                    }
                }
            }

            delay(1100)

            val nextIntent = if (session.isLoggedIn()) {
                Intent(this@SplashActivity, MainActivity::class.java)
            } else {
                Intent(this@SplashActivity, LoginActivity::class.java)
            }
            startActivity(nextIntent)
            finish()
        }
    }

    private fun bindCachedBranding() {
        val cached = session.getBranding() ?: return
        binding.tvSplashTitle.text = cached.companyNameAr
        if (cached.companyTaglineAr.isNotBlank()) {
            binding.tvSplashSubtitle.text = cached.companyTaglineAr
        }
        ImageUtils.bindStoreLogo(binding.ivSplashLogo, cached.companyLogoUrl)
        if (binding.ivSplashLogo.visibility == View.VISIBLE) {
            binding.tvSplashFallbackBadge.visibility = View.GONE
        }
    }
}
