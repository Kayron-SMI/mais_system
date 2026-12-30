# Mais System – Mais Internet

> **Documento vivo.** Este README descreve o funcionamento atual do sistema e **deve ser atualizado a cada alteração** (veja [Como manter este README](#como-manter-este-readme) e o [Histórico de alterações](#histórico-de-alterações)).
>
> Última atualização: **30/12/2026** · Versão **1.74.0**

Sistema interno para receber, organizar e acompanhar pedidos feitos às **equipes de atendimento** da Mais Internet. Hoje são duas: **Sistemas (T.I)** e **Marketing**, e o administrador pode criar outras. Funciona assim:

- quem pede escolhe a equipe e descreve a demanda;
- cada equipe organiza e atende **a própria fila**, separada das outras;
- comentários, apontamentos e andamentos aceitam **imagens** (prints), cada uma com a sua descrição;
- todos têm uma **central de notificações** (sino no topo) com tudo o que aconteceu nas suas demandas, inclusive **avisos de prazo** perto do vencimento;
- cada atendente organiza as demandas de que é responsável no seu **Kanban** individual, e a equipe acompanha as entregas em **Dashboards**;
- as demandas de um período viram uma **apresentação** no padrão visual da Mais Internet: dá para editar clicando nos textos do slide, colocar fotos, guardar em pastas, apresentar no navegador, mandar por **link público** e baixar em **PowerPoint**, com animações (ou no visual de um modelo que a pessoa importar);
- cada pessoa tem a sua **Organização pessoal**: um quadro privado estilo Trello, com listas e cartões livres (e pode compartilhar um cartão);
- o que cada pessoa pode fazer vem do seu **perfil de acesso** (um conjunto de funções), criado e ajustado na Administração;
- quem tem a função cria **Formulários** (estilo Google Formulários), com link para responder sem login, respostas e resumo, e pode **concluir** cada pesquisa e **reabrir para uma nova**, comparando as pesquisas na aba **Evolução**;
- a navegação é por um **menu lateral** com submenus;
- o solicitante acompanha tudo até a conclusão e recebe avisos por e-mail;
- **toda demanda abre um protocolo na Voalle automaticamente**, só com título e descrição. A triagem categoriza a solicitação (matriz da categoria), tudo o que acontece depois vira **relato**, e a conclusão **encerra** a solicitação na Voalle.

O roteiro original do projeto está em [docs/ROTEIRO.md](docs/ROTEIRO.md).

---

## Sumário

1. [Visão geral do fluxo](#1-visão-geral-do-fluxo)
2. [Equipes, perfis e permissões](#2-equipes-perfis-e-permissões)
3. [Telas](#3-telas)
4. [Ciclo de vida de uma demanda](#4-ciclo-de-vida-de-uma-demanda)
5. [Histórico, imagens e notificações](#5-histórico-imagens-e-notificações)
6. [E-mails automáticos](#6-e-mails-automáticos)
7. [Integração com a Voalle](#7-integração-com-a-voalle)
8. [Cadastros](#8-cadastros)
9. [Tecnologia e estrutura de pastas](#9-tecnologia-e-estrutura-de-pastas)
10. [Banco de dados](#10-banco-de-dados)
11. [Instalação e execução](#11-instalação-e-execução)
12. [Configuração (.env)](#12-configuração-env)
13. [Segurança](#13-segurança)
14. [Rotas (referência técnica)](#14-rotas-referência-técnica)
15. [Testes e verificação](#15-testes-e-verificação)
16. [Status do roteiro e próximas versões](#16-status-do-roteiro-e-próximas-versões)
17. [Como manter este README](#como-manter-este-readme)
18. [Histórico de alterações](#histórico-de-alterações)

---

## 1. Visão geral do fluxo

```
Solicitante                     Equipe escolhida (Sistemas ou Marketing)          Voalle
───────────                     ────────────────────────────────────────          ──────
Abre um chamado ─────────────► E-mail "Nova demanda" só para essa equipe
(título + descrição)            Entra no painel dela como "Sem atendente"
                                       │
                                Triagem: responsável, categoria,
◄──── E-mail "triada" ───────── subcategoria, peso (1-5) e prazo
                                       │
◄──── E-mail a cada andamento ─ Andamentos (Em análise, Encaminhada ao suporte...)
                                       │
                                (se precisar) Enviar para a Voalle ─────────────► abre solicitação interna
                                  (só depois da triagem; tipo, prioridade           (prazo = triagem)
                                   e prazo vêm dela)
                                  solicitante = CPF de quem pediu
                                  responsável = CPF de quem assumiu ────────────► define o responsável
◄──── E-mail com protocolo ──── grava o protocolo na demanda ◄─────────────────── devolve o protocolo
                                       │
                                Encaminhada ao suporte de terceiros ───────────► relato automático
◄──── E-mail "Concluída" ────── Concluída (com a solução) ─────────────────────► relato com a solução
                                (pode ser reaberta se necessário)
```

Comentários podem ser trocados a qualquer momento pelos dois lados, e cada comentário avisa a outra parte por e-mail.

---

## 2. Equipes, perfis e permissões

### 2.1 Equipes
- **Não existem mais setores** (desde a 1.55.0): a empresa é organizada só em **equipes**. **Toda pessoa** faz parte de **uma ou mais** equipes (tabela `usuario_equipes`), com uma **equipe principal** (`usuarios.equipe_id`). O que diferencia as pessoas de uma mesma equipe é o **perfil de acesso** (seção 2.2): na equipe Suporte, por exemplo, uns atendem e outros só abrem chamados.
- Equipes que **recebem chamados** (Sistemas (T.I), Marketing, NOC, Suporte...; opção *Recebe chamados* em *Administração > Equipes*) têm **fila, painel e e-mails próprios** e aparecem em *Abrir chamado*. As outras (Comercial, Financeiro, Gerência...) são só a equipe das pessoas: não recebem chamados nem têm fila.
- Ao abrir um chamado, quem pede escolhe para qual equipe ele vai (só as que recebem chamados). A demanda entra **só** no painel dessa equipe e guarda a **equipe de quem pediu** (`demandas.solicitante_equipe_id`: a principal de quem abre, ou a informada no registro de atendimento), que não muda se a pessoa trocar de equipe depois.
- **Uma equipe não vê as demandas da outra.** Isso vale também para quem tem todas as funções: o administrador da equipe Sistemas **não vê** as demandas do Marketing (nem pelo painel, nem pelo link direto).
- **Exceções (só ver e comentar, nunca atender):**
  - a função **Ver todas as demandas** (área *Acompanhamento*, seção 2.2; ex.: o perfil *Gerência*): **vê e comenta** as demandas de **todas** as equipes, na mesma tela **Demandas da equipe** de quem atende (filtro **Equipe** com *Todas as equipes*); com *Dashboards de todas as equipes*, vê também os dashboards de todas na tela **Dashboards**. Apontamentos internos, só com a função *Ver e registrar apontamentos internos*. Com **Editar dados das demandas**, também edita título e descrição, altera o solicitante e exclui; com **Transferir demandas**, transfere (nas demandas que acompanha, também como supervisor).
  - os **supervisores** de cada equipe (escolhidos em *Administração > Equipes*; uma pessoa pode supervisionar várias equipes; não é função de perfil; quem supervisiona uma equipe é **integrante** dela automaticamente e não sai dos integrantes enquanto supervisiona): veem e comentam as demandas que a equipe **recebe** e as que os **membros dela abrem** (pela equipe de quem pediu), e os **dashboards** dessas demandas, nas mesmas telas **Demandas da equipe** e **Dashboards** de quem atende (filtro **Equipe** dentro da tela; seção 3). O supervisor da equipe que **recebeu** a demanda também pode **transferi-la** (seção 4.4.1). O supervisor da equipe que **recebe** também vê e registra os **apontamentos internos** dela; o supervisor só do lado de quem pediu, não.
  - Triagem, assumir, andamentos, reabrir, excluir e Voalle continuam só com a equipe da demanda (a **transferência** também pode ser feita pelo supervisor da equipe que recebeu).
- **Quem atende** (função *Atender demandas*) atende as demandas de todas as suas equipes **que recebem chamados**. Não existe "equipe da vez": as telas **Demandas da equipe** e **Dashboards** juntam **todas** as equipes da pessoa (as em que atende e as que supervisiona), com o filtro **Equipe** dentro da tela (*Todas as suas equipes* ou uma); *Kanban* e *Excluídas* juntam as equipes em que atende. Ao **registrar um atendimento**, quem atende em mais de uma escolhe em qual equipe (o padrão é a principal).
- **Abertura automática na Voalle por equipe:** cada equipe diz se os chamados abertos **pelos membros dela** abrem o protocolo na Voalle sozinhos (seção 7.2). Era a regra do antigo setor.
- As equipes, os supervisores e essas opções ficam em *Administração > Equipes* (seção 8).
- **Na atualização para a 1.55.0**, cada setor virou uma equipe: a de mesmo nome, se já existia (o setor *Sistemas* foi para a equipe *Sistemas (T.I)*, o *Suporte* para a equipe *Suporte*), senão uma equipe nova **sem** *Recebe chamados*. As pessoas do setor entraram na equipe (quem não tinha equipe principal ganhou essa), os chamados antigos guardaram a equipe do solicitante (o setor que valia na demanda), os pedidos de cadastro pendentes ganharam a equipe do setor e a regra *sem abertura automática na Voalle* passou para a equipe. A tabela `setores` e as colunas `setor_id` ficam só como legado (um backup antigo restaurado é convertido do mesmo jeito).

### 2.2 Perfis de acesso e funções
O que cada pessoa pode fazer vem do **perfil de acesso** dela. Um perfil é um conjunto de **funções**. Os perfis são criados e editados em *Administração > Perfis de acesso* (seção 8), e cada usuário recebe um perfil no cadastro (*Administração > Usuários*). Quem está num perfil usa **só** as funções dele. Mudar as funções de um perfil vale na hora para todos os usuários dele.

**Todos, em qualquer perfil:** entrar, *Minha conta* (trocar a senha), *Notificações* e abrir (pelo link ou pela notificação) as demandas em que a pessoa é o solicitante, para ver e comentar. Abrir chamado e a tela *Meus chamados* dependem da função **Abrir chamados**.

**Funções** (catálogo `GRUPOS_FUNCOES` em [src/helpers.js](src/helpers.js)), agrupadas por área:

| Área | Função | O que libera |
|---|---|---|
| Atendimento | **Abrir chamados** | Tela *Meus chamados* (no menu) com o botão *Abrir chamado*: abrir chamados para **qualquer** equipe e acompanhar os próprios. Também é por ela que a equipe **registra um atendimento**. Desmarcada, *Meus chamados* some do menu e `/demandas/minhas`, `/demandas/nova` e o envio respondem *Acesso negado* (a pessoa ainda abre, pelo link ou pela notificação, uma demanda em que já é solicitante). Na atualização para a 1.50.0, entrou em **todos** os perfis que já existiam. |
| Atendimento | **Atender demandas da equipe** | *Demandas* da equipe (lista, Kanban, Excluídas para consulta), detalhe, comentário, apontamento interno, triagem, assumir, andamento, reabrir, Voalle e registrar atendimento próprio. **O usuário precisa estar em uma equipe que recebe chamados.** Também define quem recebe os avisos da equipe (nova demanda, prazos). |
| Atendimento | **Dashboards** | Gráficos da equipe. Precisa de *Atender demandas*. |
| Atendimento | **Editar título e descrição** | Na própria equipe, antes de ir para a Voalle. Precisa de *Atender demandas*. |
| Atendimento | **Excluir demandas e cuidar da lixeira** | Excluir (com motivo e confirmação), restaurar, excluir definitivamente e remover registros. Precisa de *Atender demandas*. |
| Acompanhamento | **Ver todas as demandas** | Na tela **Demandas da equipe** (`/painel`, a mesma de quem atende, com todos os filtros): as demandas de **todas as equipes** (filtro **Equipe**: *Todas as equipes*, as suas e as outras). Abre qualquer demanda e **comenta** (o comentário avisa o solicitante e a equipe, por notificação e e-mail, e vira relato na Voalle como qualquer comentário). **Não atende** (triagem, assumir, andamentos, reabrir, excluir, Voalle). Não precisa ter equipe. Sem a função abaixo, **não vê** os apontamentos internos. |
| Acompanhamento | **Ver e registrar apontamentos internos** | Nas demandas de todas as equipes (por *Ver todas as demandas*): vê os apontamentos e eventos internos (e as imagens deles) e registra apontamentos pelo botão *Apontamento interno* no cartão *Acompanhamento*. Desmarcada, só a equipe que atende (e os supervisores dela) veem. Precisa de *Ver todas as demandas*. |
| Acompanhamento | **Editar dados das demandas** | Nas demandas que a pessoa **acompanha** (por *Ver todas as demandas* ou como **supervisor**), o menu **⋯** do cartão *Dados* passa a ter **Editar título e descrição** (só antes de ir para a Voalle), **Alterar solicitante** (ou *Definir solicitante*) e **Excluir demanda**, iguais aos da equipe (histórico, Voalle e lixeira). Não dá triagem, andamento nem envio à Voalle. A demanda excluída vai para a lixeira da equipe que atende. |
| Acompanhamento | **Transferir demandas** | Nas demandas que a pessoa **acompanha**, a opção **Transferência** do andamento: o cartão *Acompanhamento* mostra o botão **Transferir demanda**, que envia a demanda para outra equipe que recebe chamados e/ou para uma pessoa que atende nela (seção 4.4.1). Os outros andamentos continuam só com a equipe. |
| Acompanhamento | **Dashboards de todas as equipes** | Na tela **Dashboards** (`/painel/dashboards`, item do menu, sem submenu): os mesmos dashboards da equipe (seção 3.4), mas com as demandas de **todas as equipes** e o filtro **Equipe**. Precisa de *Ver todas as demandas*. |
| Ferramentas | **Organização pessoal** | Quadro pessoal privado; marcar alguém num cartão mostra só aquele cartão à pessoa (seção 3.5). |
| Ferramentas | **Agenda** | Compromissos com avisos e convidados (seção 3.11). Só quem tem a função pode ser convidado. |
| Ferramentas | **Formulários** | Seção 3.10. |
| Ferramentas | **Apresentações** | Gerar, editar e compartilhar por link apresentações com as demandas que a pessoa vê em *Demandas da equipe*, e importar modelos (seção 3.12). Quem não atende, não supervisiona e não tem *Ver todas as demandas* não vê a tela, mesmo com a função. |
| Administração | **Usuários** | Cadastro de usuários de **todas** as equipes, senhas, perfil de cada um e lixeira de usuários. |
| Administração | **Perfis de acesso** | Criar perfis e escolher as funções de cada um. |
| Administração | **Equipes**, **Categorias**, **Tipos de andamento** | O cadastro de mesmo nome (seção 8). As funções antigas *Setores* e *Supervisão* saíram na 1.55.0 (foram tiradas dos perfis na atualização). |
| Administração | **Servidor** | Tela de saúde do servidor; **recebe os alertas** por e-mail e notificação (seção 3.7). |
| Administração | **Backup** | Baixar e restaurar o backup completo (seção 3.8). |
| Administração | **Manutenção** | Recebe o **lembrete de manutenção** e configura o intervalo (seção 3.9). |

**Perfis iniciais** (criados na atualização para a versão 1.43.0, a partir do perfil fixo de cada um; podem ser editados):

| Perfil | Funções |
|---|---|
| **Solicitante** | Abrir chamados, Organização pessoal e Agenda |
| **Atendente** | Abrir chamados, Atender demandas, Dashboards, Organização pessoal e Agenda |
| **Administrador** | Todas |

- **Nenhum perfil atende demandas de outra equipe**, nem com todas as funções: o atendimento é sempre das equipes do usuário. Só *Ver todas as demandas* e os supervisores **veem** demandas de outras equipes.
- **Supervisão não é função de perfil:** o supervisor é escolhido em cada equipe (*Administração > Equipes*), qualquer que seja o perfil dele. O perfil *Gerência*, por exemplo, vê tudo pela função *Ver todas as demandas*.
- Sem a função, o item **some do menu** e as rotas respondem "Acesso negado". A Administração mostra só as áreas liberadas; *Administração* abre a primeira delas.
- **Proteções:** precisa sobrar pelo menos um usuário ativo com **Usuários** e **Perfis de acesso**. Ninguém tira *Perfis de acesso* do próprio perfil, troca a própria conta para um perfil sem *Usuários* ou desativa a própria conta.
- A coluna antiga `usuarios.perfil` (solicitante/atendente/admin) continua preenchida a partir das funções, só para compatibilidade com backups antigos. Nenhuma permissão usa essa coluna.
- O topo da tela mostra **nome e equipe principal** (ex.: *Bruna – Comercial*). Não há seletor de equipe no topo: a equipe é um filtro dentro de cada tela (seção 3.1).
- Um usuário desativado, ou cuja equipe foi desativada, perde o acesso ao atendimento na próxima ação.
- Quem tenta abrir uma demanda que não é sua nem da sua equipe recebe "Acesso negado".

---

## 3. Telas

| Tela | Endereço | Quem usa | O que faz |
|---|---|---|---|
| **Cadastrar** | `/cadastro` | Público (sem login) | **Pedido de cadastro:** nome, e-mail, CPF, **perfil de acesso** (com a descrição do perfil), **a equipe da pessoa** (obrigatória; perfil que atende demandas precisa de uma equipe que recebe chamados) e senha (com confirmação). O formulário é compacto e **não muda de tamanho** ao escolher o perfil, para caber na tela sem rolagem. O pedido **não cria o usuário**: vai para *Administração > Usuários > Cadastros pendentes* e os administradores recebem um e-mail. Recusa e-mail/CPF que já têm usuário (inclusive na lixeira) ou pedido pendente. Limite de 5 pedidos por hora por IP. Seção 8. |
| **Login** | `/login` | Todos | Tela de acesso com a logo da Mais, fundo com padrão de ícones (wi-fi, atendimento, chamado, roteador...) e ondas azuis da marca, que acompanha o tema claro/escuro do aparelho. No topo do cartão, o seletor **Entrar \| Cadastrar**. E-mail e senha; quem ainda tem pedido de cadastro pendente e digita a senha do pedido recebe o aviso de que aguarda aprovação. Depois de entrar, quem atende demandas (função *Atender demandas*, com equipe) vai para *Demandas da equipe*; quem tem *Abrir chamados*, para Meus chamados; o supervisor de alguma equipe e quem tem *Ver todas as demandas* também vão para *Demandas da equipe*; os demais, para a primeira tela liberada (Organização pessoal, Formulários, Administração ou, sem nenhuma, Notificações). |
| **Minha conta** | `/conta` | Todos | Mostra nome, e-mail, **equipe principal** (e as outras equipes), as equipes que **supervisiona**, **perfil de acesso** e as funções dele, e permite trocar a senha (mínimo de 8 caracteres). O **tema** (Claro, Escuro ou Automático) fica no ícone de sol/lua da barra superior, em todas as telas. |
| **Abrir chamado** | `/demandas/nova` | Função *Abrir chamados* (pelo botão **Abrir chamado** em *Meus chamados*) | Quem pede **abre um chamado**; a equipe que recebe trata como **demanda**. Escolher a **equipe** (só as que recebem chamados: Sistemas (T.I), Marketing...) e informar **título** (até 200 caracteres) e **descrição**, com **imagens** opcionais (seção 5.2). Prazo e categoria são definidos pela equipe. **Encaminhar para** (opcional): depois de escolher a equipe, dá para escolher **quem vai atender**, entre as pessoas que atendem naquela equipe; a demanda já chega com essa pessoa como **responsável** (entra no *Meu Kanban* dela) e ela recebe a notificação *Demanda #N encaminhada para você*. Em branco, a equipe define o responsável. Quem atende demandas também pode **registrar um atendimento próprio**: informam o **solicitante** (cadastrado ou de fora) e a **equipe do solicitante**, ficam como responsáveis e escolhem se vai para a Voalle (seção 4.1). |
| **Meus chamados** | `/demandas/minhas` | Função *Abrir chamados* | Tem o botão **Abrir chamado** (o único lugar para abrir). Lista os chamados do usuário, de todas as equipes, na mesma tabela de *Demandas da equipe* (sem a coluna Solicitante): Nº e protocolo Voalle, chamado, **Responsável / Equipe**, prazo e status. **Pesquisar** e a situação (todos, em aberto, encerrados) aplicam na hora, sem recarregar a página. **Paginação:** mostra **5 por página** (o menor, padrão); no rodapé da lista, **Mostrar 5 / 10 / 20 / 25 / 50 / 100 por página** (a escolha fica guardada para a pessoa, nesta tela; quem tinha guardado 30 volta ao padrão), *1–5 de 64* e os botões de primeira, anterior, próxima e última página. Trocar de página ou a quantidade **atualiza a lista na hora**, sem recarregar a página (o seletor continua em foco); mudar um filtro volta à página 1. |
| **Demandas da equipe** (lista) | `/painel` | Função *Atender demandas* (com equipe), supervisor de alguma equipe ou função *Ver todas as demandas* | **Só as demandas das equipes da pessoa**: as que as equipes em que ela atende **recebem** e, nas equipes que ela **supervisiona**, as que a equipe recebe e as que os **membros abrem** (seção 2.1). Com mais de uma equipe, o filtro **Equipe** (*Todas as suas equipes* ou uma; equipe só supervisionada aparece com *(supervisão)*); o supervisor vê uma dica explicando o que aparece. O título diz a equipe escolhida (ou *suas equipes*). Nas demandas de equipes em que não atende, o supervisor só vê e comenta (cartão **Acompanhamento**; o *Voltar* leva para cá). **Com *Ver todas as demandas***, a mesma tela mostra as demandas de **todas as equipes** (o título diz *todas as equipes*), com os mesmos filtros; o filtro **Equipe** traz *Todas as equipes*, o grupo *Suas equipes* e o grupo *Outras equipes*. Nas equipes em que não atende, a pessoa só vê e comenta (cartão **Acompanhamento**). Os endereços antigos `/demandas/todas`, `/demandas/supervisao` e os dashboards deles redirecionam para `/painel` e `/painel/dashboards` (com os filtros do endereço). **Barra de filtros** (tudo aplica **na hora**, sem botão *Filtrar* e sem recarregar a página: a lista é trocada no lugar, e o que está sendo digitado fica como está): **Pesquisar** (título, descrição, solicitante, nº `#123` ou protocolo; aplica ao parar de digitar ou com Enter), o botão **Filtros** (com o número de filtros ativos) e **Atualizar** (recarrega só a lista). **Filtros** abre um modal com **Equipe**, **Responsável** (todos, *Sem atendente*, cada atendente das equipes do recorte), **Status** (em aberto, prazo vencido, **a vencer nos próximos 7 dias**, encerradas, **entregues em atraso** = concluídas depois do prazo, todas ou um andamento específico), **Tipo de solicitação** (categoria principal), **Categoria** (subcategoria; com um tipo escolhido, só as dele), **Solicitante** (as listas trazem só o que existe nas demandas que a pessoa vê) e **Ordenar por** (prazo mais próximo do vencimento, abertas mais recentemente, abertas há mais tempo ou maior prioridade) e o **período**: **abertura**, **conclusão** e **prazo**, cada um com *De* e *Até* e um atalho (*Hoje*, *Últimos 7 dias*, *Últimos 30 dias*, *Este mês*, *Mês passado*, *Este ano*); cada escolha já atualiza a lista atrás do modal (*Concluir* só fecha). Os períodos se somam; *Até* vazio = "a partir de"; datas invertidas são corrigidas e datas inválidas, ignoradas. As datas valem no fuso de São Paulo. Acima da lista, cada filtro ativo vira uma **etiqueta** (ex.: *Equipe: Marketing*, *Abertura – De: 14/12/2026*, *Pesquisa: "voalle"*) com o **X** para tirar só ele, e **Limpar filtros** volta tudo ao padrão. **Tabela** (como a lista de solicitações da Voalle): **Nº** (com o protocolo da Voalle embaixo), **Solicitação** (título e prioridade), **Solicitante** (com a equipe dele), **Responsável / Equipe** (quem atende e a **equipe com a demanda agora**: depois de uma transferência, a equipe de destino, e não a equipe principal da pessoa), **Prazo**, **Status** e **Ações** (abrir). Código: `lerPeriodo()` em [src/services/demandas.js](src/services/demandas.js), [views/partials/filtro-periodo-campos.ejs](views/partials/filtro-periodo-campos.ejs), `etiquetasDaLista()` em [src/routes/painel.js](src/routes/painel.js) e [views/partials/tabela-demandas.ejs](views/partials/tabela-demandas.ejs). Com **Conclusão** preenchida, o status *Em aberto* (padrão) vira *Todas*, porque só as concluídas têm data de conclusão. Prazo vencido aparece em **vermelho** com o selo *Vencido*; prazo vencendo hoje ou nos próximos dias (`PRAZO_AVISO_DIAS`) aparece com a borda **laranja** e *Vence hoje* / *Vence em N dia(s)*. A prioridade mostra o nome e a cor (seção 3.2). Ordem padrão: abertas primeiro, depois pelo prazo mais próximo do vencimento. **Paginação:** mostra **5 por página** (o menor, padrão); no rodapé da lista, **Mostrar 5 / 10 / 20 / 25 / 50 / 100 por página** (a escolha fica guardada para a pessoa, nesta tela; quem tinha guardado 30 volta ao padrão), *1–5 de 64* e os botões de primeira, anterior, próxima e última página. Trocar de página ou a quantidade **atualiza a lista na hora**, sem recarregar a página (o seletor continua em foco); mudar um filtro volta à página 1. O número acima da tabela é o total da lista (todas as páginas). |
| **Meu Kanban** | `/painel/kanban` | Função *Atender demandas* | Quadro **individual**: só as demandas (de todas as equipes em que atende; com mais de uma, o card e o resumo mostram a equipe) em que o usuário é o **responsável**, em 3 colunas: **Não iniciadas**, **Em andamento** e **Finalizadas** (seção 3.3). Tem o mesmo **filtro por período** da lista. |
| **Dashboards** | `/painel/dashboards` | Função *Dashboards* (com equipe), supervisor de alguma equipe ou função *Dashboards de todas as equipes* | Métricas de entrega das equipes da pessoa (as em que atende, com a função *Dashboards*, e as que supervisiona; com *Dashboards de todas as equipes*, de todas), com o filtro **Equipe** (com mais de uma), período, status, situação de entrega e atendente, e gráficos de tendência (seção 3.4). |
| **Detalhe da demanda** | `/demandas/:id` | Dono e equipe destino | Equipe, descrição, dados, histórico completo (com as imagens) e comentários com imagens. Para a equipe também mostra o cartão **Ações** (Assumir, Novo andamento, com a opção *Transferência*, ou Reabrir, Triagem, Apontamento e Voalle) e o menu **⋯** no cartão *Dados*. No computador, a tela inteira cabe sem rolar a página. Detalhes na seção 3.6. |
| **Organização pessoal** | `/organizacao` | Função *Organização pessoal* | Quadro **privado** estilo Trello: listas e cartões livres, arrastar entre listas, cores, etiquetas, datas, checklist, membros, comentários e itens arquivados (seção 3.5). |
| **Apresentações** | `/apresentacoes` | Função *Apresentações*, para quem vê *Demandas da equipe* | As apresentações da pessoa, em cartões com a capa e em pastas (seção 3.12) |
| **Nova apresentação** | `/apresentacoes/nova` | Igual à anterior | Nome, período e filtros, conteúdo e modelo, prévia dos slides, *Criar e editar* e o `.pptx` para baixar (seção 3.12) |
| **Editor da apresentação** | `/apresentacoes/:id/editar` | Quem criou a apresentação | O slide grande, editado clicando nos textos; slides em pastas, modelos, fotos, dados, link público e PowerPoint (seção 3.12) |
| **Apresentação na tela** | `/apresentacoes/:id/apresentar` e `/apresentacao/<código>` | Quem criou / qualquer pessoa com o link, se estiver ligado | Slides em tela cheia, com as animações (seção 3.12) |
| **Agenda** | `/agenda` | Função *Agenda* | Calendário do mês com os compromissos da pessoa e os em que foi convidada, avisos na tela e convidados (seção 3.11). |
| **Notificações** | `/notificacoes` (e o sino no topo) | Todos | Lista de notificações com **Ir para a demanda**, marcar como lida, excluir, *Marcar todas como lidas*, *Excluir lidas* e *Excluir todas* (seção 5.3). |
| **Demandas da equipe > Excluídas** | `/painel/excluidas` | Função *Atender demandas* | Lixeira e excluídas definitivamente das equipes em que a pessoa atende (com mais de uma: filtro e coluna **Equipe**). Todos da equipe consultam; quem tem a função *Excluir demandas* restaura, exclui definitivamente e remove registros (seção 4.6). |
| **Formulários** | `/formularios` | Função *Formulários* | Formulários estilo Google Formulários: editor com arrastar, link público, respostas, resumo, evolução das pesquisas e configurações (seção 3.10). |
| **Responder formulário** | `/f/<código>` | Qualquer pessoa com o link (ou só quem tem login, se o formulário exigir) | Página do formulário, sem o menu do sistema (seção 3.10). |
| **Administração** | `/admin/...` | Cada submenu com a sua função | Uma tela para cada submenu do menu lateral: **cadastros** (Usuários; **Lixeira de usuários**; **Perfis de acesso**; Equipes, com *Recebe chamados*, os **supervisores** e a abertura automática na Voalle; Categorias; Tipos de andamento, com a **etapa do Kanban**), **Servidor** (seção 3.7), **Backup** (seção 3.8) e **Manutenção** (seção 3.9). |

### 3.1 Menu lateral e navegação
Todas as telas (de todos os perfis) têm um **menu lateral** à esquerda e uma barra fina no topo.

- **Seletor de cadastros:** escolher algo cadastrado num formulário de cadastro (pessoas, equipes) é sempre pelo **seletor**: o campo mostra os escolhidos como etiquetas (com X para tirar) e a **lupa** abre o modal **Selecione...** com **Pesquisar** e uma tabela (caixas para marcar vários, ou rádio para um só; clicar na linha marca; um só também confirma com duplo clique), **Confirmar** e **Cancelar**. Esc fecha só o seletor. Hoje: supervisores e integrantes da equipe, e equipe principal / outras equipes no usuário e na aprovação de cadastro. Código: [public/js/seletor.js](public/js/seletor.js) e [views/partials/campo-seletor.ejs](views/partials/campo-seletor.ejs).
- **Filtros das telas aplicam na hora:** em todas as telas, escolher numa lista, marcar uma opção ou mudar uma data já aplica o filtro, e a pesquisa aplica ao parar de digitar (ou com Enter). **Não existe botão *Filtrar***. Nas listas (Demandas da equipe, Meus chamados) e nos Dashboards, o resultado é trocado sem recarregar a página; o endereço acompanha os filtros (dá para guardar ou compartilhar o link). Código: `form[data-filtro-auto]` em [public/js/app.js](public/js/app.js) (com `data-filtro-swap`, troca só as partes `[data-filtro-parte]`).
- **Topo:** o sino de notificações, o nome com a equipe principal embaixo (abre *Minha conta*) e *Sair*.
- **Menu lateral:** os itens abaixo (não há botão de abrir no menu: abrir um chamado fica em *Meus chamados*). Itens com **›** têm **submenus** (e um item do submenu com **›** abre um 2º nível ao lado, como *Administração › Usuários*), que abrem ao **passar o mouse** (depois de um instante, para não abrir sem querer) ou com o teclado (Tab). Clicar no item abre a tela principal dele.

| Item | Quem vê | Submenus |
|---|---|---|
| Meus chamados | Função *Abrir chamados* | – (o botão *Abrir chamado* fica dentro da tela) |
| **Demandas da equipe** | Função *Atender demandas* (com equipe), supervisor de alguma equipe ou função *Ver todas as demandas* | Lista, **Kanban**, Excluídas (quem não atende vê só a lista, sem submenu). A dica mostra a equipe (ou *N equipes*; com *Ver todas as demandas*, *Todas as equipes*). Não há menus *Supervisão* nem *Todas as demandas*: tudo fica em *Demandas da equipe* e *Dashboards*, com o filtro **Equipe** dentro da tela |
| **Dashboards** | Função *Dashboards*, supervisor de alguma equipe ou *Dashboards de todas as equipes* | – (fica logo abaixo de *Demandas da equipe*; agrupamento, período, status, situação de entrega e atendente são filtros dentro da tela) |
| **Apresentações** | Função *Apresentações*, para quem vê *Demandas da equipe* | – (fica abaixo de *Dashboards*) |
| **Organização pessoal** | Função *Organização pessoal* | – (fica abaixo de *Demandas da equipe* e *Dashboards*; quem não tem esses itens vê logo abaixo de *Meus chamados*) |
| **Agenda** | Função *Agenda* | – (fica abaixo de *Organização pessoal*) |
| **Formulários** | Função *Formulários* | – (as abas Perguntas, Respostas, Resumo, Evolução e Configurações ficam dentro de cada formulário) |
| **Administração** | Quem tem alguma função de Administração (só as áreas liberadas aparecem) | **Usuários** (com um 2º nível, que abre ao lado ao passar o mouse: *Usuários*, **Cadastros pendentes** e *Lixeira de usuários*; com pedidos aguardando, o número aparece em *Administração*, em *Usuários* e em *Cadastros pendentes*), **Perfis de acesso**, Equipes, Categorias, Tipos de andamento, **Servidor** (saúde e alertas; seção 3.7), **Backup** (seção 3.8) e **Manutenção** (seção 3.9) |
| Notificações (com o nº de não lidas) | Todos | – |
| Minha conta | Todos | – |

- **Cada tela é independente:** a tela mostra só o conteúdo dela, sem abas ou atalhos para as outras telas do mesmo grupo. Para trocar de tela, use o menu lateral.
- O nome da equipe aparece no submenu, no topo e no título de cada tela (ex.: *Kanban – Sistemas (T.I)*), e não no menu, para deixar o menu limpo.
- O **rodapé do menu** mostra a **versão** do sistema (ex.: *v1.40.0*, do `package.json`), para conferir depois de atualizar ([docs/OPERACAO-VM.md](docs/OPERACAO-VM.md), seção 2).
- O botão ao lado da marca **recolhe o menu** (fica só com os ícones; os nomes aparecem ao passar o mouse). A escolha fica guardada no navegador.
- **No celular** (tela até 960px), o menu vira uma **gaveta** aberta pelo botão ☰, com os submenus já abertos abaixo de cada item.
- **Animação de carregamento:** ao enviar qualquer formulário (abrir demanda, comentar, triar...) aparece uma **barra animada no topo** da tela e um **indicador girando no botão** clicado, que também evita o clique duplo. Ao navegar por um link que demora mais de 150ms, a barra também aparece. Com *reduzir movimento* ligado no sistema, a barra e o indicador ficam parados.
- **Avisos de resultado** (ex.: *Usuário criado.*, *Verificado: tudo dentro dos limites.*, erros de uma ação) aparecem no **canto inferior direito**, em todas as telas (inclusive login e formulário público):
  - somem **arrastando para o lado** (mouse ou dedo, para a esquerda ou a direita) ou no **X**, sem recarregar a página;
  - o de **sucesso** some sozinho em 6 segundos (o tempo pausa com o mouse em cima ou com o foco nele); **erro** e **alerta** ficam até a pessoa fechar;
  - no máximo 4 ao mesmo tempo (o mais antigo sai); no celular ocupam a largura da tela, embaixo;
  - avisos que vêm do navegador sem recarregar (Organização pessoal, erro ao salvar a ordem do Kanban) usam o mesmo aviso (`window.mostrarAviso(texto, tipo)` em [public/js/app.js](public/js/app.js)).
  - Os **avisos fixos** das telas (ex.: *Tudo dentro dos limites* na tela *Servidor*, a faixa de manutenção, o erro acima de um formulário) continuam no lugar deles.

### 3.2 Prioridade (cores)
A prioridade é o **peso** definido na triagem (1 a 5). Ela aparece sempre com o **nome e a cor** juntos, nunca só a cor:

| Peso | Nome | Cor |
|---|---|---|
| 5 | Urgente | vermelho |
| 4 | Alta | laranja |
| 3 | Média | amarelo |
| 2 | Baixa | azul |
| 1 | Muito baixa | cinza |
| – | Sem prioridade (não triada) | contorno |

No Kanban, a cor também vai na **borda esquerda** do card.

### 3.3 Meu Kanban (individual)
Endereço: `/painel/kanban` (menu *Demandas da equipe › Kanban*). O Kanban é **individual**: cada atendente (ou admin) vê **só as demandas das equipes em que atende de que ele é o responsável**, fora da lixeira (com mais de uma equipe, o card e o resumo mostram a equipe da demanda). Ninguém vê o Kanban de outra pessoa. Demandas **sem responsável** não aparecem aqui: ficam na lista do menu *Demandas* (filtro *Sem atendente*) até alguém assumir; ao assumir, entram no Kanban de quem assumiu.

- **Colunas:**
  - **Não iniciadas:** abertas cujo status tem a etapa *Não iniciadas* (padrão: *Recebida*);
  - **Em andamento:** abertas com qualquer outro status (Em análise, Em execução, Aguardando solicitante, Encaminhada ao suporte...);
  - **Finalizadas:** encerradas nos **últimos 30 dias** (com filtro por período, as do período escolhido).

  A etapa de cada status é configurada em *Administração > Tipos de andamento* (seção 8). Tipos que encerram a demanda vão sempre para Finalizadas.
- **A coluna depende do status:** não dá para arrastar um card para outra coluna. Para mudar de coluna, dê andamento na demanda (ou reabra). Ao mudar de status, o card vai para o **fim** da nova coluna.
- **Arrastar e soltar dentro da coluna** reorganiza a ordem dos cards: em *Minha ordem*, a coluna toda; nas outras ordenações, **só entre os cards do mesmo grupo** (veja o menu ⋮, abaixo). A ordem é **de cada pessoa** (como cada demanda tem um só responsável, só ele a reordena) e é salva na hora; se o responsável mudar, a demanda vai para o Kanban do novo responsável. Pelo teclado: selecione o card com Tab e use **Alt + ↑ / ↓**. Reordenar **não** gera evento no histórico, notificação nem relato na Voalle: é só organização do quadro.
- **Menu de 3 pontinhos** (⋮) em cada coluna: **ordenar por** *Minha ordem*, *Prioridade (maior primeiro)*, *Prazo (mais próximo)* ou *Mais recentes*. A escolha vale para aquela coluna e fica **guardada** (veja *Filtros persistentes*, abaixo). Fora da *Minha ordem*, a coluna só diz como está ordenada (ex.: *Ordenado por prazo.*).
- **Ordenado por prazo, prioridade ou mais recentes, dá para reordenar dentro do grupo:** só trocam de lugar os cards com o **mesmo prazo** (os sem prazo formam um grupo), a **mesma prioridade** ou abertos no **mesmo dia**. Um card nunca passa para outro grupo: ao arrastar, os outros ficam esmaecidos e ele para na borda do grupo dele. Card sozinho no grupo não arrasta. Cada ordenação guarda a sua arrumação (`demandas.kanban_grupos`), separada da *Minha ordem*. Se o prazo ou a prioridade mudar, o card entra no grupo novo depois dos já arrumados. Quem nunca foi arrumado fica no fim do grupo, pelo desempate: no prazo, a maior prioridade; na prioridade, o prazo mais próximo; nas mais recentes, a hora da abertura.
- **Menu ⋮ de cada card** (no canto superior direito): **Levar ao topo** e **Levar para o último** da coluna. Nas ordenações automáticas, valem dentro do grupo e o nome muda: *Primeiro/Último deste prazo*, *desta prioridade* ou *deste dia* (desligados se o card está sozinho no grupo). A nova ordem é salva na hora, como no arrastar. O menu abre por cima da coluna, então não é cortado pela rolagem; abrir o menu não abre o resumo do card.
- **Card:** nº, **prioridade** (nome + cor), título, categoria, situação do prazo (*Vence hoje*, *Vence em N dias*, *Venceu dd/mm*, *Prazo dd/mm*, *Sem prazo*; nas finalizadas, *Entregue no prazo* / *Entregue com atraso*) e a inicial do responsável.
- **Clique no card** (ou Enter): abre o **resumo** numa gaveta à direita, com status, prioridade, prazo e situação, responsável, solicitante e a equipe dele, categoria, datas, protocolo Voalle, descrição e o botão **Ver demanda completa**. Fecha com *X*, Esc ou clicando fora.
- **Busca rápida** (título, nº, solicitante, protocolo): filtra na hora e atualiza os contadores. Não há filtro de responsável: o quadro já é só do usuário.
- **Filtro por período** (botão **Período**, que abre um modal): **abertura**, **conclusão** e **prazo**, cada um com *De* e *Até* e um atalho (*Hoje*, *Últimos 7 dias*, *Últimos 30 dias*, *Este mês*, *Mês passado*, *Este ano*). Cada data ou atalho **aplica na hora** (não há botão *Aplicar*; o quadro recarrega e o modal volta aberto, no mesmo campo); *Concluir*, X, Esc ou clique fora só fecham. Os períodos se somam; *Até* vazio = "a partir de"; datas invertidas são corrigidas e datas inválidas, ignoradas. As datas valem no fuso de São Paulo. O botão mostra quantos períodos estão ativos, e um resumo aparece acima do quadro com **Limpar período**. Código: `lerPeriodo()` em [src/services/demandas.js](src/services/demandas.js) e [views/partials/filtro-periodo.ejs](views/partials/filtro-periodo.ejs). No Kanban, com qualquer período ativo, as três colunas mostram só as demandas do período e a regra dos 30 dias das *Finalizadas* deixa de valer (ex.: *Conclusão* de outubro mostra as finalizadas de outubro, mesmo antigas). A busca rápida continua valendo dentro do resultado.
- **Filtros persistentes:** a **ordenação de cada coluna**, a **busca rápida** e o **filtro de período** do Kanban ficam guardados **no servidor, para cada pessoa** (`usuarios.preferencias`). Continuam valendo ao sair e voltar, ao entrar pelo menu, em outro navegador ou outro computador, **até a própria pessoa mudar ou limpar**: escolher outra ordenação (ou *Minha ordem*), apagar o texto da busca, aplicar outro período ou usar **Limpar período**. A busca é guardada um instante depois de parar de digitar. Quem já tinha escolhido uma ordenação nas versões antigas (guardada só no navegador) tem a escolha levada para o servidor no primeiro acesso. Código: [src/services/preferencias.js](src/services/preferencias.js) e rota `POST /painel/kanban/preferencias`.
- **Sem rolagem na página** (computador, a partir de 961px de largura e 560px de altura): as três colunas ocupam a altura da tela, e **cada coluna rola por dentro**, como as listas da *Organização pessoal*. No celular, a página rola normalmente e as colunas ficam lado a lado com rolagem horizontal.

### 3.4 Dashboards
Endereço: `/painel/dashboards` (menu *Dashboards*). Só as demandas **das equipes da pessoa**, fora da lixeira: as que as equipes em que ela atende recebem (com a função *Dashboards*) e, nas equipes que ela supervisiona, as que a equipe recebe e as que os membros abrem. Com mais de uma equipe, o filtro **Equipe** (*Todas as suas equipes* ou uma) e, sem equipe escolhida, a quebra **Por equipe**. O texto abaixo dos filtros diz o recorte. Código: `metricas(filtros, { escopo })` com `escopoPainel()` de [src/helpers.js](src/helpers.js). Código: [src/services/dashboards.js](src/services/dashboards.js) (métricas) e [src/services/graficos.js](src/services/graficos.js) (gráficos em SVG, sem biblioteca externa).

**Todas as equipes:** com a função *Dashboards de todas as equipes* (área *Acompanhamento*), a mesma tela (menu *Dashboards*; o endereço antigo `/demandas/todas/dashboards` redireciona para cá) mostra as demandas de **todas as equipes**. O filtro **Equipe** traz *Todas as equipes* e cada equipe (trocar já atualiza a tela) e, sem equipe escolhida, a quebra **Por equipe**; na lista de atendentes, cada nome traz a equipe entre parênteses. Com uma equipe escolhida, os números são os mesmos do dashboard daquela equipe. Código: `metricas(filtros, { todas: true, escopo })`.

- **Filtros** (numa linha acima dos gráficos; valem para indicadores, gráficos, quebras e lista). Tudo **aplica na hora**, sem botão *Filtrar* e sem recarregar a página (indicadores e gráficos são trocados no lugar); **Limpar filtros** aparece quando há filtro:
  - **Agrupamento:** **Semanal**, **Mensal** (padrão) ou **Anual**. Trocar o agrupamento já atualiza a tela; sem datas escolhidas, usa o período padrão dele (últimas 12 semanas, últimos 12 meses ou últimos 5 anos).
  - **Período (De / Até):** datas livres. Datas invertidas são trocadas e, se o período passar de 60 pontos no gráfico (ex.: mais de 60 semanas no semanal), mostra os últimos 60 com um aviso.
  - **Status:** Todos, Em aberto, Encerradas ou um andamento específico (Recebida, Em execução etc.).
  - **Situação de entrega:** Todas, **Em dia**, **Atrasadas** ou Sem prazo.
  - **Atendente:** Todos, **Sem atendente** ou uma pessoa (responsável pela demanda). A lista traz os atendentes e administradores da equipe e quem já foi responsável por demandas dela.
  - **Limpar filtros** volta ao padrão. Uma linha abaixo dos filtros resume o que está aplicado.
- **Situação de entrega de cada demanda:**
  - **em dia** = encerrada até o dia do prazo, ou ainda aberta com prazo de hoje em diante;
  - **atrasada** = encerrada depois do prazo, ou ainda aberta com o prazo vencido;
  - **sem prazo** = não tem prazo.
- **Regras:**
  - **entregue** = demanda encerrada, contada na **data de conclusão** (fuso de São Paulo);
  - **no prazo** = concluída até o dia do prazo; **atrasada** = concluída depois; **sem prazo** = não tinha prazo;
  - o percentual *no prazo* considera só as entregas que tinham prazo.
- **Indicadores:** entregues (e abertas no período), % entregues no prazo, entregues com atraso, tempo médio de entrega (dias da abertura à conclusão) e em aberto agora (com vencidas e as que vencem em breve).
- **Gráficos:**
  - **Tendência:** linhas de abertas × entregues por semana/mês/ano;
  - **Entregas dentro do prazo e atrasadas:** colunas empilhadas (no prazo, atrasadas, sem prazo) por período;
  - **Quebras das entregas do período:** por **equipe do solicitante** (a gravada na abertura), por **pessoa** (responsável), por **tipo de solicitação** (categoria principal) e por **subcategoria**. Cada uma mostra as 8 maiores (o resto vira *Outros*), com barras divididas em no prazo / atrasadas / sem prazo.
- Passar o mouse mostra os números de cada período ou barra. Todo gráfico tem legenda e o link **Ver tabela** com os números.
- Cores validadas para daltonismo (azul/laranja nas séries; verde/vermelho/cinza na situação do prazo, sempre com legenda). Funcionam no tema claro e no escuro.

### 3.5 Organização pessoal
Endereço: `/organizacao` (menu *Organização pessoal*), para **todos os perfis**. É um quadro estilo Trello **só do usuário**: ninguém mais vê ou mexe, nem o administrador. A única exceção são os cartões em que o dono marcou alguém (*Membros*). Não tem ligação com as demandas nem com a Voalle. Código: [src/services/organizacao.js](src/services/organizacao.js), [src/routes/organizacao.js](src/routes/organizacao.js) e [public/js/organizacao.js](public/js/organizacao.js).

- **Primeiro acesso:** o quadro já vem com as listas *A fazer*, *Em andamento* e *Concluído* e 6 etiquetas coloridas sem nome. Tudo pode ser renomeado, recolorido ou apagado.
- **Listas** (menu **⋯** no topo de cada lista): adicionar cartão, **renomear** (ou clicar no título), **cor da lista**, mover para a esquerda/direita, **arquivar** e **excluir** (apaga a lista e os cartões dela; pede confirmação). **Adicionar outra lista** fica no fim do quadro.
- **Cartões:** **+ Adicionar um cartão** no pé da lista (Enter adiciona e o campo continua aberto para o próximo; Esc fecha). O **círculo** à esquerda do título marca/desmarca como **concluído** (aparece ao passar o mouse; fica verde e fixo quando concluído). No cartão aparecem as etiquetas, a data de entrega (com ícone e cor: atrasada, hoje/amanhã, concluída), descrição, nº de comentários, checklist (*feitos/total*) e os membros.
- **Arrastar e soltar:** cartões mudam de ordem **e de lista** livremente; arrastando o **topo de uma lista**, a ordem das listas muda. Pelo teclado: com o cartão selecionado, **Alt + ↑/↓** muda a ordem e **Alt + ←/→** passa para a lista vizinha; **Enter** abre. No celular, use a lista no topo do cartão aberto para trocar de lista.
- **Cartão aberto** (clique no cartão):
  - no topo: **lista do cartão** (trocar move o cartão), **cor do cartão**, menu **⋯** (arquivar ou excluir) e fechar;
  - **título** editável (Enter salva) e o círculo de concluído;
  - botões **Adicionar**, **Etiquetas**, **Datas**, **Checklist** e **Membros**;
  - **Etiquetas:** marcar/desmarcar, buscar, **criar** e **editar** (nome opcional + qualquer cor) e excluir (sai de todos os cartões);
  - **Datas:** início e entrega (a entrega não pode ser antes do início);
  - **Checklist:** itens com marcação, barra de progresso, editar e excluir item;
  - **Membros:** marcar uma pessoa **compartilha o cartão** com ela (só quem tem a função *Organização pessoal*). Detalhes abaixo;
  - **Descrição:** texto livre (Salvar/Cancelar aparecem ao alterar). **Salvar** mostra o aviso *Descrição salva.* e fecha o cartão (com erro, o aviso de erro aparece e o cartão continua aberto com o texto). Cada cartão abre sempre com a própria descrição;
  - **Comentários e atividade:** escrever comentários (o autor pode excluir) e, em **Mostrar detalhes**, ver a atividade automática (*adicionou este cartão a…*, *moveu de… para…*, *marcou como concluído*, data de entrega, checklist, membros, arquivou/restaurou). A escolha de mostrar ou ocultar fica guardada no navegador.
- **Compartilhados comigo:** quem foi marcado vê o cartão numa coluna no começo do próprio quadro (só aparece quando há algum), com o nome de quem compartilhou. Vê o cartão **inteiro** (descrição, datas, etiquetas, checklist, comentários), e pode **comentar, marcar a checklist, concluir e sair do cartão**. Não edita, não move e não vê as listas nem os outros cartões do dono. Desmarcar a pessoa, arquivar ou excluir o cartão (ou a lista) tira o acesso.
  - **Avisos no sino:** ao ser marcado; para os outros participantes quando alguém comenta, conclui ou reabre; e, para quem foi marcado, quando a **entrega é hoje** ou **venceu** (até 7 dias), uma vez por data. *Abrir* leva direto ao cartão. Não envia e-mail.
  - **Marcações anteriores à v1.68.0** não compartilham nada (na época, a tela dizia que o cartão era visível só para o dono). Em *Membros*, elas aparecem como *Marcada antes, sem ver o cartão*; clicar passa a compartilhar.
- **Cores:** o cartão e a lista aceitam **qualquer cor**: paleta pronta, seletor de cor do sistema ou **código hexadecimal** (#RRGGBB), com prévia. O texto do cartão fica preto ou branco automaticamente, o que tiver mais contraste com a cor.
- **Arquivados:** botão discreto **Arquivados (n)** no canto do topo. Abre uma gaveta com os cartões e as listas arquivados, com **Restaurar** e **Excluir** (de vez). Um cartão de lista arquivada só volta junto com a lista.
- Cada alteração é salva na hora (sem botão de salvar) e o quadro é atualizado com o que está no banco. Em caso de erro, aparece um aviso no rodapé e o quadro volta ao estado salvo.

---

### 3.6 Tela da demanda
Endereço: `/demandas/:id`. Quem é da **equipe da demanda** vê tudo; o **solicitante** vê descrição, dados, histórico (sem os eventos internos) e a caixa de comentário.

**Sem rolagem na página (computador, a partir de 961px × 560px):** a página não rola. Tudo fica visível de cara e a rolagem fica **dentro** das áreas:
- **Descrição:** começa **recolhida** (3 linhas, com um esmaecido no fim). O botão **Mostrar tudo / Mostrar menos** só aparece se o texto (ou as imagens) não couber. Aberta, ocupa no máximo 28% da altura da tela e rola por dentro.
- **Histórico:** mostra o **mais recente em cima** (não precisa rolar para ver a última novidade) e o mais antigo, a abertura, no fim. Ocupa o espaço que sobra (no mínimo 300px) e **rola por dentro**. O título mostra quantos eventos há.
- **Comentário:** fica no **topo** do cartão do histórico, logo acima do evento mais recente (texto, *Anexar imagens* ou colar um print com Ctrl+V, e *Enviar comentário*).
- **Lateral:** cartões *Dados* e *Ações*. Se a tela for muito baixa, só a lateral rola.

No celular (ou em janelas pequenas), a página volta a rolar normalmente, com as mesmas partes uma embaixo da outra.

**Cartão Dados:** equipe, status, solicitante e a equipe dele (ou o selo *Sem solicitante*), quem registrou, responsável, prazo (e *Vencido*), categoria, prioridade (só a equipe), datas, **protocolo Voalle com a data do envio** e a situação da integração (*Só no sistema*, *Enviada*, *Falha no envio*, *Aguardando envio*). Sem solicitante, aparece o botão **Definir solicitante**.

**Menu ⋯ do cartão Dados** (só aparece se houver alguma opção):
| Opção | Quem vê | O que faz |
|---|---|---|
| **Editar título e descrição** | Equipe com a função *Editar título e descrição*, ou quem acompanha com *Editar dados das demandas*, enquanto a demanda **não foi para a Voalle** (sem protocolo) | Modal com título (até 200 caracteres) e descrição. Fica no histórico (*Título/descrição editados*, com o título anterior) e avisa o solicitante e o responsável. Se a demanda for enviada à Voalle depois, vai com o texto novo. Com protocolo, a opção some e o servidor recusa |
| **Alterar solicitante** | Equipe, ou quem acompanha com *Editar dados das demandas*, quando a demanda já tem solicitante (sem solicitante: botão *Definir solicitante* no cartão) | Modal com solicitante, equipe do solicitante e motivo opcional (seção 4.1) |
| **Reenviar para a Voalle (novo protocolo)** | Equipe, quando a demanda já tem protocolo | Pede confirmação (avisando que cria um protocolo **novo** e que o antigo continua na Voalle) e cria **outra** solicitação com os dados da triagem (seção 7.3) |
| **Excluir demanda** | Equipe com a função *Excluir demandas*, ou quem acompanha com *Editar dados das demandas* | Modal com motivo e confirmação pelo número; move para a lixeira e **cancela a solicitação aberta na Voalle** (seção 4.6) |

**Cartão Ações** (equipe):
| Botão | O que faz |
|---|---|
| **Assumir demanda** | Só aparece se você não é o responsável. Você vira o responsável (seção 4.3) |
| **Novo andamento** | Modal com status, mensagem, novo prazo e imagens (seção 4.4). Ao concluir sem protocolo na Voalle, pergunta se deseja integrar |
| **Reabrir demanda** | No lugar do andamento, quando a demanda está encerrada. Modal com novo status e motivo (seção 4.5) |
| **Triagem** | Modal com responsável, categoria, subcategoria, item, peso, prazo e *Precisa ir para a Voalle* (seção 4.2) |
| **Apontamento** | Modal do **apontamento interno**: nota só da equipe, com imagens, sem e-mail (seção 5.1) |
| **Checklist** | Com a demanda aberta: mostra o cartão da checklist da equipe para adicionar itens (abaixo) |
| **Lembretes** (com a quantidade de ativos) | Com a demanda aberta: modal para criar e cuidar dos **próprios** lembretes desta demanda (abaixo). Quem acompanha vê o botão no cartão *Acompanhamento* |
| **Enviar para a Voalle** | Sem protocolo. **Bloqueado até a triagem** (e sem solicitante): o botão fica desabilitado, com o motivo embaixo (*Faça a triagem primeiro…*). Depois da triagem, pede confirmação e cria a solicitação com os dados dela, **sem formulário** (seção 7.3). Depois de uma falha, vira *Tentar enviar à Voalle de novo* |
| **Consultar status na Voalle** | Com protocolo: busca na Voalle o status, o progresso, a equipe e o responsável atuais, mostra na tela e registra no histórico (evento interno). Não muda nada na Voalle |

**Checklist da demanda** (código: [src/services/checklist.js](src/services/checklist.js) e [public/js/checklist.js](public/js/checklist.js)):
- **Opcional:** sem itens, o cartão *Checklist* não aparece; o botão **Checklist** (cartão *Ações*) abre. Até 100 itens de até 500 caracteres. Marcar, editar e excluir salvam na hora, sem recarregar a página.
- **Interna:** o solicitante não vê. A equipe que atende altera; os supervisores dela e quem acompanha com *Ver e registrar apontamentos internos* só consultam. Com a demanda encerrada, ninguém altera (reaberta, volta a valer).
- **Não impede concluir:** o modal *Novo andamento* só avisa quantos itens estão em aberto. No Kanban, o card mostra *feitos/total*.
- Cada mudança entra no histórico como evento **interno** (*Checklist*); mudanças seguidas da mesma pessoa, em até 10 minutos, ficam no mesmo evento. Não notifica, não gera e-mail e não vai para a Voalle.

**Lembretes da demanda** (código: [src/services/lembretes.js](src/services/lembretes.js), [src/services/avisos.js](src/services/avisos.js) e [public/js/avisos.js](public/js/avisos.js)):
- Quem usa: a equipe que atende e quem acompanha (não o solicitante). Cada pessoa vê e recebe **só os próprios**.
- **Criar:** mensagem (até 300 caracteres), o tempo em **minutos** (até 1440), **horas** (até 720) ou **dias** (até 365) e a opção **Repetir nesse intervalo** (desmarcada, aparece uma vez só). Até 20 por demanda. A lista mostra quando cada um aparece; dá para **desativar**, **ativar de novo** (o tempo conta a partir de agora) e **excluir**.
- **Na hora, abre um modal no meio da tela**, em qualquer página do Mais System, com a mensagem e a demanda: **Entendi** (ou Esc), **Abrir a demanda** e **Desativar lembrete**. O que repete volta a contar o intervalo a partir do *Entendi*, então nunca acumula: quem passou a noite fora vê um aviso só ao voltar. Vários na mesma hora aparecem um por vez.
- O navegador consulta ao abrir a página, a cada 20 s e ao voltar para a aba. Com o Mais System em segundo plano, o título da aba mostra ⏰ e a mensagem. Com o sistema fechado, o aviso aparece ao entrar.
- Só com a demanda **aberta** e fora da lixeira. Encerrada, os lembretes param; se for **reaberta**, os que estavam ativos voltam. Quem perde o acesso à demanda deixa de receber.
- Não fica no histórico, não gera notificação nem e-mail e não vai para a Voalle.

Os modais abrem no meio da tela, fecham com *Cancelar*, Esc ou clique fora, e mantêm o que foi digitado enquanto a página não recarrega.

### 3.7 Servidor: saúde e alertas (função Servidor)
Endereço: `/admin/servidor` (menu *Administração > Servidor*). Código: [src/services/saude.js](src/services/saude.js).

O sistema vigia o próprio servidor e **avisa os administradores antes** de faltar espaço ou memória, para dar tempo de aumentar a VM.

**A tela mostra:**
- **Disco usado** (% com barra e as marcas dos limites, GB livres de GB totais) e a situação (*Normal*, *Atenção* ou *Crítico*, sempre com ícone e texto). O disco medido é o que guarda os dados: no Docker, o disco da VM onde ficam os volumes;
- **Memória em uso** (% e GB livres; no Linux conta a memória realmente disponível, sem o cache que o sistema libera) e o número de CPUs;
- **Banco de dados** e **imagens anexadas**: tamanho e crescimento por mês;
- **Margem para crescer:** quanto o disco cresce por mês e **em quantos dias chega ao limite crítico** no ritmo atual (precisa de 7 dias de medições; até lá mostra "coletando dados");
- **Últimos alertas** enviados e o botão **Verificar agora**.

**Verificação automática:** a cada hora (e 30 s depois que o sistema sobe), mede tudo, guarda uma medição por dia (`saude_medicoes`) e confere os limites:

| Alerta | Quando | Nível |
|---|---|---|
| Disco | Uso a partir de `ALERTA_DISCO_PCT` (padrão **80%**) | Atenção |
| Disco | Uso a partir de `ALERTA_DISCO_CRITICO_PCT` (padrão **90%**) | Crítico |
| Previsão | No ritmo dos últimos 30 dias, o disco chega ao limite crítico em até `ALERTA_PREVISAO_DIAS` (padrão **60 dias**) | Atenção |
| Memória | Uso a partir de `ALERTA_MEMORIA_PCT` (padrão **90%**) em **duas medições seguidas** (um pico de build sozinho não conta) | Atenção |

**O alerta** vai para **todos os administradores ativos**: notificação no **sino** (abre a tela *Servidor*) e **e-mail** (*"[Mais System] Atenção: ..."* ou *"CRÍTICO: ..."*, com o botão *Ver a saúde do servidor*). Cada tipo e nível sai **uma vez a cada 24 h** enquanto a situação durar (`alertas_servidor`); se piorar (atenção → crítico), o novo alerta sai na hora. Atendentes e solicitantes não recebem.

**Margem recomendada:** com a VM recomendada (40 GB, [docs/ESPECIFICACAO-VM.md](docs/ESPECIFICACAO-VM.md)), o primeiro aviso chega com ~8 GB livres e a previsão avisa com 2 meses de antecedência. Ao receber: aumente o disco da VM (ou libere espaço, ex.: `docker system prune` e backups antigos) e use **Verificar agora** para confirmar.

### 3.8 Backup: baixar e restaurar (função Backup)
Endereço: `/admin/backup` (menu *Administração > Backup*). Código: [src/services/backup.js](src/services/backup.js).

**O backup é um único arquivo `.zip`** (`mais-system-backup-AAAA-MM-DD-HHmm.zip`), o mesmo na tela, no backup diário do servidor e na restauração:

| Dentro do .zip | O que é |
|---|---|
| `manifesto.json` | Identifica o arquivo como backup do Mais System: versão do sistema, data e quantidades (demandas, usuários, imagens) |
| `banco.dump` | O banco inteiro (`pg_dump -Fc`): demandas, histórico, usuários, cadastros, notificações, organização pessoal, logs da Voalle |
| `anexos/` | Todas as imagens anexadas |

O `.env` (senhas da Voalle, do e-mail e do banco) **não** vai no .zip: fica no servidor e entra só no backup diário (`env-AAAA-MM-DD`).

**Baixar backup agora:** gera o .zip na hora e o navegador baixa. Leva alguns segundos.

**Restaurar de um arquivo:** abre um modal para escolher o .zip e digitar **RESTAURAR** (maiúsculas ou minúsculas). O sistema:
1. confere o arquivo: precisa ser um .zip com `manifesto.json` do Mais System, de versão **igual ou anterior** à atual, e com um `banco.dump` legível. Se não for, recusa com a mensagem e **nada muda**;
2. guarda uma **cópia de segurança** do estado atual (`antes-de-restaurar-AAAA-MM-DD-HHmm.zip`, no volume `backups`), listada na própria tela em *Cópias feitas antes de restaurar* para baixar e desfazer. Ficam guardadas por `BACKUP_DIAS` dias;
3. restaura o banco **de uma vez só** (`pg_restore --clean --single-transaction`: se falhar, o banco fica como estava) e reaplica o `db/schema.sql` (backup de versão anterior ganha as colunas novas);
4. troca as imagens pelas do backup;
5. encerra **todas as sessões**: todos entram de novo, com o usuário e a senha que valiam no backup (o login mostra o aviso *Backup restaurado*).

Só uma geração ou restauração roda por vez. Restaurar não mexe na Voalle: protocolos abertos depois do backup continuam lá.

**Pela linha de comando** (mesmo .zip; útil para migrar de máquina ou quando o sistema não abre):
- gerar: `docker compose exec -T app node scripts/backup.js > backup.zip` (no Linux; no PowerShell, gere dentro do contêiner com `node scripts/backup.js /tmp/backup.zip` e copie com `docker compose cp app:/tmp/backup.zip .`);
- restaurar: `docker compose cp backup.zip app:/tmp/backup.zip` e `docker compose exec app node scripts/restaurar.js /tmp/backup.zip --confirmar` (sem `--confirmar`, só confere o arquivo).

**Requisito:** as ferramentas do banco (`pg_dump`, `pg_restore`, `zip`, `unzip`) vêm na imagem Docker. Rodando com `npm run local`, a tela mostra *Indisponível neste modo*.

### 3.9 Manutenção: lembrete periódico (função Manutenção)
Endereço: `/admin/manutencao` (menu *Administração > Manutenção*). Código: [src/services/manutencao.js](src/services/manutencao.js), [views/partials/manutencao-aviso.ejs](views/partials/manutencao-aviso.ejs) e [views/partials/manutencao-passos.ejs](views/partials/manutencao-passos.ejs).

Lembra os administradores, de tempos em tempos, da manutenção do servidor, com as instruções na tela:
1. **atualizar o sistema** (backup, `git pull`, `docker compose up -d --build`, conferir a versão no rodapé do menu);
2. **limpar imagens antigas** do Docker (`docker image prune -f`);
3. **conferir o backup diário** (log da VM e pasta do PC);
4. **guardar uma cópia fora** do PC e da VM (pendrive ou pasta de rede);
5. olhar a **saúde do servidor** (seção 3.7).

Os comandos já vêm com a **pasta do projeto no servidor** configurada.

**Como aparece (só para administradores):**
- **Ao entrar no sistema:** se o lembrete estiver pendente, a primeira tela abre um **modal** com as instruções, com os botões **Ignorar por N dias**, **Configurar** e **Lembrar depois** (fecha o modal; o lembrete continua pendente).
- **Na área Administração:** enquanto estiver pendente, todas as telas `/admin/...` mostram uma **faixa** no topo com **Ver instruções** (abre o mesmo modal) e **Ignorar**.
- **Ignorar** vale **para o admin que clicou** (`usuarios.manutencao_ignorada_em`): o aviso some para ele e volta depois do intervalo. Um admin que nunca clicou em Ignorar vê o aviso.

**Configuração** (na mesma tela, vale para todos os administradores; tabela `configuracoes`):
| Campo | Padrão | O que faz |
|---|---|---|
| Lembrar os administradores | ligado | Desligado, ninguém recebe o lembrete |
| Intervalo do lembrete | 30 dias (1 a 365) | Tempo entre um *Ignorar* e o próximo aviso. Mudar o intervalo vale a partir do último *Ignorar* de cada admin |
| Pasta do projeto no servidor | `/home/sistema/mais_system` | Usada no `cd` dos comandos. Só aceita caminho do Linux sem espaços nem caracteres especiais |

### 3.10 Formulários (função Formulários)
Endereço: `/formularios` (menu *Formulários*). Código: [src/routes/formularios.js](src/routes/formularios.js), [src/routes/formulario-publico.js](src/routes/formulario-publico.js), [src/services/formularios.js](src/services/formularios.js) e [public/js/formulario-editor.js](public/js/formulario-editor.js).

**Quem usa:** só quem tem a função **Formulários** no perfil de acesso (*Administração > Perfis de acesso*). Cada pessoa vê **só os formulários que criou** e os que foram **compartilhados com ela**. Nem o admin vê os formulários dos outros.

**Lista** (`/formularios`): todos os formulários da pessoa, com situação (*Aceitando*/*Encerrado*/*Pesquisa N concluída*, *Login*/*Anônimo*), número de respostas e última resposta **da pesquisa atual** e, como única ação na linha, **Copiar link**. Clicar no nome abre o formulário, onde ficam as abas (Perguntas, Respostas, Resumo, Evolução e Configurações). Botão **Novo formulário** cria um com uma pergunta de exemplo e abre o editor. Podem ser criados quantos formulários forem necessários.

Cada formulário tem cinco **abas** (partes do mesmo formulário, como no Google Formulários). No topo, numa linha: o título e, à direita, **Copiar link**, o ícone **Abrir** (abre o link em outra aba) e o botão principal **Concluir pesquisa** / **Reabrir para nova pesquisa**. Logo abaixo, uma linha de texto com a situação (aceitando respostas ou pesquisa concluída, anônimo ou com login e, se for o caso, quem compartilhou). Na aba Perguntas, o aviso de salvamento e a dica de arrastar ficam numa linha só, acima do editor:

| Aba | O que tem |
|---|---|
| **Perguntas** | Editor: **banner** (imagem larga no topo), título, descrição e as perguntas. Cada pergunta tem título, descrição opcional, tipo, **Obrigatória**, mover para cima/baixo, **Duplicar** e **Excluir**. A ordem muda **arrastando pela alça** ⠿ ou com as **setas do teclado** na alça. Tudo é **salvo sozinho** (o status mostra *Salvando…* / *Salvo às HH:MM*; se a rede falhar, tenta de novo a cada 5 s e avisa antes de sair da página) |
| **Respostas** | Uma resposta embaixo da outra (50 por página, a mais recente em cima), cada uma num cartão com o número (*Resposta nº N*), data e hora, quem respondeu (com login) e **todas as perguntas na vertical**, cada pergunta com a resposta ao lado (no celular, embaixo) e *Sem resposta* quando ficou em branco; excluir uma resposta, **Baixar planilha** (CSV para o Excel) e **Excluir todas** (só o dono). Só a pesquisa atual, enquanto aberta, permite excluir; com mais de uma pesquisa, o seletor **Pesquisa** mostra as respostas de uma anterior (só consulta) |
| **Resumo** | Da pesquisa atual (ou da escolhida no seletor **Pesquisa**): indicadores (total, últimos 7 dias ou, se concluída, a data da conclusão, primeira e última resposta), cartão **Média geral das notas** com a média de cada pergunta (se houver pergunta do tipo nota), cartão **Indicadores por tópico** (se alguma pergunta de nota tiver tópico; veja abaixo), gráfico de **respostas por dia** (30 dias; os dias do eixo aparecem espaçados, sem encostar, sempre com o último dia) e um cartão por pergunta: barras com quantidade e % por opção (múltipla escolha, caixas, lista, escala e nota, com média na escala e na nota), média/menor/maior (número) e as últimas 10 respostas (texto, e-mail, data, hora). Todo gráfico tem **Ver tabela** |
| **Evolução** | Comparação das **pesquisas concluídas**: média geral, tópicos e perguntas de nota em cada pesquisa, se subiram ou caíram (veja *Pesquisas* abaixo) |
| **Configurações** | Aceitando respostas (desabilitado com a pesquisa concluída: aí só *Reabrir para nova pesquisa* volta a aceitar); **Exigir login**; **Uma resposta por pessoa** (só com login); mensagem depois de enviar; link do formulário com **Gerar link novo** (o antigo para de funcionar); **Compartilhar** com outras pessoas que tenham a função; **Duplicar** (sem as respostas); **Excluir** (com respostas e imagens) |

**Tipos de pergunta:** resposta curta (até 500 caracteres), parágrafo (até 5.000), múltipla escolha, caixas de seleção, lista suspensa (até 50 opções), escala linear (0 ou 1 até 2–10, com rótulos nas pontas), **nota** (padrão de 1 a 5, até 10, com um texto para cada nota; veja abaixo), número (aceita vírgula), e-mail, data e hora. Também há dois blocos sem resposta: **Título e descrição** (separa seções) e **Imagem**. Imagens (banner e blocos): JPG, PNG, GIF ou WEBP, até `UPLOAD_MAX_MB` (padrão 8 MB), conferidas pelo conteúdo real do arquivo; ficam na pasta das imagens anexadas e entram no backup.

**Pergunta do tipo nota:** a pessoa escolhe uma nota, mostrada em **caixas lado a lado** (na horizontal; em tela estreita quebram a linha), cada uma com o número e o texto dela. A caixa inteira é clicável e a escolhida fica destacada.
- **Padrão:** de 1 a 5, com os textos **1 – Muito ruim**, **2 – Ruim**, **3 – Regular**, **4 – Bom** e **5 – Excelente**.
- **No editor**, cada nota tem um campo com o texto, que pode ser **alterado** ou deixado em branco (aí aparece só o número). **Adicionar nota** acrescenta a próxima (até **10**) e o X da última a remove (mínimo **2**).
- Nas Respostas e na planilha aparece como *4 – Bom* (ou só *4*, se a nota não tiver texto).
- Se a pergunta perder notas depois de respondida (ex.: de 1 a 7 para 1 a 5), as respostas com 6 ou 7 continuam contando e aparecem no resumo como antigas.
- **Tópico (indicador)** (opcional, até 60 caracteres): no editor, cada pergunta de nota tem o campo *Tópico*, que agrupa perguntas num indicador (ex.: *Qualidade das entregas*). O campo sugere os tópicos já usados nas outras perguntas; maiúsculas/minúsculas e espaços nas pontas não importam (*Qualidade* e *qualidade* são o mesmo tópico). Mudar o tópico vale também para as respostas já recebidas.

**Média das notas no Resumo** (só aparece se o formulário tiver pergunta do tipo nota):
- cartão **Média geral das notas**, logo abaixo dos indicadores: um número grande que junta **todas as notas dadas em todas as perguntas do tipo nota** (soma de todas as notas ÷ quantidade de notas), com o texto da nota mais próxima, a quantidade de notas e, abaixo, a **média de cada pergunta** em barras, com **Ver tabela**. Perguntas deixadas em branco não entram na conta;
- se as perguntas tiverem faixas diferentes (ex.: uma de 1 a 5 e outra de 1 a 10), cada nota conta em proporção da nota máxima da sua pergunta e a média geral aparece em **% da nota máxima**;
- cada pergunta do tipo nota também mostra, no seu cartão, a **média** (ex.: *Média 4,2 de 5 (Bom)*) e as barras de cada nota;
- o texto da média é o da nota mais próxima (ex.: 3,5 a 4,49 = texto da nota 4).

**Indicadores por tópico no Resumo** (só aparece se alguma pergunta de nota tiver tópico; código: `resumirTopicos()` em [src/services/formularios.js](src/services/formularios.js) e [views/formularios/_topicos.ejs](views/formularios/_topicos.ejs)):
- um cartão por tópico, na ordem em que aparece no formulário, com o valor, a **classificação** e quantas perguntas entraram;
- o valor do tópico é a **média das médias** das perguntas dele (cada pergunta pesa igual, mesmo com quantidades diferentes de respostas). Pergunta sem nenhuma nota fica de fora. Ex.: *Eficiência operacional* = média das perguntas 3, 4, 5 e 7;
- aparece como *4,33 de 5*; se as perguntas do tópico tiverem faixas diferentes (1 a 5 e 1 a 10), aparece em **% da nota máxima**;
- **classificação** (com ícone e texto), pela nota levada para a escala de 5 (média ÷ nota máxima × 5) e arredondada em 2 casas, como aparece na tela: **4,50 a 5,00 Excelente**, **4,00 a 4,49 Bom**, **3,00 a 3,99 Atenção**, **abaixo de 3,00 Crítico**. A legenda fica no cartão;
- **Separar por** (aplica na hora, sem recarregar a página; endereço `/formularios/:id/resumo?separar=`): *Não separar*, **Equipe de quem respondeu** (só em formulário com *Exigir login*; usa a equipe principal **atual** da pessoa, e quem não tem equipe entra em *Sem equipe*) ou qualquer pergunta de **múltipla escolha** ou **lista suspensa** (ex.: uma pergunta *Departamento*; quem deixou em branco entra em *Sem resposta*). Mostra uma tabela com uma linha por grupo (em ordem alfabética), a quantidade de respostas, o valor e a classificação de cada tópico (*—* quando o grupo não tem nota no tópico) e a linha **Todas as respostas**. Valor inválido no endereço é ignorado.

**O link** (`/f/<código>`, botão *Copiar link*) abre o formulário **sem o menu do sistema**, mesmo para quem está logado:
- **Sem "Exigir login"** (padrão): qualquer pessoa com o link responde, de forma **totalmente anônima**. O sistema **não guarda nome, login nem IP**.
- **Com "Exigir login":** quem não está logado vai para o login e volta ao formulário. A resposta guarda **quem respondeu** (aparece nas Respostas e na planilha). Com **Uma resposta por pessoa**, quem já respondeu vê "Você já respondeu".
- Formulário com *Aceitando respostas* desmarcado mostra "não está aceitando respostas".
- **Validação no servidor:** obrigatórias, opções que existem, faixa da escala, nota dentro da faixa da pergunta (número inteiro), número, e-mail, data e hora. Em erro, a página volta com o que foi digitado e a mensagem em cada pergunta.
- **Proteção contra envio em massa:** um campo escondido que só robôs preenchem (o envio é descartado) e no máximo 30 respostas por computador a cada 10 minutos em cada formulário.
- O link funciona para **quem consegue acessar o servidor** do Mais System (hoje, a rede da empresa). Para pessoas de fora, o servidor precisaria ser publicado na internet.

**Compartilhar:** o dono escolhe pessoas que também tenham a função *Formulários*. Elas **editam as perguntas e veem as respostas**. Só o dono compartilha, gera link novo, exclui todas as respostas e exclui o formulário. Se a pessoa perder a função no cadastro, perde o acesso (o formulário e o link continuam funcionando).

**Pesquisas: concluir, reabrir e evolução** (código: `concluir()`, `reabrir()`, `fotografar()` e `montarEvolucao()` em [src/services/formularios.js](src/services/formularios.js); tela [views/formularios/evolucao.ejs](views/formularios/evolucao.ejs)):
- Um formulário passa por **pesquisas numeradas** (1, 2, 3…), todas pelo **mesmo link**. Toda resposta fica ligada à pesquisa em que foi dada.
- **Concluir pesquisa** (botão no topo, com confirmação; aparece quando a pesquisa atual tem respostas): **guarda o resultado** da pesquisa no próprio formulário (média geral, tópicos com classificação e média de cada pergunta de nota, número de respostas, data da conclusão e quem concluiu) e o formulário **para de aceitar respostas**. As respostas ficam só para consulta (não dá para excluir), para o resultado guardado não mudar. O dono e quem tem o compartilhamento podem concluir e reabrir.
- **Reabrir para nova pesquisa** (aparece com a pesquisa concluída, com confirmação): começa a pesquisa seguinte **do zero** (Respostas, Resumo e a lista contam só a nova) e volta a aceitar respostas. Com *Uma resposta por pessoa*, quem respondeu antes pode responder de novo na pesquisa nova. As pesquisas anteriores continuam no seletor **Pesquisa** (Respostas, Resumo e planilha) e na aba **Evolução**.
- **Aba Evolução** (`/formularios/:id/evolucao`), só com as pesquisas concluídas:
  - indicadores: pesquisas concluídas, média geral da última (com classificação e se **subiu** ou **caiu** em relação à anterior), respostas na última (a mais ou a menos que a anterior) e a melhor média geral;
  - **Gráfico de** (aplica na hora): linha com a evolução da média geral, de um tópico ou de uma pergunta de nota, pesquisa a pesquisa (eixo pela data de conclusão), com **Ver tabela**;
  - **Comparativo** entre duas pesquisas (**Comparar a … com a …**; padrão: a penúltima com a última): barras lado a lado de cada indicador, o valor de antes → depois e a variação (**subiu**/**caiu**/**igual**, sempre com ícone e texto), quantos subiram e caíram, e **Ver tabela**;
  - tabela **Todas as pesquisas** (cada indicador em cada pesquisa, com a classificação e a variação da última), gráfico de **respostas em cada pesquisa** e a lista **Pesquisas concluídas** (período, respostas, média geral, quem concluiu e atalhos para o Resumo e as Respostas daquela pesquisa).
- Os valores saem na faixa das notas (ex.: *4,32 de 5*) quando todas as perguntas de nota de todas as pesquisas têm a mesma faixa; senão, em **% da nota máxima** (variação em pontos percentuais). Classificação igual à dos tópicos.
- O resultado é uma **fotografia** do momento da conclusão: mudar ou excluir perguntas depois não altera a Evolução. Uma pergunta que só existia numa pesquisa aparece com *–* nas outras.
- Sem pergunta do tipo nota, a Evolução compara só a quantidade de respostas.

**Mudar perguntas com respostas já recebidas:** pode. As respostas ficam guardadas pelo identificador da pergunta; uma pergunta excluída some do resumo e da planilha; uma opção renomeada aparece no resumo como *(opção antiga)* para as respostas que a usaram.

---

### 3.11 Agenda (função Agenda)
Endereço: `/agenda`. Cada pessoa vê **os próprios compromissos e os em que foi convidada**; ninguém mais vê, nem o administrador. Não tem ligação com as demandas nem com a Voalle. Código: [src/services/agenda.js](src/services/agenda.js), [src/routes/agenda.js](src/routes/agenda.js), [views/agenda.ejs](views/agenda.ejs) e [public/js/agenda.js](public/js/agenda.js).

- **Calendário do mês** (setas e *Hoje* para trocar): cada dia mostra até 3 compromissos e quantos há a mais. Clicar num dia lista todos ao lado; **Próximos** mostra os 5 seguintes. Convites têm outra cor e o ícone de grupo. No celular, o dia mostra só a quantidade, e a lista fica embaixo.
- **Novo compromisso:** título, data e hora de início e fim (ou **dia inteiro**, de um ou mais dias), local, descrição, avisos e convidados. Ao mudar o início, o fim acompanha com a mesma duração. O fim precisa ser depois do início (até 1 ano de duração).
- **Avisos:** marque quantos quiser: na hora, 5, 15 ou 30 minutos, 1 ou 2 horas, 1 ou 2 dias e 1 semana antes. Na hora do aviso, abre o mesmo **modal no meio da tela** dos lembretes (seção 3.6), em qualquer página, com *Entendi* e *Abrir na agenda*. **Quem estava fora vê assim que entra**, enquanto o compromisso não terminou; vários avisos vencidos do mesmo compromisso viram um só. Se o horário mudar, os avisos valem de novo. Em dia inteiro, a antecedência conta a partir da meia-noite.
- **Convidados:** pessoas ativas com a função *Agenda*. Veem o compromisso na agenda delas, recebem os mesmos avisos e podem **Sair do compromisso**. Só quem criou edita e exclui.
- **Sino:** convite, mudança de horário ou local, retirada, cancelamento e saída de um convidado (para quem criou). Compromisso que já passou é excluído sem avisar. Não envia e-mail.
- Ainda não há compromissos que se repetem (toda semana, todo mês).

### 3.12 Apresentações (função Apresentações)
Endereço: `/apresentacoes`. Monta uma apresentação com as demandas do filtro, que pode ser **editada no sistema**, apresentada no navegador, compartilhada por **link público** e baixada em **PowerPoint (.pptx)**. No arquivo, textos, tabelas e gráficos são nativos: dá para editar tudo depois (nos gráficos, até *Editar dados*). Código: [src/services/apresentacoes.js](src/services/apresentacoes.js) (dados e modelos importados), [src/services/apresentacao-painel.js](src/services/apresentacao-painel.js) (indicadores e gráficos da tela Dashboards), [src/services/apresentacao-mais.js](src/services/apresentacao-mais.js) (slides do padrão Mais Internet), [src/services/apresentacao-itens.js](src/services/apresentacao-itens.js) (o que o editor guarda e a galeria de modelos), [src/services/apresentacao-web.js](src/services/apresentacao-web.js) (os mesmos slides em HTML), [src/services/apresentacao-trocas.js](src/services/apresentacao-trocas.js) (textos dos dados mudados no slide), [src/services/apresentacoes-salvas.js](src/services/apresentacoes-salvas.js) (apresentações salvas, pastas, fotos e link), [src/services/apresentacao-texto.js](src/services/apresentacao-texto.js) (contas de texto), [src/services/pptx.js](src/services/pptx.js) (leitura e montagem do arquivo), [src/services/apresentacao-padrao.js](src/services/apresentacao-padrao.js) (modelos do sistema), [src/routes/apresentacoes.js](src/routes/apresentacoes.js), [src/routes/apresentacao-publica.js](src/routes/apresentacao-publica.js), [views/apresentacoes.ejs](views/apresentacoes.ejs), [views/apresentacao-nova.ejs](views/apresentacao-nova.ejs), [views/apresentacao-editor.ejs](views/apresentacao-editor.ejs), [views/apresentacao-ver.ejs](views/apresentacao-ver.ejs), [public/css/slides.css](public/css/slides.css) e, em [public/js/](public/js/), `apresentacoes.js`, `apresentacoes-pastas.js`, `apresentacao-editor.js` e `apresentacao-ver.js`.

- **Tela inicial:** um cartão por apresentação, com a miniatura da capa, o **nome**, o período e o sinal de link público ligado. Clicar abre o editor; ▷ apresenta; o menu **⋯** tem *Renomear*, *Mover*, *PowerPoint* e *Excluir*. As **pastas** ficam em cima: crie no botão da pasta com +, arraste o cartão para dentro ou use *Mover*. Excluir uma pasta não exclui as apresentações: elas voltam para a tela inicial. As pastas são de cada pessoa (até 50).
- **Nova apresentação** (`/apresentacoes/nova`): à vista ficam só o **nome**, o período e o atendente (e a equipe, para quem tem mais de uma); *Mais filtros* e *Conteúdo e modelo* abrem ao clicar. Ao lado, a prévia com os slides. Aberta de dentro de uma pasta, cria nela.
- **Nome:** serve só para achar a apresentação (na tela inicial, no topo do editor e no arquivo baixado); **não aparece nos slides**. Em branco, fica o título da capa com o período, e acompanha quando o período muda. O **título da capa** é outro campo (*Conteúdo e modelo*) ou se muda no próprio slide.
- **Quais demandas:** as mesmas que a pessoa vê em *Demandas da equipe* (nunca as de outra equipe nem as da lixeira). Filtros: **período** (um dos últimos 13 meses, este ano, o anterior, datas escolhidas ou tudo), **contar as demandas** abertas, encerradas ou com prazo no período, equipe, atendente (ou *Sem atendente*), situação (também *Entregues em atraso*, *Prazo vencido*...), tipo, categoria e solicitante. O padrão é o mês atual, todas as situações.
- **Baseada nos Dashboards, e mais completa:** os indicadores, a tendência, as entregas no prazo e atrasadas e as quebras são **as mesmas contas da tela Dashboards** (`metricas()`, seção 3.4), com os filtros da apresentação: abertas contam pela data de abertura; entregues, pela de conclusão, qualquer que seja a opção em *contar as demandas*. A apresentação acrescenta o que a tela não tem: pendentes uma a uma, tipos com as categorias, situação, lista e detalhe.
- **Padrão Mais Internet** (já vem escolhido; não precisa importar nada): segue o deck *Entregas Equipe de Sistemas*, com o fundo, o logo e os selos da empresa. Ordem dos slides:
  1. **Capa**; **Missão, visão e valores**; **Nossas 4 chaves** (os dois são a arte da empresa, sempre iguais, sem nada por cima); **Pauta**, montada com as partes que entraram;
  2. **Demandas no ano** (*Gráficos*): *Tendência: abertas e entregues* (linhas) e *Entregas dentro do prazo e atrasadas* (colunas empilhadas), mês a mês, do primeiro mês com demanda até o fim do período, com a tabela dos números embaixo e três destaques ao lado. Se o ano só tem um mês com demandas, vai semana a semana. Entre os dois entra o **comparativo mês a mês**: as demandas abertas em cada mês, com a variação (%) sobre o mês anterior, o total do ano e o quanto cresceu em relação ao ano passado (ou a média por mês, se não houver ano passado);
  3. **Período em números** (*Gráficos*): por tipo (com as principais categorias ao lado), por equipe que pediu, por atendente e por situação, cada um com dois números em destaque;
  4. **Pendentes** (*Resumo em números*): **todas** as em aberto agora com os filtros escolhidos, mesmo as abertas antes do período (como *Em aberto agora* nos Dashboards): as mais próximas do vencimento, o total, as vencidas e as que vencem em até 7 dias;
  5. **Entregas**: os cinco indicadores dos Dashboards (*Resumo em números*), com o % no prazo na rosca e quatro cartões; e as quebras (*Gráficos*), duas por slide, por equipe (com mais de uma), equipe do solicitante, pessoa, tipo e subcategoria, cada barra dividida em *No prazo*, *Atrasadas* e *Sem prazo*. Quebra com um item só não entra;
  6. **Lista das demandas**: a primeira página de cada grupo tem a rosca com a parte dele no total; as seguintes usam a largura toda;
  7. **Demandas em detalhe** (*Um slide por demanda*);
  8. **Obrigado!**
  - **Próximos passos** não entra sozinho: é um dos modelos de slide do editor.
  - **Área livre:** nada é desenhado sobre a faixa branca (logo e selos) nem fora das margens. O `npm run check` confere isso em cada forma.
  - **Animações** nativas do PowerPoint, que tocam sozinhas, sem clique: o título entra primeiro, depois cada bloco na sua vez; as barras crescem uma a uma e a rosca se completa. Os deslocamentos são curtos, para nada passar por cima do logo. Dá para mudar tudo em *Animações*, no PowerPoint.
  - A letra é a Segoe UI, que já vem no Windows. As imagens ficam em [src/assets/apresentacao/](src/assets/apresentacao/): para trocar um selo ou a arte, substitua o arquivo (1600 × 900) com o mesmo nome.
- **Criar e editar** (só no padrão Mais Internet; com um modelo importado, só dá para baixar o `.pptx`): guarda a apresentação e abre o **editor**: o slide grande no meio, os slides à esquerda e **uma barra só**, que muda conforme o que está escolhido. Tudo é salvo sozinho.
  - **Editar clicando em cima:** clique em qualquer texto do slide e digite: título, etiqueta, subtítulo, números, legendas, células das tabelas, nomes dos gráficos, passos, textos dos cartões e a fonte. **Enter** confirma, **Esc** desiste e **Tab** vai ao próximo. Em textos de cartão, Enter pula linha e linha que começa com `-` vira lista. Texto maior que o lugar diminui até caber. Apagar tudo volta ao texto automático. As barras e linhas dos gráficos vêm dos dados e não se editam na tela (no PowerPoint, sim).
  - **Texto dos dados mudado à mão** vale enquanto o dado for o mesmo: se *Dados* trouxer outro valor, aparece o valor novo.
  - **Lista de slides em pastas:** uma pasta por parte da pauta (mais *Abertura* e *Encerramento*), que recolhe ao clicar no nome. A lista inteira também recolhe, e o menu do sistema já abre recolhido nesta tela.
  - **Barra:** sem nada escolhido, as opções do slide (divisão, o que o gráfico mostra, como separar a lista); com um espaço escolhido, o que ele tem (texto, foto, número, gráfico ou lista), fundo dourado, encaixe e legenda da foto. À direita, duplicar, ocultar e excluir. Espaço vazio mostra os botões nele mesmo.
  - **Slides:** excluir, duplicar, ocultar, mudar a ordem (arrastar, setas do slide ou Alt + ↑/↓) e **desfazer** (Ctrl + Z). Missão e as 4 chaves podem mudar de lugar, ser ocultadas ou excluídas, mas o conteúdo delas não muda. O número dos slides e a **Pauta** se refazem sozinhos (cada parte é um item; mudar a etiqueta em um slide, ou o item na Pauta, muda em todos os slides da parte).
  - **Adicionar slide** abre a galeria de modelos, desenhados com os dados da apresentação: **Fotos** (uma a seis, foto e texto, foto e números), **Textos** (**Próximos passos**, já com sugestões pelo que está vencido, a vencer ou sem atendente; um texto, dois, três cartões, abertura de parte), **Dados** (números, gráficos, demandas escolhidas e todos os slides do padrão) e **Da empresa** (capa, missão, chaves, pauta, encerramento).
  - **Slide livre:** escolha a divisão (oito opções, de um a seis espaços) e o que entra em cada espaço: texto, foto, número dos indicadores, gráfico ou lista de demandas (do período, em aberto, vencidas ou escolhidas uma a uma).
  - **Comparativo** (já vem um na apresentação; outros em *Adicionar slide > Dados*). Na barra, escolha como comparar: **Mês a mês** (de um ano ou dos últimos 12 meses), **Ano a ano** (dois anos, mês contra mês), **Total por ano** ou **Dois períodos** (dois meses, trimestres, semestres ou anos quaisquer, lado a lado), e o que contar: abertas, entregues, entregues no prazo ou com atraso. Título, porcentagens e gráfico se refazem na hora. Sem escolher, vale o período mais recente, que acompanha os *Dados*.
    - **Comparação justa:** com o mês em andamento, os outros são contados só até o mesmo dia (ex.: 1 a 15 de dezembro contra 1 a 15 de novembro), e a fonte do slide avisa. Se um dos lados não tem dados em algum mês (o sistema começou a ser usado no meio do ano), esse mês fica fora dos dois, e o slide diz qual trecho foi comparado.
    - Enquanto só houver **um mês** com demandas, o *Mês a mês* mostra **semana a semana** (a semana em andamento fica sem porcentagem) e passa a mostrar os meses sozinho quando houver o segundo.
    - Os dados vão até 5 anos para trás, com os mesmos filtros da apresentação (atendente, tipo...). Apresentação criada antes da v1.74.0 só tem os meses do próprio ano: clique em *Dados* para trazer os anteriores.
    - Código: [src/services/apresentacao-comparar.js](src/services/apresentacao-comparar.js).
  - **Fotos:** botão *Fotos*, arrastar do computador ou colar (Ctrl + V). Toda foto entra com a **mesma moldura, borda e cantos do padrão**; escolha *Preencher a moldura* (e o que não pode ser cortado) ou *Mostrar a foto inteira*, e uma legenda. Várias de uma vez preenchem os espaços vazios do slide e o que sobrar vira slide novo. O navegador reduz para até 1920 px e regrava o arquivo, o que tira a localização e os dados da câmera. Até 100 fotos por apresentação; foto fora dos slides há mais de um dia é apagada.
  - **Títulos:** sem mudar nada, são feitos com os dados (ex.: *78% das entregas dentro do prazo*).
  - **Dados:** os números e as demandas são uma **cópia do momento** em que foram lidos e não mudam sozinhos. O botão *Dados* lê de novo, com o mesmo período ou outro, mantendo os outros filtros, os slides, os textos e as fotos.
  - Aberta em duas abas, a segunda avisa e não grava por cima. Até 150 slides por apresentação e 100 apresentações por pessoa.
- **Apresentar:** tela cheia no navegador, com as animações do padrão. Setas, espaço, clique ou arrastar o dedo mudam de slide; **F** liga a tela cheia. Imprimir gera um slide por página.
- **Link público** (ícone de compartilhar): começa **desligado**. Ligado, qualquer pessoa com o endereço `/apresentacao/<código>` vê a versão atual, sem entrar no sistema e sem os slides ocultos. Dá para desligar ou trocar o endereço (o antigo para de funcionar). Cada apresentação é só de quem criou: nem o administrador vê as dos outros no sistema.
- **PowerPoint:** baixa a apresentação editada, igual à da tela, com fotos, gráficos nativos e animações.
- **O que entra num modelo importado** (cada parte pode ser desmarcada), depois da capa:
  - **Resumo em números:** total, encerradas, em aberto, em aberto com prazo vencido, % entregue no prazo (das encerradas com prazo) e tempo médio da abertura ao encerramento;
  - **Gráficos** de barras: situação, atendente, tipo, equipe que pediu e entrega (os que só teriam uma barra ficam de fora), mais a tendência, as entregas no prazo e as quebras dos Dashboards, nas cores do modelo;
  - **Lista das demandas** em tabelas, separada por situação, atendente, tipo, solicitante ou equipe (ou sem separar), com quantos slides precisar;
  - **Um slide por demanda** (desmarcado por padrão): descrição, dados e o **último andamento** que o solicitante também vê. Apontamentos internos **nunca** entram.
- **Prévia:** à direita, a quantidade de demandas e a lista dos slides, atualizadas a cada escolha. **Baixar PowerPoint** gera o arquivo direto, sem guardar nada no servidor.
- **Limites:** números e gráficos com até 3.000 demandas; lista com as primeiras 300 (na ordem do prazo); um slide por demanda, só as primeiras 60. Quando corta, a tela avisa.
- **Modelos** (botão *Modelos*): sem escolher nada, vale o padrão Mais Internet. Para outro visual, importe um `.pptx` ou `.potx` (até 30 MB, sem senha e sem macros); ele já fica escolhido depois de importar. Modelo importado não tem animações.
  - O sistema escolhe sozinho a **capa** (o 1º slide do arquivo), os **slides de conteúdo** (um slide com fundo de imagem e texto de exemplo; senão, o layout *Título e conteúdo*) e o **encerramento** (o último, se for *Obrigado*, *Dúvidas*...). Dá para trocar os três em *Modelos*, por qualquer slide ou layout do arquivo.
  - **Slides que entram como estão:** os institucionais (missão, valores, chaves ou uma arte que ocupa o slide todo) vão logo depois da capa, sem nenhuma mudança. Marque ou desmarque em *Modelos*.
  - **Espaço livre no pé do slide:** o conteúdo para antes do rodapé e das imagens e formas que ficam embaixo (logo, selos, faixas). Se eles fizerem parte da imagem de fundo, o sistema não tem como ver: escolha 10%, 15%, 20% ou 25% da altura em *Modelos*.
  - Na capa, o título e o subtítulo são trocados; nos slides de conteúdo saem os textos, tabelas e gráficos de exemplo e ficam imagens, formas e rodapé. Anotações, comentários, seções e os slides não usados do modelo não vão para o arquivo gerado.
  - Cada modelo é **só de quem importou**, ou **disponível para todos** com a função (que podem usar e baixar o arquivo). Só quem importou muda ou exclui; nos compartilhados, também quem tem a função *Usuários*. Até 20 por pessoa.
- **Marcadores (opcional):** escreva `{{...}}` no próprio modelo para dizer onde cada coisa entra. Com um marcador de conteúdo ou de demanda, os slides do arquivo mandam, na ordem deles, e as opções *O que entra* somem. Em *Modelos* está a lista completa e um **exemplo pronto** para baixar.
  - Conteúdo, sozinho numa caixa do tamanho que deve ocupar: `{{resumo}}`, `{{lista}}`, `{{grafico.situacao}}`, `{{grafico.atendente}}`, `{{grafico.tipo}}`, `{{grafico.equipe_solicitante}}`, `{{grafico.entrega}}`; e `{{grupo}}`, o nome do grupo da tabela.
  - Textos: `{{titulo}}`, `{{periodo}}`, `{{equipe}}`, `{{atendente}}`, `{{filtros}}`, `{{data}}`, `{{autor}}`, `{{total}}`, `{{encerradas}}`, `{{em_aberto}}`, `{{vencidas}}`, `{{atrasadas}}`, `{{no_prazo}}`, `{{tempo_medio}}`.
  - De cada demanda (`{{demanda.numero}}`, `{{demanda.titulo}}`, `{{demanda.descricao}}`, `{{demanda.andamento}}`...): numa **linha de tabela**, a linha se repete; fora de tabela, o **slide** se repete.
  - Maiúsculas, acentos e espaços não fazem diferença. Marcador que não existe aparece como está, e a importação avisa.

---

## 4. Ciclo de vida de uma demanda

### 4.1 Abertura
1. O solicitante escolhe a **equipe** e preenche título e descrição. Se quiser, anexa **imagens**, no mesmo esquema dos comentários (seção 5.2). Elas aparecem no card **Descrição** da demanda.
2. A demanda é criada para essa equipe com o status inicial **Recebida** (o primeiro tipo de andamento ativo que não encerra) e **sem responsável** (*Sem atendente*), a menos que o solicitante tenha usado **Encaminhar para**: aí a pessoa escolhida (que precisa atender naquela equipe; o servidor confere) já fica como **responsável**.
3. Um evento **Abertura** entra no histórico, com o nome da equipe (e *encaminhada para Fulano (responsável)*, quando encaminhada).
4. **Só os membros da equipe escolhida** recebem o e-mail **Nova demanda** (com o responsável, se houver) e a notificação; a pessoa encaminhada recebe a notificação *Demanda #N encaminhada para você*. Se a demanda for para a Voalle, o responsável também é colocado na solicitação.
5. Na mesma hora, o sistema **abre o protocolo na Voalle** (seção 7.2), e a mensagem de confirmação já mostra o número. Se a Voalle falhar, a demanda é criada assim mesmo, e a equipe vê a falha no histórico e pode enviar pelo botão *Enviar para a Voalle*.

**Atendimento registrado pelo atendente** (função *Atender demandas*): em *Abrir chamado*, a opção **Registrar um atendimento meu** serve para quando alguém pede algo direto ao atendente (telefone, corredor, WhatsApp).
- **Solicitante:** uma **pessoa cadastrada** (a equipe principal do cadastro já vem preenchida e pode ser trocada), **Outra pessoa (não cadastrada no sistema)**, digitando o nome, ou **Sem solicitante (definir depois)**, quando ainda não se sabe quem vai ficar como solicitante.
- **Equipe do solicitante:** obrigatória (opcional em *Sem solicitante*); lista todas as equipes ativas (também as que não recebem chamados, como Comercial). É a equipe que vale na demanda, no e-mail, na Voalle, na supervisão (o supervisor dela acompanha, em *Demandas*) e no dashboard *Por equipe do solicitante*. Equipe sem abertura automática na Voalle aparece com o aviso e desliga o *Enviar para a Voalle*.
- A demanda fica numa **equipe em que o atendente atende**: com mais de uma, aparece o campo **Em qual equipe?** (padrão: a principal); com **ele como responsável** (entra direto no *Meu Kanban* dele), status inicial *Recebida*. Categoria, prioridade e prazo são definidos depois, na triagem.
- **Enviar para a Voalle** (marcado por padrão): abre o protocolo na hora (seção 7.2). **Desmarcado**, a demanda fica **só no sistema** (aparece como *Integração: Só no sistema*), não vai para a Voalle nem ao reabrir.
- Na Voalle, a solicitação fica no nome (CPF) do solicitante cadastrado; quando o solicitante é **de fora**, fica no CPF de **quem registrou**, e o nome de fora vai na descrição (*Solicitante: Nome – Equipe*).
- Pessoa cadastrada escolhida como solicitante vê a demanda em *Meus chamados* e recebe os e-mails. Pessoa de fora não recebe e-mail. Os dados mostram **Registrada por** com o nome do atendente.
- Solicitantes não veem essa opção (se tentarem enviar, vira um pedido normal).

**Sem solicitante (definir depois):** a demanda mostra o selo *Sem solicitante*. Ela fica **só no sistema**, mesmo com *Enviar para a Voalle* marcado, porque a Voalle precisa do CPF de quem pediu. Também não aparece em *Meus chamados* de quem registrou e não gera avisos nem e-mails de solicitante. Nos dashboards entra como *Sem solicitante* / *Sem equipe* (ou na equipe informada). Enquanto não houver solicitante, a Voalle não é chamada: o *Vincular à Voalle* fica desabilitado e o envio manual é recusado.

**Definir / alterar o solicitante** (equipe da demanda): em *Dados*, sem solicitante aparece o botão **Definir solicitante**; quando a demanda já tem solicitante, o botão some e a opção **Alterar solicitante** fica no menu **⋯** do cartão. Os dois abrem um diálogo com solicitante (cadastrado ou de fora), equipe do solicitante e **motivo (opcional)**.
- Cada troca vira o evento **Solicitante alterado** no histórico, com *de → para* e o motivo.
- A pessoa cadastrada escolhida é avisada e passa a ver a demanda em *Meus chamados*; a anterior deixa de ver. Pessoa de fora fica vinculada (e, na Voalle, no CPF) a quem fez a alteração.
- **Voalle:** com protocolo, a troca vira um **relato** na solicitação (a API da Voalle não permite trocar o solicitante de uma solicitação já aberta). Sem protocolo, nada é enviado: quando a demanda for integrada, a solicitação já abre no nome do novo solicitante.
- Escolher o mesmo solicitante e a mesma equipe é recusado (*Nada foi alterado*).

**Concluir exige a triagem:** só dá para concluir depois da triagem feita (categoria e prazo; seção 4.4). Isso vale também para *Vincular à Voalle*.

**Ao concluir uma demanda que não está na Voalle** (só no sistema, falha no envio ou sem protocolo), com a Voalle configurada, abre um **modal no meio da tela**: *"Essa demanda não está vinculada à Voalle. Deseja encerrar mesmo assim?"*:
- **Sim, encerrar:** conclui só no sistema, sem Voalle;
- **Vincular à Voalle:** abre a solicitação na Voalle com a descrição e o histórico, registra a solução como relato e **encerra** a solicitação lá (seção 7.4); a mensagem mostra o protocolo. Funciona mesmo com `VOALLE_ABERTURA_AUTOMATICA=false`, porque é um pedido explícito. Se a Voalle falhar, a demanda é concluída assim mesmo e o motivo aparece na mensagem e no histórico;
- **X** (canto superior direito), *Esc* ou clique fora: fecha o modal sem concluir e volta para o formulário do andamento.

Sem solicitante, *Vincular à Voalle* fica desabilitado e o modal explica que é preciso definir o solicitante antes.

### 4.2 Triagem (equipe)
Define: **responsável** (só membros da **mesma equipe**, ou *Sem atendente*), **categoria**, **subcategoria** (opcional; a lista mostra só as da categoria escolhida), **item** (3º nível, opcional; o campo só aparece quando a subcategoria tem itens, como *Voalle › Problemas na Voalle › Sistema indisponível*), **peso** de 1 a 5, **prazo** (obrigatório, sempre definido pela equipe) e se a demanda **precisa ir para a Voalle**.

- As categorias mostradas são as da equipe da demanda mais as comuns a todas as equipes. A categoria aparece completa na demanda, no histórico e na Voalle: *Categoria › Subcategoria › Item*.
- A triagem pode ser refeita quantas vezes for preciso. Cada vez gera um evento.
- A data da **primeira** triagem fica guardada em `triada_em`.
- **Erro na Voalle ao salvar a triagem:** se o relato da triagem (ou o envio pela triagem) falhar, a triagem continua salva no Mais System, e o motivo fica guardado em `demandas.triagem_voalle_erro`. Quando uma triagem seguinte der certo, o erro é apagado. Ao **concluir** a demanda com esse erro, a tela mostra o aviso *Triagem não concluída na Voalle* com o motivo, e a conclusão só segue com **Sim, encerrar mesmo assim** (a conclusão é registrada, mas a triagem não chega à Voalle). O servidor exige a mesma confirmação.
- **"Precisa ir para a Voalle"** marcado numa demanda **sem protocolo**: ao salvar, a demanda é **enviada à Voalle na hora**, com os dados desta triagem (tipo pela categoria, prioridade pelo peso e o prazo; seção 7.3). O modal avisa isso embaixo do check. Se o envio falhar, a triagem fica salva, a mensagem mostra o motivo e a integração fica como *Falha no envio*. Sem solicitante, nada é enviado e a mensagem pede para definir o solicitante. Desmarcado, nada vai para a Voalle; o envio continua possível pelo botão.
- O solicitante recebe o e-mail **Triagem feita** com responsável, prazo e link.
- O **peso** só a equipe vê.
- Se a demanda já estiver na Voalle e o **responsável mudar**, ele também é trocado na Voalle (ver 7.3).
- O **último prazo** da triagem é o que vai para a Voalle no envio. A Voalle não permite mudar o prazo depois de aberta: se a triagem mudar o prazo após o envio, o sistema avisa.

### 4.3 Assumir (equipe)
Atalho para o atendente virar o responsável com um clique. Gera o evento "Assumiu a demanda". Se a demanda já estiver na Voalle, quem assumiu passa a ser o **responsável na Voalle**.

### 4.4 Andamento (equipe)
Escolhe o tipo de andamento, escreve uma mensagem ao solicitante e, se quiser, altera o prazo.

- Tipos padrão: *Recebida, Em análise, Em execução, Aguardando solicitante, Encaminhada ao suporte* e **Concluída** (que **encerra** a demanda).
- A mensagem é **obrigatória** em dois casos:
  - **Encaminhada ao suporte** (qualquer tipo com "suporte" no nome): descreva o encaminhamento ao suporte de terceiros;
  - **Concluída** (qualquer tipo que encerra): descreva a **solução**.

  Esses textos entram na descrição enviada à Voalle e, se a demanda já estiver lá, viram **relatos automáticos** (ver 7.3).
- Um tipo marcado como "encerra" fecha a demanda e grava `concluida_em`.
- **Triagem não concluída na Voalle:** se a triagem salva deu erro na Voalle (seção 4.2), o modal *Triagem não concluída na Voalle* mostra o motivo e pede confirmação para encerrar. *Cancelar* não conclui; salve a triagem de novo para tentar outra vez.
- **Concluir só com triagem:** enquanto a triagem não estiver feita (primeira triagem salva, com **categoria** e **prazo**), os tipos que encerram aparecem **desabilitados** no modal, com *"(faça a triagem antes)"* e o aviso com cadeado *"Para concluir, faça a triagem antes"*. O servidor também recusa (*"Faça a triagem antes de concluir…"*), inclusive em *Vincular à Voalle*, e nada vai para a Voalle. Os andamentos que não encerram continuam livres. A regra é a mesma que libera o envio à Voalle (`triagemFeita()` em [src/helpers.js](src/helpers.js)).
- O status define a **coluna do Kanban** (seção 3.3). Ao mudar de status, a posição do card no Kanban é zerada (ele vai para o fim da nova coluna).
- Demanda encerrada não aceita andamento. É preciso reabrir antes.
- Ao usar "Encaminhada ao suporte" numa demanda sem protocolo, o sistema lembra de enviar para a Voalle.
- O solicitante recebe o e-mail **Novo andamento** com status, prazo e link.

#### 4.4.1 Transferência (equipe ou supervisor)
No modal *Novo andamento*, a opção **Transferência (outra equipe ou pessoa)** leva a demanda para **outra equipe** que recebe chamados e/ou para **uma pessoa** que atende na equipe escolhida.

- **Quem pode:** quem atende a demanda, os **supervisores da equipe que a recebeu** e quem acompanha a demanda com a função **Transferir demandas** (para eles, o cartão *Acompanhamento* mostra o botão **Transferir demanda**, que abre o mesmo modal só com essa opção). Demanda encerrada não é transferida (reabra antes).
- **Campos:** **Equipe** (as que recebem chamados; a atual vem marcada com *(atual)*), **Pessoa** (opcional; a lista mostra só quem atende na equipe escolhida; *Ninguém* = a equipe define) e o **motivo** (obrigatório; o solicitante vê). Imagens opcionais. O prazo não muda.
- **Na mesma equipe**, é preciso escolher outra pessoa (vira o novo responsável).
- **Efeitos:** a demanda passa para a equipe nova (some da fila da antiga), o responsável vira a pessoa escolhida (ou fica sem responsável) e sai da ordem do Kanban. Se a **categoria** da triagem for de outra equipe, ela é limpa e a equipe nova **refaz a triagem** (o status não muda).
- Gera o evento público **Transferência** (com de/para e o motivo) e as notificações da seção 5.3. Se a demanda estiver na Voalle, vira o relato **TRANSFERÊNCIA** e, se o responsável mudou, ele passa a ser o responsável lá (seção 7.4).
- Quem transferiu e deixou de ver a demanda (ela saiu das equipes dele) volta para *Demandas da equipe*, com o aviso.
- Código: `transferir()` em [src/routes/demandas.js](src/routes/demandas.js) (`POST /demandas/:id/transferir`, ou `/andamento` com `status_id=transferencia`), `podeTransferir()` em [src/helpers.js](src/helpers.js) e `aposTransferencia()` em [src/services/voalle-fluxo.js](src/services/voalle-fluxo.js).

### 4.5 Reabertura (equipe)
Só para demandas encerradas. Exige o **novo status** (um que não encerre; o padrão é *Em análise*) e o **motivo**. Limpa `concluida_em`, gera o evento **Reabertura** e envia e-mail ao solicitante. A solução anterior deixa de valer: a próxima conclusão é que vai para a descrição da Voalle.

### 4.6 Exclusão e lixeira (função Excluir demandas ou Editar dados das demandas)
Código: [src/services/lixeira.js](src/services/lixeira.js).

**1. Mover para a lixeira.** No detalhe da demanda, quem tem a função *Excluir demandas* (da equipe) ou acompanha a demanda com *Editar dados das demandas* abre o menu **⋯** do cartão *Dados* e escolhe **Excluir demanda**. No modal, informa o **motivo**, digita o **número da demanda** e confirma.
- A demanda **some de todas as telas** (painel, Meus chamados, link direto, imagens, Voalle).
- **Voalle:** se a demanda tem uma solicitação **aberta** na Voalle, o sistema registra lá um relato *"DEMANDA EXCLUÍDA NO MAIS SYSTEM"* com o motivo e muda o status para **8 – Cancelamento** (`VOALLE_STATUS_CANCELAMENTO`, seção 12). O modal avisa antes. A mensagem final diz se a solicitação foi cancelada; o histórico interno guarda o resultado (*Cancelamento na Voalle*). Com `VOALLE_STATUS_CANCELAMENTO=0`, vai só o relato (o status não muda) e a mensagem avisa. Se a Voalle falhar, a demanda vai para a lixeira assim mesmo e a mensagem pede para cancelar por lá. Solicitação já **encerrada** na Voalle, ou demanda sem protocolo: nada é enviado.
- O **histórico e as imagens continuam guardados**.
- O solicitante recebe o e-mail **Demanda excluída** com o motivo.
- As notificações ligadas a ela são apagadas, e o histórico registra a ida para a lixeira (apontamento interno).

**2. Demandas da equipe > Excluídas.** A tela **Excluídas** (menu *Demandas da equipe › Excluídas*) tem duas partes, sempre só da **própria equipe**. Todos da equipe com *Atender demandas* **veem**; só quem tem a função **Excluir demandas** tem os botões de ação:

| Parte | O que mostra | Ações |
|---|---|---|
| **Lixeira** | Demandas excluídas que ainda podem voltar: título, solicitante, protocolo Voalle, motivo, quem excluiu, quando, quantidade de eventos e imagens | **Restaurar**: volta exatamente como estava (histórico, imagens, status, responsável), registra "Demanda restaurada da lixeira" no histórico e avisa o solicitante por e-mail. **Excluir definitivamente** (com confirmação): apaga demanda, histórico, imagens (banco e disco) e notificações; não dá mais para restaurar. |
| **Excluídas definitivamente** | Registro das demandas apagadas de vez: número, título, solicitante, protocolo, motivo, quem excluiu, quando e um resumo | **Remover do histórico** (com confirmação): apaga só o registro. |

- Os logs de chamadas à Voalle são mantidos mesmo depois da exclusão definitiva (sem o vínculo com a demanda).
- **A solicitação na Voalle nunca é apagada**: no máximo, é **cancelada** ao mover para a lixeira (acima). Restaurar a demanda **não reabre** a solicitação cancelada; se a demanda for reaberta depois, o sistema abre um protocolo novo (seção 7.4, *Reabertura*).
- Demandas excluídas **antes da versão 1.9.0** foram apagadas de vez, e só existe o registro delas.

Regras: excluir, restaurar, excluir definitivamente e remover registros são ações do **administrador**, e só nas demandas da **própria equipe**. Atendentes da equipe **consultam** as excluídas. Nenhuma equipe vê as excluídas de outra, e solicitantes não veem. O endereço antigo `/admin/excluidas` redireciona para o painel.

### 4.7 Prazo vencido e avisos de prazo
Uma demanda está **vencida** quando tem prazo, **não está encerrada** e o prazo é anterior a hoje (fuso de São Paulo). Está **perto do vencimento** quando o prazo é hoje ou nos próximos `PRAZO_AVISO_DIAS` dias (padrão **2**).

**Avisos automáticos** (código: [src/services/prazos.js](src/services/prazos.js)): a cada **30 minutos** (e 15 segundos depois de o sistema iniciar) o sistema confere as demandas abertas e envia **notificação no sino + e-mail**:

| Situação | Notificação |
|---|---|
| Prazo daqui a 1 a `PRAZO_AVISO_DIAS` dias | "Prazo de #N vence amanhã (dd/mm/aaaa)" ou "vence em N dias" |
| Prazo hoje | "Prazo de #N vence hoje" |
| Prazo passou (até 7 dias atrás) | "Prazo de #N venceu em dd/mm/aaaa" |

- Quem recebe: o **responsável**; se a demanda não tiver responsável, **todos os membros da equipe** da demanda. O solicitante não recebe.
- Cada aviso sai **uma única vez** por demanda, situação e prazo (tabela `avisos_prazo`). Se o prazo for **alterado**, os avisos valem de novo para o prazo novo.
- Vencidas há mais de 7 dias não geram aviso (evita uma enxurrada de avisos de demandas antigas). Demandas encerradas ou na lixeira são ignoradas.
- Os avisos não entram no histórico da demanda nem na Voalle.

---

## 5. Histórico, imagens e notificações

### 5.1 Histórico, comentários e apontamentos
Toda ação vira um **evento** com autor, data e hora (tabela `eventos`). Eventos internos aparecem com fundo verde-azulado e o selo **Interno** (o solicitante não vê). Veem os eventos internos: a equipe da demanda, os **supervisores dela** (da equipe que recebeu; o supervisor só da equipe de quem pediu não vê) e quem tem *Ver todas as demandas* **com** *Ver e registrar apontamentos internos*.

| Evento | Quando | Visível ao solicitante? |
|---|---|:-:|
| Abertura | Demanda criada (com a equipe) | ✔ |
| Triagem | Triagem salva (responsável, categoria, prazo) | ✔ |
| Assumiu a demanda | Botão Assumir | ✔ |
| Andamento | Novo andamento (pode ter imagens) | ✔ |
| Comentário | Qualquer lado comenta (pode ter imagens) | ✔ |
| Reabertura | Demanda reaberta | ✔ |
| Título/descrição editados | Admin edita o título ou a descrição (só antes da Voalle); o texto guarda o título anterior | ✔ |
| Enviada para a Voalle | Solicitação criada (com protocolo, tipo e prazo) | ✔ |
| **Apontamento interno** | Nota da equipe (pode ter imagens). Fica **só no Mais System**: não vai para a Voalle nem gera e-mail | ✘ |
| **Atualização na Voalle** | Responsável definido ou trocado, relato de suporte ou de solução registrado | ✘ |
| **Falha no envio à Voalle** | Erro na criação ou numa atualização automática | ✘ |
| **Consulta de status na Voalle** | Botão Consultar status | ✘ |

- **Comentários** são vistos pelos dois lados e mandam e-mail para a outra parte.
- **Apontamentos internos** são vistos só pela equipe e não mandam e-mail.

### 5.2 Imagens nos comentários, apontamentos e andamentos
Código: [src/services/anexos.js](src/services/anexos.js), [src/routes/anexos.js](src/routes/anexos.js) e [public/js/anexos.js](public/js/anexos.js).

Envio:
- Os formulários de **Abrir chamado**, **Comentar**, **Apontamento interno** e **Novo andamento** têm o botão **Anexar imagens**. Também dá para **colar um print (Ctrl+V)** direto no texto.
- Até **10 imagens** por envio, nos formatos **JPG, PNG, GIF ou WEBP**, com até **`UPLOAD_MAX_MB`** cada (padrão 8 MB).
- Cada imagem escolhida aparece em uma prévia, **uma abaixo da outra**, com o campo **"Descrição desta imagem"** e o botão **Remover**.
- Descrições:
  - **uma descrição para cada imagem**, no campo de cada prévia;
  - **uma descrição só para todas**, no próprio texto do comentário/apontamento/andamento;
  - ou as duas coisas.
- Comentário e apontamento podem ser **só imagens**, sem texto. No andamento continuam valendo as regras da mensagem (seção 4.4).

Exibição:
- As imagens da **abertura** aparecem no card **Descrição**. As demais, no histórico, junto do evento correspondente.
- As imagens aparecem **uma abaixo da outra**, em tamanho de leitura, com a descrição embaixo de cada uma. Clicar abre a imagem em tamanho real, em nova aba.

Segurança:
- O tipo é conferido pela **assinatura real do arquivo**, não só pela extensão. Um arquivo disfarçado de imagem é recusado.
- Os arquivos são gravados com **nome aleatório** em `UPLOAD_DIR` (no Docker, volume `anexos`). Arquivos recusados ou não usados são apagados.
- Cada imagem só é entregue (`/anexos/:id`) para quem pode ver o evento:
  - o dono da demanda, exceto em apontamentos internos;
  - a equipe da demanda.
- Se o envio falhar (tipo inválido, tamanho, CSRF), **nada** é gravado: nem o evento (nem a demanda, na abertura), nem as imagens. Na abertura, o título e a descrição digitados continuam no formulário, e só as imagens precisam ser anexadas de novo.
- As imagens **não** vão para a Voalle, porque a API não tem envio de anexos para solicitações. Vão só os textos.

### 5.3 Central de notificações
Código: [src/services/notificacoes.js](src/services/notificacoes.js) e [src/routes/notificacoes.js](src/routes/notificacoes.js).

No topo de todas as telas há o **sino** com a **quantidade de notificações não lidas**. O número também aparece no título da aba do navegador. **Notificações novas chegam sem recarregar a página:** a cada 15 s (e ao voltar para a aba) o navegador consulta o servidor (uma consulta por vez; cada notificação vira aviso **uma única vez**, mesmo que chegue em duas respostas); cada notificação nova aparece como um **aviso no canto inferior direito** (título, início do texto e **Abrir**, que leva à demanda e marca como lida; some sozinho em 10 s) e o contador, o título da aba e o menu do sino são atualizados. Nada mais na página muda: o que está sendo digitado continua como está (com o menu do sino aberto, ele é atualizado ao fechar). Ao clicar no sino:
- abre um menu com as notificações não lidas mais recentes, cada uma com o botão **Ir**;
- tem a opção **Marcar todas como lidas** e o link **Ver todas as notificações**.

A tela **Notificações** (`/notificacoes`) tem abas *Todas* e *Não lidas*. Em cada notificação:
- **Ir para a demanda** (botão): abre a demanda e marca a notificação como lida;
- marcar como lida ou não lida;
- **excluir**.

No topo da tela: **Marcar todas como lidas**, **Excluir lidas** e **Excluir todas**. As duas últimas pedem confirmação.

Quem recebe (o **autor da ação nunca é notificado**, e eventos internos só chegam a membros da equipe da demanda):

| Evento | Notificação | Quem recebe |
|---|---|---|
| Nova demanda | "Nova demanda #N: título" | Membros da equipe escolhida |
| Nova demanda encaminhada (campo *Encaminhar para*) | "Demanda #N encaminhada para você: título" | A pessoa escolhida (os outros membros recebem o aviso de nova demanda) |
| Triagem | "Você é o responsável pela demanda #N" | Novo responsável |
| Triagem com prazo novo | "Prazo definido/alterado em #N: data" (ou "Demanda #N triada") | Solicitante e responsável |
| Assumir | "Fulano assumiu a demanda #N" | Solicitante e responsável anterior |
| Andamento | "Novo andamento em #N: status" (ou "Prazo alterado em #N: data") | Solicitante e responsável |
| Comentário da equipe | "Novo comentário de Fulano em #N" | Solicitante e responsável |
| Comentário do solicitante | "Novo comentário de Fulano em #N" | Responsável (ou a equipe, se não houver) |
| Apontamento interno | "Apontamento interno de Fulano em #N" | Membros da equipe |
| Reabertura | "Demanda #N reaberta" | Solicitante e responsável |
| Transferência para uma pessoa | "Demanda #N transferida para você: título" | A pessoa escolhida |
| Transferência para uma equipe (sem pessoa) | "Demanda #N transferida para a equipe X: título" | Quem atende na equipe nova |
| Transferência (aviso aos outros) | "Demanda #N transferida para X" | Solicitante e responsável anterior |
| Título/descrição editados | "Título e descrição alterados em #N" | Solicitante e responsável |
| Envio à Voalle | "Demanda #N registrada na Voalle (protocolo X)" | Solicitante e responsável |
| Falha na Voalle | "Falha na integração com a Voalle em #N" | Responsável (ou a equipe) |
| Alerta do servidor (disco, previsão, memória) | "Disco do servidor em 82%", "... CRÍTICO ...", "... chega a 90% em cerca de N dias", "Memória do servidor em 93%" (seção 3.7); o botão **Abrir** leva à tela *Servidor* | Administradores ativos (sino + e-mail) |
| Organização pessoal (cartão compartilhado) | "Fulano marcou você no cartão: título", "Fulano comentou/concluiu/reabriu...", "Entrega hoje: título" (seção 3.5) | Quem foi marcado; nos comentários e conclusões, também o dono |
| Agenda (convite, mudança, retirada, cancelamento, saída) | "Fulano convidou você: título", "Compromisso alterado: título"... O botão **Abrir** leva ao compromisso (seção 3.11) | Convidados; na saída, quem criou |
| Prazo perto do vencimento, hoje ou vencido | "Prazo de #N vence amanhã / vence hoje / venceu em..." (seção 4.7) | Responsável (ou a equipe) |

O texto da notificação traz o início da mensagem e quantas imagens foram anexadas. As notificações são geradas automaticamente por `registrarEvento()`, na mesma transação do evento; os avisos de prazo são gerados pela verificação periódica (seção 4.7).

---

## 6. E-mails automáticos

| Evento | Quem recebe | Conteúdo |
|---|---|---|
| Nova demanda | **Membros ativos da equipe escolhida** | Equipe, solicitante e a equipe dele, título, descrição |
| Triagem feita | Solicitante | Responsável, prazo, status |
| Novo andamento / reabertura / conclusão | Solicitante | Status, prazo, responsável, mensagem |
| Novo comentário da equipe | Solicitante | Autor e comentário |
| Novo comentário do solicitante | Responsável (ou a equipe da demanda, se não houver) | Autor e comentário |
| Solicitação criada na Voalle | Solicitante | **Número do protocolo**, status, prazo |
| Prazo perto do vencimento, hoje ou vencido (seção 4.7) | Responsável (ou a equipe da demanda, se não houver) | Demanda, prazo, responsável, status |
| Demanda excluída | Solicitante | Demanda, equipe, quem excluiu, motivo, protocolo Voalle (o botão leva a *Meus chamados*) |
| Pedido de cadastro (tela *Cadastrar*) | Usuários ativos com a função *Usuários* | Nome, e-mail, perfil e equipe pedidos (sem CPF); botão *Analisar o pedido* |
| Cadastro aprovado | Quem pediu | Perfil e equipe definidos pelo administrador; botão *Entrar no Mais System* |
| Cadastro recusado | Quem pediu | Motivo (se informado) |

- Todos os e-mails levam o botão **Abrir a demanda**, com o link direto (`APP_URL/demandas/:id`).
- O assunto sempre começa com `[Demanda #N]` (nos e-mails de cadastro, com `[Mais System]`, e o botão leva à tela de análise ou ao login).
- Sem `SMTP_HOST` no `.env`, os e-mails **não são enviados**: aparecem apenas no console como `[e-mail simulado]`. Isso é útil para testes.
- Uma falha no envio de e-mail é registrada no console e **não** impede a ação do usuário.

Código: [src/services/email.js](src/services/email.js).

---

## 7. Integração com a Voalle

Código:
- [src/services/voalle.js](src/services/voalle.js): chamadas à API;
- [src/services/voalle-fluxo.js](src/services/voalle-fluxo.js): regras de CPF, descrição, responsável e relatos;
- [src/routes/voalle.js](src/routes/voalle.js): telas.

A integração usa a API oficial **"API's para Terceiros – ERPVoalle"** e abre na Voalle uma **solicitação Interna** (`opendetailedsolicitation`, `matrixType = 2`). Está configurada contra o ERP `erp.fortelmaisinternet.com.br`. **As duas equipes** (Sistemas e Marketing) podem usar. A abertura pode ser:
- **automática**, para **toda** demanda, assim que é aberta (seção 7.2);
- **pela triagem**: o check *Precisa ir para a Voalle* da triagem envia na hora quem ainda não tem protocolo (seção 4.2);
- **manual**, pelo botão *Enviar para a Voalle* (seção 7.3), liberado só depois da triagem. É a forma usada nas demandas que ficaram só no sistema ou quando a abertura automática falhou.

### 7.1 Endpoints usados

| Operação | Método e caminho | Função |
|---|---|---|
| Token (OAuth `client_credentials`, scope `syngw`, com `syndata`) | `POST :45700/connect/token` | `obterToken()` |
| Tipos de solicitação (só os **internos e ativos**) | `GET :45715/.../incidenttypespaged` | `listarTiposSolicitacao()` |
| SLAs | `GET .../servicelevelagreementpaged` | `listarSlas()` |
| Locais de atendimento | `GET .../companiesplacespaged` | `listarLocais()` |
| Pessoa por CPF/CNPJ | `GET .../people/txid/{cpfCnpj}?includeNonClients=true` | `buscarPessoaPorDocumento()` |
| **Abrir solicitação interna** | `POST .../opendetailedsolicitation` | `criarSolicitacao()` |
| Situação da solicitação (equipe, responsável, status) | `POST .../projects/getsolicitationdata?assignmentId=` ou `?protocol=` | `consultarSolicitacao()` |
| **Definir o responsável** (encaminha para a mesma equipe com o novo responsável) | `POST .../projects/solicitation/forward` | `definirResponsavel()` |
| **Adicionar relato** (e encerrar, com status 4) | `POST .../projects/createsolicitationreport` | `adicionarRelato()` |
| **Abertura simplificada** (só descrição e solicitante) | `POST .../opensolicitation` | `abrirSimplificada()` |
| **Aplicar matriz** (tipo, SLA, prazo e GUT) | `POST .../solicitationmaintenance` | `manutencao()` |

Base: `VOALLE_BASE_URL` = `https://<erp>:45715/external/integrations/thirdparty`.

Regras da API que o sistema já trata:
- Erros de negócio voltam com **HTTP 200** e `success: false`, e a mensagem da Voalle é mostrada ao atendente.
- As listas são paginadas em **no máximo 100 registros por página**.

### 7.2 Abertura automática (toda demanda)
Assim que alguém abre uma demanda, de qualquer equipe, o sistema:
1. busca o **solicitante pelo CPF** na Voalle;
2. abre a solicitação de um destes dois jeitos:
   - **equipe com tipo e SLA definidos** (*Administração > Equipes*): pela **"Nova Solicitação Interna – Detalhada"**, com o **título da demanda** no cabeçalho do protocolo (`Protocolo N - <título> - <solicitante>`). O SLA não pode ser Manual;
   - **equipe sem tipo/SLA**: pela **"Nova Solicitação – Simplificado"**. Essa abertura **não tem campo de título**, então a Voalle mostra o **nome do tipo** no cabeçalho (ex.: "Demandas Gerais"); o título vai na descrição.

   Na abertura simplificada, (`POST .../opensolicitation`), **só com a descrição e o solicitante**: o título (`Título: ...`) e o texto da demanda vão na descrição. **Sem tipo, SLA ou equipe**: o tipo e o local padrão vêm do parâmetro do ERP *Suíte > Configurações > Parâmetros > Service Desk > "Abre Solicitação – Via API"*;
3. busca o `assignmentId` da solicitação (`getsolicitationdata`), necessário para o responsável e os relatos;
4. grava o protocolo, registra *"Solicitação aberta automaticamente na Voalle"* no histórico e manda o e-mail com o protocolo ao solicitante. A mensagem na tela já mostra o protocolo.

**O parâmetro do ERP precisa usar um tipo INTERNO.** Com um tipo externo, a Voalle recusa com *"Necessário informar um contrato ou etiqueta de serviço para abrir uma solicitação do tipo Externa"*. Sem o parâmetro, ela responde *"Parâmetros não configurados para abertura de solicitação."*, e o sistema registra a falha explicando o que configurar.

Se algo falhar (CPF sem cadastro na Voalle, Voalle fora do ar etc.), a demanda é criada assim mesmo, a integração fica como *Falha no envio*, o motivo vai para o histórico interno, e a equipe envia depois pelo botão *Enviar para a Voalle*.

**Quando a demanda NÃO abre sozinha** (fica **só no sistema**, com o selo *Só no sistema*):
- **Equipe de quem pede sem abertura automática:** em *Administração > Equipes*, o admin pode desmarcar **Abertura automática na Voalle** de uma equipe (era a regra do antigo setor; na atualização, as equipes vindas de setores desmarcados ficaram desmarcadas). Vale a **equipe de quem pede**: no pedido normal, a equipe principal do solicitante; no atendimento registrado pelo atendente, a equipe do solicitante informada. A demanda é criada normalmente, mas não chama a Voalle. O histórico ganha um evento **interno** explicando o motivo, e o atendente que registrou é avisado na mensagem. O solicitante não vê nada sobre a Voalle. Para levar à Voalle, a equipe usa **Enviar para a Voalle** (seção 7.3) ou **Vincular à Voalle** ao concluir. Reabrir também não envia sozinho. A regra vale para as demandas abertas **depois** da mudança: as que já existem continuam como estão;
- **atendimento com "Enviar para a Voalle" desmarcado** ou **sem solicitante** (seção 4.1);
- **desligada para todos:** `VOALLE_ABERTURA_AUTOMATICA=false` no `.env` (nesse caso as demandas ficam *Aguardando envio* / sem protocolo, e a equipe envia pelo botão).

Nesses casos, ao concluir sem protocolo, o sistema pergunta se deseja integrar (seção 4.1).

Detalhe técnico: a abertura simplificada responde `success: true` **mesmo em erro**, e o resultado real vem em `response.status` (`OK`/`ERROR`). O sistema confere esse campo e registra o erro no log.

A partir daí, tudo segue a seção 7.4.

### 7.3 Envio pela triagem (botão "Enviar para a Voalle" e check da triagem)
**Para que serve:** criar a solicitação na Voalle para uma demanda que ainda não tem protocolo. **Não há formulário**: tudo o que a Voalle precisa já foi decidido na **triagem** (categoria, peso, prazo, responsável). Por isso o envio **só é liberado depois da triagem**. Normalmente a abertura é automática (seção 7.2); este envio é usado quando:
- a abertura automática **falhou** (o botão vira *Tentar enviar à Voalle de novo*);
- a demanda está **só no sistema** (equipe de quem pede sem abertura automática, atendimento com *Enviar para a Voalle* desmarcado) e você quer levá-la para a Voalle antes de concluir;
- a abertura automática está desligada (`VOALLE_ABERTURA_AUTOMATICA=false`).

**Duas formas de enviar** (as duas fazem o mesmo, em [src/services/voalle-fluxo.js](src/services/voalle-fluxo.js) → `enviarPelaTriagem()`):
1. **Na triagem:** marcar **Precisa ir para a Voalle** e salvar. Sem protocolo, envia na hora.
2. **Botão Enviar para a Voalle** (cartão *Ações*): pede confirmação e envia. Antes da triagem, o botão fica **desabilitado**, com o motivo embaixo; o servidor também recusa.

**Bloqueios** (botão desabilitado e envio recusado): sem **triagem** (precisa de `triada_em`, categoria e prazo) ou **sem solicitante**. A Voalle também exige que o solicitante tenha **CPF** no cadastro e exista lá (senão, *Falha no envio* com o motivo).

**Duplica a demanda?** **Não no sistema:** a demanda continua sendo uma só; o envio só grava nela o **protocolo** da Voalle e registra o evento *Enviada para a Voalle* no histórico. **Na Voalle**, cada envio cria **uma** solicitação. Por isso:
- sem protocolo, o botão fica no cartão *Ações* (**Enviar para a Voalle**);
- com protocolo, o envio só existe como **Reenviar para a Voalle (novo protocolo)**, no menu ⋯, com uma confirmação que avisa que será criado um protocolo **novo**. O reenvio **cria uma segunda solicitação** na Voalle: a demanda passa a apontar para o protocolo novo, o histórico guarda o anterior (*reenvio; protocolo anterior N*), e **a solicitação antiga continua aberta na Voalle** até alguém encerrá-la lá. Use só quando a primeira foi criada errada (tipo ou equipe errados, por exemplo).
- Dois envios ao mesmo tempo para a mesma demanda são bloqueados.

**Consultar status na Voalle** (com protocolo) só **lê** a solicitação: mostra status, progresso, equipe e responsável, e registra a consulta como evento interno. Não cria nem altera nada.

| O quê | De onde vem | Enviado como |
|---|---|---|
| **Solicitante** | CPF do solicitante da demanda, buscado na Voalle (pessoa de fora: CPF de quem registrou; **sem solicitante**: o envio é bloqueado até definir) | `personId` |
| **Tipo de solicitação** | **Da triagem:** o **código do tipo** (`voalle_tipo_codigo`) do nível de categoria mais específico que tiver (*item > subcategoria > categoria*, em *Administração > Categorias*). Sem código: o **tipo da equipe** (*Administração > Equipes*) e, por fim, `VOALLE_TIPO_PADRAO`. Código que não existe na Voalle: *Falha no envio* com o motivo | `incidentTypeId` |
| **Prioridade** | **Do peso da triagem:** 1–2 Normal (0), 3 Média (1), 4–5 Alta (2) | `assignment.priority` |
| **Prazo (SLA)** | **Da triagem:** SLA `VOALLE_SLA_PADRAO` (99 = Manual) com o **prazo da última triagem** (18h) | `serviceLevelAgreementId` + `assignment.finalDate` |
| **Responsável** | Responsável da triagem (ou quem assumiu), pelo CPF. Sem responsável, a solicitação abre sem e recebe um quando alguém assumir | `responsibleId`, via encaminhamento logo após a abertura |
| **Matriz** | Se a categoria tiver **código de matriz**, a matriz é aplicada logo depois (a Voalle recalcula tipo, SLA/prazo e GUT), como na triagem de uma demanda já enviada | "Realiza manutenção" |
| **Descrição** | Demanda do solicitante, encaminhamentos ao suporte de terceiros e **solução** (se já concluída) | `assignment.description` |
| Título | Título da demanda | `assignment.title` |
| Local de atendimento | Local da equipe (*Administração > Equipes*) ou `VOALLE_LOCAL_PADRAO` | `assignment.companyPlaceId` |

Fixos: `incidentStatusId = 1` (Abertura), `matrixType = 2` (Interna) e `report: {}` (a Voalle não aceita relato na abertura).

Formato da descrição:
```
Demanda #12 – Mais System (equipe Sistemas (T.I))
Solicitante: Bruna – Comercial
Título: Ajuste no ERP

DEMANDA DO SOLICITANTE:
<texto que o solicitante escreveu>

ENCAMINHADO AO SUPORTE DE TERCEIROS (05/12/2026 10:30 – Jeff):
<mensagem do andamento "Encaminhada ao suporte">

SOLUÇÃO (06/12/2026 15:10 – Jeff):
<mensagem do andamento "Concluída">
```

Depois do envio:
1. A Voalle devolve **protocolo** e **assignmentId**. O sistema:
   - grava os dois na demanda (integração *Enviada*);
   - registra no histórico *Enviada para a Voalle* com tipo, prioridade e prazo;
   - define o **responsável** (encaminhamento para a mesma equipe, motivo `VOALLE_MOTIVO_ENCAMINHAMENTO`, status `VOALLE_STATUS_ENCAMINHAMENTO`);
   - aplica a matriz da categoria, se houver;
   - envia o e-mail com o protocolo ao solicitante.
2. O ID Voalle de cada pessoa fica guardado no cadastro do usuário, para não buscar de novo. Se o CPF for alterado, ele é buscado outra vez.
3. **Em caso de erro**, a mensagem da Voalle aparece na tela, a demanda fica com **Falha no envio** (evento interno com o motivo) e dá para tentar de novo pelo botão. Se só o responsável ou a matriz falharem, a solicitação continua criada, e o aviso aparece na tela e no histórico.

### 7.4 Atualizações automáticas depois da abertura
Com a demanda já na Voalle, aberta automaticamente ou manualmente, o sistema mantém a solicitação atualizada sozinho:

| Ação no sistema | O que acontece na Voalle |
|---|---|
| Alguém **assume** a demanda, ou a triagem troca o responsável | O novo responsável (pelo CPF) passa a ser o **responsável** da solicitação |
| **Triagem** | Se a categoria tiver **código de matriz da Voalle** (*Administração > Categorias*), o sistema aplica a matriz pela **"Realiza manutenção em solicitação"** (`solicitationmaintenance`), e a Voalle recalcula **tipo, SLA, prazo e GUT**. Vale a matriz do **nível mais específico** que tiver código: **item**, depois **subcategoria**, depois **categoria**. O relato da manutenção leva responsável, categoria completa, peso e prazo digitado. A matriz só é reaplicada quando muda. Sem matriz em nenhum nível, vai um **relato** "TRIAGEM" com essas informações |
| **Comentário** (de qualquer lado) | **Relato** "COMENTÁRIO" com o texto (e a quantidade de imagens) |
| **Andamento** comum | **Relato** "ANDAMENTO – status" com a mensagem e, se mudou, o novo prazo |
| Andamento **Encaminhada ao suporte** | **Relato** "ENCAMINHADO AO SUPORTE DE TERCEIROS", mostrando que passou por suporte de terceiros |
| Andamento **Concluída** | **Encerra a solicitação na Voalle**: relato "DEMANDA CONCLUÍDA – SOLUÇÃO" com a mensagem de como foi resolvido + **status 4 (Encerramento)**, com progresso 100% e data de conclusão. Configurável em `VOALLE_STATUS_CONCLUSAO` (4 padrão; 3 = Fechamento; 0 = só o relato) |
| **Exclusão** (lixeira, admin) | Solicitação ainda aberta: relato "DEMANDA EXCLUÍDA NO MAIS SYSTEM" com o motivo + status **8 – Cancelamento** (`VOALLE_STATUS_CANCELAMENTO`; `0` = só o relato). Detalhes na seção 4.6 |
| **Transferência** (seção 4.4.1) | **Relato** "TRANSFERÊNCIA" com de/para e o motivo; se o responsável mudou, a pessoa nova passa a ser o **responsável** da solicitação |
| **Reabertura** | Se a solicitação **já foi encerrada** na Voalle (a API não reabre), o sistema **abre um novo protocolo**, com a referência ao anterior e o motivo, e coloca nele o responsável atual. Se ainda estava aberta, vai um relato "DEMANDA REABERTA – status" |

- Os relatos são **assinados por quem fez a ação**, pelo CPF (`actAsPersonId`). Se essa pessoa não tiver usuário de sistema na Voalle (comum para solicitantes), a API recusa a assinatura, e o relato sai pelo usuário integrador, com o nome do autor no texto.
- Os relatos são internos (`privateReport`) e não notificam ninguém (`notificationTarget = 0`). As imagens não vão; o relato informa quantas foram anexadas.
- **Prazo:** não existe na API um campo para mudar a data final. O prazo na Voalle vem do SLA da **matriz** aplicada na triagem, e a data digitada na triagem vai no relato.
- **Apontamentos internos** vão como relato **privado**. O endpoint "Adiciona Apontamento" (`solicitationnewnote`) não é usado porque ele publica o texto para o cliente.
- No histórico interno ficam registrados só os relatos importantes: troca de responsável, suporte de terceiros e solução. Os demais ficam no log da Voalle (`voalle_logs`).
- Se uma atualização falhar, a ação no sistema **continua valendo**. O aviso aparece na tela e fica no histórico como *Falha no envio à Voalle*, e dá para corrigir direto na Voalle.
- **Limites da API:** não há como definir a data final diretamente, nem reabrir uma solicitação encerrada (por isso a reabertura gera um novo protocolo). A API também não lista as matrizes de categorização: os códigos precisam ser copiados do ERP.

### 7.5 Proteções
- **Duplicidade:** se a demanda já tem protocolo, um novo envio é **bloqueado**, a menos que o atendente use *Reenviar para a Voalle (novo protocolo)* e confirme. Dois envios simultâneos da mesma demanda também são bloqueados.
- **Permissão:** só a equipe destino da demanda envia e consulta. O solicitante só vê o número do protocolo.
- **Limite de uso:** listas (tipos, SLAs, locais) em cache de **10 minutos** (um tipo criado agora na Voalle pode levar até 10 minutos para ser reconhecido no envio). Nenhuma consulta periódica automática.
- **Token:** guardado em memória até 60 s antes de expirar (validade de 3600 s). Se a Voalle responder 401, o token é renovado e a chamada é repetida **uma** vez.
- **Log:** toda chamada vai para `voalle_logs`: data, quem enviou, demanda, operação, URL, o que foi enviado, resposta, HTTP, sucesso/erro. Campos com *senha, password, secret, token, authorization, syndata* são gravados como `***`, e listas grandes são resumidas. Para consultar, use a tabela `voalle_logs` no banco (filtrando por `demanda_id`).
- **Timeout:** 20 s por chamada (`VOALLE_TIMEOUT_MS`).

### 7.6 Requisitos no ERP Voalle
Se a Voalle recusar com uma destas mensagens, o ajuste é no ERP ou no cadastro, não no código:

| Mensagem | O que verificar |
|---|---|
| *O CPF ... não foi encontrado na Voalle* | Corrija o CPF em *Administração > Usuários*, ou cadastre a pessoa na Voalle. |
| *Solicitante inválido para esta solicitação.* | No tipo de solicitação, ative **"Força Solicitante Interno"** (*Serviço / Cadastros / Solicitações – Tipos → Parâmetros → aba Abertura de Solicitação*) e confira se a pessoa é colaborador. |
| *Usuário não pode atender este tipo de solicitação* | O **usuário integrador** precisa fazer parte da equipe de destino do tipo. |
| *Responsável não encontrado* / *ACT_AS_UNRESOLVED* | A pessoa do responsável precisa ter **usuário de sistema ativo** vinculado na Voalle. |
| *Não é possível abrir solicitação que necessite de checklist inicial* | O tipo exige checklist inicial. Escolha outro tipo. |
| *Não foi informado Site / Ponto de Acesso...* | O tipo exige site ou ponto de acesso. Ainda não é suportado. Escolha outro tipo. |

Para **desativar** a integração, deixe `VOALLE_BASE_URL` vazio. O bloco Voalle mostra então "Integração não configurada".

---

## 8. Cadastros

Telas de cadastro do menu **Administração**, em `/admin/...`. Cada tela exige a sua função (seção 2.2). Os cadastros valem para **todas** as equipes, mas cada um só vê as demandas da própria.

- **Usuários** (função *Usuários*): lista enxuta com **nome, e-mail e equipe principal** (com *+N* quando a pessoa está em outras equipes; mais os selos *Inativo*, *Sem CPF* e *Sem perfil*) e o total de usuários.
  - **Busca e filtros** (acima da tabela, somados): busca por nome, e-mail ou CPF (com ou sem pontuação, sem diferenciar acentos), **Perfil de acesso**, **Equipe** (qualquer uma das equipes da pessoa, ou *Sem equipe*) e **Situação** (*Ativos*, *Inativos*, *Sem CPF*). O filtro de equipe mostra só as equipes que têm usuários. Com filtro, o total vira "N de M" e aparece **Limpar filtros**.
  - **Olho** (em cada linha): abre um **painel lateral** só de leitura com e-mail, CPF, **ID da pessoa na Voalle** (ou se ainda não foi buscada), equipe principal, todas as equipes, as equipes que **supervisiona**, perfil de acesso, data de cadastro e as **funções** do perfil, por área. O botão **Editar** do painel fecha o painel e abre o modal de edição.
  - **Novo usuário** (botão no topo da tela) e o **lápis** de cada linha abrem um **modal** com as áreas:
  - **Dados:** nome, e-mail, **CPF** (obrigatório e único, com validação dos dígitos; identifica a pessoa na Voalle). Na edição, um quadro mostra a **pessoa na Voalle** (`Pessoa #ID`, encontrada pelo CPF) ou avisa que ainda não foi buscada;
  - **Acesso:** **perfil de acesso** (com o resumo das funções do perfil escolhido), **Equipe principal** (obrigatória para todos; é a que vai nos chamados que a pessoa abre) e **Também faz parte de** (opcional, várias), as duas pelo **seletor** (lupa; seção 3.1): a principal não aparece entre as outras, e as equipes que recebem chamados têm o ícone de caixa de entrada, e **Ativo**. Perfil com *Atender demandas* precisa de ao menos uma equipe que **recebe chamados**. Trocar o perfil não tira a pessoa das equipes;
  - **Senha:** senha inicial (obrigatória no novo) ou nova senha (vazio = manter);
  - **Remover:** move o usuário para a lixeira de usuários (não aparece na própria conta).
- **Cadastros pendentes** (função *Usuários*; `/admin/usuarios/cadastros`, no 2º nível de *Usuários*): pedidos feitos na tela pública **Cadastrar**. Na tela *Usuários* aparece um aviso quando há pedidos aguardando.
  - **Analisar** abre um modal com os dados que a pessoa escolheu (nome, e-mail, CPF, perfil de acesso, equipe; a equipe pedida vem como principal, e dá para marcar outras). O administrador **muda o que precisar** e clica em **Aprovar e criar usuário**: o usuário é criado ativo, com a **senha que a pessoa definiu** no pedido, e ela recebe um e-mail. As validações são as mesmas do *Novo usuário* (CPF, perfil, equipe principal obrigatória, equipe que recebe chamados para quem atende).
  - **Recusar o pedido** (no mesmo modal): motivo opcional, que vai no e-mail para a pessoa.
  - **Últimas decisões:** as 30 últimas aprovações/recusas, com quem decidiu, quando e o motivo.
  - O hash da senha fica guardado só enquanto o pedido está pendente; ao aprovar ou recusar, ele é apagado do pedido. Depois da decisão, a mesma pessoa pode pedir de novo.

  As funções **não** são marcadas por pessoa: vêm do perfil. Para liberar ou tirar uma função de alguém, troque o perfil dele ou edite o perfil (em *Perfis de acesso*). Campo obrigatório vazio em outra área abre a área dele. O CPF é formatado enquanto se digita (000.000.000-00). Se houver usuários ativos **sem CPF**, um aviso no topo lista quem são. Se algum dado não passar na validação (CPF inválido, e-mail ou CPF já cadastrados, equipe faltando, senha curta), nada é gravado e a mensagem aparece no modal, **sem apagar o que foi digitado**. *Cancelar* (ou Esc) descarta o que não foi salvo. O envio é feito por `fetch` (`data-envio-fetch` em [public/js/app.js](public/js/app.js); o servidor responde JSON quando recebe o cabeçalho `x-resposta: json`). Modais, painel lateral e filtros: [public/js/cadastros.js](public/js/cadastros.js) e [views/admin/_usuario-gaveta.ejs](views/admin/_usuario-gaveta.ejs).

  **Excluir usuário** (área *Remover* do modal, menos na própria conta, com confirmação): o usuário vai para a **Lixeira de usuários**, tela própria no menu *Administração › Usuários › Lixeira de usuários* (`/admin/usuarios/lixeira`; mesma função *Usuários*).
  - perde o acesso na hora (a sessão aberta cai na próxima ação) e some de todas as listas;
  - o **e-mail e o CPF ficam livres** para outro cadastro, e uma cópia fica guardada para a restauração;
  - as demandas em que ele era o **responsável** voltam para *Sem atendente*, com um apontamento interno registrando isso;
  - as demandas que ele abriu continuam existindo para a equipe, e as notificações dele são apagadas.

  Na tela **Lixeira de usuários**:
  - **Restaurar** devolve o acesso com o mesmo e-mail, CPF, senha, perfil de acesso e equipe. Se o e-mail ou o CPF tiver sido usado por outra pessoa nesse meio-tempo, o sistema avisa e não restaura. As demandas que voltaram para *Sem atendente* não voltam sozinhas para ele.
  - **Excluir do histórico** apaga de vez. Sem nenhum registro (nunca abriu demanda, não aparece no histórico nem nos logs da Voalle), o cadastro é removido por completo. Com histórico, só o **nome** fica, como "Fulano (excluído)", para o histórico das demandas continuar legível.

  Na mesma tela, abaixo, **Usuários excluídos definitivamente** lista quem foi excluído do histórico, de qual modo, por quem e quando, com **Remover do histórico** em cada registro. Usuários excluídos antes da versão 1.10.0 já estão nessa lista, porque os dados deles foram apagados naquela época.

  É aqui que se define quem atende o Marketing: um perfil com *Atender demandas* (ex.: *Atendente*) e a equipe *Marketing* (principal ou em *Também faz parte de*). Desative em vez de excluir. Ninguém desativa a própria conta nem a troca para um perfil sem a função *Usuários*, e precisa sobrar pelo menos um usuário ativo com *Usuários* e *Perfis de acesso*.
- **Perfis de acesso** (função *Perfis de acesso*): um cartão por perfil, com a descrição, quantos usuários estão nele (e os nomes) e as funções por área. **Novo perfil** e o ícone **Editar** abrem o modal com nome, descrição e as funções agrupadas por área (*Atendimento*, *Ferramentas*, *Administração*), cada uma com a explicação. A caixa da área marca ou desmarca todas as funções dela. Funções que dependem de outra (*Dashboards*, *Editar título e descrição*, *Excluir demandas* precisam de *Atender demandas*; *Ver e registrar apontamentos internos* e *Dashboards de todas as equipes* precisam de *Ver todas as demandas*) só ficam disponíveis com ela. Salvar vale na hora para todos os usuários do perfil (as equipes deles não mudam: sem *Atender demandas*, só deixam de atender). A supervisão **não** fica no perfil: é escolhida em cada equipe. No seu próprio perfil, *Perfis de acesso* fica travada. **Excluir perfil** só aparece em perfil sem usuários (contando os da lixeira de usuários). Código: [src/services/perfis.js](src/services/perfis.js) e [views/admin/perfis.ejs](views/admin/perfis.ejs).
- **Equipes** (função *Equipes*): tabela com **Pesquisar** (equipe ou supervisor) e, por equipe, os **supervisores**, quantos **integrantes** ativos tem (e quantos atendem), se **recebe chamados**, a regra da Voalle para os chamados dos integrantes (*Automática* ou *Só no sistema*) e se está **ativa** (situação sempre com ícone e texto). Ações da linha: **Integrantes**, **Voalle** e **Editar**, que abrem o modal da equipe direto na etapa certa. **Nova equipe** abre o mesmo modal vazio. O modal tem **etapas à esquerda** (Detalhes, Integrantes, Voalle) e um único **Salvar** grava tudo (Cancelar descarta o que mudou em todas as etapas):
  - **1. Detalhes:** **Nome** (único); **Supervisores** (campo com a lupa, que abre o seletor e permite marcar **vários**; os escolhidos aparecem como etiquetas com o X para tirar; uma pessoa pode supervisionar várias equipes, seção 2.1; o supervisor **entra nos integrantes** sozinho); **Recebe chamados** (marcado por padrão: aparece em *Abrir chamado* e tem fila; desmarcado, é só a equipe das pessoas, como Comercial e Financeiro); **Abertura automática na Voalle** (marcado por padrão: os chamados abertos pelos **integrantes** desta equipe abrem o protocolo sozinhos; desmarcado, ficam só no sistema, seção 7.2; na *Nova demanda* (atendimento), essas equipes aparecem como *(sem abertura automática na Voalle)* e desmarcam e travam o *Enviar para a Voalle*, com um aviso) e **Ativa** (só na edição);
  - **2. Integrantes:** tabela com nome, e-mail e perfil de quem faz parte (selos *Principal*, quando esta é a equipe principal da pessoa, *Supervisor* e *Inativo*), com pesquisa. Os **supervisores** já aparecem aqui (ao escolher um supervisor em *Detalhes*, a linha dele entra na hora) e não têm o botão de tirar: para tirá-los, tire primeiro da supervisão. **Adicionar integrantes** abre o seletor (vários, sem quem já está); o ícone da linha tira a pessoa. Ao salvar: quem entra e não tinha equipe principal fica com esta; quem sai e tinha esta como principal passa para outra equipe dela (de preferência uma que recebe chamados). Não sai quem ficaria **sem nenhuma equipe**, nem quem **atende** e ficaria sem equipe que recebe chamados, e o admin não se tira de uma equipe em que atende (aviso no modal, sem perder o que foi feito). As equipes da pessoa também podem ser trocadas em *Usuários*;
  - **3. Voalle** (opcional; só vale para equipes que recebem chamados): **tipo de solicitação**, **SLA** e **local de atendimento**. Com tipo e SLA, o protocolo abre pela abertura detalhada **com o título da demanda**; sem eles, abre pela simplificada, e a Voalle mostra o nome do tipo no lugar do título (seção 7.2). Tipo e SLA vão juntos, e o SLA não pode ser Manual; a Voalle só é consultada para validar quando eles mudam. Sem a integração configurada, a etapa só avisa.

  O admin não pode desativar nem tirar *Recebe chamados* de uma equipe em que ele atende.
- **Setores:** não existem mais (1.55.0). O endereço antigo `/admin/setores` leva para *Equipes*.
- **Categorias:** até **3 níveis**: **categoria** principal (de **uma equipe** ou **de todas**), **subcategoria** e **item**. Subcategorias e itens herdam a equipe da categoria principal. Para criar, escolha em "Subcategoria de: ..." ou "Item de: Categoria › Subcategoria"; não existe 4º nível. Dá para renomear, trocar a equipe da principal (os filhos acompanham) e ativar/desativar. Itens inativos somem da triagem. Cada nível pode ter o **código da matriz da Voalle** e, opcionalmente, o **código do tipo de solicitação**, aplicados na triagem (seção 7.4). Os códigos vêm do ERP, porque a API não lista as matrizes.
- **Tipos de andamento:** nome, ordem de exibição, **etapa no Kanban** (*Não iniciadas* ou *Em andamento*), **encerra a demanda** (sim/não) e ativo. Tipos que encerram vão sempre para *Finalizadas*. São comuns a todas as equipes.

### Cadastros iniciais
- **Equipes** (criadas pelo esquema): Sistemas (T.I) e Marketing, as duas recebendo chamados. As outras (as que recebem chamados e as das pessoas, como Comercial e Financeiro) são criadas em *Administração > Equipes*. O administrador inicial fica na equipe Sistemas (T.I).
- **Tipos de andamento:** Recebida (1, Kanban: Não iniciadas), Em análise (2), Em execução (3), Aguardando solicitante (4), Encaminhada ao suporte (5) (estes no Kanban: Em andamento), Concluída (6, encerra; Kanban: Finalizadas).
- **Categorias da equipe Sistemas (T.I)** (sem Câmeras), cadastradas automaticamente em [scripts/db-seed.js](scripts/db-seed.js): **8 categorias, 46 subcategorias e 9 itens**:
  - **Chips:** Problema na portabilidade, Erro na ativação, Configuração de APN, Dados móveis não funcionam, Problema com SMS, Problema com ligações, Outro problema.
  - **Watch TV:** Problema de acesso, Recuperação de acesso, Travamento na reprodução, Outro problema.
  - **Native:** Ramal não funciona, Problema no áudio, Problema nas ligações, Configurar novo ramal, Alterar responsável pelo ramal, Alterar configuração de ramal, Outra solicitação ou problema.
  - **Voalle:** Produtos e Serviços, Contratos, Solicitações / Ordens de Serviço, Faturamento, Cadastros, Parametrização de Rotinas, Verificação de Informações, Liberação de Rotina, Remoção de Acesso, Redefinição de Senha, Changelog, Verificação App Cliente e **Problemas na Voalle**, com os itens: Sistema lento ou instável, Sistema indisponível, Problema para acessar o sistema, Erro em Produtos e Serviços, Erro em Contratos, Erro em Solicitações / Ordens de Serviço, Erro no Faturamento, Erro em Cadastros, Erro em Outra Rotina.
  - **Power BI:** Ajustes, Criação.
  - **Relatórios:** Extração de Dados / Planilha, Consulta de Informações / Valores, Ajustes em Relatório, Correção de Dados.
  - **Verificação Técnica:** TV, Totem, LEDs, PC, Periféricos, Impressora.
  - **Sistemas Internos:** Implementação, Ajustes, Problemas.

  O script só **insere o que falta**: o que for renomeado, desativado, excluído ou ganhar matriz em *Administração > Categorias* não é desfeito.

  **Excluir categoria:** cada linha do cadastro tem o botão de lixeira (ao lado de *Salvar*), só para o administrador. A confirmação diz o que vai junto: excluir uma categoria leva as **subcategorias e itens** dela; excluir uma subcategoria leva os itens. A categoria **não é apagada do banco**: fica marcada (`categorias.excluida_em`, e inativa) e some do cadastro, da triagem e da planilha de matrizes. As demandas que já a usaram (inclusive na lixeira) continuam mostrando o nome no histórico, e a carga inicial não a recria. O nome fica livre para cadastrar uma categoria nova. Não há como restaurar pela tela: para só esconder da triagem, desmarque **Ativo**.

  **Planilha de matrizes da Voalle.** A API da Voalle não lista as matrizes de categorização, então os códigos precisam ser copiados do ERP. O roteiro do que criar na Voalle (61 categorias, sendo 2 compartilhadas: *Outro problema* e *Ajustes*; 54 matrizes essenciais e 9 de reserva), com códigos sugeridos começando por `TI.`, está em [docs/voalle-categorias-a-criar.txt](docs/voalle-categorias-a-criar.txt). Para preencher todos de uma vez:
  1. A planilha [docs/categorias-voalle.csv](docs/categorias-voalle.csv) (abre no Excel) tem uma linha por categoria/subcategoria/item ativa, com as colunas *Código da matriz Voalle* e *Código do tipo Voalle (opcional)*. Para gerar de novo, com as categorias atuais: `docker compose exec -T app node scripts/exportar-categorias.js > docs/categorias-voalle.csv`.
  2. Preencha os códigos. Não altere a coluna *ID*. Célula vazia = sem código. O tipo só vale junto com a matriz.
  3. Importe ([scripts/importar-matrizes.js](scripts/importar-matrizes.js)). O primeiro comando só mostra o que mudaria, sem gravar:
     ```bash
     docker compose cp docs/categorias-voalle.csv app:/tmp/categorias-voalle.csv
     docker compose exec -T app node scripts/importar-matrizes.js /tmp/categorias-voalle.csv --simular
     docker compose exec -T app node scripts/importar-matrizes.js /tmp/categorias-voalle.csv
     ```
     Aceita o CSV salvo pelo Excel com `;` ou `,`, e avisa sobre IDs que não existem mais e tipos sem matriz. O exemplo antigo *Geral › Outros* é desativado, se nenhuma demanda usar. Se um código estiver no cadastro mas a matriz ainda não existir na Voalle, a triagem tenta aplicar, a Voalle recusa e o histórico interno registra a falha (*Categorização na Voalle … não foi feita*); a demanda segue normalmente.

  **Verificar vínculos** (botão discreto no cabeçalho do cartão *Categorias*, `/admin/categorias?verificar=1`): mostra um resumo e a coluna **Vínculo** em cada categoria ativa. Como a API da Voalle não lista as matrizes, o sistema não consegue perguntar se um código existe; a verificação usa o que dá para comprovar:
  - **Vinculada** (verde, ✓): a última triagem que aplicou essa matriz foi **aceita** pela Voalle (com a data);
  - **Erro** (vermelho, !): a última tentativa foi **recusada** pela Voalle (a mensagem aparece na linha), ou o cadastro tem problema: **código repetido** em duas categorias, ou **código de tipo** que não existe (ou não é interno/ativo) na Voalle. Só nesse último caso a Voalle é consultada (lista de tipos, em cache por 10 minutos);
  - **Não testada** (azul, relógio): nenhuma triagem usou o código ainda; a confirmação vem na primeira;
  - **Sem código**: a triagem usa o código do nível acima, se houver.

  Os dados vêm de `voalle_logs` (operação `manutencao_matriz`); a tela não mostra demandas. O botão vira **Atualizar verificação** para conferir de novo depois de novas triagens. Categorias inativas não são verificadas.
- **Administrador inicial:** criado com `ADMIN_NOME`, `ADMIN_EMAIL`, `ADMIN_SENHA` e `ADMIN_CPF` do `.env`, na equipe Sistemas (T.I), **só na primeira instalação**, quando ainda não existe nenhum administrador. Depois disso, os administradores são gerenciados em *Administração > Usuários*: o `.env` não recria ninguém, mesmo que o admin inicial seja renomeado, tenha o e-mail trocado ou seja excluído.

O seed pode rodar várias vezes (ele roda a cada início do Docker): não duplica nada nem altera o que já existe.

---

## 9. Tecnologia e estrutura de pastas

- **Node.js 20+** com **Express 5**
- **PostgreSQL** (driver `pg`)
- Páginas em **EJS** renderizadas no servidor, com um pouco de JavaScript no navegador
- Interface no padrão **Material Design** (o mesmo do MUI), recriado em CSS:
  - paleta MUI (primária `#1976d2`) e fonte **Roboto**;
  - ícones **Material Symbols**;
  - **menu lateral** com submenus (Drawer), barra superior fina, cards, botões *contained/outlined*, chips, abas, tabelas, gaveta lateral (Kanban) e barra de progresso (LinearProgress);
  - **regras de design** adaptadas da skill *taste-skill* (veja [CLAUDE.md](CLAUDE.md)): um sistema só de botões/cartões/espaços, movimento curto com propósito (hover sobe 1px, clique afunda), foco sempre visível, sem violeta, cor de situação sempre com texto/ícone e respeito ao *reduzir movimento*;
  - gráficos em **SVG gerados no servidor** (sem biblioteca externa), com paleta validada para daltonismo;
  - **tema claro e escuro**: cada pessoa escolhe no ícone de sol/lua da barra superior entre **Claro**, **Escuro** e **Automático** (segue o sistema operacional, o padrão). Muda na hora, sem recarregar, e fica salvo no cadastro (`usuarios.tema`), valendo em qualquer computador;
  - **ícone da Mais Internet** ([public/img/icone.png](public/img/icone.png)) na aba do navegador (favicon), no atalho do celular, no topo das telas e no login. Para trocar, substitua esse arquivo.

  A fonte e os ícones são servidos pelo próprio sistema (`/vendor/...`, pacotes `@fontsource/roboto` e `material-symbols`), então funcionam sem internet.
- Upload de imagens com `multer`
- Apresentações `.pptx` montadas em JavaScript, sem PowerPoint no servidor: `fflate` (zip) e `@xmldom/xmldom` (XML)
- **MCP do Material UI** configurado em [.mcp.json](.mcp.json) (`@mui/mcp`): dá ao assistente de código (Claude Code) acesso à documentação oficial do MUI. O Claude Code pede para aprovar o servidor na primeira vez que abre o projeto. Os componentes MUI de verdade são para React. Se a interface migrar para React no futuro, o MCP já estará pronto.
- Sessão em `express-session` gravada no PostgreSQL (`connect-pg-simple`)
- Senhas com `bcryptjs`, e-mails com `nodemailer`, e `fetch` nativo para a API da Voalle

```
.
├── Dockerfile                 # Imagem do sistema
├── docker-compose.yml         # Banco + sistema (docker compose up -d --build) + atualizador opcional
├── atualizador/               # Atualização automática pelo GitHub (Dockerfile + atualizar.sh; seção 11)
├── .mcp.json                  # MCP do Material UI para o Claude Code
├── db/schema.sql              # Tabelas (idempotente)
├── docs/ROTEIRO.md            # Roteiro original do projeto
├── docs/ESPECIFICACAO-VM.md   # Especificação da VM de produção (recursos, rede, instalação, backup)
├── docs/OPERACAO-VM.md        # Operação da VM passo a passo (atualizar, backup, restaurar, problemas)
├── docs/INSTALACAO.md         # Instalar do zero (Windows/Linux) e mudar de máquina, com erros conhecidos
├── docs/MODELO-NOVO-SISTEMA.md # Roteiro para a IA criar outro sistema com a mesma instalação, operação, backup e documentação
├── docs/categorias-voalle.csv # Planilha das categorias × matrizes da Voalle
├── docs/voalle-categorias-a-criar.txt # O que criar na Voalle: categorias e matrizes, com códigos sugeridos
├── scripts/
│   ├── db-schema.js           # npm run db:schema
│   ├── db-seed.js             # npm run db:seed (cadastros iniciais)
│   ├── local.js               # npm run local (PostgreSQL embutido + sistema)
│   ├── exportar-categorias.js # Planilha das categorias para preencher as matrizes da Voalle
│   ├── importar-matrizes.js   # Importa os códigos de matriz/tipo da planilha
│   ├── backup.js              # Gera o backup .zip (banco + imagens); usado pelo backup diário
│   ├── restaurar.js           # Confere/restaura um backup .zip pela linha de comando
│   ├── backup-vm.sh           # Backup diário no servidor: o .zip e o .env (cron às 2h)
│   ├── baixar-backups.ps1     # Baixa os backups do servidor para o PC (Agendador do Windows)
│   └── check.js               # npm run check (verificação sem banco)
├── src/
│   ├── assets/apresentacao/   # Imagens do padrão das apresentações: fundo, missão e valores, 4 chaves
│   ├── server.js              # Sobe o servidor
│   ├── app.js                 # Express: sessão, CSRF, rotas, erros
│   ├── db.js                  # Pool do PostgreSQL + transação
│   ├── helpers.js             # Datas, rótulos, catálogo de funções (GRUPOS_FUNCOES), prioridade e situação do prazo
│   ├── middleware/
│   │   ├── auth.js            # Carrega o usuário e as funções do perfil; exigirLogin/Equipe/Funcao
│   │   └── csrf.js            # Token CSRF em todo POST
│   ├── routes/
│   │   ├── auth.js            # Login, logout, Minha conta
│   │   ├── demandas.js        # Nova, Minhas, Detalhe, triagem, andamento...
│   │   ├── painel.js          # Demandas da equipe: lista, Kanban, Dashboards, Excluídas
│   │   ├── voalle.js          # Envio à Voalle (pela triagem) e consulta de status
│   │   ├── notificacoes.js    # Central de notificações
│   │   ├── organizacao.js     # Organização pessoal (quadro privado estilo Trello)
│   │   ├── agenda.js          # Agenda: calendário, compromissos e convidados
│   │   ├── apresentacoes.js   # Apresentações: filtro, prévia, .pptx, modelos e editor
│   │   ├── apresentacao-publica.js # Link público /apresentacao/<código>
│   │   ├── avisos.js          # Avisos de tela (modal): consulta e confirmação
│   │   ├── formularios.js     # Formulários: lista, editor, respostas, resumo, configurações
│   │   ├── formulario-publico.js # Link público /f/<código>: responder (anônimo ou com login)
│   │   ├── anexos.js          # Entrega das imagens (com checagem de acesso)
│   │   └── admin.js           # Administração: cadastros (com perfis de acesso), Servidor, Backup e Manutenção
│   └── services/
│       ├── demandas.js        # Consultas de demandas, equipe, categorias
│       ├── eventos.js         # Histórico (gera as notificações)
│       ├── notificacoes.js    # Quem recebe cada notificação
│       ├── anexos.js          # Upload e validação das imagens
│       ├── cadastros.js       # Pedidos de cadastro (tela pública /cadastro): validação, gravação e aviso aos administradores
│       ├── email.js           # E-mails automáticos
│       ├── prazos.js          # Avisos de prazo (verificação a cada 30 min)
│       ├── backup.js          # Backup .zip: gerar, conferir e restaurar (banco + imagens)
│       ├── manutencao.js      # Lembrete de manutenção aos admins: configuração e "Ignorar" de cada um
│       ├── saude.js           # Saúde do servidor: medições, previsão e alertas aos admins (a cada hora)
│       ├── dashboards.js      # Métricas dos dashboards
│       ├── graficos.js        # Gráficos em SVG (linhas e colunas)
│       ├── organizacao.js     # Listas, cartões, etiquetas, checklist e comentários (sempre do próprio usuário)
│       ├── avisos.js          # Avisos de tela: junta as fontes (lembretes e agenda)
│       ├── checklist.js       # Checklist das demandas (interna da equipe)
│       ├── lembretes.js       # Lembretes pessoais das demandas
│       ├── agenda.js          # Compromissos, convidados e avisos da Agenda
│       ├── apresentacoes.js   # Apresentações: dados, plano dos slides, montagem e modelos importados
│       ├── apresentacao-painel.js # Indicadores e gráficos da tela Dashboards nas apresentações
│       ├── apresentacao-comparar.js # Comparativos: mês a mês, ano a ano, total por ano e dois períodos
│       ├── apresentacao-mais.js # Padrão Mais Internet: ordem, lugar e animação de cada informação
│       ├── apresentacao-itens.js # Slides do editor: tipos, divisões, validação e galeria de modelos
│       ├── apresentacao-web.js # Os slides do padrão em HTML (editor, apresentar e link público)
│       ├── apresentacao-trocas.js # Textos dos dados mudados clicando no slide
│       ├── apresentacoes-salvas.js # Apresentações salvas, pastas, fotos, link público e .pptx editado
│       ├── apresentacao-texto.js # Contas de texto, páginas das tabelas e grupos
│       ├── apresentacao-padrao.js # Modelos .pptx do sistema (padrão Mais Internet e exemplo com marcadores)
│       ├── pptx.js            # Leitura e montagem de arquivos .pptx
│       ├── formularios.js     # Tipos de pergunta, validação das respostas, acesso (dono/compartilhado), resumo e pesquisas (concluir/reabrir/evolução)
│       ├── perfis.js          # Perfis de acesso: lista, leitura e a regra "sempre sobra um administrador"
│       ├── voalle.js          # Chamadas à API da Voalle
│       └── voalle-fluxo.js    # Regras: CPF, descrição, responsável, relatos
├── views/                     # Telas EJS (partials/, admin/)
├── public/                    # CSS (tema Material), JS do navegador (app.js: menu e carregamento; kanban.js; graficos.js; organizacao.js; cadastros.js: modais de usuários, perfis e equipes; seletor.js: seletor de cadastros; equipes.js: integrantes da equipe) e img/icone.png
├── backups/                   # Cópias feitas antes de restaurar (fora do Git; no Docker é o volume "backups")
└── uploads/                   # Imagens anexadas, modelos e fotos de apresentação (fora do Git; no Docker é o volume "anexos")
```

---

## 10. Banco de dados

| Tabela | Para quê | Campos principais |
|---|---|---|
| `equipes` | Equipes da empresa (Sistemas (T.I), Marketing, Comercial...) | `nome` (único), `ativo`, `recebe_chamados` (padrão TRUE; aparece em *Abrir chamado* e tem fila), `voalle_abertura_automatica` (padrão TRUE; FALSE = chamados abertos pelos membros ficam só no sistema), `voalle_tipo_id`, `voalle_sla_id`, `voalle_local_id` (tipo/SLA alternativos para a abertura na Voalle) |
| `equipe_supervisores` | Supervisores de cada equipe (seção 2.1) | `equipe_id`, `usuario_id` (chave dupla; some junto com a equipe ou o usuário, e ao excluir o usuário do histórico) |
| `setores` | **Legado** (setores viraram equipes na 1.55.0; nada mais usa) | `nome`, `ativo`, `voalle_abertura_automatica`, `equipe_id` (a equipe em que o setor virou; vazio = ainda não convertido, ex.: backup antigo restaurado) |
| `usuarios` | Pessoas que usam o sistema | `nome`, `email` (único), `senha_hash`, `cpf` (só dígitos, único), `perfil_id` (perfil de acesso; as permissões vêm dele), `perfil` (antigo: solicitante/atendente/admin, mantido a partir das funções só para compatibilidade), `excluido_em`/`excluido_por` (preenchido = na lixeira de usuários), `email_original`/`cpf_original` (cópia guardada enquanto está na lixeira), `apagado_em` (preenchido = excluído do histórico; só o nome ficou), `perfil` (`solicitante`/`atendente`/`admin`), `equipe_id` (equipe **principal**, obrigatória no cadastro; todas as equipes da pessoa ficam em `usuario_equipes`), `setor_id` (legado), `voalle_pessoa_id` (achado pelo CPF), `ativo`, `tema` (`auto`/`claro`/`escuro`), `preferencias` (JSON com as escolhas de tela da pessoa; do Kanban: ordenação de cada coluna, busca e período; `listas`: itens por página de *Demandas da equipe* e *Meus chamados*), `manutencao_ignorada_em` (último *Ignorar* do lembrete de manutenção; só admin), `funcoes` (funções liberadas, ex.: `{formularios}`) |
| `categorias` | Categorias, subcategorias **e itens** (3 níveis) | `nome`, `categoria_pai_id` (vazio = categoria; aponta para a categoria = subcategoria; aponta para a subcategoria = item), `voalle_matriz_codigo`, `voalle_tipo_codigo`, `equipe_id` (nulo = todas as equipes), `ativo`, `excluida_em` (excluída no cadastro: some das listas, o nome fica no histórico) |
| `tipos_andamento` | Status possíveis | `nome`, `ordem`, `encerra`, `etapa` (coluna do Kanban: `nao_iniciada`/`andamento`/`finalizada`), `ativo` |
| `demandas` | Os pedidos | `equipe_id` (equipe destino), `voalle_matriz_aplicada`, `voalle_encerrada_em`, `excluida_em` / `excluida_por` / `motivo_exclusao` (preenchidos = na lixeira), `titulo`, `descricao`, `solicitante_id`, `responsavel_id` (nulo = Sem atendente), `categoria_id`, `subcategoria_id`, `item_id` (3º nível), `peso` (1–5), `prazo`, `status_id`, `encerrada`, `triada_em`, `concluida_em`, `criada_em`, `atualizada_em`, `precisa_voalle`, `voalle_protocolo`, `voalle_enviado_em`, `voalle_assignment_id`, `voalle_status_integracao` (`pendente`/`enviado`/`falha`), `kanban_posicao` (ordem do card na coluna do Kanban em *Minha ordem*; vazio = depois dos organizados), `kanban_grupos` (JSONB: posição dentro do grupo em cada ordenação automática, `{ "prazo": { "g": grupo, "p": posição } }`; só vale enquanto a demanda está no grupo `g`), `aberta_por` (quem registrou), `solicitante_externo` (nome de quem pediu, quando não é usuário; aí `solicitante_id` é quem registrou), `solicitante_equipe_id` (equipe de quem pediu, gravada na abertura; `solicitante_setor_id` é o legado de antes da 1.55.0), `sem_voalle` (só no sistema), `sem_solicitante` (solicitante ainda não definido; `solicitante_id` guarda só quem registrou) |
| `eventos` | Histórico | `demanda_id`, `autor_id`, `tipo`, `texto`, `dados` (JSON), `interno`, `criado_em` |
| `voalle_logs` | Log da API Voalle | `demanda_id`, `usuario_id`, `operacao`, `metodo`, `url`, `requisicao`, `resposta`, `http_status`, `sucesso`, `erro`, `criado_em` |
| `anexos` | Imagens de comentários, apontamentos e andamentos | `evento_id`, `demanda_id`, `arquivo` (nome aleatório no disco), `nome_original`, `mime`, `tamanho`, `legenda` (descrição da imagem), `ordem` |
| `demandas_excluidas` | Registro das exclusões | `demanda_id`, `titulo`, `equipe_id`, `equipe_nome`, `solicitante_id`, `solicitante_nome`, `voalle_protocolo`, `motivo`, `resumo` (JSON), `excluida_por`, `excluida_em` |
| `usuario_equipes` | Equipes de que cada usuário faz parte (todos, não só quem atende) | `usuario_id`, `equipe_id` (chave dupla). A principal (`usuarios.equipe_id`) é sempre uma delas. Quem atende, atende nas que recebem chamados |
| `perfis_acesso` | Perfis de acesso (seção 2.2) | `nome` (único), `descricao`, `funcoes` (lista de chaves do catálogo), `chave` (`solicitante`/`atendente`/`admin` nos perfis criados pela atualização; vazio nos criados na tela) |
| `usuarios_excluidos` | Registro das exclusões de usuários | `usuario_id` (nulo se apagado por completo), `nome`, `perfil` (nome do perfil de acesso), `equipe_nome`, `modo` (`apagado`/`historico_preservado`), `detalhes` (contagens), `excluido_por`, `excluido_em` |
| `notificacoes` | Central de notificações | `usuario_id`, `demanda_id` (vazio nos alertas do servidor), `evento_id` (vazio nos avisos de prazo), `tipo` (tipo do evento ou `prazo_proximo`/`prazo_hoje`/`prazo_vencido`), `titulo`, `texto`, `lida`, `criada_em` |
| `solicitacoes_cadastro` | Pedidos de cadastro da tela pública (seção 8) | `nome`, `email`, `cpf`, `perfil_id`, `equipe_id` (o que a pessoa escolheu; `setor_id` é legado), `senha_hash` (só enquanto pendente), `situacao` (`pendente`/`aprovado`/`recusado`), `motivo`, `usuario_id` (criado na aprovação), `decidido_por`, `decidido_em`, `criado_em`. E-mail e CPF únicos entre os pendentes |
| `configuracoes` | Configurações gerais guardadas no banco (hoje, o lembrete de manutenção: `manutencao_ativo`, `manutencao_dias`, `manutencao_pasta`) | `chave`, `valor`, `atualizado_em` |
| `saude_medicoes` | Uma medição do servidor por dia (tela *Servidor*, previsão) | `dia`, `disco_total`, `disco_livre`, `banco_bytes`, `anexos_bytes`, `mem_total`, `mem_livre`, `medido_em` |
| `alertas_servidor` | Alertas do servidor enviados aos administradores (controle das 24 h) | `tipo` (`servidor_disco`/`servidor_previsao`/`servidor_memoria`), `nivel` (`atencao`/`critico`), `titulo`, `texto`, `criado_em` |
| `avisos_prazo` | Avisos de prazo já enviados (um por demanda, tipo e prazo) | `demanda_id`, `tipo` (`prazo_proximo`/`prazo_hoje`/`prazo_vencido`), `prazo`, `avisado_em` |
| `demanda_checklist` | Itens da checklist da demanda (seção 3.6) | `demanda_id`, `texto`, `feito`, `feito_por`, `feito_em`, `posicao` |
| `demanda_lembretes` | Lembretes pessoais de uma demanda (seção 3.6) | `demanda_id`, `usuario_id`, `mensagem`, `intervalo`, `unidade` (`minutos`/`horas`/`dias`), `repetir`, `ativo`, `proximo_em` (quando aparece), `visto_em` |
| `apresentacao_modelos` | Modelos de apresentação importados (seção 3.12); o arquivo fica na pasta das imagens e entra no backup | `usuario_id`, `nome`, `arquivo`, `para_todos`, `config` (capa, conteúdo, encerramento, slides fixos, espaço no pé), `analise` |
| `apresentacoes` | Apresentações salvas (seção 3.12), só de quem criou | `usuario_id`, `titulo` (o nome dado pela pessoa), `pasta_id`, `slides` (JSON do editor; `trocas` = textos dos dados mudados no slide), `filtros` (para ler os dados de novo), `dados` (cópia dos números e demandas), `dados_em`, `versao` (evita gravar por cima de outra aba), `token` (código do link, único), `publico` |
| `apresentacao_pastas` | Pastas das apresentações, de cada pessoa; excluir a pasta deixa as apresentações sem pasta | `usuario_id`, `nome` |
| `apresentacao_fotos` | Fotos das apresentações; o arquivo fica na pasta das imagens e entra no backup | `apresentacao_id`, `arquivo`, `mime`, `largura`, `altura`, `tamanho` |
| `agenda_eventos` | Compromissos da Agenda (seção 3.11) | `dono_id`, `titulo`, `descricao`, `local`, `inicio`, `fim` (exclusivo), `dia_inteiro` |
| `agenda_convidados` / `agenda_avisos` / `agenda_vistos` | Convidados, antecedência dos avisos e avisos que cada um já confirmou | `evento_id`, `usuario_id` / `evento_id`, `minutos` / `evento_id`, `usuario_id`, `minutos`, `inicio` |
| `org_listas` | Listas da Organização pessoal (privadas) | `usuario_id`, `titulo`, `cor`, `posicao`, `arquivada_em` |
| `org_cartoes` | Cartões da Organização pessoal | `usuario_id`, `lista_id`, `titulo`, `descricao`, `cor`, `posicao`, `concluido`, `inicio`, `prazo`, `arquivado_em` |
| `org_etiquetas` / `org_cartao_etiquetas` | Etiquetas do quadro (nome opcional + cor) e as marcadas em cada cartão | `usuario_id`, `nome`, `cor` / `cartao_id`, `etiqueta_id` |
| `org_cartao_membros` | Pessoas marcadas no cartão | `cartao_id`, `usuario_id`, `compartilhado_em` (vazio = marcação antiga, só informativa) |
| `org_avisos_prazo` | Avisos de entrega já enviados a quem foi marcado | `cartao_id`, `usuario_id`, `prazo`, `tipo` (`hoje`/`vencido`) |
| `org_checklist` | Itens da checklist do cartão | `cartao_id`, `texto`, `feito`, `posicao` |
| `org_atividades` | Comentários e atividade automática do cartão | `cartao_id`, `usuario_id`, `tipo` (`comentario`/`atividade`), `texto` |
| `formularios` | Formulários (seção 3.10) | `dono_id`, `titulo`, `descricao`, `token` (código do link público, único), `campos` (JSON com as perguntas: `id`, `tipo`, `titulo`, `descricao`, `obrigatorio`, `opcoes`, `min`/`max`/`rotuloMin`/`rotuloMax`, `imagemId`), `exige_login`, `uma_resposta`, `aceitando`, `mensagem_final`, `banner_id`, `pesquisa_atual` (número da pesquisa em andamento ou concluída), `pesquisa_iniciada_em`, `concluido_em` (preenchido = pesquisa atual concluída) |
| `formulario_pesquisas` | Resultado guardado de cada pesquisa concluída (seção 3.10) | `formulario_id` + `numero` (chave), `iniciada_em`, `concluida_em`, `concluida_por`, `respostas`, `resultado` (JSON: `geral`, `topicos`, `perguntas`, cada um com `prop` = nota em proporção da máxima, `media`, `notaMax`) |
| `formulario_imagens` | Banner e blocos de imagem (arquivo no `UPLOAD_DIR`) | `formulario_id`, `arquivo`, `mime`, `tamanho` |
| `formulario_compartilhamentos` | Com quem o dono compartilhou | `formulario_id`, `usuario_id` |
| `formulario_respostas` | Respostas | `formulario_id`, `usuario_id` (só com *Exigir login*; anônimo = vazio), `respostas` (JSON: id da pergunta → valor ou lista), `pesquisa` (número da pesquisa), `criada_em` |
| `session` | Sessões de login | (gerida pelo `connect-pg-simple`) |

Tipos de evento aceitos: `abertura`, `triagem`, `assumir`, `andamento`, `comentario`, `apontamento`, `reabertura`, `solicitante`, `edicao`, `transferencia`, `checklist`, `voalle_envio`, `voalle_falha`, `voalle_status`, `voalle_sync`.

**Alterações de esquema:** acrescente ao **final** de `db/schema.sql` com comandos idempotentes (`ALTER TABLE ... ADD COLUMN IF NOT EXISTS ...`), rode `npm run db:schema` e documente aqui.

---

## 11. Instalação e execução

### ⭐ Forma recomendada: Docker
> **Instalar do zero ou mudar de máquina (Windows ou Linux):** guia completo em [docs/INSTALACAO.md](docs/INSTALACAO.md), com a ordem certa para levar banco, anexos e `.env`, o PC de teste acessível só pela própria máquina (`PORTA_EXTERNA=127.0.0.1:4000`) e a lista de erros já encontrados com a solução.
>
> **VM de produção:** especificação (CPU, memória, disco, rede, portas, instalação no Ubuntu, backup e monitoramento) em [docs/ESPECIFICACAO-VM.md](docs/ESPECIFICACAO-VM.md). Operação passo a passo (subir, atualizar com `git pull`, configurar, backup e restauração, voltar versão, problemas) em [docs/OPERACAO-VM.md](docs/OPERACAO-VM.md). Nessa VM a atualização é manual (`COMPOSE_PROFILES` vazio).

Tudo roda em dois contêineres ([docker-compose.yml](docker-compose.yml)):
- **`db`**: PostgreSQL 17, com os dados no volume `pedidos-sistemas_dados_banco`;
- as imagens anexadas ficam no volume `pedidos-sistemas_anexos`, e as cópias feitas antes de restaurar um backup, no `pedidos-sistemas_backups`;
- **`app`**: o sistema ([Dockerfile](Dockerfile)). A cada início, aplica o esquema e o seed, sem duplicar nada.

Pré-requisito: **Docker Desktop** aberto. No `.env`, defina `POSTGRES_PASSWORD` **antes** da primeira subida (veja a seção 12).

| Ação | Comando (na pasta do projeto) |
|---|---|
| **Subir** (primeira vez ou depois de alterar o código) | `docker compose up -d --build` |
| **Parar** (os dados ficam guardados) | `docker compose down` |
| Reiniciar só o sistema | `docker compose restart app` |
| Ver o que está rodando | `docker compose ps` |
| Ver os logs (e os e-mails simulados) | `docker compose logs -f app` |
| Backup (banco + imagens, .zip) | Pela tela *Administração > Backup*, ou `docker compose exec app node scripts/backup.js /tmp/backup.zip` e `docker compose cp app:/tmp/backup.zip .\backup.zip` (não use `>` no PowerShell: estraga arquivos binários) |
| Restaurar backup | Pela tela *Administração > Backup*, ou `docker compose cp .\backup.zip app:/tmp/backup.zip` e `docker compose exec app node scripts/restaurar.js /tmp/backup.zip --confirmar` (seção 3.8) |
| ⚠️ Apagar **tudo**, inclusive o banco | `docker compose down -v` |

Também dá para ligar, desligar e ver os logs pela tela do **Docker Desktop** (grupo *pedidos-sistemas*).

- Os contêineres usam `restart: unless-stopped`: quando o Docker Desktop abre, o sistema sobe sozinho, a menos que tenha sido parado com `down`. Para subir junto com o Windows, ative *Start Docker Desktop when you sign in* nas configurações do Docker Desktop.
- O sistema fica em `http://localhost:4000` e, na rede, em `http://IP-DO-PC:4000`. A porta do PC pode ser trocada com `PORTA_EXTERNA` no `.env`. O banco **não** é exposto fora do Docker.
- Dentro do Docker, `DATABASE_URL`, `HOST` e `PORT` são definidos pelo compose. Os demais valores vêm do `.env`.
- Mudou o `.env`? Rode `docker compose up -d` para recriar o contêiner com os novos valores.

### Atualização automática pelo GitHub (servidor)
O serviço opcional **`atualizador`** ([atualizador/](atualizador/)) deixa o servidor sempre na última versão do GitHub: a cada 2 minutos (`ATUALIZAR_INTERVALO`) ele consulta o repositório e, quando há commit novo no ramo `main` (`ATUALIZAR_RAMO`), **baixa** a versão e **reconstrói** o banco e o sistema (`docker compose up -d --build db app`). O esquema do banco é aplicado sozinho quando o sistema reinicia, e os dados ficam nos volumes. O sistema fica fora do ar só por alguns segundos, enquanto o contêiner novo sobe. Não é preciso abrir porta nem configurar nada no GitHub: o servidor é que pergunta.

**Ligar (uma vez, no servidor):**
1. A pasta do projeto no servidor precisa ser um **clone do Git** (`git clone https://github.com/Kayron-SMI/mais_system.git`), no ramo `main`, com o `.env` dentro dela.
2. No `.env` do servidor, acrescente `COMPOSE_PROFILES=atualizacao`.
3. Rode `docker compose up -d --build`. Pronto: aparece o contêiner `atualizador` junto com `db` e `app`.

**No dia a dia:** quem desenvolve faz commit e `git push` para o `main`; em até 2 minutos o servidor está na versão nova. Para acompanhar: `docker compose logs -f atualizador` (mostra cada versão aplicada, com número e commit, e os avisos).

**Proteções** (a atualização é pulada, com um aviso no log, uma vez por versão):
- **alteração local** em arquivo do projeto na pasta do servidor (o atualizador nunca sobrescreve): desfaça com `git checkout -- .` ou faça commit;
- **commit local** que não está no GitHub, ou a pasta em **outro ramo**: resolva com `git pull` manual;
- **erro ao reconstruir** (ex.: falha no build): o sistema continua na versão anterior, e o atualizador tenta de novo a cada verificação;
- sem acesso ao GitHub: tenta de novo na próxima verificação.

**Detalhes:**
- Quando a versão nova muda o próprio atualizador (`atualizador/` ou `docker-compose.yml`), ele se recria sozinho por um contêiner temporário, logo depois de atualizar o sistema.
- Pasta clonada no Windows (fim de linha CRLF): o atualizador usa a mesma conversão do Git for Windows (`core.autocrlf`), para não enxergar os arquivos como alterados.
- Repositório **privado**: crie um token do GitHub só de leitura (*Contents: Read-only*) e coloque em `ATUALIZAR_GIT_TOKEN` no `.env` do servidor.
- O atualizador usa o Docker da máquina (`/var/run/docker.sock`), o que equivale a acesso de administrador ao Docker: ligue-o só no servidor, nunca exponha esse contêiner.
- **Na máquina de desenvolvimento, não ligue** (`COMPOSE_PROFILES` vazio): sem o perfil, `docker compose up -d --build` sobe só `db` e `app`, como antes.
- Desligar: tire `COMPOSE_PROFILES=atualizacao` do `.env` e rode `docker compose --profile atualizacao stop atualizador`.

#### Instalar no PC servidor, do zero

Para um PC que **já tem o Docker Desktop**, mas ainda não tem o projeto. Comandos no **PowerShell**.

**Resumido**
1. Instale o **Git for Windows** e rode `git clone https://github.com/Kayron-SMI/mais_system.git C:\MaisSystem`.
2. Crie `C:\MaisSystem\.env` (copie o deste PC por pendrive ou pasta da rede, ou parta do `.env.example`). Ajuste `APP_URL` com o IP do PC novo e acrescente `COMPOSE_PROFILES=atualizacao`.
3. *(Só se for levar os dados deste PC)* faça o backup aqui, rode `docker compose up -d --wait db` lá e restaure (passo 4 do completo).
4. Em `C:\MaisSystem`: `docker compose up -d --build`.
5. Libere a porta 4000 no Firewall e confira: `docker compose ps` (3 contêineres), `docker compose logs atualizador` e `http://IP-DO-PC:4000`.

**Completo**

*1. Preparar o PC novo (uma vez)*
- Instale o **Git for Windows** (https://git-scm.com/download/win) com as opções padrão. Confira: `git --version`.
- No Docker Desktop: *Settings > General > Start Docker Desktop when you sign in* ligado (o sistema sobe junto com o Windows). O Docker precisa estar aberto em todos os passos.
- O PC precisa acessar `github.com` (o repositório é público: não pede senha).
- De preferência, peça um **IP fixo** (ou reserva no DHCP) para o PC: é o endereço que todos vão usar.

*2. Baixar o projeto*
```powershell
git clone https://github.com/Kayron-SMI/mais_system.git C:\MaisSystem
cd C:\MaisSystem
```
Use uma pasta fora do OneDrive. A pasta é do Git: não edite arquivos nela (a configuração fica só no `.env`).

*3. Criar o `.env`* (fica só nesse PC; o Git ignora)
- **Recomendado:** copie o `.env` deste PC por pendrive ou pasta da rede (nunca por e-mail, chat ou Git: tem senhas) para `C:\MaisSystem\.env`.
  Ou parta do modelo (`copy .env.example .env`) e preencha tudo (seção 12).
- Ajuste no `.env` do PC novo:
  - `COMPOSE_PROFILES=atualizacao` (liga a atualização automática);
  - `APP_URL=http://IP-DO-PC-NOVO:4000` (links dos e-mails);
  - `POSTGRES_PASSWORD` preenchida (vale a partir da primeira subida; depois não muda mais);
  - `SESSION_SECRET` longo e aleatório; `ADMIN_EMAIL`/`ADMIN_SENHA` (o admin inicial é criado só se o banco estiver vazio);
  - `DATABASE_URL` não importa no Docker (o compose define).
- Confira com o [.env.example](.env.example) se nenhuma variável ficou de fora.

*4. Escolha: começar vazio ou levar os dados deste PC*

**a) Começar vazio:** pule para o passo 5. O banco é criado com as equipes, tipos de andamento, categorias padrão e o admin do `.env`.

**b) Levar os dados deste PC** (usuários, demandas, categorias com os códigos, histórico e imagens):

Neste PC (o antigo), na pasta do projeto:
```powershell
docker compose exec -T db pg_dump -U pedidos -Fc -f /tmp/mais-system.dump mi_pedidos
docker compose cp db:/tmp/mais-system.dump .\mais-system.dump
docker compose cp app:/app/uploads .\mais-system-uploads
```
Leve `mais-system.dump` e a pasta `mais-system-uploads` para `C:\MaisSystem` no PC novo (pendrive ou rede). Têm dados pessoais: apague as cópias depois.

No PC novo, em `C:\MaisSystem`, **antes** do passo 5:
```powershell
docker compose up -d --wait db
docker compose cp .\mais-system.dump db:/tmp/mais-system.dump
docker compose exec -T db pg_restore -U pedidos -d mi_pedidos --no-owner /tmp/mais-system.dump
```
(Sobe só o banco, ainda vazio, espera ele ficar pronto e restaura nele.)

*5. Subir tudo*
```powershell
docker compose up -d --build
```
A primeira vez demora alguns minutos. Se trouxe os dados (4b), restaure as imagens agora:
```powershell
docker compose cp .\mais-system-uploads\. app:/app/uploads
docker compose exec -u root app chown -R node:node /app/uploads
```

*6. Liberar na rede* (PowerShell **como administrador**, uma vez):
```powershell
New-NetFirewallRule -DisplayName "Mais System (porta 4000)" -Direction Inbound -Protocol TCP -LocalPort 4000 -Action Allow -RemoteAddress LocalSubnet
```

*7. Conferir*
- `docker compose ps`: `db` (healthy), `app` e `atualizador`, todos *Up*.
- `docker compose logs app`: sem erro; mostra `Na rede: http://IP:4000`.
- `docker compose logs atualizador`: `Atualizador iniciado: ramo 'main' ... Versão atual: X, commit Y.`
- Abra `http://IP-DO-PC-NOVO:4000` em outro computador e entre (com o admin do `.env` ou, se trouxe os dados, com os usuários de sempre).
- Se a Voalle estiver configurada: em *Administração > Categorias*, *Verificar vínculos* confirma que a API responde.

*8. Testar a atualização automática*: daqui, faça um commit e `git push` no `main`. No PC novo, `docker compose logs -f atualizador` mostra em até 2 minutos `Versão nova no GitHub` → build → `Atualizado: versão X`.

*9. Desligar o sistema deste PC* (se ele estava em uso): `docker compose down` aqui (sem `-v`). Dois sistemas ligados com a mesma Voalle e o mesmo SMTP mandariam avisos e relatos em dobro. Avise os usuários do endereço novo.

**Cuidados no servidor**
- Não edite arquivos em `C:\MaisSystem`: o atualizador para de atualizar até a alteração ser desfeita (`git checkout -- .`).
- Mudou o `.env`? Rode `docker compose up -d` (o atualizador só aplica mudanças do código).
- Atualizar na hora, sem esperar: `git pull` e `docker compose up -d --build` na pasta.
- Voltar a uma versão anterior: faça o *revert* no GitHub (novo commit desfazendo a mudança); o servidor recebe como versão nova. Não use `git reset` na pasta do servidor.
- Nunca rode `docker compose down -v`: apaga o banco e as imagens.

#### Como funciona por dentro (referência técnica)
- **Arquivos:** [atualizador/Dockerfile](atualizador/Dockerfile) (imagem `docker:27-cli` + `git` + `tzdata`) e [atualizador/atualizar.sh](atualizador/atualizar.sh) (o laço). Serviço `atualizador` no [docker-compose.yml](docker-compose.yml), no perfil `atualizacao`, com `restart: unless-stopped`.
- **Montagens:** a pasta do projeto em `/projeto` e o socket do Docker (`/var/run/docker.sock`). Pelo socket, o `docker compose` de dentro do contêiner comanda o Docker da máquina, como se fosse rodado na pasta do projeto.
- **Laço** (a cada `ATUALIZAR_INTERVALO`): `git fetch origin main` → compara `HEAD` com `origin/main` → se diferente e seguro: `git merge --ff-only` → `docker compose up -d --build db app` → `docker image prune -f` (apaga imagens antigas sem uso).
- **Checagens antes de baixar:** ramo atual = `ATUALIZAR_RAMO`; local não está à frente (commit não enviado); `git status` sem alterações em arquivos do Git (arquivos fora do Git, como `.env`, não contam); histórico sem divergência (só avanço rápido). Cada aviso aparece uma vez por versão (`/tmp/ultimo-aviso`).
- **Falha no build:** grava `/tmp/reconstrucao-pendente` e repete o `up --build` a cada verificação, até dar certo. O `app` antigo segue no ar enquanto isso (o compose só troca o contêiner quando a imagem nova fica pronta).
- **Por que `db` e `app` só usam volumes nomeados:** o `docker compose` roda dentro do contêiner, onde a pasta se chama `/projeto`. Um caminho de pasta da máquina (`./x:/y`) seria entendido como `/projeto/x`, que não existe na máquina. Volumes nomeados não têm esse problema.
- **Autoatualização:** se a versão nova muda `atualizador/` ou o `docker-compose.yml`, ele roda `docker compose run -d --rm --no-deps atualizador ...`: um contêiner temporário que espera 5 s e recria o atualizador (`up -d --build atualizador`). Para montar a pasta certa, o atualizador descobre o caminho real da pasta na máquina (`docker inspect` do próprio contêiner) e repassa em `PASTA_PROJETO` (o compose monta `${PASTA_PROJETO:-.}:/projeto`).
- **Fim de linha (Windows):** se o `package.json` da pasta tem CRLF (clone feito pelo Git for Windows), grava `core.autocrlf=true` na configuração do repositório, igual ao Git for Windows. O `.gitattributes` força LF nos `.sh`, e o Dockerfile ainda remove `\r` do script por garantia.
- **Projeto do compose:** `COMPOSE_PROJECT_NAME` (padrão `pedidos-sistemas`, o mesmo `name:` do compose) garante que ele reconstrói os contêineres certos. O `.env` da pasta é lido pelo próprio `docker compose` de dentro (senha do banco, porta etc.).
- **Repositório privado:** com `ATUALIZAR_GIT_TOKEN`, o git envia o cabeçalho `Authorization: Basic` (usuário `x-access-token`) via `GIT_CONFIG_*`; o token não é gravado em arquivo.
- **Logs:** `docker compose logs -f atualizador`, com data e hora de Brasília (`TZ=America/Sao_Paulo`). A saída do build também aparece ali.
- **Segurança:** quem controla o contêiner com o socket do Docker controla o Docker da máquina. O atualizador não abre porta nem recebe conexões; só faz consultas de saída ao GitHub. Quem pode fazer push no `main` passa, na prática, a publicar no servidor.

### Alternativa sem Docker: rodar local sem instalar PostgreSQL
Para desenvolvimento e testes nesta máquina, com Node.js 20+:

```bash
npm install
npm run local        # Ctrl+C para parar
```

O `npm run local` ([scripts/local.js](scripts/local.js)):
- sobe um **PostgreSQL embutido** (pacote `embedded-postgres`) na porta do `DATABASE_URL` (54329 no `.env` local);
- guarda os dados na pasta `.pgdata/`, que fica fora do Git e se mantém entre execuções. Apagar a pasta zera o banco;
- aplica o esquema, roda o seed e sobe o sistema em `http://localhost:4000`.

Login inicial: `ADMIN_EMAIL` / `ADMIN_SENHA` do `.env`. Os e-mails aparecem no console, e a Voalle fica desligada.
**Não use em produção.**

### Acessar pela rede (outros PCs)
O servidor escuta em **todas as interfaces** e, ao iniciar, mostra o endereço de rede (`Na rede: http://IP:4000`). Para os colegas acessarem:

1. **Libere a porta 4000 no Firewall do Windows** do PC que roda o sistema. Faça isso uma vez, num PowerShell **como administrador**:
   ```powershell
   New-NetFirewallRule -DisplayName "Pedidos Sistemas (porta 4000)" -Direction Inbound -Protocol TCP -LocalPort 4000 -Action Allow -RemoteAddress LocalSubnet
   ```
   `LocalSubnet` libera só para a rede local. Para remover: `Remove-NetFirewallRule -DisplayName "Pedidos Sistemas (porta 4000)"`.
2. No `.env`, coloque o IP do PC em `APP_URL` (ex.: `http://172.20.101.5:4000`), para os links dos e-mails funcionarem para todos.
3. Reinicie (`docker compose up -d`, ou `Ctrl+C` e `npm run local`) e passe aos colegas o endereço `http://IP-DO-PC:4000`.

Cuidados:
- O IP pode mudar se o PC pegar outro endereço por DHCP. Para uso contínuo, peça um IP fixo/reserva ou use o servidor interno.
- O sistema só fica disponível enquanto o PC estiver ligado e o comando estiver rodando.
- O banco (porta 54329) continua acessível só pela própria máquina.
- Para aceitar conexões **apenas** do próprio PC, use `HOST=127.0.0.1` no `.env`.

### Instalação normal (servidor)
Pré-requisitos: **Node.js 20+** e **PostgreSQL 13+**.

```bash
# 1. Dependências
npm install

# 2. Configuração
cp .env.example .env        # e edite os valores (veja a seção 12)

# 3. Banco (crie o banco vazio antes, ex.: createdb mi_pedidos)
npm run db:setup            # = db:schema + db:seed

# 4. Rodar
npm start                   # produção
npm run dev                 # desenvolvimento (reinicia ao salvar)
```

Acesse `http://localhost:4000` e entre com o `ADMIN_EMAIL` e o `ADMIN_SENHA` do `.env`.

### Colocar em uso (passo 11 do roteiro)
1. Em **Administração > Equipes**, crie as equipes (as que recebem chamados e as das pessoas, como Comercial) e escolha os supervisores. Em **Administração > Usuários**, crie os atendentes (Jeff e Vann, perfil *Atendente*) e as pessoas de cada equipe.
2. Cadastre as categorias e subcategorias oficiais.
3. Configure o SMTP real e `APP_URL` com o endereço do servidor interno.
4. Atrás de HTTPS, use `COOKIE_SECURE=true`.
5. Troque a senha do admin inicial em **Minha conta**.
6. Divulgue o link para as equipes.

---

## 12. Configuração (.env)

Modelo completo: [.env.example](.env.example). **Nunca** coloque credenciais no código nem envie o `.env` para o Git (ele está no `.gitignore`).

| Variável | Para quê |
|---|---|
| `PORT` | Porta HTTP (padrão 4000) |
| `UPLOAD_DIR` | Pasta das imagens anexadas (vazio = `./uploads`; no Docker, `/app/uploads`) |
| `UPLOAD_MAX_MB` | Tamanho máximo de cada imagem em MB (padrão 8) |
| `PRAZO_AVISO_DIAS` | Quantos dias antes do vencimento a equipe é avisada (sino + e-mail) e o prazo aparece como *vence em breve* (padrão 2; 0 = só no dia) |
| `POSTGRES_USER` / `POSTGRES_PASSWORD` | Usuário e senha do banco criado pelo Docker. Defina a senha **antes** da primeira subida: depois que o volume existe, trocar aqui não muda a senha do banco |
| `PORTA_EXTERNA` | Porta do PC onde o sistema fica acessível no Docker (padrão 4000) |
| `HOST` | Interface de escuta. Vazio = todas (acessível pela rede); `127.0.0.1` = só esta máquina |
| `APP_URL` | Endereço público, usado nos links dos e-mails |
| `SESSION_SECRET` | Segredo da sessão (texto longo e aleatório) |
| `COOKIE_SECURE` | `true` quando estiver em HTTPS |
| `DATABASE_URL` | Conexão PostgreSQL |
| `ADMIN_NOME` / `ADMIN_EMAIL` / `ADMIN_SENHA` / `ADMIN_CPF` | Administrador inicial, criado **só na primeira instalação** (quando não existe nenhum admin) |
| `SMTP_HOST` / `SMTP_PORT` / `SMTP_SECURE` / `SMTP_USER` / `SMTP_PASS` / `SMTP_FROM` | Envio de e-mails (sem `SMTP_HOST` = modo simulado) |
| `VOALLE_BASE_URL` / `VOALLE_AUTH_URL` | Endereços da API (base vazia = integração desligada) |
| `VOALLE_CLIENT_ID` / `VOALLE_CLIENT_SECRET` | Client Id/Secret do usuário **Integrador** (*Suíte / Configurações / Usuários*) |
| `VOALLE_SYNDATA` | Chave da instalação (*Suíte / Configurações / Parâmetros > Integração/Mapa*) |
| `VOALLE_SCOPE` | Escopo do token (padrão `syngw`) |
| `VOALLE_TIMEOUT_MS` | Tempo máximo de cada chamada (padrão 20000) |
| `VOALLE_TIPO_PADRAO` | Tipo de solicitação pré-selecionado (ex.: `1071` = SIS99 Demandas Gerais/Melhorias) |
| `VOALLE_SLA_PADRAO` | SLA usado em toda solicitação (padrão `99` = Manual, envia o prazo da última triagem) |
| `VOALLE_LOCAL_PADRAO` | Local de atendimento pré-selecionado (ex.: `1` = MAIS INTERNET) |
| `VOALLE_MOTIVO_ENCAMINHAMENTO` | Motivo usado ao definir o responsável (padrão `1034` = ENC - Realizar Serviço) |
| `VOALLE_STATUS_ENCAMINHAMENTO` | Status aplicado ao definir o responsável (padrão `2` = Andamento) |
| `VOALLE_STATUS_CONCLUSAO` | Status aplicado na Voalle quando a demanda é concluída: `4` = Encerramento (padrão), `3` = Fechamento, `0` = só registra o relato da solução |
| `VOALLE_STATUS_CANCELAMENTO` | Status aplicado na Voalle quando uma demanda com solicitação **aberta** é excluída (lixeira): `8` = Cancelamento (padrão); `0` = só registra o relato da exclusão, sem mudar o status |
| `ALERTA_DISCO_PCT` / `ALERTA_DISCO_CRITICO_PCT` | % de disco usado que gera alerta de atenção / crítico aos administradores (padrão 80 / 90; seção 3.7) |
| `ALERTA_MEMORIA_PCT` | % de memória em uso, em duas medições seguidas, que gera alerta (padrão 90) |
| `ALERTA_PREVISAO_DIAS` | Avisa se, no ritmo atual, o disco chega ao limite crítico em até N dias (padrão 60) |
| `BACKUP_DESTINO` | Pasta do servidor onde `scripts/backup-vm.sh` grava o backup diário (padrão `/var/backups/mais-system`). Não é lida pelo sistema, só pelo script ([docs/INSTALACAO.md](docs/INSTALACAO.md), parte I) |
| `BACKUP_DONO` | Usuário do Linux que vira dono da pasta de backups, para o PC baixar por SSH (vazio = fica com o root) |
| `BACKUP_DIAS` | Dias de backup guardados no servidor (padrão 30). Vale também para as cópias feitas antes de restaurar (tela *Administração > Backup*) |
| `COMPOSE_PROFILES` | `atualizacao` liga o **atualizador automático** pelo GitHub (só no servidor; seção 11). Vazio = desligado |
| `ATUALIZAR_INTERVALO` | Segundos entre as consultas ao GitHub (padrão 120) |
| `ATUALIZAR_RAMO` | Ramo acompanhado (padrão `main`) |
| `ATUALIZAR_GIT_TOKEN` | Só para repositório privado: token do GitHub com leitura do conteúdo (vazio = repositório público) |
| `VOALLE_ABERTURA_AUTOMATICA` | `true` (padrão): toda demanda nova abre protocolo na Voalle. `false`: só pelo botão *Enviar para a Voalle* |

---

## 13. Segurança

- Senhas com hash **bcrypt**; mínimo de 8 caracteres.
- Login: sessão regenerada ao entrar e limite de **10 tentativas erradas a cada 15 minutos por IP**.
- Cadastro público (`/cadastro`): só cria um **pedido**; o acesso depende da aprovação de quem tem a função *Usuários*, que pode trocar o perfil escolhido. Limite de **5 pedidos por hora por IP**; senha guardada só como hash e apagada do pedido na decisão; o e-mail aos administradores não leva o CPF.
- Cookie de sessão `httpOnly`, `sameSite=lax` e `secure` opcional. Duração: 10 horas.
- **CSRF:** todo formulário POST leva um token da sessão. Sem ele, a requisição é recusada.
- Permissões checadas **no servidor** em cada rota (não só escondendo botões), pelas funções do perfil de acesso, lidas do banco a cada requisição (mudar um perfil vale na hora). Sempre sobra pelo menos um usuário ativo capaz de administrar usuários e perfis.
- Todo texto exibido é escapado pelo EJS (`<%= %>`), inclusive nos e-mails.
- Consultas SQL sempre parametrizadas.
- Imagens:
  - aceitas só por **assinatura real** (JPG/PNG/GIF/WEBP), com limite de tamanho e quantidade;
  - gravadas com nome aleatório;
  - entregues com checagem de acesso e cabeçalhos `nosniff` e `Content-Security-Policy`.
- Modelos de apresentação: só `.pptx`/`.potx` de verdade, até 30 MB (200 MB depois de aberto), sem macros; gravados com nome aleatório e entregues só a quem pode usar.
- **Apresentações salvas:** cada pessoa só abre as próprias, e só usa as próprias pastas (checado em toda rota). O link público começa desligado, usa um código aleatório, só abre com quem criou ativo, não aparece em buscadores e entrega só os slides visíveis já desenhados: nunca os dados guardados, os slides ocultos nem as fotos fora deles. Apontamentos e eventos internos nunca entram. As fotos têm o conteúdo conferido e só aceitam JPG e PNG.
- Notificações: cada usuário só vê, abre e apaga as próprias.
- **Formulários:** cada pessoa só abre os próprios e os compartilhados com ela (checado em toda rota). O link público usa um código aleatório (`/f/<código>`), pode ser trocado, e as respostas anônimas não guardam usuário nem IP. Envio público com CSRF, campo isca contra robôs e limite por computador. A planilha neutraliza células que começam com `=`, `+`, `-` ou `@` (para o Excel não executar fórmula).
- Credenciais só no `.env`. Os logs da Voalle mascaram senhas e tokens.

---

## 14. Rotas (referência técnica)

| Método | Rota | Acesso | Descrição |
|---|---|---|---|
| GET/POST | `/login` | público | Tela e envio do login |
| GET/POST | `/cadastro` | público (logado volta para `/`) | Tela e envio do pedido de cadastro (`nome`, `email`, `cpf`, `perfil_id`, `equipe_id`, `senha`, `confirmar`) |
| POST | `/logout` | logado | Sair |
| GET | `/conta` · POST `/conta/senha` | logado | Minha conta / trocar senha |
| POST | `/conta/tema` | logado | Tema da interface (`tema` = `auto`/`claro`/`escuro`); com `Accept: application/json` responde JSON, senão volta à página |
| GET | `/` | logado | Redireciona para Demandas da equipe (`/painel`: quem atende, supervisiona ou tem *Ver todas as demandas*) ou Meus chamados |
| GET | `/demandas/nova` · POST `/demandas` | função *Abrir chamados* | Abrir chamado. Atendente/admin com `modo=atendimento`: `equipe_atendimento` (uma das equipes em que atende; sem ela, a principal), `solicitante_id` (id, `externo` + `solicitante_nome` ou `nenhum`), `solicitante_equipe_id`, `enviar_voalle=on`. `equipe_id` só aceita equipes que recebem chamados |
| POST | `/demandas/:id/editar` | equipe destino com *Editar título e descrição*, ou quem acompanha com *Editar dados das demandas* | Edita `titulo` (até 200) e `descricao`, só sem protocolo na Voalle. Evento `edicao` |
| POST | `/demandas/:id/solicitante` | equipe destino, ou quem acompanha com *Editar dados das demandas* | Definir/alterar o solicitante: `solicitante_id` (id ou `externo` + `solicitante_nome`), `solicitante_equipe_id`, `motivo` (opcional). Evento `solicitante` + relato na Voalle |
| GET | `/demandas/minhas` | função *Abrir chamados* | Meus chamados (`?status=&q=&pagina=N&por_pagina=5\|10\|20\|25\|50\|100`) |
| GET | `/demandas/todas` · `/demandas/supervisao` · `/demandas/todas/dashboards` · `/demandas/supervisao/dashboards` | logado | Endereços antigos: redirecionam para `/painel` e `/painel/dashboards`, com os filtros do endereço |
| GET | `/demandas/:id` | dono/equipe destino/*Ver todas as demandas*/supervisor | Detalhe (eventos internos só para a equipe, os supervisores dela e quem tem *Ver e registrar apontamentos internos*) |
| POST | `/demandas/:id/comentarios` | dono/equipe/*Ver todas as demandas*/supervisor | Comentário (multipart: `imagens` + `legenda_N`). De quem acompanha, avisa o solicitante e a equipe |
| POST | `/demandas/:id/apontamentos` | equipe destino ou *Ver e registrar apontamentos internos* | Apontamento interno |
| POST | `/demandas/:id/checklist/:acao` | equipe destino | Checklist em JSON, com CSRF no cabeçalho: `criar` (`texto`), `marcar` (`item`, `feito=1\|0`), `editar` (`item`, `texto`), `excluir` (`item`). Devolve `itens` |
| POST | `/demandas/:id/lembretes` · `/lembretes/:lembrete/alternar` · `/lembretes/:lembrete/excluir` | equipe destino ou quem acompanha (só os próprios) | Cria (`mensagem`, `intervalo`, `unidade`, `repetir=on`; só com a demanda aberta) / desativa ou ativa / exclui um lembrete |
| POST | `/demandas/:id/triagem` | equipe destino | Triagem |
| POST | `/demandas/:id/assumir` | equipe destino | Assumir |
| POST | `/demandas/:id/andamento` | equipe destino | Novo andamento (`integrar_voalle=1` ao concluir uma demanda sem protocolo: integra à Voalle antes de encerrar). Com `status_id=transferencia`, é a transferência (linha abaixo) |
| POST | `/demandas/:id/transferir` | equipe destino, supervisor da equipe que recebeu ou quem acompanha com *Transferir demandas* | Transferência (multipart: `equipe_destino`, `responsavel_destino` opcional, `texto` = motivo, `imagens`). Evento `transferencia` + relato na Voalle |
| POST | `/demandas/:id/reabrir` | equipe destino | Reabrir |
| GET | `/painel` | função *Atender demandas*, supervisor ou *Ver todas as demandas* | Demandas da equipe: **das equipes da pessoa** (com *Ver todas as demandas*, de todas) (atende + supervisiona; `?equipe=<id>&responsavel=todos\|sem\|<id>&status=abertas\|vencidas\|a_vencer\|encerradas\|entregues_atraso\|todas\|<id>&tipo=<id>&categoria=<id>&solicitante=<id>&ordem=prazo\|recentes\|antigas\|prioridade&q=&pagina=N&por_pagina=5\|10\|20\|25\|50\|100`; `por_pagina` fica guardado para a pessoa) |
| GET | `/painel/kanban` | função *Atender demandas* | Kanban **individual**: demandas das equipes em que atende de que o usuário é o responsável. Período no endereço (ou `periodo_aplicado=1`, vazio = limpar) fica guardado; sem nada no endereço, vale o último guardado |
| POST | `/painel/kanban/preferencias` | função *Atender demandas* | Guarda a ordenação de uma coluna (`coluna`, `ordem`) e/ou a busca rápida (`busca`) do usuário; responde JSON |
| POST | `/painel/kanban/ordem` | função *Atender demandas* | Salva a ordem de uma coluna (`ids=1,2,3`) ou, com `ordem=prazo\|prioridade\|recentes`, a dos cards de um mesmo grupo (só demandas da equipe de que o usuário é o responsável; responde JSON) |
| GET | `/painel/dashboards` | função *Dashboards* (com equipe), supervisor ou *Dashboards de todas as equipes* | Dashboards **das equipes da pessoa** (com *Dashboards de todas as equipes*, de todas) (`?equipe=<id>&agrupamento=semanal\|mensal\|anual&de=AAAA-MM-DD&ate=AAAA-MM-DD&status=todos\|abertas\|encerradas\|<id do andamento>&entrega=todas\|em_dia\|atrasada\|sem_prazo&responsavel=todos\|sem\|<id do usuário>`; `periodo=` antigo ainda funciona) |
| POST | `/voalle/demandas/:id/enviar` | equipe destino | Envio à Voalle com os dados da triagem (só depois da triagem; reenvio exige `confirmar_reenvio=on`). O GET antigo só redireciona para a demanda |
| POST | `/voalle/demandas/:id/status` | equipe destino | Consulta de status |
| GET | `/admin` | alguma função de Administração | Abre a primeira área liberada |
| GET | `/admin/usuarios/cadastros` | função *Usuários* | Cadastros pendentes e as últimas decisões |
| POST | `/admin/usuarios/cadastros/:id/aprovar` | função *Usuários* | Aprova e cria o usuário (`nome`, `email`, `cpf`, `perfil_id`, `equipe_id` principal, `equipe_ids` repetido; responde JSON com `x-resposta: json`) |
| POST | `/admin/usuarios/cadastros/:id/recusar` | função *Usuários* | Recusa (`motivo` opcional) |
| GET | `/admin/usuarios/lixeira` | função *Usuários* | Lixeira de usuários e o registro dos excluídos definitivamente (restaurar, excluir do histórico e remover registro voltam para cá) |
| GET/POST | `/admin/usuarios`, `/admin/usuarios/:id` | função *Usuários* | Lista / cria (`nome`, `email`, `cpf`, `perfil_id`, `equipe_id` principal, `equipe_ids` repetido, `senha`) / edita (+ `ativo=on`; `senha` vazia = manter) |
| GET/POST | `/admin/perfis`, `/admin/perfis/:id` | função *Perfis de acesso* | Lista / cria / edita (`nome`, `descricao`, `funcoes` repetido) |
| POST | `/admin/perfis/:id/excluir` | função *Perfis de acesso* | Exclui um perfil sem usuários |
| GET/POST | `/admin/equipes`, `/admin/equipes/:id` | função *Equipes* | Equipes: cria / edita (`nome`, `ativo=on`, `recebe_chamados=on`, `voalle_abertura_automatica=on`, `supervisores` repetido; com `integrantes_campo=1`, `integrantes` repetido = a lista completa; com `voalle_campo=1`, `voalle_tipo_id`, `voalle_sla_id`, `voalle_local_id`). Responde JSON com `x-resposta: json` |
| GET | `/admin/setores` | login | Endereço antigo: leva para `/admin/equipes` |
| GET/POST | `/admin/categorias`, `/admin/categorias/:id` | função *Categorias* | Categorias (`?verificar=1` mostra a situação dos códigos de matriz na Voalle) |
| GET/POST | `/admin/andamentos`, `/admin/andamentos/:id` | função *Tipos de andamento* | Tipos de andamento |
| GET | `/admin/servidor` · POST `/admin/servidor/verificar` | função *Servidor* | Saúde do servidor / medir agora |
| GET | `/admin/manutencao` | função *Manutenção* | Lembrete de manutenção: situação, instruções e configuração (seção 3.9) |
| POST | `/admin/manutencao/config` | função *Manutenção* | Salva `ativo=on`, `dias` (1–365) e `pasta` |
| POST | `/admin/manutencao/ignorar` | função *Manutenção* | Ignora o lembrete por N dias, para quem clicou (`voltar` = tela de volta) |
| GET | `/admin/backup` | função *Backup* | Tela de backup (seção 3.8) |
| GET | `/admin/backup/baixar` | função *Backup* | Gera e baixa o backup .zip |
| GET | `/admin/backup/copias/:nome` | função *Backup* | Baixa uma cópia feita antes de restaurar |
| POST | `/admin/backup/restaurar` | função *Backup* | Restaura um .zip (multipart: `arquivo` + `confirmacao=RESTAURAR`; CSRF no cabeçalho `x-csrf-token`). Responde JSON; com sucesso, encerra todas as sessões e manda para `/login?restaurado=1` |
| POST | `/demandas/:id/excluir` | função *Excluir demandas* na equipe destino, ou quem acompanha com *Editar dados das demandas* | Move para a lixeira (`motivo` + `confirmacao` = nº da demanda) |
| GET | `/painel/excluidas` | função *Atender demandas* | Lixeira e excluídas definitivamente das equipes em que atende (`?equipe=<id>`; `/admin/excluidas` redireciona para cá) |
| GET | `/apresentacoes` · `/apresentacoes/gerar` | função *Apresentações* + ver *Demandas da equipe* | Início, com `pasta` (número) / baixa o `.pptx`. `/apresentacoes/nova` (tela *Nova apresentação*) usa os mesmos parâmetros, mais `nome` e `pasta`: `periodo` (`mes:AAAA-MM`, `ano:AAAA`, `datas` com `de` e `ate`, `todo`), `base` (`abertura`, `conclusao`, `prazo`), `equipe`, `responsavel`, `status`, `tipo`, `categoria`, `solicitante`, `modelo`, `titulo`, `agrupar` e, com `f=1`, `resumo`, `graficos`, `lista`, `fichas` (`1`). Sem demandas: 422 |
| GET | `/apresentacoes/exemplo` · `/apresentacoes/modelos/:id/baixar` | função *Apresentações* | Exemplo com marcadores / arquivo do modelo |
| POST | `/apresentacoes/modelos` · `/:id` · `/:id/excluir` | função *Apresentações* (mudar e excluir: quem importou) | Importa (multipart, CSRF no cabeçalho) / nome, `para_todos`, `capa`, `conteudo`, `fim`, `fixos` (números dos slides), `rodape` / exclui. Respondem JSON |
| POST | `/apresentacoes/nova` | função *Apresentações* + ver *Demandas da equipe* | `consulta` = os parâmetros da tela. Cria a apresentação e abre o editor |
| GET | `/apresentacoes/:id/editar` · `/galeria` · `/apresentar` · `/baixar` · `/foto/:foto` | quem criou | Editor / modelos de slide (JSON) / tela cheia / `.pptx` / foto |
| POST | `/apresentacoes/pastas` · `/pastas/:id` · `/pastas/:id/excluir` | quem criou a pasta | Cria / renomeia (`nome`) / exclui a pasta, sem excluir as apresentações |
| POST | `/apresentacoes/:id/nome` · `/:id/pasta` | quem criou | Renomeia (`nome`) / muda de pasta (`pasta`, só pasta da própria pessoa; vazio = sem pasta) |
| POST | `/apresentacoes/:id/slides` · `/fotos` · `/dados` · `/link` · `/excluir` | quem criou | Grava título e slides (409 se mudou em outra aba) / envia fotos (`imagens`) / lê os dados de novo (`periodo`, `de`, `ate`, `base`) / `acao`: `ligar`, `desligar`, `novo` / exclui com as fotos. JSON, menos o último |
| GET | `/apresentacao/:token` · `/apresentacao/:token/foto/:id` | público, com o link ligado | Apresentação na tela / foto de um slide visível. Fora disso: 404 |
| GET | `/agenda` | função *Agenda* | Calendário (`?dia=AAAA-MM-DD` escolhe o mês e o dia; `?evento=<id>` abre um compromisso) |
| POST | `/agenda` · `/agenda/:id` · `/agenda/:id/excluir` | função *Agenda* (alterar e excluir: só quem criou) | Cria / edita (`titulo`, `dia_inteiro=on`, `data_inicio`, `hora_inicio`, `data_fim`, `hora_fim`, `local`, `descricao`, `avisos` e `convidados` repetidos) / exclui |
| POST | `/agenda/:id/sair` | convidado | Sai do compromisso |
| GET | `/organizacao` | função *Organização pessoal* | Organização pessoal (cria as listas iniciais no primeiro acesso). `?cartao=<id>` abre o cartão |
| GET · POST | `/formularios` | função *Formulários* | Lista / cria um formulário novo |
| GET | `/formularios/:id` · `/respostas` · `/resumo` · `/evolucao` · `/configuracoes` | função + dono ou compartilhado | Abas do formulário (`/respostas?pagina=N`; `?pesquisa=N` em Respostas e Resumo mostra uma pesquisa anterior; `/resumo?separar=equipe` ou `?separar=<id da pergunta>` separa os indicadores por tópico; `/evolucao?ver=geral|t:<tópico>|p:<id da pergunta>&a=N&b=M`) |
| GET | `/formularios/:id/respostas.csv` | função + dono ou compartilhado | Planilha das respostas da pesquisa atual ou de `?pesquisa=N` (CSV com `;` e BOM) |
| POST | `/formularios/:id/concluir` · `/reabrir` | função + dono ou compartilhado | Conclui a pesquisa atual (guarda o resultado, para de aceitar) / começa a próxima do zero |
| POST | `/formularios/:id/salvar` | função + dono ou compartilhado | Salvamento automático do editor (JSON: `titulo`, `descricao`, `campos`; CSRF no cabeçalho) |
| POST | `/formularios/:id/imagem` · `/banner/remover` | função + dono ou compartilhado | Envia imagem (multipart `imagens`; `banner=1` vira o banner) / tira o banner. Responde JSON |
| POST | `/formularios/:id/configuracoes` · `/duplicar` · `/respostas/:rid/excluir` | função + dono ou compartilhado | Configurações / cópia / excluir uma resposta |
| POST | `/formularios/:id/compartilhar` · `/compartilhar/:uid/remover` · `/novo-link` · `/respostas/excluir-todas` · `/excluir` | só o dono | Compartilhamento, link novo, excluir respostas e excluir o formulário |
| GET · POST | `/f/:token` | público (ou logado, se exigir login) | Formulário para responder / envio da resposta |
| GET | `/f/:token/enviado` · `/f/:token/img/:id` | público | Confirmação depois de enviar / imagens do formulário |
| GET | `/organizacao/estado` · `/organizacao/arquivados` · `/organizacao/cartoes/:id` | função *Organização pessoal* (só os próprios itens; nos cartões compartilhados: `cartao-concluir`, `check-marcar`, `comentario-criar`, `comentario-excluir` e `cartao-sair`) | JSON: quadro, itens arquivados e comentários/atividade de um cartão |
| POST | `/organizacao/:acao` | função *Organização pessoal* (só os próprios itens; nos cartões compartilhados: `cartao-concluir`, `check-marcar`, `comentario-criar`, `comentario-excluir` e `cartao-sair`) | Alterações em JSON, com CSRF no cabeçalho `x-csrf-token`. Ações: `lista-criar`, `lista-renomear`, `lista-cor`, `lista-ordem`, `lista-arquivar`, `lista-restaurar`, `lista-excluir`, `cartao-criar`, `cartao-titulo`, `cartao-descricao`, `cartao-cor`, `cartao-datas`, `cartao-concluir`, `cartao-mover`, `cartao-arquivar`, `cartao-restaurar`, `cartao-excluir`, `cartao-etiqueta`, `cartao-membro`, `check-criar`, `check-marcar`, `check-editar`, `check-excluir`, `comentario-criar`, `comentario-excluir`, `etiqueta-criar`, `etiqueta-editar`, `etiqueta-excluir`. Devolve o quadro atualizado; item de outra pessoa = 404 |
| POST | `/painel/excluidas/:id/restaurar` · `/painel/excluidas/:id/apagar` | função *Excluir demandas*, equipe | Restaurar / excluir definitivamente |
| POST | `/painel/excluidas/registro/:id/remover` | função *Excluir demandas*, equipe | Remove registro de exclusão definitiva |
| POST | `/admin/usuarios/:id/restaurar` · `/admin/usuarios/:id/apagar` | função *Usuários* | Restaurar da lixeira / excluir do histórico |
| POST | `/admin/equipes/:id/voalle` | função *Equipes* | Endereço antigo: volta para `/admin/equipes` (o tipo/SLA fica na etapa Voalle do modal da equipe) |
| POST | `/admin/usuarios/excluidos/:id/remover` | função *Usuários* | Remove registro de usuário excluído |
| POST | `/admin/usuarios/:id/excluir` | função *Usuários* (não a própria conta) | Move o usuário para a lixeira de usuários |
| GET | `/notificacoes` (`?filtro=nao-lidas`) | logado | Central de notificações |
| GET | `/notificacoes/contagem` | logado | Nº de não lidas (JSON, usado pelo sino). Com `?desde=<id>`, também `novas` (não lidas depois dessa id, viram aviso na tela) e `ultima` (maior id) |
| GET | `/avisos` · POST `/avisos/:chave/visto` · `/avisos/:chave/desativar` | logado (só os próprios) | JSON: avisos de tela na hora de aparecer (`lembrete-<id>`, `agenda-<id>`) / confirma / desativa. CSRF no cabeçalho `x-csrf-token` |
| GET | `/notificacoes/menu` | logado | Só o menu do sino (HTML), para trocar sem recarregar a página (`?voltar=` = página aberta) |
| POST | `/notificacoes/:id/ir` | logado (dono) | Marca como lida e abre a demanda |
| POST | `/notificacoes/:id/lida` · `/notificacoes/:id/excluir` | logado (dono) | Alterna lida / exclui |
| POST | `/notificacoes/ler-todas` · `/excluir-lidas` · `/excluir-todas` | logado | Ações em massa |
| GET | `/anexos/:id` | dono (se não interno) / equipe destino | Imagem anexada |

---

## 15. Testes e verificação

- `npm run check`: carrega todos os módulos e renderiza **todas as telas** com dados de exemplo (perfil de equipe e de solicitante), incluindo Kanban e Dashboards, e gera três apresentações `.pptx` completas (padrão, com marcadores e modelo sem marcadores), conferindo que nada cobre o logo e os selos do padrão. Monta também uma apresentação editada com um slide de cada modelo da galeria e confere que o `.pptx` e a tela têm os mesmos slides. Não precisa de banco. Rode antes de cada entrega.
- Versão 1.74.0 validada num banco temporário com demandas de 2024 a 2026, num navegador controlado por script e no PowerPoint: os totais dos comparativos batem com a contagem direta no banco (mês e ano até o mesmo dia); os quatro tipos, a troca de anos e trimestres e o texto do gráfico editado; todos os gráficos abriram no PowerPoint sem reparo e iguais à tela. O `npm run check` confere as contas com mês em andamento, ano que começou no meio e o que não dá para comparar.
- Versão 1.73.0 validada num banco temporário, num navegador controlado por script e no PowerPoint: os 452 textos editáveis de uma apresentação completa recebem o clique; título, etiqueta, subtítulo, número, legenda, célula, título e nomes de gráfico, passo e texto com lista editados no slide, com Enter, Esc, Tab e desfazer; o texto mudado sai igual na tela, no link público e no `.pptx`, sem marcas do editor; dado novo descarta o texto antigo; nome, pastas (criar, mover, arrastar, renomear, excluir) e recusa de mexer nas de outra pessoa; temas claro e escuro e celular. O `npm run check` confere as trocas nas duas saídas.
- Versão 1.72.0 validada num banco temporário, num navegador controlado por script e no PowerPoint: criar, editar, duplicar, ocultar, arrastar, excluir, desfazer, fotos, troca de período, duas abas e exclusão com as fotos; link desligado, trocado, com slide oculto ou com o dono inativo não mostra nada; outro usuário não abre; a apresentação editada e um slide de cada modelo abriram no PowerPoint sem reparo e iguais à tela.
- Versão 1.71.0 validada num banco temporário, num navegador controlado por script e no PowerPoint: no Kanban, arrastar, Alt + ↑/↓ e o menu do card só trocam cards do mesmo prazo ou da mesma prioridade, a arrumação volta ao recarregar, a *Minha ordem* não muda, demanda de outro responsável e ordenação inválida são recusadas; nas apresentações, os números batem com a tela *Dashboards* e os gráficos novos abrem sem reparo no padrão e num modelo importado.
- Versão 1.70.0 validada num banco temporário (filtros, mês a mês por abertura, conclusão e prazo, lixeira fora, importação, slides fixos e espaço no pé) e no PowerPoint: o arquivo abre sem reparo, com as animações reconhecidas.
- Versão 1.69.0 validada no Docker local e no PowerPoint: 34 verificações no servidor (recorte de equipe, lixeira, período no fuso de São Paulo, filtros, apontamento interno fora, importação, arquivo inválido, compartilhamento e exclusão de modelos) e as apresentações geradas abertas no PowerPoint com sete modelos (padrão, com marcadores, fundo em imagem, 4:3 `.potx`, tema escuro, tabela própria e títulos longos).
- Versão 1.61.0 validada no Docker local com um formulário de teste (8 perguntas de nota em 3 tópicos, lista *Departamento*, 4 respostas com login; apagado depois): os três indicadores batem com a conta à mão (média das médias, 3,75 = *Atenção*); *Separar por* Departamento troca só a tabela, sem recarregar e sem tirar o foco do campo, com *Sem resposta* e a linha *Todas as respostas*; *Equipe de quem respondeu* agrupa pela equipe principal; valor inválido em `?separar=` é ignorado; no editor, o campo *Tópico* aparece em cada pergunta de nota com as sugestões dos outros tópicos; o salvamento junta espaços, corta em 60 caracteres e ignora tópico vazio ou em pergunta que não é de nota; classificação no limite (4,495 = Excelente, 4,494 = Bom).
- Versão 1.63.1 validada no Docker local: o seletor mostra 5, 10, 20, 25, 50 e 100; o padrão é 5 (*1–5 de 64*, *Página 1 de 13*), também para quem tinha 30 guardado; 25 escolhido fica guardado; *Meus chamados* guarda 10 à parte; `?por_pagina=30` é ignorado e mantém o valor guardado. No Edge (pelo DevTools), escolhendo no seletor em foco: 20, 10 e 100 trocam a lista na hora (20, 10 e 64 linhas, *1–20/1–10/1–64 de 64*), sem recarregar, com o endereço atualizado e o foco no seletor; o mesmo em *Meus chamados*.
- Versão 1.59.0 validada no Docker local, num navegador controlado por script (Edge pelo DevTools): pesquisa aplicada ao parar de digitar sem recarregar (foco e texto mantidos, endereço atualizado, etiqueta *Pesquisa*); status mudado com o modal *Filtros* aberto (lista trocada atrás, modal continua aberto); X da etiqueta tira só aquele filtro; Dashboards (agrupamento e status trocam indicadores e gráficos sem recarregar); Kanban (atalho de período aplica e o modal volta aberto; *Limpar período*); Meus chamados; notificação criada no banco apareceu em até 15 s como aviso com *Abrir*, contador, título da aba e menu do sino, com o texto digitado num comentário intacto.
- Versão 1.58.0 validada no Docker local (sem chamar a Voalle numa demanda; teste com demanda só no sistema, apagada depois): *Ver todas as demandas* abre *Demandas da equipe* com todas as equipes (mesma contagem do banco) e o filtro por equipe, *Dashboards* de todas as equipes, Kanban recusado e endereços antigos redirecionando com os filtros; supervisores atuais viraram integrantes na migração e não saem ao salvar os integrantes sem eles; transferência T.I → Marketing (com pessoa), Marketing → Suporte (sem pessoa, quem transferiu volta para a lista), Suporte → T.I e, pelo supervisor, para outra pessoa da mesma equipe, com eventos e notificações certos; recusas sem motivo, pessoa de outra equipe, mesma equipe sem outra pessoa, equipe que não recebe chamados, supervisor de outra equipe e *Ver todas as demandas* sem ser supervisor (403); supervisor não registra andamento comum (403). O novo tipo de evento entrou em todas as regras `eventos_tipo_check` do schema (o esquema roda inteiro a cada início).
- Versão 1.57.0 validada no Docker local (sem chamar a Voalle): seletor e modal em etapas conferidos em captura de tela (lista, Detalhes, Integrantes, Voalle, seletor de supervisores e de equipes do usuário, com a principal fora das outras); incluir integrante; criar equipe com supervisor e integrante; tirar quem tinha esta como principal (a principal passa para a outra equipe); recusas ao tirar quem atende e ficaria sem equipe que recebe chamados, quem ficaria sem equipe e o próprio admin; tipo sem SLA e supervisor inválido recusados sem consultar a Voalle; endereço antigo da Voalle redireciona.
- Versão 1.56.0 validada no Docker local (sem chamar a Voalle): lista e dashboards de quem atende em 3 equipes e supervisiona as 3 batem com a contagem direta no banco (todas e por equipe; equipe inválida no filtro vira *Todas*); supervisor que não atende vê só a equipe supervisionada (lista e dashboards), recebe *Acesso negado* no Kanban, nas Excluídas e ao reordenar o Kanban; quem não atende nem supervisiona recebe *Acesso negado* em Demandas e Dashboards; endereços antigos da supervisão redirecionam; atendimento registrado na equipe escolhida (equipe em que não atende cai na principal); Kanban reordena demandas de duas equipes; Excluídas filtra por equipe.
- Versão 1.55.0 validada no Docker local (PostgreSQL real, sem chamar a Voalle): migração dos 8 setores (Sistemas → Sistemas (T.I), Suporte → Suporte, os outros viraram equipes sem *Recebe chamados*, com as pessoas e a equipe do solicitante nos chamados antigos); *Abrir chamado* recusa equipe que não recebe chamados; chamado de membro de equipe sem abertura automática fica só no sistema; supervisor só do lado de quem pediu vê e comenta, mas não vê apontamentos nem faz triagem, e recebe *Acesso negado* em demanda de outra equipe; supervisor da equipe que recebe vê e registra apontamento; filtros de origem e dashboards da supervisão; quem não supervisiona recebe *Acesso negado*; validações de equipe no cadastro de usuário, no pedido de cadastro e na equipe (nome repetido, tirar *Recebe chamados* da própria equipe); registro de atendimento e troca de solicitante com a equipe do solicitante.
- Versão 1.37.0 validada de ponta a ponta (PostgreSQL + Voalle simulada, 28 verificações): cadastro de usuário por fetch (CPF inválido, e-mail repetido e atendente sem equipe respondem 422 com a mensagem e não criam nada; dados válidos criam e mostram *Usuário criado.*; sem JavaScript continua redirecionando); edição de título e descrição (só admin, recusada para atendente e solicitante, limite de 200 caracteres, *Nada foi alterado*, evento visível com o título anterior, aviso ao solicitante, bloqueada com protocolo); e o fluxo da 1.36.0 com a Voalle falhando no relato (erro guardado, modal com o motivo, conclusão recusada sem confirmar e aceita confirmando, erro apagado quando a triagem é refeita com sucesso). No navegador (Edge): com CPF inválido a página não recarrega, o aviso aparece acima do formulário e todos os campos (inclusive a senha) continuam preenchidos; corrigindo, o usuário é criado. Edição pelo menu ⋯ com o modal preenchido. Sem erros de JavaScript. As suítes da 1.15, 1.32 e 1.35 passaram de novo.
- Versão 1.35.0 validada de ponta a ponta (PostgreSQL + navegador, 13 verificações): ordenação de cada coluna, busca e período voltam ao abrir o Kanban de novo; trocar substitui; limpar o período não mexe na ordenação; preferências são de cada usuário; ordenação inválida e pedido sem CSRF recusados. No navegador: escolhas feitas num navegador aparecem em **outro perfil de navegador** entrando pelo menu, e limpar vale nos dois.
- Versão 1.34.0 validada de ponta a ponta (PostgreSQL + navegador, 17 verificações): tela *Servidor* só para admin e no menu; disco em atenção notifica os admins no sino e por e-mail (atendente não recebe); o mesmo alerta não repete em 24 h; ao piorar para crítico, avisa na hora; notificação abre a tela *Servidor*; memória alta só alerta na segunda medição seguida; com 30 dias de histórico, a previsão calcula os dias até 90% e avisa dentro de 60 dias; uma medição por dia. No navegador: tela sem erros e sem rolagem lateral no celular.
- Versão 1.33.0 validada com um servidor de teste em Docker (projeto separado, pasta clonada no Windows com CRLF): commit novo na origem é aplicado sozinho em cerca de 30 segundos (sistema reconstruído e no ar na versão nova); alteração local na pasta do servidor bloqueia a atualização com um aviso único; mudança no próprio atualizador faz ele se recriar com a pasta certa e continuar atualizando; pasta sem alterações não gera falso "arquivo alterado" por causa do CRLF.
- Versão 1.32.0 validada de ponta a ponta (PostgreSQL + navegador, 15 verificações): botão *Período* e modal na lista e no Kanban; filtros por abertura, conclusão e prazo, combinados e só "a partir de"; fuso de São Paulo (23h30 conta no mesmo dia); datas invertidas corrigidas e inválidas ignoradas; conclusão troca *Em aberto* por *Todas*; Kanban com período mostra finalizadas antigas do período; contador, resumo e *Limpar período* mantendo os outros filtros; no navegador, modal centralizado, atalhos, X descartando e Kanban sem rolagem na página.
- Versão 1.31.0 validada de ponta a ponta (PostgreSQL + Voalle simulada e navegador): o modal abre no meio da tela com a pergunta *"Deseja encerrar mesmo assim?"*, *Sim, encerrar* conclui só no sistema, *Vincular à Voalle* abre e encerra o protocolo, e o X fecha sem concluir.
- Versão 1.30.0 validada de ponta a ponta (PostgreSQL + Voalle simulada, 15 verificações): botão de excluir com o aviso do que vai junto; categoria com subcategoria e item excluída de uma vez (marcada, não apagada); categoria usada em demanda some do cadastro e da triagem e o nome continua na demanda; o mesmo nome pode ser cadastrado de novo; a carga inicial não recria uma categoria padrão excluída; excluir uma subcategoria mantém a principal; atendente não consegue excluir.
- Versão 1.29.0 validada de ponta a ponta (PostgreSQL + Voalle simulada, 7 verificações): sem triagem, *Concluída* fica desabilitada no modal com o motivo; o servidor recusa a conclusão (também em *Integrar e concluir*) e nada chega à Voalle; andamento que não encerra continua livre; depois da triagem, a opção é liberada e a demanda conclui. Os testes das versões anteriores (1.18 a 1.28) foram ajustados para triar antes de concluir e passam.
- Versão 1.28.0 validada de ponta a ponta (PostgreSQL + Voalle simulada, 15 verificações): sem clicar, a tela não muda nem consulta a Voalle; ao verificar, matriz aceita fica *Vinculada*, matriz recusada fica *Erro* com a mensagem da Voalle, código nunca usado fica *Não testada*, sem código, código repetido (erro nas duas), tipo inexistente (consulta a lista de tipos), categoria inativa ignorada, resumo e erro na tela, código corrigido e triado de novo vira *Vinculada*, atendente não acessa. No navegador (Edge): o botão discreto leva à verificação, a tabela cabe na largura, sem erros de JavaScript.
- Versão 1.26.0 validada de ponta a ponta (38 verificações, com as 29 da 1.25): nome **Mais System** no título, no menu e no login; *Meus chamados* com o botão *Abrir chamado* e o menu sem o botão antigo; quem abre vê "Chamado #N aberto" e a equipe vê "Demanda #N"; apontamento interno não chama a Voalle e o solicitante não o vê; exclusão cancela com o status 8 por padrão. As suítes da 1.17 à 1.24 passaram de novo.
- Versão 1.25.0 validada de ponta a ponta (PostgreSQL + Voalle simulada, 29 verificações): histórico com o mais recente em cima e comentário no topo; envio bloqueado sem triagem (botão e servidor); triagem sem o check não envia; botão envia com tipo pelo código da categoria, prioridade pelo peso e prazo da triagem; tipo da equipe quando a categoria não tem código; matriz aplicada depois do envio; código de tipo inexistente vira falha clara; check da triagem envia na hora; sem solicitante não envia; reenvio exige confirmação e cria protocolo novo; exclusão cancela a solicitação aberta (relato com motivo + status), só relato sem `VOALLE_STATUS_CANCELAMENTO`, não mexe em solicitação já encerrada nem em demanda sem protocolo, e exclui mesmo com falha na Voalle. No navegador (Edge, 1366×640): a página não rola, o histórico abre no topo com o evento mais recente, o botão aparece bloqueado com o motivo, sem erros de JavaScript. As suítes da 1.17 à 1.24 passaram de novo.
- Versão 1.24.0 validada de ponta a ponta (PostgreSQL real + Voalle simulada, 15 verificações): opção no cadastro de setores (desligar, criar setor com e sem), pedido de setor sem abertura fica só no sistema sem chamar a Voalle, solicitante não vê nada da Voalle, evento interno para a equipe, botão de envio manual e tela de envio, atendimento em setor sem abertura fica só no sistema mesmo com o check marcado, aviso ao atendente, setor com abertura continua abrindo, *Integrar e concluir* leva à Voalle, religar volta a abrir. No navegador (Edge): tela de setores e, na nova demanda, o check desmarca/trava e o aviso aparece só no setor sem abertura, sem erros de JavaScript. As suítes da 1.20 a 1.22 passaram de novo.
- Versão 1.23.0 validada no navegador (Edge, 3 tamanhos de tela: 1366×640, 1536×730 e 1920×950), com uma demanda de 19 eventos e descrição de 14 linhas e 14 cards no Kanban: a página **não rola** no Kanban nem na demanda, as colunas e o histórico rolam por dentro, todos os botões ficam visíveis, a descrição recolhe e expande sem fazer a página rolar, no celular a página rola normalmente, sem erros de JavaScript. As suítes da 1.19 a 1.22 passaram de novo.
- Versão 1.22.0 validada de ponta a ponta (PostgreSQL real, 14 verificações): menu ⋯ só quando há o que mostrar (atendente sem solicitante não vê; admin vê Excluir), botão *Definir solicitante* só sem solicitante, *Alterar solicitante* no menu depois de definido, triagem/andamento/apontamento em modais, apontamento, triagem e exclusão pelos modais, tema padrão automático, troca por fetch (JSON) e sem JavaScript, tema inválido ignorado, tema por pessoa. No navegador (Edge): tema claro aplicado na hora e salvo, escuro fixo com o sistema operacional claro, menu ⋯, modais de excluir e triagem, pergunta de integração por cima do modal de andamento (o botão não fica travado em "Enviando..."), sem erros de JavaScript. As suítes da 1.20 e 1.21 passaram de novo.
- Versão 1.21.0 validada de ponta a ponta (PostgreSQL real + Voalle simulada, 32 verificações): abertura sem solicitante (só no sistema mesmo com a Voalle marcada, fora de *Minhas demandas*, no Kanban), Voalle recusada sem chamar a API (automática, *Integrar e concluir* e envio manual), validações da troca (setor, nome de fora, só a equipe), definir sem motivo (evento, aviso e *Minhas demandas* da pessoa), trocar com motivo numa demanda com protocolo (relato com de/para e motivo, a anterior deixa de ver), troca sem mudança recusada, integrar depois de definido (CPF da pessoa), dashboard *Sem solicitante*. No navegador (Edge): opção *Sem solicitante* desliga a Voalle e torna o setor opcional, diálogo *Definir solicitante*, sem erros de JavaScript. As suítes da 1.16, 1.19 e 1.20 passaram de novo.
- Versão 1.20.0 validada de ponta a ponta (PostgreSQL real + Voalle simulada, 28 verificações): opção só para equipe, validações (setor, nome de fora, solicitante), pessoa de fora sem Voalle (responsável, setor, *Só no sistema*, nada na Voalle), tela com *Registrada por* e a pergunta de integração, Kanban do atendente, busca pelo nome de fora, pessoa cadastrada com Voalle (CPF dela, setor informado na descrição, aparece em *Minhas demandas*), pessoa de fora com Voalle (CPF de quem registrou), solicitante não força o modo atendimento, concluir só no sistema, reabrir sem ir para a Voalle, **integrar e concluir** (protocolo, solução como relato e encerramento), dashboard por setor informado. No navegador (Edge): troca de modo, campo do nome de fora, diálogo ao concluir e integração, sem erros de JavaScript. As suítes da 1.16 a 1.19 passaram de novo.
- Versão 1.19.0 validada de ponta a ponta (PostgreSQL real): cada atendente vê no Kanban só as demandas de que é responsável (as de outro atendente e as sem responsável não aparecem), assumir leva a demanda para o Kanban de quem assumiu, ninguém reordena demanda de outro responsável, solicitante continua sem acesso.
- Versão 1.18.0 validada de ponta a ponta:
  - servidor (PostgreSQL real, 47 verificações): menu e acesso de todos os perfis, listas e etiquetas iniciais sem duplicar, listas (criar, renomear, cor, ordem, arquivar, restaurar, excluir), cartões (criar, ordem, mover entre listas, título, descrição, cor, datas, concluir), etiquetas, membros, checklist, comentários e atividade, **privacidade** (outro usuário não vê, não edita, não move, não exclui, não lê comentários, não usa etiquetas nem listas alheias), CSRF, ação desconhecida, cores e datas inválidas, nada em demandas nem na Voalle;
  - navegador (Edge, tema escuro, computador e celular): adicionar cartão, concluir pelo círculo, abrir cartão, mostrar detalhes, paleta e hexadecimal, etiquetas, datas, checklist até 100%, comentário, mover pela lista do topo, **arrastar cartão para outra lista**, **arrastar lista**, arquivados e restaurar, sem erros de JavaScript.
- Versão 1.17.0 validada de ponta a ponta (PostgreSQL real): filtro por atendente (uma pessoa, sem atendente, combinado com situação de entrega, id de fora da equipe vira Todos), além das verificações da 1.16.0.
- Versão 1.16.0 validada de ponta a ponta (PostgreSQL real, 17 verificações dos filtros do dashboard): sem filtro, em dia, atrasadas (entregues e abertas vencidas), sem prazo, status em aberto/encerradas/andamento específico/inválido, período personalizado, período longo, limite de 60 pontos com aviso, datas invertidas, anual, filtros combinados com quebras, lista só da janela e só da equipe, separação entre equipes.
- Versão 1.15.0 validada de ponta a ponta (PostgreSQL real, 46 verificações):
  - menu lateral por perfil (atendente, admin, solicitante), equipe no topo, barra de carregamento em todas as telas;
  - Kanban: colunas pelo status (abertura, andamento, conclusão, mudança de etapa do tipo), separação entre equipes, ordem salva e respeitada, outra equipe não reordena, lista inválida/sem CSRF/solicitante recusados, posição zerada ao mudar de status, filtro *Só as minhas*, lixeira fora;
  - avisos de prazo: amanhã (responsável), hoje e vencido (equipe, sem responsável), separação entre equipes, solicitante não recebe, sem repetição, novo aviso quando o prazo muda;
  - dashboards: semanal/mensal/anual, indicadores, série de 12 meses, quebras, separação entre equipes, lixeira fora.

  As suítes de lixeira/usuários, imagens e Voalle (1.10.0 parte 1 e 1.11.0) passaram de novo. Telas conferidas em captura (tema claro, escuro e celular).
- Versão 1.11.0 validada de ponta a ponta (Voalle simulada, 24 verificações):
  - toda demanda abre protocolo pela abertura simplificada (sem configurar a equipe), com solicitante, título e descrição, e busca o assignmentId;
  - triagem aplica a matriz da subcategoria (com tipo) ou da categoria, sem reaplicar quando não muda;
  - conclusão encerra com status 4 e a solução;
  - reabertura depois de encerrada abre novo protocolo com referência e responsável;
  - CPF sem cadastro e ERP sem parâmetro geram falha explicativa; o `success:true` com `status: ERROR` é tratado como erro; sem o parâmetro, o tipo/SLA alternativo da equipe é usado.

  A suíte de imagens/notificações, a de imagens na abertura e a do painel/lixeira de usuários passaram de novo. O envio manual continua funcionando como alternativa.
- Versão 1.10.0 validada de ponta a ponta:
  - Excluídas no painel e lixeira de usuários, 28 verificações: aba com contador; atendente consulta sem botões; admin restaura, apaga e remove; separação entre equipes; usuário na lixeira perde o acesso e libera e-mail/CPF; restaurar devolve tudo (inclusive a senha); aviso quando o CPF foi reaproveitado; excluir do histórico nos dois modos;
  - abertura automática e relatos (Voalle simulada), 24 verificações: configuração por equipe (SLA Manual recusado); abertura com solicitante pelo CPF, tipo, SLA, local e descrição; equipe sem automático não abre; relatos de comentário, triagem (com prazo e categoria), apontamento, andamento (com prazo), suporte, solução e reabertura; assinatura pelo integrador quando o autor não tem usuário de sistema; demanda criada mesmo com falha na Voalle.

  As suítes de equipes/Voalle, imagens/notificações, imagens na abertura e lixeira de demandas (com os novos caminhos) passaram de novo.
- Versão 1.9.0 (lixeira) validada de ponta a ponta com 30 verificações:
  - a demanda some de todas as telas, das imagens e das ações, mas continua no disco;
  - restaurar devolve o histórico e as imagens intactos;
  - excluir definitivamente apaga tudo, inclusive no disco, e deixa o registro;
  - remover registro (de demanda e de usuário);
  - separação entre equipes em todas as ações.

  As suítes de equipes/Voalle, imagens/notificações, exclusão de usuários e imagens na abertura passaram de novo.
- Versão 1.8.0 validada de ponta a ponta:
  - exclusão de usuários, 22 verificações: permissões; os dois modos; demandas voltando para *Sem atendente*; sessão derrubada; login bloqueado; CPF e e-mail reaproveitáveis; histórico legível; demandas da solicitante excluída seguem funcionando; sem reativação;
  - imagens na abertura, 13 verificações: formulário; imagem inválida não cria demanda e mantém o texto; imagens no card Descrição sem repetir no histórico; permissões; notificação.

  As suítes anteriores (equipes/Voalle, imagens/notificações, exclusão de demandas) foram rodadas de novo e passaram.
- Versão 1.7.0 (exclusão) validada de ponta a ponta com 25 verificações:
  - só o admin da própria equipe exclui; atendente, solicitante e admin de outra equipe não;
  - motivo e confirmação obrigatórios, e nada é apagado quando faltam;
  - demanda, histórico, imagens (banco e disco) e notificações apagados;
  - log da Voalle preservado; registro com resumo; aba Excluídas separada por equipe.
- Versão 1.6.0 validada de ponta a ponta (40 verificações) e, de novo, os 39 testes da 1.5.0, todos passando. A 1.6.0 cobre:
  - imagens: várias por comentário, com descrição individual e ordem; só imagem; imagem em apontamento e andamento; acesso por permissão (solicitante não abre imagem interna, outra equipe não abre); recusa de arquivo disfarçado, tipo não aceito, tamanho acima do limite e falta de CSRF, sem deixar lixo no disco;
  - notificações: cada tipo, autor nunca notificado, separação entre equipes, contador, botão Ir, ler todas, excluir uma, excluir lidas e excluir todas;
  - fonte e ícones servidos localmente.
- Versão 1.5.0 validada de ponta a ponta (PostgreSQL real + Voalle simulada, 39 verificações):
  - CPF obrigatório, válido e único;
  - equipes: solicitante escolhe a equipe; admin de Sistemas não vê nem abre demandas do Marketing; Marketing não vê, não atende e não envia demandas de Sistemas; responsável só da mesma equipe;
  - Voalle: solicitante e responsável pelo CPF, prazo = última triagem (SLA Manual), descrição com demanda, suporte de terceiros e solução, troca de responsável ao assumir, relato da solução assinado pelo responsável, envio pelo Marketing, bloqueio quando o CPF não existe na Voalle.
  - Também validado contra o ERP real (só leitura): token, tipos, SLAs, locais, busca de pessoa, consulta de protocolo e motivos/status de encaminhamento.
- Fluxo completo validado na versão 1.0.0 com PostgreSQL real e uma Voalle simulada: login, permissões, cadastros, abertura, triagem, filtros do painel, prazo vencido, andamentos, comentários, apontamento oculto ao solicitante, envio à Voalle com falha, sucesso, renovação de token e bloqueio de duplicidade, consulta de status, log sem segredos, conclusão, reabertura, assumir, CSRF, troca de senha e destinatários dos e-mails.

---

## 16. Status do roteiro e próximas versões

### Fase 1 – Sistema de demandas
| Passo | Situação |
|---|---|
| 1. Tecnologia (Node + Express, PostgreSQL, EJS) | ✅ |
| 2. Banco de dados | ✅ |
| 3. Cadastros iniciais | ✅ (falta a lista oficial de categorias) |
| 4. Login e permissões | ✅ |
| 5. Telas do solicitante | ✅ |
| 6. Telas da equipe | ✅ |
| 7. Histórico (interno x público) | ✅ |
| 8. SMTP e e-mails automáticos | ✅ (falta configurar o SMTP real) |
| 9. Cadastros do admin | ✅ |
| 10. Teste do fluxo completo | ✅ (ambiente de teste) |
| 11. Implantação no servidor interno | ⏳ |

### Fase 2 – Integração Voalle
| Passo | Situação |
|---|---|
| 12. Credenciais e documentação da API | ✅ coleção oficial "API's para Terceiros" + credenciais do integrador |
| 13. Testes das chamadas | ✅ token, listas, busca de pessoa e consulta testados no ERP real (só leitura) |
| 14. Módulo `voalle.js` (token, erros) | ✅ ajustado à API real |
| 15. Campos novos e tabela de log | ✅ |
| 16. Tela de envio | ✅ (desde a v1.25.0, sem formulário: o envio usa os dados da triagem) |
| 17. Protocolo no histórico e no e-mail | ✅ |
| 18. Teste com solicitações reais de baixo risco | ⏳ próximo passo: abrir 1 solicitação de teste (exige CPFs cadastrados) |
| 19. Sincronização automática de status | ⏳ (hoje há a consulta manual; `consultarSolicitacao()` já existe) |

### Próximas versões
- Anexos de outros tipos (PDF, planilhas) e imagens na abertura da demanda.
- Interface em React com componentes MUI de verdade (o MCP do MUI já está configurado).
- Indicadores ainda não incluídos nos dashboards: demandas enviadas à Voalle e exportação dos números para planilha.
- Arrastar cards do Kanban no celular (hoje o arrastar é com mouse ou teclado; no celular a ordem continua visível e a ordenação pelo menu ⋮ funciona).

Já entregues fora do roteiro original: Kanban da equipe, Dashboards (entregas por setor, pessoa, categoria, no prazo × atrasadas, tendência), avisos de prazo próximo/vencido e menu lateral (v1.15.0); filtros do dashboard por período, status e situação de entrega (v1.16.0) e por atendente (v1.17.0); Organização pessoal estilo Trello (v1.18.0); Kanban individual por responsável (v1.19.0); atendimento registrado pelo atendente, com opção de ficar só no sistema e integração ao concluir (v1.20.0); demanda sem solicitante e troca de solicitante com histórico e relato na Voalle (v1.21.0); ações da demanda em modais, menu ⋯ nos dados e tema claro/escuro escolhido por pessoa (v1.22.0); Kanban e demanda sem rolagem na página, com rolagem nas colunas e no histórico (v1.23.0); abertura automática na Voalle ligada/desligada por setor (v1.24.0); envio à Voalle pela triagem e cancelamento na Voalle ao excluir (v1.25.0); nome Mais System e Meus chamados / Abrir chamado (v1.26.0), perfis de acesso configuráveis (funções por perfil).

---

## Como manter este README

Este arquivo é a **documentação oficial do funcionamento** do sistema. A cada alteração no código, no mesmo commit:

1. Atualize as seções afetadas (telas, regras, e-mails, rotas, tabelas, `.env`, permissões...).
2. Atualize o quadro de **status do roteiro** (seção 16), se for o caso.
3. Acrescente uma linha no **Histórico de alterações** abaixo (data, versão e o que mudou).
4. Atualize a data e a versão no topo.

A regra também está registrada em [CLAUDE.md](CLAUDE.md), para que o assistente de código siga isso automaticamente.

---

## Histórico de alterações

| Data | Versão | Alteração |
|---|---|---|
| 30/12/2026 | 1.74.0 | **Apresentações: comparativos.** A apresentação já vem com o crescimento das demandas mês a mês no ano, e o editor ganhou o slide *Comparativo*: mês a mês, ano a ano, total por ano ou dois períodos à escolha (mês, trimestre, semestre ou ano), por abertas, entregues, no prazo ou com atraso. Mês em andamento é comparado com os mesmos dias dos outros. Os gráficos também entram no *Slide livre* (seção 3.12). |
| 30/12/2026 | 1.73.0 | **Apresentações: telas mais limpas e edição clicando no slide.** A tela inicial virou cartões com a capa, organizados em **pastas**; o formulário foi para *Nova apresentação*, com os filtros recolhidos. No editor, saiu o painel de campos: clique em qualquer texto do slide (até números, células e nomes de gráfico) e digite; uma barra só, que muda com o que está escolhido; slides em pastas que recolhem. Cada apresentação tem um **nome** para identificar, separado do título da capa. Tabela nova `apresentacao_pastas` e coluna `apresentacoes.pasta_id` (seção 3.12). |
| 30/12/2026 | 1.72.0 | **Apresentações: editor e link público.** *Criar e editar* guarda a apresentação em *Minhas apresentações* e abre um editor: excluir, duplicar, ocultar, reordenar e desfazer slides; adicionar slides por uma galeria de modelos (fotos, textos, dados e da empresa) e escolher o que entra em cada espaço (texto, foto, número, gráfico ou lista). Fotos entram com a moldura do padrão. Dá para apresentar no navegador, com as animações, mandar por link público (desligado por padrão) e baixar em PowerPoint. *Próximos passos* saiu do padrão e virou modelo de slide. Tabelas novas `apresentacoes` e `apresentacao_fotos` (seção 3.12). |
| 30/12/2026 | 1.71.0 | **Kanban: reordenar dentro do grupo.** Com a coluna ordenada por prazo, prioridade ou mais recentes, dá para arrastar os cards do mesmo prazo, da mesma prioridade ou do mesmo dia entre si, sem sair do grupo; cada ordenação guarda a sua arrumação (coluna nova `demandas.kanban_grupos`). A coluna só diz como está ordenada, e o texto de ajuda do topo saiu. **Apresentações baseadas nos Dashboards:** entram a tendência de abertas e entregues, as entregas no prazo e atrasadas, os cinco indicadores e as quebras da tela *Dashboards*, com as mesmas contas, além do que já havia; *Pendentes* mostra todas as em aberto agora (seções 3.3 e 3.12). |
| 28/12/2026 | 1.70.0 | **Apresentações no padrão Mais Internet.** O modelo que já vem escolhido passa a ser o padrão da empresa (fundo, logo, selos), com capa, missão e valores, 4 chaves, pauta, demandas no ano, período em números, pendentes, entregas, lista, detalhe, próximos passos e encerramento, tudo com **animações** que tocam sozinhas. Missão e chaves entram sempre iguais, e nada cobre o logo nem os selos. Novo campo **Próximos passos**. Nos modelos importados: slides que entram como estão e **espaço livre no pé do slide**. O modelo antigo do Mais System saiu, e o exemplo com marcadores usa o visual novo. Sem mudança no banco (seção 3.12). |
| 28/12/2026 | 1.69.0 | **Apresentações em PowerPoint.** Tela nova `/apresentacoes` (função *Apresentações*, incluída nos perfis que já tinham *Dashboards*): escolha o período e os filtros (equipe, atendente, situação, tipo, categoria, solicitante), importe um modelo `.pptx`/`.potx` com o visual da empresa e baixe a apresentação pronta, com capa, resumo, gráficos, lista e, se quiser, um slide por demanda. Tudo editável no PowerPoint. O modelo pode ter marcadores `{{...}}` para dizer onde cada coisa entra. Dependências novas: `fflate` e `@xmldom/xmldom` (seção 3.12). |
| 28/12/2026 | 1.68.0 | **Organização pessoal: Membros compartilha o cartão.** Marcar uma pessoa mostra o cartão na Organização pessoal dela, na coluna **Compartilhados comigo**: ela vê o cartão inteiro, comenta, marca a checklist, conclui e pode sair; não edita nem vê o resto do quadro. Avisos no sino ao ser marcada, em comentários e conclusões, e quando a entrega é hoje ou venceu. **As marcações antigas continuam só informativas** até serem clicadas de novo. |
| 28/12/2026 | 1.67.0 | **Checklist nas demandas (opcional).** Botão **Checklist** no cartão *Ações*: itens para marcar, editar e excluir, com progresso, sem recarregar a página. É interna da equipe (o solicitante não vê); quem vê os apontamentos consulta. O histórico interno registra as mudanças, o modal de andamento avisa quantos itens estão em aberto e o Kanban mostra *feitos/total*. Tabela nova `demanda_checklist`. |
| 28/12/2026 | 1.66.0 | **Agenda.** Tela nova `/agenda` (função *Agenda*, incluída nos perfis que já tinham *Organização pessoal*): calendário do mês, compromissos com hora ou de dia inteiro, local, descrição, **convidados** e **vários avisos** por compromisso (na hora, 15 minutos, 1 dia, 1 semana...). O aviso abre no meio da tela em qualquer página, **assim que a pessoa entra** no sistema, para quem criou e para os convidados. Convite, mudança e cancelamento chegam pelo sino. Tabelas `agenda_*` e coluna `notificacoes.link`. |
| 28/12/2026 | 1.65.0 | **Lembretes nas demandas.** Botão **Lembretes** nos cartões *Ações* e *Acompanhamento*: a pessoa escreve a mensagem e escolhe o tempo (minutos, horas ou dias), repetindo ou só uma vez. Na hora, um **modal no meio da tela** aparece em qualquer página, com *Entendi*, *Abrir a demanda* e *Desativar lembrete*. Só vale com a demanda aberta, é pessoal, e dá para desativar, ativar de novo e excluir. Tabela nova `demanda_lembretes`; rotas `/avisos`. |
| 28/12/2026 | 1.64.0 | **Filtros novos em Demandas da equipe.** No modal *Filtros*: status **Entregues em atraso** (concluídas depois do prazo, pelo dia de São Paulo) e **A vencer nos próximos 7 dias**; **Tipo de solicitação**, **Categoria** (depende do tipo), **Solicitante** e **Ordenar por** (prazo mais próximo do vencimento, recentes, antigas ou prioridade). Todos se combinam entre si e com Equipe, Responsável e a busca, aplicam na hora e viram etiquetas com X. |
| 28/12/2026 | 1.63.2 | **Correções.** (1) **Avisos de notificação duplicados:** ao voltar para a aba, a consulta do sino rodava duas vezes ao mesmo tempo (a de "voltou para a aba" e a de 15 s), com o mesmo ponto de partida, e cada uma mostrava o mesmo lote (ex.: *Prazo de #328 vence hoje* duas vezes). Agora é uma consulta por vez e cada notificação só vira aviso uma vez ([public/js/app.js](public/js/app.js)). (2) **Organização pessoal:** ao abrir um cartão, fechar e abrir outro, a descrição do primeiro aparecia no segundo (e o Salvar gravaria o texto errado): o texto em edição só é mantido ao redesenhar o mesmo cartão e o modal é esvaziado ao fechar. **Salvar** a descrição agora avisa *Descrição salva.* e fecha o cartão. |
| 18/12/2026 | 1.63.1 | **Itens por página:** *Demandas da equipe* e *Meus chamados* passam a oferecer **5, 10, 20, 25, 50 e 100** por página (antes 30, 50 e 100); o padrão passou a ser o menor, **5**, e quem tinha guardado 30 volta ao padrão (`POR_PAGINA` em [src/services/preferencias.js](src/services/preferencias.js)). **Correção:** trocar a quantidade não atualizava a lista (o seletor fica dentro da lista, e a troca sem recarregar pulava a parte com o campo em uso); agora a lista é trocada na hora e o foco volta ao seletor ([public/js/app.js](public/js/app.js)). |
| 18/12/2026 | 1.63.0 | **Listas paginadas: Demandas da equipe e Meus chamados.** Mostram **30 por página**; no rodapé, **Mostrar 30 / 50 / 100 por página** (guardado para cada pessoa e cada tela, em `usuarios.preferencias.listas`), *1–30 de N* e os botões de página, tudo sem recarregar a página (mudar um filtro volta à página 1). A lista não para mais nas 500 primeiras: o total vem de uma contagem (`contarDemandas()`/`paginacao()` em [src/services/demandas.js](src/services/demandas.js); rodapé em [views/partials/paginacao-lista.ejs](views/partials/paginacao-lista.ejs)). |
| 18/12/2026 | 1.62.2 | **Cabeçalho do formulário mais limpo:** título e ações na mesma linha (Copiar link, ícone Abrir e um só botão principal, Concluir ou Reabrir); a situação deixou de ser uma fileira de selos e virou uma linha de texto discreta abaixo do título (ícone colorido + texto), com *Compartilhado por* junto; mais espaço antes do conteúdo; no editor, "Todas as alterações salvas" e a dica de arrastar numa linha só. |
| 18/12/2026 | 1.62.1 | **Lista de formulários mais limpa:** a linha de cada formulário tem só **Copiar link**; Editar, Respostas, Resumo e Evolução ficam só dentro do formulário (clicar no nome abre). A célula de ações voltou a ter a linha divisória inteira. |
| 18/12/2026 | 1.62.0 | **Formulários: pesquisas e aba Evolução.** Botão **Concluir pesquisa** no topo do formulário: guarda o resultado da pesquisa atual no próprio formulário (média geral, tópicos e perguntas de nota, respostas, data e quem concluiu; tabela `formulario_pesquisas`) e para de aceitar respostas. **Reabrir para nova pesquisa** começa a próxima do zero, pelo mesmo link (cada resposta guarda a pesquisa: `formulario_respostas.pesquisa`). Nova aba **Evolução** compara as pesquisas concluídas: gráfico de linha da média geral, de um tópico ou de uma pergunta; comparativo entre duas pesquisas com subiu/caiu; tabela com todas as pesquisas. Respostas, Resumo e planilha ganham o seletor **Pesquisa** para consultar as anteriores (só leitura). Gráfico de linhas aceita eixo fixo e lacunas. |
| 18/12/2026 | 1.61.0 | **Formulários: tópicos nas perguntas de nota.** Cada pergunta do tipo nota ganhou o campo opcional **Tópico (indicador)** no editor (com sugestão dos tópicos já usados). O Resumo ganhou o cartão **Indicadores por tópico**: média das médias das perguntas de cada tópico, com a classificação **Excelente** (4,50 a 5,00), **Bom** (4,00 a 4,49), **Atenção** (3,00 a 3,99) e **Crítico** (abaixo de 3,00), e **Separar por** equipe de quem respondeu (formulário com login) ou por uma pergunta de múltipla escolha/lista (ex.: *Departamento*), numa tabela por grupo. Sem mudança no banco (o tópico fica no JSON das perguntas). |
| 18/12/2026 | 1.60.0 | **Acompanhamento: editar dados e transferir.** Duas funções novas na área *Acompanhamento* do perfil de acesso, que valem nas demandas que a pessoa acompanha (por *Ver todas as demandas* ou como supervisor): **Editar dados das demandas** (no menu ⋯ dos dados: editar título e descrição antes da Voalle, alterar/definir o solicitante e excluir) e **Transferir demandas** (botão *Transferir demanda*: a opção Transferência do andamento, para outra equipe ou pessoa). Os outros andamentos, a triagem e a Voalle continuam só com a equipe. Nenhum perfil recebe as funções automaticamente: libere em *Administração > Perfis de acesso*. `editaDados()` e `podeTransferir()` em [src/helpers.js](src/helpers.js). |
| 17/12/2026 | 1.59.2 | **Correção visual:** rádio e caixa de marcar não recebem mais o anel de foco dos campos de texto (o rádio ficava deformado ao ser marcado, ex.: *Tipo de abertura* em Abrir chamado) nem são espremidos ao lado de textos longos; no foco pelo teclado ficam com o anel de 2px. |
| 17/12/2026 | 1.59.1 | **Menu lateral:** *Dashboards* passou para logo abaixo de *Demandas da equipe* (antes de *Organização pessoal*). |
| 17/12/2026 | 1.59.0 | **Filtros na hora, lista no estilo Voalle e notificações ao vivo.** Não existe mais botão *Filtrar* (nem *Aplicar* no período): toda escolha de filtro aplica na hora; nas listas e nos Dashboards o resultado é trocado sem recarregar a página. *Demandas da equipe* ganha a barra **Pesquisar** + **Filtros** (modal com equipe, responsável, status e período) + **Atualizar**, as **etiquetas** dos filtros ativos com X e *Limpar filtros*, e a tabela nova (Nº/protocolo, Solicitação, Solicitante, **Responsável / Equipe** com a equipe atual da demanda, Prazo, Status, Ações), também em *Meus chamados*. **Notificações novas** aparecem sozinhas (aviso no canto com *Abrir*, contador, título da aba e menu do sino) sem recarregar a página nem mexer no que está sendo digitado. Menu lateral um pouco mais largo e sem cortar nomes (*Demandas da equipe* aparece inteiro). |
| 17/12/2026 | 1.58.0 | **Transferência, Demandas da equipe e supervisor integrante.** Nova opção **Transferência** no *Novo andamento*: leva a demanda para outra equipe que recebe chamados e/ou para uma pessoa que atende nela, com motivo obrigatório; pode quem atende e o **supervisor** da equipe que recebeu (botão *Transferir demanda* no cartão *Acompanhamento*). Categoria de outra equipe é limpa (a equipe nova refaz a triagem); evento e notificações novos; relato *TRANSFERÊNCIA* na Voalle. O menu *Demandas* passa a se chamar **Demandas da equipe**; a tela *Todas as demandas* e o submenu dela saíram: quem tem *Ver todas as demandas* usa *Demandas da equipe*, com todos os filtros e o filtro **Equipe** com *Todas as equipes*, e quem tem *Dashboards de todas as equipes* usa o item **Dashboards** (endereços antigos redirecionam). Quem **supervisiona** uma equipe passa a ser **integrante** dela automaticamente (a atualização inclui os supervisores atuais) e não pode ser tirado dos integrantes enquanto supervisiona. |
| 17/12/2026 | 1.57.0 | **Equipes em etapas e seletor de cadastros.** *Administração > Equipes* ganha tabela com pesquisa, situação com ícone e texto e as ações **Integrantes**, **Voalle** e **Editar**; o modal da equipe passa a ter etapas à esquerda: **Detalhes** (nome, supervisores, recebe chamados, abertura automática, ativa), **Integrantes** (novo: adicionar e tirar pessoas da equipe direto aqui, com as regras de equipe principal e de quem atende) e **Voalle** (tipo, SLA e local, que antes ficavam em cartões abaixo da tabela), tudo num único Salvar. Novo **seletor** (modal *Selecione* com pesquisa e tabela, um ou vários) para escolher itens cadastrados: supervisores e integrantes da equipe e as equipes do usuário (principal e outras), no lugar da lista de caixas. |
| 17/12/2026 | 1.56.0 | **Supervisão dentro de Demandas e Dashboards; sem equipe da vez.** O menu *Supervisão* (e as telas `/demandas/supervisao` e `/demandas/supervisao/dashboards`, que agora redirecionam) saiu: **Demandas** e **Dashboards** passam a juntar as equipes em que a pessoa atende e as que ela supervisiona (recebidas + abertas pelos membros), com o filtro **Equipe** dentro da tela (*Todas as suas equipes* ou uma) e a coluna Equipe. O supervisor que não atende vê *Demandas* (só a lista) e *Dashboards*. O seletor de equipe do topo (e `POST /conta/equipe`) saiu: *Kanban* e *Excluídas* juntam todas as equipes em que a pessoa atende (com filtro/coluna de equipe nas Excluídas e a equipe no card do Kanban), e **registrar um atendimento** pergunta *Em qual equipe?* quando a pessoa atende em mais de uma. O filtro de origem (recebidas/abertas) saiu. |
| 17/12/2026 | 1.55.0 | **Setores viram equipes; supervisor por equipe.** Não existem mais setores: toda pessoa faz parte de uma ou mais **equipes** (`usuario_equipes`, com uma **equipe principal** obrigatória no cadastro, na aprovação e na tela *Cadastrar*), e o **perfil de acesso** diz o que ela faz. Em *Administração > Equipes* (tabela + modal), cada equipe ganha **Recebe chamados** (só essas aparecem em *Abrir chamado* e têm fila), **Abertura automática na Voalle** (para os chamados dos membros; era a regra do setor) e **Supervisores** (tabela `equipe_supervisores`; uma pessoa pode supervisionar várias). O supervisor vê e comenta as demandas que a equipe **recebe** e as que os **membros dela abrem** (nova coluna `demandas.solicitante_equipe_id`), com o menu **Supervisão > Demandas / Dashboards** (filtros de equipe e de origem: recebidas/abertas); o da equipe que recebe também vê e registra os apontamentos internos. A função de perfil *Supervisão* (e `perfil_supervisao_equipes`) e a função/tela *Setores* saíram; *Ver e registrar apontamentos internos* volta a depender só de *Ver todas as demandas*. Solicitante, e-mails, Voalle, Kanban e dashboards mostram a **equipe do solicitante** (quebra *Por equipe do solicitante*). Migração automática: cada setor virou a equipe de mesmo nome (ou uma nova, sem *Recebe chamados*), com as pessoas, a regra da Voalle e a equipe do solicitante nos chamados antigos. |
| 17/12/2026 | 1.54.1 | Correção em *Abrir chamado*: a lista **Encaminhar para** mostrava os títulos das outras equipes (ex.: "Suporte" com Sistemas (T.I) escolhida). Agora mostra só *Ninguém* e quem atende na equipe escolhida. |
| 17/12/2026 | 1.54.0 | **Mais de uma equipe por usuário e encaminhar na abertura.** No cadastro do usuário (e na aprovação de cadastro), *Equipes que atende* vira caixas: dá para marcar várias (tabela `usuario_equipes`; `usuarios.equipe_id` vira a principal). Quem atende em várias atende as demandas de todas; as telas da equipe mostram a equipe da vez, trocada pelo selo no topo (`POST /conta/equipe`). E-mails, notificações, avisos de prazo, lista de responsáveis e dashboards passam a considerar todas as equipes de cada pessoa. Em *Abrir chamado*, o novo campo **Encaminhar para** (opcional) lista quem atende na equipe escolhida: a demanda já chega com essa pessoa como responsável, e ela recebe a notificação *encaminhada para você*. |
| 17/12/2026 | 1.53.1 | **Supervisão por equipe:** no perfil, em vez de pessoas, escolhem-se as **equipes** supervisionadas (tabela `perfil_supervisao_equipes`, no lugar de `perfil_supervisionados`); a tela *Supervisão* mostra todas as demandas dessas equipes, com filtro por equipe. |
| 17/12/2026 | 1.53.0 | **Perfis: função Supervisão** (área *Acompanhamento*). Quem tem o perfil ganha a tela **Supervisão** (`/demandas/supervisao`) e pode abrir e comentar nas demandas escolhidas no perfil (sem atender). *Ver e registrar apontamentos internos* agora vale também com a Supervisão (`requer` aceita uma lista: basta uma das funções). Correção: texto longo (como um e-mail) não sai mais da caixa de aviso, por exemplo em *Pedido enviado*. |
| 17/12/2026 | 1.52.2 | Tela Cadastrar: escolher o perfil não faz mais o cartão crescer nem cria a barra de rolagem. O campo *Equipe* fica sempre no lugar (desativado, com *Não se aplica*, quando o perfil não atende demandas), a descrição do perfil ocupa uma linha fixa e o formulário ficou mais compacto (2 colunas, *Já tem acesso? Entrar* ao lado do botão). |
| 17/12/2026 | 1.52.1 | Tela Entrar: retirada a frase "Entre para abrir e acompanhar chamados e demandas." abaixo de *Bem-vindo de volta*. |
| 17/12/2026 | 1.52.0 | **Nova tela de acesso e pedido de cadastro.** Login redesenhado (logo da Mais, fundo com padrão de ícones, ondas azuis, cartão central, campos e botão arredondados, seletor *Entrar \| Cadastrar*; segue o tema claro/escuro). Nova tela pública **Cadastrar** (`/cadastro`): a pessoa escolhe nome, e-mail, CPF, setor, perfil de acesso, equipe e senha, e o pedido vai para **Administração > Usuários > Cadastros pendentes** (tabela `solicitacoes_cadastro`), com e-mail aos administradores e contador no menu. O administrador aprova (podendo mudar tudo; o usuário é criado com a senha do pedido) ou recusa com motivo; a pessoa recebe e-mail nos dois casos. Login de quem ainda está pendente mostra que aguarda aprovação. Limite de 5 pedidos por hora por IP. |
| 17/12/2026 | 1.51.0 | **Acompanhamento: dashboards de todas as equipes.** Nova função *Dashboards de todas as equipes* (precisa de *Ver todas as demandas*): tela `/demandas/todas/dashboards`, no submenu *Todas as demandas > Dashboards*, com os mesmos indicadores, gráficos, quebras e lista dos dashboards da equipe, para todas as equipes. Filtro novo **Equipe** e quebra **Por equipe** (só sem equipe escolhida); atendentes com a equipe entre parênteses. Os gráficos dos dois dashboards saem de `graficosDashboard()` em dashboards.js. |
| 17/12/2026 | 1.50.0 | **Perfis: função Abrir chamados.** Nova função na área *Atendimento*: libera *Meus chamados* (menu e tela), *Abrir chamado* e o registro de atendimento. Desmarcada, o item some do menu e as rotas respondem *Acesso negado*; a pessoa ainda abre, pelo link ou pela notificação, as demandas em que é solicitante. Na atualização, a função entra **uma vez** em todos os perfis que já existem (marcador `migracao_funcao_chamados` em `configuracoes`), para ninguém perder o acesso; depois disso, desmarcar na tela de perfis vale. Depois de entrar, quem não é de equipe nem tem a função vai para a primeira tela liberada (`telaInicial()` em helpers.js). |
| 17/12/2026 | 1.49.1 | **Correção:** para quem acompanha (função *Ver todas as demandas* + *Ver e registrar apontamentos internos*), o botão *Apontamento interno* não abria o modal: o modal e o script que abre os modais só eram carregados para a equipe da demanda. Agora carregam também para quem tem a função de apontamentos. |
| 17/12/2026 | 1.49.0 | **Perfis: acompanhar todas as demandas.** Nova área *Acompanhamento* no perfil de acesso, com duas funções: **Ver todas as demandas** (tela nova *Todas as demandas* no menu, com as demandas de todas as equipes e filtros de equipe, situação e busca; abre e **comenta** em qualquer demanda, sem atender) e **Ver e registrar apontamentos internos** (precisa da anterior; vê os eventos internos e registra apontamentos pelo cartão *Acompanhamento*; desmarcada, só a equipe que atende vê). Comentário de quem acompanha avisa o solicitante e a equipe. Imagens de eventos internos seguem a mesma regra. Selo dos eventos internos passa de *Só equipe* para *Interno*. Única exceção à separação entre equipes (seção 2.1; regra também no CLAUDE.md). As funções não foram ligadas em nenhum perfil: o admin escolhe em *Administração > Perfis de acesso*. |
| 17/12/2026 | 1.48.0 | **Formulários: média geral em destaque e notas configuráveis.** O Resumo ganha o cartão **Média geral das notas** (número grande, juntando todas as notas de todas as perguntas do tipo nota, com a média de cada pergunta em barras e *Ver tabela*), que aparece com uma ou mais perguntas de nota; com faixas diferentes, a média geral sai em % da nota máxima. A pergunta *Nota* passa a ter **um texto para cada nota**, editável no editor (padrão *Muito ruim* a *Excelente*), e a faixa pode ir de **1 a 2 até 1 a 10** (*Adicionar nota* / remover a última). Na página pública, as notas aparecem em caixas clicáveis lado a lado, sem o círculo do rádio. **Gráficos:** os rótulos do eixo (ex.: dias do gráfico *Respostas por dia*) não se sobrepõem mais; o intervalo entre eles depende do espaço e o último sempre aparece (vale também para os Dashboards). Seção 3.10. |
| 17/12/2026 | 1.47.0 | **Avisos no canto inferior direito:** as mensagens de resultado de uma ação (antes uma faixa no topo da tela) viram avisos flutuantes no canto inferior direito, em todas as telas. Somem **arrastando para o lado** ou no **X**, sem recarregar; o de sucesso some sozinho em 6 s, erro e alerta ficam até fechar. A Organização pessoal e o erro ao salvar a ordem do Kanban passam a usar o mesmo aviso (`window.mostrarAviso`). Avisos fixos das telas não mudaram. Seção 3.1. |
| 17/12/2026 | 1.46.1 | **Formulários: respostas na vertical.** A aba *Respostas* deixa de ser uma tabela larga (uma coluna por pergunta) e passa a mostrar **um cartão por resposta**, com as perguntas uma embaixo da outra e o texto completo (sem cortar). O botão *Ver* e o painel de detalhe saíram, porque o cartão já mostra tudo. Seção 3.10. |
| 17/12/2026 | 1.46.0 | **Formulários: pergunta do tipo nota (1 a 5).** Novo tipo *Nota (1 a 5)*: as cinco opções aparecem lado a lado, com número e significado (*Muito ruim*, *Ruim*, *Regular*, *Bom*, *Excelente*); validada no servidor (inteiro de 1 a 5). No Resumo, cada pergunta mostra a média e o significado, os indicadores ganham a **média geral das notas** (todas as notas de todas as perguntas do tipo nota) e, com duas ou mais, o cartão **Média das notas por pergunta** com *Ver tabela*. Respostas e planilha mostram *4 – Bom*. Seção 3.10. |
| 17/12/2026 | 1.45.1 | Menu: *Lixeira de usuários* passou a ficar **dentro de Usuários**. Em *Administração*, passar o mouse em *Usuários* abre um 2º nível ao lado, com *Usuários* (lista) e *Lixeira de usuários*. Também abre com o teclado. No celular, os dois níveis aparecem abertos, um abaixo do outro. |
| 17/12/2026 | 1.45.0 | **Lixeira de usuários em tela própria:** saiu do fim da tela *Usuários* e virou o submenu *Administração › Lixeira de usuários* (`/admin/usuarios/lixeira`, mesma função *Usuários*), com a lixeira e o registro dos excluídos definitivamente. Restaurar, excluir do histórico e remover registro voltam para essa tela. Tirado o texto de ajuda acima da lista de usuários. |
| 17/12/2026 | 1.44.0 | **Usuários: filtros e painel lateral.** Busca (nome, e-mail ou CPF) e filtros somados por **setor**, **perfil de acesso**, **equipe** e **situação** (ativos, inativos, sem CPF), com o total "N de M" e *Limpar filtros*. Novo ícone de **olho** em cada linha: painel lateral só de leitura com os dados, o **ID na Voalle**, o perfil e as funções, e o botão **Editar**, que abre o modal. O ID da pessoa na Voalle também ganhou destaque na área *Dados* do modal de edição. |
| 17/12/2026 | 1.43.0 | **Perfis de acesso** e **cadastro de usuários em modal**. As permissões passam a vir de **perfis de acesso** (conjuntos de funções), criados e editados em *Administração > Perfis de acesso* (novo submenu). As funções ficam agrupadas por área (*Atendimento*, *Ferramentas*, *Administração*), e cada área da Administração virou uma função separada. Assim, dá para tirar uma área de um administrador, por exemplo. Cada usuário recebe um perfil. A atualização cria **Solicitante**, **Atendente** e **Administrador** (todas as funções) a partir do perfil fixo de cada um, e as funções por usuário da 1.42.0 deixam de valer (o Administrador já inclui *Formulários*). A tela **Usuários** ficou enxuta (nome, e-mail, setor e busca), e criar ou editar é feito num **modal** com as áreas *Dados*, *Acesso*, *Senha* e *Remover*. Proteções: sempre sobra um usuário com *Usuários* e *Perfis de acesso*; ninguém tira o próprio acesso. *Minha conta* mostra o perfil e as funções. Novos: tabela `perfis_acesso`, `usuarios.perfil_id`, [src/services/perfis.js](src/services/perfis.js), [views/admin/perfis.ejs](views/admin/perfis.ejs), [public/js/cadastros.js](public/js/cadastros.js). |
| 17/12/2026 | 1.42.0 | **Formulários** (nova função, fora da Administração) e **funções liberadas por usuário**. No cadastro (*Administração > Usuários*), o admin marca por pessoa as funções extras (hoje, *Formulários*); sem a função, o item some do menu e as rotas negam o acesso. *Formulários* (seção 3.10): editor estilo Google Formulários (banner, 10 tipos de pergunta + título e imagem, arrastar pela alça ou setas, duplicar, salvamento automático), link público `/f/<código>` **anônimo** (sem login, sem guardar nome nem IP) ou **com login** (guarda quem respondeu; opção de uma resposta por pessoa), abas **Respostas** (tabela, detalhe, planilha CSV, excluir) e **Resumo** (indicadores, respostas por dia, barras por opção, médias), **Configurações** (aceitar respostas, mensagem final, link novo, compartilhar, duplicar, excluir). Cada pessoa vê só os próprios formulários e os compartilhados com ela. Banco: `usuarios.funcoes`, tabelas `formularios`, `formulario_imagens`, `formulario_compartilhamentos`, `formulario_respostas`. |
| 07/12/2026 | 1.41.1 | Documentação: novo [docs/MODELO-NOVO-SISTEMA.md](docs/MODELO-NOVO-SISTEMA.md), roteiro para a IA criar sistemas novos (com outras funcionalidades) reaproveitando o padrão do Mais System: Docker, atualizador, backup em .zip e diário, área de Administração (Servidor, Backup, Manutenção), segurança, `npm run check`, README vivo, guias de instalação e operação e as lições aprendidas. |
| 04/12/2026 | 1.41.0 | **Lembrete de manutenção para os administradores:** nova tela *Administração > Manutenção* (seção 3.9). Quando pendente, o admin vê um **modal com as instruções** logo depois de entrar e uma **faixa** nas telas de Administração até clicar em **Ignorar**; o aviso volta depois do intervalo configurável (padrão 30 dias). Configuração na própria tela: ligar/desligar, intervalo e pasta do projeto no servidor (usada nos comandos). Banco: tabela `configuracoes` e `usuarios.manutencao_ignorada_em`. |
| 04/12/2026 | 1.40.0 | **Versão no menu:** o rodapé do menu lateral mostra a versão do sistema (`VERSAO_SISTEMA` em `helpers.js`, lida do `package.json`), para conferir depois de cada atualização. Rotina de atualização (OPERACAO-VM seção 2, INSTALACAO G.1) passa a conferir por ela. |
| 04/12/2026 | 1.39.1 | Documentação: o log do backup diário (`/var/log/backup-mais-system.log`) só existe depois da primeira execução automática às 2h; como conferir se o agendador está ligado (`systemctl is-active cron`). [docs/INSTALACAO.md](docs/INSTALACAO.md) parte I.5 e [docs/OPERACAO-VM.md](docs/OPERACAO-VM.md) seção 6.2. |
| 04/12/2026 | 1.39.0 | **Área Administração e backup em .zip:** o menu *Administração* reúne os cadastros, *Servidor* e a nova tela **Backup** (seção 3.8). *Baixar backup agora* gera um único **.zip** (manifesto + banco + imagens); *Restaurar de um arquivo* lê esse .zip, confere, guarda uma cópia do estado atual, restaura o banco numa transação só, troca as imagens e encerra as sessões. Novos `scripts/backup.js` e `scripts/restaurar.js`; o backup diário (`scripts/backup-vm.sh`) passa a gravar `backup-AAAA-MM-DD.zip` + `env-AAAA-MM-DD`. Imagem Docker com `postgresql17-client`, `zip` e `unzip`; novo volume `backups`. Página de erro não falha mais quando o erro acontece antes de carregar o usuário. |
| 04/12/2026 | 1.38.2 | **Backup manual:** `scripts/baixar-backups.ps1` sempre baixa de novo os arquivos do dia, para trazer um backup gerado à mão no servidor (que substitui o do dia com o mesmo nome). Passo a passo de backup na hora em [docs/INSTALACAO.md](docs/INSTALACAO.md), parte I.6. |
| 04/12/2026 | 1.38.1 | **Correção do download dos backups:** pelo Agendador de Tarefas, o `ssh` do Windows ficava esperando entrada e a tarefa não terminava. `scripts/baixar-backups.ps1` passa a usar sempre o OpenSSH do Windows, com `-n`, e o log aponta só os backups diários (ignora arquivos renomeados). |
| 04/12/2026 | 1.38.0 | **Backup diário com cópia no PC:** `scripts/backup-vm.sh` gera no servidor, todo dia às 2h (cron), o backup do banco (`.dump`), das imagens anexadas (`.tgz`) e uma cópia do `.env`, guardando `BACKUP_DIAS` dias (variáveis novas `BACKUP_DESTINO`, `BACKUP_DONO`, `BACKUP_DIAS`). `scripts/baixar-backups.ps1`, agendado no Windows, baixa por SSH (chave sem senha, restrita) os arquivos novos para `Documentos\GitHub\Backups\Mais System` e guarda 90 dias. Passo a passo em [docs/INSTALACAO.md](docs/INSTALACAO.md), parte I; ESPECIFICACAO-VM e OPERACAO-VM passam a usar o script do projeto. |
| 04/12/2026 | 1.37.3 | `.gitignore` passa a ignorar `*.dump` e `*.zip`: backups do banco e pacotes do projeto (que podem conter o `.env`) nunca entram num commit. |
| 04/12/2026 | 1.37.2 | **Documentação de instalação e migração:** novo [docs/INSTALACAO.md](docs/INSTALACAO.md), com instalação do zero no Windows (PC de teste, acesso só local com `PORTA_EXTERNA=127.0.0.1:4000`) e no Linux (VM), migração de banco, anexos e `.env` na ordem certa (restaurar antes de ligar o app), fluxo testar no PC → subir para a VM e tabela com os erros da migração de 04/12/2026 e a solução de cada um. OPERACAO-VM e ESPECIFICACAO-VM apontam para ele. |
| 04/12/2026 | 1.37.1 | **Correção:** o sistema não ligava (reiniciava sem parar) quando o banco já tinha um evento `edicao`. Duas regras antigas de `eventos_tipo_check` no meio do `db/schema.sql` recriavam a lista de tipos sem `edicao`; agora todas incluem o tipo. |
| 04/12/2026 | 1.37.0 | **Cadastro de usuário sem perder dados:** com erro de validação (CPF inválido, e-mail/CPF repetido, equipe faltando), a criação é barrada e a mensagem aparece acima do formulário, mantendo tudo o que foi digitado (envio por `fetch`, `data-envio-fetch`). **Editar título e descrição:** nova opção no menu ⋯ dos *Dados*, só para o admin da equipe e só enquanto a demanda não foi para a Voalle. Rota `POST /demandas/:id/editar`, evento `edicao` (com aviso ao solicitante e ao responsável). |
| 03/12/2026 | 1.36.0 | **Triagem com erro na Voalle:** se o relato ou o envio da triagem falhar, o motivo fica guardado na demanda (`triagem_voalle_erro`, limpo quando uma triagem seguinte der certo). Ao concluir, o modal *Triagem não concluída na Voalle* mostra o erro e pede confirmação para encerrar mesmo assim; o servidor também exige a confirmação. |
| 03/12/2026 | 1.35.4 | **Documentação de operação da VM:** novo [docs/OPERACAO-VM.md](docs/OPERACAO-VM.md) (subir, atualizar com `git pull` e `docker compose up -d --build`, mudar o `.env`, senha do banco, parar e reiniciar, voltar versão, backup e restauração, rotina de manutenção, problemas comuns, regras de ouro). Especificação da VM ajustada para atualização manual (`COMPOSE_PROFILES` vazio, sem o serviço `atualizador`). |
| 03/12/2026 | 1.35.3 | **Dashboards:** saiu a tabela *Demandas do filtro* do fim da tela (a lista de demandas já existe em *Demandas*); a tela fica só com indicadores, gráficos e quebras. |
| 03/12/2026 | 1.35.2 | **Menu lateral:** *Servidor* passou para cima de *Cadastros*. |
| 03/12/2026 | 1.35.1 | **Menu lateral:** *Organização pessoal* passou para logo abaixo de *Demandas* (para quem não tem *Demandas*, logo abaixo de *Meus chamados*). |
| 03/12/2026 | 1.35.0 | **Kanban com filtros persistentes:** ordenação de cada coluna, busca rápida e filtro de período ficam guardados no servidor para cada pessoa (`usuarios.preferencias`) e só mudam quando ela altera ou limpa, em qualquer navegador. Rota `POST /painel/kanban/preferencias`. Antes, a ordenação ficava só no navegador e a busca e o período se perdiam ao sair da tela. |
| 03/12/2026 | 1.34.0 | **Saúde do servidor e alertas:** tela *Servidor* (admin) com disco, memória, banco, anexos, crescimento por mês e previsão de quando o disco chega ao limite. Verificação a cada hora; alerta aos administradores (sino + e-mail) com disco ≥ 80% (atenção) e ≥ 90% (crítico), previsão de chegar a 90% em até 60 dias e memória ≥ 90% em duas medições seguidas, uma vez a cada 24 h por tipo e nível. Tabelas `saude_medicoes` e `alertas_servidor`; `notificacoes.demanda_id` pode ficar vazio. Variáveis `ALERTA_DISCO_PCT`, `ALERTA_DISCO_CRITICO_PCT`, `ALERTA_MEMORIA_PCT`, `ALERTA_PREVISAO_DIAS`. |
| 03/12/2026 | 1.33.3 | Documentação nova [docs/ESPECIFICACAO-VM.md](docs/ESPECIFICACAO-VM.md): especificação da VM de produção (mínimo 1 vCPU/2 GB/20 GB; recomendado Ubuntu Server 24.04, 2 vCPU, 4 GB, 40 GB SSD), consumo medido, crescimento do disco, portas de entrada e saída, instalação do zero no Ubuntu com Docker Engine, migração de dados, backup diário, monitoramento, limite de logs, segurança e checklist de entrega. |
| 03/12/2026 | 1.33.2 | README: passo a passo de **instalação do zero** no PC servidor (Git, clone, `.env`, começar vazio ou levar os dados deste PC, firewall, conferência, teste da atualização e desligar o PC antigo). Backup e restauração do banco passam a usar `pg_dump -Fc` + `docker compose cp` + `pg_restore` (o `>` do PowerShell gravava em UTF-16). |
| 03/12/2026 | 1.33.1 | README: passo a passo (resumido e completo) para instalar ou migrar o PC servidor com a atualização automática, e a referência técnica de como o atualizador funciona por dentro. |
| 03/12/2026 | 1.33.0 | **Atualização automática pelo GitHub:** serviço opcional `atualizador` no `docker-compose.yml` (perfil `atualizacao`, ligado com `COMPOSE_PROFILES=atualizacao` no `.env` do servidor). A cada 2 minutos consulta o `main`; com commit novo, baixa e reconstrói `db` e `app`. Pula (com aviso) se houver alteração ou commit local; tenta de novo se o build falhar; recria a si mesmo quando muda. Variáveis novas: `ATUALIZAR_INTERVALO`, `ATUALIZAR_RAMO`, `ATUALIZAR_GIT_TOKEN`. `.gitattributes` força LF nos scripts `.sh`. |
| 03/12/2026 | 1.32.0 | **Filtro por período** na lista da equipe e no Kanban: botão *Período* abre um modal com **abertura**, **conclusão** e **prazo** (De/Até e atalhos). Contador no botão, resumo com *Limpar período*. Na lista, conclusão troca *Em aberto* por *Todas*; no Kanban, com período, as finalizadas seguem o período (e não os últimos 30 dias). |
| 03/12/2026 | 1.31.0 | **Concluir demanda fora da Voalle:** o modal agora pergunta *"Essa demanda não está vinculada à Voalle. Deseja encerrar mesmo assim?"*, com **Sim, encerrar** (só no sistema), **Vincular à Voalle** (antigo *Integrar e concluir*) e um **X** para fechar sem concluir (o botão *Cancelar* saiu). |
| 03/12/2026 | 1.30.0 | **Excluir categoria** em *Cadastros > Categorias* (botão de lixeira em cada linha, com confirmação). Leva junto as subcategorias e itens. A categoria fica marcada como excluída (`categorias.excluida_em`): some do cadastro e da triagem, o nome continua no histórico das demandas e a carga inicial não a recria. O índice de nome único passou a valer só para as não excluídas, então o nome fica livre. |
| 03/12/2026 | 1.29.0 | **Concluir só com triagem:** os andamentos que encerram (ex.: *Concluída*) só ficam disponíveis depois da triagem feita (categoria e prazo). No modal, aparecem desabilitados com o motivo; o servidor também recusa, inclusive em *Integrar e concluir*. Regra única `triagemFeita()` em `src/helpers.js`, usada também para liberar o envio à Voalle. |
| 03/12/2026 | 1.28.0 | **Cadastros > Categorias: Verificar vínculos.** Botão discreto que mostra, para cada categoria ativa, se o código de matriz já foi **aceito pela Voalle** (*Vinculada*), **recusado** (*Erro*, com a mensagem), **ainda não usado** (*Não testada*) ou está **sem código**; aponta também código repetido e código de tipo inexistente na Voalle. Usa o histórico de `voalle_logs` (a API não lista as matrizes). |
| 03/12/2026 | 1.27.0 | **Kanban:** cada card tem o menu ⋮ com **Levar ao topo** e **Levar para o último** (a coluna passa para *Minha ordem* se estava automática; a ordem é salva na hora). |
| 03/12/2026 | 1.26.0 | **Nome do sistema: Mais System** (título das páginas, menu, login, e-mails e textos enviados à Voalle). **Chamado × demanda:** quem pede **abre um chamado** e a equipe recebe uma **demanda**. *Minhas demandas* virou **Meus chamados**, *Nova demanda* virou **Abrir chamado**, e o botão de abrir saiu do menu lateral (fica só em *Meus chamados*). E-mails ao solicitante falam em "chamado". **Apontamento interno** fica só no Mais System: não vira mais relato na Voalle. **Cancelamento na Voalle:** `VOALLE_STATUS_CANCELAMENTO` passa a ter o padrão `8` (Cancelamento). |
| 03/12/2026 | 1.25.0 | **Histórico da demanda com o mais recente em cima**, e a caixa de comentário no topo do cartão. **Envio à Voalle pela triagem:** o formulário de envio (tipo, prioridade, local, cliente) saiu; tipo vem do código da categoria (ou da equipe / `VOALLE_TIPO_PADRAO`), prioridade do peso e prazo da triagem. O botão *Enviar para a Voalle* fica bloqueado até a triagem (com o motivo) e envia direto, com confirmação; o check *Precisa ir para a Voalle* da triagem envia na hora; o reenvio do menu ⋯ confirma e envia direto. **Excluir cancela na Voalle:** a solicitação aberta recebe relato com o motivo e o status de cancelamento (nova variável `VOALLE_STATUS_CANCELAMENTO`). Removidos: tela `voalle-enviar`, `public/js/voalle.js`, rotas `/voalle/pessoas` e `/voalle/atualizar-listas`. |
| 03/12/2026 | 1.24.0 | **Abertura automática na Voalle por setor:** em *Cadastros > Setores*, o admin marca/desmarca *Abertura automática na Voalle*. Demandas de setor desmarcado (setor do solicitante ou o informado no atendimento) ficam **só no sistema**, com evento interno explicando, e a equipe envia manualmente (*Enviar para a Voalle* ou *Integrar e concluir*). Na nova demanda, o setor aparece marcado e trava o check da Voalle. Banco: `setores.voalle_abertura_automatica`. |
| 02/12/2026 | 1.23.0 | **Sem rolagem na página** (computador) no **Kanban** (cada coluna rola por dentro) e na **demanda**: descrição recolhível (*Mostrar tudo / Mostrar menos*), histórico com rolagem própria que abre no evento mais recente e com a caixa de comentário no rodapé, lateral compacta. **Voalle no cartão Ações** (*Enviar para a Voalle* ou *Consultar status*); o reenvio foi para o menu ⋯ como *Reenviar para a Voalle (novo protocolo)*; protocolo com a data do envio nos dados. README: nova seção 3.6 (tela da demanda) e explicação de para que serve o envio manual, por que não duplica a demanda e o que o reenvio faz na Voalle. |
| 02/12/2026 | 1.22.0 | **Tela da demanda:** Triagem, Novo andamento/Reabrir e Apontamento interno viram botões no cartão *Ações* que abrem modais no meio da tela; menu **⋯** no cartão *Dados* com *Alterar solicitante* (o botão *Definir solicitante* só aparece sem solicitante) e *Excluir demanda* (o bloco de exclusão saiu da lateral e virou modal). **Tema claro/escuro/automático** escolhido no topo e salvo por pessoa (`usuarios.tema`, `POST /conta/tema`). Correções: o botão do andamento não fica mais travado em "Enviando..." ao cancelar a pergunta de integração à Voalle; a regra antiga de tipos de evento em `db/schema.sql` passou a aceitar `solicitante` (o esquema roda inteiro a cada início e falhava quando já havia trocas de solicitante gravadas). |
| 02/12/2026 | 1.21.0 | **Sem solicitante e troca de solicitante:** na abertura do atendimento, opção *Sem solicitante (definir depois)* (fica só no sistema). Na demanda, *Definir/Alterar solicitante* (solicitante, setor e motivo opcional): evento *Solicitante alterado* no histórico, aviso à pessoa e relato na Voalle quando há protocolo. Banco: `demandas.sem_solicitante` e o tipo de evento `solicitante`. Importadas 46 demandas do quadro de tarefas do Vanderson (sem solicitante, status *Recebida*). |
| 02/12/2026 | 1.20.0 | **Atendente registra demanda para si:** em *Nova demanda*, *Registrar um atendimento meu* com **solicitante** (cadastrado ou de fora) e **setor**, o atendente como responsável e o check **Enviar para a Voalle** (desmarcado = só no sistema). **Ao concluir** qualquer demanda sem protocolo na Voalle, a tela pergunta se deseja integrar (*Integrar e concluir* / *Concluir só no sistema*). Banco: `demandas.aberta_por`, `solicitante_externo`, `solicitante_setor_id`, `sem_voalle`. Dashboards e lixeira usam o nome/setor informados. |
| 02/12/2026 | 1.19.0 | **Kanban individual:** *Demandas › Kanban* passa a mostrar só as demandas em que o usuário logado é o responsável (título *Meu Kanban*); sai o filtro de responsável; a ordem só pode ser alterada pelo responsável; *Ordem da equipe* virou *Minha ordem*. |
| 02/12/2026 | 1.18.0 | **Organização pessoal** (menu para todos): quadro privado estilo Trello com listas e cartões livres; arrastar cartões entre listas e reordenar listas; cores de cartão e lista (paleta, seletor ou hexadecimal); cartão aberto com troca de lista, título, concluído, etiquetas, datas, checklist, membros, descrição, comentários e atividade (*Mostrar detalhes*); arquivar/excluir listas e cartões, com a gaveta discreta **Arquivados**. Banco: `usuarios.org_iniciado` e tabelas `org_*`. Usuário excluído de vez leva o quadro junto. Dados fictícios de demonstração da 1.16.0 removidos. |
| 02/12/2026 | 1.17.0 | **Dashboards: filtro por atendente** (Todos, Sem atendente ou uma pessoa da equipe), aplicado a indicadores, gráficos, quebras e lista, e mostrado no resumo do filtro. |
| 02/12/2026 | 1.16.0 | **Filtros nos Dashboards:** agrupamento (semanal/mensal/anual), período livre (De/Até), status (em aberto, encerradas ou andamento específico) e situação de entrega (em dia, atrasadas, sem prazo), aplicados a indicadores, gráficos e quebras, com resumo do filtro e avisos. Nova tabela **Demandas do filtro**. Situação de entrega também vale para demandas abertas (vencida = atrasada). **Minha conta:** o administrador não vê mais "fale com um administrador"; vê o atalho para Cadastros › Usuários. |
| 02/12/2026 | 1.15.1 | **Telas independentes:** Lista, Kanban, Dashboards e Excluídas não mostram mais abas para as outras telas, e as telas de Cadastros não mostram mais as abas entre si (cada uma tem o próprio título); a navegação é só pelo menu lateral. **Dashboards** virou item do menu sem submenu (o período semanal/mensal/anual fica só dentro da tela). Correção de texto: "Entregas dos últimos...". |
| 02/12/2026 | 1.15.0 | **Kanban da equipe** (Não iniciadas, Em andamento, Finalizadas; arrastar só dentro da coluna; ordenação por coluna no menu ⋮; resumo em gaveta com *Ver demanda completa*), **cores de prioridade** (nome + cor), **Dashboards** (semanal/mensal/anual: entregues, no prazo × atrasadas, tempo médio, por setor, pessoa, categoria e subcategoria, gráficos de tendência), **avisos de prazo** próximo/hoje/vencido (sino + e-mail, `PRAZO_AVISO_DIAS`), **menu lateral** com submenus ao passar o mouse para todos os perfis, **animação de carregamento** em envios e navegação e **regras de design** adaptadas da taste-skill (CLAUDE.md e CSS; cor dos itens internos trocada de roxo para verde-azulado). Banco: `tipos_andamento.etapa`, `demandas.kanban_posicao`, tabela `avisos_prazo`. |
| 02/12/2026 | 1.14.1 | Novo documento `docs/voalle-categorias-a-criar.txt`: comparação com as categorias que já existem na Voalle e roteiro do que criar (61 categorias e 63 matrizes, com códigos sugeridos). |
| 02/12/2026 | 1.14.0 | **Planilha de matrizes da Voalle**: `scripts/exportar-categorias.js` gera `docs/categorias-voalle.csv` (63 linhas: categorias, subcategorias e itens da T.I) para preencher os códigos de matriz e tipo, e `scripts/importar-matrizes.js` importa (com modo `--simular`). Confirmado que a API da Voalle não tem endpoint que liste as matrizes. |
| 02/12/2026 | 1.13.0 | **Categorias em 3 níveis** (categoria › subcategoria › item) na triagem, nos cadastros, na exibição e na Voalle; a matriz vale do nível mais específico. **Categorias oficiais da equipe Sistemas (T.I)** cadastradas automaticamente: 8 categorias, 46 subcategorias e 9 itens (Problemas na Voalle). Exemplo *Geral › Outros* desativado. Nova coluna `demandas.item_id`. |
| 02/12/2026 | 1.12.1 | Correção: o administrador inicial do `.env` era recriado a cada início do sistema quando o admin original tinha o e-mail alterado. Agora ele só é criado na primeira instalação (quando não existe nenhum admin). O usuário "Administrador" duplicado foi removido. |
| 02/12/2026 | 1.12.0 | **Título no protocolo da Voalle**: equipes com tipo e SLA definidos em *Cadastros > Equipes* abrem pela abertura detalhada, com o título da demanda no cabeçalho (a simplificada não tem campo de título e mostra o nome do tipo). Título enviado sem o número da demanda. README explica que o parâmetro do ERP precisa de tipo interno. |
| 02/12/2026 | 1.11.0 | **Toda demanda abre protocolo na Voalle automaticamente**, pela abertura simplificada (`opensolicitation`), só com título, descrição e solicitante; o tipo/local vêm do parâmetro do ERP "Abre Solicitação – Via API", com tipo/SLA alternativos opcionais por equipe. **Triagem aplica a matriz da categoria** (`solicitationmaintenance`: tipo, SLA, prazo e GUT recalculados); novo campo "Matriz Voalle"/"Tipo Voalle" em Categorias. **Conclusão encerra a solicitação** (status 4) com a solução. **Reabertura** de solicitação já encerrada abre novo protocolo. Novas variáveis `VOALLE_ABERTURA_AUTOMATICA` e `VOALLE_STATUS_CONCLUSAO` = 4 por padrão. |
| 30/11/2026 | 1.10.0 | **Excluídas no Painel da equipe** (aba com contador; atendentes consultam, admin age). **Lixeira de usuários**: excluir move para a lixeira (perde o acesso, libera e-mail/CPF com cópia guardada); **Restaurar** ou **Excluir do histórico**. **Abertura automática na Voalle** por equipe (tipo, SLA não manual e local em *Cadastros > Equipes*): a solicitação é criada junto com a demanda, e **comentários, apontamentos, andamentos, triagem (prazo/categoria), suporte, solução e reabertura viram relatos**, assinados por quem fez a ação (ou pelo integrador). |
| 30/11/2026 | 1.9.0 | **Lixeira de demandas**: excluir passa a mover para a lixeira (some de tudo, mas guarda histórico e imagens). Em *Cadastros > Excluídas*: **Restaurar** (volta como estava, com e-mail ao solicitante), **Excluir definitivamente** e **Remover do histórico** dos registros. Botão **Remover do histórico** também em *Usuários excluídos*. Novo serviço `lixeira.js`; colunas `demandas.excluida_em`, `excluida_por`, `motivo_exclusao`. |
| 30/11/2026 | 1.8.0 | **Exclusão de usuários** pelo admin: apagado por completo se não tem registros, ou com **histórico preservado** (some da lista, perde o acesso, e-mail/CPF/senha apagados e liberados, nome mantido como "(excluído)", demandas em que era responsável voltam para *Sem atendente*); tabela *Usuários excluídos*. **Imagens na abertura da demanda** (mesmo esquema dos comentários), exibidas no card Descrição. Confirmações de exclusão via `data-confirmar`. |
| 30/11/2026 | 1.7.1 | Formulário de novo usuário reorganizado: rótulo em cada campo, CPF em destaque e obrigatório, com formatação automática (também na lista de usuários). Aviso no topo de *Cadastros > Usuários* com os usuários ativos sem CPF. |
| 30/11/2026 | 1.7.0 | **Exclusão de demandas pelo administrador** (só da própria equipe): motivo e confirmação pelo número da demanda; apaga demanda, histórico, imagens (inclusive do disco) e notificações; registro em `demandas_excluidas` e na nova aba *Cadastros > Excluídas*; e-mail ao solicitante; a solicitação na Voalle é mantida, com aviso. |
| 30/11/2026 | 1.6.2 | Ícone da Mais Internet como ícone do site: favicon (com `/favicon.ico` redirecionando), atalho do celular, topo das telas e tela de login. |
| 30/11/2026 | 1.6.1 | Ajuste visual conferido na documentação oficial do Material UI (via MCP `mui-mcp`): texto do corpo e botões em 14px e espaçamento dos botões conforme o MUI. Paleta, textos, divisores e tema escuro já conferiam. |
| 30/11/2026 | 1.6.0 | **Imagens** em comentários, apontamentos e andamentos: várias por envio, uma abaixo da outra, com descrição por imagem e/ou geral, colar print com Ctrl+V, validação pela assinatura do arquivo e acesso controlado (`/anexos/:id`), volume Docker `anexos`. **Central de notificações** para todos: sino com contador (atualiza sozinho), menu com botão Ir, tela com ler/excluir uma, ler todas, excluir lidas e excluir todas, com avisos de nova demanda, responsável, prazo, andamento, comentário, apontamento, reabertura e Voalle. **Interface Material Design** (paleta MUI, Roboto, Material Symbols, tema escuro automático) e **MCP do Material UI** em `.mcp.json`. Novas tabelas `anexos` e `notificacoes`; variáveis `UPLOAD_DIR` e `UPLOAD_MAX_MB`. |
| 30/11/2026 | 1.5.0 | **Equipes de atendimento** (Sistemas (T.I) e Marketing): o solicitante escolhe a equipe, cada equipe tem fila, painel e e-mails próprios, e uma não vê as demandas da outra (nem o admin). Admin gerencia usuários de todas as equipes e define quem atende cada uma (aba Equipes, categorias por equipe). **CPF obrigatório** nos usuários. **Voalle automática**: solicitante e responsável pelo CPF, prazo da última triagem (SLA Manual), descrição com demanda, suporte de terceiros e solução, responsável trocado ao assumir, e relatos automáticos de suporte de terceiros e conclusão. Mensagem obrigatória ao concluir e ao encaminhar ao suporte. Correção: IDs `BIGINT` agora voltam como número. |
| 30/11/2026 | 1.4.0 | **Integração real com a Voalle**: módulo ajustado à API oficial (token com `syndata`; tipos internos, SLAs e locais paginados com cache de 10 min; busca de pessoa por CPF/CNPJ; abertura de solicitação interna `opendetailedsolicitation` com SLA Manual usando o prazo da demanda; consulta via `getsolicitationdata`). Nova tela de envio (solicitante Voalle, cliente opcional, tipo por equipe, SLA, prioridade, local). Campos `usuarios.voalle_pessoa_id` (ID Voalle no cadastro de usuários) e `demandas.voalle_assignment_id`. Variáveis `VOALLE_PESSOA_ID_PADRAO`, `VOALLE_TIPO_PADRAO`, `VOALLE_SLA_PADRAO` e `VOALLE_LOCAL_PADRAO`; removidas `VOALLE_PATH_*`, `VOALLE_USERNAME`, `VOALLE_PASSWORD` e `VOALLE_GRANT_TYPE`. |
| 18/11/2026 | 1.3.1 | Porta padrão alterada de 3000 para **4000** (sistema, Docker, `.env`, firewall e links dos e-mails), para rodar junto com outro sistema que usa a 3000. |
| 18/11/2026 | 1.3.0 | Docker: `Dockerfile` e `docker-compose.yml` (PostgreSQL 17 com volume persistente + sistema, reinício automático, fuso de São Paulo), novas variáveis `POSTGRES_USER`, `POSTGRES_PASSWORD` e `PORTA_EXTERNA`, e comandos de operação e backup. Docker passa a ser a forma recomendada. |
| 18/11/2026 | 1.2.0 | Acesso pela rede local: nova variável `HOST`, o servidor mostra o endereço de rede ao iniciar, e foi documentada a liberação da porta no firewall e o `APP_URL` com o IP. |
| 18/11/2026 | 1.1.0 | Novo comando `npm run local`: roda o sistema sem instalar PostgreSQL, com banco embutido e dados em `.pgdata/`. |
| 18/11/2026 | 1.0.0 | Primeira versão: Fase 1 completa (login, perfis, nova demanda, minhas demandas, painel com filtros e prazo vencido, detalhe com triagem, assumir, andamento, reabertura, comentários e apontamentos, histórico, e-mails automáticos, cadastros do admin) e estrutura da Fase 2 (módulo Voalle com token, busca de cliente, tipos, setores, criação de solicitação, consulta de status, log de chamadas, bloqueio de duplicidade). |
