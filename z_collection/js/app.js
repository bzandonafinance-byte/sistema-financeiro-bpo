/* =====================================================================
   app.js — menu, navegação, Relatórios, Configurações, dados de exemplo
   ===================================================================== */
'use strict';

const NAV_ITEMS = [
  {key:'dashboard', label:'Dashboard Executivo', icon:'home', render:renderDashboard},
  {key:'produtos', label:'Cadastro de Produtos', icon:'tag', render:renderProdutos},
  {key:'fornecedores', label:'Fornecedores', icon:'users', render:renderFornecedores},
  {key:'compras', label:'Gestão de Compras', icon:'cart', render:renderCompras},
  {key:'estoque', label:'Gestão de Estoque', icon:'box', render:renderEstoque},
  {key:'movimentacoes', label:'Movimentações', icon:'shuffle', render:renderMovimentacoes},
  {key:'vendas', label:'Gestão de Vendas', icon:'arrow-up-circle', render:renderVendas},
  {key:'precificacao', label:'Precificação', icon:'dollar-sign', render:renderPrecificacao},
  {key:'simulador', label:'Simulador de preço', icon:'percent', render:renderSimulador},
  {key:'concorrencia', label:'Pesquisa da Concorrência', icon:'search', render:renderConcorrencia},
  {key:'rentabilidade', label:'Rentabilidade', icon:'bar-chart', render:renderRentabilidade},
  {key:'relatorios', label:'Relatórios', icon:'file', render:renderRelatorios},
  {key:'configuracoes', label:'Configurações', icon:'settings', render:renderConfiguracoes},
];
let currentPageKey = 'dashboard';

function renderSidebarNav(){
  const nav=document.getElementById('sidebarNav');
  nav.innerHTML=NAV_ITEMS.map(item=>`<button class="nav-item ${item.key===currentPageKey?'active':''}" data-key="${item.key}"><svg viewBox="0 0 24 24">${ICONS[item.icon]}</svg><span>${item.label}</span></button>`).join('');
  nav.querySelectorAll('.nav-item').forEach(b=>b.addEventListener('click',()=>navigateTo(b.dataset.key)));
  const tabs=document.getElementById('zcTabs');
  if(tabs && document.documentElement.classList.contains('zc-embed')){
    tabs.innerHTML=NAV_ITEMS.map(item=>`<button class="zc-tab ${item.key===currentPageKey?'active':''}" data-key="${item.key}"><svg viewBox="0 0 24 24">${ICONS[item.icon]}</svg><span>${item.label}</span></button>`).join('');
    tabs.querySelectorAll('.zc-tab').forEach(b=>b.addEventListener('click',()=>navigateTo(b.dataset.key)));
  }
}
function navigateTo(key){
  currentPageKey=key; state.search=''; document.getElementById('globalSearch').value='';
  try{ localStorage.setItem(PREF+'pagina', key); }catch(e){} renderSidebarNav(); refresh(); window.scrollTo(0,0);
}
function refresh(){
  rebuild(); destroyCharts(); hideRowMenu();
  const item=NAV_ITEMS.find(i=>i.key===currentPageKey)||NAV_ITEMS[0];
  const el=document.getElementById('content');
  try{ item.render(el); }catch(err){ console.error(err); el.innerHTML=`<div class="panel"><div class="empty-state">Erro ao montar a página: ${esc(err.message)}</div></div>`; }
  renderTopbar();
}
function renderTopbar(){
  const emp=document.getElementById('filterEmpresa'); emp.innerHTML=`<option>${esc(DB.config.empresa)}</option>`;
  const per=document.getElementById('filterPeriodo'); per.innerHTML=PERIODOS.map(p=>`<option value="${p.v}" ${p.v===state.periodo?'selected':''}>${p.l}</option>`).join('');
  document.getElementById('tbCustomDates').classList.toggle('show', state.periodo==='custom');
  const nome=DB.config.usuario||''; document.getElementById('tbProfileName').textContent=nome;
  document.getElementById('tbAvatar').textContent=nome.split(' ').filter(Boolean).map(x=>x[0]).slice(0,2).join('').toUpperCase()||'ZC';
  const alertas=DB.produtos.filter(p=>p.ativo!==false && ['baixo','sem'].includes(statusEstoque(p).k) && (Number(p.estoqueMin)||0)>0).length;
  const bell=document.getElementById('tbBell'); bell.querySelector('.badge')?.remove();
  if(alertas){ const b=document.createElement('span'); b.className='badge'; b.textContent=alertas; bell.appendChild(b); }
  bell.title = alertas ? `${alertas} produto(s) abaixo do estoque mínimo` : 'Sem alertas de estoque';
}

