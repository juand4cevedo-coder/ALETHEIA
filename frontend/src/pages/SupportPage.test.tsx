import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, it, vi } from "vitest";

import { LEGAL_VERSION } from "../config/legal.ts";
import { jsonResponse, renderRoute } from "../test/render.tsx";

const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

it("recupera la constancia con la misma clave si se pierde la respuesta", async () => {
  let ticket: Record<string, unknown> | null = null;
  let release!: () => void;
  const responseReady = new Promise<void>((resolve) => {
    release = resolve;
  });
  let submitted = 0;
  const keys: Array<string | null> = [];
  fetchMock.mockImplementation(async (input) => {
    const request = input as Request;
    const path = new URL(request.url).pathname;
    if (path === "/api/v1/me")
      return jsonResponse({
        id: "01890a5d-ac96-774b-bcce-b302099a8057",
        full_name: "Ana Restrepo",
        email: "ana@example.com",
        email_verified: true,
        platform_admin: false,
        permissions: [],
        organization: null,
        legal: {
          accepted_version: LEGAL_VERSION,
          current_version: LEGAL_VERSION,
          acceptance_required: false,
        },
      });
    if (path === "/api/v1/support/tickets" && request.method === "GET")
      return jsonResponse({ items: ticket ? [ticket] : [], next_cursor: null });
    if (path === "/api/v1/support/tickets" && request.method === "POST") {
      submitted += 1;
      keys.push(request.headers.get("Idempotency-Key"));
      const body = (await request.json()) as {
        category: string;
        subject: string;
        message: string;
      };
      ticket ??= {
        id: "01890a5d-ac96-774b-bcce-b302099a8058",
        ...body,
        filing_number: "PQR-2026-00007",
        due_on: "2026-12-04",
        status: "open",
        created_at: "2026-11-13T15:00:00Z",
        updated_at: "2026-11-13T15:00:00Z",
        closed_at: null,
      };
      await responseReady;
      if (submitted === 1) throw new TypeError("La respuesta se perdió");
      return jsonResponse(ticket, 201);
    }
    throw new Error(`Ruta inesperada: ${request.method} ${path}`);
  });
  const user = userEvent.setup();
  await renderRoute("/app/soporte");
  await user.click(
    await screen.findByRole("radio", {
      name: /Consulta sobre mis datos personales/,
    }),
  );
  await user.type(
    await screen.findByRole("textbox", { name: "Asunto" }),
    "Consulta de ingreso",
  );
  await user.type(
    screen.getByRole("textbox", { name: "Mensaje" }),
    "No puedo ingresar a mi cuenta.",
  );
  const submit = screen.getByRole("button", { name: "Enviar solicitud" });
  const receipt = within(submit.closest("form")!).getByRole("status");
  expect(receipt).toBeEmptyDOMElement();
  expect(receipt).toHaveAttribute("aria-atomic", "true");
  await user.click(submit);
  expect(submit).toHaveFocus();
  fireEvent.submit(submit.closest("form")!);
  release();
  expect(
    await screen.findByText(/No pudimos confirmar el envío/),
  ).toBeInTheDocument();
  expect(screen.getByRole("textbox", { name: "Mensaje" })).toHaveValue(
    "No puedo ingresar a mi cuenta.",
  );
  expect(submitted).toBe(1);
  await waitFor(() =>
    expect(submit).not.toHaveAttribute("aria-disabled", "true"),
  );
  await user.click(submit);
  await within(receipt).findByText("PQR-2026-00007", {
    selector: "strong",
  });
  expect(receipt.querySelector("time")).toHaveAttribute(
    "datetime",
    "2026-11-13T15:00:00Z",
  );
  expect(within(receipt).getByText(/hora de Colombia/)).toBeInTheDocument();
  expect(receipt).toHaveTextContent("La puede seguir en Mis solicitudes");
  expect(keys).toHaveLength(2);
  expect(keys[0]).toMatch(/^[0-9a-f-]{36}$/);
  expect(keys[0]).toBe(keys[1]);
  expect((ticket as { category?: string } | null)?.category).toBe("data_query");
  await waitFor(() =>
    expect(screen.getByText("Consulta de ingreso")).toBeInTheDocument(),
  );
});

