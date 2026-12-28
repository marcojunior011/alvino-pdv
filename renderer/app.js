let currentUser=null, cart=[], refreshPaymentSummary=null, currentPermissions={};
const pageModules={dashboard:'dashboard',pos:'caixa',products:'produtos',lots:'lotes',sales:'vendas',clients:'clientes',reports:'relatorios',settings:'configuracoes'};
function podeAbrirPagina(page){const mod=pageModules[page];return !!(currentPermissions[mod]&&currentPermissions[mod].visualizar);}
async function aplicarPermissoes(){try{const r=await fetch('api/permissoes.php');const d=await r.json();currentPermissions=d.permissoes||{};}catch(e){currentPermissions={};}document.querySelectorAll('.nav').forEach(b=>{b.style.display=podeAbrirPagina(b.dataset.page)?'flex':'none';});const first=document.querySelector('.nav:not([style*="display: none"])');if(first){document.querySelectorAll('.nav').forEach(x=>x.classList.remove('active'));first.classList.add('active');return first.dataset.page;}return null;}
const $=s=>document.querySelector(s), qtyStep=u=>u==='KG'?0.1:u==='G'?100:1, formatQty=(q,u)=>`${Number(q).toLocaleString('pt-BR',{maximumFractionDigits:3})} ${u}`, money=v=>(Number(v)||0).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
function toast(msg){let t=$('#toast');t.textContent=msg;t.classList.add('show');setTimeout(()=>t.classList.remove('show'),2400);}
$('#loginForm').addEventListener('submit', async e => {
    e.preventDefault();

    const u = $('#loginUser').value.trim();
    const p = $('#loginPass').value;

    $('#loginError').textContent = 'Verificando acesso...';

    try {
        const resposta = await fetch('api/auth.php', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                usuario: u,
                senha: p
            })
        });

        const dados = await resposta.json();

        if (!resposta.ok || !dados.success) {
            $('#loginError').textContent =
                dados.message || 'Usuário ou senha incorretos.';
            return;
        }

        if (dados.usuario.perfil === 'administrador_geral') { window.location.href = 'admin-geral.html'; return; }
        currentUser = {
            id: dados.usuario.id,
            name: dados.usuario.nome,
            username: dados.usuario.login,
            perfil: dados.usuario.perfil,
            lojaId: dados.usuario.loja_id,
            lojaNome: dados.usuario.loja_nome
        };

        $('#loginError').textContent = '';
        $('#loginView').classList.add('hidden');
        $('#appView').classList.remove('hidden');
        $('#userLabel').textContent = currentUser.name;
        const bell=$('#teamBell'); if(bell){bell.style.display=currentUser.perfil==='administrador_loja'?'inline-flex':'none'; if(currentUser.perfil==='administrador_loja') atualizarSininhoEquipe();}

        const primeiraPagina = await aplicarPermissoes();
        await carregarIdentidadeLoja();
        if (primeiraPagina) render(primeiraPagina);
        else $('#pageContent').innerHTML = '<div class="panel"><h3>Acesso ainda não configurado</h3><p>O administrador da loja precisa liberar pelo menos um módulo para esta conta.</p></div>';

    } catch (erro) {
        $('#loginError').textContent =
            'Não foi possível conectar ao servidor.';
        console.error(erro);
    }
});
$('#logoutBtn').onclick=async()=>{try{await fetch('api/logout.php',{method:'POST'});}finally{currentUser=null;cart=[];currentPermissions={};$('#appView').classList.add('hidden');$('#loginView').classList.remove('hidden');}};
$('#mobileMenu').onclick=()=>$('.sidebar').classList.toggle('open');
$('#teamBell')?.addEventListener('click', abrirMensagensRestritas);
document.querySelectorAll('.nav').forEach(b=>b.onclick=()=>{document.querySelectorAll('.nav').forEach(x=>x.classList.remove('active'));b.classList.add('active');$('.sidebar').classList.remove('open');render(b.dataset.page);});
function setPageTitle(t){$('#pageTitle').textContent=t;}
async function render(page){if(!podeAbrirPagina(page)){toast('Você não tem permissão para acessar esta área.');return;}const titles={dashboard:'Visão geral',pos:'Frente de caixa',products:'Produtos',lots:'Lotes e vencimentos',sales:'Vendas',clients:'Clientes',reports:'Relatórios',settings:'Configurações'};setPageTitle(titles[page]);let c=$('#pageContent');if(page==='dashboard')return dashboard(c);if(page==='products')return productsPage(c);if(page==='lots')return lotsPage(c);if(page==='pos')return posPage(c);if(page==='sales')return salesPage(c);if(page==='clients')return clientsPage(c);if(page==='reports')return reportsPage(c);if(page==='settings')return settingsPage(c);}


async function dashboard(c) {
    c.innerHTML = '<div class="panel">Carregando visão geral...</div>';
    try {
        const response = await fetch('api/dashboard.php');
        const data = await response.json();
        if (!response.ok || !data.success) throw new Error(data.message || 'Erro ao carregar o painel.');
        const d = data.resumo || {};
        const low = d.produtos_baixos || [];
        c.innerHTML = `
            <div class="grid">
                <div class="card"><div class="stat-label">Vendas de hoje</div><div class="stat-value">${Number(d.vendas_hoje||0)}</div><div class="stat-note">Venda(s) concluída(s)</div></div>
                <div class="card"><div class="stat-label">Faturamento de hoje</div><div class="stat-value">${money(d.faturamento_hoje||0)}</div><div class="stat-note">Total recebido em vendas concluídas</div></div>
                <div class="card"><div class="stat-label">Total de produtos</div><div class="stat-value">${Number(d.total_produtos||0)}</div><div class="stat-note">Itens ativos cadastrados</div></div>
                <div class="card"><div class="stat-label">Estoque baixo</div><div class="stat-value">${Number(d.estoque_baixo||0)}</div><div class="stat-note">Produtos com 5 unidades ou menos</div></div>
            </div>
            <div class="content-grid">
                <div class="panel"><div class="panel-head"><h3>Vendas recentes</h3>${podeAbrirPagina('sales')?'<button class="soft" id="dashboardSeeSales">Ver todas</button>':''}</div>
                    ${salesTable(d.vendas_recentes||[])}</div>
                <div class="panel"><h3>Atenção ao estoque</h3>
                    ${low.length ? low.map(p=>`<div class="cart-line"><span>${esc(p.name)}</span><b class="error">${formatQty(p.stock,p.unit||'UN')}</b></div>`).join('') : '<div class="empty">Tudo certo! Nenhum produto com estoque baixo.</div>'}
                </div>
            </div>`;
        const see = $('#dashboardSeeSales'); if (see) see.onclick = () => render('sales');
    } catch (erro) {
        c.innerHTML = `<div class="panel"><div class="empty">${esc(erro.message)}</div></div>`;
        console.error(erro);
    }
}

