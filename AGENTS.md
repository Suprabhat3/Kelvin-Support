# Package management

Run pnpm in this directory. Add dependencies with `pnpm add <package>` or `pnpm add -D <package>` for development tools. Prefer the latest release. For an existing dependency, use `pnpm add <package>@latest` when an unversioned add retains its existing range.

Do not manually edit dependency entries in `package.json` and then run install. Let pnpm update the manifest and lockfile together. Use `pnpm install --frozen-lockfile` to reproduce a checkout.

# Git and data privacy

Classify each new file before staging. Keep source, migrations, lockfiles, documentation, placeholder configuration and reviewed synthetic fixtures in Git. Keep inbox data, generated reports, review history, local databases, credentials and logs out of Git, even when masked. Use `data/` for local data and `out/` for generated reports. Add ignore rules for new private paths before writing files. Check `git check-ignore -v` for those paths and inspect `git status --short --untracked-files=all` and the staged diff before committing.
