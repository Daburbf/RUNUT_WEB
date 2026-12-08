import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import request from 'supertest';

// Stub OpenAI-compatible AI server untuk pengujian profil penulisan
const aiStub = http.createServer((req, res) => {
  let body = '';
  req.on('data', (c) => (body += c));
  req.on('end', () => {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(
      JSON.stringify({
        choices: [
          {
            message: {
              content: JSON.stringify({
                summary: 'Ringkasan analisis profil penulisan.',
                issues: [],
              }),
            },
          },
        ],
      }),
    );
  });
});
await new Promise((resolve) => aiStub.listen(0, '127.0.0.1', resolve));
const aiStubUrl = `http://127.0.0.1:${aiStub.address().port}/v1`;

process.env.NODE_ENV = 'test';
process.env.RATE_LIMIT_AUTH_MAX = '1000';
process.env.RATE_LIMIT_ANALYSIS_MAX = '1000';
process.env.RATE_LIMIT_EXPORT_MAX = '1000';
process.env.RATE_LIMIT_PAYMENT_MAX = '1000';
process.env.JWT_ACCESS_SECRET = 'test-secret-yang-cukup-panjang-32-karakter';
process.env.AI_PROVIDER = 'openai';
process.env.AI_BASE_URL = aiStubUrl;
process.env.AI_API_KEY = 'test-stub-key';
process.env.AI_MODEL = 'qwen/qwen3-next-80b-a3b-instruct:free';
process.env.STRICT_FREE_AI_ONLY = 'false';

const { createApp } = await import('../src/app.js');
const { config } = await import('../src/config.js');
const { setMailSender } = await import('../src/services/mailer.js');
const { cleanupExpiredDocuments, startRetentionJob } = await import('../src/services/retention.js');
const {
  users,
  documents,
  payments,
  tokenTransactions,
  refreshTokens,
} = await import('../src/repositories/index.js');

const app = createApp();
const uniqueEmail = (prefix = 'gap') => `${prefix}${Date.now()}${Math.random().toString(16).slice(2, 8)}@runut.test`;

test.after(() => {
  aiStub.close();
});

async function registerAndLogin(prefix = 'gap', initialTokens = 0) {
  const email = uniqueEmail(prefix);
  const password = 'PasswordKuat123!';
  const prevMail = { ...config.mail };
  config.mail.configured = false;
  config.mail.host = '';
  const agent = request.agent(app);
  try {
    const res = await agent.post('/api/auth/register').send({
      name: 'Penguji Runut',
      email,
      password,
    });
    assert.equal(res.status, 201, `register failed: ${JSON.stringify(res.body)}`);
    const userId = res.body.user.id;
    if (initialTokens > 0) {
      await tokenTransactions.credit({
        user_id: userId,
        amount: initialTokens,
        type: 'purchase',
        description: 'Top-up pengujian',
      });
    }
    return { agent, email, password, userId, token: res.body.accessToken };
  } finally {
    Object.assign(config.mail, prevMail);
  }
}

