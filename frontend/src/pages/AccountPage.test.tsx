import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, it, vi } from "vitest";

import { LEGAL_VERSION } from "../config/legal.ts";
import { jsonResponse, renderRoute } from "../test/render.tsx";

const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

// El desglose antes de pagar (GET /billing/quote): Esencial, con el equipo dentro del plan.
const QUOTE = {
  users: 1,
  options: [
    {
      plan_code: "essential",
      plan_name: "Esencial",
      billing_cycle: "monthly",
      included_users: 1,
      fits: true,
      plan_cop: 29_900,
      extra_users: 0,
      extra_user_unit_cop: null,
      extra_users_cop: 0,
      total_cop: 29_900,
    },
    {
      plan_code: "essential",
      plan_name: "Esencial",
      billing_cycle: "annual",
      included_users: 1,
      fits: true,
      plan_cop: 299_000,
      extra_users: 0,
      extra_user_unit_cop: null,
      extra_users_cop: 0,
      total_cop: 299_000,
    },
  ],
};

function ownerEnPrueba() {
  return {
    id: "01890a5d-ac96-774b-bcce-b302099a8057",
    full_name: "Ana Restrepo",
    email: "ana@example.com",
    email_verified: true,
    google_linked: false,
    platform_admin: false,
    permissions: ["billing.manage"],
    organization: {
      id: "01890a5d-ac96-774b-bcce-b302099a8059",
      name: "Restrepo Abogados",
      role: "owner",
      kind: "individual",
    },
    subscription: {
      plan_name: "Esencial",
      status: "trial",
      access_source: "trial",
      ends_at: "2026-12-01T00:00:00Z",
    },
    legal: {
      accepted_version: LEGAL_VERSION,
      current_version: LEGAL_VERSION,
      acceptance_required: false,
    },
  };
}

it("permite a la propietaria en prueba pagar el plan con Nequi", async () => {
  let checkoutBody: Record<string, unknown> | null = null;
  fetchMock.mockImplementation(async (input, init) => {
    // El catálogo de planes (catalog.tsx) llama a fetch con una URL relativa en texto, no con
    // un Request; Node no la resuelve sin una base. El resto de llamadas sí pasan un Request
    // ya armado por el cliente generado.
    const isRequest = typeof input !== "string";
    const url = isRequest ? (input as Request).url : input;
    const path = new URL(url, "http://localhost").pathname;
    const method = isRequest
      ? (input as Request).method
      : (init?.method ?? "GET");
    const json = async () =>
      isRequest
        ? ((input as Request).json() as Promise<unknown>)
        : JSON.parse(String(init?.body));
    if (path === "/api/v1/me") return jsonResponse(ownerEnPrueba());
    if (path === "/api/v1/billing/quote") return jsonResponse(QUOTE);
    if (path === "/api/v1/plans")
      return jsonResponse([
        {
          code: "essential",
          name: "Esencial",
          monthly_price_cop: 29_900,
          annual_price_cop: 299_000,
          included_users: 3,
          extra_user_price_cop: null,
          storage_limit_bytes: 1024 ** 3,
          max_file_bytes: 1024 ** 3,
          trial_days: 14,
          is_public: true,
        },
      ]);
    if (path === "/api/v1/billing/wompi-terms")
      return jsonResponse({
        acceptance_token: "token-acc",
        acceptance_permalink: "https://wompi.co/terminos",
        accept_personal_auth: "token-datos",
        personal_auth_permalink: "https://wompi.co/datos",
      });
    if (path === "/api/v1/billing/checkout" && method === "POST") {
      checkoutBody = (await json()) as Record<string, unknown>;
      return jsonResponse({
        transaction_id: "tx-1",
        reference: "aletheia:org:essential:monthly:nonce",
        status: "PENDING",
      });
    }
    throw new Error(`Ruta inesperada: ${method} ${path}`);
  });
  const user = userEvent.setup();
  await renderRoute("/app/facturacion");

  await user.click(await screen.findByRole("radio", { name: /^Nequi/ }));
  await user.type(await screen.findByLabelText("Celular Nequi"), "3001234567");
  await user.click(screen.getByRole("button", { name: "Continuar" }));

  await user.click(
    await screen.findByRole("checkbox", {
      name: /términos de uso de Wompi/,
    }),
  );
  await user.click(
    screen.getByRole("checkbox", {
      name: /tratamiento de mis datos personales/,
    }),
  );
  await user.click(
    screen.getByRole("button", { name: "Pagar $29.900 con Nequi" }),
  );

  expect(
    await screen.findByText(/Enviamos el cobro a su Nequi/),
  ).toBeInTheDocument();
  await waitFor(() => {
    expect(checkoutBody).toMatchObject({
      plan_code: "essential",
      billing_cycle: "monthly",
      phone_number: "3001234567",
      acceptance_token: "token-acc",
      accept_personal_auth: "token-datos",
    });
  });
});

