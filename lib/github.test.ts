// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { readPrStateInPage } from "./github";

// Markup trimmed from real github.com PR pages. The header carries a hidden
// `.js-pull-header-details` hook and a Primer StateLabel; the `.State--*`
// pills belong to timeline cross-references to *other* issues and PRs.
function header(isOpen: boolean, status: string): string {
  return `
    <header data-component="SplitPageLayout.Header">
      <div class="js-pull-header-details" data-pull-is-open="${isOpen}" hidden=""></div>
      <span class="prc-StateLabel-StateLabel-Iawzp" data-component="StateLabel"
            data-size="medium" data-status="${status}">label</span>
    </header>`;
}

function crossReference(state: "open" | "merged" | "closed" | "draft"): string {
  return `
    <div class="TimelineItem">
      <span class="State State--${state} State--small">${state}</span>
      <a href="/canvas-medical/canvas-agents/pull/456">another PR</a>
    </div>`;
}

function page(html: string, path = "/canvas-medical/canvas/pull/123") {
  window.history.replaceState({}, "", path);
  document.body.innerHTML = html;
}

// What GitHub answers for the conversation page; null makes the fetch fail.
let served: { status: number; html: string } | null;
const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) => {
  if (!served) throw new TypeError("Failed to fetch");
  return new Response(served.html, { status: served.status });
});

beforeEach(() => {
  served = { status: 200, html: "<main></main>" };
  fetchMock.mockClear();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

it("reads a merged PR as closed without fetching", async () => {
  page(header(false, "pullMerged"));
  expect(await readPrStateInPage()).toBe("closed");
  expect(fetchMock).not.toHaveBeenCalled();
});

it("reads an open PR as open", async () => {
  page(header(true, "pullOpened"));
  expect(await readPrStateInPage()).toBe("open");
});

it("reads a merged PR as closed when an open PR references it", async () => {
  page(header(false, "pullMerged") + crossReference("open"));
  expect(await readPrStateInPage()).toBe("closed");
});

it("reads an open PR as open when a merged PR references it", async () => {
  page(header(true, "pullOpened") + crossReference("merged"));
  expect(await readPrStateInPage()).toBe("open");
});

it("reads the state label when the header hook is absent", async () => {
  page(`<span data-component="StateLabel" data-status="pullMerged">Merged</span>`);
  expect(await readPrStateInPage()).toBe("closed");
  page(`<span data-component="StateLabel" data-status="pullClosed">Closed</span>`);
  expect(await readPrStateInPage()).toBe("closed");
  page(`<span data-component="StateLabel" data-status="draft">Draft</span>`);
  expect(await readPrStateInPage()).toBe("open");
});

it("reports unknown for a page whose only pill is a cross-reference", async () => {
  page(crossReference("merged"));
  expect(await readPrStateInPage()).toBe("unknown");
});

it("reports unknown for a page with no state at all", async () => {
  page("<main>404</main>");
  expect(await readPrStateInPage()).toBe("unknown");
});

it("reads a PR merged after the tab loaded as closed", async () => {
  page(header(true, "pullOpened"));
  served = { status: 200, html: header(false, "pullMerged") };
  expect(await readPrStateInPage()).toBe("closed");
});

it("reads the conversation page for a files view with no header", async () => {
  page("<main>diff</main>", "/canvas-medical/canvas/pull/20499/changes");
  served = { status: 200, html: header(false, "pullMerged") };
  expect(await readPrStateInPage()).toBe("closed");
  expect(fetchMock.mock.calls[0][0]).toBe("/canvas-medical/canvas/pull/20499");
});

it("keeps the tab's own reading when the fetch fails", async () => {
  page(header(true, "pullOpened"));
  served = null;
  expect(await readPrStateInPage()).toBe("open");
  page("<main>diff</main>");
  served = { status: 404, html: header(false, "pullMerged") };
  expect(await readPrStateInPage()).toBe("unknown");
});
