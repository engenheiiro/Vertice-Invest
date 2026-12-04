# Ideias de aprimoramento — auditoria geral (04/12/2026)

Leitura de `server/`, `client/`, `docs/PENDENCIAS.md`, `planejamento/BACKLOG.md`, `docs/medicoes.md`, do catálogo de
jobs e do último `sync-report.txt`. Nada foi alterado no código. O que já está no BACKLOG não foi repetido, a não ser
quando há fato novo.

Legenda: **Impacto** (A/M/B) · **Esforço** (A/M/B). Ordem dentro de cada seção = o que eu faria primeiro.

---

## 1. Produto — funcionalidades novas para o usuário

### 1.1 Patrimônio real (bens físicos) — Impacto A · Esforço M/A
O pedido do dono. Hoje `UserAsset.type` só aceita STOCK, FII, STOCK_US, CRYPTO, FIXED_INCOME, CASH e OURO.

Proposta:
- **Nova classe `REAL_ASSET`** com `subType`: `IMOVEL`, `VEICULO`, `TERRENO`, `OUTRO` (obra de arte, joia, empresa
  própria). Campos: nome livre ("Casa Jardins", "Corolla 2022"), valor de aquisição, data, valor atual, método de
  atualização.
- **Métodos de valorização** (o usuário escolhe; sempre com selo "Estimado"):
  - Manual (o usuário atualiza; mostra "atualizado há X dias").
  - Imóvel por índice: IGP-M, IPCA ou FipeZap (série mensal) a partir do custo.
  - Veículo pela **Tabela FIPE** (código FIPE; existe API pública gratuita) — mostra depreciação real.
  - Depreciação linear (% ao ano) para o que não tem índice.
- **Fora do que não pode misturar:** bem físico **não entra** em TWRR, Sharpe, beta, rebalanceamento IA nem no
  "Aporte Inteligente". Entra só no **Patrimônio Total** (novo KPI) e na alocação por classe. Senão a carteira
  "rende" IGP-M de uma casa e o retorno vira ficção (regra 13).
- **Renda e custo do bem:** aluguel recebido como provento (entra no fluxo de caixa), IPTU/IPVA/condomínio como
  despesa opcional → yield líquido do imóvel, comparável com um FII. Isso é um diferencial de produto: "sua casa
  alugada rende 4,1% a.a., o HGLG11 rende 8,9%".

### 1.2 Passivos / dívidas → Patrimônio Líquido — Impacto A · Esforço M
Complemento natural do 1.1: quem compra casa geralmente tem financiamento. Classe `LIABILITY` (financiamento
imobiliário, de veículo, consignado, cartão) com saldo devedor, taxa, sistema (SAC/Price) e parcelas. A tela mostra
**Ativos − Passivos = Patrimônio Líquido**, e a evolução do saldo devedor sai da tabela de amortização (cálculo puro,
testável). Bônus: "amortizar ou investir?" comparando a taxa da dívida com o CDI — ótimo conteúdo de Academy também.

### 1.3 Previdência privada e FGTS — Impacto M · Esforço M
PGBL/VGBL (cota do fundo via CVM — dado aberto diário) e FGTS (saldo manual + TR+3%). São patrimônio real do
brasileiro médio e hoje ficam de fora. Previdência pode reaproveitar a infraestrutura de cotas de fundo.

### 1.4 Alertas (preço, provento, sinal) com notificação push — Impacto A · Esforço M
Já há `Notification` e PWA, mas nenhum alerta de preço nem Web Push. Proposta:
- "Me avise quando PETR4 < R$ 30", "quando sair provento de algo que tenho", "quando um ativo meu cair para WAIT no
  ranking", "data-com amanhã".
- Web Push (VAPID, `web-push`) no PWA instalado + e-mail como alternativa.
- Avaliação no fim do `quotes-sync` (já tem as cotações na mão — custo quase zero).
- Feature de plano (ESSENTIAL: 3 alertas; PRO+: ilimitado) → alavanca de conversão.

