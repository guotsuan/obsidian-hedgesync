/**
 * The HedgeDoc adapter (WASM core + ws + the plugin's HTTP transport)
 * against hedgesync's stand-in server. Needs a hedgesync checkout
 * ($HEDGESYNC, default ../hedgesync) and Bun; skipped without them.
 */

import assert from "node:assert/strict";
import {spawn, spawnSync, type ChildProcess} from "node:child_process";
import {existsSync} from "node:fs";
import path from "node:path";
import {after, test} from "node:test";
import {fileURLToPath} from "node:url";
import {HedgeDocApi} from "../src/hedgedoc/api";
import {HedgeDocClient} from "../src/hedgedoc/client";
import {HedgeDocError} from "../src/hedgedoc/core";
import {TextOperation} from "../src/hedgedoc/operation";
import {createNodeRequest} from "../src/net/http";

(globalThis as {window?: unknown}).window ??= globalThis;

const hedgesync = process.env.HEDGESYNC ?? path.join(path.dirname(fileURLToPath(import.meta.url)), "../../hedgesync");
const serveScript = path.join(hedgesync, "test/e2e/serve.ts");
const skip = !existsSync(serveScript) || spawnSync("bun", ["--version"]).status !== 0
	? "needs a hedgesync checkout and Bun" : false;

const request = createNodeRequest(() => 5000);
const servers: ChildProcess[] = [];
const clients: HedgeDocClient[] = [];
after(() => {
	for (const c of clients) c.disconnect();
	for (const s of servers) s.stdin?.end();
});

async function startServer(notes: Record<string, string>): Promise<string> {
	const child = spawn("bun", [serveScript, JSON.stringify(notes)], {cwd: hedgesync, stdio: ["pipe", "pipe", "inherit"]});
	servers.push(child);
	return new Promise((resolve) => child.stdout.once("data", (d) => resolve(String(d).trim())));
}

function client(serverUrl: string, noteId: string, options: {cookie?: string; reconnect?: boolean} = {}): HedgeDocClient {
	const c = new HedgeDocClient({
		serverUrl, noteId, cookie: options.cookie, api: new HedgeDocApi(serverUrl, undefined, request),
		connectTimeoutMs: 3000, ackTimeoutMs: 1000, reconnect: options.reconnect ?? true,
	});
	clients.push(c);
	return c;
}

function next(c: HedgeDocClient, event: string, timeoutMs = 5000): Promise<unknown[]> {
	return new Promise((resolve, reject) => {
		const timer = setTimeout(() => reject(new Error(`no ${event} event`)), timeoutMs);
		const listener = (...args: unknown[]) => {
			clearTimeout(timer);
			c.off(event, listener);
			resolve(args);
		};
		c.on(event, listener);
	});
}

async function until(what: string, cond: () => boolean): Promise<void> {
	const deadline = Date.now() + 5000;
	while (!cond()) {
		if (Date.now() > deadline) throw new Error(`timed out waiting until ${what}`);
		await new Promise((r) => setTimeout(r, 20));
	}
}

test("edits travel between clients as operations", {skip}, async () => {
	const url = await startServer({note: "hello world"});
	const a = client(url, "note");
	const b = client(url, "note");
	await a.connect();
	await b.connect();
	assert.equal(a.getDocument(), "hello world");
	assert.ok(a.canEdit());

	const remote = next(b, "change");
	a.applyOperation(new TextOperation().retain(6).insert("brave ").retain(5));
	const [event] = await remote as [{type: string; operation: TextOperation}];
	assert.equal(event.type, "remote");
	assert.deepEqual(event.operation.ops, [6, "brave ", 5]);
	assert.equal(b.getDocument(), "hello brave world");

	b.updateContent("hello brave new world");
	await b.flush();
	await until("a has b's edit", () => a.getDocument() === "hello brave new world");
	assert.equal(await new HedgeDocApi(url, undefined, request).download("note"), "hello brave new world");
});

/** The client's copy of the document matches the core's. */
function coreText(c: HedgeDocClient): string {
	return (c as unknown as {session: {text(): string}}).session.text();
}

test("concurrent edits converge, and the client's copy matches the core", {skip}, async () => {
	const url = await startServer({note: "aa\nbb\ncc\n"});
	const a = client(url, "note");
	const b = client(url, "note");
	await a.connect();
	await b.connect();
	for (let round = 0; round < 20; round++) {
		// Both sides type at once, without waiting for each other.
		a.applyOperation(new TextOperation().retain(1).insert(`a${round}`).retain(a.getDocument().length - 1));
		b.updateContent(b.getDocument().replace("bb", `b${round}b`).replace(/b\d+b/, `b${round}b`) + "😀");
		assert.equal(a.getDocument(), coreText(a));
		assert.equal(b.getDocument(), coreText(b));
	}
	await a.flush();
	await b.flush();
	await until("both converge", () => a.getDocument() === b.getDocument() && a.getDocument() === coreText(b));
	assert.equal(a.getDocument(), coreText(a));
	assert.equal(await new HedgeDocApi(url, undefined, request).download("note"), a.getDocument());
});

test("cursors and users", {skip}, async () => {
	const url = await startServer({note: "one\ntwo"});
	const a = client(url, "note");
	const b = client(url, "note");
	await a.connect();
	await b.connect();
	await until("both see each other", () => a.getOnlineUsers().length === 2 && b.getOnlineUsers().length === 2);
	assert.equal(a.getOnlineUsers().filter((u) => u.self).length, 1);
	a.setCursor({line: 1, ch: 2});
	await until("b sees a's cursor", () => b.getOnlineUsers().some((u) => !u.self && u.cursor?.line === 1 && u.cursor.ch === 2));
	a.disconnect();
	await until("b sees a leave", () => b.getOnlineUsers().length === 1);
});

test("a one-shot connection fails instead of retrying", {skip}, async () => {
	const c = client("http://127.0.0.1:9", "note", {reconnect: false});
	await assert.rejects(c.connect(), (e: unknown) => e instanceof Error);
});

test("HTTP calls: create, links, errors", {skip}, async () => {
	const url = await startServer({note: "x"});
	const api = new HedgeDocApi(url, undefined, request);
	const created = await api.create("new note");
	assert.equal(await api.download(created.noteId), "new note");
	const links = await api.links("note");
	assert.match(links.publish, /\/s\/[^/]+$/);
	assert.match(links.slide, /\/p\/[^/]+$/);
	await assert.rejects(api.profile(), (e: unknown) => e instanceof HedgeDocError && e.kind === "unauthorized");
	const signedIn = new HedgeDocApi(url, "connect.sid=good", request);
	assert.equal((await signedIn.profile()).name, "Tester");
});