it("cierra la cuenta solo después de una confirmación explícita", async () => {
  let closureBody: Record<string, unknown> | null = null;
  fetchMock.mockImplementation(async (input) => {
    const request = input as Request;
    const path = new URL(request.url).pathname;
    if (path === "/api/v1/me") return jsonResponse(ownerEnPrueba());
    if (path === "/api/v1/auth/google/status")
      return jsonResponse({ configured: false });
    if (path === "/api/v1/me/account/closure" && request.method === "POST") {
      closureBody = (await request.json()) as Record<string, unknown>;
      return new Response(null, { status: 204 });
    }
    throw new Error(`Ruta inesperada: ${request.method} ${path}`);
  });
  const user = userEvent.setup();
  await renderRoute("/app/cuenta");

  await user.click(
    await screen.findByRole("button", { name: "Cerrar mi cuenta" }),
  );
  expect(
    screen.getByText(/Los casos, evidencias, aceptaciones/),
  ).toBeInTheDocument();
  await user.type(
    screen.getByLabelText("Confirme su contraseña actual"),
    "clave-segura",
  );
  await user.type(screen.getByLabelText(/Para confirmar/), "CERRAR MI CUENTA");
  await user.click(
    within(screen.getByRole("dialog")).getByRole("button", {
      name: "Cerrar mi cuenta",
    }),
  );

  expect(
    await screen.findByText(/Su cuenta quedó cerrada/),
  ).toBeInTheDocument();
  expect(closureBody).toEqual({
    password: "clave-segura",
    confirmation: "CERRAR MI CUENTA",
  });
});

it("confirma el pago con Nequi cuando la suscripción queda activa", async () => {
  let active = false;
  fetchMock.mockImplementation(async (input, init) => {
    const isRequest = typeof input !== "string";
    const url = isRequest ? (input as Request).url : input;
    const path = new URL(url, "http://localhost").pathname;
    const method = isRequest
      ? (input as Request).method
      : (init?.method ?? "GET");
    if (path === "/api/v1/me")
      return jsonResponse(
        active
          ? {
              ...ownerEnPrueba(),
              subscription: {
                ...ownerEnPrueba().subscription,
                status: "active",
              },
            }
          : ownerEnPrueba(),
      );
    if (path === "/api/v1/billing/quote") return jsonResponse(QUOTE);
    if (path === "/api/v1/plans")
      return jsonResponse([
        {
          code: "essential",
          name: "Esencial",
          monthly_price_cop: 29_900,
          annual_price_cop: 299_000,
          included_users: 3,
          extra_user_price_cop: null,
          storage_limit_bytes: 1024 ** 3,
          max_file_bytes: 1024 ** 3,
          trial_days: 14,
          is_public: true,
        },
      ]);
    if (path === "/api/v1/billing/wompi-terms")
      return jsonResponse({
        acceptance_token: "token-acc",
        acceptance_permalink: "https://wompi.co/terminos",
        accept_personal_auth: "token-datos",
        personal_auth_permalink: "https://wompi.co/datos",
      });
    if (path === "/api/v1/billing/checkout" && method === "POST") {
      return jsonResponse({
        transaction_id: "tx-1",
        reference: "aletheia:org:essential:monthly:nonce",
        status: "PENDING",
      });
    }
    if (path === "/api/v1/billing/receipts")
      return jsonResponse(
        active
          ? [
              {
                id: "01890a5d-ac96-774b-bcce-b302099a8301",
                number: "CP-2026-000001",
                issued_at: "2026-11-24T18:14:50Z",
                plan_name: "Esencial",
                billing_cycle: "monthly",
                amount_cop: 5000,
                payment_method: "NEQUI",
                period_start: "2026-11-24T18:14:50Z",
                period_end: "2026-12-24T18:14:50Z",
                transaction_id: "tx-1",
              },
            ]
          : [],
      );
    if (path === "/api/v1/billing/payment-source")
      return jsonResponse({
        enabled: false,
        consent_version: "2026-11-24",
        consent_text: "x",
        source: null,
      });
    throw new Error(`Ruta inesperada: ${method} ${path}`);
  });
  const user = userEvent.setup();
  await renderRoute("/app/facturacion");

  await user.click(await screen.findByRole("radio", { name: /^Nequi/ }));
  await user.type(await screen.findByLabelText("Celular Nequi"), "3001234567");
  await user.click(screen.getByRole("button", { name: "Continuar" }));

  await user.click(
    await screen.findByRole("checkbox", {
      name: /términos de uso de Wompi/,
    }),
  );
  await user.click(
    screen.getByRole("checkbox", {
      name: /tratamiento de mis datos personales/,
    }),
  );
  await user.click(
    screen.getByRole("button", { name: "Pagar $29.900 con Nequi" }),
  );

  await screen.findByText(/Enviamos el cobro a su Nequi/);

  // La aprobación llegó del lado de Nequi: la siguiente consulta de /me ya la refleja.
  active = true;
  expect(
    await screen.findByText(/Su pago quedó aprobado/, undefined, {
      timeout: 10_000,
    }),
  ).toBeInTheDocument();
  // El comprobante del pago recién aprobado aparece sin recargar la página.
  expect(
    await screen.findByText("CP-2026-000001", undefined, { timeout: 10_000 }),
  ).toBeInTheDocument();
}, 20_000);

