/**
 * Lectura de facturas — el texto de un PDF, sin librerías.
 *
 * Las facturas de Aviatur son PDF con texto (Crystal Reports), no escaneados. Este lector hace lo justo para sacarlo:
 *   - los objetos del archivo, también los guardados dentro de un `ObjStm`;
 *   - los flujos comprimidos con FlateDecode, con `DecompressionStream`, que traen el navegador y Node 18+;
 *   - la tabla `ToUnicode` de cada fuente, página por página (Crystal cambia los códigos de cada letra y cada página trae sus
 *     propias fuentes con el mismo nombre);
 *   - el texto de `Tj`, `TJ`, `'` y `"`, con la fuente vigente aunque se haya puesto en un bloque anterior.
 *
 * Devuelve una línea por bloque de texto (`BT … ET`). En las facturas de Aviatur el valor sale antes de su rótulo
 * («540.000,00 Tarifa :»): `utils/invoiceReader.ts` se apoya en ese orden. Si el PDF no trae texto (escaneado), devuelve ''.
 *
 * Es el mismo algoritmo de `tools/lector-facturas/prototipo_lector.py`, con el que se midió contra las facturas reales.
 */

type CMap = { map: Map<number, string>; bytes: number };

/** Bytes → texto latin1 (un carácter por byte), para buscar con expresiones regulares sin perder nada. */
function toBinary(bytes: Uint8Array): string {
  let out = '';
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK) {
    out += String.fromCharCode.apply(null, Array.from(bytes.subarray(i, i + CHUNK)));
  }
  return out;
}

function fromBinary(s: string): Uint8Array {
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i) & 0xff;
  return out;
}

/** Descomprime un flujo zlib. Si sobran bytes al final (pasa en algunos PDF), se queda con lo que alcanzó a salir. */
async function inflate(data: Uint8Array): Promise<Uint8Array | null> {
  for (const format of ['deflate', 'deflate-raw'] as const) {
    const chunks: Uint8Array[] = [];
    let total = 0;
    try {
      const ds = new DecompressionStream(format);
      const writer = ds.writable.getWriter();
      writer.write(data).catch(() => {});
      writer.close().catch(() => {});
      const reader = ds.readable.getReader();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        chunks.push(value);
        total += value.length;
      }
    } catch {
      if (total === 0) continue; // otro formato
    }
    if (total === 0) continue;
    const out = new Uint8Array(total);
    let o = 0;
    for (const c of chunks) { out.set(c, o); o += c.length; }
    return out;
  }
  return null;
}

interface PdfObject { body: string }

/** El diccionario y los datos de un flujo (`<< … >> stream … endstream`), ya descomprimidos. */
async function streamOf(body: string): Promise<string | null> {
  const m = /stream\r?\n/.exec(body);
  if (!m) return null;
  const dict = body.slice(0, m.index);
  let raw = body.slice(m.index + m[0].length);
  const end = raw.lastIndexOf('endstream');
  if (end > -1) raw = raw.slice(0, end);
  raw = raw.replace(/\r?\n$/, '');
  const len = /\/Length\s+(\d+)(?!\s+\d+\s+R)/.exec(dict);
  if (len && +len[1] > 0 && +len[1] <= raw.length) raw = raw.slice(0, +len[1]);
  if (/\/Filter\s*\[?\s*\/FlateDecode/.test(dict)) {
    const out = await inflate(fromBinary(raw));
    return out ? toBinary(out) : null;
  }
  if (/\/Filter/.test(dict)) return null; // otro filtro (imágenes): no trae texto
  return raw;
}

/** Todos los objetos del archivo, también los que vienen dentro de un `ObjStm`. */
async function readObjects(bin: string): Promise<Map<number, PdfObject>> {
  const objs = new Map<number, PdfObject>();
  const re = /(\d+)\s+\d+\s+obj\b([\s\S]*?)endobj/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(bin))) objs.set(+m[1], { body: m[2] });
  for (const o of Array.from(objs.values())) {
    if (!/\/Type\s*\/ObjStm/.test(o.body)) continue;
    const data = await streamOf(o.body);
    if (!data) continue;
    const n = /\/N\s+(\d+)/.exec(o.body);
    const first = /\/First\s+(\d+)/.exec(o.body);
    if (!n || !first) continue;
    const nums = data.slice(0, +first[1]).trim().split(/\s+/).map(Number);
    for (let i = 0; i < +n[1]; i++) {
      const num = nums[2 * i];
      const start = +first[1] + nums[2 * i + 1];
      const stop = i + 1 < +n[1] ? +first[1] + nums[2 * i + 3] : data.length;
      if (!objs.has(num)) objs.set(num, { body: data.slice(start, stop) });
    }
  }
  return objs;
}

