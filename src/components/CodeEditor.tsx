import { useLayoutEffect, useRef } from "react";
import { EditorView, lineNumbers, highlightActiveLine, drawSelection, keymap } from "@codemirror/view";
import { EditorState } from "@codemirror/state";
import {
  bracketMatching,
  syntaxHighlighting,
  HighlightStyle,
  indentOnInput,
} from "@codemirror/language";
import { defaultKeymap, history, historyKeymap, indentWithTab } from "@codemirror/commands";
import { yaml } from "@codemirror/lang-yaml";
import { json } from "@codemirror/lang-json";
import { tags } from "@lezer/highlight";

const colors = HighlightStyle.define([
  { tag: tags.comment, color: "#9099a6" },
  { tag: tags.propertyName, color: "#a6caff" },
  { tag: tags.string, color: "#9ee6bd" },
  { tag: [tags.number, tags.bool, tags.null], color: "#ffc485" },
  { tag: [tags.punctuation, tags.separator], color: "#aeb7c6" },
]);
const theme = EditorView.theme(
  {
    "&": { height: "100%", color: "#ced3dc", backgroundColor: "transparent", fontSize: "13px" },
    "&.cm-focused": { outline: "none" },
    ".cm-content": {
      padding: "14px 0",
      fontFamily: "var(--mono)",
      lineHeight: "1.75",
      caretColor: "#b9f6ce",
    },
    ".cm-line": { padding: "0 16px" },
    ".cm-scroller": { overflow: "auto", fontFamily: "var(--mono)", lineHeight: "1.75" },
    ".cm-gutters": {
      padding: "0 5px 0 9px",
      backgroundColor: "transparent",
      color: "#656e7b",
      borderRight: "1px solid var(--line)",
    },
    ".cm-activeLine": { backgroundColor: "#ffffff05" },
    ".cm-cursor": { borderLeftColor: "#65f3ae" },
    "&.cm-focused .cm-selectionBackground, .cm-selectionBackground, ::selection": {
      backgroundColor: "#2b4b47",
    },
  },
  { dark: true },
);

export default function CodeEditor({
  initial,
  change,
  label,
  readOnly = false,
  format = "json",
  startLine,
  problem,
}: {
  initial: string;
  change?: (v: string) => void;
  label: string;
  readOnly?: boolean;
  format?: "json" | "yaml";
  startLine?: number;
  problem?: { line: number; col: number };
}) {
  const ref = useRef<HTMLDivElement>(null);
  const editor = useRef<EditorView>(null);
  const callback = useRef(change);
  callback.current = change;
  useLayoutEffect(() => {
    if (!ref.current) return;
    const crlf = initial.includes("\r\n");
    const view = new EditorView({
      parent: ref.current,
      doc: initial,
      extensions: [
        lineNumbers(),
        history(),
        drawSelection(),
        bracketMatching(),
        indentOnInput(),
        format === "yaml" ? yaml() : json(),
        syntaxHighlighting(colors),
        EditorView.lineWrapping,
        theme,
        highlightActiveLine(),
        keymap.of([...defaultKeymap, ...historyKeymap, indentWithTab]),
        EditorView.contentAttributes.of({
          "aria-label": label,
          spellcheck: "false",
          "data-code": "true",
        }),
        EditorState.readOnly.of(readOnly),
        EditorView.editable.of(!readOnly),
        EditorView.updateListener.of((update) => {
          if (update.docChanged) {
            const content = update.state.doc.toString();
            callback.current?.(crlf ? content.replaceAll("\n", "\r\n") : content);
          }
        }),
      ],
    });
    if (startLine && startLine > 1) {
      const anchor = view.state.doc.line(Math.min(startLine, view.state.doc.lines)).from;
      view.dispatch({
        selection: { anchor },
        effects: EditorView.scrollIntoView(anchor, { y: "start", yMargin: 92 }),
      });
    }
    editor.current = view;
    return () => {
      view.destroy();
      editor.current = null;
    };
  }, [initial, label, readOnly, format, startLine]);
  useLayoutEffect(() => {
    const view = editor.current;
    if (!view || !problem) return;
    const line = view.state.doc.line(Math.min(problem.line, view.state.doc.lines));
    const anchor = Math.min(line.to, line.from + problem.col - 1);
    view.dispatch({
      selection: { anchor },
      effects: EditorView.scrollIntoView(anchor, { y: "center" }),
    });
    view.focus();
  }, [problem]);
  return <div className="code-editor" ref={ref} />;
}
