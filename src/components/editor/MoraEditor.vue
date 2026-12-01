<template>
    <div class="mora-editor">
        <MilkdownEditor
            v-show="mode === 'wysiwyg'"
            ref="milkdownEditor"
            :document-id="documentId"
            :model-value="richMarkdown"
            :readonly="readonly || mode !== 'wysiwyg'"
            :show-top-bar="showTopBar"
            :upload-image="uploadImage"
            :ai-provider="readonly ? undefined : aiProvider"
            @update:model-value="updateRichMarkdown"
            @ai-error="emit('ai-error', $event)"
            @cursor-change="handleMilkdownCursorChange"
            @open-mermaid="emit('open-mermaid', $event)"
        />
        <div
            v-show="mode === 'source'"
            class="source-layout"
            :class="{ split: sourcePreview }"
        >
            <SourceEditor
                ref="sourceEditor"
                :document-id="documentId"
                :model-value="modelValue"
                :readonly="readonly"
                @update:model-value="emit('update:modelValue', $event)"
                @cursor-change="handleSourceCursorChange"
            />
            <MilkdownEditor
                v-if="mode === 'source' && sourcePreview"
                ref="previewEditor"
                :document-id="`${documentId}:preview`"
                :model-value="richMarkdown"
                readonly
                @open-mermaid="emit('open-mermaid', $event)"
            />
        </div>
    </div>
</template>

<script setup lang="ts">
import type { AIProvider } from "@milkdown/crepe/feature/ai";
import { computed, ref, watch } from "vue";
import { textMatches } from "../../utils/reviewText";
import { splitMarkdownPrefix } from "../../utils/markdownFrontMatter";
import type {
    EditorCommand,
    EditorCursorState,
    EditorMode,
    ImageUploadHandler,
    MoraEditorHandle,
} from "./editorTypes";
import MilkdownEditor from "./MilkdownEditor.vue";
import SourceEditor from "./SourceEditor.vue";
import type { MermaidDiagramSnapshot, MermaidViewerRequest } from "./mermaidPreview";

const props = defineProps<{
    documentId: string;
    modelValue: string;
    displayValue?: string;
    mode: EditorMode;
    sourcePreview: boolean;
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

const canonicalMarkdown = computed(() => splitMarkdownPrefix(props.modelValue));
const richMarkdown = computed(
    () => splitMarkdownPrefix(props.displayValue ?? props.modelValue).body,
);

function updateRichMarkdown(markdown: string): void {
    const { prefix } = canonicalMarkdown.value;
    // A header closed at EOF needs a line break before the first body edit.
    const separator =
        prefix.includes("\n") &&
        !prefix.endsWith("\n") &&
        markdown &&
        !/^\r?\n/.test(markdown)
            ? prefix.includes("\r\n")
                ? "\r\n"
                : "\n"
            : "";
    emit("update:modelValue", prefix + separator + markdown);
}

const milkdownEditor = ref<MoraEditorHandle | null>(null);
const sourceEditor = ref<MoraEditorHandle | null>(null);
const previewEditor = ref<MoraEditorHandle | null>(null);
let milkdownCursor: EditorCursorState | null = null;
let sourceCursor: EditorCursorState | null = null;

function handleMilkdownCursorChange(cursor: EditorCursorState): void {
    milkdownCursor = cursor;
    if (props.mode === "wysiwyg") emit("cursor-change", cursor);
}

function handleSourceCursorChange(cursor: EditorCursorState): void {
    sourceCursor = cursor;
    if (props.mode === "source") emit("cursor-change", cursor);
}

function editableEditor(): MoraEditorHandle | null {
    return props.mode === "wysiwyg" ? milkdownEditor.value : sourceEditor.value;
}

function focus(): void {
    editableEditor()?.focus();
}

function getSelectedText(): string {
    return editableEditor()?.getSelectedText() ?? "";
}

function replaceSelection(text: string): void {
    editableEditor()?.replaceSelection(text);
}

function moveCursor(position: "start" | "end"): void {
    editableEditor()?.moveCursor(position);
}

function execute(command: EditorCommand): void {
    editableEditor()?.execute(command);
}

function findText(query: string, occurrence = 0): boolean {
    const selected = textMatches(props.modelValue, query)[occurrence];
    if (!selected) return false;
    const { prefix, body } = canonicalMarkdown.value;
    const bodyOccurrence = textMatches(body, query).findIndex(
        (hit) => hit.from === selected.from - prefix.length,
    );
    if (props.mode === "wysiwyg")
        return bodyOccurrence < 0
            ? false
            : (milkdownEditor.value?.findText(query, bodyOccurrence) ?? false);
    if (bodyOccurrence >= 0) previewEditor.value?.findText(query, bodyOccurrence);
    return sourceEditor.value?.findText(query, occurrence) ?? false;
}

function scrollToHeading(text: string): boolean {
    if (props.mode === "wysiwyg") {
        return milkdownEditor.value?.scrollToHeading(text) ?? false;
    }

    const sourceFound = sourceEditor.value?.scrollToHeading(text) ?? false;
    const previewFound = props.sourcePreview
        ? (previewEditor.value?.scrollToHeading(text) ?? false)
        : false;
    return sourceFound || previewFound;
}

function whenReady(): Promise<void> {
    return editableEditor()?.whenReady() ?? Promise.resolve();
}

function whenSettled(): Promise<void> {
    return props.mode === "wysiwyg"
        ? (milkdownEditor.value?.whenSettled() ?? Promise.resolve())
        : props.sourcePreview
          ? (previewEditor.value?.whenSettled() ?? Promise.resolve())
          : Promise.resolve();
}

function captureMermaidSources(): Promise<string[]> {
    return milkdownEditor.value?.captureMermaidSources() ?? Promise.resolve([]);
}

function getMermaidDiagrams(
    sources?: readonly string[],
): Promise<MermaidDiagramSnapshot[]> {
    return milkdownEditor.value?.getMermaidDiagrams(sources) ?? Promise.resolve([]);
}

function cancelAi(): void {
    milkdownEditor.value?.cancelAi();
}

function releaseDocument(documentId: string): void {
    sourceEditor.value?.releaseDocument(documentId);
    milkdownEditor.value?.releaseDocument(documentId);
    previewEditor.value?.releaseDocument(`${documentId}:preview`);
}

watch(
    () => props.mode,
    (mode) => {
        cancelAi();
        const current = mode === "wysiwyg" ? milkdownCursor : sourceCursor;
        if (current) emit("cursor-change", current);
    },
);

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
.mora-editor {
    width: 100%;
    height: 100%;
    min-width: 0;
    min-height: 0;
    overflow: hidden;
}

.source-layout {
    display: grid;
    min-width: 0;
    min-height: 0;
    height: 100%;
    grid-template-columns: minmax(0, 1fr);
}

.source-layout.split {
    grid-template-columns: repeat(2, minmax(0, 1fr));
}

.source-layout :deep(.cm-content) {
    max-width: none;
    margin-inline: 0;
}

.source-layout.split > :last-child {
    border-left: 1px solid var(--color-border);
}
</style>
