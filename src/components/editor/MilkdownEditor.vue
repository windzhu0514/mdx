<template>
    <div
        ref="editorElement"
        class="milkdown-editor"
        :class="{ 'milkdown-editor--hide-top-bar': !showTopBar }"
        @click="handleEditorClick"
        @keydown="handleEditorKeydown"
    ></div>
</template>

<script setup lang="ts">
import { textMatches, visibleSearchOccurrence } from "../../utils/reviewText";
import { locale, t } from "../../i18n";

import {
    LanguageDescription,
    LanguageSupport,
    StreamLanguage,
} from "@codemirror/language";
import { languages as codeLanguages } from "@codemirror/language-data";
import {
    aiLanguageConfig,
    applyEditorLanguage,
    editorLanguageConfig,
} from "./editorLocale";
import { Crepe } from "@milkdown/crepe";
import type { AIProvider } from "@milkdown/crepe/feature/ai";
import mermaid from "mermaid";
import "@milkdown/crepe/theme/common/style.css";
import "@milkdown/crepe/theme/frame.css";
import {
    commandsCtx,
    editorViewCtx,
    parserCtx,
    remarkCtx,
    serializerCtx,
} from "@milkdown/kit/core";
import type { Ctx } from "@milkdown/kit/ctx";
import type { Node as ProseNode } from "@milkdown/kit/prose/model";
import {
    createCodeBlockCommand,
    insertHrCommand,
    liftListItemCommand,
    sinkListItemCommand,
    toggleEmphasisCommand,
    toggleInlineCodeCommand,
    toggleStrongCommand,
    turnIntoTextCommand,
    wrapInBlockquoteCommand,
    wrapInBulletListCommand,
    wrapInHeadingCommand,
    wrapInOrderedListCommand,
} from "@milkdown/kit/preset/commonmark";
import { insertTableCommand, toggleStrikethroughCommand } from "@milkdown/kit/preset/gfm";
import { redo, undo } from "@milkdown/kit/prose/history";
import { selectAll } from "@milkdown/kit/prose/commands";
import { EditorState, Selection, TextSelection } from "@milkdown/kit/prose/state";
import { getMarkdown, replaceAll, replaceRange } from "@milkdown/kit/utils";
import { onBeforeUnmount, onMounted, ref, watch } from "vue";
import { useScrollActivity } from "../../composables/useScrollActivity";
import type {
    EditorCommand,
    EditorCursorState,
    ImageUploadHandler,
    MoraEditorHandle,
} from "./editorTypes";
import { proseCursorState, sameCursorState } from "./cursorState";
import {
    createMermaidPreview,
    renderMermaidForExport,
    type MermaidDiagramSnapshot,
    type MermaidViewerRequest,
} from "./mermaidPreview";
import { normalizeMarkdownHeadingText } from "../../utils/text";

const mermaidLanguage = LanguageDescription.of({
    name: "Mermaid",
    support: new LanguageSupport(
        StreamLanguage.define<null>({
            startState: () => null,
            token: (stream) => {
                stream.skipToEnd();
                return null;
            },
        }),
    ),
});
const mermaidLanguageInsertionIndex = codeLanguages.findIndex(
    ({ name }) =>
        name.localeCompare(mermaidLanguage.name, "en", { sensitivity: "base" }) > 0,
);
const codeBlockLanguages =
    mermaidLanguageInsertionIndex === -1
        ? [...codeLanguages, mermaidLanguage]
        : [
              ...codeLanguages.slice(0, mermaidLanguageInsertionIndex),
              mermaidLanguage,
              ...codeLanguages.slice(mermaidLanguageInsertionIndex),
          ];

const props = defineProps<{
    documentId: string;
    modelValue: string;
    showTopBar?: boolean;
    readonly?: boolean;
    uploadImage?: ImageUploadHandler;
    aiProvider?: AIProvider;
}>();

const emit = defineEmits<{
    "update:modelValue": [markdown: string];
    "cursor-change": [cursor: EditorCursorState];
    "ai-error": [message: string];
    "open-mermaid": [request: MermaidViewerRequest];
}>();
const renderMermaidPreview = createMermaidPreview(mermaid, (request) =>
    emit("open-mermaid", request),
);

const editorElement = ref<HTMLDivElement>();
useScrollActivity(editorElement);

