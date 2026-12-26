/**
 * The pages under /guides. Text may use `code` and [links](/path).
 *
 * guides.test.ts checks every flag verdict against the JVM data, and
 * jvm.smoke.test.ts starts a real JVM with every example.
 */
import type { Verdict } from "./import";
import { DEFAULT_STATE, type JvmState } from "./jvm";

/** One row of a flag table: the old flag, how the JDK treats it, what to do. */
export type FlagRow = [flag: string, verdict: Verdict, advice: string];

export type Block =
  | string
  | { list: string[] }
  | { table: { head: string[]; rows: string[][] } }
  | { flags: { JDKVersion: string; rows: FlagRow[] } }
  | { example: { label: string; state: JvmState; format?: string } };

export interface Guide {
  slug: string;
  title: string;
  description: string;
  sections: { heading?: string; blocks: Block[] }[];
}

const example = (label: string, state: JvmState, format?: string): Block => ({
  example: { label, state: { ...DEFAULT_STATE, ...state }, format },
});

const JDK21 = "21 (LTS)";
const JDK25 = "25 (LTS)";
const onOutOfMemory = { heapDumpOnOOMemory: true, exitOnOOMemory: true };

export const GUIDES: Guide[] = [
  {
    slug: "jdk-21-jvm-flags",
    title: "JVM flags for JDK 21",
    description:
      "Which JVM flags to set on JDK 21, which defaults to leave alone, and which old flags stop it from starting.",
    sections: [
      {
        blocks: [
          "Most applications on JDK 21 need very few flags: a maximum heap, a plan for running out of memory, and a GC log. The defaults cover the rest until you have measured a problem.",
          example("A sensible start for a service with 4 GB of heap", {
            JDKVersion: JDK21,
            maxHeapSize: "4",
            heapSizeSelect: "g",
            verboseGC: true,
            ...onOutOfMemory,
          }),
        ],
      },
      {
        heading: "What you get without any flags",
        blocks: [
          {
            table: {
              head: ["Setting", "Default on JDK 21"],
              rows: [
                [
                  "Garbage collector",
                  "G1, or Serial on machines with one CPU or less than about 1.8 GB of memory",
                ],
                ["Maximum heap", "A quarter of the memory (`MaxRAMPercentage` is 25)"],
                ["G1 pause target", "200 ms (`MaxGCPauseMillis`)"],
                ["Metaspace", "No limit"],
              ],
            },
          },
          "The maximum heap is the one to change first. A quarter of the memory is cautious on a machine or container that runs a single application.",
        ],
      },
      {
        heading: "New in JDK 21",
        blocks: [
          "**Generational ZGC.** ZGC can now collect young objects separately, which lowers its CPU cost. On JDK 21 you have to ask for it with a second flag. If you are not sure you need ZGC, read [G1 or ZGC](/guides/g1-vs-zgc).",
          example("Generational ZGC on JDK 21", {
            JDKVersion: JDK21,
            garbageCollector: "zgc",
            zgcGenerational: true,
            maxHeapSize: "8",
            heapSizeSelect: "g",
          }),
          "**A warning about agents.** JDK 21 prints a warning when a tool loads an agent into a running JVM, as some profilers and mocking libraries do. If you expect that, `-XX:+EnableDynamicAgentLoading` allows it without the warning.",
        ],
      },
      {
        heading: "Flags to remove",
        blocks: [
          "These still appear in many start scripts. JDK 21 refuses to start with the first four.",
          {
            flags: {
              JDKVersion: JDK21,
              rows: [
                ["-XX:+UseConcMarkSweepGC", "fatal", "CMS was removed. Use G1, the default."],
                ["-XX:+UseBiasedLocking", "fatal", "Removed. Nothing replaces it."],
                ["-XX:+AggressiveOpts", "fatal", "Removed. Nothing replaces it."],
                ["-XX:+PrintGCDateStamps", "fatal", "Use `-Xlog:gc*::time`."],
                ["-XX:+PrintGCDetails", "deprecated", "Use `-Xlog:gc*`."],
                ["-XX:MaxRAMFraction=2", "deprecated", "Use `-XX:MaxRAMPercentage=50`."],
              ],
            },
          },
          "Coming from JDK 8? The [upgrade guide](/guides/upgrade-jdk-8-to-21) has the longer list.",
        ],
      },
    ],
  },
  {
    slug: "jdk-25-jvm-flags",
    title: "JVM flags for JDK 25",
    description:
      "New JVM flags in JDK 25, including compact object headers and the AOT cache, and what changed since JDK 21.",
    sections: [
      {
        blocks: [
          "Flags that work on JDK 21 mostly work on JDK 25. The changes worth knowing are smaller objects, faster startup, and a few old flags that now stop the JVM.",
          example("A sensible start for a service with 4 GB of heap", {
            JDKVersion: JDK25,
            maxHeapSize: "4",
            heapSizeSelect: "g",
            compactObjectHeaders: true,
            verboseGC: true,
            ...onOutOfMemory,
          }),
        ],
      },
      {
        heading: "Compact object headers",
        blocks: [
          "Every Java object carries a header. `-XX:+UseCompactObjectHeaders` shrinks it from 12 bytes to 8 on 64-bit JVMs, which adds up in applications with many small objects. It is a supported option in JDK 25, but off by default.",
          "It is a low-effort thing to try: turn it on, run your normal load, and compare the heap used after a collection in the GC log.",
        ],
      },
      {
        heading: "Faster startup with an AOT cache",
        blocks: [
          "JDK 25 can record a training run and reuse the work at the next start. It takes two commands:",
          {
            list: [
              "Train: `java -XX:AOTCacheOutput=app.aot -jar app.jar`, use the application, then stop it. The cache is written on exit.",
              "Run: `java -XX:AOTCache=app.aot -jar app.jar`.",
            ],
          },
          "Build the cache again whenever the application or the JDK changes.",
        ],
      },
      {
        heading: "Garbage collectors",
        blocks: [
          {
            list: [
              "**ZGC is always generational.** `-XX:+UseZGC` is enough. `-XX:+ZGenerational` is ignored with a warning, so remove it.",
              "**Generational Shenandoah is supported.** It no longer needs the experimental unlock flag. Oracle's own builds do not include Shenandoah.",
              "**G1 is still the default** for most machines.",
            ],
          },
          example("Generational Shenandoah on JDK 25", {
            JDKVersion: JDK25,
            garbageCollector: "shenandoah",
            shenandoahGCMode: "generational",
          }),
        ],
      },
      {
        heading: "Flags to remove since JDK 21",
        blocks: [
          {
            flags: {
              JDKVersion: JDK25,
              rows: [
                ["-XX:MaxRAMFraction=2", "fatal", "Use `-XX:MaxRAMPercentage=50`."],
                ["-XX:InitialRAMFraction=4", "fatal", "Use `-XX:InitialRAMPercentage=25`."],
                [
                  "-Djava.security.manager=allow",
                  "fatal",
                  "The Security Manager was switched off for good in JDK 24.",
                ],
                ["-XX:+ZGenerational", "ignored", "Remove it. ZGC is always generational."],
                [
                  "-XX:-UseCompressedClassPointers",
                  "deprecated",
                  "Remove it. The compressed form is becoming the only one.",
                ],
              ],
            },
          },
        ],
      },
    ],
  },
  {
    slug: "upgrade-jdk-8-to-21",
    title: "Upgrading from JDK 8 to 21: which JVM flags break",
    description:
      "The JDK 8 flags that stop JDK 21 from starting, what to use instead, and how to test your own command line.",
    sections: [
      {
        blocks: [
          "One old flag is enough to stop JDK 21 from starting: it prints `Unrecognized VM option` and exits. The usual causes are CMS settings, GC logging flags and PermGen sizes.",
          "To check your own flags, paste them into [the configurator](/) under “Import and check existing flags”. You can also ask the JVM itself, which stops at the first flag it does not know: `java <your flags> -version`.",
        ],
      },
      {
        heading: "Garbage collection",
        blocks: [
          "The CMS collector is gone, and every flag that tuned it went too. Start with G1 and no tuning at all: settings chosen for CMS do not carry over.",
          {
            flags: {
              JDKVersion: JDK21,
              rows: [
                ["-XX:+UseConcMarkSweepGC", "fatal", "Remove it. G1 is the default."],
                ["-XX:+UseParNewGC", "fatal", "Remove it."],
                ["-XX:CMSInitiatingOccupancyFraction=70", "fatal", "Remove it."],
                ["-XX:+UseCMSInitiatingOccupancyOnly", "fatal", "Remove it."],
                ["-XX:+UseParallelOldGC", "fatal", "Use `-XX:+UseParallelGC` on its own."],
              ],
            },
          },
          "If you did not choose a collector on JDK 8, you were probably using Parallel. JDK 21 will use G1, which pauses for less time but gives up some throughput. For batch jobs, consider setting `-XX:+UseParallelGC`.",
        ],
      },
      {
        heading: "GC logging",
        blocks: [
          "JDK 9 replaced the GC logging flags with a single option, `-Xlog`.",
          {
            flags: {
              JDKVersion: JDK21,
              rows: [
                ["-XX:+PrintGCDateStamps", "fatal", "Use the `time` decorator: `-Xlog:gc*::time`."],
                ["-XX:+PrintGCTimeStamps", "fatal", "Remove it. Uptime is shown by default."],
                ["-XX:+PrintGCApplicationStoppedTime", "fatal", "Use `-Xlog:safepoint`."],
                ["-XX:+PrintTenuringDistribution", "fatal", "Use `-Xlog:gc+age=trace`."],
                [
                  "-XX:+UseGCLogFileRotation",
                  "fatal",
                  "Set `filecount` and `filesize` in `-Xlog`.",
                ],
                ["-XX:+PrintGCDetails", "deprecated", "Use `-Xlog:gc*`."],
                ["-Xloggc:gc.log", "deprecated", "Use `-Xlog:gc:file=gc.log`."],
              ],
            },
          },
          example("Rotating GC logs on JDK 21", {
            JDKVersion: JDK21,
            enableGCLogRotation: true,
            gcLogFile: "gc.log",
            gcLogCount: "5",
            gcLogSize: "20M",
          }),
          "If you log to a folder, create it first. JDK 8 only warned about a missing log folder. JDK 9 and later refuse to start.",
        ],
      },
      {
        heading: "Memory and everything else",
        blocks: [
          {
            flags: {
              JDKVersion: JDK21,
              rows: [
                ["-XX:MaxPermSize=256m", "fatal", "PermGen is gone. Remove it."],
                ["-XX:+UseCGroupMemoryLimitForHeap", "fatal", "Remove it. This is automatic now."],
                ["-XX:MaxRAMFraction=2", "deprecated", "Use `-XX:MaxRAMPercentage=50`."],
                ["-XX:+AggressiveOpts", "fatal", "Remove it."],
                ["-XX:+UseBiasedLocking", "fatal", "Remove it."],
                [
                  "--illegal-access=permit",
                  "ignored",
                  "Use `--add-opens` for each package that needs it.",
                ],
              ],
            },
          },
        ],
      },
      {
        heading: "A safe order of work",
        blocks: [
          {
            list: [
              "Remove or replace every flag that stops the JVM.",
              "Drop old GC tuning. Keep only the heap size.",
              "Turn on GC logging, so you can compare before and after.",
              "Run your normal load, then tune only what the log shows to be a problem.",
            ],
          },
          "Avoid `-XX:+IgnoreUnrecognizedVMOptions` as a permanent fix. It gets the JVM started, but it also hides typing mistakes in flags you do need.",
        ],
      },
    ],
  },
  {
    slug: "g1-vs-zgc",
    title: "G1 or ZGC: which garbage collector to choose",
    description:
      "When to stay with G1, when ZGC is worth it, and which flags each one needs on JDK 17, 21 and 25.",
    sections: [
      {
        blocks: [
          "Stay with G1 unless garbage collection pauses are a problem you have measured. If they are, and you can spare some memory and CPU, try ZGC on JDK 21 or later.",
          {
            table: {
              head: ["", "G1", "ZGC"],
              rows: [
                ["Pauses", "Aims for 200 ms by default", "Designed to stay under a millisecond"],
                ["As the heap grows", "Pauses can get longer", "Pauses stay about the same"],
                ["CPU cost", "Lower", "Higher: most work runs beside your application"],
                ["Memory", "Compact below about 32 GB", "Needs more, and room to spare"],
                ["Tuning", "Pause target", "Maximum heap, and little else"],
              ],
            },
          },
        ],
      },
      {
        heading: "Choose G1 when",
        blocks: [
          {
            list: [
              "Pauses of tens or even hundreds of milliseconds do not hurt your users.",
              "The heap is small, or memory is tight. G1 can use compressed object pointers below about 32 GB, and ZGC cannot at any size.",
              "The CPU is already busy.",
            ],
          },
          example("G1 with a tighter pause target", {
            JDKVersion: JDK21,
            garbageCollector: "g1",
            g1gcMaxGCPauseTime: "100",
            maxHeapSize: "4",
            heapSizeSelect: "g",
            verboseGC: true,
          }),
          "The pause target is a goal, not a limit. Setting it very low makes G1 collect more often and do less useful work each time.",
        ],
      },
      {
        heading: "Choose ZGC when",
        blocks: [
          {
            list: [
              "Your slowest requests line up with pauses in the GC log.",
              "The heap is large, and G1 pauses grow with it.",
              "You can give it more memory. ZGC collects while your application keeps allocating. If memory runs out first, threads have to wait, and the log shows an “Allocation Stall”.",
            ],
          },
          example("ZGC on JDK 21", {
            JDKVersion: JDK21,
            garbageCollector: "zgc",
            zgcGenerational: true,
            maxHeapSize: "8",
            heapSizeSelect: "g",
            verboseGC: true,
          }),
        ],
      },
      {
        heading: "ZGC by JDK version",
        blocks: [
          {
            table: {
              head: ["JDK", "What to know"],
              rows: [
                ["8", "Not available."],
                ["11", "Experimental. It needs an unlock flag, so prefer G1."],
                ["17", "Supported, but not generational, so it uses more CPU."],
                ["21, 22", "Add `-XX:+ZGenerational` for the generational mode."],
                ["23", "Generational by default."],
                ["24 and later", "Always generational. Remove `-XX:+ZGenerational`."],
              ],
            },
          },
        ],
      },
      {
        heading: "Decide by measuring",
        blocks: [
          "Run the same load with each collector and `-Xlog:gc` turned on. Compare your slowest requests, not the average, along with CPU use and total memory. If your slowest requests barely change, pauses were not the cause, and G1 is the simpler choice.",
        ],
      },
    ],
  },
  {
    slug: "jvm-memory-in-containers",
    title: "JVM memory settings for containers",
    description:
      "How to size the Java heap in Docker and Kubernetes, why containers get killed, and which flags to set.",
    sections: [
      {
        blocks: [
          "The JVM reads the container's memory limit, but by default uses only a quarter of it for the heap. In a container that runs one application, raise that with `MaxRAMPercentage`. 75% is a common starting point.",
          example(
            "For a Dockerfile, on JDK 21",
            { JDKVersion: JDK21, maxRAMPercentage: "75", verboseGC: true, ...onOutOfMemory },
            "docker",
          ),
        ],
      },
      {
        heading: "Why not 100%?",
        blocks: [
          "The heap is only part of what the JVM uses. The rest has to fit under the same limit:",
          {
            list: [
              "Metaspace, for loaded classes",
              "Thread stacks",
              "Compiled code",
              "Direct buffers, used by many network libraries",
              "The garbage collector's own data",
            ],
          },
          "These do not shrink with the container. At a 512 MB limit, 75% leaves 128 MB for all of it, which is often too little. Small containers may need 50% or 60%.",
        ],
      },
      {
        heading: "Two ways to run out of memory",
        blocks: [
          {
            table: {
              head: ["What you see", "What happened", "What to do"],
              rows: [
                [
                  "`OutOfMemoryError: Java heap space`",
                  "The heap is full",
                  "Look for a leak in the heap dump, or raise the heap",
                ],
                [
                  "`OOMKilled`, exit code 137",
                  "The whole process went over the container's limit",
                  "Lower the heap percentage, or raise the limit",
                ],
              ],
            },
          },
          "To see where memory outside the heap goes, start with `-XX:NativeMemoryTracking=summary` and run `jcmd <pid> VM.native_memory`. It adds some overhead, so turn it off afterwards.",
        ],
      },
      {
        heading: "Percentage or a fixed size?",
        blocks: [
          "Use a percentage when the same image runs with different limits. Use `-Xmx` when you want the heap to stay the same whatever the limit. Do not set both: with `-Xmx` present, the percentage is ignored.",
          "Despite its name, `MinRAMPercentage` does not set a minimum heap. It sets the maximum heap on machines with very little memory, around 250 MB or less.",
        ],
      },
      {
        heading: "CPU limits matter too",
        blocks: [
          "The JVM sizes its thread pools from the CPU limit. On JDK 21 and 25, a container with a limit of one CPU also gets the Serial collector instead of G1. Choose a collector explicitly if you want the same one everywhere, and use `-XX:ActiveProcessorCount` if the JVM sees the wrong number of CPUs.",
        ],
      },
      {
        heading: "Check your JDK version",
        blocks: [
          "Older versions can miss the limit and size the heap from the whole machine. Container support arrived in JDK 10 and 8u191. Newer systems use cgroup v2, which needs JDK 15 or later, 11.0.16 or 8u372.",
          "To see what the JVM decided, run this inside the container and look for `MaxHeapSize`: `java -XX:+PrintFlagsFinal -version`.",
        ],
      },
    ],
  },
];

export function findGuide(slug: string): Guide | undefined {
  return GUIDES.find((g) => g.slug === slug);
}
