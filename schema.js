'use strict';
/* Migrações SQLite. Nunca altere versões já distribuídas: acrescente uma nova versão. */
const MIGRACOES = [
  `
  CREATE TABLE lojas (id INTEGER PRIMARY KEY AUTOINCREMENT, nome TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'ativa', criada_em TEXT NOT NULL DEFAULT (datetime('now','localtime')));
  CREATE TABLE usuarios (id INTEGER PRIMARY KEY AUTOINCREMENT, loja_id INTEGER NOT NULL REFERENCES lojas(id), nome TEXT NOT NULL, usuario TEXT NOT NULL UNIQUE COLLATE NOCASE, senha_hash TEXT NOT NULL, perfil TEXT NOT NULL, ativo INTEGER NOT NULL DEFAULT 1, criado_em TEXT NOT NULL DEFAULT (datetime('now','localtime')));
  CREATE TABLE permissoes_usuario (loja_id INTEGER NOT NULL, usuario_id INTEGER NOT NULL REFERENCES usuarios(id), modulo TEXT NOT NULL, pode_visualizar INTEGER NOT NULL DEFAULT 0, pode_criar INTEGER NOT NULL DEFAULT 0, pode_editar INTEGER NOT NULL DEFAULT 0, pode_excluir INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (loja_id, usuario_id, modulo));
  CREATE TABLE configuracoes (loja_id INTEGER NOT NULL, chave TEXT NOT NULL, valor TEXT, PRIMARY KEY (loja_id, chave));
  CREATE TABLE produtos (id INTEGER PRIMARY KEY AUTOINCREMENT, loja_id INTEGER NOT NULL, nome TEXT NOT NULL, unidade_venda TEXT NOT NULL DEFAULT 'UN', ativo INTEGER NOT NULL DEFAULT 1);
  CREATE TABLE estoque (loja_id INTEGER NOT NULL, produto_id INTEGER NOT NULL, quantidade_un REAL NOT NULL DEFAULT 0, quantidade_gramas REAL NOT NULL DEFAULT 0, PRIMARY KEY (loja_id, produto_id));
  CREATE TABLE vendas (id INTEGER PRIMARY KEY AUTOINCREMENT, loja_id INTEGER NOT NULL, total REAL NOT NULL DEFAULT 0, status TEXT NOT NULL DEFAULT 'concluida', criada_em TEXT NOT NULL DEFAULT (datetime('now','localtime')));
  `,
  `
  ALTER TABLE produtos ADD COLUMN ean TEXT;
  ALTER TABLE produtos ADD COLUMN sku TEXT;
  ALTER TABLE produtos ADD COLUMN preco REAL NOT NULL DEFAULT 0;
  ALTER TABLE produtos ADD COLUMN custo REAL NOT NULL DEFAULT 0;
  CREATE UNIQUE INDEX idx_produtos_ean_loja ON produtos(loja_id, ean) WHERE ean IS NOT NULL AND ean <> '';
  CREATE UNIQUE INDEX idx_produtos_sku_loja ON produtos(loja_id, sku) WHERE sku IS NOT NULL AND sku <> '';
  CREATE INDEX idx_produtos_nome_loja ON produtos(loja_id, nome COLLATE NOCASE);
  ALTER TABLE vendas ADD COLUMN subtotal REAL NOT NULL DEFAULT 0;
  ALTER TABLE vendas ADD COLUMN desconto REAL NOT NULL DEFAULT 0;
  UPDATE vendas SET subtotal=total WHERE subtotal=0 AND total<>0;
  ALTER TABLE vendas ADD COLUMN cliente_id INTEGER;
  ALTER TABLE vendas ADD COLUMN valor_fiado REAL NOT NULL DEFAULT 0;
  ALTER TABLE vendas ADD COLUMN criada_por INTEGER;
  ALTER TABLE vendas ADD COLUMN cancelada_em TEXT;
  ALTER TABLE vendas ADD COLUMN cancelada_por INTEGER;
  CREATE TABLE clientes (id INTEGER PRIMARY KEY AUTOINCREMENT, loja_id INTEGER NOT NULL, nome TEXT NOT NULL, telefone TEXT, cpf TEXT, observacao TEXT, total_gasto REAL NOT NULL DEFAULT 0, saldo_devedor REAL NOT NULL DEFAULT 0, ativo INTEGER NOT NULL DEFAULT 1, criado_em TEXT NOT NULL DEFAULT (datetime('now','localtime')));
  CREATE UNIQUE INDEX idx_clientes_cpf_loja ON clientes(loja_id, cpf) WHERE cpf IS NOT NULL AND cpf <> '';
  CREATE TABLE lotes (id INTEGER PRIMARY KEY AUTOINCREMENT, loja_id INTEGER NOT NULL, produto_id INTEGER NOT NULL REFERENCES produtos(id), codigo_lote TEXT NOT NULL, data_vencimento TEXT NOT NULL, quantidade REAL NOT NULL CHECK(quantidade >= 0), quantidade_inicial REAL NOT NULL CHECK(quantidade_inicial >= 0), custo_unitario REAL NOT NULL DEFAULT 0, criado_em TEXT NOT NULL DEFAULT (datetime('now','localtime')), UNIQUE(loja_id, produto_id, codigo_lote));
  CREATE INDEX idx_lotes_validade ON lotes(loja_id, produto_id, data_vencimento);
  CREATE TABLE vendas_itens (id INTEGER PRIMARY KEY AUTOINCREMENT, venda_id INTEGER NOT NULL REFERENCES vendas(id), loja_id INTEGER NOT NULL, produto_id INTEGER NOT NULL REFERENCES produtos(id), nome_produto TEXT NOT NULL, unidade TEXT NOT NULL, quantidade REAL NOT NULL CHECK(quantidade > 0), preco_unitario REAL NOT NULL, custo_unitario REAL NOT NULL DEFAULT 0, total REAL NOT NULL);
  CREATE TABLE pagamentos (id INTEGER PRIMARY KEY AUTOINCREMENT, venda_id INTEGER NOT NULL REFERENCES vendas(id), loja_id INTEGER NOT NULL, forma TEXT NOT NULL, valor REAL NOT NULL CHECK(valor > 0), valor_recebido REAL NOT NULL DEFAULT 0);
  CREATE TABLE venda_lotes (id INTEGER PRIMARY KEY AUTOINCREMENT, venda_item_id INTEGER NOT NULL REFERENCES vendas_itens(id), lote_id INTEGER NOT NULL REFERENCES lotes(id), quantidade REAL NOT NULL CHECK(quantidade > 0));
  CREATE TABLE recebimentos_clientes (id INTEGER PRIMARY KEY AUTOINCREMENT, loja_id INTEGER NOT NULL, cliente_id INTEGER NOT NULL REFERENCES clientes(id), usuario_id INTEGER, valor REAL NOT NULL CHECK(valor > 0), forma TEXT NOT NULL, recebido_em TEXT NOT NULL DEFAULT (datetime('now','localtime')));
  CREATE TABLE descartes (id INTEGER PRIMARY KEY AUTOINCREMENT, loja_id INTEGER NOT NULL, lote_id INTEGER NOT NULL REFERENCES lotes(id), produto_id INTEGER NOT NULL REFERENCES produtos(id), usuario_id INTEGER, quantidade REAL NOT NULL CHECK(quantidade > 0), custo_total REAL NOT NULL DEFAULT 0, motivo TEXT, descartado_em TEXT NOT NULL DEFAULT (datetime('now','localtime')));
  CREATE TABLE movimentacoes_estoque (id INTEGER PRIMARY KEY AUTOINCREMENT, loja_id INTEGER NOT NULL, produto_id INTEGER NOT NULL REFERENCES produtos(id), usuario_id INTEGER, tipo TEXT NOT NULL, quantidade REAL NOT NULL, referencia TEXT, observacao TEXT, criada_em TEXT NOT NULL DEFAULT (datetime('now','localtime')));
  CREATE INDEX idx_vendas_loja_data ON vendas(loja_id, criada_em);
  CREATE INDEX idx_vendas_itens_venda ON vendas_itens(venda_id);
  CREATE INDEX idx_pagamentos_venda ON pagamentos(venda_id);
  CREATE INDEX idx_recebimentos_cliente ON recebimentos_clientes(loja_id, cliente_id, recebido_em);
  `
];
module.exports = { MIGRACOES };
