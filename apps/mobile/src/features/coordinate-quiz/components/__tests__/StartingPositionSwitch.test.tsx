import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { StartingPositionSwitch } from "../StartingPositionSwitch";

vi.mock(
  "react-native",
  async () =>
    (await import("../../../../test-support/react-native-mock"))
      .reactNativeMock,
);
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock("../../../../theme", () => ({
  useTheme: () => ({ colors: { ring: "ring-colour", muted: "muted-colour" } }),
  fontSize: {},
  spacing: {},
  touchTarget: { minSize: 44 },
}));

afterEach(cleanup);

const LABEL = "coordinateQuiz.session.showStartingPosition";

describe("StartingPositionSwitch", () => {
  it("is one switch named by its label, reporting its state", () => {
    render(<StartingPositionSwitch value={false} onChange={() => {}} />);

    const control = screen.getByRole("switch", { name: LABEL });
    expect(control.getAttribute("aria-checked")).toBe("false");
    expect(control.textContent).toBe(LABEL);
  });

  it("asks for the other state when pressed", () => {
    const onChange = vi.fn();
    render(<StartingPositionSwitch value={false} onChange={onChange} />);

    fireEvent.click(screen.getByRole("switch", { name: LABEL }));

    expect(onChange).toHaveBeenCalledWith(true);
  });

  it("draws the platform switch in the theme's colours", () => {
    render(<StartingPositionSwitch value onChange={() => {}} />);

    const platformSwitch = screen.getByTestId("platform-switch");
    expect(platformSwitch.getAttribute("data-value")).toBe("true");
    expect(platformSwitch.getAttribute("data-track-on")).toBe("ring-colour");
    expect(platformSwitch.getAttribute("data-track-off")).toBe("muted-colour");
  });
});
