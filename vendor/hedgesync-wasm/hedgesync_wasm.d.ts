
/** The host's vault, as the link translation asks about it. Lookups answer null or undefined for "none". */
export interface LinkHost {
    resolve(source: string, target: string, wiki: boolean): string | null | undefined;
    noteUrl(path: string): string | null | undefined;
    noteFor(noteId: string): string | null | undefined;
    /** A JSON array of the note's heading texts. */
    headingTexts(path: string): string | null | undefined;
    linkTarget(source: string, path: string): string;
    style(): "wikilink" | "markdown";
    uploadUrl(path: string): string | null | undefined;
    uploadFile(source: string, url: string): string | null | undefined;
}



export class WasmSession {
    free(): void;
    [Symbol.dispose](): void;
    /**
     * Whether the note's permission lets this session edit.
     */
    canEdit(): boolean;
    /**
     * Ask to delete the note (owner only); a `deleted` event confirms.
     */
    deleteNote(): void;
    handleClose(kind: string, message: string, now: number): void;
    handleFrame(frame: string, now: number): void;
    handleOpen(now: number): void;
    handleTimeout(now: number): void;
    /**
     * The document has loaded and the session hasn't stopped.
     */
    isReady(): boolean;
    isStopped(): boolean;
    isSynchronized(): boolean;
    /**
     * `{"text":…,"mergedOthers":bool}`
     */
    merge(base: string, local: string, now: number): string;
    /**
     * `options`: `{"serverUrl","noteId","signedIn"?,"ackTimeoutMs"?,
     * "connectTimeoutMs"?,"reconnect"?: bool (default true),"maxNoteLen"?}`.
     */
    constructor(options: string, now: number);
    nextDeadline(): number | undefined;
    /**
     * `{"title","permission","owner","lastChangeUser","updateTime"}`
     */
    noteInfo(): string;
    /**
     * `{"type":"connect"}`, `{"type":"send","frame":…}`, `{"type":"close"}`, or undefined.
     */
    pollAction(): string | undefined;
    pollEvent(): string | undefined;
    replaceIfUnchanged(base: string, local: string, now: number): boolean;
    revision(): number;
    /**
     * Show others this session's cursor (zero-based line, column in UTF-16
     * code units); call without arguments to hide it.
     */
    setCursor(line?: number | null, ch?: number | null): void;
    /**
     * Ask to change the note's permission (owner only). HedgeDoc doesn't
     * answer refusals: wait for a `noteInfo` event with the new permission.
     */
    setPermission(permission: string): void;
    setText(text: string, now: number): void;
    socketUrl(): string;
    stop(): void;
    /**
     * Apply a local edit (an ot.js operation as JSON) and send it.
     */
    submit(operation: string, now: number): void;
    text(): string;
    /**
     * Everyone connected to the note: `[{"id","userId","login","name",
     * "color","photo","cursor":{"line","ch"}|null,"idle","self"}]`, with
     * cursor columns in UTF-16 code units.
     */
    users(): string;
}

/**
 * The pair of the host text `host_text` and HedgeDoc's `remote` agreed on
 * now (after a pull, a push or a merge), as a string to keep.
 */
export function agree_links(host: LinkHost, options: string, path: string, host_text: string, remote: string): string;

/**
 * The request for an API call: `{"method","url","headers":{...},"body"?}`.
 * Send it without following redirects.
 */
export function apiRequest(call: string): string;

/**
 * The call's result (JSON) from the server's answer: `status`, `headers`
 * as `[[name, value], ...]` (one pair per `Set-Cookie`), and the body.
 */
export function apiResult(call: string, status: number, headers: string, body: Uint8Array | number[]): string;

/**
 * The text after applying `operation`.
 */
export function apply(operation: string, text: string): string;

/**
 * `a` then `b` as one operation.
 */
export function compose(a: string, b: string): string;

/**
 * The smallest operation turning `a` into `b` (lines first, then
 * characters), as ot.js JSON.
 */
export function diff(a: string, b: string): string;

/**
 * The files other than notes that `body` embeds, as a JSON array of vault
 * paths (to upload before rendering).
 */
export function embedded_files(host: LinkHost, options: string, path: string, body: string): string;

/**
 * The pure merge: `{"text","mergedOthers","operation"}`.
 */
export function merge(base: string, local: string, current: string): string;

/**
 * HedgeDoc's new text `remote` in host terms, from the pair both sides
 * last agreed on: untouched text comes back as the host wrote it, and only
 * changed text is unrendered.
 */
export function pull_links(host: LinkHost, options: string, path: string, pair: string, remote: string): string;

/**
 * The host body `body` of the note `path` as HedgeDoc should hold it:
 * `{"remote","pair","warnings"}`, where `pair` is to be kept (as the
 * string it is) for [`pull_links`] once HedgeDoc holds `remote`.
 */
export function render_links(host: LinkHost, options: string, path: string, body: string): string;

