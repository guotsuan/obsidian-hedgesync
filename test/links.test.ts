import {strict as assert} from "node:assert";
import {test} from "node:test";
import {type LinkVault, LinkTranslator, NoteTranslation, pairTexts} from "../src/links/translator";

/** Notes.md is linked to https://md.example/notes; Plan.md has no counterpart. */
function vault(): LinkVault {
	const files = new Set(["Notes.md", "Plan.md", "Other.md"]);
	return {
		resolve: (_source, target) => {
			const path = target.endsWith(".md") ? target : `${target}.md`;
			return files.has(path) ? path : null;
		},
		noteUrl: (path) => (path === "Notes.md" ? "https://md.example/notes" : null),
		noteFor: (id) => (id === "notes" ? "Notes.md" : null),
		headingTexts: (path) => (path === "Notes.md" ? JSON.stringify(["Next steps"]) : files.has(path) ? "[]" : null),
		linkTarget: (_source, path) => path.replace(/\.md$/, ""),
		style: () => "wikilink",
		uploadUrl: () => null,
		uploadFile: () => null,
	};
}

const translator = () => new LinkTranslator(vault(), "https://md.example", "keep-case");

test("a body renders for HedgeDoc and comes back as written", () => {
	const t = translator();
	const body = "See [[Notes#Next steps]] and [[Plan]].\n";
	const rendered = t.render("Other.md", body);
	assert.equal(rendered.remote, "See [Notes > Next steps](https://md.example/notes#Next-steps) and Plan.\n");
	assert.equal(rendered.warnings.length, 1);
	assert.equal(t.pull("Other.md", rendered.pair, rendered.remote), body);
	assert.deepEqual(pairTexts(rendered.pair), {local: body, remote: rendered.remote});
});

test("links added in HedgeDoc become vault links; untouched text stays", () => {
	const t = translator();
	const body = "A [[Notes|x]]\n";
	const {remote, pair} = t.render("Other.md", body);
	const edited = `${remote}More in [notes](https://md.example/notes).\n`;
	assert.equal(t.pull("Other.md", pair, edited), "A [[Notes|x]]\nMore in [[Notes|notes]].\n");
});

test("a note translation merges local edits onto HedgeDoc's text", () => {
	const t = translator();
	const pairs: string[] = [];
	const body = "one [[Notes]]\ntwo\n";
	const n = new NoteTranslation(t, () => "Other.md", undefined, (pair) => pairs.push(pair));
	const remote = n.overwrite(body);
	assert.equal(remote, "one [Notes](https://md.example/notes)\ntwo\n");
	// Someone adds a line in HedgeDoc while the vault edits another.
	const current = `zero\n${remote}`;
	const sent = n.outgoing(body, "one [[Notes]]\nTWO\n", current);
	assert.equal(sent, "zero\none [Notes](https://md.example/notes)\nTWO\n");
	assert.equal(n.toLocal(sent), "zero\none [[Notes]]\nTWO\n");
	assert.equal(pairTexts(n.currentPair())?.local, "zero\none [[Notes]]\nTWO\n");
	assert.ok(pairs.length >= 2);
});
