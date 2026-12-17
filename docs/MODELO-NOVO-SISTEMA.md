# Roteiro para a IA: criar um sistema novo no padrão Mais System

> **Para quem usa este arquivo (você):**
> 1. Crie a pasta/repositório do sistema novo e copie este arquivo para `docs/MODELO-NOVO-SISTEMA.md` dentro dela.
> 2. Preencha a **Ficha do sistema** (seção 1). O que ficar em branco, a IA pergunta antes de começar.
> 3. Escreva o que o sistema novo faz em `docs/ROTEIRO.md` (funcionalidades, telas, perfis, regras de negócio).
> 4. Abra a IA (Claude Code) na pasta e diga:
>    **"Leia docs/MODELO-NOVO-SISTEMA.md e docs/ROTEIRO.md e crie o sistema seguindo os dois. Comece pela Fase 0."**
>
> Se a IA tiver acesso ao repositório do Mais System (pasta local ou `https://github.com/Kayron-SMI/mais_system`), ela deve usar os arquivos de lá como **referência** (seção 14). Se não tiver, este documento basta.

---

## Instruções para a IA

Você vai criar um sistema web **novo**, com funcionalidades **totalmente diferentes** do Mais System (sistema de chamados internos da Mais Internet). O que você reaproveita é **a forma de construir, instalar, hospedar, atualizar, fazer backup, manter e documentar**, que já foi testada em produção e cujos erros já custaram caro.

Regras gerais:
- **Funcionalidades vêm só do `docs/ROTEIRO.md`** do sistema novo. Não traga nada do domínio do Mais System (demandas, equipes, Kanban, triagem, Voalle, categorias, organização pessoal), a não ser que o roteiro peça.
- **Infraestrutura, operação, segurança e documentação vêm deste arquivo**, sem simplificar. Cada regra existe porque algo deu errado sem ela (seção 11).
- Tudo em **português do Brasil**: código (nomes de funções, variáveis e tabelas), telas, mensagens, logs, comentários e documentação.
- Onde este texto diz `{{ALGO}}`, use o valor da Ficha do sistema.
- Antes de cada entrega: `npm run check` passa e o README está atualizado (seção 9).

---

## 1. Ficha do sistema (preenchida pelo usuário)

| Campo | Valor | Exemplo (Mais System) |
|---|---|---|
| Nome do sistema (`{{NOME}}`) | | Mais System |
| Descrição em uma linha | | Chamados internos das equipes da Mais Internet |
| Empresa / área dona | | Mais Internet – Sistemas (T.I) |
| Nome do pacote npm (`{{PACOTE}}`) | | mi-pedidos-internos |
| Nome do projeto Docker (`{{PROJETO_DOCKER}}`) | | pedidos-sistemas |
| Nome do banco (`{{BANCO}}`) e usuário (`{{USUARIO_BANCO}}`) | | mi_pedidos / pedidos |
| Porta interna e porta padrão externa (`{{PORTA}}`) | | 4000 (use outra se os dois sistemas rodarem na mesma VM) |
| Pasta no servidor (`{{PASTA_SERVIDOR}}`) | | /opt/mais-system |
| Pasta de backups no servidor (`{{PASTA_BACKUP}}`) | | /var/backups/mais-system |
| Repositório no GitHub (`{{REPO}}`) | | https://github.com/Kayron-SMI/mais_system.git |
| Precisa de e-mail (SMTP)? | | Sim |
| Precisa de anexos/imagens? | | Sim |
| Integrações externas (ERP, APIs) | | Voalle |
| Fuso horário | | America/Sao_Paulo |

**Se o sistema novo rodar na mesma VM que outro:** porta externa, nome do projeto Docker, banco, pasta no servidor, pasta de backup, arquivo do cron e log do backup precisam ser **diferentes** dos do outro sistema. Confira antes de escrever o `docker-compose.yml`.

---

## 2. Stack padrão

Use esta stack, salvo motivo forte (e registrado no README):
- **Node.js 20+** (imagem `node:22-alpine`), **Express 5**, páginas **EJS** renderizadas no servidor, pouco JavaScript no navegador.
- **PostgreSQL 17** (`pg`), consultas sempre parametrizadas.
- Sessão `express-session` gravada no banco (`connect-pg-simple`), senhas com `bcryptjs`, e-mail com `nodemailer`, upload com `multer`, `dotenv`.
- Fonte e ícones servidos pelo próprio sistema (`@fontsource/roboto`, `material-symbols` em `/vendor/...`): funciona sem internet.
- Desenvolvimento: `embedded-postgres` (devDependency) para rodar sem instalar PostgreSQL.
- Integrações externas com `fetch` nativo, sempre por **um único módulo** por integração, que grava cada chamada numa tabela de log (com senhas e tokens mascarados).

### Estrutura de pastas

