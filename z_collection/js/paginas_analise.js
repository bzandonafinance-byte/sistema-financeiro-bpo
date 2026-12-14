/* =====================================================================
   paginas_analise.js — Dashboard Executivo, Precificação,
   Pesquisa da Concorrência e Rentabilidade
   ===================================================================== */
'use strict';

const charts = {};
function destroyCharts(){ Object.keys(charts).forEach(k=>{ try{ charts[k].destroy(); }catch(e){} delete charts[k]; }); }
const CHART_PALETTE = ['#14161d','#374151','#6b7280','#9ca3af','#cbd0d8','#e5e7eb','#4b5563','#d1d5db']; // mesma paleta do financeiro
function chartDefaults(){ Chart.defaults.font.family='-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif'; Chart.defaults.font.size=11; Chart.defaults.color='#6b7280'; }

/* ======================= DASHBOARD EXECUTIVO ======================= */
const dashUI={categoria:'', fornecedor:'', produto:'', canal:''};
function renderDashboard(el){
  const f=dashUI;
  if(!DB.produtos.length && !DB.vendas.length){
    el.innerHTML=pageHead('Dashboard Executivo','Visão geral do capital, do estoque e da rentabilidade da Z Collection.')+
      `<div class="panel"><div class="empty-state"><b style="color:var(--text-primary);font-size:14px;">Nenhum dado cadastrado ainda.</b><br>Comece cadastrando fornecedores e produtos, ou carregue um exemplo para conhecer o sistema.<div class="zc-empty-actions"><button class="btn" id="dEx">Carregar dados de exemplo</button><button class="btn btn-dark" id="dProd">Cadastrar primeiro produto</button></div></div></div>`;
    el.querySelector('#dEx').onclick=carregarExemplo; el.querySelector('#dProd').onclick=()=>navigateTo('produtos');
    return;
  }
  const linhas=linhasVendidas(f), T=somar(linhas), cap=capital(), ev=estoqueValores(f);
  const dias=periodoDias(), vendaDia=T.unid/dias;
  const giro = ev.custo ? T.cmv/ev.custo : null;
  const cobertura = vendaDia>0 ? ev.un/vendaDia : null;
  const porProd=agrupar(linhas, l=>l.p.id, l=>l.p);
  const ativos=DB.produtos.filter(p=>p.ativo!==false && (!f.categoria||p.categoria===f.categoria) && (!f.fornecedor||p.fornecedorId===f.fornecedor) && (!f.produto||p.id===f.produto));
  const canalPadrao=canalById(f.canal)||canaisAtivos()[0];
  const baixaMargem=ativos.filter(p=>p.preco).map(p=>({p, x:contribUnit(p.preco, custoMedioDe(p), canalPadrao)})).filter(o=>o.x.mcPct<DB.config.margemMinima).sort((a,b)=>a.x.mcPct-b.x.mcPct);
  const parados=ativos.filter(p=>saldoDe(p.id)>0 && diasSemVenda(p)>DB.config.diasParado).sort((a,b)=>diasSemVenda(b)-diasSemVenda(a));
  const porCat=agrupar(linhas, l=>l.p.categoria, l=>l.p.categoria).sort((a,b)=>b.bruta-a.bruta);

  const k=[
    {icon:'wallet', title:'Capital disponível', value:fmtCurrency(cap.disponivel), sub:`caixa ${fmtCurrency(cap.caixa)}`, subCls:cap.disponivel<0?'down':'', help:'Capital inicial + aportes + vendas líquidas − compras − despesas − pedidos em aberto'},
    {icon:'box', title:'Investido em estoque', value:fmtCurrency(ev.custo), sub:`${fmtNum(ev.un)} unid. a custo médio`},
    {icon:'cart', title:'Comprometido com compras', value:fmtCurrency(cap.comprometido), sub:`${DB.compras.filter(c=>c.status==='pedido').length} pedido(s) a receber`},
    {icon:'tag', title:'Produtos cadastrados', value:fmtNum(ativos.length), sub:`${ev.comEstoque} com saldo`},
    {icon:'box', title:'Unidades em estoque', value:fmtNum(ev.un), sub:`${fmtNum(ev.disp)} disponíveis · ${fmtNum(ev.res)} reservadas`},
    {icon:'dollar-sign', title:'Valor potencial de venda', value:fmtCurrency(ev.venda), sub:`markup ${ev.custo?fmtNum(ev.venda/ev.custo,2)+'x':'—'}`},
    {icon:'trending-up', title:'Receita bruta', value:fmtCurrency(T.bruta), sub:`${T.nPed} pedido(s) · ${fmtNum(T.unid)} unid.`},
    {icon:'trending-up', title:'Receita líquida', value:fmtCurrency(T.liq), sub:`impostos ${fmtCurrency(T.imp)}`},
    {icon:'list', title:'CMV', value:fmtCurrency(T.cmv), sub:`${fmtPct(T.liq?T.cmv/T.liq:null)} da receita líquida`},
    {icon:'percent', title:'Margem bruta', value:fmtCurrency(T.mb), sub:fmtPct(T.mbPct), subCls:T.mb<0?'down':'up'},
    {icon:'percent', title:'Margem de contribuição', value:fmtCurrency(T.mc), sub:`${fmtPct(T.mcPct)} · meta ${fmtPct(DB.config.margemAlvo,0)}`, subCls:T.mcPct!=null&&T.mcPct<DB.config.margemAlvo?'down':'up'},
    {icon:'cart', title:'Ticket médio', value:fmtCurrency(T.nPed?T.bruta/T.nPed:0), sub:'por pedido'},
    {icon:'refresh', title:'Giro de estoque', value:giro==null?'—':fmtNum(giro,2)+'x', sub:`no período · ${giro?fmtNum(giro*365/dias,1)+'x ao ano':'sem vendas'}`, help:'CMV do período ÷ estoque atual a custo'},
    {icon:'clock', title:'Cobertura de estoque', value:cobertura==null?'—':fmtNum(cobertura)+' dias', sub:`venda média ${fmtNum(vendaDia,1)} unid./dia`, help:'Unidades em estoque ÷ média diária de unidades vendidas no período'},
  ];
  const lst=(arr, fn, empty)=> arr.length ? arr.map(fn).join('') : `<div class="empty-inline" style="padding:18px 14px;color:var(--text-tertiary);font-size:12px;">${empty}</div>`;
  const row=(t,s,v,vs)=>`<div class="list-row"><div class="lr-main"><div class="lr-title">${t}</div><div class="lr-sub">${s}</div></div><div class="lr-side"><div class="lr-value">${v}</div>${vs?`<div class="lr-sub">${vs}</div>`:''}</div></div>`;

  el.innerHTML=`<div class="vg-header"><div><div class="vg-company-name">${esc(DB.config.empresa)}</div><div class="vg-company-meta">Dashboard executivo · ${esc(periodoLabel())} · capital inicial ${fmtCurrency(DB.config.capitalInicial)}</div></div></div>`+
    `<div class="panel" style="margin-bottom:14px;"><div class="filters-row" style="border-bottom:none;">${filterSelect('dCat','Categoria',DB.config.categorias.map(c=>c.nome),f.categoria)}${filterSelect('dForn','Fornecedor',DB.fornecedores.map(x=>({value:x.id,label:x.nome})),f.fornecedor)}${filterSelect('dProdF','Produto',DB.produtos.filter(p=>!f.categoria||p.categoria===f.categoria).sort((a,b)=>a.nome.localeCompare(b.nome)).map(p=>({value:p.id,label:p.nome})),f.produto)}${filterSelect('dCanal','Canal de vendas',DB.config.canais.map(c=>({value:c.id,label:c.nome})),f.canal)}<span class="clear-filters" id="dClear">Limpar filtros</span></div></div>`+
    vgKpis(k)+
    `<div class="vg-row-2col"><div class="panel"><div class="subpanel-header"><div class="subpanel-title">Receita e margem de contribuição por mês</div><span style="font-size:11px;color:var(--text-tertiary);">vendas concluídas</span></div><div class="chart-body tall"><canvas id="chMes"></canvas></div></div>`+
    `<div class="panel"><div class="subpanel-header"><div class="subpanel-title">Resultado por categoria</div></div>`+
      tableHTML([{key:'c',label:'Categoria',get:g=>g.label},{key:'u',label:'Unid.',r:1,get:g=>fmtNum(g.unid)},{key:'b',label:'Receita',r:1,get:g=>fmtCurrency(g.bruta)},{key:'m',label:'Contribuição',r:1,get:g=>fmtCurrency(g.mc)},{key:'p',label:'MC %',r:1,get:g=>fmtPct(g.mcPct)}], porCat, {empty:'Sem vendas no período.', total: porCat.length?{c:'Total',u:fmtNum(T.unid),b:fmtCurrency(T.bruta),m:fmtCurrency(T.mc),p:fmtPct(T.mcPct)}:null})+
      `<div class="chart-body" style="height:170px;"><canvas id="chCat"></canvas></div></div></div>`+
    `<div class="vg-row-3col">`+
      `<div class="panel"><div class="subpanel-header"><div class="subpanel-title">Mais vendidos</div><span class="subpanel-link" data-go="rentabilidade">Ver todos</span></div>${lst([...porProd].sort((a,b)=>b.unid-a.unid).slice(0,6), g=>row(esc(g.label.nome), esc(g.label.sku), fmtNum(g.unid)+' unid.', fmtCurrency(g.bruta)), 'Sem vendas no período.')}</div>`+
      `<div class="panel"><div class="subpanel-header"><div class="subpanel-title">Mais rentáveis</div><span class="subpanel-link" data-go="rentabilidade">Ver todos</span></div>${lst([...porProd].sort((a,b)=>b.mc-a.mc).slice(0,6), g=>row(esc(g.label.nome), 'MC '+fmtPct(g.mcPct), fmtCurrency(g.mc), fmtNum(g.unid)+' unid.'), 'Sem vendas no período.')}</div>`+
      `<div class="panel"><div class="subpanel-header"><div class="subpanel-title">Baixa margem (abaixo de ${fmtPct(DB.config.margemMinima,0)})</div><span class="subpanel-link" data-go="precificacao">Precificar</span></div>${lst(baixaMargem.slice(0,6), o=>row(esc(o.p.nome), `preço ${fmtCurrency(o.p.preco)} · custo ${fmtCurrency(custoMedioDe(o.p))}`, `<span style="color:#d5291f">${fmtPct(o.x.mcPct)}</span>`, 'no '+esc(canalPadrao?canalPadrao.nome:'')), 'Nenhum produto com margem baixa.')}</div>`+
      `<div class="panel"><div class="subpanel-header"><div class="subpanel-title">Estoque parado (+${DB.config.diasParado} dias)</div><span class="subpanel-link" data-go="estoque">Ver estoque</span></div>${lst(parados.slice(0,6), p=>row(esc(p.nome), `${saldoDe(p.id)} unid. · ${fmtCurrency(saldoDe(p.id)*custoMedioDe(p))} a custo`, diasSemVenda(p)+' dias', 'sem venda'), 'Nenhum produto parado.')}</div>`+
    `</div>`;

  ['dCat','dForn','dProdF','dCanal'].forEach((id,i)=>el.querySelector('#'+id).onchange=e=>{ dashUI[['categoria','fornecedor','produto','canal'][i]]=e.target.value; if(i===0) dashUI.produto=''; refresh(); });
  el.querySelector('#dClear').onclick=()=>{ Object.assign(dashUI,{categoria:'',fornecedor:'',produto:'',canal:''}); refresh(); };
  el.querySelectorAll('[data-go]').forEach(a=>a.onclick=()=>navigateTo(a.dataset.go));

  // gráficos (mesmo estilo do financeiro: barras escuras/cinza + linha azul)
  chartDefaults();
  const meses={}; linhas.forEach(l=>{ const m=l.data.slice(0,7); meses[m]=meses[m]||{b:0,mc:0}; meses[m].b+=l.bruta; meses[m].mc+=l.mc; });
  const ks=Object.keys(meses).sort();
  charts.mes=new Chart(el.querySelector('#chMes'),{ data:{ labels:ks.map(mesLabel), datasets:[
    {type:'bar', label:'Receita bruta', data:ks.map(m=>round2(meses[m].b)), backgroundColor:'#14161d', borderRadius:2, maxBarThickness:28, order:2},
    {type:'bar', label:'Margem de contribuição', data:ks.map(m=>round2(meses[m].mc)), backgroundColor:'#c5c9d1', borderRadius:2, maxBarThickness:28, order:2},
    {type:'line', label:'MC %', data:ks.map(m=>meses[m].b?round2(meses[m].mc/meses[m].b*100):null), borderColor:'#3454d1', backgroundColor:'rgba(52,84,209,0.08)', tension:0.3, pointRadius:3, borderWidth:2, yAxisID:'y1', order:1},
  ]}, options:{ responsive:true, maintainAspectRatio:false, plugins:{legend:{position:'bottom',labels:{boxWidth:10}}, tooltip:{callbacks:{label:c=>c.dataset.yAxisID==='y1'?` MC: ${fmtNum(c.raw,1)}%`:` ${c.dataset.label}: ${fmtCurrency(c.raw)}`}}},
    scales:{ y:{grid:{color:'#f0f1f3'}, ticks:{callback:v=>fmtCurrencyCompact(v)}}, y1:{position:'right', grid:{display:false}, ticks:{callback:v=>v+'%'}}, x:{grid:{display:false}} } } });
  charts.cat=new Chart(el.querySelector('#chCat'),{ type:'bar', data:{ labels:porCat.map(g=>g.label), datasets:[{label:'Contribuição', data:porCat.map(g=>round2(g.mc)), backgroundColor:CHART_PALETTE, borderRadius:2, maxBarThickness:22}] },
    options:{ indexAxis:'y', responsive:true, maintainAspectRatio:false, plugins:{legend:{display:false}, tooltip:{callbacks:{label:c=>' '+fmtCurrency(c.raw)}}}, scales:{x:{grid:{color:'#f0f1f3'}, ticks:{callback:v=>fmtCurrencyCompact(v)}}, y:{grid:{display:false}}} } });
}

