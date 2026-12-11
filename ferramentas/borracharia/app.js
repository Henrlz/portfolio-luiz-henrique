'use strict';
/* =============================================================
   Paulinho Borracharia — controle de caixa, serviços e estoque
   Dois modos:
   - nuvem: com o firebase-config.js preenchido, todos os celulares
     ativados usam a mesma base no Firestore;
   - local: sem configuração (ou na demonstração), os dados ficam
     só no navegador do aparelho (localStorage).
   ============================================================= */

const KEY = 'pb_dados_v1', SKEY = 'pb_sessao_v1', LKEY = 'pb_trava_v1', MKEY = 'pb_modo';
const FUNCOES = { func: 'Funcionário', caixa: 'Caixa', ger: 'ADM', adm: 'Controle total' };
const FORMAS = ['Dinheiro', 'PIX', 'Débito', 'Crédito'];
const CATEGORIAS = ['Pneu novo', 'Pneu usado', 'Pneu remold', 'Pneu riscado', 'Câmara de ar', 'Parafuso de roda', 'Válvula / bico', 'Remendo / manchão', 'Óleo', 'Peça de moto', 'Ferramenta / insumo', 'Outros'];
const UNIDADES = ['un', 'par', 'jogo', 'cx', 'kg', 'm'];
const CAT_ENT = ['Venda avulsa', 'Recebimento', 'Reforço de troco', 'Outros'];
const CAT_SAI = ['Sangria', 'Despesa', 'Compra de material', 'Vale funcionário', 'Pagamento fornecedor', 'Outros'];
const MOT_SAIDA = ['Uso em serviço', 'Perda / defeito', 'Devolução ao fornecedor', 'Uso interno', 'Outros'];
const MOD_NOME = { acesso: 'Acesso', atendimento: 'Atendimento', caixa: 'Caixa', estoque: 'Estoque', cadastro: 'Cadastros', sistema: 'Sistema' };
const MOD_DONO = ['acesso', 'sistema'];   // só o controle total vê

let DB = null, ME = null, VIEW = 'inicio', PIN = '', CART = null, MTOK = 0, FAKE_TS = null, AUD = [];
const F = {}, VIEWS = {};

/* ---------------- utilidades ---------------- */
const $ = s => document.querySelector(s);
const agora = () => FAKE_TS || Date.now();
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const val = id => { const e = document.getElementById(id); return e ? e.value.trim() : ''; };
const R = v => (+v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const fmtN = v => (+v || 0).toFixed(2).replace('.', ',');
const r2 = v => Math.round(v * 100) / 100;
function num(v) {
  if (typeof v === 'number') return v;
  v = String(v || '').trim().replace(/\s|R\$/g, '');
  if (v.includes(',')) v = v.replace(/\./g, '').replace(',', '.');
  const n = parseFloat(v);
  return isNaN(n) ? 0 : r2(n);
}
const dt = ts => new Date(ts).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' });
const dts = ts => new Date(ts).toLocaleString('pt-BR');
const hr = ts => new Date(ts).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
const dia0 = (d = Date.now()) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x.getTime(); };
const isoD = ts => { const d = new Date(ts); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
const fromIso = (s, fim) => { if (!s) return fim ? Infinity : 0; const [y, m, d] = s.split('-').map(Number); return fim ? new Date(y, m - 1, d, 23, 59, 59, 999).getTime() : new Date(y, m - 1, d).getTime(); };
const primeiro = n => String(n || '').trim().split(/\s+/)[0];
const byNome = (a, b) => a.nome.localeCompare(b.nome, 'pt-BR');
const sum = (l, f) => l.reduce((s, x) => s + (+x[f] || 0), 0);
const opts = (l, sel) => l.map(o => { const [v, t] = Array.isArray(o) ? o : [o, o]; return `<option value="${esc(v)}" ${v === sel ? 'selected' : ''}>${esc(t)}</option>`; }).join('');
const vazio = t => `<p class="vazio">${t}</p>`;
const carregando = () => `<div class="card"><p class="vazio">Buscando esse período na base…</p></div>`;
const td = (l, v, c) => `<td data-l="${l}"${c ? ` class="${c}"` : ''}>${v}</td>`;
const isGer = () => !!ME && (ME.role === 'ger' || ME.role === 'adm');
const isAdm = () => !!ME && ME.role === 'adm';
const isCaixa = () => !!ME && ME.role === 'caixa';          // login só do caixa: abre/fecha, confirma pagamentos, lança atendimentos
const podeCaixa = () => isGer() || isCaixa();                  // mexe no caixa e vê os atendimentos de todos (sem comissão)
const userById = id => DB.users.find(u => u.id === id);
const vibra = () => { try { navigator.vibrate && navigator.vibrate(12); } catch (e) { } };
function greet() { const h = new Date().getHours(); return h < 5 ? 'Boa noite' : h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite'; }
function dataExtenso() { const s = new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' }); return s.charAt(0).toUpperCase() + s.slice(1); }

/* JSON com as chaves em ordem: o Firestore não garante a ordem dos campos */
function estavel(v) {
  if (v === undefined) return 'null';
  if (v === null || typeof v !== 'object') return JSON.stringify(v);
  if (Array.isArray(v)) return '[' + v.map(estavel).join(',') + ']';
  return '{' + Object.keys(v).filter(k => v[k] !== undefined).sort().map(k => JSON.stringify(k) + ':' + estavel(v[k])).join(',') + '}';
}

/* hash simples (cyrb53): guarda o código sem texto puro e encadeia o log */
function cyrb53(str, seed = 0) {
  let h1 = 0xdeadbeef ^ seed, h2 = 0x41c6ce57 ^ seed;
  for (let i = 0, ch; i < str.length; i++) { ch = str.charCodeAt(i); h1 = Math.imul(h1 ^ ch, 2654435761); h2 = Math.imul(h2 ^ ch, 1597334677); }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507); h1 ^= Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507); h2 ^= Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16).padStart(14, '0');
}
function hashCodigo(cod, salt) { let h = cod; for (let i = 0; i < 400; i++) h = cyrb53(salt + h + i, i); return h; }

/* ---------------- ícones ---------------- */
const svg = p => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
const IC = {
  casa: svg('<path d="M3 11l9-7 9 7v9H3z"/><path d="M9.5 20v-6h5v6"/>'),
  caixa: svg('<rect x="3" y="7" width="18" height="12" rx="1.5"/><path d="M3 11h18M7 15h3M7 7V4h10v3"/>'),
  pneu: svg('<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M5.6 18.4L7 17M17 7l1.4-1.4"/>'),
  estoque: svg('<path d="M3 7.5l9-4.5 9 4.5v9L12 21l-9-4.5z"/><path d="M3 7.5l9 4.5 9-4.5M12 12v9"/>'),
  lista: svg('<rect x="5" y="4" width="14" height="17" rx="1.5"/><path d="M9 4V2.8h6V4M8.5 10h7M8.5 14h7M8.5 18h4"/>'),
  menu: svg('<path d="M4 6h16M4 12h16M4 18h16"/>'),
  sol: svg('<circle cx="12" cy="12" r="4.2"/><path d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.3 5.3l1.6 1.6M17.1 17.1l1.6 1.6M5.3 18.7l1.6-1.6M17.1 6.9l1.6-1.6"/>'),
  lua: svg('<path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z"/>')
};
function pneu(s = 64, cls = '') {
  const furos = [0, 72, 144, 216, 288].map(a => `<circle cx="${(50 + 13 * Math.cos(a * Math.PI / 180)).toFixed(1)}" cy="${(50 + 13 * Math.sin(a * Math.PI / 180)).toFixed(1)}" r="3.2" fill="#151515"/>`).join('');
  return `<svg class="pneu ${cls}" width="${s}" height="${s}" viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="47" fill="#0a0a0a"/><circle cx="50" cy="50" r="42" fill="none" stroke="#2e2e2e" stroke-width="9" stroke-dasharray="6 4.2"/><circle cx="50" cy="50" r="33" fill="#161616"/><circle cx="50" cy="50" r="25" fill="#FFC20E"/><circle cx="50" cy="50" r="25" fill="none" stroke="#c99700" stroke-width="2"/>${furos}<circle cx="50" cy="50" r="6" fill="#151515"/><circle cx="50" cy="50" r="2" fill="#E3170A"/></svg>`;
}
const logo = (c = '') => `<div class="logo ${c}"><span class="a">Paulinho</span><span class="b">Borracharia</span></div>`;
const marca = () => `<img class="marca" src="icones/logo.webp" alt="Paulinho Borracharia" width="760" height="506" onerror="this.outerHTML=logo('xl')">`;

/* ---------------- dados ---------------- */
const configPadrao = () => ({ retencaoDias: 365, sessaoHoras: 3, loja: 'Paulinho Borracharia', endereco: 'Av. Saul Elkind, 400 · Londrina - PR · (43) 3026-6557', rodape: 'Qualidade, confiança e segurança sempre! Obrigado pela preferência.', ultimoBackup: 0, comissaoPct: 50 });
const catalogoPadrao = () => ['Conserto de pneu', 'Montagem', 'Rodízio', 'Rodízio sem montagem', 'Rosca de roda', 'Troca de óleo mineral', 'Troca de óleo semissintético',
  'Troca de bico', 'Troca de válvula', 'Vulcanização', 'Troca de pastilha (moto)', 'Troca de relação (moto)', 'Esticar corrente', 'Engraxar corrente', 'Socorro externo']
  .map(nome => ({ id: uid(), nome, preco: ({ 'Conserto de pneu': 30, 'Montagem': 20 })[nome] || 0, ativo: true }));   // os demais preços a gerência define em Equipe e serviços
/* estoque padrão: o que uma borracharia de carro e moto costuma ter. Sem quantidade e sem preço:
   a gerência desativa o que não vende, acerta preço/mínimo em Estoque > Configurar e inclui o que faltar. */
const MEDIDAS_CARRO = ['165/70 R13', '175/70 R13', '175/65 R14', '175/70 R14', '185/60 R14', '185/65 R14', '185/70 R14', '185/60 R15', '185/65 R15', '195/55 R15', '195/60 R15', '195/65 R15', '205/55 R16', '205/60 R16', '215/65 R16', '205/75 R16 (utilitário)'];
const MEDIDAS_MOTO = ['2.75-18 dianteiro', '80/100-18 dianteiro', '90/90-18 traseiro', '100/80-18 traseiro', '60/100-17 dianteiro', '80/100-14 traseiro', '90/90-19 dianteiro', '110/90-17 traseiro', '100/90-18 traseiro', '110/70-17 dianteiro', '130/70-17 traseiro', '140/70-17 traseiro'];
const VEICULOS = ['Carro', 'Moto', 'Carro e moto'];
function produtosPadrao() {
  const l = [], P = (nome, cat, veic, medida = '', un = 'un') => l.push({ id: uid(), nome, cat, veic, medida, cod: '', un, qtd: 0, min: 0, custo: 0, preco: 0, ativo: true, criadoEm: agora() });
  ['Novo', 'Usado', 'Remold', 'Riscado'].forEach(c => MEDIDAS_CARRO.forEach(m => P(`Pneu ${c.toLowerCase()} ${m} · carro`, 'Pneu ' + c.toLowerCase(), 'Carro', m)));
  ['Novo', 'Usado'].forEach(c => MEDIDAS_MOTO.forEach(m => P(`Pneu ${c.toLowerCase()} ${m} · moto`, 'Pneu ' + c.toLowerCase(), 'Moto', m)));
  ['Aro 14', 'Aro 17', 'Aro 18', 'Aro 19'].forEach(a => P(`Câmara de ar ${a.toLowerCase()} · moto`, 'Câmara de ar', 'Moto', a));
  P('Válvula TR13 (carro)', 'Válvula / bico', 'Carro', 'TR13'); P('Válvula TR15 (carro)', 'Válvula / bico', 'Carro', 'TR15'); P('Válvula de moto (sem câmara)', 'Válvula / bico', 'Moto');
  P('Bico de câmara de ar', 'Válvula / bico', 'Moto'); P('Tampa de válvula', 'Válvula / bico', 'Carro e moto');
  ['R-10', 'R-12', 'R-15', 'R-20'].forEach(r => P(`Manchão ${r}`, 'Remendo / manchão', 'Carro e moto', r)); P('Remendo a frio (câmara)', 'Remendo / manchão', 'Moto');
  P('Reparo tubeless (macarrão)', 'Remendo / manchão', 'Carro e moto'); P('Cola de vulcanização', 'Ferramenta / insumo', 'Carro e moto'); P('Raspa / lixa de vulcanização', 'Ferramenta / insumo', 'Carro e moto');
  P('Parafuso de roda · carro', 'Parafuso de roda', 'Carro', 'M12x1,5'); P('Porca de roda · carro', 'Parafuso de roda', 'Carro', 'M12x1,5'); P('Parafuso de roda · moto', 'Parafuso de roda', 'Moto');
  P('Óleo 20W50 mineral · moto (1 L)', 'Óleo', 'Moto', '1 L'); P('Óleo 10W30 semissintético · moto (1 L)', 'Óleo', 'Moto', '1 L');
  P('Pastilha de freio · moto', 'Peça de moto', 'Moto'); P('Kit relação · moto', 'Peça de moto', 'Moto', '', 'jogo'); P('Corrente · moto', 'Peça de moto', 'Moto');
  P('Lubrificante de corrente (spray)', 'Ferramenta / insumo', 'Moto'); P('Graxa', 'Ferramenta / insumo', 'Carro e moto');
  return l;
}
/* produtos de bases antigas: deduz veículo e medida pelo nome */
function completaProduto(p) {
  if (!p.veic) p.veic = /moto/i.test(p.nome + ' ' + (p.cod || '')) ? 'Moto' : /carro/i.test(p.nome + ' ' + (p.cod || '')) ? 'Carro' : (/^Pneu/.test(p.cat) ? 'Carro' : 'Carro e moto');
  if (p.medida === undefined) { const m = p.nome.match(/\d{2,3}\/\d{2,3}\s?-?\s?R?\s?\d{2}|\d\.\d{2}-\d{2}/i); p.medida = m ? m[0] : ''; }
  return p;
}
const baixoEst = p => p.qtd < 0 || (p.min > 0 && p.qtd <= p.min);   // mínimo 0 = sem alerta

/* comissão: quem faz o serviço ganha uma parte da MÃO DE OBRA (serviços + montagem embutida
   no preço do pneu). Peças e o valor do pneu não entram. O % fica gravado em cada atendimento. */
const pctAtual = () => (DB.config.comissaoPct ?? 50);
function partes(a) {
  let bruto = 0, mo = 0;
  a.itens.forEach(i => { const v = i.qtd * i.preco; bruto += v; mo += i.tipo === 'S' ? v : Math.min(i.preco, i.mo || 0) * i.qtd; });
  const serv = r2(bruto > 0 ? mo * a.total / bruto : 0);   // desconto dividido na proporção
  return { serv, prod: r2(a.total - serv), com: r2(serv * (a.pct ?? pctAtual()) / 100) };
}
/* quem fez o serviço recebe a comissão; pode ser outra pessoa, não quem registrou no caixa */
const execId = a => a.ex || a.uid, execNome = a => a.exn || a.un;
const envolvido = a => a.uid === ME.id || execId(a) === ME.id;
const doMeu = l => l.filter(a => execId(a) === ME.id);
/* comissão que de fato será paga: tira quem está marcado como "não recebe comissão" */
const somaCom = l => r2(l.reduce((t, a) => t + (recebeCom(userById(execId(a)) || {}) ? partes(a).com : 0), 0));
const somaPartes = l => l.reduce((t, a) => { const p = partes(a); t.serv += p.serv; t.prod += p.prod; t.com += p.com; return t; }, { serv: 0, prod: 0, com: 0 });
function novoDB() {
  return {
    versao: 2, criadoEm: Date.now(), demo: false,
    config: configPadrao(), meta: { lastHash: 'inicio', logN: 0, ultimaLimpeza: 0 },
    users: [], catalogo: catalogoPadrao(), produtos: [], movEstoque: [], caixas: [], movCaixa: [], atendimentos: [], acertos: [], log: [], seq: { atend: 1 }
  };
}
function normaliza() {
  const base = novoDB();
  for (const k in base) if (DB[k] === undefined) DB[k] = base[k];
  DB.config = Object.assign(configPadrao(), DB.config || {});
  DB.produtos.forEach(completaProduto);
  DB.seq = Object.assign({ atend: 1 }, DB.seq || {});
  if (!DB.meta || DB.meta.logN === undefined) {             // dados antigos: monta a cadeia a partir do log
    DB.log.forEach((e, i) => { if (e.n == null) e.n = i + 1; });
    const ult = DB.log[DB.log.length - 1];
    DB.meta = { lastHash: ult ? ult.h : 'inicio', logN: ult ? ult.n : 0, ultimaLimpeza: 0 };
  }
}
function load() {
  const raw = localStorage.getItem(KEY);
  if (!raw) { DB = novoDB(); return; }
  try { DB = JSON.parse(raw); }
  catch (e) { localStorage.setItem('pb_dados_corrompido_' + Date.now(), raw); DB = novoDB(); }
  normaliza();
}
/* grava: devolve uma promessa com true (gravou) ou false (não gravou) */
function save() {
  if (MODO === 'nuvem') return salvarNuvem();
  try { localStorage.setItem(KEY, JSON.stringify(DB)); return Promise.resolve(true); }
  catch (e) { alert('Não foi possível salvar: o armazenamento do aparelho está cheio. Faça um backup e diminua o tempo de retenção.'); return Promise.resolve(false); }
}

/* log de auditoria: só acrescenta, e cada registro guarda o hash do anterior */
function logHash(e) {
  const d = [e.ts, e.uid, e.un, e.modulo, e.acao, e.detalhe, e.dados];
  return cyrb53(e.p + '|' + (e.hv === 2 ? estavel(d) : JSON.stringify(d)));
}
function log(modulo, acao, detalhe, dados, quem) {
  const u = quem && typeof quem === 'object' ? quem : (typeof quem === 'string' ? null : ME);
  const e = {
    id: uid(), ts: agora(), uid: u ? u.id : null, un: u ? u.nome : (quem || 'Sistema'),
    modulo, acao, detalhe: detalhe || '', dados: dados == null ? null : JSON.parse(JSON.stringify(dados)),
    p: DB.meta.lastHash || 'inicio', n: (DB.meta.logN || 0) + 1, hv: 2
  };
  e.h = logHash(e);
  DB.meta.lastHash = e.h; DB.meta.logN = e.n;
  DB.log.push(e);
}
function verificaCadeia(l) {
  const ruins = []; let faltam = 0;
  l.forEach((e, i) => {
    let ok = logHash(e) === e.h;
    if (i > 0) { const a = l[i - 1]; if (e.n && a.n && e.n !== a.n + 1) faltam += Math.max(0, e.n - a.n - 1); else if (e.p !== a.h) ok = false; }
    if (!ok) ruins.push(e);
  });
  return { ruins, faltam };
}

/* apaga o que passou do prazo de retenção (padrão: 1 ano) — modo local */
function limpeza() {
  if (MODO === 'nuvem') return;
  const lim = Date.now() - DB.config.retencaoDias * 864e5, c = {};
  const f = k => { const n = DB[k].length; DB[k] = DB[k].filter(x => (x.ts || 0) >= lim); c[k] = n - DB[k].length; };
  ['log', 'movCaixa', 'movEstoque', 'atendimentos', 'acertos'].forEach(f);
  const n = DB.caixas.length; DB.caixas = DB.caixas.filter(x => x.status === 'aberto' || (x.fechadoEm || x.ts) >= lim); c.caixas = n - DB.caixas.length;
  const tot = Object.values(c).reduce((a, b) => a + b, 0);
  if (tot) { log('sistema', 'Limpeza automática', `${tot} registro(s) com mais de ${DB.config.retencaoDias} dias removidos`, c, 'Sistema'); save(); }
}

/* =============================================================
   NUVEM (Firebase / Firestore)
   Cada ação muda os dados na memória e chama save(). Na nuvem, save()
   compara com o que veio do servidor e grava só o que mudou, numa
   transação que confere a versão da base: se outro celular gravou
   no meio, nada é gravado e a tela volta ao estado do servidor.
   ============================================================= */
const CFG = window.FIREBASE_CONFIG || null;
const NUVEM_OK = !!(CFG && CFG.projectId);
const LOJA = window.LOJA_ID || 'paulinho';
let MODO = NUVEM_OK && localStorage.getItem(MKEY) !== 'local' ? 'nuvem' : 'local';
const COLS = ['users', 'catalogo', 'produtos', 'caixas', 'movEstoque', 'movCaixa', 'atendimentos', 'acertos', 'log'];
const JANELA = ['movEstoque', 'movCaixa', 'atendimentos', 'log'];   // essas só carregam o último mês; o resto é buscado sob demanda
const SNAP = {};
let SNAP_META = null, SNAP_CONFIG = null, BASE_V = 0, EMCOMMIT = false, DE_NOVO = false, COMMIT_ATUAL = null;
let DESDE = 0, BUSCANDO = false, DESLIGAR = [], NUVEM_LIGADA = false, NUVEM_PRONTA = false, AUTH_OFF = null, ACABOU_DE_ATIVAR = false, T_RV = null;

function carregarFirebase() {
  if (window.FB) return Promise.resolve(window.FB);
  const B = 'https://www.gstatic.com/firebasejs/10.12.2/';
  return Promise.all([import(B + 'firebase-app.js'), import(B + 'firebase-auth.js'), import(B + 'firebase-firestore.js')]).then(([A, U, S]) => {
    const app = A.initializeApp(CFG);
    let db;
    try { db = S.initializeFirestore(app, { localCache: S.persistentLocalCache({ tabManager: S.persistentMultipleTabManager() }) }); }
    catch (e) { db = S.getFirestore(app); }
    return (window.FB = { db, auth: U.getAuth(app), U, S });
  });
}
const ref = (col, id) => FB.S.doc(FB.db, 'lojas', LOJA, col, id);
const colRef = col => FB.S.collection(FB.db, 'lojas', LOJA, col);

