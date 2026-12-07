import test from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { estimateTextAnalysis } from '../src/services/tokens.js';
import { cleanupExpiredDocuments } from '../src/services/retention.js';
import {
  users,
  documents,
  documentFiles,
  payments,
} from '../src/repositories/index.js';

test('DEF-WB-04 / DEF-BB-01: estimateTextAnalysis returns token_cost 0 for < 20 words and 1 at 20 words', () => {
  const empty = estimateTextAnalysis('', 10);
  assert.equal(empty.word_count, 0);
  assert.equal(empty.token_cost, 0);
  assert.equal(empty.too_short, true);
  assert.equal(empty.can_analyze, false);

  const nineteen = estimateTextAnalysis(Array.from({ length: 19 }, (_, i) => `kata${i}`).join(' '), 10);
  assert.equal(nineteen.word_count, 19);
  assert.equal(nineteen.token_cost, 0);
  assert.equal(nineteen.too_short, true);
  assert.equal(nineteen.can_analyze, false);
  assert.equal(nineteen.balance_after, 10);

  const twenty = estimateTextAnalysis(Array.from({ length: 20 }, (_, i) => `kata${i}`).join(' '), 10);
  assert.equal(twenty.word_count, 20);
  assert.equal(twenty.token_cost, 1);
  assert.equal(twenty.too_short, false);
  assert.equal(twenty.can_analyze, true);
  assert.equal(twenty.balance_after, 9);
});

test('DEF-WB-02: DELETE /api/payments/:orderId blocks pending and paid orders, allows cancelled orders', async () => {
  const app = createApp();

  const reg = await request(app)
    .post('/api/auth/register')
    .send({ name: 'Tester Bayar', email: 'payguard@example.com', password: 'Password123!' });
  assert.equal(reg.status, 201);
  const token = reg.body.accessToken;
  const userId = reg.body.user.id;

  const pendingOrder = await payments.create({
    user_id: userId,
    order_id: 'RUNUT-TEST-PENDING-1',
    package_id: 'hemat',
    package_label: 'Hemat',
    token_amount: 5,
    method: 'qris',
    method_label: 'QRIS',
    channel: 'qris',
    amount: 5000,
    status: 'pending',
    provider: 'midtrans',
    expires_at: new Date(Date.now() + 600000).toISOString(),
  });

  const paidOrder = await payments.create({
    user_id: userId,
    order_id: 'RUNUT-TEST-PAID-1',
    package_id: 'hemat',
    package_label: 'Hemat',
    token_amount: 5,
    method: 'qris',
    method_label: 'QRIS',
    channel: 'qris',
    amount: 5000,
    status: 'paid',
    provider: 'midtrans',
    paid_at: new Date().toISOString(),
  });

  const cancelledOrder = await payments.create({
    user_id: userId,
    order_id: 'RUNUT-TEST-CANCELLED-1',
    package_id: 'hemat',
    package_label: 'Hemat',
    token_amount: 5,
    method: 'qris',
    method_label: 'QRIS',
    channel: 'qris',
    amount: 5000,
    status: 'cancelled',
    provider: 'midtrans',
  });

  const delPending = await request(app)
    .delete(`/api/payments/${pendingOrder.order_id}`)
    .set('Authorization', `Bearer ${token}`);
  assert.equal(delPending.status, 409);
  assert.equal(delPending.body.code, 'PAYMENT_STILL_PENDING');

  const delPaid = await request(app)
    .delete(`/api/payments/${paidOrder.order_id}`)
    .set('Authorization', `Bearer ${token}`);
  assert.equal(delPaid.status, 409);
  assert.equal(delPaid.body.code, 'PAYMENT_ALREADY_PAID');

  const delCancelled = await request(app)
    .delete(`/api/payments/${cancelledOrder.order_id}`)
    .set('Authorization', `Bearer ${token}`);
  assert.equal(delCancelled.status, 200);
  assert.equal(delCancelled.body.deleted, true);

  // Confirm pending & paid still exist in storage
  assert.ok(await payments.findByOrderId(pendingOrder.order_id));
  assert.ok(await payments.findByOrderId(paidOrder.order_id));
  assert.equal(await payments.findByOrderId(cancelledOrder.order_id), null);
});

test('DEF-WB-01: cleanupExpiredDocuments removes expired document and persistent file metadata', async () => {
  const user = await users.create({
    name: 'Tester Retensi',
    email: 'retensi@example.com',
    password_hash: 'hash',
    token_balance: 0,
  });

  const expiredDoc = await documents.create({
    user_id: user.id,
    title: 'Dokumen Kedaluwarsa',
    original_text: 'Isi dokumen yang sudah melewati masa retensi tiga puluh hari.',
    revised_text: 'Isi dokumen yang sudah melewati masa retensi tiga puluh hari.',
    word_count: 10,
    token_cost: 1,
    file_name: 'lama.txt',
    status: 'analyzed',
    expires_at: new Date(Date.now() - 60000).toISOString(),
  });

  await documentFiles.save({
    document_id: expiredDoc.id,
    user_id: user.id,
    original_name: 'lama.txt',
    ext: 'txt',
    size_bytes: 64,
    sha256: 'abc123',
    storage_provider: 'postgres',
    storage_key: null,
    content: Buffer.from('isi lama'),
  });

  assert.ok(await documentFiles.findByDocumentId(expiredDoc.id));

  const cleanedCount = await cleanupExpiredDocuments();
  assert.equal(cleanedCount, 1);
  assert.equal(await documents.findById(expiredDoc.id), null);
  assert.equal(await documentFiles.findByDocumentId(expiredDoc.id), null);
});