```
.
├── Dockerfile                 # Imagem do sistema
├── docker-compose.yml         # Banco + sistema + atualizador opcional
├── .dockerignore  .gitignore  .gitattributes  .env.example
├── CLAUDE.md                  # Regras para a IA (seção 10)
├── README.md                  # Documentação oficial e viva (seção 9)
├── atualizador/               # Dockerfile + atualizar.sh (seção 4)
├── db/schema.sql              # Esquema idempotente
├── docs/
│   ├── ROTEIRO.md             # O que o sistema faz (escrito pelo usuário)
│   ├── MODELO-NOVO-SISTEMA.md # Este arquivo
│   ├── INSTALACAO.md          # Instalar do zero (Windows e Linux), migrar, erros conhecidos, backup diário
│   ├── OPERACAO-VM.md         # Dia a dia na VM
│   └── ESPECIFICACAO-VM.md    # Recursos, rede, portas, checklist de entrega da VM
├── public/                    # css/style.css, js/, img/icone.png
├── scripts/
│   ├── check.js               # Verificação sem banco (seção 8)
│   ├── local.js               # Roda com PostgreSQL embutido
│   ├── db-schema.js           # Aplica db/schema.sql
│   ├── db-seed.js             # Cadastros iniciais e primeiro admin (idempotente)
│   ├── backup.js / restaurar.js
│   ├── backup-vm.sh           # Backup diário no servidor (cron)
│   └── baixar-backups.ps1     # Cópia dos backups no PC Windows
├── src/
│   ├── server.js  app.js  db.js  helpers.js
│   ├── middleware/            # auth.js, csrf.js
│   ├── routes/                # uma por área
│   └── services/              # regras de negócio; backup.js, saude.js, manutencao.js, email.js...
└── views/                     # EJS; partials/header.ejs (menu lateral), partials/csrf.ejs
```

`package.json`:
```json
"scripts": {
  "start": "node src/server.js",
  "dev": "node --watch src/server.js",
  "local": "node scripts/local.js",
  "db:schema": "node scripts/db-schema.js",
  "db:seed": "node scripts/db-seed.js",
  "db:setup": "npm run db:schema && npm run db:seed",
  "check": "node scripts/check.js"
},
"engines": { "node": ">=20" }
```
Comece pela versão `0.1.0`.

---

## 3. Docker: como o sistema roda

**Forma oficial: `docker compose up -d --build`.** Não é preciso instalar Node nem PostgreSQL na máquina.

### 3.1 Dockerfile (modelo)

```dockerfile
FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production \
    RODANDO_NO_DOCKER=1
# Backup e restauração: cliente do PostgreSQL da MESMA versão do banco, zip e unzip
RUN apk add --no-cache postgresql17-client zip unzip
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY . .
RUN mkdir -p /app/uploads /app/backups && chown node:node /app/uploads /app/backups
USER node
EXPOSE {{PORTA}}
# A cada início: aplica o esquema (idempotente), carrega os cadastros (sem duplicar) e sobe o servidor
CMD ["sh", "-c", "node scripts/db-schema.js && node scripts/db-seed.js && node src/server.js"]
```

### 3.2 docker-compose.yml (regras obrigatórias)

- `name: {{PROJETO_DOCKER}}` fixo no topo: o nome dos volumes não depende do nome da pasta.
- Serviço `db`: `postgres:17-alpine`, `restart: unless-stopped`, `TZ`, senha obrigatória com `${POSTGRES_PASSWORD:?Defina POSTGRES_PASSWORD no .env}`, `healthcheck` com `pg_isready`.
- Serviço `app`: `build: .`, `restart: unless-stopped`, `env_file: .env`, `DATABASE_URL` montada a partir de `POSTGRES_USER`/`POSTGRES_PASSWORD` apontando para `db`, `HOST: 0.0.0.0`, `TZ`, `ports: "${PORTA_EXTERNA:-{{PORTA}}}:{{PORTA}}"`, `depends_on: db: condition: service_healthy`.
- **Só volumes nomeados** (`dados_banco`, `anexos`, `backups`). **Nunca** pasta da máquina (`./x:/y`) em `db` ou `app`: o atualizador roda de dentro de um contêiner e uma pasta relativa apontaria para o lugar errado.
- Serviço `atualizador` no perfil `atualizacao` (seção 4), ligado só com `COMPOSE_PROFILES=atualizacao` no `.env`.
- Comentários no topo do arquivo dizendo como subir, parar e que `down` não apaga os dados.

### 3.3 Arquivos de apoio

- `.gitignore`: `node_modules/`, `.env`, `*.log`, `.pgdata/`, `uploads/`, `backups/`, `*.dump`, `*.zip`.
- `.dockerignore`: `node_modules`, `.env`, `.pgdata`, `.git`, `*.log`, `Dockerfile`, `docker-compose.yml`, `uploads`, `atualizador`, `.gitattributes`, `backups`.
- `.gitattributes`: `*.sh text eol=lf` (scripts de shell rodam em Linux; o Windows estraga com `\r`).

### 3.4 Inicialização

