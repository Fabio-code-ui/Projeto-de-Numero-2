/* =========================================================
   JAVASCRIPT — FLUX (Controle de Caixa V2 + V3 PWA)
   ========================================================= */

// ---------- Categorias ----------
const CATEGORIAS_ENTRADA = ['Salário', 'Cliente', 'Venda', 'Serviço', 'Transferência', 'Outros'];
const CATEGORIAS_SAIDA = ['Alimentação', 'Transporte', 'Moradia', 'Contas', 'Compras', 'Saúde', 'Lazer', 'Outros'];

// ---------- Estado da aplicação ----------
const estado = {
  entradas: [], // { id, nome, valor, data, categoria }
  saidas: []    // { id, nome, valor, data, categoria }
};

let proximoId = 1;
let edicaoAtual = null;    // { tipo: 'entrada'|'saida', id }
let exclusaoAtual = null;  // { tipo: 'entrada'|'saida', id }
let backupPendente = null; // objeto { entradas, saidas } aguardando confirmação de importação
let avisoBackupTimeout = null;
let eventoInstalacaoPWA = null;

function gerarId() {
  return proximoId++;
}

// ---------- Persistência (localStorage) ----------
const CHAVE_ARMAZENAMENTO = 'controleDeCaixa.dados';

function salvarDados() {
  try {
    localStorage.setItem(CHAVE_ARMAZENAMENTO, JSON.stringify(estado));
  } catch (erro) {
    console.error('Não foi possível salvar os dados no localStorage:', erro);
  }
}

// Garante compatibilidade com lançamentos antigos (sem id/data/categoria).
// Nunca descarta um lançamento por faltar algum desses campos.
function migrarLancamento(item) {
  if (typeof item.id !== 'number') {
    item.id = gerarId();
  }
  if (typeof item.data !== 'string') {
    item.data = '';
  }
  if (typeof item.categoria !== 'string' || item.categoria.trim() === '') {
    item.categoria = 'Outros';
  }
  return item;
}

function carregarDados() {
  try {
    const dadosSalvos = localStorage.getItem(CHAVE_ARMAZENAMENTO);
    if (!dadosSalvos) return;

    const dados = JSON.parse(dadosSalvos);
    const entradasBrutas = Array.isArray(dados.entradas) ? dados.entradas : [];
    const saidasBrutas = Array.isArray(dados.saidas) ? dados.saidas : [];

    // Descobre o maior id já salvo para não gerar conflitos de id
    let maiorId = 0;
    [...entradasBrutas, ...saidasBrutas].forEach(item => {
      if (item && typeof item.id === 'number' && item.id > maiorId) {
        maiorId = item.id;
      }
    });
    proximoId = maiorId + 1;

    estado.entradas = entradasBrutas
      .filter(item => item && typeof item.nome === 'string' && typeof item.valor === 'number')
      .map(migrarLancamento);

    estado.saidas = saidasBrutas
      .filter(item => item && typeof item.nome === 'string' && typeof item.valor === 'number')
      .map(migrarLancamento);

  } catch (erro) {
    console.error('Não foi possível carregar os dados do localStorage:', erro);
  }
}

// ---------- Referências do DOM ----------
const dom = {
  formEntrada: document.getElementById('formEntrada'),
  fonteEntrada: document.getElementById('fonteEntrada'),
  valorEntradaInput: document.getElementById('valorEntrada'),
  dataEntrada: document.getElementById('dataEntrada'),
  categoriaEntrada: document.getElementById('categoriaEntrada'),
  erroEntrada: document.getElementById('erroEntrada'),
  listaEntradas: document.getElementById('listaEntradas'),

  formSaida: document.getElementById('formSaida'),
  descricaoSaida: document.getElementById('descricaoSaida'),
  valorSaidaInput: document.getElementById('valorSaida'),
  dataSaida: document.getElementById('dataSaida'),
  categoriaSaida: document.getElementById('categoriaSaida'),
  erroSaida: document.getElementById('erroSaida'),
  listaSaidas: document.getElementById('listaSaidas'),

  valorTotalEntradas: document.getElementById('valorTotalEntradas'),
  valorTotalSaidas: document.getElementById('valorTotalSaidas'),
  valorSaldo: document.getElementById('valorSaldo'),

  overlayEdicao: document.getElementById('overlayEdicao'),
  formEdicao: document.getElementById('formEdicao'),
  edicaoNomeLabel: document.getElementById('edicaoNomeLabel'),
  edicaoNome: document.getElementById('edicaoNome'),
  edicaoValor: document.getElementById('edicaoValor'),
  edicaoData: document.getElementById('edicaoData'),
  edicaoCategoria: document.getElementById('edicaoCategoria'),
  erroEdicao: document.getElementById('erroEdicao'),
  btnSalvarEdicao: document.getElementById('btnSalvarEdicao'),
  btnCancelarEdicao: document.getElementById('btnCancelarEdicao'),

  overlayExclusao: document.getElementById('overlayExclusao'),
  btnCancelarExclusao: document.getElementById('btnCancelarExclusao'),
  btnConfirmarExclusao: document.getElementById('btnConfirmarExclusao'),

  btnExportar: document.getElementById('btnExportar'),
  btnImportar: document.getElementById('btnImportar'),
  inputImportar: document.getElementById('inputImportar'),
  avisoBackup: document.getElementById('avisoBackup'),
  overlayImportacao: document.getElementById('overlayImportacao'),
  btnCancelarImportacao: document.getElementById('btnCancelarImportacao'),
  btnConfirmarImportacao: document.getElementById('btnConfirmarImportacao'),

  btnInstalar: document.getElementById('btnInstalar')
};

