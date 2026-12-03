package com.onyxpro.pos.ui

import android.os.Bundle
import android.widget.Toast
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.lifecycle.lifecycleScope
import com.onyxpro.pos.databinding.ActivityStoreBrandingBinding
import com.onyxpro.pos.model.UpdateBrandingRequest
import com.onyxpro.pos.network.ApiClient
import com.onyxpro.pos.network.SessionManager
import com.onyxpro.pos.util.ImageUtils
import kotlinx.coroutines.launch

class StoreBrandingActivity : AppCompatActivity() {
    private lateinit var binding: ActivityStoreBrandingBinding
    private lateinit var session: SessionManager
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

        binding.btnBack.setOnClickListener { finish() }

        session.getBranding()?.let { b ->
            logoDataUrl = b.companyLogoUrl
            binding.etNameAr.setText(b.companyNameAr)
            binding.etNameEn.setText(b.companyNameEn)
            binding.etTaglineAr.setText(b.companyTaglineAr)
            binding.etTaxNo.setText(b.companyTaxNumber)
            binding.etPhone.setText(b.companyPhone)
            binding.etAddress.setText(b.companyAddress)
            ImageUtils.bindStoreLogo(binding.ivBrandingPreview, logoDataUrl)
        }

        binding.btnPickLogo.setOnClickListener {
            pickImageLauncher.launch("image/*")
        }
        binding.btnClearLogo.setOnClickListener {
            logoDataUrl = ""
            binding.ivBrandingPreview.setImageDrawable(null)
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
                val res = ApiClient.create(session).updateBranding(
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
                if (res.isSuccessful && res.body()?.ok == true) {
                    res.body()?.branding?.let { session.saveBranding(it) }
                    Toast.makeText(
                        this@StoreBrandingActivity,
                        "تم حفظ اسم المؤسسة والشعار ومزامنتها",
                        Toast.LENGTH_LONG
                    ).show()
                    finish()
                } else {
                    val msg = ApiClient.extractErrorMessage(res.errorBody()?.string(), "تعذر حفظ الهوية")
                    Toast.makeText(this@StoreBrandingActivity, msg, Toast.LENGTH_LONG).show()
                }
            } catch (e: Exception) {
                Toast.makeText(this@StoreBrandingActivity, "خطأ شبكة", Toast.LENGTH_SHORT).show()
            }
        }
    }
}
