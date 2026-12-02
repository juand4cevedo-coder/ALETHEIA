import { SAME_ORIGIN_HEADER } from "./sameOrigin.ts";

// Renovación silenciosa de la sesión (HU-009, API-008). El token de acceso dura 10 minutos;
// cuando una petición responde 401, se pide un par nuevo a /auth/refresh y la petición se
// repite una sola vez, sin que la persona note nada. Si la renovación también falla, la
// sesión terminó de verdad y el 401 original sigue su camino: el espacio de trabajo lleva a
// ingresar.
//
// Cada renovación gasta el token de renovación, y presentar dos veces el mismo cierra la
// sesión entera (CA-HU-009-02). Por eso nunca hay dos renovaciones en vuelo: en una pestaña
// se comparte la misma promesa, y entre pestañas el navegador las pone en fila con un candado
// (Web Locks). Las cookies son de todas las pestañas, así que la segunda en renovar ya envía
// el token que dejó la primera.

const API_PREFIX = "/api/v1";
const REFRESH_PATH = `${API_PREFIX}/auth/refresh`;
const RENEWAL_LOCK = "aletheia:renovar-sesion";

// Bajo /auth solo el cierre de sesión necesita una sesión viva. Las demás rutas responden 401
// por sus propias razones (una contraseña equivocada, por ejemplo) y renovar no las arregla.
const AUTH_PREFIX = `${API_PREFIX}/auth/`;
const AUTH_ROUTES_WITH_SESSION = new Set([
  `${API_PREFIX}/auth/logout`,
  `${API_PREFIX}/auth/logout-all`,
]);
const INVITATION_ACCEPT_PATH = `${API_PREFIX}/invitations/accept`;

/** Si un 401 de esta ruta se puede resolver renovando la sesión. */
export function renewsSession(url: string): boolean {
  const { origin, pathname } = new URL(url, window.location.origin);
  if (
    origin !== window.location.origin ||
    !pathname.startsWith(API_PREFIX + "/")
  )
    return false;
  if (pathname === INVITATION_ACCEPT_PATH) return false;
  if (!pathname.startsWith(AUTH_PREFIX)) return true;
  return AUTH_ROUTES_WITH_SESSION.has(pathname);
}

let renewal: Promise<boolean> | null = null;

/** Pide un par nuevo de cookies; true si la sesión sigue viva. Las llamadas simultáneas de la
 * pestaña comparten la misma renovación. */
export function renewSession(): Promise<boolean> {
  renewal ??= queued(requestRenewal).finally(() => {
    renewal = null;
  });
  return renewal;
}

async function requestRenewal(): Promise<boolean> {
  const response = await globalThis.fetch(
    new Request(new URL(REFRESH_PATH, window.location.origin), {
      method: "POST",
      credentials: "same-origin",
      cache: "no-store",
      // La API rechaza cualquier petición que cambie algo sin este encabezado (ADR-028).
      headers: { [SAME_ORIGIN_HEADER]: "1" },
    }),
  );
  if (response.ok) return true;
  if (response.status === 401) return false;
  throw new Error("No se pudo renovar la sesión.");
}

function queued(task: () => Promise<boolean>): Promise<boolean> {
  // Los navegadores actuales tienen Web Locks; sin ellos, la promesa compartida basta para la
  // pestaña.
  const locks = globalThis.navigator?.locks;
  if (!locks) return task();
  return locks.request(RENEWAL_LOCK, task);
}

/** fetch del cliente generado: igual al del navegador, pero renueva la sesión ante un 401 y
 * repite la petición una vez. */
export async function sessionFetch(
  input: RequestInfo | URL,
  init?: RequestInit,
): Promise<Response> {
  const request = new Request(input, init);
  if (!renewsSession(request.url)) return globalThis.fetch(request);
  // El cuerpo de una petición solo se lee una vez: la copia es para el reintento.
  const retry = request.clone();
  const response = await globalThis.fetch(request);
  if (response.status !== 401) return response;
  if (!(await renewSession())) return response;
  return globalThis.fetch(retry);
}

export type UploadProgress = { loaded: number; total: number };

/** Variante de sessionFetch para subidas: fetch no avisa del progreso de envío del cuerpo, pero
 * XMLHttpRequest sí (xhr.upload.onprogress), que es lo que necesita una barra de progreso con
 * archivos grandes. Misma renovación de sesión que sessionFetch: ante un 401 renueva el par de
 * cookies y repite la subida una sola vez. El FormData no se consume al enviarlo, así que no
 * hace falta clonar nada para el reintento. */
export function sessionUpload(
  url: URL | string,
  formData: FormData,
  options: {
    headers?: Record<string, string>;
    onProgress?: (progress: UploadProgress) => void;
  } = {},
): Promise<Response> {
  const href = typeof url === "string" ? url : url.toString();

  function attempt(): Promise<Response> {
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open("POST", href);
      for (const [name, value] of Object.entries(options.headers ?? {})) {
        xhr.setRequestHeader(name, value);
      }
      if (options.onProgress) {
        xhr.upload.onprogress = (event) => {
          if (event.lengthComputable) {
            options.onProgress!({ loaded: event.loaded, total: event.total });
          }
        };
      }
      xhr.onload = () => {
        resolve(
          new Response(xhr.responseText, {
            status: xhr.status,
            statusText: xhr.statusText,
          }),
        );
      };
      // Igual que un fetch sin respuesta: red caída, CORS, etc.
      xhr.onerror = () => reject(new TypeError("Failed to fetch"));
      xhr.send(formData);
    });
  }

  return (async () => {
    const first = await attempt();
    if (first.status !== 401 || !renewsSession(href)) return first;
    if (!(await renewSession())) return first;
    return attempt();
  })();
}
