import { test, expect } from '../../fixtures';
import { amounts, cards, customers, errors } from '../../test-data';
import { errorSchema, expectSchema, paymentSchema } from '../../schemas';

test.describe('Pix', { tag: '@regression' }, () => {
  test('gera QR Code com status pendente', { tag: '@smoke' }, async ({ paymentsApi }) => {
    const res = await paymentsApi.createPayment({ amount: amounts.pix, method: 'pix', customer: customers.valid });

    expect(res.status()).toBe(201);
    const body = await res.json();
    expectSchema(body, paymentSchema);
    expect(body).toMatchObject({ amount: amounts.pix, method: 'pix', status: 'pending', refunded_amount: 0 });
    expect(body.pix.qr_code).toContain('BR.GOV.BCB.PIX');
    expect(body.pix.qr_code).toContain(body.id);
    expect(body.pix.expires_in).toBe(3600);
  });

  test('confirmação do pagamento altera status para aprovado', async ({ paymentsApi }) => {
    const created = await paymentsApi.createPix(amounts.pix);

    const res = await paymentsApi.confirmPayment(created.id);

    expect(res.status()).toBe(200);
    const body = await res.json();
    expect(body).toEqual({ ...created, status: 'approved' });

    // Verifica que a mudança foi persistida
    const persisted = await (await paymentsApi.getPayment(created.id)).json();
    expect(persisted.status).toBe('approved');
  });

  test('não permite confirmar um pagamento já aprovado', async ({ paymentsApi }) => {
    const { id } = await paymentsApi.createPix(amounts.pix);
    await paymentsApi.confirmPayment(id);

    const res = await paymentsApi.confirmPayment(id);

    expect(res.status()).toBe(422);
    const body = await res.json();
    expectSchema(body, errorSchema);
    expect(body.error).toBe(errors.alreadyPaid);
  });
});

test.describe('Boleto', { tag: '@regression' }, () => {
  test('gera linha digitável com 47 dígitos', { tag: '@smoke' }, async ({ paymentsApi }) => {
    const res = await paymentsApi.createPayment({ amount: amounts.boleto, method: 'boleto', customer: customers.valid });

    expect(res.status()).toBe(201);
    const body = await res.json();
    expectSchema(body, paymentSchema);
    expect(body).toMatchObject({ amount: amounts.boleto, method: 'boleto', status: 'pending' });
    expect(body.boleto.barcode).toMatch(/^\d{47}$/);
    expect(body.boleto.due_days).toBe(3);
  });

  test('rejeita emissão sem CPF válido do pagador', async ({ paymentsApi }) => {
    const res = await paymentsApi.createPayment({ amount: amounts.boleto, method: 'boleto', customer: customers.withoutDocument });

    expect(res.status()).toBe(422);
    const body = await res.json();
    expectSchema(body, errorSchema);
    expect(body).toEqual({ error: errors.validation, details: [errors.details.document] });
  });
});

test.describe('Cartão de crédito', { tag: '@regression' }, () => {
  test('aprova pagamento parcelado em 12x', { tag: '@smoke' }, async ({ paymentsApi }) => {
    const res = await paymentsApi.createPayment({
      amount: 120000, method: 'credit_card', installments: 12, card_token: cards.approved, customer: customers.valid,
    });

    expect(res.status()).toBe(201);
    const body = await res.json();
    expectSchema(body, paymentSchema);
    expect(body).toMatchObject({ amount: 120000, method: 'credit_card', status: 'approved', installments: 12 });
    expect(body.decline_reason).toBeUndefined();
  });

  test('recusa por saldo insuficiente', async ({ paymentsApi }) => {
    const res = await paymentsApi.createPayment({
      amount: amounts.card, method: 'credit_card', card_token: cards.insufficientFunds, customer: customers.valid,
    });

    expect(res.status()).toBe(201);
    const body = await res.json();
    expectSchema(body, paymentSchema);
    expect(body).toMatchObject({ status: 'declined', decline_reason: 'insufficient_funds' });
    expect(body.installments).toBeUndefined();
  });
});