- `db/schema.sql` é **idempotente**: `CREATE TABLE IF NOT EXISTS`, `ADD COLUMN IF NOT EXISTS`, `CREATE INDEX IF NOT EXISTS`, constraints recriadas com `DROP ... IF EXISTS` antes. Mudanças novas entram **no final** do arquivo. Aplicado a cada início do contêiner.
- `scripts/db-seed.js` é idempotente: cadastros iniciais sem duplicar, e o **primeiro administrador** (`ADMIN_NOME`, `ADMIN_EMAIL`, `ADMIN_SENHA`) criado **só se não existir nenhum admin**. Depois disso, admins são geridos pela tela; o `.env` não recria ninguém.
- Ao subir, o servidor escreve no log o endereço (`APP_URL` no Docker; IPs da rede fora dele).
- Tarefas periódicas (avisos, monitor do servidor) iniciam dentro do `app.listen`.

### 3.5 Rodar sem Docker (desenvolvimento)

`npm run local` (`scripts/local.js`): sobe um PostgreSQL embutido com dados em `./.pgdata`, aplica o esquema, roda o seed e inicia o servidor; Ctrl+C para tudo. Só para desenvolvimento. Funções que dependem de ferramentas da imagem (backup) mostram *Indisponível neste modo*.

---

## 4. Atualização automática (atualizador)

Serviço opcional que acompanha o GitHub e reconstrói o sistema quando chega commit novo no ramo. Copie a lógica do `atualizador/atualizar.sh` do Mais System (referência na seção 14), trocando os nomes:

- Imagem `docker:27-cli` + `git` + `tzdata`; o Dockerfile roda `sed -i 's/\r$//'` no script.
- Monta a pasta do projeto em `/projeto` (`${PASTA_PROJETO:-.}:/projeto`) e `/var/run/docker.sock`.
- Variáveis: `ATUALIZAR_INTERVALO` (padrão 120 s), `ATUALIZAR_RAMO` (`main`), `ATUALIZAR_GIT_TOKEN` (só repositório privado, leitura de conteúdo), `COMPOSE_PROJECT_NAME`, `PASTA_PROJETO`.
- A cada intervalo: `git fetch`; se houver commit novo, `git merge --ff-only` e `docker compose up -d --build db app`; depois `docker image prune -f`.
- **Nunca sobrescreve nada:** pula (com aviso único no log, sem repetir a cada volta) se houver alteração local não commitada, commit local que não está no GitHub, ou se a pasta estiver em outro ramo.
- Se a reconstrução falhar, o sistema fica na versão anterior e tenta de novo no próximo intervalo.
- Pasta clonada no Windows (CRLF): liga `core.autocrlf` para não enxergar todos os arquivos como alterados.
- Se o próprio atualizador ou o `docker-compose.yml` mudou, um contêiner temporário o recria.
- Log com data e hora em português, mostrando versão (`package.json`) e commit.

**Consequência:** com o atualizador ligado, tudo que vai para o `main` entra em produção em minutos. Só faça push do que passou no `npm run check`. Na VM de produção o padrão é **atualização manual** (`COMPOSE_PROFILES` vazio, `git pull` + `docker compose up -d --build`); o atualizador é para quem escolher ligá-lo.

---

## 5. Backup e restauração

### 5.1 Um único arquivo `.zip`

O mesmo formato na tela, na linha de comando e no backup diário:

| Dentro do .zip | Conteúdo |
|---|---|
| `manifesto.json` | Nome do sistema, versão (`package.json`), formato, data e quantidades principais |
| `banco.dump` | `pg_dump -Fc` (formato custom; nunca `.sql` de texto) |
| `anexos/` | Arquivos enviados pelos usuários (se o sistema tiver) |

O `.env` **não** vai no .zip (tem senhas); vai só no backup diário do servidor, separado.

### 5.2 Restauração segura (`src/services/backup.js`)

1. **Confere** o arquivo: é .zip, tem o manifesto **deste sistema**, versão **igual ou anterior** à atual, `banco.dump` legível. Se não, recusa e **nada muda**.
2. Guarda uma **cópia do estado atual** (`antes-de-restaurar-AAAA-MM-DD-HHmm.zip`, volume `backups`), listada na tela para baixar e desfazer.
3. Restaura com `pg_restore --clean --single-transaction` (falhou, o banco fica como estava) e **reaplica o `schema.sql`** (backup antigo ganha as colunas novas).
4. Troca os anexos pelos do backup.
5. Encerra **todas as sessões**; o login mostra o aviso de backup restaurado.

Só uma geração ou restauração por vez. Conexão do `pg_dump`/`pg_restore` por variáveis de ambiente (`PGPASSWORD`), nunca senha na linha de comando.

### 5.3 Onde o backup aparece

- **Tela *Administração > Backup*** (só admin): *Baixar backup agora* e *Restaurar de um arquivo* (modal, digitar **RESTAURAR** para confirmar; o .zip é enviado com o token CSRF no cabeçalho).
- **Linha de comando:** `scripts/backup.js` (escreve o .zip na saída ou num caminho) e `scripts/restaurar.js arquivo.zip` (só confere) / `--confirmar` (restaura).
- **Backup diário no servidor:** `scripts/backup-vm.sh`, rodado pelo cron às 2h como root: gera `backup-AAAA-MM-DD.zip` (grava em `.parcial` e renomeia no fim) e `env-AAAA-MM-DD`, permissões `700`/`600`, dono opcional (`BACKUP_DONO`) e apaga os com mais de `BACKUP_DIAS` dias. Lê `BACKUP_DESTINO`, `BACKUP_DONO`, `BACKUP_DIAS` do `.env`. Log em `/var/log/backup-{{PACOTE}}.log`.
- **Cópia no PC:** `scripts/baixar-backups.ps1`, agendado no Agendador de Tarefas do Windows: baixa por SSH (chave dedicada, `BatchMode`, `ssh -n` para não travar no agendador, OpenSSH do Windows) os arquivos novos e sempre os do dia, guarda 90 dias e grava log.

