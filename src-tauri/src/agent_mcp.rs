use crate::agent_client::AgentClient;
use crate::agent_protocol::{
    AgentError, AgentReadView, AgentRequestKind, AgentResult, AgentSectionEdit, BRIDGE_UNAVAILABLE,
    MORA_NOT_RUNNING, PROTOCOL_MISMATCH,
};
use rmcp::{
    handler::server::{tool::ToolCallContext, wrapper::Parameters},
    model::{CallToolRequestParams, CallToolResponse, CallToolResult, ContentBlock},
    schemars,
    service::{RequestContext, ServerInitializeError},
    tool, tool_router, RoleServer, ServiceExt,
};
use serde::{de::DeserializeOwned, Deserialize};

#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct ReadDocumentArgs {
    pub document_id: String,
    /// full (default), outline, section, or selection (active document only).
    pub view: Option<AgentReadView>,
    /// Required with view=section. Use a heading id from the outline.
    pub section_id: Option<u32>,
    /// Required with view=section. Use the revision returned by the outline.
    pub base_live_revision: Option<String>,
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct ProposeSectionEditArgs {
    pub document_id: String,
    pub base_live_revision: String,
    /// The heading id returned by the outline at base_live_revision.
    pub section_id: u32,
    pub edit: AgentSectionEdit,
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct ReplaceDocumentArgs {
    pub document_id: String,
    pub base_live_revision: String,
    pub content: String,
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct SaveDocumentArgs {
    pub document_id: String,
    pub base_live_revision: String,
}

#[derive(Debug, Clone)]
pub struct MoraMcpServer {
    client: AgentClient,
}

impl MoraMcpServer {
    pub fn new(client: AgentClient) -> Self {
        Self { client }
    }

    async fn request(&self, request: AgentRequestKind) -> CallToolResult {
        match self.client.request(request).await {
            Ok(result) => success_result(result),
            Err(error) => operational_error(error),
        }
    }
}

#[tool_router]
impl MoraMcpServer {
    #[tool(
        name = "mora_list_documents",
        description = "List open Mora documents. The active field identifies the current tab.",
        annotations(read_only_hint = true, open_world_hint = false)
    )]
    async fn list_documents(&self) -> CallToolResult {
        self.request(AgentRequestKind::ListDocuments).await
    }

    #[tool(
        name = "mora_list_workspace",
        description = "List open file tabs (including unsaved drafts) and open workspace folders. Folder results are workspace roots, not a recursive file listing.",
        annotations(read_only_hint = true, open_world_hint = false)
    )]
    async fn list_workspace(&self) -> CallToolResult {
        self.request(AgentRequestKind::ListWorkspace).await
    }

    #[tool(
        name = "mora_read_document",
        description = "Read an open document's live Markdown, outline, section body, or active editor selection. Use outline heading ids and its liveRevision for section reads.",
        annotations(read_only_hint = true, open_world_hint = false)
    )]
    async fn read_document(
        &self,
        Parameters(args): Parameters<ReadDocumentArgs>,
    ) -> CallToolResult {
        self.request(AgentRequestKind::ReadDocument {
            document_id: args.document_id,
            view: args.view,
            section_id: args.section_id,
            base_live_revision: args.base_live_revision,
        })
        .await
    }

    #[tool(
        name = "mora_propose_section_edit",
        description = "Propose a Markdown edit to a section of any open document. Replace one exact, unique oldText with newText, or append content at the end of the section body. The user reviews the diff in Mora; pendingReview means nothing was applied or saved.",
        annotations(
            read_only_hint = false,
            destructive_hint = false,
            open_world_hint = false
        )
    )]
    async fn propose_section_edit(
        &self,
        Parameters(args): Parameters<ProposeSectionEditArgs>,
    ) -> CallToolResult {
        self.request(AgentRequestKind::ProposeSectionEdit {
            document_id: args.document_id,
            base_live_revision: args.base_live_revision,
            section_id: args.section_id,
            edit: args.edit,
        })
        .await
    }

    #[tool(
        name = "mora_replace_document",
        description = "Directly replace the entire live Markdown of an open document when base_live_revision matches. For a reviewed local edit, use mora_propose_section_edit.",
        annotations(
            read_only_hint = false,
            destructive_hint = true,
            open_world_hint = false
        )
    )]
    async fn replace_document(
        &self,
        Parameters(ReplaceDocumentArgs {
            document_id,
            base_live_revision,
            content,
        }): Parameters<ReplaceDocumentArgs>,
    ) -> CallToolResult {
        self.request(AgentRequestKind::ReplaceDocument {
            document_id,
            base_live_revision,
            content,
        })
        .await
    }

    #[tool(
        name = "mora_save_document",
        description = "Save the current live content to the document's existing file when base_live_revision matches. Saving does not accept pending proposals.",
        annotations(
            read_only_hint = false,
            destructive_hint = true,
            open_world_hint = false
        )
    )]
    async fn save_document(
        &self,
        Parameters(SaveDocumentArgs {
            document_id,
            base_live_revision,
        }): Parameters<SaveDocumentArgs>,
    ) -> CallToolResult {
        self.request(AgentRequestKind::SaveDocument {
            document_id,
            base_live_revision,
        })
        .await
    }
}

