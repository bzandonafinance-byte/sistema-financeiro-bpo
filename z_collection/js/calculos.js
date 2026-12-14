/* =====================================================================
   calculos.js — regras de negócio (estoque, custo médio, vendas, preço)

   Definições usadas em todo o sistema:
   - Receita bruta      = soma de quantidade × preço das vendas concluídas
   - Impostos           = alíquota sobre a receita (MEI: 0; o DAS fixo entra em despesas)
   - Receita líquida    = receita bruta − impostos
   - CMV                = quantidade × custo médio do produto no momento da venda
   - Margem bruta       = receita líquida − CMV
   - Custos variáveis   = comissão + tarifa fixa do canal + frete pago pelo vendedor + embalagem
   - Margem de contribuição = margem bruta − custos variáveis
   ===================================================================== */
'use strict';

/* ---------------- período (filtro da barra superior) ---------------- */
const PERIODOS = [
  {v:'30d', l:'Últimos 30 dias'}, {v:'mes', l:'Mês atual'}, {v:'mes_ant', l:'Mês anterior'},
  {v:'90d', l:'Últimos 90 dias'}, {v:'ano', l:'Ano atual'}, {v:'tudo', l:'Todo o período'}, {v:'custom', l:'Personalizado'},
];
const state = { periodo:'30d', customStart:'', customEnd:'', search:'' };
function periodoRange(){
  const t=todayISO(), y=t.slice(0,4), m=t.slice(0,7);
  switch(state.periodo){
    case '30d': return [addDays(t,-29), t];
    case '90d': return [addDays(t,-89), t];
    case 'mes': return [m+'-01', t];
    case 'mes_ant': { const d=new Date(m+'-01T12:00:00'); d.setDate(0); const e=d.toISOString().slice(0,10); return [e.slice(0,7)+'-01', e]; }
    case 'ano': return [y+'-01-01', t];
    case 'custom': return [state.customStart||'2000-01-01', state.customEnd||t];
    default: return ['2000-01-01', '2999-12-31'];
  }
}
function periodoDias(){ const [a,b]=periodoRange(); if(state.periodo==='tudo'){ const first=[...DB.vendas.map(v=>v.data),...DB.movimentos.map(m=>m.data)].sort()[0]||todayISO(); return Math.max(1, daysBetween(first, todayISO())+1); } return Math.max(1, daysBetween(a, b>todayISO()?todayISO():b)+1); }
function inPeriodo(iso){ const [a,b]=periodoRange(); return iso>=a && iso<=b; }
function periodoLabel(){ const p=PERIODOS.find(x=>x.v===state.periodo); if(state.periodo==='custom'){ const [a,b]=periodoRange(); return `Período: ${fmtDateBR(a)} a ${fmtDateBR(b)}`; } return 'Período: '+(p?p.l:''); }

/* ---------------- canais e categorias ---------------- */
function canalById(id){ return DB.config.canais.find(c=>c.id===id); }
function canalNome(id){ const c=canalById(id); return c?c.nome:(id||'—'); }
function canaisAtivos(){ return DB.config.canais.filter(c=>c.ativo!==false); }
function categoriaCfg(nome){ return DB.config.categorias.find(c=>c.nome===nome); }
function fornecedorNome(id){ const f=byId('fornecedores', id); return f?f.nome:'—'; }

/* ---------------- movimentações e saldo ---------------- */
const TIPOS_MOV = {
  entrada_compra:{l:'Entrada por compra', s:+1, g:'entrada'},
  entrada_avulsa:{l:'Entrada avulsa', s:+1, g:'entrada'},
  devolucao:{l:'Devolução de cliente', s:+1, g:'entrada'},
  ajuste_mais:{l:'Ajuste de inventário (+)', s:+1, g:'ajuste'},
  saida_venda:{l:'Saída por venda', s:-1, g:'saida'},
  perda:{l:'Perda / avaria', s:-1, g:'saida'},
  uso_interno:{l:'Brinde / uso interno', s:-1, g:'saida'},
  ajuste_menos:{l:'Ajuste de inventário (−)', s:-1, g:'ajuste'},
};
function movSinal(m){ return (TIPOS_MOV[m.tipo]||{s:0}).s; }
function movOrd(a,b){ return a.data<b.data?-1:a.data>b.data?1:(a.seq||0)-(b.seq||0); }
function addMov(m){ m.id=uid('mv'); m.seq=Date.now()+Math.random(); DB.movimentos.push(m); return m; }

