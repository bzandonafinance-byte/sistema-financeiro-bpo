/* =====================================================================
   base.js — dados, formatação e componentes comuns
   Segue os mesmos padrões do sistema financeiro:
   - dados no localStorage, uma chave por coleção, com prefixo próprio
     (o mesmo modelo que a camada erp-camada.js usa para levar ao Supabase);
   - fmtCurrency, parseMoney, showToast, modais, kebab e tabelas idênticos.
   ===================================================================== */
'use strict';

const PREF = 'zcol_estoque_';
const COLS = ['produtos','fornecedores','compras','movimentos','vendas','pesquisas','lancamentos'];

const DEFAULT_CONFIG = {
  empresa: 'Z Collection',
  usuario: 'Bruno Zandoná',
  capitalInicial: 2000,
  dataInicio: '',
  margemAlvo: 0.24,        // margem de contribuição desejada (business plan revisado)
  margemMinima: 0.15,      // abaixo disso o produto entra em "baixa margem"
  diasParado: 60,          // sem venda há mais de X dias = estoque parado
  embalagemPadrao: 2.50,   // caixa + bolha + fita + etiqueta por envio (estimativa de 14/12/2026)
  despesasFixasMes: 122,   // DAS MEI R$ 87 + Canva Pro R$ 35 (emissor de NF-e gratuito; internet e anúncios pagos por fora)
  vendasMes: 20,           // meta inicial de carrinhos vendidos por mês
  lucroDesejado: 0.15,     // lucro limpo desejado no simulador
  impostoPct: 0,           // MEI: imposto fixo (DAS) vai em despesas; no Simples, informe a alíquota
  canais: [
    {id:'ml', nome:'Mercado Livre', comissaoPct:0.13, taxaFixa:6.75, limiteTaxaFixa:79, fretePadrao:22, ativo:true},
    {id:'shopee', nome:'Shopee', comissaoPct:0.14, taxaFixa:4, limiteTaxaFixa:0, fretePadrao:0, ativo:false},
    {id:'direta', nome:'Venda direta (Instagram/WhatsApp)', comissaoPct:0, taxaFixa:0, limiteTaxaFixa:0, fretePadrao:18, ativo:true},
  ],
  categorias: [
    {nome:'Hot Wheels', prefixo:'HW', subcategorias:['Mainline','Treasure Hunt','Super Treasure Hunt','Premium','Car Culture','Team Transport','Pop Culture','Red Line Club (RLC)','Multipack']},
    {nome:'Funko Pop', prefixo:'FK', subcategorias:['Regular','Exclusivo','Chase','Glow','Flocked','Super/Jumbo','Pack','Pocket Pop']},
    {nome:'Acessórios', prefixo:'AC', subcategorias:['Protetor de blister','Protetor Funko','Case acrílico','Expositor']},
  ],
};

const CLASSIFICACOES = ['Comum','Premium','Exclusivo','Edição limitada'];
const CONDICOES_PRODUTO = ['Novo','Novo sem embalagem (loose)','Usado - excelente','Usado - bom','Avariado'];
const CONDICOES_EMBALAGEM = ['Lacrada perfeita','Lacrada com pequenas marcas','Lacrada com avaria','Aberta','Sem embalagem'];
const TIPOS_FORNECEDOR = ['Atacadista','Distribuidor oficial','Varejo (caça em loja)','Colecionador / lote usado','Importação','Outro'];

/* ---------------- armazenamento ----------------
   Uma cópia fica no navegador (localStorage), como no financeiro.
   Quando o sistema roda como página do claude.ai, os dados também vão para o banco do Claude
   (capacidade "db"), para valerem em qualquer computador ou celular. Cada coleção é gravada em
   pedaços de até 100 mil caracteres (o limite de cada documento é 256 KiB). */