---

## 6. Área de Administração (obrigatória em todo sistema)

Além das telas do roteiro, todo sistema tem estas telas, só para administradores, dentro do menu *Administração*:

1. **Servidor (saúde e alertas)** – `src/services/saude.js`: mede disco (da pasta de anexos/volume), memória disponível de verdade (`MemAvailable`), tamanho do banco e dos anexos; guarda **uma medição por dia**; calcula crescimento e **previsão de quando o disco chega ao limite**; roda **a cada hora**. Avisa os admins (notificação + e-mail) **antes** do problema, com limites no `.env` (`ALERTA_DISCO_PCT=80`, `ALERTA_DISCO_CRITICO_PCT=90`, `ALERTA_MEMORIA_PCT=90` em duas medições seguidas, `ALERTA_PREVISAO_DIAS=60`). Cada alerta sai uma vez a cada 24 h por tipo e nível; se piorar, avisa na hora. Botão *Verificar agora*.
2. **Backup** – seção 5.
3. **Manutenção (lembrete periódico)** – `src/services/manutencao.js`: modal ao entrar e faixa nas telas de Administração quando pendente, com os passos (backup, `git pull`, `docker compose up -d --build`, conferir a versão no rodapé, `docker image prune -f`, conferir backup diário, cópia fora do PC e da VM, olhar a saúde). Configuração na tela (ligado, intervalo em dias, pasta do projeto no servidor usada nos comandos, validada como caminho Linux sem caracteres especiais), gravada numa tabela `configuracoes` (chave/valor). *Ignorar* vale por admin (`usuarios.manutencao_ignorada_em`).
4. **Usuários** – cadastro, perfis, ativar/desativar; lixeira em vez de apagar direto quando houver histórico ligado.

E em todas as telas: **versão do sistema no rodapé do menu lateral** (lida do `package.json`), para conferir depois de cada atualização.

---

## 7. Segurança (mínimo obrigatório)

- Senhas com bcrypt, mínimo de 8 caracteres.
- Login: sessão regenerada ao entrar; limite de 10 tentativas erradas a cada 15 minutos por IP.
- Cookie `httpOnly`, `sameSite=lax`, `secure` por `COOKIE_SECURE` (true atrás de HTTPS); `trust proxy`; duração definida (ex.: 10 h).
- **CSRF** em todo POST (`<%- include('partials/csrf') %>`; requisições `fetch` mandam o token no cabeçalho).
- Permissões checadas **no servidor** em cada rota (middlewares do tipo `exigirLogin`, `exigirAdmin`), nunca só escondendo botões.
- Todo texto exibido escapado (`<%= %>`), inclusive nos e-mails. SQL sempre parametrizado.
- Uploads: aceitos pela **assinatura real** do arquivo, limite de tamanho e quantidade, nome aleatório, entregues só por rota com checagem de acesso e cabeçalhos `nosniff` + `Content-Security-Policy`.
- Credenciais **só no `.env`** (permissão `600`); nunca no código, no Git, no chat ou em e-mail. Logs de integração mascaram senhas e tokens.
- Na VM: SSH só com chave, `unattended-upgrades`, grupo `docker` só para a TI, sem exposição direta à internet (acesso de fora por VPN).

---

## 8. Verificação: `npm run check`

`scripts/check.js` roda **sem banco**: carrega `src/app.js` (todas as rotas e serviços) e renderiza **todas as telas** com dados de exemplo, em todos os perfis e estados relevantes (vazio, com erro, com alerta, indisponível). Termina com *Tudo certo.* ou mostra a tela que quebrou.
- Toda tela nova ganha um caso no `check.js`.
- Nenhuma entrega e nenhum push sem `npm run check` passando.
- Funcionalidades importantes são validadas também de ponta a ponta (PostgreSQL real e, quando houver tela, navegador), e o resultado vai para a seção *Testes e verificação* do README (quantas verificações, o que cobriram).

---

## 9. Documentação (obrigatória e sempre atualizada)

### 9.1 README.md: documento vivo

Topo:
```markdown
# {{NOME}} – {{EMPRESA}}

> **Documento vivo.** Este README descreve o funcionamento atual do sistema e **deve ser atualizado a cada alteração** (veja [Como manter este README] e o [Histórico de alterações]).
>
> Última atualização: **DD/MM/AAAA** · Versão **X.Y.Z**
```