/* índices de estoque recalculados a cada alteração (rápido para centenas de produtos) */
let IDX = null;
function rebuild(){
  const saldo={}, reservado={}, ultVenda={}, ultEntrada={}, cmp={};
  DB.produtos.forEach(p=>{ saldo[p.id]=0; reservado[p.id]=0; cmp[p.id]=0; });
  // custo médio ponderado, em ordem cronológica
  const q={};
  [...DB.movimentos].sort(movOrd).forEach(m=>{
    const id=m.produtoId; if(!(id in saldo)) return;
    const s=movSinal(m), qt=Number(m.qtd)||0;
    q[id]=q[id]||0;
    if(s>0){
      const custo = (m.tipo==='entrada_compra'||m.tipo==='entrada_avulsa') ? Number(m.custoUnit)||0 : (Number(m.custoUnit)||cmp[id]);
      const novo = q[id]+qt;
      cmp[id] = novo>0 ? ((Math.max(q[id],0)*cmp[id]) + qt*custo)/(Math.max(q[id],0)+qt) : custo;
      q[id] = novo;
      if(m.tipo!=='devolucao') ultEntrada[id] = m.data > (ultEntrada[id]||'') ? m.data : ultEntrada[id];
    } else {
      q[id] -= qt;
      if(m.tipo==='saida_venda') ultVenda[id] = m.data > (ultVenda[id]||'') ? m.data : ultVenda[id];
    }
    saldo[id] = q[id];
  });
  DB.vendas.filter(v=>v.status==='reservada').forEach(v=>v.itens.forEach(it=>{ if(it.produtoId in reservado) reservado[it.produtoId]+=Number(it.qtd)||0; }));
  DB.produtos.forEach(p=>{ p.custoMedio = round2(cmp[p.id] || p.custoAquisicao || 0); });
  IDX = {saldo, reservado, ultVenda, ultEntrada};
}
function saldoDe(id){ return IDX.saldo[id]||0; }
function reservadoDe(id){ return IDX.reservado[id]||0; }
function disponivelDe(id){ return saldoDe(id)-reservadoDe(id); }
function custoMedioDe(p){ return Number(p.custoMedio)||Number(p.custoAquisicao)||0; }
function diasSemVenda(p){
  const ref = IDX.ultVenda[p.id] || IDX.ultEntrada[p.id] || (p.criadoEm||todayISO()).slice(0,10);
  return daysBetween(ref, todayISO());
}
function statusEstoque(p){
  const s=saldoDe(p.id);
  if(s<=0) return {k:'sem', l:'Sem estoque', c:'red'};
  if(s>0 && diasSemVenda(p)>DB.config.diasParado) return {k:'parado', l:'Parado', c:'gray'};
  if(p.estoqueMin!=='' && p.estoqueMin!=null && s<Number(p.estoqueMin)) return {k:'baixo', l:'Abaixo do mínimo', c:'amber'};
  if(p.estoqueMax && s>Number(p.estoqueMax)) return {k:'acima', l:'Acima do máximo', c:'blue'};
  return {k:'ok', l:'Normal', c:'green'};
}

