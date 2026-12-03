import { QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, it, vi } from "vitest";

import { createQueryClient } from "../../api/queryClient.ts";
import { seriousAxeViolations } from "../../test/axe.ts";
import { jsonResponse } from "../../test/render.tsx";
import { ExportSection } from "./ExportSection.tsx";

const fetchMock = vi.fn<typeof fetch>();
const CASE_ID = "01890a5d-ac96-774b-bcce-b302099a8070";

function item(
  id: string,
  status: "queued" | "building" | "ready" | "expired" | "failed",
) {
  return {
    id: `01890a5d-ac96-774b-bcce-b302099a80${id}`,
    status,
    created_at: "2026-11-22T15:00:00Z",
    expires_at: status === "ready" ? "2026-11-23T15:00:00Z" : null,
    download_url:
      status === "ready" ? "https://aletheia.sbs/descargar-paquete#t=a" : null,
    requested_by_name: "Laura Gómez",
    manifest_sha256: status === "ready" ? "d".repeat(64) : null,
  };
}

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

function renderSection() {
  return render(
    <QueryClientProvider
      client={createQueryClient({ queries: { retry: false } })}
    >
      <ExportSection caseId={CASE_ID} />
    </QueryClientProvider>,
  );
}

it("explica qué incluye el paquete y lista el historial con el estado de cada uno", async () => {
  fetchMock.mockImplementation(async () =>
    jsonResponse({
      items: [item("10", "ready"), item("11", "expired"), item("12", "failed")],
    }),
  );
  const { container } = renderSection();

  const contents = screen.getByRole("list", { name: "Qué incluye el paquete" });
  expect(within(contents).getAllByRole("listitem")).toHaveLength(4);
  const list = await screen.findByRole("list", { name: "Paquetes del caso" });
  const rows = within(list).getAllByRole("listitem");
  expect(within(rows[0]!).getByText("Listo")).toBeInTheDocument();
  expect(
    within(rows[0]!).getByRole("link", { name: "Abrir descarga" }),
  ).toBeInTheDocument();
  const expiry = within(rows[0]!).getByText(/Disponible hasta el/);
  expect(expiry.textContent).not.toMatch(/\.\.$/);
  expect(within(expiry).getByText(/2026/).tagName).toBe("TIME");
  expect(
    within(rows[0]!).getByText("Huella del manifiesto"),
  ).toBeInTheDocument();
  expect(within(rows[1]!).getByText("Enlace vencido")).toBeInTheDocument();
  expect(
    within(rows[1]!).queryByRole("link", { name: "Abrir descarga" }),
  ).not.toBeInTheDocument();
  expect(within(rows[2]!).getByText("Falló")).toBeInTheDocument();
  expect(await seriousAxeViolations(container)).toEqual([]);
});

it("informa cuando no está disponible la fecha de vencimiento", async () => {
  fetchMock.mockResolvedValue(
    jsonResponse({ items: [{ ...item("10", "ready"), expires_at: null }] }),
  );
  renderSection();
  expect(
    await screen.findByText("El vencimiento del enlace no está disponible."),
  ).toBeInTheDocument();
});

it("mientras un paquete se prepara no deja pedir otro", async () => {
  const user = userEvent.setup();
  fetchMock.mockImplementation(async () =>
    jsonResponse({ items: [item("13", "building")] }),
  );
  renderSection();

  expect(await screen.findByText("Preparando el paquete.")).toBeInTheDocument();
  const button = screen.getByRole("button", { name: "Solicitar paquete" });
  expect(button).toHaveAttribute("aria-disabled", "true");
  await user.click(button);
  expect(
    fetchMock.mock.calls.every(
      ([input]) => (input as Request).method === "GET",
    ),
  ).toBe(true);
});

it("permite reintentar el historial y mantiene el foco en su encabezado", async () => {
  fetchMock
    .mockResolvedValueOnce(jsonResponse({}, 503))
    .mockResolvedValueOnce(jsonResponse({ items: [] }));
  const user = userEvent.setup();
  renderSection();
  const retry = await screen.findByRole("button", {
    name: "Reintentar paquetes",
  });
  const create = screen.getByRole("button", { name: "Solicitar paquete" });
  expect(create).toHaveAttribute("aria-disabled", "true");
  expect(create).toHaveAccessibleDescription(
    "Reintente la consulta del historial antes de solicitar un paquete.",
  );
  await user.click(create);
  expect(
    fetchMock.mock.calls.every(
      ([input]) => (input as Request).method === "GET",
    ),
  ).toBe(true);
  await user.click(retry);
  expect(
    screen.getByRole("heading", { name: "Paquetes de este caso" }),
  ).toHaveFocus();
  expect(
    await screen.findByText(
      "Todavía no se ha solicitado ningún paquete de este caso.",
    ),
  ).toBeInTheDocument();
  expect(create).not.toHaveAttribute("aria-disabled");
});

