# Mais System – Operação da VM (passo a passo)

> **Para quem opera o sistema.** Este guia cobre o dia a dia na VM Ubuntu: subir o sistema, atualizar, mudar configurações, fazer backup, voltar uma versão, resolver problemas.
> Ele pressupõe o modo **manual**: não há atualizador automático (`COMPOSE_PROFILES` vazio). Quem atualiza é você, com `git pull` e `docker compose up -d --build`.
> A especificação da máquina (recursos, rede, portas) está em [ESPECIFICACAO-VM.md](ESPECIFICACAO-VM.md). A referência completa das variáveis está no README, seção 12.

---

## 0. Antes de começar

**Onde está cada coisa na VM**

| O que | Onde | Observação |
|---|---|---|
| Código do sistema (clone do Git) | `/opt/mais-system` | Não edite arquivos aqui (veja a seção 10) |
| Configuração e senhas | `/opt/mais-system/.env` | Só o dono lê (`chmod 600`). Nunca vai para o Git |
| Banco de dados | Volume Docker `pedidos-sistemas_dados_banco` | Dentro do Docker, não é uma pasta comum |
| Imagens anexadas (prints) | Volume Docker `pedidos-sistemas_anexos` | Idem |
| Backups | Pasta `BACKUP_DESTINO` do `.env` (padrão `/var/backups/mais-system`; na VM atual, `/home/sistema/backups`) | Criados por `scripts/backup-vm.sh` (seção 6) |
| Log do backup | `/var/log/backup-mais-system.log` | |

**Comandos que você vai usar sempre:** todos rodam **dentro de `/opt/mais-system`**. Entre nela antes:

```bash
cd /opt/mais-system
```

**Acesso:** entre por SSH com seu usuário. Se um comando `docker` der erro de permissão, veja a seção 9 (*permission denied*).

**Endereço do sistema:** `http://IP-DA-VM:4000`. Dentro da própria VM, `http://localhost:4000/login` deve responder `200`.

---

## 1. Primeira subida (VM zerada)

O passo a passo completo, do zero (Windows e Linux), com a migração dos dados e a lista de erros conhecidos, está em [INSTALACAO.md](INSTALACAO.md). A VM atual foi montada em `/home/sistema/mais_system`: nela, troque `/opt/mais-system` por esse caminho nos comandos deste guia. Resumo do que precisa estar pronto antes de subir:

1. Docker e o plugin Compose instalados: `docker compose version` mostra a versão.
2. Seu usuário está no grupo `docker`: `docker ps` funciona **sem** `sudo`.
3. Projeto clonado em `/opt/mais-system`.
4. `.env` criado, preenchido e com `chmod 600 .env`.
5. `docker compose up -d --build` executado.

Confira no `.env`, antes de subir (valores que não podem ficar vazios ou de exemplo):

| Variável | Por que importa |
|---|---|
| `POSTGRES_PASSWORD` | Obrigatória. Vale a partir da **primeira** subida (veja a seção 4.3) |
| `SESSION_SECRET` | Longa e aleatória: `openssl rand -hex 32` |
| `APP_URL` | Endereço que aparece nos links dos e-mails: `http://IP-DA-VM:4000` |
| `ADMIN_EMAIL` / `ADMIN_SENHA` | Criam o primeiro administrador, **só se o banco estiver vazio** |
| `COMPOSE_PROFILES` | **Vazio** (modo manual). Se estiver `atualizacao`, o atualizador sobe junto |
| `SMTP_*` | Para os e-mails saírem. Sem isso, o sistema funciona, mas não envia e-mail |

Depois de subir:

```bash
docker compose ps          # db (healthy), app (Up)
docker compose logs --tail 30 app
curl -s -o /dev/null -w '%{http_code}\n' http://localhost:4000/login   # deve mostrar 200
```

Entre em `http://IP-DA-VM:4000` com o `ADMIN_EMAIL` do `.env`, e troque a senha em **Minha conta**.

---

## 2. Atualizar o sistema (rotina)

