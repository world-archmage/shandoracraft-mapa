'use strict';
const { TIPOS, STATUS, limpar } = Schema;
const ORDEM = ['npcs', 'missoes', 'itens', 'ilhas'];
const VERSAO = '20261228a'; // mesma do ?v= do index.html: aparece no painel para saber qual versão o navegador carregou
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
const clone = (o) => JSON.parse(JSON.stringify(o));
let tAviso;
function aviso(msg, tipo) {
  const el = $('#aviso'); el.textContent = msg; el.className = tipo || ''; el.style.display = 'block';
  clearTimeout(tAviso); tAviso = setTimeout(() => { el.style.display = 'none'; }, tipo === 'erro' ? 9000 : 3000);
}
function baixar(nome, texto, mime) {
  const a = h('a', { href: URL.createObjectURL(new Blob([texto], { type: mime })), download: nome }); a.click(); URL.revokeObjectURL(a.href);
}
const csvCel = (v) => '"' + String(v ?? '').replace(/"/g, '""') + '"';
const autor = () => localStorage.getItem('sc-autor') || 'desconhecido';

/* ---------- dados: a planilha do Google (ou, sem endereço no config.js, o navegador, só para testes) ---------- */
const Store = {
  teste: !CONFIG.url,
  async chamar(corpo) {
    const senha = localStorage.getItem('sc-senha');
    if (!senha) throw Object.assign(new Error('Informe a senha da equipe.'), { codigo: 'senha' });
    // sem cabeçalho de tipo: o navegador envia texto simples e dispensa a checagem prévia (CORS), que o Apps Script não responde
    const r = await fetch(CONFIG.url, { method: 'POST', body: JSON.stringify({ ...corpo, senha, autor: autor() }) });
    const j = await r.json();
    if (j.erro === 'senha') { localStorage.removeItem('sc-senha'); throw Object.assign(new Error('Senha incorreta.'), { codigo: 'senha' }); }
    if (j.erro) throw new Error(j.erro);
    return j;
  },
  local() { return { ilhas: [], ...JSON.parse(localStorage.getItem('sc-teste') || '{"npcs":[],"missoes":[],"itens":[],"ilhas":[],"historico":[]}') }; },
  salvarLocal(d) { localStorage.setItem('sc-teste', JSON.stringify(d)); },
  async tudo() { return this.teste ? this.local() : this.chamar({ acao: 'tudo' }); },
  async criar(tipo, entrada) {
    if (!this.teste) return this.chamar({ acao: 'criar', tipo, entrada });
    const d = this.local(); let id = slug(entrada.nome), n = 2;
    while (d[tipo].some((e) => e.id === id)) id = slug(entrada.nome) + '-' + n++;
    const agora = new Date().toISOString();
    const e = { ...entrada, id, rev: 1, criadoEm: agora, atualizadoEm: agora, atualizadoPor: autor() };
    d[tipo].push(e); this.salvarLocal(d); return e;
  },
  async editar(tipo, entrada) {
    if (!this.teste) return this.chamar({ acao: 'editar', tipo, entrada });
    const d = this.local(), i = d[tipo].findIndex((e) => e.id === entrada.id);
    if (i < 0) throw new Error('Este cadastro não existe mais.');
    if (d[tipo][i].rev !== entrada.rev) throw new Error('Outra pessoa salvou este cadastro antes. Atualize os dados para ver a versão nova.');
    const e = { ...entrada, rev: entrada.rev + 1, criadoEm: d[tipo][i].criadoEm, atualizadoEm: new Date().toISOString(), atualizadoPor: autor() };
    d[tipo][i] = e; this.salvarLocal(d); return e;
  },
  async apagar(tipo, id) {
    if (!this.teste) return this.chamar({ acao: 'apagar', tipo, id });
    const d = this.local(); d[tipo] = d[tipo].filter((x) => x.id !== id); this.salvarLocal(d);
  },
};

/* ---------- estado ---------- */
let db = { npcs: [], missoes: [], itens: [], ilhas: [], historico: [] };
let ilhas = [], mapaInfo = {}; // ilhas = as do mapa (ilhas-mapa.json); db.ilhas = as fichas cadastradas
let icones = []; // [[id, nome]] dos ícones disponíveis em icones/
const temIcone = (id) => !!id && icones.some((i) => i[0] === id.toLowerCase());
// 16 e 32 px: múltiplos exatos das texturas (16 ou 32 px), então o pixel fica nítido
const ico = (id, px) => (temIcone(id) ? h('img', { class: 'ico-mc' + (px < 32 ? ' pq' : ''), src: `icones/${id.toLowerCase()}.png`, width: px || 32, height: px || 32, alt: '', loading: 'lazy' }) : null);
const imgIcone = (material, px) => ico(material, px);
const ICO_NAV = { inicio: 'spyglass', npcs: 'villager_spawn_egg', missoes: 'filled_map', itens: 'bundle', ilhas: 'compass', atividade: 'clock' };
const ICO_TIPO = {
  npcs: { 'Cidadão': 'villager_spawn_egg', 'Comerciante': 'emerald', 'Dá missões': 'writable_book', 'Treinador de profissão': 'enchanted_book', 'Mob hostil': 'pillager_spawn_egg', 'Chefe': 'ender_dragon_spawn_egg' },
  ilhas: { 'Selvagem': 'oak_sapling', 'Colonizada': 'white_banner', 'Vulnerável': 'iron_sword' },
  missoes: { 'Principal': 'filled_map', 'Secundária': 'map', 'De profissão': 'book', 'De bando': 'white_banner', 'Diária': 'clock', 'Evento': 'firework_rocket' },
};
const icoDe = (tipo, e) => (tipo === 'itens' ? e.material : (ICO_TIPO[tipo][e.tipo] || ICO_NAV[tipo]));
// "slot" de inventário com o ícone dentro: a cara de Minecraft do painel
const SKIN_OK = /^data:image\/png;base64,[A-Za-z0-9+/=]+$/;
// rosto da skin (camada da cabeça + camada do chapéu), recortado com CSS, sem carregar nada
const rosto = (url, px) => { const k = px / 8; return h('span', { class: 'rosto', style: `width:${px}px;height:${px}px;background-image:url("${url}"),url("${url}");background-size:${64 * k}px auto;background-position:${-40 * k}px ${-8 * k}px,${-8 * k}px ${-8 * k}px` }); };
const dentroSlot = (tipo, e, px) => (tipo === 'npcs' && SKIN_OK.test(e.skinPng || '') ? rosto(e.skinPng, px) : ico(icoDe(tipo, e), px) || '');
const slot = (tipo, e, px) => h('span', { class: 'slot' + (px >= 32 ? ' g' : '') }, dentroSlot(tipo, e, px || 32));

/* skin em 3D (skinview3d, MIT, cópia em vendor/): carrega só quando algum NPC tem skin */
let visor = null, skvPromessa = null;
const carregaSkv = () => skvPromessa || (skvPromessa = new Promise((ok, er) => { const sc = h('script', { src: 'vendor/skinview3d.bundle.js?v=' + VERSAO }); sc.onload = ok; sc.onerror = () => { skvPromessa = null; er(); }; document.head.append(sc); }));
function cenaSkin(url) {
  if (!visor) {
    const canvas = h('canvas', { class: 'skin-3d', title: 'Arraste para girar' }), v = { el: canvas, url, viewer: null };
    visor = v;
    carregaSkv().then(() => {
      if (visor !== v) return;
      try {
        v.viewer = new skinview3d.SkinViewer({ canvas, width: 280, height: 260 });
        v.viewer.animation = new skinview3d.WalkingAnimation(); v.viewer.animation.speed = 0.6;
        v.viewer.autoRotate = true; v.viewer.autoRotateSpeed = 0.5; v.viewer.zoom = 0.8;
        v.viewer.loadSkin(v.url);
      } catch { canvas.replaceWith(h('p', { class: 'previa-nota' }, 'Este navegador não consegue mostrar a skin em 3D.')); }
    }).catch(() => canvas.replaceWith(h('p', { class: 'previa-nota' }, 'Não consegui carregar o visualizador de skin.')));
  }
  if (visor.url !== url) { visor.url = url; if (visor.viewer) visor.viewer.loadSkin(url); }
  return visor.el;
}
const fechaVisor = () => { if (visor && visor.viewer) visor.viewer.dispose(); visor = null; };
let sync = { estado: 'ok', quando: null };
let sujo = false, rascunho = null, hashAtual = '', ignorar = false;
const porId = (tipo, id) => db[tipo].find((e) => e.id === id);
const nomeDe = (tipo, id) => { const e = porId(tipo, id); return e ? e.nome : null; };
const rotIlha = (n) => { const i = ilhas.find((x) => x.n === n); return i ? `${n} · ${i.id}` : String(n); };
const faixa = (e) => (e.nivel && e.nivelMax && e.nivelMax !== e.nivel ? `${e.nivel}–${e.nivelMax}` : (e.nivel || ''));
const registrar = (acao, tipo, e) => { db.historico.unshift({ quando: new Date().toISOString(), autor: autor(), acao, tipo, id: e.id, nome: e.nome }); db.historico.length = Math.min(db.historico.length, 100); };
const guardaCache = () => { if (!Store.teste) try { localStorage.setItem('sc-cache', JSON.stringify(db)); } catch { /* cache cheio: segue sem */ } };

async function carregar() {
  datalistsMob();
  $('#carga').hidden = false; sync = { ...sync, estado: 'carregando' }; if ($('#lateral').firstChild) lateral(atualLateral);
  try {
    db = { npcs: [], missoes: [], itens: [], ilhas: [], historico: [], ...(await Store.tudo()) };
    guardaCache(); sync = { estado: 'ok', quando: new Date() };
  } catch (er) { sync = { ...sync, estado: 'erro' }; throw er; } finally { $('#carga').hidden = true; }
  try { if (!ilhas.length) { mapaInfo = await (await fetch('../ilhas-mapa.json?v=' + VERSAO)).json(); ilhas = mapaInfo.ilhas; } } catch { /* sem a lista, a ilha vira só número */ }
  try { if (!icones.length) { const j = await (await fetch('icones/indice.json')).json(); if (Array.isArray(j)) icones = j; } } catch { /* sem os ícones, o item base vira um campo de texto */ }
}

/* ---------- referências, avisos e usos ---------- */
// Confere o que o ShandoraMobs vai recusar ao ler o mobs.yml (mesmas regras do MobDef.java), para o erro aparecer aqui e não no servidor.
function avisosMob(e, av, erro) {
  const C = window.CATALOGO_MM || {}, tem = (l) => (l || []).filter((r) => Object.values(r).some((v) => v !== '' && v != null && v !== false));
  const nomeIa = (l) => String(l || '').trim().replace(/^\d+\s+/, '').match(/^[A-Za-z_]+/)?.[0]?.toLowerCase();
  if (!e.entidade) av('Sem entidade do Minecraft: o ShandoraMobs não consegue gerar o mob.');
  if (e.nomeInterno && !/^[A-Za-z][A-Za-z0-9_]*$/.test(e.nomeInterno)) erro('O nome interno só pode ter letras, números e _ (sem acento), começando por letra.');
  if (e.skin && !/^[a-z0-9_]+$/.test(e.skin)) erro('A skin só pode ter letras minúsculas, números e _.');
  if (e.foraTabela) {
    if (e.elite) erro('Elite só vale com a tabela do ShandoraRPG: desmarque "Vida e dano à mão" ou "Elite".');
    if (!(e.vida > 0)) av('Vida à mão sem valor: o mob nasceria com 20.');
  } else if (e.vida != null || e.dano != null) av('Vida e dano preenchidos, mas "Vida e dano à mão" está desmarcado: com a tabela, eles são ignorados.');
  if (e.tamanhoMin != null || e.tamanhoMax != null) {
    if (e.tamanhoMin == null || e.tamanhoMax == null) erro('Tamanho mínimo e máximo andam juntos.');
    else if (e.tamanhoMax < e.tamanhoMin) erro('O tamanho máximo é menor que o mínimo.');
    if (!/^(SLIME|MAGMA_CUBE)$/.test(e.entidade || '')) erro('Tamanho por nível só vale para SLIME e MAGMA_CUBE.');
    if (!e.nivel || !e.nivelMax || e.nivelMax === e.nivel) erro('Tamanho por nível precisa de faixa de nível (mínimo e máximo diferentes).');
  }
  if (e.parado && e.velocidade != null) av('"Parado" já zera a velocidade; tire a velocidade.');
  if (e.ia && e.parado) erro('A IA "guarda" precisa andar; tire o "Parado".');
  if (e.ia && (tem(e.objetivosIa).length || tem(e.alvosIa).length)) erro('Use a IA pronta ou os objetivos/alvos à mão, não os dois.');
  for (const r of tem(e.objetivosIa)) if (C.objetivos && !C.objetivos.includes(nomeIa(r.linha))) av(`Objetivo de IA desconhecido: "${r.linha}".`);
  for (const r of tem(e.alvosIa)) if (C.alvos && !C.alvos.includes(nomeIa(r.linha))) av(`Alvo de IA desconhecido: "${r.linha}".`);
  for (const r of tem(e.equipamento)) if (!r.item || !r.posicao) av('Equipamento com item ou posição em branco.');
  for (const r of tem(e.evitar)) if (!r.tipo || r.valor == null) av('"Por onde não anda" com tipo ou valor em branco.');
  for (const r of tem(e.modificadoresDano)) if (!r.causa || r.multiplicador == null) av('Modificador de dano com causa ou multiplicador em branco.');
  const todas = [...(C.opcoesBool || []), ...(C.opcoesNum || []), ...(C.opcoesOutras || [])];
  const proprias = { MovementSpeed: 'velocidade/parado', FollowRange: 'alcance', PreventSunburn: 'não queima ao sol' };
  for (const r of tem(e.opcoes)) {
    const k = todas.find((o) => o.toLowerCase() === String(r.opcao || '').toLowerCase());
    if (!k) av(`Opção do MythicMobs desconhecida: "${r.opcao || ''}".`);
    else if (proprias[k]) av(`A opção ${k} já tem campo próprio (${proprias[k]}).`);
    else if ((C.opcoesBool || []).includes(k) && !/^(true|false)$/i.test(r.valor || '')) av(`A opção ${k} precisa de true ou false.`);
    else if ((C.opcoesNum || []).includes(k) && !Number.isFinite(Number(r.valor))) av(`A opção ${k} precisa de um número.`);
    else if (k === 'Size' && e.tamanhoMin != null) erro('A opção Size e o tamanho por nível fazem a mesma coisa; use só um.');
  }
  const nomes = new Set();
  for (const r of tem(e.spawners)) {
    const n = r.nome || '(sem nome)';
    if (!r.nome || !/^[A-Za-z][A-Za-z0-9_]*$/.test(r.nome)) av(`Spawner "${n}": o nome precisa de letras, números e _ (sem acento).`);
    else if (nomes.has(r.nome)) erro(`Dois spawners com o nome "${r.nome}".`);
    nomes.add(r.nome);
    if (r.x == null || r.y == null || r.z == null) av(`Spawner "${n}" sem X, Y e Z.`);
    for (const par of String(r.outras || '').split(';').map((t) => t.trim()).filter(Boolean)) {
      const nm = par.split('=')[0].trim().toLowerCase();
      if (!par.includes('=') || (C.spawner && !C.spawner.includes(nm))) av(`Spawner "${n}": opção "${par}" desconhecida (use opcao=valor).`);
      if (nm === 'moblevel') erro(`Spawner "${n}": o nível não se põe no spawner, vem do mob.`);
    }
  }
}
function usos(tipo, e) {
  const out = [], add = (t, x, como) => out.push({ tipo: t, e: x, como });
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
      if ((m.objetivos || []).some((o) => /NPC|mob/.test(o.tipo) && slug(o.alvo) === slug(e.nome))) add('missoes', m, 'tem como alvo');
    }
  } else if (tipo === 'ilhas') {
    if (e.ilha) {
      for (const n of db.npcs) if (n.ilha === e.ilha) add('npcs', n, n.tipo === 'Mob hostil' || n.tipo === 'Chefe' ? 'vive aqui' : 'fica aqui');
      for (const m of db.missoes) if (m.ilha === e.ilha) add('missoes', m, 'acontece aqui');
    }
  } else {
    for (const m of db.missoes) if ((m.preRequisitos || []).some((r) => r.missao === e.id)) add('missoes', m, 'exige esta antes');
    for (const n of db.npcs) if ((n.drops || []).some((r) => r.missao === e.id)) add('npcs', n, 'dropa item só durante esta missão');
  }
  return out;
}