/* ---------------- vendas ---------------- */
function vendaBruta(v){ return v.itens.reduce((s,it)=>s+(Number(it.qtd)||0)*(Number(it.precoUnit)||0),0); }
function vendaCMV(v){ return v.itens.reduce((s,it)=>s+(Number(it.qtd)||0)*(Number(it.custoUnit)||0),0); }
function vendaResumo(v){
  const bruta=vendaBruta(v), imp=Number(v.imposto)||0, liq=bruta-imp, cmv=vendaCMV(v);
  const com=(Number(v.comissao)||0)+(Number(v.taxaFixa)||0), fr=Number(v.freteVendedor)||0, emb=Number(v.embalagem)||0;
  const mb=liq-cmv, mc=mb-com-fr-emb;
  return {bruta, imp, liq, cmv, com, fr, emb, mb, mc, unid:v.itens.reduce((s,it)=>s+(Number(it.qtd)||0),0)};
}
/* tarifas sugeridas para uma venda, a partir do canal */
function tarifasSugeridas(canalId, itens){
  const c=canalById(canalId)||{comissaoPct:0,taxaFixa:0,limiteTaxaFixa:0,fretePadrao:0};
  itens=itens.filter(it=>it.produtoId);
  let bruta=0, taxa=0;
  itens.forEach(it=>{ const q=Number(it.qtd)||0, p=Number(it.precoUnit)||0; bruta+=q*p; if(c.taxaFixa && (!c.limiteTaxaFixa || p<c.limiteTaxaFixa)) taxa+=q*c.taxaFixa; });
  const maxPreco = Math.max(0,...itens.map(it=>Number(it.precoUnit)||0));
  const frete = c.fretePadrao && (!c.limiteTaxaFixa || maxPreco>=c.limiteTaxaFixa || bruta>=c.limiteTaxaFixa) ? c.fretePadrao : 0;
  return { comissao:round2(bruta*c.comissaoPct), taxaFixa:round2(taxa), freteVendedor:round2(frete), embalagem:itens.length?DB.config.embalagemPadrao:0, imposto:round2(bruta*(DB.config.impostoPct||0)) };
}
/* linhas de item vendidas (concluídas) com rateio dos custos da venda por item */
function linhasVendidas(filtro){
  const out=[];
  DB.vendas.filter(v=>v.status==='concluida' && inPeriodo(v.data) && (!filtro.canal || v.canal===filtro.canal)).forEach(v=>{
    const r=vendaResumo(v); const base=r.bruta||1;
    v.itens.forEach(it=>{
      const p=byId('produtos', it.produtoId); if(!p) return;
      if(filtro.categoria && p.categoria!==filtro.categoria) return;
      if(filtro.fornecedor && p.fornecedorId!==filtro.fornecedor) return;
      if(filtro.produto && p.id!==filtro.produto) return;
      const bruta=(Number(it.qtd)||0)*(Number(it.precoUnit)||0), w=bruta/base;
      const imp=r.imp*w, liq=bruta-imp, cmv=(Number(it.qtd)||0)*(Number(it.custoUnit)||0);
      const com=r.com*w, fr=r.fr*w, emb=r.emb*w, mb=liq-cmv, mc=mb-com-fr-emb;
      out.push({venda:v, p, data:v.data, canal:v.canal, unid:Number(it.qtd)||0, bruta, imp, liq, cmv, com, fr, emb, mb, mc});
    });
  });
  return out;
}
function agrupar(linhas, keyFn, labelFn){
  const m=new Map();
  linhas.forEach(l=>{ const k=keyFn(l); if(!m.has(k)) m.set(k,{key:k, label:labelFn(l), unid:0,bruta:0,imp:0,liq:0,cmv:0,com:0,fr:0,emb:0,mb:0,mc:0,pedidos:new Set()}); const g=m.get(k); ['unid','bruta','imp','liq','cmv','com','fr','emb','mb','mc'].forEach(f=>g[f]+=l[f]); g.pedidos.add(l.venda.id); });
  return [...m.values()].map(g=>Object.assign(g,{mbPct:g.liq?g.mb/g.liq:null, mcPct:g.bruta?g.mc/g.bruta:null, nPed:g.pedidos.size}));
}
function somar(linhas){ return agrupar(linhas, ()=>'t', ()=>'Total')[0] || {unid:0,bruta:0,imp:0,liq:0,cmv:0,com:0,fr:0,emb:0,mb:0,mc:0,mbPct:null,mcPct:null,nPed:0}; }

/* ---------------- precificação ---------------- */
/* Contribuição unitária de um preço P num canal:
   P − P×(comissão + imposto) − tarifa fixa (se P < limite) − frete do vendedor (se P ≥ limite) − custo − embalagem */
