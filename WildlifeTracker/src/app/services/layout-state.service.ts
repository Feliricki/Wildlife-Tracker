import { Injectable, signal } from '@angular/core';

/** Which side panels are open and how big the screen is. */
@Injectable({ providedIn: 'root' })
export class LayoutStateService {
  private readonly _leftPanelOpen = signal(false);
  private readonly _rightPanelOpen = signal(false);
  private readonly _isSmallScreen = signal(false);
  private readonly _isExtraSmallScreen = signal(false);

  readonly leftPanelOpen = this._leftPanelOpen.asReadonly();
  readonly rightPanelOpen = this._rightPanelOpen.asReadonly();
  readonly isSmallScreen = this._isSmallScreen.asReadonly();
  readonly isExtraSmallScreen = this._isExtraSmallScreen.asReadonly();

  openLeftPanel(): void {
    this._leftPanelOpen.set(true);
  }

  closeLeftPanel(): void {
    this._leftPanelOpen.set(false);
  }

  toggleLeftPanel(): void {
    this._leftPanelOpen.update(open => !open);
  }

  openRightPanel(): void {
    this._rightPanelOpen.set(true);
  }

  closeRightPanel(): void {
    this._rightPanelOpen.set(false);
  }

  toggleRightPanel(): void {
    this._rightPanelOpen.update(open => !open);
  }

  setScreenSize(isSmall: boolean, isExtraSmall: boolean): void {
    this._isSmallScreen.set(isSmall);
    this._isExtraSmallScreen.set(isExtraSmall);

    // Both panels don't fit on a small screen.
    if (isSmall && this._leftPanelOpen() && this._rightPanelOpen()) {
      this._rightPanelOpen.set(false);
    }
  }
}
