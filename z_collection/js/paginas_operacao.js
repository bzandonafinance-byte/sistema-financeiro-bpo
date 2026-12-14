/* =====================================================================
   paginas_operacao.js — Compras, Estoque, Movimentações e Vendas
   ===================================================================== */
'use strict';

/* ---------- editor de itens (usado em compras e vendas) ---------- */
function itensEditorHTML(itens, tipo){
  const prods=DB.produtos.filter(p=>p.ativo!==false).sort((a,b)=>a.nome.localeCompare(b.nome));
  const opt=sel=>`<option value="">Selecione o produto</option>`+prods.map(p=>`<option value="${p.id}" ${p.id===sel?'selected':''}>${esc(p.sku+' — '+p.nome)}${tipo==='venda'?` (disp. ${disponivelDe(p.id)})`:''}</option>`).join('');
  const valKey = tipo==='venda'?'precoUnit':'custoUnit';
  return `<table class="data-table zc-items" style="min-width:0;table-layout:auto;"><thead><tr><th>Produto</th><th class="r" style="width:80px;">Qtd</th><th class="r" style="width:130px;">${tipo==='venda'?'Preço unit.':'Custo unit.'}</th><th class="r" style="width:110px;">Total</th><th style="width:30px;"></th></tr></thead><tbody id="itRows">`+
    itens.map((it,i)=>`<tr data-i="${i}"><td><select class="it-prod">${opt(it.produtoId)}</select></td><td><input class="it-qtd" type="number" min="1" value="${it.qtd||1}" style="text-align:right;"></td><td><input class="it-val" data-money="1" value="${fmtMoneyInput(it[valKey]||0)}" style="text-align:right;"></td><td class="r it-tot">${fmtCurrency((it.qtd||0)*(it[valKey]||0))}</td><td><span class="x" title="Remover">✕</span></td></tr>`).join('')+
    `</tbody></table><div style="padding:8px 0;"><span class="subpanel-link" id="itAdd">+ Adicionar item</span></div>`;
}
function lerItens(tipo){
  const valKey = tipo==='venda'?'precoUnit':'custoUnit';
  return [...document.querySelectorAll('#itRows tr')].map(tr=>({produtoId:tr.querySelector('.it-prod').value, qtd:parseNum(tr.querySelector('.it-qtd').value), [valKey]:parseMoney(tr.querySelector('.it-val').value)||0})).filter(it=>it.produtoId && it.qtd>0);
}
function bindItens(tipo, onChange, getItens, setItens){
  const valKey = tipo==='venda'?'precoUnit':'custoUnit';
  const wrap=document.getElementById('itWrap');
  const redraw=()=>{ wrap.innerHTML=itensEditorHTML(getItens(), tipo); bind(); onChange(); };
  function bind(){
    wrap.querySelectorAll('input[data-money]').forEach(bindMoneyEl);
    wrap.querySelectorAll('#itRows tr').forEach(tr=>{
      const i=+tr.dataset.i;
      tr.querySelector('.it-prod').onchange=e=>{ const its=getItens(); its[i].produtoId=e.target.value; const p=byId('produtos',e.target.value);
        if(p) its[i][valKey]= tipo==='venda' ? (p.preco||0) : (p.custoAquisicao||custoMedioDe(p)||0); setItens(its); redraw(); };
      tr.querySelector('.it-qtd').oninput=e=>{ const its=getItens(); its[i].qtd=parseNum(e.target.value); setItens(its); tr.querySelector('.it-tot').textContent=fmtCurrency(its[i].qtd*(its[i][valKey]||0)); onChange(); };
      tr.querySelector('.it-val').addEventListener('input', e=>{ const its=getItens(); its[i][valKey]=parseMoney(e.target.value)||0; setItens(its); tr.querySelector('.it-tot').textContent=fmtCurrency(its[i].qtd*its[i][valKey]); onChange(); });
      tr.querySelector('.x').onclick=()=>{ const its=getItens(); its.splice(i,1); setItens(its); redraw(); };
    });
    wrap.querySelector('#itAdd').onclick=()=>{ const its=getItens(); its.push({produtoId:'',qtd:1,[valKey]:0}); setItens(its); redraw(); };
  }
  redraw();
}

