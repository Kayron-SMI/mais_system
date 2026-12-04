# Baixa para este PC os backups diarios gerados no servidor por scripts/backup-vm.sh.
# Copia so os arquivos que ainda nao existem aqui e apaga os locais com mais de $Dias dias.
# Agendado pelo Agendador de Tarefas do Windows (docs/INSTALACAO.md, parte I).
param(
  [string]$Servidor = '10.167.59.110',
  [string]$Usuario = 'sistema',
  [string]$Remoto = '/home/sistema/backups',
  [string]$Destino = "$HOME\Documents\GitHub\Backups\Mais System",
  [string]$Chave = "$HOME\.ssh\mais_backup",
  [int]$Dias = 90
)

New-Item -ItemType Directory -Force -Path $Destino | Out-Null
$log = Join-Path $Destino 'baixar-backups.log'
function Write-Registro([string]$msg) {
  "$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss') $msg" | Out-File -Append -Encoding utf8 $log
  Write-Output $msg
}

$opcoes = @('-i', $Chave, '-o', 'BatchMode=yes', '-o', 'StrictHostKeyChecking=accept-new', '-o', 'ConnectTimeout=20')

$lista = & ssh @opcoes "$Usuario@$Servidor" "ls -1 $Remoto"
if ($LASTEXITCODE -ne 0) {
  Write-Registro "ERRO: nao foi possivel listar os backups no servidor (ssh codigo $LASTEXITCODE)"
  exit 1
}

# Baixa com nome relativo, de dentro da pasta: o scp confunde "C:" com o nome de um servidor
Set-Location $Destino
$novos = 0
foreach ($nome in $lista) {
  $nome = "$nome".Trim()
  if ($nome -notmatch '^(banco|anexos|env)-\d{4}-\d{2}-\d{2}(\.dump|\.tgz)?$') { continue }
  if (Test-Path $nome) { continue }
  & scp -p @opcoes "${Usuario}@${Servidor}:$Remoto/$nome" "$nome.parcial"
  if ($LASTEXITCODE -ne 0) {
    Remove-Item "$nome.parcial" -ErrorAction SilentlyContinue
    Write-Registro "ERRO: falha ao baixar $nome (scp codigo $LASTEXITCODE)"
    exit 1
  }
  Move-Item "$nome.parcial" $nome
  $novos++
}

$limite = (Get-Date).AddDays(-$Dias)
Get-ChildItem $Destino -File |
  Where-Object { $_.Name -match '^(banco|anexos|env)-' -and $_.LastWriteTime -lt $limite } |
  Remove-Item

$ultimo = Get-ChildItem $Destino -File -Filter 'banco-*.dump' | Sort-Object Name | Select-Object -Last 1
Write-Registro "ok: $novos arquivo(s) novo(s); backup do banco mais recente: $($ultimo.Name)"
