// Esquema único dos três catálogos. O navegador monta os formulários a partir dele e o servidor valida com ele.
(function (root) {
'use strict';
const STATUS = ['Rascunho', 'Em revisão', 'Aprovado', 'Implementado'];
const PROFISSOES = ['Capitão', 'Combatente', 'Navegador', 'Atirador', 'Cozinheiro', 'Médico', 'Carpinteiro', 'Arqueólogo', 'Músico', 'Timoneiro'];
const ehMob = (e) => e.tipo === 'Mob hostil' || e.tipo === 'Chefe';

const TIPOS = {
  npcs: {
    rotulo: 'NPCs e mobs', singular: 'NPC ou mob', novo: 'Novo NPC ou mob',
    campos: [
      { k: 'nome', l: 'Nome', t: 'text', req: true, max: 60 },
      { k: 'tipo', l: 'Tipo', t: 'sel', opts: ['Cidadão', 'Comerciante', 'Dá missões', 'Treinador de profissão', 'Mob hostil', 'Chefe'] },
      { k: 'status', l: 'Situação', t: 'sel', opts: STATUS },
      { k: 'nivel', l: 'Nível', t: 'num', int: true, min: 1, max: 60, hint: 'De 1 a 60. Mobs usam o nível para vida, dano e XP.' },
      { k: 'ilha', l: 'Ilha', t: 'ilha' },
      { k: 'x', l: 'X', t: 'num', int: true, min: -30000, max: 30000, curto: true },
      { k: 'y', l: 'Y', t: 'num', int: true, min: -64, max: 400, curto: true },
      { k: 'z', l: 'Z', t: 'num', int: true, min: -30000, max: 30000, curto: true },
      { k: 'profissao', l: 'Profissão ligada', t: 'sel', opts: PROFISSOES, se: (e) => !ehMob(e) },
      { k: 'nomeInterno', l: 'Nome interno (MythicMobs)', t: 'text', max: 60, hint: 'Ex.: CapitaoPirata. Sem espaços.' },
      { k: 'skin', l: 'Skin', t: 'text', max: 60, hint: 'Nome do arquivo em plugins/LibsDisguises/Skins, sem .png.' },
      { k: 'descricao', l: 'Quem é', t: 'area', hint: 'Aparência, personalidade e papel na história.' },
      { k: 'falas', l: 'Falas', t: 'list', max: 30, f: [
        { k: 'quando', l: 'Quando', t: 'sel', opts: ['Primeiro encontro', 'Normal', 'Missão em andamento', 'Missão concluída', 'Despedida'] },
        { k: 'texto', l: 'Texto', t: 'text', max: 300 } ] },
      { k: 'vende', l: 'Vende', t: 'list', max: 60, se: (e) => e.tipo === 'Comerciante', f: [
        { k: 'item', l: 'Item', t: 'ref', ref: 'itens' },
        { k: 'preco', l: 'Preço (Berries)', t: 'num', int: true, min: 0, max: 1e9 } ] },
      { k: 'drops', l: 'Drops', t: 'list', max: 40, se: ehMob, f: [
        { k: 'item', l: 'Item', t: 'ref', ref: 'itens' },
        { k: 'chance', l: 'Chance (%)', t: 'num', min: 0, max: 100 },
        { k: 'qtd', l: 'Quantidade', t: 'num', int: true, min: 1, max: 64 } ] },
      { k: 'testadoBedrock', l: 'Testado no Bedrock', t: 'bool' },
      { k: 'notas', l: 'Notas da equipe', t: 'area' },
    ],
  },
  missoes: {
    rotulo: 'Missões', singular: 'missão', novo: 'Nova missão',
    campos: [
      { k: 'nome', l: 'Nome', t: 'text', req: true, max: 80 },
      { k: 'tipo', l: 'Tipo', t: 'sel', opts: ['Principal', 'Secundária', 'De profissão', 'De bando', 'Diária', 'Evento'] },
      { k: 'status', l: 'Situação', t: 'sel', opts: STATUS },
      { k: 'nivelMin', l: 'Nível mínimo', t: 'num', int: true, min: 1, max: 60 },
      { k: 'ilha', l: 'Ilha', t: 'ilha' },
      { k: 'profissao', l: 'Profissão exigida', t: 'sel', opts: PROFISSOES },
      { k: 'repetivel', l: 'Repetível', t: 'sel', opts: ['Não', 'Diária', 'Semanal', 'Sempre'] },
      { k: 'npcInicio', l: 'NPC que entrega', t: 'ref', ref: 'npcs' },
      { k: 'npcFim', l: 'NPC que recebe a conclusão', t: 'ref', ref: 'npcs', hint: 'Em branco = o mesmo que entrega.' },
      { k: 'resumo', l: 'Resumo para o jogador', t: 'area', hint: 'O que o jogador lê no diário da missão.' },
      { k: 'ofertaTexto', l: 'Fala ao oferecer', t: 'area' },
      { k: 'conclusaoTexto', l: 'Fala ao concluir', t: 'area' },
      { k: 'objetivos', l: 'Objetivos', t: 'list', max: 20, f: [
        { k: 'tipo', l: 'Tipo', t: 'sel', opts: ['Matar mob', 'Coletar item', 'Entregar item', 'Falar com NPC', 'Explorar região', 'Navegar até ilha', 'Outro'] },
        { k: 'alvo', l: 'Alvo', t: 'text', max: 100, dica: true },
        { k: 'qtd', l: 'Quantidade', t: 'num', int: true, min: 1, max: 100000 } ] },
      { k: 'preRequisitos', l: 'Missões exigidas antes', t: 'list', max: 20, f: [{ k: 'missao', l: 'Missão', t: 'ref', ref: 'missoes' }] },
      { k: 'xp', l: 'XP', t: 'num', int: true, min: 0, max: 1e7, curto: true },
      { k: 'berries', l: 'Berries', t: 'num', int: true, min: 0, max: 1e9, curto: true },
      { k: 'recompensaItens', l: 'Itens de recompensa', t: 'list', max: 20, f: [
        { k: 'item', l: 'Item', t: 'ref', ref: 'itens' },
        { k: 'qtd', l: 'Quantidade', t: 'num', int: true, min: 1, max: 64 } ] },
      { k: 'testadoBedrock', l: 'Testada no Bedrock', t: 'bool' },
      { k: 'notas', l: 'Notas da equipe', t: 'area' },
    ],
  },
  itens: {
    rotulo: 'Itens', singular: 'item', novo: 'Novo item',
    campos: [
      { k: 'nome', l: 'Nome', t: 'text', req: true, max: 80, hint: 'Aceita cores com &, como &6Espada &lDourada.' },
      { k: 'tipo', l: 'Tipo', t: 'sel', opts: ['Arma', 'Armadura', 'Ferramenta', 'Consumível', 'Material', 'Missão ou chave', 'Cosmético', 'Outro'] },
      { k: 'raridade', l: 'Raridade', t: 'sel', opts: ['Comum', 'Incomum', 'Raro', 'Épico', 'Lendário'] },
      { k: 'status', l: 'Situação', t: 'sel', opts: STATUS },
      { k: 'material', l: 'Item vanilla de base', t: 'text', max: 60, hint: 'ID do Minecraft, como DIAMOND_SWORD. Sem resource pack: o visual é o do item vanilla.' },
      { k: 'idInterno', l: 'ID interno', t: 'text', max: 60, hint: 'Marca gravada no item (PDC) para o plugin reconhecê-lo. Ex.: espada_dourada.' },
      { k: 'nivelMin', l: 'Nível para usar', t: 'num', int: true, min: 1, max: 60 },
      { k: 'profissao', l: 'Profissão exigida', t: 'sel', opts: PROFISSOES },
      { k: 'lore', l: 'Descrição (lore)', t: 'area', max: 1000, hint: 'Uma linha por linha do item. Aceita cores com &.' },
      { k: 'atributos', l: 'Atributos', t: 'list', max: 20, f: [
        { k: 'nome', l: 'Atributo', t: 'text', max: 40 }, { k: 'valor', l: 'Valor', t: 'text', max: 40 } ] },
      { k: 'precoCompra', l: 'Preço de compra', t: 'num', int: true, min: 0, max: 1e9, curto: true },
      { k: 'precoVenda', l: 'Preço de venda', t: 'num', int: true, min: 0, max: 1e9, curto: true },
      { k: 'receita', l: 'Receita de craft', t: 'area', max: 600 },
      { k: 'obtencao', l: 'Outras formas de obter', t: 'area', max: 600, hint: 'Lojas, drops e recompensas de missão aparecem sozinhos, vindos dos outros catálogos.' },
      { k: 'testadoBedrock', l: 'Testado no Bedrock', t: 'bool' },
      { k: 'notas', l: 'Notas da equipe', t: 'area' },
    ],
  },
};

const vazio = (v) => v === '' || v === null || v === undefined || v === false;

function limparCampos(campos, src, erros, prefixo) {
  const out = {};
  for (const c of campos) {
    let v = src ? src[c.k] : undefined;
    if (c.t === 'text' || c.t === 'area') {
      v = typeof v === 'string' ? v.trim().slice(0, c.max || (c.t === 'area' ? 4000 : 120)) : '';
      if (c.req && !v) erros.push(prefixo + c.l + ' é obrigatório.');
    } else if (c.t === 'num') {
      v = v === '' || v === null || v === undefined ? null : Number(v);
      if (v !== null && !Number.isFinite(v)) v = null;
      if (v !== null) { if (c.int) v = Math.round(v); v = Math.min(c.max ?? 1e12, Math.max(c.min ?? -1e12, v)); }
    } else if (c.t === 'sel') {
      v = c.opts.includes(v) ? v : '';
    } else if (c.t === 'ilha') {
      v = Number.isInteger(v) && v >= 1 && v <= 9999 ? v : null;
    } else if (c.t === 'ref') {
      v = typeof v === 'string' && /^[a-z0-9-]{1,80}$/.test(v) ? v : '';
    } else if (c.t === 'bool') {
      v = v === true;
    } else if (c.t === 'list') {
      v = (Array.isArray(v) ? v : []).slice(0, c.max || 50)
        .map((r) => limparCampos(c.f, r && typeof r === 'object' ? r : {}, erros, c.l + ': '))
        .filter((r) => !Object.values(r).every(vazio));
    }
    out[c.k] = v;
  }
  return out;
}

function limpar(tipo, src) {
  const erros = [];
  const data = limparCampos(TIPOS[tipo].campos, src, erros, '');
  return { data, erros };
}

const api = { STATUS, PROFISSOES, TIPOS, limpar };
if (typeof module !== 'undefined') module.exports = api; else root.Schema = api;
})(typeof self !== 'undefined' ? self : this);
