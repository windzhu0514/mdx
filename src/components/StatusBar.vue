<script setup lang="ts">
import { t } from "../i18n";
import type { EditorCursorState } from "./editor/editorTypes";

import { computed, ref } from "vue";

const props = defineProps<{
    errorMessage: string;
    statusMessage: string;
    progressMessage?: string;
    persistentMessage?: string;
    cursor?: EditorCursorState | null;
    wordCount: number;
    charCount?: number;
    workspaceVisible: boolean;
    outlineVisible: boolean;
    outlineAvailable: boolean;
}>();

const emit = defineEmits<{
    "toggle-workspace": [];
    "toggle-outline": [];
    "dismiss-message": [];
}>();
const persistent = computed(() => props.errorMessage || props.persistentMessage || "");
const totalCharCount = computed(() => props.charCount ?? props.wordCount);
const hasSelection = computed(() =>
    Boolean(props.cursor && props.cursor.selectedChars > 0),
);
const displayWordCount = computed(() => {
    const current = props.cursor;
    if (hasSelection.value && current && !current.allSelected) {
        return current.selectedWords;
    }
    return props.wordCount;
});
const displayCharCount = computed(() => {
    const current = props.cursor;
    if (hasSelection.value && current && !current.allSelected) {
        return current.selectedChars;
    }
    return totalCharCount.value;
});
const cursorLabel = computed(() => {
    const current = props.cursor;
    if (!current) return "";
    if (current.selectedChars > 0) {
        const lineUnit = current.selectedLines === 1 ? "line" : "lines";
        if (current.allSelected) {
            return t(
                `${current.line}行${current.column}列（共 ${current.selectedLines} 行）`,
                `Ln ${current.line}, Col ${current.column} (${current.selectedLines} ${lineUnit} total)`,
            );
        }
        return t(
            `${current.line}行${current.column}列（已选 ${current.selectedLines} 行）`,
            `Ln ${current.line}, Col ${current.column} (${current.selectedLines} ${lineUnit} selected)`,
        );
    }
    return t(
        `${current.line}行${current.column}列`,
        `Ln ${current.line}, Col ${current.column}`,
    );
});
const cursorTitle = computed(() => {
    const current = props.cursor;
    if (!current) return "";
    if (current.selectedChars > 0) {
        const lineUnit = current.selectedLines === 1 ? "line" : "lines";
        if (current.allSelected) {
            return t(
                `第 ${current.line} 行，第 ${current.column} 列，共 ${current.selectedLines} 行`,
                `Line ${current.line}, Column ${current.column}, ${current.selectedLines} ${lineUnit} total`,
            );
        }
        return t(
            `第 ${current.line} 行，第 ${current.column} 列，已选 ${current.selectedLines} 行`,
            `Line ${current.line}, Column ${current.column}, ${current.selectedLines} ${lineUnit} selected`,
        );
    }
    return t(
        `第 ${current.line} 行，第 ${current.column} 列`,
        `Line ${current.line}, Column ${current.column}`,
    );
});
const countLabel = computed(() =>
    t(
        `${displayWordCount.value} 字 ${displayCharCount.value} 字符`,
        `${displayWordCount.value} ${displayWordCount.value === 1 ? "word" : "words"}, ${displayCharCount.value} ${displayCharCount.value === 1 ? "char" : "chars"}`,
    ),
);
const countTitle = computed(() => {
    const current = props.cursor;
    if (hasSelection.value && current && !current.allSelected) {
        return t(
            `已选 ${displayWordCount.value} 字 ${displayCharCount.value} 字符 / 全文 ${props.wordCount} 字 ${totalCharCount.value} 字符`,
            `${displayWordCount.value} ${displayWordCount.value === 1 ? "word" : "words"}, ${displayCharCount.value} ${displayCharCount.value === 1 ? "character" : "characters"} selected / ${props.wordCount} ${props.wordCount === 1 ? "word" : "words"}, ${totalCharCount.value} ${totalCharCount.value === 1 ? "character" : "characters"} total`,
        );
    }
    return t(
        `全文 ${props.wordCount} 字 ${totalCharCount.value} 字符`,
        `${props.wordCount} ${props.wordCount === 1 ? "word" : "words"}, ${totalCharCount.value} ${totalCharCount.value === 1 ? "character" : "characters"} total`,
    );
});
const displayMessage = computed(() =>
    [
        props.progressMessage,
        persistent.value || (props.progressMessage ? "" : props.statusMessage),
    ]
        .filter(Boolean)
        .join(" · "),
);
const messageDialog = ref<HTMLDialogElement | null>(null);
const detailsText = ref("");
function showDetails() {
    detailsText.value = persistent.value;
    messageDialog.value?.showModal();
}
defineExpose({ isDetailsOpen: () => messageDialog.value?.open ?? false });
</script>

