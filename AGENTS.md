# AGENTS.md

Instructions for AI agents using or changing [safe-deploy-kit](https://github.com/sunderbharathi/safe-deploy-kit). People: start with README.md.

Gated static-site deploys over SSH, plus site checks.

## Commands

```
npm test
```
```
node checks/site-checks.mjs <folder>
```
```
node checks/screens.mjs <out-folder> <url>...
```
```
./safedeploy.sh list|deploy|rollback [config]
```

## Rules

- deploy and rollback change a live server: run them only when the user asks.
- The config file and its gates are shell code. Read it before running.
- To try it safely set HOST=local and a throwaway REMOTE_DIR.
- No dependencies. Add a test for any change and run the tests before saying it is done.
- Never commit secrets, real user exports, logs or personal data.
