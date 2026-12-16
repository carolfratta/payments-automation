# language: pt
Funcionalidade: Assinaturas e pagamentos recorrentes
  Como produtor
  Quero vender planos recorrentes com valor promocional na aquisição
  Para atrair novos assinantes e manter a receita recorrente

  Cenário: Valor promocional na aquisição e valor cheio na recorrência
    Dado um plano mensal de R$ 97,90 com aquisição promocional de R$ 19,90
    Quando o cliente assina o plano
    Então a primeira cobrança é de R$ 19,90
    E a próxima cobrança está agendada com o valor de R$ 97,90

  Cenário: Comissão do afiliado na aquisição
    Dado um plano com aquisição de R$ 19,90 e comissão de afiliado de 40%
    Quando o cliente assina pelo link do afiliado
    Então o afiliado recebe R$ 7,96 e o produtor recebe R$ 11,94

  Cenário: Comissão do afiliado na renovação
    Dado uma assinatura ativa com comissão de 40% e valor recorrente de R$ 97,90
    Quando a cobrança recorrente é processada
    Então o afiliado recebe R$ 39,16 e o produtor recebe R$ 58,74

  Cenário: Arredondamento da comissão
    Dado um plano de R$ 99,99 com comissão de 33,3%
    Quando a cobrança é processada
    Então a comissão é arredondada para baixo
    E a soma de afiliado e produtor é igual ao valor cobrado

  Esquema do Cenário: Agendamento da próxima cobrança por periodicidade
    Dado uma assinatura <periodicidade> iniciada em 15/01/2026
    Quando a primeira cobrança é aprovada
    Então a próxima cobrança é agendada para <data>

    Exemplos:
      | periodicidade | data       |
      | mensal        | 15/02/2026 |
      | semestral     | 15/07/2026 |
      | anual         | 15/01/2027 |

  Cenário: Assinatura iniciada no dia 31
    Dado uma assinatura mensal iniciada em 31/01/2026
    Então a próxima cobrança é agendada para 28/02/2026
    E a seguinte volta para 31/03/2026

  Cenário: Primeira cobrança recusada
    Dado um cartão sem saldo disponível
    Quando o cliente tenta assinar o plano
    Então a assinatura não é criada

  Cenário: Assinatura cancelada não é renovada
    Dado uma assinatura cancelada
    Quando o job de cobrança recorrente tenta renová-la
    Então a cobrança é rejeitada com status 422
