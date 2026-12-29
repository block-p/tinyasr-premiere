import { adapter } from "../../packages/protocol/queue";
import { rate } from "../../packages/protocol";
const w = window as any,
  load = w.cep_node?.require || w.require,
  os = load("os"),
  path = load("path"),
  root = path.join(os.homedir(), "TinyASR");
async function launch() {
  const mac = os.platform() === "darwin";
  const child = load("child_process").spawn(
    mac ? "/usr/bin/open" : path.join(root, "bin", "tinyasr-premiere.exe"),
    mac ? ["/Applications/TinyASR.app"] : [],
    { detached: true, stdio: "ignore", windowsHide: true },
  );
  await new Promise((r, j) => {
    child.once("error", j);
    child.once("spawn", r);
  });
  child.unref();
}
w.tinyHost = adapter(
  load("fs").promises,
  root,
  launch,
  (method, p) =>
    new Promise((resolve, reject) => {
      w.__adobe_cep__.evalScript(
        "tinyHostCall(" + JSON.stringify(JSON.stringify({ method, p })) + ")",
        (raw: string) => {
          try {
            const { data, error } = JSON.parse(raw);
            if (error) throw Error(error);
            if (method === "sequence")
              Object.assign(data.video, rate(data.ticks));
            resolve(data);
          } catch (e) {
            reject(e);
          }
        },
      );
    }),
);
