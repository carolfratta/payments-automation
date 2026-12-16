import { Page, Locator, expect } from '@playwright/test';

export type Buyer = { name: string; email: string; document: string; phone: string };
export type Address = { cep: string; number: string; complement?: string; street?: string; district?: string; city?: string; state?: string };
export type Card = { number: string; holder: string; expiry: string; cvv: string; installments?: string };
export type Method = 'pix' | 'card' | 'boleto';
export type Shipping = 'standard' | 'express';
export type Step = 'identification' | 'address' | 'payment' | 'review';

/** Checkout em etapas da QA Store (mock-api/public/checkout.html). */
export class PaymentCheckoutPage {
  readonly result: Locator;
  readonly paymentRequests: string[] = [];

  constructor(private readonly page: Page) {
    this.result = page.getByTestId('result');
    // Registra as chamadas à API de pagamento para validar que nada é enviado quando a compra é bloqueada.
    page.on('request', (req) => {
      if (req.method() === 'POST' && req.url().endsWith('/payments')) this.paymentRequests.push(req.postData() ?? '');
    });
  }

  /**
   * Intercepta a ViaCEP (serviço externo) e responde com dados controlados.
   * CEPs fora da tabela retornam { erro: true }, como a API real faz com CEP inexistente.
   */
  async mockCepService(responses: Record<string, object>) {
    await this.page.route('https://viacep.com.br/ws/**', async (route) => {
      const cep = route.request().url().split('/ws/')[1].split('/')[0];
      await route.fulfill({ json: responses[cep] ?? { erro: true }, headers: { 'Access-Control-Allow-Origin': '*' } });
    });
  }

  /** Simula a ViaCEP fora do ar. */
  async mockCepServiceDown() {
    await this.page.unrouteAll();
    await this.page.route('https://viacep.com.br/ws/**', (route) => route.abort('failed'));
  }

  async goto() {
    await this.page.goto('/checkout');
  }

  byTestId(testId: string): Locator {
    return this.page.getByTestId(testId);
  }

  step(step: Step): Locator {
    return this.page.getByTestId(`step-${step}`);
  }

  stepperItem(step: Step): Locator {
    return this.page.getByTestId('stepper').locator(`li[data-step="${step}"]`);
  }

  fieldError(field: string): Locator {
    return this.page.getByTestId(`${field}-error`);
  }

  form(): Locator {
    return this.page.locator('#checkout');
  }

  cardFields(): Locator {
    return this.page.getByTestId('card-fields');
  }

  pixCode(): Locator {
    return this.page.getByTestId('pix-code');
  }

  boletoCode(): Locator {
    return this.page.getByTestId('boleto-code');
  }

  async clipboardText(): Promise<string> {
    return this.page.evaluate(() => navigator.clipboard.readText());
  }

  // ---------- Etapa 1: Identificação ----------
  async fillIdentification(buyer: Partial<Buyer>) {
    for (const field of ['name', 'email', 'document', 'phone'] as const) {
      if (buyer[field] !== undefined) await this.byTestId(field).fill(buyer[field]!);
    }
  }

  async continueIdentification() {
    await this.byTestId('continue-identification').click();
  }

  // ---------- Etapa 2: Entrega ----------
  /** Preenche o CEP e aguarda o resultado da busca (endereço encontrado ou erro). */
  async fillCep(cep: string) {
    await this.byTestId('cep').fill(cep);
    if (cep.replace(/\D/g, '').length === 8) {
      // Aguarda a busca terminar: endereço encontrado ou mensagem de erro
      await expect
        .poll(async () => `${await this.byTestId('cep-status').textContent()}${await this.fieldError('cep').textContent()}`)
        .toMatch(/Endereço encontrado|CEP não encontrado|Não foi possível/);
    }
  }

  async fillAddress(address: Partial<Address>) {
    if (address.cep !== undefined) await this.fillCep(address.cep);
    for (const field of ['street', 'number', 'complement', 'district', 'city', 'state'] as const) {
      if (address[field] !== undefined) await this.byTestId(field).fill(address[field]!);
    }
  }

  async selectShipping(shipping: Shipping) {
    await this.byTestId(`shipping-${shipping}`).check();
  }

  async continueAddress() {
    await this.byTestId('continue-address').click();
  }

  // ---------- Etapa 3: Pagamento ----------
  async selectMethod(method: Method) {
    await this.byTestId(`method-${method}`).check();
  }

  async fillCard(card: Partial<Card>) {
    for (const [field, testId] of [['number', 'card-number'], ['holder', 'card-holder'], ['expiry', 'card-expiry'], ['cvv', 'card-cvv']] as const) {
      if (card[field] !== undefined) await this.byTestId(testId).fill(card[field]!);
    }
    if (card.installments) await this.byTestId('installments').selectOption(card.installments);
  }

  async continuePayment() {
    await this.byTestId('continue-payment').click();
  }

  // ---------- Etapa 4: Revisão ----------
  async setQuantity(target: number) {
    const current = Number(await this.byTestId('quantity').textContent());
    const button = this.byTestId(target > current ? 'qty-increase' : 'qty-decrease');
    for (let i = 0; i < Math.abs(target - current); i++) await button.click();
    await expect(this.byTestId('quantity')).toHaveText(String(target));
  }

  async placeOrder() {
    await this.byTestId('submit').click();
  }

  // ---------- Atalhos para chegar a uma etapa ----------
  async completeIdentification(buyer: Buyer) {
    await this.fillIdentification(buyer);
    await this.continueIdentification();
    await expect(this.step('address')).toBeVisible();
  }

  async completeAddress(address: Address, shipping: Shipping = 'standard') {
    await this.fillAddress(address);
    await this.selectShipping(shipping);
    await this.continueAddress();
    await expect(this.step('payment')).toBeVisible();
  }

  async completePayment(method: Method, card?: Partial<Card>) {
    await this.selectMethod(method);
    if (card) await this.fillCard(card);
    await this.continuePayment();
    await expect(this.step('review')).toBeVisible();
  }

  /** Garante que a compra não foi concluída: nenhum resultado exibido e nenhuma chamada de pagamento feita. */
  async expectPurchaseBlocked() {
    await expect(this.result).toBeHidden();
    expect(this.paymentRequests, 'nenhuma requisição de pagamento deveria ter sido enviada').toHaveLength(0);
  }
}