/* ======================= PRECIFICAÇÃO ======================= */
const precUI={canal:'', margem:null, categoria:'', tab:'todos'};
function renderPrecificacao(el){
  const canal=canalById(precUI.canal)||canaisAtivos()[0]; precUI.canal=canal?canal.id:'';
  const m = precUI.margem==null ? DB.config.margemAlvo : precUI.margem;
  const s=state.search.toLowerCase();
  const base=DB.produtos.filter(p=>p.ativo!==false && (!precUI.categoria||p.categoria===precUI.categoria) && (!s||`${p.nome} ${p.sku}`.toLowerCase().includes(s))).map(p=>{
    const custo=custoMedioDe(p), atual=p.preco?contribUnit(p.preco,custo,canal):null;
    const sug=precoComercial(precoParaMargem(custo,canal,m)), min=precoParaMargem(custo,canal,0), conc=concorrenciaDe(p.id);
    let pos=null; if(conc && p.preco){ const d=(p.preco-conc.med)/conc.med; pos = d<-0.05?{l:'Abaixo do mercado',c:'blue'}: d>0.05?{l:'Acima do mercado',c:'amber'}:{l:'Na média',c:'green'}; }
    const st = !p.preco ? {k:'sem',l:'Sem preço',c:'red'} : atual.mcPct<0 ? {k:'prejuizo',l:'Prejuízo',c:'red'} : atual.mcPct<DB.config.margemMinima ? {k:'baixa',l:'Margem baixa',c:'amber'} : atual.mcPct<m ? {k:'abaixo',l:'Abaixo da meta',c:'gray'} : {k:'ok',l:'Na meta',c:'green'};
    return {p, custo, atual, sug, min, conc, pos, st};
  });
  const tabs=[{key:'todos',label:'Todos'},{key:'sem',label:'Sem preço'},{key:'prejuizo',label:'Prejuízo'},{key:'baixa',label:'Margem baixa'},{key:'abaixo',label:'Abaixo da meta'},{key:'ok',label:'Na meta'}];
  tabs.forEach(t=>t.count=t.key==='todos'?base.length:base.filter(r=>r.st.k===t.key).length);
  const lista=(precUI.tab==='todos'?base:base.filter(r=>r.st.k===precUI.tab)).sort((a,b)=>a.p.nome.localeCompare(b.p.nome));
  el.innerHTML=pageHead('Precificação','Preço sugerido pela margem de contribuição desejada, com as tarifas reais de cada canal.')+
    `<div class="row-62-38"><div class="panel"><div class="subpanel-header"><div class="subpanel-title">Parâmetros do cálculo</div><span class="subpanel-link" data-go="configuracoes">Editar tarifas dos canais</span></div><div class="subpanel-body padded"><div class="form-grid cols-3">
      <div class="form-field"><label>Canal de venda</label><select id="prCanal">${canaisAtivos().map(c=>`<option value="${c.id}" ${c.id===precUI.canal?'selected':''}>${esc(c.nome)}</option>`).join('')}</select></div>
      <div class="form-field"><label>Margem de contribuição desejada (%)</label><input id="prMargem" value="${String(round2(m*100)).replace('.',',')}"></div>
      <div class="form-field"><label>Categoria</label><select id="prCat"><option value="">Todas</option>${DB.config.categorias.map(c=>`<option ${c.nome===precUI.categoria?'selected':''}>${esc(c.nome)}</option>`).join('')}</select></div>
    </div><p class="cell-muted" style="font-size:11.5px;margin:10px 0 0;">${esc(canal?canal.nome:'')}: comissão ${fmtPct(canal?canal.comissaoPct:0)}${canal&&canal.taxaFixa?`, tarifa fixa ${fmtCurrency(canal.taxaFixa)}${canal.limiteTaxaFixa?' abaixo de '+fmtCurrency(canal.limiteTaxaFixa):''}`:''}${canal&&canal.fretePadrao?`, frete do vendedor ${fmtCurrency(canal.fretePadrao)}${canal.limiteTaxaFixa?' a partir de '+fmtCurrency(canal.limiteTaxaFixa):''}`:''}, embalagem ${fmtCurrency(DB.config.embalagemPadrao)}, impostos ${fmtPct(DB.config.impostoPct)}. Preço sugerido arredondado para ,90.</p></div></div>`+
    `<div class="panel"><div class="subpanel-header"><div class="subpanel-title">Simulador rápido</div></div><div class="subpanel-body padded"><div class="form-grid"><div class="form-field"><label>Custo do produto</label><input id="smCusto" data-money="1" placeholder="R$ 0,00"></div><div class="form-field"><label>Preço de venda</label><input id="smPreco" data-money="1" placeholder="R$ 0,00"></div></div><div class="zc-sum" id="smOut" style="margin-top:10px;"><div class="row"><span class="cell-muted">Informe o custo para ver o preço sugerido.</span></div></div></div></div></div>`+
    `<div class="panel">`+tabsRow(tabs, precUI.tab, `<button class="btn" id="prAplicarTodos">Aplicar sugerido aos sem preço</button>`)+
    tableHTML([
      {label:'Produto', html:r=>prodCell(r.p)},
      {label:'Custo médio', r:1, get:r=>fmtCurrency(r.custo)},
      {label:'Preço mínimo', r:1, get:r=>r.min?fmtCurrency(r.min):'—'},
      {label:'Preço sugerido', r:1, html:r=>r.sug?`<b>${fmtCurrency(r.sug)}</b>`:'—'},
      {label:'Preço atual', r:1, html:r=>`<input class="zc-inline-money pr-in" data-id="${r.p.id}" value="${r.p.preco?fmtMoneyInput(r.p.preco):''}" placeholder="R$ 0,00">`},
      {label:'Contribuição', r:1, html:r=>r.atual?`<span style="color:${r.atual.mc<0?'#d5291f':'inherit'}">${fmtCurrency(r.atual.mc)}</span><div class="cell-muted" style="font-size:11px;">${fmtPct(r.atual.mcPct)}</div>`:'—'},
      {label:'Concorrência (méd.)', r:1, html:r=>r.conc?`${fmtCurrency(r.conc.med)}<div class="cell-muted" style="font-size:11px;">${fmtCurrency(r.conc.min)} a ${fmtCurrency(r.conc.max)}</div>`:'<span class="cell-muted">sem pesquisa</span>'},
      {label:'Posição', html:r=>r.pos?badge(r.pos.l,r.pos.c):''},
      {label:'Situação', html:r=>badge(r.st.l,r.st.c)},
      {label:'', html:r=>r.sug&&r.sug!==r.p.preco?`<span class="subpanel-link pr-apl" data-id="${r.p.id}" data-v="${r.sug}">Aplicar</span>`:''},
    ], lista, {empty:'Nenhum produto.'})+footerRow(lista.length,'<span class="page-info">Preço mínimo = contribuição zero. Edite o preço atual e tecle Enter para salvar.</span>')+`</div>`;

  el.querySelectorAll('[data-go]').forEach(a=>a.onclick=()=>navigateTo(a.dataset.go));
  el.querySelectorAll('.tab-btn').forEach(b=>b.onclick=()=>{ precUI.tab=b.dataset.tab; refresh(); });
  el.querySelector('#prCanal').onchange=e=>{ precUI.canal=e.target.value; refresh(); };
  el.querySelector('#prCat').onchange=e=>{ precUI.categoria=e.target.value; refresh(); };
  el.querySelector('#prMargem').onchange=e=>{ precUI.margem=parsePctInput(e.target.value); refresh(); };
  el.querySelectorAll('.pr-in').forEach(inp=>{ bindMoneyEl(inp); const go=()=>{ const p=byId('produtos',inp.dataset.id), v=parseMoney(inp.value); if(!isNaN(v) && v!==p.preco){ p.preco=v; save('produtos'); refresh(); showToast('Preço atualizado: '+p.nome); } };
    inp.addEventListener('keydown',e=>{ if(e.key==='Enter') go(); }); inp.addEventListener('change',go); });
  el.querySelectorAll('.pr-apl').forEach(a=>a.onclick=()=>{ const p=byId('produtos',a.dataset.id); p.preco=+a.dataset.v; save('produtos'); refresh(); showToast('Preço aplicado: '+fmtCurrency(p.preco)); });
  el.querySelector('#prAplicarTodos').onclick=async()=>{ const alvo=base.filter(r=>!r.p.preco&&r.sug); if(!alvo.length){ showToast('Todos os produtos já têm preço'); return; } if(!await confirmar(`Aplicar o preço sugerido a ${alvo.length} produto(s) sem preço?`)) return; alvo.forEach(r=>r.p.preco=r.sug); save('produtos'); refresh(); };
  const sc=el.querySelector('#smCusto'), sp=el.querySelector('#smPreco'); bindMoneyEl(sc); bindMoneyEl(sp);
  const sim=()=>{ const c=parseMoney(sc.value); if(isNaN(c)) return; const sug=precoComercial(precoParaMargem(c,canal,m)), P=parseMoney(sp.value); const x=contribUnit(isNaN(P)?sug:P, c, canal);
    el.querySelector('#smOut').innerHTML=`<div class="row"><span>Preço sugerido (${fmtPct(m,0)})</span><b>${sug?fmtCurrency(sug):'—'}</b></div><div class="row"><span>Preço mínimo (sem lucro)</span><span>${fmtCurrency(precoParaMargem(c,canal,0)||0)}</span></div><div class="row"><span>Comissão + tarifa + frete + emb.</span><span>${fmtCurrency(x.com+x.taxa+x.frete+x.emb+x.imp)}</span></div><div class="row b"><span>Contribuição a ${fmtCurrency(x.P)}</span><span style="color:${x.mc<0?'#d5291f':'#0f8a55'}">${fmtCurrency(x.mc)} (${fmtPct(x.mcPct)})</span></div>`; };
  sc.addEventListener('input',sim); sp.addEventListener('input',sim);
}

