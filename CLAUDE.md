# Instruções do projeto – Mais System (Mais Internet)

## Regra obrigatória: README sempre atualizado
O [README.md](README.md) é a documentação oficial e completa do funcionamento do sistema.
**Toda alteração** em código, banco, telas, regras, e-mails, rotas, permissões ou `.env` deve, na mesma entrega:
1. Atualizar as seções afetadas do README para refletir o comportamento NOVO (nunca deixe descrição desatualizada).
2. Atualizar o quadro "Status do roteiro" (seção 16), quando aplicável.
3. Acrescentar uma linha no "Histórico de alterações" (data no formato DD/MM/AAAA, versão e resumo do que mudou).
4. Atualizar a data e a versão no topo do README e o campo `version` do package.json (semver: correção = patch, função nova = minor).

Não considere uma tarefa concluída enquanto o README não estiver atualizado.

## Contexto
- Roteiro original: [docs/ROTEIRO.md](docs/ROTEIRO.md).
- Stack: Node.js 20+, Express 5, PostgreSQL (`pg`), EJS, express-session + connect-pg-simple, nodemailer, bcryptjs.
- Execução: Docker (`docker compose up -d --build`) é a forma recomendada; `npm run local` é a alternativa sem Docker. Mudanças em dependências, variáveis de ambiente ou arquivos de inicialização devem manter o Dockerfile/docker-compose.yml funcionando.
- **Atualização automática:** no servidor, o serviço `atualizador` ([atualizador/](atualizador/), perfil `atualizacao`) baixa cada commit novo do `main` e roda `docker compose up -d --build db app` de dentro de um contêiner. Por isso `db` e `app` só usam **volumes nomeados** (nunca pasta da máquina, como `./x:/y`), e tudo que vai para o `main` entra em produção em até 2 minutos: só faça push do que passou no `npm run check`.
- Código, telas, mensagens e documentação em **português do Brasil**.

## Convenções
- Mudanças no banco: acrescentar no final de `db/schema.sql` com comandos idempotentes (`ADD COLUMN IF NOT EXISTS` etc.).
- Toda ação sobre uma demanda gera um evento via `registrarEvento()` ([src/services/eventos.js](src/services/eventos.js)); marque `interno: true` quando o solicitante não deve ver.
- Todo formulário POST inclui `<%- include('partials/csrf') %>`.
- Permissões são checadas no servidor (`exigirEquipe`, `exigirFuncao('chave')`, `carregar()` nas rotas). Nunca use `usuario.perfil` (coluna antiga, só compatibilidade) para permissão.
- **Separação entre equipes:** toda consulta/ação de atendimento usa a equipe da demanda (`podeAtender(usuario, demanda)` e `equipe_id`). Nenhuma equipe, nem o admin, pode ver demandas de outra. Nunca liste demandas sem filtrar por `equipe_id` ou `solicitante_id`.
- **Lixeira:** demandas com `excluida_em` preenchido estão na lixeira e devem ficar invisíveis. `buscarDemanda()` e `listarDemandas()` já filtram. Toda consulta nova em `demandas` precisa de `excluida_em IS NULL`. Regras em [src/services/lixeira.js](src/services/lixeira.js). Usuários também têm lixeira (`excluido_em` sem `apagado_em`); listas de usuários filtram `excluido_em IS NULL`.
- **Voalle:** toda ação nova sobre uma demanda deve chamar a função `apos...()` correspondente de [src/services/voalle-fluxo.js](src/services/voalle-fluxo.js), para virar relato na solicitação.
- Notificações saem de `registrarEvento()` ([src/services/notificacoes.js](src/services/notificacoes.js)): ao criar um tipo de evento novo, defina quem recebe em `montar()`.
- Interface: padrão Material Design em [public/css/style.css](public/css/style.css) (variáveis de cor no `:root`, com tema escuro). O tema vem de `data-tema` no `<html>` (`auto`/`claro`/`escuro`, salvo em `usuarios.tema`): cor nova é sempre variável, definida no `:root` e nos dois blocos escuros (`@media` e `[data-tema="escuro"]`). Formulários de ação na tela da demanda ficam em modais (`dialog.dialogo`, aberto por `data-abrir-dialogo`). Telas de trabalho (Kanban, demanda) usam o modo **tela cheia**: passe `telaCheia: true` no render e marque a área principal com `.tela-corpo`; a página não rola no computador e a rolagem fica dentro das áreas (colunas, histórico). Toda ação nova da demanda entra no cartão *Ações* ou no menu ⋯ dos dados, sem fazer a página rolar. Ícones com `<span class="material-symbols-outlined">nome</span>`. Use o MCP `mui-mcp` para consultar o padrão MUI.
- **Regras de design** (adaptadas da skill `taste-skill`, Leonxlnx/taste-skill, para um sistema interno):
  - **Um sistema só:** um par de botões (`.botao` e `.botao.secundario`), um tipo de cartão (`.cartao`), uma escala de raio (`--raio`) e de espaço (`--s-1` a `--s-7`: 4, 8, 12, 16, 24, 32, 48). Não crie estilos paralelos.
  - **Movimento com propósito:** use os tokens `--m-in` (150ms), `--m-out` (120ms), `--m-press` (90ms), `--m-panel` (200ms) e a curva `--ease`. Botão sobe 1px no hover e afunda 1px + escala .985 no clique; cartão clicável sobe 2px. Anime só `transform`, `opacity` e cor; nunca largura/altura/margem. Nada aparece ou se move ao rolar a página; sem quique, brilho, rotação ou carrossel.
  - **Foco e toque:** foco sempre visível (anel de 2px, `:focus-visible`); campo focado com anel suave de 3px; alvos de 44px em telas de toque.
  - **Cor:** sem violeta/lilás. Cor de situação (prioridade, prazo, status) sempre junto com texto ou ícone, nunca só a cor. Texto sempre nas cores de texto (`--texto`, `--suave`).
  - **Reduzir movimento:** com `prefers-reduced-motion`, tudo fica parado e nada fica escondido.
  - **Carregamento:** todo envio de formulário e navegação mostra a barra de carregamento (`#carregando`) e o indicador no botão; ações por `fetch` usam um estado visual (ex.: `.salvando`).
  - **Menu:** toda tela nova de usuário logado entra no menu lateral (`views/partials/header.ejs`, lista `itens`), como item ou submenu. **Cada tela é independente:** não coloque abas ou atalhos para as outras telas do mesmo grupo (a navegação é só pelo menu). Filtros e opções de visualização da própria tela (ex.: período do dashboard) ficam dentro da tela, não viram submenu.
  - **Gráficos:** siga a skill de visualização (paleta validada `--serie-*` e `--sit-*`, linhas de 2px, barras ≤ 24px com ponta arredondada de 4px, legenda + "Ver tabela" em todo gráfico). Gere o SVG em [src/services/graficos.js](src/services/graficos.js).
