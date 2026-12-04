/**
 * Catálogo dos jobs agendados + syncs manuais.
 *
 * Existe por um motivo específico: a AUSÊNCIA de execução não gera log, então um
 * cron que morreu (deploy que derrubou o scheduler, EXTERNAL_SCHEDULER mal
 * configurado, container hibernado no Render) passa despercebido para sempre.
 * `maxSilenceHours` transforma esse silêncio em alarme — a sentinela compara o
 * último `JobRun` gravado com o teto de silêncio tolerado de cada job.
 *
 * `maxSilenceHours` NÃO é o intervalo do cron: é o intervalo + folga suficiente
 * para não alarmar por fim de semana, feriado ou uma execução perdida. Jobs de
 * dia útil ganham folga de fim de semana prolongado (80h cobre sex→seg + feriado).
 *
 * `severity` define o peso da falha/silêncio: 'CRITICAL' derruba o painel inteiro
 * (dado que o produto usa fica errado), 'WARN' sinaliza sem alarmar.
 *
 * `maxRuntimeMinutes` é a outra ponta, e responde à pergunta oposta: não "faz
 * quanto tempo não roda?", mas "faz quanto tempo ESTÁ rodando?". Job travado é
 * pior que job parado, porque a sentinela o lê como execução recente e fica
 * verde — foi o que aconteceu com 'daily-morning' em 13, 14 e 15/09/2026: três
 * execuções abertas para sempre numa chamada ao Yahoo sem teto, cada uma
 * segurando na memória tudo que carregou, num processo de 512 MB. Este teto é o
 * que transforma o travamento em falha: o watchdog derruba a execução presa e a
 * sentinela acusa a que ficou aberta.
 *
 * O número é o PIOR caso medido com folga larga, nunca a média — matar execução
 * legítima troca um defeito por outro. Ausente = DEFAULT_MAX_RUNTIME_MINUTES.
 */

/**
 * Teto padrão de duração. 15 minutos é folgado para o perfil real da grade (a
 * maioria das 21 rotinas fecha em menos de 30s); quem precisa de mais declara.
 */
export const DEFAULT_MAX_RUNTIME_MINUTES = 15;