/* ======================= CONCORRÊNCIA ======================= */
const concUI={tab:'comparativo'};
function abrirPesquisa(id, pid){
  const r=id?byId('pesquisas',id):null;
  const fields=[
    {key:'produtoId',label:'Produto',type:'select',span:true,req:true,options:DB.produtos.filter(p=>p.ativo!==false).sort((a,b)=>a.nome.localeCompare(b.nome)).map(p=>({value:p.id,label:p.sku+' — '+p.nome}))},
    {key:'data',label:'Data da pesquisa',type:'date',req:true},
    {key:'canal',label:'Canal',type:'select',empty:false,options:[...DB.config.canais.map(c=>c.nome),'Outro site','Loja física','Grupo de colecionadores']},
    {key:'concorrente',label:'Concorrente / vendedor',req:true},
    {key:'condicao',label:'Condição anunciada',type:'select',empty:false,options:CONDICOES_EMBALAGEM},
    {key:'preco',label:'Preço anunciado',type:'money',req:true},
    {key:'frete',label:'Frete cobrado do cliente',type:'money',hint:'0 se frete grátis'},
    {key:'vendidos',label:'Vendidos (se o anúncio mostrar)',type:'number'},
    {key:'link',label:'Link do anúncio',span:true},
    {key:'obs',label:'Observações',type:'textarea',span:true},
  ];
  Modal.open({title:r?'Editar pesquisa':'Registrar preço de concorrente', size:'wide', body:formHTML(fields, r||{produtoId:pid||'', data:todayISO(), canal:'Mercado Livre', condicao:'Lacrada perfeita', frete:0}),
    footer:[{label:'Cancelar',onClick:()=>Modal.close()},{label:'Salvar',primary:true,onClick:()=>{
      const o=readForm(fields); if(!validateReq(fields,o)) return; if(!o.preco){ showToast('Informe o preço'); return; }
      if(r) Object.assign(r,o); else DB.pesquisas.push(Object.assign({id:uid('pq')},o)); save('pesquisas'); Modal.close(); refresh(); showToast('Pesquisa registrada'); }}]});
  bindForm(fields);
}
function renderConcorrencia(el){
  const s=state.search.toLowerCase();
  const regs=DB.pesquisas.filter(r=>{ const p=byId('produtos',r.produtoId); return !s||`${p?p.nome:''} ${r.concorrente} ${r.canal}`.toLowerCase().includes(s); }).sort((a,b)=>b.data.localeCompare(a.data));
  const comp=DB.produtos.filter(p=>p.ativo!==false && (!s||`${p.nome} ${p.sku}`.toLowerCase().includes(s))).map(p=>({p, c:concorrenciaDe(p.id)}));
  const comPesq=comp.filter(x=>x.c), semPesq=comp.filter(x=>!x.c);
  const acima=comPesq.filter(x=>x.p.preco && x.p.preco>x.c.med*1.05), abaixo=comPesq.filter(x=>x.p.preco && x.p.preco<x.c.med*0.95);
  const desatual=comPesq.filter(x=>daysBetween(x.c.ult,todayISO())>30);
  const tabs=[{key:'comparativo',label:'Comparativo por produto',count:comPesq.length},{key:'sem',label:'Sem pesquisa',count:semPesq.length},{key:'registros',label:'Registros',count:regs.length}];
  let tbl;
  if(concUI.tab==='registros') tbl=tableHTML([
    {label:'Data',get:r=>fmtDateBR(r.data)},{label:'Produto',html:r=>prodCell(byId('produtos',r.produtoId))},{label:'Canal',get:r=>r.canal},{label:'Concorrente',html:r=>r.link?`<a href="${esc(r.link)}" target="_blank" rel="noopener" class="subpanel-link">${esc(r.concorrente)}</a>`:esc(r.concorrente)},
    {label:'Condição',get:r=>r.condicao||''},{label:'Preço',r:1,get:r=>fmtCurrency(r.preco)},{label:'Frete',r:1,get:r=>r.frete?fmtCurrency(r.frete):'Grátis'},{label:'Total cliente',r:1,html:r=>`<b>${fmtCurrency((+r.preco||0)+(+r.frete||0))}</b>`},{label:'Vendidos',r:1,get:r=>r.vendidos||'—'},{label:'',w:40,html:()=>KEBAB},
  ], regs, {empty:'Nenhum preço registrado.'});
  else if(concUI.tab==='sem') tbl=tableHTML([{label:'Produto',html:x=>prodCell(x.p)},{label:'Nosso preço',r:1,get:x=>x.p.preco?fmtCurrency(x.p.preco):'—'},{label:'',html:x=>`<span class="subpanel-link cq-add" data-id="${x.p.id}">Registrar preço</span>`}], semPesq, {empty:'Todos os produtos têm pesquisa.'});
  else tbl=tableHTML([
    {label:'Produto',html:x=>prodCell(x.p)},{label:'Nosso preço',r:1,html:x=>x.p.preco?`<b>${fmtCurrency(x.p.preco)}</b>`:'—'},{label:'Menor',r:1,get:x=>fmtCurrency(x.c.min)},{label:'Média',r:1,get:x=>fmtCurrency(x.c.med)},{label:'Maior',r:1,get:x=>fmtCurrency(x.c.max)},
    {label:'Dif. p/ média',r:1,html:x=>{ if(!x.p.preco) return '—'; const d=(x.p.preco-x.c.med)/x.c.med; return `<span style="color:${d>0.05?'#a5680a':d<-0.05?'#2f5bd7':'#0f8a55'}">${d>0?'+':''}${fmtPct(d)}</span>`; }},
    {label:'Registros',r:1,get:x=>x.c.n},{label:'Última pesquisa',get:x=>fmtDateBR(x.c.ult)},
    {label:'Posição',html:x=>{ if(!x.p.preco) return ''; const d=(x.p.preco-x.c.med)/x.c.med; return d<-0.05?badge('Abaixo do mercado','blue'):d>0.05?badge('Acima do mercado','amber'):badge('Na média','green'); }},
    {label:'',html:x=>`<span class="subpanel-link cq-add" data-id="${x.p.id}">+ Preço</span>`},
  ], comPesq.sort((a,b)=>a.p.nome.localeCompare(b.p.nome)), {empty:'Nenhuma pesquisa registrada ainda.'});
  el.innerHTML=pageHead('Pesquisa da Concorrência','Preços praticados por outros vendedores, para posicionar o seu preço.')+
    kpiCards([
      {title:'Produtos pesquisados', qty:fmtNum(comPesq.length), value:`de ${comp.length} ativos`, cls:'kpi-neutral'},
      {title:'Registros de preço', qty:fmtNum(regs.length), value:`${regs.filter(r=>daysBetween(r.data,todayISO())<=30).length} nos últimos 30 dias`, cls:'kpi-blue', tab:'registros'},
      {title:'Acima do mercado', qty:fmtNum(acima.length), value:'mais de 5% acima da média', cls:'kpi-amber'},
      {title:'Abaixo do mercado', qty:fmtNum(abaixo.length), value:'espaço para subir preço', cls:'kpi-green'},
      {title:'Sem pesquisa', qty:fmtNum(semPesq.length), value:'produtos a pesquisar', cls:'kpi-red', tab:'sem'},
      {title:'Pesquisa desatualizada', qty:fmtNum(desatual.length), value:'última há +30 dias', cls:'kpi-neutral'},
    ])+`<div class="panel">`+tabsRow(tabs, concUI.tab, `<button class="btn" id="cqExp">Exportar</button><button class="btn btn-dark" id="cqNovo">+ Registrar preço</button>`)+tbl+footerRow(concUI.tab==='registros'?regs.length:concUI.tab==='sem'?semPesq.length:comPesq.length)+`</div>`;
  el.querySelectorAll('.tab-btn').forEach(b=>b.onclick=()=>{ concUI.tab=b.dataset.tab; refresh(); });
  el.querySelectorAll('.kpi-card[data-tab]').forEach(b=>b.onclick=()=>{ concUI.tab=b.dataset.tab; refresh(); });
  el.querySelector('#cqNovo').onclick=()=>abrirPesquisa();
  el.querySelector('#cqExp').onclick=()=>relConcorrencia();
  el.querySelectorAll('.cq-add').forEach(a=>a.onclick=()=>abrirPesquisa(null,a.dataset.id));
  if(concUI.tab==='registros') el.querySelectorAll('tbody tr[data-i]').forEach(tr=>{ const r=regs[+tr.dataset.i];
    tr.querySelector('.kebab-btn').onclick=e=>{ e.stopPropagation(); showRowMenu(e.currentTarget,[{label:'Editar',onClick:()=>abrirPesquisa(r.id)},'-',{label:'Excluir',danger:true,onClick:async()=>{ if(await confirmar('Excluir este registro?')){ DB.pesquisas=DB.pesquisas.filter(x=>x.id!==r.id); save('pesquisas'); refresh(); } }}]); }; });
}

