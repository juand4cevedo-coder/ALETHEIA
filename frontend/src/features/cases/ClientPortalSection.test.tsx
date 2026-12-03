import { QueryClientProvider } from "@tanstack/react-query";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { createQueryClient } from "../../api/queryClient.ts";
import * as sessionApi from "../../api/sessionFetch.ts";
import { jsonResponse } from "../../test/render.tsx";
import { ClientPortalSection } from "./ClientPortalSection.tsx";
import {
  markPortalUploadUnconfirmed,
  readPortalFileDraft,
  savePortalFileDraft,
} from "./portalFileDraft.ts";

const CASE_ID = "01890a5d-ac96-774b-bcce-b302099a8070";
const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => vi.restoreAllMocks());

function access(status: "active" | "revoked" = "active") {
  return {
    id: "01890a5d-ac96-774b-bcce-b302099a8001",
    client_name: "María Pérez",
    client_email: "maria@example.com",
    status,
    created_by_name: "Laura Gómez",
    created_at: "2026-11-22T20:00:00Z",
    expires_at: "2026-12-22T20:00:00Z",
    notice_accepted_at: null,
    last_visit_at: null,
  };
}

function renderPortal(caseOpen = true, owner = "persona") {
  return render(
    <QueryClientProvider
      client={createQueryClient({ queries: { retry: false } })}
    >
      <ClientPortalSection caseId={CASE_ID} caseOpen={caseOpen} owner={owner} />
    </QueryClientProvider>,
  );
}

it("conserva invitación y aviso para la misma cuenta al volver al portal", async () => {
  serve({ accesses: [], updates: [] });
  const user = userEvent.setup();
  const first = renderPortal();
  await user.type(screen.getByLabelText("Nombre del cliente"), "María Pérez");
  await user.type(
    screen.getByLabelText("Correo del cliente"),
    "maria@example.com",
  );
  await user.click(
    screen.getByRole("checkbox", { name: /Mi cliente me autorizó/ }),
  );
  await user.type(
    screen.getByLabelText("Nuevo aviso"),
    "Hay una actualización pendiente",
  );
  first.unmount();
  const second = renderPortal();
  expect(screen.getByLabelText("Nombre del cliente")).toHaveValue(
    "María Pérez",
  );
  expect(screen.getByLabelText("Correo del cliente")).toHaveValue(
    "maria@example.com",
  );
  expect(screen.getByLabelText("Nuevo aviso")).toHaveValue(
    "Hay una actualización pendiente",
  );
  expect(
    screen.getByRole("checkbox", { name: /Mi cliente me autorizó/ }),
  ).not.toBeChecked();
  second.unmount();
  renderPortal(true, "otra persona");
  expect(screen.getByLabelText("Nombre del cliente")).toHaveValue("");
  expect(screen.getByLabelText("Nuevo aviso")).toHaveValue("");
});

it("solicita elegir el documento otra vez si no se puede restaurar el selector", async () => {
  serve({ accesses: [], updates: [] });
  savePortalFileDraft("persona", CASE_ID, new File(["copia"], "copia.txt"));
  renderPortal();
  await waitFor(() =>
    expect(readPortalFileDraft("persona", CASE_ID)).toBeNull(),
  );
  expect(screen.getByLabelText("Archivo para el cliente")).toHaveValue("");
});

it("avisa en el portal abierto cuando una respuesta anterior se pierde", async () => {
  serve({ accesses: [], updates: [] });
  const user = userEvent.setup();
  renderPortal();
  await user.upload(
    screen.getByLabelText("Archivo para el cliente"),
    new File(["dato"], "copia.txt"),
  );
  const submitted = readPortalFileDraft("persona", CASE_ID);
  if (!submitted) throw new Error("Falta el archivo");
  act(() => markPortalUploadUnconfirmed("persona", CASE_ID));
  expect(
    screen.getByText(
      "No recibimos la confirmación. Revise la lista de documentos antes de volver a intentarlo.",
    ),
  ).toBeVisible();
});

