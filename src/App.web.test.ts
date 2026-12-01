/** @vitest-environment jsdom */

import { createApp, nextTick } from "vue";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { version as appPackageVersion } from "../package.json";
import type { WorkspaceIndexRefresh, WorkspaceRefreshResult } from "./types/workspace";

const mocks = vi.hoisted(() => ({
    eventListeners: new Map<string, (event: { payload: unknown }) => void>(),
    listen: vi.fn(),
    closeHandler: undefined as
        ((event: { preventDefault: () => void }) => Promise<void>) | undefined,
    focusHandler: undefined as
        ((event: { payload: boolean }) => Promise<void>) | undefined,
    editorUpdate: undefined as ((markdown: string) => void) | undefined,
    openMermaid: undefined as ((request: unknown) => void) | undefined,
    aiKeyConfigured: false,
    aiKeyStatusResponses: [] as Array<boolean | Promise<boolean>>,
    systemFontFamilies: [] as string[],
    getMoraEditorAiProvider: undefined as (() => unknown) | undefined,
    getMoraEditorMarkdown: undefined as (() => string) | undefined,
    moraEditorMounted: vi.fn(),
    focusEditor: vi.fn(),
    mermaidPng: vi.fn(async () => "cG5nLWRhdGE="),
    cancelAi: vi.fn(),
    releaseDocument: vi.fn(),
    openDialog: vi.fn(),
    saveDialog: vi.fn(),
    markdownImports: new Map<
        string,
        {
            title: string;
            content: string;
            frontMatter: null;
        }
    >(),
    markdownResourcePlans: new Map<
        string,
        | import("./types/workspace").MarkdownResourcePlan
        | Promise<import("./types/workspace").MarkdownResourcePlan>
    >(),
    markdownResources: new Map<string, import("./types/mdx").ResourceSaveData>(),
    markdownSaveWarning: null as string | null,
    markdownResourceFailures: new Set<string>(),
    saveAsFailures: new Set<string>(),
    nextSave: undefined as Promise<unknown> | undefined,
    nextSaveAs: undefined as Promise<unknown> | undefined,
    nextResolvePathError: undefined as Error | undefined,
    recentFiles: [] as Array<{
        path: string;
        title: string;
        lastOpenedAt: string;
        available: boolean;
        kind?: "file" | "folder";
    }>,
    openMdxFailures: new Set<string>(),
    saveFailures: new Set<string>(),
    drafts: new Map<
        string,
        {
            path: string | null;
            title: string;
            content: string;
            meta: Record<string, unknown> | null;
            newResources: unknown[];
            updatedAt: string;
        }
    >(),
    diskContents: new Map<string, string>(),
    diskRevisions: new Map<string, number>(),
    unavailableDiskPaths: new Set<string>(),
    workspaceFolderEntries: new Map<
        string,
        Array<{
            path: string;
            name: string;
            kind: "directory" | "md" | "mdx";
            children: [];
        }>
    >(),
    workspaceIndexReports: new Map<string, WorkspaceIndexRefresh>(),
    nextWorkspaceRefresh: undefined as Promise<WorkspaceRefreshResult> | undefined,
    libraryNotes: [] as Array<{
        path: string;
        title: string;
        tags: string[];
        summary: string;
        updatedAt: string;
        content: string;
    }>,
    workspaceSession: null as null | {
        version: 1;
        documents: Array<{
            id: string;
            path: string | null;
            sourceKind: "mdx" | "markdown-import" | "untitled";
            importSourcePath: string | null;
            draftKey: string;
        }>;
        folderPaths: string[];
        expandedPaths: string[];
        activeDocumentId: string | null;
        sidebarCollapsed: boolean;
        sidebarWidth: number;
    },
    getCurrentWindow: vi.fn(() => ({
        onDragDropEvent: vi.fn(async () => () => undefined),
        onCloseRequested: vi.fn(
            async (handler: (event: { preventDefault: () => void }) => Promise<void>) => {
                mocks.closeHandler = handler;
                return () => undefined;
            },
        ),
        onFocusChanged: vi.fn(
            async (handler: (event: { payload: boolean }) => Promise<void>) => {
                mocks.focusHandler = handler;
                return () => undefined;
            },
        ),
        onResized: vi.fn(async () => () => undefined),
        isMaximized: vi.fn(async () => false),
        minimize: vi.fn(async () => undefined),
        toggleMaximize: vi.fn(async () => undefined),
        close: mocks.windowClose,
    })),
    invoke: vi.fn(async (command: string, args?: unknown) => {
        if (command === "take_open_requests") return [];
        if (command === "get_agent_bridge_status") {
            return {
                enabled: false,
                listening: false,
                connectedClients: 0,
                watcherClients: 0,
                cliPath: null,
                protocolVersion: 1,
                lastError: null,
            };
        }
        if (command === "set_agent_access_enabled") {
            const enabled = (args as { enabled: boolean }).enabled;
            return {
                enabled,
                listening: enabled,
                connectedClients: 0,
                watcherClients: 0,
                cliPath: null,
                protocolVersion: 1,
                lastError: null,
            };
        }
        if (command === "list_system_font_families") {
            return [...mocks.systemFontFamilies];
        }
        if (command === "has_ai_api_key") {
            const response = mocks.aiKeyStatusResponses.shift();
            return response ?? mocks.aiKeyConfigured;
        }
        if (command === "save_ai_api_key") {
            mocks.aiKeyConfigured = true;
            return undefined;
        }
        if (command === "delete_ai_api_key") {
            mocks.aiKeyConfigured = false;
            return undefined;
        }
        if (command === "get_recent_files") return [...mocks.recentFiles];
        if (command === "push_recent_file") {
            const { path, title, kind } = args as {
                path: string;
                title: string;
                kind?: "file" | "folder";
            };
            mocks.recentFiles = [
                {
                    path,
                    title,
                    lastOpenedAt: "2026-08-02T08:00:00Z",
                    available: true,
                    kind,
                },
                ...mocks.recentFiles.filter(
                    (entry) =>
                        entry.path.toLocaleLowerCase() !== path.toLocaleLowerCase(),
                ),
            ].slice(0, 50);
            return [...mocks.recentFiles];
        }
        if (command === "remove_recent_file") {
            const { path } = args as { path: string };
            mocks.recentFiles = mocks.recentFiles.filter(
                (entry) => entry.path.toLocaleLowerCase() !== path.toLocaleLowerCase(),
            );
            return [...mocks.recentFiles];
        }
        if (command === "clear_recent_files") {
            mocks.recentFiles = [];
            return undefined;
        }
        if (command === "read_workspace_session") {
            return { session: mocks.workspaceSession, warning: null };
        }
        if (command === "read_draft") {
            return mocks.drafts.get((args as { key: string }).key) ?? null;
        }
        if (
            command === "write_workspace_session" ||
            command === "write_draft" ||
            command === "delete_draft"
        ) {
            return undefined;
        }
        if (command === "resolve_path") {
            if (mocks.nextResolvePathError) {
                const error = mocks.nextResolvePathError;
                mocks.nextResolvePathError = undefined;
                throw error;
            }
            const path = (args as { path: string }).path;
            return { path, identity: path.toLowerCase(), available: true };
        }
        if (command === "get_disk_revisions") {
            return (args as { paths: string[] }).paths.map((path) => ({
                path,
                available: !mocks.unavailableDiskPaths.has(path.toLowerCase()),
                revision: mocks.unavailableDiskPaths.has(path.toLowerCase())
                    ? null
                    : {
                          path,
                          modifiedAtMs: mocks.diskRevisions.get(path.toLowerCase()) ?? 1,
                          size: 1,
                      },
                error: mocks.unavailableDiskPaths.has(path.toLowerCase())
                    ? "unavailable"
                    : null,
            }));
        }
        if (command === "open_markdown") {
            const path = (args as { path: string }).path;
            const imported = mocks.markdownImports.get(path);
            const content =
                mocks.diskContents.get(path.toLowerCase()) ?? imported?.content ?? "";
            const resources = Array.from(mocks.markdownResources.values());
            const meta = {
                id: path,
                title: imported?.title ?? path.split(/[\\/]/).pop() ?? "笔记",
                createdAt: "",
                updatedAt: "",
                wordCount: 0,
                assets: resources
                    .filter((item) => item.kind === "asset")
                    .map((item) => ({
                        path: item.name,
                        originalName: item.originalName,
                        type: item.mimeType,
                        size: item.size,
                    })),
                attachments: resources
                    .filter((item) => item.kind === "attachment")
                    .map((item) => ({
                        path: item.name,
                        originalName: item.originalName,
                        type: item.mimeType,
                        size: item.size,
                    })),
            };
            return {
                path,
                title: meta.title,
                content,
                meta,
                diskRevision: {
                    path: path.toLowerCase(),
                    modifiedAtMs: mocks.diskRevisions.get(path.toLowerCase()) ?? 1,
                    size: 1,
                },
            };
        }
        if (command === "read_markdown_resource") {
            const { reference } = args as { reference: string };
            const resource = mocks.markdownResources.get(reference);
            if (!resource) throw new Error("Missing Markdown resource: " + reference);
            return resource;
        }
        if (command === "save_markdown") {
            const payload = args as {
                path: string;
                request: {
                    path: string | null;
                    title: string;
                    content: string;
                    meta: Record<string, unknown> | null;
                };
            };
            const inPlace = payload.path === payload.request.path;
            const pending = inPlace ? mocks.nextSave : mocks.nextSaveAs;
            if (pending) {
                if (inPlace) mocks.nextSave = undefined;
                else mocks.nextSaveAs = undefined;
                return pending;
            }
            if (
                mocks.saveFailures.has(payload.path.toLowerCase()) ||
                mocks.saveAsFailures.has(payload.path.toLowerCase())
            )
                throw new Error("无法保存 " + payload.path);
            mocks.diskContents.set(payload.path.toLowerCase(), payload.request.content);
            const revision =
                (mocks.diskRevisions.get(payload.path.toLowerCase()) ?? 1) + 1;
            mocks.diskRevisions.set(payload.path.toLowerCase(), revision);
            return {
                path: payload.path,
                title: payload.request.title,
                content: payload.request.content,
                meta: payload.request.meta ?? {
                    id: payload.path,
                    title: payload.request.title,
                    createdAt: "",
                    updatedAt: "",
                    wordCount: 0,
                    assets: [],
                    attachments: [],
                },
                resourceRewrites: {},
                warning: mocks.markdownSaveWarning,
                diskRevision: {
                    path: payload.path.toLowerCase(),
                    modifiedAtMs: revision,
                    size: 1,
                },
            };
        }
        if (command === "import_markdown") {
            const path = (args as { path: string }).path;
            return (
                mocks.markdownImports.get(path) ?? {
                    title:
                        path
                            .split(/[\\/]/)
                            .pop()
                            ?.replace(/\.(?:md|markdown)$/iu, "") ?? "笔记",
                    content: "",
                    frontMatter: null,
                }
            );
        }
        if (command === "prepare_markdown_resources") {
            const path = (args as { sourcePath: string }).sourcePath;
            if (mocks.markdownResourceFailures.has(path)) {
                throw new Error(`无法准备 ${path}`);
            }
            return (
                mocks.markdownResourcePlans.get(path) ?? {
                    rewrittenContent: (args as { markdown: string }).markdown,
                    resources: [],
                    items: [],
                }
            );
        }
        if (command === "open_mdx") {
            const path = (args as { path: string }).path;
            if (mocks.openMdxFailures.has(path)) throw new Error(`无法打开 ${path}`);
            const name =
                path
                    .split(/[\\/]/)
                    .pop()
                    ?.replace(/\.mdx$/iu, "") ?? "笔记";
            const diskContent = mocks.diskContents.get(path.toLowerCase()) ?? `# ${name}`;
            return {
                path,
                title: name,
                content: diskContent,
                meta: {
                    id: name,
                    title: name,
                    createdAt: "",
                    updatedAt: "",
                    wordCount: 0,
                    assets: diskContent.includes("assets/restored.png")
                        ? [
                              {
                                  path: "assets/restored.png",
                                  originalName: "restored.png",
                                  type: "image/png",
                                  size: 1,
                              },
                          ]
                        : [],
                    attachments: [],
                },
            };
        }
        if (command === "list_history") return [];
        if (command === "read_asset") return "YQ==";
        if (command === "save_mdx") {
            const request = (
                args as {
                    request: {
                        path: string;
                        title: string;
                        content: string;
                        meta: Record<string, unknown> | null;
                    };
                }
            ).request;
            if (mocks.nextSave) {
                const pending = mocks.nextSave;
                mocks.nextSave = undefined;
                return pending;
            }
            if (mocks.saveFailures.has(request.path.toLowerCase())) {
                throw new Error(`无法保存 ${request.path}`);
            }
            return {
                path: request.path,
                title: request.title,
                content: request.content,
                meta: request.meta ?? {
                    id: request.title,
                    title: request.title,
                    createdAt: "",
                    updatedAt: "",
                    wordCount: 0,
                    assets: [],
                    attachments: [],
                },
            };
        }
        if (command === "save_mdx_as") {
            const payload = args as {
                path: string;
                request: {
                    title: string;
                    content: string;
                    meta: Record<string, unknown> | null;
                };
            };
            if (mocks.nextSaveAs) {
                const pending = mocks.nextSaveAs;
                mocks.nextSaveAs = undefined;
                return pending;
            }
            if (mocks.saveAsFailures.has(payload.path.toLowerCase())) {
                throw new Error(`无法另存为 ${payload.path}`);
            }
            return {
                path: payload.path,
                title: payload.request.title,
                content: payload.request.content,
                meta: payload.request.meta ?? {
                    id: payload.request.title,
                    title: payload.request.title,
                    createdAt: "",
                    updatedAt: "",
                    wordCount: 0,
                    assets: [],
                    attachments: [],
                },
            };
        }
        if (command === "refresh_workspace_folder") {
            const path = (args as { path: string }).path;
            const entries = mocks.workspaceFolderEntries.get(path.toLowerCase()) ?? [];
            if (mocks.nextWorkspaceRefresh) {
                const pending = mocks.nextWorkspaceRefresh;
                mocks.nextWorkspaceRefresh = undefined;
                return pending;
            }
            return {
                folder: {
                    path,
                    entries,
                    entryCount: entries.length,
                    truncated: false,
                },
                index:
                    mocks.workspaceIndexReports.get(path.toLowerCase()) ?? indexRefresh(),
            } satisfies WorkspaceRefreshResult;
        }
        if (command === "list_notes") return [...mocks.libraryNotes];
        if (command === "search_notes") return [];
        if (command === "create_mdx") {
            return {
                path: null,
                title: "无标题笔记",
                content: "",
                meta: {
                    id: "test-note",
                    title: "无标题笔记",
                    createdAt: "",
                    updatedAt: "",
                    wordCount: 0,
                    assets: [],
                    attachments: [],
                },
            };
        }
        return undefined;
    }),
    isTauri: vi.fn(() => false),
    setTheme: vi.fn(async () => undefined),
    windowClose: vi.fn(async () => undefined),
    updaterCheck: vi.fn(),
    updaterDownload: vi.fn(),
    updaterInstall: vi.fn(),
    updaterClearError: vi.fn(),
    updaterState: undefined as
        | {
              phase: { value: string };
              version: { value: string };
              date: { value: string };
              notes: { value: string };
              downloadedBytes: { value: number };
              totalBytes: { value: number | null };
              error: { value: string };
              busy: { value: boolean };
          }
        | undefined,
}));

vi.mock("@tauri-apps/api/core", () => ({
    invoke: mocks.invoke,
    isTauri: mocks.isTauri,
}));

vi.mock("@tauri-apps/api/event", () => ({
    listen: mocks.listen,
}));

vi.mock("@tauri-apps/api/window", () => ({
    getCurrentWindow: mocks.getCurrentWindow,
}));

vi.mock("@tauri-apps/api/app", () => ({
    setTheme: mocks.setTheme,
}));

vi.mock("@tauri-apps/plugin-dialog", () => ({
    open: mocks.openDialog,
    save: mocks.saveDialog,
}));

vi.mock("./composables/useAppUpdater", async () => {
    const { computed, ref } = await import("vue");
    const phase = ref("idle");
    const state = {
        phase,
        version: ref(""),
        date: ref(""),
        notes: ref(""),
        downloadedBytes: ref(0),
        totalBytes: ref<number | null>(null),
        error: ref(""),
        busy: computed(() =>
            ["checking", "downloading", "installing"].includes(phase.value),
        ),
    };
    mocks.updaterState = state;
    return {
        useAppUpdater: vi.fn(() => ({
            ...state,
            checkForUpdate: mocks.updaterCheck,
            downloadUpdate: mocks.updaterDownload,
            installUpdate: mocks.updaterInstall,
            clearError: mocks.updaterClearError,
        })),
    };
});

vi.mock("./components/editor/MoraEditor.vue", async () => {
    const { defineComponent, h } = await import("vue");
    return {
        default: defineComponent({
            name: "MoraEditorStub",
            inheritAttrs: false,
            props: {
                documentId: { type: String, required: true },
                modelValue: { type: String, required: true },
                displayValue: { type: String, default: undefined },
                mode: { type: String, required: true },
                sourcePreview: { type: Boolean, required: true },
                aiProvider: { type: Function, default: undefined },
            },
            emits: ["update:modelValue", "ai-error", "open-mermaid"],
            setup(props, { emit, expose }) {
                mocks.moraEditorMounted();
                mocks.editorUpdate = (markdown) => emit("update:modelValue", markdown);
                mocks.openMermaid = (request) => emit("open-mermaid", request);
                mocks.getMoraEditorAiProvider = () => props.aiProvider;
                mocks.getMoraEditorMarkdown = () =>
                    props.displayValue ?? props.modelValue;
                expose({
                    cancelAi: mocks.cancelAi,
                    captureMermaidSources: vi.fn(async () => []),
                    execute: vi.fn(),
                    focus: mocks.focusEditor,
                    getMermaidDiagrams: vi.fn(async () => []),
                    getSelectedText: vi.fn(() => ""),
                    moveCursor: vi.fn(),
                    replaceSelection: vi.fn(),
                    releaseDocument: mocks.releaseDocument,
                    scrollToHeading: vi.fn(() => false),
                    whenReady: vi.fn(async () => undefined),
                    whenSettled: vi.fn(async () => undefined),
                });
                return () => h("div", { class: "mora-editor-stub" });
            },
        }),
    };
});

vi.mock("./components/editor/mermaidExport", () => ({
    svgToPngBase64: mocks.mermaidPng,
}));

import App from "./App.vue";

let cleanup: (() => void) | undefined;

function deferred<T>() {
    let resolve!: (value: T | PromiseLike<T>) => void;
    let reject!: (reason?: unknown) => void;
    const promise = new Promise<T>((resolvePromise, rejectPromise) => {
        resolve = resolvePromise;
        reject = rejectPromise;
    });
    return { promise, resolve, reject };
}

function openDocumentRow(host: HTMLElement, name: string) {
    return Array.from(
        host.querySelectorAll<HTMLElement>(
            '[role="treeitem"][data-tree-key^="document:"]',
        ),
    ).find((item) => item.querySelector(".workspace-name")?.textContent === name);
}

function folderDocumentRow(host: HTMLElement, name: string) {
    return Array.from(
        host.querySelectorAll<HTMLElement>('[role="treeitem"][data-tree-key^="file:"]'),
    ).find((item) => item.querySelector(".workspace-name")?.textContent === name);
}

