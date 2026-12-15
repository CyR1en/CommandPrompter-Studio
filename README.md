<p align="center">
  <img src="./public/mark.svg" width="72" alt="">
</p>

<h1 align="center">CommandPrompter Studio</h1>

<p align="center">
  <a href="https://cmdp.cyr1en.dev/studio/"><img alt="Open Studio" src="https://img.shields.io/badge/Open_Studio-79edb4?style=for-the-badge"></a>
  <a href="https://cyr1en.gitbook.io/commandprompter/"><img alt="CommandPrompter docs" src="https://img.shields.io/badge/GitBook-docs-7dc4e4?style=for-the-badge&amp;logo=gitbook&amp;labelColor=363a4f"></a>
  <a href="./LICENSE"><img alt="MIT license" src="https://img.shields.io/badge/License-MIT-91d7e3?style=for-the-badge&amp;labelColor=363a4f"></a>
</p>

[CommandPrompter Studio](https://cmdp.cyr1en.dev) is a visual editor for [CommandPrompter](https://github.com/CyR1en/CommandPrompter). Build Minecraft prompts in **Presets** and tune `config.yml` and `prompt-config.yml` in **Configuration**.

New to Studio? Choose **Guided tutorial** on the [home page](https://cmdp.cyr1en.dev/) to customize a prompt, answer it as a player and try the answer in a command.

## Features

- **Live preview** — Try all seven prompt types, from chat and signs to anvils and dialogs.
- **[Resource packs](./GUIDE.md#preview-a-resource-pack)** — Open a Java Edition ZIP locally and try named item models and custom model data in the preview.
- **Visual editing** — Pick items, format text and configure what happens after a player answers.
- **[Configuration](./GUIDE.md#edit-configuration)** — Search both files, change settings visually or edit YAML. Review changes and download either file or a ZIP with both.
- **Preset libraries** — Start empty, load examples or import `presets.json`. Check for errors and download one preset or the entire library.
- **Server editing** — [Pair your browser](./GUIDE.md#edit-a-server) to publish presets. Configuration files stay local until you install the downloads on your server.
- **Local saves** — Each configuration file and your local preset library have independent saves and undo histories.

## Building

Building locally requires Git and Docker Compose.

```sh
git clone https://github.com/CyR1en/CommandPrompter-Studio.git
cd CommandPrompter-Studio
docker compose up --build -d --wait
```

Open [localhost on port 8080](http://127.0.0.1:8080). See the [guide](./GUIDE.md) for setup, development and deployment.

## Privacy and terms

Read the [Privacy Policy](https://cmdp.cyr1en.dev/legal/#privacy) and [Terms of Service](https://cmdp.cyr1en.dev/legal/#terms) for the hosted editor and pairing relay. If you run your own site, [review the page before publishing](./GUIDE.md#before-publishing-a-studio-site).

## License

CommandPrompter Studio is licensed under the [MIT license](./LICENSE). See [asset credits](./ASSETS.md) for third-party resources.
