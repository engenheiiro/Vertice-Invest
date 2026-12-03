# Publica o Vértice na máquina da Oracle (a mesma do Rukko). Substitui o "push na main = deploy" do Render.
#   .\deploy\enviar.ps1             compila a main, envia, troca a versão e volta sozinho se a nova não responder
#   .\deploy\enviar.ps1 -Voltar     põe no ar a versão anterior (a nova subiu, mas com defeito)
# Exige: main limpa, igual à origin/main, com `npm run check` COMPLETO verde neste commit há menos de 24 h.
# Antes da virada (DNS ainda no Render) a conferência pelo endereço público é pulada: use -SemPublico.
param(
  [string]$Servidor = '136.248.95.173',
  [string]$Endereco = 'https://verticeinvest.com.br',
  [string]$Usuario = 'ubuntu',
  [string]$Chave = "$HOME\.ssh\oracle_projetos",
  [switch]$Voltar,
  [switch]$SemPublico
)
$ErrorActionPreference = 'Stop'
Set-Location (Split-Path $PSScriptRoot)
[Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
$alvo = "$Usuario@$Servidor"

# Pelo endereço público, como um visitante: a página abre e pede o arquivo principal desta versão.
function Test-Publico([string]$Esperado) {
  $ultimo = ''
  for ($tentativa = 1; $tentativa -le 10; $tentativa++) {
    try {
      $pagina = Invoke-WebRequest -UseBasicParsing -TimeoutSec 20 -Headers @{ 'Cache-Control' = 'no-cache' } "$Endereco/?conferir=$([DateTime]::UtcNow.Ticks)"
      $arquivo = [regex]::Match($pagina.Content, '/assets/[^"'']+\.js').Value
      if (-not $arquivo) { $ultimo = 'a página não pede nenhum arquivo do site' }
      elseif ($Esperado -and $arquivo -ne $Esperado) { $ultimo = "a página ainda pede $arquivo, e não $Esperado" }
      else {
        $saude = Invoke-WebRequest -UseBasicParsing -TimeoutSec 20 "$Endereco/api/health"
        if ($saude.StatusCode -eq 200) { return $null }
        $ultimo = "/api/health respondeu $($saude.StatusCode)"
      }
    } catch { $ultimo = $_.Exception.Message }
    Start-Sleep -Seconds 3
  }
  return $ultimo
}

# Sem aspas duplas nos roteiros remotos: o PowerShell 5.1 as tira dos argumentos de programas como o ssh.
function Invoke-Remoto([string]$roteiro) {
  if ($roteiro.Contains('"')) { throw 'Roteiro remoto com aspas duplas (o PowerShell 5.1 as tira).' }
  # A saída vai para a tela, não para o retorno: senão o código de saída viria misturado às linhas do ssh.
  # O stderr remoto vem junto no stdout: com $ErrorActionPreference = 'Stop', o PowerShell 5.1 trata qualquer linha
  # de stderr de programa (um "npm notice") como erro e aborta o ssh no meio da troca.
  ssh -i $Chave $alvo ("exec 2>&1`n" + $roteiro) | Out-Host
  return $LASTEXITCODE
}

$saudeLocal = 'for i in $(seq 1 90); do sleep 1; curl -fsS http://127.0.0.1:5175/api/health >/dev/null 2>&1 && break; done; curl -fsS http://127.0.0.1:5175/api/health'

if ($Voltar) {
  $codigo = Invoke-Remoto (@'
set -e
cd /
[ -d /opt/vertice/anterior ] || { echo 'Nao ha versao anterior em /opt/vertice/anterior: nada mudou.'; exit 4; }
sudo systemctl stop vertice
sudo rm -rf /opt/vertice/desfeito
sudo mv /opt/vertice/app /opt/vertice/desfeito
sudo mv /opt/vertice/anterior /opt/vertice/app
[ -f /opt/vertice/app/versao.env ] && sudo install -m 644 /opt/vertice/app/versao.env /etc/vertice-versao.env
sudo install -m 644 /opt/vertice/app/deploy/vertice.service /etc/systemd/system/vertice.service && sudo systemctl daemon-reload
sudo systemctl start vertice
'@ + "`n" + $saudeLocal + ' || exit 3' + "`necho ' <- versao anterior no ar. A desfeita ficou em /opt/vertice/desfeito.'")
  if ($codigo -eq 255) { throw "A conexão caiu: não dá para saber em que passo parou. Confira $Endereco agora." }
  if ($codigo -eq 4) { throw 'Não há versão anterior no servidor (já se voltou uma vez, ou é a primeira publicação).' }
  if ($codigo -eq 3) { throw 'O SITE ESTÁ FORA: a versão anterior não respondeu. Veja já: sudo journalctl -u vertice -n 80' }
  if ($codigo) { throw 'Voltar falhou no meio. Veja: sudo journalctl -u vertice -n 80' }
  git update-ref -d refs/vertice/publicado
  if (-not $SemPublico) { $falha = Test-Publico; if ($falha) { throw "A anterior responde no servidor, mas não pelo endereço público: $falha" } }
  Write-Host 'Pronto: a versão anterior está no ar.'
  return
}

# --- Só a main, exatamente como está no git e no GitHub ---
$ramo = (git rev-parse --abbrev-ref HEAD).Trim()
if ($ramo -ne 'main') { throw "Publique só a main (agora está em '$ramo')." }
$sujo = git status --porcelain
if ($sujo) { throw "Há mudanças fora de commit; commite ou descarte antes de publicar:`n$($sujo -join "`n")" }
git fetch --quiet origin main
if ($LASTEXITCODE) { throw 'Não consegui ler a origin/main.' }
$sha = (git rev-parse HEAD).Trim()
if ($sha -ne (git rev-parse origin/main).Trim()) { throw 'A main local difere da origin/main: o que vai ao ar tem de estar no GitHub. Faça o push (ou o pull) antes.' }

# --- Portão: check COMPLETO verde neste commit, há menos de 24 h ---
# Registro próprio do completo: o pre-push (check rápido) entre o check e esta publicação sobrescreve o ultimo-check.json.
$marca = '.qualidade/ultimo-check-completo.json'
if (-not (Test-Path $marca)) { throw 'Rode npm run check antes de publicar: não há registro de check.' }
$ok = Get-Content $marca -Raw -Encoding UTF8 | ConvertFrom-Json
if (-not $ok.ok) { throw 'O último npm run check ficou vermelho.' }
if ($ok.modo -ne 'completo' -or $ok.semE2e) { throw 'O último check não foi o completo (com e2e). Rode npm run check.' }
if ($ok.head -ne $sha) { throw "O último check verde foi do commit $($ok.head.Substring(0, 7)), e a main está em $($sha.Substring(0, 7)). Rode npm run check de novo." }
if (((Get-Date).ToUniversalTime() - ([datetime]$ok.quando).ToUniversalTime()).TotalHours -gt 24) { throw 'O check verde deste commit tem mais de 24 horas. Rode npm run check de novo.' }

# --- Compilação do site (o DSN do Sentry do navegador vem do .env, como vinha das variáveis do Render) ---
$dsn = (Get-Content .env -ErrorAction SilentlyContinue | Where-Object { $_ -match '^VITE_SENTRY_DSN=' } | Select-Object -First 1) -replace '^VITE_SENTRY_DSN=', ''
if ($dsn) { $env:VITE_SENTRY_DSN = $dsn.Trim() }
$env:VITE_APP_VERSION = $sha
npm run build --prefix client
if ($LASTEXITCODE) { throw 'A compilação do site falhou.' }

# --- Pacote: servidor sem dependências (instaladas na máquina, ARM), site pronto, scripts de deploy ---
$pacote = Join-Path $env:TEMP 'vertice.tgz'
"GIT_COMMIT=$sha`nSENTRY_RELEASE=$sha`n" | Set-Content -Encoding ascii -NoNewline versao.env
try {
  tar -czf $pacote --exclude=server/node_modules --exclude=server/tests --exclude=server/coverage --exclude=server/logs `
    --exclude='server/*.log' --exclude=server/crash-report.txt server client/dist deploy package.json versao.env
  if ($LASTEXITCODE) { throw 'Não foi possível empacotar.' }
} finally { Remove-Item versao.env -ErrorAction SilentlyContinue }

scp -i $Chave $pacote "${alvo}:/tmp/vertice.tgz"
if ($LASTEXITCODE) { throw 'O envio falhou.' }

$codigo = Invoke-Remoto (@'
set -e
cd /
sudo rm -rf /opt/vertice/novo && sudo mkdir -p /opt/vertice/novo
sudo tar -xzf /tmp/vertice.tgz -C /opt/vertice/novo
sudo chown -R root:root /opt/vertice/novo && sudo chmod -R u=rwX,go=rX /opt/vertice/novo
# Dependencias exatamente do package-lock, compiladas para esta maquina (ARM); sem scripts de instalacao.
cd /opt/vertice/novo/server
if ! sudo npm ci --omit=dev --ignore-scripts --no-audit --no-fund --loglevel=error; then echo 'npm ci falhou: nada foi trocado.'; exit 2; fi
cd /
# Pastas que o app grava ficam fora do codigo (o servico so escreve em /var/lib/vertice).
sudo ln -sfn /var/lib/vertice/logs /opt/vertice/novo/server/logs
sudo ln -sfn /var/lib/vertice/reports /opt/vertice/novo/reports
# Primeira vez na maquina: usuario, pastas, servico, backup.
[ -f /etc/systemd/system/vertice.service ] || sudo bash /opt/vertice/novo/deploy/instalar.sh
# Enquanto o Render for o dono dos crons, este lado sobe sem scheduler. A virada (virada.ps1) troca isso.
sudo test -f /etc/vertice-modo.env || printf 'DISABLE_SCHEDULER=true\n' | sudo tee /etc/vertice-modo.env >/dev/null
sudo test -s /etc/vertice.env || { echo 'Falta /etc/vertice.env: rode o definir-env.ps1. O pacote ficou em /opt/vertice/novo.'; exit 6; }
sudo systemctl stop vertice || true
sudo rm -rf /opt/vertice/anterior
[ -d /opt/vertice/app ] && sudo mv /opt/vertice/app /opt/vertice/anterior
sudo mv /opt/vertice/novo /opt/vertice/app
# Uma aba aberta antes da troca ainda acha os pedacos do site da versao anterior (ate 14 dias).
if [ -d /opt/vertice/anterior/client/dist/assets ]; then
  sudo find /opt/vertice/anterior/client/dist/assets -type f -mtime -14 -exec cp -a --update=none -t /opt/vertice/app/client/dist/assets/ {} +
fi
sudo install -m 644 /opt/vertice/app/versao.env /etc/vertice-versao.env
sudo install -m 644 /opt/vertice/app/deploy/vertice.service /etc/systemd/system/vertice.service
sudo install -m 644 /opt/vertice/app/deploy/vertice-backup.service /opt/vertice/app/deploy/vertice-backup.timer /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl start vertice
'@ + "`n" + $saudeLocal + @'
 && { echo ' <- Vertice no ar'; exit 0; }
# A versao nova nao respondeu em 90 s: a anterior volta.
if [ -d /opt/vertice/anterior ]; then
  echo 'A versao nova nao respondeu: voltando a anterior.'
  sudo journalctl -u vertice -n 30 --no-pager || true
  sudo systemctl stop vertice
  sudo rm -rf /opt/vertice/falhou
  sudo mv /opt/vertice/app /opt/vertice/falhou
  sudo mv /opt/vertice/anterior /opt/vertice/app
  sudo install -m 644 /opt/vertice/app/versao.env /etc/vertice-versao.env
  sudo install -m 644 /opt/vertice/app/deploy/vertice.service /etc/systemd/system/vertice.service && sudo systemctl daemon-reload
  sudo systemctl start vertice
  for i in $(seq 1 90); do sleep 1; curl -fsS http://127.0.0.1:5175/api/health >/dev/null 2>&1 && exit 1; done
fi
sudo journalctl -u vertice -n 40 --no-pager || true
exit 3
'@)
if ($codigo -eq 255) { throw "A conexão caiu no meio da troca: não dá para saber se o site está no ar. Confira; se estiver fora: ssh -i $Chave $alvo 'sudo systemctl start vertice'" }
if ($codigo -eq 2) { throw 'A instalação das dependências falhou na máquina. Nada mudou: a versão de antes continua no ar.' }
if ($codigo -eq 6) { throw 'Falta /etc/vertice.env no servidor: rode .\deploy\definir-env.ps1 e publique de novo.' }
if ($codigo -eq 3) { throw 'O VÉRTICE ESTÁ FORA: a versão nova não respondeu e não havia anterior que respondesse (log acima).' }
if ($codigo) { throw 'A versão nova não respondeu e a anterior voltou ao ar. A que falhou ficou em /opt/vertice/falhou (log acima).' }

git update-ref refs/vertice/publicado HEAD
if ($SemPublico) { Write-Host 'Pronto: versão nova no ar NA MÁQUINA (conferência pública pulada).'; return }
$principal = [regex]::Match((Get-Content client/dist/index.html -Raw), '/assets/[^"'']+\.js').Value
$falha = Test-Publico $principal
if ($falha) { throw "A versão nova responde na máquina, mas não pelo endereço público ($Endereco): $falha. Se estiver com defeito: .\deploy\enviar.ps1 -Voltar" }
Write-Host "Pronto: $Endereco no ar com a versão $($sha.Substring(0, 7))."
