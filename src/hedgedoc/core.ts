/**
 * hedgesync's Rust core (protocol, OT, merging, HTTP calls), compiled to
 * WASM. Loaded on first use; errors come back as HedgeDocError with the
 * core's error kind.
 */

import * as wasm from "../../vendor/hedgesync-wasm/hedgesync_wasm.js";
import {loadWasmBytes} from "./wasm-bytes";

let loaded = false;

/** The WASM module, instantiated on first use. */
export function core(): typeof wasm {
	if (!loaded) {
		wasm.initSync({module: loadWasmBytes()});
		loaded = true;
	}
	return wasm;
}

/** What went wrong, as the core classifies it. */
export type ErrorKind =
	| "unauthorized" | "forbidden" | "not_found" | "incompatible_server" | "rate_limited"
	| "unavailable" | "protocol" | "transport" | "timeout" | "too_large" | "cancelled";

export class HedgeDocError extends Error {
	constructor(readonly kind: ErrorKind, message: string) {
		super(message);
		this.name = "HedgeDocError";
	}
}

/** Run a core call, turning its `{"kind","message"}` errors into HedgeDocErrors. */
export function call<T>(fn: () => T): T {
	try {
		return fn();
	} catch (error) {
		throw asHedgeDocError(error);
	}
}

export function asHedgeDocError(error: unknown): unknown {
	if (!(error instanceof Error)) return error;
	try {
		const parsed = JSON.parse(error.message) as {kind?: ErrorKind; message?: string};
		if (typeof parsed.kind === "string" && typeof parsed.message === "string") {
			return new HedgeDocError(parsed.kind, parsed.message);
		}
	} catch {
		// Not one of the core's errors.
	}
	return error;
}
