# Migración y trabajo alternando entre máquinas

Cómo levantar este proyecto en una máquina nueva (Linux, macOS o Windows) y cómo
alternar entre varias sin perder trabajo ni contexto.

**Contexto:** el proyecto se desarrolla alternando entre un Mac (Apple Silicon) y
un PC Linux. El código y la documentación viajan por git; los secretos y las
dependencias, no.

---

## 0. Puesta a punto del Mac — **Hecho (20-nov-2026)**

> **Agente que trabaja en el Mac (macOS): haz esto antes de cualquier otra tarea** y cuéntale a David qué
> hiciste y qué le toca a él. Cuando todo esté hecho, cambia «Estado» por la fecha y pásalo a «Hecho» en el
> «Para retomar» de `CLAUDE.md`. Ese cambio es solo de documentos, pero subirlo a `main` despliega: avísale
> a David antes del push.

**Estado: hecho el 20-nov-2026.** Node 24.22.1 (Homebrew), `npm ci` y `npm run verify` en verde,
`npm audit --omit=dev` sin vulnerabilidades, `ssh -T git@github.com` saluda a `dsanchez-ui`, y el
`~/.claude/CLAUDE.md` del Mac ya tiene el bloque de abajo y la regla del correo con su candado.
El PC Linux está al día desde el 22-oct.

**Lo que sigue siendo de David** (pide su contraseña, no lo hace el agente): las actualizaciones del
sistema (Configuración → General → Actualización de software) y `brew update && brew upgrade`. La línea
«Última revisión» del bloque de abajo sigue en *pendiente desde el 22-oct-2026* hasta que él las corra.

1. **Node 24.22.1 o más nueva en la línea 24** (revisión de seguridad del 22-oct,
   [docs/SEGURIDAD_22OCT.md](docs/SEGURIDAD_22OCT.md)). Node 20 ya no recibe correcciones y la de octubre
   trae 10 fallas de seguridad. `node --version` lo dice; `which node` dice con qué se instaló (Homebrew,
   nvm o el instalador de nodejs.org). Se actualiza con ese mismo gestor. Si pide la contraseña, lo hace David.
2. Con Node 24 (que trae npm 11): `git pull`, `rm -rf node_modules && npm ci` y `npm run verify` en verde.
3. `ssh -T git@github.com` debe saludar a `dsanchez-ui` (sección 6: se sube por SSH, sin tokens).
4. **Recordatorio para todos los proyectos del Mac.** Copia el bloque de abajo **al final** del
   `~/.claude/CLAUDE.md` del Mac (créalo si no existe; no borres ni cambies lo que ya tenga). Ese archivo lo
   leen los agentes de **todos** los proyectos de ese equipo; el de este repo solo lo lee el de este proyecto.
5. Si el `~/.claude/CLAUDE.md` del Mac no tiene la regla del correo de David (ningún agente envía correos,
   28-sep-2026), díselo: en el PC Linux esa regla tiene un candado (`~/.claude/hooks/bloquear-correo.py`)
   que no viaja con git. Desde el 4-nov hay **un solo candado para los dos equipos**: la versión unida quedó
   en el bucket de documentos de EquiHub, carpeta `relevo-agente-4nov/unificado-4nov/`. Instalarlo lo decide
   David; el agente no lo instala, no lo edita ni lo desactiva por su cuenta.

