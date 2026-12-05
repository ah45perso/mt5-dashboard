import type {
  AccountInfo,
  BackendConfig,
  ConnectionStatus,
  Position,
  ScreenshotRecord,
  SyncResult,
  TradeDetail,
  TradeFilters,
  TradeRecord,
  TradeRiskUpdate,
  TradingStats,
} from "./types";

const DEFAULT_TIMEOUT_MS = 10_000;
const LONG_TIMEOUT_MS = 30_000;
const RETRY_DELAY_MS = 400;

export class ApiError extends Error {
  public readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

function buildFilterQuery(filters: TradeFilters): string {
  const params = new URLSearchParams();
  if (filters.symbol && filters.symbol !== "ALL") {
    params.set("symbol", filters.symbol);
  }
  if (filters.fromDate) {
    params.set("from_dt", `${filters.fromDate}T00:00:00Z`);
  }
  if (filters.toDate) {
    params.set("to_dt", `${filters.toDate}T23:59:59Z`);
  }
  const serialized = params.toString();
  return serialized ? `?${serialized}` : "";
}

async function sleep(ms: number): Promise<void> {
  await new Promise((resolve) => window.setTimeout(resolve, ms));
}

export class MT5DashApiClient {
  private readonly baseUrl: string;
  private readonly token: string;

  constructor(config: BackendConfig) {
    this.baseUrl = config.baseUrl.replace(/\/+$/, "");
    this.token = config.token;
  }

  private authHeaders(extra?: HeadersInit): Headers {
    const headers = new Headers(extra);
    headers.set("Authorization", `Bearer ${this.token}`);
    return headers;
  }

  private async fetchWithTimeout(
    url: string,
    init: RequestInit,
    timeoutMs: number
  ): Promise<Response> {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), timeoutMs);
    try {
      return await fetch(url, {
        ...init,
        signal: controller.signal,
      });
    } catch (err: unknown) {
      if (err instanceof DOMException && err.name === "AbortError") {
        throw new ApiError(408, "Délai d'attente dépassé sur le backend local.");
      }
      throw err;
    } finally {
      window.clearTimeout(timer);
    }
  }

  private async requestRaw(
    path: string,
    init: RequestInit = {},
    timeoutMs = DEFAULT_TIMEOUT_MS
  ): Promise<Response> {
    const method = (init.method ?? "GET").toUpperCase();
    const canRetry = method === "GET";
    const url = `${this.baseUrl}${path}`;
    const requestInit: RequestInit = {
      ...init,
      headers: this.authHeaders(init.headers),
    };

    try {
      return await this.fetchWithTimeout(url, requestInit, timeoutMs);
    } catch (err: unknown) {
      // Nouvelle tentative unique sur erreur réseau transitoire (ex. redémarrage watchdog)
      if (canRetry && !(err instanceof ApiError)) {
        await sleep(RETRY_DELAY_MS);
        return this.fetchWithTimeout(url, requestInit, timeoutMs);
      }
      throw err;
    }
  }

  private async requestJson<T>(
    path: string,
    init?: RequestInit,
    timeoutMs = DEFAULT_TIMEOUT_MS
  ): Promise<T> {
    const response = await this.requestRaw(path, init, timeoutMs);

    if (!response.ok) {
      let detail = `Erreur HTTP ${response.status}`;
      try {
        const body = (await response.json()) as { detail?: unknown };
        if (typeof body.detail === "string" && body.detail.trim()) {
          detail = body.detail;
        }
      } catch {
        // Ignore JSON parsing failure on error responses
      }
      throw new ApiError(response.status, detail);
    }

    return (await response.json()) as T;
  }

  async getHealth(): Promise<{ status: string }> {
    return this.requestJson<{ status: string }>("/health");
  }

  async getMt5Status(): Promise<ConnectionStatus> {
    return this.requestJson<ConnectionStatus>("/mt5/status");
  }

  async reconnectMt5(): Promise<ConnectionStatus> {
    return this.requestJson<ConnectionStatus>(
      "/mt5/reconnect",
      { method: "POST" },
      LONG_TIMEOUT_MS
    );
  }

  async getAccount(): Promise<AccountInfo> {
    return this.requestJson<AccountInfo>("/account");
  }

  async getPositions(): Promise<Position[]> {
    return this.requestJson<Position[]>("/positions");
  }

  async syncTrades(): Promise<SyncResult> {
    return this.requestJson<SyncResult>(
      "/trades/sync",
      { method: "POST" },
      LONG_TIMEOUT_MS
    );
  }

  async getTrades(filters: TradeFilters): Promise<TradeRecord[]> {
    return this.requestJson<TradeRecord[]>(`/trades${buildFilterQuery(filters)}`);
  }

  async getTradeDetail(positionId: number): Promise<TradeDetail> {
    return this.requestJson<TradeDetail>(`/trades/${positionId}`);
  }

  async updateTradeNotes(
    positionId: number,
    notes: string,
    tags: string[]
  ): Promise<TradeDetail> {
    return this.requestJson<TradeDetail>(`/trades/${positionId}/notes`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ notes, tags }),
    });
  }

  async updateTradeRisk(
    positionId: number,
    payload: TradeRiskUpdate
  ): Promise<TradeDetail> {
    return this.requestJson<TradeDetail>(`/trades/${positionId}/risk`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
  }

  async uploadScreenshot(
    positionId: number,
    file: File,
    caption: string
  ): Promise<ScreenshotRecord> {
    const form = new FormData();
    form.append("file", file);
    form.append("caption", caption);

    return this.requestJson<ScreenshotRecord>(
      `/trades/${positionId}/screenshots`,
      {
        method: "POST",
        body: form,
      },
      LONG_TIMEOUT_MS
    );
  }

  async fetchScreenshotObjectUrl(screenshotId: string): Promise<string> {
    const response = await this.requestRaw(`/screenshots/${screenshotId}`, {
      method: "GET",
    });
    if (!response.ok) {
      throw new ApiError(response.status, "Impossible de charger la capture d'écran.");
    }
    const blob = await response.blob();
    return URL.createObjectURL(blob);
  }

  async deleteScreenshot(screenshotId: string): Promise<void> {
    const response = await this.requestRaw(`/screenshots/${screenshotId}`, {
      method: "DELETE",
    });
    if (!response.ok) {
      throw new ApiError(response.status, "Impossible de supprimer la capture d'écran.");
    }
  }

  async getStats(filters: TradeFilters): Promise<TradingStats> {
    return this.requestJson<TradingStats>(`/stats${buildFilterQuery(filters)}`);
  }
}

export async function createApiClientFromBridge(): Promise<MT5DashApiClient> {
  if (!window.mt5dash) {
    throw new Error(
      "Le bridge Electron window.mt5dash est indisponible. Lancez l'application via Electron."
    );
  }
  const config = await window.mt5dash.getBackendConfig();
  return new MT5DashApiClient(config);
}