### 1.5 Calendário de proventos — Impacto M · Esforço B
Os dados existem (`DividendEvent` com `paymentDate` + `paymentDateSource`). Uma visão mensal "quanto vou receber e
quando", separando **Agendado** (fonte) de **Previsto** (ex+15), respeitando a regra 11. Barato e muito usado em apps
concorrentes.

### 1.6 Projeção de renda passiva / "independência financeira" — Impacto M · Esforço B
Com DY médio da carteira + aporte mensal + taxa real, projetar quando a renda passiva cobre um valor-alvo. Encaixa nas
Metas (`InvestmentGoal`) que já existem.

### 1.7 Importação automática (Open Finance / CEI-B3) — Impacto A · Esforço A
O maior atrito de app de carteira é lançar operação. Já há parsers B3/Investidor10 por arquivo. Próximo passo: área do
investidor B3 (API de posições, exige credenciamento) ou um agregador Open Finance (Pluggy/Belvo, pago). Avaliar custo
x conversão antes; não é para agora, mas é o que mais retém usuário.

### 1.8 Comparar carteira com benchmarks e com o ranking — Impacto M · Esforço B
"Se você tivesse seguido o Brasil 10 desde a sua primeira compra, teria X%." Já existe `RecommendedPortfolioCurve` e a
série da carteira — é juntar as duas num gráfico. Forte argumento de venda do plano PRO.

### 1.9 Exportar Research em PDF (BACKLOG 7.10) e relatório mensal da carteira por e-mail
O PDF já tem infraestrutura (`pdf-lib`, IR). O resumo mensal por e-mail ("seu mês: +2,3%, R$ 412 em proventos, top 3")
é retenção barata.

---

## 2. Velocidade — sync, séries temporais, API

### 2.1 O gargalo é geografia, não código — Impacto A · Esforço M (já decidido)
Fatos: o Atlas está em `us-east-1` (Virgínia), a 131 ms desta máquina e 115 ms da VM; abrir conexão custa 9,5 s; em
30/10 a leitura do banco era 24m33s de 25m36s da etapa de séries. As otimizações de cabeçalho/assinatura derrubaram
séries de 4m49s para ~30–40s, e o último `sync:prod` (22/11) levou **2m34s**. O que sobra de lentidão é ida e volta ao
banco. A decisão de 03/12 (VM Oracle SP + **Atlas em São Paulo**) é a maior melhoria de velocidade disponível: cada
round-trip cai de ~115 ms para < 10 ms. **Prioridade 1 de infraestrutura.**

### 2.2 Rodar o `sync:prod` na VM, não no PC — Impacto A · Esforço B
Enquanto o banco estiver longe do PC, rodar o sync do PC paga a latência máxima. Depois da migração, um comando remoto
(`ssh vm "cd vertice && npm run sync:prod"` ou um botão no Admin que dispara na VM) faz o sync rodar a < 10 ms do banco.
Também tira do PC o risco de `.env` de produção (ver 4.1).

### 2.3 Paralelismo e lote no banco — Impacto M · Esforço B/M
- `TIME_SERIES_ASSET_CONCURRENCY = 5` e lote de 20 foram calibrados com 115–130 ms de latência. Com o banco em SP,
  medir de novo: provavelmente dá para subir (o limite passa a ser o Yahoo, não o Mongo).
- Onde ainda houver `updateOne` em laço, trocar por `bulkWrite` (`ordered: false`). Vale uma varredura por
  `for (... ) await X.updateOne` nos serviços de sync.
- Medir cada etapa no `sync-report` com contagem de round-trips ao Mongo (um contador no `mongoose.set('debug')` em
  modo sync) — mostra onde ainda há N+1.

### 2.4 Cache de leitura quente na API — Impacto M · Esforço B
`/research/latest`, `/research/macro`, `/market/landing` são iguais para todos os usuários do mesmo plano e mudam só
quando um job roda. Um cache em memória com invalidação no fim do job (ou `ETag` + `Cache-Control: private,
max-age=60`) corta latência para o usuário e carga do Atlas. Com a Cloudflare na frente, a landing pública pode ter
cache de borda.