let crepe: Crepe | undefined;
let currentMarkdown = props.modelValue;
let syncedDoc: ProseNode | undefined;
let activeDocumentId = props.documentId;
let disposed = false;
let ready = false;
let readiness: Promise<void> = Promise.resolve();
const states = new Map<
    string,
    { state: EditorState; scrollTop: number; markdown: string }
>();
let pendingReleasedDocumentId: string | null = null;
let lastCursor: EditorCursorState | null = null;

function emitCursorState(doc: ProseNode, selection: Selection): void {
    const next = proseCursorState(doc, selection);
    if (sameCursorState(lastCursor, next)) return;
    lastCursor = next;
    emit("cursor-change", next);
}

function reportLifecycleError(operation: string, error: unknown): void {
    console.error(t(`Crepe ${operation}失败`, `Crepe ${operation} failed`), error);
}

function publishEditorChange(ctx: Ctx): void {
    const state = ctx.get(editorViewCtx).state;
    const doc = state.doc;
    if (syncedDoc?.eq(doc)) return;
    syncedDoc = doc;
    const markdown = ctx.get(serializerCtx)(doc);
    if (pendingReleasedDocumentId === activeDocumentId) {
        pendingReleasedDocumentId = null;
    }
    currentMarkdown = markdown;
    if (markdown !== props.modelValue) emit("update:modelValue", markdown);
    emitCursorState(doc, state.selection);
}

function cancelAi(): void {
    if (!props.aiProvider || !crepe || !ready || disposed) return;
    crepe.editor.action((ctx) => {
        ctx.get(commandsCtx).call("AbortAI", { keep: false });
    });
}

function createState(ctx: Ctx, markdownValue: string, current: EditorState): EditorState {
    return EditorState.create({
        schema: current.schema,
        doc: ctx.get(parserCtx)(markdownValue),
        plugins: current.plugins,
    });
}

function applyExternalMarkdown(markdownValue: string): void {
    if (!crepe || !ready || disposed || markdownValue === currentMarkdown) return;
    crepe.editor.action((ctx) => {
        replaceAll(markdownValue)(ctx);
        const { doc, selection } = ctx.get(editorViewCtx).state;
        syncedDoc = doc;
        emitCursorState(doc, selection);
    });
    currentMarkdown = markdownValue;
}

function replaceActiveState(markdownValue: string): void {
    if (!crepe || !ready || disposed) return;
    cancelAi();
    crepe.editor.action((ctx) => {
        const view = ctx.get(editorViewCtx);
        view.updateState(createState(ctx, markdownValue, view.state));
        syncedDoc = view.state.doc;
        if (editorElement.value) {
            editorElement.value.scrollTop = 0;
        }
        emitCursorState(view.state.doc, view.state.selection);
    });
    currentMarkdown = markdownValue;
    crepe.setReadonly(Boolean(props.readonly));
}

function switchDocument(nextId: string, markdownValue: string): void {
    if (!crepe || !ready || disposed) return;
    if (nextId === activeDocumentId) {
        if (pendingReleasedDocumentId === nextId) {
            replaceActiveState(markdownValue);
            pendingReleasedDocumentId = null;
            return;
        }
        applyExternalMarkdown(markdownValue);
        return;
    }

    cancelAi();
    crepe.editor.action((ctx) => {
        const view = ctx.get(editorViewCtx);
        if (pendingReleasedDocumentId !== activeDocumentId) {
            states.set(activeDocumentId, {
                state: view.state,
                scrollTop: editorElement.value?.scrollTop ?? 0,
                markdown: currentMarkdown,
            });
        }
        pendingReleasedDocumentId = null;
        const stored = states.get(nextId);
        const cached = stored?.markdown === markdownValue ? stored : undefined;
        if (stored && !cached) {
            states.delete(nextId);
        }
        const nextState = cached?.state ?? createState(ctx, markdownValue, view.state);
        view.updateState(nextState);
        syncedDoc = view.state.doc;
        if (editorElement.value) {
            editorElement.value.scrollTop = cached?.scrollTop ?? 0;
        }
        emitCursorState(view.state.doc, view.state.selection);
    });
    activeDocumentId = nextId;
    currentMarkdown = markdownValue;
    crepe.setReadonly(Boolean(props.readonly));
}

function releaseDocument(documentId: string): void {
    states.delete(documentId);
    if (documentId !== activeDocumentId) return;
    pendingReleasedDocumentId = documentId;
    replaceActiveState(props.modelValue);
}

