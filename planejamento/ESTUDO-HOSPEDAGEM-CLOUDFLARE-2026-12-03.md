# Estudo de viabilidade: tirar o Vértice do Render (03/12/2026)

Pergunta: dá para levar o Vértice para a Cloudflare, gastar menos e não perder nada?
Resposta curta: **para a Cloudflare como servidor, não compensa. Para o modelo do Rukko (VM própria com a Cloudflare
na frente), compensa, com uma condição: a latência até o MongoDB Atlas.** O detalhe está abaixo.

Fontes: preços e limites lidos nas páginas oficiais em 03/12/2026 (links na seção 8). Código: leitura de `server/` neste
dia. Medição de rede: feita desta máquina em 03/12/2026.

> **Decisão do dono (03/12/2026): opção C — VM Oracle + Cloudflare na frente + Atlas em São Paulo.**
> Medições que fecharam a conta: fatura do Render R$ 46/mês; o Render roda em GCP **Oregon** e o Atlas em AWS
> **Virgínia** (`us-east-1`), ~65 ms entre eles; da VM em São Paulo o Atlas atual fica a 115 ms. A VM já é a cota
> grátis inteira (2 OCPU, 12 GB) e usa 0,8 GB. Banco: 347 MB (140 MB comprimidos), M0, ~27 GB/mês de saída do Atlas.
> Todas as fontes externas respondem da VM — inclusive o Fundamentus, que bloqueia o Render.
> Roteiro de execução: `docs/HOSPEDAGEM-ORACLE.md`.

---

## 1. Correção de premissa: o Rukko não roda "dentro" da Cloudflare

O Rukko (`D:\Github\Chess`) roda numa **VM da Oracle em São Paulo** (Ubuntu 24.04 ARM, Always Free), com Caddy e
systemd (`deploy/rukko.service`, `deploy/instalar.sh`). A Cloudflare fica só **na frente**: DNS, proxy, CDN, WAF e
firewall que só aceita as faixas da Cloudflare (`deploy/so-cloudflare.sh`). A memória e a CPU "de sobra" que você vê lá
são da Oracle, não da Cloudflare.

Isso importa porque a Cloudflare como plataforma de servidor tem **menos** memória que o Render, não mais:

| Produto Cloudflare | Memória | CPU | Serve para o Vértice? |
|---|---|---|---|
| Workers | **128 MB por isolate** | até 5 min de CPU por requisição; cron até 15 min | Não, sem reescrever (seção 3) |
| Containers `basic` | 1 GiB | **1/4 vCPU** (menos que o Starter do Render, 0,5) | Sim, mas sem garantia de ficar ligado |
| Containers `standard-1` | 4 GiB | 1/2 vCPU | Sim, e custa mais que o Render |

---

## 2. Como o Vértice roda hoje (o que precisa caber no destino)

- **Um processo Node de vida longa**: Express + **21 crons in-process** (node-cron), rotinas de boot, lease de job no
  Mongo (`utils/jobLease.js`), watchdog, desligamento gracioso.
- **Memória**: heap ~117 MB em uso, RSS 330–400 MB, instância de 512 MB, `--max-old-space-size=300`.
- **Jobs longos**: `daily-evening` até 40 min de teto (pior caso medido 596 s), `quotes-sync` 838 s, `daily-snapshot` e
  `snapshot-boot-recovery` com teto de 60 min. Downloads inteiros em memória: CSV do Tesouro (~14,6 MB, 86–148 s) e
  arquivo diário da B3 (~8,5 MB).
- **Pool TCP com o Atlas** (`minPoolSize` 5), porque abrir conexão custa 9,5 s no melhor caso (`config/db.js:97`).
- **SMTP** por TCP 587 (nodemailer), **winston** gravando arquivo, **rate limit em memória** (express-rate-limit sem
  store externo), caches em `Map` de módulo (`userCache`, carência do refresh token, anti-replay do webhook do
  Mercado Pago).
- **SPA** estática do Vite (~16 MB, 214 arquivos) servida pelo próprio Express, com hashes de CSP calculados a partir
  do `client/dist` no boot e `sitemap.xml` dinâmico.
- **Scraping sensível a IP**: o Fundamentus bloqueia o IP do Render (403, `fundamentusService.js:16`); o Yahoo limita
  IP de datacenter no endpoint de crumb (`externalMarketService.js:16-21`).
