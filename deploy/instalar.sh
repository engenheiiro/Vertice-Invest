#!/usr/bin/env bash
# Prepara a máquina da Oracle (a mesma do Rukko) para o Vértice. Rodar uma vez, já com o pacote em /opt/vertice/app:
#   sudo bash /opt/vertice/app/deploy/instalar.sh
# Pressupõe a base do Rukko já instalada: Node 24, Caddy, firewall que só abre 80/443 para a Cloudflare, SSH endurecido.
# Idempotente: rodar de novo não estraga nada.
set -euo pipefail
here="$(dirname "$(readlink -f "$0")")"
export DEBIAN_FRONTEND=noninteractive
apt_get() { apt-get -o DPkg::Lock::Timeout=900 "$@"; }

command -v node >/dev/null || { echo 'Falta o Node (instale a base do Rukko primeiro).'; exit 1; }
command -v caddy >/dev/null || { echo 'Falta o Caddy (instale a base do Rukko primeiro).'; exit 1; }

# Ferramentas do MongoDB (mongodump/mongorestore) para o backup diário e a migração do banco. Pacote oficial, ARM64.
if ! command -v mongodump >/dev/null; then
  ver=100.16.0
  deb="mongodb-database-tools-ubuntu2404-arm64-${ver}.deb"
  tmp="$(mktemp -d)"
  curl -fsSL -o "$tmp/$deb" "https://fastdl.mongodb.org/tools/db/$deb"
  apt_get install -y "$tmp/$deb"
  rm -rf "$tmp"
fi

# Usuário e pastas: o código é do root (só leitura para o serviço); os dados são do vertice.
id vertice >/dev/null 2>&1 || useradd --system --home /var/lib/vertice --shell /usr/sbin/nologin vertice
install -d -m 755 /opt/vertice
install -d -m 700 -o vertice -g vertice /var/lib/vertice /var/lib/vertice/logs /var/lib/vertice/reports
install -d -m 700 -o root -g root /var/lib/vertice-backup

# Segredos: o arquivo nasce vazio e só o root lê; quem o preenche é o definir-env.ps1.
[ -f /etc/vertice.env ] || install -m 600 /dev/null /etc/vertice.env

install -m 644 "$here/vertice.service" /etc/systemd/system/vertice.service
install -m 644 "$here/vertice-backup.service" "$here/vertice-backup.timer" /etc/systemd/system/

# O site entra no Caddy só na virada (enviar.ps1 -Virar): antes disso o DNS aponta para o Render e o Caddy tentaria
# emitir certificado à toa. Aqui só a pasta que o Caddyfile do Rukko importa.
install -d -m 755 /etc/caddy/sites

systemctl daemon-reload
systemctl enable vertice >/dev/null
systemctl enable --now vertice-backup.timer >/dev/null
echo 'Pronto. Falta: preencher /etc/vertice.env (definir-env.ps1) e subir com: sudo systemctl restart vertice'
