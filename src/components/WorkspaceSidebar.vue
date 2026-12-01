<script lang="ts">
function normalizePath(path: string) {
    return path.replace(/\//gu, "\\").replace(/\\+$/u, "").toLowerCase();
}

function isPathInside(path: string, normalizedRoot: string) {
    const normalizedPath = normalizePath(path);
    return (
        normalizedPath === normalizedRoot ||
        normalizedPath.startsWith(`${normalizedRoot}\\`)
    );
}

export function owningRoot(path: string, roots: string[]) {
    const rootsByIdentity = new Map<string, string>();
    for (const root of roots) {
        const identity = normalizePath(root);
        if (!rootsByIdentity.has(identity)) rootsByIdentity.set(identity, root);
    }
    return (
        [...rootsByIdentity]
            .filter(([identity]) => isPathInside(path, identity))
            .sort(([left], [right]) => right.length - left.length)[0]?.[1] ?? null
    );
}
</script>

<script setup lang="ts">
import { t } from "../i18n";

import { computed, nextTick, ref, type ComponentPublicInstance } from "vue";

import { useScrollActivity } from "../composables/useScrollActivity";
import type { OpenDocument } from "../composables/useDocumentSession";
import type { WorkspaceFolder, WorkspaceTreeEntry } from "../types/workspace";

const MIN_WIDTH = 180;
const MAX_WIDTH = 420;

type TreeRow = {
    key: string;
    label: string;
    path: string;
    depth: number;
    kind: "document" | "folder" | "directory" | "file";
    expanded: boolean | null;
    active: boolean;
    statuses: string[];
    documentId: string | null;
    folderPath: string | null;
    managementRoot: string | null;
};

const props = defineProps<{
    documents: OpenDocument[];
    folders: WorkspaceFolder[];
    activeDocumentId: string | null;
    expandedPaths: string[];
    visible: boolean;
    compact: boolean;
    width: number;
}>();

const emit = defineEmits<{
    manage: [path: string, root: string, directory: boolean];
    activate: [id: string];
    "open-path": [path: string];
    "open-file": [];
    "open-folder": [];
    "close-document": [id: string];
    "close-folder": [path: string];
    "refresh-folder": [path: string];
    "toggle-expanded": [path: string];
    "update:width": [width: number];
}>();

const rovingKey = ref<string | null>(null);
const drag = ref<{ pointerId: number; startX: number; startWidth: number } | null>(null);
const treeItems = new Map<string, HTMLElement>();
const openFolderButton = ref<HTMLButtonElement | null>(null);
const workspaceScrollElement = ref<HTMLDivElement>();

useScrollActivity(workspaceScrollElement);

function clampWidth(value: number) {
    return Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, value));
}

function documentStatuses(document: OpenDocument) {
    const statuses: string[] = [];
    if (document.dirty) statuses.push(t("未保存", "Unsaved"));
    if (document.conflict) statuses.push(t("外部更改", "External changes"));
    if (document.unavailable) statuses.push(t("不可用", "Unavailable"));
    return statuses;
}

function folderStatuses(folder: WorkspaceFolder) {
    const statuses: string[] = [];
    if (folder.truncated) statuses.push(t("扫描已截断", "Scan truncated"));
    if (folder.unavailable) statuses.push(t("不可用", "Unavailable"));
    if (folder.error) statuses.push(folder.error);
    return statuses;
}

function isExpanded(path: string) {
    const target = normalizePath(path);
    return props.expandedPaths.some((item) => normalizePath(item) === target);
}

const visibleFolders = computed(() => {
    const foldersByIdentity = new Map<string, WorkspaceFolder>();
    for (const folder of props.folders) {
        const identity = normalizePath(folder.path);
        if (!foldersByIdentity.has(identity)) foldersByIdentity.set(identity, folder);
    }
    return [...foldersByIdentity.values()];
});

const roots = computed(() => visibleFolders.value.map((folder) => folder.path));

const documentsByPath = computed(() => {
    const result = new Map<string, OpenDocument>();
    for (const document of props.documents) {
        const path = document.path ?? document.importSourcePath;
        if (path) result.set(normalizePath(path), document);
    }
    return result;
});

