// Copies the generated datasets into public/data so the static client can load them.
import { cpSync, mkdirSync, readdirSync, rmSync } from "node:fs";
mkdirSync("public/data", { recursive: true });
for (const f of readdirSync("data/generated")) if (f.endsWith(".json") && f !== "site_shapes.json") cpSync(`data/generated/${f}`, `public/data/${f}`);
cpSync("data/sites.json", "public/data/sites.json");
cpSync("data/corpus.json", "public/data/corpus.json");
rmSync("public/data/site_shapes.json", { force: true });
console.log("copied data → public/data");