function serve(state: {
  invited?: unknown;
  accesses: unknown[];
  updates: unknown[];
  messages?: unknown[];
  documents?: unknown[];
}) {
  fetchMock.mockImplementation(async (input) => {
    const request = input as Request;
    const path = new URL(request.url).pathname;
    if (request.method === "POST" && path.endsWith("/portal/accesses")) {
      const sent = (await request.json()) as {
        client_name: string;
        client_email: string;
      };
      state.invited = sent;
      state.accesses = [
        {
          ...access(),
          client_name: sent.client_name,
          client_email: sent.client_email,
        },
      ];
      return jsonResponse(state.accesses[0], 201);
    }
    if (request.method === "POST" && path.endsWith("/portal/updates")) {
      const sent = (await request.json()) as { body: string };
      const created = {
        id: "01890a5d-ac96-774b-bcce-b302099a8002",
        author_name: "Laura Gómez",
        body: sent.body,
        created_at: "2026-11-22T21:00:00Z",
      };
      state.updates = [created];
      return jsonResponse(created, 201);
    }
    if (request.method === "POST" && path.endsWith("/portal/messages/read")) {
      state.messages = (state.messages ?? []).map((item) => ({
        ...(item as object),
        read_at: "2026-11-22T22:00:00Z",
      }));
      return new Response(null, { status: 204 });
    }
    if (path.endsWith("/portal/messages")) {
      const items = state.messages ?? [];
      return jsonResponse({
        items,
        unread_count: items.filter(
          (item) => (item as { read_at: string | null }).read_at === null,
        ).length,
      });
    }
    if (path.endsWith("/portal/documents")) {
      return jsonResponse({ items: state.documents ?? [] });
    }
    if (request.method === "DELETE" && path.includes("/portal/documents/")) {
      state.documents = [];
      return new Response(null, { status: 204 });
    }
    if (request.method === "DELETE") {
      state.accesses = [access("revoked")];
      return new Response(null, { status: 204 });
    }
    if (path.endsWith("/portal/accesses"))
      return jsonResponse({ items: state.accesses });
    return jsonResponse({ items: state.updates });
  });
}

it("explica qué ve el cliente y que todavía no hay nadie invitado", async () => {
  serve({ accesses: [], updates: [] });
  renderPortal();

  expect(
    await screen.findByText("Todavía no invitó a ningún cliente."),
  ).toBeInTheDocument();
  expect(
    screen.getByText("Todavía no publicó ningún aviso."),
  ).toBeInTheDocument();
  expect(screen.getByText(/documentos que comparta aquí/)).toBeInTheDocument();
  expect(screen.getByText(/puede escribirle al despacho/)).toBeInTheDocument();
  expect(
    screen.getByRole("button", { name: "Enviar invitación" }),
  ).toHaveAttribute("aria-disabled", "true");
});

it("no envía un correo mal escrito", async () => {
  serve({ accesses: [], updates: [] });
  const user = userEvent.setup();
  renderPortal();
  await screen.findByText("Todavía no invitó a ningún cliente.");

  await user.type(screen.getByLabelText("Nombre del cliente"), "María Pérez");
  await user.type(screen.getByLabelText("Correo del cliente"), "maria");
  await user.click(screen.getByRole("checkbox", { name: /me autorizó/ }));
  await user.click(screen.getByRole("button", { name: "Enviar invitación" }));

  expect(
    await screen.findByText(
      "Escriba un correo válido, por ejemplo nombre@dominio.com.",
    ),
  ).toBeInTheDocument();
  expect(
    fetchMock.mock.calls.filter(
      ([input]) => (input as Request).method === "POST",
    ),
  ).toHaveLength(0);
});

it("invita a un cliente, avisa a dónde llegó el enlace y lo lista", async () => {
  const state: Parameters<typeof serve>[0] = { accesses: [], updates: [] };
  serve(state);
  const user = userEvent.setup();
  renderPortal();
  await screen.findByText("Todavía no invitó a ningún cliente.");

  await user.type(screen.getByLabelText("Nombre del cliente"), "María Pérez");
  await user.type(
    screen.getByLabelText("Correo del cliente"),
    "maria@example.com",
  );
  const enviar = screen.getByRole("button", { name: "Enviar invitación" });
  // Sin confirmar la autorización del cliente no se puede invitar (ADR-065).
  expect(enviar).toHaveAttribute("aria-disabled", "true");
  await user.click(screen.getByRole("checkbox", { name: /me autorizó/ }));
  await user.click(enviar);

  expect(
    await screen.findByText(/Registramos la invitación para maria@example.com/),
  ).toBeInTheDocument();
  expect(enviar).toHaveFocus();
  expect(enviar).toHaveAttribute("aria-disabled", "true");
  expect(
    screen
      .getAllByRole("status")
      .filter((node) => node.textContent.includes("maria@example.com")),
  ).toHaveLength(1);
  expect(
    await screen.findByRole("list", { name: "Clientes con acceso" }),
  ).toBeInTheDocument();
  expect(screen.getByText(/Aún no acepta el aviso de datos/)).toBeVisible();
  expect(state.invited).toMatchObject({ client_authorized: true });
});