function findButton(host: HTMLElement, label: string) {
    return Array.from(host.querySelectorAll<HTMLButtonElement>("button")).find(
        (button) =>
            button.textContent?.trim() === label ||
            button.querySelector("span")?.textContent?.trim() === label,
    );
}

function indexRefresh(
    overrides: Partial<WorkspaceIndexRefresh> = {},
): WorkspaceIndexRefresh {
    return {
        discovered: 2,
        indexed: 2,
        unchanged: 0,
        removed: 0,
        failed: [],
        truncated: false,
        ...overrides,
    };
}

function workspaceRefreshResult(
    path: string,
    report: WorkspaceIndexRefresh,
): WorkspaceRefreshResult {
    const entries = mocks.workspaceFolderEntries.get(path.toLowerCase()) ?? [];
    return {
        folder: {
            path,
            entries,
            entryCount: entries.length,
            truncated: false,
        },
        index: report,
    };
}

async function mountApp() {
    const host = document.createElement("div");
    document.body.append(host);
    const app = createApp(App);
    app.mount(host);
    cleanup = () => app.unmount();
    await nextTick();
    return host;
}

function topLevelMenuLabels(host: HTMLElement, menuName: string) {
    const group = Array.from(
        host.querySelectorAll<HTMLElement>(".menu-bar > .menu-group"),
    ).find((candidate) => candidate.querySelector("summary")?.textContent === menuName);
    const popup = group?.querySelector<HTMLElement>(":scope > .menu-popup");
    return Array.from(popup?.children ?? []).flatMap((child) => {
        if (!(child instanceof HTMLButtonElement)) return [];
        return [
            child.querySelector("span")?.textContent?.trim() ?? child.textContent?.trim(),
        ];
    });
}

function topLevelMenuCommands(host: HTMLElement, menuName: string) {
    const group = Array.from(
        host.querySelectorAll<HTMLElement>(".menu-bar > .menu-group"),
    ).find((candidate) => candidate.querySelector("summary")?.textContent === menuName);
    const popup = group?.querySelector<HTMLElement>(":scope > .menu-popup");
    return Array.from(popup?.children ?? []).flatMap((child) => {
        if (!(child instanceof HTMLButtonElement)) return [];
        return [
            {
                label: child.querySelector("span")?.textContent?.trim() ?? "",
                shortcut:
                    child.querySelector<HTMLElement>(".shortcut")?.textContent?.trim() ??
                    "",
            },
        ];
    });
}

async function mountAppWithRecentFiles(paths: string[]) {
    mocks.isTauri.mockReturnValue(true);
    mocks.recentFiles = paths.map((path) => ({
        path,
        title:
            path
                .split(/[\\/]/)
                .pop()
                ?.replace(/\.mdx$/iu, "") ?? "笔记",
        lastOpenedAt: "2026-08-02T08:00:00Z",
        available: true,
    }));
    const host = await mountApp();
    await vi.waitFor(() => expect(mocks.closeHandler).toBeTypeOf("function"));
    return host;
}

function recentEntries(count: number) {
    return Array.from({ length: count }, (_, index) => ({
        path: `C:\\notes\\recent-${index + 1}.mdx`,
        title: `最近笔记 ${index + 1}`,
        lastOpenedAt: `2026-07-${String((index % 28) + 1).padStart(2, "0")}T08:00:00Z`,
        available: index !== 2,
    }));
}

function recentRow(host: HTMLElement, path: string) {
    return Array.from(host.querySelectorAll<HTMLElement>("[data-recent-path]")).find(
        (row) => row.dataset.recentPath === path,
    );
}

function markdownPlan(rewrittenContent: string) {
    return {
        rewrittenContent,
        resources: [
            {
                name: "assets/photo.png",
                originalName: "photo.png",
                mimeType: "image/png",
                size: 1,
                kind: "asset" as const,
                base64: "YQ==",
            },
        ],
        items: [
            {
                originalReference: "./images/photo.png",
                resolvedPath: "C:\\notes\\images\\photo.png",
                status: "ready" as const,
                targetPath: "assets/photo.png",
                message: null,
            },
            {
                originalReference: "missing.png",
                resolvedPath: "C:\\notes\\missing.png",
                status: "missing" as const,
                targetPath: null,
                message: "引用的本地资源不存在。",
            },
        ],
    };
}

async function mountMarkdownImport(path: string, content: string) {
    mocks.isTauri.mockReturnValue(true);
    mocks.markdownImports.set(path, {
        title:
            path
                .split(/[\\/]/)
                .pop()
                ?.replace(/\.(?:md|markdown)$/iu, "") ?? "笔记",
        content,
        frontMatter: null,
    });
    mocks.openDialog.mockResolvedValue([path]);
    const host = document.createElement("div");
    document.body.append(host);
    const app = createApp(App);
    app.mount(host);
    cleanup = () => app.unmount();
    await vi.waitFor(() => expect(mocks.closeHandler).toBeTypeOf("function"));
    findButton(host, "打开文件")?.click();
    await vi.waitFor(() => expect(mocks.getMoraEditorMarkdown?.()).toBe(content));
    await vi.waitFor(() => expect(findButton(host, "保存")?.disabled).toBe(false));
    return host;
}

async function mountDirtyMdxInFolder() {
    const path = "C:\\notes\\a.mdx";
    const root = "C:\\notes";
    mocks.isTauri.mockReturnValue(true);
    mocks.workspaceFolderEntries.set(root.toLowerCase(), [
        {
            path,
            name: "a.mdx",
            kind: "mdx",
            children: [],
        },
    ]);
    mocks.openDialog.mockResolvedValueOnce([path]).mockResolvedValueOnce(root);
    const host = document.createElement("div");
    document.body.append(host);
    const app = createApp(App);
    app.mount(host);
    cleanup = () => app.unmount();
    await vi.waitFor(() => expect(mocks.closeHandler).toBeTypeOf("function"));

    findButton(host, "打开文件")?.click();
    await vi.waitFor(() => expect(openDocumentRow(host, "a")).not.toBeUndefined());
    mocks.editorUpdate?.("dirty a");
    await nextTick();
    findButton(host, "打开文件夹")?.click();
    await vi.waitFor(() =>
        expect(host.querySelector('[aria-label="关闭文件夹 notes"]')).not.toBeNull(),
    );
    return { host, path };
}

async function mountWithInactiveConflict() {
    mocks.isTauri.mockReturnValue(true);
    mocks.openDialog.mockResolvedValue(["C:\\notes\\a.mdx", "C:\\notes\\b.mdx"]);
    const host = document.createElement("div");
    document.body.append(host);
    const app = createApp(App);
    app.mount(host);
    cleanup = () => app.unmount();
    await vi.waitFor(() => expect(mocks.focusHandler).toBeTypeOf("function"));
    findButton(host, "打开文件")?.click();
    await vi.waitFor(() =>
        expect(
            host.querySelectorAll('[role="treeitem"][data-tree-key^="document:"]'),
        ).toHaveLength(2),
    );
    openDocumentRow(host, "a")?.click();
    await nextTick();
    mocks.editorUpdate?.("local a");
    openDocumentRow(host, "b")?.click();
    await nextTick();
    mocks.diskContents.set("c:\\notes\\a.mdx", "disk a");
    mocks.diskRevisions.set("c:\\notes\\a.mdx", 2);
    await mocks.focusHandler?.({ payload: true });
    openDocumentRow(host, "a")?.click();
    await vi.waitFor(() =>
        expect(
            host.querySelector(
                '[aria-labelledby="external-conflict-dialog-title"][open]',
            ),
        ).not.toBeNull(),
    );
    return host;
}

function installCompactViewport(initial: boolean) {
    const listeners = new Set<(event: MediaQueryListEvent) => void>();
    const media = {
        matches: initial,
        media: "(max-width: 980px)",
        onchange: null,
        addEventListener: (
            _type: string,
            listener: (event: MediaQueryListEvent) => void,
        ) => listeners.add(listener),
        removeEventListener: (
            _type: string,
            listener: (event: MediaQueryListEvent) => void,
        ) => listeners.delete(listener),
        addListener: vi.fn(),
        removeListener: vi.fn(),
        dispatchEvent: vi.fn(),
    } as unknown as MediaQueryList;
    window.matchMedia = vi.fn(() => media);
    return {
        setCompact(matches: boolean) {
            Object.defineProperty(media, "matches", {
                configurable: true,
                value: matches,
            });
            listeners.forEach((listener) => listener({ matches } as MediaQueryListEvent));
        },
    };
}

beforeEach(() => {
    mocks.eventListeners.clear();
    mocks.listen
        .mockReset()
        .mockImplementation(
            async (name: string, listener: (event: { payload: unknown }) => void) => {
                mocks.eventListeners.set(name, listener);
                return () => mocks.eventListeners.delete(name);
            },
        );
    mocks.closeHandler = undefined;
    mocks.focusHandler = undefined;
    mocks.editorUpdate = undefined;
    mocks.openMermaid = undefined;
    mocks.getMoraEditorAiProvider = undefined;
    mocks.getMoraEditorMarkdown = undefined;
    mocks.isTauri.mockReturnValue(false);
    mocks.setTheme.mockReset();
    localStorage.clear();
    mocks.aiKeyConfigured = false;
    mocks.aiKeyStatusResponses = [];
    mocks.systemFontFamilies = [];
    mocks.openDialog.mockReset();
    mocks.saveDialog.mockReset();
    mocks.mermaidPng.mockClear();
    mocks.markdownImports.clear();
    mocks.markdownResourcePlans.clear();
    mocks.markdownResourceFailures.clear();
    mocks.markdownResources.clear();
    mocks.markdownSaveWarning = null;
    mocks.saveAsFailures.clear();
    mocks.nextSave = undefined;
    mocks.nextSaveAs = undefined;
    mocks.nextResolvePathError = undefined;
    mocks.recentFiles = [];
    mocks.openMdxFailures.clear();
    mocks.saveFailures.clear();
    mocks.drafts.clear();
    mocks.diskContents.clear();
    mocks.diskRevisions.clear();
    mocks.unavailableDiskPaths.clear();
    mocks.workspaceFolderEntries.clear();
    mocks.workspaceIndexReports.clear();
    mocks.nextWorkspaceRefresh = undefined;
    mocks.libraryNotes = [];
    mocks.workspaceSession = null;
    mocks.updaterCheck.mockReset().mockResolvedValue("current");
    mocks.updaterDownload.mockReset().mockResolvedValue(true);
    mocks.updaterInstall.mockReset().mockResolvedValue(true);
    mocks.updaterClearError.mockReset();
    if (mocks.updaterState) {
        mocks.updaterState.phase.value = "idle";
        mocks.updaterState.version.value = "";
        mocks.updaterState.date.value = "";
        mocks.updaterState.notes.value = "";
        mocks.updaterState.downloadedBytes.value = 0;
        mocks.updaterState.totalBytes.value = null;
        mocks.updaterState.error.value = "";
    }
    Object.defineProperty(HTMLDialogElement.prototype, "showModal", {
        configurable: true,
        value() {
            this.setAttribute("open", "");
        },
    });
    Object.defineProperty(HTMLDialogElement.prototype, "close", {
        configurable: true,
        value() {
            this.removeAttribute("open");
        },
    });
    Object.defineProperty(URL, "createObjectURL", {
        configurable: true,
        value: vi.fn(() => "blob:restored-asset"),
    });
    Object.defineProperty(URL, "revokeObjectURL", {
        configurable: true,
        value: vi.fn(),
    });
    installCompactViewport(false);
});

afterEach(() => {
    cleanup?.();
    cleanup = undefined;
    document.body.innerHTML = "";
    vi.clearAllMocks();
});

describe("笔记模板新建", () => {
    it("取消模板不创建文档，确认后新建并保留当前未保存正文", async () => {
        const host = await mountApp();
        findButton(host, "新建 MDX")!.click();
        await nextTick();
        mocks.editorUpdate!("# 原有未保存正文");
        await nextTick();
        const originalName = host
            .querySelector(".menu-document-name")!
            .textContent!.trim();
        findButton(host, "从模板新建")!.click();
        await nextTick();
        expect(
            host.querySelector('[aria-labelledby="note-templates-title"]'),
        ).not.toBeNull();
        expect(host.querySelector(".note-template-preview")!.textContent).toContain(
            "## 会议目标",
        );
        host.querySelector<HTMLButtonElement>('[aria-label="关闭模板"]')!.click();
        await nextTick();
        expect(mocks.getMoraEditorMarkdown!()).toBe("# 原有未保存正文");
        findButton(host, "从模板新建")!.click();
        await nextTick();
        const format = host.querySelector<HTMLSelectElement>('[aria-label="文件格式"]')!;
        format.value = "markdown";
        format.dispatchEvent(new Event("change"));
        await nextTick();
        findButton(host, "创建笔记")!.click();
        await nextTick();
        expect(mocks.getMoraEditorMarkdown!()).toContain("## 会议目标");
        expect(host.querySelector('[aria-labelledby="note-templates-title"]')).toBeNull();
        expect(mocks.saveDialog).not.toHaveBeenCalled();
        openDocumentRow(host, originalName)!.click();
        await nextTick();
        expect(mocks.getMoraEditorMarkdown!()).toBe("# 原有未保存正文");
    });
});

describe("正文排版与清理", () => {
    it.each(["所见即所得", "仅源码", "垂直双栏"])(
        "%s 下排版当前正文并保存规范相对路径，不改写资源引用",
        async (view) => {
            const path = "C:\\notes\\typography.md";
            const source = "# 学习API\n\n![中文API](https://example.com/中文API.png)\n";
            const host = await mountMarkdownImport(path, source);
            findButton(host, view)!.click();
            await nextTick();
            const format = findButton(host, "中文排版（全文）");
            expect(format).toBeDefined();
            format!.click();
            await vi.waitFor(() =>
                expect(mocks.getMoraEditorMarkdown?.()).toBe(
                    "# 学习 API\n\n![中文API](https://example.com/中文API.png)\n",
                ),
            );
            findButton(host, "保存")!.click();
            await vi.waitFor(() =>
                expect(mocks.invoke).toHaveBeenCalledWith(
                    "save_markdown",
                    expect.objectContaining({
                        request: expect.objectContaining({
                            content:
                                "# 学习 API\n\n![中文API](https://example.com/中文API.png)\n",
                        }),
                    }),
                ),
            );
        },
    );

    it("清理行尾与空白行，保留硬换行和代码内容", async () => {
        const host = await mountMarkdownImport(
            "C:\\notes\\cleanup.md",
            "正文 \n硬换行  \n\n\n\n```\na   \n```\n",
        );
        expect(findButton(host, "清理行尾空白（全文）")).toBeDefined();
        findButton(host, "清理行尾空白（全文）")!.click();
        await nextTick();
        findButton(host, "合并多余空白行（全文）")!.click();
        await vi.waitFor(() =>
            expect(mocks.getMoraEditorMarkdown?.()).toBe(
                "正文\n硬换行  \n\n```\na   \n```\n",
            ),
        );
    });

    it("无文档时禁用排版命令，重复排版不把干净文档标为修改", async () => {
        const host = await mountApp();
        expect(findButton(host, "中文排版（全文）")?.disabled).toBe(true);
        findButton(host, "新建 MDX")!.click();
        await nextTick();
        findButton(host, "中文排版（全文）")!.click();
        await nextTick();
        await vi.waitFor(() => expect(host.textContent).toContain("无需更改"));
        expect(host.querySelector(".workspace-status")?.textContent).not.toBe("未保存");
    });
});

describe("App 自动保存原文件", () => {
    for (const changedOnDisk of [false, true]) {
        it(
            changedOnDisk
                ? "外部修改后不自动覆盖或弹出冲突框"
                : "启用后写回当前原文件，不调用另存为",
            async () => {
                mocks.isTauri.mockReturnValue(true);
                localStorage.setItem(
                    "mora.preferences.v1",
                    JSON.stringify({ autoSave: true }),
                );
                const path = "C:\\notes\\autosave.mdx";
                mocks.openDialog.mockResolvedValue([path]);
                const host = await mountApp();
                findButton(host, "打开文件")!.click();
                await vi.waitFor(() =>
                    expect(mocks.getMoraEditorMarkdown).toBeTypeOf("function"),
                );
                await vi.waitFor(() =>
                    expect(openDocumentRow(host, "autosave")).toBeDefined(),
                );
                vi.useFakeTimers();
                try {
                    mocks.editorUpdate!("# 自动保存正文");
                    await nextTick();
                    if (changedOnDisk)
                        mocks.diskRevisions.set(
                            path.toLowerCase(),
                            (mocks.diskRevisions.get(path.toLowerCase()) ?? 1) + 1,
                        );
                    await vi.advanceTimersByTimeAsync(5000);
                    const writes = mocks.invoke.mock.calls.filter(
                        ([command]) => command === "save_mdx",
                    );
                    expect(writes).toHaveLength(changedOnDisk ? 0 : 1);
                    expect(mocks.saveDialog).not.toHaveBeenCalled();
                    expect(
                        host.querySelector(
                            '[aria-labelledby="external-conflict-dialog-title"][open]',
                        ),
                    ).toBeNull();
                    if (!changedOnDisk)
                        expect(writes[0][1]).toMatchObject({
                            request: { path, content: "# 自动保存正文" },
                        });
                } finally {
                    vi.useRealTimers();
                }
            },
        );
    }
});

