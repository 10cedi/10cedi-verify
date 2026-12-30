import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

export default defineConfig([
  ...nextVitals,
  ...nextTs,
  globalIgnores([".next/**", "out/**", "build/**", "next-env.d.ts", "tests/**"]),
  {
    rules: {
      // New in eslint-plugin-react-hooks 7, which came with Next.js 16. Ten existing effects set state
      // (reading saved logins and the colour mode after the page loads, for example). They work as before;
      // rewriting them is a job of its own, so they show as warnings until then.
      "react-hooks/set-state-in-effect": "warn",
    },
  },
]);
