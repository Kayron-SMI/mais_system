# Roteiro: Sistema de Pedidos Internos (Mais Internet)

## 1. Ideia do projeto
Hoje os pedidos chegam ao setor de Sistemas por vários canais, sem controle de quem atende, de prazo ou de andamento. A ideia é criar um sistema interno onde:
- quem pede descreve a demanda;
- a equipe organiza e atende;
- o solicitante acompanha tudo até a conclusão, com avisos por e-mail.

O sistema também se integra à API da Voalle para criar solicitações direto na Voalle.

## 2. Perfis de usuário
- **Solicitante**: abre demandas e acompanha as suas. O perfil mostra nome e setor (ex.: Bruna – Comercial).
- **Atendente** (Jeff e Vann): faz a triagem, assume, atualiza e conclui demandas. Também envia solicitações para a Voalle.
- **Administrador**: faz tudo o que o atendente faz e ainda gerencia usuários, setores, categorias e tipos de andamento.

## 3. Fluxo de uma demanda
1. O solicitante abre a demanda informando só título e descrição.
2. A equipe recebe um e-mail com quem pediu e o que foi pedido.
3. A demanda entra no painel como **Sem atendente**.
4. O atendente faz a triagem e define:
   - responsável (Jeff, Vann ou sem atendente);
   - categoria e subcategoria;
   - peso (1 a 5);
   - prazo (definido sempre pela equipe).
5. O solicitante recebe um e-mail com responsável, prazo e link da demanda.
6. A cada andamento, o solicitante recebe um e-mail com status, prazo e link.
7. Se a demanda precisar ir para a Voalle, o atendente cria a solicitação por dentro do sistema (ver item 8).
8. A demanda é encerrada quando concluída e pode ser reaberta se necessário.

## 4. Telas
- **Login** e **Minha conta** (com troca de senha).
- **Nova demanda**: formulário simples para o solicitante.
- **Minhas demandas**: lista do solicitante com status, prazo, responsável e protocolo Voalle, quando houver.
- **Painel da equipe**: todas as demandas, com:
  - filtros por responsável (Jeff, Vann, Sem atendente), status e busca;
  - destaque para prazo vencido.
- **Detalhe da demanda**:
  - dados, histórico completo e comentários;
  - ações de triagem, andamento, assumir, reabrir e enviar para a Voalle.
- **Cadastros** (admin): usuários, setores, categorias e tipos de andamento.

## 5. Histórico, logs e apontamentos
- Todo evento fica registrado com autor, data e hora: abertura, triagem, andamento, comentário, apontamento e envio para a Voalle.
- **Apontamentos internos** aparecem só para a equipe.
- **Comentários** são visíveis para os dois lados e geram aviso para a outra parte.

## 6. Cadastros iniciais
- **Setores**: Sistemas, Comercial, Atendimento, Financeiro, Customer Success.
- **Tipos de andamento**:
  - Recebida
  - Em análise
  - Em execução
  - Aguardando solicitante
  - Encaminhada ao suporte
  - Concluída (encerra a demanda)
- **Categorias**: as categorias e subcategorias já mapeadas no novo fluxo (sem Câmeras).

## 7. E-mails automáticos
| Evento                     | Quem recebe          |
|----------------------------|----------------------|
| Nova demanda               | Equipe (atendentes)  |
| Triagem feita              | Solicitante          |
| Novo andamento             | Solicitante          |
| Novo comentário            | A outra parte        |
| Solicitação criada na Voalle | Solicitante (com nº do protocolo) |

Todos os e-mails levam o link direto para a demanda.

## 8. Integração com a Voalle (API)

### Ideia
Criar a solicitação direto na Voalle pelo sistema, sem abrir a Voalle e redigitar tudo. O protocolo gerado fica guardado na demanda.

