'use strict';
/* =============================================================
   LoVet — agenda das veterinárias, pacientes, pacotes e caixa
   Dois perfis:
   - Administração (recepção): vê e agenda para todas, cadastra a
     equipe, os atendimentos e os pacotes, e cuida do caixa;
   - Veterinária: vê e organiza só a própria agenda (o caixa pode
     ser liberado em Ajustes > Clínica).
   Os dados ficam no navegador (localStorage). A base compartilhada
   entre aparelhos entra quando o sistema for oficial.
   ============================================================= */

const KEYS = { real: 'lovet_dados_v1', demo: 'lovet_demo_v1' };
const SKEY = 'lovet_sessao_v1', MKEY = 'lovet_modo';
const FUNCOES = { adm: 'Administração', vet: 'Veterinária' };
const FORMAS = ['PIX', 'Dinheiro', 'Débito', 'Crédito', 'Transferência'];
const CAT_SAI = ['Despesa', 'Material', 'Retirada', 'Outros'];
const ESPECIES = ['Cachorro', 'Gato', 'Coelho', 'Ave', 'Outro'];
const STATUS = { agendado: 'Agendado', confirmado: 'Confirmado', atendido: 'Atendido', faltou: 'Faltou', cancelado: 'Cancelado' };
const CORES = ['#3e8e55', '#8f6cc2', '#c97b4a', '#4b80b8', '#c2607f', '#7a8f2e', '#2f9a9a', '#a3863a'];
const DIAS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
const SESSAO_H = 12, PXM = 1.25;   // horas de login; pixels por minuto na agenda

/* SO_DEMO: por enquanto só a demonstração fica ativa (sem uso real nem
   primeiro acesso). Para liberar o uso real, troque para false. */
const SO_DEMO = true;
/* sem SO_DEMO: abre na demonstração quando o link tem ?demo ou quando
   ainda ninguém começou o uso real neste navegador */
let MODO = (() => {
  if (SO_DEMO || /[?&]demo\b/.test(location.search)) return 'demo';
  const m = localStorage.getItem(MKEY);
  if (m) return m === 'demo' ? 'demo' : 'real';
  return localStorage.getItem(KEYS.real) ? 'real' : 'demo';
})();
let DB = null, ME = null, VIEW = 'agenda', PIN = '', ERROS = 0, TRAVA = 0, ANIMA = true;
let FA = null, FP = null, PID = null, BUSCA = '', PF = 'andamento';
const AG = { modo: 'dia', data: 0, ocultos: [], cancel: false, scroll: null };
const CP = { p: 'hoje', de: '', ate: '' };
const ACT = {}, FORM = {}, CHG = {}, INP = {}, VIEWS = {};

/* ---------------- utilidades ---------------- */
const $ = s => document.querySelector(s);
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const R = v => (+v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const r2 = v => Math.round(v * 100) / 100;
function num(v) {
  if (typeof v === 'number') return v;
  v = String(v || '').trim().replace(/\s|R\$/g, '');
  if (v.includes(',')) v = v.replace(/\./g, '').replace(',', '.');
  else if (/^-?\d{1,3}(\.\d{3})+$/.test(v)) v = v.replace(/\./g, '');   // "1.500" = mil e quinhentos
  const n = parseFloat(v);
  return isNaN(n) ? 0 : r2(n);
}
const fmtN = v => (+v || 0).toFixed(2).replace('.', ',');
const dia0 = (d = Date.now()) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x.getTime(); };
const addDias = (ts, n) => { const d = new Date(ts); d.setDate(d.getDate() + n); return d.getTime(); };
const semana0 = ts => { const d = dia0(ts); return addDias(d, -((new Date(d).getDay() + 6) % 7)); };
const isoD = ts => { const d = new Date(ts); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
const fromIso = s => { if (!s) return 0; const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d).getTime(); };
const quando = (iso, h) => { const [y, m, d] = iso.split('-').map(Number); const [hh, mm] = String(h).split(':').map(Number); return new Date(y, m - 1, d, hh || 0, mm || 0).getTime(); };
const hm = m => String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
const minDia = ts => { const d = new Date(ts); return d.getHours() * 60 + d.getMinutes(); };
const hora = ts => hm(minDia(ts));
const dataCurta = ts => new Date(ts).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
const dataMedia = ts => new Date(ts).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: '2-digit' });
const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
const dataLonga = ts => cap(new Date(ts).toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' }));
const norm = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const dig = s => String(s || '').replace(/\D/g, '');
const byNome = (a, b) => a.nome.localeCompare(b.nome, 'pt-BR');
const byId = (l, id) => l.find(x => x.id === id);
const opts = (l, sel) => l.map(o => { const [v, t] = Array.isArray(o) ? o : [o, o]; return `<option value="${esc(v)}" ${String(v) === String(sel) ? 'selected' : ''}>${esc(t)}</option>`; }).join('');
const vazio = t => `<p class="vazio">${t}</p>`;
function curto(n) { const p = String(n || '').trim().split(/\s+/); return /^dr/i.test(p[0]) && p[1] ? p[0] + ' ' + p[1] : p[0]; }
function idade(iso) {
  if (!iso) return '';
  const n = new Date(fromIso(iso)), h = new Date();
  let m = (h.getFullYear() - n.getFullYear()) * 12 + h.getMonth() - n.getMonth();
  if (h.getDate() < n.getDate()) m--;
  if (m < 0) return '';
  return m < 12 ? `${m} ${m === 1 ? 'mês' : 'meses'}` : `${Math.floor(m / 12)} ${m < 24 ? 'ano' : 'anos'}`;
}

/* código de acesso: guardado só como hash */
function cyrb53(str, seed = 0) {
  let h1 = 0xdeadbeef ^ seed, h2 = 0x41c6ce57 ^ seed;
  for (let i = 0, ch; i < str.length; i++) { ch = str.charCodeAt(i); h1 = Math.imul(h1 ^ ch, 2654435761); h2 = Math.imul(h2 ^ ch, 1597334677); }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507); h1 ^= Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507); h2 ^= Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16).padStart(14, '0');
}
function hashCodigo(cod, salt) { let h = cod; for (let i = 0; i < 400; i++) h = cyrb53(salt + h + i, i); return h; }
const confere = (cod, u) => hashCodigo(cod, u.salt) === u.hash;

/* ---------------- ícones (traço fino) ---------------- */
const svg = p => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
const IC = {
  agenda: svg('<rect x="3.5" y="5" width="17" height="15.5" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/>'),
  pata: svg('<ellipse cx="6.5" cy="10.5" rx="1.7" ry="2.2"/><ellipse cx="10" cy="6.5" rx="1.7" ry="2.3"/><ellipse cx="14" cy="6.5" rx="1.7" ry="2.3"/><ellipse cx="17.5" cy="10.5" rx="1.7" ry="2.2"/><path d="M12 12c-2.6 0-5 3.2-5 5.3 0 1.5 1.1 2.2 2.5 2.2 1.1 0 1.6-.6 2.5-.6s1.4.6 2.5.6c1.4 0 2.5-.7 2.5-2.2 0-2.1-2.4-5.3-5-5.3z"/>'),
  pacote: svg('<path d="M4 8.5 12 4l8 4.5v7L12 20l-8-4.5z"/><path d="M4 8.5 12 13l8-4.5M12 13v7"/>'),
  caixa: svg('<rect x="3" y="6.5" width="18" height="13" rx="2.5"/><path d="M3 10.5h18M16 15h2"/><path d="M6 6.5 15.5 3l1.2 3.5"/>'),
  ajustes: svg('<path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/>'),
  whats: svg('<path d="M4 20l1.2-3.7A8 8 0 1 1 8 19z"/><path d="M9 9.5c0 3 2.5 5.5 5.5 5.5l1-1.5-1.8-.9-.9.9c-1-.4-1.9-1.3-2.3-2.3l.9-.9-.9-1.8z"/>'),
  sair: svg('<path d="M14 4h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4M10 8l-4 4 4 4M6 12h10"/>'),
  mais: svg('<path d="M12 5v14M5 12h14"/>'),
  x: svg('<path d="M6 6l12 12M18 6 6 18"/>'),
  ant: svg('<path d="M15 5l-7 7 7 7"/>'),
  prox: svg('<path d="M9 5l7 7-7 7"/>'),
  ok: svg('<path d="M5 12.5 10 17l9-10"/>'),
  apaga: svg('<path d="M9 5h11v14H9l-6-7z"/><path d="M12.5 9.5l5 5M17.5 9.5l-5 5"/>'),
  cadeado: svg('<rect x="5" y="10.5" width="14" height="10" rx="2"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/>')
};
const PATA_P = '<ellipse cx="6.5" cy="10.5" rx="1.9" ry="2.4"/><ellipse cx="10" cy="6.3" rx="1.9" ry="2.5"/><ellipse cx="14" cy="6.3" rx="1.9" ry="2.5"/><ellipse cx="17.5" cy="10.5" rx="1.9" ry="2.4"/><path d="M12 11.6c-2.7 0-5.2 3.3-5.2 5.5 0 1.6 1.2 2.4 2.7 2.4 1.2 0 1.6-.6 2.5-.6s1.3.6 2.5.6c1.5 0 2.7-.8 2.7-2.4 0-2.2-2.5-5.5-5.2-5.5z"/>';
const logo = (cls = '') => `<span class="logo ${cls}" aria-label="LoVet">Lo<span>V</span>et<i></i></span>`;

/* espécie: ícone e nome sempre à vista */
const olho = (x, y) => `<circle cx="${x}" cy="${y}" r=".7" fill="currentColor" stroke="none"/>`;
const ESP_IC = {
  'Cachorro': svg('<path d="M7.6 7.4C6.2 5.7 4.2 5.3 3.2 6.2c-.9 1 0 4.4 1.5 5.6.9.7 1.9.5 2.5-.3"/><path d="M16.4 7.4c1.4-1.7 3.4-2.1 4.4-1.2.9 1 0 4.4-1.5 5.6-.9.7-1.9.5-2.5-.3"/><path d="M7 9.8C7 7.7 9.2 6 12 6s5 1.7 5 3.8V14c0 3.4-2.2 6-5 6s-5-2.6-5-6z"/><path d="M10.9 15.2h2.2L12 16.4z"/><path d="M12 16.4v1.1"/>' + olho(9.9, 12.2) + olho(14.1, 12.2)),
  'Gato': svg('<path d="M5 9.6V4.3l4.1 3h5.8l4.1-3v5.3c.6 1 1 2.2 1 3.4 0 4-3.6 7-8 7s-8-3-8-7c0-1.2.4-2.4 1-3.4z"/><path d="M11 15.1h2l-1 1.1z"/><path d="M2.6 14.4l4 .6M3.1 17.1l3.8-1.1M21.4 14.4l-4 .6M20.9 17.1l-3.8-1.1"/>' + olho(9.3, 12.4) + olho(14.7, 12.4)),
  'Coelho': svg('<path d="M10 9.3C9 7.6 8.4 5.6 8.6 4c.2-1.2 1.6-1.4 2.2-.3.8 1.5 1.2 3.4 1.2 5.1"/><path d="M14 9.3c1-1.7 1.6-3.7 1.4-5.3-.2-1.2-1.6-1.4-2.2-.3-.8 1.5-1.2 3.4-1.2 5.1"/><path d="M6.5 14.6c0-3 2.5-5.5 5.5-5.5s5.5 2.5 5.5 5.5S15 20 12 20s-5.5-2.4-5.5-5.4z"/><path d="M11.2 16.2h1.6l-.8.9z"/>' + olho(10, 13.6) + olho(14, 13.6)),
  'Ave': svg('<path d="M16 7.6a3 3 0 0 0-5.6 1.4c0 2-1.4 3.6-3.4 4.6l-4 2c5 2 10.5 1.7 13-2 1.3-1.9 1.3-3.7 1-5l3-.7-3-1.3z"/><path d="M9 16.9 8 20M12 16.7l-.5 3.3"/>' + olho(15.1, 7.7)),
  'Outro': IC.pata
};
const espIc = e => ESP_IC[e] || IC.pata;
const espNome = e => e || 'Outro';
const espChip = a => `<span class="esp">${espIc(a.especie)}${esc(espNome(a.especie))}</span>`;
const corVet = a => { const v = a && user(a.vetId); return v ? v.cor : 'var(--verde)'; };
const avatar = (a, cls = '') => `<div class="av esp-av ${cls}" style="--c:${corVet(a)}" title="${esc(espNome(a.especie))}">${espIc(a.especie)}</div>`;