function hexToBytes(h: string): number[] {
  const clean = h.replace(/[^0-9A-Fa-f]/g, '');
  const even = clean.length % 2 ? clean + '0' : clean;
  const out: number[] = [];
  for (let i = 0; i < even.length; i += 2) out.push(parseInt(even.slice(i, i + 2), 16));
  return out;
}

function utf16(hex: string): string {
  const b = hexToBytes(hex);
  let s = '';
  for (let i = 0; i + 1 < b.length; i += 2) s += String.fromCharCode((b[i] << 8) | b[i + 1]);
  return s;
}

function parseCMap(s: string): CMap {
  const map = new Map<number, string>();
  const space = /begincodespacerange\s*<([0-9A-Fa-f]+)>/.exec(s);
  const bytes = space ? Math.max(1, Math.round(space[1].length / 2)) : 1;
  const chars = s.match(/beginbfchar([\s\S]*?)endbfchar/g) || [];
  for (const blk of chars) {
    const re = /<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]*)>/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(blk))) map.set(parseInt(m[1], 16), utf16(m[2]));
  }
  const ranges = s.match(/beginbfrange([\s\S]*?)endbfrange/g) || [];
  for (const blk of ranges) {
    const re = /<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>\s*(?:<([0-9A-Fa-f]+)>|\[([^\]]*)\])/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(blk))) {
      const a = parseInt(m[1], 16), z = parseInt(m[2], 16);
      if (z - a > 0xffff) continue;
      if (m[3] !== undefined) {
        const u0 = utf16(m[3]);
        const last = u0.charCodeAt(u0.length - 1);
        for (let k = a; k <= z; k++) map.set(k, u0.slice(0, -1) + String.fromCharCode(last + k - a));
      } else {
        const list = (m[4].match(/<([0-9A-Fa-f]*)>/g) || []).map(x => utf16(x.slice(1, -1)));
        for (let k = a; k <= z && k - a < list.length; k++) map.set(k, list[k - a]);
      }
    }
  }
  return { map, bytes };
}

/** Escapes de una cadena literal de PDF: `\n`, `\(`, `\053`… */
function unescapeLiteral(x: string): number[] {
  const out: number[] = [];
  for (let i = 0; i < x.length; i++) {
    const c = x[i];
    if (c !== '\\') { out.push(x.charCodeAt(i) & 0xff); continue; }
    const n = x[++i];
    if (n === undefined) break;
    if (/[0-7]/.test(n)) {
      let oct = n;
      while (oct.length < 3 && /[0-7]/.test(x[i + 1] || '')) oct += x[++i];
      out.push(parseInt(oct, 8) & 0xff);
    } else if (n === 'n') out.push(10);
    else if (n === 'r') out.push(13);
    else if (n === 't') out.push(9);
    else if (n === 'b') out.push(8);
    else if (n === 'f') out.push(12);
    else if (n === '\r' || n === '\n') { if (n === '\r' && x[i + 1] === '\n') i++; }
    else out.push(n.charCodeAt(0) & 0xff);
  }
  return out;
}

function decode(codes: number[], cmap: CMap | undefined): string {
  if (!cmap) return String.fromCharCode(...codes.map(c => (c >= 0x80 && c < 0xa0 ? 0x20 : c)));
  let s = '';
  if (cmap.bytes === 2) {
    for (let i = 0; i + 1 < codes.length; i += 2) s += cmap.map.get((codes[i] << 8) | codes[i + 1]) ?? '';
  } else {
    for (const c of codes) s += cmap.map.get(c) ?? '';
  }
  return s;
}

function ref(body: string, key: string): number | null {
  const m = new RegExp('/' + key + '\\s+(\\d+)\\s+\\d+\\s+R').exec(body);
  return m ? +m[1] : null;
}