// ---------- Utilitários de data ----------
function obterDataAtualISO() {
  const hoje = new Date();
  const ano = hoje.getFullYear();
  const mes = String(hoje.getMonth() + 1).padStart(2, '0');
  const dia = String(hoje.getDate()).padStart(2, '0');
  return `${ano}-${mes}-${dia}`;
}

function formatarData(dataISO) {
  if (!dataISO || typeof dataISO !== 'string') return 'Data não informada';
  const partes = dataISO.split('-');
  if (partes.length !== 3) return 'Data não informada';
  const [ano, mes, dia] = partes;
  return `${dia}/${mes}/${ano}`;
}

// ---------- Formatação em BRL ----------
function formatarBRL(numero) {
  return numero.toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL'
  });
}

// ---------- Categorias (selects) ----------
function preencherSelectCategorias(selectEl, categorias) {
  selectEl.innerHTML = '';
  categorias.forEach(categoria => {
    const opcao = document.createElement('option');
    opcao.value = categoria;
    opcao.textContent = categoria;
    selectEl.appendChild(opcao);
  });
}

// ---------- Validação genérica de lançamento ----------
function lancamentoValido(nome, valorTexto) {
  const nomeValido = nome.trim().length > 0;
  const valorNumero = parseFloat(valorTexto);
  const valorValido = valorTexto.trim() !== '' && !isNaN(valorNumero) && valorNumero > 0;
  return nomeValido && valorValido;
}

// ---------- Adicionar entrada ----------
function adicionarEntrada(evento) {
  evento.preventDefault();

  const nome = dom.fonteEntrada.value;
  const valorTexto = dom.valorEntradaInput.value;
  const data = dom.dataEntrada.value || obterDataAtualISO();
  const categoria = dom.categoriaEntrada.value;

  if (!lancamentoValido(nome, valorTexto)) {
    dom.erroEntrada.classList.add('visivel');
    return;
  }
  dom.erroEntrada.classList.remove('visivel');

  estado.entradas.push({
    id: gerarId(),
    nome: nome.trim(),
    valor: parseFloat(valorTexto),
    data: data,
    categoria: categoria
  });

  dom.fonteEntrada.value = '';
  dom.valorEntradaInput.value = '';
  dom.dataEntrada.value = obterDataAtualISO();
  dom.categoriaEntrada.selectedIndex = 0;
  dom.fonteEntrada.focus();

  salvarDados();
  atualizarInterface();
}

// ---------- Adicionar saída ----------
function adicionarSaida(evento) {
  evento.preventDefault();

  const nome = dom.descricaoSaida.value;
  const valorTexto = dom.valorSaidaInput.value;
  const data = dom.dataSaida.value || obterDataAtualISO();
  const categoria = dom.categoriaSaida.value;

  if (!lancamentoValido(nome, valorTexto)) {
    dom.erroSaida.classList.add('visivel');
    return;
  }
  dom.erroSaida.classList.remove('visivel');

  estado.saidas.push({
    id: gerarId(),
    nome: nome.trim(),
    valor: parseFloat(valorTexto),
    data: data,
    categoria: categoria
  });

  dom.descricaoSaida.value = '';
  dom.valorSaidaInput.value = '';
  dom.dataSaida.value = obterDataAtualISO();
  dom.categoriaSaida.selectedIndex = 0;
  dom.descricaoSaida.focus();

  salvarDados();
  atualizarInterface();
}

