'use strict';
/* Servidor local do Alvino PDV. Responde no mesmo formato das antigas APIs em PHP
 * (api/*.php), assim o front-end (app.js) continua praticamente igual.
 * Escuta SOMENTE em 127.0.0.1, numa porta aleatória. */
const express = require('express');
const session = require('express-session');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');

const MODULOS = ['dashboard', 'caixa', 'produtos', 'lotes', 'vendas', 'clientes', 'relatorios', 'configuracoes'];
const COLUNA_ACAO = { visualizar: 'pode_visualizar', criar: 'pode_criar', editar: 'pode_editar', excluir: 'pode_excluir' };

function iniciarServidor({ db, pastaFront }) {
  return new Promise((resolve, reject) => {
    const app = express();
    let origemPermitida = null;

    const responder = (res, status, ok, message, extra = {}) =>
      res.status(status).json({ success: ok, message, ...extra });

    app.disable('x-powered-by');

    // Só aceita pedidos feitos para este endereço (protege contra outros sites e DNS rebinding).
    app.use((req, res, next) => {
      if (origemPermitida) {
        if (req.headers.host !== origemPermitida.host) return res.status(403).send('Acesso negado.');
        const origem = req.headers.origin;
        if (origem && origem !== origemPermitida.origin) return res.status(403).send('Acesso negado.');
      }
      next();
    });

    app.use(express.json({ limit: '8mb' }));
    app.use(session({
      name: 'alvino.sid',
      secret: crypto.randomBytes(32).toString('hex'),
      resave: false,
      saveUninitialized: false,
      cookie: { httpOnly: true, sameSite: 'strict', maxAge: 12 * 60 * 60 * 1000 }
    }));
    app.use('/api', (req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });

    /* ---------- sessão e permissões (equivalente ao _tenant.php) ---------- */
    function usuarioAtual(req, res) {
      const s = req.session;
      if (!s.usuario_id || !s.loja_id) {
        responder(res, 401, false, 'Sessão expirada. Faça login novamente.');
        return null;
      }
      const st = db.prepare(
        'SELECT u.ativo AS ativo, l.status AS status FROM usuarios u INNER JOIN lojas l ON l.id=u.loja_id WHERE u.id=? AND u.loja_id=?'
      ).get(s.usuario_id, s.loja_id);
      if (!st || st.ativo !== 1 || st.status !== 'ativa') {
        req.session.destroy(() => {});
        responder(res, 403, false, 'Acesso desativado. Entre em contato com o administrador da loja.');
        return null;
      }
      return { id: s.usuario_id, loja_id: s.loja_id, perfil: s.usuario_perfil || 'operador', nome: s.usuario_nome || '' };
    }

    function temPermissao(u, modulo, acao = 'visualizar') {
      if (u.perfil === 'administrador_loja') return true;
      if (u.perfil === 'operador') {
        if (modulo === 'caixa') return ['visualizar', 'criar'].includes(acao);
        return ['produtos', 'clientes'].includes(modulo) && acao === 'visualizar';
      }
      if (u.perfil !== 'subadmin') return false;
      const consulta = db.prepare(
        'SELECT pode_visualizar, pode_criar, pode_editar, pode_excluir FROM permissoes_usuario WHERE loja_id=? AND usuario_id=? AND modulo=?'
      );
      // O caixa precisa consultar produtos e clientes, sem liberar as telas completas.
      if (['produtos', 'clientes'].includes(modulo) && acao === 'visualizar') {
        const c = consulta.get(u.loja_id, u.id, 'caixa');
        if (c && (c.pode_visualizar === 1 || c.pode_criar === 1)) return true;
      }
      const coluna = COLUNA_ACAO[acao];
      if (!coluna) return false;
      const p = consulta.get(u.loja_id, u.id, modulo);
      return !!(p && p[coluna] === 1);
    }

    /* ---------- login / logout ---------- */
    app.post('/api/auth.php', (req, res) => {
      const usuario = String((req.body && req.body.usuario) ?? '').trim();
      const senha = String((req.body && req.body.senha) ?? '');
      if (!usuario || !senha) return responder(res, 400, false, 'Informe usuário e senha.');
      try {
        const conta = db.prepare(
          `SELECT u.id, u.nome, u.usuario, u.senha_hash, u.perfil, u.loja_id, l.nome AS loja_nome, l.status AS loja_status
             FROM usuarios u INNER JOIN lojas l ON l.id=u.loja_id
            WHERE u.usuario=? AND u.ativo=1 LIMIT 1`
        ).get(usuario);
        if (!conta || !bcrypt.compareSync(senha, conta.senha_hash)) {
          return responder(res, 401, false, 'Usuário ou senha incorretos.');
        }
        if (conta.loja_status !== 'ativa') {
          return responder(res, 403, false, 'Esta loja está suspensa.');
        }
        req.session.regenerate((erro) => {
          if (erro) return responder(res, 500, false, 'Erro interno ao realizar login.');
          req.session.usuario_id = conta.id;
          req.session.usuario_nome = conta.nome;
          req.session.usuario_login = conta.usuario;
          req.session.usuario_perfil = conta.perfil;
          req.session.loja_id = conta.loja_id;
          req.session.loja_nome = conta.loja_nome;
          responder(res, 200, true, 'Login realizado com sucesso!', {
            usuario: { id: conta.id, nome: conta.nome, login: conta.usuario, perfil: conta.perfil, loja_id: conta.loja_id, loja_nome: conta.loja_nome }
          });
        });
      } catch (erro) {
        console.error('Autenticação:', erro);
        responder(res, 500, false, 'Erro interno ao realizar login.');
      }
    });
    app.all('/api/auth.php', (req, res) => responder(res, 405, false, 'Método não permitido.'));

    app.post('/api/logout.php', (req, res) => {
      req.session.destroy(() => responder(res, 200, true, 'Sessão encerrada.'));
    });

    /* ---------- permissões ---------- */
    app.get('/api/permissoes.php', (req, res) => {
      const u = usuarioAtual(req, res); if (!u) return;
      try {
        const perms = {};
        if (u.perfil === 'administrador_loja') {
          MODULOS.forEach((m) => { perms[m] = { visualizar: true, criar: true, editar: true, excluir: true }; });
        } else if (u.perfil === 'operador') {
          perms.caixa = { visualizar: true, criar: true, editar: false, excluir: false };
          perms.vendas = { visualizar: true, criar: false, editar: false, excluir: false };
        } else if (u.perfil === 'subadmin') {
          const linhas = db.prepare(
            'SELECT modulo, pode_visualizar, pode_criar, pode_editar, pode_excluir FROM permissoes_usuario WHERE loja_id=? AND usuario_id=?'
          ).all(u.loja_id, u.id);
          linhas.forEach((r) => {
            perms[r.modulo] = { visualizar: !!r.pode_visualizar, criar: !!r.pode_criar, editar: !!r.pode_editar, excluir: !!r.pode_excluir };
          });
        }
        responder(res, 200, true, 'Permissões carregadas.', { permissoes: perms });
      } catch (erro) {
        console.error('Permissões:', erro);
        responder(res, 500, false, 'Erro ao carregar permissões.');
      }
    });

    /* ---------- configurações (nome e logotipo da loja) ---------- */
    app.get('/api/configuracoes.php', (req, res) => {
      const u = usuarioAtual(req, res); if (!u) return;
      try {
        const dados = {};
        db.prepare('SELECT chave, valor FROM configuracoes WHERE loja_id=?').all(u.loja_id)
          .forEach((r) => { dados[r.chave] = r.valor; });
        if (dados.nome_loja == null) {
          dados.nome_loja = db.prepare('SELECT nome FROM lojas WHERE id=?').pluck().get(u.loja_id);
        }
        responder(res, 200, true, 'Configurações carregadas.', { configuracoes: dados, loja_id: u.loja_id });
      } catch (erro) {
        console.error('Configurações:', erro);
        responder(res, 500, false, 'Erro ao acessar configurações.');
      }
    });

    app.post('/api/configuracoes.php', (req, res) => {
      const u = usuarioAtual(req, res); if (!u) return;
      try {
        if (!temPermissao(u, 'configuracoes', 'editar')) {
          return responder(res, 403, false, 'Você não tem permissão para alterar configurações.');
        }
        const d = req.body;
        if (!d || typeof d !== 'object' || Array.isArray(d)) return responder(res, 400, false, 'Dados inválidos.');
        const gravar = db.prepare(
          'INSERT INTO configuracoes (loja_id, chave, valor) VALUES (?,?,?) ON CONFLICT(loja_id, chave) DO UPDATE SET valor=excluded.valor'
        );
        db.transaction(() => {
          for (const chave of ['nome_loja', 'logotipo']) {
            if (!Object.prototype.hasOwnProperty.call(d, chave)) continue;
            const valor = d[chave] == null ? null : String(d[chave]);
            gravar.run(u.loja_id, chave, valor);
            if (chave === 'nome_loja') {
              const nome = String(valor ?? '').trim();
              if (nome) db.prepare('UPDATE lojas SET nome=? WHERE id=?').run(nome, u.loja_id);
            }
          }
        })();
        responder(res, 200, true, 'Configurações salvas.');
      } catch (erro) {
        console.error('Configurações:', erro);
        responder(res, 500, false, 'Erro ao acessar configurações.');
      }
    });

    /* ---------- painel (visão geral) ---------- */
    app.get('/api/dashboard.php', (req, res) => {
      const u = usuarioAtual(req, res); if (!u) return;
      try {
        if (!temPermissao(u, 'dashboard', 'visualizar')) {
          return responder(res, 403, false, 'Você não tem permissão para visualizar o painel.');
        }
        const loja = u.loja_id;
        const hoje = db.prepare(
          `SELECT COUNT(*) AS quantidade, COALESCE(SUM(total),0) AS faturamento FROM vendas
            WHERE loja_id=? AND status='concluida' AND date(criada_em)=date('now','localtime')`
        ).get(loja);
        const produtos = db.prepare(
          `SELECT p.nome, p.unidade_venda, COALESCE(e.quantidade_un,0) AS quantidade_un, COALESCE(e.quantidade_gramas,0) AS quantidade_gramas
             FROM produtos p LEFT JOIN estoque e ON e.produto_id=p.id AND e.loja_id=p.loja_id
            WHERE p.loja_id=? AND p.ativo=1 ORDER BY p.nome`
        ).all(loja);
        let totalEstoque = 0;
        const baixo = [];
        for (const p of produtos) {
          const un = String(p.unidade_venda).toUpperCase();
          const q = un === 'UN' ? Number(p.quantidade_un) : (un === 'KG' ? Number(p.quantidade_gramas) / 1000 : Number(p.quantidade_gramas));
          totalEstoque += q;
          if (q <= 5) baixo.push({ name: p.nome, stock: q, unit: un });
        }
        const recentes = db.prepare(
          `SELECT id, criada_em AS date, total FROM vendas WHERE loja_id=? AND status='concluida' ORDER BY id DESC LIMIT 5`
        ).all(loja).map((v) => ({ id: Number(v.id), date: v.date, total: Number(v.total) }));
        responder(res, 200, true, 'Resumo carregado.', {
          resumo: {
            vendas_hoje: Number(hoje.quantidade), faturamento_hoje: Number(hoje.faturamento),
            total_produtos: produtos.length, total_estoque: totalEstoque,
            estoque_baixo: baixo.length, produtos_baixos: baixo.slice(0, 8), vendas_recentes: recentes
          }
        });
      } catch (erro) {
        console.error('Dashboard:', erro);
        responder(res, 500, false, 'Não foi possível carregar o painel.');
      }
    });

    /* ---------- rotas operacionais SQLite ---------- */
    const { registrarRotasOperacionais } = require('./operational-routes');
    registrarRotasOperacionais(app, { db, usuarioAtual, temPermissao, responder });

    /* ---------- módulos ainda não migrados ---------- */
    app.all('/api/*', (req, res) => {
      if (!usuarioAtual(req, res)) return;
      responder(res, 501, false, 'Este módulo ainda não está disponível na versão para Windows.');
    });

    /* ---------- arquivos do front-end ---------- */
    app.use(express.static(pastaFront, { index: 'index2.html' }));

    app.use((erro, req, res, next) => {
      if (res.headersSent) return next(erro);
      const status = erro && erro.status === 400 ? 400 : 500;
      responder(res, status, false, status === 400 ? 'Dados inválidos.' : 'Erro interno.');
    });

    const servidor = app.listen(0, '127.0.0.1', () => {
      const { port } = servidor.address();
      origemPermitida = { host: `127.0.0.1:${port}`, origin: `http://127.0.0.1:${port}` };
      resolve({ port, close: () => servidor.close() });
    });
    servidor.on('error', reject);
  });
}

module.exports = { iniciarServidor };
