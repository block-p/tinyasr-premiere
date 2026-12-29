import { build } from "esbuild";
import { mkdir, cp, readFile, writeFile } from "node:fs/promises";
for (const mode of ["cep", "uxp", "standalone"]) {
  const folder = "dist/" + mode;
  await mkdir(folder, { recursive: true });
  const bundle = (entry, file) =>
    build({
      entryPoints: [entry],
      outfile: folder + "/" + file + ".js",
      bundle: true,
      platform: "browser",
      target: "chrome90",
      external: ["os", "premierepro", "fs", "uxp"],
      define: { MODE: JSON.stringify(mode) },
    });
  if (mode !== "standalone") {
    await cp("panels/" + mode, folder, {
      recursive: true,
      filter: (s) => !s.endsWith(".ts"),
    });
    await bundle("panels/" + mode + "/host.ts", "host");
  }
  if (mode === "cep") {
    const polyfill = await readFile("node_modules/json3/lib/json3.js", "utf8");
    const jsx = await readFile("panels/cep/bridge.jsx", "utf8");
    await writeFile(
      folder + "/bridge.jsx",
      'if (typeof JSON === "undefined") {\n' + polyfill + "\n}\n" + jsx,
    );
    await cp("node_modules/json3/LICENSE", folder + "/JSON3-LICENSE.txt");
  }
  await bundle("packages/editor/app.ts", "editor");
  await cp("assets/fonts", folder, { recursive: true });
  await cp("packages/editor/style.css", folder + "/style.css");
  const html = (await readFile("packages/editor/index.html", "utf8")).replace(
    "<!--host-->",
    mode === "cep" ? '<script src="host.js"></script>' : "",
  );
  await writeFile(folder + "/editor.html", html);
}
