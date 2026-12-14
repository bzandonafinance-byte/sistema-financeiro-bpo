/* =====================================================================
   paginas_cadastros.js — Cadastro de Produtos e de Fornecedores
   ===================================================================== */
'use strict';

/* ======================= PRODUTOS ======================= */
const prodUI = { tab:'ativos', categoria:'', fornecedor:'', classificacao:'' };

function produtoFields(p){
  const cats = DB.config.categorias.map(c=>c.nome);
  return [
    {type:'sec', label:'Identificação'},
    {key:'sku', label:'SKU interno', hint:'Deixe em branco para gerar automaticamente (ex.: HW-0001)'},
    {key:'ean', label:'Código de barras (EAN/GTIN)'},
    {key:'codFabricante', label:'Código do fabricante', placeholder:'ex.: HCW93 / 12345'},
    {key:'nome', label:'Nome do produto', req:true},
    {key:'marca', label:'Marca', placeholder:'Mattel, Funko…'},
    {key:'imagem', label:'Imagem do produto', type:'image', span:true},
    {type:'sec', label:'Classificação'},
    {key:'categoria', label:'Categoria', type:'select', options:cats, req:true},
    {key:'subcategoria', label:'Subcategoria', type:'select', options:v=>{ const c=categoriaCfg(v.categoria); return c?c.subcategorias:[]; }},
    {key:'colecao', label:'Coleção', placeholder:'ex.: HW Dream Garage, Marvel'},
    {key:'modelo', label:'Modelo ou personagem'},
    {key:'ano', label:'Ano de lançamento', type:'number'},
    {key:'escala', label:'Escala (quando aplicável)', placeholder:'1:64'},
    {key:'classificacao', label:'Classificação', type:'select', options:CLASSIFICACOES, empty:false},
    {key:'fornecedorId', label:'Fornecedor principal', type:'select', options:DB.fornecedores.map(f=>({value:f.id,label:f.nome}))},
    {key:'condicaoProduto', label:'Condição do produto', type:'select', options:CONDICOES_PRODUTO, empty:false},
    {key:'condicaoEmbalagem', label:'Condição da embalagem', type:'select', options:CONDICOES_EMBALAGEM, empty:false},
    {type:'sec', label:'Fiscal e logística'},
    {key:'ncm', label:'NCM', placeholder:'9503.00.99'},
    {key:'cest', label:'CEST (quando aplicável)'},
    {key:'peso', label:'Peso (g)', type:'number'},
    {key:'dimensoes', label:'Dimensões A × L × C (cm)', placeholder:'ex.: 11 × 5 × 3'},
    {key:'localizacao', label:'Localização física', placeholder:'ex.: Estante A / Caixa 3'},
    {type:'sec', label:'Custos, preço e estoque'},
    {key:'custoAquisicao', label:'Custo de aquisição', type:'money', hint:'Último custo pago por unidade'},
    {key:'custoMedioView', label:'Custo médio ponderado', type:'money', readonly:true, hint:'Calculado pelas entradas de estoque'},
    {key:'preco', label:'Preço de venda', type:'money'},
    {key:'estoqueMin', label:'Estoque mínimo', type:'number'},
    {key:'estoqueMax', label:'Estoque máximo', type:'number'},
    {key:'ativo', label:'Status', type:'check', checkLabel:'Produto ativo'},
    {key:'obs', label:'Observações', type:'textarea', span:true},
  ];
}
function gerarSku(categoria){
  const pre=(categoriaCfg(categoria)||{}).prefixo || 'ZC';
  const n=DB.produtos.filter(p=>String(p.sku).startsWith(pre+'-')).reduce((m,p)=>Math.max(m, parseInt(p.sku.split('-')[1],10)||0),0)+1;
  return pre+'-'+String(n).padStart(4,'0');
}
function abrirProduto(id){
  const p = id ? byId('produtos', id) : null;
  const v = p ? Object.assign({}, p, {custoMedioView:custoMedioDe(p)}) : {classificacao:'Comum', condicaoProduto:'Novo', condicaoEmbalagem:'Lacrada perfeita', ativo:true, marca:'', estoqueMin:1, estoqueMax:5};
  const fields=produtoFields(p);
  Modal.open({ title: p?'Editar produto':'Novo produto', size:'wide', body: formHTML(fields, v),
    footer:[{label:'Cancelar', onClick:()=>Modal.close()}, {label:'Salvar', primary:true, onClick:()=>{
      const o=readForm(fields); delete o.custoMedioView;
      if(!validateReq(fields,o)) return;
      if(!o.sku) o.sku = p && p.categoria===o.categoria ? p.sku : gerarSku(o.categoria);
      if(DB.produtos.some(x=>x.sku.toUpperCase()===o.sku.toUpperCase() && (!p || x.id!==p.id))){ showToast('Já existe um produto com o SKU '+o.sku); return; }
      if(o.ean && DB.produtos.some(x=>x.ean===o.ean && (!p || x.id!==p.id))){ showToast('Já existe um produto com este EAN'); return; }
      if(p) Object.assign(p,o); else DB.produtos.push(Object.assign({id:uid('pr'), criadoEm:todayISO(), custoMedio:o.custoAquisicao}, o));
      save('produtos'); Modal.close(); refresh(); showToast(p?'Produto atualizado':'Produto cadastrado: '+o.sku);
    }}]});
  bindForm(fields);
  // subcategoria acompanha a categoria
  document.getElementById('ff_categoria').addEventListener('change', e=>{
    const c=categoriaCfg(e.target.value); document.getElementById('ff_subcategoria').innerHTML='<option value="">Selecione</option>'+(c?c.subcategorias:[]).map(s=>`<option>${esc(s)}</option>`).join('');
  });
}
async function excluirProduto(p){
  const usado = DB.movimentos.some(m=>m.produtoId===p.id) || DB.vendas.some(v=>v.itens.some(i=>i.produtoId===p.id)) || DB.compras.some(c=>c.itens.some(i=>i.produtoId===p.id));
  if(usado){ if(await confirmar(`"${p.nome}" tem histórico de compras, vendas ou estoque e não pode ser excluído.\nDeseja inativá-lo?`)){ p.ativo=false; save('produtos'); refresh(); showToast('Produto inativado'); } return; }
  if(!await confirmar(`Excluir o produto "${p.nome}"? Esta ação não pode ser desfeita.`)) return;
  DB.produtos=DB.produtos.filter(x=>x.id!==p.id); save('produtos'); refresh(); showToast('Produto excluído');
}