Faça quando houver versão nova no GitHub (o histórico de alterações do README diz o que mudou). O sistema lembra os administradores dessa rotina periodicamente, com os comandos na tela (*Administração > Manutenção*; intervalo configurável, padrão 30 dias). Tempo típico: 2 a 5 minutos, com o sistema fora do ar só nos segundos em que o contêiner novo sobe.

**Passo 1 – Backup antes de tudo** (obrigatório para atualização que mexe no banco):

```bash
sudo sh /opt/mais-system/scripts/backup-vm.sh
```

A última linha diz `ok:` com o tamanho do backup (`.zip`) e a pasta onde ficou.

**Passo 2 – Ver onde está e o que está vindo:**

```bash
cd /opt/mais-system
git status                  # tem que dizer "nothing to commit" (sem arquivo modificado)
git log -1 --oneline        # versão atual
git fetch origin && git log HEAD..origin/main --oneline   # o que vem de novo
```

Se o `git status` mostrar arquivo modificado, **pare** e veja a seção 9 (*local changes would be overwritten*). Não force nada.

**Passo 3 – Baixar a versão nova:**

```bash
git pull
git log -1 --oneline        # confirma o commit novo
```

**Passo 4 – Verificar se há variável nova no `.env`:**

Uma versão pode criar variável nova. Este comando lista as que estão no modelo e faltam no seu `.env`:

```bash
comm -13 <(grep -oE '^[A-Z_]+' .env | sort) <(grep -oE '^[A-Z_]+' .env.example | sort)
```

Se aparecer alguma, copie a linha do `.env.example` para o `.env`, preencha (README, seção 12) e siga para o passo 5. Se não aparecer nada, siga direto.

**Passo 5 – Reconstruir e subir:**

```bash
docker compose up -d --build
docker compose ps
```

**Passo 6 – Limpar imagens antigas** (sem isso o disco enche aos poucos):

```bash
docker image prune -f
```

**Passo 7 – Conferir:**

```bash
curl -s -o /dev/null -w '%{http_code}\n' http://localhost:4000/login   # 200
grep '"version"' package.json                                          # versão nova
docker compose logs --tail 30 app                                      # sem erro em vermelho
```

Entre no sistema e abra uma demanda, para ter certeza de que a tela carrega. A **versão aparece no rodapé do menu lateral** (ex.: *v1.40.0*): ela tem que ser a do último item do histórico do README. Se ainda mostrar a antiga, faltou o `--build` do passo 5.

### Se a atualização der errado

- **Build falhou** (`docker compose up -d --build` terminou com erro): o contêiner antigo continua no ar, porque o Compose só troca depois que o novo fica pronto. Leia a mensagem do erro, corrija (geralmente rede ou DNS, veja a seção 9) e rode o passo 5 de novo.
- **O sistema subiu mas dá erro:** volte a versão (seção 5), **com restauração do backup só se o problema for no banco** (seção 6.3).

---

## 3. Mudar configuração (`.env`)

**Passo a passo:**

```bash
cd /opt/mais-system
cp .env ~/env-antes-$(date +%F).bak      # guarda uma cópia antes de mexer (fora da pasta do Git)
nano .env                                # faça a mudança
docker compose up -d                     # recria o contêiner com os novos valores
docker compose ps
```

Atenção:

- **`docker compose restart app` não basta.** Ele reinicia o contêiner, mas não relê o `.env`. Use `docker compose up -d`.
- **A cópia `~/env-antes-*.bak` tem as mesmas senhas.** Apague quando não precisar mais, e restrinja a permissão: `chmod 600 ~/env-antes-*.bak`.
- Mudar `APP_URL` muda os links dos e-mails, não o endereço de acesso.

### 3.1 Mudar a senha do banco

`POSTGRES_PASSWORD` só vale na **primeira** criação do banco. Se você mudar só o `.env`, o sistema não conecta mais. Para trocar de verdade:

```bash
cd /opt/mais-system
docker compose exec -T db psql -U pedidos -d mi_pedidos -c "ALTER USER pedidos PASSWORD 'NOVA_SENHA';"
nano .env                                # troque POSTGRES_PASSWORD pela mesma NOVA_SENHA
docker compose up -d
docker compose ps
```