/* ======================= COMPRAS ======================= */
const STATUS_COMPRA = {rascunho:{l:'Rascunho',c:'gray'}, pedido:{l:'Pedido feito',c:'amber'}, recebida:{l:'Recebida',c:'green'}, cancelada:{l:'Cancelada',c:'red'}};
const compUI={tab:'abertas'};
function abrirCompra(id, fornecedorId, itensSugeridos){
  const c=id?byId('compras',id):null;
  if(c && (c.status==='recebida'||c.status==='cancelada')){ verCompra(c); return; }
  let itens = c ? JSON.parse(JSON.stringify(c.itens)) : (itensSugeridos || [{produtoId:'',qtd:1,custoUnit:0}]);
  const fields=[
    {key:'fornecedorId', label:'Fornecedor', type:'select', options:DB.fornecedores.filter(f=>f.ativo!==false).map(f=>({value:f.id,label:f.nome})), req:true},
    {key:'data', label:'Data da compra', type:'date', req:true},
    {key:'status', label:'Situação', type:'select', empty:false, options:[{value:'rascunho',label:'Rascunho (ainda não comprou)'},{value:'pedido',label:'Pedido feito (aguardando chegada)'}]},
    {key:'previsao', label:'Previsão de chegada', type:'date'},
    {key:'frete', label:'Frete da compra', type:'money', hint:'Rateado no custo dos itens'},
    {key:'outrosCustos', label:'Outros custos (taxas, impostos de importação)', type:'money'},
    {key:'obs', label:'Observações', type:'textarea', span:true},
  ];
  const v=c||{fornecedorId:fornecedorId||'', data:todayISO(), status:'pedido', frete:0, outrosCustos:0};
  const resumo=()=>{ const sub=itens.reduce((s,it)=>s+(it.qtd||0)*(it.custoUnit||0),0), fr=parseMoney(document.getElementById('ff_frete').value)||0, ou=parseMoney(document.getElementById('ff_outrosCustos').value)||0, cap=capital();
    document.getElementById('cpSum').innerHTML=`<div class="row"><span>Itens (${itens.reduce((s,it)=>s+(it.qtd||0),0)} unid.)</span><b>${fmtCurrency(sub)}</b></div><div class="row"><span>Frete e outros custos</span><b>${fmtCurrency(fr+ou)}</b></div><div class="row b"><span>Total da compra</span><span>${fmtCurrency(sub+fr+ou)}</span></div><div class="row"><span>Capital disponível hoje</span><span style="color:${cap.disponivel+(c&&c.status==='pedido'?cap.compraTotal(c):0)-(sub+fr+ou)<0?'#d5291f':'inherit'}">${fmtCurrency(cap.disponivel+(c&&c.status==='pedido'?cap.compraTotal(c):0))}</span></div>`; };
  Modal.open({title:c?'Editar compra '+c.numero:'Nova compra', size:'xl', body:formHTML(fields,v,3)+`<div class="zc-sec" style="margin:14px 0 6px;">Itens da compra</div><div id="itWrap"></div><div class="zc-sum" id="cpSum"></div>`,
    footer:[{label:'Cancelar', onClick:()=>Modal.close()},{label:'Salvar', primary:true, onClick:()=>{
      const o=readForm(fields); if(!validateReq(fields,o)) return;
      itens=lerItens('compra'); if(!itens.length){ showToast('Inclua ao menos um item'); return; }
      o.itens=itens;
      if(c) Object.assign(c,o); else DB.compras.push(Object.assign({id:uid('cp'), numero:nextNumero('compras','C-')},o));
      save('compras'); Modal.close(); refresh(); showToast('Compra salva');
    }}]});
  bindForm(fields);
  ['ff_frete','ff_outrosCustos'].forEach(id=>document.getElementById(id).addEventListener('input',resumo));
  bindItens('compra', resumo, ()=>itens, x=>itens=x);
}
function receberCompra(c){
  const sub=c.itens.reduce((s,it)=>s+it.qtd*it.custoUnit,0), extra=(+c.frete||0)+(+c.outrosCustos||0);
  const fields=[{key:'dataRecebimento', label:'Data de recebimento', type:'date', req:true}];
  Modal.open({title:'Receber compra '+c.numero, body:formHTML(fields,{dataRecebimento:todayISO()})+
    `<div class="zc-sum"><div class="row"><span>Itens</span><b>${fmtCurrency(sub)}</b></div><div class="row"><span>Frete e outros custos (rateados pelo valor)</span><b>${fmtCurrency(extra)}</b></div>`+
    c.itens.map(it=>{ const p=byId('produtos',it.produtoId); const cu=it.custoUnit+(sub?extra*(it.custoUnit/sub):0); return `<div class="row"><span>${esc(p?p.nome:'?')} × ${it.qtd}</span><span>custo final ${fmtCurrency(cu)}/unid.</span></div>`; }).join('')+`</div>`,
    footer:[{label:'Cancelar', onClick:()=>Modal.close()},{label:'Confirmar recebimento', primary:true, onClick:()=>{
      const o=readForm(fields); if(!validateReq(fields,o)) return;
      c.itens.forEach(it=>{ const cu=round2(it.custoUnit+(sub?extra*(it.custoUnit/sub):0)); addMov({data:o.dataRecebimento, produtoId:it.produtoId, tipo:'entrada_compra', qtd:it.qtd, custoUnit:cu, refTipo:'compra', refId:c.id, obs:'Compra '+c.numero});
        const p=byId('produtos',it.produtoId); if(p) p.custoAquisicao=cu; });
      c.status='recebida'; c.dataRecebimento=o.dataRecebimento;
      saveAll(); Modal.close(); refresh(); showToast('Compra recebida: estoque e custo médio atualizados');
    }}]});
}
async function estornarCompra(c){
  const falta=c.itens.find(it=>disponivelDe(it.produtoId)<it.qtd);
  if(falta){ showToast('Não há saldo suficiente para estornar: parte dos itens já foi vendida'); return; }
  if(!await confirmar(`Estornar o recebimento da compra ${c.numero}? As entradas de estoque serão removidas e a compra volta para "Pedido feito".`)) return;
  DB.movimentos=DB.movimentos.filter(m=>!(m.refTipo==='compra'&&m.refId===c.id)); c.status='pedido'; delete c.dataRecebimento; saveAll(); refresh(); showToast('Recebimento estornado');
}
function verCompra(c){
  const cap=capital();
  Modal.open({title:'Compra '+c.numero, size:'wide', body:`<div class="form-grid cols-3">${[['Fornecedor',fornecedorNome(c.fornecedorId)],['Data',fmtDateBR(c.data)],['Situação',STATUS_COMPRA[c.status].l],['Recebida em',fmtDateBR(c.dataRecebimento)],['Frete',fmtCurrency(c.frete)],['Outros custos',fmtCurrency(c.outrosCustos)]].map(([k,v])=>`<div class="ro-field"><span class="k">${k}</span><span class="v">${esc(v)}</span></div>`).join('')}</div><div style="margin-top:14px;">`+
    tableHTML([{label:'Produto',html:it=>prodCell(byId('produtos',it.produtoId))},{label:'Qtd',r:1,get:it=>it.qtd},{label:'Custo unit.',r:1,get:it=>fmtCurrency(it.custoUnit)},{label:'Total',r:1,get:it=>fmtCurrency(it.qtd*it.custoUnit)}], c.itens)+`</div><div class="zc-sum"><div class="row b"><span>Total da compra</span><span>${fmtCurrency(cap.compraTotal(c))}</span></div></div>${c.obs?`<p class="cell-muted">${esc(c.obs)}</p>`:''}`,
    footer:[{label:'Fechar', onClick:()=>Modal.close()}]});
}
function sugestaoReposicao(){
  const lista=DB.produtos.filter(p=>p.ativo!==false && p.estoqueMin!=='' && p.estoqueMin!=null && disponivelDe(p.id)<Number(p.estoqueMin));
  if(!lista.length){ showToast('Nenhum produto abaixo do estoque mínimo'); return; }
  const porForn={}; lista.forEach(p=>{ const k=p.fornecedorId||''; (porForn[k]=porForn[k]||[]).push(p); });
  const custo=lista.reduce((s,p)=>s+Math.max(0,(Number(p.estoqueMax)||Number(p.estoqueMin))-disponivelDe(p.id))*(p.custoAquisicao||custoMedioDe(p)),0);
  Modal.open({title:'Sugestão de reposição', size:'wide', body:`<p class="cell-muted" style="margin-top:0;">Produtos abaixo do estoque mínimo, com a quantidade para voltar ao máximo. Custo estimado: <b>${fmtCurrency(custo)}</b> · capital disponível: <b>${fmtCurrency(capital().disponivel)}</b>.</p>`+
    Object.entries(porForn).map(([fid,ps])=>`<div class="panel" style="margin-bottom:10px;"><div class="subpanel-header"><div class="subpanel-title">${esc(fid?fornecedorNome(fid):'Sem fornecedor definido')}</div><span class="subpanel-link" data-f="${fid}">Criar rascunho de compra</span></div>`+
      tableHTML([{label:'Produto',html:p=>prodCell(p)},{label:'Disponível',r:1,get:p=>disponivelDe(p.id)},{label:'Mín / máx',r:1,get:p=>`${p.estoqueMin} / ${p.estoqueMax||p.estoqueMin}`},{label:'Comprar',r:1,get:p=>Math.max(1,(Number(p.estoqueMax)||Number(p.estoqueMin))-disponivelDe(p.id))},{label:'Custo est.',r:1,get:p=>fmtCurrency(Math.max(1,(Number(p.estoqueMax)||Number(p.estoqueMin))-disponivelDe(p.id))*(p.custoAquisicao||custoMedioDe(p)))}], ps)+`</div>`).join(''),
    footer:[{label:'Fechar', onClick:()=>Modal.close()}]});
  document.querySelectorAll('#modalBody [data-f]').forEach(el=>el.onclick=()=>{ const ps=porForn[el.dataset.f]; Modal.close();
    abrirCompra(null, el.dataset.f, ps.map(p=>({produtoId:p.id, qtd:Math.max(1,(Number(p.estoqueMax)||Number(p.estoqueMin))-disponivelDe(p.id)), custoUnit:p.custoAquisicao||custoMedioDe(p)}))); });
}
function renderCompras(el){
  const cap=capital(), s=state.search.toLowerCase();
  const base=DB.compras.filter(c=>(c.status!=='recebida'||inPeriodo(c.dataRecebimento||c.data)||compUI.tab==='abertas') && (!s || `${c.numero} ${fornecedorNome(c.fornecedorId)} ${c.obs||''}`.toLowerCase().includes(s)));
  const tabs=[{key:'abertas',label:'Em aberto'},{key:'rascunho',label:'Rascunhos'},{key:'pedido',label:'Pedidos feitos'},{key:'recebida',label:'Recebidas'},{key:'cancelada',label:'Canceladas'},{key:'todas',label:'Todas'}];
  const filt=t=>t==='todas'?base:t==='abertas'?base.filter(c=>c.status==='rascunho'||c.status==='pedido'):base.filter(c=>c.status===t);
  tabs.forEach(t=>t.count=filt(t.key).length);
  const lista=filt(compUI.tab).sort((a,b)=>b.data.localeCompare(a.data));
  const recPer=DB.compras.filter(c=>c.status==='recebida'&&inPeriodo(c.dataRecebimento||c.data));
  el.innerHTML=pageHead('Gestão de Compras','Pedidos a fornecedores, recebimento e custo de aquisição com frete rateado.')+
    kpiCards([
      {title:'Capital disponível', qty:fmtCurrency(cap.disponivel), value:'para novas compras', cls:cap.disponivel<0?'kpi-red':'kpi-green'},
      {title:'Comprometido', qty:fmtCurrency(cap.comprometido), value:`${DB.compras.filter(c=>c.status==='pedido').length} pedido(s) a chegar`, cls:'kpi-amber', tab:'pedido'},
      {title:'Rascunhos', qty:fmtNum(DB.compras.filter(c=>c.status==='rascunho').length), value:fmtCurrency(DB.compras.filter(c=>c.status==='rascunho').reduce((t,c)=>t+cap.compraTotal(c),0)), cls:'kpi-neutral', tab:'rascunho'},
      {title:'Recebidas no período', qty:fmtNum(recPer.length), value:fmtCurrency(recPer.reduce((t,c)=>t+cap.compraTotal(c),0)), cls:'kpi-blue', tab:'recebida'},
      {title:'Unidades recebidas', qty:fmtNum(recPer.reduce((t,c)=>t+c.itens.reduce((a,i)=>a+i.qtd,0),0)), value:'no período', cls:'kpi-neutral'},
      {title:'Abaixo do mínimo', qty:fmtNum(DB.produtos.filter(p=>p.ativo!==false&&p.estoqueMin!==''&&p.estoqueMin!=null&&disponivelDe(p.id)<Number(p.estoqueMin)).length), value:'produtos para repor', cls:'kpi-red'},
    ])+
    `<div class="panel">`+tabsRow(tabs, compUI.tab, `<button class="btn" id="cSug">Sugestão de reposição</button><button class="btn btn-dark" id="cNova">+ Nova compra</button>`)+
    tableHTML([
      {label:'Nº', get:c=>c.numero},{label:'Data', get:c=>fmtDateBR(c.data)},{label:'Fornecedor', get:c=>fornecedorNome(c.fornecedorId)},
      {label:'Itens', html:c=>esc(c.itens.map(it=>{ const p=byId('produtos',it.produtoId); return (p?p.nome:'?')+' ×'+it.qtd; }).join(', ')).slice(0,140)},
      {label:'Unid.', r:1, get:c=>c.itens.reduce((t,i)=>t+i.qtd,0)},{label:'Total', r:1, get:c=>fmtCurrency(cap.compraTotal(c))},
      {label:'Previsão / recebida', get:c=>c.status==='recebida'?fmtDateBR(c.dataRecebimento):fmtDateBR(c.previsao)},
      {label:'Situação', html:c=>badge(STATUS_COMPRA[c.status].l, STATUS_COMPRA[c.status].c)},
      {label:'', w:40, html:()=>KEBAB},
    ], lista, {empty:'Nenhuma compra nesta aba.'})+footerRow(lista.length)+`</div>`;
  el.querySelectorAll('.tab-btn').forEach(b=>b.onclick=()=>{ compUI.tab=b.dataset.tab; refresh(); });
  el.querySelectorAll('.kpi-card[data-tab]').forEach(b=>b.onclick=()=>{ compUI.tab=b.dataset.tab; refresh(); });
  el.querySelector('#cNova').onclick=()=>abrirCompra();
  el.querySelector('#cSug').onclick=sugestaoReposicao;
  el.querySelectorAll('tbody tr[data-i]').forEach(tr=>{
    const c=lista[+tr.dataset.i];
    tr.ondblclick=()=>abrirCompra(c.id);
    tr.querySelector('.kebab-btn').onclick=e=>{ e.stopPropagation(); const it=[];
      if(c.status==='rascunho'||c.status==='pedido'){ it.push({label:'Editar', onClick:()=>abrirCompra(c.id)}); if(c.status==='rascunho') it.push({label:'Marcar como pedido feito', onClick:()=>{ c.status='pedido'; save('compras'); refresh(); }}); it.push({label:'Receber mercadoria', onClick:()=>receberCompra(c)}); it.push('-'); it.push({label:'Cancelar compra', danger:true, onClick:async()=>{ if(await confirmar('Cancelar a compra '+c.numero+'?')){ c.status='cancelada'; save('compras'); refresh(); } }}); }
      else { it.push({label:'Ver detalhes', onClick:()=>verCompra(c)}); if(c.status==='recebida') it.push({label:'Estornar recebimento', danger:true, onClick:()=>estornarCompra(c)}); }
      if(c.status==='rascunho'||c.status==='cancelada') it.push({label:'Excluir', danger:true, onClick:async()=>{ if(await confirmar('Excluir a compra '+c.numero+'?')){ DB.compras=DB.compras.filter(x=>x.id!==c.id); save('compras'); refresh(); } }});
      showRowMenu(e.currentTarget, it); };
  });
}

