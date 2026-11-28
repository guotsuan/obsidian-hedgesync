import {parseYaml, stringifyYaml} from "obsidian";
import {mergeMarkdownContent, splitMarkdownContent} from "./markdown";
import type {HedgeDocReference, MarkdownParts} from "./types";


type HedgeDocReferenceErrorCode =
	| "missing-frontmatter"
	| "missing-link-property"
	| "invalid-link-value";

export class HedgeDocReferenceError extends Error {
	readonly code: HedgeDocReferenceErrorCode;

	constructor(code: HedgeDocReferenceErrorCode, message: string) {
		super(message);
		this.name = "HedgeDocReferenceError";
		this.code = code;
	}
}

export interface ResolveReferenceOptions {
	linkProperty: string;
	defaultServerUrl: string;
}

export function resolveHedgeDocReference(
	markdown: string,
	options: ResolveReferenceOptions,
): HedgeDocReference {
	const propertyName = options.linkProperty.trim();
	if (propertyName.length === 0) {
		throw new HedgeDocReferenceError("invalid-link-value", "Frontmatter link property is not configured.");
	}

	const parts = splitMarkdownContent(markdown);
	const frontmatter = parseFrontmatter(parts.frontmatterBlock);
	const value = frontmatter[propertyName];

	if (value === undefined || value === null || (typeof value === "string" && value.trim().length === 0)) {
		throw new HedgeDocReferenceError(
			"missing-link-property",
			`Frontmatter property "${propertyName}" is missing or empty.`,
		);
	}

	return resolveReferenceValue(value, options.defaultServerUrl);
}

export function noteMetadata(parts: MarkdownParts, basename: string, linkProperty: string) {
	const properties = parts.frontmatterBlock === null ? {} : parseFrontmatter(parts.frontmatterBlock);
	const linkKey = linkProperty.trim();
	const title = linkKey === "title" ? null : getOptionalString(properties, "title");
	const tags = linkKey === "tags" ? undefined : normalizeTags(properties["tags"])?.join(", ");
	return {title: title ?? basename, tags};
}

function normalizeTags(value: unknown): string[] | undefined {
	if (value === null) return [];
	const list: unknown = typeof value === "string" ? value.split(",") : value;
	if (!Array.isArray(list)) return undefined;
	return list.filter((tag): tag is string => typeof tag === "string").map((tag) => tag.trim()).filter(Boolean);
}

export function buildHedgeDocDocument(
	body: string,
	metadata: ReturnType<typeof noteMetadata>,
	remote: MarkdownParts,
): string {
	const properties = remote.frontmatterBlock === null ? {} : parseFrontmatter(remote.frontmatterBlock);
	const tags = metadata.tags === "" ? undefined : metadata.tags ?? properties["tags"];
	if (properties["title"] === metadata.title && properties["tags"] === tags) {
		return mergeMarkdownContent(remote, body);
	}
	properties["title"] = metadata.title;
	if (tags === undefined) delete properties["tags"];
	else properties["tags"] = tags;
	return writeFrontmatter(properties, body);
}

export function writeFrontmatter(properties: Record<string, unknown>, body: string): string {
	return `---\n${stringifyYaml(properties).trimEnd()}\n---\n${body}`;
}

export function importedMetadata(parts: MarkdownParts): Record<string, unknown> {
	if (parts.frontmatterBlock === null) return {};
	try {
		const properties = parseFrontmatter(parts.frontmatterBlock);
		const title = getOptionalString(properties, "title");
		const tags = normalizeTags(properties["tags"]);
		return {
			...(title === null ? {} : {title}),
			...(tags?.length ? {tags} : {}),
		};
	} catch (error) {
		if (!(error instanceof HedgeDocReferenceError)) throw error;
		return {};
	}
}

function parseFrontmatter(frontmatterBlock: string | null): Record<string, unknown> {
	if (frontmatterBlock === null) {
		throw new HedgeDocReferenceError(
			"missing-frontmatter",
			"Note does not have frontmatter. Add a frontmatter block with a HedgeDoc link.",
		);
	}

	const frontmatterYaml = frontmatterBlock
		.replace(/^---[ \t]*\r?\n/, "")
		.replace(/(?:^|\r?\n)---[ \t]*(?:\r?\n)?$/, "");

	let parsedYaml: unknown;
	try {
		parsedYaml = parseYaml(frontmatterYaml);
	} catch (error) {
		const message = error instanceof Error ? error.message : String(error);
		throw new HedgeDocReferenceError(
			"invalid-link-value",
			`Could not parse YAML frontmatter: ${message}`,
		);
	}

	if (parsedYaml === null || parsedYaml === undefined) {
		return {};
	}

	if (!isObject(parsedYaml)) {
		throw new HedgeDocReferenceError(
			"invalid-link-value",
			"Frontmatter must be a YAML object.",
		);
	}

	return parsedYaml;
}