/** Un valor de diccionario que puede venir directo (`<< … >>`) o por referencia (`12 0 R`). */
function dictValue(objs: Map<number, PdfObject>, body: string, key: string): string {
  const r = ref(body, key);
  if (r !== null) return objs.get(r)?.body || '';
  const i = body.indexOf('/' + key);
  if (i < 0) return '';
  const open = body.indexOf('<<', i);
  if (open < 0) return '';
  let depth = 0;
  for (let j = open; j < body.length - 1; j++) {
    if (body[j] === '<' && body[j + 1] === '<') { depth++; j++; }
    else if (body[j] === '>' && body[j + 1] === '>') { depth--; j++; if (depth === 0) return body.slice(open + 2, j - 1); }
  }
  return '';
}

/** Los operadores de texto de un flujo de contenido, en orden. La fuente sigue vigente entre bloques (estado de texto del PDF). */
function showText(content: string, fonts: Map<string, CMap>, out: string[]): void {
  let font: string | null = null;
  const blocks = content.split(/\bBT\b/).slice(1);
  for (const block of blocks) {
    const body = block.split(/\bET\b/)[0];
    const parts: string[] = [];
    const re = /\/([^\s/\[\]()<>]+)\s+[-\d.]+\s+Tf|\(((?:\\[\s\S]|[^\\)])*)\)\s*(?:Tj|'|")|<([0-9A-Fa-f\s]*)>\s*(?:Tj|'|")|\[((?:\\[\s\S]|[^\]\\])*)\]\s*TJ|(T\*|Td|TD|Tm)\b/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(body))) {
      if (m[1]) { font = m[1]; continue; }
      if (m[5]) { if (parts.length && !parts[parts.length - 1].endsWith(' ')) parts.push(' '); continue; }
      const cmap = font ? fonts.get(font) : undefined;
      if (m[2] !== undefined) parts.push(decode(unescapeLiteral(m[2]), cmap));
      else if (m[3] !== undefined) parts.push(decode(hexToBytes(m[3]), cmap));
      else if (m[4] !== undefined) {
        const items = m[4].match(/\(((?:\\[\s\S]|[^\\)])*)\)|<([0-9A-Fa-f\s]*)>/g) || [];
        for (const it of items) {
          parts.push(it[0] === '(' ? decode(unescapeLiteral(it.slice(1, -1)), cmap) : decode(hexToBytes(it.slice(1, -1)), cmap));
        }
      }
    }
    const line = parts.join('').trim();
    if (line) out.push(line);
  }
}

/** El texto de un PDF, una línea por bloque de texto. '' si no tiene (escaneado) o no se pudo leer. */
export async function pdfText(bytes: Uint8Array): Promise<string> {
  const bin = toBinary(bytes);
  if (!bin.startsWith('%PDF')) return '';
  const objs = await readObjects(bin);
  const out: string[] = [];
  const nums = Array.from(objs.keys()).sort((a, b) => a - b);
  for (const n of nums) {
    const page = objs.get(n)!.body;
    if (!/\/Type\s*\/Page(?![a-zA-Z])/.test(page)) continue;
    const res = dictValue(objs, page, 'Resources');
    const fontDict = dictValue(objs, res, 'Font');
    const fonts = new Map<string, CMap>();
    const fre = /\/([^\s/\[\]()<>]+)\s+(\d+)\s+\d+\s+R/g;
    let fm: RegExpExecArray | null;
    while ((fm = fre.exec(fontDict))) {
      const font = objs.get(+fm[2])?.body || '';
      const tu = ref(font, 'ToUnicode');
      if (tu === null) continue;
      const cm = await streamOf(objs.get(tu)?.body || '');
      if (cm) fonts.set(fm[1], parseCMap(cm));
    }
    const contents = /\/Contents\s*(\[[^\]]*\]|\d+\s+\d+\s+R)/.exec(page);
    const refs = contents ? (contents[1].match(/(\d+)\s+\d+\s+R/g) || []).map(x => parseInt(x, 10)) : [];
    let content = '';
    for (const r of refs) content += ((await streamOf(objs.get(r)?.body || '')) || '') + '\n';
    showText(content, fonts, out);
  }
  return out.join('\n');
}
