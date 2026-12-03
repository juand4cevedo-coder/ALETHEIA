import { act, screen, waitFor, within } from "@testing-library/react";
import { focusManager } from "@tanstack/react-query";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { LEGAL_VERSION } from "../config/legal.ts";
import { seriousAxeViolations } from "../test/axe.ts";
import { jsonResponse, renderRoute } from "../test/render.tsx";

const fetchMock = vi.fn<typeof fetch>();

const ORGANIZATION_ID = "01890a5d-ac96-774b-bcce-b302099a8058";

function me(role: "owner" | "admin" | "lawyer" | "assistant") {
  return {
    id: "01890a5d-ac96-774b-bcce-b302099a8057",
    full_name: "Ana Restrepo",
    email: "ana@example.com",
    email_verified: true,
    organization: { id: ORGANIZATION_ID, name: "Restrepo Abogados", role },
    legal: {
      accepted_version: LEGAL_VERSION,
      current_version: LEGAL_VERSION,
      acceptance_required: false,
    },
  };
}

const MEMBERS = {
  items: [
    {
      user_id: "01890a5d-ac96-774b-bcce-b302099a8057",
      full_name: "Ana Restrepo",
      email: "ana@example.com",
      role: "owner",
      joined_at: "2026-11-01T15:00:00Z",
    },
    {
      user_id: "01890a5d-ac96-774b-bcce-b302099a8060",
      full_name: "Carlos Gómez",
      email: "carlos@example.com",
      role: "lawyer",
      joined_at: "2026-11-03T15:00:00Z",
    },
  ],
  next_cursor: null,
  seats: { used: 3, included: 8, extra_user_price_cop: null, full: false },
};

const PENDING = {
  id: "01890a5d-ac96-774b-bcce-b302099a8070",
  email: "laura@example.com",
  role: "assistant",
  invited_at: "2026-11-06T15:00:00Z",
  expires_at: "2026-11-09T15:00:00Z",
  expired: false,
};

function problem(status: number, detail?: string): Response {
  return jsonResponse({ type: "about:blank", status, detail }, status);
}

function requests(method: string, path: string): Request[] {
  return fetchMock.mock.calls
    .map(([input]) => input as Request)
    .filter(
      (request) =>
        request.method === method && new URL(request.url).pathname === path,
    );
}

type Handler = (request: Request) => Response | Promise<Response>;

/** Una API mínima: el perfil con el rol dado y las rutas que la prueba agrega. */
function serve(
  role: "owner" | "admin" | "lawyer" | "assistant",
  routes: Record<string, Handler> = {},
) {
  fetchMock.mockImplementation(async (input) => {
    const request = input as Request;
    const path = new URL(request.url).pathname;
    const key = `${request.method} ${path}`;
    if (routes[key]) return routes[key](request);
    if (path === "/api/v1/me") return jsonResponse(me(role));
    if (key === "GET /api/v1/organization/members")
      return jsonResponse(MEMBERS);
    if (key === "GET /api/v1/organization/invitations") {
      return jsonResponse({ items: [PENDING], next_cursor: null });
    }
    throw new Error(`Ruta inesperada: ${key}`);
  });
}

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

describe("Menú del espacio de trabajo (CMP-UI-011)", () => {
  it("el propietario ve Equipo y llega a la sección", async () => {
    serve("owner");
    const user = userEvent.setup();
    const { router } = await renderRoute("/app");

    const nav = await screen.findByRole("navigation", {
      name: "Espacio de trabajo",
    });
    await user.click(within(nav).getByRole("link", { name: "Equipo" }));

    await waitFor(() =>
      expect(router.state.location.pathname).toBe("/app/miembros"),
    );
    // Equipo se descarga aparte al abrirla: en el navegador simulado puede tardar más de 1 s.
    await screen.findByRole(
      "heading",
      { level: 1, name: "Equipo" },
      { timeout: 4000 },
    );
    expect(within(nav).getByRole("link", { name: "Equipo" })).toHaveAttribute(
      "aria-current",
      "page",
    );
  });

  it.each(["lawyer", "assistant"] as const)(
    "un %s no ve Equipo en el menú",
    async (role) => {
      serve(role);
      await renderRoute("/app");

      const nav = await screen.findByRole("navigation", {
        name: "Espacio de trabajo",
      });
      expect(
        within(nav).queryByRole("link", { name: "Equipo" }),
      ).not.toBeInTheDocument();
      expect(
        within(nav).getByRole("link", { name: "Mi cuenta" }),
      ).toBeInTheDocument();
    },
  );
});

