import type { MermaidDiagramSnapshot } from "./mermaidPreview";

export type EditorMode = "wysiwyg" | "source";

export type EditorCursorState = {
    line: number;
    column: number;
    selectedLines: number;
    selectedWords: number;
    selectedChars: number;
    allSelected: boolean;
};

export type EditorCommand =
    | { name: "undo" | "redo" | "selectAll" }
    | { name: "heading"; level: 0 | 1 | 2 | 3 | 4 | 5 | 6 }
    | {
          name:
              | "bold"
              | "italic"
              | "strike"
              | "code"
              | "blockQuote"
              | "bulletList"
              | "orderedList"
              | "taskList"
              | "indent"
              | "outdent"
              | "hr"
              | "codeBlock"
              | "table";
      };

export type MoraEditorHandle = {
    findText(query: string, occurrence?: number): boolean;
    focus(): void;
    getSelectedText(): string;
    replaceSelection(text: string): void;
    moveCursor(position: "start" | "end"): void;
    execute(command: EditorCommand): void;
    scrollToHeading(text: string): boolean;
    whenReady(): Promise<void>;
    whenSettled(): Promise<void>;
    captureMermaidSources(): Promise<string[]>;
    getMermaidDiagrams(sources?: readonly string[]): Promise<MermaidDiagramSnapshot[]>;
    cancelAi(): void;
    releaseDocument(documentId: string): void;
};

export type ImageUploadHandler = (file: File) => Promise<string>;
