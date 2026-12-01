import { t } from "../i18n";
import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { computed, readonly, ref, shallowRef, watch, type Ref } from "vue";

import type {
    AgentBridgeStatus,
    AgentDocumentEvent,
    AgentDocumentSnapshot,
    AgentDocumentSummary,
    AgentErrorCode,
    AgentFrontendError,
    AgentFrontendRequest,
    AgentFrontendResponse,
    AgentSectionEditParams,
    AgentSelection,
} from "../types/agent";
import {
    markdownSections,
    prepareSectionEdit,
    sectionById,
} from "../utils/agentMarkdown";
import type { OpenDocument } from "./useDocumentSession";
import { useDocumentSession } from "./useDocumentSession";

export type AgentBridgeOptions = {
    desktop: boolean;
    enabled: Readonly<Ref<boolean>>;
    session: ReturnType<typeof useDocumentSession>;
    saveDocument(id: string, baseLiveRevision: string): Promise<OpenDocument>;
    onMutation(documentId: string): void;
    getSelection?(): AgentSelection;
};

type PendingReview = {
    proposalId: string;
    documentId: string;
    baseLiveRevision: string;
} & ReturnType<typeof prepareSectionEdit>;

type BridgeLifecycle = "confirmed-stopped" | "running" | "unknown";

type DispatchInvalidation = {
    operationGeneration: number;
};

const DISABLED_STATUS: AgentBridgeStatus = {
    enabled: false,
    listening: false,
    connectedClients: 0,
    watcherClients: 0,
    cliPath: null,
    protocolVersion: 1,
    lastError: null,
};

const ERROR_CODES = new Set<AgentErrorCode>([
    "AGENT_ACCESS_DISABLED",
    "MORA_NOT_RUNNING",
    "BRIDGE_UNAVAILABLE",
    "BRIDGE_ALREADY_RUNNING",
    "DOCUMENT_NOT_FOUND",
    "DOCUMENT_NOT_OPEN",
    "DOCUMENT_BUSY",
    "SAVE_AS_REQUIRED",
    "REVISION_CONFLICT",
    "SECTION_NOT_FOUND",
    "INVALID_SECTION_PATCH",
    "REVIEW_PENDING",
    "DOCUMENT_NOT_ACTIVE",
    "DISK_CONFLICT",
    "INVALID_MDX",
    "REQUEST_TOO_LARGE",
    "PERMISSION_DENIED",
    "TIMEOUT",
    "PROTOCOL_MISMATCH",
]);

const BRIDGE_OPERATION_TIMEOUT_MS = 10_000;
const AGENT_ACTIVITY_HOLD_MS = 6_000;

function summary(document: OpenDocument, active: boolean): AgentDocumentSummary {
    return {
        id: document.id,
        path: document.path,
        title: document.displayName,
        active,
        dirty: document.dirty,
        conflict: document.conflict,
        unavailable: document.unavailable,
        liveRevision: document.liveRevision,
        diskRevision: document.diskRevision,
    };
}

function snapshot(document: OpenDocument, active: boolean): AgentDocumentSnapshot {
    return {
        ...summary(document, active),
        content: document.content,
        meta: document.meta,
    };
}

function errorRecord(error: unknown): Record<string, unknown> | null {
    return typeof error === "object" && error !== null
        ? (error as Record<string, unknown>)
        : null;
}

function bridgeErrorMessage(error: unknown): string {
    const record = errorRecord(error);
    return typeof record?.message === "string"
        ? record.message
        : t(
              "本地 Agent bridge 无法启动。请关闭接入后重试。",
              "Cannot start local Agent bridge. Disable access and retry.",
          );
}

