import { EditorView, gutter, GutterMarker } from "@codemirror/view";
import { HighlightStyle, syntaxHighlighting } from "@codemirror/language";
import type { Extension } from "@codemirror/state";
import { tags as t } from "@lezer/highlight";
import type { VcsMarks } from "./vcsMarks";

export type { VcsMarks };

/**
 * CodeMirror dressed as Android Studio's Islands Dark editor. Every value is
 * from the IDE's own scheme (IslandSchemeDark.xml / Darcula parent).
 */
const MONO = '"JetBrains Mono Variable", "JetBrains Mono", ui-monospace, monospace';

const chrome = EditorView.theme(
  {
    "&": { backgroundColor: "#191a1c", color: "#bcbec4", height: "100%", fontSize: "13px" },
    ".cm-scroller": { fontFamily: MONO, lineHeight: "20px" },
    ".cm-content": { caretColor: "#ced0d6", padding: "4px 0" },
    ".cm-cursor, .cm-dropCursor": { borderLeftColor: "#ced0d6", borderLeftWidth: "2px" },
    ".cm-activeLine": { backgroundColor: "#1f2024" },
    ".cm-gutters": { backgroundColor: "#191a1c", color: "#4b5059", border: "none" },
    ".cm-activeLineGutter": { backgroundColor: "transparent", color: "#a1a3ab" },
    ".cm-lineNumbers .cm-gutterElement": { padding: "0 6px 0 14px", minWidth: "40px" },
    ".cm-foldGutter .cm-gutterElement": { color: "#6f737a", padding: "0 2px" },
    "&.cm-focused .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection": {
      backgroundColor: "#214283",
    },
    ".cm-selectionMatch": { backgroundColor: "#373b39" },
    "&.cm-focused .cm-matchingBracket": { backgroundColor: "#43454a", color: "inherit" },
    ".cm-searchMatch": { backgroundColor: "#114957", outline: "1px solid #165e70" },
    ".cm-searchMatch.cm-searchMatch-selected": { backgroundColor: "#1f6b7a" },
    ".cm-tooltip, .cm-panels": {
      backgroundColor: "#2b2d30",
      color: "#dfe1e5",
      border: "1px solid #43454a",
    },
    ".cm-panels.cm-panels-top": { borderBottom: "1px solid #26282c" },
    ".cm-panel input, .cm-panel button": { fontFamily: "inherit" },
    ".cm-tooltip-autocomplete > ul > li[aria-selected]": { backgroundColor: "#2e436e" },
    ".cm-foldPlaceholder": { backgroundColor: "#2b2d30", border: "none", color: "#9fa2a8" },
    // VCS change bars, left of the line numbers like the IDE.
    ".cm-vcs-gutter": { width: "6px" },
    ".cm-vcs-gutter .cm-gutterElement": { padding: "0" },
    ".cm-vcs-a, .cm-vcs-m": {
      width: "4px",
      height: "100%",
      marginLeft: "2px",
      borderRadius: "1px",
    },
    ".cm-vcs-a": { backgroundColor: "#549159" },
    ".cm-vcs-m": { backgroundColor: "#375fad" },
    ".cm-vcs-d": {
      width: 0,
      height: 0,
      marginTop: "14px",
      marginLeft: "1px",
      borderTop: "4px solid transparent",
      borderBottom: "4px solid transparent",
      borderLeft: "6px solid #868a91",
    },
  },
  { dark: true },
);

const syntax = HighlightStyle.define([
  {
    tag: [
      t.keyword,
      t.modifier,
      t.controlKeyword,
      t.definitionKeyword,
      t.operatorKeyword,
      t.moduleKeyword,
      t.self,
      t.null,
      t.bool,
      t.atom,
    ],
    color: "#cf8e6d",
  },
  { tag: [t.string, t.special(t.string), t.character, t.attributeValue], color: "#6aab73" },
  { tag: t.escape, color: "#cf8e6d" },
  { tag: t.regexp, color: "#42c3d4" },
  { tag: [t.number, t.integer, t.float], color: "#2aacb8" },
  { tag: [t.comment, t.lineComment, t.blockComment], color: "#7a7e85" },
  { tag: t.docComment, color: "#5f826b", fontStyle: "italic" },
  {
    tag: [t.function(t.definition(t.variableName)), t.function(t.definition(t.propertyName))],
    color: "#56a8f5",
  },
  { tag: [t.meta, t.annotation], color: "#b3ae60" },
  { tag: [t.propertyName, t.special(t.variableName)], color: "#c77dbb" },
  {
    tag: [t.constant(t.variableName), t.standard(t.variableName)],
    color: "#c77dbb",
    fontStyle: "italic",
  },
  { tag: [t.typeName, t.className, t.namespace], color: "#bcbec4" },
  { tag: [t.tagName, t.angleBracket], color: "#d5b778" },
  { tag: t.attributeName, color: "#bcbec4" },
  { tag: t.labelName, color: "#32b8af" },
  { tag: t.heading, color: "#cf8e6d", fontWeight: "bold" },
  { tag: [t.link, t.url], color: "#56a8f5", textDecoration: "underline" },
  { tag: t.emphasis, fontStyle: "italic" },
  { tag: t.strong, fontWeight: "bold" },
  { tag: t.invalid, color: "#f75464" },
]);

export const androidStudioTheme: Extension = [chrome, syntaxHighlighting(syntax)];

class Bar extends GutterMarker {
  constructor(readonly kind: "a" | "m" | "d") {
    super();
  }
  override eq(other: Bar) {
    return other.kind === this.kind;
  }
  override toDOM() {
    const el = document.createElement("div");
    el.className = `cm-vcs-${this.kind}`;
    return el;
  }
}
const BARS = { a: new Bar("a"), m: new Bar("m"), d: new Bar("d") };

/** Change bars in the gutter. `all` marks every line added (a new file). */
export function vcsGutter(marks: VcsMarks | "all"): Extension {
  return gutter({
    class: "cm-vcs-gutter",
    lineMarker(view, line) {
      if (marks === "all") return BARS.a;
      const kind = marks.get(view.state.doc.lineAt(line.from).number);
      return kind ? BARS[kind] : null;
    },
  });
}
