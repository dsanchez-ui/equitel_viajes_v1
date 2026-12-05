"""Prototipo del lector de facturas (plan de lectura de facturas, 4-dic-2026). Solo para medir; la app lo hará en TypeScript.

Uso:  python3 -I tools/lector-facturas/prototipo_lector.py factura.pdf [otra.pdf ...]
Saca el texto del PDF sin librerías (flujos FlateDecode + la tabla ToUnicode de cada fuente, por página: lo mismo que
hará el navegador con DecompressionStream) y, si es de Aviatur, el número, la fecha, el total, el desglose por conceptos (lo que
decidió David el 4-dic: valor, IVA, tasas e impuestos, cargo de Aviatur y su IVA; `cuadra` dice si suman el total) y el reparto
con las dos reglas que ha usado el área de compras:
  regla A: valor = tarifa de la aerolínea o valor del hotel; lo demás (IVA, tasas, cargo de Aviatur y su IVA) en la otra columna
  regla B: valor = lo de la regla A + el cargo de Aviatur
Las facturas reales NO van al repositorio (traen nombres y cédulas).
"""
import json, re, sys, zlib

def _objs(b):
    o = {}
    for m in re.finditer(rb'(\d+)\s+0\s+obj(.*?)endobj', b, re.S):
        o[int(m.group(1))] = m.group(2)
    return o

def _stream(body):
    m = re.search(rb'stream\r?\n', body)
    if not m: return None
    raw = body[m.end():]
    raw = raw[:raw.rfind(b'endstream')]
    if b'FlateDecode' in body[:m.start()]:
        try: return zlib.decompressobj().decompress(raw)
        except Exception: return None
    return raw

def _cmap(s):
    mp = {}
    for blk in re.findall(rb'beginbfchar(.*?)endbfchar', s, re.S):
        for a, u in re.findall(rb'<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>', blk):
            mp[int(a, 16)] = bytes.fromhex(u.decode()).decode('utf-16-be', 'replace')
    for blk in re.findall(rb'beginbfrange(.*?)endbfrange', s, re.S):
        for a, z, u in re.findall(rb'<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>', blk):
            a, z, u0 = int(a, 16), int(z, 16), int(u, 16)
            for k in range(a, z + 1): mp[k] = chr(u0 + k - a)
    return mp

def _unesc(x):
    x = re.sub(rb'\\([0-7]{1,3})', lambda q: bytes([int(q.group(1), 8) & 255]), x)
    return re.sub(rb'\\(.)', rb'\1', x, flags=re.S)

def _deref(objs, body, key):
    m = re.search(rb'/' + key + rb'\s+(\d+)\s+0\s+R', body)
    if m: return objs.get(int(m.group(1)), b'')
    m = re.search(rb'/' + key + rb'\s*<<(.*?)>>', body, re.S)
    return m.group(1) if m else b''

def _show(seg, fonts, parts, st):
    cur = st.get('f')
    for t in re.finditer(rb'/([\w.+-]+)\s+[\d.]+\s+Tf|\(((?:\\.|[^\\)])*)\)\s*Tj|\[((?:\\.|[^\]\\])*)\]\s*TJ|(T\*|Td|TD|Tm)', seg, re.S):
        if t.group(1): cur = st['f'] = t.group(1); continue
        if t.group(4):
            if parts and not parts[-1].endswith(' '): parts.append(' ')
            continue
        chunks = [t.group(2)] if t.group(2) is not None else re.findall(rb'\(((?:\\.|[^\\)])*)\)', t.group(3))
        cm = fonts.get(cur)
        for c in chunks:
            raw = _unesc(c)
            parts.append(''.join(cm.get(ch, '') for ch in raw) if cm else raw.decode('cp1252', 'replace'))

def texto(path):
    b = open(path, 'rb').read()
    objs = _objs(b)
    out = []
    for n in sorted(objs):
        body = objs[n]
        if not re.search(rb'/Type\s*/Page\b(?!s)', body): continue
        res = _deref(objs, body, b'Resources') or b''
        fd = _deref(objs, res, b'Font')
        fonts = {}
        for name, ref in re.findall(rb'/([\w.+-]+)\s+(\d+)\s+0\s+R', fd):
            fo = objs.get(int(ref), b'')
            tu = re.search(rb'/ToUnicode\s+(\d+)\s+0\s+R', fo)
            if tu:
                st = _stream(objs.get(int(tu.group(1)), b''))
                if st: fonts[name] = _cmap(st)
        cm = re.search(rb'/Contents\s*(\[[^\]]*\]|\d+\s+0\s+R)', body)
        refs = [int(x) for x in re.findall(rb'(\d+)\s+0\s+R', cm.group(1))] if cm else []
        for r in refs:
            st = _stream(objs.get(r, b''))
            if not st: continue
            estado = {}
            for bt in re.finditer(rb'BT(.*?)ET', st, re.S):
                parts = []
                _show(bt.group(1), fonts, parts, estado)
                if parts: out.append(''.join(parts).strip())
    return '\n'.join(out)