/* ======================= ESTOQUE ======================= */
const estUI={tab:'todos', categoria:'', fornecedor:''};
function abrirKardex(pid){
  const p=byId('produtos',pid); let saldo=0;
  const movs=DB.movimentos.filter(m=>m.produtoId===pid).sort(movOrd).map(m=>{ saldo+=movSinal(m)*m.qtd; return Object.assign({saldo},m); }).reverse();
  Modal.open({title:'Movimentações — '+p.nome, size:'wide', body:`<div class="form-grid cols-3">${[['Saldo',fmtNum(saldoDe(pid))],['Reservado',fmtNum(reservadoDe(pid))],['Custo médio',fmtCurrency(custoMedioDe(p))]].map(([k,v])=>`<div class="ro-field"><span class="k">${k}</span><span class="v">${v}</span></div>`).join('')}</div><div style="margin-top:12px;">`+
    tableHTML([{label:'Data',get:m=>fmtDateBR(m.data)},{label:'Tipo',get:m=>TIPOS_MOV[m.tipo].l},{label:'Qtd',r:1,html:m=>`<span style="color:${movSinal(m)>0?'#0f8a55':'#d5291f'};font-weight:700;">${movSinal(m)>0?'+':'−'}${m.qtd}</span>`},{label:'Custo unit.',r:1,get:m=>m.custoUnit?fmtCurrency(m.custoUnit):'—'},{label:'Saldo',r:1,get:m=>m.saldo},{label:'Referência',get:m=>m.obs||''}], movs, {empty:'Sem movimentações.'})+`</div>`,
    footer:[{label:'Fechar', onClick:()=>Modal.close()}]});
}
function abrirAjuste(pid){
  const p=byId('produtos',pid);
  const fields=[{key:'contado',label:'Quantidade contada',type:'number',req:true},{key:'data',label:'Data',type:'date',req:true},{key:'obs',label:'Motivo',span:true,placeholder:'Inventário mensal, item achado, erro de lançamento…'}];
  Modal.open({title:'Ajuste de inventário — '+p.nome, body:`<p class="cell-muted" style="margin-top:0;">Saldo no sistema: <b>${saldoDe(pid)}</b>. Informe o que foi contado; a diferença vira um ajuste.</p>`+formHTML(fields,{contado:saldoDe(pid),data:todayISO()}),
    footer:[{label:'Cancelar',onClick:()=>Modal.close()},{label:'Ajustar',primary:true,onClick:()=>{
      const o=readForm(fields); if(!validateReq(fields,o)) return;
      const dif=o.contado-saldoDe(pid); if(!dif){ Modal.close(); showToast('Sem diferença'); return; }
      addMov({data:o.data, produtoId:pid, tipo:dif>0?'ajuste_mais':'ajuste_menos', qtd:Math.abs(dif), custoUnit:custoMedioDe(p), refTipo:'manual', obs:o.obs||'Ajuste de inventário'});
      save('movimentos'); Modal.close(); refresh(); showToast('Estoque ajustado em '+(dif>0?'+':'')+dif);
    }}]});
  bindForm(fields);
}
function renderEstoque(el){
  const s=state.search.toLowerCase();
  const base=DB.produtos.filter(p=>p.ativo!==false && (!estUI.categoria||p.categoria===estUI.categoria) && (!estUI.fornecedor||p.fornecedorId===estUI.fornecedor) && (!s||`${p.nome} ${p.sku} ${p.ean} ${p.localizacao}`.toLowerCase().includes(s)));
  const st=p=>statusEstoque(p).k;
  const tabs=[{key:'todos',label:'Todos'},{key:'com',label:'Com estoque'},{key:'baixo',label:'Abaixo do mínimo'},{key:'sem',label:'Sem estoque'},{key:'acima',label:'Acima do máximo'},{key:'parado',label:'Parados'},{key:'reservado',label:'Com reserva'}];
  const filt=t=>t==='todos'?base:t==='com'?base.filter(p=>saldoDe(p.id)>0):t==='reservado'?base.filter(p=>reservadoDe(p.id)>0):base.filter(p=>st(p)===t);
  tabs.forEach(t=>t.count=filt(t.key).length);
  const lista=filt(estUI.tab).sort((a,b)=>a.nome.localeCompare(b.nome));
  const ev=estoqueValores({categoria:estUI.categoria, fornecedor:estUI.fornecedor});
  el.innerHTML=pageHead('Gestão de Estoque','Saldo, reservas, custo médio e situação de cada produto.')+
    kpiCards([
      {title:'Unidades em estoque', qty:fmtNum(ev.un), value:`${ev.comEstoque} produto(s) com saldo`, cls:'kpi-neutral', tab:'com'},
      {title:'Disponível / reservado', qty:`${fmtNum(ev.disp)} / ${fmtNum(ev.res)}`, value:'unidades', cls:'kpi-blue', tab:'reservado'},
      {title:'Valor a custo', qty:fmtCurrency(ev.custo), value:'custo médio ponderado', cls:'kpi-neutral'},
      {title:'Valor potencial de venda', qty:fmtCurrency(ev.venda), value:`margem bruta potencial ${fmtPct(ev.venda?(ev.venda-ev.custo)/ev.venda:null)}`, cls:'kpi-green'},
      {title:'Abaixo do mínimo', qty:fmtNum(filt('baixo').length), value:`${filt('sem').length} sem estoque`, cls:'kpi-amber', tab:'baixo'},
      {title:'Estoque parado', qty:fmtNum(filt('parado').length), value:`sem venda há +${DB.config.diasParado} dias`, cls:'kpi-red', tab:'parado'},
    ])+
    `<div class="panel">`+tabsRow(tabs, estUI.tab, `<button class="btn" id="eExport">Exportar posição</button><button class="btn btn-dark" id="eMov">+ Movimentação</button>`)+
    `<div class="filters-row">${filterSelect('feCat','Categoria',DB.config.categorias.map(c=>c.nome),estUI.categoria)}${filterSelect('feForn','Fornecedor',DB.fornecedores.map(f=>({value:f.id,label:f.nome})),estUI.fornecedor)}<span class="clear-filters" id="feClear">Limpar filtros</span></div>`+
    tableHTML([
      {label:'Produto', html:p=>prodCell(p)},{label:'Local', get:p=>p.localizacao||'—'},
      {label:'Saldo', r:1, get:p=>fmtNum(saldoDe(p.id))},{label:'Reserv.', r:1, get:p=>fmtNum(reservadoDe(p.id))},{label:'Disp.', r:1, html:p=>`<b>${fmtNum(disponivelDe(p.id))}</b>`},
      {label:'Mín / máx', r:1, get:p=>`${p.estoqueMin??'—'} / ${p.estoqueMax||'—'}`},
      {label:'Custo médio', r:1, get:p=>fmtCurrency(custoMedioDe(p))},{label:'Valor a custo', r:1, get:p=>fmtCurrency(Math.max(0,saldoDe(p.id))*custoMedioDe(p))},
      {label:'Valor de venda', r:1, get:p=>fmtCurrency(Math.max(0,saldoDe(p.id))*(p.preco||0))},
      {label:'Dias s/ venda', r:1, get:p=>saldoDe(p.id)>0?diasSemVenda(p):'—'},
      {label:'Situação', html:p=>{ const x=statusEstoque(p); return badge(x.l,x.c); }},
      {label:'', w:40, html:()=>KEBAB},
    ], lista, {empty:'Nenhum produto nesta aba.'})+footerRow(lista.length)+`</div>`;
  el.querySelectorAll('.tab-btn').forEach(b=>b.onclick=()=>{ estUI.tab=b.dataset.tab; refresh(); });
  el.querySelectorAll('.kpi-card[data-tab]').forEach(b=>b.onclick=()=>{ estUI.tab=b.dataset.tab; refresh(); });
  el.querySelector('#feCat').onchange=e=>{ estUI.categoria=e.target.value; refresh(); };
  el.querySelector('#feForn').onchange=e=>{ estUI.fornecedor=e.target.value; refresh(); };
  el.querySelector('#feClear').onclick=()=>{ estUI.categoria=''; estUI.fornecedor=''; refresh(); };
  el.querySelector('#eMov').onclick=()=>abrirMovimento();
  el.querySelector('#eExport').onclick=()=>relPosicaoEstoque('xlsx');
  el.querySelectorAll('tbody tr[data-i]').forEach(tr=>{
    const p=lista[+tr.dataset.i];
    tr.ondblclick=()=>abrirKardex(p.id);
    tr.querySelector('.kebab-btn').onclick=e=>{ e.stopPropagation(); showRowMenu(e.currentTarget,[
      {label:'Ver movimentações', onClick:()=>abrirKardex(p.id)},{label:'Ajuste de inventário', onClick:()=>abrirAjuste(p.id)},
      {label:'Entrada avulsa', onClick:()=>abrirMovimento('entrada_avulsa',p.id)},{label:'Registrar perda / avaria', onClick:()=>abrirMovimento('perda',p.id)},
      '-', {label:'Editar produto', onClick:()=>abrirProduto(p.id)}]); };
  });
}

