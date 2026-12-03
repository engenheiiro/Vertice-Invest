#!/usr/bin/env bash
# Recebe pela entrada padrão as variáveis de produção (formato .env) e grava /etc/vertice.env (só o root lê).
# Chamado pelo definir-env.ps1; nada passa pela tela nem pelo histórico.
# Primeira linha opcional "#NOVO_MONGO_URI=..." troca o MONGO_URI e guarda o antigo em /etc/vertice-migracao.env.
set -euo pipefail
umask 077
tmp="$(mktemp)"
trap 'rm -f "$tmp" "$tmp.limpo"' EXIT
cat > "$tmp"
tr -d '\r' < "$tmp" | sed '1s/^\xEF\xBB\xBF//' > "$tmp.limpo"

novo="$(grep -m1 '^#NOVO_MONGO_URI=' "$tmp.limpo" | cut -d= -f2- || true)"
# O serviço define estas sozinho (vertice.service / vertice-modo.env): a cópia do Render não pode sobrepor.
grep -vE '^(#|$)|^(NODE_ENV|PORT|DISABLE_SCHEDULER|EXTERNAL_SCHEDULER|MEMORY_LIMIT_MB|MALLOC_ARENA_MAX|RENDER_[A-Z_]*)=' "$tmp.limpo" \
  | grep -E '^[A-Za-z_][A-Za-z0-9_]*=' > "$tmp" || true

faltam=''
for k in MONGO_URI JWT_SECRET JWT_REFRESH_SECRET ENCRYPTION_KEY MP_ACCESS_TOKEN MP_WEBHOOK_SECRET SMTP_HOST SMTP_USER SMTP_PASS CLIENT_URL API_URL; do
  grep -q "^$k=." "$tmp" || faltam="$faltam $k"
done
if [ -n "$faltam" ]; then echo "Faltam variaveis:$faltam. Nada mudou."; exit 2; fi

# O export do Render põe aspas em valores com caracteres especiais (MONGO_URI="..."). O systemd as tira sozinho, mas
# o vertice-migracao.env é lido literalmente pelo migrar-banco.sh: lá a URI tem de ir sem elas.
sem_aspas() { sed -E 's/^"(.*)"$/\1/; s/^'\''(.*)'\''$/\1/'; }
if [ -n "$novo" ]; then
  novo="$(printf '%s' "$novo" | sem_aspas)"
  antigo="$(grep -m1 '^MONGO_URI=' "$tmp" | cut -d= -f2- | sem_aspas)"
  umask 077
  printf 'MONGO_URI_ANTIGO=%s\nMONGO_URI_NOVO=%s\n' "$antigo" "$novo" > /etc/vertice-migracao.env
  sed -i "s|^MONGO_URI=.*|MONGO_URI=$(printf '%s' "$novo" | sed 's/[&|\\]/\\&/g')|" "$tmp"
  echo 'MONGO_URI trocado pelo banco novo; o antigo ficou em /etc/vertice-migracao.env para a migracao.'
fi

install -m 600 -o root -g root "$tmp" /etc/vertice.env
echo "Gravado /etc/vertice.env com $(wc -l < /etc/vertice.env) variaveis."
