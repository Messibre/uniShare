/** After a failed submit, once the errors are drawn: takes the reader to the first one. */
export function focusFirstError(form: HTMLFormElement) {
  requestAnimationFrame(() =>
    form
      .querySelector<HTMLElement>('[aria-invalid="true"], [data-error="true"] input')
      ?.focus(),
  );
}
