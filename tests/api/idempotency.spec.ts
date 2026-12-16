import { randomUUID } from 'crypto';
import { test, expect } from '../../fixtures';
import { amounts, customers, errors } from '../../test-data';
import { errorSchema, expectSchema } from '../../schemas';

test.describe('Idempotência', { tag: '@regression' }, () => {
  const payload = { amount: amounts.pix, method: 'pix', customer: customers.valid };

  test('mesma chave e mesmo payload não duplicam a cobrança', { tag: '@smoke' }, async ({ paymentsApi }) => {
    const key = randomUUID();

    const first = await paymentsApi.createPayment(payload, key);
    const retry = await paymentsApi.createPayment(payload, key);

    expect(first.status()).toBe(201);
    expect(retry.status()).toBe(200);
    // A resposta da nova tentativa é idêntica à original: mesmo id, valor e data de criação
    expect(await retry.json()).toEqual(await first.json());
  });

  test('mesma chave com payload diferente retorna conflito e mantém o pagamento original', async ({ paymentsApi }) => {
    const key = randomUUID();
    const original = await (await paymentsApi.createPayment(payload, key)).json();

    const res = await paymentsApi.createPayment({ ...payload, amount: 9999 }, key);

    expect(res.status()).toBe(409);
    const body = await res.json();
    expectSchema(body, errorSchema);
    expect(body.error).toBe(errors.idempotencyConflict);

    // O pagamento original não pode ter sido alterado pela requisição conflitante
    const persisted = await (await paymentsApi.getPayment(original.id)).json();
    expect(persisted).toEqual(original);
  });

  test('requisição sem Idempotency-Key é rejeitada', async ({ paymentsApi }) => {
    const res = await paymentsApi.createPaymentWithoutIdempotencyKey(payload);

    expect(res.status()).toBe(400);
    expect(await res.json()).toEqual({ error: errors.idempotencyRequired });
  });
});