onMounted(() => {
    if (!editorElement.value) return;

    const features = {
        [Crepe.Feature.TopBar]: true,
        [Crepe.Feature.AI]: props.aiProvider ? true : false,
    };
    const languageConfig = editorLanguageConfig();
    const featureConfigs = {
        ...languageConfig,
        [Crepe.Feature.Placeholder]: {
            text: t("开始写作…", "Start writing…"),
        },
        [Crepe.Feature.CodeMirror]: {
            ...languageConfig[Crepe.Feature.CodeMirror],
            languages: codeBlockLanguages,
            renderPreview: renderMermaidPreview,
            previewOnlyByDefault: true,
        },
        [Crepe.Feature.ImageBlock]: {
            ...languageConfig[Crepe.Feature.ImageBlock],
            onUpload: async (file: File) => {
                if (!props.uploadImage)
                    throw new Error(t("图片上传不可用", "Image upload unavailable"));
                return props.uploadImage(file);
            },
        },
        ...(props.aiProvider
            ? {
                  [Crepe.Feature.AI]: {
                      ...aiLanguageConfig(),
                      provider: props.aiProvider,
                      diffReviewOnEnd: true,
                      onError: (error: Error) => emit("ai-error", error.message),
                  },
              }
            : {}),
    };

    const instance = new Crepe({
        root: editorElement.value,
        defaultValue: props.modelValue,
        features,
        featureConfigs,
    });
    instance.editor.config(applyEditorLanguage);
    crepe = instance;
    disposed = false;
    ready = false;
    instance.on((listener) => {
        listener.updated((ctx) => {
            if (!ready || disposed || crepe !== instance) return;
            // The debounced callback can outlive its transaction. Read the current view.
            publishEditorChange(ctx);
        });
        listener.selectionUpdated?.((ctx, selection) => {
            if (!ready || disposed || crepe !== instance) return;
            const doc = selection.$head?.doc ?? ctx.get(editorViewCtx).state.doc;
            emitCursorState(doc, selection);
        });
    });
    instance.setReadonly(Boolean(props.readonly));
    readiness = instance.create().then(() => {
        if (disposed || crepe !== instance) return;

        ready = true;
        syncedDoc = instance.editor.action((ctx) => ctx.get(editorViewCtx).state.doc);
        instance.setReadonly(Boolean(props.readonly));
        switchDocument(props.documentId, props.modelValue);
        instance.editor.action((ctx) => {
            const { doc, selection } = ctx.get(editorViewCtx).state;
            emitCursorState(doc, selection);
        });
    });
    void readiness.catch((error: unknown) => {
        reportLifecycleError("初始化", error);
    });
});

watch(
    () => [props.documentId, props.modelValue] as const,
    ([documentId, markdownValue]) => {
        switchDocument(documentId, markdownValue);
    },
);

watch(
    () => props.readonly,
    (readonly) => {
        if (!crepe || !ready || disposed) return;
        crepe.setReadonly(Boolean(readonly));
        if (!readonly) {
            crepe.editor.action((ctx) => {
                // Crepe 7.21.3 stops rendering TopBar in readonly mode. Recreate plugin views
                // with the existing plugins so ProseMirror retains the document and history.
                publishEditorChange(ctx);
                const view = ctx.get(editorViewCtx);
                view.updateState(view.state.reconfigure({ plugins: view.state.plugins }));
            });
        }
    },
);

watch(locale, () => {
    if (!crepe || !ready || disposed) return;
    crepe.editor.action((ctx) => {
        applyEditorLanguage(ctx);
        const view = ctx.get(editorViewCtx);
        view.updateState(view.state);
    });
});

onBeforeUnmount(() => {
    renderMermaidPreview.dispose();
    const instance = crepe;
    if (!instance || disposed) return;

    disposed = true;
    ready = false;
    crepe = undefined;
    states.clear();
    pendingReleasedDocumentId = null;
    lastCursor = null;
    void readiness
        .then(
            async () => instance.destroy(),
            async () => instance.destroy(),
        )
        .catch((error: unknown) => {
            reportLifecycleError("销毁", error);
        });
});

function focus(): void {
    if (!crepe || !ready || disposed) return;
    crepe.editor.action((ctx) => {
        ctx.get(editorViewCtx).focus();
    });
}

