import { test as base } from '@playwright/test';
import { PaymentsApi } from '../api-client/PaymentsApi';
import { LoginPage } from '../pages/LoginPage';
import { CheckoutPage } from '../pages/CheckoutPage';
import { PaymentCheckoutPage } from '../pages/PaymentCheckoutPage';

type Fixtures = {
  paymentsApi: PaymentsApi;
  loginPage: LoginPage;
  checkoutPage: CheckoutPage;
  paymentCheckout: PaymentCheckoutPage;
};

export const test = base.extend<Fixtures>({
  paymentsApi: async ({ request }, use) => {
    await use(new PaymentsApi(request));
  },
  loginPage: async ({ page }, use) => {
    await use(new LoginPage(page));
  },
  checkoutPage: async ({ page }, use) => {
    await use(new CheckoutPage(page));
  },
  paymentCheckout: async ({ page }, use) => {
    await use(new PaymentCheckoutPage(page));
  },
});

export { expect } from '@playwright/test';