/** The reference a frontmatter link value (string or object) points to; throws if invalid. */
export function resolveReferenceValue(value: unknown, defaultServerUrl: string): HedgeDocReference {
	if (typeof value === "string") {
		const trimmedValue = value.trim();
		if (isHttpUrl(trimmedValue)) {
			return parseReferenceUrl(trimmedValue);
		}

		return buildReference(defaultServerUrl, trimmedValue);
	}

	if (isObject(value)) {
		const url = getOptionalString(value, "url")
			?? getOptionalString(value, "href")
			?? getOptionalString(value, "link");
		if (url !== null) {
			return parseReferenceUrl(url);
		}

		const noteId = getOptionalString(value, "noteId")
			?? getOptionalString(value, "id");
		if (noteId === null) {
			throw new HedgeDocReferenceError(
				"invalid-link-value",
				"Frontmatter link object must contain either a url or noteId/id field.",
			);
		}

		const serverUrl = getOptionalString(value, "serverUrl")
			?? getOptionalString(value, "server")
			?? defaultServerUrl;
		return buildReference(serverUrl, noteId);
	}

	throw new HedgeDocReferenceError(
		"invalid-link-value",
		"Frontmatter link value must be a string URL, note ID, or object with url/noteId.",
	);
}

function parseReferenceUrl(rawUrl: string): HedgeDocReference {
	let parsedUrl: URL;

	try {
		parsedUrl = new URL(rawUrl);
	} catch {
		throw new HedgeDocReferenceError("invalid-link-value", `Invalid HedgeDoc URL: ${rawUrl}`);
	}

	const pathWithoutTrailingSlash = parsedUrl.pathname.replace(/\/+$/, "");
	const pathSegments = pathWithoutTrailingSlash.split("/").filter((segment) => segment.length > 0);
	const rawNoteId = pathSegments[pathSegments.length - 1];

	if (rawNoteId === undefined) {
		throw new HedgeDocReferenceError(
			"invalid-link-value",
			`Could not determine note ID from URL: ${rawUrl}`,
		);
	}

	const noteId = decodeURIComponent(rawNoteId);
	const serverPath = pathSegments.slice(0, -1).join("/");
	const serverUrl = normalizeServerUrl(`${parsedUrl.origin}${serverPath.length > 0 ? `/${serverPath}` : ""}`);

	return {
		serverUrl,
		noteId,
		url: `${serverUrl}/${encodeURIComponent(noteId)}`,
	};
}

function buildReference(serverUrl: string, noteId: string): HedgeDocReference {
	const normalizedNoteId = noteId.trim().replace(/^\/+/, "").replace(/\/+$/, "");
	if (normalizedNoteId.length === 0) {
		throw new HedgeDocReferenceError("invalid-link-value", "HedgeDoc note ID is empty.");
	}

	const normalizedServerUrl = normalizeServerUrl(serverUrl);

	return {
		serverUrl: normalizedServerUrl,
		noteId: normalizedNoteId,
		url: `${normalizedServerUrl}/${encodeURIComponent(normalizedNoteId)}`,
	};
}

function normalizeServerUrl(serverUrl: string): string {
	const trimmedValue = serverUrl.trim();
	if (trimmedValue.length === 0) {
		throw new HedgeDocReferenceError(
			"invalid-link-value",
			"Missing HedgeDoc server URL. Set a default server URL in plugin settings or use a full document URL in frontmatter.",
		);
	}

	let parsedUrl: URL;
	try {
		parsedUrl = new URL(trimmedValue);
	} catch {
		throw new HedgeDocReferenceError(
			"invalid-link-value",
			`Invalid HedgeDoc server URL: ${trimmedValue}`,
		);
	}

	const normalizedPath = parsedUrl.pathname.replace(/\/+$/, "");
	return `${parsedUrl.origin}${normalizedPath === "/" ? "" : normalizedPath}`;
}

function getOptionalString(record: Record<string, unknown>, key: string): string | null {
	const value = record[key];
	if (typeof value !== "string") {
		return null;
	}

	const trimmedValue = value.trim();
	return trimmedValue.length > 0 ? trimmedValue : null;
}

function isHttpUrl(value: string): boolean {
	return /^https?:\/\//i.test(value);
}

function isObject(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}
