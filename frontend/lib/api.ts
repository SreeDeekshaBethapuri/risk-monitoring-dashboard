const API_BASE_URL = process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:8000";

export class ApiError extends Error {
  status: number;

  constructor(status: number, statusText: string, detail?: string) {
    super(detail || `API request failed: ${status} ${statusText}`);
    this.status = status;
  }
}

/** Extracts FastAPI's `{"detail": "..."}` validation message from an
 * error response body when present, so callers can surface the actual
 * reason a request was rejected (e.g. "start must be before end",
 * "Requested range exceeds the maximum allowed range") instead of a
 * generic "API request failed: 422" — see ApiError above. Falls back
 * to undefined (not a thrown error) for any non-JSON or unexpectedly
 * shaped error body, since some failures (e.g. a 502 from an
 * intermediary) won't have one. */
async function readErrorDetail(response: Response): Promise<string | undefined> {
  try {
    const body = await response.clone().json();
    return typeof body?.detail === "string" ? body.detail : undefined;
  } catch {
    return undefined;
  }
}

export async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE_URL}${path}`, init);

  if (!response.ok) {
    const detail = await readErrorDetail(response);
    throw new ApiError(response.status, response.statusText, detail);
  }

  return response.json() as Promise<T>;
}