function salesTable(ss){if(!ss.length)return '<div class="empty">Nenhuma venda registrada ainda.</div>';return `<div class="table-wrap"><table><thead><tr><th>Venda</th><th>Data</th><th>Total</th></tr></thead><tbody>${ss.map(s=>`<tr><td>#${s.id}</td><td>${new Date(s.date).toLocaleString('pt-BR')}</td><td><strong>${money(s.total)}</strong></td></tr>`).join('')}</tbody></table></div>`;}




async function productsPage(c) {
    c.innerHTML = '<div class="panel">Carregando produtos...</div>';

    try {
        const resposta = await fetch('api/produtos.php');
        const dados = await resposta.json();

        if (!resposta.ok || !dados.success) {
            throw new Error(dados.message || 'Erro ao carregar produtos.');
        }

        let ps = dados.produtos;

        c.innerHTML = `
            <div class="panel">
                <div class="panel-head">
                    <h3>Catálogo de produtos</h3>
                    <button class="primary" id="newProduct">+ Novo produto</button>
                </div>
                <div class="toolbar">
                    <input id="productSearch" class="search"
                    placeholder="Buscar por nome, EAN ou SKU...">
                </div>
                <div id="productTable">${productTable(ps)}</div>
            </div>
            <div id="productFormHost"></div>
            <div id="cameraHost"></div>
        `;

        $('#newProduct').onclick = () => productForm();

        $('#productSearch').oninput = e => {
            const termo = e.target.value.toLowerCase();

            $('#productTable').innerHTML = productTable(
                ps.filter(p =>
                    (p.name + ' ' + p.ean + ' ' + p.sku)
                    .toLowerCase()
                    .includes(termo)
                )
            );

            wireProductActions(ps);
        };

        wireProductActions(ps);

    } catch (erro) {
        c.innerHTML = `
            <div class="panel">
                <div class="empty">${esc(erro.message)}</div>
            </div>
        `;
    }
}
function productTable(ps){if(!ps.length)return '<div class="empty">Nenhum produto encontrado.</div>';return `<div class="table-wrap"><table><thead><tr><th>ID</th><th>Un.</th><th>Produto</th><th>EAN</th><th>SKU</th><th>Preço</th><th>Estoque</th><th>Ações</th></tr></thead><tbody>${ps.map(p=>`<tr><td>#${p.id}</td><td>${esc(p.unit||'UN')}</td><td><strong>${esc(p.name)}</strong></td><td>${esc(p.ean||'—')}</td><td>${esc(p.sku||'—')}</td><td>${money(p.price)} / ${esc(p.unit||'UN')}</td><td><span class="pill ${p.stock<=5?'low':''}">${formatQty(p.stock,p.unit||'UN')}</span></td><td><button class="soft edit" data-id="${p.id}">Editar</button> <button class="danger remove" data-id="${p.id}">Excluir</button></td></tr>`).join('')}</tbody></table></div>`;}

function wireProductActions(produtos) {

    // EDITAR PRODUTO
    document.querySelectorAll('.edit').forEach(botao => {
        botao.onclick = () => {
            const produto = produtos.find(
                p => Number(p.id) === Number(botao.dataset.id)
            );

            if (produto) {
                productForm(produto);
            }
        };
    });

    // EXCLUIR PRODUTO
    document.querySelectorAll('.remove').forEach(botao => {
        botao.onclick = async () => {

            if (!confirm('Deseja excluir este produto?')) {
                return;
            }

            try {
                const resposta = await fetch('api/produtos.php', {
                    method: 'DELETE',
                    headers: {
                        'Content-Type': 'application/json'
                    },
                    body: JSON.stringify({
                        id: Number(botao.dataset.id)
                    })
                });

                const dados = await resposta.json();

                if (!resposta.ok || !dados.success) {
                    throw new Error(dados.message || 'Erro ao excluir produto.');
                }

                toast('Produto excluído com sucesso!');
                productsPage($('#pageContent'));

            } catch (erro) {
                toast(erro.message);
            }
        };
    });
}


function productForm(p = {}) {
    $('#productFormHost').innerHTML = `
        <div class="panel" style="margin-top:15px">
            <h3>${p.id ? 'Editar produto' : 'Cadastrar produto'}</h3>

            <form id="pForm">
                <div class="form-grid">

                    <label class="field">
                        Unidade de medida (opcional)
                        <select name="unit" ${p.id ? 'disabled' : ''}>
                            <option value="UN" ${(!p.unit || p.unit === 'UN') ? 'selected' : ''}>Unidade (UN)</option>
                            <option value="KG" ${p.unit === 'KG' ? 'selected' : ''}>Quilograma (KG)</option>
                            <option value="G" ${p.unit === 'G' ? 'selected' : ''}>Grama (G)</option>
                        </select>
                        ${p.id ? `<input type="hidden" name="unit" value="${attr(p.unit || 'UN')}">` : ''}
                        <small class="muted-small">
                            Sem seleção, será usada UN.
                        </small>
                    </label>

                    <label class="field">
                        Nome
                        <input name="name" required value="${attr(p.name || '')}">
                    </label>

                    <label class="field">
                        EAN / Código de barras
                        <div class="ean-entry">
                            <input id="productEan" name="ean" inputmode="numeric"
                            placeholder="Ex.: 789..."
                            value="${attr(p.ean || '')}">
                            <button type="button" class="soft scan-ean-btn" id="scanProductEan" title="Ler código pela câmera" aria-label="Ler código pela câmera">▣</button>
                        </div>
                    </label>

                    <label class="field">
                        SKU / Código interno
                        <input name="sku" value="${attr(p.sku || '')}">
                    </label>

                    <label class="field">
                        <span id="priceUnitLabel">Preço de venda (R$ por ${p.unit || 'UN'})</span>
                        <input name="price" type="number" min="0"
                        step=".01" required value="${p.price ?? ''}">
                    </label>

                    <label class="field">
                        Custo (R$)
                        <input name="cost" type="number" min="0"
                        step=".01" value="${p.cost ?? ''}">
                    </label>

                    <label class="field">
                        <span id="stockUnitLabel">Estoque (${p.unit || 'UN'})</span>
                        <input name="stock" type="number" min="0"
                        step="0.001" required value="${p.stock ?? 0}" ${p.id ? 'readonly' : ''}>
                        ${p.id ? '<small class="muted-small">O estoque é atualizado por entradas de lote e movimentações, não pela edição do cadastro.</small>' : ''}
                    </label>

                </div>

                <div class="form-actions">
                    <button type="button" class="secondary" id="cancelProduct">Cancelar</button>
                    <button class="primary">Salvar produto</button>
                </div>
            </form>
        </div>
    `;

    $('#pForm [name="unit"]').onchange = e => {
        const u = e.target.value;
        $('#priceUnitLabel').textContent = 'Preço de venda (R$ por ' + u + ')';
        $('#stockUnitLabel').textContent = 'Estoque (' + u + ')';
    };

    $('#cancelProduct').onclick = () => {
        stopCameraScanner();
        $('#productFormHost').innerHTML = '';
    };

    $('#scanProductEan').onclick = () => startCameraScanner([], code => {
        $('#productEan').value = code;
        stopCameraScanner();
        toast('Código de barras preenchido.');
    });

    $('#pForm').onsubmit = async e => {
        e.preventDefault();

        const f = new FormData(e.target);

        const produto = {
            unit: f.get('unit'),
            nome: f.get('name').trim(),
            ean: f.get('ean').trim().replace(/\s/g, ''),
            sku: f.get('sku').trim(),
            price: Number(f.get('price')),
            cost: Number(f.get('cost') || 0),
            stock: Number(f.get('stock'))
        };

        if (p.id) {
            produto.id = p.id;
        }

        try {
            const resposta = await fetch('api/produtos.php', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify(produto)
            });

            const dados = await resposta.json();

            if (!resposta.ok || !dados.success) {
                throw new Error(dados.message || 'Não foi possível salvar.');
            }

            toast('Produto salvo com sucesso!');
            productsPage($('#pageContent'));

        } catch (erro) {
            toast(erro.message);
        }
    };
}





async function atualizarSininhoEquipe(){
    if(!currentUser||currentUser.perfil!=='administrador_loja')return;
    try{const r=await fetch('api/mensagens.php?tipo=restrito');const d=await r.json();if(!r.ok||!d.success)return;const n=(d.mensagens||[]).filter(m=>Number(m.lida)===0).length;const badge=$('#teamBellCount');if(badge){badge.textContent=n>99?'99+':String(n);badge.style.display=n?'inline-block':'none';}}
    catch(e){console.warn('Sininho de mensagens:',e);}
}
async function abrirMensagensRestritas(){
    if(!currentUser||currentUser.perfil!=='administrador_loja')return;
    const host=$('#teamMessageHost');if(!host)return;host.innerHTML='<div class="team-modal-backdrop"><section class="team-modal"><div class="panel-head"><h3>Mensagens da equipe</h3><button id="closeTeamMessages" class="soft">Fechar</button></div><div>Carregando mensagens...</div></section></div>';
    const close=()=>host.innerHTML='';$('#closeTeamMessages').onclick=close;
    try{const r=await fetch('api/mensagens.php?tipo=restrito');const d=await r.json();if(!r.ok||!d.success)throw new Error(d.message||'Erro ao carregar.');const items=d.mensagens||[];
      host.querySelector('.team-modal').innerHTML=`<div class="panel-head"><h3>Mensagens da equipe</h3><button id="closeTeamMessages" class="soft">Fechar</button></div>${items.length?items.map(m=>`<article class="team-message ${Number(m.lida)?'read':''}"><div class="team-message-head"><strong>${esc(m.titulo)}</strong><small>${new Date(m.criado_em.replace(' ','T')).toLocaleString('pt-BR')}</small></div><p>${esc(m.mensagem).replace(/\n/g,'<br>')}</p>${Number(m.lida)?'<small class="muted-small">Lida</small>':`<button class="soft mark-team-read" data-id="${m.id}">Marcar como lida</button>`}</article>`).join(''):'<div class="empty">Nenhuma mensagem recebida.</div>'}`;
      $('#closeTeamMessages').onclick=close;host.querySelectorAll('.mark-team-read').forEach(b=>b.onclick=async()=>{try{const rr=await fetch('api/mensagens.php',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({acao:'marcar_lida',mensagem_id:Number(b.dataset.id)})});const dd=await rr.json();if(!rr.ok||!dd.success)throw new Error(dd.message||'Falha ao marcar.');await abrirMensagensRestritas();atualizarSininhoEquipe();}catch(e){toast(e.message);}});
    }catch(e){host.querySelector('.team-modal').innerHTML=`<div class="panel-head"><h3>Mensagens da equipe</h3><button id="closeTeamMessages" class="soft">Fechar</button></div><p class="empty">${esc(e.message)}</p>`;$('#closeTeamMessages').onclick=close;}
}
async function mostrarTorpedosGerais(){
    try{const r=await fetch('api/mensagens.php?tipo=geral');const d=await r.json();if(!r.ok||!d.success)return;const pendentes=(d.mensagens||[]).filter(m=>Number(m.lida)===0);if(!pendentes.length)return;const host=$('#teamMessageHost');if(!host)return;
      host.innerHTML=`<div class="team-modal-backdrop"><section class="team-modal"><h3>Comunicado da equipe</h3>${pendentes.map(m=>`<article class="team-message"><strong>${esc(m.titulo)}</strong><p>${esc(m.mensagem).replace(/\n/g,'<br>')}</p><small>${new Date(m.criado_em.replace(' ','T')).toLocaleString('pt-BR')}</small></article>`).join('')}<button id="ackGeneralMessages" class="primary full">Entendi</button></section></div>`;
      $('#ackGeneralMessages').onclick=async()=>{for(const m of pendentes){await fetch('api/mensagens.php',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({acao:'marcar_lida',mensagem_id:Number(m.id)})});}host.innerHTML='';};
    }catch(e){console.warn('Torpedos gerais:',e);}
}

