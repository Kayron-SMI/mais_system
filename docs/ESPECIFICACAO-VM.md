# Mais System – Especificação da máquina virtual (VM)

> Documento para a equipe de infraestrutura. A operação do dia a dia (subir, atualizar, backup, voltar versão, problemas) está em [OPERACAO-VM.md](OPERACAO-VM.md). Descreve a VM recomendada para rodar o Mais System em produção, o que ela precisa acessar na rede, como instalar do zero e como manter (backup, atualização, monitoramento).
> Funcionamento do sistema: [README.md](../README.md). Versão do sistema na data deste documento: 1.34.0 (03/12/2026).

## 1. Resumo

| Item | Mínimo | **Recomendado** |
|---|---|---|
| Sistema operacional | Linux 64 bits com Docker Engine | **Ubuntu Server 24.04 LTS** (ou Debian 12) |
| vCPU | 1 | **2** |
| Memória RAM | 2 GB | **4 GB** |
| Disco | 20 GB | **40 GB SSD** (thin provisioning serve) |
| Rede | IP fixo na rede interna | **IP fixo (ou reserva DHCP) + nome no DNS interno** (ex.: `maissystem.local`) |
| Portas de entrada | TCP 4000 (rede interna) | TCP 4000 só da rede interna; SSH (22) só da equipe de TI |
| Saída para a internet | GitHub, Docker Hub, npm, Voalle, SMTP | Idem (lista na seção 4) |
| Backup | Diário do banco e das imagens | Diário + snapshot semanal da VM |

Qualquer hipervisor serve (Proxmox, VMware, Hyper-V, XenServer). A VM **não** precisa de virtualização aninhada.

## 2. O que roda na VM

Tudo em contêineres Docker, definidos no [docker-compose.yml](../docker-compose.yml):

| Contêiner | O que é | Uso medido (em operação) |
|---|---|---|
| `db` | PostgreSQL 17 (Alpine) | ~50 MB de RAM, CPU < 1% |
| `app` | O sistema (Node.js 22, Express) na porta 4000 | ~30 MB de RAM, CPU < 1% |

O sistema é leve: o consumo em operação fica abaixo de 150 MB de RAM. A folga da especificação recomendada é para:
- o **sistema operacional** e o Docker (~500 MB);
- a **reconstrução** a cada versão nova (`docker build` + `npm ci`), que usa CPU e ~500 MB a 1 GB de RAM por 1 a 3 minutos;
- o **cache do PostgreSQL** e picos de uso (dashboards, muitas pessoas ao mesmo tempo);
- crescimento sem precisar mexer na VM.

Com 1 vCPU e 2 GB o sistema funciona, mas cada atualização fica mais lenta e sobra pouca margem.

## 3. Disco: quanto ocupa e quanto cresce

| O quê | Tamanho hoje | Crescimento |
|---|---|---|
| Ubuntu Server | ~5 GB | – |
| Imagens Docker (PostgreSQL, sistema) + cache de build | ~1,5 GB | Estável (imagens antigas são apagadas a cada atualização) |
| Banco de dados (volume `pedidos-sistemas_dados_banco`) | ~70 MB | Pequeno: alguns MB por mês (texto e histórico) |
| **Imagens anexadas** (volume `pedidos-sistemas_anexos`) | ~0 | **É o que mais cresce.** Até 8 MB por imagem (`UPLOAD_MAX_MB`), até 10 por envio |
| Logs do Docker | – | Limitar (seção 7.4) |
| Backups locais (se ficarem na VM) | – | ~ tamanho do banco + anexos × dias guardados |

**Estimativa dos anexos:** 100 demandas por semana com 2 prints de ~500 KB ≈ 100 MB por semana ≈ **5 GB por ano**. Com 40 GB, sobra espaço para vários anos. Acompanhe o uso de disco (seção 7.3) e aumente o disco quando passar de 70%.

Se possível, guarde os backups **fora** da VM (pasta da rede, NAS ou outro servidor).