/* ======================= MOVIMENTAÇÕES ======================= */
const movUI={tab:'todas', tipo:''};
function abrirMovimento(tipo, pid){
  const tiposManuais=['entrada_avulsa','perda','uso_interno','ajuste_mais','ajuste_menos'];
  const fields=[
    {key:'tipo',label:'Tipo de movimentação',type:'select',empty:false,options:tiposManuais.map(t=>({value:t,label:TIPOS_MOV[t].l})),req:true},
    {key:'data',label:'Data',type:'date',req:true},
    {key:'produtoId',label:'Produto',type:'select',span:true,options:DB.produtos.filter(p=>p.ativo!==false).sort((a,b)=>a.nome.localeCompare(b.nome)).map(p=>({value:p.id,label:`${p.sku} — ${p.nome} (saldo ${saldoDe(p.id)})`})),req:true},
    {key:'qtd',label:'Quantidade',type:'number',req:true},
    {key:'custoUnit',label:'Custo unitário (entradas)',type:'money',hint:'Para entradas avulsas: entra no custo médio'},
    {key:'pago',label:'Saída de caixa',type:'check',checkLabel:'Esta entrada foi paga com o caixa da loja'},
    {key:'obs',label:'Observação',span:true},
  ];
  Modal.open({title:'Nova movimentação de estoque', size:'wide', body:formHTML(fields,{tipo:tipo||'entrada_avulsa', data:todayISO(), produtoId:pid||'', qtd:1, pago:true}),
    footer:[{label:'Cancelar',onClick:()=>Modal.close()},{label:'Registrar',primary:true,onClick:()=>{
      const o=readForm(fields); if(!validateReq(fields,o)) return;
      if(o.qtd<=0){ showToast('Quantidade deve ser maior que zero'); return; }
      if(TIPOS_MOV[o.tipo].s<0 && disponivelDe(o.produtoId)<o.qtd){ showToast('Saldo disponível insuficiente ('+disponivelDe(o.produtoId)+')'); return; }
      const p=byId('produtos',o.produtoId);
      if(TIPOS_MOV[o.tipo].s<0 || o.tipo==='ajuste_mais') o.custoUnit=custoMedioDe(p);
      if(o.tipo!=='entrada_avulsa') o.pago=false;
      addMov(Object.assign(o,{refTipo:'manual'})); save('movimentos'); Modal.close(); refresh(); showToast('Movimentação registrada');
    }}]});
  bindForm(fields);
}
function renderMovimentacoes(el){
  const s=state.search.toLowerCase();
  const base=DB.movimentos.filter(m=>inPeriodo(m.data)).filter(m=>{ const p=byId('produtos',m.produtoId); return (!movUI.tipo||m.tipo===movUI.tipo) && (!s || `${p?p.nome+' '+p.sku:''} ${m.obs||''}`.toLowerCase().includes(s)); });
  const tabs=[{key:'todas',label:'Todas'},{key:'entrada',label:'Entradas'},{key:'saida',label:'Saídas'},{key:'ajuste',label:'Ajustes'}];
  const filt=t=>t==='todas'?base:base.filter(m=>TIPOS_MOV[m.tipo].g===t);
  tabs.forEach(t=>t.count=filt(t.key).length);
  const lista=filt(movUI.tab).sort((a,b)=>-movOrd(a,b));
  const tot=g=>filt(g).reduce((t,m)=>t+m.qtd,0), val=g=>filt(g).reduce((t,m)=>t+m.qtd*(m.custoUnit||0),0);
  el.innerHTML=pageHead('Movimentações','Todas as entradas, saídas e ajustes de estoque, com custo.')+
    kpiCards([
      {title:'Entradas', qty:fmtNum(tot('entrada')), value:fmtCurrency(val('entrada')), cls:'kpi-green', tab:'entrada'},
      {title:'Saídas', qty:fmtNum(tot('saida')), value:fmtCurrency(val('saida')), cls:'kpi-red', tab:'saida'},
      {title:'Ajustes', qty:fmtNum(filt('ajuste').length), value:'lançamento(s)', cls:'kpi-amber', tab:'ajuste'},
      {title:'Perdas e avarias', qty:fmtNum(base.filter(m=>m.tipo==='perda').reduce((t,m)=>t+m.qtd,0)), value:fmtCurrency(base.filter(m=>m.tipo==='perda').reduce((t,m)=>t+m.qtd*(m.custoUnit||0),0)), cls:'kpi-neutral'},
      {title:'Devoluções', qty:fmtNum(base.filter(m=>m.tipo==='devolucao').reduce((t,m)=>t+m.qtd,0)), value:'unidades retornadas', cls:'kpi-neutral'},
      {title:'Saldo do período', qty:fmtNum(tot('entrada')-tot('saida')+base.filter(m=>m.tipo==='ajuste_mais').reduce((t,m)=>t+m.qtd,0)-base.filter(m=>m.tipo==='ajuste_menos').reduce((t,m)=>t+m.qtd,0)), value:'unidades', cls:'kpi-blue'},
    ])+
    `<div class="panel">`+tabsRow(tabs, movUI.tab, `<button class="btn" id="mExport">Exportar</button><button class="btn btn-dark" id="mNova">+ Nova movimentação</button>`)+
    `<div class="filters-row">${filterSelect('fmTipo','Tipo',Object.entries(TIPOS_MOV).map(([k,v])=>({value:k,label:v.l})),movUI.tipo)}<span class="clear-filters" id="fmClear">Limpar filtros</span></div>`+
    tableHTML([
      {label:'Data', get:m=>fmtDateBR(m.data)},{label:'Produto', html:m=>prodCell(byId('produtos',m.produtoId))},{label:'Tipo', get:m=>TIPOS_MOV[m.tipo].l},
      {label:'Qtd', r:1, html:m=>`<span style="color:${movSinal(m)>0?'#0f8a55':'#d5291f'};font-weight:700;">${movSinal(m)>0?'+':'−'}${m.qtd}</span>`},
      {label:'Custo unit.', r:1, get:m=>m.custoUnit?fmtCurrency(m.custoUnit):'—'},{label:'Valor', r:1, get:m=>fmtCurrency(m.qtd*(m.custoUnit||0))},
      {label:'Origem', get:m=>m.obs||'Manual'},{label:'', w:40, html:m=>m.refTipo==='manual'||m.refTipo==='importacao'?KEBAB:''},
    ], lista, {empty:'Nenhuma movimentação no período.'})+footerRow(lista.length)+`</div>`;
  el.querySelectorAll('.tab-btn').forEach(b=>b.onclick=()=>{ movUI.tab=b.dataset.tab; refresh(); });
  el.querySelectorAll('.kpi-card[data-tab]').forEach(b=>b.onclick=()=>{ movUI.tab=b.dataset.tab; refresh(); });
  el.querySelector('#fmTipo').onchange=e=>{ movUI.tipo=e.target.value; refresh(); };
  el.querySelector('#fmClear').onclick=()=>{ movUI.tipo=''; refresh(); };
  el.querySelector('#mNova').onclick=()=>abrirMovimento();
  el.querySelector('#mExport').onclick=()=>relMovimentacoes();
  el.querySelectorAll('tbody tr[data-i]').forEach(tr=>{ const m=lista[+tr.dataset.i]; const k=tr.querySelector('.kebab-btn'); if(!k) return;
    k.onclick=e=>{ e.stopPropagation(); showRowMenu(e.currentTarget,[{label:'Excluir movimentação', danger:true, onClick:async()=>{
      if(movSinal(m)>0 && saldoDe(m.produtoId)-m.qtd<reservadoDe(m.produtoId)){ showToast('Excluir deixaria o saldo menor que o reservado/vendido'); return; }
      if(await confirmar('Excluir esta movimentação? O saldo e o custo médio serão recalculados.')){ DB.movimentos=DB.movimentos.filter(x=>x.id!==m.id); save('movimentos'); refresh(); } }}]); }; });
}

