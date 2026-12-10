const vscode = require("vscode");

function config() {
  const value = vscode.workspace.getConfiguration("dsh");
  return { url: String(value.get("bridgeUrl") || "http://127.0.0.1:7777").replace(/\/+$/u, ""), token: String(value.get("token") || "") };
}

async function request(path) {
  const { url, token } = config();
  if (!/^http:\/\/127\.0\.0\.1(?::\d+)?$/u.test(url)) throw new Error("DSH bridge URL must be http://127.0.0.1:<port>");
  const response = await fetch(`${url}${path}`, { headers: token ? { authorization: `Bearer ${token}` } : {} });
  const text = await response.text();
  let body;
  try { body = JSON.parse(text); } catch { body = text; }
  if (!response.ok) throw new Error(`DSH bridge ${response.status}: ${typeof body === "string" ? body : JSON.stringify(body)}`);
  return body;
}

function activate(context) {
  const status = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 100);
  status.text = "DSH";
  status.tooltip = "DSH IDE Bridge";
  status.command = "dsh.health";
  status.show();
  context.subscriptions.push(status);

  context.subscriptions.push(vscode.commands.registerCommand("dsh.health", async () => {
    try {
      const health = await request("/health");
      vscode.window.showInformationMessage(`DSH bridge: ${health.status || "ok"} · ${health.project || "проект не определён"}`);
    } catch (error) {
      vscode.window.showErrorMessage(error instanceof Error ? error.message : String(error));
    }
  }));

  context.subscriptions.push(vscode.commands.registerCommand("dsh.context", async () => {
    try {
      const data = await request("/context");
      const document = await vscode.workspace.openTextDocument({ content: JSON.stringify(data, null, 2), language: "json" });
      await vscode.window.showTextDocument(document, { preview: true });
    } catch (error) {
      vscode.window.showErrorMessage(error instanceof Error ? error.message : String(error));
    }
  }));
}

function deactivate() {}

module.exports = { activate, deactivate };