#[rmcp::tool_handler(router = Self::tool_router())]
impl rmcp::ServerHandler for MoraMcpServer {
    async fn call_tool(
        &self,
        request: CallToolRequestParams,
        context: RequestContext<RoleServer>,
    ) -> Result<CallToolResponse, rmcp::ErrorData> {
        match request.name.as_ref() {
            "mora_read_document" => {
                let args = parse_arguments::<ReadDocumentArgs>(&request)?;
                let section = matches!(args.view, Some(AgentReadView::Section));
                if section != args.section_id.is_some()
                    || section != args.base_live_revision.is_some()
                {
                    return Err(rmcp::ErrorData::invalid_params(
                        "section_id and base_live_revision are required together with view=section.",
                        None,
                    ));
                }
            }
            "mora_propose_section_edit" => {
                parse_arguments::<ProposeSectionEditArgs>(&request)?;
            }
            "mora_replace_document" => {
                parse_arguments::<ReplaceDocumentArgs>(&request)?;
            }
            "mora_save_document" => {
                parse_arguments::<SaveDocumentArgs>(&request)?;
            }
            _ => {}
        }

        Self::tool_router()
            .call(ToolCallContext::new(self, request, context))
            .await
    }
}

fn parse_arguments<T: DeserializeOwned>(
    request: &CallToolRequestParams,
) -> Result<T, rmcp::ErrorData> {
    rmcp::handler::server::tool::parse_json_object::<T>(
        request.arguments.clone().unwrap_or_default(),
    )
}

fn success_result(result: AgentResult) -> CallToolResult {
    match serde_json::to_value(&result) {
        Ok(value) if value.is_array() => {
            let mut reply = CallToolResult::success(vec![ContentBlock::text(value.to_string())]);
            reply.structured_content = Some(serde_json::json!({ "documents": value }));
            reply
        }
        Ok(value) => CallToolResult::structured(value),
        Err(_) => encoding_error(),
    }
}

fn operational_error(error: AgentError) -> CallToolResult {
    let error = if error.code == MORA_NOT_RUNNING {
        AgentError::new(
            BRIDGE_UNAVAILABLE,
            "The Mora Agent bridge is temporarily unavailable.",
        )
    } else {
        error
    };
    match serde_json::to_value(&error) {
        Ok(value) => CallToolResult::structured_error(value),
        Err(_) => encoding_error(),
    }
}

fn encoding_error() -> CallToolResult {
    CallToolResult::error(vec![ContentBlock::text(
        r#"{"code":"PROTOCOL_MISMATCH","message":"Could not encode the Mora Agent result."}"#,
    )])
}

pub async fn run_mcp() -> Result<(), AgentError> {
    let client = AgentClient::connect().await?;
    let service = match MoraMcpServer::new(client)
        .serve(rmcp::transport::stdio())
        .await
    {
        Ok(service) => service,
        Err(ServerInitializeError::ConnectionClosed(_) | ServerInitializeError::Cancelled) => {
            return Ok(())
        }
        Err(error) => return Err(AgentError::from_mcp(error)),
    };
    service.waiting().await.map_err(|_| {
        AgentError::new(
            BRIDGE_UNAVAILABLE,
            "The MCP stdio service ended unexpectedly.",
        )
    })?;
    Ok(())
}

impl AgentError {
    fn from_mcp(error: ServerInitializeError) -> Self {
        match error {
            ServerInitializeError::ExpectedInitializeRequest(_)
            | ServerInitializeError::UnexpectedInitializeResponse(_)
            | ServerInitializeError::InitializeFailed(_) => AgentError::new(
                PROTOCOL_MISMATCH,
                "The MCP client did not complete a valid initialization handshake.",
            ),
            _ => AgentError::new(
                BRIDGE_UNAVAILABLE,
                "The MCP stdio service ended unexpectedly.",
            ),
        }
    }
}