/* ======================= RELATÓRIOS ======================= */
function relPosicaoEstoque(fmt){
  const ps=DB.produtos.filter(p=>p.ativo!==false).sort((a,b)=>a.nome.localeCompare(b.nome));
  const rows=ps.map(p=>({'SKU':p.sku,'Produto':p.nome,'Categoria':p.categoria,'Subcategoria':p.subcategoria||'','Localização':p.localizacao||'','Saldo':saldoDe(p.id),'Reservado':reservadoDe(p.id),'Disponível':disponivelDe(p.id),'Estoque mínimo':p.estoqueMin??'','Estoque máximo':p.estoqueMax??'','Custo médio':custoMedioDe(p),'Valor a custo':round2(Math.max(0,saldoDe(p.id))*custoMedioDe(p)),'Preço de venda':p.preco||0,'Valor de venda':round2(Math.max(0,saldoDe(p.id))*(p.preco||0)),'Dias sem venda':saldoDe(p.id)>0?diasSemVenda(p):'','Situação':statusEstoque(p).l}));
  if(fmt==='pdf') exportPdf('Posição de estoque', 'Posição em '+fmtDateBR(todayISO()), ['SKU','Produto','Local','Saldo','Reserv.','Disp.','Custo médio','Valor custo','Valor venda','Situação'], rows.map(r=>[r.SKU,r.Produto,r['Localização'],r.Saldo,r.Reservado,r['Disponível'],fmtCurrency(r['Custo médio']),fmtCurrency(r['Valor a custo']),fmtCurrency(r['Valor de venda']),r['Situação']]), `ZCollection_posicao_estoque_${todayISO()}.pdf`, true);
  else exportXlsx(`ZCollection_posicao_estoque_${todayISO()}.xlsx`,[{name:'Posição de estoque',rows}]);
}
function relInventario(){
  const ps=DB.produtos.filter(p=>p.ativo!==false).sort((a,b)=>(a.localizacao||'').localeCompare(b.localizacao||'')||a.nome.localeCompare(b.nome));
  exportPdf('Folha de contagem de inventário', 'Ordenada por localização. Anote a quantidade contada e lance as diferenças em Gestão de Estoque > Ajuste de inventário', ['Local','SKU','Produto','EAN','Sistema','Contado','Diferença'], ps.map(p=>[p.localizacao||'—',p.sku,p.nome,p.ean||'',saldoDe(p.id),'','']), `ZCollection_inventario_${todayISO()}.pdf`);
}
function relVendas(fmt){
  const vs=DB.vendas.filter(v=>inPeriodo(v.data)).sort((a,b)=>a.data.localeCompare(b.data));
  const rows=[]; vs.forEach(v=>{ const r=vendaResumo(v); v.itens.forEach((it,i)=>{ const p=byId('produtos',it.produtoId)||{};
    rows.push({'Venda':v.numero,'Data':fmtDateBR(v.data),'Canal':canalNome(v.canal),'Pedido no canal':v.pedidoCanal||'','Cliente':v.cliente||'','Situação':STATUS_VENDA[v.status].l,'SKU':p.sku||'','Produto':p.nome||'','Qtd':it.qtd,'Preço unit.':it.precoUnit,'Total item':round2(it.qtd*it.precoUnit),'Custo unit.':it.custoUnit||'','Comissão + tarifa (venda)':i===0?round2(r.com):'','Frete (venda)':i===0?r.fr:'','Embalagem (venda)':i===0?r.emb:'','Impostos (venda)':i===0?r.imp:'','Contribuição (venda)':i===0&&v.status==='concluida'?round2(r.mc):''}); }); });
  if(fmt==='pdf'){ const c=vs.filter(v=>v.status==='concluida'); exportPdf('Vendas', periodoLabel(), ['Venda','Data','Canal','Itens','Receita','Custos venda','CMV','Contribuição','MC %'], c.map(v=>{ const r=vendaResumo(v); return [v.numero,fmtDateBR(v.data),canalNome(v.canal),v.itens.map(it=>((byId('produtos',it.produtoId)||{}).nome||'?')+(it.qtd>1?' x'+it.qtd:'')).join(', '),fmtCurrency(r.bruta),fmtCurrency(r.imp+r.com+r.fr+r.emb),fmtCurrency(r.cmv),fmtCurrency(r.mc),fmtPct(r.bruta?r.mc/r.bruta:null)]; }), `ZCollection_vendas_${todayISO()}.pdf`, true); }
  else exportXlsx(`ZCollection_vendas_${todayISO()}.xlsx`,[{name:'Vendas',rows}]);
}
function relMovimentacoes(){
  const ms=DB.movimentos.filter(m=>inPeriodo(m.data)).sort(movOrd);
  exportXlsx(`ZCollection_movimentacoes_${todayISO()}.xlsx`,[{name:'Movimentações',rows:ms.map(m=>{ const p=byId('produtos',m.produtoId)||{}; return {'Data':fmtDateBR(m.data),'SKU':p.sku||'','Produto':p.nome||'','Tipo':TIPOS_MOV[m.tipo].l,'Quantidade':movSinal(m)*m.qtd,'Custo unit.':m.custoUnit||0,'Valor':round2(movSinal(m)*m.qtd*(m.custoUnit||0)),'Origem':m.obs||''}; })}]);
}
function relCompras(){
  const cap=capital();
  exportXlsx(`ZCollection_compras_${todayISO()}.xlsx`,[{name:'Compras',rows:DB.compras.filter(c=>inPeriodo(c.data)).flatMap(c=>c.itens.map(it=>{ const p=byId('produtos',it.produtoId)||{}; return {'Compra':c.numero,'Data':fmtDateBR(c.data),'Fornecedor':fornecedorNome(c.fornecedorId),'Situação':STATUS_COMPRA[c.status].l,'Recebida em':c.dataRecebimento?fmtDateBR(c.dataRecebimento):'','SKU':p.sku||'','Produto':p.nome||'','Qtd':it.qtd,'Custo unit.':it.custoUnit,'Total item':round2(it.qtd*it.custoUnit),'Frete + outros (compra)':(+c.frete||0)+(+c.outrosCustos||0),'Total da compra':round2(cap.compraTotal(c))}; }))}]);
}
function relConcorrencia(){
  exportXlsx(`ZCollection_concorrencia_${todayISO()}.xlsx`,[
    {name:'Comparativo',rows:DB.produtos.filter(p=>p.ativo!==false).map(p=>({p,c:concorrenciaDe(p.id)})).filter(x=>x.c).map(x=>({'SKU':x.p.sku,'Produto':x.p.nome,'Nosso preço':x.p.preco||'','Menor':round2(x.c.min),'Média':round2(x.c.med),'Maior':round2(x.c.max),'Registros':x.c.n,'Última pesquisa':fmtDateBR(x.c.ult)}))},
    {name:'Registros',rows:DB.pesquisas.map(r=>{ const p=byId('produtos',r.produtoId)||{}; return {'Data':fmtDateBR(r.data),'SKU':p.sku||'','Produto':p.nome||'','Canal':r.canal,'Concorrente':r.concorrente,'Condição':r.condicao||'','Preço':r.preco,'Frete':r.frete||0,'Vendidos':r.vendidos||'','Link':r.link||''}; })},
  ]);
}
function relResultado(){
  const T=somar(linhasVendidas({})), desp=DB.lancamentos.filter(l=>l.tipo==='despesa'&&inPeriodo(l.data)), td=desp.reduce((s,l)=>s+(+l.valor||0),0), cap=capital(), ev=estoqueValores();
  const L=[['Receita bruta',T.bruta],['(−) Impostos sobre vendas',-T.imp],['= Receita líquida',T.liq],['(−) CMV',-T.cmv],['= Margem bruta',T.mb],['(−) Comissões e tarifas dos canais',-T.com],['(−) Frete pago pelo vendedor',-T.fr],['(−) Embalagens',-T.emb],['= Margem de contribuição',T.mc],['(−) Despesas fixas',-td],['= Resultado operacional',T.mc-td]];
  exportPdf('Resultado do período (DRE gerencial)', periodoLabel(), ['Linha','Valor','% receita'], [...L.map(([k,v])=>[k,fmtCurrency(v),fmtPct(T.bruta?v/T.bruta:null)]), ['',' ',''], ['Capital disponível hoje',fmtCurrency(cap.disponivel),''], ['Estoque a custo',fmtCurrency(ev.custo),''], ['Comprometido com compras',fmtCurrency(cap.comprometido),'']], `ZCollection_resultado_${todayISO()}.pdf`);
}
function backupJSON(){
  const data={versao:1, gerado:new Date().toISOString(), config:DB.config}; COLS.forEach(c=>data[c]=DB[c]);
  baixarArquivo(`ZCollection_backup_${todayISO()}.json`, JSON.stringify(data,null,1));
}
function renderRelatorios(el){
  const R=[
    {t:'Posição de estoque', d:'Saldo, reservas, custo médio, valor a custo e de venda e situação de cada produto.', a:[['Excel',()=>relPosicaoEstoque('xlsx')],['PDF',()=>relPosicaoEstoque('pdf')]]},
    {t:'Folha de inventário', d:'Lista por localização para a contagem física, com colunas para anotar a diferença.', a:[['PDF',relInventario]]},
    {t:'Resultado do período (DRE gerencial)', d:'Da receita bruta ao resultado operacional, com capital disponível e estoque.', a:[['PDF',relResultado]]},
    {t:'Vendas do período', d:'Todas as vendas, item a item, com custos da venda e contribuição.', a:[['Excel',()=>relVendas('xlsx')],['PDF',()=>relVendas('pdf')]]},
    {t:'Rentabilidade', d:'Por produto, categoria, canal, fornecedor ou mês. Abre a página com exportação.', a:[['Abrir',()=>navigateTo('rentabilidade')]]},
    {t:'Compras do período', d:'Compras com itens, fornecedor, frete e situação.', a:[['Excel',relCompras]]},
    {t:'Movimentações de estoque', d:'Entradas, saídas e ajustes do período, com custo.', a:[['Excel',relMovimentacoes]]},
    {t:'Pesquisa da concorrência', d:'Comparativo de preços por produto e todos os registros.', a:[['Excel',relConcorrencia]]},
    {t:'Base de produtos', d:'Cadastro completo, no mesmo formato aceito pela importação.', a:[['Excel',exportarProdutos]]},
    {t:'Backup completo', d:'Todos os dados do sistema em um arquivo, para guardar ou restaurar em Configurações.', a:[['Baixar',backupJSON]]},
  ];
  el.innerHTML=pageHead('Relatórios','Relatórios gerenciais em Excel e PDF. Os relatórios por período usam o filtro da barra superior.')+
    `<div class="zc-rep-grid">${R.map((r,i)=>`<div class="panel zc-rep"><div class="t">${esc(r.t)}</div><div class="d">${esc(r.d)}</div><div class="a">${r.a.map((a,j)=>`<button class="btn${j===0?' btn-dark':''}" data-r="${i}" data-a="${j}">${a[0]}</button>`).join('')}</div></div>`).join('')}</div>`;
  el.querySelectorAll('[data-r]').forEach(b=>b.onclick=()=>R[+b.dataset.r].a[+b.dataset.a][1]());
}

