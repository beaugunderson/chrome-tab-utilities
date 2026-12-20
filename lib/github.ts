export type PrState = "open" | "closed" | "unknown";

// Runs in the page context via chrome.scripting.executeScript, so it must stay
// self-contained: no imports, no closure over module state.
//
// Only the PR's own header is read. The header carries a hidden
// `.js-pull-header-details[data-pull-is-open]` hook and a Primer StateLabel
// whose `data-status` is pullOpened, draft, pullMerged or pullClosed. The
// `.State--*` pills on the page belong to timeline cross-references to other
// issues and PRs, so they say nothing about this one: a merged PR referenced
// by an open one carries `.State--open`.
//
// A tab's own DOM is a snapshot from when it loaded: a PR merged since then
// still reads as open, and the React files view (`/pull/<n>/changes`) can
// carry no header at all. So unless the tab already says closed, the PR's
// conversation page is fetched fresh with the tab's session and its header
// read instead.
export async function readPrStateInPage(): Promise<PrState> {
  const read = (doc: ParentNode): PrState => {
    const header = doc.querySelector(
      ".js-pull-header-details[data-pull-is-open]",
    );
    if (header) {
      return header.getAttribute("data-pull-is-open") === "true"
        ? "open"
        : "closed";
    }
    const status = doc
      .querySelector('[data-component="StateLabel"][data-status]')
      ?.getAttribute("data-status");
    if (status === "pullMerged" || status === "pullClosed") return "closed";
    if (status === "pullOpened" || status === "draft") return "open";
    return "unknown";
  };

  const live = read(document);
  if (live === "closed") return live;

  const conversation = location.pathname.match(/^\/[^/]+\/[^/]+\/pull\/\d+/);
  if (!conversation) return live;
  try {
    const response = await fetch(conversation[0], {
      credentials: "same-origin",
      cache: "no-store",
    });
    if (!response.ok) return live;
    const fresh = read(
      new DOMParser().parseFromString(await response.text(), "text/html"),
    );
    return fresh === "unknown" ? live : fresh;
  } catch {
    return live;
  }
}
