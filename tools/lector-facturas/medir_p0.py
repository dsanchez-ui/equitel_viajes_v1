"""Mide el lector de facturas contra lo que el área de compras escribió a mano (plan de lectura de facturas, §5).

Uso (desde la raíz del repo; -E -P porque openpyxl está en el site del usuario):
  python3 -E -P tools/lector-facturas/medir_p0.py --base "/ruta/exportación.xlsx" --salida /ruta/fuera/del/repo [--n 60] [--semilla 7]
      [--google ~/Documents/VSC/AgentTest/ReporteDiario/herramientas]

- Toma de la exportación las facturas de Aviatur ya escritas cuyo PDF está en SOPORTES (JSON) con el mismo número.
- Baja cada PDF con la clase Google() del reporte diario (token de SOLO LECTURA de David, regla global de ~/.claude/CLAUDE.md),
  a --salida, que debe quedar FUERA del repositorio: las facturas traen nombres y cédulas. Si el PDF ya está, no lo baja.
- Lo lee con prototipo_lector.py y compara total y reparto (regla A y regla B) con lo escrito. Imprime solo IDs y cifras.
"""
import argparse, collections, importlib.util, json, pathlib, random, re, sys

AQUI = pathlib.Path(__file__).resolve().parent
REPO = AQUI.parent.parent


def cargar(nombre, ruta):
    spec = importlib.util.spec_from_file_location(nombre, ruta)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def num(v):
    if v in (None, ''):
        return None
    if isinstance(v, (int, float)):
        return round(float(v))
    s = re.sub(r'[^\d]', '', str(v))
    return int(s) if s else None


ESPACIOS = [('# DE FACTURA', 'FECHA DE FACTURA', 'VALOR PAGADO A AEROLINEA Y/O HOTEL', 'VALOR PAGADO A AVIATUR Y/O IVA', 'TOTAL FACTURA')] + [
    (f'FACTURA {k}', f'FECHA FACTURA {k}', f'VALOR FACTURA {k}', f'IVA FACTURA {k}', f'TOTAL FACTURA {k}') for k in range(2, 7)]


def facturas_escritas(base):
    import openpyxl
    wb = openpyxl.load_workbook(base, read_only=True, data_only=True)
    filas = list(wb['Nueva Base Solicitudes'].iter_rows(values_only=True))
    hdr = filas[0]
    H = {h: i for i, h in enumerate(hdr) if h}
    out = []
    for r in filas[1:]:
        if not r[0] or not r[H['SOPORTES (JSON)']]:
            continue
        try:
            archivos = json.loads(r[H['SOPORTES (JSON)']]).get('files', [])
        except ValueError:
            continue
        pdfs = {re.sub(r'\.pdf$', '', f.get('name', '')): f.get('id') for f in archivos if not f.get('isReservation')}
        for k, (no, fe, va, iv, to) in enumerate(ESPACIOS, 1):
            n = re.sub(r'\.0$', '', str(r[H[no]] or '').strip())
            v, i, t = num(r[H[va]]), num(r[H[iv]]), num(r[H[to]])
            if not re.fullmatch(r'(245|164|199)\d{6}', n) or v is None or t is None or n not in pdfs:
                continue
            f = r[H[fe]]
            out.append({'req': r[0], 'espacio': k, 'factura': n, 'fecha': f.strftime('%Y-%m-%d') if hasattr(f, 'strftime') else str(f or ''),
                        'valor': v, 'iva': i or 0, 'total': t, 'fileId': pdfs[n]})
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--base', required=True)
    ap.add_argument('--salida', required=True)
    ap.add_argument('--n', type=int, default=0, help='cuántas facturas al azar (0 = todas)')
    ap.add_argument('--semilla', type=int, default=7)
    ap.add_argument('--google', default=str(pathlib.Path('~/Documents/VSC/AgentTest/ReporteDiario/herramientas').expanduser()))
    a = ap.parse_args()
    salida = pathlib.Path(a.salida).expanduser().resolve()
    if salida == REPO or REPO in salida.parents:
        sys.exit('La carpeta de salida debe quedar FUERA del repositorio: las facturas traen nombres y cédulas.')
    salida.mkdir(parents=True, exist_ok=True)

    lector = cargar('prototipo_lector', AQUI / 'prototipo_lector.py')
    lista = facturas_escritas(a.base)
    if a.n:
        random.seed(a.semilla)
        lista = random.sample(lista, min(a.n, len(lista)))
    print(f'{len(lista)} facturas de Aviatur escritas con su PDF')

    faltan = [x for x in lista if not (salida / (x['fileId'] + '.pdf')).exists()]
    if faltan:
        sys.path.insert(0, a.google)
        Google = cargar('google_lectura', pathlib.Path(a.google) / 'google_lectura.py').Google
        g = Google()
        for x in faltan:
            try:
                b = g._get(f"https://www.googleapis.com/drive/v3/files/{x['fileId']}", {'alt': 'media', 'supportsAllDrives': 'true'}, crudo=True)
                (salida / (x['fileId'] + '.pdf')).write_bytes(b)
            except Exception as e:  # noqa: BLE001 - se informa y se sigue
                print('no se pudo bajar', x['req'], x['espacio'], str(e)[:80])

    res = collections.Counter()
    distintas = []
    for x in lista:
        p = salida / (x['fileId'] + '.pdf')
        if not p.exists():
            res['sin PDF'] += 1
            continue
        r = lector.leer_aviatur(lector.texto(str(p)))
        if r.get('error'):
            res['no leída'] += 1
            distintas.append((x['req'], x['espacio'], 'no leída', r['error']))
            continue
        if abs(r['total'] - x['total']) > 1:
            e = 'otro total'
        elif abs(r['reglaA']['valor'] - x['valor']) <= 1:
            e = 'igual · regla A'
        elif abs(r['reglaB']['valor'] - x['valor']) <= 1:
            e = 'igual · regla B'
        else:
            e = 'mismo total, otro reparto'
        res[e] += 1
        res['(el desglose por conceptos suma el total)' if r.get('cuadra') else '(el desglose por conceptos NO suma el total)'] += 1
        if not e.startswith('igual'):
            distintas.append((x['req'], x['espacio'], e, {'escrito': (x['valor'], x['iva'], x['total']),
                                                          'leído A': tuple(r['reglaA'].values()), 'líneas': [l['tipo'] for l in r['lineas']]}))
    for k, v in res.most_common():
        print(f'{v:5d}  {k}')
    print()
    for d in distintas:
        print(d)


if __name__ == '__main__':
    main()
