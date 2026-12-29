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
      if (r) esperando.get(r.id)?.(r);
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
const carregarFoto = (r, comRascunhos) => omni.carregar(r.zip, JSON.stringify(r.rascunho), comRascunhos);

// ---------------------------------------------------------------- o que as páginas pedem
const resposta = (corpo, status = 200) => new Response(typeof corpo === 'string' ? corpo : JSON.stringify(corpo), {status});
let relogioRascunho = null;
function guardarRascunho() {
  clearTimeout(relogioRascunho);
  relogioRascunho = setTimeout(() => emFila(() => plugin('rascunho', {arquivos: JSON.parse(omni.rascunhos())}))
    .catch(e => status('O rascunho não foi guardado no servidor: ' + e.message)), 4000);
}
// fora da fila: conferir o servidor não pode segurar um clique
let conferindo = false;
async function conferirServidor() {
  if (conferindo || Date.now() - conferido < 10000 || encerrada) return;
  conferindo = true;
  conferido = Date.now();
  try {
    const r = await plugin('mudou');
    if (r.zip) emFila(() => carregarFoto(r, false));
  } catch (e) {}
  conferindo = false;
}
async function atender(url, opcoes) {
  const metodo = opcoes.method || 'GET', corpo = opcoes.body || '';
  const pedido = metodo === 'POST' ? JSON.parse(corpo) : {};
  if (pedido.acao === 'desfazer') {
    carregarFoto(await plugin('desfazer', {tipo: url === 'enviar' ? 'mapa' : 'historias'}), true);
    return resposta({mensagem: 'Desfeito: os arquivos voltaram e as edições estão pendentes de novo.'});
  }
  if (pedido.acao === 'atualizar') carregarFoto(await plugin('foto'), false);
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
  $('tela').srcdoc = ajustada.replace(/<head>|<meta charset[^>]*>/i, achado => achado + ponte);
};

// ---------------------------------------------------------------- os outros ADMs
const CORES = ['#f2c14e', '#5ad1a0', '#ff7aa8', '#7ab8ff', '#c79bff'];
let outros = [], versao = 0, avisando = false;
// lê o que a página está mostrando; roda dentro dela porque as variáveis são "let"
const ESPIAR = {
  mapa: `(() => {
    const aqui = {tela: document.querySelector('#abas [aria-pressed=true]')?.textContent || 'Mapa', marcas: []};
    const s = marcado && spawners.find(x => x.nome === (marcado.nome || marcado));
    if (s) aqui.marcas.push({x: s.x, z: s.z, t: s.nome, ativo: true}), aqui.mexendo = 'spawner ' + s.nome;
    if (ilhaSel) aqui.marcas.push({x: ilhaSel.x, z: ilhaSel.z, t: ilhaSel.id, ativo: true}), aqui.mexendo = 'ilha ' + ilhaSel.id;
    for (const [nome, e] of Object.entries(edits)) if (e) aqui.marcas.push({x: e.x, z: e.z, t: nome});
    for (const id of Object.keys(fichas)) { const i = D.ilhas.find(y => y.id === id); if (i && Object.keys(fichas[id]).length) aqui.marcas.push({x: i.x, z: i.z, t: id}); }
    aqui.pendentes = Object.values(edits).length + Object.values(fichas).concat(Object.values(mobFichas)).filter(f => Object.keys(f).length).length;
    aqui.marcas = aqui.marcas.filter((m, i, l) => l.findIndex(o => o.t === m.t) === i).slice(0, 200); // o selecionado vem primeiro
    return aqui;
  })()`,
  historias: `(() => ({tela: {npcs: 'NPCs', missoes: 'Missões', tags: 'Tags'}[aba] || aba, mexendo: sel ? String(aba === 'npcs' ? nomeNpc(sel) : nomeMissao(sel)) : '', marcas: [],
    pendentes: S ? Object.keys(S.rascunho.npcs).length + Object.keys(S.rascunho.missoes).length : 0}))()`,
};
function espiar() {
  try { return $('tela').contentWindow.eval(ESPIAR[pagina]); } catch (e) { return {tela: pagina, marcas: []}; } // página ainda abrindo
}
function mostrarOutros() {
  $('outros').replaceChildren(...outros.map((o, i) => {
    const s = document.createElement('span');
    s.textContent = `${o.dono}: ${o.tela}${o.mexendo ? ', ' + o.mexendo : ''}${o.pendentes ? ` (${o.pendentes} por enviar)` : ''}`;
    s.style.color = CORES[i % CORES.length];
    return s;
  }));
}
// as marcas dos outros acompanham o arrastar e o zoom do seu mapa
function desenharMarcas() {
  const tela = $('tela'), camada = $('marcas');
  let vista = null;
  if (pagina === 'mapa' && outros.length) try {
    vista = tela.contentWindow.eval(`(() => { const b = document.querySelector('canvas').getBoundingClientRect(); return b.width ? [b.left, b.top, b.width, b.height, ox, oz, zoom] : null; })()`);
  } catch (e) {}
  const novas = [];
  if (vista) {
    const [left, top, w, h, ox, oz, zoom] = vista, base = tela.getBoundingClientRect();
    outros.forEach((o, i) => o.marcas.forEach(m => {
      const x = (m.x - ox) * zoom, y = (m.z - oz) * zoom;
      if (x < 0 || y < 0 || x > w || y > h) return;
      const d = document.createElement('div');
      d.className = m.ativo ? 'marca ativa' : 'marca';
      d.style.cssText = `left:${base.left + left + x}px;top:${base.top + top + y}px;--cor:${CORES[i % CORES.length]}`;
      d.textContent = `${o.dono}: ${m.t}`;
      novas.push(d);
    }));
  }
  camada.replaceChildren(...novas);
}
setInterval(desenharMarcas, 100);
setInterval(async () => {
  if (!omni || encerrada || document.hidden) return;
  conferirServidor();
  if (avisando) return;
  avisando = true;
  try {
    const r = await plugin('presenca', {aqui: espiar()});
    outros = r.outros;
    mostrarOutros();
    if (r.versao !== versao) { versao = r.versao; conferido = 0; } // alguém gravou: a próxima checagem busca já
  } catch (e) {}
  avisando = false;
}, 2000);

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
$('sair').onclick = () => emFila(() => plugin('sair')).then(() => acabar('Sessão encerrada.'), e => status(e.message));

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
