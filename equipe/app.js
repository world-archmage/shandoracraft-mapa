'use strict';
const { TIPOS, STATUS, limpar } = Schema;
const ORDEM = ['npcs', 'missoes', 'itens'];
const $ = (s) => document.querySelector(s);

/* ---------- utilidades ---------- */
function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v === false || v == null) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else if (k === 'value') el.value = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const k of kids.flat(Infinity)) if (k != null && k !== false) el.append(k.nodeType ? k : String(k));
  return el;
}
const slug = (s) => String(s).replace(/&[0-9a-fk-or]/gi, '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'sem-nome';
const semCor = (s) => String(s || '').replace(/&[0-9a-fk-or]/gi, '');
const fmtData = (iso) => { const d = new Date(iso); return isNaN(d) ? '' : d.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }); };
let tAviso;
function aviso(msg, tipo) {
  const el = $('#aviso'); el.textContent = msg; el.className = tipo || ''; el.style.display = 'block';
  clearTimeout(tAviso); tAviso = setTimeout(() => { el.style.display = 'none'; }, tipo === 'erro' ? 8000 : 3000);
}
function baixar(nome, texto, mime) {
  const a = h('a', { href: URL.createObjectURL(new Blob([texto], { type: mime })), download: nome }); a.click(); URL.revokeObjectURL(a.href);
}
const csvCel = (v) => '"' + String(v ?? '').replace(/"/g, '""') + '"';

/* ---------- acesso aos dados: planilha do Google ou, sem endereço, modo de teste no navegador ---------- */
const Store = {
  teste: !CONFIG.url,
  async chamar(corpo) {
    for (;;) {
      let senha = localStorage.getItem('sc-senha');
      if (!senha) { senha = prompt('Senha da equipe:'); if (!senha) throw new Error('Sem senha, sem acesso.'); }
      // sem cabeçalho de tipo: o navegador manda como texto simples e dispensa a checagem prévia (CORS) que o Apps Script não responde
      const r = await fetch(CONFIG.url, { method: 'POST', body: JSON.stringify({ ...corpo, senha, autor: autor() }) });
      const j = await r.json();
      if (j.erro === 'senha') { localStorage.removeItem('sc-senha'); aviso('Senha errada.', 'erro'); continue; }
      if (j.erro) throw new Error(j.erro);
      localStorage.setItem('sc-senha', senha);
      return j;
    }
  },
  local() { return JSON.parse(localStorage.getItem('sc-teste') || '{"npcs":[],"missoes":[],"itens":[],"historico":[]}'); },
  salvarLocal(d) { localStorage.setItem('sc-teste', JSON.stringify(d)); },
  async tudo() { return this.teste ? this.local() : this.chamar({ acao: 'tudo' }); },
  async criar(tipo, entrada) {
    if (!this.teste) return this.chamar({ acao: 'criar', tipo, entrada });
    const d = this.local(); let id = slug(entrada.nome), n = 2;
    while (d[tipo].some((e) => e.id === id)) id = slug(entrada.nome) + '-' + n++;
    const e = { ...entrada, id, rev: 1, criadoEm: new Date().toISOString(), atualizadoEm: new Date().toISOString(), atualizadoPor: autor() };
    d[tipo].push(e); d.historico.unshift({ quando: e.atualizadoEm, autor: autor(), acao: 'criou', tipo, id, nome: e.nome });
    this.salvarLocal(d); return e;
  },
  async editar(tipo, entrada) {
    if (!this.teste) return this.chamar({ acao: 'editar', tipo, entrada });
    const d = this.local(), i = d[tipo].findIndex((e) => e.id === entrada.id);
    if (i < 0) throw new Error('Este cadastro não existe mais.');
    if (d[tipo][i].rev !== entrada.rev) throw new Error('Outra pessoa salvou este cadastro antes. Recarregue a página para ver a versão nova.');
    const e = { ...entrada, rev: entrada.rev + 1, criadoEm: d[tipo][i].criadoEm, atualizadoEm: new Date().toISOString(), atualizadoPor: autor() };
    d[tipo][i] = e; d.historico.unshift({ quando: e.atualizadoEm, autor: autor(), acao: 'editou', tipo, id: e.id, nome: e.nome });
    this.salvarLocal(d); return e;
  },
  async apagar(tipo, id) {
    if (!this.teste) return this.chamar({ acao: 'apagar', tipo, id });
    const d = this.local(), e = d[tipo].find((x) => x.id === id);
    d[tipo] = d[tipo].filter((x) => x.id !== id);
    d.historico.unshift({ quando: new Date().toISOString(), autor: autor(), acao: 'apagou', tipo, id, nome: e ? e.nome : id });
    this.salvarLocal(d);
  },
};
const autor = () => localStorage.getItem('sc-autor') || 'desconhecido';

/* ---------- estado ---------- */
let db = { npcs: [], missoes: [], itens: [], historico: [] };
let ilhas = [];
let sujo = false; // há edição não salva
let rascunho = null; // cópia para "Duplicar"
const porId = (tipo, id) => db[tipo].find((e) => e.id === id);
const nomeDe = (tipo, id) => { const e = porId(tipo, id); return e ? e.nome : null; };
const rotIlha = (n) => { const i = ilhas.find((x) => x.n === n); return i ? `${n} · ${i.id} (${i.tam})` : String(n); };

async function carregar() {
  db = { npcs: [], missoes: [], itens: [], historico: [], ...(await Store.tudo()) };
  try { if (!ilhas.length) ilhas = (await (await fetch('../ilhas-mapa.json')).json()).ilhas; } catch { /* sem a lista, a ilha vira só número */ }
}

/* ---------- referências, avisos e usos ---------- */
function usos(tipo, e) {
  const out = [];
  const add = (t, x, como) => out.push({ tipo: t, e: x, como });
  if (tipo === 'itens') {
    for (const n of db.npcs) {
      if ((n.vende || []).some((r) => r.item === e.id)) add('npcs', n, 'vende');
      if ((n.drops || []).some((r) => r.item === e.id)) add('npcs', n, 'dropa');
    }
    for (const m of db.missoes) {
      if ((m.recompensaItens || []).some((r) => r.item === e.id)) add('missoes', m, 'dá de recompensa');
      if ((m.objetivos || []).some((o) => /item/.test(o.tipo) && slug(o.alvo) === slug(e.nome))) add('missoes', m, 'pede em objetivo');
    }
  } else if (tipo === 'npcs') {
    for (const m of db.missoes) {
      if (m.npcInicio === e.id) add('missoes', m, 'entrega');
      if (m.npcFim === e.id) add('missoes', m, 'recebe a conclusão de');
      if ((m.objetivos || []).some((o) => /NPC|mob/.test(o.tipo) && slug(o.alvo) === slug(e.nome))) add('missoes', m, 'é alvo de');
    }
  } else {
    for (const m of db.missoes) if ((m.preRequisitos || []).some((r) => r.missao === e.id)) add('missoes', m, 'é liberada por esta');
  }
  return out;
}

function avisos(tipo, e) {
  const A = [], erro = (m) => A.push({ n: 'erro', m }), av = (m) => A.push({ n: 'aviso', m }), info = (m) => A.push({ n: 'info', m });
  const refs = (lista, campo, alvo, rot) => (lista || []).forEach((r) => { if (r[campo] && !porId(alvo, r[campo])) erro(`${rot} aponta para um cadastro que não existe (${r[campo]}).`); });
  if (!e.ilha) info('Sem ilha definida.');
  if (tipo === 'npcs') {
    const mob = e.tipo === 'Mob hostil' || e.tipo === 'Chefe';
    if (e.tipo === 'Comerciante' && !(e.vende || []).length) av('Comerciante sem nenhum item à venda.');
    if (e.tipo === 'Dá missões' && !usos(tipo, e).some((u) => u.como === 'entrega')) av('Está como "Dá missões", mas nenhuma missão sai dele.');
    if (mob && !e.nivel) av('Mob sem nível: vida, dano e XP dependem dele.');
    if (mob && !(e.drops || []).length) info('Mob sem drops.');
    if (mob && !e.nomeInterno) av('Sem nome interno do MythicMobs.');
    if (e.nomeInterno && /\s/.test(e.nomeInterno)) erro('O nome interno não pode ter espaços.');
    if (e.y != null && e.x == null) info('Coordenadas incompletas.');
    refs(e.vende, 'item', 'itens', 'Item à venda'); refs(e.drops, 'item', 'itens', 'Drop');
    (e.vende || []).forEach((r) => { if (r.item && r.preco == null) av(`"${nomeDe('itens', r.item)}" está à venda sem preço.`); });
  } else if (tipo === 'missoes') {
    if (!e.npcInicio) av('Nenhum NPC entrega esta missão.');
    else if (!porId('npcs', e.npcInicio)) erro('O NPC que entrega não existe.');
    if (e.npcFim && !porId('npcs', e.npcFim)) erro('O NPC que recebe não existe.');
    if (!(e.objetivos || []).length) av('Sem objetivos.');
    if (!e.xp && !e.berries && !(e.recompensaItens || []).length) info('Sem recompensa.');
    if (!e.resumo) info('Sem resumo para o jogador.');
    if ((e.preRequisitos || []).some((r) => r.missao === e.id)) erro('A missão exige a si mesma.');
    refs(e.preRequisitos, 'missao', 'missoes', 'Missão exigida'); refs(e.recompensaItens, 'item', 'itens', 'Item de recompensa');
    (e.objetivos || []).forEach((o) => {
      if (!o.alvo) av(`Objetivo "${o.tipo || 'sem tipo'}" sem alvo.`);
      else if (/Matar|NPC/.test(o.tipo || '') && !db.npcs.some((n) => slug(n.nome) === slug(o.alvo))) info(`O alvo "${o.alvo}" não está no catálogo de NPCs e mobs.`);
      else if (/item/.test(o.tipo || '') && !db.itens.some((n) => slug(n.nome) === slug(o.alvo))) info(`O item "${o.alvo}" não está no catálogo de itens.`);
    });
    const ini = porId('npcs', e.npcInicio);
    if (ini && ini.ilha && e.ilha && ini.ilha !== e.ilha) info('A missão e o NPC que a entrega estão em ilhas diferentes.');
  } else {
    if (!e.material) av('Sem item vanilla de base.');
    else if (!/^[A-Z0-9_]+$/.test(e.material)) av('O item de base deve estar em maiúsculas, como DIAMOND_SWORD.');
    if (!e.idInterno) info('Sem ID interno.');
    else if (db.itens.some((x) => x.id !== e.id && x.idInterno === e.idInterno)) erro('Outro item já usa este ID interno.');
    if (!usos(tipo, e).length && !e.receita && !e.obtencao) info('Ninguém vende, dropa ou dá este item, e não há outra forma de obter.');
    if (e.precoCompra && e.precoVenda && e.precoVenda > e.precoCompra) av('Vende por mais do que compra: dá para lucrar comprando e revendendo.');
  }
  if (!e.testadoBedrock) A.push({ n: 'info', m: 'Ainda não testado no Bedrock.', fraco: true });
  return A;
}
const todosAvisos = () => ORDEM.flatMap((t) => db[t].flatMap((e) => avisos(t, e).filter((a) => !a.fraco).map((a) => ({ ...a, t, e }))));

/* ---------- cores do Minecraft ---------- */
const COR = { 0: '#000', 1: '#00a', 2: '#0a0', 3: '#0aa', 4: '#a00', 5: '#a0a', 6: '#fa0', 7: '#aaa', 8: '#555', 9: '#55f', a: '#5f5', b: '#5ff', c: '#f55', d: '#f5f', e: '#ff5', f: '#fff' };
function mc(texto, base) {
  const raiz = h('span'); let est = { c: base || '#fff' }, buf = '';
  const solta = () => { if (buf) raiz.append(h('span', { style: `color:${est.c};${est.l ? 'font-weight:700;' : ''}${est.o ? 'font-style:italic;' : ''}${est.n || est.m ? `text-decoration:${[est.n && 'underline', est.m && 'line-through'].filter(Boolean).join(' ')};` : ''}` }, buf)); buf = ''; };
  for (let i = 0; i < texto.length; i++) {
    if (texto[i] === '&' && /[0-9a-fk-or]/i.test(texto[i + 1] || '')) {
      solta(); const c = texto[++i].toLowerCase();
      if (COR[c]) est = { c: COR[c] }; else if (c === 'r') est = { c: base || '#fff' }; else if ('lonm'.includes(c)) est = { ...est, [c]: true };
    } else buf += texto[i];
  }
  solta(); return raiz;
}
const COR_RARIDADE = { Comum: '#fff', Incomum: '#5f5', Raro: '#55f', Épico: '#a0a', Lendário: '#fa0' };

/* ---------- navegação ---------- */
function pilulaStatus(s) { return s ? h('span', { class: 'pil s-' + s.replace(/ /g, '-') }, s) : ''; }
function link(tipo, e) { return h('a', { class: 'nome', href: `#/${tipo}/${e.id}` }, semCor(e.nome)); }

function lateral(atual) {
  const el = $('#lateral'); el.replaceChildren();
  const it = (href, txt, n, chave) => el.append(h('a', { href, 'aria-current': chave === atual ? 'page' : null }, h('span', {}, txt), n != null ? h('span', { class: 'n' }, n) : ''));
  it('#/', 'Visão geral', null, 'inicio');
  for (const t of ORDEM) it('#/' + t, TIPOS[t].rotulo, db[t].length, t);
  it('#/atividade', 'Atividade', null, 'atividade');
  el.append(h('hr', { style: 'border:0;border-top:1px solid var(--line);width:100%' }),
    h('button', { class: 'btn', onclick: async () => { await recarregar(); aviso('Atualizado.', 'ok'); } }, 'Atualizar dados'),
    h('button', { class: 'btn', onclick: () => baixar(`shandoracraft-catalogos-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify({ npcs: db.npcs, missoes: db.missoes, itens: db.itens }, null, 2), 'application/json') }, 'Baixar tudo (JSON)'));
  if (Store.teste) el.append(h('p', { class: 'muted', style: 'font-size:12px;margin:8px 4px' }, 'Modo de teste: os cadastros ficam só neste navegador. Para gravar na planilha, siga o LEIAME da pasta equipe.'));
}

async function recarregar() { await carregar(); rota(); }

function ir(hash) { location.hash = hash; }
window.addEventListener('hashchange', () => {
  if (sujo && !confirm('Há alterações não salvas. Sair mesmo assim?')) { history.back(); return; }
  sujo = false; rota();
});
window.addEventListener('beforeunload', (ev) => { if (sujo) ev.preventDefault(); });
document.addEventListener('visibilitychange', () => { if (!document.hidden && !sujo && !Store.teste) recarregar().catch(() => {}); });

function rota() {
  datalistAlvos();
  const p = location.hash.replace(/^#\/?/, '').split('/').map(decodeURIComponent);
  const c = $('#conteudo'); c.replaceChildren(); window.scrollTo(0, 0);
  if (!p[0]) return inicio(c);
  if (p[0] === 'atividade') { lateral('atividade'); return atividade(c); }
  if (p[0] === 'busca') { lateral(''); return busca(c, p[1] || ''); }
  if (!TIPOS[p[0]]) return inicio(c);
  lateral(p[0]);
  if (!p[1]) return lista(c, p[0]);
  if (p[1] === 'novo') return editor(c, p[0], null);
  const e = porId(p[0], p[1]);
  if (!e) return c.append(h('p', { class: 'vazio' }, 'Este cadastro não existe (talvez tenha sido apagado). ', h('a', { href: '#/' + p[0] }, 'Voltar à lista')));
  editor(c, p[0], e);
}

/* ---------- visão geral ---------- */
const EXEMPLOS = [
  { nome: 'Pirata', tipo: 'Mob hostil', status: 'Implementado', nomeInterno: 'Pirata', skin: 'pirata', descricao: 'Aldeão parado com a aparência de um pirata (disfarce de jogador). Nível definido pelo LevelledMobs.' },
  { nome: 'Capitão Pirata', tipo: 'Mob hostil', status: 'Implementado', nivel: 30, nomeInterno: 'CapitaoPirata', skin: 'capitaopirata', descricao: 'Mesma base do Pirata, com nível 30 fixo.' },
  { nome: "M'loarth", tipo: 'Chefe', status: 'Implementado', nivel: 60, nomeInterno: 'Mloarth', descricao: 'Zumbi hostil disfarçado de aranha gigante, nível 60 fixo.', notas: 'Instalado em 12/12/2026, ainda não testado.' },
];

function inicio(c) {
  lateral('inicio');
  c.append(h('h1', {}, 'ShandoraCraft Panel'), h('p', { class: 'sub' }, 'Catálogos da equipe: o que cadastrar aqui vira a base do que o servidor vai ter.'));
  const grade = h('div', { class: 'grade' });
  for (const t of ORDEM) {
    const cont = STATUS.map((s) => [s, db[t].filter((e) => e.status === s).length]);
    const sem = db[t].filter((e) => !e.status).length;
    grade.append(h('a', { class: 'card', href: '#/' + t, style: 'text-decoration:none;color:inherit;margin:0' },
      h('div', { class: 'muted' }, TIPOS[t].rotulo), h('div', { class: 'num' }, db[t].length),
      h('div', { style: 'display:flex;flex-wrap:wrap;gap:4px;margin-top:8px' }, cont.filter(([, n]) => n).map(([s, n]) => h('span', { class: 'pil s-' + s.replace(/ /g, '-') }, `${n} ${s.toLowerCase()}`)), sem ? h('span', { class: 'pil' }, `${sem} sem situação`) : '')));
  }
  c.append(grade);
  if (!ORDEM.some((t) => db[t].length)) {
    c.append(h('div', { class: 'card' }, h('p', { style: 'margin-top:0' }, 'Nada cadastrado ainda. Comece pelos mobs que já existem no servidor (Pirata, Capitão Pirata e M\'loarth) ou crie o primeiro cadastro nos catálogos ao lado.'),
      h('button', { class: 'btn prim', onclick: async (ev) => { ev.target.disabled = true; try { for (const m of EXEMPLOS) await Store.criar('npcs', limpar('npcs', m).data); await recarregar(); aviso('Mobs cadastrados.', 'ok'); } catch (er) { aviso(er.message, 'erro'); ev.target.disabled = false; } } }, 'Cadastrar os 3 mobs existentes')));
  }
  const av = todosAvisos();
  c.append(h('h2', {}, 'Pontos de atenção'));
  if (!av.length) c.append(h('p', { class: 'muted' }, 'Nenhum problema encontrado nos cadastros.'));
  else {
    const ord = { erro: 0, aviso: 1, info: 2 };
    av.sort((a, b) => ord[a.n] - ord[b.n]);
    const cont = { erro: 0, aviso: 0, info: 0 }; av.forEach((a) => cont[a.n]++);
    c.append(h('p', { class: 'muted' }, `${cont.erro} erros, ${cont.aviso} avisos, ${cont.info} observações.`),
      h('ul', { class: 'av card' }, av.slice(0, 40).map((a) => h('li', { class: a.n }, h('a', { href: `#/${a.t}/${a.e.id}` }, semCor(a.e.nome)), ` (${TIPOS[a.t].singular}): ${a.m}`))),
      av.length > 40 ? h('p', { class: 'muted' }, `E mais ${av.length - 40}. Abra cada cadastro para ver todos os avisos.`) : '');
  }
  c.append(h('h2', {}, 'Atividade recente'), tabelaAtividade(db.historico.slice(0, 8)));
}

/* ---------- atividade e busca ---------- */
function tabelaAtividade(l) {
  if (!l.length) return h('p', { class: 'muted' }, 'Nada ainda.');
  return h('table', {}, h('tbody', {}, l.map((a) => h('tr', {}, h('td', { class: 'mono muted' }, fmtData(a.quando)), h('td', {}, a.autor), h('td', {}, a.acao),
    h('td', {}, TIPOS[a.tipo] ? TIPOS[a.tipo].singular : a.tipo), h('td', {}, porId(a.tipo, a.id) ? h('a', { href: `#/${a.tipo}/${a.id}` }, semCor(a.nome)) : semCor(a.nome))))));
}
function atividade(c) { c.append(h('h1', {}, 'Atividade'), h('p', { class: 'sub' }, 'Quem criou, editou ou apagou o quê (últimos 100).'), tabelaAtividade(db.historico)); }

function busca(c, q) {
  const k = q.trim() ? slug(q) : '';
  c.append(h('h1', {}, `Busca: ${q}`));
  const achados = ORDEM.flatMap((t) => db[t].filter((e) => k && slug([e.nome, e.descricao, e.resumo, e.lore, e.notas, e.nomeInterno, e.idInterno, e.material].join(' ')).includes(k)).map((e) => ({ t, e })));
  if (!achados.length) return c.append(h('p', { class: 'vazio' }, 'Nada encontrado.'));
  c.append(h('table', {}, h('tbody', {}, achados.map(({ t, e }) => h('tr', {}, h('td', { class: 'muted' }, TIPOS[t].singular), h('td', {}, link(t, e)), h('td', {}, pilulaStatus(e.status)))))));
}

/* ---------- lista ---------- */
const COLUNAS = {
  npcs: [['Nome', (e) => link('npcs', e), (e) => e.nome], ['Tipo', (e) => e.tipo], ['Nível', (e) => e.nivel, (e) => e.nivel || 0], ['Ilha', (e) => e.ilha ? rotIlha(e.ilha) : '', (e) => e.ilha || 0], ['Situação', (e) => pilulaStatus(e.status), (e) => STATUS.indexOf(e.status)]],
  missoes: [['Nome', (e) => link('missoes', e), (e) => e.nome], ['Tipo', (e) => e.tipo], ['Nível', (e) => e.nivelMin, (e) => e.nivelMin || 0], ['Entregue por', (e) => nomeDe('npcs', e.npcInicio) || '', (e) => nomeDe('npcs', e.npcInicio) || ''], ['Ilha', (e) => e.ilha ? rotIlha(e.ilha) : '', (e) => e.ilha || 0], ['Situação', (e) => pilulaStatus(e.status), (e) => STATUS.indexOf(e.status)]],
  itens: [['Nome', (e) => link('itens', e), (e) => e.nome], ['Tipo', (e) => e.tipo], ['Raridade', (e) => e.raridade], ['Nível', (e) => e.nivelMin, (e) => e.nivelMin || 0], ['Situação', (e) => pilulaStatus(e.status), (e) => STATUS.indexOf(e.status)]],
};
const filtros = {}; // lembra busca, filtros e ordem de cada catálogo ao voltar para a lista

function lista(c, tipo) {
  const f = filtros[tipo] = filtros[tipo] || { q: '', tipo: '', status: '', ilha: '', so: false, col: 0, inv: false };
  const T = TIPOS[tipo], cols = COLUNAS[tipo];
  c.append(h('h1', {}, T.rotulo));
  const corpo = h('tbody'), cont = h('span', { class: 'muted' }), ths = h('tr');
  const desenha = () => {
    const k = f.q.trim() ? slug(f.q) : '';
    let l = db[tipo].filter((e) => (!k || slug([e.nome, e.descricao, e.resumo, e.lore, e.notas, e.nomeInterno].join(' ')).includes(k)) && (!f.tipo || e.tipo === f.tipo) && (!f.status || e.status === f.status) && (!f.ilha || String(e.ilha) === f.ilha) && (!f.so || avisos(tipo, e).some((a) => !a.fraco && a.n !== 'info')));
    const [, , chave] = cols[f.col]; const val = chave || ((e) => String(cols[f.col][1](e) || ''));
    l = l.slice().sort((a, b) => { const x = val(a), y = val(b); return (typeof x === 'number' ? x - y : String(x).localeCompare(String(y), 'pt-BR')) * (f.inv ? -1 : 1); });
    corpo.replaceChildren(...l.map((e) => h('tr', {}, cols.map(([, fn]) => h('td', {}, fn(e))))));
    cont.textContent = `${l.length} de ${db[tipo].length}`;
    ths.replaceChildren(...cols.map(([r], i) => h('th', { onclick: () => { f.inv = f.col === i ? !f.inv : false; f.col = i; desenha(); }, 'aria-sort': f.col === i ? (f.inv ? 'descending' : 'ascending') : null }, r + (f.col === i ? (f.inv ? ' ▼' : ' ▲') : ''))));
    return l;
  };
  const tiposOpc = T.campos.find((x) => x.k === 'tipo').opts;
  const ilhasUsadas = [...new Set(db[tipo].map((e) => e.ilha).filter(Boolean))].sort((a, b) => a - b);
  const sel = (rot, k, opts, rotulos) => h('select', { 'aria-label': rot, onchange: (ev) => { f[k] = ev.target.value; desenha(); } }, h('option', { value: '' }, rot), opts.map((o, i) => h('option', { value: o, selected: String(f[k]) === String(o) }, rotulos ? rotulos[i] : o)));
  let ultima = [];
  c.append(h('div', { class: 'barra' },
    h('input', { type: 'search', placeholder: 'Filtrar por nome ou texto…', value: f.q, 'aria-label': 'Filtrar', oninput: (ev) => { f.q = ev.target.value; ultima = desenha(); } }),
    sel('Todos os tipos', 'tipo', tiposOpc), sel('Toda situação', 'status', STATUS),
    tipo !== 'itens' ? sel('Todas as ilhas', 'ilha', ilhasUsadas, ilhasUsadas.map(rotIlha)) : '',
    h('label', {}, h('input', { type: 'checkbox', checked: f.so, onchange: (ev) => { f.so = ev.target.checked; desenha(); } }), ' só com avisos'),
    cont, h('span', { class: 'esp' }),
    h('button', { class: 'btn', onclick: () => { const l = desenha(); baixar(`${tipo}.csv`, '﻿' + [cols.map(([r]) => r), ...l.map((e) => cols.map(([, fn, ch]) => ch ? ch(e) : (typeof fn(e) === 'object' ? e.nome : fn(e))))].map((r) => r.map(csvCel).join(',')).join('\n'), 'text/csv'); } }, 'Baixar CSV'),
    h('a', { class: 'btn prim', href: `#/${tipo}/novo`, style: 'text-decoration:none' }, '+ ' + T.novo)));
  ultima = desenha();
  c.append(db[tipo].length ? h('table', {}, h('thead', {}, ths), corpo) : h('p', { class: 'vazio' }, `Nenhum cadastro ainda. Clique em "${T.novo}" para começar.`));
}

/* ---------- editor ---------- */
function editor(c, tipo, existente) {
  const T = TIPOS[tipo];
  let e = existente ? JSON.parse(JSON.stringify(existente)) : (rascunho && rascunho.tipo === tipo ? rascunho.e : {});
  if (!existente) rascunho = null;
  if (!existente && !e.status) e.status = 'Rascunho';
  const titulo = h('h1', {}, existente ? semCor(existente.nome) : T.novo);
  const form = h('div', { class: 'form' }), lado = h('div'), btnSalvar = h('button', { class: 'btn prim' }, 'Salvar');
  const marca = () => { sujo = true; };

  const ctl = (ch, obj, onMuda) => {
    const val = obj[ch.k];
    const muda = (v, redesenha) => { obj[ch.k] = v; marca(); if (redesenha) onMuda(); atualizaLado(); };
    if (ch.t === 'text') return h('input', { type: 'text', value: val || '', maxlength: ch.max, list: ch.dica ? 'dl-alvos' : null, oninput: (ev) => { muda(ev.target.value); if (ch.k === 'nome' && !existente) titulo.textContent = semCor(ev.target.value) || T.novo; } });
    if (ch.t === 'area') return h('textarea', { maxlength: ch.max || 4000, oninput: (ev) => muda(ev.target.value) }, val || '');
    if (ch.t === 'num') return h('input', { type: 'number', value: val ?? '', min: ch.min, max: ch.max, step: ch.int ? 1 : 'any', oninput: (ev) => muda(ev.target.value === '' ? null : Number(ev.target.value)) });
    if (ch.t === 'bool') return h('label', {}, h('input', { type: 'checkbox', checked: !!val, onchange: (ev) => muda(ev.target.checked) }), ' Sim');
    if (ch.t === 'sel') return h('select', { onchange: (ev) => muda(ev.target.value, ch.k === 'tipo') }, h('option', { value: '' }, '—'), ch.opts.map((o) => h('option', { value: o, selected: o === val }, o)));
    if (ch.t === 'ilha') return h('select', { onchange: (ev) => muda(ev.target.value ? Number(ev.target.value) : null) }, h('option', { value: '' }, '—'),
      (ilhas.length ? ilhas : Array.from({ length: 151 }, (_, i) => ({ n: i + 1 }))).map((i) => h('option', { value: i.n, selected: i.n === val }, i.id ? `${i.n} · ${i.id} · ${i.tam}${i.esp ? ' · ' + i.esp : ''}` : i.n)));
    if (ch.t === 'ref') {
      const opts = db[ch.ref].slice().sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
      return h('select', { onchange: (ev) => muda(ev.target.value) }, h('option', { value: '' }, '—'),
        val && !porId(ch.ref, val) ? h('option', { value: val, selected: true }, `⚠ ${val} (não existe)`) : '',
        opts.map((o) => h('option', { value: o.id, selected: o.id === val }, semCor(o.nome) + (o.tipo ? ` · ${o.tipo}` : ''))));
    }
  };

  const campoLista = (ch) => {
    const caixa = h('div', { class: 'linhas' });
    const desenha = () => {
      e[ch.k] = e[ch.k] || [];
      caixa.replaceChildren(...e[ch.k].map((r, i) => h('div', { class: 'linha' },
        ch.f.map((sf) => h('div', { style: sf.t === 'num' ? 'flex:.6' : '' }, h('small', {}, sf.l), ctl(sf, r, () => {}))),
        h('button', { class: 'btn', title: 'Remover', 'aria-label': 'Remover linha', onclick: () => { e[ch.k].splice(i, 1); marca(); desenha(); atualizaLado(); } }, '✕'))),
        h('div', {}, h('button', { class: 'btn', onclick: () => { e[ch.k].push({}); marca(); desenha(); } }, '+ Adicionar')));
    };
    desenha(); return caixa;
  };

  const desenhaForm = () => {
    form.replaceChildren();
    for (const ch of T.campos) {
      if (ch.se && !ch.se(e)) continue;
      const largo = ch.t === 'area' || ch.t === 'list' || ch.k === 'nome';
      form.append(h('div', { class: 'campo' + (largo ? ' largo' : '') + (ch.curto ? ' curto' : '') },
        ch.t === 'list' ? h('span', { class: 'rot' }, ch.l) : h('label', {}, ch.l + (ch.req ? ' *' : '')),
        ch.t === 'list' ? campoLista(ch) : ctl(ch, e, desenhaForm), ch.hint ? h('span', { class: 'dica' }, ch.hint) : ''));
    }
  };

  const atualizaLado = () => {
    lado.replaceChildren();
    const limpo = limpar(tipo, e).data; limpo.id = e.id;
    const A = avisos(tipo, limpo);
    lado.append(h('div', { class: 'card' }, h('h2', { style: 'margin-top:0' }, 'Avisos'), A.length ? h('ul', { class: 'av' }, A.map((a) => h('li', { class: a.n }, a.m))) : h('p', { class: 'muted', style: 'margin:0' }, 'Tudo certo.')));
    if (tipo === 'itens') {
      const cor = COR_RARIDADE[e.raridade] || '#fff';
      lado.append(h('div', { class: 'card' }, h('h2', { style: 'margin-top:0' }, 'Prévia no jogo'),
        h('div', { class: 'pre' }, h('span', { class: 't' }, mc(e.nome || 'Sem nome', cor)), mc(e.lore || '', '#aaa'),
          e.nivelMin ? h('div', { style: 'color:#f55' }, `Nível ${e.nivelMin}`) : '', (limpo.atributos || []).map((a) => h('div', { style: 'color:#5f5' }, `${a.nome}: ${a.valor}`)))));
    }
    if (existente) {
      const u = usos(tipo, existente);
      lado.append(h('div', { class: 'card' }, h('h2', { style: 'margin-top:0' }, 'Onde aparece'), u.length ? h('ul', { class: 'l' }, u.map((x) => h('li', {}, h('a', { href: `#/${x.tipo}/${x.e.id}` }, semCor(x.e.nome)), ` ${x.como}`))) : h('p', { class: 'muted', style: 'margin:0' }, 'Nenhum outro cadastro usa este.')));
      lado.append(h('div', { class: 'card muted', style: 'font-size:12px' }, `ID: ${existente.id}`, h('br'), `Criado em ${fmtData(existente.criadoEm)}`, h('br'), `Última edição: ${fmtData(existente.atualizadoEm)} por ${existente.atualizadoPor}`, h('br'), `Revisão ${existente.rev}`));
    }
    if (e.ilha) lado.append(h('a', { class: 'btn', href: `../#ilha-${e.ilha}`, style: 'text-decoration:none;display:block;text-align:center' }, 'Ver a ilha no mapa'));
  };

  btnSalvar.onclick = async () => {
    const { data, erros } = limpar(tipo, e);
    if (erros.length) return aviso(erros.join(' '), 'erro');
    btnSalvar.disabled = true;
    try {
      const salvo = existente ? await Store.editar(tipo, { ...data, id: existente.id, rev: existente.rev }) : await Store.criar(tipo, data);
      sujo = false; await carregar(); aviso('Salvo.', 'ok'); ir(`#/${tipo}/${salvo.id}`); rota();
    } catch (er) { aviso(er.message, 'erro'); btnSalvar.disabled = false; }
  };

  desenhaForm(); atualizaLado();
  c.append(h('p', { class: 'muted', style: 'margin:0' }, h('a', { href: '#/' + tipo }, '← ' + T.rotulo)), titulo, existente ? pilulaStatus(existente.status) : '',
    h('div', { class: 'dois', style: 'margin-top:14px' }, h('div', {}, form,
      h('div', { class: 'acoes' }, btnSalvar, h('a', { class: 'btn', href: '#/' + tipo, style: 'text-decoration:none' }, 'Cancelar'),
        existente ? h('button', { class: 'btn', onclick: () => { rascunho = { tipo, e: { ...JSON.parse(JSON.stringify(e)), nome: e.nome + ' (cópia)', id: undefined, status: 'Rascunho' } }; sujo = false; ir(`#/${tipo}/novo`); } }, 'Duplicar') : '',
        existente ? h('button', { class: 'btn perigo', style: 'margin-left:auto', onclick: async () => {
          const u = usos(tipo, existente);
          if (!confirm(`Apagar "${semCor(existente.nome)}"?` + (u.length ? `\n\nAtenção: ${u.length} cadastro(s) usam este e ficarão com referência quebrada.` : ''))) return;
          try { await Store.apagar(tipo, existente.id); sujo = false; await carregar(); aviso('Apagado.', 'ok'); ir('#/' + tipo); rota(); } catch (er) { aviso(er.message, 'erro'); }
        } }, 'Apagar') : '')), lado));
}

/* ---------- início ---------- */
function mudarAutor() {
  const n = prompt('Seu nome (aparece na atividade do painel):', localStorage.getItem('sc-autor') || '');
  if (n && n.trim()) localStorage.setItem('sc-autor', n.trim().slice(0, 40));
  $('#autor').textContent = '👤 ' + autor();
}
function datalistAlvos() {
  const dl = $('#dl-alvos') || document.body.appendChild(h('datalist', { id: 'dl-alvos' }));
  dl.replaceChildren(...[...db.npcs, ...db.itens].map((x) => h('option', { value: semCor(x.nome) })));
}
(async function () {
  $('#autor').onclick = mudarAutor;
  if (!localStorage.getItem('sc-autor')) mudarAutor(); else $('#autor').textContent = '👤 ' + autor();
  $('#busca').addEventListener('keydown', (ev) => { if (ev.key === 'Enter' && ev.target.value.trim()) ir('#/busca/' + encodeURIComponent(ev.target.value.trim())); });
  $('#conteudo').textContent = 'Carregando…';
  try { await carregar(); } catch (er) { $('#conteudo').replaceChildren(h('p', { class: 'vazio' }, 'Não consegui carregar os dados: ' + er.message, h('br'), h('button', { class: 'btn', onclick: () => location.reload() }, 'Tentar de novo'))); return; }
  rota();
})();
