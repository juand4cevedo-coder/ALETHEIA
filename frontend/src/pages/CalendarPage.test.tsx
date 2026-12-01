import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, it, vi } from "vitest";

import { LEGAL_VERSION } from "../config/legal.ts";
import { jsonResponse, renderRoute } from "../test/render.tsx";

const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  // El calendario abre en el mes de hoy: se fija para que la prueba no dependa de la fecha.
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-11-22T17:00:00Z"));
});

function profile() {
  return {
    id: "01890a5d-ac96-774b-bcce-b302099a8057",
    full_name: "Laura Gómez",
    email: "laura@example.com",
    email_verified: true,
    platform_admin: false,
    permissions: [],
    organization: {
      id: "01890a5d-ac96-774b-bcce-b302099a8058",
      name: "Gómez Abogados",
      role: "lawyer",
      kind: "individual",
    },
    legal: {
      accepted_version: LEGAL_VERSION,
      current_version: LEGAL_VERSION,
      acceptance_required: false,
    },
  };
}

function task(id: string, title: string, due_at: string, priority = "high") {
  return {
    id,
    case_id: "01890a5d-ac96-774b-bcce-b302099a8070",
    title,
    description: null,
    priority,
    status: "pending",
    due_at,
    assigned_to: "01890a5d-ac96-774b-bcce-b302099a8057",
    assignee_name: "Laura Gómez",
    created_by: "01890a5d-ac96-774b-bcce-b302099a8057",
    created_at: "2026-11-01T00:00:00Z",
    updated_at: "2026-11-01T00:00:00Z",
    completed_at: null,
    case_title: "Sucesión López",
    case_status: "open",
  };
}

function mockApi(items: ReturnType<typeof task>[]) {
  fetchMock.mockImplementation(async (input) => {
    const url = new URL((input as Request).url);
    if (url.pathname === "/api/v1/me") return jsonResponse(profile());
    if (url.pathname === "/api/v1/tasks/calendar")
      return jsonResponse({ items, truncated: false });
    if (url.pathname === "/api/v1/cases")
      return jsonResponse({
        items: [],
        next_cursor: null,
        totals: { open: 0, closed: 0, pending_stamps: 0, custody_events: 0 },
      });
    throw new Error(`Ruta inesperada: ${url.pathname}`);
  });
}

it("muestra los plazos del mes y el detalle del día elegido", async () => {
  mockApi([
    task("t1", "Radicar memorial", "2026-11-24T20:00:00Z"),
    task("t2", "Copia del expediente", "2026-11-24T15:00:00Z", "normal"),
    task("t3", "Audiencia inicial", "2026-11-30T14:00:00Z", "urgent"),
  ]);
  const user = userEvent.setup();
  await renderRoute("/app/calendario");

  expect(
    await screen.findByRole("heading", { name: "Calendario de plazos" }),
  ).toBeInTheDocument();
  expect(screen.getByText("Noviembre de 2026")).toBeInTheDocument();

  const day = await screen.findByRole("gridcell", {
    name: /Martes, 24 de noviembre: 2 plazos/,
  });
  expect(day).toHaveAccessibleName(/Radicar memorial/);
  expect(day).toHaveAccessibleName(/Copia del expediente/);
  expect(day).toHaveAccessibleName(
    /^24\. Radicar memorial\. Copia del expediente\./,
  );
  await user.click(day);
  const detail = screen.getByRole("region", { name: /24 de noviembre/ });
  expect(within(detail).getByText("Radicar memorial")).toBeInTheDocument();
  expect(within(detail).getByText("Copia del expediente")).toBeInTheDocument();
  expect(within(detail).getAllByText(/Sucesión López/)).toHaveLength(2);
});

it("avisa cuando el mes no tiene plazos y ofrece llegar a los casos", async () => {
  mockApi([]);
  await renderRoute("/app/calendario");
  expect(
    await screen.findByText("Este mes no tiene plazos"),
  ).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Ir a mis casos" })).toHaveAttribute(
    "href",
    "/app/casos",
  );
  expect(
    screen.getByRole("button", { name: /Llevar a mi calendario/ }),
  ).toBeDisabled();
});

it("no ofrece exportar el mes si solo hay plazos de días vecinos", async () => {
  mockApi([task("t1", "Plazo de diciembre", "2026-12-01T20:00:00Z")]);
  await renderRoute("/app/calendario");

  expect(await screen.findByText("Este mes no tiene plazos")).toBeVisible();
  expect(
    screen.getByRole("button", { name: /Llevar a mi calendario/ }),
  ).toBeDisabled();
  expect(
    screen.getByRole("gridcell", { name: /1 de diciembre: 1 plazo/ }),
  ).toBeVisible();
});

it("no afirma que faltan plazos cuando la consulta falla y permite reintentar", async () => {
  let requests = 0;
  fetchMock.mockImplementation(async (input) => {
    const url = new URL((input as Request).url);
    if (url.pathname === "/api/v1/me") return jsonResponse(profile());
    if (url.pathname === "/api/v1/tasks/calendar") {
      requests += 1;
      return requests === 1
        ? new Response(null, { status: 503 })
        : jsonResponse({ items: [], truncated: false });
    }
    if (url.pathname === "/api/v1/cases") {
      return jsonResponse({
        items: [],
        next_cursor: null,
        totals: { open: 0, closed: 0, custody_events: 0 },
      });
    }
    throw new Error(`Ruta inesperada: ${url.pathname}`);
  });
  const user = userEvent.setup();
  await renderRoute("/app/calendario");
  const retry = await screen.findByRole("button", {
    name: "Intentar de nuevo",
  });
  expect(
    screen.queryByText("Este mes no tiene plazos"),
  ).not.toBeInTheDocument();
  expect(screen.queryByText("No hay plazos este día.")).not.toBeInTheDocument();
  expect(
    screen.getAllByRole("gridcell", { name: /plazos no disponibles/ }),
  ).not.toHaveLength(0);
  await user.click(retry);
  expect(
    screen.getByRole("heading", { name: "Noviembre de 2026" }),
  ).toHaveFocus();
  expect(await screen.findByText("Este mes no tiene plazos")).toBeVisible();
});

