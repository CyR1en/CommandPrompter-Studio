# CommandPrompter Preset Studio

[Open Preset Studio](https://cmdp.cyr1en.dev) to build a `presets.json` library for CommandPrompter 3.4.0. The editor runs entirely in the browser. You can build and deploy it independently of the plugin repository.

## Make a preset

1. **Import** your existing `presets.json` or choose **Preset Studio → New blank library**. The first visit includes editable examples of each prompt.
2. Use **New** to create an anvil, chat, sign, dialog, player picker, item picker or confirmation. The Actions tab creates a post-command, approval gate or conditional post-command.
3. Edit labels, item materials and layout under **General**. The palette formats selected text using MiniMessage. Use **Behavior** for validation, timeouts, flags, break conditions and an optional title.
4. Try the interactive preview. Type in an anvil, hover a slot, submit the form or click **Test prompt** to fill the screen. Use the scene menu to select a sample world, use a screenshot or adjust the sample inventory.
5. Copy the **Preset tag** to use it in a command, for example `/say <@rename_item>`. **JSON** edits a single definition. Choose **Apply JSON** or **Discard edits** before switching presets.
6. **Export** the entire library or just the selected preset. The download is a complete `presets.json` file either way. A selected-only file omits every other preset. Merge it with your existing library before replacing a live file if you need to keep other entries.

Back up `plugins/CommandPrompterPaper/presets.json`, put the checked file in its place and run `/cmdp reload` with the reload permission. Reloading ends active prompt sessions. Review commands and their execution identity before bringing a library from another source onto your server.

### Local data

The library and selected entry are saved to local storage for this browser and origin. Clearing site data removes the local copy. The undo history, pending JSON drafts, sample answers and custom screenshot last only for the current tab session. Export a file for backups or to move your work to another machine. The app has no login, database, shared server state or plugin credentials. It never sends imported JSON or screenshots to a backend and never executes commands.

The editor accepts a full preset file or an individual prompt, highlights invalid entries and checks duplicate fields and IDs, item and slot settings, many field limits, a maximum of 256 definitions per category and the 1 MiB file limit. Unknown properties are reported so they cannot silently disappear from an export. The plugin remains the authority on server-specific conditions, action templates, validators, resource packs, catalogs and permissions.

### Preview target

The interactive preview uses Java Edition 26.1.2 textures, bitmap character metrics, inventory geometry and the default English plugin settings. It simulates client controls with sample players, equipment, catalog entries and command inputs. It does not connect to a Minecraft server. Your GUI scale, display, server configuration, language, Bedrock forms, custom models and resource packs can change the actual rendering. The scene backgrounds are illustrations. See [asset notes](ASSETS.md) for details.

## Run locally with Docker

```sh
docker compose up --build -d --wait
```

Open [localhost on port 8080](http://127.0.0.1:8080). Set `STUDIO_PORT` to change that loopback port. The container is a read-only, non-root Nginx process serving static files. The first build downloads dependencies and the hash-checked client archive. Only the static app and generated preview resources go into the runtime image.

## Develop and test

Use Node 24 and npm. The development and build commands prepare preview assets automatically and cache the verified client archive under `.cache/`.

```sh
npm ci --ignore-scripts
npm run dev
```

```sh
npm run check
npm run build
npx playwright install chromium
npm run test:e2e
```

Playwright tests the local production build by default. Set `STUDIO_URL=https://cmdp.cyr1en.dev` to run against the deployed app instead. The tests use isolated browser contexts. They exercise the previews, responsive layouts, editing, invalid drafts, import, undo and real downloads.

For an optional integration check with a compiled CommandPrompter 3.4.0 checkout and its Gradle cache, run the following after Playwright. It uses the plugin's file-based `PresetRegistry` constructor without starting a Paper server.

```sh
scripts/verify-plugin.sh ../CommandPrompter fixtures/presets.json test-results/studio-*/*.json
```

## Deploy on the shared Caddy host

From this repository on the host, run `scripts/deploy.sh`. The script builds an image, pins it by a tag derived from its image ID, validates Compose, installs `/opt/stacks/cmdp/compose.yml`, waits for container health and checks that Caddy can reach the service. It installs `/opt/stacks/caddy/sites/cmdp.caddy`, validates the complete Caddy configuration and reloads Caddy. Failed activation restores the preceding site and Compose file. This path uses the existing `proxy` network and exposes no host port. No volume or data migration is needed.

```sh
docker compose -f /opt/stacks/cmdp/compose.yml ps
curl --fail --head https://cmdp.cyr1en.dev/
STUDIO_URL=https://cmdp.cyr1en.dev npm run test:e2e
```

Keep the container and routing definitions in this repository. The next deployment replaces the installed copies. To roll back a release, redeploy the intended revision or switch the installed Compose image tag to the previous local version and run `docker compose -f /opt/stacks/cmdp/compose.yml up -d --wait`.