function getSelectedText(): string {
    if (!crepe || !ready || disposed) return "";

    return crepe.editor.action((ctx) => {
        const view = ctx.get(editorViewCtx);
        const { from, to } = view.state.selection;
        return view.state.doc.textBetween(from, to, "\n");
    });
}

function replaceSelection(text: string): void {
    if (!crepe || !ready || disposed) return;
    crepe.editor.action((ctx) => {
        const view = ctx.get(editorViewCtx);
        const { from, to } = view.state.selection;
        view.dispatch(view.state.tr.insertText(text, from, to));
    });
}

function moveCursor(position: "start" | "end"): void {
    if (!crepe || !ready || disposed) return;
    crepe.editor.action((ctx) => {
        const view = ctx.get(editorViewCtx);
        const selection =
            position === "start"
                ? Selection.atStart(view.state.doc)
                : Selection.atEnd(view.state.doc);
        view.dispatch(view.state.tr.setSelection(selection));
    });
}

function findText(query: string, occurrence = 0): boolean {
    if (!crepe || !ready || disposed) return false;
    return crepe.editor.action((ctx) => {
        const view = ctx.get(editorViewCtx);
        const visibleOccurrence = visibleSearchOccurrence(
            props.modelValue,
            query,
            occurrence,
            ctx.get(remarkCtx).parse(props.modelValue),
        );
        if (visibleOccurrence === null) return false;
        const ranges: { from: number; to: number }[] = [];
        view.state.doc.descendants((node, pos) => {
            if (!node.isTextblock) return;
            let text = "";
            const positions: number[] = [];
            node.descendants((child, offset) => {
                if (child.isText) {
                    const value = child.text ?? "";
                    for (let i = 0; i < value.length; i++)
                        positions.push(pos + 1 + offset + i);
                    text += value;
                } else if (child.isLeaf) {
                    text += "\n";
                    positions.push(pos + 1 + offset);
                }
            });
            for (const m of textMatches(text, query))
                ranges.push({ from: positions[m.from]!, to: positions[m.to - 1]! + 1 });
            return false;
        });
        const match = ranges[visibleOccurrence];
        if (!match) return false;
        view.dispatch(
            view.state.tr
                .setSelection(TextSelection.create(view.state.doc, match.from, match.to))
                .scrollIntoView(),
        );
        view.focus();
        return true;
    });
}

function scrollToHeading(text: string): boolean {
    const scroller = editorElement.value;
    if (!crepe || !ready || disposed || !scroller) return false;

    return crepe.editor.action((ctx) => {
        const view = ctx.get(editorViewCtx);
        let headingPosition: number | undefined;
        view.state.doc.descendants((node, position) => {
            if (
                headingPosition === undefined &&
                node.type.name === "heading" &&
                normalizeMarkdownHeadingText(node.textContent) ===
                    normalizeMarkdownHeadingText(text)
            ) {
                headingPosition = position + 1;
            }
            return headingPosition === undefined;
        });
        if (headingPosition === undefined) return false;

        const scrollerTop = scroller.getBoundingClientRect().top;
        const headingTop = view.coordsAtPos(headingPosition).top;
        let inset = 12;
        if (props.showTopBar && !props.readonly) {
            const firstCursor = Selection.atStart(view.state.doc).from;
            const documentTop =
                view.coordsAtPos(firstCursor).top - scrollerTop + scroller.scrollTop;
            inset = Math.max(inset, Math.min(documentTop, scroller.clientHeight / 3));
        }
        scroller.scrollTop += headingTop - scrollerTop - inset;
        return true;
    });
}

