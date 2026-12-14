/* =====================================================================
   Simulador de preço — do custo do produto ao preço final de venda,
   cobrindo tarifas do canal, impostos, embalagem, despesas fixas e o lucro desejado.
   ===================================================================== */
'use strict';

const SIM_CORES = {custo:'#14161d', canal:'#4b4f5c', frete:'#7c8090', imp:'#a9acb6', emb:'#c5c9d1', fixo:'#dcdee3', lucro:'#0f8a55'};
let simUI = null;

/* ---------- Catálogo do fornecedor (Barão Distribuidor) ----------
   catalogo_barao.json foi montado a partir dos catálogos online enviados pelo Marcos Souza (14/12/2026):
   preços unitários da tabela de SP. Condições: pedido mínimo R$ 1.500, 3,5% de desconto à vista, frete grátis. */
const FORN = { dados:null, erro:false, prom:null };
function fornCarregar(){
  if(!FORN.prom) FORN.prom = fetch('catalogo_barao.json').then(r=>{ if(!r.ok) throw new Error(r.status); return r.json(); })
    .then(d=>{ FORN.dados=d; return d; }).catch(()=>{ FORN.erro=true; return null; });
  return FORN.prom;
}
function fornChave(p){ return p.cod+'|'+p.cat; }
function fornItem(k){ return FORN.dados ? FORN.dados.produtos.find(p=>fornChave(p)===k) : null; }
function fornCusto(p, vista, partes){ const d=FORN.dados?FORN.dados.condicoes.descontoVista:0.035; return round2(p.valor*(1+(p.ipi||0)/100)*(vista?1-d:1)/Math.max(1,partes||1)); }
function fornQtd(p){ return p ? (p.qtd || fornQtdPacote(p.nome)) : 1; }
function fornQtdPacote(nome){ const m=String(nome).match(/(\d+)\s*(carros|carrinhos)/i)||String(nome).match(/pacote com\s*(\d+)/i); return m?parseInt(m[1],10):1; }

/* médias dos últimos 90 dias, para sugerir despesas fixas e volume quando o simulador abre pela primeira vez */
function simPadroes(){
  const ini=addDays(todayISO(),-90);
  const desp=DB.lancamentos.filter(l=>l.tipo==='despesa'&&l.data>=ini&&l.data<=todayISO()).reduce((s,l)=>s+(+l.valor||0),0);
  const unid=DB.vendas.filter(v=>v.status==='concluida'&&v.data>=ini).reduce((s,v)=>s+v.itens.reduce((a,i)=>a+(+i.qtd||0),0),0);
  const c=canalById('ml')||canaisAtivos()[0]||{id:'',comissaoPct:0,taxaFixa:0,limiteTaxaFixa:0,fretePadrao:0};
  return { produtoId:'', custo:0, canal:c.id, com:c.comissaoPct||0, taxa:c.taxaFixa||0, limite:c.limiteTaxaFixa||0, frete:c.fretePadrao||0,
    emb:DB.config.embalagemPadrao||0, imp:DB.config.impostoPct||0,
    fixo: DB.config.despesasFixasMes!=null ? DB.config.despesasFixasMes : (desp>0 ? round2(desp/3) : 200), unid: DB.config.vendasMes || (unid>0 ? Math.max(1,Math.round(unid/3)) : 20), margem: DB.config.lucroDesejado!=null ? DB.config.lucroDesejado : 0.15, teste:0, forn:'', vista:true, partes:1, kitV2:1, valoresB1412:1, picpay1412:1 };
}
function simCarregar(){
  if(simUI) return simUI;
  let salvo=null; try{ salvo=JSON.parse(localStorage.getItem(PREF+'simulador')||'null'); }catch(e){}
  simUI=Object.assign(simPadroes(), salvo||{});
  if(salvo && !salvo.kitV2) simUI.kitV2=0;
  if(salvo && !salvo.valoresB1412 && DB.config.valoresReais1412){ const p=simPadroes(); ['canal','com','taxa','limite','frete','emb','imp','fixo','unid','margem'].forEach(k=>simUI[k]=p[k]); simUI.valoresB1412=1; simGuardar(); }
  if(salvo && !salvo.picpay1412 && DB.config.picpay1412){ if(simUI.canal==='direta' && Math.abs(simUI.com-0.05)<1e-9) simUI.com=0; simUI.picpay1412=1; simGuardar(); }
  return simUI;
}
function simGuardar(){ try{ localStorage.setItem(PREF+'simulador', JSON.stringify(simUI)); }catch(e){} }

