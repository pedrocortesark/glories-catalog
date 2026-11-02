import { parseCatalog, searchCatalog, normalize } from './catalog.mjs';

const $ = id => document.getElementById(id);
const size = 30;
let entries = [], filtered = [], page = 0, selected = '', toastTimer, request;
const number = value => value.toLocaleString('es-ES');
const node = (tag, text, className) => {
  const element = document.createElement(tag);
  if (text !== undefined) element.textContent = text;
  if (className) element.className = className;
  return element;
};

function toast(message) {
  clearTimeout(toastTimer);
  $('toast').textContent = message;
  $('toast').hidden = false;
  toastTimer = setTimeout(() => { $('toast').hidden = true; }, 4000);
}

async function copy(value) {
  try {
    await navigator.clipboard.writeText(value);
    toast('Copiado al portapapeles');
  } catch {
    toast('No se pudo copiar. Selecciona el texto y cópialo manualmente.');
  }
}

function renderDetail(entry) {
  const aside = $('detail');
  aside.replaceChildren(node('p', 'FICHA DE LA PIEZA', 'eyebrow'));
  if (!entry) {
    const placeholder = node('div', undefined, 'detail-placeholder');
    placeholder.append(node('span', '↖'), node('h2', 'Empieza por un código'),
      node('p', 'Selecciona una pieza para consultar su ficha y la producción donde se documentó.'));
    aside.append(placeholder);
    return;
  }
  aside.append(node('span', entry.symmetric ? 'Por simetría' : 'Documentación directa',
    `badge${entry.symmetric ? ' symmetric' : ''}`), node('h2', entry.Block, 'detail-code'));
  const list = node('dl');
  const field = (label, value, className = '') => {
    const group = node('div', undefined, className);
    const content = node('dd');
    content.append(typeof value === 'string' ? document.createTextNode(value) : value);
    group.append(node('dt', label), content);
    list.append(group);
  };
  field('Producción de origen', entry.CodiProduccio);
  field('Ficha original', node('span', entry.Fitxa, 'file-name'), 'wide');
  if (entry.symmetric) field('Documentada en el bloque', entry.DocumentatA || 'Sin referencia');
  if (entry.PeçaTipus) field('Pieza tipo', entry.PeçaTipus);
  const tags = node('div');
  entry.productions.forEach(production => tags.append(node('span', production, 'production-tag')));
  field('Producciones registradas', tags);
  field('Ruta dentro del archivo de producciones', node('code', entry.RutaFitxa, 'path-box'), 'wide');
  if (entry.Timestamp) field('Primer registro', entry.Timestamp);
  aside.append(list);
  const copyPath = node('button', 'Copiar ruta de la ficha ↗', 'copy-button');
  copyPath.type = 'button';
  copyPath.addEventListener('click', () => copy(entry.RutaFitxa));
  const copyCode = node('button', 'Copiar código del bloque', 'copy-button secondary');
  copyCode.type = 'button';
  copyCode.addEventListener('click', () => copy(entry.Block));
  aside.append(copyPath, copyCode,
    node('p', 'Localiza esta ruta en la carpeta compartida de producciones. La copia del contenido de la ficha se realiza manualmente en Rhino.', 'detail-note'));
  if (!entry.Produccions) aside.append(node('p',
    'Este registro solo incluye la producción de origen. Los usos en otras producciones se mostrarán cuando se incorporen al catálogo.', 'detail-note'));
}

function renderRows() {
  $('results').replaceChildren();
  const start = page * size;
  for (const entry of filtered.slice(start, start + size)) {
    const row = node('tr');
    if (entry.Block === selected) row.className = 'selected';
    const codeCell = node('td');
    const button = node('button', entry.Block, 'code-button');
    button.type = 'button';
    button.setAttribute('aria-label', `Consultar ${entry.Block}`);
    button.setAttribute('aria-pressed', String(entry.Block === selected));
    button.addEventListener('click', () => {
      selected = entry.Block;
      renderRows();
      renderDetail(entry);
      const url = new URL(location.href);
      url.searchParams.set('block', entry.Block);
      history.replaceState(null, '', url);
      // Keep keyboard focus on the selected row after rendering.
      [...$('results').querySelectorAll('button')].find(item => item.textContent === selected)?.focus({ preventScroll: true });
    });
    codeCell.append(button);
    const kind = node('td');
    kind.append(node('span', entry.symmetric ? 'Simetría' : 'Directa', `badge${entry.symmetric ? ' symmetric' : ''}`));
    row.append(codeCell, node('td', entry.CodiProduccio), kind);
    $('results').append(row);
  }
  $('empty').hidden = filtered.length > 0;
  $('empty-title').textContent = entries.length ? 'No hay coincidencias' : 'El catálogo aún está vacío';
  $('empty-message').textContent = entries.length
    ? 'Prueba con una parte del código o cambia los filtros.'
    : 'Las piezas aparecerán aquí cuando se publique el primer catálogo.';
  $('result-count').textContent = `${number(filtered.length)} ${filtered.length === 1 ? 'bloque' : 'bloques'}${filtered.length !== entries.length ? ` de ${number(entries.length)}` : ' en el catálogo'}`;
  const pages = Math.ceil(filtered.length / size);
  $('pagination').hidden = pages <= 1;
  $('page-label').textContent = `${page + 1} / ${pages}`;
  $('previous').disabled = page === 0;
  $('next').disabled = page + 1 >= pages;
}

