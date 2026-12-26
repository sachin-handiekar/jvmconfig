import { describe, expect, it } from "vitest";
import hotspotFlags from "@/data/hotspot-flags.json";
import { extractJvmArgs, importFlags, type FlagTable } from "./import";
import { buildFlags, data, parseBaseVersion } from "./jvm";

const table = hotspotFlags as FlagTable;
const load = (text: string, JDKVersion = "21 (LTS)", JVMVendor?: string) =>
  importFlags(text, { JDKVersion, JVMVendor }, table);
const rebuilt = (text: string, JDKVersion?: string) => buildFlags(load(text, JDKVersion).state);
const verdict = (arg: string, JDKVersion?: string) => load(arg, JDKVersion).args[0].verdict;

it("the flag table covers every JDK the app offers", () => {
  expect(table.versions).toEqual(data.JDKVersion.children.map((c) => parseBaseVersion(c.value)));
});

describe("extractJvmArgs", () => {
  const expected = ["-Xmx4g", "-XX:+UseG1GC"];
  it.each([
    ["java command", "/usr/bin/java -Xmx4g -XX:+UseG1GC -jar app.jar -Xignored"],
    ["main class", "java -cp lib/a.jar -Xmx4g -XX:+UseG1GC com.example.Main -Dapp=1"],
    ["continued lines", "java -Xmx4g \\\n  -XX:+UseG1GC \\\n  -jar app.jar"],
    ["shell variable", 'export JAVA_OPTS="-Xmx4g -XX:+UseG1GC"'],
    ["Dockerfile ENV", 'ENV JAVA_TOOL_OPTIONS="-Xmx4g -XX:+UseG1GC"'],
    ["exec form", 'ENTRYPOINT ["java", "-Xmx4g", "-XX:+UseG1GC", "-jar", "app.jar"]'],
    ["Kubernetes env", 'env:\n  - name: JAVA_TOOL_OPTIONS\n    value: "-Xmx4g -XX:+UseG1GC"'],
    ["Kubernetes args", 'command: ["java"]\nargs: ["-Xmx4g", "-XX:+UseG1GC", "-jar", "a.jar"]'],
    ["YAML list", "command:\n  - java\n  - -Xmx4g\n  - -XX:+UseG1GC\n  - -jar\n  - a.jar"],
    ["argument file", "# heap\n-Xmx4g\n-XX:+UseG1GC\n"],
  ])("reads a %s", (_, text) => {
    expect(extractJvmArgs(text)).toEqual(expected);
  });

  it("keeps quoted values with spaces whole", () => {
    expect(extractJvmArgs('java -XX:OnOutOfMemoryError="kill -9 %p" -Xmx1g')).toEqual([
      "-XX:OnOutOfMemoryError=kill -9 %p",
      "-Xmx1g",
    ]);
  });

  it("joins module options with their separate value", () => {
    expect(extractJvmArgs("java --add-opens java.base/java.lang=ALL-UNNAMED -Xmx1g")).toEqual([
      "--add-opens=java.base/java.lang=ALL-UNNAMED",
      "-Xmx1g",
    ]);
  });
});

