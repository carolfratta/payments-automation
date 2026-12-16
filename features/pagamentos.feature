# language: pt
Funcionalidade: Criação de pagamentos
  Como lojista da plataforma
  Quero receber pagamentos por Pix, cartão de crédito e boleto
  Para vender meus produtos com segurança

  Cenário: Pagamento via Pix gera QR Code
    Dado que envio um pagamento Pix de R$ 50,00 para um CPF válido
    Quando a API processa a requisição
    Então o pagamento é criado com status "pending"
    E um QR Code Pix é retornado com prazo de expiração

  Cenário: Confirmação do Pix aprova o pagamento
    Dado um pagamento Pix pendente
    Quando o banco confirma o pagamento
    Então o status muda para "approved"

  Cenário: Pix já pago não pode ser confirmado novamente
    Dado um pagamento Pix já aprovado
    Quando o banco envia uma nova confirmação
    Então recebo o status 422

  Cenário: Boleto sem CPF do pagador
    Quando solicito a emissão de um boleto sem CPF válido
    Então recebo o status 422 com o erro de documento

  Cenário: Pagamento com cartão recusado por saldo insuficiente
    Dado um cartão sem saldo disponível
    Quando envio um pagamento com esse cartão
    Então o pagamento é recusado com motivo "insufficient_funds"

  Cenário: Pagamento de alto valor é enviado para o antifraude
    Dado um pagamento com cartão a partir de R$ 10.000,00
    Quando a API processa a requisição
    Então o status é "in_review" com decisão "manual_review"

  Cenário: Pagamento abaixo do limite do antifraude
    Dado um pagamento com cartão de R$ 9.999,99 (um centavo abaixo do limite)
    Quando a API processa a requisição
    Então o pagamento é aprovado sem análise manual

  Esquema do Cenário: Rejeição de payload inválido
    Dado um pagamento com <problema>
    Quando envio a requisição
    Então recebo o status 422 com "validation_error"

    Exemplos:
      | problema                  |
      | valor zero                |
      | valor negativo            |
      | valor com casas decimais  |
      | método inexistente        |
      | CPF inválido              |
      | parcelas acima do limite  |
      | cartão sem token          |
