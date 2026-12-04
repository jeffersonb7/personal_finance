export interface MetricHelpEntry {
  title: string;
  description: string;
  formula: string;
  scope: string;
}

export type MetricHelpKey =
  | 'netWorth'
  | 'safeToSpend'
  | 'monthCashFlow'
  | 'runwayDays'
  | 'shortTermProjection30d'
  | 'upcomingCommitments'
  | 'monthlyExpensesByCategory'
  | 'estimatedMonthlyYield'
  | 'cardCommittedLimit'
  | 'cardFutureBills'
  | 'rule503020'
  | 'budgetEnvelope'
  | 'recurringRulesImpact'
  | 'goalProgress'
  | 'projectionShortTerm'
  | 'projectionLongTerm'
  | 'scenarioDelta'
  | 'safetyThreshold'
  | 'filteredTotals'
  | 'installmentsRemaining'
  | 'cardSpendingTimeline';

export const METRIC_HELP: Record<MetricHelpKey, MetricHelpEntry> = {
  netWorth: {
    title: 'Patrimônio líquido',
    description:
      'Retrato consolidado da sua posição patrimonial somando todos os ativos e descontando dívidas.',
    formula: 'Total de ativos (contas + reservas + investimentos) − Passivos',
    scope:
      'Entram contas correntes, poupança/reserva, investimentos, dinheiro e benefícios, subtraindo contas de passivo. Não entram limites de cartão nem faturas futuras.',
  },
  safeToSpend: {
    title: 'Livre para gastar',
    description:
      'Parcela do caixa disponível que pode ser usada hoje sem comprometer compromissos imediatos nem sua margem de segurança.',
    formula: 'max(0, Caixa líquido − Compromissos fixos em 15 dias − 50% da reserva mínima)',
    scope:
      'Entram contas marcadas em liquidez menos recorrências, pendentes e faturas dos próximos 15 dias e metade da reserva mínima. Não entram investimentos ilíquidos nem média variável.',
  },
  monthCashFlow: {
    title: 'Fluxo do mês',
    description:
      'Resultado líquido entre tudo o que entrou e saiu no mês atual, acompanhado da taxa de poupança.',
    formula: 'Receitas do mês − Despesas do mês (Poupança = Fluxo ÷ Receitas)',
    scope:
      'Entram receitas do mês atual e despesas do mês (compras no cartão contam pelo mês da fatura). Não entram saldos acumulados de meses anteriores.',
  },
  runwayDays: {
    title: 'Autonomia (Runway)',
    description:
      'Estimativa de quantos dias suas reservas de acesso rápido sustentariam seu padrão médio de gastos sem novas receitas.',
    formula: 'Caixa acessível ÷ (Recorrentes mensais ÷ 30 + Média diária variável)',
    scope:
      'Entram conta corrente, poupança/reserva e dinheiro, divididos pelo gasto diário estimado (piso de R$ 50/dia, com média variável dos últimos 60 dias). Não entram investimentos, VA/VR nem passivos.',
  },
  shortTermProjection30d: {
    title: 'Saldo líquido projetado (30 dias)',
    description:
      'Simulação diária da evolução do seu caixa disponível nos próximos 30 dias em comparação com a reserva mínima.',
    formula: 'Saldo líquido atual + Entradas previstas − Saídas previstas (dia a dia)',
    scope:
      'Entram contas em liquidez, lançamentos pendentes em conta, recorrências ativas, faturas no dia de vencimento e média diária variável (últimos 60 dias). Não entra patrimônio investido.',
  },
  upcomingCommitments: {
    title: 'Próximos compromissos',
    description:
      'Agenda resumida dos próximos eventos financeiros previstos na janela de 30 dias.',
    formula: 'Próximos 6 eventos: pendentes + recorrências + faturas de cartão',
    scope:
      'Entram compromissos agendados, regras recorrentes ativas e vencimentos de faturas. Não entra a estimativa diária de gastos variáveis.',
  },
  monthlyExpensesByCategory: {
    title: 'Despesas do mês por categoria',
    description:
      'Distribuição das despesas do mês atual ordenadas pelo maior peso no total gasto.',
    formula: 'Participação (%) = Gasto da categoria ÷ Total de despesas do mês × 100',
    scope:
      'Entram apenas despesas do mês atual (lançamentos de cartão usam o mês de fatura). Não entram receitas nem transferências.',
  },
  estimatedMonthlyYield: {
    title: 'Rendimento estimado mensal',
    description:
      'Estimativa de rendimento bruto mensal baseada na taxa anual configurada em cada conta remunerada.',
    formula: 'Saldo × ((1 + Taxa anual ÷ 100)^(1/12) − 1)',
    scope:
      'Entram contas com saldo positivo e taxa (% a.a.) maior que zero. Não desconta IR/IOF e exclui passivos e cartões benefício (VA/VR).',
  },
  cardCommittedLimit: {
    title: 'Limite comprometido e disponível',
    description:
      'Quanto do limite total do cartão está ocupado por compras atuais e parcelas futuras.',
    formula: 'Disponível = max(0, Limite total − Soma das faturas atual e futuras)',
    scope:
      'Entram todas as despesas do cartão com mês de fatura igual ou posterior ao mês atual. Não entram faturas já encerradas de meses anteriores.',
  },
  cardFutureBills: {
    title: 'Projeção de faturas',
    description:
      'Visão antecipada do total já comprometido desde a fatura atual até o último mês com lançamentos neste cartão.',
    formula: 'Soma das despesas e parcelas alocadas em cada mês de cobrança',
    scope:
      'Entram compras à vista e parcelas já registradas conforme o mês de fatura. Não estima novas compras futuras ainda não lançadas.',
  },
  rule503020: {
    title: 'Regra 50 / 30 / 20',
    description:
      'Referência de equilíbrio da renda mensal entre gastos essenciais, estilo de vida e poupança/metas.',
    formula: 'Percentual do grupo = Total do grupo ÷ Receita do mês × 100',
    scope:
      'Entram receitas e despesas do mês selecionado (cartão pelo mês da fatura). Poupança considera o maior valor entre categorias de poupança e a sobra (Receita − Essenciais − Estilo de vida).',
  },
  budgetEnvelope: {
    title: 'Teto mensal da categoria',
    description:
      'Acompanhamento do quanto já foi consumido do limite mensal definido para esta categoria.',
    formula: 'Consumo (%) = Gasto no mês selecionado ÷ Teto mensal × 100',
    scope:
      'Entram despesas da categoria no mês selecionado (no cartão, conta pelo mês da fatura). Exibe alerta a partir de 80% e aviso de estouro acima de 100%.',
  },
  recurringRulesImpact: {
    title: 'Recorrências e lançamentos do mês',
    description:
      'Contas fixas e receitas recorrentes usadas tanto nas projeções quanto para gerar lançamentos mensais no extrato.',
    formula: 'Pendentes no mês = Regras ativas ainda não lançadas no mês selecionado',
    scope:
      'Apenas regras ativas entram nas projeções de caixa e no cálculo de autonomia. Regras pausadas permanecem salvas, mas não impactam os cálculos.',
  },
  goalProgress: {
    title: 'Progresso e prazo estimado da meta',
    description:
      'Evolução acumulada em relação ao objetivo e estimativa de quantos meses faltam no ritmo atual de aporte.',
    formula: 'Meses restantes = ⌈(Objetivo − Acumulado) ÷ Aporte mensal⌉',
    scope:
      'Considera apenas o valor acumulado informado e o aporte mensal linear da meta. Não inclui rendimento composto automático sobre o saldo.',
  },
  projectionShortTerm: {
    title: 'Evolução do saldo diário (curto prazo)',
    description:
      'Compara seu saldo projetado base com o cenário simulado dia a dia no horizonte escolhido.',
    formula: 'Saldo diário = Saldo anterior + Entradas do dia − Saídas do dia',
    scope:
      'Entram contas em liquidez, pendentes, recorrências, faturas no vencimento e média diária variável. O cenário aplica ajustes de renda, corte variável, aportes extras e evento único sem alterar dados reais.',
  },
  projectionLongTerm: {
    title: 'Evolução do patrimônio líquido (longo prazo)',
    description:
      'Projeta o crescimento combinado de caixa e investimentos ao longo dos meses, descontando passivos.',
    formula: 'Patrimônio = Caixa projetado + Investimentos compostos − Passivos',
    scope:
      'Entram receitas e despesas recorrentes/variáveis ajustadas pela inflação estimada (4,5% a.a.), parcelas de cartão já lançadas e juros compostos (10% a.a. na base vs. taxa simulada). Passivos permanecem constantes.',
  },
  scenarioDelta: {
    title: 'Diferença do cenário vs. base',
    description:
      'Impacto líquido acumulado ao final do período causado exclusivamente pelas hipóteses simuladas.',
    formula: 'Valor final simulado − Valor final da trajetória base',
    scope:
      'Mede apenas a variação entre os dois cenários no último ponto do horizonte selecionado, sem alterar seus saldos ou lançamentos reais.',
  },
  safetyThreshold: {
    title: 'Reserva mínima de alerta',
    description:
      'Piso de segurança definido por você para monitorar riscos de liquidez no curto prazo.',
    formula: 'Alerta quando o menor saldo projetado < Reserva mínima',
    scope:
      'Define a linha tracejada nos gráficos de curto prazo, ativa o alerta no topo do painel e reserva 50% deste valor no indicador Livre para gastar.',
  },
  filteredTotals: {
    title: 'Totais do filtro no extrato',
    description:
      'Resumo instantâneo dos lançamentos que correspondem aos filtros aplicados atualmente.',
    formula: 'Saldo do filtro = Entradas filtradas − Saídas filtradas',
    scope:
      'Entram somente os lançamentos visíveis na tabela (efetivados e pendentes) segundo busca, conta/cartão, mês, categoria e tipo. O destaque de cartão alimentação isola saídas pagas com VA/VR.',
  },
  installmentsRemaining: {
    title: 'Saldo restante em parcelamentos',
    description:
      'Total ainda em aberto somando todas as parcelas pendentes dos parcelamentos listados no agrupador.',
    formula: 'Saldo restante = Soma das parcelas com status Pendente em cada grupo',
    scope:
      'Agrupa lançamentos pelo mesmo installmentGroupId. Parcelas marcadas como Efetivado entram como pagas; o compromisso mensal soma o valor da parcela de cada grupo ainda em andamento.',
  },
  cardSpendingTimeline: {
    title: 'Gastos em cartões na linha do tempo',
    description:
      'Evolução mensal dos gastos consolidados em cartões de crédito, com cada cartão empilhado em um bloco colorido dentro da coluna do mês.',
    formula: 'Coluna do mês = Σ (Compras à vista + Parcelas + Recorrências ativas por cartão)',
    scope:
      'Os valores seguem o mês de vencimento da fatura (ciclo de fechamento e vencimento de cada cartão). Meses anteriores exibem faturas registradas; mês atual e meses futuros somam parcelas já lançadas e assinaturas recorrentes ativas vinculadas ao cartão sem duplicar lançamentos já materializados.',
  },
};
