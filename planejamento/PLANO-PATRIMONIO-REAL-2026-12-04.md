# Plano — Patrimônio real (imóveis, veículos, outros bens) e dívidas

04/12/2026 · origem: `docs/auditorias/IDEIAS-APRIMORAMENTO-2026-12-04.md`, itens 1.1 e 1.2.

Objetivo: o usuário registra o que tem fora da bolsa (casa, carro, terreno, outros) e, depois, o que deve
(financiamentos). O Vértice passa a mostrar **Patrimônio Total = Investimentos + Bens − Dívidas**, sem contaminar
nenhum número de investimento.

---

## 1. Decisão de arquitetura: coleção própria, fora da carteira

**Bem físico não vira `UserAsset`.** Motivo medido no código: o tipo `CASH` aparece em ~40 arquivos do servidor
(`walletKpis`, `snapshotEquity`, `rebuildHistoryRules`, `positionRecalc`, `rebalanceService`, `taxReportService`,
`priceCacheLoader`, `externalMarketService`, `goalRate`…) e ~21 do client. Uma classe nova dentro de `UserAsset`
teria de ser tratada (ou explicitamente excluída) em cada um desses lugares, e o esquecimento de um só faria:

- o sync tentar cotar "CASA-JARDINS" no Yahoo (`failCount`, ruído na sentinela);
- o TWRR/Sharpe da carteira "render" IGP-M de imóvel (número inventado — regra 13);
- o rebalanceamento IA sugerir "venda 30% da sua casa";
- o relatório de IR listar o carro como ativo de bolsa.

Com uma coleção própria (`RealAsset`), **nenhum** desses caminhos é tocado. O único ponto de encontro é a soma do
Patrimônio Total, feita num serviço novo. Ganho extra: não há migração de banco — a coleção nasce vazia.

**Dono do bem: o usuário, não a carteira.** Casa e carro são da pessoa; a carteira é uma estratégia de investimento.
O bem não aparece em nenhuma carteira; aparece na página nova **Patrimônio**.

**O que o bem físico nunca faz:** entrar em TWRR, Sharpe, beta, alocação-alvo, Aporte Inteligente, rebalanceamento,
metas da carteira, IR ou snapshot diário da carteira. Fica travado por teste (seção 7).

---

## 2. Modelo de dados

### `RealAsset` (`server/models/RealAsset.js`)
| Campo | Tipo | Nota |
|---|---|---|
| `user` | ObjectId | índice `{ user: 1, createdAt: -1 }` declarado no modelo |
| `kind` | `IMOVEL` \| `VEICULO` \| `TERRENO` \| `OUTRO` | |
| `name` | string ≤ 60 | nome livre ("Casa Jardins"). **Não pedimos endereço nem placa** (LGPD: o mínimo) |
| `acquisitionDate` | data de calendário | `calendarDate()` do Zod |
| `acquisitionValue` | number > 0 | `safeCurrency` |
| `valuationMethod` | `MANUAL` \| `INDEX` \| `FIPE` \| `DEPRECIATION` | |
| `indexSeries` | `IPCA` \| `IGPM` \| null | só com `INDEX` |
| `depreciationPctYear` | number 0–50 | só com `DEPRECIATION` (composto ao ano) |
| `fipe` | `{ vehicleType, code, modelYear, label }` \| null | só com `FIPE` |
| `manualValuations[]` | `{ date, value }` | histórico das atualizações à mão; a mais recente vale |
| `monthlyIncome` | number ≥ 0 | aluguel (fase 2) |
| `annualCosts` | number ≥ 0 | IPTU/IPVA/condomínio/seguro somados (fase 2) |
| `soldAt`, `soldValue` | data, number | bem vendido sai do total mas mantém histórico |

### Séries de índice (fase 1)
`EconomicIndex` já aceita `IPCA` e `IGPM` no enum, mas **hoje só a SELIC é gravada**. Ingerir do BCB/SGS:
IPCA mensal (série 433) e IGP-M mensal (série 189), `value` = variação % do mês, `accumulatedFactor` acumulado.
Job mensal no catálogo (`maxSilenceHours` ~35 dias, `maxRuntimeMinutes` curto) + script de backfill idempotente com
`--dry-run` (escreve em produção → roda só com aprovação do dono).

### FIPE (fase 2)
`FipePriceHistory` `{ vehicleType, code, modelYear, history[{ refMonth, value }] }`, índice único
`{ vehicleType, code, modelYear }`. Compartilhado entre usuários: 1.000 usuários com Corolla 2022 = 1 consulta.

---

## 3. Valorização (lógica pura, `server/utils/realAssetValuation.js`)

`valueRealAssetAt(asset, date, { indexFactors, fipeHistory })` → `{ value, source, asOf, stale }`. Sempre
**estimado** (a tela marca "Estimado").

| Método | Regra |
|---|---|
| `MANUAL` | última `manualValuations` com data ≤ `date`; sem nenhuma, o valor de aquisição. `asOf` = data dela |
| `INDEX` | aquisição × fator acumulado do índice entre o mês da compra e o último mês publicado ≤ `date` |
| `DEPRECIATION` | aquisição × (1 − taxa)^(anos decorridos), piso 0 |
| `FIPE` | valor FIPE do mês de referência ≤ `date`; antes da 1ª referência, valor de aquisição |

**Fail-closed (regra 13):** índice ou FIPE sem dado novo → último valor bom com `stale: true` e a data dele; nunca
default fixo, nunca projeção. Atualização manual mais recente que o método automático **vence** (o usuário sabe que
reformou a casa). Valores com `safeMult`/`safeCurrency`.

