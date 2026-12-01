import { act, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { LEGAL_VERSION } from "../config/legal.ts";
import { seriousAxeViolations } from "../test/axe.ts";
import { jsonResponse, renderRoute } from "../test/render.tsx";

const fetchMock = vi.fn<typeof fetch>();

type Role = "owner" | "admin" | "lawyer" | "assistant";

function me(role: Role, overrides: Record<string, unknown> = {}) {
  return {
    id: "01890a5d-ac96-774b-bcce-b302099a8057",
    full_name: "Laura Gómez",
    email: "laura@example.com",
    email_verified: true,
    platform_admin: false,
    permissions:
      role === "owner" || role === "admin"
        ? ["team.manage", "billing.manage", "organization.view"]
        : [],
    organization: {
      id: "01890a5d-ac96-774b-bcce-b302099a8058",
      name: "Ruiz & Asociados",
      role,
      kind: "individual",
    },
    subscription: {
      plan_name: "Esencial",
      status: "active",
      access_source: "paid",
      ends_at: null,
    },
    legal: {
      accepted_version: LEGAL_VERSION,
      current_version: LEGAL_VERSION,
      acceptance_required: false,
    },
    ...overrides,
  };
}

const TOTALS = {
  open: 3,
  closed: 1,
  evidences: 16,
  pending_stamps: 2,
  custody_events: 42,
};

const TASK_INBOX = {
  active: 2,
  overdue: 1,
  due_soon: 1,
  items: [
    {
      id: "01890a5d-ac96-774b-bcce-b302099a8095",
      case_id: "01890a5d-ac96-774b-bcce-b302099a8090",
      case_title: "Despido sin justa causa, Torres",
      case_status: "open",
      title: "Preparar audiencia inicial",
      description: null,
      priority: "high",
      status: "pending",
      due_at: "2026-11-25T19:30:00Z",
      assigned_to: "01890a5d-ac96-774b-bcce-b302099a8057",
      assignee_name: "Laura Gómez",
      created_by: "01890a5d-ac96-774b-bcce-b302099a8057",
      created_at: "2026-11-21T14:00:00Z",
      updated_at: "2026-11-21T14:00:00Z",
      completed_at: null,
    },
  ],
};

function caseItem(overrides: Record<string, unknown> = {}) {
  return {
    id: "01890a5d-ac96-774b-bcce-b302099a8090",
    title: "Despido sin justa causa, Torres",
    filing_number: "11001310500320260014300",
    court: "Juzgado 3 Laboral del Circuito de Bogotá",
    practice_area: "labor",
    internal_reference: null,
    status: "open",
    created_at: "2026-11-03T15:00:00Z",
    created_by_name: "Laura Gómez",
    member_count: 2,
    evidence_count: 12,
    evidence_by_type: { document: 1 },
    member_initials: ["LG"],
    last_event: {
      action: "evidence_uploaded",
      actor_name: "Laura Gómez",
      occurred_at: "2026-11-10T15:00:00Z",
    },
    recent_actions: ["evidence_uploaded"],
    last_activity_at: "2026-11-10T15:00:00Z",
    ...overrides,
  };
}

const HEALTH = {
  storage_used_bytes: 850 * 1024 * 1024,
  storage_limit_bytes: 1024 * 1024 * 1024,
  plan_name: "Profesional",
  subscription_status: "trial",
  subscription_ends_at: "2026-12-10T15:00:00Z",
  members: 3,
  seats_included: 3,
  seats_used: 3,
  window_days: 7,
  security: {
    logins: 12,
    failed_logins: 2,
    sessions_revoked: 0,
    role_changes: 1,
    invitations: 4,
  },
};

function serve(role: Role, meOverrides: Record<string, unknown> = {}) {
  fetchMock.mockImplementation(async (input) => {
    const request = input as Request;
    const url = new URL(request.url);
    if (url.pathname === "/api/v1/me") {
      return jsonResponse(me(role, meOverrides));
    }
    if (url.pathname === "/api/v1/cases") {
      const limit = url.searchParams.get("limit");
      if (limit === "1") {
        return jsonResponse({ items: [], next_cursor: null, totals: TOTALS });
      }
      return jsonResponse({
        items: [caseItem()],
        next_cursor: null,
        totals: TOTALS,
      });
    }
    if (url.pathname === "/api/v1/tasks") {
      return jsonResponse(TASK_INBOX);
    }
    if (url.pathname === "/api/v1/organization/health") {
      return jsonResponse(HEALTH);
    }
    throw new Error(`Ruta inesperada: ${request.method} ${url.pathname}`);
  });
}

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

describe("Tablero del espacio de trabajo (HU-031)", () => {
  it("muestra el resumen de casos y la actividad reciente, sin violar accesibilidad", async () => {
    serve("owner");
    const { container } = await renderRoute("/app");

    await screen.findByRole("heading", { level: 1, name: /, Laura$/ });
    // En una cuenta independiente el despacho lleva el nombre de la persona: no se repite.
    expect(screen.getByText("Su despacho independiente")).toBeInTheDocument();
    // La acción principal queda en la bienvenida, a la vista.
    const welcome = screen
      .getByRole("heading", { level: 1 })
      .closest("header")!;
    expect(
      within(welcome).getByRole("link", { name: "Abrir un caso" }),
    ).toHaveAttribute("href", "/app/casos/nuevo");

    const overview = screen.getByRole("region", {
      name: "Resumen de sus casos",
    });
    expect(await within(overview).findByText("3")).toBeInTheDocument();
    expect(within(overview).getByText("2")).toBeInTheDocument();
    expect(
      screen.getByText("Pruebas que esperan su sello de tiempo."),
    ).toBeInTheDocument();

    expect(
      await screen.findAllByText("Despido sin justa causa, Torres"),
    ).toHaveLength(2);
    expect(screen.getByText("Evidencia subida")).toBeInTheDocument();
    expect(screen.getByText(/por Laura Gómez/)).toBeInTheDocument();

    expect(screen.getByText("Mis próximos plazos")).toBeInTheDocument();
    expect(screen.getByText("Preparar audiencia inicial")).toBeInTheDocument();
    expect(screen.getByText("Próximos 7 días")).toBeInTheDocument();

    // La navegación vive en el menú lateral: el inicio no la repite.
    expect(screen.queryByText("Accesos rápidos")).toBeNull();

    expect(await seriousAxeViolations(container)).toEqual([]);
  });

  it("un asistente ve sus casos asignados, no el acceso para abrir uno nuevo", async () => {
    serve("assistant");
    await renderRoute("/app");

    await screen.findByRole("heading", { level: 1, name: /, Laura$/ });
    expect(
      screen.getByRole("link", { name: "Ver mis casos asignados" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: "Abrir un caso" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: /Equipo/ }),
    ).not.toBeInTheDocument();
    expect(screen.getByText("Mis tareas asignadas")).toBeInTheDocument();
    expect(
      fetchMock.mock.calls.some(([input]) => {
        const url = new URL((input as Request).url);
        return (
          url.pathname === "/api/v1/tasks" &&
          url.searchParams.get("assigned_to") ===
            "01890a5d-ac96-774b-bcce-b302099a8057"
        );
      }),
    ).toBe(true);
  });

  it("durante la prueba muestra los días que quedan y lleva a elegir un plan", async () => {
    const inTenDays = new Date(Date.now() + 10 * 24 * 60 * 60 * 1000);
    serve("owner", {
      subscription: {
        plan_name: "Prueba",
        status: "trial",
        access_source: "trial",
        ends_at: inTenDays.toISOString(),
      },
    });
    await renderRoute("/app");

    const notice = await screen.findByRole("region", {
      name: "Su prueba gratuita",
    });
    expect(notice).toHaveTextContent("Le quedan 10 días de prueba.");
    expect(
      within(notice).getByRole("link", { name: "Elegir un plan" }),
    ).toHaveAttribute("href", "/app/facturacion");
  });

  it("a quien no puede pagar le pide avisar a la persona responsable", async () => {
    serve("lawyer", {
      subscription: {
        plan_name: "Prueba",
        status: "trial",
        access_source: "trial",
        ends_at: new Date(Date.now() + 5 * 24 * 60 * 60 * 1000).toISOString(),
      },
    });
    await renderRoute("/app");

    const notice = await screen.findByRole("region", {
      name: "Su prueba gratuita",
    });
    expect(notice).toHaveTextContent(
      "Avise a la persona responsable del despacho",
    );
    expect(within(notice).queryByRole("link")).not.toBeInTheDocument();
  });

  it("con la prueba vencida lo dice y lleva a elegir un plan", async () => {
    serve("owner", {
      subscription: {
        plan_name: "Esencial",
        status: "expired",
        access_source: "trial",
        ends_at: "2026-11-01T00:00:00Z",
      },
    });
    await renderRoute("/app");

    const notice = await screen.findByRole("region", {
      name: "Su prueba venció",
    });
    expect(notice).toHaveTextContent("Su período de prueba venció.");
    expect(
      within(notice).getByRole("link", { name: "Elegir un plan" }),
    ).toHaveAttribute("href", "/app/facturacion");
  });

  it("con un plan pagado vencido dice que venció el plan, no la prueba", async () => {
    serve("owner", {
      subscription: {
        plan_name: "Profesional",
        status: "expired",
        access_source: "payment",
        ends_at: "2026-11-01T00:00:00Z",
      },
    });
    await renderRoute("/app");

    const notice = await screen.findByRole("region", {
      name: "Su plan venció",
    });
    expect(notice).toHaveTextContent("Su plan venció.");
    expect(screen.queryByText(/período de prueba/)).not.toBeInTheDocument();
  });

  it("cuando no hay casos todavía, invita a abrir el primero", async () => {
    fetchMock.mockImplementation(async (input) => {
      const url = new URL((input as Request).url);
      if (url.pathname === "/api/v1/me") return jsonResponse(me("owner"));
      if (url.pathname === "/api/v1/cases") {
        return jsonResponse({
          items: [],
          next_cursor: null,
          totals: { ...TOTALS, open: 0, closed: 0, pending_stamps: 0 },
        });
      }
      if (url.pathname === "/api/v1/tasks") {
        return jsonResponse({ ...TASK_INBOX, items: [] });
      }
      throw new Error("ruta inesperada");
    });
    await renderRoute("/app");

    const empty = (await screen.findByText("Todavía no hay casos")).closest(
      "section",
    )!;
    // La acción vive arriba, en la bienvenida: el vacío no la repite.
    expect(within(empty).queryByRole("link")).toBeNull();
    const welcome = screen
      .getByRole("heading", { level: 1 })
      .closest("header")!;
    expect(
      within(welcome).getByRole("link", { name: "Abrir un caso" }),
    ).toHaveAttribute("href", "/app/casos/nuevo");
  });

  it("al dueño de una firma sin casos lo invita a armar su equipo", async () => {
    const firm = me("owner");
    firm.organization = { ...firm.organization, kind: "firm" };
    fetchMock.mockImplementation(async (input) => {
      const url = new URL((input as Request).url);
      if (url.pathname === "/api/v1/me") return jsonResponse(firm);
      if (url.pathname === "/api/v1/cases") {
        return jsonResponse({
          items: [],
          next_cursor: null,
          totals: { ...TOTALS, open: 0, closed: 0, pending_stamps: 0 },
        });
      }
      if (url.pathname === "/api/v1/tasks") {
        return jsonResponse({ ...TASK_INBOX, items: [] });
      }
      if (url.pathname === "/api/v1/notifications") {
        return jsonResponse({ items: [], unread: 0 });
      }
      throw new Error("ruta inesperada");
    });
    await renderRoute("/app");

    const empty = (await screen.findByText("Arme su equipo")).closest(
      "section",
    )!;
    expect(within(empty).queryByRole("link")).toBeNull();
    expect(
      screen.getByRole("link", { name: "Invitar a su equipo" }),
    ).toHaveAttribute("href", "/app/miembros");
    expect(
      screen.queryByRole("link", { name: /Abrir un caso/ }),
    ).not.toBeInTheDocument();
  });

  it("no se cae si el resumen de casos llega con otra forma", async () => {
    fetchMock.mockImplementation(async (input) => {
      const url = new URL((input as Request).url);
      if (url.pathname === "/api/v1/me") return jsonResponse(me("owner"));
      if (url.pathname === "/api/v1/tasks") {
        return jsonResponse({ ...TASK_INBOX, items: [] });
      }
      throw new Error("ruta inesperada");
    });
    await renderRoute("/app");

    expect(
      await screen.findByRole("heading", { level: 1, name: /, Laura$/ }),
    ).toBeInTheDocument();
  });
});

it("muestra la salud del despacho al propietario, con avisos de límite", async () => {
  serve("owner");
  await renderRoute("/app");
  expect(
    await screen.findByRole("heading", { name: "Salud del despacho" }),
  ).toBeInTheDocument();
  expect(screen.getByText(/Plan Profesional, en prueba/)).toBeInTheDocument();
  expect(
    screen.getByText(/Se acerca al límite de su plan/),
  ).toBeInTheDocument();
  expect(
    screen.getByText(/No cabe nadie más sin cambiar de plan/),
  ).toBeInTheDocument();
  expect(screen.getByText("Ingresos fallidos")).toBeInTheDocument();
});

it("no presenta un porcentaje de almacenamiento cuando no hay plan", async () => {
  fetchMock.mockImplementation(async (input) => {
    const url = new URL((input as Request).url);
    if (url.pathname === "/api/v1/me") return jsonResponse(me("owner"));
    if (url.pathname === "/api/v1/organization/health") {
      return jsonResponse({
        ...HEALTH,
        plan_name: null,
        storage_limit_bytes: null,
      });
    }
    if (url.pathname === "/api/v1/tasks") return jsonResponse(TASK_INBOX);
    if (url.pathname === "/api/v1/cases") {
      return jsonResponse({ items: [], next_cursor: null, totals: TOTALS });
    }
    throw new Error(`Ruta inesperada: ${url.pathname}`);
  });
  await renderRoute("/app");
  const health = await screen.findByRole("region", {
    name: "Salud del despacho",
  });
  expect(within(health).getByText(/Sin plan/)).toBeInTheDocument();
  expect(within(health).getByText("850 MB")).toBeInTheDocument();
  expect(
    within(health).queryByRole("meter", { name: /Almacenamiento usado/ }),
  ).toBeNull();
});

it("conserva los primeros pasos de casos si falla la salud del despacho", async () => {
  fetchMock.mockImplementation(async (input) => {
    const url = new URL((input as Request).url);
    if (url.pathname === "/api/v1/me") return jsonResponse(me("owner"));
    if (url.pathname === "/api/v1/organization/health") {
      return new Response(null, { status: 503 });
    }
    if (url.pathname === "/api/v1/tasks") return jsonResponse(TASK_INBOX);
    if (url.pathname === "/api/v1/cases") {
      return jsonResponse({
        items: [],
        next_cursor: null,
        totals: { ...TOTALS, open: 0, closed: 0, evidences: 0 },
      });
    }
    throw new Error(`Ruta inesperada: ${url.pathname}`);
  });
  await renderRoute("/app");
  const steps = await screen.findByRole("region", { name: "Primeros pasos" });
  expect(within(steps).getByText("Abra su primer caso")).toBeVisible();
  expect(within(steps).getByText("Suba la primera prueba")).toBeVisible();
  expect(
    within(steps).queryByText("Invite a quien trabaja con usted"),
  ).toBeNull();
});

it("permite reintentar la consulta de salud del despacho", async () => {
  let requests = 0;
  fetchMock.mockImplementation(async (input) => {
    const url = new URL((input as Request).url);
    if (url.pathname === "/api/v1/me") return jsonResponse(me("owner"));
    if (url.pathname === "/api/v1/organization/health") {
      requests += 1;
      return requests === 1
        ? new Response(null, { status: 503 })
        : jsonResponse(HEALTH);
    }
    if (url.pathname === "/api/v1/tasks") return jsonResponse(TASK_INBOX);
    if (url.pathname === "/api/v1/cases") {
      return jsonResponse({ items: [], next_cursor: null, totals: TOTALS });
    }
    throw new Error(`Ruta inesperada: ${url.pathname}`);
  });
  const user = userEvent.setup();
  await renderRoute("/app");
  await user.click(
    await screen.findByRole("button", { name: "Intentar de nuevo" }),
  );
  expect(
    await screen.findByRole("heading", { name: "Salud del despacho" }),
  ).toHaveFocus();
});

it("no muestra la salud del despacho a un abogado", async () => {
  serve("lawyer");
  await renderRoute("/app");
  await screen.findByRole("link", { name: "Abrir un caso" });
  expect(screen.queryByText("Salud del despacho")).toBeNull();
});

it("agrupa las tareas por plazo: vencidas, esta semana y más adelante", async () => {
  const day = 24 * 60 * 60 * 1000;
  const task = (id: string, title: string, offsetDays: number) => ({
    ...TASK_INBOX.items[0]!,
    id,
    title,
    due_at: new Date(Date.now() + offsetDays * day).toISOString(),
  });
  fetchMock.mockImplementation(async (input) => {
    const url = new URL((input as Request).url);
    if (url.pathname === "/api/v1/me") return jsonResponse(me("lawyer"));
    if (url.pathname === "/api/v1/tasks") {
      return jsonResponse({
        ...TASK_INBOX,
        items: [
          task("01890a5d-ac96-774b-bcce-b302099a8101", "Contestar demanda", -2),
          task("01890a5d-ac96-774b-bcce-b302099a8102", "Revisar pruebas", 3),
          task("01890a5d-ac96-774b-bcce-b302099a8103", "Archivar caso", 30),
        ],
      });
    }
    if (url.pathname === "/api/v1/cases") {
      return jsonResponse({ items: [], next_cursor: null, totals: TOTALS });
    }
    throw new Error(`Ruta inesperada: ${url.pathname}`);
  });
  await renderRoute("/app");
  const overdue = await screen.findByRole("region", { name: "Vencidas" });
  expect(within(overdue).getByText("Contestar demanda")).toBeInTheDocument();
  expect(
    within(screen.getByRole("region", { name: "Esta semana" })).getByText(
      "Revisar pruebas",
    ),
  ).toBeInTheDocument();
  expect(
    within(screen.getByRole("region", { name: "Más adelante" })).getByText(
      "Archivar caso",
    ),
  ).toBeInTheDocument();
});

it("actualiza los plazos al volver a la página", async () => {
  const start = Date.parse("2026-11-30T15:00:00Z");
  const clock = vi.spyOn(Date, "now").mockReturnValue(start);
  fetchMock.mockImplementation(async (input) => {
    const url = new URL((input as Request).url);
    if (url.pathname === "/api/v1/me") return jsonResponse(me("lawyer"));
    if (url.pathname === "/api/v1/tasks") {
      return jsonResponse({
        ...TASK_INBOX,
        items: [
          {
            ...TASK_INBOX.items[0],
            due_at: new Date(start + 60_000).toISOString(),
          },
        ],
      });
    }
    if (url.pathname === "/api/v1/cases") {
      return jsonResponse({ items: [], next_cursor: null, totals: TOTALS });
    }
    throw new Error(`Ruta inesperada: ${url.pathname}`);
  });
  await renderRoute("/app");
  expect(
    await screen.findByRole("region", { name: "Para hoy" }),
  ).toBeInTheDocument();

  clock.mockReturnValue(start + 120_000);
  act(() => window.dispatchEvent(new Event("focus")));
  expect(
    await screen.findByRole("region", { name: "Vencidas" }),
  ).toBeInTheDocument();
});

it("permite recuperar la bandeja de tareas después de un error", async () => {
  let taskRequests = 0;
  fetchMock.mockImplementation(async (input) => {
    const url = new URL((input as Request).url);
    if (url.pathname === "/api/v1/me") return jsonResponse(me("lawyer"));
    if (url.pathname === "/api/v1/tasks") {
      taskRequests += 1;
      return taskRequests === 1
        ? new Response(null, { status: 503 })
        : jsonResponse(TASK_INBOX);
    }
    if (url.pathname === "/api/v1/cases") {
      return jsonResponse({ items: [], next_cursor: null, totals: TOTALS });
    }
    throw new Error(`Ruta inesperada: ${url.pathname}`);
  });
  const user = userEvent.setup();
  await renderRoute("/app");
  const retry = await screen.findByRole("button", {
    name: "Intentar de nuevo",
  });
  await user.click(retry);
  expect(
    screen.getByRole("heading", { name: "Mis próximos plazos" }),
  ).toHaveFocus();
  expect(
    await screen.findByText("Preparar audiencia inicial"),
  ).toBeInTheDocument();
});

it("permite recuperar por separado el resumen y la actividad", async () => {
  const calls = { totals: 0, recent: 0 };
  fetchMock.mockImplementation(async (input) => {
    const url = new URL((input as Request).url);
    if (url.pathname === "/api/v1/me") return jsonResponse(me("lawyer"));
    if (url.pathname === "/api/v1/tasks") return jsonResponse(TASK_INBOX);
    if (url.pathname === "/api/v1/cases") {
      const key = url.searchParams.get("limit") === "1" ? "totals" : "recent";
      calls[key] += 1;
      if (calls[key] === 1) return new Response(null, { status: 503 });
      return jsonResponse({
        items: key === "recent" ? [caseItem()] : [],
        next_cursor: null,
        totals: TOTALS,
      });
    }
    throw new Error(`Ruta inesperada: ${url.pathname}`);
  });
  const user = userEvent.setup();
  await renderRoute("/app");
  await user.click(
    await screen.findByRole("button", { name: "Reintentar resumen" }),
  );
  expect(
    screen.getByRole("region", { name: "Resumen de sus casos" }),
  ).toHaveFocus();
  await user.click(
    await screen.findByRole("button", { name: "Reintentar actividad" }),
  );
  expect(
    screen.getByRole("heading", { name: "Actividad reciente" }),
  ).toHaveFocus();
  expect(
    await within(
      screen.getByRole("region", { name: "Actividad reciente" }),
    ).findByRole("link", {
      name: /Despido sin justa causa, Torres/,
    }),
  ).toBeInTheDocument();
  expect(calls.totals).toBe(2);
  expect(calls.recent).toBe(2);
});

it("pone el aviso de correo sin verificar antes del resumen, con la dirección", async () => {
  serve("owner", { email_verified: false });
  await renderRoute("/app");

  const aviso = await screen.findByRole("heading", {
    name: "Verifique su correo",
  });
  const resumen = screen.getByRole("region", { name: "Resumen de sus casos" });
  expect(
    aviso.compareDocumentPosition(resumen) & Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
  expect(
    within(aviso.closest("section")!).getByText("laura@example.com"),
  ).toBeInTheDocument();
  // Sin correo verificado no se ofrece abrir un caso que la API rechazaría.
  expect(screen.queryByRole("link", { name: "Abrir un caso" })).toBeNull();
});

it("resume la seguridad en una línea cuando no hay nada que revisar", async () => {
  fetchMock.mockImplementation(async (input) => {
    const url = new URL((input as Request).url);
    if (url.pathname === "/api/v1/me") return jsonResponse(me("owner"));
    if (url.pathname === "/api/v1/cases") {
      return jsonResponse({ items: [], next_cursor: null, totals: TOTALS });
    }
    if (url.pathname === "/api/v1/tasks") {
      return jsonResponse({
        ...TASK_INBOX,
        items: [],
        active: 0,
        overdue: 0,
        due_soon: 0,
      });
    }
    if (url.pathname === "/api/v1/organization/health") {
      return jsonResponse({
        ...HEALTH,
        security: { ...HEALTH.security, failed_logins: 0, role_changes: 0 },
      });
    }
    throw new Error(`Ruta inesperada: ${url.pathname}`);
  });
  await renderRoute("/app");

  expect(
    await screen.findByText(
      /Sin ingresos fallidos, sesiones cerradas a la fuerza ni cambios de rol\. Hubo 12 ingresos\./,
    ),
  ).toBeInTheDocument();
  expect(screen.queryByText("Ingresos fallidos")).toBeNull();
  // Sin tareas, el vacío lo dice; no hay tres ceros encima.
  expect(await screen.findByText("Sin tareas activas")).toBeInTheDocument();
  expect(screen.queryByText("Próximos 7 días")).toBeNull();
});

it("quien dirige una firma tiene como acción principal invitar a su equipo", async () => {
  serve("owner");
  fetchMock.mockImplementationOnce(async () =>
    jsonResponse(
      (() => {
        const firma = me("owner");
        firma.organization = { ...firma.organization, kind: "firm" };
        return firma;
      })(),
    ),
  );
  await renderRoute("/app");

  expect(
    await screen.findByRole("link", { name: "Invitar a su equipo" }),
  ).toHaveAttribute("href", "/app/miembros");
  expect(
    screen.getByText("Ruiz & Asociados, Responsable del despacho"),
  ).toBeInTheDocument();
});