test('BB-043: Alur lengkap forgot-password & reset-password (via tautan token & OTP), menolak token salah/kedaluwarsa, dan mencabut sesi lama', async () => {
  const { agent, email, password, userId, token: oldAccessToken } = await registerAndLogin('reset');

  const prevMail = { ...config.mail };
  const sentEmails = [];
  config.mail.configured = true;
  config.mail.host = 'smtp.test.local';
  config.mail.user = 'noreply@runut.test';
  config.mail.pass = 'secret';
  setMailSender(async (msg) => {
    sentEmails.push(msg);
    return { messageId: 'mock-msg-id' };
  });

  try {
    const forgotRes = await request(app).post('/api/auth/forgot-password').send({ email });
    assert.equal(forgotRes.status, 200);
    assert.equal(forgotRes.body.ok, true);
    assert.equal(sentEmails.length, 1);

    const emailText = sentEmails[0].text;
    const tokenMatch = emailText.match(/token=([a-f0-9]{64})/);
    const otpMatch = emailText.match(/10 menit\):\s*(\d{6})/);
    assert.ok(tokenMatch, 'tautan reset harus memuat token 64 hex');
    assert.ok(otpMatch, 'email reset harus memuat OTP 6 digit');
    const resetToken = tokenMatch[1];

    const cooldownRes = await request(app).post('/api/auth/forgot-password').send({ email });
    assert.equal(cooldownRes.status, 429);
    assert.equal(cooldownRes.body.code, 'OTP_COOLDOWN');

    const shortPw = await request(app).post('/api/auth/reset-password').send({ token: resetToken, password: '123' });
    assert.equal(shortPw.status, 400);

    const badToken = await request(app).post('/api/auth/reset-password').send({ token: '0'.repeat(64), password: 'PasswordBaru123!' });
    assert.equal(badToken.status, 400);

    const missingFields = await request(app).post('/api/auth/reset-password').send({ password: 'PasswordBaru123!' });
    assert.equal(missingFields.status, 400);

    const newPassword = 'PasswordBaruSangatAman99!';
    const resetOk = await request(app).post('/api/auth/reset-password').send({ token: resetToken, password: newPassword });
    assert.equal(resetOk.status, 200);
    assert.equal(resetOk.body.ok, true);

    const oldMe = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${oldAccessToken}`);
    assert.equal(oldMe.status, 401);

    const oldRefresh = await agent.post('/api/auth/refresh');
    assert.equal(oldRefresh.status, 401);

    const loginOld = await request(app).post('/api/auth/login').send({ email, password });
    assert.equal(loginOld.status, 401);

    const loginNew = await request(app).post('/api/auth/login').send({ email, password: newPassword });
    assert.equal(loginNew.status, 200);
    assert.ok(loginNew.body.accessToken);

    await users.update(userId, { otp_sent_at: new Date(Date.now() - 120_000).toISOString() });
    const forgot2 = await request(app).post('/api/auth/forgot-password').send({ email });
    assert.equal(forgot2.status, 200);
    const otp2 = sentEmails[1].text.match(/10 menit\):\s*(\d{6})/)[1];

    const resetViaOtp = await request(app).post('/api/auth/reset-password').send({
      email,
      otp: otp2,
      password: 'PasswordOtpBaru88!',
    });
    assert.equal(resetViaOtp.status, 200);
    assert.equal(resetViaOtp.body.ok, true);
  } finally {
    setMailSender(null);
    Object.assign(config.mail, prevMail);
  }
});

test('BB-044: Kirim ulang OTP verifikasi (/api/auth/resend-otp) menerapkan cooldown 60 detik & mengirim kode baru setelah cooldown', async () => {
  const email = uniqueEmail('resend');
  const prevMail = { ...config.mail };
  const sentEmails = [];
  config.mail.configured = true;
  config.mail.host = 'smtp.test.local';
  config.mail.user = 'noreply@runut.test';
  config.mail.pass = 'secret';
  setMailSender(async (msg) => {
    sentEmails.push(msg);
    return { messageId: 'mock-resend-id' };
  });

  try {
    const reg = await request(app).post('/api/auth/register').send({
      name: 'Penguji OTP',
      email,
      password: 'PasswordKuat123!',
    });
    assert.equal(reg.status, 201);
    assert.equal(reg.body.requires_verification, true);
    assert.equal(sentEmails.length, 1);

    const tooFast = await request(app).post('/api/auth/resend-otp').send({ email });
    assert.equal(tooFast.status, 429);
    assert.equal(tooFast.body.code, 'OTP_COOLDOWN');

    const user = await users.findByEmail(email);
    await users.update(user.id, { otp_sent_at: new Date(Date.now() - 120_000).toISOString() });

    const resent = await request(app).post('/api/auth/resend-otp').send({ email });
    assert.equal(resent.status, 200);
    assert.equal(resent.body.ok, true);
    assert.equal(sentEmails.length, 2);

    const newOtp = sentEmails[1].text.match(/(\d{6})/)[1];
    const verify = await request(app).post('/api/auth/verify-otp').send({ email, otp: newOtp });
    assert.equal(verify.status, 200);
    assert.ok(verify.body.accessToken);
  } finally {
    setMailSender(null);
    Object.assign(config.mail, prevMail);
  }
});

test('BB-045: Riwayat saldo, transaksi token (/api/tokens/transactions), dan transaksi unduhan (/api/tokens/downloads)', async () => {
  const { token, userId } = await registerAndLogin('ledger', 5);

  const doc = await documents.create({
    user_id: userId,
    title: 'Naskah Uji Ledger',
    original_text: 'Ini adalah kalimat contoh untuk menguji riwayat transaksi token dan unduhan pada aplikasi Runut secara lengkap dan akurat.',
    word_count: 20,
    token_cost: 1,
    analysis: { summary: 'Ringkasan', issues: [], stats: { word_count: 20 } },
    issues: [],
  });
  await tokenTransactions.deduct({
    user_id: userId,
    amount: 1,
    type: 'analysis',
    description: 'Analisis naskah uji ledger',
    reference_id: doc.id,
  });

  const resv = await request(app)
    .post(`/api/documents/${doc.id}/download/reserve`)
    .set('Authorization', `Bearer ${token}`)
    .send({ format: 'txt' });
  assert.equal(resv.status, 201, `reserve failed: ${JSON.stringify(resv.body)}`);
  const txId = resv.body.transaction.id;

  const commit = await request(app)
    .post(`/api/documents/${doc.id}/download/${txId}/commit`)
    .set('Authorization', `Bearer ${token}`);
  assert.equal(commit.status, 200);

  const bal = await request(app).get('/api/tokens').set('Authorization', `Bearer ${token}`);
  assert.equal(bal.status, 200);
  assert.equal(bal.body.balance, 3);
  assert.equal(bal.body.total_purchased, 5);
  assert.equal(bal.body.total_used, 2);

  const txs = await request(app).get('/api/tokens/transactions?limit=20').set('Authorization', `Bearer ${token}`);
  assert.equal(txs.status, 200);
  assert.equal(txs.body.balance, 3);
  assert.ok(txs.body.transactions.length >= 3);
  assert.ok(txs.body.download_transactions.length >= 1);

  const dls = await request(app).get('/api/tokens/downloads?limit=20').set('Authorization', `Bearer ${token}`);
  assert.equal(dls.status, 200);
  assert.equal(dls.body.download_transactions.length, 1);
  assert.equal(dls.body.download_transactions[0].state, 'committed');
});

test('BB-046: Unduh Invoice Pembayaran PDF (/api/payments/:orderId/invoice) & cabang status pembayaran', async () => {
  const userA = await registerAndLogin('invA', 0);
  const userB = await registerAndLogin('invB', 0);

  const orderId = `RUNUT-INV-${Date.now()}`;
  await payments.create({
    order_id: orderId,
    user_id: userA.userId,
    package_id: 'hemat',
    package_label: 'Paket Hemat (5 Token)',
    token_amount: 5,
    amount: 5000,
    method: 'qris',
    method_label: 'QRIS',
    status: 'paid',
    paid_at: new Date().toISOString(),
  });

  const invOk = await request(app)
    .get(`/api/payments/${orderId}/invoice`)
    .set('Authorization', `Bearer ${userA.token}`);
  assert.equal(invOk.status, 200);
  assert.match(invOk.headers['content-type'], /application\/pdf/);
  assert.match(invOk.headers['content-disposition'], new RegExp(`invoice-${orderId}\\.pdf`));
  assert.equal(invOk.body.subarray(0, 4).toString('ascii'), '%PDF');

  const invOther = await request(app)
    .get(`/api/payments/${orderId}/invoice`)
    .set('Authorization', `Bearer ${userB.token}`);
  assert.equal(invOther.status, 403);

  const invMissing = await request(app)
    .get('/api/payments/RUNUT-TIDAK-ADA/invoice')
    .set('Authorization', `Bearer ${userA.token}`);
  assert.equal(invMissing.status, 404);

  const cancelPaid = await request(app)
    .post(`/api/payments/${orderId}/cancel`)
    .set('Authorization', `Bearer ${userA.token}`);
  assert.equal(cancelPaid.status, 409);
  assert.equal(cancelPaid.body.code, 'PAYMENT_ALREADY_PAID');

  const cancelledOrderId = `RUNUT-CANC-${Date.now()}`;
  await payments.create({
    order_id: cancelledOrderId,
    user_id: userA.userId,
    package_id: 'hemat',
    package_label: 'Paket Hemat',
    token_amount: 5,
    amount: 5000,
    method: 'qris',
    method_label: 'QRIS',
    status: 'cancelled',
  });
  const cancelAgain = await request(app)
    .post(`/api/payments/${cancelledOrderId}/cancel`)
    .set('Authorization', `Bearer ${userA.token}`);
  assert.equal(cancelAgain.status, 200);
  assert.equal(cancelAgain.body.cancelled, true);

  const listRes = await request(app)
    .get('/api/payments')
    .set('Authorization', `Bearer ${userA.token}`);
  assert.equal(listRes.status, 200);
  assert.ok(listRes.body.orders.length >= 2);
});

test('BB-047: BVA batas atas - berkas > MAX_UPLOAD_BYTES ditolak HTTP 413 dan payload/teks > AI_MAX_CHARS ditolak HTTP 400/413', async () => {
  const { token } = await registerAndLogin('bva', 5);

  const oversizedBuf = Buffer.alloc(10 * 1024 * 1024 + 1024, 0x41);
  const uploadRes = await request(app)
    .post('/api/analysis/estimate')
    .set('Authorization', `Bearer ${token}`)
    .attach('file', oversizedBuf, 'terlalu-besar.txt');
  assert.equal(uploadRes.status, 413);

  const hugeText = ('kata '.repeat(45_000)).trim(); // >200.000 chars
  const analysisRes = await request(app)
    .post('/api/analysis')
    .set('Authorization', `Bearer ${token}`)
    .send({ text: hugeText, ai_consent: true });
  assert.ok([400, 413].includes(analysisRes.status), `expected 400 or 413, got ${analysisRes.status}`);
});

test('BB-048: Analisis multi-profil penulisan (skripsi, jurnal, bisnis) dan cabang error dokumen', async () => {
  const { token } = await registerAndLogin('profile', 5);

  const sampleText =
    'Penelitian ini bertujuan menganalisis efektivitas penerapan metode evaluasi perangkat lunak berbasis pengujian otomatis pada sistem informasi akademik universitas di Indonesia tahun ini.';

  for (const profile of ['skripsi', 'jurnal', 'bisnis']) {
    const res = await request(app)
      .post('/api/analysis')
      .set('Authorization', `Bearer ${token}`)
      .send({
        text: sampleText,
        title: `Uji Profil ${profile}`,
        writing_profile: profile,
        ai_consent: true,
      });
    assert.equal(res.status, 201, `profile ${profile} failed: ${JSON.stringify(res.body)}`);
    assert.ok(res.body.document.id);
  }

  const notFoundDoc = await request(app)
    .get('/api/documents/doc-tidak-ada')
    .set('Authorization', `Bearer ${token}`);
  assert.equal(notFoundDoc.status, 404);

  const emptyBulkDel = await request(app)
    .delete('/api/documents')
    .set('Authorization', `Bearer ${token}`)
    .send({ ids: [] });
  assert.equal(emptyBulkDel.status, 400);
});

test('WB-D07b: Cakupan cabang retention.js (cleanup tanpa kedaluwarsa, dengan kedaluwarsa, dan startRetentionJob)', async () => {
  const { userId } = await registerAndLogin('ret', 2);

  const noneDeleted = await cleanupExpiredDocuments();
  assert.equal(typeof noneDeleted, 'number');

  const expiredDoc = await documents.create({
    user_id: userId,
    title: 'Dokumen Kedaluwarsa',
    original_text: 'Teks dokumen yang sudah melewati masa retensi tiga puluh hari sesuai ketentuan sistem penyimpanan dokumen Runut.',
    word_count: 16,
    token_cost: 1,
    analysis: { summary: 'Ok', issues: [] },
    issues: [],
    expires_at: new Date(Date.now() - 86_400_000).toISOString(),
  });
  await refreshTokens.create({
    user_id: userId,
    token_hash: 'expired-hash-' + Date.now(),
    expires_at: new Date(Date.now() - 60_000).toISOString(),
  });

  const deletedCount = await cleanupExpiredDocuments();
  assert.ok(deletedCount >= 1);
  const checkGone = await documents.findById(expiredDoc.id);
  assert.equal(checkGone, null);

  const timer = startRetentionJob(60_000);
  assert.ok(timer);
  clearInterval(timer);
});
