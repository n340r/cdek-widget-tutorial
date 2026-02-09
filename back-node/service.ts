import type { Request, Response } from "express";

const SERVICE_VERSION = "3.11.1";
const DEFAULT_BASE_URL = "https://api.cdek.ru/v2";

type JsonPrimitive = string | number | boolean | null;
type JsonValue = JsonPrimitive | JsonObject | JsonValue[];
type JsonObject = { [key: string]: JsonValue };

type Metric = {
  name: string;
  description: string;
  time: number;
};

type HttpRequestResult = {
  result: string;
  addedHeaders: string[];
};

type Action = "offices" | "calculate" | "unknown" | null;

export async function cdekServiceHandler(req: Request, res: Response) {
  const totalStart = startMetrics();
  const metrics: Metric[] = [];

  try {
    const requestData = buildRequestData(req);
    const action = getAction(requestData.action);

    if (!action) {
      sendValidationError(res, "Action is required");
      return;
    }

    const authToken = await getAuthToken(metrics);

    switch (action) {
      case "offices": {
        const data = await getOffices(authToken, requestData, metrics);
        sendResponse(res, data, totalStart, metrics);
        return;
      }
      case "calculate": {
        const data = await calculate(authToken, requestData, metrics);
        sendResponse(res, data, totalStart, metrics);
        return;
      }
      case "unknown": {
        sendValidationError(res, "Unknown action");
        return;
      }
    }
  } catch (error) {
    console.error("CDEK service error:", error);
    sendInternalError(res);
  }
}

function buildRequestData(req: Request): JsonObject {
  const queryData: JsonObject = {};

  for (const [key, value] of Object.entries(req.query)) {
    const normalized = normalizeQueryValue(value);
    if (normalized !== undefined) {
      queryData[key] = normalized;
    }
  }

  const bodyText = typeof req.body === "string" ? req.body.trim() : "";
  if (!bodyText) {
    return queryData;
  }

  try {
    const parsed: unknown = JSON.parse(bodyText);
    if (isJsonObject(parsed)) {
      return { ...queryData, ...parsed };
    }
  } catch {
    return queryData;
  }

  return queryData;
}

function normalizeQueryValue(value: unknown): JsonValue | undefined {
  if (value === undefined) {
    return undefined;
  }

  if (value === null) {
    return null;
  }

  if (Array.isArray(value)) {
    return value.map((item) => normalizeQueryValue(item) ?? null);
  }

  if (typeof value === "object") {
    const objectValue: JsonObject = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      const normalized = normalizeQueryValue(v);
      if (normalized !== undefined) {
        objectValue[k] = normalized;
      }
    }
    return objectValue;
  }

  if (
    typeof value === "string" ||
    typeof value === "number" ||
    typeof value === "boolean"
  ) {
    return value;
  }

  return String(value);
}

function isJsonObject(value: unknown): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function getAction(action: JsonValue | undefined): Action {
  if (action === "offices" || action === "calculate") {
    return action;
  }

  if (typeof action === "string") {
    return "unknown";
  }

  return null;
}

function getBaseUrl(): string {
  return process.env.CDEK_API_BASE_URL?.trim() || DEFAULT_BASE_URL;
}