describe("Miembros e invitaciones (UI-021, HU-011)", () => {
  it.each([true, false])(
    "recupera la invitación al reingresar solo para la misma cuenta: %s",
    async (sameAccount) => {
      let alive = true;
      let userId = me("owner").id;
      serve("owner");
      const original = fetchMock.getMockImplementation()!;
      fetchMock.mockImplementation(async (input, init) => {
        const path = new URL((input as Request).url).pathname;
        if (path === "/api/v1/me")
          return alive
            ? jsonResponse({ ...me("owner"), id: userId })
            : problem(401);
        if (path === "/api/v1/auth/refresh") return problem(401);
        if (path === "/api/v1/auth/login") {
          alive = true;
          if (!sameAccount) userId = "otra-cuenta";
          return new Response(null, { status: 204 });
        }
        if (path === "/api/v1/auth/google/status")
          return jsonResponse({ enabled: false });
        return original(input, init);
      });
      const user = userEvent.setup();
      await renderRoute("/app/miembros");
      await user.click(
        await screen.findByRole("button", { name: "Invitar a una persona" }),
      );
      let dialog = screen.getByRole("dialog", {
        name: "Invitar a una persona",
      });
      await user.type(
        within(dialog).getByLabelText("Correo electrónico"),
        "equipo@example.com",
      );
      await user.selectOptions(within(dialog).getByLabelText("Rol"), "admin");
      alive = false;
      act(() => {
        focusManager.setFocused(false);
        focusManager.setFocused(true);
      });
      await screen.findByLabelText("Contraseña");
      await user.type(
        await screen.findByLabelText("Correo electrónico"),
        "ana@example.com",
      );
      await user.type(
        screen.getByLabelText("Contraseña"),
        "contraseña de prueba",
      );
      await user.click(screen.getByRole("button", { name: "Ingresar" }));
      await user.click(
        await screen.findByRole("button", { name: "Invitar a una persona" }),
      );
      dialog = screen.getByRole("dialog", { name: "Invitar a una persona" });
      expect(within(dialog).getByLabelText("Correo electrónico")).toHaveValue(
        sameAccount ? "equipo@example.com" : "",
      );
      expect(within(dialog).getByLabelText("Rol")).toHaveValue(
        sameAccount ? "admin" : "lawyer",
      );
      focusManager.setFocused(undefined);
    },
  );
  it("muestra las personas, las invitaciones pendientes y el cupo", async () => {
    serve("owner");
    const { container } = await renderRoute("/app/miembros");

    expect(await screen.findByText("Carlos Gómez")).toBeInTheDocument();
    expect(screen.getByText("laura@example.com")).toBeInTheDocument();
    expect(screen.getByRole("meter")).toHaveAttribute("aria-valuenow", "3");
    expect(screen.getByText(/de 8 usuarios en uso/)).toBeInTheDocument();
    // Una invitación pendiente ocupa un cupo, en cualquier plan.
    expect(
      screen.getByText(
        "Cuentan los miembros y las invitaciones que siguen abiertas.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", {
        name: "Revocar la invitación de laura@example.com",
      }),
    ).toBeInTheDocument();
    expect(await seriousAxeViolations(container)).toEqual([]);
  });

  it("busca por nombre o correo, filtra por rol y conserva los filtros en la dirección", async () => {
    serve("owner");
    const user = userEvent.setup();
    const { router } = await renderRoute("/app/miembros");
    const people = (await screen.findByText("Carlos Gómez")).closest(
      "section",
    )!;

    await user.type(
      screen.getByRole("searchbox", {
        name: "Buscar personas e invitaciones",
      }),
      "carlos",
    );
    expect(within(people).getByText("Carlos Gómez")).toBeInTheDocument();
    expect(within(people).queryByText("Ana Restrepo")).not.toBeInTheDocument();
    expect(router.state.location.search).toContain("buscar=carlos");

    await user.selectOptions(
      screen.getByLabelText("Filtrar por rol"),
      "lawyer",
    );
    expect(router.state.location.search).toContain("rol=lawyer");
    await user.click(screen.getByRole("button", { name: "Limpiar filtros" }));
    expect(router.state.location.search).toBe("");
  });

  it("invita con el correo y el rol elegidos y confirma el envío", async () => {
    serve("admin", {
      "POST /api/v1/organization/invitations": () =>
        jsonResponse(
          { ...PENDING, email: "marta@example.com", role: "admin" },
          201,
        ),
    });
    const user = userEvent.setup();
    await renderRoute("/app/miembros");

    await user.click(
      await screen.findByRole("button", { name: "Invitar a una persona" }),
    );
    const dialog = screen.getByRole("dialog", {
      name: "Invitar a una persona",
    });
    await user.type(
      within(dialog).getByLabelText("Correo electrónico"),
      " marta@example.com ",
    );
    await user.selectOptions(within(dialog).getByLabelText("Rol"), "admin");
    expect(
      within(dialog).getByText(/Lleva la parte administrativa/),
    ).toBeInTheDocument();
    await user.click(
      within(dialog).getByRole("button", { name: "Enviar la invitación" }),
    );

    expect(await screen.findByRole("status")).toHaveTextContent(
      "Registramos la invitación para marta@example.com.",
    );
    const [request] = requests("POST", "/api/v1/organization/invitations");
    expect(await request!.json()).toEqual({
      email: "marta@example.com",
      role: "admin",
    });
  });

  it("mantiene el foco y evita envíos repetidos mientras se procesa la invitación", async () => {
    let resolve: ((response: Response) => void) | undefined;
    serve("owner", {
      "POST /api/v1/organization/invitations": () =>
        new Promise<Response>((done) => {
          resolve = done;
        }),
    });
    const user = userEvent.setup();
    await renderRoute("/app/miembros");
    await user.click(
      await screen.findByRole("button", { name: "Invitar a una persona" }),
    );
    const dialog = screen.getByRole("dialog", {
      name: "Invitar a una persona",
    });
    await user.type(
      within(dialog).getByLabelText("Correo electrónico"),
      "equipo@example.com",
    );
    const submit = within(dialog).getByRole("button", {
      name: "Enviar la invitación",
    });
    await user.click(submit);
    expect(submit).toHaveFocus();
    expect(submit).toHaveAttribute("aria-disabled", "true");
    await user.click(submit);
    expect(requests("POST", "/api/v1/organization/invitations")).toHaveLength(
      1,
    );
    resolve?.(jsonResponse(PENDING, 201));
    await screen.findByRole("status");
  });

  it("valida el correo antes de enviar", async () => {
    serve("owner");
    const user = userEvent.setup();
    await renderRoute("/app/miembros");

    await user.click(
      await screen.findByRole("button", { name: "Invitar a una persona" }),
    );
    await user.type(screen.getByLabelText("Correo electrónico"), "marta");
    await user.click(
      screen.getByRole("button", { name: "Enviar la invitación" }),
    );

    expect(screen.getByLabelText("Correo electrónico")).toHaveAttribute(
      "aria-invalid",
      "true",
    );
    expect(requests("POST", "/api/v1/organization/invitations")).toHaveLength(
      0,
    );
  });

  it("si el correo ya es miembro, lo dice junto al campo", async () => {
    serve("owner", {
      "POST /api/v1/organization/invitations": () =>
        problem(409, "Esta persona ya es miembro de su organización."),
    });
    const user = userEvent.setup();
    await renderRoute("/app/miembros");

    await user.click(
      await screen.findByRole("button", { name: "Invitar a una persona" }),
    );
    const email = screen.getByLabelText("Correo electrónico");
    await user.type(email, "carlos@example.com");
    await user.click(
      screen.getByRole("button", { name: "Enviar la invitación" }),
    );

    expect(
      await screen.findByText("Esta persona ya es miembro de su organización."),
    ).toBeInTheDocument();
    await waitFor(() => expect(email).toHaveFocus());
    expect(email).toHaveAttribute("aria-invalid", "true");
  });

  it("con el plan lleno no ofrece invitar y explica cómo seguir", async () => {
    serve("owner", {
      "GET /api/v1/organization/members": () =>
        jsonResponse({
          ...MEMBERS,
          seats: {
            used: 2,
            included: 2,
            extra_user_price_cop: null,
            full: true,
          },
        }),
    });
    await renderRoute("/app/miembros");

    expect(
      await screen.findByText(
        /Su plan incluye 2 usuarios y todas están en uso/,
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", {
        name: "cambie de plan en Plan y facturación",
      }),
    ).toHaveAttribute("href", "/app/facturacion");
    expect(
      screen.queryByRole("button", { name: "Invitar a una persona" }),
    ).not.toBeInTheDocument();
  });

  it("a quien administra pero no es el responsable le dice a quién pedir el cambio de plan", async () => {
    serve("admin", {
      "GET /api/v1/organization/members": () =>
        jsonResponse({
          ...MEMBERS,
          seats: {
            used: 1,
            included: 1,
            extra_user_price_cop: null,
            full: true,
          },
        }),
    });
    await renderRoute("/app/miembros");

    expect(
      await screen.findByText(/pida a la persona responsable del despacho/),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: /cambie de plan/ }),
    ).not.toBeInTheDocument();
  });

  it("permite al propietario de la plataforma invitar sin cupo del plan", async () => {
    serve("owner", {
      "GET /api/v1/organization/members": () =>
        jsonResponse({
          ...MEMBERS,
          seats: {
            used: 2,
            included: 2,
            extra_user_price_cop: null,
            full: false,
            owner_exempt: true,
          },
        }),
    });
    await renderRoute("/app/miembros");

    expect(
      await screen.findByText(
        /Su cuenta de propietario puede invitar personas sin límite/,
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Invitar a una persona" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByText(/Su plan ya no tiene cupo/),
    ).not.toBeInTheDocument();
  });

  it("revoca una invitación después de confirmarlo", async () => {
    let revoked = false;
    serve("owner", {
      [`DELETE /api/v1/organization/invitations/${PENDING.id}`]: () => {
        revoked = true;
        return new Response(null, { status: 204 });
      },
      "GET /api/v1/organization/invitations": () =>
        jsonResponse({ items: revoked ? [] : [PENDING], next_cursor: null }),
    });
    const user = userEvent.setup();
    await renderRoute("/app/miembros");

    await user.click(
      await screen.findByRole("button", {
        name: "Revocar la invitación de laura@example.com",
      }),
    );
    const dialog = screen.getByRole("dialog", {
      name: "¿Revocar la invitación?",
    });
    expect(
      within(dialog).getByRole("button", { name: "Cancelar" }),
    ).toHaveFocus();
    await user.click(
      within(dialog).getByRole("button", { name: "Revocar la invitación" }),
    );

    expect(
      await screen.findByText(/No hay invitaciones pendientes/),
    ).toBeInTheDocument();
    expect(revoked).toBe(true);
  });

  it("un abogado que abre la dirección ve que no tiene permiso", async () => {
    serve("lawyer");
    await renderRoute("/app/miembros");

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "No tiene permiso para esta acción.",
    );
    expect(requests("GET", "/api/v1/organization/members")).toHaveLength(0);
  });
});

