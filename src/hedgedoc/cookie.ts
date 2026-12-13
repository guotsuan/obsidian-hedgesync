/** Session cookies as a user pastes them. */

const DEFAULT_SESSION_COOKIE = "connect.sid";
const COOKIE_PAIR = /^([^=\s;]+)=(.*)$/;
const COOKIE_ATTRIBUTES = new Set(["path", "domain", "expires", "max-age", "secure", "httponly", "samesite", "priority", "partitioned"]);

/**
 * A Cookie header value from what a user pasted: `name=value` pairs (cookie
 * attributes dropped), or a bare value, taken as HedgeDoc's `connect.sid`.
 */
export function normalizeCookie(cookie: string): string {
	const parts = cookie.split(";").map((p) => p.trim()).filter(Boolean);
	if (parts.length === 0) return "";
	const pairs: string[] = [];
	for (const part of parts) {
		const m = COOKIE_PAIR.exec(part);
		if (m && !COOKIE_ATTRIBUTES.has((m[1] as string).toLowerCase())) pairs.push(`${m[1]}=${m[2]}`);
	}
	return pairs.length > 0 ? pairs.join("; ") : `${DEFAULT_SESSION_COOKIE}=${parts[0]}`;
}

/** A note's editor URL. */
export function buildNoteUrl(serverUrl: string, noteId: string): string {
	return `${serverUrl.replace(/\/+$/, "")}/${encodeURIComponent(noteId)}`;
}
