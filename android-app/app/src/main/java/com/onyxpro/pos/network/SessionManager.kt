package com.onyxpro.pos.network

import android.content.Context
import android.content.SharedPreferences
import com.google.gson.Gson
import com.onyxpro.pos.BuildConfig
import com.onyxpro.pos.model.StoreBranding
import com.onyxpro.pos.model.UserCapabilities
import com.onyxpro.pos.model.UserDto

class SessionManager(context: Context) {
    private val prefs: SharedPreferences =
        context.getSharedPreferences("onyx_pos_session", Context.MODE_PRIVATE)
    private val gson = Gson()

    fun getBaseUrl(): String {
        val saved = prefs.getString(KEY_BASE_URL, null)?.trim()
        return if (!saved.isNullOrEmpty() && (saved.startsWith("https://") || saved.startsWith("http://"))) {
            saved.trimEnd('/')
        } else {
            BuildConfig.DEFAULT_BASE_URL.trimEnd('/')
        }
    }

    fun setBaseUrl(url: String) {
        val clean = url.trim().trimEnd('/')
        if (clean.startsWith("https://") || clean.startsWith("http://")) {
            prefs.edit().putString(KEY_BASE_URL, clean).apply()
        }
    }

    fun saveAuth(
        token: String,
        user: UserDto,
        branding: StoreBranding?,
        capabilities: UserCapabilities?,
        language: String
    ) {
        prefs.edit()
            .putString(KEY_TOKEN, token)
            .putString(KEY_USER, gson.toJson(user))
            .putString(KEY_BRANDING, gson.toJson(branding))
            .putString(KEY_CAPS, gson.toJson(capabilities))
            .putString(KEY_LANG, language)
            .apply()
    }

    fun saveBranding(branding: StoreBranding) {
        prefs.edit().putString(KEY_BRANDING, gson.toJson(branding)).apply()
    }

    fun getToken(): String? = prefs.getString(KEY_TOKEN, null)

    fun isLoggedIn(): Boolean = !getToken().isNullOrBlank()

    fun getUser(): UserDto? =
        prefs.getString(KEY_USER, null)?.let {
            runCatching { gson.fromJson(it, UserDto::class.java) }.getOrNull()
        }

    fun getBranding(): StoreBranding? =
        prefs.getString(KEY_BRANDING, null)?.let {
            runCatching { gson.fromJson(it, StoreBranding::class.java) }.getOrNull()
        }

    fun getCapabilities(): UserCapabilities? =
        prefs.getString(KEY_CAPS, null)?.let {
            runCatching { gson.fromJson(it, UserCapabilities::class.java) }.getOrNull()
        }

    fun getLanguage(): String = prefs.getString(KEY_LANG, "ar") ?: "ar"

    fun clearSession() {
        prefs.edit()
            .remove(KEY_TOKEN)
            .remove(KEY_USER)
            .remove(KEY_CAPS)
            .apply()
    }

    companion object {
        private const val KEY_BASE_URL = "base_url"
        private const val KEY_TOKEN = "auth_token"
        private const val KEY_USER = "auth_user"
        private const val KEY_BRANDING = "store_branding"
        private const val KEY_CAPS = "user_capabilities"
        private const val KEY_LANG = "ui_language"
    }
}
