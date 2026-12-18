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
const DEMO_VER = 3;   // mude para regenerar a demonstração de quem já abriu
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
  terapias: ['Cinesioterapia', 'Hidroesteira', 'Laser', 'Eletroterapia', 'Ultrassom', 'Magnetoterapia', 'Termoterapia', 'Massagem', 'Propriocepção', 'Acupuntura', 'Ozonioterapia'],
  msgLembrete: 'Olá, {tutor}! Aqui é da {clinica} 🐾 Passando para lembrar: {animal} tem {atendimento} {quando}, às {hora}, com {vet}. Podemos confirmar?'
});
const tiposPadrao = () => [
  { id: uid(), nome: 'Consulta de avaliação', dur: 60, valor: 0, usaPacote: false, anamnese: true, ativo: true },
  { id: uid(), nome: 'Sessão de reabilitação', dur: 45, valor: 0, usaPacote: true, ativo: true },
  { id: uid(), nome: 'Retorno', dur: 30, valor: 0, usaPacote: false, ativo: true }
];
const modelosPadrao = () => [5, 10, 20].map(n => ({ id: uid(), nome: `Pacote ${n} sessões`, sessoes: n, valor: 0, validadeDias: 0, ativo: true }));
function novoDB() {
  return {
    versao: 1, criadoEm: Date.now(), demo: MODO === 'demo',
    config: configPadrao(), users: [], tutores: [], animais: [], tipos: tiposPadrao(), modelos: modelosPadrao(),
    pacotes: [], atend: [], bloqueios: [], caixa: [], anamneses: [], arquivos: []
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
  DB.tipos.forEach(t => { if (t.anamnese === undefined) t.anamnese = !t.usaPacote && /avalia/i.test(t.nome); });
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
  if (VIEW === 'ajustes') usoArmazenamento();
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
  return `<div class="ola"><div><h1>${saud()}, ${esc(curto(ME.nome))}</h1><p>${resumoHoje(ME)}</p></div>
      <button class="btn sm exp" data-act="backup" title="Baixar uma cópia de todos os dados" aria-label="Exportar os dados">${IC_BAIXAR}<span>Exportar dados</span></button></div>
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
    ${a.obs ? `<p class="obs-ag"><b>Observação do agendamento:</b> ${esc(a.obs)}</p>` : ''}
    ${a.status === 'cancelado' ? '' : blocoProntuario(a, pode)}
    ${a.status === 'cancelado' ? '' : blocoAnexosAt(a)}
    <div class="acoes-grade">${botoes.join('')}</div>`);
};

/* =============================================================
   PRONTUÁRIO: anamnese na consulta inicial e evolução em cada sessão
   ============================================================= */
const ESTADOS = { melhor: 'Chegou melhor', igual: 'Chegou igual', pior: 'Chegou pior' };
const MARCHA = ['Normal', 'Claudicação leve', 'Claudicação moderada', 'Claudicação grave', 'Não apoia o membro', 'Não anda sozinho'];
const PROPRIO = ['Normal', 'Diminuída', 'Ausente'];
/* campos da anamnese: [chave, rótulo, tipo, dica]; tipos: txt (linha), area (texto), curto, num, int, sel, dor, ter */
const ANAM = [
  ['Queixa e histórico', [
    ['queixa', 'Queixa principal', 'area', 'O que trouxe o paciente, desde quando, como começou'],
    ['diagnostico', 'Diagnóstico ou suspeita', 'txt', 'Ex.: ruptura de ligamento cruzado, joelho direito'],
    ['cirurgia', 'Cirurgia', 'txt', 'Qual e quando (ou “não”)'],
    ['encaminhado', 'Encaminhado por', 'txt', 'Veterinário ou clínica de origem'],
    ['exames', 'Exames', 'area', 'Raio-X, tomografia, ressonância, sangue…'],
    ['medicacoes', 'Medicações em uso', 'area', 'Nome, dose e frequência'],
    ['doencas', 'Outras doenças e alergias', 'txt', 'Cardiopatia, endócrinas, alergias…']
  ]],
  ['Rotina em casa', [
    ['ambiente', 'Ambiente', 'txt', 'Piso liso, escadas, quintal, sobe no sofá…'],
    ['atividade', 'Atividade e passeios', 'txt', ''],
    ['alimentacao', 'Alimentação', 'txt', 'Ração, quantidade, petiscos']
  ]],
  ['Avaliação física', [
    ['peso', 'Peso (kg)', 'num'],
    ['escore', 'Escore corporal', 'sel', [['', '—']].concat([1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => [String(n), n + ' de 9'])).concat([])],
    ['marcha', 'Marcha', 'sel', [['', '—']].concat(MARCHA)],
    ['proprio', 'Propriocepção', 'sel', [['', '—']].concat(PROPRIO)],
    ['dor', 'Dor (0 a 10)', 'dor'],
    ['postura', 'Postura', 'txt', 'Ex.: cifose, membro em semiflexão'],
    ['amplitude', 'Amplitude de movimento', 'area', 'Articulações e graus (goniometria)'],
    ['musculatura', 'Musculatura', 'area', 'Atrofia, perimetria da coxa, contraturas'],
    ['neuro', 'Avaliação neurológica', 'area', 'Reflexos, sensibilidade, dor profunda']
  ]],
  ['Plano de tratamento', [
    ['objetivos', 'Objetivos', 'area', 'Ex.: voltar a apoiar o membro, controlar a dor'],
    ['terapias', 'Terapias indicadas', 'ter'],
    ['frequencia', 'Frequência', 'curto', 'Ex.: 2 vezes por semana'],
    ['sessoesPrev', 'Sessões previstas', 'int'],
    ['casa', 'Orientações para casa', 'area', '']
  ]]
];
const terapias = () => DB.config.terapias || [];
const ehAvaliacao = a => !!(tipo(a.tipoId) || {}).anamnese;
const anamnesesDe = animalId => DB.anamneses.filter(x => x.animalId === animalId).sort((x, y) => y.data - x.data);
const anamDoAtend = atId => DB.anamneses.find(x => x.atendId === atId);
const podeEditarAnam = x => isAdm() || (!!ME && x.vetId === ME.id);
const corDor = n => `hsl(${Math.round(135 - n * 13.5)} 58% ${n >= 4 && n <= 6 ? 44 : 42}%)`;
const dorChip = n => n === null || n === undefined || n === '' ? '' : `<span class="dor-c" style="--c:${corDor(+n)}">dor ${n}/10</span>`;
const estadoChip = e => e ? `<span class="estado e-${e}">${ESTADOS[e]}</span>` : '';
const terChips = l => (l || []).length ? `<div class="ter-l">${l.map(x => `<span>${esc(x)}</span>`).join('')}</div>` : '';
const txtBr = s => esc(s).replace(/\n/g, '<br>');

function escalaDor(nome, val) {
  return `<div class="escala-dor" role="radiogroup">${Array.from({ length: 11 }, (_, n) => `<label style="--c:${corDor(n)}"><input type="radio" name="${nome}" value="${n}" ${val !== null && val !== undefined && val !== '' && +val === n ? 'checked' : ''}><span>${n}</span></label>`).join('')}</div>
    <div class="escala-leg"><span>sem dor</span><span>dor intensa</span></div>`;
}
function chipsTerapias(nome, marcadas) {
  const l = terapias().slice(); (marcadas || []).forEach(x => { if (!l.includes(x)) l.push(x); });
  return `<div class="dias">${l.map(x => `<label class="dchip"><input type="checkbox" name="${nome}" value="${esc(x)}" ${(marcadas || []).includes(x) ? 'checked' : ''}><span>${esc(x)}</span></label>`).join('')}</div>`;
}
const radioVal = (f, n) => { const r = f.querySelector(`input[name="${n}"]:checked`); return r ? r.value : ''; };

