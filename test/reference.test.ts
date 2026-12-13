import {strict as assert} from "node:assert";
import {test} from "node:test";
import {HedgeDocReferenceError, resolveReferenceValue} from "../src/reference";

const at = (value: unknown) => resolveReferenceValue(value, "https://default.example");

test("published, slide and action links name the note, not a path on the server", () => {
	for (const link of [
		"https://md.example.com/s/abc",
		"https://md.example.com/p/abc",
		"https://md.example.com/abc/publish",
		"https://md.example.com/abc/slide",
		"https://md.example.com/abc/download?x=1#top",
		{url: "https://md.example.com/s/abc"},
	]) {
		assert.deepEqual(at(link), {serverUrl: "https://md.example.com", noteId: "abc", url: "https://md.example.com/abc"}, JSON.stringify(link));
	}
	// Under a server path.
	assert.deepEqual(at("https://example.com/pad/s/my%20note"), {
		serverUrl: "https://example.com/pad",
		noteId: "my note",
		url: "https://example.com/pad/my%20note",
	});
});

test("a note named like an action is still a note", () => {
	assert.equal(at("https://md.example.com/publish").noteId, "publish");
	assert.equal(at("https://md.example.com/s").noteId, "s");
});

test("a malformed escape is an invalid link, not a crash", () => {
	assert.throws(() => at("https://md.example.com/%E0%A4"), (e) => e instanceof HedgeDocReferenceError && e.code === "invalid-link-value");
});

test("server URLs other than http(s) are rejected", () => {
	for (const server of ["ftp://md.example", "file:///x", "mailto:x"]) {
		assert.throws(() => resolveReferenceValue("abc", server), /http:\/\/ or https:\/\//);
		assert.throws(() => resolveReferenceValue({serverUrl: server, noteId: "abc"}, ""), /http:\/\/ or https:\/\//);
	}
});
