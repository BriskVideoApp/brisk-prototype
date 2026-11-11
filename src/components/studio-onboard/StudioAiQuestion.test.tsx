import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { StudioAiQuestion } from "@/components/studio-onboard/StudioAiQuestion";

afterEach(cleanup);

describe("StudioAiQuestion actions", () => {
  it("uses the shared Back and Continue actions instead of the composer submit icon", () => {
    const onAnalyse = vi.fn();
    const onBack = vi.fn();

    render(
      <StudioAiQuestion
        onAnalyse={onAnalyse}
        onBack={onBack}
        onDraftChange={vi.fn()}
      />,
    );

    expect(screen.queryByRole("button", { name: "Analyse Studio details" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Continue" })).toBeDisabled();

    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(onBack).toHaveBeenCalledTimes(1);

    fireEvent.change(screen.getByLabelText("Website"), {
      target: { value: "synthetic.example.test" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));

    expect(onAnalyse).toHaveBeenCalledWith(expect.objectContaining({
      studioName: "", studioDescription: "",
      sources: [{ id: "studio-website", type: "website", label: "https://synthetic.example.test/" }],
    }));
  });

  it("requires a name and description in the manual no-website path", () => {
    const onAnalyse = vi.fn();
    render(<StudioAiQuestion manual onAnalyse={onAnalyse} onBack={vi.fn()} onDraftChange={vi.fn()} />);
    expect(screen.queryByLabelText("Website")).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Studio name"), { target: { value: "Synthetic Studio" } });
    expect(screen.getByRole("button", { name: "Continue" })).toBeDisabled();
    fireEvent.change(screen.getByLabelText("About Studio"), { target: { value: "Synthetic internal videos." } });
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(onAnalyse).toHaveBeenCalledWith({ studioName: "Synthetic Studio", studioDescription: "Synthetic internal videos.", sources: [] });
  });
});
