import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { CaseTotalsOut } from "../../api/generated";
import { seriousAxeViolations } from "../../test/axe.ts";
import { FirstSteps } from "./FirstSteps.tsx";

const fetchMock = vi.fn<typeof fetch>();

function totals(overrides: Partial<CaseTotalsOut> = {}): CaseTotalsOut {
  return {
    open: 0,
    closed: 0,
    evidences: 0,
    pending_stamps: 0,
    custody_events: 0,
    ...overrides,
  } as CaseTotalsOut;
}

function health(seatsUsed: number) {
  return new Response(
    JSON.stringify({
      storage_used_bytes: 0,
      storage_limit_bytes: 1024,
      plan_name: "Prueba",
      subscription_status: "trial",
      subscription_ends_at: null,
      members: seatsUsed,
      seats_included: 4,
      seats_used: seatsUsed,
      window_days: 7,
      security: {
        logins: 1,
        failed_logins: 0,
        sessions_revoked: 0,
        role_changes: 0,
        invitations: 0,
      },
    }),
    { headers: { "Content-Type": "application/json" } },
  );
}

function show(props: Parameters<typeof FirstSteps>[0]) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <FirstSteps {...props} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("Primeros pasos", () => {
  it("en una cuenta nueva el siguiente paso es abrir el primer caso", async () => {
    const { container } = show({ totals: totals(), canManageTeam: false });

    const panel = screen.getByRole("region", { name: "Primeros pasos" });
    expect(panel).toHaveTextContent("0 de 2 listos.");
    const [primero, segundo] = within(panel).getAllByRole("listitem");
    expect(primero).toHaveAttribute("aria-current", "step");
    expect(
      within(primero!).getByRole("link", { name: "Abrir un caso" }),
    ).toHaveAttribute("href", "/app/casos/nuevo");
    // Solo el paso siguiente lleva acción: el resto se lee, no compite.
    expect(within(segundo!).queryByRole("link")).toBeNull();
    expect(await seriousAxeViolations(container)).toEqual([]);
  });

  it("con un caso abierto lleva a subir la prueba en ese caso", () => {
    show({
      totals: totals({ open: 1 }),
      canManageTeam: false,
      latestCaseId: "caso-1",
    });

    expect(screen.getByText("1 de 2 listos.")).toBeInTheDocument();
    expect(screen.getByText("(hecho)", { exact: false })).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Subir la primera prueba" }),
    ).toHaveAttribute("href", "/app/casos/caso-1");
  });

  it("desaparece cuando todo está hecho", () => {
    const { container } = show({
      totals: totals({ open: 1, evidences: 3 }),
      canManageTeam: false,
    });

    expect(container).toBeEmptyDOMElement();
  });

  it("quien gestiona el equipo tiene además el paso de invitar", async () => {
    fetchMock.mockResolvedValue(health(1));
    show({ totals: totals({ open: 2, evidences: 4 }), canManageTeam: true });

    expect(
      await screen.findByRole("link", { name: "Invitar" }),
    ).toHaveAttribute("href", "/app/miembros");
    expect(screen.getByText("2 de 3 listos.")).toBeInTheDocument();
  });

  it("con alguien más en el equipo ya no se muestra", async () => {
    fetchMock.mockResolvedValue(health(2));
    const { container } = show({
      totals: totals({ open: 2, evidences: 4 }),
      canManageTeam: true,
    });

    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalled());
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(container).toBeEmptyDOMElement();
  });
});