describe("App Web 预览启动", () => {
    it("短暂提示三秒后清空，重复操作重新计时，卸载释放计时器", async () => {
        vi.useFakeTimers();
        try {
            const host = await mountApp();
            findButton(host, "新建 MDX")!.click();
            await nextTick();
            expect(host.querySelector(".status-bar")?.textContent).toContain(
                "已新建文档",
            );
            await vi.advanceTimersByTimeAsync(2500);
            findButton(host, "新建 MDX")!.click();
            await nextTick();
            await vi.advanceTimersByTimeAsync(2500);
            expect(host.querySelector(".status-bar")?.textContent).toContain(
                "已新建文档",
            );
            await vi.advanceTimersByTimeAsync(501);
            expect(host.querySelector(".status-bar")?.textContent).not.toContain(
                "已新建文档",
            );
            expect(host.querySelector(".status-right")?.textContent).toContain("字");
            findButton(host, "新建 MDX")!.click();
            await nextTick();
            cleanup?.();
            cleanup = undefined;
            expect(vi.getTimerCount()).toBe(0);
        } finally {
            vi.useRealTimers();
        }
    });

    it("处理中提示持续到操作结束，取消保存不留下反馈", async () => {
        mocks.isTauri.mockReturnValue(true);
        const host = await mountApp();
        await vi.waitFor(() => expect(mocks.closeHandler).toBeDefined());
        findButton(host, "新建 MDX")!.click();
        await nextTick();
        const destination = deferred<string | null>();
        mocks.saveDialog.mockReturnValue(destination.promise);
        findButton(host, "保存")!.click();
        await nextTick();
        findButton(host, "仅源码")!.click();
        await nextTick();
        expect(host.querySelector(".status-bar")?.textContent).toContain("正在保存");
        vi.useFakeTimers();
        try {
            await vi.advanceTimersByTimeAsync(5000);
            expect(host.querySelector(".status-bar")?.textContent).toContain("正在保存");
            destination.resolve(null);
            await vi.advanceTimersByTimeAsync(0);
            await nextTick();
            expect(host.querySelector(".status-left")?.textContent?.trim()).toBe("");
        } finally {
            vi.useRealTimers();
        }
    });

    it("clears only watcher-owned status after recovery to active", async () => {
        mocks.isTauri.mockReturnValue(true);
        const host = await mountApp();
        await vi.waitFor(() =>
            expect(mocks.eventListeners.get("mora://file-watch-status")).toBeTypeOf(
                "function",
            ),
        );
        const publishWatcherStatus = mocks.eventListeners.get("mora://file-watch-status");
        if (!publishWatcherStatus) throw new Error("未注册文件监视状态监听器");

        publishWatcherStatus({
            payload: { state: "degraded", message: "文件监视已降级。" },
        });
        await nextTick();
        expect(host.textContent).toContain("文件监视已降级。");

        publishWatcherStatus({ payload: { state: "active", message: null } });
        await nextTick();
        expect(host.textContent).not.toContain("文件监视已降级。");

        publishWatcherStatus({
            payload: { state: "degraded", message: "文件监视再次降级。" },
        });
        mocks.openDialog.mockResolvedValue(["C:\\notes\\watcher-error.mdx"]);
        mocks.openMdxFailures.add("C:\\notes\\watcher-error.mdx");
        findButton(host, "打开文件")?.click();
        await vi.waitFor(() =>
            expect(host.textContent).toContain("无法打开 C:\\notes\\watcher-error.mdx"),
        );

        publishWatcherStatus({ payload: { state: "active", message: null } });
        await nextTick();
        expect(host.textContent).toContain("无法打开 C:\\notes\\watcher-error.mdx");
    });

    it("错误持续显示且可关闭，不会重新显示过期操作结果", async () => {
        mocks.isTauri.mockReturnValue(true);
        const host = await mountApp();
        await vi.waitFor(() => expect(mocks.closeHandler).toBeDefined());
        mocks.openDialog.mockResolvedValue(["C:\\notes\\failure.mdx"]);
        mocks.openMdxFailures.add("C:\\notes\\failure.mdx");
        vi.useFakeTimers();
        try {
            findButton(host, "打开文件")!.click();
            await vi.advanceTimersByTimeAsync(0);
            await nextTick();
            expect(host.querySelector('[role="status"]')?.textContent).toContain(
                "无法打开",
            );
            await vi.advanceTimersByTimeAsync(10000);
            expect(host.querySelector('[role="status"]')?.textContent).toContain(
                "无法打开",
            );
            host.querySelector<HTMLButtonElement>('[aria-label="查看提示详情"]')!.click();
            await nextTick();
            const detail = host.querySelector(".status-message-dialog p")!;
            for (const key of ["a", "c", "n"]) {
                const event = new KeyboardEvent("keydown", {
                    key,
                    ctrlKey: true,
                    bubbles: true,
                    cancelable: true,
                });
                detail.dispatchEvent(event);
                expect(event.defaultPrevented).toBe(false);
            }
            expect(host.querySelector(".mora-editor-stub")).toBeNull();
            host.querySelector<HTMLButtonElement>('[aria-label="关闭详情"]')!.click();
            host.querySelector<HTMLButtonElement>('[aria-label="关闭提示"]')!.click();
            await nextTick();
            expect(host.querySelector(".status-left")?.textContent?.trim()).toBe("");
        } finally {
            vi.useRealTimers();
        }
    });

    it("shows update checking under About and disables it in Web preview", async () => {
        const host = await mountApp();

        expect(topLevelMenuLabels(host, "关于")).toEqual(["检查更新"]);
        expect(
            findButton(host, "检查更新")
                ?.querySelector(".about-version")
                ?.textContent?.trim(),
        ).toBe(`v${appPackageVersion}`);
        expect(host.querySelector(".about-card")?.textContent).toContain(
            "所思所想，落笔成笺。",
        );
        expect(host.querySelector(".about-card")?.textContent).toContain(
            "像 Markdown 一样简洁书写，像 Word 一样方便分享。",
        );
        expect(findButton(host, "检查更新")?.disabled).toBe(true);
        expect(mocks.updaterCheck).not.toHaveBeenCalled();
    });

    it("鼠标悬停可展开并切换顶部菜单，移出延时收起且点击固定不闪关", async () => {
        vi.useFakeTimers();
        try {
            const host = await mountApp();
            const menuNamed = (label: string) =>
                Array.from(
                    host.querySelectorAll<HTMLDetailsElement>(".menu-bar > .menu-group"),
                ).find((group) => group.querySelector("summary")?.textContent === label)!;
            const dispatchPointer = (
                target: Element,
                type: "pointerenter" | "pointerleave",
                pointerType: "mouse" | "touch" = "mouse",
            ) => {
                target.dispatchEvent(
                    Object.assign(new MouseEvent(type, { bubbles: false }), {
                        pointerType,
                    }),
                );
            };

            const fileMenu = menuNamed("文件");
            const aboutMenuGroup = menuNamed("关于");

            dispatchPointer(fileMenu, "pointerenter", "touch");
            expect(fileMenu.open).toBe(false);

            dispatchPointer(fileMenu, "pointerenter", "mouse");
            expect(fileMenu.open).toBe(true);

            dispatchPointer(fileMenu, "pointerleave", "mouse");
            dispatchPointer(aboutMenuGroup, "pointerenter", "mouse");
            expect(fileMenu.open).toBe(false);
            expect(aboutMenuGroup.open).toBe(true);

            dispatchPointer(aboutMenuGroup, "pointerleave", "mouse");
            vi.advanceTimersByTime(119);
            expect(aboutMenuGroup.open).toBe(true);
            vi.advanceTimersByTime(1);
            expect(aboutMenuGroup.open).toBe(false);

            dispatchPointer(fileMenu, "pointerenter", "mouse");
            expect(fileMenu.open).toBe(true);
            fileMenu.querySelector("summary")!.dispatchEvent(
                new MouseEvent("click", {
                    bubbles: true,
                    cancelable: true,
                    detail: 1,
                }),
            );
            expect(fileMenu.open).toBe(true);

            dispatchPointer(fileMenu, "pointerleave", "mouse");
            vi.advanceTimersByTime(200);
            expect(fileMenu.open).toBe(true);

            fileMenu.querySelector("summary")!.dispatchEvent(
                new MouseEvent("click", {
                    bubbles: true,
                    cancelable: true,
                    detail: 1,
                }),
            );
            expect(fileMenu.open).toBe(false);
        } finally {
            vi.useRealTimers();
        }
    });

    it("runs a manual desktop check and reports the current version", async () => {
        mocks.isTauri.mockReturnValue(true);
        const host = await mountApp();
        await vi.waitFor(() =>
            expect(mocks.updaterCheck).toHaveBeenCalledWith({ silent: true }),
        );
        mocks.updaterCheck.mockClear();

        findButton(host, "检查更新")?.click();
        await vi.waitFor(() =>
            expect(mocks.updaterCheck).toHaveBeenCalledWith({ silent: false }),
        );
        await vi.waitFor(() =>
            expect(host.querySelector(".status-bar")?.textContent).toContain(
                "已是最新版",
            ),
        );
    });

    it("按文件职责重排菜单并显示完整快捷键", async () => {
        const host = await mountApp();
        const fileLabels = topLevelMenuLabels(host, "文件");
        const editLabels = topLevelMenuLabels(host, "编辑");
        const insertLabels = topLevelMenuLabels(host, "插入");
        const viewLabels = topLevelMenuLabels(host, "视图");
        const shortcutOf = (menuName: string, label: string) =>
            topLevelMenuCommands(host, menuName).find((item) => item.label === label)
                ?.shortcut;

        expect(fileLabels.some((label) => label?.endsWith("..."))).toBe(false);
        expect(fileLabels).toContain("历史版本");
        expect(fileLabels).not.toContain("工作区查找");
        expect(fileLabels.indexOf("另存为")).toBeLessThan(fileLabels.indexOf("历史版本"));
        expect(fileLabels.indexOf("历史版本")).toBeLessThan(
            fileLabels.indexOf("导出 Markdown"),
        );
        expect(shortcutOf("文件", "打开文件夹")).toBe("Ctrl+Shift+O");

        expect(editLabels.indexOf("查找")).toBeLessThan(editLabels.indexOf("工作区查找"));
        expect(editLabels.indexOf("工作区查找")).toBeLessThan(editLabels.indexOf("替换"));
        expect(editLabels[editLabels.length - 1]).toBe("偏好设置");
        expect(shortcutOf("编辑", "工作区查找")).toBe("Ctrl+Shift+F");
        expect(shortcutOf("编辑", "偏好设置")).toBe("Ctrl+,");
        expect(editLabels).not.toContain("笔记库与全文搜索...");

        expect(insertLabels).toContain("导入图片或附件");
        expect(insertLabels).toContain("附件管理");
        expect(insertLabels.indexOf("导入图片或附件")).toBeLessThan(
            insertLabels.indexOf("附件管理"),
        );
        expect(insertLabels).not.toContain("导入图片或附件...");
        expect(shortcutOf("插入", "无序列表")).toBe("Ctrl+L");
        expect(shortcutOf("插入", "有序列表")).toBe("Ctrl+Alt+L");
        expect(shortcutOf("插入", "任务列表")).toBe("Ctrl+T");

        expect(viewLabels.some((label) => label?.endsWith("..."))).toBe(false);
        expect(viewLabels).toEqual(
            expect.arrayContaining([
                "所见即所得",
                "垂直双栏",
                "仅源码",
                "工作区",
                "目录",
                "主题",
            ]),
        );
        expect(shortcutOf("视图", "工作区")).toBe("Ctrl+Shift+B");
        expect(shortcutOf("视图", "目录")).toBe("Ctrl+Shift+J");
        expect(shortcutOf("视图", "主题")).toBe("Ctrl+Shift+T");
        expect(viewLabels).not.toContain("历史版本");
        expect(viewLabels).not.toContain("偏好设置");
        expect(viewLabels).not.toContain("光标移到文首");
        expect(viewLabels).not.toContain("光标移到文末");
    });

    it("opens current-document attachment management from the insert menu", async () => {
        const host = await mountApp();
        findButton(host, "新建 MDX")?.click();
        await vi.waitFor(() =>
            expect(findButton(host, "附件管理")?.disabled).toBe(false),
        );

        findButton(host, "附件管理")?.click();
        await nextTick();

        const dialog = host.querySelector<HTMLElement>(
            '[aria-labelledby="attachment-title"]',
        );
        expect(dialog?.textContent).toContain("附件管理");
        expect(dialog?.textContent).toContain("还没有附件");
    });

    it("执行应用级快捷键并切换对应界面", async () => {
        mocks.openDialog.mockResolvedValueOnce("C:\\快捷键工作区");
        const host = await mountApp();

        window.dispatchEvent(
            new KeyboardEvent("keydown", {
                bubbles: true,
                ctrlKey: true,
                shiftKey: true,
                key: "O",
            }),
        );
        await vi.waitFor(() =>
            expect(mocks.openDialog).toHaveBeenCalledWith({
                directory: true,
                multiple: false,
            }),
        );

        window.dispatchEvent(
            new KeyboardEvent("keydown", {
                bubbles: true,
                ctrlKey: true,
                shiftKey: true,
                key: "B",
            }),
        );
        await nextTick();
        expect(host.querySelector(".workspace-sidebar")).toBeNull();

        findButton(host, "新建 MDX")?.click();
        await nextTick();
        mocks.editorUpdate?.("# 标题");
        await nextTick();
        window.dispatchEvent(
            new KeyboardEvent("keydown", {
                bubbles: true,
                ctrlKey: true,
                shiftKey: true,
                key: "J",
            }),
        );
        await nextTick();
        expect(host.querySelector(".toc-sidebar")).toBeNull();

        window.dispatchEvent(
            new KeyboardEvent("keydown", {
                bubbles: true,
                ctrlKey: true,
                shiftKey: true,
                key: "T",
            }),
        );
        await nextTick();
        expect(host.querySelector(".theme-picker")).not.toBeNull();

        window.dispatchEvent(
            new KeyboardEvent("keydown", {
                bubbles: true,
                ctrlKey: true,
                key: ",",
            }),
        );
        await nextTick();
        expect(host.querySelector('[aria-labelledby="settings-title"]')).not.toBeNull();
    });

    it("按 Markdown、Word、PDF、打印顺序提供导出，并在取消时不调用 Tauri", async () => {
        const host = await mountApp();
        expect(host.querySelector(".window-controls")).toBeNull();
        findButton(host, "新建 MDX")?.click();
        await nextTick();

        const fileMenu = host.querySelector(".menu-bar .menu-group .menu-popup");
        const labels = Array.from(fileMenu?.querySelectorAll("button") ?? []).map(
            (button) => button.querySelector("span")?.textContent?.trim(),
        );
        expect(labels).toEqual(
            expect.arrayContaining(["导出 Markdown", "导出 Word", "导出 PDF", "打印"]),
        );
        expect(labels.indexOf("导出 Markdown")).toBeLessThan(labels.indexOf("导出 Word"));
        expect(labels.indexOf("导出 Word")).toBeLessThan(labels.indexOf("导出 PDF"));
        expect(labels.indexOf("导出 PDF")).toBeLessThan(labels.indexOf("打印"));

        mocks.saveDialog.mockResolvedValueOnce(null).mockResolvedValueOnce(null);
        const invokeCallsBeforeExport = mocks.invoke.mock.calls.length;
        findButton(host, "导出 Word")?.click();
        await vi.waitFor(() => expect(mocks.saveDialog).toHaveBeenCalledTimes(1));
        findButton(host, "导出 PDF")?.click();
        await vi.waitFor(() => expect(mocks.saveDialog).toHaveBeenCalledTimes(2));

        expect(mocks.saveDialog).toHaveBeenNthCalledWith(1, {
            defaultPath: "未命名文档 1.docx",
            filters: [{ name: "Word 文档", extensions: ["docx"] }],
        });
        expect(mocks.saveDialog).toHaveBeenNthCalledWith(2, {
            defaultPath: "未命名文档 1.pdf",
            filters: [{ name: "PDF 文档", extensions: ["pdf"] }],
        });
        expect(mocks.invoke.mock.calls).toHaveLength(invokeCallsBeforeExport);
    });

    it("主题选择框内操作保持打开，点击框外关闭", async () => {
        const host = await mountApp();

        findButton(host, "主题")?.click();
        await nextTick();
        expect(host.querySelector(".theme-picker")).not.toBeNull();

        host.querySelector(".theme-picker-header")!.dispatchEvent(
            new Event("pointerdown", { bubbles: true }),
        );
        await nextTick();
        expect(host.querySelector(".theme-picker")).not.toBeNull();
        const choice = host.querySelector<HTMLButtonElement>(
            '[data-theme-choice="wisteria"]',
        )!;
        choice.dispatchEvent(new Event("pointerdown", { bubbles: true }));
        choice.click();
        await nextTick();
        expect(document.documentElement.dataset.theme).toBe("wisteria");
        expect(
            JSON.parse(localStorage.getItem("mora.preferences.v1") ?? "{}"),
        ).toMatchObject({ theme: "wisteria" });

        expect(host.querySelector(".theme-picker")).not.toBeNull();
        expect(host.querySelector('[aria-label="关闭主题选择"]')).toBeNull();
        host.querySelector(".workspace-sidebar")!.dispatchEvent(
            new Event("pointerdown", { bubbles: true }),
        );
        await nextTick();
        expect(host.querySelector(".theme-picker")).toBeNull();
    });

    it("主题选择框支持 Esc 关闭", async () => {
        const host = await mountApp();
        findButton(host, "主题")?.click();
        await nextTick();
        expect(host.querySelector(".theme-picker")).not.toBeNull();
        window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
        await nextTick();
        expect(host.querySelector(".theme-picker")).toBeNull();
    });

    it("在 Tauri 中把黛蓝主题同步为原生深色窗口", async () => {
        mocks.isTauri.mockReturnValue(true);
        localStorage.setItem(
            "mora.preferences.v1",
            JSON.stringify({ theme: "dai-blue" }),
        );

        await mountApp();

        await vi.waitFor(() => expect(mocks.setTheme).toHaveBeenCalledWith("dark"));
    });

    it("opens Mermaid diagrams in the app viewer and exports the active diagram", async () => {
        mocks.isTauri.mockReturnValue(true);
        mocks.saveDialog.mockResolvedValue("C:\\notes\\流程图.png");
        const host = await mountApp();
        findButton(host, "新建 MDX")?.click();
        await vi.waitFor(() => expect(mocks.openMermaid).toBeTypeOf("function"));

        mocks.openMermaid?.({
            activeIndex: 0,
            diagrams: [
                {
                    label: "流程图",
                    source: "flowchart LR\nA --> B",
                    svg: '<svg viewBox="0 0 800 500"></svg>',
                },
            ],
        });
        await nextTick();

        const dialog = host.querySelector<HTMLDialogElement>(".mermaid-viewer-dialog");
        await vi.waitFor(() => expect(dialog?.open).toBe(true));
        expect(host.textContent).toContain("流程图");
        window.dispatchEvent(
            new KeyboardEvent("keydown", {
                bubbles: true,
                ctrlKey: true,
                shiftKey: true,
                key: "p",
            }),
        );
        await nextTick();
        expect(host.querySelector("input[aria-label='搜索命令']")).toBeNull();

        host.querySelector<HTMLButtonElement>('button[aria-label="导出 PNG"]')?.click();
        await vi.waitFor(() =>
            expect(mocks.invoke).toHaveBeenCalledWith("export_diagram_png", {
                path: "C:\\notes\\流程图.png",
                base64: "cG5nLWRhdGE=",
            }),
        );

        host.querySelector<HTMLButtonElement>('button[aria-label="关闭查看器"]')?.click();
        await vi.waitFor(() => expect(dialog?.open).toBe(false));
    });

    it("opens the command palette and runs the existing file-menu new action", async () => {
        const host = await mountApp();
        window.dispatchEvent(
            new KeyboardEvent("keydown", {
                bubbles: true,
                ctrlKey: true,
                shiftKey: true,
                key: "p",
            }),
        );
        await vi.waitFor(() =>
            expect(host.querySelector("input[aria-label='搜索命令']")).not.toBeNull(),
        );

        const input = host.querySelector<HTMLInputElement>(
            "input[aria-label='搜索命令']",
        );
        if (input) input.value = "新建";
        input?.dispatchEvent(new InputEvent("input", { bubbles: true, data: "新建" }));
        input?.dispatchEvent(
            new KeyboardEvent("keydown", { bubbles: true, key: "Enter" }),
        );

        await vi.waitFor(() => expect(host.textContent).toContain("未命名文档 1"));
    });

    it("lists disabled document commands without running them when no document is open", async () => {
        const host = await mountApp();
        window.dispatchEvent(
            new KeyboardEvent("keydown", {
                bubbles: true,
                ctrlKey: true,
                shiftKey: true,
                key: "p",
            }),
        );
        await vi.waitFor(() => expect(host.textContent).toContain("保存"));
        expect(
            host
                .querySelector("[data-command-id='file.save']")
                ?.getAttribute("aria-disabled"),
        ).toBe("true");
    });

    it("设置工作区打开时不叠加命令面板", async () => {
        const host = await mountApp();
        findButton(host, "偏好设置")?.click();
        const settings = await vi.waitFor(() => {
            const element = host.querySelector<HTMLElement>(
                '[aria-labelledby="settings-title"]',
            );
            expect(element).not.toBeNull();
            expect(document.activeElement).toBe(element);
            return element;
        });

        window.dispatchEvent(
            new KeyboardEvent("keydown", {
                bubbles: true,
                ctrlKey: true,
                shiftKey: true,
                key: "p",
            }),
        );
        await nextTick();

        expect(host.querySelector("input[aria-label='搜索命令']")).toBeNull();
        expect(settings?.isConnected).toBe(true);
        expect(document.activeElement).toBe(settings);
    });

    it("通过命令面板打开设置工作区后交接焦点", async () => {
        const host = await mountApp();
        window.dispatchEvent(
            new KeyboardEvent("keydown", {
                bubbles: true,
                ctrlKey: true,
                shiftKey: true,
                key: "p",
            }),
        );
        const input = await vi.waitFor(() => {
            const element = host.querySelector<HTMLInputElement>(
                "input[aria-label='搜索命令']",
            );
            expect(element).not.toBeNull();
            return element;
        });
        if (!input) throw new Error("未找到命令搜索框");
        input.value = "偏好设置";
        input.dispatchEvent(new Event("input", { bubbles: true }));
        await nextTick();
        input.dispatchEvent(
            new KeyboardEvent("keydown", { bubbles: true, key: "Enter" }),
        );

        const settings = await vi.waitFor(() => {
            const element = host.querySelector<HTMLElement>(
                '[aria-labelledby="settings-title"]',
            );
            expect(element).not.toBeNull();
            return element;
        });
        expect(settings?.contains(document.activeElement)).toBe(true);
        expect(host.querySelector("input[aria-label='搜索命令']")).toBeNull();
    });

    it("restores palette focus when unsaved history exits without opening a modal", async () => {
        const host = await mountApp();
        findButton(host, "新建 MDX")?.click();
        await vi.waitFor(() => expect(host.textContent).toContain("未命名文档 1"));
        const trigger = findButton(host, "偏好设置");
        if (!trigger) throw new Error("未找到命令面板启动焦点");
        trigger.focus();

        window.dispatchEvent(
            new KeyboardEvent("keydown", {
                bubbles: true,
                ctrlKey: true,
                shiftKey: true,
                key: "p",
            }),
        );
        const input = await vi.waitFor(() => {
            const element = host.querySelector<HTMLInputElement>(
                "input[aria-label='搜索命令']",
            );
            expect(element).not.toBeNull();
            return element;
        });
        if (!input) throw new Error("未找到命令搜索框");
        input.value = "历史版本";
        input.dispatchEvent(new Event("input", { bubbles: true }));
        await nextTick();
        input.dispatchEvent(
            new KeyboardEvent("keydown", { bubbles: true, key: "Enter" }),
        );

        await vi.waitFor(() => {
            expect(host.textContent).toContain("请先保存笔记，再查看历史版本");
            expect(host.querySelector("input[aria-label='搜索命令']")).toBeNull();
            expect(document.activeElement).toBe(trigger);
        });
    });

    it.each([
        ["新建 Markdown", "Markdown"],
        ["新建 MDX", "MDX"],
    ])("通过欢迎页%s，创建 %s 文档并聚焦编辑区", async (label, format) => {
        const host = document.createElement("div");
        document.body.append(host);
        const app = createApp(App);
        app.mount(host);
        cleanup = () => app.unmount();

        await nextTick();

        const welcome = host.querySelector(".workspace-welcome");
        expect(welcome).not.toBeNull();
        expect(host.querySelector(".mora-editor-stub")).toBeNull();
        expect(host.textContent).not.toContain("未命名文档 1");

        const button = Array.from(welcome!.querySelectorAll("button")).find(
            (candidate) => candidate.querySelector("strong")?.textContent === label,
        );
        expect(button).toBeDefined();
        button!.click();
        await vi.waitFor(() => {
            expect(host.textContent).toContain("未命名文档 1");
            expect(host.querySelector(".mora-editor-stub")).not.toBeNull();
            expect(host.querySelector(".menu-document-format")?.textContent?.trim()).toBe(
                format,
            );
            expect(mocks.focusEditor).toHaveBeenCalledOnce();
        });

        expect(mocks.getCurrentWindow).not.toHaveBeenCalled();
        expect(mocks.invoke).not.toHaveBeenCalled();
        expect(mocks.getMoraEditorAiProvider?.()).toBeUndefined();
    });

    it("新建文档的状态栏不再显示保存位置", async () => {
        const host = document.createElement("div");
        document.body.append(host);
        const app = createApp(App);
        app.mount(host);
        cleanup = () => app.unmount();

        findButton(host, "新建 MDX")?.click();
        await vi.waitFor(() => {
            expect(host.querySelector(".mora-editor-stub")).not.toBeNull();
        });

        expect(host.querySelector(".status-bar .path")).toBeNull();
        expect(host.querySelector(".status-bar")?.textContent).not.toContain(
            "未指定保存位置",
        );
    });

    it("编辑内容后仍不调用 Tauri 草稿 IPC", async () => {
        const host = document.createElement("div");
        document.body.append(host);
        const app = createApp(App);
        app.mount(host);
        cleanup = () => app.unmount();

        findButton(host, "新建 MDX")!.click();
        await vi.waitFor(() => {
            expect(mocks.moraEditorMounted).toHaveBeenCalledTimes(1);
        });

        vi.useFakeTimers();
        try {
            mocks.editorUpdate?.("Web 预览编辑");
            await nextTick();
            await vi.waitFor(() =>
                expect(
                    openDocumentRow(host, "未命名文档 1")?.querySelector(
                        ".workspace-status",
                    )?.textContent,
                ).toBe("未保存"),
            );
            expect(host.querySelector(".status-bar")?.textContent).not.toContain(
                "未保存",
            );
            await vi.advanceTimersByTimeAsync(1600);

            expect(mocks.invoke).not.toHaveBeenCalled();
        } finally {
            vi.useRealTimers();
        }
    });

    it("按 Unicode 字符而不是 UTF-16 单元统计字数", async () => {
        const host = document.createElement("div");
        document.body.append(host);
        const app = createApp(App);
        app.mount(host);
        cleanup = () => app.unmount();

        findButton(host, "新建 MDX")!.click();
        await vi.waitFor(() => {
            expect(mocks.moraEditorMounted).toHaveBeenCalledTimes(1);
        });

        mocks.editorUpdate?.("你好😀");
        await vi.waitFor(() => expect(host.textContent).toContain("3 字"));
    });

    it("新笔记在菜单栏显示编号名称且不渲染标题和标签输入", async () => {
        const host = document.createElement("div");
        document.body.append(host);
        const app = createApp(App);
        app.mount(host);
        cleanup = () => app.unmount();

        findButton(host, "新建 MDX")!.click();
        await vi.waitFor(() => {
            expect(mocks.moraEditorMounted).toHaveBeenCalledTimes(1);
        });

        const documentName = host.querySelector(".menu-document-name");
        expect(documentName?.textContent?.trim()).toBe("未命名文档 1");
        expect(documentName?.getAttribute("title")).toBe("未命名文档 1");
        expect(host.querySelector(".title-input")).toBeNull();
        expect(host.querySelector('input[aria-label="添加标签"]')).toBeNull();
        expect(mocks.invoke).not.toHaveBeenCalled();
    });

    it("Web 预览打开 AI 设置时仍不访问凭据 IPC", async () => {
        const host = document.createElement("div");
        document.body.append(host);
        const app = createApp(App);
        app.mount(host);
        cleanup = () => app.unmount();
        const settingsButton = findButton(host, "偏好设置");

        settingsButton?.click();
        await nextTick();

        findButton(host, "AI")?.click();
        await nextTick();

        expect(host.querySelector('[aria-labelledby="settings-title"]')).not.toBeNull();
        expect(host.textContent).toContain("未配置");
        expect(mocks.invoke).not.toHaveBeenCalled();
    });

    it("在设置工作区与编辑器之间切换时保留同一个编辑器实例", async () => {
        const host = await mountApp();
        findButton(host, "新建 MDX")?.click();
        await vi.waitFor(() => {
            expect(mocks.moraEditorMounted).toHaveBeenCalledTimes(1);
        });
        const editor = host.querySelector(".mora-editor-stub");

        findButton(host, "偏好设置")?.click();
        await nextTick();

        const editorWorkspace = host.querySelector<HTMLElement>(".editor-workspace");
        const settingsWorkspace = host.querySelector<HTMLElement>(".settings-workspace");
        expect(settingsWorkspace?.parentElement).toBe(host.querySelector(".main-body"));
        expect(editorWorkspace?.style.display).toBe("none");
        expect(host.querySelector(".mora-editor-stub")).toBe(editor);
        expect(mocks.moraEditorMounted).toHaveBeenCalledTimes(1);

        findButton(host, "返回编辑器")?.click();
        await nextTick();

        expect(host.querySelector(".settings-workspace")).toBeNull();
        expect(editorWorkspace?.style.display).not.toBe("none");
        expect(host.querySelector(".mora-editor-stub")).toBe(editor);
        expect(mocks.moraEditorMounted).toHaveBeenCalledTimes(1);
    });

    it.each([
        [String.raw`\\?\C:\notes\today.mdx`, String.raw`C:\notes\today.mdx`],
        [
            String.raw`\\?\UNC\server\share\today.mdx`,
            String.raw`\\server\share\today.mdx`,
        ],
        [String.raw`C:\notes\today.mdx`, String.raw`C:\notes\today.mdx`],
        [String.raw`\\server\share\today.mdx`, String.raw`\\server\share\today.mdx`],
        ["/home/notes/today.mdx", "/home/notes/today.mdx"],
    ])("最近菜单显示可读路径并使用原路径打开：%s", async (path, displayedPath) => {
        const host = await mountAppWithRecentFiles([path]);
        const button = host.querySelector<HTMLButtonElement>("[data-recent-menu-path]");
        expect(button?.querySelector(".shortcut")?.textContent).toBe(displayedPath);
        expect(button?.title).toBe(displayedPath);
        button!.click();
        await vi.waitFor(() =>
            expect(mocks.invoke).toHaveBeenCalledWith("open_mdx", { path }),
        );
    });

    it("includes the existing recent-file submenu actions", async () => {
        const host = await mountAppWithRecentFiles(["C:\\Notes\\today.mdx"]);
        window.dispatchEvent(
            new KeyboardEvent("keydown", {
                bubbles: true,
                ctrlKey: true,
                shiftKey: true,
                key: "p",
            }),
        );
        await vi.waitFor(() => expect(host.textContent).toContain("today.mdx"));
        expect(
            Array.from(host.querySelectorAll("[data-command-id]")).some(
                (element) =>
                    element.getAttribute("data-command-id") ===
                    "recent.open.C:\\Notes\\today.mdx",
            ),
        ).toBe(true);
        expect(host.querySelector("[data-command-id='recent.show-all']")).not.toBeNull();
        expect(host.querySelector("[data-command-id='recent.clear']")).not.toBeNull();
        expect(host.textContent).toContain("查看全部……");
        expect(host.textContent).toContain("清空最近打开");
    });
});

