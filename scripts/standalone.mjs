import http from "node:http";
import { randomUUID, randomBytes } from "node:crypto";
import { spawn } from "node:child_process";
import { createWriteStream, createReadStream, promises as fs } from "node:fs";
import { pipeline } from "node:stream/promises";
import path from "node:path";
import { adapter } from "../packages/protocol/queue.ts";
const root = path.resolve(process.env.TINYASR_HOME || ".local");
const key = randomBytes(32).toString("hex");
const uploads = new Map(),
  downloads = new Map();
let child;
async function launch() {
  if (child && child.exitCode === null && !child.killed) return;
  child = spawn(path.resolve("target/release/tinyasr-premiere"), [], {
    env: { ...process.env, TINYASR_HOME: root },
    stdio: "inherit",
  });
}
const bridge = adapter(fs, root, launch, async () => {
  throw Error("Unavailable outside Premiere");
});
const assets = {
  "/Vazirmatn-Regular.ttf": ["Vazirmatn-Regular.ttf", "font/ttf"],
  "/Vazirmatn-Bold.ttf": ["Vazirmatn-Bold.ttf", "font/ttf"],
  "/": ["editor.html", "text/html"],
  "/editor.js": ["editor.js", "text/javascript"],
  "/style.css": ["style.css", "text/css"],
};
const server = http.createServer(async (req, res) => {
  try {
    const url = req.url;
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
    res.setHeader(
      "Content-Security-Policy",
      "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; media-src blob:; frame-ancestors 'none'",
    );
    if (req.headers.host !== "127.0.0.1:" + server.address().port)
      throw Error("Invalid host");
    if (Object.hasOwn(assets, url)) {
      const [name, mime] = assets[url];
      res.setHeader("Content-Type", mime + "; charset=utf-8");
      if (mime === "font/ttf")
        return res.end(await fs.readFile("dist/standalone/" + name));
      return res.end(
        (await fs.readFile("dist/standalone/" + name, "utf8")).replace(
          "TINY_SESSION",
          key,
        ),
      );
    }
    if (downloads.has(url)) {
      const file = downloads.get(url);
      res.setHeader(
        "Content-Disposition",
        'attachment; filename="' + path.basename(file) + '"',
      );
      return await pipeline(createReadStream(file), res);
    }
    if (req.method !== "POST" || req.headers["x-session"] !== key)
      throw Error("Session expired");
    res.setHeader("Content-Type", "application/json");
    if (url === "/upload") {
      const id = randomUUID().replaceAll("-", "");
      const file = path.join(root, "jobs", id + ".media");
      uploads.set(id, file);
      await pipeline(req, createWriteStream(file, { flags: "wx" }));
      return res.end(JSON.stringify(id));
    }
    let body = "",
      size = 0;
    req.setEncoding("utf8");
    for await (const chunk of req) {
      size += chunk.length;
      if (size > 64000000) throw Error("Request too large");
      body += chunk;
    }
    const { method, p } = JSON.parse(body);
    if (method === "discard") {
      const file = uploads.get(p.id);
      if (file) await fs.rm(file, { force: true });
      uploads.delete(p.id);
      return res.end("true");
    }
    if (!["submit", "launch", "poll", "cancel"].includes(method))
      throw Error("Unsupported operation");
    if (method === "submit" && p.request.op === "transcribe") {
      for (const s of p.request.sources) {
        if (!uploads.has(s.path)) throw Error("Choose a local file");
        s.path = uploads.get(s.path);
      }
    }
    const value = await bridge(method, p);
    if (value?.result?.data?.path) {
      const url = "/export/" + randomUUID();
      downloads.set(url, value.result.data.path);
      value.result.data.url = url;
    }
    res.end(JSON.stringify(value));
  } catch (e) {
    res.statusCode = 400;
    res.end(JSON.stringify(String(e)));
  }
});
server.listen(Number(process.env.PORT || 4398), "127.0.0.1", () =>
  console.log("TinyASR    http://127.0.0.1:" + server.address().port),
);
for (const sig of ["SIGTERM", "SIGINT"])
  process.on(sig, () => {
    child?.kill();
    process.exit();
  });