- **Banco**: MongoDB Atlas. Latência medida daqui (Brasil) até o cluster: **~131 ms por ida e volta TCP**, o que indica
  cluster nos **EUA**, não em São Paulo (lá seria < 30 ms). A região exata e o tier precisam ser confirmados no
  painel do Atlas.

---

## 3. As quatro opções

### A. Cloudflare Workers (serverless puro) — **inviável sem reescrita**

| Bloqueio | Por quê |
|---|---|
| 128 MB por isolate | O processo usa 330–400 MB; o CSV do Tesouro sozinho tem 14,6 MB em string, mais o parse |
| Sem processo de vida longa | Os 21 crons, o boot, o lease com heartbeat e o shutdown gracioso deixam de existir |
| Cron: 15 min de relógio, 5 min de CPU | `daily-evening`, `quotes-sync` e o snapshot passam disso; teriam de virar Workflows em passos |
| Mongo sem pool | O driver funciona (tutorial oficial), mas cada requisição abre TCP+TLS — e aqui isso custa 9,5 s — ou exige um Durable Object segurando a conexão. Mongoose não é coberto pelo tutorial |
| Estado em memória | Rate limit, cache de plano, carência de refresh e anti-replay do webhook precisariam ir para KV/Durable Objects (o anti-replay é segurança de pagamento) |
| winston em arquivo, SMTP, `os`/`process` | Precisam de troca |

Seria reescrever boa parte de ~56 mil linhas de servidor. Meses de trabalho, risco alto em pagamento e carteira, para
economizar poucos dólares. **Não recomendado.**

### B. Cloudflare Containers — **funciona, mas não economiza e é menos estável**

Roda o servidor como está, dentro de um Docker. Problemas:

- **Não é feito para ficar ligado.** O container dorme ~10 min depois da última requisição e "a Cloudflare não garante
  que uma instância rode por um período definido" — os hosts reiniciam em cadência irregular. Os crons in-process
  pararam junto; seria preciso manter vivo com alarme de Durable Object ou Cron Trigger. Um job de 40–60 min pode ser
  cortado no meio (o `closeOrphanRuns` limpa, mas o dado do dia fica para depois).
- **Disco efêmero**: os logs do winston somem a cada reinício.
- **IP de saída não documentado como fixo**: o Atlas teria de aceitar `0.0.0.0/0`.
- **Local de execução escolhido pela Cloudflare**: sem garantia de ficar perto do Atlas.
- **Custo**: `basic` (1 GiB, 1/4 vCPU) ≈ **US$ 13–25/mês** com o Workers Paid; `standard-1` (4 GiB) ≈ **US$ 35–58**.
  Memória é cobrada pelo provisionado, 24 h por dia.

Em preço, empata com o Render (US$ 7 por 512 MB, US$ 25 por 2 GB) e entrega menos CPU e menos garantia.
**Não recomendado.**

### C. VM Oracle (o modelo do Rukko) com a Cloudflare na frente — **recomendado, com uma condição**

O Always Free da Oracle dá **2 OCPU ARM + 12 GB de RAM** ligados 24 h, 200 GB de disco e **10 TB de saída por mês**.
O Rukko usa de 50 a 200 MB (limitado a 2 GB pelo systemd). O Vértice caberia na mesma máquina — ou numa segunda VM de
1 OCPU/6 GB, se a primeira já usa a cota inteira — **sem custo adicional**.

Ganhos:
- **Custo de servidor: US$ 0** (proxy da Cloudflare no plano Free também é US$ 0, sem cobrança de banda).
- **Mais folga**: dá para subir o heap de 300 MB para 1–2 GB e acabar com a família de problemas de memória que hoje
  ocupa uma página inteira do `CLAUDE.md`.
- **Processo contínuo**: os 21 crons, o lease e o watchdog funcionam como hoje, sem hibernar.
- **Já existe o caminho pronto**: `instalar.sh`, `enviar.ps1` (publica e volta à versão anterior se a nova não
  responder), systemd endurecido, Caddy, firewall só-Cloudflare. É reaproveitar, não inventar.
- **IP brasileiro**: há chance de o Fundamentus voltar a responder (hoje o IP do Render leva 403). A testar.

A condição — **latência até o Atlas**:
- O cluster está nos EUA (~131 ms medidos daqui). Hoje o Render provavelmente roda na mesma região, a poucos ms.
  Com o servidor em São Paulo e o banco nos EUA, **cada consulta ganha ~120 ms**. Uma tela que faz 10 consultas em
  sequência fica 1,2 s mais lenta; o `timeSeriesWorker`, que já é limitado por leitura do Atlas, piora.