it("quita el acceso de un cliente", async () => {
  serve({ accesses: [access()], updates: [] });
  const user = userEvent.setup();
  renderPortal();

  await user.click(
    await screen.findByRole("button", {
      name: "Quitar acceso a María Pérez (maria@example.com)",
    }),
  );

  expect(await screen.findByText(/Sin acceso/)).toBeInTheDocument();
  expect(
    screen.queryByRole("button", {
      name: "Quitar acceso a María Pérez (maria@example.com)",
    }),
  ).not.toBeInTheDocument();
  expect(
    screen.getByRole("heading", { name: "Clientes con acceso" }),
  ).toHaveFocus();
});

it("publica un aviso, vacía el campo y lo muestra", async () => {
  serve({ accesses: [], updates: [] });
  const user = userEvent.setup();
  renderPortal();
  await screen.findByText("Todavía no publicó ningún aviso.");

  await user.type(
    screen.getByRole("textbox", { name: "Nuevo aviso" }),
    "Se radicó la demanda",
  );
  const publicar = screen.getByRole("button", { name: "Publicar aviso" });
  publicar.focus();
  await user.keyboard("{Enter}");

  expect(await screen.findByText("Se radicó la demanda")).toBeInTheDocument();
  expect(screen.getByRole("textbox", { name: "Nuevo aviso" })).toHaveValue("");
  expect(publicar).toHaveFocus();
  expect(publicar).toHaveAttribute("aria-disabled", "true");
  expect(
    screen
      .getAllByRole("status")
      .filter((node) =>
        node.textContent.includes("El aviso ya está disponible"),
      ),
  ).toHaveLength(1);
});

it("en un caso archivado conserva lo compartido y no deja invitar ni publicar", async () => {
  const user = userEvent.setup();
  serve({ accesses: [access()], updates: [] });
  renderPortal(false);

  expect(await screen.findByText(/El caso está archivado/)).toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: "Enviar invitación" }),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: "Publicar aviso" }),
  ).not.toBeInTheDocument();

  screen.getByRole("button", { name: "Cerrar este aviso" }).focus();
  await user.keyboard("{Enter}");
  expect(
    screen.getByRole("heading", { name: "Portal del cliente" }),
  ).toHaveFocus();
});

it("muestra los mensajes de clientes y los marca como leídos al abrir", async () => {
  const state = {
    accesses: [access()],
    updates: [],
    messages: [
      {
        id: "01890a5d-ac96-774b-bcce-b302099a8003",
        client_name: "María Pérez",
        body: "¿Cómo va mi caso?",
        created_at: "2026-11-22T21:30:00Z",
        read_at: null,
      },
    ],
  };
  serve(state);
  renderPortal();

  expect(await screen.findByText("¿Cómo va mi caso?")).toBeInTheDocument();
  await waitFor(() =>
    expect(
      fetchMock.mock.calls.some(
        ([input]) =>
          (input as Request).method === "POST" &&
          new URL((input as Request).url).pathname.endsWith(
            "/portal/messages/read",
          ),
      ),
    ).toBe(true),
  );
});

it("sin mensajes de clientes lo dice y explica cómo responder", async () => {
  serve({ accesses: [], updates: [], messages: [] });
  renderPortal();

  expect(
    await screen.findByText(/Todavía no le escribió ningún cliente/),
  ).toBeInTheDocument();
});

