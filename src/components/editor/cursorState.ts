import type { EditorState } from "@codemirror/state";
import type { Node as ProseNode } from "@milkdown/kit/prose/model";
import type { Selection } from "@milkdown/kit/prose/state";
import { countNonWhitespaceCharacters } from "../../utils/text";
import type { EditorCursorState } from "./editorTypes";

export type ProseSelectionLike = Pick<Selection, "from" | "to"> & {
    head?: number;
    empty?: boolean;
    $to?: { parentOffset: number };
};

export function countChars(text: string): number {
    return [...text].length;
}

export function countNewlines(text: string): number {
    let count = 0;
    for (let i = 0; i < text.length; i += 1) {
        if (text.charCodeAt(i) === 10) count += 1;
    }
    return count;
}

export function sameCursorState(
    a: EditorCursorState | null,
    b: EditorCursorState | null,
): boolean {
    if (a === b) return true;
    if (!a || !b) return false;
    return (
        a.line === b.line &&
        a.column === b.column &&
        a.selectedLines === b.selectedLines &&
        a.selectedWords === b.selectedWords &&
        a.selectedChars === b.selectedChars &&
        a.allSelected === b.allSelected
    );
}

export function sourceCursorState(state: EditorState): EditorCursorState {
    const { head, from, to, empty } = state.selection.main;
    const headLine = state.doc.lineAt(head);
    const line = headLine.number;
    const column = countChars(state.sliceDoc(headLine.from, head)) + 1;
    if (empty) {
        return {
            line,
            column,
            selectedLines: 0,
            selectedWords: 0,
            selectedChars: 0,
            allSelected: false,
        };
    }
    const startLine = state.doc.lineAt(from);
    const endLine = state.doc.lineAt(to);
    const endsAtLineStart = endLine.number > startLine.number && endLine.from === to;
    const selectedLines = Math.max(
        1,
        endLine.number - startLine.number + (endsAtLineStart ? 0 : 1),
    );
    const selectedText = state.sliceDoc(from, to);
    const selectedWords = countNonWhitespaceCharacters(selectedText);
    const selectedChars = countChars(selectedText);
    const allSelected = from === 0 && to === state.doc.length;
    return { line, column, selectedLines, selectedWords, selectedChars, allSelected };
}

function proseLeafText(node: ProseNode): string {
    return node.type.name === "hardbreak" ? "\n" : "";
}

export function proseCursorState(
    doc: ProseNode,
    selection: ProseSelectionLike,
): EditorCursorState {
    const size = doc.content.size;
    const from = Math.max(0, Math.min(selection.from, size));
    const to = Math.max(from, Math.min(selection.to, size));
    const head = Math.max(0, Math.min(selection.head ?? to, size));

    const beforeHead = doc.textBetween(0, head, "\n", proseLeafText);
    const lastBreak = beforeHead.lastIndexOf("\n");
    const line = countNewlines(beforeHead) + 1;
    const column =
        countChars(lastBreak < 0 ? beforeHead : beforeHead.slice(lastBreak + 1)) + 1;

    const empty = selection.empty ?? from === to;
    if (empty) {
        return {
            line,
            column,
            selectedLines: 0,
            selectedWords: 0,
            selectedChars: 0,
            allSelected: false,
        };
    }

    const selected = doc.textBetween(from, to, "\n", proseLeafText);
    const selectedChars = countChars(selected);
    if (selectedChars === 0) {
        return {
            line,
            column,
            selectedLines: 0,
            selectedWords: 0,
            selectedChars: 0,
            allSelected: false,
        };
    }

    const selectedWords = countNonWhitespaceCharacters(selected);
    const allSelected = from === 0 && to === size;
    const startLine = countNewlines(doc.textBetween(0, from, "\n", proseLeafText)) + 1;
    const endLine = countNewlines(doc.textBetween(0, to, "\n", proseLeafText)) + 1;
    const endsAtLineStart =
        endLine > startLine && to < size && selection.$to?.parentOffset === 0;
    const selectedLines = Math.max(1, endLine - startLine + (endsAtLineStart ? 0 : 1));
    return { line, column, selectedLines, selectedWords, selectedChars, allSelected };
}
