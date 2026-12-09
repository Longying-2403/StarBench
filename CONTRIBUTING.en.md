[简体中文](CONTRIBUTING.md) · **English**

# Contributing to StarBench

StarBench is in beta and is used and maintained mainly by its author. Issues and suggestions are welcome. If you want to change the code, please open an issue first to discuss what you want to change and why. Agreeing on the change before opening a pull request helps avoid wasted work.

## Opening an issue

- When you open an issue, choose either Bug report (问题报告) or Feature request (功能建议).
- Check [KNOWN_ISSUES.en.md](KNOWN_ISSUES.en.md) first. Your issue may already be listed.
- For a security issue, follow [SECURITY.en.md](SECURITY.en.md) and use private vulnerability reporting. Please do not open a public issue.
- Before posting logs or screenshots, remove API keys, sign-in tokens, and any paths or content you do not want to make public.

## Setting up the environment

Use Node.js 22.18 or later. The tests run TypeScript files directly.

```
npm install
npm run dev
```

To use a separate data directory during development and keep your own conversations and settings separate, set `STARBENCH_USER_DATA` as described under [Development](README.en.md#development).

## Before opening a pull request

- Both `npm run typecheck` and `npm test` must pass. CI runs the type check, tests, and build on Windows.
- Tests that read repository files must accept both `\n` and `\r\n` line endings. CI checks out files with CRLF line endings.
- Shut down mock servers in `after` or `t.after`. If cleanup is at the end of the test and an assertion fails, the server stays open and `node --test` hangs without reporting the failure.
- When tests need a string that looks like a key, construct the fake value from two parts at runtime. GitHub push protection blocks strings matching the complete key format, including fake keys.
- Document user-visible changes in the corresponding README section. The author updates `CHANGELOG.md` and the revision number (`0.1.0-r.N`) when assigning the revision. You can leave both out of the PR.
- Explain how you verified the change. Include a screenshot for a UI change. For changes to model-provider integration, name the provider and model you actually tested, and say if you used only a mock service.

## Writing code

- Use Simplified Chinese for interface text. Documents come in Simplified Chinese and English (English file names end in `.en.md`). Change both together.
- In `src/main`, only `index.ts` and `store.ts` depend on Electron. The other modules can run and be tested on their own in Node. Aim for the same independence in new modules.
- The plugin API types live in `types/` and its documentation in `docs/plugins.md` and `docs/plugin-ui.md`. Update the types and docs together when you change the API, and keep the examples in `examples/` working.

## License

Contributed code is released under the project's [MIT License](LICENSE).
