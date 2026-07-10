# Magnar Scraper Challenge

El sitio principal indicado en el desafío requiere una VPN con ubicación en Perú y, desde mi conexión, respondió con `403 Forbidden`. Por eso trabajé con el sitio alternativo que venía en las instrucciones:

https://publico.oefa.gob.pe/repdig/consulta/consultaTfa.xhtml

Mientras revisaba el sitio también encontré el módulo DFSAI, así que dejé el scraper preparado para consultar tanto TFA como DFSAI.

## Qué hace

* Extrae documentos desde OEFA usando requests HTTP
* Recorre resultados paginados, cuya estructura revisé primero de forma manual
* Lee los sectores disponibles desde el selector del sitio
* Descarga los PDFs asociados a cada documento
* Guarda la metadata en archivos JSON
* Si recibe un error `429`, intenta nuevamente usando backoff
* También guarda un registro de las descargas que fallaron

No usa Puppeteer, Playwright, Selenium ni automatización de navegador, ya que el desafío pedía resolverlo mediante requests HTTP.

## Tecnologías

* TypeScript
* Node.js
* Axios
* Cheerio
* TSX

## Instalación

```bash
npm install
```

## Ejecución

```bash
npm run start
```

Por defecto lo dejé con límites bajos de páginas y descargas, para no recorrer todo el sitio cada vez que se ejecuta.

## Configuración

La ejecución se puede ajustar con las siguientes variables de entorno.

### `TARGET`

Módulo que se quiere consultar:

* `tfa`
* `dfsai`
* `all`

### `SECTOR_ID`

Sector que se quiere consultar:

* `1`: MINERIA
* `2`: ELECTRICIDAD
* `3`: HIDROCARBUROS
* `8`: PESQUERIA
* `9`: INDUSTRIA
* `all`: todos los sectores disponibles

### `MAX_PAGES`

Cantidad máxima de páginas que se recorren por sector.

### `DOWNLOAD_LIMIT`

Cantidad máxima de PDFs que se descargan durante una ejecución.

### `REQUEST_DELAY_MS`

Tiempo de espera entre requests, expresado en milisegundos. Es opcional y ya tiene un valor por defecto en 1200ms.

## Ejemplos

### TFA + Electricidad

```powershell
$env:TARGET="tfa"
$env:SECTOR_ID="2"
$env:MAX_PAGES="3"
$env:DOWNLOAD_LIMIT="5"
npm run start
```

### DFSAI + Minería

```powershell
$env:TARGET="dfsai"
$env:SECTOR_ID="1"
$env:MAX_PAGES="3"
$env:DOWNLOAD_LIMIT="5"
npm run start
```

### Ambos módulos y todos los sectores

```powershell
$env:TARGET="all"
$env:SECTOR_ID="all"
$env:MAX_PAGES="2"
$env:DOWNLOAD_LIMIT="5"
npm run start
```

## Salidas

Al ejecutarse, el scraper genera:

```text
data/documents.json
data/failed-downloads.json
downloads/
```

* `data/documents.json`: documentos y metadata extraída
* `data/failed-downloads.json`: PDFs que no se pudieron descargar
* `downloads/`: PDFs descargados

Estas salidas están ignoradas por Git para no subir archivos generados al repositorio.

## Build

```bash
npm run build
```

## Notas

Por defecto dejé límites bajos para poder probar el flujo sin descargar todo el sitio de una vez. Para recorrer más páginas o descargar más archivos, basta con aumentar `MAX_PAGES` y `DOWNLOAD_LIMIT`.
