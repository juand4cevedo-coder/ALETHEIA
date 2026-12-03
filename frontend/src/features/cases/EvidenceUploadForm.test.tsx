import { QueryClientProvider, useQuery } from "@tanstack/react-query";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { afterEach, expect, it, vi } from "vitest";

import { createQueryClient } from "../../api/queryClient.ts";
import { readCaseQueryKey } from "../../api/generated/@tanstack/react-query.gen.ts";
import { EvidenceUploadForm } from "./EvidenceUploadForm.tsx";
import {
  markEvidenceUploadUnconfirmed,
  readEvidenceDraft,
  saveEvidenceDraft,
} from "./evidenceDraft.ts";

const CASE_ID = "01890a5d-ac96-774b-bcce-b302099a8090";

/** fetch no avisa del progreso de subida; por eso el formulario usa XMLHttpRequest
 * (sessionUpload en sessionFetch.ts). Esta implementación mínima deja que cada prueba decida
 * la respuesta a través de FakeXMLHttpRequest.handle. */
type FakeXhrHandler = (xhr: FakeXMLHttpRequest) => void;

class FakeXMLHttpRequest {
  static handle: FakeXhrHandler = () => {};
  static last: FakeXMLHttpRequest | null = null;

  method = "";
  url = "";
  status = 0;
  statusText = "";
  responseText = "";
  upload: { onprogress: ((event: ProgressEvent) => void) | null } = {
    onprogress: null,
  };
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  requestHeaders: Record<string, string> = {};
  body: FormData | null = null;

  open(method: string, url: string) {
    this.method = method;
    this.url = url;
  }

  setRequestHeader(name: string, value: string) {
    this.requestHeaders[name] = value;
  }

  send(body: FormData) {
    this.body = body;
    FakeXMLHttpRequest.last = this;
    queueMicrotask(() => FakeXMLHttpRequest.handle(this));
  }
}

function progressEvent(loaded: number, total: number): ProgressEvent {
  return { lengthComputable: true, loaded, total } as ProgressEvent;
}

afterEach(() => {
  vi.unstubAllGlobals();
  FakeXMLHttpRequest.handle = () => {};
  FakeXMLHttpRequest.last = null;
});

function renderForm(client = createQueryClient({})) {
  vi.stubGlobal("XMLHttpRequest", FakeXMLHttpRequest);
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <EvidenceUploadForm caseId={CASE_ID} owner="persona" />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

async function fillAndSubmit(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText("Origen declarado"), "Cliente");
  await user.upload(
    screen.getByLabelText("Archivo"),
    new File(["dato"], "registro.txt", { type: "text/plain" }),
  );
  const submit = screen.getByRole("button", { name: "Conservar evidencia" });
  submit.focus();
  fireEvent.submit(submit.closest("form")!);
}

it("envía tipo, origen y archivo en el orden que exige la API", async () => {
  FakeXMLHttpRequest.handle = (xhr) => {
    xhr.upload.onprogress?.(progressEvent(2, 4));
    xhr.status = 201;
    xhr.responseText = JSON.stringify({
      id: "01890a5d-ac96-774b-bcce-b302099a8091",
      sha256: "a".repeat(64),
      size_bytes: 4,
      tsa_status: "pending",
    });
    xhr.onload?.();
  };
  const user = userEvent.setup();
  renderForm();

  await fillAndSubmit(user);

  expect(
    await screen.findByText("Archivo conservado. La huella SHA-256 es:"),
  ).toBeVisible();

  const sent = FakeXMLHttpRequest.last;
  if (!sent) throw new Error("No se envió la petición.");
  expect(new URL(sent.url).pathname).toBe(`/api/v1/cases/${CASE_ID}/evidences`);
  expect(sent.method).toBe("POST");
  expect(sent.requestHeaders["X-Aletheia-Request"]).toBe("1");
  expect(sent.requestHeaders["Idempotency-Key"]).toMatch(/^[0-9a-f-]{36}$/);
  if (!(sent.body instanceof FormData))
    throw new Error("Falta el formulario multipart");
  const fields = [...sent.body.entries()];
  expect(fields.map(([name]) => name)).toEqual(["tipo", "origen", "archivo"]);
  expect(fields[0]?.[1]).toBe("document");
  expect(fields[1]?.[1]).toBe("Cliente");
  expect(fields[2]?.[1]).toBeInstanceOf(File);
  expect(screen.getByRole("status")).toHaveTextContent("Archivo conservado.");
  expect(
    screen.getByRole("link", { name: "Ver evidencia conservada" }),
  ).toHaveAttribute(
    "href",
    `/app/casos/${CASE_ID}/evidencias/01890a5d-ac96-774b-bcce-b302099a8091`,
  );
});

