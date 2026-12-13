/**
 * The bytes of hedgesync's WASM core, read from vendor/ (tests, development).
 * The release build replaces this module with one that embeds the bytes in
 * main.js (see esbuild.config.mjs), since a plugin ships a single file.
 */

import {readFileSync} from "node:fs";

export function loadWasmBytes(): Uint8Array {
	return readFileSync(new URL("../../vendor/hedgesync-wasm/hedgesync_wasm_bg.wasm", import.meta.url));
}