it("lista los documentos para el cliente y deja quitarlos", async () => {
  const state = {
    accesses: [],
    updates: [],
    documents: [
      {
        id: "01890a5d-ac96-774b-bcce-b302099a8010",
        filename: "resumen.pdf",
        size_bytes: 2048,
        created_at: "2026-11-22T21:30:00Z",
        uploaded_by_name: "Laura Gómez",
        sha256: "a".repeat(64),
      },
    ],
  };
  serve(state);
  const user = userEvent.setup();
  renderPortal();

  expect(await screen.findByText("resumen.pdf")).toBeInTheDocument();
  expect(screen.getByText(/subido por Laura Gómez/)).toBeInTheDocument();
  await user.click(
    screen.getByRole("button", { name: "Quitar documento resumen.pdf" }),
  );

  expect(
    await screen.findByText("Todavía no subió ningún documento."),
  ).toBeInTheDocument();
  expect(
    screen.getByRole("heading", { name: "Documentos para el cliente" }),
  ).toHaveFocus();
});

it("avisa si no se confirma el retiro de un documento", async () => {
  serve({
    accesses: [],
    updates: [],
    documents: [
      {
        id: "01890a5d-ac96-774b-bcce-b302099a8010",
        filename: "resumen.pdf",
        size_bytes: 2048,
        created_at: "2026-11-22T21:30:00Z",
        uploaded_by_name: "Laura Gómez",
        sha256: "a".repeat(64),
      },
    ],
  });
  const original = fetchMock.getMockImplementation()!;
  fetchMock.mockImplementation(async (input, init) =>
    (input as Request).method === "DELETE"
      ? jsonResponse({}, 503)
      : original(input, init),
  );
  const user = userEvent.setup();
  renderPortal();
  await user.click(
    await screen.findByRole("button", { name: "Quitar documento resumen.pdf" }),
  );
  expect(await screen.findByText(/No recibimos confirmación/)).toBeVisible();
  expect(screen.getByText("resumen.pdf")).toBeVisible();
  expect(
    screen.getByRole("heading", { name: "Documentos para el cliente" }),
  ).toHaveFocus();
});

it("no muestra documentos desactualizados si falla la consulta después del retiro", async () => {
  serve({
    accesses: [],
    updates: [],
    documents: [
      {
        id: "01890a5d-ac96-774b-bcce-b302099a8010",
        filename: "resumen.pdf",
        size_bytes: 2048,
        created_at: "2026-11-22T21:30:00Z",
        uploaded_by_name: "Laura Gómez",
        sha256: "a".repeat(64),
      },
    ],
  });
  const original = fetchMock.getMockImplementation()!;
  let reads = 0;
  fetchMock.mockImplementation(async (input, init) => {
    const request = input as Request;
    if (
      request.method === "GET" &&
      new URL(request.url).pathname.endsWith("/portal/documents") &&
      ++reads === 2
    ) {
      return jsonResponse({}, 503);
    }
    return original(input, init);
  });
  const user = userEvent.setup();
  renderPortal();
  await user.click(
    await screen.findByRole("button", { name: "Quitar documento resumen.pdf" }),
  );
  expect(
    await screen.findByText("No pudimos consultar los documentos."),
  ).toBeVisible();
  expect(screen.queryByText("resumen.pdf")).not.toBeInTheDocument();
  await user.click(
    screen.getByRole("button", { name: "Reintentar documentos" }),
  );
  expect(
    await screen.findByText("Todavía no subió ningún documento."),
  ).toBeVisible();
});

it("asocia el archivo vacío al selector antes de enfocar", async () => {
  serve({ accesses: [], updates: [], documents: [] });
  const user = userEvent.setup();
  renderPortal();
  const file = await screen.findByLabelText("Archivo para el cliente", {
    selector: "input",
  });
  await user.upload(file, new File([], "vacio.txt"));
  const button = screen.getByRole("button", { name: "Subir documento" });
  button.focus();
  let invalidOnFocus: string | null = null;
  file.addEventListener("focus", () => {
    invalidOnFocus = file.getAttribute("aria-invalid");
  });
  fireEvent.submit(button.closest("form")!);
  expect(file).toHaveFocus();
  expect(invalidOnFocus).toBe("true");
  expect(file).toHaveAccessibleDescription(
    "Seleccione un archivo con contenido.",
  );
});

