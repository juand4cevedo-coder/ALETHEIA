import { act, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { seriousAxeViolations } from "../test/axe.ts";
import { jsonResponse, renderRoute } from "../test/render.tsx";

const fetchMock = vi.fn<typeof fetch>();
const TOKEN = "un-token-de-prueba";
const VIEW = "/api/v1/client-portal/view";
const ACCEPT = "/api/v1/client-portal/accept-notice";
const RENEW = "/api/v1/client-portal/renew";
const MESSAGES = "/api/v1/client-portal/messages";
const RUTA = "/portal";

const BASE_VIEW = {
  organization_name: "Restrepo Abogados",
  client_name: "María Pérez",
  expires_at: "2026-12-24T15:00:00Z",
  updates: [],
  messages: [],
  documents: [],
};

function requests(path: string): Request[] {
  return fetchMock.mock.calls
    .map(([input]) => input as Request)
    .filter((request) => new URL(request.url).pathname === path);
}

function serve(routes: Record<string, () => Response>) {
  fetchMock.mockImplementation(async (input) => {
    const path = new URL((input as Request).url).pathname;
    const route = routes[path];
    if (route) return route();
    throw new Error(`Ruta inesperada: ${path}`);
  });
}

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

describe("Portal del cliente (ADR-054)", () => {
  it("sin enlace dice que ya no sirve y no consulta nada", async () => {
    serve({});
    await renderRoute(RUTA);

    expect(
      await screen.findByRole("heading", { name: "Este enlace ya no sirve" }),
    ).toBeInTheDocument();
    expect(requests(VIEW)).toHaveLength(0);
  });

  it("un enlace vencido o reemplazado dice que ya no sirve", async () => {
    serve({
      [VIEW]: () => jsonResponse({ type: "about:blank", status: 404 }, 404),
    });
    await renderRoute(`${RUTA}#t=${TOKEN}`);

    expect(
      await screen.findByRole("heading", { name: "Este enlace ya no sirve" }),
    ).toBeInTheDocument();
  });

  it("con un enlace vencido deja pedir uno nuevo y responde lo mismo", async () => {
    serve({
      [VIEW]: () => jsonResponse({ type: "about:blank", status: 404 }, 404),
      [RENEW]: () =>
        jsonResponse({ detail: "Si el acceso sigue vigente..." }, 202),
    });
    const user = userEvent.setup();
    await renderRoute(`${RUTA}#t=${TOKEN}`);

    await user.click(
      await screen.findByRole("button", { name: "Pedir un enlace nuevo" }),
    );

    expect(
      await screen.findByText(
        /solicitamos el envío de un enlace nuevo al correo/,
      ),
    ).toBeInTheDocument();
    expect(await requests(RENEW)[0]!.json()).toEqual({ token: TOKEN });
    expect(
      screen.queryByRole("button", { name: "Pedir un enlace nuevo" }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Solicitud enviada" }),
    ).toHaveFocus();
    await user.click(screen.getByRole("button", { name: "Solicitud enviada" }));
    expect(requests(RENEW)).toHaveLength(1);
  });

  it("pide aceptar el aviso de datos antes de mostrar el caso", async () => {
    let accepted = false;
    serve({
      [VIEW]: () =>
        jsonResponse(
          accepted
            ? {
                ...BASE_VIEW,
                notice_accepted: true,
                case_title: "Caso de María",
                case_status: "open",
                updates: [
                  {
                    id: "019e0000-0000-7000-8000-000000000001",
                    author_name: "Ana Restrepo",
                    body: "Se radicó la demanda.",
                    created_at: "2026-11-24T15:00:00Z",
                  },
                ],
              }
            : {
                ...BASE_VIEW,
                notice_accepted: false,
                case_title: null,
                case_status: null,
              },
        ),
      [ACCEPT]: () => {
        accepted = true;
        return new Response(null, { status: 204 });
      },
    });
    const user = userEvent.setup();
    const { container } = await renderRoute(`${RUTA}#t=${TOKEN}`);

    expect(
      await screen.findByRole("heading", { name: "Hola, María Pérez" }),
    ).toBeInTheDocument();
    // El despacho es el responsable y ALETHEIA la encargada (ADR-065).
    expect(
      screen.getByText(/es el responsable del tratamiento/),
    ).toBeInTheDocument();
    expect(screen.getByText(/como encargada/)).toBeInTheDocument();
    expect(screen.queryByText(/corresponsables/)).not.toBeInTheDocument();
    expect(screen.queryByText("Caso de María")).not.toBeInTheDocument();
    expect(await seriousAxeViolations(container)).toEqual([]);

    await user.click(
      screen.getByRole("button", { name: "Entiendo y quiero entrar" }),
    );

    expect(
      await screen.findByRole("heading", { name: "Caso de María" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Se radicó la demanda.")).toBeInTheDocument();
    expect(await requests(ACCEPT)[0]!.json()).toEqual({ token: TOKEN });
    expect(await requests(VIEW)[0]!.json()).toEqual({ token: TOKEN });
  });

  it("lista los documentos y ofrece descargarlos con un envío del formulario", async () => {
    serve({
      [VIEW]: () =>
        jsonResponse({
          ...BASE_VIEW,
          notice_accepted: true,
          case_title: "Caso de María",
          case_status: "open",
          documents: [
            {
              id: "019e0000-0000-7000-8000-000000000009",
              filename: "resumen.pdf",
              size_bytes: 2048,
              created_at: "2026-11-24T15:00:00Z",
            },
          ],
        }),
    });
    const { container } = await renderRoute(`${RUTA}#t=${TOKEN}`);

    expect(
      await screen.findByRole("list", { name: "Documentos" }),
    ).toBeInTheDocument();
    expect(screen.getByText("resumen.pdf")).toBeInTheDocument();
    const button = screen.getByRole("button", {
      name: "Descargar resumen.pdf",
    });
    const form = button.closest("form")!;
    expect(form).toHaveAttribute(
      "action",
      "/api/v1/client-portal/documents/download",
    );
    expect(form).toHaveAttribute("method", "post");
    expect((form.elements.namedItem("token") as HTMLInputElement).value).toBe(
      TOKEN,
    );
    expect(
      (form.elements.namedItem("document_id") as HTMLInputElement).value,
    ).toBe("019e0000-0000-7000-8000-000000000009");
    expect(await seriousAxeViolations(container)).toEqual([]);
  });

  it("el cliente le escribe al despacho y ve su mensaje", async () => {
    let sent = false;
    serve({
      [VIEW]: () =>
        jsonResponse({
          ...BASE_VIEW,
          notice_accepted: true,
          case_title: "Caso de María",
          case_status: "open",
          messages: sent
            ? [
                {
                  id: "019e0000-0000-7000-8000-000000000002",
                  body: "¿Cómo va mi caso?",
                  created_at: "2026-11-24T16:00:00Z",
                },
              ]
            : [],
        }),
      [MESSAGES]: () => {
        sent = true;
        return jsonResponse(
          {
            id: "019e0000-0000-7000-8000-000000000002",
            body: "¿Cómo va mi caso?",
            created_at: "2026-11-24T16:00:00Z",
          },
          201,
        );
      },
    });
    const user = userEvent.setup();
    await renderRoute(`${RUTA}#t=${TOKEN}`);

    expect(
      await screen.findByRole("button", { name: "Enviar mensaje" }),
    ).toHaveAttribute("aria-disabled", "true");
    await user.type(
      screen.getByRole("textbox", { name: "Su mensaje" }),
      "¿Cómo va mi caso?",
    );
    await user.click(screen.getByRole("button", { name: "Enviar mensaje" }));

    expect(
      await screen.findByRole("list", { name: "Sus mensajes" }),
    ).toBeInTheDocument();
    expect(await requests(MESSAGES)[0]!.json()).toEqual({
      token: TOKEN,
      body: "¿Cómo va mi caso?",
    });
    expect(screen.getByRole("textbox", { name: "Su mensaje" })).toHaveValue("");
    expect(
      screen.getByRole("button", { name: "Enviar mensaje" }),
    ).toHaveFocus();
    expect(
      screen.getByText("Mensaje enviado al despacho."),
    ).toBeInTheDocument();
    expect(requests(VIEW)).toHaveLength(1);
  });

  it("conserva el borrador y el acceso al caso cuando falla el envío", async () => {
    serve({
      [VIEW]: () =>
        jsonResponse({
          ...BASE_VIEW,
          notice_accepted: true,
          case_title: "Caso de María",
          case_status: "open",
        }),
      [MESSAGES]: () => jsonResponse({ status: 503 }, 503),
    });
    const user = userEvent.setup();
    await renderRoute(`${RUTA}#t=${TOKEN}`);
    const field = await screen.findByRole("textbox", { name: "Su mensaje" });
    await user.type(field, "Mensaje de prueba");
    const send = screen.getByRole("button", { name: "Enviar mensaje" });
    await user.click(send);
    expect(
      await screen.findByText(
        "No recibimos confirmación. Revise sus mensajes antes de enviarlo de nuevo.",
      ),
    ).toBeVisible();
    expect(field).toHaveValue("Mensaje de prueba");
    expect(send).toHaveFocus();
    expect(send).toHaveAttribute("aria-disabled", "true");
    await user.click(send);
    expect(requests(MESSAGES)).toHaveLength(1);
    expect(
      screen.getByRole("heading", { name: "Caso de María" }),
    ).toBeVisible();
  });

  it("permite comprobar un envío sin confirmación sin perder el borrador", async () => {
    let checked = false;
    serve({
      [VIEW]: () =>
        jsonResponse({
          ...BASE_VIEW,
          notice_accepted: true,
          case_title: "Caso de María",
          case_status: "open",
          messages: checked
            ? [
                {
                  id: "mensaje-1",
                  body: "Mensaje de prueba",
                  created_at: "2026-11-24T16:00:00Z",
                },
              ]
            : [],
        }),
      [MESSAGES]: () => {
        checked = true;
        throw new TypeError("Conexión interrumpida");
      },
    });
    const user = userEvent.setup();
    await renderRoute(`${RUTA}#t=${TOKEN}`);
    const field = await screen.findByRole("textbox", { name: "Su mensaje" });
    await user.type(field, "Mensaje de prueba");
    await user.click(screen.getByRole("button", { name: "Enviar mensaje" }));
    await user.click(
      await screen.findByRole("button", { name: "Comprobar mensajes" }),
    );

    expect(
      await screen.findByRole("list", { name: "Sus mensajes" }),
    ).toHaveTextContent("Mensaje de prueba");
    expect(field).toHaveValue("Mensaje de prueba");
    expect(
      screen.getByRole("button", { name: "Enviar mensaje" }),
    ).toHaveFocus();
    expect(
      screen.getByRole("button", { name: "Enviar mensaje" }),
    ).not.toHaveAttribute("aria-disabled");
    expect(screen.getByText(/Lista de mensajes actualizada/)).toHaveAttribute(
      "role",
      "status",
    );
    expect(requests(MESSAGES)).toHaveLength(1);
  });

  it("conserva el borrador y permite reintentar si falla la consulta de mensajes", async () => {
    let viewCount = 0;
    serve({
      [VIEW]: () => {
        viewCount += 1;
        return viewCount === 1
          ? jsonResponse({
              ...BASE_VIEW,
              notice_accepted: true,
              case_title: "Caso de María",
              case_status: "open",
            })
          : jsonResponse({ status: 503 }, 503);
      },
      [MESSAGES]: () => jsonResponse({ status: 503 }, 503),
    });
    const user = userEvent.setup();
    await renderRoute(`${RUTA}#t=${TOKEN}`);
    const field = await screen.findByRole("textbox", { name: "Su mensaje" });
    await user.type(field, "Mensaje de prueba");
    await user.click(screen.getByRole("button", { name: "Enviar mensaje" }));
    const check = await screen.findByRole("button", {
      name: "Comprobar mensajes",
    });
    await user.click(check);
    expect(
      await screen.findByText(/No pudimos actualizar la lista/),
    ).toBeVisible();
    expect(field).toHaveValue("Mensaje de prueba");
    expect(check).toHaveFocus();
    expect(requests(MESSAGES)).toHaveLength(1);
  });

  it("descarta el borrador y el caso anterior al abrir otro enlace en la misma pestaña", async () => {
    fetchMock.mockImplementation(async (input) => {
      const { token } = await (input as Request).json();
      return jsonResponse({
        ...BASE_VIEW,
        notice_accepted: true,
        case_title:
          token === TOKEN ? "Primer expediente" : "Segundo expediente",
        case_status: "open",
      });
    });
    const user = userEvent.setup();
    const { router } = await renderRoute(`${RUTA}#t=${TOKEN}`);
    await screen.findByRole("heading", { name: "Primer expediente" });
    const draft = screen.getByRole("textbox", { name: "Su mensaje" });
    await user.type(draft, "Borrador del primer expediente");
    await act(() => router.navigate(`${RUTA}#t=segundo-enlace`));
    expect(
      await screen.findByRole("heading", { name: "Segundo expediente" }),
    ).toBeVisible();
    expect(screen.getByRole("textbox", { name: "Su mensaje" })).toHaveValue("");
  });

  it("deja de mostrar el caso al abrir el portal sin enlace", async () => {
    serve({
      [VIEW]: () =>
        jsonResponse({
          ...BASE_VIEW,
          notice_accepted: true,
          case_title: "Expediente privado",
          case_status: "open",
        }),
    });
    const { router } = await renderRoute(`${RUTA}#t=${TOKEN}`);
    await screen.findByRole("heading", { name: "Expediente privado" });

    await act(() => router.navigate(RUTA));

    expect(screen.queryByText("Expediente privado")).not.toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Este enlace ya no sirve" }),
    ).toBeVisible();
    expect(requests(VIEW)).toHaveLength(1);
  });

  it("en un caso archivado no ofrece escribir", async () => {
    serve({
      [VIEW]: () =>
        jsonResponse({
          ...BASE_VIEW,
          notice_accepted: true,
          case_title: "Caso de María",
          case_status: "closed",
        }),
    });
    await renderRoute(`${RUTA}#t=${TOKEN}`);

    expect(
      await screen.findByText(/ya no recibe mensajes/),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Enviar mensaje" }),
    ).not.toBeInTheDocument();
  });

  it("sin avisos publicados lo dice con claridad", async () => {
    serve({
      [VIEW]: () =>
        jsonResponse({
          ...BASE_VIEW,
          notice_accepted: true,
          case_title: "Caso de María",
          case_status: "closed",
        }),
    });
    const { container } = await renderRoute(`${RUTA}#t=${TOKEN}`);

    expect(
      await screen.findByText(/todavía no le ha publicado avisos/),
    ).toBeInTheDocument();
    expect(screen.getByText(/Caso archivado en/)).toBeInTheDocument();
    expect(await seriousAxeViolations(container)).toEqual([]);
  });
});
