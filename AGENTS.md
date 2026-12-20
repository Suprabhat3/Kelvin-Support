# Package management

Run pnpm in this directory. Add dependencies with `pnpm add <package>` or `pnpm add -D <package>` for development tools. Prefer the latest release. For an existing dependency, use `pnpm add <package>@latest` when an unversioned add retains its existing range.

Do not manually edit dependency entries in `package.json` and then run install. Let pnpm update the manifest and lockfile together. Use `pnpm install --frozen-lockfile` to reproduce a checkout.
