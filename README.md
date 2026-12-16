# 💳 Fintech QA: Playwright

[![Playwright Tests](https://github.com/carolfratta/fintech-qa-playwright/actions/workflows/playwright.yml/badge.svg)](https://github.com/carolfratta/fintech-qa-playwright/actions/workflows/playwright.yml)

Projeto de automação de testes de **API** e **E2E** com **Playwright** e **TypeScript**, focado em fluxos críticos de uma plataforma de pagamentos: Pix, cartão de crédito, boleto, assinaturas recorrentes, comissionamento de afiliados, payables, saques, antifraude, idempotência, estornos e checkout.

## 🎯 Objetivo

Demonstrar uma estratégia de testes aplicada ao domínio de pagamentos digitais, priorizando as regras de negócio que mais geram risco financeiro: cobranças duplicadas, estornos acima do valor pago, pagamentos aprovados indevidamente e validação de contrato da API.

## 🛠️ Stack

- **Playwright** (API testing e E2E)
- **TypeScript**
- **Page Object Model** e **fixtures** do Playwright
- **JSON Schema (Ajv)** para validação de contrato
- **BDD (Gherkin)** para documentação dos cenários
- **GitHub Actions** (CI com execução agendada e relatório HTML)
- **Node.js** (mock de API de pagamentos, sem dependências externas)

## 🧪 Cobertura

### API de pagamentos (55 testes)

| Área | Cenários |
|---|---|
| **Pix** | Geração de QR Code, confirmação do pagamento (pendente → aprovado), bloqueio de confirmação duplicada |
| **Boleto** | Geração de linha digitável, rejeição sem CPF do pagador |
| **Cartão de crédito** | Aprovação parcelada, recusa por saldo insuficiente |
| **Antifraude** | Alto valor enviado para análise manual, valor limite aprovado automaticamente |
| **Assinaturas** | Valor promocional na aquisição e valor cheio na recorrência, comissão de afiliado na aquisição e na renovação, arredondamento de split, próxima cobrança mensal, semestral e anual, cobrança no dia 31, primeira cobrança recusada, cancelamento, validações |
| **Payables e saques** | Split proporcional entre produtor e afiliado, saque dentro e acima do saldo, estorno de venda já sacada com saldo negativo, bloqueio de saque, compensação com novas vendas, estorno parcial proporcional |
| **Idempotência** | Reenvio sem duplicar a cobrança, conflito com payload diferente, chave obrigatória |
| **Estornos** | Total, parciais acumulados, acima do saldo, pagamento pendente, pagamento já estornado |
| **Contrato** | Múltiplos erros na mesma requisição, valor zero, negativo ou decimal, método inválido, CPF inválido, parcelas acima do limite, cartão sem token |
| **Segurança** | Token válido aceito, token inválido bloqueado |

### E2E: checkout em etapas (116 testes)

Checkout próprio de uma loja de produtos físicos (Dados Pessoais → Entrega → Pagamento → Revisão → Confirmação):
- **Fluxo completo** com cartão (Visa, Mastercard, Elo e Hipercard), Pix e boleto, além de cartão recusado e nova tentativa
- **Navegação entre etapas**: indicador de progresso, voltar sem perder dados e alterar dados a partir da revisão
- **Quantidade**: de 1 a 5 unidades por pedido, com subtotal, total, parcelas e valor cobrado recalculados
- **Validação imediata**: erro exibido ao sair do campo preenchido e removido assim que o valor é corrigido
- **Dados pessoais**: campos obrigatórios, e-mail com caracteres especiais e tentativas de injeção, nome, CPF/CNPJ e celular com máscara
- **Entrega**: busca de CEP na ViaCEP **interceptada nos testes** (CEP encontrado, inexistente, CEP geral de cidade e serviço fora do ar), frete econômico ou expresso e total atualizado no resumo
- **Pagamento**: prévia de cada forma de pagamento, máscara e detecção da bandeira do cartão, algoritmo de Luhn, validade (vencida ou distante demais), CVV e parcelas de 1x a 12x calculadas sobre o total com frete
- **Pós-compra**: página de obrigado, instruções de Pix e boleto com botão de copiar, bloqueio de cobrança duplicada e formulário limpo ao atualizar a página
- **Segurança**: o número do cartão nunca é enviado para a API, apenas o token (boa prática PCI-DSS); nenhuma requisição de pagamento é feita quando há dados inválidos

### E2E: login e loja web (8 testes)

Executado na loja de demonstração [Sauce Demo](https://www.saucedemo.com):
- Login com sucesso, usuário bloqueado e credenciais inválidas
- Compra concluída com sucesso
- Cálculo de subtotal, taxa e total do pedido
- Campos obrigatórios do checkout

Os cenários estão documentados em Gherkin na pasta [`features/`](features).

## 📁 Estrutura

```
├── .github/workflows/   # Pipeline de CI
├── api-client/          # Cliente da API de pagamentos
├── features/            # Cenários em Gherkin (BDD)
├── fixtures/            # Fixtures customizadas do Playwright
├── mock-api/            # API de pagamentos e página de checkout simuladas (sistema sob teste)
├── pages/               # Page Objects do E2E
├── schemas/             # JSON Schemas para validação de contrato
├── test-data/           # Massa de dados centralizada
├── tests/
│   ├── api/             # Testes de API
│   ├── checkout/        # Testes E2E do checkout de pagamento
│   ├── e2e/             # Testes E2E da loja (login e carrinho)
│   └── setup/           # Autenticação reaproveitada (storageState)
└── playwright.config.ts
```

## ✅ Boas práticas aplicadas

- **Padrão AAA** (Arrange, Act, Assert) e testes independentes, cada um com sua própria massa de dados
- **Cenários positivos e negativos** para cada funcionalidade, com **análise de valor limite**
- **Testes orientados a dados** para validações de contrato
- **Fixtures customizadas** e **cliente de API** para isolar rotas e headers das regras de negócio
- **Validação de contrato** com JSON Schema, inclusive nas respostas de erro
- **Asserções sobre o conteúdo da resposta**, não apenas o status HTTP: mensagens de erro exatas, campos rejeitados e valores calculados
- **Verificação de efeitos colaterais**: após operações rejeitadas, o recurso é consultado novamente para garantir que nada foi alterado
- **Massa de dados centralizada** em `test-data/`
- **Login único reaproveitado** entre os testes E2E (`storageState`)
- **Localizadores estáveis** (`getByRole`, `data-test`) e nenhuma espera fixa
- **Tags** `@smoke` e `@regression` para execução seletiva
- **Datas fixas** nos testes de recorrência, garantindo resultados determinísticos

## ▶️ Como executar

Pré-requisito: [Node.js](https://nodejs.org) LTS.

```bash
npm install
npx playwright install chromium

npm test              # todos os testes
npm run test:api      # apenas API
npm run test:e2e      # apenas E2E
npm run test:smoke    # apenas testes críticos (@smoke)
npm run typecheck     # checagem de tipos
npm run report        # abre o relatório HTML
```

A API simulada sobe automaticamente na porta `3333` durante os testes.

## ⚙️ CI/CD

A pipeline do GitHub Actions executa a suíte:
- a cada push e pull request na `main`;
- diariamente, em dias úteis, como regressão agendada;
- manualmente, pelo botão *Run workflow*.

O relatório HTML do Playwright fica disponível como artefato em cada execução.

## 👩‍💻 Autora

**Caroline Fratta**: [LinkedIn](https://www.linkedin.com/in/caroline-fratta/) · [GitHub](https://github.com/carolfratta)