function entryRows(
    entries: WorkspaceTreeEntry[],
    depth: number,
    root: string,
): TreeRow[] {
    const rows: TreeRow[] = [];
    for (const entry of entries) {
        const owner = owningRoot(entry.path, roots.value);
        if (!owner || normalizePath(owner) !== normalizePath(root)) continue;
        const document = documentsByPath.value.get(normalizePath(entry.path)) ?? null;
        const directory = entry.kind === "directory";
        const expanded = directory ? isExpanded(entry.path) : null;
        rows.push({
            key: `${directory ? "directory" : "file"}:${normalizePath(entry.path)}`,
            label: entry.name,
            path: entry.path,
            depth,
            kind: directory ? "directory" : "file",
            expanded,
            active: document?.id === props.activeDocumentId,
            statuses: document ? documentStatuses(document) : [],
            documentId: document?.id ?? null,
            folderPath: null,
            managementRoot: owner,
        });
        if (directory && expanded)
            rows.push(...entryRows(entry.children, depth + 1, root));
    }
    return rows;
}

const folderRows = computed<TreeRow[]>(() => {
    const rows: TreeRow[] = [];
    for (const folder of visibleFolders.value) {
        const expanded = isExpanded(folder.path);
        rows.push({
            key: `folder:${normalizePath(folder.path)}`,
            label: folder.name,
            path: folder.path,
            depth: 1,
            kind: "folder",
            expanded,
            active: false,
            statuses: folderStatuses(folder),
            documentId: null,
            folderPath: folder.path,
            managementRoot: folder.path,
        });
        if (expanded) rows.push(...entryRows(folder.entries, 2, folder.path));
    }
    return rows;
});

const documentRows = computed<TreeRow[]>(() =>
    props.documents.map((document) => ({
        key: `document:${document.id.toLowerCase()}`,
        label: document.displayName,
        path: document.path ?? document.importSourcePath ?? document.id,
        depth: 1,
        kind: "document",
        expanded: null,
        active: document.id === props.activeDocumentId,
        statuses: documentStatuses(document),
        documentId: document.id,
        folderPath: null,
        managementRoot: owningRoot(
            document.path ?? document.importSourcePath ?? "",
            roots.value,
        ),
    })),
);

const rows = computed(() => [...documentRows.value, ...folderRows.value]);
const workspaceSections = computed(() => [
    { id: "open-documents", title: t("文件", "File"), rows: documentRows.value },
    { id: "workspace-folders", title: t("文件夹", "Folder"), rows: folderRows.value },
]);
const nonEmptyWorkspaceSections = computed(() =>
    workspaceSections.value.filter((section) => section.rows.length > 0),
);
const activeRovingKey = computed(() =>
    rows.value.some((row) => row.key === rovingKey.value)
        ? rovingKey.value
        : (rows.value[0]?.key ?? null),
);
function rowTabindex(row: TreeRow) {
    return row.key === activeRovingKey.value ? 0 : -1;
}

function rowAriaLabel(row: TreeRow) {
    return row.statuses.length > 0
        ? `${row.label}，${row.statuses.join("，")}`
        : row.label;
}

function activateRow(row: TreeRow) {
    if (row.documentId) {
        emit("activate", row.documentId);
        return;
    }
    if (row.kind === "folder" || row.kind === "directory") {
        emit("toggle-expanded", row.path);
        return;
    }
    emit("open-path", row.path);
}

function selectRow(row: TreeRow) {
    rovingKey.value = row.key;
    activateRow(row);
}

function refreshFolder(path: string | null) {
    if (path) emit("refresh-folder", path);
}

function closeFolder(path: string | null) {
    if (path) emit("close-folder", path);
}

function closeDocument(id: string | null) {
    if (id) emit("close-document", id);
}

function focusRow(index: number) {
    const row = rows.value[index];
    if (!row) return;
    rovingKey.value = row.key;
    treeItems.get(row.key)?.focus();
}

async function focusDocument(id: string) {
    const key = `document:${id.toLowerCase()}`;
    rovingKey.value = key;
    await nextTick();
    treeItems.get(key)?.focus();
}

async function focusFirstAvailable() {
    const first = rows.value[0];
    if (first) {
        rovingKey.value = first.key;
        await nextTick();
        treeItems.get(first.key)?.focus();
        return;
    }
    await nextTick();
    openFolderButton.value?.focus();
}

defineExpose({ focusDocument, focusFirstAvailable });

function setTreeItem(key: string, element: Element | ComponentPublicInstance | null) {
    if (element instanceof HTMLElement) {
        treeItems.set(key, element);
    } else {
        treeItems.delete(key);
    }
}

function setOpenFolderButton(element: Element | ComponentPublicInstance | null) {
    openFolderButton.value = element instanceof HTMLButtonElement ? element : null;
}