function frontendError(error: unknown, documentId?: string): AgentFrontendError {
    const record = errorRecord(error);
    const rawCode = typeof record?.code === "string" ? record.code : "";
    const code: AgentErrorCode =
        rawCode === "EXTERNAL_CONFLICT"
            ? "DISK_CONFLICT"
            : ERROR_CODES.has(rawCode as AgentErrorCode)
              ? (rawCode as AgentErrorCode)
              : error instanceof Error && error.message.startsWith("Unknown document:")
                ? "DOCUMENT_NOT_OPEN"
                : "BRIDGE_UNAVAILABLE";
    const detail: Record<string, unknown> = {};
    const stableDocumentId =
        documentId ?? (typeof record?.documentId === "string" ? record.documentId : null);
    if (stableDocumentId) detail.documentId = stableDocumentId;
    if (typeof record?.currentLiveRevision === "string") {
        detail.currentLiveRevision = record.currentLiveRevision;
    }
    if (record?.currentDiskRevision !== undefined) {
        detail.currentDiskRevision = record.currentDiskRevision;
    }
    const messages: Record<AgentErrorCode, string> = {
        AGENT_ACCESS_DISABLED: t(
            "本地 Agent 接入已关闭。",
            "Local Agent access is disabled.",
        ),
        MORA_NOT_RUNNING: t("墨笺 未运行。", "Mora is not running."),
        BRIDGE_UNAVAILABLE: t(
            "墨笺 无法完成此 Agent 请求。",
            "Mora could not complete this Agent request.",
        ),
        BRIDGE_ALREADY_RUNNING: t(
            "本地 Agent bridge 已在运行。",
            "Local Agent bridge is already running.",
        ),
        DOCUMENT_NOT_FOUND: t("未找到指定文档。", "Specified document not found."),
        DOCUMENT_NOT_OPEN: t(
            "指定文档当前未打开。",
            "The specified document is not open.",
        ),
        DOCUMENT_BUSY: t(
            "文档正在执行另一项保存操作。",
            "Another save operation is in progress.",
        ),
        SAVE_AS_REQUIRED: t(
            "请先在 墨笺 中保存文档并指定文件位置。",
            "Save the document in Mora and choose a file location first.",
        ),
        REVISION_CONFLICT: t(
            "文档已变化，请基于最新 liveRevision 重试。",
            "Document changed; retry with the latest liveRevision.",
        ),
        SECTION_NOT_FOUND: t("未找到指定章节。", "The section was not found."),
        INVALID_SECTION_PATCH: t(
            "无法应用章节修改。请检查目标文本是否唯一，且修改是否保留章节结构。",
            "The section edit is invalid. Check that the target text is unique and the edit preserves section boundaries.",
        ),
        REVIEW_PENDING: t(
            "已有一条 Agent 修改待审阅。",
            "An Agent edit is already pending review.",
        ),
        DOCUMENT_NOT_ACTIVE: t(
            "只能读取当前标签页的选区。",
            "Only the active tab has a readable selection.",
        ),
        DISK_CONFLICT: t(
            "磁盘文件已变化，请先在 墨笺 中处理冲突。",
            "The file changed on disk. Resolve the conflict in Mora first.",
        ),
        INVALID_MDX: t(
            "文档不是有效的 MDXNote 文件。",
            "Document is not a valid MDXNote file.",
        ),
        REQUEST_TOO_LARGE: t(
            "Agent 请求超过大小限制。",
            "Agent request exceeds the size limit.",
        ),
        PERMISSION_DENIED: t(
            "Agent 请求没有访问权限。",
            "Agent request is not authorized.",
        ),
        TIMEOUT: t("Agent 请求处理超时。", "Agent request timed out."),
        PROTOCOL_MISMATCH: t(
            "Agent 请求协议不受支持。",
            "Unsupported Agent request protocol.",
        ),
    };
    return {
        code,
        message: messages[code],
        ...(Object.keys(detail).length ? { detail } : {}),
    };
}

