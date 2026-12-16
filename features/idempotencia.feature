# language: pt
Funcionalidade: Idempotência de pagamentos
  Para evitar cobranças duplicadas em caso de nova tentativa ou falha de rede
  Toda criação de pagamento exige uma Idempotency-Key

  Cenário: Requisição repetida não duplica a cobrança
    Dado que criei um pagamento com a chave "abc-123"
    Quando reenvio o mesmo payload com a mesma chave
    Então recebo o mesmo pagamento, sem criar um novo

  Cenário: Mesma chave com payload diferente
    Dado que criei um pagamento com a chave "abc-123"
    Quando envio um payload diferente com a mesma chave
    Então recebo o status 409 (conflito)

  Cenário: Requisição sem chave de idempotência
    Quando envio um pagamento sem Idempotency-Key
    Então recebo o status 400
