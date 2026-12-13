import type {HedgeDocReference} from "./types";

export type HedgeDocReferenceErrorCode =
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

/** Action routes HedgeDoc 1 serves under a note, as in `/{id}/publish`. */
const NOTE_ACTIONS = new Set(["publish", "slide", "download", "info", "revision", "pdf", "gist"]);

/**
 * The note a pasted HedgeDoc URL points to. The note ID is the last path
 * segment, after dropping an action suffix (`/{id}/publish`, ...) and the
 * `s`/`p` prefix of published and slide links (`/s/{id}`); query and
 * fragment are ignored. Same rules as the hedgesync CLI.
 */
/** The note a HedgeDoc URL points to (editor, published, slide or action links). */
export function parseReferenceUrl(rawUrl: string): HedgeDocReference {
	let parsedUrl: URL;

	try {
		parsedUrl = new URL(rawUrl);
	} catch {
		throw new HedgeDocReferenceError("invalid-link-value", `Invalid HedgeDoc URL: ${rawUrl}`);
	}

	const pathSegments = parsedUrl.pathname.split("/").filter((segment) => segment.length > 0);
	if (pathSegments.length >= 2 && NOTE_ACTIONS.has(pathSegments[pathSegments.length - 1]!)) {
		pathSegments.pop();
	}
	const rawNoteId = pathSegments.pop();

	if (rawNoteId === undefined) {
		throw new HedgeDocReferenceError(
			"invalid-link-value",
			`Could not determine note ID from URL: ${rawUrl}`,
		);
	}

	let noteId: string;
	try {
		noteId = decodeURIComponent(rawNoteId);
	} catch {
		throw new HedgeDocReferenceError("invalid-link-value", `Invalid HedgeDoc URL: ${rawUrl}`);
	}
	const prefix = pathSegments[pathSegments.length - 1];
	if (prefix === "s" || prefix === "p") {
		pathSegments.pop();
	}
	const serverPath = pathSegments.join("/");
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

	if (parsedUrl.protocol !== "http:" && parsedUrl.protocol !== "https:") {
		throw new HedgeDocReferenceError(
			"invalid-link-value",
			`HedgeDoc server URLs must start with http:// or https://: ${trimmedValue}`,
		);
	}

	const normalizedPath = parsedUrl.pathname.replace(/\/+$/, "");
	return `${parsedUrl.origin}${normalizedPath === "/" ? "" : normalizedPath}`;
}

export function getOptionalString(record: Record<string, unknown>, key: string): string | null {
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

export function isObject(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}
