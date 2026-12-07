'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const Database = require('better-sqlite3');
const bcrypt = require('bcryptjs');
const { MIGRACOES } = require('./schema');

const ALFABETO = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';

/* Mantém só as cópias mais recentes na pasta de backups automáticos. */
function limparBackups(pasta, manter = 10) {
  try {
    fs.readdirSync(pasta)
      .filter((n) => n.endsWith('.db'))
      .map((n) => ({ n, t: fs.statSync(path.join(pasta, n)).mtimeMs }))
      .sort((a, b) => b.t - a.t)
      .slice(manter)
      .forEach((i) => fs.unlinkSync(path.join(pasta, i.n)));
  } catch (_) { /* limpeza é opcional */ }
}

function senhaAleatoria(tamanho = 10) {
  let s = '';
  for (let i = 0; i < tamanho; i++) s += ALFABETO[crypto.randomInt(ALFABETO.length)];
  return s;
}

/* Abre (ou cria) o banco em <pasta>/alvino.db e aplica as migrações pendentes.
 * Na primeira vez cria a loja e o administrador, com senha aleatória. */
function abrirBanco(pasta) {
  fs.mkdirSync(pasta, { recursive: true });
  const arquivo = path.join(pasta, 'alvino.db');
  const db = new Database(arquivo);
  db.pragma('foreign_keys = ON');

  let versao = db.pragma('user_version', { simple: true });

  // Banco já em uso e com mudanças pendentes (atualização do programa): guarda uma cópia antes.
  if (versao > 0 && versao < MIGRACOES.length) {
    const pastaBackups = path.join(pasta, 'backups');
    fs.mkdirSync(pastaBackups, { recursive: true });
    const carimbo = new Date().toISOString().replace(/[:.]/g, '-');
    fs.copyFileSync(arquivo, path.join(pastaBackups, `antes-da-atualizacao-v${versao}-${carimbo}.db`));
    limparBackups(pastaBackups, 10);
  }
  while (versao < MIGRACOES.length) {
    const sql = MIGRACOES[versao];
    const proxima = versao + 1;
    db.transaction(() => {
      db.exec(sql);
      db.pragma(`user_version = ${proxima}`);
    })();
    versao = proxima;
  }

  let senhaInicial = null;
  const total = db.prepare('SELECT COUNT(*) AS n FROM usuarios').get().n;
  if (total === 0) {
    senhaInicial = senhaAleatoria();
    db.transaction(() => {
      const loja = db.prepare('INSERT INTO lojas (nome) VALUES (?)').run('Minha loja');
      db.prepare('INSERT INTO usuarios (loja_id, nome, usuario, senha_hash, perfil) VALUES (?,?,?,?,?)')
        .run(loja.lastInsertRowid, 'Administrador', 'admin', bcrypt.hashSync(senhaInicial, 10), 'administrador_loja');
    })();
  }
  return { db, senhaInicial };
}

/* Gera uma nova senha para o primeiro administrador da loja. */
function redefinirSenhaAdmin(db) {
  const adm = db.prepare("SELECT id, usuario FROM usuarios WHERE perfil='administrador_loja' ORDER BY id LIMIT 1").get();
  if (!adm) return null;
  const nova = senhaAleatoria();
  db.prepare('UPDATE usuarios SET senha_hash=?, ativo=1 WHERE id=?').run(bcrypt.hashSync(nova, 10), adm.id);
  return { usuario: adm.usuario, senha: nova };
}

module.exports = { abrirBanco, redefinirSenhaAdmin };