describe("App 多文档工作区", () => {
    it("opens the workspace after opening a folder and keeps edge controls in the status bar", async () => {
        mocks.isTauri.mockReturnValue(true);
        mocks.workspaceSession = {
            version: 1,
            documents: [],
            folderPaths: [],
            expandedPaths: [],
            activeDocumentId: null,
            sidebarCollapsed: true,
            sidebarWidth: 260,
        };
        mocks.openDialog.mockResolvedValue("C:\\Root");
        const host = document.createElement("div");
        document.body.append(host);
        const app = createApp(App);
        app.mount(host);
        cleanup = () => app.unmount();

        findButton(host, "打开文件夹")?.click();
        await vi.waitFor(() =>
            expect(host.querySelector(".workspace-sidebar")).not.toBeNull(),
        );
        const status = host.querySelector(".status-bar");
        expect(status?.firstElementChild?.getAttribute("aria-label")).toBe("隐藏工作区");
        expect(status?.lastElementChild?.getAttribute("aria-label")).toBe(
            "当前文档没有目录",
        );
    });

    it("refreshes only the selected sidebar root and reports its index totals", async () => {
        mocks.isTauri.mockReturnValue(true);
        mocks.workspaceSession = {
            version: 1,
            documents: [],
            folderPaths: [],
            expandedPaths: [],
            activeDocumentId: null,
            sidebarCollapsed: false,
            sidebarWidth: 260,
        };
        mocks.openDialog.mockResolvedValue("C:\\notes");
        const host = await mountApp();

        findButton(host, "打开文件夹")?.click();
        await vi.waitFor(() =>
            expect(host.querySelector('[aria-label="刷新 notes"]')).not.toBeNull(),
        );
        mocks.invoke.mockClear();
        mocks.workspaceIndexReports.set(
            "c:\\notes",
            indexRefresh({ indexed: 3, removed: 1, unchanged: 8 }),
        );

        host.querySelector<HTMLButtonElement>('[aria-label="刷新 notes"]')?.click();

        await vi.waitFor(() =>
            expect(mocks.invoke).toHaveBeenCalledWith("refresh_workspace_folder", {
                path: "C:\\notes",
            }),
        );
        expect(
            mocks.invoke.mock.calls.filter(
                ([command]) => command === "refresh_workspace_folder",
            ),
        ).toHaveLength(1);
        await vi.waitFor(() =>
            expect(host.querySelector(".status-bar")?.textContent).toContain(
                "索引已刷新：更新 3，移除 1，跳过 8，失败 0",
            ),
        );
    });

    it("opens workspace search from the existing index without rescanning folders", async () => {
        mocks.isTauri.mockReturnValue(true);
        mocks.workspaceSession = {
            version: 1,
            documents: [],
            folderPaths: ["C:\\notes"],
            expandedPaths: [],
            activeDocumentId: null,
            sidebarCollapsed: false,
            sidebarWidth: 260,
        };
        const host = await mountApp();
        await vi.waitFor(() =>
            expect(mocks.invoke).toHaveBeenCalledWith("refresh_workspace_folder", {
                path: "C:\\notes",
            }),
        );
        const refreshCalls = mocks.invoke.mock.calls.filter(
            ([command]) => command === "refresh_workspace_folder",
        ).length;

        findButton(host, "工作区查找")?.click();

        await vi.waitFor(() => expect(mocks.invoke).toHaveBeenCalledWith("list_notes"));
        expect(
            mocks.invoke.mock.calls.filter(
                ([command]) => command === "refresh_workspace_folder",
            ),
        ).toHaveLength(refreshCalls);
    });

    it("waits for incremental folder refresh before reloading workspace search", async () => {
        mocks.isTauri.mockReturnValue(true);
        mocks.workspaceSession = {
            version: 1,
            documents: [],
            folderPaths: ["C:\\notes"],
            expandedPaths: [],
            activeDocumentId: null,
            sidebarCollapsed: false,
            sidebarWidth: 260,
        };
        const host = await mountApp();
        await vi.waitFor(() =>
            expect(mocks.invoke).toHaveBeenCalledWith("refresh_workspace_folder", {
                path: "C:\\notes",
            }),
        );
        findButton(host, "工作区查找")?.click();
        await vi.waitFor(() => expect(mocks.invoke).toHaveBeenCalledWith("list_notes"));
        const initialListCalls = mocks.invoke.mock.calls.filter(
            ([command]) => command === "list_notes",
        ).length;
        const pending = deferred<WorkspaceRefreshResult>();
        mocks.nextWorkspaceRefresh = pending.promise;

        findButton(host, "刷新列表")?.click();

        await vi.waitFor(() =>
            expect(mocks.invoke).toHaveBeenCalledWith("refresh_workspace_folder", {
                path: "C:\\notes",
            }),
        );
        expect(
            mocks.invoke.mock.calls.filter(([command]) => command === "list_notes"),
        ).toHaveLength(initialListCalls);

        pending.resolve(
            workspaceRefreshResult(
                "C:\\notes",
                indexRefresh({ indexed: 1, removed: 2, unchanged: 5 }),
            ),
        );
        await vi.waitFor(() =>
            expect(
                mocks.invoke.mock.calls.filter(([command]) => command === "list_notes"),
            ).toHaveLength(initialListCalls + 1),
        );
        expect(host.querySelector(".status-bar")?.textContent).toContain(
            "索引已刷新：更新 1，移除 2，跳过 5，失败 0",
        );
    });

    it("explains workspace auto-indexing when search has no results", async () => {
        const host = await mountApp();

        findButton(host, "工作区查找")?.click();

        await vi.waitFor(() =>
            expect(host.textContent).toContain(
                "打开工作区会自动建立索引，也可以刷新当前工作区。",
            ),
        );
    });

    it("waits for workspace indexing before checking document revisions on focus", async () => {
        mocks.isTauri.mockReturnValue(true);
        mocks.diskContents.set("c:\\notes\\a.mdx", "# a");
        mocks.workspaceSession = {
            version: 1,
            documents: [
                {
                    id: "document-a",
                    path: "C:\\notes\\a.mdx",
                    sourceKind: "mdx",
                    importSourcePath: null,
                    draftKey: "draft-a",
                },
            ],
            folderPaths: ["C:\\notes"],
            expandedPaths: ["C:\\notes"],
            activeDocumentId: "document-a",
            sidebarCollapsed: false,
            sidebarWidth: 260,
        };
        await mountApp();
        await vi.waitFor(() => expect(mocks.focusHandler).toBeTypeOf("function"));
        await vi.waitFor(() =>
            expect(mocks.invoke).toHaveBeenCalledWith("refresh_workspace_folder", {
                path: "C:\\notes",
            }),
        );
        mocks.invoke.mockClear();
        const pending = deferred<WorkspaceRefreshResult>();
        mocks.nextWorkspaceRefresh = pending.promise;

        const focused = mocks.focusHandler?.({ payload: true });

        await vi.waitFor(() =>
            expect(mocks.invoke).toHaveBeenCalledWith("refresh_workspace_folder", {
                path: "C:\\notes",
            }),
        );
        expect(
            mocks.invoke.mock.calls.some(([command]) => command === "get_disk_revisions"),
        ).toBe(false);

        pending.resolve(
            workspaceRefreshResult("C:\\notes", indexRefresh({ unchanged: 1 })),
        );
        await focused;
        const commands = mocks.invoke.mock.calls.map(([command]) => command);
        expect(commands.indexOf("refresh_workspace_folder")).toBeLessThan(
            commands.indexOf("get_disk_revisions"),
        );
    });

    it("关闭文件夹后清空工作树并反馈结果", async () => {
        mocks.isTauri.mockReturnValue(true);
        mocks.workspaceSession = {
            version: 1,
            documents: [],
            folderPaths: [],
            expandedPaths: [],
            activeDocumentId: null,
            sidebarCollapsed: false,
            sidebarWidth: 260,
        };
        mocks.openDialog.mockResolvedValue("C:\\Root");
        const host = document.createElement("div");
        document.body.append(host);
        const app = createApp(App);
        app.mount(host);
        cleanup = () => app.unmount();

        findButton(host, "打开文件夹")?.click();
        await vi.waitFor(() =>
            expect(host.querySelector('[aria-label="关闭文件夹 Root"]')).not.toBeNull(),
        );
        host.querySelector<HTMLButtonElement>('[aria-label="关闭文件夹 Root"]')?.click();

        await vi.waitFor(() =>
            expect(host.querySelector('[aria-label="关闭文件夹 Root"]')).toBeNull(),
        );
        expect(
            host.querySelector('.workspace-sidebar [aria-label="打开文件夹"]'),
        ).not.toBeNull();
        expect(host.textContent).not.toContain("尚未打开文件夹");
        expect(host.textContent).toContain("已关闭文件夹");
    });

    it("关闭文件夹不会因路径二次解析失败而中断", async () => {
        mocks.isTauri.mockReturnValue(true);
        mocks.workspaceSession = {
            version: 1,
            documents: [],
            folderPaths: [],
            expandedPaths: [],
            activeDocumentId: null,
            sidebarCollapsed: false,
            sidebarWidth: 260,
        };
        mocks.openDialog.mockResolvedValue("C:\\Root");
        const host = document.createElement("div");
        document.body.append(host);
        const app = createApp(App);
        app.mount(host);
        cleanup = () => app.unmount();

        findButton(host, "打开文件夹")?.click();
        await vi.waitFor(() =>
            expect(host.querySelector('[aria-label="关闭文件夹 Root"]')).not.toBeNull(),
        );
        mocks.nextResolvePathError = new Error("关闭路径解析失败");
        host.querySelector<HTMLButtonElement>('[aria-label="关闭文件夹 Root"]')?.click();

        await vi.waitFor(() => expect(host.textContent).toContain("已关闭文件夹"));
        expect(host.querySelector('[aria-label="关闭文件夹 Root"]')).toBeNull();
    });

    it("uses mutually exclusive side overlays at 980px and preserves wide preferences", async () => {
        const viewport = installCompactViewport(true);
        mocks.isTauri.mockReturnValue(true);
        mocks.diskContents.set("c:\\notes\\a.mdx", "# a");
        mocks.workspaceFolderEntries.set("c:\\notes", [
            {
                path: "C:\\notes\\a.mdx",
                name: "a.mdx",
                kind: "mdx",
                children: [],
            },
        ]);
        mocks.workspaceSession = {
            version: 1,
            documents: [
                {
                    id: "compact-a",
                    path: "C:\\notes\\a.mdx",
                    sourceKind: "mdx",
                    importSourcePath: null,
                    draftKey: "compact-a-draft",
                },
            ],
            folderPaths: ["C:\\notes"],
            expandedPaths: ["C:\\notes"],
            activeDocumentId: "compact-a",
            sidebarCollapsed: false,
            sidebarWidth: 260,
        };
        const host = document.createElement("div");
        document.body.append(host);
        const app = createApp(App);
        app.mount(host);
        cleanup = () => app.unmount();

        await vi.waitFor(() =>
            expect(host.querySelector('[aria-label="显示工作区"]')).not.toBeNull(),
        );
        host.querySelector<HTMLButtonElement>('[aria-label="显示工作区"]')?.click();
        await nextTick();
        expect(host.querySelector(".workspace-sidebar.is-compact")).not.toBeNull();
        folderDocumentRow(host, "a.mdx")?.click();
        await nextTick();
        expect(host.querySelector(".workspace-sidebar")).toBeNull();

        host.querySelector<HTMLButtonElement>('[aria-label="显示工作区"]')?.click();
        await nextTick();
        expect(host.querySelector(".workspace-sidebar.is-compact")).not.toBeNull();
        host.querySelector<HTMLButtonElement>('[aria-label="显示目录"]')?.click();
        await nextTick();
        expect(host.querySelector(".workspace-sidebar")).toBeNull();
        expect(host.querySelector(".toc-sidebar.is-compact")).not.toBeNull();

        viewport.setCompact(false);
        await nextTick();
        expect(host.querySelector(".workspace-sidebar:not(.is-compact)")).not.toBeNull();
        expect(host.querySelector(".toc-sidebar:not(.is-compact)")).not.toBeNull();
    });

    it("桌面启动恢复精确草稿且不创建隐式未命名文档", async () => {
        mocks.isTauri.mockReturnValue(true);
        mocks.workspaceSession = {
            version: 1,
            documents: [
                {
                    id: "restored-document",
                    path: "C:\\notes\\restored.mdx",
                    sourceKind: "mdx",
                    importSourcePath: null,
                    draftKey: "exact-restored-draft",
                },
            ],
            folderPaths: [],
            expandedPaths: [],
            activeDocumentId: "restored-document",
            sidebarCollapsed: false,
            sidebarWidth: 260,
        };
        mocks.drafts.set("exact-restored-draft", {
            path: "C:\\notes\\restored.mdx",
            title: "恢复文档",
            content: "# 未保存草稿",
            meta: null,
            newResources: [],
            updatedAt: "2026-08-02T00:00:00.000Z",
        });
        const host = document.createElement("div");
        document.body.append(host);
        const app = createApp(App);
        app.mount(host);
        cleanup = () => app.unmount();

        await vi.waitFor(() => {
            expect(host.textContent).toContain("恢复文档");
            expect(mocks.getMoraEditorMarkdown?.()).toBe("# 未保存草稿");
        });

        expect(mocks.invoke).toHaveBeenCalledWith("read_workspace_session");
        expect(mocks.invoke).toHaveBeenCalledWith("read_draft", {
            key: "exact-restored-draft",
        });
        expect(host.textContent).not.toContain("未命名文档 1");
        expect(mocks.invoke).not.toHaveBeenCalledWith("create_mdx");
    });

    it("首次切换到非活动恢复文档时水合该文档资源且不污染其他文档", async () => {
        mocks.isTauri.mockReturnValue(true);
        mocks.diskContents.set("c:\\notes\\b.mdx", "![恢复图](assets/restored.png)");
        mocks.workspaceSession = {
            version: 1,
            documents: [
                {
                    id: "restored-a",
                    path: "C:\\notes\\a.mdx",
                    sourceKind: "mdx",
                    importSourcePath: null,
                    draftKey: "draft-a",
                },
                {
                    id: "restored-b",
                    path: "C:\\notes\\b.mdx",
                    sourceKind: "mdx",
                    importSourcePath: null,
                    draftKey: "draft-b",
                },
            ],
            folderPaths: [],
            expandedPaths: [],
            activeDocumentId: "restored-a",
            sidebarCollapsed: false,
            sidebarWidth: 260,
        };
        const host = document.createElement("div");
        document.body.append(host);
        const app = createApp(App);
        app.mount(host);
        cleanup = () => app.unmount();
        await vi.waitFor(() =>
            expect(host.querySelector(".menu-document-name")?.textContent).toContain("a"),
        );

        openDocumentRow(host, "b")?.click();

        await vi.waitFor(() =>
            expect(mocks.getMoraEditorMarkdown?.()).toBe(
                "![恢复图](blob:restored-asset)",
            ),
        );
        expect(mocks.invoke).toHaveBeenCalledWith("read_asset", {
            path: "C:\\notes\\b.mdx",
            assetName: "assets/restored.png",
        });
    });

    it("从侧栏空状态打开文件后显示文档并隐藏打开按钮", async () => {
        mocks.isTauri.mockReturnValue(true);
        mocks.openDialog.mockResolvedValue(["C:\\notes\\a.mdx"]);
        const host = await mountApp();
        const openButton = host.querySelector<HTMLButtonElement>(
            '.workspace-sidebar [aria-label="打开文件"]',
        );
        expect(openButton).not.toBeNull();
        openButton!.click();

        await vi.waitFor(() => expect(openDocumentRow(host, "a")).toBeDefined());
        expect(mocks.openDialog).toHaveBeenCalledWith({
            multiple: true,
            filters: [
                {
                    name: "墨笺 与 Markdown 文档",
                    extensions: ["mdx", "md", "markdown"],
                },
            ],
        });
        expect(
            host.querySelector('.workspace-sidebar [aria-label="打开文件"]'),
        ).toBeNull();
    });

    it("一次打开多个文件，并在切换时保留脏内容且不显示保存提示", async () => {
        mocks.isTauri.mockReturnValue(true);
        mocks.openDialog.mockResolvedValue(["C:\\notes\\a.mdx", "C:\\notes\\b.mdx"]);
        const host = document.createElement("div");
        document.body.append(host);
        const app = createApp(App);
        app.mount(host);
        cleanup = () => app.unmount();

        await vi.waitFor(() => expect(mocks.closeHandler).toBeTypeOf("function"));
        Array.from(host.querySelectorAll("button"))
            .find(
                (button) =>
                    button.querySelector("span")?.textContent?.trim() === "打开文件",
            )
            ?.click();

        await vi.waitFor(() => {
            expect(
                host.querySelectorAll('[role="treeitem"][data-tree-key^="document:"]'),
            ).toHaveLength(2);
            expect(mocks.getMoraEditorMarkdown?.()).toBe("# b");
        });
        expect(mocks.openDialog).toHaveBeenCalledWith({
            multiple: true,
            filters: [
                {
                    name: "墨笺 与 Markdown 文档",
                    extensions: ["mdx", "md", "markdown"],
                },
            ],
        });

        const activate = async (name: string) => {
            openDocumentRow(host, name)?.click();
            await nextTick();
        };
        await activate("a");
        mocks.editorUpdate?.("dirty a");
        await nextTick();
        await activate("b");
        await activate("a");

        expect(mocks.getMoraEditorMarkdown?.()).toBe("dirty a");
        expect(
            host.querySelector('[aria-labelledby="leave-dialog-title"][open]'),
        ).toBeNull();
        expect(host.textContent).not.toContain("保存并继续");
        expect(mocks.cancelAi).toHaveBeenCalledTimes(4);
    });

    it("一次打开多个文件会生成工作区文档行并通过文档行切换活动文档", async () => {
        mocks.isTauri.mockReturnValue(true);
        mocks.openDialog.mockResolvedValue(["C:\\notes\\a.mdx", "C:\\notes\\b.mdx"]);
        const host = document.createElement("div");
        document.body.append(host);
        const app = createApp(App);
        app.mount(host);
        cleanup = () => app.unmount();

        findButton(host, "打开文件")?.click();
        await vi.waitFor(() =>
            expect(
                host.querySelectorAll('[role="treeitem"][data-tree-key^="document:"]'),
            ).toHaveLength(2),
        );
        expect(host.querySelector('[role="tablist"]')).toBeNull();
        expect(host.querySelector(".document-tabs")).toBeNull();
        const editorRegion = host.querySelector("#document-editor-panel");
        expect(editorRegion?.getAttribute("role")).toBe("region");
        expect(editorRegion?.getAttribute("aria-label")).toBe("文档编辑区");
        expect(host.querySelector('section[role="tabpanel"]')).toBeNull();
        openDocumentRow(host, "a")?.click();
        await vi.waitFor(() => expect(mocks.getMoraEditorMarkdown?.()).toBe("# a"));
        expect(openDocumentRow(host, "a")?.getAttribute("aria-current")).toBe("page");
        expect(openDocumentRow(host, "b")?.getAttribute("aria-current")).toBeNull();
        openDocumentRow(host, "b")?.click();
        await vi.waitFor(() => expect(mocks.getMoraEditorMarkdown?.()).toBe("# b"));
        expect(openDocumentRow(host, "a")?.getAttribute("aria-current")).toBeNull();
        expect(openDocumentRow(host, "b")?.getAttribute("aria-current")).toBe("page");
    });

    it("关闭非活动脏文档时显示目标名称并保存目标文档", async () => {
        mocks.isTauri.mockReturnValue(true);
        mocks.openDialog.mockResolvedValue(["C:\\notes\\a.mdx", "C:\\notes\\b.mdx"]);
        const host = document.createElement("div");
        document.body.append(host);
        const app = createApp(App);
        app.mount(host);
        cleanup = () => app.unmount();

        Array.from(host.querySelectorAll("button"))
            .find(
                (button) =>
                    button.querySelector("span")?.textContent?.trim() === "打开文件",
            )
            ?.click();
        await vi.waitFor(() =>
            expect(
                host.querySelectorAll('[role="treeitem"][data-tree-key^="document:"]'),
            ).toHaveLength(2),
        );
        openDocumentRow(host, "a")?.click();
        await nextTick();
        mocks.editorUpdate?.("dirty a");
        await nextTick();
        openDocumentRow(host, "b")?.click();
        await nextTick();

        host.querySelector<HTMLButtonElement>('[aria-label="关闭 a"]')?.click();
        await vi.waitFor(() => expect(host.textContent).toContain("保存“a”？"));
        Array.from(host.querySelectorAll("button"))
            .find((button) => button.textContent?.trim() === "保存并继续")
            ?.click();

        await vi.waitFor(() =>
            expect(mocks.invoke).toHaveBeenCalledWith(
                "save_mdx",
                expect.objectContaining({
                    request: expect.objectContaining({
                        path: "C:\\notes\\a.mdx",
                        content: "dirty a",
                    }),
                }),
            ),
        );
        expect(host.querySelector(".menu-document-name")?.textContent?.trim()).toBe("b");
    });

    it("键盘关闭成功后把焦点移到新的活动文档行", async () => {
        mocks.isTauri.mockReturnValue(true);
        mocks.openDialog.mockResolvedValue(["C:\\notes\\a.mdx", "C:\\notes\\b.mdx"]);
        const host = document.createElement("div");
        document.body.append(host);
        const app = createApp(App);
        app.mount(host);
        cleanup = () => app.unmount();

        findButton(host, "打开文件")?.click();
        await vi.waitFor(() => expect(openDocumentRow(host, "b")).not.toBeUndefined());
        const activeRow = openDocumentRow(host, "b");
        activeRow?.focus();
        activeRow?.dispatchEvent(
            new KeyboardEvent("keydown", { bubbles: true, key: "Delete" }),
        );

        await vi.waitFor(() => expect(openDocumentRow(host, "b")).toBeUndefined());
        expect(document.activeElement).toBe(openDocumentRow(host, "a"));
    });

    it("取消键盘关闭后把焦点还给原文档行", async () => {
        mocks.isTauri.mockReturnValue(true);
        mocks.openDialog.mockResolvedValue(["C:\\notes\\a.mdx", "C:\\notes\\b.mdx"]);
        const host = document.createElement("div");
        document.body.append(host);
        const app = createApp(App);
        app.mount(host);
        cleanup = () => app.unmount();

        findButton(host, "打开文件")?.click();
        await vi.waitFor(() => expect(openDocumentRow(host, "a")).not.toBeUndefined());
        openDocumentRow(host, "a")?.click();
        await nextTick();
        mocks.editorUpdate?.("dirty a");
        await nextTick();
        const originalRow = openDocumentRow(host, "a");
        originalRow?.focus();
        originalRow?.dispatchEvent(
            new KeyboardEvent("keydown", { bubbles: true, key: "Delete" }),
        );
        await vi.waitFor(() =>
            expect(
                host.querySelector('[aria-labelledby="leave-dialog-title"][open]'),
            ).not.toBeNull(),
        );
        const cancel = findButton(host, "取消");
        cancel?.focus();
        cancel?.click();

        await vi.waitFor(() =>
            expect(
                host.querySelector('[aria-labelledby="leave-dialog-title"][open]'),
            ).toBeNull(),
        );
        expect(document.activeElement).toBe(originalRow);
    });

    it("桌面工作区折叠时取消 Ctrl+W 会显示工作区并聚焦原文档行", async () => {
        mocks.isTauri.mockReturnValue(true);
        mocks.workspaceSession = {
            version: 1,
            documents: [
                {
                    id: "collapsed-a",
                    path: "C:\\notes\\a.mdx",
                    sourceKind: "mdx",
                    importSourcePath: null,
                    draftKey: "collapsed-a-draft",
                },
            ],
            folderPaths: [],
            expandedPaths: [],
            activeDocumentId: "collapsed-a",
            sidebarCollapsed: true,
            sidebarWidth: 260,
        };
        const host = document.createElement("div");
        document.body.append(host);
        const app = createApp(App);
        app.mount(host);
        cleanup = () => app.unmount();

        await vi.waitFor(() =>
            expect(host.querySelector(".menu-document-name")?.textContent).toContain("a"),
        );
        expect(host.querySelector(".workspace-sidebar")).toBeNull();
        mocks.editorUpdate?.("dirty a");
        await nextTick();
        window.dispatchEvent(
            new KeyboardEvent("keydown", { bubbles: true, ctrlKey: true, key: "w" }),
        );
        await vi.waitFor(() =>
            expect(
                host.querySelector('[aria-labelledby="leave-dialog-title"][open]'),
            ).not.toBeNull(),
        );
        findButton(host, "取消")?.click();

        await vi.waitFor(() =>
            expect(host.querySelector(".workspace-sidebar")).not.toBeNull(),
        );
        expect(document.activeElement).toBe(openDocumentRow(host, "a"));
    });

    it("关闭最后一个文档后把焦点移到打开文件夹入口", async () => {
        mocks.isTauri.mockReturnValue(true);
        mocks.openDialog.mockResolvedValue(["C:\\notes\\a.mdx"]);
        const host = document.createElement("div");
        document.body.append(host);
        const app = createApp(App);
        app.mount(host);
        cleanup = () => app.unmount();

        findButton(host, "打开文件")?.click();
        await vi.waitFor(() => expect(openDocumentRow(host, "a")).not.toBeUndefined());
        const onlyRow = openDocumentRow(host, "a");
        onlyRow?.focus();
        onlyRow?.dispatchEvent(
            new KeyboardEvent("keydown", { bubbles: true, key: "Delete" }),
        );

        await vi.waitFor(() => expect(openDocumentRow(host, "a")).toBeUndefined());
        expect(document.activeElement).toBe(
            host.querySelector<HTMLButtonElement>('[aria-label="打开文件夹"]'),
        );
    });

    it("compact 工作区隐藏时 Ctrl+W 关闭最后文档会显示工作区并聚焦打开文件夹", async () => {
        installCompactViewport(true);
        mocks.isTauri.mockReturnValue(true);
        mocks.workspaceSession = {
            version: 1,
            documents: [
                {
                    id: "compact-last",
                    path: "C:\\notes\\last.mdx",
                    sourceKind: "mdx",
                    importSourcePath: null,
                    draftKey: "compact-last-draft",
                },
            ],
            folderPaths: [],
            expandedPaths: [],
            activeDocumentId: "compact-last",
            sidebarCollapsed: false,
            sidebarWidth: 260,
        };
        const host = document.createElement("div");
        document.body.append(host);
        const app = createApp(App);
        app.mount(host);
        cleanup = () => app.unmount();

        await vi.waitFor(() =>
            expect(host.querySelector(".menu-document-name")?.textContent).toContain(
                "last",
            ),
        );
        expect(host.querySelector(".workspace-sidebar")).toBeNull();
        window.dispatchEvent(
            new KeyboardEvent("keydown", { bubbles: true, ctrlKey: true, key: "w" }),
        );

        await vi.waitFor(() =>
            expect(host.querySelector(".workspace-sidebar.is-compact")).not.toBeNull(),
        );
        expect(openDocumentRow(host, "last")).toBeUndefined();
        expect(document.activeElement).toBe(
            host.querySelector<HTMLButtonElement>('[aria-label="打开文件夹"]'),
        );
        expect(host.querySelector(".toc-sidebar.is-compact")).toBeNull();
    });

    it("批量打开时隔离单文件失败并继续处理后续路径", async () => {
        mocks.isTauri.mockReturnValue(true);
        const badPath = "C:\\notes\\bad.mdx";
        mocks.openMdxFailures.add(badPath);
        mocks.openDialog.mockResolvedValue([
            "C:\\notes\\good-a.mdx",
            badPath,
            "C:\\notes\\good-b.mdx",
        ]);
        const host = document.createElement("div");
        document.body.append(host);
        const app = createApp(App);
        app.mount(host);
        cleanup = () => app.unmount();

        Array.from(host.querySelectorAll("button"))
            .find(
                (button) =>
                    button.querySelector("span")?.textContent?.trim() === "打开文件",
            )
            ?.click();

        await vi.waitFor(() => {
            expect(
                host.querySelectorAll('[role="treeitem"][data-tree-key^="document:"]'),
            ).toHaveLength(2);
            expect(host.textContent).toContain("bad.mdx");
            expect(openDocumentRow(host, "good-a")).not.toBeUndefined();
            expect(openDocumentRow(host, "good-b")).not.toBeUndefined();
            expect(openDocumentRow(host, "bad")).toBeUndefined();
        });
    });

    it("独立文档被外部删除后在文档行显示不可用状态", async () => {
        mocks.isTauri.mockReturnValue(true);
        mocks.openDialog.mockResolvedValue(["C:\\notes\\a.mdx"]);
        const host = document.createElement("div");
        document.body.append(host);
        const app = createApp(App);
        app.mount(host);
        cleanup = () => app.unmount();

        findButton(host, "打开文件")?.click();
        await vi.waitFor(() => expect(openDocumentRow(host, "a")).not.toBeUndefined());
        mocks.unavailableDiskPaths.add("c:\\notes\\a.mdx");
        await mocks.focusHandler?.({ payload: true });

        await vi.waitFor(() => {
            expect(
                openDocumentRow(host, "a")?.querySelector(".workspace-status")
                    ?.textContent,
            ).toContain("不可用");
            expect(openDocumentRow(host, "a")?.getAttribute("aria-label")).toContain(
                "不可用",
            );
        });
    });

    it("仅在窗口重新获得焦点时刷新磁盘并把冲突绑定到对应文档", async () => {
        mocks.isTauri.mockReturnValue(true);
        mocks.openDialog.mockResolvedValue(["C:\\notes\\a.mdx", "C:\\notes\\b.mdx"]);
        const host = document.createElement("div");
        document.body.append(host);
        const app = createApp(App);
        app.mount(host);
        cleanup = () => app.unmount();

        Array.from(host.querySelectorAll("button"))
            .find(
                (button) =>
                    button.querySelector("span")?.textContent?.trim() === "打开文件",
            )
            ?.click();
        await vi.waitFor(() =>
            expect(
                host.querySelectorAll('[role="treeitem"][data-tree-key^="document:"]'),
            ).toHaveLength(2),
        );
        openDocumentRow(host, "a")?.click();
        await nextTick();
        mocks.editorUpdate?.("local a");
        openDocumentRow(host, "b")?.click();
        await nextTick();

        mocks.diskContents.set("c:\\notes\\a.mdx", "disk a");
        mocks.diskContents.set("c:\\notes\\b.mdx", "disk b");
        mocks.diskRevisions.set("c:\\notes\\a.mdx", 2);
        mocks.diskRevisions.set("c:\\notes\\b.mdx", 2);
        await mocks.focusHandler?.({ payload: false });
        expect(mocks.getMoraEditorMarkdown?.()).toBe("# b");

        await mocks.focusHandler?.({ payload: true });
        await vi.waitFor(() => {
            expect(mocks.getMoraEditorMarkdown?.()).toBe("disk b");
        });
        expect(
            Array.from(
                openDocumentRow(host, "a")?.querySelectorAll(".workspace-status") ?? [],
                (status) => status.textContent,
            ),
        ).toContain("外部更改");
        expect(openDocumentRow(host, "a")?.getAttribute("aria-label")).toContain(
            "外部更改",
        );
        expect(mocks.releaseDocument).toHaveBeenCalledWith("document-2");

        openDocumentRow(host, "a")?.click();
        await vi.waitFor(() => {
            expect(
                host.querySelector(
                    '[aria-labelledby="external-conflict-dialog-title"][open]',
                ),
            ).not.toBeNull();
            expect(host.textContent).toContain("“a”已在磁盘上更改");
        });
    });

    it("冲突覆盖的延迟决定始终保存发起文档而不是当前文档", async () => {
        const host = await mountWithInactiveConflict();
        openDocumentRow(host, "b")?.click();
        await nextTick();

        findButton(host, "覆盖磁盘版本")?.click();

        await vi.waitFor(() =>
            expect(mocks.invoke).toHaveBeenCalledWith(
                "save_mdx",
                expect.objectContaining({
                    request: expect.objectContaining({
                        path: "C:\\notes\\a.mdx",
                        content: "local a",
                    }),
                }),
            ),
        );
        expect(host.querySelector(".menu-document-name")?.textContent?.trim()).toBe("b");
    });

    it("冲突重新加载只丢弃目标草稿并释放目标编辑器状态", async () => {
        const host = await mountWithInactiveConflict();
        openDocumentRow(host, "b")?.click();
        await nextTick();

        findButton(host, "重新加载磁盘版本")?.click();

        await vi.waitFor(() => {
            expect(mocks.invoke).toHaveBeenCalledWith("delete_draft", {
                key: expect.any(String),
            });
            expect(mocks.releaseDocument).toHaveBeenCalledWith("document-1");
        });
        openDocumentRow(host, "a")?.click();
        await vi.waitFor(() => expect(mocks.getMoraEditorMarkdown?.()).toBe("disk a"));

        openDocumentRow(host, "b")?.click();
        await nextTick();
        openDocumentRow(host, "a")?.click();
        await nextTick();
        expect(
            host.querySelector(
                '[aria-labelledby="external-conflict-dialog-title"][open]',
            ),
        ).toBeNull();
    });

    it("冲突另存为保存目标内容且不覆盖原路径", async () => {
        mocks.saveDialog.mockResolvedValue("C:\\notes\\a-copy.mdx");
        const host = await mountWithInactiveConflict();
        openDocumentRow(host, "b")?.click();
        await nextTick();

        const conflictDialog = host.querySelector<HTMLElement>(
            '[aria-labelledby="external-conflict-dialog-title"][open]',
        );
        findButton(conflictDialog ?? host, "另存为")?.click();

        await vi.waitFor(() =>
            expect(mocks.invoke).toHaveBeenCalledWith(
                "save_mdx_as",
                expect.objectContaining({
                    path: "C:\\notes\\a-copy.mdx",
                    request: expect.objectContaining({ content: "local a" }),
                }),
            ),
        );
        expect(mocks.invoke).not.toHaveBeenCalledWith(
            "save_mdx",
            expect.objectContaining({
                request: expect.objectContaining({ path: "C:\\notes\\a.mdx" }),
            }),
        );
        expect(host.querySelector(".menu-document-name")?.textContent?.trim()).toBe("b");
    });

    it("取消冲突处理保留本地内容、草稿和冲突标记", async () => {
        const host = await mountWithInactiveConflict();

        findButton(host, "取消")?.click();

        await vi.waitFor(() =>
            expect(
                host.querySelector(
                    '[aria-labelledby="external-conflict-dialog-title"][open]',
                ),
            ).toBeNull(),
        );
        expect(mocks.getMoraEditorMarkdown?.()).toBe("local a");
        expect(mocks.invoke).not.toHaveBeenCalledWith("save_mdx", expect.anything());
        expect(mocks.invoke).not.toHaveBeenCalledWith("delete_draft", expect.anything());

        openDocumentRow(host, "b")?.click();
        await nextTick();
        openDocumentRow(host, "a")?.click();
        await vi.waitFor(() =>
            expect(
                host.querySelector(
                    '[aria-labelledby="external-conflict-dialog-title"][open]',
                ),
            ).not.toBeNull(),
        );
    });

    it("欢迎页混排前五条可用的文档和文件夹，并分别打开", async () => {
        mocks.isTauri.mockReturnValue(true);
        mocks.recentFiles = recentEntries(8);
        const folder = "C:\\notes\\workspace";
        mocks.recentFiles[1] = {
            ...mocks.recentFiles[1],
            path: folder,
            title: "workspace",
            kind: "folder",
        };
        const host = await mountApp();
        const section = () => host.querySelector(".workspace-welcome-recent");
        await vi.waitFor(() => expect(section()).not.toBeNull());
        const entries = Array.from(
            section()!.querySelectorAll<HTMLButtonElement>("li button"),
        );
        expect(entries.map((button) => button.textContent?.trim())).toEqual([
            "最近笔记 1",
            "workspace",
            "最近笔记 4",
            "最近笔记 5",
            "最近笔记 6",
        ]);
        entries[1].click();
        await vi.waitFor(() =>
            expect(mocks.invoke).toHaveBeenCalledWith("push_recent_file", {
                path: folder,
                title: "workspace",
                kind: "folder",
            }),
        );
        expect(mocks.invoke).toHaveBeenCalledWith("refresh_workspace_folder", {
            path: folder,
        });
        expect(mocks.invoke).not.toHaveBeenCalledWith("open_markdown", { path: folder });
        await nextTick();
        section()!.querySelectorAll<HTMLButtonElement>("li button")[1].click();
        await vi.waitFor(() =>
            expect(mocks.invoke).toHaveBeenCalledWith("open_mdx", {
                path: "C:\\notes\\recent-1.mdx",
            }),
        );
    });

    it("手动打开文件夹后把它加入欢迎页的最近打开", async () => {
        mocks.isTauri.mockReturnValue(true);
        const folder = "C:\\notes\\workspace";
        mocks.openDialog.mockResolvedValueOnce(folder);
        const host = await mountApp();
        host.querySelector<HTMLButtonElement>(
            ".workspace-sidebar [aria-label='打开文件夹']",
        )!.click();
        await vi.waitFor(() =>
            expect(
                host
                    .querySelector(".workspace-welcome-recent li button")
                    ?.textContent?.trim(),
            ).toBe("workspace"),
        );
    });

    it("最近打开菜单只显示十条并通过查看全部打开完整历史", async () => {
        mocks.isTauri.mockReturnValue(true);
        mocks.recentFiles = recentEntries(12);
        const host = document.createElement("div");
        document.body.append(host);
        const app = createApp(App);
        app.mount(host);
        cleanup = () => app.unmount();

        await vi.waitFor(() => expect(host.textContent).toContain("最近笔记 10"));
        const submenu = host.querySelector(".menu-popup-submenu");
        expect(submenu?.querySelectorAll("[data-recent-menu-path]")).toHaveLength(10);
        expect(submenu?.textContent).not.toContain("最近笔记 12");
        findButton(host, "查看全部……")?.click();

        await vi.waitFor(() =>
            expect(host.querySelectorAll("[data-recent-path]")).toHaveLength(12),
        );
    });

    it("最近文件打开失败时保留不可用记录并允许重试或移除", async () => {
        mocks.isTauri.mockReturnValue(true);
        mocks.recentFiles = recentEntries(3);
        const unavailablePath = mocks.recentFiles[0].path;
        mocks.openMdxFailures.add(unavailablePath);
        const host = document.createElement("div");
        document.body.append(host);
        const app = createApp(App);
        app.mount(host);
        cleanup = () => app.unmount();

        await vi.waitFor(() => expect(host.textContent).toContain("最近笔记 3"));
        findButton(host, "查看全部……")?.click();
        await vi.waitFor(() =>
            expect(recentRow(host, unavailablePath)).not.toBeUndefined(),
        );
        const row = recentRow(host, unavailablePath);
        expect(row?.textContent).not.toContain("不可用");
        row?.querySelector<HTMLButtonElement>(".recent-file-open")?.click();
        await vi.waitFor(() =>
            expect(host.textContent).toContain(`无法打开 ${unavailablePath}`),
        );
        expect(mocks.invoke).not.toHaveBeenCalledWith("remove_recent_file", {
            path: unavailablePath,
        });
        expect(recentRow(host, unavailablePath)?.textContent).toContain("不可用");

        row?.querySelector<HTMLButtonElement>(".recent-file-remove")?.click();
        await vi.waitFor(() =>
            expect(mocks.invoke).toHaveBeenCalledWith("remove_recent_file", {
                path: unavailablePath,
            }),
        );
    });

    it("完整最近历史支持清空全部", async () => {
        mocks.isTauri.mockReturnValue(true);
        mocks.recentFiles = recentEntries(2);
        const host = document.createElement("div");
        document.body.append(host);
        const app = createApp(App);
        app.mount(host);
        cleanup = () => app.unmount();

        await vi.waitFor(() => expect(host.textContent).toContain("最近笔记 2"));
        findButton(host, "查看全部……")?.click();
        await vi.waitFor(() =>
            expect(host.querySelectorAll("[data-recent-path]")).toHaveLength(2),
        );
        host.querySelector<HTMLButtonElement>(".recent-files-clear")?.click();

        await vi.waitFor(() => {
            expect(mocks.invoke).toHaveBeenCalledWith("clear_recent_files");
            expect(host.querySelectorAll("[data-recent-path]")).toHaveLength(0);
        });
    });

    it("Ctrl+S 保持正文清晰，保存期间拒绝重复保存和关闭文档", async () => {
        const pendingSave = deferred<unknown>();
        mocks.nextSave = pendingSave.promise;
        const { host, path } = await mountDirtyMdxInFolder();

        window.dispatchEvent(
            new KeyboardEvent("keydown", { bubbles: true, ctrlKey: true, key: "s" }),
        );
        await vi.waitFor(() =>
            expect(
                mocks.invoke.mock.calls.filter(([command]) => command === "save_mdx"),
            ).toHaveLength(1),
        );
        window.dispatchEvent(
            new KeyboardEvent("keydown", { bubbles: true, ctrlKey: true, key: "s" }),
        );
        window.dispatchEvent(
            new KeyboardEvent("keydown", { bubbles: true, ctrlKey: true, key: "w" }),
        );

        await vi.waitFor(() => {
            expect(host.querySelector(".status-bar")?.textContent).toContain("正在保存");
            expect(
                host.querySelector('.note-panel--saving[aria-busy="true"]'),
            ).not.toBeNull();
            expect(document.activeElement).toBe(openDocumentRow(host, "a"));
        });
        expect(
            mocks.invoke.mock.calls.filter(([command]) => command === "save_mdx"),
        ).toHaveLength(1);
        expect(
            host.querySelector('[aria-labelledby="leave-dialog-title"][open]'),
        ).toBeNull();
        expect(openDocumentRow(host, "a")).not.toBeUndefined();

        pendingSave.resolve({
            path,
            title: "a",
            content: "dirty a",
            meta: null,
        });
        await vi.waitFor(() => expect(host.textContent).toContain("保存成功"));
        expect(host.querySelector(".note-panel--saving")).toBeNull();
        expect(openDocumentRow(host, "a")).not.toBeUndefined();
        expect(openDocumentRow(host, "a")?.textContent).not.toContain("未保存");
    });

    it("普通保存进行中拒绝关闭所属文件夹", async () => {
        const pendingSave = deferred<unknown>();
        mocks.nextSave = pendingSave.promise;
        const { host, path } = await mountDirtyMdxInFolder();

        findButton(host, "保存")?.click();
        await vi.waitFor(() =>
            expect(
                mocks.invoke.mock.calls.filter(([command]) => command === "save_mdx"),
            ).toHaveLength(1),
        );
        host.querySelector<HTMLButtonElement>('[aria-label="关闭文件夹 notes"]')?.click();

        await vi.waitFor(() =>
            expect(host.querySelector(".status-bar")?.textContent).toContain("正在保存"),
        );
        expect(host.querySelector('[aria-label="关闭文件夹 notes"]')).not.toBeNull();
        expect(openDocumentRow(host, "a")).not.toBeUndefined();
        expect(
            host.querySelector('[aria-labelledby="leave-dialog-title"][open]'),
        ).toBeNull();

        pendingSave.resolve({
            path,
            title: "a",
            content: "dirty a",
            meta: null,
        });
        await vi.waitFor(() => expect(host.textContent).toContain("保存成功"));
    });

    it("普通保存进行中由现有窗口 guard 拒绝关闭且不打开离开提示", async () => {
        const pendingSave = deferred<unknown>();
        mocks.nextSave = pendingSave.promise;
        const { host, path } = await mountDirtyMdxInFolder();

        findButton(host, "保存")?.click();
        await vi.waitFor(() =>
            expect(
                mocks.invoke.mock.calls.filter(([command]) => command === "save_mdx"),
            ).toHaveLength(1),
        );
        const closeEvent = { preventDefault: vi.fn() };
        const closing = mocks.closeHandler?.(closeEvent);
        await nextTick();

        expect(closeEvent.preventDefault).toHaveBeenCalledTimes(1);
        expect(host.querySelector(".status-bar")?.textContent).toContain("正在保存");
        expect(
            host.querySelector('[aria-labelledby="leave-dialog-title"][open]'),
        ).toBeNull();
        expect(mocks.windowClose).not.toHaveBeenCalled();
        expect(openDocumentRow(host, "a")).not.toBeUndefined();

        pendingSave.resolve({
            path,
            title: "a",
            content: "dirty a",
            meta: null,
        });
        await vi.waitFor(() => expect(host.textContent).toContain("保存成功"));
        await closing;
    });

    it("Markdown 资源读取传递当前原文以正确解释实体路径", async () => {
        const sourcePath = "C:\\notes\\entities.md";
        const content = "![图片](a&amp;b.png)";
        mocks.isTauri.mockReturnValue(true);
        mocks.markdownImports.set(sourcePath, {
            title: "entities",
            content,
            frontMatter: null,
        });
        mocks.markdownResources.set("a&amp;b.png", {
            name: "a&amp;b.png",
            originalName: "a&b.png",
            mimeType: "image/png",
            size: 1,
            base64: "YQ==",
            kind: "asset",
        });
        mocks.openDialog.mockResolvedValue([sourcePath]);
        const host = await mountApp();
        findButton(host, "打开文件")?.click();
        await vi.waitFor(() =>
            expect(mocks.invoke).toHaveBeenCalledWith("read_markdown_resource", {
                sourcePath,
                reference: "a&amp;b.png",
                markdown: content,
            }),
        );
        await vi.waitFor(() =>
            expect(mocks.getMoraEditorMarkdown?.()).toContain("blob:"),
        );
        mocks.editorUpdate?.(mocks.getMoraEditorMarkdown!() + "\n已编辑");
        await nextTick();
        findButton(host, "保存")?.click();
        await vi.waitFor(() =>
            expect(mocks.invoke).toHaveBeenCalledWith(
                "save_markdown",
                expect.objectContaining({
                    request: expect.objectContaining({ content: content + "\n已编辑" }),
                }),
            ),
        );
    });

    it("同一文档另存为 Markdown 后关闭 MDX 历史面板", async () => {
        const sourcePath = "C:\\notes\\history.mdx";
        mocks.isTauri.mockReturnValue(true);
        mocks.openDialog.mockResolvedValue([sourcePath]);
        const host = await mountApp();
        findButton(host, "打开文件")?.click();
        await vi.waitFor(() => expect(openDocumentRow(host, "history")).toBeDefined());
        findButton(host, "历史版本")?.click();
        await vi.waitFor(() =>
            expect(host.querySelector(".history-panel")).not.toBeNull(),
        );
        mocks.saveDialog.mockResolvedValue("C:\\notes\\history.md");
        window.dispatchEvent(
            new KeyboardEvent("keydown", {
                key: "s",
                ctrlKey: true,
                shiftKey: true,
                bubbles: true,
            }),
        );
        await vi.waitFor(() =>
            expect(host.querySelector(".menu-document-format")?.textContent?.trim()).toBe(
                "Markdown",
            ),
        );
        expect(host.querySelector(".history-panel")).toBeNull();
        expect(mocks.invoke).not.toHaveBeenCalledWith("list_history", {
            path: "C:\\notes\\history.md",
        });
    });

    it("Markdown 保存完成后仍展示资源处理警告", async () => {
        const sourcePath = "C:\\notes\\warning.md";
        const host = await mountMarkdownImport(sourcePath, "# 原文");
        mocks.markdownSaveWarning = "文件已保存，missing.png 不可读取，已保留原链接";
        mocks.editorUpdate?.("# 已编辑");
        await nextTick();
        findButton(host, "保存")?.click();
        await vi.waitFor(() =>
            expect(host.querySelector(".status-bar")?.textContent).toContain(
                mocks.markdownSaveWarning,
            ),
        );
        expect(mocks.diskContents.get(sourcePath.toLowerCase())).toBe("# 已编辑");
        expect(host.querySelectorAll(".workspace-status")).toHaveLength(0);
    });

    it("Markdown 转 MDX 时保留包内资源片段引用，不重定位到原目录", async () => {
        const sourcePath = "C:\\notes\\fragment.md";
        const sourceContent = "[手册](manual.pdf#page=2)";
        const content = "[手册](attachments/manual.pdf#page=2)";
        mocks.markdownResourcePlans.set(sourcePath, {
            rewrittenContent: content,
            resources: [
                {
                    name: "attachments/manual.pdf",
                    originalName: "manual.pdf",
                    mimeType: "application/pdf",
                    size: 1,
                    kind: "attachment",
                    base64: "YQ==",
                },
            ],
            items: [
                {
                    originalReference: "manual.pdf#page=2",
                    resolvedPath: "C:\\notes\\manual.pdf",
                    status: "ready",
                    targetPath: "attachments/manual.pdf",
                    message: null,
                },
            ],
            resourceRewrites: { "manual.pdf#page=2": "attachments/manual.pdf#page=2" },
        });
        const host = await mountMarkdownImport(sourcePath, sourceContent);
        mocks.saveDialog.mockResolvedValue("C:\\notes\\fragment.mdx");
        findButton(host, "另存为 MDX")?.click();
        await vi.waitFor(() => expect(findButton(host, "继续导入")).toBeDefined());
        findButton(host, "继续导入")?.click();
        await vi.waitFor(() =>
            expect(mocks.invoke).toHaveBeenCalledWith(
                "save_mdx_as",
                expect.objectContaining({
                    request: expect.objectContaining({ path: null, content }),
                }),
            ),
        );
    });

    it("标准 Markdown 打开为已保存文档，Ctrl+S 原路径保存并保留头部", async () => {
        const sourcePath = "C:\\notes\\standard.md";
        const original = "---\ntitle: 测试\ncustom: keep\n---\n# 正文";
        const host = await mountMarkdownImport(sourcePath, original);
        expect(host.querySelectorAll(".workspace-status")).toHaveLength(0);
        expect(host.querySelector(".menu-document-format")?.textContent?.trim()).toBe(
            "Markdown",
        );
        const edited = original + "\n新内容";
        mocks.editorUpdate?.(edited);
        await nextTick();
        window.dispatchEvent(
            new KeyboardEvent("keydown", { key: "s", ctrlKey: true, bubbles: true }),
        );
        await vi.waitFor(() =>
            expect(mocks.invoke).toHaveBeenCalledWith(
                "save_markdown",
                expect.objectContaining({
                    path: sourcePath,
                    request: expect.objectContaining({
                        path: sourcePath,
                        content: edited,
                        sourceFormat: "markdown",
                    }),
                }),
            ),
        );
        expect(mocks.saveDialog).not.toHaveBeenCalled();
        expect(mocks.invoke).not.toHaveBeenCalledWith("save_mdx", expect.anything());
        expect(mocks.diskContents.get(sourcePath.toLowerCase())).toBe(edited);
    });

    it("新建 Markdown 首次保存使用 md 格式，之后无需另存为", async () => {
        mocks.isTauri.mockReturnValue(true);
        const host = await mountApp();
        findButton(host, "新建 Markdown")?.click();
        await nextTick();
        expect(host.querySelector(".mora-editor-stub")).not.toBeNull();
        mocks.editorUpdate?.("# 新笔记");
        mocks.saveDialog.mockResolvedValue("C:\\notes\\new.md");
        findButton(host, "保存")?.click();
        await vi.waitFor(() =>
            expect(mocks.invoke).toHaveBeenCalledWith(
                "save_markdown",
                expect.objectContaining({
                    path: "C:\\notes\\new.md",
                    request: expect.objectContaining({ content: "# 新笔记" }),
                }),
            ),
        );
        mocks.editorUpdate?.("# 新笔记\n再次保存");
        await nextTick();
        findButton(host, "保存")?.click();
        await vi.waitFor(() =>
            expect(
                mocks.invoke.mock.calls.filter(
                    ([command]) => command === "save_markdown",
                ),
            ).toHaveLength(2),
        );
        expect(mocks.saveDialog).toHaveBeenCalledTimes(1);
    });

    it("MDX 可以另存为 Markdown，后续保存沿用 Markdown", async () => {
        const source = "C:\\notes\\packed.mdx";
        mocks.isTauri.mockReturnValue(true);
        mocks.openDialog.mockResolvedValue([source]);
        const host = await mountApp();
        findButton(host, "打开文件")?.click();
        await vi.waitFor(() => expect(openDocumentRow(host, "packed")).toBeDefined());
        mocks.saveDialog.mockResolvedValue("C:\\notes\\plain.md");
        findButton(host, "另存为 Markdown")?.click();
        await vi.waitFor(() =>
            expect(mocks.invoke).toHaveBeenCalledWith(
                "save_markdown",
                expect.objectContaining({
                    path: "C:\\notes\\plain.md",
                    request: expect.objectContaining({
                        path: source,
                        sourceFormat: "mdx",
                    }),
                }),
            ),
        );
        mocks.editorUpdate?.("# changed");
        await nextTick();
        findButton(host, "保存")?.click();
        await vi.waitFor(() =>
            expect(mocks.invoke).toHaveBeenCalledWith(
                "save_markdown",
                expect.objectContaining({
                    path: "C:\\notes\\plain.md",
                    request: expect.objectContaining({
                        path: "C:\\notes\\plain.md",
                        sourceFormat: "markdown",
                        content: "# changed",
                    }),
                }),
            ),
        );
        expect(findButton(host, "历史版本")?.disabled).toBe(true);
        expect(host.querySelector(".menu-document-format")?.textContent?.trim()).toBe(
            "Markdown",
        );
    });

    it("取消 Markdown 格式转换后仍保存原 md 文件", async () => {
        const sourcePath = "C:\\notes\\keep.md";
        const host = await mountMarkdownImport(sourcePath, "# keep");
        mocks.saveDialog.mockResolvedValue(null);
        findButton(host, "另存为 MDX")?.click();
        await vi.waitFor(() => expect(mocks.saveDialog).toHaveBeenCalledTimes(1));
        mocks.editorUpdate?.("# keep\n仍在原文件");
        await nextTick();
        findButton(host, "保存")?.click();
        await vi.waitFor(() =>
            expect(mocks.invoke).toHaveBeenCalledWith(
                "save_markdown",
                expect.objectContaining({ path: sourcePath }),
            ),
        );
        expect(mocks.invoke).not.toHaveBeenCalledWith("save_mdx_as", expect.anything());
    });

    it("编辑 Markdown 只在工作区显示未保存标记", async () => {
        const sourcePath = "C:\\notes\\source.md";
        const host = await mountMarkdownImport(sourcePath, "# source");
        mocks.editorUpdate?.("# source\n已修改");
        await nextTick();

        const unsavedStatuses = Array.from(
            host.querySelectorAll<HTMLElement>(".workspace-status"),
        ).filter((element) => element.textContent?.trim() === "未保存");
        expect(unsavedStatuses).toHaveLength(1);

        const status = host.querySelector(".status-bar");
        expect(status?.querySelector(".path")).toBeNull();
        expect(status?.textContent).not.toContain("来源：");
        expect(status?.textContent).not.toContain(sourcePath);
        expect(status?.textContent).not.toContain("尚未保存");
        expect(
            Array.from(status?.querySelectorAll(".status-cell") ?? [], (element) =>
                element.textContent?.trim(),
            ),
        ).not.toContain("未保存");
    });

    it("Markdown 导入记录源文件并在确认资源后另存为同目录 mdx", async () => {
        const sourcePath = "C:\\notes\\source.md";
        const sourceContent = "![照片](./images/photo.png)\n![缺失](missing.png)";
        const rewrittenContent = "![照片](assets/photo.png)\n![缺失](missing.png)";
        mocks.markdownResourcePlans.set(sourcePath, markdownPlan(rewrittenContent));
        mocks.saveDialog.mockResolvedValue("C:\\notes\\source.mdx");
        const host = await mountMarkdownImport(sourcePath, sourceContent);

        expect(mocks.invoke).toHaveBeenCalledWith("push_recent_file", {
            path: sourcePath,
            title: "source.md",
        });
        findButton(host, "另存为 MDX")?.click();

        await vi.waitFor(() =>
            expect(
                host.querySelector(
                    '[aria-labelledby="markdown-resources-dialog-title"][open]',
                ),
            ).not.toBeNull(),
        );
        expect(mocks.saveDialog).toHaveBeenCalledWith({
            defaultPath: "C:\\notes\\source.mdx",
            filters: [{ name: "墨笺 文档", extensions: ["mdx"] }],
        });
        expect(mocks.invoke).toHaveBeenCalledWith("prepare_markdown_resources", {
            sourcePath,
            markdown: sourceContent,
            newAssets: [],
        });
        expect(mocks.invoke).not.toHaveBeenCalledWith("save_mdx_as", expect.anything());

        findButton(host, "继续导入（保留未解决链接）")?.click();
        await vi.waitFor(() =>
            expect(mocks.invoke).toHaveBeenCalledWith(
                "save_mdx_as",
                expect.objectContaining({
                    path: "C:\\notes\\source.mdx",
                    request: expect.objectContaining({
                        content: rewrittenContent.replace(
                            "(missing.png)",
                            "(file:///C:/notes/missing.png)",
                        ),
                        newAssets: [
                            expect.objectContaining({
                                name: "assets/photo.png",
                                base64: "YQ==",
                            }),
                        ],
                    }),
                }),
            ),
        );
        const saveCall = mocks.invoke.mock.calls.find(
            ([command]) => command === "save_mdx_as",
        );
        expect(JSON.stringify(saveCall)).not.toContain("blob:");
    });

    it("Markdown 无本地资源候选时不提示并直接另存", async () => {
        const sourcePath = "C:\\notes\\plain.markdown";
        const sourceContent = "[官网](https://example.com)";
        mocks.markdownResourcePlans.set(sourcePath, {
            rewrittenContent: sourceContent,
            resources: [],
            items: [],
        });
        mocks.saveDialog.mockResolvedValue("C:\\notes\\plain.mdx");
        const host = await mountMarkdownImport(sourcePath, sourceContent);

        findButton(host, "另存为 MDX")?.click();

        await vi.waitFor(() =>
            expect(mocks.invoke).toHaveBeenCalledWith(
                "save_mdx_as",
                expect.objectContaining({ path: "C:\\notes\\plain.mdx" }),
            ),
        );
        expect(mocks.invoke).toHaveBeenCalledWith("prepare_markdown_resources", {
            sourcePath,
            markdown: sourceContent,
            newAssets: [],
        });
        expect(
            host.querySelector(
                '[aria-labelledby="markdown-resources-dialog-title"][open]',
            ),
        ).toBeNull();
    });

    it("取消 Markdown 资源确认时不写目标且不改变源文档", async () => {
        const sourcePath = "C:\\notes\\cancel.md";
        const sourceContent = "![照片](./images/photo.png)";
        mocks.markdownResourcePlans.set(
            sourcePath,
            markdownPlan("![照片](assets/photo.png)"),
        );
        mocks.saveDialog.mockResolvedValue("C:\\notes\\cancel.mdx");
        const host = await mountMarkdownImport(sourcePath, sourceContent);

        findButton(host, "另存为 MDX")?.click();
        await vi.waitFor(() => expect(host.textContent).toContain("继续导入"));
        findButton(host, "取消")?.click();
        await nextTick();

        expect(mocks.invoke).not.toHaveBeenCalledWith("save_mdx_as", expect.anything());
        expect(mocks.getMoraEditorMarkdown?.()).toBe(sourceContent);
        expect(host.querySelector(".menu-document-name")?.textContent).toContain(
            "cancel.md",
        );
    });

    it("Markdown 资源准备失败时不写目标且保留源文档", async () => {
        const sourcePath = "C:\\notes\\prepare-error.md";
        const sourceContent = "![照片](./images/photo.png)";
        mocks.markdownResourceFailures.add(sourcePath);
        mocks.saveDialog.mockResolvedValue("C:\\notes\\prepare-error.mdx");
        const host = await mountMarkdownImport(sourcePath, sourceContent);

        findButton(host, "另存为 MDX")?.click();
        await vi.waitFor(() =>
            expect(host.textContent).toContain(`无法准备 ${sourcePath}`),
        );

        expect(mocks.invoke).not.toHaveBeenCalledWith("save_mdx_as", expect.anything());
        expect(mocks.getMoraEditorMarkdown?.()).toBe(sourceContent);
        expect(host.querySelector(".menu-document-name")?.textContent).toContain(
            "prepare-error.md",
        );
    });

    it("Markdown 打包失败后回滚规范正文和待保存资源", async () => {
        const sourcePath = "C:\\notes\\save-error.md";
        const sourceContent = "![照片](./images/photo.png)";
        const targetPath = "C:\\notes\\save-error.mdx";
        mocks.markdownResourcePlans.set(
            sourcePath,
            markdownPlan("![照片](assets/photo.png)"),
        );
        mocks.saveAsFailures.add(targetPath.toLowerCase());
        mocks.saveDialog.mockResolvedValue(targetPath);
        const host = await mountMarkdownImport(sourcePath, sourceContent);

        findButton(host, "另存为 MDX")?.click();
        await vi.waitFor(() => expect(host.textContent).toContain("继续导入"));
        findButton(host, "继续导入（保留未解决链接）")?.click();
        await vi.waitFor(() =>
            expect(host.textContent).toContain(`无法另存为 ${targetPath}`),
        );

        expect(mocks.getMoraEditorMarkdown?.()).toBe(sourceContent);
        expect(host.querySelector(".menu-document-name")?.textContent).toContain(
            "save-error.md",
        );
    });

    it("Markdown 资源确认结果始终保存发起文档而不污染当前文档", async () => {
        const sourceA = "C:\\notes\\a.md";
        const sourceB = "C:\\notes\\b.md";
        const contentA = "![A](./images/photo.png)";
        const contentB = "# B";
        mocks.isTauri.mockReturnValue(true);
        mocks.markdownImports.set(sourceA, {
            title: "a",
            content: contentA,
            frontMatter: null,
        });
        mocks.markdownImports.set(sourceB, {
            title: "b",
            content: contentB,
            frontMatter: null,
        });
        mocks.markdownResourcePlans.set(sourceA, markdownPlan("![A](assets/photo.png)"));
        mocks.openDialog.mockResolvedValue([sourceA, sourceB]);
        mocks.saveDialog.mockResolvedValue("C:\\notes\\a.mdx");
        const host = document.createElement("div");
        document.body.append(host);
        const app = createApp(App);
        app.mount(host);
        cleanup = () => app.unmount();
        await vi.waitFor(() => expect(mocks.closeHandler).toBeTypeOf("function"));
        findButton(host, "打开文件")?.click();
        await vi.waitFor(() => expect(openDocumentRow(host, "a.md")).not.toBeUndefined());
        openDocumentRow(host, "a.md")?.click();
        await nextTick();
        findButton(host, "另存为 MDX")?.click();
        await vi.waitFor(() => expect(host.textContent).toContain("继续导入"));

        const closeEvent = { preventDefault: vi.fn() };
        const closeRequest = mocks.closeHandler?.(closeEvent);
        await nextTick();
        expect(closeEvent.preventDefault).toHaveBeenCalledTimes(1);
        expect(
            host.querySelector('[aria-labelledby="leave-dialog-title"][open]'),
        ).toBeNull();
        await closeRequest;

        const closeButton = openDocumentRow(host, "a.md")
            ?.closest(".workspace-tree-row")
            ?.querySelector<HTMLButtonElement>('[aria-label="关闭 a.md"]');
        closeButton?.focus();
        closeButton?.click();
        await vi.waitFor(() =>
            expect(document.activeElement).toBe(openDocumentRow(host, "a.md")),
        );
        expect(openDocumentRow(host, "a.md")).not.toBeUndefined();
        expect(
            host.querySelector('[aria-labelledby="leave-dialog-title"][open]'),
        ).toBeNull();

        openDocumentRow(host, "b.md")?.click();
        await vi.waitFor(() => expect(mocks.getMoraEditorMarkdown?.()).toBe(contentB));
        findButton(host, "继续导入（保留未解决链接）")?.click();

        await vi.waitFor(() =>
            expect(mocks.invoke).toHaveBeenCalledWith(
                "save_mdx_as",
                expect.objectContaining({
                    path: "C:\\notes\\a.mdx",
                    request: expect.objectContaining({
                        content: "![A](assets/photo.png)",
                    }),
                }),
            ),
        );
        expect(mocks.getMoraEditorMarkdown?.()).toBe(contentB);
        expect(host.querySelector(".menu-document-name")?.textContent?.trim()).toBe(
            "b.md",
        );
    });

    it("Markdown 资源确认期间正文变化时丢弃旧计划且不写目标", async () => {
        const sourcePath = "C:\\notes\\changed.md";
        const sourceContent = "![照片](./images/photo.png)";
        const changedContent = `${sourceContent}\n新内容`;
        mocks.markdownResourcePlans.set(
            sourcePath,
            markdownPlan("![照片](assets/photo.png)"),
        );
        mocks.saveDialog.mockResolvedValue("C:\\notes\\changed.mdx");
        const host = await mountMarkdownImport(sourcePath, sourceContent);

        findButton(host, "另存为 MDX")?.click();
        await vi.waitFor(() => expect(host.textContent).toContain("继续导入"));
        mocks.editorUpdate?.(changedContent);
        await nextTick();
        findButton(host, "继续导入（保留未解决链接）")?.click();

        await vi.waitFor(() => expect(host.textContent).toContain("文档已更改"));
        expect(mocks.invoke).not.toHaveBeenCalledWith("save_mdx_as", expect.anything());
        expect(mocks.getMoraEditorMarkdown?.()).toBe(changedContent);
    });

    it("同一 Markdown 文档的并发保存只打开一个保存对话框", async () => {
        const sourcePath = "C:\\notes\\single-save.md";
        const sourceContent = "# 单次保存";
        const destination = deferred<string | null>();
        mocks.saveDialog.mockReturnValue(destination.promise);
        const host = await mountMarkdownImport(sourcePath, sourceContent);

        findButton(host, "另存为 MDX")?.click();
        findButton(host, "另存为 MDX")?.click();
        await nextTick();

        expect(mocks.saveDialog).toHaveBeenCalledTimes(1);
        destination.resolve(null);
        await vi.waitFor(() =>
            expect(host.querySelector(".status-bar")?.textContent).not.toContain(
                "正在保存",
            ),
        );
        expect(host.querySelector(".status-bar")?.textContent).not.toContain(
            "已取消保存",
        );
    });

    it("Markdown 打包失败时保留保存期间产生的新编辑", async () => {
        const sourcePath = "C:\\notes\\concurrent-error.md";
        const sourceContent = "![照片](./images/photo.png)";
        const targetPath = "C:\\notes\\concurrent-error.mdx";
        const changedContent = sourceContent + "\n保存期间的新内容";
        mocks.markdownResourcePlans.set(
            sourcePath,
            markdownPlan("![照片](assets/photo.png)"),
        );
        mocks.saveDialog.mockResolvedValue(targetPath);
        const pendingSave = deferred<never>();
        mocks.nextSaveAs = pendingSave.promise;
        const host = await mountMarkdownImport(sourcePath, sourceContent);

        findButton(host, "另存为 MDX")?.click();
        await vi.waitFor(() => expect(host.textContent).toContain("继续导入"));
        findButton(host, "继续导入（保留未解决链接）")?.click();
        await vi.waitFor(() =>
            expect(
                mocks.invoke.mock.calls.filter(([command]) => command === "save_mdx_as"),
            ).toHaveLength(1),
        );
        mocks.editorUpdate?.(changedContent);
        await nextTick();
        pendingSave.reject(new Error("延迟保存失败"));

        await vi.waitFor(() => expect(host.textContent).toContain("延迟保存失败"));
        expect(mocks.getMoraEditorMarkdown?.()).toBe(changedContent);
        expect(host.textContent).toContain("未保存");

        findButton(host, "另存为 MDX")?.click();
        await vi.waitFor(() =>
            expect(
                mocks.invoke.mock.calls.filter(
                    ([command]) => command === "prepare_markdown_resources",
                ),
            ).toHaveLength(2),
        );
        const prepareCalls = mocks.invoke.mock.calls.filter(
            ([command]) => command === "prepare_markdown_resources",
        );
        expect(prepareCalls[1]?.[1]).toMatchObject({ markdown: changedContent });
    });

    it("Markdown 转换进行中拒绝关闭包含目标文档的文件夹", async () => {
        const sourcePath = "C:\\notes\\folder-save.md";
        const sourceContent = "![照片](./images/photo.png)";
        mocks.markdownResourcePlans.set(
            sourcePath,
            markdownPlan("![照片](assets/photo.png)"),
        );
        mocks.saveDialog.mockResolvedValue("C:\\notes\\folder-save.mdx");
        mocks.workspaceFolderEntries.set("c:\\notes", [
            {
                path: sourcePath,
                name: "folder-save.md",
                kind: "md",
                children: [],
            },
        ]);
        const host = await mountMarkdownImport(sourcePath, sourceContent);
        mocks.openDialog.mockResolvedValue("C:\\notes");
        findButton(host, "打开文件夹")?.click();
        await vi.waitFor(() =>
            expect(folderDocumentRow(host, "folder-save.md")).not.toBeUndefined(),
        );

        findButton(host, "另存为 MDX")?.click();
        await vi.waitFor(() => expect(host.textContent).toContain("继续导入"));
        host.querySelector<HTMLButtonElement>('[aria-label="关闭文件夹 notes"]')?.click();
        await nextTick();

        await vi.waitFor(() =>
            expect(host.querySelector(".status-bar")?.textContent).toContain("正在保存"),
        );
        expect(
            host.querySelector('[aria-labelledby="leave-dialog-title"][open]'),
        ).toBeNull();
        expect(openDocumentRow(host, "folder-save.md")).not.toBeUndefined();
    });
});

