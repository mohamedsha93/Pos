package com.onyxpro.pos.network

import com.onyxpro.pos.model.*
import okhttp3.OkHttpClient
import retrofit2.Response
import retrofit2.Retrofit
import retrofit2.converter.gson.GsonConverterFactory
import retrofit2.http.*
import java.util.concurrent.TimeUnit

interface PosApiService {
    @GET("api/mobile/branding")
    suspend fun getBranding(): Response<BrandingResponse>

    @POST("api/mobile/login")
    suspend fun login(@Body request: LoginRequest): Response<LoginResponse>

    @GET("api/mobile/bootstrap")
    suspend fun getBootstrap(): Response<BootstrapResponse>

    @PUT("api/mobile/branding")
    suspend fun updateBranding(@Body request: UpdateBrandingRequest): Response<BrandingResponse>

    @GET("api/mobile/items")
    suspend fun getItems(@Query("q") query: String? = null): Response<ItemsResponse>

    @POST("api/mobile/items")
    suspend fun createItem(@Body request: CreateItemRequest): Response<ItemSingleResponse>

    @PATCH("api/mobile/items/{id}")
    suspend fun updateItem(
        @Path("id") itemId: String,
        @Body request: UpdateItemRequest
    ): Response<ItemSingleResponse>

    @GET("api/mobile/invoices")
    suspend fun getInvoices(@Query("q") query: String? = null): Response<InvoicesResponse>

    @POST("api/mobile/invoices")
    suspend fun createInvoice(@Body request: CreateInvoiceRequest): Response<CreateInvoiceResponse>

    @GET("api/mobile/returns")
    suspend fun getReturns(): Response<ReturnsResponse>

    @POST("api/mobile/returns")
    suspend fun createReturn(@Body request: CreateReturnRequest): Response<CreateReturnResponse>

    @GET("api/mobile/customers")
    suspend fun getCustomers(): Response<CustomersResponse>

    @POST("api/mobile/customers")
    suspend fun createCustomer(@Body request: CustomerMutationRequest): Response<CustomerSingleResponse>

    @PATCH("api/mobile/customers/{id}")
    suspend fun updateCustomer(
        @Path("id") customerId: String,
        @Body request: CustomerMutationRequest
    ): Response<CustomerSingleResponse>

    @GET("api/mobile/reports/revenue")
    suspend fun getRevenueReport(
        @Query("period") period: String = "month",
        @Query("lang") lang: String = "ar"
    ): Response<RevenueReportResponse>

    @GET("api/mobile/expenses")
    suspend fun getExpenses(): Response<ExpensesResponse>

    @POST("api/mobile/expenses")
    suspend fun createExpense(@Body request: CreateExpenseRequest): Response<CreateExpenseResponse>

    @GET("api/mobile/users")
    suspend fun getUsers(): Response<UsersResponse>

    @POST("api/mobile/users")
    suspend fun createUser(@Body request: CreateUserRequest): Response<CreateUserResponse>
}

object ApiClient {
    fun create(sessionManager: SessionManager): PosApiService {
        val baseUrl = sessionManager.getBaseUrl().let {
            if (it.endsWith("/")) it else "$it/"
        }

        val client = OkHttpClient.Builder()
            .connectTimeout(25, TimeUnit.SECONDS)
            .readTimeout(30, TimeUnit.SECONDS)
            .writeTimeout(30, TimeUnit.SECONDS)
            .addInterceptor { chain ->
                val token = sessionManager.getToken()
                val reqBuilder = chain.request().newBuilder()
                    .header("Accept", "application/json")
                if (!token.isNullOrBlank()) {
                    reqBuilder.header("Authorization", "Bearer $token")
                }
                chain.proceed(reqBuilder.build())
            }
            .build()

        return Retrofit.Builder()
            .baseUrl(baseUrl)
            .client(client)
            .addConverterFactory(GsonConverterFactory.create())
            .build()
            .create(PosApiService::class.java)
    }

    fun extractErrorMessage(errorBody: String?, fallback: String): String {
        if (errorBody.isNullOrBlank()) return fallback
        return runCatching {
            val map = com.google.gson.Gson().fromJson(errorBody, Map::class.java)
            (map?.get("error") as? String) ?: fallback
        }.getOrDefault(fallback)
    }
}