## 4. Rede

### 4.1 Entrada
| Porta | De onde | Para quê |
|---|---|---|
| TCP **4000** | Rede interna (ex.: `172.20.0.0/16`) | Acesso ao sistema: `http://IP-DA-VM:4000`. Pode ser trocada com `PORTA_EXTERNA` no `.env` |
| TCP 22 | Só as máquinas da equipe de TI | Administração (SSH) |

O banco **não** fica exposto: só os contêineres falam com ele.

> **Atenção (Docker × ufw):** o Docker publica a porta 4000 direto no iptables, **passando por cima do ufw**. Para limitar quem acessa a porta 4000, use o firewall do hipervisor/da rede (ou as regras `DOCKER-USER` do iptables). Na rede interna, sem exposição à internet, o padrão é aceitável.

### 4.2 Saída (a VM precisa alcançar)
| Destino | Porta | Para quê |
|---|---|---|
| `github.com` | 443 | `git pull` para baixar as versões novas |
| `registry-1.docker.io`, `auth.docker.io`, `production.cloudflare.docker.com` | 443 | Imagens base do Docker (PostgreSQL, Node, docker-cli) |
| `registry.npmjs.org` | 443 | Dependências do sistema durante o build |
| `dl-cdn.alpinelinux.org` | 443 | Pacotes do sistema operacional das imagens, no build |
| Servidor da **Voalle** (ERP) | As portas de `VOALLE_AUTH_URL` e `VOALLE_BASE_URL` no `.env` (ex.: 45700 e 45715) | Integração: abrir solicitações, relatos, encerramento |
| Servidor de **e-mail** (SMTP) | `SMTP_PORT` (ex.: 587) | E-mails automáticos |
| Servidores de hora (NTP) e DNS | 123/UDP, 53 | Relógio certo (prazos, tokens da Voalle) e nomes |
| Repositórios do Ubuntu | 80/443 | Atualizações de segurança |

Se a rede usar proxy para a internet, configure o proxy no Docker (daemon e build) e no git; sem acesso ao GitHub/Docker Hub/npm, o sistema roda, mas não atualiza.

### 4.3 Endereço
- **IP fixo** (ou reserva no DHCP): é o endereço que todos vão usar e o que vai no `APP_URL` do `.env` (links dos e-mails).
- Recomendado: um nome no DNS interno (ex.: `maissystem.mi.local`) apontando para o IP, e usar o nome no `APP_URL`.
- HTTPS (opcional): um proxy reverso (Caddy ou Nginx) na frente da porta 4000, com `COOKIE_SECURE=true` no `.env`. Não faz parte da instalação padrão.

## 5. Software

| Item | Versão | Observação |
|---|---|---|
| Ubuntu Server | 24.04 LTS | Instalação mínima, com OpenSSH |
| Docker Engine + plugin Compose | Atual (instalado pelo script oficial) | **Não** use Docker Desktop na VM: é desnecessário e, em empresas maiores, exige licença paga |
| Git | O do Ubuntu | Para clonar o projeto e atualizar com `git pull` |
| Fuso horário | `America/Sao_Paulo` | Os contêineres já usam esse fuso; deixe a VM igual para os logs baterem |

Nada mais precisa ser instalado: Node.js e PostgreSQL rodam dentro dos contêineres.

## 6. Instalação do zero (Ubuntu)

> **Guia completo e detalhado:** [INSTALACAO.md](INSTALACAO.md), com Windows e Linux, a migração dos dados na ordem certa e os erros já encontrados com a solução de cada um. Abaixo, só o resumo.

Comandos no terminal da VM (SSH), com um usuário administrador.