async function posPage(c) {
    c.innerHTML = '<div class="panel">Carregando produtos...</div>';

    try {
        const [resposta, respostaClientes] = await Promise.all([
            fetch('api/produtos.php'),
            fetch('api/clientes.php')
        ]);
        const [dados, dadosClientes] = await Promise.all([
            resposta.json(),
            respostaClientes.json()
        ]);

        if (!resposta.ok || !dados.success) {
            throw new Error(dados.message || 'Erro ao carregar produtos.');
        }
        if (!respostaClientes.ok || !dadosClientes.success) {
            throw new Error(dadosClientes.message || 'Erro ao carregar clientes.');
        }

        const ps = dados.produtos || [];
        const clientes = dadosClientes.clientes || [];

        c.innerHTML = `
            <div class="pos-layout">
                <div class="panel">
                    <div class="panel-head">
                        <h3>Selecione os produtos</h3>
                        <span class="muted-small">${ps.length} itens</span>
                    </div>

                    <div class="toolbar">
                        <input id="posSearch" class="search"
                            placeholder="Escaneie o EAN ou digite nome / SKU...">
                        <button id="cameraBtn" class="soft">▣ Ler pela câmera</button>
                    </div>

                    <div id="posProducts" class="product-grid" style="margin-top:14px">
                        ${productTiles(ps)}
                    </div>
                </div>

                <div class="panel">
                    <div class="panel-head">
                        <h3>Venda atual</h3>
                        <button id="clearCart" class="danger">Limpar</button>
                    </div>

                    <div id="cartLines"></div>

                    <div class="discount-controls">
                        <label class="field">
                            Tipo de desconto
                            <select id="discountType">
                                <option value="valor">Valor (R$)</option>
                                <option value="percentual">Porcentagem (%)</option>
                            </select>
                        </label>

                        <label class="field">
                            Desconto
                            <input id="discountInput" type="number"
                                min="0" step="0.01" value="0"
                                placeholder="Digite o desconto">
                        </label>
                    </div>

                    <div class="total-row">
                        <span>Subtotal</span>
                        <span id="cartSubtotal">${money(0)}</span>
                    </div>

                    <div class="total-row">
                        <span>Desconto</span>
                        <span id="cartDiscount">${money(0)}</span>
                    </div>

                    <div class="total-row">
                        <span>Total</span>
                        <span id="cartTotal">${money(0)}</span>
                    </div>

                    <div class="client-sale-box" style="margin:14px 0;padding:12px;border:1px solid var(--border,#ddd);border-radius:12px">
                        <label class="field">Cliente (opcional)
                            <select id="saleClient"><option value="">Venda sem cliente identificado</option></select>
                        </label>
                        <label style="display:flex;align-items:center;gap:8px;margin-top:10px">
                            <input type="checkbox" id="putOnAccount">
                            <span><strong>Colocar saldo restante na conta</strong><small class="muted-small" style="display:block">O valor não pago será lançado como dívida do cliente.</small></span>
                        </label>
                    </div>

                    <div class="payment-section">
                        <div class="panel-head">
                            <h3>Formas de pagamento</h3>
                            <button type="button" id="addPayment" class="soft">
                                + Adicionar
                            </button>
                        </div>

                        <div id="paymentRows">
                            <div class="payment-row">
                                <label class="field">
                                    Método
                                    <select class="payment-method">
                                        <option value="Dinheiro">Dinheiro</option>
                                        <option value="Pix">Pix</option>
                                        <option value="Cartão de débito">Cartão de débito</option>
                                        <option value="Cartão de crédito">Cartão de crédito</option>
                                    </select>
                                </label>

                                <label class="field">
                                    Valor (R$)
                                    <input class="payment-amount"
                                        type="number" min="0" step="0.01"
                                        placeholder="0,00">
                                </label>

                                <label class="field cash-received-field" hidden>
                                    Dinheiro recebido (R$)
                                    <input class="cash-received"
                                        type="number" min="0" step="0.01"
                                        placeholder="Valor entregue pelo cliente">
                                </label>
                            </div>
                        </div>

                        <div class="total-row">
                            <span>Total informado</span>
                            <strong id="paymentEntered">R$ 0,00</strong>
                        </div>

                        <div class="total-row">
                            <span>Falta pagar</span>
                            <strong id="paymentRemaining">R$ 0,00</strong>
                        </div>
                        <div class="total-row">
    <span>Troco</span>
    <strong id="paymentChange">R$ 0,00</strong>
</div>
                    </div>

                    <button id="finishSale" class="primary full"
                        style="margin-top:14px">
                        Finalizar venda
                    </button>
                </div>
            </div>

            <div id="cameraHost"></div>
        `;

        mostrarTorpedosGerais();

        const paymentRows = $('#paymentRows');
        $('#saleClient').innerHTML = '<option value="">Venda sem cliente identificado</option>' + clientes.map(cl => `<option value="${cl.id}">${esc(cl.nome)} — deve ${money(cl.saldo_devedor)}</option>`).join('');
        $('#putOnAccount').addEventListener('change', () => {
            if ($('#putOnAccount').checked) {
                paymentRows.querySelectorAll('.payment-amount').forEach(input => { input.readOnly = false; if (paymentRows.querySelectorAll('.payment-row').length === 1) input.value = ''; });
                if (!$('#saleClient').value) toast('Selecione um cliente para lançar na conta.');
            } else { atualizarPagamentos(); }
        });
        $('#saleClient').addEventListener('change', () => { if (!$('#saleClient').value && $('#putOnAccount').checked) { $('#putOnAccount').checked = false; atualizarPagamentos(); } });

       
function atualizarPagamentos() {
    const total = getCartTotals().total;

    const linhas = [
        ...paymentRows.querySelectorAll('.payment-row')
    ];

    linhas.forEach(linha => {
        const campo = linha.querySelector('.payment-amount');
        if (linhas.length === 1 && !$('#putOnAccount')?.checked) {
            campo.value = total.toFixed(2);
            campo.readOnly = true;
        } else {
            campo.readOnly = false;
        }
    });

    const informado = linhas.reduce((s, linha) => {
        return s + Math.max(
            0,
            Number(linha.querySelector('.payment-amount').value) || 0
        );
    }, 0);

    const troco = linhas.reduce((s, linha) => {
        const metodo = linha.querySelector('.payment-method').value;

        if (metodo !== 'Dinheiro') return s;

        const valor = Number(
            linha.querySelector('.payment-amount').value
        ) || 0;

        const campoRecebido = linha.querySelector('.cash-received');
        const recebido = Number(campoRecebido?.value || 0);

        return s + Math.max(0, recebido - valor);
    }, 0);

    $('#paymentEntered').textContent = money(informado);

    $('#paymentRemaining').textContent =
        money(Math.max(0, total - informado));

    $('#paymentRemaining').style.color =
        informado >= total ? 'green' : '';

    $('#paymentChange').textContent = money(troco);
}
        refreshPaymentSummary = atualizarPagamentos;

        function atualizarCamposDinheiro() {
            paymentRows.querySelectorAll('.payment-row').forEach(linha => {
                const metodo = linha.querySelector('.payment-method').value;
                const campo = linha.querySelector('.cash-received-field');

                campo.hidden = metodo !== 'Dinheiro';
            });
        }

        $('#addPayment').onclick = () => {
            const atual = paymentRows.querySelector('.payment-amount');
            if (atual) { atual.readOnly = false; atual.value = ''; }
            const linha = document.createElement('div');
            linha.className = 'payment-row';

            linha.innerHTML = `
                <label class="field">
                    Método
                    <select class="payment-method">
                        <option value="Dinheiro">Dinheiro</option>
                        <option value="Pix">Pix</option>
                        <option value="Cartão de débito">Cartão de débito</option>
                        <option value="Cartão de crédito">Cartão de crédito</option>
                    </select>
                </label>

                <label class="field">
                    Valor (R$)
                    <input class="payment-amount"
                        type="number" min="0" step="0.01"
                        placeholder="0,00">
                </label>

                <label class="field cash-received-field" hidden>
                    Dinheiro recebido (R$)
                    <input class="cash-received"
                        type="number" min="0" step="0.01"
                        placeholder="Valor entregue pelo cliente">
                </label>

                <button type="button" class="danger remove-payment">
                    Remover
                </button>
            `;

            paymentRows.appendChild(linha);
            atualizarCamposDinheiro();
            atualizarPagamentos();
        };

        paymentRows.addEventListener('input', atualizarPagamentos);

paymentRows.addEventListener('change', e => {
            if (e.target.classList.contains('payment-method')) atualizarCamposDinheiro();
            atualizarPagamentos();
        });

        paymentRows.addEventListener('click', e => {
            if (e.target.classList.contains('remove-payment')) {
                e.target.closest('.payment-row').remove();
                atualizarPagamentos();
            }
        });

        atualizarCamposDinheiro();
        atualizarPagamentos();

        const search = $('#posSearch');

        search.oninput = e => {
            const termo = e.target.value.toLowerCase();

            $('#posProducts').innerHTML = productTiles(
                ps.filter(p =>
                    p.name.toLowerCase().includes(termo) ||
                    (p.ean || '').includes(termo) ||
                    (p.sku || '').toLowerCase().includes(termo)
                )
            );

            wireTiles(ps);
        };

        search.onkeydown = e => {
            if (e.key === 'Enter') {
                e.preventDefault();

                const term = search.value.trim();

                const match = ps.find(p =>
                    p.ean === term && term !== ''
                ) || ps.find(p =>
                    p.sku && p.sku.toLowerCase() === term.toLowerCase()
                );

                if (match) {
                    addToCart(match);
                    search.value = '';
                    $('#posProducts').innerHTML = productTiles(ps);
                    wireTiles(ps);
                    toast(match.name + ' adicionado ao carrinho.');
                } else {
                    toast('EAN/SKU não encontrado.');
                }
            }
        };

        wireTiles(ps);

        $('#cameraBtn').onclick = () => startCameraScanner(ps);

        search.focus();

        $('#clearCart').onclick = () => {
            cart = [];
            drawCart();
            atualizarPagamentos();
        };

        $('#finishSale').onclick = finishSale;

        drawCart();
        atualizarPagamentos();

    } catch (erro) {
        c.innerHTML = `
            <div class="panel">
                <div class="empty">${esc(erro.message)}</div>
            </div>
        `;
    }
}


async function clientsPage(c, selectedId = null) {
    c.innerHTML = '<div class="panel">Carregando clientes...</div>';
    try {
        const r = await fetch('api/clientes.php' + (selectedId ? '?id=' + selectedId : ''));
        const d = await r.json();
        if (!r.ok || !d.success) throw new Error(d.message || 'Erro ao carregar clientes.');
        const clients = d.clientes || [];
        const history = d.historico || [];
        const chosen = d.cliente || null;
        c.innerHTML = `
          <div class="grid">
            <div class="card"><div class="stat-label">Clientes cadastrados</div><div class="stat-value">${clients.length}</div></div>
            <div class="card"><div class="stat-label">Total em aberto</div><div class="stat-value">${money(clients.reduce((a,x)=>a+Number(x.saldo_devedor||0),0))}</div></div>
            <div class="card"><div class="stat-label">Clientes com dívida</div><div class="stat-value">${clients.filter(x=>Number(x.saldo_devedor)>0.009).length}</div></div>
          </div>
          <div class="panel" style="margin-top:16px">
            <div class="panel-head"><h3>Cadastrar cliente</h3></div>
            <form id="clientForm"><div class="form-grid">
              <label class="field">Nome completo<input id="clientName" maxlength="160" required placeholder="Nome do cliente"></label>
              <label class="field">Telefone (opcional)<input id="clientPhone" maxlength="30" placeholder="(11) 99999-9999"></label>
              <label class="field">CPF (opcional)<input id="clientCpf" maxlength="20" placeholder="000.000.000-00"></label>
              <label class="field">Observação (opcional)<input id="clientNote" maxlength="255" placeholder="Informações adicionais"></label>
            </div><div class="form-actions"><button class="primary" type="submit">Cadastrar cliente</button></div></form>
          </div>
          ${chosen ? `<div class="panel" style="margin-top:16px">
            <div class="panel-head"><h3>${esc(chosen.nome)}</h3><button class="soft" id="backClients">Voltar à lista</button></div>
            <div class="grid"><div class="card"><div class="stat-label">Total gasto em compras</div><div class="stat-value">${money(chosen.total_gasto)}</div></div><div class="card"><div class="stat-label">Saldo devendo</div><div class="stat-value">${money(chosen.saldo_devedor)}</div></div><div class="card"><div class="stat-label">Compras realizadas</div><div class="stat-value">${chosen.quantidade_compras}</div></div></div>
            <div class="panel-head" style="margin-top:16px"><h3>Registrar recebimento</h3></div>
            <div class="form-grid"><label class="field">Valor recebido (R$)<input id="clientReceiveAmount" type="number" min="0.01" step="0.01" max="${Number(chosen.saldo_devedor)}" placeholder="0,00"></label><label class="field">Forma de pagamento<select id="clientReceiveMethod"><option value="dinheiro">Dinheiro</option><option value="pix">Pix</option><option value="debito">Cartão de débito</option><option value="credito">Cartão de crédito</option><option value="outro">Outro</option></select></label></div>
            <div class="form-actions"><button class="primary" id="clientReceiveBtn" ${Number(chosen.saldo_devedor)<=0?'disabled':''}>Registrar pagamento da dívida</button></div>
            <div class="panel-head" style="margin-top:18px"><h3>Histórico de compras</h3></div>
            ${history.length ? `<div class="table-wrap"><table><thead><tr><th>Venda</th><th>Data</th><th>Total</th><th>Em conta</th><th>Status</th></tr></thead><tbody>${history.map(v=>`<tr><td>#${v.id}</td><td>${new Date(v.criada_em).toLocaleString('pt-BR')}</td><td>${money(v.total)}</td><td>${money(v.valor_conta)}</td><td>${v.status==='cancelada'?'Cancelada':'Concluída'}</td></tr>`).join('')}</tbody></table></div>`:'<div class="empty">Este cliente ainda não possui compras.</div>'}
          </div>` : ''}
          <div class="panel" style="margin-top:16px"><div class="panel-head"><h3>Clientes cadastrados</h3><span class="muted-small">Selecione para consultar compras e dívidas</span></div>
          ${clients.length ? `<div class="table-wrap"><table><thead><tr><th>Cliente</th><th>Telefone</th><th>Total gasto</th><th>Saldo devendo</th><th></th></tr></thead><tbody>${clients.map(x=>`<tr><td><strong>${esc(x.nome)}</strong></td><td>${esc(x.telefone||'—')}</td><td>${money(x.total_gasto)}</td><td><strong>${money(x.saldo_devedor)}</strong></td><td><button class="soft client-open" data-id="${x.id}">Ver histórico</button></td></tr>`).join('')}</tbody></table></div>`:'<div class="empty">Nenhum cliente cadastrado ainda.</div>'}</div>`;
        $('#clientForm').addEventListener('submit', async e=>{e.preventDefault();const btn=e.submitter;if(btn)btn.disabled=true;try{const rr=await fetch('api/clientes.php',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({acao:'criar',nome:$('#clientName').value.trim(),telefone:$('#clientPhone').value.trim(),cpf:$('#clientCpf').value.trim(),observacao:$('#clientNote').value.trim()})});const dd=await rr.json();if(!rr.ok||!dd.success)throw new Error(dd.message||'Erro ao cadastrar cliente.');toast(dd.message);await clientsPage(c);}catch(err){toast(err.message);if(btn)btn.disabled=false;}});
        c.querySelectorAll('.client-open').forEach(b=>b.onclick=()=>clientsPage(c,Number(b.dataset.id)));
        if($('#backClients')) $('#backClients').onclick=()=>clientsPage(c);
        if($('#clientReceiveBtn')) $('#clientReceiveBtn').onclick=async()=>{const amount=Number($('#clientReceiveAmount').value);if(!amount||amount<=0)return toast('Informe um valor válido.');try{const rr=await fetch('api/clientes.php',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({acao:'receber',cliente_id:Number(selectedId),valor:amount,forma:$('#clientReceiveMethod').value})});const dd=await rr.json();if(!rr.ok||!dd.success)throw new Error(dd.message||'Erro ao registrar recebimento.');toast(dd.message);await clientsPage(c,selectedId);}catch(err){toast(err.message);}};
    } catch(err) { c.innerHTML=`<div class="panel"><div class="empty">${esc(err.message)}</div></div>`; }
}

