import { useState } from "react";
import {
  ChevronDown,
  CloudUpload,
  FileClock,
  RefreshCw,
  ShieldAlert,
  Server,
  TriangleAlert,
} from "lucide-react";
import { Modal } from "../components/Controls";
import { Confirm } from "../components/Dialogs";
import { isPrompt, type Library, type Preset } from "../model";
import type { Problem } from "../validation";
import { changes, fields, merge, type Change, type Changes, type Resolution } from "./changes";
import { Command, Message, PairDialog, Remaining, SessionDialog } from "./ConnectionUi";
import type { Studio } from "./useStudio";

type Props = {
  live: Studio;
  lib: Library;
  problems: Problem[];
  fix: (index: number) => void;
  exportDraft: () => void;
};

function ActionContext({ item }: { item: Preset }) {
  if (isPrompt(item)) return null;
  const commands =
    item.type === "post_command"
      ? [item]
      : item.type === "approval_gate"
        ? [item.on_deny]
        : [item.if_true, item.if_false];
  return commands.map(
    (command, i) =>
      command && (
        <div key={i} className="action-context">
          <span className={command.execute_as === "console" ? "warn" : ""}>
            Runs as {command.execute_as}
          </span>
          <code>{command.command}</code>
        </div>
      ),
  );
}

