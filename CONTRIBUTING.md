# Contributing

Issues and pull requests are welcome. See the [roadmap](ROADMAP.md) for what is planned. For anything larger than a small fix, open an issue first so the design can be agreed before code is written.

## Set Up

Requires Node 22 and VS Code 1.95 or later.

```
npm install
npm run build
npm run typecheck
npm run test:unit
npm run test:integration
```

Press `F5` in VS Code to launch an Extension Development Host.

## Code Style

- TypeScript strict mode. `npm run typecheck` must pass.
- Don't add a dependency-injection container.
- Prefer named functions and methods over inline arrow functions.
- Keep parsing logic in `src/parser.ts` free of VS Code API calls so it can be unit tested.

## Pull Requests

1. Fork the repo and create a branch from `master`.
2. Keep each PR to one change, and reference its issue.
3. Add a line to `CHANGELOG.md` under an "Unreleased" heading.
4. Make sure CI passes.

By contributing, you agree your contributions are licensed under the [MIT License](LICENSE).
