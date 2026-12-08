import { type FormEvent, useState, useTransition } from "react";

/**
 * Sends a settings form by hand instead of as a form action. React empties a form after its action: a tick
 * box held in state then jumps back to what it showed when the page was opened, while the state says
 * otherwise, and the next "Запази" sends the old value. Sent this way the form stays as the admin left it.
 *
 * Used like `useActionState`: `const [state, onSubmit, pending] = useKeptForm(action)` and `<form onSubmit={onSubmit}>`.
 */
export function useKeptForm<S>(action: (prev: S | undefined, data: FormData) => Promise<S | undefined>) {
  const [state, setState] = useState<S>();
  const [pending, start] = useTransition();
  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    start(async () => setState(await action(undefined, data)));
  };
  return [state, onSubmit, pending] as const;
}
