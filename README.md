# Blindfold Chess (Monorepo)

Free online platform to practice blindfold chess.

This repository is a Monorepo managed by [Turborepo](https://turbo.build/).

## Directory Structure

- `apps/web`: Next.js web application
- `apps/mobile`: React Native (Expo) mobile application

### Shared Packages

| Package                | Description                                                            |
| ---------------------- | ---------------------------------------------------------------------- |
| `packages/types`       | Shared TypeScript type definitions                                     |
| `packages/features`    | Cross-platform business logic (coordinate-quiz, etc.)                  |
| `packages/ui`          | Shared color/theme constants (single source of truth for web & mobile) |
| `packages/lint-config` | Shared Oxlint configuration and the project's own lint rules           |

## Quick Start

### Prerequisites

- Node.js 24.x
- pnpm 10.x

> [!TIP]
> This project uses [Volta](https://volta.sh/) to pin the Node.js version.
> If you have Volta installed, it will automatically switch to the correct Node.js version defined in `package.json`.
>
> Volta works through shims in `~/.volta/bin` that resolve the version from
> `package.json` on each invocation, so that directory has to be on your `PATH`.
> Without it, `node` and `pnpm` are "command not found" even though
> `volta install` reported success. The official `curl` installer appends the
> necessary lines to your shell profile; the Homebrew formula does not, and
> prints no caveat saying so. Run this once per machine, then open a new shell:
>
> ```bash
> volta setup
> ```
>
> To pin versions (updates package.json):
>
> ```bash
> volta pin node@24
> ```
>
> For pnpm, use `volta install` to ensure the correct version is active, as `volta pin` may not support pnpm in all environments:
>
> ```bash
> volta install pnpm@10
> ```

### Installation

```bash
# Install dependencies for all apps/packages
pnpm install
```

### Development

To start the development server for all apps:

```bash
pnpm dev
```

This runs `turbo run dev`, which starts the `web` app at [http://chess.localhost:3100](http://chess.localhost:3100) and Metro for the `mobile` app.

### Scripts

From the root directory:

- `pnpm dev`: Start all apps in development mode
- `pnpm build`: Build all apps for production
- `pnpm lint`: Lint all apps
- `pnpm test`: Run tests across the workspace
- `pnpm check:changed`: Lint, typecheck and test the packages the current branch changed and the packages that depend on them
- `pnpm check:all`: Lint, typecheck and test every package, then the PostgreSQL tests if the local Supabase is running (also run by a git hook before a push of `main`, which deploys)

### Web App Specific Commands

Some commands are specific to the web application and should be run inside `apps/web` or filtered via turbo:

```bash
# Copy Stockfish files (required for AI)
cd apps/web && pnpm run copy-stockfish
# OR
pnpm --filter web run copy-stockfish
```

For more details on the web application, see [apps/web/README.md](apps/web/README.md).

### Mobile App

To run the mobile app in the iOS Simulator or on a device with Expo Go, and to connect it to the local backend, see [apps/mobile/README.md](apps/mobile/README.md).

## Reducing Duplication

Known duplication, and the decisions not to consolidate some of it, are kept in [`.maintenance/dedupe/`](.maintenance/dedupe/README.md). Its README lists small open items to pick from and how to propose one.

Send code and tests only, and leave the files in that directory to the maintainers. In the pull request, give the item's ID, why the places must change together, the file and symbol they now share, the number of independent implementations before and after, and the checks you ran.

## Versioning Strategy

This project follows [Semantic Versioning](https://semver.org/).

### Root Package

The root `package.json` has version `0.0.0` and is **not versioned**. It serves only as a workspace definition for the monorepo and is not published or released.

### Application Packages

Each application (`apps/web`, `apps/mobile`, etc.) maintains its own independent version following Semantic Versioning.

## License

The source code in this repository is licensed under the [GNU Affero General Public License v3.0](LICENSE) (`AGPL-3.0-only`). If you run a modified version as a network service, the AGPL requires you to offer its source code to that service's users.

The license covers code only. The names "Blindfold Chess" and "Shingan Chess" (心眼チェス), and the logos and icons that identify the service, are not licensed for use by forks: rename and rebrand a fork before running it publicly.

Third-party components keep their own licenses. The chess engine Stockfish and the Maia model are GPL-3.0; the full list ships with each app (`/licenses` on the web, the licenses screen in the mobile app).