### 2.5 Projeção nas rotas de leitura — Impacto M · Esforço B
Garantir `.lean()` + `.select()` em todas as leituras de rota (a mesma disciplina que já foi aplicada no worker de
séries). `MarketAnalysis.content.fullAuditLog[]` é grande: só deveria sair na rota que mostra auditoria.

---

## 3. Front — responsividade, velocidade percebida, visual

### 3.1 Virtualização de listas longas — Impacto M · Esforço B
Não há `react-window`/`@tanstack/react-virtual` no projeto. Ranking completo, lista de ativos da carteira grande,
DiscardLog no Admin e histórico de transações desenham tudo. `@tanstack/react-virtual` (mesma família do React Query,
~5 KB) resolve.

### 3.2 Divisão do bundle — Impacto M · Esforço B
Já há 24 rotas com `lazy()`, mas não há `manualChunks` no `vite.config.ts`. Separar `recharts` (pesado, só usado após
login) e o código do Admin num chunk próprio reduz o JS da landing/login. Meta: medir com `vite-bundle-visualizer` e
travar na catraca (`bundleGzipKB` hoje 710 KB — alto para uma landing).

### 3.3 Skeletons e prefetch de rota — Impacto M · Esforço B
- Skeleton com o formato final (KPIs, gráfico, lista) em vez de spinner nas telas principais — reduz a sensação de
  lentidão mesmo sem ganho real.
- `queryClient.prefetchQuery` ao passar o mouse/tocar nos itens do menu (Carteira, Pesquisa, Dashboard).
- Placeholder com os dados anteriores (`placeholderData: keepPreviousData`) ao trocar filtro/classe no Research.

### 3.4 Tabelas no celular — Impacto M · Esforço M
Há 18 `<table>` e 26 `overflow-x-auto`: no celular a solução é rolar de lado. Para Carteira, Ranking e Proventos,
trocar por **cards empilhados abaixo de `md`** (ticker + valor + variação na primeira linha, o resto ao tocar).
Rolar tabela no celular é a principal queixa de usabilidade em apps financeiros.

### 3.5 Gestos e PWA — Impacto B/M · Esforço B
Pull-to-refresh na Carteira/Dashboard, `inputmode="decimal"` em todos os campos de valor (teclado numérico com
vírgula), área de toque ≥ 44 px no `BottomNav`, `safe-area-inset-bottom` no iPhone. Conferir modo offline do PWA:
mostrar o último patrimônio em cache com "atualizado às HH:MM" em vez de tela de erro.

### 3.6 Visual
- **Treemap/heatmap da carteira** (tamanho = peso, cor = variação do dia) — leitura instantânea, muito pedido.
- **Gráfico de patrimônio com eventos**: marcadores de aporte, provento e venda sobre a curva.
- **Painel "Patrimônio Total"** (com 1.1/1.2): rosca Investimentos × Imóveis × Veículos × Dívidas.
- **Micro-interações**: contagem animada dos KPIs ao carregar (CSS, sem lib — regra do projeto), cor piscando ao mudar
  cotação.
- **Modo compacto** (densidade) para quem tem muitos ativos.
- Revisar `imgSemSrcset` (23) — logos de ativo com `srcSet`/`loading="lazy"`/dimensões fixas evitam salto de layout.

---

## 4. Segurança e processo