function execute(command: EditorCommand): void {
    if (!crepe || !ready || disposed) return;

    if (command.name === "taskList") {
        executeTaskList();
        return;
    }

    crepe.editor.action((ctx) => {
        if (command.name === "undo") {
            const view = ctx.get(editorViewCtx);
            undo(view.state, view.dispatch);
            return;
        }
        if (command.name === "redo") {
            const view = ctx.get(editorViewCtx);
            redo(view.state, view.dispatch);
            return;
        }
        if (command.name === "selectAll") {
            const view = ctx.get(editorViewCtx);
            selectAll(view.state, view.dispatch);
            return;
        }

        const commands = ctx.get(commandsCtx);
        switch (command.name) {
            case "heading":
                if (command.level === 0) commands.call(turnIntoTextCommand.key);
                else commands.call(wrapInHeadingCommand.key, command.level);
                return;
            case "bold":
                commands.call(toggleStrongCommand.key);
                return;
            case "italic":
                commands.call(toggleEmphasisCommand.key);
                return;
            case "strike":
                commands.call(toggleStrikethroughCommand.key);
                return;
            case "code":
                commands.call(toggleInlineCodeCommand.key);
                return;
            case "blockQuote":
                commands.call(wrapInBlockquoteCommand.key);
                return;
            case "bulletList":
                commands.call(wrapInBulletListCommand.key);
                return;
            case "orderedList":
                commands.call(wrapInOrderedListCommand.key);
                return;
            case "indent":
                commands.call(sinkListItemCommand.key);
                return;
            case "outdent":
                commands.call(liftListItemCommand.key);
                return;
            case "hr":
                commands.call(insertHrCommand.key);
                return;
            case "codeBlock":
                commands.call(createCodeBlockCommand.key);
                return;
            case "table":
                commands.call(insertTableCommand.key, { row: 3, col: 3 });
                return;
        }
    });
}

function executeTaskList(): void {
    if (!crepe || !ready || disposed) return;

    const instance = crepe;
    instance.editor.action((ctx) => {
        const view = ctx.get(editorViewCtx);
        const { from, to } = view.state.selection;
        const markdown = instance.editor.action(getMarkdown({ from, to }));
        const taskMarkdown = markdown
            ? markdown
                  .split("\n")
                  .map((line) => `- [ ] ${line}`)
                  .join("\n")
            : "- [ ] ";
        instance.editor.action(replaceRange(taskMarkdown, { from, to }));
    });
}

function whenReady(): Promise<void> {
    return readiness;
}

function whenSettled(): Promise<void> {
    return renderMermaidPreview.whenSettled();
}

function mermaidSources(): string[] {
    if (!crepe || !ready || disposed) return [];
    return crepe.editor.action((ctx) => {
        const mermaidSources: string[] = [];
        ctx.get(editorViewCtx).state.doc.descendants((node) => {
            if (
                node.type.name === "code_block" &&
                node.attrs.language?.trim().toLowerCase() === "mermaid"
            ) {
                mermaidSources.push(node.textContent);
            }
        });
        return mermaidSources;
    });
}

async function captureMermaidSources(): Promise<string[]> {
    await whenReady();
    await whenSettled();
    return mermaidSources();
}

function getMermaidDiagrams(
    sources: readonly string[] = mermaidSources(),
): Promise<MermaidDiagramSnapshot[]> {
    return renderMermaidForExport(mermaid, sources);
}

function activateMermaidPreview(event: Event): boolean {
    if (!crepe || !ready || disposed) return false;
    const sources = mermaidSources();
    return renderMermaidPreview.activate(event, sources);
}

function handleEditorClick(event: MouseEvent): void {
    activateMermaidPreview(event);
}

function handleEditorKeydown(event: KeyboardEvent): void {
    if (event.key !== "Enter" && event.key !== " ") return;
    if (activateMermaidPreview(event)) event.preventDefault();
}

defineExpose<MoraEditorHandle>({
    focus,
    getSelectedText,
    replaceSelection,
    moveCursor,
    execute,
    scrollToHeading,
    findText,
    whenReady,
    whenSettled,
    captureMermaidSources,
    getMermaidDiagrams,
    cancelAi,
    releaseDocument,
});
</script>

<style scoped>
.milkdown-editor :deep(.milkdown-top-bar) {
    min-height: 36px;
    padding-inline: 8px;
}

.milkdown-editor :deep(.top-bar-item) {
    width: 30px;
    height: 30px;
    margin: 3px;
}

.milkdown-editor :deep(.top-bar-divider) {
    height: 20px;
    margin: 0 5px;
}

.milkdown-editor :deep(.top-bar-heading-selector) {
    padding: 2px;
}

.milkdown-editor :deep(.top-bar-item:not(.active) svg) {
    color: var(--color-text-muted);
    fill: currentColor;
}

.milkdown-editor :deep(.milkdown-top-bar button:focus-visible) {
    outline: 2px solid var(--color-primary);
    outline-offset: -2px;
}

.milkdown-editor--hide-top-bar :deep(.milkdown-top-bar) {
    display: none;
}

@media print {
    .milkdown-editor :deep(.milkdown-top-bar) {
        display: none;
    }
}
</style>
