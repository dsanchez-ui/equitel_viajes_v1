"""Etapa 2 de #A143: ¿a qué solicitud corresponde cada factura de la carpeta de Aviatur? Mide el método contra lo que ya asoció Laura.

Uso (solo lectura, con el token del reporte diario de David):
  python3 -E -P tools/lector-facturas/medir_asociacion.py --salida /ruta/fuera/del/repo [--google <ReporteDiario/herramientas>]

1. Lista la carpeta «Facturas Aviatur» que compartió Laura (solo nombres) y baja los PDF a --salida (si ya están, no los baja).
   El 11-dic eran 451 PDF y 46 MB.
2. Saca el texto con el lector de la app (texto-pdf.cjs).
3. Lee de la hoja de producción solo las columnas que hacen falta (reserva, cédulas, fechas, estado, números de factura).
4. Propone la solicitud de cada factura con la regla de la app (utils/invoiceMatch.ts, vía asociar-ts.cjs) y la compara con la que
   escribió Laura (el número de factura en la hoja). También cuenta en cuántas difiere del prototipo en Python de este archivo.

Imprime solo conteos y números de solicitud. --salida debe quedar FUERA del repositorio: las facturas traen nombres y cédulas.
"""
import argparse, collections, datetime, json, os, pathlib, re, subprocess, sys
from concurrent.futures import ThreadPoolExecutor

REPO = pathlib.Path(__file__).resolve().parents[2]
CARPETA = '1zJifr2CcCpmf4uVCaP5Yb3YfupahJ-HI'   # «Facturas Aviatur» (2026 / AVIATUR S.A.S / mes / empresa / día)
VIVA = ('RESERVADO', 'PROCESADO', 'APROBADO')
TOK = re.compile(r'[A-Z0-9]{5,}')


def listar(g):
    info, pend, archivos = {CARPETA: ''}, [CARPETA], []
    while pend:
        lote, pend = pend[:40], pend[40:]
        q = '(' + ' or '.join(f"'{p}' in parents" for p in lote) + ') and trashed = false'
        for h in g.buscar(q, 'id,name,mimeType,size,createdTime,parents', n=5000):
            par = [p for p in h.get('parents', []) if p in info][0]
            ruta = info[par] + '/' + h['name']
            if h['mimeType'].endswith('folder'):
                info[h['id']] = ruta
                pend.append(h['id'])
            else:
                archivos.append({**h, 'path': ruta})
    return archivos


def bajar(g, a, salida):
    """Baja un PDF si no está. Con la red lenta un archivo puede fallar: se omite y la medición sigue (devuelve False)."""
    dest = salida / (a['id'] + '.pdf')
    if dest.exists():
        return True
    try:
        b = g._get(f"https://www.googleapis.com/drive/v3/files/{a['id']}", {'alt': 'media', 'supportsAllDrives': 'true'}, crudo=True)
    except Exception:
        return False
    dest.write_bytes(b)
    return True


def hoja(g):
    hid = [f['id'] for f in g.buscar("mimeType='application/vnd.google-apps.spreadsheet' and trashed=false and name='Sistema Tiquetes Equitel V2'", 'id,name', n=2)][0]
    hdr = g.valores_hoja(hid, "'Nueva Base Solicitudes'!1:1")[0]
    H = {h.strip(): i for i, h in enumerate(hdr) if h.strip()}

    def letra(i):
        s, n = '', i + 1
        while n:
            n, r = divmod(n - 1, 26)
            s = chr(65 + r) + s
        return s
    nombres = ['ID RESPUESTA', 'STATUS', 'No RESERVA', 'FECHA IDA', 'FECHA VUELTA', 'FECHA DE COMPRA DE TIQUETE', '# DE FACTURA'] + \
        ['FACTURA %d' % n for n in range(2, 7)] + ['CÉDULA PERSONA %d' % i for i in range(1, 6)]
    cols = {k: [x[0] if x else '' for x in g.valores_hoja(hid, f"'Nueva Base Solicitudes'!{letra(H[k])}2:{letra(H[k])}")] for k in nombres if k in H}
    n = len(cols['ID RESPUESTA'])
    return [{k: (v[j] if j < len(v) else '') for k, v in cols.items()} for j in range(n)]


