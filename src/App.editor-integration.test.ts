/** @vitest-environment jsdom */

import { createApp, defineComponent, h, nextTick, watch } from "vue";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { listen } from "@tauri-apps/api/event";
import type { AgentFrontendRequest, AgentFrontendResponse } from "./types/agent";
import type { MdxMetadata, MdxNote, ResourceSaveData } from "./types/mdx";
import type { MermaidDiagramSnapshot } from "./components/editor/mermaidPreview";
import type { HistoryListItem, HistorySnapshot } from "./types/history";
import { countNonWhitespaceCharacters } from "./utils/text";
import * as resourceSessions from "./composables/useResources";

type LowestEditorControls = {
    cancelAi: ReturnType<typeof vi.fn>;
    emitUpdate: (markdown: string) => void;
    execute: ReturnType<typeof vi.fn>;
    focus: ReturnType<typeof vi.fn>;
    readiness: Promise<void>;
    settlement: Promise<void>;
    uploadImage?: (file: File) => Promise<string>;
    replaceSelection: ReturnType<typeof vi.fn>;
    whenReadyCalls: number;
    whenSettledCalls: number;
    documentId: () => string;
};

type Deferred<T> = {
    promise: Promise<T>;
    resolve: (value?: T) => void;
    reject: (reason: unknown) => void;
};

const mocks = vi.hoisted(() => ({
    milkdown: undefined as LowestEditorControls | undefined,
    source: undefined as LowestEditorControls | undefined,
    objectUrl: "blob:mora-image",
    openedNote: undefined as MdxNote | undefined,
    openedNotes: new Map<string, MdxNote>(),
    nextSave: undefined as Promise<MdxNote> | undefined,
    nextImportedResource: undefined as Promise<ResourceSaveData> | undefined,
    historyItems: [] as HistoryListItem[],
    nextHistoryItems: undefined as Promise<HistoryListItem[]> | undefined,
    historySnapshot: undefined as HistorySnapshot | undefined,
    nextHistorySnapshot: undefined as Promise<HistorySnapshot> | undefined,
    replaceSelection: vi.fn(),
    printSnapshots: [] as string[],
    printTitles: [] as string[],
    nextMilkdownReadiness: undefined as Promise<void> | undefined,
    nextMilkdownSettlement: undefined as Promise<void> | undefined,
    mermaidDiagrams: new Map<string, MermaidDiagramSnapshot[]>(),
    assetBase64:
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGBgAAAABQABpfZFQAAAAABJRU5ErkJggg==",
    mermaidPng: vi.fn(
        async () =>
            "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGBgAAAABQABpfZFQAAAAABJRU5ErkJggg==",
    ),
    invoke: vi.fn(),
    openDialog: vi.fn(),
    saveDialog: vi.fn(),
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
          }
        | undefined,
}));

function createDeferred<T>(): Deferred<T> {
    let resolve: ((value: T) => void) | undefined;
    let reject: ((reason: unknown) => void) | undefined;
    const promise = new Promise<T>((accept, decline) => {
        resolve = accept;
        reject = decline;
    });
    return {
        promise,
        resolve: (value) => resolve?.(value as T),
        reject: (reason) => reject?.(reason),
    };
}

function createMeta(overrides: Partial<MdxMetadata> = {}): MdxMetadata {
    return {
        id: "note-1",
        title: "测试笔记",
        summary: "",
        author: "",
        createdAt: "2026-07-29T00:00:00Z",
        updatedAt: "2026-07-29T00:00:00Z",
        tags: [],
        category: "",
        favorite: false,
        archived: false,
        cover: "",
        wordCount: 0,
        assets: [],
        attachments: [],
        ...overrides,
    };
}

function createNote(
    content: string,
    path: string | null = "C:\\notes\\test.mdx",
): MdxNote {
    return {
        path,
        title: "测试笔记",
        content,
        manifest: {
            format: "MDXNote",
            formatVersion: "1.0",
            packageType: "note",
            contentFile: "content.md",
            metadataFile: "meta.json",
            assetsDir: "assets",
            attachmentsDir: "attachments",
            thumbnailsDir: "thumbnails",
            encoding: "utf-8",
            encrypted: false,
            compression: "deflate",
        },
        meta: createMeta(),
    };
}

vi.mock("@tauri-apps/api/core", () => ({
    isTauri: () => true,
    invoke: mocks.invoke,
}));

vi.mock("@tauri-apps/api/event", () => ({
    listen: vi.fn(async () => () => undefined),
}));

vi.mock("@tauri-apps/api/app", () => ({
    setTheme: vi.fn(async () => undefined),
}));

vi.mock("@tauri-apps/api/window", () => ({
    getCurrentWindow: vi.fn(() => ({
        onDragDropEvent: vi.fn(async () => () => undefined),
        onCloseRequested: vi.fn(async () => () => undefined),
        onFocusChanged: vi.fn(async () => () => undefined),
        onResized: vi.fn(async () => () => undefined),
        isMaximized: vi.fn(async () => false),
        minimize: vi.fn(async () => undefined),
        toggleMaximize: vi.fn(async () => undefined),
        close: vi.fn(async () => undefined),
    })),
}));

vi.mock("@tauri-apps/plugin-dialog", () => ({
    open: mocks.openDialog,
    save: mocks.saveDialog,
}));

vi.mock("./components/editor/mermaidExport", () => ({
    svgToPngBase64: mocks.mermaidPng,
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
    };
    mocks.updaterState = state;
    return {
        useAppUpdater: vi.fn(() => ({
            ...state,
            busy: computed(() =>
                ["checking", "downloading", "installing"].includes(phase.value),
            ),
            checkForUpdate: mocks.updaterCheck,
            downloadUpdate: mocks.updaterDownload,
            installUpdate: mocks.updaterInstall,
            clearError: mocks.updaterClearError,
        })),
    };
});

function lowestEditorStub(kind: "milkdown" | "source") {
    return defineComponent({
        name: kind === "milkdown" ? "MilkdownEditorStub" : "SourceEditorStub",
        props: {
            documentId: { type: String, required: true },
            modelValue: { type: String, required: true },
            readonly: { type: Boolean, default: false },
            uploadImage: { type: Function, default: undefined },
        },
        emits: ["update:modelValue", "ai-error"],
        setup(props, { emit, expose }) {
            const readiness =
                kind === "milkdown"
                    ? (mocks.nextMilkdownReadiness ?? Promise.resolve())
                    : Promise.resolve();
            if (kind === "milkdown") mocks.nextMilkdownReadiness = undefined;
            const controls: LowestEditorControls = {
                cancelAi: vi.fn(),
                emitUpdate: (markdown) => emit("update:modelValue", markdown),
                execute: vi.fn(),
                focus: vi.fn(),
                readiness,
                settlement:
                    kind === "milkdown"
                        ? (mocks.nextMilkdownSettlement ?? Promise.resolve())
                        : Promise.resolve(),
                uploadImage: props.uploadImage as
                    ((file: File) => Promise<string>) | undefined,
                replaceSelection: mocks.replaceSelection,
                whenReadyCalls: 0,
                whenSettledCalls: 0,
                documentId: () => props.documentId,
            };
            mocks[kind] = controls;

            watch(
                () => props.modelValue,
                (markdown) => emit("update:modelValue", markdown),
            );

            expose({
                cancelAi: controls.cancelAi,
                captureMermaidSources: async () => {
                    controls.whenReadyCalls += 1;
                    await controls.readiness;
                    controls.whenSettledCalls += 1;
                    await controls.settlement;
                    return (mocks.mermaidDiagrams.get(props.documentId) ?? []).map(
                        (diagram) => diagram.source,
                    );
                },
                execute: controls.execute,
                focus: controls.focus,
                getMermaidDiagrams: (sources?: readonly string[]) =>
                    Promise.resolve(
                        (mocks.mermaidDiagrams.get(props.documentId) ?? []).filter(
                            (diagram) => !sources || sources.includes(diagram.source),
                        ),
                    ),
                getSelectedText: vi.fn(() => ""),
                moveCursor: vi.fn(),
                replaceSelection: controls.replaceSelection,
                releaseDocument: vi.fn(),
                scrollToHeading: vi.fn(() => false),
                whenReady: () => {
                    controls.whenReadyCalls += 1;
                    return controls.readiness;
                },
                whenSettled: () => {
                    controls.whenSettledCalls += 1;
                    return controls.settlement;
                },
            });

            return () =>
                h("div", {
                    class: `${kind}-editor-stub`,
                    "data-model-value": props.modelValue,
                    "data-readonly": String(props.readonly),
                });
        },
    });
}

vi.mock("./components/editor/MilkdownEditor.vue", () => ({
    default: lowestEditorStub("milkdown"),
}));

vi.mock("./components/editor/SourceEditor.vue", () => ({
    default: lowestEditorStub("source"),
}));

import App from "./App.vue";

let cleanup: (() => void) | undefined;

function editorValue(host: HTMLElement, kind: "milkdown" | "source"): string | null {
    return (
        host.querySelector(`.${kind}-editor-stub`)?.getAttribute("data-model-value") ??
        null
    );
}

function findButton(host: HTMLElement, label: string): HTMLButtonElement {
    const button = Array.from(host.querySelectorAll("button")).find(
        (candidate) =>
            candidate.textContent?.trim() === label ||
            candidate.querySelector("span")?.textContent?.trim() === label,
    );
    if (!button) throw new Error(`未找到按钮：${label}`);
    return button;
}