Use uma senha sem aspas simples e sem espaço, para não quebrar o comando. Guarde a nova senha no gestor de senhas da equipe.

---

## 4. Parar, iniciar e reiniciar

| Quero... | Comando | Efeito |
|---|---|---|
| Pausar o sistema (rápido, mantém tudo) | `docker compose stop` | Para os contêineres. Volta com `docker compose start` |
| Desligar o sistema (remove os contêineres) | `docker compose down` | Os **dados continuam** nos volumes. Volta com `docker compose up -d` |
| Reiniciar só o sistema | `docker compose restart app` | Não relê o `.env` |
| Reiniciar a VM | `sudo reboot` | Depois, o sistema sobe sozinho (`restart: unless-stopped`). Confira com `docker compose ps` |

**Nunca rode `docker compose down -v`.** O `-v` apaga os volumes: o banco e os anexos somem. Não há desfazer.

### 4.1 Depois de reiniciar a VM

```bash
docker compose ps        # db (healthy), app (Up)
```

Se algum estiver parado, rode `docker compose up -d`. Se não subir, veja os logs (seção 8).

---

## 5. Voltar para uma versão anterior

Use quando a versão nova tem um problema grave e a correção ainda não saiu.

**Passo 1 – Backup** (seção 6.1). Sempre.

**Passo 2 – Achar o commit da versão anterior:**

```bash
cd /opt/mais-system
git log --oneline -10
```

Cada linha é um commit com o número da versão (`Mais System v1.35.2 – ...`). Escolha a versão para a qual quer voltar e copie o código curto (ex.: `1d13300`).

**Passo 3 – Voltar e reconstruir:**

```bash
git checkout 1d13300                     # troque pelo código escolhido
docker compose up -d --build
```

O `git checkout` deixa a pasta **"solta" nesse commit**. Isso é esperado.

**Passo 4 – Voltar para a versão mais nova**, quando a correção sair:

```bash
git switch main
git pull
docker compose up -d --build
```

Regras para não se perder:

- Não use `git reset --hard` na pasta do servidor.
- Não edite arquivo na pasta enquanto estiver em versão antiga. Com `git switch main` e `git pull` a pasta volta ao normal.
- O banco **não volta** com o código. O esquema é só acrescentado a cada versão, então a versão antiga geralmente funciona com os dados novos. Se a versão nova gravou algo errado no banco, restaure o backup (seção 6.3).

---

## 6. Backup e restauração

O backup diário é feito por [scripts/backup-vm.sh](../scripts/backup-vm.sh), agendado às 2h, e copiado para o PC todo dia ([INSTALACAO.md](INSTALACAO.md), parte I). Esta seção explica como **usar** o backup. Nos comandos, troque `PASTA-DOS-BACKUPS` pelo `BACKUP_DESTINO` do `.env` (na VM atual, `/home/sistema/backups`).

### 6.1 Fazer um backup agora

```bash
sudo sh /opt/mais-system/scripts/backup-vm.sh
sudo ls -lh PASTA-DOS-BACKUPS | tail -4
```

Dois arquivos por dia: `backup-AAAA-MM-DD.zip` (banco + prints, o mesmo da tela *Administração > Backup*) e `env-AAAA-MM-DD` (cópia do `.env`, com as senhas).

Só precisa do banco e dos prints, sem o `.env`? Pela tela: *Administração > Backup > Baixar backup agora*.

### 6.2 Conferir se o backup diário está rodando

```bash
sudo tail -20 /var/log/backup-mais-system.log          # cada dia termina com "ok:"; erros aparecem aqui
sudo ls -lt PASTA-DOS-BACKUPS | head -5                 # arquivos de hoje
```

Se o arquivo de hoje não existir, rode o backup à mão (6.1) e veja a causa no log.

O log só é criado na primeira execução automática (às 2h): antes disso, `tail` responde *No such file or directory*, o que é normal. O backup rodado à mão mostra o resultado na tela, não no log. Para conferir se o agendador está ligado: `systemctl is-active cron` (deve mostrar `active`).

### 6.3 Restaurar um backup (banco + prints)

