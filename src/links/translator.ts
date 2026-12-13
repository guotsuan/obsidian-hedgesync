/**
 * Links between a note's vault form and its HedgeDoc form, with the rules
 * hedgesync's core shares with Vulcan's HedgeDoc routes: a link to a note
 * linked to a HedgeDoc note on the same server reaches HedgeDoc as that
 * note's URL, a heading link gets HedgeDoc's anchor, a link HedgeDoc cannot
 * follow shows as its label, and links added in HedgeDoc come back as vault
 * links. Because both use the same rules, a note synced by this plugin and
 * by a Vulcan route gets the same HedgeDoc text from both.
 *
 * Each note keeps the pair both sides last agreed on (both forms and where
 * they differ), so text nobody touched in HedgeDoc comes back exactly as
 * written in the vault. The pair is an opaque string from the core.
 *
 * Free of Obsidian imports; the plugin supplies a LinkVault.
 */

import {call, core} from "../hedgedoc/core";
import type {LinkHost} from "../../vendor/hedgesync-wasm/hedgesync_wasm.js";

/**
 * What the core asks about the vault. Lookups answer null for "none".
 * Paths are vault paths.
 */
export interface LinkVault extends LinkHost {
	/** The file a link target (as written, without heading) resolves to from `source`. */
	resolve(source: string, target: string, wiki: boolean): string | null;
	/** The URL of the HedgeDoc note on the translator's server a vault note is linked to. */
	noteUrl(path: string): string | null;
	/** The vault note linked to the server's note `noteId` (alias or ID). */
	noteFor(noteId: string): string | null;
	/** The headings of a vault note in order, as a JSON array of their Markdown texts. */
	headingTexts(path: string): string | null;
	/** How a new link from `source` names `path` (a note without `.md`). */
	linkTarget(source: string, path: string): string;
	style(): "wikilink" | "markdown";
	/** The upload URL HedgeDoc has the vault file `path` under. */
	uploadUrl(path: string): string | null;
	/** The vault file the upload `url` is, once downloaded. */
	uploadFile(source: string, url: string): string | null;
}

/** The vault and HedgeDoc texts a pair holds, or null for no (or a bad) pair. */
export function pairTexts(pair: string | undefined): {local: string; remote: string} | null {
	if (pair === undefined) return null;
	try {
		const parsed = JSON.parse(pair) as {host?: unknown; remote?: unknown};
		if (typeof parsed.host === "string" && typeof parsed.remote === "string") return {local: parsed.host, remote: parsed.remote};
	} catch {
		// A bad pair counts as none.
	}
	return null;
}

export interface Rendered {
	/** The note body as HedgeDoc should hold it. */
	remote: string;
	/** The pair to keep once HedgeDoc holds `remote`. */
	pair: string;
	/** Links HedgeDoc cannot follow, shown there as their labels. */
	warnings: string[];
}

export class LinkTranslator {
	private readonly options: string;

	constructor(private readonly vault: LinkVault, readonly serverUrl: string, headerStyle: string) {
		this.options = JSON.stringify({serverUrl, headerStyle});
	}

	/** The vault body of the note `path` as HedgeDoc should hold it. */
	render(path: string, body: string): Rendered {
		return JSON.parse(call(() => core().render_links(this.vault, this.options, path, body))) as Rendered;
	}

	/**
	 * HedgeDoc's text `remote` in vault terms, from the pair last agreed on
	 * (none: everything is translated).
	 */
	pull(path: string, pair: string | undefined, remote: string): string {
		return call(() => core().pull_links(this.vault, this.options, path, pair ?? "", remote));
	}

	/** The pair of the vault body `body` and HedgeDoc's `remote`, agreed on now. */
	agree(path: string, body: string, remote: string): string {
		return call(() => core().agree_links(this.vault, this.options, path, body, remote));
	}

	/** The files other than notes `body` embeds. */
	embeddedFiles(path: string, body: string): string[] {
		return JSON.parse(call(() => core().embedded_files(this.vault, this.options, path, body))) as string[];
	}
}

/**
 * A live session's view of one note under translation: the vault form of
 * HedgeDoc's text, kept in step with it through the pair.
 */
export class NoteTranslation {
	/** The vault form and HedgeDoc's form of the text both sides hold. */
	local: string;
	remote: string;

	constructor(
		private readonly translator: LinkTranslator,
		private readonly path: () => string,
		private pair: string | undefined,
		/** Called whenever the pair changes, to keep it. */
		private readonly onPair: (pair: string) => void = () => undefined,
	) {
		const texts = pairTexts(pair);
		if (texts === null) this.pair = undefined;
		this.local = texts?.local ?? "";
		this.remote = texts?.remote ?? "";
	}

	/** The pair to keep. */
	currentPair(): string | undefined {
		return this.pair;
	}

	/** HedgeDoc's text `remote` in vault terms; the pair follows it. */
	toLocal(remote: string): string {
		if (this.pair !== undefined && remote === this.remote) return this.local;
		const local = this.translator.pull(this.path(), this.pair, remote);
		this.agreeOn(local, remote);
		return local;
	}

	/** What HedgeDoc should hold to replace its text with the vault body `local`. */
	overwrite(local: string): string {
		const rendered = this.translator.render(this.path(), local);
		this.pair = rendered.pair;
		this.local = local;
		this.remote = rendered.remote;
		this.onPair(rendered.pair);
		return rendered.remote;
	}

	/**
	 * What HedgeDoc should hold after the vault body went from `base` to
	 * `local` while HedgeDoc holds `current`: the edit, rendered, merged onto
	 * HedgeDoc's text (others' changes and HedgeDoc's own forms elsewhere
	 * stay). Call toLocal with HedgeDoc's text once it is sent.
	 */
	outgoing(base: string, local: string, current: string): string {
		const baseRemote = this.pair !== undefined && base === this.local ? this.remote : this.translator.render(this.path(), base).remote;
		const localRemote = this.translator.render(this.path(), local).remote;
		const merged = (JSON.parse(call(() => core().merge(baseRemote, localRemote, current))) as {text: string}).text;
		this.agreeOn(local, localRemote);
		return merged;
	}

	private agreeOn(local: string, remote: string): void {
		this.pair = this.translator.agree(this.path(), local, remote);
		this.local = local;
		this.remote = remote;
		this.onPair(this.pair);
	}
}
