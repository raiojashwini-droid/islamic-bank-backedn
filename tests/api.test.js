import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, test } from 'node:test';

import bcrypt from 'bcryptjs';
import { createApp } from '../src/app.js';
import { env } from '../src/config/env.js';
import { disconnectPrisma, prisma } from '../src/config/prisma.js';
import { computeEffectiveStatus } from '../src/services/statementService.js';
import {
  buildPublicVerificationUrl,
  generateStatementRef,
  generateVerificationRef,
  hashAccountNumber,
  maskAccountNumber,
  sha256Buffer,
  sha256File,
} from '../src/utils/crypto.js';
import { removeFileSafe, verifyPdfMagicBytes } from '../src/utils/pdfUtils.js';
import { changePasswordSchema, loginSchema } from '../src/validators/authValidator.js';
import { createStatementSchema } from '../src/validators/statementValidator.js';
import { updateSettingsSchema } from '../src/validators/settingsValidator.js';

const SAMPLE_PDF_BYTES = Buffer.from(
  '%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n',
  'ascii'
);
const OTHER_PDF_BYTES = Buffer.from(
  '%PDF-1.4\n1 0 obj\n<< /Type /Catalog /Modified true >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n',
  'ascii'
);

let server;
let baseUrl;
let dbAvailable = false;
let dbSkipReason = '';

before(async () => {
  const app = createApp();
  server = await new Promise((resolve) => {
    const srv = app.listen(0, '127.0.0.1', () => resolve(srv));
  });
  const addr = server.address();
  baseUrl = `http://127.0.0.1:${addr.port}`;

  try {
    await prisma.$connect();
    await prisma.$queryRaw`SELECT 1`;
    // Verify required migrated table exists
    await prisma.$queryRaw`SELECT COUNT(*) AS cnt FROM admins`;
    dbAvailable = true;
  } catch (err) {
    dbAvailable = false;
    dbSkipReason = `Live MySQL integration tests skipped: ${err.message.split('\n')[0]}`;
  }
});

after(async () => {
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
  await disconnectPrisma();
});

