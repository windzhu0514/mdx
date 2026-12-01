import type { MdxMetadata } from "./mdx";
import type { DiskRevision } from "./workspace";

export const AGENT_ERROR_CODES = [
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
] as const;

export type AgentErrorCode = (typeof AGENT_ERROR_CODES)[number];

export type AgentDocumentChangeSource = "editor" | "agent" | "disk";

export type AgentDocumentSummary = {
    id: string;
    path: string | null;
    title: string;
    active: boolean;
    dirty: boolean;
    conflict: boolean;
    unavailable: boolean;
    liveRevision: string;
    diskRevision: DiskRevision | null;
};

export type AgentDocumentSnapshot = AgentDocumentSummary & {
    content: string;
    meta: MdxMetadata | null;
};

export type AgentMutationResult = AgentDocumentSummary;

export type AgentWorkspace = {
    documents: AgentDocumentSummary[];
    folders: { path: string; name: string; unavailable: boolean }[];
};

export type AgentHeading = { id: number; text: string; level: number };

export type AgentSelection = { content: string; format: "markdown" | "text" };

type AgentDocumentExcerpt = { id: string; liveRevision: string } & (
    | { view: "outline"; headings: AgentHeading[] }
    | { view: "section"; heading: AgentHeading; content: string }
    | ({ view: "selection" } & AgentSelection)
);

export type AgentSectionEdit =
    | { operation: "replace"; oldText: string; newText: string }
    | { operation: "append"; content: string };

type AgentReadParams = { documentId: string } & (
    | { view?: "full" | "outline" | "selection" }
    | { view: "section"; sectionId: number; baseLiveRevision: string }
);

export type AgentSectionEditParams = {
    documentId: string;
    baseLiveRevision: string;
    sectionId: number;
    edit: AgentSectionEdit;
};

export type AgentEditProposal = { proposalId: string; status: "pendingReview" };

export type AgentBridgeStatus = {
    enabled: boolean;
    listening: boolean;
    connectedClients: number;
    watcherClients: number;
    cliPath: string | null;
    protocolVersion: 1;
    lastError: string | null;
};

export type AgentDocumentEvent = {
    documentId: string;
    liveRevision: string;
    dirty: boolean;
    source: AgentDocumentChangeSource;
};

type AgentDispatchIdentity = {
    requestId: string;
    dispatchToken: string;
    operationGeneration: number;
};

export type AgentFrontendRequest = AgentDispatchIdentity &
    (
        | {
              method: "listDocuments";
              params: Record<string, never>;
          }
        | {
              method: "listWorkspace";
              params: Record<string, never>;
          }
        | {
              method: "readDocument";
              params: AgentReadParams;
          }
        | {
              method: "proposeSectionEdit";
              params: AgentSectionEditParams;
          }
        | {
              method: "replaceDocument";
              params: {
                  documentId: string;
                  baseLiveRevision: string;
                  content: string;
              };
          }
        | {
              method: "saveDocument";
              params: { documentId: string; baseLiveRevision: string };
          }
    );

export type AgentFrontendError = {
    code: AgentErrorCode;
    message: string;
    detail?: Record<string, unknown>;
};

export type AgentFrontendResponse = AgentDispatchIdentity &
    (
        | {
              result:
                  | AgentDocumentSummary[]
                  | AgentDocumentSnapshot
                  | AgentMutationResult
                  | AgentWorkspace
                  | AgentDocumentExcerpt
                  | AgentEditProposal;
              error?: never;
          }
        | {
              error: AgentFrontendError;
              result?: never;
          }
    );