it("no muestra el pago con Nequi a quien no administra la facturación", async () => {
  fetchMock.mockImplementation(async (input) => {
    const request = input as Request;
    const path = new URL(request.url).pathname;
    if (path === "/api/v1/me")
      return jsonResponse({
        ...ownerEnPrueba(),
        permissions: [],
        organization: {
          id: "01890a5d-ac96-774b-bcce-b302099a8059",
          name: "Restrepo Abogados",
          role: "lawyer",
          kind: "individual",
        },
      });
    throw new Error(`Ruta inesperada: ${request.method} ${path}`);
  });
  await renderRoute("/app/facturacion");

  await screen.findByText("Esencial");
  expect(screen.queryByLabelText("Celular Nequi")).not.toBeInTheDocument();
});

it("activa la verificación en dos pasos y muestra los códigos de respaldo una sola vez", async () => {
  let enabled = false;
  let sent: unknown;
  fetchMock.mockImplementation(async (input) => {
    const request = input as Request;
    const path = new URL(request.url).pathname;
    if (path === "/api/v1/me") return jsonResponse(ownerEnPrueba());
    if (path === "/api/v1/account/two-factor/setup") {
      return jsonResponse({
        secret: "JBSWY3DPEHPK3PXP",
        uri: "otpauth://totp/ALETHEIA%3Aana%40example.com?secret=JBSWY3DPEHPK3PXP",
      });
    }
    if (path === "/api/v1/account/two-factor/enable") {
      sent = await request.json();
      enabled = true;
      return jsonResponse({ recovery_codes: ["ABCDE-FGHJK", "23456-789MN"] });
    }
    if (path === "/api/v1/account/two-factor") {
      return jsonResponse({
        enabled,
        recovery_codes_remaining: enabled ? 2 : 0,
      });
    }
    if (path === "/api/v1/billing/quote") return jsonResponse(QUOTE);
    if (path === "/api/v1/plans") return jsonResponse({ items: [] });
    throw new Error(`Ruta inesperada: ${path}`);
  });
  const user = userEvent.setup();
  await renderRoute("/app/cuenta");

  await user.click(
    await screen.findByRole("button", {
      name: "Activar la verificación en dos pasos",
    }),
  );
  expect(screen.getByLabelText("Clave de configuración")).toHaveTextContent(
    "JBSW Y3DP EHPK 3PXP",
  );
  // El QR se dibuja en el navegador con el mismo enlace; no sale de la pantalla.
  expect(await screen.findByAltText(/Código QR/)).toHaveAttribute(
    "src",
    expect.stringMatching(/^data:image\/gif;base64,/),
  );
  await user.type(screen.getByLabelText("Código de la aplicación"), "123456");
  await user.click(screen.getByRole("button", { name: "Confirmar y activar" }));

  const codes = await screen.findByRole("list", {
    name: "Códigos de respaldo",
  });
  expect(within(codes).getByText("ABCDE-FGHJK")).toBeInTheDocument();
  expect(sent).toEqual({ code: "123456" });

  await user.click(screen.getByRole("button", { name: "Ya los guardé" }));
  expect(screen.queryByText("ABCDE-FGHJK")).toBeNull();
  expect(
    await screen.findByText(/está activa. Le quedan 2 códigos de respaldo/),
  ).toBeInTheDocument();
});

