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
import { json } from "@codemirror/lang-json";
import { tags } from "@lezer/highlight";

const colors = HighlightStyle.define([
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
}: {
  initial: string;
  change?: (v: string) => void;
  label: string;
  readOnly?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const callback = useRef(change);
  callback.current = change;
  useLayoutEffect(() => {
    if (!ref.current) return;
    const view = new EditorView({
      parent: ref.current,
      doc: initial,
      extensions: [
        lineNumbers(),
        history(),
        drawSelection(),
        bracketMatching(),
        indentOnInput(),
        json(),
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
          if (update.docChanged) callback.current?.(update.state.doc.toString());
        }),
      ],
    });
    return () => view.destroy();
  }, [initial, label, readOnly]);
  return <div className="code-editor" ref={ref} />;
}
