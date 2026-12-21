# Package management

Run pnpm in this directory. Add dependencies with `pnpm add <package>` or `pnpm add -D <package>` for development tools. Prefer the latest release. For an existing dependency, use `pnpm add <package>@latest` when an unversioned add retains its existing range.

Do not manually edit dependency entries in `package.json` and then run install. Let pnpm update the manifest and lockfile together. Use `pnpm install --frozen-lockfile` to reproduce a checkout.

# Git and data privacy

Classify each new file before staging. Keep source, migrations, lockfiles, documentation, placeholder configuration and reviewed synthetic fixtures in Git. Keep inbox data, generated reports, review history, local databases, credentials and logs out of Git, even when masked. Use `data/` for local data and `out/` for generated reports. Add ignore rules for new private paths before writing files. Check `git check-ignore -v` for those paths and inspect `git status --short --untracked-files=all` and the staged diff before committing.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
