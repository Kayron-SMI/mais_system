// Carrega os cadastros iniciais. Pode ser executado várias vezes sem duplicar nada.
require('dotenv').config();
const bcrypt = require('bcryptjs');
const { pool } = require('../src/db');

const SETORES = ['Sistemas', 'Comercial', 'Atendimento', 'Financeiro', 'Customer Success'];

// [nome, ordem, encerra]
const TIPOS_ANDAMENTO = [
  ['Recebida', 1, false],
  ['Em análise', 2, false],
  ['Em execução', 3, false],
  ['Aguardando solicitante', 4, false],
  ['Encaminhada ao suporte', 5, false],
  ['Concluída', 6, true],
];

// Categorias do Sistema de Pedidos (sem Câmeras), por equipe, em até 3 níveis.
// Cada entrada: 'Nome' (sem filhos) ou ['Nome', [filhos]]. Só insere o que falta: não altera nem
// reativa o que já existe, e o que for editado ou desativado em Cadastros > Categorias continua assim.
const CATEGORIAS = {
  'Sistemas (T.I)': [
    ['Chips', ['Problema na portabilidade', 'Erro na ativação', 'Configuração de APN', 'Dados móveis não funcionam',
      'Problema com SMS', 'Problema com ligações', 'Outro problema']],
    ['Watch TV', ['Problema de acesso', 'Recuperação de acesso', 'Travamento na reprodução', 'Outro problema']],
    ['Native', ['Ramal não funciona', 'Problema no áudio', 'Problema nas ligações', 'Configurar novo ramal',
      'Alterar responsável pelo ramal', 'Alterar configuração de ramal', 'Outra solicitação ou problema']],
    ['Voalle', ['Produtos e Serviços', 'Contratos', 'Solicitações / Ordens de Serviço', 'Faturamento', 'Cadastros',
      'Parametrização de Rotinas', 'Verificação de Informações', 'Liberação de Rotina', 'Remoção de Acesso',
      'Redefinição de Senha', 'Changelog', 'Verificação App Cliente',
      ['Problemas na Voalle', ['Sistema lento ou instável', 'Sistema indisponível', 'Problema para acessar o sistema',
        'Erro em Produtos e Serviços', 'Erro em Contratos', 'Erro em Solicitações / Ordens de Serviço',
        'Erro no Faturamento', 'Erro em Cadastros', 'Erro em Outra Rotina']]]],
    ['Power BI', ['Ajustes', 'Criação']],
    ['Relatórios', ['Extração de Dados / Planilha', 'Consulta de Informações / Valores', 'Ajustes em Relatório', 'Correção de Dados']],
    ['Verificação Técnica', ['TV', 'Totem', 'LEDs', 'PC', 'Periféricos', 'Impressora']],
    ['Sistemas Internos', ['Implementação', 'Ajustes', 'Problemas']],
  ],
};

// Exemplo das versões antigas: é desativado se nenhuma demanda usar
const CATEGORIAS_EXEMPLO = [['Geral', 'Outros']];

(async () => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    for (const nome of SETORES) {
      await client.query('INSERT INTO setores (nome) VALUES ($1) ON CONFLICT (nome) DO NOTHING', [nome]);
    }

    for (const [nome, ordem, encerra] of TIPOS_ANDAMENTO) {
      await client.query(
        `INSERT INTO tipos_andamento (nome, ordem, encerra, etapa) VALUES ($1, $2, $3, $4) ON CONFLICT (nome) DO NOTHING`,
        [nome, ordem, encerra, encerra ? 'finalizada' : nome === 'Recebida' ? 'nao_iniciada' : 'andamento']
      );
    }

    // Insere (se ainda não existir) uma categoria e seus filhos, recursivamente; filhos herdam a equipe
    async function inserirCategoria(entrada, paiId, equipeId) {
      const [nome, filhos] = Array.isArray(entrada) ? entrada : [entrada, []];
      let { rows } = await client.query(
        'SELECT id FROM categorias WHERE COALESCE(categoria_pai_id, 0) = COALESCE($1::int, 0) AND lower(nome) = lower($2)',
        [paiId, nome]
      );
      if (!rows.length) {
        ({ rows } = await client.query(
          'INSERT INTO categorias (nome, categoria_pai_id, equipe_id) VALUES ($1, $2, $3) RETURNING id', [nome, paiId, equipeId]
        ));
      }
      for (const filho of filhos) await inserirCategoria(filho, rows[0].id, equipeId);
    }
    for (const [equipeNome, lista] of Object.entries(CATEGORIAS)) {
      const { rows: eqs } = await client.query('SELECT id FROM equipes WHERE nome = $1', [equipeNome]);
      if (!eqs.length) continue;
      for (const entrada of lista) await inserirCategoria(entrada, null, eqs[0].id);
    }
    for (const [cat, sub] of CATEGORIAS_EXEMPLO) {
      await client.query(
        `UPDATE categorias c SET ativo = FALSE
          WHERE c.ativo AND ((c.categoria_pai_id IS NULL AND c.nome = $1)
             OR (c.nome = $2 AND c.categoria_pai_id IN (SELECT id FROM categorias WHERE categoria_pai_id IS NULL AND nome = $1)))
            AND NOT EXISTS (SELECT 1 FROM demandas d WHERE d.categoria_id = c.id OR d.subcategoria_id = c.id OR d.item_id = c.id)`,
        [cat, sub]
      );
    }

    // Administrador inicial: só é criado na PRIMEIRA instalação, quando ainda não existe nenhum admin
    // (coluna usuarios.perfil, mantida a partir do perfil de acesso). Recebe o perfil de acesso Administrador.
    // Depois disso os administradores são gerenciados em Cadastros > Usuários (o .env não recria ninguém).
    const { rows: admins } = await client.query(
      "SELECT count(*)::int AS n FROM usuarios WHERE perfil = 'admin' AND excluido_em IS NULL"
    );
    let msgAdmin = 'Administrador inicial não criado: já existe administrador cadastrado.';
    if (!admins[0].n) {
      const email = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
      const senha = process.env.ADMIN_SENHA;
      if (!email || !senha) throw new Error('Primeira instalação: defina ADMIN_EMAIL e ADMIN_SENHA no .env');
      const { rows: setor } = await client.query("SELECT id FROM setores WHERE nome = 'Sistemas'");
      const { rows: equipe } = await client.query("SELECT id FROM equipes WHERE nome = 'Sistemas (T.I)'");
      const cpf = (process.env.ADMIN_CPF || '').replace(/\D/g, '') || null;
      await client.query(
        `INSERT INTO usuarios (nome, email, senha_hash, perfil, perfil_id, setor_id, equipe_id, cpf)
         VALUES ($1, $2, $3, 'admin', (SELECT id FROM perfis_acesso WHERE chave = 'admin'), $4, $5, $6) ON CONFLICT (email) DO NOTHING`,
        [process.env.ADMIN_NOME || 'Administrador', email, await bcrypt.hash(senha, 10), setor[0] ? setor[0].id : null, equipe[0] ? equipe[0].id : null, cpf]
      );
      msgAdmin = `Administrador inicial criado: ${email}`;
    }

    await client.query('COMMIT');
    console.log('Cadastros iniciais carregados.');
    console.log(msgAdmin);
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
    await pool.end();
  }
})().catch((err) => {
  console.error('Erro ao carregar os cadastros:', err.message);
  process.exit(1);
});
