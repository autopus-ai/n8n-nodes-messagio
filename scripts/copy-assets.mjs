// tsc emits only JavaScript, so the icons are copied beside the compiled files where n8n
// resolves each "file:" icon reference.
import { copyFileSync } from "node:fs";
copyFileSync("nodes/Msgmcp/msgmcp.svg", "dist/nodes/Msgmcp/msgmcp.svg");
copyFileSync("credentials/msgmcp.svg", "dist/credentials/msgmcp.svg");
