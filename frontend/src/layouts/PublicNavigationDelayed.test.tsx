import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { expect, it, vi } from "vitest";

const delayed = vi.hoisted(() => {
  let resolve!: () => void;
  const ready = new Promise<void>((done) => {
    resolve = done;
  });
  return { ready, resolve };
});

vi.mock("./NavigationPanelContent.tsx", async () => {
  await delayed.ready;
  const React = await import("react");
  return {
    default: function DelayedPanel({
      onFirstLink,
    }: {
      onFirstLink: (link: HTMLAnchorElement | null) => void;
    }) {
      const first = React.useRef<HTMLAnchorElement>(null);
      React.useLayoutEffect(() => onFirstLink(first.current), [onFirstLink]);
      return (
        <div>
          <a href="/prueba" ref={first}>
            Primer enlace
          </a>
        </div>
      );
    },
  };
});

import { PublicNavigation } from "./PublicNavigation.tsx";

it("espera el panel antes de mover el foco al primer enlace", async () => {
  const user = userEvent.setup();
  render(
    <MemoryRouter>
      <PublicNavigation />
    </MemoryRouter>,
  );
  const trigger = screen.getByRole("button", { name: "Producto" });
  trigger.focus();
  await user.keyboard("{ArrowDown}");
  expect(trigger).toHaveFocus();
  expect(trigger).toHaveAttribute("aria-expanded", "true");
  expect(screen.getByRole("status")).toHaveTextContent("Cargando");

  await act(async () => delayed.resolve());
  const link = await screen.findByRole("link", { name: "Primer enlace" });
  await waitFor(() => expect(link).toHaveFocus());
});
