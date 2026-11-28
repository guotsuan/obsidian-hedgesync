import {strict as assert} from "node:assert";
import {test} from "node:test";
import {formatHedgeDocMath, restoreHedgeDocMath} from "../src/hedgedoc-math";

test("formats list-like signs in display math without changing line lengths", () => {
	const local = "+ list\r\n\r\n$$\r\nx\r\n+ y\r\n  - z\r\n+q\r\n$$\r\n";
	const remote = "+ list\r\n\r\n$$\r\nx\r\n+\u00a0y\r\n  -\u00a0z\r\n+q\r\n$$\r\n";
	assert.equal(formatHedgeDocMath(local), remote);
	assert.equal(formatHedgeDocMath(remote), remote);
	assert.equal(restoreHedgeDocMath(remote), local);
	assert.equal(local.length, remote.length);
});

test("skips fenced examples, ordinary lists, inline math and incomplete formulas", () => {
	const body = [
		"````markdown", "$$", "+ y", "```", "$$", "````",
		"~~~", "$$", "- y", "$$", "~~~",
		"+ normal list", "", "$x + y$", "", "$$", "+ incomplete",
	].join("\n");
	assert.equal(formatHedgeDocMath(body), body);
	assert.equal(restoreHedgeDocMath("a\u00a0b\n+\u00a0ordinary text"), "a\u00a0b\n+\u00a0ordinary text");
});
