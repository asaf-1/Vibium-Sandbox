import { createServer } from "node:http";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { receiptPage, saveReceipt, transferPage } from "./practice.mjs";

// The explorer and generated tests use the same local application, with new state per case.
export async function startPractice() {
  // New server state for every attempt, including the reproduction pass.
  const pages = new Map();
  let origin;
  const server = createServer(async (req, res) => {
    const c = pages.get(req.url);
    res.setHeader("Cache-Control", "no-store");
    res.setHeader(
      "Content-Security-Policy",
      "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'",
    );
    if (!c) return res.writeHead(404).end();
    if (req.method === "GET") {
      if (c.submitted) c.reads++;
      return res
        .writeHead(200, { "Content-Type": "text/html; charset=utf-8" })
        .end(c.journey === "transfer" ? transferPage(c) : receiptPage(c));
    }
    if (req.method !== "POST" || c.submitted || req.headers.origin !== origin)
      return res.writeHead(403).end();
    let body = "";
    for await (const part of req) {
      body += part;
      if (body.length > 100) return res.writeHead(413).end();
    }
    if (c.journey === "transfer") {
      const amount = Number(new URLSearchParams(body).get("amount")) * 100;
      if (amount !== 2500) return res.writeHead(400).end();
      c.events.push({
        amount,
        checking: 50000 - amount,
        savings: 10000 + amount + (c.bug ? 100 : 0),
      });
    } else if (!saveReceipt(c, body)) return res.writeHead(400).end();
    c.submitted = true;
    res.writeHead(303, { Location: c.path }).end();
  });

  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  origin = "http://127.0.0.1:" + server.address().port;
  return {
    open(journey, bug) {
      if (
        !["transfer", "currency", "bill"].includes(journey) ||
        typeof bug !== "boolean"
      )
        throw Error("Unknown local scenario");
      const c = {
        journey,
        bug,
        events: [],
        path: "/" + randomUUID(),
        reads: 0,
      };
      pages.set(c.path, c);
      return {
        url: origin + c.path,
        state: c,
        release: () => pages.delete(c.path),
      };
    },
    close() {
      server.close();
      server.closeAllConnections();
    },
  };
}
