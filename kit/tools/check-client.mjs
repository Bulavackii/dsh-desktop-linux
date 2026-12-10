// Validates the generated client bundle without a browser: the bundle only
// calls window.__ModuleLoader__.load at top level, so a fake loader can
// capture the factory, and a stub `require` can materialize it.
import fs from "node:fs";
import vm from "node:vm";

const file = process.argv[2] || "client.js";
const code = fs.readFileSync(file, "utf8");

let registration = null;
const sandbox = {
  console,
  window: {
    __ModuleLoader__: {
      load(entry) {
        registration = entry;
      },
    },
  },
  document: { createElement: () => ({ style: {}, remove() {} }), head: { appendChild() {} }, querySelector: () => null },
  localStorage: { getItem: () => null, setItem() {} },
  sessionStorage: { getItem: () => null, setItem() {} },
  navigator: { language: "ru-RU" },
  setInterval: () => 0,
  clearInterval() {},
  setTimeout: () => 0,
  clearTimeout() {},
};
sandbox.globalThis = sandbox;
vm.createContext(sandbox);
vm.runInContext(code, sandbox, { filename: file });

if (!registration) throw new Error("bundle did not register a module");
console.log("registered id:", registration.id);

const stubReact = { createElement: () => null, Fragment: {}, useState: () => [null, () => {}], useEffect() {}, useMemo: (fn) => fn(), useRef: () => ({ current: null }), useSyncExternalStore: () => null };
const moduleExports = registration.factory((name) => {
  if (name === "react") return stubReact;
  throw new Error("unexpected require: " + name);
});
console.log("inject:", JSON.stringify(moduleExports.inject));
console.log("apply is function:", typeof moduleExports.apply === "function");
console.log("OK");