describe("App 桌面关闭", () => {
    async function mountTwoDirtyDocuments() {
        mocks.isTauri.mockReturnValue(true);
        mocks.openDialog.mockResolvedValue(["C:\\notes\\a.mdx", "C:\\notes\\b.mdx"]);
        const host = document.createElement("div");
        document.body.append(host);
        const app = createApp(App);
        app.mount(host);
        cleanup = () => app.unmount();
        await vi.waitFor(() => expect(mocks.closeHandler).toBeTypeOf("function"));
        findButton(host, "打开文件")?.click();
        await vi.waitFor(() =>
            expect(
                host.querySelectorAll('[role="treeitem"][data-tree-key^="document:"]'),
            ).toHaveLength(2),
        );
        openDocumentRow(host, "a")?.click();
        await nextTick();
        mocks.editorUpdate?.("dirty a");
        openDocumentRow(host, "b")?.click();
        await nextTick();
        mocks.editorUpdate?.("dirty b");
        await nextTick();
        return host;
    }

    it("按打开顺序提示所有 dirty 文档且后续取消不删除草稿或关闭窗口", async () => {
        const host = await mountTwoDirtyDocuments();
        const event = { preventDefault: vi.fn() };

        const closing = mocks.closeHandler?.(event);
        await vi.waitFor(() => expect(host.textContent).toContain("保存“a”？"));
        findButton(host, "放弃修改")?.click();
        await vi.waitFor(() => expect(host.textContent).toContain("保存“b”？"));
        expect(mocks.invoke).not.toHaveBeenCalledWith("delete_draft", expect.anything());
        findButton(host, "取消")?.click();
        await closing;

        expect(event.preventDefault).toHaveBeenCalledTimes(1);
        expect(mocks.windowClose).not.toHaveBeenCalled();
        expect(
            host.querySelectorAll('[role="treeitem"][data-tree-key^="document:"]'),
        ).toHaveLength(2);
        expect(mocks.invoke).not.toHaveBeenCalledWith("delete_draft", expect.anything());
    });

    it("后续文档保存失败时保留全部文档和草稿且不关闭窗口", async () => {
        const host = await mountTwoDirtyDocuments();
        mocks.saveFailures.add("c:\\notes\\b.mdx");
        const event = { preventDefault: vi.fn() };

        const closing = mocks.closeHandler?.(event);
        await vi.waitFor(() => expect(host.textContent).toContain("保存“a”？"));
        findButton(host, "放弃修改")?.click();
        await vi.waitFor(() => expect(host.textContent).toContain("保存“b”？"));
        findButton(host, "保存并继续")?.click();
        await closing;

        expect(mocks.windowClose).not.toHaveBeenCalled();
        expect(
            host.querySelectorAll('[role="treeitem"][data-tree-key^="document:"]'),
        ).toHaveLength(2);
        expect(host.textContent).toContain("无法保存 C:\\notes\\b.mdx");
        expect(mocks.invoke).not.toHaveBeenCalledWith("delete_draft", expect.anything());
    });

    it("所有 dirty 文档决策成功后才删除放弃草稿并关闭窗口", async () => {
        const host = await mountTwoDirtyDocuments();
        const event = { preventDefault: vi.fn() };

        const closing = mocks.closeHandler?.(event);
        await vi.waitFor(() => expect(host.textContent).toContain("保存“a”？"));
        findButton(host, "放弃修改")?.click();
        await vi.waitFor(() => expect(host.textContent).toContain("保存“b”？"));
        findButton(host, "放弃修改")?.click();
        await closing;

        const deleteCalls = mocks.invoke.mock.calls.filter(
            ([command]) => command === "delete_draft",
        );
        expect(deleteCalls).toHaveLength(2);
        expect(mocks.windowClose).toHaveBeenCalledTimes(1);
    });

    it("关闭确认进行中忽略重复关闭请求且不覆盖首个决策 resolver", async () => {
        const host = await mountTwoDirtyDocuments();
        const firstEvent = { preventDefault: vi.fn() };
        const secondEvent = { preventDefault: vi.fn() };
        let firstSettled = false;

        const firstClose = mocks.closeHandler?.(firstEvent).then(() => {
            firstSettled = true;
        });
        await vi.waitFor(() => expect(host.textContent).toContain("保存“a”？"));
        await mocks.closeHandler?.(secondEvent);
        findButton(host, "取消")?.click();
        await vi.waitFor(() => expect(firstSettled).toBe(true));
        await firstClose;

        expect(firstEvent.preventDefault).toHaveBeenCalledTimes(1);
        expect(secondEvent.preventDefault).toHaveBeenCalledTimes(1);
        expect(mocks.windowClose).not.toHaveBeenCalled();
    });

    it("较旧的 API Key 状态请求不会覆盖较新的结果", async () => {
        mocks.isTauri.mockReturnValue(true);
        const firstStatus = deferred<boolean>();
        const secondStatus = deferred<boolean>();
        mocks.aiKeyStatusResponses = [firstStatus.promise, secondStatus.promise];
        const host = document.createElement("div");
        document.body.append(host);
        const app = createApp(App);
        app.mount(host);
        cleanup = () => app.unmount();

        await vi.waitFor(() => {
            expect(
                mocks.invoke.mock.calls.filter(([name]) => name === "has_ai_api_key"),
            ).toHaveLength(1);
        });
        const settingsButton = findButton(host, "偏好设置");
        settingsButton?.click();
        await vi.waitFor(() => {
            expect(
                mocks.invoke.mock.calls.filter(([name]) => name === "has_ai_api_key"),
            ).toHaveLength(2);
        });

        findButton(host, "AI")?.click();

        secondStatus.resolve(true);
        await vi.waitFor(() => expect(host.textContent).toContain("已配置"));
        firstStatus.resolve(false);
        await new Promise((resolve) => window.setTimeout(resolve, 0));
        await nextTick();

        expect(host.textContent).toContain("已配置");
    });

    it("空工作区不拦截原生关闭请求", async () => {
        mocks.isTauri.mockReturnValue(true);
        const host = document.createElement("div");
        document.body.append(host);
        const app = createApp(App);
        app.mount(host);
        cleanup = () => app.unmount();

        await vi.waitFor(() => {
            expect(mocks.closeHandler).toBeTypeOf("function");
            expect(host.textContent).toContain("新建 MDX");
        });

        expect(host.querySelector(".mora-editor-stub")).toBeNull();
        const event = { preventDefault: vi.fn() };
        await mocks.closeHandler?.(event);

        expect(event.preventDefault).not.toHaveBeenCalled();
        expect(mocks.windowClose).not.toHaveBeenCalled();
    });

    it("启动、打开设置、保存和删除时同步 API Key 配置状态", async () => {
        mocks.isTauri.mockReturnValue(true);
        mocks.aiKeyConfigured = true;
        const host = document.createElement("div");
        document.body.append(host);
        const app = createApp(App);
        app.mount(host);
        cleanup = () => app.unmount();

        await vi.waitFor(() => {
            expect(
                mocks.invoke.mock.calls.filter(([name]) => name === "has_ai_api_key"),
            ).toHaveLength(1);
        });
        const settingsButton = findButton(host, "偏好设置");
        settingsButton?.click();
        await vi.waitFor(() => {
            expect(
                mocks.invoke.mock.calls.filter(([name]) => name === "has_ai_api_key"),
            ).toHaveLength(2);
        });
        findButton(host, "AI")?.click();
        await nextTick();
        expect(host.textContent).toContain("已配置");

        const apiKey = host.querySelector<HTMLInputElement>(
            'input[aria-label="AI API Key"]',
        );
        if (!apiKey) throw new Error("未找到 API Key 输入框");
        apiKey.value = "replacement-key";
        apiKey.dispatchEvent(new Event("input", { bubbles: true }));
        await nextTick();
        const saveButton = Array.from(host.querySelectorAll("button")).find((button) =>
            button.textContent?.includes("保存/替换 API Key"),
        );
        saveButton?.click();
        await vi.waitFor(() => {
            expect(mocks.invoke).toHaveBeenCalledWith("save_ai_api_key", {
                key: "replacement-key",
            });
            expect(
                mocks.invoke.mock.calls.filter(([name]) => name === "has_ai_api_key"),
            ).toHaveLength(3);
        });

        const deleteButton = Array.from(host.querySelectorAll("button")).find(
            (button) => button.textContent?.trim() === "删除 API Key",
        );
        deleteButton?.click();
        await vi.waitFor(() => {
            expect(mocks.invoke).toHaveBeenCalledWith("delete_ai_api_key");
            expect(
                mocks.invoke.mock.calls.filter(([name]) => name === "has_ai_api_key"),
            ).toHaveLength(4);
        });
        expect(host.textContent).toContain("未配置");
    });

    it("桌面设置按系统字体族禁用未安装字体", async () => {
        mocks.isTauri.mockReturnValue(true);
        mocks.systemFontFamilies = ["Microsoft YaHei", "Segoe UI"];
        const host = document.createElement("div");
        document.body.append(host);
        const app = createApp(App);
        app.mount(host);
        cleanup = () => app.unmount();

        findButton(host, "偏好设置")?.click();
        await vi.waitFor(() => {
            expect(mocks.invoke).toHaveBeenCalledWith("list_system_font_families");
            const bodyFontSelect = host.querySelectorAll<HTMLSelectElement>(
                "select:not([data-testid=language-select])",
            )[1];
            expect(
                bodyFontSelect?.querySelector<HTMLOptionElement>('option[value="inter"]')
                    ?.disabled,
            ).toBe(true);
        });
        const bodyFontSelect = host.querySelectorAll<HTMLSelectElement>(
            "select:not([data-testid=language-select])",
        )[1];
        const inter = bodyFontSelect?.querySelector<HTMLOptionElement>(
            'option[value="inter"]',
        );
        const segoe = bodyFontSelect?.querySelector<HTMLOptionElement>(
            'option[value="segoe-ui"]',
        );

        expect(inter?.textContent?.trim()).toBe("Inter（未安装）");
        expect(segoe?.disabled).toBe(false);
    });
});

