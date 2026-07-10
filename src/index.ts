import fs from "fs/promises";
import path from "path";
import { OefaClient } from "./http";
import {
  parseDocumentsFromPartialResponse,
  parseSectorOptionsFromHtml,
} from "./parser";
import { createFailedDownload, downloadPdfForDocument } from "./downloader";
import { FailedDownload, ScrapedDocument, SectorOption } from "./types";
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

const CONFIG = {
  target: (process.env.TARGET ?? "tfa").toLowerCase(),
  sectorId: (process.env.SECTOR_ID ?? "1").toLowerCase(),
  maxPages: Number(process.env.MAX_PAGES ?? "3"),
  rowsPerPage: Number(process.env.ROWS_PER_PAGE ?? "10"),
  downloadLimit: Number(process.env.DOWNLOAD_LIMIT ?? "5"),
  requestDelayMs: Number(process.env.REQUEST_DELAY_MS ?? "1200"),
};

const DATA_DIR = path.join(process.cwd(), "data");
const DOWNLOADS_DIR = path.join(process.cwd(), "downloads");

function resolveTargets(): Array<(typeof TARGETS)[TargetKey]> {
  if (CONFIG.target === "all") {
    return [TARGETS.tfa, TARGETS.dfsai];
  }

  if (CONFIG.target !== "tfa" && CONFIG.target !== "dfsai") {
    throw new Error("TARGET inválido. Usa TARGET=tfa, TARGET=dfsai o TARGET=all");
  }

  return [TARGETS[CONFIG.target as TargetKey]];
}

function resolveSectors(availableSectors: SectorOption[]): SectorOption[] {
  if (CONFIG.sectorId === "all") {
    return availableSectors;
  }

  const selected = availableSectors.find((sector) => sector.value === CONFIG.sectorId);

  if (selected) {
    return [selected];
  }

  return [
    {
      value: CONFIG.sectorId,
      label: `Sector ${CONFIG.sectorId}`,
    },
  ];
}

async function main(): Promise<void> {
  ensureDir(DATA_DIR);
  ensureDir(DOWNLOADS_DIR);

  const allDocuments: ScrapedDocument[] = [];
  const failedDownloads: FailedDownload[] = [];
  let downloadedCount = 0;

  const targets = resolveTargets();

  for (const target of targets) {
    console.log(`Módulo seleccionado: ${target.label}`);
    console.log("Iniciando sesión...");

    const client = new OefaClient(target.url);
    await client.init();

    const availableSectors = parseSectorOptionsFromHtml(client.getInitialHtml());
    const sectors = resolveSectors(availableSectors);

    console.log(
      `Sectores a procesar: ${sectors.map((sector) => `${sector.label} (${sector.value})`).join(", ")}`
    );

    for (const sector of sectors) {
      console.log(`Ejecutando búsqueda para sector: ${sector.label} (${sector.value})`);

      const firstPageXml = await client.search(sector.value);

      const firstPageDocuments = parseDocumentsFromPartialResponse(
        firstPageXml,
        1,
        target.label,
        sector
      );

      allDocuments.push(...firstPageDocuments);

      console.log(`Página 1: ${firstPageDocuments.length} documentos extraídos`);

      downloadedCount = await downloadSomePdfs(
        client,
        firstPageDocuments,
        failedDownloads,
        sector.value,
        downloadedCount
      );

      for (let page = 2; page <= CONFIG.maxPages; page++) {
        const first = (page - 1) * CONFIG.rowsPerPage;

        await sleep(CONFIG.requestDelayMs);

        console.log(`Extrayendo página ${page}...`);
        const pageXml = await client.paginate(first, CONFIG.rowsPerPage, sector.value);

        const pageDocuments = parseDocumentsFromPartialResponse(
          pageXml,
          page,
          target.label,
          sector
        );

        if (pageDocuments.length === 0) {
          console.log(`Página ${page}: sin resultados, finalizando paginación`);
          break;
        }

        allDocuments.push(...pageDocuments);
        console.log(`Página ${page}: ${pageDocuments.length} documentos extraídos`);

        downloadedCount = await downloadSomePdfs(
          client,
          pageDocuments,
          failedDownloads,
          sector.value,
          downloadedCount
        );
      }
    }
  }

  const documentsPath = path.join(DATA_DIR, "documents.json");
  const failedPath = path.join(DATA_DIR, "failed-downloads.json");

  await fs.writeFile(documentsPath, JSON.stringify(allDocuments, null, 2), "utf-8");
  await fs.writeFile(failedPath, JSON.stringify(failedDownloads, null, 2), "utf-8");

  console.log("Proceso finalizado");
  console.log(`Total documentos extraídos: ${allDocuments.length}`);
  console.log(`PDFs descargados: ${downloadedCount}`);
  console.log(`Descargas fallidas: ${failedDownloads.length}`);
}

async function downloadSomePdfs(
  client: OefaClient,
  documents: ScrapedDocument[],
  failedDownloads: FailedDownload[],
  sectorId: string,
  downloadedCount: number
): Promise<number> {
  if (CONFIG.downloadLimit <= 0 || downloadedCount >= CONFIG.downloadLimit) {
    return downloadedCount;
  }

  for (const document of documents) {
    if (downloadedCount >= CONFIG.downloadLimit) break;
    if (!document.hasPdf) continue;

    try {
      await sleep(CONFIG.requestDelayMs);

      const filePath = await downloadPdfForDocument(
        client,
        document,
        DOWNLOADS_DIR,
        sectorId
      );

      if (filePath) {
        downloadedCount++;
        console.log(`PDF descargado: ${filePath}`);
      }
    } catch (error) {
      console.warn(`Falló descarga PDF: ${document.expediente}`);
      failedDownloads.push(createFailedDownload(document, error));
    }
  }

  return downloadedCount;
}

main().catch((error) => {
  console.error("Error fatal ejecutando scraper");
  console.error(error);
  process.exit(1);
});