Use quando o banco ficou com dado errado e você precisa voltar a um ponto.

**Atenção:** a restauração substitui os dados atuais pelos do backup. Tudo o que foi feito depois daquele backup se perde, e todos saem do sistema. Avise a equipe antes. O sistema guarda sozinho uma cópia do estado atual (`antes-de-restaurar-...zip`), listada na tela *Backup* para desfazer.

**Pela tela (recomendado):** *Administração > Backup > Restaurar de um arquivo…*, escolha o `.zip` (ex.: o `backup-AAAA-MM-DD.zip` baixado no PC), digite **RESTAURAR** e confirme.

**Pelo terminal** (quando a tela não abre):

```bash
cd /opt/mais-system
sudo cp PASTA-DOS-BACKUPS/backup-AAAA-MM-DD.zip /tmp/restaurar.zip && sudo chmod 644 /tmp/restaurar.zip
docker compose cp /tmp/restaurar.zip app:/tmp/restaurar.zip
sudo rm -f /tmp/restaurar.zip
docker compose exec app node scripts/restaurar.js /tmp/restaurar.zip               # só confere
docker compose exec app node scripts/restaurar.js /tmp/restaurar.zip --confirmar   # restaura
docker compose exec -u root app rm -f /tmp/restaurar.zip
```

Confira depois: entre no sistema e veja uma demanda conhecida, com imagem.

### 6.4 Backups no formato antigo (`banco-...dump` e `anexos-...tgz`)