```bash
# 1. Sistema atualizado, fuso e ferramentas
sudo apt update && sudo apt -y upgrade
sudo timedatectl set-timezone America/Sao_Paulo
sudo apt -y install git curl

# 2. Docker Engine + Compose (script oficial) e permissão para o seu usuário
curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker $USER
# saia e entre de novo no SSH para a permissão valer; confira:
docker compose version

# 3. Projeto
sudo git clone https://github.com/Kayron-SMI/mais_system.git /opt/mais-system
sudo chown -R $USER:$USER /opt/mais-system
cd /opt/mais-system

# 4. Configuração (.env): copie o .env do servidor atual (scp, pendrive) ou parta do modelo
cp .env.example .env
nano .env          # preencha; veja abaixo
chmod 600 .env     # só o dono lê (tem senhas)

# 5. Subir (primeira vez demora alguns minutos)
docker compose up -d --build
docker compose ps
```

No `.env`, além das senhas e credenciais (README, seção 12):
- `COMPOSE_PROFILES` **vazio**: a atualização é manual (`git pull` + `docker compose up -d --build`, veja [OPERACAO-VM.md](OPERACAO-VM.md) seção 2);
- `APP_URL=http://IP-OU-NOME-DA-VM:4000`;
- `POSTGRES_PASSWORD` preenchida **antes** da primeira subida;
- `SESSION_SECRET` longo e aleatório (ex.: `openssl rand -hex 32`).

O Docker Engine já sobe com a VM (serviço `docker` habilitado pelo script), e os contêineres usam `restart: unless-stopped`: ao reiniciar a VM, o sistema volta sozinho.

**Levar os dados de uma instalação existente** (no servidor antigo, na pasta do projeto):
```bash
docker compose exec -T db pg_dump -U pedidos -Fc -f /tmp/mais-system.dump mi_pedidos
docker compose cp db:/tmp/mais-system.dump ./mais-system.dump
docker compose cp app:/app/uploads ./mais-system-uploads
```
Copie os dois para `/opt/mais-system` na VM (ex.: `scp`) e, **antes** do passo 5:
```bash
docker compose up -d --wait db
docker compose cp ./mais-system.dump db:/tmp/mais-system.dump
docker compose exec -T db pg_restore -U pedidos -d mi_pedidos --no-owner /tmp/mais-system.dump
docker compose up -d --build
docker compose cp ./mais-system-uploads/. app:/app/uploads
docker compose exec -u root app chown -R node:node /app/uploads
```
Depois de conferir, apague as cópias (têm dados pessoais) e desligue o servidor antigo (`docker compose down`, sem `-v`), para a Voalle e os e-mails não receberem tudo em dobro.

## 7. Operação

### 7.1 Atualizações do sistema
Manuais, de propósito: a VM não atualiza sozinha. Quando sair versão nova, rode `git pull` e `docker compose up -d --build` em `/opt/mais-system`, depois de um backup. O passo a passo, com as conferências e o caminho de volta, está em [OPERACAO-VM.md](OPERACAO-VM.md) (seções 2 e 5). Não edite arquivos em `/opt/mais-system` (exceto o `.env`): a alteração local impede o `git pull`.

### 7.2 Backup diário
Crie `/usr/local/bin/backup-mais-system.sh`:
```bash
#!/bin/sh
# Backup diário do Mais System: banco (pg_dump) e imagens anexadas. Guarda 30 dias.
set -e
DESTINO=/var/backups/mais-system      # de preferência, uma pasta de rede montada
DIA=$(date +%F)
mkdir -p "$DESTINO"
cd /opt/mais-system
docker compose exec -T db pg_dump -U pedidos -Fc mi_pedidos > "$DESTINO/banco-$DIA.dump"
docker run --rm -v pedidos-sistemas_anexos:/dados:ro -v "$DESTINO":/b alpine tar czf "/b/anexos-$DIA.tgz" -C /dados .
find "$DESTINO" -name 'banco-*.dump' -mtime +30 -delete
find "$DESTINO" -name 'anexos-*.tgz' -mtime +30 -delete
```
E agende às 2h:
```bash
sudo chmod +x /usr/local/bin/backup-mais-system.sh
echo '0 2 * * * root /usr/local/bin/backup-mais-system.sh >> /var/log/backup-mais-system.log 2>&1' | sudo tee /etc/cron.d/backup-mais-system
```
Restaurar: mesmos comandos de *Levar os dados* (seção 6), com `--clean --if-exists` no `pg_restore` se o banco já tiver dados. **Teste a restauração** de vez em quando numa VM de teste. Complemente com **snapshot semanal da VM** no hipervisor.

