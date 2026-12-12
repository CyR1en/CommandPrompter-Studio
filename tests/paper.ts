import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";

// Keep these pins in sync with CommandPrompter's paperSmoke task.
const builds = new Map([
  ["26.1.2", { build: 74, sha256: "1d70b1dab9cf4a6de615209a536f3a45a2186240253c428213ce2188ab95e5f7" }],
  ["26.2", { build: 92, sha256: "059d00bbce0fa1707739618b3276f5c80b9655dc0f964306fa799a9c7cb01cc2" }],
  ["26.3", { build: 134, sha256: "16c5494aed1015de4e7c6e5aefece74e0b398f733bd3fcd8975c820598c19bca" }],
]);

// Optional integration fixture. It accepts only a pinned Paper build and a pre-built plugin.
// The test never binds a public game port, touches an existing world or prints an invitation.
export async function bootPaper(origin: string) {
  if (process.env.PAPER_SMOKE_EULA !== "true" || !process.env.STUDIO_PLUGIN_JAR)
    throw new Error("See GUIDE.md for the opt-in Paper integration test.");
  const cache = resolve(
    process.env.GRADLE_USER_HOME || join(homedir(), ".gradle"),
    "caches/commandprompter/paper-smoke",
  );
  const version = process.env.STUDIO_PAPER_VERSION ?? "26.2";
  const pin = builds.get(version);
  if (!pin) throw new Error("Choose a pinned Paper version from " + [...builds.keys()].join(", "));
  const server = join(cache, "paper-" + version + "-" + pin.build + ".jar");
  if (createHash("sha256").update(readFileSync(server)).digest("hex") !== pin.sha256)
    throw new Error("Check the Paper " + version + " build " + pin.build + " cache.");
  const plugin = readFileSync(resolve(process.env.STUDIO_PLUGIN_JAR));
  const root = mkdtempSync(join(tmpdir(), "studio-paper-"));
  const folder = join(root, "plugins/CommandPrompterPaper");
  mkdirSync(join(root, "plugins/bStats"), { recursive: true });
  writeFileSync(join(root, "plugins/bStats/config.yml"), "enabled: false\n");
  writeFileSync(join(root, "eula.txt"), "eula=true\n");
  writeFileSync(
    join(root, "server.properties"),
    [
      "server-ip=127.0.0.1",
      "server-port=0",
      "enable-query=false",
      "enable-rcon=false",
      "management-server-enabled=false",
      "enable-status=false",
      "white-list=true",
      "online-mode=true",
      "max-players=1",
      "generate-structures=false",
      "view-distance=2",
      "simulation-distance=2",
    ].join("\n"),
  );
  writeFileSync(join(root, "plugins/CommandPrompterPaper.jar"), plugin);
  const proc = spawn(
    "java",
    [
      "-Xms256M",
      "-Xmx1024M",
      "-XX:ActiveProcessorCount=2",
      "-Dterminal.jline=false",
      "-Dterminal.ansi=false",
      "-DbundlerRepoDir=" + server.slice(0, -4),
      "-Dcommandprompter.studio.origin=" + origin,
      "-jar",
      server,
      "--nogui",
    ],
    { cwd: root, stdio: "pipe" },
  );
  let output = "";
  const record = (chunk: Buffer) => {
    output += chunk.toString();
  };
  proc.stdout.on("data", record);
  proc.stderr.on("data", record);
  const exit = new Promise<void>((done) => proc.on("close", () => done()));
  async function wait(pattern: RegExp, ms = 20_000) {
    const deadline = Date.now() + ms;
    while (Date.now() < deadline) {
      const result = pattern.exec(output);
      if (result) {
        output = output.slice(result.index + result[0].length);
        return result;
      }
      if (proc.exitCode !== null) break;
      await delay(75);
    }
    const safe = output
      .slice(-1200)
      .replace(/#live=\S+/g, "#live=…")
      .replace(/(approve|apply) \w+/g, "$1 …");
    throw new Error("No Paper reply for " + pattern + "\n" + safe);
  }
  function command(cmd: string) {
    if (proc.exitCode === null && proc.stdin.writable) proc.stdin.write(cmd + "\n");
  }
  async function stop() {
    command("stop");
    const timeout = setTimeout(() => proc.kill("SIGKILL"), 60_000);
    await exit;
    clearTimeout(timeout);
    rmSync(root, { recursive: true, force: true });
    if (proc.exitCode !== 0) throw new Error("Paper did not stop cleanly.");
  }
  try {
    await wait(/Starting Minecraft server on 127\.0\.0\.1:\d+/, 240_000);
    await wait(/CommandPrompterPaper v[\w.-]+ enabled\./, 90_000);
    await wait(/Done \([\d.]+s\)/, 90_000);
  } catch (error) {
    await stop();
    throw error;
  }
  return {
    folder,
    command,
    wait,
    stop,
    async invite() {
      command("cmdp studio");
      return (await wait(/(https?:\/\/[^\s]+\/#live=[\w-]{32})/))[1];
    },
  };
}
