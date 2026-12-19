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

export type ApiResponse<P extends Path, M extends Method> = SuccessOf<Operation<P, M>>;
export type ApiBody<P extends Path, M extends Method> = BodyOf<Operation<P, M>>;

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
    ...[body]: ApiBody<P, M> extends never ? [] : [ApiBody<P, M>]
  ): Promise<ApiResponse<P, M>> {
    const token = await getToken();
    const headers: Record<string, string> = { Accept: "application/json" };
    if (token) headers.Authorization = `Bearer ${token}`;
    if (body !== undefined) headers["Content-Type"] = "application/json";

    const response = await fetchImpl(`${baseUrl}${String(path)}`, {
      method: method.toUpperCase(),
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });

    if (response.status === 401) onUnauthorized?.();
    if (!response.ok) throw new ApiError(response.status, await errorMessage(response));
    if (response.status === 204) return undefined as ApiResponse<P, M>;
    return (await response.json()) as ApiResponse<P, M>;
  }

  return { request };
}

export type ApiClient = ReturnType<typeof createApiClient>;

/** FastAPI sends `detail` as a string, or as a list of validation errors. */
async function errorMessage(response: Response): Promise<string> {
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