async function lotsPage(c) {
    c.innerHTML = '<div class="panel">Carregando lotes e vencimentos...</div>';
    try {
        const [rp, rl] = await Promise.all([fetch('api/produtos.php'), fetch('api/lotes.php')]);
        const [dp, dl] = await Promise.all([rp.json(), rl.json()]);
        if (!rp.ok || !dp.success) throw new Error(dp.message || 'Não foi possível carregar produtos.');
        if (!rl.ok || !dl.success) throw new Error(dl.message || 'Não foi possível carregar lotes.');
        const ps = dp.produtos || [], lots = dl.lotes || [], descartes = dl.descartes || [];
        const options = ps.map(p => `<option value="${p.id}">${esc(p.name)} (${esc(p.unit)})</option>`).join('');
        const vencidos = lots.filter(l => l.situacao === 'vencido').length;
        const proximos = lots.filter(l => l.situacao === 'proximo').length;
        c.innerHTML = `
          <div class="grid">
            <div class="card"><div class="stat-label">Lotes cadastrados</div><div class="stat-value">${lots.length}</div></div>
            <div class="card"><div class="stat-label">Lotes vencidos</div><div class="stat-value">${vencidos}</div></div>
            <div class="card"><div class="stat-label">Vencem em até 30 dias</div><div class="stat-value">${proximos}</div></div>
            <div class="card"><div class="stat-label">Produtos cadastrados</div><div class="stat-value">${ps.length}</div></div>
          </div>
          ${vencidos || proximos ? `<div class="expiry-alert ${vencidos ? 'has-expired' : ''}"><strong>${vencidos ? 'Atenção: há produtos vencidos!' : 'Atenção: há produtos próximos do vencimento.'}</strong><span>${vencidos} lote(s) vencido(s) e ${proximos} lote(s) vencendo em até 30 dias. Confira a lista abaixo.</span></div>` : `<div class="expiry-alert is-clear"><strong>Validades em dia</strong><span>Não há lotes vencidos ou próximos do vencimento.</span></div>`}
          <div class="panel" style="margin-top:16px">
            <div class="panel-head"><h3>Registrar lote para controle</h3><span class="muted-small">A entrada do lote soma ao estoque vendável; vendas e descartes atualizam automaticamente o saldo</span></div>
            <form id="lotForm">
              <div class="form-grid">
                <label class="field">Produto<select id="lotProduct" required>${options}</select></label>
                <label class="field">Código do lote<input id="lotCode" maxlength="80" required placeholder="Ex.: LT-2026-001"></label>
                <label class="field">Data de vencimento<input id="lotExpiry" type="date" required></label>
                <label class="field">Quantidade<input id="lotQty" type="number" min="0.001" step="0.001" required placeholder="Quantidade recebida"></label>
              </div>
              <div class="form-actions"><button class="primary" type="submit">Salvar lote para controle de validade</button></div>
            </form>
          </div>
          <div class="panel" style="margin-top:16px">
            <div class="panel-head"><h3>Controle de lotes</h3><span class="muted-small">Ordenados pela data de vencimento</span></div>
            ${lots.length ? `<div class="table-wrap"><table><thead><tr><th>Produto</th><th>Lote</th><th>Vencimento</th><th>Quantidade</th><th>Situação</th><th>Ação</th></tr></thead><tbody>${lots.map(l => `<tr><td><strong>${esc(l.produto)}</strong></td><td>${esc(l.codigo_lote)}</td><td>${new Date(l.data_vencimento+'T00:00:00').toLocaleDateString('pt-BR')}</td><td>${formatQty(l.quantidade,l.unidade_venda)}</td><td><span class="pill ${l.situacao==='vencido'?'low':''}">${l.situacao==='vencido'?'Vencido':l.situacao==='proximo'?'Próximo do vencimento':l.situacao==='esgotado'?'Esgotado':'Regular'}</span></td><td><button class="danger lot-discard" data-id="${l.id}" data-qty="${l.quantidade}" data-unit="${esc(l.unidade_venda)}" ${Number(l.quantidade)<=0?'disabled':''}>Registrar descarte</button></td></tr>`).join('')}</tbody></table></div>` : '<div class="empty">Nenhum lote cadastrado ainda.</div>'}
          </div>
          <div class="panel" style="margin-top:16px">
            <div class="panel-head"><h3>Histórico de descartes</h3><span class="muted-small">Últimos 100 registros</span></div>
            ${descartes.length ? `<div class="table-wrap"><table><thead><tr><th>Data</th><th>Produto</th><th>Lote</th><th>Quantidade</th><th>Perda estimada</th><th>Motivo</th><th>Responsável</th></tr></thead><tbody>${descartes.map(d => {const q=Number(d.quantidade_un)>0?Number(d.quantidade_un):(Number(d.quantidade_gramas)/(String(d.unidade_venda).toUpperCase()==='KG'?1000:1));const u=String(d.unidade_venda).toUpperCase();return `<tr><td>${new Date(d.descartado_em).toLocaleString('pt-BR')}</td><td>${esc(d.produto)}</td><td>${esc(d.codigo_lote)}</td><td>${formatQty(q,u)}</td><td>${money(d.custo_total)}</td><td>${esc(d.motivo||'—')}</td><td>${esc(d.usuario||'—')}</td></tr>`;}).join('')}</tbody></table></div>` : '<div class="empty">Nenhum descarte registrado.</div>'}
          </div>`;
        $('#lotForm').addEventListener('submit', async e => {
            e.preventDefault();
            const product = ps.find(p => p.id === Number($('#lotProduct').value));
            let qty = Number($('#lotQty').value);
            if (!product || !Number.isFinite(qty) || qty <= 0) return toast('Confira produto e quantidade.');
            const btn = e.submitter; if (btn) btn.disabled = true;
            try {
                const r = await fetch('api/lotes.php', {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({produto_id:product.id,codigo_lote:$('#lotCode').value.trim(),data_vencimento:$('#lotExpiry').value,quantidade:qty})});
                const d = await r.json(); if (!r.ok || !d.success) throw new Error(d.message || 'Erro ao cadastrar lote.');
                toast(d.message); await lotsPage(c);
            } catch(err) { toast(err.message); if(btn) btn.disabled=false; }
        });
        c.querySelectorAll('.lot-discard').forEach(btn => btn.addEventListener('click', async () => {
            const max = Number(btn.dataset.qty), unit = btn.dataset.unit;
            const qty = Number(prompt(`Quantidade para descartar (máximo ${formatQty(max,unit)}):`, String(max)));
            if (!Number.isFinite(qty) || qty <= 0) return;
            const motivo = prompt('Motivo do descarte:', 'Produto vencido') || 'Descarte de produto vencido';
            try {
                const r = await fetch('api/lotes.php', {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({acao:'descarte',lote_id:Number(btn.dataset.id),quantidade:qty,motivo})});
                const d = await r.json(); if (!r.ok || !d.success) throw new Error(d.message || 'Erro ao registrar descarte.');
                toast(d.message); await lotsPage(c);
            } catch(err) { toast(err.message); }
        }));
    } catch (err) { c.innerHTML = `<div class="panel"><div class="empty">${esc(err.message)}</div></div>`; }
}