const DB = {};
const NUVEM = { db:null, estado:'local', pend:new Set(), timer:null, gravando:false, partes:{} };
const PEDACO = 100000;
function load(col, fallback){ try{ const v = localStorage.getItem(PREF+col+'_v1'); return v ? JSON.parse(v) : fallback; }catch(e){ return fallback; } }
function save(col){
  try{ localStorage.setItem(PREF+col+'_v1', JSON.stringify(DB[col])); }catch(e){}
  if(NUVEM.estado==='nuvem'){ NUVEM.pend.add(col); clearTimeout(NUVEM.timer); NUVEM.timer=setTimeout(nuvemGravar, 700); }
}
function saveAll(){ COLS.forEach(save); save('config'); }
function loadAll(){
  COLS.forEach(c => DB[c] = load(c, []));
  DB.config = Object.assign(JSON.parse(JSON.stringify(DEFAULT_CONFIG)), load('config', {}));
  revisarConfig();
}
function revisarConfig(){
  // revisão do business plan: a meta padrão passou de 27% para 24% (só troca se ainda estava no padrão antigo)
  if(!DB.config.revisaoMargem24){ if(DB.config.margemAlvo===0.27) DB.config.margemAlvo=0.24; DB.config.revisaoMargem24=true; save('config'); }
  // valores reais informados em 14/12/2026: só ML (clássico, agência) e venda direta (Pix/link, frete grátis embutido)
  if(!DB.config.valoresReais1412){
    const d=DEFAULT_CONFIG, c=DB.config;
    ['embalagemPadrao','despesasFixasMes','vendasMes','lucroDesejado'].forEach(k=>c[k]=d[k]); c.impostoPct=0;
    d.canais.forEach(dc=>{ const x=(c.canais||[]).find(k=>k.id===dc.id); if(x) Object.assign(x,{comissaoPct:dc.comissaoPct,taxaFixa:dc.taxaFixa,limiteTaxaFixa:dc.limiteTaxaFixa,fretePadrao:dc.fretePadrao,ativo:dc.ativo}); else (c.canais=c.canais||[]).push(JSON.parse(JSON.stringify(dc))); });
    c.valoresReais1412=true; save('config');
  }
  // PicPay (14/12/2026): venda direta só por cartão no link de pagamento (0%, recebe em 31 dias) ou Pix direto na conta (grátis)
  if(!DB.config.picpay1412){
    const x=(DB.config.canais||[]).find(k=>k.id==='direta'); if(x && x.comissaoPct===0.05) x.comissaoPct=0;
    DB.config.picpay1412=true; save('config');
  }
}
async function nuvemGravar(){
  if(NUVEM.gravando){ clearTimeout(NUVEM.timer); NUVEM.timer=setTimeout(nuvemGravar, 400); return; }
  if(!NUVEM.pend.size) return;
  NUVEM.gravando=true;
  const cols=[...NUVEM.pend]; NUVEM.pend.clear();
  try{
    for(const col of cols){
      const txt=JSON.stringify(DB[col]??null), n=Math.max(1, Math.ceil(txt.length/PEDACO)), v=Date.now();
      for(let i=0;i<n;i++) await NUVEM.db.doc(`zc/${col}.${i}`).set({col, i, n, v, s:txt.slice(i*PEDACO,(i+1)*PEDACO)});
      for(let i=n;i<(NUVEM.partes[col]||0);i++) await NUVEM.db.doc(`zc/${col}.${i}`).delete();
      NUVEM.partes[col]=n;
    }
    nuvemStatus('nuvem');
  }catch(e){
    cols.forEach(c=>NUVEM.pend.add(c));
    if(e&&e.code==='quota_exceeded'){ showToast('Espaço do banco esgotado: apague imagens grandes ou dados antigos'); }
    else if(e&&['revoked','not_granted','capability_disabled','capability_removed'].includes(e.code)){ NUVEM.estado='local'; nuvemStatus('erro'); showToast('Sem conexão com o banco: as alterações ficam só neste navegador'); }
    else { clearTimeout(NUVEM.timer); NUVEM.timer=setTimeout(nuvemGravar, 3000); }
  }finally{ NUVEM.gravando=false; }
}
/* Lê o banco do claude.ai. Devolve true se trouxe dados. Sem banco (arquivo aberto no computador), segue só com o navegador. */
async function nuvemIniciar(){
  if(!window.claude || typeof window.claude.use!=='function'){ nuvemStatus('local'); return false; }
  nuvemStatus('carregando');
  let db=null; try{ db=await window.claude.use('db'); }catch(e){}
  if(!db){ nuvemStatus('local'); return false; }
  NUVEM.db=db;
  const snap = await new Promise(res=>{
    let un=null; const t=setTimeout(()=>{ un&&un(); res(null); }, 10000);
    un=db.collection('zc').onSnapshot(s=>{ if(!s.metadata.fromCache){ clearTimeout(t); un&&un(); res(s); } }, ()=>{ clearTimeout(t); res(null); });
  });
  if(!snap){ nuvemStatus('erro'); showToast('Não foi possível ler os dados salvos. As alterações ficam só neste navegador até recarregar.'); return false; }
  const grupos={};
  snap.docs.forEach(d=>{ const x=d.data(); if(!x||!x.col) return; (grupos[x.col]=grupos[x.col]||[]).push(x); });
  let trouxe=false;
  Object.entries(grupos).forEach(([col,ps])=>{
    const v=Math.max(...ps.filter(p=>p.i===0).map(p=>p.v)); const base=ps.find(p=>p.i===0&&p.v===v); if(!base) return;
    const partes=[]; for(let i=0;i<base.n;i++){ const p=ps.find(q=>q.i===i); if(!p) return; partes.push(p.s); }
    NUVEM.partes[col]=ps.length;
    try{ const val=JSON.parse(partes.join('')); if(col==='config') DB.config=Object.assign(JSON.parse(JSON.stringify(DEFAULT_CONFIG)), val||{}); else if(COLS.includes(col)) DB[col]=Array.isArray(val)?val:[];
      try{ localStorage.setItem(PREF+col+'_v1', JSON.stringify(col==='config'?DB.config:DB[col])); }catch(e){}
      trouxe=true; }catch(e){}
  });
  NUVEM.estado='nuvem'; nuvemStatus('nuvem');
  if(!trouxe && (DB.produtos.length||DB.vendas.length||DB.fornecedores.length)) saveAll();   // banco vazio e havia dados neste navegador: leva para o banco
  revisarConfig();
  return trouxe;
}
function nuvemStatus(st){
  NUVEM.status=st;
  const el=document.getElementById('tbSync'); if(!el) return;
  const txt={local:'Dados neste navegador', carregando:'Carregando dados…', nuvem:'Dados salvos no Claude', erro:'Sem conexão com o banco'}[st];
  el.textContent=txt; el.title = st==='nuvem' ? 'Os dados ficam no banco desta página do claude.ai e aparecem em qualquer computador ou celular' : st==='local' ? 'Os dados ficam só neste navegador. Faça backup em Relatórios.' : txt;
}
function uid(p){ return (p||'id') + '_' + Date.now().toString(36) + Math.random().toString(36).slice(2,7); }
function byId(col, id){ return DB[col].find(x => x.id === id); }
function nextNumero(col, prefix){
  const n = DB[col].reduce((m,x)=> Math.max(m, parseInt(String(x.numero||'').replace(/\D/g,''),10)||0), 0) + 1;
  return prefix + String(n).padStart(4,'0');
}

