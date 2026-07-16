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
                "Web screens must use declared feature ports and must not import dev-holder routes or server internals.",
            },
          ],
        },
      ],
    },
  },
  {
    files: [
      "apps/web/src/app/login/**/*.{ts,tsx}",
      "apps/web/src/app/verifier/**/*.{ts,tsx}",
      "apps/web/src/features/portal/**/*.{ts,tsx}",
      "apps/web/src/lib/auth.ts",
      "apps/web/src/lib/supabase/**/*.{ts,tsx}",
      "apps/web/src/lib/verificationApi.ts",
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
                "@gloam/contract",
                "@gloam/contract/*",
                "@midnight-ntwrk/*",
                "@nestjs/*",
                "@/app/api/dev-holder/*",
                "@/features/holder/*",
                "@/features/issuer/*",
                "@/features/product-holder/*",
                "@/features/verifier/*",
                "@/lib/holder/*",
                "@/lib/lace/*",
                "@/lib/*Backend",
                "@/lib/CredentialBackendContext",
                "@/server/*",
              ],
              message:
                "Verifier product and auth surfaces must stay independent from Midnight, holder proving, and /demo infrastructure.",
            },
          ],
        },
      ],
    },
  },
  {
    files: [
      "apps/web/src/app/prove/**/*.{ts,tsx}",
      "apps/web/src/features/product-holder/**/*.{ts,tsx}",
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
                "@gloam/contract",
                "@gloam/contract/*",
                "@midnight-ntwrk/*",
                "@nestjs/*",
                "@/app/api/dev-holder/*",
                "@/features/holder/*",
                "@/features/issuer/*",
                "@/features/verifier/*",
                "@/lib/lace/*",
                "@/lib/*Backend",
                "@/lib/CredentialBackendContext",
                "@/server/*",
              ],
              message:
                "Product holder screens must use lib/holder ports and adapters, not Midnight runtime or /demo internals directly.",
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