/* ======================= CONFIGURAÇÕES ======================= */
const cfgUI={tab:'empresa'};
function renderConfiguracoes(el){
  const C=DB.config, cap=capital();
  const tabs=[{key:'empresa',label:'Empresa e capital'},{key:'parametros',label:'Parâmetros'},{key:'canais',label:'Canais de venda'},{key:'categorias',label:'Categorias'},{key:'caixa',label:'Aportes e despesas'},{key:'dados',label:'Dados e backup'}];
  let body='';
  if(cfgUI.tab==='empresa'||cfgUI.tab==='parametros'){
    const fields = cfgUI.tab==='empresa' ? [
      {key:'empresa',label:'Nome da empresa',req:true},{key:'usuario',label:'Seu nome (aparece no topo)'},
      {key:'capitalInicial',label:'Capital inicial',type:'money',hint:'Business plan: R$ 2.000,00'},{key:'dataInicio',label:'Início da operação',type:'date'},
    ] : [
      {key:'margemAlvo',label:'Margem de contribuição desejada (%)',type:'pct',hint:'Usada no preço sugerido. Business plan revisado: 24%'},
      {key:'margemMinima',label:'Margem mínima aceitável (%)',type:'pct',hint:'Abaixo disso o produto aparece em "baixa margem"'},
      {key:'diasParado',label:'Dias sem venda para "estoque parado"',type:'number'},
      {key:'embalagemPadrao',label:'Custo de embalagem por pedido',type:'money',hint:'Protetor, plástico bolha, caixa, etiqueta'},
      {key:'impostoPct',label:'Impostos sobre a venda (%)',type:'pct',hint:'MEI: 0% (o DAS fixo vai em Aportes e despesas). Simples: alíquota efetiva'},
    ];
    body=`<div class="subpanel-body padded" style="max-width:760px;">${formHTML(fields, C)}<div style="margin-top:14px;"><button class="btn btn-dark" id="cfgSave">Salvar</button></div></div>`;
    el._cfgFields=fields;
  } else if(cfgUI.tab==='canais'){
    body=tableHTML([{label:'Canal',html:c=>`<b>${esc(c.nome)}</b>`},{label:'Comissão',r:1,get:c=>fmtPct(c.comissaoPct)},{label:'Tarifa fixa / unid.',r:1,get:c=>fmtCurrency(c.taxaFixa)},{label:'Tarifa só abaixo de',r:1,get:c=>c.limiteTaxaFixa?fmtCurrency(c.limiteTaxaFixa):'sempre'},{label:'Frete pago pelo vendedor',r:1,get:c=>c.fretePadrao?fmtCurrency(c.fretePadrao)+(c.limiteTaxaFixa?' (a partir de '+fmtCurrency(c.limiteTaxaFixa)+')':''):'—'},{label:'Status',html:c=>c.ativo!==false?badge('Ativo','green'):badge('Inativo','gray')},{label:'',w:40,html:()=>KEBAB}], C.canais)+
      `<div class="subpanel-body padded"><p class="cell-muted" style="margin:0;font-size:11.5px;">As tarifas dos marketplaces mudam com frequência e variam por categoria e tipo de anúncio. Confira os valores atuais no painel do vendedor e ajuste aqui.</p></div>`;
  } else if(cfgUI.tab==='categorias'){
    body=tableHTML([{label:'Categoria',html:c=>`<b>${esc(c.nome)}</b>`},{label:'Prefixo do SKU',get:c=>c.prefixo},{label:'Subcategorias',get:c=>c.subcategorias.join(', ')},{label:'Produtos',r:1,get:c=>DB.produtos.filter(p=>p.categoria===c.nome).length},{label:'',w:40,html:()=>KEBAB}], C.categorias);
  } else if(cfgUI.tab==='caixa'){
    const ls=[...DB.lancamentos].sort((a,b)=>b.data.localeCompare(a.data));
    body=`<div class="subpanel-body padded"><div class="zc-sum" style="margin-top:0;max-width:560px;"><div class="row"><span>Capital inicial</span><span>${fmtCurrency(C.capitalInicial)}</span></div><div class="row"><span>(+) Aportes</span><span>${fmtCurrency(cap.aportes)}</span></div><div class="row"><span>(+) Vendas líquidas recebidas</span><span>${fmtCurrency(cap.vendasLiq)}</span></div><div class="row"><span>(−) Compras recebidas</span><span>${fmtCurrency(cap.comprasRecebidas)}</span></div><div class="row"><span>(−) Despesas e retiradas</span><span>${fmtCurrency(cap.despesas+cap.retiradas)}</span></div><div class="row b"><span>= Caixa</span><span>${fmtCurrency(cap.caixa)}</span></div><div class="row"><span>(−) Comprometido com pedidos em aberto</span><span>${fmtCurrency(cap.comprometido)}</span></div><div class="row b"><span>= Capital disponível</span><span>${fmtCurrency(cap.disponivel)}</span></div></div></div>`+
      tableHTML([{label:'Data',get:l=>fmtDateBR(l.data)},{label:'Tipo',html:l=>badge({aporte:'Aporte',retirada:'Retirada',despesa:'Despesa'}[l.tipo],{aporte:'green',retirada:'amber',despesa:'red'}[l.tipo])},{label:'Descrição',get:l=>l.descricao},{label:'Valor',r:1,get:l=>fmtCurrency(l.valor)},{label:'',w:40,html:()=>KEBAB}], ls, {empty:'Nenhum lançamento. Registre o DAS do MEI, marketing e outras despesas fixas.'});
    el._ls=ls;
  } else {
    body=`<div class="subpanel-body">`+[
      ['Baixar backup completo','Arquivo .json com todos os dados. Guarde uma cópia toda semana.','Baixar','bkDown'],
      ['Restaurar backup','Substitui todos os dados atuais pelos do arquivo.','Restaurar','bkUp'],
      ['Carregar dados de exemplo','Substitui os dados atuais por um exemplo com produtos, compras e vendas.','Carregar exemplo','bkEx'],
      ['Apagar todos os dados','Começa do zero. Baixe um backup antes.','Apagar tudo','bkDel'],
    ].map(([l,d,b,id])=>`<div class="settings-row"><div><div class="sr-label">${l}</div><div class="sr-desc">${d}</div></div><button class="btn${id==='bkDel'?' btn-pagar':''}" id="${id}">${b}</button></div>`).join('')+
      `<div class="settings-row"><div><div class="sr-label">Onde ficam os dados</div><div class="sr-desc">${NUVEM.estado==='nuvem'?'No banco desta página do claude.ai: os dados aparecem em qualquer computador ou celular em que você abrir o link. Uma cópia fica também neste navegador.':'Neste navegador. Abrindo pelo link do claude.ai, os dados passam a ficar salvos no Claude e valem em qualquer computador.'}</div></div></div></div>`;
  }
  const act = cfgUI.tab==='canais'?'<button class="btn btn-dark" id="cfgNovoCanal">+ Novo canal</button>' : cfgUI.tab==='categorias'?'<button class="btn btn-dark" id="cfgNovaCat">+ Nova categoria</button>' : cfgUI.tab==='caixa'?'<button class="btn btn-dark" id="cfgNovoLanc">+ Novo lançamento</button>':'';
  el.innerHTML=pageHead('Configurações','Empresa, capital, tarifas dos canais, categorias, parâmetros de preço e backup.')+`<div class="panel">`+tabsRow(tabs,cfgUI.tab,act)+body+`</div>`;
  el.querySelectorAll('.tab-btn').forEach(b=>b.onclick=()=>{ cfgUI.tab=b.dataset.tab; refresh(); });
  if(el._cfgFields && (cfgUI.tab==='empresa'||cfgUI.tab==='parametros')){ const fields=el._cfgFields;
    document.querySelectorAll('#content input[data-money]').forEach(bindMoneyEl);
    el.querySelector('#cfgSave').onclick=()=>{ const o={}; fields.forEach(f=>{ const e=document.getElementById('ff_'+f.key); o[f.key]= f.type==='money'?(parseMoney(e.value)||0): f.type==='pct'?parsePctInput(e.value): f.type==='number'?parseNum(e.value): e.value.trim(); });
      Object.assign(DB.config,o); save('config'); refresh(); showToast('Configurações salvas'); }; }
  if(cfgUI.tab==='canais'){
    const canalFields=[{key:'nome',label:'Nome do canal',req:true,span:true},{key:'comissaoPct',label:'Comissão (%)',type:'pct'},{key:'taxaFixa',label:'Tarifa fixa por unidade',type:'money'},{key:'limiteTaxaFixa',label:'Tarifa fixa só para preços abaixo de',type:'money',hint:'0 = cobra sempre'},{key:'fretePadrao',label:'Frete pago pelo vendedor (por pedido)',type:'money',hint:'No Mercado Livre, quando o preço passa do limite (frete grátis)'},{key:'ativo',label:'Status',type:'check',checkLabel:'Canal ativo'}];
    const edit=c=>{ Modal.open({title:c?'Editar canal':'Novo canal',body:formHTML(canalFields,c||{ativo:true,comissaoPct:0}),footer:[{label:'Cancelar',onClick:()=>Modal.close()},{label:'Salvar',primary:true,onClick:()=>{ const o=readForm(canalFields); if(!validateReq(canalFields,o)) return; if(c) Object.assign(c,o); else DB.config.canais.push(Object.assign({id:uid('cn')},o)); save('config'); Modal.close(); refresh(); }}]}); bindForm(canalFields); };
    el.querySelector('#cfgNovoCanal').onclick=()=>edit();
    el.querySelectorAll('tbody tr[data-i]').forEach(tr=>{ const c=C.canais[+tr.dataset.i]; tr.querySelector('.kebab-btn').onclick=e=>{ e.stopPropagation(); showRowMenu(e.currentTarget,[{label:'Editar',onClick:()=>edit(c)},'-',{label:'Excluir',danger:true,onClick:async()=>{ if(DB.vendas.some(v=>v.canal===c.id)){ showToast('Canal com vendas: desative em vez de excluir'); return; } if(await confirmar('Excluir o canal '+c.nome+'?')){ DB.config.canais=DB.config.canais.filter(x=>x!==c); save('config'); refresh(); } }}]); }; });
  }
  if(cfgUI.tab==='categorias'){
    const catFields=[{key:'nome',label:'Nome da categoria',req:true},{key:'prefixo',label:'Prefixo do SKU',req:true,placeholder:'HW'},{key:'subs',label:'Subcategorias (separadas por vírgula)',type:'textarea',span:true}];
    const edit=c=>{ Modal.open({title:c?'Editar categoria':'Nova categoria',body:formHTML(catFields,c?Object.assign({subs:c.subcategorias.join(', ')},c):{}),footer:[{label:'Cancelar',onClick:()=>Modal.close()},{label:'Salvar',primary:true,onClick:()=>{ const o=readForm(catFields); if(!validateReq(catFields,o)) return;
      const nova={nome:o.nome, prefixo:o.prefixo.toUpperCase(), subcategorias:o.subs.split(',').map(s=>s.trim()).filter(Boolean)};
      if(c){ if(c.nome!==nova.nome) DB.produtos.forEach(p=>{ if(p.categoria===c.nome) p.categoria=nova.nome; }); Object.assign(c,nova); } else { if(categoriaCfg(nova.nome)){ showToast('Categoria já existe'); return; } DB.config.categorias.push(nova); }
      saveAll(); Modal.close(); refresh(); }}]}); };
    el.querySelector('#cfgNovaCat').onclick=()=>edit();
    el.querySelectorAll('tbody tr[data-i]').forEach(tr=>{ const c=C.categorias[+tr.dataset.i]; tr.querySelector('.kebab-btn').onclick=e=>{ e.stopPropagation(); showRowMenu(e.currentTarget,[{label:'Editar',onClick:()=>edit(c)},'-',{label:'Excluir',danger:true,onClick:async()=>{ if(DB.produtos.some(p=>p.categoria===c.nome)){ showToast('Categoria com produtos não pode ser excluída'); return; } if(await confirmar('Excluir a categoria '+c.nome+'?')){ DB.config.categorias=DB.config.categorias.filter(x=>x!==c); save('config'); refresh(); } }}]); }; });
  }
  if(cfgUI.tab==='caixa'){
    const lf=[{key:'tipo',label:'Tipo',type:'select',empty:false,options:[{value:'despesa',label:'Despesa (DAS, marketing, embalagens, ferramentas)'},{value:'aporte',label:'Aporte de capital'},{value:'retirada',label:'Retirada / pró-labore'}]},{key:'data',label:'Data',type:'date',req:true},{key:'descricao',label:'Descrição',req:true,span:true},{key:'valor',label:'Valor',type:'money',req:true}];
    const edit=l=>{ Modal.open({title:l?'Editar lançamento':'Novo lançamento',body:formHTML(lf,l||{tipo:'despesa',data:todayISO()}),footer:[{label:'Cancelar',onClick:()=>Modal.close()},{label:'Salvar',primary:true,onClick:()=>{ const o=readForm(lf); if(!validateReq(lf,o)||!o.valor){ if(!o.valor) showToast('Informe o valor'); return; } if(l) Object.assign(l,o); else DB.lancamentos.push(Object.assign({id:uid('lc')},o)); save('lancamentos'); Modal.close(); refresh(); }}]}); bindForm(lf); };
    el.querySelector('#cfgNovoLanc').onclick=()=>edit();
    el.querySelectorAll('tbody tr[data-i]').forEach(tr=>{ const l=el._ls[+tr.dataset.i]; tr.querySelector('.kebab-btn').onclick=e=>{ e.stopPropagation(); showRowMenu(e.currentTarget,[{label:'Editar',onClick:()=>edit(l)},'-',{label:'Excluir',danger:true,onClick:async()=>{ if(await confirmar('Excluir este lançamento?')){ DB.lancamentos=DB.lancamentos.filter(x=>x!==l); save('lancamentos'); refresh(); } }}]); }; });
  }
  if(cfgUI.tab==='dados'){
    el.querySelector('#bkDown').onclick=backupJSON;
    el.querySelector('#bkEx').onclick=carregarExemplo;
    el.querySelector('#bkDel').onclick=async()=>{ if(!await confirmar('Apagar TODOS os dados do sistema? Esta ação não pode ser desfeita. Baixe um backup antes.')) return; COLS.forEach(c=>DB[c]=[]); DB.config=JSON.parse(JSON.stringify(DEFAULT_CONFIG)); saveAll(); refresh(); showToast('Dados apagados'); };
    el.querySelector('#bkUp').onclick=()=>pickFile('.json',file=>{ const r=new FileReader(); r.onload=async()=>{ try{ const d=JSON.parse(r.result); if(!Array.isArray(d.produtos)) throw new Error('arquivo inválido');
      if(!await confirmar('Substituir todos os dados atuais pelos do backup?')) return; COLS.forEach(c=>DB[c]=d[c]||[]); DB.config=Object.assign(JSON.parse(JSON.stringify(DEFAULT_CONFIG)), d.config||{}); saveAll(); refresh(); showToast('Backup restaurado'); }catch(e){ showToast('Não foi possível ler o backup'); } }; r.readAsText(file); });
  }
}

