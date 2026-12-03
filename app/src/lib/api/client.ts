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

const DATA_BASE = import.meta.env.VITE_DATA_BASE_URL ?? "/data";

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
