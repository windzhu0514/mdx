/** @vitest-environment jsdom */

import { nextTick, ref } from "vue";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type {
    AgentBridgeStatus,
    AgentFrontendRequest,
    AgentFrontendResponse,
} from "../types/agent";
import { useAgentBridge } from "./useAgentBridge";
import { useDocumentSession, type OpenDocument } from "./useDocumentSession";

type PayloadEvent<T> = { payload: T };
type EventListener = (event: PayloadEvent<unknown>) => void | Promise<void>;
type WithoutDispatch<T> = T extends unknown
    ? Omit<T, "dispatchToken" | "operationGeneration">
    : never;
type FrontendRequestInput = WithoutDispatch<AgentFrontendRequest>;

const tauri = vi.hoisted(() => ({
    invoke: vi.fn(),
    listeners: new Map<string, EventListener>(),
    unlisteners: new Map<string, ReturnType<typeof vi.fn>>(),
}));

vi.mock("@tauri-apps/api/core", () => ({ invoke: tauri.invoke }));
vi.mock("@tauri-apps/api/event", () => ({
    listen: vi.fn(async (name: string, listener: EventListener) => {
        tauri.listeners.set(name, listener);
        const unlisten = vi.fn(() => tauri.listeners.delete(name));
        tauri.unlisteners.set(name, unlisten);
        return unlisten;
    }),
}));

const disabledStatus: AgentBridgeStatus = {
    enabled: false,
    listening: false,
    connectedClients: 0,
    watcherClients: 0,
    cliPath: null,
    protocolVersion: 1,
    lastError: null,
};

const enabledStatus: AgentBridgeStatus = {
    ...disabledStatus,
    enabled: true,
    listening: true,
    cliPath: "C:\\Program Files\\Mora\\mora-cli.exe",
};

function completeResponses() {
    return tauri.invoke.mock.calls
        .filter(([command]) => command === "complete_agent_request")
        .map(([, args]) => (args as { response: AgentFrontendResponse }).response);
}

let dispatchSequence = 0;

async function request(
    payload: FrontendRequestInput,
    operationGeneration = 1,
    dispatchToken = `dispatch-${++dispatchSequence}`,
) {
    const listener = tauri.listeners.get("mora://agent-request");
    if (!listener) throw new Error("Agent request listener was not registered");
    await listener({
        payload: {
            ...payload,
            dispatchToken,
            operationGeneration,
        },
    });
    return dispatchToken;
}

async function waitForBridge() {
    await vi.waitFor(() => {
        expect(tauri.listeners.has("mora://agent-request")).toBe(true);
    });
}