Mesma função alimenta o valor de hoje e o histórico mensal — um caminho só (lição da regra 9, KPI × snapshot).

---

## 4. API (`/api/real-assets`)

Ordem: `walletWriteLimiter` (escrita) / `apiLimiter` → `authenticateToken` → handler; corpo por Zod (`validate`);
teste de contrato (status + corpo) por rota.

| Rota | O quê |
|---|---|
| `GET /` | lista com valor atual calculado, `source`, `asOf`, `stale` |
| `POST /` · `PUT /:id` · `DELETE /:id` | CRUD; só o dono (filtro `{ _id, user }`, 404 para o resto) |
| `POST /:id/valuations` | atualização manual de valor |
| `GET /summary` | Patrimônio Total: investimentos por carteira + bens por tipo + (fase 3) dívidas |
| `GET /history?months=` | série mensal do Patrimônio Total (fase 2) |
| `GET /fipe/brands\|models\|years\|price` | proxy com cache para o formulário (fase 2) |

**Investimentos no `/summary`:** o equity de cada carteira vem do último `WalletSnapshot` (barato, fechamento de
ontem, rotulado com a data). Na tela, a carteira **ativa** usa o KPI ao vivo que o `WalletContext` já tem — não se
recalcula KPI de todas as carteiras a cada leitura.

---

## 5. Tela

- **Página nova `/patrimonio`** (lazy, no menu e no `BottomNav`):
  - Hero: **Patrimônio Total** com a quebra Investimentos · Bens · Dívidas; respeita modo privacidade.
  - Rosca por grupo (Investimentos, Imóveis, Veículos, Terrenos, Outros).
  - Lista de **cards** (mobile-first, sem tabela): ícone do tipo, nome, valor atual, variação desde a compra,
    selo "Estimado · IPCA até out/2026" ou "Atualizado por você há 40 dias"; `stale` em amarelo.
  - Modal de cadastro por passos, conforme o tipo: Veículo → (fase 2) tipo/marca/modelo/ano pela FIPE, com
    "não achei, informar à mão"; Imóvel/Terreno → valor, data e "como atualizar" (IPCA, IGP-M ou manual); Outro →
    manual ou depreciação.
- **Dashboard:** card pequeno "Patrimônio total" com link para a página. A Carteira não muda.
- **Demo mode:** bens de exemplo em `DEMO_DATA`, nenhuma chamada à API (mesma guarda dos outros consumidores).
- Lógica em `realAssetView.ts`/hooks testados; componentes com teste + `jest-axe`; `inputmode="decimal"` nos valores.

---

## 6. Fases

### Fase 1 — MVP (bens com valor manual, índice e depreciação)
1. `RealAsset` + schemas Zod + `realAssetValuation.js` (MANUAL, INDEX, DEPRECIATION) com testes de tabela.
2. Ingestão IPCA/IGP-M (serviço com `comTeto`/resiliência, job mensal no `jobCatalog`, script de backfill com
   `--dry-run`).
3. Rotas CRUD + `/summary` + testes de contrato e de isolamento entre usuários.
4. Página `/patrimonio`, modal de cadastro, card no Dashboard, demo mode.
5. Teste-trava "bem físico não aparece em KPI/snapshot/rebalance/IR da carteira".

### Fase 2 — FIPE, renda e histórico
1. `fipeService` (timeout, circuit breaker, cache) + `FipePriceHistory` + job mensal que só consulta códigos em uso.
2. Formulário de veículo pela FIPE.
3. Aluguel e custos → **yield líquido do bem**, comparado com CDI e com o DY médio de FIIs do ranking
   ("sua casa rende 4,1% a.a. líquido; FIIs de tijolo, 8,9%").
4. `GET /history` + gráfico do Patrimônio Total (fim de mês: snapshot da carteira + valor dos bens).

### Fase 3 — Dívidas e Patrimônio Líquido
1. `Liability` (financiamento imobiliário/veículo, consignado, outros): saldo inicial, taxa a.a., prazo, sistema
   SAC/Price, data da 1ª parcela, bem vinculado opcional.
2. `amortization.js` puro: tabela SAC/Price, saldo devedor em qualquer data, amortização extra.
3. PL na tela; no card do bem financiado, "quanto é seu de fato" (valor − saldo devedor).
4. Simulador "amortizar ou investir?" (taxa da dívida × CDI líquido de IR).

---

## 7. Regras e testes que travam o desenho

- Teste de integração: criar `RealAsset` não muda `computeWalletKpis`, `computeEquityAt`, rebalanceamento nem o
  relatório de IR do mesmo usuário.
- Valorização: tabela de casos por método, incluindo índice faltando (→ `stale`, último valor bom), venda,
  atualização manual vencendo o automático, data antes da compra.
- Datas com relógio fixo (`vi.useFakeTimers({ toFake: ['Date'] })` + `setSystemTime`).
- Nome do bem nunca em log (dado pessoal); rotas por `:id`, nada em query string.
- Arquivos novos < 600 linhas, complexidade ≤ 15, cobertura não cai.
- Área de commit: `Patrimonio` entra em `commitlint.config.js`.

---

## 8. Decisões do dono

1. **Plano:** quem pode usar? Recomendo **cadastro em todos os planos** (dado do usuário dentro do app aumenta
   retenção) e **FIPE automática + yield comparado com FIIs a partir do PRO** (vira argumento de venda).
2. **Escopo da primeira entrega:** recomendo Fase 1 sozinha (valor manual, IPCA/IGP-M, depreciação), publicada e
   usada, antes da FIPE.
3. **Backfill de IPCA/IGP-M em produção:** o script escreve no banco de produção; roda só com a sua aprovação.
