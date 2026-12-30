const BASE = import.meta.env.VITE_API_URL ?? "/api/v1";
const TOKEN_KEY = "entrenos_token";

export const tokenStore = {
  get: () => localStorage.getItem(TOKEN_KEY),
  set: (t: string) => localStorage.setItem(TOKEN_KEY, t),
  clear: () => localStorage.removeItem(TOKEN_KEY),
};

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

function messageFrom(body: unknown, status: number): string {
  const detail = (body as { detail?: unknown })?.detail;
  if (typeof detail === "string") return detail;
  if (Array.isArray(detail) && detail.length) {
    return detail.map((d: { msg?: string }) => (d.msg ?? "").replace(/^Value error, /, "")).filter(Boolean).join(" ");
  }
  if (status === 0) return "Não foi possível conectar ao servidor. Verifique se a API está rodando.";
  return "Algo deu errado. Tente novamente.";
}

async function request<T>(method: string, path: string, body?: unknown, params?: Record<string, string | undefined>): Promise<T> {
  const qs = params ? "?" + new URLSearchParams(Object.entries(params).filter(([, v]) => v !== undefined) as [string, string][]) : "";
  const token = tokenStore.get();
  let res: Response;
  try {
    res = await fetch(`${BASE}${path}${qs}`, {
      method,
      headers: { ...(body !== undefined ? { "Content-Type": "application/json" } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError(0, messageFrom(null, 0));
  }
  if (res.status === 204) return undefined as T;
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    if (res.status === 401 && token) window.dispatchEvent(new Event("entrenos:unauthorized"));
    throw new ApiError(res.status, messageFrom(data, res.status));
  }
  return data as T;
}

export const api = {
  get: <T,>(p: string, params?: Record<string, string | undefined>) => request<T>("GET", p, undefined, params),
  post: <T,>(p: string, b?: unknown, params?: Record<string, string | undefined>) => request<T>("POST", p, b ?? {}, params),
  put: <T,>(p: string, b?: unknown, params?: Record<string, string | undefined>) => request<T>("PUT", p, b ?? {}, params),
  patch: <T,>(p: string, b?: unknown) => request<T>("PATCH", p, b ?? {}),
  del: <T,>(p: string) => request<T>("DELETE", p),
};