it("conserva el borrador completo si se edita durante el envío", async () => {
  let release!: () => void;
  const responseReady = new Promise<void>((resolve) => {
    release = resolve;
  });
  fetchMock.mockImplementation(async (input) => {
    const request = input as Request;
    const path = new URL(request.url).pathname;
    if (path === "/api/v1/me")
      return jsonResponse({
        id: "01890a5d-ac96-774b-bcce-b302099a8057",
        full_name: "Ana Restrepo",
        email: "ana@example.com",
        email_verified: true,
        platform_admin: false,
        permissions: [],
        organization: null,
        legal: {
          accepted_version: LEGAL_VERSION,
          current_version: LEGAL_VERSION,
          acceptance_required: false,
        },
      });
    if (path === "/api/v1/support/tickets" && request.method === "GET")
      return jsonResponse({ items: [], next_cursor: null });
    if (path === "/api/v1/support/tickets" && request.method === "POST") {
      await responseReady;
      return jsonResponse(
        {
          id: "01890a5d-ac96-774b-bcce-b302099a8058",
          filing_number: "PQR-2026-00007",
          category: "support",
          subject: "Consulta inicial",
          message: "Necesito ayuda con mi cuenta.",
          due_on: "2026-12-04",
          status: "open",
          created_at: "2026-11-13T15:00:00Z",
          updated_at: "2026-11-13T15:00:00Z",
          closed_at: null,
        },
        201,
      );
    }
    throw new Error(`Ruta inesperada: ${request.method} ${path}`);
  });
  const user = userEvent.setup();
  await renderRoute("/app/soporte");
  const subject = await screen.findByRole("textbox", { name: "Asunto" });
  const message = screen.getByRole("textbox", { name: "Mensaje" });
  await user.type(subject, "Consulta inicial");
  await user.type(message, "Necesito ayuda con mi cuenta.");
  await user.click(screen.getByRole("button", { name: "Enviar solicitud" }));
  await user.clear(subject);
  await user.type(subject, "Otra consulta");
  release();

  expect(
    await screen.findByText("PQR-2026-00007", { selector: "strong" }),
  ).toBeInTheDocument();
  expect(subject).toHaveValue("Otra consulta");
  expect(message).toHaveValue("Necesito ayuda con mi cuenta.");
});

it("dirige al propietario a las solicitudes recibidas y oculta el soporte de cliente", async () => {
  fetchMock.mockImplementation(async (input) => {
    const request = input as Request;
    const path = new URL(request.url).pathname;
    if (path === "/api/v1/me")
      return jsonResponse({
        id: "01890a5d-ac96-774b-bcce-b302099a8057",
        full_name: "Propietario",
        email: "owner@example.com",
        email_verified: true,
        platform_admin: true,
        permissions: ["platform.manage"],
        organization: null,
        legal: {
          accepted_version: LEGAL_VERSION,
          current_version: LEGAL_VERSION,
          acceptance_required: false,
        },
      });
    if (path === "/api/v1/platform/support/tickets")
      return jsonResponse({ items: [], next_cursor: null });
    throw new Error(`Ruta inesperada: ${request.method} ${path}`);
  });
  await renderRoute("/app/soporte");

  expect(
    await screen.findByRole("heading", { name: "Solicitudes y PQR" }),
  ).toBeInTheDocument();
  expect(
    screen.queryByRole("link", { name: "Pedir soporte" }),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByRole("textbox", { name: "Asunto" }),
  ).not.toBeInTheDocument();
  expect(
    screen.getByRole("link", { name: "Solicitudes y PQR" }),
  ).toBeInTheDocument();
});