Seções (adapte as do meio ao domínio; mantenha as de infraestrutura):
1. Visão geral do fluxo
2. Perfis e permissões
3. Telas (incluindo Servidor, Backup e Manutenção)
4. … seções de regras de negócio do roteiro …
5. E-mails automáticos (quem recebe, quando, assunto)
6. Integrações externas (endpoints, proteções, requisitos)
7. Cadastros e cadastros iniciais
8. Tecnologia e estrutura de pastas
9. Banco de dados (tabelas e para que servem)
10. Instalação e execução (Docker recomendado; atualização automática; sem Docker; acessar pela rede)
11. Configuração (.env): tabela com **todas** as variáveis e o que cada uma faz
12. Segurança
13. Rotas (referência técnica)
14. Testes e verificação
15. Status do roteiro e próximas versões (quadro com ✅ / ⏳)
16. Como manter este README
17. Histórico de alterações: tabela `| Data | Versão | Alteração |`, mais recente em cima, data DD/MM/AAAA

**Regra:** toda alteração em código, banco, telas, regras, e-mails, rotas, permissões ou `.env` atualiza, na mesma entrega, as seções afetadas, o status do roteiro, uma linha no histórico, a data e a versão no topo e o `version` do `package.json` (semver: correção = patch, função nova = minor, documentação = patch).

### 9.2 docs/INSTALACAO.md: instalar do zero e mudar de máquina

Partes, nesta ordem:
- **A – Entenda antes de começar:** tabela das partes do sistema (código no GitHub; `.env` copiado à mão; banco e anexos nos volumes, levados juntos no `.zip`), os contêineres, o que acontece ao ligar, nomes fixos (projeto Docker, banco, usuário).
- **B – Regras que evitam os erros conhecidos** (seção 11 deste arquivo, adaptada).
- **C – Instalar no Windows (PC de teste):** Docker Desktop e Git, `git clone`, `.env` com `PORTA_EXTERNA=127.0.0.1:{{PORTA}}` (acesso só local), subir, ligar e desligar.
- **D – Instalar no Linux (VM de produção):** Ubuntu, Docker pelo script oficial, usuário no grupo `docker`, `git clone` em `{{PASTA_SERVIDOR}}`, `.env` com `chmod 600`, subir, firewall (`ufw`), backup diário e limite de logs.
- **E – Levar os dados de uma máquina para outra:** gerar o `.zip` na antiga, levar, ligar a nova e restaurar, conferir e limpar.
- **F – Erros que já aconteceram e a solução:** tabela *mensagem → causa → solução* (comece pela seção 11 e acrescente cada erro novo).
- **G – Fluxo de trabalho:** alterar no PC → `npm run check` → `docker compose up -d --build` → testar → commit e push → na VM: backup, `git pull`, `docker compose up -d --build`, `docker compose ps`, conferir a versão no rodapé. Cuidados ao testar no PC com integrações e e-mail reais (deixar `SMTP_HOST` e URLs de integração vazios para testar sem risco; desligar o PC de teste quando não estiver usando, para não disparar avisos em dobro).
- **H – Checklist da mudança de máquina** (antiga / nova / depois).
- **I – Backup diário com cópia no PC:** como funciona (tabela de horários e arquivos), ligar na VM (`.env`, teste manual, `/etc/cron.d/backup-{{PACOTE}}`), liberar o PC por SSH com chave dedicada, agendar no Windows, conferir, backup manual, restaurar a partir dos arquivos.

### 9.3 docs/OPERACAO-VM.md: dia a dia

0. Antes de começar (tabela *onde está cada coisa na VM*) · 1. Primeira subida · 2. Atualizar (rotina, e *se der errado*) · 3. Mudar o `.env` (e a senha do banco) · 4. Parar, iniciar, reiniciar (sobe sozinho após reiniciar a VM) · 5. Voltar para uma versão anterior · 6. Backup e restauração (agora, conferir o diário, restaurar, teste trimestral, cópia fora da VM) · 7. Rotina de manutenção (tabela diário/semanal/mensal/trimestral) · 8. Ver o que está acontecendo (comandos de log e recursos) · 9. Problemas comuns (tabela) e o que coletar antes de pedir ajuda (sem `.env`, sem senhas) · 10. Regras de ouro.

Rotina de manutenção padrão:

| Quando | O que | Como |
|---|---|---|
| Todo dia | Conferir o backup da madrugada e os alertas | Log do backup; tela *Servidor* |
| Semanal | Disco e contêineres | `df -h /`, `docker system df`, `docker compose ps` |
| Versão nova | Atualizar | Seção 2 |
| Mensal | Atualizar o Ubuntu; ver se pede reinício; limpar imagens | `sudo apt update && sudo apt -y upgrade`; `/var/run/reboot-required`; `docker image prune -f && docker builder prune -f` |
| Trimestral | Teste de restauração; revisar acessos SSH e ao repositório | Seção 6 |

Regras de ouro:
1. Backup antes de atualizar, restaurar ou mexer no banco.
2. Nunca edite código na pasta do servidor; código entra só pelo `git pull`.
3. Nunca rode `docker compose down -v` nem `docker volume prune`.
4. Nunca coloque senha, chave ou token em arquivo do Git, no chat ou em e-mail.
5. Depois de mudar o `.env`, use `docker compose up -d` (não só `restart`).
6. Confira o resultado depois de cada operação (`docker compose ps`, abrir o sistema, versão no rodapé).
7. Avise os usuários antes de qualquer parada, restauração ou reinício.

