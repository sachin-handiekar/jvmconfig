import { describe, expect, it } from "vitest";
import { OUTPUT_FORMATS, renderFormat } from "./formats";

const flags = "-Xmx4g -Xlog:gc*";
const render = (id: string, input = flags) =>
  renderFormat(
    OUTPUT_FORMATS.find((f) => f.id === id)!,
    input,
  );

describe("output formats", () => {
  it("quotes only for the command line", () => {
    expect(render("shell")).toBe("-Xmx4g '-Xlog:gc*'");
    expect(render("plain")).toBe(flags);
  });

  it("wraps the flags in JAVA_TOOL_OPTIONS for shells, Docker and Kubernetes", () => {
    expect(render("env")).toBe('export JAVA_TOOL_OPTIONS="-Xmx4g -Xlog:gc*"');
    expect(render("docker")).toBe('ENV JAVA_TOOL_OPTIONS="-Xmx4g -Xlog:gc*"');
    expect(render("kubernetes")).toBe(
      'env:\n  - name: JAVA_TOOL_OPTIONS\n    value: "-Xmx4g -Xlog:gc*"',
    );
  });

  it("puts one argument per line in an argument file", () => {
    expect(render("argfile")).toBe("-Xmx4g\n-Xlog:gc*");
  });

  it("stays empty when there are no flags", () => {
    for (const format of OUTPUT_FORMATS) expect(renderFormat(format, "")).toBe("");
  });
});
