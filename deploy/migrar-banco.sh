#!/usr/bin/env bash
# Copia o banco do Vértice do cluster antigo (EUA) para o novo (São Paulo). Roda NA MÁQUINA DA ORACLE, como root,
# com /etc/vertice-migracao.env (MONGO_URI_ANTIGO, MONGO_URI_NOVO) gravado pelo definir-env.ps1 -BancoNovo.
#
#   sudo bash /opt/vertice/app/deploy/migrar-banco.sh --dry-run      # só lê os dois lados e diz o que faria
#   sudo bash /opt/vertice/app/deploy/migrar-banco.sh                # copia (recusa se o novo já tiver dados)
#   sudo bash /opt/vertice/app/deploy/migrar-banco.sh --substituir   # copia por cima (apaga o que houver no NOVO)
#
# Nunca escreve no antigo: ele fica intacto como volta. Idempotente com --substituir.
# A escrita no banco novo só deve rodar com o Render PARADO (senão o que ele gravar depois do dump se perde).
set -euo pipefail
here="$(dirname "$(readlink -f "$0")")"
modo=copiar
case "${1:-}" in
  --dry-run) modo=conferir ;;
  --substituir) modo=substituir ;;
  '') ;;
  *) echo "Opção desconhecida: $1"; exit 2 ;;
esac
# Lido literalmente, nunca com `source`: o `&` da URI (?retryWrites=true&w=majority) viraria comando do shell.
ler() { grep -m1 "^$1=" /etc/vertice-migracao.env | cut -d= -f2- || true; }
MONGO_URI_ANTIGO="$(ler MONGO_URI_ANTIGO)"
MONGO_URI_NOVO="$(ler MONGO_URI_NOVO)"
[ -n "${MONGO_URI_ANTIGO:-}" ] && [ -n "${MONGO_URI_NOVO:-}" ] || { echo 'Falta /etc/vertice-migracao.env completo.'; exit 2; }
[ "$MONGO_URI_ANTIGO" != "$MONGO_URI_NOVO" ] || { echo 'As duas URIs são iguais. Nada a fazer.'; exit 2; }

contar() { node "$here/contar-banco.mjs" "$1"; }
campo() { node -e 'const j=JSON.parse(process.argv[1]);console.log(process.argv[2]==="db"?j.db:Object.values(j.colecoes).reduce((a,b)=>a+b,0)+" docs em "+Object.keys(j.colecoes).length+" colecoes")' "$1" "$2"; }

echo 'Lendo o antigo...'; antes="$(contar "$MONGO_URI_ANTIGO")"
echo 'Lendo o novo...';   novo="$(contar "$MONGO_URI_NOVO")"
db_antigo="$(campo "$antes" db)"; db_novo="$(campo "$novo" db)"
echo "Antigo: banco '$db_antigo', $(campo "$antes" total)"
echo "Novo:   banco '$db_novo', $(campo "$novo" total)"
# O app lê o banco que a URI aponta: se os nomes diferem, a cópia iria para um banco que ninguém lê.
[ "$db_antigo" = "$db_novo" ] || { echo "Os bancos têm nomes diferentes ('$db_antigo' x '$db_novo'): ajuste o caminho da URI nova."; exit 3; }
tem_dados="$(node -e 'const j=JSON.parse(process.argv[1]);console.log(Object.values(j.colecoes).some(n=>n>0)?1:0)' "$novo")"

if [ "$modo" = conferir ]; then
  if [ "$tem_dados" = 1 ]; then echo 'DRY-RUN: o novo JÁ tem dados; a cópia exigiria --substituir.'; else echo 'DRY-RUN: o novo está vazio; a cópia rodaria normalmente.'; fi
  exit 0
fi
if [ "$tem_dados" = 1 ] && [ "$modo" != substituir ]; then echo 'O novo já tem dados. Para copiar por cima: --substituir'; exit 4; fi

arq="/var/lib/vertice-backup/migracao-$(date -u +%Y%m%dT%H%M%SZ).archive.gz"
echo "Dump do antigo em $arq..."
mongodump --uri="$MONGO_URI_ANTIGO" --db="$db_antigo" --gzip --archive="$arq" --quiet
# Sempre com --drop: "vazio" aqui é sem documentos, mas o app já subiu apontando para o novo e criou as coleções com
# os índices dele; restaurar por cima disso falhou na virada de 03/12/2026 (sem mensagem, por causa do --quiet).
echo 'Restaurando no novo (com índices)...'
mongorestore --uri="$MONGO_URI_NOVO" --nsInclude="$db_antigo.*" --gzip --archive="$arq" --drop --quiet

echo 'Conferindo contagem por coleção...'
depois_antigo="$(contar "$MONGO_URI_ANTIGO")"; depois_novo="$(contar "$MONGO_URI_NOVO")"
node -e '
const a=JSON.parse(process.argv[1]).colecoes, n=JSON.parse(process.argv[2]).colecoes;
const dif=Object.keys(a).filter(k=>a[k]!==(n[k]??-1));
if(dif.length){console.log("DIFERENÇAS:");for(const k of dif)console.log(" ",k,"antigo",a[k],"novo",n[k]??"ausente");process.exit(5);}
console.log("OK: "+Object.keys(a).length+" coleções, contagens idênticas.");' "$depois_antigo" "$depois_novo"
