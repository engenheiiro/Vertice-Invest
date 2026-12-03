# Hospedagem na Oracle: roteiro da mudança e da operação

Estudo e números: `planejamento/ESTUDO-HOSPEDAGEM-CLOUDFLARE-2026-12-03.md`. Scripts: pasta `deploy/`.

## Como fica

```
visitante ─► Cloudflare (DNS, proxy, cache, WAF; plano Free)
               └─► VM Oracle sa-saopaulo-1 (A1.Flex 2 OCPU / 12 GB, Always Free, dividida com o Rukko)
                     Caddy :443 ─► vertice  127.0.0.1:5175 (systemd, MemoryMax 1,5 GB, CPUQuota 150%)
                               └─► rukko    127.0.0.1:5174
                     vertice ─► MongoDB Atlas M0, AWS São Paulo (sa-east-1)
```

| Item | Hoje (Render) | Oracle |
|---|---|---|
| Custo | R$ 46/mês | R$ 0 |
| Memória do processo | 512 MB (heap 300 MB) | 1,5 GB (heap 1 GB) |
| CPU | 0,5 | até 1,5 de 2 núcleos |
| Servidor ↔ banco | Oregon ↔ Virgínia, ~65 ms por ida e volta | São Paulo ↔ São Paulo, poucos ms |
| Fundamentus | 403 (IP do Render bloqueado) | 200 (medido em 03/12/2026) |
| Backup do banco | nenhum (M0) | dump diário 05:30, 14 dias, na VM |
| Publicação | push na `main` | `.\deploy\enviar.ps1` (portão verde exigido) |

Limites grátis da Oracle × uso medido (03/12/2026): saída 10 TB/mês × < 10 GB; disco 39 GB livres × ~1 GB +
~2 GB de backups; RAM 12 GB (11 livres) × ~0,4 GB. Entrada (cotações, B3, Tesouro, respostas do Atlas) não é cobrada.

## Arquivos

| Arquivo | Papel |
|---|---|
| `deploy/vertice.service` | serviço systemd: usuário próprio, teto de memória/CPU, só escreve em `/var/lib/vertice` |
| `deploy/vertice.caddy` | bloco do site no Caddy (vai para `/etc/caddy/sites/`, importado pelo Caddyfile do Rukko) |
| `deploy/instalar.sh` | preparo único da VM (usuário, pastas, ferramentas do Mongo, serviço, backup) |
| `deploy/enviar.ps1` | publica; `-Voltar` volta à versão anterior |
| `deploy/definir-env.ps1` + `.sh` | manda as variáveis de produção para `/etc/vertice.env` sem passar pela tela |
| `deploy/migrar-banco.sh` + `contar-banco.mjs` | copia o banco antigo para o novo e confere contagem por coleção (`--dry-run`) |
| `deploy/virada.ps1` | `-Banco`, `-Site`, `-Desfazer` |
| `deploy/backup-banco.sh` + `vertice-backup.*` | dump diário |

Arquivos de ambiente na VM: `/etc/vertice.env` (segredos), `/etc/vertice-versao.env` (commit no ar, vira
`GIT_COMMIT`/`SENTRY_RELEASE`), `/etc/vertice-modo.env` (`DISABLE_SCHEDULER=true` até a virada),
`/etc/vertice-migracao.env` (as duas URIs; apagar depois da virada).

## Roteiro da mudança

**Feito pelo dono (contas e senhas):**
1. Atlas: projeto novo, cluster **M0 AWS São Paulo (sa-east-1)**, usuário de banco, Network Access `136.248.95.173/32`.
2. Hostinger: exportar a zona DNS de `verticeinvest.com.br` (inclui SPF/DKIM do Mailgun).
3. Cloudflare: *Add a site* (Free), importar a zona e deixar **todos os registros em DNS only** (nuvem cinza) até a
   virada. Zona na Hostinger em 03/12/2026 (sem MX: o domínio só envia e-mail):
   - `@` A `216.24.57.1` + ALIAS `vertice-invest.onrender.com` (Render; a Cloudflare não tem ALIAS: fica o A, ou
     CNAME `@` → `vertice-invest.onrender.com`) · `www` CNAME `vertice-invest.onrender.com`;
   - Mailgun: TXT `@` `v=spf1 include:mailgun.org ~all`, TXT `k1._domainkey` (DKIM), CNAME `email` → `mailgun.org`;
   - Google Search Console: CNAME `j6zqksveqrhe` → `gv-gwpb2yqhm6std4.dv.googlehosted.com`.
   SSL/TLS em **Full (strict)**. Trocar os nameservers no painel da Hostinger (registradora do domínio, conta
   matheuss8k@gmail.com; renova sozinho, vence em 06/02/2027): Domínios → Gerenciar → Nameservers. O site continua no Render, sem proxy, até a virada.
