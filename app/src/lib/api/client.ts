export class ApiError extends Error {
  status: number;
  detail: string;
  constructor(status: number, detail: string) {
    super(detail);
    this.name = "ApiError";
    this.status = status;
    this.detail = detail;
  }
}

const baseUrl = import.meta.env.BASE_URL || "/";
const normalizedBase = baseUrl.endsWith("/") ? baseUrl : `${baseUrl}/`;

export const APP_BASE = normalizedBase;
export const DATA_BASE = (import.meta.env.VITE_DATA_BASE_URL ?? `${normalizedBase}data`).replace(
  /\/+$/,
  "",
);

export async function fetchStaticJson<T>(
  path: string,
  signal?: AbortSignal,
): Promise<T> {
  const res = await fetch(`${DATA_BASE}${path}`, {
    headers: { Accept: "application/json" },
    signal,
  });

  if (!res.ok) {
    throw new ApiError(res.status, `Error ${res.status}`);
  }

  return (await res.json()) as T;
}