- **Saída**: mover o Atlas para **São Paulo (AWS sa-east-1)** junto. Aí usuário, servidor e banco ficam no mesmo
  lugar — melhor que hoje, porque o usuário brasileiro deixa de cruzar o continente. Mudar de região no Atlas é
  criar cluster novo e migrar (`mongodump`/`mongorestore` ou Live Migration), com janela curta de escrita parada.
- Sem mover o Atlas, a opção C **não** é recomendada.

Riscos e como cobrir:

| Risco | Cobertura |
|---|---|
| Oracle recuperar VM ociosa (CPU, rede e memória abaixo de 20% em 7 dias) | Conta Pay As You Go com alerta de orçamento de R$ 1 (já está no plano do Rukko); o Vértice com crons a cada 15 min dificilmente fica "ocioso" |
| Uma máquina só para dois produtos | `MemoryMax`/`CPUQuota` por serviço no systemd: um job pesado do Vértice não derruba o Rukko |
| Você vira o operador (SO, atualizações, certificado) | `unattended-upgrades`, Caddy renova certificado sozinho, UptimeRobot no `/api/health` |
| Sem "push na main = deploy" | Workflow do GitHub Actions que roda o `check` e publica por SSH, ou o `enviar.ps1` adaptado |
| Falta de capacidade ARM em São Paulo (1 zona só) | Se a VM já existe, não se aplica; para VM nova, pode exigir tentar de novo |

### D. Ficar no Render e cortar a conta — **fazer de qualquer jeito, já**

Sem migrar nada:
1. **Cloudflare na frente do Render** (proxy grátis, como no Rukko) com cache de borda para `/assets/*`: a maior parte
   da banda sai da Cloudflare, e a banda do Render cobra **US$ 0,15/GB** acima de 5 GB (Hobby) ou 25 GB (Pro).
2. **Plano do workspace**: desde 23/04/2026 o Render cobra workspace fixo — Hobby US$ 0, Pro US$ 25. Quem estava no
   Professional antigo foi migrado sozinho para o Pro em 01/08. Sendo uma pessoa só, o Hobby pode bastar.
3. **Tamanho da instância**: conferir se a fatura é de 512 MB (US$ 7) ou 2 GB (US$ 25).
4. **Cron Jobs do Render**: cada serviço de cron cobra no mínimo US$ 1/mês. Se o `EXTERNAL_SCHEDULER` estiver ligado,
   são até 3.

---

## 4. Custo mensal comparado (USD)

| Cenário | Servidor | Workspace / plano | Total estimado | Observação |
|---|---|---|---|---|
| Render 512 MB, Hobby | 7 | 0 | **7** + banda acima de 5 GB | |
| Render 512 MB, Pro | 7 | 25 | **32** + banda acima de 25 GB | provável se veio do Professional |
| Render 2 GB, Pro | 25 | 25 | **50** + banda | |
| Render 4 GB, Pro | 85 | 25 | **110** + banda | |
| A. Workers | — | 5 | **5–8** | exige reescrita, não cabe nos jobs |
| B. Container `basic` 1 GiB | 8–20 | 5 | **13–25** | 1/4 vCPU, sem garantia de ficar ligado |
| B. Container `standard-1` 4 GiB | 30–53 | 5 | **35–58** | |
| **C. VM Oracle + Cloudflare** | 0 | 0 | **0** | + Atlas em São Paulo (abaixo) |

Banco (vale para qualquer cenário): Atlas **M0** e **Flex** não cobram transferência; Flex vai de ~US$ 8 a no máximo
US$ 30/mês. Do **M10** para cima (US$ ~57/mês) a transferência para fora da AWS custa US$ 0,09–0,16/GB — então, se o
cluster for dedicado, tirar o servidor da AWS **cria** um custo de saída que hoje é quase zero. Confirmar o tier antes.

---

## 5. Recomendação

1. **Agora (1 hora, sem risco):** opção D — Cloudflare na frente do Render e revisão de workspace/instância/banda pela
   fatura. Pode resolver a maior parte do "caro" sem tocar no código.
2. **Depois, se ainda valer:** opção C completa — Atlas para São Paulo e servidor na VM da Oracle, com o Render ligado
   em paralelo até a virada do DNS.
