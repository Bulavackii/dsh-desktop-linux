/**
 * Safe MCP sampling.
 *
 * The server never gets a direct model key. Every request goes through:
 *   1. per-server `sampling: true` opt-in;
 *   2. the deployment approval service (human, fail-closed);
 *   3. the current/default model through `ctx.llm` with bounded tokens.
 *
 * Tools are intentionally rejected in this first version: a server-supplied
 * prompt must not gain tool execution through the sampling loop.
 */

function textFromContent(content) {
  if (typeof content === "string") return content;
  if (Array.isArray(content)) return content.map((block) => block?.text ?? "").join("\n");
  return content?.text ?? "";
}

function promptText(params) {
  const messages = Array.isArray(params?.messages) ? params.messages : [];
  return messages.map((message) => `${message.role === "assistant" ? "assistant" : "user"}: ${textFromContent(message.content)}`).join("\n");
}

function preview(value, max = 900) {
  const text = String(value ?? "");
  return text.length <= max ? text : `${text.slice(0, max - 1)}…`;
}

function modelOf(agent, ctx) {
  const header = agent?.session?.requestHeader?.();
  if (header?.config?.provider && header?.config?.model) return header.config;
  const selection = ctx.get?.("agentDefaultModel")?.currentSelection?.();
  if (selection?.provider && selection?.model) return selection;
  return null;
}

export async function runSampling(ctx, server, params) {
  if (server?.sampling !== true) {
    const error = new Error(`MCP ${server?.id ?? "?"}: sampling is disabled for this server`);
    error.code = -32601;
    throw error;
  }
  if (Array.isArray(params?.tools) && params.tools.length > 0) {
    throw new Error("MCP sampling with tools is not supported; tools must be executed through explicit MCP tool calls");
  }
  const agents = ctx.get?.("agents");
  const agent = agents?.currentInitiator?.();
  if (!agent) throw new Error("MCP sampling requires an active agent turn");
  const approval = ctx.get?.("approval");
  if (!approval || typeof approval.request !== "function") throw new Error("MCP sampling is unavailable: approval service is missing");
  const prompt = promptText(params);
  const displayReason = {
    en: `MCP server "${server.id}" asks the model:\n${preview(prompt)}`,
    ru: `MCP-сервер «${server.id}» просит модель:\n${preview(prompt)}`,
  };
  const outcome = await approval.request({
    agent,
    toolName: "mcp_sampling",
    reason: `MCP ${server.id} sampling request`,
    displayReason,
  });
  if (outcome !== "allowed-once") {
    const error = new Error(`MCP sampling ${outcome === "rejected" ? "rejected by user" : `not allowed (${outcome})`}`);
    error.code = -32600;
    throw error;
  }
  const model = modelOf(agent, ctx);
  if (!model) throw new Error("MCP sampling: no model route is available");
  const llm = ctx.get?.("llm");
  if (!llm || typeof llm.stream !== "function") throw new Error("MCP sampling: llm service is unavailable");
  const messages = (Array.isArray(params?.messages) ? params.messages : []).map((message) => ({
    role: message.role === "assistant" ? "assistant" : "user",
    content: [{ type: "text", text: textFromContent(message.content) }],
  }));
  const maxTokens = Math.max(1, Math.min(1024, Number(params?.maxTokens) || 512));
  const chunks = llm.stream({
    provider: model.provider,
    model: model.model,
    messages,
    system: typeof params?.systemPrompt === "string" ? params.systemPrompt : undefined,
    maxTokens,
    temperature: 0.7,
    sessionId: agent.session?.id,
    purpose: "mcp-sampling",
  });
  let text = "";
  let stopReason = "endTurn";
  for await (const chunk of chunks) {
    if (chunk?.type === "text-delta") text += chunk.text;
    else if (chunk?.type === "block-end" && chunk.block?.type === "text") text += chunk.block.text ?? "";
    else if (chunk?.type === "finish") {
      if (chunk.reason?.kind === "error") throw new Error(chunk.reason.failure?.message ?? "model error");
      if (chunk.reason?.kind === "max-tokens") stopReason = "maxTokens";
    }
  }
  if (!text.trim()) throw new Error("MCP sampling: model returned no text");
  return {
    role: "assistant",
    content: { type: "text", text },
    model: `${model.provider}/${model.model}`,
    stopReason,
  };
}