it("conserva foco y anuncia el avance real al subir un documento", async () => {
  serve({ accesses: [], updates: [], documents: [] });
  let finish!: (response: Response) => void;
  let progress!: (value: { loaded: number; total: number }) => void;
  const pending = new Promise<Response>((resolve) => {
    finish = resolve;
  });
  const upload = vi
    .spyOn(sessionApi, "sessionUpload")
    .mockImplementation((_url, _body, options) => {
      progress = options!.onProgress!;
      return pending;
    });
  const user = userEvent.setup();
  renderPortal();
  await user.upload(
    await screen.findByLabelText("Archivo para el cliente", {
      selector: "input",
    }),
    new File(["dato"], "copia.txt"),
  );
  const submit = screen.getByRole("button", { name: "Subir documento" });
  submit.focus();
  fireEvent.submit(submit.closest("form")!);
  const button = screen.getByRole("button", { name: "Subiendo" });
  expect(button).toHaveFocus();
  expect(button).toHaveAttribute("aria-disabled", "true");
  await user.keyboard("{Enter}");
  expect(upload).toHaveBeenCalledTimes(1);
  act(() => progress({ loaded: 199, total: 200 }));
  expect(screen.getByRole("progressbar")).toHaveAttribute(
    "aria-valuenow",
    "99",
  );
  expect(screen.getByRole("button", { name: "Subiendo 99%" })).toHaveFocus();
  act(() => progress({ loaded: 200, total: 200 }));
  expect(
    screen.getByText("Archivo enviado. Esperando confirmación."),
  ).toBeInTheDocument();
  finish(jsonResponse({}, 201));
  expect(
    await screen.findByText("Documento subido.", { selector: "p" }),
  ).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Subir documento" })).toHaveFocus();
});

it("permite reintentar la consulta de documentos y conserva el foco", async () => {
  serve({ accesses: [], updates: [], documents: [] });
  const original = fetchMock.getMockImplementation()!;
  let attempts = 0;
  fetchMock.mockImplementation(async (input, init) => {
    if (
      new URL((input as Request).url).pathname.endsWith("/portal/documents") &&
      ++attempts === 1
    ) {
      return jsonResponse({}, 503);
    }
    return original(input, init);
  });
  const user = userEvent.setup();
  renderPortal();
  await user.click(
    await screen.findByRole("button", { name: "Reintentar documentos" }),
  );
  const heading = screen.getByRole("heading", {
    name: "Documentos para el cliente",
  });
  expect(heading).toHaveFocus();
  expect(
    await screen.findByText("Todavía no subió ningún documento."),
  ).toBeInTheDocument();
  expect(heading).toHaveFocus();
});

it.each([
  [
    "/portal/accesses",
    "Reintentar accesos",
    "Clientes con acceso",
    "Todavía no invitó a ningún cliente.",
  ],
  [
    "/portal/messages",
    "Reintentar mensajes",
    "Mensajes de clientes",
    "Todavía no le escribió ningún cliente. Para responderle, publique un aviso o use sus canales de siempre.",
  ],
  [
    "/portal/updates",
    "Reintentar avisos",
    "Avisos para el cliente",
    "Todavía no publicó ningún aviso.",
  ],
])(
  "permite recuperar la consulta %s",
  async (path, retryName, headingName, emptyText) => {
    serve({ accesses: [], updates: [], documents: [] });
    const original = fetchMock.getMockImplementation()!;
    let attempts = 0;
    fetchMock.mockImplementation(async (input, init) => {
      if (
        new URL((input as Request).url).pathname.endsWith(path) &&
        ++attempts === 1
      ) {
        return jsonResponse({}, 503);
      }
      return original(input, init);
    });
    const user = userEvent.setup();
    renderPortal();
    const retry = await screen.findByRole("button", { name: retryName });
    expect(screen.queryByText(emptyText)).not.toBeInTheDocument();
    await user.click(retry);
    const heading = screen.getByRole("heading", { name: headingName });
    expect(heading).toHaveFocus();
    expect(await screen.findByText(emptyText)).toBeInTheDocument();
    expect(heading).toHaveFocus();
  },
);