/* bloco no detalhe do atendimento */
function blocoProntuario(a, pode) {
  if (ehAvaliacao(a)) {
    const x = anamDoAtend(a.id);
    if (x) return `<div class="pront"><div class="cab-s"><h4>Anamnese</h4>${dorChip(x.dor)}</div>
      ${x.queixa ? `<p>${txtBr(x.queixa)}</p>` : ''}${x.diagnostico ? `<p class="mu small">Diagnóstico: ${esc(x.diagnostico)}</p>` : ''}
      <div class="linha-b"><button class="btn sm" data-act="verAnam" data-id="${x.id}">Abrir anamnese</button></div></div>`;
    return pode ? `<div class="pront vazio-p"><p>Consulta inicial: registre a anamnese do paciente.</p><button class="btn pri sm" data-act="novaAnam" data-id="${a.id}">${IC.mais}Preencher anamnese</button></div>` : '';
  }
  const e = a.evo;
  if (e) return `<div class="pront"><div class="cab-s"><h4>Evolução da sessão</h4><span class="chips-ev">${estadoChip(e.estado)}${dorChip(e.dor)}</span></div>
    ${terChips(e.terapias)}
    ${e.exercicios ? `<p><b>Exercícios:</b> ${txtBr(e.exercicios)}</p>` : ''}
    ${e.resposta ? `<p><b>Como respondeu:</b> ${txtBr(e.resposta)}</p>` : ''}
    ${e.casa ? `<p><b>Para casa:</b> ${txtBr(e.casa)}</p>` : ''}
    <p class="mu small">Registrado por ${esc(curto((user(e.por) || {}).nome) || '—')} em ${dataMedia(e.em)}, ${hora(e.em)}</p>
    ${pode ? `<div class="linha-b"><button class="btn sm" data-act="formEvo" data-id="${a.id}">Editar evolução</button></div>` : ''}</div>`;
  if (!pode || a.status === 'faltou') return '';
  return `<div class="pront vazio-p"><p>${a.status === 'atendido' ? 'Falta registrar como o paciente estava e o que fez nesta sessão.' : 'Depois da sessão, registre como o paciente estava e o que fez.'}</p><button class="btn ${a.status === 'atendido' ? 'pri' : ''} sm" data-act="formEvo" data-id="${a.id}">${IC.mais}Registrar evolução</button></div>`;
}

/* ---------- evolução ---------- */
ACT.formEvo = id => {
  const a = byId(DB.atend, id); if (!a || !podeAgendarPara(a.vetId)) return;
  const an = animal(a.animalId) || {};
  /* sugere as terapias da última sessão ou do plano da anamnese */
  const ant = DB.atend.filter(x => x.animalId === a.animalId && x.evo && x.id !== a.id && x.inicio < a.inicio).sort((x, y) => y.inicio - x.inicio)[0];
  const an0 = anamnesesDe(a.animalId)[0];
  const e = a.evo || { estado: '', dor: '', terapias: ant ? ant.evo.terapias : an0 ? an0.terapias || [] : [], exercicios: '', resposta: '', casa: '' };
  modal(`<form class="frm" data-form="salvaEvo" data-id="${a.id}">${cabModal('Evolução da sessão', `<span class="esp-in">${espIc(an.especie)}${esc(an.nome || '')}</span> · ${dataCurta(a.inicio)}, ${hora(a.inicio)}${a.pacoteId ? ' · sessão ' + sessaoNum(a) : ''}`)}
    <div class="campo"><span>Como chegou hoje</span><div class="estados">${Object.keys(ESTADOS).map(k => `<label class="e-${k}"><input type="radio" name="estado" value="${k}" ${e.estado === k ? 'checked' : ''}><span>${ESTADOS[k].replace('Chegou ', '')}</span></label>`).join('')}</div></div>
    <div class="campo"><span>Dor hoje</span>${escalaDor('dor', e.dor)}</div>
    <div class="campo"><span>Terapias feitas</span>${chipsTerapias('ter', e.terapias)}</div>
    <label>Exercícios e parâmetros<textarea name="exercicios" rows="3" placeholder="Ex.: hidroesteira 12 min, água no joelho; senta-levanta 3x8; laser 4 J/cm² no joelho">${esc(e.exercicios)}</textarea></label>
    <label>Como respondeu<textarea name="resposta" rows="2" placeholder="Ex.: apoiou melhor o membro, cansou no fim da esteira">${esc(e.resposta)}</textarea></label>
    <label>Orientações para casa (opcional)<textarea name="casa" rows="2" placeholder="Ex.: manter senta-levanta 2x ao dia">${esc(e.casa)}</textarea></label>
    <div class="acoes"><button type="button" class="btn" data-act="verAg" data-id="${a.id}">Voltar</button><button class="btn pri">Salvar evolução</button></div>
  </form>`);
};
FORM.salvaEvo = f => {
  const a = byId(DB.atend, f.dataset.id); if (!a || !podeAgendarPara(a.vetId)) return;
  const ev = { estado: radioVal(f, 'estado'), dor: radioVal(f, 'dor') === '' ? null : +radioVal(f, 'dor'), terapias: [...f.querySelectorAll('input[name=ter]:checked')].map(x => x.value),
    exercicios: f.exercicios.value.trim(), resposta: f.resposta.value.trim(), casa: f.casa.value.trim() };
  if (!ev.estado && ev.dor === null && !ev.terapias.length && !ev.exercicios && !ev.resposta) return toast('Preencha pelo menos um campo.');
  a.evo = Object.assign(ev, { em: Date.now(), por: ME.id });
  save(); render(); ACT.verAg(a.id); toast('Evolução salva.');
};