describe("界面语言切换", () => {
    it("英文系统首次显示英文，设置切换中文后更新菜单、品牌与 lang，保留正文", async () => {
        Object.defineProperty(navigator, "language", {
            configurable: true,
            value: "en-US",
        });
        const host = await mountApp();
        try {
            expect(document.documentElement.lang).toBe("en");
            expect(document.title).toBe("Mora");
            expect(host.querySelector("summary")?.textContent).toBe("File");
            findButton(host, "New MDX")!.click();
            await nextTick();
            mocks.editorUpdate?.("# 原有中文正文\nDo not translate this.");
            await nextTick();
            const initialTitle = document.title;
            const settings = Array.from(host.querySelectorAll("button")).find((b) =>
                b.textContent?.includes("Preferences"),
            );
            settings!.click();
            await nextTick();
            const select = host.querySelector<HTMLSelectElement>(
                '[data-testid="language-select"]',
            )!;
            select.value = "zh-CN";
            select.dispatchEvent(new Event("change"));
            await nextTick();
            await nextTick();
            expect(document.documentElement.lang).toBe("zh-CN");
            expect(document.title).toBe(initialTitle.replace(/Mora$/, "墨笺"));
            expect(host.querySelector("summary")?.textContent).toBe("文件");
            expect(host.textContent).toContain("偏好设置");
            expect(mocks.getMoraEditorMarkdown?.()).toBe(
                "# 原有中文正文\nDo not translate this.",
            );
            expect(
                JSON.parse(localStorage.getItem("mora.preferences.v1")!).language,
            ).toBe("zh-CN");
        } finally {
            Object.defineProperty(navigator, "language", {
                configurable: true,
                value: "zh-CN",
            });
        }
    });
});

