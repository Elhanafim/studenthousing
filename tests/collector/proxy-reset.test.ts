// Requests go through the configured proxy's tunnel, and a connection reset that reaches the
// tunnel after the response has been read must not crash the worker. Both once failed: the
// request dialled the host directly (`agent: false` made Node ignore the tunnel), and the unused
// tunnel was left open with no error listener until a reset crashed the process.

import { test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import net from "node:net";
import type { AddressInfo } from "node:net";

// The SSRF guard lets a test reach 127.0.0.1 only under NODE_ENV=test. This test opens
// local sockets and touches no database, so it sets that itself and runs under `npm test`.
Object.assign(process.env, { NODE_ENV: "test" });
process.env.COLLECTOR_TEST_ALLOW_HOSTS = "127.0.0.1";
delete process.env.COLLECTOR_DISABLE_PROXY;
process.env.NO_PROXY = "";
process.env.no_proxy = "";

function listen(server: net.Server): Promise<number> {
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve((server.address() as AddressInfo).port)));
}

test("requests use the proxy tunnel, and a reset on it afterwards does not crash the process", async () => {
  const target = http.createServer((_req, res) => {
    res.writeHead(200, { "content-type": "text/plain", connection: "keep-alive" });
    res.end("ok");
  });
  const targetPort = await listen(target);

  // CONNECT proxy: pipes to the target, then resets the client side once the response has gone through.
  const proxy = http.createServer();
  const sockets = new Set<net.Socket>();
  let tunnelledBytes = 0;
  proxy.on("connect", (req, client) => {
    client.on("data", (chunk: Buffer) => (tunnelledBytes += chunk.length));
    sockets.add(client as net.Socket);
    const [, port] = (req.url ?? "").split(":");
    const upstream = net.connect(Number(port), "127.0.0.1", () => {
      sockets.add(upstream);
      client.write("HTTP/1.1 200 Connection Established\r\n\r\n");
      upstream.pipe(client);
      client.pipe(upstream);
    });
    upstream.on("data", () => setTimeout(() => (client as net.Socket).resetAndDestroy(), 50));
    upstream.on("error", () => client.destroy());
    client.on("error", () => upstream.destroy());
  });
  const proxyPort = await listen(proxy);
  process.env.COLLECTOR_HTTPS_PROXY = `http://127.0.0.1:${proxyPort}`;

  const uncaught: Error[] = [];
  const onUncaught = (e: Error) => uncaught.push(e);
  process.on("uncaughtException", onUncaught);
  try {
    const { safeFetch } = await import("../../src/lib/collector/http/fetcher");
    const res = await safeFetch(`http://127.0.0.1:${targetPort}/`);
    assert.equal(res.status, 200);
    assert.equal(res.text(), "ok");
    assert.ok(tunnelledBytes > 0, "the request did not go through the proxy tunnel");
    await new Promise((r) => setTimeout(r, 300)); // let the reset arrive
    assert.deepEqual(uncaught.map((e) => e.message), []);
  } finally {
    process.off("uncaughtException", onUncaught);
    delete process.env.COLLECTOR_HTTPS_PROXY;
    for (const so of sockets) so.destroy();
    target.closeAllConnections();
    target.close();
    proxy.close();
  }
});
