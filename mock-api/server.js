// Mock de API de pagamentos (sem dependências) usado como sistema sob teste.
// Regras simplificadas inspiradas em plataformas de pagamento reais.
const http = require('http');
const { randomUUID } = require('crypto');

const PORT = process.env.PORT || 3333;
const VALID_TOKEN = 'qa-token-123';
const METHODS = ['pix', 'credit_card', 'boleto'];

const payments = new Map();

const idempotency = new Map();

function send(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(body === undefined ? '' : JSON.stringify(body));
}

function readBody(req) {
  return new Promise((resolve) => {
    let data = '';
    req.on('data', (c) => (data += c));
    req.on('end', () => {
      try {
        resolve(data ? JSON.parse(data) : {});
      } catch {
        resolve(null);
      }
    });
  });
}

function validatePayment(b) {
  const errors = [];
  if (!Number.isInteger(b.amount) || b.amount <= 0) errors.push('amount must be a positive integer (cents)');
  if (!METHODS.includes(b.method)) errors.push(`method must be one of: ${METHODS.join(', ')}`);
  if (!b.customer || !/^(\d{11}|\d{14})$/.test(String(b.customer.document || ''))) errors.push('customer.document must be a CPF (11 digits) or CNPJ (14 digits)');
  if (b.method === 'credit_card') {
    const inst = b.installments ?? 1;
    if (!Number.isInteger(inst) || inst < 1 || inst > 12) errors.push('installments must be between 1 and 12');
    if (!b.card_token) errors.push('card_token is required for credit_card');
  }
  if (b.split !== undefined) errors.push(...validateSplit(b.split));
  return errors;
}

