---
name: smart-forms
description: Client-side validation with clear error text and accessible focus behaviour. Use when building a login, signup, settings or any input form.
---

# Smart forms

A form must tell a person what is wrong, where, and how to fix it — without shouting.

## Rules

1. **Label every input.** A real `<label for>`, not a placeholder. Placeholders are examples, not labels.
2. **Validate on blur and on submit**, not on every keystroke. Clear the error as soon as the value becomes valid.
3. **Errors go next to the field**, in text, tied by `aria-describedby` and `aria-invalid="true"`.
4. **Never blame in caps.** "Enter an email with an @ sign." Not "INVALID INPUT".
5. **On submit failure, move focus** to the first invalid field and scroll it into view.
6. **Add `novalidate`** so your messages show instead of the browser bubbles.
7. **Autocomplete tokens:** `email`, `current-password`, `new-password`, `name`. They let password managers work.
8. **Password rules shown up front**, not after a failure. Add a show/hide button with an accessible name.
9. **Disable the submit button only while submitting**, not while the form is invalid — a disabled button hides what is wrong.
10. **Keep the values** after an error. Never clear the form.

## Example

```tsx
<label htmlFor="email" className="block text-sm font-medium">Email</label>
<input
  id="email"
  type="email"
  autoComplete="email"
  aria-invalid={!!error}
  aria-describedby={error ? 'email-error' : undefined}
  className="input-glass"
/>
{error && <p id="email-error" className="mt-1.5 text-sm text-forge-red">{error}</p>}
```

## Check

Submit an empty form with the keyboard only. Focus must land on the first field with an error, and the message must be read out.
