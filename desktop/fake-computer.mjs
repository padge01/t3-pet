// For try.mjs: another computer with T3 Code and one finished thread. It speaks just enough of T3's protocol for the pet to follow it.
import { createHash } from "node:crypto";
import http from "node:http";

const ID = "11111111-2222-3333-4444-555555555555";
const CODE = "ABCDEFGHJKLM";

/** A message as one WebSocket frame. */
function frame(value) {
  const body = Buffer.from(JSON.stringify(value));
  const head = body.length < 126 ? Buffer.from([0x81, body.length]) : Buffer.from([0x81, 126, body.length >> 8, body.length & 255]);
  return Buffer.concat([head, body]);
}

/** Answers with { id, url, code, followed(), remove() }. */
export async function fakeComputer() {
  const ago = (minutes) => new Date(Date.now() - minutes * 60000).toISOString();
  const thread = { id: "far", projectId: "p", title: "Paint the fence", status: "completed", providerInstanceId: "codex", lineage: {}, latestRunId: "r", latestRunCompletedAt: ago(2), lastVisitedAt: ago(60), createdAt: ago(90), updatedAt: ago(2) };
  const answers = {
    "/.well-known/t3/environment": () => ({ environmentId: ID, label: "barn" }),
    "/oauth/token": (form) => form.get("subject_token") === CODE && { token_type: "DPoP", access_token: "token", expires_in: 3600, scope: form.get("scope") },
    "/api/auth/websocket-ticket": () => ({ ticket: "ticket" }),
  };
  const server = http.createServer(async (request, response) => {
    let body = "";
    for await (const part of request) body += part;
    const answer = answers[request.url]?.(new URLSearchParams(body));
    response.writeHead(answer ? 200 : 400, { "content-type": "application/json" }).end(JSON.stringify(answer || {}));
  });
  let followed = false;
  const open = new Set();
  server.on("upgrade", (request, socket) => {
    open.add(socket);
    socket.on("error", () => {}).on("close", () => open.delete(socket));
    const accept = createHash("sha1").update(`${request.headers["sec-websocket-key"]}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`).digest("base64");
    socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
    // The pet asks for the threads first, and says it has them afterwards.
    let heard = 0;
    socket.on("data", () => {
      heard += 1;
      if (heard === 1) socket.write(frame({ _tag: "Chunk", requestId: "1", values: [{ kind: "snapshot", snapshot: { threads: [thread], projects: [{ id: "p", title: "Farm" }] } }] }));
      else followed = true;
    });
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const remove = () => {
    for (const socket of open) socket.destroy();
    server.close();
  };
  return { id: ID, url: `http://127.0.0.1:${server.address().port}`, code: CODE, followed: () => followed, remove };
}
