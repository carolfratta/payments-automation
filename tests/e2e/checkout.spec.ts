import { test, expect } from '../../fixtures';
import { buyer, products } from '../../test-data';

// Sessão autenticada reaproveitada do setup (storageState), sem repetir o login pela interface.
test.describe('Checkout', { tag: '@regression' }, () => {
  test.beforeEach(async ({ checkoutPage }) => {
    await checkoutPage.gotoInventory();
  });

  test('conclui compra com sucesso', { tag: '@smoke' }, async ({ checkoutPage }) => {
    await checkoutPage.addToCart(products.backpack);
    await checkoutPage.openCart();
    await checkoutPage.startCheckout();
    await checkoutPage.fillCustomer(buyer.firstName, buyer.lastName, buyer.postalCode);
    await checkoutPage.finish();

    await checkoutPage.expectOrderComplete();
  });

  test('calcula subtotal, taxa e total corretamente', async ({ checkoutPage }) => {
    await checkoutPage.addToCart(products.backpack);
    await checkoutPage.addToCart(products.bikeLight);
    await checkoutPage.openCart();
    await checkoutPage.startCheckout();
    await checkoutPage.fillCustomer(buyer.firstName, buyer.lastName, buyer.postalCode);

    const prices = await checkoutPage.itemPrices();
    const subtotal = await checkoutPage.summaryValue('subtotal-label');
    const tax = await checkoutPage.summaryValue('tax-label');
    const total = await checkoutPage.summaryValue('total-label');

    expect(subtotal).toBeCloseTo(prices.reduce((a, b) => a + b, 0), 2);
    expect(total).toBeCloseTo(subtotal + tax, 2);
  });

  const requiredFields = [
    { field: 'nome', data: ['', buyer.lastName, buyer.postalCode], error: 'First Name is required' },
    { field: 'sobrenome', data: [buyer.firstName, '', buyer.postalCode], error: 'Last Name is required' },
    { field: 'CEP', data: [buyer.firstName, buyer.lastName, ''], error: 'Postal Code is required' },
  ] as const;

  for (const { field, data, error } of requiredFields) {
    test(`exige ${field} para continuar`, async ({ checkoutPage }) => {
      await checkoutPage.addToCart(products.backpack);
      await checkoutPage.openCart();
      await checkoutPage.startCheckout();

      await checkoutPage.fillCustomer(data[0], data[1], data[2]);

      await checkoutPage.expectError(error);
    });
  }
});
