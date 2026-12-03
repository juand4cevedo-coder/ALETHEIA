import { QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, it, vi } from "vitest";

import { createQueryClient } from "../../api/queryClient.ts";
import { jsonResponse } from "../../test/render.tsx";
import { NotesSection } from "./NotesSection.tsx";

const CASE_ID = "01890a5d-ac96-774b-bcce-b302099a8070";
const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

function note(id: string, body: string, author = "Laura Gómez") {
  return {
    id,
    case_id: CASE_ID,
    author_id: "01890a5d-ac96-774b-bcce-b302099a8057",
    author_name: author,
    body,
    created_at: "2026-11-22T20:00:00Z",
  };
}

function renderNotes(caseOpen = true, owner = "user-1", caseId = CASE_ID) {
  return render(
    <QueryClientProvider
      client={createQueryClient({ queries: { retry: false } })}
    >
      <NotesSection caseId={caseId} caseOpen={caseOpen} owner={owner} />
    </QueryClientProvider>,
  );
}

it("conserva el borrador al volver al mismo caso y cuenta", async () => {
  fetchMock.mockResolvedValue(jsonResponse({ items: [], next_cursor: null }));
  const user = userEvent.setup();
  const first = renderNotes();
  await user.type(
    screen.getByRole("textbox", { name: "Nueva nota" }),
    "Nota pendiente",
  );
  first.unmount();
  const otherCase = renderNotes(true, "user-1", "otro-caso");
  expect(screen.getByRole("textbox", { name: "Nueva nota" })).toHaveValue("");
  await user.type(
    screen.getByRole("textbox", { name: "Nueva nota" }),
    "Otra nota",
  );
  otherCase.unmount();
  const otherUser = renderNotes(true, "user-2");
  expect(screen.getByRole("textbox", { name: "Nueva nota" })).toHaveValue("");
  otherUser.unmount();
  renderNotes();
  expect(screen.getByRole("textbox", { name: "Nueva nota" })).toHaveValue(
    "Nota pendiente",
  );
});

it("explica qué son las notas cuando el caso todavía no tiene ninguna", async () => {
  fetchMock.mockImplementation(async () =>
    jsonResponse({ items: [], next_cursor: null }),
  );
  renderNotes();
  expect(await screen.findByText("Todavía no hay notas.")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Agregar nota" })).toBeDisabled();
});

it("agrega una nota, vacía el campo y vuelve a leer la lista", async () => {
  const items = [note("n1", "Primera nota")];
  fetchMock.mockImplementation(async (input) => {
    const request = input as Request;
    if (request.method === "POST") {
      const sent = (await request.json()) as { body: string };
      items.unshift(note("n2", sent.body));
      return jsonResponse(items[0]!, 201);
    }
    return jsonResponse({ items, next_cursor: null });
  });
  const user = userEvent.setup();
  renderNotes();
  expect(await screen.findByText("Primera nota")).toBeInTheDocument();

  const box = screen.getByRole("textbox", { name: "Nueva nota" });
  await user.type(box, "Cliente confirmó la fecha");
  expect(screen.getByText("25 de 4000")).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Agregar nota" }));

  expect(
    await screen.findByText("Cliente confirmó la fecha"),
  ).toBeInTheDocument();
  await waitFor(() => expect(box).toHaveValue(""));
  expect(screen.getByRole("heading", { name: "Notas del caso" })).toHaveFocus();
  const post = fetchMock.mock.calls.find(
    ([input]) => (input as Request).method === "POST",
  );
  expect(new URL((post![0] as Request).url).pathname).toBe(
    `/api/v1/cases/${CASE_ID}/notes`,
  );
});

it("elimina el borrador aunque la nota enviada tenga espacios al principio o al final", async () => {
  fetchMock.mockImplementation(async (input) =>
    (input as Request).method === "POST"
      ? jsonResponse(note("n2", "Nota"), 201)
      : jsonResponse({ items: [], next_cursor: null }),
  );
  const user = userEvent.setup();
  const view = renderNotes();
  await user.type(
    screen.getByRole("textbox", { name: "Nueva nota" }),
    " Nota ",
  );
  await user.click(screen.getByRole("button", { name: "Agregar nota" }));
  await waitFor(() =>
    expect(screen.getByRole("textbox", { name: "Nueva nota" })).toHaveValue(""),
  );
  view.unmount();
  renderNotes();
  expect(screen.getByRole("textbox", { name: "Nueva nota" })).toHaveValue("");
});

it("no mueve el foco si la persona sale del formulario mientras se guarda", async () => {
  let finish!: (response: Response) => void;
  fetchMock.mockImplementation(async (input) => {
    const request = input as Request;
    if (request.method === "POST") {
      return new Promise<Response>((resolve) => {
        finish = resolve;
      });
    }
    return jsonResponse({ items: [], next_cursor: null });
  });
  const user = userEvent.setup();
  renderNotes();
  render(<button>Otro control</button>);
  await user.type(screen.getByRole("textbox", { name: "Nueva nota" }), "Nota");
  await user.click(screen.getByRole("button", { name: "Agregar nota" }));
  const other = screen.getByRole("button", { name: "Otro control" });
  await user.click(other);
  finish(jsonResponse(note("n2", "Nota"), 201));
  await waitFor(() =>
    expect(screen.getByRole("textbox", { name: "Nueva nota" })).toHaveValue(""),
  );
  expect(other).toHaveFocus();
});

it("conserva el texto y el foco si no se puede guardar la nota", async () => {
  fetchMock.mockImplementation(async (input) => {
    const request = input as Request;
    return request.method === "POST"
      ? jsonResponse({ detail: "No disponible" }, 503)
      : jsonResponse({ items: [], next_cursor: null });
  });
  const user = userEvent.setup();
  renderNotes();
  const box = screen.getByRole("textbox", { name: "Nueva nota" });
  await user.type(box, "Nota pendiente");
  const submit = screen.getByRole("button", { name: "Agregar nota" });
  await user.click(submit);
  expect(await screen.findByText(/No pudimos guardar la nota/)).toBeVisible();
  expect(box).toHaveValue("Nota pendiente");
  expect(submit).toHaveFocus();
});

it("en un caso archivado muestra las notas sin ofrecer escribir otra", async () => {
  const user = userEvent.setup();
  fetchMock.mockImplementation(async () =>
    jsonResponse({ items: [note("n1", "Nota conservada")], next_cursor: null }),
  );
  renderNotes(false);
  expect(await screen.findByText("Nota conservada")).toBeInTheDocument();
  expect(screen.queryByRole("textbox")).toBeNull();
  expect(screen.getByText(/El caso está archivado/)).toBeInTheDocument();

  screen.getByRole("button", { name: "Cerrar este aviso" }).focus();
  await user.keyboard("{Enter}");
  expect(screen.getByRole("heading", { name: "Notas del caso" })).toHaveFocus();
});