function telaAviso(msg) {
  $('#root').innerHTML = `<div class="login"><div class="faixa"></div><div class="lbox">${marca()}${pneu(44, 'gira')}<p class="mu center">${esc(msg)}</p></div><div class="faixa"></div></div>`;
}
function telaErroNuvem(msg) {
  ME = null; fecharModal();
  $('#root').innerHTML = `<div class="login"><div class="faixa"></div><div class="lbox">${marca()}
    <div class="lsub">Sem acesso à base</div><p class="center">${esc(msg)}</p>
    <button class="btn y big w100" onclick="location.reload()">Tentar de novo</button>
    <button class="btn w100" onclick="carregarDemo()">Ver a demonstração</button></div><div class="faixa"></div></div>`;
}
function bootNuvem() {
  telaAviso('Conectando à base da oficina…');
  DB = novoDB(); DB.catalogo = [];
  carregarFirebase().then(() => {
    AUTH_OFF = FB.U.onAuthStateChanged(FB.auth, u => {
      if (MODO !== 'nuvem') return;
      if (u) { if (!NUVEM_LIGADA) ligarNuvem(); }
      else { desligarNuvem(); ME = null; telaAtivar(); }
    });
  }).catch(() => telaErroNuvem('Não consegui carregar o Firebase. Confira a internet e tente de novo.'));
}
function telaAtivar(msg) {
  ME = null; fecharModal();
  $('#root').innerHTML = `<div class="login"><div class="faixa"></div><div class="lbox">${marca()}
    <div class="lsub">Ativar este celular</div>
    <p class="mu center">Feito uma vez em cada aparelho, pela gerência, com a conta da loja. Depois disso a equipe entra só com o código.</p>
    <label>E-mail da loja<input id="a_mail" type="email" inputmode="email" autocomplete="username"></label>
    <label>Senha da loja<input id="a_senha" type="password" autocomplete="current-password"></label>
    <button class="btn y big w100" onclick="ativarAparelho()">Ativar</button>
    <div class="lmsg" id="lmsg">${esc(msg || '')}</div>
    <div class="ou">ou</div>
    <button class="btn w100" onclick="carregarDemo()">Ver a demonstração</button>
    <p class="mu small center">A demonstração fica só neste aparelho e não mexe na base da oficina.</p>
  </div><div class="faixa"></div></div>`;
}
function ativarAparelho() {
  const m = val('a_mail').toLowerCase(), s = $('#a_senha').value, msg = $('#lmsg');
  if (!m || !s) { msg.textContent = 'Preencha o e-mail e a senha.'; return; }
  msg.textContent = 'Conferindo…';
  ACABOU_DE_ATIVAR = true;
  FB.U.signInWithEmailAndPassword(FB.auth, m, s).catch(e => {
    ACABOU_DE_ATIVAR = false;
    msg.textContent = e.code === 'auth/too-many-requests' ? 'Muitas tentativas. Espere alguns minutos.' : e.code === 'auth/network-request-failed' ? 'Sem internet. Tente de novo.' : 'E-mail ou senha incorretos.';
  });
}
function ligarNuvem() {
  NUVEM_LIGADA = true; NUVEM_PRONTA = false;
  telaAviso('Carregando a base da oficina…');
  const S = FB.S, prontos = new Set(), total = COLS.length + 2;
  DESDE = dia0(Date.now() - 31 * 864e5);
  COLS.forEach(c => SNAP[c] = new Map());
  SNAP_META = null; SNAP_CONFIG = null; BASE_V = 0;
  const pronto = k => { if (prontos.has(k)) return; prontos.add(k); if (prontos.size === total) nuvemPronta(); };
  const erro = e => {
    desligarNuvem();
    telaErroNuvem(e && e.code === 'permission-denied'
      ? 'O celular está ativado, mas as regras do Firestore não liberaram o acesso. Confira o e-mail da loja nas regras.'
      : 'Falha ao ler a base: ' + ((e && e.message) || e));
  };
  COLS.forEach(col => {
    const q = JANELA.includes(col) ? S.query(colRef(col), S.where('ts', '>=', DESDE)) : colRef(col);
    DESLIGAR.push(S.onSnapshot(q, snap => {
      snap.docChanges().forEach(ch => { if (ch.type === 'removed') SNAP[col].delete(ch.doc.id); else SNAP[col].set(ch.doc.id, estavel(ch.doc.data())); });
      if (NUVEM_PRONTA && !EMCOMMIT) { aplicar(col); depoisRemoto(col); }
      pronto(col);
    }, erro));
  });
  DESLIGAR.push(S.onSnapshot(ref('estado', 'meta'), d => {
    const m = d.exists() ? d.data() : null;
    if (!SNAP_META || (m && (m.v || 0) >= (SNAP_META.v || 0))) SNAP_META = m;
    if (NUVEM_PRONTA && !EMCOMMIT) aplicarMeta();
    pronto('meta');
  }, erro));
  DESLIGAR.push(S.onSnapshot(ref('estado', 'config'), d => {
    SNAP_CONFIG = d.exists() ? estavel(d.data()) : null;
    if (NUVEM_PRONTA && !EMCOMMIT) aplicarConfig();
    pronto('config');
  }, erro));
}
function desligarNuvem() {
  DESLIGAR.forEach(f => { try { f(); } catch (e) { } });
  DESLIGAR = []; NUVEM_LIGADA = false; NUVEM_PRONTA = false;
}
function aplicarMeta() {
  const m = SNAP_META || {};
  BASE_V = m.v || 0;
  DB.meta = { lastHash: m.lastHash || 'inicio', logN: m.logN || 0, ultimaLimpeza: m.ultimaLimpeza || 0 };
  DB.seq.atend = m.seqAtend || 1;
}
function aplicarConfig() { DB.config = Object.assign(configPadrao(), SNAP_CONFIG ? JSON.parse(SNAP_CONFIG) : {}); }
/* deixa DB[col] igual ao servidor, mantendo os mesmos objetos (telas abertas continuam valendo) */
function aplicar(col) {
  const s = SNAP[col], arr = DB[col], vistos = new Set();
  for (let i = arr.length - 1; i >= 0; i--) {
    const o = arr[i], j = s.get(o.id);
    if (j === undefined) { arr.splice(i, 1); continue; }
    vistos.add(o.id);
    if (col === 'log') continue;   // registro de log nunca muda
    if (estavel(o) !== j) { for (const k in o) delete o[k]; Object.assign(o, JSON.parse(j)); }
  }
  let novo = false;
  s.forEach((j, id) => { if (!vistos.has(id)) { arr.push(JSON.parse(j)); novo = true; } });
  if (novo) arr.sort(col === 'log' ? (a, b) => (a.n || 0) - (b.n || 0) : (a, b) => (a.ts || a.criadoEm || 0) - (b.ts || b.criadoEm || 0));
}
function nuvemPronta() {
  NUVEM_PRONTA = true;
  aplicarMeta(); aplicarConfig(); COLS.forEach(aplicar);
  if (!DB.users.length) return telaSetup();
  if (ACABOU_DE_ATIVAR) { ACABOU_DE_ATIVAR = false; log('acesso', 'Celular ativado', (navigator.userAgent.match(/\(([^)]+)\)/) || [, 'aparelho'])[1].slice(0, 80), null, 'Aparelho novo'); save(); }
  const s = sessaoAtual(), u = s && DB.users.find(x => x.id === s.uid && x.ativo);
  if (u) { ME = u; render(); limpezaNuvem(); } else telaLogin();
}
function depoisRemoto(col) {
  if (!ME) return;
  if (col === 'users' && (!ME.ativo || !DB.users.includes(ME))) { localStorage.removeItem(SKEY); return telaLogin('Seu acesso foi alterado. Entre de novo.'); }
  clearTimeout(T_RV);
  T_RV = setTimeout(() => { if (!ME || !$('#view')) return; if (VIEW === 'atender') refazComanda(); else if (!$('#modal .bk')) rv(); }, 400);
}
function salvarNuvem() {
  if (!NUVEM_PRONTA) return Promise.resolve(false);
  if (EMCOMMIT) { DE_NOVO = true; return COMMIT_ATUAL; }
  const w = [];
  COLS.forEach(col => {
    const s = SNAP[col];
    DB[col].forEach(o => { if (col === 'log' && s.has(o.id)) return; const j = estavel(o); if (s.get(o.id) !== j) w.push([col, o.id, j]); });
  });
  const cj = estavel(DB.config); if (cj !== SNAP_CONFIG) w.push(['estado', 'config', cj]);
  const metaAntiga = SNAP_META || {};
  const metaMudou = (metaAntiga.ultimaLimpeza || 0) !== (DB.meta.ultimaLimpeza || 0);
  if (!w.length && !metaMudou) return Promise.resolve(true);
  const base = BASE_V;
  const nova = { v: base + 1, lastHash: DB.meta.lastHash, logN: DB.meta.logN, seqAtend: DB.seq.atend, ultimaLimpeza: DB.meta.ultimaLimpeza || 0 };
  EMCOMMIT = true; rede();
  const S = FB.S;
  const tx = navigator.onLine === false ? Promise.reject({ code: 'pb/offline' }) : S.runTransaction(FB.db, async t => {
    const m = await t.get(ref('estado', 'meta'));
    if ((m.exists() ? (m.data().v || 0) : 0) !== base) throw { code: 'pb/conflito' };
    w.forEach(([c, id, j]) => t.set(ref(c, id), JSON.parse(j)));
    t.set(ref('estado', 'meta'), nova);
  });
  const demora = new Promise((_, rej) => setTimeout(() => rej({ code: 'pb/demora' }), 20000));
  COMMIT_ATUAL = Promise.race([tx, demora]).then(() => {
    w.forEach(([c, id, j]) => { if (c === 'estado') SNAP_CONFIG = j; else SNAP[c].set(id, j); });
    if (!SNAP_META || (SNAP_META.v || 0) < nova.v) SNAP_META = nova;
    BASE_V = nova.v;
    return true;
  }, e => {
    const c = e && e.code;
    toast(c === 'pb/conflito' ? 'Outro celular gravou ao mesmo tempo. Nada foi salvo: confira e faça de novo.'
      : (c === 'pb/offline' || c === 'unavailable' || c === 'pb/demora') ? 'Sem conexão: não foi salvo. Tente de novo quando a internet voltar.'
        : c === 'permission-denied' ? 'A base recusou a gravação (permissão). Fale com a gerência.' : 'Não foi salvo: ' + ((e && e.message) || c), 'err');
    return false;
  }).then(ok => {
    EMCOMMIT = false;
    if (ok && DE_NOVO) { DE_NOVO = false; return salvarNuvem(); }   // grava o que foi feito enquanto esperava
    DE_NOVO = false;
    aplicarMeta(); aplicarConfig(); COLS.forEach(aplicar);          // se falhou, isto desfaz as mudanças locais
    rede();
    if (!ok && ME && $('#view')) rv();
    else depoisRemoto('');
    return ok;
  });
  return COMMIT_ATUAL;
}
/* busca períodos mais antigos que o último mês (relatórios, histórico…) */
function buscarAntigos(ini, cols) {
  const S = FB.S, ate = DESDE;
  return Promise.all(cols.map(col => S.getDocs(S.query(colRef(col), S.where('ts', '>=', ini), S.where('ts', '<', ate))).then(r => {
    r.forEach(d => SNAP[col].set(d.id, estavel(d.data())));
    if (!EMCOMMIT) aplicar(col);
  })));
}
function periodoPronto(ini) {
  if (MODO !== 'nuvem' || ini >= DESDE) return true;
  if (!BUSCANDO) {
    BUSCANDO = true;
    buscarAntigos(ini, JANELA).then(() => { DESDE = Math.min(DESDE, ini); BUSCANDO = false; rv(); },
      () => { BUSCANDO = false; toast('Não consegui buscar esse período. Confira a internet.', 'err'); });
  }
  return false;
}
async function limpezaNuvem(forcar) {
  if (MODO !== 'nuvem' || !isAdm() || (!forcar && Date.now() - (DB.meta.ultimaLimpeza || 0) < 864e5)) return;
  const S = FB.S, dias = Math.max(365, DB.config.retencaoDias), lim = Date.now() - dias * 864e5;
  let tot = 0;
  try {
    for (const col of [...JANELA, 'caixas']) {
      for (; ;) {
        const r = await S.getDocs(S.query(colRef(col), S.where('ts', '<', lim), S.limit(400)));
        const docs = r.docs.filter(d => col !== 'caixas' || d.data().status !== 'aberto');
        if (!docs.length) break;
        const b = S.writeBatch(FB.db); docs.forEach(d => b.delete(d.ref)); await b.commit();
        docs.forEach(d => SNAP[col].delete(d.id)); tot += docs.length;
        if (r.docs.length < 400) break;
      }
      if (!EMCOMMIT) aplicar(col);
    }
  } catch (e) { return; }
  DB.meta.ultimaLimpeza = Date.now();
  if (tot) log('sistema', 'Limpeza automática', `${tot} registro(s) com mais de ${dias} dias removidos`, null, 'Sistema');
  save();
}
function rede() {
  const el = $('#net'); if (!el) return;
  const st = EMCOMMIT ? 'sync' : navigator.onLine === false ? 'off' : 'on';
  el.className = 'net ' + st;
  el.title = st === 'sync' ? 'Salvando na base…' : st === 'off' ? 'Sem internet: dá para consultar, mas não grava' : 'Conectado à base da oficina';
}
function desativarAparelho() {
  confirma('Desativar este celular? Para usar de novo será preciso o e-mail e a senha da loja.', () => {
    log('acesso', 'Celular desativado', 'Saiu da conta da loja');
    save().then(() => { localStorage.removeItem(SKEY); ME = null; FB.U.signOut(FB.auth); });
  }, 'Desativar', 'r');
}

