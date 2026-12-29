import type { Invoke } from "./index";
export function adapter(
  fs: any,
  root: string,
  launch: () => Promise<void>,
  host: Invoke,
): Invoke {
  const file = (id: string, ext: string) => root + "/jobs/" + id + "." + ext;
  const read = async (path: string) => {
    try {
      return JSON.parse(String(await fs.readFile(path, { encoding: "utf-8" })));
    } catch {
      return null;
    }
  };
  return async (method, p = {}) => {
    if (method === "launch") {
      await launch();
      for (let i = 0; i < 100; i++) {
        try {
          await fs.stat(root + "/jobs");
          return true;
        } catch {
          await new Promise((r) => setTimeout(r, 100));
        }
      }
      throw Error("Helper not found. Check installation and retry.");
    }
    if (
      ["submit", "cancel", "poll", "audio"].includes(method) &&
      !/^[a-z0-9]{8,64}$/i.test(p.id)
    )
      throw Error("Invalid job ID");
    const path = (ext: string) => file(p.id, ext);
    switch (method) {
      case "submit":
        await fs.writeFile(path("json"), JSON.stringify(p.request));
        await fs.writeFile(path("ready"), "1");
        return true;
      case "cancel":
        await fs.writeFile(path("cancel"), "1");
        return true;
      case "poll": {
        const result = await read(path("result"));
        if (result) {
          await fs.unlink(path("result"));
          return { result };
        }
        return { progress: await read(path("progress")) };
      }
      case "audio":
        return host("audio", { ...p, path: path("wav") });
      default:
        return host(method, p);
    }
  };
}