function contribUnit(P, custo, canal){
  const c=canal||{comissaoPct:0,taxaFixa:0,limiteTaxaFixa:0,fretePadrao:0};
  const abaixo = !c.limiteTaxaFixa || P < c.limiteTaxaFixa;
  const taxa = c.taxaFixa && abaixo ? c.taxaFixa : 0;
  const frete = c.fretePadrao && !abaixo ? c.fretePadrao : (c.fretePadrao && !c.limiteTaxaFixa ? c.fretePadrao : 0);
  const imp = P*(DB.config.impostoPct||0), com=P*c.comissaoPct, emb=DB.config.embalagemPadrao;
  const mc = P - com - imp - taxa - frete - custo - emb;
  return {P, com, imp, taxa, frete, emb, custo, mc, mcPct: P? mc/P : null};
}
/* menor preço que atinge a margem m (contribuição/preço) */
function precoParaMargem(custo, canal, m){
  const c=canal||{comissaoPct:0,taxaFixa:0,limiteTaxaFixa:0,fretePadrao:0};
  const k = 1 - c.comissaoPct - (DB.config.impostoPct||0) - m;
  if(k<=0) return null;
  const emb=DB.config.embalagemPadrao;
  if(!c.limiteTaxaFixa) return round2((custo+emb+(c.taxaFixa||0)+(c.fretePadrao||0))/k);
  const abaixo=(custo+emb+(c.taxaFixa||0))/k;            // faixa com tarifa fixa
  if(abaixo < c.limiteTaxaFixa) return round2(abaixo);
  const acima=(custo+emb+(c.fretePadrao||0))/k;          // faixa com frete do vendedor
  return round2(Math.max(acima, c.limiteTaxaFixa));
}
/* arredonda para preço comercial terminado em ,90 */
function precoComercial(v){ if(!v) return v; const r=Math.ceil(v)-0.10; return round2(r<v? r+1 : r); }

/* ---------------- concorrência ---------------- */
function concorrenciaDe(pid){
  const regs=DB.pesquisas.filter(r=>r.produtoId===pid);
  if(!regs.length) return null;
  const tot=regs.map(r=>(Number(r.preco)||0)+(Number(r.frete)||0));
  return {n:regs.length, min:Math.min(...tot), max:Math.max(...tot), med:tot.reduce((a,b)=>a+b,0)/tot.length, ult:regs.map(r=>r.data).sort().slice(-1)[0]};
}

/* ---------------- capital ---------------- */
function capital(){
  const C=DB.config;
  const aportes=DB.lancamentos.filter(l=>l.tipo==='aporte').reduce((s,l)=>s+(+l.valor||0),0);
  const retiradas=DB.lancamentos.filter(l=>l.tipo==='retirada').reduce((s,l)=>s+(+l.valor||0),0);
  const despesas=DB.lancamentos.filter(l=>l.tipo==='despesa').reduce((s,l)=>s+(+l.valor||0),0);
  const compraTotal=c=>c.itens.reduce((s,it)=>s+(+it.qtd||0)*(+it.custoUnit||0),0)+(+c.frete||0)+(+c.outrosCustos||0);
  const comprasRecebidas=DB.compras.filter(c=>c.status==='recebida').reduce((s,c)=>s+compraTotal(c),0);
  const comprometido=DB.compras.filter(c=>c.status==='pedido').reduce((s,c)=>s+compraTotal(c),0);
  const entradasAvulsas=DB.movimentos.filter(m=>m.tipo==='entrada_avulsa' && m.pago).reduce((s,m)=>s+(+m.qtd||0)*(+m.custoUnit||0),0);
  const vendasLiq=DB.vendas.filter(v=>v.status==='concluida').reduce((s,v)=>{ const r=vendaResumo(v); return s+r.bruta-r.imp-r.com-r.fr; },0);
  const caixa = (+C.capitalInicial||0)+aportes-retiradas-despesas+vendasLiq-comprasRecebidas-entradasAvulsas;
  return {caixa, comprometido, disponivel:caixa-comprometido, aportes, retiradas, despesas, comprasRecebidas, vendasLiq, compraTotal};
}
function estoqueValores(filtro){
  let un=0, res=0, custo=0, venda=0, prods=0, comEstoque=0;
  DB.produtos.filter(p=>p.ativo!==false).forEach(p=>{
    if(filtro){ if(filtro.categoria && p.categoria!==filtro.categoria) return; if(filtro.fornecedor && p.fornecedorId!==filtro.fornecedor) return; if(filtro.produto && p.id!==filtro.produto) return; }
    prods++; const s=Math.max(0,saldoDe(p.id)); un+=s; res+=reservadoDe(p.id); custo+=s*custoMedioDe(p); venda+=s*(Number(p.preco)||0); if(s>0) comEstoque++;
  });
  return {un, res, disp:un-res, custo, venda, prods, comEstoque};
}
