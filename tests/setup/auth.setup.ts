import { test as setup, expect } from '../../fixtures';
import { webUsers } from '../../test-data';

export const AUTH_FILE = '.auth/standard-user.json';

// Faz login uma única vez e salva a sessão para ser reaproveitada pelos testes de checkout.
setup('autenticar usuário padrão', async ({ page, loginPage }) => {
  await loginPage.goto();
  await loginPage.login(webUsers.standard.username, webUsers.standard.password);
  await expect(page).toHaveURL(/inventory/);
  await page.context().storageState({ path: AUTH_FILE });
});
