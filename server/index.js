import app, { networkAddresses } from "../app.js";
import { execFile } from "node:child_process";
import { createServer } from "node:http";
const server = createServer(app);
server.once("error", (error) => {
  if (error.code !== "EADDRINUSE") throw error;
  console.log("Port already in use. Choosing a free port.");
  server.listen(0, "0.0.0.0");
});
server.once("listening", () => {
  const { port } = server.address();
  const local = `http://localhost:${port}`;
  console.log(`This computer: ${local}`);
  for (const ip of networkAddresses()) {
    console.log(`Network: http://${ip}:${port}`);
  }
  console.log("Keep this window open. Press Ctrl+C to stop Kubo.");
  if (process.platform === "win32" && process.env.KUBO_OPEN_BROWSER === "1") {
    execFile("explorer.exe", [local]);
  }
});
server.listen(Number(process.env.PORT || 3000), "0.0.0.0");