describe('Backend Unit & Validator Checks (No Database Required)', () => {
  test('crypto helpers mask accounts, compute HMAC digests, generate refs, and build public URLs', async () => {
    assert.equal(maskAccountNumber('2050-1234-5678-9012'), '•••• •••• 9012');
    assert.equal(maskAccountNumber('1234'), '•••• 1234');
    assert.equal(maskAccountNumber(''), '••••');

    const h1 = hashAccountNumber('2050 1234 5678 9012');
    const h2 = hashAccountNumber('2050-1234-5678-9012');
    assert.equal(h1.length, 64);
    assert.equal(h1, h2);

    const vrf = generateVerificationRef();
    assert.match(vrf, /^VRF-[0-9A-F]{20}$/);

    const stmtRef = generateStatementRef();
    assert.match(stmtRef, /^STMT-\d{4}-\d{5}$/);

    assert.equal(buildPublicVerificationUrl('STMT-2026-10001'), `${env.PUBLIC_APP_URL}/verify/STMT-2026-10001`);
    assert.equal(sha256Buffer(SAMPLE_PDF_BYTES), crypto.createHash('sha256').update(SAMPLE_PDF_BYTES).digest('hex'));
  });

  test('verifyPdfMagicBytes validates genuine %PDF- signature and rejects non-PDF files', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'ibbl-pdf-test-'));
    const goodPdf = path.join(tmpDir, 'good.pdf');
    const fakePdf = path.join(tmpDir, 'fake.pdf');
    try {
      await fs.writeFile(goodPdf, SAMPLE_PDF_BYTES);
      await fs.writeFile(fakePdf, 'NOT A PDF PAYLOAD');

      assert.equal(await verifyPdfMagicBytes(goodPdf), true);
      assert.equal(await verifyPdfMagicBytes(fakePdf), false);
      assert.equal(await sha256File(goodPdf), sha256Buffer(SAMPLE_PDF_BYTES));

      await removeFileSafe(goodPdf);
      await removeFileSafe(fakePdf);
      await removeFileSafe(path.join(tmpDir, 'nonexistent.pdf'));
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });

  test('computeEffectiveStatus enforces server-side expiry and preserves Invalid/Revoked states', () => {
    assert.equal(computeEffectiveStatus('Verified', '2099-12-31'), 'Verified');
    assert.equal(computeEffectiveStatus('Verified', '2000-01-01'), 'Expired');
    assert.equal(computeEffectiveStatus('Pending', '2000-01-01'), 'Expired');
    assert.equal(computeEffectiveStatus('Invalid', '2099-12-31'), 'Invalid');
    assert.equal(computeEffectiveStatus('Revoked', '2099-12-31'), 'Revoked');
  });

  test('Zod validators enforce auth, statement, and settings input constraints', () => {
    const badLogin = loginSchema.safeParse({ identifier: '', password: '' });
    assert.equal(badLogin.success, false);

    const goodLogin = loginSchema.parse({ identifier: 'admin@qrverify.com', password: 'Secret' });
    assert.equal(goodLogin.rememberMe, false);

    const badPass = changePasswordSchema.safeParse({
      currentPassword: 'OldPassword1',
      newPassword: 'short',
      confirmPassword: 'short',
    });
    assert.equal(badPass.success, false);

    const validStmt = createStatementSchema.parse({
      accountNumber: '2050-0011-2233-4455',
      customerName: 'Test Account Holder',
      openingBalance: '10,500.25',
      closingBalance: 15250.75,
      generationDate: '2026-12-20',
      statementPeriodStart: '2026-11-01',
      statementPeriodEnd: '2026-11-30',
      currency: 'bdt',
      expiryDate: '2027-03-20',
      status: 'Verified',
      customerId: 'CUST-8899',
      fatherName: 'Father Example',
      motherName: 'Mother Example',
      mobile: '+8801711000000',
      address: 'Dhaka, Bangladesh',
      openingDate: '2020-01-15',
      lastTransaction: '2026-11-29',
      accountType: 'Mudaraba Savings',
    });
    assert.equal(validStmt.currency, 'BDT');
    assert.equal(validStmt.openingBalance, 10500.25);

    const negativeOpening = createStatementSchema.safeParse({
      ...validStmt,
      openingBalance: -50,
    });
    assert.equal(negativeOpening.success, false);

    const negativeClosing = createStatementSchema.safeParse({
      ...validStmt,
      closingBalance: '-0.01',
    });
    assert.equal(negativeClosing.success, false);

    const invalidDateOrder = createStatementSchema.safeParse({
      ...validStmt,
      statementPeriodEnd: '2026-10-01',
    });
    assert.equal(invalidDateOrder.success, false);

    const invalidMobile = createStatementSchema.safeParse({
      ...validStmt,
      mobile: 'invalid-phone-abc',
    });
    assert.equal(invalidMobile.success, false);

    const leadingZeroMobile = createStatementSchema.parse({
      ...validStmt,
      mobile: '01711000123',
    });
    assert.equal(typeof leadingZeroMobile.mobile, 'string');
    assert.equal(leadingZeroMobile.mobile, '01711000123');

    assert.equal(updateSettingsSchema.safeParse({ primaryColor: 'green' }).success, false);
    assert.equal(updateSettingsSchema.safeParse({ primaryColor: '#14532d' }).success, true);
  });
});

describe('HTTP App Wiring, Security Headers & Auth Guards (No Database Required)', () => {
  test('1. GET /api/health returns 200 OK with security headers', async () => {
    const res = await fetch(`${baseUrl}/api/health`);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.status, 'ok');
    assert.equal(body.service, 'islami-bank-qr-verification-backend');
    assert.ok(res.headers.get('x-content-type-options'));
  });

  test('CORS allows configured frontend origins including localhost:5175 in development', async () => {
    const res = await fetch(`${baseUrl}/api/health`, {
      headers: { Origin: 'http://localhost:5175' },
    });
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('access-control-allow-origin'), 'http://localhost:5175');
  });

  test('Unknown /api route returns 404 JSON', async () => {
    const res = await fetch(`${baseUrl}/api/does-not-exist`);
    assert.equal(res.status, 404);
    const body = await res.json();
    assert.equal(body.error, 'API endpoint not found.');
  });

  test('4. Protected admin routes reject unauthenticated or invalid JWT requests with 401', async () => {
    const protectedEndpoints = [
      ['GET', '/api/auth/me'],
      ['GET', '/api/statements'],
      ['POST', '/api/statements'],
      ['GET', '/api/qr'],
      ['GET', '/api/history'],
      ['POST', '/api/history/mark-read'],
      ['GET', '/api/settings'],
    ];

    for (const [method, endpoint] of protectedEndpoints) {
      const noAuth = await fetch(`${baseUrl}${endpoint}`, { method });
      assert.equal(noAuth.status, 401, `${method} ${endpoint} without token must return 401`);

      const badAuth = await fetch(`${baseUrl}${endpoint}`, {
        method,
        headers: { Authorization: 'Bearer invalid.jwt.token' },
      });
      assert.equal(badAuth.status, 401, `${method} ${endpoint} with invalid token must return 401`);
    }
  });

  test('POST /api/auth/login validates empty request body with 400 fieldErrors', async () => {
    const res = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier: '', password: '' }),
    });
    assert.equal(res.status, 400);
    const body = await res.json();
    assert.equal(body.error, 'Request validation failed.');
    assert.ok(body.fieldErrors?.identifier);
  });
});

