import {parseYaml, stringifyYaml} from "obsidian";
import {mergeMarkdownContent, splitMarkdownContent} from "./markdown";
import type {HedgeDocReference, MarkdownParts} from "./types";
import {getOptionalString, HedgeDocReferenceError, isObject, resolveReferenceValue} from "./reference";

export {HedgeDocReferenceError, resolveReferenceValue};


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