/* ======================= VENDAS ======================= */
const STATUS_VENDA={reservada:{l:'Reservada (a enviar)',c:'amber'}, concluida:{l:'Concluída',c:'green'}, cancelada:{l:'Cancelada',c:'gray'}, devolvida:{l:'Devolvida',c:'red'}};
const vendUI={tab:'todas', canal:''};
function concluirVenda(v, data){
  for(const it of v.itens){ const disp=saldoDe(it.produtoId)-(reservadoDe(it.produtoId)-(v.status==='reservada'?it.qtd:0)); if(disp<it.qtd){ const p=byId('produtos',it.produtoId); showToast(`Saldo insuficiente de ${p?p.nome:'produto'} (${disp})`); return false; } }
  v.itens.forEach(it=>{ const p=byId('produtos',it.produtoId); it.custoUnit=custoMedioDe(p);
    addMov({data:data||v.data, produtoId:it.produtoId, tipo:'saida_venda', qtd:it.qtd, custoUnit:it.custoUnit, refTipo:'venda', refId:v.id, obs:'Venda '+v.numero}); });
  v.status='concluida'; return true;
}
function abrirVenda(id){
  const v0=id?byId('vendas',id):null;
  if(v0 && v0.status!=='reservada'){ verVenda(v0); return; }
  let itens=v0?JSON.parse(JSON.stringify(v0.itens)):[{produtoId:'',qtd:1,precoUnit:0}];
  const fields=[
    {key:'canal',label:'Canal de venda',type:'select',empty:false,options:canaisAtivos().map(c=>({value:c.id,label:c.nome})),req:true},
    {key:'data',label:'Data da venda',type:'date',req:true},
    {key:'pedidoCanal',label:'Nº do pedido no canal'},
    {key:'cliente',label:'Cliente'},
    {key:'status',label:'Situação',type:'select',empty:false,options:[{value:'concluida',label:'Concluída (enviada / entregue)'},{value:'reservada',label:'Reservada (paga, aguardando envio)'}]},
    {key:'cidade',label:'Cidade / UF do cliente'},
    {type:'sec',label:'Custos da venda (sugeridos pelo canal, pode ajustar)'},
    {key:'comissao',label:'Comissão do canal',type:'money'},{key:'taxaFixa',label:'Tarifa fixa por unidade',type:'money'},
    {key:'freteVendedor',label:'Frete pago pelo vendedor',type:'money'},{key:'embalagem',label:'Embalagem',type:'money'},
    {key:'imposto',label:'Impostos sobre a venda',type:'money'},
    {key:'obs',label:'Observações',type:'textarea',span:true},
  ];
  const v=v0||Object.assign({canal:canaisAtivos()[0]?.id, data:todayISO(), status:'concluida'}, tarifasSugeridas(canaisAtivos()[0]?.id, []));
  const tarifasManuais={};
  const recalc=()=>{ const canal=document.getElementById('ff_canal').value, t=tarifasSugeridas(canal, itens);
    Object.keys(t).forEach(k=>{ if(!tarifasManuais[k]){ const el=document.getElementById('ff_'+k); if(el) el.value=fmtMoneyInput(t[k]); } }); resumo(); };
  const resumo=()=>{ const tmp={itens:itens.map(it=>Object.assign({},it,{custoUnit:custoMedioDe(byId('produtos',it.produtoId)||{})}))};
    ['comissao','taxaFixa','freteVendedor','embalagem','imposto'].forEach(k=>tmp[k]=parseMoney(document.getElementById('ff_'+k).value)||0);
    const r=vendaResumo(tmp);
    document.getElementById('vdSum').innerHTML=`<div class="row"><span>Receita bruta (${r.unid} unid.)</span><b>${fmtCurrency(r.bruta)}</b></div><div class="row"><span>(−) Impostos</span><span>${fmtCurrency(r.imp)}</span></div><div class="row"><span>(−) CMV (custo médio atual)</span><span>${fmtCurrency(r.cmv)}</span></div><div class="row"><span>= Margem bruta</span><span>${fmtCurrency(r.mb)} (${fmtPct(r.liq?r.mb/r.liq:null)})</span></div><div class="row"><span>(−) Comissão, tarifas, frete e embalagem</span><span>${fmtCurrency(r.com+r.fr+r.emb)}</span></div><div class="row b"><span>= Margem de contribuição</span><span style="color:${r.mc<0?'#d5291f':'#0f8a55'}">${fmtCurrency(r.mc)} (${fmtPct(r.bruta?r.mc/r.bruta:null)})</span></div>`; };
  Modal.open({title:v0?'Editar venda '+v0.numero:'Nova venda', size:'xl', body:formHTML(fields,v,3)+`<div class="zc-sec" style="margin:14px 0 6px;">Itens vendidos</div><div id="itWrap"></div><div class="zc-sum" id="vdSum"></div>`,
    footer:[{label:'Cancelar',onClick:()=>Modal.close()},{label:'Salvar venda',primary:true,onClick:()=>{
      const o=readForm(fields); if(!validateReq(fields,o)) return;
      itens=lerItens('venda'); if(!itens.length){ showToast('Inclua ao menos um item'); return; }
      const reservadoProprio=pid=>v0?v0.itens.filter(i=>i.produtoId===pid).reduce((t,i)=>t+i.qtd,0):0;
      const porProd={}; itens.forEach(it=>porProd[it.produtoId]=(porProd[it.produtoId]||0)+it.qtd);
      for(const pid in porProd){ const disp=disponivelDe(pid)+reservadoProprio(pid); if(disp<porProd[pid]){ showToast(`Saldo disponível insuficiente de ${byId('produtos',pid).nome} (${disp})`); return; } }
      const venda=v0||{id:uid('vd'), numero:nextNumero('vendas','V-')};
      const statusAlvo=o.status; Object.assign(venda,o,{itens, status:'reservada'});
      if(!v0) DB.vendas.push(venda);
      rebuild();
      if(statusAlvo==='concluida' && !concluirVenda(venda)){ return; }
      saveAll(); Modal.close(); refresh(); showToast(statusAlvo==='concluida'?'Venda registrada e baixada do estoque':'Venda reservada');
    }}]});
  bindForm(fields);
  ['comissao','taxaFixa','freteVendedor','embalagem','imposto'].forEach(k=>document.getElementById('ff_'+k).addEventListener('input',()=>{ tarifasManuais[k]=true; resumo(); }));
  document.getElementById('ff_canal').addEventListener('change',()=>{ Object.keys(tarifasManuais).forEach(k=>delete tarifasManuais[k]); recalc(); });
  if(v0) ['comissao','taxaFixa','freteVendedor','embalagem','imposto'].forEach(k=>tarifasManuais[k]=true);
  bindItens('venda', recalc, ()=>itens, x=>itens=x);
}
function verVenda(v){
  const r=vendaResumo(v);
  Modal.open({title:'Venda '+v.numero, size:'wide', body:`<div class="form-grid cols-3">${[['Canal',canalNome(v.canal)],['Data',fmtDateBR(v.data)],['Situação',STATUS_VENDA[v.status].l],['Pedido no canal',v.pedidoCanal||'—'],['Cliente',v.cliente||'—'],['Cidade',v.cidade||'—']].map(([k,x])=>`<div class="ro-field"><span class="k">${k}</span><span class="v">${esc(x)}</span></div>`).join('')}</div><div style="margin-top:12px;">`+
    tableHTML([{label:'Produto',html:it=>prodCell(byId('produtos',it.produtoId))},{label:'Qtd',r:1,get:it=>it.qtd},{label:'Preço',r:1,get:it=>fmtCurrency(it.precoUnit)},{label:'Custo',r:1,get:it=>fmtCurrency(it.custoUnit||0)},{label:'Total',r:1,get:it=>fmtCurrency(it.qtd*it.precoUnit)}], v.itens)+
    `</div><div class="zc-sum"><div class="row"><span>Receita bruta</span><b>${fmtCurrency(r.bruta)}</b></div><div class="row"><span>(−) Impostos</span><span>${fmtCurrency(r.imp)}</span></div><div class="row"><span>(−) CMV</span><span>${fmtCurrency(r.cmv)}</span></div><div class="row"><span>= Margem bruta</span><span>${fmtCurrency(r.mb)}</span></div><div class="row"><span>(−) Comissão e tarifas</span><span>${fmtCurrency(r.com)}</span></div><div class="row"><span>(−) Frete e embalagem</span><span>${fmtCurrency(r.fr+r.emb)}</span></div><div class="row b"><span>= Margem de contribuição</span><span>${fmtCurrency(r.mc)} (${fmtPct(r.bruta?r.mc/r.bruta:null)})</span></div></div>`,
    footer:[{label:'Fechar',onClick:()=>Modal.close()}]});
}
function renderVendas(el){
  const s=state.search.toLowerCase();
  const base=DB.vendas.filter(v=>(inPeriodo(v.data)||v.status==='reservada') && (!vendUI.canal||v.canal===vendUI.canal) && (!s||`${v.numero} ${v.pedidoCanal||''} ${v.cliente||''} ${v.itens.map(i=>(byId('produtos',i.produtoId)||{}).nome).join(' ')}`.toLowerCase().includes(s)));
  const tabs=[{key:'todas',label:'Todas'},{key:'reservada',label:'Reservadas'},{key:'concluida',label:'Concluídas'},{key:'cancelada',label:'Canceladas'},{key:'devolvida',label:'Devolvidas'}];
  const filt=t=>t==='todas'?base:base.filter(v=>v.status===t); tabs.forEach(t=>t.count=filt(t.key).length);
  const lista=filt(vendUI.tab).sort((a,b)=>b.data.localeCompare(a.data)||b.numero.localeCompare(a.numero));
  const tot=somar(linhasVendidas({canal:vendUI.canal}));
  el.innerHTML=pageHead('Gestão de Vendas','Pedidos do Mercado Livre e demais canais, com custo e margem de cada venda.')+
    kpiCards([
      {title:'Receita bruta', qty:fmtCurrency(tot.bruta), value:`${tot.nPed} pedido(s) concluído(s)`, cls:'kpi-neutral', tab:'concluida'},
      {title:'Ticket médio', qty:fmtCurrency(tot.nPed?tot.bruta/tot.nPed:0), value:`${fmtNum(tot.unid)} unidade(s)`, cls:'kpi-blue'},
      {title:'Margem bruta', qty:fmtCurrency(tot.mb), value:fmtPct(tot.mbPct), cls:'kpi-green'},
      {title:'Margem de contribuição', qty:fmtCurrency(tot.mc), value:fmtPct(tot.mcPct), cls:tot.mc<0?'kpi-red':'kpi-green'},
      {title:'Reservadas a enviar', qty:fmtNum(DB.vendas.filter(v=>v.status==='reservada').length), value:fmtCurrency(DB.vendas.filter(v=>v.status==='reservada').reduce((t,v)=>t+vendaBruta(v),0)), cls:'kpi-amber', tab:'reservada'},
      {title:'Devoluções / cancelamentos', qty:fmtNum(filt('devolvida').length+filt('cancelada').length), value:'no período', cls:'kpi-red', tab:'devolvida'},
    ])+
    `<div class="panel">`+tabsRow(tabs, vendUI.tab, `<button class="btn" id="vExport">Exportar</button><button class="btn btn-dark" id="vNova">+ Nova venda</button>`)+
    `<div class="filters-row">${filterSelect('fvCanal','Canal',DB.config.canais.map(c=>({value:c.id,label:c.nome})),vendUI.canal)}<span class="clear-filters" id="fvClear">Limpar filtros</span></div>`+
    tableHTML([
      {label:'Nº', get:v=>v.numero},{label:'Data', get:v=>fmtDateBR(v.data)},{label:'Canal', html:v=>`${esc(canalNome(v.canal))}<div class="cell-muted" style="font-size:11px;">${esc(v.pedidoCanal||'')}</div>`},
      {label:'Itens', html:v=>esc(v.itens.map(it=>{ const p=byId('produtos',it.produtoId); return (p?p.nome:'?')+(it.qtd>1?' ×'+it.qtd:''); }).join(', ')).slice(0,120)},
      {label:'Cliente', get:v=>v.cliente||'—'},
      {label:'Receita', r:1, get:v=>fmtCurrency(vendaBruta(v))},
      {label:'Custos da venda', r:1, get:v=>{ const r=vendaResumo(v); return fmtCurrency(r.imp+r.com+r.fr+r.emb); }},
      {label:'Contribuição', r:1, html:v=>{ if(v.status!=='concluida') return '<span class="cell-muted">—</span>'; const r=vendaResumo(v); return `<span style="color:${r.mc<0?'#d5291f':'inherit'}">${fmtCurrency(r.mc)}</span><div class="cell-muted" style="font-size:11px;">${fmtPct(r.bruta?r.mc/r.bruta:null)}</div>`; }},
      {label:'Situação', html:v=>badge(STATUS_VENDA[v.status].l, STATUS_VENDA[v.status].c)},
      {label:'', w:40, html:()=>KEBAB},
    ], lista, {empty:'Nenhuma venda no período.'})+footerRow(lista.length)+`</div>`;
  el.querySelectorAll('.tab-btn').forEach(b=>b.onclick=()=>{ vendUI.tab=b.dataset.tab; refresh(); });
  el.querySelectorAll('.kpi-card[data-tab]').forEach(b=>b.onclick=()=>{ vendUI.tab=b.dataset.tab; refresh(); });
  el.querySelector('#fvCanal').onchange=e=>{ vendUI.canal=e.target.value; refresh(); };
  el.querySelector('#fvClear').onclick=()=>{ vendUI.canal=''; refresh(); };
  el.querySelector('#vNova').onclick=()=>abrirVenda();
  el.querySelector('#vExport').onclick=()=>relVendas('xlsx');
  el.querySelectorAll('tbody tr[data-i]').forEach(tr=>{
    const v=lista[+tr.dataset.i]; tr.ondblclick=()=>abrirVenda(v.id);
    tr.querySelector('.kebab-btn').onclick=e=>{ e.stopPropagation(); const it=[];
      if(v.status==='reservada'){ it.push({label:'Editar', onClick:()=>abrirVenda(v.id)}); it.push({label:'Concluir (enviar)', onClick:()=>{ rebuild(); if(concluirVenda(v, todayISO()>v.data?todayISO():v.data)){ saveAll(); refresh(); showToast('Venda concluída'); } }}); it.push('-'); it.push({label:'Cancelar venda', danger:true, onClick:async()=>{ if(await confirmar('Cancelar a venda '+v.numero+'? A reserva é liberada.')){ v.status='cancelada'; save('vendas'); refresh(); } }}); }
      else { it.push({label:'Ver detalhes', onClick:()=>verVenda(v)}); }
      if(v.status==='concluida'){
        it.push({label:'Registrar devolução', onClick:async()=>{ if(!await confirmar('Registrar a devolução da venda '+v.numero+'? Os itens voltam ao estoque e a venda sai da receita.')) return;
          v.itens.forEach(i=>addMov({data:todayISO(), produtoId:i.produtoId, tipo:'devolucao', qtd:i.qtd, custoUnit:i.custoUnit, refTipo:'venda', refId:v.id, obs:'Devolução '+v.numero})); v.status='devolvida'; saveAll(); refresh(); showToast('Devolução registrada'); }});
        it.push({label:'Cancelar e estornar', danger:true, onClick:async()=>{ if(!await confirmar('Cancelar a venda '+v.numero+'? A baixa de estoque é desfeita.')) return; DB.movimentos=DB.movimentos.filter(m=>!(m.refTipo==='venda'&&m.refId===v.id)); v.status='cancelada'; saveAll(); refresh(); }});
      }
      if(v.status==='cancelada') it.push({label:'Excluir', danger:true, onClick:async()=>{ if(await confirmar('Excluir a venda '+v.numero+'?')){ DB.vendas=DB.vendas.filter(x=>x.id!==v.id); save('vendas'); refresh(); } }});
      showRowMenu(e.currentTarget, it); };
  });
}