it("recorre las fechas con flechas y cambia de mes al salir de la cuadrícula", async () => {
  mockApi([]);
  const user = userEvent.setup();
  await renderRoute("/app/calendario");
  const start = await screen.findByRole("gridcell", {
    name: /Lunes, 30 de noviembre/,
  });
  await user.click(start);
  for (let i = 0; i < 7; i += 1) await user.keyboard("{ArrowRight}");
  expect(
    screen.getByRole("heading", { name: "Diciembre de 2026" }),
  ).toBeVisible();
  const next = screen.getByRole("gridcell", { name: /Lunes, 7 de diciembre/ });
  expect(next).toHaveFocus();
  expect(next).toHaveAttribute("aria-selected", "true");
  expect(next).toHaveAttribute("tabindex", "0");
  expect(
    screen.getAllByRole("gridcell").filter((cell) => cell.tabIndex === 0),
  ).toHaveLength(1);
  await user.keyboard("{PageUp}");
  expect(
    screen.getByRole("heading", { name: "Noviembre de 2026" }),
  ).toBeVisible();
  expect(
    screen.getByRole("gridcell", { name: /Sábado, 7 de noviembre/ }),
  ).toHaveFocus();
});

it("el botón Hoy usa la fecha actual después de que cambia el día", async () => {
  mockApi([]);
  const user = userEvent.setup();
  await renderRoute("/app/calendario");
  await screen.findByRole("heading", { name: "Noviembre de 2026" });
  vi.setSystemTime(new Date("2026-12-01T17:00:00Z"));
  await user.click(screen.getByRole("button", { name: "Hoy" }));
  expect(
    screen.getByRole("heading", { name: "Diciembre de 2026" }),
  ).toBeVisible();
  const today = screen.getByRole("gridcell", {
    name: /Martes, 1 de diciembre/,
  });
  expect(today).toHaveAttribute("aria-current", "date");
  expect(today).toHaveAttribute("aria-selected", "true");
});

it("advierte cuando los plazos son parciales y no exporta un mes incompleto", async () => {
  fetchMock.mockImplementation(async (input) => {
    const url = new URL((input as Request).url);
    if (url.pathname === "/api/v1/me") return jsonResponse(profile());
    if (url.pathname === "/api/v1/tasks/calendar") {
      return jsonResponse({
        items: [task("t1", "Radicar memorial", "2026-11-24T20:00:00Z")],
        truncated: true,
      });
    }
    if (url.pathname === "/api/v1/cases") {
      return jsonResponse({
        items: [],
        next_cursor: null,
        totals: { open: 0, closed: 0, custody_events: 0 },
      });
    }
    throw new Error(`Ruta inesperada: ${url.pathname}`);
  });
  await renderRoute("/app/calendario");
  expect(
    await screen.findByText(/El período mostrado tiene más plazos/),
  ).toBeVisible();
  expect(
    screen.getByRole("button", { name: /Llevar a mi calendario/ }),
  ).toBeDisabled();
  expect(
    screen.getByRole("gridcell", {
      name: /Martes, 24 de noviembre: 1 plazo mostrado/,
    }),
  ).toBeInTheDocument();
  expect(
    screen.getByText("No hay plazos mostrados para este día."),
  ).toBeVisible();
  expect(screen.queryByText("No hay plazos este día.")).not.toBeInTheDocument();
});

it("no presenta como vacío el mes mientras llega la nueva consulta", async () => {
  let calendarRequests = 0;
  let resolveNext!: (response: Response) => void;
  const nextResponse = new Promise<Response>((resolve) => {
    resolveNext = resolve;
  });
  fetchMock.mockImplementation(async (input) => {
    const url = new URL((input as Request).url);
    if (url.pathname === "/api/v1/me") return jsonResponse(profile());
    if (url.pathname === "/api/v1/tasks/calendar") {
      calendarRequests += 1;
      return calendarRequests === 1
        ? jsonResponse({ items: [], truncated: false })
        : nextResponse;
    }
    if (url.pathname === "/api/v1/cases") {
      return jsonResponse({
        items: [],
        next_cursor: null,
        totals: { open: 0, closed: 0, custody_events: 0 },
      });
    }
    throw new Error(`Ruta inesperada: ${url.pathname}`);
  });
  const user = userEvent.setup();
  await renderRoute("/app/calendario");
  await screen.findByText("Este mes no tiene plazos");
  await user.click(screen.getByRole("button", { name: "Mes siguiente" }));
  expect(
    await screen.findByText("Consultando los plazos de este día."),
  ).toBeVisible();
  expect(
    screen.getByRole("grid", { name: "Diciembre de 2026" }),
  ).toHaveAttribute("aria-busy", "true");
  expect(
    screen.queryByText("Este mes no tiene plazos"),
  ).not.toBeInTheDocument();
  resolveNext(jsonResponse({ items: [], truncated: false }));
  expect(await screen.findByText("Este mes no tiene plazos")).toBeVisible();
});
