# language: pt
Funcionalidade: Checkout web
  Como comprador
  Quero finalizar minha compra pela loja
  Para receber meus produtos

  Contexto:
    Dado que estou logado como usuário padrão

  Cenário: Login com sucesso
    Então vejo a vitrine de produtos

  Cenário: Compra concluída com sucesso
    Quando adiciono um produto ao carrinho
    E preencho meus dados e finalizo o pedido
    Então vejo a mensagem "Thank you for your order!"

  Cenário: Cálculo do total do pedido
    Quando adiciono dois produtos e avanço para o resumo
    Então o subtotal é a soma dos itens
    E o total é o subtotal somado à taxa

  Esquema do Cenário: Campos obrigatórios no checkout
    Quando deixo o campo <campo> vazio
    Então vejo o erro "<erro>"

    Exemplos:
      | campo     | erro                      |
      | nome      | First Name is required    |
      | sobrenome | Last Name is required     |
      | CEP       | Postal Code is required   |
