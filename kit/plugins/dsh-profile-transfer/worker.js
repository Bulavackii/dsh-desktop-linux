/**
 * Background worker for long profile-transfer operations.
 * The Settings RPC must return immediately; 10+ GB export/import cannot run
 * inside the host request (the connection dies with "Failed to fetch").
 */
import fs from "node:fs";
import { exportBundle, applyBundle, inspectBundle } from "./transfer.js";

const payload = JSON.parse(process.argv[2] ?? "{}");
const statusFile = payload.statusFile;
function write(update) {
  fs.writeFileSync(statusFile, `${JSON.stringify({ ...update, updatedAt: new Date().toISOString() })}\n`, "utf8");
}

try {
  write({ status: "running", operation: payload.operation });
  let result;
  if (payload.operation === "export") {
    result = exportBundle({
      home: payload.home,
      profile: payload.profile,
      selection: payload.selection,
      destinationDirectory: payload.destinationDirectory,
    });
    write({
      status: "done",
      result: {
        archivePath: result.archivePath,
        human: result.human,
        bytes: result.bytes,
        manifest: {
          createdAt: result.manifest.createdAt,
          totals: result.manifest.totals,
          selection: result.manifest.selection,
        },
      },
    });
  } else if (payload.operation === "inspect") {
    result = inspectBundle(payload.archivePath);
    write({ status: "done", result });
  } else if (payload.operation === "import") {
    const apply = applyBundle({
      home: payload.home,
      profile: payload.profile,
      archivePath: payload.archivePath,
      selection: payload.selection,
      backup: payload.backup !== false,
    });
    write({
      status: "done",
      result: {
        archivePath: payload.archivePath,
        restored: apply.restored,
        backupDir: apply.backupDir,
        needsPnpm: apply.needsPnpm,
        warnings: apply.warnings,
        manifest: { createdAt: apply.manifest.createdAt, totals: apply.manifest.totals, host: apply.manifest.host },
        summaryPath: apply.summaryPath,
        restartRequired: true,
      },
    });
  } else {
    throw new Error(`unknown operation: ${payload.operation}`);
  }
} catch (error) {
  write({ status: "error", error: String(error?.message ?? error) });
  process.exitCode = 1;
}
