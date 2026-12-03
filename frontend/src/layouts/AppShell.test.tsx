import { focusManager } from "@tanstack/react-query";
import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { LEGAL_VERSION } from "../config/legal.ts";
import {
  readSupportDraft,
  saveSupportDraft,
} from "../features/support/draft.ts";
import { allAxeViolations, seriousAxeViolations } from "../test/axe.ts";
import { jsonResponse, renderRoute } from "../test/render.tsx";

const fetchMock = vi.fn<typeof fetch>();

const ME = {
  id: "01890a5d-ac96-774b-bcce-b302099a8057",
  full_name: "Ana Restrepo",
  email: "ana@example.com",
  email_verified: false,
  organization: {
    id: "01890a5d-ac96-774b-bcce-b302099a8058",
    name: "Restrepo Abogados",
    role: "lawyer",
    kind: "individual",
  },
  legal: {
    accepted_version: LEGAL_VERSION,
    current_version: LEGAL_VERSION,
    acceptance_required: false,
  },
};

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

describe("Segundo factor obligatorio", () => {
  it("reemplaza el espacio de trabajo por la activación cuando el despacho lo exige", async () => {
    fetchMock.mockImplementation(async (input) => {
      const path = new URL((input as Request).url).pathname;
      if (path === "/api/v1/me") {
        return jsonResponse({ ...ME, two_factor_setup_required: true });
      }
      if (path === "/api/v1/account/two-factor") {
        return jsonResponse({ enabled: false, recovery_codes_remaining: 0 });
      }
      throw new Error(`Ruta inesperada: ${path}`);
    });
    await renderRoute("/app");

    expect(
      await screen.findByRole("heading", {
        name: "Active la verificación en dos pasos",
      }),
    ).toBeInTheDocument();
    expect(
      await screen.findByRole("button", {
        name: "Activar la verificación en dos pasos",
      }),
    ).toBeInTheDocument();
    // El menú del espacio de trabajo no aparece: solo puede activarlo o cerrar sesión.
    expect(
      screen.queryByRole("navigation", { name: "Espacio de trabajo" }),
    ).toBeNull();
    expect(
      screen.getByRole("button", { name: /Cerrar sesión/ }),
    ).toBeInTheDocument();
  });
});