// ---------- Edição de lançamentos ----------
// O tipo (entrada/saida) nunca é alterado durante a edição: apenas nome,
// valor, data e categoria do lançamento já existente.
function abrirEdicao(tipo, id) {
  const lista = tipo === 'entrada' ? estado.entradas : estado.saidas;
  const item = lista.find(lancamento => lancamento.id === id);
  if (!item) return;

  edicaoAtual = { tipo, id };

  dom.edicaoNomeLabel.textContent = tipo === 'entrada' ? 'Fonte' : 'Descrição';
  dom.edicaoNome.value = item.nome;
  dom.edicaoValor.value = item.valor;
  dom.edicaoData.value = item.data || obterDataAtualISO();

  preencherSelectCategorias(dom.edicaoCategoria, tipo === 'entrada' ? CATEGORIAS_ENTRADA : CATEGORIAS_SAIDA);
  dom.edicaoCategoria.value = item.categoria;

  dom.erroEdicao.classList.remove('visivel');
  dom.btnSalvarEdicao.className = 'btn ' + tipo;

  dom.overlayEdicao.classList.add('visivel');
  dom.edicaoNome.focus();
}

function fecharEdicao() {
  // Cancelar não altera nenhum dado: apenas fecha o modal.
  dom.overlayEdicao.classList.remove('visivel');
  edicaoAtual = null;
}

function salvarEdicao(evento) {
  evento.preventDefault();
  if (!edicaoAtual) return;

  const nome = dom.edicaoNome.value;
  const valorTexto = dom.edicaoValor.value;

  if (!lancamentoValido(nome, valorTexto)) {
    dom.erroEdicao.classList.add('visivel');
    return;
  }
  dom.erroEdicao.classList.remove('visivel');

  const lista = edicaoAtual.tipo === 'entrada' ? estado.entradas : estado.saidas;
  const item = lista.find(lancamento => lancamento.id === edicaoAtual.id);
  if (!item) {
    fecharEdicao();
    return;
  }

  item.nome = nome.trim();
  item.valor = parseFloat(valorTexto);
  item.data = dom.edicaoData.value || obterDataAtualISO();
  item.categoria = dom.edicaoCategoria.value;

  salvarDados();
  atualizarInterface();
  fecharEdicao();
}

// ---------- Exclusão de lançamentos ----------
function abrirExclusao(tipo, id) {
  exclusaoAtual = { tipo, id };
  dom.overlayExclusao.classList.add('visivel');
}

function fecharExclusao() {
  // Cancelar não altera nenhum dado: apenas fecha o modal.
  dom.overlayExclusao.classList.remove('visivel');
  exclusaoAtual = null;
}

function confirmarExclusao() {
  if (!exclusaoAtual) return;
  const { tipo, id } = exclusaoAtual;

  if (tipo === 'entrada') {
    estado.entradas = estado.entradas.filter(item => item.id !== id);
  } else {
    estado.saidas = estado.saidas.filter(item => item.id !== id);
  }

  salvarDados();
  atualizarInterface();
  fecharExclusao();
}

// ---------- Cálculos ----------
function calcularTotalEntradas() {
  return estado.entradas.reduce((soma, item) => soma + item.valor, 0);
}

function calcularTotalSaidas() {
  return estado.saidas.reduce((soma, item) => soma + item.valor, 0);
}

function calcularSaldo() {
  return calcularTotalEntradas() - calcularTotalSaidas();
}

// ---------- Ordenação (mais recentes primeiro) ----------
function ordenarLancamentos(lista) {
  return [...lista].sort((a, b) => {
    if (a.data !== b.data) {
      return a.data > b.data ? -1 : 1;
    }
    return b.id - a.id;
  });
}

