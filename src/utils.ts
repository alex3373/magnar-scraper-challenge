import fs from "fs";
import * as cheerio from "cheerio";

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function ensureDir(path: string): void {
  if (!fs.existsSync(path)) {
    fs.mkdirSync(path, { recursive: true });
  }
}

export function sanitizeFileName(value: string): string {
  return value
    .replace(/[<>:"/\\|?*\x00-\x1F]/g, "_")
    .replace(/\s+/g, "_")
    .replace(/_+/g, "_")
    .slice(0, 160);
}

export function extractViewStateFromHtml(html: string): string {
  const $ = cheerio.load(html);
  const viewState = $('input[name="javax.faces.ViewState"]').attr("value");

  if (!viewState) {
    throw new Error("No se encontró javax.faces.ViewState en el HTML inicial");
  }

  return viewState;
}

export function extractUpdateFromPartialResponse(xml: string, updateId: string): string | null {
  const escapedId = updateId.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

  const cdataRegex = new RegExp(
    `<update id="${escapedId}"><!\\[CDATA\\[([\\s\\S]*?)\\]\\]></update>`
  );

  const plainRegex = new RegExp(
    `<update id="${escapedId}">([\\s\\S]*?)</update>`
  );

  const cdataMatch = xml.match(cdataRegex);
  if (cdataMatch?.[1]) return cdataMatch[1];

  const plainMatch = xml.match(plainRegex);
  if (plainMatch?.[1]) return plainMatch[1];

  return null;
}

export function extractViewStateFromPartialResponse(xml: string): string | null {
  const direct = extractUpdateFromPartialResponse(xml, "javax.faces.ViewState")?.trim();
  if (direct) return direct;

  const match = xml.match(
    /<update id="[^"]*javax\.faces\.ViewState[^"]*"><!\[CDATA\[([\s\S]*?)\]\]><\/update>/
  );

  return match?.[1]?.trim() ?? null;
}

export function getErrorStatus(error: unknown): number | undefined {
  const maybeError = error as { response?: { status?: number } };
  return maybeError.response?.status;
}