import { useEffect, useMemo, useRef, useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { Eye, Maximize2, RotateCcw, Shrink, Terminal, X } from "lucide-react";
import { IconButton } from "../components/Controls";
import { PackButton } from "../components/PackControls";
import { Stage } from "../preview/Stage";
import { PreviewSession } from "../preview/Session";
import { sampleFeedback, type SampleFeedback } from "../preview/answers";
import { names } from "./document";
import { example, type Example } from "./previewData";
import { checked, promptTokens, type Config } from "./validation";
import type { Section } from "./fields";
import type { ConfigFiles } from "./useConfig";

function Interactive({ sample }: { sample: Example }) {
  const [expanded, expand] = useState(false);
  const [reset, restart] = useState(0);
  const [feedback, reply] = useState<SampleFeedback>();
  const container = useRef<HTMLDivElement>(null);
  useEffect(() => reply(undefined), [sample]);
  const { prompt, defaults, result, title } = sample;
  const framed =
    prompt.type !== "chat" &&
    prompt.type !== "dialog" &&
    (prompt.type !== "confirmation" || prompt.mode?.toLowerCase() === "gui");
  const preview = (
    <div
      ref={container}
      className={"config-viewer" + (expanded ? " expanded" : "") + (framed ? " framed" : "")}
    >
      <div className="config-preview-header">
        <Eye size={16} />
        <h2>{title}</h2>
        <PackButton />
        <IconButton
          label="Reset preview"
          onClick={() => {
            restart(reset + 1);
            reply(undefined);
          }}
        >
          <RotateCcw size={15} />
        </IconButton>
        <IconButton
          label={expanded ? "Exit full screen" : "Full screen"}
          onClick={() => expand(!expanded)}
        >
          {expanded ? <Shrink size={16} /> : <Maximize2 size={15} />}
        </IconButton>
      </div>
      <Stage
        p={prompt}
        settings={{
          scene: "alpine",
          zoom: prompt.type === "chat" && !expanded ? 125 : 100,
          empty: false,
          resultItem: result,
        }}
        reset={reset}
        answer={(value) => reply(sampleFeedback(prompt, value, defaults))}
      >
        {feedback && (
          <button className={"sample-result glass " + feedback.status} onClick={() => reply(undefined)}>
            <span role="status">{feedback.text}</span>
            <X size={14} />
          </button>
        )}
      </Stage>
    </div>
  );
  return (
    <PreviewSession preset={prompt} defaults={defaults} reset={reset} onEdit={() => reply(undefined)}>
      {expanded ? (
        <Dialog.Root open onOpenChange={expand}>
          <Dialog.Portal>
            <Dialog.Overlay className="scrim" />
            <Dialog.Content
              aria-describedby={undefined}
              className="theater"
              onCloseAutoFocus={(event) => {
                event.preventDefault();
                container.current
                  ?.querySelector<HTMLElement>('[aria-label="Full screen"]')
                  ?.focus({ preventScroll: true });
              }}
            >
              <Dialog.Title className="sr-only">{title}</Dialog.Title>
              {preview}
            </Dialog.Content>
          </Dialog.Portal>
        </Dialog.Root>
      ) : (
        preview
      )}
    </PreviewSession>
  );
}

function Examples({ section, general, prompts }: { section: string; general: Config; prompts: Config }) {
  const [open, close] = promptTokens(general.get);
  const tag = (name: string) => open + name + close;
  function rows() {
    switch (section) {
      case "syntax": {
        const left = general.get("Syntax.Template.Open"),
          right = general.get("Syntax.Template.Close");
        return (
          <>
            <p>Reference a preset</p>
            <code>/say {tag("@rename_item")}</code>
            <p>Capitalize the first answer</p>
            <code>
              {left}input:1{general.get("Syntax.Template.Transform-Separator")}capitalize{right}
            </code>
          </>
        );
      }
      case "permissions": {
        const group = names(general.doc, "Permission-Attachment.Permissions")[0];
        return group ? (
          <>
            <p>Delegate with a permission group</p>
            <code>/playerdelegate Steve {group} &lt;command&gt;</code>
            <p>Review the permissions before giving players access to a delegated command.</p>
          </>
        ) : (
          <p>Add a group to see its command format.</p>
        );
      }
      case "commands": {
        const ignored = general.values("Ignored-Commands");
        const allowed = general.values("Allowed-Commands-In-Prompt");
        return (
          <>
            <p>{ignored.length ? "Skips prompt parsing" : "No commands are ignored"}</p>
            {ignored.length > 0 && (
              <code>
                /{ignored[0]} {tag("Enter a name")}
              </code>
            )}
            <p>
              {allowed.length ? "Available while answering" : "No commands are allowed while answering"}
            </p>
            {allowed.length > 0 && <code>{allowed.map((name) => "/" + name).join("  ")}</code>}
          </>
        );
      }
      case "validators": {
        const rules = names(prompts.doc, "Input-Validation");
        return (
          <>
            {rules.slice(0, 3).map((name) => (
              <code key={name}>
                {tag("Enter a value -iv:" + prompts.get(["Input-Validation", name, "Alias"]))}
              </code>
            ))}
            <p>
              Studio never runs validator expressions. Test your rules on the server before using them
              with players.
            </p>
          </>
        );
      }
      case "mappings": {
        const custom = names(prompts.doc, "screen-mappings");
        return (
          <>
            {custom.slice(0, 3).map((name) => (
              <code key={name}>
                {tag(name + ":Enter a value")} → {prompts.get(["screen-mappings", name])}
              </code>
            ))}
            <p>Built-in shortcuts</p>
            <code>
              a · anvil
              <br />s · sign
              <br />d · dialog
              <br />p · player
              <br />i · item
              <br />c · confirm · confirmation
            </code>
          </>
        );
      }
      default:
        return (
          <>
            <p>Console logging</p>
            <code>
              {checked(general.get("Debug-Mode")) ? "Debug" : "Standard"} ·{" "}
              {checked(general.get("Fancy-Logger")) ? "Color" : "Plain text"}
            </code>
            <p>Bedrock anvil input</p>
            <code>
              {checked(general.get("Geyser-Anvil-Forms"))
                ? "Native form when available"
                : "Standard anvil or chat"}
            </code>
          </>
        );
    }
  }
  return (
    <section className="config-card config-examples">
      <h2>
        <Terminal size={17} />
        {section === "server" ? "Server behavior" : "Examples"}
      </h2>
      {rows()}
    </section>
  );
}

export function ConfigPreview({ section, files }: { section: Section; files: ConfigFiles }) {
  const general = files["config.yml"].config,
    prompts = files["prompt-config.yml"].config;
  const sample = useMemo(() => example(section.id, general, prompts), [section, general, prompts]);
  if (!sample) return <Examples section={section.id} general={general} prompts={prompts} />;
  return <Interactive key={section.id} sample={sample} />;
}