- **Perfis de acesso e funções:** as permissões vêm do perfil de acesso do usuário (`perfis_acesso.funcoes`, `usuarios.perfil_id`; tela *Administração > Perfis de acesso*). Função nova entra no catálogo `GRUPOS_FUNCOES` de `src/helpers.js` (com `requer` se depender de outra), é protegida com `exigirFuncao('chave')` (área nova da Administração: também em `AREAS_ADMIN`), o item do menu só aparece com `temFuncao(usuario, 'chave')`, e em SQL use `sqlTemFuncao('chave')` (ex.: quem recebe avisos). Avalie incluir a função nova no perfil Administrador pela migração. Sempre sobra um usuário ativo com `admin.usuarios` e `admin.perfis` (`perfis.garantirAdministrador()`).
- **Formulários** (`/formularios`, tabelas `formulario_*`): cada usuário vê só os próprios e os compartilhados com ele (`carregar()` em `src/services/formularios.js`; nem o admin vê os dos outros). O link público `/f/<token>` não exige login (a menos que `exige_login`); resposta anônima nunca guarda usuário nem IP. Imagens do formulário só por `validarImagens()` e entregues por `/f/:token/img/:id`.
- **Organização pessoal** (`/organizacao`, tabelas `org_*`): quadro privado de cada usuário. Toda consulta/ação filtra por `usuario_id` do dono (nem o admin vê o de outro). Não é demanda: não usa `registrarEvento()` nem Voalle; a atividade do cartão vai em `org_atividades`.
- Imagens anexadas: sempre por `salvarAnexos()`/`validarImagens()` ([src/services/anexos.js](src/services/anexos.js)) e entregues só por `/anexos/:id` (checagem de acesso).
- **Só no sistema:** `demandas.sem_voalle = true` (atendimento registrado com "Enviar para a Voalle" desmarcado) nunca abre protocolo sozinho (nem ao reabrir); só pela escolha explícita "Integrar e concluir" ou pelo envio manual. Nome/setor do solicitante: use `solicitante_nome`/`solicitante_setor`/`solicitante_email` do `SELECT_DEMANDA` (já considera `solicitante_externo`, `solicitante_setor_id` e `sem_solicitante`). Com `sem_solicitante = true`, `solicitante_id` é só quem registrou: não trate essa pessoa como solicitante (avisos, "Meus chamados", setor, Voalle).
- **Chamado × demanda:** quem pede vê **chamado** (*Meus chamados*, *Abrir chamado*, e-mails ao solicitante); a equipe vê **demanda**. Não há botão de abrir no menu lateral: fica só em *Meus chamados*. O nome do sistema é **Mais System**.
- **Apontamento interno** fica só no Mais System: não vai para a Voalle (`aposApontamento()` não envia nada) nem gera e-mail.
- **Envio à Voalle sem formulário:** o envio manual usa os dados da triagem (`enviarPelaTriagem()` em voalle-fluxo: tipo pelo código da categoria, prioridade pelo peso, prazo) e só é liberado depois da triagem (`faltaParaEnviar()`). Excluir uma demanda cancela a solicitação aberta na Voalle (`aposExclusao()`, `VOALLE_STATUS_CANCELAMENTO`).
- Usuários são identificados na Voalle pelo **CPF** (`usuarios.cpf`); regras de envio/sincronização ficam em [src/services/voalle-fluxo.js](src/services/voalle-fluxo.js).
- Credenciais só no `.env`; nunca no código. Ao criar uma variável nova, inclua em `.env.example` e na seção 12 do README.
- Chamadas à Voalle só passam por [src/services/voalle.js](src/services/voalle.js), que grava tudo em `voalle_logs`.
- Antes de entregar: `npm run check` precisa passar. Se criar uma tela nova, adicione um caso em `scripts/check.js`.
