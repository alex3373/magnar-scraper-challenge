import axios, { AxiosInstance, AxiosResponse } from "axios";
import {
  extractViewStateFromHtml,
  extractViewStateFromPartialResponse,
  sleep,
} from "./utils";

const FORM_ID = "listarDetalleInfraccionRAAForm";

export class OefaClient {
  private client: AxiosInstance;
  private cookie = "";
  private viewState = "";
  private sessionUrl: string;
  private initialHtml = "";

  constructor(private readonly baseUrl: string) {
    this.sessionUrl = baseUrl;

    this.client = axios.create({
      timeout: 30000,
      maxRedirects: 5,
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:152.0) Gecko/20100101 Firefox/152.0",
        "Accept-Language": "es-PE,es;q=0.9,en;q=0.8",
      },
    });
  }

  getInitialHtml(): string {
    return this.initialHtml;
  }

  async init(): Promise<void> {
    const response = await this.client.get(this.baseUrl, {
      headers: {
        Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
      },
    });

    this.initialHtml = response.data;
    this.cookie = this.extractCookie(response);
    this.viewState = extractViewStateFromHtml(response.data);

    const jsessionId = this.cookie.match(/JSESSIONID=([^;]+)/)?.[1];

    if (jsessionId) {
      this.sessionUrl = `${this.baseUrl};jsessionid=${jsessionId}`;
    }

    console.log("Sesión iniciada correctamente");
  }

  async search(sectorId: string): Promise<string> {
    const body = new URLSearchParams();

    body.append("javax.faces.partial.ajax", "true");
    body.append("javax.faces.source", `${FORM_ID}:btnBuscar`);
    body.append("javax.faces.partial.execute", "@all");
    body.append("javax.faces.partial.render", `${FORM_ID}:pgLista ${FORM_ID}:txtNroexp`);
    body.append(`${FORM_ID}:btnBuscar`, `${FORM_ID}:btnBuscar`);

    this.appendBaseFormFields(body, sectorId);

    const response = await this.postAjax(body);
    this.updateViewState(response.data);

    return response.data;
  }

  async paginate(first: number, rows: number, sectorId: string): Promise<string> {
    const body = new URLSearchParams();

    body.append("javax.faces.partial.ajax", "true");
    body.append("javax.faces.source", `${FORM_ID}:dt`);
    body.append("javax.faces.partial.execute", `${FORM_ID}:dt`);
    body.append("javax.faces.partial.render", `${FORM_ID}:dt`);
    body.append(`${FORM_ID}:dt`, `${FORM_ID}:dt`);
    body.append(`${FORM_ID}:dt_pagination`, "true");
    body.append(`${FORM_ID}:dt_first`, String(first));
    body.append(`${FORM_ID}:dt_rows`, String(rows));
    body.append(`${FORM_ID}:dt_skipChildren`, "true");
    body.append(`${FORM_ID}:dt_encodeFeature`, "true");

    this.appendBaseFormFields(body, sectorId);

    const response = await this.postAjax(body);
    this.updateViewState(response.data);

    return response.data;
  }

  async downloadPdf(actionId: string, uuid: string, sectorId: string): Promise<Buffer> {
    const body = new URLSearchParams();

    this.appendBaseFormFields(body, sectorId);
    body.append(actionId, actionId);
    body.append("param_uuid", uuid);

    const response = await this.requestWithRetry(async () => {
      return this.client.post<ArrayBuffer>(this.sessionUrl, body.toString(), {
        responseType: "arraybuffer",
        headers: {
          Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
          "Content-Type": "application/x-www-form-urlencoded",
          Origin: "https://publico.oefa.gob.pe",
          Referer: this.baseUrl,
          Cookie: this.cookie,
        },
      });
    });

    return Buffer.from(response.data);
  }

  private appendBaseFormFields(body: URLSearchParams, sectorId: string): void {
    body.append(FORM_ID, FORM_ID);
    body.append(`${FORM_ID}:txtNroexp`, "");
    body.append(`${FORM_ID}:j_idt21`, "");
    body.append(`${FORM_ID}:j_idt25`, "");
    body.append(`${FORM_ID}:idsector`, sectorId);
    body.append(`${FORM_ID}:j_idt34`, "");
    body.append(`${FORM_ID}:dt_scrollState`, "0,0");
    body.append("javax.faces.ViewState", this.viewState);
  }

  private async postAjax(body: URLSearchParams): Promise<AxiosResponse<string>> {
    return this.client.post<string>(this.sessionUrl, body.toString(), {
      headers: {
        Accept: "application/xml, text/xml, */*; q=0.01",
        "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8",
        "Faces-Request": "partial/ajax",
        "X-Requested-With": "XMLHttpRequest",
        Origin: "https://publico.oefa.gob.pe",
        Referer: this.baseUrl,
        Cookie: this.cookie,
      },
    });
  }

  private updateViewState(xml: string): void {
    const nextViewState = extractViewStateFromPartialResponse(xml);

    if (nextViewState) {
      this.viewState = nextViewState;
    }
  }

  private extractCookie(response: AxiosResponse): string {
    const setCookie = response.headers["set-cookie"];

    if (!setCookie || setCookie.length === 0) {
      return "";
    }

    const jsession = setCookie.find((cookie) => cookie.startsWith("JSESSIONID="));
    return jsession?.split(";")[0] ?? "";
  }

  private async requestWithRetry<T>(
    fn: () => Promise<AxiosResponse<T>>,
    retries = 4,
    baseDelayMs = 1000
  ): Promise<AxiosResponse<T>> {
    for (let attempt = 0; attempt <= retries; attempt++) {
      try {
        return await fn();
      } catch (error: any) {
        const status = error?.response?.status;

        if (status === 429 && attempt < retries) {
          const delay = baseDelayMs * Math.pow(2, attempt);
          console.warn(`Error 429. Reintentando en ${delay}ms...`);
          await sleep(delay);
          continue;
        }

        throw error;
      }
    }

    throw new Error("Falló requestWithRetry inesperadamente");
  }
}