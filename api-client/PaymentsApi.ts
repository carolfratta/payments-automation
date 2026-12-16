import { APIRequestContext } from '@playwright/test';
import { randomUUID } from 'crypto';
import { SUBSCRIPTION_START, cards, customers } from '../test-data';

/** Cliente da API de pagamentos: concentra rotas e headers para os testes focarem na regra de negócio. */
export class PaymentsApi {
  constructor(private readonly request: APIRequestContext) {}

  createPayment(data: object, idempotencyKey: string = randomUUID()) {
    return this.request.post('/payments', { data, headers: { 'Idempotency-Key': idempotencyKey } });
  }

  createPaymentWithoutIdempotencyKey(data: object) {
    return this.request.post('/payments', { data });
  }

  async createPix(amount: number) {
    const res = await this.createPayment({ amount, method: 'pix', customer: customers.valid });
    return res.json();
  }

  async createApprovedCardPayment(amount: number) {
    const res = await this.createPayment({ amount, method: 'credit_card', installments: 1, card_token: cards.approved, customer: customers.valid });
    return res.json();
  }

  getPayment(id: string) {
    return this.request.get(`/payments/${id}`);
  }

  confirmPayment(id: string) {
    return this.request.post(`/payments/${id}/pay`);
  }

  refund(id: string, amount?: number) {
    return this.request.post(`/payments/${id}/refunds`, amount === undefined ? {} : { data: { amount } });
  }

  getBalance(recipientId: string) {
    return this.request.get(`/recipients/${recipientId}/balance`);
  }

  withdraw(recipientId: string, amount: number) {
    return this.request.post(`/recipients/${recipientId}/withdrawals`, { data: { amount } });
  }

  createSubscription(overrides: Record<string, unknown> = {}) {
    return this.request.post('/subscriptions', {
      data: { plan: { interval: 'monthly', amount: 9790 }, card_token: cards.approved, customer: customers.valid, start_date: SUBSCRIPTION_START, ...overrides },
    });
  }

  getSubscription(id: string) {
    return this.request.get(`/subscriptions/${id}`);
  }

  renewSubscription(id: string) {
    return this.request.post(`/subscriptions/${id}/renew`);
  }

  cancelSubscription(id: string) {
    return this.request.post(`/subscriptions/${id}/cancel`);
  }
}
