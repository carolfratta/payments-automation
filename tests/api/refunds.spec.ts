import { test, expect } from '../../fixtures';
import { amounts, errors } from '../../test-data';
import { errorSchema, expectSchema } from '../../schemas';

test.describe('Estornos', { tag: '@regression' }, () => {
  test('estorno total altera status para refunded', { tag: '@smoke' }, async ({ paymentsApi }) => {
    const payment = await paymentsApi.createApprovedCardPayment(amounts.card);

    const res = await paymentsApi.refund(payment.id);

    expect(res.status()).toBe(201);
    expect(await res.json()).toEqual({ payment_id: payment.id, amount: 10000, status: 'refunded', refunded_amount: 10000 });

    const persisted = await (await paymentsApi.getPayment(payment.id)).json();
    expect(persisted).toMatchObject({ status: 'refunded', refunded_amount: 10000, amount: 10000 });
  });

  test('estornos parciais acumulam até o valor total', async ({ paymentsApi }) => {
    const payment = await paymentsApi.createApprovedCardPayment(amounts.card);

    const partial = await paymentsApi.refund(payment.id, 3000);
    expect(await partial.json()).toEqual({ payment_id: payment.id, amount: 3000, status: 'partially_refunded', refunded_amount: 3000 });

    const rest = await paymentsApi.refund(payment.id, 7000);
    expect(await rest.json()).toEqual({ payment_id: payment.id, amount: 7000, status: 'refunded', refunded_amount: 10000 });
  });

  test('estorno um centavo acima do saldo disponível é rejeitado sem alterar o saldo', async ({ paymentsApi }) => {
    const payment = await paymentsApi.createApprovedCardPayment(amounts.card);
    await paymentsApi.refund(payment.id, 8000);

    const res = await paymentsApi.refund(payment.id, 2001);

    expect(res.status()).toBe(422);
    const body = await res.json();
    expectSchema(body, errorSchema);
    expect(body.error).toBe(errors.refundExceedsBalance);

    const persisted = await (await paymentsApi.getPayment(payment.id)).json();
    expect(persisted).toMatchObject({ status: 'partially_refunded', refunded_amount: 8000 });
  });

  test('pagamento pendente não pode ser estornado', async ({ paymentsApi }) => {
    const created = await paymentsApi.createPix(amounts.pix);

    const res = await paymentsApi.refund(created.id);

    expect(res.status()).toBe(422);
    expect(await res.json()).toEqual({ error: errors.refundNotAllowed });

    const persisted = await (await paymentsApi.getPayment(created.id)).json();
    expect(persisted).toEqual(created);
  });

  test('pagamento totalmente estornado não aceita novo estorno', async ({ paymentsApi }) => {
    const payment = await paymentsApi.createApprovedCardPayment(amounts.card);
    await paymentsApi.refund(payment.id);

    const res = await paymentsApi.refund(payment.id, 1);

    expect(res.status()).toBe(422);
    expect(await res.json()).toEqual({ error: errors.refundNotAllowed });

    const persisted = await (await paymentsApi.getPayment(payment.id)).json();
    expect(persisted.refunded_amount).toBe(10000);
  });
});
