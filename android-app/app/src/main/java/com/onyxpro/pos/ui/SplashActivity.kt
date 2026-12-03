package com.onyxpro.pos.ui

import android.content.Intent
import android.os.Bundle
import android.view.View
import androidx.appcompat.app.AppCompatActivity
import androidx.core.splashscreen.SplashScreen.Companion.installSplashScreen
import androidx.lifecycle.lifecycleScope
import com.onyxpro.pos.data.LocalPosRepository
import com.onyxpro.pos.databinding.ActivitySplashBinding
import com.onyxpro.pos.model.StoreBranding
import com.onyxpro.pos.network.SessionManager
import com.onyxpro.pos.util.ImageUtils
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

class SplashActivity : AppCompatActivity() {
    private lateinit var binding: ActivitySplashBinding
    private lateinit var session: SessionManager
    private lateinit var repo: LocalPosRepository

    override fun onCreate(savedInstanceState: Bundle?) {
        installSplashScreen()
        super.onCreate(savedInstanceState)
        binding = ActivitySplashBinding.inflate(layoutInflater)
        setContentView(binding.root)

        session = SessionManager(this)
        repo = LocalPosRepository(this)
        session.getBranding()?.let { bindBrandingUi(it) }

        lifecycleScope.launch {
            val branding = withContext(Dispatchers.IO) {
                repo.getBranding()
            }
            session.saveBranding(branding)
            bindBrandingUi(branding)

            delay(950)

            val loggedInValid = withContext(Dispatchers.IO) {
                val u = session.getUser()
                session.isLoggedIn() && u != null && (repo.getUserById(u.id)?.isActive == true)
            }
            if (!loggedInValid) {
                session.clearSession()
            }

            val nextIntent = if (loggedInValid) {
                Intent(this@SplashActivity, MainActivity::class.java)
            } else {
                Intent(this@SplashActivity, LoginActivity::class.java)
            }
            startActivity(nextIntent)
            finish()
        }
    }

    private fun bindBrandingUi(branding: StoreBranding) {
        binding.tvSplashTitle.text = branding.companyNameAr
        if (branding.companyTaglineAr.isNotBlank()) {
            binding.tvSplashSubtitle.text = branding.companyTaglineAr
        }
        ImageUtils.bindStoreLogo(binding.ivSplashLogo, branding.companyLogoUrl)
        binding.tvSplashFallbackBadge.visibility =
            if (binding.ivSplashLogo.visibility == View.VISIBLE) View.GONE else View.VISIBLE
    }
}
