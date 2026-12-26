import type { Column, ColumnOption } from "./types.js";

export function getColumn<TData>(columns: Column<TData>[], id: string) {
	const column = columns.find((c) => c.id === id);
	if (!column) throw new Error(`Column with id ${id} not found`);
	return column;
}

export function createDateFilterValue(values: [Date, Date] | [Date] | [] | undefined) {
	if (!values || values.length === 0) return [];
	if (values.length === 1) return [values[0]];
	if (values.length === 2) return createDateRange(values);
	throw new Error("Cannot create date filter value from more than 2 values");
}

export function createDateRange(values: [Date, Date]) {
	const [a, b] = values;
	if (isSameCalendarDate(a, b)) return [a];
	return a.getTime() <= b.getTime() ? [a, b] : [b, a];
}

function isSameCalendarDate(a: Date, b: Date) {
	return (
		a.getFullYear() === b.getFullYear() &&
		a.getMonth() === b.getMonth() &&
		a.getDate() === b.getDate()
	);
}

export function isColumnOption(value: unknown): value is ColumnOption {
	return (
		typeof value === "object" &&
		value !== null &&
		"value" in value &&
		"label" in value &&
		typeof value.value === "string" &&
		typeof value.label === "string"
	);
}

export function isColumnOptionArray(value: unknown): value is ColumnOption[] {
	return Array.isArray(value) && value.every(isColumnOption);
}

export function isColumnOptionMap(value: unknown): value is Map<string, number> {
	if (!(value instanceof Map)) return false;
	for (const key of value.keys()) {
		if (typeof key !== "string") return false;
	}
	for (const val of value.values()) {
		if (typeof val !== "number") return false;
	}
	return true;
}