const PROD_COLS_EXCEL = [
  ['SKU','sku'],['EAN','ean'],['Código do fabricante','codFabricante'],['Nome','nome'],['Marca','marca'],['Categoria','categoria'],['Subcategoria','subcategoria'],
  ['Coleção','colecao'],['Modelo ou personagem','modelo'],['Ano de lançamento','ano'],['Escala','escala'],['Classificação','classificacao'],
  ['Condição do produto','condicaoProduto'],['Condição da embalagem','condicaoEmbalagem'],['Fornecedor','fornecedor'],['NCM','ncm'],['CEST','cest'],
  ['Peso (g)','peso'],['Dimensões (cm)','dimensoes'],['Custo de aquisição','custoAquisicao'],['Custo médio','custoMedio'],['Preço de venda','preco'],
  ['Estoque mínimo','estoqueMin'],['Estoque máximo','estoqueMax'],['Localização','localizacao'],['Status','status'],['Imagem (link)','imagem'],['Observações','obs'],
  ['Estoque atual','estoque'],
];
function exportarProdutos(){
  const rows=DB.produtos.map(p=>{ const o={}; PROD_COLS_EXCEL.forEach(([h,k])=>{
    o[h]= k==='fornecedor'?fornecedorNome(p.fornecedorId).replace('—',''): k==='status'?(p.ativo!==false?'Ativo':'Inativo'): k==='estoque'?saldoDe(p.id): k==='imagem'?(String(p.imagem||'').startsWith('data:')?'(imagem enviada)':p.imagem||''): k==='custoMedio'?custoMedioDe(p): (p[k]??'');
  }); return o; });
  exportXlsx('ZCollection_produtos_'+todayISO()+'.xlsx', [{name:'Produtos', rows}]);
}
function modeloImportacao(){
  const ex={}; PROD_COLS_EXCEL.forEach(([h])=>ex[h]='');
  Object.assign(ex, {'Nome':'Hot Wheels Nissan Skyline GT-R (R34)','Marca':'Mattel','Categoria':'Hot Wheels','Subcategoria':'Mainline','Coleção':'HW J-Imports','Ano de lançamento':2026,'Escala':'1:64','Classificação':'Comum','Condição do produto':'Novo','Condição da embalagem':'Lacrada perfeita','NCM':'9503.00.99','Custo de aquisição':12.9,'Preço de venda':29.9,'Estoque mínimo':1,'Estoque máximo':5,'Status':'Ativo'});
  delete ex['Custo médio']; ex['Estoque inicial']=3; delete ex['Estoque atual'];
  exportXlsx('Modelo_importacao_produtos.xlsx', [{name:'Produtos', rows:[ex]}, {name:'Instruções', rows:[
    {'Instrução':'Uma linha por produto. Nome e Categoria são obrigatórios.'},
    {'Instrução':'SKU em branco = gerado automaticamente. SKU já existente = o produto é atualizado.'},
    {'Instrução':'Categoria deve ser uma das cadastradas em Configurações: '+DB.config.categorias.map(c=>c.nome).join(', ')},
    {'Instrução':'Fornecedor: nome igual ao cadastrado; se não existir, é criado.'},
    {'Instrução':'Estoque inicial (opcional): cria uma entrada avulsa com o custo de aquisição, só para produtos novos.'},
    {'Instrução':'Valores com vírgula ou ponto decimal (12,90 ou 12.90).'},
  ]}]);
}
function importarProdutos(){
  pickFile('.xlsx,.xls,.csv', file=>{
    const r=new FileReader();
    r.onload=e=>{
      let rows;
      try{ const wb=XLSX.read(e.target.result,{type:'array'}); rows=XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]],{defval:''}); }
      catch(err){ showToast('Não foi possível ler o arquivo'); return; }
      const map={}; PROD_COLS_EXCEL.forEach(([h,k])=>map[h.toLowerCase()]=k); map['estoque inicial']='estoqueInicial';
      let novos=0, atual=0, erros=[];
      rows.forEach((row,i)=>{
        const o={}; Object.keys(row).forEach(h=>{ const k=map[String(h).trim().toLowerCase()]; if(k) o[k]=row[h]; });
        if(!String(o.nome||'').trim() || !String(o.categoria||'').trim()){ erros.push(`linha ${i+2}: sem nome ou categoria`); return; }
        if(!categoriaCfg(String(o.categoria).trim())){ erros.push(`linha ${i+2}: categoria "${o.categoria}" não cadastrada`); return; }
        const d={};
        ['sku','ean','codFabricante','nome','marca','categoria','subcategoria','colecao','modelo','escala','classificacao','condicaoProduto','condicaoEmbalagem','ncm','cest','dimensoes','localizacao','obs','imagem'].forEach(k=>{ if(o[k]!==undefined && o[k]!=='' && o[k]!=='(imagem enviada)') d[k]=String(o[k]).trim(); });
        ['ano','peso','estoqueMin','estoqueMax'].forEach(k=>{ if(o[k]!==undefined && o[k]!=='') d[k]=parseNum(o[k]); });
        ['custoAquisicao','preco'].forEach(k=>{ if(o[k]!==undefined && o[k]!=='') d[k]=typeof o[k]==='number'?o[k]:parseNum(o[k]); });
        if(o.status) d.ativo = !/inativ/i.test(o.status);
        if(o.fornecedor){ let f=DB.fornecedores.find(x=>x.nome.toLowerCase()===String(o.fornecedor).trim().toLowerCase()); if(!f){ f={id:uid('fo'), nome:String(o.fornecedor).trim(), tipo:'Outro', ativo:true}; DB.fornecedores.push(f); } d.fornecedorId=f.id; }
        let p = d.sku ? DB.produtos.find(x=>x.sku.toUpperCase()===d.sku.toUpperCase()) : null;
        if(p){ Object.assign(p,d); atual++; }
        else {
          p=Object.assign({id:uid('pr'), criadoEm:todayISO(), classificacao:'Comum', condicaoProduto:'Novo', condicaoEmbalagem:'Lacrada perfeita', ativo:true}, d);
          if(!p.sku) p.sku=gerarSku(p.categoria);
          DB.produtos.push(p); novos++;
          const ini=parseNum(o.estoqueInicial);
          if(ini>0) addMov({data:todayISO(), produtoId:p.id, tipo:'entrada_avulsa', qtd:ini, custoUnit:p.custoAquisicao||0, refTipo:'importacao', obs:'Estoque inicial (importação)'});
        }
      });
      saveAll(); refresh();
      showToast(`Importação: ${novos} novo(s), ${atual} atualizado(s)${erros.length?', '+erros.length+' com erro':''}`);
      if(erros.length) alert('Linhas não importadas:\n'+erros.slice(0,30).join('\n'));
    };
    r.readAsArrayBuffer(file);
  });
}