```markdown
## Equipo al día (todos los proyectos de este Mac; David, 22-oct-2026)

David quiere que cada agente le recuerde mantener el equipo al día, no solo su proyecto.

- **Al empezar una sesión**, mira la línea «Última revisión» de abajo. Si tiene más de 30 días o dice
  «pendiente», díselo a David en una línea antes de seguir. No lo hagas tú: varias cosas piden su contraseña.
- **Qué se revisa:**
  - Sistema: Configuración del Sistema → General → Actualización de software; con Homebrew, también
    `brew update && brew upgrade`.
  - Node en una línea con soporte: hoy la 24, 24.22.1 o más nueva (`node --version`).
  - Python, si se instaló aparte (Homebrew o python.org): 3.14.9 o 3.13.17 o más nuevas (`python3 --version`).
  - git por SSH, sin tokens en los remotos (`git remote -v`).
  - En cada proyecto, que su agente revise sus dependencias (`npm audit`) y el Node de su imagen o servidor,
    sin instalar versiones publicadas hace menos de dos semanas.
- Cuando David diga que ya lo hizo, actualiza la fecha.

**Última revisión:** pendiente desde el 22-oct-2026 (Node 24 y actualizaciones del sistema).
```

---

## 1. Instalación en una máquina nueva

### Requisitos

| Herramienta | Versión | Para qué |
|---|---|---|
| Node.js | **24 LTS** (24.22.1 o más nueva en la línea 24); la misma que el Dockerfile. Node 20 ya no tiene soporte ni correcciones de seguridad (revisión del 22-oct-2026, [docs/SEGURIDAD_22OCT.md](docs/SEGURIDAD_22OCT.md)) | Build y dev server |
| npm | 11 (viene con Node 24). Si `npm install` avisa de scripts de instalación sin aprobar, solo `esbuild` debe estarlo (`"allowScripts"` en package.json) | Dependencias |
| git | cualquiera reciente | — |
| Google Chrome | opcional | `npm run build:guia` (PDF de las guías) y capturas del entorno de prueba |
| Python 3 + `openpyxl` | opcional | `npm run prueba:local` (lee la exportación `.xlsx`) y para leer una exportación con un script (`python3 -E -P`) |
| `gcloud` | opcional, solo lectura | Ver si el push quedó desplegado: `gcloud builds list --project gen-lang-client-0192295875 --limit 1` (sin `--region`: el activador es global). Cuenta `dsanchez@equitel.com.co`; no hay proyecto por defecto |

Mantén **la misma versión mayor de npm en todas las máquinas**. Si no, el
`package-lock.json` sufre cambios de ida y vuelta (ver Problemas típicos).

### Pasos

```bash
# 1. Clonar
git clone <url-del-repo> equitel_viajes_v1
cd equitel_viajes_v1

# 2. Copiar los secretos A MANO (no vienen en git — ver sección 2)
#    .env  y  .env.local

# 3. Instalar dependencias — SIEMPRE en la máquina destino, nunca copiadas
npm ci           # exacto al package-lock.json (npm install si se cambian dependencias)

# 4. Verificar que todo está sano
npm run verify

# 5. Levantar
npm run dev      # http://localhost:3000
```

`npm run verify` debe terminar en verde. Corre el typecheck de TypeScript, la sintaxis del backend (`Code.gs`, el JS
de `server/*.html` y `Rastreo.gs`), unas 25 pruebas de reglas (`tools/check-*.cjs`, cada una con el `Code.gs` real
sobre una hoja simulada: OT, fechas, costos, tarifa, CFO, cambios de viaje, aprobaciones, medición del uso…), que lo
publicado en `public/manuales/` sea lo de `docs/`, el build de producción y que la app sea un solo archivo JavaScript.

**Lo que no se prueba en el Mac porque no viaja:** la exportación de la hoja (datos personales) para
`npm run prueba:local`. Se descarga de nuevo desde Sheets en ese equipo (sección 2).

---

## 2. Archivos que NO viajan con git — copiar a mano

Estos están en `.gitignore` a propósito y hay que llevarlos manualmente
(USB, gestor de contraseñas, canal seguro — **no** por chat ni correo):

| Archivo | Para qué sirve | ¿Obligatorio? |
|---|---|---|
| `.env` | `VITE_API_BASE_URL` apuntando al deployment de **producción** de Apps Script | Recomendado |
| `.env.local` | Igual, pero apuntando al deployment de **prueba**. **Le gana a `.env` en `npm run dev`.** | Recomendado para desarrollar |