### 9.4 docs/ESPECIFICACAO-VM.md: a máquina

Resumo (mínimo e recomendado: ex. Ubuntu Server 24.04 LTS, 2 vCPU, 4 GB, 40 GB SSD), o que roda, consumo e crescimento do disco, rede (entrada: porta do sistema só na rede interna, SSH só para a TI; saída: GitHub, Docker Hub, npm, Alpine, SMTP, integrações), endereço fixo/DNS, software, instalação do zero em comandos, operação (atualizações, backup, monitoramento, **limite de logs do Docker** em `/etc/docker/daemon.json` com `max-size: 10m`, `max-file: 5`), segurança e **checklist de entrega da VM**.

### 9.5 Estilo da documentação

- Escrita para quem **opera**, não só para quem programa: passo a passo numerado, um comando por bloco, e depois de cada passo um **"Conferir:"** dizendo o que deve aparecer.
- Comandos prontos para colar, com a pasta certa no `cd`.
- Tabelas para *onde fica cada coisa*, *erros e soluções*, *variáveis*, *rotina*.
- Cada erro real que acontecer vira uma linha na tabela de erros conhecidos, na mesma entrega da correção.

---

## 10. CLAUDE.md do sistema novo

Crie o `CLAUDE.md` na raiz com, no mínimo:

```markdown
# Instruções do projeto – {{NOME}}

## Regra obrigatória: README sempre atualizado
O [README.md](README.md) é a documentação oficial e completa do funcionamento do sistema.
**Toda alteração** em código, banco, telas, regras, e-mails, rotas, permissões ou `.env` deve, na mesma entrega:
1. Atualizar as seções afetadas do README para refletir o comportamento NOVO.
2. Atualizar o quadro "Status do roteiro", quando aplicável.
3. Acrescentar uma linha no "Histórico de alterações" (DD/MM/AAAA, versão e resumo).
4. Atualizar a data e a versão no topo do README e o `version` do package.json (correção = patch, função nova = minor).

Não considere uma tarefa concluída enquanto o README não estiver atualizado.

## Contexto
- Roteiro: [docs/ROTEIRO.md](docs/ROTEIRO.md). Padrão de infraestrutura: [docs/MODELO-NOVO-SISTEMA.md](docs/MODELO-NOVO-SISTEMA.md).
- Stack: Node.js 20+, Express 5, PostgreSQL (`pg`), EJS, express-session + connect-pg-simple, nodemailer, bcryptjs.
- Execução: Docker (`docker compose up -d --build`) é a forma recomendada; `npm run local` é a alternativa sem Docker. Mudanças em dependências, variáveis de ambiente ou arquivos de inicialização devem manter o Dockerfile/docker-compose.yml funcionando.
- Atualização automática: o serviço `atualizador` (perfil `atualizacao`) baixa cada commit novo do `main` e roda `docker compose up -d --build db app`. Por isso `db` e `app` só usam volumes nomeados (nunca `./x:/y`), e só vai para o `main` o que passou no `npm run check`.
- Código, telas, mensagens e documentação em português do Brasil.

## Convenções
- Banco: acrescentar no final de `db/schema.sql`, com comandos idempotentes.
- Todo formulário POST inclui `<%- include('partials/csrf') %>`.
- Permissões checadas no servidor.
- Credenciais só no `.env`. Variável nova: incluir em `.env.example` e na seção de configuração do README.
- Chamadas a sistemas externos só pelo módulo da integração, que grava log.
- Toda tela nova de usuário logado entra no menu lateral; toda tela nova ganha um caso em `scripts/check.js`.
- Antes de entregar: `npm run check` precisa passar.
- (acrescente aqui as regras do domínio à medida que surgirem)
```

Sempre que uma regra nova de domínio ou um cuidado recorrente aparecer durante o desenvolvimento, acrescente no `CLAUDE.md`.

---

## 11. Lições aprendidas (não repita estes erros)

Cada item veio de um problema real em produção. Coloque todos, adaptados, na parte B e na parte F do `docs/INSTALACAO.md`.

