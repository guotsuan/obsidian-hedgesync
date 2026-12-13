/**
 * ot.js text operations as HedgeDoc 1 exchanges them: retain n (n > 0),
 * insert "text", delete n (as -n). Offsets count UTF-16 code units, like
 * JavaScript strings. Transform, compose, apply and diff run in the core.
 */

import {call, core} from "./core";

export type Op = number | string;

export class TextOperation {
	readonly ops: Op[] = [];

	static isRetain(op: Op): op is number {
		return typeof op === "number" && op > 0;
	}

	static isInsert(op: Op): op is string {
		return typeof op === "string";
	}

	static isDelete(op: Op): op is number {
		return typeof op === "number" && op < 0;
	}

	static fromJSON(ops: Op[]): TextOperation {
		const operation = new TextOperation();
		for (const op of ops) {
			if (TextOperation.isRetain(op)) operation.retain(op);
			else if (TextOperation.isInsert(op)) operation.insert(op);
			else if (TextOperation.isDelete(op)) operation.delete(-op);
			else throw new Error(`Invalid operation component: ${JSON.stringify(op)}`);
		}
		return operation;
	}

	retain(n: number): this {
		if (n <= 0) return this;
		const last = this.ops.length - 1;
		if (TextOperation.isRetain(this.ops[last] as Op)) (this.ops[last] as number) += n;
		else this.ops.push(n);
		return this;
	}

	/** Inserts go before a delete at the same position (ot.js's normal form). */
	insert(text: string): this {
		if (text.length === 0) return this;
		const last = this.ops.length - 1;
		const lastOp = this.ops[last];
		if (lastOp !== undefined && TextOperation.isInsert(lastOp)) {
			this.ops[last] = lastOp + text;
		} else if (lastOp !== undefined && TextOperation.isDelete(lastOp)) {
			const before = this.ops[last - 1];
			if (before !== undefined && TextOperation.isInsert(before)) {
				this.ops[last - 1] = before + text;
			} else {
				this.ops[last] = text;
				this.ops.push(lastOp);
			}
		} else {
			this.ops.push(text);
		}
		return this;
	}

	delete(n: number): this {
		if (n <= 0) return this;
		const last = this.ops.length - 1;
		const lastOp = this.ops[last];
		if (lastOp !== undefined && TextOperation.isDelete(lastOp)) this.ops[last] = lastOp - n;
		else this.ops.push(-n);
		return this;
	}

	/** The length of the text this operation applies to. */
	get baseLength(): number {
		let n = 0;
		for (const op of this.ops) if (typeof op === "number") n += Math.abs(op);
		return n;
	}

	/** The length of the text after applying it. */
	get targetLength(): number {
		let n = 0;
		for (const op of this.ops) n += typeof op === "string" ? op.length : Math.max(op, 0);
		return n;
	}

	isNoop(): boolean {
		return this.ops.length === 0 || (this.ops.length === 1 && TextOperation.isRetain(this.ops[0] as Op));
	}

	toJSON(): Op[] {
		return this.ops;
	}

	/** Apply to `text` (done here, not in the core: no copying of the text). */
	apply(text: string): string {
		if (text.length !== this.baseLength) {
			throw new Error(`The operation's base length ${this.baseLength} does not match the text's length ${text.length}`);
		}
		const parts: string[] = [];
		let position = 0;
		for (const op of this.ops) {
			if (TextOperation.isRetain(op)) {
				parts.push(text.slice(position, position + op));
				position += op;
			} else if (TextOperation.isInsert(op)) {
				parts.push(op);
			} else {
				position -= op;
			}
		}
		return parts.join("");
	}

	compose(other: TextOperation): TextOperation {
		return TextOperation.fromJSON(JSON.parse(call(() => core().compose(JSON.stringify(this.ops), JSON.stringify(other.ops)))) as Op[]);
	}

	/** [a', b'] with apply(apply(s, a), b') === apply(apply(s, b), a'); a's inserts go first. */
	static transform(a: TextOperation, b: TextOperation): [TextOperation, TextOperation] {
		const [a2, b2] = JSON.parse(call(() => core().transform(JSON.stringify(a.ops), JSON.stringify(b.ops)))) as [Op[], Op[]];
		return [TextOperation.fromJSON(a2), TextOperation.fromJSON(b2)];
	}
}

/** The operation turning `a` into `b`: whole lines first, then characters. */
export function diffToOperation(a: string, b: string): TextOperation {
	return TextOperation.fromJSON(JSON.parse(core().diff(a, b)) as Op[]);
}