function applyFilters() {
  page = 0;
  filtered = searchCatalog(entries, $('search').value, $('production').value, $('symmetry').value);
  const exact = filtered.find(entry => normalize(entry.Block) === normalize($('search').value));
  if (exact) selected = exact.Block;
  if (!filtered.some(entry => entry.Block === selected)) selected = '';
  renderRows();
  renderDetail(entries.find(entry => entry.Block === selected));
  $('reset').hidden = !$('search').value && !$('production').value && !$('symmetry').value;
  const url = new URL(location.href);
  if ($('search').value.trim()) url.searchParams.set('block', $('search').value.trim());
  else url.searchParams.delete('block');
  history.replaceState(null, '', url);
}

async function load() {
  request?.abort();
  request = new AbortController();
  const signal = request.signal;
  $('refresh').disabled = true;
  $('result-count').textContent = 'Cargando catálogo…';
  try {
    const response = await fetch('./data/BlocksDatabase.csv', { cache: 'no-store', signal });
    if (!response.ok) throw new Error(`No se pudo descargar el catálogo (${response.status}).`);
    const nextEntries = parseCatalog(await response.text());
    let metadata = null;
    try {
      const metaResponse = await fetch('./data/catalog-meta.json', { cache: 'no-store', signal });
      if (metaResponse.ok) metadata = await metaResponse.json();
    } catch { /* A missing date must not prevent catalogue consultation. */ }
    if (signal.aborted) return;
    entries = nextEntries;
    const previousProduction = $('production').value;
    const productions = [...new Set(entries.flatMap(entry => entry.productions))].sort((a, b) => a.localeCompare(b, 'es', { numeric: true }));
    $('production').replaceChildren(new Option('Todas las producciones', ''));
    productions.forEach(value => $('production').add(new Option(value, value)));
    if (productions.includes(previousProduction)) $('production').value = previousProduction;
    $('total-blocks').textContent = number(entries.length);
    $('total-sheets').textContent = number(new Set(entries.map(entry => `${entry.CodiProduccio}|${entry.RutaFitxa}`)).size);
    $('total-productions').textContent = number(productions.length);
    const date = metadata?.exportedAt ? new Date(metadata.exportedAt) : null;
    $('updated').textContent = date && !Number.isNaN(date.getTime())
      ? `Catálogo exportado el ${new Intl.DateTimeFormat('es-ES', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/Madrid' }).format(date)}`
      : 'Catálogo compartido';
    applyFilters();
  } catch (error) {
    if (signal.aborted) return;
    if (entries.length) {
      $('result-count').textContent = 'No se pudo actualizar. Se conserva el catálogo cargado.';
      toast('Comprueba la conexión y vuelve a actualizar.');
    } else {
      $('results').replaceChildren();
      $('empty').hidden = false;
      $('pagination').hidden = true;
      $('empty-title').textContent = 'No se pudo cargar el catálogo';
      $('empty-message').textContent = `${error.message} Pulsa Actualizar para volver a intentarlo.`;
      $('result-count').textContent = 'Catálogo no disponible';
    }
  } finally {
    if (!signal.aborted) $('refresh').disabled = false;
  }
}

$('search').value = new URLSearchParams(location.search).get('block') || '';
$('search').addEventListener('input', applyFilters);
$('production').addEventListener('change', applyFilters);
$('symmetry').addEventListener('change', applyFilters);
$('reset').addEventListener('click', () => {
  $('search').value = ''; $('production').value = ''; $('symmetry').value = ''; selected = '';
  applyFilters(); $('search').focus();
});
$('refresh').addEventListener('click', load);
for (const [id, increment] of [['previous', -1], ['next', 1]]) {
  $(id).addEventListener('click', () => { page += increment; renderRows(); });
}
document.addEventListener('keydown', event => {
  if (event.key === '/' && !['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement.tagName)
    && !event.ctrlKey && !event.metaKey && !event.altKey) {
    event.preventDefault(); $('search').focus();
  }
});
load();