function buildPayment(b) {
  const id = randomUUID();
  const base = { id, amount: b.amount, method: b.method, refunded_amount: 0, created_at: new Date().toISOString() };
  if (b.split) base.split = b.split;
  if (b.method === 'pix') return { ...base, status: 'pending', pix: { qr_code: `00020126BR.GOV.BCB.PIX-${id}`, expires_in: 3600 } };
  if (b.method === 'boleto') return { ...base, status: 'pending', boleto: { barcode: '34191'.padEnd(47, '0'), due_days: 3 } };
  // Cartão: token terminado em "0002" simula recusa; valores >= 1.000.000 centavos caem na análise antifraude.
  if (b.card_token.endsWith('0002')) return { ...base, status: 'declined', decline_reason: 'insufficient_funds' };
  if (b.amount >= 1_000_000) return { ...base, status: 'in_review', antifraud: { score: 87, decision: 'manual_review' } };
  return { ...base, status: 'approved', installments: b.installments ?? 1 };
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  const parts = url.pathname.split('/').filter(Boolean);

  if (req.method === 'GET' && url.pathname === '/health') return send(res, 200, { status: 'ok' });

  // Página de checkout (front-end usado nos testes E2E)
  if (req.method === 'GET' && url.pathname === '/checkout') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    return res.end(require('fs').readFileSync(require('path').join(__dirname, 'public', 'checkout.html')));
  }

  if (req.headers.authorization !== `Bearer ${VALID_TOKEN}`) return send(res, 401, { error: 'unauthorized' });

  // POST /payments
  if (req.method === 'POST' && url.pathname === '/payments') {
    const key = req.headers['idempotency-key'];
    if (!key) return send(res, 400, { error: 'Idempotency-Key header is required' });
    const body = await readBody(req);
    if (body === null) return send(res, 400, { error: 'invalid JSON' });
    if (idempotency.has(key)) {
      const prev = idempotency.get(key);
      if (prev.fingerprint !== JSON.stringify(body)) return send(res, 409, { error: 'Idempotency-Key already used with a different payload' });
      return send(res, 200, payments.get(prev.id));
    }
    const errors = validatePayment(body);
    if (errors.length) return send(res, 422, { error: 'validation_error', details: errors });
    const payment = buildPayment(body);
    if (payment.status === 'approved') creditPayables(payment);
    payments.set(payment.id, payment);
    idempotency.set(key, { id: payment.id, fingerprint: JSON.stringify(body) });
    return send(res, 201, payment);
  }

  // GET /payments/:id
  if (req.method === 'GET' && parts[0] === 'payments' && parts.length === 2) {
    const p = payments.get(parts[1]);
    return p ? send(res, 200, p) : send(res, 404, { error: 'payment_not_found' });
  }

  // POST /payments/:id/pay  (simula confirmação do Pix/boleto pelo banco - webhook)
  if (req.method === 'POST' && parts[0] === 'payments' && parts[2] === 'pay') {
    const p = payments.get(parts[1]);
    if (!p) return send(res, 404, { error: 'payment_not_found' });
    if (p.status !== 'pending') return send(res, 422, { error: `payment with status ${p.status} cannot be paid` });
    p.status = 'approved';
    creditPayables(p);
    return send(res, 200, p);
  }

  // POST /payments/:id/refunds
  if (req.method === 'POST' && parts[0] === 'payments' && parts[2] === 'refunds') {
    const p = payments.get(parts[1]);
    if (!p) return send(res, 404, { error: 'payment_not_found' });
    const body = (await readBody(req)) || {};
    if (!['approved', 'partially_refunded'].includes(p.status)) return send(res, 422, { error: 'only approved payments can be refunded' });
    const amount = body.amount ?? p.amount - p.refunded_amount;
    if (!Number.isInteger(amount) || amount <= 0) return send(res, 422, { error: 'invalid refund amount' });
    if (amount > p.amount - p.refunded_amount) return send(res, 422, { error: 'refund amount exceeds available balance' });
    p.refunded_amount += amount;
    p.status = p.refunded_amount === p.amount ? 'refunded' : 'partially_refunded';
    const response = { payment_id: p.id, amount, status: p.status, refunded_amount: p.refunded_amount };
    // Estorno sempre permitido: gera payables negativos proporcionais ao split, mesmo que o saldo fique negativo.
    if (p.split) response.reversals = debitPayables(p, amount);
    return send(res, 201, response);
  }

  // GET /recipients/:id/balance
  if (req.method === 'GET' && parts[0] === 'recipients' && parts[2] === 'balance') {
    const r = recipients.get(parts[1]);
    return r ? send(res, 200, { recipient_id: parts[1], ...r }) : send(res, 404, { error: 'recipient_not_found' });
  }

  // POST /recipients/:id/withdrawals
  if (req.method === 'POST' && parts[0] === 'recipients' && parts[2] === 'withdrawals') {
    const r = recipients.get(parts[1]);
    if (!r) return send(res, 404, { error: 'recipient_not_found' });
    const body = (await readBody(req)) || {};
    if (!Number.isInteger(body.amount) || body.amount <= 0) return send(res, 422, { error: 'invalid withdrawal amount' });
    if (r.available <= 0) return send(res, 422, { error: 'withdrawals blocked: non-positive balance' });
    if (body.amount > r.available) return send(res, 422, { error: 'insufficient balance' });
    r.available -= body.amount;
    r.withdrawn += body.amount;
    return send(res, 201, { recipient_id: parts[1], amount: body.amount, available: r.available });
  }

  // POST /subscriptions
  if (req.method === 'POST' && url.pathname === '/subscriptions') {
    const b = (await readBody(req)) || {};
    const errors = validateSubscription(b);
    if (errors.length) return send(res, 422, { error: 'validation_error', details: errors });
    const start = b.start_date ? new Date(`${b.start_date}T00:00:00Z`) : new Date();
    const firstAmount = b.plan.first_amount ?? b.plan.amount;
    const sub = {
      id: randomUUID(),
      status: 'active',
      plan: { interval: b.plan.interval, amount: b.plan.amount, first_amount: firstAmount },
      commission_pct: b.commission_pct ?? 0,
      start_date: toDate(start),
      charges: [],
      cycle: 0,
    };
    if (b.card_token.endsWith('0002')) return send(res, 402, { error: 'first_charge_declined', decline_reason: 'insufficient_funds' });
    sub.charges.push(buildCharge(sub, firstAmount, 1, start));
    sub.cycle = 1;
    sub.next_charge = nextCharge(sub);
    subscriptions.set(sub.id, sub);
    return send(res, 201, sub);
  }

  // POST /subscriptions/:id/renew  (simula o job de cobrança recorrente)
  if (req.method === 'POST' && parts[0] === 'subscriptions' && parts[2] === 'renew') {
    const sub = subscriptions.get(parts[1]);
    if (!sub) return send(res, 404, { error: 'subscription_not_found' });
    if (sub.status !== 'active') return send(res, 422, { error: `subscription with status ${sub.status} cannot be charged` });
    const charge = buildCharge(sub, sub.plan.amount, sub.cycle + 1, new Date(`${sub.next_charge.due_date}T00:00:00Z`));
    sub.charges.push(charge);
    sub.cycle += 1;
    sub.next_charge = nextCharge(sub);
    return send(res, 201, { subscription_id: sub.id, charge, next_charge: sub.next_charge });
  }

  // POST /subscriptions/:id/cancel
  if (req.method === 'POST' && parts[0] === 'subscriptions' && parts[2] === 'cancel') {
    const sub = subscriptions.get(parts[1]);
    if (!sub) return send(res, 404, { error: 'subscription_not_found' });
    if (sub.status === 'canceled') return send(res, 422, { error: 'subscription already canceled' });
    sub.status = 'canceled';
    sub.next_charge = null;
    return send(res, 200, sub);
  }

  // GET /subscriptions/:id
  if (req.method === 'GET' && parts[0] === 'subscriptions' && parts.length === 2) {
    const sub = subscriptions.get(parts[1]);
    return sub ? send(res, 200, sub) : send(res, 404, { error: 'subscription_not_found' });
  }

  return send(res, 404, { error: 'not_found' });
});