/**
 * `[a', b']` such that `apply(apply(s, a), b') == apply(apply(s, b), a')`;
 * on equal positions `a`'s inserts go first.
 */
export function transform(a: string, b: string): string;

export type InitInput = RequestInfo | URL | Response | BufferSource | WebAssembly.Module;

export interface InitOutput {
    readonly memory: WebAssembly.Memory;
    readonly __wbg_wasmsession_free: (a: number, b: number) => void;
    readonly agree_links: (a: unknown, b: number, c: number, d: number, e: number, f: number, g: number, h: number, i: number) => [number, number, number, number];
    readonly apiRequest: (a: number, b: number) => [number, number, number, number];
    readonly apiResult: (a: number, b: number, c: number, d: number, e: number, f: number, g: number) => [number, number, number, number];
    readonly apply: (a: number, b: number, c: number, d: number) => [number, number, number, number];
    readonly compose: (a: number, b: number, c: number, d: number) => [number, number, number, number];
    readonly diff: (a: number, b: number, c: number, d: number) => [number, number];
    readonly embedded_files: (a: unknown, b: number, c: number, d: number, e: number, f: number, g: number) => [number, number, number, number];
    readonly merge: (a: number, b: number, c: number, d: number, e: number, f: number) => [number, number, number, number];
    readonly pull_links: (a: unknown, b: number, c: number, d: number, e: number, f: number, g: number, h: number, i: number) => [number, number, number, number];
    readonly render_links: (a: unknown, b: number, c: number, d: number, e: number, f: number, g: number) => [number, number, number, number];
    readonly transform: (a: number, b: number, c: number, d: number) => [number, number, number, number];
    readonly wasmsession_canEdit: (a: number) => number;
    readonly wasmsession_deleteNote: (a: number) => [number, number];
    readonly wasmsession_handleClose: (a: number, b: number, c: number, d: number, e: number, f: number) => void;
    readonly wasmsession_handleFrame: (a: number, b: number, c: number, d: number) => void;
    readonly wasmsession_handleOpen: (a: number, b: number) => void;
    readonly wasmsession_handleTimeout: (a: number, b: number) => void;
    readonly wasmsession_isReady: (a: number) => number;
    readonly wasmsession_isStopped: (a: number) => number;
    readonly wasmsession_isSynchronized: (a: number) => number;
    readonly wasmsession_merge: (a: number, b: number, c: number, d: number, e: number, f: number) => [number, number, number, number];
    readonly wasmsession_new: (a: number, b: number, c: number) => [number, number, number];
    readonly wasmsession_nextDeadline: (a: number) => [number, number];
    readonly wasmsession_noteInfo: (a: number) => [number, number];
    readonly wasmsession_pollAction: (a: number) => [number, number];
    readonly wasmsession_pollEvent: (a: number) => [number, number];
    readonly wasmsession_replaceIfUnchanged: (a: number, b: number, c: number, d: number, e: number, f: number) => [number, number, number];
    readonly wasmsession_revision: (a: number) => number;
    readonly wasmsession_setCursor: (a: number, b: number, c: number) => void;
    readonly wasmsession_setPermission: (a: number, b: number, c: number) => [number, number];
    readonly wasmsession_setText: (a: number, b: number, c: number, d: number) => [number, number];
    readonly wasmsession_socketUrl: (a: number) => [number, number];
    readonly wasmsession_stop: (a: number) => void;
    readonly wasmsession_submit: (a: number, b: number, c: number, d: number) => [number, number];
    readonly wasmsession_text: (a: number) => [number, number];
    readonly wasmsession_users: (a: number) => [number, number];
    readonly __wbindgen_malloc: (a: number, b: number) => number;
    readonly __wbindgen_realloc: (a: number, b: number, c: number, d: number) => number;
    readonly __wbindgen_free: (a: number, b: number, c: number) => void;
    readonly __wbindgen_externrefs: WebAssembly.Table;
    readonly __externref_table_dealloc: (a: number) => void;
    readonly __wbindgen_start: () => void;
}

export type SyncInitInput = BufferSource | WebAssembly.Module;

/**
 * Instantiates the given `module`, which can either be bytes or
 * a precompiled `WebAssembly.Module`.
 *
 * @param {{ module: SyncInitInput }} module - Passing `SyncInitInput` directly is deprecated.
 *
 * @returns {InitOutput}
 */
export function initSync(module: { module: SyncInitInput } | SyncInitInput): InitOutput;

/**
 * If `module_or_path` is {RequestInfo} or {URL}, makes a request and
 * for everything else, calls `WebAssembly.instantiate` directly.
 *
 * @param {{ module_or_path: InitInput | Promise<InitInput> }} module_or_path - Passing `InitInput` directly is deprecated.
 *
 * @returns {Promise<InitOutput>}
 */
export default function __wbg_init (module_or_path: { module_or_path: InitInput | Promise<InitInput> } | InitInput | Promise<InitInput>): Promise<InitOutput>;