describe("Espacio de trabajo protegido (API-014)", () => {
  it("mantiene la cuenta propietaria en la consola administrativa", async () => {
    fetchMock.mockImplementation(async (input) => {
      const path = new URL((input as Request).url).pathname;
      if (path === "/api/v1/me")
        return jsonResponse({
          ...ME,
          email_verified: true,
          platform_admin: true,
          organization: {
            ...ME.organization,
            role: "owner",
            kind: "individual",
          },
        });
      if (path === "/api/v1/platform/users")
        return jsonResponse({ items: [], next_cursor: null });
      throw new Error(`Ruta inesperada: ${path}`);
    });
    const { router } = await renderRoute("/app/casos");
    await waitFor(() =>
      expect(router.state.location.pathname).toBe("/app/plataforma"),
    );
    const nav = screen.getByRole("navigation", { name: "Espacio de trabajo" });
    expect(
      within(nav).getByRole("link", { name: "Equipo" }),
    ).toBeInTheDocument();
    expect(
      within(nav).getByRole("link", { name: "Solicitudes y PQR" }),
    ).toBeInTheDocument();
    expect(
      within(nav).queryByRole("link", { name: "Casos" }),
    ).not.toBeInTheDocument();
    expect(
      within(nav).queryByRole("link", { name: "Pedir soporte" }),
    ).not.toBeInTheDocument();
  });

  it.each([
    ["owner", true],
    ["admin", true],
    ["lawyer", false],
    ["assistant", false],
  ] as const)(
    "muestra las tareas pertinentes al rol %s",
    async (role, managesMembers) => {
      fetchMock.mockImplementation(async (input) => {
        const path = new URL((input as Request).url).pathname;
        if (path === "/api/v1/me")
          return jsonResponse({
            ...ME,
            platform_admin: false,
            organization: { ...ME.organization, role },
          });
        if (path === "/api/v1/cases")
          return jsonResponse({
            items: [],
            next_cursor: null,
            totals: { open: 0, closed: 0, custody_events: 0 },
          });
        throw new Error(`Ruta inesperada: ${path}`);
      });
      await renderRoute("/app");
      const nav = await screen.findByRole("navigation", {
        name: "Espacio de trabajo",
      });
      expect(
        within(nav).getByRole("link", { name: "Casos" }),
      ).toBeInTheDocument();
      expect(
        within(nav).getByRole("link", { name: "Pedir soporte" }),
      ).toBeInTheDocument();
      expect(Boolean(within(nav).queryByRole("link", { name: "Equipo" }))).toBe(
        managesMembers,
      );
      expect(
        within(nav).queryByRole("link", { name: "Solicitudes de usuarios" }),
      ).not.toBeInTheDocument();
    },
  );

  it("sin sesión lleva a ingresar y recuerda la pantalla pedida", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(
        { type: "about:blank", title: "Unauthorized", status: 401 },
        401,
      ),
    );
    const { router } = await renderRoute("/app");

    await waitFor(() =>
      expect(router.state.location.pathname).toBe("/ingresar"),
    );
    expect(router.state.location.state).toEqual({
      from: "/app",
      expired: false,
    });
    expect(
      screen.queryByText(/Su sesión terminó por seguridad/),
    ).not.toBeInTheDocument();
  });

  it("con sesión muestra a la persona, su organización, su rol y el estado del correo", async () => {
    fetchMock.mockResolvedValue(jsonResponse(ME));
    const { container } = await renderRoute("/app");

    expect(
      await screen.findByRole("heading", { level: 1, name: /, Ana$/ }),
    ).toBeInTheDocument();
    // La organización va en el botón; el rol, en su propia línea dentro del panel.
    expect(
      within(
        screen.getByRole("button", { name: /Opciones de la cuenta/ }),
      ).getByText("Despacho independiente"),
    ).toBeInTheDocument();
    expect(screen.getByText("Rol: Abogado")).toBeInTheDocument();
    // El correo pendiente no usa «Sin verificar», que es el estado de integridad de una cadena.
    expect(screen.queryByText("Sin verificar")).not.toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Verifique su correo" }),
    ).toBeInTheDocument();
    expect(await allAxeViolations(container)).toEqual([]);
  });

  it("pide el enlace nuevo al correo de la sesión, sin volver a preguntarlo", async () => {
    fetchMock.mockImplementation(async (input) => {
      const { pathname } = new URL((input as Request).url);
      return pathname.endsWith("/verify-email/resend")
        ? jsonResponse({ detail: "ok" }, 202)
        : jsonResponse(ME);
    });
    const user = userEvent.setup();
    await renderRoute("/app");

    const notice = (
      await screen.findByRole("heading", { name: "Verifique su correo" })
    ).closest("section")!;
    // El aviso tiene su propio título: el formulario no agrega otro ni un campo de correo.
    expect(within(notice).getAllByRole("heading")).toHaveLength(1);
    expect(
      within(notice).queryByLabelText("Correo electrónico"),
    ).not.toBeInTheDocument();
    expect(notice).toHaveTextContent(`Llegará a ${ME.email}.`);

    await user.click(
      within(notice).getByRole("button", { name: "Enviarme un enlace nuevo" }),
    );

    const confirmation = await within(notice).findByText(
      /Si su cuenta aún necesita verificación/,
    );
    expect(confirmation).toHaveTextContent(
      `Si su cuenta aún necesita verificación, solicitamos el envío de un enlace nuevo a ${ME.email}.`,
    );
    expect(confirmation).toHaveFocus();
    const resend = fetchMock.mock.calls
      .map(([input]) => input as Request)
      .find((request) => request.url.endsWith("/verify-email/resend"))!;
    expect(await resend.json()).toEqual({ email: ME.email });
  });

  it("si el servidor falla, lo dice y deja reintentar", async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse({ type: "about:blank", title: "Error", status: 503 }, 503),
    );
    fetchMock.mockResolvedValueOnce(
      jsonResponse({ ...ME, email_verified: true }),
    );
    await renderRoute("/app");

    const reintentar = await screen.findByRole("button", {
      name: "Intentar de nuevo",
    });
    reintentar.click();

    expect(
      await screen.findByRole("heading", { level: 1, name: /, Ana$/ }),
    ).toBeInTheDocument();
    // Con el correo confirmado ya no hay aviso de verificación.
    expect(
      screen.queryByRole("heading", { name: "Verifique su correo" }),
    ).toBeNull();
  });
});

