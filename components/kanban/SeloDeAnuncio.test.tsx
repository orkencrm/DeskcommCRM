import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { SeloDeAnuncio } from "./SeloDeAnuncio";

describe("SeloDeAnuncio", () => {
  it("mostra a origem do negócio que veio de anúncio", () => {
    render(<SeloDeAnuncio tags={["vip", "Meta_ads"]} />);
    expect(screen.getByTestId("card-anuncio")).toHaveTextContent("Meta Ads");
  });

  it("sem etiqueta de anúncio, não desenha nada", () => {
    render(<SeloDeAnuncio tags={["vip"]} />);
    expect(screen.queryByTestId("card-anuncio")).toBeNull();
  });
});
