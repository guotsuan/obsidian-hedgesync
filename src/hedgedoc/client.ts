/**
 * A live connection to one HedgeDoc 1 note: hedgesync's Rust core (WASM)
 * speaks the protocol, keeps the document and resolves conflicts; this
 * class owns the websocket (Node's `ws`, which can send the session cookie
 * and trust the system's certificates) and the timers, and turns the core's
 * events into the ones the plugin listens to:
 *
 * - `change` {type: "remote", operation}: someone else edited.
 * - `document`, then `ready`: reconnected and caught up.
 * - `disconnect`: the connection dropped; a reconnect is scheduled.
 * - `users`: who is here, or their cursors, changed.
 * - `refresh`: the note's title, permission or owner changed.
 * - `reconnect:failed`: the connection is gone for good.
 */

import WebSocket from "ws";
import {type HedgeDocApi} from "./api";
import {normalizeCookie} from "./cookie";
import {call, core, HedgeDocError} from "./core";
import type {CursorPosition} from "./cursor";
import {type Op, TextOperation} from "./operation";

type WasmSession = InstanceType<ReturnType<typeof core>["WasmSession"]>;

export interface ClientOptions {
	serverUrl: string;
	noteId: string;
	/** The saved session cookie; without one, an anonymous session is used. */
	cookie?: string;
	/** HTTP calls go through the plugin's transport (anonymous session). */
	api: HedgeDocApi;
	/** Certificate authorities to trust (undefined: Node's defaults). */
	ca?: string[];
	connectTimeoutMs?: number;
	ackTimeoutMs?: number;
	/** Reconnect after the connection drops (live sync), or stop (one-shot use). */
	reconnect: boolean;
}

/** Someone connected to the note (one entry per connection). */
export interface UserInfo {
	id: string;
	userId: string | null;
	login: boolean;
	name: string | null;
	color: string | null;
	photo: string | null;
	cursor: CursorPosition | null;
	idle: boolean;
	self: boolean;
}

export interface NoteInfo {
	title: string;
	permission: string;
	owner: string | null;
}

type CoreEvent =
	| {type: "ready"; revision: number}
	| {type: "remote"; clientId: string | null; operation: Op[]}
	| {type: "resynced"; outcome: string}
	| {type: "synchronized"}
	| ({type: "noteInfo"} & NoteInfo)
	| {type: "disconnected"; error: {kind: string; message: string}; retryAt: number}
	| {type: "deleted"}
	| {type: "presence"}
	| {type: "stopped"; error: {kind: string; message: string}};

type Listener = (...args: never[]) => void;

const now = () => performance.now();

function frameText(data: WebSocket.RawData): string {
	const buffer = Array.isArray(data) ? Buffer.concat(data) : Buffer.isBuffer(data) ? data : Buffer.from(data);
	return buffer.toString("utf8");
}

export class HedgeDocClient {
	private readonly session: WasmSession;
	private ws: WebSocket | null = null;
	private timer: number | null = null;
	private cookie: string | undefined;
	private readonly listeners = new Map<string, Set<Listener>>();
	private readonly coreListeners = new Set<(event: CoreEvent) => void>();
	private everReady = false;
	/**
	 * The document, kept here so reading it doesn't copy it out of the core:
	 * local and remote operations are applied to it as they happen, and it
	 * is read from the core only when the core replaces the document
	 * (loading, reconnecting).
	 */
	private text = "";
	private closedByUs = false;

	constructor(private readonly options: ClientOptions) {
		this.cookie = options.cookie !== undefined ? normalizeCookie(options.cookie) : undefined;
		this.session = call(() => new (core().WasmSession)(JSON.stringify({
			serverUrl: options.serverUrl,
			noteId: options.noteId,
			signedIn: this.cookie !== undefined,
			ackTimeoutMs: options.ackTimeoutMs,
			connectTimeoutMs: options.connectTimeoutMs,
			reconnect: options.reconnect,
		}), now()));
	}

	// ---- Connection ----

	/** Connect; resolves once the document has loaded. */
	async connect(): Promise<void> {
		if (this.cookie === undefined) {
			// HedgeDoc only lets a session (anonymous or not) open a note.
			this.cookie = await this.options.api.anonymousSession();
		}
		const loaded = this.waitFor((e) => e.type === "ready");
		this.pump();
		await loaded;
	}

