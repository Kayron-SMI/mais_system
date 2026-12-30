-- Esquema do Sistema de Pedidos Internos.
-- Idempotente: pode ser executado várias vezes (npm run db:schema).
-- Alterações futuras: acrescente no FINAL deste arquivo usando
-- "ALTER TABLE ... ADD COLUMN IF NOT EXISTS ..." e registre no README.

CREATE TABLE IF NOT EXISTS setores (
  id    SERIAL PRIMARY KEY,
  nome  TEXT NOT NULL UNIQUE,
  ativo BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS usuarios (
  id         SERIAL PRIMARY KEY,
  nome       TEXT NOT NULL,
  email      TEXT NOT NULL UNIQUE,
  senha_hash TEXT NOT NULL,
  perfil     TEXT NOT NULL CHECK (perfil IN ('solicitante', 'atendente', 'admin')),
  setor_id   INT REFERENCES setores(id),
  ativo      BOOLEAN NOT NULL DEFAULT TRUE,
  criado_em  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Categorias e subcategorias na mesma tabela (subcategoria = tem categoria_pai_id)
CREATE TABLE IF NOT EXISTS categorias (
  id               SERIAL PRIMARY KEY,
  nome             TEXT NOT NULL,
  categoria_pai_id INT REFERENCES categorias(id),
  ativo            BOOLEAN NOT NULL DEFAULT TRUE
);
CREATE UNIQUE INDEX IF NOT EXISTS categorias_nome_pai_uk
  ON categorias (COALESCE(categoria_pai_id, 0), lower(nome));

CREATE TABLE IF NOT EXISTS tipos_andamento (
  id      SERIAL PRIMARY KEY,
  nome    TEXT NOT NULL UNIQUE,
  ordem   INT NOT NULL DEFAULT 0,
  encerra BOOLEAN NOT NULL DEFAULT FALSE,
  ativo   BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS demandas (
  id               SERIAL PRIMARY KEY,
  titulo           TEXT NOT NULL,
  descricao        TEXT NOT NULL,
  solicitante_id   INT NOT NULL REFERENCES usuarios(id),
  responsavel_id   INT REFERENCES usuarios(id),
  categoria_id     INT REFERENCES categorias(id),
  subcategoria_id  INT REFERENCES categorias(id),
  peso             SMALLINT CHECK (peso BETWEEN 1 AND 5),
  prazo            DATE,
  status_id        INT NOT NULL REFERENCES tipos_andamento(id),
  encerrada        BOOLEAN NOT NULL DEFAULT FALSE,
  triada_em        TIMESTAMPTZ,
  concluida_em     TIMESTAMPTZ,
  criada_em        TIMESTAMPTZ NOT NULL DEFAULT now(),
  atualizada_em    TIMESTAMPTZ NOT NULL DEFAULT now(),
  -- Integração Voalle
  precisa_voalle            BOOLEAN NOT NULL DEFAULT FALSE,
  voalle_protocolo          TEXT,
  voalle_enviado_em         TIMESTAMPTZ,
  voalle_status_integracao  TEXT CHECK (voalle_status_integracao IN ('pendente', 'enviado', 'falha'))
);
CREATE INDEX IF NOT EXISTS demandas_solicitante_idx ON demandas (solicitante_id);
CREATE INDEX IF NOT EXISTS demandas_responsavel_idx ON demandas (responsavel_id);
CREATE INDEX IF NOT EXISTS demandas_encerrada_prazo_idx ON demandas (encerrada, prazo);

-- Histórico: todo evento da demanda (interno = só a equipe vê)
CREATE TABLE IF NOT EXISTS eventos (
  id         SERIAL PRIMARY KEY,
  demanda_id INT NOT NULL REFERENCES demandas(id) ON DELETE CASCADE,
  autor_id   INT REFERENCES usuarios(id),
  tipo       TEXT NOT NULL CHECK (tipo IN (
               'abertura', 'triagem', 'assumir', 'andamento', 'comentario',
               'apontamento', 'reabertura', 'voalle_envio', 'voalle_falha', 'voalle_status')),
  texto      TEXT,
  dados      JSONB,
  interno    BOOLEAN NOT NULL DEFAULT FALSE,
  criado_em  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS eventos_demanda_idx ON eventos (demanda_id, criado_em);

-- Log de todas as chamadas à API da Voalle
CREATE TABLE IF NOT EXISTS voalle_logs (
  id          SERIAL PRIMARY KEY,
  demanda_id  INT REFERENCES demandas(id) ON DELETE SET NULL,
  usuario_id  INT REFERENCES usuarios(id),
  operacao    TEXT NOT NULL,
  metodo      TEXT,
  url         TEXT,
  requisicao  JSONB,
  resposta    JSONB,
  http_status INT,
  sucesso     BOOLEAN NOT NULL,
  erro        TEXT,
  criado_em   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS voalle_logs_demanda_idx ON voalle_logs (demanda_id, criado_em);

-- Sessões de login (connect-pg-simple)
CREATE TABLE IF NOT EXISTS "session" (
  "sid"    VARCHAR NOT NULL COLLATE "default" PRIMARY KEY,
  "sess"   JSON NOT NULL,
  "expire" TIMESTAMP(6) NOT NULL
);
CREATE INDEX IF NOT EXISTS "IDX_session_expire" ON "session" ("expire");

-- v1.4.0 – Integração Voalle real (solicitação interna)
-- ID da pessoa/colaborador na Voalle (usado como solicitante "personId")
ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS voalle_pessoa_id BIGINT;
-- Id interno da tarefa (assignmentId) devolvido pela Voalle junto com o protocolo
ALTER TABLE demandas ADD COLUMN IF NOT EXISTS voalle_assignment_id BIGINT;

-- v1.5.0 – Equipes de atendimento (Sistemas, Marketing...) e CPF dos usuários
CREATE TABLE IF NOT EXISTS equipes (
  id    SERIAL PRIMARY KEY,
  nome  TEXT NOT NULL UNIQUE,
  ativo BOOLEAN NOT NULL DEFAULT TRUE
);
INSERT INTO equipes (nome) VALUES ('Sistemas (T.I)'), ('Marketing') ON CONFLICT (nome) DO NOTHING;

-- CPF (só dígitos): identifica o usuário na Voalle (solicitante e responsável)
ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS cpf TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS usuarios_cpf_uk ON usuarios (cpf) WHERE cpf IS NOT NULL;
-- Equipe que o atendente/admin atende (solicitante puro fica sem equipe)
ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS equipe_id INT REFERENCES equipes(id);
UPDATE usuarios SET equipe_id = (SELECT id FROM equipes WHERE nome = 'Sistemas (T.I)')
 WHERE equipe_id IS NULL AND perfil IN ('atendente', 'admin');

-- Equipe destino da demanda (cada equipe só vê as suas)
ALTER TABLE demandas ADD COLUMN IF NOT EXISTS equipe_id INT REFERENCES equipes(id);
UPDATE demandas SET equipe_id = (SELECT id FROM equipes WHERE nome = 'Sistemas (T.I)') WHERE equipe_id IS NULL;
ALTER TABLE demandas ALTER COLUMN equipe_id SET NOT NULL;
CREATE INDEX IF NOT EXISTS demandas_equipe_idx ON demandas (equipe_id, encerrada);

-- Categorias por equipe (NULL = vale para todas as equipes)
ALTER TABLE categorias ADD COLUMN IF NOT EXISTS equipe_id INT REFERENCES equipes(id);

-- Novos tipos de evento: sincronização com a Voalle (responsável e relatos)
ALTER TABLE eventos DROP CONSTRAINT IF EXISTS eventos_tipo_check;
-- (inclui os tipos das versões seguintes: o esquema roda inteiro a cada início e esta regra não pode recusar eventos já gravados)
ALTER TABLE eventos ADD CONSTRAINT eventos_tipo_check CHECK (tipo IN (
  'abertura', 'triagem', 'assumir', 'andamento', 'comentario', 'apontamento', 'reabertura', 'solicitante', 'edicao', 'checklist',
  'transferencia', 'voalle_envio', 'voalle_falha', 'voalle_status', 'voalle_sync'));

-- v1.6.0 – Imagens anexadas a comentários, apontamentos e andamentos
CREATE TABLE IF NOT EXISTS anexos (
  id            SERIAL PRIMARY KEY,
  evento_id     INT NOT NULL REFERENCES eventos(id) ON DELETE CASCADE,
  demanda_id    INT NOT NULL REFERENCES demandas(id) ON DELETE CASCADE,
  arquivo       TEXT NOT NULL UNIQUE,      -- nome no disco (aleatório)
  nome_original TEXT NOT NULL,
  mime          TEXT NOT NULL,
  tamanho       INT NOT NULL,
  legenda       TEXT,                      -- descrição desta imagem (opcional)
  ordem         SMALLINT NOT NULL DEFAULT 0,
  criado_em     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS anexos_evento_idx ON anexos (evento_id, ordem);

-- v1.6.0 – Central de notificações
CREATE TABLE IF NOT EXISTS notificacoes (
  id         SERIAL PRIMARY KEY,
  usuario_id INT NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  demanda_id INT NOT NULL REFERENCES demandas(id) ON DELETE CASCADE,
  evento_id  INT REFERENCES eventos(id) ON DELETE CASCADE,
  tipo       TEXT NOT NULL,
  titulo     TEXT NOT NULL,
  texto      TEXT,
  lida       BOOLEAN NOT NULL DEFAULT FALSE,
  criada_em  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS notificacoes_usuario_idx ON notificacoes (usuario_id, lida, criada_em DESC);

-- v1.7.0 – Registro de demandas excluídas pelo administrador (a demanda, o histórico e as imagens são apagados)
CREATE TABLE IF NOT EXISTS demandas_excluidas (
  id               SERIAL PRIMARY KEY,
  demanda_id       INT NOT NULL,
  titulo           TEXT NOT NULL,
  equipe_id        INT REFERENCES equipes(id),
  equipe_nome      TEXT,
  solicitante_id   INT REFERENCES usuarios(id) ON DELETE SET NULL,
  solicitante_nome TEXT,
  voalle_protocolo TEXT,
  motivo           TEXT NOT NULL,
  resumo           JSONB,                 -- cópia dos dados principais e contagens
  excluida_por     INT REFERENCES usuarios(id) ON DELETE SET NULL,
  excluida_em      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS demandas_excluidas_equipe_idx ON demandas_excluidas (equipe_id, excluida_em DESC);

-- v1.8.0 – Exclusão de usuários
-- Usuário com histórico: o cadastro é "esvaziado" (sem e-mail, CPF e senha válidos), mantendo só o nome para o histórico.
ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS excluido_em TIMESTAMPTZ;
ALTER TABLE usuarios ALTER COLUMN email DROP NOT NULL;
CREATE TABLE IF NOT EXISTS usuarios_excluidos (
  id           SERIAL PRIMARY KEY,
  usuario_id   INT,                -- id antigo (NULL se o cadastro foi apagado por completo)
  nome         TEXT NOT NULL,
  perfil       TEXT,
  equipe_nome  TEXT,
  modo         TEXT NOT NULL CHECK (modo IN ('apagado', 'historico_preservado')),
  detalhes     JSONB,              -- contagens de registros ligados ao usuário
  excluido_por INT REFERENCES usuarios(id) ON DELETE SET NULL,
  excluido_em  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- v1.9.0 – Lixeira de demandas: excluir move para a lixeira (dá para restaurar); "excluir definitivamente" apaga de vez
ALTER TABLE demandas ADD COLUMN IF NOT EXISTS excluida_em TIMESTAMPTZ;
ALTER TABLE demandas ADD COLUMN IF NOT EXISTS excluida_por INT REFERENCES usuarios(id) ON DELETE SET NULL;
ALTER TABLE demandas ADD COLUMN IF NOT EXISTS motivo_exclusao TEXT;
CREATE INDEX IF NOT EXISTS demandas_lixeira_idx ON demandas (equipe_id, excluida_em) WHERE excluida_em IS NOT NULL;

-- v1.10.0 – Lixeira de usuários: excluir move para a lixeira (dá para restaurar); "excluir do histórico" apaga de vez
ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS excluido_por INT REFERENCES usuarios(id) ON DELETE SET NULL;
ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS email_original TEXT;  -- e-mail guardado enquanto está na lixeira (o campo email fica livre)
ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS cpf_original TEXT;    -- idem para o CPF
ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS apagado_em TIMESTAMPTZ; -- preenchido = excluído de vez (só o nome ficou para o histórico)
-- Exclusões feitas antes da lixeira já tinham apagado os dados: contam como "excluído de vez"
UPDATE usuarios SET apagado_em = excluido_em WHERE excluido_em IS NOT NULL AND apagado_em IS NULL AND email_original IS NULL AND cpf_original IS NULL;

-- v1.10.0 – Abertura automática na Voalle (configurada por equipe)
ALTER TABLE equipes ADD COLUMN IF NOT EXISTS voalle_auto BOOLEAN NOT NULL DEFAULT FALSE; -- abre a solicitação assim que a demanda é aberta
ALTER TABLE equipes ADD COLUMN IF NOT EXISTS voalle_tipo_id INT;   -- tipo de solicitação (interna) usado na abertura
ALTER TABLE equipes ADD COLUMN IF NOT EXISTS voalle_sla_id INT;    -- SLA usado na abertura (não pode ser Manual: ainda não há prazo)
ALTER TABLE equipes ADD COLUMN IF NOT EXISTS voalle_local_id INT;  -- local de atendimento (opcional)

-- v1.11.0 – Toda demanda abre protocolo na Voalle (abertura simplificada); triagem aplica a matriz da categoria; encerramento
ALTER TABLE categorias ADD COLUMN IF NOT EXISTS voalle_matriz_codigo TEXT; -- código da matriz de categorização da Voalle
ALTER TABLE categorias ADD COLUMN IF NOT EXISTS voalle_tipo_codigo TEXT;   -- código do tipo de solicitação (opcional)
ALTER TABLE demandas ADD COLUMN IF NOT EXISTS voalle_matriz_aplicada TEXT;      -- última matriz aplicada na triagem
ALTER TABLE demandas ADD COLUMN IF NOT EXISTS voalle_encerrada_em TIMESTAMPTZ;  -- quando a solicitação foi encerrada na Voalle

-- v1.13.0 – Terceiro nível de categoria (categoria › subcategoria › item)
ALTER TABLE demandas ADD COLUMN IF NOT EXISTS item_id INT REFERENCES categorias(id);

-- v1.15.0 – Kanban, avisos de prazo e dashboards
-- Etapa do Kanban de cada tipo de andamento: nao_iniciada | andamento | finalizada (finalizada = encerra a demanda)
ALTER TABLE tipos_andamento ADD COLUMN IF NOT EXISTS etapa TEXT;
UPDATE tipos_andamento
   SET etapa = CASE WHEN encerra THEN 'finalizada' WHEN nome = 'Recebida' THEN 'nao_iniciada' ELSE 'andamento' END
 WHERE etapa IS NULL;
-- Posição da demanda dentro da coluna do Kanban (organização da equipe; vazio = depois das organizadas)
ALTER TABLE demandas ADD COLUMN IF NOT EXISTS kanban_posicao INT;
-- Avisos de prazo já enviados (um por demanda, tipo e prazo: se o prazo mudar, avisa de novo)
CREATE TABLE IF NOT EXISTS avisos_prazo (
  demanda_id INT NOT NULL REFERENCES demandas(id) ON DELETE CASCADE,
  tipo       TEXT NOT NULL CHECK (tipo IN ('prazo_proximo', 'prazo_hoje', 'prazo_vencido')),
  prazo      DATE NOT NULL,
  avisado_em TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (demanda_id, tipo, prazo)
);
CREATE INDEX IF NOT EXISTS demandas_concluida_idx ON demandas (equipe_id, concluida_em) WHERE concluida_em IS NOT NULL;

-- v1.18.0 – Organização pessoal: quadro estilo Trello, um por usuário e privado (só o dono vê e mexe)
ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS org_iniciado BOOLEAN NOT NULL DEFAULT FALSE; -- já ganhou as listas e etiquetas iniciais
CREATE TABLE IF NOT EXISTS org_listas (
  id           SERIAL PRIMARY KEY,
  usuario_id   INT NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  titulo       TEXT NOT NULL,
  cor          TEXT,                 -- #rrggbb ou vazio
  posicao      INT NOT NULL DEFAULT 0,
  arquivada_em TIMESTAMPTZ,          -- preenchido = arquivada (some do quadro, fica em "Arquivados")
  criada_em    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS org_listas_usuario_idx ON org_listas (usuario_id, posicao);
CREATE TABLE IF NOT EXISTS org_cartoes (
  id            SERIAL PRIMARY KEY,
  usuario_id    INT NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  lista_id      INT NOT NULL REFERENCES org_listas(id) ON DELETE CASCADE,
  titulo        TEXT NOT NULL,
  descricao     TEXT,
  cor           TEXT,
  posicao       INT NOT NULL DEFAULT 0,
  concluido     BOOLEAN NOT NULL DEFAULT FALSE,
  inicio        DATE,
  prazo         DATE,
  arquivado_em  TIMESTAMPTZ,
  criado_em     TIMESTAMPTZ NOT NULL DEFAULT now(),
  atualizado_em TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS org_cartoes_lista_idx ON org_cartoes (lista_id, posicao);
CREATE INDEX IF NOT EXISTS org_cartoes_usuario_idx ON org_cartoes (usuario_id);
CREATE TABLE IF NOT EXISTS org_etiquetas (
  id         SERIAL PRIMARY KEY,
  usuario_id INT NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  nome       TEXT NOT NULL DEFAULT '',
  cor        TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS org_cartao_etiquetas (
  cartao_id   INT NOT NULL REFERENCES org_cartoes(id) ON DELETE CASCADE,
  etiqueta_id INT NOT NULL REFERENCES org_etiquetas(id) ON DELETE CASCADE,
  PRIMARY KEY (cartao_id, etiqueta_id)
);
CREATE TABLE IF NOT EXISTS org_cartao_membros (
  cartao_id  INT NOT NULL REFERENCES org_cartoes(id) ON DELETE CASCADE,
  usuario_id INT NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  PRIMARY KEY (cartao_id, usuario_id)
);
CREATE TABLE IF NOT EXISTS org_checklist (
  id        SERIAL PRIMARY KEY,
  cartao_id INT NOT NULL REFERENCES org_cartoes(id) ON DELETE CASCADE,
  texto     TEXT NOT NULL,
  feito     BOOLEAN NOT NULL DEFAULT FALSE,
  posicao   INT NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS org_checklist_cartao_idx ON org_checklist (cartao_id, posicao);
-- Comentários e atividade do cartão (atividade = registro automático: criou, moveu, concluiu...)
CREATE TABLE IF NOT EXISTS org_atividades (
  id         SERIAL PRIMARY KEY,
  cartao_id  INT NOT NULL REFERENCES org_cartoes(id) ON DELETE CASCADE,
  usuario_id INT REFERENCES usuarios(id) ON DELETE SET NULL,
  tipo       TEXT NOT NULL CHECK (tipo IN ('comentario', 'atividade')),
  texto      TEXT NOT NULL,
  criado_em  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS org_atividades_cartao_idx ON org_atividades (cartao_id, criado_em);

-- v1.20.0 – Atendente abre demanda para si mesmo (informa o solicitante e o setor) e escolhe se vai para a Voalle
ALTER TABLE demandas ADD COLUMN IF NOT EXISTS aberta_por INT REFERENCES usuarios(id) ON DELETE SET NULL; -- quem registrou (atendente)
ALTER TABLE demandas ADD COLUMN IF NOT EXISTS solicitante_externo TEXT;   -- nome de quem pediu, quando não é usuário do sistema
ALTER TABLE demandas ADD COLUMN IF NOT EXISTS solicitante_setor_id INT REFERENCES setores(id); -- setor informado na abertura (vale no lugar do setor do cadastro)
ALTER TABLE demandas ADD COLUMN IF NOT EXISTS sem_voalle BOOLEAN NOT NULL DEFAULT FALSE; -- "Enviar para a Voalle" desmarcado: fica só no sistema

-- v1.21.0 – Demanda sem solicitante (definido depois) e troca de solicitante com histórico
-- sem_solicitante = TRUE: ainda não se sabe quem pediu; solicitante_id guarda quem registrou (só para o vínculo),
-- não conta como solicitante (não recebe avisos de solicitante, não aparece em "Minhas demandas") e não vai para a Voalle.
ALTER TABLE demandas ADD COLUMN IF NOT EXISTS sem_solicitante BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE eventos DROP CONSTRAINT IF EXISTS eventos_tipo_check;
ALTER TABLE eventos ADD CONSTRAINT eventos_tipo_check CHECK (tipo IN (
  'abertura', 'triagem', 'assumir', 'andamento', 'comentario', 'apontamento', 'reabertura', 'solicitante', 'edicao', 'checklist',
  'transferencia', 'voalle_envio', 'voalle_falha', 'voalle_status', 'voalle_sync'));

-- v1.22.0 – Tema da interface escolhido por cada pessoa: auto (segue o sistema operacional), claro ou escuro
ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS tema TEXT NOT NULL DEFAULT 'auto';
ALTER TABLE usuarios DROP CONSTRAINT IF EXISTS usuarios_tema_check;
ALTER TABLE usuarios ADD CONSTRAINT usuarios_tema_check CHECK (tema IN ('auto', 'claro', 'escuro'));

-- v1.24.0 – Abertura automática na Voalle por setor do solicitante (Cadastros > Setores).
-- FALSE: demandas desse setor ficam só no sistema (sem_voalle) e a equipe envia manualmente.
ALTER TABLE setores ADD COLUMN IF NOT EXISTS voalle_abertura_automatica BOOLEAN NOT NULL DEFAULT TRUE;

-- v1.30.0 – Excluir categoria (Cadastros > Categorias): a categoria (com subcategorias e itens) é marcada como excluída,
-- nunca apagada: some do cadastro e da triagem, o nome continua no histórico das demandas e a carga inicial não a recria.
-- O nome volta a ficar livre para uma categoria nova.
ALTER TABLE categorias ADD COLUMN IF NOT EXISTS excluida_em TIMESTAMPTZ;
DROP INDEX IF EXISTS categorias_nome_pai_uk;
CREATE UNIQUE INDEX IF NOT EXISTS categorias_nome_pai_ativa_uk
  ON categorias (COALESCE(categoria_pai_id, 0), lower(nome)) WHERE excluida_em IS NULL;

-- v1.34.0 – Saúde do servidor (Servidor, só admin): uma medição por dia e os alertas enviados aos administradores.
-- Notificações de sistema (alertas do servidor) não são de uma demanda: demanda_id pode ficar vazio.
ALTER TABLE notificacoes ALTER COLUMN demanda_id DROP NOT NULL;
CREATE TABLE IF NOT EXISTS saude_medicoes (
  dia          DATE PRIMARY KEY,
  disco_total  BIGINT NOT NULL,
  disco_livre  BIGINT NOT NULL,
  banco_bytes  BIGINT NOT NULL,
  anexos_bytes BIGINT NOT NULL,
  mem_total    BIGINT NOT NULL,
  mem_livre    BIGINT NOT NULL,
  medido_em    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS alertas_servidor (
  id        SERIAL PRIMARY KEY,
  tipo      TEXT NOT NULL,          -- servidor_disco | servidor_previsao | servidor_memoria
  nivel     TEXT NOT NULL,          -- atencao | critico
  titulo    TEXT NOT NULL,
  texto     TEXT,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS alertas_servidor_tipo_idx ON alertas_servidor (tipo, nivel, criado_em DESC);

-- v1.35.0 – Preferências de tela por usuário, guardadas no servidor (valem em qualquer navegador até a pessoa mudar):
-- Kanban: ordenação de cada coluna, busca rápida e filtro de período.
ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS preferencias JSONB NOT NULL DEFAULT '{}'::jsonb;

-- v1.36.0 – Erro da triagem na Voalle: se o relato/envio da triagem falhar, guarda o motivo (ao concluir, a tela avisa e pede confirmação)
ALTER TABLE demandas ADD COLUMN IF NOT EXISTS triagem_voalle_erro TEXT;

-- v1.37.0 – Evento "edicao": admin edita título/descrição antes de a demanda ir para a Voalle
ALTER TABLE eventos DROP CONSTRAINT IF EXISTS eventos_tipo_check;
ALTER TABLE eventos ADD CONSTRAINT eventos_tipo_check CHECK (tipo IN (
  'abertura', 'triagem', 'assumir', 'andamento', 'comentario', 'apontamento', 'reabertura', 'solicitante', 'edicao', 'checklist',
  'transferencia', 'voalle_envio', 'voalle_falha', 'voalle_status', 'voalle_sync'));

-- v1.41.0: lembrete de manutenção periódica para os administradores (Administração > Manutenção)
CREATE TABLE IF NOT EXISTS configuracoes (
  chave         TEXT PRIMARY KEY,
  valor         TEXT NOT NULL,
  atualizado_em TIMESTAMPTZ NOT NULL DEFAULT now()
);
-- Último "Ignorar" do lembrete por este admin (vazio = o aviso aparece)
ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS manutencao_ignorada_em TIMESTAMPTZ;

-- v1.42.0: funções liberadas por usuário (Administração > Usuários) e Formulários
ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS funcoes TEXT[] NOT NULL DEFAULT '{}';

-- Formulários: cada um tem um dono; o link público usa o token (sem login, a menos que exige_login)
CREATE TABLE IF NOT EXISTS formularios (
  id             SERIAL PRIMARY KEY,
  dono_id        INTEGER NOT NULL REFERENCES usuarios(id),
  titulo         TEXT NOT NULL,
  descricao      TEXT NOT NULL DEFAULT '',
  token          TEXT NOT NULL UNIQUE,
  campos         JSONB NOT NULL DEFAULT '[]',
  exige_login    BOOLEAN NOT NULL DEFAULT FALSE,
  uma_resposta   BOOLEAN NOT NULL DEFAULT FALSE,
  aceitando      BOOLEAN NOT NULL DEFAULT TRUE,
  mensagem_final TEXT NOT NULL DEFAULT '',
  banner_id      INTEGER,
  criado_em      TIMESTAMPTZ NOT NULL DEFAULT now(),
  atualizado_em  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS formularios_dono ON formularios (dono_id);

-- Imagens do formulário (banner e blocos de imagem), no UPLOAD_DIR
CREATE TABLE IF NOT EXISTS formulario_imagens (
  id            SERIAL PRIMARY KEY,
  formulario_id INTEGER NOT NULL REFERENCES formularios(id) ON DELETE CASCADE,
  arquivo       TEXT NOT NULL,
  mime          TEXT NOT NULL,
  tamanho       INTEGER NOT NULL,
  criado_em     TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Pessoas com quem o dono compartilhou o formulário (editam e veem as respostas)
CREATE TABLE IF NOT EXISTS formulario_compartilhamentos (
  formulario_id INTEGER NOT NULL REFERENCES formularios(id) ON DELETE CASCADE,
  usuario_id    INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  criado_em     TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (formulario_id, usuario_id)
);

-- Respostas: { "id do campo": "valor" | ["valores"] }. usuario_id só quando o formulário exige login
CREATE TABLE IF NOT EXISTS formulario_respostas (
  id            SERIAL PRIMARY KEY,
  formulario_id INTEGER NOT NULL REFERENCES formularios(id) ON DELETE CASCADE,
  usuario_id    INTEGER REFERENCES usuarios(id) ON DELETE SET NULL,
  respostas     JSONB NOT NULL,
  criada_em     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS formulario_respostas_form ON formulario_respostas (formulario_id, criada_em);

-- Perfis de acesso (v1.43.0): cada perfil tem uma lista de funções (catálogo em src/helpers.js, GRUPOS_FUNCOES)
-- e cada usuário recebe um perfil. Substitui o perfil fixo (solicitante/atendente/admin) e as funções por usuário.
CREATE TABLE IF NOT EXISTS perfis_acesso (
  id        SERIAL PRIMARY KEY,
  nome      TEXT NOT NULL UNIQUE,
  descricao TEXT,
  funcoes   TEXT[] NOT NULL DEFAULT '{}',
  chave     TEXT UNIQUE, -- perfis criados pela migração (solicitante/atendente/admin); NULL = criado na tela
  criado_em TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS perfil_id INT REFERENCES perfis_acesso(id);
CREATE INDEX IF NOT EXISTS usuarios_perfil_idx ON usuarios (perfil_id);
-- Perfis iniciais: na primeira vez, ou quando há usuários sem perfil de acesso (ex.: backup antigo restaurado)
INSERT INTO perfis_acesso (chave, nome, descricao, funcoes)
SELECT v.chave, v.nome, v.descricao, v.funcoes::TEXT[]
  FROM (VALUES
    ('solicitante', 'Solicitante', 'Abre e acompanha os próprios chamados.', '{chamados,organizacao}'),
    ('atendente', 'Atendente', 'Atende as demandas da equipe.', '{chamados,atendimento,dashboards,organizacao}'),
    ('admin', 'Administrador', 'Atende a equipe e administra todo o sistema.',
     '{chamados,atendimento,dashboards,demandas.editar,demandas.excluir,organizacao,formularios,admin.usuarios,admin.perfis,admin.equipes,admin.categorias,admin.andamentos,admin.servidor,admin.backup,admin.manutencao}')
  ) AS v(chave, nome, descricao, funcoes)
 WHERE NOT EXISTS (SELECT 1 FROM perfis_acesso p WHERE p.chave = v.chave)
   AND (NOT EXISTS (SELECT 1 FROM perfis_acesso)
        OR EXISTS (SELECT 1 FROM usuarios u WHERE u.perfil_id IS NULL AND u.perfil = v.chave))
ON CONFLICT DO NOTHING;
UPDATE usuarios u SET perfil_id = p.id FROM perfis_acesso p WHERE u.perfil_id IS NULL AND p.chave = u.perfil;

-- v1.50.0: função "Abrir chamados" (Meus chamados e abrir chamado). Antes, todos tinham; na primeira vez,
-- entra em todos os perfis que já existem, para ninguém perder o acesso. Depois, quem decide é a tela de perfis.
UPDATE perfis_acesso SET funcoes = array_append(funcoes, 'chamados')
 WHERE NOT ('chamados' = ANY (funcoes))
   AND NOT EXISTS (SELECT 1 FROM configuracoes WHERE chave = 'migracao_funcao_chamados');
INSERT INTO configuracoes (chave, valor) VALUES ('migracao_funcao_chamados', 'feita') ON CONFLICT (chave) DO NOTHING;

-- ---------- Pedidos de cadastro (tela pública /cadastro) ----------
-- Quem pede escolhe os dados, o perfil, o setor e a equipe; um administrador (função Usuários) aprova, podendo mudar
-- tudo, ou recusa. O usuário só é criado na aprovação. A senha (hash) é apagada do pedido quando ele é analisado.
CREATE TABLE IF NOT EXISTS solicitacoes_cadastro (
  id           SERIAL PRIMARY KEY,
  nome         TEXT NOT NULL,
  email        TEXT NOT NULL,
  cpf          TEXT NOT NULL,
  setor_id     INT REFERENCES setores(id) ON DELETE SET NULL,
  perfil_id    INT REFERENCES perfis_acesso(id) ON DELETE SET NULL,
  equipe_id    INT REFERENCES equipes(id) ON DELETE SET NULL,
  senha_hash   TEXT,
  situacao     TEXT NOT NULL DEFAULT 'pendente' CHECK (situacao IN ('pendente', 'aprovado', 'recusado')),
  motivo       TEXT,
  usuario_id   INT REFERENCES usuarios(id) ON DELETE SET NULL,  -- usuário criado na aprovação
  decidido_por INT REFERENCES usuarios(id) ON DELETE SET NULL,
  decidido_em  TIMESTAMPTZ,
  criado_em    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS solicitacoes_cadastro_email_uk ON solicitacoes_cadastro (email) WHERE situacao = 'pendente';
CREATE UNIQUE INDEX IF NOT EXISTS solicitacoes_cadastro_cpf_uk ON solicitacoes_cadastro (cpf) WHERE situacao = 'pendente';
CREATE INDEX IF NOT EXISTS solicitacoes_cadastro_situacao_idx ON solicitacoes_cadastro (situacao, criado_em DESC);

-- ---------- Usuário em mais de uma equipe ----------
-- Equipes de que o usuário faz parte (todos têm ao menos uma). usuarios.equipe_id = equipe PRINCIPAL (sempre uma destas):
-- é a equipe gravada nos chamados que a pessoa abre e a primeira que abre no atendimento. Quem atende em mais de uma
-- equipe que recebe chamados troca a equipe da vez no topo da tela.
CREATE TABLE IF NOT EXISTS usuario_equipes (
  usuario_id INT NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  equipe_id  INT NOT NULL REFERENCES equipes(id) ON DELETE CASCADE,
  PRIMARY KEY (usuario_id, equipe_id)
);
CREATE INDEX IF NOT EXISTS usuario_equipes_equipe_idx ON usuario_equipes (equipe_id);
-- A equipe principal sempre conta como uma das equipes do usuário (traz os cadastros de antes desta tabela)
INSERT INTO usuario_equipes (usuario_id, equipe_id)
  SELECT id, equipe_id FROM usuarios WHERE equipe_id IS NOT NULL ON CONFLICT DO NOTHING;

-- ---------- v1.55.0: setores viram equipes; supervisores por equipe ----------
-- Não há mais setores: toda pessoa é de uma ou mais equipes (usuario_equipes) e o perfil de acesso diz o que ela faz.
-- recebe_chamados: a equipe aparece em "Abrir chamado" e tem fila de atendimento (Sistemas, Marketing, NOC, Suporte...).
ALTER TABLE equipes ADD COLUMN IF NOT EXISTS recebe_chamados BOOLEAN NOT NULL DEFAULT TRUE;
-- Chamados abertos POR pessoas desta equipe abrem protocolo na Voalle sozinhos (antes: regra do setor).
-- FALSE = ficam só no sistema e a equipe que atende envia manualmente.
ALTER TABLE equipes ADD COLUMN IF NOT EXISTS voalle_abertura_automatica BOOLEAN NOT NULL DEFAULT TRUE;
-- Equipe de quem pediu (antes: setor do solicitante). Gravada na abertura (equipe principal de quem abre, ou a informada
-- no registro de atendimento); não muda se a pessoa trocar de equipe depois.
ALTER TABLE demandas ADD COLUMN IF NOT EXISTS solicitante_equipe_id INT REFERENCES equipes(id);
CREATE INDEX IF NOT EXISTS demandas_solicitante_equipe_idx ON demandas (solicitante_equipe_id);
-- Supervisores de cada equipe (Administração > Equipes). Uma pessoa pode supervisionar várias equipes. O supervisor vê e
-- comenta as demandas que a equipe recebe e as que os membros dela abrem, e vê os dashboards delas. Não atende.
CREATE TABLE IF NOT EXISTS equipe_supervisores (
  equipe_id  INT NOT NULL REFERENCES equipes(id) ON DELETE CASCADE,
  usuario_id INT NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  PRIMARY KEY (equipe_id, usuario_id)
);
CREATE INDEX IF NOT EXISTS equipe_supervisores_usuario_idx ON equipe_supervisores (usuario_id);
-- Setores (tabela e colunas setor_id/solicitante_setor_id ficam só como legado): cada setor ainda não convertido vira
-- uma equipe. Usa a equipe de mesmo nome, se houver (ex.: setor "Sistemas" = equipe "Sistemas (T.I)"); senão cria uma
-- equipe que NÃO recebe chamados. As pessoas do setor entram na equipe, os chamados antigos guardam a equipe do
-- solicitante e a regra "sem abertura automática na Voalle" passa para a equipe. Roda de novo só para setores que
-- vierem de um backup antigo restaurado (setores.equipe_id vazio).
ALTER TABLE setores ADD COLUMN IF NOT EXISTS equipe_id INT REFERENCES equipes(id);
DO $$
DECLARE
  s RECORD;
  eid INT;
BEGIN
  FOR s IN SELECT * FROM setores WHERE equipe_id IS NULL ORDER BY id LOOP
    SELECT id INTO eid FROM equipes
     WHERE lower(nome) = lower(s.nome) OR lower(regexp_replace(nome, '\s*\(.*\)\s*$', '')) = lower(s.nome)
     ORDER BY (lower(nome) = lower(s.nome)) DESC, id LIMIT 1;
    IF eid IS NULL THEN
      INSERT INTO equipes (nome, ativo, recebe_chamados, voalle_abertura_automatica)
           VALUES (s.nome, s.ativo, FALSE, s.voalle_abertura_automatica) RETURNING id INTO eid;
    ELSIF NOT s.voalle_abertura_automatica THEN
      UPDATE equipes SET voalle_abertura_automatica = FALSE WHERE id = eid;
    END IF;
    UPDATE setores SET equipe_id = eid WHERE id = s.id;
    INSERT INTO usuario_equipes (usuario_id, equipe_id)
      SELECT u.id, eid FROM usuarios u WHERE u.setor_id = s.id AND u.apagado_em IS NULL ON CONFLICT DO NOTHING;
    UPDATE usuarios SET equipe_id = eid WHERE setor_id = s.id AND equipe_id IS NULL AND apagado_em IS NULL;
    -- Mesma regra da tela antiga: o setor informado na abertura vale primeiro; senão, o do cadastro do solicitante
    UPDATE demandas d SET solicitante_equipe_id = eid
     WHERE d.solicitante_equipe_id IS NULL
       AND (d.solicitante_setor_id = s.id
            OR (d.solicitante_setor_id IS NULL AND NOT d.sem_solicitante
                AND EXISTS (SELECT 1 FROM usuarios u WHERE u.id = d.solicitante_id AND u.setor_id = s.id)));
    UPDATE solicitacoes_cadastro SET equipe_id = eid WHERE setor_id = s.id AND equipe_id IS NULL AND situacao = 'pendente';
  END LOOP;
END $$;
-- Chamados sem setor: guardam a equipe principal do solicitante
UPDATE demandas d SET solicitante_equipe_id = u.equipe_id FROM usuarios u
 WHERE d.solicitante_equipe_id IS NULL AND d.solicitante_setor_id IS NULL AND NOT d.sem_solicitante
   AND u.id = d.solicitante_id AND u.equipe_id IS NOT NULL
   AND NOT EXISTS (SELECT 1 FROM configuracoes WHERE chave = 'migracao_setores_equipes');
INSERT INTO configuracoes (chave, valor) VALUES ('migracao_setores_equipes', 'feita') ON CONFLICT (chave) DO NOTHING;
-- Funções que saíram: Setores (Administração) e Supervisão do perfil (agora é por equipe)
UPDATE perfis_acesso SET funcoes = array_remove(array_remove(funcoes, 'admin.setores'), 'demandas.supervisao')
 WHERE 'admin.setores' = ANY (funcoes) OR 'demandas.supervisao' = ANY (funcoes);

-- v1.58.0: supervisor é integrante da equipe que supervisiona (automático). Idempotente.
INSERT INTO usuario_equipes (usuario_id, equipe_id)
SELECT es.usuario_id, es.equipe_id FROM equipe_supervisores es ON CONFLICT DO NOTHING;
UPDATE usuarios u SET equipe_id = (SELECT es.equipe_id FROM equipe_supervisores es JOIN equipes e ON e.id = es.equipe_id
                                    WHERE es.usuario_id = u.id ORDER BY e.ativo DESC, e.nome LIMIT 1)
 WHERE u.equipe_id IS NULL AND EXISTS (SELECT 1 FROM equipe_supervisores es WHERE es.usuario_id = u.id);

-- v1.58.0: o tipo de evento 'transferencia' (Novo andamento > Transferência) entrou nas regras eventos_tipo_check acima
-- (todas precisam aceitar os tipos novos: o esquema roda inteiro a cada início).

-- v1.62.0: pesquisas do formulário. "Concluir" guarda o resultado da pesquisa atual (formulario_pesquisas) e para de
-- aceitar respostas; "Reabrir para nova pesquisa" começa a próxima do zero. Cada resposta guarda o número da pesquisa.
ALTER TABLE formularios ADD COLUMN IF NOT EXISTS pesquisa_atual INTEGER NOT NULL DEFAULT 1;
ALTER TABLE formularios ADD COLUMN IF NOT EXISTS pesquisa_iniciada_em TIMESTAMPTZ;
ALTER TABLE formularios ADD COLUMN IF NOT EXISTS concluido_em TIMESTAMPTZ;
ALTER TABLE formulario_respostas ADD COLUMN IF NOT EXISTS pesquisa INTEGER NOT NULL DEFAULT 1;
CREATE INDEX IF NOT EXISTS formulario_respostas_pesquisa ON formulario_respostas (formulario_id, pesquisa, criada_em);
CREATE TABLE IF NOT EXISTS formulario_pesquisas (
  formulario_id INTEGER NOT NULL REFERENCES formularios(id) ON DELETE CASCADE,
  numero        INTEGER NOT NULL,
  iniciada_em   TIMESTAMPTZ NOT NULL,
  concluida_em  TIMESTAMPTZ NOT NULL DEFAULT now(),
  concluida_por INTEGER REFERENCES usuarios(id) ON DELETE SET NULL,
  respostas     INTEGER NOT NULL,
  resultado     JSONB NOT NULL, -- fotografia do resultado (notas, tópicos e perguntas de nota), ver fotografar() em src/services/formularios.js
  PRIMARY KEY (formulario_id, numero)
);


-- v1.65.0: lembretes de uma demanda (pessoais: só quem criou vê). Aparecem num modal, no meio da tela, enquanto a
-- demanda está aberta. proximo_em = quando aparece de novo; ao confirmar, o que repete conta o intervalo de novo e o
-- "só uma vez" é desativado.
CREATE TABLE IF NOT EXISTS demanda_lembretes (
  id         SERIAL PRIMARY KEY,
  demanda_id INTEGER NOT NULL REFERENCES demandas(id) ON DELETE CASCADE,
  usuario_id INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  mensagem   TEXT NOT NULL,
  intervalo  INTEGER NOT NULL CHECK (intervalo > 0),
  unidade    TEXT NOT NULL CHECK (unidade IN ('minutos', 'horas', 'dias')),
  repetir    BOOLEAN NOT NULL DEFAULT TRUE,
  ativo      BOOLEAN NOT NULL DEFAULT TRUE,
  proximo_em TIMESTAMPTZ NOT NULL,
  visto_em   TIMESTAMPTZ,
  criado_em  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS demanda_lembretes_vencidos ON demanda_lembretes (usuario_id, proximo_em) WHERE ativo;
CREATE INDEX IF NOT EXISTS demanda_lembretes_demanda ON demanda_lembretes (demanda_id, usuario_id);


-- v1.66.0: Agenda. Cada compromisso é do dono e dos convidados (só eles veem). fim é exclusivo; dia inteiro vai de 00:00
-- a 00:00 (São Paulo). agenda_avisos = com quantos minutos de antecedência avisar (vários). agenda_vistos = avisos que
-- cada pessoa já confirmou, por horário de início: se o compromisso mudar de horário, avisa de novo.
CREATE TABLE IF NOT EXISTS agenda_eventos (
  id            SERIAL PRIMARY KEY,
  dono_id       INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  titulo        TEXT NOT NULL,
  descricao     TEXT,
  local         TEXT,
  inicio        TIMESTAMPTZ NOT NULL,
  fim           TIMESTAMPTZ NOT NULL,
  dia_inteiro   BOOLEAN NOT NULL DEFAULT FALSE,
  criado_em     TIMESTAMPTZ NOT NULL DEFAULT now(),
  atualizado_em TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (fim > inicio)
);
CREATE INDEX IF NOT EXISTS agenda_eventos_dono ON agenda_eventos (dono_id, inicio);
CREATE TABLE IF NOT EXISTS agenda_convidados (
  evento_id  INTEGER NOT NULL REFERENCES agenda_eventos(id) ON DELETE CASCADE,
  usuario_id INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  PRIMARY KEY (evento_id, usuario_id)
);
CREATE INDEX IF NOT EXISTS agenda_convidados_usuario ON agenda_convidados (usuario_id);
CREATE TABLE IF NOT EXISTS agenda_avisos (
  evento_id INTEGER NOT NULL REFERENCES agenda_eventos(id) ON DELETE CASCADE,
  minutos   INTEGER NOT NULL CHECK (minutos >= 0),
  PRIMARY KEY (evento_id, minutos)
);
CREATE TABLE IF NOT EXISTS agenda_vistos (
  evento_id  INTEGER NOT NULL REFERENCES agenda_eventos(id) ON DELETE CASCADE,
  usuario_id INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  minutos    INTEGER NOT NULL,
  inicio     TIMESTAMPTZ NOT NULL,
  PRIMARY KEY (evento_id, usuario_id, minutos, inicio)
);
-- Notificações que não são de uma demanda e abrem outra tela (endereço interno, ex.: /agenda?evento=5)
ALTER TABLE notificacoes ADD COLUMN IF NOT EXISTS link TEXT;
-- A função Agenda entra uma única vez nos perfis que já têm Organização pessoal (depois, vale o que estiver no perfil)
UPDATE perfis_acesso SET funcoes = array_append(funcoes, 'agenda')
 WHERE ('organizacao' = ANY (funcoes) OR chave IN ('solicitante', 'atendente', 'admin')) AND NOT 'agenda' = ANY (funcoes)
   AND NOT EXISTS (SELECT 1 FROM configuracoes WHERE chave = 'migracao_agenda');
INSERT INTO configuracoes (chave, valor) VALUES ('migracao_agenda', 'feita') ON CONFLICT (chave) DO NOTHING;


-- v1.67.0: checklist da demanda (opcional, da equipe; o solicitante não vê). O tipo de evento 'checklist' entrou nas
-- regras eventos_tipo_check acima.
CREATE TABLE IF NOT EXISTS demanda_checklist (
  id         SERIAL PRIMARY KEY,
  demanda_id INTEGER NOT NULL REFERENCES demandas(id) ON DELETE CASCADE,
  texto      TEXT NOT NULL,
  feito      BOOLEAN NOT NULL DEFAULT FALSE,
  feito_por  INTEGER REFERENCES usuarios(id) ON DELETE SET NULL,
  feito_em   TIMESTAMPTZ,
  posicao    INTEGER NOT NULL DEFAULT 0,
  criado_em  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS demanda_checklist_demanda ON demanda_checklist (demanda_id, posicao);


-- v1.68.0: marcar uma pessoa num cartão da Organização pessoal compartilha o cartão com ela. As marcações feitas antes
-- (compartilhado_em vazio) continuam só informativas: na época, a tela dizia que o cartão era visível só para o dono.
ALTER TABLE org_cartao_membros ADD COLUMN IF NOT EXISTS compartilhado_em TIMESTAMPTZ;
CREATE INDEX IF NOT EXISTS org_cartao_membros_usuario ON org_cartao_membros (usuario_id) WHERE compartilhado_em IS NOT NULL;
-- Avisos de entrega já enviados a quem foi marcado (um por cartão, pessoa, data e situação)
CREATE TABLE IF NOT EXISTS org_avisos_prazo (
  cartao_id  INTEGER NOT NULL REFERENCES org_cartoes(id) ON DELETE CASCADE,
  usuario_id INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  prazo      DATE NOT NULL,
  tipo       TEXT NOT NULL CHECK (tipo IN ('hoje', 'vencido')),
  PRIMARY KEY (cartao_id, usuario_id, prazo, tipo)
);


-- v1.69.0: Apresentações (.pptx). Modelos importados: o arquivo fica na pasta das imagens (UPLOAD_DIR); analise = o que foi
-- lido do modelo (slides, layouts, áreas e marcadores); config = slide/layout escolhido para capa, conteúdo e encerramento.
CREATE TABLE IF NOT EXISTS apresentacao_modelos (
  id            SERIAL PRIMARY KEY,
  usuario_id    INTEGER REFERENCES usuarios(id) ON DELETE SET NULL,
  nome          TEXT NOT NULL,
  arquivo       TEXT NOT NULL,
  nome_original TEXT,
  tamanho       INTEGER NOT NULL DEFAULT 0,
  para_todos    BOOLEAN NOT NULL DEFAULT FALSE,
  config        JSONB NOT NULL DEFAULT '{}'::jsonb,
  analise       JSONB,
  criado_em     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS apresentacao_modelos_usuario ON apresentacao_modelos (usuario_id);
-- A função Apresentações entra uma única vez nos perfis que já têm Dashboards (depois, vale o que estiver no perfil)
UPDATE perfis_acesso SET funcoes = array_append(funcoes, 'apresentacoes')
 WHERE (funcoes && ARRAY['dashboards', 'dashboards.todas'] OR chave IN ('atendente', 'admin')) AND NOT 'apresentacoes' = ANY (funcoes)
   AND NOT EXISTS (SELECT 1 FROM configuracoes WHERE chave = 'migracao_apresentacoes');
INSERT INTO configuracoes (chave, valor) VALUES ('migracao_apresentacoes', 'feita') ON CONFLICT (chave) DO NOTHING;

-- v1.71.0: Kanban, posição dentro do grupo de cada ordenação automática (mesmo prazo, mesma prioridade, mesmo dia):
-- { "prazo": { "g": "2026-12-30", "p": 2 }, ... }. Só vale enquanto a demanda estiver no grupo "g". kanban_posicao = Minha ordem
ALTER TABLE demandas ADD COLUMN IF NOT EXISTS kanban_grupos JSONB;


-- v1.72.0: apresentações salvas (editor e link público). slides = itens do editor; dados = a foto dos números e das demandas
-- no momento em que foram lidos (dados_em); filtros = o filtro usado, para ler de novo. versao evita que duas abas se
-- sobrescrevam. O link (/apresentacao/<token>) só abre com publico = TRUE.
CREATE TABLE IF NOT EXISTS apresentacoes (
  id            SERIAL PRIMARY KEY,
  usuario_id    INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  titulo        TEXT NOT NULL,
  slides        JSONB NOT NULL DEFAULT '[]'::jsonb,
  filtros       JSONB NOT NULL DEFAULT '{}'::jsonb,
  dados         JSONB NOT NULL,
  dados_em      TIMESTAMPTZ NOT NULL DEFAULT now(),
  versao        INTEGER NOT NULL DEFAULT 1,
  token         TEXT NOT NULL UNIQUE,
  publico       BOOLEAN NOT NULL DEFAULT FALSE,
  criado_em     TIMESTAMPTZ NOT NULL DEFAULT now(),
  atualizado_em TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS apresentacoes_usuario ON apresentacoes (usuario_id, atualizado_em DESC);
CREATE TABLE IF NOT EXISTS apresentacao_fotos (
  id              SERIAL PRIMARY KEY,
  apresentacao_id INTEGER NOT NULL REFERENCES apresentacoes(id) ON DELETE CASCADE,
  arquivo         TEXT NOT NULL,
  mime            TEXT NOT NULL,
  largura         INTEGER NOT NULL,
  altura          INTEGER NOT NULL,
  tamanho         INTEGER NOT NULL DEFAULT 0,
  criado_em       TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS apresentacao_fotos_apresentacao ON apresentacao_fotos (apresentacao_id);

-- v1.73.0: pastas de apresentações (de cada pessoa). Excluir a pasta não exclui as apresentações: elas voltam para fora
CREATE TABLE IF NOT EXISTS apresentacao_pastas (
  id         SERIAL PRIMARY KEY,
  usuario_id INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  nome       TEXT NOT NULL,
  criado_em  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS apresentacao_pastas_usuario ON apresentacao_pastas (usuario_id);
ALTER TABLE apresentacoes ADD COLUMN IF NOT EXISTS pasta_id INTEGER REFERENCES apresentacao_pastas(id) ON DELETE SET NULL;
