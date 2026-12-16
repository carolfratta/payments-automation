# language: pt
Funcionalidade: Checkout em etapas
  Como comprador
  Quero informar meus dados, endereço e forma de pagamento em etapas
  Para concluir minha compra com segurança

  Contexto:
    Dado que acesso o checkout da QA Store

  Cenário: Compra aprovada no cartão com frete expresso em 3x
    Quando preencho dados pessoais e endereço com frete expresso
    E pago com um cartão Visa aprovado em 3x
    E finalizo a compra
    Então vejo a página de obrigado com número do pedido, produto, entrega e endereço
    E o valor cobrado inclui o frete
    E o número do cartão não é enviado para a API, apenas o token

  Cenário: Pix exibe código e instruções de pagamento
    Quando concluo as etapas e escolho Pix
    Então vejo o código copia e cola, o valor, a validade e as instruções

  Cenário: Boleto exibe linha digitável e prazo de compensação
    Quando concluo as etapas e escolho boleto
    Então vejo a linha digitável, o vencimento e o prazo de compensação de até 2 dias úteis

  Cenário: Cartão recusado permite nova tentativa
    Quando pago com um cartão recusado
    Então vejo que o pagamento foi recusado
    E consigo trocar o cartão e concluir a compra

  Esquema do Cenário: Bandeira detectada pelo número do cartão
    Quando digito o cartão <numero>
    Então a bandeira <bandeira> é exibida

    Exemplos:
      | numero              | bandeira   |
      | 4111 1111 1111 1111 | Visa       |
      | 5555 5555 5555 4444 | Mastercard |
      | 6362 9700 0045 7013 | Elo        |
      | 6062 8200 0000 0003 | Hipercard  |

  Cenário: Bandeira não aceita
    Quando digito um cartão de bandeira não aceita
    Então vejo "Bandeira não aceita" e não avanço para a revisão

  Cenário: Busca de CEP preenche o endereço
    Quando informo um CEP válido
    Então rua, bairro, cidade e UF são preenchidos automaticamente

  Cenário: CEP inexistente ou serviço fora do ar
    Quando informo um CEP inexistente ou a ViaCEP está indisponível
    Então vejo uma mensagem e posso preencher o endereço manualmente

  Cenário: Quantidade recalcula os valores do pedido
    Quando aumento a quantidade para 2 unidades
    Então o subtotal, o total e as parcelas são recalculados
    E o valor cobrado considera a quantidade e o frete

  Cenário: Limite de unidades por pedido
    Quando aumento a quantidade para 5 unidades
    Então não consigo adicionar mais unidades
    E vejo "Limite de 5 unidades por pedido"

  Cenário: Erro exibido ao sair do campo
    Quando preencho um e-mail inválido e saio do campo
    Então vejo "E-mail inválido" sem precisar avançar a etapa
    E o erro some quando corrijo o e-mail

  Esquema do Cenário: Validade do cartão inválida
    Quando informo a validade <validade>
    Então vejo "<mensagem>"

    Exemplos:
      | validade | mensagem          |
      | 13/30    | Validade inválida |
      | 01/20    | Cartão vencido    |
      | 11/50    | Validade inválida |

  Cenário: Voltar entre etapas mantém os dados
    Quando avanço até o pagamento e volto para os dados pessoais
    Então os dados preenchidos continuam lá

  Cenário: Pedido não pode ser reenviado
    Quando finalizo a compra e tento enviar novamente
    Então apenas uma cobrança é criada
    E o formulário e a quantidade não podem mais ser alterados

  Cenário: Atualizar a página limpa o checkout
    Quando preencho dados e atualizo a página
    Então volto para a primeira etapa com o formulário vazio
