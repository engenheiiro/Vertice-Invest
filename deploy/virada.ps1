# Virada do Render para a Oracle, em duas etapas, com o site fora do ar por ~10-15 min entre elas.
#
#   .\deploy\virada.ps1 -Banco     1) confere que o Render está PARADO (Suspend no painel)
#                                  2) copia o banco antigo (EUA) para o novo (São Paulo) e confere as contagens
#                                  3) liga os crons na Oracle (até aqui eles eram do Render) e confere a saúde
#   (você: no painel da Cloudflare, aponte verticeinvest.com.br e www para 136.248.95.173, proxy ligado)
#   .\deploy\virada.ps1 -Site      4) põe o site no Caddy (o certificado sai na hora, porque o DNS já aponta)
#                                  5) confere pelo endereço público
#
#   .\deploy\virada.ps1 -Desfazer  desliga os crons e tira o site do Caddy; depois você retoma o Render (apontando o
#                                  MONGO_URI dele para o banco NOVO, para não perder o que se gravou) e volta o DNS.
param(
  [string]$Servidor = '136.248.95.173',
  [string]$Endereco = 'https://verticeinvest.com.br',
  [string]$Render = 'https://vertice-invest.onrender.com',
  [string]$Usuario = 'ubuntu',
  [string]$Chave = "$HOME\.ssh\oracle_projetos",
  [switch]$Banco,
  [switch]$Site,
  [switch]$Desfazer,
  [switch]$Substituir
)
$ErrorActionPreference = 'Stop'
[Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
$alvo = "$Usuario@$Servidor"
if ((@($Banco, $Site, $Desfazer) | Where-Object { $_ }).Count -ne 1) { throw 'Escolha uma etapa: -Banco, -Site ou -Desfazer.' }

function Invoke-Remoto([string]$roteiro) {
  if ($roteiro.Contains('"')) { throw 'Roteiro remoto com aspas duplas (o PowerShell 5.1 as tira).' }
  # stderr remoto junto no stdout: o PowerShell 5.1 com 'Stop' aborta o ssh na primeira linha de stderr (ver enviar.ps1).
  ssh -i $Chave $alvo ("exec 2>&1`n" + $roteiro) | Out-Host
  return $LASTEXITCODE
}

if ($Banco) {
  # O Render precisa estar parado: o que ele gravasse depois do dump se perderia.
  $renderVivo = $false
  try { $r = Invoke-WebRequest -UseBasicParsing -TimeoutSec 20 "$Render/api/health"; $renderVivo = ($r.StatusCode -eq 200) } catch { $renderVivo = $false }
  if ($renderVivo) { throw "O Render ainda responde em $Render/api/health. Suspenda o serviço no painel do Render e rode de novo." }
  $opcao = ''
  if ($Substituir) { $opcao = '--substituir' }
  $codigo = Invoke-Remoto @"
set -e
sudo test -f /etc/vertice-migracao.env || { echo 'Falta /etc/vertice-migracao.env: rode definir-env.ps1 -BancoNovo.'; exit 2; }
sudo bash /opt/vertice/app/deploy/migrar-banco.sh $opcao
# Crons ligados: daqui em diante a Oracle e a dona da grade (o lease no Mongo segura execucao dupla de qualquer jeito).
printf '' | sudo tee /etc/vertice-modo.env >/dev/null
sudo systemctl restart vertice
for i in `$(seq 1 90); do sleep 1; curl -fsS http://127.0.0.1:5175/api/health >/dev/null 2>&1 && break; done
curl -fsS http://127.0.0.1:5175/api/health
echo
sudo journalctl -u vertice -n 15 --no-pager | grep -iE 'scheduler|cron|erro|error' || true
"@
  if ($codigo) { throw "A etapa do banco parou (código $codigo, motivo acima). O Render está suspenso: retome-o no painel se for desistir." }
  Write-Host 'Banco copiado e crons ligados na Oracle. Agora aponte o DNS na Cloudflare e rode: .\deploy\virada.ps1 -Site'
  return
}

if ($Site) {
  $codigo = Invoke-Remoto @'
set -e
sudo install -d -m 755 /etc/caddy/sites
sudo grep -qxF 'import /etc/caddy/sites/*.caddy' /etc/caddy/Caddyfile || { echo 'O Caddyfile do Rukko ainda nao importa /etc/caddy/sites/*.caddy. Nada mudou.'; exit 2; }
sudo cp -a /etc/caddy/sites/vertice.caddy /tmp/vertice.caddy.antes 2>/dev/null || true
sudo install -m 644 /opt/vertice/app/deploy/vertice.caddy /etc/caddy/sites/vertice.caddy
if ! sudo caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile >/dev/null 2>&1; then
  sudo rm -f /etc/caddy/sites/vertice.caddy
  sudo test -f /tmp/vertice.caddy.antes && sudo cp -a /tmp/vertice.caddy.antes /etc/caddy/sites/vertice.caddy
  echo 'O bloco do Vertice deixou o Caddy invalido: tirado, nada mudou.'; exit 3
fi
sudo chown -R caddy:caddy /var/log/caddy 2>/dev/null || true
sudo systemctl reload caddy
echo 'Caddy recarregado com o Vertice.'
'@
  if ($codigo) { throw "O site não entrou no Caddy (código $codigo, motivo acima)." }
  $ultimo = ''
  for ($i = 1; $i -le 30; $i++) {
    try {
      $r = Invoke-WebRequest -UseBasicParsing -TimeoutSec 20 "$Endereco/api/health?conferir=$([DateTime]::UtcNow.Ticks)"
      if ($r.StatusCode -eq 200) { Write-Host "Pronto: $Endereco respondendo pela Oracle."; return }
      $ultimo = "status $($r.StatusCode)"
    } catch { $ultimo = $_.Exception.Message }
    Start-Sleep -Seconds 5
  }
  throw "O endereço público não respondeu em 2,5 min: $ultimo. Confira o DNS na Cloudflare (proxy ligado, SSL Full strict) e: sudo journalctl -u caddy -n 50"
}

if ($Desfazer) {
  $codigo = Invoke-Remoto @'
set -e
printf 'DISABLE_SCHEDULER=true\n' | sudo tee /etc/vertice-modo.env >/dev/null
sudo rm -f /etc/caddy/sites/vertice.caddy
sudo systemctl reload caddy
sudo systemctl restart vertice
echo 'Oracle sem crons e fora do Caddy.'
'@
  if ($codigo) { throw "Desfazer parou no meio (código $codigo)." }
  Write-Host 'Agora, no Render: troque o MONGO_URI pela URI do banco NOVO (assim nada gravado desde a virada se perde),'
  Write-Host 'retome o serviço e volte o DNS na Cloudflare para o Render (CNAME vertice-invest.onrender.com, proxy ligado).'
}
