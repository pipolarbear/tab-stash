import {resolve} from "path";

import vue from "@vitejs/plugin-vue";
import {type UserConfig} from "vite";

const rel = (p: string) => resolve(import.meta.dirname, p);

const prod = process.env.NODE_ENV === "production";
const browser = process.env.BROWSER ?? "firefox";
const outDir = process.env.DIST_DIR ?? rel("dist");

// https://vitejs.dev/config/
export default {
  root: "src",
  publicDir: false,

  clearScreen: false,

  plugins: [vue({isProduction: prod})],

  define: {
    // Compile-time browser target, used by src/platform to select the adapter.
    __BROWSER__: JSON.stringify(browser),
  },

  resolve: {
    // Disable extension resolution since it's not what ES modules do
    extensions: [],
  },

  build: {
    outDir,
    emptyOutDir: false,

    // We don't emit source maps in production to reduce build size, and because
    // they are often not reliable for reasons I'm never able to figure out.
    sourcemap: !prod,

    // We never minify (even in production) because it produces more
    // reliable stack traces with actual names for functions.
    minify: false,

    // Remove the hash from the generated file names, because it (and ONLY it;
    // the content is the same even though it's supposedly a "content hash")
    // seems to be inconsistent from build to build depending on the path to the
    // build tree.
    rollupOptions: {
      output: {
        assetFileNames: "assets/[name].[ext]",
        chunkFileNames: "assets/[name].js",
        entryFileNames: "[name].js",
      },
    },
  },
} as UserConfig;