/* ======================= DADOS DE EXEMPLO ======================= */
async function carregarExemplo(){
  if((DB.produtos.length||DB.vendas.length) && !await confirmar('Substituir os dados atuais pelo exemplo? Baixe um backup antes, se precisar.')) return;
  COLS.forEach(c=>DB[c]=[]); DB.config=JSON.parse(JSON.stringify(DEFAULT_CONFIG));
  const T=todayISO(), D=n=>addDays(T,n);
  DB.config.dataInicio=D(-80);
  const F=[
    {id:'fo1', nome:'Atacado Brinquedos Central (exemplo)', tipo:'Atacadista', cidade:'São Paulo / SP', prazoEntrega:5, condicaoPagamento:'Pix à vista', pedidoMinimo:300, avaliacao:'4 - Bom', ativo:true},
    {id:'fo2', nome:'Coleção particular — lote (exemplo)', tipo:'Colecionador / lote usado', cidade:'Campinas / SP', prazoEntrega:3, condicaoPagamento:'Pix', avaliacao:'5 - Excelente', ativo:true},
    {id:'fo3', nome:'Hipermercado — caça em loja (exemplo)', tipo:'Varejo (caça em loja)', cidade:'São Paulo / SP', prazoEntrega:0, condicaoPagamento:'Cartão', avaliacao:'3 - Regular', ativo:true},
  ];
  DB.fornecedores=F;
  const P=[
    ['HW-0001','Nissan Skyline GT-R (R34)','Hot Wheels','Mainline','HW J-Imports','Comum',11.9,29.9,'fo1',2,6,'Estante A / Cx 1'],
    ['HW-0002',"'67 Camaro",'Hot Wheels','Mainline','HW Muscle Mania','Comum',11.9,24.9,'fo1',2,6,'Estante A / Cx 1'],
    ['HW-0003','Porsche 911 GT3','Hot Wheels','Mainline','HW Exotics','Comum',11.9,27.9,'fo1',2,6,'Estante A / Cx 1'],
    ['HW-0004','Batmobile (The Batman)','Hot Wheels','Mainline','Batman','Comum',11.9,29.9,'fo1',1,4,'Estante A / Cx 2'],
    ['HW-0005','Toyota Supra — Car Culture','Hot Wheels','Car Culture','Japan Historics','Premium',39.9,89.9,'fo1',1,3,'Estante A / Cx 3'],
    ['HW-0006','Datsun 510 — Boulevard','Hot Wheels','Premium','Boulevard','Premium',42,94.9,'fo1',1,3,'Estante A / Cx 3'],
    ['HW-0007','Volkswagen Kombi — Super Treasure Hunt','Hot Wheels','Super Treasure Hunt','HW Drag Strip','Edição limitada',30,249.9,'fo2',0,1,'Vitrine'],
    ['HW-0008','Mazda RX-7 — Treasure Hunt','Hot Wheels','Treasure Hunt','HW J-Imports','Exclusivo',20,59.9,'fo2',0,2,'Vitrine'],
    ['HW-0009','Ford Mustang Mach 1','Hot Wheels','Mainline','HW Muscle Mania','Comum',11.9,19.9,'fo1',1,4,'Estante A / Cx 2'],
    ['FK-0001','Funko Pop Spider-Man (No Way Home) #1157','Funko Pop','Regular','Marvel','Comum',89.9,149.9,'fo3',1,3,'Estante B / Prat 1'],
    ['FK-0002','Funko Pop Goku #1050','Funko Pop','Regular','Dragon Ball Super','Comum',85,139.9,'fo3',1,3,'Estante B / Prat 1'],
    ['FK-0003','Funko Pop Naruto Sage Mode — Exclusivo','Funko Pop','Exclusivo','Naruto Shippuden','Exclusivo',110,219.9,'fo3',0,2,'Estante B / Prat 2'],
    ['FK-0004','Funko Pop Eleven #1238','Funko Pop','Regular','Stranger Things','Comum',89.9,159.9,'fo3',0,2,'Estante B / Prat 2'],
    ['AC-0001','Protetor de blister Hot Wheels (unid.)','Acessórios','Protetor de blister','—','Comum',1.2,4.9,'fo1',20,100,'Gaveta 1'],
  ];
  DB.produtos=P.map(([sku,nome,cat,sub,col,cls,custo,preco,f,mn,mx,loc],i)=>({id:'pr'+(i+1), sku, nome, marca:cat==='Funko Pop'?'Funko':'Mattel', categoria:cat, subcategoria:sub, colecao:col, modelo:'', ano:2026, escala:cat==='Hot Wheels'?'1:64':'', classificacao:cls, condicaoProduto:'Novo', condicaoEmbalagem:'Lacrada perfeita', fornecedorId:f, ncm:'9503.00.99', custoAquisicao:custo, custoMedio:custo, preco, estoqueMin:mn, estoqueMax:mx, localizacao:loc, ativo:true, criadoEm:D(-82)}));
  const pid=s=>DB.produtos.find(p=>p.sku===s).id;
  const compras=[
    {numero:'C-0001', data:D(-80), rec:D(-76), f:'fo1', frete:25, itens:[['HW-0001',6,11.9],['HW-0002',5,11.9],['HW-0003',5,11.9],['HW-0004',4,11.9],['HW-0009',4,11.9],['HW-0005',2,39.9],['HW-0006',2,42]]},
    {numero:'C-0002', data:D(-78), rec:D(-77), f:'fo2', frete:0, itens:[['HW-0007',1,30],['HW-0008',3,20]]},
    {numero:'C-0003', data:D(-75), rec:D(-75), f:'fo3', frete:0, itens:[['FK-0001',2,89.9],['FK-0002',2,85],['FK-0003',1,110],['FK-0004',1,89.9]]},
    {numero:'C-0004', data:D(-72), rec:D(-68), f:'fo1', frete:0, itens:[['AC-0001',100,1.2]]},
    {numero:'C-0005', data:D(-22), rec:D(-18), f:'fo1', frete:15, itens:[['HW-0001',4,11.9],['HW-0003',3,11.9],['HW-0005',2,39.9]]},
    {numero:'C-0006', data:D(-24), rec:D(-21), f:'fo3', frete:0, itens:[['FK-0001',2,89.9],['FK-0002',1,85]]},
    {numero:'C-0007', data:D(-3), rec:null, f:'fo3', frete:0, itens:[['FK-0002',2,85],['FK-0003',1,110]]},
  ];
  compras.forEach((c,i)=>DB.compras.push({id:'cp'+(i+1), numero:c.numero, data:c.data, fornecedorId:c.f, status:c.rec?'recebida':'pedido', previsao:c.rec?null:D(4), frete:c.frete, outrosCustos:0, itens:c.itens.map(([s,q,cu])=>({produtoId:pid(s), qtd:q, custoUnit:cu}))}));
  // gera vendas dia a dia, só com o que havia em estoque (gerador fixo: o exemplo é sempre o mesmo)
  let seed=7; const rnd=()=>{ seed=(seed*9301+49297)%233280; return seed/233280; };
  const pesos={'HW-0001':5,'HW-0002':4,'HW-0003':4,'HW-0004':3,'HW-0009':2,'HW-0005':2,'HW-0006':1,'HW-0007':1,'HW-0008':2,'FK-0001':3,'FK-0002':3,'FK-0003':1,'FK-0004':0,'AC-0001':0};
  const clientes=['Rafael M.','Juliana S.','Carlos A.','Pedro H.','Marina L.','Lucas F.','Ana P.','Thiago R.','Bruna C.','Felipe O.','Gustavo T.','Camila V.'];
  let nVenda=0;
  for(let d=-80; d<=0; d++){
    const dia=D(d);
    DB.compras.filter(c=>{ const o=compras.find(x=>x.numero===c.numero); return o.rec===dia; }).forEach(c=>{
      const sub=c.itens.reduce((s,it)=>s+it.qtd*it.custoUnit,0);
      c.itens.forEach(it=>addMov({data:dia, produtoId:it.produtoId, tipo:'entrada_compra', qtd:it.qtd, custoUnit:round2(it.custoUnit+(sub?c.frete*(it.custoUnit/sub):0)), refTipo:'compra', refId:c.id, obs:'Compra '+c.numero}));
      c.dataRecebimento=dia;
    });
    rebuild();
    if(d>-74 && d<0){
      const nv = rnd()<0.55 ? (rnd()<0.25?2:1) : 0;
      for(let k=0;k<nv;k++){
        const cand=DB.produtos.filter(p=>(pesos[p.sku]||0)>0 && disponivelDe(p.id)>0);
        if(!cand.length) break;
        const tot=cand.reduce((s,p)=>s+pesos[p.sku],0); let r=rnd()*tot, p=cand[0]; for(const c of cand){ r-=pesos[c.sku]; if(r<=0){ p=c; break; } }
        const itens=[{produtoId:p.id, qtd:1, precoUnit:p.preco}];
        if(p.categoria==='Hot Wheels' && rnd()<0.35 && disponivelDe(pid('AC-0001'))>=2) itens.push({produtoId:pid('AC-0001'), qtd:2, precoUnit:4.9});
        const x=rnd(), canal = x<0.72?'ml': x<0.9?'shopee':'direta';
        nVenda++;
        const v={id:'vd'+nVenda, numero:'V-'+String(nVenda).padStart(4,'0'), data:dia, canal, pedidoCanal:canal==='ml'?'2000'+(81234567+nVenda*137):canal==='shopee'?'25'+(110000+nVenda*91):'', cliente:clientes[Math.floor(rnd()*clientes.length)], status:'reservada', itens};
        Object.assign(v, tarifasSugeridas(canal, itens)); DB.vendas.push(v); rebuild();
        if(d>=-2){ /* deixa as mais recentes como reservadas (a enviar) */ } else concluirVenda(v);
        rebuild();
      }
    }
  }
  // uma devolução
  const dv=DB.vendas.find(v=>v.status==='concluida' && v.data<D(-30));
  if(dv){ dv.itens.forEach(i=>addMov({data:addDays(dv.data,6), produtoId:i.produtoId, tipo:'devolucao', qtd:i.qtd, custoUnit:i.custoUnit, refTipo:'venda', refId:dv.id, obs:'Devolução '+dv.numero})); dv.status='devolvida'; }
  // uma perda
  addMov({data:D(-40), produtoId:pid('HW-0002'), tipo:'perda', qtd:1, custoUnit:12.13, refTipo:'manual', obs:'Blister amassado no transporte'});
  // pesquisas de concorrência
  const pq=[['HW-0001',[27.9,31.9,34.9]],['HW-0002',[22.9,26.9]],['HW-0003',[24.9,29.9,32.9]],['HW-0005',[84.9,99.9]],['HW-0007',[229.9,299.9,259.9]],['HW-0008',[49.9,64.9]],['HW-0009',[24.9,27.9]],['FK-0001',[139.9,159.9,169.9]],['FK-0002',[129.9,149.9]],['FK-0003',[199.9,249.9]]];
  const vend=['ColecionaBR','MiniCarsShop','PopStore','GarageDiecast','Geek Mania','Loja do Colecionador'];
  pq.forEach(([s,precos],i)=>precos.forEach((pr,j)=>DB.pesquisas.push({id:uid('pq'), produtoId:pid(s), data:D(-(5+i+j*9)), canal:j===1?'Shopee':'Mercado Livre', concorrente:vend[(i+j)%vend.length], condicao:'Lacrada perfeita', preco:pr, frete:pr<79?0:0, vendidos:Math.round(rnd()*80), link:''})));
  // despesas fixas mensais (business plan: DAS ~R$ 80 + marketing R$ 100)
  for(let m=-2;m<=0;m++){ const d=new Date(T+'T12:00:00'); d.setMonth(d.getMonth()+m); const ym=d.toISOString().slice(0,7);
    if(ym+'-20'<=T && ym+'-20'>=D(-80)) DB.lancamentos.push({id:uid('lc'), tipo:'despesa', data:ym+'-20', descricao:'DAS MEI — '+mesLabel(ym), valor:80});
    if(ym+'-05'<=T && ym+'-05'>=D(-80)) DB.lancamentos.push({id:uid('lc'), tipo:'despesa', data:ym+'-05', descricao:'Impulsionamento Instagram — '+mesLabel(ym), valor:100}); }
  DB.lancamentos.push({id:uid('lc'), tipo:'despesa', data:D(-79), descricao:'Embalagens iniciais (caixas, plástico bolha, etiquetas)', valor:200});
  saveAll(); state.periodo='90d'; refresh(); showToast('Dados de exemplo carregados');
}

