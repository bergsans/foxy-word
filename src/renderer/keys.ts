// Caps Lock as a second Esc.
//
// The fox has taken the first one. The computer still switches capitals on and off each time
// the key is pressed, so letters are turned back to what they would have been without it.

const letter = (key: string): boolean => key.length === 1 && key.toLowerCase() !== key.toUpperCase();

/** The key as it would have been with Caps Lock off, or nothing if it is right already. */
export function withoutCaps(event: Pick<KeyboardEvent, 'key' | 'shiftKey' | 'ctrlKey' | 'metaKey' | 'altKey'>, caps: boolean): string | undefined {
  if (!caps || !letter(event.key) || event.ctrlKey || event.metaKey) return undefined;
  const meant = event.shiftKey ? event.key.toUpperCase() : event.key.toLowerCase();
  return meant === event.key ? undefined : meant;
}

/**
 * On a Mac the key goes down when capitals are switched on, and up when they are switched off,
 * so each of the two is a press. Elsewhere it goes down and up every time.
 */
export const isCapsPress = (type: string, mac: boolean): boolean => type === 'keydown' || (mac && type === 'keyup');

export function installCapsLock(mac: boolean, enabled: () => boolean, leave: () => void): void {
  let caps = false;
  const again = (target: EventTarget | null, key: string, code: string): boolean =>
    (target ?? document.body).dispatchEvent(new KeyboardEvent('keydown', { key, code, bubbles: true, cancelable: true }));

  const listen = (event: KeyboardEvent) => {
    if (!event.isTrusted) return;
    caps = event.getModifierState('CapsLock');
    if (!enabled()) return;
    if (event.key === 'CapsLock') {
      event.preventDefault();
      event.stopImmediatePropagation();
      if (isCapsPress(event.type, mac) && !event.repeat) again(document.activeElement, 'Escape', 'Escape');
      return;
    }
    if (event.type !== 'keydown') return;
    const meant = withoutCaps(event, caps);
    if (meant === undefined || event.isComposing) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    // First as a key, for the commands. If nobody wanted it, it is text.
    if (again(event.target, meant, event.code)) document.execCommand('insertText', false, meant);
  };
  window.addEventListener('keydown', listen, true);
  window.addEventListener('keyup', listen, true);
  window.addEventListener('blur', () => {
    if (enabled() && caps) leave();
    caps = false;
  });
}
