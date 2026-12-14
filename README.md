# safe-deploy-kit

[![CI](https://github.com/sunderbharathi/safe-deploy-kit/actions/workflows/ci.yml/badge.svg)](https://github.com/sunderbharathi/safe-deploy-kit/actions/workflows/ci.yml)

Safer releases for static sites on a plain SSH server or shared hosting. No agent on the server, no platform account: `bash`, `ssh` and `tar`.

1. Runs your **gates**. One failure and nothing is uploaded.
2. Uploads **beside** the live folder.
3. Moves the old site to `<folder>.releases/before-<time>` and the new one into place.
4. **Health check**; if it fails, the old site comes back automatically.
5. Writes a row to `deploys.csv` with time, release and git commit.

## Demo

```
git clone https://github.com/sunderbharathi/safe-deploy-kit
cd safe-deploy-kit
node checks/site-checks.mjs examples/site
```

```
index.html  no-alt  logo.png
index.html  broken-link  logo.png
index.html  broken-link  /about/
3 problem(s)
```

## Deploy

```
cp examples/deploy.conf deploy.conf
# edit HOST, REMOTE_DIR and HEALTH_URL
./safedeploy.sh deploy
./safedeploy.sh list
./safedeploy.sh rollback
```

The config file is a shell script and gates are shell commands, so only run a config you wrote or have read.

## Site checks

`node checks/site-checks.mjs <folder>` reports missing title, description or `alt`, pages without exactly one `<h1>`, broken local links and images, identical duplicate images and pages over 1500 KB (`--max-page-kb`). It reads HTML with patterns, not a full parser.

## Screen review

`node checks/screens.mjs review https://example.com/ https://example.com/about/` takes phone and desktop screenshots with your installed Chrome or Edge and writes `review/index.html` with a blur switch for a squint test. A person still has to look. The phone shot is 500 px wide, the narrowest window headless Chrome allows.

## Limits

- Your user must be able to create and rename folders next to the live folder.
- The swap is two renames, so there is a very short moment with no folder. It is not a zero-downtime system.
- Files that exist only on the server are left behind unless listed in `PRESERVE`.
- Static files only: no database migrations.
- Tested against the `local` target on Linux and Windows. Try it on a throwaway folder on your server before a real site.

## Licence

MIT
