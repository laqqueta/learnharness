/**
 * Atomic Tangent Parking Lot store (`data/parking-lot/items.json`, REQ-015, BF-05, ADR-004).
 *
 * Completely isolated from `src/server/side-chat.ts` and `ChatRecord.messages`.
 */

import * as fs from "node:fs";
import * as path from "node:path";
import { PATHS } from "../../config.ts";
import { isValidParkedTangent, type ParkedTangent } from "../core/parking-lot.ts";
import { writeFileAtomicSync } from "./atomic-write.ts";

function resolveDefaultFile(): string {
	return process.env.LH_DATA_DIR
		? path.join(/* turbopackIgnore: true */ path.resolve(process.env.LH_DATA_DIR), "parking-lot", "items.json")
		: path.join(/* turbopackIgnore: true */ PATHS.data, "parking-lot", "items.json");
}

export interface ParkingLotReadResult {
	items: ParkedTangent[];
	warning?: string;
}

export interface ParkingLotStore {
	readonly filePath: string;
	readAll(): ParkingLotReadResult;
	writeAll(items: readonly ParkedTangent[]): void;
	add(item: ParkedTangent): ParkedTangent;
	update(id: string, mutate: (item: ParkedTangent) => ParkedTangent): ParkedTangent | null;
	withLock<T>(fn: () => Promise<T> | T): Promise<T>;
}

export function createParkingLotStore(
	customFilePath?: string,
	logger: Pick<Console, "warn"> = console,
): ParkingLotStore {
	let lockTail: Promise<void> = Promise.resolve();
	const getFile = () => customFilePath ?? resolveDefaultFile();

	function writeAll(items: readonly ParkedTangent[]): void {
		const file = getFile();
		fs.mkdirSync(path.dirname(file), { recursive: true });
		writeFileAtomicSync(file, JSON.stringify(items, null, "\t"));
	}

	function readAll(): ParkingLotReadResult {
		const file = getFile();
		let raw: string;
		try {
			raw = fs.readFileSync(file, "utf-8");
		} catch (error) {
			if ((error as NodeJS.ErrnoException)?.code === "ENOENT") {
				return { items: [] };
			}
			const msg = `Failed to read parking-lot store: ${error instanceof Error ? error.message : String(error)}`;
			logger.warn(`[parking-lot-store] ${msg}`);
			return { items: [], warning: msg };
		}

		try {
			const parsed: unknown = JSON.parse(raw);
			if (!Array.isArray(parsed)) {
				const msg = "Parking-lot store JSON was not an array; recovered empty list safely.";
				logger.warn(`[parking-lot-store] ${msg}`);
				return { items: [], warning: msg };
			}
			const valid: ParkedTangent[] = [];
			let dropped = 0;
			for (const entry of parsed) {
				if (isValidParkedTangent(entry)) {
					valid.push(entry);
				} else {
					dropped += 1;
				}
			}
			if (dropped > 0) {
				const msg = `Dropped ${dropped} malformed parking-lot record(s) during recovery.`;
				logger.warn(`[parking-lot-store] ${msg}`);
				return { items: valid, warning: msg };
			}
			return { items: valid };
		} catch (error) {
			const msg = `Malformed JSON in parking-lot store; recovered empty list safely (${
				error instanceof Error ? error.message : String(error)
			}).`;
			logger.warn(`[parking-lot-store] ${msg}`);
			return { items: [], warning: msg };
		}
	}

	function add(item: ParkedTangent): ParkedTangent {
		const { items } = readAll();
		writeAll([item, ...items]);
		return item;
	}

	function update(id: string, mutate: (item: ParkedTangent) => ParkedTangent): ParkedTangent | null {
		const { items } = readAll();
		const index = items.findIndex((entry) => entry.id === id);
		if (index < 0) return null;
		const updated = mutate(items[index]!);
		const next = [...items];
		next[index] = updated;
		writeAll(next);
		return updated;
	}

	async function withLock<T>(fn: () => Promise<T> | T): Promise<T> {
		const prior = lockTail;
		let release!: () => void;
		const next = new Promise<void>((resolve) => {
			release = resolve;
		});
		lockTail = prior.then(() => next);
		await prior;
		try {
			return await fn();
		} finally {
			release();
		}
	}

	return {
		get filePath() {
			return getFile();
		},
		readAll,
		writeAll,
		add,
		update,
		withLock,
	};
}

export const parkingLotStore = createParkingLotStore();