function productTiles(ps){return ps.map(p=>{const disponivel=Number(p.stock_vendavel ?? p.stock);return `<button class="product-tile" data-id="${p.id}" ${disponivel<=0?'disabled':''}><b>${esc(p.name)}</b><span>Disponível para venda: ${formatQty(disponivel,p.unit||'UN')}</span><strong>${money(p.price)} / ${esc(p.unit||'UN')}</strong></button>`;}).join('')||'<div class="empty">Cadastre produtos para começar.</div>';}
function addToCart(p){const disponivel=Number(p.stock_vendavel ?? p.stock);let line=cart.find(x=>x.id===p.id);if(line){const step=qtyStep(p.unit||'UN');if(line.qty+step>disponivel)return toast('Estoque vendável insuficiente.');line.qty=Number((line.qty+step).toFixed(3));}else if(disponivel>0){const initial=(p.unit||'UN')==='KG'?0.1:(p.unit||'UN')==='G'?100:1;cart.push({...p,qty:Math.min(initial,disponivel)});}else return toast('Sem estoque válido para venda.');drawCart();}
function wireTiles(produtos) {
    document.querySelectorAll('.product-tile').forEach(botao => {
        botao.onclick = () => {
            const produto = produtos.find(
                p => Number(p.id) === Number(botao.dataset.id)
            );

            if (produto) {
                addToCart(produto);
            }
        };
    });
}


function getCartTotals() {
    const subtotal = Number(
        cart.reduce((a, p) => a + p.price * p.qty, 0).toFixed(2)
    );

    const tipo = $('#discountType')?.value || 'valor';
    const campo = String($('#discountInput')?.value || '0').replace(',', '.');
    const informado = Math.max(0, Number(campo) || 0);

    let desconto = tipo === 'percentual'
        ? subtotal * Math.min(informado, 100) / 100
        : informado;

    desconto = Math.min(subtotal, Math.max(0, desconto));
    desconto = Number(desconto.toFixed(2));

    return {
        subtotal,
        desconto,
        total: Number((subtotal - desconto).toFixed(2))
    };
}

function drawCart() {
    let host = $('#cartLines');
    if (!host) return;

    host.innerHTML = cart.length ? cart.map(p => {
        const u = p.unit || 'UN';
        const step = u === 'UN' ? '1' : '0.001';
        const shown = u === 'UN'
            ? String(Math.round(p.qty))
            : Number(p.qty).toFixed(3);

        return `<div class="cart-line">
            <div class="cart-product">
                <b>${esc(p.name)}</b><br>
                <small>${money(p.price)} / ${esc(u)}</small>
            </div>
            <div class="cart-quantity">
                <label>Quantidade (${esc(u)})</label>
                <div class="qty-controls">
                    <button data-id="${p.id}" data-d="-1">−</button>
                    <input class="qty-input" data-id="${p.id}"
                        type="number" min="${step}" step="${step}"
                        value="${shown}" inputmode="decimal"
                        aria-label="Quantidade de ${esc(p.name)}">
                    <button data-id="${p.id}" data-d="1">+</button>
                </div>
            </div>
            <b>${money(p.price * p.qty)}</b>
        </div>`;
    }).join('') : '<div class="empty">Adicione produtos à venda.</div>';

    host.querySelectorAll('.qty-controls button').forEach(b => b.onclick = async () => {
        let l = cart.find(x => x.id === Number(b.dataset.id));
        const limite = Number(l.stock_vendavel ?? l.stock);

        l.qty = Number((l.qty + Number(b.dataset.d) * qtyStep(l.unit || 'UN')).toFixed(3));

        if (l.qty <= 0) {
            cart = cart.filter(x => x.id !== l.id);
        } else if (l.qty > limite) {
            l.qty = limite;
            toast('Limite de estoque vendável atingido.');
        }

        drawCart();
    });

    host.querySelectorAll('.qty-input').forEach(input => {
        const apply = async () => {
            let l = cart.find(x => x.id === Number(input.dataset.id));
            const limite = Number(l.stock_vendavel ?? l.stock);

            let raw = String(input.value).trim().replace(',', '.');
            let q = Number(raw);

            if (!raw || !Number.isFinite(q) || q <= 0) {
                toast('Informe uma quantidade maior que zero.');
                drawCart();
                return;
            }

            if ((l.unit || 'UN') === 'UN') q = Math.round(q);

            q = Number(q.toFixed(3));

            if (q > limite) {
                toast('Quantidade maior que o estoque vendável.');
                q = limite;
            }

            if (q <= 0) {
                cart = cart.filter(x => x.id !== l.id);
            } else {
                l.qty = q;
            }

            drawCart();
        };

        input.addEventListener('change', apply);
        input.addEventListener('keydown', e => {
            if (e.key === 'Enter') {
                e.preventDefault();
                input.blur();
            }
        });
    });

    const totais = getCartTotals();

    if ($('#cartSubtotal')) $('#cartSubtotal').textContent = money(totais.subtotal);
    if ($('#cartDiscount')) $('#cartDiscount').textContent = money(totais.desconto);
    if ($('#cartTotal')) $('#cartTotal').textContent = money(totais.total);
    if (typeof refreshPaymentSummary === 'function') refreshPaymentSummary();

    if ($('#discountType')) $('#discountType').onchange = drawCart;
    if ($('#discountInput')) $('#discountInput').oninput = drawCart;
}


async function finishSale() {
    if (!cart.length) {
        return toast('Adicione pelo menos um produto.');
    }

    const botao = $('#finishSale');
    if (botao) botao.disabled = true;

    try {
        const totais = getCartTotals();

        const linhas = [
            ...document.querySelectorAll('#paymentRows .payment-row')
        ];

        const colocarNaConta = !!$('#putOnAccount')?.checked;
        const pagamentos = linhas.map(linha => {
            const forma = linha.querySelector('.payment-method').value;
            const valor = Number(
                linha.querySelector('.payment-amount').value
            );

            const recebidoInput = linha.querySelector('.cash-received');

            const valor_recebido = forma === 'Dinheiro'
                ? Number(recebidoInput?.value || 0)
                : valor;

            return {
                forma,
                valor,
                valor_recebido
            };
        }).filter(p => Number.isFinite(p.valor) && p.valor > 0);

        if ((!colocarNaConta && pagamentos.length === 0) || pagamentos.some(p => !Number.isFinite(p.valor) || p.valor <= 0)) {
            throw new Error('Informe um valor válido para cada pagamento.');
        }
        if (colocarNaConta && !$('#saleClient')?.value) throw new Error('Selecione um cliente para colocar a venda na conta.');

        const somaPagamentos = pagamentos.reduce(
            (s, p) => s + p.valor, 0
        );

        if ((!colocarNaConta && Math.abs(somaPagamentos - totais.total) > 0.01) || (colocarNaConta && somaPagamentos > totais.total + 0.01)) {
            throw new Error(colocarNaConta ? 'Os pagamentos não podem ultrapassar o total da venda.' : 'A soma dos pagamentos precisa ser igual ao total da venda.');
        }

        for (const p of pagamentos) {
            if (p.forma === 'Dinheiro' &&
                (!Number.isFinite(p.valor_recebido) ||
                 p.valor_recebido < p.valor)) {
                throw new Error('O dinheiro recebido deve ser igual ou maior que o valor em dinheiro.');
            }
        }

        const resposta = await fetch('api/vendas.php', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                pagamentos,
                cliente_id: $('#saleClient')?.value ? Number($('#saleClient').value) : null,
                colocar_na_conta: !!$('#putOnAccount')?.checked,
                desconto: totais.desconto,
                itens: cart.map(p => ({
                    produto_id: p.id,
                    quantidade: p.qty
                }))
            })
        });

        const dados = await resposta.json();

        if (!resposta.ok || !dados.success) {
            throw new Error(
                dados.message || 'Não foi possível finalizar a venda.'
            );
        }

        const sale = dados.venda;

        playPdvSound('success');
        cart = [];

        await posPage($('#pageContent'));

        showReceiptActions(sale);
        showSaleCelebration(sale);

        toast('Venda realizada com sucesso!');

    } catch (e) {
        toast(e.message || 'Erro ao finalizar venda.');
        console.error(e);

    } finally {
        if (botao) botao.disabled = false;
    }
}


async function salesPage(c){
    c.innerHTML = '<div class="panel">Carregando histórico de vendas...</div>';

    try {
        const resposta = await fetch('api/vendas.php');
        const dados = await resposta.json();

        if(!resposta.ok || !dados.success){
            throw new Error(dados.message || 'Erro ao carregar vendas.');
        }

        let ss = dados.vendas || [];

        c.innerHTML = `
            <div class="panel">
                <div class="panel-head">
                    <h3>Histórico de vendas</h3>
                    <span class="muted-small">${ss.length} registro(s)</span>
                </div>

                ${ss.length ? `
                    <div class="table-wrap">
                        <table>
                            <thead>
                                <tr>
                                    <th>Nº</th>
                                    <th>Data</th>
                                    <th>Pagamento</th>
                                    <th>Linhas de produtos</th>
                                    <th>Subtotal</th>
                                    <th>Desconto</th>
                                    <th>Total</th>
                                    <th>Status</th>
                                    <th>Ações</th>
                                </tr>
                            </thead>
                            <tbody>
                                ${ss.map(s => `
                                    <tr>
                                        <td>#${s.id}</td>
                                        <td>${new Date(s.date).toLocaleString('pt-BR')}</td>
                                        <td>${esc(s.payment || '')}</td>
                                        <td>${(s.items || []).length}</td>
                                        <td>${money(s.subtotal ?? s.total)}</td>
                                        <td>${money(s.desconto || 0)}</td>
                                        <td><strong>${money(s.total)}</strong></td>
                                        <td><span class="pill ${s.status==='cancelada'?'low':''}">${s.status==='cancelada'?'Cancelada':'Concluída'}</span></td>
                                        <td>
                                            <button class="soft print-sale" data-id="${s.id}">Imprimir</button>
                                            ${s.status==='concluida' && currentPermissions.vendas && currentPermissions.vendas.excluir ? `<button class="danger cancel-sale" data-id="${s.id}">Cancelar</button>` : ''}
                                        </td>
                                    </tr>
                                `).join('')}
                            </tbody>
                        </table>
                    </div>
                ` : '<div class="empty">Nenhuma venda registrada.</div>'}
            </div>
        `;

        c.querySelectorAll('.print-sale').forEach(b => {
            b.onclick = () => {
                const sale = ss.find(x => x.id === Number(b.dataset.id));
                if(sale) printReceipt(sale);
            };
        });
        c.querySelectorAll('.cancel-sale').forEach(b => {
            b.onclick = async () => {
                if (!confirm(`Deseja cancelar a venda #${b.dataset.id}? O estoque e os lotes serão restaurados.`)) return;
                b.disabled = true;
                try {
                    const r = await fetch('api/vendas.php', {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({acao:'cancelar',venda_id:Number(b.dataset.id)})});
                    const d = await r.json();
                    if (!r.ok || !d.success) throw new Error(d.message || 'Não foi possível cancelar a venda.');
                    toast(d.message); await salesPage(c);
                } catch(err) { toast(err.message); b.disabled=false; }
            };
        });

    } catch(e) {
        c.innerHTML = `
            <div class="panel">
                <div class="empty">${esc(e.message)}</div>
            </div>
        `;
        console.error(e);
    }
}


