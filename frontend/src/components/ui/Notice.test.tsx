import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useRef } from "react";
import { describe, expect, it } from "vitest";

import { Notice } from "./Notice.tsx";

function Example() {
  const title = useRef<HTMLHeadingElement>(null);
  return (
    <section>
      <h2 ref={title} tabIndex={-1}>
        Facturación
      </h2>
      <Notice tone="info" dismissId="prueba-aviso" dismissFocusRef={title}>
        <p>Solo la persona responsable puede pagar.</p>
      </Notice>
      <a href="/precios">Consultar precios</a>
    </section>
  );
}

describe("Notice que se puede cerrar", () => {
  it("mueve el foco al título al cerrar con teclado y guarda el cierre", async () => {
    const user = userEvent.setup();
    const first = render(<Example />);

    await user.tab();
    expect(
      screen.getByRole("button", { name: "Cerrar este aviso" }),
    ).toHaveFocus();
    await user.keyboard("{Enter}");

    expect(
      screen.queryByText("Solo la persona responsable puede pagar."),
    ).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Facturación" })).toHaveFocus();
    await user.tab();
    expect(
      screen.getByRole("link", { name: "Consultar precios" }),
    ).toHaveFocus();
    first.unmount();
    render(<Example />);
    expect(
      screen.queryByText("Solo la persona responsable puede pagar."),
    ).not.toBeInTheDocument();
  });

  it("sin dismissId no ofrece cerrar", () => {
    render(
      <Notice tone="error">
        <p>No pudimos guardar.</p>
      </Notice>,
    );
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });
});
