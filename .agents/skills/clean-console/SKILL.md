---
name: clean-console
description: Zero console errors, no broken imports, no dead code or unused props. Use before every commit and when the console shows noise.
---

# Clean console

The console is a test result. A warning you ignore becomes a bug you cannot find.

## Rules

1. **Zero errors and zero warnings** on every route you touched. A React key warning counts.
2. **No `console.log` in committed code.** Use a toast, an error state, or nothing.
3. **Every promise has a `catch`.** An unhandled rejection is an error in the console.
4. **No unused imports, variables, props or files.** The typecheck and the linter must pass with no suppression comments.
5. **No `any`** where a type exists. If you must, add a one-line comment that says why.
6. **Fix the cause of a hydration or key warning**, never silence it.
7. **Delete dead code** — commented blocks, `_unused` props, routes nobody links to.
8. **Handle failed network calls** with a visible state, so the console stays quiet and the user knows.
9. **Watch for effects that run twice** in development and fetch twice as a result.
10. **`tsc --noEmit` and the test suite both pass** before the change is called done.

## Example

```tsx
// before: warns and hides the failure
useEffect(() => { fetch('/api/posts').then((r) => r.json()).then(setPosts); }, []);

// after
useEffect(() => {
  let alive = true;
  fetch('/api/posts')
    .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
    .then((data) => alive && setPosts(data))
    .catch(() => alive && setState('error'));
  return () => { alive = false; };
}, []);
```

## Check

Open each route with the console cleared. Scroll it once, click the main actions, then read the console top to bottom.
