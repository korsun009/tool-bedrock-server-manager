# Contributing

Thanks for helping improve Bedrock Серверы.

## Development setup

Requirements: Windows 10/11, Node.js 22.12 or newer, and pnpm 11.19.

```powershell
pnpm install --frozen-lockfile
pnpm lint
pnpm typecheck
pnpm test
pnpm build
```

Keep Electron main, preload, renderer, and shared contracts separated. Every
privileged IPC handler must validate both its sender and payload. Do not add
secrets, personal paths, worlds, server binaries, resource packs, tokens, or
account data to fixtures or screenshots.

Changes in behaviour require a regression test that fails before the fix. Run
`pnpm check:public` before preparing a pull request. Security reports belong in
a private GitHub security advisory, as described in `SECURITY.md`.

Minecraft Bedrock Dedicated Server binaries and Marketplace content are not
part of this repository. Contributors are responsible for following their
respective licenses.
