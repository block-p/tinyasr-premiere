import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile, rename } from "node:fs/promises";
import { execFileSync } from "node:child_process";
const revision = "ded454fb883c967cbb970a866170ada4b7f85fc9";
await mkdir("assets/fonts", { recursive: true });
const models = {
  "fonts/Vazirmatn-Bold.ttf":
    "f635fdbea28f265de395ba83b4b1570dcf2f58d13c65469e61903b1c2d2ae723",
  "fonts/Vazirmatn-Regular.ttf":
    "b69fd4c680b8f3f225feabcc655a2c585d97627b8f5f5c0f9985e894069f3a56",
  "silero_vad.onnx.gz":
    "4f4fd094f7d05a852d037c5c190c91fd2c0b87047f4f788da63ad7322e7fbc13",
  "tinylid.bin.gz":
    "3c5a84e8ef21c8245f07a9fe1f3ea2c0bf1366b2a2db7ecc26668d491ecf8e79",
};
const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");
for (const [file, expected] of Object.entries(models)) {
  const path = "assets/" + file;
  const local = await readFile(path).catch(() => null);
  if (local && sha256(local) === expected) continue;
  const url = file.startsWith("fonts/")
    ? "https://raw.githubusercontent.com/rastikerdar/vazirmatn/v33.003/fonts/ttf/" +
      file.split("/")[1]
    : "https://raw.githubusercontent.com/dkaraush/tinyasr/" +
      revision +
      "/models/" +
      file;
  const data = execFileSync(
    "curl",
    ["-fsSL", "--retry", "3", "--max-time", "150", url],
    { maxBuffer: 10 * 1024 * 1024 },
  );
  if (sha256(data) !== expected) throw Error("Checksum mismatch for " + file);
  await writeFile(path + ".part", data);
  await rename(path + ".part", path);
}