Si no copias ninguno, la app **igual funciona**: `constants.ts` trae como default
la URL de producción, que es un endpoint público de Apps Script y no es un secreto.
El riesgo de no copiar `.env.local` es el contrario: **desarrollarías contra
producción sin darte cuenta.** Cópialo.

Hay un `.env.example` en el repo con el formato esperado.

**Comparador de precios (opcional, solo para pruebas locales con `buscar.cjs`):**

| Archivo | Qué es | Cómo tenerlo en la otra máquina |
|---|---|---|
| `tools/comparador-precios/.serpapi-key` | Clave de SerpApi para el comando local | **No copiarla:** `node tools/comparador-precios/buscar.cjs --configurar` la pide sin mostrarla y la guarda con permisos solo para ti. |
| `resultados-comparador/` | Resultados de pruebas locales (p. ej. la del 6-oct) | Solo si se necesitan; se pueden regenerar con `buscar.cjs` (gastan búsquedas). |

El rastreo automático (#A84) no necesita nada en la máquina: vive en su propio proyecto de
Apps Script, con la clave en sus propiedades.

**Entorno de prueba local (`npm run prueba:local`):** la exportación `.xlsx` de la hoja **no se copia**
entre equipos (trae datos personales). En cada máquina se descarga de nuevo desde Sheets (Archivo →
Descargar → Microsoft Excel). Además pide Python 3 con `openpyxl`. Ver
[tools/entorno-prueba/README.md](tools/entorno-prueba/README.md).

### Lo que NO se copia entre máquinas (se regenera)

| Carpeta | Por qué |
|---|---|
| `node_modules/` | Contiene **binarios nativos por sistema operativo y arquitectura** (`@rollup`, `@esbuild`, `lightningcss`, `@tailwindcss/oxide`). Copiar la carpeta del Mac a Linux rompe el build. Siempre `npm install`. |
| `dist/` | Artefacto de build. Se regenera con `npm run build`. |
| `.claude/` | Configuración local de Claude Code, incluidos los permisos. Se regenera sola. |

### Lo que no viaja y no se puede copiar

La **memoria local de Claude Code** (fuera del repo) es por máquina. Por eso todo
lo importante vive en [CLAUDE.md](CLAUDE.md) y [BUG_REPORT.md](BUG_REPORT.md), que
sí están versionados. **Si aprendes algo que valga la pena recordar, escríbelo ahí,
no lo dejes solo en la memoria local.**

---

## 3. Regla de alternancia entre máquinas

> **Al terminar en una máquina: actualizar el traspaso, commit + push.**
> **Al empezar en la otra: `git pull` antes de tocar nada.**

El traspaso es la sección **«Para retomar»** de [CLAUDE.md](CLAUDE.md): en qué quedó cada frente, qué le toca a
quién y con qué fecha, y por dónde arrancar. Lo que el agente aprende en un equipo (memoria local, conversaciones)
no viaja: si vale la pena, va ahí, en las «Decisiones de negocio vigentes» o en `BUG_REPORT.md`.

```bash
# Al terminar la sesión
npm run verify          # que quede en verde
git status              # revisar que no quede nada suelto
git add -A && git commit -m "..."
git push                # ⚠️ un push a main DESPLIEGA el frontend a producción

# Al empezar en la otra máquina
git pull
npm install             # por si cambiaron las dependencias
npm run verify
```

**Ojo con el push:** `main` está conectado a un trigger de Cloud Build que
redespliega el frontend en Cloud Run. Un push no es solo "guardar en la nube": es
un despliegue a producción. El backend de Apps Script, en cambio, es 100% manual
(ver el mapa de despliegue en `CLAUDE.md`).

Si dejas trabajo a medias, súbelo en una rama en vez de a `main`:

```bash
git checkout -b wip/lo-que-sea
git push -u origin wip/lo-que-sea
```

---

## 4. Problemas típicos

| Síntoma | Causa | Solución |
|---|---|---|
| `Cannot find module @rollup/rollup-linux-x64-gnu` (o `darwin-arm64`) al hacer build | Se copió `node_modules/` entre sistemas operativos | `rm -rf node_modules && npm install` |
| `git status` lleno de archivos `._algo` | AppleDouble de macOS: aparecen al copiar carpetas desde un Mac a un disco no-HFS | `find . -name "._*" -not -path "./node_modules/*" -delete`. Están en `.gitignore`. |
| `package-lock.json` sale modificado sin haber tocado dependencias | Versiones distintas de npm entre máquinas: las nuevas escriben campos `libc` que las viejas borran | Alinear la versión mayor de npm. Mientras tanto: `git checkout package-lock.json` |
| `npm run build:guia` falla con "no se encontró Chrome" | Chrome no instalado, o en una ruta no estándar | Instalar Chrome. `scripts/build-guia.cjs` ya lo busca por plataforma (macOS/Windows/Linux) y en el `PATH`. |
| Claude Code vuelve a pedir permisos que ya habías concedido | `.claude/settings.local.json` no está versionado (a propósito) | Normal. Se vuelven a conceder. |
| Diffs enormes de "todo el archivo cambió" sin haber tocado nada | Fines de línea CRLF vs LF | Ya está cubierto por `.gitattributes` (`* text=auto eol=lf`). Verificar con `git add --renormalize . --dry-run` |
| Estoy probando y no sé contra qué backend | `.env.local` le gana a `.env` en `npm run dev` | Revisar ambos archivos. Ver la tabla en `CLAUDE.md`. |

---

## 5. Verificación de sanidad

Después de instalar en una máquina nueva, esto debe pasar completo:

```bash
npm run verify
```

Sale en verde cuando:

- `tsc --noEmit` no reporta errores de tipos.
- Los 5 archivos de `server/` compilan sin errores de sintaxis.
- El build de Vite termina y escribe `dist/`.

Además, como prueba de humo:

```bash
npm run dev
curl -s -o /dev/null -w "%{http_code}\n" http://localhost:3000/   # debe dar 200
```

El backend de Apps Script **no se puede probar localmente**: vive en la
infraestructura de Google. Los cambios de `Code.gs` se prueban desplegando al
deployment de **prueba** y apuntando `.env.local` ahí.

---

## 6. Nota de seguridad sobre credenciales de git

**Decisión de David (2026-10-08): se sube a GitHub por SSH, sin tokens.** El PC Linux ya
quedó así: llave `~/.ssh/id_ed25519` registrada en la cuenta `dsanchez-ui` y remoto
`git@github.com:dsanchez-ui/equitel_viajes_v1.git`. En otra máquina:

```bash
ssh -T git@github.com            # debe responder "Hi dsanchez-ui!"
git remote set-url origin git@github.com:dsanchez-ui/equitel_viajes_v1.git
```

Si `ssh -T` no saluda, crear una llave (`ssh-keygen -t ed25519 -C "correo"`) y agregar la
`.pub` en GitHub → Settings → SSH and GPG keys.

Si clonaste con un token embebido en la URL del remote
(`https://usuario:ghp_xxx@github.com/...`), ese token queda **en texto plano** en
`.git/config` de cada máquina. No viaja con el repo (`.git/config` no se versiona),
pero se acumula en cada equipo donde clones.

Recomendado: usar SSH o un credential helper.

```bash
# Ver si el remote tiene un token embebido
git remote -v

# Limpiarlo (deja que git pida credenciales o use el helper)
git remote set-url origin https://github.com/<usuario>/<repo>.git

# O pasar a SSH
git remote set-url origin git@github.com:<usuario>/<repo>.git
```

Si un token estuvo expuesto, **rótalo** en GitHub → Settings → Developer settings →
Personal access tokens.