const PLANS = [
  {
    code: "essential",
    name: "Esencial",
    monthly_price_cop: 29_900,
    annual_price_cop: 299_000,
    included_users: 3,
    extra_user_price_cop: null,
    storage_limit_bytes: 1024 ** 3,
    max_file_bytes: 1024 ** 3,
    trial_days: 14,
    is_public: true,
  },
];

function serveCheckoutWeb(handlers: {
  web?: (body: Record<string, unknown>) => Response;
  confirm?: () => Response;
}) {
  fetchMock.mockImplementation(async (input, init) => {
    const isRequest = typeof input !== "string";
    const url = isRequest ? (input as Request).url : input;
    const path = new URL(url, "http://localhost").pathname;
    const method = isRequest
      ? (input as Request).method
      : (init?.method ?? "GET");
    if (path === "/api/v1/me") return jsonResponse(ownerEnPrueba());
    if (path === "/api/v1/billing/quote") return jsonResponse(QUOTE);
    if (path === "/api/v1/plans") return jsonResponse(PLANS);
    if (path === "/api/v1/auth/google/status")
      return jsonResponse({ configured: false });
    if (path === "/api/v1/billing/checkout-web" && method === "POST")
      return handlers.web!(
        (await (input as Request).json()) as Record<string, unknown>,
      );
    if (path === "/api/v1/billing/checkout-web/confirm" && method === "POST")
      return handlers.confirm!();
    throw new Error(`Ruta inesperada: ${method} ${path}`);
  });
}

it("por omisión paga en la página de Wompi con tarjeta, PSE u otros medios", async () => {
  let body: Record<string, unknown> | null = null;
  serveCheckoutWeb({
    web: (sent) => {
      body = sent;
      return jsonResponse({
        checkout_url: "https://checkout.wompi.co/p/?public-key=pub_test_x",
      });
    },
  });
  const assign = vi.fn();
  vi.stubGlobal("location", { ...window.location, assign });
  const user = userEvent.setup();
  await renderRoute("/app/facturacion");

  expect(
    await screen.findByRole("radio", { name: /Tarjeta, PSE u otros/ }),
  ).toBeChecked();
  expect(screen.queryByLabelText("Celular Nequi")).not.toBeInTheDocument();
  expect(screen.getByText(/ALETHEIA nunca los ve/)).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Ir a pagar" }));

  await waitFor(() =>
    expect(assign).toHaveBeenCalledWith(
      "https://checkout.wompi.co/p/?public-key=pub_test_x",
    ),
  );
  expect(body).toEqual({ plan_code: "essential", billing_cycle: "monthly" });
  vi.unstubAllGlobals();
});

it("al volver de Wompi confirma el pago con el servidor y dice que quedó aprobado", async () => {
  let confirmations = 0;
  serveCheckoutWeb({
    confirm: () => {
      confirmations += 1;
      return jsonResponse({ status: "APPROVED" });
    },
  });
  await renderRoute("/app/facturacion?id=1292-1602113476-10985");

  expect(
    await screen.findByText("Su pago quedó aprobado y el plan ya está activo."),
  ).toBeInTheDocument();
  expect(confirmations).toBe(1);
});

it("si el pago no se completó lo dice y deja intentarlo de nuevo", async () => {
  serveCheckoutWeb({ confirm: () => jsonResponse({ status: "DECLINED" }) });
  const user = userEvent.setup();
  await renderRoute("/app/facturacion?id=1292-1602113476-10985");

  expect(await screen.findByText(/el pago no se completó/)).toBeInTheDocument();
  await user.click(
    screen.getByRole("button", { name: "Volver a elegir un plan" }),
  );

  expect(
    await screen.findByRole("button", { name: "Ir a pagar" }),
  ).toBeInTheDocument();
  expect(
    await screen.findByRole("combobox", { name: "Plan que quiere pagar" }),
  ).toHaveFocus();
});

it("un pago pendiente, como PSE, se sigue consultando y avisa que puede tardar", async () => {
  serveCheckoutWeb({ confirm: () => jsonResponse({ status: "PENDING" }) });
  await renderRoute("/app/facturacion?id=1292-1602113476-10985");

  expect(await screen.findByText(/Con PSE puede tardar/)).toBeInTheDocument();
});