1. **Código sempre por `git clone`, nunca ZIP.** ZIP do Windows criou pasta dentro de pasta, permissões erradas (*Internal Server Error*, `EACCES` em `/app/public`) e impede o `git pull`.
2. **Não crie scripts `.sh` no Windows nem cole texto do Windows no `nano`.** O `\r` gera `$'\r': command not found` e pastas com nome `pasta$'\r'`. Na documentação, prefira comandos para colar direto no terminal. Scripts do repositório ficam com LF pelo `.gitattributes`.
3. **Docker pelo script oficial (`get.docker.com`)**, não pelos pacotes do Ubuntu (`docker-compose-plugin` não existe lá).
4. **Nunca use `>` do PowerShell para arquivos binários** (estraga o backup: `invalid byte sequence for encoding "UTF8": 0xff`). No Windows, gere o arquivo dentro do contêiner e copie com `docker compose cp`.
5. **Nada de backup `.sql` de texto.** Use `pg_dump -Fc` + `pg_restore`.
6. **Comandos do banco rodam dentro do contêiner**: copie o arquivo para dentro antes (`could not open input file`).
7. **Pare o `app` antes de apagar ou recriar o banco** (`terminating connection due to administrator command`).
8. **A máquina que restaura precisa de código igual ou mais novo que o do backup** (código mais antigo que o banco não liga; a restauração recusa backup de versão mais nova).
9. **Ajuste o `APP_URL` ao mudar de máquina** (links dos e-mails).
10. **Desligue a máquina antiga depois da migração**, e o PC de teste quando não estiver testando: duas instâncias ligadas mandam avisos em dobro e mexem duas vezes nas integrações.
11. **Nunca `docker compose down -v` nem `docker volume prune`**: apagam banco e anexos sem volta.
12. **`POSTGRES_PASSWORD` só vale na criação do volume.** Trocar no `.env` depois não muda a senha do banco: documente como trocar de verdade.
13. **Rodar fora da pasta do projeto** dá `no configuration file provided`: todo comando da documentação começa com `cd {{PASTA_SERVIDOR}}`.
14. **Usuário fora do grupo `docker`**: `sudo usermod -aG docker $USER` e entrar de novo no SSH.
15. **Logs do Docker enchem o disco** sem o limite em `/etc/docker/daemon.json`.
16. **`ssh` pelo Agendador de Tarefas do Windows trava** esperando entrada: use `ssh -n`, `BatchMode=yes` e o OpenSSH do Windows (`System32\OpenSSH`), não o do Git.
17. **`scp` no Windows confunde `C:` com nome de servidor**: baixe com nome relativo, de dentro da pasta de destino.
18. **O log do cron só existe depois da primeira execução**: documente como conferir se o cron está ativo (`systemctl is-active cron`).
19. **Backup em escrita pode ser baixado pela metade**: grave em `.parcial` e renomeie no fim.
20. **Arquivos com dono `root` não se apagam pelo SFTP** (*Permission denied*): use `sudo rm` no terminal.

---

## 12. Configuração: `.env.example` padrão

Agrupado em blocos comentados, cada variável com uma linha explicando o que faz e o padrão. Blocos obrigatórios (acrescente os do domínio):

```bash
# ===== Aplicação =====
PORT={{PORTA}}
# Vazio = acessível pela rede; 127.0.0.1 = só esta máquina
HOST=
# Endereço público do sistema (usado nos links dos e-mails)
APP_URL=http://localhost:{{PORTA}}
# Troque por um texto longo e aleatório
SESSION_SECRET=troque-por-um-segredo-longo
# true quando o sistema estiver atrás de HTTPS
COOKIE_SECURE=false
# Anexos: pasta (vazio = ./uploads) e tamanho máximo por arquivo em MB
UPLOAD_DIR=
UPLOAD_MAX_MB=8

# ===== Atualização automática pelo GitHub (só no servidor) =====
COMPOSE_PROFILES=
ATUALIZAR_INTERVALO=120
ATUALIZAR_RAMO=main
ATUALIZAR_GIT_TOKEN=

# ===== Saúde do servidor =====
ALERTA_DISCO_PCT=80
ALERTA_DISCO_CRITICO_PCT=90
ALERTA_MEMORIA_PCT=90
ALERTA_PREVISAO_DIAS=60

# ===== Backup diário no servidor =====
BACKUP_DESTINO=
BACKUP_DONO=
BACKUP_DIAS=30

# ===== Banco de dados =====
DATABASE_URL=postgres://usuario:senha@localhost:5432/{{BANCO}}

# ===== Administrador inicial (só na primeira instalação) =====
ADMIN_NOME=Administrador
ADMIN_EMAIL=admin@empresa.com.br
ADMIN_SENHA=troque-esta-senha

# ===== E-mail (SMTP) =====
# Se SMTP_HOST ficar vazio, os e-mails são apenas escritos no console (modo de teste).
SMTP_HOST=
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=
SMTP_PASS=
SMTP_FROM="{{NOME}} <sistema@empresa.com.br>"

# ===== Integrações (uma seção por integração; URL vazia = desligada) =====

# ===== Docker =====
# Defina ANTES do primeiro "docker compose up": depois que o volume existe, trocar aqui não muda a senha do banco.
POSTGRES_USER={{USUARIO_BANCO}}
POSTGRES_PASSWORD=troque-esta-senha-do-banco
PORTA_EXTERNA={{PORTA}}
```

Toda integração tem **modo desligado** (variável de URL vazia): o sistema funciona sem ela, para testes no PC sem risco.

---

## 13. Interface (padrão visual reaproveitável)