async function reportsPage(c) {
    c.innerHTML = '<div class="panel">Carregando relatórios...</div>';

    try {
        const resposta = await fetch('api/relatorios.php');
        const dados = await resposta.json();

        if (!resposta.ok || !dados.success) {
            throw new Error(dados.message || 'Erro ao carregar relatórios.');
        }

        const ss = (dados.vendas || []).filter(
            s => s.status === 'concluida'
        );

        const agora = new Date();
        const anoAtual = agora.getFullYear();
        const mesAtual = agora.getMonth() + 1;

        const anos = [...new Set([
            anoAtual,
            ...ss.map(s => new Date(s.date).getFullYear())
        ])].sort((a, b) => b - a);

        const meses = [
            'Janeiro', 'Fevereiro', 'Março', 'Abril',
            'Maio', 'Junho', 'Julho', 'Agosto',
            'Setembro', 'Outubro', 'Novembro', 'Dezembro'
        ];

        c.innerHTML = `
            <div class="panel">
                <div class="panel-head">
                    <h3>Relatórios de vendas</h3>
                    <span class="muted-small">Dados locais do SQLite</span>
                </div>

                <div class="form-grid">
                    <label class="field">
                        Tipo de relatório
                        <select id="reportType">
                            <option value="mensal">Mensal</option>
                            <option value="anual">Anual</option>
                        </select>
                    </label>

                    <label class="field" id="monthField">
                        Mês
                        <select id="reportMonth">
                            ${meses.map((m, i) => `
                                <option value="${i + 1}" ${i + 1 === mesAtual ? 'selected' : ''}>
                                    ${m}
                                </option>
                            `).join('')}
                        </select>
                    </label>

                    <label class="field">
                        Ano
                        <select id="reportYear">
                            ${anos.map(a => `
                                <option value="${a}" ${a === anoAtual ? 'selected' : ''}>
                                    ${a}
                                </option>
                            `).join('')}
                        </select>
                    </label>
                </div>

                <div class="form-actions">
                    <button class="primary" id="generatePDF">
                        Gerar relatório em PDF
                    </button>
                </div>
            </div>

            <div id="reportPreview"></div>
        `;

        const type = $('#reportType');
        const month = $('#reportMonth');
        const year = $('#reportYear');
        const preview = $('#reportPreview');

        function filtrarVendas() {
            return ss.filter(s => {
                const d = new Date(s.date);

                if (d.getFullYear() !== Number(year.value)) {
                    return false;
                }

                if (type.value === 'mensal') {
                    return d.getMonth() + 1 === Number(month.value);
                }

                return true;
            });
        }

        function atualizarPreview() {
            $('#monthField').style.display =
                type.value === 'mensal' ? '' : 'none';

            const vendas = filtrarVendas();

            const total = vendas.reduce(
                (a, s) => a + Number(s.total), 0
            );

            const ticket = vendas.length ? total / vendas.length : 0;

            const produtos = {};

            vendas.forEach(v => {
                (v.items || []).forEach(i => {
                    const chave = i.name + ' (' + i.unit + ')';

                    if (!produtos[chave]) {
                        produtos[chave] = 0;
                    }

                    produtos[chave] += Number(i.qty);
                });
            });

            const maisVendidos = Object.entries(produtos)
                .sort((a, b) => b[1] - a[1])
                .slice(0, 5);

            preview.innerHTML = `
                <div class="grid" style="margin-top:16px">
                    <div class="card">
                        <div class="stat-label">Faturamento do período</div>
                        <div class="stat-value">${money(total)}</div>
                    </div>

                    <div class="card">
                        <div class="stat-label">Vendas realizadas</div>
                        <div class="stat-value">${vendas.length}</div>
                    </div>

                    <div class="card">
                        <div class="stat-label">Ticket médio</div>
                        <div class="stat-value">${money(ticket)}</div>
                    </div>
                </div>

                <div class="panel" style="margin-top:16px">
                    <h3>Produtos mais vendidos</h3>

                    ${maisVendidos.length
                        ? maisVendidos.map(p => `
                            <div class="cart-line">
                                <span>${esc(p[0])}</span>
                                <b>${formatQty(p[1], '')}</b>
                            </div>
                        `).join('')
                        : '<div class="empty">Nenhuma venda neste período.</div>'
                    }
                </div>
            `;
        }

        type.onchange = atualizarPreview;
        month.onchange = atualizarPreview;
        year.onchange = atualizarPreview;

        atualizarPreview();

        $('#generatePDF').onclick = () => {
            const vendas = filtrarVendas();

            if (!vendas.length) {
                return toast('Não existem vendas neste período.');
            }

            const tipo = type.value;
            const ano = year.value;
            const mes = Number(month.value);

            const titulo = tipo === 'mensal'
                ? `Relatório de ${meses[mes - 1]} de ${ano}`
                : `Relatório anual de ${ano}`;

            const total = vendas.reduce(
                (a, s) => a + Number(s.total), 0
            );

            const ticket = total / vendas.length;

            const pagamentos = {};

            const produtos = {};

            vendas.forEach(v => {
                const forma = v.payment || 'outro';

                pagamentos[forma] = (pagamentos[forma] || 0) + Number(v.total);

                (v.items || []).forEach(i => {
                    const chave = i.name + ' (' + i.unit + ')';

                    if (!produtos[chave]) {
                        produtos[chave] = 0;
                    }

                    produtos[chave] += Number(i.qty);
                });
            });

            const pagamentosHTML = Object.entries(pagamentos)
                .map(([forma, valor]) => `
                    <tr>
                        <td>${esc(forma)}</td>
                        <td>${money(valor)}</td>
                    </tr>
                `).join('');

            const produtosHTML = Object.entries(produtos)
                .sort((a, b) => b[1] - a[1])
                .map(([nome, quantidade]) => `
                    <tr>
                        <td>${esc(nome)}</td>
                        <td>${quantidade}</td>
                    </tr>
                `).join('');

            let periodoHTML = '';

            if (tipo === 'mensal') {
                const dias = {};

                vendas.forEach(v => {
                    const d = new Date(v.date);
                    const dia = d.getDate();

                    dias[dia] = (dias[dia] || 0) + Number(v.total);
                });

                periodoHTML = `
                    <h3>Faturamento diário</h3>
                    <table>
                        <thead>
                            <tr><th>Dia</th><th>Faturamento</th></tr>
                        </thead>
                        <tbody>
                            ${Object.entries(dias)
                                .sort((a, b) => Number(a[0]) - Number(b[0]))
                                .map(([dia, valor]) => `
                                    <tr><td>${dia}/${String(mes).padStart(2, '0')}/${ano}</td><td>${money(valor)}</td></tr>
                                `).join('')}
                        </tbody>
                    </table>
                `;
            } else {
                const mesesValores = {};

                vendas.forEach(v => {
                    const d = new Date(v.date);
                    const m = d.getMonth();

                    mesesValores[m] = (mesesValores[m] || 0) + Number(v.total);
                });

                periodoHTML = `
                    <h3>Faturamento mensal</h3>
                    <table>
                        <thead>
                            <tr><th>Mês</th><th>Faturamento</th></tr>
                        </thead>
                        <tbody>
                            ${meses.map((nome, i) => `
                                <tr>
                                    <td>${nome}</td>
                                    <td>${money(mesesValores[i] || 0)}</td>
                                </tr>
                            `).join('')}
                        </tbody>
                    </table>
                `;
            }

            const vendasHTML = vendas.map(v => `
                <tr>
                    <td>#${v.id}</td>
                    <td>${new Date(v.date).toLocaleString('pt-BR')}</td>
                    <td>${esc(v.payment || '')}</td>
                    <td>${money(v.total)}</td>
                </tr>
            `).join('');

            const janela = window.open('', '_blank');

            if (!janela) {
                return toast('Permita a abertura de janelas para gerar o PDF.');
            }

            janela.document.write(`
                <!DOCTYPE html>
                <html lang="pt-BR">
                <head>
                    <meta charset="UTF-8">
                    <title>${titulo}</title>
                    <style>
                        body {
                            font-family: Arial, sans-serif;
                            padding: 30px;
                            color: #222;
                        }
                        h1 { margin-bottom: 5px; }
                        h2 { margin-top: 30px; }
                        h3 { margin-top: 25px; }
                        .resumo {
                            display: flex;
                            gap: 25px;
                            margin: 25px 0;
                            flex-wrap: wrap;
                        }
                        .resumo div {
                            border: 1px solid #ddd;
                            padding: 15px;
                            flex: 1;
                            min-width: 130px;
                        }
                        .valor {
                            font-size: 20px;
                            font-weight: bold;
                            margin-top: 8px;
                        }
                        table {
                            width: 100%;
                            border-collapse: collapse;
                            margin-top: 12px;
                        }
                        th, td {
                            padding: 9px;
                            border: 1px solid #ddd;
                            text-align: left;
                        }
                        th { background: #f1f1f1; }
                        @media print {
                            body { padding: 0; }
                            h2, h3 { page-break-after: avoid; }
                            table { page-break-inside: auto; }
                            tr { page-break-inside: avoid; }
                        }
                    </style>
                </head>
                <body>
                    <h1>Relatório de Vendas</h1>
                    <p>${titulo}</p>
                    <p>Documento gerado em ${new Date().toLocaleString('pt-BR')}</p>

                    <div class="resumo">
                        <div>
                            Faturamento
                            <div class="valor">${money(total)}</div>
                        </div>
                        <div>
                            Quantidade de vendas
                            <div class="valor">${vendas.length}</div>
                        </div>
                        <div>
                            Ticket médio
                            <div class="valor">${money(ticket)}</div>
                        </div>
                    </div>

                    ${periodoHTML}

                    <h3>Produtos vendidos</h3>
                    <table>
                        <thead><tr><th>Produto</th><th>Quantidade</th></tr></thead>
                        <tbody>${produtosHTML}</tbody>
                    </table>

                    <h3>Formas de pagamento</h3>
                    <table>
                        <thead><tr><th>Forma</th><th>Valor</th></tr></thead>
                        <tbody>${pagamentosHTML}</tbody>
                    </table>

                    <h3>Vendas registradas</h3>
                    <table>
                        <thead>
                            <tr>
                                <th>Número</th>
                                <th>Data</th>
                                <th>Pagamento</th>
                                <th>Total</th>
                            </tr>
                        </thead>
                        <tbody>${vendasHTML}</tbody>
                    </table>
                </body>
                </html>
            `);

            janela.document.close();
            janela.focus();

            setTimeout(() => janela.print(), 500);
        };

    } catch (erro) {
        c.innerHTML = `
            <div class="panel">
                <div class="empty">${esc(erro.message)}</div>
            </div>
        `;

        console.error(erro);
    }
}