export const JOB_CATALOG = {
    'macro-sync': {
        label: 'Macroeconomia (15 min)',
        maxSilenceHours: 2,
        severity: 'CRITICAL',
        maxRuntimeMinutes: 10, // pior caso medido em 30 dias: 208s
    },
    'quotes-sync': {
        label: 'Cotações em tempo real (15 min)',
        maxSilenceHours: 2,
        severity: 'CRITICAL',
        // Pior caso medido: 838s (13,9 min), num lote que desceu a cadeia de
        // fallback inteira. 20 min deixa esse caso passar e ainda corta o que
        // passar disso, que já não é lentidão — é travamento.
        maxRuntimeMinutes: 20,
    },
    'radar-alpha': {
        label: 'Radar Alpha (15 min)',
        maxSilenceHours: 3,
        severity: 'WARN',
    },
    'backtest-intraday': {
        label: 'Backtest intraday (30 min)',
        maxSilenceHours: 3,
        severity: 'WARN',
    },
    'daily-morning': {
        label: 'Rotina diária — manhã (09:00)',
        maxSilenceHours: 30,
        severity: 'CRITICAL',
        // Pior caso medido: 295s. 20 min é quatro vezes isso — e é justamente a
        // rotina que travou, porque é a única que encontra o cache de histórico
        // vencido (12h) e vai ao Yahoo buscar a série de todos os tickers.
        maxRuntimeMinutes: 20,
    },
    'daily-evening': {
        label: 'Rotina diária — pós-mercado (18:30)',
        maxSilenceHours: 30,
        severity: 'CRITICAL',
        // A mais longa da grade (596s no pior caso): carrega o timeSeriesWorker,
        // o research e os dois backtests no mesmo fôlego.
        maxRuntimeMinutes: 40,
        // Desligado in-app quando EXTERNAL_SCHEDULER=true (roda como Render Cron Job).
        heavy: true,
    },
    'weekly-autopublish': {
        label: 'Auto-publish semanal (seg 09:30)',
        maxSilenceHours: 192, // 8 dias
        severity: 'WARN',
        maxRuntimeMinutes: 20,
    },
    'monthly-anchor-publish': {
        label: 'Publicação da lista âncora Buy-and-Hold (dia 1, 07:30)',
        // 31 dias + 3 de folga. Um job MENSAL é o mais fácil de morrer sem que
        // ninguém note — o web service hiberna, o tick some, e a lista fica
        // parada até alguém reparar. Este teto é o que transforma o silêncio em
        // alarme. Não é heavy: ver o comentário do cron em schedulerService.js.
        maxSilenceHours: 816,
        severity: 'WARN',
    },
    'universe-candle-recovery': {
        label: 'Recuperação da ponta das séries do universo (horária, 07:45–21:45)',
        // Data de entrada no catálogo — ver a nota em 'wallet-candle-recovery'.
        since: '2026-09-10',
        // Mesmo vão noturno da irmã: 21:45 → 07:45 = 10h, com folga para uma
        // execução perdida sem alarmar de madrugada.
        maxSilenceHours: 14,
        // WARN: parada aqui deixa a série do universo um pregão curta até o run
        // das 18:30 seguinte — degrada SMA/RSI/beta, não produz número errado na
        // tela do usuário.
        severity: 'WARN',
    },
    'wallet-candle-recovery': {
        label: 'Recuperação do fechamento oficial (horária, 07:25–21:25)',
        // Data de entrada no catálogo. A sentinela conta a carência de "nunca
        // executado" a partir daqui — sem isso, todo job novo nasce em falha entre
        // o deploy e o primeiro tique dele.
        since: '2026-09-03',
        // Vão noturno: 21:25 → 07:25 do dia seguinte = 10h. 14h deixa folga para
        // uma execução perdida sem alarmar de madrugada.
        maxSilenceHours: 14,
        // WARN: o dano de uma parada aqui é o snapshot ficar marcado pelo preço
        // das 23:59 em vez do fechamento — degradação, não número errado na tela.
        severity: 'WARN',
    },
    'daily-snapshot': {
        label: 'Snapshot patrimonial (23:59)',
        maxSilenceHours: 30,
        severity: 'CRITICAL',
        // Caía no padrão de 15 min, mas o job percorre TODAS as carteiras e pode
        // reconstruir histórico de cada uma — cresce com a base de usuários, e o
        // watchdog o derrubaria sem nova chance no dia. Sem medição de produção
        // disponível nesta auditoria (22/11/2026): teto folgado, a recalibrar pelo
        // pior caso real dos JobRun.
        maxRuntimeMinutes: 60,
    },
    'snapshot-boot-recovery': {
        label: 'Recuperação de snapshots no boot',
        // Dispara só no boot: silêncio é o normal, presença não é cobrada.
        monitored: false,
        severity: 'WARN',
        // Mesmo trabalho do snapshot (backfill + reconciliação), mesmo teto.
        maxRuntimeMinutes: 60,
    },
    'subscriptions-check': {
        label: 'Verificação de assinaturas (03:00)',
        maxSilenceHours: 30,
        severity: 'WARN',
    },
    'dividends-sync': {
        label: 'Sync de proventos (04:00)',
        maxSilenceHours: 30,
        severity: 'WARN',
    },
    'holidays-sync': {
        label: 'Sync de feriados (anual)',
        monitored: false, // 1x/ano — silêncio é o estado normal
        severity: 'WARN',
    },
    'us-fundamentals': {
        label: 'Fundamentals S&P 500 (dias úteis 07:30)',
        maxSilenceHours: 80, // folga p/ fim de semana + feriado
        severity: 'WARN',
    },
    'fx-history': {
        label: 'Taxa USD/BRL histórica (19:45)',
        maxSilenceHours: 30,
        // CRITICAL: a série por data é o que converte posição dolarizada no
        // rebuild de histórico e no snapshot das 23:59. Parada, o resolver cai na
        // cotação de hoje para todo dia posterior ao último candle e a variação
        // cambial some da curva de patrimônio — e do TWRR/Sharpe que saem dela.
        severity: 'CRITICAL',
    },
    'assets-reactivation': {
        label: 'Reativação de ativos inativos (seg 05:00)',
        maxSilenceHours: 192,
        severity: 'WARN',
    },
    'storage-cleanup': {
        label: 'Limpeza de armazenamento (01:00)',
        maxSilenceHours: 30,
        severity: 'WARN',
    },
    'treasury-prices': {
        label: 'PU do Tesouro Direto (ter-sáb, 12:30–20:30)',
        // Roda de hora em hora até o pregão esperado entrar; depois disso cada
        // disparo é SKIPPED, que também conta como execução. Maior vão da grade:
        // sábado 20:30 → terça 12:30 = 64h (a segunda não tem rodada porque a
        // sexta já entrou no sábado). 80h segue com folga.
        maxSilenceHours: 80,
        severity: 'CRITICAL', // marca a mercado a renda fixa do snapshot das 23:59
        heavy: true,
    },
    'lgpd-retention': {
        label: 'Retenção LGPD (02:30)',
        maxSilenceHours: 30,
        severity: 'WARN',
        heavy: true,
    },
    'economic-index-monthly': {
        label: 'IPCA e IGP-M mensais do BCB (diária, 08:20)',
        since: '2026-12-04',
        // Diária e idempotente: o mês novo entra no dia em que o BCB publica.
        // Parada só atrasa a correção dos bens físicos (a tela marca defasado).
        maxSilenceHours: 50,
        severity: 'WARN',
        maxRuntimeMinutes: 5,
    },
    'data-health': {
        label: 'Sentinela de saúde dos dados (horária)',
        maxSilenceHours: 3,
        severity: 'WARN',
    },
    // Sync completo, seja qual for o gatilho (`npm run sync:prod`, botão do Admin
    // ou as rotinas diárias). Sem `maxSilenceHours`: o sync manual roda quando dá,
    // então silêncio aqui não é falha — a cobrança de periodicidade fica com
    // 'daily-morning'/'daily-evening'. Continua no painel com o último resultado,
    // que é o que interessa depois de rodar à mão.
    'full-sync': {
        label: 'Sync completo (manual + rotina)',
        monitored: false,
        severity: 'WARN',
    },
};


export const getJobLabel = (jobId) => JOB_CATALOG[jobId]?.label || jobId;

/** Teto de duração de UMA execução, em minutos (declarado no catálogo ou padrão). */
export const getJobMaxRuntimeMinutes = (jobId) => {
    const declared = JOB_CATALOG[jobId]?.maxRuntimeMinutes;
    return Number.isFinite(declared) && declared > 0 ? declared : DEFAULT_MAX_RUNTIME_MINUTES;
};

/** O mesmo teto na unidade do watchdog. */
export const getJobMaxRuntimeMs = (jobId) => getJobMaxRuntimeMinutes(jobId) * 60 * 1000;

