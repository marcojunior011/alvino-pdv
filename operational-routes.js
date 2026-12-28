'use strict';
function registrarRotasOperacionais(app, ctx) {
  const { db, usuarioAtual, temPermissao, responder } = ctx;
  const num = (v) => Number.isFinite(Number(v)) ? Number(v) : 0;
  const money = (v) => Math.round((num(v) + Number.EPSILON) * 100) / 100;
  const col = (u) => String(u).toUpperCase() === 'UN' ? 'quantidade_un' : 'quantidade_gramas';
  const raw = (u, q) => String(u).toUpperCase() === 'KG' ? num(q) * 1000 : num(q);
  const shown = (u, q) => String(u).toUpperCase() === 'KG' ? num(q) / 1000 : num(q);

  function product(p, loja) {
    const c = col(p.unidade_venda);
    const e = db.prepare('SELECT COALESCE(' + c + ',0) q FROM estoque WHERE loja_id=? AND produto_id=?').get(loja, p.id);
    const stock = shown(p.unidade_venda, e ? e.q : 0);
    const vencido = db.prepare("SELECT COALESCE(SUM(quantidade),0) q FROM lotes WHERE loja_id=? AND produto_id=? AND data_vencimento<date('now','localtime')").get(loja,p.id);
    const stockSellable = Math.max(0, stock - Number(vencido.q || 0));
    return { id:Number(p.id), name:p.nome, ean:p.ean||'', sku:p.sku||'', unit:p.unidade_venda, price:Number(p.preco), cost:Number(p.custo), stock, stock_vendavel:stockSellable };
  }

  app.get('/api/produtos.php', (req,res) => {
    const u=usuarioAtual(req,res); if(!u)return;
    if(!temPermissao(u,'produtos','visualizar'))return responder(res,403,false,'Sem permissão para visualizar produtos.');
    try { const produtos=db.prepare('SELECT * FROM produtos WHERE loja_id=? AND ativo=1 ORDER BY nome COLLATE NOCASE').all(u.loja_id).map(p=>product(p,u.loja_id)); responder(res,200,true,'Produtos carregados.',{produtos}); }
    catch(e){console.error(e);responder(res,500,false,'Erro ao carregar produtos.');}
  });

  app.post('/api/produtos.php', (req,res) => {
    const u=usuarioAtual(req,res); if(!u)return;
    const d=req.body||{}, unit=String(d.unit||'UN').toUpperCase(), name=String(d.nome||d.name||'').trim();
    if(!temPermissao(u,'produtos',d.id?'editar':'criar'))return responder(res,403,false,'Sem permissão para salvar produtos.');
    if(!name||name.length>160||!['UN','KG','G'].includes(unit)||money(d.price)<0||money(d.cost)<0||num(d.stock)<0)return responder(res,400,false,'Confira os dados do produto.');
    try {
      const id=db.transaction(()=>{
        if(d.id){const old=db.prepare('SELECT * FROM produtos WHERE id=? AND loja_id=? AND ativo=1').get(Number(d.id),u.loja_id);if(!old)throw new Error('Produto não encontrado.');if(old.unidade_venda!==unit)throw new Error('A unidade não pode ser alterada após o cadastro.');db.prepare('UPDATE produtos SET nome=?,ean=?,sku=?,preco=?,custo=? WHERE id=? AND loja_id=?').run(name,String(d.ean||'').trim()||null,String(d.sku||'').trim()||null,money(d.price),money(d.cost),old.id,u.loja_id);return Number(old.id);}
        const r=db.prepare('INSERT INTO produtos(loja_id,nome,unidade_venda,ean,sku,preco,custo) VALUES(?,?,?,?,?,?,?)').run(u.loja_id,name,unit,String(d.ean||'').trim()||null,String(d.sku||'').trim()||null,money(d.price),money(d.cost));
        const id=Number(r.lastInsertRowid), c=col(unit), q=raw(unit,num(d.stock));
        db.prepare('INSERT INTO estoque(loja_id,produto_id,'+c+') VALUES(?,?,?)').run(u.loja_id,id,q);
        if(q>0)db.prepare('INSERT INTO movimentacoes_estoque(loja_id,produto_id,usuario_id,tipo,quantidade,referencia) VALUES(?,?,?,?,?,?)').run(u.loja_id,id,u.id,'saldo_inicial',num(d.stock),'cadastro');
        return id;
      })();
      responder(res,200,true,'Produto salvo com sucesso.',{produto:product(db.prepare('SELECT * FROM produtos WHERE id=?').get(id),u.loja_id)});
    }catch(e){responder(res,400,false,/UNIQUE constraint failed/.test(e.message)?'EAN ou SKU já cadastrado nesta loja.':e.message);}
  });

  app.delete('/api/produtos.php',(req,res)=>{
    const u=usuarioAtual(req,res);if(!u)return;if(!temPermissao(u,'produtos','excluir'))return responder(res,403,false,'Sem permissão para excluir produtos.');
    try{const id=Number(req.body&&req.body.id),used=db.prepare('SELECT COUNT(*) n FROM vendas_itens WHERE loja_id=? AND produto_id=?').get(u.loja_id,id).n;if(used)return responder(res,409,false,'Produto possui histórico e não pode ser excluído.');const r=db.prepare('UPDATE produtos SET ativo=0 WHERE id=? AND loja_id=?').run(id,u.loja_id);responder(res,r.changes?200:404,!!r.changes,r.changes?'Produto excluído.':'Produto não encontrado.');}catch(e){responder(res,500,false,'Erro ao excluir produto.');}
  });

  app.get('/api/clientes.php',(req,res)=>{
    const u=usuarioAtual(req,res);if(!u)return;if(!temPermissao(u,'clientes','visualizar'))return responder(res,403,false,'Sem permissão para visualizar clientes.');
    try{const clientes=db.prepare('SELECT id,nome,telefone,cpf,observacao,total_gasto,saldo_devedor FROM clientes WHERE loja_id=? AND ativo=1 ORDER BY nome COLLATE NOCASE').all(u.loja_id);let cliente=null,historico=[];if(req.query.id){cliente=clientes.find(x=>Number(x.id)===Number(req.query.id));if(!cliente)return responder(res,404,false,'Cliente não encontrado.');historico=db.prepare('SELECT id,criada_em AS date,total,status FROM vendas WHERE loja_id=? AND cliente_id=? ORDER BY id DESC LIMIT 100').all(u.loja_id,cliente.id).map(v=>({...v,id:Number(v.id),total:Number(v.total),items:db.prepare('SELECT nome_produto AS name,preco_unitario AS unit,quantidade AS qty FROM vendas_itens WHERE venda_id=?').all(v.id)}));}responder(res,200,true,'Clientes carregados.',{clientes,cliente,historico});}catch(e){console.error(e);responder(res,500,false,'Erro ao carregar clientes.');}
  });
  app.post('/api/clientes.php',(req,res)=>{
    const u=usuarioAtual(req,res);if(!u)return;const d=req.body||{};
    try{if(d.acao==='criar'){if(!temPermissao(u,'clientes','criar'))return responder(res,403,false,'Sem permissão.');const name=String(d.nome||'').trim(),cpf=String(d.cpf||'').replace(/\D/g,'');if(!name||name.length>160||(cpf&&cpf.length!==11))return responder(res,400,false,'Nome ou CPF inválido.');const r=db.prepare('INSERT INTO clientes(loja_id,nome,telefone,cpf,observacao) VALUES(?,?,?,?,?)').run(u.loja_id,name,String(d.telefone||'').trim()||null,cpf||null,String(d.observacao||'').trim()||null);return responder(res,200,true,'Cliente cadastrado.',{cliente_id:Number(r.lastInsertRowid)});}if(d.acao==='receber'){if(!temPermissao(u,'clientes','editar'))return responder(res,403,false,'Sem permissão.');const id=Number(d.cliente_id),value=money(d.valor);db.transaction(()=>{const c=db.prepare('SELECT saldo_devedor FROM clientes WHERE id=? AND loja_id=?').get(id,u.loja_id);if(!c||value<=0||value>Number(c.saldo_devedor)+.001)throw new Error('Cliente ou valor de recebimento inválido.');db.prepare('INSERT INTO recebimentos_clientes(loja_id,cliente_id,usuario_id,valor,forma) VALUES(?,?,?,?,?)').run(u.loja_id,id,u.id,value,String(d.forma||'Dinheiro'));db.prepare('UPDATE clientes SET saldo_devedor=MAX(0,saldo_devedor-?) WHERE id=?').run(value,id);})();return responder(res,200,true,'Recebimento registrado.');}responder(res,400,false,'Ação inválida.');}catch(e){responder(res,400,false,/UNIQUE constraint failed/.test(e.message)?'CPF já cadastrado.':e.message);}
  });

  app.get('/api/lotes.php',(req,res)=>{
    const u=usuarioAtual(req,res);if(!u)return;if(!temPermissao(u,'lotes','visualizar'))return responder(res,403,false,'Sem permissão para visualizar lotes.');
    try{const lotes=db.prepare('SELECT l.*,p.nome produto,p.unidade_venda FROM lotes l JOIN produtos p ON p.id=l.produto_id WHERE l.loja_id=? ORDER BY l.data_vencimento,l.id').all(u.loja_id).map(l=>({...l,id:Number(l.id),quantidade:Number(l.quantidade),situacao:Number(l.quantidade)<=0?'esgotado':l.data_vencimento<new Date().toISOString().slice(0,10)?'vencido':l.data_vencimento<=new Date(Date.now()+30*86400000).toISOString().slice(0,10)?'proximo':'regular'}));const descartes=db.prepare('SELECT d.*,p.nome produto,l.codigo_lote,p.unidade_venda,u.nome usuario FROM descartes d JOIN produtos p ON p.id=d.produto_id JOIN lotes l ON l.id=d.lote_id LEFT JOIN usuarios u ON u.id=d.usuario_id WHERE d.loja_id=? ORDER BY d.id DESC LIMIT 100').all(u.loja_id);responder(res,200,true,'Lotes carregados.',{lotes,descartes});}catch(e){console.error(e);responder(res,500,false,'Erro ao carregar lotes.');}
  });
  app.post('/api/lotes.php',(req,res)=>{
    const u=usuarioAtual(req,res);if(!u)return;if(!temPermissao(u,'lotes','criar'))return responder(res,403,false,'Sem permissão para movimentar lotes.');
    const d=req.body||{};
    try{
      if(d.acao==='descarte'){
        const id=Number(d.lote_id),q=num(d.quantidade),reason=String(d.motivo||'Descarte').trim().slice(0,240);if(!id||q<=0)return responder(res,400,false,'Quantidade inválida.');
        db.transaction(()=>{const l=db.prepare('SELECT l.*,p.unidade_venda,p.custo FROM lotes l JOIN produtos p ON p.id=l.produto_id WHERE l.id=? AND l.loja_id=?').get(id,u.loja_id);if(!l||q>Number(l.quantidade)+1e-8)throw new Error('Quantidade maior que o saldo do lote.');const c=col(l.unidade_venda),r=raw(l.unidade_venda,q),e=db.prepare('SELECT '+c+' q FROM estoque WHERE loja_id=? AND produto_id=?').get(u.loja_id,l.produto_id);if(!e||r>Number(e.q)+1e-8)throw new Error('Estoque insuficiente para descarte.');db.prepare('UPDATE lotes SET quantidade=quantidade-? WHERE id=?').run(q,id);db.prepare('UPDATE estoque SET '+c+'='+c+'-? WHERE loja_id=? AND produto_id=?').run(r,u.loja_id,l.produto_id);db.prepare('INSERT INTO descartes(loja_id,lote_id,produto_id,usuario_id,quantidade,custo_total,motivo) VALUES(?,?,?,?,?,?,?)').run(u.loja_id,id,l.produto_id,u.id,q,money(q*Number(l.custo_unitario||l.custo||0)),reason);db.prepare('INSERT INTO movimentacoes_estoque(loja_id,produto_id,usuario_id,tipo,quantidade,referencia,observacao) VALUES(?,?,?,?,?,?,?)').run(u.loja_id,l.produto_id,u.id,'descarte',-q,'lote:'+id,reason);})();
        return responder(res,200,true,'Descarte registrado e estoque atualizado.');
      }
      const pid=Number(d.produto_id),q=num(d.quantidade),code=String(d.codigo_lote||'').trim(),expiry=String(d.data_vencimento||''),p=db.prepare('SELECT * FROM produtos WHERE id=? AND loja_id=? AND ativo=1').get(pid,u.loja_id);
      if(!p||q<=0||!code||code.length>80||!/^\d{4}-\d{2}-\d{2}$/.test(expiry)||!Number.isFinite(Date.parse(expiry+'T00:00:00')))return responder(res,400,false,'Confira produto, código, validade e quantidade.');
      db.transaction(()=>{const r=db.prepare('INSERT INTO lotes(loja_id,produto_id,codigo_lote,data_vencimento,quantidade,quantidade_inicial,custo_unitario) VALUES(?,?,?,?,?,?,?)').run(u.loja_id,pid,code,expiry,q,q,Number(p.custo));const c=col(p.unidade_venda),stock=raw(p.unidade_venda,q);db.prepare('INSERT INTO estoque(loja_id,produto_id,'+c+') VALUES(?,?,?) ON CONFLICT(loja_id,produto_id) DO UPDATE SET '+c+'='+c+'+excluded.'+c).run(u.loja_id,pid,stock);db.prepare('INSERT INTO movimentacoes_estoque(loja_id,produto_id,usuario_id,tipo,quantidade,referencia) VALUES(?,?,?,?,?,?)').run(u.loja_id,pid,u.id,'entrada_lote',q,'lote:'+r.lastInsertRowid);})();
      responder(res,200,true,'Lote cadastrado e estoque atualizado.');
    }catch(e){responder(res,400,false,/UNIQUE constraint failed/.test(e.message)?'Código de lote já cadastrado para este produto.':e.message);}
  });

  app.get('/api/vendas.php',(req,res)=>{
    const u=usuarioAtual(req,res);if(!u)return;if(!temPermissao(u,'vendas','visualizar'))return responder(res,403,false,'Sem permissão para visualizar vendas.');
    try{const vendas=db.prepare('SELECT v.*,c.nome cliente_nome FROM vendas v LEFT JOIN clientes c ON c.id=v.cliente_id WHERE v.loja_id=? ORDER BY v.id DESC LIMIT 1000').all(u.loja_id).map(v=>({id:Number(v.id),date:v.criada_em,payment:db.prepare('SELECT forma FROM pagamentos WHERE venda_id=?').all(v.id).map(p=>p.forma).join(' + '),items:db.prepare('SELECT nome_produto name,preco_unitario unit,quantidade qty FROM vendas_itens WHERE venda_id=?').all(v.id),subtotal:Number(v.subtotal),desconto:Number(v.desconto),total:Number(v.total),status:v.status,cliente:v.cliente_nome||''}));responder(res,200,true,'Vendas carregadas.',{vendas});}catch(e){console.error(e);responder(res,500,false,'Erro ao carregar vendas.');}
  });

  app.post('/api/vendas.php',(req,res)=>{
    const u=usuarioAtual(req,res);if(!u)return;const d=req.body||{};
    if(d.acao==='cancelar'){
      if(!temPermissao(u,'vendas','excluir'))return responder(res,403,false,'Sem permissão para cancelar vendas.');
      try{db.transaction(()=>{const id=Number(d.venda_id),v=db.prepare('SELECT * FROM vendas WHERE id=? AND loja_id=?').get(id,u.loja_id);if(!v||v.status!=='concluida')throw new Error('Venda não encontrada ou já cancelada.');const items=db.prepare('SELECT * FROM vendas_itens WHERE venda_id=?').all(id);for(const it of items){const p=db.prepare('SELECT unidade_venda FROM produtos WHERE id=? AND loja_id=?').get(it.produto_id,u.loja_id);const c=col(p.unidade_venda);db.prepare('UPDATE estoque SET '+c+'='+c+'+? WHERE loja_id=? AND produto_id=?').run(raw(p.unidade_venda,it.quantidade),u.loja_id,it.produto_id);for(const lot of db.prepare('SELECT lote_id,quantidade FROM venda_lotes WHERE venda_item_id=?').all(it.id))db.prepare('UPDATE lotes SET quantidade=quantidade+? WHERE id=?').run(lot.quantidade,lot.lote_id);db.prepare('INSERT INTO movimentacoes_estoque(loja_id,produto_id,usuario_id,tipo,quantidade,referencia) VALUES(?,?,?,?,?,?)').run(u.loja_id,it.produto_id,u.id,'estorno_venda',it.quantidade,'venda:'+id);}if(v.cliente_id)db.prepare('UPDATE clientes SET saldo_devedor=MAX(0,saldo_devedor-?),total_gasto=MAX(0,total_gasto-?) WHERE id=? AND loja_id=?').run(v.valor_fiado,v.total,v.cliente_id,u.loja_id);db.prepare("UPDATE vendas SET status='cancelada',cancelada_em=datetime('now','localtime'),cancelada_por=? WHERE id=?").run(u.id,id);})();return responder(res,200,true,'Venda cancelada e estoque estornado.');}catch(e){return responder(res,400,false,e.message);}
    }
    if(!temPermissao(u,'caixa','criar'))return responder(res,403,false,'Sem permissão para finalizar vendas.');
    const requested=Array.isArray(d.itens)?d.itens:[], payments=Array.isArray(d.pagamentos)?d.pagamentos:[], client=d.cliente_id?Number(d.cliente_id):null;
    if(!requested.length||requested.length>200)return responder(res,400,false,'Adicione itens à venda.');
    try{
      const sale=db.transaction(()=>{
        const lines=[];let subtotal=0;
        for(const x of requested){const id=Number(x.produto_id),q=num(x.quantidade),p=db.prepare('SELECT * FROM produtos WHERE id=? AND loja_id=? AND ativo=1').get(id,u.loja_id);if(!p||q<=0)throw new Error('Produto ou quantidade inválida.');const c=col(p.unidade_venda),e=db.prepare('SELECT '+c+' q FROM estoque WHERE loja_id=? AND produto_id=?').get(u.loja_id,id),available=shown(p.unidade_venda,e?e.q:0);if(q>available+.0000001)throw new Error('Estoque insuficiente para '+p.nome+'.');const price=money(p.preco),total=money(price*q);subtotal=money(subtotal+total);lines.push({p,q,price,total});}
        const discount=money(d.desconto);if(discount<0||discount>subtotal)throw new Error('Desconto inválido.');const total=money(subtotal-discount);let paid=0;
        for(const p of payments){const v=money(p.valor);if(!String(p.forma||'').trim()||v<=0||(p.forma==='Dinheiro'&&num(p.valor_recebido)<v))throw new Error('Pagamento inválido.');paid=money(paid+v);}
        const debt=d.colocar_na_conta?money(total-paid):0;if(d.colocar_na_conta&&!client)throw new Error('Selecione um cliente.');if((!d.colocar_na_conta&&Math.abs(paid-total)>.01)||(d.colocar_na_conta&&(paid>total+.01||debt<0)))throw new Error('A soma dos pagamentos não corresponde ao total.');
        if(client&&!db.prepare('SELECT id FROM clientes WHERE id=? AND loja_id=? AND ativo=1').get(client,u.loja_id))throw new Error('Cliente não encontrado.');
        const result=db.prepare("INSERT INTO vendas(loja_id,total,status,subtotal,desconto,cliente_id,valor_fiado,criada_por) VALUES(?,?,'concluida',?,?,?,?,?)").run(u.loja_id,total,subtotal,discount,client,debt,u.id), saleId=Number(result.lastInsertRowid);
        for(const x of lines){const c=col(x.p.unidade_venda),qraw=raw(x.p.unidade_venda,x.q),updated=db.prepare('UPDATE estoque SET '+c+'='+c+'-? WHERE loja_id=? AND produto_id=? AND '+c+'>=?').run(qraw,u.loja_id,x.p.id,qraw);if(!updated.changes)throw new Error('Estoque insuficiente para '+x.p.nome+'.');const item=db.prepare('INSERT INTO vendas_itens(venda_id,loja_id,produto_id,nome_produto,unidade,quantidade,preco_unitario,custo_unitario,total) VALUES(?,?,?,?,?,?,?,?,?)').run(saleId,u.loja_id,x.p.id,x.p.nome,x.p.unidade_venda,x.q,x.price,x.p.custo,x.total);let remaining=x.q;for(const lot of db.prepare("SELECT * FROM lotes WHERE loja_id=? AND produto_id=? AND quantidade>0 AND data_vencimento>=date('now','localtime') ORDER BY data_vencimento,id").all(u.loja_id,x.p.id)){if(remaining<=.0000001)break;const used=Math.min(remaining,Number(lot.quantidade));db.prepare('UPDATE lotes SET quantidade=quantidade-? WHERE id=?').run(used,lot.id);db.prepare('INSERT INTO venda_lotes(venda_item_id,lote_id,quantidade) VALUES(?,?,?)').run(item.lastInsertRowid,lot.id,used);remaining-=used;}db.prepare('INSERT INTO movimentacoes_estoque(loja_id,produto_id,usuario_id,tipo,quantidade,referencia) VALUES(?,?,?,?,?,?)').run(u.loja_id,x.p.id,u.id,'venda',-x.q,'venda:'+saleId);}
        for(const p of payments)db.prepare('INSERT INTO pagamentos(venda_id,loja_id,forma,valor,valor_recebido) VALUES(?,?,?,?,?)').run(saleId,u.loja_id,String(p.forma),money(p.valor),money(p.valor_recebido));
        if(client)db.prepare('UPDATE clientes SET total_gasto=total_gasto+?,saldo_devedor=saldo_devedor+? WHERE id=?').run(total,debt,client);
        return {id:saleId,date:db.prepare('SELECT criada_em FROM vendas WHERE id=?').pluck().get(saleId),subtotal,desconto:discount,total,status:'concluida',payment:payments.map(p=>p.forma).join(' + '),items:lines.map(x=>({name:x.p.nome,unit:x.price,qty:x.q,total:x.total}))};
      })();
      responder(res,200,true,'Venda realizada com sucesso.',{venda:sale});
    }catch(e){console.error('Venda:',e);responder(res,400,false,e.message||'Não foi possível finalizar a venda.');}
  });

  app.get('/api/relatorios.php',(req,res)=>{
    const u=usuarioAtual(req,res);if(!u)return;if(!temPermissao(u,'relatorios','visualizar'))return responder(res,403,false,'Sem permissão para relatórios.');
    try{const vendas=db.prepare('SELECT id,criada_em date,total,subtotal,desconto,status FROM vendas WHERE loja_id=? ORDER BY id DESC LIMIT 10000').all(u.loja_id).map(v=>({...v,id:Number(v.id),total:Number(v.total),subtotal:Number(v.subtotal),desconto:Number(v.desconto),items:db.prepare('SELECT nome_produto name,preco_unitario unit,quantidade qty FROM vendas_itens WHERE venda_id=?').all(v.id)}));responder(res,200,true,'Relatório carregado.',{vendas});}catch(e){console.error(e);responder(res,500,false,'Erro ao gerar relatório.');}
  });
}
module.exports = { registrarRotasOperacionais };