	disconnect(): void {
		this.closedByUs = true;
		this.session.stop();
		this.pump();
	}

	/** The document has loaded and the connection is up. */
	get ready(): boolean {
		return this.session.isReady() && this.ws !== null;
	}

	// ---- Document ----

	getDocument(): string {
		return this.text;
	}

	/** Replace the document with `text` by a minimal edit. */
	updateContent(text: string): void {
		if (text === this.text) return;
		this.act(() => this.session.setText(text, now()));
		this.text = text;
	}

	/** Apply a local edit, which must fit the current document. */
	applyOperation(operation: TextOperation): void {
		const next = operation.apply(this.text);
		this.act(() => this.session.submit(JSON.stringify(operation.ops), now()));
		this.text = next;
	}

	canEdit(): boolean {
		return this.session.canEdit();
	}

	get noteInfo(): NoteInfo {
		return JSON.parse(this.session.noteInfo()) as NoteInfo;
	}

	/** Resolves once the server has acknowledged every local edit. */
	flush(timeoutMs = 30000): Promise<void> {
		if (this.session.isSynchronized()) return Promise.resolve();
		return this.waitFor((e) => e.type === "synchronized", timeoutMs).then(() => undefined);
	}

	/** Change the note's permission (owner only); resolves when the server reports it. */
	async setPermission(permission: string, timeoutMs = 10000): Promise<void> {
		if (this.noteInfo.permission === permission) return;
		const done = this.waitFor((e) => e.type === "noteInfo" && e.permission === permission, timeoutMs, "the server did not confirm the new permission (only the owner can change it)");
		try {
			this.act(() => this.session.setPermission(permission));
		} catch (error) {
			done.catch(() => undefined);
			throw error;
		}
		await done;
	}

	// ---- Presence ----

	/** Everyone connected, this connection included (`self`). */
	getOnlineUsers(): UserInfo[] {
		return JSON.parse(this.session.users()) as UserInfo[];
	}

	/** Show others this cursor (in the document), or hide it (null). */
	setCursor(cursor: CursorPosition | null): void {
		if (cursor === null) this.session.setCursor();
		else this.session.setCursor(cursor.line, cursor.ch);
		this.pump();
	}

	// ---- Events ----

	on(event: string, listener: Listener): void {
		let set = this.listeners.get(event);
		if (set === undefined) this.listeners.set(event, set = new Set());
		set.add(listener);
	}

	off(event: string, listener: Listener): void {
		this.listeners.get(event)?.delete(listener);
	}

	private emit(event: string, ...args: unknown[]): void {
		for (const listener of [...this.listeners.get(event) ?? []]) {
			try {
				(listener as (...a: unknown[]) => void)(...args);
			} catch (error) {
				console.error(`[hedgesync] a ${event} listener failed`, error);
			}
		}
	}

	/**
	 * `included`: the copy of the document already contains this event's
	 * change (it was read from the core after the event happened).
	 */
	private dispatch(event: CoreEvent, included: boolean): void {
		// Keep the copy of the document current before anyone sees the event.
		let operation: TextOperation | undefined;
		if (event.type === "ready" || event.type === "resynced") {
			this.text = this.session.text();
		} else if (event.type === "remote") {
			operation = TextOperation.fromJSON(event.operation);
			if (!included) this.text = operation.apply(this.text);
		}
		for (const listener of [...this.coreListeners]) listener(event);
		switch (event.type) {
			case "ready":
				this.everReady = true;
				this.emit("ready");
				break;
			case "remote":
				this.emit("change", {type: "remote", operation, clientId: event.clientId});
				break;
			case "resynced":
				this.emit("document");
				this.emit("ready");
				break;
			case "noteInfo":
				this.emit("refresh");
				break;
			case "disconnected":
				this.emit("disconnect", event.error.message);
				break;
			case "presence":
				this.emit("users");
				break;
			case "deleted":
				this.emit("delete");
				break;
			case "stopped":
				if (!this.closedByUs && this.everReady) this.emit("reconnect:failed", event.error.message);
				break;
			case "synchronized":
				break;
		}
	}

