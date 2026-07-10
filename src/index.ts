import fs from "fs/promises";
import path from "path";
import { OefaClient } from "./http";
import { parseDocumentsFromPartialResponse } from "./parser";
import { createFailedDownload, downloadPdfForDocument } from "./downloader";
import { FailedDownload, ScrapedDocument } from "./types";
import { ensureDir, sleep } from "./utils";

const CONFIG = {
  // En el sitio OEFA, idsector=1 corresponde al sector usado durante la exploración.
  sectorId: process.env.SECTOR_ID ?? "1",

  // Limitar por defecto para no sobrecargar el sitio durante pruebas.
  maxPages: Number(process.env.MAX_PAGES ?? "3"),
  rowsPerPage: Number(process.env.ROWS_PER_PAGE ?? "10"),
  downloadLimit: Number(process.env.DOWNLOAD_LIMIT ?? "5"),

  requestDelayMs: Number(process.env.REQUEST_DELAY_MS ?? "1200"),
};

const DATA_DIR = path.join(process.cwd(), "data");
const DOWNLOADS_DIR = path.join(process.cwd(), "downloads");

async function main(): Promise<void> {
  ensureDir(DATA_DIR);
  ensureDir(DOWNLOADS_DIR);

  const client = new OefaClient();

  console.log("Iniciando sesión...");
  await client.init();

  const allDocuments: ScrapedDocument[] = [];
  const failedDownloads: FailedDownload[] = [];

  console.log("Ejecutando búsqueda inicial...");
  const firstPageXml = await client.search(CONFIG.sectorId);

  const firstPageDocuments = parseDocumentsFromPartialResponse(firstPageXml, 1);
  allDocuments.push(...firstPageDocuments);

  console.log(`Página 1: ${firstPageDocuments.length} documentos extraídos`);

  for (let page = 2; page <= CONFIG.maxPages; page++) {
    const first = (page - 1) * CONFIG.rowsPerPage;

    await sleep(CONFIG.requestDelayMs);

    console.log(`Extrayendo página ${page}...`);
    const pageXml = await client.paginate(first, CONFIG.rowsPerPage, CONFIG.sectorId);
    await fs.writeFile(path.join(DATA_DIR, `page-${page}.xml`), pageXml, "utf-8");
    const pageDocuments = parseDocumentsFromPartialResponse(pageXml, page);

    if (pageDocuments.length === 0) {
      console.log(`Página ${page}: sin resultados, finalizando paginación`);
      break;
    }

    allDocuments.push(...pageDocuments);
    console.log(`Página ${page}: ${pageDocuments.length} documentos extraídos`);
  }

  const documentsPath = path.join(DATA_DIR, "documents.json");
  await fs.writeFile(documentsPath, JSON.stringify(allDocuments, null, 2), "utf-8");

  console.log(`Metadata guardada en ${documentsPath}`);

  const documentsWithPdf = allDocuments
    .filter((document) => document.hasPdf)
    .slice(0, CONFIG.downloadLimit);

  console.log(`Descargando ${documentsWithPdf.length} PDFs de prueba...`);

  for (const document of documentsWithPdf) {
    try {
      await sleep(CONFIG.requestDelayMs);

      const filePath = await downloadPdfForDocument(
        client,
        document,
        DOWNLOADS_DIR,
        CONFIG.sectorId
      );

      if (filePath) {
        console.log(`PDF descargado: ${filePath}`);
      }
    } catch (error) {
      console.warn(`Falló descarga PDF: ${document.expediente}`);
      failedDownloads.push(createFailedDownload(document, error));
    }
  }

  const failedPath = path.join(DATA_DIR, "failed-downloads.json");
  await fs.writeFile(failedPath, JSON.stringify(failedDownloads, null, 2), "utf-8");

  const documentsWithUpdatedPdfNamesPath = path.join(DATA_DIR, "documents.json");
  await fs.writeFile(
    documentsWithUpdatedPdfNamesPath,
    JSON.stringify(allDocuments, null, 2),
    "utf-8"
  );

  console.log("Proceso finalizado");
  console.log(`Total documentos extraídos: ${allDocuments.length}`);
  console.log(`Descargas fallidas: ${failedDownloads.length}`);
}

main().catch((error) => {
  console.error("Error fatal ejecutando scraper");
  console.error(error);
  process.exit(1);
});