Se o roteiro não pedir outro visual, use o mesmo padrão do Mais System:
- Material Design recriado em CSS puro (`public/css/style.css`): cores em variáveis no `:root`, **tema claro, escuro e automático** (`data-tema` no `<html>`, salvo por usuário), fonte Roboto, ícones `<span class="material-symbols-outlined">nome</span>`.
- **Menu lateral** com submenus (`views/partials/header.ejs`); cada tela é independente (navegação só pelo menu); versão do sistema no rodapé do menu.
- Um sistema só: um par de botões, um tipo de cartão, uma escala de raio e de espaço (4, 8, 12, 16, 24, 32, 48).
- Movimento curto e com propósito (150/120/90/200 ms), só `transform`, `opacity` e cor; respeitar `prefers-reduced-motion`.
- Foco sempre visível; alvos de 44px no toque; sem violeta/lilás; cor de situação sempre com texto ou ícone.
- Barra de carregamento em todo envio e navegação; estado visual em ações por `fetch`.
- Formulários de ação em modais (`dialog`).
- Gráficos em SVG gerados no servidor, com legenda e "Ver tabela".
- Favicon e logo em `public/img/icone.png`.

---

## 14. Referência no repositório do Mais System

Se você tiver acesso ao Mais System, leia estes arquivos antes de escrever os equivalentes e **adapte os nomes** (sistema, projeto Docker, banco, pastas, porta). Não copie regra de negócio.

| Assunto | Arquivo de referência |
|---|---|
| Docker | `Dockerfile`, `docker-compose.yml`, `.dockerignore`, `.gitattributes`, `.gitignore` |
| Atualizador | `atualizador/Dockerfile`, `atualizador/atualizar.sh` |
| Inicialização | `scripts/db-schema.js`, `scripts/db-seed.js` (parte do admin inicial), `scripts/local.js`, `src/server.js` |
| Verificação | `scripts/check.js` (a estrutura; os casos são do domínio) |
| Backup | `src/services/backup.js`, `scripts/backup.js`, `scripts/restaurar.js`, `scripts/backup-vm.sh`, `scripts/baixar-backups.ps1`, `views/admin/backup.ejs` |
| Saúde e manutenção | `src/services/saude.js`, `src/services/manutencao.js`, `views/admin/servidor.ejs`, `views/admin/manutencao.ejs`, `views/partials/manutencao-*.ejs` |
| Segurança | `src/middleware/auth.js`, `src/middleware/csrf.js`, `src/routes/auth.js`, `src/services/anexos.js`, configuração de sessão em `src/app.js` |
| E-mail | `src/services/email.js` (modo console sem SMTP) |
| Interface | `public/css/style.css`, `views/partials/header.ejs`, `views/partials/csrf.ejs` |
| Documentação | `README.md` (estrutura e seções de infraestrutura), `docs/INSTALACAO.md`, `docs/OPERACAO-VM.md`, `docs/ESPECIFICACAO-VM.md`, `CLAUDE.md` |

---

## 15. Ordem de execução

**Fase 0 – Entender e confirmar.** Leia a Ficha e o `docs/ROTEIRO.md`. Pergunte o que faltar na Ficha. Liste para o usuário: entidades/tabelas, perfis, telas, e-mails e integrações que você entendeu, e confirme antes de codar.

**Fase 1 – Esqueleto de infraestrutura** (sem funcionalidade de negócio):
`package.json`, Dockerfile, docker-compose (com atualizador), `.env.example`, `.gitignore`/`.dockerignore`/`.gitattributes`, `db/schema.sql` (usuários, sessão, `configuracoes`, notificações/alertas, medições de saúde), `db-schema.js`, `db-seed.js` (admin inicial), `local.js`, `server.js`, `app.js`, login/logout, CSRF, menu lateral com versão, tema, `check.js`, `CLAUDE.md` e README inicial.
**Conferir:** `npm run check` passa; `docker compose up -d --build` sobe; login com o admin do `.env` funciona; `docker compose down` e `up` de novo mantêm os dados.

**Fase 2 – Administração:** Usuários, Servidor (saúde), Backup (tela + scripts), Manutenção.
**Conferir:** gerar um .zip, apagar um registro, restaurar e ver o registro de volta; restaurar arquivo inválido é recusado sem mudar nada.

**Fase 3 – Funcionalidades do roteiro**, uma por vez. A cada uma: schema idempotente, rotas com permissão no servidor, telas no menu, caso no `check.js`, README (seções, status do roteiro, histórico, versão).

**Fase 4 – Documentação de operação:** `docs/INSTALACAO.md`, `docs/OPERACAO-VM.md`, `docs/ESPECIFICACAO-VM.md` completos (seção 9), com os nomes e pastas deste sistema.

**Fase 5 – Validação de ponta a ponta:** PostgreSQL real e navegador; resultado registrado em *Testes e verificação* do README.

## 16. Definição de pronto (cada entrega)

- [ ] `npm run check` termina com *Tudo certo.*
- [ ] `docker compose up -d --build` sobe do zero com só o `.env` preenchido
- [ ] Esquema idempotente (subir duas vezes não dá erro nem duplica dados)
- [ ] Nenhuma pasta da máquina montada em `db`/`app`
- [ ] Variável nova no `.env.example` e na tabela de configuração do README
- [ ] Tela nova no menu lateral e no `check.js`
- [ ] Permissões checadas no servidor; CSRF em todo POST
- [ ] README: seções afetadas, status do roteiro, histórico, data e versão no topo; `package.json` com a mesma versão
- [ ] Erro novo de instalação ou operação registrado na tabela de erros conhecidos
- [ ] Nenhuma senha, token ou dado pessoal em arquivo versionado
