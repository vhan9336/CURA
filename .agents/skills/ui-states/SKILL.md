---
name: ui-states
description: Requires loading, empty, success and error states for every interactive view. Use when a list, a form or a data view is built.
---

# UI states

Every view that waits for data has four possible states. Ship all four, or the page lies when something goes wrong.

## Rules

1. **Loading:** a skeleton with the same shape as the content, in a fixed height so the page does not jump. Under 300ms, keep the previous content instead.
2. **Empty:** say what would be here and give one action. "No posts yet. Write the first one."
3. **Success:** confirm with a short line near the action, or a toast that self-dismisses. Not a modal.
4. **Error:** say what failed, in plain words, plus a retry button. Never a raw stack trace.
5. **Disabled:** `disabled` plus a reason nearby. A dead button with no reason is a bug.
6. **Live regions:** `aria-live="polite"` for status text, `role="alert"` for errors.
7. **Never show a spinner and a stale list at the same time.** One state per region.
8. **Guard every async view** with all four states before merge.

## Example

```tsx
{state === 'loading' && <div className="h-40 animate-pulse rounded-[var(--radius-surface)] bg-forge-panel-2" />}
{state === 'error' && (
  <div role="alert" className="rounded-[var(--radius-surface)] border border-forge-red/40 p-6">
    <p className="font-semibold">The posts did not load.</p>
    <button onClick={retry} className="mt-3 underline">Try again</button>
  </div>
)}
{state === 'ready' && posts.length === 0 && (
  <div className="p-10 text-center">
    <p className="font-semibold">No posts yet.</p>
    <p className="mt-1 text-sm text-forge-muted">Write the first one for this workspace.</p>
  </div>
)}
```

## Check

Throttle the network to offline and reload each view. The error state must appear, and its retry must work.
