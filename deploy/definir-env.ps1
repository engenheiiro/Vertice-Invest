# Manda as variáveis de produção do Vértice para a máquina da Oracle, sem aparecerem na tela nem no histórico.
#
# 1. No Render: serviço vertice-invest > Environment. Copie TODAS as variáveis para o arquivo deploy\.env.producao
#    (uma por linha, NOME=valor). Esse nome está no .gitignore e o pre-commit bloqueia: nunca vai para o git.
# 2. Rode: .\deploy\definir-env.ps1            (mantém o banco de hoje)
#    ou:   .\deploy\definir-env.ps1 -BancoNovo  (pede a URI do cluster de São Paulo; o antigo fica guardado para migrar)
# 3. O arquivo local é apagado no fim (use -ManterArquivo para guardar).
param(
  [string]$Servidor = '136.248.95.173',
  [string]$Usuario = 'ubuntu',
  [string]$Chave = "$HOME\.ssh\oracle_projetos",
  [string]$Arquivo = (Join-Path $PSScriptRoot '.env.producao'),
  [switch]$BancoNovo,
  [switch]$ManterArquivo
)
$ErrorActionPreference = 'Stop'
if (-not (Test-Path $Arquivo)) { throw "Não achei $Arquivo. Copie as variáveis do Render para ele primeiro." }

function Ler([string]$pergunta) {
  $segura = Read-Host $pergunta -AsSecureString
  $ponteiro = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($segura)
  try { return [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ponteiro).Trim() } finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ponteiro) }
}

$conteudo = [IO.File]::ReadAllText($Arquivo)
if ($BancoNovo) {
  $uri = Ler 'Cole a URI do cluster NOVO de São Paulo (mongodb+srv://usuario:senha@...; fica escondida) e aperte Enter'
  if ($uri -notmatch '^mongodb(\+srv)?://') { throw 'Isso não parece uma URI do MongoDB. Nada foi enviado.' }
  $conteudo = "#NOVO_MONGO_URI=$uri`n" + $conteudo
}

# O PowerShell 5.1 manda texto para programas em ASCII por padrão: o "é" de "Vértice" no SMTP_FROM viraria "?".
$OutputEncoding = New-Object System.Text.UTF8Encoding $false
# O roteiro vai junto: na primeira instalação ainda não existe /opt/vertice/app.
scp -q -i $Chave (Join-Path $PSScriptRoot 'definir-env.sh') "${Usuario}@${Servidor}:/tmp/vertice-definir-env.sh"
if ($LASTEXITCODE) { throw 'Não consegui enviar o roteiro para o servidor; nada mudou.' }
$conteudo | ssh -i $Chave "$Usuario@$Servidor" 'sudo bash /tmp/vertice-definir-env.sh; c=$?; rm -f /tmp/vertice-definir-env.sh; exit $c'
if ($LASTEXITCODE) { throw 'Não deu certo (motivo acima); nada mudou no servidor.' }
if (-not $ManterArquivo) { Remove-Item $Arquivo; Write-Host "Apagado $Arquivo." }
Write-Host 'Pronto: variáveis de produção gravadas no servidor.'