describe("工作区文件管理操作链路", () => {
    it("侧栏新建文件夹提交受工作区约束的 Rust 请求", async () => {
        const { host } = await mountDirtyMdxInFolder();
        host.querySelector<HTMLButtonElement>('[aria-label="管理 notes"]')!.click();
        await nextTick();
        const input = host.querySelector<HTMLInputElement>(
            '[aria-label="文件管理"] input',
        )!;
        input.value = "资料";
        input.dispatchEvent(new Event("input", { bubbles: true }));
        await nextTick();
        findButton(host, "新建文件夹")!.click();
        await vi.waitFor(() =>
            expect(mocks.invoke).toHaveBeenCalledWith("workspace_operation", {
                request: expect.objectContaining({
                    root: "C:\\notes",
                    path: "C:\\notes/资料",
                    action: "create-directory",
                }),
            }),
        );
    });
    it("取消未保存文档的重命名时不操作磁盘", async () => {
        const { host } = await mountDirtyMdxInFolder();
        host.querySelector<HTMLButtonElement>('[aria-label="管理 a.mdx"]')!.click();
        await nextTick();
        const input = host.querySelector<HTMLInputElement>(
            '[aria-label="文件管理"] input',
        )!;
        input.value = "renamed.mdx";
        input.dispatchEvent(new Event("input", { bubbles: true }));
        await nextTick();
        findButton(host, "重命名")!.click();
        await vi.waitFor(() =>
            expect(
                host.querySelector('[aria-labelledby="leave-dialog-title"]'),
            ).not.toBeNull(),
        );
        findButton(host, "取消")!.click();
        await nextTick();
        expect(
            mocks.invoke.mock.calls.filter(
                ([command]) => command === "workspace_operation",
            ),
        ).toHaveLength(0);
        expect(mocks.getMoraEditorMarkdown?.()).toBe("dirty a");
    });
});