function openDocumentRow(host: HTMLElement, name: string) {
    return Array.from(
        host.querySelectorAll<HTMLElement>(
            '[role="treeitem"][data-tree-key^="document:"]',
        ),
    ).find((item) => item.querySelector(".workspace-name")?.textContent === name);
}

async function mountApp(): Promise<HTMLElement> {
    const host = document.createElement("div");
    document.body.append(host);
    const app = createApp(App);
    app.mount(host);
    cleanup = () => app.unmount();
    await vi.waitFor(() =>
        expect(
            mocks.invoke.mock.calls.some(([command]) => command === "has_ai_api_key"),
        ).toBe(true),
    );
    findButton(host, "新建 MDX").click();
    await vi.waitFor(() => expect(mocks.milkdown).toBeDefined());
    return host;
}

beforeEach(() => {
    HTMLDialogElement.prototype.showModal = vi.fn(function (this: HTMLDialogElement) {
        this.setAttribute("open", "");
    });
    HTMLDialogElement.prototype.close = vi.fn(function (this: HTMLDialogElement) {
        this.removeAttribute("open");
    });
    mocks.milkdown = undefined;
    mocks.source = undefined;
    mocks.openedNote = undefined;
    mocks.openedNotes.clear();
    mocks.nextSave = undefined;
    mocks.nextImportedResource = undefined;
    mocks.historyItems = [];
    mocks.nextHistoryItems = undefined;
    mocks.historySnapshot = undefined;
    mocks.nextHistorySnapshot = undefined;
    mocks.replaceSelection.mockReset();
    mocks.printSnapshots = [];
    mocks.printTitles = [];
    mocks.nextMilkdownReadiness = undefined;
    mocks.nextMilkdownSettlement = undefined;
    mocks.mermaidDiagrams.clear();
    mocks.assetBase64 =
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGBgAAAABQABpfZFQAAAAABJRU5ErkJggg==";
    mocks.mermaidPng.mockClear();
    mocks.openDialog.mockResolvedValue("C:\\notes\\test.mdx");
    mocks.saveDialog.mockResolvedValue("C:\\notes\\saved.mdx");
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
    mocks.invoke.mockImplementation(async (command: string, args?: unknown) => {
        if (command === "take_open_requests") return [];
        if (
            command === "get_agent_bridge_status" ||
            command === "set_agent_access_enabled"
        ) {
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
        if (command === "has_ai_api_key") return false;
        if (command === "get_recent_files" || command === "push_recent_file") return [];
        if (command === "read_workspace_session") {
            return { session: null, warning: null };
        }
        if (command === "resolve_path") {
            const path = (args as { path: string }).path;
            return { path, identity: path.toLowerCase(), available: true };
        }
        if (command === "get_disk_revisions") {
            return [{ available: true, revision: { modifiedAtMs: 1, size: 1 } }];
        }
        if (command === "open_mdx") {
            const path = (args as { path: string }).path;
            return (
                mocks.openedNotes.get(path) ??
                mocks.openedNote ??
                createNote(
                    `# ${path
                        .split(/[\\/]/)
                        .pop()
                        ?.replace(/\.mdx$/iu, "")}`,
                    path,
                )
            );
        }
        if (command === "read_asset") return mocks.assetBase64;
        if (command === "save_mdx_as" || command === "save_mdx") {
            if (mocks.nextSave) {
                const pending = mocks.nextSave;
                mocks.nextSave = undefined;
                return pending;
            }
            const request = (
                args as {
                    request: {
                        content: string;
                        meta: MdxMetadata | null;
                        path?: string;
                    };
                }
            ).request;
            const note = createNote(
                request.content,
                request.path ?? "C:\\notes\\saved.mdx",
            );
            note.meta = request.meta ?? createMeta({ title: note.title });
            return note;
        }
        if (command === "import_resource") {
            if (mocks.nextImportedResource) {
                const pending = mocks.nextImportedResource;
                mocks.nextImportedResource = undefined;
                return pending;
            }
            throw new Error("缺少资源导入测试数据");
        }
        if (command === "export_markdown") return undefined;
        if (command === "list_history") {
            if (mocks.nextHistoryItems) {
                const pending = mocks.nextHistoryItems;
                mocks.nextHistoryItems = undefined;
                return pending;
            }
            return mocks.historyItems;
        }
        if (command === "read_history") {
            if (mocks.nextHistorySnapshot) {
                const pending = mocks.nextHistorySnapshot;
                mocks.nextHistorySnapshot = undefined;
                return pending;
            }
            return mocks.historySnapshot;
        }
        return undefined;
    });
    vi.stubGlobal(
        "matchMedia",
        vi.fn(() => ({
            matches: false,
            addEventListener: vi.fn(),
            removeEventListener: vi.fn(),
        })),
    );
    vi.stubGlobal("crypto", { randomUUID: () => "resource-id" });
    Object.defineProperty(URL, "createObjectURL", {
        configurable: true,
        value: vi.fn(() => mocks.objectUrl),
    });
    Object.defineProperty(URL, "revokeObjectURL", {
        configurable: true,
        value: vi.fn(() => undefined),
    });
    window.print = vi.fn(() => {
        mocks.printSnapshots.push(document.body.innerHTML);
        mocks.printTitles.push(document.title);
    });
});

afterEach(() => {
    cleanup?.();
    cleanup = undefined;
    document.body.innerHTML = "";
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
});

function requireUpdaterState() {
    if (!mocks.updaterState) throw new Error("更新器状态未初始化");
    return mocks.updaterState;
}

async function mountDownloadedUpdateWithDirtyDocument() {
    const updaterState = requireUpdaterState();
    mocks.updaterCheck.mockImplementation(async () => {
        updaterState.phase.value = "available";
        updaterState.version.value = "0.2.0";
        updaterState.date.value = "2026-08-22T00:00:00Z";
        updaterState.notes.value = "安全更新测试";
        return "available";
    });
    mocks.updaterDownload.mockImplementation(async () => {
        updaterState.phase.value = "downloaded";
        return true;
    });

    const host = await mountApp();
    await vi.waitFor(() => expect(host.textContent).toContain("下载更新"));
    findButton(host, "下载更新").click();
    await vi.waitFor(() => expect(host.textContent).toContain("安装并重启"));
    mocks.milkdown?.emitUpdate("尚未保存的更新前内容");
    await nextTick();
    return host;
}

describe("App 安全安装更新", () => {
    it("canceling the leave decision does not install the update", async () => {
        const host = await mountDownloadedUpdateWithDirtyDocument();

        findButton(host, "安装并重启").click();
        await vi.waitFor(() => expect(host.textContent).toContain("保存“未命名文档 1”"));
        findButton(host, "取消").click();

        await vi.waitFor(() =>
            expect(host.querySelector(".leave-dialog[open]")).toBeNull(),
        );
        expect(host.querySelector(".status-bar")?.textContent).not.toContain(
            "更新安装已取消",
        );
        expect(mocks.updaterInstall).not.toHaveBeenCalled();
    });

    it("a save failure does not install the update", async () => {
        const host = await mountDownloadedUpdateWithDirtyDocument();
        const pendingSave = createDeferred<MdxNote>();
        mocks.nextSave = pendingSave.promise;

        findButton(host, "安装并重启").click();
        await vi.waitFor(() => expect(host.textContent).toContain("保存并继续"));
        findButton(host, "保存并继续").click();
        await vi.waitFor(() =>
            expect(
                mocks.invoke.mock.calls.some(([command]) => command === "save_mdx_as"),
            ).toBe(true),
        );
        pendingSave.reject(new Error("save failed"));

        await vi.waitFor(() =>
            expect(host.querySelector(".status-bar")?.textContent).toContain(
                "save failed",
            ),
        );
        expect(mocks.updaterInstall).not.toHaveBeenCalled();
    });

    it("installs only after all dirty documents are resolved", async () => {
        const host = await mountDownloadedUpdateWithDirtyDocument();

        findButton(host, "安装并重启").click();
        await vi.waitFor(() => expect(host.textContent).toContain("保存并继续"));
        findButton(host, "保存并继续").click();

        await vi.waitFor(() => expect(mocks.updaterInstall).toHaveBeenCalledOnce());
    });
});

describe("App Agent 章节审阅", () => {
    it("仅在接受有效建议后更新正文，过期建议无法接受", async () => {
        const preferencesKey = "mora.preferences.v1";
        localStorage.setItem(
            preferencesKey,
            JSON.stringify({ agentAccessEnabled: true }),
        );
        try {
            const host = await mountApp();
            expect(host.querySelector(".agent-takeover-frame")).not.toBeNull();
            expect(
                host
                    .querySelector(".agent-takeover-frame")
                    ?.classList.contains("is-active"),
            ).toBe(false);
            const original = "# Target\n\nOriginal\n\n# Keep\n\nUnchanged\n";
            mocks.milkdown!.emitUpdate(original);
            await nextTick();
            const event = "mora://agent-request";
            const callback = vi
                .mocked(listen)
                .mock.calls.find(([name]) => name === event)?.[1];
            if (!callback) throw new Error("Agent 事件未注册");
            let requestNumber = 0;
            async function dispatch(
                method: AgentFrontendRequest["method"],
                params: object,
            ) {
                const id = ++requestNumber;
                const requestId = `review-ui-${id}`;
                await callback!({
                    event,
                    id,
                    payload: {
                        method,
                        params,
                        requestId,
                        dispatchToken: requestId,
                        operationGeneration: 1,
                    },
                });
                await nextTick();
                const call = mocks.invoke.mock.calls.find(
                    ([command, args]) =>
                        command === "complete_agent_request" &&
                        args.response.requestId === requestId,
                );
                return (call?.[1] as { response: AgentFrontendResponse }).response.result;
            }
            const items = await dispatch("listDocuments", {});
            if (!Array.isArray(items) || items.length !== 1)
                throw new Error("未找到测试文档");
            const { id: documentId } = items[0];
            const read = () => dispatch("readDocument", { documentId });
            async function propose() {
                const current = await read();
                if (!current || !("liveRevision" in current))
                    throw new Error("未取得测试文档版本");
                expect(
                    await dispatch("proposeSectionEdit", {
                        documentId,
                        sectionId: 0,
                        baseLiveRevision: current.liveRevision,
                        edit: {
                            operation: "replace",
                            oldText: "Original",
                            newText: "Reviewed",
                        },
                    }),
                ).toMatchObject({ status: "pendingReview" });
                host.querySelector<HTMLDetailsElement>(".agent-section-review")!.open =
                    true;
            }

            await propose();
            expect(
                host
                    .querySelector(".agent-takeover-frame")
                    ?.classList.contains("is-active"),
            ).toBe(true);
            expect(
                host.querySelector(".agent-section-review pre")?.textContent,
            ).toContain("+ Reviewed");
            expect(await read()).toMatchObject({ content: original });
            findButton(host, "拒绝修改").click();
            await nextTick();
            expect(host.querySelector(".agent-section-review")).toBeNull();
            expect(
                host
                    .querySelector(".agent-takeover-frame")
                    ?.classList.contains("is-active"),
            ).toBe(false);
            expect(await read()).toMatchObject({ content: original });

            await propose();
            const manual = `${original}\nManual edit\n`;
            mocks.milkdown!.emitUpdate(manual);
            await nextTick();
            expect(await read()).toMatchObject({ content: manual });
            expect(findButton(host, "接受修改").disabled).toBe(true);
            findButton(host, "拒绝修改").click();
            await nextTick();
            expect(
                host
                    .querySelector(".agent-takeover-frame")
                    ?.classList.contains("is-active"),
            ).toBe(false);
            expect(await read()).toMatchObject({ content: manual });

            await propose();
            expect(
                host
                    .querySelector(".agent-takeover-frame")
                    ?.classList.contains("is-active"),
            ).toBe(true);
            findButton(host, "接受修改").click();
            await nextTick();
            expect(host.querySelector(".agent-section-review")).toBeNull();
            expect(
                host
                    .querySelector(".agent-takeover-frame")
                    ?.classList.contains("is-active"),
            ).toBe(false);
            expect(await read()).toMatchObject({
                content: manual.replace("Original", "Reviewed"),
            });
        } finally {
            localStorage.removeItem(preferencesKey);
        }
    });
});

describe("App 编辑器状态集成", () => {
    it("lists all metadata attachments and adds one without changing content", async () => {
        const opened = createNote("[方案](attachments/a.pdf)");
        opened.meta.attachments = [
            {
                id: "attachment-a",
                originalName: "方案.pdf",
                storedName: "a.pdf",
                path: "attachments/a.pdf",
                type: "application/pdf",
                size: 12,
                createdAt: "2026-08-24T00:00:00Z",
            },
            {
                id: "attachment-b",
                originalName: "资料.zip",
                storedName: "b.zip",
                path: "attachments/b.zip",
                type: "application/zip",
                size: 24,
                createdAt: "2026-08-24T00:00:00Z",
            },
        ];
        mocks.openedNote = opened;
        const host = await mountApp();
        findButton(host, "打开文件").click();
        await vi.waitFor(() =>
            expect(mocks.invoke).toHaveBeenCalledWith("read_asset", {
                path: "C:\\notes\\test.mdx",
                assetName: "attachments/a.pdf",
            }),
        );

        findButton(host, "附件管理").click();
        await vi.waitFor(() =>
            expect(host.querySelectorAll(".attachment-row")).toHaveLength(2),
        );
        expect(host.textContent).toContain("方案.pdf");
        expect(host.textContent).toContain("资料.zip");
        expect(
            host.querySelector<HTMLButtonElement>(
                '[data-path="attachments/a.pdf"] .danger',
            )?.disabled,
        ).toBe(true);
        expect(
            host.querySelector<HTMLButtonElement>(
                '[data-path="attachments/b.zip"] .danger',
            )?.disabled,
        ).toBe(false);

        mocks.openDialog.mockResolvedValueOnce(["C:\\files\\new.pdf"]);
        mocks.nextImportedResource = Promise.resolve({
            name: "attachments/new.pdf",
            originalName: "new.pdf",
            mimeType: "application/pdf",
            size: 30,
            kind: "attachment",
            base64: "bmV3",
        });
        findButton(host, "添加附件").click();

        await vi.waitFor(() =>
            expect(host.querySelectorAll(".attachment-row")).toHaveLength(3),
        );
        expect(host.textContent).toContain("已添加 1 个附件");
        expect(mocks.replaceSelection).not.toHaveBeenCalled();

        host.querySelector<HTMLButtonElement>('[aria-label="关闭附件管理"]')?.click();
        findButton(host, "保存").click();
        await vi.waitFor(() =>
            expect(
                mocks.invoke.mock.calls.some(([command]) => command === "save_mdx"),
            ).toBe(true),
        );
        const saveCall = mocks.invoke.mock.calls.find(
            ([command]) => command === "save_mdx",
        );
        const request = (
            saveCall?.[1] as {
                request: {
                    content: string;
                    meta: MdxMetadata;
                    newAssets: ResourceSaveData[];
                };
            }
        ).request;
        expect(request.content).toBe("[方案](attachments/a.pdf)");
        expect(request.meta.attachments.map((item) => item.path)).toEqual([
            "attachments/a.pdf",
            "attachments/b.zip",
            "attachments/new.pdf",
        ]);
        expect(request.newAssets).toEqual([
            expect.objectContaining({ name: "attachments/new.pdf", base64: "bmV3" }),
        ]);
    });

    it("cancels a delayed manager import when the active document changes", async () => {
        const imported = createDeferred<ResourceSaveData>();
        mocks.openDialog.mockResolvedValueOnce(["C:\\files\\late.pdf"]);
        mocks.nextImportedResource = imported.promise;
        const host = await mountApp();

        findButton(host, "附件管理").click();
        await nextTick();
        findButton(host, "添加附件").click();
        await vi.waitFor(() =>
            expect(mocks.invoke).toHaveBeenCalledWith("import_resource", {
                path: "C:\\files\\late.pdf",
            }),
        );
        findButton(host, "新建 MDX").click();
        await vi.waitFor(() =>
            expect(host.querySelector(".menu-document-name")?.textContent).toContain(
                "未命名文档 2",
            ),
        );

        imported.resolve({
            name: "attachments/late.pdf",
            originalName: "late.pdf",
            mimeType: "application/pdf",
            size: 4,
            kind: "attachment",
            base64: "bGF0ZQ==",
        });

        await vi.waitFor(() => expect(host.textContent).toContain("附件添加已取消"));
        expect(host.querySelector(".attachment-row")).toBeNull();
        expect(mocks.replaceSelection).not.toHaveBeenCalled();
    });

    it("binds the attachment picker to the document that opened it", async () => {
        const selection = createDeferred<string[] | null>();
        mocks.openDialog.mockReturnValueOnce(selection.promise);
        mocks.nextImportedResource = Promise.resolve({
            name: "attachments/late.pdf",
            originalName: "late.pdf",
            mimeType: "application/pdf",
            size: 4,
            kind: "attachment",
            base64: "bGF0ZQ==",
        });
        const host = await mountApp();

        findButton(host, "附件管理").click();
        await nextTick();
        findButton(host, "添加附件").click();
        await vi.waitFor(() => expect(mocks.openDialog).toHaveBeenCalled());
        findButton(host, "新建 MDX").click();
        selection.resolve(["C:\\files\\late.pdf"]);

        await vi.waitFor(() => expect(host.textContent).toContain("附件添加已取消"));
        findButton(host, "附件管理").click();
        await nextTick();
        expect(host.querySelector(".attachment-row")).toBeNull();
    });

    it("skips image resources selected from attachment management", async () => {
        mocks.openDialog.mockResolvedValueOnce(["C:\\files\\photo.png"]);
        mocks.nextImportedResource = Promise.resolve({
            name: "assets/photo.png",
            originalName: "photo.png",
            mimeType: "image/png",
            size: 8,
            kind: "asset",
            base64: "cGhvdG8=",
        });
        const host = await mountApp();

        findButton(host, "附件管理").click();
        await nextTick();
        findButton(host, "添加附件").click();

        await vi.waitFor(() =>
            expect(host.textContent).toContain("已添加 0 个附件，已跳过 1 个图片"),
        );
        expect(host.querySelector(".attachment-row")).toBeNull();
    });

    it("inserts, renames, and defers deleting an unreferenced attachment", async () => {
        const opened = createNote("");
        opened.meta.attachments = [
            {
                id: "attachment-b",
                originalName: "资料.zip",
                storedName: "b.zip",
                path: "attachments/b.zip",
                type: "application/zip",
                size: 24,
                createdAt: "2026-08-24T00:00:00Z",
            },
        ];
        mocks.openedNote = opened;
        const host = await mountApp();
        findButton(host, "打开文件").click();
        await vi.waitFor(() =>
            expect(host.querySelector(".menu-document-name")?.textContent).toContain(
                "test",
            ),
        );

        findButton(host, "附件管理").click();
        await vi.waitFor(() =>
            expect(host.querySelector(".attachment-row")).not.toBeNull(),
        );
        findButton(host, "插入引用").click();
        expect(mocks.replaceSelection).toHaveBeenCalledWith(
            "[资料.zip](attachments/b.zip)",
        );

        findButton(host, "重命名").click();
        await nextTick();
        const input = host.querySelector<HTMLInputElement>(".attachment-rename-input");
        if (!input) throw new Error("未找到附件重命名输入框");
        input.value = "资料终稿.zip";
        input.dispatchEvent(new Event("input"));
        findButton(host, "保存名称").click();
        await vi.waitFor(() => expect(host.textContent).toContain("资料终稿.zip"));

        findButton(host, "删除").click();
        await nextTick();
        expect(host.textContent).toContain("确认从文档中删除此附件？");
        findButton(host, "确认删除").click();
        await vi.waitFor(() => expect(host.querySelector(".attachment-row")).toBeNull());

        findButton(host, "保存").click();
        await vi.waitFor(() =>
            expect(
                mocks.invoke.mock.calls.some(([command]) => command === "save_mdx"),
            ).toBe(true),
        );
        const saveCall = mocks.invoke.mock.calls.find(
            ([command]) => command === "save_mdx",
        );
        const request = (
            saveCall?.[1] as {
                request: {
                    meta: MdxMetadata;
                    removedResources: string[];
                };
            }
        ).request;
        expect(request.meta.attachments).toEqual([]);
        expect(request.removedResources).toEqual(["attachments/b.zip"]);
    });

    it("opens a pending attachment from its in-memory bytes", async () => {
        mocks.openDialog.mockResolvedValueOnce(["C:\\files\\new.pdf"]);
        mocks.nextImportedResource = Promise.resolve({
            name: "attachments/new.pdf",
            originalName: "new.pdf",
            mimeType: "application/pdf",
            size: 30,
            kind: "attachment",
            base64: "bmV3",
        });
        const host = await mountApp();

        findButton(host, "附件管理").click();
        await nextTick();
        findButton(host, "添加附件").click();
        await vi.waitFor(() =>
            expect(host.querySelector(".attachment-row")).not.toBeNull(),
        );
        findButton(host, "打开").click();

        await vi.waitFor(() =>
            expect(mocks.invoke).toHaveBeenCalledWith("open_attachment", {
                request: {
                    documentId: expect.any(String),
                    sourcePath: null,
                    resourcePath: "attachments/new.pdf",
                    originalName: "new.pdf",
                    base64: "bmV3",
                },
            }),
        );
    });

    it("opens and exports an unloaded saved attachment from its source archive", async () => {
        const opened = createNote("");
        opened.meta.attachments = [
            {
                id: "attachment-b",
                originalName: "资料.zip",
                storedName: "b.zip",
                path: "attachments/b.zip",
                type: "application/zip",
                size: 24,
                createdAt: "2026-08-24T00:00:00Z",
            },
        ];
        mocks.openedNote = opened;
        const host = await mountApp();
        findButton(host, "打开文件").click();
        await vi.waitFor(() =>
            expect(host.querySelector(".menu-document-name")?.textContent).toContain(
                "test",
            ),
        );
        findButton(host, "附件管理").click();
        await vi.waitFor(() =>
            expect(host.querySelector(".attachment-row")).not.toBeNull(),
        );

        findButton(host, "打开").click();
        const request = {
            documentId: "note-1",
            sourcePath: "C:\\notes\\test.mdx",
            resourcePath: "attachments/b.zip",
            originalName: "资料.zip",
            base64: null,
        };
        await vi.waitFor(() =>
            expect(mocks.invoke).toHaveBeenCalledWith("open_attachment", { request }),
        );
        const attachmentSaveButton = () => {
            const button = Array.from(
                host.querySelectorAll<HTMLButtonElement>(".attachment-row button"),
            ).find((candidate) => candidate.textContent?.trim() === "另存为");
            if (!button) throw new Error("未找到附件另存为按钮");
            return button;
        };
        await vi.waitFor(() => expect(attachmentSaveButton().disabled).toBe(false));

        mocks.saveDialog.mockResolvedValueOnce(null);
        attachmentSaveButton().click();
        await vi.waitFor(() => expect(mocks.saveDialog).toHaveBeenCalled());
        expect(
            mocks.invoke.mock.calls.some(([command]) => command === "export_attachment"),
        ).toBe(false);

        mocks.saveDialog.mockResolvedValueOnce("C:\\exports\\资料.zip");
        await vi.waitFor(() => expect(attachmentSaveButton().disabled).toBe(false));
        attachmentSaveButton().click();
        await vi.waitFor(() =>
            expect(mocks.invoke).toHaveBeenCalledWith("export_attachment", {
                request,
                destinationPath: "C:\\exports\\资料.zip",
            }),
        );
    });

    it("cancels attachment export when the active document changes in the save dialog", async () => {
        const opened = createNote("");
        opened.meta.attachments = [
            {
                id: "attachment-b",
                originalName: "资料.zip",
                storedName: "b.zip",
                path: "attachments/b.zip",
                type: "application/zip",
                size: 24,
                createdAt: "2026-08-24T00:00:00Z",
            },
        ];
        mocks.openedNote = opened;
        const destination = createDeferred<string | null>();
        mocks.saveDialog.mockReturnValueOnce(destination.promise);
        const host = await mountApp();
        findButton(host, "打开文件").click();
        await vi.waitFor(() =>
            expect(host.querySelector(".menu-document-name")?.textContent).toContain(
                "test",
            ),
        );
        findButton(host, "附件管理").click();
        await vi.waitFor(() =>
            expect(host.querySelector(".attachment-row")).not.toBeNull(),
        );
        const saveAttachmentButton = Array.from(
            host.querySelectorAll<HTMLButtonElement>(".attachment-row button"),
        ).find((candidate) => candidate.textContent?.trim() === "另存为");
        if (!saveAttachmentButton) throw new Error("未找到附件另存为按钮");

        saveAttachmentButton.click();
        await vi.waitFor(() => expect(mocks.saveDialog).toHaveBeenCalled());
        findButton(host, "新建 MDX").click();
        destination.resolve("C:\\exports\\资料.zip");

        await vi.waitFor(() => expect(host.textContent).toContain("附件另存已取消"));
        expect(
            mocks.invoke.mock.calls.some(([command]) => command === "export_attachment"),
        ).toBe(false);
    });

    it.each([
        ["wysiwyg", null, "milkdown"],
        ["source", "仅源码", "source"],
        ["split", "垂直双栏", "source"],
    ] as const)(
        "在 %s 模式切换文档后仍保存各自的 canonical Markdown",
        async (_mode, modeButton, editorKind) => {
            const host = await mountApp();
            const editableMilkdown = mocks.milkdown;
            if (modeButton) {
                findButton(host, modeButton).click();
                await nextTick();
            }

            mocks[editorKind]?.emitUpdate("A edit");
            await nextTick();
            findButton(host, "新建 MDX").click();
            await vi.waitFor(() =>
                expect(openDocumentRow(host, "未命名文档 2")).not.toBeUndefined(),
            );
            mocks[editorKind]?.emitUpdate("B edit");
            await nextTick();

            openDocumentRow(host, "未命名文档 1")?.click();
            await vi.waitFor(() => expect(editorValue(host, editorKind)).toBe("A edit"));
            expect(editableMilkdown?.cancelAi).toHaveBeenCalled();

            findButton(host, "另存为").click();
            await vi.waitFor(() => {
                const saveCall = mocks.invoke.mock.calls.find(
                    ([command]) => command === "save_mdx_as",
                );
                expect(
                    (saveCall?.[1] as { request: { content: string } }).request.content,
                ).toBe("A edit");
            });

            openDocumentRow(host, "未命名文档 2")?.click();
            await vi.waitFor(() => expect(editorValue(host, editorKind)).toBe("B edit"));
        },
    );

    it("输入法组合期间不执行全局文档快捷键", async () => {
        const host = await mountApp();
        const event = new KeyboardEvent("keydown", {
            key: "n",
            ctrlKey: true,
            bubbles: true,
            isComposing: true,
        });

        window.dispatchEvent(event);
        await nextTick();

        expect(openDocumentRow(host, "未命名文档 1")).not.toBeUndefined();
        expect(openDocumentRow(host, "未命名文档 2")).toBeUndefined();
    });

    it.each([
        ["无序列表", { ctrlKey: true, key: "l" }, "bulletList"],
        ["有序列表", { ctrlKey: true, altKey: true, key: "l" }, "orderedList"],
        ["任务列表", { ctrlKey: true, key: "t" }, "taskList"],
    ] as const)("%s 快捷键执行对应编辑器命令", async (_label, init, command) => {
        await mountApp();

        const editableTarget = document.createElement("span");
        editableTarget.setAttribute("contenteditable", "true");
        document.querySelector(".markdown-editor")?.append(editableTarget);
        editableTarget.dispatchEvent(
            new KeyboardEvent("keydown", { bubbles: true, ...init }),
        );

        expect(mocks.milkdown?.execute).toHaveBeenCalledWith({ name: command });
    });

    it("资源 Blob URL 跨文档切换存活并在关闭所属文档时撤销", async () => {
        const host = await mountApp();
        const file = new File(["image"], "switch.png", { type: "image/png" });
        const displayUrl = await mocks.milkdown?.uploadImage?.(file);
        mocks.milkdown?.emitUpdate(`![图](${displayUrl})`);
        await nextTick();

        findButton(host, "新建 MDX").click();
        await vi.waitFor(() =>
            expect(openDocumentRow(host, "未命名文档 2")).not.toBeUndefined(),
        );
        expect(URL.revokeObjectURL).not.toHaveBeenCalledWith(mocks.objectUrl);

        openDocumentRow(host, "未命名文档 1")?.click();
        await vi.waitFor(() =>
            expect(editorValue(host, "milkdown")).toBe(`![图](${mocks.objectUrl})`),
        );
        findButton(host, "仅源码").click();
        await nextTick();
        expect(editorValue(host, "source")).toBe("![图](assets/image-resource-id.png)");

        openDocumentRow(host, "未命名文档 1")?.click();
        await nextTick();
        host.querySelector<HTMLButtonElement>(
            '[aria-label="关闭 未命名文档 1"]',
        )?.click();
        await vi.waitFor(() => expect(host.textContent).toContain("放弃修改"));
        findButton(host, "放弃修改").click();
        await vi.waitFor(() =>
            expect(openDocumentRow(host, "未命名文档 1")).toBeUndefined(),
        );

        expect(URL.revokeObjectURL).toHaveBeenCalledWith(mocks.objectUrl);
    });

    it("关闭文档后丢弃延迟资源读取，不重新创建已释放的 Blob URL", async () => {
        const host = await mountApp();
        const pending = createDeferred<string>();
        const invokeDefault = mocks.invoke.getMockImplementation();
        mocks.openedNote = createNote("![图](assets/a.png)");
        mocks.invoke.mockImplementation((command: string, args?: unknown) =>
            command === "read_asset" ? pending.promise : invokeDefault?.(command, args),
        );
        findButton(host, "打开文件").click();
        await vi.waitFor(() =>
            expect(mocks.invoke).toHaveBeenCalledWith("read_asset", {
                path: "C:\\notes\\test.mdx",
                assetName: "assets/a.png",
            }),
        );
        await nextTick();
        const row = host.querySelector<HTMLElement>(
            '[role="treeitem"][aria-current="page"]',
        );
        expect(row).not.toBeNull();
        const key = row!.dataset.treeKey;
        const close = row!.querySelector<HTMLButtonElement>('button[title="关闭文档"]');
        expect(close).not.toBeNull();
        close!.click();
        await vi.waitFor(() =>
            expect(host.querySelector(`[data-tree-key="${key}"]`)).toBeNull(),
        );
        pending.resolve(mocks.assetBase64);
        await vi.waitFor(() => expect(host.textContent).toContain("已打开文档"));
        expect(URL.createObjectURL).not.toHaveBeenCalled();
    });

    it.each([true, false])(
        "延迟资源读取仅在资源会话已清理时丢弃（clear=%s）",
        async (clear) => {
            const sessions = vi.spyOn(resourceSessions, "createResourceSession");
            const host = await mountApp();
            const pending = createDeferred<string>();
            const invokeDefault = mocks.invoke.getMockImplementation();
            mocks.openedNote = createNote("![图](assets/a.png)");
            mocks.invoke.mockImplementation((command: string, args?: unknown) =>
                command === "read_asset"
                    ? pending.promise
                    : invokeDefault?.(command, args),
            );
            findButton(host, "打开文件").click();
            await vi.waitFor(() =>
                expect(mocks.invoke).toHaveBeenCalledWith("read_asset", {
                    path: "C:\\notes\\test.mdx",
                    assetName: "assets/a.png",
                }),
            );
            const resources =
                sessions.mock.results[sessions.mock.results.length - 1]!.value;
            if (clear) {
                // Batch close clears one session before removing all document rows.
                resources.clear();
            } else {
                resources.registerLoaded({
                    path: "assets/b.png",
                    originalName: "b.png",
                    mimeType: "image/png",
                    size: 1,
                    base64: "Yg==",
                    objectUrl: "blob:concurrent",
                    kind: "asset",
                    isNew: false,
                });
            }
            pending.resolve(mocks.assetBase64);
            await vi.waitFor(() => expect(host.textContent).toContain("已打开文档"));
            expect(URL.createObjectURL).toHaveBeenCalledTimes(clear ? 0 : 1);
            if (clear) {
                expect(resources.resource("assets/a.png")).toBeNull();
            } else {
                expect(resources.resource("assets/a.png")).not.toBeNull();
                expect(resources.resource("assets/b.png")).not.toBeNull();
            }
        },
    );

    it("打开旧笔记时以文件名显示文档名称而不是包内标题", async () => {
        const note = createNote("# 正文", "C:\\notes\\项目计划.MDX");
        note.title = "包内旧标题";
        note.meta = createMeta({ title: "包内旧标题", tags: ["保留标签"] });
        mocks.openedNote = note;
        const host = await mountApp();

        findButton(host, "打开文件").click();
        await vi.waitFor(() => {
            expect(host.querySelector(".menu-document-name")?.textContent?.trim()).toBe(
                "项目计划",
            );
        });

        expect(document.title).toBe("项目计划 - 墨笺");
        expect(mocks.invoke).toHaveBeenCalledWith("push_recent_file", {
            path: "C:\\notes\\项目计划.MDX",
            title: "项目计划",
        });
        expect(host.querySelector(".title-input")).toBeNull();
        expect(host.querySelector('input[aria-label="添加标签"]')).toBeNull();
    });

    it("保存旧笔记时用当前文件名同步标题并保留标签", async () => {
        const note = createNote("# 正文", "C:\\notes\\文件标题.mdx");
        note.title = "包内旧标题";
        note.meta = createMeta({ title: "包内旧标题", tags: ["保留标签"] });
        mocks.openedNote = note;
        const host = await mountApp();

        findButton(host, "打开文件").click();
        await vi.waitFor(() =>
            expect(host.querySelector(".menu-document-name")?.textContent).toContain(
                "文件标题",
            ),
        );
        findButton(host, "保存").click();

        await vi.waitFor(() => {
            const call = mocks.invoke.mock.calls.find(([name]) => name === "save_mdx");
            expect(call).toBeDefined();
            const request = (
                call?.[1] as {
                    request: { title: string; meta: MdxMetadata };
                }
            ).request;
            expect(request.title).toBe("文件标题");
            expect(request.meta.title).toBe("文件标题");
            expect(request.meta.tags).toEqual(["保留标签"]);
        });
    });

    it("另存为时从用户选择的路径生成标题", async () => {
        mocks.saveDialog.mockResolvedValue("C:\\notes\\用户命名.mdx");
        const host = await mountApp();

        findButton(host, "另存为").click();

        await vi.waitFor(() => {
            const call = mocks.invoke.mock.calls.find(([name]) => name === "save_mdx_as");
            expect(call).toBeDefined();
            const request = (
                call?.[1] as {
                    request: { title: string; meta: MdxMetadata | null };
                }
            ).request;
            expect(request.title).toBe("用户命名");
            expect(request.meta).toBeNull();
        });
    });

    it("另存为后保持同一编辑器文档标识", async () => {
        const host = await mountApp();
        const before = host
            .querySelector(".milkdown-editor-stub")
            ?.getAttribute("document-id");

        findButton(host, "另存为").click();
        await vi.waitFor(() =>
            expect(mocks.invoke.mock.calls.some(([name]) => name === "save_mdx_as")).toBe(
                true,
            ),
        );
        await nextTick();

        expect(
            host.querySelector(".milkdown-editor-stub")?.getAttribute("document-id"),
        ).toBe(before);
    });

    it("shows an ATX heading with three leading spaces in the App TOC", async () => {
        mocks.openedNote = createNote("   ## 缩进标题\n    ### 非标题");
        const host = await mountApp();

        findButton(host, "打开文件").click();
        await vi.waitFor(() => {
            expect(
                Array.from(host.querySelectorAll(".toc-list button")).map((button) =>
                    button.textContent?.trim(),
                ),
            ).toEqual(["缩进标题"]);
        });
    });

    it("does not put fenced-code pseudo headings in the App TOC", async () => {
        mocks.openedNote = createNote("# 外部\n```ts\n## 伪标题\n```");
        const host = await mountApp();

        findButton(host, "打开文件").click();
        await vi.waitFor(() => {
            expect(
                Array.from(host.querySelectorAll(".toc-list button")).map((button) =>
                    button.textContent?.trim(),
                ),
            ).toEqual(["外部"]);
        });
    });

    it("把 Milkdown 更新归一化为持久 Markdown，并仅向 Milkdown 投影 Blob URL", async () => {
        const host = await mountApp();
        const file = new File(["image"], "paste.png", { type: "image/png" });
        const displayUrl = await mocks.milkdown?.uploadImage?.(file);
        expect(displayUrl).toBe(mocks.objectUrl);

        mocks.milkdown?.emitUpdate(`正文\n![图](${displayUrl})`);
        await nextTick();

        const canonical = "正文\n![图](assets/image-resource-id.png)";
        expect(
            host.querySelector('[role="treeitem"][aria-current="page"] .workspace-status')
                ?.textContent,
        ).toBe("未保存");
        expect(host.querySelector(".status-bar")?.textContent).not.toContain("未保存");
        expect(host.textContent).toContain(
            `${countNonWhitespaceCharacters(canonical)} 字`,
        );
        expect(editorValue(host, "milkdown")).toBe(`正文\n![图](${mocks.objectUrl})`);

        findButton(host, "仅源码").click();
        await nextTick();
        expect(editorValue(host, "source")).toBe(canonical);
        expect(editorValue(host, "source")).not.toContain("blob:");
    });

    it("打开外部内容时，子编辑器回传同一内容不会误标脏", async () => {
        const canonical = "## **标题** ##\n![图](assets/a.png)";
        const note = createNote(canonical);
        note.meta.assets = [
            {
                id: "asset-1",
                originalName: "a.png",
                storedName: "a.png",
                path: "assets/a.png",
                type: "image/png",
                size: 5,
                createdAt: "2026-07-29T00:00:00Z",
            },
        ];
        mocks.openedNote = note;
        const host = await mountApp();

        findButton(host, "打开文件").click();
        await vi.waitFor(() => {
            expect(editorValue(host, "milkdown")).toContain(mocks.objectUrl);
        });
        await nextTick();

        expect(
            host.querySelector(
                '[role="treeitem"][aria-current="page"] .workspace-status',
            ),
        ).toBeNull();
        expect(document.title).not.toMatch(/^\* /u);
        expect(host.querySelector(".status-bar")?.textContent).not.toMatch(
            /已保存|未保存/u,
        );
        expect(findButton(host, "标题")).toBeTruthy();

        findButton(host, "仅源码").click();
        await nextTick();
        expect(editorValue(host, "source")).toBe(canonical);
    });

    it("切换视图后聚焦新挂载的可编辑实例", async () => {
        const host = await mountApp();
        const initialMilkdown = mocks.milkdown;
        expect(initialMilkdown?.focus).toHaveBeenCalledTimes(1);

        findButton(host, "仅源码").click();
        await nextTick();
        expect(initialMilkdown?.focus).toHaveBeenCalledTimes(1);
        expect(mocks.source?.focus).toHaveBeenCalledTimes(1);

        const source = mocks.source;
        findButton(host, "所见即所得").click();
        await nextTick();
        expect(source?.focus).toHaveBeenCalledTimes(1);
        expect(mocks.milkdown?.focus).toHaveBeenCalledTimes(2);

        findButton(host, "垂直双栏").click();
        await nextTick();
        expect(mocks.source?.focus).toHaveBeenCalledTimes(2);
    });

    it("资源导入等待期间切换文档会取消导入且不污染任一文档", async () => {
        const imported = createDeferred<ResourceSaveData>();
        mocks.nextImportedResource = imported.promise;
        mocks.openDialog.mockResolvedValueOnce("C:\\files\\late.png");
        const host = await mountApp();

        findButton(host, "导入图片或附件").click();
        await vi.waitFor(() =>
            expect(mocks.invoke).toHaveBeenCalledWith("import_resource", {
                path: "C:\\files\\late.png",
            }),
        );
        findButton(host, "新建 MDX").click();
        await vi.waitFor(() =>
            expect(host.querySelector(".menu-document-name")?.textContent).toContain(
                "未命名文档 2",
            ),
        );

        imported.resolve({
            name: "assets/late.png",
            originalName: "late.png",
            mimeType: "image/png",
            size: 4,
            kind: "asset",
            base64: "bGF0ZQ==",
        });

        await vi.waitFor(() => expect(host.textContent).toContain("资源导入已取消"));
        expect(mocks.replaceSelection).not.toHaveBeenCalled();
        expect(editorValue(host, "milkdown")).toBe("");

        mocks.saveDialog
            .mockResolvedValueOnce("C:\\notes\\second.mdx")
            .mockResolvedValueOnce("C:\\notes\\first.mdx");
        findButton(host, "另存为").click();
        await vi.waitFor(() =>
            expect(
                mocks.invoke.mock.calls.filter(([command]) => command === "save_mdx_as"),
            ).toHaveLength(1),
        );
        openDocumentRow(host, "未命名文档 1")?.click();
        await nextTick();
        expect(editorValue(host, "milkdown")).toBe("");
        findButton(host, "另存为").click();
        await vi.waitFor(() =>
            expect(
                mocks.invoke.mock.calls.filter(([command]) => command === "save_mdx_as"),
            ).toHaveLength(2),
        );
        const requests = mocks.invoke.mock.calls
            .filter(([command]) => command === "save_mdx_as")
            .map(
                ([, args]) =>
                    (args as { request: { newAssets: ResourceSaveData[] } }).request,
            );
        expect(requests.map((request) => request.newAssets)).toEqual([[], []]);
    });
});

describe("App PDF 打印视图", () => {
    it("导出 Word 在 Mermaid 等待期间切换文档时取消，不混入新文档图表", async () => {
        const pathA = "C:\\notes\\draft.mdx";
        const pathB = "C:\\notes\\other.mdx";
        const noteA = createNote("# 旧正文\n![图](assets/diagram.png)", pathA);
        noteA.meta.assets = [
            {
                id: "image-1",
                originalName: "diagram.png",
                storedName: "diagram.png",
                path: "assets/diagram.png",
                type: "image/png",
                size: 4,
                createdAt: "2026-08-10T00:00:00Z",
            },
        ];
        mocks.openedNotes.set(pathA, noteA);
        mocks.openedNotes.set(pathB, createNote("# 另一篇", pathB));
        mocks.openDialog.mockResolvedValueOnce([pathA, pathB]);
        mocks.saveDialog.mockResolvedValueOnce("C:\\Exports\\draft.docx");
        const host = await mountApp();
        findButton(host, "打开文件").click();
        await vi.waitFor(() =>
            expect(host.querySelector(".menu-document-name")?.textContent).toContain(
                "other",
            ),
        );
        openDocumentRow(host, "draft")?.click();
        await vi.waitFor(() =>
            expect(editorValue(host, "milkdown")).toContain("# 旧正文"),
        );
        await vi.waitFor(() =>
            expect(mocks.invoke).toHaveBeenCalledWith("read_asset", {
                path: pathA,
                assetName: "assets/diagram.png",
            }),
        );
        mocks.milkdown?.emitUpdate("# newest");
        await nextTick();
        const targetEditor = mocks.milkdown;
        const settled = createDeferred<void>();
        if (targetEditor) {
            targetEditor.settlement = settled.promise;
            mocks.mermaidDiagrams.set(targetEditor.documentId(), [
                { label: "流程图", source: "flowchart TD\\nA-->B", svg: "<svg />" },
            ]);
        }

        findButton(host, "导出 Word").click();
        await vi.waitFor(() => expect(targetEditor?.whenSettledCalls).toBe(1));
        openDocumentRow(host, "other")?.click();
        await nextTick();
        if (targetEditor) {
            mocks.mermaidDiagrams.set(targetEditor.documentId(), [
                { label: "新文档图", source: "flowchart LR\\nX-->Y", svg: "<svg />" },
            ]);
        }
        settled.resolve();

        await vi.waitFor(() =>
            expect(host.textContent).toContain("Word 导出已取消：活动文档已切换"),
        );
        expect(mocks.saveDialog).not.toHaveBeenCalled();
        expect(mocks.invoke).not.toHaveBeenCalledWith(
            "export_document",
            expect.anything(),
        );
        expect(mocks.invoke).not.toHaveBeenCalledWith("save_mdx", expect.anything());
    });

    it("导出 PDF 在同一文档等待 Mermaid 时编辑会取消，避免混合版本", async () => {
        const host = await mountApp();
        mocks.milkdown?.emitUpdate(
            "# 导出前正文\n```mermaid\nflowchart TD\nA --> B\n```",
        );
        await nextTick();
        const targetEditor = mocks.milkdown;
        const settled = createDeferred<void>();
        if (targetEditor) {
            targetEditor.settlement = settled.promise;
            mocks.mermaidDiagrams.set(targetEditor.documentId(), [
                { label: "流程图", source: "flowchart TD\nA --> B", svg: "<svg />" },
            ]);
        }
        mocks.saveDialog.mockResolvedValueOnce("C:\\Exports\\draft.pdf");

        findButton(host, "导出 PDF").click();
        await vi.waitFor(() => expect(targetEditor?.whenSettledCalls).toBe(1));
        expect(host.querySelector(".status-bar")?.textContent).toContain("正在导出文档");
        targetEditor?.emitUpdate("# 导出后正文");
        await nextTick();
        settled.resolve();

        await vi.waitFor(() =>
            expect(host.textContent).toContain("PDF 导出已取消：文档内容已变更"),
        );
        expect(mocks.saveDialog).not.toHaveBeenCalled();
        expect(mocks.invoke).not.toHaveBeenCalledWith(
            "export_document",
            expect.anything(),
        );
    });

    it("导出 PDF 在 Mermaid 等待期间资源 revision 变更会取消", async () => {
        const host = await mountApp();
        mocks.milkdown?.emitUpdate("# 正文不变");
        await nextTick();
        const targetEditor = mocks.milkdown;
        const settled = createDeferred<void>();
        if (targetEditor) targetEditor.settlement = settled.promise;
        mocks.saveDialog.mockResolvedValueOnce("C:\\Exports\\resource-change.pdf");

        findButton(host, "导出 PDF").click();
        await vi.waitFor(() => expect(targetEditor?.whenSettledCalls).toBe(1));
        mocks.openDialog.mockResolvedValueOnce("C:\\files\\late.png");
        mocks.nextImportedResource = Promise.resolve({
            name: "assets/late.png",
            originalName: "late.png",
            mimeType: "image/png",
            size: 70,
            kind: "asset",
            base64: "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGBgAAAABQABpfZFQAAAAABJRU5ErkJggg==",
        });
        findButton(host, "导入图片或附件").click();
        await vi.waitFor(() => expect(URL.createObjectURL).toHaveBeenCalled());
        expect(editorValue(host, "milkdown")).toBe("# 正文不变");
        settled.resolve();

        await vi.waitFor(() =>
            expect(host.textContent).toContain("PDF 导出已取消：文档内容已变更"),
        );
        expect(mocks.saveDialog).not.toHaveBeenCalled();
        expect(mocks.invoke).not.toHaveBeenCalledWith(
            "export_document",
            expect.anything(),
        );
    });

    it.each([
        ["Word", "docx", "导出 Word", "C:\\Exports\\draft.docx"],
        ["PDF", "pdf", "导出 PDF", "C:\\Exports\\draft.pdf"],
    ] as const)(
        "导出 %s 会调用 export_document，并传递同一快照的完整请求",
        async (_label, format, action, destinationPath) => {
            const sourcePath = "C:\\notes\\export-source.mdx";
            const note = createNote(
                "# 已保存正文\n![图](assets/diagram.png)",
                sourcePath,
            );
            note.meta.assets = [
                {
                    id: "image-1",
                    originalName: "diagram.png",
                    storedName: "diagram.png",
                    path: "assets/diagram.png",
                    type: "image/png",
                    size: 70,
                    createdAt: "2026-08-10T00:00:00Z",
                },
            ];
            mocks.openedNotes.set(sourcePath, note);
            mocks.openDialog.mockResolvedValueOnce(sourcePath);
            mocks.saveDialog.mockResolvedValueOnce(destinationPath);
            const host = await mountApp();
            findButton(host, "打开文件").click();
            await vi.waitFor(() =>
                expect(mocks.invoke).toHaveBeenCalledWith("read_asset", {
                    path: sourcePath,
                    assetName: "assets/diagram.png",
                }),
            );
            mocks.milkdown?.emitUpdate(
                "# 未保存正文\n![图](assets/diagram.png)\n```mermaid\nflowchart TD\nA --> B\n```",
            );
            await nextTick();
            const targetEditor = mocks.milkdown;
            if (targetEditor) {
                mocks.mermaidDiagrams.set(targetEditor.documentId(), [
                    { label: "流程图", source: "flowchart TD\nA --> B", svg: "<svg />" },
                ]);
            }

            findButton(host, action).click();

            await vi.waitFor(() =>
                expect(mocks.invoke).toHaveBeenCalledWith(
                    "export_document",
                    expect.objectContaining({
                        request: expect.objectContaining({
                            destinationPath,
                            format,
                            markdown:
                                "# 未保存正文\n![图](assets/diagram.png)\n```mermaid\nflowchart TD\nA --> B\n```",
                            resources: [
                                expect.objectContaining({
                                    name: "assets/diagram.png",
                                    size: 70,
                                    base64: "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGBgAAAABQABpfZFQAAAAABJRU5ErkJggg==",
                                }),
                            ],
                            mermaidDiagrams: [
                                {
                                    source: "flowchart TD\nA --> B",
                                    pngBase64:
                                        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGBgAAAABQABpfZFQAAAAABJRU5ErkJggg==",
                                },
                            ],
                        }),
                    }),
                ),
            );
            expect(
                mocks.invoke.mock.calls.some(
                    ([command]) => command === "save_mdx" || command === "save_mdx_as",
                ),
            ).toBe(false);
        },
    );

    it("导出大 Base64 资源时不序列化资源快照进行 revision 比较", async () => {
        const sourcePath = "C:\\notes\\large-resource.mdx";
        const largeBase64 = "A".repeat(4 * 1024 * 1024);
        const note = createNote("![图](assets/large.png)", sourcePath);
        note.meta.assets = [
            {
                id: "large-image",
                originalName: "large.png",
                storedName: "large.png",
                path: "assets/large.png",
                type: "image/png",
                size: largeBase64.length,
                createdAt: "2026-08-10T00:00:00Z",
            },
        ];
        mocks.assetBase64 = largeBase64;
        mocks.openedNotes.set(sourcePath, note);
        mocks.openDialog.mockResolvedValueOnce(sourcePath);
        mocks.saveDialog.mockResolvedValueOnce("C:\\Exports\\large.pdf");
        const host = await mountApp();
        findButton(host, "打开文件").click();
        await vi.waitFor(() =>
            expect(mocks.invoke).toHaveBeenCalledWith("read_asset", {
                path: sourcePath,
                assetName: "assets/large.png",
            }),
        );
        const stringify = vi.spyOn(JSON, "stringify");

        findButton(host, "导出 PDF").click();

        await vi.waitFor(() =>
            expect(mocks.invoke).toHaveBeenCalledWith(
                "export_document",
                expect.anything(),
            ),
        );
        expect(
            stringify.mock.calls.some(
                ([value]) =>
                    Array.isArray(value) &&
                    value.some(
                        (resource) =>
                            typeof resource === "object" &&
                            resource !== null &&
                            (resource as { base64?: string }).base64 === largeBase64,
                    ),
            ),
        ).toBe(false);
        stringify.mockRestore();
    });

    it("Markdown 导出等待目标保存时切换文档仍导出原目标路径", async () => {
        const pathA = "C:\\notes\\a.mdx";
        const pathB = "C:\\notes\\b.mdx";
        mocks.openedNotes.set(pathA, createNote("# A", pathA));
        mocks.openedNotes.set(pathB, createNote("# B", pathB));
        mocks.openDialog.mockResolvedValueOnce([pathA, pathB]);
        const host = await mountApp();
        findButton(host, "打开文件").click();
        await vi.waitFor(() =>
            expect(host.querySelector(".menu-document-name")?.textContent).toContain("b"),
        );
        openDocumentRow(host, "a")?.click();
        await nextTick();
        mocks.milkdown?.emitUpdate("# A changed");
        await nextTick();

        const pendingSave = createDeferred<MdxNote>();
        mocks.nextSave = pendingSave.promise;
        findButton(host, "导出 Markdown").click();
        await vi.waitFor(() =>
            expect(mocks.invoke.mock.calls.some(([name]) => name === "save_mdx")).toBe(
                true,
            ),
        );
        openDocumentRow(host, "b")?.click();
        await nextTick();
        pendingSave.resolve(createNote("# A changed", pathA));

        await vi.waitFor(() =>
            expect(mocks.invoke).toHaveBeenCalledWith("export_markdown", {
                sourcePath: pathA,
                destinationPath: "C:\\notes\\saved.mdx",
            }),
        );
    });

    it("PDF 等待目标编辑器就绪时切换文档会取消而不打印新活动文档", async () => {
        const pathA = "C:\\notes\\pdf-a.mdx";
        const pathB = "C:\\notes\\pdf-b.mdx";
        mocks.openedNotes.set(pathA, createNote("# PDF A", pathA));
        mocks.openedNotes.set(pathB, createNote("# PDF B", pathB));
        mocks.openDialog.mockResolvedValueOnce([pathA, pathB]);
        const host = await mountApp();
        findButton(host, "打开文件").click();
        await vi.waitFor(() =>
            expect(host.querySelector(".menu-document-name")?.textContent).toContain(
                "pdf-b",
            ),
        );
        openDocumentRow(host, "pdf-a")?.click();
        await nextTick();
        const targetEditor = mocks.milkdown;
        const readiness = createDeferred<void>();
        if (targetEditor) targetEditor.readiness = readiness.promise;

        findButton(host, "打印").click();
        await vi.waitFor(() => expect(targetEditor?.whenReadyCalls).toBe(1));
        openDocumentRow(host, "pdf-b")?.click();
        await nextTick();
        readiness.resolve();
        await new Promise((resolve) => window.setTimeout(resolve, 0));
        await nextTick();

        expect(window.print).not.toHaveBeenCalled();
        expect(host.textContent).toContain("PDF 导出已取消");
    });

    it("打印期间用文档文件名作为标题且不注入额外正文标题", async () => {
        mocks.openedNote = createNote("## Markdown 中的标题", "C:\\notes\\项目计划.mdx");
        const host = await mountApp();
        findButton(host, "打开文件").click();
        await vi.waitFor(() =>
            expect(host.querySelector(".menu-document-name")?.textContent).toContain(
                "项目计划",
            ),
        );

        findButton(host, "打印").click();
        await vi.waitFor(() => expect(window.print).toHaveBeenCalledTimes(1));

        expect(mocks.printTitles).toEqual(["项目计划"]);
        expect(mocks.printSnapshots[0]).not.toContain("title-row");
        await nextTick();
        expect(document.title).toBe("项目计划 - 墨笺");
    });

    it("prevents concurrent exports, recovers from rejected readiness, and releases the print guard", async () => {
        mocks.openedNote = createNote("# 原文");
        const host = await mountApp();
        findButton(host, "打开文件").click();
        await vi.waitFor(() => expect(editorValue(host, "milkdown")).toBe("# 原文"));
        const editableMilkdown = mocks.milkdown;
        findButton(host, "垂直双栏").click();
        await nextTick();

        const deferred = createDeferred<void>();
        if (editableMilkdown) editableMilkdown.readiness = deferred.promise;
        findButton(host, "打印").click();
        findButton(host, "打印").click();
        await vi.waitFor(() => expect(editableMilkdown?.whenReadyCalls).toBe(1));
        expect(host.querySelector(".status-bar")?.textContent).toContain("正在准备打印");

        deferred.reject(new Error("Crepe 初始化失败"));
        await vi.waitFor(() => expect(host.textContent).toContain("Crepe 初始化失败"));
        expect(window.print).not.toHaveBeenCalled();
        await nextTick();
        expect(host.querySelectorAll(".source-editor-stub")).toHaveLength(1);
        expect(
            host.querySelector(".milkdown-editor-stub")?.getAttribute("data-readonly"),
        ).toBe("true");
        expect(host.textContent).not.toContain("未保存");

        if (editableMilkdown) editableMilkdown.readiness = Promise.resolve();
        findButton(host, "打印").click();
        await vi.waitFor(() => expect(window.print).toHaveBeenCalledTimes(1));
    });

    it("waits for the temporary WYSIWYG editor and ignores its normalization until printing ends", async () => {
        mocks.openedNote = createNote("# 原文");
        const host = await mountApp();
        findButton(host, "打开文件").click();
        await vi.waitFor(() => expect(editorValue(host, "milkdown")).toBe("# 原文"));
        findButton(host, "仅源码").click();
        await nextTick();

        const deferred = createDeferred<void>();
        if (mocks.milkdown) mocks.milkdown.readiness = deferred.promise;
        findButton(host, "打印").click();
        await vi.waitFor(() => expect(mocks.milkdown?.whenReadyCalls).toBe(1));

        expect(window.print).not.toHaveBeenCalled();
        mocks.milkdown?.emitUpdate("# Crepe 规范化后的内容");
        await nextTick();
        expect(host.textContent).not.toContain("未保存");

        deferred.resolve();
        await vi.waitFor(() => expect(window.print).toHaveBeenCalledTimes(1));
        await nextTick();
        expect(editorValue(host, "source")).toBe("# 原文");
        expect(host.textContent).not.toContain("未保存");
    });

    it("waits for deferred Mermaid preview settlement before opening the print dialog", async () => {
        const host = await mountApp();
        const mermaidSettlement = createDeferred<void>();
        if (mocks.milkdown) mocks.milkdown.settlement = mermaidSettlement.promise;

        findButton(host, "打印").click();
        await vi.waitFor(() => expect(mocks.milkdown?.whenSettledCalls).toBe(1));
        expect(window.print).not.toHaveBeenCalled();

        mermaidSettlement.resolve();
        await vi.waitFor(() => expect(window.print).toHaveBeenCalledTimes(1));
    });

    it.each([
        ["仅源码", false],
        ["垂直双栏", true],
    ])("从%s导出时临时使用单一可编辑 WYSIWYG，并在打印后恢复", async (mode, split) => {
        const host = await mountApp();
        findButton(host, mode).click();
        await nextTick();

        findButton(host, "打印").click();
        await vi.waitFor(() => expect(window.print).toHaveBeenCalledTimes(1));

        const printed = mocks.printSnapshots[0];
        expect((printed.match(/milkdown-editor-stub/g) ?? []).length).toBe(1);
        expect(printed).toContain("source-editor-stub");
        expect(printed).toMatch(
            /class="source-layout(?: split)?" style="display: none;"/,
        );
        expect(printed).toContain('data-readonly="false"');

        await nextTick();
        expect(host.querySelectorAll(".source-editor-stub")).toHaveLength(1);
        expect(host.querySelectorAll(".milkdown-editor-stub")).toHaveLength(
            split ? 2 : 1,
        );
        if (split) {
            expect(
                host
                    .querySelector(".milkdown-editor-stub")
                    ?.getAttribute("data-readonly"),
            ).toBe("true");
        }
        expect(host.textContent).not.toContain("未保存");
    });
});

describe("App 历史版本文档作用域", () => {
    it("切换文档后关闭历史面板并丢弃原文档的延迟列表响应", async () => {
        const pathA = "C:\\notes\\history-a.mdx";
        const pathB = "C:\\notes\\history-b.mdx";
        mocks.openedNotes.set(pathA, createNote("# History A", pathA));
        mocks.openedNotes.set(pathB, createNote("# History B", pathB));
        mocks.openDialog.mockResolvedValueOnce([pathA, pathB]);
        const pendingItems = createDeferred<HistoryListItem[]>();
        mocks.nextHistoryItems = pendingItems.promise;
        const host = await mountApp();
        findButton(host, "打开文件").click();
        await vi.waitFor(() =>
            expect(host.querySelector(".menu-document-name")?.textContent).toContain(
                "history-b",
            ),
        );
        openDocumentRow(host, "history-a")?.click();
        await nextTick();
        findButton(host, "历史版本").click();
        await vi.waitFor(() =>
            expect(mocks.invoke).toHaveBeenCalledWith("list_history", { path: pathA }),
        );

        openDocumentRow(host, "history-b")?.click();
        await nextTick();
        pendingItems.resolve([
            {
                name: "late.json",
                title: "A 的延迟历史",
                createdAt: "2026-08-02T00:00:00Z",
            },
        ]);
        await new Promise((resolve) => window.setTimeout(resolve, 0));
        await nextTick();

        expect(host.querySelector('[aria-labelledby="history-title"]')).toBeNull();
        expect(host.textContent).not.toContain("A 的延迟历史");
    });

    it("切换文档后丢弃原文档的延迟历史恢复响应", async () => {
        const pathA = "C:\\notes\\restore-a.mdx";
        const pathB = "C:\\notes\\restore-b.mdx";
        mocks.openedNotes.set(pathA, createNote("# Restore A", pathA));
        mocks.openedNotes.set(pathB, createNote("# Restore B", pathB));
        mocks.openDialog.mockResolvedValueOnce([pathA, pathB]);
        mocks.historyItems = [
            {
                name: "restore.json",
                title: "A 的历史",
                createdAt: "2026-08-02T00:00:00Z",
            },
        ];
        const pendingSnapshot = createDeferred<HistorySnapshot>();
        mocks.nextHistorySnapshot = pendingSnapshot.promise;
        const host = await mountApp();
        findButton(host, "打开文件").click();
        await vi.waitFor(() =>
            expect(host.querySelector(".menu-document-name")?.textContent).toContain(
                "restore-b",
            ),
        );
        const rowA = openDocumentRow(host, "restore-a");
        expect(rowA).toBeDefined();
        rowA?.click();
        await nextTick();
        findButton(host, "历史版本").click();
        await vi.waitFor(() => expect(host.textContent).toContain("A 的历史"));
        findButton(host, "预览与对比").click();
        await vi.waitFor(() =>
            expect(mocks.invoke).toHaveBeenCalledWith("read_history", {
                path: pathA,
                name: "restore.json",
            }),
        );

        const rowB = openDocumentRow(host, "restore-b");
        expect(rowB).toBeDefined();
        rowB?.click();
        await vi.waitFor(() =>
            expect(host.querySelector(".menu-document-name")?.textContent).toContain(
                "restore-b",
            ),
        );
        const restoredMeta = createMeta({ tags: ["不应应用"] });
        pendingSnapshot.resolve({
            title: "A 的历史",
            content: "# Late restored A",
            meta: restoredMeta,
            createdAt: "2026-08-02T00:00:00Z",
        });
        await new Promise((resolve) => window.setTimeout(resolve, 0));
        openDocumentRow(host, "restore-a")?.click();
        await vi.waitFor(() =>
            expect(host.querySelector(".menu-document-name")?.textContent).toContain(
                "restore-a",
            ),
        );

        expect(editorValue(host, "milkdown")).toBe("# Restore A");
        findButton(host, "保存").click();
        await vi.waitFor(() => {
            const saveCalls = mocks.invoke.mock.calls.filter(
                ([command]) => command === "save_mdx",
            );
            const saveCall = saveCalls[saveCalls.length - 1];
            expect(
                (saveCall?.[1] as { request: { meta: MdxMetadata } }).request.meta.tags,
            ).toEqual([]);
        });
    });

    it("恢复相同正文但不同元数据时标脏并保存历史元数据", async () => {
        const pathA = "C:\\notes\\metadata-history.mdx";
        mocks.openedNotes.set(pathA, createNote("# Same content", pathA));
        mocks.openDialog.mockResolvedValueOnce(pathA);
        mocks.historyItems = [
            {
                name: "metadata.json",
                title: "元数据历史",
                createdAt: "2026-08-02T00:00:00Z",
            },
        ];
        mocks.historySnapshot = {
            title: "元数据历史",
            content: "# Same content",
            meta: createMeta({ id: "history-meta", tags: ["历史标签"] }),
            createdAt: "2026-08-02T00:00:00Z",
        };
        const host = await mountApp();
        findButton(host, "打开文件").click();
        await vi.waitFor(() =>
            expect(host.querySelector(".menu-document-name")?.textContent).toContain(
                "metadata-history",
            ),
        );
        findButton(host, "历史版本").click();
        await vi.waitFor(() => expect(host.textContent).toContain("元数据历史"));
        findButton(host, "预览与对比").click();
        await vi.waitFor(() => expect(host.textContent).toContain("确认恢复此版本"));
        expect(
            host.querySelector(
                '[role="treeitem"][aria-current="page"] .workspace-status',
            ),
        ).toBeNull();
        findButton(host, "确认恢复此版本").click();

        await vi.waitFor(() =>
            expect(
                host.querySelector(
                    '[role="treeitem"][aria-current="page"] .workspace-status',
                )?.textContent,
            ).toBe("未保存"),
        );
        findButton(host, "保存").click();
        await vi.waitFor(() => {
            const saveCalls = mocks.invoke.mock.calls.filter(
                ([command]) => command === "save_mdx",
            );
            const saveCall = saveCalls[saveCalls.length - 1];
            expect(
                (saveCall?.[1] as { request: { meta: MdxMetadata } }).request.meta,
            ).toMatchObject({ id: "history-meta", tags: ["历史标签"] });
        });
    });
});