### 4.1 Banco de desenvolvimento separado — Impacto A · Esforço M
O ponto mais perigoso do projeto: o `.env` local aponta para **produção**, e o próprio CLAUDE.md precisa de três
regras para conter isso (`DISABLE_SCHEDULER`, "nenhum script que escreve roda sem aprovação", "dev e prod
compartilham o mesmo cluster"). Proposta: um cluster M0 grátis de **dev/staging** com cópia anonimizada de prod
(`mongodump` + script que troca e-mail/CPF/nome), e o `.env` local apontando para ele. Prod só via VM. Elimina uma
classe inteira de acidente e libera testar migração de verdade.

### 4.2 Rate limit em memória — Impacto M · Esforço B
O `express-rate-limit` está sem store externo: cada reinício zera os contadores, e com mais de uma instância o limite
multiplica. Para uma instância só (VM) está aceitável; se um dia houver duas, usar `rate-limit-mongo` (o Mongo já
existe). Com Cloudflare na frente, somar uma regra de rate limit de borda no `/api/auth/*`.

### 4.3 Cloudflare na frente (da decisão de 03/12) — Impacto A · Esforço B
WAF gerenciado, bloqueio de bots no login/registro, Turnstile (captcha invisível) no registro e no "esqueci a senha"
— hoje o único freio é o `authLimiter` por IP.

### 4.4 Backup e restauração testados (BACKLOG 8.6/8.7) — Impacto A · Esforço B
O M0 do Atlas **não tem backup automático**. Um cron na VM com `mongodump` diário → armazenamento externo (Oracle
Object Storage tem cota grátis) e um teste de restauração mensal. Para dado financeiro de usuário, é o item de maior
risco que ainda está aberto.

### 4.5 Outros
- Alertas outbound (BACKLOG 9.5/9.9): job FAILED, circuito aberto ou sentinela CRITICAL → e-mail/Telegram para o
  dono. Hoje o painel mostra, mas alguém tem de estar olhando.
- Uptime externo (BACKLOG 9.2) — UptimeRobot grátis, 10 min de trabalho.
- Política de senhas vazadas: checar senha nova contra o Have I Been Pwned (k-anonymity, não envia a senha).
- Lista de sessões ativas no Perfil ("desconectar outros dispositivos") — os `RefreshToken` já estão no banco.

---

## 5. Regras e qualidade de dado

- **Fechar as "estranhezas congeladas"** de `PENDENCIAS.md`: são bugs conhecidos com caracterização pronta. As que
  tocam valor na tela primeiro: NaN de um ativo propagando ao total da carteira (`computeWalletKpis`/`buildDayMovers`),
  `dy: 0` com `dyKnown: true` sem fonte (`resolveBrEtfDy`, fere a regra 13), `quoteSummary` undefined derrubando o
  sync US inteiro, mês de grupo do PerformanceChart por `getUTCMonth`.
- **Aceite dos fundamentos:** o último sync aceitou STOCK 324/998 e FII 301/576. É filtro intencional (liquidez), mas
  vale um painel "por que ficou de fora" agregando o `DiscardLog` por motivo, para separar filtro de falha de fonte.
- **RSI de Wilder (F11)** antes de MACD/estocástico (7.1): a base tem de bater com o mercado antes de crescer.
- **Lotes FIFO (F13)**: colapsar lotes distorce IR — com relatório de IR em produção, este sobe de prioridade.

---

## 6. Melhorias de processo

- **Sync com relatório no Admin**: o `sync-report.txt` é ótimo, mas só existe no PC. Gravar o resumo no `JobRun` e
  mostrar no Admin (etapas + pontos de atenção) — combina com 2.2.
- **Staging na VM** (`staging.` atrás da Cloudflare) usando o banco de 4.1 — push na `main` deixa de ser o primeiro
  lugar onde a mudança roda de verdade.
- **Lighthouse fora do portão**: como a `main` recebe push direto, o workflow de PR nunca roda. Rodar o Lighthouse CI
  agendado (semanal) contra produção e gravar em `medicoes.md`.

---

## Sugestão de ordem

1. Migração de infraestrutura já decidida (VM + Atlas SP) **com** backup (4.4) e banco de dev separado (4.1).
2. Patrimônio real + passivos (1.1, 1.2) — o pedido de produto, e muda o posicionamento ("seu patrimônio inteiro").
3. Alertas com push (1.4) e calendário de proventos (1.5) — retenção e conversão, com dado que já existe.
4. Front no celular: cards no lugar de tabela, virtualização, bundle (3.1–3.4).
5. Estranhezas congeladas que mexem em valor (seção 5).