4. Copiar as variáveis do Render para `deploy\.env.producao` (ignorado pelo git, bloqueado no pre-commit).

**Preparação (site no ar o tempo todo):**
5. Rukko: o `deploy/Caddyfile` do Rukko ganhou `import /etc/caddy/sites/*.caddy`. Instalar no servidor (validar e
   recarregar o Caddy) e commitar no repositório do Rukko — senão o próximo `enviar.ps1` do Rukko recusa o Caddyfile.
6. `npm run check` verde → `git push` → `.\deploy\enviar.ps1 -SemPublico` (primeira vez instala tudo; o pacote
   fica parado em `/opt/vertice/novo` até haver `/etc/vertice.env`).
7. `.\deploy\definir-env.ps1 -BancoNovo` (cola a URI nova) → `.\deploy\enviar.ps1 -SemPublico` de novo.
   O serviço sobe sem crons, apontando para o banco novo (vazio): `/api/health` 200 mostra que conecta.
8. Na VM: `sudo bash /opt/vertice/app/deploy/migrar-banco.sh --dry-run` (só lê os dois lados).

**Virada (~10–15 min fora do ar; fazer às 21:00–22:30, longe do pregão e do snapshot das 23:59):**
9. Render: **Suspend** no serviço.
10. `.\deploy\virada.ps1 -Banco` — confere o Render parado, copia o banco, confere contagens, liga os crons.
11. Cloudflare: `@` e `www` → registro A `136.248.95.173`, proxy ligado (trocar o CNAME do Render).
12. `.\deploy\virada.ps1 -Site` — Caddy com o Vértice; certificado emitido na hora; confere o endereço público.

**Feita em 03/12/2026, 15:27–15:41 (Brasília), ~14 min fora do ar.** O que a virada ensinou:
- A cópia sem `--drop` falhou: o app já tinha criado as coleções (vazias) com índices no banco novo. O
  `migrar-banco.sh` agora restaura sempre com `--drop`.
- Diferença pequena em `jobruns` na conferência de contagem não é perda: a coleção tem TTL de 30 dias e o Mongo
  apaga vencidos a cada minuto, nos dois bancos, entre o dump e a contagem. Conferir de novo um minuto depois.
- Cloudflare de zona nova: deixar **Always Use HTTPS** desligado (o Caddy já redireciona) para o certificado sair pelo
  desafio HTTP através do proxy.

**Conferência (primeiras 24 h):**
- Login, carteira, pesquisa, admin; `/api/health`; painel de Saúde: memória com teto 1536 MB e sem alarme.
- Um ciclo de cada cron no `JobRun`: `quotes-sync` e `macro-sync` (15 min), `wallet-candle-recovery` (hora cheia + 25),
  `daily-evening` 18:30, `fx-history` 19:45, `daily-snapshot` 23:59, `lgpd-retention` 02:30, `dividends-sync` 04:00.
- Mercado Pago: um webhook de teste (o WAF da Cloudflare não pode barrar `/api/webhooks/mercadopago`).
- E-mail: redefinição de senha chega (Mailgun, porta 587).
- Backup: `sudo systemctl start vertice-backup` e conferir o arquivo em `/var/lib/vertice-backup`.
- Sentry: eventos com a release = commit.

**Volta (se algo der errado):** `.\deploy\virada.ps1 -Desfazer`; no Render, `MONGO_URI` → banco novo, Resume; na
Cloudflare, `@`/`www` de volta para o CNAME do Render. Nada gravado se perde.

**Depois de 7 dias estável:** apagar o serviço do Render (e cron jobs, se houver), apagar `/etc/vertice-migracao.env`,
pausar o cluster antigo do Atlas (apagar só depois de 30 dias), e atualizar o `CLAUDE.md` (publicação, teto de heap,
`MEMORY_LIMIT_MB`, menções ao Render).

## Operação

- Publicar: `npm run check` → `git push` → `.\deploy\enviar.ps1`. Voltar: `.\deploy\enviar.ps1 -Voltar`.
- Logs: `sudo journalctl -u vertice -f` (o winston também grava em `/var/lib/vertice/logs`).
- Reiniciar: `sudo systemctl restart vertice` (o desligamento gracioso fecha JobRun e lease em até 20 s).
- Restaurar backup (escreve no banco!): `mongorestore --uri "$MONGO_URI" --gzip --archive=ARQUIVO --drop`.
- Risco conhecido: a Oracle pode recuperar VM Always Free ociosa (CPU, rede e memória < 20% por 7 dias). Mitigação:
  conta em Pay As You Go com alerta de orçamento de R$ 1, como já previsto para o Rukko.
