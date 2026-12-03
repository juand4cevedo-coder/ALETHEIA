import { act, screen, waitFor, within } from "@testing-library/react";
import { focusManager } from "@tanstack/react-query";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { LEGAL_VERSION } from "../config/legal.ts";
import { SYSTEM_ERROR_LEAD } from "../content/messages.ts";
import { seriousAxeViolations } from "../test/axe.ts";
import { readNewCaseDraft } from "../features/cases/newCaseDraft.ts";
import { jsonResponse, renderRoute } from "../test/render.tsx";

const fetchMock = vi.fn<typeof fetch>();

type Role = "owner" | "admin" | "lawyer" | "assistant";

const CASE_ID = "01890a5d-ac96-774b-bcce-b302099a8090";
const RADICADO = "11001310500320260014300";
const FILING_NUMBER_TAKEN_PROBLEM =
  "https://aletheia.sbs/problemas/radicado-repetido";
const KEYS_UNAVAILABLE =
  "No pudimos preparar la llave de cifrado del caso. Inténtelo de nuevo en unos minutos";

function me(role: Role, emailVerified = true) {
  return {
    id: "01890a5d-ac96-774b-bcce-b302099a8057",
    full_name: "Laura Gómez",
    email: "laura@example.com",
    email_verified: emailVerified,
    organization: {
      id: "01890a5d-ac96-774b-bcce-b302099a8058",
      name: "Ruiz & Asociados",
      role,
      kind: "individual",
    },
    legal: {
      accepted_version: LEGAL_VERSION,
      current_version: LEGAL_VERSION,
      acceptance_required: false,
    },
  };
}

const CREATED = {
  id: CASE_ID,
  title: "Despido sin justa causa, Torres",
  filing_number: RADICADO,
  court: null,
  practice_area: "labor",
  internal_reference: null,
  status: "open",
  created_at: "2026-11-10T15:00:00Z",
  created_by_name: "Laura Gómez",
  member_count: 1,
};

type Handler = (request: Request) => Response | Promise<Response>;

function serve(
  role: Role,
  routes: Record<string, Handler> = {},
  emailVerified = true,
) {
  fetchMock.mockImplementation(async (input) => {
    const request = input as Request;
    const path = new URL(request.url).pathname;
    const key = `${request.method} ${path}`;
    if (routes[key]) return routes[key](request);
    if (path === "/api/v1/me") return jsonResponse(me(role, emailVerified));
    throw new Error(`Ruta inesperada: ${key}`);
  });
}

function posts(): Request[] {
  return fetchMock.mock.calls
    .map(([input]) => input as Request)
    .filter(
      (request) =>
        request.method === "POST" &&
        new URL(request.url).pathname === "/api/v1/cases",
    );
}

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