function rowIndex(event: KeyboardEvent) {
    const source = event.target;
    const tree = event.currentTarget;
    if (!(source instanceof Element) || !(tree instanceof HTMLElement)) return -1;
    if (source === tree) {
        return rows.value.findIndex((row) => row.key === activeRovingKey.value);
    }
    const item = source.closest<HTMLElement>("[role=treeitem]");
    if (!item || !tree.contains(item)) return -1;
    return rows.value.findIndex((row) => row.key === item.dataset.treeKey);
}

function onTreeKeydown(event: KeyboardEvent) {
    const source = event.target;
    if (source instanceof Element && source.closest(".workspace-row-action")) return;
    const index = rowIndex(event);
    const row = rows.value[index];
    if (!row) return;

    if (event.key === "ArrowDown") {
        event.preventDefault();
        focusRow(Math.min(index + 1, rows.value.length - 1));
    } else if (event.key === "ArrowUp") {
        event.preventDefault();
        focusRow(Math.max(index - 1, 0));
    } else if (event.key === "ArrowRight" && row.expanded !== null) {
        event.preventDefault();
        if (!row.expanded) {
            emit("toggle-expanded", row.path);
        } else {
            const child = rows.value[index + 1];
            if (child?.depth === row.depth + 1) focusRow(index + 1);
        }
    } else if (event.key === "ArrowLeft") {
        event.preventDefault();
        if (row.expanded) {
            emit("toggle-expanded", row.path);
        } else if (row.depth === 1) {
            return;
        } else {
            for (let parentIndex = index - 1; parentIndex >= 0; parentIndex -= 1) {
                if (rows.value[parentIndex].depth < row.depth) {
                    focusRow(parentIndex);
                    break;
                }
            }
        }
    } else if (event.key === "Home") {
        event.preventDefault();
        focusRow(0);
    } else if (event.key === "End") {
        event.preventDefault();
        focusRow(rows.value.length - 1);
    } else if (event.key === "Delete" && row.kind === "document" && row.documentId) {
        event.preventDefault();
        emit("close-document", row.documentId);
    } else if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        activateRow(row);
    }
}

function onPointerDown(event: PointerEvent) {
    const handle = event.currentTarget;
    if (!(handle instanceof HTMLElement)) return;
    drag.value = {
        pointerId: event.pointerId,
        startX: event.clientX,
        startWidth: clampWidth(props.width),
    };
    handle.setPointerCapture?.(event.pointerId);
}

function onPointerMove(event: PointerEvent) {
    const current = drag.value;
    if (!current || current.pointerId !== event.pointerId) return;
    emit("update:width", clampWidth(current.startWidth + event.clientX - current.startX));
}

function onPointerUp(event: PointerEvent) {
    const current = drag.value;
    if (!current || current.pointerId !== event.pointerId) return;
    const handle = event.currentTarget;
    if (handle instanceof HTMLElement && handle.hasPointerCapture?.(event.pointerId)) {
        handle.releasePointerCapture(event.pointerId);
    }
    drag.value = null;
}
</script>

