import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { Select } from "./Select.tsx";

const options = [
  { value: "short", label: "Corta" },
  { value: "long", label: "Una opción larga para el selector" },
];

afterEach(() => vi.restoreAllMocks());

describe("Selector nativo", () => {
  it("muestra el valor completo solo cuando no cabe y conserva la selección nativa", async () => {
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(100);
    vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockImplementation(
      function (this: HTMLElement) {
        return this.textContent?.includes("opción larga") ? 180 : 40;
      },
    );
    const user = userEvent.setup();
    const { container } = render(
      <form>
        <Select
          label="Tipo"
          name="tipo"
          options={options}
          defaultValue="short"
        />
        <button type="reset">Restablecer</button>
      </form>,
    );
    const select = screen.getByRole("combobox", { name: "Tipo" });
    expect(container.querySelector("p[aria-hidden=true]")).toBeNull();

    await user.selectOptions(select, "long");
    expect(select).toHaveValue("long");
    expect(container.querySelector("p[aria-hidden=true]")).toHaveTextContent(
      "Una opción larga para el selector",
    );
    expect(select).toHaveFocus();

    await user.click(screen.getByRole("button", { name: "Restablecer" }));
    await waitFor(() =>
      expect(container.querySelector("p[aria-hidden=true]")).toBeNull(),
    );
    expect(select).toHaveValue("short");
  });

  it("actualiza el valor controlado y oculta el texto adicional al ampliar el espacio", () => {
    let width = 100;
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockImplementation(
      () => width,
    );
    vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(180);
    const { container, rerender } = render(
      <Select
        label="Tipo"
        options={options}
        value="short"
        onChange={() => {}}
      />,
    );
    rerender(
      <Select
        label="Tipo"
        options={options}
        value="long"
        onChange={() => {}}
      />,
    );
    expect(container.querySelector("p[aria-hidden=true]")).toHaveTextContent(
      "Una opción larga para el selector",
    );

    width = 300;
    fireEvent(window, new Event("resize"));
    expect(container.querySelector("p[aria-hidden=true]")).toBeNull();
    expect(screen.getByRole("combobox", { name: "Tipo" })).toHaveValue("long");
  });
});