// ---------- Assinaturas / recorrência ----------
const subscriptions = new Map();
const INTERVAL_MONTHS = { monthly: 1, semiannual: 6, annual: 12 };

function validateSubscription(b) {
  const errors = [];
  const plan = b.plan || {};
  if (!INTERVAL_MONTHS[plan.interval]) errors.push('plan.interval must be monthly, semiannual or annual');
  if (!Number.isInteger(plan.amount) || plan.amount <= 0) errors.push('plan.amount must be a positive integer (cents)');
  if (plan.first_amount !== undefined && (!Number.isInteger(plan.first_amount) || plan.first_amount <= 0)) errors.push('plan.first_amount must be a positive integer (cents)');
  if (b.commission_pct !== undefined && (typeof b.commission_pct !== 'number' || b.commission_pct < 0 || b.commission_pct > 100)) errors.push('commission_pct must be between 0 and 100');
  if (!b.card_token) errors.push('card_token is required');
  if (!b.customer || !/^(\d{11}|\d{14})$/.test(String(b.customer.document || ''))) errors.push('customer.document must be a CPF (11 digits) or CNPJ (14 digits)');
  if (b.start_date !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(b.start_date)) errors.push('start_date must be in YYYY-MM-DD format');
  return errors;
}

// Split: comissão do afiliado arredondada para baixo; o restante fica com o produtor.
function buildCharge(sub, amount, cycle, date) {
  const affiliate = Math.floor((amount * sub.commission_pct) / 100);
  return { cycle, amount, date: toDate(date), status: 'approved', split: { affiliate, producer: amount - affiliate } };
}

function nextCharge(sub) {
  const due = addMonths(new Date(`${sub.start_date}T00:00:00Z`), INTERVAL_MONTHS[sub.plan.interval] * sub.cycle);
  return { cycle: sub.cycle + 1, amount: sub.plan.amount, due_date: toDate(due) };
}

// Soma meses preservando o dia; se o dia não existir no mês de destino, usa o último dia (ex.: 31/01 -> 28/02).
function addMonths(date, months) {
  const day = date.getUTCDate();
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + months, 1));
  const lastDay = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, lastDay));
  return d;
}

function toDate(d) {
  return d.toISOString().slice(0, 10);
}

server.listen(PORT, () => console.log(`Mock Payments API running at http://localhost:${PORT}`));

// ---------- Recebedores, payables e saques ----------
const recipients = new Map();

function validateSplit(split) {
  if (!Array.isArray(split) || split.length === 0) return ['split must be a non-empty array'];
  const errors = [];
  if (split.some((r) => typeof r.recipient_id !== 'string' || !r.recipient_id)) errors.push('split.recipient_id is required');
  if (split.some((r) => typeof r.percentage !== 'number' || r.percentage <= 0)) errors.push('split.percentage must be greater than 0');
  if (split.reduce((sum, r) => sum + (Number(r.percentage) || 0), 0) !== 100) errors.push('split percentages must sum to 100');
  return errors;
}

// Divide um valor conforme o split. Recebedores secundários arredondam para baixo;
// o primeiro recebedor (produtor) fica com o restante, garantindo que a soma feche o valor.
function splitAmount(split, amount) {
  const shares = split.map((r) => ({ recipient_id: r.recipient_id, amount: Math.floor((amount * r.percentage) / 100) }));
  shares[0].amount = amount - shares.slice(1).reduce((sum, s) => sum + s.amount, 0);
  return shares;
}

function recipientOf(id) {
  if (!recipients.has(id)) recipients.set(id, { available: 0, withdrawn: 0, payables: [] });
  return recipients.get(id);
}

function creditPayables(payment) {
  if (!payment.split) return;
  for (const share of splitAmount(payment.split, payment.amount)) {
    const r = recipientOf(share.recipient_id);
    r.payables.push({ payment_id: payment.id, type: 'credit', amount: share.amount });
    r.available += share.amount;
  }
}

function debitPayables(payment, refundAmount) {
  return splitAmount(payment.split, refundAmount).map((share) => {
    const r = recipientOf(share.recipient_id);
    r.payables.push({ payment_id: payment.id, type: 'refund', amount: -share.amount });
    r.available -= share.amount;
    return { recipient_id: share.recipient_id, amount: -share.amount };
  });
}
