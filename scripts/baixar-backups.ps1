# Baixa para este PC os backups diarios gerados no servidor por scripts/backup-vm.sh.
# Copia os arquivos que ainda nao existem aqui (e sempre os de hoje) e apaga os locais com mais de $Dias dias.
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

# Sempre o OpenSSH do Windows (o do Git pode vir antes no PATH so em algumas sessoes)
$pastaSsh = "$env:WINDIR\System32\OpenSSH"
$ssh = if (Test-Path "$pastaSsh\ssh.exe") { "$pastaSsh\ssh.exe" } else { 'ssh' }
$scp = if (Test-Path "$pastaSsh\scp.exe") { "$pastaSsh\scp.exe" } else { 'scp' }
$opcoes = @('-i', $Chave, '-o', 'BatchMode=yes', '-o', 'StrictHostKeyChecking=accept-new', '-o', 'ConnectTimeout=20')

# -n: nao espera nada pela entrada (sem ele o ssh trava quando roda pelo Agendador de Tarefas)
$lista = & $ssh -n @opcoes "$Usuario@$Servidor" "ls -1 $Remoto"
if ($LASTEXITCODE -ne 0) {
  Write-Registro "ERRO: nao foi possivel listar os backups no servidor (ssh codigo $LASTEXITCODE)"
  exit 1
}

# Baixa com nome relativo, de dentro da pasta: o scp confunde "C:" com o nome de um servidor
Set-Location $Destino
$novos = 0
foreach ($nome in $lista) {
  $nome = "$nome".Trim()
  if ($nome -notmatch '^(backup|banco|anexos|env)-\d{4}-\d{2}-\d{2}(\.zip|\.dump|\.tgz)?$') { continue }
  # Os de hoje sempre baixam de novo: um backup manual no servidor substitui o do dia com o mesmo nome
  if ((Test-Path $nome) -and ($nome -notmatch (Get-Date -Format 'yyyy-MM-dd'))) { continue }
  $null | & $scp -p @opcoes "${Usuario}@${Servidor}:$Remoto/$nome" "$nome.parcial"
  if ($LASTEXITCODE -ne 0) {
    Remove-Item "$nome.parcial" -ErrorAction SilentlyContinue
    Write-Registro "ERRO: falha ao baixar $nome (scp codigo $LASTEXITCODE)"
    exit 1
  }
  Move-Item "$nome.parcial" $nome -Force
  $novos++
}

$limite = (Get-Date).AddDays(-$Dias)
Get-ChildItem $Destino -File |
  Where-Object { $_.Name -match '^(backup|banco|anexos|env)-' -and $_.LastWriteTime -lt $limite } |
  Remove-Item

$ultimo = Get-ChildItem $Destino -File | Where-Object { $_.Name -match '^backup-\d{4}-\d{2}-\d{2}\.zip$' } | Sort-Object Name | Select-Object -Last 1
Write-Registro "ok: $novos arquivo(s) novo(s); backup mais recente: $($ultimo.Name)"