function EntryChanges({ item, expanded = false }: { item: Change; expanded?: boolean }) {
  const [visible, show] = useState(expanded);
  const kind = !item.before ? "Added" : !item.after ? "Removed" : "Edited";
  return (
    <div className="diff-entry">
      <button className="diff-toggle" aria-expanded={visible} onClick={() => show(!visible)}>
        <ChevronDown size={15} />
        <code>{item.id || "Untitled"}</code>
        <span className={kind}>{kind}</span>
      </button>
      {visible && (
        <div className="diff-content">
          {item.after && <ActionContext item={item.after} />}
          {fields(item).map(({ name, before, after }) => (
            <div className="diff-field" key={name}>
              <span>{name}</span>
              {before !== undefined && (
                <pre className="diff-old">
                  <span>−</span>
                  <code>{before}</code>
                </pre>
              )}
              {after !== undefined && (
                <pre className="diff-new">
                  <span>+</span>
                  <code>{after}</code>
                </pre>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function ChangeList({ delta }: { delta: Changes }) {
  return (
    <div className="diff-list">
      {delta.entries.map((item, i) => (
        <EntryChanges
          key={item.id + "-" + i}
          item={item}
          expanded={
            delta.entries.length <= 3 ||
            !!(item.after && !isPrompt(item.after)) ||
            !!(item.before && !isPrompt(item.before))
          }
        />
      ))}
      {delta.reordered && <p>Preset order changed</p>}
      {delta.metadata && <p>File metadata changed</p>}
    </div>
  );
}

function Review({ live, lib, problems, fix }: Props) {
  const { base, delta, phase } = live;
  if (!base || !delta) return null;
  const staged = phase === "reviewing";
  const needsApproval = delta.actions || base.pendingActions;
  return (
    <Modal
      name={
        live.stale ? "The server file changed" : staged ? "Approve action changes" : "Review changes"
      }
      wide
      className="review-modal"
      busy={live.busy}
      close={live.close}
    >
      {live.stale ? (
        <>
          <p className="description">
            A newer copy of presets.json is on the server. Check it before publishing. Your edits will
            stay in this tab.
          </p>
          <Message text={live.error} />
          <div className="modal-footer">
            <button className="secondary" onClick={live.close} disabled={live.busy}>
              Back to editor
            </button>
            <button className="primary" onClick={live.refresh} disabled={live.busy}>
              <RefreshCw size={15} />
              {live.busy ? "Checking…" : "Compare server copy"}
            </button>
          </div>
        </>
      ) : (
        <>
          <div className="review-target">
            <Server size={16} />
            <strong>{base.server}</strong>
            <code title="Server ID in your console">#{base.instance.slice(0, 8)}</code>
            <span>
              {delta.count} {delta.count === 1 ? "change" : "changes"}
            </span>
          </div>
          {problems.length > 0 && (
            <div className="problems" role="alert">
              {problems.slice(0, 4).map((problem, i) => (
                <button key={i} onClick={() => fix(problem.index)}>
                  <TriangleAlert size={15} />
                  {problem.message}
                </button>
              ))}
            </div>
          )}
          {(needsApproval || staged) && (
            <div className="live-message caution">
              <ShieldAlert size={17} />
              <p>
                {base.pendingActions
                  ? "Actions on disk differ from the ones currently running. Publishing also activates the actions below. "
                  : "Commands and approval gates can affect server permissions. "}
                {staged
                  ? "Review the changes and match the revision in your console before approving."
                  : "These edits need a second check in the server console."}
              </p>
            </div>
          )}
          {base.pendingActions && (
            <details className="pending-actions">
              <summary>
                Actions after publishing ({lib.entries.filter((p) => !isPrompt(p)).length})
              </summary>
              {lib.entries
                .filter((p) => !isPrompt(p))
                .map((item, i) => (
                  <EntryChanges key={i} item={{ id: item.id, after: item }} expanded />
                ))}
            </details>
          )}
          <ChangeList delta={delta} />
          <Message text={live.error} />
          {staged ? (
            <>
              <div className="command-label">
                Apply revision {live.reviewRevision} <Remaining until={live.reviewUntil} />
              </div>
              <Command command={"cmdp studio apply " + live.code} />
            </>
          ) : (
            <p className="security-note">
              <FileClock size={15} />
              New prompts will use these presets immediately. The server keeps a backup of the previous
              file.
            </p>
          )}
          <div className="modal-footer">
            <button className="secondary" onClick={live.close} disabled={live.busy}>
              {staged ? "Cancel request" : "Back to editor"}
            </button>
            {!staged && (
              <button
                className="primary"
                disabled={live.busy || !!problems.length || !live.dirty}
                onClick={live.publish}
              >
                <CloudUpload size={16} />
                {live.busy ? "Checking…" : needsApproval ? "Request approval" : "Publish changes"}
              </button>
            )}
          </div>
        </>
      )}
    </Modal>
  );
}

function Sync({ live, lib, exportDraft }: Props) {
  const [choices, choose] = useState(new Map<string, Resolution>());
  if (!live.base || !live.latest) return null;
  const latest = live.latest.lib;
  const result = merge(live.base.lib, lib, latest, choices);
  const invalid = new Set(lib.entries.map((p) => p.id)).size !== lib.entries.length;
  const serverChanges = changes(live.base.lib, latest);
  const different = live.base.instance !== live.latest.instance;
  return (
    <Modal name="Compare with server" wide className="review-modal" close={live.close}>
      {different && (
        <div className="live-message caution">
          <ShieldAlert size={17} />
          <p>
            This link belongs to a different server or a restarted plugin. Your draft came from{" "}
            <code>#{live.base.instance.slice(0, 8)}</code>. Check the new server ID{" "}
            <code>#{live.latest.instance.slice(0, 8)}</code> in the {live.latest.server} console before
            combining drafts.
          </p>
        </div>
      )}
      {invalid ? (
        <Message text="Fix duplicate IDs in your draft before combining changes." />
      ) : result.conflicts.length ? (
        <>
          <p className="description">
            Both copies changed these presets. Choose which version to keep for each one. All other edits
            will be combined.
          </p>
          <div className="diff-list">
            {result.conflicts.map((item) => (
              <div key={item.id}>
                <EntryChanges item={item} expanded />
                <div className="resolve-choice">
                  <button
                    aria-pressed={choices.get(item.id) === "server"}
                    onClick={() => choose(new Map(choices).set(item.id, "server"))}
                  >
                    − Keep server
                  </button>
                  <button
                    aria-pressed={choices.get(item.id) === "draft"}
                    onClick={() => choose(new Map(choices).set(item.id, "draft"))}
                  >
                    + Keep draft
                  </button>
                </div>
              </div>
            ))}
          </div>
        </>
      ) : (
        <>
          <p className="description">
            {serverChanges.count
              ? "These server changes can be combined with your draft. You’ll get another review before publishing."
              : "The server file was rewritten with the same presets. Continue editing from the new revision."}
          </p>
          {serverChanges.count > 0 && <ChangeList delta={serverChanges} />}
        </>
      )}
      <div className="modal-footer">
        <button type="button" className="secondary" onClick={exportDraft}>
          Export draft
        </button>
        <button
          type="button"
          className="primary"
          disabled={result.unresolved || invalid}
          onClick={() => live.resolve(result.lib)}
        >
          Update draft
        </button>
      </div>
    </Modal>
  );
}

export function ServerDialogs(props: Props) {
  const { live, exportDraft } = props;
  switch (live.panel) {
    case "pair":
      return <PairDialog live={live} />;
    case "session":
      return <SessionDialog live={live} />;
    case "review":
      return <Review {...props} />;
    case "sync":
      return <Sync {...props} />;
    case "restore":
      return (
        <Confirm
          name="Restore previous draft?"
          description="Replace your draft with the presets from before your last publish. You can undo this. The server won’t change until you publish."
          close={live.close}
          done={live.restore}
          button="Restore draft"
        />
      );
    case "disconnect":
      return (
        <Modal
          name="Leave unpublished edits?"
          className="connection-modal"
          close={live.close}
          description="This server draft only lives in this tab. Leaving will discard it and return to your local library."
        >
          <div className="modal-footer">
            <button className="secondary" onClick={exportDraft}>
              Export draft
            </button>
            <button className="destructive" onClick={live.disconnect}>
              Discard and leave
            </button>
          </div>
        </Modal>
      );
    default:
      return null;
  }
}