describe("Sesión vencida (NAV-004, MSG-012)", () => {
  it.each([true, false])(
    "restaura el borrador solo si vuelve a ingresar la misma cuenta: %s",
    async (sameAccount) => {
      let alive = true;
      let userId = ME.id;
      fetchMock.mockImplementation(async (input) => {
        const path = new URL((input as Request).url).pathname;
        if (path === "/api/v1/me")
          return alive
            ? jsonResponse({ ...ME, id: userId })
            : jsonResponse({ status: 401 }, 401);
        if (path === "/api/v1/auth/refresh")
          return jsonResponse({ status: 401 }, 401);
        if (path === "/api/v1/auth/login") {
          alive = true;
          if (!sameAccount) userId = "01890a5d-ac96-774b-bcce-b302099a8099";
          return new Response(null, { status: 204 });
        }
        if (path === "/api/v1/auth/google/status")
          return jsonResponse({ enabled: false });
        if (path === "/api/v1/support/tickets")
          return jsonResponse({ items: [], next_cursor: null });
        throw new Error(`Ruta inesperada: ${path}`);
      });
      const user = userEvent.setup();
      await renderRoute("/app/soporte");
      await user.type(
        await screen.findByRole("textbox", { name: "Asunto" }),
        "Consulta pendiente",
      );
      await user.type(
        screen.getByRole("textbox", { name: "Mensaje" }),
        "Necesito revisar mi cuenta.",
      );
      alive = false;
      act(() => {
        focusManager.setFocused(false);
        focusManager.setFocused(true);
      });
      await user.type(
        await screen.findByLabelText("Correo electrónico"),
        "ana@example.com",
      );
      await user.type(
        screen.getByLabelText("Contraseña"),
        "contraseña de prueba",
      );
      await user.click(screen.getByRole("button", { name: "Ingresar" }));

      expect(
        await screen.findByRole("textbox", { name: "Asunto" }),
      ).toHaveValue(sameAccount ? "Consulta pendiente" : "");
      expect(screen.getByRole("textbox", { name: "Mensaje" })).toHaveValue(
        sameAccount ? "Necesito revisar mi cuenta." : "",
      );
      focusManager.setFocused(undefined);
    },
  );

  it("conserva el borrador si falla temporalmente la consulta de sesión", async () => {
    let available = true;
    fetchMock.mockImplementation(async (input) => {
      const path = new URL((input as Request).url).pathname;
      if (path === "/api/v1/me")
        return available
          ? jsonResponse(ME)
          : jsonResponse({ status: 503 }, 503);
      if (path === "/api/v1/support/tickets")
        return jsonResponse({ items: [], next_cursor: null });
      throw new Error(`Ruta inesperada: ${path}`);
    });
    const user = userEvent.setup();
    await renderRoute("/app/soporte");
    const subject = await screen.findByRole("textbox", { name: "Asunto" });
    await user.type(subject, "Consulta sin enviar");
    available = false;
    act(() => {
      focusManager.setFocused(false);
      focusManager.setFocused(true);
    });

    const retry = await screen.findByRole("button", {
      name: "Intentar de nuevo",
    });
    available = true;
    await user.click(retry);
    expect(await screen.findByRole("textbox", { name: "Asunto" })).toHaveValue(
      "Consulta sin enviar",
    );
    focusManager.setFocused(undefined);
  });

  it("si la sesión vence con la pantalla abierta, lleva a ingresar con el aviso", async () => {
    let alive = true;
    fetchMock.mockImplementation(async (input) => {
      const path = new URL((input as Request).url).pathname;
      if (path === "/api/v1/me" && alive) return jsonResponse(ME);
      return jsonResponse({ type: "about:blank", status: 401 }, 401);
    });
    const { router, queryClient } = await renderRoute("/app");
    queryClient.setQueryData(["private-case"], {
      name: "Expediente de prueba",
    });
    await screen.findByRole("heading", { level: 1, name: /, Ana$/ });

    alive = false;
    act(() => {
      focusManager.setFocused(false);
      focusManager.setFocused(true);
    });

    await waitFor(() =>
      expect(router.state.location.pathname).toBe("/ingresar"),
    );
    expect(
      await screen.findByText(
        "Su sesión terminó por seguridad. Ingrese de nuevo para continuar donde iba.",
      ),
    ).toBeInTheDocument();
    expect(queryClient.getQueryData(["private-case"])).toBeUndefined();
    focusManager.setFocused(undefined);
  });
});