async function carregarIdentidadeLoja(){
    try {
        const r=await fetch('api/configuracoes.php'); const d=await r.json(); if(!r.ok||!d.success)return;
        const cfg=d.configuracoes||{}; const nome=cfg.nome_loja||currentUser.lojaNome||'Loja';
        ['headerStoreName','footerStoreName','loginStoreName'].forEach(id=>{const el=document.getElementById(id);if(el)el.textContent=nome;});
        const initial=nome.trim().charAt(0).toUpperCase()||'L';
        ['headerStoreInitial','loginStoreInitial'].forEach(id=>{const el=document.getElementById(id);if(el)el.textContent=initial;});
        ['headerStoreLogo','loginStoreLogo'].forEach(id=>{const img=document.getElementById(id);if(img){img.src=cfg.logotipo||'assets/alvino-pdv-logo.png';img.hidden=false;img.alt=cfg.logotipo?`Logotipo de ${nome}`:'Alvino PDV';}});
        ['headerStoreInitial','loginStoreInitial'].forEach(id=>{const el=document.getElementById(id);if(el)el.hidden=true;});
    } catch(e) { console.warn('Não foi possível carregar a identidade da loja.',e); }
}

async function settingsPage(c){c.innerHTML=`<div class="content-grid"> 
<div class="panel">
    <h3>Dados da loja</h3>

    <form id="storeForm" class="form-grid">
        <label class="field">
            Nome da loja
            <input name="nome_loja" id="storeName"
                   placeholder="Ex.: Mercado Econômico"
                   required>
        </label>

        <label class="field">
            Logotipo da loja
            <input name="logotipo" id="storeLogo"
                   type="file" accept="image/png,image/jpeg,image/webp">
        </label>

        <div id="logoPreview" style="margin-top:10px"></div>

        <div class="form-actions">
            <button class="primary" type="submit">
                Salvar dados da loja
            </button>
        </div>
    </form>
</div>
 <div class="panel"><h3>Minha conta</h3><form id="userForm" class="form-grid"><label class="field">Nome<input name="name" value="${attr(currentUser.name)}" required></label><label class="field">Novo usuário<input name="username" value="${attr(currentUser.username)}" required></label><label class="field">Nova senha<input name="password" type="password" placeholder="Digite uma nova senha" required></label><div class="form-actions"><button class="primary">Atualizar acesso</button></div></form></div>
<div class="panel">
    <h3>Cadastrar novo usuário</h3>
    <form id="newUserForm" class="form-grid">
        <label class="field">
            Nome completo
            <input name="nome" required>
        </label>

        <label class="field">
            Nome de usuário
            <input name="usuario" required>
        </label>

        <label class="field">
            Senha
            <input name="senha" type="password" minlength="6" required>
        </label>

        <label class="field">
            Perfil de acesso
            <select name="perfil" id="newUserPerfil">
                <option value="administrador_loja">Administrador da loja</option>
                <option value="subadmin">Subadministrador</option>
                <option value="operador">Operador</option>
            </select>
        </label>
        <div id="permissionsGrid" class="field" style="grid-column:1/-1;display:none">
            <strong>Permissões do subadministrador</strong>
            <p class="muted-small">Marque os módulos que poderá consultar e as ações permitidas.</p>
            ${[['dashboard','Visão geral'],['caixa','Frente de caixa'],['produtos','Produtos'],['lotes','Lotes e vencimentos'],['vendas','Vendas'],['clientes','Clientes'],['relatorios','Relatórios'],['configuracoes','Configurações']].map(([m,n])=>`<div style="display:flex;gap:12px;align-items:center;flex-wrap:wrap;padding:6px 0;border-bottom:1px solid #eee"><b style="min-width:130px">${n}</b>${['visualizar','criar','editar','excluir'].map(a=>`<label style="font-size:12px"><input type="checkbox" data-mod="${m}" data-perm="${a}"> ${a}</label>`).join('')}</div>`).join('')}
        </div>

        <div class="form-actions">
            <button class="primary" type="submit">Cadastrar usuário</button>
        </div>
    </form>
    <div id="usersList" style="margin-top:16px">
        Carregando usuários...
    </div>
</div> <div class="panel"><h3>Backup do banco de dados</h3><p class="muted">Exporte os dados armazenados no MySQL ou restaure um backup anterior. A restauração substitui os dados da loja atual; usuários e senhas são preservados.</p><div class="form-actions" style="justify-content:flex-start"><button id="exportBtn" class="primary">Exportar backup</button><label class="secondary">Importar backup<input id="importFile" type="file" accept="application/json" hidden></label></div><p class="muted-small" style="margin-top:12px">Guarde o arquivo em local seguro. A importação substitui os dados da loja atual. Os usuários e senhas existentes são preservados.</p></div></div>`;
if (currentUser.perfil !== 'administrador_loja') { $('#newUserForm')?.closest('.panel')?.remove(); $('#exportBtn')?.closest('.panel')?.remove(); }

async function carregarUsuarios() {
    if (currentUser.perfil !== 'administrador_loja') return;
    const lista = $('#usersList');
    if (!lista) return;

    try {
        const resposta = await fetch('api/usuarios.php');
        const dados = await resposta.json();

        if (!resposta.ok || !dados.success) {
            throw new Error(dados.message || 'Erro ao carregar usuários.');
        }

        lista.innerHTML = dados.usuarios.map(u => `
            <div class="panel" style="margin-bottom:8px;padding:12px">
                <strong>${attr(u.nome)}</strong>
                <p class="muted">
                    Login: ${attr(u.usuario)} |
                    Perfil: ${attr(({administrador_loja:'Administrador da loja',subadmin:'Subadministrador',operador:'Operador'})[u.perfil] || u.perfil)}
                </p>
                <small>${Number(u.ativo) === 1 ? 'Ativo' : 'Inativo'}</small>
            </div>
        `).join('') || '<p>Nenhum usuário cadastrado.</p>';

    } catch (erro) {
        lista.textContent = erro.message;
    }
}

if ($('#newUserForm') && currentUser.perfil === 'administrador_loja') $('#newUserForm').onsubmit = async e => {
    e.preventDefault();

    const form = new FormData(e.target);

    try {
        const resposta = await fetch('api/usuarios.php', {
            method: 'POST',
            headers: {'Content-Type': 'application/json'},
            body: JSON.stringify({
                nome: form.get('nome').trim(),
                usuario: form.get('usuario').trim(),
                senha: form.get('senha'),
                perfil: form.get('perfil'),
                permissoes: Object.fromEntries(['dashboard','caixa','produtos','lotes','vendas','clientes','relatorios','configuracoes'].map(mod => [mod, Object.fromEntries(['visualizar','criar','editar','excluir'].map(acao => [acao, !!document.querySelector(`[data-mod=\"${mod}\"][data-perm=\"${acao}\"]`)?.checked]))]))
            })
        });

        const dados = await resposta.json();

        if (!resposta.ok || !dados.success) {
            throw new Error(dados.message || 'Erro ao cadastrar.');
        }

        toast('Usuário cadastrado com sucesso!');
        e.target.reset();
        await carregarUsuarios();

    } catch (erro) {
        toast(erro.message);
    }
};

const perfilNovo = $('#newUserPerfil');
if (perfilNovo) perfilNovo.onchange = () => { $('#permissionsGrid').style.display = perfilNovo.value === 'subadmin' ? 'block' : 'none'; };
if (currentUser.perfil === 'administrador_loja') carregarUsuarios();
else {
    $('#newUserForm')?.closest('.panel')?.remove();
    $('#exportBtn')?.closest('.panel')?.remove();
}

let logotipoAtual = '';

async function carregarDadosLoja() {
    try {
        const resposta = await fetch('api/configuracoes.php');
        const dados = await resposta.json();

        if (!resposta.ok || !dados.success) {
            throw new Error(dados.message || 'Erro ao carregar loja.');
        }

        const config = dados.configuracoes || {};

        $('#storeName').value = config.nome_loja || '';
        logotipoAtual = config.logotipo || '';

        if (logotipoAtual) {
            $('#logoPreview').innerHTML =
                `<img src="${logotipoAtual}" style="max-width:150px;max-height:120px;object-fit:contain">`;
        }
    } catch (erro) {
        toast(erro.message);
    }
}

$('#storeLogo').onchange = e => {
    const arquivo = e.target.files[0];
    if (!arquivo) return;

    if (!arquivo.type.startsWith('image/')) {
        toast('Selecione uma imagem válida.');
        e.target.value = '';
        return;
    }

    const leitor = new FileReader();

    leitor.onload = () => {
        const imagem = new Image();

        imagem.onload = () => {
            const canvas = document.createElement('canvas');
            const limite = 256;
            const escala = Math.min(1, limite / Math.max(imagem.width, imagem.height));

            canvas.width = Math.round(imagem.width * escala);
            canvas.height = Math.round(imagem.height * escala);

            const contexto = canvas.getContext('2d');
            contexto.fillStyle = '#ffffff';
            contexto.fillRect(0, 0, canvas.width, canvas.height);
            contexto.drawImage(imagem, 0, 0, canvas.width, canvas.height);

            const logo = canvas.toDataURL('image/jpeg', 0.65);

            if (logo.length > 60000) {
                toast('Imagem muito grande. Escolha um logotipo mais simples.');
                return;
            }

            logotipoAtual = logo;
            $('#logoPreview').innerHTML =
                `<img src="${logo}" style="max-width:150px;max-height:120px;object-fit:contain">`;
        };

        imagem.src = leitor.result;
    };

    leitor.readAsDataURL(arquivo);
};

$('#storeForm').onsubmit = async e => {
    e.preventDefault();

    try {
        const resposta = await fetch('api/configuracoes.php', {
            method: 'POST',
            headers: {'Content-Type': 'application/json'},
            body: JSON.stringify({
                nome_loja: $('#storeName').value.trim(),
                logotipo: logotipoAtual
            })
        });

        const dados = await resposta.json();

        if (!resposta.ok || !dados.success) {
            throw new Error(dados.message || 'Erro ao salvar.');
        }

        toast('Dados da loja salvos com sucesso!');
        await carregarIdentidadeLoja();
    } catch (erro) {
        toast(erro.message);
    }
};

carregarDadosLoja();              
$('#userForm').onsubmit=async e=>{
    e.preventDefault();
    const f=new FormData(e.target);
    try {
        const r=await fetch('api/usuarios.php',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({acao:'atualizar_proprio',nome:f.get('name').trim(),usuario:f.get('username').trim(),senha:f.get('password')})});
        const d=await r.json(); if(!r.ok||!d.success) throw new Error(d.message||'Não foi possível atualizar o acesso.');
        currentUser={...currentUser,name:d.usuario.nome,username:d.usuario.login};
        $('#userLabel').textContent=currentUser.name; $('#userForm [name="name"]').value=currentUser.name; $('#userForm [name="username"]').value=currentUser.username; $('#userForm [name="password"]').value=''; toast(d.message);
    } catch(err) { toast(err.message); }
};
if ($('#exportBtn')) $('#exportBtn').onclick=async()=>{
    try { const r=await fetch('api/backup.php'); const d=await r.json(); if(!r.ok||!d.success) throw new Error(d.message||'Falha ao gerar backup.'); download(JSON.stringify(d.backup,null,2),'mercado-pdv-backup-mysql.json','application/json'); toast('Backup do MySQL exportado.'); }
    catch(err){toast(err.message);}
};
if ($('#importFile')) $('#importFile').onchange=async e=>{
    const file=e.target.files[0]; if(!file)return;
    try {
        const backup=JSON.parse(await file.text());
        if(!backup || !backup.tables || !confirm('ATENÇÃO: a restauração substituirá os dados desta loja. Usuários e senhas atuais serão preservados. Faça um backup antes. Deseja continuar?')) return;
        const r=await fetch('api/backup.php',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(backup)});
        const d=await r.json(); if(!r.ok||!d.success) throw new Error(d.message||'Falha ao restaurar backup.');
        toast(d.message + ' Entre novamente no sistema.'); $('#logoutBtn').click();
    } catch(err){toast(err.message||'Arquivo de backup inválido.');}
    finally { e.target.value=''; }
};
}