describe("importFlags — verdicts", () => {
  it("follows a flag across JDKs", () => {
    expect(verdict("-XX:+UseConcMarkSweepGC", "8")).toBe("ok");
    expect(verdict("-XX:+UseConcMarkSweepGC", "11 (LTS)")).toBe("deprecated");
    expect(verdict("-XX:+UseConcMarkSweepGC", "17 (LTS)")).toBe("fatal");
    expect(verdict("-XX:+ZGenerational", "24")).toBe("ignored");
    expect(verdict("-XX:+PrintGCDetails", "8")).toBe("ok");
    expect(verdict("-XX:+PrintGCDetails", "27")).toBe("deprecated");
    expect(verdict("-XX:MaxPermSize=256m", "8")).toBe("ignored");
    expect(verdict("-XX:MaxPermSize=256m", "17 (LTS)")).toBe("fatal");
  });

  it("requires unlock flags to come first", () => {
    expect(verdict("-XX:hashCode=5")).toBe("fatal");
    const unlocked = load("-XX:+UnlockExperimentalVMOptions -XX:hashCode=5").args;
    expect(unlocked.map((a) => a.verdict)).toEqual(["ok", "ok"]);
    expect(load("-XX:hashCode=5 -XX:+UnlockExperimentalVMOptions").args[0].verdict).toBe("fatal");
  });

  it("flags misspelled options, including names of object built-ins", () => {
    expect(verdict("-XX:+UseG1CG")).toBe("fatal");
    expect(verdict("-XX:+constructor")).toBe("fatal");
  });

  it("honours IgnoreUnrecognizedVMOptions", () => {
    const { args } = load("-XX:+IgnoreUnrecognizedVMOptions -XX:+UseParNewGC");
    expect(args[1].verdict).toBe("ignored");
  });

  it("knows Oracle JDK has no Shenandoah", () => {
    const result = load("-XX:+UseShenandoahGC", "21 (LTS)", "Oracle JDK");
    expect(result.args[0]).toMatchObject({ verdict: "fatal", inForm: false });
    expect(result.state.garbageCollector).toBe("default");
  });
});

describe("importFlags — form state", () => {
  it("upgrades a JDK 8 command line", () => {
    const old =
      "java -Xms512m -Xmx4g -XX:MaxPermSize=256m -XX:+UseConcMarkSweepGC -XX:+PrintGCDetails -verbose:class -jar app.jar";
    expect(rebuilt(old, "21 (LTS)")).toBe("-Xms512m -Xmx4096m -Xlog:gc* -Xlog:class+load=info");
    expect(rebuilt(old, "8")).toContain("-XX:+UseConcMarkSweepGC");
  });

  it("round-trips what the app generates", () => {
    const flags =
      "-XX:+UnlockExperimentalVMOptions -Xmx2g -XX:MaxRAMPercentage=75.0 -XX:+UseShenandoahGC -XX:ShenandoahGCMode=generational -Xlog:gc* -XX:+UseStringDeduplication -XX:hashCode=3";
    expect(rebuilt(flags, "24")).toBe(flags);
  });

  it("uses the last value of a repeated option and reads long heap spellings", () => {
    expect(load("-Xmx1g -Xmx2g").state.maxHeapSize).toBe("2");
    expect(load("-XX:MaxHeapSize=3g").state).toMatchObject({
      maxHeapSize: "3",
      heapSizeSelect: "g",
    });
  });

  it("reads editable values and rewrites them for the new JDK", () => {
    const old =
      "-Xloggc:/logs/gc.log -XX:+UseGCLogFileRotation -XX:NumberOfGCLogFiles=10 -XX:GCLogFileSize=20M -XX:+HeapDumpOnOutOfMemoryError -XX:HeapDumpPath=/dumps -XX:NativeMemoryTracking=detail";
    expect(load(old).args.every((a) => a.inForm)).toBe(true);
    expect(rebuilt(old)).toBe(
      "-Xlog:gc*:file=/logs/gc.log::filecount=10,filesize=20M -XX:+HeapDumpOnOutOfMemoryError -XX:HeapDumpPath=/dumps -XX:NativeMemoryTracking=detail",
    );
    expect(rebuilt(old, "8")).toBe(old);
  });

  it("does not load a value the form would reject", () => {
    const { args, state } = load("-XX:ErrorFile=C:\\logs\\err.log");
    expect(args[0].inForm).toBe(false);
    expect(buildFlags(state)).toBe("");
  });

  it("leaves out what the form cannot represent", () => {
    const { args, state } = load("-Xmx1000 -XX:NativeMemoryTracking=off -Xss1m");
    expect(args.every((a) => !a.inForm)).toBe(true);
    expect(buildFlags(state)).toBe("");
  });
});
