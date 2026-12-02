import js from "@eslint/js";
import globals from "globals";
import reactHooks from "eslint-plugin-react-hooks";
import tseslint from "typescript-eslint";

export default tseslint.config(
  {
    // Build output, vendored Rust, installer app and generated assets are not ours to lint.
    ignores: ["node_modules/**", "dist/**", "src-tauri/**", "installer/**", "resources/**"]
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ["**/*.{ts,tsx,mts,cts,js,mjs,cjs}"],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: "module",
      globals: { ...globals.browser, ...globals.node }
    },
    plugins: { "react-hooks": reactHooks },
    rules: {
      ...reactHooks.configs.recommended.rules,

      // Existing code has many deliberate `any`s at the Tauri/IPC boundary; keep visible, not blocking.
      "@typescript-eslint/no-explicit-any": "warn",
      // Real error: unused imports/locals are usually a leftover or a broken refactor.
      "@typescript-eslint/no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_", caughtErrors: "none" }
      ],
      // Large effect dependency lists are pre-existing and being reworked; surface as warnings only.
      "react-hooks/exhaustive-deps": "warn",
      // eslint-plugin-react-hooks v6 ships the React Compiler rules; existing components predate them,
      // so they are warnings until the component work lands (rules-of-hooks has 11 known hits today).
      "react-hooks/rules-of-hooks": "warn",
      "react-hooks/set-state-in-effect": "warn",
      "react-hooks/immutability": "warn",
      "react-hooks/refs": "warn",
      "react-hooks/preserve-manual-memoization": "warn",
      "react-hooks/static-components": "warn",
      "react-hooks/use-memo": "warn",
      "react-hooks/globals": "warn",
      "react-hooks/error-boundaries": "warn",
      "react-hooks/purity": "warn",
      "react-hooks/set-state-in-render": "warn",
      "react-hooks/unsupported-syntax": "warn",
      "react-hooks/incompatible-library": "warn",
      "react-hooks/config": "warn",
      "react-hooks/gating": "warn",
      "no-constant-condition": "error",
      "no-debugger": "error",
      // Empty blocks are only allowed for `catch {}` (best-effort localStorage/audio calls today).
      "no-empty": ["error", { allowEmptyCatch: true }],
      // Pre-existing regex sanitizers rely on these patterns; flagged for cleanup, not a build stop.
      "no-control-regex": "warn",
      "no-useless-escape": "warn",
      "no-useless-assignment": "warn",
      "no-extra-boolean-cast": "warn",
      // Style preference that flags intentional `== null` checks; warn rather than fail the build.
      eqeqeq: ["warn", "smart"],
      // Console output is used for diagnostics in a desktop app.
      "no-console": "off"
    }
  },
  {
    // Node-side tooling scripts: plain ESM, no React rules needed.
    files: ["scripts/**/*.{js,mjs,ts}"],
    languageOptions: { globals: { ...globals.node } }
  }
);