it("con el plan activo la propietaria puede renovar o cambiar de plan, solo por la página de Wompi", async () => {
  const activa = ownerEnPrueba();
  fetchMock.mockImplementation(async (input) => {
    const url = typeof input === "string" ? input : (input as Request).url;
    const path = new URL(url, "http://localhost").pathname;
    if (path === "/api/v1/me")
      return jsonResponse({
        ...activa,
        subscription: {
          ...activa.subscription,
          status: "active",
          access_source: "payment",
        },
      });
    if (path === "/api/v1/billing/quote") return jsonResponse(QUOTE);
    if (path === "/api/v1/plans") return jsonResponse(PLANS);
    if (path === "/api/v1/auth/google/status")
      return jsonResponse({ configured: false });
    throw new Error(`Ruta inesperada: ${path}`);
  });
  await renderRoute("/app/facturacion");

  expect(await screen.findByText("Activo")).toBeInTheDocument();
  expect(
    await screen.findByRole("button", { name: "Ir a pagar" }),
  ).toBeInTheDocument();
  expect(
    screen.queryByRole("radio", { name: /^Nequi/ }),
  ).not.toBeInTheDocument();
  expect(screen.getByText(/suma el nuevo periodo/)).toBeInTheDocument();
});

it("Mi cuenta resume el plan y lleva a Plan y facturación", async () => {
  fetchMock.mockImplementation(async (input) => {
    const path = new URL((input as Request).url).pathname;
    if (path === "/api/v1/me") return jsonResponse(ownerEnPrueba());
    if (path === "/api/v1/auth/google/status")
      return jsonResponse({ configured: false });
    throw new Error(`Ruta inesperada: ${path}`);
  });
  await renderRoute("/app/cuenta");

  expect(
    await screen.findByRole("link", {
      name: "Ver el plan, pagar o cambiarlo",
    }),
  ).toHaveAttribute("href", "/app/facturacion");
});

it("Plan y facturación permite abrir el comprobante en el navegador y descargar el PDF", async () => {
  fetchMock.mockImplementation(async (input) => {
    const url = typeof input === "string" ? input : (input as Request).url;
    const path = new URL(url, "http://localhost").pathname;
    if (path === "/api/v1/me") return jsonResponse(ownerEnPrueba());
    if (path === "/api/v1/billing/quote") return jsonResponse(QUOTE);
    if (path === "/api/v1/plans") return jsonResponse(PLANS);
    if (path === "/api/v1/auth/google/status")
      return jsonResponse({ configured: false });
    if (path === "/api/v1/billing/receipts")
      return jsonResponse([
        {
          id: "01890a5d-ac96-774b-bcce-b302099a8201",
          number: "CP-2026-000007",
          issued_at: "2026-11-20T15:00:00Z",
          plan_name: "Esencial",
          billing_cycle: "monthly",
          amount_cop: 29_900,
          payment_method: "PSE",
          period_start: "2026-11-20T15:00:00Z",
          period_end: "2026-12-20T15:00:00Z",
          transaction_id: "1292-1602113476-10985",
        },
      ]);
    throw new Error(`Ruta inesperada: ${path}`);
  });
  await renderRoute("/app/facturacion");

  expect(await screen.findByText("CP-2026-000007")).toBeInTheDocument();
  expect(screen.getByText(/plan Esencial, mensual, PSE/)).toBeInTheDocument();
  expect(
    screen.getByRole("link", {
      name: "Ver comprobante CP-2026-000007 en el navegador",
    }),
  ).toHaveAttribute(
    "href",
    "/api/v1/billing/receipts/01890a5d-ac96-774b-bcce-b302099a8201/html",
  );
  expect(
    screen.getByRole("link", {
      name: "Descargar PDF del comprobante CP-2026-000007",
    }),
  ).toHaveAttribute(
    "href",
    "/api/v1/billing/receipts/01890a5d-ac96-774b-bcce-b302099a8201/pdf",
  );
  expect(screen.getByText(/No es una factura electrónica/)).toBeInTheDocument();
});

