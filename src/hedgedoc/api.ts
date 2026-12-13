/**
 * HedgeDoc 1's HTTP API. The core builds each request and reads the answer;
 * the plugin's transport sends it (never following redirects: new notes
 * and public links are only reported in a redirect).
 */

import {asHedgeDocError, core} from "./core";
import {buildNoteUrl, normalizeCookie} from "./cookie";

export interface HttpRequest {
	url: string;
	method: string;
	headers: Record<string, string>;
	body?: string;
}

export interface HttpResponse {
	status: number;
	/** Lowercase names; several Set-Cookie headers joined by newlines. */
	headers: Record<string, string>;
	arrayBuffer(): Promise<ArrayBuffer>;
}

/** Sends a request without following redirects. */
export type RequestFn = (request: HttpRequest) => Promise<HttpResponse>;

/** A note in the user's history on a server. */
export interface HistoryEntry {
	id: string;
	text: string;
	time: number;
	tags: string[];
	pinned: boolean;
}

export interface Profile {
	id: string;
	name: string;
	photo: string | null;
}

export interface NoteLinks {
	edit: string;
	view: string;
	both: string;
	publish: string;
	slide: string;
	download: string;
}

export class HedgeDocApi {
	readonly cookie: string | undefined;

	constructor(readonly serverUrl: string, cookie: string | undefined, private readonly request: RequestFn) {
		this.serverUrl = serverUrl.replace(/\/+$/, "");
		this.cookie = cookie !== undefined ? normalizeCookie(cookie) : undefined;
	}

	private async run<T>(call: Record<string, unknown>): Promise<T> {
		const wasm = core();
		const spec = JSON.stringify({...call, serverUrl: this.serverUrl, cookie: this.cookie});
		let request: HttpRequest;
		try {
			request = JSON.parse(wasm.apiRequest(spec)) as HttpRequest;
		} catch (error) {
			throw asHedgeDocError(error);
		}
		const response = await this.request({...request, body: request.body ?? undefined});
		const headers: [string, string][] = [];
		for (const [name, value] of Object.entries(response.headers)) {
			const lower = name.toLowerCase();
			if (lower === "set-cookie") for (const cookie of value.split("\n")) headers.push([lower, cookie]);
			else headers.push([lower, value]);
		}
		const body = new Uint8Array(await response.arrayBuffer());
		try {
			return JSON.parse(wasm.apiResult(spec, response.status, JSON.stringify(headers), body)) as T;
		} catch (error) {
			throw asHedgeDocError(error);
		}
	}

	/** A fresh anonymous session cookie. */
	anonymousSession(): Promise<string> {
		return this.run({call: "anonymousSession"});
	}

	/** The note's Markdown as the server last saved it. */
	download(noteId: string): Promise<string> {
		return this.run({call: "download", noteId});
	}

	/** Create a note; HedgeDoc picks its ID. */
	create(text: string): Promise<{serverUrl: string; noteId: string}> {
		return this.run({call: "create", text});
	}

	/** Links to the note; resolving the public ones fails for a missing note. */
	async links(noteId: string): Promise<NoteLinks> {
		const edit = buildNoteUrl(this.serverUrl, noteId);
		const [publish, slide] = await Promise.all([
			this.run<string>({call: "publicUrl", noteId, view: "published"}),
			this.run<string>({call: "publicUrl", noteId, view: "slides"}),
		]);
		return {edit, view: `${edit}?view`, both: `${edit}?both`, publish, slide, download: `${edit}/download`};
	}

	/** The signed-in user; an `unauthorized` HedgeDocError for anonymous or expired sessions. */
	profile(): Promise<Profile> {
		return this.run({call: "profile"});
	}

	async history(): Promise<HistoryEntry[]> {
		const entries = await this.run<{id: string; title: string; time: number; tags: string[]; pinned: boolean}[]>({call: "history"});
		return entries.map((e) => ({id: e.id, text: e.title, time: e.time, tags: e.tags, pinned: e.pinned}));
	}

	/** The server's heading-id style and upload settings, from /config. */
	conventions(): Promise<{headerStyle: string; uploads: boolean; uploadTypes: string[]}> {
		return this.run({call: "conventions"});
	}

	setHistoryPinned(noteId: string, pinned: boolean): Promise<void> {
		return this.run({call: "setHistoryPinned", noteId, pinned});
	}
}
