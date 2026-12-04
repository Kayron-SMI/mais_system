# Mais System – Instalar do zero e mudar de máquina

> **Para quem vai montar o sistema numa máquina nova**: um PC Windows para testar, ou uma VM Linux (Ubuntu) para produção.
> Siga na ordem e copie os comandos exatamente como estão. Cada passo diz como conferir se deu certo.
> Este guia foi escrito a partir da migração de 04/12/2026, que teve vários tropeços. A [parte F](#parte-f--erros-que-já-aconteceram-e-a-solução) lista cada erro e a solução.
>
> Depois de instalado: operação do dia a dia (atualizar, backup, voltar versão) em [OPERACAO-VM.md](OPERACAO-VM.md). Recursos da VM (CPU, disco, rede) em [ESPECIFICACAO-VM.md](ESPECIFICACAO-VM.md). Todas as variáveis do `.env` estão no README, seção 12.

---

## Sumário

- [Parte A – Entenda antes de começar](#parte-a--entenda-antes-de-começar)
- [Parte B – Regras que evitam os erros conhecidos](#parte-b--regras-que-evitam-os-erros-conhecidos)
- [Parte C – Instalar no Windows (PC de teste)](#parte-c--instalar-no-windows-pc-de-teste)
- [Parte D – Instalar no Linux (VM de produção)](#parte-d--instalar-no-linux-vm-de-produção)
- [Parte E – Levar os dados de uma máquina para outra](#parte-e--levar-os-dados-de-uma-máquina-para-outra)
- [Parte F – Erros que já aconteceram e a solução](#parte-f--erros-que-já-aconteceram-e-a-solução)
- [Parte G – Fluxo de trabalho: testar no PC e subir para a VM](#parte-g--fluxo-de-trabalho-testar-no-pc-e-subir-para-a-vm)
- [Parte H – Checklist da mudança de máquina](#parte-h--checklist-da-mudança-de-máquina)
- [Parte I – Backup diário com cópia no PC](#parte-i--backup-diário-com-cópia-no-pc)

---

## Parte A – Entenda antes de começar

O sistema tem **quatro partes**. Mudar de máquina é levar cada uma delas:

| Parte | Onde fica | Como vai para a máquina nova |
|---|---|---|
| **Código** | GitHub: `https://github.com/Kayron-SMI/mais_system.git` | `git clone` (nunca ZIP, veja a parte B) |
| **Configuração e senhas** (`.env`) | Arquivo `.env` na pasta do projeto. **Não** está no GitHub | Copiado à mão (SFTP, pendrive, pasta de rede). Nunca por e-mail ou chat |
| **Banco de dados** (demandas, usuários, histórico) | Volume Docker `pedidos-sistemas_dados_banco` | Juntos, num único **backup `.zip`**: gerado na antiga (*Administração > Backup > Baixar backup agora*) e restaurado na nova (parte E) |
| **Imagens anexadas** (prints) | Volume Docker `pedidos-sistemas_anexos` | (mesmo `.zip` acima) |

**Como o sistema roda:** pelo Docker, em dois contêineres.
- `db`: o banco PostgreSQL.
- `app`: o sistema em Node.js, na porta 4000.

Não é preciso instalar Node.js nem PostgreSQL na máquina para rodar o sistema: tudo vem dentro dos contêineres.

**Ao ligar, o sistema:**
- cria ou atualiza as tabelas sozinho (aplica `db/schema.sql`);
- cria o primeiro administrador (`ADMIN_EMAIL`/`ADMIN_SENHA` do `.env`), **só se o banco estiver vazio**.

**Na migração:** ligue o sistema na máquina nova (ele cria um banco vazio) e **depois** restaure o `.zip` (parte E). A restauração apaga o banco novo e põe o do backup no lugar, com as imagens. Só o formato antigo de backup (`.dump`, antes da v1.39.0) exigia restaurar antes de ligar (parte E.5).

**Nomes que não mudam:** o projeto Docker se chama sempre `pedidos-sistemas` (definido no `docker-compose.yml`), qualquer que seja o nome da pasta. O banco se chama `mi_pedidos` e o usuário do banco é `pedidos`.

---

## Parte B – Regras que evitam os erros conhecidos

Cada regra abaixo veio de um erro real da migração de 04/12/2026.

1. **Baixe o código sempre com `git clone`. Nunca com ZIP.**
   - O ZIP feito no Windows criou uma pasta a mais dentro da outra.
   - Os arquivos vieram com permissões erradas, e o sistema respondia *Internal Server Error*.
   - Sem o Git, não dá para atualizar com `git pull`.
2. **No Linux, cole os comandos direto no terminal. Não crie scripts (`.sh`) no Windows nem no `nano` colando texto do Windows.**
   - O Windows termina as linhas com um caractere a mais (`\r`), e o Linux não entende.
   - Os sintomas foram `$'\r': command not found` e uma pasta chamada `mais_system$'\r'`.
3. **Instale o Docker pelo script oficial (`get.docker.com`), não pelos pacotes do Ubuntu.** O pacote `docker-compose-plugin` não existe no repositório padrão do Ubuntu.
4. **Faça o backup pelo próprio sistema: o `.zip` de *Administração > Backup*.** Pela linha de comando no Windows, gere o arquivo **dentro do contêiner** e copie com `docker compose cp`.
   - O `>` do PowerShell estraga arquivos binários: ele converte o conteúdo para outro formato.
   - Na restauração apareceu `invalid byte sequence for encoding "UTF8": 0xff`.
5. **Não use backup `.sql` de texto.** O `.zip` leva o banco no formato `-Fc`, restaurado com `pg_restore`, que respeita a ordem das tabelas.
6. **Comandos de restauração rodam dentro do contêiner.** O arquivo precisa ser copiado para dentro antes, com `docker compose cp`. Se não for, aparece `could not open input file` ou *arquivo não encontrado*.
7. **Com o `.zip`, restaure depois de ligar o sistema** (parte E.3): a restauração limpa o banco antes. Backup antigo em `.dump`: [parte E.5](#e5-backup-no-formato-antigo-dump-antes-da-v1390).
8. **Pare o sistema (`docker compose stop app`) antes de apagar ou recriar o banco.** Se não parar, aparece `terminating connection due to administrator command` e o app fica reiniciando.
9. **A máquina nova precisa de uma versão do código igual ou mais nova que a da máquina antiga.** Com código mais antigo que o banco, o sistema não liga (ex.: `check constraint "eventos_tipo_check" ... is violated`).
10. **Ajuste o `APP_URL` do `.env` para o endereço da máquina nova.** É o endereço que aparece nos links dos e-mails.
11. **Desligue o sistema na máquina antiga depois da migração.** Com as duas ligadas, os avisos de prazo saem em dobro e as duas mexem na Voalle.
12. **Nunca rode `docker compose down -v` nem `docker volume prune`.** Eles apagam o banco e os anexos, sem desfazer.

---

## Parte C – Instalar no Windows (PC de teste)

Use para testar alterações antes de subir para a VM. Com esta configuração, **só o próprio PC acessa** o sistema.

### C.1 Instalar os programas (uma vez)

1. **Git for Windows:** https://git-scm.com/download/win. Instale com as opções padrão.
2. **Docker Desktop:** https://www.docker.com/products/docker-desktop/.
   - Na instalação, deixe marcado *Use WSL 2*.
   - Se o instalador pedir, abra o **PowerShell como administrador**, rode `wsl --install` e reinicie o PC.
   - Abra o Docker Desktop e espere aparecer *Engine running*.
3. **Node.js 20 ou mais novo** (só para desenvolver e rodar `npm run check`): https://nodejs.org (versão LTS).

**Conferir:** abra um PowerShell **novo** e rode:

```powershell
git --version
docker --version
docker compose version
node --version
```

Os quatro precisam mostrar uma versão. Se `docker` não for encontrado, abra o Docker Desktop e espere ele terminar de iniciar.

### C.2 Baixar o projeto

```powershell
cd $HOME\Documents
mkdir GitHub -Force
cd GitHub
git clone https://github.com/Kayron-SMI/mais_system.git "MI Systems"
cd "MI Systems"
npm ci
```

O `npm ci` instala as dependências para rodar `npm run check` no PC. O Docker não precisa dele.

### C.3 Criar o `.env`

**Se você tem o `.env` de outra máquina:** copie para a pasta `MI Systems` com o nome exato `.env`.

**Se vai começar do zero:**

```powershell
copy .env.example .env
notepad .env
```

Ajuste estas linhas para o PC de teste:

```
PORTA_EXTERNA=127.0.0.1:4000
APP_URL=http://localhost:4000
COMPOSE_PROFILES=
```

- `PORTA_EXTERNA=127.0.0.1:4000`: só o próprio PC abre o sistema. Ninguém da rede consegue acessar.
- `POSTGRES_PASSWORD`, `SESSION_SECRET`, `ADMIN_EMAIL` e `ADMIN_SENHA` precisam ter valor. No PC de teste podem ser senhas simples.
- Sobre `SMTP_*` e `VOALLE_*`, veja os cuidados da [parte G](#parte-g--fluxo-de-trabalho-testar-no-pc-e-subir-para-a-vm). Com eles preenchidos, o PC manda e-mail de verdade e abre protocolo de verdade na Voalle.

### C.4 Subir

```powershell
docker compose up -d --build
docker compose ps
```

- **Conferir:** `db` aparece como `healthy` e `app` como `Up`.
- Abra http://localhost:4000 e entre com o `ADMIN_EMAIL`/`ADMIN_SENHA` do `.env`.
- Se for usar os dados da produção, restaure o backup `.zip` agora ([parte E.3](#e3-na-máquina-nova-ligar-e-restaurar)).

### C.5 Ligar e desligar

Rode na pasta `MI Systems`:

| Quero | Comando |
|---|---|
| Ligar | `docker compose up -d` |
| Desligar (os dados ficam guardados) | `docker compose down` |
| Ver se está no ar | `docker compose ps` |
| Ver erros | `docker compose logs --tail 50 app` |

No PC de teste, **deixe desligado quando não estiver testando** (motivo na parte G).

---

## Parte D – Instalar no Linux (VM de produção)

Para Ubuntu Server 24.04. Recursos recomendados: 2 vCPU, 4 GB de RAM, 40 GB de disco ([ESPECIFICACAO-VM.md](ESPECIFICACAO-VM.md)).

**Pasta padrão:** `/opt/mais-system`.

> A VM atual (`10.167.59.110`, usuário `sistema`) foi montada em `/home/sistema/mais_system`. Nela, troque `/opt/mais-system` por esse caminho em todos os comandos. Os dados não dependem da pasta (ficam nos volumes do Docker).

**Como acessar:** pelo **MobaXterm**, com uma sessão SSH para o IP da VM.
- O painel da esquerda (SFTP) serve para enviar arquivos.
- O terminal da direita serve para os comandos.
- **Atenção:** o SFTP entra com o seu usuário. Arquivos criados pelo `root` não podem ser apagados pelo SFTP (*Permission denied*): apague pelo terminal, com `sudo rm`.

### D.1 Preparar o Ubuntu e instalar o Docker (uma vez)

Cole no terminal, **um bloco por vez**:

```bash
sudo apt update && sudo apt -y upgrade
sudo timedatectl set-timezone America/Sao_Paulo
sudo apt -y install git curl unzip
```

```bash
curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker $USER
```

**Saia do SSH e entre de novo.** Sem isso a permissão do Docker não vale. Depois confira:

```bash
docker --version
docker compose version
docker ps
```

Os três precisam funcionar **sem** `sudo`. O `docker ps` mostra uma tabela vazia, e isso é normal.

> Se você estiver usando o usuário `root` (prompt `root@...#`), o `usermod` não é necessário. Mesmo assim, prefira um usuário comum no dia a dia.

### D.2 Baixar o projeto

```bash
sudo git clone https://github.com/Kayron-SMI/mais_system.git /opt/mais-system
sudo chown -R $USER:$USER /opt/mais-system
cd /opt/mais-system
git log -1 --oneline
```

**Conferir:** o `git log` mostra a última versão (ex.: `Mais System v1.37.2 – ...`). Ela precisa ser **igual ou mais nova** que a da máquina antiga (regra 9 da parte B).

### D.3 Colocar o `.env`

1. No MobaXterm, envie o `.env` da máquina antiga para a sua pasta pessoal (ex.: `/home/sistema/`) pelo painel SFTP. Envie com qualquer nome, por exemplo `mais.env`.
2. No terminal:

```bash
mv ~/mais.env /opt/mais-system/.env
chmod 600 /opt/mais-system/.env
cd /opt/mais-system
```

3. Ajuste o endereço da máquina nova, trocando o IP pelo da VM:

```bash
sed -i 's|^APP_URL=.*|APP_URL=http://10.167.59.110:4000|' .env
sed -i 's|^PORTA_EXTERNA=.*|PORTA_EXTERNA=4000|' .env
sed -i 's|^COMPOSE_PROFILES=.*|COMPOSE_PROFILES=|' .env
grep -E '^(APP_URL|PORTA_EXTERNA|COMPOSE_PROFILES)=' .env
```

**Conferir:** o `grep` mostra o IP novo, `PORTA_EXTERNA=4000` (aberto para a rede interna) e `COMPOSE_PROFILES=` vazio (atualização manual).

> **Se o `.env` veio do PC de teste,** ele pode estar com `PORTA_EXTERNA=127.0.0.1:4000`, que só aceita acesso da própria máquina. O `sed` acima corrige.
>
> **Se for começar sem `.env` antigo:** rode `cp .env.example .env`, depois `nano .env`, e preencha as senhas (README, seção 12). Gere o `SESSION_SECRET` com `openssl rand -hex 32`.

### D.4 Trazer os dados (se for migração)

Gere o backup `.zip` na máquina antiga e traga para cá ([partes E.1 e E.2](#parte-e--levar-os-dados-de-uma-máquina-para-outra)). Ele é restaurado **depois** de subir (D.5 e, em seguida, E.3). Se for uma instalação nova, sem dados, pule para D.5.

### D.5 Subir

```bash
cd /opt/mais-system
docker compose up -d --build
docker compose ps
curl -s -o /dev/null -w '%{http_code}\n' http://localhost:4000/login
```

**Conferir:**
- `db` aparece como `healthy` e `app` como `Up`. **Se o `app` aparecer como `Restarting`, há erro:** veja a parte F.
- O `curl` mostra `200`.
- Abra `http://IP-DA-VM:4000` em outro PC da rede.

### D.6 Liberar a porta no firewall (se o Ubuntu estiver com o firewall ligado)

```bash
sudo ufw status
```

Se aparecer `Status: active`:

```bash
sudo ufw allow OpenSSH
sudo ufw allow 4000/tcp
```

O Docker abre a porta por conta própria na maioria dos casos. Se outro PC não abrir o sistema, confira também o firewall da rede com a TI.

### D.7 Backup diário e limite de logs

- **Backup diário:** siga a [parte I](#parte-i--backup-diário-com-cópia-no-pc). São dez minutos, e é o que protege os dados.
- **Limite de logs do Docker:** siga a [ESPECIFICACAO-VM.md, seção 7.4](ESPECIFICACAO-VM.md#74-limite-dos-logs-do-docker).

---

## Parte E – Levar os dados de uma máquina para outra

Os dados (banco + imagens) vão num **único arquivo `.zip`**, o backup do próprio sistema. O `.env` vai à parte (parte D.3).

### E.1 Na máquina antiga: gerar o backup

**Pela tela (recomendado):** entre como administrador, abra *Administração > Backup* e clique em **Baixar backup agora**. O navegador baixa `mais-system-backup-AAAA-MM-DD-HHmm.zip`.

**Ou pelo terminal**, na pasta do projeto (Windows ou Linux):

```bash
docker compose exec app node scripts/backup.js /tmp/backup.zip
docker compose cp app:/tmp/backup.zip ./backup.zip
docker compose exec app rm /tmp/backup.zip
```

Ou use o backup diário mais recente (`backup-AAAA-MM-DD.zip`, parte I): ele é o mesmo arquivo.

**Conferir:** o `.zip` tem tamanho maior que zero. Dentro dele: `manifesto.json`, `banco.dump` e a pasta `anexos/`.

> Máquina antiga com versão anterior à 1.39.0 (sem a tela *Backup*)? Rode `git pull` e `docker compose up -d --build` nela antes, ou use o formato antigo (parte E.5).

**Anote a versão da máquina antiga** (`git log -1 --oneline`). A nova precisa estar na mesma versão ou numa mais nova: o sistema recusa backup de versão mais nova que a dele.

### E.2 Levar para a máquina nova

Copie o `.zip` e o `.env` (parte D.3).

| Da / para | Como |
|---|---|
| Windows → VM Linux | MobaXterm, painel SFTP: arraste os arquivos para a pasta pessoal da VM (ex.: `/home/sistema/`) |
| Linux → Linux | `scp backup.zip .env usuario@IP-NOVO:~/` |
| Qualquer → qualquer | Pendrive ou pasta de rede interna |
| Restaurar pela tela (E.3) | O `.zip` só precisa estar no PC de onde você abre o navegador |

Nunca envie por e-mail, chat ou GitHub: o backup tem CPFs e o `.env` tem as senhas.

### E.3 Na máquina nova: ligar e restaurar

Suba o sistema normalmente (parte C.4 ou D.5). Ele liga com o banco vazio e o administrador do `.env`. Depois, restaure:

**Pela tela (recomendado):**
1. Entre com o `ADMIN_EMAIL`/`ADMIN_SENHA` do `.env`.
2. *Administração > Backup > Restaurar de um arquivo…*, escolha o `.zip`, digite **RESTAURAR** e confirme.
3. Ao terminar, o sistema volta para o login: entre com **o seu usuário de sempre** (os usuários e senhas vêm do backup).

**Ou pelo terminal**, na pasta do projeto:

```bash
chmod 644 ~/backup.zip
docker compose cp ~/backup.zip app:/tmp/backup.zip
docker compose exec app node scripts/restaurar.js /tmp/backup.zip
docker compose exec app node scripts/restaurar.js /tmp/backup.zip --confirmar
docker compose exec -u root app rm -f /tmp/backup.zip
```

- O primeiro `restaurar.js` (sem `--confirmar`) só **confere** o arquivo e mostra versão, data e quantidades. O segundo restaura.
- O `chmod 644` deixa o arquivo legível para o sistema (que roda como o usuário `node` dentro do contêiner).
- No PowerShell, troque `~/backup.zip` por `.\backup.zip` e pule o `chmod`.

A restauração confere o arquivo, guarda uma cópia do estado atual, troca o banco **de uma vez só** (se falhar, nada muda), troca as imagens e encerra todas as sessões. Detalhes no README, seção 3.8.

**Conferir:**
```bash
docker compose exec -T db psql -U pedidos -d mi_pedidos -c "SELECT COUNT(*) FROM demandas;"
```
O resultado deve ser o mesmo número de demandas da máquina antiga.

### E.4 Conferir e limpar

1. Abra o sistema e entre com **o seu usuário de sempre**. O `ADMIN_EMAIL` do `.env` **não** é recriado quando o banco já tem administrador.
2. Abra uma demanda antiga com imagem anexada e veja se a imagem aparece.
3. Na **máquina antiga**, desligue o sistema (os dados continuam lá, como segurança):
   ```bash
   docker compose down
   ```
4. Na máquina nova, quando tudo estiver certo, apague as cópias (têm dados pessoais):
   ```bash
   rm -f ~/backup.zip
   ```
   Guarde um backup em local seguro (pasta de rede, gestor da TI) antes de apagar, se ainda não houver backup diário configurado.

### E.5 Backup no formato antigo (`.dump`, antes da v1.39.0)

Até a v1.38.2, o backup eram arquivos separados: banco (`mais-system.dump` ou `banco-AAAA-MM-DD.dump`) e imagens (pasta `mais-system-uploads/` ou `anexos-AAAA-MM-DD.tgz`). Eles **não** são aceitos pela tela. Para restaurá-los:

**Banco** (pare o sistema, recrie o banco vazio e restaure):

```bash
docker compose up -d --wait db
docker compose stop app
docker compose exec -T db dropdb -U pedidos --if-exists mi_pedidos
docker compose exec -T db createdb -U pedidos mi_pedidos
docker compose cp ./mais-system.dump db:/tmp/mais-system.dump
docker compose exec -T db pg_restore -U pedidos -d mi_pedidos --no-owner /tmp/mais-system.dump
docker compose exec -T db rm /tmp/mais-system.dump
docker compose up -d --build
```

**Atenção:** o `dropdb` apaga tudo o que estiver no banco **desta máquina**. Use só na máquina nova, nunca na antiga.

**Imagens**, com o sistema ligado:

```bash
# pasta mais-system-uploads/
docker compose cp ./mais-system-uploads/. app:/app/uploads
# ou arquivo anexos-AAAA-MM-DD.tgz
docker compose cp ./anexos-AAAA-MM-DD.tgz app:/tmp/anexos.tgz
docker compose exec -u root app sh -c 'tar xzf /tmp/anexos.tgz -C /app/uploads && rm /tmp/anexos.tgz'
# nos dois casos
docker compose exec -u root app chown -R node:node /app/uploads
```

Depois, gere um backup novo pela tela: dali em diante, use só o `.zip`.

---

## Parte F – Erros que já aconteceram e a solução

Procure pela mensagem que apareceu no terminal.

| Mensagem ou sintoma | Causa | Solução |
|---|---|---|
| `$'\r': command not found`, `set: -: invalid option`, `sleep: invalid time interval '10\r'` | Script criado ou colado com fim de linha do Windows | Não use script: cole os comandos direto no terminal. Para consertar um arquivo: `sed -i 's/\r$//' arquivo.sh` |
| Pasta com nome estranho, como `'mais_system'$'\r'` | Mesmo problema acima | `rm -rf mais_system$'\r'` |
| `cannot access 'instalar-mais.sh': No such file or directory` | O arquivo não existe na pasta atual | `ls` para ver o que tem. Prefira colar os comandos em vez de usar arquivo |
| `Não foi possível encontrar o pacote docker-compose-plugin` | Docker instalado pelos pacotes do Ubuntu | Use o script oficial (parte D.1) |
| `docker: command not found` | Docker não instalado | Parte D.1 |
| `permission denied while trying to connect to the Docker daemon socket` | Usuário fora do grupo `docker` | `sudo usermod -aG docker $USER`, depois saia e entre no SSH |
| `no configuration file provided: not found` | O comando foi rodado fora da pasta do projeto (onde está o `docker-compose.yml`) | `cd /opt/mais-system` (ou a pasta certa) e rode de novo. Para achar: `find ~ /opt -name docker-compose.yml 2>/dev/null` |
| Projeto dentro de outra pasta (ex.: `mais_system/MI Systems/`) | Foi usado ZIP | Apague e baixe com `git clone` (parte D.2) |
| `zip: command not found` (Git Bash), `Compress-Archive: ... 'Exclude'` (PowerShell) | Tentativa de levar o código por ZIP | Não use ZIP: o código vem do GitHub (`git clone`) |
| `invalid byte sequence for encoding "UTF8": 0xff`, `invalid command \N` | Backup salvo com `>` no PowerShell (arquivo estragado) | Refaça o backup pela tela ou pelo método da parte E.1 |
| *O arquivo não é um .zip válido* / *não tem o manifesto do Mais System* | Arquivo errado, incompleto ou de outro programa | Baixe de novo o backup (*Administração > Backup*). Backup antigo em `.dump`: parte E.5 |
| *O backup é da versão X, mais nova que a deste sistema* | A máquina que restaura está com código mais antigo | `git pull` e `docker compose up -d --build`, depois restaure de novo |
| Tela *Backup* mostra *Indisponível neste modo* | Sistema rodando com `npm run local`, sem as ferramentas do banco | Use o Docker |
| `relation "..." already exists`, `duplicate key value`, `violates foreign key constraint` | Backup `.dump` restaurado por cima de um banco que o sistema já tinha criado, ou backup em `.sql` de texto | Use o `.zip` (parte E.3). Com `.dump` antigo, parte E.5 |
| `pg_restore: error: could not open input file` | O arquivo está na máquina, mas o `pg_restore` roda dentro do contêiner | `docker compose cp ./arquivo.dump db:/tmp/arquivo.dump` e use `/tmp/arquivo.dump` |
| `terminating connection due to administrator command` nos logs e `app` reiniciando | O banco foi apagado ou recriado com o sistema ligado | Normalmente se resolve sozinho. Se não, `docker compose up -d`. Da próxima vez, `docker compose stop app` antes |
| `check constraint "eventos_tipo_check" ... is violated by some row` e `app` `Restarting` | Código mais antigo que o banco, ou o erro da v1.37.0 (corrigido na v1.37.1) | `git pull` e `docker compose up -d --build` |
| *Internal Server Error* no navegador e `EACCES: permission denied, stat '/app/public/...'` nos logs | Arquivos sem permissão de leitura (veio de ZIP) | `chmod -R u+rwX,go+rX .`, depois `docker compose build --no-cache app` e `docker compose up -d --force-recreate app`. Melhor ainda: baixe de novo com `git clone` |
| A permissão foi corrigida mas o erro continua | O Docker reaproveitou a montagem antiga (cache) | `docker compose build --no-cache app` e `docker compose up -d --force-recreate app` |
| *SFTP error #3: Permission denied* no MobaXterm | O arquivo pertence ao `root` e o SFTP entra com o seu usuário | Apague pelo terminal: `sudo rm -rf CAMINHO` |
| `Command 'unzip' not found` | Programa não instalado | `sudo apt -y install unzip` (mas prefira `git clone` a ZIP) |
| `app` em `Restarting` (qualquer causa) | Erro ao ligar | `docker compose logs --tail 60 app`. A primeira mensagem de erro diz a causa |
| Login `admin`/`admin` não funciona | Esse login não existe | Use o `ADMIN_EMAIL`/`ADMIN_SENHA` do `.env` (banco novo) ou o seu usuário de sempre (banco restaurado) |
| Links dos e-mails apontam para a máquina antiga | `APP_URL` antigo no `.env` | `sed -i 's|^APP_URL=.*|APP_URL=http://IP-NOVO:4000|' .env` e `docker compose up -d` |
| Outro PC não abre o sistema, mas o `curl` na VM dá `200` | Firewall, ou `PORTA_EXTERNA=127.0.0.1:4000` | Parte D.6. Confira `grep PORTA_EXTERNA .env`: na VM tem que ser `4000` |
| Imagens antigas aparecem quebradas | Backup antigo sem as imagens, ou as imagens não foram copiadas | Restaure pelo `.zip` (leva as imagens). Formato antigo: parte E.5 |

Mais problemas do dia a dia (atualização, disco, e-mail, Voalle) em [OPERACAO-VM.md, seção 9](OPERACAO-VM.md#9-problemas-comuns).

---

## Parte G – Fluxo de trabalho: testar no PC e subir para a VM

**Papéis:**
- **PC (Windows):** testes. Acesso só pela própria máquina (`PORTA_EXTERNA=127.0.0.1:4000`).
- **VM (Linux):** produção. A equipe usa. Ela só muda quando você roda `git pull` lá, então enviar algo para o GitHub não altera a VM sozinho.

### G.1 Uma alteração, do começo ao fim

1. **No PC:** a alteração é feita no código. Depois roda `npm run check`, que precisa terminar com *Tudo certo.*, e o PC é reconstruído:
   ```powershell
   docker compose up -d --build
   ```
2. **Teste no PC** em http://localhost:4000.
3. **Se estiver bom:** commit e push para o `main` do GitHub, com o README atualizado.
4. **Na VM:**
   ```bash
   cd /opt/mais-system
   sudo sh scripts/backup-vm.sh
   git pull
   docker compose up -d --build
   docker compose ps
   ```
   - A primeira linha é o backup de segurança (o mesmo `.zip` do backup diário, parte I.6).
   - **Conferir:** o `app` aparece como `Up`, o sistema abre e o **rodapé do menu lateral** mostra a versão nova (ex.: *v1.40.0*). PC e VM devem ficar na mesma versão: o sistema não restaura backup de versão mais nova que a dele.
   - Se der errado, volte a versão ([OPERACAO-VM.md, seção 5](OPERACAO-VM.md#5-voltar-para-uma-versão-anterior)).

### G.2 Testar com Voalle e e-mail de verdade no PC

Se o `.env` do PC tiver `SMTP_*` e `VOALLE_*` preenchidos, o PC **envia e-mails reais e abre protocolos reais na Voalle**. Isso permite testar tudo, mas exige três cuidados:

1. **Teste só com demandas novas, abertas por você e com você como solicitante.**
   - O banco do PC pode ser uma cópia da produção.
   - Mexer no PC numa demanda real que já tem protocolo altera o protocolo real na Voalle, e a VM não fica sabendo.
2. **Ao terminar, exclua a demanda de teste.** A exclusão cancela o protocolo na Voalle automaticamente.
3. **Desligue o PC quando não estiver testando** (`docker compose down`). Ligado, ele roda os avisos automáticos de prazo sobre a cópia dos dados, e quem tem demanda vencendo recebe e-mail em dobro.

Para testar sem risco nenhum, deixe `SMTP_HOST=` e `VOALLE_BASE_URL=` vazios no `.env` do PC: o sistema funciona, só não envia e-mail nem fala com a Voalle.

---

## Parte H – Checklist da mudança de máquina

**Na máquina antiga**
- [ ] Anotei a versão (`git log -1 --oneline`)
- [ ] Gerei o backup `.zip` (parte E.1)
- [ ] Copiei o `.env`

**Na máquina nova**
- [ ] Docker instalado pelo script oficial; `docker compose version` funciona (D.1)
- [ ] Projeto baixado com `git clone`, na mesma versão ou mais nova (D.2)
- [ ] `.env` no lugar, com `chmod 600`, `APP_URL` novo, `PORTA_EXTERNA` certo e `COMPOSE_PROFILES` vazio (D.3)
- [ ] Sistema ligado: `db` *healthy*, `app` *Up*, `curl` responde `200` (D.5)
- [ ] Backup `.zip` restaurado (tela ou `restaurar.js`); contagem de demandas confere (E.3)
- [ ] Login com usuário de sempre; demanda antiga com imagem abre (E.4)
- [ ] Outro PC da rede abre o sistema (D.6)
- [ ] Backup diário configurado e testado, com cópia chegando no PC (parte I)
- [ ] Limite de logs do Docker configurado (D.7)

**Depois**
- [ ] Máquina antiga desligada (`docker compose down`, **sem** `-v`)
- [ ] Cópias do `.zip` e do `.env` apagadas dos lugares temporários (pendrive, Downloads, pasta pessoal)
- [ ] Equipe avisada do endereço novo
- [ ] Tarefa de download dos backups no PC apontando para a máquina nova (parte I.4)

---

## Parte I – Backup diário com cópia no PC

### I.1 Como funciona

| Quando | Onde | O que acontece |
|---|---|---|
| Todo dia às **2h** | VM | O `cron` roda [scripts/backup-vm.sh](../scripts/backup-vm.sh). Ele grava 2 arquivos na pasta `BACKUP_DESTINO` (na VM atual, `/home/sistema/backups`) e apaga os com mais de `BACKUP_DIAS` dias (padrão 30) |
| Todo dia às **9h**, ou assim que o PC ligar, se ele estava desligado nesse horário | PC | O Agendador de Tarefas roda [scripts/baixar-backups.ps1](../scripts/baixar-backups.ps1). Ele baixa os arquivos novos para `Documentos\GitHub\Backups\Mais System` e apaga os com mais de 90 dias |

Os dois arquivos de cada dia:

| Arquivo | Conteúdo | Usado em |
|---|---|---|
| `backup-AAAA-MM-DD.zip` | Banco inteiro + imagens anexadas: o mesmo `.zip` da tela *Administração > Backup* | Parte I.7 (tela ou E.3) |
| `env-AAAA-MM-DD` | Cópia do `.env`, **com as senhas** | Renomeie para `.env` (parte D.3) |

Backups feitos até a v1.38.2 vinham em `banco-AAAA-MM-DD.dump` + `anexos-AAAA-MM-DD.tgz` (restaurar pela parte E.5). Eles somem sozinhos depois de `BACKUP_DIAS` dias.

Com isso, se a VM se perder, o PC tem tudo para remontar o sistema: o código vem do GitHub e o resto vem desses arquivos.

**Segurança:** esses arquivos têm CPFs e as senhas da Voalle e do e-mail.
- Na VM, a pasta só pode ser lida pelo `root` e pelo `BACKUP_DONO`.
- No PC, **não compartilhe** a pasta `Backups` e não a coloque em nuvem pessoal (OneDrive, Google Drive).

### I.2 Na VM: ligar o backup diário (uma vez)

Como `root` (ou com `sudo`), na pasta do projeto. Na VM atual a pasta é `/home/sistema/mais_system`:

```bash
cd /opt/mais-system
git pull
```

Acrescente as configurações no `.env`:

```bash
grep -q '^BACKUP_DESTINO=' .env || printf '\nBACKUP_DESTINO=\nBACKUP_DONO=\nBACKUP_DIAS=30\n' >> .env
sed -i 's|^BACKUP_DESTINO=.*|BACKUP_DESTINO=/home/sistema/backups|; s|^BACKUP_DONO=.*|BACKUP_DONO=sistema|' .env
grep '^BACKUP_' .env
```

- `BACKUP_DONO` é o usuário do Linux que o PC usa para baixar os arquivos (o mesmo do MobaXterm).
- Troque `sistema` se o usuário for outro.

Rode uma vez à mão, para testar:

```bash
sudo sh scripts/backup-vm.sh
sudo ls -l /home/sistema/backups
```

**Conferir:** a última linha diz `ok:` com o tamanho, e a pasta tem `backup-` e `env-` com a data de hoje.

Agende para todo dia às 2h. Troque o caminho do projeto, se for outro:

```bash
echo '0 2 * * * root sh /opt/mais-system/scripts/backup-vm.sh >> /var/log/backup-mais-system.log 2>&1' | sudo tee /etc/cron.d/backup-mais-system
cat /etc/cron.d/backup-mais-system
```

O script vem do Git, por isso não tem o problema de fim de linha do Windows (parte B, regra 2). Ele se atualiza sozinho a cada `git pull`.

### I.3 Liberar o PC para baixar os backups (uma vez)

O PC entra na VM com uma **chave SSH**, sem senha. Assim a tarefa automática não precisa de ninguém digitando.

**No PC**, no **Git Bash**, crie a chave (se ainda não existir) e mostre a parte pública:

```bash
[ -f ~/.ssh/mais_backup ] || ssh-keygen -q -t ed25519 -N "" -C backup-mais-system -f ~/.ssh/mais_backup
cat ~/.ssh/mais_backup.pub
```

- Aparece uma linha começando com `ssh-ed25519`. Essa é a parte **pública** da chave e pode ser copiada sem problema.
- O arquivo `~/.ssh/mais_backup`, **sem** `.pub`, é a parte privada. Ele nunca sai do PC e não deve ser enviado a ninguém.

**Na VM**, como `root`, cole o bloco abaixo trocando `COLE-A-CHAVE-AQUI` pela linha inteira que apareceu no PC:

```bash
mkdir -p /home/sistema/.ssh
echo 'restrict COLE-A-CHAVE-AQUI' >> /home/sistema/.ssh/authorized_keys
chown -R sistema: /home/sistema/.ssh
chmod 700 /home/sistema/.ssh
chmod 600 /home/sistema/.ssh/authorized_keys
```

O `restrict` no começo limita o que essa chave faz: ela serve para copiar arquivos, mas não abre terminal nem cria túneis.

**Conferir, no PC (Git Bash):**

```bash
ssh -i ~/.ssh/mais_backup -o BatchMode=yes sistema@10.167.59.110 ls /home/sistema/backups
```

O comando deve listar os arquivos **sem pedir senha**.

### I.4 No PC: agendar o download diário (uma vez)

Teste o download no **PowerShell**:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File "$HOME\Documents\GitHub\MI Systems\scripts\baixar-backups.ps1"
```

**Conferir:** aparece `ok: N arquivo(s) novo(s)` e os arquivos chegam em `Documentos\GitHub\Backups\Mais System`.

Agende para todo dia às 9h, no mesmo PowerShell:

```powershell
$script = "$HOME\Documents\GitHub\MI Systems\scripts\baixar-backups.ps1"
$acao = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$script`" -Servidor 10.167.59.110 -Usuario sistema -Remoto /home/sistema/backups"
$quando = New-ScheduledTaskTrigger -Daily -At 9am
$config = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
Register-ScheduledTask -TaskName 'Mais System - baixar backups' -Action $acao -Trigger $quando -Settings $config -Force
```

- `-StartWhenAvailable`: se o PC estava desligado às 9h, a tarefa roda assim que ele ligar.
- **Mudou de VM?** Rode o bloco de novo com o IP, o usuário e a pasta novos. O `-Force` substitui a tarefa antiga.

Para rodar agora e ver o resultado:

```powershell
Start-ScheduledTask 'Mais System - baixar backups'
Get-ScheduledTaskInfo 'Mais System - baixar backups'
```

`LastTaskResult` igual a `0` significa que deu certo.

### I.5 Conferir de vez em quando

| Onde | Como | O que esperar |
|---|---|---|
| VM | `sudo tail -5 /var/log/backup-mais-system.log` | Uma linha `ok:` por dia |
| PC | Abrir `Documentos\GitHub\Backups\Mais System\baixar-backups.log` | Uma linha `ok:` por dia em que o PC foi ligado |
| PC | Olhar a pasta `Backups\Mais System` | `backup-....zip` com a data de ontem ou de hoje |

**A cada três meses, teste uma restauração** num PC de teste com os arquivos do PC (parte I.7). Um backup que nunca foi restaurado não é garantia.

| Problema | Causa | Solução |
|---|---|---|
| `tail: cannot open '/var/log/backup-mais-system.log'` | Normal antes da primeira execução automática (às 2h): os backups rodados à mão mostram o resultado na tela, não no log | Confira no dia seguinte. Veja se o agendador está ligado: `systemctl is-active cron` deve mostrar `active` |
| Log da VM vazio ou sem `ok:` | Cron não configurado ou o sistema estava fora do ar | `cat /etc/cron.d/backup-mais-system` e rode à mão (I.2) para ver o erro |
| Log do PC: `nao foi possivel listar os backups` | VM desligada, IP mudou ou a chave não está na VM | Rode o teste de I.3. Se pedir senha, refaça a parte da VM de I.3 |
| Log do PC não muda | Tarefa não está rodando | `Get-ScheduledTaskInfo 'Mais System - baixar backups'` |
| `LastTaskResult` fica em `267009` (em execução) e não termina | O `ssh` ficou esperando entrada (acontecia até a v1.38.0) | Atualize o projeto no PC (`git pull`). Para destravar agora: `Stop-ScheduledTask 'Mais System - baixar backups'` |
| `ERRO: backup vazio` no log da VM | O sistema estava fora do ar, ou a imagem é anterior à v1.39.0 (sem as ferramentas do banco) | `docker compose ps`; se preciso, `git pull` e `docker compose up -d --build` |
| Arquivos da VM com data ou hora adiantada em 3 horas | VM no fuso UTC | Na VM: `sudo timedatectl set-timezone America/Sao_Paulo` e `sudo systemctl restart cron` |

### I.6 Fazer e baixar um backup na hora (manual)

Use antes de uma atualização arriscada, de uma mudança no banco ou quando quiser uma cópia de agora.

**Mais simples: pela tela.** Entre como administrador, abra *Administração > Backup* e clique em **Baixar backup agora**. O `.zip` chega na pasta de downloads do navegador. Ele não leva o `.env` (que continua no backup diário).

**Ou, com o `.env` junto e a cópia guardada também na VM:**

**1. Na VM, gere o backup** (como root, ou com `sudo`):

```bash
sh /home/sistema/mais_system/scripts/backup-vm.sh
```

Ele substitui os arquivos de hoje (`backup-` e `env-`) na pasta de backups da VM.

**2. No PC, baixe**, com um destes jeitos:

| Jeito | Como |
|---|---|
| Rodar a tarefa agendada agora (recomendado) | No PowerShell: `Start-ScheduledTask 'Mais System - baixar backups'`. Ela baixa o que faltar e **sempre** os arquivos de hoje de novo. Confira a última linha de `baixar-backups.log` |
| Rodar o script e ver o resultado na tela | No PowerShell: `powershell -NoProfile -ExecutionPolicy Bypass -File "$HOME\Documents\GitHub\MI Systems\scripts\baixar-backups.ps1"` |
| Pelo MobaXterm | No painel SFTP, entre em `/home/sistema/backups` e arraste os arquivos para o PC. Funciona porque a pasta pertence ao usuário `sistema` |

Só quer os backups que já existem, sem gerar um novo? Pule o passo 1.

### I.7 Restaurar a partir dos arquivos do backup

- **Banco e imagens:** restaure o `backup-AAAA-MM-DD.zip` pela tela *Administração > Backup > Restaurar de um arquivo…* ou pelo terminal (parte E.3). Antes de restaurar, o sistema guarda uma cópia do estado atual, listada na mesma tela.
- **`.env`:** copie o `env-AAAA-MM-DD` para a pasta do projeto com o nome `.env` e rode `chmod 600 .env` (parte D.3).
- **Arquivos do formato antigo** (`banco-...dump` e `anexos-...tgz`): parte E.5.