function avisos(tipo, e) {
  const A = [], erro = (m) => A.push({ n: 'erro', m }), av = (m) => A.push({ n: 'aviso', m }), info = (m) => A.push({ n: 'info', m });
  const refs = (lista, campo, alvo, rot) => (lista || []).forEach((r) => { if (r[campo] && !porId(alvo, r[campo])) erro(`${rot} aponta para um cadastro que não existe (${r[campo]}).`); });
  if (tipo === 'npcs') {
    const mob = e.tipo === 'Mob hostil' || e.tipo === 'Chefe';
    if (!e.ilha && !mob) info('Sem ilha definida.');
    if (e.nivelMax && e.nivel && e.nivelMax < e.nivel) erro('O nível máximo é menor que o mínimo.');
    if (e.tipo === 'Comerciante' && !(e.vende || []).length) av('Comerciante sem nenhum item à venda.');
    if (e.tipo === 'Dá missões' && !usos(tipo, e).some((u) => u.como === 'entrega')) av('Está como "Dá missões", mas nenhuma missão sai dele.');
    if (mob && !e.nivel && !e.foraTabela) av('Mob sem nível: vida, dano e XP dependem dele.');
    if (mob) avisosMob(e, av, erro);
    if (mob && !(e.drops || []).length) info('Mob sem drops.');
    if (e.nomeInterno && /\s/.test(e.nomeInterno)) erro('O nome interno não pode ter espaços.');
    if (mob && e.elite && e.nomeInterno && !/Elite$/.test(e.nomeInterno)) av('Marcado como elite, mas o nome interno não termina em "Elite": o servidor não vai tratá-lo como elite.');
    if (mob && !e.elite && /Elite$/.test(e.nomeInterno || '')) av('O nome interno termina em "Elite", mas o cadastro não está marcado como elite.');
    refs(e.vende, 'item', 'itens', 'Item à venda'); refs(e.drops, 'item', 'itens', 'Drop'); refs(e.drops, 'missao', 'missoes', 'Drop (missão ativa)');
    (e.vende || []).forEach((r) => { if (r.item && r.preco == null) av(`"${semCor(nomeDe('itens', r.item))}" está à venda sem preço.`); });
  } else if (tipo === 'missoes') {
    if (!e.ilha) info('Sem ilha definida.');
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
  } else if (tipo === 'ilhas') {
    const mi = ilhas.find((x) => x.n === e.ilha);
    if (e.ilha && db.ilhas.some((x) => x.id !== e.id && x.ilha === e.ilha)) erro('Já existe outra ficha para esta ilha.');
    if (!e.nome || e.nome === 'Ilha ' + (mi && mi.id)) info('Ilha ainda sem nome.');
    if (!e.descricao) info('Sem descrição.');
    if (!(e.recursos || []).length) info('Nenhum recurso listado.');
    if (e.nivelMin && e.nivelMax && e.nivelMax < e.nivelMin) erro('O nível máximo é menor que o mínimo.');
    if (e.tipo && e.tipo !== 'Selvagem' && !e.conquista) info('Ilha colonizada ou vulnerável, mas marcada como não conquistável por bando.');
    if (mi && mi.forma === 'Cogumelo' && (e.nivelMax || 0) > 1) info('Ilha de cogumelo não gera monstros no vanilla; confira os níveis.');
  } else {
    if (!e.material) av('Sem item vanilla de base.');
    else if (!/^[A-Z0-9_]+$/.test(e.material)) av('O item de base deve estar em maiúsculas, como DIAMOND_SWORD.');
    if (!e.idInterno) info('Sem ID interno.');
    else if (db.itens.some((x) => x.id !== e.id && x.idInterno === e.idInterno)) erro('Outro item já usa este ID interno.');
    if (!usos(tipo, e).length && !e.receita && !e.obtencao) info('Ninguém vende, dropa ou dá este item, e não há outra forma de obter.');
    if (e.precoCompra && e.precoVenda && e.precoVenda > e.precoCompra) av('Vende por mais do que compra: dá para lucrar comprando e revendendo.');
  }
  if (tipo !== 'ilhas' && !e.testadoBedrock) A.push({ n: 'info', m: 'Ainda não testado no Bedrock.', fraco: true });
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

/* ---------- auxiliar de cores e formatação ---------- */
const NOME_COR = { 0: 'Preto', 1: 'Azul-escuro', 2: 'Verde-escuro', 3: 'Ciano-escuro', 4: 'Vermelho-escuro', 5: 'Roxo', 6: 'Dourado', 7: 'Cinza', 8: 'Cinza-escuro', 9: 'Azul', a: 'Verde', b: 'Ciano', c: 'Vermelho', d: 'Rosa', e: 'Amarelo', f: 'Branco' };
const FORMATOS = [['l', 'N', 'Negrito', 'font-weight:700'], ['o', 'I', 'Itálico', 'font-style:italic'], ['n', 'S', 'Sublinhado', 'text-decoration:underline'], ['m', 'T', 'Tachado', 'text-decoration:line-through'], ['k', '?', 'Embaralhado (letras que ficam trocando)', ''], ['r', '↺', 'Limpar cor e formato daqui para frente', '']];
// Envolve o campo com a barra de cores; insere o código onde está o cursor (ou ao redor do texto selecionado) e mostra a prévia.
function comCores(campo, aoMudar) {
  const prev = h('div', { class: 'cores-prev' });
  const atualiza = () => { prev.replaceChildren(campo.value.trim() ? mc(campo.value, '#fff') : h('span', { class: 'muted' }, 'A prévia aparece aqui.')); };
  const poe = (cod) => {
    const a = campo.selectionStart ?? campo.value.length, b = campo.selectionEnd ?? a, sel = campo.value.slice(a, b);
    const novo = sel && cod !== 'r' ? `&${cod}${sel}&r` : `&${cod}`;
    if (campo.maxLength > 0 && campo.value.length - sel.length + novo.length > campo.maxLength) return;
    campo.value = campo.value.slice(0, a) + novo + campo.value.slice(b);
    const pos = a + (sel && cod !== 'r' ? novo.length : 2); campo.focus(); campo.setSelectionRange(pos, pos);
    campo.dispatchEvent(new Event('input', { bubbles: true }));
  };
  const botao = (cod, rotulo, dica, estilo) => h('button', { type: 'button', class: 'cor-bt', title: `${dica}  (&${cod})`, 'aria-label': dica, style: estilo, onmousedown: (ev) => ev.preventDefault(), onclick: () => poe(cod) }, rotulo);
  const barra = h('div', { class: 'cores-barra', role: 'toolbar', 'aria-label': 'Cores e formatação do Minecraft' },
    h('div', { class: 'cores-paleta' }, Object.keys(COR).map((c) => botao(c, '', NOME_COR[c], `background:${COR[c]}`))),
    h('span', { class: 'cores-sep' }),
    h('div', { class: 'cores-fmt' }, FORMATOS.map(([c, r, d, e]) => botao(c, r, d, e))),
    h('span', { class: 'cores-ajuda', tabindex: 0, title: 'Selecione um trecho e clique numa cor para pintar só ele; sem seleção, vale daqui para frente.\nA cor vem antes do formato (ex.: &6&lOuro): cada cor nova apaga os formatos anteriores.' }, '?'));
  campo.addEventListener('input', () => { atualiza(); aoMudar && aoMudar(); });
  atualiza();
  return h('div', { class: 'cores' }, barra, campo, prev);
}
const COR_RARIDADE = { Comum: '#fff', Incomum: '#5f5', Raro: '#55f', Épico: '#a0a', Lendário: '#fa0' };



/* ---------- prévias no jogo (painel lateral do editor) ---------- */
// Modelo v0.13 (ShandoraRPG BalanceamentoPve/PerfilMobPve, jar teste.4): vida = 30 + 30,55 x (nível-1), dano = 1,38 + 0,1188 x (nível-1) (curva de pontos de 17/12/2026), arquétipo equilibrado; elite equilibrado = vida x2, dano x1,6. Mudou lá, mude aqui.
const TABELA_MOB = { vida1: 30, vidaNivel: 30.55, dano1: 1.38, danoNivel: 0.1188, eliteVida: 2, eliteDano: 1.6, eliteXp: 2 };
const num1 = (v) => (Math.round(v * 10) / 10).toLocaleString('pt-BR');
function previa(tipo, e) {
  const sec = h('section', { class: 'previa' }, h('h4', {}, 'Prévia no jogo'));
  if (tipo === 'itens') {
    const linhas = (e.lore || '').split('\n').filter((l, i, a) => l.trim() || i < a.length - 1);
    sec.append(h('div', { class: 'mc-item' },
      h('span', { class: 'slot inv' }, ico(e.material, 32) || h('span', { class: 'slot-vazio', title: 'Escolha o item base' }, '?')),
      h('div', { class: 'tip' }, h('span', { class: 't' }, mc(e.nome || 'Sem nome', COR_RARIDADE[e.raridade] || '#fff')), linhas.map((l) => h('span', { class: 'l' }, mc(l, '#aaa'))))));
    const base = icones.find((x) => x[0] === (e.material || '').toLowerCase());
    sec.append(h('p', { class: 'previa-nota' }, e.material ? `Base: ${base ? base[1] + ' · ' : ''}${e.material}` : 'Sem item base: escolha um em "No jogo".'));
    return sec;
  }
  if (tipo === 'npcs') {
    const mob = e.tipo === 'Mob hostil' || e.tipo === 'Chefe';
    const temSkin = SKIN_OK.test(e.skinPng || '');
    sec.append(h('div', { class: 'mc-cena' + (temSkin ? ' com-skin' : '') }, h('span', { class: 'mc-tag' }, mc(e.nome || 'Sem nome', '#fff')), temSkin ? cenaSkin(e.skinPng) : h('span', { class: 'slot g' }, ico(icoDe('npcs', e), 32) || '')));
    if (!temSkin) sec.append(h('p', { class: 'previa-nota' }, 'Envie a skin em "No servidor" para ver o personagem montado em 3D.'));
    if (mob && e.foraTabela && (e.vida > 0 || e.dano != null)) {
      sec.append(h('table', { class: 'forca' }, h('thead', {}, h('tr', {}, h('th', {}, 'Vida'), h('th', { class: 'n' }, 'Dano'))), h('tbody', {}, h('tr', {}, h('td', {}, e.vida ?? '—'), h('td', { class: 'n' }, e.dano ?? 0)))),
        h('p', { class: 'previa-nota' }, 'Valores à mão: este mob fica fora da tabela do ShandoraRPG (sem XP pela tabela).'));
    } else if (mob && e.nivel) {
      const T = TABELA_MOB, x = e.elite;
      const st = (n) => [num1((T.vida1 + T.vidaNivel * (n - 1)) * (x ? T.eliteVida : 1)), num1((T.dano1 + T.danoNivel * (n - 1)) * (x ? T.eliteDano : 1))];
      const niveis = e.nivelMax && e.nivelMax > e.nivel ? [e.nivel, e.nivelMax] : [e.nivel];
      sec.append(h('table', { class: 'forca' }, h('thead', {}, h('tr', {}, h('th', {}, 'Nível'), h('th', { class: 'n' }, 'Vida'), h('th', { class: 'n' }, 'Dano'))),
        h('tbody', {}, niveis.map((n) => { const [v, d] = st(n); return h('tr', {}, h('td', {}, n), h('td', { class: 'n' }, v), h('td', { class: 'n' }, d)); }))),
        h('p', { class: 'previa-nota' }, `Pelo modelo v0.13 do ShandoraRPG, arquétipo equilibrado${x ? ' (elite: vida ×2, dano ×1,6, XP ×2)' : ''}. Só vale se o nome interno estiver na lista de mobs do plugin.`));
    }
    return sec;
  }
  if (tipo === 'ilhas') {
    const mi = ilhas.find((x) => x.n === e.ilha);
    if (!mi) { sec.append(h('p', { class: 'previa-nota' }, 'Escolha a ilha para ver o mapa dela.')); return sec; }
    const img = h('img', { class: 'ilha-img', src: `../ilhas/${mi.id}-b.jpg`, alt: `Mapa da ilha ${mi.id}`, loading: 'lazy' });
    const par = h('div', { class: 'ilha-modo' }, [['-b', 'Biomas'], ['', 'Terreno']].map(([suf, rot], i) => h('button', { type: 'button', class: 'btn leve', 'aria-pressed': i === 0 ? 'true' : 'false', onclick: (ev) => { img.src = `../ilhas/${mi.id}${suf}.jpg`; par.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', b === ev.target ? 'true' : 'false')); } }, rot)));
    const nomes = mapaInfo.biomas || {}, cores = mapaInfo.cores || {};
    sec.append(par, img,
      h('p', { class: 'previa-nota' }, `${mi.id} · ${mi.tam} · ${mi.forma || 'forma ?'} · x ${mi.x}, z ${mi.z} · ${(mi.area || 0).toLocaleString('pt-BR')} blocos de terra · altura até y ${mi.alturaMax || '?'}`),
      h('ul', { class: 'bio-leg' }, (mi.biomas || []).map(([b, pc]) => h('li', {}, h('i', { style: `background:${cores[b] || '#888'}` }), h('span', {}, nomes[b] || b), h('b', {}, pc.toLocaleString('pt-BR') + '%')))));
    const gente = [db.npcs.filter((x) => x.ilha === e.ilha && x.tipo !== 'Mob hostil' && x.tipo !== 'Chefe').length, db.npcs.filter((x) => x.ilha === e.ilha && (x.tipo === 'Mob hostil' || x.tipo === 'Chefe')).length, db.missoes.filter((x) => x.ilha === e.ilha).length];
    sec.append(h('p', { class: 'previa-nota' }, `Já cadastrados aqui: ${gente[0]} NPC(s), ${gente[1]} mob(s), ${gente[2]} missão(ões).`));
    return sec;
  }
  // missões: o cartão que o jogador recebe
  const ini = porId('npcs', e.npcInicio);
  const obj = (e.objetivos || []).filter((o) => o.tipo || o.alvo);
  const itens = (e.recompensaItens || []).filter((r) => porId('itens', r.item));
  sec.append(h('div', { class: 'diario' },
    h('div', { class: 'diario-t' }, semCor(e.nome) || 'Sem nome'),
    e.nivelMin ? h('div', { class: 'muted' }, `Nível ${e.nivelMin}+`) : '',
    ini ? h('div', { class: 'diario-npc' }, slot('npcs', ini, 16), h('span', {}, 'Com ', h('strong', {}, semCor(ini.nome)))) : '',
    e.resumo ? h('p', {}, e.resumo) : '',
    obj.length ? h('ul', {}, obj.map((o) => h('li', {}, `${o.tipo || 'Objetivo'}: ${o.alvo || '?'}${o.qtd > 1 ? ` (×${o.qtd})` : ''}`))) : h('p', { class: 'muted' }, 'Sem objetivos ainda.'),
    e.xp || e.berries || itens.length ? h('div', { class: 'diario-rec' }, e.xp ? h('span', { class: 'rec' }, ico('experience_bottle', 16), `${e.xp} XP`) : '', e.berries ? h('span', { class: 'rec' }, ico('gold_nugget', 16), `${e.berries} Berries`) : '',
      itens.map((r) => { const it = porId('itens', r.item); return h('span', { class: 'rec', title: semCor(it.nome) }, ico(it.material, 16), `${r.qtd > 1 ? r.qtd + '× ' : ''}${semCor(it.nome)}`); })) : ''));
  return sec;
}

/* ---------- seletor de item base (com ícones) ---------- */
function abrirSeletor(atual, aoEscolher) {
  const dlg = h('dialog', { class: 'seletor' });
  const grade = h('div', { class: 'grade-ico' }), mais = h('button', { class: 'btn', type: 'button' }, 'Mostrar mais'), cont = h('span', { class: 'muted' });
  const busca = h('input', { type: 'search', placeholder: 'Buscar por nome ou ID, em inglês (ex.: sword, bread)', 'aria-label': 'Buscar item' });
  const manual = h('input', { type: 'text', placeholder: 'Outro ID, ex.: COMPASS', maxlength: 60, 'aria-label': 'ID manual' });
  let achados = [], mostrados = 0;
  const fecha = () => { dlg.close ? dlg.close() : dlg.removeAttribute('open'); dlg.remove(); };
  const escolhe = (m) => { aoEscolher(m); fecha(); };
  const lote = () => {
    for (const [id, nome] of achados.slice(mostrados, mostrados + 240)) {
      grade.append(h('button', { type: 'button', class: 'cel' + (id.toUpperCase() === atual ? ' atual' : ''), title: `${nome} (${id.toUpperCase()})`, onclick: () => escolhe(id.toUpperCase()) },
        h('img', { src: `icones/${id}.png`, width: 32, height: 32, alt: nome, loading: 'lazy' })));
    }
    mostrados = Math.min(achados.length, mostrados + 240); mais.hidden = mostrados >= achados.length;
    cont.textContent = `${achados.length} itens`;
  };
  const filtra = () => {
    const q = busca.value.trim().toLowerCase().replace(/[\s-]+/g, '_');
    achados = q ? icones.filter(([id, nome]) => id.includes(q) || nome.toLowerCase().replace(/[\s-]+/g, '_').includes(q)) : icones;
    grade.replaceChildren(); mostrados = 0; lote();
  };
  busca.addEventListener('input', filtra); mais.addEventListener('click', lote);
  manual.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); if (/^[A-Za-z0-9_]{1,60}$/.test(manual.value.trim())) escolhe(manual.value.trim().toUpperCase()); } });
  dlg.append(h('div', { class: 'seletor-topo' }, busca, cont, h('button', { class: 'btn', type: 'button', onclick: fecha }, 'Fechar')), h('div', { class: 'seletor-corpo' }, grade, h('div', { style: 'text-align:center;margin:0 0 14px' }, mais)),
    h('div', { class: 'seletor-pe' }, h('span', { class: 'muted' }, 'Não achou? '), manual, h('span', { class: 'muted', style: 'margin-left:auto' }, 'Ícones: ', h('a', { href: 'https://minecraft.wiki', target: '_blank', rel: 'noopener' }, 'Minecraft Wiki'), ' (CC BY-NC-SA 3.0). Texturas © Mojang.')));
  dlg.addEventListener('click', (ev) => { if (ev.target === dlg) fecha(); });
  dlg.addEventListener('cancel', () => dlg.remove());
  document.body.append(dlg); filtra();
  dlg.showModal ? dlg.showModal() : dlg.setAttribute('open', ''); busca.focus();
}

/* ---------- peças de tela ---------- */
const status = (s) => (s ? h('span', { class: 'st s-' + s.replace(/ /g, '-') }, s) : h('span', { class: 'muted' }, '—'));
const link = (tipo, e) => h('a', { class: 'nome', href: `#/${tipo}/${e.id}` }, semCor(e.nome));
const nomeCor = (tipo, e) => h('a', { class: 'nome com-slot', href: `#/${tipo}/${e.id}` }, slot(tipo, e, 16), h('span', { class: 'mcn' }, mc(e.nome || '', '#e9eff9')), tipo === 'npcs' && e.elite ? h('span', { class: 'chip elite' }, 'Elite') : '');
const MARCA = { erro: '▲', aviso: '●', info: '○' };

let atualLateral = 'inicio';
function lateral(atual) {
  atualLateral = atual;
  const el = $('#lateral'); el.replaceChildren();
  const it = (href, txt, n, chave) => el.append(h('a', { href, 'aria-current': chave === atual ? 'page' : null }, h('span', { class: 'nav-t' }, ico(ICO_NAV[chave], 16), txt), n != null ? h('span', { class: 'n' }, n) : ''));
  it('#/', 'Visão geral', null, 'inicio');
  el.append(h('div', { class: 'grupo', style: 'margin-top:20px' }, 'Catálogos'));
  for (const t of ORDEM) it('#/' + t, TIPOS[t].rotulo, db[t].length, t);
  el.append(h('div', { class: 'grupo', style: 'margin-top:20px' }, 'Registro'));
  it('#/atividade', 'Atividade', null, 'atividade');
  const quando = sync.quando ? sync.quando.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : '';
  el.append(h('div', { class: 'pe' },
    h('button', { class: 'quem', title: 'Trocar o nome que aparece na atividade', onclick: pedirNome }, h('span', { class: 'muted' }, 'Você'), h('strong', {}, autor())),
    Store.teste ? h('span', { class: 'sync teste' }, 'Modo de teste: só neste navegador')
      : h('span', { class: 'sync' + (sync.estado === 'erro' ? ' erro' : '') }, sync.estado === 'carregando' ? 'Sincronizando…' : sync.estado === 'erro' ? 'Sem conexão com a planilha' : `Planilha em dia · ${quando}`),
    h('div', { class: 'pe-links' },
      h('button', { class: 'btn leve', onclick: () => recarregar(true) }, 'Atualizar'),
      h('button', { class: 'btn leve', title: 'Baixa todos os cadastros num arquivo JSON', onclick: () => baixar(`shandoracraft-catalogos-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify({ npcs: db.npcs, missoes: db.missoes, itens: db.itens, ilhas: db.ilhas }, null, 2), 'application/json') }, 'Baixar'),
      h('button', { class: 'btn leve', onclick: () => { localStorage.removeItem('sc-senha'); localStorage.removeItem('sc-cache'); location.reload(); } }, 'Sair')),
    h('span', { class: 'versao' }, `versão ${VERSAO}${icones.length ? '' : ' · sem ícones'}`)));
}
function pedirNome() {
  const n = prompt('Seu nome (aparece na atividade do painel):', localStorage.getItem('sc-autor') || '');
  if (n && n.trim()) { localStorage.setItem('sc-autor', n.trim().slice(0, 40)); lateral(atualLateral); }
}
async function recarregar(msg) {
  try { await carregar(); rota(); if (msg) aviso('Dados atualizados.', 'ok'); } catch (er) { falhou(er); }
}
function falhou(er) { if (er.codigo === 'senha') return entrar(er.message); aviso(er.message, 'erro'); lateral(atualLateral); }

/* ---------- navegação ---------- */
const ir = (hash) => { location.hash = hash; };
window.addEventListener('hashchange', () => {
  if (ignorar) { ignorar = false; return; }
  if (sujo && !confirm('Há alterações não salvas. Sair mesmo assim?')) { ignorar = true; location.hash = hashAtual; return; }
  sujo = false; hashAtual = location.hash; rota();
});
window.addEventListener('beforeunload', (ev) => { if (sujo) ev.preventDefault(); });
document.addEventListener('visibilitychange', () => { if (!document.hidden && !sujo && !pendentes.size && !Store.teste && db.npcs && sync.quando && Date.now() - sync.quando > 60000) recarregar(); });

function rota() {
  fechaVisor(); datalistAlvos(); datalistPastas();
  const p = location.hash.replace(/^#\/?/, '').split('/').map(decodeURIComponent);
  const c = $('#conteudo'); c.replaceChildren(); window.scrollTo(0, 0);
  if (!p[0] || !(TIPOS[p[0]] || ['atividade', 'busca'].includes(p[0]))) return inicio(c);
  if (p[0] === 'atividade') { lateral('atividade'); return atividade(c); }
  if (p[0] === 'busca') { lateral(''); return busca(c, p[1] || ''); }
  lateral(p[0]);
  if (!p[1]) return lista(c, p[0]);
  if (p[1] === 'novo') return editor(c, p[0], null);
  const e = porId(p[0], p[1]);
  if (!e) return c.append(h('p', { class: 'vazio' }, 'Este cadastro não existe (talvez tenha sido apagado). ', h('a', { href: '#/' + p[0] }, 'Voltar à lista')));
  editor(c, p[0], e);
}
const ENTIDADES = ['ZOMBIE', 'SKELETON', 'BOGGED', 'STRAY', 'HUSK', 'DROWNED', 'WITHER_SKELETON', 'ZOMBIE_VILLAGER', 'VILLAGER', 'PILLAGER', 'VINDICATOR', 'EVOKER', 'WITCH', 'RAVAGER', 'PIGLIN', 'PIGLIN_BRUTE', 'ZOMBIFIED_PIGLIN', 'HOGLIN', 'ZOGLIN', 'SPIDER', 'CAVE_SPIDER', 'CREEPER', 'ENDERMAN', 'ENDERMITE', 'SILVERFISH', 'BLAZE', 'GHAST', 'SLIME', 'MAGMA_CUBE', 'PHANTOM', 'GUARDIAN', 'ELDER_GUARDIAN', 'WARDEN', 'BREEZE', 'CREAKING', 'ARMADILLO', 'WOLF', 'POLAR_BEAR', 'IRON_GOLEM', 'SNOW_GOLEM', 'FOX', 'BEE', 'PARROT', 'CAT', 'RABBIT', 'SHEEP', 'COW', 'PIG', 'CHICKEN', 'HORSE', 'SKELETON_HORSE', 'ZOMBIE_HORSE', 'DONKEY', 'SQUID', 'GLOW_SQUID', 'DOLPHIN', 'TURTLE', 'COD', 'SALMON', 'PUFFERFISH', 'TROPICAL_FISH'];
const CAUSAS_DANO = ['FIRE', 'FIRE_TICK', 'LAVA', 'HOT_FLOOR', 'LIGHTNING', 'FALL', 'DROWNING', 'SUFFOCATION', 'PROJECTILE', 'ENTITY_ATTACK', 'ENTITY_SWEEP_ATTACK', 'ENTITY_EXPLOSION', 'BLOCK_EXPLOSION', 'MAGIC', 'POISON', 'WITHER', 'STARVATION', 'THORNS', 'CONTACT', 'CRAMMING', 'FREEZE', 'VOID'];
const EVITAR = ['WATER', 'WATER_BORDER', 'LAVA', 'DANGER_FIRE', 'DAMAGE_FIRE', 'DAMAGE_OTHER', 'DANGER_OTHER', 'FENCE', 'DOOR_WOOD_CLOSED', 'DOOR_IRON_CLOSED', 'DOOR_OPEN', 'TRAPDOOR', 'POWDER_SNOW', 'BLOCKED', 'OPEN', 'WALKABLE'];
function datalistsMob() {
  const C = window.CATALOGO_MM || {};
  const faz = (id, lista) => { const dl = document.getElementById(id) || document.body.appendChild(h('datalist', { id })); dl.replaceChildren(...lista.map((v) => h('option', { value: v }))); };
  faz('dl-entidades', ENTIDADES); faz('dl-causas', CAUSAS_DANO); faz('dl-evitar', EVITAR);
  faz('dl-ia-objetivos', C.objetivos || []); faz('dl-ia-alvos', C.alvos || []);
  faz('dl-opcoes', [...(C.opcoesBool || []), ...(C.opcoesNum || []), ...(C.opcoesOutras || [])].sort());
}
function datalistPastas() {
  const dl = $('#dl-pastas') || document.body.appendChild(h('datalist', { id: 'dl-pastas' }));
  dl.replaceChildren(...nomesPastas().map((v) => h('option', { value: v })));
}
function datalistAlvos() {
  const dl = $('#dl-alvos') || document.body.appendChild(h('datalist', { id: 'dl-alvos' }));
  dl.replaceChildren(...[...db.npcs, ...db.itens].map((x) => h('option', { value: semCor(x.nome) })));
}

/* ---------- entrada ---------- */
function entrar(msg) {
  const c = $('#conteudo'); c.replaceChildren(); $('#lateral').replaceChildren(); document.body.classList.add('entrando');
  const nome = h('input', { type: 'text', value: localStorage.getItem('sc-autor') || '', autocomplete: 'name', required: true, maxlength: 40 });
  const senha = h('input', { type: 'password', autocomplete: 'current-password', required: true });
  const err = h('div', { class: 'erro', role: 'alert' }, msg || '');
  c.append(h('div', { class: 'login' },
    h('span', { class: 'ico' }), h('h1', {}, 'Painel da equipe'),
    h('p', { class: 'lead' }, 'Catálogos de NPCs, missões, itens e ilhas do ShandoraCraft 2.'),
    h('form', { onsubmit: async (ev) => {
      ev.preventDefault(); err.textContent = '';
      localStorage.setItem('sc-autor', nome.value.trim()); localStorage.setItem('sc-senha', senha.value);
      await iniciar();
    } }, h('div', { class: 'campo' }, h('label', {}, 'Seu nome'), nome), h('div', { class: 'campo' }, h('label', {}, 'Senha da equipe'), senha), err,
    h('button', { class: 'btn prim', type: 'submit', style: 'height:38px' }, 'Entrar'))));
  c.querySelector('.ico').innerHTML = '<svg viewBox="0 0 24 24" width="44" height="44" fill="none" stroke="currentColor" stroke-width="1.4" aria-hidden="true"><circle cx="12" cy="12" r="9.5"/><path d="M12 2.5l2.2 7.3 7.3 2.2-7.3 2.2L12 21.5l-2.2-7.3L2.5 12l7.3-2.2z" fill="currentColor" fill-opacity=".25"/></svg>';
  (nome.value ? senha : nome).focus();
}

/* ---------- visão geral, atividade e busca ---------- */
function inicio(c) {
  lateral('inicio');
  const tot = ORDEM.reduce((a, t) => a + db[t].length, 0);
  c.append(h('h1', {}, 'Visão geral'), h('p', { class: 'lead' }, `${tot} cadastros nos ${ORDEM.length} catálogos. Clique num catálogo para ver e editar.`));
  c.append(h('div', { class: 'cartoes' }, ORDEM.map((t) => {
    const l = db[t], cont = STATUS.map((s) => [s, l.filter((e) => e.status === s).length]).filter(([, n]) => n);
    return h('section', { class: 'cartao' },
      h('a', { class: 'cartao-topo', href: '#/' + t }, h('span', { class: 'slot g' }, ico(ICO_NAV[t], 32)), h('span', {}, h('span', { class: 'cartao-n' }, l.length), h('span', { class: 'cartao-t' }, TIPOS[t].rotulo))),
      h('div', { class: 'stbar', 'aria-hidden': 'true' }, cont.map(([s, n]) => h('span', { class: 's-' + s.replace(/ /g, '-'), style: `flex:${n}` }))),
      h('div', { class: 'stleg' }, cont.length ? cont.map(([s, n]) => h('span', { class: 'st s-' + s.replace(/ /g, '-') }, `${n} ${s.toLowerCase()}`)) : h('span', { class: 'muted' }, 'Nenhum cadastro ainda')),
      h('div', { class: 'cartao-ico' }, l.slice(0, 9).map((e) => h('a', { href: `#/${t}/${e.id}`, title: semCor(e.nome) }, slot(t, e, 16)))),
      h('a', { class: 'btn', href: `#/${t}/novo` }, '+ ' + TIPOS[t].novo));
  })));
  if (!tot) c.append(h('p', { class: 'vazio' }, 'Nenhum cadastro ainda. Abra um catálogo ao lado e crie o primeiro.'));
  const av = todosAvisos(), ord = { erro: 0, aviso: 1, info: 2 };
  av.sort((a, b) => ord[a.n] - ord[b.n]);
  const graves = av.filter((a) => a.n !== 'info'), obs = av.filter((a) => a.n === 'info');
  const linhas = (l) => h('ul', { class: 'atencao' }, l.map((a) => h('li', { class: a.n }, h('span', { class: 'm' }, MARCA[a.n]), h('span', {}, nomeCor(a.t, a.e), h('span', { class: 'muted' }, ` · ${TIPOS[a.t].singular}: `), a.m))));
  if (ilhas.length) c.append(h('p', { class: 'lead' }, `${db.ilhas.length} de ${ilhas.length} ilhas com ficha.`));
  c.append(h('h2', { class: 'sec' }, 'Pontos de atenção'));
  c.append(graves.length ? linhas(graves.slice(0, 50)) : h('p', { class: 'muted' }, 'Nenhum erro ou aviso nos cadastros.'));
  if (obs.length) {
    const caixa = h('div'), btn = h('button', { class: 'btn leve', style: 'margin-top:10px', onclick: () => { if (caixa.firstChild) { caixa.replaceChildren(); btn.textContent = `Mostrar ${obs.length} observações`; } else { caixa.append(linhas(obs.slice(0, 80))); btn.textContent = 'Ocultar observações'; } } }, `Mostrar ${obs.length} observações`);
    c.append(btn, caixa);
  }
  c.append(h('h2', { class: 'sec' }, 'Atividade recente'), tabelaAtividade(db.historico.slice(0, 8)));
}
function tabelaAtividade(l) {
  if (!l.length) return h('p', { class: 'muted' }, 'Nada ainda.');
  return h('div', { class: 'tabela' }, h('table', {}, h('tbody', {}, l.map((a) => h('tr', {}, h('td', { class: 'mono muted' }, fmtData(a.quando)), h('td', {}, a.autor), h('td', {}, a.acao),
    h('td', { class: 'muted' }, TIPOS[a.tipo] ? TIPOS[a.tipo].singular : a.tipo), h('td', {}, porId(a.tipo, a.id) ? nomeCor(a.tipo, porId(a.tipo, a.id)) : semCor(a.nome)))))));
}
function atividade(c) { c.append(h('h1', {}, 'Atividade'), h('p', { class: 'lead' }, 'Quem criou, editou ou apagou o quê (últimos 100).'), h('div', { style: 'margin-top:18px' }, tabelaAtividade(db.historico))); }
function busca(c, q) {
  const k = q.trim() ? slug(q) : '';
  c.append(h('h1', {}, 'Busca'), h('p', { class: 'lead' }, `“${q}”`));
  const achados = ORDEM.flatMap((t) => db[t].filter((e) => k && slug([e.nome, e.descricao, e.resumo, e.lore, e.notas, e.nomeInterno, e.idInterno, e.material].join(' ')).includes(k)).map((e) => ({ t, e })));
  if (!achados.length) return c.append(h('p', { class: 'vazio' }, 'Nada encontrado.'));
  c.append(h('div', { class: 'tabela', style: 'margin-top:18px' }, h('table', {}, h('tbody', {}, achados.map(({ t, e }) => h('tr', { class: 'clica', onclick: (ev) => { if (!ev.target.closest('a')) ir(`#/${t}/${e.id}`); } }, h('td', {}, nomeCor(t, e)), h('td', { class: 'muted' }, TIPOS[t].singular), h('td', {}, status(e.status))))))));
}

/* ---------- pastas de NPCs: cada cadastro guarda o nome da sua em "pasta" ---------- */
// shortcut: pasta vazia fica só neste navegador; se a equipe precisar vê-la antes do 1º NPC, criar um tipo "pastas" no Codigo.gs
const vaziasLocais = () => { try { return JSON.parse(localStorage.getItem('sc-pastas')) || []; } catch { return []; } };
const salvarVazias = (l) => localStorage.setItem('sc-pastas', JSON.stringify([...new Set(l)]));
const nomesPastas = () => [...new Set([...vaziasLocais(), ...db.npcs.map((e) => e.pasta).filter(Boolean)])].sort((a, b) => a.localeCompare(b, 'pt-BR'));
const nomePasta = (atual) => { const n = (prompt(atual ? 'Novo nome da pasta:' : 'Nome da nova pasta:', atual || '') || '').trim().slice(0, 40); return n && (nomesPastas().find((x) => slug(x) === slug(n) && x !== atual) || n); };

const pendentes = new Set(); // ids com mudança de pasta ainda não gravada na planilha
let fila = null;
function mover(ids, pasta) {
  for (const id of ids) { const e = porId('npcs', id); if (e && (e.pasta || '') !== pasta) { e.pasta = pasta; pendentes.add(id); } }
  guardaCache();
  if (pendentes.size && !fila) fila = gravarPastas().finally(() => { fila = null; });
}
async function gravarPastas() { // um por vez: a planilha grava um cadastro por chamada
  let erro = null;
  while (pendentes.size && !erro) {
    const id = pendentes.values().next().value, e = porId('npcs', id), pasta = e && e.pasta;
    aviso(`Salvando pastas… faltam ${pendentes.size}`);
    try {
      if (e) { const salvo = await Store.editar('npcs', e); const depois = e.pasta; Object.assign(e, salvo, { pasta: depois }); registrar('editou', 'npcs', salvo); }
      if (!e || e.pasta === pasta) pendentes.delete(id);
    } catch (er) { erro = er; }
  }
  if (!erro) { guardaCache(); return aviso('Pastas salvas.', 'ok'); }
  pendentes.clear();
  if (erro.codigo === 'senha') return entrar(erro.message);
  await recarregar();
  aviso('Não salvei todas as mudanças de pasta: ' + erro.message, 'erro');
}
window.addEventListener('beforeunload', (ev) => { if (pendentes.size) ev.preventDefault(); });

/* ---------- lista ---------- */
const COLUNAS = {
  ilhas: [['Ilha', (e) => nomeCor('ilhas', e), (e) => semCor(e.nome)], ['ID', (e) => (e.ilha ? rotIlha(e.ilha) : ''), (e) => e.ilha || 0], ['Estado', (e) => e.tipo, (e) => e.tipo || ''], ['Biomas', (e) => { const mi = ilhas.find((x) => x.n === e.ilha); return mi ? (mi.biomas || []).slice(0, 3).map(([b]) => (mapaInfo.biomas || {})[b] || b).join(', ') : ''; }, (e) => e.ilha || 0], ['Nível', (e) => (e.nivelMin ? (e.nivelMax && e.nivelMax !== e.nivelMin ? `${e.nivelMin}–${e.nivelMax}` : e.nivelMin) : ''), (e) => e.nivelMin || 0, 'n'], ['Situação', (e) => status(e.status), (e) => STATUS.indexOf(e.status)]],
  npcs: [['Nome', (e) => nomeCor('npcs', e), (e) => semCor(e.nome)], ['Tipo', (e) => e.tipo, (e) => e.tipo || ''], ['Nível', faixa, (e) => e.nivel || 0, 'n'], ['Ilha', (e) => (e.ilha ? rotIlha(e.ilha) : ''), (e) => e.ilha || 0], ['Situação', (e) => status(e.status), (e) => STATUS.indexOf(e.status)]],
  missoes: [['Nome', (e) => nomeCor('missoes', e), (e) => semCor(e.nome)], ['Tipo', (e) => e.tipo], ['Nível', (e) => e.nivelMin || '', (e) => e.nivelMin || 0, 'n'], ['Entregue por', (e) => semCor(nomeDe('npcs', e.npcInicio) || ''), (e) => semCor(nomeDe('npcs', e.npcInicio) || '')], ['Ilha', (e) => (e.ilha ? rotIlha(e.ilha) : ''), (e) => e.ilha || 0], ['Situação', (e) => status(e.status), (e) => STATUS.indexOf(e.status)]],
  itens: [['Nome', (e) => nomeCor('itens', e), (e) => semCor(e.nome)], ['Tipo', (e) => e.tipo], ['Raridade', (e) => (e.raridade ? h('span', { class: 'rar', style: `--r:${COR_RARIDADE[e.raridade]}` }, e.raridade) : ''), (e) => ['Comum', 'Incomum', 'Raro', 'Épico', 'Lendário'].indexOf(e.raridade)], ['Base', (e) => (e.material ? h('span', { class: 'mono muted', style: 'font-size:12px' }, e.material) : ''), (e) => e.material || ''], ['Nível', (e) => e.nivelMin || '', (e) => e.nivelMin || 0, 'n'], ['Situação', (e) => status(e.status), (e) => STATUS.indexOf(e.status)]],
};
const filtros = {};

function lista(c, tipo) {
  const f = filtros[tipo] = filtros[tipo] || { q: '', tipo: '', status: '', ilha: '', so: false, col: 0, inv: false, pasta: null };
  const comPastas = tipo === 'npcs', sel = new Set(), barra = h('div', { class: 'pastas' }), acoes = h('div', { class: 'ferr acoes' });
  if (f.pasta && !nomesPastas().includes(f.pasta)) f.pasta = null;
  let ultimo = null;
  const T = TIPOS[tipo], cols = COLUNAS[tipo];
  c.append(h('div', { class: 'titulo-linha' }, h('span', { class: 'slot g' }, ico(ICO_NAV[tipo], 32)), h('h1', {}, T.rotulo)), h('p', { class: 'lead' }, `${db[tipo].length} cadastros. Clique numa linha para abrir.`));
  const corpo = h('tbody'), cont = h('span', { class: 'muted' }), cab = h('tr');
  let atual = [];
  const desenha = () => {
    const k = f.q.trim() ? slug(f.q) : '';
    atual = db[tipo].filter((e) => (!k || slug([e.nome, e.descricao, e.resumo, e.lore, e.notas, e.nomeInterno, e.material].join(' ')).includes(k)) && (!f.tipo || e.tipo === f.tipo) && (!f.status || e.status === f.status) && (!f.ilha || String(e.ilha) === f.ilha) && (!f.so || avisos(tipo, e).some((a) => !a.fraco && a.n !== 'info')) && (!comPastas || f.pasta === null || (e.pasta || '') === f.pasta));
    const chave = cols[f.col][2] || ((e) => String(cols[f.col][1](e) || ''));
    atual.sort((a, b) => { const x = chave(a), y = chave(b); return (typeof x === 'number' ? x - y : String(x).localeCompare(String(y), 'pt-BR')) * (f.inv ? -1 : 1); });
    for (const id of sel) if (!atual.some((e) => e.id === id)) sel.delete(id);
    corpo.replaceChildren(...atual.map((e, i) => h('tr', { class: 'clica' + (sel.has(e.id) ? ' marcada' : ''), draggable: comPastas ? 'true' : null,
      onclick: (ev) => { if (!ev.target.closest('a, .marca-l')) ir(`#/${tipo}/${e.id}`); },
      ondragstart: (ev) => { ev.dataTransfer.setData('text/plain', JSON.stringify(sel.has(e.id) ? [...sel] : [e.id])); ev.dataTransfer.effectAllowed = 'move'; } },
      comPastas ? h('td', { class: 'marca-l' }, h('input', { type: 'checkbox', checked: sel.has(e.id), 'aria-label': 'Selecionar ' + semCor(e.nome), onclick: (ev) => marcar(i, ev) })) : '',
      cols.map(([, fn, , cls], k) => h('td', { class: cls || '' }, fn(e), k === 0 && comPastas && f.pasta === null && e.pasta ? h('span', { class: 'na-pasta' }, e.pasta) : '')))));
    cont.textContent = atual.length === db[tipo].length ? '' : `${atual.length} de ${db[tipo].length}`;
    cab.replaceChildren(...(comPastas ? [h('th', { class: 'marca-l' }, h('input', { type: 'checkbox', 'aria-label': 'Selecionar todos', checked: atual.length > 0 && sel.size === atual.length, onclick: (ev) => { sel.clear(); if (ev.target.checked) atual.forEach((e) => sel.add(e.id)); desenha(); } }))] : []), ...cols.map(([r, , , cls], i) => h('th', { class: 'ord ' + (cls || ''), 'aria-sort': f.col === i ? (f.inv ? 'descending' : 'ascending') : null, onclick: () => { f.inv = f.col === i ? !f.inv : false; f.col = i; desenha(); } }, r + (f.col === i ? (f.inv ? ' ↓' : ' ↑') : ''))));
    if (comPastas) desenhaPastas();
  };
  const marcar = (i, ev) => { // shift marca o intervalo
    const de = ev.shiftKey && ultimo !== null ? Math.min(ultimo, i) : i, ate = ev.shiftKey && ultimo !== null ? Math.max(ultimo, i) : i, liga = ev.target.checked;
    for (const e of atual.slice(de, ate + 1)) liga ? sel.add(e.id) : sel.delete(e.id);
    ultimo = i; desenha();
  };
  const levar = (ids, pasta) => { mover(ids, pasta); sel.clear(); desenha(); };
  const abrir = (p) => { f.pasta = p; sel.clear(); ultimo = null; desenha(); };
  const criar = () => {
    const n = nomePasta(); if (!n) return;
    salvarVazias([...vaziasLocais(), n]);
    if (sel.size) levar([...sel], n); else abrir(n);
  };
  const renomear = (de) => {
    const para = nomePasta(de); if (!para || para === de) return;
    if (nomesPastas().includes(para) && !confirm(`Já existe a pasta "${para}". Juntar as duas?`)) return;
    salvarVazias(vaziasLocais().map((x) => (x === de ? para : x)));
    mover(db.npcs.filter((e) => e.pasta === de).map((e) => e.id), para); abrir(para);
  };
  const excluir = (nome) => {
    const ids = db.npcs.filter((e) => e.pasta === nome).map((e) => e.id);
    if (ids.length && !confirm(`Excluir a pasta "${nome}"? Os ${ids.length} cadastros dela não são apagados, só ficam sem pasta.`)) return;
    salvarVazias(vaziasLocais().filter((x) => x !== nome));
    mover(ids, ''); abrir(null);
  };
  const desenhaPastas = () => {
    const nomes = nomesPastas(), qtd = (p) => db.npcs.filter((e) => (e.pasta || '') === p).length;
    const botao = (p, rotulo, n) => h('button', { type: 'button', class: 'pasta', 'aria-pressed': f.pasta === p ? 'true' : 'false', title: p ? 'Duplo clique para renomear' : null,
      onclick: (ev) => { if (ev.detail < 2) abrir(p); }, ondblclick: p ? () => renomear(p) : null,
      ondragover: p === null ? null : (ev) => { ev.preventDefault(); ev.currentTarget.classList.add('alvo'); },
      ondragleave: (ev) => ev.currentTarget.classList.remove('alvo'),
      ondrop: p === null ? null : (ev) => { ev.preventDefault(); try { levar(JSON.parse(ev.dataTransfer.getData('text/plain')), p); } catch { /* arrastaram outra coisa */ } } },
    p ? ico('chest', 16) : '', rotulo, h('span', { class: 'n' }, n));
    barra.replaceChildren(botao(null, 'Todos', db.npcs.length), botao('', 'Sem pasta', qtd('')), ...nomes.map((p) => botao(p, p, qtd(p))),
      h('button', { type: 'button', class: 'pasta nova', onclick: criar }, '+ Nova pasta'));
    acoes.replaceChildren(...(sel.size ? [
      h('strong', {}, `${sel.size} selecionado${sel.size > 1 ? 's' : ''}`),
      h('select', { 'aria-label': 'Mover para', onchange: (ev) => { const v = ev.target.value; if (v === '+') { ev.target.value = '-'; return criar(); } levar([...sel], v); } },
        h('option', { value: '-', disabled: true, selected: true }, 'Mover para…'), h('option', { value: '' }, 'Sem pasta'), nomes.map((p) => h('option', { value: p }, p)), h('option', { value: '+' }, '+ Nova pasta…')),
      h('button', { type: 'button', class: 'btn leve', onclick: () => { sel.clear(); desenha(); } }, 'Limpar seleção'),
    ] : f.pasta ? [
      h('button', { type: 'button', class: 'btn leve', onclick: () => renomear(f.pasta) }, 'Renomear pasta'),
      h('button', { type: 'button', class: 'btn leve', onclick: () => excluir(f.pasta) }, 'Excluir pasta'),
    ] : [h('span', { class: 'muted' }, 'Arraste um cadastro até uma pasta, ou marque vários e use "Mover para".')]));
  };
  const opcoes = (rot, k, opts, rotulos) => h('select', { 'aria-label': rot, onchange: (ev) => { f[k] = ev.target.value; desenha(); } }, h('option', { value: '' }, rot), opts.map((o, i) => h('option', { value: o, selected: String(f[k]) === String(o) }, rotulos ? rotulos[i] : o)));
  const ilhasUsadas = [...new Set(db[tipo].map((e) => e.ilha).filter(Boolean))].sort((a, b) => a - b);
  c.append(h('div', { class: 'ferr' },
    h('input', { type: 'search', placeholder: 'Filtrar por nome ou texto', value: f.q, 'aria-label': 'Filtrar', oninput: (ev) => { f.q = ev.target.value; desenha(); } }),
    opcoes('Todos os tipos', 'tipo', T.campos.find((x) => x.k === 'tipo').opts), opcoes('Toda situação', 'status', STATUS),
    tipo !== 'itens' && tipo !== 'ilhas' && ilhasUsadas.length ? opcoes('Todas as ilhas', 'ilha', ilhasUsadas, ilhasUsadas.map(rotIlha)) : '',
    h('label', {}, h('input', { type: 'checkbox', checked: f.so, onchange: (ev) => { f.so = ev.target.checked; desenha(); } }), 'só com avisos'),
    cont, h('span', { class: 'esp' }),
    h('button', { class: 'btn', onclick: () => baixar(`${tipo}.csv`, '﻿' + [cols.map(([r]) => r), ...atual.map((e) => cols.map(([, fn, ch]) => (ch ? ch(e) : (fn(e) && typeof fn(e) === 'object' ? fn(e).textContent : fn(e)))))].map((r) => r.map(csvCel).join(',')).join('\n'), 'text/csv') }, 'Baixar CSV'),
    h('a', { class: 'btn prim', href: `#/${tipo}/novo`, onclick: () => { if (comPastas && f.pasta) rascunho = { tipo, e: { pasta: f.pasta } }; } }, '+ ' + T.novo)));
  if (comPastas) c.append(barra, acoes);
  desenha();
  c.append(db[tipo].length ? h('div', { class: 'tabela' }, h('table', {}, h('thead', {}, cab), corpo)) : h('p', { class: 'vazio' }, `Nenhum cadastro ainda. Use "${T.novo}" para começar.`));
  if (tipo === 'ilhas' && ilhas.length) {
    const sem = ilhas.filter((i) => !db.ilhas.some((x) => x.ilha === i.n));
    c.append(h('h2', { class: 'sec' }, `Ilhas sem ficha (${sem.length} de ${ilhas.length})`),
      sem.length ? h('div', { class: 'chips-ilha' }, sem.map((i) => h('a', { class: 'btn leve', href: '#/ilhas/novo', title: `${i.tam} · ${i.forma || ''}`, onclick: () => { rascunho = { tipo: 'ilhas', e: { ilha: i.n, status: 'Rascunho' } }; } }, i.id))) : h('p', { class: 'muted' }, 'Todas as ilhas têm ficha.'));
  }
}

/* ---------- editor ---------- */
function editor(c, tipo, existente) {
  const T = TIPOS[tipo];
  const e = existente ? clone(existente) : (rascunho && rascunho.tipo === tipo ? rascunho.e : {});
  if (!existente) rascunho = null;
  if (!existente && !e.status) e.status = 'Rascunho';
  const titulo = h('h1', {}, existente ? semCor(existente.nome) : T.novo);
  const tituloIco = h('span', { class: 'slot g' });
  const form = h('div'), lado = h('aside', { class: 'lado' });
  const btnSalvar = h('button', { class: 'btn prim', disabled: !!existente }, 'Salvar'), marcaSujo = h('span', { class: 'sujo', hidden: true }, 'Alterações não salvas');
  const muda = () => { sujo = true; btnSalvar.disabled = false; marcaSujo.hidden = false; atualizaLado(); };

  const ctl = (ch, obj, redesenha) => {
    const val = obj[ch.k], set = (v, re) => { obj[ch.k] = v; muda(); if (re) redesenha(); };
    if ((ch.t === 'text' || ch.t === 'area') && ch.cores) {
      const campo = ch.t === 'text'
        ? h('input', { type: 'text', value: val || '', maxlength: ch.max })
        : h('textarea', { maxlength: ch.max || 4000 }, val || '');
      campo.addEventListener('input', () => { set(campo.value); if (ch.k === 'nome' && !existente) titulo.textContent = semCor(campo.value) || T.novo; });
      return comCores(campo);
    }
    if (ch.t === 'text') return h('input', { type: 'text', value: val || '', maxlength: ch.max, list: ch.sug || (ch.dica ? 'dl-alvos' : null), onchange: ch.redesenha ? () => redesenha() : null, oninput: (ev) => { set(ev.target.value); if (ch.k === 'nome' && !existente) titulo.textContent = semCor(ev.target.value) || T.novo; } });
    if (ch.t === 'area') return h('textarea', { maxlength: ch.max || 4000, oninput: (ev) => set(ev.target.value) }, val || '');
    if (ch.t === 'num') return h('input', { type: 'number', value: val ?? '', min: ch.min, max: ch.max, step: ch.int ? 1 : 'any', oninput: (ev) => set(ev.target.value === '' ? null : Number(ev.target.value)) });
    if (ch.t === 'material') {
      if (!icones.length) return h('input', { type: 'text', value: val || '', maxlength: 60, placeholder: 'DIAMOND_SWORD', oninput: (ev) => set(ev.target.value.toUpperCase()) });
      const nomeIco = () => { const i = icones.find((x) => x[0] === (obj[ch.k] || '').toLowerCase()); return i ? i[1] : ''; };
      const botao = h('button', { type: 'button', class: 'btn escolha', onclick: () => abrirSeletor(obj[ch.k], (m) => { set(m); redesenha(); }) },
        obj[ch.k] ? [imgIcone(obj[ch.k], 24), h('span', {}, nomeIco() || obj[ch.k]), h('span', { class: 'muted mono' }, obj[ch.k])] : h('span', { class: 'muted' }, 'Escolher o item base…'));
      return h('div', { class: 'escolha-linha' }, botao, obj[ch.k] ? h('button', { type: 'button', class: 'btn', title: 'Limpar', 'aria-label': 'Limpar item base', onclick: () => { set('', true); } }, '✕') : '');
    }
    if (ch.t === 'skin') {
      const arq = h('input', { type: 'file', accept: 'image/png', hidden: true });
      arq.addEventListener('change', async () => {
        const f = arq.files[0]; arq.value = '';
        if (!f) return;
        if (f.size > 20000) return aviso('Arquivo grande demais para uma skin (o máximo é 20 KB).', 'erro');
        const url = await new Promise((ok) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = () => ok(''); r.readAsDataURL(f); });
        if (!SKIN_OK.test(url)) return aviso('Envie um arquivo PNG.', 'erro');
        const img = new Image(); img.src = url;
        try { await img.decode(); } catch { return aviso('Não consegui ler este PNG.', 'erro'); }
        if (img.width !== 64 || (img.height !== 64 && img.height !== 32)) return aviso(`Skin do Minecraft tem 64×64 ou 64×32 pixels; esta tem ${img.width}×${img.height}.`, 'erro');
        if (!obj.skin) obj.skin = f.name.replace(/\.png$/i, '').toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0, 60);
        set(url, true);
      });
      return h('div', { class: 'skin-ctl' }, arq,
        SKIN_OK.test(val || '') ? h('span', { class: 'slot g' }, rosto(val, 32)) : '',
        h('button', { type: 'button', class: 'btn', onclick: () => arq.click() }, val ? 'Trocar PNG' : 'Enviar PNG…'),
        val ? h('a', { class: 'btn', href: val, download: (obj.skin || 'skin') + '.png' }, 'Baixar') : '',
        val ? h('button', { type: 'button', class: 'btn', onclick: () => set('', true) }, 'Remover') : '');
    }
    if (ch.t === 'bool') return h('label', { class: 'sim' }, h('input', { type: 'checkbox', checked: !!val, onchange: (ev) => set(ev.target.checked, ch.redesenha) }), 'Sim');
    if (ch.t === 'sel') return h('select', { onchange: (ev) => set(ev.target.value, ch.k === 'tipo') }, h('option', { value: '' }, '—'), ch.opts.map((o) => h('option', { value: o, selected: o === val }, o)));
    if (ch.t === 'ilha') return h('select', { onchange: (ev) => set(ev.target.value ? Number(ev.target.value) : null) }, h('option', { value: '' }, '—'),
      (ilhas.length ? ilhas : Array.from({ length: 80 }, (_, i) => ({ n: i + 1 }))).map((i) => h('option', { value: i.n, selected: i.n === val }, i.id ? `${i.n} · ${i.id} · ${i.tam}${i.esp ? ' · ' + i.esp : ''}` : i.n)));
    if (ch.t === 'ref') {
      const opts = db[ch.ref].slice().sort((a, b) => semCor(a.nome).localeCompare(semCor(b.nome), 'pt-BR'));
      return h('select', { onchange: (ev) => set(ev.target.value) }, h('option', { value: '' }, '—'),
        val && !porId(ch.ref, val) ? h('option', { value: val, selected: true }, `⚠ ${val} (não existe)`) : '',
        opts.map((o) => h('option', { value: o.id, selected: o.id === val }, semCor(o.nome) + (o.tipo ? ` · ${o.tipo}` : ''))));
    }
  };
  const campoLista = (ch) => {
    const caixa = h('div', { class: 'linhas' });
    const desenha = () => {
      e[ch.k] = e[ch.k] || [];
      caixa.replaceChildren(...e[ch.k].map((r, i) => h('div', { class: 'linha' + (ch.larga ? ' larga' : '') },
        ch.f.map((sf) => h('div', { class: sf.t === 'num' ? 'p' : '' }, h('small', {}, sf.l), ctl(sf, r, () => {}))),
        h('button', { class: 'btn', type: 'button', title: 'Remover linha', 'aria-label': 'Remover linha', onclick: () => { e[ch.k].splice(i, 1); muda(); desenha(); } }, '✕'))),
        h('div', {}, h('button', { class: 'btn', type: 'button', onclick: () => { e[ch.k].push({}); muda(); desenha(); } }, '+ Adicionar')));
    };
    desenha(); return caixa;
  };
  const desenhaForm = () => {
    form.replaceChildren();
    const grupos = new Map(); // agrupa pelos nomes, na ordem em que aparecem, mesmo que os campos estejam espalhados no esquema
    for (const ch of T.campos) { if (ch.se && !ch.se(e)) continue; if (!grupos.has(ch.g)) grupos.set(ch.g, []); grupos.get(ch.g).push(ch); }
    for (const [grupo, lista] of grupos) {
      const campos = h('div', { class: 'campos' });
      form.append(h('h3', { class: 'sec', style: form.firstChild ? '' : 'margin-top:0' }, grupo), campos);
      for (const ch of lista) {
        const largo = ch.t === 'area' || ch.t === 'list' || ch.k === 'nome' || ch.k === 'ilha';
        campos.append(h('div', { class: 'campo' + (largo ? ' largo' : '') + (ch.curto ? ' curto' : '') },
          ch.t === 'list' ? h('span', { class: 'rot' }, ch.l) : h('label', {}, ch.l + (ch.req ? ' *' : '')),
          ch.t === 'list' ? campoLista(ch) : ctl(ch, e, desenhaForm), ch.hint ? h('span', { class: 'dica' }, ch.hint) : ''));
      }
    }
  };
  const atualizaLado = () => {
    const rolagem = lado.scrollTop; lado.replaceChildren();
    const limpo = limpar(tipo, e).data; limpo.id = e.id;
    tituloIco.replaceChildren(dentroSlot(tipo, limpo, 32));
    const A = avisos(tipo, limpo);
    lado.append(h('section', {}, h('h4', {}, 'Avisos'), A.length ? h('ul', { class: 'atencao' }, A.map((a) => h('li', { class: a.n }, h('span', { class: 'm' }, MARCA[a.n]), h('span', {}, a.m)))) : h('p', { class: 'muted', style: 'margin:0' }, 'Nada a avisar.')));
    lado.append(previa(tipo, limpo));
    if (existente) {
      const u = usos(tipo, existente);
      lado.append(h('section', {}, h('h4', {}, 'Onde aparece'), u.length ? h('ul', { class: 'l' }, u.map((x) => h('li', {}, nomeCor(x.tipo, x.e), h('span', { class: 'muted' }, ` ${x.como}`)))) : h('p', { class: 'muted', style: 'margin:0' }, 'Nenhum outro cadastro usa este.')));
      lado.append(h('section', { class: 'reg' }, h('h4', {}, 'Registro'), `ID ${existente.id}`, h('br'), existente.criadoEm ? [`Criado em ${fmtData(existente.criadoEm)}`, h('br')] : '', `Editado em ${fmtData(existente.atualizadoEm)} por ${existente.atualizadoPor || '—'}`, h('br'), `Revisão ${existente.rev}`));
    }
    if (e.ilha) lado.append(h('a', { class: 'btn', href: `../#ilha-${e.ilha}`, style: 'width:100%' }, 'Ver a ilha no mapa'));
    lado.scrollTop = rolagem;
  };
  const salvar = async () => {
    await fila; // mudança de pasta em andamento mexe na revisão do cadastro
    if (btnSalvar.disabled) return;
    if (tipo === 'ilhas' && !(e.nome || '').trim() && e.ilha) { const mi = ilhas.find((x) => x.n === e.ilha); e.nome = 'Ilha ' + (mi ? mi.id : e.ilha); }
    const { data, erros } = limpar(tipo, e);
    if (erros.length) return aviso(erros.join(' '), 'erro');
    btnSalvar.disabled = true; btnSalvar.textContent = 'Salvando…';
    try {
      const salvo = existente ? await Store.editar(tipo, { ...data, id: existente.id, rev: existente.rev }) : await Store.criar(tipo, data);
      const i = db[tipo].findIndex((x) => x.id === salvo.id);
      if (i >= 0) db[tipo][i] = salvo; else db[tipo].push(salvo);
      db[tipo].sort((a, b) => semCor(a.nome).localeCompare(semCor(b.nome), 'pt-BR'));
      registrar(existente ? 'editou' : 'criou', tipo, salvo); guardaCache();
      sujo = false; aviso('Salvo.', 'ok');
      if (location.hash === `#/${tipo}/${salvo.id}`) rota(); else { hashAtual = `#/${tipo}/${salvo.id}`; ir(hashAtual); }
    } catch (er) {
      btnSalvar.disabled = false; btnSalvar.textContent = 'Salvar';
      if (er.codigo === 'senha') { sujo = false; return entrar(er.message); }
      aviso(er.message, 'erro');
    }
  };
  btnSalvar.onclick = salvar;
  document.onkeydown = (ev) => { if ((ev.ctrlKey || ev.metaKey) && ev.key === 's' && $('.barra')) { ev.preventDefault(); salvar(); } };

  desenhaForm(); atualizaLado();
  c.append(h('div', { class: 'topo-ed' }, h('a', { class: 'volta', href: '#/' + tipo }, '← ' + T.rotulo), h('div', { class: 'titulo-linha' }, tituloIco, h('div', {}, titulo, h('div', { class: 'sub-ed' }, existente ? status(existente.status) : h('span', { class: 'muted' }, 'Ainda não salvo'), h('span', { class: 'muted' }, T.singular)))) ),
    h('div', { class: 'editor' }, form, lado),
    h('div', { class: 'barra' }, btnSalvar, h('a', { class: 'btn', href: '#/' + tipo }, existente ? 'Fechar' : 'Cancelar'), marcaSujo, h('span', { class: 'esp' }),
      existente ? h('button', { class: 'btn', onclick: () => { rascunho = { tipo, e: { ...clone(e), nome: e.nome + ' (cópia)', id: undefined, status: 'Rascunho' } }; sujo = false; ir(`#/${tipo}/novo`); } }, 'Duplicar') : '',
      existente ? h('button', { class: 'btn perigo', onclick: async () => {
        const u = usos(tipo, existente);
        if (!confirm(`Apagar "${semCor(existente.nome)}"?` + (u.length ? `\n\nAtenção: ${u.length} cadastro(s) usam este e ficarão com referência quebrada.` : ''))) return;
        try { await Store.apagar(tipo, existente.id); db[tipo] = db[tipo].filter((x) => x.id !== existente.id); registrar('apagou', tipo, existente); guardaCache(); sujo = false; aviso('Apagado.', 'ok'); ir('#/' + tipo); } catch (er) { if (er.codigo === 'senha') return entrar(er.message); aviso(er.message, 'erro'); }
      } }, 'Apagar') : ''));
}

/* ---------- início: mostra o que já tinha guardado e atualiza pela planilha ---------- */
async function iniciar() {
  document.body.classList.remove('entrando');
  if (!Store.teste && !localStorage.getItem('sc-senha')) return entrar();
  if (!localStorage.getItem('sc-autor')) localStorage.setItem('sc-autor', prompt('Seu nome (aparece na atividade do painel):') || 'desconhecido');
  const cache = Store.teste ? null : localStorage.getItem('sc-cache');
  if (cache) { try { db = { ...db, ...JSON.parse(cache) }; rota(); } catch { /* cache ruim: ignora */ } } else $('#conteudo').textContent = 'Carregando cadastros da planilha…';
  try { await carregar(); } catch (er) {
    if (er.codigo === 'senha') return entrar(er.message);
    if (!cache) $('#conteudo').replaceChildren(h('p', { class: 'vazio' }, 'Não consegui carregar os dados da planilha: ' + er.message + ' ', h('button', { class: 'btn', onclick: () => location.reload() }, 'Tentar de novo')));
    else aviso('Sem conexão com a planilha. Mostrando a última cópia guardada: ' + er.message, 'erro');
    return;
  }
  hashAtual = location.hash; rota();
}
$('#formBusca').addEventListener('submit', (ev) => { ev.preventDefault(); const q = $('#busca').value.trim(); if (q) ir('#/busca/' + encodeURIComponent(q)); });
iniciar();