// ---------- Renderização das listas ----------
function renderizarLista(lista, container, tipo, simbolo) {
  container.innerHTML = '';
  const ordenada = ordenarLancamentos(lista);

  ordenada.forEach(item => {
    const li = document.createElement('li');
    li.className = 'item ' + tipo;

    const icone = document.createElement('span');
    icone.className = 'item-icone';
    icone.textContent = simbolo;

    const corpo = document.createElement('div');
    corpo.className = 'item-corpo';

    const nomeSpan = document.createElement('span');
    nomeSpan.className = 'item-nome';
    nomeSpan.textContent = item.nome;

    const metaSpan = document.createElement('span');
    metaSpan.className = 'item-meta';
    metaSpan.textContent = item.categoria + ' • ' + formatarData(item.data);

    corpo.appendChild(nomeSpan);
    corpo.appendChild(metaSpan);

    const lado = document.createElement('div');
    lado.className = 'item-lado';

    const valorSpan = document.createElement('span');
    valorSpan.className = 'item-valor';
    valorSpan.textContent = formatarBRL(item.valor);

    const acoes = document.createElement('div');
    acoes.className = 'item-acoes';

    const btnEditar = document.createElement('button');
    btnEditar.type = 'button';
    btnEditar.className = 'btn-acao editar';
    btnEditar.textContent = 'Editar';
    btnEditar.addEventListener('click', () => abrirEdicao(tipo, item.id));

    const btnExcluir = document.createElement('button');
    btnExcluir.type = 'button';
    btnExcluir.className = 'btn-acao excluir';
    btnExcluir.textContent = 'Excluir';
    btnExcluir.addEventListener('click', () => abrirExclusao(tipo, item.id));

    acoes.appendChild(btnEditar);
    acoes.appendChild(btnExcluir);

    lado.appendChild(valorSpan);
    lado.appendChild(acoes);

    li.appendChild(icone);
    li.appendChild(corpo);
    li.appendChild(lado);
    container.appendChild(li);
  });

  // Anima apenas o lançamento mais recente (primeiro da lista ordenada)
  if (container.firstElementChild) {
    container.firstElementChild.classList.add('novo');
  }
}

// ---------- Atualizar interface (totais + listas) ----------
function atualizarInterface() {
  const totalEntradas = calcularTotalEntradas();
  const totalSaidas = calcularTotalSaidas();
  const saldo = calcularSaldo();

  dom.valorTotalEntradas.textContent = formatarBRL(totalEntradas);
  dom.valorTotalSaidas.textContent = formatarBRL(totalSaidas);
  dom.valorSaldo.textContent = formatarBRL(saldo);

  dom.valorSaldo.classList.toggle('negativo', saldo < 0);

  renderizarLista(estado.entradas, dom.listaEntradas, 'entrada', '+');
  renderizarLista(estado.saidas, dom.listaSaidas, 'saida', '−');
}

// =========================================================
// BACKUP — Exportar e Importar (V2)
// =========================================================

function mostrarAvisoBackup(mensagem, ehErro) {
  dom.avisoBackup.textContent = mensagem;
  dom.avisoBackup.className = 'aviso-backup visivel ' + (ehErro ? 'erro' : 'sucesso');

  clearTimeout(avisoBackupTimeout);
  avisoBackupTimeout = setTimeout(() => {
    dom.avisoBackup.classList.remove('visivel');
  }, 5000);
}

function exportarBackup() {
  const dadosParaExportar = {
    entradas: estado.entradas,
    saidas: estado.saidas
  };

  const conteudo = JSON.stringify(dadosParaExportar, null, 2);
  const blob = new Blob([conteudo], { type: 'application/json' });
  const url = URL.createObjectURL(blob);

  const link = document.createElement('a');
  link.href = url;
  link.download = `backup-controle-caixa-${obterDataAtualISO()}.json`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);

  URL.revokeObjectURL(url);
  mostrarAvisoBackup('Backup exportado com sucesso.', false);
}

// Verifica se o objeto lido do arquivo tem a estrutura mínima esperada
function validarEstruturaBackup(dados) {
  if (!dados || typeof dados !== 'object') return false;
  if (!Array.isArray(dados.entradas) || !Array.isArray(dados.saidas)) return false;

  const listaValida = lista => lista.every(item =>
    item &&
    typeof item === 'object' &&
    typeof item.nome === 'string' &&
    typeof item.valor === 'number'
  );

  return listaValida(dados.entradas) && listaValida(dados.saidas);
}

function acionarSelecaoArquivoImportacao() {
  dom.inputImportar.value = ''; // permite selecionar o mesmo arquivo novamente
  dom.inputImportar.click();
}

