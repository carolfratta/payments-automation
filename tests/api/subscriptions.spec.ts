import { test, expect } from '../../fixtures';
import { cards, errors, plans } from '../../test-data';
import { errorSchema, expectSchema, subscriptionSchema } from '../../schemas';

test.describe('Assinaturas: primeira cobrança (aquisição)', { tag: '@regression' }, () => {
  test('cobra o valor promocional na aquisição e o valor cheio na recorrência', { tag: '@smoke' }, async ({ paymentsApi }) => {
    const res = await paymentsApi.createSubscription({ plan: plans.promoMonthly });

    expect(res.status()).toBe(201);
    const sub = await res.json();
    expectSchema(sub, subscriptionSchema);
    expect(sub.status).toBe('active');
    expect(sub.charges).toHaveLength(1);
    expect(sub.charges[0]).toMatchObject({ cycle: 1, amount: 1990, status: 'approved' });
    expect(sub.next_charge).toMatchObject({ cycle: 2, amount: 9790 });
  });

  test('sem valor promocional, a aquisição usa o valor do plano', async ({ paymentsApi }) => {
    const sub = await (await paymentsApi.createSubscription({ plan: plans.monthly })).json();

    expect(sub.charges[0].amount).toBe(9790);
    expect(sub.next_charge.amount).toBe(9790);
  });

  test('comissão do afiliado na aquisição é calculada sobre o valor promocional', async ({ paymentsApi }) => {
    const sub = await (await paymentsApi.createSubscription({ plan: plans.promoMonthly, commission_pct: 40 })).json();

    // 40% de R$ 19,90 = R$ 7,96
    expect(sub.charges[0].split).toEqual({ affiliate: 796, producer: 1194 });
    expect(sub.charges[0].split.affiliate + sub.charges[0].split.producer).toBe(sub.charges[0].amount);
  });

  test('comissão com centavos fracionados arredonda a favor do produtor e fecha o valor total', async ({ paymentsApi }) => {
    const sub = await (await paymentsApi.createSubscription({ plan: { interval: 'monthly', amount: 9999 }, commission_pct: 33.3 })).json();

    // 33,3% de 9999 = 3329,667 -> afiliado 3329, produtor 6670
    expect(sub.charges[0].split).toEqual({ affiliate: 3329, producer: 6670 });
  });

  test('não cria assinatura quando a primeira cobrança é recusada', async ({ paymentsApi }) => {
    const res = await paymentsApi.createSubscription({ card_token: cards.insufficientFunds });

    expect(res.status()).toBe(402);
    const body = await res.json();
    expectSchema(body, errorSchema);
    expect(body).toEqual({ error: errors.firstChargeDeclined, decline_reason: 'insufficient_funds' });
  });
});

