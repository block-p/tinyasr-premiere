import { uid } from "./state";
import type { Invoke, Request } from "../protocol";
declare const MODE: string;
export const standalone = MODE === "standalone";
const w = window as any;
const pending = new Map<string, (m: any) => void>();
if (MODE === "uxp")
  window.addEventListener("message", (e) => pending.get(e.data?.key)?.(e.data));
async function post(body: BodyInit, url = "/api") {
  const r = await fetch(url, {
    method: "POST",
    body,
    headers: {
      "x-session":
        document.querySelector<HTMLMetaElement>("meta[name=session]")!.content,
    },
  });
  const data = await r.json();
  if (!r.ok) throw Error(data);
  return data;
}
export const upload = (file: File) => post(file, "/upload");
export const invoke: Invoke = (method, p = {}) => {
  if (standalone) return post(JSON.stringify({ method, p }));
  if (MODE === "cep") return w.tinyHost(method, p);
  return new Promise((resolve, reject) => {
    const key = uid();
    pending.set(key, (m) => {
      pending.delete(key);
      m.error ? reject(Error(m.error)) : resolve(m.data);
    });
    w.uxpHost.postMessage({ key, method, p });
  });
};
export async function job(
  request: Request,
  id = uid(),
  progress?: (message: string, value: number) => void,
) {
  await invoke("submit", { request, id });
  const started = Date.now();
  for (;;) {
    await new Promise((r) =>
      setTimeout(r, request.op === "preview" ? 20 : 100),
    );
    const s = await invoke("poll", { id });
    if (s.result) {
      if (!s.result.ok) throw Error(s.result.error);
      return s.result.data;
    }
    if (s.progress && progress) progress(s.progress.label, s.progress.value);
    if (Date.now() - started > (request.op === "hello" ? 15000 : 21600000)) {
      await invoke("cancel", { id });
      throw Error("No response. Reconnect the helper and retry.");
    }
  }
}
