import { HttpErrorResponse } from '@angular/common/http';

/** What went wrong with a request, in words the user can act on. */
export interface LoadFailure {
  /** One sentence: what could not be done, and why. */
  message: string;
  /** Trying again may help (false for a refusal, which will only be refused again). */
  retryable: boolean;
}

/**
 * Turns whatever a failed request threw into a message. `subject` completes "… could not be loaded", e.g. "The studies".
 * Telling "you are offline" from "the server is down" from "you may not look at this" saves a good deal of guessing.
 */
export function describeLoadError(error: unknown, subject: string): LoadFailure {
  const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
  if (offline) return { message: `${subject} could not be loaded because you are offline. It will work again once you are back online.`, retryable: true };

  if (error instanceof HttpErrorResponse) {
    switch (error.status) {
      case 0:
        return { message: `${subject} could not be loaded: the server could not be reached. Check your connection, or try again in a moment.`, retryable: true };
      case 401:
        return { message: `${subject} could not be loaded because you are not logged in. Log in from the menu and try again.`, retryable: false };
      case 403:
        return { message: `${subject} could not be loaded: you don't have access to it. Ask the owner for access on Movebank.`, retryable: false };
      case 404:
        return { message: `${subject} could not be found. It may have been removed or made private.`, retryable: false };
      case 408:
      case 504:
        return { message: `${subject} could not be loaded: the server took too long to answer. Try again, or ask for less at once.`, retryable: true };
      case 429:
        return { message: `${subject} could not be loaded: too many requests were made. Wait a minute and try again.`, retryable: true };
      default:
        if (error.status >= 500) return { message: `${subject} could not be loaded: the server had a problem (error ${error.status}). Try again in a moment.`, retryable: true };
    }
  }
  return { message: `${subject} could not be loaded. Try again; if it keeps failing, reload the page.`, retryable: true };
}
