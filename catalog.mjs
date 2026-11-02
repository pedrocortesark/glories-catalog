// Shared by the browser, importer and validation tests. No runtime dependencies.
export function parseCsv(source) {
  const text = source.replace(/^\uFEFF/, '');
  const rows = [];
  let row = [], cell = '', quoted = false, closed = false;
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (quoted) {
      if (char === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (char === '"') { quoted = false; closed = true; }
      else cell += char;
    } else if (char === ';' || char === '\n' || char === '\r') {
      row.push(cell); cell = ''; closed = false;
      if (char !== ';') {
        if (row.some(value => value.trim())) rows.push(row);
        row = [];
        if (char === '\r' && text[i + 1] === '\n') i++;
      }
    } else if (char === '"') {
      if (cell || closed) throw new Error('Comillas inesperadas en el CSV.');
      quoted = true;
    } else {
      if (closed) throw new Error('Contenido inesperado después de cerrar comillas.');
      cell += char;
    }
  }
  if (quoted) throw new Error('El CSV contiene un campo con comillas sin cerrar.');
  row.push(cell);
  if (row.some(value => value.trim())) rows.push(row);
  return rows;
}

export function parseCatalog(text) {
  const [headers, ...rows] = parseCsv(text);
  const required = ['Block', 'DocumentatA', 'Fitxa', 'CodiProduccio', 'RutaFitxa'];
  if (!headers || required.some(key => !headers.includes(key))) {
    throw new Error(`Faltan columnas del catálogo: ${required.join(', ')}.`);
  }
  if (new Set(headers).size !== headers.length) throw new Error('Hay columnas duplicadas.');
  const codes = new Set();
  return rows.map((values, index) => {
    if (values.length !== headers.length) throw new Error(`La fila ${index + 2} tiene un número de columnas incorrecto.`);
    const entry = Object.fromEntries(headers.map((key, i) => [key, values[i].trim()]));
    if (!entry.Block || !entry.Fitxa || !entry.CodiProduccio || !entry.RutaFitxa) {
      throw new Error(`La fila ${index + 2} no tiene código, ficha, producción o ruta.`);
    }
    const key = entry.Block.toUpperCase();
    if (codes.has(key)) throw new Error(`Código de bloque duplicado: ${entry.Block}.`);
    codes.add(key);
    // Optional future field. Old catalogues only know the production of origin.
    entry.productions = [...new Set([entry.CodiProduccio,
      ...(entry.Produccions || '').split('|')].map(value => value.trim()).filter(Boolean))];
    entry.symmetric = /^(sí|si|yes|true|1)$/i.test(entry.Simetric || '');
    return entry;
  });
}

export const normalize = value => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().trim();

export function searchCatalog(entries, query = '', production = '', symmetry = '') {
  const term = normalize(query);
  return entries.filter(entry => normalize(entry.Block).includes(term)
    && (!production || entry.productions.includes(production))
    && (!symmetry || entry.symmetric === (symmetry === 'yes')))
    .sort((a, b) => Number(normalize(b.Block) === term) - Number(normalize(a.Block) === term)
      || a.Block.localeCompare(b.Block, 'es', { numeric: true }));
}
