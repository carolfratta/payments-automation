import { randomUUID } from 'crypto';
import { test, expect } from '../../fixtures';
import { PaymentsApi } from '../../api-client/PaymentsApi';
import { cards, customers, errors } from '../../test-data';
import { balanceSchema, errorSchema, expectSchema } from '../../schemas';

// Regra de negócio: o estorno é sempre permitido. Ele gera payables negativos proporcionais ao split,
// mesmo que o recebedor já tenha sacado o valor. O saldo pode ficar negativo, saques ficam bloqueados
// e as próximas vendas compensam o débito.

/** Cada teste usa recebedores próprios para não compartilhar saldo com outros testes. */
function newRecipients() {
  return { producer: `rec_producer_${randomUUID()}`, affiliate: `rec_affiliate_${randomUUID()}` };
}

async function createSplitSale(paymentsApi: PaymentsApi, rec: { producer: string; affiliate: string }, amount = 10000) {
  const res = await paymentsApi.createPayment({
    amount,
    method: 'credit_card',
    card_token: cards.approved,
    customer: customers.valid,
    split: [
      { recipient_id: rec.producer, percentage: 70 },
      { recipient_id: rec.affiliate, percentage: 30 },
    ],
  });
  expect(res.status()).toBe(201);
  return res.json();
}

async function balanceOf(paymentsApi: PaymentsApi, recipientId: string) {
  const res = await paymentsApi.getBalance(recipientId);
  expect(res.status()).toBe(200);
  const body = await res.json();
  expectSchema(body, balanceSchema);
  return body;
}

test.describe('Payables e split', { tag: '@regression' }, () => {
  test('venda aprovada gera payables proporcionais ao split', { tag: '@smoke' }, async ({ paymentsApi }) => {
    const rec = newRecipients();

    const sale = await createSplitSale(paymentsApi, rec);

    const producer = await balanceOf(paymentsApi, rec.producer);
    const affiliate = await balanceOf(paymentsApi, rec.affiliate);
    expect(producer.available).toBe(7000);
    expect(affiliate.available).toBe(3000);
    expect(producer.payables).toEqual([{ payment_id: sale.id, type: 'credit', amount: 7000 }]);
    expect(affiliate.payables).toEqual([{ payment_id: sale.id, type: 'credit', amount: 3000 }]);
  });

  test('rejeita split cuja soma dos percentuais não é 100%', async ({ paymentsApi }) => {
    const rec = newRecipients();

    const res = await paymentsApi.createPayment({
      amount: 10000, method: 'credit_card', card_token: cards.approved, customer: customers.valid,
      split: [{ recipient_id: rec.producer, percentage: 70 }, { recipient_id: rec.affiliate, percentage: 20 }],
    });

    expect(res.status()).toBe(422);
    const body = await res.json();
    expectSchema(body, errorSchema);
    expect(body).toEqual({ error: errors.validation, details: [errors.details.splitSum] });
  });
});

test.describe('Saques', { tag: '@regression' }, () => {
  test('saque dentro do saldo disponível é realizado', async ({ paymentsApi }) => {
    const rec = newRecipients();
    await createSplitSale(paymentsApi, rec);

    const res = await paymentsApi.withdraw(rec.producer, 5000);

    expect(res.status()).toBe(201);
    expect(await res.json()).toEqual({ recipient_id: rec.producer, amount: 5000, available: 2000 });
    expect(await balanceOf(paymentsApi, rec.producer)).toMatchObject({ available: 2000, withdrawn: 5000 });
  });

  test('saque um centavo acima do saldo é rejeitado sem alterar o saldo', async ({ paymentsApi }) => {
    const rec = newRecipients();
    await createSplitSale(paymentsApi, rec);

    const res = await paymentsApi.withdraw(rec.producer, 7001);

    expect(res.status()).toBe(422);
    expect(await res.json()).toEqual({ error: errors.insufficientBalance });
    expect(await balanceOf(paymentsApi, rec.producer)).toMatchObject({ available: 7000, withdrawn: 0 });
  });
});

