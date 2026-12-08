// Compile-time browser target, replaced by Vite's `define` (see
// vite.config.base.ts).  At runtime under Node (tests) it is undefined, so code
// must guard access with `typeof __BROWSER__`.
declare const __BROWSER__: "firefox" | "chrome";
