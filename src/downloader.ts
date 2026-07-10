import fs from "fs/promises";
import path from "path";
import { OefaClient } from "./http";
import { FailedDownload, ScrapedDocument } from "./types";
import { sanitizeFileName } from "./utils";

export async function downloadPdfForDocument(
  client: OefaClient,
  document: ScrapedDocument,
  downloadsDir: string,
  sectorId: string
): Promise<string | null> {
  if (!document.pdfUuid || !document.pdfActionId) {
    return null;
  }

  const baseName =
    document.resolucionApelacion && document.resolucionApelacion !== "Información confidencial"
      ? document.resolucionApelacion
      : document.expediente;

  const fileName = `${sanitizeFileName(baseName)}_${document.pdfUuid}.pdf`;
  const filePath = path.join(downloadsDir, fileName);

  const pdfBuffer = await client.downloadPdf(document.pdfActionId, document.pdfUuid, sectorId);

  await fs.writeFile(filePath, pdfBuffer);

  document.pdfFileName = fileName;

  return filePath;
}

export function createFailedDownload(
  document: ScrapedDocument,
  error: unknown
): FailedDownload {
  const maybeError = error as {
    message?: string;
    response?: { status?: number };
  };

  return {
    expediente: document.expediente,
    resolucionApelacion: document.resolucionApelacion,
    pdfUuid: document.pdfUuid,
    reason: maybeError.message ?? "Unknown error",
    status: maybeError.response?.status,
    failedAt: new Date().toISOString(),
  };
}