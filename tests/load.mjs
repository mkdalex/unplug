// Loads the extension's browser scripts into a sandbox so tests can call
// their functions. The scripts are plain globals (no modules), loaded the
// same way the manifest loads them: one after another into one realm.
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

export const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

export const read = (file) => fs.readFileSync(path.join(ROOT, file), "utf8");

// The files and folders that make up the extension: what "npm run package"
// packs.
export const PACKED = JSON.parse(read("package.json")).scripts.package.split(" HEAD ")[1].split(" ");

// Returns run(expression), evaluated inside the sandbox. Values come back
// from another realm, so compare them through plain() rather than directly.
export function loadScripts(files, globals = {}) {
  const ctx = vm.createContext({ console, crypto: globalThis.crypto, URL, ...globals });
  for (const file of files) vm.runInContext(read(file), ctx, { filename: file });
  return (expr) => vm.runInContext(expr, ctx);
}

export const plain = (value) => JSON.parse(JSON.stringify(value));

// A browser.storage.local stand-in backed by a plain object.
export function mockStorage(initial = {}) {
  const store = structuredClone(initial);
  const clone = (v) => (v === undefined ? undefined : structuredClone(v));
  const local = {
    get(keys) {
      const out = {};
      if (keys && typeof keys === "object" && !Array.isArray(keys)) {
        for (const k of Object.keys(keys)) out[k] = k in store ? clone(store[k]) : clone(keys[k]);
      } else {
        for (const k of [].concat(keys ?? Object.keys(store))) if (k in store) out[k] = clone(store[k]);
      }
      return Promise.resolve(out);
    },
    set(obj) {
      for (const [k, v] of Object.entries(obj)) store[k] = clone(v);
      return Promise.resolve();
    },
    remove(keys) {
      for (const k of [].concat(keys)) delete store[k];
      return Promise.resolve();
    },
  };
  return { store, browser: { storage: { local } } };
}
