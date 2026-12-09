'use strict';
/* =============================================================
   Paulinho Borracharia — controle de caixa, serviços e estoque
   Os dados ficam no navegador do aparelho (localStorage).
   ============================================================= */

const KEY = 'pb_dados_v1', SKEY = 'pb_sessao_v1', LKEY = 'pb_trava_v1';
const FUNCOES = { func: 'Funcionário', ger: 'Gerência', adm: 'Dono' };
const FORMAS = ['Dinheiro', 'PIX', 'Débito', 'Crédito'];
const CATEGORIAS = ['Pneu novo', 'Pneu usado / remold', 'Câmara de ar', 'Válvula / bico', 'Remendo / manchão', 'Chumbo de balanceamento', 'Ferramenta / insumo', 'Outros'];
const UNIDADES = ['un', 'par', 'jogo', 'cx', 'kg', 'm'];
const CAT_ENT = ['Venda avulsa', 'Recebimento', 'Reforço de troco', 'Outros'];
const CAT_SAI = ['Sangria', 'Despesa', 'Compra de material', 'Vale funcionário', 'Pagamento fornecedor', 'Outros'];
const MOT_SAIDA = ['Uso em serviço', 'Perda / defeito', 'Devolução ao fornecedor', 'Uso interno', 'Outros'];
const MOD_NOME = { acesso: 'Acesso', atendimento: 'Atendimento', caixa: 'Caixa', estoque: 'Estoque', cadastro: 'Cadastros', sistema: 'Sistema' };
const MOD_DONO = ['acesso', 'sistema'];   // só o dono vê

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
const td = (l, v, c) => `<td data-l="${l}"${c ? ` class="${c}"` : ''}>${v}</td>`;
const isGer = () => !!ME && (ME.role === 'ger' || ME.role === 'adm');
const isAdm = () => !!ME && ME.role === 'adm';
const userById = id => DB.users.find(u => u.id === id);
const vibra = () => { try { navigator.vibrate && navigator.vibrate(12); } catch (e) { } };
function greet() { const h = new Date().getHours(); return h < 5 ? 'Boa noite' : h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite'; }
function dataExtenso() { const s = new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' }); return s.charAt(0).toUpperCase() + s.slice(1); }

/* hash simples (cyrb53) — usado para guardar o código sem texto puro e para encadear o log */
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
  menu: svg('<path d="M4 6h16M4 12h16M4 18h16"/>')
};
function pneu(s = 64) {
  const furos = [0, 72, 144, 216, 288].map(a => `<circle cx="${(50 + 13 * Math.cos(a * Math.PI / 180)).toFixed(1)}" cy="${(50 + 13 * Math.sin(a * Math.PI / 180)).toFixed(1)}" r="3.2" fill="#151515"/>`).join('');
  return `<svg class="pneu" width="${s}" height="${s}" viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="47" fill="#0a0a0a"/><circle cx="50" cy="50" r="42" fill="none" stroke="#2e2e2e" stroke-width="9" stroke-dasharray="6 4.2"/><circle cx="50" cy="50" r="33" fill="#161616"/><circle cx="50" cy="50" r="25" fill="#FFC20E"/><circle cx="50" cy="50" r="25" fill="none" stroke="#c99700" stroke-width="2"/>${furos}<circle cx="50" cy="50" r="6" fill="#151515"/><circle cx="50" cy="50" r="2" fill="#E3170A"/></svg>`;
}
const logo = (c = '') => `<div class="logo ${c}"><span class="a">Paulinho</span><span class="b">Borracharia</span></div>`;

/* ---------------- dados ---------------- */
function novoDB() {
  return {
    versao: 1, criadoEm: Date.now(), demo: false,
    config: { retencaoDias: 365, sessaoHoras: 3, loja: 'Paulinho Borracharia', endereco: '', rodape: 'Obrigado pela preferência! Volte sempre.', ultimoBackup: 0 },
    users: [],
    catalogo: [['Conserto de furo (remendo)', 35], ['Montagem / desmontagem', 25], ['Balanceamento (por roda)', 25], ['Troca de câmara de ar', 30],
    ['Troca de válvula / bico', 15], ['Vulcanização', 80], ['Rodízio de pneus', 40], ['Calibragem', 0], ['Socorro externo', 80]]
      .map(([nome, preco]) => ({ id: uid(), nome, preco, ativo: true })),
    produtos: [], movEstoque: [], caixas: [], movCaixa: [], atendimentos: [], log: [], seq: { atend: 1 }
  };
}
function normaliza() {
  const base = novoDB();
  for (const k in base) if (DB[k] === undefined) DB[k] = base[k];
  DB.config = Object.assign(base.config, DB.config || {});
  DB.seq = Object.assign({ atend: 1 }, DB.seq || {});
}
function load() {
  const raw = localStorage.getItem(KEY);
  if (!raw) { DB = novoDB(); return; }
  try { DB = JSON.parse(raw); }
  catch (e) { localStorage.setItem('pb_dados_corrompido_' + Date.now(), raw); DB = novoDB(); }
  normaliza();
}
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(DB)); }
  catch (e) { alert('Não foi possível salvar: o armazenamento do aparelho está cheio. Faça um backup e diminua o tempo de retenção.'); }
}

/* log de auditoria: só acrescenta, e cada registro guarda o hash do anterior */
function logHash(e) { return cyrb53(e.p + '|' + JSON.stringify([e.ts, e.uid, e.un, e.modulo, e.acao, e.detalhe, e.dados])); }
function log(modulo, acao, detalhe, dados, quem) {
  const ult = DB.log[DB.log.length - 1];
  const u = quem && typeof quem === 'object' ? quem : (typeof quem === 'string' ? null : ME);
  const e = {
    id: uid(), ts: agora(), uid: u ? u.id : null, un: u ? u.nome : (quem || 'Sistema'),
    modulo, acao, detalhe: detalhe || '', dados: dados == null ? null : JSON.parse(JSON.stringify(dados)), p: ult ? ult.h : 'inicio'
  };
  e.h = logHash(e);
  DB.log.push(e);
}

