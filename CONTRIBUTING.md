# Contributing to TOTEM

Thanks for wanting to make TOTEM better. Bug reports, ideas, translations and code are all welcome.

## Before you start

- **Bugs and ideas:** open an [issue](https://github.com/roberto-cabrera/totem/issues/new/choose) using one of the templates. Search existing issues first.
- **Bigger changes:** open an issue to discuss them before writing code, so your work fits the project's direction.
- **Security problems:** don't open a public issue. See [SECURITY.md](SECURITY.md).

## Development setup

```bash
git clone https://github.com/roberto-cabrera/totem.git
cd totem/app
npm install
npm run dev        # web version with hot reload
npm run electron   # desktop app
```

Android builds need JDK 21 and Android SDK 35: `npm run android:sync`, then `cd android && ./gradlew assembleDebug`.

## Workflow

1. Fork the repository and create a branch from `main`: `git checkout -b feat/short-description`.
2. Keep each pull request focused on one thing.
3. Before opening the PR, make sure it type-checks and builds: `npx tsc -b && npx vite build`.
4. Describe what changed and how you tested it. Add screenshots for visual changes.

## Commit messages

Use clear prefixes:

- `feat:` new feature
- `fix:` bug fix
- `docs:` documentation only
- `refactor:` code change without behaviour change
- `chore:` tooling, dependencies, builds

## Guidelines

- **Privacy first:** TOTEM must keep working fully offline and must never collect personal data. PRs that add tracking, analytics or remote calls without a strong reason and explicit user consent won't be merged.
- **Both languages:** every new piece of interface text goes in `app/src/lib/i18n.ts` in English and Spanish.
- **Licences:** only add dependencies or assets whose licences are compatible with GPLv3, and list new assets in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

By contributing, you agree that your contributions are licensed under the GPLv3, the same licence as the project.
