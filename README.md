# Kelvin Support

Next.js App Router with strict TypeScript, Tailwind CSS and ESLint. The initial page is a placeholder. The [sample inbox](../data/client-inbox.json) and [implementation guide](../docs/README.md) live outside the application.

## Local setup

From the repository root, using Node.js 22.18 and pnpm 12.26:

```sh
cd app
pnpm install --frozen-lockfile
pnpm dev
```

Open [localhost:3000](http://localhost:3000). No credentials are required. Edit `src/app/page.tsx` to change the home page. The `@/` alias resolves to `src/`.

## Checks

Run `pnpm lint`, `pnpm typecheck` and `pnpm build` inside this directory. Use `pnpm start` to serve a production build.

For Vercel, select `app` as the project root directory.
