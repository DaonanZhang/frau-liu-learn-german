import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { normalizeExamPreparationContent } from "../../api/exam_preparation/contentText.js";
import PresentationNotesContent from "./PresentationNotesContent.jsx";

describe("PresentationNotesContent", () => {
  it("renders one stored break as a blank line after API normalization", () => {
    const text = normalizeExamPreparationContent("Erste Zeile<br>\n\nZweite Zeile");
    const { container } = render(
      <PresentationNotesContent text={text} questions={[]} values={{}} onChange={() => {}} />,
    );

    expect(container.querySelectorAll("br")).toHaveLength(2);
    expect(container).toHaveTextContent("Erste ZeileZweite Zeile");
  });
});
