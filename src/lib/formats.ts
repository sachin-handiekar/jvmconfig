/** Ways to present the generated flags so they can be pasted without editing. */
import { shellQuote } from "./jvm";

export interface OutputFormat {
  id: string;
  label: string;
  /** One line on where the output goes. */
  hint: string;
  filename: string;
  /** First JDK that supports this way of passing flags. */
  minVersion?: number;
  /** `flags` is the space-separated output of buildFlags(); arguments never contain spaces. */
  render: (flags: string) => string;
}

export const OUTPUT_FORMATS: OutputFormat[] = [
  {
    id: "shell",
    label: "Command line",
    hint: "Paste after java in a terminal or script. Special characters are quoted.",
    filename: "jvm-config.txt",
    render: shellQuote,
  },
  {
    id: "plain",
    label: "Plain flags (JAVA_OPTS)",
    hint: "Unquoted, for the value of a variable such as JAVA_OPTS or an IDE field.",
    filename: "jvm-config.txt",
    render: (flags) => flags,
  },
  {
    id: "env",
    label: "JAVA_TOOL_OPTIONS",
    hint: "Every JVM started from this shell picks these up, including tools such as javac.",
    filename: "jvm-env.sh",
    render: (flags) => `export JAVA_TOOL_OPTIONS="${flags}"`,
  },
  {
    id: "docker",
    label: "Dockerfile",
    hint: "Add to your Dockerfile, before ENTRYPOINT or CMD.",
    filename: "jvm-env.Dockerfile",
    render: (flags) => `ENV JAVA_TOOL_OPTIONS="${flags}"`,
  },
  {
    id: "kubernetes",
    label: "Kubernetes YAML",
    hint: "Add under your container in the pod spec.",
    filename: "jvm-env.yaml",
    render: (flags) => `env:\n  - name: JAVA_TOOL_OPTIONS\n    value: "${flags}"`,
  },
  {
    id: "argfile",
    label: "Argument file (@jvm.args)",
    hint: "Save as jvm.args, then run java @jvm.args -jar app.jar (JDK 9+).",
    filename: "jvm.args",
    minVersion: 9,
    render: (flags) => flags.split(" ").join("\n"),
  },
];

export function renderFormat(format: OutputFormat, flags: string): string {
  return flags && format.render(flags);
}
