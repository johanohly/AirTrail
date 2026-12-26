import { boxWith } from "svelte-toolbelt";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { FocusScope } from "./focus-scope.svelte.js";

// The elements have no fields, so a scope focuses the element itself.
vi.mock("tabbable", () => ({ tabbable: () => [], focusable: () => [], isFocusable: () => true }));

const focused = {} as Element;
const element = (hasFocus = false) =>
	({
		contains: (node: Node) => hasFocus && node === focused,
		focus: vi.fn(),
		ownerDocument: { activeElement: focused },
	}) as unknown as HTMLElement;

const frames: FrameRequestCallback[] = [];
const runFrames = () => frames.splice(0).forEach((frame) => frame(0));
const mounted: FocusScope[] = [];
const onCloseAutoFocus = vi.fn((event: Event) => event.preventDefault());

const mount = (container: HTMLElement) => {
	const scope = new FocusScope({
		onOpenAutoFocus: boxWith(() => () => {}),
		onCloseAutoFocus: boxWith(() => onCloseAutoFocus),
		trap: boxWith(() => false),
		loop: false,
	});
	scope.mount(container);
	mounted.push(scope);
	return scope;
};

beforeEach(() => {
	vi.stubGlobal("document", { activeElement: null });
	vi.stubGlobal("requestAnimationFrame", (frame: FrameRequestCallback) => frames.push(frame));
});

afterEach(() => {
	for (const scope of mounted.splice(0)) scope.unmount();
	frames.length = 0;
	vi.unstubAllGlobals();
	vi.clearAllMocks();
});

it("moves the focus once when mounted again on the same element", () => {
	const container = element();
	mount(container).mount(container);
	runFrames();

	expect(container.focus).toHaveBeenCalledTimes(1);
	expect(onCloseAutoFocus).not.toHaveBeenCalled();
});

it("leaves the focus alone when it is already inside", () => {
	const container = element(true);
	mount(container);
	runFrames();

	expect(container.focus).not.toHaveBeenCalled();
});

it("leaves the focus to a scope opened since", () => {
	const [first, second] = [element(), element()];
	mount(first);
	mount(second);
	runFrames();

	expect(first.focus).not.toHaveBeenCalled();
	expect(second.focus).toHaveBeenCalledTimes(1);
});

it("moves the focus when a paused scope is mounted on a new element", () => {
	const next = element();
	const scope = mount(element());
	mount(element());
	runFrames();
	scope.mount(next);
	runFrames();

	expect(next.focus).toHaveBeenCalledTimes(1);
});
