// Massa de dados centralizada. Valores monetários sempre em centavos.

export const customers = {
  valid: { name: 'Maria Silva', document: '12345678909' },
  invalidDocument: { name: 'Maria Silva', document: '123' },
  withoutDocument: { name: 'Maria Silva' },
};

export const cards = {
  approved: 'tok_visa_0001',
  insufficientFunds: 'tok_visa_0002',
};

export const amounts = {
  pix: 5000, // R$ 50,00
  boleto: 19990, // R$ 199,90
  card: 10000, // R$ 100,00
  antifraudThreshold: 1_000_000, // R$ 10.000,00: a partir deste valor vai para análise
};

export const plans = {
  promoMonthly: { interval: 'monthly', first_amount: 1990, amount: 9790 }, // R$ 19,90 na aquisição, R$ 97,90 recorrente
  monthly: { interval: 'monthly', amount: 9790 },
};

export const SUBSCRIPTION_START = '2026-01-15';

export const webUsers = {
  standard: { username: 'standard_user', password: 'secret_sauce' },
  lockedOut: { username: 'locked_out_user', password: 'secret_sauce' },
  invalid: { username: 'standard_user', password: 'senha_errada' },
};

export const buyer = { firstName: 'Maria', lastName: 'Silva', postalCode: '13000-000' };

export const products = {
  backpack: 'Sauce Labs Backpack',
  bikeLight: 'Sauce Labs Bike Light',
};
export { errors } from './errors';

// Checkout de pagamento (página própria)
export const checkoutBuyer = { name: 'Maria Silva', email: 'maria.silva@email.com', document: '417.019.202-87', phone: '(19) 99999-8888' };

export const addresses = {
  campinas: { cep: '13083-970', number: '100', complement: 'Apto 12' },
  notFound: { cep: '99999-999' },
};

export const checkoutPrices = {
  product: 19700,
  shipping: { standard: 1990, express: 3490 },
};

export const testCards = {
  approved: { number: '4111 1111 1111 1111', holder: 'MARIA SILVA', expiry: '12/30', cvv: '123' },
  declined: { number: '4000 0000 0000 0002', holder: 'MARIA SILVA', expiry: '12/30', cvv: '123' },
  mastercard: { number: '5555 5555 5555 4444', holder: 'MARIA SILVA', expiry: '12/30', cvv: '123' },
  elo: { number: '6362 9700 0045 7013', holder: 'MARIA SILVA', expiry: '12/30', cvv: '123' },
  hipercard: { number: '6062 8200 0000 0003', holder: 'MARIA SILVA', expiry: '12/30', cvv: '123' },
  unsupportedBrand: { number: '9999 9999 9999 9995', holder: 'MARIA SILVA', expiry: '12/30', cvv: '123' },
};

export const checkoutMessages = {
  required: 'Campo obrigatório',
  invalidEmail: 'E-mail inválido',
  invalidName: 'Informe nome e sobrenome, sem números ou símbolos',
  invalidDocument: 'CPF/CNPJ inválido',
  selectMethod: 'Selecione uma forma de pagamento',
  invalidCardNumber: 'Número do cartão inválido',
  unsupportedBrand: 'Bandeira não aceita',
  invalidHolder: 'Nome impresso inválido',
  invalidExpiry: 'Validade inválida',
  expiredCard: 'Cartão vencido',
  invalidCvv: 'CVV inválido',
  approved: 'Pagamento aprovado!',
  selectShipping: 'Selecione uma forma de entrega',
  cepNotFound: 'CEP não encontrado. Preencha o endereço manualmente.',
  invalidPhone: 'Celular inválido',
  invalidCep: 'CEP inválido',
  invalidNumber: 'Número inválido',
  declined: 'Pagamento recusado.',
};

// Respostas simuladas da ViaCEP (mesmo formato da API real)
export const viaCepResponses: Record<string, object> = {
  '13083970': { cep: '13083-970', logradouro: 'Rua Sérgio Buarque de Holanda', bairro: 'Cidade Universitária', localidade: 'Campinas', uf: 'SP' },
  '01310100': { cep: '01310-100', logradouro: 'Avenida Paulista', bairro: 'Bela Vista', localidade: 'São Paulo', uf: 'SP' },
  '13270000': { cep: '13270-000', logradouro: '', bairro: '', localidade: 'Valinhos', uf: 'SP' }, // CEP geral da cidade, sem rua
};
