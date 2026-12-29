// Liga as páginas do Omni (no iframe) ao Python daqui e ao plugin no servidor, pelo intermediário.
'use strict';
const $ = id => document.getElementById(id);
let RELAY = '';
const status = t => $('status').textContent = t;
const espera = ms => new Promise(r => setTimeout(r, ms));
const arquivos = new Map(); // 'pedacos/0.0.png' -> blob:
window.omniArquivo = caminho => arquivos.get(String(caminho).split('?')[0]) ?? caminho;
let chave, sala, py, omni, expira = 0, encerrada = false, pagina = 'mapa', conferido = 0;

// ---------------------------------------------------------------- mensagens cifradas
const b64 = bytes => { let s = ''; for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode(...bytes.subarray(i, i + 32768)); return btoa(s); };
const deB64 = t => Uint8Array.from(atob(t.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
const texto = new TextEncoder();
async function cifrar(caixa, obj) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const c = new Uint8Array(await crypto.subtle.encrypt({name: 'AES-GCM', iv, additionalData: texto.encode(caixa)}, chave, texto.encode(JSON.stringify(obj))));
  const tudo = new Uint8Array(12 + c.length);
  tudo.set(iv); tudo.set(c, 12);
  return b64(tudo);
}
async function abrirMensagem(m) {
  const tudo = deB64(m);
  const claro = await crypto.subtle.decrypt({name: 'AES-GCM', iv: tudo.subarray(0, 12), additionalData: texto.encode('site')}, chave, tudo.subarray(12));
  return JSON.parse(new TextDecoder().decode(claro));
}
// ligação aberta com o intermediário; mensagem grande vai em pedaços "quantosFaltam|texto"
const PEDACO = 500000;
const esperando = new Map(); // id do pedido -> quem recebe a resposta
let ligacao = null;
function ligar() {
  return ligacao ??= new Promise((pronta, falhou) => {
    const ws = new WebSocket(`${RELAY.replace(/\/+$/, '')}/?sala=${sala}&eu=site`);
    let partes = '';
    ws.onopen = () => pronta(ws);
    ws.onerror = () => falhou(new Error('não alcancei o intermediário'));
    ws.onclose = () => { ligacao = null; };
    ws.onmessage = async e => {
      const barra = e.data.indexOf('|');
      if (barra < 0) return; // pong
      partes += e.data.slice(barra + 1);
      if (!e.data.startsWith('0|')) return;
      const inteira = partes;
      partes = '';
      const r = await abrirMensagem(inteira).catch(() => null);
      if (r?.t === 'vivo') aoVivo(r);
      else if (r) esperando.get(r.id)?.(r);
    };
  }).catch(e => { ligacao = null; throw e; });
}
setInterval(() => ligacao?.then(ws => ws.readyState === 1 && ws.send('ping'), () => {}), 30000);

// um pedido do Python por vez; a presença e a checagem do servidor passam por fora
let fila = Promise.resolve();
const emFila = f => (fila = fila.then(f, f));
async function plugin(t, extra = {}) {
  if (encerrada) throw new Error('a sessão acabou; peça outro link com /omni');
  const id = crypto.randomUUID();
  const ws = await ligar(), msg = await cifrar('plugin', {t, id, ...extra});
  const resposta = new Promise((ok, falha) => {
    const prazo = setTimeout(() => { esperando.delete(id); falha(new Error('o servidor não respondeu; ele está ligado e a sessão ainda vale?')); }, 30000);
    esperando.set(id, r => { clearTimeout(prazo); esperando.delete(id); ok(r); });
  });
  const total = Math.ceil(msg.length / PEDACO);
  for (let i = 0; i < total; i++) ws.send(`${total - 1 - i}|${msg.slice(i * PEDACO, (i + 1) * PEDACO)}`);
  const r = await resposta;
  if (r.expira) expira = r.expira;
  if (r.desfazer) omni?.estado_desfazer(JSON.stringify(r.desfazer)); // na primeira foto o Python ainda não carregou
  if (!r.ok) throw new Error(r.erro);
  return r;
}
const carregarFoto = (r, comRascunhos, juntar) => omni.carregar(r.zip, JSON.stringify(juntar ? r.voltou : r.rascunho), comRascunhos, !!juntar);

// ---------------------------------------------------------------- o que as páginas pedem
const resposta = (corpo, status = 200) => new Response(typeof corpo === 'string' ? corpo : JSON.stringify(corpo), {status});
let relogioRascunho = null;
function guardarRascunho() {
  clearTimeout(relogioRascunho);
  relogioRascunho = setTimeout(() => emFila(() => plugin('rascunho', {arquivos: JSON.parse(omni.rascunhos())}))
    .catch(e => status('O rascunho não foi guardado no servidor: ' + e.message)), 4000);
}
// na fila: uma foto que chega atrasada não pode passar por cima do que acabou de ser enviado
let conferindo = false;
async function buscarNovidade() {
  const r = await plugin('mudou');
  if (r.zip) carregarFoto(r, false);
}
async function conferirServidor() {
  if (conferindo || Date.now() - conferido < 10000 || encerrada) return;
  conferindo = true;
  conferido = Date.now();
  await emFila(buscarNovidade).catch(() => {});
  conferindo = false;
}
async function atender(url, opcoes) {
  const metodo = opcoes.method || 'GET', corpo = opcoes.body || '';
  const pedido = metodo === 'POST' ? JSON.parse(corpo) : {};
  if (pedido.acao === 'desfazer') {
    const r = await plugin('desfazer', {tipo: url === 'enviar' ? 'mapa' : 'historias'});
    carregarFoto(r, true, !!r.voltou); // plugin antigo não manda "voltou": já vem tudo em "rascunho"
    guardarRascunho();
    return resposta({mensagem: 'Desfeito: os arquivos voltaram e as edições estão pendentes de novo.'});
  }
  if (pedido.acao === 'atualizar') carregarFoto(await plugin('foto'), false);
  // conferir e enviar sempre contra o que está no servidor agora, para o conflito aparecer antes
  if (pedido.acao === 'ver' || pedido.acao === 'enviar') await buscarNovidade();
  const r = JSON.parse(omni.atender(metodo, url, corpo));
  if (r.npc !== undefined) {
    const novo = await plugin('npc', {nome: r.npc});
    carregarFoto(novo, false);
    return resposta({id: novo.npc});
  }
  if (r.aplicar) {
    try {
      omni.confirmar(JSON.stringify((await plugin('aplicar', r.aplicar)).arquivos));
    } catch (e) {
      omni.reverter();
      // pode ter sido outra pessoa enviando, ou o servidor gravou e a resposta se perdeu: relê tudo
      await plugin('foto').then(r => carregarFoto(r, false)).catch(() => {});
      return resposta({erro: e.message});
    }
    guardarRascunho();
  } else if ((url === 'estado' && metodo === 'POST') || pedido.acao === 'salvar') {
    guardarRascunho();
  }
  return resposta(r.resposta, r.status);
}
window.omniFetch = (url, opcoes = {}) => emFila(() => atender(url, opcoes).catch(e => resposta({erro: e.message})));
window.omniSkin = nome => omni.skin(nome);
// cota de pontos do item enquanto se edita; plugin antigo não conhece o pedido e a linha fica vazia
window.omniCota = (nome, item) => plugin('cota', {nome, item: JSON.stringify(item)})
  .catch(e => e.message === 'pedido desconhecido' ? {} : {erro: e.message});
window.omniAbrir = (qual = pagina) => {
  pagina = qual;
  // as páginas são as do computador: aqui só se troca o que depende de haver um servidor local
  const ajustada = omni.pagina(qual)
    .replace("location.protocol.startsWith('http')", 'true')
    .replaceAll('location.reload()', 'parent.omniAbrir()')
    .replace("location.href='historias.html'", "parent.omniAbrir('historias')")
    .replace("location.href='/'", "parent.omniAbrir('mapa')")
    .replace("'skins/' + f.skin + '?' + versaoSkin", 'parent.omniSkin(f.skin)');
  const ponte = `<script>
    const nativo = window.fetch.bind(window);
    window.fetch = (u, o) => ['estado', 'enviar', 'historias'].includes(u) ? parent.omniFetch(u, o) : nativo(parent.omniArquivo(u), o);
    const src = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'src');
    Object.defineProperty(HTMLImageElement.prototype, 'src', {...src, set(v) { src.set.call(this, parent.omniArquivo(v)); }});
  <\/script>`;
  $('tela').onload = () => { ouvirPagina(paginaDentro()); paginaDentro().eval(TRAVAR[qual]); };
  $('tela').srcdoc = ajustada.replace(/<head>|<meta charset[^>]*>/i, achado => achado + ponte);
};

// ---------------------------------------------------------------- os outros ADMs
const CORES = ['#f2c14e', '#5ad1a0', '#ff7aa8', '#7ab8ff', '#c79bff'];
const cor = nome => CORES[[...nome].reduce((s, c) => s + c.charCodeAt(0), 0) % CORES.length];
let outros = [], travas = {}, versao = 0, avisando = false, minhaChave = '', temAoVivo = false;
const vivos = new Map(); // dono -> o último cursor e digitação que chegou

// roda dentro da página, porque as variáveis dela são "let"
// sel: o que está aberto; meus: o que já tem mudança minha; quer: o que peço para travar
const ESPIAR = {
  mapa: `(() => {
    const tela = document.querySelector('#abas [aria-pressed=true]')?.textContent || 'Mapa';
    const aqui = {tela, marcas: []};
    let sel = '', nome = '';
    if (tela === 'Mobs') { if (mobAberto) sel = 'mob:' + mobAberto, nome = 'mob ' + mobAberto; }
    else if (tela === 'Itens') { if (itemAberto) sel = 'item:' + itemAberto, nome = 'item ' + itemAberto; }
    else {
      const s = marcado && spawners.find(x => x.nome === (marcado.nome || marcado));
      if (s) aqui.marcas.push({x: s.x, z: s.z, t: s.nome, ativo: true}), sel = 'spawner:' + s.nome, nome = 'spawner ' + s.nome;
      else if (ilhaSel) aqui.marcas.push({x: ilhaSel.x, z: ilhaSel.z, t: ilhaSel.id, ativo: true}), sel = 'ilha:' + ilhaSel.id, nome = 'ilha ' + ilhaSel.id;
    }
    for (const [n, e] of Object.entries(edits)) if (e) aqui.marcas.push({x: e.x, z: e.z, t: n});
    for (const id of Object.keys(fichas)) { const i = D.ilhas.find(y => y.id === id); if (i && Object.keys(fichas[id]).length) aqui.marcas.push({x: i.x, z: i.z, t: id}); }
    aqui.marcas = aqui.marcas.filter((m, i, l) => l.findIndex(o => o.t === m.t) === i).slice(0, 200);
    const meus = [...Object.keys(edits).map(n => 'spawner:' + n), ...Object.keys(fichas).map(n => 'ilha:' + n),
      ...Object.keys(mobFichas).map(n => 'mob:' + n), ...Object.keys(itemFichas).map(n => 'item:' + n)];
    aqui.pendentes = meus.length;
    // spawner novo não trava: duas pessoas podem estar criando um "novo_1" cada uma
    const trava = k => k && !(k.startsWith('spawner:') && !originais.has(k.slice(8)));
    aqui.mexendo = nome;
    aqui.sel = sel;
    aqui.meus = meus;
    aqui.quer = [sel, ...meus].filter(trava).slice(0, 200);
    return aqui;
  })()`,
  historias: `(() => {
    const meus = S ? Object.keys(S.rascunho).flatMap(a => Object.keys(S.rascunho[a]).map(i => a + ':' + i)) : [];
    const id = sel && aba !== 'tags' ? aba + ':' + sel : '';
    return {tela: {npcs: 'NPCs', missoes: 'Missões', equipamentos: 'Itens', lojas: 'Lojas', tags: 'Tags'}[aba] || aba, sel: id, meus, pendentes: meus.length,
      mexendo: id ? String(aba === 'npcs' ? nomeNpc(sel) : aba === 'missoes' ? nomeMissao(sel) : sel) : '', marcas: [], quer: [id, ...meus].filter(Boolean).slice(0, 200)};
  })()`,
};
// tudo que muda passa por estas funções da página: o que está travado não muda, nem arrastando
const TRAVAR = {
  mapa: `{ const a = mudar, b = mudarIlha, c = mudarMob;
    mudar = (n, s) => parent.omniTravado('spawner:' + n) || a(n, s);
    mudarIlha = (i, k, v) => parent.omniTravado('ilha:' + i.id) || b(i, k, v);
    mudarMob = (i, k, v) => parent.omniTravado('mob:' + i) || c(i, k, v); }`,
  historias: `{ const a = mudar; mudar = (s, i, d) => parent.omniTravado(s + ':' + i) || a(s, i, d); }`,
};
const paginaDentro = () => $('tela').contentWindow;
function espiar() {
  try { return paginaDentro().eval(ESPIAR[pagina]); } catch (e) { return {tela: pagina, marcas: []}; } // página ainda abrindo
}
let meus = new Set();
window.omniTravado = k => !!travas[k] && !meus.has(k);
window.omniUsado = nome => outros.some(o => o.marcas.some(m => m.t === nome));

// ---- meu cursor e o que estou digitando
let meuCursor = null, digito = null, enviado = '';
function caminho(el) { // endereço do elemento, igual na tela dos outros
  const partes = [];
  while (el && !el.id && el.parentElement) {
    partes.unshift(`${el.tagName.toLowerCase()}:nth-child(${[...el.parentElement.children].indexOf(el) + 1})`);
    el = el.parentElement;
  }
  return [el?.id ? '#' + CSS.escape(el.id) : 'html', ...partes].join('>');
}
function ouvirPagina(w) {
  w.addEventListener('pointermove', e => {
    if (e.target.id === 'c') {
      const [x, z] = w.eval('mundo')(e);
      meuCursor = {x: Math.round(x * 10) / 10, z: Math.round(z * 10) / 10};
    } else {
      const r = e.target.getBoundingClientRect();
      meuCursor = {el: caminho(e.target), fx: +((e.clientX - r.left) / (r.width || 1)).toFixed(3), fy: +((e.clientY - r.top) / (r.height || 1)).toFixed(3)};
    }
  }, true);
  w.addEventListener('input', e => {
    const c = e.target;
    if (!/^(INPUT|TEXTAREA)$/.test(c.tagName) || c.type === 'file' || c.type === 'password') return;
    digito = {campo: caminho(c), texto: String(c.value).slice(-200)};
  }, true);
  w.addEventListener('focusout', () => { digito = null; }, true);
}
setInterval(async () => {
  if (!temAoVivo || !outros.length || encerrada || document.hidden) return;
  // trocar de tela não dispara focusout: só vale o texto do campo que ainda está em foco
  try { const f = paginaDentro().document.activeElement; if (digito && caminho(f) !== digito.campo) digito = null; } catch (e) {}
  const aqui = espiar(), msg = {t: 'vivo', tela: aqui.tela, sel: aqui.sel || '', c: meuCursor, d: digito};
  const texto = JSON.stringify(msg);
  if (texto === enviado) return;
  enviado = texto;
  try { (await ligar()).send('0|' + await cifrar('plugin', msg)); } catch (e) {}
}, 80);
function aoVivo(r) {
  vivos.set(r.dono, {...r, chegou: Date.now()});
  desenhar();
}

function mostrarOutros() {
  $('outros').replaceChildren(...outros.map(o => {
    const s = document.createElement('span');
    const d = vivos.get(o.dono)?.d;
    s.textContent = `${o.dono}${o.ausente ? ' (ausente)' : ''}: ${o.tela}${o.mexendo ? ', ' + o.mexendo : ''}${d ? `, digitando "${d.texto.slice(-30)}"` : ''}${o.pendentes ? ` (${o.pendentes} por enviar)` : ''}`;
    s.style.color = cor(o.dono);
    return s;
  }));
}

// ---- o que aparece por cima da página
const desenhos = new Map(); // chave -> elemento, reaproveitado para o cursor deslizar
function desenhar() {
  const usados = new Set();
  const por = (chave, classe, x, y, dono, texto) => {
    let d = desenhos.get(chave);
    if (!d) desenhos.set(chave, d = $('marcas').appendChild(document.createElement('div')));
    d.className = classe;
    d.style.left = x + 'px';
    d.style.top = y + 'px';
    d.style.setProperty('--cor', cor(dono));
    if (d.textContent !== texto) d.textContent = texto;
    usados.add(chave);
    return d;
  };
  try {
    const tela = $('tela'), w = paginaDentro(), doc = w.document, base = tela.getBoundingClientRect(), aqui = espiar();
    const vista = pagina === 'mapa' ? w.eval(`(() => { const b = document.querySelector('#c').getBoundingClientRect(); return b.width ? [b.left, b.top, b.width, b.height, ox, oz, zoom] : null; })()`) : null;
    const noMapa = (mx, mz) => {
      if (!vista) return null;
      const [left, top, lw, lh, ox, oz, zoom] = vista, x = (mx - ox) * zoom, y = (mz - oz) * zoom;
      return x < 0 || y < 0 || x > lw || y > lh ? null : [base.left + left + x, base.top + top + y];
    };
    const caixa = el => { const r = el && doc.querySelector(el)?.getBoundingClientRect(); return r?.width ? r : null; };
    for (const o of outros) {
      for (const m of o.marcas) {
        const p = noMapa(m.x, m.z);
        if (p) por(o.dono + m.t, m.ativo ? 'marca ativa' : 'marca', ...p, o.dono, `${o.dono}: ${m.t}`);
      }
      const v = vivos.get(o.dono);
      if (!v || o.ausente || v.tela !== aqui.tela || Date.now() - v.chegou > 30000) continue;
      let p = null;
      if (v.c?.el) {
        const r = caixa(v.c.el);
        if (r) p = [base.left + r.left + v.c.fx * r.width, base.top + r.top + v.c.fy * r.height];
      } else if (v.c) p = noMapa(v.c.x, v.c.z);
      if (p) por(o.dono + '/cursor', 'cursor', ...p, o.dono, o.dono + (v.d ? ': ' + v.d.texto.slice(-60) : ''));
      // os dois com a mesma coisa aberta: o texto aparece no próprio campo
      const r = v.d && v.sel && v.sel === aqui.sel && caixa(v.d.campo);
      if (r) Object.assign(por(o.dono + '/campo', 'campo', base.left + r.left, base.top + r.top, o.dono, v.d.texto).style, {width: r.width + 'px', height: r.height + 'px'});
    }
    // trava
    meus = new Set(aqui.meus || []);
    const dono = aqui.sel && omniTravado(aqui.sel) ? travas[aqui.sel] : '';
    doc.querySelectorAll('#edicao, #mobFicha, #itemFicha, #editor').forEach(el => { el.inert = !!dono; el.style.opacity = dono ? 0.6 : ''; });
    const aviso = dono ? `${dono} está mexendo nisto: por enquanto só dá para olhar.` : '';
    if (aviso) status(aviso);
    else if ($('status').textContent.endsWith('só dá para olhar.')) status('');
    if ((aqui.sel || '') !== minhaChave) { minhaChave = aqui.sel || ''; presenca(); } // avisa já quem pegou
  } catch (e) {} // página ainda abrindo
  for (const [chave, d] of desenhos) if (!usados.has(chave)) { d.remove(); desenhos.delete(chave); }
}
setInterval(() => omni && !encerrada && desenhar(), 100);

async function presenca() {
  if (!omni || encerrada || avisando) return;
  avisando = true;
  try {
    const r = await plugin('presenca', {aqui: {...espiar(), ausente: document.hidden}});
    despedida = await cifrar('plugin', {t: 'fui', id: crypto.randomUUID()}); // pronta: ao fechar não há tempo de cifrar
    outros = r.outros;
    travas = r.travas || {};
    temAoVivo = !!r.travas;
    enviado = ''; // quem acabou de chegar recebe o cursor parado
    mostrarOutros();
    if (r.versao !== versao) { versao = r.versao; conferido = 0; } // alguém gravou: a próxima checagem busca já
  } catch (e) {}
  avisando = false;
}
// o relógio roda num Worker: o navegador atrasa muito os relógios da própria aba quando ela fica escondida,
// e sem sinal o que a pessoa está mexendo destravaria
new Worker(URL.createObjectURL(new Blob(['setInterval(() => postMessage(0), 2000)'], {type: 'text/javascript'}))).onmessage = () => {
  if (!omni || encerrada) return;
  if (!document.hidden) conferirServidor();
  presenca();
};
document.addEventListener('visibilitychange', () => presenca()); // o "ausente" aparece e some na hora
let despedida = '';
addEventListener('pagehide', () => {
  if (despedida && !encerrada) ligacao?.then(ws => ws.readyState === 1 && ws.send('0|' + despedida));
});

// ---------------------------------------------------------------- sessão
function acabar(motivo) {
  encerrada = true;
  status(motivo);
  $('tempo').textContent = '';
  $('renovar').hidden = $('sair').hidden = true;
  $('tela').removeAttribute('srcdoc');
  sessionStorage.removeItem('omni:link');
}
setInterval(() => {
  if (!expira || encerrada) return;
  const s = Math.round((expira - Date.now()) / 1000);
  if (s <= 0) return acabar('A sessão acabou. Peça outro link com /omni no jogo.');
  $('tempo').textContent = 'Sessão: ' + Math.ceil(s / 60) + ' min';
  const aviso = 'A sessão está acabando: renove para não perder o acesso.';
  if (s <= 300) status(aviso);
  else if ($('status').textContent === aviso) status('');
}, 1000);
$('renovar').onclick = () => emFila(() => plugin('renovar')).catch(e => status(e.message));
// o rascunho ainda esperando os 4 s vai antes de encerrar
const guardarJa = async () => { clearTimeout(relogioRascunho); await plugin('rascunho', {arquivos: JSON.parse(omni.rascunhos())}); };
$('sair').onclick = () => emFila(() => guardarJa().then(() => plugin('sair'))).then(() => acabar('Sessão encerrada.'), e => status(e.message));

addEventListener('hashchange', () => location.reload()); // link novo na mesma aba

// o pacote (código, imagens e modelos) é cifrado; o plugin entrega a chave dentro da sessão
async function abrirPacote(chaveDoPacote) {
  const tudo = new Uint8Array(await (await fetch('pacote.bin', {cache: 'no-cache'})).arrayBuffer());
  const k = await crypto.subtle.importKey('raw', deB64(chaveDoPacote), 'AES-GCM', false, ['decrypt']);
  const zip = await crypto.subtle.decrypt({name: 'AES-GCM', iv: tudo.subarray(0, 12)}, k, tudo.subarray(12));
  py.unpackArchive(zip, 'zip', {extractDir: '/omni'});
  // imagens e modelos viram endereços que só existem nesta aba
  const guardar = caminho => {
    for (const nome of py.FS.readdir('/omni/' + caminho).filter(n => n !== '.' && n !== '..')) {
      const filho = caminho + '/' + nome;
      if (py.FS.isDir(py.FS.stat('/omni/' + filho).mode)) guardar(filho);
      else arquivos.set(filho.slice('assets/'.length), URL.createObjectURL(new Blob([py.FS.readFile('/omni/' + filho)], {type: nome.endsWith('.png') ? 'image/png' : 'application/json'})));
    }
  };
  guardar('assets');
}

(async () => {
  const link = new URLSearchParams(location.hash.slice(1) || sessionStorage.getItem('omni:link') || '');
  const s = link.get('s'), r = link.get('r') || '';
  if (!s) return status('Abra pelo link que o /omni manda no jogo.');
  if (r.startsWith('wss://') || r.startsWith('ws://localhost')) RELAY = r;
  if (!RELAY) return status('Link sem o endereço do intermediário: confira o config.yml do plugin.');
  sessionStorage.setItem('omni:link', link);
  history.replaceState(null, '', location.pathname); // o link não fica no histórico
  const bruta = deB64(s);
  chave = await crypto.subtle.importKey('raw', bruta, 'AES-GCM', false, ['encrypt', 'decrypt']);
  sala = [...new Uint8Array(await crypto.subtle.digest('SHA-256', bruta))].map(b => b.toString(16).padStart(2, '0')).join('').slice(0, 32);

  status('Preparando (a primeira vez demora mais)...');
  py = await loadPyodide();
  await py.loadPackage(['numpy', 'pillow', 'pyyaml', 'sqlite3']);
  status('Lendo o servidor...');
  const primeira = await plugin('foto');
  status('Baixando o mapa...');
  await abrirPacote(primeira.pacote);
  py.runPython("import sys; sys.path.insert(0, '/omni/repo/mapa-ilhas/ferramentas')");
  omni = py.pyimport('omni_web');
  omni.iniciar(py.FS.readFile('/omni/assets/base.json', {encoding: 'utf8'}));
  omni.estado_desfazer(JSON.stringify(primeira.desfazer));
  carregarFoto(primeira, true);
  $('renovar').hidden = $('sair').hidden = false;
  status('');
  omniAbrir('mapa');
})().catch(e => status('Não abriu: ' + e.message));
