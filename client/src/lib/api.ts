const API_BASE = (import.meta.env.VITE_API_BASE ?? "").replace(/\/$/, "");

export class ApiError extends Error {
  status: number;
  payload: Record<string, unknown> | null;

  constructor(status: number, payload: Record<string, unknown> | null) {
    super(
      (payload?.message as string | undefined) ?? `Request failed (${status})`,
    );
    this.status = status;
    this.payload = payload;
  }

  get needsPasscode(): boolean {
    return Boolean(this.payload?.needsPasscode);
  }
}

type ApiOptions = {
  method?: string;
  body?: unknown;
  userId?: number;
};

export async function api<T>(
  path: string,
  { method = "GET", body, userId }: ApiOptions = {},
): Promise<T> {
  const headers: Record<string, string> = {};
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (userId !== undefined) headers["x-user-id"] = String(userId);

  const res = await fetch(`${API_BASE}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });

  const payload = await res.json().catch(() => null);
  if (!res.ok) {
    throw new ApiError(
      res.status,
      (payload as Record<string, unknown> | null) ?? null,
    );
  }
  return payload as T;
}