### 7.3 Monitoramento
**O próprio sistema vigia a VM:** a cada hora mede disco e memória e avisa os **administradores do sistema** (sino + e-mail) quando o disco passa de **80%** (atenção) ou **90%** (crítico), quando o ritmo de crescimento indica que o disco chega a 90% em até **60 dias**, e quando a memória passa de **90%** em duas medições seguidas. A tela *Servidor* (menu do admin) mostra os números, o crescimento por mês e quantos dias faltam até o limite. Limites ajustáveis no `.env` (`ALERTA_*`); detalhes no README, seção 3.7. Para os e-mails chegarem, o SMTP precisa estar configurado.

Esse alerta depende do próprio sistema estar no ar. Para saber se ele **caiu**, use uma checagem de fora (abaixo).

| O que olhar | Comando | Alerta quando |
|---|---|---|
| Contêineres no ar | `docker compose ps` | Algum diferente de *Up* (o `db` deve estar *healthy*) |
| Erros do sistema | `docker compose logs --tail 100 app` | Erros repetidos |
| Disco | `df -h /` e `docker system df` | Acima de 70% |
| Memória | `free -h` e `docker stats --no-stream` | Swap em uso constante |
| Sistema respondendo | `curl -s -o /dev/null -w '%{http_code}' http://localhost:4000/login` | Diferente de 200 |

Se houver ferramenta de monitoramento (Zabbix, Uptime Kuma etc.), basta checar `http://IP-DA-VM:4000/login` (HTTP 200) e o disco.

### 7.4 Limite dos logs do Docker
Para os logs não encherem o disco, crie `/etc/docker/daemon.json`:
```json
{ "log-driver": "json-file", "log-opts": { "max-size": "10m", "max-file": "5" } }
```
e rode `sudo systemctl restart docker` (vale para contêineres criados depois; rode `docker compose up -d --force-recreate` uma vez).

### 7.5 Segurança
- SSH só com chave, sem login de root por senha; acesso só da equipe de TI.
- Atualizações de segurança automáticas do Ubuntu: `sudo apt -y install unattended-upgrades`.
- Quem está no grupo `docker` tem, na prática, acesso de administrador à VM: só a equipe de TI.
- O `.env` tem as senhas (banco, sessão, SMTP, Voalle): permissão `600`, nunca no Git nem em e-mail.
- A VM não deve ficar exposta à internet. Acesso de fora, só por VPN.
- Quem pode fazer push no `main` do GitHub não publica sozinho na VM (a atualização é manual), mas é de lá que sai o código que você baixa: mantenha o acesso ao repositório restrito.

## 8. Checklist de entrega da VM
- [ ] Ubuntu Server 24.04 LTS, 2 vCPU, 4 GB RAM, 40 GB SSD, fuso `America/Sao_Paulo`, NTP ativo
- [ ] IP fixo (ou reserva) e, se possível, nome no DNS interno
- [ ] Porta 4000 liberada para a rede interna; SSH só para a TI
- [ ] Saída liberada para GitHub, Docker Hub, npm, Alpine, Voalle e SMTP (seção 4.2)
- [ ] Docker Engine + Compose instalados; `docker compose version` funcionando
- [ ] Projeto em `/opt/mais-system`, `.env` preenchido (com `COMPOSE_PROFILES` vazio) e `chmod 600`
- [ ] `docker compose ps` com `db` e `app` no ar; `http://IP:4000` abrindo de outro PC
- [ ] Backup diário agendado e um teste de restauração feito
- [ ] Limite de logs do Docker configurado
- [ ] Servidor antigo desligado (se houver)
