import { test, expect } from '../../fixtures';
import { addresses, checkoutBuyer as buyer, checkoutMessages as msg, checkoutPrices as prices, testCards, viaCepResponses } from '../../test-data';

const brl = (cents: number) => (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const TOTAL_STANDARD = prices.product + prices.shipping.standard; // R$ 216,90
const TOTAL_EXPRESS = prices.product + prices.shipping.express; // R$ 231,90

// A busca de CEP usa a ViaCEP (serviço externo). Nos testes ela é interceptada para que os
// resultados sejam determinísticos e não dependam da disponibilidade do serviço.
test.beforeEach(async ({ paymentCheckout }) => {
  await paymentCheckout.mockCepService(viaCepResponses);
  await paymentCheckout.goto();
});

// ---------------------------------------------------------------------------
test.describe('Checkout: compra concluída', { tag: '@regression' }, () => {
  test('cartão de crédito aprovado com frete expresso em 3x', { tag: '@smoke' }, async ({ paymentCheckout }) => {
    await paymentCheckout.completeIdentification(buyer);
    await paymentCheckout.completeAddress(addresses.campinas, 'express');
    await paymentCheckout.completePayment('card', { ...testCards.approved, installments: '3' });

    await paymentCheckout.placeOrder();

    await expect(paymentCheckout.byTestId('thank-you')).toHaveText('Obrigado pela compra, Maria!');
    await expect(paymentCheckout.byTestId('approved-amount')).toHaveText(brl(TOTAL_EXPRESS));
    await expect(paymentCheckout.byTestId('order-delivery')).toHaveText('Expressa · 1 a 3 dias úteis');
    await expect(paymentCheckout.byTestId('order-items')).toHaveText('1x Fone de ouvido Bluetooth Pro');
    // O total cobrado inclui o frete; o número do cartão não trafega para a API, apenas o token (PCI-DSS)
    expect(paymentCheckout.paymentRequests).toHaveLength(1);
    const body = JSON.parse(paymentCheckout.paymentRequests[0]);
    expect(body).toMatchObject({ amount: TOTAL_EXPRESS, method: 'credit_card', installments: 3, card_token: 'tok_1111' });
    expect(paymentCheckout.paymentRequests[0]).not.toContain('4111111111111111');
  });

  test('Pix exibe código, valor, validade e instruções de pagamento', { tag: '@smoke' }, async ({ paymentCheckout }) => {
    await paymentCheckout.completeIdentification(buyer);
    await paymentCheckout.completeAddress(addresses.campinas);
    await paymentCheckout.completePayment('pix');

    await paymentCheckout.placeOrder();

    await expect(paymentCheckout.byTestId('pix-title')).toHaveText('Pague com Pix para concluir sua compra');
    await expect(paymentCheckout.byTestId('pix-amount')).toHaveText(brl(TOTAL_STANDARD));
    await expect(paymentCheckout.byTestId('pix-expiration')).toHaveText('Este código expira em 60 minutos.');
    await expect(paymentCheckout.pixCode()).toContainText('BR.GOV.BCB.PIX');
    await expect(paymentCheckout.byTestId('pix-instructions').locator('li')).toHaveText([
      'Abra o aplicativo do seu banco e acesse a área Pix.',
      'Escolha a opção Pix copia e cola.',
      'Cole o código acima e confira os dados e o valor.',
      'Confirme o pagamento.',
    ]);
    await expect(paymentCheckout.byTestId('pix-confirmation')).toContainText('A confirmação é automática');
  });

  test('Pix: botão copiar copia exatamente o código exibido', async ({ page, paymentCheckout }) => {
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
    await paymentCheckout.completeIdentification(buyer);
    await paymentCheckout.completeAddress(addresses.campinas);
    await paymentCheckout.completePayment('pix');
    await paymentCheckout.placeOrder();

    await paymentCheckout.byTestId('pix-copy').click();

    await expect(paymentCheckout.byTestId('pix-copy')).toHaveText('Código copiado!');
    expect(await paymentCheckout.clipboardText()).toBe(await paymentCheckout.pixCode().textContent());
  });

  test('boleto exibe linha digitável, valor, vencimento e instruções de pagamento', async ({ paymentCheckout }) => {
    await paymentCheckout.completeIdentification(buyer);
    await paymentCheckout.completeAddress(addresses.campinas);
    await paymentCheckout.completePayment('boleto');

    await paymentCheckout.placeOrder();

    const dueDate = new Date();
    dueDate.setDate(dueDate.getDate() + 3);
    await expect(paymentCheckout.byTestId('boleto-title')).toHaveText('Boleto gerado com sucesso');
    await expect(paymentCheckout.byTestId('boleto-amount')).toHaveText(brl(TOTAL_STANDARD));
    await expect(paymentCheckout.byTestId('boleto-due-date')).toHaveText(dueDate.toLocaleDateString('pt-BR'));
    // Linha digitável formatada no padrão bancário e com 47 dígitos
    await expect(paymentCheckout.boletoCode()).toHaveText(/^\d{5}\.\d{5} \d{5}\.\d{6} \d{5}\.\d{6} \d \d{14}$/);
    await expect(paymentCheckout.boletoCode()).toHaveAttribute('data-raw', /^\d{47}$/);
    await expect(paymentCheckout.byTestId('boleto-instructions').locator('li')).toHaveCount(3);
    await expect(paymentCheckout.byTestId('boleto-clearing')).toContainText('até 2 dias úteis');
    await expect(paymentCheckout.byTestId('boleto-warning')).toHaveText('Não pague após o vencimento: o boleto será cancelado automaticamente.');
  });

  test('boleto: botão copiar copia a linha digitável sem formatação', async ({ page, paymentCheckout }) => {
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
    await paymentCheckout.completeIdentification(buyer);
    await paymentCheckout.completeAddress(addresses.campinas);
    await paymentCheckout.completePayment('boleto');
    await paymentCheckout.placeOrder();

    await paymentCheckout.byTestId('boleto-copy').click();

    expect(await paymentCheckout.clipboardText()).toBe(await paymentCheckout.boletoCode().getAttribute('data-raw'));
  });

  test('cartão recusado exibe mensagem e não aprova a compra', async ({ paymentCheckout }) => {
    await paymentCheckout.completeIdentification(buyer);
    await paymentCheckout.completeAddress(addresses.campinas);
    await paymentCheckout.completePayment('card', testCards.declined);

    await paymentCheckout.placeOrder();

    await expect(paymentCheckout.result).toContainText(msg.declined);
    await expect(paymentCheckout.byTestId('thank-you')).toBeHidden();
    await expect(paymentCheckout.step('review')).toBeVisible();
  });
});

// ---------------------------------------------------------------------------
test.describe('Checkout: navegação entre etapas', { tag: '@regression' }, () => {
  test('inicia na identificação com o indicador de etapas correto', async ({ paymentCheckout }) => {
    await expect(paymentCheckout.step('identification')).toBeVisible();
    await expect(paymentCheckout.stepperItem('identification')).toHaveAttribute('data-state', 'current');
    for (const step of ['address', 'payment', 'review'] as const) {
      await expect(paymentCheckout.step(step)).toBeHidden();
      await expect(paymentCheckout.stepperItem(step)).toHaveAttribute('data-state', 'todo');
    }
  });

  test('etapas concluídas ficam marcadas no indicador', async ({ paymentCheckout }) => {
    await paymentCheckout.completeIdentification(buyer);
    await paymentCheckout.completeAddress(addresses.campinas);

    await expect(paymentCheckout.stepperItem('identification')).toHaveAttribute('data-state', 'done');
    await expect(paymentCheckout.stepperItem('address')).toHaveAttribute('data-state', 'done');
    await expect(paymentCheckout.stepperItem('payment')).toHaveAttribute('data-state', 'current');
  });

  test('voltar para a etapa anterior mantém os dados preenchidos', async ({ paymentCheckout }) => {
    await paymentCheckout.completeIdentification(buyer);
    await paymentCheckout.completeAddress(addresses.campinas);

    await paymentCheckout.byTestId('back-payment').click();
    await expect(paymentCheckout.byTestId('number')).toHaveValue(addresses.campinas.number);
    await paymentCheckout.byTestId('back-address').click();

    await expect(paymentCheckout.step('identification')).toBeVisible();
    await expect(paymentCheckout.byTestId('name')).toHaveValue(buyer.name);
    await expect(paymentCheckout.byTestId('document')).toHaveValue(buyer.document);
  });

  test('revisão exibe identificação, entrega e pagamento', async ({ paymentCheckout }) => {
    await paymentCheckout.completeIdentification(buyer);
    await paymentCheckout.completeAddress(addresses.campinas, 'express');
    await paymentCheckout.completePayment('card', { ...testCards.approved, installments: '3' });

    await expect(paymentCheckout.byTestId('review-identification-text')).toContainText(buyer.name);
    await expect(paymentCheckout.byTestId('review-identification-text')).toContainText(`CPF ${buyer.document}`);
    await expect(paymentCheckout.byTestId('review-address-text')).toContainText(
      'Rua Sérgio Buarque de Holanda, 100, Apto 12 - Cidade Universitária, Campinas/SP - CEP 13083-970',
    );
    await expect(paymentCheckout.byTestId('review-address-text')).toContainText('Expressa (1 a 3 dias úteis): R$');
    await expect(paymentCheckout.byTestId('review-payment-text')).toHaveText(`Cartão de crédito Visa final 1111 - 3x de ${brl(Math.round(TOTAL_EXPRESS / 3))} sem juros`);
  });

  test('alterar dados a partir da revisão reflete a mudança no resumo', async ({ paymentCheckout }) => {
    await paymentCheckout.completeIdentification(buyer);
    await paymentCheckout.completeAddress(addresses.campinas);
    await paymentCheckout.completePayment('pix');

    await paymentCheckout.byTestId('edit-identification').click();
    await paymentCheckout.fillIdentification({ email: 'novo.email@email.com' });
    await paymentCheckout.continueIdentification();
    await paymentCheckout.continueAddress();
    await paymentCheckout.continuePayment();

    await expect(paymentCheckout.byTestId('review-identification-text')).toContainText('novo.email@email.com');
  });

  test('alterar a forma de pagamento a partir da revisão', async ({ paymentCheckout }) => {
    await paymentCheckout.completeIdentification(buyer);
    await paymentCheckout.completeAddress(addresses.campinas);
    await paymentCheckout.completePayment('pix');
    await expect(paymentCheckout.byTestId('review-payment-text')).toHaveText('Pix');

    await paymentCheckout.byTestId('edit-payment').click();
    await paymentCheckout.completePayment('boleto');

    await expect(paymentCheckout.byTestId('review-payment-text')).toHaveText('Boleto bancário');
  });
});

// ---------------------------------------------------------------------------
test.describe('Checkout: identificação', { tag: '@regression' }, () => {
  test('não avança sem preencher os campos obrigatórios', async ({ paymentCheckout }) => {
    await paymentCheckout.continueIdentification();

    for (const field of ['name', 'email', 'document', 'phone']) {
      await expect(paymentCheckout.fieldError(field)).toHaveText(msg.required);
    }
    await expect(paymentCheckout.step('identification')).toBeVisible();
    await paymentCheckout.expectPurchaseBlocked();
  });

  for (const field of ['name', 'email', 'document', 'phone'] as const) {
    test(`não avança sem o campo ${field}`, async ({ paymentCheckout }) => {
      await paymentCheckout.fillIdentification({ ...buyer, [field]: '' });

      await paymentCheckout.continueIdentification();

      await expect(paymentCheckout.fieldError(field)).toHaveText(msg.required);
      await expect(paymentCheckout.step('address')).toBeHidden();
    });
  }

  test('campos preenchidos apenas com espaços são tratados como vazios', async ({ paymentCheckout }) => {
    await paymentCheckout.fillIdentification({ ...buyer, name: '   ', email: '   ' });

    await paymentCheckout.continueIdentification();

    await expect(paymentCheckout.fieldError('name')).toHaveText(msg.required);
    await expect(paymentCheckout.fieldError('email')).toHaveText(msg.required);
    await expect(paymentCheckout.step('address')).toBeHidden();
  });

  const invalidEmails = [
    'maria', 'maria@', '@email.com', 'maria@email', 'maria@@email.com', 'maria silva@email.com',
    'maria#silva@email.com', 'maria@email..com', 'maria@email.c', '<script>@email.com', "maria'; DROP TABLE--@email.com",
  ];

  for (const email of invalidEmails) {
    test(`rejeita e-mail inválido: ${email}`, async ({ paymentCheckout }) => {
      await paymentCheckout.fillIdentification({ ...buyer, email });

      await paymentCheckout.continueIdentification();

      await expect(paymentCheckout.fieldError('email')).toHaveText(msg.invalidEmail);
      await expect(paymentCheckout.step('address')).toBeHidden();
    });
  }

  for (const email of ['maria.silva@email.com', 'maria+compras@email.com.br', 'maria_silva-01@sub.dominio.io']) {
    test(`aceita e-mail válido: ${email}`, async ({ paymentCheckout }) => {
      await paymentCheckout.fillIdentification({ ...buyer, email });

      await paymentCheckout.continueIdentification();

      await expect(paymentCheckout.step('address')).toBeVisible();
    });
  }

  for (const name of ['Maria', 'Maria S1lva', 'Maria @Silva', '<b>Maria</b> Silva']) {
    test(`rejeita nome inválido: ${name}`, async ({ paymentCheckout }) => {
      await paymentCheckout.fillIdentification({ ...buyer, name });

      await paymentCheckout.continueIdentification();

      await expect(paymentCheckout.fieldError('name')).toHaveText(msg.invalidName);
      await expect(paymentCheckout.step('address')).toBeHidden();
    });
  }

  test('aceita nome com acentos e apóstrofo', async ({ paymentCheckout }) => {
    await paymentCheckout.fillIdentification({ ...buyer, name: "Joana D'Ávila Conceição" });

    await paymentCheckout.continueIdentification();

    await expect(paymentCheckout.step('address')).toBeVisible();
  });

  const masks = [
    { field: 'document', typed: '41701920287', shown: '417.019.202-87' },
    { field: 'document', typed: '417019', shown: '417.019' },
    { field: 'document', typed: 'abc417x019!202@87', shown: '417.019.202-87' },
    { field: 'document', typed: '123456780001', shown: '12.345.678/0001' },
    { field: 'document', typed: '12345678000195', shown: '12.345.678/0001-95' },
    { field: 'document', typed: '1234567800019599', shown: '12.345.678/0001-95' },
    { field: 'phone', typed: '19999998888', shown: '(19) 99999-8888' },
    { field: 'phone', typed: '19abc99999', shown: '(19) 99999' },
  ];

  for (const { field, typed, shown } of masks) {
    test(`máscara de ${field === 'document' ? 'CPF/CNPJ' : 'celular'}: "${typed}" é exibido como "${shown}"`, async ({ paymentCheckout }) => {
      await paymentCheckout.byTestId(field).pressSequentially(typed);

      await expect(paymentCheckout.byTestId(field)).toHaveValue(shown);
    });
  }

  for (const document of ['123', '417.019.202-8', '12.345.678/0001']) {
    test(`rejeita CPF inválido: ${document}`, async ({ paymentCheckout }) => {
      await paymentCheckout.fillIdentification({ ...buyer, document });

      await paymentCheckout.continueIdentification();

      await expect(paymentCheckout.fieldError('document')).toHaveText(msg.invalidDocument);
    });
  }

  test('rejeita celular incompleto', async ({ paymentCheckout }) => {
    await paymentCheckout.fillIdentification({ ...buyer, phone: '1999999' });

    await paymentCheckout.continueIdentification();

    await expect(paymentCheckout.fieldError('phone')).toHaveText(msg.invalidPhone);
  });
});

// ---------------------------------------------------------------------------
test.describe('Checkout: validação ao sair do campo', { tag: '@regression' }, () => {
  test('e-mail inválido é informado assim que o campo perde o foco', async ({ paymentCheckout }) => {
    await paymentCheckout.byTestId('email').fill('maria@email');
    await paymentCheckout.byTestId('email').blur();

    await expect(paymentCheckout.fieldError('email')).toHaveText(msg.invalidEmail);
    await expect(paymentCheckout.step('identification')).toBeVisible();
  });

  test('o erro some assim que o campo é corrigido', async ({ paymentCheckout }) => {
    await paymentCheckout.byTestId('email').fill('maria@email');
    await paymentCheckout.byTestId('email').blur();
    await expect(paymentCheckout.fieldError('email')).toHaveText(msg.invalidEmail);

    await paymentCheckout.byTestId('email').fill('maria@email.com');

    await expect(paymentCheckout.fieldError('email')).toBeEmpty();
  });

  test('campo vazio não exibe erro ao apenas passar por ele', async ({ paymentCheckout }) => {
    await paymentCheckout.byTestId('name').focus();
    await paymentCheckout.byTestId('name').blur();

    await expect(paymentCheckout.fieldError('name')).toBeEmpty();
  });

  test('validade do cartão inválida é informada ao sair do campo', async ({ paymentCheckout }) => {
    await paymentCheckout.completeIdentification(buyer);
    await paymentCheckout.completeAddress(addresses.campinas);
    await paymentCheckout.selectMethod('card');
    await paymentCheckout.byTestId('card-expiry').fill('11/50');
    await paymentCheckout.byTestId('card-expiry').blur();

    await expect(paymentCheckout.fieldError('card-expiry')).toHaveText(msg.invalidExpiry);
  });
});

// ---------------------------------------------------------------------------
test.describe('Checkout: entrega', { tag: '@regression' }, () => {
  test.beforeEach(async ({ paymentCheckout }) => {
    await paymentCheckout.completeIdentification(buyer);
  });

  test('CEP encontrado preenche o endereço automaticamente', { tag: '@smoke' }, async ({ paymentCheckout }) => {
    await paymentCheckout.fillCep(addresses.campinas.cep);

    await expect(paymentCheckout.byTestId('cep-status')).toHaveText('✓ Endereço encontrado');
    await expect(paymentCheckout.byTestId('street')).toHaveValue('Rua Sérgio Buarque de Holanda');
    await expect(paymentCheckout.byTestId('district')).toHaveValue('Cidade Universitária');
    await expect(paymentCheckout.byTestId('city')).toHaveValue('Campinas');
    await expect(paymentCheckout.byTestId('state')).toHaveValue('SP');
    // Campos preenchidos pelo CEP não podem ser editados
    await expect(paymentCheckout.byTestId('street')).toHaveAttribute('readonly', '');
  });

  test('CEP não encontrado exibe aviso e permite preencher manualmente', async ({ paymentCheckout }) => {
    await paymentCheckout.fillCep(addresses.notFound.cep);

    await expect(paymentCheckout.fieldError('cep')).toHaveText(msg.cepNotFound);
    await expect(paymentCheckout.byTestId('street')).toBeEditable();

    await paymentCheckout.fillAddress({ street: 'Rua das Flores', number: '50', district: 'Centro', city: 'Valinhos', state: 'SP' });
    await paymentCheckout.selectShipping('standard');
    await paymentCheckout.continueAddress();

    await expect(paymentCheckout.step('payment')).toBeVisible();
  });

  test('trocar para um CEP não encontrado limpa o endereço anterior', async ({ paymentCheckout }) => {
    await paymentCheckout.fillCep(addresses.campinas.cep);
    await expect(paymentCheckout.byTestId('street')).not.toHaveValue('');

    await paymentCheckout.fillCep(addresses.notFound.cep);

    await expect(paymentCheckout.byTestId('street')).toHaveValue('');
    await expect(paymentCheckout.byTestId('city')).toHaveValue('');
  });

  test('CEP geral da cidade preenche cidade e UF e libera rua e bairro para edição', async ({ paymentCheckout }) => {
    await paymentCheckout.fillCep('13270-000');

    await expect(paymentCheckout.byTestId('city')).toHaveValue('Valinhos');
    await expect(paymentCheckout.byTestId('city')).not.toBeEditable();
    await expect(paymentCheckout.byTestId('street')).toBeEditable();
    await expect(paymentCheckout.byTestId('district')).toBeEditable();
  });

  test('serviço de CEP fora do ar permite preencher o endereço manualmente', async ({ paymentCheckout }) => {
    await paymentCheckout.mockCepServiceDown();

    await paymentCheckout.fillCep(addresses.campinas.cep);

    await expect(paymentCheckout.fieldError('cep')).toHaveText('Não foi possível buscar o CEP agora. Preencha o endereço manualmente.');
    await paymentCheckout.fillAddress({ street: 'Rua Sérgio Buarque de Holanda', number: '100', district: 'Cidade Universitária', city: 'Campinas', state: 'SP' });
    await paymentCheckout.selectShipping('standard');
    await paymentCheckout.continueAddress();
    await expect(paymentCheckout.step('payment')).toBeVisible();
  });

  test('máscara de CEP aceita apenas números', async ({ paymentCheckout }) => {
    await paymentCheckout.byTestId('cep').pressSequentially('13a083-97x0');

    await expect(paymentCheckout.byTestId('cep')).toHaveValue('13083-970');
  });

  test('não avança sem preencher o endereço nem escolher o frete', async ({ paymentCheckout }) => {
    await paymentCheckout.continueAddress();

    for (const field of ['cep', 'street', 'number', 'district', 'city', 'state']) {
      await expect(paymentCheckout.fieldError(field)).toHaveText(msg.required);
    }
    await expect(paymentCheckout.fieldError('shipping')).toHaveText(msg.selectShipping);
    await expect(paymentCheckout.step('payment')).toBeHidden();
  });

  test('não avança sem o número do endereço', async ({ paymentCheckout }) => {
    await paymentCheckout.fillAddress({ cep: addresses.campinas.cep });
    await paymentCheckout.selectShipping('standard');

    await paymentCheckout.continueAddress();

    await expect(paymentCheckout.fieldError('number')).toHaveText(msg.required);
    await expect(paymentCheckout.step('payment')).toBeHidden();
  });

  test('não avança sem escolher a forma de entrega', async ({ paymentCheckout }) => {
    await paymentCheckout.fillAddress(addresses.campinas);

    await paymentCheckout.continueAddress();

    await expect(paymentCheckout.fieldError('shipping')).toHaveText(msg.selectShipping);
    await expect(paymentCheckout.step('payment')).toBeHidden();
  });

  for (const number of ['S/N', '100A']) {
    test(`aceita número de endereço: ${number}`, async ({ paymentCheckout }) => {
      await paymentCheckout.completeAddress({ ...addresses.campinas, number });
    });
  }

  test('rejeita número de endereço inválido', async ({ paymentCheckout }) => {
    await paymentCheckout.fillAddress({ ...addresses.campinas, number: 'abc!' });
    await paymentCheckout.selectShipping('standard');

    await paymentCheckout.continueAddress();

    await expect(paymentCheckout.fieldError('number')).toHaveText(msg.invalidNumber);
  });

  test('resumo do pedido mostra frete a calcular até a escolha da entrega', async ({ paymentCheckout }) => {
    await expect(paymentCheckout.byTestId('summary-shipping')).toHaveText('A calcular');
    await expect(paymentCheckout.byTestId('summary-total')).toHaveText(brl(prices.product));
  });

  test('frete escolhido atualiza o resumo do pedido', async ({ paymentCheckout }) => {
    await paymentCheckout.selectShipping('standard');
    await expect(paymentCheckout.byTestId('summary-shipping')).toHaveText(brl(prices.shipping.standard));
    await expect(paymentCheckout.byTestId('summary-total')).toHaveText(brl(TOTAL_STANDARD));

    await paymentCheckout.selectShipping('express');
    await expect(paymentCheckout.byTestId('summary-shipping')).toHaveText(brl(prices.shipping.express));
    await expect(paymentCheckout.byTestId('summary-total')).toHaveText(brl(TOTAL_EXPRESS));
  });
});

// ---------------------------------------------------------------------------
test.describe('Checkout: pagamento', { tag: '@regression' }, () => {
  test.beforeEach(async ({ paymentCheckout }) => {
    await paymentCheckout.completeIdentification(buyer);
    await paymentCheckout.completeAddress(addresses.campinas);
  });

  test('não avança sem forma de pagamento', async ({ paymentCheckout }) => {
    await paymentCheckout.continuePayment();

    await expect(paymentCheckout.fieldError('method')).toHaveText(msg.selectMethod);
    await expect(paymentCheckout.step('review')).toBeHidden();
  });

  const previews = [
    { method: 'pix', testId: 'preview-pix', text: 'será gerado um código Pix válido por 60 minutos' },
    { method: 'card', testId: 'preview-card', text: 'em até 12x sem juros' },
    { method: 'boleto', testId: 'preview-boleto', text: 'a compensação leva até 2 dias úteis' },
  ] as const;

  test('nenhuma prévia é exibida antes de escolher a forma de pagamento', async ({ paymentCheckout }) => {
    for (const { testId } of previews) await expect(paymentCheckout.byTestId(testId)).toBeHidden();
  });

  for (const { method, testId, text } of previews) {
    test(`${method}: exibe somente a prévia da forma selecionada`, async ({ paymentCheckout }) => {
      await paymentCheckout.selectMethod(method);

      await expect(paymentCheckout.byTestId(testId)).toContainText(text);
      for (const other of previews.filter((p) => p.testId !== testId)) {
        await expect(paymentCheckout.byTestId(other.testId)).toBeHidden();
      }
    });
  }

  test('campos do cartão só aparecem quando cartão de crédito é selecionado', async ({ paymentCheckout }) => {
    await expect(paymentCheckout.cardFields()).toBeHidden();

    await paymentCheckout.selectMethod('card');
    await expect(paymentCheckout.cardFields()).toBeVisible();

    await paymentCheckout.selectMethod('pix');
    await expect(paymentCheckout.cardFields()).toBeHidden();
  });

  test('cartão sem dados preenchidos exibe todos os erros', async ({ paymentCheckout }) => {
    await paymentCheckout.selectMethod('card');

    await paymentCheckout.continuePayment();

    for (const field of ['card-number', 'card-holder', 'card-expiry', 'card-cvv']) {
      await expect(paymentCheckout.fieldError(field)).toHaveText(msg.required);
    }
    await expect(paymentCheckout.step('review')).toBeHidden();
  });

  const invalidCards = [
    { name: 'número com dígito verificador inválido', card: { number: '4111 1111 1111 1112' }, field: 'card-number', error: msg.invalidCardNumber },
    { name: 'número com menos de 16 dígitos', card: { number: '4111 1111 1111' }, field: 'card-number', error: msg.invalidCardNumber },
    { name: 'número com letras', card: { number: '4111 1111 1111 111A' }, field: 'card-number', error: msg.invalidCardNumber },
    { name: 'nome impresso com números', card: { holder: 'MARIA 123' }, field: 'card-holder', error: msg.invalidHolder },
    { name: 'validade incompleta', card: { expiry: '12/3' }, field: 'card-expiry', error: msg.invalidExpiry },
    { name: 'mês de validade inexistente', card: { expiry: '13/30' }, field: 'card-expiry', error: msg.invalidExpiry },
    { name: 'cartão vencido', card: { expiry: '01/20' }, field: 'card-expiry', error: msg.expiredCard },
    { name: 'validade distante demais (digitação errada)', card: { expiry: '11/50' }, field: 'card-expiry', error: msg.invalidExpiry },
    { name: 'CVV com 2 dígitos', card: { cvv: '12' }, field: 'card-cvv', error: msg.invalidCvv },
    { name: 'CVV com letras', card: { cvv: '12a' }, field: 'card-cvv', error: msg.invalidCvv },
  ];

  for (const { name, card, field, error } of invalidCards) {
    test(`rejeita cartão com ${name}`, async ({ paymentCheckout }) => {
      await paymentCheckout.selectMethod('card');
      await paymentCheckout.fillCard({ ...testCards.approved, ...card });

      await paymentCheckout.continuePayment();

      await expect(paymentCheckout.fieldError(field)).toHaveText(error);
      await expect(paymentCheckout.step('review')).toBeHidden();
    });
  }

  const brands = [
    { brand: 'Visa', card: testCards.approved },
    { brand: 'Mastercard', card: testCards.mastercard },
    { brand: 'Elo', card: testCards.elo },
    { brand: 'Hipercard', card: testCards.hipercard },
  ];

  for (const { brand, card } of brands) {
    test(`detecta a bandeira ${brand} e conclui a compra`, async ({ paymentCheckout }) => {
      await paymentCheckout.selectMethod('card');
      await paymentCheckout.fillCard(card);

      await expect(paymentCheckout.byTestId('card-brand')).toHaveText(brand);
      await paymentCheckout.continuePayment();
      await expect(paymentCheckout.byTestId('review-payment-text')).toContainText(`Cartão de crédito ${brand} final ${card.number.slice(-4)}`);
      await paymentCheckout.placeOrder();
      await expect(paymentCheckout.byTestId('thank-you')).toBeVisible();
    });
  }

  test('rejeita cartão de bandeira não aceita', async ({ paymentCheckout }) => {
    await paymentCheckout.selectMethod('card');
    await paymentCheckout.fillCard(testCards.unsupportedBrand);

    await paymentCheckout.continuePayment();

    await expect(paymentCheckout.byTestId('card-brand')).toBeHidden();
    await expect(paymentCheckout.fieldError('card-number')).toHaveText(msg.unsupportedBrand);
    await expect(paymentCheckout.step('review')).toBeHidden();
  });

  test('bandeira é atualizada ao apagar e digitar outro cartão', async ({ paymentCheckout }) => {
    await paymentCheckout.selectMethod('card');
    await paymentCheckout.byTestId('card-number').pressSequentially('4111');
    await expect(paymentCheckout.byTestId('card-brand')).toHaveText('Visa');

    await paymentCheckout.byTestId('card-number').clear();
    await expect(paymentCheckout.byTestId('card-brand')).toBeHidden();
    await paymentCheckout.byTestId('card-number').pressSequentially('5555');

    await expect(paymentCheckout.byTestId('card-brand')).toHaveText('Mastercard');
  });

  for (const { typed, shown } of [{ typed: '1230', shown: '12/30' }, { typed: '12a/3x099', shown: '12/30' }]) {
    test(`máscara da validade: "${typed}" é exibido como "${shown}"`, async ({ paymentCheckout }) => {
      await paymentCheckout.selectMethod('card');

      await paymentCheckout.byTestId('card-expiry').pressSequentially(typed);

      await expect(paymentCheckout.byTestId('card-expiry')).toHaveValue(shown);
    });
  }

  const cardMasks = [
    { typed: '4111111111111111', shown: '4111 1111 1111 1111' },
    { typed: '41111', shown: '4111 1' },
    { typed: '4111-1111.1111a1111', shown: '4111 1111 1111 1111' },
    { typed: '41111111111111119999', shown: '4111 1111 1111 1111' },
  ];

  for (const { typed, shown } of cardMasks) {
    test(`máscara do cartão: "${typed}" é exibido como "${shown}"`, async ({ paymentCheckout }) => {
      await paymentCheckout.selectMethod('card');

      await paymentCheckout.byTestId('card-number').pressSequentially(typed);

      await expect(paymentCheckout.byTestId('card-number')).toHaveValue(shown);
    });
  }

  test('Pix não exige dados de cartão', async ({ paymentCheckout }) => {
    await paymentCheckout.selectMethod('card');
    await paymentCheckout.selectMethod('pix');

    await paymentCheckout.continuePayment();

    await expect(paymentCheckout.step('review')).toBeVisible();
  });

  test('oferece de 1x a 12x sem juros calculadas sobre o total com frete', async ({ paymentCheckout }) => {
    await paymentCheckout.selectMethod('card');

    const options = await paymentCheckout.byTestId('installments').locator('option').allTextContents();

    expect(options).toHaveLength(12);
    expect(options[0]).toBe(`1x de ${brl(TOTAL_STANDARD)} sem juros`);
    expect(options[2]).toBe(`3x de ${brl(Math.round(TOTAL_STANDARD / 3))} sem juros`);
    expect(options[11]).toBe(`12x de ${brl(Math.round(TOTAL_STANDARD / 12))} sem juros`);
  });

  test('parcelas são recalculadas quando o frete muda', async ({ paymentCheckout }) => {
    await paymentCheckout.byTestId('back-payment').click();
    await paymentCheckout.selectShipping('express');
    await paymentCheckout.continueAddress();
    await paymentCheckout.selectMethod('card');

    await expect(paymentCheckout.byTestId('installments').locator('option').first()).toHaveText(`1x de ${brl(TOTAL_EXPRESS)} sem juros`);
  });
});

// ---------------------------------------------------------------------------
test.describe('Checkout: quantidade do produto', { tag: '@regression' }, () => {
  test('começa com 1 unidade e não permite diminuir abaixo disso', async ({ paymentCheckout }) => {
    await expect(paymentCheckout.byTestId('quantity')).toHaveText('1');
    await expect(paymentCheckout.byTestId('qty-decrease')).toBeDisabled();
  });

  test('aumentar a quantidade recalcula subtotal e total', async ({ paymentCheckout }) => {
    await paymentCheckout.setQuantity(3);

    await expect(paymentCheckout.byTestId('summary-subtotal')).toHaveText(brl(prices.product * 3));
    await expect(paymentCheckout.byTestId('summary-total')).toHaveText(brl(prices.product * 3));
    await expect(paymentCheckout.byTestId('unit-price')).toHaveText(`${brl(prices.product)} cada`);
  });

  test('diminuir a quantidade recalcula os valores', async ({ paymentCheckout }) => {
    await paymentCheckout.setQuantity(4);
    await paymentCheckout.setQuantity(2);

    await expect(paymentCheckout.byTestId('summary-subtotal')).toHaveText(brl(prices.product * 2));
  });

  test('limite de 5 unidades por pedido bloqueia novos acréscimos', async ({ paymentCheckout }) => {
    await paymentCheckout.setQuantity(5);

    await expect(paymentCheckout.byTestId('qty-increase')).toBeDisabled();
    await expect(paymentCheckout.byTestId('qty-limit')).toHaveText('Limite de 5 unidades por pedido');
    await expect(paymentCheckout.byTestId('summary-subtotal')).toHaveText(brl(prices.product * 5));
  });

  test('abaixo do limite o aviso não é exibido', async ({ paymentCheckout }) => {
    await paymentCheckout.setQuantity(4);

    await expect(paymentCheckout.byTestId('qty-increase')).toBeEnabled();
    await expect(paymentCheckout.byTestId('qty-limit')).toBeHidden();
  });

  test('parcelas são recalculadas com a nova quantidade', async ({ paymentCheckout }) => {
    await paymentCheckout.setQuantity(2);
    await paymentCheckout.completeIdentification(buyer);
    await paymentCheckout.completeAddress(addresses.campinas);
    await paymentCheckout.selectMethod('card');

    const total = prices.product * 2 + prices.shipping.standard;
    await expect(paymentCheckout.byTestId('installments').locator('option').nth(1)).toHaveText(`2x de ${brl(Math.round(total / 2))} sem juros`);
  });

  test('valor cobrado considera a quantidade e o frete', { tag: '@smoke' }, async ({ paymentCheckout }) => {
    await paymentCheckout.setQuantity(2);
    await paymentCheckout.completeIdentification(buyer);
    await paymentCheckout.completeAddress(addresses.campinas);
    await paymentCheckout.completePayment('card', testCards.approved);

    await paymentCheckout.placeOrder();

    const total = prices.product * 2 + prices.shipping.standard;
    await expect(paymentCheckout.byTestId('approved-amount')).toHaveText(brl(total));
    await expect(paymentCheckout.byTestId('order-items')).toHaveText('2x Fone de ouvido Bluetooth Pro');
    expect(JSON.parse(paymentCheckout.paymentRequests[0])).toMatchObject({ amount: total });
  });

  test('após finalizar a compra a quantidade não pode mais ser alterada', async ({ paymentCheckout }) => {
    await paymentCheckout.completeIdentification(buyer);
    await paymentCheckout.completeAddress(addresses.campinas);
    await paymentCheckout.completePayment('pix');

    await paymentCheckout.placeOrder();

    await expect(paymentCheckout.byTestId('order-number')).toBeVisible();
    await expect(paymentCheckout.byTestId('qty-increase')).toBeDisabled();
    await expect(paymentCheckout.byTestId('qty-decrease')).toBeDisabled();
  });
});

// ---------------------------------------------------------------------------
test.describe('Checkout: após finalizar a compra', { tag: '@regression' }, () => {
  test.beforeEach(async ({ paymentCheckout }) => {
    await paymentCheckout.completeIdentification(buyer);
    await paymentCheckout.completeAddress(addresses.campinas);
  });

  test('compra aprovada exibe página de obrigado e remove o formulário', { tag: '@smoke' }, async ({ paymentCheckout }) => {
    await paymentCheckout.completePayment('card', testCards.approved);

    await paymentCheckout.placeOrder();

    await expect(paymentCheckout.byTestId('thank-you')).toHaveText('Obrigado pela compra, Maria!');
    await expect(paymentCheckout.byTestId('order-number')).toHaveText(/^[0-9A-F-]{8}$/);
    await expect(paymentCheckout.byTestId('order-email')).toContainText(buyer.email);
    await expect(paymentCheckout.byTestId('order-address')).toContainText('Campinas/SP');
    await expect(paymentCheckout.form()).toBeHidden();
    await expect(paymentCheckout.byTestId('stepper')).toBeHidden();
  });

  for (const method of ['pix', 'boleto'] as const) {
    test(`${method}: após gerar o pedido, o formulário não pode mais ser alterado`, async ({ paymentCheckout }) => {
      await paymentCheckout.completePayment(method);

      await paymentCheckout.placeOrder();

      await expect(paymentCheckout.byTestId('order-number')).toBeVisible();
      await expect(paymentCheckout.form()).toBeHidden();
      expect(paymentCheckout.paymentRequests).toHaveLength(1);
    });
  }

  test('envios repetidos do formulário geram uma única cobrança', async ({ page, paymentCheckout }) => {
    await paymentCheckout.completePayment('card', testCards.approved);

    // Simula o usuário clicando várias vezes seguidas em "Finalizar compra"
    await page.locator('#checkout').evaluate((form: HTMLFormElement) => {
      form.requestSubmit();
      form.requestSubmit();
      form.requestSubmit();
    });

    await expect(paymentCheckout.byTestId('thank-you')).toBeVisible();
    expect(paymentCheckout.paymentRequests).toHaveLength(1);
  });

  test('após cartão recusado, permite trocar o cartão e concluir a compra', async ({ paymentCheckout }) => {
    await paymentCheckout.completePayment('card', testCards.declined);
    await paymentCheckout.placeOrder();
    await expect(paymentCheckout.result).toContainText(msg.declined);

    await paymentCheckout.byTestId('edit-payment').click();
    await paymentCheckout.fillCard({ number: testCards.approved.number });
    await expect(paymentCheckout.result).toBeHidden(); // mensagem antiga some ao editar
    await paymentCheckout.continuePayment();
    await paymentCheckout.placeOrder();

    await expect(paymentCheckout.byTestId('thank-you')).toBeVisible();
    expect(paymentCheckout.paymentRequests).toHaveLength(2);
  });

  test('compra com CNPJ é aceita e o documento é enviado somente com números', async ({ page, paymentCheckout }) => {
    await page.reload();
    await paymentCheckout.completeIdentification({ ...buyer, document: '12.345.678/0001-95' });
    await paymentCheckout.completeAddress(addresses.campinas);
    await paymentCheckout.completePayment('pix');
    await expect(paymentCheckout.byTestId('review-identification-text')).toContainText('CNPJ 12.345.678/0001-95');

    await paymentCheckout.placeOrder();

    await expect(paymentCheckout.pixCode()).toBeVisible();
    expect(JSON.parse(paymentCheckout.paymentRequests[0]).customer.document).toBe('12345678000195');
  });

  test('CPF é enviado à API somente com números', async ({ paymentCheckout }) => {
    await paymentCheckout.completePayment('pix');

    await paymentCheckout.placeOrder();

    await expect(paymentCheckout.pixCode()).toBeVisible();
    expect(JSON.parse(paymentCheckout.paymentRequests[0]).customer.document).toBe('41701920287');
  });
});

test('todos os campos de texto possuem placeholder', { tag: '@regression' }, async ({ page }) => {
  const inputs = page.locator('#checkout input:not([type="radio"])');
  const count = await inputs.count();
  expect(count).toBeGreaterThan(0);

  for (let i = 0; i < count; i++) {
    const input = inputs.nth(i);
    const id = await input.getAttribute('id');
    expect(await input.getAttribute('placeholder'), `campo "${id}" sem placeholder`).toBeTruthy();
  }
});

test('atualizar a página limpa os dados e volta para a primeira etapa', { tag: '@regression' }, async ({ page, paymentCheckout }) => {
  await paymentCheckout.completeIdentification(buyer);
  await paymentCheckout.fillAddress(addresses.campinas);

  await page.reload();

  await expect(paymentCheckout.step('identification')).toBeVisible();
  for (const field of ['name', 'email', 'document', 'phone', 'cep', 'number']) {
    await expect(paymentCheckout.byTestId(field)).toHaveValue('');
  }
});