describe("useAgentBridge", () => {
    beforeEach(() => {
        tauri.invoke.mockReset();
        tauri.listeners.clear();
        tauri.unlisteners.clear();
        dispatchSequence = 0;
        tauri.invoke.mockImplementation(async (command: string, args?: unknown) => {
            if (command === "get_agent_bridge_status") return disabledStatus;
            if (command === "set_agent_access_enabled") {
                return (args as { enabled: boolean }).enabled
                    ? enabledStatus
                    : disabledStatus;
            }
            return undefined;
        });
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it("asks for a save location without requiring an MDX conversion", async () => {
        const session = useDocumentSession(false);
        const runtime = session.newDocument();
        const bridge = useAgentBridge({
            desktop: true,
            enabled: ref(true),
            session,
            saveDocument: vi.fn().mockRejectedValue({ code: "SAVE_AS_REQUIRED" }),
            onMutation: vi.fn(),
        });
        await waitForBridge();
        await request({
            requestId: "req-location",
            method: "saveDocument",
            params: { documentId: runtime.id, baseLiveRevision: runtime.liveRevision },
        });
        expect(completeResponses()).toContainEqual(
            expect.objectContaining({
                error: expect.objectContaining({
                    code: "SAVE_AS_REQUIRED",
                    message: "请先在 墨笺 中保存文档并指定文件位置。",
                }),
            }),
        );
        bridge.dispose();
    });

    it("reads the current unsaved canonical document content", async () => {
        const session = useDocumentSession(false);
        const runtime = session.newDocument();
        session.updateContent(runtime.id, "unsaved");
        const bridge = useAgentBridge({
            desktop: true,
            enabled: ref(true),
            session,
            saveDocument:
                vi.fn<(id: string, revision: string) => Promise<OpenDocument>>(),
            onMutation: vi.fn(),
        });
        await waitForBridge();

        const dispatchToken = await request({
            requestId: "req-1",
            method: "readDocument",
            params: { documentId: runtime.id },
        });

        expect(completeResponses()).toContainEqual(
            expect.objectContaining({
                requestId: "req-1",
                dispatchToken,
                operationGeneration: 1,
                result: expect.objectContaining({ content: "unsaved" }),
            }),
        );
        bridge.dispose();
    });

    it("guards replacements with live revisions and reports mutations", async () => {
        const session = useDocumentSession(false);
        const runtime = session.newDocument();
        const staleRevision = runtime.liveRevision;
        session.updateContent(runtime.id, "newer editor content");
        const onMutation = vi.fn();
        const bridge = useAgentBridge({
            desktop: true,
            enabled: ref(true),
            session,
            saveDocument:
                vi.fn<(id: string, revision: string) => Promise<OpenDocument>>(),
            onMutation,
        });
        await waitForBridge();

        await request({
            requestId: "req-stale",
            method: "replaceDocument",
            params: {
                documentId: runtime.id,
                baseLiveRevision: staleRevision,
                content: "must not win",
            },
        });
        const currentRevision = runtime.liveRevision;
        await request({
            requestId: "req-current",
            method: "replaceDocument",
            params: {
                documentId: runtime.id,
                baseLiveRevision: currentRevision,
                content: "agent content",
            },
        });

        expect(completeResponses()).toContainEqual(
            expect.objectContaining({
                requestId: "req-stale",
                error: expect.objectContaining({ code: "REVISION_CONFLICT" }),
            }),
        );
        expect(runtime.content).toBe("agent content");
        expect(onMutation).toHaveBeenCalledWith(runtime.id);
        bridge.dispose();
    });

    it("lists open tabs and folders, and reads the background tab's outline and section", async () => {
        const session = useDocumentSession(false);
        const background = session.newDocument();
        session.updateContent(background.id, "# First\n\nSection body\n\n## Next\nOther");
        const active = session.newDocument();
        session.folders.value = [
            {
                path: "C:/notes",
                name: "notes",
                unavailable: false,
                error: null,
                entries: [],
                entryCount: 0,
                truncated: false,
                index: {
                    discovered: 0,
                    indexed: 0,
                    unchanged: 0,
                    removed: 0,
                    failed: [],
                    truncated: false,
                },
            },
        ];
        const bridge = useAgentBridge({
            desktop: true,
            enabled: ref(true),
            session,
            saveDocument: vi.fn(),
            onMutation: vi.fn(),
            getSelection: () => ({ content: "selected", format: "text" }),
        });
        await waitForBridge();
        await request({ requestId: "workspace", method: "listWorkspace", params: {} });
        await request({
            requestId: "outline",
            method: "readDocument",
            params: { documentId: background.id, view: "outline" },
        });
        await request({
            requestId: "section",
            method: "readDocument",
            params: {
                documentId: background.id,
                view: "section",
                sectionId: 0,
                baseLiveRevision: background.liveRevision,
            },
        });
        await request({
            requestId: "active-selection",
            method: "readDocument",
            params: { documentId: active.id, view: "selection" },
        });
        await request({
            requestId: "background-selection",
            method: "readDocument",
            params: { documentId: background.id, view: "selection" },
        });

        expect(completeResponses()).toMatchObject([
            {
                result: {
                    documents: [
                        { id: background.id, active: false },
                        { id: active.id, active: true },
                    ],
                    folders: [{ name: "notes", path: "C:/notes", unavailable: false }],
                },
            },
            {
                result: {
                    view: "outline",
                    headings: [
                        { id: 0, level: 1, text: "First" },
                        { level: 2, text: "Next" },
                    ],
                },
            },
            { result: { view: "section", content: "\nSection body\n\n" } },
            { result: { view: "selection", content: "selected", format: "text" } },
            { error: { code: "DOCUMENT_NOT_ACTIVE" } },
        ]);
        bridge.dispose();
    });

    it("stages, rejects and accepts edits without switching tabs, and rechecks the revision", async () => {
        const session = useDocumentSession(false);
        const target = session.newDocument();
        const original = "# Target\n\nOld text\n\n# Other\nKeep\n";
        session.updateContent(target.id, original);
        const active = session.newDocument();
        const saveDocument = vi.fn();
        const onMutation = vi.fn();
        const bridge = useAgentBridge({
            desktop: true,
            enabled: ref(true),
            session,
            saveDocument,
            onMutation,
        });
        await waitForBridge();

        const propose = (id: string) =>
            request({
                requestId: id,
                method: "proposeSectionEdit",
                params: {
                    documentId: target.id,
                    sectionId: 0,
                    baseLiveRevision: target.liveRevision,
                    edit: {
                        operation: "replace",
                        oldText: "Old text",
                        newText: "New text",
                    },
                },
            });
        const revision = target.liveRevision;
        await propose("reject");
        expect(completeResponses()[0]).toMatchObject({
            result: { status: "pendingReview" },
        });
        expect(target.content).toBe(original);
        expect(target.liveRevision).toBe(revision);
        expect(saveDocument).not.toHaveBeenCalled();
        expect(onMutation).not.toHaveBeenCalled();
        await propose("busy");
        expect(completeResponses()[1]).toMatchObject({
            error: { code: "REVIEW_PENDING" },
        });
        bridge.dismissReview(bridge.pendingReview.value!.proposalId);
        expect(target.content).toBe(original);
        expect(bridge.pendingReview.value).toBeNull();

        await propose("stale");
        session.updateContent(target.id, original + "Manual edit\n");
        const staleId = bridge.pendingReview.value!.proposalId;
        expect(bridge.acceptReview(staleId)).toMatchObject({ code: "REVISION_CONFLICT" });
        expect(target.content).toBe(original + "Manual edit\n");
        bridge.dismissReview(staleId);

        await propose("accept");
        expect(
            bridge.acceptReview(bridge.pendingReview.value!.proposalId),
        ).toBeUndefined();
        expect(target.content).toBe(
            original.replace("Old text", "New text") + "Manual edit\n",
        );
        expect(session.activeDocument.value?.id).toBe(active.id);
        expect(bridge.pendingReview.value).toBeNull();
        expect(onMutation).toHaveBeenCalledExactlyOnceWith(target.id);
        expect(saveDocument).not.toHaveBeenCalled();
        bridge.dispose();
    });

    it("maps non-interactive external save conflicts to DISK_CONFLICT", async () => {
        const session = useDocumentSession(false);
        const runtime = session.newDocument();
        const saveDocument = vi
            .fn<(id: string, revision: string) => Promise<OpenDocument>>()
            .mockRejectedValue({ code: "EXTERNAL_CONFLICT", documentId: runtime.id });
        const bridge = useAgentBridge({
            desktop: true,
            enabled: ref(true),
            session,
            saveDocument,
            onMutation: vi.fn(),
        });
        await waitForBridge();

        await request({
            requestId: "req-save",
            method: "saveDocument",
            params: {
                documentId: runtime.id,
                baseLiveRevision: runtime.liveRevision,
            },
        });

        expect(saveDocument).toHaveBeenCalledWith(runtime.id, runtime.liveRevision);
        expect(completeResponses()).toContainEqual(
            expect.objectContaining({
                requestId: "req-save",
                error: expect.objectContaining({ code: "DISK_CONFLICT" }),
            }),
        );
        bridge.dispose();
    });

    it("rejects an invalidated queued write before it can save", async () => {
        const session = useDocumentSession(false);
        const runtime = session.newDocument();
        const saveDocument = vi
            .fn<(id: string, revision: string) => Promise<OpenDocument>>()
            .mockResolvedValue(runtime);
        const bridge = useAgentBridge({
            desktop: true,
            enabled: ref(true),
            session,
            saveDocument,
            onMutation: vi.fn(),
        });
        await waitForBridge();
        await vi.waitFor(() => {
            expect(tauri.listeners.has("mora://agent-dispatch-invalidated")).toBe(true);
        });
        const invalidate = tauri.listeners.get("mora://agent-dispatch-invalidated")!;
        await invalidate({ payload: { operationGeneration: 2 } });

        const dispatchToken = await request(
            {
                requestId: "queued-save",
                method: "saveDocument",
                params: {
                    documentId: runtime.id,
                    baseLiveRevision: runtime.liveRevision,
                },
            },
            1,
            "dispatch-queued-save",
        );

        expect(saveDocument).not.toHaveBeenCalled();
        expect(completeResponses()).toContainEqual(
            expect.objectContaining({
                requestId: "queued-save",
                dispatchToken,
                operationGeneration: 1,
                error: expect.objectContaining({ code: "AGENT_ACCESS_DISABLED" }),
            }),
        );
        bridge.dispose();
    });

    it("queries and conservatively stops after a failed start with unknown status", async () => {
        let statusReads = 0;
        let stopCalls = 0;
        tauri.invoke.mockImplementation(async (command: string, args?: unknown) => {
            if (command === "get_agent_bridge_status") {
                statusReads += 1;
                if (statusReads === 1) return disabledStatus;
                throw { message: "status unavailable" };
            }
            if (
                command === "set_agent_access_enabled" &&
                (args as { enabled: boolean }).enabled
            ) {
                throw { message: "start result lost" };
            }
            if (command === "set_agent_access_enabled") {
                stopCalls += 1;
                return disabledStatus;
            }
            return undefined;
        });
        const bridge = useAgentBridge({
            desktop: true,
            enabled: ref(true),
            session: useDocumentSession(false),
            saveDocument:
                vi.fn<(id: string, revision: string) => Promise<OpenDocument>>(),
            onMutation: vi.fn(),
        });

        await vi.waitFor(() => expect(stopCalls).toBe(1));

        expect(statusReads).toBe(2);
        expect(bridge.status.value.enabled).toBe(false);
        expect(bridge.status.value.lastError).toContain("start result lost");
        bridge.dispose();
    });

    it("conservatively stops a runtime when reload cannot query initial status", async () => {
        let stopCalls = 0;
        tauri.invoke.mockImplementation(async (command: string, args?: unknown) => {
            if (command === "get_agent_bridge_status") {
                throw { message: "status unavailable after reload" };
            }
            if (
                command === "set_agent_access_enabled" &&
                !(args as { enabled: boolean }).enabled
            ) {
                stopCalls += 1;
                return disabledStatus;
            }
            return undefined;
        });
        const bridge = useAgentBridge({
            desktop: true,
            enabled: ref(false),
            session: useDocumentSession(false),
            saveDocument:
                vi.fn<(id: string, revision: string) => Promise<OpenDocument>>(),
            onMutation: vi.fn(),
        });

        await vi.waitFor(() => expect(stopCalls).toBe(1));

        expect(bridge.status.value.lastError).toContain(
            "status unavailable after reload",
        );
        bridge.dispose();
    });

    it("retries a conservative stop on dispose while lifecycle remains unknown", async () => {
        let stopCalls = 0;
        tauri.invoke.mockImplementation(async (command: string, args?: unknown) => {
            if (command === "get_agent_bridge_status") {
                throw { message: "status unavailable" };
            }
            if (
                command === "set_agent_access_enabled" &&
                !(args as { enabled: boolean }).enabled
            ) {
                stopCalls += 1;
                throw { message: "stop unavailable" };
            }
            return undefined;
        });
        const bridge = useAgentBridge({
            desktop: true,
            enabled: ref(false),
            session: useDocumentSession(false),
            saveDocument:
                vi.fn<(id: string, revision: string) => Promise<OpenDocument>>(),
            onMutation: vi.fn(),
        });
        await vi.waitFor(() => expect(stopCalls).toBe(1));

        bridge.dispose();

        await vi.waitFor(() => expect(stopCalls).toBe(3));
    });

    it("stops an enabled bridge and unregisters listeners on disable and dispose", async () => {
        const enabled = ref(true);
        const session = useDocumentSession(false);
        const bridge = useAgentBridge({
            desktop: true,
            enabled,
            session,
            saveDocument:
                vi.fn<(id: string, revision: string) => Promise<OpenDocument>>(),
            onMutation: vi.fn(),
        });
        await waitForBridge();

        enabled.value = false;
        await nextTick();
        await vi.waitFor(() => {
            expect(tauri.invoke).toHaveBeenCalledWith("set_agent_access_enabled", {
                enabled: false,
            });
        });
        bridge.dispose();

        expect(tauri.unlisteners.get("mora://agent-request")).toHaveBeenCalledTimes(1);
        expect(tauri.unlisteners.get("mora://agent-status")).toHaveBeenCalledTimes(1);
    });

    it("stops a bridge whose startup completes after dispose", async () => {
        const startGate: {
            resolve?: (status: AgentBridgeStatus) => void;
        } = {};
        tauri.invoke.mockImplementation(async (command: string, args?: unknown) => {
            if (command === "get_agent_bridge_status") return disabledStatus;
            if (
                command === "set_agent_access_enabled" &&
                (args as { enabled: boolean }).enabled
            ) {
                return new Promise<AgentBridgeStatus>((resolve) => {
                    startGate.resolve = resolve;
                });
            }
            if (command === "set_agent_access_enabled") return disabledStatus;
            return undefined;
        });
        const session = useDocumentSession(false);
        const bridge = useAgentBridge({
            desktop: true,
            enabled: ref(true),
            session,
            saveDocument:
                vi.fn<(id: string, revision: string) => Promise<OpenDocument>>(),
            onMutation: vi.fn(),
        });
        await waitForBridge();
        await vi.waitFor(() => expect(startGate.resolve).toBeTypeOf("function"));

        bridge.dispose();
        if (!startGate.resolve) throw new Error("Agent bridge startup did not begin");
        startGate.resolve(enabledStatus);

        await vi.waitFor(() => {
            expect(tauri.invoke).toHaveBeenCalledWith("set_agent_access_enabled", {
                enabled: false,
            });
        });
    });

    it("keeps the request listener until dispose stop drains a racing write", async () => {
        const stopGate: { resolve?: (status: AgentBridgeStatus) => void } = {};
        tauri.invoke.mockImplementation(async (command: string, args?: unknown) => {
            if (command === "get_agent_bridge_status") return disabledStatus;
            if (
                command === "set_agent_access_enabled" &&
                (args as { enabled: boolean }).enabled
            ) {
                return enabledStatus;
            }
            if (command === "set_agent_access_enabled") {
                return new Promise<AgentBridgeStatus>((resolve) => {
                    stopGate.resolve = resolve;
                });
            }
            return undefined;
        });
        const session = useDocumentSession(false);
        const runtime = session.newDocument();
        const saveDocument =
            vi.fn<(id: string, revision: string) => Promise<OpenDocument>>();
        const bridge = useAgentBridge({
            desktop: true,
            enabled: ref(true),
            session,
            saveDocument,
            onMutation: vi.fn(),
        });
        await waitForBridge();
        await vi.waitFor(() => expect(bridge.status.value.enabled).toBe(true));

        bridge.dispose();
        await vi.waitFor(() => expect(stopGate.resolve).toBeTypeOf("function"));
        const dispatchToken = await request(
            {
                requestId: "dispose-race-save",
                method: "saveDocument",
                params: {
                    documentId: runtime.id,
                    baseLiveRevision: runtime.liveRevision,
                },
            },
            1,
            "dispose-race-token",
        );

        expect(saveDocument).not.toHaveBeenCalled();
        expect(completeResponses()).toContainEqual({
            requestId: "dispose-race-save",
            dispatchToken,
            operationGeneration: 1,
            error: {
                code: "AGENT_ACCESS_DISABLED",
                message: "本地 Agent 接入已关闭。",
            },
        });
        expect(tauri.unlisteners.get("mora://agent-request")).not.toHaveBeenCalled();

        stopGate.resolve?.(disabledStatus);
        await vi.waitFor(() => {
            expect(tauri.unlisteners.get("mora://agent-request")).toHaveBeenCalledTimes(
                1,
            );
            expect(tauri.unlisteners.get("mora://agent-status")).toHaveBeenCalledTimes(1);
            expect(
                tauri.unlisteners.get("mora://agent-dispatch-invalidated"),
            ).toHaveBeenCalledTimes(1);
        });
    });

    it("retries an unknown dispose stop and cleans listeners exactly once", async () => {
        let statusReads = 0;
        let stopCalls = 0;
        tauri.invoke.mockImplementation(async (command: string, args?: unknown) => {
            if (command === "get_agent_bridge_status") {
                statusReads += 1;
                if (statusReads === 1) return disabledStatus;
                throw { message: "dispose status unknown" };
            }
            if (
                command === "set_agent_access_enabled" &&
                (args as { enabled: boolean }).enabled
            ) {
                return enabledStatus;
            }
            if (command === "set_agent_access_enabled") {
                stopCalls += 1;
                throw { message: "dispose stop failed" };
            }
            return undefined;
        });
        const bridge = useAgentBridge({
            desktop: true,
            enabled: ref(true),
            session: useDocumentSession(false),
            saveDocument:
                vi.fn<(id: string, revision: string) => Promise<OpenDocument>>(),
            onMutation: vi.fn(),
        });
        await waitForBridge();
        await vi.waitFor(() => expect(bridge.status.value.enabled).toBe(true));

        bridge.dispose();
        bridge.dispose();

        await vi.waitFor(() => expect(stopCalls).toBe(2));
        expect(statusReads).toBe(2);
        expect(tauri.unlisteners.get("mora://agent-request")).toHaveBeenCalledTimes(1);
        expect(tauri.unlisteners.get("mora://agent-status")).toHaveBeenCalledTimes(1);
        expect(
            tauri.unlisteners.get("mora://agent-dispatch-invalidated"),
        ).toHaveBeenCalledTimes(1);
    });

    it("bounds unresolved dispose cleanup before releasing listeners", async () => {
        const timeoutControllers: AbortController[] = [];
        const timeoutSpy = vi.spyOn(AbortSignal, "timeout").mockImplementation(() => {
            const controller = new AbortController();
            timeoutControllers.push(controller);
            return controller.signal;
        });
        let statusReads = 0;
        let stopCalls = 0;
        tauri.invoke.mockImplementation(async (command: string, args?: unknown) => {
            if (command === "get_agent_bridge_status") {
                statusReads += 1;
                if (statusReads === 1) return disabledStatus;
                return new Promise<AgentBridgeStatus>(() => undefined);
            }
            if (
                command === "set_agent_access_enabled" &&
                (args as { enabled: boolean }).enabled
            ) {
                return enabledStatus;
            }
            if (command === "set_agent_access_enabled") {
                stopCalls += 1;
                return new Promise<AgentBridgeStatus>(() => undefined);
            }
            return undefined;
        });
        const bridge = useAgentBridge({
            desktop: true,
            enabled: ref(true),
            session: useDocumentSession(false),
            saveDocument:
                vi.fn<(id: string, revision: string) => Promise<OpenDocument>>(),
            onMutation: vi.fn(),
        });
        try {
            await waitForBridge();
            await vi.waitFor(() => expect(bridge.status.value.enabled).toBe(true));

            bridge.dispose();
            await vi.waitFor(() => expect(stopCalls).toBe(1));
            expect(tauri.unlisteners.get("mora://agent-request")).not.toHaveBeenCalled();
            timeoutControllers[timeoutControllers.length - 1]?.abort();

            await vi.waitFor(() => expect(statusReads).toBe(2));
            timeoutControllers[timeoutControllers.length - 1]?.abort();
            await vi.waitFor(() => expect(stopCalls).toBe(2));
            timeoutControllers[timeoutControllers.length - 1]?.abort();

            await vi.waitFor(() => {
                expect(
                    tauri.unlisteners.get("mora://agent-request"),
                ).toHaveBeenCalledTimes(1);
                expect(
                    tauri.unlisteners.get("mora://agent-status"),
                ).toHaveBeenCalledTimes(1);
                expect(
                    tauri.unlisteners.get("mora://agent-dispatch-invalidated"),
                ).toHaveBeenCalledTimes(1);
            });
        } finally {
            timeoutSpy.mockRestore();
            bridge.dispose();
        }
    });

    it("unregisters listeners when initial bridge status loading fails", async () => {
        tauri.invoke.mockImplementation(async (command: string) => {
            if (command === "get_agent_bridge_status") {
                throw { message: "status unavailable" };
            }
            return disabledStatus;
        });
        const session = useDocumentSession(false);
        const bridge = useAgentBridge({
            desktop: true,
            enabled: ref(false),
            session,
            saveDocument:
                vi.fn<(id: string, revision: string) => Promise<OpenDocument>>(),
            onMutation: vi.fn(),
        });
        await vi.waitFor(() => {
            expect(bridge.status.value.lastError).toBe("status unavailable");
        });

        bridge.dispose();

        await vi.waitFor(() => {
            expect(tauri.unlisteners.get("mora://agent-request")).toHaveBeenCalledTimes(
                1,
            );
            expect(tauri.unlisteners.get("mora://agent-status")).toHaveBeenCalledTimes(1);
            expect(
                tauri.unlisteners.get("mora://agent-dispatch-invalidated"),
            ).toHaveBeenCalledTimes(1);
        });
    });

    it("cleans initialized listeners when status fails and the first conservative stop hangs", async () => {
        const timeoutControllers: AbortController[] = [];
        const timeoutSpy = vi.spyOn(AbortSignal, "timeout").mockImplementation(() => {
            const controller = new AbortController();
            timeoutControllers.push(controller);
            return controller.signal;
        });
        let stopCalls = 0;
        tauri.invoke.mockImplementation(async (command: string, args?: unknown) => {
            if (command === "get_agent_bridge_status") {
                throw { message: "status unavailable" };
            }
            if (
                command === "set_agent_access_enabled" &&
                !(args as { enabled: boolean }).enabled
            ) {
                stopCalls += 1;
                if (stopCalls === 1) {
                    return new Promise<AgentBridgeStatus>(() => undefined);
                }
                return disabledStatus;
            }
            return undefined;
        });
        const saveDocument =
            vi.fn<(id: string, revision: string) => Promise<OpenDocument>>();
        const bridge = useAgentBridge({
            desktop: true,
            enabled: ref(false),
            session: useDocumentSession(false),
            saveDocument,
            onMutation: vi.fn(),
        });
        try {
            await vi.waitFor(() => {
                expect(tauri.listeners.size).toBe(3);
                expect(stopCalls).toBe(1);
            });

            bridge.dispose();
            bridge.dispose();
            await vi.waitFor(() => expect(timeoutControllers.length).toBeGreaterThan(0));
            timeoutControllers[timeoutControllers.length - 1]?.abort();

            await vi.waitFor(() => expect(stopCalls).toBe(2));
            await vi.waitFor(() => {
                expect(
                    tauri.unlisteners.get("mora://agent-request"),
                ).toHaveBeenCalledTimes(1);
                expect(
                    tauri.unlisteners.get("mora://agent-status"),
                ).toHaveBeenCalledTimes(1);
                expect(
                    tauri.unlisteners.get("mora://agent-dispatch-invalidated"),
                ).toHaveBeenCalledTimes(1);
            });
            expect(tauri.listeners.size).toBe(0);

            const responsesBefore = completeResponses().length;
            const oldListener = tauri.listeners.get("mora://agent-request");
            await oldListener?.({
                payload: {
                    requestId: "disposed-request",
                    dispatchToken: "disposed-dispatch",
                    operationGeneration: 1,
                    method: "saveDocument",
                    params: { documentId: "missing", baseLiveRevision: "stale" },
                },
            });
            expect(saveDocument).not.toHaveBeenCalled();
            expect(completeResponses()).toHaveLength(responsesBefore);
        } finally {
            timeoutSpy.mockRestore();
            bridge.dispose();
        }
    });

    it("tracks active takeover state across requests, pending reviews, and disable transitions", async () => {
        const session = useDocumentSession(false);
        const runtime = session.newDocument();
        session.updateContent(runtime.id, "# Title\n\nBody\n");
        const enabled = ref(true);
        const bridge = useAgentBridge({
            desktop: true,
            enabled,
            session,
            saveDocument: vi.fn(),
            onMutation: vi.fn(),
        });

        try {
            await waitForBridge();
            expect(bridge.active.value).toBe(false);

            vi.useFakeTimers({ shouldAdvanceTime: false });

            await request({
                requestId: "active-list-1",
                method: "listDocuments",
                params: {},
            });
            expect(bridge.active.value).toBe(true);

            vi.advanceTimersByTime(4_000);
            expect(bridge.active.value).toBe(true);

            await request({
                requestId: "active-list-2",
                method: "listDocuments",
                params: {},
            });
            vi.advanceTimersByTime(5_999);
            expect(bridge.active.value).toBe(true);
            vi.advanceTimersByTime(1);
            expect(bridge.active.value).toBe(false);

            await request({
                requestId: "active-propose-dismiss",
                method: "proposeSectionEdit",
                params: {
                    documentId: runtime.id,
                    sectionId: 0,
                    baseLiveRevision: runtime.liveRevision,
                    edit: { operation: "replace", oldText: "Body", newText: "Updated" },
                },
            });
            expect(bridge.pendingReview.value).not.toBeNull();
            expect(bridge.active.value).toBe(true);

            vi.advanceTimersByTime(10_000);
            expect(bridge.active.value).toBe(true);

            bridge.dismissReview(bridge.pendingReview.value!.proposalId);
            expect(bridge.active.value).toBe(false);

            await request({
                requestId: "active-propose-accept",
                method: "proposeSectionEdit",
                params: {
                    documentId: runtime.id,
                    sectionId: 0,
                    baseLiveRevision: runtime.liveRevision,
                    edit: { operation: "replace", oldText: "Body", newText: "Accepted" },
                },
            });
            expect(bridge.active.value).toBe(true);
            expect(
                bridge.acceptReview(bridge.pendingReview.value!.proposalId),
            ).toBeUndefined();
            expect(bridge.active.value).toBe(false);

            await request({
                requestId: "active-propose-disable",
                method: "proposeSectionEdit",
                params: {
                    documentId: runtime.id,
                    sectionId: 0,
                    baseLiveRevision: runtime.liveRevision,
                    edit: {
                        operation: "replace",
                        oldText: "Accepted",
                        newText: "Blocked",
                    },
                },
            });
            expect(bridge.active.value).toBe(true);

            enabled.value = false;
            await nextTick();
            expect(bridge.active.value).toBe(false);

            await request({
                requestId: "active-while-disabled",
                method: "listDocuments",
                params: {},
            });
            expect(bridge.active.value).toBe(false);
        } finally {
            bridge.dispose();
        }
    });
});