export function useAgentBridge(options: AgentBridgeOptions) {
    const status = ref<AgentBridgeStatus>({ ...DISABLED_STATUS });
    const pendingReview = shallowRef<PendingReview | null>(null);
    const recentActivity = ref(false);
    const pendingEvents = new Map<string, AgentDocumentEvent>();
    let activeRequestCount = 0;
    let activityHoldTimer: ReturnType<typeof setTimeout> | null = null;
    let publishDelay: AbortController | null = null;
    let requestUnlisten: UnlistenFn | null = null;
    let statusUnlisten: UnlistenFn | null = null;
    let invalidationUnlisten: UnlistenFn | null = null;
    let listenersCleaned = false;
    let disposed = false;
    let startedBridge = false;
    let startRequested = false;
    let lifecycle: BridgeLifecycle = "unknown";
    let minimumOperationGeneration = 0;
    let operationTail = Promise.resolve();

    function clearActivityHold() {
        if (activityHoldTimer !== null) {
            clearTimeout(activityHoldTimer);
            activityHoldTimer = null;
        }
        if (activeRequestCount === 0) {
            recentActivity.value = false;
        }
    }

    function resetActivity() {
        if (activityHoldTimer !== null) {
            clearTimeout(activityHoldTimer);
            activityHoldTimer = null;
        }
        activeRequestCount = 0;
        recentActivity.value = false;
    }

    function beginRequestActivity() {
        if (activityHoldTimer !== null) {
            clearTimeout(activityHoldTimer);
            activityHoldTimer = null;
        }
        activeRequestCount += 1;
        recentActivity.value = true;
    }

    function endRequestActivity() {
        activeRequestCount = Math.max(0, activeRequestCount - 1);
        if (activeRequestCount > 0 || disposed || !options.enabled.value) return;
        if (activityHoldTimer !== null) clearTimeout(activityHoldTimer);
        activityHoldTimer = setTimeout(() => {
            activityHoldTimer = null;
            if (activeRequestCount === 0) recentActivity.value = false;
        }, AGENT_ACTIVITY_HOLD_MS);
    }

    const active = computed(
        () =>
            options.enabled.value &&
            (recentActivity.value || pendingReview.value !== null),
    );

    function document(documentId: string) {
        return options.session.document(documentId);
    }

    function isActive(id: string) {
        return options.session.activeDocument.value?.id === id;
    }

    function listDocuments() {
        return options.session.documents.value.map((runtime) =>
            summary(runtime, isActive(runtime.id)),
        );
    }

    function readDocument(
        params: Extract<AgentFrontendRequest, { method: "readDocument" }>["params"],
    ): NonNullable<AgentFrontendResponse["result"]> {
        const runtime =
            params.view === "section"
                ? options.session.assertLiveRevision(
                      params.documentId,
                      params.baseLiveRevision,
                  )
                : document(params.documentId);
        const revision = { id: runtime.id, liveRevision: runtime.liveRevision };
        if (params.view === "outline") {
            return {
                ...revision,
                view: params.view,
                headings: markdownSections(runtime.content).map(({ heading }) => heading),
            };
        }
        if (params.view === "section") {
            const { heading, bodyStart, bodyEnd } = sectionById(
                markdownSections(runtime.content),
                params.sectionId,
            );
            return {
                ...revision,
                view: params.view,
                heading,
                content: runtime.content.slice(bodyStart, bodyEnd),
            };
        }
        if (params.view === "selection") {
            if (!isActive(runtime.id) || !options.getSelection)
                throw { code: "DOCUMENT_NOT_ACTIVE" };
            return { ...revision, view: params.view, ...options.getSelection() };
        }
        return snapshot(runtime, isActive(runtime.id));
    }

    function proposeSectionEdit(params: AgentSectionEditParams) {
        if (!options.enabled.value) throw { code: "AGENT_ACCESS_DISABLED" };
        if (pendingReview.value) throw { code: "REVIEW_PENDING" };
        const runtime = options.session.assertLiveRevision(
            params.documentId,
            params.baseLiveRevision,
        );
        if (runtime.conflict || runtime.unavailable) throw { code: "DISK_CONFLICT" };
        const edit = prepareSectionEdit(runtime.content, params.sectionId, params.edit);
        const proposalId = crypto.randomUUID();
        pendingReview.value = {
            ...edit,
            proposalId,
            documentId: runtime.id,
            baseLiveRevision: params.baseLiveRevision,
        };
        return { proposalId, status: "pendingReview" as const };
    }

    function dismissReview(proposalId: string) {
        if (pendingReview.value?.proposalId === proposalId) {
            pendingReview.value = null;
            clearActivityHold();
        }
    }

    function acceptReview(proposalId: string): AgentFrontendError | undefined {
        const proposal = pendingReview.value;
        if (!proposal || proposal.proposalId !== proposalId) return;
        try {
            if (disposed || !options.enabled.value)
                throw { code: "AGENT_ACCESS_DISABLED" };
            const runtime = options.session.assertLiveRevision(
                proposal.documentId,
                proposal.baseLiveRevision,
            );
            if (runtime.conflict || runtime.unavailable) throw { code: "DISK_CONFLICT" };
            const { from, to, after } = proposal;
            const content =
                runtime.content.slice(0, from) + after + runtime.content.slice(to);
            options.session.replaceContent(
                runtime.id,
                content,
                proposal.baseLiveRevision,
            );
            dismissReview(proposalId);
            options.onMutation(runtime.id);
        } catch (error) {
            return frontendError(error, proposal.documentId);
        }
    }

    function cleanupListeners() {
        if (listenersCleaned) return;
        listenersCleaned = true;
        requestUnlisten?.();
        statusUnlisten?.();
        invalidationUnlisten?.();
        requestUnlisten = null;
        statusUnlisten = null;
        invalidationUnlisten = null;
    }

    function bounded<T>(operation: Promise<T>, message: string): Promise<T> {
        const signal = AbortSignal.timeout(BRIDGE_OPERATION_TIMEOUT_MS);
        return new Promise<T>((resolve, reject) => {
            const onAbort = () => reject(new Error(message));
            signal.addEventListener("abort", onAbort, { once: true });
            operation.then(
                (value) => {
                    signal.removeEventListener("abort", onAbort);
                    resolve(value);
                },
                (error: unknown) => {
                    signal.removeEventListener("abort", onAbort);
                    reject(error);
                },
            );
        });
    }

    async function handleRequest(request: AgentFrontendRequest): Promise<void> {
        const identity = {
            requestId: request.requestId,
            dispatchToken: request.dispatchToken,
            operationGeneration: request.operationGeneration,
        };
        const trackedActivity =
            !disposed &&
            request.operationGeneration >= minimumOperationGeneration &&
            options.enabled.value;
        if (trackedActivity) beginRequestActivity();
        let response: AgentFrontendResponse;
        try {
            try {
                if (
                    disposed ||
                    request.operationGeneration < minimumOperationGeneration
                ) {
                    response = {
                        ...identity,
                        error: frontendError({ code: "AGENT_ACCESS_DISABLED" }),
                    };
                } else if (request.method === "listDocuments") {
                    response = {
                        ...identity,
                        result: listDocuments(),
                    };
                } else if (request.method === "listWorkspace") {
                    response = {
                        ...identity,
                        result: {
                            documents: listDocuments(),
                            folders: options.session.folders.value.map(
                                ({ name, path, unavailable }) => ({
                                    name,
                                    path,
                                    unavailable,
                                }),
                            ),
                        },
                    };
                } else if (request.method === "readDocument") {
                    response = {
                        ...identity,
                        result: readDocument(request.params),
                    };
                } else if (request.method === "proposeSectionEdit") {
                    response = {
                        ...identity,
                        result: proposeSectionEdit(request.params),
                    };
                } else if (request.method === "replaceDocument") {
                    const runtime = options.session.replaceContent(
                        request.params.documentId,
                        request.params.content,
                        request.params.baseLiveRevision,
                    );
                    options.onMutation(runtime.id);
                    response = {
                        ...identity,
                        result: summary(runtime, isActive(runtime.id)),
                    };
                } else if (request.method === "saveDocument") {
                    options.session.assertLiveRevision(
                        request.params.documentId,
                        request.params.baseLiveRevision,
                    );
                    const runtime = await options.saveDocument(
                        request.params.documentId,
                        request.params.baseLiveRevision,
                    );
                    response = {
                        ...identity,
                        result: summary(runtime, isActive(runtime.id)),
                    };
                } else {
                    response = {
                        ...identity,
                        error: frontendError({ code: "PROTOCOL_MISMATCH" }),
                    };
                }
            } catch (error) {
                const documentId =
                    "params" in request &&
                    typeof request.params === "object" &&
                    request.params !== null &&
                    "documentId" in request.params &&
                    typeof request.params.documentId === "string"
                        ? request.params.documentId
                        : undefined;
                response = {
                    ...identity,
                    error: frontendError(error, documentId),
                };
            }
            await invoke("complete_agent_request", { response });
        } finally {
            if (trackedActivity) endRequestActivity();
        }
    }

    function clearPublishDelay() {
        publishDelay?.abort();
        publishDelay = null;
    }

    async function flushDocumentEvents() {
        if (disposed || !status.value.listening || pendingEvents.size === 0) return;
        const events = Array.from(pendingEvents.values());
        pendingEvents.clear();
        try {
            await invoke("publish_agent_document_events", { events });
        } catch (error) {
            status.value = { ...status.value, lastError: bridgeErrorMessage(error) };
        }
    }

    function queueDocumentEvents() {
        if (!status.value.listening) return;
        for (const runtime of options.session.documents.value) {
            pendingEvents.set(runtime.id, {
                documentId: runtime.id,
                liveRevision: runtime.liveRevision,
                dirty: runtime.dirty,
                source: runtime.changeSource,
            });
        }
        if (pendingEvents.size > 0 && publishDelay === null) {
            const delay = new AbortController();
            publishDelay = delay;
            AbortSignal.timeout(100).addEventListener(
                "abort",
                () => {
                    if (delay.signal.aborted) return;
                    publishDelay = null;
                    void flushDocumentEvents();
                },
                { once: true },
            );
        }
    }

    function acceptStatus(next: AgentBridgeStatus) {
        status.value = next;
        lifecycle = next.enabled || next.listening ? "running" : "confirmed-stopped";
        startedBridge = lifecycle === "running";
    }

    function isConfirmedStopped() {
        return lifecycle === "confirmed-stopped";
    }

    async function conservativeStop(lastError?: string): Promise<boolean> {
        try {
            const stopped = await invoke<AgentBridgeStatus>("set_agent_access_enabled", {
                enabled: false,
            });
            acceptStatus(stopped);
            if (lastError) status.value = { ...status.value, lastError };
            return true;
        } catch (error) {
            lifecycle = "unknown";
            status.value = {
                ...status.value,
                lastError: lastError ?? bridgeErrorMessage(error),
            };
            return false;
        }
    }

    async function reconcileAfterTransitionFailure(message: string) {
        try {
            const actual = await invoke<AgentBridgeStatus>("get_agent_bridge_status");
            acceptStatus(actual);
        } catch {
            lifecycle = "unknown";
        }
        if (lifecycle !== "confirmed-stopped") {
            await conservativeStop(message);
        } else {
            status.value = { ...status.value, lastError: message };
        }
    }

    async function stopForDispose() {
        try {
            await bounded(
                operationTail,
                t(
                    "等待 Agent bridge 操作完成超时。",
                    "Waiting for Agent bridge operation timed out.",
                ),
            );
        } catch {
            lifecycle = "unknown";
        }

        try {
            const stopped = await bounded(
                invoke<AgentBridgeStatus>("set_agent_access_enabled", {
                    enabled: false,
                }),
                t("停止 Agent bridge 超时。", "Stopping Agent bridge timed out."),
            );
            acceptStatus(stopped);
        } catch {
            lifecycle = "unknown";
            try {
                const actual = await bounded(
                    invoke<AgentBridgeStatus>("get_agent_bridge_status"),
                    t(
                        "查询 Agent bridge 状态超时。",
                        "Querying Agent bridge status timed out.",
                    ),
                );
                acceptStatus(actual);
            } catch {
                lifecycle = "unknown";
            }
            if (!isConfirmedStopped()) {
                try {
                    const stopped = await bounded(
                        invoke<AgentBridgeStatus>("set_agent_access_enabled", {
                            enabled: false,
                        }),
                        t("补停 Agent bridge 超时。", "Agent bridge cleanup timed out."),
                    );
                    acceptStatus(stopped);
                } catch {
                    lifecycle = "unknown";
                }
            }
        } finally {
            cleanupListeners();
        }
    }

    async function syncEnabled(enabled: boolean) {
        if (disposed) return;
        if (enabled) startRequested = true;
        if (!enabled) {
            startRequested = false;
            clearPublishDelay();
            pendingEvents.clear();
            resetActivity();
        }
        try {
            if (enabled && lifecycle === "unknown") {
                const stopped = await conservativeStop();
                if (!stopped) {
                    startRequested = false;
                    return;
                }
            }
            const next = await invoke<AgentBridgeStatus>("set_agent_access_enabled", {
                enabled,
            });
            if (disposed) return;
            acceptStatus(next);
            startRequested = false;
            if (next.listening) queueDocumentEvents();
        } catch (error) {
            if (disposed) return;
            startRequested = false;
            lifecycle = "unknown";
            await reconcileAfterTransitionFailure(bridgeErrorMessage(error));
        }
    }

    async function initialize(): Promise<boolean> {
        if (!options.desktop) return false;
        try {
            requestUnlisten = await listen<AgentFrontendRequest>(
                "mora://agent-request",
                async (event) => {
                    try {
                        await handleRequest(event.payload);
                    } catch {
                        // The bridge may have been disabled while completing the request.
                    }
                },
            );
            if (disposed || listenersCleaned) {
                requestUnlisten();
                requestUnlisten = null;
                return false;
            }
            statusUnlisten = await listen<AgentBridgeStatus>(
                "mora://agent-status",
                (event) => {
                    acceptStatus(event.payload);
                    if (event.payload.listening) {
                        queueDocumentEvents();
                    } else {
                        clearPublishDelay();
                        pendingEvents.clear();
                        resetActivity();
                    }
                },
            );
            if (disposed || listenersCleaned) {
                statusUnlisten();
                statusUnlisten = null;
                return false;
            }
            invalidationUnlisten = await listen<DispatchInvalidation>(
                "mora://agent-dispatch-invalidated",
                (event) => {
                    minimumOperationGeneration = Math.max(
                        minimumOperationGeneration,
                        event.payload.operationGeneration,
                    );
                },
            );
            if (disposed || listenersCleaned) {
                invalidationUnlisten();
                invalidationUnlisten = null;
                return false;
            }
            const initialStatus = await invoke<AgentBridgeStatus>(
                "get_agent_bridge_status",
            );
            if (disposed) {
                return false;
            }
            acceptStatus(initialStatus);
            return true;
        } catch (error) {
            const message = bridgeErrorMessage(error);
            lifecycle = "unknown";
            await conservativeStop(message);
            cleanupListeners();
            status.value = {
                ...status.value,
                lastError: message,
            };
            return false;
        }
    }

    const ready = initialize();

    const stopEnabledWatch = watch(
        options.enabled,
        (enabled) => {
            operationTail = operationTail
                .then(() => ready)
                .then((initialized) => (initialized ? syncEnabled(enabled) : undefined))
                .catch((error: unknown) => {
                    if (!disposed) {
                        status.value = {
                            ...status.value,
                            enabled: false,
                            listening: false,
                            lastError: bridgeErrorMessage(error),
                        };
                    }
                });
        },
        { immediate: options.desktop },
    );

    const stopDocumentWatch = watch(
        () =>
            options.session.documents.value.map((document) => ({
                id: document.id,
                liveRevision: document.liveRevision,
                dirty: document.dirty,
            })),
        queueDocumentEvents,
        { deep: true },
    );

    function dispose() {
        if (disposed) return;
        const shouldStopBridge =
            options.desktop &&
            (lifecycle !== "confirmed-stopped" || startedBridge || startRequested);
        disposed = true;
        stopEnabledWatch();
        stopDocumentWatch();
        clearPublishDelay();
        pendingEvents.clear();
        resetActivity();
        startedBridge = false;
        startRequested = false;
        if (shouldStopBridge) {
            void stopForDispose();
        } else {
            cleanupListeners();
        }
    }

    return {
        status: readonly(status),
        active,
        pendingReview: readonly(pendingReview),
        acceptReview,
        dismissReview,
        dispose,
    };
}
