import type { paths } from "./schema";

type Method = "get" | "post" | "put" | "patch" | "delete";
type Path = keyof paths;
type Operation<P extends Path, M extends Method> = NonNullable<paths[P][M]>;

type Json<T> = T extends { content: { "application/json": infer R } } ? R : never;
type SuccessOf<O> = O extends { responses: infer R }
  ? 200 extends keyof R
    ? Json<R[200]>
    : 201 extends keyof R
      ? Json<R[201]>
      : void
  : never;
type BodyOf<O> = O extends { requestBody: { content: { "application/json": infer B } } } ? B : never;
type ParamsOf<O> = O extends { parameters: { path: infer P } } ? NonNullable<P> : never;
type QueryOf<O> = O extends { parameters: { query?: infer Q } } ? NonNullable<Q> : never;

/** Only the parts an operation has: path params and a body are required, a query is optional. */
type OptionsOf<O> = ([ParamsOf<O>] extends [never] ? unknown : { params: ParamsOf<O> }) &
  ([QueryOf<O>] extends [never] ? unknown : { query?: QueryOf<O> }) &
  ([BodyOf<O>] extends [never] ? unknown : { body: BodyOf<O> });

export type ApiResponse<P extends Path, M extends Method> = SuccessOf<Operation<P, M>>;
export type ApiBody<P extends Path, M extends Method> = BodyOf<Operation<P, M>>;
export type ApiOptions<P extends Path, M extends Method> = OptionsOf<Operation<P, M>>;

type RequestInit = {
  params?: Record<string, string>;
  query?: Record<string, string | number | boolean | null | undefined>;
  body?: unknown;
};

/** Fills `{name}` placeholders and appends the query, skipping empty values. */
export function buildUrl(path: string, { params, query }: RequestInit = {}): string {
  const filled = path.replace(/\{(\w+)\}/g, (_, name: string) => {
    const value = params?.[name];
    if (value === undefined) throw new Error(`Missing path parameter "${name}" for ${path}`);
    return encodeURIComponent(value);
  });
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(query ?? {})) {
    if (value !== undefined && value !== null && value !== "") search.set(key, String(value));
  }
  const qs = search.toString();
  return qs ? `${filled}?${qs}` : filled;
}

/** A failed API call. `message` is ready to show to the user. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

type ClientOptions = {
  getToken: () => Promise<string | null>;
  onUnauthorized?: () => void;
  baseUrl?: string;
  fetch?: typeof fetch;
};

/**
 * Minimal typed client over the API's OpenAPI types: paths, bodies and
 * responses are checked at compile time. Adds the Supabase token as Bearer.
 */
export function createApiClient({ getToken, onUnauthorized, baseUrl = "", fetch: fetchImpl = fetch }: ClientOptions) {
  async function request<P extends Path, M extends Method>(
    method: M,
    path: P,
    ...[options]: object extends ApiOptions<P, M> ? [ApiOptions<P, M>?] : [ApiOptions<P, M>]
  ): Promise<ApiResponse<P, M>> {
    const init = (options ?? {}) as RequestInit;
    const token = await getToken();
    const headers: Record<string, string> = { Accept: "application/json" };
    if (token) headers.Authorization = `Bearer ${token}`;
    if (init.body !== undefined) headers["Content-Type"] = "application/json";

    const response = await fetchImpl(`${baseUrl}${buildUrl(String(path), init)}`, {
      method: method.toUpperCase(),
      headers,
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    });

    if (response.status === 401) onUnauthorized?.();
    if (!response.ok) throw new ApiError(response.status, await errorMessage(response));
    if (response.status === 204) return undefined as ApiResponse<P, M>;
    return (await response.json()) as ApiResponse<P, M>;
  }

  /** Untyped calls for what JSON can't carry: file uploads (FormData) and downloads. */
  async function send(method: Method, url: string, body?: FormData): Promise<Response> {
    const token = await getToken();
    const response = await fetchImpl(`${baseUrl}${url}`, {
      method: method.toUpperCase(),
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      body,
    });
    if (response.status === 401) onUnauthorized?.();
    if (!response.ok) throw new ApiError(response.status, await errorMessage(response));
    return response;
  }

  /** A JSON call that hands back the raw answer and never throws for a status (the outbox). */
  async function raw(method: Method, url: string, body?: unknown): Promise<Response> {
    const token = await getToken();
    const headers: Record<string, string> = { Accept: "application/json", "Content-Type": "application/json" };
    if (token) headers.Authorization = `Bearer ${token}`;
    return fetchImpl(`${baseUrl}${url}`, {
      method: method.toUpperCase(),
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  }

  return { request, send, raw };
}

export type ApiClient = ReturnType<typeof createApiClient>;

/** FastAPI sends `detail` as a string, or as a list of validation errors. */
export async function errorMessage(response: Response): Promise<string> {
  const fallback = response.status >= 500 ? "Something went wrong on our side. Try again." : `Request failed (${response.status})`;
  try {
    const data: unknown = await response.json();
    const detail = (data as { detail?: unknown })?.detail;
    if (typeof detail === "string") return detail;
    if (Array.isArray(detail)) {
      return detail
        .map((e: { loc?: unknown[]; msg?: string }) => {
          const field = e.loc?.filter((p) => p !== "body").join(".");
          return field ? `${field}: ${e.msg}` : (e.msg ?? "");
        })
        .join("; ");
    }
  } catch {
    // Not JSON: fall through.
  }
  return fallback;
}