test.describe('Assinaturas: recorrência', { tag: '@regression' }, () => {
  const intervals = [
    { interval: 'monthly', nextDate: '2026-02-15' },
    { interval: 'semiannual', nextDate: '2026-07-15' },
    { interval: 'annual', nextDate: '2027-01-15' },
  ];

  for (const { interval, nextDate } of intervals) {
    test(`plano ${interval}: agenda a próxima cobrança para ${nextDate}`, async ({ paymentsApi }) => {
      const sub = await (await paymentsApi.createSubscription({ plan: { interval, first_amount: 1000, amount: 5000 } })).json();

      expect(sub.next_charge).toEqual({ cycle: 2, amount: 5000, due_date: nextDate });
    });
  }

  test('renovação cobra o valor recorrente com comissão sobre o valor cheio', { tag: '@smoke' }, async ({ paymentsApi }) => {
    const sub = await (await paymentsApi.createSubscription({ plan: plans.promoMonthly, commission_pct: 40 })).json();

    const res = await paymentsApi.renewSubscription(sub.id);

    expect(res.status()).toBe(201);
    const { charge, next_charge } = await res.json();
    expect(charge).toMatchObject({ cycle: 2, amount: 9790, date: '2026-02-15', status: 'approved' });
    // 40% de R$ 97,90 = R$ 39,16
    expect(charge.split).toEqual({ affiliate: 3916, producer: 5874 });
    expect(next_charge).toEqual({ cycle: 3, amount: 9790, due_date: '2026-03-15' });
  });

  test('vários ciclos mantêm o valor recorrente e o histórico de cobranças', async ({ paymentsApi }) => {
    const sub = await (await paymentsApi.createSubscription({ plan: plans.promoMonthly })).json();

    for (let i = 0; i < 3; i++) await paymentsApi.renewSubscription(sub.id);
    const updated = await (await paymentsApi.getSubscription(sub.id)).json();

    expectSchema(updated, subscriptionSchema);
    expect(updated.charges.map((c: { amount: number }) => c.amount)).toEqual([1990, 9790, 9790, 9790]);
    expect(updated.charges.map((c: { date: string }) => c.date)).toEqual(['2026-01-15', '2026-02-15', '2026-03-15', '2026-04-15']);
  });

  test('assinatura no dia 31 cobra no último dia dos meses mais curtos', async ({ paymentsApi }) => {
    const sub = await (await paymentsApi.createSubscription({ start_date: '2026-01-31' })).json();
    expect(sub.next_charge.due_date).toBe('2026-02-28');

    const { next_charge } = await (await paymentsApi.renewSubscription(sub.id)).json();
    expect(next_charge.due_date).toBe('2026-03-31');
  });
});

test.describe('Assinaturas: cancelamento', { tag: '@regression' }, () => {
  test('cancelamento remove a próxima cobrança', async ({ paymentsApi }) => {
    const sub = await (await paymentsApi.createSubscription()).json();

    const res = await paymentsApi.cancelSubscription(sub.id);

    expect(res.status()).toBe(200);
    const canceled = await res.json();
    expectSchema(canceled, subscriptionSchema);
    expect(canceled).toMatchObject({ status: 'canceled', next_charge: null });

    const persisted = await (await paymentsApi.getSubscription(sub.id)).json();
    expect(persisted).toEqual(canceled);
  });

  test('assinatura cancelada não pode ser renovada', async ({ paymentsApi }) => {
    const sub = await (await paymentsApi.createSubscription()).json();
    await paymentsApi.cancelSubscription(sub.id);

    const res = await paymentsApi.renewSubscription(sub.id);

    expect(res.status()).toBe(422);
    expect(await res.json()).toEqual({ error: errors.subscriptionCanceled });

    // Nenhuma nova cobrança pode ter sido gerada
    const persisted = await (await paymentsApi.getSubscription(sub.id)).json();
    expect(persisted.charges).toHaveLength(1);
    expect(persisted.status).toBe('canceled');
  });
});

test.describe('Assinaturas: validações', { tag: '@regression' }, () => {
  const d = errors.details;
  const invalidCases = [
    { name: 'periodicidade inexistente', data: { plan: { interval: 'weekly', amount: 9790 } }, expected: d.interval },
    { name: 'valor recorrente zerado', data: { plan: { interval: 'monthly', amount: 0 } }, expected: d.planAmount },
    { name: 'valor de aquisição negativo', data: { plan: { interval: 'monthly', first_amount: -1, amount: 9790 } }, expected: d.firstAmount },
    { name: 'comissão acima de 100%', data: { commission_pct: 101 }, expected: d.commission },
  ];

  for (const { name, data, expected } of invalidCases) {
    test(`rejeita assinatura com ${name}`, async ({ paymentsApi }) => {
      const res = await paymentsApi.createSubscription(data);

      expect(res.status()).toBe(422);
      const body = await res.json();
      expectSchema(body, errorSchema);
      expect(body).toEqual({ error: errors.validation, details: [expected] });
    });
  }
});
