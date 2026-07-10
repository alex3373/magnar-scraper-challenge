import * as cheerio from "cheerio";
import { ScrapedDocument } from "./types";
import { extractUpdateFromPartialResponse } from "./utils";

const FORM_ID = "listarDetalleInfraccionRAAForm";
const SOURCE_SITE = "OEFA - Resoluciones del Tribunal de Fiscalización Ambiental";

export function parseDocumentsFromPartialResponse(xml: string, page: number): ScrapedDocument[] {
  const tableHtml =
    extractUpdateFromPartialResponse(xml, `${FORM_ID}:dt`) ??
    extractUpdateFromPartialResponse(xml, `${FORM_ID}:pgLista`) ??
    xml;

  return parseDocumentsFromHtml(tableHtml, page);
}

function parseDocumentsFromHtml(html: string, page: number): ScrapedDocument[] {
  const safeHtml = html.includes("<table")
    ? html
    : `<table><tbody>${html}</tbody></table>`;

  const $ = cheerio.load(safeHtml);
  const documents: ScrapedDocument[] = [];

  $("tr").each((_, row) => {
    const cells = $(row)
      .find("td")
      .toArray()
      .map((cell) => normalize($(cell).text()));

    if (cells.length < 7) return;

    const rowHtml = $.html(row);
    const pdfInfo = extractPdfInfo(rowHtml);

    documents.push({
      page,
      rowNumber: cells[0],
      expediente: cells[1],
      administrado: cells[2],
      unidadFiscalizable: cells[3],
      sector: cells[4],
      resolucionApelacion: cells[5],
      hasPdf: Boolean(pdfInfo.uuid && pdfInfo.actionId),
      pdfUuid: pdfInfo.uuid,
      pdfActionId: pdfInfo.actionId,
      sourceSite: SOURCE_SITE,
      scrapedAt: new Date().toISOString(),
    });
  });

  return documents;
}

function extractPdfInfo(rowHtml: string): { uuid?: string; actionId?: string } {
  const uuidMatch =
    rowHtml.match(/param_uuid['"]?\s*[:,]\s*['"]([a-f0-9-]{20,})['"]/i) ??
    rowHtml.match(/param_uuid=([a-f0-9-]{20,})/i);

  const actionMatch = rowHtml.match(
    /(listarDetalleInfraccionRAAForm:dt:\d+:j_idt\d+)/
  );

  return {
    uuid: uuidMatch?.[1],
    actionId: actionMatch?.[1],
  };
}

function normalize(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}