describe("Abrir un caso (HU-015)", () => {
  it.each([true, false])(
    "restaura el borrador tras reingresar solo para la misma cuenta: %s",
    async (sameAccount) => {
      let alive = true;
      let userId = me("lawyer").id;
      fetchMock.mockImplementation(async (input) => {
        const path = new URL((input as Request).url).pathname;
        if (path === "/api/v1/me")
          return alive
            ? jsonResponse({ ...me("lawyer"), id: userId })
            : jsonResponse({ status: 401 }, 401);
        if (path === "/api/v1/auth/refresh")
          return jsonResponse({ status: 401 }, 401);
        if (path === "/api/v1/auth/login") {
          alive = true;
          if (!sameAccount) userId = "otra-cuenta";
          return new Response(null, { status: 204 });
        }
        if (path === "/api/v1/auth/google/status")
          return jsonResponse({ enabled: false });
        if (path === "/api/v1/cases")
          return jsonResponse({ items: [], next_cursor: null });
        throw new Error(`Ruta inesperada: ${path}`);
      });
      const user = userEvent.setup();
      await renderRoute("/app/casos/nuevo");
      await user.type(
        await screen.findByLabelText("Título del caso"),
        "Caso pendiente",
      );
      await user.selectOptions(screen.getByLabelText(/Especialidad/), "labor");
      alive = false;
      act(() => {
        focusManager.setFocused(false);
        focusManager.setFocused(true);
      });
      await user.type(
        await screen.findByLabelText("Correo electrónico"),
        "laura@example.com",
      );
      await user.type(
        screen.getByLabelText("Contraseña"),
        "contraseña de prueba",
      );
      await user.click(screen.getByRole("button", { name: "Ingresar" }));
      expect(await screen.findByLabelText("Título del caso")).toHaveValue(
        sameAccount ? "Caso pendiente" : "",
      );
      expect(screen.getByLabelText(/Especialidad/)).toHaveValue(
        sameAccount ? "labor" : "",
      );
      focusManager.setFocused(undefined);
    },
  );
  it("abre el caso y lleva a su página", async () => {
    serve("lawyer", {
      "POST /api/v1/cases": () => jsonResponse(CREATED, 201),
      [`GET /api/v1/cases/${CASE_ID}`]: () =>
        jsonResponse({ ...CREATED, members: [], recent_events: [] }),
    });
    const user = userEvent.setup();
    const { router } = await renderRoute("/app/casos/nuevo");

    await user.type(
      await screen.findByLabelText("Título del caso"),
      "  Despido sin justa causa, Torres ",
    );
    await user.type(
      screen.getByLabelText(/Número de radicación/),
      "11001-31-05-003-2026-00143-00",
    );
    await user.selectOptions(screen.getByLabelText(/Especialidad/), "labor");
    await user.click(screen.getByRole("button", { name: "Abrir el caso" }));

    await waitFor(() =>
      expect(router.state.location.pathname).toBe(`/app/casos/${CASE_ID}`),
    );
    expect(
      readNewCaseDraft(me("lawyer").id, me("lawyer").organization.id),
    ).toBeNull();
    // La página del caso recibe «recién abierto», muestra el aviso y lo borra del historial.
    expect(
      await screen.findByText("Caso abierto. Su cadena de custodia comenzó."),
    ).toBeInTheDocument();
    const [request] = posts();
    expect(await request!.json()).toEqual({
      title: "Despido sin justa causa, Torres",
      filing_number: RADICADO,
      practice_area: "labor",
    });
  });

  it("al abrir el caso vuelve a pedir la lista de casos", async () => {
    const book = {
      items: [],
      next_cursor: null,
      totals: {
        open: 0,
        closed: 0,
        evidences: 0,
        pending_stamps: 0,
        custody_events: 0,
      },
    };
    serve("lawyer", {
      "GET /api/v1/cases": () => jsonResponse(book),
      "POST /api/v1/cases": () => jsonResponse(CREATED, 201),
      [`GET /api/v1/cases/${CASE_ID}`]: () =>
        jsonResponse({ ...CREATED, members: [], recent_events: [] }),
    });
    const user = userEvent.setup();
    const { router } = await renderRoute("/app/casos/nuevo");
    const calls = () =>
      fetchMock.mock.calls.map(([input]) => {
        const request = input as Request;
        return `${request.method} ${new URL(request.url).pathname}`;
      });
    // El conteo del menú ya pidió la lista antes de abrir el caso.
    await waitFor(() => expect(calls()).toContain("GET /api/v1/cases"));

    await user.type(
      await screen.findByLabelText("Título del caso"),
      "Despido sin justa causa, Torres",
    );
    await user.click(screen.getByRole("button", { name: "Abrir el caso" }));
    await waitFor(() =>
      expect(router.state.location.pathname).toBe(`/app/casos/${CASE_ID}`),
    );

    // Después del POST, la lista ya no está al día y se vuelve a pedir.
    await waitFor(() => {
      const after = calls().slice(calls().indexOf("POST /api/v1/cases") + 1);
      expect(after).toContain("GET /api/v1/cases");
    });
  });

  it("desglosa el radicado mientras se escribe y avisa si no tiene 23 dígitos", async () => {
    serve("owner");
    const user = userEvent.setup();
    await renderRoute("/app/casos/nuevo");

    const field = await screen.findByLabelText(/Número de radicación/);
    await user.type(field, "11001 31 05");
    const form = screen.getByRole("form", { name: "Abrir un caso" });
    const parts = within(form).getByRole("group", {
      name: "Partes del número de radicación",
    });
    expect(within(parts).getByText("001")).toBeInTheDocument();
    expect(within(parts).getByText("Ciudad")).toBeInTheDocument();
    expect(screen.getByText("Lleva 9 de 23 dígitos.")).toBeInTheDocument();

    await user.tab();
    expect(field).toHaveAttribute("aria-invalid", "true");
    expect(field).toHaveAccessibleDescription(
      expect.stringContaining(
        "El número de radicación tiene 23 dígitos. Revise que no falte ni sobre ninguno",
      ),
    );

    await user.clear(field);
    await user.type(field, RADICADO);
    expect(field).not.toHaveAttribute("aria-invalid");
    expect(screen.getByText(/^23 dígitos\./)).toBeInTheDocument();
  });

  it("la vista previa muestra el título, el radicado y «Caso creado»", async () => {
    serve("lawyer");
    const user = userEvent.setup();
    await renderRoute("/app/casos/nuevo");

    await user.type(
      await screen.findByLabelText("Título del caso"),
      "Sucesión Gómez Pardo",
    );
    await user.type(screen.getByLabelText(/Número de radicación/), RADICADO);
    await user.type(
      screen.getByLabelText(/Despacho/),
      "Juzgado 3 Laboral del Circuito de Bogotá",
    );

    const preview = screen.getByRole("region", {
      name: "Así quedará el registro de apertura",
    });
    expect(
      within(preview).getByRole("heading", { name: "Sucesión Gómez Pardo" }),
    ).toBeInTheDocument();
    expect(
      within(preview).getByText("11001 31 05 003 2026 00143 00"),
    ).toBeInTheDocument();
    expect(
      within(preview).getByText("Juzgado 3 Laboral del Circuito de Bogotá"),
    ).toBeInTheDocument();
    expect(
      within(preview).getByText("Laura Gómez (Abogado)"),
    ).toBeInTheDocument();
    expect(within(preview).getByText("Ruiz & Asociados")).toBeInTheDocument();
    expect(within(preview).getByText("Caso creado")).toBeInTheDocument();
    expect(preview).not.toHaveTextContent(/certific|valida la prueba/i);
  });

  it("conserva el foco e impide otro envío mientras se abre el caso", async () => {
    let release: (response: Response) => void = () => {};
    serve("owner", {
      "POST /api/v1/cases": () =>
        new Promise<Response>((resolve) => {
          release = resolve;
        }),
    });
    const user = userEvent.setup();
    const { router } = await renderRoute("/app/casos/nuevo");
    const field = await screen.findByLabelText("Título del caso");
    await user.type(field, "Sucesión Gómez Pardo");
    const button = screen.getByRole("button", { name: "Abrir el caso" });
    await user.dblClick(button);

    const busy = await screen.findByRole("button", {
      name: "Abriendo el caso",
    });
    expect(busy).toHaveAttribute("aria-disabled", "true");
    expect(busy).toHaveFocus();
    await user.keyboard("{Enter}");
    expect(field).toBeDisabled();
    await user.click(screen.getByRole("link", { name: "Cancelar" }));
    expect(router.state.location.pathname).toBe("/app/casos/nuevo");
    expect(posts()).toHaveLength(1);
    release(jsonResponse(CREATED, 201));
  });

  it("con un error de la API conserva lo escrito y enfoca el campo", async () => {
    serve("lawyer", {
      "POST /api/v1/cases": () =>
        jsonResponse(
          {
            type: FILING_NUMBER_TAKEN_PROBLEM,
            status: 409,
            detail:
              "Ya hay un caso con este número de radicación en su organización",
          },
          409,
        ),
    });
    const user = userEvent.setup();
    await renderRoute("/app/casos/nuevo");

    const title = await screen.findByLabelText("Título del caso");
    await user.type(title, "Sucesión Gómez Pardo");
    const filing = screen.getByLabelText(/Número de radicación/);
    await user.type(filing, RADICADO);
    let invalidOnFocus: string | null = null;
    filing.addEventListener("focus", () => {
      invalidOnFocus = filing.getAttribute("aria-invalid");
    });
    await user.click(screen.getByRole("button", { name: "Abrir el caso" }));

    await waitFor(() => expect(filing).toHaveFocus());
    expect(filing).toHaveAttribute("aria-invalid", "true");
    expect(invalidOnFocus).toBe("true");
    expect(filing).toHaveAccessibleDescription(
      expect.stringContaining(
        "Ya hay un caso con este número de radicación en su organización",
      ),
    );
    expect(title).toHaveValue("Sucesión Gómez Pardo");
    expect(filing).toHaveValue(RADICADO);
  });

  it("el 409 de solo lectura no se confunde con el radicado repetido", async () => {
    const readOnly =
      "Su organización está en solo lectura: puede consultar y exportar, pero no abrir casos hasta reactivar el plan.";
    serve("owner", {
      "POST /api/v1/cases": () =>
        jsonResponse(
          { type: "about:blank", status: 409, detail: readOnly },
          409,
        ),
    });
    const user = userEvent.setup();
    await renderRoute("/app/casos/nuevo");

    await user.type(
      await screen.findByLabelText("Título del caso"),
      "Sucesión Gómez Pardo",
    );
    const filing = screen.getByLabelText(/Número de radicación/);
    await user.type(filing, RADICADO);
    await user.click(screen.getByRole("button", { name: "Abrir el caso" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(readOnly);
    expect(filing).not.toHaveAttribute("aria-invalid");
  });

  it("sin KMS explica que no se pudo preparar la llave", async () => {
    serve("owner", {
      "POST /api/v1/cases": () =>
        jsonResponse(
          { type: "about:blank", status: 503, detail: KEYS_UNAVAILABLE },
          503,
        ),
    });
    const user = userEvent.setup();
    await renderRoute("/app/casos/nuevo");

    await user.type(
      await screen.findByLabelText("Título del caso"),
      "Sucesión Gómez Pardo",
    );
    await user.click(screen.getByRole("button", { name: "Abrir el caso" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      KEYS_UNAVAILABLE,
    );
  });

  it("con la base caída muestra el detalle de la API, no el de KMS", async () => {
    const unavailable = "El servicio no está disponible en este momento.";
    serve("owner", {
      "POST /api/v1/cases": () =>
        jsonResponse(
          { type: "about:blank", status: 503, detail: unavailable },
          503,
        ),
    });
    const user = userEvent.setup();
    await renderRoute("/app/casos/nuevo");

    await user.type(
      await screen.findByLabelText("Título del caso"),
      "Sucesión Gómez Pardo",
    );
    await user.click(screen.getByRole("button", { name: "Abrir el caso" }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(unavailable);
    expect(alert).not.toHaveTextContent(KEYS_UNAVAILABLE);
  });

  it("un 503 sin detalle muestra el error del sistema", async () => {
    serve("owner", {
      "POST /api/v1/cases": () => new Response(null, { status: 503 }),
    });
    const user = userEvent.setup();
    await renderRoute("/app/casos/nuevo");

    await user.type(
      await screen.findByLabelText("Título del caso"),
      "Sucesión Gómez Pardo",
    );
    await user.click(screen.getByRole("button", { name: "Abrir el caso" }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(SYSTEM_ERROR_LEAD);
    expect(alert).not.toHaveTextContent(KEYS_UNAVAILABLE);
  });

  it("el aviso de privacidad dice quién ve los datos y no promete nada sobre evidencias", async () => {
    serve("owner");
    await renderRoute("/app/casos/nuevo");

    await screen.findByLabelText("Título del caso");
    const notice = screen.getByText(
      /Estos campos los ve todo el equipo del caso\./,
    );
    expect(notice).toHaveTextContent(/^No escriba aquí datos sensibles/);
    // La carga de evidencias aún no existe: el aviso no habla de ellas.
    expect(notice).not.toHaveTextContent(/evidencia|cifrad/i);
  });

  it("sin título no envía y enfoca el campo", async () => {
    serve("owner");
    const user = userEvent.setup();
    await renderRoute("/app/casos/nuevo");

    const title = await screen.findByLabelText("Título del caso");
    await user.type(title, "   ");
    await user.click(screen.getByRole("button", { name: "Abrir el caso" }));

    expect(title).toHaveFocus();
    expect(title).toHaveAttribute("aria-invalid", "true");
    expect(posts()).toHaveLength(0);
  });

  it("con el correo sin verificar, el botón abre el aviso con «Verifique su correo para abrir casos»", async () => {
    serve("lawyer", {}, false);
    const user = userEvent.setup();
    await renderRoute("/app/casos/nuevo");

    await user.type(
      await screen.findByLabelText("Título del caso"),
      "Sucesión Gómez Pardo",
    );
    await user.click(screen.getByRole("button", { name: "Abrir el caso" }));

    const dialog = screen.getByRole("dialog", { name: "Verifique su correo" });
    expect(dialog).toHaveTextContent(
      "Verifique su correo para abrir casos. Le enviamos un enlace al crear la cuenta; si venció, pida uno nuevo",
    );
    expect(
      within(dialog).getByRole("button", { name: "Enviarme un enlace nuevo" }),
    ).toBeInTheDocument();
    // La sesión ya conoce el correo: el diálogo lo muestra y no lo vuelve a pedir.
    expect(
      within(dialog).queryByLabelText("Correo electrónico"),
    ).not.toBeInTheDocument();
    expect(within(dialog).getByText(/^Llegará a/)).toHaveTextContent(
      /^Llegará a \S+@\S+\.$/,
    );
    expect(posts()).toHaveLength(0);
  });

  it("un asistente que llega por la URL ve que no puede abrir casos", async () => {
    serve("assistant");
    await renderRoute("/app/casos/nuevo");

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "No tiene permiso para esta acción.",
    );
    expect(
      screen.queryByRole("button", { name: "Abrir el caso" }),
    ).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Título del caso")).not.toBeInTheDocument();
  });

  it("sin violaciones de axe", async () => {
    serve("owner");
    const user = userEvent.setup();
    const { container } = await renderRoute("/app/casos/nuevo");

    await user.type(
      await screen.findByLabelText(/Número de radicación/),
      "1100131",
    );
    await user.tab();
    expect(await seriousAxeViolations(container)).toEqual([]);
  });
});

describe("Inicio del espacio de trabajo", () => {
  it.each(["owner", "admin", "lawyer", "assistant"] as const)(
    "un %s tiene las acciones de su rol y llega al libro de casos",
    async (role) => {
      serve(role);
      const user = userEvent.setup();
      const { router } = await renderRoute("/app");

      await screen.findByRole("heading", { level: 1, name: /, Laura$/ });
      // El administrador y el asistente no abren casos (ADR-056).
      const opensCases = role === "owner" || role === "lawyer";
      if (!opensCases) {
        expect(
          screen.queryByRole("link", { name: "Abrir un caso" }),
        ).not.toBeInTheDocument();
      } else {
        expect(
          screen.getByRole("link", { name: "Abrir un caso" }),
        ).toHaveAttribute("href", "/app/casos/nuevo");
      }
      // Quien abre casos tiene esa acción en la bienvenida y llega al libro por el menú; quien
      // no los abre tiene el acceso a sus casos asignados.
      await user.click(
        opensCases
          ? screen.getAllByRole("link", { name: /^Casos/ })[0]!
          : screen.getByRole("link", { name: "Ver mis casos asignados" }),
      );
      await waitFor(() =>
        expect(router.state.location.pathname).toBe("/app/casos"),
      );
    },
  );
});

it("agrupa los datos del caso y los del proceso, y sugiere los despachos ya usados", async () => {
  serve("owner", {
    "GET /api/v1/cases": () =>
      jsonResponse({
        items: [
          { court: "Juzgado 3 Laboral de Medellín" },
          { court: "Juzgado 12 Civil del Circuito de Bogotá" },
          { court: "Juzgado 3 Laboral de Medellín" },
          { court: null },
        ],
        next_cursor: null,
        totals: null,
      }),
  });
  await renderRoute("/app/casos/nuevo");

  const proceso = await screen.findByRole("group", {
    name: /Proceso judicial/,
  });
  expect(
    within(proceso).getByLabelText("Número de radicación (opcional)"),
  ).toBeInTheDocument();
  const despacho = within(proceso).getByLabelText("Despacho (opcional)");
  expect(
    screen.getByRole("group", { name: "Datos del caso" }),
  ).toContainElement(screen.getByLabelText("Título del caso"));
  await waitFor(() => expect(despacho).toHaveAttribute("list"));
  const lista = document.getElementById(despacho.getAttribute("list")!)!;
  expect(
    [...lista.querySelectorAll("option")].map((option) => option.value),
  ).toEqual([
    "Juzgado 12 Civil del Circuito de Bogotá",
    "Juzgado 3 Laboral de Medellín",
  ]);
});