it("reutiliza la clave al reintentar la misma carga y cambia la clave si cambia el origen", async () => {
  const keys: string[] = [];
  FakeXMLHttpRequest.handle = (xhr) => {
    keys.push(xhr.requestHeaders["Idempotency-Key"]!);
    xhr.onerror?.();
  };
  const user = userEvent.setup();
  renderForm();
  await fillAndSubmit(user);
  await screen.findByText(/No recibimos la confirmación/);
  fireEvent.submit(
    screen
      .getByRole("button", { name: "Conservar evidencia" })
      .closest("form")!,
  );
  await waitFor(() => expect(keys).toHaveLength(2));
  expect(keys[1]).toBe(keys[0]);
  await user.type(screen.getByLabelText("Origen declarado"), " nuevo");
  fireEvent.submit(
    screen
      .getByRole("button", { name: "Conservar evidencia" })
      .closest("form")!,
  );
  await waitFor(() => expect(keys).toHaveLength(3));
  expect(keys[2]).not.toBe(keys[0]);
});

it("recupera los datos y solicita elegir de nuevo el archivo si el navegador no puede restaurarlo", async () => {
  const file = new File(["evidencia"], "prueba.txt", { type: "text/plain" });
  saveEvidenceDraft("persona", CASE_ID, {
    type: "email",
    origin: "Cliente",
    file,
  });
  renderForm();
  expect(screen.getByLabelText("Tipo de archivo")).toHaveValue("email");
  expect(screen.getByLabelText("Origen declarado")).toHaveValue("Cliente");
  await waitFor(() =>
    expect(readEvidenceDraft("persona", CASE_ID)?.file).toBeNull(),
  );
  expect(screen.getByLabelText("Archivo")).toHaveValue("");
});

it("avisa en el formulario abierto cuando una respuesta anterior se pierde", async () => {
  const user = userEvent.setup();
  renderForm();
  await user.upload(
    screen.getByLabelText("Archivo"),
    new File(["dato"], "prueba.txt"),
  );
  const submitted = readEvidenceDraft("persona", CASE_ID);
  if (!submitted) throw new Error("Falta el borrador");
  act(() => markEvidenceUploadUnconfirmed("persona", CASE_ID, submitted));
  expect(
    screen.getByText(
      "No recibimos la confirmación. Revise la lista de evidencias antes de volver a intentarlo.",
    ),
  ).toBeVisible();
});

it("asocia el rechazo de un archivo vacío al selector antes de recibir el foco", async () => {
  const user = userEvent.setup();
  renderForm();
  const input = screen.getByLabelText("Archivo");
  await user.type(screen.getByLabelText("Origen declarado"), "Cliente");
  await user.upload(input, new File([], "vacío.txt"));
  const submit = screen.getByRole("button", { name: "Conservar evidencia" });
  submit.focus();
  let invalidOnFocus: string | null = null;
  input.addEventListener("focus", () => {
    invalidOnFocus = input.getAttribute("aria-invalid");
  });
  fireEvent.submit(submit.closest("form")!);
  expect(input).toHaveFocus();
  expect(invalidOnFocus).toBe("true");
  expect(input).toHaveAccessibleDescription(
    /Seleccione un archivo con contenido/,
  );
  expect(FakeXMLHttpRequest.last).toBeNull();

  await user.upload(input, new File(["dato"], "válido.txt"));
  expect(input).not.toHaveAttribute("aria-invalid");
});

it("un 413 explica que el archivo o el plan no tienen espacio", async () => {
  FakeXMLHttpRequest.handle = (xhr) => {
    xhr.status = 413;
    xhr.responseText = "";
    xhr.onload?.();
  };
  const user = userEvent.setup();
  renderForm();

  await fillAndSubmit(user);

  expect(
    await screen.findByText(
      "El archivo supera el límite de tamaño o el espacio disponible del plan.",
    ),
  ).toBeVisible();
  expect(screen.getAllByRole("alert")).toHaveLength(1);
  expect(screen.getByLabelText("Origen declarado")).toHaveValue("Cliente");
  expect(
    screen.getByRole("button", { name: "Conservar evidencia" }),
  ).toHaveFocus();
});