test.describe('Antifraude', { tag: '@regression' }, () => {
  test('pagamento no limite vai para análise manual', async ({ paymentsApi }) => {
    const res = await paymentsApi.createPayment({
      amount: amounts.antifraudThreshold, method: 'credit_card', card_token: cards.approved, customer: customers.valid,
    });

    const body = await res.json();
    expectSchema(body, paymentSchema);
    expect(body.status).toBe('in_review');
    expect(body.antifraud).toEqual({ score: 87, decision: 'manual_review' });
  });

  test('pagamento um centavo abaixo do limite é aprovado sem análise', async ({ paymentsApi }) => {
    const res = await paymentsApi.createPayment({
      amount: amounts.antifraudThreshold - 1, method: 'credit_card', card_token: cards.approved, customer: customers.valid,
    });

    const body = await res.json();
    expectSchema(body, paymentSchema);
    expect(body.status).toBe('approved');
    expect(body.antifraud).toBeUndefined();
  });
});

test.describe('Consulta de pagamento', { tag: '@regression' }, () => {
  test('retorna pagamento existente', async ({ paymentsApi }) => {
    const created = await paymentsApi.createPix(amounts.pix);

    const res = await paymentsApi.getPayment(created.id);

    expect(res.status()).toBe(200);
    expect(await res.json()).toEqual(created);
  });

  test('retorna 404 para pagamento inexistente', async ({ paymentsApi }) => {
    const res = await paymentsApi.getPayment('id-inexistente');

    expect(res.status()).toBe(404);
    expect(await res.json()).toEqual({ error: errors.paymentNotFound });
  });
});

test.describe('Validações de contrato', { tag: '@regression' }, () => {
  const d = errors.details;
  const invalidCases = [
    { name: 'valor zero', data: { amount: 0, method: 'pix', customer: customers.valid }, expected: d.amount },
    { name: 'valor negativo', data: { amount: -100, method: 'pix', customer: customers.valid }, expected: d.amount },
    { name: 'valor com casas decimais', data: { amount: 10.5, method: 'pix', customer: customers.valid }, expected: d.amount },
    { name: 'método inexistente', data: { amount: 1000, method: 'cheque', customer: customers.valid }, expected: d.method },
    { name: 'CPF inválido', data: { amount: 1000, method: 'pix', customer: customers.invalidDocument }, expected: d.document },
    { name: 'parcelas acima do limite', data: { amount: 1000, method: 'credit_card', installments: 13, card_token: cards.approved, customer: customers.valid }, expected: d.installments },
    { name: 'cartão sem token', data: { amount: 1000, method: 'credit_card', customer: customers.valid }, expected: d.cardToken },
  ];

  for (const { name, data, expected } of invalidCases) {
    test(`rejeita pagamento com ${name}`, async ({ paymentsApi }) => {
      const res = await paymentsApi.createPayment(data);

      expect(res.status()).toBe(422);
      const body = await res.json();
      expectSchema(body, errorSchema);
      // Garante que apenas o campo inválido foi apontado
      expect(body).toEqual({ error: errors.validation, details: [expected] });
    });
  }

  test('aponta todos os campos inválidos de uma vez', async ({ paymentsApi }) => {
    const res = await paymentsApi.createPayment({ amount: 0, method: 'cheque', customer: customers.invalidDocument });

    expect(res.status()).toBe(422);
    expect((await res.json()).details).toEqual([d.amount, d.method, d.document]);
  });
});

test.describe('Segurança', { tag: '@regression' }, () => {
  test('aceita requisição com token válido', { tag: '@smoke' }, async ({ paymentsApi }) => {
    const res = await paymentsApi.createPayment({ amount: 1000, method: 'pix', customer: customers.valid });

    expect(res.status()).toBe(201);
    expectSchema(await res.json(), paymentSchema);
  });

  test('rejeita requisição com token inválido', async ({ playwright, baseURL }) => {
    const anonymous = await playwright.request.newContext({ baseURL, extraHTTPHeaders: { Authorization: 'Bearer token-invalido' } });

    const res = await anonymous.post('/payments', {
      data: { amount: 1000, method: 'pix', customer: customers.valid },
      headers: { 'Idempotency-Key': 'qualquer' },
    });

    expect(res.status()).toBe(401);
    expect(await res.json()).toEqual({ error: errors.unauthorized });
    await anonymous.dispose();
  });
});