let activeCameraStream=null, cameraScanTimer=null, cameraBusy=false;
async function startCameraScanner(products, onDetected = null){
 const host=$('#cameraHost'); if(!host)return;
 if(!('BarcodeDetector' in window)){host.innerHTML='<div class="panel camera-panel"><b>Leitura pela câmera não é compatível com este navegador.</b><p class="muted">Use o Chrome atualizado no Android, permita o acesso à câmera e abra o sistema por HTTPS. Também é possível usar leitor USB/Bluetooth.</p><button class="secondary" id="closeCamera">Fechar</button></div>';$('#closeCamera').onclick=stopCameraScanner;return;}
 if(!navigator.mediaDevices?.getUserMedia){toast('A câmera exige uma página HTTPS ou localhost.');return;}
 try{
  const detector=new BarcodeDetector({formats:['ean_13','ean_8','upc_a','upc_e','code_128']});
  host.innerHTML='<div class="panel camera-panel"><div class="panel-head"><h3>Escanear código de barras</h3><button id="closeCamera" class="danger">Fechar</button></div><video id="cameraVideo" playsinline autoplay muted></video><p id="cameraHint" class="muted">Aponte a câmera para o código de barras.</p></div>';
  $('#closeCamera').onclick=stopCameraScanner;
  activeCameraStream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'}},audio:false});
  const video=$('#cameraVideo');video.srcObject=activeCameraStream;await video.play();
  let lastCode='', lastAt=0;
  const scan=async()=>{if(!activeCameraStream||!video.isConnected)return;if(!cameraBusy){cameraBusy=true;try{const codes=await detector.detect(video);if(codes.length){const code=codes[0].rawValue;const now=Date.now();if(code && (code!==lastCode || now-lastAt>1400)){lastCode=code;lastAt=now;playPdvSound('beep');if(onDetected){onDetected(code);return;}const product=products.find(p=>p.ean===code);if(product){addToCart(product);$('#cameraHint').textContent=product.name+' adicionado. Pode escanear o próximo.';}else{$('#cameraHint').textContent='Código '+code+' não cadastrado. Cadastre o EAN do produto.';toast('EAN não cadastrado: '+code);}}}}catch(err){console.warn(err);}finally{cameraBusy=false;}}cameraScanTimer=setTimeout(scan,250);};
  scan();
 }catch(err){stopCameraScanner();toast(err.name==='NotAllowedError'?'Permita o acesso à câmera nas configurações do navegador.':'Não foi possível abrir a câmera.');}
}
function playPdvSound(tipo='beep'){
 try{const AudioCtx=window.AudioContext||window.webkitAudioContext;if(!AudioCtx)return;const ctx=new AudioCtx();const osc=ctx.createOscillator();const gain=ctx.createGain();osc.connect(gain);gain.connect(ctx.destination);osc.type='sine';osc.frequency.value=tipo==='success'?880:1250;gain.gain.setValueAtTime(0.0001,ctx.currentTime);gain.gain.exponentialRampToValueAtTime(tipo==='success'?0.16:0.10,ctx.currentTime+0.015);gain.gain.exponentialRampToValueAtTime(0.0001,ctx.currentTime+(tipo==='success'?0.28:0.10));osc.start();osc.stop(ctx.currentTime+(tipo==='success'?0.30:0.12));if(tipo==='success'){osc.onended=()=>{const o=ctx.createOscillator(),g=ctx.createGain();o.connect(g);g.connect(ctx.destination);o.frequency.value=1175;g.gain.setValueAtTime(0.12,ctx.currentTime);g.gain.exponentialRampToValueAtTime(0.0001,ctx.currentTime+0.18);o.start();o.stop(ctx.currentTime+0.2);o.onended=()=>ctx.close();};}else osc.onended=()=>ctx.close();}catch(e){console.warn('Som indisponível',e);}
}
function showSaleCelebration(sale){const host=$('#cameraHost');if(!host)return;const el=document.createElement('div');el.className='sale-celebration';el.innerHTML=`<div class="sale-celebration-card"><div class="sale-check">✓</div><h2>Venda realizada!</h2><p>Venda #${sale.id} concluída com sucesso</p><strong>${money(sale.total)}</strong></div>`;host.appendChild(el);setTimeout(()=>el.remove(),2200);}
function stopCameraScanner(){if(cameraScanTimer)clearTimeout(cameraScanTimer);cameraScanTimer=null;if(activeCameraStream){activeCameraStream.getTracks().forEach(t=>t.stop());activeCameraStream=null;}const host=$('#cameraHost');if(host)host.innerHTML='';}
function showReceiptActions(sale) {
    const host = $('#cameraHost');
    if (!host) return;

    host.innerHTML = `
        <div class="panel receipt-ready">
            <div class="panel-head">
                <div>
                    <h3>Venda concluída!</h3>
                    <span class="muted-small">
                        Comprovante da venda #${sale.id}
                    </span>
                </div>
                <button id="dismissReceipt" class="secondary">Fechar</button>
            </div>
            <p class="muted">Preparando comprovante para impressão...</p>
            <button id="printNow" class="primary">Imprimir novamente</button>
        </div>
    `;

    $('#dismissReceipt').onclick = () => host.innerHTML = '';

    $('#printNow').onclick = () => printReceipt(sale);

    setTimeout(() => printReceipt(sale), 1600);
}


async function printReceipt(sale) {
    const date = new Date(sale.date).toLocaleString('pt-BR');

    let nomeLoja = 'Loja Principal';
    let logotipo = '';

    try {
        const resposta = await fetch('api/configuracoes.php');
        const dados = await resposta.json();

        if (dados.success) {
            nomeLoja = dados.configuracoes.nome_loja || nomeLoja;
            logotipo = dados.configuracoes.logotipo || '';
        }
    } catch (erro) {
        console.error('Erro ao carregar dados da loja:', erro);
    }

    const logoHTML = logotipo
        ? `<img src="${logotipo}" style="max-width:120px;max-height:75px;object-fit:contain;display:block;margin:0 auto 8px">`
        : '';

    const rows = sale.items.map(i =>
        `<tr>
            <td>
                ${esc(i.name)}<br>
                <small>${formatQty(i.qty, i.unit || 'UN')} x ${money(i.price)} / ${esc(i.unit || 'UN')}</small>
            </td>
            <td>${money(i.qty * i.price)}</td>
        </tr>`
    ).join('');

    const subtotal = Number(sale.subtotal ?? sale.items.reduce((s, i) => s + (i.qty * i.price), 0));
    const desconto = Number(sale.desconto || 0);
    const total = Number(sale.total ?? (subtotal - desconto));
    const paymentsHTML = (sale.payments || []).map(p => `
        <div class="summary"><span>${esc(p.nome || p.forma || 'Pagamento')}</span><span>${money(p.valor)}</span></div>
        ${p.forma === 'dinheiro' && Number(p.troco) > 0 ? `<div class="summary"><span>Recebido</span><span>${money(p.valor_recebido)}</span></div><div class="summary"><span>Troco</span><span>${money(p.troco)}</span></div>` : ''}
    `).join('');

    const html = `<!doctype html>
    <html lang="pt-BR">
    <head>
        <meta charset="utf-8">
        <title>${esc(nomeLoja)} - Comprovante #${sale.id}</title>
        <style>
            @page{size:80mm auto;margin:4mm}
            *{box-sizing:border-box}
            body{font:12px Arial,sans-serif;color:#111;width:72mm;margin:0 auto}
            h2{text-align:center;font-size:17px;margin:4px 0}
            p{text-align:center;margin:4px 0}
            .rule{border-top:1px dashed #555;margin:9px 0}
            table{width:100%;border-collapse:collapse}
            td{padding:4px 0;vertical-align:top}
            td:last-child{text-align:right;white-space:nowrap}
            .summary{display:flex;justify-content:space-between;margin:6px 0}
            .total{font-size:16px;font-weight:bold;display:flex;justify-content:space-between;margin-top:9px}
            .foot{text-align:center;font-size:10px;margin-top:12px}
            @media screen{body{padding:10px}}
        </style>
    </head>
    <body>
        ${logoHTML}
        <h2>${esc(nomeLoja)}</h2>
        <p>COMPROVANTE DE VENDA</p>
        <p>Venda #${sale.id}</p>
        <p>${date}</p>
        <div class="rule"></div>
        <table>${rows}</table>
        <div class="rule"></div>

        <div class="summary">
            <span>Subtotal</span>
            <span>${money(subtotal)}</span>
        </div>

        <div class="summary">
            <span>Desconto</span>
            <span>${money(desconto)}</span>
        </div>

        <div class="rule"></div>

        <div class="total">
            <span>TOTAL</span>
            <span>${money(total)}</span>
        </div>

        <p>Pagamento: ${esc(sale.payment || '')}</p>
        ${paymentsHTML}
        <div class="rule"></div>
        <p class="foot">
            Este documento é um comprovante não fiscal.<br>
            Obrigado pela preferência!
        </p>
        <script>window.onload=()=>window.print();<\/script>
    </body>
    </html>`;

    const w = window.open('', '_blank', 'width=420,height=700');

    if (!w) {
        toast('Permita janelas pop-up para imprimir o comprovante.');
        return;
    }

    w.document.open();
    w.document.write(html);
    w.document.close();
}



function download(data,name,type){let a=document.createElement('a'),url=URL.createObjectURL(new Blob([data],{type}));a.href=url;a.download=name;a.click();URL.revokeObjectURL(url);}
function esc(s){return String(s??'').replace(/^\s*">+\s*/,'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}function attr(s){return esc(s).replace(/`/g,'');}

