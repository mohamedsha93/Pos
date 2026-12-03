package com.onyxpro.pos.ui

import android.os.Bundle
import android.view.View
import android.widget.Toast
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.lifecycle.lifecycleScope
import com.onyxpro.pos.data.LocalPosRepository
import com.onyxpro.pos.data.RepoResult
import com.onyxpro.pos.databinding.ActivityStoreBrandingBinding
import com.onyxpro.pos.model.UpdateBrandingRequest
import com.onyxpro.pos.network.SessionManager
import com.onyxpro.pos.util.ImageUtils
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

class StoreBrandingActivity : AppCompatActivity() {
    private lateinit var binding: ActivityStoreBrandingBinding
    private lateinit var session: SessionManager
    private lateinit var repo: LocalPosRepository
    private var logoDataUrl: String = ""

    private val pickImageLauncher =
        registerForActivityResult(ActivityResultContracts.GetContent()) { uri ->
            if (uri != null) {
                val encoded = ImageUtils.uriToResizedPngDataUrl(this, uri)
                if (encoded != null) {
                    logoDataUrl = encoded
                    ImageUtils.bindStoreLogo(binding.ivBrandingPreview, logoDataUrl)
                } else {
                    Toast.makeText(this, "تعذر قراءة الصورة المختارة", Toast.LENGTH_SHORT).show()
                }
            }
        }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        binding = ActivityStoreBrandingBinding.inflate(layoutInflater)
        setContentView(binding.root)
        session = SessionManager(this)
        repo = LocalPosRepository(this)

        binding.btnBack.setOnClickListener { finish() }

        lifecycleScope.launch {
            val branding = withContext(Dispatchers.IO) { repo.getBranding() }
            session.saveBranding(branding)
            logoDataUrl = branding.companyLogoUrl
            binding.etNameAr.setText(branding.companyNameAr)
            binding.etNameEn.setText(branding.companyNameEn)
            binding.etTaglineAr.setText(branding.companyTaglineAr)
            binding.etTaxNo.setText(branding.companyTaxNumber)
            binding.etPhone.setText(branding.companyPhone)
            binding.etAddress.setText(branding.companyAddress)
            ImageUtils.bindStoreLogo(binding.ivBrandingPreview, logoDataUrl)
        }

        binding.btnPickLogo.setOnClickListener {
            pickImageLauncher.launch("image/*")
        }
        binding.btnClearLogo.setOnClickListener {
            logoDataUrl = ""
            binding.ivBrandingPreview.setImageDrawable(null)
            binding.ivBrandingPreview.visibility = View.GONE
        }
        binding.btnSaveBranding.setOnClickListener { saveBranding() }
    }

    private fun saveBranding() {
        val nameAr = binding.etNameAr.text.toString().trim()
        if (nameAr.isEmpty()) {
            Toast.makeText(this, "يرجى إدخال اسم المؤسسة أو المتجر", Toast.LENGTH_SHORT).show()
            return
        }

        lifecycleScope.launch {
            try {
                val result = withContext(Dispatchers.IO) {
                    repo.updateBranding(
                        session.getUser(),
                        UpdateBrandingRequest(
                            companyNameAr = nameAr,
                            companyNameEn = binding.etNameEn.text.toString().trim(),
                            companyLogoUrl = logoDataUrl,
                            companyTaglineAr = binding.etTaglineAr.text.toString().trim(),
                            companyTaglineEn = binding.etTaglineAr.text.toString().trim(),
                            companyTaxNumber = binding.etTaxNo.text.toString().trim(),
                            companyPhone = binding.etPhone.text.toString().trim(),
                            companyAddress = binding.etAddress.text.toString().trim()
                        )
                    )
                }
                when (result) {
                    is RepoResult.Success -> {
                        session.saveBranding(result.data)
                        Toast.makeText(
                            this@StoreBrandingActivity,
                            "تم حفظ اسم المؤسسة والشعار محلياً",
                            Toast.LENGTH_LONG
                        ).show()
                        finish()
                    }
                    is RepoResult.Error -> {
                        Toast.makeText(this@StoreBrandingActivity, result.message, Toast.LENGTH_LONG).show()
                    }
                }
            } catch (e: Exception) {
                Toast.makeText(this@StoreBrandingActivity, "تعذر حفظ بيانات المؤسسة", Toast.LENGTH_SHORT).show()
            }
        }
    }
}