<template>
    <footer class="status-bar">
        <button
            type="button"
            class="status-sidebar-toggle workspace-toggle"
            :class="{ active: workspaceVisible }"
            :aria-label="
                workspaceVisible
                    ? t('隐藏工作区', 'Hide workspace')
                    : t('显示工作区', 'Show workspace')
            "
            :aria-pressed="workspaceVisible"
            @click="emit('toggle-workspace')"
        >
            <svg aria-hidden="true" viewBox="0 0 16 16">
                <rect x="1.5" y="2" width="13" height="12" rx="1" />
                <path d="M5 2v12" />
            </svg>
        </button>
        <div class="status-left">
            <div class="status-cell status-feedback" :class="{ error: !!errorMessage }">
                <span
                    class="status-message-text"
                    role="status"
                    aria-live="polite"
                    aria-atomic="true"
                >
                    {{ displayMessage }}
                </span>
                <template v-if="persistent">
                    <button
                        type="button"
                        class="status-message-action"
                        :aria-label="t('查看提示详情', 'Show message details')"
                        @click="showDetails"
                    >
                        {{ t("详情", "Details") }}
                    </button>
                    <button
                        type="button"
                        class="status-message-action"
                        :aria-label="t('关闭提示', 'Dismiss message')"
                        @click="emit('dismiss-message')"
                    >
                        ×
                    </button>
                </template>
            </div>
        </div>
        <div class="status-right">
            <div v-if="cursor" class="status-cell status-cursor" :title="cursorTitle">
                {{ cursorLabel }}
            </div>
            <div class="status-cell status-counts" :title="countTitle">
                {{ countLabel }}
            </div>
        </div>
        <button
            type="button"
            class="status-sidebar-toggle outline-toggle"
            :class="{ active: outlineVisible }"
            :disabled="!outlineAvailable"
            :aria-label="
                !outlineAvailable
                    ? t('当前文档没有目录', 'This document has no outline')
                    : outlineVisible
                      ? t('隐藏目录', 'Hide outline')
                      : t('显示目录', 'Show outline')
            "
            :aria-pressed="outlineVisible"
            @click="emit('toggle-outline')"
        >
            <svg aria-hidden="true" viewBox="0 0 16 16">
                <rect x="1.5" y="2" width="13" height="12" rx="1" />
                <path d="M11 2v12" />
            </svg>
        </button>
    </footer>
    <dialog
        ref="messageDialog"
        class="status-message-dialog"
        aria-labelledby="status-message-title"
        @close="detailsText = ''"
    >
        <h2 id="status-message-title">{{ t("提示详情", "Message details") }}</h2>
        <p>{{ detailsText }}</p>
        <button
            type="button"
            class="status-message-action"
            :aria-label="t('关闭详情', 'Close details')"
            autofocus
            @click="messageDialog?.close()"
        >
            {{ t("关闭", "Close") }}
        </button>
    </dialog>
</template>

<style scoped>
.status-cursor,
.status-counts {
    font-variant-numeric: tabular-nums;
}
.status-feedback {
    min-width: 0;
    width: 100%;
    gap: 8px;
}
.status-feedback.error {
    color: var(--color-danger);
}
.status-message-text {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
}
.status-message-action {
    flex: 0 0 auto;
    border: 1px solid var(--color-border);
    border-radius: var(--radius-sm);
    padding: 2px 7px;
    min-height: 24px;
    background: var(--color-bg-control);
    color: inherit;
    cursor: pointer;
}
.status-message-action:hover {
    background: var(--color-bg-control-hover);
}
.status-message-dialog {
    margin: auto;
    width: min(560px, calc(100vw - 32px));
    max-height: calc(100vh - 32px);
    padding: 24px;
    border: 1px solid var(--color-border);
    border-radius: var(--radius-md);
    background: var(--color-bg-popup);
    color: var(--color-text-main);
    box-shadow: var(--shadow-lg);
}
.status-message-dialog::backdrop {
    background: rgb(0 0 0 / 30%);
}
.status-message-dialog h2 {
    font-size: 16px;
}
.status-message-dialog p {
    margin: 16px 0;
    max-height: 55vh;
    overflow: auto;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
    line-height: 1.6;
}
</style>