describe("Sesión del espacio de trabajo (HU-009)", () => {
  // Una API mínima: el perfil responde mientras la sesión esté viva y los cierres la terminan.
  function serve({ failSignOut = false } = {}) {
    let alive = true;
    fetchMock.mockImplementation(async (input) => {
      const path = new URL((input as Request).url).pathname;
      if (path === "/api/v1/me") {
        return alive
          ? jsonResponse(ME)
          : jsonResponse({ type: "about:blank", status: 401 }, 401);
      }
      if (path === "/api/v1/auth/refresh") {
        return jsonResponse({ type: "about:blank", status: 401 }, 401);
      }
      if (
        path === "/api/v1/auth/logout" ||
        path === "/api/v1/auth/logout-all"
      ) {
        if (failSignOut) {
          return jsonResponse({ type: "about:blank", status: 503 }, 503);
        }
        alive = false;
        return new Response(null, { status: 204 });
      }
      throw new Error(`Ruta inesperada: ${path}`);
    });
  }

  function requests(path: string): Request[] {
    return fetchMock.mock.calls
      .map(([input]) => input as Request)
      .filter((request) => new URL(request.url).pathname === path);
  }

  async function openMenu(user: ReturnType<typeof userEvent.setup>) {
    const trigger = await screen.findByRole("button", {
      name: /Opciones de la cuenta/,
    });
    await user.click(trigger);
    return trigger;
  }

  it("el menú muestra la cuenta y se cierra con Escape devolviendo el foco", async () => {
    serve();
    const user = userEvent.setup();
    const { container } = await renderRoute("/app");

    const trigger = await openMenu(user);

    expect(trigger).toHaveAttribute("aria-expanded", "true");
    expect(
      screen.getByText("ana@example.com", { selector: "p" }),
    ).toBeVisible();
    expect(await seriousAxeViolations(container)).toEqual([]);

    await user.keyboard("{Escape}");

    expect(trigger).toHaveAttribute("aria-expanded", "false");
    expect(trigger).toHaveFocus();
  });

  it("cerrar la sesión llama a la API, olvida la cuenta y lo confirma al ingresar", async () => {
    serve();
    const user = userEvent.setup();
    const { router } = await renderRoute("/app");
    await screen.findByRole("heading", { level: 1, name: /, Ana$/ });
    saveSupportDraft(ME.id, {
      category: "support",
      subject: "Consulta pendiente",
      message: "Necesito ayuda con mi cuenta.",
      request: null,
    });

    await openMenu(user);
    await user.click(screen.getByRole("button", { name: /^Cerrar sesión/ }));

    await waitFor(() =>
      expect(router.state.location.pathname).toBe("/ingresar"),
    );
    const [request] = requests("/api/v1/auth/logout");
    expect(request!.method).toBe("POST");
    expect(request!.headers.get("X-Aletheia-Request")).toBe("1");
    expect(readSupportDraft(ME.id)).toBeNull();
    expect(
      await screen.findByText("Cerró la sesión en este dispositivo."),
    ).toBeInTheDocument();
  });

  it("cerrar todas las sesiones pide confirmación antes de llamar a la API", async () => {
    serve();
    const user = userEvent.setup();
    const { router } = await renderRoute("/app");

    await openMenu(user);
    await user.click(
      screen.getByRole("button", { name: /Cerrar todas las sesiones/ }),
    );

    const dialog = screen.getByRole("dialog", {
      name: "¿Cerrar todas las sesiones?",
    });
    expect(dialog).toHaveAttribute("open");
    expect(requests("/api/v1/auth/logout-all")).toHaveLength(0);

    await user.click(
      within(dialog).getByRole("button", { name: "Cerrar todas las sesiones" }),
    );

    await waitFor(() =>
      expect(router.state.location.pathname).toBe("/ingresar"),
    );
    expect(requests("/api/v1/auth/logout-all")).toHaveLength(1);
    expect(
      await screen.findByText(
        "Cerró la sesión en todos sus dispositivos. Para seguir, ingrese de nuevo.",
      ),
    ).toBeInTheDocument();
  });

  it("cancelar la confirmación no cierra nada", async () => {
    serve();
    const user = userEvent.setup();
    const { router } = await renderRoute("/app");

    const trigger = await openMenu(user);
    await user.click(
      screen.getByRole("button", { name: /Cerrar todas las sesiones/ }),
    );
    await user.click(screen.getByRole("button", { name: "Cancelar" }));

    await waitFor(() => expect(trigger).toHaveFocus());
    expect(requests("/api/v1/auth/logout-all")).toHaveLength(0);
    expect(router.state.location.pathname).toBe("/app");
  });

  it("si el cierre falla, lo dice y la persona sigue en su espacio", async () => {
    serve({ failSignOut: true });
    const user = userEvent.setup();
    const { router } = await renderRoute("/app");

    await openMenu(user);
    await user.click(screen.getByRole("button", { name: /^Cerrar sesión/ }));

    expect(
      await screen.findByText(
        "No pudimos cerrar la sesión. Revise su conexión e inténtelo de nuevo.",
      ),
    ).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/app");
  });
});