async function getAuthToken(metrics: Metric[]): Promise<string> {
  const login = process.env.CDEK_ACCOUNT_IDENTIFIER?.trim();
  const secret = process.env.CDEK_SECRET?.trim();

  if (!login || !secret) {
    throw new Error("CDEK credentials are not configured");
  }

  const start = startMetrics();
  const response = await fetch(`${getBaseUrl()}/oauth/token`, {
    method: "POST",
    headers: {
      Accept: "application/json",
      "X-App-Name": "widget_pvz",
      "X-App-Version": SERVICE_VERSION,
      "User-Agent": `widget/${SERVICE_VERSION}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams({
      grant_type: "client_credentials",
      client_id: login,
      client_secret: secret,
    }),
  });
  endMetrics(metrics, "auth", "Server Auth Time", start);

  const text = await response.text();
  const parsed = parseObjectSafely(text);
  const token = parsed?.access_token;

  if (typeof token !== "string" || token.length === 0) {
    throw new Error("Server not authorized to CDEK API");
  }

  return token;
}

async function getOffices(
  authToken: string,
  requestData: JsonObject,
  metrics: Metric[],
): Promise<HttpRequestResult> {
  const start = startMetrics();
  const result = await httpRequest("deliverypoints", authToken, requestData);
  endMetrics(metrics, "office", "Offices Request", start);
  return result;
}

async function calculate(
  authToken: string,
  requestData: JsonObject,
  metrics: Metric[],
): Promise<HttpRequestResult> {
  const start = startMetrics();
  const result = await httpRequest(
    "calculator/tarifflist",
    authToken,
    requestData,
    true,
  );
  endMetrics(metrics, "calc", "Calculate Request", start);
  return result;
}

async function httpRequest(
  method: string,
  authToken: string,
  data: JsonObject,
  useJson = false,
): Promise<HttpRequestResult> {
  const url = useJson
    ? `${getBaseUrl()}/${method}`
    : `${getBaseUrl()}/${method}?${buildQueryString(data)}`;

  const response = await fetch(url, {
    method: useJson ? "POST" : "GET",
    headers: {
      Accept: "application/json",
      "X-App-Name": "widget_pvz",
      "X-App-Version": SERVICE_VERSION,
      "User-Agent": `widget/${SERVICE_VERSION}`,
      Authorization: `Bearer ${authToken}`,
      ...(useJson ? { "Content-Type": "application/json" } : {}),
    },
    ...(useJson ? { body: JSON.stringify(data) } : {}),
  });

  const result = await response.text();

  const addedHeaders: string[] = [];
  response.headers.forEach((value, name) => {
    if (name.toLowerCase().startsWith("x-")) {
      addedHeaders.push(`${name}: ${value}`);
    }
  });

  return { result, addedHeaders };
}

function buildQueryString(data: JsonObject): string {
  const params = new URLSearchParams();

  for (const [key, value] of Object.entries(data)) {
    appendQueryParam(params, key, value);
  }

  return params.toString();
}

function appendQueryParam(
  params: URLSearchParams,
  key: string,
  value: JsonValue,
): void {
  if (value === null) {
    return;
  }

  if (Array.isArray(value)) {
    value.forEach((item, index) => {
      appendQueryParam(params, `${key}[${index}]`, item);
    });
    return;
  }

  if (typeof value === "object") {
    for (const [childKey, childValue] of Object.entries(value)) {
      appendQueryParam(params, `${key}[${childKey}]`, childValue);
    }
    return;
  }

  params.append(key, String(value));
}

function sendResponse(
  res: Response,
  data: HttpRequestResult,
  totalStart: number,
  metrics: Metric[],
) {
  endMetrics(metrics, "total", "Total Time", totalStart);

  res.status(200);
  res.setHeader("Content-Type", "application/json");
  res.setHeader("X-Service-Version", SERVICE_VERSION);

  for (const header of data.addedHeaders) {
    const separatorIndex = header.indexOf(":");
    if (separatorIndex === -1) {
      continue;
    }

    const headerName = header.slice(0, separatorIndex).trim();
    const headerValue = header.slice(separatorIndex + 1).trim();

    if (headerName) {
      res.setHeader(headerName, headerValue);
    }
  }

  const serverTiming = metrics
    .map(
      (metric) =>
        `${metric.name};desc="${metric.description}";dur=${metric.time}`,
    )
    .join(",");

  if (serverTiming) {
    res.setHeader("Server-Timing", `${serverTiming},`);
  }

  res.send(data.result);
}

function sendValidationError(res: Response, message: string) {
  res.setHeader("X-Service-Version", SERVICE_VERSION);
  res.status(400).json({
    message,
  });
}

function sendInternalError(res: Response) {
  res.setHeader("X-Service-Version", SERVICE_VERSION);
  res.status(500).json({
    message: "Internal server error",
  });
}

function startMetrics(): number {
  return performance.now();
}

function endMetrics(
  metrics: Metric[],
  metricName: string,
  metricDescription: string,
  start: number,
) {
  const time = Math.round((performance.now() - start) * 100) / 100;
  metrics.push({
    name: metricName,
    description: metricDescription,
    time,
  });
}

function parseObjectSafely(text: string): JsonObject | null {
  try {
    const parsed: unknown = JSON.parse(text);
    return isJsonObject(parsed) ? parsed : null;
  } catch {
    return null;
  }
}