it.each(["network", "server"])(
  "conserva el aviso de una respuesta incierta (%s) al volver",
  async (failure) => {
    FakeXMLHttpRequest.handle = (xhr) => {
      if (failure === "network") xhr.onerror?.();
      else {
        xhr.status = 503;
        xhr.responseText = "{}";
        xhr.onload?.();
      }
    };
    const user = userEvent.setup();
    const first = renderForm();

    await fillAndSubmit(user);

    expect(
      await screen.findByText(
        "No recibimos la confirmación. Revise la lista de evidencias antes de volver a intentarlo.",
      ),
    ).toBeVisible();
    first.unmount();
    renderForm();
    expect(
      screen.getByText(
        "No recibimos la confirmación. Revise la lista de evidencias antes de volver a intentarlo.",
      ),
    ).toBeVisible();
  },
);

it("anuncia el avance por etapas y conserva el foco al impedir un envío duplicado", async () => {
  const pending: { resolve: (() => void) | null } = { resolve: null };
  const sent = vi.fn();
  FakeXMLHttpRequest.handle = (xhr) => {
    sent();
    xhr.upload.onprogress?.(progressEvent(2, 4));
    pending.resolve = () => {
      xhr.status = 201;
      xhr.responseText = JSON.stringify({
        id: "01890a5d-ac96-774b-bcce-b302099a8091",
        sha256: "a".repeat(64),
        size_bytes: 4,
        tsa_status: "pending",
      });
      xhr.onload?.();
    };
  };
  const user = userEvent.setup();
  renderForm();

  await fillAndSubmit(user);

  const submit = await screen.findByRole("button", {
    name: "Conservando archivo",
  });
  expect(submit).toHaveAttribute("aria-disabled", "true");
  expect(submit).toHaveFocus();
  expect(screen.getByRole("progressbar")).toHaveAttribute(
    "aria-valuenow",
    "50",
  );
  expect(screen.getByRole("status")).toHaveTextContent("Subiendo el archivo.");
  fireEvent.submit(submit.closest("form")!);
  expect(sent).toHaveBeenCalledTimes(1);

  act(() =>
    FakeXMLHttpRequest.last?.upload.onprogress?.(progressEvent(199, 200)),
  );
  expect(screen.getByRole("progressbar")).toHaveAttribute(
    "aria-valuenow",
    "99",
  );
  expect(screen.getByRole("status")).toHaveTextContent("Subiendo el archivo.");
  act(() => FakeXMLHttpRequest.last?.upload.onprogress?.(progressEvent(4, 4)));
  expect(screen.getByRole("status")).toHaveTextContent(
    "Esperando confirmación.",
  );

  pending.resolve?.();
  await waitFor(() =>
    expect(screen.getByRole("status")).toHaveTextContent("Archivo conservado."),
  );
  expect(submit).not.toHaveAttribute("aria-disabled");
  expect(submit).toHaveFocus();
});

it("conserva la confirmación si falla la actualización de otras consultas", async () => {
  FakeXMLHttpRequest.handle = (xhr) => {
    xhr.status = 201;
    xhr.responseText = JSON.stringify({
      id: "01890a5d-ac96-774b-bcce-b302099a8091",
      sha256: "a".repeat(64),
      size_bytes: 4,
      tsa_status: "pending",
    });
    xhr.onload?.();
  };
  const client = createQueryClient({ queries: { retry: false } });
  const query = vi
    .fn()
    .mockResolvedValueOnce("Datos iniciales")
    .mockRejectedValue(new Error("No disponible"));
  function ActiveCase() {
    const result = useQuery({
      queryKey: readCaseQueryKey({ path: { case_id: CASE_ID } }),
      queryFn: query,
    });
    return <p>{result.data}</p>;
  }
  render(
    <QueryClientProvider client={client}>
      <ActiveCase />
    </QueryClientProvider>,
  );
  await screen.findByText("Datos iniciales");
  const user = userEvent.setup();
  renderForm(client);
  await fillAndSubmit(user);
  expect(
    await screen.findByText("Archivo conservado. La huella SHA-256 es:"),
  ).toBeVisible();
  await waitFor(() =>
    expect(
      screen.getByRole("button", { name: "Conservar evidencia" }),
    ).not.toHaveAttribute("aria-disabled"),
  );
  expect(
    screen.getByText(/El archivo se conservó, pero algunos datos/),
  ).toBeVisible();
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
});