	/** The first core event matching `pred`; rejects when the session stops or on timeout. */
	private waitFor(pred: (e: CoreEvent) => boolean, timeoutMs?: number, timeoutMessage = "timed out"): Promise<CoreEvent> {
		return new Promise((resolve, reject) => {
			const finish = () => {
				if (timer !== undefined) window.clearTimeout(timer);
				this.coreListeners.delete(listener);
			};
			const listener = (e: CoreEvent) => {
				if (pred(e)) {
					finish();
					resolve(e);
				} else if (e.type === "stopped") {
					finish();
					reject(new HedgeDocError(e.error.kind as HedgeDocError["kind"], e.error.message));
				}
			};
			const timer = timeoutMs === undefined ? undefined : window.setTimeout(() => {
				this.coreListeners.delete(listener);
				reject(new HedgeDocError("timeout", timeoutMessage));
			}, timeoutMs);
			this.coreListeners.add(listener);
		});
	}

	// ---- Driving the core ----

	private act(fn: () => void): void {
		try {
			call(fn);
		} finally {
			this.pump();
		}
	}

	private pump(): void {
		for (let a = this.session.pollAction(); a !== undefined; a = this.session.pollAction()) {
			const action = JSON.parse(a) as {type: "connect"} | {type: "send"; frame: string} | {type: "close"};
			if (action.type === "connect") this.openSocket();
			else if (action.type === "send") this.ws?.send(action.frame);
			else this.dropSocket();
		}
		const events: CoreEvent[] = [];
		for (let e = this.session.pollEvent(); e !== undefined; e = this.session.pollEvent()) events.push(JSON.parse(e) as CoreEvent);
		if (this.timer !== null) window.clearTimeout(this.timer);
		this.timer = null;
		const deadline = this.session.nextDeadline();
		if (deadline !== undefined) {
			this.timer = window.setTimeout(() => {
				this.timer = null;
				this.session.handleTimeout(now());
				this.pump();
			}, Math.max(0, deadline - now()));
		}
		// Reading the document at a load or resync gives the text after the
		// whole batch, so remote edits after the last of them are in it.
		let lastRead = -1;
		events.forEach((e, i) => {
			if (e.type === "ready" || e.type === "resynced") lastRead = i;
		});
		events.forEach((event, i) => this.dispatch(event, lastRead >= 0 && i > lastRead));
	}

	private openSocket(): void {
		this.dropSocket();
		const headers: Record<string, string> = {};
		if (this.cookie) headers.Cookie = this.cookie;
		let ws: WebSocket;
		try {
			ws = new WebSocket(this.session.socketUrl(), {headers, ca: this.options.ca, perMessageDeflate: false});
		} catch (error) {
			this.session.handleClose("transport", String((error as Error)?.message ?? error), now());
			queueMicrotask(() => this.pump());
			return;
		}
		this.ws = ws;
		// Only the current socket may feed the core.
		const mine = <A extends unknown[]>(fn: (...args: A) => void) => (...args: A) => {
			if (this.ws !== ws) return;
			fn(...args);
			this.pump();
		};
		ws.on("open", mine(() => this.session.handleOpen(now())));
		ws.on("message", mine((data: WebSocket.RawData) => this.session.handleFrame(frameText(data), now())));
		ws.on("unexpected-response", mine((_req: unknown, res: {statusCode?: number}) => {
			this.ws = null;
			ws.terminate();
			const status = res.statusCode ?? 0;
			const kind = status === 401 || status === 403 ? "unauthorized" : status === 404 ? "not_found" : status === 429 ? "rate_limited" : "unavailable";
			this.session.handleClose(kind, `the server refused the live connection (HTTP ${status})`, now());
		}));
		ws.on("error", mine((error: Error) => {
			this.ws = null;
			this.session.handleClose("transport", error.message, now());
		}));
		ws.on("close", mine(() => {
			this.ws = null;
			this.session.handleClose("transport", "the connection closed", now());
		}));
	}

	private dropSocket(): void {
		const ws = this.ws;
		this.ws = null;
		if (ws === null) return;
		ws.removeAllListeners();
		ws.on("error", () => undefined);
		if (ws.readyState === WebSocket.CONNECTING) ws.terminate();
		else ws.close();
	}
}
