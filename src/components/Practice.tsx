import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Check, Download } from "lucide-react";
import { downloadFile } from "../download";
import { bytes, exportText, maxBytes, reference } from "../model";
import { PackProvider } from "../pack/PackContext";
import { sampleFeedback, type SampleFeedback } from "../preview/answers";
import { Item } from "../preview/Item";
import { PreviewSession, usePreviewSession } from "../preview/Session";
import { Stage } from "../preview/Stage";
import { templates, titleCase } from "../templates";
import { TextField } from "./Controls";

const items = ["diamond_sword", "name_tag", "golden_apple", "amethyst_shard", "enchanted_book"];
const steps = ["Make an anvil prompt", "Try it as a player", "Use it in a command"];

function CommandExample({
  preset,
  feedback,
}: {
  preset: typeof templates.anvil;
  feedback?: SampleFeedback;
}) {
  const { sample } = usePreviewSession();
  // Visitors can move on without pressing Enter. Use what they typed if it is valid.
  const submitted = feedback?.answers?.[0];
  const example = feedback ?? sampleFeedback(preset, sample.anvil ?? preset.prompt_text);
  return (
    <div className="lesson-command">
      <code>
        /say <span>{reference(preset)}</span>
      </code>
      <code>
        {submitted ? "→" : "Example →"} /say {example.answers?.[0] || preset.prompt_text}
      </code>
    </div>
  );
}

export default function Practice({ fromHome, close }: { fromHome: boolean; close: () => void }) {
  const [step, setStep] = useState(0);
  const [preset, setPreset] = useState(templates.anvil);
  const [feedback, reply] = useState<SampleFeedback>();
  const heading = useRef<HTMLHeadingElement>(null);
  const last = step === steps.length - 1;
  const file = useMemo(() => {
    // A title that fills the byte budget leaves no room for the rest of the preset.
    if (preset.title.length >= maxBytes || bytes(preset.title) >= maxBytes) return;
    const blob = new Blob([exportText({ entries: [preset] })], { type: "application/json" });
    if (blob.size <= maxBytes) return blob;
  }, [preset]);
  const titleError = !file
    ? "Shorten the title to keep the example within 1 MiB."
    : !preset.title.trim()
      ? "Enter a window title."
      : undefined;

  useLayoutEffect(() => {
    heading.current?.focus({ preventScroll: true });
    heading.current?.closest(".lesson")?.scrollTo({ top: 0 });
  }, [step]);
  function edit(next: typeof preset) {
    setPreset(next);
    reply(undefined);
  }

  return (
    <PreviewSession preset={preset} reset={0} onEdit={() => reply(undefined)}>
      <div className="lesson">
        <div className="lesson-copy">
          <div className="lesson-progress">
            Step {step + 1} of {steps.length}
            <div aria-hidden="true">
              {steps.map((name, i) => (
                <i key={name} className={i <= step ? "filled" : ""} />
              ))}
            </div>
          </div>
          <h3 tabIndex={-1} ref={heading} aria-live="polite">
            {steps[step]}
          </h3>
          {step === 0 && (
            <>
              <p>
                A preset is a reusable prompt. Try a new title or item below. In Studio, start with{" "}
                <strong>Presets → New → Anvil</strong>.
              </p>
              <TextField
                label="Window title"
                maxLength={maxBytes}
                value={preset.title}
                change={(title) => edit({ ...preset, title })}
                error={titleError}
              />
              <div className="control" role="group" aria-label="Input item">
                <span className="field-name">Input item</span>
                <div className="lesson-items">
                  {items.map((item) => (
                    <button
                      key={item}
                      type="button"
                      title={titleCase(item)}
                      aria-label={titleCase(item)}
                      aria-pressed={preset.left_button.button_icon === item.toUpperCase()}
                      onClick={() =>
                        edit({
                          ...preset,
                          left_button: { ...preset.left_button, button_icon: item.toUpperCase() },
                        })
                      }
                    >
                      <Item name={item} size={25} />
                    </button>
                  ))}
                </div>
              </div>
            </>
          )}
          {step === 1 && (
            <>
              <p>
                Type a name in the highlighted field. Press <strong>Enter</strong> or select the paper to
                submit your answer.
              </p>
              <div className="lesson-response" role="status">
                {feedback?.status === "ok" ? (
                  <>
                    <Check size={17} />
                    {feedback.text}
                  </>
                ) : feedback ? (
                  <>{feedback.status === "cancel" ? "Cancelled." : feedback.text} Try another name.</>
                ) : (
                  <>
                    <Item name="paper" size={20} />
                    Your answer will appear here.
                  </>
                )}
              </div>
              <p>
                In Studio, <strong>Test prompt</strong> opens this preview full screen. Sample answers
                stay in your browser.
              </p>
            </>
          )}
          {last && file && (
            <>
              <p>
                Put the <strong>preset tag</strong> where the answer belongs. Once you install this
                preset, the plugin replaces the tag with the player’s reply.
              </p>
              <CommandExample preset={preset} feedback={feedback} />
              <p>
                Use <strong>Export</strong> to download your library as <code>presets.json</code>, or
                pair your server to publish.
              </p>
              <button
                type="button"
                className="lesson-download"
                onClick={() => downloadFile("presets.json", file)}
              >
                <Download size={16} /> Download this example
              </button>
            </>
          )}
        </div>
        <div className={"lesson-preview" + (step === 1 ? " testing" : "")} inert={step !== 1}>
          <PackProvider>
            <Stage
              p={preset}
              settings={{ scene: "alpine", zoom: 100, empty: false, resultItem: "paper" }}
              reset={0}
              answer={(value) => reply(sampleFeedback(preset, value))}
            />
          </PackProvider>
        </div>
      </div>
      <div className="lesson-footer">
        <span>Practice only. Your library stays unchanged.</span>
        <div>
          {step > 0 && (
            <button className="secondary" type="button" onClick={() => setStep(step - 1)}>
              <ArrowLeft size={16} /> Back
            </button>
          )}
          {last && fromHome ? (
            <a href="/studio/">
              Open Studio <ArrowRight size={16} />
            </a>
          ) : (
            <button
              className="primary"
              type="button"
              disabled={!!titleError}
              onClick={last ? close : () => setStep(step + 1)}
            >
              {last ? (
                <>
                  Finish <Check size={16} />
                </>
              ) : (
                <>
                  Next <ArrowRight size={16} />
                </>
              )}
            </button>
          )}
        </div>
      </div>
    </PreviewSession>
  );
}