function renderProdutos(el){
  const s=state.search.toLowerCase();
  const base=DB.produtos.filter(p=>{
    if(prodUI.categoria && p.categoria!==prodUI.categoria) return false;
    if(prodUI.fornecedor && p.fornecedorId!==prodUI.fornecedor) return false;
    if(prodUI.classificacao && p.classificacao!==prodUI.classificacao) return false;
    if(s && !`${p.nome} ${p.sku} ${p.ean} ${p.colecao} ${p.modelo} ${p.codFabricante}`.toLowerCase().includes(s)) return false;
    return true;
  });
  const ativos=base.filter(p=>p.ativo!==false), inativos=base.filter(p=>p.ativo===false);
  const lista=(prodUI.tab==='ativos'?ativos:prodUI.tab==='inativos'?inativos:base).sort((a,b)=>a.nome.localeCompare(b.nome));
  const cats=DB.config.categorias.map(c=>c.nome);
  const kp = DB.produtos.filter(p=>p.ativo!==false);
  el.innerHTML = pageHead('Cadastro de Produtos','Catálogo de colecionáveis com custos, preço, estoque mínimo e máximo.') +
    kpiCards([
      {title:'Produtos ativos', qty:fmtNum(kp.length), value:`${fmtNum(DB.produtos.length-kp.length)} inativo(s)`},
      ...cats.slice(0,3).map((c,i)=>({title:c, qty:fmtNum(kp.filter(p=>p.categoria===c).length), value:'produto(s)', cls:['kpi-blue','kpi-amber','kpi-neutral'][i]})),
      {title:'Sem preço de venda', qty:fmtNum(kp.filter(p=>!p.preco).length), value:'precisam de preço', cls:'kpi-red'},
      {title:'Sem imagem', qty:fmtNum(kp.filter(p=>!p.imagem).length), value:'para anúncio', cls:'kpi-neutral'},
    ]) +
    `<div class="panel">` + tabsRow([{key:'ativos',label:'Ativos',count:ativos.length},{key:'inativos',label:'Inativos',count:inativos.length},{key:'todos',label:'Todos',count:base.length}], prodUI.tab,
      `<button class="btn" id="pModelo">Modelo Excel</button><button class="btn" id="pImport">Importar Excel</button><button class="btn" id="pExport">Exportar base</button><button class="btn btn-dark" id="pNovo">+ Novo produto</button>`) +
    `<div class="filters-row">${filterSelect('fpCat','Categoria',cats,prodUI.categoria)}${filterSelect('fpForn','Fornecedor',DB.fornecedores.map(f=>({value:f.id,label:f.nome})),prodUI.fornecedor)}${filterSelect('fpClass','Classificação',CLASSIFICACOES,prodUI.classificacao)}<span class="clear-filters" id="fpClear">Limpar filtros</span></div>` +
    tableHTML([
      {label:'Produto', html:p=>prodCell(p)},
      {label:'Categoria', html:p=>`${esc(p.categoria)}<div class="cell-muted" style="font-size:11px;">${esc(p.colecao||'')}</div>`},
      {label:'Classificação', html:p=>badge(p.classificacao||'Comum', {Comum:'gray',Premium:'blue',Exclusivo:'amber','Edição limitada':'red'}[p.classificacao]||'gray')},
      {label:'Fornecedor', get:p=>fornecedorNome(p.fornecedorId)},
      {label:'Custo médio', r:1, get:p=>fmtCurrency(custoMedioDe(p))},
      {label:'Preço', r:1, get:p=>p.preco?fmtCurrency(p.preco):'—'},
      {label:'Estoque', r:1, html:p=>`${fmtNum(saldoDe(p.id))}<div class="cell-muted" style="font-size:11px;">mín ${p.estoqueMin??'—'} · máx ${p.estoqueMax||'—'}</div>`},
      {label:'Local', get:p=>p.localizacao||'—'},
      {label:'Status', html:p=>p.ativo!==false?badge('Ativo','green'):badge('Inativo','gray')},
      {label:'', w:40, html:()=>KEBAB},
    ], lista, {empty:'Nenhum produto. Cadastre o primeiro ou importe a sua planilha.'}) + footerRow(lista.length) + `</div>`;

  el.querySelectorAll('.tab-btn').forEach(b=>b.onclick=()=>{ prodUI.tab=b.dataset.tab; refresh(); });
  el.querySelector('#fpCat').onchange=e=>{ prodUI.categoria=e.target.value; refresh(); };
  el.querySelector('#fpForn').onchange=e=>{ prodUI.fornecedor=e.target.value; refresh(); };
  el.querySelector('#fpClass').onchange=e=>{ prodUI.classificacao=e.target.value; refresh(); };
  el.querySelector('#fpClear').onclick=()=>{ Object.assign(prodUI,{categoria:'',fornecedor:'',classificacao:''}); refresh(); };
  el.querySelector('#pNovo').onclick=()=>abrirProduto();
  el.querySelector('#pExport').onclick=exportarProdutos;
  el.querySelector('#pImport').onclick=importarProdutos;
  el.querySelector('#pModelo').onclick=modeloImportacao;
  el.querySelectorAll('tbody tr[data-i]').forEach(tr=>{
    const p=lista[+tr.dataset.i];
    tr.querySelector('.kebab-btn').onclick=e=>{ e.stopPropagation(); showRowMenu(e.currentTarget,[
      {label:'Editar', onClick:()=>abrirProduto(p.id)},
      {label:'Ver movimentações', onClick:()=>abrirKardex(p.id)},
      {label:'Registrar preço de concorrente', onClick:()=>abrirPesquisa(null, p.id)},
      {label:p.ativo!==false?'Inativar':'Reativar', onClick:()=>{ p.ativo=p.ativo===false; save('produtos'); refresh(); }},
      '-', {label:'Excluir', danger:true, onClick:()=>excluirProduto(p)},
    ]); };
    tr.ondblclick=()=>abrirProduto(p.id);
  });
}