function lerArquivoBackup(evento) {
  const arquivo = evento.target.files[0];
  if (!arquivo) return;

  if (arquivo.type && arquivo.type !== 'application/json' && !arquivo.name.endsWith('.json')) {
    mostrarAvisoBackup('Arquivo inválido: selecione um arquivo .json.', true);
    return;
  }

  const leitor = new FileReader();

  leitor.onload = () => {
    let dados;
    try {
      dados = JSON.parse(leitor.result);
    } catch (erro) {
      mostrarAvisoBackup('Não foi possível ler o arquivo: o conteúdo não é um JSON válido.', true);
      return;
    }

    if (!validarEstruturaBackup(dados)) {
      mostrarAvisoBackup('Arquivo incompatível: a estrutura não corresponde a um backup do Controle de Caixa.', true);
      return;
    }

    backupPendente = dados;
    dom.overlayImportacao.classList.add('visivel');
  };

  leitor.onerror = () => {
    mostrarAvisoBackup('Erro ao ler o arquivo selecionado.', true);
  };

  leitor.readAsText(arquivo);
}

function fecharImportacao() {
  // Cancelar não altera nenhum dado atual.
  dom.overlayImportacao.classList.remove('visivel');
  backupPendente = null;
}

function confirmarImportacao() {
  if (!backupPendente) return;

  // Recalcula o contador de IDs para não colidir com os itens importados
  let maiorId = 0;
  [...backupPendente.entradas, ...backupPendente.saidas].forEach(item => {
    if (item && typeof item.id === 'number' && item.id > maiorId) {
      maiorId = item.id;
    }
  });
  proximoId = maiorId + 1;

  estado.entradas = backupPendente.entradas.map(migrarLancamento);
  estado.saidas = backupPendente.saidas.map(migrarLancamento);

  salvarDados();
  atualizarInterface();
  fecharImportacao();
  mostrarAvisoBackup('Backup importado com sucesso.', false);
}

// =========================================================
// PWA — Instalação (V3)
// =========================================================

window.addEventListener('beforeinstallprompt', evento => {
  evento.preventDefault();
  eventoInstalacaoPWA = evento;
  dom.btnInstalar.classList.remove('oculto');
});

async function instalarAplicativo() {
  if (!eventoInstalacaoPWA) return;
  dom.btnInstalar.classList.add('oculto');
  eventoInstalacaoPWA.prompt();
  await eventoInstalacaoPWA.userChoice;
  eventoInstalacaoPWA = null;
}

window.addEventListener('appinstalled', () => {
  dom.btnInstalar.classList.add('oculto');
  eventoInstalacaoPWA = null;
});

// =========================================================
// PWA — Registro do Service Worker (V3)
// =========================================================

function registrarServiceWorker() {
  if (!('serviceWorker' in navigator)) {
    console.warn('Este navegador não suporta Service Workers. O app funcionará normalmente, mas sem modo offline.');
    return;
  }

  window.addEventListener('load', () => {
    navigator.serviceWorker.register('service-worker.js')
      .then(registro => {
        console.log('Service Worker registrado com sucesso. Escopo:', registro.scope);
      })
      .catch(erro => {
        console.error('Falha ao registrar o Service Worker:', erro);
      });
  });
}

// ---------- Eventos ----------
dom.formEntrada.addEventListener('submit', adicionarEntrada);
dom.formSaida.addEventListener('submit', adicionarSaida);

dom.formEdicao.addEventListener('submit', salvarEdicao);
dom.btnCancelarEdicao.addEventListener('click', fecharEdicao);
dom.overlayEdicao.addEventListener('click', evento => {
  if (evento.target === dom.overlayEdicao) fecharEdicao();
});

dom.btnConfirmarExclusao.addEventListener('click', confirmarExclusao);
dom.btnCancelarExclusao.addEventListener('click', fecharExclusao);
dom.overlayExclusao.addEventListener('click', evento => {
  if (evento.target === dom.overlayExclusao) fecharExclusao();
});

dom.btnExportar.addEventListener('click', exportarBackup);
dom.btnImportar.addEventListener('click', acionarSelecaoArquivoImportacao);
dom.inputImportar.addEventListener('change', lerArquivoBackup);
dom.btnConfirmarImportacao.addEventListener('click', confirmarImportacao);
dom.btnCancelarImportacao.addEventListener('click', fecharImportacao);
dom.overlayImportacao.addEventListener('click', evento => {
  if (evento.target === dom.overlayImportacao) fecharImportacao();
});

dom.btnInstalar.addEventListener('click', instalarAplicativo);

// ---------- Inicialização ----------
preencherSelectCategorias(dom.categoriaEntrada, CATEGORIAS_ENTRADA);
preencherSelectCategorias(dom.categoriaSaida, CATEGORIAS_SAIDA);
dom.dataEntrada.value = obterDataAtualISO();
dom.dataSaida.value = obterDataAtualISO();

carregarDados();
atualizarInterface();
registrarServiceWorker();