/* ---------- anamnese ---------- */
ACT.novaAnam = atId => {
  const a = byId(DB.atend, atId); if (!a) return;
  formAnam({ animalId: a.animalId, atendId: a.id, vetId: a.vetId, data: a.inicio });
};
ACT.novaAnamPac = () => formAnam({ animalId: PID, atendId: null, vetId: ME.role === 'vet' ? ME.id : ((animal(PID) || {}).vetId || ''), data: Date.now() });
ACT.editAnam = id => { const x = byId(DB.anamneses, id); if (x && podeEditarAnam(x)) formAnam(x); };
function campoAnam(c, x) {
  const [k, rot, tp, dica] = c, v = x[k] === undefined || x[k] === null ? '' : x[k];
  if (tp === 'area') return `<label class="cheia">${rot}<textarea name="${k}" rows="2" placeholder="${esc(dica || '')}">${esc(v)}</textarea></label>`;
  if (tp === 'txt') return `<label class="cheia">${rot}<input name="${k}" value="${esc(v)}" placeholder="${esc(dica || '')}" maxlength="160"></label>`;
  if (tp === 'curto') return `<label>${rot}<input name="${k}" value="${esc(v)}" placeholder="${esc(dica || '')}" maxlength="60"></label>`;
  if (tp === 'num') return `<label>${rot}<input name="${k}" inputmode="decimal" value="${v ? fmtN(v) : ''}"></label>`;
  if (tp === 'int') return `<label>${rot}<input type="number" name="${k}" min="0" max="100" value="${esc(v)}"></label>`;
  if (tp === 'sel') return `<label>${rot}<select name="${k}">${opts(dica, String(v))}</select></label>`;
  if (tp === 'dor') return `<div class="campo cheia"><span>${rot}</span>${escalaDor(k, v)}</div>`;
  if (tp === 'ter') return `<div class="campo cheia"><span>${rot}</span>${chipsTerapias(k, v || [])}</div>`;
  return '';
}
function formAnam(x) {
  const an = animal(x.animalId) || {};
  if (!x.id) x = Object.assign({ peso: an.peso || null, queixa: an.obs || '' }, x);   // começa com o que já está na ficha
  modal(`<form class="frm" data-form="salvaAnam" data-id="${x.id || ''}" data-animal="${x.animalId}" data-atend="${x.atendId || ''}" data-vet="${x.vetId || ''}" data-data="${x.data || ''}">
    ${cabModal(x.id ? 'Editar anamnese' : 'Anamnese', `<span class="esp-in">${espIc(an.especie)}${esc(an.nome || '')}</span> · ${dataMedia(x.data || Date.now())}`)}
    <p class="mu small">Só a queixa é obrigatória; o resto pode ser completado depois.</p>
    ${ANAM.map(([sec, cs]) => `<h4>${sec}</h4><div class="g2">${cs.map(c => campoAnam(c, x)).join('')}</div>`).join('')}
    <div class="acoes"><button type="button" class="btn" data-act="${x.atendId ? 'verAg' : 'fechar'}" data-id="${x.atendId || ''}">Voltar</button><button class="btn pri">Salvar anamnese</button></div>
  </form>`);
}
FORM.salvaAnam = f => {
  if (!f.queixa.value.trim()) return toast('Escreva a queixa principal.');
  const d = {};
  ANAM.forEach(([, cs]) => cs.forEach(([k, , tp]) => {
    if (tp === 'ter') d[k] = [...f.querySelectorAll(`input[name="${k}"]:checked`)].map(x => x.value);
    else if (tp === 'dor') d[k] = radioVal(f, k) === '' ? null : +radioVal(f, k);
    else if (tp === 'num') d[k] = num(f[k].value) || null;
    else if (tp === 'int') d[k] = parseInt(f[k].value, 10) || null;
    else d[k] = f[k].value.trim();
  }));
  let x = f.dataset.id && byId(DB.anamneses, f.dataset.id);
  if (x) { if (!podeEditarAnam(x)) return; Object.assign(x, d, { editadoEm: Date.now(), editadoPor: ME.id }); }
  else {
    x = Object.assign({ id: uid(), animalId: f.dataset.animal, atendId: f.dataset.atend || null, vetId: f.dataset.vet || ME.id, data: +f.dataset.data || Date.now(), criadoEm: Date.now(), criadoPor: ME.id }, d);
    DB.anamneses.push(x);
  }
  const an = animal(x.animalId);
  if (an && x.peso) an.peso = x.peso;   // peso da avaliação atualiza a ficha
  save(); render();
  if (x.atendId) ACT.verAg(x.atendId); else ACT.verAnam(x.id);
  toast('Anamnese salva.');
};
ACT.verAnam = id => {
  const x = byId(DB.anamneses, id); if (!x) return;
  const an = animal(x.animalId) || {}, v = user(x.vetId) || {};
  const valor = ([k, , tp]) => {
    const val = x[k];
    if (val === null || val === undefined || val === '' || (Array.isArray(val) && !val.length)) return '';
    if (tp === 'dor') return dorChip(val);
    if (tp === 'ter') return terChips(val);
    if (tp === 'num') return fmtN(val).replace(',00', '') + (k === 'peso' ? ' kg' : '');
    if (k === 'escore') return val + ' de 9';
    return txtBr(String(val));
  };
  modal(`${cabModal('Anamnese', `<span class="esp-in">${espIc(an.especie)}${esc(an.nome || '')}</span> · ${dataMedia(x.data)} · ${esc(curto(v.nome) || '')}`)}
    ${ANAM.map(([sec, cs]) => { const l = cs.map(c => [c[1], valor(c)]).filter(y => y[1]); return l.length ? `<h4>${sec}</h4><dl class="anam-v">${l.map(([r, h]) => `<dt>${r}</dt><dd>${h}</dd>`).join('')}</dl>` : ''; }).join('')}
    ${x.editadoEm ? `<p class="mu small">Editada em ${dataMedia(x.editadoEm)} por ${esc(curto((user(x.editadoPor) || {}).nome) || '—')}</p>` : ''}
    <div class="acoes-grade">
      ${podeEditarAnam(x) ? `<button class="btn pri" data-act="editAnam" data-id="${x.id}">Editar</button>` : ''}
      <button class="btn" data-act="imprimirAnam" data-id="${x.id}">Imprimir</button>
      ${x.atendId && byId(DB.atend, x.atendId) ? `<button class="btn" data-act="verAg" data-id="${x.atendId}">Ver a consulta</button>` : ''}
      <button class="btn" data-act="verPac" data-id="${an.id}">Ficha do paciente</button>
    </div>`);
};
ACT.imprimirAnam = () => { document.body.classList.add('imprimindo'); window.print(); setTimeout(() => document.body.classList.remove('imprimindo'), 500); };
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
  /* atendido: já abre a anamnese (consulta inicial) ou a evolução da sessão */
  if (st === 'atendido') {
    if (ehAvaliacao(a)) { if (!anamDoAtend(a.id)) ACT.novaAnam(a.id); }
    else if (!a.evo) ACT.formEvo(a.id);
  }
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
ACT.verPac = id => { if (!animal(id)) return; if (PID !== id) EVO_TODAS = false; PID = id; fechar(); ir('paciente'); };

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
    ${cardAnamnese(a)}
    ${cardEvolucao(a, ats)}
    ${cardAnexos(a)}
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
/* ficha: anamnese mais recente */
function cardAnamnese(a) {
  const l = anamnesesDe(a.id), x = l[0];
  if (!x) return `<section class="card larga"><div class="cab-s"><h3>Anamnese</h3></div>
    <div class="pront vazio-p"><p>Ainda sem anamnese. Ela é preenchida na consulta de avaliação, ou aqui a qualquer momento.</p><button class="btn pri sm" data-act="novaAnamPac">${IC.mais}Preencher anamnese</button></div></section>`;
  const v = user(x.vetId) || {};
  const it = [['Queixa', x.queixa], ['Diagnóstico', x.diagnostico], ['Cirurgia', x.cirurgia], ['Marcha', x.marcha], ['Objetivos', x.objetivos], ['Frequência', x.frequencia]].filter(y => y[1]);
  return `<section class="card larga"><div class="cab-s"><h3>Anamnese</h3><span class="mu small">${dataMedia(x.data)} · ${esc(curto(v.nome) || '')}</span></div>
    <div class="anam-r">${dorChip(x.dor)}${terChips(x.terapias)}</div>
    <dl class="anam-v">${it.map(([r, t]) => `<dt>${r}</dt><dd>${txtBr(t)}</dd>`).join('')}</dl>
    <div class="linha-b"><button class="btn sm pri" data-act="verAnam" data-id="${x.id}">Ver completa</button><button class="btn sm" data-act="novaAnamPac">${IC.mais}Nova anamnese</button>
    ${l.length > 1 ? l.slice(1).map(y => `<button class="btn sm" data-act="verAnam" data-id="${y.id}">De ${dataMedia(y.data)}</button>`).join('') : ''}</div>
  </section>`;
}
/* ficha: linha do tempo da evolução, com a dor sessão a sessão */
let EVO_TODAS = false;
function cardEvolucao(a, ats) {
  const evs = ats.filter(x => x.evo).sort((x, y) => y.inicio - x.inicio);
  const pend = ats.filter(x => x.status === 'atendido' && !x.evo && !ehAvaliacao(x) && podeAgendarPara(x.vetId)).length;
  const anam = anamnesesDe(a.id)[0];
  const dores = evs.slice().reverse().filter(x => x.evo.dor !== null && x.evo.dor !== undefined);
  const ini = anam && anam.dor !== null && anam.dor !== undefined ? anam.dor : dores.length ? dores[0].evo.dor : null;
  const ult = dores.length ? dores[dores.length - 1].evo.dor : null;
  const trilha = (anam && anam.dor != null ? [['aval.', anam.dor]] : []).concat(dores.slice(-11).map(x => [dataCurta(x.inicio), x.evo.dor]));
  const vis = EVO_TODAS ? evs : evs.slice(0, 4);
  return `<section class="card larga"><div class="cab-s"><h3>Evolução <span class="cont">${evs.length}</span></h3>${pend ? `<span class="tag alerta">${pend} sem registro</span>` : ''}</div>
    ${trilha.length > 1 ? `<div class="dor-trilha"><p class="mu small">Dor ao longo do tratamento: <b class="${ult < ini ? 'pos' : ult > ini ? 'neg' : ''}">${ini} → ${ult}</b></p>
      <div class="dor-pts">${trilha.map(([d, n]) => `<span title="${d}: dor ${n}/10" style="--c:${corDor(n)}"><i>${n}</i><small>${d}</small></span>`).join('')}</div></div>` : ''}
    ${evs.length ? `<div class="evo-l">${vis.map(x => {
      const v = user(x.vetId) || {}, e = x.evo;
      return `<button class="evo" data-act="verAg" data-id="${x.id}">
        <div class="evo-cab"><b>${dataCurta(x.inicio)}</b><span class="mu">${esc((tipo(x.tipoId) || {}).nome || '')}${x.pacoteId ? ' · ' + sessaoNum(x) : ''}</span><span class="mu"><i class="pt" style="background:${v.cor}"></i>${esc(curto(v.nome))}</span></div>
        <div class="chips-ev">${estadoChip(e.estado)}${dorChip(e.dor)}</div>
        ${terChips(e.terapias)}
        ${e.exercicios ? `<p>${esc(e.exercicios)}</p>` : ''}${e.resposta ? `<p class="mu">${esc(e.resposta)}</p>` : ''}
      </button>`;
    }).join('')}</div>
    ${evs.length > 4 ? `<button class="lnk" data-act="evoTodas">${EVO_TODAS ? 'Mostrar menos' : `Ver todas as ${evs.length} evoluções`}</button>` : ''}`
    : vazio('As evoluções aparecem aqui conforme as sessões são registradas.')}
  </section>`;
}
ACT.evoTodas = () => { EVO_TODAS = !EVO_TODAS; render(); };
function linhaAt(a) {
  const ti = tipo(a.tipoId) || {}, v = user(a.vetId) || {};
  return `<button class="item at" data-act="verAg" data-id="${a.id}">
    <div class="dt"><b>${dataCurta(a.inicio)}</b><small>${hora(a.inicio)}</small></div>
    <div class="item-c"><b>${esc(ti.nome || '')}${a.pacoteId ? ` <span class="mu">· ${sessaoNum(a)}</span>` : ''}</b><small><i class="pt" style="background:${v.cor}"></i>${esc(curto(v.nome))}</small>${a.evo ? `<small class="obs">${esc([ESTADOS[a.evo.estado], a.evo.dor != null ? `dor ${a.evo.dor}/10` : '', a.evo.exercicios].filter(Boolean).join(' · '))}</small>` : ehAvaliacao(a) && anamDoAtend(a.id) ? '<small class="obs">anamnese registrada</small>' : a.obs ? `<small class="obs">${esc(a.obs)}</small>` : ''}</div>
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
    <section class="card"><div class="cab-s"><h3>Terapias do prontuário</h3><button class="btn sm" data-act="formTerapias">Editar</button></div>
      <p class="mu small">Aparecem para marcar na anamnese e na evolução de cada sessão.</p>
      ${terChips(terapias())}
    </section>
    <section class="card"><h3>Backup</h3>
      <p class="mu small">Os dados ficam neste navegador. Baixe uma cópia de vez em quando. Os anexos (arquivos) ficam guardados neste aparelho e não entram no backup.</p><p class="mu small" id="usoArq"></p>
      <div class="linha-b"><button class="btn" data-act="backup">Baixar backup</button><label class="btn">Restaurar<input type="file" accept=".json,application/json" data-change="restaurar" hidden></label></div>
    </section>` : `
    <section class="card larga"><h3>O que você pode fazer</h3>
      <ul class="pontos">
        <li>Ver e organizar a sua agenda (as agendas das outras ficam só com a administração).</li>
        <li>Agendar, remarcar, cancelar e bloquear horários na sua agenda.</li>
        <li>Cadastrar pacientes, vender pacotes e preencher o prontuário: anamnese na consulta inicial e evolução em cada sessão.</li>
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
ACT.formTerapias = () => modal(`<form class="frm" data-form="salvaTerapias">${cabModal('Terapias do prontuário')}
    <label>Uma por linha<textarea name="l" rows="12">${esc(terapias().join('\n'))}</textarea></label>
    <div class="acoes"><button type="button" class="btn" data-act="fechar">Voltar</button><button class="btn pri">Salvar</button></div>
  </form>`);
FORM.salvaTerapias = f => {
  const l = [...new Set(f.l.value.split('\n').map(x => x.trim().slice(0, 40)).filter(Boolean))];
  if (!l.length) return toast('Deixe pelo menos uma terapia.');
  DB.config.terapias = l; save(); fechar(); render(); toast('Terapias salvas.');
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
    <label class="chk"><input type="checkbox" name="anamnese" ${t && t.anamnese ? 'checked' : ''}> É consulta inicial (pede a anamnese)</label>
    <label class="chk"><input type="checkbox" name="ativo" ${!t || t.ativo ? 'checked' : ''}> Ativo</label>
    <div class="acoes"><button type="button" class="btn" data-act="fechar">Voltar</button><button class="btn pri">Salvar</button></div>
  </form>`);
};
FORM.salvaTipo = f => {
  const d = { nome: f.nome.value.trim(), dur: Math.max(5, parseInt(f.dur.value, 10) || 30), valor: num(f.valor.value), usaPacote: f.usaPacote.checked, anamnese: f.anamnese.checked, ativo: f.ativo.checked };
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
/* exportar: botão na agenda (qualquer pessoa, os dados já estão no próprio aparelho) e em Ajustes */
const IC_BAIXAR = svg('<path d="M12 4v11M7.5 11 12 15.5 16.5 11M5 19.5h14"/>');
ACT.backup = () => {
  if (!ME) return;
  const b = new Blob([JSON.stringify(DB)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(b); a.download = `lovet-backup-${isoD(Date.now())}.json`;
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  toast(VIEW === 'agenda' ? 'Arquivo baixado. É só enviar esse arquivo.' : 'Backup baixado.');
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
/* =============================================================
   ANEXOS DO PACIENTE (exames, raio-X, laudos, fotos, vídeos)
   Os arquivos ficam no IndexedDB do aparelho (cabe muito mais que o
   localStorage); em DB.arquivos fica só a ficha de cada arquivo.
   ============================================================= */
const CAT_ARQ = ['Exame', 'Raio-X', 'Laudo', 'Receita', 'Foto', 'Vídeo', 'Termo assinado', 'Outro'];
const MAX_ARQ = 50 * 1024 * 1024;   // 50 MB por arquivo
const IDB = (() => {
  let dbp = null;
  const abre = () => dbp || (dbp = new Promise((res, rej) => {
    const r = indexedDB.open('lovet_arquivos', 1);
    r.onupgradeneeded = () => { const d = r.result; if (!d.objectStoreNames.contains('arq')) d.createObjectStore('arq'); if (!d.objectStoreNames.contains('mini')) d.createObjectStore('mini'); };
    r.onsuccess = () => res(r.result); r.onerror = () => { dbp = null; rej(r.error); };
  }));
  const tx = (stores, modo, fn) => abre().then(d => new Promise((res, rej) => {
    const t = d.transaction(stores, modo); let out;
    Promise.resolve(fn(t)).then(v => { out = v; });
    t.oncomplete = () => res(out instanceof IDBRequest ? out.result : out); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error);
  }));
  return {
    get: (st, k) => tx([st], 'readonly', t => t.objectStore(st).get(k)),
    put: (k, arq, mini) => tx(['arq', 'mini'], 'readwrite', t => { t.objectStore('arq').put(arq, k); if (mini) t.objectStore('mini').put(mini, k); }),
    del: k => tx(['arq', 'mini'], 'readwrite', t => { t.objectStore('arq').delete(k); t.objectStore('mini').delete(k); }),
    /* apaga tudo de um modo (ex.: a demonstração antiga) */
    limpaPrefixo: pre => tx(['arq', 'mini'], 'readwrite', t => ['arq', 'mini'].forEach(st => {
      const c = t.objectStore(st).openCursor();
      c.onsuccess = () => { const cur = c.result; if (!cur) return; if (String(cur.key).startsWith(pre)) cur.delete(); cur.continue(); };
    }))
  };
})();
const chaveArq = id => `${MODO}:${id}`;
const arquivosDe = animalId => (DB.arquivos || []).filter(x => x.animalId === animalId).sort((a, b) => b.criadoEm - a.criadoEm);
const tipoArq = x => /^image\//.test(x.tipo) ? 'img' : /^video\//.test(x.tipo) ? 'video' : /pdf/.test(x.tipo) || /\.pdf$/i.test(x.nome) ? 'pdf' : 'doc';
const fmtTam = b => b >= 1073741824 ? Math.round(b / 1073741824) + ' GB' : b >= 1048576 ? (b / 1048576).toFixed(1).replace('.', ',') + ' MB' : Math.max(1, Math.round(b / 1024)) + ' KB';
const podeApagarArq = x => isAdm() || (!!ME && x.criadoPor === ME.id);
const IC_ARQ = {
  img: svg('<rect x="3" y="4" width="18" height="16" rx="2.5"/><circle cx="9" cy="10" r="1.8"/><path d="m21 16-5.2-5.2L6 20"/>'),
  video: svg('<rect x="3" y="5" width="13" height="14" rx="2.5"/><path d="m16 10 5-3v10l-5-3"/>'),
  pdf: svg('<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/><path d="M8.5 13h7M8.5 16.5h5"/>'),
  doc: svg('<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/>'),
  clipe: svg('<path d="m20.5 11.5-8.2 8.2a5.2 5.2 0 0 1-7.4-7.4l8.6-8.6a3.5 3.5 0 0 1 5 5l-8.6 8.6a1.8 1.8 0 0 1-2.5-2.5l7.9-7.9"/>')
};
const adivinhaCat = f => /^image\//.test(f.type) ? 'Foto' : /^video\//.test(f.type) ? 'Vídeo' : /pdf/.test(f.type) ? 'Exame' : 'Outro';

/* miniaturas: as <img data-mini> são preenchidas depois de desenhar a tela */
const MINIS = new Map();
function preencheMinis() {
  document.querySelectorAll('img[data-mini]:not([src])').forEach(async img => {
    const id = img.dataset.mini;
    let u = MINIS.get(id);
    if (u === undefined) {
      try { const b = await IDB.get('mini', chaveArq(id)); u = b ? URL.createObjectURL(b) : null; } catch (e) { u = null; }
      MINIS.set(id, u);
    }
    if (u) img.src = u; else img.closest('.arq-t')?.classList.add('sem-mini');
  });
}
new MutationObserver(() => requestAnimationFrame(preencheMinis)).observe(document.body, { childList: true, subtree: true });

/* imagens: reduz para no máximo 2000 px (economiza espaço) e gera a miniatura */
const carregaImg = f => new Promise((res, rej) => { const u = URL.createObjectURL(f), i = new Image(); i.onload = () => res([i, u]); i.onerror = () => { URL.revokeObjectURL(u); rej(new Error('img')); }; i.src = u; });
const paraBlob = (fonte, w, h, max, q) => new Promise(res => {
  const k = Math.min(1, max / Math.max(w, h)), c = document.createElement('canvas');
  c.width = Math.round(w * k); c.height = Math.round(h * k);
  const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(fonte, 0, 0, c.width, c.height);
  c.toBlob(b => res(b), 'image/jpeg', q);
});
function quadroVideo(f) {
  return new Promise(res => {
    const u = URL.createObjectURL(f), v = document.createElement('video');
    const fim = r => { clearTimeout(t); URL.revokeObjectURL(u); res(r); };
    const t = setTimeout(() => fim(null), 6000);
    v.muted = true; v.playsInline = true; v.preload = 'auto';
    v.onloadeddata = () => { v.currentTime = Math.min(1, (v.duration || 2) / 3); };
    v.onseeked = () => paraBlob(v, v.videoWidth, v.videoHeight, 360, 0.72).then(fim, () => fim(null));
    v.onerror = () => fim(null);
    v.src = u;
  });
}
async function preparaArq(f) {
  if (/^image\/(jpeg|png|webp|gif|bmp)$/.test(f.type)) {
    try {
      const [img, u] = await carregaImg(f);
      const w = img.naturalWidth, h = img.naturalHeight;
      const full = f.size > 600 * 1024 || Math.max(w, h) > 2000 ? await paraBlob(img, w, h, 2000, 0.85) : null;
      const mini = await paraBlob(img, w, h, 360, 0.72);
      URL.revokeObjectURL(u);
      return full && full.size < f.size ? { blob: full, tipo: 'image/jpeg', mini } : { blob: f, tipo: f.type, mini };
    } catch (e) { return { blob: f, tipo: f.type, mini: null }; }
  }
  if (/^video\//.test(f.type)) return { blob: f, tipo: f.type, mini: await quadroVideo(f) };
  return { blob: f, tipo: f.type || 'application/octet-stream', mini: null };
}

/* ---------- telas ---------- */
const botaoAnexar = (animalId, atId, rot = 'Anexar arquivo', cls = 'btn') => `<label class="${cls}">${IC_ARQ.clipe}${rot}<input type="file" multiple hidden data-change="anexarArq" data-animal="${animalId}" data-at="${atId || ''}" accept="image/*,video/*,application/pdf,.pdf,.doc,.docx,.xls,.xlsx,.txt"></label>`;
function cartaoArq(x) {
  const t = tipoArq(x);
  return `<button class="arq" data-act="verArq" data-id="${x.id}" title="${esc(x.nome)}">
    <span class="arq-t t-${t}">${t === 'img' || t === 'video' ? `<img data-mini="${x.id}" alt="">` : ''}<i>${IC_ARQ[t]}</i>${t === 'video' ? '<em class="play">▶</em>' : ''}</span>
    <span class="arq-n">${esc(x.desc || x.nome)}</span>
    <small><span class="tag">${esc(x.cat)}</span> ${dataCurta(x.criadoEm)}</small>
  </button>`;
}
function cardAnexos(a) {
  const l = arquivosDe(a.id);
  return `<section class="card larga"><div class="cab-s"><h3>Anexos <span class="cont">${l.length}</span></h3>
      <div class="linha-b sem-m">${botaoAnexar(a.id, '', 'Anexar', 'btn sm')}<label class="btn sm so-cel">${IC.mais}Foto<input type="file" accept="image/*" capture="environment" hidden data-change="anexarArq" data-animal="${a.id}" data-at=""></label></div></div>
    ${l.length ? `<div class="arqs">${l.map(cartaoArq).join('')}</div>` : `<p class="mu small">Exames, raio-X, laudos, receitas, fotos e vídeos do paciente. Os arquivos ficam guardados neste aparelho.</p>`}
  </section>`;
}
function blocoAnexosAt(a) {
  const l = (DB.arquivos || []).filter(x => x.atendId === a.id);
  return `<div class="pront"><div class="cab-s"><h4>Anexos desta sessão</h4></div>
    ${l.length ? `<div class="arqs mini">${l.map(cartaoArq).join('')}</div>` : '<p class="mu small">Fotos, vídeos da marcha, exames trazidos pelo tutor…</p>'}
    <div class="linha-b">${botaoAnexar(a.animalId, a.id, 'Anexar', 'btn sm')}</div></div>`;
}

/* ---------- anexar ---------- */
let ANX = null;
CHG.anexarArq = el => {
  const fs = [...el.files]; el.value = '';
  if (!fs.length) return;
  const grandes = fs.filter(f => f.size > MAX_ARQ);
  if (grandes.length) toast(`${grandes.length === 1 ? 'Um arquivo passou' : grandes.length + ' arquivos passaram'} de 50 MB e ${grandes.length === 1 ? 'ficou' : 'ficaram'} de fora.`);
  const ok = fs.filter(f => f.size <= MAX_ARQ);
  if (!ok.length) return;
  ANX = { animalId: el.dataset.animal, atendId: el.dataset.at || '', arqs: ok.map(f => ({ f, cat: adivinhaCat(f) })) };
  formAnexos();
};
function formAnexos() {
  const an = animal(ANX.animalId) || {};
  const ats = DB.atend.filter(x => x.animalId === an.id && x.status !== 'cancelado' && x.inicio < addDias(dia0(), 1)).sort((x, y) => y.inicio - x.inicio).slice(0, 30);
  const n = ANX.arqs.length;
  modal(`<form class="frm" data-form="salvaAnexos">${cabModal(n === 1 ? 'Anexar arquivo' : `Anexar ${n} arquivos`, `<span class="esp-in">${espIc(an.especie)}${esc(an.nome || '')}</span>`)}
    <div class="anx-l">${ANX.arqs.map((x, i) => { const t = tipoArq({ tipo: x.f.type, nome: x.f.name }); return `<div class="anx">
      <span class="arq-t t-${t}"><i>${IC_ARQ[t]}</i></span>
      <div class="anx-c"><b>${esc(x.f.name)}</b><small>${fmtTam(x.f.size)}</small></div>
      <select name="cat${i}" aria-label="Tipo do arquivo">${opts(CAT_ARQ, x.cat)}</select></div>`; }).join('')}</div>
    <label>Descrição ${n > 1 ? '(vale para todos)' : ''}<input name="desc" maxlength="80" placeholder="Ex.: Raio-X do joelho direito, pós-operatório"></label>
    <label>Ligar a um atendimento (opcional)<select name="atendId">${opts([['', 'Nenhum']].concat(ats.map(x => [x.id, `${dataCurta(x.inicio)} · ${(tipo(x.tipoId) || {}).nome || ''}`])), ANX.atendId)}</select></label>
    <p class="mu small">Imagens grandes são reduzidas para economizar espaço. Os arquivos ficam guardados neste aparelho.</p>
    <div class="acoes"><button type="button" class="btn" data-act="fechar">Voltar</button><button class="btn pri" id="btAnx">${n === 1 ? 'Anexar' : `Anexar ${n}`}</button></div>
  </form>`);
}
let SALVANDO_ANX = false;
FORM.salvaAnexos = async f => {
  if (!ANX || SALVANDO_ANX) return;
  SALVANDO_ANX = true;
  const bt = $('#btAnx'), desc = f.desc.value.trim(), atendId = f.atendId.value || null, feitos = [];
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => { });   // pede para o navegador não apagar
  try {
    for (let i = 0; i < ANX.arqs.length; i++) {
      const { f: arq } = ANX.arqs[i];
      if (bt) { bt.disabled = true; bt.textContent = ANX.arqs.length > 1 ? `Salvando ${i + 1} de ${ANX.arqs.length}…` : 'Salvando…'; }
      const p = await preparaArq(arq), id = uid();
      await IDB.put(chaveArq(id), p.blob, p.mini);
      const x = { id, animalId: ANX.animalId, atendId, nome: arq.name.slice(0, 120), tipo: p.tipo, tam: p.blob.size, cat: f['cat' + i].value, desc, criadoEm: Date.now(), criadoPor: ME.id };
      DB.arquivos.push(x); feitos.push(x);
    }
  } catch (e) {
    toast(e && e.name === 'QuotaExceededError' ? 'Sem espaço no aparelho para mais arquivos.' : 'Não foi possível salvar o arquivo.');
  }
  SALVANDO_ANX = false;
  if (feitos.length) save();
  const at = atendId && ANX.atendId === atendId ? atendId : '';
  ANX = null; render();
  if (at) ACT.verAg(at); else fechar();
  if (feitos.length) toast(feitos.length === 1 ? 'Arquivo anexado.' : `${feitos.length} arquivos anexados.`);
};

/* ---------- ver, baixar, excluir ---------- */
let URL_ARQ = null;
ACT.verArq = async id => {
  const x = byId(DB.arquivos, id); if (!x) return;
  const an = animal(x.animalId) || {}, at = x.atendId && byId(DB.atend, x.atendId), t = tipoArq(x);
  modal(`${cabModal(esc(x.desc || x.nome), `<span class="esp-in">${espIc(an.especie)}${esc(an.nome || '')}</span> · ${esc(x.cat)}`)}
    <div class="arq-ver t-${t}" id="arqVer"><p class="mu">Carregando…</p></div>
    <div class="kv">
      <div><span>Arquivo</span><b class="quebra">${esc(x.nome)}</b><small>${fmtTam(x.tam)}</small></div>
      <div><span>Anexado</span><b>${dataMedia(x.criadoEm)}</b><small>por ${esc(curto((user(x.criadoPor) || {}).nome) || '—')}</small></div>
      ${at ? `<div><span>Atendimento</span><b>${dataCurta(at.inicio)}</b><small>${esc((tipo(at.tipoId) || {}).nome || '')}</small></div>` : ''}
    </div>
    <div class="acoes-grade">
      <a class="btn pri" id="arqAbrir" target="_blank" rel="noopener" hidden>Abrir</a>
      <a class="btn" id="arqBaixar" download="${esc(x.nome)}" hidden>Baixar</a>
      <button class="btn" data-act="editArq" data-id="${x.id}">Editar</button>
      ${at ? `<button class="btn" data-act="verAg" data-id="${at.id}">Ver o atendimento</button>` : ''}
      <button class="btn" data-act="verPac" data-id="${an.id}">Ficha do paciente</button>
      ${podeApagarArq(x) ? `<button class="btn perigo" data-act="arqExcluir" data-id="${x.id}">Excluir</button>` : ''}
    </div>`);
  let b = null;
  try { b = await IDB.get('arq', chaveArq(id)); } catch (e) { }
  const box = $('#arqVer'); if (!box) return;
  if (!b) { box.innerHTML = '<p class="mu">Arquivo não encontrado neste aparelho. Os anexos ficam guardados só no aparelho onde foram adicionados.</p>'; return; }
  if (URL_ARQ) URL.revokeObjectURL(URL_ARQ);
  URL_ARQ = URL.createObjectURL(b);
  box.innerHTML = t === 'img' ? `<img src="${URL_ARQ}" alt="${esc(x.desc || x.nome)}">`
    : t === 'video' ? `<video src="${URL_ARQ}" controls playsinline preload="metadata"></video>`
    : `<span class="arq-t t-${t} gd"><i>${IC_ARQ[t]}</i></span><p class="mu small">${t === 'pdf' ? 'Toque em Abrir para ver o PDF.' : 'Toque em Baixar para abrir no aparelho.'}</p>`;
  const ab = $('#arqAbrir'), bx = $('#arqBaixar');
  if (ab && t !== 'doc') { ab.href = URL_ARQ; ab.hidden = false; }
  if (bx) { bx.href = URL_ARQ; bx.hidden = false; }
};
ACT.editArq = id => {
  const x = byId(DB.arquivos, id); if (!x) return;
  const ats = DB.atend.filter(a => a.animalId === x.animalId && a.status !== 'cancelado').sort((a, b) => b.inicio - a.inicio).slice(0, 40);
  modal(`<form class="frm" data-form="salvaArqEd" data-id="${x.id}">${cabModal('Editar anexo')}
    <div class="g2"><label>Tipo<select name="cat">${opts(CAT_ARQ, x.cat)}</select></label>
      <label>Atendimento<select name="atendId">${opts([['', 'Nenhum']].concat(ats.map(a => [a.id, `${dataCurta(a.inicio)} · ${(tipo(a.tipoId) || {}).nome || ''}`])), x.atendId || '')}</select></label></div>
    <label>Descrição<input name="desc" maxlength="80" value="${esc(x.desc)}"></label>
    <div class="acoes"><button type="button" class="btn" data-act="verArq" data-id="${x.id}">Voltar</button><button class="btn pri">Salvar</button></div>
  </form>`);
};
FORM.salvaArqEd = f => {
  const x = byId(DB.arquivos, f.dataset.id); if (!x) return;
  Object.assign(x, { cat: f.cat.value, atendId: f.atendId.value || null, desc: f.desc.value.trim() });
  save(); render(); ACT.verArq(x.id); toast('Anexo atualizado.');
};
ACT.arqExcluir = async id => {
  const x = byId(DB.arquivos, id); if (!x || !podeApagarArq(x)) return;
  if (!await perguntar(`Excluir o anexo <b>${esc(x.desc || x.nome)}</b>? O arquivo é apagado deste aparelho.`, 'Excluir')) return;
  DB.arquivos = DB.arquivos.filter(y => y.id !== id); save();
  IDB.del(chaveArq(id)).catch(() => { });
  const u = MINIS.get(id); if (u) URL.revokeObjectURL(u); MINIS.delete(id);
  fechar(); render(); toast('Anexo excluído.');
};
/* espaço usado (Ajustes) */
async function usoArmazenamento() {
  const el = $('#usoArq'); if (!el) return;
  const n = (DB.arquivos || []).length, tot = (DB.arquivos || []).reduce((s, x) => s + (x.tam || 0), 0);
  let livre = '';
  try { if (navigator.storage && navigator.storage.estimate) { const e = await navigator.storage.estimate(); livre = ` · cabem cerca de ${fmtTam(Math.max(0, e.quota - e.usage))} a mais`; } } catch (e) { }
  el.textContent = `${n} ${n === 1 ? 'anexo' : 'anexos'} (${fmtTam(tot)})${livre}.`;
}

/* demonstração: alguns anexos fictícios gerados na hora */
function pdfFicticio(titulo, linhas) {
  const e = s => s.replace(/[\\()]/g, m => '\\' + m);
  const c = ['BT', '/F1 17 Tf', '56 770 Td', `(${e(titulo)}) Tj`, '/F1 10 Tf', '0 -22 Td', '(DOCUMENTO FICTÍCIO - DEMONSTRAÇÃO DO SISTEMA LOVET) Tj', '/F1 12 Tf', '0 -34 Td']
    .concat(...linhas.map(l => [`(${e(l)}) Tj`, '0 -19 Td'])).concat(['ET']).join('\n');
  const objs = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>', `<< /Length ${c.length} >>\nstream\n${c}\nendstream`];
  let s = '%PDF-1.4\n'; const off = [];
  objs.forEach((o, i) => { off.push(s.length); s += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const x = s.length;
  s += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${off.map(o => String(o).padStart(10, '0') + ' 00000 n \n').join('')}trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${x}\n%%EOF`;
  return new Blob([Uint8Array.from(s, ch => ch.charCodeAt(0) & 255)], { type: 'application/pdf' });
}
function raioXFicticio(rotulo) {
  return new Promise(res => {
    const c = document.createElement('canvas'); c.width = 900; c.height = 1100; const g = c.getContext('2d');
    const gr = g.createRadialGradient(450, 550, 80, 450, 550, 700); gr.addColorStop(0, '#2b3437'); gr.addColorStop(1, '#070909'); g.fillStyle = gr; g.fillRect(0, 0, 900, 1100);
    g.fillStyle = 'rgba(225,235,235,.78)'; g.shadowColor = 'rgba(255,255,255,.35)'; g.shadowBlur = 24;
    const osso = (x, y, w, h, r) => { g.beginPath(); if (g.roundRect) g.roundRect(x, y, w, h, r); else g.rect(x, y, w, h); g.fill(); };
    osso(380, 40, 120, 470, 50); osso(345, 455, 190, 95, 45);   // fêmur
    osso(355, 585, 175, 80, 35); osso(390, 625, 105, 460, 45);  // tíbia
    g.beginPath(); g.ellipse(560, 520, 30, 40, 0, 0, 7); g.fill();   // patela
    g.shadowBlur = 0; g.fillStyle = 'rgba(180,190,195,.95)'; osso(470, 610, 26, 190, 8);  // placa
    g.fillStyle = '#0c1012'; [640, 680, 720, 760].forEach(y => { g.beginPath(); g.arc(483, y, 6, 0, 7); g.fill(); });
    g.fillStyle = 'rgba(255,255,255,.75)'; g.font = '600 26px sans-serif'; g.fillText(rotulo, 40, 1060);
    g.font = '700 22px sans-serif'; g.fillStyle = 'rgba(255,210,120,.9)'; g.fillText('IMAGEM FICTÍCIA · DEMONSTRAÇÃO', 40, 60);
    c.toBlob(b => res(b), 'image/jpeg', 0.84);
  });
}
async function anexosDemo(lista) {
  try {
    await IDB.limpaPrefixo('demo:');
    for (const [x, gera] of lista) {
      const b = await gera();
      const mini = x.tipo.startsWith('image/') ? await new Promise(r => { const i = new Image(), u = URL.createObjectURL(b); i.onload = () => { paraBlob(i, i.naturalWidth, i.naturalHeight, 360, 0.72).then(m => { URL.revokeObjectURL(u); r(m); }); }; i.onerror = () => r(null); i.src = u; }) : null;
      x.tam = b.size;
      await IDB.put('demo:' + x.id, b, mini);
    }
    save(); MINIS.clear(); preencheMinis();
  } catch (e) { }
}

function gerarDemo() {
  DB = novoDB(); DB.demo = true; DB.demoVer = DEMO_VER;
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
  /* prontuário fictício: [diagnóstico, cirurgia, marcha, dor na avaliação, objetivos] */
  const CLIN = {
    Thor: ['Ruptura do ligamento cruzado cranial, joelho direito', 'TPLO no joelho direito há 3 semanas', 'Claudicação moderada', 6, 'Voltar a apoiar o membro e ganhar massa muscular na coxa'],
    Mel: ['Doença do disco intervertebral (T12-T13)', 'Hemilaminectomia há 1 mês', 'Não anda sozinho', 4, 'Recuperar a marcha sem apoio e a propriocepção'],
    Nina: ['Fratura de fêmur esquerdo consolidada', 'Osteossíntese com placa há 2 meses', 'Claudicação leve', 3, 'Recuperar a massa muscular e a amplitude do quadril'],
    Bob: ['Displasia coxofemoral leve', 'Não', 'Claudicação leve', 4, 'Controlar a dor e fortalecer os membros pélvicos'],
    Zeus: ['Displasia coxofemoral bilateral', 'Não', 'Claudicação moderada', 7, 'Controlar a dor, fortalecer e perder 3 kg'],
    Luna: ['Tendinite bicipital, membro torácico esquerdo', 'Não', 'Claudicação leve', 5, 'Reduzir a inflamação e voltar ao agility aos poucos'],
    Fred: ['Extrusão de disco (T13-L1)', 'Hemilaminectomia há 3 semanas', 'Não anda sozinho', 5, 'Voltar a andar sem apoio; cuidado com calor (braquicefálico)'],
    Mia: ['Obesidade (escore 8 de 9) com dor articular', 'Não', 'Normal', 3, 'Perder 1,5 kg com segurança e melhorar a mobilidade'],
    Toby: ['Artrose nos cotovelos', 'Não', 'Claudicação moderada', 6, 'Conforto, controle da dor e manter os passeios'],
    Pipoca: ['Luxação de patela grau III, joelho esquerdo', 'Trocleoplastia e transposição da tuberosidade há 4 semanas', 'Claudicação moderada', 5, 'Apoio total do membro e joelho estável'],
    Amora: ['Idosa com artrose generalizada', 'Não', 'Claudicação leve', 4, 'Manter a mobilidade e a qualidade de vida'],
    Bento: ['Fratura de tíbia direita após atropelamento', 'Osteossíntese há 6 semanas', 'Claudicação grave', 6, 'Voltar a apoiar o membro pélvico direito'],
    Max: ['Displasia de cotovelo (fragmentação do processo coronoide)', 'Artroscopia bilateral há 5 semanas', 'Claudicação moderada', 5, 'Fortalecer os membros torácicos e reduzir a dor'],
    Frida: ['Paraparesia por mielopatia compressiva', 'Não', 'Não anda sozinho', 3, 'Estimular a marcha e evitar atrofia'],
    Simba: ['Fratura de pelve', 'Osteossíntese de ílio há 4 semanas', 'Claudicação moderada', 5, 'Recuperar a marcha e a massa muscular'],
    Cacau: ['Luxação de patela bilateral grau II', 'Não', 'Claudicação leve', 3, 'Fortalecer o quadríceps e estabilizar as patelas'],
    Pandora: ['Fraqueza dos membros pélvicos após pododermatite', 'Não', 'Claudicação leve', 3, 'Recuperar a força e o apoio correto das patas'],
    Apolo: ['Ruptura parcial do ligamento cruzado, tratamento conservador', 'Não', 'Claudicação leve', 4, 'Estabilizar o joelho com fortalecimento, evitando cirurgia'],
    Dudu: ['Hérnia de disco cervical (C3-C4)', 'Não', 'Normal', 6, 'Controlar a dor cervical e evitar recidiva'],
    Kiara: ['Fraqueza nos membros pélvicos, em investigação', 'Não', 'Claudicação leve', 4, 'Investigar a causa e fortalecer']
  };
  const CAT = { Mel: 'neuro', Fred: 'neuro', Frida: 'neuro', Dudu: 'neuro', Kiara: 'neuro', Zeus: 'cron', Bob: 'cron', Toby: 'cron', Amora: 'cron', Luna: 'cron', Mia: 'cron', Pandora: 'cron' };
  const PLANO = { orto: ['Cinesioterapia', 'Hidroesteira', 'Laser', 'Propriocepção'], neuro: ['Cinesioterapia', 'Eletroterapia', 'Hidroesteira', 'Propriocepção'], cron: ['Hidroesteira', 'Laser', 'Termoterapia', 'Massagem'] };
  const MED = { orto: 'Meloxicam a cada 24 h até o fim do mês; dipirona se tiver dor', neuro: 'Gabapentina a cada 12 h; prednisolona em redução', cron: 'Condroitina e glucosamina todo dia; dipirona se tiver dor' };
  const EXAME = { orto: 'Raio-X do membro no pós-operatório', neuro: 'Tomografia da coluna', cron: 'Raio-X das articulações; hemograma e bioquímico normais' };
  const ENC = ['Veterinário clínico da família', 'Ortopedista que fez a cirurgia', 'Neurologista', 'Veio por indicação de outro tutor'];
  const AMB = ['Casa com piso cerâmico e uma escada', 'Apartamento com piso laminado; sobe no sofá e na cama', 'Casa com quintal de grama'];
  const EXER = {
    orto: ['Hidroesteira 12 min, água na altura do joelho, velocidade baixa.', 'Senta-levanta 3x8; transferência de peso com o membro bom elevado, 5x10 s.', 'Cavaletes baixos, 4 passagens; caminhada em rampa leve 5 min.', 'Laser no joelho; flexão e extensão passivas 3x15 e alongamento.'],
    neuro: ['Estação assistida na bola 3x1 min; estímulo do reflexo flexor.', 'Hidroesteira 8 min com apoio; eletroestimulação nos membros pélvicos 15 min.', 'Propriocepção no colchonete e no disco de equilíbrio; pedalagem passiva 3x20.', 'Caminhada assistida com faixa 5 min; tapete de texturas.'],
    cron: ['Hidroesteira 15 min; laser nas articulações.', 'Compressa morna 10 min antes; caminhada em zigue-zague entre cones.', 'Magnetoterapia 20 min; massagem e alongamentos leves.', 'Fortalecimento com os membros da frente elevados, 3x10.']
  };
  const RESP = ['Colaborou bem, sem sinal de dor nos exercícios.', 'Cansou na metade da esteira; reduzir o tempo na próxima.', 'Apoio do membro mais firme que na última sessão.', 'Agitado no início, depois relaxou.', 'Tutor conta que voltou a subir no sofá.', 'Um pouco dolorido no começo; melhorou depois do laser.'];
  const CASA = ['Manter senta-levanta 2 vezes ao dia.', 'Evitar escada e piso liso; tapetes no corredor.', 'Compressa morna 10 min à noite.'];
  const anamDemo = (an, at, v, sess, freq) => {
    const c = CLIN[an.nome]; if (!c) return 5;
    const cat = CAT[an.nome] || 'orto', n = DB.anamneses.length;
    DB.anamneses.push({ id: 'am' + n + uid(), animalId: an.id, atendId: at.id, vetId: v.id, data: at.inicio, queixa: an.obs, diagnostico: c[0], cirurgia: c[1], encaminhado: ENC[n % ENC.length],
      exames: EXAME[cat], medicacoes: MED[cat], doencas: n % 4 === 1 ? 'Alergia alimentar (frango)' : '', ambiente: AMB[n % AMB.length],
      atividade: cat === 'cron' ? 'Passeios curtos, 2 vezes ao dia' : 'Repouso; passeios só na guia', alimentacao: 'Ração seca, 2 refeições por dia',
      peso: an.peso || null, escore: an.nome === 'Mia' ? '8' : String(4 + n % 3), marcha: c[2], proprio: cat === 'neuro' ? 'Diminuída' : 'Normal', dor: c[3], postura: cat === 'neuro' ? 'Cifose leve' : '',
      amplitude: cat === 'orto' ? 'Flexão do joelho reduzida, cerca de 90°; extensão completa' : cat === 'cron' ? 'Extensão do quadril reduzida, com dor no fim do movimento' : '',
      musculatura: cat === 'neuro' ? 'Atrofia dos membros pélvicos' : 'Atrofia leve na coxa do membro afetado',
      neuro: cat === 'neuro' ? 'Reflexo patelar aumentado; dor profunda presente' : 'Sem alterações',
      objetivos: c[4], terapias: PLANO[cat], frequencia: freq, sessoesPrev: sess || null, casa: CASA[n % CASA.length], criadoEm: at.inicio + 50 * 6e4, criadoPor: v.id });
    return c[3];
  };
  const evoDemo = (nome, j, sess, dor0, s, vid) => {
    const cat = CAT[nome] || 'orto', r = rnd();
    const estado = r < 0.62 ? 'melhor' : r < 0.9 ? 'igual' : 'pior';
    const dor = Math.max(0, Math.min(10, Math.round(dor0 - (dor0 - 1) * Math.min(1, j / sess * 1.4) + (rnd() - 0.5) * 1.2 + (estado === 'pior' ? 1 : 0))));
    const ter = PLANO[cat].filter(() => rnd() < 0.7);
    return { estado, dor, terapias: ter.length ? ter : PLANO[cat].slice(0, 2), exercicios: EXER[cat][j % 4], resposta: RESP[Math.floor(rnd() * RESP.length)], casa: j % 3 === 0 ? CASA[j % CASA.length] : '', em: s + 50 * 6e4, por: vid };
  };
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
      const av = { id: uid() + 'v' + k, animalId: an.id, vetId: v.id, tipoId: tAval.id, inicio: aval, dur: 60, status: aval < agora ? 'atendido' : 'agendado', pacoteId: null, valor: tAval.valor, desconta: false, obs: '', serie: null, criadoEm: aval - 3 * 864e5, criadoPor: rec.id };
      DB.atend.push(av);
      const dor0 = aval < agora ? anamDemo(an, av, v, sess, `${pad.length} vezes por semana`) : 5;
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
          obs: '', evo: passou && !falta && s < hoje ? evoDemo(nome, j, sess, dor0, s, v.id) : null,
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
    const at = { id: uid() + 'n' + i, animalId: an.id, vetId: v.id, tipoId: tAval.id, inicio: ini, dur: 60, status: foi ? 'atendido' : 'agendado', pacoteId: null, valor: tAval.valor, desconta: false, obs: '', serie: null, criadoEm: agora, criadoPor: rec.id };
    DB.atend.push(at);
    if (foi) anamDemo(an, at, v, 0, '');
    if (foi) pagar(tAval.valor, ini + 55 * 6e4, `${tAval.nome} · ${nome}`, { k: 'atend', id: at.id }, v.id, an.id);
  });
  /* bloqueios e despesas */
  let sex = addDias(seg, 4); if (sex < hoje) sex = addDias(sex, 7);
  DB.bloqueios.push({ id: uid() + 'b1', vetId: null, inicio: sex + 12 * 36e5, fim: sex + 13 * 36e5, motivo: 'Reunião de equipe', criadoPor: rec.id, criadoEm: agora });
  DB.bloqueios.push({ id: uid() + 'b2', vetId: V[1].id, inicio: addDias(hoje, 1) + 12 * 36e5, fim: addDias(hoje, 1) + 13.5 * 36e5, motivo: 'Almoço', criadoPor: V[1].id, criadoEm: agora });
  [['Material de fisioterapia (faixas e bolas)', 236, 2, 'Material'], ['Conta de energia', 418.9, 9, 'Despesa'], ['Produtos de limpeza', 87.5, 1, 'Despesa']].forEach(([desc, valor, dd, cat], i) => {
    DB.caixa.push({ id: uid() + 'd' + i, ts: addDias(hoje, -dd) + 10 * 36e5, tipo: 'S', valor, forma: 'PIX', desc, ref: null, vetId: null, animalId: null, cat, uid: rec.id });
  });
  /* anexos fictícios (os arquivos são gerados na hora, depois de salvar) */
  const pacN = nm => DB.animais.find(a => a.nome === nm);
  const anexosLista = [];
  const addArq = (nm, cat, desc, nomeArq, tipoA, gera) => {
    const an = pacN(nm); if (!an) return;
    const av = DB.atend.find(a => a.animalId === an.id && a.tipoId === tAval.id && a.status === 'atendido');
    const x = { id: 'arq' + anexosLista.length + uid(), animalId: an.id, atendId: av ? av.id : null, nome: nomeArq, tipo: tipoA, tam: 0, cat, desc, criadoEm: av ? av.inicio + 40 * 6e4 : agora, criadoPor: av ? av.vetId : rec.id };
    DB.arquivos.push(x); anexosLista.push([x, gera]);
  };
  addArq('Thor', 'Raio-X', 'Raio-X do joelho direito, pós-operatório', 'raiox-joelho-thor.jpg', 'image/jpeg', () => raioXFicticio('Thor · joelho direito · pós-operatório'));
  addArq('Thor', 'Laudo', 'Laudo do ortopedista', 'laudo-ortopedista-thor.pdf', 'application/pdf', async () => pdfFicticio('Laudo ortopédico - Thor', ['Paciente: Thor, Golden Retriever, macho, 31 kg.', 'Ruptura do ligamento cruzado cranial no joelho direito.', 'Realizada TPLO com placa e quatro parafusos.', 'Indicada reabilitação: 10 sessões, 2 vezes por semana.', 'Restrição de exercício por 8 semanas.']));
  addArq('Mel', 'Laudo', 'Laudo da tomografia da coluna', 'tomografia-mel.pdf', 'application/pdf', async () => pdfFicticio('Tomografia da coluna - Mel', ['Paciente: Mel, Dachshund, fêmea.', 'Extrusão de disco entre T12 e T13, com compressão medular.', 'Sugere-se descompressão cirúrgica e fisioterapia.']));
  addArq('Amora', 'Receita', 'Receita da medicação', 'receita-amora.pdf', 'application/pdf', async () => pdfFicticio('Receita - Amora', ['Condroitina e glucosamina: 1 comprimido ao dia, por 60 dias.', 'Dipirona: 10 gotas se houver dor, até 3 vezes ao dia.']));
  save();
  anexosDemo(anexosLista);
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
  /* a renovação automática a cada 3 dias foi desligada (17/12/2026): a clínica usou esta cópia
     com dados de verdade, que precisam ser exportados antes de passar para lovet-clinica.vercel.app */
  if (MODO === 'demo' && (!DB.users.length || DB.demoVer !== DEMO_VER)) gerarDemo();
  try {
    const s = JSON.parse(localStorage.getItem(SKEY) || 'null');
    if (s && s.modo === MODO && s.ate > Date.now()) { const u = user(s.uid); if (u && u.ativo) ME = u; }
  } catch (e) { }
  AG.data = dia0();
  render();
})();
