<script setup lang="ts">
import { computed, onMounted, onBeforeUnmount, ref } from "vue";
import { locale, t } from "../i18n";
import { noteTemplates } from "../utils/noteTemplates";
import type { DocumentFormat } from "../types/mdx";
const emit = defineEmits<{
    close: [];
    create: [content: string, format: DocumentFormat];
}>();
const selected = ref("meeting");
const format = ref<DocumentFormat>("mdx");
const panel = ref<HTMLDialogElement | null>(null);
const templates = computed(() => noteTemplates(locale.value));
const template = computed(
    () =>
        templates.value.find((item) => item.id === selected.value) ?? templates.value[0],
);
onMounted(() => panel.value?.showModal());
onBeforeUnmount(() => panel.value?.close());
</script>

<template>
    <dialog
        ref="panel"
        class="history-panel note-templates-dialog"
        tabindex="-1"
        aria-labelledby="note-templates-title"
        @cancel.prevent="emit('close')"
        @click.self="emit('close')"
    >
        <header>
            <h2 id="note-templates-title">
                {{ t("从模板新建", "New from template") }}
            </h2>
            <button
                type="button"
                class="icon-button"
                :aria-label="t('关闭模板', 'Close templates')"
                @click="emit('close')"
            >
                ×
            </button>
        </header>
        <label class="setting-field"
            >{{ t("笔记模板", "Note template") }}
            <select v-model="selected" :aria-label="t('笔记模板', 'Note template')">
                <option v-for="item in templates" :key="item.id" :value="item.id">
                    {{ item.name }}
                </option>
            </select>
        </label>
        <label class="setting-field"
            >{{ t("文件格式", "File format") }}
            <select v-model="format" :aria-label="t('文件格式', 'File format')">
                <option value="mdx">MDX (.mdx)</option>
                <option value="markdown">Markdown (.md)</option>
            </select>
        </label>
        <pre
            class="note-template-preview"
            :aria-label="t('模板预览', 'Template preview')"
            >{{ template.content }}</pre>
        <p>
            {{
                t(
                    "将创建新笔记，当前文档保持不变。",
                    "Creates a new note and keeps your current document unchanged.",
                )
            }}
        </p>
        <div class="workspace-dialog-actions">
            <button type="button" @click="emit('close')">
                {{ t("取消", "Cancel") }}
            </button>
            <button type="button" @click="emit('create', template.content, format)">
                {{ t("创建笔记", "Create note") }}
            </button>
        </div>
    </dialog>
</template>

<style scoped>
.note-templates-dialog {
    margin: auto;
    max-height: 85vh;
    overflow: auto;
}
.note-templates-dialog::backdrop {
    background: rgba(9, 15, 19, 0.46);
}

@supports (appearance: base-select) {
    .note-templates-dialog select,
    .note-templates-dialog select::picker(select) {
        appearance: base-select;
    }

    .note-templates-dialog select::picker(select) {
        margin-block-start: 4px;
        padding: 4px;
        border: 1px solid var(--color-border);
        border-radius: var(--radius-sm);
        background: var(--color-bg-popup);
        color: var(--color-text-main);
        box-shadow: var(--shadow-md);
    }

    .note-templates-dialog select::picker-icon {
        color: var(--color-text-muted);
    }

    .note-templates-dialog option {
        min-height: 28px;
        padding: 4px 8px;
        border-radius: var(--radius-sm);
        cursor: pointer;
    }

    .note-templates-dialog option:checked {
        background: var(--color-primary-soft);
        color: var(--color-text-main);
    }

    .note-templates-dialog option:hover,
    .note-templates-dialog option:focus-visible {
        background: var(--color-bg-control-hover);
    }
}

.note-template-preview {
    max-height: 42vh;
    overflow: auto;
    padding: 12px;
    background: var(--color-bg-main);
    white-space: pre-wrap;
    overflow-wrap: anywhere;
    font: inherit;
}
</style>