/* ======================= INICIALIZAÇÃO ======================= */
(function init(){
  loadAll();
  try{ currentPageKey = localStorage.getItem(PREF+'pagina') || 'dashboard'; }catch(e){ currentPageKey='dashboard'; }
  if(!NAV_ITEMS.some(i=>i.key===currentPageKey)) currentPageKey='dashboard';
  document.getElementById('filterPeriodo').addEventListener('change', e=>{ state.periodo=e.target.value; if(state.periodo==='custom' && !state.customStart){ state.customStart=addDays(todayISO(),-29); state.customEnd=todayISO(); document.getElementById('tbCustomStart').value=state.customStart; document.getElementById('tbCustomEnd').value=state.customEnd; } refresh(); });
  ['tbCustomStart','tbCustomEnd'].forEach(id=>document.getElementById(id).addEventListener('change', e=>{ state[id==='tbCustomStart'?'customStart':'customEnd']=e.target.value; refresh(); }));
  let tm; document.getElementById('globalSearch').addEventListener('input', e=>{ clearTimeout(tm); tm=setTimeout(()=>{ state.search=e.target.value.trim(); refresh(); const g=document.getElementById('globalSearch'); g.focus(); }, 250); });
  const prof=document.getElementById('appProfile'), menu=document.getElementById('appProfileMenu');
  prof.addEventListener('click', e=>{ e.stopPropagation(); menu.classList.toggle('open'); });
  document.addEventListener('click', ()=>menu.classList.remove('open'));
  menu.querySelector('[data-go]').addEventListener('click', ()=>navigateTo('configuracoes'));
  document.getElementById('appBackupBtn').addEventListener('click', backupJSON);
  document.getElementById('tbBell').addEventListener('click', ()=>{ estUI.tab='baixo'; navigateTo('estoque'); });
  renderSidebarNav(); refresh();
  nuvemIniciar().then(trouxe=>{ if(trouxe) refresh(); });
})();
