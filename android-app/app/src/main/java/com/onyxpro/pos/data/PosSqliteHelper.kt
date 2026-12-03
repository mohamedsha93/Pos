package com.onyxpro.pos.data

import android.content.ContentValues
import android.content.Context
import android.database.sqlite.SQLiteDatabase
import android.database.sqlite.SQLiteOpenHelper
import java.security.MessageDigest
import java.security.SecureRandom

class PosSqliteHelper private constructor(context: Context) :
    SQLiteOpenHelper(context.applicationContext, DB_NAME, null, DB_VERSION) {

    override fun onConfigure(db: SQLiteDatabase) {
        super.onConfigure(db)
        db.setForeignKeyConstraintsEnabled(true)
    }

    override fun onCreate(db: SQLiteDatabase) {
        db.execSQL(
            """
            CREATE TABLE store_settings (
                id INTEGER PRIMARY KEY CHECK (id = 1),
                accounting_unit TEXT NOT NULL,
                company_name_ar TEXT NOT NULL,
                company_name_en TEXT NOT NULL,
                company_logo_url TEXT NOT NULL DEFAULT '',
                company_tagline_ar TEXT NOT NULL DEFAULT '',
                company_tagline_en TEXT NOT NULL DEFAULT '',
                company_tax_number TEXT NOT NULL DEFAULT '',
                company_phone TEXT NOT NULL DEFAULT '',
                company_address TEXT NOT NULL DEFAULT '',
                default_currency_code TEXT NOT NULL DEFAULT 'YER'
            )
            """.trimIndent()
        )

        db.execSQL(
            """
            CREATE TABLE branches (
                id TEXT PRIMARY KEY,
                name_ar TEXT NOT NULL,
                name_en TEXT NOT NULL
            )
            """.trimIndent()
        )

        db.execSQL(
            """
            CREATE TABLE users (
                id TEXT PRIMARY KEY,
                name_ar TEXT NOT NULL,
                name_en TEXT NOT NULL,
                password_salt TEXT NOT NULL,
                password_hash TEXT NOT NULL,
                user_type TEXT NOT NULL DEFAULT 'pos_only',
                branch_id TEXT NOT NULL DEFAULT '1',
                machine_id TEXT NOT NULL DEFAULT '1',
                is_active INTEGER NOT NULL DEFAULT 1
            )
            """.trimIndent()
        )

        db.execSQL(
            """
            CREATE TABLE items (
                id TEXT PRIMARY KEY,
                name_ar TEXT NOT NULL,
                name_en TEXT NOT NULL,
                cost REAL NOT NULL DEFAULT 0,
                retail_price REAL NOT NULL DEFAULT 0,
                unit_id TEXT NOT NULL DEFAULT 'PCS',
                unit_name_ar TEXT NOT NULL DEFAULT 'حبة',
                unit_name_en TEXT NOT NULL DEFAULT 'Piece',
                factor REAL NOT NULL DEFAULT 1,
                barcode TEXT NOT NULL DEFAULT '',
                stock REAL NOT NULL DEFAULT 0,
                reorder_level REAL NOT NULL DEFAULT 10,
                is_weighted INTEGER NOT NULL DEFAULT 0,
                vat_rate_pct REAL NOT NULL DEFAULT 0,
                image_url TEXT NOT NULL DEFAULT '',
                created_at TEXT NOT NULL
            )
            """.trimIndent()
        )

        db.execSQL(
            """
            CREATE TABLE customers (
                id TEXT PRIMARY KEY,
                name_ar TEXT NOT NULL,
                name_en TEXT NOT NULL,
                mobile TEXT NOT NULL DEFAULT '',
                customer_type TEXT NOT NULL DEFAULT 'cash',
                credit_limit REAL NOT NULL DEFAULT 0,
                current_balance REAL NOT NULL DEFAULT 0,
                loyalty_points REAL NOT NULL DEFAULT 0,
                address TEXT NOT NULL DEFAULT ''
            )
            """.trimIndent()
        )

        db.execSQL(
            """
            CREATE TABLE invoices (
                invoice_no TEXT PRIMARY KEY,
                date TEXT NOT NULL,
                time TEXT NOT NULL,
                user_id TEXT NOT NULL,
                user_name TEXT NOT NULL,
                payment_method TEXT NOT NULL,
                customer_id TEXT,
                customer_name TEXT,
                customer_mobile TEXT,
                currency_code TEXT NOT NULL DEFAULT 'YER',
                total_qty REAL NOT NULL DEFAULT 0,
                gross_total REAL NOT NULL DEFAULT 0,
                total_discount REAL NOT NULL DEFAULT 0,
                vat_total REAL NOT NULL DEFAULT 0,
                net_total REAL NOT NULL DEFAULT 0,
                credit_settled_amount REAL NOT NULL DEFAULT 0,
                notes TEXT NOT NULL DEFAULT ''
            )
            """.trimIndent()
        )

        db.execSQL(
            """
            CREATE TABLE invoice_lines (
                line_id TEXT PRIMARY KEY,
                invoice_no TEXT NOT NULL,
                item_id TEXT NOT NULL,
                item_name_ar TEXT NOT NULL,
                item_name_en TEXT NOT NULL,
                unit_id TEXT NOT NULL,
                unit_name_ar TEXT NOT NULL,
                unit_factor REAL NOT NULL DEFAULT 1,
                qty REAL NOT NULL DEFAULT 0,
                unit_price REAL NOT NULL DEFAULT 0,
                cost_per_unit REAL NOT NULL DEFAULT 0,
                vat_amount REAL NOT NULL DEFAULT 0,
                line_total_net REAL NOT NULL DEFAULT 0,
                FOREIGN KEY(invoice_no) REFERENCES invoices(invoice_no) ON DELETE CASCADE
            )
            """.trimIndent()
        )

        db.execSQL(
            """
            CREATE TABLE sales_returns (
                return_no TEXT PRIMARY KEY,
                date TEXT NOT NULL,
                time TEXT NOT NULL,
                user_id TEXT NOT NULL,
                user_name TEXT NOT NULL,
                original_invoice_no TEXT,
                payment_method TEXT NOT NULL,
                customer_id TEXT,
                customer_name TEXT,
                currency_code TEXT NOT NULL DEFAULT 'YER',
                total_qty REAL NOT NULL DEFAULT 0,
                vat_total REAL NOT NULL DEFAULT 0,
                net_total REAL NOT NULL DEFAULT 0,
                notes TEXT NOT NULL DEFAULT ''
            )
            """.trimIndent()
        )

        db.execSQL(
            """
            CREATE TABLE sales_return_lines (
                line_id TEXT PRIMARY KEY,
                return_no TEXT NOT NULL,
                item_id TEXT NOT NULL,
                item_name_ar TEXT NOT NULL,
                item_name_en TEXT NOT NULL,
                unit_id TEXT NOT NULL,
                unit_name_ar TEXT NOT NULL,
                unit_factor REAL NOT NULL DEFAULT 1,
                qty REAL NOT NULL DEFAULT 0,
                unit_price REAL NOT NULL DEFAULT 0,
                cost_per_unit REAL NOT NULL DEFAULT 0,
                vat_amount REAL NOT NULL DEFAULT 0,
                line_total_net REAL NOT NULL DEFAULT 0,
                FOREIGN KEY(return_no) REFERENCES sales_returns(return_no) ON DELETE CASCADE
            )
            """.trimIndent()
        )

        db.execSQL(
            """
            CREATE TABLE expense_vouchers (
                voucher_no TEXT PRIMARY KEY,
                date TEXT NOT NULL,
                time TEXT NOT NULL,
                expense_account_code TEXT NOT NULL,
                expense_account_name TEXT NOT NULL,
                beneficiary_name TEXT NOT NULL DEFAULT '',
                payment_method TEXT NOT NULL DEFAULT 'cash',
                source_account_code TEXT NOT NULL DEFAULT '1111010000',
                source_account_name TEXT NOT NULL DEFAULT 'الصندوق الرئيسي',
                currency_code TEXT NOT NULL DEFAULT 'YER',
                amount REAL NOT NULL DEFAULT 0,
                description TEXT NOT NULL DEFAULT '',
                user_id TEXT NOT NULL
            )
            """.trimIndent()
        )

        db.execSQL(
            """
            CREATE TABLE app_sequences (
                seq_key TEXT PRIMARY KEY,
                next_val INTEGER NOT NULL
            )
            """.trimIndent()
        )

        db.execSQL(
            """
            CREATE TABLE credit_receipts (
                receipt_no TEXT PRIMARY KEY,
                date TEXT NOT NULL,
                time TEXT NOT NULL,
                customer_id TEXT NOT NULL,
                customer_name TEXT NOT NULL,
                invoice_no TEXT,
                payment_method TEXT NOT NULL DEFAULT 'cash',
                amount REAL NOT NULL DEFAULT 0,
                currency_code TEXT NOT NULL DEFAULT 'YER',
                notes TEXT NOT NULL DEFAULT '',
                user_id TEXT NOT NULL,
                user_name TEXT NOT NULL
            )
            """.trimIndent()
        )

        seedInitialSystemState(db)
    }

    override fun onUpgrade(db: SQLiteDatabase, oldVersion: Int, newVersion: Int) {
        if (oldVersion < 2) {
            runCatching { db.execSQL("ALTER TABLE items ADD COLUMN image_url TEXT NOT NULL DEFAULT ''") }
            runCatching { db.execSQL("ALTER TABLE invoices ADD COLUMN credit_settled_amount REAL NOT NULL DEFAULT 0") }
            db.execSQL(
                """
                CREATE TABLE IF NOT EXISTS credit_receipts (
                    receipt_no TEXT PRIMARY KEY,
                    date TEXT NOT NULL,
                    time TEXT NOT NULL,
                    customer_id TEXT NOT NULL,
                    customer_name TEXT NOT NULL,
                    invoice_no TEXT,
                    payment_method TEXT NOT NULL DEFAULT 'cash',
                    amount REAL NOT NULL DEFAULT 0,
                    currency_code TEXT NOT NULL DEFAULT 'YER',
                    notes TEXT NOT NULL DEFAULT '',
                    user_id TEXT NOT NULL,
                    user_name TEXT NOT NULL
                )
                """.trimIndent()
            )
            db.execSQL(
                "INSERT OR IGNORE INTO app_sequences(seq_key, next_val) VALUES('credit_receipt', 1)"
            )
        }
    }

    private fun seedInitialSystemState(db: SQLiteDatabase) {
        val storeValues = ContentValues().apply {
            put("id", 1)
            put("accounting_unit", "99")
            put("company_name_ar", "مجموعة المنشآت التجارية - المركز الرئيسي")
            put("company_name_en", "Al-Manshaat Commercial Group - Main Center")
            put("company_logo_url", "")
            put("company_tagline_ar", "نظام نقاط البيع والمحاسبة المستقل")
            put("company_tagline_en", "Standalone Offline POS & ERP")
            put("company_tax_number", "")
            put("company_phone", "")
            put("company_address", "")
            put("default_currency_code", "YER")
        }
        db.insert("store_settings", null, storeValues)

        val branchValues = ContentValues().apply {
            put("id", "1")
            put("name_ar", "المركز الرئيسي")
            put("name_en", "Main Branch")
        }
        db.insert("branches", null, branchValues)

        // Fresh install includes System Admin account (ID: 1, Password: 123) and zero items/invoices/customers
        insertSeedUser(db, "1", "مدير النظام", "System Administrator", "123", "general")

        listOf("invoice", "return", "voucher", "credit_receipt", "customer", "item", "user").forEach { key ->
            val start = when (key) {
                "customer" -> 10001L
                "user" -> 2L
                else -> 1L
            }
            val cv = ContentValues().apply {
                put("seq_key", key)
                put("next_val", start)
            }
            db.insert("app_sequences", null, cv)
        }
    }

    private fun insertSeedUser(
        db: SQLiteDatabase,
        id: String,
        nameAr: String,
        nameEn: String,
        rawPassword: String,
        userType: String
    ) {
        val salt = generateSalt()
        val hash = hashPassword(rawPassword, salt)
        val cv = ContentValues().apply {
            put("id", id)
            put("name_ar", nameAr)
            put("name_en", nameEn)
            put("password_salt", salt)
            put("password_hash", hash)
            put("user_type", userType)
            put("branch_id", "1")
            put("machine_id", "1")
            put("is_active", 1)
        }
        db.insert("users", null, cv)
    }

    companion object {
        private const val DB_NAME = "onyx_pos_offline.db"
        private const val DB_VERSION = 2

        @Volatile
        private var instance: PosSqliteHelper? = null

        fun getInstance(context: Context): PosSqliteHelper =
            instance ?: synchronized(this) {
                instance ?: PosSqliteHelper(context).also { instance = it }
            }

        fun generateSalt(): String {
            val bytes = ByteArray(16)
            SecureRandom().nextBytes(bytes)
            return android.util.Base64.encodeToString(bytes, android.util.Base64.NO_WRAP)
        }

        fun hashPassword(password: String, salt: String): String {
            val md = MessageDigest.getInstance("SHA-256")
            val input = "$salt:$password".toByteArray(Charsets.UTF_8)
            val digest = md.digest(input)
            return digest.joinToString("") { "%02x".format(it) }
        }

        fun verifyPassword(password: String, salt: String, expectedHash: String): Boolean {
            val actual = hashPassword(password, salt)
            return MessageDigest.isEqual(
                actual.toByteArray(Charsets.UTF_8),
                expectedHash.toByteArray(Charsets.UTF_8)
            )
        }
    }
}