it.each(["network", "server"])(
  "ante una respuesta incierta (%s) conserva el aviso al volver",
  async (failure) => {
    serve({ accesses: [], updates: [], documents: [] });
    const upload = vi.spyOn(sessionApi, "sessionUpload");
    if (failure === "network")
      upload.mockRejectedValue(new Error("Sin conexión"));
    else upload.mockResolvedValue(jsonResponse({}, 503));
    const user = userEvent.setup();
    const first = renderPortal();
    const file = await screen.findByLabelText("Archivo para el cliente", {
      selector: "input",
    });
    await user.upload(file, new File(["dato"], "copia.txt"));
    const button = screen.getByRole("button", { name: "Subir documento" });
    button.focus();
    fireEvent.submit(button.closest("form")!);
    expect(
      await screen.findByText(
        "No recibimos la confirmación. Revise la lista de documentos antes de volver a intentarlo.",
      ),
    ).toBeVisible();
    expect((file as HTMLInputElement).files?.[0]?.name).toBe("copia.txt");
    expect(button).toHaveFocus();
    first.unmount();
    renderPortal();
    expect(
      screen.getByText(
        "No recibimos la confirmación. Revise la lista de documentos antes de volver a intentarlo.",
      ),
    ).toBeVisible();
  },
);

it("reutiliza la clave al reintentar el mismo archivo del portal", async () => {
  serve({ accesses: [], updates: [], documents: [] });
  const upload = vi
    .spyOn(sessionApi, "sessionUpload")
    .mockRejectedValueOnce(new Error("Sin conexión"))
    .mockResolvedValueOnce(jsonResponse({}, 201));
  const user = userEvent.setup();
  renderPortal();
  await user.upload(
    await screen.findByLabelText("Archivo para el cliente", {
      selector: "input",
    }),
    new File(["dato"], "copia.txt"),
  );
  const button = screen.getByRole("button", { name: "Subir documento" });
  fireEvent.submit(button.closest("form")!);
  await screen.findByText(
    "No recibimos la confirmación. Revise la lista de documentos antes de volver a intentarlo.",
  );
  fireEvent.submit(button.closest("form")!);
  await screen.findByText("Documento subido.", { selector: "p" });
  const firstKey = upload.mock.calls[0]?.[2]?.headers?.["Idempotency-Key"];
  const secondKey = upload.mock.calls[1]?.[2]?.headers?.["Idempotency-Key"];
  expect(firstKey).toBeTruthy();
  expect(secondKey).toBe(firstKey);
});

it("confirma la subida y permite recuperar una lista que no se actualizó", async () => {
  serve({ accesses: [], updates: [], documents: [] });
  const original = fetchMock.getMockImplementation()!;
  let documentRequests = 0;
  fetchMock.mockImplementation(async (input, init) => {
    if (
      new URL((input as Request).url).pathname.endsWith("/portal/documents") &&
      ++documentRequests === 2
    ) {
      return jsonResponse({}, 503);
    }
    return original(input, init);
  });
  vi.spyOn(sessionApi, "sessionUpload").mockResolvedValue(
    jsonResponse({}, 201),
  );
  const user = userEvent.setup();
  renderPortal();
  await screen.findByText("Todavía no subió ningún documento.");
  await user.upload(
    await screen.findByLabelText("Archivo para el cliente", {
      selector: "input",
    }),
    new File(["dato"], "copia.txt"),
  );
  const button = screen.getByRole("button", { name: "Subir documento" });
  button.focus();
  fireEvent.submit(button.closest("form")!);
  expect(
    await screen.findByText(
      /El documento se subió, pero no pudimos actualizar la lista/,
    ),
  ).toBeVisible();
  expect(
    screen.getByText("Documento subido.", { selector: "p" }),
  ).toBeInTheDocument();
  expect(
    screen.queryByText("Todavía no subió ningún documento."),
  ).not.toBeInTheDocument();
  await user.click(
    screen.getByRole("button", { name: "Reintentar documentos" }),
  );
  expect(
    await screen.findByText("Todavía no subió ningún documento."),
  ).toBeInTheDocument();
  expect(
    screen.queryByText(
      /El documento se subió, pero no pudimos actualizar la lista/,
    ),
  ).not.toBeInTheDocument();
  expect(
    screen.getByRole("heading", { name: "Documentos para el cliente" }),
  ).toHaveFocus();
});

it("en un caso archivado no deja subir documentos", async () => {
  serve({ accesses: [], updates: [], documents: [] });
  renderPortal(false);

  expect(await screen.findByText(/El caso está archivado/)).toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: "Subir documento" }),
  ).not.toBeInTheDocument();
});
