import * as cheerio from "cheerio";
import { ScrapedDocument, SectorOption } from "./types";
import { extractUpdateFromPartialResponse } from "./utils";

const FORM_ID = "listarDetalleInfraccionRAAForm";

export function parseSectorOptionsFromHtml(html: string): SectorOption[] {
  const $ = cheerio.load(html);
  const options: SectorOption[] = [];

  $('select[name$=":idsector"] option, select[id$=":idsector"] option').each(
    (_, option) => {
      const value = $(option).attr("value")?.trim() ?? "";
      const label = normalize($(option).text());

      if (!value || !label || value === "0") return;

      options.push({
        value,
        label,
      });
    }
  );

  return options;
}

export function parseDocumentsFromPartialResponse(
  xml: string,
  page: number,
  sourceSite: string,
  sectorFilter?: SectorOption
): ScrapedDocument[] {
  const tableHtml =
    extractUpdateFromPartialResponse(xml, `${FORM_ID}:dt`) ??
    extractUpdateFromPartialResponse(xml, `${FORM_ID}:pgLista`) ??
    xml;

  return parseDocumentsFromHtml(tableHtml, page, sourceSite, sectorFilter);
}

function parseDocumentsFromHtml(
  html: string,
  page: number,
  sourceSite: string,
  sectorFilter?: SectorOption
): ScrapedDocument[] {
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
      sourceSite,
      sectorFilterId: sectorFilter?.value,
      sectorFilterName: sectorFilter?.label,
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