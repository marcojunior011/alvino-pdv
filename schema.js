'use strict';
/* Migrações do banco local (SQLite). Cada item é uma versão; o banco guarda a
 * versão aplicada em PRAGMA user_version. Para mudar o banco no futuro, ADICIONE
 * um novo item no fim da lista. Nunca altere um item que já foi distribuído. */
const MIGRACOES = [
  /* v1: base mínima (login, permissões, configurações e o que o painel consulta).
     Os módulos Produtos, Lotes, Vendas e Clientes completos chegam nas próximas versões. */
  `
  CREATE TABLE lojas (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    nome TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'ativa',
    criada_em TEXT NOT NULL DEFAULT (datetime('now','localtime'))
  );
  CREATE TABLE usuarios (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    loja_id INTEGER NOT NULL REFERENCES lojas(id),
    nome TEXT NOT NULL,
    usuario TEXT NOT NULL UNIQUE COLLATE NOCASE,
    senha_hash TEXT NOT NULL,
    perfil TEXT NOT NULL,
    ativo INTEGER NOT NULL DEFAULT 1,
    criado_em TEXT NOT NULL DEFAULT (datetime('now','localtime'))
  );
  CREATE TABLE permissoes_usuario (
    loja_id INTEGER NOT NULL,
    usuario_id INTEGER NOT NULL REFERENCES usuarios(id),
    modulo TEXT NOT NULL,
    pode_visualizar INTEGER NOT NULL DEFAULT 0,
    pode_criar INTEGER NOT NULL DEFAULT 0,
    pode_editar INTEGER NOT NULL DEFAULT 0,
    pode_excluir INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (loja_id, usuario_id, modulo)
  );
  CREATE TABLE configuracoes (
    loja_id INTEGER NOT NULL,
    chave TEXT NOT NULL,
    valor TEXT,
    PRIMARY KEY (loja_id, chave)
  );
  CREATE TABLE produtos (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    loja_id INTEGER NOT NULL,
    nome TEXT NOT NULL,
    unidade_venda TEXT NOT NULL DEFAULT 'UN',
    ativo INTEGER NOT NULL DEFAULT 1
  );
  CREATE TABLE estoque (
    loja_id INTEGER NOT NULL,
    produto_id INTEGER NOT NULL,
    quantidade_un REAL NOT NULL DEFAULT 0,
    quantidade_gramas REAL NOT NULL DEFAULT 0,
    PRIMARY KEY (loja_id, produto_id)
  );
  CREATE TABLE vendas (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    loja_id INTEGER NOT NULL,
    total REAL NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'concluida',
    criada_em TEXT NOT NULL DEFAULT (datetime('now','localtime'))
  );
  `
];
module.exports = { MIGRACOES };
