/**
 * Link translation for the plugin: whether it is on, a translator per
 * server (with the server's heading style), and the pair each note keeps.
 */

import type {HedgeDocService} from "../hedgedoc-service";
import type ObsidianHedgeSyncPlugin from "../main";
import {serverKey} from "../server-key";
import type {HedgeDocReference} from "../types";
import {ObsidianLinkVault} from "./obsidian-vault";
import {LinkTranslator, NoteTranslation} from "./translator";

const SAVE_DELAY_MS = 2000;

export class LinkSupport {
	/** Heading style per server key, read once per server. */
	private readonly styles = new Map<string, Promise<string>>();
	private saveTimer: number | null = null;

	constructor(private readonly plugin: ObsidianHedgeSyncPlugin, private readonly service: HedgeDocService) {}

	get enabled(): boolean {
		return this.plugin.settings.translateLinks;
	}

	/** A translator for notes on the reference's server, or null when translation is off. */
	async translator(reference: HedgeDocReference): Promise<LinkTranslator | null> {
		if (!this.enabled) return null;
		const settings = this.plugin.settings;
		const vault = new ObsidianLinkVault(this.plugin.app, {
			serverUrl: reference.serverUrl,
			linkProperty: settings.frontmatterLinkProperty,
			defaultServerUrl: settings.defaultServerUrl,
			uploads: {},
		});
		return new LinkTranslator(vault, reference.serverUrl, await this.headerStyle(reference.serverUrl));
	}

	/** A live session's translation of the note at `path()`, or null when translation is off. */
	async noteTranslation(path: () => string, reference: HedgeDocReference): Promise<NoteTranslation | null> {
		const translator = await this.translator(reference);
		if (translator === null) return null;
		return new NoteTranslation(translator, path, this.pair(path()), (pair) => this.setPair(path(), pair));
	}

	pair(path: string): string | undefined {
		return this.plugin.settings.linkPairs[path];
	}

	setPair(path: string, pair: string): void {
		if (this.plugin.settings.linkPairs[path] === pair) return;
		this.plugin.settings.linkPairs[path] = pair;
		this.scheduleSave();
	}

	rename(oldPath: string, newPath: string): void {
		const pairs = this.plugin.settings.linkPairs;
		const pair = pairs[oldPath];
		if (pair === undefined) return;
		delete pairs[oldPath];
		pairs[newPath] = pair;
		this.scheduleSave();
	}

	forget(path: string): void {
		if (this.plugin.settings.linkPairs[path] === undefined) return;
		delete this.plugin.settings.linkPairs[path];
		this.scheduleSave();
	}

	/** Write pending pairs now (on unload). */
	async flush(): Promise<void> {
		if (this.saveTimer === null) return;
		window.clearTimeout(this.saveTimer);
		this.saveTimer = null;
		await this.plugin.saveSettings();
	}

	private headerStyle(serverUrl: string): Promise<string> {
		const key = serverKey(serverUrl);
		let style = this.styles.get(key);
		if (style === undefined) {
			style = this.service.api(serverUrl).conventions().then((c) => c.headerStyle, (error: unknown) => {
				// Read it again next time; HedgeDoc's default meanwhile.
				this.styles.delete(key);
				console.warn("[hedgesync] could not read the server's heading style", error);
				return "keep-case";
			});
			this.styles.set(key, style);
		}
		return style;
	}

	private scheduleSave(): void {
		if (this.saveTimer !== null) return;
		this.saveTimer = window.setTimeout(() => {
			this.saveTimer = null;
			this.plugin.saveSettings().catch((error: unknown) => console.error("[hedgesync] could not save link pairs", error));
		}, SAVE_DELAY_MS);
	}
}