/* ======================= RENTABILIDADE ======================= */
const rentUI={tab:'produto', categoria:'', canal:''};
function renderRentabilidade(el){
  const linhas=linhasVendidas({categoria:rentUI.categoria, canal:rentUI.canal}), T=somar(linhas);
  const desp=DB.lancamentos.filter(l=>l.tipo==='despesa'&&inPeriodo(l.data)).reduce((s,l)=>s+(+l.valor||0),0);
  const grp = rentUI.tab==='produto' ? agrupar(linhas,l=>l.p.id,l=>l.p) : rentUI.tab==='categoria' ? agrupar(linhas,l=>l.p.categoria,l=>l.p.categoria) : rentUI.tab==='subcategoria' ? agrupar(linhas,l=>l.p.categoria+' / '+(l.p.subcategoria||'—'),l=>l.p.categoria+' / '+(l.p.subcategoria||'—')) : rentUI.tab==='canal' ? agrupar(linhas,l=>l.canal,l=>canalNome(l.canal)) : rentUI.tab==='fornecedor' ? agrupar(linhas,l=>l.p.fornecedorId||'',l=>fornecedorNome(l.p.fornecedorId)) : agrupar(linhas,l=>l.data.slice(0,7),l=>mesLabel(l.data.slice(0,7)));
  grp.sort((a,b)=> rentUI.tab==='mes' ? a.key.localeCompare(b.key) : b.mc-a.mc);
  const nome=g=>rentUI.tab==='produto'?prodCell(g.label):esc(g.label);
  const tot={label:'Total', unid:fmtNum(T.unid), bruta:fmtCurrency(T.bruta), imp:fmtCurrency(T.imp), cmv:fmtCurrency(T.cmv), mb:fmtCurrency(T.mb), mbp:fmtPct(T.mbPct), var:fmtCurrency(T.com+T.fr+T.emb), mc:fmtCurrency(T.mc), mcp:fmtPct(T.mcPct)};
  el.innerHTML=pageHead('Rentabilidade','Da receita bruta à margem de contribuição, por produto, categoria, canal, fornecedor e mês.')+
    kpiCards([
      {title:'Receita bruta', qty:fmtCurrency(T.bruta), value:`${T.nPed} pedido(s)`, cls:'kpi-neutral'},
      {title:'Margem bruta', qty:fmtCurrency(T.mb), value:fmtPct(T.mbPct)+' da receita líquida', cls:'kpi-blue'},
      {title:'Margem de contribuição', qty:fmtCurrency(T.mc), value:fmtPct(T.mcPct)+' da receita bruta', cls:T.mc<0?'kpi-red':'kpi-green'},
      {title:'Despesas fixas do período', qty:fmtCurrency(desp), value:'DAS, marketing, outros', cls:'kpi-amber'},
      {title:'Resultado operacional', qty:fmtCurrency(T.mc-desp), value:'contribuição − despesas', cls:T.mc-desp<0?'kpi-red':'kpi-green'},
      {title:'Lucro por pedido', qty:fmtCurrency(T.nPed?T.mc/T.nPed:0), value:'contribuição média', cls:'kpi-neutral'},
    ])+
    `<div class="panel">`+tabsRow([{key:'produto',label:'Por produto'},{key:'categoria',label:'Por categoria'},{key:'subcategoria',label:'Por subcategoria'},{key:'canal',label:'Por canal'},{key:'fornecedor',label:'Por fornecedor'},{key:'mes',label:'Por mês'}], rentUI.tab, `<button class="btn" id="rtExp">Exportar Excel</button><button class="btn" id="rtPdf">PDF</button>`)+
    `<div class="filters-row">${filterSelect('frCat','Categoria',DB.config.categorias.map(c=>c.nome),rentUI.categoria)}${filterSelect('frCanal','Canal',DB.config.canais.map(c=>({value:c.id,label:c.nome})),rentUI.canal)}<span class="clear-filters" id="frClear">Limpar filtros</span></div>`+
    tableHTML([
      {key:'label', label:rentUI.tab==='produto'?'Produto':'Grupo', html:nome},{key:'unid',label:'Unid.',r:1,get:g=>fmtNum(g.unid)},{key:'bruta',label:'Receita bruta',r:1,get:g=>fmtCurrency(g.bruta)},{key:'imp',label:'Impostos',r:1,get:g=>fmtCurrency(g.imp)},
      {key:'cmv',label:'CMV',r:1,get:g=>fmtCurrency(g.cmv)},{key:'mb',label:'Margem bruta',r:1,get:g=>fmtCurrency(g.mb)},{key:'mbp',label:'MB %',r:1,get:g=>fmtPct(g.mbPct)},
      {key:'var',label:'Comissão, frete, emb.',r:1,get:g=>fmtCurrency(g.com+g.fr+g.emb)},{key:'mc',label:'Contribuição',r:1,html:g=>`<b style="color:${g.mc<0?'#d5291f':'inherit'}">${fmtCurrency(g.mc)}</b>`},{key:'mcp',label:'MC %',r:1,get:g=>fmtPct(g.mcPct)},
    ], grp, {empty:'Nenhuma venda concluída no período.', total:grp.length?tot:null})+footerRow(grp.length)+`</div>`;
  el.querySelectorAll('.tab-btn').forEach(b=>b.onclick=()=>{ rentUI.tab=b.dataset.tab; refresh(); });
  el.querySelector('#frCat').onchange=e=>{ rentUI.categoria=e.target.value; refresh(); };
  el.querySelector('#frCanal').onchange=e=>{ rentUI.canal=e.target.value; refresh(); };
  el.querySelector('#frClear').onclick=()=>{ rentUI.categoria=''; rentUI.canal=''; refresh(); };
  const rows=()=>grp.map(g=>({'Item':rentUI.tab==='produto'?g.label.sku+' — '+g.label.nome:g.label,'Unidades':g.unid,'Receita bruta':round2(g.bruta),'Impostos':round2(g.imp),'Receita líquida':round2(g.liq),'CMV':round2(g.cmv),'Margem bruta':round2(g.mb),'MB %':g.mbPct==null?'':round2(g.mbPct*100),'Comissões e tarifas':round2(g.com),'Frete':round2(g.fr),'Embalagem':round2(g.emb),'Contribuição':round2(g.mc),'MC %':g.mcPct==null?'':round2(g.mcPct*100)}));
  el.querySelector('#rtExp').onclick=()=>exportXlsx(`ZCollection_rentabilidade_${rentUI.tab}_${todayISO()}.xlsx`,[{name:'Rentabilidade',rows:rows()}]);
  el.querySelector('#rtPdf').onclick=()=>{ const r=rows(); exportPdf('Rentabilidade por '+rentUI.tab, periodoLabel(), ['Item','Unid.','Receita','CMV','Marg. bruta','MB %','Var.','Contribuição','MC %'], r.map(x=>[x['Item'],x['Unidades'],fmtCurrency(x['Receita bruta']),fmtCurrency(x['CMV']),fmtCurrency(x['Margem bruta']),x['MB %']+'%',fmtCurrency(x['Comissões e tarifas']+x['Frete']+x['Embalagem']),fmtCurrency(x['Contribuição']),x['MC %']+'%']), `ZCollection_rentabilidade_${todayISO()}.pdf`, true); };
}