it("conserva el foco mientras se solicita y se prepara el paquete", async () => {
  let finish!: (response: Response) => void;
  const pending = new Promise<Response>((resolve) => {
    finish = resolve;
  });
  let listed = 0;
  fetchMock.mockImplementation(async (input) => {
    if ((input as Request).method === "POST") return pending;
    listed += 1;
    return jsonResponse({ items: listed === 1 ? [] : [item("13", "queued")] });
  });
  const user = userEvent.setup();
  renderSection();
  await screen.findByText(
    "Todavía no se ha solicitado ningún paquete de este caso.",
  );
  const button = screen.getByRole("button", { name: "Solicitar paquete" });
  await user.click(button);
  expect(button).toHaveFocus();
  expect(button).toHaveAttribute("aria-disabled", "true");
  await user.keyboard("{Enter}");
  expect(
    fetchMock.mock.calls.filter(
      ([input]) => (input as Request).method === "POST",
    ),
  ).toHaveLength(1);
  finish(jsonResponse({}));
  expect(
    await screen.findByText("En espera para prepararse."),
  ).toBeInTheDocument();
  expect(button).toHaveFocus();
  expect(button).toHaveAttribute("aria-disabled", "true");
});

it("consulta el historial tras una respuesta perdida antes de permitir otra solicitud", async () => {
  let reads = 0;
  let posts = 0;
  fetchMock.mockImplementation(async (input) => {
    if ((input as Request).method === "POST") {
      posts += 1;
      throw new TypeError("Conexión interrumpida");
    }
    reads += 1;
    if (reads === 2) return jsonResponse({}, 503);
    return jsonResponse({ items: reads === 1 ? [] : [item("13", "queued")] });
  });
  const user = userEvent.setup();
  renderSection();
  await screen.findByText(
    "Todavía no se ha solicitado ningún paquete de este caso.",
  );
  const request = screen.getByRole("button", { name: "Solicitar paquete" });

  await user.click(request);
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "No recibimos confirmación",
  );
  expect(request).toHaveAttribute("aria-disabled", "true");
  await user.click(request);
  expect(posts).toBe(1);

  await user.click(screen.getByRole("button", { name: "Consultar historial" }));
  expect(
    screen.getByRole("heading", { name: "Paquetes de este caso" }),
  ).toHaveFocus();
  await user.click(
    await screen.findByRole("button", { name: "Reintentar paquetes" }),
  );
  expect(await screen.findByText("En espera para prepararse.")).toBeVisible();
  expect(
    screen.getByText(/Historial actualizado/).closest('[role="status"]'),
  ).not.toBeNull();
  expect(request).toHaveAttribute("aria-disabled", "true");
  expect(posts).toBe(1);
});

it("reintenta una respuesta perdida con la misma clave de solicitud", async () => {
  const keys: (string | null)[] = [];
  fetchMock.mockImplementation(async (input) => {
    const request = input as Request;
    if (request.method === "POST") {
      keys.push(request.headers.get("Idempotency-Key"));
      if (keys.length === 1) throw new TypeError("Conexión interrumpida");
      return jsonResponse({});
    }
    return jsonResponse({ items: [] });
  });
  const user = userEvent.setup();
  renderSection();
  await screen.findByText(
    "Todavía no se ha solicitado ningún paquete de este caso.",
  );
  await user.click(screen.getByRole("button", { name: "Solicitar paquete" }));
  await user.click(
    await screen.findByRole("button", { name: "Reintentar solicitud" }),
  );

  expect(
    await screen.findByText(
      "Solicitud confirmada. Consulte el estado del paquete en el historial.",
    ),
  ).toBeVisible();
  expect(keys[0]).toMatch(/^[0-9a-f-]{36}$/);
  expect(keys[1]).toBe(keys[0]);
  expect(
    screen.getByRole("heading", { name: "Paquetes de este caso" }),
  ).toHaveFocus();
});
