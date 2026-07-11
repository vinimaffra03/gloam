import boundaries from "eslint-plugin-boundaries";
import tseslint from "typescript-eslint";

const restrictedFrameworkImports = {
  patterns: [
    {
      group: [
        "@gloam/api",
        "@gloam/api/*",
        "@gloam/web",
        "@gloam/web/*",
        "@gloam/contract",
        "@gloam/contract/*",
        "@midnight-ntwrk/*",
        "@nestjs/*",
        "next",
        "next/*",
        "react",
        "react/*",
      ],
      message:
        "@gloam/domain must stay framework-free and must not import API, web, contract, Nest, Next, React, or Midnight runtime code.",
    },
  ],
};

export default tseslint.config(
  {
    ignores: [
      "**/node_modules/**",
      "**/dist/**",
      "**/.next/**",
      "**/build/**",
      "**/out/**",
      "**/*.d.ts",
      "packages/contract/src/managed/**",
      "packages/contract/dist/managed/**",
    ],
  },
  {
    files: ["**/*.{js,mjs,cjs,ts,tsx}"],
    languageOptions: {
      ecmaVersion: "latest",
      parser: tseslint.parser,
      sourceType: "module",
    },
    plugins: {
      boundaries,
    },
    settings: {
      "boundaries/include": ["apps/*/src/**/*", "packages/*/src/**/*"],
      "boundaries/elements": [
        { type: "domain", pattern: "packages/domain/src/**" },
        { type: "contract", pattern: "packages/contract/src/**" },
        { type: "api", pattern: "apps/api/src/**" },
        { type: "web", pattern: "apps/web/src/**" },
      ],
    },
    rules: {
      "boundaries/dependencies": [
        "error",
        {
          default: "allow",
          rules: [
            {
              from: { type: "domain" },
              disallow: { to: { type: ["api", "web", "contract"] } },
            },
            {
              from: { type: "api" },
              disallow: { to: { type: "web" } },
            },
            {
              from: { type: "web" },
              disallow: { to: { type: "api" } },
            },
          ],
        },
      ],
    },
  },
  {
    files: ["packages/domain/src/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": ["error", restrictedFrameworkImports],
    },
  },
  {
    files: ["apps/api/src/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["@gloam/web", "@gloam/web/*", "next", "next/*"],
              message: "The issuer API must not depend on the web application or Next.js.",
            },
          ],
        },
      ],
    },
  },
  {
    files: [
      "apps/api/src/modules/**/application/**/*.{ts,tsx}",
      "apps/api/src/modules/**/presentation/**/*.{ts,tsx}",
    ],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: [
                "@gloam/web",
                "@gloam/web/*",
                "@gloam/contract",
                "@gloam/contract/*",
                "@midnight-ntwrk/*",
                "next",
                "next/*",
              ],
              message:
                "API application/presentation layers must use ports and domain types, not Midnight proving/runtime modules.",
            },
          ],
        },
      ],
    },
  },
  {
    files: ["apps/web/src/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["@gloam/api", "@gloam/api/*", "@nestjs/*"],
              message: "The web app must talk through backend seams, not import the Nest API.",
            },
          ],
        },
      ],
    },
  },
  {
    files: [
      "apps/web/src/features/**/*.{ts,tsx}",
      "apps/web/src/app/**/page.tsx",
      "apps/web/src/app/**/layout.tsx",
    ],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: [
                "@gloam/api",
                "@gloam/api/*",
                "@nestjs/*",
                "@/server/*",
                "../server/*",
                "../../server/*",
                "@/app/api/*",
                "../api/*",
                "../../api/*",
              ],
              message:
                "Web screens must stay behind CredentialBackend and must not import dev-holder routes or server internals.",
            },
          ],
        },
      ],
    },
  },
  {
    files: ["packages/contract/src/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["@gloam/api", "@gloam/api/*", "@gloam/web", "@gloam/web/*", "@nestjs/*", "next", "next/*", "react", "react/*"],
              message: "The contract package must stay independent from API and UI frameworks.",
            },
          ],
        },
      ],
    },
  },
);