/* composição de um preço P com os parâmetros s */
function simAplicar(P, s){
  const fixoU = s.unid>0 ? s.fixo/s.unid : 0;
  const abaixo = !s.limite || P < s.limite;
  const taxa = s.taxa && abaixo ? s.taxa : 0;
  const frete = s.frete && (!abaixo || !s.limite) ? s.frete : 0;
  const com = P*s.com, imp = P*s.imp;
  const mc = P - com - taxa - frete - imp - s.custo - s.emb;
  const lucro = mc - fixoU;
  return {P, com, taxa, frete, imp, custo:s.custo, emb:s.emb, fixoU, mc, lucro, lucroPct: P? lucro/P : null, mcPct: P? mc/P : null};
}
/* menor preço com lucro igual a m (fração do preço) depois de tudo */
function simResolver(s, m){
  const k = 1 - s.com - s.imp - m;
  if(k<=0) return null;
  const base = s.custo + s.emb + (s.unid>0 ? s.fixo/s.unid : 0);
  if(!s.limite) return (base + (s.taxa||0) + (s.frete||0))/k;
  const abaixo = (base + (s.taxa||0))/k;
  if(abaixo < s.limite) return abaixo;
  return Math.max((base + (s.frete||0))/k, s.limite);
}
function simSugerido(s){
  const exato=simResolver(s, s.margem); if(exato===null) return null;
  let r=precoComercial(exato);
  // o arredondamento pode cruzar o limite do frete grátis e baixar o lucro: refaz pela faixa de cima
  if(s.limite && simAplicar(r,s).lucroPct < s.margem-1e-9){ const k=1-s.com-s.imp-s.margem; r=precoComercial(Math.max((s.custo+s.emb+(s.unid>0?s.fixo/s.unid:0)+(s.frete||0))/k, s.limite)); }
  return {exato, preco:r};
}

