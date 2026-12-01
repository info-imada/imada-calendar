// Base UI gives the two focus sentinels a button role in WebKit for VoiceOver.
export function labelDialogFocusGuards(popup: HTMLElement | null) {
  if (!popup) return;
  const label = (sibling: Element | null, name: string) => {
    if (sibling?.matches('[data-base-ui-focus-guard][data-type="inside"][role="button"]')) {
      sibling.setAttribute("aria-label", name);
    }
  };
  queueMicrotask(() => {
    if (!popup.isConnected) return;
    label(popup.previousElementSibling, "Ir al último control del diálogo");
    label(popup.nextElementSibling, "Ir al primer control del diálogo");
  });
}