<template>
    <aside
        v-if="props.visible"
        class="workspace-sidebar"
        :class="{ 'is-compact': props.compact }"
        :style="{ width: `${clampWidth(props.width)}px` }"
        :aria-label="t('工作区侧栏', 'Workspace sidebar')"
    >
        <header class="workspace-sidebar-header">
            <span>{{ t("工作区", "Workspace") }}</span>
        </header>
        <div ref="workspaceScrollElement" class="workspace-tree">
            <section
                v-if="!documentRows.length"
                class="workspace-section"
                aria-labelledby="open-documents-heading"
            >
                <h2 id="open-documents-heading">{{ t("文件", "File") }}</h2>
                <div class="workspace-open-actions">
                    <button
                        type="button"
                        :aria-label="t('打开文件', 'Open file')"
                        @click="emit('open-file')"
                    >
                        <svg viewBox="0 0 16 16" aria-hidden="true">
                            <path d="M4 2h5l3 3v9H4zM9 2v3h3" />
                        </svg>
                        {{ t("打开文件", "Open file") }}
                    </button>
                </div>
            </section>
            <div
                v-if="rows.length"
                class="workspace-tree-composite"
                role="tree"
                :aria-label="t('工作区文件', 'Workspace files')"
                @keydown="onTreeKeydown"
            >
                <section
                    v-for="section in nonEmptyWorkspaceSections"
                    :key="section.id"
                    class="workspace-section"
                    role="group"
                    :aria-labelledby="`${section.id}-heading`"
                >
                    <h2 :id="`${section.id}-heading`" role="presentation">
                        {{ section.title }}
                    </h2>
                    <template v-for="row in section.rows" :key="row.key">
                        <div
                            :ref="(element) => setTreeItem(row.key, element)"
                            class="workspace-tree-row"
                            role="treeitem"
                            :data-tree-key="row.key"
                            :aria-label="rowAriaLabel(row)"
                            :aria-level="row.depth"
                            :aria-expanded="
                                row.expanded === null ? undefined : row.expanded
                            "
                            :aria-current="row.active ? 'page' : undefined"
                            :tabindex="rowTabindex(row)"
                            @click="selectRow(row)"
                            @focus="rovingKey = row.key"
                        >
                            <div
                                class="workspace-tree-item"
                                :class="{ active: row.active }"
                                :style="{
                                    paddingInlineStart: `${8 + (row.depth - 1) * 14}px`,
                                }"
                            >
                                <span
                                    v-if="row.kind !== 'document'"
                                    class="workspace-disclosure"
                                    aria-hidden="true"
                                >
                                    <svg v-if="row.expanded !== null" viewBox="0 0 16 16">
                                        <path d="m6 4 4 4-4 4" />
                                    </svg>
                                </span>
                                <span class="workspace-name">{{ row.label }}</span>
                                <span
                                    v-for="status in row.statuses"
                                    :key="status"
                                    class="workspace-status"
                                >
                                    {{ status }}
                                </span>
                            </div>
                            <span
                                v-if="row.managementRoot || row.kind === 'document'"
                                class="workspace-row-actions"
                            >
                                <button
                                    v-if="row.managementRoot"
                                    type="button"
                                    class="workspace-row-action"
                                    :aria-label="
                                        t(`管理 ${row.label}`, `Manage ${row.label}`)
                                    "
                                    :title="t('管理', 'Manage')"
                                    @click.stop="
                                        emit(
                                            'manage',
                                            row.path,
                                            row.managementRoot,
                                            row.kind === 'folder' ||
                                                row.kind === 'directory',
                                        )
                                    "
                                >
                                    ⋯
                                </button>
                                <button
                                    v-if="row.kind === 'document'"
                                    type="button"
                                    class="workspace-row-action"
                                    :aria-label="
                                        t(`关闭 ${row.label}`, `Close ${row.label}`)
                                    "
                                    :title="t('关闭文档', 'Close document')"
                                    @click.stop="closeDocument(row.documentId)"
                                >
                                    ×
                                </button>
                                <template v-if="row.kind === 'folder'">
                                    <button
                                        type="button"
                                        class="workspace-row-action"
                                        :aria-label="
                                            t(`刷新 ${row.label}`, `Refresh ${row.label}`)
                                        "
                                        :title="t('刷新文件夹', 'Refresh folder')"
                                        @click.stop="refreshFolder(row.folderPath)"
                                    >
                                        ↻
                                    </button>
                                    <button
                                        type="button"
                                        class="workspace-row-action"
                                        :aria-label="
                                            t(
                                                `关闭文件夹 ${row.label}`,
                                                `Close folder ${row.label}`,
                                            )
                                        "
                                        :title="t('关闭文件夹', 'Close folder')"
                                        @click.stop="closeFolder(row.folderPath)"
                                    >
                                        ×
                                    </button>
                                </template>
                            </span>
                        </div>
                    </template>
                </section>
            </div>
            <section
                v-if="!folderRows.length"
                class="workspace-section"
                aria-labelledby="workspace-folders-heading"
            >
                <h2 id="workspace-folders-heading">{{ t("文件夹", "Folder") }}</h2>
                <div class="workspace-open-actions">
                    <button
                        :ref="setOpenFolderButton"
                        type="button"
                        :aria-label="t('打开文件夹', 'Open folder')"
                        @click="emit('open-folder')"
                    >
                        <svg viewBox="0 0 16 16" aria-hidden="true">
                            <path d="M2 12.5v-9h4l1.5 1.5H14v7.5z" />
                        </svg>
                        {{ t("打开文件夹", "Open folder") }}
                    </button>
                </div>
            </section>
        </div>
        <div
            class="workspace-resize-handle"
            role="separator"
            aria-orientation="vertical"
            :aria-label="t('调整工作区侧栏宽度', 'Resize workspace sidebar')"
            @pointerdown="onPointerDown"
            @pointermove="onPointerMove"
            @pointerup="onPointerUp"
            @pointercancel="onPointerUp"
        />
    </aside>
</template>
