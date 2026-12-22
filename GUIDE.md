# CommandPrompter Studio guide

Choose **Open Studio** on the [home page](https://cmdp.cyr1en.dev/) to build a `presets.json` library or [edit the two YAML files](#edit-configuration) for CommandPrompter 3.4.0. Bookmark [the editor](https://cmdp.cyr1en.dev/studio/) to go straight to your workspace.

Move your pointer or finger over the sky to light up stars. Tap the island to give the cube a lift. The play or pause button controls the whole scene, which starts still if your device requests reduced motion.

## Try the guided tutorial

Choose **Guided tutorial** on the home page or in the CommandPrompter menu in either workspace. Change the title and item on a practice anvil, submit a name in the preview and see how it replaces the preset tag in a command. Close the tutorial at any time with **Esc** or the close button.

Practice stays separate from your local library and paired server. **Download this example** saves just the practice preset. **Open Studio** opens your regular workspace.

## Make a preset

1. **Presets** starts empty. Choose **New preset** to create your first one, **Import file** to open an existing `presets.json`, or **Load example presets** to explore a sample library. Studio reopens saved work on your next visit.
2. Choose an anvil, chat, sign, dialog, player picker, item picker or confirmation. The **Actions** tab creates a post-command, approval gate or conditional post-command. Use **New** to add another preset.
3. Edit labels, item materials and layout under **General**. The palette formats selected text using MiniMessage. Use **Behavior** for validation, timeouts, flags, break conditions and an optional title.
4. Try the interactive preview. Type in an anvil, hover a slot, submit the form or click **Test prompt** to fill the screen. Use the scene menu to select a sample world, use a screenshot or adjust the sample inventory.
5. Copy the **Preset tag** to use it in a command, for example `/say <@rename_item>`. **JSON** edits a single definition. Choose **Apply JSON** or **Discard edits** before switching presets.
6. **Export** the entire library or just the selected preset. The download is a complete `presets.json` file either way. A selected-only file omits every other preset. Merge it with your existing library before replacing a live file if you need to keep other entries.

For a manual install, back up `plugins/CommandPrompterPaper/presets.json`, put the checked file in its place and run `/cmdp reload` with the reload permission. Reloading ends active prompt sessions. Review commands and their execution identity before bringing a library from another source onto your server.

## Preview a resource pack

Use the Java Edition resource pack ZIP your server sends to players. The console command `cmdp studio` shares presets only. Studio cannot see which packs a player has loaded.

To try it first, [download the sample ZIP](public/studio-demo.zip) and import it below. Create an **Anvil** preset, expand **Input item**, leave **Item model** empty and set **Model data** to `42` for a green check, `43` for a red cross or `44` for a purple cube. You can also choose the icons by name on any material.

1. In the preview, click **Resource pack** or open the scene menu (**Preview settings**). Choose **Import resource pack** or drop a ZIP on the resource pack controls. You can also start from the browse button beside an item field.
2. Open an anvil item or a player navigation button. Browse **Item model** for a named key such as `example:ui/accept`, or **Model data** for a number such as `42` on `PAPER`. Use keys and numbers defined by your pack. Choosing a variant for another material updates the related fields together. You can also enter the values directly.
3. Check the icon in the preview or click **Test prompt**. Existing values in imported presets and paired drafts work immediately. Dialog item bodies support **Item model**. In **Configuration**, use the same pack with the item fields in `prompt-config.yml`.

An item model selects an item definition. Every Minecraft item has one, such as `minecraft:red_dye`. Click the icon in an **Item model** field to choose from them, with or without a pack. The item takes on that look and keeps its own material. If a definition uses custom model data, the number picks a variant within it. Without an explicit item model, Studio uses the material. Studio reads numeric range rules, older custom model data overrides, layered PNGs, common cuboid models and matching pack overlays. Animated textures use a still frame. Lighting, tints and complex models can differ in game. Missing or unsupported models fall back to the base item.

One pack is active per tab. Replace or remove it from the same menu, or reload to clear it. The ZIP stays on your device. Exports and published presets include only your edits. Installing the pack on the server is a separate step.

Use a ZIP up to 128 MiB with `assets/` at its root or inside one enclosing folder. Studio accepts up to 50,000 entries, 128 MiB of unpacked assets, 24 MiB of JSON, 16 MiB per file and 150,000 model faces.

## Edit configuration

Choose **Configuration** (**Config** on small screens). You can edit settings with an empty preset library. Studio starts with the plugin's first-run [config.yml](fixtures/config.yml) and [prompt-config.yml](fixtures/prompt-config.yml) and reopens each saved file independently. If you have an existing server, import its files first to keep your customizations.

| File                | What you can edit                                                                                              |
| ------------------- | -------------------------------------------------------------------------------------------------------------- |
| `config.yml`        | Prefix, language, timeout warnings, command lists, permissions, prompt delimiters, logging and Bedrock support |
| `prompt-config.yml` | Prompt screens, player search, item models, input validators and custom screen mappings                        |

1. Choose **Import**. Drop one or both YAML files, browse for them, or paste one file. Studio recognizes the settings and shows which local files it will replace. Review them before confirming.
2. Select a section or press **/** to search by label, YAML path, permission or validator alias. Press **Enter** to open the first match. On phones, tap the section name to browse. In a list, press **Enter** to add a value or paste comma-separated values.
3. Try the preview as you edit. For example, select **Sign**, change the wood and answer position, then enter a sample answer. The file overview links to custom settings and issues. Use a setting's reset button to return to the plugin default.
4. **YAML** opens the full file near your current section. Choose **Apply YAML** or **Discard edits** before switching files. If Studio finds a syntax error, it moves the cursor to the reported line. Each file has its own undo history, including imports and **Restore file defaults**. Restoring a file replaces all of its contents, including extra keys and comments.
5. Choose **Export** or press **Ctrl/⌘ + S**. Select one file to copy or download, or choose **Both files** to download a ZIP. A failed check links to the setting to fix. You can still export the other file if it passes.
6. Back up your server files. Put the downloaded YAML file or the two extracted files in `plugins/CommandPrompterPaper/`. Run `/cmdp reload` when it is safe to end active prompts. Review permissions and validator expressions before installing a file from another source.

Studio accepts one UTF-8 YAML document per file, up to 1 MiB. Expand anchors, aliases, merge keys and explicit tags before importing. Unchanged files keep their original text. Visual edits preserve additional keys and comments on retained settings, though structural edits can reformat YAML. Missing individual settings display plugin defaults. Removed permission groups and validator entries stay removed.

Studio checks common problems such as conflicting delimiters, invalid slot assignments and duplicate validator aliases. It never executes validator expressions. Test Java regexes, expressions, resource packs and server-specific behavior on your server.

## Edit a server

Pairing and **Publish** work with `presets.json` only. You can open **Configuration** while paired and return to your server draft. Studio never sends local YAML files to the server.

Use a CommandPrompterPaper build that includes [Studio support](https://github.com/CyR1en/CommandPrompter/pull/135). To build from the plugin repository with JDK 25, run `./gradlew :prompt-paper:shadowJar` on a revision that includes this change. With the server stopped, replace the existing plugin with the JAR from `prompt-paper/build/libs/` and restart.

The plugin makes an outbound connection when you ask for a link. You can leave RCON disabled and your firewall unchanged if it allows outbound HTTPS and WebSockets.

1. Run `cmdp studio` in your own server console. Open the one-time link or paste it under **Connect server**. On a Studio site you trust, review the **Terms of Service**, check the agreement box and choose **Continue** within two minutes. You can cancel and keep editing locally.
2. Run the approval command shown in your browser in the same console. The plugin sends the server file only after approval. Keep the code private. The console and publish review show the same eight-character server ID. This ID changes when the plugin restarts.
3. Make your edits. The preview shows your draft. Under **Import**, choose **Selected preset** to bring in the last preset you were editing locally, or **Local library** to bring in all of them. **Merge into draft** updates matching IDs and keeps other presets. **Replace entire draft** starts over with the imported file. Both can be undone before publishing.
4. Choose **Publish** or press **Ctrl/⌘ + S**. Check the before and after values and choose **Publish changes**. The plugin validates the file and updates the active presets without a full reload. For command or approval gate changes, compare the revision in the console with Studio and run the additional one-time command after verifying every action.
5. Click the server name to check the file revision, refresh, restore the previous draft or disconnect. `cmdp studio status` and `cmdp studio stop` also work in the server console. Pairing is limited to one tab and expires after 15 minutes idle or an hour total.

If the file changes elsewhere, use **Compare server copy**. Independent edits are combined. If two edits affect the same preset, choose which to keep. **Update draft** only changes the copy in this tab. Review again before publishing.

If you lose the connection, leave the tab open. Use **Reconnect** with a fresh link from the same server or export the draft. Each new pairing asks for agreement again. Check the server copy before retrying an interrupted publish. After a successful publish, **Restore previous draft** lets you review and publish the prior version. The plugin also keeps one on-disk backup at `plugins/CommandPrompterPaper/presets.before-studio.json`.

### Local data

The first-visit notice explains automatic saves. Dismissing it stores a preference in this browser and keeps automatic saving on. Local editing, imports and exports are available without accepting the pairing terms.

Studio saves your local library, selected entry and each edited YAML file in the current browser for this site. Clearing site data removes those copies. The separate server draft, undo history, pending JSON or YAML edits, sample answers and custom screenshot live only in this tab. Export a file to keep a copy. Pairing needs no account, RCON password or plugin credential. Studio sends the proposed preset file to the paired plugin when you publish. Preview screenshots and sample inputs stay on your device. See the [connection design](LIVE.md) for trust assumptions and protocol details.

The editor accepts a full preset file or an individual prompt, highlights invalid entries and checks duplicate fields and IDs, item and slot settings, many field limits, a maximum of 256 definitions per category and the 1 MiB file limit. Unknown properties are reported so they cannot silently disappear from an export. The plugin remains the authority on server-specific conditions, action templates, validators, resource packs, catalogs and permissions.

### Preview target

In **Presets**, the **Local config** indicator means the preview uses settings from local YAML files that passed checks. These include chat prefixes, cancellation, answer length, sign wood, the anvil result item, player layout and confirmation controls. Preset overrides take priority. Copied preset tags follow local prompt delimiters. These settings never change the exported preset data. Paired previews use built-in configuration defaults and any [resource pack](#preview-a-resource-pack) you open in this tab.

The interactive preview uses Java Edition 26.1.2 textures, bitmap character metrics and inventory geometry. Item icons and the item picker cover every item up to 26.4.1. A small label such as 26.3+ marks items that need a newer server than 26.1.2. It simulates client controls with sample players, equipment, catalog entries and command inputs. GUI scale, display, server settings, language, Bedrock forms, custom models and resource packs can change the actual rendering. The scene backgrounds are illustrations. See [asset notes](ASSETS.md) for details.

## Run locally with Docker

```sh
docker compose up --build -d --wait
```

Open [localhost on port 8080](http://127.0.0.1:8080). Set `STUDIO_PORT` to change that loopback port. Compose runs Nginx and a private WebSocket relay as separate non-root, read-only containers. The first build downloads dependencies and the hash-checked client archive. For a local server, add `-Dcommandprompter.studio.origin=http://127.0.0.1:8080` before `-jar`. For a public deployment, use HTTPS, set the relay's `STUDIO_ORIGINS` to your exact origin, and forward WebSocket upgrades on `/live/`.

## Develop and test

Use Node 24 and npm. The development and build commands prepare preview assets automatically and cache the two verified client archives under `.cache/`.

```sh
npm ci --ignore-scripts
npm run dev
```

```sh
npm run check
npm ci --prefix relay --ignore-scripts
npm test --prefix relay
npm run build
npx playwright install chromium
npm run test:e2e
```

Playwright tests the local production build by default. Set `STUDIO_URL=https://cmdp.cyr1en.dev` to run against the deployed app instead. The tests use isolated browser contexts. They exercise the previews, responsive layouts, editing, invalid drafts, import, undo and real downloads.

For an optional integration check with a compiled CommandPrompter 3.4.0 checkout and its Gradle cache, run the following after Playwright. It loads presets through the plugin's `PresetRegistry` and temporary copies of both YAML files through `RecordConfigLoader` without starting Paper.

```sh
scripts/verify-plugin.sh ../CommandPrompter fixtures/presets.json fixtures/config.yml fixtures/prompt-config.yml \
  test-results/studio-*/*.json test-results/config-*/*.yml
```

To test the complete pairing and publishing flow, use JDK 25, the Docker stack, a local plugin build and the verified server cache from the plugin's `paperSmoke` task. Only run this test if you have accepted the [Minecraft EULA](https://aka.ms/MinecraftEULA) and are authorized to run an isolated server here. It boots a temporary loopback-only server and removes its world on exit. The default is Paper 26.2 build 92. Set `STUDIO_PAPER_VERSION=26.1.2` or `STUDIO_PAPER_VERSION=26.3` to test the other pinned builds, one at a time.

```sh
PAPER_SMOKE_EULA=true STUDIO_PLUGIN_JAR=../CommandPrompter/prompt-paper/build/libs/CommandPrompterPaper-3.4.0.jar \
  STUDIO_URL=http://127.0.0.1:8080 npx playwright test tests/live.spec.ts
```

## Before publishing a Studio site

Review [the legal page](legal/index.html) for your deployment. The editor and pairing dialog open it in a new tab. Share `/legal/#privacy` or `/legal/#terms` on your own host.

- Set up and test incoming mail for `privacy@cyr1en.dev` before publishing the project site. If you host a separate instance, replace the operator, contact, domain and provider details with your own.
- Check where the host, DNS and proxy providers process requests and how long they keep logs and backups. The relay’s in-memory limits do not determine host log retention.
- Decide how to handle privacy requests and how long to keep messages and replies. Check the mail provider’s retention and backup settings too.
- Confirm which laws apply, whether the operator’s public name is sufficient and the legal basis for processing. Check any browser storage consent requirements separately. The storage notice is informational. Agreement to the terms applies to each pairing attempt and Studio keeps no separate acceptance record.
- Update the policy with confirmed practices and change the date when you revise the text.

## Deploy on the shared Caddy host

From this repository on the host, run `scripts/deploy.sh`. The script builds and pins both images, validates Compose, installs `/opt/stacks/cmdp/compose.yml`, waits for container health and checks that Caddy can reach both services through Nginx. When the site configuration changes, it installs `/opt/stacks/caddy/sites/cmdp.caddy`, validates the complete configuration and reloads Caddy. Failed activation restores the preceding site and Compose file. This path uses the existing `proxy` network and exposes no host port. Redeployment can disconnect paired tabs. No volume or data migration is needed.

```sh
docker compose -f /opt/stacks/cmdp/compose.yml ps
curl --fail --head https://cmdp.cyr1en.dev/
curl --fail --head https://cmdp.cyr1en.dev/studio/
curl --fail --head https://cmdp.cyr1en.dev/legal/
STUDIO_URL=https://cmdp.cyr1en.dev npm run test:e2e
```

Keep the container and routing definitions in this repository. The next deployment replaces the installed copies. To roll back a release, redeploy the intended revision or switch the installed Compose image tag to the previous local version and run `docker compose -f /opt/stacks/cmdp/compose.yml up -d --wait`.