/* ---------------- janelas e avisos ---------------- */
function modal(titulo, corpo, botoes) {
  const tok = ++MTOK, m = $('#modal');
  m.innerHTML = `<div class="bk" onclick="if(event.target===this)fecharModal()"><div class="mbox" role="dialog" aria-modal="true"><div class="mh"><h3>${titulo}</h3><button class="x" onclick="fecharModal()" aria-label="Fechar">×</button></div><div class="mb">${corpo}</div><div class="mf"></div></div></div>`;
  const f = m.querySelector('.mf');
  (botoes || [{ t: 'Fechar' }]).forEach(b => {
    const el = document.createElement('button');
    el.className = 'btn ' + (b.cls || '');
    el.textContent = b.t;
    el.onclick = () => { if (b.fn && b.fn() === false) return; if (MTOK === tok) fecharModal(); };
    f.appendChild(el);
  });
  if (matchMedia('(min-width:900px)').matches) { const p = m.querySelector('.mb input,.mb select,.mb textarea'); if (p) setTimeout(() => p.focus(), 40); }
}
function fecharModal() { MTOK++; const m = $('#modal'); if (m) m.innerHTML = ''; }
function confirma(msg, fn, ok = 'Confirmar', cls = 'y') { modal('Confirme', `<p>${msg}</p>`, [{ t: 'Voltar' }, { t: ok, cls, fn }]); }
function toast(msg, tipo) {
  const t = document.createElement('div'); t.className = 't ' + (tipo || ''); t.textContent = msg;
  $('#toast').appendChild(t); setTimeout(() => t.remove(), tipo === 'err' ? 5000 : 3200);
}
function baixar(nome, conteudo, tipo) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([conteudo], { type: tipo })); a.download = nome;
  document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 800);
}
function csv(nome, linhas) {
  const s = linhas.map(l => l.map(c => { c = String(c ?? ''); return /[;"\n]/.test(c) ? '"' + c.replace(/"/g, '""') + '"' : c; }).join(';')).join('\r\n');
  baixar(nome, '﻿' + s, 'text/csv;charset=utf-8');
}

/* ---------------- primeiro acesso ---------------- */
function novoUser(nome, role, cod) {
  const salt = uid();
  return { id: uid(), nome, role, salt, hash: hashCodigo(cod, salt), ativo: true, criadoEm: agora(), criadoPor: ME ? ME.nome : 'Sistema', ultimoAcesso: 0 };
}
function telaSetup() {
  ME = null;
  $('#root').innerHTML = `<div class="login"><div class="faixa"></div>
  <div class="lbox">${marca()}
    <div class="lsub">Primeiro acesso</div>
    <p class="mu center">${MODO === 'nuvem' ? 'A base da oficina está vazia.' : 'Nada cadastrado neste aparelho ainda.'} Ao começar, o sistema cria dois acessos:</p>
    <div class="demo-box"><div><span>Controle total</span><b>111111</b></div><div><span>Funcionário</span><b>222222</b></div></div>
    <p class="mu small center">Nomes e códigos podem ser trocados depois em Equipe e serviços.</p>
    <button class="btn y big w100" onclick="criarAcessos()">Começar a usar</button>
    <div class="lmsg" id="lmsg"></div>
    <div class="ou">ou</div>
    ${MODO === 'local' ? `<input type="file" id="s_bk" accept=".json,application/json" hidden onchange="restaurar(this)"><button class="btn w100" onclick="$('#s_bk').click()">Restaurar um backup</button>` : ''}
    <button class="btn w100" onclick="carregarDemo()">Abrir a demonstração</button>
    <p class="mu small center">A demonstração já vem com equipe, estoque e duas semanas de movimento fictício, para treinar${MODO === 'nuvem' ? ', e fica só neste aparelho' : ''}.</p>
    <a class="guia-link" href="guia.html">Como usar · passo a passo</a>
  </div><div class="faixa"></div></div>`;
}
function criarAcessos() {
  if (DB.users.length) return telaLogin();
  if (!DB.catalogo.length) DB.catalogo = catalogoPadrao();
  if (!DB.produtos.length) DB.produtos = produtosPadrao();
  const g = novoUser('Gerência', 'adm', '111111'), f = novoUser('Funcionário', 'func', '222222');
  DB.users.push(g, f);
  log('sistema', 'Sistema iniciado', 'Acessos criados: Gerência e Funcionário', null, g);
  log('cadastro', 'Pessoa cadastrada', 'Gerência · controle total', { id: g.id, role: 'adm' }, g);
  log('cadastro', 'Pessoa cadastrada', 'Funcionário', { id: f.id, role: 'func' }, g);
  $('#lmsg').textContent = 'Criando…';
  save().then(ok => { if (ok) telaLogin('Pronto! Gerência: 111111 · Funcionário: 222222'); else $('#lmsg').textContent = 'Não consegui criar agora. Tente de novo.'; });
}

/* ---------------- entrada ---------------- */
function trava() { try { return JSON.parse(localStorage.getItem(LKEY)) || { n: 0, ate: 0 }; } catch (e) { return { n: 0, ate: 0 }; } }
function telaLogin(msg) {
  ME = null; PIN = ''; CART = null; fecharModal();
  $('#root').innerHTML = `<div class="login"><div class="faixa"></div>
  <div class="lbox">${marca()}
    <div class="lsub">Digite seu código</div>
    <div class="dots" id="dots">${'<i></i>'.repeat(6)}</div>
    <div class="pad">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => `<button data-k="${n}">${n}</button>`).join('')}<button data-k="C" class="aux">Limpar</button><button data-k="0">0</button><button data-k="B" class="aux">Apagar</button></div>
    <div class="lmsg ${/^(Demonstração pronta|Pronto!|Backup restaurado|Prévia pronta)/.test(msg || '') ? 'info' : ''}" id="lmsg">${esc(msg || '')}</div>
    ${DB.demo ? `<div class="demo-box"><div><span>Demonstração · Controle total</span><b>111111</b></div><div><span>ADM</span><b>333333</b></div><div><span>Funcionário</span><b>222222</b></div><div><span>Caixa</span><b>444444</b></div></div><a class="guia-link" href="guia.html">Como usar · passo a passo</a>` : ''}
    <div class="relogio" id="relogio"></div>
  </div><div class="faixa"></div></div>`;
  document.querySelectorAll('.pad button').forEach(b => b.onclick = () => tecla(b.dataset.k));
  relogio();
}
function relogio() { const el = $('#relogio'); if (el) el.textContent = dataExtenso() + ' · ' + new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }); }
function tecla(k) {
  const t = trava();
  if (t.ate > Date.now()) { $('#lmsg').textContent = `Muitas tentativas. Aguarde ${Math.ceil((t.ate - Date.now()) / 1000)}s.`; return; }
  if (k === 'C') PIN = ''; else if (k === 'B') PIN = PIN.slice(0, -1); else if (PIN.length < 6) { PIN += k; vibra(); }
  pintaDots();
  if (PIN.length === 6) setTimeout(entrar, 140);
}
function pintaDots() { document.querySelectorAll('#dots i').forEach((d, i) => d.classList.toggle('on', i < PIN.length)); }
/* acesso do desenvolvedor na demonstração: só o código embaralhado fica aqui (pedido do próprio Luiz, para testar pelo portfólio) */
const DEV_DEMO = { nome: 'Luiz Dev', role: 'adm', salt: 'mxgrc3vpxsszc1', hash: '0707be096469ec' };
function entrar() {
  if (PIN.length !== 6) return;
  const cod = PIN; PIN = '';
  let u = DB.users.find(x => x.hash === hashCodigo(cod, x.salt));
  if (!u && DB.demo && hashCodigo(cod, DEV_DEMO.salt) === DEV_DEMO.hash) {   // acesso do Luiz na demonstração, para testar pelo portfólio
    u = Object.assign({ id: uid(), ativo: true, criadoEm: agora(), criadoPor: 'Demonstração', ultimoAcesso: 0 }, DEV_DEMO);
    DB.users.push(u);
  }
  if (!u || !u.ativo) {
    const t = trava(); t.n++;
    if (t.n >= 5) { t.ate = Date.now() + 60000; t.n = 0; }
    localStorage.setItem(LKEY, JSON.stringify(t));
    if (u) log('acesso', 'Acesso negado', `Usuário desativado tentou entrar: ${u.nome}`, null, u.nome);
    else log('acesso', 'Falha de login', 'Código não reconhecido', null, '(desconhecido)');
    save();
    const d = $('#dots'); d.classList.remove('shake'); void d.offsetWidth; d.classList.add('shake'); pintaDots();
    $('#lmsg').textContent = u ? 'Acesso desativado. Fale com a gerência.' : t.ate > Date.now() ? 'Muitas tentativas. Aguarde 1 minuto.' : 'Código não encontrado. Tente de novo.';
    return;
  }
  localStorage.removeItem(LKEY);
  ME = u;
  const ini = Date.now();
  localStorage.setItem(SKEY, JSON.stringify({ uid: u.id, ini, exp: ini + DB.config.sessaoHoras * 3600000 }));
  u.ultimoAcesso = ini;
  log('acesso', 'Login', `Entrou no sistema (sessão de ${DB.config.sessaoHoras}h)`);
  save();
  VIEW = 'inicio';
  saudacao();
  limpezaNuvem();
}
function saudacao() {
  $('#root').innerHTML = `<div class="splash">${fotoOk(ME.foto) ? avatar(ME, 136, "grande") : pneu(116)}<h1>${greet()},<br><span>${esc(primeiro(ME.nome))}</span>!</h1><p>${dataExtenso()}</p></div>`;
  setTimeout(() => { if (ME) render(); }, 2100);
}

/* ---------------- sessão (3 horas) ---------------- */
function sessaoAtual() { try { const s = JSON.parse(localStorage.getItem(SKEY) || 'null'); if (s && s.exp > Date.now()) return s; } catch (e) { } return null; }
function sessaoValida() { const s = sessaoAtual(); return !!(s && ME && s.uid === ME.id); }
function atualizaSessao() {
  const s = sessaoAtual(), el = $('#ses'); if (!s || !el) return;
  const min = Math.max(0, Math.round((s.exp - Date.now()) / 60000));
  el.textContent = `${Math.floor(min / 60)}h${String(min % 60).padStart(2, '0')}`;
  el.title = 'Tempo restante da sessão';
}
function expirar() {
  if (ME) { log('acesso', 'Sessão expirada', `Encerrada automaticamente após ${DB.config.sessaoHoras}h`); save(); }
  localStorage.removeItem(SKEY);
  telaLogin('Sua sessão terminou. Digite o código de novo.');
}
function sair() {
  if (ME) { log('acesso', 'Logout', 'Saiu do sistema'); save(); }
  localStorage.removeItem(SKEY);
  telaLogin();
}
function tick() { if (ME) { if (!sessaoValida()) return expirar(); atualizaSessao(); } else relogio(); }

/* ---------------- estrutura ---------------- */
function menu() {
  // funcionário: atendimento e caixa · ADM: vê tudo da operação · controle total: + histórico, log e sistema
  const m = [{ k: 'inicio', t: 'Início' }, { k: 'atender', t: 'Novo atendimento' }, { k: 'atendimentos', t: 'Atendimentos' }, { k: 'caixa', t: 'Caixa' }];
  if (isGer()) m.push({ k: 'comissao', t: 'Minha comissão' });   // funcionário não vê comissão, só o valor do serviço
  if (isGer()) m.push({ k: 'estoque', t: 'Estoque' });
  if (isGer()) m.push({ k: 'comissoes', t: 'Comissões e acerto', g: 'ADM' }, { k: 'relatorios', t: 'Relatórios' }, { k: 'cadastros', t: 'Equipe e serviços' });
  if (isAdm()) m.push({ k: 'historico', t: 'Histórico geral', g: 'Controle total' }, { k: 'auditoria', t: 'Log e auditoria' }, { k: 'sistema', t: 'Sistema e backup' });
  return m;
}
function render() {
  if (!ME) return;
  if (!sessaoValida()) return expirar();
  const m = menu();
  if (!m.some(x => x.k === VIEW)) VIEW = 'inicio';
  const atual = m.find(x => x.k === VIEW);
  const bt = (k, t, ic, cta) => `<button class="${cta ? 'cta' : ''} ${VIEW === k ? 'on' : ''}" onclick="ir('${k}')">${cta ? `<span class="ic">${ic}</span><em>${t}</em>` : `${ic}<span>${t}</span>`}</button>`;
  const quarta = isGer() ? ['estoque', 'Estoque', IC.estoque] : ['atendimentos', 'Serviços', IC.lista];
  const outros = !['inicio', 'caixa', 'atender', quarta[0]].includes(VIEW);
  $('#root').innerHTML = `<div class="app">
    <aside class="side"><div class="brand">${logo()}</div>
      <nav>${m.map(x => (x.g ? `<div class="ng">${x.g}</div>` : '') + `<a class="${x.k === VIEW ? 'on' : ''}" onclick="ir('${x.k}')">${x.t}</a>`).join('')}</nav>
      <div class="foot"><button class="avbtn" onclick="trocarFoto(ME.id)" title="Minha foto">${avatar(ME, 38)}</button><div>${esc(ME.nome)}<br><span>${FUNCOES[ME.role]}</span></div></div></aside>
    <main>
      <header class="top">${logo('sm')}<h2>${atual.t}</h2>${MODO === 'nuvem' ? '<span class="net" id="net"></span>' : ''}<span class="ses" id="ses"></span><button class="tema-bt" id="temaBt" onclick="alternarTema()" aria-label="Mudar o tema" title="Tema claro ou escuro">${temaClaro() ? IC.lua : IC.sol}</button><button class="avbtn" onclick="abrirMenu()" aria-label="Meu perfil">${avatar(ME, 34)}</button><button class="btn sm" onclick="sair()">Sair</button></header>
      <div class="ptitle">${atual.t}</div>
      <section id="view"></section>
    </main>
    <nav class="bnav">${bt('inicio', 'Início', IC.casa)}${bt('caixa', 'Caixa', IC.caixa)}${bt('atender', 'Atender', IC.pneu, true)}${bt(...quarta)}<button class="${outros ? 'on' : ''}" onclick="abrirMenu()">${IC.menu}<span>Menu</span></button></nav>
  </div>`;
  $('#view').innerHTML = VIEWS[VIEW]();
  depois();
  atualizaSessao(); rede(); aplicarTema();
}
function rv() {
  if (!ME) return;
  if (!sessaoValida()) return expirar();
  const v = $('#view'); if (!v) return render();
  v.innerHTML = VIEWS[VIEW]();
  depois();
}
/* no celular, a barra do total some quando a própria comanda está na tela */
let OBS = null, COMANDA_NA_TELA = false;
function depois() {
  if (OBS) { OBS.disconnect(); OBS = null; }
  COMANDA_NA_TELA = false;
  const c = $('#comanda');
  if (c && 'IntersectionObserver' in window) {
    OBS = new IntersectionObserver(en => { COMANDA_NA_TELA = en[0].isIntersecting; const b = $('.fbar'); if (b) b.classList.toggle('oculta', COMANDA_NA_TELA); }, { threshold: 0.25 });
    OBS.observe(c);
  }
}
function ir(k) { VIEW = k; render(); window.scrollTo(0, 0); }
/* menu: o crachá de quem está usando + a ficha das áreas, com a situação de cada uma */
function infoMenu(k) {
  const hoje = dia0();
  if (k === 'atender') return CART && CART.itens.length ? [`comanda com ${CART.itens.length} ${CART.itens.length > 1 ? 'itens' : 'item'}`, 'y'] : null;
  if (k === 'atendimentos') { const n = DB.atendimentos.filter(a => a.ts >= hoje && a.status === 'ok' && (podeCaixa() || envolvido(a))).length; return [n ? `${n} hoje` : 'nenhum hoje', '']; }
  if (k === 'caixa') { const c = caixaAberto(), ag = podeCaixa() ? aguardando().length : 0; return ag ? [`${ag} aguardando pagamento`, 'y'] : c ? [`aberto · ${hr(c.ts)}`, 'g'] : ['fechado', 'r']; }
  if (k === 'estoque') { const n = DB.produtos.filter(p => p.ativo && baixoEst(p)).length; return n ? [`${n} p/ repor`, 'r'] : ['em dia', 'g']; }
  if (k === 'relatorios') return [R(sum(DB.atendimentos.filter(a => a.ts >= hoje && a.status === 'ok'), 'total')) + ' hoje', ''];
  if (k === 'comissao') { const s = somaPartes(DB.atendimentos.filter(a => a.ts >= hoje && a.status === 'ok' && execId(a) === ME.id)); return [R(s.com) + ' hoje', s.com ? 'y' : '']; }
  if (k === 'comissoes') { const t = r2(pessoasCom().reduce((s, u) => s + Math.max(0, pendente(u.id).valor), 0)); return [t ? R(t) + ' a pagar' : 'tudo pago', t ? 'y' : 'g']; }
  if (k === 'cadastros') return [`${DB.users.filter(u => u.ativo).length} ativas`, ''];
  if (k === 'auditoria') return [`${DB.log.filter(l => l.ts >= hoje).length} registros hoje`, ''];
  if (k === 'sistema') return [MODO === 'nuvem' ? 'base na nuvem' : 'só neste aparelho', ''];
  return null;
}
/* ---------------- tema ----------------
   Preferência do aparelho (não vai para a base). As telas de entrada ficam
   sempre escuras, por causa da logo; o claro vale dentro do sistema. */
const TKEY = 'pb_tema', TEMAS = { escuro: 'Escuro', claro: 'Claro', auto: 'Automático' };
const temaPref = () => { const t = localStorage.getItem(TKEY); return TEMAS[t] ? t : 'escuro'; };
const ESCURO_SO = window.matchMedia ? matchMedia('(prefers-color-scheme: dark)') : null;
function temaClaro() { const t = temaPref(); return t === 'claro' || (t === 'auto' && !!ESCURO_SO && !ESCURO_SO.matches); }
function aplicarTema() {
  const claro = temaClaro() && !!document.querySelector('#root > .app');
  document.documentElement.classList.toggle('claro', claro);
  const m = document.querySelector('meta[name="theme-color"]'); if (m) m.content = claro ? '#ffffff' : '#0b0b0b';
  const b = document.getElementById('temaBt'); if (b) b.innerHTML = temaClaro() ? IC.lua : IC.sol;   // mostra para qual tema o botão leva
}
function trocarTema(t) {
  if (!TEMAS[t]) return;
  localStorage.setItem(TKEY, t); aplicarTema();
  document.querySelectorAll('.mn-tema button').forEach(b => b.classList.toggle('on', b.dataset.t === t));
}
/* botão da barra de cima: alterna direto entre claro e escuro */
function alternarTema() { trocarTema(temaClaro() ? 'escuro' : 'claro'); toast(temaClaro() ? 'Tema claro ligado.' : 'Tema escuro ligado.'); }
if (ESCURO_SO && ESCURO_SO.addEventListener) ESCURO_SO.addEventListener('change', aplicarTema);
if ('MutationObserver' in window && document.getElementById('root')) new MutationObserver(aplicarTema).observe(document.getElementById('root'), { childList: true });
function abrirMenu() {
  MTOK++;
  let grupo = null;
  const itens = menu().map(x => {
    const g = x.g || grupo || 'Oficina', i = infoMenu(x.k);
    let h = g !== grupo ? `<div class="mn-g">${g}</div>` : '';
    grupo = g;
    return h + `<button class="${x.k === VIEW ? 'on' : ''}" onclick="fecharModal();ir('${x.k}')"><span>${x.t}</span>${i ? `<small class="${i[1]}">${esc(i[0])}</small>` : ''}</button>`;
  }).join('');
  const s = sessaoAtual();
  $('#modal').innerHTML = `<div class="bk mn-bk" onclick="if(event.target===this)fecharModal()"><div class="mn" role="dialog" aria-modal="true" aria-label="Menu">
    <div class="faixa"></div>
    <div class="mn-top">
      <div class="cracha">
        <button class="avbtn" onclick="trocarFoto(ME.id)" aria-label="Minha foto">${avatar(ME, 70, 'quad')}</button>
        <div class="cr-t"><b>${esc(ME.nome)}</b><span>${FUNCOES[ME.role]}</span>
          <em>${s ? 'na oficina até ' + hr(s.exp) : ''}</em>
          <button onclick="trocarFoto(ME.id)">${fotoOk(ME.foto) ? 'trocar a foto' : 'colocar foto'}</button></div>
      </div>
      <button class="mn-x" onclick="fecharModal()" aria-label="Fechar o menu">Fechar</button>
    </div>
    <nav class="mn-l">${itens}</nav>
    <div class="mn-tema"><span>Tema</span><div class="pseg">${Object.keys(TEMAS).map(t => `<button data-t="${t}" class="${temaPref() === t ? 'on' : ''}" onclick="trocarTema('${t}')">${TEMAS[t]}</button>`).join('')}</div></div>
    <div class="mn-f"><button class="mn-sair" onclick="fecharModal();sair()">Sair do sistema</button><span>desde 1999</span></div>
  </div></div>`;
}

/* ---------------- fotos da equipe ----------------
   A foto é cortada em quadrado e reduzida para 192 px (uns 10 KB),
   e fica no próprio cadastro da pessoa. */
const iniciais = n => String(n || '').trim().split(/\s+/).filter(Boolean).map(p => p[0]).filter((_, i, a) => i === 0 || i === a.length - 1).join('').toUpperCase() || '?';
const fotoOk = f => typeof f === 'string' && /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(f);
function avatar(u, px = 40, cls = '') {
  const st = `width:${px}px;height:${px}px`;
  if (u && fotoOk(u.foto)) return `<img class="av ${cls}" src="${u.foto}" alt="" style="${st}">`;
  return `<span class="av ${cls}" style="${st};font-size:${Math.round(px * .38)}px">${esc(iniciais(u && u.nome))}</span>`;
}
function lerFoto(file) {
  return new Promise((ok, erro) => {
    if (!file || !/^image\//.test(file.type)) return erro('Escolha uma imagem.');
    const url = URL.createObjectURL(file), img = new Image();
    img.onload = () => {
      const L = 192, c = document.createElement('canvas'), w = img.naturalWidth, h = img.naturalHeight, s = Math.min(w, h);
      c.width = c.height = L;
      const g = c.getContext('2d'); g.fillStyle = '#111'; g.fillRect(0, 0, L, L);
      g.drawImage(img, (w - s) / 2, (h - s) / 2.6, s, s, 0, 0, L, L);   // um pouco acima do centro: o rosto costuma estar no alto
      URL.revokeObjectURL(url); ok(c.toDataURL('image/jpeg', .82));
    };
    img.onerror = () => { URL.revokeObjectURL(url); erro('Não consegui abrir essa imagem.'); };
    img.src = url;
  });
}
const podeFoto = u => !!u && !!ME && (u.id === ME.id || podeGerir(u));
function trocarFoto(id) {
  const u = userById(id); if (!podeFoto(u)) return;
  const eu = u.id === ME.id;
  modal(eu ? 'Minha foto' : 'Foto · ' + esc(primeiro(u.nome)), `<div class="foto-ed">${avatar(u, 140)}
    <input type="file" id="f_in" accept="image/*" hidden onchange="fotoEscolhida(this,'${u.id}')">
    <button class="btn y big w100" onclick="$('#f_in').click()">${fotoOk(u.foto) ? 'Trocar foto' : 'Tirar ou escolher foto'}</button>
    ${fotoOk(u.foto) ? `<button class="btn link" onclick="salvarFoto('${u.id}',null)">Tirar a foto</button>` : ''}
    <p class="mu small center">A foto aparece no bom dia, no topo da tela e na lista da equipe.</p></div>`, [{ t: 'Fechar' }]);
}
function fotoEscolhida(inp, id) {
  const f = inp.files && inp.files[0]; if (!f) return;
  lerFoto(f).then(d => salvarFoto(id, d), e => toast(e, 'err'));
}
function salvarFoto(id, foto) {
  const u = userById(id); if (!podeFoto(u)) return;
  const antes = u.foto;
  if (foto) u.foto = foto; else delete u.foto;
  log('cadastro', foto ? (antes ? 'Foto trocada' : 'Foto cadastrada') : 'Foto removida', u.nome, { id: u.id });
  fecharModal();
  save().then(ok => {
    if (!ok && MODO === 'local') { if (antes) u.foto = antes; else delete u.foto; }
    if (ok) toast(foto ? 'Foto salva.' : 'Foto removida.');
    if (ME) render();
  });
}

/* filtros reutilizados */
const filtroDatas = k => `<label>De<input type="date" value="${F[k].de}" onchange="F.${k}.de=this.value;rv()"></label><label>Até<input type="date" value="${F[k].ate}" onchange="F.${k}.ate=this.value;rv()"></label>`;
function filtroPessoa(k, lista, desconhecido) {
  return `<label>Pessoa<select onchange="F.${k}.u=this.value;rv()"><option value="">Todas</option>${desconhecido ? `<option value="?" ${F[k].u === '?' ? 'selected' : ''}>(não identificado)</option>` : ''}${lista.slice().sort(byNome).map(u => `<option value="${u.id}" ${F[k].u === u.id ? 'selected' : ''}>${esc(u.nome)}${u.ativo ? '' : ' (inativo)'}</option>`).join('')}</select></label>`;
}

/* ================= INÍCIO ================= */
VIEWS.inicio = () => {
  const c = caixaAberto(), hoje = dia0();
  const ats = DB.atendimentos.filter(a => a.ts >= hoje && (podeCaixa() || envolvido(a))).reverse();
  const ok = ats.filter(a => a.status === 'ok'), fat = sum(ok, 'total'), sp = somaPartes(isGer() ? ok : doMeu(ok));
  const baixo = DB.produtos.filter(p => p.ativo && baixoEst(p)).sort((a, b) => a.qtd - a.min - (b.qtd - b.min));
  const diasBk = DB.config.ultimoBackup ? Math.floor((Date.now() - DB.config.ultimoBackup) / 864e5) : null;
  return `
  ${isAdm() && !DB.demo && (diasBk === null || diasBk >= 7) ? `<div class="aviso"><span>${diasBk === null ? 'Nenhum backup feito ainda.' : `Último backup há ${diasBk} dias.`}</span><button class="btn sm y" onclick="backup()">Fazer backup</button></div>` : ''}
  ${(() => { const ag = aguardando().filter(a => podeCaixa() || envolvido(a)); if (!ag.length) return '';
    return podeCaixa() ? `<div class="aviso"><span><b>${ag.length}</b> atendimento(s) aguardando pagamento · ${R(sum(ag, 'total'))}</span><button class="btn sm y" onclick="ir('caixa')">Confirmar no caixa</button></div>`
      : `<div class="aviso"><span>${ag.length} atendimento(s) seu(s) aguardando o ADM confirmar o pagamento.</span></div>`; })()}
  <div class="hello">${greet()}, <b>${esc(primeiro(ME.nome))}</b>. ${dataExtenso()}.</div>
  <div class="stats">
    <div class="stat ${c ? '' : 'off'}"><span>Caixa</span><b>${c ? 'Aberto' : 'Fechado'}</b><small>${c ? `${esc(primeiro(c.un))} · ${hr(c.ts)}` : podeCaixa() ? 'abra para atender' : 'o ADM abre o caixa'}</small></div>
    <div class="stat"><span>${podeCaixa() ? 'Atendimentos hoje' : 'Seus hoje'}</span><b>${ok.length}</b><small>${podeCaixa() ? 'toda a equipe' : 'atendimentos'}</small></div>
    ${podeCaixa() ? `<div class="stat"><span>Faturado hoje</span><b>${R(fat)}</b><small>ticket ${R(ok.length ? fat / ok.length : 0)}</small></div>`
      : `<div class="stat y"><span>Seus serviços hoje</span><b>${R(sp.serv)}</b><small>valor da mão de obra</small></div>`}
    ${isGer() ? `<div class="stat ${baixo.length ? 'warn' : ''}"><span>Estoque baixo</span><b>${baixo.length}</b><small>${baixo.length ? 'itens para repor' : 'tudo em ordem'}</small></div>` : ''}
  </div>
  <div class="acts">
    <button class="btn y big" onclick="ir('atender')">Novo atendimento</button>
    <button class="btn lg" onclick="${c || !podeCaixa() ? "ir('caixa')" : 'abrirCaixa()'}">${c || !podeCaixa() ? 'Ver caixa' : 'Abrir caixa'}</button>
    ${isGer() ? `<button class="btn lg" onclick="ir('estoque')">Estoque</button>` : `<button class="btn lg" onclick="ir('atendimentos')">Atendimentos</button>`}
  </div>
  <div class="grid2">
    <div class="card"><h3>${podeCaixa() ? 'Atendimentos de hoje' : 'Seus atendimentos de hoje'}</h3>${ats.length ? tabelaAtend(ats.slice(0, 10)) : vazio('Nenhum atendimento hoje ainda.')}</div>
    ${isGer() ? `<div class="card"><h3>Repor estoque</h3>${baixo.length ? `<ul class="lista">${baixo.slice(0, 10).map(p => `<li><span>${esc(p.nome)}</span><b class="neg">${p.qtd} ${esc(p.un)}</b><small>mín. ${p.min}</small></li>`).join('')}</ul>` : vazio('Nenhum item abaixo do mínimo.')}</div>` : ''}
  </div>`;
};

/* ================= ATENDIMENTO ================= */
const novoCart = () => ({ cliente: '', tel: '', veiculo: '', placa: '', itens: [], desconto: 0, forma: 'Dinheiro', obs: '' });
const subtotal = () => r2(CART.itens.reduce((s, i) => s + i.qtd * i.preco, 0));
const totalCart = () => Math.max(0, r2(subtotal() - CART.desconto));

VIEWS.atender = () => {
  if (!CART) CART = novoCart();
  const c = caixaAberto();
  const servs = DB.catalogo.filter(s => s.ativo);
  const prods = DB.produtos.filter(p => p.ativo).sort(byNome);
  return `${c || vaiProCaixa() ? '' : `<div class="aviso"><span>O caixa está fechado.${podeCaixa() ? '' : ' Peça ao ADM para abrir.'}</span>${podeCaixa() ? '<button class="btn sm y" onclick="abrirCaixa()">Abrir caixa</button>' : ''}</div>`}
  <div class="atender">
    <div>
      <div class="card"><h3>Serviços</h3>
        ${servs.length ? `<div class="tiles">${servs.map(s => `<button class="tile" onclick="addServ('${s.id}')"><span>${esc(s.nome)}</span><b>${s.preco ? R(s.preco) : 'a combinar'}</b></button>`).join('')}</div>` : vazio('Nenhum serviço cadastrado.')}
      </div>
      ${pneuHTML()}
      <div class="card"><h3>Peças e produtos</h3>
        <label>Produto<select id="c_prod"><option value="">Escolha…</option>${prods.map(p => `<option value="${p.id}">${esc(p.nome)} · ${R(p.preco)} · tem ${p.qtd}</option>`).join('')}</select></label>
        <button class="btn w100" onclick="addProd()">Adicionar produto</button>
      </div>
      <div class="card"><h3>Cliente e veículo <span class="mu small">(opcional)</span></h3>
        <div class="row">
          <label>Cliente<input value="${esc(CART.cliente)}" oninput="CART.cliente=this.value" autocomplete="off"></label>
          <label>WhatsApp<input value="${esc(CART.tel)}" inputmode="tel" oninput="CART.tel=this.value" placeholder="(11) 99999-9999"></label>
        </div>
        <div class="row">
          <label>Veículo<input value="${esc(CART.veiculo)}" oninput="CART.veiculo=this.value" placeholder="Ex.: Gol, CG 160"></label>
          <label>Placa<input value="${esc(CART.placa)}" maxlength="8" style="text-transform:uppercase" oninput="this.value=this.value.toUpperCase();CART.placa=this.value"></label>
        </div>
      </div>
    </div>
    <div class="comanda" id="comanda">${comandaHTML()}</div>
  </div>
  <div id="fbarw">${fbarHTML()}</div>`;
};
function fbarHTML() {
  if (!CART || !CART.itens.length) return '';
  const n = CART.itens.reduce((s, i) => s + i.qtd, 0);
  return `<button class="fbar ${COMANDA_NA_TELA ? 'oculta' : ''}" onclick="document.getElementById('comanda').scrollIntoView({behavior:'smooth'})"><span>${n} ${n > 1 ? 'itens' : 'item'} · ver comanda</span><b>${R(totalCart())}</b></button>`;
}
function comandaHTML() {
  const sub = subtotal(), tot = totalCart();
  return `<div class="ch">${logo('sm')}<span>Nº ${DB.seq.atend}</span></div><div class="cbody">
    <div class="cdata">${dt(Date.now())} · ${esc(primeiro(ME.nome))}</div>
    ${CART.itens.length ? CART.itens.map((i, k) => `<div class="citem"><div class="nm">${esc(i.nome)}${i.pneu ? ` <small>pneu${i.mo ? ` · mão de obra ${R(i.mo)}/un` : ''}</small>` : i.tipo === 'P' ? ' <small>peça</small>' : ''}</div><button class="del" onclick="delItem(${k})">remover</button>
      <div class="ctl"><div class="step"><button onclick="qtdItem(${k},-1)" aria-label="Menos">−</button><span>${i.qtd}</span><button onclick="qtdItem(${k},1)" aria-label="Mais">+</button></div>
      <input inputmode="decimal" value="${fmtN(i.preco)}" onchange="precoItem(${k},this.value)" aria-label="Valor unitário"><span class="st">${R(i.qtd * i.preco)}</span></div></div>`).join('')
      : '<p class="cvazio">Toque nos serviços para montar o atendimento.</p>'}
    <div class="ctot">
      <div><span>Subtotal</span><span>${R(sub)}</span></div>
      <div><span>Desconto</span><input inputmode="decimal" value="${CART.desconto ? fmtN(CART.desconto) : ''}" placeholder="0,00" onchange="CART.desconto=Math.max(0,num(this.value));refazComanda()"></div>
      <div class="big"><span>Total</span><span>${R(tot)}</span></div>
    </div>
    ${quemFezHTML()}
    <div class="seg">${FORMAS.map(f => `<button class="${CART.forma === f ? 'on' : ''}" onclick="CART.forma='${f}';refazComanda()">${f}</button>`).join('')}</div>
    <textarea placeholder="Observações (ex.: pneu dianteiro esquerdo)" oninput="CART.obs=this.value">${esc(CART.obs)}</textarea>
    <button class="btn y big" onclick="finalizarAtend()">${vaiProCaixa() ? 'Enviar para o caixa' : 'Finalizar'} · ${R(tot)}</button>
    ${CART.itens.length ? '<button class="btn link" onclick="limparCart()">Limpar comanda</button>' : ''}
  </div>`;
}
/* quem fez o serviço: quem está no caixa pode registrar o serviço de outro; a comissão vai para quem fez */
function quemFezHTML() {
  const l = DB.users.filter(u => u.ativo && u.role !== 'caixa').sort(byNome);   // o login do caixa não faz serviço
  if (isCaixa()) {   // no caixa é obrigatório escolher quem fez
    if (!l.some(u => u.id === CART.ex)) CART.ex = '';
    return `<label class="quemfez">Quem fez o serviço <span>(obrigatório)</span><select onchange="CART.ex=this.value"><option value="">Escolha…</option>${l.map(u => `<option value="${u.id}" ${u.id === CART.ex ? 'selected' : ''}>${esc(u.nome)}</option>`).join('')}</select></label>`;
  }
  if (l.length < 2) return '';
  if (!CART.ex || !l.some(u => u.id === CART.ex)) CART.ex = ME.id;
  return `<label class="quemfez">Quem fez o serviço${isGer() ? ' <span>(recebe a comissão)</span>' : ''}<select onchange="CART.ex=this.value">${l.map(u => `<option value="${u.id}" ${u.id === CART.ex ? 'selected' : ''}>${esc(u.nome)}${u.id === ME.id ? ' (você)' : ''}</option>`).join('')}</select></label>`;
}
/* venda de pneu: escolhe carro/moto e a condição; a medida vem do estoque (dá baixa no item certo
   e já puxa o preço da tabela). "Outra medida" deixa digitar uma medida que não está cadastrada. */
const PNEU_V = ['Carro', 'Moto'], PNEU_C = ['Novo', 'Usado', 'Remold', 'Riscado'];
const pneusDo = (v, c) => DB.produtos.filter(p => p.ativo && p.cat === 'Pneu ' + c.toLowerCase() && p.medida && (p.veic === v || p.veic === 'Carro e moto'))
  .sort((a, b) => (b.qtd > 0) - (a.qtd > 0) || a.medida.localeCompare(b.medida, 'pt-BR', { numeric: true }));
function pneuOpcoes() {
  const l = pneusDo(CART.pv || 'Carro', CART.pc || 'Novo');
  if (!l.length) return `<option value="_">Nenhuma medida cadastrada · digitar</option>`;
  return `<option value="">Escolha a medida…</option>${l.map(p => `<option value="${p.id}">${esc(p.medida)} · ${p.qtd > 0 ? p.qtd + ' em estoque' : 'sem estoque'}${p.preco ? ' · ' + R(p.preco) : ''}</option>`).join('')}<option value="_">Outra medida (digitar)</option>`;
}
function pneuSeg(k, x, el) {
  CART[k] = x; el.parentNode.querySelectorAll('button').forEach(b => b.classList.toggle('on', b === el));
  const s = $('#pn_sel'); if (s) { s.innerHTML = pneuOpcoes(); pneuMed(s.value); }
}
function pneuMed(id) {
  const outra = id === '_', w = $('#pn_mw'); if (w) w.hidden = !outra;
  const p = id && !outra ? DB.produtos.find(x => x.id === id) : null;
  if (p && p.preco) $('#pn_p').value = fmtN(p.preco);
}
function pneuHTML() {
  const sg = (lista, atual, k) => `<div class="pseg">${lista.map(x => `<button class="${x === atual ? 'on' : ''}" onclick="pneuSeg('${k}','${x}',this)">${x}</button>`).join('')}</div>`;
  return `<div class="card"><h3>Venda de pneu</h3>${sg(PNEU_V, CART.pv || 'Carro', 'pv')}${sg(PNEU_C, CART.pc || 'Novo', 'pc')}
    <label>Medida<select id="pn_sel" onchange="pneuMed(this.value);if(this.value==='_')$('#pn_m').focus()">${pneuOpcoes()}</select></label>
    <label id="pn_mw" ${pneusDo(CART.pv || 'Carro', CART.pc || 'Novo').length ? 'hidden' : ''}>Medida / descrição<input id="pn_m" placeholder="Ex.: 175/70 R13 · 90/90-18 traseiro" autocomplete="off"></label>
    <div class="row"><label>Quantidade<input id="pn_q" type="number" inputmode="numeric" min="1" step="1" value="1"></label><label>Preço de cada (R$)<input id="pn_p" inputmode="decimal" placeholder="0,00" autocomplete="off"></label></div>
    <label>Mão de obra por pneu (R$) <span class="mu small">já dentro do preço</span><input id="pn_mo" inputmode="decimal" placeholder="Ex.: 20,00" value="${moPadrao() ? fmtN(moPadrao()) : ''}" autocomplete="off"></label>
    <button class="btn y w100" onclick="addPneu()">Adicionar pneu</button></div>`;
}
/* mão de obra sugerida para o pneu: a última usada nesta comanda, senão o preço da Montagem */
function moPadrao() { const s = DB.catalogo.find(x => x.ativo && x.nome === 'Montagem'); return CART.mo != null ? CART.mo : (s ? s.preco : 0); }
function addPneu() {
  const v = CART.pv || 'Carro', c = CART.pc || 'Novo', sel = val('pn_sel');
  if (!sel) { toast('Escolha a medida do pneu.', 'err'); $('#pn_sel').focus(); return; }
  const doEst = sel !== '_' ? DB.produtos.find(p => p.id === sel) : null;
  const med = doEst ? doEst.medida : val('pn_m').slice(0, 60);
  if (sel === '_' && !med) { toast('Digite a medida do pneu.', 'err'); $('#pn_m').focus(); return; }
  const q = Math.max(1, Math.round(num(val('pn_q')) || 1)), preco = r2(Math.max(0, num(val('pn_p'))));
  if (!preco) { toast('Digite o preço do pneu.', 'err'); $('#pn_p').focus(); return; }
  const mo = r2(Math.max(0, num(val('pn_mo'))));
  if (mo > preco) { toast('A mão de obra não pode ser maior que o preço do pneu.', 'err'); $('#pn_mo').focus(); return; }
  // medida digitada: só dá baixa num item genérico antigo (ex.: "Pneu remold · carro", sem medida)
  const prod = doEst || DB.produtos.find(p => p.ativo && p.cat === 'Pneu ' + c.toLowerCase() && !p.medida && p.cod === v);
  const nome = `Pneu ${c.toLowerCase()} · ${v.toLowerCase()}${med ? ' · ' + med : ''}`;
  CART.itens.push({ tipo: 'P', ref: prod ? prod.id : null, nome, qtd: q, preco, precoTab: doEst && doEst.preco ? doEst.preco : undefined, mo, pneu: { veic: v, cond: c, medida: med } });
  CART.mo = mo;
  const ps = $('#pn_sel'); ps.value = ps.options[0].value; pneuMed(ps.value); $('#pn_m').value = ''; $('#pn_q').value = 1; $('#pn_p').value = '';
  vibra(); refazComanda(); toast('Adicionado: ' + nome);
  if (doEst && doEst.qtd < q) toast(`Atenção: o estoque mostra ${doEst.qtd} desse pneu. Confira e lance a entrada.`, 'err');
}
function refazComanda() { if (!CART) return; const c = $('#comanda'); if (c) c.innerHTML = comandaHTML(); const f = $('#fbarw'); if (f) f.innerHTML = fbarHTML(); }
function addServ(id) {
  const s = DB.catalogo.find(x => x.id === id); if (!s) return;
  const ja = CART.itens.find(i => i.tipo === 'S' && i.ref === id);
  if (ja) ja.qtd++; else CART.itens.push({ tipo: 'S', ref: id, nome: s.nome, qtd: 1, preco: s.preco, precoTab: s.preco });
  vibra(); refazComanda();
}
function addProd() {
  const id = val('c_prod'); if (!id) return toast('Escolha um produto.', 'err');
  const p = DB.produtos.find(x => x.id === id); if (!p) return;
  const ja = CART.itens.find(i => i.tipo === 'P' && i.ref === id && !i.pneu);
  if (ja) ja.qtd++; else CART.itens.push({ tipo: 'P', ref: id, nome: p.nome, qtd: 1, preco: p.preco, precoTab: p.preco });
  $('#c_prod').value = ''; vibra(); refazComanda(); toast('Adicionado: ' + p.nome);
}
function qtdItem(k, d) { const i = CART.itens[k]; if (!i) return; i.qtd = Math.max(1, i.qtd + d); refazComanda(); }
function precoItem(k, v) { const i = CART.itens[k]; if (!i) return; i.preco = Math.max(0, num(v)); refazComanda(); }
function delItem(k) { CART.itens.splice(k, 1); refazComanda(); }
function limparCart() { confirma('Limpar a comanda atual?', () => { CART = novoCart(); rv(); }, 'Limpar', 'r'); }

/* grava o atendimento: usado pela tela e pela demonstração */
/* aguardar = vai para o caixa confirmar o pagamento (funcionário); o dinheiro só entra na confirmação */
const vaiProCaixa = () => !!ME && ME.role === 'func' && DB.config.caixaConfirma !== false;
function gravarAtend(cart, u, cx, aguardar) {
  const ts = agora(), sub = r2(cart.itens.reduce((s, i) => s + i.qtd * i.preco, 0)), desc = Math.min(cart.desconto || 0, sub);
  const ex = (cart.ex && userById(cart.ex)) || u;   // quem fez o serviço (comissão); padrão: quem registrou
  const a = {
    id: uid(), num: DB.seq.atend++, ts, uid: u.id, un: u.nome, ex: ex.id, exn: ex.nome, cliente: cart.cliente.trim(), tel: cart.tel.trim(), veiculo: cart.veiculo.trim(), placa: cart.placa.trim(),
    itens: cart.itens.map(i => ({ ...i })), subtotal: sub, desconto: desc, total: r2(sub - desc), forma: cart.forma, obs: cart.obs.trim(), status: aguardar ? 'aguardando' : 'ok', caixaId: aguardar ? null : cx.id, pct: pctAtual()
  };
  a.itens.filter(i => i.tipo === 'P').forEach(i => {
    const p = DB.produtos.find(x => x.id === i.ref); if (!p) return;
    i.custo = p.custo; p.qtd -= i.qtd;
    DB.movEstoque.push({ id: uid(), ts, uid: u.id, un: u.nome, prod: p.id, pn: p.nome, tipo: 'Venda', qtd: -i.qtd, saldo: p.qtd, obs: `Atendimento #${a.num}` });
  });
  DB.atendimentos.push(a);
  if (!aguardar && a.total > 0) DB.movCaixa.push({ id: uid(), ts, uid: u.id, un: u.nome, caixaId: cx.id, tipo: 'E', cat: 'Atendimento', forma: a.forma, desc: `Atendimento #${a.num}${a.placa ? ' · ' + a.placa : ''}`, valor: a.total, ref: a.id });
  const alterados = a.itens.filter(i => i.precoTab !== undefined && i.precoTab !== i.preco).map(i => `${i.nome}: tabela ${R(i.precoTab)}, cobrado ${R(i.preco)}`);
  log('atendimento', aguardar ? 'Atendimento enviado ao caixa' : 'Atendimento registrado', `#${a.num} · ${R(a.total)} · ${a.forma}${a.placa ? ' · ' + a.placa : ''}${ex.id !== u.id ? ' · feito por ' + ex.nome : ''}`, { atendimento: a, precosAlterados: alterados }, u);
  return a;
}
function finalizarAtend(forcar) {
  const c = caixaAberto(), aguardar = vaiProCaixa();
  if (!c && !aguardar) return modal('Caixa fechado', `<p>Para finalizar um atendimento o caixa precisa estar aberto.${podeCaixa() ? '' : ' Peça ao ADM para abrir o caixa.'}</p>`, podeCaixa() ? [{ t: 'Voltar' }, { t: 'Abrir caixa agora', cls: 'y', fn: abrirCaixa }] : [{ t: 'OK', cls: 'y' }]);
  if (isCaixa() && !(CART.ex && userById(CART.ex))) { toast('Escolha quem fez o serviço.', 'err'); const s = document.querySelector('.quemfez select'); if (s) { s.scrollIntoView({ block: 'center' }); s.focus(); } return; }
  if (!CART.itens.length) return toast('Adicione pelo menos um serviço ou produto.', 'err');
  if (!forcar) {
    const avisos = [];
    const zero = CART.itens.filter(i => i.tipo === 'S' && !i.preco);
    if (zero.length) avisos.push(`Serviço sem valor${isGer() ? ' (a comissão fica zero)' : ''}:<br><b>${zero.map(i => esc(i.nome)).join('<br>')}</b><br><span class="mu small">Digite o valor na comanda, se foi cobrado.</span>`);
    const falta = CART.itens.filter(i => i.tipo === 'P').filter(i => { const p = DB.produtos.find(x => x.id === i.ref); return p && p.qtd < i.qtd; });
    if (falta.length) avisos.push(`Estoque insuficiente para:<br><b>${falta.map(i => esc(i.nome)).join('<br>')}</b><br><span class="mu small">O saldo fica negativo até alguém registrar a entrada.</span>`);
    if (avisos.length) return confirma(avisos.join('<br><br>') + '<br><br>Finalizar mesmo assim?', () => finalizarAtend(true), 'Finalizar assim mesmo');
  }
  const a = gravarAtend(CART, ME, c, aguardar);
  save().then(ok => {
    if (!ok) return;   // não gravou: a comanda continua na tela para tentar de novo
    CART = null; rv();
    if (aguardar) return modal(`Enviado ao caixa · #${a.num}`, `<p style="font-family:var(--cond);font-size:30px;font-weight:700">${R(a.total)} <span class="mu" style="font-size:17px">${a.forma}</span></p><p class="mu">Aguardando o ADM confirmar o pagamento no caixa.</p>`,
      [{ t: 'WhatsApp', cls: 'g', fn: () => { whats(a.id); return false; } }, { t: 'Novo atendimento', cls: 'y' }]);
    modal(`Atendimento #${a.num} registrado`, `<p style="font-family:var(--cond);font-size:30px;font-weight:700">${R(a.total)} <span class="mu" style="font-size:17px">${a.forma}</span></p><p class="mu">Lançado no caixa${a.itens.some(i => i.tipo === 'P') ? ' e baixado do estoque' : ''}.</p>`,
      [{ t: 'WhatsApp', cls: 'g', fn: () => { whats(a.id); return false; } }, { t: 'Imprimir', fn: () => { imprimirAtend(a.id); return false; } }, { t: 'Novo atendimento', cls: 'y' }]);
  });
}

/* ================= LISTA DE ATENDIMENTOS ================= */
function resumoItens(a) { return a.itens.map(i => (i.qtd > 1 ? i.qtd + '× ' : '') + i.nome).join(', '); }
function tabelaAtend(l) {
  // o funcionário vê a mão de obra e a parte dele; o ADM vê também o total da venda
  if (!podeCaixa()) return `<table class="tbl"><thead><tr><th>Nº / cliente</th><th>Data</th><th>Serviços</th><th class="num">Serviço</th></tr></thead><tbody>${l.map(a => { const p = partes(a), cx = a.status === 'cancelado'; return `<tr class="click ${cx ? 'cx' : ''}" onclick="verAtend('${a.id}')">
    ${td('', `#${a.num} ${esc(a.cliente || 'Cliente balcão')}${a.placa ? ` <span class="placa">${esc(a.placa)}</span>` : ''}`, 't1')}
    ${td('Data', dt(a.ts))}${td('Itens', `<span class="mu">${esc(resumoItens(a))}</span>`)}
    ${execId(a) !== ME.id ? td('Quem fez', esc(primeiro(execNome(a)))) : ''}${td('Serviço', cx ? '<span class="bd r">cancelado</span>' : (a.status === 'aguardando' ? '<span class="bd y">aguardando</span> ' : '') + `<b>${R(p.serv)}</b>`, 'num')}</tr>`; }).join('')}</tbody></table>`;
  return `<table class="tbl"><thead><tr><th>Nº / cliente</th><th>Data</th><th>Serviços</th>${podeCaixa() ? '<th>Quem fez</th>' : ''}<th>Pagto</th><th class="num">Mão de obra</th><th class="num">Total</th></tr></thead><tbody>${l.map(a => `<tr class="click ${a.status === 'cancelado' ? 'cx': ''}" onclick="verAtend('${a.id}')">
    ${td('', `#${a.num} ${esc(a.cliente || 'Cliente balcão')}${a.placa ? ` <span class="placa">${esc(a.placa)}</span>` : ''}`, 't1')}
    ${td('Data', dt(a.ts))}${td('Itens', `<span class="mu">${esc(resumoItens(a))}</span>`)}${podeCaixa() ? td('Quem fez', esc(primeiro(execNome(a))) + (execId(a) !== a.uid ? ` <span class="mu small">(caixa: ${esc(primeiro(a.un))})</span>` : '')) : ''}
    ${td('Pagto', a.forma)}${td('Mão de obra', R(partes(a).serv), 'num')}${td('Total', (a.status === 'cancelado' ? '<span class="bd r">cancelado</span> ' : a.status === 'aguardando' ? '<span class="bd y">aguardando</span> ' : '') + `<b>${R(a.total)}</b>`, 'num')}</tr>`).join('')}</tbody></table>`;
}
VIEWS.atendimentos = () => {
  const f = F.at || (F.at = { de: isoD(Date.now() - 6 * 864e5), ate: isoD(Date.now()), u: '', q: '', st: '' });
  const filtros = `<div class="filtros">
    <label class="grow">Buscar<input type="search" placeholder="cliente, placa, telefone ou nº" value="${esc(f.q)}" onchange="F.at.q=this.value;rv()"></label>
    ${filtroDatas('at')}${podeCaixa() ? filtroPessoa('at', DB.users) : ''}
    <label>Situação<select onchange="F.at.st=this.value;rv()">${opts([['', 'Todas'], ['ok', 'Válidos'], ['aguardando', 'Aguardando pagamento'], ['cancelado', 'Cancelados']], f.st)}</select></label>
  </div>`;
  if (!periodoPronto(fromIso(f.de))) return filtros + carregando();
  let l = DB.atendimentos.filter(a => a.ts >= fromIso(f.de) && a.ts <= fromIso(f.ate, true));
  if (!podeCaixa()) l = l.filter(envolvido); else if (f.u) l = l.filter(a => a.uid === f.u || execId(a) === f.u);
  if (f.st) l = l.filter(a => a.status === f.st);
  if (f.q) { const q = f.q.toLowerCase(); l = l.filter(a => [a.cliente, a.placa, a.tel, a.veiculo, '#' + a.num].join(' ').toLowerCase().includes(q)); }
  l = l.slice().reverse();
  const vl = l.filter(a => a.status === 'ok'), tot = sum(vl, 'total'), sp = somaPartes(podeCaixa() ? vl : doMeu(vl));
  return filtros + `<div class="resumo">${isGer()
    ? `${l.length} atendimento(s) · ${R(tot)} em válidos · mão de obra ${R(sp.serv)} · comissões ${R(somaCom(vl))}`
    : isCaixa() ? `${l.length} atendimento(s) · ${R(tot)} em válidos`
    : `${l.length} atendimento(s) · <b>seus serviços ${R(sp.serv)}</b>`}</div>
  ${l.length ? tabelaAtend(l.slice(0, 300)) : vazio('Nenhum atendimento no período.')}`;
};
function verAtend(id) {
  const a = DB.atendimentos.find(x => x.id === id); if (!a) return;
  if (!podeCaixa() && !envolvido(a)) return;
  const corpo = `<div class="kv"><span>Data</span><b>${dt(a.ts)}</b><span>Quem fez</span><b>${esc(execNome(a))}</b>${execId(a) !== a.uid ? `<span>Registrou</span><b>${esc(a.un)}</b>` : ''}
    <span>Cliente</span><b>${esc(a.cliente || 'Cliente balcão')}${a.tel ? ' · ' + esc(a.tel) : ''}</b>
    <span>Veículo</span><b>${esc(a.veiculo || '—')} ${a.placa ? `<span class="placa">${esc(a.placa)}</span>` : ''}</b>
    <span>Mão de obra</span><b>${R(partes(a).serv)}${isGer() ? ` · comissão ${R(partes(a).com)} (${a.pct ?? pctAtual()}%)` : ''}</b></div>
    <table class="tbl"><thead><tr><th>Item</th><th class="num">Qtd</th><th class="num">Unit.</th><th class="num">Total</th></tr></thead><tbody>${a.itens.map(i => `<tr>
      ${td('', esc(i.nome) + (i.tipo === 'P' ? ' <span class="bd">peça</span>' : '') + (i.precoTab !== undefined && i.precoTab !== i.preco ? ` <span class="bd y" title="Tabela: ${R(i.precoTab)}">preço alterado</span>` : ''), 't1')}
      ${td('Qtd', i.qtd, 'num')}${td('Unit.', R(i.preco), 'num')}${td('Total', R(i.qtd * i.preco), 'num')}</tr>`).join('')}</tbody></table>
    <div class="kv"><span>Subtotal</span><b>${R(a.subtotal)}</b>${a.desconto ? `<span>Desconto</span><b>− ${R(a.desconto)}</b>` : ''}<span>Total</span><b class="big">${R(a.total)}</b><span>Pagamento</span><b>${a.forma}</b></div>
    ${a.obs ? `<p class="mu">Obs.: ${esc(a.obs)}</p>` : ''}
    ${a.status === 'aguardando' ? '<div class="aviso">Aguardando o ADM confirmar o pagamento no caixa.</div>' : ''}${a.conf ? `<p class="mu small">Pagamento confirmado por ${esc(a.conf.un)} em ${dt(a.conf.ts)}.</p>` : ''}
    ${a.status === 'cancelado' ? `<div class="aviso r">Cancelado por ${esc(a.cancel.un)} em ${dt(a.cancel.ts)}: ${esc(a.cancel.motivo)}</div>` : ''}`;
  const bt = [{ t: 'WhatsApp', cls: 'g', fn: () => { whats(a.id); return false; } }, { t: 'Imprimir', fn: () => { imprimirAtend(a.id); return false; } }, { t: 'Fechar' }];
  if (isGer() && a.status !== 'cancelado') bt.unshift({ t: 'Cancelar atendimento', cls: 'r', fn: () => cancelarAtend(a.id) });
  if (podeCaixa() && a.status === 'aguardando') bt.unshift({ t: 'Confirmar pagamento', cls: 'y', fn: () => { confirmarPag(a.id); return false; } });
  modal(`Atendimento #${a.num}`, corpo, bt);
}
/* ---- pagamento que o funcionário mandou para o caixa: o ADM confirma ---- */
const aguardando = () => DB.atendimentos.filter(a => a.status === 'aguardando');
function aguardandoHTML() {
  const l = aguardando(); if (!l.length) return '';
  return `<div class="card destaque aguard"><h3>Aguardando pagamento (${l.length})</h3><p class="mu small" style="margin-bottom:8px">Serviços lançados pela equipe. Confirme quando o cliente pagar: o valor entra no caixa${isGer() ? ' e a comissão passa a contar' : ''}.</p>
    <table class="tbl"><thead><tr><th>Nº / cliente</th><th>Quem fez</th><th>Hora</th><th>Forma</th><th class="num">Valor</th><th></th></tr></thead><tbody>${l.map(a => `<tr>
    ${td('', `#${a.num} ${esc(a.cliente || 'Cliente balcão')}${a.placa ? ` <span class="placa">${esc(a.placa)}</span>` : ''}`, 't1')}${td('Quem fez', esc(primeiro(execNome(a))))}${td('Hora', dt(a.ts))}${td('Forma', a.forma)}${td('Valor', `<b>${R(a.total)}</b>`, 'num')}
    ${td('', `<button class="btn sm" onclick="verAtend('${a.id}')">Ver</button><button class="btn sm y" onclick="confirmarPag('${a.id}')">Confirmar pagamento</button>`, 'acoes')}</tr>`).join('')}</tbody></table></div>`;
}
function confirmarPag(id) {
  if (!podeCaixa()) return;
  const a = DB.atendimentos.find(x => x.id === id); if (!a || a.status !== 'aguardando') return toast('Esse atendimento não está mais aguardando.', 'err');
  if (!caixaAberto()) return modal('Caixa fechado', '<p>Abra o caixa para confirmar o pagamento.</p>', [{ t: 'Voltar' }, { t: 'Abrir caixa agora', cls: 'y', fn: abrirCaixa }]);
  modal(`Confirmar pagamento · #${a.num}`, `<div class="kv"><span>Cliente</span><b>${esc(a.cliente || 'Cliente balcão')}${a.placa ? ` <span class="placa">${esc(a.placa)}</span>` : ''}</b><span>Quem fez</span><b>${esc(execNome(a))}</b>
      <span>Itens</span><b>${esc(resumoItens(a))}</b><span>Subtotal</span><b>${R(a.subtotal)}</b></div>
    <div class="row"><label>Desconto (R$)<input id="m_desc" inputmode="decimal" value="${a.desconto ? fmtN(a.desconto) : ''}" placeholder="0,00" oninput="document.getElementById('m_tot').textContent=R(Math.max(0,${a.subtotal}-Math.min(${a.subtotal},Math.max(0,num(this.value)))))"></label>
      <label>Forma<select id="m_forma">${opts(FORMAS, a.forma)}</select></label></div>
    <p style="font-family:var(--cond);font-size:28px;font-weight:700">Recebido: <span id="m_tot">${R(a.total)}</span></p>`,
    [{ t: 'Voltar' }, { t: 'Confirmar pagamento', cls: 'y', fn: () => {
      const cx = caixaAberto();
      if (a.status !== 'aguardando' || !cx) { toast('A situação mudou em outro celular. Confira de novo.', 'err'); rv(); return; }
      const ts = agora(), antes = { desconto: a.desconto, total: a.total, forma: a.forma };
      a.desconto = r2(Math.min(a.subtotal, Math.max(0, num(val('m_desc'))))); a.total = r2(a.subtotal - a.desconto); a.forma = val('m_forma');
      a.status = 'ok'; a.caixaId = cx.id; a.conf = { ts, uid: ME.id, un: ME.nome };
      if (a.total > 0) DB.movCaixa.push({ id: uid(), ts, uid: ME.id, un: ME.nome, caixaId: cx.id, tipo: 'E', cat: 'Atendimento', forma: a.forma, desc: `Atendimento #${a.num}${a.placa ? ' · ' + a.placa : ''} (lançado por ${primeiro(a.un)})`, valor: a.total, ref: a.id });
      log('caixa', 'Pagamento confirmado', `#${a.num} · ${R(a.total)} · ${a.forma} · feito por ${execNome(a)}${antes.total !== a.total ? ` · valor lançado ${R(antes.total)}` : ''}`, { atendimento: a.id, antes, depois: { desconto: a.desconto, total: a.total, forma: a.forma } });
      save().then(ok => { if (ok) toast(`Pagamento de #${a.num} confirmado.`); }); rv();
    } }]);
}
function cancelarAtend(id) {
  if (!isGer()) return;
  const a = DB.atendimentos.find(x => x.id === id); if (!a || (a.status !== 'ok' && a.status !== 'aguardando')) return;
  const c = caixaAberto(), pago = a.status === 'ok';
  if (pago && a.total > 0 && !c) { toast('Abra o caixa para registrar a devolução do valor.', 'err'); return; }
  modal(`Cancelar #${a.num}`, `<p>As peças voltam para o estoque${pago && a.total > 0 ? ` e entra uma saída de <b>${R(a.total)}</b> (${a.forma}) no caixa aberto, como estorno` : pago ? '' : ' (o pagamento ainda não tinha entrado no caixa)'}.</p>${a.acerto ? `<div class="aviso">A comissão deste atendimento (${R(partes(a).com)}) já foi paga a ${esc(primeiro(execNome(a)))}. Ela será descontada no próximo acerto.</div>` : ''}<label>Motivo<textarea id="m_mot"></textarea></label>`,
    [{ t: 'Voltar' }, {
      t: 'Cancelar atendimento', cls: 'r', fn: () => {
        const mot = val('m_mot'); if (mot.length < 3) { toast('Informe o motivo.', 'err'); return false; }
        const cx = caixaAberto();
        if (a.status !== (pago ? 'ok' : 'aguardando') || (pago && a.total > 0 && !cx)) { toast('A situação mudou em outro celular. Confira de novo.', 'err'); return; }
        const ts = agora();
        a.status = 'cancelado'; a.cancel = { ts, uid: ME.id, un: ME.nome, motivo: mot };
        a.itens.filter(i => i.tipo === 'P').forEach(i => {
          const p = DB.produtos.find(x => x.id === i.ref); if (!p) return;
          p.qtd += i.qtd;
          DB.movEstoque.push({ id: uid(), ts, uid: ME.id, un: ME.nome, prod: p.id, pn: p.nome, tipo: 'Estorno', qtd: i.qtd, saldo: p.qtd, obs: `Cancelamento do atendimento #${a.num}` });
        });
        if (pago && a.total > 0) DB.movCaixa.push({ id: uid(), ts, uid: ME.id, un: ME.nome, caixaId: cx.id, tipo: 'S', cat: 'Estorno', forma: a.forma, desc: `Estorno do atendimento #${a.num}`, valor: a.total, ref: a.id });
        log('atendimento', 'Atendimento cancelado', `#${a.num} · ${R(a.total)} · ${mot}`, { atendimento: a.id, motivo: mot });
        save(); rv(); toast('Atendimento cancelado.');
      }
    }]);
}
function textoComprovante(a) {
  const L = [`*${DB.config.loja}*`, ...(DB.config.endereco ? [DB.config.endereco] : []), `Atendimento nº ${a.num} · ${dt(a.ts)}`];
  if (a.placa || a.veiculo) L.push(`Veículo: ${[a.veiculo, a.placa].filter(Boolean).join(' · ')}`);
  L.push('');
  a.itens.forEach(i => L.push(`${i.qtd}× ${i.nome} — ${R(i.qtd * i.preco)}`));
  if (a.desconto) L.push(`Desconto: −${R(a.desconto)}`);
  L.push(`*Total: ${R(a.total)}* (${a.forma})`);
  if (a.status === 'cancelado') L.push('*ATENDIMENTO CANCELADO*'); else if (a.status === 'aguardando') L.push('_Aguardando confirmação do pagamento_');
  L.push('', DB.config.rodape);
  return L.join('\n');
}
function whats(id) {
  const a = DB.atendimentos.find(x => x.id === id); if (!a) return;
  let t = a.tel.replace(/\D/g, '');
  if (t && t.length <= 11) t = '55' + t;
  window.open(`https://wa.me/${t}?text=${encodeURIComponent(textoComprovante(a))}`, '_blank', 'noopener');
  log('atendimento', 'Comprovante enviado', `#${a.num} pelo WhatsApp`); save();
}
function imprimirAtend(id) {
  const a = DB.atendimentos.find(x => x.id === id); if (!a) return;
  const cfg = DB.config;
  $('#print').innerHTML = `<div class="rc"><div class="rc-h"><b>${esc(cfg.loja).toUpperCase()}</b>${cfg.endereco ? `<div>${esc(cfg.endereco)}</div>` : ''}</div><div class="rc-l"></div>
    <div>Atendimento nº ${a.num}</div><div>${dt(a.ts)}</div>${a.cliente ? `<div>Cliente: ${esc(a.cliente)}</div>` : ''}${a.placa || a.veiculo ? `<div>Veículo: ${esc([a.veiculo, a.placa].filter(Boolean).join(' · '))}</div>` : ''}
    <div class="rc-l"></div><table>${a.itens.map(i => `<tr><td>${i.qtd}x ${esc(i.nome)}</td><td>${fmtN(i.qtd * i.preco)}</td></tr>`).join('')}</table><div class="rc-l"></div>
    ${a.desconto ? `<div class="rc-r"><span>Desconto</span><span>-${fmtN(a.desconto)}</span></div>` : ''}
    <div class="rc-r big"><span>TOTAL</span><span>${R(a.total)}</span></div><div>Pagamento: ${a.forma}</div><div>Atendente: ${esc(primeiro(execNome(a)))}</div>
    ${a.status === 'cancelado' ? '<div><b>*** CANCELADO ***</b></div>' : a.status === 'aguardando' ? '<div><b>AGUARDANDO PAGAMENTO</b></div>' : ''}<div class="rc-l"></div><div class="rc-f">${esc(cfg.rodape)}<br>Não é documento fiscal.</div></div>`;
  log('atendimento', 'Comprovante impresso', `#${a.num}`); save();
  setTimeout(() => window.print(), 50);
}

/* ================= CAIXA ================= */
const caixaAberto = () => DB.caixas.find(c => c.status === 'aberto');
function resumoCaixa(c) {
  const r = { formas: {}, ent: 0, sai: 0, din: 0 };
  FORMAS.forEach(f => r.formas[f] = 0);
  DB.movCaixa.filter(m => m.caixaId === c.id && !m.cancelado).forEach(m => {
    if (m.tipo === 'E') { r.ent += m.valor; r.formas[m.forma] = (r.formas[m.forma] || 0) + m.valor; if (m.forma === 'Dinheiro') r.din += m.valor; }
    else { r.sai += m.valor; if (m.forma === 'Dinheiro') r.din -= m.valor; }
  });
  r.esperado = r2(c.troco + r.din);
  return r;
}
function gravarAbertura(u, troco) {
  const c = { id: uid(), ts: agora(), uid: u.id, un: u.nome, troco, status: 'aberto' };
  DB.caixas.push(c);
  log('caixa', 'Caixa aberto', `Troco inicial ${R(troco)}`, { caixa: c }, u);
  return c;
}
function abrirCaixa() {
  if (!podeCaixa()) return toast('Só o ADM ou o Caixa abre o caixa.', 'err');
  if (caixaAberto()) { toast('O caixa já está aberto.'); return; }
  modal('Abrir caixa', `<p class="mu">Conte o dinheiro que está na gaveta para começar o dia.</p><label>Troco inicial (R$)<input id="m_troco" inputmode="decimal" placeholder="0,00"></label>`,
    [{ t: 'Cancelar' }, {
      t: 'Abrir caixa', cls: 'y', fn: () => {
        if (caixaAberto()) { toast('Outro celular já abriu o caixa.'); render(); return; }
        gravarAbertura(ME, Math.max(0, num(val('m_troco'))));
        save().then(ok => { if (ok) toast('Caixa aberto. Bom trabalho!'); });
        render();
      }
    }]);
}
function gravarMovCx(u, c, tipo, cat, forma, desc, valor) {
  const m = { id: uid(), ts: agora(), uid: u.id, un: u.nome, caixaId: c.id, tipo, cat, forma, desc, valor };
  DB.movCaixa.push(m);
  log('caixa', tipo === 'E' ? 'Entrada no caixa' : 'Saída do caixa', `${cat} · ${desc} · ${R(valor)} (${forma})`, { mov: m }, u);
  return m;
}
function lancarCaixa(tipo) {
  if (!podeCaixa()) return toast('Lançamentos no caixa são feitos pelo ADM ou pelo Caixa.', 'err');
  if (!caixaAberto()) return toast('Abra o caixa primeiro.', 'err');
  modal(tipo === 'E' ? 'Entrada no caixa' : 'Saída do caixa', `<div class="row"><label>Categoria<select id="m_cat">${opts(tipo === 'E' ? CAT_ENT : CAT_SAI)}</select></label><label>Forma<select id="m_forma">${opts(FORMAS)}</select></label></div>
    <label>Descrição<input id="m_desc" placeholder="${tipo === 'E' ? 'Ex.: venda de bico avulso' : 'Ex.: almoço, compra de cola'}"></label><label>Valor (R$)<input id="m_val" inputmode="decimal" placeholder="0,00"></label>`,
    [{ t: 'Cancelar' }, {
      t: 'Lançar', cls: 'y', fn: () => {
        const v = num(val('m_val')), d = val('m_desc'), c = caixaAberto();
        if (v <= 0) { toast('Informe um valor.', 'err'); return false; }
        if (!d) { toast('Descreva o lançamento.', 'err'); return false; }
        if (!c) { toast('O caixa foi fechado em outro celular.', 'err'); rv(); return; }
        gravarMovCx(ME, c, tipo, val('m_cat'), val('m_forma'), d, v);
        save().then(ok => { if (ok) toast('Lançamento registrado.'); }); rv();
      }
    }]);
}
function cancelarMovCx(id) {
  if (!isGer()) return;
  const m = DB.movCaixa.find(x => x.id === id); if (!m || m.ref || m.cancelado) return;
  modal('Cancelar lançamento', `<p>${m.tipo === 'E' ? 'Entrada' : 'Saída'} de <b>${R(m.valor)}</b> · ${esc(m.desc)}</p><label>Motivo<input id="m_mot"></label>`, [{ t: 'Voltar' }, {
    t: 'Cancelar lançamento', cls: 'r', fn: () => {
      const mot = val('m_mot'); if (mot.length < 3) { toast('Informe o motivo.', 'err'); return false; }
      m.cancelado = { ts: agora(), uid: ME.id, un: ME.nome, motivo: mot };
      log('caixa', 'Lançamento cancelado', `${m.desc} · ${R(m.valor)} · ${mot}`, { mov: m.id, motivo: mot }); save(); rv();
    }
  }]);
}
function gravarFechamento(u, c, contado, obs) {
  const r = resumoCaixa(c);
  Object.assign(c, { status: 'fechado', fechadoEm: agora(), fuid: u.id, fun: u.nome, contado, esperado: r.esperado, diferenca: r2(contado - r.esperado), formas: r.formas, entradas: r2(r.ent), saidas: r2(r.sai), obs });
  log('caixa', 'Caixa fechado', `Dinheiro contado: ${R(contado)}`, { caixa: c }, u);   // esperado e diferença ficam só nos dados (fechamento cego)
}
function fecharCaixa() {
  if (!podeCaixa()) return toast('Só o ADM ou o Caixa fecha o caixa.', 'err');
  const c = caixaAberto(); if (!c) return;
  const r = resumoCaixa(c);
  modal('Fechar caixa', `${aguardando().length ? `<div class="aviso">${aguardando().length} atendimento(s) ainda aguardando pagamento (${R(sum(aguardando(), 'total'))}). Confirme antes de fechar, se já foram pagos.</div>` : ''}<p>Conte o <b>dinheiro em espécie</b> da gaveta (com o troco) e digite o total.</p>
    ${isGer() ? `<p class="mu">O sistema espera <b>${R(r.esperado)}</b>.</p>` : '<p class="mu">A conferência vai para a gerência.</p>'}
    <label>Dinheiro contado (R$)<input id="m_cont" inputmode="decimal" placeholder="0,00"></label><label>Observação<textarea id="m_obs"></textarea></label>`,
    [{ t: 'Voltar' }, {
      t: 'Fechar caixa', cls: 'r', fn: () => {
        const raw = val('m_cont'); if (raw === '') { toast('Informe o valor contado.', 'err'); return false; }
        if (c.status !== 'aberto') { toast('Esse caixa já foi fechado em outro celular.', 'err'); render(); return; }
        gravarFechamento(ME, c, num(raw), val('m_obs'));
        save().then(ok => { if (!ok) return; if (isGer()) modal('Caixa fechado', resumoFechamento(c)); else toast('Caixa fechado. Conferência registrada.'); });
        render();
      }
    }]);
}
function resumoFechamento(c) {
  const d = c.diferenca || 0;
  return `<div class="kv"><span>Aberto</span><b>${dt(c.ts)} · ${esc(primeiro(c.un))}</b><span>Fechado</span><b>${c.fechadoEm ? dt(c.fechadoEm) + ' · ' + esc(primeiro(c.fun)) : '—'}</b>
    <span>Troco inicial</span><b>${R(c.troco)}</b>${FORMAS.map(f => `<span>${f}</span><b>${R(c.formas ? c.formas[f] : 0)}</b>`).join('')}
    <span>Saídas</span><b>${R(c.saidas)}</b><span>Esperado</span><b>${R(c.esperado)}</b><span>Contado</span><b>${R(c.contado)}</b>
    <span>Diferença</span><b class="${d < 0 ? 'neg' : d > 0 ? 'pos' : ''}">${d === 0 ? 'Bateu certinho' : R(d) + (d < 0 ? ' (faltou)' : ' (sobrou)')}</b></div>${c.obs ? `<p class="mu">Obs.: ${esc(c.obs)}</p>` : ''}`;
}
function tabelaMovCx(l, podeCancelar) {
  if (!l.length) return vazio('Nenhum lançamento ainda.');
  return `<table class="tbl"><thead><tr><th>Descrição</th><th>Hora</th><th>Forma</th><th>Por</th><th class="num">Valor</th><th></th></tr></thead><tbody>${l.map(m => `<tr class="${m.cancelado ? 'cx' : ''}">
    ${td('', `<span class="bd ${m.tipo === 'E' ? 'g' : 'r'}">${m.tipo === 'E' ? 'Entrada' : 'Saída'}</span> ${esc(m.desc)} <span class="mu small">${esc(m.cat)}</span>`, 't1')}
    ${td('Hora', hr(m.ts))}${td('Forma', m.forma)}${td('Por', esc(primeiro(m.un)))}
    ${td('Valor', `<b class="${m.tipo === 'E' ? 'pos' : 'neg'}">${m.tipo === 'E' ? '+' : '−'} ${R(m.valor)}</b>`, 'num')}
    ${td('', podeCancelar && !m.ref && !m.cancelado ? `<button class="btn sm r" onclick="cancelarMovCx('${m.id}')">Cancelar</button>` : (m.cancelado ? `<span class="mu small">cancelado: ${esc(m.cancelado.motivo)}</span>` : ''), 'acoes')}</tr>`).join('')}</tbody></table>`;
}
VIEWS.caixa = () => {
  const c = caixaAberto(); let h = podeCaixa() ? aguardandoHTML() : '';
  if (!podeCaixa()) {   // só ADM e Caixa mexem no caixa; o funcionário só acompanha o que mandou
    const meus = aguardando().filter(envolvido);
    return `<div class="card destaque"><h3>Caixa ${c ? 'aberto' : 'fechado'}</h3><p class="mu">${c ? `Aberto por ${esc(c.un)} às ${hr(c.ts)}.` : 'O ADM ainda não abriu o caixa.'} Só o ADM abre, fecha e lança no caixa. ${vaiProCaixa() ? 'Você lança o serviço e toca em <b>Enviar para o caixa</b>.' : 'Você lança o serviço e o valor entra no caixa aberto pelo ADM.'}</p></div>
      <div class="card"><h3>Seus serviços aguardando pagamento</h3>${meus.length ? tabelaAtend(meus.slice().reverse()) : vazio('Nada aguardando. Tudo confirmado.')}</div>`;
  }
  if (!c) h += `<div class="card destaque"><h3>Caixa fechado</h3><p class="mu" style="margin-bottom:12px">Abra o caixa informando o troco da gaveta. Todo atendimento entra aqui automaticamente.</p><button class="btn y big w100" onclick="abrirCaixa()">Abrir caixa</button></div>`;
  else {
    const r = resumoCaixa(c), movs = DB.movCaixa.filter(m => m.caixaId === c.id).slice().reverse();
    h += `<div class="card destaque"><div class="cxhead"><div><h3>Caixa aberto</h3><p class="mu">Por ${esc(c.un)} · ${dt(c.ts)} · troco ${R(c.troco)}</p></div></div>
      <div class="cxbtns"><button class="btn y lg" onclick="lancarCaixa('E')">+ Entrada</button><button class="btn lg" onclick="lancarCaixa('S')">− Saída</button><button class="btn r lg" onclick="fecharCaixa()">Fechar caixa</button></div>
      ${isGer() ? `<div class="stats" style="margin:14px 0 0">${FORMAS.map(f => `<div class="stat"><span>${f}</span><b>${R(r.formas[f])}</b></div>`).join('')}<div class="stat warn"><span>Saídas</span><b>${R(r.sai)}</b></div><div class="stat y"><span>Dinheiro na gaveta</span><b>${R(r.esperado)}</b><small>esperado</small></div></div>` : ''}
    </div>
    <div class="card"><h3>Lançamentos deste caixa</h3>${tabelaMovCx(movs, isGer())}</div>`;
  }
  if (isGer()) {
    const f = F.cx || (F.cx = { de: isoD(Date.now() - 29 * 864e5), ate: isoD(Date.now()) });
    const l = DB.caixas.filter(x => x.status === 'fechado' && x.ts >= fromIso(f.de) && x.ts <= fromIso(f.ate, true)).reverse();
    const difs = sum(l, 'diferenca');
    h += `<div class="card"><h3>Caixas anteriores</h3><div class="filtros">${filtroDatas('cx')}</div>
      <div class="resumo">${l.length} fechamento(s) · diferença acumulada <b class="${difs < 0 ? 'neg' : difs > 0 ? 'pos' : ''}">${R(difs)}</b></div>
      ${l.length ? `<table class="tbl"><thead><tr><th>Dia</th><th>Abriu / fechou</th><th class="num">Entradas</th><th class="num">Saídas</th><th class="num">Esperado</th><th class="num">Contado</th><th class="num">Diferença</th></tr></thead><tbody>${l.map(x => `<tr class="click" onclick="verCaixa('${x.id}')">
        ${td('', new Date(x.ts).toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit', month: '2-digit' }), 't1')}${td('Abriu / fechou', `${esc(primeiro(x.un))} / ${esc(primeiro(x.fun))}`)}
        ${td('Entradas', R(x.entradas), 'num')}${td('Saídas', R(x.saidas), 'num')}${td('Esperado', R(x.esperado), 'num')}${td('Contado', R(x.contado), 'num')}
        ${td('Diferença', `<b class="${x.diferenca < 0 ? 'neg' : x.diferenca > 0 ? 'pos' : ''}">${x.diferenca === 0 ? 'ok' : R(x.diferenca)}</b>`, 'num')}</tr>`).join('')}</tbody></table>` : vazio('Nenhum caixa fechado no período.')}</div>`;
  }
  return h;
};
function verCaixa(id) {
  const c = DB.caixas.find(x => x.id === id); if (!c) return;
  const abrir = () => modal('Caixa de ' + new Date(c.ts).toLocaleDateString('pt-BR'), resumoFechamento(c) + '<h3 style="margin-top:6px">Lançamentos</h3>' + tabelaMovCx(DB.movCaixa.filter(m => m.caixaId === c.id).slice().reverse(), false));
  if (MODO === 'nuvem' && c.ts < DESDE) { toast('Buscando os lançamentos desse dia…'); buscarAntigos(dia0(c.ts), ['movCaixa']).then(abrir, abrir); }
  else abrir();
}

/* ================= ESTOQUE ================= */
VIEWS.estoque = () => {
  const f = F.es || (F.es = { tab: 'p', q: '', cat: '', veic: '', baixo: false, inat: false, de: isoD(Date.now() - 29 * 864e5), ate: isoD(Date.now()), tipo: '', mq: '' });
  const tabs = `<div class="tabs"><button class="${f.tab === 'p' ? 'on' : ''}" onclick="F.es.tab='p';rv()">Produtos</button>${isGer() ? `<button class="${f.tab === 'c' ? 'on' : ''}" onclick="F.es.tab='c';rv()">Configurar</button>` : ''}<button class="${f.tab === 'm' ? 'on' : ''}" onclick="F.es.tab='m';rv()">Movimentações</button></div>`;
  if (f.tab === 'm') return tabs + movsEstoque(f);
  if (f.tab === 'c' && isGer()) return tabs + configEstoque(f);
  let l = DB.produtos.filter(p => f.inat ? !p.ativo : p.ativo);
  if (f.cat) l = l.filter(p => p.cat === f.cat);
  if (f.veic) l = l.filter(p => p.veic === f.veic || p.veic === 'Carro e moto');
  if (f.baixo) l = l.filter(baixoEst);
  if (f.q) { const q = f.q.toLowerCase(); l = l.filter(p => (p.nome + ' ' + p.cat + ' ' + (p.medida || '') + ' ' + (p.cod || '')).toLowerCase().includes(q)); }
  l.sort(byNome);
  const at = DB.produtos.filter(p => p.ativo);
  const vc = at.reduce((s, p) => s + Math.max(0, p.qtd) * p.custo, 0), vv = at.reduce((s, p) => s + Math.max(0, p.qtd) * p.preco, 0);
  return tabs + `<div class="filtros">
    <label class="grow">Buscar<input type="search" value="${esc(f.q)}" placeholder="nome, medida, categoria" onchange="F.es.q=this.value;rv()"></label>
    <label>Categoria<select onchange="F.es.cat=this.value;rv()"><option value="">Todas</option>${opts(CATEGORIAS, f.cat)}</select></label>
    <label>Veículo<select onchange="F.es.veic=this.value;rv()"><option value="">Todos</option>${opts(['Carro', 'Moto'], f.veic)}</select></label>
    <label class="chk"><input type="checkbox" ${f.baixo ? 'checked' : ''} onchange="F.es.baixo=this.checked;rv()"> Só estoque baixo</label>
    ${isGer() ? `<label class="chk"><input type="checkbox" ${f.inat ? 'checked' : ''} onchange="F.es.inat=this.checked;rv()"> Inativos</label><button class="btn y" onclick="formProd()">Novo produto</button>` : ''}
  </div>
  ${isGer() ? `<div class="resumo">${at.length} produtos · em estoque: ${R(vc)} a custo, ${R(vv)} a preço de venda</div>` : ''}
  ${l.length ? `<table class="tbl"><thead><tr><th>Produto</th><th>Categoria</th><th class="num">Qtd</th><th class="num">Mín.</th>${isGer() ? '<th class="num">Custo</th>' : ''}<th class="num">Preço</th><th></th></tr></thead><tbody>${l.map(p => `<tr>
    ${td('', `${esc(p.nome)}${p.cod ? ` <span class="mu small">${esc(p.cod)}</span>` : ''}`, 't1')}${td('Categoria', `<span class="mu">${esc(p.cat)}</span>`)}
    ${td('Quantidade', `<span class="qt ${baixoEst(p) ? 'low' : ''}">${p.qtd} ${esc(p.un)}</span>`, 'num')}${td('Mínimo', p.min, 'num')}
    ${isGer() ? td('Custo', R(p.custo), 'num') : ''}${td('Preço', R(p.preco), 'num')}
    ${td('', `<button class="btn sm" onclick="movEst('${p.id}','E')">+ Entrada</button><button class="btn sm" onclick="movEst('${p.id}','S')">− Saída</button>${isGer() ? `<button class="btn sm" onclick="movEst('${p.id}','A')">Ajuste</button><button class="btn sm" onclick="formProd('${p.id}')">Editar</button>` : ''}`, 'acoes')}</tr>`).join('')}</tbody></table>`
      : vazio(DB.produtos.length ? 'Nenhum produto encontrado.' : 'Nenhum produto cadastrado ainda.')}`;
};
/* ---- configurar o estoque: preço, custo, mínimo e ativo de vários produtos numa tela só ---- */
const ESTQ_ED = {};   // alterações ainda não salvas: { id: { preco, custo, min, ativo } }
function configEstoque(f) {
  let l = DB.produtos.slice();
  if (f.cat) l = l.filter(p => p.cat === f.cat);
  if (f.veic) l = l.filter(p => p.veic === f.veic || p.veic === 'Carro e moto');
  if (f.q) { const q = f.q.toLowerCase(); l = l.filter(p => (p.nome + ' ' + p.cat + ' ' + (p.medida || '') + ' ' + (p.cod || '')).toLowerCase().includes(q)); }
  l.sort((a, b) => (b.ativo - a.ativo) || a.cat.localeCompare(b.cat) || byNome(a, b));
  const faltam = produtosPadrao().filter(x => !DB.produtos.some(p => p.nome.toLowerCase() === x.nome.toLowerCase())).length;
  const v = (p, k) => (ESTQ_ED[p.id] && ESTQ_ED[p.id][k] !== undefined ? ESTQ_ED[p.id][k] : p[k]);
  const n = Object.keys(ESTQ_ED).length;
  return `<div class="filtros">
    <label class="grow">Buscar<input type="search" value="${esc(f.q)}" placeholder="nome, medida, categoria" onchange="F.es.q=this.value;rv()"></label>
    <label>Categoria<select onchange="F.es.cat=this.value;rv()"><option value="">Todas</option>${opts(CATEGORIAS, f.cat)}</select></label>
    <label>Veículo<select onchange="F.es.veic=this.value;rv()"><option value="">Todos</option>${opts(['Carro', 'Moto'], f.veic)}</select></label>
    <button class="btn y" onclick="formProd()">Novo produto</button>
  </div>
  <div class="aviso"><span>Aqui é só a configuração: preço, custo, mínimo para alerta e o que a oficina trabalha. <b>Quantidade</b> entra depois, por Entrada ou Ajuste.</span></div>
  ${faltam ? `<div class="barra"><span class="mu">${faltam} item(ns) da lista padrão ainda não estão cadastrados.</span><button class="btn" onclick="completarEstoque()">Incluir lista padrão</button></div>` : ''}
  <div class="resumo">${l.length} produto(s) · ${l.filter(p => v(p, 'ativo')).length} em uso</div>
  ${l.length ? `<table class="tbl cfg"><thead><tr><th>Produto</th><th>Usa</th><th class="num">Custo</th><th class="num">Preço</th><th class="num">Mínimo</th></tr></thead><tbody>${l.map(p => `<tr class="${v(p, 'ativo') ? '' : 'cx'}">
    ${td('', `${esc(p.nome)} <span class="mu small">${esc(p.cat)}${p.veic ? ' · ' + esc(p.veic) : ''}</span> <button class="btn link sm" onclick="formProd('${p.id}')">editar</button>`, 't1')}
    ${td('Trabalha com', `<label class="chk"><input type="checkbox" ${v(p, 'ativo') ? 'checked' : ''} onchange="edEst('${p.id}','ativo',this.checked)"> sim</label>`, 'usa')}
    ${td('Custo (R$)', `<input inputmode="decimal" value="${v(p, 'custo') ? fmtN(v(p, 'custo')) : ''}" placeholder="0,00" onchange="edEst('${p.id}','custo',this.value)">`, 'num')}
    ${td('Preço (R$)', `<input inputmode="decimal" value="${v(p, 'preco') ? fmtN(v(p, 'preco')) : ''}" placeholder="0,00" onchange="edEst('${p.id}','preco',this.value)">`, 'num')}
    ${td('Mínimo', `<input type="number" inputmode="numeric" min="0" step="1" value="${v(p, 'min')}" onchange="edEst('${p.id}','min',this.value)">`, 'num')}</tr>`).join('')}</tbody></table>` : vazio('Nenhum produto com esse filtro.')}
  <div id="estq-salvar">${barraSalvarEst()}</div>`;
}
const barraSalvarEst = () => { const n = Object.keys(ESTQ_ED).length; return n ? `<div class="salvar-fixo"><span>${n} produto(s) alterado(s)</span><button class="btn" onclick="descartarEst()">Descartar</button><button class="btn y" onclick="salvarEst()">Salvar</button></div>` : ''; };
function edEst(id, k, valor) {
  const p = DB.produtos.find(x => x.id === id); if (!p) return;
  const novo = k === 'ativo' ? !!valor : k === 'min' ? Math.max(0, parseInt(valor, 10) || 0) : r2(Math.max(0, num(valor)));
  const e = ESTQ_ED[id] || (ESTQ_ED[id] = {});
  if (novo === p[k]) delete e[k]; else e[k] = novo;
  if (!Object.keys(e).length) delete ESTQ_ED[id];
  if ((k === 'preco' || k === 'custo') && event && event.target) event.target.value = novo ? fmtN(novo) : '';
  if (k === 'ativo') { const tr = event && event.target && event.target.closest('tr'); if (tr) tr.classList.toggle('cx', !novo); }
  const b = $('#estq-salvar'); if (b) b.innerHTML = barraSalvarEst();
}
function descartarEst() { Object.keys(ESTQ_ED).forEach(k => delete ESTQ_ED[k]); rv(); }
function salvarEst() {
  if (!isGer()) return;
  const mud = [];
  Object.entries(ESTQ_ED).forEach(([id, e]) => {
    const p = DB.produtos.find(x => x.id === id); if (!p) return;
    const antes = {}; Object.keys(e).forEach(k => antes[k] = p[k]);
    Object.assign(p, e); mud.push({ id, nome: p.nome, antes, depois: e });
  });
  if (!mud.length) return;
  const rot = k => ({ preco: 'preço', custo: 'custo', min: 'mínimo', ativo: 'em uso' })[k];
  log('estoque', 'Estoque configurado', `${mud.length} produto(s): ` + mud.slice(0, 6).map(m => `${m.nome} (${Object.keys(m.depois).map(rot).join(', ')})`).join('; ') + (mud.length > 6 ? '…' : ''), { alteracoes: mud });
  Object.keys(ESTQ_ED).forEach(k => delete ESTQ_ED[k]);
  save().then(ok => { if (ok) toast(`${mud.length} produto(s) salvos.`); }); rv();
}
function completarEstoque() {
  if (!isGer()) return;
  const novos = produtosPadrao().filter(x => !DB.produtos.some(p => p.nome.toLowerCase() === x.nome.toLowerCase()));
  if (!novos.length) return toast('A lista padrão já está toda cadastrada.');
  confirma(`Incluir <b>${novos.length}</b> produto(s) da lista padrão (pneus por medida, câmaras, válvulas, remendos, óleo e peças de moto)?<br><span class="mu small">Entram sem quantidade e sem preço. O que a oficina não trabalha você desmarca em "Usa".</span>`, () => {
    DB.produtos.push(...novos);
    log('estoque', 'Lista padrão incluída', `${novos.length} produto(s) sem quantidade`, { nomes: novos.map(p => p.nome) });
    save().then(ok => { if (ok) toast(`${novos.length} produto(s) incluídos.`); }); rv();
  });
}
function movsEstoque(f) {
  const filtros = `<div class="filtros"><label class="grow">Buscar<input type="search" value="${esc(f.mq)}" placeholder="produto, pessoa, observação" onchange="F.es.mq=this.value;rv()"></label>${filtroDatas('es')}
    <label>Tipo<select onchange="F.es.tipo=this.value;rv()"><option value="">Todos</option>${opts(['Entrada', 'Saída', 'Venda', 'Ajuste', 'Estorno'], f.tipo)}</select></label></div>`;
  if (!periodoPronto(fromIso(f.de))) return filtros + carregando();
  let l = DB.movEstoque.filter(m => m.ts >= fromIso(f.de) && m.ts <= fromIso(f.ate, true));
  if (f.tipo) l = l.filter(m => m.tipo === f.tipo);
  if (f.mq) { const q = f.mq.toLowerCase(); l = l.filter(m => (m.pn + ' ' + m.obs + ' ' + m.un).toLowerCase().includes(q)); }
  l = l.slice().reverse();
  return filtros + `<div class="resumo">${l.length} movimentação(ões)</div>
    ${l.length ? `<table class="tbl"><thead><tr><th>Produto</th><th>Quando</th><th>Tipo</th><th class="num">Qtd</th><th class="num">Saldo</th><th>Obs.</th><th>Por</th></tr></thead><tbody>${l.slice(0, 400).map(m => `<tr>
      ${td('', esc(m.pn), 't1')}${td('Quando', dt(m.ts))}${td('Tipo', `<span class="bd ${m.qtd > 0 ? 'g' : 'r'}">${m.tipo}</span>`)}
      ${td('Qtd', `<b class="${m.qtd > 0 ? 'pos' : 'neg'}">${m.qtd > 0 ? '+' : ''}${m.qtd}</b>`, 'num')}${td('Saldo', m.saldo, 'num')}${td('Obs.', `<span class="mu">${esc(m.obs)}</span>`)}${td('Por', esc(primeiro(m.un)))}</tr>`).join('')}</tbody></table>` : vazio('Nenhuma movimentação no período.')}`;
}
function movEst(id, tipo) {
  const p = DB.produtos.find(x => x.id === id); if (!p) return;
  if (tipo === 'A' && !isGer()) return;
  const tit = { E: 'Entrada de estoque', S: 'Saída de estoque', A: 'Ajuste de inventário' }[tipo];
  let corpo = `<p><b>${esc(p.nome)}</b><br><span class="mu">Saldo atual: ${p.qtd} ${esc(p.un)}</span></p>`;
  if (tipo === 'E') corpo += `<div class="row"><label>Quantidade<input id="m_q" type="number" inputmode="numeric" min="1" step="1"></label>${isGer() ? `<label>Custo unitário (R$)<input id="m_c" inputmode="decimal" placeholder="${fmtN(p.custo)}"></label>` : ''}</div><label>Fornecedor / nota<input id="m_o"></label>`;
  if (tipo === 'S') corpo += `<div class="row"><label>Quantidade<input id="m_q" type="number" inputmode="numeric" min="1" step="1"></label><label>Motivo<select id="m_m">${opts(MOT_SAIDA)}</select></label></div><label>Observação<input id="m_o"></label>`;
  if (tipo === 'A') corpo += `<label>Quantidade contada na prateleira<input id="m_q" type="number" inputmode="numeric" step="1" value="${p.qtd}"></label><label>Motivo do ajuste<input id="m_o" placeholder="Ex.: inventário do mês"></label>`;
  modal(tit, corpo, [{ t: 'Cancelar' }, {
    t: 'Registrar', cls: 'y', fn: () => {
      const q = parseInt(val('m_q'), 10), obs = val('m_o'), motivo = tipo === 'S' ? val('m_m') : '';
      if (tipo !== 'A' && !(q > 0)) { toast('Informe a quantidade.', 'err'); return false; }
      if (tipo === 'A' && (isNaN(q) || q < 0)) { toast('Informe a quantidade contada.', 'err'); return false; }
      if (tipo === 'A' && !obs) { toast('Informe o motivo do ajuste.', 'err'); return false; }
      if (tipo === 'S' && q > p.qtd) { toast('Quantidade maior que o saldo. Peça um ajuste à gerência.', 'err'); return false; }
      const antes = p.qtd; let delta, rot, extra = '';
      if (tipo === 'E') {
        delta = q; rot = 'Entrada';
        const c = val('m_c'); if (c) { const cu = num(c); if (cu !== p.custo) { extra = `custo ${R(p.custo)} → ${R(cu)}`; p.custo = cu; } }
      } else if (tipo === 'S') { delta = -q; rot = 'Saída'; }
      else { delta = q - p.qtd; rot = 'Ajuste'; if (!delta) { toast('A contagem bate com o saldo. Nada a ajustar.'); return false; } }
      p.qtd += delta;
      DB.movEstoque.push({ id: uid(), ts: agora(), uid: ME.id, un: ME.nome, prod: p.id, pn: p.nome, tipo: rot, qtd: delta, saldo: p.qtd, obs: [motivo, obs, extra].filter(Boolean).join(' · ') });
      log('estoque', rot + ' de estoque', `${p.nome}: ${delta > 0 ? '+' : ''}${delta} (saldo ${antes} → ${p.qtd})${obs ? ' · ' + obs : ''}`, { produto: p.id, antes, depois: p.qtd, motivo, obs, extra });
      save().then(ok => { if (ok) toast('Estoque atualizado.'); }); rv();
    }
  }]);
}
function formProd(id) {
  if (!isGer()) return;
  const p = id ? DB.produtos.find(x => x.id === id) : null;
  const corpo = `<label>Nome<input id="m_nome" value="${esc(p ? p.nome : '')}" placeholder="Ex.: Pneu 175/70 R13"></label>
    <div class="row"><label>Categoria<select id="m_cat">${opts(CATEGORIAS, p ? p.cat : '')}</select></label><label>Veículo<select id="m_veic">${opts(VEICULOS, p ? p.veic || 'Carro e moto' : 'Carro e moto')}</select></label></div>
    <div class="row"><label>Medida<input id="m_med" value="${esc(p ? p.medida || '' : '')}" placeholder="Ex.: 175/70 R13"></label><label>Código (opcional)<input id="m_cod" value="${esc(p ? p.cod || '' : '')}"></label></div>
    <div class="row"><label>Unidade<select id="m_un">${opts(UNIDADES, p ? p.un : 'un')}</select></label>${p ? '' : '<label>Qtd inicial<input id="m_q" type="number" inputmode="numeric" min="0" step="1" value="0"></label>'}<label>Estoque mínimo<input id="m_min" type="number" inputmode="numeric" min="0" step="1" value="${p ? p.min : 2}"></label></div>
    <div class="row"><label>Custo (R$)<input id="m_custo" inputmode="decimal" value="${p ? fmtN(p.custo) : ''}"></label><label>Preço de venda (R$)<input id="m_preco" inputmode="decimal" value="${p ? fmtN(p.preco) : ''}"></label></div>
    ${p ? '<p class="mu small">A quantidade muda só por Entrada, Saída ou Ajuste, para tudo ficar no histórico.</p>' : ''}`;
  const bts = [{ t: 'Cancelar' }, {
    t: 'Salvar', cls: 'y', fn: () => {
      const d = { nome: val('m_nome'), cat: val('m_cat'), veic: val('m_veic'), medida: val('m_med'), cod: val('m_cod'), un: val('m_un'), min: Math.max(0, parseInt(val('m_min'), 10) || 0), custo: num(val('m_custo')), preco: num(val('m_preco')) };
      if (d.nome.length < 2) { toast('Informe o nome.', 'err'); return false; }
      if (p) {
        const antes = {}; Object.keys(d).forEach(k => antes[k] = p[k]);
        Object.assign(p, d);
        log('estoque', 'Produto alterado', d.nome, { antes, depois: d });
      } else {
        const q = Math.max(0, parseInt(val('m_q'), 10) || 0);
        const n = Object.assign({ id: uid(), qtd: q, ativo: true, criadoEm: agora() }, d);
        DB.produtos.push(n);
        if (q) DB.movEstoque.push({ id: uid(), ts: agora(), uid: ME.id, un: ME.nome, prod: n.id, pn: n.nome, tipo: 'Entrada', qtd: q, saldo: q, obs: 'Estoque inicial' });
        log('estoque', 'Produto cadastrado', `${d.nome} · ${q} ${d.un}`, n);
      }
      save().then(ok => { if (ok) toast('Produto salvo.'); }); rv();
    }
  }];
  if (p) bts.unshift({ t: p.ativo ? 'Desativar' : 'Reativar', cls: 'r', fn: () => { p.ativo = !p.ativo; log('estoque', p.ativo ? 'Produto reativado' : 'Produto desativado', p.nome); save(); rv(); } });
  modal(p ? 'Editar produto' : 'Novo produto', corpo, bts);
}

/* ================= HISTÓRICO ================= */
function linhaTempo(l) {
  if (!l.length) return vazio('Nada registrado neste período.');
  let h = '', dia = '';
  l.forEach(e => {
    const d = new Date(e.ts).toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: '2-digit' });
    if (d !== dia) { dia = d; h += `<div class="tl-dia">${d}</div>`; }
    h += `<div class="tl"><time>${hr(e.ts)}</time><div class="q"><span class="bd m-${e.modulo}">${MOD_NOME[e.modulo] || e.modulo}</span><span>${esc(primeiro(e.un))}</span></div><div class="d"><b>${esc(e.acao)}</b> <span class="mu">${esc(e.detalhe)}</span></div></div>`;
  });
  return h;
}
VIEWS.historico = () => {
  const f = F.hi || (F.hi = { de: isoD(Date.now() - 6 * 864e5), ate: isoD(Date.now()), u: '', mod: '', q: '' });
  let pessoas = DB.users;
  if (isGer() && !isAdm()) pessoas = DB.users.filter(u => u.role !== 'adm');
  const filtros = `<div class="filtros"><label class="grow">Buscar<input type="search" value="${esc(f.q)}" onchange="F.hi.q=this.value;rv()" placeholder="placa, produto, valor…"></label>${filtroDatas('hi')}${isGer() ? filtroPessoa('hi', pessoas) : ''}
    <label>Área<select onchange="F.hi.mod=this.value;rv()"><option value="">Todas</option>${opts(['atendimento', 'caixa', 'estoque', 'cadastro'].map(m => [m, MOD_NOME[m]]), f.mod)}</select></label></div>`;
  if (!periodoPronto(fromIso(f.de))) return filtros + carregando();
  let l = DB.log.filter(e => e.ts >= fromIso(f.de) && e.ts <= fromIso(f.ate, true) && !MOD_DONO.includes(e.modulo));
  if (!isGer()) l = l.filter(e => e.uid === ME.id);
  else {
    if (!isAdm()) l = l.filter(e => { const u = userById(e.uid); return !u || u.role !== 'adm'; });
    if (f.u) l = l.filter(e => e.uid === f.u);
  }
  if (f.mod) l = l.filter(e => e.modulo === f.mod);
  if (f.q) { const q = f.q.toLowerCase(); l = l.filter(e => (e.acao + ' ' + e.detalhe + ' ' + e.un).toLowerCase().includes(q)); }
  l = l.slice().reverse();
  return filtros + `<div class="resumo">${l.length} registro(s)${l.length > 500 ? ' · mostrando os 500 mais recentes' : ''} · guardado por ${DB.config.retencaoDias} dias</div>
    <div class="card">${linhaTempo(l.slice(0, 500))}</div>`;
};

/* ================= RELATÓRIOS ================= */
function periodo(f) {
  const h = dia0(), d = 864e5, n = new Date();
  switch (f.p) {
    case 'hoje': return [h, h + d - 1];
    case 'ontem': return [h - d, h - 1];
    case '7': return [h - 6 * d, h + d - 1];
    case '30': return [h - 29 * d, h + d - 1];
    case 'mes': return [new Date(n.getFullYear(), n.getMonth(), 1).getTime(), h + d - 1];
    case 'mesant': return [new Date(n.getFullYear(), n.getMonth() - 1, 1).getTime(), new Date(n.getFullYear(), n.getMonth(), 1).getTime() - 1];
    default: return [fromIso(f.de), fromIso(f.ate, true)];
  }
}
function barras(l, fmt) {
  l = l.filter(x => x[1] > 0).sort((a, b) => b[1] - a[1]);
  if (!l.length) return vazio('Sem dados no período.');
  const mx = l[0][1];
  return `<div class="bars">${l.map(([k, v]) => `<div class="bar"><span>${esc(k)}</span><b>${fmt(v)}</b><div><i style="width:${(v / mx * 100).toFixed(1)}%"></i></div></div>`).join('')}</div>`;
}
VIEWS.relatorios = () => {
  const f = F.re || (F.re = { p: '7', de: isoD(Date.now() - 29 * 864e5), ate: isoD(Date.now()) });
  const [ini, fim] = periodo(f);
  const per = [['hoje', 'Hoje'], ['ontem', 'Ontem'], ['7', '7 dias'], ['30', '30 dias'], ['mes', 'Este mês'], ['mesant', 'Mês passado'], ['pers', 'Escolher datas']];
  const filtros = `<div class="filtros"><div class="seg2">${per.map(([k, t]) => `<button class="${f.p === k ? 'on' : ''}" onclick="F.re.p='${k}';rv()">${t}</button>`).join('')}</div>
    ${f.p === 'pers' ? filtroDatas('re') : ''}<button class="btn" onclick="exportAtend()">Exportar planilha (CSV)</button></div>`;
  if (!periodoPronto(ini)) return filtros + carregando();
  const at = DB.atendimentos.filter(a => a.ts >= ini && a.ts <= fim), ok = at.filter(a => a.status === 'ok'), canc = at.filter(a => a.status === 'cancelado');
  const fat = sum(ok, 'total');
  const serv = {}, prod = {}; let vendaP = 0, custoP = 0;
  ok.forEach(a => a.itens.forEach(i => {
    const t = i.tipo === 'S' ? serv : prod; t[i.nome] = t[i.nome] || { q: 0, v: 0 }; t[i.nome].q += i.qtd; t[i.nome].v += i.qtd * i.preco;
    if (i.tipo === 'P') { vendaP += i.qtd * i.preco; custoP += i.qtd * (i.custo || 0); }
  }));
  const func = {}; ok.forEach(a => { const p = partes(a), k = execId(a); func[k] = func[k] || { id: k, nome: (userById(k) || {}).nome || execNome(a), n: 0, v: 0, s: 0, c: 0 }; func[k].n++; func[k].v += a.total; func[k].s += p.serv; func[k].c += p.com; });
  const spT = somaPartes(ok);
  const comissoes = Object.entries(func).sort((a, b) => b[1].c - a[1].c);
  const tabCom = comissoes.length ? `<table class="tbl"><thead><tr><th>Quem fez</th><th class="num">Atend.</th><th class="num">Vendeu</th><th class="num">Mão de obra</th><th class="num">Comissão</th></tr></thead><tbody>${comissoes.map(([, x]) => `<tr>
    ${td("", esc(x.nome), "t1")}${td("Atendimentos", x.n, "num")}${td('Vendeu (total)', R(x.v), 'num')}${td('Mão de obra', R(x.s), 'num')}${td('Comissão', !recebeCom(userById(x.id) || {}) ? '<span class="mu">não recebe</span>' : `<b>${R(x.c)}</b>`, 'num')}</tr>`).join('')}</tbody></table>` : vazio('Nenhum atendimento no período.');
  const sai = {}; DB.movCaixa.filter(m => m.tipo === 'S' && !m.cancelado && m.ts >= ini && m.ts <= fim).forEach(m => sai[m.cat] = (sai[m.cat] || 0) + m.valor);
  const tab = (o, rot) => { const e = Object.entries(o).sort((a, b) => b[1].v - a[1].v); return e.length ? `<table class="tbl"><thead><tr><th>${rot}</th><th class="num">Qtd</th><th class="num">Valor</th></tr></thead><tbody>${e.map(([k, x]) => `<tr>${td('', esc(k), 't1')}${td('Qtd', x.q ?? x.n, 'num')}${td('Valor', R(x.v), 'num')}</tr>`).join('')}</tbody></table>` : vazio('Sem dados no período.'); };
  let colunas = '';
  const nd = Math.round((fim - ini) / 864e5);
  if (nd >= 2 && nd <= 62) {
    const dias = [];
    for (let d = new Date(dia0(ini)); d.getTime() <= fim; d.setDate(d.getDate() + 1)) {
      const a0 = d.getTime(), a1 = a0 + 864e5 - 1;
      dias.push({ l: d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' }), v: sum(ok.filter(a => a.ts >= a0 && a.ts <= a1), 'total') });
    }
    const mx = Math.max(...dias.map(x => x.v), 1), passo = Math.ceil(dias.length / 8);
    colunas = `<div class="card"><h3>Faturamento por dia</h3><div class="cols">${dias.map((x, k) => `<div class="col" title="${x.l}: ${R(x.v)}"><i style="height:${(x.v / mx * 88).toFixed(1)}%"></i><span>${k % passo === 0 ? x.l : '&nbsp;'}</span></div>`).join('')}</div></div>`;
  }
  return filtros + `
  <div class="stats">
    <div class="stat y"><span>Faturamento</span><b>${R(fat)}</b><small>${ok.length} atendimento(s)</small></div>
    <div class="stat"><span>Mão de obra</span><b>${R(spT.serv)}</b><small>peças e pneus ${R(spT.prod)}</small></div>
    <div class="stat"><span>Comissões</span><b>${R(somaCom(ok))}</b><small>geradas no período</small></div>
    <div class="stat"><span>Ticket médio</span><b>${R(ok.length ? fat / ok.length : 0)}</b></div>
    <div class="stat"><span>Descontos dados</span><b>${R(sum(ok, 'desconto'))}</b></div>
    <div class="stat"><span>Margem em peças</span><b>${R(vendaP - custoP)}</b><small>venda ${R(vendaP)}</small></div>
    <div class="stat warn"><span>Cancelados</span><b>${canc.length}</b><small>${R(sum(canc, 'total'))}</small></div>
  </div>
  <div class="card destaque"><h3>Comissões por pessoa</h3><p class="mu small" style="margin-bottom:8px">Comissão = ${pctAtual()}% da mão de obra (serviços + montagem dos pneus). O valor do pneu e das peças vai para o caixa e não entra na comissão.</p>${tabCom}</div>
  ${colunas}
  <div class="grid2">
    <div class="card"><h3>Por forma de pagamento</h3>${barras(FORMAS.map(fm => [fm, sum(ok.filter(a => a.forma === fm), 'total')]), R)}</div>
    <div class="card"><h3>Serviços mais feitos</h3>${tab(serv, 'Serviço')}</div>
    <div class="card"><h3>Peças vendidas</h3>${tab(prod, 'Produto')}</div>
  </div>
  <div class="card"><h3>Saídas do caixa</h3>${barras(Object.entries(sai), R)}</div>`;
};
function exportAtend() {
  const [ini, fim] = periodo(F.re);
  const l = DB.atendimentos.filter(a => a.ts >= ini && a.ts <= fim);
  csv(`atendimentos-${isoD(ini)}-a-${isoD(fim)}.csv`, [['Nº', 'Data', 'Registrou', 'Quem fez', 'Cliente', 'Telefone', 'Veículo', 'Placa', 'Itens', 'Subtotal', 'Desconto', 'Total', 'Mão de obra', 'Comissão', 'Pagamento', 'Situação']]
    .concat(l.map(a => [a.num, dts(a.ts), a.un, execNome(a), a.cliente, a.tel, a.veiculo, a.placa, resumoItens(a), fmtN(a.subtotal), fmtN(a.desconto), fmtN(a.total), fmtN(partes(a).serv), fmtN(a.status === 'ok' ? partes(a).com : 0), a.forma, a.status])));
  log('sistema', 'Relatório exportado', `${l.length} atendimentos (${isoD(ini)} a ${isoD(fim)})`); save();
}

/* ================= COMISSÕES: acerto e fechamento do dia =================
   O atendimento pago num acerto fica marcado (a.acerto). Se for cancelado depois
   de pago, a comissão dele é descontada no próximo acerto (a.estAcerto). */
const recebeCom = u => !u.semCom && u.role !== 'caixa';   // o dono e o login do caixa não recebem comissão
const pessoasCom = () => DB.users.filter(u => recebeCom(u) && (u.ativo || DB.atendimentos.some(a => execId(a) === u.id && a.status === 'ok' && !a.acerto))).sort(byNome);
function pendente(id) {
  const l = DB.atendimentos.filter(a => execId(a) === id);
  const pos = l.filter(a => a.status === 'ok' && !a.acerto), neg = l.filter(a => a.status !== 'ok' && a.acerto && !a.estAcerto);
  const vp = r2(somaPartes(pos).com), vn = r2(somaPartes(neg).com);
  return { pos, neg, mo: r2(somaPartes(pos).serv), vp, vn, valor: r2(vp - vn), desde: pos.length ? Math.min(...pos.map(a => a.ts)) : null };
}
const acertosDe = id => DB.acertos.filter(x => x.para === id).sort((a, b) => b.ts - a.ts);
/* na nuvem só o último mês vem carregado: busca desde o último acerto de cada um (até 1 ano) */
function inicioComissoes(ids) {
  const ult = ids.map(id => { const x = acertosDe(id).find(y => !y.desfeito); return x ? x.ts : 0; });
  return Math.max(dia0(Date.now() - 365 * 864e5), Math.min(...ult, Date.now()) || dia0(Date.now() - 365 * 864e5));
}
function gravarAcerto(u, para, cx, forma, obs) {
  const p = pendente(para.id); if (p.valor <= 0) return null;
  const ac = { id: uid(), ts: agora(), uid: u.id, un: u.nome, para: para.id, paraNome: para.nome, n: p.pos.length, ids: p.pos.map(a => a.id), est: p.neg.map(a => a.id),
    de: p.desde, mo: p.mo, bruto: p.vp, estorno: p.vn, valor: p.valor, forma, obs: obs || '', mov: null };
  p.pos.forEach(a => a.acerto = ac.id); p.neg.forEach(a => a.estAcerto = ac.id);
  if (cx) { const m = gravarMovCx(u, cx, 'S', 'Comissão', forma, `Comissão de ${para.nome}`, ac.valor); m.ref = ac.id; ac.mov = m.id; }
  DB.acertos.push(ac);
  log('caixa', 'Comissão paga', `${para.nome} · ${R(ac.valor)} (${forma}) · ${ac.n} serviço(s)${ac.estorno ? ' · descontado ' + R(ac.estorno) : ''}${cx ? ' · saiu do caixa' : ''}`, { acerto: ac }, u);
  return ac;
}

/* --- tela da gerência --- */
VIEWS.comissoes = () => {
  if (!isGer()) return vazio('Só a gerência faz o acerto.');
  const pes = pessoasCom();
  if (!periodoPronto(inicioComissoes(pes.map(u => u.id)))) return carregando();
  const f = F.co || (F.co = { dia: isoD(Date.now()) });
  const lin = pes.map(u => ({ u, p: pendente(u.id) })).filter(x => x.u.ativo || x.p.valor);
  const totPend = r2(lin.reduce((t, x) => t + Math.max(0, x.p.valor), 0));
  const mes0 = new Date(); mes0.setDate(1); mes0.setHours(0, 0, 0, 0);
  const pagoMes = r2(DB.acertos.filter(x => !x.desfeito && x.ts >= mes0.getTime()).reduce((t, x) => t + x.valor, 0));
  const tabPend = `<table class="tbl"><thead><tr><th>Pessoa</th><th class="num">Serviços</th><th>Desde</th><th class="num">Mão de obra</th><th class="num">A pagar</th><th></th></tr></thead><tbody>${lin.map(({ u, p }) => `<tr>
    ${td('', '<span class="pess">' + avatar(u, 34) + '<span>' + esc(u.nome) + '</span></span>', 't1')}${td('Serviços', p.pos.length, 'num')}${td('Desde', p.desde ? dts(p.desde).slice(0, 5) : '—')}
    ${td('Mão de obra', R(p.mo), 'num')}${td('A pagar', `<b>${R(p.valor)}</b>${p.vn ? ` <span class="mu small">(−${R(p.vn)} de cancelado)</span>` : ''}`, 'num')}
    ${td('', `<button class="btn sm" onclick="verPendente('${u.id}')">Ver</button><button class="btn sm y" ${p.valor > 0 ? '' : 'disabled'} onclick="pagarComissao('${u.id}')">Pagar</button>`, 'acoes')}</tr>`).join('')}</tbody></table>`;
  const ac = DB.acertos.slice().sort((a, b) => b.ts - a.ts).slice(0, 60);
  const tabAc = ac.length ? `<table class="tbl"><thead><tr><th>Pessoa</th><th>Data</th><th class="num">Serviços</th><th>Forma</th><th>Pagou</th><th class="num">Valor</th></tr></thead><tbody>${ac.map(x => `<tr class="click ${x.desfeito ? 'cx' : ''}" onclick="verAcerto('${x.id}')">
    ${td('', esc(x.paraNome), 't1')}${td('Data', dt(x.ts))}${td('Serviços', x.n, 'num')}${td('Forma', x.forma + (x.mov ? ' · caixa' : ''))}${td('Pagou', esc(primeiro(x.un)))}${td('Valor', (x.desfeito ? '<span class="bd r">desfeito</span> ' : '') + `<b>${R(x.valor)}</b>`, 'num')}</tr>`).join('')}</tbody></table>` : vazio('Nenhum acerto feito ainda.');
  return `<div class="stats">
    <div class="stat y"><span>A pagar agora</span><b>${R(totPend)}</b><small>${lin.filter(x => x.p.valor > 0).length} pessoa(s)</small></div>
    <div class="stat"><span>Pago este mês</span><b>${R(pagoMes)}</b><small>${DB.acertos.filter(x => !x.desfeito && x.ts >= mes0.getTime()).length} acerto(s)</small></div></div>
  <div class="card destaque"><h3>A pagar por pessoa</h3><p class="mu small" style="margin-bottom:8px">Tudo o que cada um fez desde o último acerto. Ao pagar, os serviços ficam marcados como pagos e não entram de novo.</p>${lin.length ? tabPend : vazio('Ninguém com comissão.')}</div>
  <div class="card"><h3>Fechamento do dia</h3><div class="filtros"><label>Dia<input type="date" value="${f.dia}" max="${isoD(Date.now())}" onchange="F.co.dia=this.value||F.co.dia;rv()"></label></div>${fechamentoDia(fromIso(f.dia), null)}</div>
  <div class="card"><h3>Acertos feitos</h3>${tabAc}</div>`;
};
/* fechamento de um dia: de uma pessoa (id) ou da equipe toda (null) */
function fechamentoDia(d0, id) {
  const d1 = d0 + 864e5 - 1;
  if (!periodoPronto(d0)) return carregando();
  const ok = DB.atendimentos.filter(a => a.ts >= d0 && a.ts <= d1 && a.status === 'ok' && (!id || execId(a) === id));
  if (!ok.length) return vazio(id ? 'Nenhum serviço seu neste dia.' : 'Nenhum serviço neste dia.');
  if (id) return `<table class="tbl"><thead><tr><th>Atendimento</th><th>Hora</th><th>Serviços</th><th class="num">Mão de obra</th><th class="num">Sua parte</th></tr></thead><tbody>${ok.slice().reverse().map(a => { const p = partes(a); return `<tr class="click" onclick="verAtend('${a.id}')">
    ${td('', `#${a.num} ${esc(a.cliente || 'Cliente balcão')}`, 't1')}${td('Hora', hr(a.ts))}${td('Itens', `<span class="mu">${esc(resumoItens(a))}</span>`)}${td('Mão de obra', R(p.serv), 'num')}${td('Sua parte', `<b>${R(p.com)}</b>`, 'num')}</tr>`; }).join('')}</tbody></table>`;
  const g = {}; ok.forEach(a => { const k = execId(a), p = partes(a); g[k] = g[k] || { id: k, nome: (userById(k) || {}).nome || execNome(a), n: 0, s: 0, c: 0 }; g[k].n++; g[k].s += p.serv; g[k].c += p.com; });
  const l = Object.values(g).sort((a, b) => b.c - a.c), t = somaPartes(ok);
  return `<table class="tbl"><thead><tr><th>Pessoa</th><th class="num">Serviços</th><th class="num">Mão de obra</th><th class="num">Comissão</th></tr></thead><tbody>${l.map(x => `<tr>
    ${td('', esc(x.nome), 't1')}${td('Serviços', x.n, 'num')}${td('Mão de obra', R(x.s), 'num')}${td('Comissão', !recebeCom(userById(x.id) || {}) ? '<span class="mu">não recebe</span>' : `<b>${R(x.c)}</b>`, 'num')}</tr>`).join('')}</tbody></table>
    <p class="resumo" style="margin-top:10px">Equipe: ${ok.length} atendimento(s) · mão de obra ${R(t.serv)} · comissões ${R(somaCom(ok))}</p>`;
}
function listaPend(p) {
  const l = p.pos.map(a => [a, 1]).concat(p.neg.map(a => [a, -1])).sort((x, y) => x[0].ts - y[0].ts);
  return `<table class="tbl"><thead><tr><th>Atendimento</th><th>Data</th><th class="num">Mão de obra</th><th class="num">Comissão</th></tr></thead><tbody>${l.map(([a, s]) => { const q = partes(a); return `<tr class="${s < 0 ? 'cx' : ''}">
    ${td('', `#${a.num} ${esc(a.cliente || 'Cliente balcão')}${s < 0 ? ' <span class="bd r">cancelado depois de pago</span>' : ''}`, 't1')}${td('Data', dt(a.ts))}${td('Mão de obra', R(q.serv), 'num')}${td('Comissão', `<b>${s < 0 ? '−' : ''}${R(q.com)}</b>`, 'num')}</tr>`; }).join('')}</tbody></table>`;
}
function verPendente(id) {
  const u = userById(id); if (!u || !isGer()) return;
  const p = pendente(id);
  modal('A pagar · ' + esc(primeiro(u.nome)), p.pos.length || p.neg.length ? listaPend(p) + `<div class="kv"><span>Total</span><b class="big">${R(p.valor)}</b></div>` : vazio('Nada pendente.'),
    [{ t: 'Fechar' }].concat(p.valor > 0 ? [{ t: 'Pagar', cls: 'y', fn: () => { pagarComissao(id); return false; } }] : []));
}
function pagarComissao(id) {
  const u = userById(id); if (!u || !isGer()) return;
  const p = pendente(id); if (p.valor <= 0) return toast('Nada a pagar para ' + primeiro(u.nome) + '.', 'err');
  const c = caixaAberto();
  modal('Pagar comissão · ' + esc(primeiro(u.nome)), `<div class="kv"><span>Serviços</span><b>${p.pos.length} · desde ${dts(p.desde).slice(0, 10)}</b><span>Mão de obra</span><b>${R(p.mo)}</b>
      <span>Comissão</span><b>${R(p.vp)}</b>${p.vn ? `<span>Desconto</span><b class="neg">− ${R(p.vn)} <span class="mu small">(cancelado depois de pago)</span></b>` : ''}<span>A pagar</span><b class="big">${R(p.valor)}</b></div>
    <div class="row"><label>Forma<select id="m_forma">${opts(['Dinheiro', 'PIX'])}</select></label></div>
    <label class="chk"><input type="checkbox" id="m_cx" ${c ? 'checked' : 'disabled'}> ${c ? 'Tirar do caixa aberto (lança a saída)' : 'Caixa fechado: o pagamento não sai do caixa'}</label>
    <label>Observação<input id="m_obs" placeholder="Ex.: acerto da semana"></label>`,
    [{ t: 'Cancelar' }, { t: 'Pagar ' + R(p.valor), cls: 'y', fn: () => {
      const usaCx = $('#m_cx') && $('#m_cx').checked, cx = caixaAberto();
      if (usaCx && !cx) { toast('O caixa foi fechado em outro celular.', 'err'); return false; }
      if (usaCx && val('m_forma') === 'Dinheiro') {
        const tem = resumoCaixa(cx).esperado;
        if (p.valor > tem) { toast(`O caixa tem só ${R(Math.max(0, tem))} em dinheiro. Pague por PIX ou desmarque "Tirar do caixa".`, 'err'); return false; }
      }
      if (pendente(id).valor !== p.valor) { toast('Os valores mudaram enquanto a tela estava aberta. Confira de novo.', 'err'); rv(); return; }
      const ac = gravarAcerto(ME, u, usaCx ? cx : null, val('m_forma'), val('m_obs'));
      if (!ac) return;
      save().then(ok => { if (!ok) return; rv(); modal('Comissão paga', `<p style="font-family:var(--cond);font-size:30px;font-weight:700">${R(ac.valor)}</p><p class="mu">${esc(u.nome)} · ${ac.n} serviço(s) · ${ac.forma}${ac.mov ? ' · saiu do caixa' : ''}</p>`,
        [{ t: 'Imprimir recibo', fn: () => { imprimirAcerto(ac.id); return false; } }, { t: 'OK', cls: 'y' }]); });
    } }]);
}
function verAcerto(id) {
  const x = DB.acertos.find(y => y.id === id); if (!x || !isGer()) return;
  const at = x.ids.map(i => DB.atendimentos.find(a => a.id === i)).filter(Boolean);
  const corpo = `<div class="kv"><span>Para</span><b>${esc(x.paraNome)}</b><span>Data</span><b>${dt(x.ts)}</b><span>Pagou</span><b>${esc(x.un)}</b>
      <span>Serviços</span><b>${x.n}${x.de ? ' · desde ' + dts(x.de).slice(0, 10) : ''}</b><span>Mão de obra</span><b>${R(x.mo)}</b>
      ${x.estorno ? `<span>Desconto</span><b class="neg">− ${R(x.estorno)}</b>` : ''}<span>Valor</span><b class="big">${R(x.valor)}</b><span>Forma</span><b>${x.forma}${x.mov ? ' · saiu do caixa' : ''}</b>
      ${x.obs ? `<span>Obs.</span><b>${esc(x.obs)}</b>` : ''}</div>
    ${x.desfeito ? `<div class="aviso r">Desfeito por ${esc(x.desfeito.un)} em ${dt(x.desfeito.ts)}: ${esc(x.desfeito.motivo)}</div>` : ''}
    ${at.length ? `<h3 style="margin-top:6px">Serviços pagos</h3>${listaPend({ pos: at, neg: [] })}` : x.n ? '<p class="mu small">Os atendimentos desse acerto não estão carregados (período antigo).</p>' : ''}`;
  const bt = [{ t: 'Imprimir recibo', fn: () => { imprimirAcerto(x.id); return false; } }, { t: 'Fechar' }];
  if (isGer() && !x.desfeito) bt.unshift({ t: 'Desfazer', cls: 'r', fn: () => { desfazerAcerto(x.id); return false; } });
  modal('Acerto de comissão', corpo, bt);
}
function desfazerAcerto(id) {
  const x = DB.acertos.find(y => y.id === id); if (!x || x.desfeito || !isGer()) return;
  const m = x.mov && DB.movCaixa.find(y => y.id === x.mov), c = m && DB.caixas.find(y => y.id === m.caixaId);
  if (m && (!c || c.status !== 'aberto')) return toast('O caixa desse pagamento já foi fechado. Para corrigir, lance uma entrada no caixa e faça um novo acerto.', 'err');
  modal('Desfazer acerto', `<p>Os ${x.n} serviço(s) voltam para "a pagar" de <b>${esc(x.paraNome)}</b>${m ? ` e a saída de <b>${R(x.valor)}</b> do caixa é cancelada` : ''}.</p><label>Motivo<input id="m_mot" placeholder="Ex.: valor pago errado"></label>`,
    [{ t: 'Voltar' }, { t: 'Desfazer acerto', cls: 'r', fn: () => {
      const mot = val('m_mot'); if (mot.length < 3) { toast('Informe o motivo.', 'err'); return false; }
      const ts = agora();
      DB.atendimentos.forEach(a => { if (a.acerto === x.id) delete a.acerto; if (a.estAcerto === x.id) delete a.estAcerto; });
      if (m) m.cancelado = { ts, uid: ME.id, un: ME.nome, motivo: 'Acerto desfeito: ' + mot };
      x.desfeito = { ts, uid: ME.id, un: ME.nome, motivo: mot };
      log('caixa', 'Acerto desfeito', `${x.paraNome} · ${R(x.valor)} · ${mot}`, { acerto: x.id }); save(); rv();
    } }]);
}
function imprimirAcerto(id) {
  const x = DB.acertos.find(y => y.id === id); if (!x) return;
  const cfg = DB.config, at = x.ids.map(i => DB.atendimentos.find(a => a.id === i)).filter(Boolean);
  $('#print').innerHTML = `<div class="rc"><div class="rc-h"><b>${esc(cfg.loja).toUpperCase()}</b><div>RECIBO DE COMISSÃO</div></div><div class="rc-l"></div>
    <div>${esc(x.paraNome)}</div><div>${dt(x.ts)}</div>${x.de ? `<div>Serviços desde ${dts(x.de).slice(0, 10)}</div>` : ''}<div class="rc-l"></div>
    ${at.length ? `<table>${at.map(a => `<tr><td>#${a.num} ${dts(a.ts).slice(0, 5)}</td><td>${fmtN(partes(a).com)}</td></tr>`).join('')}</table><div class="rc-l"></div>` : ''}
    <div class="rc-r"><span>Mão de obra</span><span>${fmtN(x.mo)}</span></div>${x.estorno ? `<div class="rc-r"><span>Desconto</span><span>-${fmtN(x.estorno)}</span></div>` : ''}
    <div class="rc-r big"><span>RECEBIDO</span><span>${R(x.valor)}</span></div><div>Forma: ${x.forma} · Pago por ${esc(primeiro(x.un))}</div>
    ${x.desfeito ? '<div><b>*** DESFEITO ***</b></div>' : ''}<div class="rc-l"></div><br><br><div class="rc-f">______________________________<br>${esc(x.paraNome)}</div></div>`;
  log('caixa', 'Recibo de comissão impresso', `${x.paraNome} · ${R(x.valor)}`); save();
  setTimeout(() => window.print(), 50);
}

/* --- tela de cada um: fechamento do dia, a receber e já recebido --- */
VIEWS.comissao = () => {
  if (!isGer()) return vazio('Disponível só para o ADM.');
  if (!periodoPronto(inicioComissoes([ME.id]))) return carregando();
  const f = F.mc || (F.mc = { dia: isoD(Date.now()) });
  const d0 = fromIso(f.dia), hojeIso = isoD(Date.now());
  const doDia = DB.atendimentos.filter(a => a.ts >= d0 && a.ts < d0 + 864e5 && a.status === 'ok' && execId(a) === ME.id), sd = somaPartes(doDia);
  const p = pendente(ME.id), rec = acertosDe(ME.id).slice(0, 30);
  const mudaDia = n => isoD(d0 + n * 864e5 + 12 * 36e5);
  return `${ME.semCom ? '<div class="aviso">Seu cadastro está marcado como "não recebe comissão". Os valores abaixo são só para conferência.</div>' : ''}
    <div class="dianav"><button class="btn" onclick="F.mc.dia='${mudaDia(-1)}';rv()" aria-label="Dia anterior">‹</button>
      <label><input type="date" value="${f.dia}" max="${hojeIso}" onchange="F.mc.dia=this.value||F.mc.dia;rv()"></label>
      <button class="btn" ${f.dia >= hojeIso ? 'disabled' : ''} onclick="F.mc.dia='${mudaDia(1)}';rv()" aria-label="Próximo dia">›</button></div>
    <div class="stats">
      <div class="stat y"><span>Minha parte ${f.dia === hojeIso ? 'hoje' : 'no dia'}</span><b>${R(sd.com)}</b><small>${doDia.length} serviço(s) · mão de obra ${R(sd.serv)}</small></div>
      <div class="stat"><span>A receber</span><b>${R(p.valor)}</b><small>${p.pos.length ? `${p.pos.length} serviço(s) desde ${dts(p.desde).slice(0, 5)}` : 'nada pendente'}</small></div></div>
    <div class="card destaque"><h3>Fechamento ${f.dia === hojeIso ? 'de hoje' : 'do dia ' + dts(d0).slice(0, 5)}</h3>${fechamentoDia(d0, ME.id)}</div>
    ${p.vn ? `<div class="aviso r">Atendimento cancelado depois de pago: ${R(p.vn)} será descontado no próximo acerto.</div>` : ''}
    <div class="card"><h3>Já recebi</h3>${rec.length ? `<table class="tbl"><thead><tr><th>Data</th><th class="num">Serviços</th><th>Forma</th><th class="num">Valor</th></tr></thead><tbody>${rec.map(x => `<tr class="click ${x.desfeito ? 'cx' : ''}" onclick="verAcerto('${x.id}')">
      ${td('', dt(x.ts), 't1')}${td('Serviços', x.n, 'num')}${td('Forma', x.forma)}${td('Valor', (x.desfeito ? '<span class="bd r">desfeito</span> ' : '') + `<b>${R(x.valor)}</b>`, 'num')}</tr>`).join('')}</tbody></table>` : vazio('Nenhum acerto ainda.')}</div>`;
};

/* ================= EQUIPE E SERVIÇOS ================= */
const podeGerir = u => isAdm() || (ME.role === 'ger' && u.role !== 'adm');   // ADM mexe em todos, menos no Controle total
const outroDonoAtivo = u => DB.users.some(x => x.ativo && x.role === 'adm' && x.id !== u.id);
function validaCodigo(c1, c2, ignorar) {
  if (!/^\d{6}$/.test(c1)) return 'O código precisa ter exatamente 6 números.';
  if (c1 !== c2) return 'Os códigos não conferem.';
  if (DB.users.some(x => x.id !== ignorar && x.hash === hashCodigo(c1, x.salt))) return 'Esse código já está em uso por outra pessoa. Use outra sequência.';
  return '';
}
VIEWS.cadastros = () => {
  const f = F.cd || (F.cd = { tab: 'e' });
  const tabs = `<div class="tabs"><button class="${f.tab === 'e' ? 'on' : ''}" onclick="F.cd.tab='e';rv()">Equipe</button><button class="${f.tab === 's' ? 'on' : ''}" onclick="F.cd.tab='s';rv()">Serviços e preços</button></div>`;
  if (f.tab === 's') {
    const l = DB.catalogo.slice().sort((a, b) => (b.ativo - a.ativo) || byNome(a, b));
    return tabs + `<div class="barra"><span class="mu">Preços de tabela. Na hora do atendimento o valor pode ser ajustado, e fica registrado.</span><button class="btn y" onclick="formServ()">Novo serviço</button></div>
      <table class="tbl"><thead><tr><th>Serviço</th><th class="num">Preço</th><th>Situação</th><th></th></tr></thead><tbody>${l.map(s => `<tr class="${s.ativo ? '' : 'cx'}">
      ${td('', esc(s.nome), 't1')}${td('Preço', s.preco ? R(s.preco) : '<span class="bd y">definir preço</span>', 'num')}${td('Situação', s.ativo ? '<span class="bd g">ativo</span>' : '<span class="bd">inativo</span>')}
      ${td('', `<button class="btn sm" onclick="formServ('${s.id}')">Editar</button><button class="btn sm" onclick="toggleServ('${s.id}')">${s.ativo ? 'Desativar' : 'Ativar'}</button>`, 'acoes')}</tr>`).join('')}</tbody></table>`;
  }
  const l = DB.users.filter(u => isAdm() || u.role !== 'adm').sort((a, b) => (b.ativo - a.ativo) || byNome(a, b));
  return tabs + `<div class="card"><h3>Comissão</h3>
      <div class="row com-row"><label>% da mão de obra para quem fez o serviço<input id="cf_pct" type="number" inputmode="numeric" min="0" max="100" step="1" value="${pctAtual()}"></label><button class="btn y" onclick="salvarPct()">Salvar</button></div>
      <p class="mu small">Vale a partir dos próximos atendimentos. Entram os serviços e a mão de obra da montagem do pneu; o valor do pneu e das peças não entra.</p></div>
    <div class="card"><h3>Caixa</h3>
      <label class="chk"><input type="checkbox" ${DB.config.caixaConfirma !== false ? 'checked' : ''} onchange="salvarConfirma(this.checked)"> O funcionário lança o serviço e o ADM confirma o pagamento no caixa</label>
      <p class="mu small">Ligado: o atendimento do funcionário fica "aguardando pagamento" e só entra no caixa (e na comissão) quando o ADM confirmar. Desligado: entra direto no caixa.</p></div>
    <div class="barra"><span class="mu">${l.filter(u => u.ativo).length} pessoa(s) ativa(s)</span><button class="btn y" onclick="formUser()">Novo funcionário</button></div>
    <table class="tbl"><thead><tr><th>Nome</th><th>Função</th><th>Situação</th><th>Último acesso</th><th></th></tr></thead><tbody>${l.map(u => `<tr class="${u.ativo ? '' : 'cx'}">
      ${td('', '<span class="pess">' + avatar(u, 38) + '<span>' + esc(u.nome) + (u.id === ME.id ? ' <span class="bd y">você</span>' : '') + '</span></span>', 't1')}${td('Função', FUNCOES[u.role])}
      ${td('Situação', u.ativo ? '<span class="bd g">ativo</span>' : '<span class="bd r">desativado</span>')}${td('Último acesso', u.ultimoAcesso ? dt(u.ultimoAcesso) : '<span class="mu">nunca</span>')}
      ${td('', (podeFoto(u) ? `<button class="btn sm" onclick="trocarFoto('${u.id}')">Foto</button>` : '') + (podeGerir(u) ? `<button class="btn sm" onclick="formUser('${u.id}')">Editar</button><button class="btn sm" onclick="novoCodigo('${u.id}')">Novo código</button>${u.id !== ME.id ? `<button class="btn sm ${u.ativo ? 'r' : ''}" onclick="toggleUser('${u.id}')">${u.ativo ? 'Desativar' : 'Reativar'}</button>` : ''}` : ''), 'acoes')}</tr>`).join('')}</tbody></table>
    <p class="mu small" style="margin-top:12px">O código de acesso é guardado embaralhado: ninguém consegue ver, nem a gerência. Se alguém esquecer, gere um novo.</p>`;
};
function formUser(id) {
  if (!isGer()) return;
  const u = id ? userById(id) : null;
  if (u && !podeGerir(u)) return toast('Você não pode alterar este usuário.', 'err');
  const roles = (isAdm() ? ['func', 'caixa', 'ger', 'adm'] : ['func', 'caixa', 'ger']).map(r => [r, FUNCOES[r]]);   // ADM cadastra e dá ADM; Controle total só quem já tem
  const proprio = u && u.id === ME.id;
  modal(u ? 'Editar pessoa' : 'Novo funcionário', `<label>Nome completo<input id="m_nome" value="${esc(u ? u.nome : '')}" autocomplete="off"></label>
    <label>Função<select id="m_role" ${proprio ? 'disabled' : ''}>${opts(roles, u ? u.role : 'func')}</select></label>
    <label class="chk"><input type="checkbox" id="m_com" ${u && u.semCom ? '' : 'checked'}> Recebe comissão pelos serviços</label>
    ${u ? '' : `<div class="row"><label>Código (6 primeiros nºs do CPF)<input id="m_c1" type="password" inputmode="numeric" pattern="[0-9]*" maxlength="6" autocomplete="off"></label><label>Repita<input id="m_c2" type="password" inputmode="numeric" pattern="[0-9]*" maxlength="6" autocomplete="off"></label></div>`}`,
    [{ t: 'Cancelar' }, {
      t: 'Salvar', cls: 'y', fn: () => {
        const nome = val('m_nome'), role = proprio ? u.role : val('m_role');
        if (nome.length < 2) { toast('Informe o nome.', 'err'); return false; }
        if (u) {
          if (u.role === 'adm' && role !== 'adm' && !outroDonoAtivo(u)) { toast('Precisa existir pelo menos uma pessoa com controle total ativa.', 'err'); return false; }
          const com = $('#m_com').checked, antes = { nome: u.nome, role: u.role, comissao: !u.semCom }; u.nome = nome; u.role = role;
          if (com) delete u.semCom; else u.semCom = true;
          log('cadastro', 'Pessoa alterada', `${nome} · ${FUNCOES[role]}${antes.comissao !== com ? (com ? ' · passa a receber comissão' : ' · deixa de receber comissão') : ''}`, { id: u.id, antes, depois: { nome, role, comissao: com } });
        } else {
          const erro = validaCodigo(val('m_c1'), val('m_c2')); if (erro) { toast(erro, 'err'); return false; }
          const n = novoUser(nome, role, val('m_c1')); if (!$('#m_com').checked) n.semCom = true; DB.users.push(n);
          log('cadastro', 'Pessoa cadastrada', `${nome} · ${FUNCOES[role]}`, { id: n.id, nome, role });
        }
        save().then(ok => { if (ok) toast('Salvo.'); }); rv();
      }
    }]);
}
function salvarConfirma(v) {
  if (!isGer()) return;
  DB.config.caixaConfirma = !!v;
  log('cadastro', 'Regra do caixa alterada', v ? 'Atendimento do funcionário passa a aguardar confirmação do ADM' : 'Atendimento do funcionário entra direto no caixa');
  save().then(ok => { if (ok) toast(v ? 'Confirmação no caixa ligada.' : 'Confirmação no caixa desligada.'); });
}
function salvarPct() {
  if (!isGer()) return;
  const v = Math.round(num(val('cf_pct')));
  if (!(v >= 0 && v <= 100)) return toast('Digite um número de 0 a 100.', 'err');
  const antes = pctAtual(); if (v === antes) return toast('Nada mudou.');
  DB.config.comissaoPct = v;
  log('cadastro', 'Comissão alterada', `${antes}% → ${v}% da mão de obra`, { antes, depois: v });
  save().then(ok => { if (ok) toast('Comissão salva.'); rv(); });
}
function novoCodigo(id) {
  const u = userById(id); if (!u || !podeGerir(u)) return;
  modal('Novo código · ' + esc(primeiro(u.nome)), `<div class="row"><label>Novo código<input id="m_c1" type="password" inputmode="numeric" pattern="[0-9]*" maxlength="6"></label><label>Repita<input id="m_c2" type="password" inputmode="numeric" pattern="[0-9]*" maxlength="6"></label></div>`,
    [{ t: 'Cancelar' }, {
      t: 'Salvar código', cls: 'y', fn: () => {
        const erro = validaCodigo(val('m_c1'), val('m_c2'), u.id); if (erro) { toast(erro, 'err'); return false; }
        u.salt = uid(); u.hash = hashCodigo(val('m_c1'), u.salt);
        log('cadastro', 'Código redefinido', u.nome, { id: u.id }); save().then(ok => { if (ok) toast('Código atualizado.'); });
      }
    }]);
}
function toggleUser(id) {
  const u = userById(id); if (!u || !podeGerir(u) || u.id === ME.id) return;
  if (u.ativo && u.role === 'adm' && !outroDonoAtivo(u)) return toast('Precisa existir pelo menos uma pessoa com controle total ativa.', 'err');
  confirma(`${u.ativo ? 'Desativar' : 'Reativar'} o acesso de <b>${esc(u.nome)}</b>?${u.ativo ? '<br><span class="mu">O histórico dessa pessoa continua guardado.</span>' : ''}`, () => {
    u.ativo = !u.ativo; log('cadastro', u.ativo ? 'Acesso reativado' : 'Acesso desativado', u.nome, { id: u.id }); save(); rv();
  }, u.ativo ? 'Desativar' : 'Reativar', u.ativo ? 'r' : 'y');
}
function formServ(id) {
  if (!isGer()) return;
  const s = id ? DB.catalogo.find(x => x.id === id) : null;
  modal(s ? 'Editar serviço' : 'Novo serviço', `<label>Nome do serviço<input id="m_nome" value="${esc(s ? s.nome : '')}"></label><label>Preço de tabela (R$)<input id="m_preco" inputmode="decimal" value="${s ? fmtN(s.preco) : ''}"></label>`,
    [{ t: 'Cancelar' }, {
      t: 'Salvar', cls: 'y', fn: () => {
        const nome = val('m_nome'), preco = Math.max(0, num(val('m_preco')));
        if (!nome) { toast('Informe o nome.', 'err'); return false; }
        if (s) { const antes = { nome: s.nome, preco: s.preco }; s.nome = nome; s.preco = preco; log('cadastro', 'Serviço alterado', `${nome} · ${R(preco)}`, { antes, depois: { nome, preco } }); }
        else { const n = { id: uid(), nome, preco, ativo: true }; DB.catalogo.push(n); log('cadastro', 'Serviço cadastrado', `${nome} · ${R(preco)}`, n); }
        save(); rv();
      }
    }]);
}
function toggleServ(id) { const s = DB.catalogo.find(x => x.id === id); if (!s || !isGer()) return; s.ativo = !s.ativo; log('cadastro', s.ativo ? 'Serviço ativado' : 'Serviço desativado', s.nome); save(); rv(); }

/* ================= AUDITORIA (controle total) ================= */
VIEWS.auditoria = () => {
  const f = F.au || (F.au = { de: isoD(Date.now() - 6 * 864e5), ate: isoD(Date.now()), u: '', mod: '', q: '' });
  const filtros = `<div class="filtros"><label class="grow">Buscar em tudo<input type="search" value="${esc(f.q)}" onchange="F.au.q=this.value;rv()" placeholder="inclusive nos dados de cada registro"></label>${filtroDatas('au')}${filtroPessoa('au', DB.users, true)}
    <label>Área<select onchange="F.au.mod=this.value;rv()"><option value="">Todas</option>${opts(Object.entries(MOD_NOME), f.mod)}</select></label></div>`;
  if (!periodoPronto(fromIso(f.de))) return filtros + carregando();
  let l = DB.log.filter(e => e.ts >= fromIso(f.de) && e.ts <= fromIso(f.ate, true));
  if (f.u === '?') l = l.filter(e => !e.uid); else if (f.u) l = l.filter(e => e.uid === f.u);
  if (f.mod) l = l.filter(e => e.modulo === f.mod);
  if (f.q) { const q = f.q.toLowerCase(); l = l.filter(e => (e.acao + ' ' + e.detalhe + ' ' + e.un + ' ' + JSON.stringify(e.dados || '')).toLowerCase().includes(q)); }
  l = l.slice().reverse(); AUD = l;
  const n = a => l.filter(e => a.includes(e.acao)).length;
  return filtros + `
    <div class="stats">
      <div class="stat"><span>Registros</span><b>${l.length}</b><small>no filtro</small></div>
      <div class="stat"><span>Logins</span><b>${n(['Login'])}</b></div>
      <div class="stat warn"><span>Falhas de acesso</span><b>${n(['Falha de login', 'Acesso negado'])}</b></div>
      <div class="stat warn"><span>Cancelamentos</span><b>${n(['Atendimento cancelado', 'Lançamento cancelado'])}</b></div>
    </div>
    <div class="acts"><button class="btn y" onclick="verificarLog()">Verificar integridade do log</button><button class="btn" onclick="exportLog()">Exportar CSV</button></div>
    ${l.length ? `<table class="tbl"><thead><tr><th>Ação</th><th>Quando</th><th>Quem</th><th>Área</th><th>Detalhe</th><th></th></tr></thead><tbody>${l.slice(0, 600).map(e => `<tr>
      ${td('', esc(e.acao), 't1')}${td('Quando', dts(e.ts))}${td('Quem', esc(e.un))}${td('Área', `<span class="bd m-${e.modulo}">${MOD_NOME[e.modulo] || e.modulo}</span>`)}
      ${td('Detalhe', `<span class="mu">${esc(e.detalhe)}</span>`)}${td('', `<button class="btn sm" onclick="verLog('${e.id}')">Dados</button>`, 'acoes')}</tr>`).join('')}</tbody></table>` : vazio('Nada no período.')}`;
};
function verLog(id) {
  const e = DB.log.find(x => x.id === id); if (!e) return;
  modal(esc(e.acao), `<div class="kv"><span>Quando</span><b>${dts(e.ts)}</b><span>Quem</span><b>${esc(e.un)}</b><span>Área</span><b>${MOD_NOME[e.modulo] || e.modulo}</b><span>Detalhe</span><b>${esc(e.detalhe)}</b><span>Registro nº</span><b>${e.n || '—'}</b><span>Selo</span><b class="aud-tag">${e.h}</b></div>${e.dados ? `<pre>${esc(JSON.stringify(e.dados, null, 2))}</pre>` : '<p class="mu">Sem dados extras.</p>'}`);
}
function verificarLog() {
  const fazer = () => {
    const l = DB.log.slice().sort((a, b) => (a.n || 0) - (b.n || 0));
    const { ruins, faltam } = verificaCadeia(l);
    log('sistema', 'Integridade verificada', ruins.length || faltam ? `${ruins.length} alterado(s), ${faltam} faltando` : `${l.length} registros íntegros`); save();
    if (!ruins.length && !faltam) modal('Log íntegro', `<p>Os <b>${l.length}</b> registros conferem: nenhum foi alterado nem apagado fora da limpeza automática.</p>`);
    else modal('Atenção', `<div class="aviso r">${ruins.length ? ruins.length + ' registro(s) alterado(s) por fora do sistema. ' : ''}${faltam ? faltam + ' registro(s) faltando no meio da sequência.' : ''}</div>${ruins.slice(0, 20).map(e => `<p>${dts(e.ts)} · ${esc(e.un)} · ${esc(e.acao)}</p>`).join('')}`);
    rv();
  };
  if (MODO === 'nuvem') { toast('Buscando o log completo…'); buscarAntigos(0, ['log']).then(fazer, () => toast('Não consegui buscar o log completo.', 'err')); }
  else fazer();
}
function exportLog() {
  csv(`auditoria-${isoD(Date.now())}.csv`, [['Nº', 'Data/hora', 'Pessoa', 'Área', 'Ação', 'Detalhe', 'Dados', 'Selo']].concat(AUD.map(e => [e.n || '', dts(e.ts), e.un, MOD_NOME[e.modulo] || e.modulo, e.acao, e.detalhe, e.dados ? JSON.stringify(e.dados) : '', e.h])));
  log('sistema', 'Auditoria exportada', `${AUD.length} registros`); save();
}

/* ================= SISTEMA (controle total) ================= */
VIEWS.sistema = () => {
  const c = DB.config, nuvem = MODO === 'nuvem';
  const tam = nuvem ? 0 : new Blob([localStorage.getItem(KEY) || '']).size / 1024;
  return `${DB.demo || (NUVEM_OK && MODO === 'local') ? `<div class="card destaque"><h3>${DB.demo ? 'Modo demonstração' : 'Prévia neste aparelho'}</h3><p class="mu" style="margin-bottom:12px">${DB.demo ? 'Os dados são fictícios e ficam só neste aparelho.' : 'Os dados desta prévia ficam só neste aparelho.'}${NUVEM_OK ? ' Ao sair, o celular volta para a base da oficina.' : ''}</p><button class="btn r w100" onclick="zerarTudo()">${NUVEM_OK ? 'Sair e voltar à base da oficina' : 'Apagar a demonstração e começar do zero'}</button></div>` : ''}
  ${nuvem ? `<div class="card destaque"><h3>Base na nuvem</h3><p class="mu" style="margin-bottom:8px">Todos os celulares ativados usam a mesma base (Firebase · ${esc(CFG.projectId)}).${FB.auth.currentUser ? ' Conta da loja: ' + esc(FB.auth.currentUser.email || '') + '.' : ''}</p>
    <p class="mu small" style="margin-bottom:12px">Neste celular estão carregados os registros desde ${new Date(DESDE).toLocaleDateString('pt-BR')}; períodos mais antigos são buscados quando você filtra. Sem internet dá para consultar, mas nada é gravado.</p>
    <button class="btn r w100" onclick="desativarAparelho()">Desativar este celular</button>
    <p class="mu small" style="margin-top:10px">Perdeu um celular? Troque a senha da conta da loja no Firebase: todos os aparelhos vão precisar ser ativados de novo.</p></div>` : ''}
  <div class="grid2">
  <div class="card"><h3>Configurações</h3>
    <div class="row"><label>Guardar histórico por (dias)<input id="cf_ret" type="number" inputmode="numeric" min="${nuvem ? 365 : 30}" max="3650" value="${c.retencaoDias}"></label><label>Sessão dura (horas)<input id="cf_ses" type="number" inputmode="decimal" min="0.5" max="12" step="0.5" value="${c.sessaoHoras}"></label></div>
    <label>Nome no comprovante<input id="cf_loja" value="${esc(c.loja)}"></label>
    <label>Endereço / telefone no comprovante<input id="cf_end" value="${esc(c.endereco)}"></label>
    <label>Mensagem no rodapé<input id="cf_rod" value="${esc(c.rodape)}"></label>
    <button class="btn y w100" onclick="salvarConfig()">Salvar configurações</button></div>
  <div class="card"><h3>Backup</h3>
    <p class="mu" style="margin-bottom:12px">${nuvem ? 'A base fica no Firebase, mas vale guardar uma cópia por mês.' : 'Os dados ficam guardados neste aparelho. Baixe um backup toda semana.'} Guarde o arquivo num lugar seguro. ${c.ultimoBackup ? `Último: ${dt(c.ultimoBackup)}.` : 'Nenhum backup feito ainda.'}</p>
    <button class="btn y w100" onclick="backup()">Baixar backup agora</button>
    ${nuvem ? '<p class="mu small" style="margin-top:10px">Na nuvem, a restauração de backup não é feita pelo celular, para ninguém sobrescrever a base de todos sem querer.</p>'
      : `<label class="btn w100" style="margin-top:10px;text-transform:none;letter-spacing:0;font-size:15px;color:var(--tx)">Restaurar um backup<input type="file" accept=".json,application/json" onchange="restaurar(this)" hidden></label>
    <p class="mu small">Armazenamento usado: ${tam.toFixed(0)} KB de cerca de 5.000 KB · ${DB.log.length} registros no log · ${DB.atendimentos.length} atendimentos.</p>`}</div>
  </div>`;
};
function salvarConfig() {
  const nuvem = MODO === 'nuvem', min = nuvem ? 365 : 30;
  const ret = parseInt(val('cf_ret'), 10), ses = parseFloat(val('cf_ses').replace(',', '.'));
  if (!(ret >= min && ret <= 3650)) return toast(`O histórico precisa ficar entre ${min} e 3650 dias.`, 'err');
  if (!(ses >= 0.5 && ses <= 12)) return toast('A sessão precisa ficar entre 0,5 e 12 horas.', 'err');
  const aplicarCfg = () => {
    const antes = { ...DB.config };
    Object.assign(DB.config, { retencaoDias: ret, sessaoHoras: ses, loja: val('cf_loja') || 'Paulinho Borracharia', endereco: val('cf_end'), rodape: val('cf_rod') });
    log('sistema', 'Configuração alterada', 'Parâmetros do sistema atualizados', { antes, depois: DB.config });
    save().then(ok => { if (!ok) return; toast('Configurações salvas.'); if (nuvem) limpezaNuvem(true); else limpeza(); rv(); });
  };
  if (ret < DB.config.retencaoDias) confirma(`Registros com mais de <b>${ret} dias</b> serão apagados. Continuar?`, aplicarCfg, 'Continuar', 'r');
  else aplicarCfg();
}
function backup() {
  if (!isAdm()) return;
  const baixa = () => {
    DB.config.ultimoBackup = Date.now();
    log('sistema', 'Backup baixado', 'Cópia completa dos dados');
    save();
    baixar(`paulinho-borracharia-backup-${isoD(Date.now())}.json`, JSON.stringify(DB), 'application/json');
    rv();
  };
  if (MODO === 'nuvem') { toast('Juntando todos os registros da base…'); buscarAntigos(0, JANELA).then(() => { DESDE = 0; baixa(); }, () => toast('Não consegui baixar tudo. Confira a internet.', 'err')); }
  else baixa();
}
function restaurar(input) {
  if (MODO === 'nuvem') return;
  const arq = input.files[0]; input.value = ''; if (!arq) return;
  const rd = new FileReader();
  rd.onload = () => {
    let novo; try { novo = JSON.parse(rd.result); } catch (e) { return toast('Arquivo inválido.', 'err'); }
    if (!novo || !Array.isArray(novo.users) || !Array.isArray(novo.log) || !novo.config) return toast('Esse arquivo não é um backup do sistema.', 'err');
    confirma(`Restaurar <b>${esc(arq.name)}</b>?<br>${DB.users.length ? 'Os dados atuais deste aparelho serão trocados pelos do arquivo. Antes disso, uma cópia dos atuais será baixada.' : 'Os dados do arquivo passam a valer neste aparelho.'}`, () => {
      if (DB.users.length) baixar(`antes-de-restaurar-${isoD(Date.now())}.json`, JSON.stringify(DB), 'application/json');
      const eu = ME ? { id: ME.id, nome: ME.nome } : null;
      DB = novo; normaliza();
      log('sistema', 'Backup restaurado', `Arquivo ${arq.name}`, null, eu || 'Primeiro acesso');
      save();
      ME = eu && DB.users.find(u => u.id === eu.id && u.ativo) || null;
      if (!ME) { localStorage.removeItem(SKEY); telaLogin('Backup restaurado. Entre com seu código.'); }
      else { toast('Backup restaurado.'); render(); }
    }, 'Restaurar', 'r');
  };
  rd.readAsText(arq);
}
function zerarTudo() {
  confirma(NUVEM_OK ? `Sair ${DB.demo ? 'da demonstração' : 'da prévia'}? Os dados deste aparelho serão apagados e ele volta para a base da oficina.` : 'Apagar <b>todos</b> os dados deste aparelho e começar do zero?', () => {
    [KEY, SKEY, LKEY, MKEY].forEach(k => localStorage.removeItem(k));
    if (NUVEM_OK) return location.reload();
    DB = novoDB(); ME = null; telaSetup();
  }, NUVEM_OK ? 'Sair e voltar à base' : 'Apagar tudo', 'r');
}

/* ================= DEMONSTRAÇÃO (sempre só no aparelho) ================= */
function carregarDemo() {
  if (MODO === 'nuvem') { localStorage.setItem(MKEY, 'local'); MODO = 'local'; desligarNuvem(); if (AUTH_OFF) { AUTH_OFF(); AUTH_OFF = null; } }
  DB = novoDB(); DB.demo = true; ME = null;
  const PRECO_DEMO = { 'Conserto de pneu': 30, 'Montagem': 20, 'Rodízio': 40, 'Rodízio sem montagem': 25, 'Rosca de roda': 30, 'Troca de óleo mineral': 40, 'Troca de óleo semissintético': 50, 'Troca de bico': 15, 'Troca de válvula': 15, 'Vulcanização': 80, 'Troca de pastilha (moto)': 35, 'Troca de relação (moto)': 60, 'Esticar corrente': 10, 'Engraxar corrente': 15, 'Socorro externo': 80 };
  DB.catalogo.forEach(s => s.preco = PRECO_DEMO[s.nome] || 30);   // preços fictícios, só na demonstração
  const rnd = n => Math.floor(Math.random() * n), pick = a => a[rnd(a.length)];
  const hoje = dia0(), H = 36e5, MIN = 6e4;
  FAKE_TS = hoje - 15 * 864e5 + 7 * H;
  const mk = (nome, role, cod) => { const u = novoUser(nome, role, cod); u.criadoPor = 'Demonstração'; DB.users.push(u); return u; };
  const ger = mk('Paulinho Souza', 'adm', '111111'), joca = mk('Joca Lima', 'func', '222222'), biel = mk('Biel Santos', 'ger', '333333');
  ger.semCom = true;   // o dono não recebe comissão
  mk('Caixa da oficina', 'caixa', '444444');   // login só do caixa
  log('sistema', 'Sistema iniciado', 'Demonstração com dados fictícios', null, ger);
  const P = (nome, cat, cod, qtd, min, custo, preco) => { const p = completaProduto({ id: uid(), nome, cat, cod, un: 'un', qtd, min, custo, preco, ativo: true, criadoEm: agora() }); DB.produtos.push(p); DB.movEstoque.push({ id: uid(), ts: agora(), uid: ger.id, un: ger.nome, prod: p.id, pn: nome, tipo: 'Entrada', qtd, saldo: qtd, obs: 'Estoque inicial' }); log('estoque', 'Produto cadastrado', `${nome} · ${qtd} un`, null, ger); return p; };
  const prods = [
    P('Pneu novo 175/70 R13 · carro', 'Pneu novo', 'Aro 13', 12, 4, 210, 289), P('Pneu novo 185/65 R15 · carro', 'Pneu novo', 'Aro 15', 9, 4, 290, 389),
    P('Pneu usado 175/70 R14 · carro', 'Pneu usado', 'Aro 14', 6, 2, 90, 150), P('Pneu novo 90/90-18 · moto', 'Pneu novo', 'Traseiro', 5, 2, 150, 219),
    P('Câmara de ar 90/90-18 · moto', 'Câmara de ar', 'Moto', 8, 3, 28, 55), P('Pneu riscado 175/65 R14 · carro', 'Pneu riscado', 'Aro 14', 4, 1, 140, 210),
    P('Válvula TR13', 'Válvula / bico', '', 40, 15, 2.5, 10), P('Parafuso de roda · carro', 'Parafuso de roda', 'Carro', 30, 10, 3, 9),
    P('Pneu usado 80/100-18 · moto', 'Pneu usado', 'Dianteiro', 3, 1, 60, 110), P('Manchão R-12', 'Remendo / manchão', '', 9, 6, 4.5, 15)
  ];
  const S = nome => DB.catalogo.find(s => s.nome.startsWith(nome));
  const clientes = ['Carlos', 'Fernanda', 'Seu Jorge', 'Ana Paula', 'Marcos', 'Dona Cida', 'Rafael', 'Juliana', 'Tião', 'Patrícia', 'Edu', 'Luana', ''];
  const veic = [['Gol', 'GHT2B19'], ['Onix', 'RKD4F22'], ['CG 160', 'QPL7A31'], ['Strada', 'FJU9C08'], ['HB20', 'PXA1E55'], ['Biz 125', 'MNO3D47'], ['Uno', 'HDS6G12'], ['Saveiro', 'EUT8H90'], ['Bicicleta', '']];
  const combos = [
    () => [[S('Conserto'), 1]], () => [[S('Conserto'), 1]], () => [[S('Conserto'), 2]], () => [[S('Troca de óleo mineral'), 1]],
    () => [[S('Montagem'), 2], [prods[0], 2], [prods[6], 2]], () => [[S('Montagem'), 1], [prods[4], 1]],
    () => [[S('Esticar'), 1], [S('Engraxar'), 1]], () => [[S('Rodízio'), 1]], () => [[S('Vulcanização'), 1]], () => [[S('Troca de válvula'), 1], [prods[6], 1]],
    () => [[S('Montagem'), 1], [prods[3], 1]], () => [[S('Socorro'), 1], [S('Conserto'), 1]], () => [[S('Rosca'), 1], [prods[7], 2]],
    () => [[S('Troca de relação'), 1]], () => [[S('Troca de óleo semi'), 1]], () => [[S('Troca de pastilha'), 1]]
  ];
  const formas = ['Dinheiro', 'Dinheiro', 'PIX', 'PIX', 'PIX', 'Débito', 'Crédito'];
  let cancelado = false;
  for (let d = 14; d >= 0; d--) {
    const base = hoje - d * 864e5;
    if (new Date(base).getDay() === 0 && d > 0) continue;            // domingo fechado
    const limite = d === 0 ? Date.now() - 5 * MIN : base + 18.5 * H;
    let t = base + 7.5 * H + rnd(20) * MIN;
    if (t > limite) break;
    const abre = pick([joca, biel, ger]);
    FAKE_TS = t; log('acesso', 'Login', 'Entrou no sistema (sessão de 3h)', null, abre);
    if (d === 3) { FAKE_TS = t - 2 * MIN; log('acesso', 'Falha de login', 'Código não reconhecido', null, '(desconhecido)'); FAKE_TS = t; }
    const cx = gravarAbertura(abre, 100);
    const n = 4 + rnd(6);
    for (let k = 0; k < n; k++) {
      t += (35 + rnd(60)) * MIN; if (t > limite) break;
      FAKE_TS = t;
      const quem = pick([joca, biel, joca, biel, ger]);
      const v = pick(veic);
      const cart = { cliente: pick(clientes), tel: '', veiculo: v[0], placa: v[1], itens: [], desconto: 0, forma: pick(formas), obs: '' };
      pick(combos)().forEach(([x, q]) => {
        const ehP = !!x.cat;
        if (ehP && x.qtd < q + 1) return;            // sem saldo: a demonstração não vende
        cart.itens.push({ tipo: ehP ? 'P' : 'S', ref: x.id, nome: x.nome, qtd: q, preco: x.preco, precoTab: x.preco });
      });
      if (rnd(10) === 0 && cart.itens[0].preco > 20) { cart.itens[0].preco -= 5; }
      if (rnd(12) === 0) cart.desconto = 5;
      const a = gravarAtend(cart, quem, cx);
      if (!cancelado && d === 5 && k === 1) {
        cancelado = true; FAKE_TS = t + 10 * MIN; const ts = agora();
        a.status = 'cancelado'; a.cancel = { ts, uid: ger.id, un: ger.nome, motivo: 'Cliente desistiu, serviço não feito' };
        a.itens.filter(i => i.tipo === 'P').forEach(i => { const p = prods.find(x => x.id === i.ref); p.qtd += i.qtd; DB.movEstoque.push({ id: uid(), ts, uid: ger.id, un: ger.nome, prod: p.id, pn: p.nome, tipo: 'Estorno', qtd: i.qtd, saldo: p.qtd, obs: `Cancelamento do atendimento #${a.num}` }); });
        if (a.total > 0) DB.movCaixa.push({ id: uid(), ts, uid: ger.id, un: ger.nome, caixaId: cx.id, tipo: 'S', cat: 'Estorno', forma: a.forma, desc: `Estorno do atendimento #${a.num}`, valor: a.total, ref: a.id });
        log('atendimento', 'Atendimento cancelado', `#${a.num} · ${R(a.total)} · Cliente desistiu`, { atendimento: a.id }, ger);
      }
    }
    if (rnd(2) && t + 20 * MIN < limite) { FAKE_TS = t + 20 * MIN; gravarMovCx(pick([joca, biel]), cx, 'S', 'Despesa', 'Dinheiro', pick(['Almoço da equipe', 'Café e açúcar', 'Cola de vulcanização', 'Gasolina do socorro']), pick([18, 25, 32, 45])); }
    if (d === 9) { FAKE_TS = t + 40 * MIN; const p = prods[0]; p.qtd += 8; DB.movEstoque.push({ id: uid(), ts: agora(), uid: ger.id, un: ger.nome, prod: p.id, pn: p.nome, tipo: 'Entrada', qtd: 8, saldo: p.qtd, obs: 'NF 4471 · Distribuidora' }); log('estoque', 'Entrada de estoque', `${p.nome}: +8 (saldo ${p.qtd - 8} → ${p.qtd}) · NF 4471`, null, ger); }
    if (d > 0) {
      FAKE_TS = Math.max(base + 18.5 * H, t + 60 * MIN) + rnd(20) * MIN;
      if (d <= 7 && !DB.acertos.length) { FAKE_TS += 5 * MIN; [joca, biel].forEach(p => gravarAcerto(ger, p, cx, 'Dinheiro', 'Acerto da semana')); FAKE_TS += 5 * MIN; }
      const fecha = pick([joca, biel, ger]);
      gravarFechamento(fecha, cx, r2(resumoCaixa(cx).esperado + pick([0, 0, 0, 0, -5, 2, -10, 0.5])), '');
      log('acesso', 'Logout', 'Saiu do sistema', null, fecha);
    }
  }
  // hoje: os 2 últimos do Joca ainda esperam o ADM confirmar o pagamento
  DB.atendimentos.filter(a => a.ts >= hoje && a.uid === joca.id && a.status === 'ok' && !a.acerto).slice(-2).forEach(a => {
    a.status = 'aguardando'; a.caixaId = null; DB.movCaixa = DB.movCaixa.filter(m => m.ref !== a.id);
  });
  FAKE_TS = null;
  // deixa alguns itens abaixo do mínimo para aparecer o alerta
  prods[8].qtd = Math.min(prods[8].qtd, 6); prods[9].qtd = Math.min(prods[9].qtd, 3);
  save();
  telaLogin('Demonstração pronta. Use um dos códigos abaixo.');
}

/* ================= início ================= */
document.addEventListener('keydown', e => {
  if ($('#modal .bk')) {
    if (e.key === 'Escape') fecharModal();
    else if (e.key === 'Enter' && e.target.tagName === 'INPUT' && e.target.type !== 'file') { const b = $('#modal .mf button:last-child'); if (b) { e.preventDefault(); b.click(); } }
    return;
  }
  if ($('.pad')) { if (/^\d$/.test(e.key)) tecla(e.key); else if (e.key === 'Backspace') tecla('B'); else if (e.key === 'Escape') tecla('C'); }
});
window.addEventListener('storage', e => {
  if (MODO !== 'local') return;
  if (e.key === KEY) {
    load();
    if (ME) {
      ME = DB.users.find(u => u.id === ME.id && u.ativo) || null;
      if (!ME) return telaLogin('Seu acesso foi alterado. Entre de novo.');
      if (!$('#modal .bk') && VIEW !== 'atender') rv();
    }
  } else if (e.key === SKEY && ME && !sessaoValida()) telaLogin();
});
window.addEventListener('online', rede);
window.addEventListener('offline', rede);
setInterval(tick, 30000);


/* ---------------- prévia da oficina ----------------
   A base de teste vai cifrada no site (previa.json). A chave não está no site:
   só no link enviado a quem vai testar (…/#previa=CHAVE). Sem o link, o arquivo é ilegível. */
let PREVIA = null;
const b64u = s => { s = s.replace(/-/g, '+').replace(/_/g, '/'); while (s.length % 4) s += '='; return Uint8Array.from(atob(s), c => c.charCodeAt(0)); };
async function abrirPrevia(chave) {
  const r = await fetch('previa.json?v=' + Date.now(), { cache: 'no-store' });
  if (!r.ok) throw new Error('sem arquivo');
  const p = await r.json();
  const k = await crypto.subtle.importKey('raw', b64u(chave), 'AES-GCM', false, ['decrypt']);
  const novo = JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64u(p.iv) }, k, b64u(p.ct))));
  if (!novo || !Array.isArray(novo.users) || !novo.config) throw new Error('formato');
  return novo;
}
function carregarPrevia(chave) {
  history.replaceState(null, '', location.pathname + location.search);   // a chave sai da barra de endereço
  telaAviso('Abrindo a prévia da oficina…');
  abrirPrevia(chave).then(novo => {
    PREVIA = novo;
    $('#root').innerHTML = `<div class="login"><div class="faixa"></div><div class="lbox">${marca()}
      <div class="lsub">Prévia da oficina</div>
      <p class="center">Este celular vai usar a equipe cadastrada para teste${novo.users.length ? ` (${novo.users.length} pessoas)` : ''}. Cada um entra com os 6 primeiros números do próprio CPF.</p>
      <p class="mu small center">Os dados ficam só neste aparelho. Se havia uma demonstração aberta, ela é trocada pela prévia.</p>
      <button class="btn y big w100" onclick="aplicarPrevia()">Carregar a prévia</button>
      <button class="btn w100" onclick="location.reload()">Agora não</button></div><div class="faixa"></div></div>`;
  }, () => {
    $('#root').innerHTML = `<div class="login"><div class="faixa"></div><div class="lbox">${marca()}
      <div class="lsub">Prévia indisponível</div><p class="center">Esse link de prévia não abriu. Confira se ele veio inteiro ou peça um novo.</p>
      <button class="btn y big w100" onclick="location.reload()">Continuar</button></div><div class="faixa"></div></div>`;
  });
}
function aplicarPrevia() {
  if (!PREVIA) return;
  if (NUVEM_OK) localStorage.setItem(MKEY, 'local');
  MODO = 'local';
  [SKEY, LKEY].forEach(k => localStorage.removeItem(k));
  DB = PREVIA; PREVIA = null; ME = null; normaliza();
  log('sistema', 'Prévia carregada', 'Base de teste aberta pelo link da prévia', null, 'Prévia');
  save();
  telaLogin('Prévia pronta. Entre com os 6 primeiros números do seu CPF.');
}
(function boot() {
  if (/^#previa=[A-Za-z0-9_-]{16,}$/.test(location.hash)) return carregarPrevia(location.hash.slice(8));
  if (MODO === 'nuvem') return bootNuvem();
  load();
  limpeza();
  if (!DB.users.length) return telaSetup();
  const s = sessaoAtual(), u = s && DB.users.find(x => x.id === s.uid && x.ativo);
  if (u) { ME = u; render(); } else telaLogin();
})();
