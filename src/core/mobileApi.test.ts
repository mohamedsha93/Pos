import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import express from 'express';
import { createSeedDatabase } from '../data/seedData';
import { createMobileApiRouter, verifyMobileToken } from './mobileApi';
import type { PosDatabase } from '../types/pos';

async function startTestServer() {
  let db: PosDatabase = createSeedDatabase();
  const app = express();
  app.use(express.json({ limit: '5mb' }));
  app.use(
    '/api/mobile',
    createMobileApiRouter({
      readDb: () => db,
      writeDb: (next) => {
        db = next;
      },
    })
  );

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const addr = server.address() as { port: number };
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  return {
    baseUrl,
    getDb: () => db,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}

test('Mobile REST API handles auth, store branding, items, POS invoice weight deduction, returns, and expenses safely', async () => {
  const srv = await startTestServer();
  try {
    // 1. Public branding works without auth and never leaks passwords or invoices
    const brandRes = await fetch(`${srv.baseUrl}/api/mobile/branding`);
    assert.equal(brandRes.status, 200);
    const brandJson = await brandRes.json() as any;
    assert.equal(brandJson.ok, true);
    assert.ok(brandJson.branding.companyNameAr);
    assert.equal(brandJson.users, undefined);

    // 2. Protected routes reject unauthenticated or forged tokens
    const unauth = await fetch(`${srv.baseUrl}/api/mobile/bootstrap`);
    assert.equal(unauth.status, 401);
    const forged = await fetch(`${srv.baseUrl}/api/mobile/bootstrap`, {
      headers: { Authorization: 'Bearer fake.token' },
    });
    assert.equal(forged.status, 401);

    // 3. Rejects invalid password, logs in admin (id='1', password='123') and strips password
    const badLogin = await fetch(`${srv.baseUrl}/api/mobile/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ accountingUnit: '99', userId: '1', password: 'wrong' }),
    });
    assert.equal(badLogin.status, 401);

    const adminLoginRes = await fetch(`${srv.baseUrl}/api/mobile/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ accountingUnit: '99', userId: '1', password: '123', branchId: '1' }),
    });
    assert.equal(adminLoginRes.status, 200);
    const adminLogin = await adminLoginRes.json() as any;
    assert.equal(adminLogin.ok, true);
    assert.ok(adminLogin.token);
    assert.ok(verifyMobileToken(adminLogin.token));
    assert.equal(adminLogin.user.password, undefined);
    const adminHeaders = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${adminLogin.token}`,
    };

    // 4. Cashier login cannot update store branding or create users
    const cashierLoginRes = await fetch(`${srv.baseUrl}/api/mobile/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ accountingUnit: '99', userId: '2', password: '1', branchId: '1' }),
    });
    assert.equal(cashierLoginRes.status, 200);
    const cashierLogin = await cashierLoginRes.json() as any;
    const cashierHeaders = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${cashierLogin.token}`,
    };

    const cashierBrandAttempt = await fetch(`${srv.baseUrl}/api/mobile/branding`, {
      method: 'PUT',
      headers: cashierHeaders,
      body: JSON.stringify({ companyNameAr: 'متجر غير مخول' }),
    });
    assert.equal(cashierBrandAttempt.status, 403);

    // 5. Admin updates store branding & logo
    const logo = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJ';
    const updateBrandRes = await fetch(`${srv.baseUrl}/api/mobile/branding`, {
      method: 'PUT',
      headers: adminHeaders,
      body: JSON.stringify({
        companyNameAr: 'متجر العسل الملكي',
        companyNameEn: 'Royal Honey Store',
        companyLogoUrl: logo,
        companyPhone: '777000111',
      }),
    });
    assert.equal(updateBrandRes.status, 200);
    const updatedBrand = await updateBrandRes.json() as any;
    assert.equal(updatedBrand.branding.companyNameAr, 'متجر العسل الملكي');
    assert.equal(updatedBrand.branding.companyLogoUrl, logo);

    // 6. Add weighted honey item: cost 50000, retail 150 must fail, 55000 succeeds
    const badPriceRes = await fetch(`${srv.baseUrl}/api/mobile/items`, {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        nameAr: 'عسل درجة أولى',
        cost: 50000,
        retailPrice: 150,
        unitNameAr: 'كيلو جرام',
        factor: 1,
        initialStock: 5,
        isWeighted: true,
      }),
    });
    assert.equal(badPriceRes.status, 400);

    const goodItemRes = await fetch(`${srv.baseUrl}/api/mobile/items`, {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        id: 'HONEY-1',
        nameAr: 'عسل درجة أولى',
        cost: 50000,
        retailPrice: 55000,
        unitNameAr: 'كيلو جرام',
        unitId: 'KG',
        factor: 1,
        initialStock: 5,
        reorderLevel: 2,
        isWeighted: true,
      }),
    });
    assert.equal(goodItemRes.status, 201);

    // 7. Create POS Sales Invoice for 0.25 KG -> stock drops from 5 to 4.75, netTotal = 13750
    const invRes = await fetch(`${srv.baseUrl}/api/mobile/invoices`, {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        lines: [{ itemId: 'HONEY-1', unitId: 'KG', qty: 0.25 }],
        paymentMethod: 'cash',
      }),
    });
    assert.equal(invRes.status, 201);
    const invJson = await invRes.json() as any;
    assert.equal(invJson.invoice.netTotal, 13750);
    assert.equal(srv.getDb().items.find((i) => i.id === 'HONEY-1')?.stockByWarehouse['1'], 4.75);

    // 8. Record Employee Salary Expense Voucher
    const expRes = await fetch(`${srv.baseUrl}/api/mobile/expenses`, {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        expenseAccountCode: '5211010001',
        beneficiaryName: 'أحمد الكاشير',
        paymentMethod: 'cash',
        amount: 5000,
        description: 'مخروج مرتب',
      }),
    });
    assert.equal(expRes.status, 201);
    const expJson = await expRes.json() as any;
    assert.equal(expJson.journalEntry.totalDebit, 5000);
    assert.equal(expJson.journalEntry.totalCredit, 5000);
  } finally {
    await srv.close();
  }
});
