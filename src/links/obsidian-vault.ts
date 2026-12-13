/**
 * The vault as the link translator sees it, over Obsidian's metadata cache:
 * link resolution, which notes are linked to HedgeDoc notes on one server,
 * headings, and the vault's link format.
 */

import {type App, TFile} from "obsidian";
import {resolveReferenceValue} from "../reference";
import {serverKey} from "../server-key";
import type {LinkVault} from "./translator";

export interface ObsidianLinkVaultOptions {
	/** The server whose notes count as counterparts. */
	serverUrl: string;
	/** The frontmatter property holding a note's HedgeDoc link. */
	linkProperty: string;
	/** For links given as a note ID only. */
	defaultServerUrl: string;
	/** Upload URL to vault path, for images downloaded from the server. */
	uploads: Record<string, string>;
}

export class ObsidianLinkVault implements LinkVault {
	private readonly server: string;
	/** Note ID to vault path, built on first use. */
	private byNoteId: Map<string, string> | null = null;

	constructor(private readonly app: App, private readonly options: ObsidianLinkVaultOptions) {
		this.server = serverKey(options.serverUrl);
	}

	resolve(source: string, target: string): string | null {
		return this.app.metadataCache.getFirstLinkpathDest(target, source)?.path ?? null;
	}

	noteUrl(path: string): string | null {
		const reference = this.referenceOf(path);
		return reference !== null && serverKey(reference.serverUrl) === this.server ? reference.url : null;
	}

	noteFor(noteId: string): string | null {
		if (this.byNoteId === null) {
			this.byNoteId = new Map();
			for (const file of this.app.vault.getMarkdownFiles()) {
				const reference = this.referenceOf(file.path);
				if (reference !== null && serverKey(reference.serverUrl) === this.server) {
					this.byNoteId.set(reference.noteId, file.path);
				}
			}
		}
		const exact = this.byNoteId.get(noteId);
		if (exact !== undefined) return exact;
		const folded = [...this.byNoteId].filter(([id]) => id.toLowerCase() === noteId.toLowerCase());
		return folded.length === 1 ? folded[0]![1] : null;
	}

	headingTexts(path: string): string | null {
		const file = this.app.vault.getFileByPath(path);
		if (file === null) return null;
		const headings = this.app.metadataCache.getFileCache(file)?.headings ?? [];
		return JSON.stringify(headings.map((heading) => heading.heading));
	}

	linkTarget(source: string, path: string): string {
		const file = this.app.vault.getFileByPath(path);
		if (file !== null) return this.app.metadataCache.fileToLinktext(file, source, true);
		const name = path.split("/").pop() ?? path;
		return name.endsWith(".md") ? name.slice(0, -3) : name;
	}

	style(): "wikilink" | "markdown" {
		const vault = this.app.vault as unknown as {getConfig?: (key: string) => unknown};
		return vault.getConfig?.("useMarkdownLinks") === true ? "markdown" : "wikilink";
	}

	uploadUrl(path: string): string | null {
		for (const [url, file] of Object.entries(this.options.uploads)) {
			if (file === path) return url;
		}
		return null;
	}

	uploadFile(_source: string, url: string): string | null {
		const path = this.options.uploads[url];
		return path !== undefined && this.app.vault.getAbstractFileByPath(path) instanceof TFile ? path : null;
	}

	private referenceOf(path: string): {serverUrl: string; noteId: string; url: string} | null {
		const file = this.app.vault.getFileByPath(path);
		if (file === null) return null;
		const value: unknown = this.app.metadataCache.getFileCache(file)?.frontmatter?.[this.options.linkProperty];
		if (value === undefined || value === null) return null;
		try {
			return resolveReferenceValue(value, this.options.defaultServerUrl);
		} catch {
			return null;
		}
	}
}