AMT = r'(\d{1,3}(?:\.\d{3})*,\d{2})'
MES = {'ene': 1, 'feb': 2, 'mar': 3, 'abr': 4, 'may': 5, 'jun': 6, 'jul': 7, 'ago': 8, 'sept': 9, 'sep': 9, 'oct': 10, 'nov': 11, 'dic': 12}

def pesos(s):
    return round(float(s.replace('.', '').replace(',', '.')))

def leer_aviatur(t):
    if 'AVIATUR' not in t or 'Linea No.' not in t:
        return {'error': 'no es una factura de Aviatur'}
    r = {}
    m = re.search(r'\b(245|164|199)-(\d{6})\b', t)
    r['numero'] = (m.group(1) + m.group(2)) if m else None
    m = re.search(r'Fecha Expedición\s+(\d{1,2})/(\d{1,2})/(\d{4})', t)
    if m:
        r['fecha'] = f'{m.group(3)}-{int(m.group(2)):02d}-{int(m.group(1)):02d}'
    else:
        m = re.search(r'Valor\s+(\d{1,2})([a-z]+)\.(\d{4})', t)
        r['fecha'] = f'{m.group(3)}-{MES[m.group(2)]:02d}-{int(m.group(1)):02d}' if m and m.group(2) in MES else None
    m = re.search(r'Total Factura\s*:\s*\n?\s*' + AMT, t)
    r['total'] = pesos(m.group(1)) if m else None
    base = cargo = iva = tasas = iva_cargo = 0
    lineas = []
    for b in t.split('Linea No.')[1:]:
        b = b.split('Total Factura')[0]
        es_cargo = 'CAT Resoluci' in b
        tipo = None
        for ln in b.split('\n'):
            m = re.match(r'\s*' + AMT + r'\s+(.*?)\s*:\s*(?:' + AMT + r')?\s*$', ln)
            if not m:
                continue
            v, rotulo = pesos(m.group(1)), m.group(2)
            if rotulo.startswith('Venta a Nombre'):
                continue
            if tipo is None and re.search(r'\b(Tarifa|Valor)$', rotulo):
                tipo = 'cargo' if es_cargo else ('hotel' if rotulo.endswith('Valor') else 'aereo')
                lineas.append({'tipo': tipo, 'base': v, 'usd': 'Tarifa US' in ln})
                if es_cargo: cargo += v
                else: base += v
            elif tipo and rotulo.startswith('IVA'):
                if es_cargo: iva_cargo += v
                else: iva += v
            elif tipo:
                tasas += v  # Tasa Aeroportuaria, Otros Impuestos y cualquier otro concepto de la línea
    if not r['total'] or not lineas:
        return dict(r, error='no se encontró el total o las líneas')
    r['lineas'] = lineas
    # Decisión de David (4-dic): los conceptos por separado. El valor es la tarifa o el valor del hotel; la columna de siempre
    # suma todo lo demás, y las cuatro del desglose dicen de qué está hecha. Si los conceptos no suman el total, no se propone nada.
    r['desglose'] = {'valor': base, 'iva': iva, 'tasas_e_impuestos': tasas, 'cargo_aviatur': cargo, 'iva_cargo_aviatur': iva_cargo,
                     'iva_y_otros': r['total'] - base, 'total': r['total']}
    r['cuadra'] = abs(base + iva + tasas + cargo + iva_cargo - r['total']) <= 1
    r['reglaA'] = {'valor': base, 'iva_y_otros': r['total'] - base, 'total': r['total']}
    r['reglaB'] = {'valor': base + cargo, 'iva_y_otros': r['total'] - base - cargo, 'total': r['total']}
    return r

if __name__ == '__main__':
    for p in sys.argv[1:]:
        print(p, json.dumps(leer_aviatur(texto(p)), ensure_ascii=False))