### Como funciona
1. Na triagem, o atendente marca que a demanda precisa ir para a Voalle (ex.: envolve cliente ou contrato, ou o andamento "Encaminhada ao suporte").
2. O sistema mostra um formulário com:
   - cliente/contrato (busca na Voalle por código, CPF/CNPJ ou nome);
   - tipo de solicitação/assunto (lista vinda da Voalle);
   - setor/equipe de destino na Voalle;
   - descrição (já preenchida com o texto da demanda).
3. O atendente confirma e o sistema chama a API da Voalle para criar a solicitação.
4. A Voalle devolve o número do protocolo. O sistema salva o protocolo na demanda e registra o envio no histórico.
5. Se der erro, o atendente vê a mensagem, a demanda fica com "Falha no envio" e é possível tentar de novo.
6. (Fase 2) O sistema consulta de tempos em tempos o status da solicitação na Voalle e atualiza o andamento da demanda sozinho.

### O que precisa no sistema
- Credenciais da API (endereço, usuário/cliente e senha/segredo) no arquivo `.env`, nunca no código.
- Módulo próprio `voalle.js` com as funções:
  - obter token de acesso e renová-lo quando expirar;
  - buscar cliente/contrato;
  - listar tipos de solicitação;
  - criar solicitação;
  - consultar status.
- Campos novos na demanda: protocolo Voalle, data de envio e status da integração.
- Tabela de log das chamadas à API, com: data, quem enviou, o que foi enviado, resposta, sucesso ou erro.
- Permissões: só a equipe (atendente/admin) envia para a Voalle. O solicitante só vê o número do protocolo.

### Cuidados
- Enviar à Voalle só os dados de cliente necessários e registrar quem enviou cada solicitação.
- Evitar duplicidade: se a demanda já tem protocolo, bloquear novo envio. Reenviar só com confirmação.
- Respeitar os limites de uso da API (sem consultas automáticas em excesso).

## 9. Passos para construir

### Fase 1 – Sistema de demandas
1. Definir a tecnologia: Node.js + Express, PostgreSQL e páginas em EJS.
2. Montar o banco com as tabelas:
   - setores, usuários, categorias, tipos de andamento;
   - demandas;
   - eventos (o histórico).
3. Carregar os cadastros iniciais: setores, categorias, andamentos e usuário administrador.
4. Criar o login e as permissões de cada perfil.
5. Criar as telas do solicitante: Nova demanda e Minhas demandas.
6. Criar as telas da equipe: painel com filtros e detalhe com triagem e andamentos.
7. Fazer o histórico: cada ação vira um evento, separando o que é interno do que é público.
8. Configurar o SMTP e os e-mails automáticos.
9. Criar a área de cadastros do admin.
10. Testar o fluxo completo: abrir, triar, dar andamento, comentar e concluir.
11. Implantar no servidor interno, criar os usuários reais (Jeff, Vann e solicitantes) e divulgar o link para os setores.

### Fase 2 – Integração Voalle
12. Conseguir com a Voalle o acesso à API (credenciais e documentação) e confirmar os endpoints de:
    - autenticação;
    - busca de cliente/contrato;
    - tipos de solicitação;
    - abertura de solicitação/protocolo;
    - consulta de status.
13. Testar as chamadas fora do sistema (Postman/Insomnia), de preferência em ambiente de testes.
14. Criar o módulo `voalle.js` com autenticação e tratamento de erros.
15. Adicionar os campos novos na demanda e a tabela de log da integração.
16. Montar a tela de envio dentro do detalhe da demanda.
17. Gravar o protocolo e o evento no histórico, e incluir o protocolo no e-mail ao solicitante.
18. Testar com solicitações reais de baixo risco antes de liberar para a equipe.
19. Fazer a sincronização automática do status da Voalle.

## 10. Próximas versões
- Anexos nas demandas.
- Indicadores:
  - volume por setor e categoria;
  - prazo cumprido;
  - tempo médio de atendimento;
  - demandas enviadas à Voalle.
- Aviso de prazo próximo do vencimento.