test.describe('Estorno após saque', { tag: '@regression' }, () => {
  test('estorno total de venda já sacada é permitido e deixa o saldo negativo', { tag: '@smoke' }, async ({ paymentsApi }) => {
    const rec = newRecipients();
    const sale = await createSplitSale(paymentsApi, rec);
    await paymentsApi.withdraw(rec.producer, 7000);
    await paymentsApi.withdraw(rec.affiliate, 3000);

    const res = await paymentsApi.refund(sale.id);

    expect(res.status()).toBe(201);
    expect(await res.json()).toEqual({
      payment_id: sale.id,
      amount: 10000,
      status: 'refunded',
      refunded_amount: 10000,
      reversals: [
        { recipient_id: rec.producer, amount: -7000 },
        { recipient_id: rec.affiliate, amount: -3000 },
      ],
    });

    const producer = await balanceOf(paymentsApi, rec.producer);
    expect(producer).toMatchObject({ available: -7000, withdrawn: 7000 });
    expect(producer.payables).toEqual([
      { payment_id: sale.id, type: 'credit', amount: 7000 },
      { payment_id: sale.id, type: 'refund', amount: -7000 },
    ]);
    expect(await balanceOf(paymentsApi, rec.affiliate)).toMatchObject({ available: -3000, withdrawn: 3000 });
  });

  test('saque é bloqueado enquanto o saldo estiver negativo', async ({ paymentsApi }) => {
    const rec = newRecipients();
    const sale = await createSplitSale(paymentsApi, rec);
    await paymentsApi.withdraw(rec.producer, 7000);
    await paymentsApi.refund(sale.id);

    const res = await paymentsApi.withdraw(rec.producer, 1);

    expect(res.status()).toBe(422);
    expect(await res.json()).toEqual({ error: errors.withdrawalsBlocked });
    expect(await balanceOf(paymentsApi, rec.producer)).toMatchObject({ available: -7000, withdrawn: 7000 });
  });

  test('nova venda compensa o saldo negativo e libera o saque da diferença', async ({ paymentsApi }) => {
    const rec = newRecipients();
    const sale = await createSplitSale(paymentsApi, rec);
    await paymentsApi.withdraw(rec.producer, 7000);
    await paymentsApi.refund(sale.id);

    await createSplitSale(paymentsApi, rec, 20000); // produtor recebe 14000 e compensa o débito de 7000

    expect((await balanceOf(paymentsApi, rec.producer)).available).toBe(7000);
    const withdrawal = await paymentsApi.withdraw(rec.producer, 7000);
    expect(withdrawal.status()).toBe(201);
    expect((await withdrawal.json()).available).toBe(0);
  });

  test('estorno parcial reverte payables proporcionais e a soma fecha o valor estornado', async ({ paymentsApi }) => {
    const rec = newRecipients();
    const sale = await createSplitSale(paymentsApi, rec);
    await paymentsApi.withdraw(rec.producer, 7000);
    await paymentsApi.withdraw(rec.affiliate, 3000);

    const res = await paymentsApi.refund(sale.id, 3333);

    // 30% de 3333 = 999,9 -> afiliado 999 (arredonda para baixo), produtor 2334 (restante)
    const body = await res.json();
    expect(body.status).toBe('partially_refunded');
    expect(body.reversals).toEqual([
      { recipient_id: rec.producer, amount: -2334 },
      { recipient_id: rec.affiliate, amount: -999 },
    ]);
    const totalReversed = body.reversals.reduce((sum: number, r: { amount: number }) => sum + r.amount, 0);
    expect(totalReversed).toBe(-3333);
    expect((await balanceOf(paymentsApi, rec.producer)).available).toBe(-2334);
    expect((await balanceOf(paymentsApi, rec.affiliate)).available).toBe(-999);
  });

  test('estorno antes do saque apenas reduz o saldo disponível, sem ficar negativo', async ({ paymentsApi }) => {
    const rec = newRecipients();
    const sale = await createSplitSale(paymentsApi, rec);

    await paymentsApi.refund(sale.id);

    expect(await balanceOf(paymentsApi, rec.producer)).toMatchObject({ available: 0, withdrawn: 0 });
    expect(await balanceOf(paymentsApi, rec.affiliate)).toMatchObject({ available: 0, withdrawn: 0 });
  });
});