def fecha(s):
    s = str(s or '').strip()
    m = re.match(r'(\d{1,2})/(\d{1,2})/(\d{4})', s)
    if m:
        return datetime.date(int(m.group(3)), int(m.group(2)), int(m.group(1)))
    m = re.match(r'(\d{4})-(\d{2})-(\d{2})', s)
    return datetime.date(int(m.group(1)), int(m.group(2)), int(m.group(3))) if m else None


def clave(n):
    return re.sub(r'[^0-9A-Z]', '', re.sub(r'\.0$', '', str(n or '').strip()).upper())


def solicitudes(filas):
    digitos = lambda s: re.sub(r'\D', '', str(s or ''))
    req = {}
    for f in filas:
        if not f.get('ID RESPUESTA'):
            continue
        # Lo que escribe Laura en «No RESERVA»: PNR (6 letras y números), localizador NDC de LATAM (LA0354697OYRE) y voucher del hotel.
        toks = set(t for t in TOK.findall(str(f.get('No RESERVA') or '').upper()) if not t.isalpha() or len(t) == 6)
        ida = fecha(f.get('FECHA IDA'))
        req[f['ID RESPUESTA']] = {'raw_res': str(f.get('No RESERVA') or ''), 'toks': toks, 'ced': set(digitos(f.get('CÉDULA PERSONA %d' % i)) for i in range(1, 6)) - {''},
                                  'ida': ida, 'vue': fecha(f.get('FECHA VUELTA')) or ida, 'status': f.get('STATUS'),
                                  'compra': fecha(f.get('FECHA DE COMPRA DE TIQUETE'))}
    return req


