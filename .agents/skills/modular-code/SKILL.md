---
name: modular-code
description: Keeps components small, single-purpose and cleanly organised by feature. Use when a file passes 200 lines or a component does two jobs.
---

# Modular code

One component, one job. A file you cannot read in one screen is a file to split.

## Rules

1. **200 lines is the limit** for a component file. Past that, extract the parts.
2. **Organise by feature, not by type.** `features/auth/AuthForm.tsx`, not `components/forms/AuthForm.tsx` next to forty others.
3. **A component takes data in, emits events out.** No fetching inside a presentational component.
4. **Split on responsibility:** container (data), view (markup), hook (state), helpers (pure functions).
5. **Move constants and types out** when they pass 20 lines: `types.ts`, `constants.ts`.
6. **No prop drilling past three levels.** Use a small context or colocate.
7. **Name by what it is:** `CourseCard`, `useCountdown`, `formatDate`. Not `Helper`, `Utils2`.
8. **One default export per file** for components. Named exports for helpers.
9. **Delete dead code** when you replace it. No `// TODO remove` left behind.
10. **Imports ordered:** external, then internal by path depth, then styles. Blank line between groups.

## Example

```
features/catalog/
  CourseCard.tsx        # one card
  CourseFilters.tsx     # filter bar
  useCourseFilters.ts   # filter state
  types.ts              # CatalogCourse, Filter
```

```tsx
// presentational: no fetch, no route
export function CourseCard({ course, onOpen }: CourseCardProps) {
  return (
    <article className="panel-hard flex flex-col p-6">
      <h3 className="text-lg font-semibold">{course.title}</h3>
      <p className="mt-2 text-sm text-forge-muted">{course.summary}</p>
      <button onClick={() => onOpen(course.id)} className="btn-glass mt-auto">Open course</button>
    </article>
  );
}
```

## Check

Open the largest file in the change. If you cannot hold it in your head, split it before merge.