Feitos até a v1.38.2. Não são aceitos pela tela: restaure pela [INSTALACAO.md, parte E.5](INSTALACAO.md#e5-backup-no-formato-antigo-dump-antes-da-v1390).

### 6.5 Teste de restauração (faça uma vez por trimestre)

Um backup que nunca foi restaurado não é garantia. Numa **VM de teste** (ou num PC da equipe, com o Docker), restaure o `.zip` do dia (6.3) e confira que o sistema abre com os dados. Anote a data do teste.

### 6.6 Guardar cópia fora da VM

O script guarda 30 dias **na própria VM**. Se a VM falhar, o backup vai junto. Por isso:
- aponte `DESTINO` do script para uma pasta de rede montada, se a infraestrutura tiver;
- faça snapshot semanal da VM no hipervisor.

---

## 7. Rotina de manutenção

| Quando | O que fazer | Como |
|---|---|---|
| **Todo dia** | Conferir o backup da madrugada | Seção 6.2 (ou responder ao alerta do sistema) |
| **Todo dia** | Ler os alertas do sistema | Menu *Servidor* (admin) e o sino de notificações |
| **Semanal** | Ver o espaço em disco | `df -h /` e `docker system df` |
| **Semanal** | Ver o status dos contêineres | `docker compose ps` |
| **Quando sair versão nova** | Atualizar | Seção 2 |
| **Mensal** | Atualizar o Ubuntu | `sudo apt update && sudo apt -y upgrade` |
| **Mensal** | Ver se a VM pede reinício | `[ -f /var/run/reboot-required ] && echo "precisa reiniciar"` |
| **Mensal** | Limpar imagens e cache do Docker sem uso | `docker image prune -f && docker builder prune -f` |
| **Trimestral** | Teste de restauração | Seção 6.5 |
| **Trimestral** | Revisar quem tem acesso SSH e ao repositório | Quem sai da equipe perde o acesso no mesmo dia |

Para reinício após atualização do Ubuntu: reinicie em horário sem uso (a seção 4 explica que o sistema sobe sozinho). Avise a equipe antes.

---

## 8. Ver o que está acontecendo

```bash
docker compose ps                              # estado dos contêineres
docker compose logs -f app                     # logs do sistema, ao vivo (Ctrl+C sai)
docker compose logs --tail 100 app             # últimas 100 linhas
docker compose logs --tail 50 db               # logs do banco
docker stats --no-stream                       # CPU e memória de cada contêiner
df -h /                                        # espaço livre no disco
free -h                                        # memória
```

Os e-mails que o sistema tenta enviar aparecem nos logs do `app` (quando o SMTP não está configurado, o sistema só registra).

---

## 9. Problemas comuns

| Sintoma | Causa mais provável | O que fazer |
|---|---|---|
| `Defina POSTGRES_PASSWORD no .env` ao subir | `.env` não existe ou a variável está vazia | `ls -l .env` e confira a variável |
| `permission denied while trying to connect to the Docker daemon socket` | Seu usuário ainda não está no grupo `docker` | `sudo usermod -aG docker $USER`, depois saia e entre de novo no SSH |
| `git pull` diz *Your local changes would be overwritten* | Alguém editou arquivo na pasta do servidor | `git status` para ver o arquivo. Se a alteração não for desejada, `git checkout -- NOME_DO_ARQUIVO` e rode `git pull` de novo. **Não** use `git reset --hard` sem ver antes o que se perde |
| `git pull` pede usuário e senha | O repositório ficou privado (hoje ele é público) e não há credencial salva | Crie um token de leitura no GitHub (*Contents: Read-only*, só este repositório), informe-o como senha no `git pull` e salve com `git config --global credential.helper store` |
| `git pull` diz *You are not currently on a branch* | A pasta está numa versão antiga (seção 5) | `git switch main` e depois `git pull` |
| `docker compose ps` mostra `app` reiniciando | Erro ao iniciar, geralmente o banco não está pronto ou o `.env` tem valor errado | `docker compose logs --tail 100 app` e procure a primeira linha de erro |
| `app` diz erro de autenticação no banco | `POSTGRES_PASSWORD` no `.env` diferente da senha real do banco | Seção 3.1 |
| Porta 4000 já em uso | Outro programa usando a porta | `sudo ss -ltnp \| grep 4000` e pare o programa, ou troque `PORTA_EXTERNA` no `.env` e rode `docker compose up -d` |
| Página não abre de outro PC | Firewall da VM ou da rede | `sudo ufw status` (a 4000 precisa estar liberada para a rede interna) e confira com a TI da rede |
| Build falha ao baixar imagem ou pacote | Sem acesso à internet, DNS ou proxy | Teste `curl -I https://registry-1.docker.io/v2/` e `curl -I https://registry.npmjs.org`. Se não responder, fale com a TI (spec. seção 4.2) |
| Build falha com "no space left on device" | Disco cheio | Seção 7 (`docker image prune -f`, `docker builder prune -f`). **Não** use `docker volume prune`, que pode apagar volumes sem contêiner (o banco, se estiver parado) |
| E-mails não chegam | SMTP errado ou porta bloqueada | Confira `SMTP_*` no `.env` e a saída para a porta do SMTP (spec. seção 4.2) |
| Integração com a Voalle falha | Sem acesso à Voalle ou credencial errada | A tela da integração mostra o erro. O histórico de chamadas fica na tabela `voalle_logs` |
| Alerta de disco ou memória no sistema | Crescimento normal ou falta de espaço | Seção 7 e README, seção 3.7 (margem para crescer) |
| Depois de reiniciar a VM o sistema não abriu | Contêineres parados | `docker compose up -d` e veja `docker compose ps` |

Se o problema não estiver aqui, colete as informações abaixo antes de pedir ajuda:

```bash
cd /opt/mais-system
git log -1 --oneline
docker compose ps
docker compose logs --tail 100 app > /tmp/log-app.txt
```

Envie o arquivo **sem o `.env`** e sem partes com senha ou CPF. Nunca mande senha, chave ou token pelo chat.

---

## 10. Regras de ouro

1. **Backup antes de atualizar, de restaurar e de mexer no banco.**
2. **Nunca edite código dentro de `/opt/mais-system`.** Mudanças no código são feitas no desenvolvimento e entram pelo `git pull`.
3. **Nunca rode `docker compose down -v`** nem `docker volume prune`.
4. **Nunca coloque senha, chave ou token em arquivo do Git, no chat ou em e-mail.**
5. **Depois de mudar o `.env`, use `docker compose up -d`**, não só `restart`.
6. **Confira o resultado** (`docker compose ps`, `curl` do login, abrir o sistema) depois de cada operação.
7. **Avise a equipe** antes de qualquer parada, restauração ou reinício.