describe("放弃编辑后的文件移动", () => {
    it("移动失败仍保留未保存编辑", async () => {
        const { host } = await mountDirtyMdxInFolder();
        const original = mocks.invoke.getMockImplementation()!;
        mocks.invoke.mockImplementation(async (command: string, args?: unknown) => {
            if (command === "workspace_operation") throw Error("move failed");
            return original(command, args);
        });
        host.querySelector<HTMLButtonElement>('[aria-label="管理 a.mdx"]')!.click();
        await nextTick();
        const input = host.querySelector<HTMLInputElement>(
            '[aria-label="文件管理"] input',
        )!;
        input.value = "renamed.mdx";
        input.dispatchEvent(new Event("input", { bubbles: true }));
        await nextTick();
        findButton(host, "重命名")!.click();
        await vi.waitFor(() =>
            expect(
                host.querySelector('[aria-labelledby="leave-dialog-title"]'),
            ).not.toBeNull(),
        );
        findButton(host, "放弃修改")!.click();
        await vi.waitFor(() =>
            expect(
                mocks.invoke.mock.calls.filter(
                    ([command]) => command === "workspace_operation",
                ),
            ).toHaveLength(1),
        );
        expect(mocks.getMoraEditorMarkdown?.()).toBe("dirty a");
    });
});

describe("文件操作期间的保存保护", () => {
    it("阻止快捷键在文件移动事务期间并发保存", async () => {
        const { host } = await mountDirtyMdxInFolder();
        let finish!: () => void;
        const pending = new Promise<void>((resolve) => {
            finish = resolve;
        });
        const original = mocks.invoke.getMockImplementation()!;
        mocks.invoke.mockImplementation(async (command: string, args?: unknown) =>
            command === "workspace_operation" ? pending : original(command, args),
        );
        host.querySelector<HTMLButtonElement>('[aria-label="管理 notes"]')!.click();
        await nextTick();
        const input = host.querySelector<HTMLInputElement>(
            '[aria-label="文件管理"] input',
        )!;
        input.value = "new";
        input.dispatchEvent(new Event("input", { bubbles: true }));
        await nextTick();
        findButton(host, "新建文件夹")!.click();
        await vi.waitFor(() =>
            expect(
                mocks.invoke.mock.calls.some(
                    ([command]) => command === "workspace_operation",
                ),
            ).toBe(true),
        );
        window.dispatchEvent(
            new KeyboardEvent("keydown", { key: "s", ctrlKey: true, bubbles: true }),
        );
        await new Promise((resolve) => setTimeout(resolve, 50));
        const saves = mocks.invoke.mock.calls.filter(
            ([command]) => command === "save_mdx",
        ).length;
        finish();
        await nextTick();
        expect(saves).toBe(0);
    });
});