describe("Cambiar el rol y retirar (UI-021, HU-013)", () => {
  const CARLOS = MEMBERS.items[1]!;
  const CARLOS_PATH = `/api/v1/organization/members/${CARLOS.user_id}`;

  it("solo ofrece gestionar a quien se puede: no al propietario ni a uno mismo", async () => {
    serve("admin", {
      "GET /api/v1/organization/members": () =>
        jsonResponse({
          ...MEMBERS,
          items: [
            ...MEMBERS.items,
            {
              user_id: "01890a5d-ac96-774b-bcce-b302099a8099",
              full_name: "Ana Restrepo",
              email: "ana@example.com",
              role: "admin",
              joined_at: "2026-11-04T15:00:00Z",
            },
          ],
        }),
    });
    const { container } = await renderRoute("/app/miembros");

    await screen.findByText("Carlos Gómez");
    // Quien tiene la sesión (la primera Ana, propietaria) no se gestiona: quedan Carlos y la
    // otra Ana.
    expect(
      screen.getAllByRole("button", { name: /^Cambiar el rol de / }),
    ).toHaveLength(2);
    expect(
      screen.getByRole("button", { name: "Retirar a Ana Restrepo" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Cambiar el rol de Carlos Gómez" }),
    ).toBeInTheDocument();
    expect(await seriousAxeViolations(container)).toEqual([]);
  });

  it("el propietario entrega el despacho con su contraseña y el administrador no ve el botón", async () => {
    let sent: Record<string, unknown> | null = null;
    serve("owner", {
      "POST /api/v1/organization/ownership-transfer": async (request) => {
        sent = (await request.clone().json()) as Record<string, unknown>;
        return jsonResponse({ ...CARLOS, role: "owner" });
      },
    });
    const user = userEvent.setup();
    await renderRoute("/app/miembros");

    await user.click(
      await screen.findByRole("button", {
        name: "Entregar el despacho a Carlos Gómez",
      }),
    );
    await user.click(
      screen.getByRole("button", { name: "Entregar el despacho" }),
    );
    expect(
      await screen.findByText("Escriba su contraseña para confirmar."),
    ).toBeInTheDocument();
    expect(sent).toBeNull();

    await user.type(
      screen.getByLabelText("Confirme su contraseña actual"),
      "Contrasena-segura-1",
    );
    await user.click(
      screen.getByRole("button", { name: "Entregar el despacho" }),
    );

    await waitFor(() =>
      expect(sent).toEqual({
        user_id: CARLOS.user_id,
        previous_owner_role: "lawyer",
        password: "Contrasena-segura-1",
      }),
    );
  });

  it("quien administra pero no es el propietario no puede entregar el despacho", async () => {
    serve("admin", {});
    await renderRoute("/app/miembros");

    await screen.findByText("Carlos Gómez");
    expect(
      screen.queryByRole("button", { name: /^Entregar el despacho a / }),
    ).not.toBeInTheDocument();
  });

  it("cambia el rol con lo que permite cada uno y refresca la lista", async () => {
    let role = "lawyer";
    serve("owner", {
      [`PATCH ${CARLOS_PATH}`]: async (request) => {
        role = ((await request.clone().json()) as { role: string }).role;
        return jsonResponse({ ...CARLOS, role });
      },
      "GET /api/v1/organization/members": () =>
        jsonResponse({
          ...MEMBERS,
          items: [MEMBERS.items[0], { ...CARLOS, role }],
        }),
    });
    const user = userEvent.setup();
    await renderRoute("/app/miembros");

    await user.click(
      await screen.findByRole("button", {
        name: "Cambiar el rol de Carlos Gómez",
      }),
    );
    const dialog = screen.getByRole("dialog", { name: "Cambiar el rol" });
    const select = within(dialog).getByLabelText("Rol");
    expect(select).toHaveValue("lawyer");
    await user.selectOptions(select, "assistant");
    expect(
      within(dialog).getByText(/Trabaja en los casos que le asignen/),
    ).toBeInTheDocument();
    await user.click(
      within(dialog).getByRole("button", { name: "Guardar el rol" }),
    );

    await waitFor(() =>
      expect(
        screen.queryByRole("dialog", { name: "Cambiar el rol" }),
      ).toBeNull(),
    );
    const people = screen.getByRole("region", { name: "Personas" });
    expect(await within(people).findByText("Asistente")).toBeInTheDocument();
    expect(within(people).queryByText("Abogado")).not.toBeInTheDocument();
    const [request] = requests("PATCH", CARLOS_PATH);
    expect(await request!.json()).toEqual({ role: "assistant" });
  });

  it("si no cambia el rol, cierra sin llamar a la API", async () => {
    serve("owner");
    const user = userEvent.setup();
    await renderRoute("/app/miembros");

    await user.click(
      await screen.findByRole("button", {
        name: "Cambiar el rol de Carlos Gómez",
      }),
    );
    await user.click(screen.getByRole("button", { name: "Guardar el rol" }));

    await waitFor(() =>
      expect(
        screen.queryByRole("dialog", { name: "Cambiar el rol" }),
      ).toBeNull(),
    );
    expect(requests("PATCH", CARLOS_PATH)).toHaveLength(0);
  });

  it("muestra el texto de la API si el cambio se rechaza", async () => {
    serve("owner", {
      [`PATCH ${CARLOS_PATH}`]: () =>
        problem(403, "Nadie puede cambiar el rol del propietario."),
    });
    const user = userEvent.setup();
    await renderRoute("/app/miembros");

    await user.click(
      await screen.findByRole("button", {
        name: "Cambiar el rol de Carlos Gómez",
      }),
    );
    const dialog = screen.getByRole("dialog", { name: "Cambiar el rol" });
    await user.selectOptions(within(dialog).getByLabelText("Rol"), "admin");
    await user.click(
      within(dialog).getByRole("button", { name: "Guardar el rol" }),
    );

    expect(await within(dialog).findByRole("alert")).toHaveTextContent(
      "Nadie puede cambiar el rol del propietario.",
    );
  });

  it("retira a una persona después de confirmarlo", async () => {
    let removed = false;
    serve("owner", {
      [`DELETE ${CARLOS_PATH}`]: () => {
        removed = true;
        return new Response(null, { status: 204 });
      },
      "GET /api/v1/organization/members": () =>
        jsonResponse({
          ...MEMBERS,
          items: removed ? [MEMBERS.items[0]] : MEMBERS.items,
        }),
    });
    const user = userEvent.setup();
    await renderRoute("/app/miembros");

    await user.click(
      await screen.findByRole("button", { name: "Retirar a Carlos Gómez" }),
    );
    const dialog = screen.getByRole("dialog", {
      name: "¿Retirar a esta persona?",
    });
    expect(
      within(dialog).getByText(/Sus sesiones se cierran en este momento/),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByRole("button", { name: "Cancelar" }),
    ).toHaveFocus();
    await user.click(
      within(dialog).getByRole("button", {
        name: "Retirar de la organización",
      }),
    );

    expect(await screen.findByRole("status")).toHaveTextContent(
      "Carlos Gómez ya no pertenece a la organización",
    );
    await waitFor(() =>
      expect(screen.queryByText("carlos@example.com")).not.toBeInTheDocument(),
    );
    expect(removed).toBe(true);
  });

  it("cancelar el retiro no llama a la API", async () => {
    serve("owner");
    const user = userEvent.setup();
    await renderRoute("/app/miembros");

    await user.click(
      await screen.findByRole("button", { name: "Retirar a Carlos Gómez" }),
    );
    await user.click(screen.getByRole("button", { name: "Cancelar" }));

    expect(requests("DELETE", CARLOS_PATH)).toHaveLength(0);
  });
});
