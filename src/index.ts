import fs from "fs/promises";
import path from "path";
import { OefaClient } from "./http";
import { parseDocumentsFromPartialResponse } from "./parser";
import { createFailedDownload, downloadPdfForDocument } from "./downloader";
import { FailedDownload, ScrapedDocument } from "./types";
import { ensureDir, sleep } from "./utils";

const TARGETS = {
  tfa: {
    url: "https://publico.oefa.gob.pe/repdig/consulta/consultaTfa.xhtml",
    label: "OEFA - Resoluciones del Tribunal de Fiscalización Ambiental",
  },
  dfsai: {
    url: "https://publico.oefa.gob.pe/repdig/consulta/consultaDfsai.xhtml",
    label: "OEFA - Resoluciones Directorales de la DFSAI",
  },
} as const;

type TargetKey = keyof typeof TARGETS;

function resolveTarget(): (typeof TARGETS)[TargetKey] {
  const target = (process.env.TARGET ?? "tfa").toLowerCase();

  if (target !== "tfa" && target !== "dfsai") {
    throw new Error("TARGET inválido. Usa TARGET=tfa o TARGET=dfsai");
  }

  return TARGETS[target];
}

const CONFIG = {
  target: process.env.TARGET ?? "tfa",

  // idsector=1 corresponde al sector usado durante la exploración.
  sectorId: process.env.SECTOR_ID ?? "1",

  // Límites por defecto para no sobrecargar el sitio durante pruebas.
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

  const target = resolveTarget();

  console.log(`Módulo seleccionado: ${target.label}`);

  const client = new OefaClient(target.url);

  console.log("Iniciando sesión...");
  await client.init();

  const allDocuments: ScrapedDocument[] = [];
  const failedDownloads: FailedDownload[] = [];

  console.log("Ejecutando búsqueda inicial...");
  const firstPageXml = await client.search(CONFIG.sectorId);

  const firstPageDocuments = parseDocumentsFromPartialResponse(
    firstPageXml,
    1,
    target.label
  );

  allDocuments.push(...firstPageDocuments);

  console.log(`Página 1: ${firstPageDocuments.length} documentos extraídos`);

  for (let page = 2; page <= CONFIG.maxPages; page++) {
    const first = (page - 1) * CONFIG.rowsPerPage;

    await sleep(CONFIG.requestDelayMs);

    console.log(`Extrayendo página ${page}...`);
    const pageXml = await client.paginate(first, CONFIG.rowsPerPage, CONFIG.sectorId);

    const pageDocuments = parseDocumentsFromPartialResponse(
      pageXml,
      page,
      target.label
    );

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

  await fs.writeFile(documentsPath, JSON.stringify(allDocuments, null, 2), "utf-8");

  console.log("Proceso finalizado");
  console.log(`Total documentos extraídos: ${allDocuments.length}`);
  console.log(`Descargas fallidas: ${failedDownloads.length}`);
}

main().catch((error) => {
  console.error("Error fatal ejecutando scraper");
  console.error(error);
  process.exit(1);
});