/* saudação pelo horário */
function saud(d = new Date()) { const h = d.getHours(); return h < 5 ? 'Boa noite' : h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite'; }

/* ---------------- dados ---------------- */
const configPadrao = () => ({
  clinica: 'LoVet', abre: 7, fecha: 19, passo: 30, dias: [1, 2, 3, 4, 5, 6],
  vetAgendaTodas: false, vetCaixa: false, faltaDesconta: false,
  msgLembrete: 'Olá, {tutor}! Aqui é da {clinica} 🐾 Passando para lembrar: {animal} tem {atendimento} {quando}, às {hora}, com {vet}. Podemos confirmar?'
});
const tiposPadrao = () => [
  { id: uid(), nome: 'Consulta de avaliação', dur: 60, valor: 0, usaPacote: false, ativo: true },
  { id: uid(), nome: 'Sessão de reabilitação', dur: 45, valor: 0, usaPacote: true, ativo: true },
  { id: uid(), nome: 'Retorno', dur: 30, valor: 0, usaPacote: false, ativo: true }
];
const modelosPadrao = () => [5, 10, 20].map(n => ({ id: uid(), nome: `Pacote ${n} sessões`, sessoes: n, valor: 0, validadeDias: 0, ativo: true }));
function novoDB() {
  return {
    versao: 1, criadoEm: Date.now(), demo: MODO === 'demo',
    config: configPadrao(), users: [], tutores: [], animais: [], tipos: tiposPadrao(), modelos: modelosPadrao(),
    pacotes: [], atend: [], bloqueios: [], caixa: []
  };
}
function load() {
  const raw = localStorage.getItem(KEYS[MODO]);
  if (!raw) { DB = novoDB(); return; }
  try { DB = JSON.parse(raw); }
  catch (e) { localStorage.setItem(KEYS[MODO] + '_corrompido_' + Date.now(), raw); DB = novoDB(); }
  const base = novoDB();
  for (const k in base) if (DB[k] === undefined) DB[k] = base[k];
  DB.animais.forEach(a => { if (a.especie === 'Cão') a.especie = 'Cachorro'; });
  DB.users.forEach(u => { if (!/^#[0-9a-f]{3,8}$/i.test(u.cor || '')) u.cor = '#3e8e55'; });   // cor vai para style: só hex
  DB.config = Object.assign(configPadrao(), DB.config || {});
}
function save() {
  try { localStorage.setItem(KEYS[MODO], JSON.stringify(DB)); return true; }
  catch (e) { alert('Não foi possível salvar: o armazenamento do navegador está cheio. Faça um backup em Ajustes.'); return false; }
}

const user = id => byId(DB.users, id);
const animal = id => byId(DB.animais, id);
const tutor = id => byId(DB.tutores, id);
const tipo = id => byId(DB.tipos, id);
const pacote = id => byId(DB.pacotes, id);
const vets = () => DB.users.filter(u => u.ativo && u.atende);
const isAdm = () => !!ME && ME.role === 'adm';
const podeCaixa = () => isAdm() || (!!ME && DB.config.vetCaixa);
const podeAgendarPara = vid => isAdm() || (!!ME && vid === ME.id);
const vetsVisiveis = () => isAdm() ? vets() : vets().filter(v => v.id === ME.id);   // veterinária só vê a própria agenda
const vetsAgendaveis = () => vets().filter(v => podeAgendarPara(v.id));
/* opções de veterinária para um select: mantém a atual mesmo se foi desativada, para não trocar em silêncio */
function vetOpts(atual, base) {
  const l = (base || vetsAgendaveis()).map(v => [v.id, v.nome]);
  const u = atual && user(atual);
  if (u && !l.some(o => o[0] === u.id) && (base || podeAgendarPara(u.id))) l.push([u.id, `${u.nome} (inativa)`]);
  return l;
}
const ativoSt = a => a.status === 'agendado' || a.status === 'confirmado';

/* pacote: sessões feitas, marcadas e livres; pagamentos vêm do caixa */
const pagoRef = (k, id) => r2(DB.caixa.filter(m => m.tipo === 'E' && m.ref && m.ref.k === k && m.ref.id === id).reduce((s, m) => s + m.valor, 0));
const conta = a => a.status === 'atendido' || (a.status === 'faltou' && a.desconta);
function pacInfo(p) {
  const lista = DB.atend.filter(a => a.pacoteId === p.id && a.status !== 'cancelado').sort((a, b) => a.inicio - b.inicio);
  const usadas = lista.filter(conta).length, marcadas = lista.filter(ativoSt).length, pago = pagoRef('pacote', p.id);
  return { lista, usadas, marcadas, restam: p.sessoes - usadas, livres: Math.max(0, p.sessoes - usadas - marcadas), pago, falta: r2(p.valor - pago) };
}
const pacAberto = p => !p.encerrado && pacInfo(p).restam > 0;
const pacotesAbertos = animalId => DB.pacotes.filter(p => p.animalId === animalId && pacAberto(p)).sort((a, b) => a.criadoEm - b.criadoEm);
function sessaoNum(a) {
  const p = pacote(a.pacoteId); if (!p) return '';
  const l = pacInfo(p).lista.filter(x => conta(x) || ativoSt(x));
  const i = l.findIndex(x => x.id === a.id);
  return i < 0 ? `—/${p.sessoes}` : `${i + 1}/${p.sessoes}`;
}
const faltaAt = a => a.pacoteId ? 0 : r2((a.valor || 0) - pagoRef('atend', a.id));
function proximo(animalId) {
  const agora = Date.now();
  return DB.atend.filter(a => a.animalId === animalId && ativoSt(a) && a.inicio + a.dur * 6e4 >= agora).sort((a, b) => a.inicio - b.inicio)[0];
}
function patinhas(p, i) {
  if (p.sessoes > 20) return `<div class="barra"><i style="width:${Math.min(100, i.usadas / p.sessoes * 100)}%"></i><i class="m" style="width:${Math.min(100, i.marcadas / p.sessoes * 100)}%"></i></div>`;
  let h = '';
  for (let k = 0; k < p.sessoes; k++) h += `<svg style="--i:${k}" class="${k < i.usadas ? 'feita' : k < i.usadas + i.marcadas ? 'marcada' : ''}" viewBox="0 0 24 24" aria-hidden="true">${PATA_P}</svg>`;
  return `<div class="patas" title="${i.usadas} feitas, ${i.marcadas} marcadas, ${i.livres} a marcar">${h}</div>`;
}

/* conflito na agenda da veterinária (atendimento ou bloqueio no mesmo horário) */
function conflito(vetId, ini, dur, exceto) {
  const fim = ini + dur * 6e4;
  const at = DB.atend.find(a => a.id !== exceto && a.vetId === vetId && ativoSt(a) && a.inicio < fim && ini < a.inicio + a.dur * 6e4);
  if (at) return at;
  return DB.bloqueios.find(b => (!b.vetId || b.vetId === vetId) && b.inicio < fim && ini < b.fim);
}
function gerarDatas(ini, dias, qtd) {
  const out = [], h = new Date(ini);
  let d = dia0(ini);
  for (let g = 0; out.length < qtd && g < 900; g++, d = addDias(d, 1)) {
    if (!dias.includes(new Date(d).getDay())) continue;
    const x = new Date(d); x.setHours(h.getHours(), h.getMinutes(), 0, 0);
    if (x.getTime() >= ini) out.push(x.getTime());
  }
  return out;
}

/* ---------------- interface: base ---------------- */
let TT;
function toast(m) { const t = $('#toast'); t.textContent = m; t.classList.add('on'); clearTimeout(TT); TT = setTimeout(() => t.classList.remove('on'), 3000); }
function modal(html, cls = '') {
  const m = $('#modal');
  m.innerHTML = `<div class="veu" data-act="fechar"></div><div class="sheet ${cls}" role="dialog" aria-modal="true">${html}</div>`;
  m.classList.add('on'); document.body.classList.add('travado');
}
function fechar() { const m = $('#modal'); m.classList.remove('on'); m.innerHTML = ''; document.body.classList.remove('travado'); }
const cabModal = (t, sub = '') => `<div class="sh-cab"><div>${sub ? `<small>${sub}</small>` : ''}<h2>${t}</h2></div><button type="button" class="x" data-act="fechar" aria-label="Fechar">${IC.x}</button></div>`;
function perguntar(msg, sim = 'Sim', nao = 'Voltar', extra = '') {
  return new Promise(res => {
    const d = $('#dlg');
    d.innerHTML = `<div class="veu"></div><div class="dlg-c" role="alertdialog"><p>${msg}</p><div class="acoes">${extra ? `<button class="btn" data-r="x">${extra}</button>` : ''}<button class="btn" data-r="0">${nao}</button><button class="btn pri" data-r="1">${sim}</button></div></div>`;
    d.classList.add('on');
    d.onclick = e => {
      const b = e.target.closest('[data-r]'); if (!b) return;
      d.classList.remove('on'); d.innerHTML = ''; d.onclick = null;
      res(b.dataset.r === '1' ? true : b.dataset.r === 'x' ? 'x' : false);
    };
  });
}

function render() {
  const root = $('#root');
  const gs = $('#gradeScroll');
  if (gs) AG.scroll = { k: AG.modo + AG.data, t: gs.scrollTop, l: gs.scrollLeft };
  if (!ME) { root.innerHTML = DB.users.length ? telaLogin() : telaInicio(); return; }
  if (!VIEWS[VIEW] || (VIEW === 'caixa' && !podeCaixa())) VIEW = 'agenda';
  const anima = ANIMA; ANIMA = false;     // anima só quando muda de tela, não a cada atualização
  root.innerHTML = shell(VIEW, VIEWS[VIEW](), anima);
  if (VIEW === 'agenda') posAgenda();
}
function ir(v) { VIEW = v; ANIMA = true; render(); window.scrollTo(0, 0); }

function shell(v, corpo, anima) {
  const nav = [['agenda', 'Agenda', IC.agenda], ['pacientes', 'Pacientes', IC.pata], ['pacotes', 'Pacotes', IC.pacote],
    podeCaixa() && ['caixa', 'Caixa', IC.caixa], ['ajustes', 'Ajustes', IC.ajustes]].filter(Boolean);
  const at = v === 'paciente' ? 'pacientes' : v;
  return `${MODO === 'demo' ? `<div class="demo-faixa">Demonstração com dados fictícios${SO_DEMO ? '' : ' <button data-act="sairDemo">sair</button>'}</div>` : ''}
  <div class="app">
    <header class="topo">${logo()}
      <button class="eu" data-act="menuEu"><i style="background:${ME.cor}"></i><span><b>${esc(curto(ME.nome))}</b><small>${FUNCOES[ME.role]}</small></span></button>
    </header>
    <nav class="nav">${nav.map(([k, t, ic]) => `<button data-act="ir" data-id="${k}" class="${k === at ? 'on' : ''}">${ic}<span>${t}</span></button>`).join('')}</nav>
    <main class="conteudo v-${v}${anima ? ' anima' : ''}">${corpo}</main>
  </div>`;
}

/* ---------------- entrada ---------------- */
function telaInicio() {
  return `<div class="entrada"><div class="ent-c">
    ${logo('xl')}
    <p class="sub">Agenda · pacientes · pacotes · caixa</p>
    <form class="card frm" data-form="primeiroAcesso">
      <h3>Primeiro acesso</h3>
      <p class="mu small">Crie o acesso da administração. As veterinárias são cadastradas depois, em Ajustes.</p>
      <label>Seu nome<input name="nome" required maxlength="60" autocomplete="name"></label>
      <div class="g2">
        <label>Código (6 números)<input name="cod" inputmode="numeric" pattern="\\d{6}" maxlength="6" required autocomplete="off"></label>
        <label>Repita o código<input name="cod2" inputmode="numeric" pattern="\\d{6}" maxlength="6" required autocomplete="off"></label>
      </div>
      <label class="chk"><input type="checkbox" name="atende"> Eu também atendo (apareço na agenda)</label>
      <button class="btn pri w100">Começar a usar</button>
      <p class="mu small">Por enquanto os dados ficam guardados neste navegador.</p>
    </form>
    <button class="lnk" data-act="verDemo">Ver a demonstração com dados fictícios</button>
  </div></div>`;
}
function telaLogin() {
  const trav = TRAVA > Date.now();
  const tecla = (v, t = v) => `<button data-act="tecla" data-id="${v}" ${trav ? 'disabled' : ''}>${t}</button>`;
  return `${MODO === 'demo' ? `<div class="demo-faixa">Demonstração com dados fictícios</div>` : ''}
  <div class="entrada"><div class="ent-c">
    ${logo('xl')}
    <p class="sub">${esc(DB.config.clinica !== 'LoVet' ? DB.config.clinica : 'Agenda da clínica')}</p>
    <p class="ola-l"><b>${saud()}!</b> Digite seu código de acesso</p>
    <div class="pins" id="pins">${[0, 1, 2, 3, 4, 5].map(i => `<i class="${i < PIN.length ? 'on' : ''}${i === PIN.length - 1 ? ' novo' : ''}"></i>`).join('')}</div>
    <p class="erro">${trav ? 'Muitas tentativas. Aguarde 30 segundos.' : ERROS ? 'Código não encontrado.' : '&nbsp;'}</p>
    <div class="teclado">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => tecla(n)).join('')}<span></span>${tecla(0)}${tecla('apaga', IC.apaga)}</div>
    ${MODO === 'demo' ? `<div class="dica"><b>Códigos da demonstração</b>
        <div><span>Recepção (administração)</span><code>111111</code></div>
        <div><span>Dra. Helena</span><code>222222</code></div>
        <div><span>Dra. Marina</span><code>333333</code></div>
        <div><span>Dra. Bruna</span><code>444444</code></div></div>
      ${SO_DEMO ? '' : '<button class="lnk" data-act="sairDemo">Sair da demonstração</button>'}`
    : `<button class="lnk" data-act="verDemo">Ver a demonstração</button>`}
  </div></div>`;
}
ACT.tecla = d => {
  if (TRAVA > Date.now()) return;
  if (d === 'apaga') PIN = PIN.slice(0, -1);
  else if (PIN.length < 6) PIN += d;
  if (PIN.length < 6) { render(); return; }
  const u = DB.users.find(x => x.ativo && confere(PIN, x));
  PIN = '';
  if (u) { entrar(u); return; }
  ERROS++;
  if (ERROS >= 5) { TRAVA = Date.now() + 30000; ERROS = 0; setTimeout(render, 30100); }
  render();
  const p = $('#pins'); if (p) { p.classList.add('treme'); }
};
function entrar(u) {
  ME = u; ERROS = 0; VIEW = 'agenda'; AG.data = dia0(); AG.ocultos = []; ANIMA = true;
  localStorage.setItem(SKEY, JSON.stringify({ uid: u.id, modo: MODO, ate: Date.now() + SESSAO_H * 36e5 }));
  render();
  boasVindas(u);
}
/* resumo do dia de quem entrou */
function resumoHoje(u) {
  const h0 = dia0(), h1 = addDias(h0, 1);
  const hoje = DB.atend.filter(a => a.inicio >= h0 && a.inicio < h1 && a.status !== 'cancelado');
  const meus = u.atende ? hoje.filter(a => a.vetId === u.id) : hoje;
  const prox = meus.filter(a => ativoSt(a) && a.inicio + a.dur * 6e4 > Date.now()).sort((a, b) => a.inicio - b.inicio)[0];
  const n = meus.length;
  const txt = n ? `${u.atende ? 'Você tem' : 'A clínica tem'} <b>${n} ${n === 1 ? 'atendimento' : 'atendimentos'}</b> hoje`
    : u.atende ? 'Sua agenda está livre hoje' : 'Nenhum atendimento marcado para hoje';
  const an = prox && animal(prox.animalId);
  return txt + (an ? ` · próximo: <span class="esp-in">${espIc(an.especie)}${esc(an.nome)}</span> às <b>${hora(prox.inicio)}</b>` : '');
}
/* boas-vindas: bom dia / boa tarde / boa noite, com patinhas caminhando */
function boasVindas(u) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const d = document.createElement('div');
  d.className = 'boas';
  d.innerHTML = `<div class="boas-c">
    <div class="trilha">${[0, 1, 2, 3, 4, 5].map(i => `<svg style="--i:${i}" viewBox="0 0 24 24" aria-hidden="true">${PATA_P}</svg>`).join('')}</div>
    <p class="boas-s">${saud()},</p>
    <h1>${esc(curto(u.nome))}</h1>
    <p class="boas-d">${dataLonga(Date.now())}</p>
    <p class="boas-r">${resumoHoje(u)}</p>
  </div>`;
  document.body.appendChild(d);
  let foi = false;
  const sai = () => { if (foi) return; foi = true; d.classList.add('sai'); setTimeout(() => d.remove(), 450); };
  d.addEventListener('click', sai);
  setTimeout(sai, 2600);
}
function sair() { ME = null; PIN = ''; localStorage.removeItem(SKEY); fechar(); const d = $('#dlg'); d.classList.remove('on'); d.innerHTML = ''; d.onclick = null; render(); }
function setModo(m) {
  MODO = m; localStorage.setItem(MKEY, m); localStorage.removeItem(SKEY);
  ME = null; PIN = ''; ERROS = 0; load();
  if (m === 'demo' && !DB.users.length) gerarDemo();
  fechar(); render();
}
ACT.verDemo = () => setModo('demo');
ACT.sairDemo = () => { if (!SO_DEMO) setModo('real'); };
FORM.primeiroAcesso = f => {
  const nome = f.nome.value.trim(), c = f.cod.value.trim();
  if (!/^\d{6}$/.test(c)) return toast('O código precisa ter 6 números.');
  if (c !== f.cod2.value.trim()) return toast('Os dois códigos não são iguais.');
  const salt = uid();
  const u = { id: uid(), nome, role: 'adm', atende: f.atende.checked, cor: f.atende.checked ? CORES[0] : '#7d8a80', salt, hash: hashCodigo(c, salt), ativo: true, criadoEm: Date.now() };
  DB.users.push(u); save(); entrar(u); toast('Tudo pronto. Agora cadastre as veterinárias em Ajustes.');
};
ACT.menuEu = () => modal(`${cabModal(esc(ME.nome), FUNCOES[ME.role])}
  <div class="menu">
    <button class="btn" data-act="formCodigo">${IC.cadeado} Trocar meu código</button>
    <button class="btn" data-act="sair">${IC.sair} Sair</button>
  </div>`, 'peq');
ACT.sair = sair;

/* =============================================================
   AGENDA
   ============================================================= */
VIEWS.agenda = () => {
  if (!AG.data) AG.data = dia0();
  const vs = vetsVisiveis();
  if (!vs.length) return `<div class="cab-v"><h1>Agenda</h1></div><div class="card">${vazio(isAdm() ? 'Ninguém atende ainda. Cadastre as veterinárias em <b>Ajustes › Equipe</b>.' : 'Nenhuma veterinária cadastrada.')}</div>`;
  const most = vs.filter(v => !AG.ocultos.includes(v.id));
  const s0 = semana0(AG.data);
  const tit = AG.modo === 'dia'
    ? `<span class="t-l">${dataLonga(AG.data)}</span><span class="t-c">${DIAS[new Date(AG.data).getDay()]}, ${new Date(AG.data).toLocaleDateString('pt-BR', { day: 'numeric', month: 'short' }).replace('.', '')}</span>`
    : `${dataCurta(s0)} a ${dataCurta(addDias(s0, 6))}`;
  const hoje = AG.modo === 'dia' ? AG.data === dia0() : s0 === semana0(Date.now());
  return `<div class="ola"><h1>${saud()}, ${esc(curto(ME.nome))}</h1><p>${resumoHoje(ME)}</p></div>
    <div class="ag-barra">
      <div class="ag-nav">
        <button class="ic" data-act="agMove" data-id="-1" aria-label="Anterior">${IC.ant}</button>
        <button class="btn ${hoje ? 'on' : ''}" data-act="agHoje">Hoje</button>
        <button class="ic" data-act="agMove" data-id="1" aria-label="Próximo">${IC.prox}</button>
        <button class="ag-tit" data-act="abrirData"><b>${tit}</b>${IC.agenda}</button>
        <input type="date" id="agDataIn" class="data-oculta" value="${isoD(AG.data)}" data-change="agData" tabindex="-1" aria-hidden="true">
      </div>
      <div class="ag-dir">
        <div class="seg"><button data-act="agModo" data-id="dia" class="${AG.modo === 'dia' ? 'on' : ''}">Dia</button><button data-act="agModo" data-id="semana" class="${AG.modo === 'semana' ? 'on' : ''}">Semana</button></div>
        ${vetsAgendaveis().length ? `<button class="btn" data-act="novoBloq">Bloquear</button><button class="btn pri" data-act="novoAg">${IC.mais}Agendar</button>` : ''}
      </div>
    </div>
    <div class="chips">${vs.length < 2 ? '' : vs.map(v => `<button class="chip ${AG.ocultos.includes(v.id) ? 'off' : ''}" data-act="agVet" data-id="${v.id}" style="--c:${v.cor}"><i></i>${esc(curto(v.nome))}</button>`).join('')}
      <label class="chk mini"><input type="checkbox" data-change="agCancel" ${AG.cancel ? 'checked' : ''}> mostrar cancelados</label></div>
    ${most.length ? (AG.modo === 'dia' ? gradeDia(most) : gradeSemana(most)) : `<div class="card">${vazio('Escolha pelo menos uma veterinária acima.')}</div>`}`;
};
const visivel = a => AG.cancel || a.status !== 'cancelado';
function faixaHoras(evs) {
  let ini = DB.config.abre * 60, fim = DB.config.fecha * 60;
  evs.forEach(x => { const s = minDia(x.inicio), e = s + (x.dur || Math.round((x.fim - x.inicio) / 6e4)); ini = Math.min(ini, Math.floor(s / 60) * 60); fim = Math.max(fim, Math.ceil(e / 60) * 60); });
  return [ini, Math.min(fim, 24 * 60)];
}
function linhasHoras(ini, fim) {
  let h = '';
  for (let m = ini; m < fim; m += 30) h += `<div class="lin ${m % 60 ? 'meia' : ''}" style="top:${(m - ini) * PXM}px"></div>`;
  return h;
}
function rotulosHoras(ini, fim) {
  let h = '';
  for (let m = ini; m < fim; m += 60) h += `<span style="top:${(m - ini) * PXM}px">${hm(m)}</span>`;
  return h;
}
function agoraLinha(d, ini, fim) {
  if (d !== dia0()) return '';
  const m = minDia(Date.now());
  return m >= ini && m <= fim ? `<div class="agora" style="top:${(m - ini) * PXM}px"></div>` : '';
}
/* distribui atendimentos que se sobrepõem lado a lado */
function arranja(evs) {
  const xs = evs.map(a => ({ a, s: minDia(a.inicio), e: minDia(a.inicio) + a.dur })).sort((p, q) => p.s - q.s || q.e - p.e);
  const out = []; let grupo = [], fimG = -1;
  const fecha = () => {
    const lanes = [];
    grupo.forEach(x => { let i = lanes.findIndex(e => e <= x.s); if (i < 0) { i = lanes.length; lanes.push(0); } lanes[i] = x.e; x.lane = i; });
    grupo.forEach(x => { x.n = lanes.length; }); out.push(...grupo); grupo = [];
  };
  xs.forEach(x => { if (grupo.length && x.s >= fimG) fecha(); grupo.push(x); fimG = Math.max(grupo.length > 1 ? fimG : -1, x.e); });
  if (grupo.length) fecha();
  return out;
}
function evHtml(x, ini, mostraVet) {
  const a = x.a, an = animal(a.animalId) || {}, t = tipo(a.tipoId) || {}, v = user(a.vetId) || {};
  const h = Math.max(a.dur * PXM - 3, 20), w = 100 / x.n;
  const sn = a.pacoteId ? sessaoNum(a) : '';
  const ic = a.status === 'atendido' ? `<em class="sti">${IC.ok}</em>` : a.status === 'confirmado' ? '<em class="sti c" title="Confirmado"></em>' : '';
  return `<button class="ev st-${a.status}${h < 40 ? ' baixo' : ''}" data-act="verAg" data-id="${a.id}" title="${esc(an.nome + ' (' + espNome(an.especie) + ') · ' + (t.nome || '') + ' · ' + STATUS[a.status])}"
    style="top:${(x.s - ini) * PXM + 1}px;height:${h}px;left:calc(${x.lane * w}% + 3px);width:calc(${w}% - 6px);--c:${v.cor || '#888'};--d:${Math.min(700, Math.round((x.s - ini) / 60 * 45))}ms">
    <span class="ev-l1"><span>${hora(a.inicio)}</span>${ic}</span>
    <b>${espIc(an.especie)}${esc(an.nome || '?')}</b>
    <span class="ev-l3">${mostraVet ? esc(curto(v.nome)) + ' · ' : ''}${esc(t.nome || '')}${sn ? ' · ' + sn : ''}</span>
  </button>`;
}
function blocoBloq(b, ini) {
  const s = minDia(b.inicio), e = s + Math.round((b.fim - b.inicio) / 6e4);
  return `<button class="bl" data-act="verBloq" data-id="${b.id}" style="top:${(s - ini) * PXM}px;height:${Math.max((e - s) * PXM, 14)}px"><span>${esc(b.motivo || 'Bloqueado')}</span></button>`;
}
function gradeDia(vs) {
  const d = AG.data, f = addDias(d, 1);
  const doDia = DB.atend.filter(a => a.inicio >= d && a.inicio < f && visivel(a));
  const bls = DB.bloqueios.filter(b => b.inicio < f && b.fim > d);
  const [ini, fim] = faixaHoras(doDia.concat(bls));
  const H = (fim - ini) * PXM, lin = linhasHoras(ini, fim), ag = agoraLinha(d, ini, fim);
  const cab = vs.map(v => { const n = doDia.filter(a => a.vetId === v.id && a.status !== 'cancelado').length; return `<div class="gh-c" style="--c:${v.cor}"><b>${esc(curto(v.nome))}</b><small>${n ? n + (n > 1 ? ' atendimentos' : ' atendimento') : 'livre'}</small></div>`; }).join('');
  const cols = vs.map(v => `<div class="col" data-vet="${v.id}" data-dia="${d}" data-ini="${ini}" style="height:${H}px">${lin}
      ${bls.filter(b => !b.vetId || b.vetId === v.id).map(b => blocoBloq(b, ini)).join('')}
      ${arranja(doDia.filter(a => a.vetId === v.id)).map(x => evHtml(x, ini)).join('')}${ag}</div>`).join('');
  return `<div class="grade-scroll" id="gradeScroll"><div class="grade" style="--n:${vs.length}">
    <div class="gh"><div class="gh-t"></div>${cab}</div>
    <div class="gb"><div class="gt" style="height:${H}px">${rotulosHoras(ini, fim)}</div>${cols}</div>
  </div></div>`;
}
function gradeSemana(vs) {
  const s0 = semana0(AG.data), ids = vs.map(v => v.id);
  const sem = DB.atend.filter(a => a.inicio >= s0 && a.inicio < addDias(s0, 7) && ids.includes(a.vetId) && visivel(a));
  const dias = [0, 1, 2, 3, 4, 5, 6].map(i => addDias(s0, i)).filter(d => DB.config.dias.includes(new Date(d).getDay()) || sem.some(a => dia0(a.inicio) === d));
  const bls = DB.bloqueios.filter(b => b.inicio < addDias(s0, 7) && b.fim > s0 && (!b.vetId || (vs.length === 1 && b.vetId === vs[0].id)));
  const [ini, fim] = faixaHoras(sem.concat(bls));
  const H = (fim - ini) * PXM, lin = linhasHoras(ini, fim), hoje = dia0();
  const cab = dias.map(d => { const n = sem.filter(a => dia0(a.inicio) === d && a.status !== 'cancelado').length; return `<button class="gh-c dia ${d === hoje ? 'hoje' : ''}" data-act="agDia" data-id="${d}"><b>${DIAS[new Date(d).getDay()]} ${dataCurta(d)}</b><small>${n || '—'}</small></button>`; }).join('');
  const umaVet = vs.length === 1 ? vs[0].id : '';
  const cols = dias.map(d => `<div class="col" data-vet="${umaVet}" data-dia="${d}" data-ini="${ini}" style="height:${H}px">${lin}
      ${bls.filter(b => b.inicio < addDias(d, 1) && b.fim > d).map(b => blocoBloq(b, ini)).join('')}
      ${arranja(sem.filter(a => dia0(a.inicio) === d)).map(x => evHtml(x, ini, vs.length > 1)).join('')}${agoraLinha(d, ini, fim)}</div>`).join('');
  return `<div class="grade-scroll" id="gradeScroll"><div class="grade semana" style="--n:${dias.length}">
    <div class="gh"><div class="gh-t"></div>${cab}</div>
    <div class="gb"><div class="gt" style="height:${H}px">${rotulosHoras(ini, fim)}</div>${cols}</div>
  </div></div>`;
}
function posAgenda() {
  const gs = $('#gradeScroll'); if (!gs) return;
  const k = AG.modo + AG.data;
  if (AG.scroll && AG.scroll.k === k) { gs.scrollTop = AG.scroll.t; gs.scrollLeft = AG.scroll.l; return; }
  const ag = gs.querySelector('.agora'), primeiro = gs.querySelector('.ev');
  const alvo = ag ? ag.offsetTop - 90 : primeiro ? primeiro.offsetTop - 20 : 0;
  gs.scrollTop = Math.max(0, alvo);
}
ACT.agMove = d => { AG.data = addDias(AG.data, +d * (AG.modo === 'dia' ? 1 : 7)); ANIMA = true; render(); };
ACT.agHoje = () => { AG.data = dia0(); ANIMA = true; render(); };
ACT.abrirData = () => { const i = $('#agDataIn'); if (!i) return; try { i.showPicker(); } catch (e) { i.focus(); i.click(); } };
ACT.agModo = m => { AG.modo = m; ANIMA = true; render(); };
ACT.agDia = d => { AG.data = +d; AG.modo = 'dia'; ANIMA = true; render(); };
ACT.agVet = id => { AG.ocultos = AG.ocultos.includes(id) ? AG.ocultos.filter(x => x !== id) : AG.ocultos.concat(id); render(); };
CHG.agData = el => { if (el.value) { AG.data = fromIso(el.value); render(); } };
CHG.agCancel = el => { AG.cancel = el.checked; render(); };

/* clique num horário vazio da grade */
function cliqueGrade(col, e) {
  const ini = +col.dataset.ini, dia = +col.dataset.dia;
  const y = e.clientY - col.getBoundingClientRect().top;
  const passo = DB.config.passo || 30;
  const m = ini + Math.floor(y / PXM / passo) * passo;
  let vetId = col.dataset.vet;
  if (vetId && !podeAgendarPara(vetId)) return toast('Você só pode agendar na sua própria agenda.');
  if (!vetsAgendaveis().length) return;
  novoAg({ vetId, data: isoD(dia), hora: hm(m) });
}

/* ---------------- formulário de agendamento ---------------- */
function tiposAtivos() { return DB.tipos.filter(t => t.ativo); }
function novoAg(pre = {}) {
  const vs = vetsAgendaveis();
  if (!vs.length) return toast('Você não tem permissão para agendar.');
  const t0 = tiposAtivos()[0] || {};
  FA = {
    id: '', animalId: '', vetId: vs.some(v => v.id === pre.vetId) ? pre.vetId : (vs.find(v => v.id === ME.id) || vs[0]).id,
    tipoId: t0.id, data: pre.data || isoD(AG.data || dia0()), hora: pre.hora || '08:00', dur: t0.dur || 45, pacoteId: '', valor: t0.valor || 0,
    repetir: false, dias: [], qtd: 1, obs: '', vetFixo: !!pre.vetId
  };
  for (const k in pre) if (pre[k] !== undefined && !['vetId', 'animalId', 'pacoteId'].includes(k)) FA[k] = pre[k];
  if (pre.animalId) faAnimal(pre.animalId, pre.pacoteId);
  formAg();
}
ACT.novoAg = () => novoAg();
/* ao escolher o paciente: se tem pacote em aberto, já vira sessão do pacote, com a veterinária dele */
function faAnimal(id, pacoteId) {
  FA.animalId = id;
  const abertos = pacotesAbertos(id), comVaga = abertos.find(p => pacInfo(p).livres > 0) || abertos[0];
  const pid = pacoteId || (comVaga ? comVaga.id : '');
  let t = tipo(FA.tipoId);
  if (pid && !(t && t.usaPacote)) { const s = tiposAtivos().find(x => x.usaPacote); if (s) { FA.tipoId = s.id; FA.dur = s.dur; t = s; } }
  FA.pacoteId = t && t.usaPacote ? pid : '';
  if (FA.pacoteId) FA.qtd = Math.max(1, pacInfo(pacote(FA.pacoteId)).livres);
  if (!FA.vetFixo) {
    const p = pacote(FA.pacoteId), an = animal(id), cand = (p && p.vetId) || (an && an.vetId);
    if (cand && podeAgendarPara(cand) && vets().some(v => v.id === cand)) FA.vetId = cand;
  }
}
function buscaAnimal(alvo) {
  return `<input class="busca" placeholder="Nome do animal, do tutor ou telefone" autocomplete="off" data-input="acharAnimal" data-alvo="${alvo}" autofocus>
    <div class="res" id="res-${alvo}"></div>
    <button type="button" class="lnk" data-act="novoPaciente" data-id="${alvo}">${IC.mais} Cadastrar paciente novo</button>`;
}
function pacienteEscolhido(an, troca) {
  const t = tutor(an.tutorId) || {};
  return `<div class="escolhido">${avatar(an)}
    <div><b>${esc(an.nome)}</b><small>${espChip(an)}${an.raca ? ' ' + esc(an.raca) : ''} · ${esc(t.nome || '')}</small></div>
    ${troca ? `<button type="button" class="lnk" data-act="${troca}">trocar</button>` : ''}</div>`;
}
function formAg() {
  const an = FA.animalId && animal(FA.animalId), t = tipo(FA.tipoId);
  const editando = FA.id && byId(DB.atend, FA.id);
  let paks = an ? pacotesAbertos(an.id) : [];
  if (FA.pacoteId && !paks.some(p => p.id === FA.pacoteId) && pacote(FA.pacoteId)) paks = paks.concat(pacote(FA.pacoteId));
  const usaPac = (t && t.usaPacote) || FA.pacoteId;
  const pInfo = FA.pacoteId && pacote(FA.pacoteId) ? pacInfo(pacote(FA.pacoteId)) : null;
  const tipos = tiposAtivos(); if (t && !t.ativo) tipos.push(t);
  modal(`<form class="frm" data-form="salvaAg">
    ${cabModal(editando ? 'Remarcar ou editar' : 'Novo agendamento')}
    <div class="campo"><span>Paciente</span>${an ? pacienteEscolhido(an, editando ? '' : 'faTroca') : buscaAnimal('fa')}</div>
    <div class="g2">
      <label>Veterinária<select name="vetId" data-change="fa">${opts(vetOpts(FA.vetId), FA.vetId)}</select></label>
      <label>Atendimento<select name="tipoId" data-change="fa">${opts(tipos.map(x => [x.id, x.nome]), FA.tipoId)}</select></label>
      <label>Data<input type="date" name="data" value="${FA.data}" data-change="fa" required></label>
      <label>Horário<input type="time" name="hora" value="${FA.hora}" step="300" data-change="fa" required></label>
      <label>Duração (min)<input type="number" name="dur" value="${FA.dur}" min="5" max="480" step="5" data-change="fa"></label>
      ${usaPac && an ? `<label>Pacote<select name="pacoteId" data-change="fa">${opts([['', 'Avulso (sem pacote)']].concat(paks.map(p => { const i = pacInfo(p); return [p.id, `${p.nome} · ${i.livres} a marcar`]; })), FA.pacoteId)}</select></label>` : ''}
      ${!FA.pacoteId ? `<label>Valor<input name="valor" inputmode="decimal" value="${fmtN(FA.valor)}" data-change="fa"></label>` : ''}
    </div>
    ${usaPac && an && !paks.length ? `<p class="aviso">${esc(an.nome)} não tem pacote em aberto. <button type="button" class="lnk" data-act="venderDoAg">Vender pacote</button></p>` : ''}
    ${!editando ? `<div class="repetir">
      <label class="chk"><input type="checkbox" name="repetir" data-change="fa" ${FA.repetir ? 'checked' : ''}> Repetir toda semana</label>
      ${FA.repetir ? `<div class="dias">${[1, 2, 3, 4, 5, 6, 0].map(d => `<label class="dchip"><input type="checkbox" name="dia" value="${d}" data-change="faDia" ${FA.dias.includes(d) ? 'checked' : ''}><span>${DIAS[d]}</span></label>`).join('')}</div>
        <label class="qtd">Quantas sessões no total<input type="number" name="qtd" value="${FA.qtd}" min="1" max="100" data-change="fa"></label>
        ${pInfo ? `<p class="mu small">O pacote tem ${pInfo.livres} ${pInfo.livres === 1 ? 'sessão' : 'sessões'} para marcar.</p>` : ''}` : ''}
    </div>` : ''}
    <label>Observação<textarea name="obs" rows="2" data-change="fa" placeholder="Opcional">${esc(FA.obs)}</textarea></label>
    <div class="acoes"><button type="button" class="btn" data-act="fechar">Voltar</button><button class="btn pri">${editando ? 'Salvar' : 'Agendar'}</button></div>
  </form>`);
}
CHG.fa = el => {
  const k = el.name;
  FA[k] = el.type === 'checkbox' ? el.checked : el.value;
  if (k === 'vetId') FA.vetFixo = true;
  if (k === 'tipoId') {
    const t = tipo(FA.tipoId);
    if (t) { FA.dur = t.dur; FA.valor = t.valor; }
    const paks = FA.animalId ? pacotesAbertos(FA.animalId) : [];
    const p = paks.find(x => x.id === FA.pacoteId) || paks.find(x => pacInfo(x).livres > 0) || paks[0];   // mantém o pacote atual
    FA.pacoteId = t && t.usaPacote && p ? p.id : '';
    if (FA.pacoteId) FA.qtd = Math.max(1, pacInfo(p).livres);
  }
  if (k === 'pacoteId' && FA.pacoteId) FA.qtd = Math.max(1, pacInfo(pacote(FA.pacoteId)).livres);
  if (k === 'pacoteId' && !FA.pacoteId) { const t = tipo(FA.tipoId); FA.valor = t ? t.valor : 0; }
  if (k === 'repetir' && FA.repetir && !FA.dias.length && FA.data) FA.dias = [new Date(fromIso(FA.data)).getDay()];
  if (k === 'valor') FA.valor = num(FA.valor);
  if (['tipoId', 'pacoteId', 'repetir'].includes(k)) formAg();
};
CHG.faDia = el => { const d = +el.value; FA.dias = el.checked ? FA.dias.concat(d) : FA.dias.filter(x => x !== d); };
ACT.faTroca = () => { FA.animalId = ''; FA.pacoteId = ''; formAg(); };
ACT.venderDoAg = () => venderPacote(FA.animalId, Object.assign({}, FA));   // volta ao agendamento depois de vender
ACT.fpVoltaAg = () => { FA = FP.voltarAg; formAg(); };
INP.acharAnimal = el => {
  const q = norm(el.value), qd = dig(el.value), alvo = el.dataset.alvo, box = $('#res-' + alvo);
  if (!box) return;
  if (q.length < 1) { box.innerHTML = ''; return; }
  const l = DB.animais.filter(a => !a.inativo).filter(a => { const t = tutor(a.tutorId) || {}; return norm(a.nome).includes(q) || norm(t.nome).includes(q) || (qd.length >= 3 && dig(t.tel).includes(qd)); }).sort(byNome).slice(0, 8);
  box.innerHTML = l.length ? l.map(a => { const t = tutor(a.tutorId) || {}; return `<button type="button" data-act="escolheAnimal" data-id="${a.id}" data-v="${alvo}"><b class="esp-in">${espIc(a.especie)}${esc(a.nome)}</b><small>${esc(espNome(a.especie))}${a.raca ? ' · ' + esc(a.raca) : ''} · ${esc(t.nome || '')}</small></button>`; }).join('') : '<p class="mu small">Nenhum paciente com esse nome.</p>';
};
ACT.escolheAnimal = (id, el) => {
  if (el.dataset.v === 'fa') { faAnimal(id); formAg(); }
  else { FP.animalId = id; fpAnimal(); formPacote(); }
};
FORM.salvaAg = async f => {
  if (!FA.animalId) return toast('Escolha o paciente.');
  const fd = new FormData(f);
  const vetId = fd.get('vetId'), tipoId = fd.get('tipoId'), data = fd.get('data'), h = fd.get('hora');
  if (!data || !h) return toast('Informe a data e o horário.');
  if (!podeAgendarPara(vetId)) return toast('Você só pode agendar na sua própria agenda.');
  const dur = Math.min(480, Math.max(5, parseInt(fd.get('dur'), 10) || 30));
  const ini = quando(data, h);
  const pacoteId = fd.get('pacoteId') || '';
  const valor = num(fd.get('valor'));
  const obs = String(fd.get('obs') || '').trim();
  const ed = FA.id && byId(DB.atend, FA.id);
  let datas = [ini];
  if (!ed && fd.get('repetir')) {
    const dias = fd.getAll('dia').map(Number);
    if (!dias.length) return toast('Escolha os dias da semana.');
    datas = gerarDatas(ini, dias, Math.min(100, Math.max(1, parseInt(fd.get('qtd'), 10) || 1)));
    if (!datas.length) return toast('Nenhuma data encontrada.');
  }
  if (!ed && datas[0] < Date.now() - 30 * 6e4 && !await perguntar(`${datas.length > 1 ? 'A primeira data' : 'Esse horário'} (${dataCurta(datas[0])}, às ${hora(datas[0])}) já passou. Registrar mesmo assim?`, 'Registrar')) return;
  const conf = datas.filter(s => conflito(vetId, s, dur, ed ? ed.id : ''));
  if (conf.length) {
    const nv = esc(curto((user(vetId) || {}).nome));
    const msg = conf.length === 1 ? `${dataLonga(conf[0])}, às ${hora(conf[0])}, ${nv} já tem atendimento ou bloqueio. Marcar mesmo assim, como encaixe?`
      : `${conf.length} desses horários já têm atendimento ou bloqueio na agenda de ${nv}. Marcar mesmo assim?`;
    if (!await perguntar(msg, 'Marcar mesmo assim')) return;
  }
  let cabem = Infinity;
  if (pacoteId) {
    const i = pacInfo(pacote(pacoteId));
    cabem = i.livres + (ed && ed.pacoteId === pacoteId && ativoSt(ed) ? 1 : 0);
    if (datas.length > cabem) {
      const extra = datas.length - cabem;
      if (!await perguntar(cabem ? `O pacote só tem ${cabem} ${cabem === 1 ? 'sessão' : 'sessões'} para marcar. ${extra === 1 ? 'A outra fica avulsa' : `As outras ${extra} ficam avulsas`}. Continuar?` : 'O pacote já está todo marcado. Este agendamento fica avulso. Continuar?', 'Continuar')) return;
    }
  }
  const t = tipo(tipoId) || {};
  if (ed) {
    Object.assign(ed, { vetId, tipoId, inicio: ini, dur, obs, pacoteId: pacoteId && cabem > 0 ? pacoteId : null, valor: pacoteId && cabem > 0 ? null : (pacoteId ? (t.valor || 0) : valor), editadoEm: Date.now(), editadoPor: ME.id });
  } else {
    const serie = datas.length > 1 ? uid() : null;
    datas.forEach((s, i) => {
      const noPac = pacoteId && i < cabem;
      DB.atend.push({ id: uid(), animalId: FA.animalId, vetId, tipoId, inicio: s, dur, status: 'agendado', pacoteId: noPac ? pacoteId : null,
        valor: noPac ? null : (pacoteId ? (t.valor || 0) : valor), desconta: false, obs, serie, criadoEm: Date.now(), criadoPor: ME.id });
    });
  }
  save(); fechar();
  AG.data = dia0(ini); if (VIEW !== 'paciente') VIEW = 'agenda';
  render();
  toast(ed ? 'Agendamento atualizado.' : datas.length > 1 ? `${datas.length} sessões agendadas.` : 'Agendado.');
};

/* ---------------- detalhe do agendamento ---------------- */
function msgLembrete(a) {
  const an = animal(a.animalId) || {}, t = tutor(an.tutorId) || {}, ti = tipo(a.tipoId) || {}, v = user(a.vetId) || {};
  const d = dia0(a.inicio), h = dia0();
  const qd = d === h ? 'hoje' : d === addDias(h, 1) ? 'amanhã' : `${DIAS[new Date(a.inicio).getDay()].toLowerCase()}, ${dataCurta(a.inicio)}`;
  const qdTxt = d === h || d === addDias(h, 1) ? qd : (new Date(a.inicio).getDay() === 0 || new Date(a.inicio).getDay() === 6 ? 'no ' : 'na ') + qd.replace(/^(seg|ter|qua|qui|sex)/, m => ({ seg: 'segunda', ter: 'terça', qua: 'quarta', qui: 'quinta', sex: 'sexta' }[m])).replace(/^sáb/, 'sábado').replace(/^dom/, 'domingo');
  return DB.config.msgLembrete.replace(/\{(\w+)\}/g, (m, k) => ({
    tutor: curto(t.nome) || '', clinica: DB.config.clinica, animal: an.nome || '', atendimento: (ti.nome || 'atendimento').toLowerCase(),
    quando: qdTxt, hora: hora(a.inicio), vet: curto(v.nome) || ''
  })[k] ?? m);
}
function waLink(tel, msg) {
  let d = dig(tel);
  if (d.length < 10) return '';
  if (!(d.startsWith('55') && d.length >= 12)) d = '55' + d;
  return `https://wa.me/${d}${msg ? '?text=' + encodeURIComponent(msg) : ''}`;
}
function botaoWhats(tel, msg, rotulo) {
  if (!dig(tel)) return '';
  if (MODO === 'demo') return `<button class="btn" data-act="whatsDemo" data-v="${esc(msg || '')}">${IC.whats}${rotulo}</button>`;
  const l = waLink(tel, msg);
  return l ? `<a class="btn" href="${l}" target="_blank" rel="noopener">${IC.whats}${rotulo}</a>` : '';
}
ACT.whatsDemo = (id, el) => perguntar(`<b>Na demonstração o WhatsApp não é aberto.</b><br>No uso real, abre a conversa com o tutor já com esta mensagem:<br><br><span class="msg-wa">${esc(el.dataset.v || '(sem mensagem)')}</span>`, 'Ok', 'Fechar');

ACT.verAg = id => {
  const a = byId(DB.atend, id); if (!a) return;
  const an = animal(a.animalId) || {}, t = tutor(an.tutorId) || {}, ti = tipo(a.tipoId) || {}, v = user(a.vetId) || {}, p = a.pacoteId && pacote(a.pacoteId);
  const pode = podeAgendarPara(a.vetId), falta = faltaAt(a);
  const fim = a.inicio + a.dur * 6e4;
  const linhaPac = p ? (() => { const i = pacInfo(p); return `<div><span>Pacote</span><b>${esc(p.nome)} · sessão ${sessaoNum(a)}</b><small>${i.usadas} feitas · ${i.marcadas} marcadas · ${i.livres} a marcar</small></div>`; })()
    : `<div><span>Valor</span><b>${R(a.valor || 0)}</b>${a.valor ? `<small class="${falta > 0 ? 'neg' : 'pos'}">${falta > 0 ? (pagoRef('atend', a.id) ? 'falta ' + R(falta) : 'a receber') : 'pago'}</small>` : ''}</div>`;
  const botoes = [];
  if (pode && a.status === 'agendado') botoes.push(`<button class="btn" data-act="agStatus" data-id="${a.id}" data-v="confirmado">Confirmar</button>`);
  if (pode && ativoSt(a)) {
    botoes.push(`<button class="btn pri" data-act="agStatus" data-id="${a.id}" data-v="atendido">${IC.ok}Atendido</button>`);
    botoes.push(`<button class="btn" data-act="agStatus" data-id="${a.id}" data-v="faltou">Faltou</button>`);
    botoes.push(`<button class="btn" data-act="agEditar" data-id="${a.id}">Remarcar</button>`);
    botoes.push(`<button class="btn" data-act="agCancelar" data-id="${a.id}">Cancelar</button>`);
  }
  if (pode && !ativoSt(a)) botoes.push(`<button class="btn" data-act="agStatus" data-id="${a.id}" data-v="agendado">Voltar para agendado</button>`);
  if (ativoSt(a)) botoes.push(botaoWhats(t.tel, msgLembrete(a), 'Lembrete'));
  if (!a.pacoteId && falta > 0 && podeCaixa() && a.status !== 'cancelado') botoes.push(`<button class="btn" data-act="receber" data-id="atend:${a.id}">Receber ${R(falta)}</button>`);
  botoes.push(`<button class="btn" data-act="verPac" data-id="${an.id}">Ficha do paciente</button>`);
  if (isAdm() && !pagoRef('atend', a.id)) botoes.push(`<button class="btn perigo" data-act="agExcluir" data-id="${a.id}">Excluir</button>`);
  modal(`${cabModal(`<span class="esp-in gd">${espIc(an.especie)}${esc(an.nome || '?')}</span>`, `${dataLonga(a.inicio)} · ${hora(a.inicio)} às ${hora(fim)}`)}
    <div class="kv">
      <div><span>Situação</span><b><span class="st st-${a.status}">${STATUS[a.status]}</span></b>${a.status === 'faltou' && a.pacoteId ? `<small>${a.desconta ? 'descontada do pacote' : 'não descontada (reposição)'}</small>` : ''}</div>
      <div><span>Veterinária</span><b><i class="pt" style="background:${v.cor}"></i>${esc(v.nome || '—')}</b></div>
      <div><span>Atendimento</span><b>${esc(ti.nome || '—')}</b></div>
      <div><span>Paciente</span><b>${espChip(an)}</b><small>${esc([an.raca, an.sexo, idade(an.nasc)].filter(Boolean).join(' · '))}</small></div>
      <div><span>Tutor</span><b>${esc(t.nome || '—')}</b><small>${esc(t.tel || '')}</small></div>
      ${linhaPac}
    </div>
    <form class="frm anot" data-form="agObs" data-id="${a.id}">
      <label>Anotação da sessão<textarea name="obs" rows="3" placeholder="Evolução, exercícios, como o paciente reagiu…" ${pode ? '' : 'readonly'}>${esc(a.obs || '')}</textarea></label>
      ${pode ? '<button class="btn sm">Salvar anotação</button>' : ''}
    </form>
    <div class="acoes-grade">${botoes.join('')}</div>`);
};
FORM.agObs = f => { const a = byId(DB.atend, f.dataset.id); if (!a) return; a.obs = f.obs.value.trim(); save(); toast('Anotação salva.'); render(); };
ACT.agStatus = async (id, el) => {
  const a = byId(DB.atend, id), st = el.dataset.v;
  if (!a || !podeAgendarPara(a.vetId)) return;
  if (a.pacoteId && !pacote(a.pacoteId)) a.pacoteId = null;   // pacote excluído
  if (st === 'agendado' && !ativoSt(a)) {
    if (conflito(a.vetId, a.inicio, a.dur, a.id) && !await perguntar(`Nesse horário (${dataCurta(a.inicio)}, ${hora(a.inicio)}) já tem outro atendimento ou bloqueio. Reativar mesmo assim?`, 'Reativar')) return;
    if (a.pacoteId && !conta(a) && pacInfo(pacote(a.pacoteId)).livres === 0) {
      if (!await perguntar('O pacote já está todo marcado. Este atendimento volta como avulso. Continuar?', 'Continuar')) return;
      a.pacoteId = null; a.valor = (tipo(a.tipoId) || {}).valor || 0;
    }
  }
  if (st === 'faltou' && a.pacoteId && DB.config.faltaDesconta) a.desconta = true;
  else if (st === 'faltou' && a.pacoteId) {
    const r = await perguntar('Descontar esta sessão do pacote?<br><small class="mu">Se não descontar, ela fica livre para uma reposição.</small>', 'Descontar', 'Voltar', 'Não descontar');
    if (r === false) return;
    a.desconta = r === true;
  } else a.desconta = false;
  a.status = st; a.statusEm = Date.now(); a.statusPor = ME.id;
  save(); fechar(); render();
  if (st === 'atendido' && a.pacoteId && pacote(a.pacoteId)) {
    const i = pacInfo(pacote(a.pacoteId));
    toast(i.restam <= 0 ? 'Atendido. Esse pacote terminou.' : i.restam <= 2 ? `Atendido. ${i.restam === 1 ? 'Falta 1 sessão' : 'Faltam 2 sessões'} para o pacote acabar.` : 'Atendido.');
  } else toast(STATUS[st] + '.');
};
ACT.agEditar = id => {
  const a = byId(DB.atend, id); if (!a) return;
  FA = { id: a.id, animalId: a.animalId, vetId: a.vetId, tipoId: a.tipoId, data: isoD(a.inicio), hora: hora(a.inicio), dur: a.dur, pacoteId: a.pacoteId || '', valor: a.valor || 0, repetir: false, dias: [], qtd: 1, obs: a.obs || '' };
  formAg();
};
ACT.agCancelar = async id => {
  const a = byId(DB.atend, id); if (!a || !podeAgendarPara(a.vetId)) return;
  const seguintes = a.serie ? DB.atend.filter(x => x.serie === a.serie && x.id !== a.id && x.inicio > a.inicio && ativoSt(x) && podeAgendarPara(x.vetId)) : [];
  const r = await perguntar(`Cancelar o atendimento de ${esc((animal(a.animalId) || {}).nome)} em ${dataCurta(a.inicio)}, às ${hora(a.inicio)}?`,
    'Cancelar este', 'Voltar', seguintes.length ? `Este e os próximos ${seguintes.length}` : '');
  if (!r) return;
  const l = r === 'x' ? [a, ...seguintes] : [a];
  l.forEach(x => { x.status = 'cancelado'; x.statusEm = Date.now(); x.statusPor = ME.id; });
  save(); fechar(); render(); toast(l.length > 1 ? `${l.length} atendimentos cancelados.` : 'Cancelado.');
};
ACT.agExcluir = async id => {
  if (!await perguntar('Excluir este agendamento de vez? Use só para lançamentos errados. Para desmarcar, use Cancelar.', 'Excluir')) return;
  DB.atend = DB.atend.filter(x => x.id !== id); save(); fechar(); render(); toast('Excluído.');
};

/* ---------------- bloqueios ---------------- */
ACT.novoBloq = () => {
  const vs = vetsAgendaveis(); if (!vs.length) return;
  const lista = (isAdm() ? [['', 'Clínica toda']] : []).concat(vs.map(v => [v.id, v.nome]));
  modal(`<form class="frm" data-form="salvaBloq">${cabModal('Bloquear horário')}
    <p class="mu small">Folga, curso, almoço, reunião… Nesse horário a agenda avisa antes de marcar.</p>
    <div class="g2">
      <label>De quem<select name="vetId">${opts(lista, isAdm() ? '' : ME.id)}</select></label>
      <label>Data<input type="date" name="data" value="${isoD(AG.data || dia0())}" required></label>
      <label>Das<input type="time" name="de" value="12:00" required></label>
      <label>Até<input type="time" name="ate" value="13:00" required></label>
    </div>
    <label>Motivo<input name="motivo" maxlength="40" placeholder="Ex.: almoço, curso, folga"></label>
    <div class="acoes"><button type="button" class="btn" data-act="fechar">Voltar</button><button class="btn pri">Bloquear</button></div>
  </form>`);
};
FORM.salvaBloq = f => {
  const vetId = f.vetId.value || null;
  if (vetId ? !podeAgendarPara(vetId) : !isAdm()) return toast('Sem permissão para esse bloqueio.');
  const ini = quando(f.data.value, f.de.value), fim = quando(f.data.value, f.ate.value);
  if (fim <= ini) return toast('O horário final precisa ser depois do inicial.');
  DB.bloqueios.push({ id: uid(), vetId, inicio: ini, fim, motivo: f.motivo.value.trim(), criadoPor: ME.id, criadoEm: Date.now() });
  save(); fechar(); AG.data = dia0(ini); render(); toast('Horário bloqueado.');
};
ACT.verBloq = async id => {
  const b = byId(DB.bloqueios, id); if (!b) return;
  const pode = b.vetId ? podeAgendarPara(b.vetId) : isAdm();
  const quem = b.vetId ? esc((user(b.vetId) || {}).nome || '') : 'Clínica toda';
  const txt = `<b>${esc(b.motivo || 'Bloqueado')}</b><br>${quem} · ${dataCurta(b.inicio)}, das ${hora(b.inicio)} às ${hora(b.fim)}`;
  if (!pode) return perguntar(txt, 'Ok', 'Fechar');
  if (await perguntar(txt, 'Remover bloqueio', 'Fechar')) { DB.bloqueios = DB.bloqueios.filter(x => x.id !== id); save(); render(); toast('Bloqueio removido.'); }
};

/* =============================================================
   PACIENTES
   ============================================================= */
VIEWS.pacientes = () => `<div class="cab-v"><h1>Pacientes</h1><button class="btn pri" data-act="novoPaciente">${IC.mais}Paciente</button></div>
  <input class="busca grande" placeholder="Buscar por animal, tutor ou telefone" value="${esc(BUSCA)}" data-input="buscaPac" autocomplete="off">
  <div id="listaPac">${listaPac()}</div>`;
function listaPac() {
  const q = norm(BUSCA), qd = dig(BUSCA);
  const l = DB.animais.filter(a => !a.inativo).filter(a => {
    if (!q) return true;
    const t = tutor(a.tutorId) || {};
    return norm(a.nome).includes(q) || norm(t.nome).includes(q) || (qd.length >= 3 && dig(t.tel).includes(qd));
  }).sort(byNome);
  if (!l.length) return `<div class="card">${vazio(BUSCA ? 'Nenhum paciente encontrado.' : 'Nenhum paciente cadastrado ainda.')}</div>`;
  return `<div class="lista">${l.map(a => {
    const t = tutor(a.tutorId) || {}, p = pacotesAbertos(a.id)[0], pr = proximo(a.id), v = user(a.vetId);
    const i = p && pacInfo(p);
    return `<button class="item" data-act="verPac" data-id="${a.id}">
      ${avatar(a)}
      <div class="item-c"><b>${esc(a.nome)}</b><small>${espChip(a)}${a.raca ? ' ' + esc(a.raca) : ''}</small><small>Tutor: ${esc(t.nome || '—')}</small></div>
      <div class="item-d">${p ? `<span class="tag">${i.usadas}/${p.sessoes} sessões</span>` : ''}${pr ? `<small>próximo ${dataCurta(pr.inicio)} ${hora(pr.inicio)}</small>` : ''}</div>
    </button>`;
  }).join('')}</div>`;
}
INP.buscaPac = el => { BUSCA = el.value; const l = $('#listaPac'); if (l) l.innerHTML = listaPac(); };
ACT.verPac = id => { if (!animal(id)) return; PID = id; fechar(); ir('paciente'); };

VIEWS.paciente = () => {
  const a = animal(PID);
  if (!a) { VIEW = 'pacientes'; return VIEWS.pacientes(); }
  const t = tutor(a.tutorId) || {}, v = user(a.vetId);
  const irmaos = DB.animais.filter(x => x.tutorId === t.id && x.id !== a.id && !x.inativo);
  const paks = DB.pacotes.filter(p => p.animalId === a.id).sort((x, y) => (pacAberto(y) - pacAberto(x)) || y.criadoEm - x.criadoEm);
  const ats = DB.atend.filter(x => x.animalId === a.id).sort((x, y) => x.inicio - y.inicio);
  const h0 = dia0();
  const fut = ats.filter(x => x.inicio >= h0 && ativoSt(x));
  const hist = ats.filter(x => !(x.inicio >= h0 && ativoSt(x))).reverse();
  const dados = [a.raca, a.sexo, idade(a.nasc), a.peso ? fmtN(a.peso).replace(',00', '') + ' kg' : ''].filter(Boolean).join(' · ');
  return `<button class="voltar" data-act="ir" data-id="pacientes">${IC.ant}Pacientes</button>
  <div class="pac-topo">
    ${avatar(a, 'gd')}
    <div class="pac-nome"><h1>${esc(a.nome)}</h1><p class="mu">${espChip(a)} <span class="pac-d">${esc(dados)}</span></p></div>
    <div class="acoes-l">
      ${vetsAgendaveis().length ? `<button class="btn pri" data-act="agendarPac">${IC.agenda}Agendar</button>` : ''}
      <button class="btn" data-act="venderPac">${IC.pacote}Vender pacote</button>
      <button class="btn" data-act="editPac">Editar</button>
    </div>
  </div>
  <div class="g-pac">
    <section class="card">
      <h3>Tutor</h3>
      <p class="forte">${esc(t.nome || '—')}</p>
      <p class="mu">${esc(t.tel || '')}${t.email ? ' · ' + esc(t.email) : ''}</p>
      <div class="linha-b">${botaoWhats(t.tel, '', 'WhatsApp')}<button class="btn" data-act="outroAnimal" data-id="${t.id}">${IC.mais}Outro animal</button></div>
      ${irmaos.length ? `<p class="mu small">Também é tutor(a) de: ${irmaos.map(x => `<button class="lnk" data-act="verPac" data-id="${x.id}">${esc(x.nome)}</button>`).join(', ')}</p>` : ''}
    </section>
    <section class="card">
      <h3>Quadro clínico</h3>
      <p>${a.obs ? esc(a.obs).replace(/\n/g, '<br>') : '<span class="mu">Sem observações.</span>'}</p>
      <p class="mu small">Veterinária responsável: ${v ? esc(v.nome) : '—'}</p>
    </section>
    <section class="card larga">
      <h3>Pacotes</h3>
      ${paks.length ? paks.map(p => linhaPacote(p)).join('') : vazio('Nenhum pacote ainda.')}
    </section>
    <section class="card larga">
      <h3>Próximos atendimentos <span class="cont">${fut.length}</span></h3>
      ${fut.length ? `<div class="lista">${fut.map(linhaAt).join('')}</div>` : vazio('Nada marcado.')}
    </section>
    <section class="card larga">
      <h3>Histórico <span class="cont">${hist.length}</span></h3>
      ${hist.length ? `<div class="lista">${hist.map(linhaAt).join('')}</div>` : vazio('Ainda sem atendimentos.')}
    </section>
  </div>`;
};
function linhaAt(a) {
  const ti = tipo(a.tipoId) || {}, v = user(a.vetId) || {};
  return `<button class="item at" data-act="verAg" data-id="${a.id}">
    <div class="dt"><b>${dataCurta(a.inicio)}</b><small>${hora(a.inicio)}</small></div>
    <div class="item-c"><b>${esc(ti.nome || '')}${a.pacoteId ? ` <span class="mu">· ${sessaoNum(a)}</span>` : ''}</b><small><i class="pt" style="background:${v.cor}"></i>${esc(curto(v.nome))}</small>${a.obs ? `<small class="obs">${esc(a.obs)}</small>` : ''}</div>
    <span class="st st-${a.status}">${STATUS[a.status]}</span>
  </button>`;
}
function linhaPacote(p, comAnimal) {
  const i = pacInfo(p), v = user(p.vetId) || {}, an = animal(p.animalId) || {};
  const venc = p.validade && !p.encerrado && i.restam > 0 ? (p.validade < Date.now() ? ' · <span class="neg">vencido</span>' : ` · vence ${dataCurta(p.validade)}`) : '';
  const fim = p.encerrado || i.restam <= 0;
  return `<button class="pk ${fim ? 'fim' : ''}" data-act="verPacote" data-id="${p.id}">
    <div class="pk-c">
      ${comAnimal ? `<b><span class="esp-in">${espIc(an.especie)}${esc(an.nome)}</span>${fim ? ' <span class="tag cinza">encerrado</span>' : i.restam <= 2 ? ' <span class="tag alerta">acabando</span>' : ''}</b><span class="pk-n">${esc(p.nome)}</span>` : `<b>${esc(p.nome)}${fim ? ' <span class="tag cinza">encerrado</span>' : i.restam <= 2 ? ' <span class="tag alerta">acabando</span>' : ''}</b>`}
      <small><i class="pt" style="background:${v.cor}"></i>${esc(curto(v.nome))} · desde ${dataCurta(p.criadoEm)}${venc}</small>
      ${patinhas(p, i)}
      <small>${i.usadas} ${i.usadas === 1 ? 'feita' : 'feitas'} · ${i.marcadas} ${i.marcadas === 1 ? 'marcada' : 'marcadas'} · ${i.livres} a marcar</small>
    </div>
    <div class="pk-v"><b>${R(p.valor)}</b><small class="${i.falta > 0.009 ? 'neg' : 'pos'}">${i.falta > 0.009 ? (i.pago ? 'falta ' + R(i.falta) : 'a receber') : 'pago'}</small></div>
  </button>`;
}
ACT.agendarPac = () => { const p = pacotesAbertos(PID).find(x => pacInfo(x).livres > 0); novoAg({ animalId: PID, pacoteId: p ? p.id : '', data: isoD(dia0()) }); };
ACT.venderPac = () => venderPacote(PID);

/* cadastro de paciente (animal + tutor) */
let PAC_VOLTA = '';
function formPaciente(a, tutorFixo) {
  const t = a ? tutor(a.tutorId) || {} : tutorFixo ? tutor(tutorFixo) || {} : {};
  const fixo = !a && tutorFixo;
  modal(`<form class="frm" data-form="salvaPac" data-id="${a ? a.id : ''}" data-tutor="${fixo ? t.id : ''}">
    ${cabModal(a ? 'Editar paciente' : 'Novo paciente')}
    <h4>Animal</h4>
    <div class="campo"><span>Espécie</span><div class="especies">${ESPECIES.map(e => `<label class="espc"><input type="radio" name="especie" value="${e}" ${(a ? espNome(a.especie) : 'Cachorro') === e ? 'checked' : ''}><span>${espIc(e)}${e}</span></label>`).join('')}</div></div>
    <div class="g2">
      <label>Nome<input name="nome" value="${esc(a ? a.nome : '')}" required maxlength="40"></label>
      <label>Raça<input name="raca" value="${esc(a ? a.raca : '')}" maxlength="40" placeholder="SRD"></label>
      <label>Sexo<select name="sexo">${opts([['', '—'], 'Macho', 'Fêmea'], a ? a.sexo : '')}</select></label>
      <label>Nascimento (aprox.)<input type="date" name="nasc" value="${esc(a ? a.nasc || '' : '')}"></label>
      <label>Peso (kg)<input name="peso" inputmode="decimal" value="${a && a.peso ? fmtN(a.peso) : ''}"></label>
    </div>
    <label>Veterinária responsável<select name="vetId">${opts([['', '—']].concat(vetOpts(a ? a.vetId : '', vets())), a ? a.vetId : (ME.role === 'vet' ? ME.id : ''))}</select></label>
    <label>Quadro clínico<textarea name="obs" rows="3" placeholder="Diagnóstico, cirurgia, limitações, cuidados…">${esc(a ? a.obs || '' : '')}</textarea></label>
    <h4>Tutor</h4>
    <div class="g2">
      <label>Nome<input name="tnome" value="${esc(t.nome || '')}" required maxlength="60" ${fixo ? 'readonly' : ''}></label>
      <label>WhatsApp<input name="ttel" value="${esc(t.tel || '')}" inputmode="tel" placeholder="(43) 99999-9999" maxlength="20" ${fixo ? 'readonly' : ''}></label>
    </div>
    <label>E-mail (opcional)<input type="email" name="temail" value="${esc(t.email || '')}" maxlength="80" ${fixo ? 'readonly' : ''}></label>
    ${a && isAdm() ? `<label class="chk"><input type="checkbox" name="inativo" ${a.inativo ? 'checked' : ''}> Arquivar paciente (some da lista)</label>` : ''}
    <div class="acoes"><button type="button" class="btn" data-act="${PAC_VOLTA === 'fa' ? 'voltaAg' : PAC_VOLTA === 'fp' ? 'voltaFp' : 'fechar'}">Voltar</button><button class="btn pri">Salvar</button></div>
  </form>`);
}
ACT.novoPaciente = alvo => { PAC_VOLTA = alvo || ''; formPaciente(); };
ACT.voltaAg = () => { PAC_VOLTA = ''; formAg(); };
ACT.voltaFp = () => { PAC_VOLTA = ''; formPacote(); };
ACT.editPac = () => { PAC_VOLTA = ''; formPaciente(animal(PID)); };
ACT.outroAnimal = tid => { PAC_VOLTA = ''; formPaciente(null, tid); };
FORM.salvaPac = f => {
  const nome = f.nome.value.trim(), tnome = f.tnome.value.trim(), tel = f.ttel.value.trim();
  if (!nome || !tnome) return toast('Preencha o nome do animal e do tutor.');
  let a = f.dataset.id && animal(f.dataset.id), t;
  let peloTel = false;
  if (f.dataset.tutor) t = tutor(f.dataset.tutor);
  else if (a) { t = tutor(a.tutorId); }
  else { t = DB.tutores.find(x => dig(tel).length >= 10 && dig(x.tel) === dig(tel)) || null; peloTel = !!t; }
  if (!t) { t = { id: uid(), nome: tnome, tel, email: '', criadoEm: Date.now() }; DB.tutores.push(t); }
  if (peloTel) { if (!t.email && f.temail.value.trim()) t.email = f.temail.value.trim(); }   // tutor já cadastrado: não sobrescreve
  else if (!f.dataset.tutor) Object.assign(t, { nome: tnome, tel, email: f.temail.value.trim() });
  const dados = { nome, especie: f.especie.value, raca: f.raca.value.trim(), sexo: f.sexo.value, nasc: f.nasc.value, peso: num(f.peso.value) || 0, vetId: f.vetId.value, obs: f.obs.value.trim(), tutorId: t.id };
  if (a) { Object.assign(a, dados); if (f.inativo) a.inativo = f.inativo.checked; }
  else { a = Object.assign({ id: uid(), criadoEm: Date.now(), criadoPor: ME.id }, dados); DB.animais.push(a); }
  save();
  if (PAC_VOLTA === 'fa') { PAC_VOLTA = ''; faAnimal(a.id); formAg(); return; }
  if (PAC_VOLTA === 'fp') { PAC_VOLTA = ''; FP.animalId = a.id; fpAnimal(); formPacote(); return; }
  fechar(); PID = a.id; ir('paciente'); toast('Paciente salvo.');
};

/* =============================================================
   PACOTES
   ============================================================= */
VIEWS.pacotes = () => {
  const all = DB.pacotes.map(p => ({ p, i: pacInfo(p) }));
  const F = {
    andamento: x => !x.p.encerrado && x.i.restam > 0,
    acabando: x => !x.p.encerrado && x.i.restam > 0 && x.i.restam <= 2,
    receber: x => x.i.falta > 0.009,
    encerrados: x => x.p.encerrado || x.i.restam <= 0
  };
  const N = { andamento: 'Em andamento', acabando: 'Acabando', receber: 'A receber', encerrados: 'Encerrados' };
  const l = all.filter(F[PF]).sort((a, b) => byNome(animal(a.p.animalId) || { nome: '' }, animal(b.p.animalId) || { nome: '' }));
  const totRec = all.filter(F.receber).reduce((s, x) => s + x.i.falta, 0);
  return `<div class="cab-v"><h1>Pacotes</h1><button class="btn pri" data-act="venderPac0">${IC.mais}Vender pacote</button></div>
    <div class="seg larga">${Object.keys(N).map(k => `<button data-act="pf" data-id="${k}" class="${PF === k ? 'on' : ''}">${N[k]} <span>${all.filter(F[k]).length}</span></button>`).join('')}</div>
    ${PF === 'receber' && totRec > 0 ? `<p class="resumo-l">Total a receber: <b>${R(totRec)}</b></p>` : ''}
    <div class="lista-pk">${l.length ? l.map(x => linhaPacote(x.p, true)).join('') : `<div class="card">${vazio('Nada por aqui.')}</div>`}</div>`;
};
ACT.pf = k => { PF = k; ANIMA = true; render(); };
ACT.venderPac0 = () => venderPacote('');
function venderPacote(animalId, voltarAg) {
  const m = DB.modelos.filter(x => x.ativo)[0];
  FP = { animalId, modeloId: m ? m.id : '', vetId: '', sessoes: m ? m.sessoes : 10, valor: m ? m.valor : 0, validade: '', recebido: 0, forma: 'PIX', agendar: true, voltarAg };
  if (m && m.validadeDias) FP.validade = isoD(addDias(dia0(), m.validadeDias));
  fpAnimal(); formPacote();
}
function fpAnimal() {
  const a = FP.animalId && animal(FP.animalId);
  const vs = vets();
  if (!FP.vetFixo) FP.vetId = (a && a.vetId && vs.some(v => v.id === a.vetId) ? a.vetId : ME.role === 'vet' ? ME.id : vs[0] ? vs[0].id : '');
}
function formPacote() {
  const an = FP.animalId && animal(FP.animalId);
  modal(`<form class="frm" data-form="salvaPacote">${cabModal('Vender pacote')}
    <div class="campo"><span>Paciente</span>${an ? pacienteEscolhido(an, 'fpTroca') : buscaAnimal('fp')}</div>
    <div class="g2">
      <label>Modelo<select name="modeloId" data-change="fp">${opts([['', 'Personalizado']].concat(DB.modelos.filter(x => x.ativo).map(x => [x.id, `${x.nome}${x.valor ? ' · ' + R(x.valor) : ''}`])), FP.modeloId)}</select></label>
      <label>Veterinária responsável<select name="vetId" data-change="fp">${opts(vetOpts(FP.vetId, vets()), FP.vetId)}</select></label>
      <label>Sessões<input type="number" name="sessoes" min="1" max="100" value="${FP.sessoes}" data-change="fp" required></label>
      <label>Valor do pacote<input name="valor" inputmode="decimal" value="${fmtN(FP.valor)}" data-change="fp"></label>
      <label>Validade (opcional)<input type="date" name="validade" value="${FP.validade}" data-change="fp"></label>
    </div>
    ${podeCaixa() ? `<div class="receb"><h4>Pagamento agora</h4><div class="g2">
      <label>Valor recebido<input name="recebido" inputmode="decimal" value="${fmtN(FP.recebido)}" data-change="fp"></label>
      <label>Forma<select name="forma" data-change="fp">${opts(FORMAS, FP.forma)}</select></label></div>
      <p class="mu small">Deixe 0 se for pagar depois; o pacote fica em “a receber”.</p></div>` : '<p class="mu small">O pagamento é lançado pela administração no caixa.</p>'}
    ${vetsAgendaveis().length ? `<label class="chk"><input type="checkbox" name="agendar" data-change="fp" ${FP.agendar ? 'checked' : ''}> Agendar as sessões em seguida</label>` : ''}
    <div class="acoes"><button type="button" class="btn" data-act="${FP.voltarAg ? 'fpVoltaAg' : 'fechar'}">Voltar</button><button class="btn pri">Salvar pacote</button></div>
  </form>`);
}
CHG.fp = el => {
  FP[el.name] = el.type === 'checkbox' ? el.checked : el.value;
  if (el.name === 'vetId') FP.vetFixo = true;
  if (el.name === 'modeloId') {
    const m = byId(DB.modelos, FP.modeloId);
    if (m) { FP.sessoes = m.sessoes; FP.valor = m.valor; FP.validade = m.validadeDias ? isoD(addDias(dia0(), m.validadeDias)) : ''; }
    formPacote();
  }
  if (el.name === 'valor' || el.name === 'recebido') FP[el.name] = num(FP[el.name]);
};
ACT.fpTroca = () => { FP.animalId = ''; formPacote(); };
FORM.salvaPacote = f => {
  if (!FP.animalId) return toast('Escolha o paciente.');
  const sess = parseInt(f.sessoes.value, 10);
  if (!(sess >= 1)) return toast('Informe a quantidade de sessões.');
  const m = byId(DB.modelos, f.modeloId.value);
  const p = {
    id: uid(), animalId: FP.animalId, vetId: f.vetId.value, nome: m && m.sessoes === sess ? m.nome : `Pacote ${sess} ${sess === 1 ? 'sessão' : 'sessões'}`,
    sessoes: sess, valor: num(f.valor.value), validade: f.validade.value ? fromIso(f.validade.value) + 864e5 - 1 : null,
    encerrado: false, criadoEm: Date.now(), criadoPor: ME.id
  };
  DB.pacotes.push(p);
  const rec = f.recebido ? num(f.recebido.value) : 0;
  if (rec > 0 && podeCaixa()) lancar('E', Math.min(rec, p.valor || rec), f.forma.value, `${p.nome} · ${(animal(p.animalId) || {}).nome}`, { k: 'pacote', id: p.id }, p.vetId, p.animalId);
  save();
  toast('Pacote salvo.');
  if (FP.voltarAg) { FA = FP.voltarAg; FA.pacoteId = ''; faAnimal(FA.animalId, p.id); formAg(); return; }
  if (f.agendar && f.agendar.checked) {
    const vs = vetsAgendaveis(), sessT = tiposAtivos().find(t => t.usaPacote), d0 = proxInicio();
    novoAg({ animalId: p.animalId, pacoteId: p.id, vetId: vs.some(v => v.id === p.vetId) ? p.vetId : undefined, tipoId: sessT ? sessT.id : undefined, dur: sessT ? sessT.dur : 45, repetir: true, dias: [new Date(d0).getDay() || 1], data: isoD(d0), hora: '08:00' });
    return;
  }
  fechar(); render();
};
ACT.verPacote = id => {
  const p = pacote(id); if (!p) return;
  const i = pacInfo(p), an = animal(p.animalId) || {}, v = user(p.vetId) || {};
  const fim = p.encerrado || i.restam <= 0;
  modal(`${cabModal(esc(p.nome), esc(an.nome) + ' · ' + esc(curto(v.nome)))}
    ${patinhas(p, i)}
    <div class="kv">
      <div><span>Sessões</span><b>${i.usadas} de ${p.sessoes} feitas</b><small>${i.marcadas} marcadas · ${i.livres} a marcar</small></div>
      <div><span>Valor</span><b>${R(p.valor)}</b><small class="${i.falta > 0.009 ? 'neg' : 'pos'}">${i.falta > 0.009 ? `pago ${R(i.pago)} · falta ${R(i.falta)}` : 'pago'}</small></div>
      <div><span>Vendido em</span><b>${dataMedia(p.criadoEm)}</b>${p.validade ? `<small>validade ${dataMedia(p.validade)}</small>` : ''}</div>
    </div>
    <h4>Sessões</h4>
    ${i.lista.length ? `<div class="lista">${i.lista.map(linhaAt).join('')}</div>` : vazio('Nenhuma sessão marcada ainda.')}
    <div class="acoes-grade">
      ${!fim && i.livres > 0 && vetsAgendaveis().length ? `<button class="btn pri" data-act="pacAgendar" data-id="${p.id}">${IC.agenda}Agendar sessões</button>` : ''}
      ${i.falta > 0.009 && podeCaixa() ? `<button class="btn" data-act="receber" data-id="pacote:${p.id}">Receber ${R(i.falta)}</button>` : ''}
      <button class="btn" data-act="pacRenovar" data-id="${p.id}">Renovar</button>
      ${isAdm() ? `<button class="btn" data-act="pacEditar" data-id="${p.id}">Editar</button>` : ''}
      ${!podeAgendarPara(p.vetId) ? '' : !fim ? `<button class="btn" data-act="pacEncerrar" data-id="${p.id}">Encerrar</button>` : p.encerrado ? `<button class="btn" data-act="pacEncerrar" data-id="${p.id}">Reabrir</button>` : ''}
      <button class="btn" data-act="verPac" data-id="${an.id}">Ficha do paciente</button>
    </div>`);
};
ACT.pacAgendar = id => { const p = pacote(id); const s = tiposAtivos().find(t => t.usaPacote); const vs = vetsAgendaveis(), d0 = proxInicio(); novoAg({ animalId: p.animalId, pacoteId: p.id, vetId: vs.some(v => v.id === p.vetId) ? p.vetId : undefined, tipoId: s ? s.id : undefined, dur: s ? s.dur : 45, repetir: true, dias: [new Date(d0).getDay() || 1], data: isoD(d0), hora: '08:00' }); };
/* primeira sessão sugerida: hoje se ainda não passou das 8h, senão amanhã */
function proxInicio() { return new Date().getHours() < 8 ? dia0() : addDias(dia0(), 1); }
ACT.pacRenovar = id => {
  const p = pacote(id);
  FP = { animalId: p.animalId, modeloId: (DB.modelos.find(m => m.sessoes === p.sessoes && m.ativo) || {}).id || '', vetId: p.vetId, vetFixo: true, sessoes: p.sessoes, valor: p.valor, validade: '', recebido: 0, forma: 'PIX', agendar: true };
  formPacote();
};
ACT.pacEncerrar = async id => {
  const p = pacote(id); if (!p || !podeAgendarPara(p.vetId)) return;
  const i = pacInfo(p);
  if (!p.encerrado) {
    if (!await perguntar(`Encerrar o ${esc(p.nome)}?${i.marcadas ? ` As ${i.marcadas} sessões já marcadas continuam na agenda.` : ''}${i.restam > 0 ? ` Sobram ${i.restam} sem usar.` : ''}`, 'Encerrar')) return;
    p.encerrado = true; p.encerradoEm = Date.now();
  } else p.encerrado = false;
  save(); ACT.verPacote(id); render();
};
ACT.pacEditar = id => {
  const p = pacote(id);
  modal(`<form class="frm" data-form="salvaPacEd" data-id="${p.id}">${cabModal('Editar pacote')}
    <div class="g2">
      <label>Nome<input name="nome" value="${esc(p.nome)}" required></label>
      <label>Veterinária<select name="vetId">${opts(vetOpts(p.vetId, vets()), p.vetId)}</select></label>
      <label>Sessões<input type="number" name="sessoes" min="1" max="100" value="${p.sessoes}"></label>
      <label>Valor<input name="valor" inputmode="decimal" value="${fmtN(p.valor)}"></label>
      <label>Validade<input type="date" name="validade" value="${p.validade ? isoD(p.validade) : ''}"></label>
    </div>
    <div class="acoes">${!DB.atend.some(a => a.pacoteId === p.id) && !pagoRef('pacote', p.id) ? `<button type="button" class="btn perigo" data-act="pacExcluir" data-id="${p.id}">Excluir</button>` : ''}<button type="button" class="btn" data-act="verPacote" data-id="${p.id}">Voltar</button><button class="btn pri">Salvar</button></div>
  </form>`);
};
FORM.salvaPacEd = f => {
  const p = pacote(f.dataset.id);
  Object.assign(p, { nome: f.nome.value.trim() || p.nome, vetId: f.vetId.value, sessoes: Math.max(1, parseInt(f.sessoes.value, 10) || p.sessoes), valor: num(f.valor.value), validade: f.validade.value ? fromIso(f.validade.value) + 864e5 - 1 : null });
  save(); ACT.verPacote(p.id); render(); toast('Pacote atualizado.');
};
ACT.pacExcluir = async id => {
  if (!await perguntar('Excluir este pacote?', 'Excluir')) return;
  DB.pacotes = DB.pacotes.filter(p => p.id !== id);
  DB.atend.forEach(a => { if (a.pacoteId === id) a.pacoteId = null; });
  save(); fechar(); render();
};

/* =============================================================
   CAIXA
   ============================================================= */
function lancar(tipoM, valor, forma, desc, ref, vetId, animalId, ts, cat) {
  DB.caixa.push({ id: uid(), ts: ts || Date.now(), tipo: tipoM, valor: r2(valor), forma, desc, ref: ref || null, vetId: vetId || null, animalId: animalId || null, cat: cat || '', uid: ME ? ME.id : null });
}
function periodo() {
  const h = dia0();
  if (CP.p === 'hoje') return [h, addDias(h, 1), dataLonga(h)];
  if (CP.p === 'semana') { const s = semana0(h); return [s, addDias(s, 7), 'Esta semana']; }
  if (CP.p === 'mes') { const d = new Date(h); return [new Date(d.getFullYear(), d.getMonth(), 1).getTime(), new Date(d.getFullYear(), d.getMonth() + 1, 1).getTime(), cap(d.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' }))]; }
  const de = fromIso(CP.de) || h, ate = CP.ate ? addDias(fromIso(CP.ate), 1) : addDias(h, 1);
  return [de, ate, `${dataCurta(de)} a ${dataCurta(addDias(ate, -1))}`];
}
function aReceber() {
  const l = [];
  DB.pacotes.forEach(p => { const i = pacInfo(p); if (i.falta > 0.009) l.push({ k: 'pacote', id: p.id, desc: p.nome, an: (animal(p.animalId) || {}).nome, valor: i.falta, ts: p.criadoEm }); });
  DB.atend.filter(a => !a.pacoteId && a.status === 'atendido').forEach(a => { const f = faltaAt(a); if (f > 0.009) l.push({ k: 'atend', id: a.id, desc: `${(tipo(a.tipoId) || {}).nome} em ${dataCurta(a.inicio)}`, an: (animal(a.animalId) || {}).nome, valor: f, ts: a.inicio }); });
  return l.sort((a, b) => a.ts - b.ts);
}
VIEWS.caixa = () => {
  const [de, ate, nome] = periodo();
  const l = DB.caixa.filter(m => m.ts >= de && m.ts < ate).sort((a, b) => b.ts - a.ts);
  const E = l.filter(m => m.tipo === 'E'), S = l.filter(m => m.tipo === 'S');
  const tE = E.reduce((s, m) => s + m.valor, 0), tS = S.reduce((s, m) => s + m.valor, 0);
  const formas = FORMAS.map(f => [f, E.filter(m => m.forma === f).reduce((s, m) => s + m.valor, 0)]).filter(x => x[1]);
  const porVet = vets().map(v => [v, E.filter(m => m.vetId === v.id).reduce((s, m) => s + m.valor, 0)]);
  const semVet = E.filter(m => !m.vetId || !vets().some(v => v.id === m.vetId)).reduce((s, m) => s + m.valor, 0);
  const rec = aReceber(), tRec = rec.reduce((s, x) => s + x.valor, 0);
  const barra = (v, max) => `<span class="mb"><i style="width:${max ? Math.max(2, v / max * 100) : 0}%"></i></span>`;
  const maxF = Math.max(0, ...formas.map(x => x[1])), maxV = Math.max(semVet, ...porVet.map(x => x[1]));
  return `<div class="cab-v"><h1>Caixa</h1><div class="acoes-l"><button class="btn" data-act="lanc" data-id="S">− Saída</button><button class="btn pri" data-act="lanc" data-id="E">${IC.mais}Entrada</button></div></div>
    <div class="per">
      <div class="seg">${[['hoje', 'Hoje'], ['semana', 'Semana'], ['mes', 'Mês'], ['periodo', 'Período']].map(([k, t]) => `<button data-act="cp" data-id="${k}" class="${CP.p === k ? 'on' : ''}">${t}</button>`).join('')}</div>
      ${CP.p === 'periodo' ? `<div class="datas"><input type="date" value="${CP.de}" data-change="cpDe"><span>até</span><input type="date" value="${CP.ate}" data-change="cpAte"></div>` : `<span class="mu">${nome}</span>`}
    </div>
    <div class="totais">
      <div class="tot"><span>Entrou</span><b class="pos">${R(tE)}</b><small>${E.length} ${E.length === 1 ? 'lançamento' : 'lançamentos'}</small></div>
      <div class="tot"><span>Saiu</span><b class="neg">${R(tS)}</b><small>${S.length} ${S.length === 1 ? 'lançamento' : 'lançamentos'}</small></div>
      <div class="tot"><span>Saldo</span><b>${R(tE - tS)}</b><small>${nome}</small></div>
      <div class="tot"><span>A receber</span><b>${R(tRec)}</b><small>todos os períodos</small></div>
    </div>
    <div class="g-cx">
      <section class="card"><h3>Entradas por forma</h3>${formas.length ? `<div class="tab-b">${formas.map(([f, v]) => `<div><span>${f}</span>${barra(v, maxF)}<b>${R(v)}</b></div>`).join('')}</div>` : vazio('Nenhuma entrada.')}</section>
      <section class="card"><h3>Entradas por veterinária</h3>${tE ? `<div class="tab-b">${porVet.map(([v, s]) => `<div><span><i class="pt" style="background:${v.cor}"></i>${esc(curto(v.nome))}</span>${barra(s, maxV)}<b>${R(s)}</b></div>`).join('')}${semVet ? `<div><span>Sem veterinária</span>${barra(semVet, maxV)}<b>${R(semVet)}</b></div>` : ''}</div>` : vazio('Nenhuma entrada.')}</section>
      <section class="card larga"><h3>A receber <span class="cont">${rec.length}</span></h3>
        ${rec.length ? `<div class="lista">${rec.map(x => `<div class="item"><div class="item-c"><b>${esc(x.an || '')} · ${esc(x.desc)}</b><small>desde ${dataCurta(x.ts)}</small></div><button class="btn sm" data-act="receber" data-id="${x.k}:${x.id}">Receber ${R(x.valor)}</button></div>`).join('')}</div>` : vazio('Nada pendente.')}
      </section>
      <section class="card larga"><h3>Lançamentos · ${esc(nome)}</h3>
        ${l.length ? `<div class="lista">${l.map(m => `<div class="item lanc">
          <div class="dt"><b>${dataCurta(m.ts)}</b><small>${hora(m.ts)}</small></div>
          <div class="item-c"><b>${esc(m.desc || (m.tipo === 'E' ? 'Entrada' : 'Saída'))}</b><small>${esc(m.forma || '')}${m.cat ? ' · ' + esc(m.cat) : ''}${m.uid && user(m.uid) ? ' · lançado por ' + esc(curto(user(m.uid).nome)) : ''}</small></div>
          <b class="${m.tipo === 'E' ? 'pos' : 'neg'}">${m.tipo === 'E' ? '+' : '−'} ${R(m.valor)}</b>
          ${isAdm() ? `<button class="ic sm" data-act="lancExcluir" data-id="${m.id}" aria-label="Excluir lançamento">${IC.x}</button>` : ''}
        </div>`).join('')}</div>` : vazio('Nenhum lançamento nesse período.')}
      </section>
    </div>`;
};
ACT.cp = k => { CP.p = k; if (k === 'periodo' && !CP.de) { CP.de = isoD(addDias(dia0(), -30)); CP.ate = isoD(dia0()); } render(); };
CHG.cpDe = el => { CP.de = el.value; render(); };
CHG.cpAte = el => { CP.ate = el.value; render(); };
ACT.receber = ref => {
  if (!podeCaixa()) return;
  const [k, id] = ref.split(':');
  let desc, valor, vetId, animalId;
  if (k === 'pacote') { const p = pacote(id); valor = pacInfo(p).falta; desc = `${p.nome} · ${(animal(p.animalId) || {}).nome}`; vetId = p.vetId; animalId = p.animalId; }
  else { const a = byId(DB.atend, id); valor = faltaAt(a); desc = `${(tipo(a.tipoId) || {}).nome} · ${(animal(a.animalId) || {}).nome}`; vetId = a.vetId; animalId = a.animalId; }
  modal(`<form class="frm" data-form="salvaReceb" data-k="${k}" data-id="${id}">${cabModal('Receber', esc(desc))}
    <div class="g2">
      <label>Valor<input name="valor" inputmode="decimal" value="${fmtN(valor)}" required></label>
      <label>Forma<select name="forma">${opts(FORMAS, 'PIX')}</select></label>
    </div>
    <p class="mu small">Em aberto: ${R(valor)}. Pode receber uma parte agora e o resto depois.</p>
    <div class="acoes"><button type="button" class="btn" data-act="fechar">Voltar</button><button class="btn pri">Confirmar recebimento</button></div>
  </form>`);
  FORM.salvaReceb = async f => {
    const v = num(f.valor.value);
    if (v <= 0) return toast('Informe o valor.');
    if (v > valor + 0.009 && !await perguntar(`O valor (${R(v)}) é maior que o que está em aberto (${R(valor)}). Receber mesmo assim?`, 'Receber')) return;
    lancar('E', v, f.forma.value, desc, { k, id }, vetId, animalId);
    save(); fechar(); render(); toast(`${R(v)} recebido.`);
  };
};
ACT.lanc = tipoM => {
  modal(`<form class="frm" data-form="salvaLanc" data-tipo="${tipoM}">${cabModal(tipoM === 'E' ? 'Nova entrada' : 'Nova saída')}
    <label>Descrição<input name="desc" required maxlength="80" placeholder="${tipoM === 'E' ? 'Ex.: banho terapêutico avulso' : 'Ex.: material de fisioterapia'}"></label>
    <div class="g2">
      <label>Valor<input name="valor" inputmode="decimal" required></label>
      <label>Forma<select name="forma">${opts(FORMAS, 'PIX')}</select></label>
      ${tipoM === 'S' ? `<label>Tipo<select name="cat">${opts(CAT_SAI)}</select></label>` : `<label>Veterinária (opcional)<select name="vetId">${opts([['', '—']].concat(vets().map(v => [v.id, v.nome])))}</select></label>`}
      <label>Data<input type="date" name="data" value="${isoD(dia0())}" max="${isoD(dia0())}"></label>
    </div>
    <div class="acoes"><button type="button" class="btn" data-act="fechar">Voltar</button><button class="btn pri">Lançar</button></div>
  </form>`);
};
FORM.salvaLanc = f => {
  const v = num(f.valor.value); if (v <= 0) return toast('Informe o valor.');
  const d = f.data.value ? fromIso(f.data.value) : dia0();
  const ts = d === dia0() ? Date.now() : d + 12 * 36e5;
  lancar(f.dataset.tipo, v, f.forma.value, f.desc.value.trim(), null, f.vetId ? f.vetId.value : null, null, ts, f.cat ? f.cat.value : '');
  save(); fechar(); render(); toast('Lançado.');
};
ACT.lancExcluir = async id => {
  const m = byId(DB.caixa, id);
  if (!await perguntar(`Excluir o lançamento “${esc(m.desc)}” de ${R(m.valor)}?`, 'Excluir')) return;
  DB.caixa = DB.caixa.filter(x => x.id !== id); save(); render(); toast('Lançamento excluído.');
};

/* =============================================================
   AJUSTES
   ============================================================= */
VIEWS.ajustes = () => {
  const c = DB.config;
  const sim = b => b ? '<span class="pos">sim</span>' : '<span class="mu">não</span>';
  return `<div class="cab-v"><h1>Ajustes</h1></div>
  <div class="g-aj">
    ${isAdm() ? `
    <section class="card larga"><div class="cab-s"><h3>Equipe</h3><button class="btn sm" data-act="formUser">${IC.mais}Pessoa</button></div>
      <div class="lista">${DB.users.map(u => `<button class="item" data-act="formUser" data-id="${u.id}">
        <div class="av" style="--c:${u.cor}">${esc(u.nome.charAt(0))}</div>
        <div class="item-c"><b>${esc(u.nome)}</b><small>${FUNCOES[u.role]}${u.atende ? ' · aparece na agenda' : ''}${u.ativo ? '' : ' · <span class="neg">desativado</span>'}</small></div></button>`).join('')}</div>
    </section>
    <section class="card"><div class="cab-s"><h3>Atendimentos</h3><button class="btn sm" data-act="formTipo">${IC.mais}Tipo</button></div>
      <div class="lista">${DB.tipos.map(t => `<button class="item" data-act="formTipo" data-id="${t.id}"><div class="item-c"><b>${esc(t.nome)}</b><small>${t.dur} min${t.usaPacote ? ' · conta no pacote' : ''}${t.ativo ? '' : ' · inativo'}</small></div><b>${t.valor ? R(t.valor) : '<span class="mu">—</span>'}</b></button>`).join('')}</div>
    </section>
    <section class="card"><div class="cab-s"><h3>Modelos de pacote</h3><button class="btn sm" data-act="formModelo">${IC.mais}Modelo</button></div>
      <div class="lista">${DB.modelos.map(m => `<button class="item" data-act="formModelo" data-id="${m.id}"><div class="item-c"><b>${esc(m.nome)}</b><small>${m.sessoes} sessões${m.validadeDias ? ` · validade ${m.validadeDias} dias` : ''}${m.ativo ? '' : ' · inativo'}</small></div><b>${m.valor ? R(m.valor) : '<span class="mu">—</span>'}</b></button>`).join('')}</div>
    </section>
    <section class="card larga"><div class="cab-s"><h3>Clínica e permissões</h3><button class="btn sm" data-act="formClinica">Editar</button></div>
      <div class="kv">
        <div><span>Horário da agenda</span><b>${hm(c.abre * 60)} às ${hm(c.fecha * 60)}</b><small>${c.dias.slice().sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7)).map(d => DIAS[d]).join(', ')}</small></div>
        <div><span>Veterinária vê o caixa</span><b>${sim(c.vetCaixa)}</b></div>
        <div><span>Falta desconta do pacote</span><b>${c.faltaDesconta ? 'sim, por padrão' : 'pergunta na hora'}</b></div>
      </div>
    </section>
    <section class="card"><h3>Backup</h3>
      <p class="mu small">Os dados ficam neste navegador. Baixe uma cópia de vez em quando.</p>
      <div class="linha-b"><button class="btn" data-act="backup">Baixar backup</button><label class="btn">Restaurar<input type="file" accept=".json,application/json" data-change="restaurar" hidden></label></div>
    </section>` : `
    <section class="card larga"><h3>O que você pode fazer</h3>
      <ul class="pontos">
        <li>Ver e organizar a sua agenda (as agendas das outras ficam só com a administração).</li>
        <li>Agendar, remarcar, cancelar e bloquear horários na sua agenda.</li>
        <li>Cadastrar pacientes, vender pacotes e anotar as sessões.</li>
        <li>${c.vetCaixa ? 'Ver e lançar no caixa.' : 'O caixa fica com a administração.'}</li>
      </ul>
    </section>`}
    <section class="card"><h3>Meu acesso</h3><p class="mu small">${esc(ME.nome)} · ${FUNCOES[ME.role]}</p><div class="linha-b"><button class="btn" data-act="formCodigo">${IC.cadeado}Trocar meu código</button><button class="btn" data-act="sair">${IC.sair}Sair</button></div></section>
  </div>`;
};
ACT.formUser = id => {
  const u = id ? user(id) : null;
  const cor = u ? u.cor : CORES.find(c => !DB.users.some(x => x.cor === c)) || CORES[0];
  modal(`<form class="frm" data-form="salvaUser" data-id="${u ? u.id : ''}">${cabModal(u ? 'Editar pessoa' : 'Nova pessoa')}
    <label>Nome<input name="nome" value="${esc(u ? u.nome : '')}" required maxlength="60" placeholder="Ex.: Dra. Fulana"></label>
    <div class="g2">
      <label>Perfil<select name="role">${opts([['vet', 'Veterinária'], ['adm', 'Administração']], u ? u.role : 'vet')}</select></label>
      <label>${u ? 'Novo código (opcional)' : 'Código (6 números)'}<input name="cod" inputmode="numeric" pattern="\\d{6}" maxlength="6" ${u ? '' : 'required'} autocomplete="off"></label>
    </div>
    <p class="mu small"><b>Veterinária</b>: vê e organiza só a própria agenda. <b>Administração</b>: faz tudo, inclusive caixa e ajustes.</p>
    <label class="chk"><input type="checkbox" name="atende" ${!u || u.atende ? 'checked' : ''}> Atende (aparece como coluna na agenda)</label>
    <div class="campo"><span>Cor na agenda</span><div class="cores">${CORES.map(c => `<label><input type="radio" name="cor" value="${c}" ${c === cor ? 'checked' : ''}><i style="background:${c}"></i></label>`).join('')}</div></div>
    ${u && u.id !== ME.id ? `<label class="chk"><input type="checkbox" name="ativo" ${u.ativo ? 'checked' : ''}> Acesso ativo</label>` : ''}
    <div class="acoes"><button type="button" class="btn" data-act="fechar">Voltar</button><button class="btn pri">Salvar</button></div>
  </form>`);
};
FORM.salvaUser = f => {
  const u = f.dataset.id ? user(f.dataset.id) : null;
  const nome = f.nome.value.trim(), role = f.role.value, cod = f.cod.value.trim();
  const atende = role === 'vet' ? true : f.atende.checked;
  const ativo = f.ativo ? f.ativo.checked : true;
  if (cod && !/^\d{6}$/.test(cod)) return toast('O código precisa ter 6 números.');
  if (cod && DB.users.some(x => x !== u && confere(cod, x))) return toast('Esse código já é de outra pessoa. Escolha outro.');
  const admsAtivos = DB.users.filter(x => x.role === 'adm' && x.ativo && x !== u).length;
  if (u && u.role === 'adm' && (role !== 'adm' || !ativo) && !admsAtivos) return toast('Precisa ficar pelo menos uma pessoa na administração.');
  if (u) {
    Object.assign(u, { nome, role, atende, cor: f.cor.value, ativo });
    if (cod) { u.salt = uid(); u.hash = hashCodigo(cod, u.salt); }
    if (u.id === ME.id) ME = u;
  } else {
    const salt = uid();
    DB.users.push({ id: uid(), nome, role, atende, cor: f.cor.value, salt, hash: hashCodigo(cod, salt), ativo: true, criadoEm: Date.now() });
  }
  save(); fechar(); render(); toast('Equipe atualizada.');
};
ACT.formTipo = id => {
  const t = id ? tipo(id) : null;
  modal(`<form class="frm" data-form="salvaTipo" data-id="${t ? t.id : ''}">${cabModal(t ? 'Editar atendimento' : 'Novo tipo de atendimento')}
    <label>Nome<input name="nome" value="${esc(t ? t.nome : '')}" required maxlength="40" placeholder="Ex.: Hidroterapia"></label>
    <div class="g2">
      <label>Duração (min)<input type="number" name="dur" min="5" max="480" step="5" value="${t ? t.dur : 45}"></label>
      <label>Valor avulso<input name="valor" inputmode="decimal" value="${t ? fmtN(t.valor) : '0,00'}"></label>
    </div>
    <label class="chk"><input type="checkbox" name="usaPacote" ${t && t.usaPacote ? 'checked' : ''}> Conta como sessão de pacote</label>
    <label class="chk"><input type="checkbox" name="ativo" ${!t || t.ativo ? 'checked' : ''}> Ativo</label>
    <div class="acoes"><button type="button" class="btn" data-act="fechar">Voltar</button><button class="btn pri">Salvar</button></div>
  </form>`);
};
FORM.salvaTipo = f => {
  const d = { nome: f.nome.value.trim(), dur: Math.max(5, parseInt(f.dur.value, 10) || 30), valor: num(f.valor.value), usaPacote: f.usaPacote.checked, ativo: f.ativo.checked };
  const t = f.dataset.id && tipo(f.dataset.id);
  if (t) Object.assign(t, d); else DB.tipos.push(Object.assign({ id: uid() }, d));
  save(); fechar(); render();
};
ACT.formModelo = id => {
  const m = id ? byId(DB.modelos, id) : null;
  modal(`<form class="frm" data-form="salvaModelo" data-id="${m ? m.id : ''}">${cabModal(m ? 'Editar modelo' : 'Novo modelo de pacote')}
    <label>Nome<input name="nome" value="${esc(m ? m.nome : '')}" required maxlength="40" placeholder="Ex.: Pacote 10 sessões"></label>
    <div class="g2">
      <label>Sessões<input type="number" name="sessoes" min="1" max="100" value="${m ? m.sessoes : 10}"></label>
      <label>Valor<input name="valor" inputmode="decimal" value="${m ? fmtN(m.valor) : '0,00'}"></label>
      <label>Validade (dias, 0 = sem)<input type="number" name="validadeDias" min="0" max="730" value="${m ? m.validadeDias : 0}"></label>
    </div>
    <label class="chk"><input type="checkbox" name="ativo" ${!m || m.ativo ? 'checked' : ''}> Ativo</label>
    <div class="acoes"><button type="button" class="btn" data-act="fechar">Voltar</button><button class="btn pri">Salvar</button></div>
  </form>`);
};
FORM.salvaModelo = f => {
  const d = { nome: f.nome.value.trim(), sessoes: Math.max(1, parseInt(f.sessoes.value, 10) || 1), valor: num(f.valor.value), validadeDias: Math.max(0, parseInt(f.validadeDias.value, 10) || 0), ativo: f.ativo.checked };
  const m = f.dataset.id && byId(DB.modelos, f.dataset.id);
  if (m) Object.assign(m, d); else DB.modelos.push(Object.assign({ id: uid() }, d));
  save(); fechar(); render();
};
ACT.formClinica = () => {
  const c = DB.config, horas = Array.from({ length: 25 }, (_, h) => [h, hm(h * 60)]);
  modal(`<form class="frm" data-form="salvaClinica">${cabModal('Clínica e permissões')}
    <label>Nome da clínica<input name="clinica" value="${esc(c.clinica)}" maxlength="40"></label>
    <div class="g2">
      <label>Agenda começa<select name="abre">${opts(horas.slice(0, 24), c.abre)}</select></label>
      <label>Agenda termina<select name="fecha">${opts(horas.slice(1), c.fecha)}</select></label>
      <label>Intervalo ao clicar<select name="passo">${opts([[15, '15 min'], [30, '30 min'], [60, '1 hora']], c.passo)}</select></label>
    </div>
    <div class="campo"><span>Dias de atendimento</span><div class="dias">${[1, 2, 3, 4, 5, 6, 0].map(d => `<label class="dchip"><input type="checkbox" name="dia" value="${d}" ${c.dias.includes(d) ? 'checked' : ''}><span>${DIAS[d]}</span></label>`).join('')}</div></div>
    <h4>Permissões das veterinárias</h4>
    <label class="chk"><input type="checkbox" name="vetCaixa" ${c.vetCaixa ? 'checked' : ''}> Podem ver e lançar no caixa</label>
    <label class="chk"><input type="checkbox" name="faltaDesconta" ${c.faltaDesconta ? 'checked' : ''}> Falta desconta do pacote por padrão</label>
    <label>Mensagem de lembrete (WhatsApp)<textarea name="msg" rows="4">${esc(c.msgLembrete)}</textarea></label>
    <p class="mu small">Pode usar: {tutor} {animal} {atendimento} {quando} {hora} {vet} {clinica}</p>
    <div class="acoes"><button type="button" class="btn" data-act="fechar">Voltar</button><button class="btn pri">Salvar</button></div>
  </form>`);
};
FORM.salvaClinica = f => {
  const abre = +f.abre.value, fecha = +f.fecha.value;
  if (fecha <= abre) return toast('O fim da agenda precisa ser depois do começo.');
  const dias = [...f.querySelectorAll('input[name=dia]:checked')].map(x => +x.value);
  Object.assign(DB.config, { clinica: f.clinica.value.trim() || 'LoVet', abre, fecha, passo: +f.passo.value, dias: dias.length ? dias : [1, 2, 3, 4, 5],
    vetAgendaTodas: false, vetCaixa: f.vetCaixa.checked, faltaDesconta: f.faltaDesconta.checked, msgLembrete: f.msg.value.trim() || configPadrao().msgLembrete });
  save(); fechar(); render(); toast('Ajustes salvos.');
};
ACT.formCodigo = () => modal(`<form class="frm" data-form="salvaCodigo">${cabModal('Trocar meu código')}
  <label>Código atual<input name="atual" inputmode="numeric" maxlength="6" required autocomplete="off"></label>
  <div class="g2"><label>Novo código<input name="novo" inputmode="numeric" pattern="\\d{6}" maxlength="6" required autocomplete="off"></label>
  <label>Repita<input name="novo2" inputmode="numeric" pattern="\\d{6}" maxlength="6" required autocomplete="off"></label></div>
  <div class="acoes"><button type="button" class="btn" data-act="fechar">Voltar</button><button class="btn pri">Trocar</button></div>
</form>`);
FORM.salvaCodigo = f => {
  if (!confere(f.atual.value.trim(), ME)) return toast('O código atual não confere.');
  const n = f.novo.value.trim();
  if (!/^\d{6}$/.test(n)) return toast('O código precisa ter 6 números.');
  if (n !== f.novo2.value.trim()) return toast('Os dois códigos não são iguais.');
  if (DB.users.some(x => x !== ME && confere(n, x))) return toast('Escolha outro código.');
  ME.salt = uid(); ME.hash = hashCodigo(n, ME.salt); save(); fechar(); toast('Código trocado.');
};
ACT.backup = () => {
  const b = new Blob([JSON.stringify(DB)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(b); a.download = `lovet-backup-${isoD(Date.now())}.json`;
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  toast('Backup baixado.');
};
CHG.restaurar = el => {
  const file = el.files && el.files[0]; if (!file) return;
  const r = new FileReader();
  r.onload = async () => {
    let d; try { d = JSON.parse(r.result); } catch (e) { return toast('Arquivo inválido.'); }
    if (!d || !Array.isArray(d.users) || !Array.isArray(d.atend) || !Array.isArray(d.animais)) return toast('Esse arquivo não é um backup da LoVet.');
    if (!await perguntar(`Restaurar o backup? Os dados atuais deste navegador serão substituídos (${d.animais.length} pacientes, ${d.atend.length} agendamentos).`, 'Restaurar')) return;
    DB = d; save(); load(); sair(); toast('Backup restaurado. Entre de novo.');
  };
  r.readAsText(file);
};

/* =============================================================
   DEMONSTRAÇÃO (dados fictícios)
   ============================================================= */
function gerarDemo() {
  DB = novoDB(); DB.demo = true;
  let seed = 11; const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
  const mk = (nome, role, atende, cor, cod) => { const salt = uid() + Math.random(); const u = { id: uid() + DB.users.length, nome, role, atende, cor, salt, hash: hashCodigo(cod, salt), ativo: true, criadoEm: Date.now() }; DB.users.push(u); return u; };
  const rec = mk('Recepção', 'adm', false, '#7d8a80', '111111');
  const V = [mk('Dra. Helena Prado', 'vet', true, CORES[0], '222222'), mk('Dra. Marina Lopes', 'vet', true, CORES[1], '333333'), mk('Dra. Bruna Kato', 'vet', true, CORES[2], '444444')];
  const [tAval, tSess, tRet] = DB.tipos;
  tAval.valor = 180; tSess.valor = 95; tRet.valor = 0;
  DB.tipos.push({ id: uid(), nome: 'Hidroterapia', dur: 40, valor: 110, usaPacote: true, ativo: true });
  const precos = { 5: 425, 10: 800, 20: 1500 };
  DB.modelos.forEach(m => { m.valor = precos[m.sessoes] || 0; m.validadeDias = m.sessoes * 9; });
  const DADOS = [
    ['Ana Ribeiro', '(43) 90000-0101', [['Thor', 'Cachorro', 'Golden Retriever', 'Macho', 'Pós-operatório de ruptura de ligamento cruzado (joelho direito). Apoio parcial do membro.', 31]]],
    ['Carlos Mendes', '(43) 90000-0102', [['Mel', 'Cachorro', 'Dachshund', 'Fêmea', 'Doença do disco intervertebral (T12-T13), reabilitação neurológica. Já anda com apoio.', 7.8]]],
    ['Fernanda Souza', '(43) 90000-0103', [['Nina', 'Gato', 'SRD', 'Fêmea', 'Fratura de fêmur consolidada. Ganho de massa muscular.', 3.9], ['Bob', 'Cachorro', 'Shih-tzu', 'Macho', 'Displasia coxofemoral leve.', 6.2]]],
    ['Ricardo Alves', '(43) 90000-0104', [['Zeus', 'Cachorro', 'Pastor Alemão', 'Macho', 'Displasia coxofemoral bilateral, controle de dor e fortalecimento.', 36]]],
    ['Juliana Costa', '(43) 90000-0105', [['Luna', 'Cachorro', 'Border Collie', 'Fêmea', 'Tendinite bicipital no membro torácico esquerdo.', 17]]],
    ['Rafael Nogueira', '(43) 90000-0106', [['Fred', 'Cachorro', 'Buldogue Francês', 'Macho', 'Pós-operatório de hemilaminectomia. Cuidado com calor e esforço.', 12.5]]],
    ['Márcia Tanaka', '(43) 90000-0107', [['Mia', 'Gato', 'Persa', 'Fêmea', 'Obesidade; perda de peso com hidroesteira.', 6.8]]],
    ['Diego Martins', '(43) 90000-0108', [['Toby', 'Cachorro', 'Labrador', 'Macho', 'Artrose nos cotovelos, idoso.', 34]]],
    ['Larissa Duarte', '(43) 90000-0109', [['Pipoca', 'Cachorro', 'Poodle', 'Fêmea', 'Luxação de patela grau III, pós-cirúrgico.', 4.1]]],
    ['Camila Rocha', '(43) 90000-0110', [['Amora', 'Cachorro', 'Beagle', 'Fêmea', 'Idosa, manutenção de mobilidade.', 14]]],
    ['Sérgio Lima', '(43) 90000-0111', [['Bento', 'Cachorro', 'SRD', 'Macho', 'Atropelamento; reabilitação do membro pélvico direito.', 19]]],
    ['Gustavo Pires', '(43) 90000-0114', [['Max', 'Cachorro', 'Golden Retriever', 'Macho', 'Displasia de cotovelo; pós-operatório de artroscopia.', 29]]],
    ['Tatiane Moura', '(43) 90000-0115', [['Frida', 'Cachorro', 'Pug', 'Fêmea', 'Paresia dos membros pélvicos; fisioterapia neurológica.', 8.4]]],
    ['Vinícius Araújo', '(43) 90000-0116', [['Simba', 'Gato', 'Maine Coon', 'Macho', 'Pós-operatório de fratura de pelve.', 7.2]]],
    ['Renata Campos', '(43) 90000-0117', [['Cacau', 'Cachorro', 'Spitz Alemão', 'Fêmea', 'Luxação de patela bilateral.', 3.6], ['Pandora', 'Coelho', 'Mini Lop', 'Fêmea', 'Fraqueza nos membros posteriores após pododermatite.', 2.1]]],
    ['Eduardo Freitas', '(43) 90000-0118', [['Apolo', 'Cachorro', 'Husky Siberiano', 'Macho', 'Lesão de ligamento cruzado, tratamento conservador.', 24]]],
    ['Aline Barros', '(43) 90000-0119', [['Dudu', 'Cachorro', 'Lhasa Apso', 'Macho', 'Hérnia de disco cervical; controle de dor.', 7]]]
  ];
  const agora = Date.now(), hoje = dia0(), seg = semana0(hoje);
  const horas = [8, 14, 9, 15, 10, 16, 11, 17], usoH = [0, 0, 0];
  const padroes = [[2, 4], [1, 3, 5], [1, 4], [2, 5], [3, 5], [1, 3], [2, 4, 6]];
  const meta = [[10, 2], [10, 1], [5, 3], [20, 3], [10, 1], [10, 2], [5, 1], [20, 2], [10, 0], [5, 2], [10, 0], [10, 1], [20, 1], [5, 0], [10, 2], [10, 1], [5, 1]];
  let k = 0;
  const pagar = (valor, ts, desc, ref, vetId, animalId) => DB.caixa.push({ id: uid() + DB.caixa.length, ts, tipo: 'E', valor, forma: FORMAS[Math.floor(rnd() * 4)], desc, ref, vetId, animalId, cat: '', uid: rec.id });
  DADOS.forEach(([tn, tel, bichos], ti) => {
    const tu = { id: 't' + ti + uid(), nome: tn, tel, email: '', criadoEm: agora };
    DB.tutores.push(tu);
    bichos.forEach(([nome, especie, raca, sexo, obs, peso]) => {
      const vi = k % 3, v = V[vi], [sess, sem] = meta[k % meta.length], pad = padroes[k % padroes.length];
      const h = horas[usoH[vi]++ % horas.length];
      const an = { id: 'a' + k + uid(), tutorId: tu.id, nome, especie, raca, sexo, nasc: isoD(addDias(hoje, -Math.round(365 * (1 + rnd() * 11)))), peso, obs, vetId: v.id, criadoEm: agora };
      DB.animais.push(an);
      const ini = addDias(seg, -7 * sem);
      const aval = addDias(ini, -4) + h * 36e5;
      const av = { id: uid() + 'v' + k, animalId: an.id, vetId: v.id, tipoId: tAval.id, inicio: aval, dur: 60, status: aval < agora ? 'atendido' : 'agendado', pacoteId: null, valor: tAval.valor, desconta: false, obs: aval < agora ? 'Avaliação inicial: dor à palpação, amplitude reduzida. Indicado pacote de sessões.' : '', serie: null, criadoEm: aval - 3 * 864e5, criadoPor: rec.id };
      DB.atend.push(av);
      if (aval < agora && k % 5 !== 4) pagar(tAval.valor, aval + 50 * 6e4, `${tAval.nome} · ${nome}`, { k: 'atend', id: av.id }, v.id, an.id);
      if (aval >= agora) { k++; return; }
      const nomeP = `Pacote ${sess} sessões`;
      const p = { id: 'p' + k + uid(), animalId: an.id, vetId: v.id, nome: nomeP, sessoes: sess, valor: precos[sess], validade: addDias(dia0(aval), sess * 9) + 864e5 - 1, encerrado: false, criadoEm: aval + 55 * 6e4, criadoPor: rec.id };
      DB.pacotes.push(p);
      const pg = k % 4;
      if (pg === 0) pagar(p.valor, p.criadoEm, `${nomeP} · ${nome}`, { k: 'pacote', id: p.id }, v.id, an.id);
      else if (pg === 1) { pagar(r2(p.valor / 2), p.criadoEm, `${nomeP} · ${nome} (1ª parcela)`, { k: 'pacote', id: p.id }, v.id, an.id); const p2 = addDias(p.criadoEm, 14); if (p2 < agora) pagar(r2(p.valor / 2), p2, `${nomeP} · ${nome} (2ª parcela)`, { k: 'pacote', id: p.id }, v.id, an.id); }
      else if (pg === 2) pagar(r2(p.valor / 2), p.criadoEm, `${nomeP} · ${nome}`, { k: 'pacote', id: p.id }, v.id, an.id);
      const tp = especie === 'Gato' || k % 6 === 5 ? DB.tipos[3] : tSess;
      const serie = uid() + 's' + k;
      gerarDatas(ini + h * 36e5, pad, sess).forEach((s, j) => {
        const passou = s + 45 * 6e4 < agora;
        const falta = passou && rnd() < 0.09;
        DB.atend.push({ id: uid() + 'x' + k + '_' + j, animalId: an.id, vetId: v.id, tipoId: tp.id, inicio: s, dur: tp.dur, pacoteId: p.id, valor: null,
          status: passou ? (falta ? 'faltou' : 'atendido') : (dia0(s) <= addDias(hoje, 1) && rnd() < 0.7 ? 'confirmado' : 'agendado'), desconta: false,
          obs: passou && !falta && rnd() < 0.4 ? ['Boa evolução, apoio melhor.', 'Esteira 10 min + cinesioterapia.', 'Um pouco de dor no início, melhorou com laser.', 'Exercícios de propriocepção. Tutor fazendo em casa.'][Math.floor(rnd() * 4)] : '',
          serie, criadoEm: p.criadoEm, criadoPor: rec.id });
      });
      k++;
    });
  });
  /* pacientes novos: só a avaliação marcada */
  [['Patrícia Gomes', '(43) 90000-0112', 'Kiara', 'Gato', 'Siamês', 'Fêmea', 'Encaminhada por fraqueza nos membros pélvicos.', 0, 13], ['Bruno Teixeira', '(43) 90000-0113', 'Rocky', 'Cachorro', 'Rottweiler', 'Macho', 'Encaminhado após cirurgia de quadril.', 1, 13]].forEach(([tn, tel, nome, especie, raca, sexo, obs, dd, h], i) => {
    const tu = { id: 'tn' + i + uid(), nome: tn, tel, email: '', criadoEm: agora }; DB.tutores.push(tu);
    const v = V[i + 1];
    const an = { id: 'an' + i + uid(), tutorId: tu.id, nome, especie, raca, sexo, nasc: '', peso: 0, obs, vetId: v.id, criadoEm: agora }; DB.animais.push(an);
    let d = addDias(hoje, dd); while (!DB.config.dias.includes(new Date(d).getDay())) d = addDias(d, 1);
    const ini = d + h * 36e5, foi = ini + 60 * 6e4 < agora;
    const at = { id: uid() + 'n' + i, animalId: an.id, vetId: v.id, tipoId: tAval.id, inicio: ini, dur: 60, status: foi ? 'atendido' : 'agendado', pacoteId: null, valor: tAval.valor, desconta: false, obs: foi ? 'Primeira avaliação feita. Tutor vai pensar no pacote.' : '', serie: null, criadoEm: agora, criadoPor: rec.id };
    DB.atend.push(at);
    if (foi) pagar(tAval.valor, ini + 55 * 6e4, `${tAval.nome} · ${nome}`, { k: 'atend', id: at.id }, v.id, an.id);
  });
  /* bloqueios e despesas */
  let sex = addDias(seg, 4); if (sex < hoje) sex = addDias(sex, 7);
  DB.bloqueios.push({ id: uid() + 'b1', vetId: null, inicio: sex + 12 * 36e5, fim: sex + 13 * 36e5, motivo: 'Reunião de equipe', criadoPor: rec.id, criadoEm: agora });
  DB.bloqueios.push({ id: uid() + 'b2', vetId: V[1].id, inicio: addDias(hoje, 1) + 12 * 36e5, fim: addDias(hoje, 1) + 13.5 * 36e5, motivo: 'Almoço', criadoPor: V[1].id, criadoEm: agora });
  [['Material de fisioterapia (faixas e bolas)', 236, 2, 'Material'], ['Conta de energia', 418.9, 9, 'Despesa'], ['Produtos de limpeza', 87.5, 1, 'Despesa']].forEach(([desc, valor, dd, cat], i) => {
    DB.caixa.push({ id: uid() + 'd' + i, ts: addDias(hoje, -dd) + 10 * 36e5, tipo: 'S', valor, forma: 'PIX', desc, ref: null, vetId: null, animalId: null, cat, uid: rec.id });
  });
  save();
}

/* =============================================================
   EVENTOS
   ============================================================= */
document.addEventListener('click', e => {
  const b = e.target.closest('[data-act]');
  if (b && !b.disabled) {
    const fn = b.dataset.act === 'fechar' ? fechar : b.dataset.act === 'ir' ? () => ir(b.dataset.id) : ACT[b.dataset.act];
    if (fn) { e.preventDefault(); fn(b.dataset.id, b, e); }
    return;
  }
  const col = e.target.closest('.col');
  if (col && ME && !e.target.closest('.ev,.bl')) cliqueGrade(col, e);
});
document.addEventListener('submit', e => {
  const fn = FORM[e.target.dataset.form];
  if (fn) { e.preventDefault(); fn(e.target); }
});
document.addEventListener('change', e => { const fn = CHG[e.target.dataset.change]; if (fn) fn(e.target); });
document.addEventListener('input', e => { const fn = INP[e.target.dataset.input]; if (fn) fn(e.target); });
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') { if ($('#dlg').classList.contains('on')) return; if ($('#modal').classList.contains('on')) fechar(); return; }
  if (!ME && DB.users.length && !$('#modal').classList.contains('on')) {
    if (/^\d$/.test(e.key)) ACT.tecla(e.key);
    else if (e.key === 'Backspace') ACT.tecla('apaga');
  }
});
/* atualiza a linha do "agora" e expira a sessão */
setInterval(() => {
  if (!ME) return;
  const s = JSON.parse(localStorage.getItem(SKEY) || 'null');
  if (!s || s.ate < Date.now()) { sair(); toast('Sessão encerrada. Entre de novo.'); return; }
  if (VIEW === 'agenda' && !$('#modal').classList.contains('on')) render();
}, 60000);

/* início */
(function boot() {
  load();
  /* a demonstração se renova depois de 3 dias, para as datas ficarem sempre atuais */
  if (MODO === 'demo' && (!DB.users.length || Date.now() - (DB.criadoEm || 0) > 3 * 864e5)) gerarDemo();
  try {
    const s = JSON.parse(localStorage.getItem(SKEY) || 'null');
    if (s && s.modo === MODO && s.ate > Date.now()) { const u = user(s.uid); if (u && u.ativo) ME = u; }
  } catch (e) { }
  AG.data = dia0();
  render();
})();