/* apaga o que passou do prazo de retenção (padrão: 1 ano) */
function limpeza() {
  const lim = Date.now() - DB.config.retencaoDias * 864e5, c = {};
  const f = k => { const n = DB[k].length; DB[k] = DB[k].filter(x => (x.ts || 0) >= lim); c[k] = n - DB[k].length; };
  ['log', 'movCaixa', 'movEstoque', 'atendimentos'].forEach(f);
  const n = DB.caixas.length; DB.caixas = DB.caixas.filter(x => x.status === 'aberto' || (x.fechadoEm || x.ts) >= lim); c.caixas = n - DB.caixas.length;
  const tot = Object.values(c).reduce((a, b) => a + b, 0);
  if (tot) { log('sistema', 'Limpeza automática', `${tot} registro(s) com mais de ${DB.config.retencaoDias} dias removidos`, c, 'Sistema'); save(); }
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
function fecharModal() { MTOK++; $('#modal').innerHTML = ''; }
function confirma(msg, fn, ok = 'Confirmar', cls = 'y') { modal('Confirme', `<p>${msg}</p>`, [{ t: 'Voltar' }, { t: ok, cls, fn }]); }
function toast(msg, tipo) {
  const t = document.createElement('div'); t.className = 't ' + (tipo || ''); t.textContent = msg;
  $('#toast').appendChild(t); setTimeout(() => t.remove(), 3200);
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
  return { id: uid(), nome, role, salt, hash: hashCodigo(cod, salt), ativo: true, criadoEm: agora(), criadoPor: ME ? ME.nome : nome, ultimoAcesso: 0 };
}
function telaSetup() {
  ME = null;
  $('#root').innerHTML = `<div class="login"><div class="faixa"></div>
  <div class="lbox">${pneu(70)}${logo('xl')}
    <div class="lsub">Primeiro acesso</div>
    <p class="mu center">Cadastre o dono do sistema. Ele tem o controle máximo, inclusive o log de tudo o que acontece.</p>
    <label>Nome<input id="s_nome" autocomplete="off"></label>
    <label>Código: 6 primeiros números do CPF<input id="s_cod" type="password" inputmode="numeric" pattern="[0-9]*" maxlength="6" autocomplete="off"></label>
    <label>Repita o código<input id="s_cod2" type="password" inputmode="numeric" pattern="[0-9]*" maxlength="6" autocomplete="off"></label>
    <button class="btn y big w100" onclick="criarDono()">Começar</button>
    <div class="lmsg" id="lmsg"></div>
    <div class="ou">ou</div>
    <button class="btn w100" onclick="carregarDemo()">Abrir a demonstração</button>
    <p class="mu small center">A demonstração já vem com equipe, estoque e duas semanas de movimento fictício, para treinar.</p>
  </div><div class="faixa"></div></div>`;
}
function criarDono() {
  const nome = val('s_nome'), c1 = val('s_cod'), c2 = val('s_cod2'), msg = $('#lmsg');
  if (nome.length < 2) return msg.textContent = 'Informe o nome.';
  if (!/^\d{6}$/.test(c1)) return msg.textContent = 'O código precisa ter exatamente 6 números.';
  if (c1 !== c2) return msg.textContent = 'Os códigos não conferem.';
  const u = novoUser(nome, 'adm', c1);
  DB.users.push(u);
  log('sistema', 'Sistema iniciado', `Dono cadastrado: ${nome}`, null, u);
  save();
  telaLogin('Pronto! Agora entre com o seu código.');
}

/* ---------------- entrada ---------------- */
function trava() { try { return JSON.parse(localStorage.getItem(LKEY)) || { n: 0, ate: 0 }; } catch (e) { return { n: 0, ate: 0 }; } }
function telaLogin(msg) {
  ME = null; PIN = ''; CART = null; fecharModal();
  $('#root').innerHTML = `<div class="login"><div class="faixa"></div>
  <div class="lbox">${pneu(70)}${logo('xl')}
    <div class="lsub">Digite seu código</div>
    <div class="dots" id="dots">${'<i></i>'.repeat(6)}</div>
    <div class="pad">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => `<button data-k="${n}">${n}</button>`).join('')}<button data-k="C" class="aux">Limpar</button><button data-k="0">0</button><button data-k="B" class="aux">Apagar</button></div>
    <div class="lmsg" id="lmsg">${esc(msg || '')}</div>
    ${DB.demo ? `<div class="demo-box"><div><span>Demonstração · Dono</span><b>111111</b></div><div><span>Gerência</span><b>222222</b></div><div><span>Funcionário</span><b>333333</b></div></div>` : ''}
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
function entrar() {
  if (PIN.length !== 6) return;
  const cod = PIN; PIN = '';
  const u = DB.users.find(x => x.hash === hashCodigo(cod, x.salt));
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
}
function saudacao() {
  $('#root').innerHTML = `<div class="splash">${pneu(116)}<h1>${greet()},<br><span>${esc(primeiro(ME.nome))}</span>!</h1><p>${dataExtenso()}</p></div>`;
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
  const m = [{ k: 'inicio', t: 'Início' }, { k: 'atender', t: 'Novo atendimento' }, { k: 'atendimentos', t: 'Atendimentos' }, { k: 'caixa', t: 'Caixa' }, { k: 'estoque', t: 'Estoque' },
  { k: 'historico', t: isGer() ? 'Histórico geral' : 'Meu histórico' }];
  if (isGer()) m.push({ k: 'relatorios', t: 'Relatórios', g: 'Gerência' }, { k: 'cadastros', t: 'Equipe e serviços' });
  if (isAdm()) m.push({ k: 'auditoria', t: 'Auditoria', g: 'Controle total' }, { k: 'sistema', t: 'Sistema e backup' });
  return m;
}
function render() {
  if (!ME) return;
  if (!sessaoValida()) return expirar();
  const m = menu();
  if (!m.some(x => x.k === VIEW)) VIEW = 'inicio';
  const atual = m.find(x => x.k === VIEW);
  const bt = (k, t, ic, cta) => `<button class="${cta ? 'cta' : ''} ${VIEW === k ? 'on' : ''}" onclick="ir('${k}')">${cta ? `<span class="ic">${ic}</span><em>${t}</em>` : `${ic}<span>${t}</span>`}</button>`;
  const outros = !['inicio', 'caixa', 'atender', 'estoque'].includes(VIEW);
  $('#root').innerHTML = `<div class="app">
    <aside class="side"><div class="brand">${logo()}</div>
      <nav>${m.map(x => (x.g ? `<div class="ng">${x.g}</div>` : '') + `<a class="${x.k === VIEW ? 'on' : ''}" onclick="ir('${x.k}')">${x.t}</a>`).join('')}</nav>
      <div class="foot">${esc(ME.nome)}<br><span>${FUNCOES[ME.role]}</span></div></aside>
    <main>
      <header class="top">${logo('sm')}<h2>${atual.t}</h2><span class="ses" id="ses"></span><button class="btn sm" onclick="sair()">Sair</button></header>
      <div class="ptitle">${atual.t}</div>
      <section id="view"></section>
    </main>
    <nav class="bnav">${bt('inicio', 'Início', IC.casa)}${bt('caixa', 'Caixa', IC.caixa)}${bt('atender', 'Atender', IC.pneu, true)}${bt('estoque', 'Estoque', IC.estoque)}<button class="${outros ? 'on' : ''}" onclick="abrirMenu()">${IC.menu}<span>Menu</span></button></nav>
  </div>`;
  $('#view').innerHTML = VIEWS[VIEW]();
  depois();
  atualizaSessao();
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
function abrirMenu() {
  let grupo = '';
  const itens = menu().map(x => { let h = ''; if (x.g && x.g !== grupo) { grupo = x.g; h += `<div class="menu-g">${x.g}</div>`; } return h + `<button class="${x.k === VIEW ? 'on' : ''}" onclick="fecharModal();ir('${x.k}')">${x.t}</button>`; }).join('');
  modal('Menu', `<div class="quem">${pneu(44)}<div><b>${esc(ME.nome)}</b><span class="mu">${FUNCOES[ME.role]} · sessão até ${hr(sessaoAtual().exp)}</span></div></div><div class="menu-m">${itens}</div>`,
    [{ t: 'Sair do sistema', cls: 'r', fn: sair }, { t: 'Fechar' }]);
}

/* filtros reutilizados */
const filtroDatas = k => `<label>De<input type="date" value="${F[k].de}" onchange="F.${k}.de=this.value;rv()"></label><label>Até<input type="date" value="${F[k].ate}" onchange="F.${k}.ate=this.value;rv()"></label>`;
function filtroPessoa(k, lista, desconhecido) {
  return `<label>Pessoa<select onchange="F.${k}.u=this.value;rv()"><option value="">Todas</option>${desconhecido ? `<option value="?" ${F[k].u === '?' ? 'selected' : ''}>(não identificado)</option>` : ''}${lista.slice().sort(byNome).map(u => `<option value="${u.id}" ${F[k].u === u.id ? 'selected' : ''}>${esc(u.nome)}${u.ativo ? '' : ' (inativo)'}</option>`).join('')}</select></label>`;
}

/* ================= INÍCIO ================= */
VIEWS.inicio = () => {
  const c = caixaAberto(), hoje = dia0();
  const ats = DB.atendimentos.filter(a => a.ts >= hoje && (isGer() || a.uid === ME.id)).reverse();
  const ok = ats.filter(a => a.status === 'ok'), fat = sum(ok, 'total');
  const baixo = DB.produtos.filter(p => p.ativo && p.qtd <= p.min).sort((a, b) => a.qtd - a.min - (b.qtd - b.min));
  const diasBk = DB.config.ultimoBackup ? Math.floor((Date.now() - DB.config.ultimoBackup) / 864e5) : null;
  return `
  ${isAdm() && !DB.demo && (diasBk === null || diasBk >= 7) ? `<div class="aviso"><span>${diasBk === null ? 'Nenhum backup feito ainda.' : `Último backup há ${diasBk} dias.`}</span><button class="btn sm y" onclick="backup()">Fazer backup</button></div>` : ''}
  <div class="hello">${greet()}, <b>${esc(primeiro(ME.nome))}</b>. ${dataExtenso()}.</div>
  <div class="stats">
    <div class="stat ${c ? '' : 'off'}"><span>Caixa</span><b>${c ? 'Aberto' : 'Fechado'}</b><small>${c ? `${esc(primeiro(c.un))} · ${hr(c.ts)}` : 'abra para atender'}</small></div>
    <div class="stat"><span>${isGer() ? 'Atendimentos hoje' : 'Seus hoje'}</span><b>${ok.length}</b><small>${isGer() ? 'toda a equipe' : 'atendimentos'}</small></div>
    ${isGer() ? `<div class="stat"><span>Faturado hoje</span><b>${R(fat)}</b><small>ticket ${R(ok.length ? fat / ok.length : 0)}</small></div>` : ''}
    <div class="stat ${baixo.length ? 'warn' : ''}"><span>Estoque baixo</span><b>${baixo.length}</b><small>${baixo.length ? 'itens para repor' : 'tudo em ordem'}</small></div>
  </div>
  <div class="acts">
    <button class="btn y big" onclick="ir('atender')">Novo atendimento</button>
    <button class="btn lg" onclick="${c ? "ir('caixa')" : 'abrirCaixa()'}">${c ? 'Ver caixa' : 'Abrir caixa'}</button>
    <button class="btn lg" onclick="ir('estoque')">Estoque</button>
  </div>
  <div class="grid2">
    <div class="card"><h3>${isGer() ? 'Atendimentos de hoje' : 'Seus atendimentos de hoje'}</h3>${ats.length ? tabelaAtend(ats.slice(0, 10)) : vazio('Nenhum atendimento hoje ainda.')}</div>
    <div class="card"><h3>Repor estoque</h3>${baixo.length ? `<ul class="lista">${baixo.slice(0, 10).map(p => `<li><span>${esc(p.nome)}</span><b class="neg">${p.qtd} ${esc(p.un)}</b><small>mín. ${p.min}</small></li>`).join('')}</ul>` : vazio('Nenhum item abaixo do mínimo.')}</div>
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
  return `${c ? '' : `<div class="aviso"><span>O caixa está fechado.</span><button class="btn sm y" onclick="abrirCaixa()">Abrir caixa</button></div>`}
  <div class="atender">
    <div>
      <div class="card"><h3>Serviços</h3>
        ${servs.length ? `<div class="tiles">${servs.map(s => `<button class="tile" onclick="addServ('${s.id}')"><span>${esc(s.nome)}</span><b>${R(s.preco)}</b></button>`).join('')}</div>` : vazio('Nenhum serviço cadastrado.')}
      </div>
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
    ${CART.itens.length ? CART.itens.map((i, k) => `<div class="citem"><div class="nm">${esc(i.nome)}${i.tipo === 'P' ? ' <small>peça</small>' : ''}</div><button class="del" onclick="delItem(${k})">remover</button>
      <div class="ctl"><div class="step"><button onclick="qtdItem(${k},-1)" aria-label="Menos">−</button><span>${i.qtd}</span><button onclick="qtdItem(${k},1)" aria-label="Mais">+</button></div>
      <input inputmode="decimal" value="${fmtN(i.preco)}" onchange="precoItem(${k},this.value)" aria-label="Valor unitário"><span class="st">${R(i.qtd * i.preco)}</span></div></div>`).join('')
      : '<p class="cvazio">Toque nos serviços para montar o atendimento.</p>'}
    <div class="ctot">
      <div><span>Subtotal</span><span>${R(sub)}</span></div>
      <div><span>Desconto</span><input inputmode="decimal" value="${CART.desconto ? fmtN(CART.desconto) : ''}" placeholder="0,00" onchange="CART.desconto=Math.max(0,num(this.value));refazComanda()"></div>
      <div class="big"><span>Total</span><span>${R(tot)}</span></div>
    </div>
    <div class="seg">${FORMAS.map(f => `<button class="${CART.forma === f ? 'on' : ''}" onclick="CART.forma='${f}';refazComanda()">${f}</button>`).join('')}</div>
    <textarea placeholder="Observações (ex.: pneu dianteiro esquerdo)" oninput="CART.obs=this.value">${esc(CART.obs)}</textarea>
    <button class="btn y big" onclick="finalizarAtend()">Finalizar · ${R(tot)}</button>
    ${CART.itens.length ? '<button class="btn link" onclick="limparCart()">Limpar comanda</button>' : ''}
  </div>`;
}
function refazComanda() { const c = $('#comanda'); if (c) c.innerHTML = comandaHTML(); const f = $('#fbarw'); if (f) f.innerHTML = fbarHTML(); }
function addServ(id) {
  const s = DB.catalogo.find(x => x.id === id); if (!s) return;
  const ja = CART.itens.find(i => i.tipo === 'S' && i.ref === id);
  if (ja) ja.qtd++; else CART.itens.push({ tipo: 'S', ref: id, nome: s.nome, qtd: 1, preco: s.preco, precoTab: s.preco });
  vibra(); refazComanda();
}
function addProd() {
  const id = val('c_prod'); if (!id) return toast('Escolha um produto.', 'err');
  const p = DB.produtos.find(x => x.id === id); if (!p) return;
  const ja = CART.itens.find(i => i.tipo === 'P' && i.ref === id);
  if (ja) ja.qtd++; else CART.itens.push({ tipo: 'P', ref: id, nome: p.nome, qtd: 1, preco: p.preco, precoTab: p.preco });
  $('#c_prod').value = ''; vibra(); refazComanda(); toast('Adicionado: ' + p.nome);
}
function qtdItem(k, d) { const i = CART.itens[k]; if (!i) return; i.qtd = Math.max(1, i.qtd + d); refazComanda(); }
function precoItem(k, v) { const i = CART.itens[k]; if (!i) return; i.preco = Math.max(0, num(v)); refazComanda(); }
function delItem(k) { CART.itens.splice(k, 1); refazComanda(); }
function limparCart() { confirma('Limpar a comanda atual?', () => { CART = novoCart(); rv(); }, 'Limpar', 'r'); }

/* grava o atendimento: usado pela tela e pela demonstração */
function gravarAtend(cart, u, cx) {
  const ts = agora(), sub = r2(cart.itens.reduce((s, i) => s + i.qtd * i.preco, 0)), desc = Math.min(cart.desconto || 0, sub);
  const a = {
    id: uid(), num: DB.seq.atend++, ts, uid: u.id, un: u.nome, cliente: cart.cliente.trim(), tel: cart.tel.trim(), veiculo: cart.veiculo.trim(), placa: cart.placa.trim(),
    itens: cart.itens.map(i => ({ ...i })), subtotal: sub, desconto: desc, total: r2(sub - desc), forma: cart.forma, obs: cart.obs.trim(), status: 'ok', caixaId: cx.id
  };
  a.itens.filter(i => i.tipo === 'P').forEach(i => {
    const p = DB.produtos.find(x => x.id === i.ref); if (!p) return;
    i.custo = p.custo; p.qtd -= i.qtd;
    DB.movEstoque.push({ id: uid(), ts, uid: u.id, un: u.nome, prod: p.id, pn: p.nome, tipo: 'Venda', qtd: -i.qtd, saldo: p.qtd, obs: `Atendimento #${a.num}` });
  });
  DB.atendimentos.push(a);
  if (a.total > 0) DB.movCaixa.push({ id: uid(), ts, uid: u.id, un: u.nome, caixaId: cx.id, tipo: 'E', cat: 'Atendimento', forma: a.forma, desc: `Atendimento #${a.num}${a.placa ? ' · ' + a.placa : ''}`, valor: a.total, ref: a.id });
  const alterados = a.itens.filter(i => i.precoTab !== undefined && i.precoTab !== i.preco).map(i => `${i.nome}: tabela ${R(i.precoTab)}, cobrado ${R(i.preco)}`);
  log('atendimento', 'Atendimento registrado', `#${a.num} · ${R(a.total)} · ${a.forma}${a.placa ? ' · ' + a.placa : ''}`, { atendimento: a, precosAlterados: alterados }, u);
  return a;
}
function finalizarAtend(forcar) {
  const c = caixaAberto();
  if (!c) return modal('Caixa fechado', '<p>Para finalizar um atendimento o caixa precisa estar aberto.</p>', [{ t: 'Voltar' }, { t: 'Abrir caixa agora', cls: 'y', fn: abrirCaixa }]);
  if (!CART.itens.length) return toast('Adicione pelo menos um serviço ou produto.', 'err');
  if (!forcar) {
    const falta = CART.itens.filter(i => i.tipo === 'P').filter(i => { const p = DB.produtos.find(x => x.id === i.ref); return p && p.qtd < i.qtd; });
    if (falta.length) return confirma(`Estoque insuficiente para:<br><b>${falta.map(i => esc(i.nome)).join('<br>')}</b><br><br>Finalizar mesmo assim? O saldo fica negativo até alguém registrar a entrada.`, () => finalizarAtend(true), 'Finalizar assim mesmo');
  }
  const a = gravarAtend(CART, ME, c);
  save(); CART = null; rv();
  modal(`Atendimento #${a.num} registrado`, `<p style="font-family:var(--cond);font-size:30px;font-weight:700">${R(a.total)} <span class="mu" style="font-size:17px">${a.forma}</span></p><p class="mu">Lançado no caixa${a.itens.some(i => i.tipo === 'P') ? ' e baixado do estoque' : ''}.</p>`,
    [{ t: 'WhatsApp', cls: 'g', fn: () => { whats(a.id); return false; } }, { t: 'Imprimir', fn: () => { imprimirAtend(a.id); return false; } }, { t: 'Novo atendimento', cls: 'y' }]);
}

/* ================= LISTA DE ATENDIMENTOS ================= */
function resumoItens(a) { return a.itens.map(i => (i.qtd > 1 ? i.qtd + '× ' : '') + i.nome).join(', '); }
function tabelaAtend(l) {
  return `<table class="tbl"><thead><tr><th>Nº / cliente</th><th>Data</th><th>Serviços</th>${isGer() ? '<th>Atendente</th>' : ''}<th>Pagto</th><th class="num">Total</th></tr></thead><tbody>${l.map(a => `<tr class="click ${a.status === 'cancelado' ? 'cx' : ''}" onclick="verAtend('${a.id}')">
    ${td('', `#${a.num} ${esc(a.cliente || 'Cliente balcão')}${a.placa ? ` <span class="placa">${esc(a.placa)}</span>` : ''}`, 't1')}
    ${td('Data', dt(a.ts))}${td('Itens', `<span class="mu">${esc(resumoItens(a))}</span>`)}${isGer() ? td('Atendente', esc(primeiro(a.un))) : ''}
    ${td('Pagto', a.forma)}${td('Total', (a.status === 'cancelado' ? '<span class="bd r">cancelado</span> ' : '') + `<b>${R(a.total)}</b>`, 'num')}</tr>`).join('')}</tbody></table>`;
}
VIEWS.atendimentos = () => {
  const f = F.at || (F.at = { de: isoD(Date.now() - 6 * 864e5), ate: isoD(Date.now()), u: '', q: '', st: '' });
  let l = DB.atendimentos.filter(a => a.ts >= fromIso(f.de) && a.ts <= fromIso(f.ate, true));
  if (!isGer()) l = l.filter(a => a.uid === ME.id); else if (f.u) l = l.filter(a => a.uid === f.u);
  if (f.st) l = l.filter(a => a.status === f.st);
  if (f.q) { const q = f.q.toLowerCase(); l = l.filter(a => [a.cliente, a.placa, a.tel, a.veiculo, '#' + a.num].join(' ').toLowerCase().includes(q)); }
  l = l.slice().reverse();
  const tot = sum(l.filter(a => a.status === 'ok'), 'total');
  return `<div class="filtros">
    <label class="grow">Buscar<input type="search" placeholder="cliente, placa, telefone ou nº" value="${esc(f.q)}" onchange="F.at.q=this.value;rv()"></label>
    ${filtroDatas('at')}${isGer() ? filtroPessoa('at', DB.users) : ''}
    <label>Situação<select onchange="F.at.st=this.value;rv()">${opts([['', 'Todas'], ['ok', 'Válidos'], ['cancelado', 'Cancelados']], f.st)}</select></label>
  </div>
  <div class="resumo">${l.length} atendimento(s) · ${R(tot)} em válidos</div>
  ${l.length ? tabelaAtend(l.slice(0, 300)) : vazio('Nenhum atendimento no período.')}`;
};
function verAtend(id) {
  const a = DB.atendimentos.find(x => x.id === id); if (!a) return;
  if (!isGer() && a.uid !== ME.id) return;
  const corpo = `<div class="kv"><span>Data</span><b>${dt(a.ts)}</b><span>Atendente</span><b>${esc(a.un)}</b>
    <span>Cliente</span><b>${esc(a.cliente || 'Cliente balcão')}${a.tel ? ' · ' + esc(a.tel) : ''}</b>
    <span>Veículo</span><b>${esc(a.veiculo || '—')} ${a.placa ? `<span class="placa">${esc(a.placa)}</span>` : ''}</b></div>
    <table class="tbl"><thead><tr><th>Item</th><th class="num">Qtd</th><th class="num">Unit.</th><th class="num">Total</th></tr></thead><tbody>${a.itens.map(i => `<tr>
      ${td('', esc(i.nome) + (i.tipo === 'P' ? ' <span class="bd">peça</span>' : '') + (i.precoTab !== undefined && i.precoTab !== i.preco ? ` <span class="bd y" title="Tabela: ${R(i.precoTab)}">preço alterado</span>` : ''), 't1')}
      ${td('Qtd', i.qtd, 'num')}${td('Unit.', R(i.preco), 'num')}${td('Total', R(i.qtd * i.preco), 'num')}</tr>`).join('')}</tbody></table>
    <div class="kv"><span>Subtotal</span><b>${R(a.subtotal)}</b>${a.desconto ? `<span>Desconto</span><b>− ${R(a.desconto)}</b>` : ''}<span>Total</span><b class="big">${R(a.total)}</b><span>Pagamento</span><b>${a.forma}</b></div>
    ${a.obs ? `<p class="mu">Obs.: ${esc(a.obs)}</p>` : ''}
    ${a.status === 'cancelado' ? `<div class="aviso r">Cancelado por ${esc(a.cancel.un)} em ${dt(a.cancel.ts)}: ${esc(a.cancel.motivo)}</div>` : ''}`;
  const bt = [{ t: 'WhatsApp', cls: 'g', fn: () => { whats(a.id); return false; } }, { t: 'Imprimir', fn: () => { imprimirAtend(a.id); return false; } }, { t: 'Fechar' }];
  if (isGer() && a.status === 'ok') bt.unshift({ t: 'Cancelar atendimento', cls: 'r', fn: () => cancelarAtend(a.id) });
  modal(`Atendimento #${a.num}`, corpo, bt);
}
function cancelarAtend(id) {
  if (!isGer()) return;
  const a = DB.atendimentos.find(x => x.id === id); if (!a || a.status !== 'ok') return;
  const c = caixaAberto();
  if (a.total > 0 && !c) { toast('Abra o caixa para registrar a devolução do valor.', 'err'); return; }
  modal(`Cancelar #${a.num}`, `<p>As peças voltam para o estoque${a.total > 0 ? ` e entra uma saída de <b>${R(a.total)}</b> (${a.forma}) no caixa aberto, como estorno` : ''}.</p><label>Motivo<textarea id="m_mot"></textarea></label>`,
    [{ t: 'Voltar' }, {
      t: 'Cancelar atendimento', cls: 'r', fn: () => {
        const mot = val('m_mot'); if (mot.length < 3) { toast('Informe o motivo.', 'err'); return false; }
        const ts = agora();
        a.status = 'cancelado'; a.cancel = { ts, uid: ME.id, un: ME.nome, motivo: mot };
        a.itens.filter(i => i.tipo === 'P').forEach(i => {
          const p = DB.produtos.find(x => x.id === i.ref); if (!p) return;
          p.qtd += i.qtd;
          DB.movEstoque.push({ id: uid(), ts, uid: ME.id, un: ME.nome, prod: p.id, pn: p.nome, tipo: 'Estorno', qtd: i.qtd, saldo: p.qtd, obs: `Cancelamento do atendimento #${a.num}` });
        });
        if (a.total > 0) DB.movCaixa.push({ id: uid(), ts, uid: ME.id, un: ME.nome, caixaId: c.id, tipo: 'S', cat: 'Estorno', forma: a.forma, desc: `Estorno do atendimento #${a.num}`, valor: a.total, ref: a.id });
        log('atendimento', 'Atendimento cancelado', `#${a.num} · ${R(a.total)} · ${mot}`, { atendimento: a.id, motivo: mot });
        save(); rv(); toast('Atendimento cancelado.');
      }
    }]);
}
function textoComprovante(a) {
  const L = [`*${DB.config.loja}*`, `Atendimento nº ${a.num} · ${dt(a.ts)}`];
  if (a.placa || a.veiculo) L.push(`Veículo: ${[a.veiculo, a.placa].filter(Boolean).join(' · ')}`);
  L.push('');
  a.itens.forEach(i => L.push(`${i.qtd}× ${i.nome} — ${R(i.qtd * i.preco)}`));
  if (a.desconto) L.push(`Desconto: −${R(a.desconto)}`);
  L.push(`*Total: ${R(a.total)}* (${a.forma})`);
  if (a.status !== 'ok') L.push('*ATENDIMENTO CANCELADO*');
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
    <div class="rc-r big"><span>TOTAL</span><span>${R(a.total)}</span></div><div>Pagamento: ${a.forma}</div><div>Atendente: ${esc(primeiro(a.un))}</div>
    ${a.status !== 'ok' ? '<div><b>*** CANCELADO ***</b></div>' : ''}<div class="rc-l"></div><div class="rc-f">${esc(cfg.rodape)}<br>Não é documento fiscal.</div></div>`;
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
  if (caixaAberto()) { toast('O caixa já está aberto.'); return; }
  modal('Abrir caixa', `<p class="mu">Conte o dinheiro que está na gaveta para começar o dia.</p><label>Troco inicial (R$)<input id="m_troco" inputmode="decimal" placeholder="0,00"></label>`,
    [{ t: 'Cancelar' }, { t: 'Abrir caixa', cls: 'y', fn: () => { gravarAbertura(ME, Math.max(0, num(val('m_troco')))); save(); toast('Caixa aberto. Bom trabalho!'); render(); } }]);
}
function gravarMovCx(u, c, tipo, cat, forma, desc, valor) {
  const m = { id: uid(), ts: agora(), uid: u.id, un: u.nome, caixaId: c.id, tipo, cat, forma, desc, valor };
  DB.movCaixa.push(m);
  log('caixa', tipo === 'E' ? 'Entrada no caixa' : 'Saída do caixa', `${cat} · ${desc} · ${R(valor)} (${forma})`, { mov: m }, u);
  return m;
}
function lancarCaixa(tipo) {
  const c = caixaAberto(); if (!c) return toast('Abra o caixa primeiro.', 'err');
  modal(tipo === 'E' ? 'Entrada no caixa' : 'Saída do caixa', `<div class="row"><label>Categoria<select id="m_cat">${opts(tipo === 'E' ? CAT_ENT : CAT_SAI)}</select></label><label>Forma<select id="m_forma">${opts(FORMAS)}</select></label></div>
    <label>Descrição<input id="m_desc" placeholder="${tipo === 'E' ? 'Ex.: venda de bico avulso' : 'Ex.: almoço, compra de cola'}"></label><label>Valor (R$)<input id="m_val" inputmode="decimal" placeholder="0,00"></label>`,
    [{ t: 'Cancelar' }, {
      t: 'Lançar', cls: 'y', fn: () => {
        const v = num(val('m_val')), d = val('m_desc');
        if (v <= 0) { toast('Informe um valor.', 'err'); return false; }
        if (!d) { toast('Descreva o lançamento.', 'err'); return false; }
        gravarMovCx(ME, c, tipo, val('m_cat'), val('m_forma'), d, v); save(); rv(); toast('Lançamento registrado.');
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
  const c = caixaAberto(); if (!c) return;
  const r = resumoCaixa(c);
  modal('Fechar caixa', `<p>Conte o <b>dinheiro em espécie</b> da gaveta (com o troco) e digite o total.</p>
    ${isGer() ? `<p class="mu">O sistema espera <b>${R(r.esperado)}</b>.</p>` : '<p class="mu">A conferência vai para a gerência.</p>'}
    <label>Dinheiro contado (R$)<input id="m_cont" inputmode="decimal" placeholder="0,00"></label><label>Observação<textarea id="m_obs"></textarea></label>`,
    [{ t: 'Voltar' }, {
      t: 'Fechar caixa', cls: 'r', fn: () => {
        const raw = val('m_cont'); if (raw === '') { toast('Informe o valor contado.', 'err'); return false; }
        gravarFechamento(ME, c, num(raw), val('m_obs')); save(); render();
        if (isGer()) modal('Caixa fechado', resumoFechamento(c)); else toast('Caixa fechado. Conferência registrada.');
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
  const c = caixaAberto(); let h = '';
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
  modal('Caixa de ' + new Date(c.ts).toLocaleDateString('pt-BR'), resumoFechamento(c) + '<h3 style="margin-top:6px">Lançamentos</h3>' + tabelaMovCx(DB.movCaixa.filter(m => m.caixaId === c.id).slice().reverse(), false));
}

/* ================= ESTOQUE ================= */
VIEWS.estoque = () => {
  const f = F.es || (F.es = { tab: 'p', q: '', cat: '', baixo: false, inat: false, de: isoD(Date.now() - 29 * 864e5), ate: isoD(Date.now()), tipo: '', mq: '' });
  const tabs = `<div class="tabs"><button class="${f.tab === 'p' ? 'on' : ''}" onclick="F.es.tab='p';rv()">Produtos</button><button class="${f.tab === 'm' ? 'on' : ''}" onclick="F.es.tab='m';rv()">Movimentações</button></div>`;
  if (f.tab === 'm') return tabs + movsEstoque(f);
  let l = DB.produtos.filter(p => f.inat ? !p.ativo : p.ativo);
  if (f.cat) l = l.filter(p => p.cat === f.cat);
  if (f.baixo) l = l.filter(p => p.qtd <= p.min);
  if (f.q) { const q = f.q.toLowerCase(); l = l.filter(p => (p.nome + ' ' + p.cat + ' ' + (p.cod || '')).toLowerCase().includes(q)); }
  l.sort(byNome);
  const at = DB.produtos.filter(p => p.ativo);
  const vc = at.reduce((s, p) => s + Math.max(0, p.qtd) * p.custo, 0), vv = at.reduce((s, p) => s + Math.max(0, p.qtd) * p.preco, 0);
  return tabs + `<div class="filtros">
    <label class="grow">Buscar<input type="search" value="${esc(f.q)}" placeholder="nome, medida, categoria" onchange="F.es.q=this.value;rv()"></label>
    <label>Categoria<select onchange="F.es.cat=this.value;rv()"><option value="">Todas</option>${opts(CATEGORIAS, f.cat)}</select></label>
    <label class="chk"><input type="checkbox" ${f.baixo ? 'checked' : ''} onchange="F.es.baixo=this.checked;rv()"> Só estoque baixo</label>
    ${isGer() ? `<label class="chk"><input type="checkbox" ${f.inat ? 'checked' : ''} onchange="F.es.inat=this.checked;rv()"> Inativos</label><button class="btn y" onclick="formProd()">Novo produto</button>` : ''}
  </div>
  ${isGer() ? `<div class="resumo">${at.length} produtos · em estoque: ${R(vc)} a custo, ${R(vv)} a preço de venda</div>` : ''}
  ${l.length ? `<table class="tbl"><thead><tr><th>Produto</th><th>Categoria</th><th class="num">Qtd</th><th class="num">Mín.</th>${isGer() ? '<th class="num">Custo</th>' : ''}<th class="num">Preço</th><th></th></tr></thead><tbody>${l.map(p => `<tr>
    ${td('', `${esc(p.nome)}${p.cod ? ` <span class="mu small">${esc(p.cod)}</span>` : ''}`, 't1')}${td('Categoria', `<span class="mu">${esc(p.cat)}</span>`)}
    ${td('Quantidade', `<span class="qt ${p.qtd <= p.min ? 'low' : ''}">${p.qtd} ${esc(p.un)}</span>`, 'num')}${td('Mínimo', p.min, 'num')}
    ${isGer() ? td('Custo', R(p.custo), 'num') : ''}${td('Preço', R(p.preco), 'num')}
    ${td('', `<button class="btn sm" onclick="movEst('${p.id}','E')">+ Entrada</button><button class="btn sm" onclick="movEst('${p.id}','S')">− Saída</button>${isGer() ? `<button class="btn sm" onclick="movEst('${p.id}','A')">Ajuste</button><button class="btn sm" onclick="formProd('${p.id}')">Editar</button>` : ''}`, 'acoes')}</tr>`).join('')}</tbody></table>`
      : vazio(DB.produtos.length ? 'Nenhum produto encontrado.' : 'Nenhum produto cadastrado ainda.')}`;
};
function movsEstoque(f) {
  let l = DB.movEstoque.filter(m => m.ts >= fromIso(f.de) && m.ts <= fromIso(f.ate, true));
  if (f.tipo) l = l.filter(m => m.tipo === f.tipo);
  if (f.mq) { const q = f.mq.toLowerCase(); l = l.filter(m => (m.pn + ' ' + m.obs + ' ' + m.un).toLowerCase().includes(q)); }
  l = l.slice().reverse();
  return `<div class="filtros"><label class="grow">Buscar<input type="search" value="${esc(f.mq)}" placeholder="produto, pessoa, observação" onchange="F.es.mq=this.value;rv()"></label>${filtroDatas('es')}
    <label>Tipo<select onchange="F.es.tipo=this.value;rv()"><option value="">Todos</option>${opts(['Entrada', 'Saída', 'Venda', 'Ajuste', 'Estorno'], f.tipo)}</select></label></div>
    <div class="resumo">${l.length} movimentação(ões)</div>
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
      save(); rv(); toast('Estoque atualizado.');
    }
  }]);
}
function formProd(id) {
  if (!isGer()) return;
  const p = id ? DB.produtos.find(x => x.id === id) : null;
  const corpo = `<label>Nome<input id="m_nome" value="${esc(p ? p.nome : '')}" placeholder="Ex.: Pneu 175/70 R13"></label>
    <div class="row"><label>Categoria<select id="m_cat">${opts(CATEGORIAS, p ? p.cat : '')}</select></label><label>Medida / código<input id="m_cod" value="${esc(p ? p.cod : '')}"></label></div>
    <div class="row"><label>Unidade<select id="m_un">${opts(UNIDADES, p ? p.un : 'un')}</select></label>${p ? '' : '<label>Qtd inicial<input id="m_q" type="number" inputmode="numeric" min="0" step="1" value="0"></label>'}<label>Estoque mínimo<input id="m_min" type="number" inputmode="numeric" min="0" step="1" value="${p ? p.min : 2}"></label></div>
    <div class="row"><label>Custo (R$)<input id="m_custo" inputmode="decimal" value="${p ? fmtN(p.custo) : ''}"></label><label>Preço de venda (R$)<input id="m_preco" inputmode="decimal" value="${p ? fmtN(p.preco) : ''}"></label></div>
    ${p ? '<p class="mu small">A quantidade muda só por Entrada, Saída ou Ajuste, para tudo ficar no histórico.</p>' : ''}`;
  const bts = [{ t: 'Cancelar' }, {
    t: 'Salvar', cls: 'y', fn: () => {
      const d = { nome: val('m_nome'), cat: val('m_cat'), cod: val('m_cod'), un: val('m_un'), min: Math.max(0, parseInt(val('m_min'), 10) || 0), custo: num(val('m_custo')), preco: num(val('m_preco')) };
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
      save(); rv(); toast('Produto salvo.');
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
  let l = DB.log.filter(e => e.ts >= fromIso(f.de) && e.ts <= fromIso(f.ate, true) && !MOD_DONO.includes(e.modulo));
  let pessoas = DB.users;
  if (!isGer()) l = l.filter(e => e.uid === ME.id);
  else {
    if (!isAdm()) { l = l.filter(e => { const u = userById(e.uid); return !u || u.role !== 'adm'; }); pessoas = DB.users.filter(u => u.role !== 'adm'); }
    if (f.u) l = l.filter(e => e.uid === f.u);
  }
  if (f.mod) l = l.filter(e => e.modulo === f.mod);
  if (f.q) { const q = f.q.toLowerCase(); l = l.filter(e => (e.acao + ' ' + e.detalhe + ' ' + e.un).toLowerCase().includes(q)); }
  l = l.slice().reverse();
  return `<div class="filtros"><label class="grow">Buscar<input type="search" value="${esc(f.q)}" onchange="F.hi.q=this.value;rv()" placeholder="placa, produto, valor…"></label>${filtroDatas('hi')}${isGer() ? filtroPessoa('hi', pessoas) : ''}
    <label>Área<select onchange="F.hi.mod=this.value;rv()"><option value="">Todas</option>${opts(['atendimento', 'caixa', 'estoque', 'cadastro'].map(m => [m, MOD_NOME[m]]), f.mod)}</select></label></div>
    <div class="resumo">${l.length} registro(s)${l.length > 500 ? ' · mostrando os 500 mais recentes' : ''} · guardado por ${DB.config.retencaoDias} dias</div>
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
  const at = DB.atendimentos.filter(a => a.ts >= ini && a.ts <= fim), ok = at.filter(a => a.status === 'ok'), canc = at.filter(a => a.status !== 'ok');
  const fat = sum(ok, 'total');
  const serv = {}, prod = {}; let vendaP = 0, custoP = 0;
  ok.forEach(a => a.itens.forEach(i => {
    const t = i.tipo === 'S' ? serv : prod; t[i.nome] = t[i.nome] || { q: 0, v: 0 }; t[i.nome].q += i.qtd; t[i.nome].v += i.qtd * i.preco;
    if (i.tipo === 'P') { vendaP += i.qtd * i.preco; custoP += i.qtd * (i.custo || 0); }
  }));
  const func = {}; ok.forEach(a => { func[a.un] = func[a.un] || { n: 0, v: 0 }; func[a.un].n++; func[a.un].v += a.total; });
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
  const per = [['hoje', 'Hoje'], ['ontem', 'Ontem'], ['7', '7 dias'], ['30', '30 dias'], ['mes', 'Este mês'], ['mesant', 'Mês passado'], ['pers', 'Escolher datas']];
  return `<div class="filtros"><div class="seg2">${per.map(([k, t]) => `<button class="${f.p === k ? 'on' : ''}" onclick="F.re.p='${k}';rv()">${t}</button>`).join('')}</div>
    ${f.p === 'pers' ? filtroDatas('re') : ''}<button class="btn" onclick="exportAtend()">Exportar planilha (CSV)</button></div>
  <div class="stats">
    <div class="stat y"><span>Faturamento</span><b>${R(fat)}</b><small>${ok.length} atendimento(s)</small></div>
    <div class="stat"><span>Ticket médio</span><b>${R(ok.length ? fat / ok.length : 0)}</b></div>
    <div class="stat"><span>Descontos dados</span><b>${R(sum(ok, 'desconto'))}</b></div>
    <div class="stat"><span>Margem em peças</span><b>${R(vendaP - custoP)}</b><small>venda ${R(vendaP)}</small></div>
    <div class="stat warn"><span>Cancelados</span><b>${canc.length}</b><small>${R(sum(canc, 'total'))}</small></div>
  </div>
  ${colunas}
  <div class="grid2">
    <div class="card"><h3>Por forma de pagamento</h3>${barras(FORMAS.map(fm => [fm, sum(ok.filter(a => a.forma === fm), 'total')]), R)}</div>
    <div class="card"><h3>Por funcionário</h3>${tab(func, 'Funcionário')}</div>
    <div class="card"><h3>Serviços mais feitos</h3>${tab(serv, 'Serviço')}</div>
    <div class="card"><h3>Peças vendidas</h3>${tab(prod, 'Produto')}</div>
  </div>
  <div class="card"><h3>Saídas do caixa</h3>${barras(Object.entries(sai), R)}</div>`;
};
function exportAtend() {
  const [ini, fim] = periodo(F.re);
  const l = DB.atendimentos.filter(a => a.ts >= ini && a.ts <= fim);
  csv(`atendimentos-${isoD(ini)}-a-${isoD(fim)}.csv`, [['Nº', 'Data', 'Atendente', 'Cliente', 'Telefone', 'Veículo', 'Placa', 'Itens', 'Subtotal', 'Desconto', 'Total', 'Pagamento', 'Situação']]
    .concat(l.map(a => [a.num, dts(a.ts), a.un, a.cliente, a.tel, a.veiculo, a.placa, resumoItens(a), fmtN(a.subtotal), fmtN(a.desconto), fmtN(a.total), a.forma, a.status])));
  log('sistema', 'Relatório exportado', `${l.length} atendimentos (${isoD(ini)} a ${isoD(fim)})`); save();
}

/* ================= EQUIPE E SERVIÇOS ================= */
const podeGerir = u => isAdm() || (ME.role === 'ger' && u.role === 'func');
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
      ${td('', esc(s.nome), 't1')}${td('Preço', R(s.preco), 'num')}${td('Situação', s.ativo ? '<span class="bd g">ativo</span>' : '<span class="bd">inativo</span>')}
      ${td('', `<button class="btn sm" onclick="formServ('${s.id}')">Editar</button><button class="btn sm" onclick="toggleServ('${s.id}')">${s.ativo ? 'Desativar' : 'Ativar'}</button>`, 'acoes')}</tr>`).join('')}</tbody></table>`;
  }
  const l = DB.users.filter(u => isAdm() || u.role !== 'adm').sort((a, b) => (b.ativo - a.ativo) || byNome(a, b));
  return tabs + `<div class="barra"><span class="mu">${l.filter(u => u.ativo).length} pessoa(s) ativa(s)</span><button class="btn y" onclick="formUser()">Novo funcionário</button></div>
    <table class="tbl"><thead><tr><th>Nome</th><th>Função</th><th>Situação</th><th>Último acesso</th><th></th></tr></thead><tbody>${l.map(u => `<tr class="${u.ativo ? '' : 'cx'}">
      ${td('', esc(u.nome) + (u.id === ME.id ? ' <span class="bd y">você</span>' : ''), 't1')}${td('Função', FUNCOES[u.role])}
      ${td('Situação', u.ativo ? '<span class="bd g">ativo</span>' : '<span class="bd r">desativado</span>')}${td('Último acesso', u.ultimoAcesso ? dt(u.ultimoAcesso) : '<span class="mu">nunca</span>')}
      ${td('', podeGerir(u) ? `<button class="btn sm" onclick="formUser('${u.id}')">Editar</button><button class="btn sm" onclick="novoCodigo('${u.id}')">Novo código</button>${u.id !== ME.id ? `<button class="btn sm ${u.ativo ? 'r' : ''}" onclick="toggleUser('${u.id}')">${u.ativo ? 'Desativar' : 'Reativar'}</button>` : ''}` : '', 'acoes')}</tr>`).join('')}</tbody></table>
    <p class="mu small" style="margin-top:12px">O código de acesso é guardado embaralhado: nem a gerência nem o dono conseguem ver. Se alguém esquecer, gere um novo.</p>`;
};
function formUser(id) {
  if (!isGer()) return;
  const u = id ? userById(id) : null;
  if (u && !podeGerir(u)) return toast('Você não pode alterar este usuário.', 'err');
  const roles = (isAdm() ? ['func', 'ger', 'adm'] : ['func']).map(r => [r, FUNCOES[r]]);
  const proprio = u && u.id === ME.id;
  modal(u ? 'Editar pessoa' : 'Novo funcionário', `<label>Nome completo<input id="m_nome" value="${esc(u ? u.nome : '')}" autocomplete="off"></label>
    <label>Função<select id="m_role" ${proprio ? 'disabled' : ''}>${opts(roles, u ? u.role : 'func')}</select></label>
    ${u ? '' : `<div class="row"><label>Código (6 primeiros nºs do CPF)<input id="m_c1" type="password" inputmode="numeric" pattern="[0-9]*" maxlength="6" autocomplete="off"></label><label>Repita<input id="m_c2" type="password" inputmode="numeric" pattern="[0-9]*" maxlength="6" autocomplete="off"></label></div>`}`,
    [{ t: 'Cancelar' }, {
      t: 'Salvar', cls: 'y', fn: () => {
        const nome = val('m_nome'), role = proprio ? u.role : val('m_role');
        if (nome.length < 2) { toast('Informe o nome.', 'err'); return false; }
        if (u) {
          if (u.role === 'adm' && role !== 'adm' && !outroDonoAtivo(u)) { toast('Precisa existir pelo menos um dono ativo.', 'err'); return false; }
          const antes = { nome: u.nome, role: u.role }; u.nome = nome; u.role = role;
          log('cadastro', 'Pessoa alterada', `${nome} · ${FUNCOES[role]}`, { id: u.id, antes, depois: { nome, role } });
        } else {
          const erro = validaCodigo(val('m_c1'), val('m_c2')); if (erro) { toast(erro, 'err'); return false; }
          const n = novoUser(nome, role, val('m_c1')); DB.users.push(n);
          log('cadastro', 'Pessoa cadastrada', `${nome} · ${FUNCOES[role]}`, { id: n.id, nome, role });
        }
        save(); rv(); toast('Salvo.');
      }
    }]);
}
function novoCodigo(id) {
  const u = userById(id); if (!u || !podeGerir(u)) return;
  modal('Novo código · ' + esc(primeiro(u.nome)), `<div class="row"><label>Novo código<input id="m_c1" type="password" inputmode="numeric" pattern="[0-9]*" maxlength="6"></label><label>Repita<input id="m_c2" type="password" inputmode="numeric" pattern="[0-9]*" maxlength="6"></label></div>`,
    [{ t: 'Cancelar' }, {
      t: 'Salvar código', cls: 'y', fn: () => {
        const erro = validaCodigo(val('m_c1'), val('m_c2'), u.id); if (erro) { toast(erro, 'err'); return false; }
        u.salt = uid(); u.hash = hashCodigo(val('m_c1'), u.salt);
        log('cadastro', 'Código redefinido', u.nome, { id: u.id }); save(); toast('Código atualizado.');
      }
    }]);
}
function toggleUser(id) {
  const u = userById(id); if (!u || !podeGerir(u) || u.id === ME.id) return;
  if (u.ativo && u.role === 'adm' && !outroDonoAtivo(u)) return toast('Precisa existir pelo menos um dono ativo.', 'err');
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

/* ================= AUDITORIA (só o dono) ================= */
VIEWS.auditoria = () => {
  const f = F.au || (F.au = { de: isoD(Date.now() - 6 * 864e5), ate: isoD(Date.now()), u: '', mod: '', q: '' });
  let l = DB.log.filter(e => e.ts >= fromIso(f.de) && e.ts <= fromIso(f.ate, true));
  if (f.u === '?') l = l.filter(e => !e.uid); else if (f.u) l = l.filter(e => e.uid === f.u);
  if (f.mod) l = l.filter(e => e.modulo === f.mod);
  if (f.q) { const q = f.q.toLowerCase(); l = l.filter(e => (e.acao + ' ' + e.detalhe + ' ' + e.un + ' ' + JSON.stringify(e.dados || '')).toLowerCase().includes(q)); }
  l = l.slice().reverse(); AUD = l;
  const n = a => l.filter(e => a.includes(e.acao)).length;
  return `<div class="filtros"><label class="grow">Buscar em tudo<input type="search" value="${esc(f.q)}" onchange="F.au.q=this.value;rv()" placeholder="inclusive nos dados de cada registro"></label>${filtroDatas('au')}${filtroPessoa('au', DB.users, true)}
    <label>Área<select onchange="F.au.mod=this.value;rv()"><option value="">Todas</option>${opts(Object.entries(MOD_NOME), f.mod)}</select></label></div>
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
  modal(esc(e.acao), `<div class="kv"><span>Quando</span><b>${dts(e.ts)}</b><span>Quem</span><b>${esc(e.un)}</b><span>Área</span><b>${MOD_NOME[e.modulo] || e.modulo}</b><span>Detalhe</span><b>${esc(e.detalhe)}</b><span>Selo</span><b class="aud-tag">${e.h}</b></div>${e.dados ? `<pre>${esc(JSON.stringify(e.dados, null, 2))}</pre>` : '<p class="mu">Sem dados extras.</p>'}`);
}
function verificarLog() {
  const ruins = [];
  DB.log.forEach((e, i) => { if (logHash(e) !== e.h || (i > 0 && e.p !== DB.log[i - 1].h)) ruins.push(e); });
  log('sistema', 'Integridade verificada', ruins.length ? `${ruins.length} registro(s) com problema` : `${DB.log.length} registros íntegros`); save();
  if (!ruins.length) modal('Log íntegro', `<p>Os <b>${DB.log.length - 1}</b> registros conferem: nenhum foi alterado ou apagado fora da limpeza automática.</p>`);
  else modal('Atenção', `<div class="aviso r">${ruins.length} registro(s) foram alterados por fora do sistema.</div>${ruins.slice(0, 20).map(e => `<p>${dts(e.ts)} · ${esc(e.un)} · ${esc(e.acao)}</p>`).join('')}`);
  rv();
}
function exportLog() {
  csv(`auditoria-${isoD(Date.now())}.csv`, [['Data/hora', 'Pessoa', 'Área', 'Ação', 'Detalhe', 'Dados', 'Selo']].concat(AUD.map(e => [dts(e.ts), e.un, MOD_NOME[e.modulo] || e.modulo, e.acao, e.detalhe, e.dados ? JSON.stringify(e.dados) : '', e.h])));
  log('sistema', 'Auditoria exportada', `${AUD.length} registros`); save();
}

/* ================= SISTEMA (só o dono) ================= */
VIEWS.sistema = () => {
  const c = DB.config, tam = new Blob([localStorage.getItem(KEY) || '']).size / 1024;
  return `${DB.demo ? `<div class="card destaque"><h3>Modo demonstração</h3><p class="mu" style="margin-bottom:12px">Os dados são fictícios. Quando quiser usar de verdade, apague tudo e cadastre o dono.</p><button class="btn r w100" onclick="zerarTudo()">Apagar a demonstração e começar do zero</button></div>` : ''}
  <div class="grid2">
  <div class="card"><h3>Configurações</h3>
    <div class="row"><label>Guardar histórico por (dias)<input id="cf_ret" type="number" inputmode="numeric" min="30" max="3650" value="${c.retencaoDias}"></label><label>Sessão dura (horas)<input id="cf_ses" type="number" inputmode="decimal" min="0.5" max="12" step="0.5" value="${c.sessaoHoras}"></label></div>
    <label>Nome no comprovante<input id="cf_loja" value="${esc(c.loja)}"></label>
    <label>Endereço / telefone no comprovante<input id="cf_end" value="${esc(c.endereco)}"></label>
    <label>Mensagem no rodapé<input id="cf_rod" value="${esc(c.rodape)}"></label>
    <button class="btn y w100" onclick="salvarConfig()">Salvar configurações</button></div>
  <div class="card"><h3>Backup</h3>
    <p class="mu" style="margin-bottom:12px">Os dados ficam guardados neste aparelho. Baixe um backup toda semana e guarde num lugar seguro (pasta da nuvem da empresa, por exemplo). ${c.ultimoBackup ? `Último: ${dt(c.ultimoBackup)}.` : 'Nenhum backup feito ainda.'}</p>
    <button class="btn y w100" onclick="backup()">Baixar backup agora</button>
    <label class="btn w100" style="margin-top:10px;text-transform:none;letter-spacing:0;font-size:15px;color:var(--tx)">Restaurar um backup<input type="file" accept=".json,application/json" onchange="restaurar(this)" hidden></label>
    <p class="mu small">Armazenamento usado: ${tam.toFixed(0)} KB de cerca de 5.000 KB · ${DB.log.length} registros no log · ${DB.atendimentos.length} atendimentos.</p></div>
  </div>`;
};
function salvarConfig() {
  const ret = parseInt(val('cf_ret'), 10), ses = parseFloat(val('cf_ses').replace(',', '.'));
  if (!(ret >= 30 && ret <= 3650)) return toast('O histórico precisa ficar entre 30 e 3650 dias.', 'err');
  if (!(ses >= 0.5 && ses <= 12)) return toast('A sessão precisa ficar entre 0,5 e 12 horas.', 'err');
  const aplicar = () => {
    const antes = { ...DB.config };
    Object.assign(DB.config, { retencaoDias: ret, sessaoHoras: ses, loja: val('cf_loja') || 'Paulinho Borracharia', endereco: val('cf_end'), rodape: val('cf_rod') });
    log('sistema', 'Configuração alterada', 'Parâmetros do sistema atualizados', { antes, depois: DB.config });
    save(); limpeza(); toast('Configurações salvas.'); rv();
  };
  if (ret < DB.config.retencaoDias) confirma(`Registros com mais de <b>${ret} dias</b> serão apagados agora. Continuar?`, aplicar, 'Continuar', 'r');
  else aplicar();
}
function backup() {
  if (!isAdm()) return;
  DB.config.ultimoBackup = Date.now();
  log('sistema', 'Backup baixado', 'Cópia completa dos dados');
  save();
  baixar(`paulinho-borracharia-backup-${isoD(Date.now())}.json`, JSON.stringify(DB), 'application/json');
  rv();
}
function restaurar(input) {
  const arq = input.files[0]; input.value = ''; if (!arq) return;
  const rd = new FileReader();
  rd.onload = () => {
    let novo; try { novo = JSON.parse(rd.result); } catch (e) { return toast('Arquivo inválido.', 'err'); }
    if (!novo || !Array.isArray(novo.users) || !Array.isArray(novo.log) || !novo.config) return toast('Esse arquivo não é um backup do sistema.', 'err');
    confirma(`Restaurar <b>${esc(arq.name)}</b>?<br>Os dados atuais deste aparelho serão trocados pelos do arquivo. Antes disso, uma cópia dos atuais será baixada.`, () => {
      baixar(`antes-de-restaurar-${isoD(Date.now())}.json`, JSON.stringify(DB), 'application/json');
      const eu = { id: ME.id, nome: ME.nome };
      DB = novo; normaliza();
      log('sistema', 'Backup restaurado', `Arquivo ${arq.name}`, null, eu);
      save();
      ME = DB.users.find(u => u.id === eu.id && u.ativo) || null;
      if (!ME) { localStorage.removeItem(SKEY); telaLogin('Backup restaurado. Entre com seu código.'); }
      else { toast('Backup restaurado.'); render(); }
    }, 'Restaurar', 'r');
  };
  rd.readAsText(arq);
}
function zerarTudo() {
  confirma('Apagar <b>todos</b> os dados deste aparelho e começar do zero?', () => {
    localStorage.removeItem(KEY); localStorage.removeItem(SKEY); localStorage.removeItem(LKEY);
    DB = novoDB(); ME = null; telaSetup();
  }, 'Apagar tudo', 'r');
}

/* ================= DEMONSTRAÇÃO ================= */
function carregarDemo() {
  DB = novoDB(); DB.demo = true;
  const rnd = n => Math.floor(Math.random() * n), pick = a => a[rnd(a.length)];
  const hoje = dia0(), H = 36e5, MIN = 6e4;
  FAKE_TS = hoje - 15 * 864e5 + 7 * H;
  const mk = (nome, role, cod) => { const u = novoUser(nome, role, cod); u.criadoPor = 'Demonstração'; DB.users.push(u); return u; };
  const dono = mk('Paulinho Souza', 'adm', '111111'), ger = mk('Rita Andrade', 'ger', '222222'), joca = mk('Joca Lima', 'func', '333333'), biel = mk('Biel Santos', 'func', '444444');
  log('sistema', 'Sistema iniciado', 'Demonstração com dados fictícios', null, dono);
  const P = (nome, cat, cod, qtd, min, custo, preco) => { const p = { id: uid(), nome, cat, cod, un: 'un', qtd, min, custo, preco, ativo: true, criadoEm: agora() }; DB.produtos.push(p); DB.movEstoque.push({ id: uid(), ts: agora(), uid: ger.id, un: ger.nome, prod: p.id, pn: nome, tipo: 'Entrada', qtd, saldo: qtd, obs: 'Estoque inicial' }); log('estoque', 'Produto cadastrado', `${nome} · ${qtd} un`, null, ger); return p; };
  const prods = [
    P('Pneu 175/70 R13', 'Pneu novo', 'Aro 13', 12, 4, 210, 289), P('Pneu 185/65 R15', 'Pneu novo', 'Aro 15', 9, 4, 290, 389),
    P('Pneu remold 175/70 R14', 'Pneu usado / remold', 'Aro 14', 6, 2, 120, 179), P('Pneu moto 90/90-18', 'Pneu novo', 'Traseiro', 5, 2, 150, 219),
    P('Câmara de ar 90/90-18', 'Câmara de ar', 'Moto', 8, 3, 28, 55), P('Câmara de ar aro 26', 'Câmara de ar', 'Bicicleta', 10, 4, 14, 30),
    P('Válvula TR13', 'Válvula / bico', '', 40, 15, 2.5, 10), P('Bico de moto', 'Válvula / bico', '', 15, 6, 3, 12),
    P('Chumbo adesivo 5 g', 'Chumbo de balanceamento', 'cartela', 14, 10, 6, 12), P('Manchão R-12', 'Remendo / manchão', '', 9, 6, 4.5, 15)
  ];
  const S = nome => DB.catalogo.find(s => s.nome.startsWith(nome));
  const clientes = ['Carlos', 'Fernanda', 'Seu Jorge', 'Ana Paula', 'Marcos', 'Dona Cida', 'Rafael', 'Juliana', 'Tião', 'Patrícia', 'Edu', 'Luana', ''];
  const veic = [['Gol', 'GHT2B19'], ['Onix', 'RKD4F22'], ['CG 160', 'QPL7A31'], ['Strada', 'FJU9C08'], ['HB20', 'PXA1E55'], ['Biz 125', 'MNO3D47'], ['Uno', 'HDS6G12'], ['Saveiro', 'EUT8H90'], ['Bicicleta', '']];
  const combos = [
    () => [[S('Conserto'), 1]], () => [[S('Conserto'), 1]], () => [[S('Conserto'), 2]], () => [[S('Balanceamento'), 4]],
    () => [[S('Montagem'), 2], [S('Balanceamento'), 2], [prods[0], 2], [prods[6], 2]], () => [[S('Troca de câmara'), 1], [prods[4], 1]],
    () => [[S('Troca de câmara'), 1], [prods[5], 1]], () => [[S('Rodízio'), 1]], () => [[S('Vulcanização'), 1]], () => [[S('Troca de válvula'), 1], [prods[6], 1]],
    () => [[S('Montagem'), 1], [prods[3], 1], [prods[7], 1]], () => [[S('Socorro'), 1], [S('Conserto'), 1]], () => [[S('Calibragem'), 1]]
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
      const fecha = pick([joca, biel, ger]);
      gravarFechamento(fecha, cx, r2(resumoCaixa(cx).esperado + pick([0, 0, 0, 0, -5, 2, -10, 0.5])), '');
      log('acesso', 'Logout', 'Saiu do sistema', null, fecha);
    }
  }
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
  if (e.key === KEY) {
    load();
    if (ME) {
      ME = DB.users.find(u => u.id === ME.id && u.ativo) || null;
      if (!ME) return telaLogin('Seu acesso foi alterado. Entre de novo.');
      if (!$('#modal .bk') && VIEW !== 'atender') rv();
    }
  } else if (e.key === SKEY && ME && !sessaoValida()) telaLogin();
});
setInterval(tick, 30000);

(function boot() {
  load();
  limpeza();
  if (!DB.users.length) return telaSetup();
  const s = sessaoAtual(), u = s && DB.users.find(x => x.id === s.uid && x.ativo);
  if (u) { ME = u; render(); } else telaLogin();
})();
