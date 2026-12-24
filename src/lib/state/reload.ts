/**
 * A page left open across a deploy (stage-8 #346): a deploy removes the files of the one before it, so a part that
 * loads only when it's asked for, as a pod's inside does, is gone. The page then reloads, once, and steps inside the
 * pod that was asked for, or goes to the booth (#344).
 */

/** The command to run after the reload, in this tab only. */
export const RESUME = 'roarceus.resume.v1';
/** Only what steps inside a pod or goes to the booth: that is all this is for. */
const STEP = /^(?:kubectl|k)\s+(?:exec\s|describe svc sohan$)/;

/** This page is such a reload already, so another one wouldn't help. */
let resumed = false;
let reloading = false;

/** Takes the command that this page was reloaded for, if it was. */
export function takeResume(): string | undefined {
  try {
    const command = sessionStorage.getItem(RESUME);
    if (command === null) return undefined;
    sessionStorage.removeItem(RESUME);
    resumed = true;
    return STEP.test(command) ? command : undefined;
  } catch {
    return undefined;
  }
}

/** Reloads the page to run `command` in its newest version; false when that can't help (offline, or done already). */
export async function reloadInto(command: string): Promise<boolean> {
  if (reloading) return true;
  if (resumed) return false;
  try {
    // Past the cache, which may have the old page for a while, and so that being offline never loses this one.
    const { ok } = await fetch(location.href, { cache: 'reload' });
    if (!ok) return false;
    sessionStorage.setItem(RESUME, command);
  } catch {
    return false;
  }
  reloading = true;
  location.reload();
  return true;
}
