// Switches Caps Lock off when the window is left, if it was used as Esc there. Otherwise the
// next program would get CAPITALS. It is best effort: where it does not work, nothing happens.
import { execFile } from 'node:child_process';

/** Asks IOKit through the scripting that every Mac has. Nothing on the computer is changed for good. */
const MAC = `ObjC.import('IOKit');
const port = Ref();
$.IOServiceOpen($.IOServiceGetMatchingService(0, $.IOServiceMatching('IOHIDSystem')), $.mach_task_self_, 1, port);
$.IOHIDSetModifierLockState(port[0], 1, false);
$.IOServiceClose(port[0]);`;
const WINDOWS = "if ([Console]::CapsLock) { (New-Object -ComObject WScript.Shell).SendKeys('{CAPSLOCK}') }";

export function capsOff(): void {
  const quietly = () => {};
  if (process.platform === 'darwin') execFile('osascript', ['-l', 'JavaScript', '-e', MAC], { timeout: 3000 }, quietly);
  else if (process.platform === 'win32') execFile('powershell', ['-NoProfile', '-Command', WINDOWS], { timeout: 5000, windowsHide: true }, quietly);
  else execFile('xdotool', ['key', 'Caps_Lock'], { timeout: 2000 }, quietly);
}
