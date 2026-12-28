// Whether a form on the page holds something a person typed and has not saved: what a session
// that ends takes with it, and the signed-out page then says so (session-gate.tsx). Each
// field's value is taken as the focus reaches it, and the field counts while it is on the
// page with another one. A write that went through starts the count again. The filters of a
// list and the search are nobody's work: the address has the first, and the second is asked
// again in a moment.
type Field = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;

const isField = (target: EventTarget | null): target is Field =>
  target instanceof HTMLInputElement ||
  target instanceof HTMLTextAreaElement ||
  target instanceof HTMLSelectElement;

const NOBODYS_WORK = "[data-strip], [data-command]";

const valueOf = (field: Field): string =>
  field instanceof HTMLInputElement && ["checkbox", "radio"].includes(field.type)
    ? String(field.checked)
    : field.value;

export function watchTyping(page: Document) {
  const met = new Map<Field, string>();
  const reached = (event: FocusEvent) => {
    const field = event.target;
    if (!isField(field) || met.has(field) || field.closest(NOBODYS_WORK) !== null) return;
    met.set(field, valueOf(field));
  };
  page.addEventListener("focusin", reached);
  return {
    unsaved: () =>
      [...met].some(([field, was]) => {
        const is = valueOf(field);
        return field.isConnected && is !== "" && is !== was;
      }),
    saved: () => {
      for (const field of met.keys()) met.set(field, valueOf(field));
    },
    stop: () => page.removeEventListener("focusin", reached),
  };
}
