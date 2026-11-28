const MATH_DELIMITER = /^ {0,3}\$\$[ \t]*\r?$/;
const LIST_SIGN = /^ {0,3}[+-][ \t]/;
const FORMATTED_SIGN = /^ {0,3}[+-]\u00a0/;
const FENCE = /^ {0,3}(`{3,}|~{3,})([^\r\n]*)/;

/**
 * Markdown doesn't recognize NBSP as the space after a list marker.
 * HedgeDoc's math parser converts it back to a space for MathJax.
 * Each replacement preserves line lengths and editor offsets.
 */
export function formatHedgeDocMath(body: string): string {
	return replaceSignSpace(body, LIST_SIGN, "\u00a0");
}

export function restoreHedgeDocMath(body: string): string {
	return body.includes("\u00a0") ? replaceSignSpace(body, FORMATTED_SIGN, " ") : body;
}

function replaceSignSpace(body: string, pattern: RegExp, replacement: string): string {
	if (!body.includes("$$")) return body;

	const lines = body.split("\n");
	let pending: {line: number; column: number}[] | null = null;
	let fence: string | undefined;
	let changed = false;
	for (const [index, line] of lines.entries()) {
		const match = FENCE.exec(line);
		const marker = match?.[1];
		const info = match?.[2] ?? "";
		if (fence !== undefined) {
			if (marker?.startsWith(fence) && info.trim() === "") fence = undefined;
		} else if (marker !== undefined && !(marker.startsWith("`") && info.includes("`"))) {
			pending = null;
			fence = marker;
		} else if (MATH_DELIMITER.test(line)) {
			if (pending === null) {
				pending = [];
			} else {
				for (const {line: target, column} of pending) {
					const original = lines[target]!;
					lines[target] = original.slice(0, column) + replacement + original.slice(column + 1);
					changed = true;
				}
				pending = null;
			}
		} else if (pending !== null) {
			const sign = pattern.exec(line);
			if (sign !== null) pending.push({line: index, column: sign[0].length - 1});
		}
	}
	return changed ? lines.join("\n") : body;
}