/* ======================= FORNECEDORES ======================= */
const fornUI = { tab:'ativos', tipo:'' };
const FORN_FIELDS = [
  {key:'nome', label:'Nome / razão social', req:true, span:true},
  {key:'tipo', label:'Tipo de fornecedor', type:'select', options:TIPOS_FORNECEDOR, req:true},
  {key:'documento', label:'CNPJ ou CPF'},
  {key:'contato', label:'Pessoa de contato'},
  {key:'telefone', label:'Telefone / WhatsApp'},
  {key:'email', label:'E-mail'},
  {key:'site', label:'Site ou link da loja'},
  {key:'cidade', label:'Cidade / UF'},
  {key:'prazoEntrega', label:'Prazo médio de entrega (dias)', type:'number'},
  {key:'pedidoMinimo', label:'Pedido mínimo', type:'money'},
  {key:'condicaoPagamento', label:'Condição de pagamento', placeholder:'Pix à vista, cartão 3x…'},
  {key:'avaliacao', label:'Avaliação', type:'select', options:['5 - Excelente','4 - Bom','3 - Regular','2 - Ruim','1 - Evitar']},
  {key:'ativo', label:'Status', type:'check', checkLabel:'Fornecedor ativo'},
  {key:'obs', label:'Observações', type:'textarea', span:true},
];
function abrirFornecedor(id){
  const f=id?byId('fornecedores',id):null;
  Modal.open({title:f?'Editar fornecedor':'Novo fornecedor', size:'wide', body:formHTML(FORN_FIELDS, f||{ativo:true, tipo:'Atacadista'}),
    footer:[{label:'Cancelar', onClick:()=>Modal.close()},{label:'Salvar', primary:true, onClick:()=>{
      const o=readForm(FORN_FIELDS); if(!validateReq(FORN_FIELDS,o)) return;
      if(f) Object.assign(f,o); else DB.fornecedores.push(Object.assign({id:uid('fo')},o));
      save('fornecedores'); Modal.close(); refresh(); showToast('Fornecedor salvo');
    }}]});
  bindForm(FORN_FIELDS);
}
function renderFornecedores(el){
  const s=state.search.toLowerCase();
  const base=DB.fornecedores.filter(f=>(!fornUI.tipo||f.tipo===fornUI.tipo) && (!s || `${f.nome} ${f.contato} ${f.cidade} ${f.documento}`.toLowerCase().includes(s)));
  const lista=(fornUI.tab==='ativos'?base.filter(f=>f.ativo!==false):fornUI.tab==='inativos'?base.filter(f=>f.ativo===false):base).sort((a,b)=>a.nome.localeCompare(b.nome));
  const cap=capital();
  const stats=f=>{
    const cs=DB.compras.filter(c=>c.fornecedorId===f.id && c.status==='recebida');
    return {n:cs.length, total:cs.reduce((t,c)=>t+cap.compraTotal(c),0), ult:cs.map(c=>c.dataRecebimento||c.data).sort().slice(-1)[0], prods:DB.produtos.filter(p=>p.fornecedorId===f.id).length};
  };
  el.innerHTML = pageHead('Cadastro de Fornecedores','Atacadistas, distribuidores, lojas e colecionadores de onde vêm as peças.') +
    `<div class="panel">` + tabsRow([{key:'ativos',label:'Ativos',count:base.filter(f=>f.ativo!==false).length},{key:'inativos',label:'Inativos',count:base.filter(f=>f.ativo===false).length},{key:'todos',label:'Todos',count:base.length}], fornUI.tab,
      `<button class="btn" id="fExport">Exportar</button><button class="btn btn-dark" id="fNovo">+ Novo fornecedor</button>`) +
    `<div class="filters-row">${filterSelect('ffTipo','Tipo',TIPOS_FORNECEDOR,fornUI.tipo)}<span class="clear-filters" id="ffClear">Limpar filtros</span></div>` +
    tableHTML([
      {label:'Fornecedor', html:f=>`<b>${esc(f.nome)}</b><div class="cell-muted" style="font-size:11px;">${esc(f.documento||'')}</div>`},
      {label:'Tipo', get:f=>f.tipo},
      {label:'Contato', html:f=>`${esc(f.contato||'—')}<div class="cell-muted" style="font-size:11px;">${esc(f.telefone||'')} ${esc(f.email||'')}</div>`},
      {label:'Cidade', get:f=>f.cidade||'—'},
      {label:'Prazo', r:1, get:f=>f.prazoEntrega?f.prazoEntrega+' dias':'—'},
      {label:'Produtos', r:1, get:f=>stats(f).prods},
      {label:'Compras', r:1, get:f=>stats(f).n},
      {label:'Total comprado', r:1, get:f=>fmtCurrency(stats(f).total)},
      {label:'Última compra', get:f=>fmtDateBR(stats(f).ult)},
      {label:'Avaliação', get:f=>f.avaliacao||'—'},
      {label:'', w:40, html:()=>KEBAB},
    ], lista, {empty:'Nenhum fornecedor cadastrado.'}) + footerRow(lista.length) + `</div>`;
  el.querySelectorAll('.tab-btn').forEach(b=>b.onclick=()=>{ fornUI.tab=b.dataset.tab; refresh(); });
  el.querySelector('#ffTipo').onchange=e=>{ fornUI.tipo=e.target.value; refresh(); };
  el.querySelector('#ffClear').onclick=()=>{ fornUI.tipo=''; refresh(); };
  el.querySelector('#fNovo').onclick=()=>abrirFornecedor();
  el.querySelector('#fExport').onclick=()=>exportXlsx('ZCollection_fornecedores_'+todayISO()+'.xlsx',[{name:'Fornecedores', rows:DB.fornecedores.map(f=>({'Nome':f.nome,'Tipo':f.tipo,'CNPJ/CPF':f.documento||'','Contato':f.contato||'','Telefone':f.telefone||'','E-mail':f.email||'','Site':f.site||'','Cidade':f.cidade||'','Prazo (dias)':f.prazoEntrega||'','Pedido mínimo':f.pedidoMinimo||'','Pagamento':f.condicaoPagamento||'','Avaliação':f.avaliacao||'','Status':f.ativo!==false?'Ativo':'Inativo','Observações':f.obs||''}))}]);
  el.querySelectorAll('tbody tr[data-i]').forEach(tr=>{
    const f=lista[+tr.dataset.i];
    tr.querySelector('.kebab-btn').onclick=e=>{ e.stopPropagation(); showRowMenu(e.currentTarget,[
      {label:'Editar', onClick:()=>abrirFornecedor(f.id)},
      {label:'Nova compra deste fornecedor', onClick:()=>abrirCompra(null, f.id)},
      {label:f.ativo!==false?'Inativar':'Reativar', onClick:()=>{ f.ativo=f.ativo===false; save('fornecedores'); refresh(); }},
      '-', {label:'Excluir', danger:true, onClick:async()=>{
        if(DB.compras.some(c=>c.fornecedorId===f.id) || DB.produtos.some(p=>p.fornecedorId===f.id)){ showToast('Fornecedor com compras ou produtos vinculados: use Inativar'); return; }
        if(await confirmar(`Excluir o fornecedor "${f.nome}"?`)){ DB.fornecedores=DB.fornecedores.filter(x=>x.id!==f.id); save('fornecedores'); refresh(); }
      }},
    ]); };
    tr.ondblclick=()=>abrirFornecedor(f.id);
  });
}