function renderSimulador(el){
  const s=simCarregar();
  const prods=DB.produtos.filter(p=>p.ativo!==false).sort((a,b)=>a.nome.localeCompare(b.nome));
  const canais=canaisAtivos();
  const m=v=>fmtMoneyInput(v), pc=v=>String(round2((v||0)*100)).replace('.',',');
  const campo=(id,label,val,tipo,hint)=>`<div class="form-field"><label>${label}</label><input type="text" id="${id}" ${tipo==='money'?'data-money="1" inputmode="numeric" placeholder="R$ 0,00"':tipo==='pct'?'inputmode="decimal" placeholder="0,0"':'inputmode="numeric" placeholder="0"'} value="${esc(tipo==='money'?m(val):tipo==='pct'?pc(val):String(val||''))}">${hint?`<span class="zc-hint">${hint}</span>`:''}</div>`;
  el.innerHTML=pageHead('Simulador de preço','Informe o custo, as despesas fixas e o lucro que você quer. O simulador mostra o preço final que cobre tudo e ainda deixa lucro.')+
  `<div class="row-62-38">
    <div class="panel"><div class="subpanel-header"><div class="subpanel-title">Dados da simulação</div><span class="subpanel-link" id="smReset">Restaurar padrões</span></div>
      <div class="subpanel-body padded">
        <div class="zc-sec" style="margin-top:0;">Fornecedor: Barão Distribuidor</div>
        <div class="form-grid cols-3">
          <div class="form-field" style="grid-column:span 2;"><label>Produto do catálogo (opcional)</label><select id="smForn"><option value="">${FORN.dados?'Escolha um carrinho do catálogo':FORN.erro?'Catálogo indisponível':'Carregando catálogo…'}</option>${FORN.dados?(()=>{ const col=FORN.dados.produtos.filter(p=>p.col||fornChave(p)===s.forn); const cats=[...new Set(col.map(p=>p.cat))]; return cats.map(c=>`<optgroup label="${esc(c)}">${col.filter(p=>p.cat===c).map(p=>`<option value="${esc(fornChave(p))}" ${fornChave(p)===s.forn?'selected':''}>${esc(p.nome)} · ${fmtCurrency(p.valor)}${fornQtd(p)>1?` · ${fornQtd(p)} carros (${fmtCurrency(p.valor/fornQtd(p))}/un.)`:''}</option>`).join('')}</optgroup>`).join(''); })():''}</select><span class="zc-hint" id="smFornInfo">Preço de tabela SP; o custo vai para o campo abaixo</span></div>
          ${campo('smPartes','Vender separado em',s.partes,'num','Kits já vêm divididos pelo nº de carros. Use 1 para vender o kit fechado')}
          <div class="form-field"><label>Pagamento</label><label style="display:flex;align-items:center;gap:8px;font-weight:500;color:var(--text-primary);height:36px;"><input type="checkbox" id="smVista" ${s.vista?'checked':''}> À vista (−3,5%)</label></div>
        </div>
        <div class="zc-sec">Produto</div>
        <div class="form-grid">
          ${prods.length?`<div class="form-field"><label>Produto cadastrado (opcional)</label><select id="smProd"><option value="">Simular um produto novo</option>${prods.map(p=>`<option value="${p.id}" ${p.id===s.produtoId?'selected':''}>${esc(p.sku+' · '+p.nome)}</option>`).join('')}</select><span class="zc-hint">Traz o custo médio do produto</span></div>`:`<input type="hidden" id="smProd" value="">`}
          ${campo('smCusto','Custo do produto (por unidade)',s.custo,'money','Preço pago ao fornecedor + frete da compra')}
        </div>
        <div class="zc-sec">Canal de venda</div>
        <div class="form-grid cols-3">
          <div class="form-field"><label>Canal</label><select id="smCanal">${canais.map(c=>`<option value="${c.id}" ${c.id===s.canal?'selected':''}>${esc(c.nome)}</option>`).join('')}<option value="" ${!s.canal?'selected':''}>Personalizado</option></select></div>
          ${campo('smCom','Comissão do canal (%)',s.com,'pct')}
          ${campo('smTaxa','Tarifa fixa por unidade',s.taxa,'money')}
          ${campo('smLimite','Tarifa fixa só abaixo de',s.limite,'money','0 = cobra sempre')}
          ${campo('smFrete','Frete pago por você',s.frete,'money','Acima do limite (frete grátis)')}
          ${campo('smImp','Impostos sobre a venda (%)',s.imp,'pct','MEI: 0%')}
        </div>
        <div class="zc-sec">Despesas fixas e lucro</div>
        <div class="form-grid cols-3">
          ${campo('smEmb','Embalagem por unidade',s.emb,'money')}
          ${campo('smFixo','Despesas fixas do mês',s.fixo,'money','DAS, marketing, internet, ferramentas')}
          ${campo('smUnid','Unidades vendidas por mês',s.unid,'num','Divide as despesas fixas entre as vendas')}
          ${campo('smMargem','Lucro desejado (% do preço)',s.margem,'pct','Lucro limpo, depois de tudo')}
          ${campo('smTeste','Testar um preço (opcional)',s.teste||'','money','Veja o lucro de um preço seu')}
        </div>
      </div>
    </div>
    <div id="smRes"></div>
  </div>
  <div id="smCanais"></div>
`;
  el.querySelectorAll('input[data-money]').forEach(bindMoneyEl);

  const ler=()=>{
    const g=id=>document.getElementById(id).value;
    Object.assign(s,{ produtoId:g('smProd'), canal:g('smCanal'), custo:parseMoney(g('smCusto'))||0, com:parsePctInput(g('smCom')), taxa:parseMoney(g('smTaxa'))||0,
      limite:parseMoney(g('smLimite'))||0, frete:parseMoney(g('smFrete'))||0, imp:parsePctInput(g('smImp')), emb:parseMoney(g('smEmb'))||0,
      fixo:parseMoney(g('smFixo'))||0, unid:Math.max(0,Math.round(parseNum(g('smUnid')))), margem:parsePctInput(g('smMargem')), teste:parseMoney(g('smTeste'))||0,
      forn:g('smForn')||(FORN.dados?'':s.forn), vista:document.getElementById('smVista').checked, partes:Math.max(1,Math.round(parseNum(g('smPartes')))||1) });
    simGuardar(); mostrar();
  };
  el.querySelectorAll('#content input').forEach(i=>i.addEventListener('input', ler));
  document.getElementById('smProd').addEventListener('change', e=>{
    const p=byId('produtos', e.target.value);
    if(p){ document.getElementById('smForn').value=''; document.getElementById('smFornInfo').textContent='Preço de tabela SP; o custo vai para o campo abaixo'; }
    if(p){ document.getElementById('smCusto').value=fmtMoneyInput(round2(custoMedioDe(p)||p.custoAquisicao||0)); }
    ler();
  });
  document.getElementById('smCanal').addEventListener('change', e=>{
    const c=canalById(e.target.value);
    if(c){ document.getElementById('smCom').value=pc(c.comissaoPct); document.getElementById('smTaxa').value=m(c.taxaFixa||0); document.getElementById('smLimite').value=m(c.limiteTaxaFixa||0); document.getElementById('smFrete').value=m(c.fretePadrao||0); }
    ler();
  });
  const custoDoForn=()=>{ const it=fornItem(document.getElementById('smForn').value); if(!it) return;
    const partes=Math.max(1,Math.round(parseNum(document.getElementById('smPartes').value))||1), vista=document.getElementById('smVista').checked;
    document.getElementById('smCusto').value=fmtMoneyInput(fornCusto(it, vista, partes));
    const n=fornQtd(it);
    document.getElementById('smFornInfo').textContent=`${n>1?`Kit com ${n} carros: `:''}tabela ${fmtCurrency(it.valor)}${vista?' − 3,5% à vista':''}${partes>1?` ÷ ${partes}`:''} = ${fmtCurrency(fornCusto(it,vista,partes))}${partes>1?' por unidade':''} · caixa com ${it.cx||'?'} un. · ${it.cat}, pág. ${it.pg}${n>1&&partes===1?` · vendendo o kit fechado`:''}`; };
  document.getElementById('smForn').addEventListener('change', ()=>{ document.getElementById('smPartes').value=String(fornQtd(fornItem(document.getElementById('smForn').value))); const pr=document.getElementById('smProd'); if(pr.tagName==='SELECT') pr.value=''; custoDoForn(); ler(); });
  ['smPartes','smVista'].forEach(id=>document.getElementById(id).addEventListener(id==='smVista'?'change':'input', ()=>{ custoDoForn(); ler(); }));
  if(s.forn && FORN.dados){
    const it0=fornItem(s.forn);
    if(it0 && !s.kitV2){ s.kitV2=1; if(fornQtd(it0)>1 && s.partes===1){ s.partes=fornQtd(it0); document.getElementById('smPartes').value=String(s.partes); } simGuardar(); }
    custoDoForn(); s.custo=parseMoney(document.getElementById('smCusto').value)||0;
  }
  if(!FORN.dados && !FORN.erro) fornCarregar().then(()=>{ if(currentSimEl===el && document.body.contains(el)) refresh(); });
  currentSimEl=el;

  document.getElementById('smReset').onclick=()=>{ simUI=simPadroes(); simGuardar(); refresh(); };

  function mostrar(){
    const res=document.getElementById('smRes'), cmp=document.getElementById('smCanais');
    const eq=simResolver(s,0), sg=simSugerido(s);
    if(!s.custo){ res.innerHTML=`<div class="panel"><div class="subpanel-header"><div class="subpanel-title">Resultado</div></div><div class="subpanel-body padded"><p class="cell-muted" style="margin:0;">Informe o custo do produto para ver o preço.</p></div></div>`; cmp.innerHTML=''; return; }
    if(!sg){ res.innerHTML=`<div class="panel"><div class="subpanel-header"><div class="subpanel-title">Resultado</div></div><div class="subpanel-body padded"><p style="margin:0;color:#d5291f;">Comissão + impostos + lucro somam 100% ou mais do preço: não existe preço que feche a conta. Diminua o lucro desejado.</p></div></div>`; cmp.innerHTML=''; return; }
    const r=simAplicar(sg.preco,s), e0=eq?simAplicar(eq,s):null;
    const linhas=[['Preço de venda',r.P,1],['(−) Comissão do canal',-r.com],['(−) Tarifa fixa',-r.taxa],['(−) Frete pago por você',-r.frete],['(−) Impostos',-r.imp],['(−) Custo do produto',-r.custo],['(−) Embalagem',-r.emb],['= Margem de contribuição',r.mc,1],['(−) Despesas fixas por unidade',-r.fixoU],['= Lucro por unidade',r.lucro,1]];
    const partes=[['Custo do produto',r.custo,'custo'],['Comissão e tarifa',r.com+r.taxa,'canal'],['Frete',r.frete,'frete'],['Impostos',r.imp,'imp'],['Embalagem',r.emb,'emb'],['Despesas fixas',r.fixoU,'fixo'],['Lucro',Math.max(0,r.lucro),'lucro']].filter(x=>x[1]>0.004);
    const tot=partes.reduce((a,x)=>a+x[1],0)||1;
    const p=byId('produtos', s.produtoId);
    const atual = p&&p.preco ? simAplicar(p.preco,s) : null;
    const teste = s.teste ? simAplicar(s.teste,s) : null;
    const mcU=r.mc, cobrir = mcU>0 ? Math.ceil(s.fixo/mcU) : null;
    const it=FORN.dados&&s.forn?fornItem(s.forn):null, nK=it?fornQtd(it):1, nV=Math.max(1,s.partes||1);
    const cartao = it ? `<div class="zc-sum" style="margin-top:0;margin-bottom:14px;">
        <div style="font-weight:600;margin-bottom:6px;">${esc(it.nome)}</div>
        ${nK>1?`<div class="row"><span>Vem no kit</span><b>${nK} carros</b></div>`:''}
        <div class="row"><span>Preço de tabela${nK>1?' do kit':''}</span><span>${fmtCurrency(it.valor)}</span></div>
        ${s.vista?`<div class="row"><span>Pago à vista (−3,5%)</span><span>${fmtCurrency(fornCusto(it,true,1))}</span></div>`:''}
        <div class="row b"><span>Custo por ${nV>1?'carro':'unidade vendida'}</span><span>${fmtCurrency(fornCusto(it,s.vista,nV))}</span></div>
        ${nV>1?`<div class="row"><span>Vendendo os ${nV}: faturamento / lucro do kit</span><span>${fmtCurrency(r.P*nV)} / <b style="color:${r.lucro<0?'#d5291f':'#0f8a55'};">${fmtCurrency(r.lucro*nV)}</b></span></div>`:''}
        <div class="cell-muted" style="font-size:11.5px;margin-top:6px;">Caixa com ${it.cx||'?'} un. · ${esc(it.cat)}, pág. ${it.pg} · cód. ${esc(it.cod)}<br>Barão: pedido mínimo ${fmtCurrency(FORN.dados.condicoes.pedidoMinimo)}, frete grátis</div>
      </div>` : '';
    res.innerHTML=`<div class="panel"><div class="subpanel-header"><div class="subpanel-title">Preço final sugerido${nV>1&&it?' por carro':''}</div></div><div class="subpanel-body padded">${cartao}
      <div style="display:flex;align-items:baseline;gap:12px;flex-wrap:wrap;"><div style="font-size:34px;font-weight:700;letter-spacing:-.02em;line-height:1.1;">${fmtCurrency(r.P)}</div><div class="cell-muted">lucro de ${fmtCurrency(r.lucro)} por unidade (${fmtPct(r.lucroPct)})</div></div>
      <div class="cell-muted" style="font-size:12px;margin-top:4px;">Valor exato ${fmtCurrency(sg.exato)}, arredondado para terminar em ,90.</div>
      <div style="display:flex;height:16px;border-radius:4px;overflow:hidden;margin:14px 0 8px;">${partes.map(x=>`<div title="${esc(x[0])}: ${fmtCurrency(x[1])}" style="width:${(x[1]/tot*100).toFixed(2)}%;background:${SIM_CORES[x[2]]};"></div>`).join('')}</div>
      <div style="display:flex;flex-wrap:wrap;gap:4px 14px;font-size:11.5px;">${partes.map(x=>`<span style="display:inline-flex;align-items:center;gap:5px;"><i style="width:9px;height:9px;border-radius:2px;background:${SIM_CORES[x[2]]};display:inline-block;${x[2]==='fixo'?'border:1px solid #c5c9d1;':''}"></i>${esc(x[0])} ${fmtPct(x[1]/r.P,0)}</span>`).join('')}</div>
      <div class="zc-sum">${linhas.filter(([l,v,b])=>b||Math.abs(v)>0.004).map(([l,v,b])=>`<div class="row${b&&l!=='Preço de venda'?' b':''}"><span>${l}</span><span style="${l.startsWith('= Lucro')?`color:${v<0?'#d5291f':'#0f8a55'};`:''}">${fmtCurrency(v)}</span></div>`).join('')}</div>
      <div class="zc-sum">
        <div class="row"><span>Preço mínimo (lucro zero, cobre tudo)</span><b>${e0?fmtCurrency(e0.P):'—'}</b></div>
        <div class="row"><span>Lucro no mês com ${fmtNum(s.unid)} unidades</span><b>${fmtCurrency(r.lucro*s.unid)}</b></div>
        <div class="row"><span>Vendas no mês para pagar as despesas fixas</span><b>${cobrir!==null?fmtNum(cobrir)+' unidades':'—'}</b></div>
      </div>
      ${teste?`<div class="zc-sum"><div class="row b" style="border-top:0;margin-top:0;padding-top:0;"><span>Testando ${fmtCurrency(teste.P)}</span><span style="color:${teste.lucro<0?'#d5291f':'#0f8a55'};">${teste.lucro<0?'prejuízo':'lucro'} de ${fmtCurrency(Math.abs(teste.lucro))} (${fmtPct(teste.lucroPct)})</span></div></div>`:''}
      ${atual?`<div class="zc-sum"><div class="row"><span>Preço atual de ${esc(p.nome)}</span><b>${fmtCurrency(p.preco)}</b></div><div class="row"><span>Lucro por unidade no preço atual</span><span style="color:${atual.lucro<0?'#d5291f':'inherit'};">${fmtCurrency(atual.lucro)} (${fmtPct(atual.lucroPct)})</span></div>${round2(p.preco)!==round2(r.P)?`<div style="margin-top:8px;"><button class="btn btn-dark" id="smAplicar">Usar ${fmtCurrency(r.P)} como preço do produto</button></div>`:''}</div>`:''}
    </div></div>`;
    const ap=document.getElementById('smAplicar');
    if(ap) ap.onclick=async()=>{ if(!(await confirmar(`Trocar o preço de "${p.nome}" de ${fmtCurrency(p.preco)} para ${fmtCurrency(r.P)}?`))) return; p.preco=r.P; save('produtos'); showToast('Preço atualizado'); mostrar(); };
    const lst=canais.map(c=>{ const t=Object.assign({},s,{com:c.comissaoPct||0,taxa:c.taxaFixa||0,limite:c.limiteTaxaFixa||0,frete:c.fretePadrao||0}); const e=simResolver(t,0), g=simSugerido(t); const a=g?simAplicar(g.preco,t):null; return {c,e,g,a}; });
    cmp.innerHTML=`<div class="panel"><div class="subpanel-header"><div class="subpanel-title">O mesmo produto em cada canal</div><span class="cell-muted" style="font-size:11.5px;">mesmo custo, despesas e lucro desejado</span></div>`+
      tableHTML([
        {label:'Canal', html:x=>`<b>${esc(x.c.nome)}</b>${x.c.id===s.canal?' '+badge('Simulado','blue'):''}`},
        {label:'Tarifas do canal', get:x=>`${fmtPct(x.c.comissaoPct)}${x.c.taxaFixa?' + '+fmtCurrency(x.c.taxaFixa)+(x.c.limiteTaxaFixa?' abaixo de '+fmtCurrency(x.c.limiteTaxaFixa):''):''}${x.c.fretePadrao?' · frete '+fmtCurrency(x.c.fretePadrao):''}`},
        {label:'Preço mínimo', r:1, get:x=>x.e?fmtCurrency(x.e):'—'},
        {label:'Preço sugerido', r:1, html:x=>x.g?`<b>${fmtCurrency(x.g.preco)}</b>`:'—'},
        {label:'Lucro por unidade', r:1, get:x=>x.a?fmtCurrency(x.a.lucro):'—'},
        {label:'Lucro %', r:1, get:x=>x.a?fmtPct(x.a.lucroPct):'—'},
      ], lst)+`</div>`;
  }
  mostrar();
}
let currentSimEl=null;
