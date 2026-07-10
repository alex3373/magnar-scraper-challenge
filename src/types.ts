export interface ScrapedDocument {
  page: number;
  rowNumber: string;
  expediente: string;
  administrado: string;
  unidadFiscalizable: string;
  sector: string;
  resolucionApelacion: string;
  hasPdf: boolean;
  pdfUuid?: string;
  pdfActionId?: string;
  pdfFileName?: string;
  sourceSite: string;
  scrapedAt: string;
}

export interface FailedDownload {
  expediente?: string;
  resolucionApelacion?: string;
  pdfUuid?: string;
  reason: string;
  status?: number;
  failedAt: string;
}