describe('End-to-End Live MySQL API Workflow Tests (Phase 13 Suite)', () => {
  const createdStatementIds = [];
  const createdCustomerCodes = [];
  const createdQrIds = [];
  const testPassword = env.DEMO_ADMIN_PASSWORD || 'Admin@123';
  const uniqueSuffix = Date.now();
  const validStmtRef = `STMT-TEST-${uniqueSuffix}-V`;
  const expiredStmtRef = `STMT-TEST-${uniqueSuffix}-E`;
  const validCustCode = `CUST-TEST-${uniqueSuffix}-V`;
  const expiredCustCode = `CUST-TEST-${uniqueSuffix}-E`;

  let authToken = '';
  let validStatementId = null;
  let validVerificationRef = '';

  async function ensureSeededAdmin() {
    const passwordHash = await bcrypt.hash(testPassword, 10);
    await prisma.systemSettings.upsert({
      where: { id: 1 },
      update: {},
      create: { id: 1 },
    });
    const existing = await prisma.admin.findFirst({
      where: { OR: [{ email: env.DEMO_ADMIN_EMAIL.toLowerCase() }, { username: env.DEMO_ADMIN_USERNAME }] },
    });
    if (!existing) {
      await prisma.admin.create({
        data: {
          username: env.DEMO_ADMIN_USERNAME,
          email: env.DEMO_ADMIN_EMAIL.toLowerCase(),
          fullName: env.DEMO_ADMIN_NAME,
          passwordHash,
        },
      });
    }
  }

  after(async () => {
    if (!dbAvailable) return;
    // Clean up test records safely without resetting database
    if (createdQrIds.length > 0) {
      await prisma.verificationLog.deleteMany({ where: { qrVerificationId: { in: createdQrIds } } }).catch(() => {});
    }
    if (createdStatementIds.length > 0) {
      for (const id of createdStatementIds) {
        const docs = await prisma.statementDocument.findMany({ where: { statementId: id } }).catch(() => []);
        await prisma.verificationLog.deleteMany({ where: { statementId: id } }).catch(() => {});
        await prisma.bankStatement.delete({ where: { id } }).catch(() => {});
        for (const doc of docs) {
          await removeFileSafe(doc.storagePath);
        }
      }
    }
    if (createdCustomerCodes.length > 0) {
      await prisma.customer.deleteMany({ where: { customerCode: { in: createdCustomerCodes } } }).catch(() => {});
    }
  });

  test('2-3. Admin login succeeds with valid credentials and rejects wrong password', async (t) => {
    if (!dbAvailable) return t.skip(dbSkipReason);
    await ensureSeededAdmin();

    const badRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier: env.DEMO_ADMIN_EMAIL, password: 'WrongPassword99!' }),
    });
    assert.equal(badRes.status, 401);

    const okRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier: env.DEMO_ADMIN_EMAIL, password: testPassword, rememberMe: false }),
    });
    assert.equal(okRes.status, 200);
    const loginBody = await okRes.json();
    assert.ok(loginBody.token);
    assert.equal(loginBody.admin.email, env.DEMO_ADMIN_EMAIL.toLowerCase());
    assert.equal(loginBody.admin.passwordHash, undefined);
    authToken = loginBody.token;

    const meRes = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Authorization: `Bearer ${authToken}` },
    });
    assert.equal(meRes.status, 200);
    const meBody = await meRes.json();
    assert.equal(meBody.admin.email, env.DEMO_ADMIN_EMAIL.toLowerCase());
  });

  test('5-7 & 11. Create statement with PDF upload, retrieve statement, and generate QR verification', async (t) => {
    if (!dbAvailable) return t.skip(dbSkipReason);
    assert.ok(authToken, 'Expected login token from previous test');

    const form = new FormData();
    form.set('statementRefId', validStmtRef);
    form.set('accountNumber', '2050-9876-5432-1122');
    form.set('customerName', 'QA Automation Holder');
    form.set('openingBalance', '12500.00');
    form.set('closingBalance', '18900.50');
    form.set('generationDate', '2026-12-20');
    form.set('statementPeriodStart', '2026-11-01');
    form.set('statementPeriodEnd', '2026-11-30');
    form.set('currency', 'BDT');
    form.set('expiryDate', '2099-12-31');
    form.set('status', 'Verified');
    form.set('customerId', validCustCode);
    form.set('fatherName', 'Father QA');
    form.set('motherName', 'Mother QA');
    form.set('mobile', '+8801700001111');
    form.set('address', 'Motijheel, Dhaka');
    form.set('openingDate', '2021-05-10');
    form.set('lastTransaction', '2026-11-28');
    form.set('accountType', 'Mudaraba Savings');
    form.set('pdf', new Blob([SAMPLE_PDF_BYTES], { type: 'application/pdf' }), 'statement.pdf');

    createdCustomerCodes.push(validCustCode);

    const createRes = await fetch(`${baseUrl}/api/statements`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${authToken}` },
      body: form,
    });
    assert.equal(createRes.status, 201);
    const createdBody = await createRes.json();
    validStatementId = createdBody.statement.id;
    createdStatementIds.push(validStatementId);
    assert.equal(createdBody.statement.statementRefId, validStmtRef);
    assert.equal(createdBody.statement.accountMasked, '•••• •••• 1122');
    assert.equal(createdBody.statement.document.sha256Hash, sha256Buffer(SAMPLE_PDF_BYTES));

    const getRes = await fetch(`${baseUrl}/api/statements/${validStatementId}`, {
      headers: { Authorization: `Bearer ${authToken}` },
    });
    assert.equal(getRes.status, 200);
    const getBody = await getRes.json();
    assert.equal(getBody.statement.statementRefId, validStmtRef);

    const qrRes = await fetch(`${baseUrl}/api/qr/generate`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${authToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ statementId: validStatementId }),
    });
    assert.equal(qrRes.status, 201);
    const qrBody = await qrRes.json();
    createdQrIds.push(qrBody.qr.id);
    validVerificationRef = qrBody.qr.verificationRef;
    assert.ok(validVerificationRef.startsWith('VRF-'));
    assert.equal(qrBody.qr.publicUrl, `${env.PUBLIC_APP_URL}/verify/${validStmtRef}`);
    assert.ok(qrBody.qr.qrPngDataUrl.startsWith('data:image/png;base64,'));
    assert.ok(qrBody.qr.qrSvg.includes('<svg'));
  });

  test('8-10, 12-13. Public lookup, unknown ref, expired ref, PDF download & SHA-256 compare match/mismatch', async (t) => {
    if (!dbAvailable) return t.skip(dbSkipReason);

    const pubRes = await fetch(`${baseUrl}/api/public/verify/${encodeURIComponent(validStmtRef)}`);
    assert.equal(pubRes.status, 200);
    const pubBody = await pubRes.json();
    assert.equal(pubBody.found, true);
    assert.equal(pubBody.badgeLabel, 'VALID');
    assert.equal(pubBody.record.accountNumber, '•••• •••• 1122');
    assert.ok(pubBody.record.scanCount >= 1);

    // Lookup via verificationRef works too
    const vrfRes = await fetch(`${baseUrl}/api/public/verify/${encodeURIComponent(validVerificationRef)}`);
    assert.equal(vrfRes.status, 200);

    // Unknown ref
    const missRes = await fetch(`${baseUrl}/api/public/verify/NONEXISTENT-REF-999999`);
    assert.equal(missRes.status, 404);
    const missBody = await missRes.json();
    assert.equal(missBody.found, false);
    assert.equal(missBody.badgeLabel, 'INVALID');

    // Create expired statement and verify server-computed EXPIRED badge
    createdCustomerCodes.push(expiredCustCode);
    const expCreate = await fetch(`${baseUrl}/api/statements`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${authToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        statementRefId: expiredStmtRef,
        accountNumber: '2050-2222-3333-4444',
        customerName: 'Expired Statement Holder',
        openingBalance: 1000,
        closingBalance: 2000,
        generationDate: '2020-01-01',
        statementPeriodStart: '2019-12-01',
        statementPeriodEnd: '2019-12-31',
        currency: 'BDT',
        expiryDate: '2020-02-01',
        status: 'Verified',
        customerId: expiredCustCode,
        fatherName: 'Father Exp',
        motherName: 'Mother Exp',
        mobile: '+8801700002222',
        address: 'Chattogram',
        openingDate: '2018-01-01',
        lastTransaction: '2019-12-30',
        accountType: 'Savings',
      }),
    });
    assert.equal(expCreate.status, 201);
    const expCreated = await expCreate.json();
    createdStatementIds.push(expCreated.statement.id);
    assert.equal(expCreated.statement.status, 'Expired');

    const expPubRes = await fetch(`${baseUrl}/api/public/verify/${encodeURIComponent(expiredStmtRef)}`);
    assert.equal(expPubRes.status, 200);
    const expPubBody = await expPubRes.json();
    assert.equal(expPubBody.badgeLabel, 'EXPIRED');
    assert.equal(expPubBody.isAuthentic, false);

    // Date-aware Expired filter on /api/statements
    const expFilterRes = await fetch(`${baseUrl}/api/statements?status=Expired&search=${encodeURIComponent(expiredStmtRef)}`, {
      headers: { Authorization: `Bearer ${authToken}` },
    });
    assert.equal(expFilterRes.status, 200);
    const expFilterBody = await expFilterRes.json();
    assert.equal(expFilterBody.records.length, 1);
    assert.equal(expFilterBody.records[0].statementRefId, expiredStmtRef);

    // Download original PDF (backend verifies live disk SHA-256 before streaming)
    const dlRes = await fetch(`${baseUrl}/api/public/verify/${encodeURIComponent(validStmtRef)}/document`);
    assert.equal(dlRes.status, 200);
    const dlBuf = Buffer.from(await dlRes.arrayBuffer());
    assert.deepEqual(dlBuf, SAMPLE_PDF_BYTES);

    // Pre-download SHA-256 check blocks download if stored file on disk fails integrity
    const docRow = await prisma.statementDocument.findUnique({ where: { statementId: validStatementId } });
    await fs.writeFile(docRow.storagePath, OTHER_PDF_BYTES);
    const tamperedDlRes = await fetch(`${baseUrl}/api/public/verify/${encodeURIComponent(validStmtRef)}/document`);
    assert.equal(tamperedDlRes.status, 409);
    await fs.writeFile(docRow.storagePath, SAMPLE_PDF_BYTES);

    // Compare identical PDF -> MATCH
    const matchForm = new FormData();
    matchForm.set('pdf', new Blob([SAMPLE_PDF_BYTES], { type: 'application/pdf' }), 'copy.pdf');
    const matchRes = await fetch(`${baseUrl}/api/public/verify/${encodeURIComponent(validStmtRef)}/compare`, {
      method: 'POST',
      body: matchForm,
    });
    assert.equal(matchRes.status, 200);
    const matchBody = await matchRes.json();
    assert.equal(matchBody.result, 'MATCH');
    assert.equal(matchBody.matched, true);

    // Compare altered PDF -> MISMATCH
    const mismatchForm = new FormData();
    mismatchForm.set('pdf', new Blob([OTHER_PDF_BYTES], { type: 'application/pdf' }), 'altered.pdf');
    const mismatchRes = await fetch(`${baseUrl}/api/public/verify/${encodeURIComponent(validStmtRef)}/compare`, {
      method: 'POST',
      body: mismatchForm,
    });
    assert.equal(mismatchRes.status, 200);
    const mismatchBody = await mismatchRes.json();
    assert.equal(mismatchBody.result, 'MISMATCH');
    assert.equal(mismatchBody.matched, false);

    // Temporary uploaded comparison files must not remain on disk
    const tmpEntries = (await fs.readdir(env.TMP_STORAGE_DIR)).filter((f) => f !== '.gitkeep');
    assert.equal(tmpEntries.length, 0);
  });

  test('14-15. History and Settings endpoints return saved records and update settings', async (t) => {
    if (!dbAvailable) return t.skip(dbSkipReason);

    const histRes = await fetch(`${baseUrl}/api/history?search=${encodeURIComponent(validStmtRef)}`, {
      headers: { Authorization: `Bearer ${authToken}` },
    });
    assert.equal(histRes.status, 200);
    const histBody = await histRes.json();
    assert.ok(histBody.logs.length >= 1);
    assert.ok(histBody.summary.totalGenerated >= 1);
    assert.equal(typeof histBody.unreadNotifications, 'number');

    const markReadRes = await fetch(`${baseUrl}/api/history/mark-read`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${authToken}` },
    });
    assert.equal(markReadRes.status, 200);
    const markReadBody = await markReadRes.json();
    assert.equal(markReadBody.unreadNotifications, 0);

    const settingsGetRes = await fetch(`${baseUrl}/api/settings`, {
      headers: { Authorization: `Bearer ${authToken}` },
    });
    assert.equal(settingsGetRes.status, 200);
    const origSettings = await settingsGetRes.json();

    const updateRes = await fetch(`${baseUrl}/api/settings`, {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${authToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ defaultExpiryDays: origSettings.systemSettings.defaultExpiryDays }),
    });
    assert.equal(updateRes.status, 200);
    const updatedBody = await updateRes.json();
    assert.equal(updatedBody.message, 'Settings updated successfully.');
  });

  test('16-17. Edit statement & customer fields via PUT /api/statements/:id and test dedicated demo credentials', async (t) => {
    if (!dbAvailable) return t.skip(dbSkipReason);
    assert.ok(validStatementId, 'Expected statement from earlier test');

    const editedRef = `${validStmtRef}-EDITED`;
    const editedCustCode = `${validCustCode}-EDITED`;
    createdCustomerCodes.push(editedCustCode);

    const editRes = await fetch(`${baseUrl}/api/statements/${validStatementId}`, {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${authToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        statementRefId: editedRef,
        accountNumber: '3090112233447788',
        customerName: 'QA Edited Holder',
        openingBalance: 14000.25,
        closingBalance: 22100.8,
        currency: 'USD',
        generationDate: '2026-12-21',
        statementPeriodStart: '2026-12-01',
        statementPeriodEnd: '2026-12-21',
        expiryDate: '2098-12-31',
        status: 'Verified',
        customerId: editedCustCode,
        fatherName: 'Edited Father QA',
        motherName: 'Edited Mother QA',
        spouse: 'Edited Spouse QA',
        mobile: '01799887766',
        address: 'Banani, Dhaka',
        openingDate: '2022-02-01',
        lastTransaction: '2026-12-21',
        accountType: 'Current',
      }),
    });
    assert.equal(editRes.status, 200);
    const editBody = await editRes.json();
    assert.equal(editBody.statement.statementRefId, editedRef);
    assert.equal(editBody.statement.accountMasked, '•••• •••• 7788');
    assert.equal(editBody.statement.customerName, 'QA Edited Holder');
    assert.equal(editBody.statement.currency, 'USD');
    assert.equal(editBody.statement.customer.customerId, editedCustCode);
    assert.equal(editBody.statement.customer.mobile, '01799887766');
    assert.equal(editBody.statement.customer.spouse, 'Edited Spouse QA');
    assert.equal(editBody.statement.qrVerification.publicUrl, `${env.PUBLIC_APP_URL}/verify/${editedRef}`);

    // Re-fetch via public verification using edited Statement Reference ID
    const verifyEditedRes = await fetch(`${baseUrl}/api/public/verify/${encodeURIComponent(editedRef)}`);
    assert.equal(verifyEditedRes.status, 200);
    const verifyEditedBody = await verifyEditedRes.json();
    assert.equal(verifyEditedBody.record.customer.mobile, '01799887766');
    assert.equal(verifyEditedBody.record.customer.spouse, 'Edited Spouse QA');

    // Dedicated demo credentials endpoint + login test
    const demoRes = await fetch(`${baseUrl}/api/auth/demo-credentials`);
    assert.equal(demoRes.status, 200);
    const demoBody = await demoRes.json();
    assert.equal(demoBody.enabled, env.ENABLE_DEMO_LOGIN && env.NODE_ENV !== 'production');
    if (demoBody.enabled) {
      assert.equal(demoBody.email, env.DEMO_CLIENT_EMAIL);
      assert.notEqual(demoBody.email, env.DEMO_ADMIN_EMAIL);

      const demoLoginRes = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: demoBody.email, password: demoBody.password }),
      });
      assert.equal(demoLoginRes.status, 200);
      const demoLoginBody = await demoLoginRes.json();
      assert.ok(demoLoginBody.token);
      assert.equal(demoLoginBody.admin.email, env.DEMO_CLIENT_EMAIL.toLowerCase());
    }
  });
});