/* ---------------- formatação (idêntica ao financeiro) ---------------- */
function fmtCurrency(v){ v = Number(v)||0; return 'R$ ' + v.toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2}); }
function fmtCurrencyCompact(v){
  const sign = v<0 ? '-' : ''; const abs = Math.abs(v);
  if(abs >= 1000000) return sign+'R$'+(Math.floor(abs/100000)/10).toString().replace('.',',')+'M';
  if(abs >= 1000) return sign+'R$'+Math.floor(abs/1000)+'K';
  return sign+'R$'+Math.floor(abs);
}
function fmtDateBR(iso){ if(!iso) return '—'; const [y,m,d]=iso.slice(0,10).split('-'); return `${d}/${m}/${y}`; }
function parseMoney(v){ if(typeof v==='number') return v; const d=String(v||'').replace(/\D/g,''); return d ? parseInt(d,10)/100 : NaN; }
function fmtMoneyInput(v){ if(v===null||v===undefined||v===''||isNaN(v)) return ''; return 'R$ '+Number(v).toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2}); }
function bindMoneyEl(el){ el.addEventListener('input', ()=>{ const d=el.value.replace(/\D/g,''); el.value = d ? fmtMoneyInput(parseInt(d,10)/100) : ''; }); }
function fmtPct(v, dec=1){ if(v===null||v===undefined||!isFinite(v)) return '—'; return (v*100).toLocaleString('pt-BR',{minimumFractionDigits:dec,maximumFractionDigits:dec})+'%'; }
function fmtNum(v, dec=0){ return (Number(v)||0).toLocaleString('pt-BR',{minimumFractionDigits:dec,maximumFractionDigits:dec}); }
function parseNum(v){ if(typeof v==='number') return v; const s=String(v||'').trim().replace(/\./g,'').replace(',','.'); const n=parseFloat(s); return isNaN(n)?0:n; }
function parsePctInput(v){ return parseNum(String(v).replace('%',''))/100; }
function esc(s){ return String(s==null?'':s).replace(/[&<>"']/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
function round2(v){ return Math.round((Number(v)||0)*100)/100; }
function todayISO(){ const d=new Date(); return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,10); }
function addDays(iso, n){ const d=new Date(iso+'T12:00:00'); d.setDate(d.getDate()+n); return d.toISOString().slice(0,10); }
function daysBetween(a,b){ return Math.round((new Date(b+'T12:00:00')-new Date(a+'T12:00:00'))/86400000); }
const MESES = ['jan','fev','mar','abr','mai','jun','jul','ago','set','out','nov','dez'];
function mesLabel(ym){ const [y,m]=ym.split('-'); return MESES[parseInt(m,10)-1]+'/'+y.slice(2); }

function showToast(msg){
  const t=document.getElementById('toast');
  t.textContent=msg; t.classList.add('show');
  clearTimeout(showToast._tm);
  showToast._tm=setTimeout(()=>t.classList.remove('show'),2600);
}

/* ---------------- modal genérico ---------------- */
const Modal = {
  open({title, body, footer, size}){
    document.getElementById('modalTitle').textContent = title;
    document.getElementById('modalBody').innerHTML = body;
    const box = document.getElementById('modalBox');
    box.className = 'modal' + (size==='wide' ? ' modal-wide' : size==='xl' ? ' modal-wide zc-xl' : '');
    if(size==='xl') box.style.maxWidth='1000px'; else box.style.maxWidth='';
    const f = document.getElementById('modalFooter');
    f.innerHTML = '';
    (footer||[]).forEach(b=>{
      const el=document.createElement('button');
      el.className='btn'+(b.primary?' btn-dark':'')+(b.danger?' btn-pagar':'');
      el.textContent=b.label;
      el.addEventListener('click', b.onClick);
      if(b.left){ f.classList.add('split'); el.style.marginRight='auto'; }
      f.appendChild(el);
    });
    document.getElementById('modalOverlay').classList.add('open');
    const first = document.querySelector('#modalBody input:not([type=hidden]):not([readonly]), #modalBody select');
    if(first) setTimeout(()=>first.focus(), 30);
  },
  close(){ document.getElementById('modalOverlay').classList.remove('open'); document.getElementById('modalFooter').classList.remove('split'); },
};
document.getElementById('modalClose').addEventListener('click', ()=>Modal.close());
document.getElementById('modalOverlay').addEventListener('mousedown', e=>{ if(e.target.id==='modalOverlay') Modal.close(); });
document.addEventListener('keydown', e=>{ if(e.key==='Escape'){ Modal.close(); hideRowMenu(); } });

/* Formulário a partir de uma lista de campos.
   tipos: text, number, money, pct, select, date, textarea, check, image, sec (título de seção) */
function formHTML(fields, v, cols){
  return `<div class="form-grid${cols===3?' cols-3':''}">` + fields.map(f=>{
    if(f.type==='sec') return `<div class="zc-sec">${esc(f.label)}</div>`;
    const val = v[f.key];
    const id = 'ff_'+f.key;
    const span = f.span ? ' col-span-2' : '';
    const req = f.req ? ' <span class="req">*</span>' : '';
    const hint = f.hint ? `<span class="zc-hint">${esc(f.hint)}</span>` : '';
    let input='';
    if(f.type==='select'){
      const opts = (typeof f.options==='function'?f.options(v):f.options)||[];
      input = `<select id="${id}">${f.empty!==false?`<option value="">${esc(f.empty||'Selecione')}</option>`:''}${opts.map(o=>{ const ov = typeof o==='object'?o.value:o, ol = typeof o==='object'?o.label:o; return `<option value="${esc(ov)}" ${String(ov)===String(val??'')?'selected':''}>${esc(ol)}</option>`; }).join('')}</select>`;
    } else if(f.type==='textarea'){
      input = `<textarea id="${id}">${esc(val||'')}</textarea>`;
    } else if(f.type==='money'){
      input = `<input type="text" inputmode="numeric" id="${id}" data-money="1" value="${esc(val===undefined||val===null||val===''?'':fmtMoneyInput(val))}" placeholder="R$ 0,00" ${f.readonly?'readonly':''}>`;
    } else if(f.type==='pct'){
      input = `<input type="text" id="${id}" value="${val===undefined||val===null||val===''?'':esc(String(round2(val*100)).replace('.',','))}" placeholder="0,0">`;
    } else if(f.type==='check'){
      input = `<label style="display:flex;align-items:center;gap:8px;font-weight:500;color:var(--text-primary);"><input type="checkbox" id="${id}" ${val?'checked':''}> ${esc(f.checkLabel||'')}</label>`;
    } else if(f.type==='image'){
      input = `<div style="display:flex;gap:10px;align-items:center;">
        <img id="${id}_prev" class="zc-thumb" style="width:56px;height:56px;${val?'':'visibility:hidden;'}" src="${esc(val||'')}">
        <input type="hidden" id="${id}" value="${esc(val||'')}">
        <button type="button" class="btn" id="${id}_btn">Enviar imagem</button>
        <input type="text" id="${id}_url" placeholder="ou cole o link da imagem" style="flex:1;" value="${val&&!String(val).startsWith('data:')?esc(val):''}">
      </div>`;
    } else {
      input = `<input type="${f.type||'text'}" id="${id}" value="${esc(val??'')}" ${f.placeholder?`placeholder="${esc(f.placeholder)}"`:''} ${f.readonly?'readonly':''} ${f.step?`step="${f.step}"`:''}>`;
    }
    return `<div class="form-field${span}"><label>${esc(f.label)}${req}</label>${input}${hint}</div>`;
  }).join('') + `</div>`;
}
function bindForm(fields){
  document.querySelectorAll('#modalBody input[data-money]').forEach(bindMoneyEl);
  fields.filter(f=>f.type==='image').forEach(f=>{
    const id='ff_'+f.key, hid=document.getElementById(id), prev=document.getElementById(id+'_prev');
    document.getElementById(id+'_btn').addEventListener('click', ()=>pickImage(data=>{ hid.value=data; prev.src=data; prev.style.visibility='visible'; document.getElementById(id+'_url').value=''; }));
    document.getElementById(id+'_url').addEventListener('change', e=>{ const u=e.target.value.trim(); hid.value=u; prev.src=u; prev.style.visibility=u?'visible':'hidden'; });
  });
}
function readForm(fields){
  const o={};
  fields.forEach(f=>{
    if(f.type==='sec') return;
    const el=document.getElementById('ff_'+f.key); if(!el) return;
    if(f.type==='money'){ const n=parseMoney(el.value); o[f.key]=isNaN(n)?0:n; }
    else if(f.type==='pct') o[f.key]=parsePctInput(el.value);
    else if(f.type==='number') o[f.key]= el.value===''? '' : parseNum(el.value);
    else if(f.type==='check') o[f.key]=el.checked;
    else o[f.key]=el.value.trim();
  });
  return o;
}
function validateReq(fields, o){
  const miss = fields.filter(f=>f.req && (o[f.key]===''||o[f.key]===undefined||o[f.key]===null));
  if(miss.length){ showToast('Preencha: '+miss.map(f=>f.label).join(', ')); return false; }
  return true;
}

/* imagem: reduz para 320 px (cabe no navegador sem pesar) */
function pickImage(cb){
  const inp=document.getElementById('hiddenFile');
  inp.accept='image/*'; inp.value='';
  inp.onchange=()=>{
    const file=inp.files[0]; if(!file) return;
    const r=new FileReader();
    r.onload=()=>{ const img=new Image(); img.onload=()=>{
      const s=Math.min(1, 320/Math.max(img.width,img.height)); const c=document.createElement('canvas');
      c.width=Math.round(img.width*s); c.height=Math.round(img.height*s);
      c.getContext('2d').drawImage(img,0,0,c.width,c.height); cb(c.toDataURL('image/jpeg',0.8));
    }; img.src=r.result; };
    r.readAsDataURL(file);
  };
  inp.click();
}
function pickFile(accept, cb){
  const inp=document.getElementById('hiddenFile'); inp.accept=accept; inp.value='';
  inp.onchange=()=>{ if(inp.files[0]) cb(inp.files[0]); }; inp.click();
}

/* ---------------- menu de linha (kebab) ---------------- */
function showRowMenu(btn, items){
  const m=document.getElementById('rowMenu');
  m.innerHTML = items.map((it,i)=> it==='-' ? '<div class="dropdown-sep"></div>' : `<div class="dropdown-item${it.danger?' danger':''}" data-i="${i}">${esc(it.label)}</div>`).join('');
  m.querySelectorAll('.dropdown-item').forEach(el=>el.addEventListener('click', ()=>{ hideRowMenu(); items[+el.dataset.i].onClick(); }));
  const r=btn.getBoundingClientRect();
  m.classList.add('open');
  const w=m.offsetWidth||180, h=m.offsetHeight||100;
  m.style.left=Math.max(8, Math.min(window.innerWidth-w-8, r.right-w))+'px';
  m.style.top=(r.bottom+h+8>window.innerHeight ? r.top-h-4 : r.bottom+4)+'px';
}
function hideRowMenu(){ document.getElementById('rowMenu').classList.remove('open'); }
document.addEventListener('click', e=>{ if(!e.target.closest('#rowMenu') && !e.target.closest('.kebab-btn')) hideRowMenu(); });
const KEBAB = `<button class="kebab-btn"><svg viewBox="0 0 24 24"><circle cx="12" cy="5" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="12" cy="19" r="1"/></svg></button>`;

/* ---------------- peças de página (mesmo HTML do financeiro) ---------------- */
function pageHead(title, subtitle){
  const d=new Date();
  return `<div class="page-head"><div><div class="ph-eyebrow">GESTÃO DE ESTOQUE</div><h1 class="ph-title">${esc(title)}</h1><div class="ph-subtitle">${esc(subtitle)}</div></div>
    <div class="ph-right"><div class="ph-date">${d.toLocaleDateString('pt-BR',{weekday:'long',day:'2-digit',month:'long',year:'numeric'})}</div><div class="ph-updated">${esc(periodoLabel())}</div></div></div>`;
}
function kpiCards(cards){
  return `<div class="kpi-grid">${cards.map(c=>`<div class="kpi-card ${c.cls||'kpi-neutral'}" ${c.tab?`data-tab="${c.tab}"`:''}><div class="kpi-title">${esc(c.title)}</div><div class="kpi-qty">${c.qty}</div><div class="kpi-value">${c.value}</div></div>`).join('')}</div>`;
}
function vgKpis(kpis){
  return `<div class="vg-kpi-grid">${kpis.map(k=>`<div class="vg-kpi-card" title="${esc(k.help||'')}"><div class="vg-kpi-top"><div class="vg-kpi-icon"><svg viewBox="0 0 24 24">${ICONS[k.icon]||ICONS['bar-chart']}</svg></div><div class="vg-kpi-title">${esc(k.title)}</div></div><div class="vg-kpi-value">${k.value}</div><div class="vg-kpi-sub ${k.subCls||''}">${k.sub||'&nbsp;'}</div></div>`).join('')}</div>`;
}
function tabsRow(tabs, active, actions){
  return `<div class="tabs-row"><div class="tabs-list">${tabs.map(t=>`<button class="tab-btn ${t.key===active?'active':''}" data-tab="${t.key}">${esc(t.label)}${t.count!==undefined?` (${t.count})`:''}</button>`).join('')}</div><div class="tabs-actions">${actions||''}</div></div>`;
}
function filterSelect(id, label, options, value){
  return `<div class="filter-group"><label>${esc(label)}</label><select class="filter-select" id="${id}"><option value="">Todos</option>${options.map(o=>{ const ov=typeof o==='object'?o.value:o, ol=typeof o==='object'?o.label:o; return `<option value="${esc(ov)}" ${String(ov)===String(value||'')?'selected':''}>${esc(ol)}</option>`; }).join('')}</select></div>`;
}
function tableHTML(cols, rows, opts={}){
  if(!rows.length) return `<div class="empty-state">${opts.empty||'Nenhum registro encontrado.'}</div>`;
  const th = cols.map(c=>`<th class="${c.r?'r':''}" ${c.w?`style="width:${c.w}px"`:''}>${esc(c.label)}</th>`).join('');
  const tr = rows.map((r,i)=>`<tr data-i="${i}" ${opts.rowAttr?opts.rowAttr(r):''}>${cols.map(c=>`<td class="${c.r?'r':''}">${c.html?c.html(r):esc(c.get?c.get(r):r[c.key])}</td>`).join('')}</tr>`).join('');
  const tot = opts.total ? `<tr class="zc-total">${cols.map((c,i)=>`<td class="${c.r?'r':''}">${opts.total[c.key]!==undefined?opts.total[c.key]:(i===0?'Total':'')}</td>`).join('')}</tr>` : '';
  return `<div class="table-scroll"><table class="data-table" style="min-width:0;table-layout:auto;"><thead><tr>${th}</tr></thead><tbody>${tr}${tot}</tbody></table></div>`;
}
function footerRow(n, extra){ return `<div class="footer-row"><div class="footer-left"><b>${fmtNum(n)}</b> registro(s)</div><div class="footer-right">${extra||''}</div></div>`; }
function prodCell(p){
  if(!p) return '<span class="cell-muted">Produto removido</span>';
  const img = p.imagem ? `<img class="zc-thumb" src="${esc(p.imagem)}" onerror="this.style.visibility='hidden'">` : `<div class="zc-thumb empty">${esc((p.categoria||'?').slice(0,2).toUpperCase())}</div>`;
  return `<div class="zc-prod">${img}<div style="min-width:0;"><div class="t">${esc(p.nome)}</div><div class="s">${esc(p.sku)}${p.subcategoria?' · '+esc(p.subcategoria):''}</div></div></div>`;
}
function badge(text, color){ return `<span class="badge badge-${color||'gray'}">${esc(text)}</span>`; }

/* ---------------- arquivos e confirmações ----------------
   Na página do claude.ai o download passa pela capacidade "downloads" (o Claude pede confirmação);
   no arquivo aberto no computador, baixa direto como antes. */
async function baixarArquivo(filename, data){
  let dl=null; try{ if(window.claude && typeof window.claude.use==='function') dl=await window.claude.use('downloads'); }catch(e){}
  if(dl){
    try{ await dl.save({filename, data}); showToast('Arquivo pronto: '+filename); }
    catch(e){ if(e&&e.code==='declined') return; if(e&&e.code==='rate_limited'){ showToast('Aguarde um instante e tente de novo'); return; } showToast('Não foi possível baixar o arquivo aqui. Abra a página no navegador do computador.'); }
    return;
  }
  const blob = data instanceof Blob ? data : new Blob([data]);
  const a=document.createElement('a'); a.href=URL.createObjectURL(blob); a.download=filename; document.body.appendChild(a); a.click(); a.remove(); setTimeout(()=>URL.revokeObjectURL(a.href),4000);
}
/* Substitui o confirm() do navegador (bloqueado dentro do claude.ai) por uma janela no mesmo padrão visual. */
function confirmar(msg, opts){
  opts=opts||{};
  return new Promise(res=>{
    const ov=document.createElement('div'); ov.className='modal-overlay open'; ov.style.zIndex='350';
    ov.innerHTML=`<div class="modal" style="max-width:460px;"><div class="modal-header"><div class="modal-title">${esc(opts.titulo||'Confirmar')}</div></div><div class="modal-body"><p style="margin:0;white-space:pre-line;line-height:1.5;">${esc(msg)}</p></div><div class="modal-footer"><button class="btn" data-r="0">Cancelar</button><button class="btn btn-dark" data-r="1">${esc(opts.ok||'Confirmar')}</button></div></div>`;
    const fim=v=>{ ov.remove(); document.removeEventListener('keydown',tecla); res(v); };
    const tecla=e=>{ if(e.key==='Escape') fim(false); if(e.key==='Enter') fim(true); };
    ov.addEventListener('click',e=>{ if(e.target===ov) fim(false); const b=e.target.closest('[data-r]'); if(b) fim(b.dataset.r==='1'); });
    document.addEventListener('keydown',tecla);
    document.body.appendChild(ov); ov.querySelector('[data-r="1"]').focus();
  });
}

/* ---------------- exportação (mesmas bibliotecas do financeiro) ---------------- */
function exportXlsx(filename, sheets){
  const wb = XLSX.utils.book_new();
  sheets.forEach(s=>{ const ws = XLSX.utils.json_to_sheet(s.rows.length?s.rows:[{'(sem dados)':''}]); XLSX.utils.book_append_sheet(wb, ws, s.name.slice(0,31)); });
  baixarArquivo(filename, XLSX.write(wb, {bookType:'xlsx', type:'array'}));
}
function exportPdf(title, subtitle, head, body, filename, landscape){
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({orientation: landscape?'landscape':'portrait', unit:'pt', format:'a4'});
  const NAVY=[23,40,59], GRAY=[107,122,144];
  doc.setFont('helvetica','bold'); doc.setFontSize(15); doc.setTextColor(...NAVY); doc.text(DB.config.empresa+' — '+title, 40, 46);
  doc.setFont('helvetica','normal'); doc.setFontSize(9.5); doc.setTextColor(...GRAY); doc.text(subtitle+' · gerado em '+new Date().toLocaleString('pt-BR'), 40, 62);
  doc.autoTable({ head:[head], body, startY:76, styles:{fontSize:8, cellPadding:4}, headStyles:{fillColor:[20,22,29], textColor:255, fontStyle:'bold'}, alternateRowStyles:{fillColor:[247,248,250]}, margin:{left:40,right:40} });
  baixarArquivo(filename, doc.output('arraybuffer'));
}
