import { test, expect } from '../../fixtures';
import { webUsers } from '../../test-data';

// Testes de login começam sem sessão salva.
test.use({ storageState: { cookies: [], origins: [] } });

test.describe('Login', { tag: '@regression' }, () => {
  test.beforeEach(async ({ loginPage }) => {
    await loginPage.goto();
  });

  test('realiza login com sucesso', { tag: '@smoke' }, async ({ page, loginPage }) => {
    await loginPage.login(webUsers.standard.username, webUsers.standard.password);

    await expect(page).toHaveURL(/inventory/);
    await expect(page.locator('[data-test="title"]')).toHaveText('Products');
  });

  test('bloqueia usuário bloqueado', async ({ loginPage }) => {
    await loginPage.login(webUsers.lockedOut.username, webUsers.lockedOut.password);
    await loginPage.expectError('Sorry, this user has been locked out.');
  });

  test('rejeita credenciais inválidas', async ({ loginPage }) => {
    await loginPage.login(webUsers.invalid.username, webUsers.invalid.password);
    await loginPage.expectError('Username and password do not match');
  });
});
