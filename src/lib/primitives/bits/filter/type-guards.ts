import type { Column, FilterModel } from "./types.js";

export function isOptionColumn<TData>(column: Column<TData>): column is Column<TData, "option"> {
	return column.type === "option";
}

export function isMultiOptionColumn<TData>(
	column: Column<TData>
): column is Column<TData, "multiOption"> {
	return column.type === "multiOption";
}

export function isDateColumn<TData>(column: Column<TData>): column is Column<TData, "date"> {
	return column.type === "date";
}

export function isOptionFilter(filter: FilterModel): filter is FilterModel<"option"> {
	return filter.type === "option";
}

export function isMultiOptionFilter(filter: FilterModel): filter is FilterModel<"multiOption"> {
	return filter.type === "multiOption";
}

export function isDateFilter(filter: FilterModel): filter is FilterModel<"date"> {
	return filter.type === "date";
}