function serveRenewal(state: {
  enabled: boolean;
  source: {
    status: string;
    phone_last4: string;
    linked_at: string | null;
  } | null;
  started?: (body: Record<string, unknown>) => void;
  cancelled?: () => void;
}) {
  fetchMock.mockImplementation(async (input, init) => {
    const isRequest = typeof input !== "string";
    const url = isRequest ? (input as Request).url : input;
    const path = new URL(url, "http://localhost").pathname;
    const method = isRequest
      ? (input as Request).method
      : (init?.method ?? "GET");
    if (path === "/api/v1/me") return jsonResponse(ownerEnPrueba());
    if (path === "/api/v1/billing/quote") return jsonResponse(QUOTE);
    if (path === "/api/v1/plans") return jsonResponse(PLANS);
    if (path === "/api/v1/billing/receipts") return jsonResponse([]);
    if (path === "/api/v1/auth/google/status")
      return jsonResponse({ configured: false });
    if (path === "/api/v1/billing/wompi-terms")
      return jsonResponse({
        acceptance_token: "acc",
        acceptance_permalink: "https://wompi.example/terminos",
        accept_personal_auth: "auth",
        personal_auth_permalink: "https://wompi.example/datos",
      });
    if (path === "/api/v1/billing/payment-source" && method === "GET")
      return jsonResponse({
        enabled: state.enabled,
        consent_version: "2026-11-24",
        consent_text:
          "Autorizo a ALETHEIA a cobrar, al vencer cada periodo, el valor del plan de mi despacho a mi Nequi, hasta que yo lo cancele.",
        source: state.source,
      });
    if (path === "/api/v1/billing/payment-source" && method === "POST") {
      state.started?.(
        (await (input as Request).json()) as Record<string, unknown>,
      );
      state.source = {
        status: "pending",
        phone_last4: "4567",
        linked_at: null,
      };
      return jsonResponse(state.source, 202);
    }
    if (path === "/api/v1/billing/payment-source" && method === "DELETE") {
      state.cancelled?.();
      state.source = null;
      return new Response(null, { status: 204 });
    }
    throw new Error(`Ruta inesperada: ${method} ${path}`);
  });
}

it("la renovación automática no aparece mientras esté apagada en el servidor", async () => {
  serveRenewal({ enabled: false, source: null });
  await renderRoute("/app/facturacion");

  await screen.findByText("Comprobantes de pago");
  expect(screen.queryByText("Renovación automática")).not.toBeInTheDocument();
});

it("vincular exige el celular y la autorización, y manda la versión del texto aceptado", async () => {
  let body: Record<string, unknown> | null = null;
  serveRenewal({
    enabled: true,
    source: null,
    started: (sent) => (body = sent),
  });
  const user = userEvent.setup();
  await renderRoute("/app/facturacion");

  await user.click(
    await screen.findByRole("button", { name: "Vincular mi Nequi" }),
  );
  expect(
    await screen.findByText(/Escriba un celular colombiano/),
  ).toBeInTheDocument();
  await user.type(screen.getByLabelText("Celular Nequi"), "3001234567");
  await user.click(screen.getByRole("button", { name: "Vincular mi Nequi" }));
  expect(
    await screen.findByText("Marque la autorización para continuar."),
  ).toBeInTheDocument();
  expect(body).toBeNull();

  await user.click(
    screen.getByRole("checkbox", { name: /Autorizo a ALETHEIA/ }),
  );
  await user.click(screen.getByRole("button", { name: "Vincular mi Nequi" }));
  // Los contratos de Wompi también se aceptan de forma explícita, y cada token sirve una vez.
  expect(
    await screen.findByText(
      "Acepte los dos contratos de Wompi para continuar.",
    ),
  ).toBeInTheDocument();
  expect(body).toBeNull();
  await user.click(
    screen.getByRole("checkbox", { name: /términos de uso de Wompi/ }),
  );
  await user.click(
    screen.getByRole("checkbox", {
      name: /tratamiento de mis datos personales/,
    }),
  );
  await user.click(screen.getByRole("button", { name: "Vincular mi Nequi" }));

  await waitFor(() =>
    expect(body).toEqual({
      phone_number: "3001234567",
      consent_version: "2026-11-24",
      accept_consent: true,
    }),
  );
  expect(
    await screen.findByText(/Abra la notificación de Nequi/),
  ).toBeInTheDocument();
});

it("con la renovación activa dice con qué Nequi y se cancela con un clic", async () => {
  let cancelled = 0;
  serveRenewal({
    enabled: true,
    source: {
      status: "active",
      phone_last4: "4567",
      linked_at: "2026-11-24T15:00:00Z",
    },
    cancelled: () => (cancelled += 1),
  });
  const user = userEvent.setup();
  await renderRoute("/app/facturacion");

  expect(await screen.findByText("4567")).toBeInTheDocument();
  await user.click(
    screen.getByRole("button", { name: "Cancelar la renovación automática" }),
  );

  await waitFor(() => expect(cancelled).toBe(1));
  expect(
    await screen.findByRole("button", { name: "Vincular mi Nequi" }),
  ).toBeInTheDocument();
});