def proponer(req, texto, emitida):
    """La regla que usaría la plataforma. 1) el código de reserva o el voucher de la factura está en «No RESERVA»;
    2) si no, la cédula de un pasajero y las fechas (estadía del hotel, o compra y viaje cerca de la fecha de la factura)."""
    T = texto.upper()
    codigos = set(re.findall(r'RESERVA:\s*([A-Z0-9]{5,})', T)) | set(re.findall(r'VOUCHER\s*:\s*(\d{5,})', T)) \
        | set(a + b for a, b in re.findall(r'RESERVA:\s*([A-Z]{2}\d{7})\s+([A-Z]{4})\b', T))
    c1 = [r for r, x in req.items() if codigos & x['toks'] and x['status'] in VIVA]
    if c1:
        return 'reserva', c1
    ceds = set(re.findall(r'CC\.?\s*(\d{6,10})\b', T)) | set(re.findall(r'\(CC\)\s*(\d{6,10})', T)) | set(re.findall(r'TQ:\s*(\d{6,10})', T))
    ent = re.search(r'ENTRADA: (\d+)/ ?(\d+) ?/(\d{4})', T)
    ref = datetime.date(int(ent.group(3)), int(ent.group(2)), int(ent.group(1))) if ent else None
    dia = datetime.timedelta(days=1)
    c2 = []
    for r, x in req.items():
        if x['status'] not in VIVA or not (ceds & x['ced']) or not x['ida']:
            continue
        if ref:
            ok = x['ida'] - 2 * dia <= ref <= x['vue'] + dia
        else:
            ok = bool(emitida) and x['ida'] - 45 * dia <= emitida <= x['vue'] + 20 * dia and (not x['compra'] or abs((emitida - x['compra']).days) <= 20)
        if ok:
            c2.append(r)
    if len(c2) > 1 and ref:
        dist = lambda r: abs((req[r]['ida'] - ref).days)
        m = min(dist(r) for r in c2)
        if sum(1 for r in c2 if dist(r) == m) == 1:
            c2 = [r for r in c2 if dist(r) == m]
    if len(c2) > 1 and emitida:
        dist = lambda r: abs(((req[r]['compra'] or req[r]['ida']) - emitida).days)
        m = min(dist(r) for r in c2)
        if sum(1 for r in c2 if dist(r) == m) == 1:
            c2 = [r for r in c2 if dist(r) == m]
    return ('cedula+fechas', c2) if c2 else ('ninguna', [])


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--salida', required=True)
    ap.add_argument('--google', default=str(REPO.parent / 'ReporteDiario' / 'herramientas'))
    ap.add_argument('--sin-bajar', action='store_true', help='medir solo con los PDF que ya están en --salida')
    a = ap.parse_args()
    salida = pathlib.Path(a.salida).expanduser().resolve()
    if salida == REPO or REPO in salida.parents:
        sys.exit('La carpeta de salida debe quedar FUERA del repositorio: las facturas traen nombres y cédulas.')
    salida.mkdir(parents=True, exist_ok=True)
    sys.path.insert(0, a.google)
    from google_lectura import Google
    g = Google()

    archivos = listar(g)
    pdfs = [x for x in archivos if x['name'].lower().endswith('.pdf')]
    print('PDF en la carpeta:', len(pdfs), '·', round(sum(int(x.get('size', 0)) for x in pdfs) / 1e6, 1), 'MB', flush=True)
    if not a.sin_bajar:
        with ThreadPoolExecutor(8) as ex:
            fallas = list(ex.map(lambda x: bajar(g, x, salida), pdfs)).count(False)
        if fallas:
            print('No se pudieron bajar', fallas, '(se miden las demás; repetir para completarlas)', flush=True)
    pdfs = [x for x in pdfs if (salida / (x['id'] + '.pdf')).exists()]
    print('Se miden', len(pdfs), 'PDF', flush=True)
    json.dump(archivos, open(salida / 'archivos.json', 'w'))
    subprocess.run(['node', str(REPO / 'tools/lector-facturas/texto-pdf.cjs'), str(salida), str(salida / 'textos.json')], check=True)
    textos = json.load(open(salida / 'textos.json'))

    filas = hoja(g)
    verdad = collections.defaultdict(set)
    for f in filas:
        for k in ['# DE FACTURA'] + ['FACTURA %d' % n for n in range(2, 7)]:
            if clave(f.get(k)):
                verdad[clave(f.get(k))].add(f['ID RESPUESTA'])
    req = solicitudes(filas)
    # La regla de la app (utils/invoiceMatch.ts), con las mismas solicitudes.
    iso = lambda d: d.isoformat() if d else ''
    json.dump([{'requestId': r, 'status': x['status'], 'reservationNumber': x['raw_res'], 'cedulas': sorted(x['ced']), 'departureDate': iso(x['ida']),
                'returnDate': iso(x['vue']), 'purchaseDate': iso(x['compra'])} for r, x in req.items()], open(salida / 'solicitudes.json', 'w'))
    subprocess.run(['node', str(REPO / 'tools/lector-facturas/asociar-ts.cjs'), str(salida / 'textos.json'), str(salida / 'solicitudes.json'),
                    str(salida / 'propuestas.json')], check=True)
    app = json.load(open(salida / 'propuestas.json'))
    VIA = {'reserva': 'reserva', 'cedula': 'cedula+fechas', 'ninguna': 'ninguna'}

    res = collections.Counter()
    distintas = 0
    for x in pdfs:
        t = textos.get(x['id'] + '.pdf', {})
        num = t.get('number') or clave(x['name'].rsplit('.', 1)[0])
        via_py, cand_py = proponer(req, t.get('text', ''), fecha(t.get('date')))
        a = app.get(x['id'] + '.pdf', {'via': 'ninguna', 'candidates': []})
        via, cand = VIA[a['via']], a['candidates']
        if (via, sorted(cand)) != (via_py, sorted(cand_py)):
            distintas += 1
        tv = verdad.get(num, set())
        if not tv:
            estado = 'Laura aún no la registra'
        elif not cand:
            estado = 'no propone'
        elif len(cand) == 1 and cand[0] in tv:
            estado = 'acierta'
        elif len(cand) > 1 and tv & set(cand):
            estado = 'varias, con la correcta'
        else:
            estado = 'SE EQUIVOCA'
        prov = 'Aviatur' if '/AVIATUR' in x['path'] else 'otro proveedor'
        res[(prov, via, estado)] += 1
    for k, n in sorted(res.items()):
        print(' · '.join(k), n)
    print('Propuestas distintas entre la app y el prototipo en Python:', distintas)


if __name__ == '__main__':
    main()
