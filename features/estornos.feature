# language: pt
Funcionalidade: Estornos
  Como lojista
  Quero estornar pagamentos total ou parcialmente
  Para devolver valores aos meus clientes

  Cenário: Estorno total
    Dado um pagamento aprovado de R$ 100,00
    Quando solicito o estorno total
    Então o status muda para "refunded"

  Cenário: Estornos parciais acumulados
    Dado um pagamento aprovado de R$ 100,00
    Quando estorno R$ 30,00 e depois R$ 70,00
    Então o status passa por "partially_refunded" e termina em "refunded"

  Cenário: Estorno acima do saldo disponível
    Dado um pagamento de R$ 100,00 com R$ 80,00 já estornados
    Quando solicito o estorno de R$ 20,01
    Então recebo o status 422

  Cenário: Estorno de pagamento pendente
    Dado um pagamento Pix ainda não pago
    Quando solicito o estorno
    Então recebo o status 422

  Regra: O estorno é sempre permitido, mesmo após o saque do recebedor

    Cenário: Estorno de venda já sacada
      Dado uma venda de R$ 100,00 com split de 70% para o produtor e 30% para o afiliado
      E os dois recebedores já sacaram todo o saldo
      Quando o pagamento é estornado
      Então são gerados payables negativos de R$ 70,00 para o produtor e R$ 30,00 para o afiliado
      E o saldo dos dois fica negativo

    Cenário: Saque bloqueado com saldo negativo
      Dado um recebedor com saldo negativo
      Quando ele solicita um saque
      Então o saque é rejeitado

    Cenário: Compensação com novas vendas
      Dado um produtor com saldo negativo de R$ 70,00
      Quando ele realiza uma nova venda que gera R$ 140,00 de crédito
      Então o saldo disponível passa a ser R$ 70,00 e o saque é liberado

    Cenário: Estorno parcial proporcional ao split
      Dado uma venda já sacada com split de 70% e 30%
      Quando estorno R$ 33,33
      Então o afiliado recebe débito de R$ 9,99 e o produtor de R$ 23,34
      E a soma dos débitos é igual ao valor estornado