3. **Descartar:** Workers (reescrita) e Containers (mesmo preço, menos garantia).

---

## 6. Plano da opção C (se aprovada)

Fase 0 — medir antes de decidir (só leitura):
- No painel do Atlas: região e tier do cluster, tamanho dos dados, transferência dos últimos 30 dias.
- Na VM do Rukko: `free -m`, `nproc`, `df -h`, forma da máquina (quanto da cota A1 já está em uso).
- Da VM: `curl` no Fundamentus, Yahoo (crumb), B3, Tesouro, BCB e Brapi — o que bloqueia IP brasileiro de datacenter.
- Da VM: latência TCP até o Atlas atual (deve dar ~120 ms) e até um cluster de teste em sa-east-1.

Fase 1 — banco:
- Cluster novo no Atlas em São Paulo, mesmo tier; migração com escrita pausada; trocar `MONGO_URI` no Render e
  medir uma semana (o Render passa a sentir a latência, o que antecipa o ganho/perda real).
- **Escrita em produção: só com sua aprovação, como manda o `CLAUDE.md`.**

Fase 2 — servidor na VM, em paralelo:
- Usuário e serviço `vertice` no systemd, `MemoryMax` ~2 GB, Node 22, Caddy com novo host.
- Ajustes de código pequenos e testados:
  - `--max-old-space-size` e `MEMORY_LIMIT_MB` coerentes com o novo teto (o par descrito no `CLAUDE.md`);
  - `RENDER_EXTERNAL_URL` → variável genérica de URL pública (CORS, `utils/corsOrigins.js:76`);
  - `RENDER_GIT_COMMIT` → commit gravado pelo script de publicação (`aiResearchService.js:715`);
  - `trust proxy` conferido para a cadeia Cloudflare → Caddy → Node (os rate limits por IP dependem disso);
  - `MALLOC_ARENA_MAX=2` no `EnvironmentFile` do systemd (lugar certo, antes do processo nascer).
- Subir com `DISABLE_SCHEDULER=true` e testar as rotas; o lease dos jobs no Mongo já impede execução dupla quando
  os dois lados estiverem com scheduler.
- Regra WAF "skip" para `/api/webhooks/mercadopago` na Cloudflare (o Rukko fez o mesmo para o Stripe).

Fase 3 — virada:
- DNS para a Cloudflare apontando à VM; Render fica ligado 7 dias como volta rápida.
- Conferir: sentinela (`data-health`) verde, todos os `JobRun` de 24 h, webhook de pagamento, e-mail, snapshot das
  23:59, Sentry por versão.
- Desligar o Render.

---

## 7. O que ainda não sei (e muda a conta)

- **Quanto a fatura do Render cobra hoje, linha por linha** (instância, workspace, banda, cron jobs). Sem isso, a
  economia é uma faixa, não um número.
- **Região e tier do Atlas.** A latência medida aponta EUA; o tier decide se há custo de transferência.
- **Se a VM do Rukko tem folga** ou se a cota A1 já está toda alocada.
- **Se Fundamentus/Yahoo aceitam o IP da Oracle.**
- **Se contas Pay As You Go ficam livres da recuperação de VM ociosa** — só há relato de comunidade; a FAQ oficial
  da Oracle não abriu (403).

---

## 8. Fontes (lidas em 03/12/2026)

- Render: https://render.com/pricing · https://render.com/docs/free · https://render.com/docs/cronjobs ·
  https://render.com/changelog/updated-plans-for-render-workspaces
- Workers: https://developers.cloudflare.com/workers/platform/limits/ ·
  https://developers.cloudflare.com/workers/platform/pricing/ ·
  https://developers.cloudflare.com/workers/tutorials/connect-to-mongodb-atlas/
- Containers: https://developers.cloudflare.com/containers/pricing/ ·
  https://developers.cloudflare.com/containers/platform-details/limits/ ·
  https://developers.cloudflare.com/containers/faq/
- Workflows: https://developers.cloudflare.com/workflows/reference/limits/
- Hyperdrive (sem MongoDB): https://developers.cloudflare.com/hyperdrive/
- Cloudflare Free: https://www.cloudflare.com/plans/network-cdn/
- Oracle Always Free: https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm
- Atlas: https://www.mongodb.com/pricing · https://www.mongodb.com/docs/atlas/billing/data-transfer-costs/
