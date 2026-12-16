import { Page, expect } from '@playwright/test';

export class CheckoutPage {
  constructor(private readonly page: Page) {}

  async gotoInventory() {
    await this.page.goto('/inventory.html', { waitUntil: 'domcontentloaded' });
  }

  async addToCart(productName: string) {
    await this.page.locator('.inventory_item').filter({ hasText: productName }).getByRole('button', { name: 'Add to cart' }).click();
  }

  async openCart() {
    await this.page.locator('[data-test="shopping-cart-link"]').click();
  }

  async startCheckout() {
    await this.page.getByRole('button', { name: 'Checkout' }).click();
  }

  async fillCustomer(firstName: string, lastName: string, postalCode: string) {
    await this.page.locator('[data-test="firstName"]').fill(firstName);
    await this.page.locator('[data-test="lastName"]').fill(lastName);
    await this.page.locator('[data-test="postalCode"]').fill(postalCode);
    await this.page.getByRole('button', { name: 'Continue' }).click();
  }

  async itemPrices(): Promise<number[]> {
    const texts = await this.page.locator('[data-test="inventory-item-price"]').allTextContents();
    return texts.map((t) => Number(t.replace('$', '')));
  }

  async summaryValue(testId: 'subtotal-label' | 'tax-label' | 'total-label'): Promise<number> {
    const text = await this.page.locator(`[data-test="${testId}"]`).textContent();
    return Number(text!.split('$')[1]);
  }

  async finish() {
    await this.page.getByRole('button', { name: 'Finish' }).click();
  }

  async expectOrderComplete() {
    await expect(this.page.locator('[data-test="complete-header"]')).toHaveText('Thank you for your order!');
  }

  async expectError(message: string) {
    await expect(this.page.locator('[data-test="error"]')).toContainText(message);
  }
}
