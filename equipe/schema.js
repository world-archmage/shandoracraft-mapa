// Esquema único dos três catálogos. O navegador monta os formulários a partir dele e o servidor valida com ele.
(function (root) {
'use strict';
const STATUS = ['Rascunho', 'Em revisão', 'Aprovado', 'Implementado'];
const PROFISSOES = ['Capitão', 'Combatente', 'Navegador', 'Atirador', 'Cozinheiro', 'Médico', 'Carpinteiro', 'Arqueólogo', 'Músico', 'Timoneiro'];
const ehMob = (e) => e.tipo === 'Mob hostil' || e.tipo === 'Chefe';

// Campos só dos mobs. Os nomes seguem o mobs.yml do ShandoraMobs (em camelCase) para o conversor futuro ficar direto; as listas de nomes válidos vêm do catalogo-mm.js.
const CAT = root.CATALOGO_MM || {};
const ehEsfera = (e) => /^(SLIME|MAGMA_CUBE)$/.test(String(e.entidade || '').toUpperCase());
const aMao = (e) => ehMob(e) && e.foraTabela === true;
const CAMPOS_MOB = [
  { k: 'tamanhoMin', g: 'Corpo', l: 'Tamanho mínimo', t: 'num', int: true, min: 1, max: 127, curto: true, se: (e) => ehMob(e) && ehEsfera(e), hint: 'Só slime e magma cube: o tamanho vai de acordo com o nível sorteado (precisa de faixa de nível).' },
  { k: 'tamanhoMax', g: 'Corpo', l: 'Tamanho máximo', t: 'num', int: true, min: 1, max: 127, curto: true, se: (e) => ehMob(e) && ehEsfera(e) },
  { k: 'armadura', g: 'Corpo', l: 'Armadura', t: 'num', min: 0, max: 100, curto: true, se: ehMob },
  { k: 'equipamento', g: 'Corpo', l: 'Equipamento', t: 'list', max: 6, se: ehMob, f: [
    { k: 'item', l: 'Item', t: 'material' },
    { k: 'posicao', l: 'Posição', t: 'sel', opts: (CAT.slots || ['HAND', 'OFFHAND', 'HEAD', 'CHEST', 'LEGS', 'FEET']) } ] },
  { k: 'parado', g: 'Comportamento', l: 'Parado', t: 'bool', curto: true, se: ehMob, hint: 'Não anda (velocidade 0).' },
  { k: 'semSol', g: 'Comportamento', l: 'Não queima ao sol', t: 'bool', curto: true, se: ehMob },
  { k: 'velocidade', g: 'Comportamento', l: 'Velocidade', t: 'num', min: 0, max: 2, curto: true, se: ehMob, hint: '0 a 2 (o vanilla é uns 0,25).' },
  { k: 'alcance', g: 'Comportamento', l: 'Alcance de perseguição', t: 'num', min: 1, max: 128, curto: true, se: ehMob, hint: 'Em blocos.' },
  { k: 'ia', g: 'Comportamento', l: 'IA pronta', t: 'sel', opts: ['guarda'], se: ehMob, hint: 'Guarda: persegue quem entra no alcance e volta ao ponto de nascimento. Não combina com objetivos/alvos à mão nem com "parado".' },
  { k: 'objetivosIa', g: 'Comportamento', l: 'Objetivos de IA (à mão)', t: 'list', max: 20, se: ehMob, f: [{ k: 'linha', l: 'Objetivo', t: 'text', max: 200, sug: 'dl-ia-objetivos' }] },
  { k: 'alvosIa', g: 'Comportamento', l: 'Alvos de IA (à mão)', t: 'list', max: 10, se: ehMob, f: [{ k: 'linha', l: 'Alvo', t: 'text', max: 100, sug: 'dl-ia-alvos' }] },
  { k: 'evitar', g: 'Comportamento', l: 'Por onde não anda', t: 'list', max: 10, se: ehMob, f: [
    { k: 'tipo', l: 'Tipo de terreno', t: 'text', max: 40, maiusc: true, re: /^[A-Z_]+$/, sug: 'dl-evitar' },
    { k: 'valor', l: 'Valor', t: 'num', min: -1, max: 1 } ] },
  { k: 'foraTabela', g: 'Combate', l: 'Vida e dano à mão', t: 'bool', se: ehMob, redesenha: true, hint: 'Marcado: fora da tabela do ShandoraRPG (chefe com valores próprios). Desmarcado: vida, dano e XP saem do nível.' },
  { k: 'vida', g: 'Combate', l: 'Vida', t: 'num', min: 0.5, max: 1e6, curto: true, se: aMao },
  { k: 'dano', g: 'Combate', l: 'Dano', t: 'num', min: 0, max: 1e6, curto: true, se: aMao },
  { k: 'modificadoresDano', g: 'Combate', l: 'Modificadores de dano', t: 'list', max: 20, se: ehMob, f: [
    { k: 'causa', l: 'Causa', t: 'text', max: 40, maiusc: true, re: /^[A-Z_]+$/, sug: 'dl-causas' },
    { k: 'multiplicador', l: 'Multiplicador', t: 'num', min: 0, max: 100 } ] },
  { k: 'habilidades', g: 'Combate', l: 'Habilidades (Skills)', t: 'list', max: 30, se: ehMob, f: [{ k: 'linha', l: 'Linha do MythicMobs', t: 'text', max: 300 }] },
  { k: 'faccao', g: 'Combate', l: 'Facção', t: 'text', max: 40, se: ehMob },
  { k: 'montaria', g: 'Combate', l: 'Montaria', t: 'text', max: 60, se: ehMob, hint: 'Nome interno de outro mob.' },
  { k: 'escondido', g: 'Combate', l: 'Escondido', t: 'bool', se: ehMob, hint: 'Hidden do MythicMobs: invisível a quem não está no mesmo grupo de visibilidade.' },
  { k: 'mensagensMorte', g: 'Combate', l: 'Mensagens de morte', t: 'list', max: 10, se: ehMob, f: [{ k: 'texto', l: 'Texto', t: 'text', max: 300 }] },
  { k: 'barraChefeAtiva', g: 'Apresentação', l: 'Barra de chefe', t: 'bool', curto: true, se: ehMob },
  { k: 'barraChefeTitulo', g: 'Apresentação', l: 'Título da barra', t: 'text', max: 100, cores: true, se: ehMob },
  { k: 'barraChefeCor', g: 'Apresentação', l: 'Cor da barra', t: 'sel', opts: ['PINK', 'BLUE', 'RED', 'GREEN', 'YELLOW', 'PURPLE', 'WHITE'], curto: true, se: ehMob },
  { k: 'barraChefeEstilo', g: 'Apresentação', l: 'Estilo da barra', t: 'sel', opts: ['SOLID', 'SEGMENTED_6', 'SEGMENTED_10', 'SEGMENTED_12', 'SEGMENTED_20'], curto: true, se: ehMob },
  { k: 'barraChefeAlcance', g: 'Apresentação', l: 'Alcance da barra', t: 'num', min: 1, max: 256, curto: true, se: ehMob, hint: 'Em blocos.' },
  { k: 'barraVidaAtiva', g: 'Apresentação', l: 'Barra de vida', t: 'bool', curto: true, se: ehMob },
  { k: 'barraVidaDeslocamento', g: 'Apresentação', l: 'Altura da barra de vida', t: 'num', min: -10, max: 10, curto: true, se: ehMob },
  { k: 'placaNomeAtiva', g: 'Apresentação', l: 'Placa de nome', t: 'bool', curto: true, se: ehMob },
  { k: 'placaNomeDeslocamento', g: 'Apresentação', l: 'Altura da placa', t: 'num', min: -10, max: 10, curto: true, se: ehMob },
  { k: 'placaNomeEscala', g: 'Apresentação', l: 'Escala da placa', t: 'num', min: 0.1, max: 10, curto: true, se: ehMob },
  { k: 'moduloAmeaca', g: 'Apresentação', l: 'Tabela de ameaça', t: 'bool', curto: true, se: ehMob, hint: 'Module ThreatTable.' },
  { k: 'moduloImunidade', g: 'Apresentação', l: 'Tabela de imunidade', t: 'bool', curto: true, se: ehMob, hint: 'Module ImmunityTable.' },
  { k: 'opcoes', g: 'Avançado (MythicMobs)', l: 'Opções (Options)', t: 'list', max: 40, se: ehMob, f: [
    { k: 'opcao', l: 'Opção', t: 'text', max: 40, sug: 'dl-opcoes' },
    { k: 'valor', l: 'Valor', t: 'text', max: 60 } ], hint: 'Nome oficial do MythicMobs (Glowing, KnockbackResistance, Size...). AlwaysShowName e PreventOtherDrops já ficam ligados sozinhos; parado, velocidade, alcance e "não queima" têm campo próprio.' },
  { k: 'variaveis', g: 'Avançado (MythicMobs)', l: 'Variáveis', t: 'list', max: 20, se: ehMob, f: [
    { k: 'nome', l: 'Nome', t: 'text', max: 40 }, { k: 'valor', l: 'Valor', t: 'text', max: 100 } ] },
  { k: 'spawners', g: 'Spawners', l: 'Spawners deste mob', t: 'list', max: 40, larga: true, se: ehMob, f: [
    { k: 'nome', l: 'Nome', t: 'text', max: 40 },
    { k: 'mundo', l: 'Mundo', t: 'text', max: 60 },
    { k: 'x', l: 'X', t: 'num', int: true, min: -30000, max: 30000 }, { k: 'y', l: 'Y', t: 'num', int: true, min: -64, max: 400 }, { k: 'z', l: 'Z', t: 'num', int: true, min: -30000, max: 30000 },
    { k: 'yaw', l: 'Yaw', t: 'num', min: -360, max: 360 }, { k: 'pitch', l: 'Pitch', t: 'num', min: -90, max: 90 },
    { k: 'grupo', l: 'Grupo', t: 'text', max: 40 },
    { k: 'maxmobs', l: 'Máx. de mobs', t: 'num', int: true, min: 1, max: 100 },
    { k: 'mobsperspawn', l: 'Mobs por vez', t: 'num', int: true, min: 1, max: 100 },
    { k: 'warmup', l: 'Renasce em (s)', t: 'num', min: 0, max: 86400 },
    { k: 'cooldown', l: 'Intervalo (s)', t: 'num', min: 0, max: 86400 },
    { k: 'radius', l: 'Raio', t: 'num', min: 0, max: 128 }, { k: 'radiusy', l: 'Raio Y', t: 'num', min: 0, max: 128 },
    { k: 'activationrange', l: 'Ativa a (blocos)', t: 'num', min: 0, max: 512 },
    { k: 'leashrange', l: 'Prende a (blocos)', t: 'num', min: 0, max: 512 },
    { k: 'chance', l: 'Chance (0 a 1)', t: 'num', min: 0, max: 1 },
    { k: 'outras', l: 'Outras opções (opcao=valor; ...)', t: 'text', max: 300 },
    { k: 'condicoes', l: 'Condições do MythicMobs (separe por ;)', t: 'text', max: 300 } ],
    hint: 'Uma linha por spawner. Vazio = padrão do MythicMobs. O nível não se põe aqui: vem do mob. Veja os nomes em catalogo-mm.js (spawner).' },
];

const TIPOS = {
  npcs: {
    rotulo: 'NPCs e mobs', singular: 'NPC ou mob', novo: 'Novo NPC ou mob',
    campos: [
      { k: 'nome', g: 'Identificação', l: 'Nome', t: 'text', req: true, max: 60, cores: true, hint: 'Como aparece em cima da cabeça. Use a barra para colorir.' },
      { k: 'tipo', g: 'Identificação', l: 'Tipo', t: 'sel', opts: ['Cidadão', 'Comerciante', 'Dá missões', 'Treinador de profissão', 'Mob hostil', 'Chefe'] },
      { k: 'status', g: 'Identificação', l: 'Situação', t: 'sel', opts: STATUS },
      { k: 'pasta', g: 'Identificação', l: 'Pasta', t: 'text', max: 40, sug: 'dl-pastas', hint: 'Só organiza a lista do painel. Em branco = sem pasta.' },
      { k: 'nivel', g: 'Identificação', l: 'Nível (ou o mínimo)', t: 'num', int: true, min: 1, max: 60, curto: true, hint: 'De 1 a 60. Vida, dano e XP dos mobs saem do nível.' },
      { k: 'nivelMax', g: 'Identificação', l: 'Nível máximo', t: 'num', int: true, min: 1, max: 60, curto: true, hint: 'Só se o nível for sorteado numa faixa.' },
      { k: 'ilha', g: 'Localização', l: 'Ilha', t: 'ilha' },
      { k: 'x', g: 'Localização', l: 'X', t: 'num', int: true, min: -30000, max: 30000, curto: true },
      { k: 'y', g: 'Localização', l: 'Y', t: 'num', int: true, min: -64, max: 400, curto: true },
      { k: 'z', g: 'Localização', l: 'Z', t: 'num', int: true, min: -30000, max: 30000, curto: true },
      { k: 'elite', g: 'Identificação', l: 'Elite', t: 'bool', curto: true, se: ehMob, hint: 'Mais forte. O nome interno deve terminar em "Elite".' },
      { k: 'profissao', curto: true, g: 'Identificação', l: 'Profissão ligada', t: 'sel', opts: PROFISSOES, se: (e) => !ehMob(e) },
      { k: 'nomeInterno', g: 'No servidor', l: 'Nome interno (MythicMobs)', t: 'text', max: 60, hint: 'Ex.: CapitaoPirata. Sem espaços.' },
      { k: 'entidade', g: 'No servidor', l: 'Entidade do Minecraft', t: 'text', max: 40, maiusc: true, re: /^[A-Z][A-Z0-9_]*$/, sug: 'dl-entidades', redesenha: true, se: ehMob, hint: 'O corpo do mob: ZOMBIE, SKELETON, MAGMA_CUBE... (campo "tipo" do ShandoraMobs). Sem resource pack, é isso (ou a skin) que o jogador vê.' },
      { k: 'skin', g: 'No servidor', l: 'Nome da skin', t: 'text', max: 60, hint: 'Nome do disfarce no LibsDisguises (o arquivo em Skins/, sem .png).' },
      { k: 'skinPng', g: 'No servidor', l: 'Arquivo da skin', t: 'skin', hint: 'PNG de skin do Minecraft (64×64 ou 64×32). Fica guardado na planilha; no servidor ainda é preciso copiar para plugins/LibsDisguises/Skins.' },
      { k: 'descricao', g: 'História', l: 'Quem é', t: 'area', hint: 'Aparência, personalidade e papel na história.' },
      { k: 'falas', g: 'História', l: 'Falas', t: 'list', max: 30, f: [
        { k: 'quando', l: 'Quando', t: 'sel', opts: ['Primeiro encontro', 'Normal', 'Missão em andamento', 'Missão concluída', 'Despedida'] },
        { k: 'texto', l: 'Texto', t: 'text', max: 300 } ] },
      { k: 'vende', g: 'Comércio e drops', l: 'Vende', t: 'list', max: 60, se: (e) => e.tipo === 'Comerciante', f: [
        { k: 'item', l: 'Item', t: 'ref', ref: 'itens' },
        { k: 'preco', l: 'Preço (Berries)', t: 'num', int: true, min: 0, max: 1e9 } ] },
      { k: 'drops', g: 'Comércio e drops', l: 'Drops', t: 'list', max: 40, se: ehMob, f: [
        { k: 'item', l: 'Item', t: 'ref', ref: 'itens' },
        { k: 'chance', l: 'Chance (%)', t: 'num', min: 0, max: 100 },
        { k: 'qtd', l: 'Quantidade', t: 'num', int: true, min: 1, max: 64 },
        { k: 'missao', l: 'Só com esta missão ativa', t: 'ref', ref: 'missoes' },
        { k: 'semItem', l: 'Não dropa se já tem o item', t: 'bool' },
        { k: 'ate', l: 'Para quando o jogador tiver (quantidade)', t: 'num', int: true, min: 1, max: 2304 } ] },
      ...CAMPOS_MOB,
      { k: 'testadoBedrock', g: 'Controle', l: 'Testado no Bedrock', t: 'bool' },
      { k: 'notas', g: 'Controle', l: 'Notas da equipe', t: 'area' },
    ],
  },
  missoes: {
    rotulo: 'Missões', singular: 'missão', novo: 'Nova missão',
    campos: [
      { k: 'nome', g: 'Identificação', l: 'Nome', t: 'text', req: true, max: 80 },
      { k: 'tipo', g: 'Identificação', l: 'Tipo', t: 'sel', opts: ['Principal', 'Secundária', 'De profissão', 'De bando', 'Diária', 'Evento'] },
      { k: 'status', g: 'Identificação', l: 'Situação', t: 'sel', opts: STATUS },
      { k: 'nivelMin', curto: true, g: 'Identificação', l: 'Nível mínimo', t: 'num', int: true, min: 1, max: 60 },
      { k: 'ilha', g: 'Quem e onde', l: 'Ilha', t: 'ilha' },
      { k: 'profissao', curto: true, g: 'Identificação', l: 'Profissão exigida', t: 'sel', opts: PROFISSOES },
      { k: 'repetivel', curto: true, g: 'Identificação', l: 'Repetível', t: 'sel', opts: ['Não', 'Diária', 'Semanal', 'Sempre'] },
      { k: 'npcInicio', g: 'Quem e onde', l: 'NPC que entrega', t: 'ref', ref: 'npcs' },
      { k: 'npcFim', g: 'Quem e onde', l: 'NPC que recebe a conclusão', t: 'ref', ref: 'npcs', hint: 'Em branco = o mesmo que entrega.' },
      { k: 'resumo', g: 'Texto', l: 'Resumo para o jogador', t: 'area', hint: 'O que o jogador lê no diário da missão.' },
      { k: 'ofertaTexto', g: 'Texto', l: 'Fala ao oferecer', t: 'area' },
      { k: 'conclusaoTexto', g: 'Texto', l: 'Fala ao concluir', t: 'area' },
      { k: 'objetivos', g: 'Objetivos', l: 'Objetivos', t: 'list', max: 20, f: [
        { k: 'tipo', l: 'Tipo', t: 'sel', opts: ['Matar mob', 'Coletar item', 'Entregar item', 'Falar com NPC', 'Explorar região', 'Navegar até ilha', 'Outro'] },
        { k: 'alvo', l: 'Alvo', t: 'text', max: 100, dica: true },
        { k: 'qtd', l: 'Quantidade', t: 'num', int: true, min: 1, max: 100000 } ] },
      { k: 'preRequisitos', g: 'Objetivos', l: 'Missões exigidas antes', t: 'list', max: 20, f: [{ k: 'missao', l: 'Missão', t: 'ref', ref: 'missoes' }] },
      { k: 'xp', g: 'Recompensas', l: 'XP', t: 'num', int: true, min: 0, max: 1e7, curto: true },
      { k: 'berries', g: 'Recompensas', l: 'Berries', t: 'num', int: true, min: 0, max: 1e9, curto: true },
      { k: 'recompensaItens', g: 'Recompensas', l: 'Itens de recompensa', t: 'list', max: 20, f: [
        { k: 'item', l: 'Item', t: 'ref', ref: 'itens' },
        { k: 'qtd', l: 'Quantidade', t: 'num', int: true, min: 1, max: 64 } ] },
      { k: 'testadoBedrock', g: 'Controle', l: 'Testada no Bedrock', t: 'bool' },
      { k: 'notas', g: 'Controle', l: 'Notas da equipe', t: 'area' },
    ],
  },
  itens: {
    rotulo: 'Itens', singular: 'item', novo: 'Novo item',
    campos: [
      { k: 'nome', g: 'Identificação', l: 'Nome', t: 'text', req: true, max: 80, cores: true, hint: 'Use a barra para colorir. Sem cor, vale a cor da raridade.' },
      { k: 'tipo', g: 'Identificação', curto: true, l: 'Tipo', t: 'sel', opts: ['Arma', 'Armadura', 'Ferramenta', 'Consumível', 'Material', 'Missão ou chave', 'Cosmético', 'Outro'] },
      { k: 'raridade', g: 'Identificação', curto: true, l: 'Raridade', t: 'sel', opts: ['Comum', 'Incomum', 'Raro', 'Épico', 'Lendário'] },
      { k: 'status', g: 'Identificação', curto: true, l: 'Situação', t: 'sel', opts: STATUS },
      { k: 'material', g: 'No jogo', l: 'Item vanilla de base', t: 'material', hint: 'O item do Minecraft que o jogador vê. Sem resource pack: o visual é sempre o do item vanilla.' },
      { k: 'idInterno', g: 'No jogo', l: 'ID interno', t: 'text', max: 60, hint: 'Marca gravada no item (PDC) para o plugin reconhecê-lo. Ex.: espada_dourada.' },
      { k: 'nivelMin', g: 'No jogo', l: 'Nível para usar', t: 'num', int: true, min: 1, max: 60 },
      { k: 'profissao', g: 'No jogo', l: 'Profissão exigida', t: 'sel', opts: PROFISSOES },
      { k: 'lore', g: 'Descrição', l: 'Descrição (lore)', t: 'area', max: 1000, cores: true, hint: 'Cada linha aqui é uma linha no item.' },
      { k: 'atributos', g: 'Descrição', l: 'Atributos', t: 'list', max: 20, f: [
        { k: 'nome', l: 'Atributo', t: 'text', max: 40 }, { k: 'valor', l: 'Valor', t: 'text', max: 40 } ] },
      { k: 'precoCompra', g: 'Economia', l: 'Preço de compra', t: 'num', int: true, min: 0, max: 1e9, curto: true },
      { k: 'precoVenda', g: 'Economia', l: 'Preço de venda', t: 'num', int: true, min: 0, max: 1e9, curto: true },
      { k: 'receita', g: 'Economia', l: 'Receita de craft', t: 'area', max: 600 },
      { k: 'obtencao', g: 'Economia', l: 'Outras formas de obter', t: 'area', max: 600, hint: 'Lojas, drops e recompensas de missão aparecem sozinhos, vindos dos outros catálogos.' },
      { k: 'testadoBedrock', g: 'Controle', l: 'Testado no Bedrock', t: 'bool' },
      { k: 'notas', g: 'Controle', l: 'Notas da equipe', t: 'area' },
    ],
  },
  ilhas: {
    rotulo: 'Ilhas', singular: 'ilha', novo: 'Nova ficha de ilha',
    campos: [
      { k: 'ilha', g: 'Identificação', l: 'Ilha do mapa', t: 'ilha', req: true, hint: 'Cada ilha tem uma ficha só. Os biomas e o mapa vêm do mundo gerado.' },
      { k: 'nome', g: 'Identificação', l: 'Nome da ilha', t: 'text', max: 60, cores: true, hint: 'Em branco, a ficha se chama "Ilha <ID>".' },
      { k: 'tipo', g: 'Identificação', l: 'Estado', t: 'sel', opts: ['Selvagem', 'Colonizada', 'Vulnerável'], hint: 'Como a ilha começa. Selvagem: ninguém a tomou. Colonizada: de um bando. Vulnerável: aberta a ataque.' },
      { k: 'status', g: 'Identificação', l: 'Situação da ficha', t: 'sel', opts: STATUS },
      { k: 'inspiracao', g: 'Identificação', l: 'Inspirada em', t: 'text', max: 80, hint: 'Lugar ou arco do One Piece usado de referência.' },
      { k: 'descricao', g: 'Ambientação', l: 'Descrição', t: 'area', hint: 'Clima, história e o que o jogador sente ao chegar.' },
      { k: 'nivelMin', g: 'Ambientação', l: 'Nível mínimo recomendado', t: 'num', int: true, min: 1, max: 60, curto: true },
      { k: 'nivelMax', g: 'Ambientação', l: 'Nível máximo dos mobs', t: 'num', int: true, min: 1, max: 60, curto: true },
      { k: 'perigo', g: 'Ambientação', l: 'Perigo', t: 'sel', opts: ['Segura', 'Baixo', 'Médio', 'Alto', 'Mortal'], curto: true },
      { k: 'recursos', g: 'Recursos', l: 'O que a ilha oferece', t: 'list', max: 40, f: [
        { k: 'tipo', l: 'Tipo', t: 'sel', opts: ['Minério', 'Madeira', 'Plantas e colheita', 'Pesca', 'Animais', 'Item raro', 'Outro'] },
        { k: 'nome', l: 'Recurso', t: 'text', max: 60 },
        { k: 'abundancia', l: 'Quantidade', t: 'sel', opts: ['Escassa', 'Média', 'Abundante'] },
        { k: 'onde', l: 'Onde (bioma ou local)', t: 'text', max: 80 } ] },
      { k: 'pontos', g: 'Locais', l: 'Locais de interesse', t: 'list', max: 40, f: [
        { k: 'tipo', l: 'Tipo', t: 'sel', opts: ['Vila ou cidade', 'Porto', 'Forte ou torre', 'Ruínas', 'Caverna', 'Acampamento pirata', 'Templo', 'Naufrágio', 'Outro'] },
        { k: 'nome', l: 'Nome', t: 'text', max: 60 },
        { k: 'x', l: 'X', t: 'num', int: true, min: -30000, max: 30000 },
        { k: 'z', l: 'Z', t: 'num', int: true, min: -30000, max: 30000 },
        { k: 'nota', l: 'Nota', t: 'text', max: 120 } ] },
      { k: 'dungeons', g: 'Dungeons', l: 'Dungeons possíveis', t: 'list', max: 20, f: [
        { k: 'nome', l: 'Nome', t: 'text', max: 60 },
        { k: 'nivel', l: 'Nível', t: 'num', int: true, min: 1, max: 60 },
        { k: 'situacao', l: 'Situação', t: 'sel', opts: ['Ideia', 'Planejada', 'Em construção', 'Pronta'] },
        { k: 'local', l: 'Onde fica', t: 'text', max: 80 },
        { k: 'nota', l: 'Nota', t: 'text', max: 120 } ] },
      { k: 'conquista', g: 'Conquista e eventos', l: 'Pode ser conquistada por um bando', t: 'bool' },
      { k: 'eventos', g: 'Conquista e eventos', l: 'Eventos e missões previstos', t: 'area', hint: 'Ideias de evento, chefe, missão de história. NPCs, mobs e missões já cadastrados nesta ilha aparecem sozinhos ao lado.' },
      { k: 'acesso', g: 'Navegação', l: 'Como chegar e perigos no mar', t: 'area' },
      { k: 'notas', g: 'Controle', l: 'Notas da equipe', t: 'area' },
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
      if (c.maiusc) v = v.toUpperCase();
      if (c.re && v && !c.re.test(v)) { erros.push(prefixo + c.l + ': "' + v + '" tem formato inválido.'); v = ''; }
      if (c.req && !v) erros.push(prefixo + c.l + ' é obrigatório.');
    } else if (c.t === 'num') {
      v = v === '' || v === null || v === undefined ? null : Number(v);
      if (v !== null && !Number.isFinite(v)) v = null;
      if (v !== null) { if (c.int) v = Math.round(v); v = Math.min(c.max ?? 1e12, Math.max(c.min ?? -1e12, v)); }
    } else if (c.t === 'sel') {
      v = c.opts.includes(v) ? v : '';
    } else if (c.t === 'material') {
      v = typeof v === 'string' && /^[A-Za-z0-9_]{1,60}$/.test(v.trim()) ? v.trim().toUpperCase() : '';
    } else if (c.t === 'skin') {
      v = typeof v === 'string' && v.length <= 30000 && /^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(v) ? v : '';
    } else if (c.t === 'ilha') {
      v = Number.isInteger(v) && v >= 1 && v <= 9999 ? v : null;
      if (c.req && v === null) erros.push(prefixo + c.l + ' é obrigatório.');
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
