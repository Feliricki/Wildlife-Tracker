import { Injectable, Injector, effect, inject, signal, untracked } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import { filter } from 'rxjs';
import { LayoutStateService } from './layout-state.service';
import { MapStateService } from './map-state.service';

/**
 * Keeps the selected study in the address (?study=900001), so a view can be bookmarked or shared and the
 * browser's back button steps through the studies that were picked.
 *
 * The address and the selection follow each other: choosing a study changes the address, and opening or
 * going back to an address chooses the study. Ids are compared as text because the map may hand out numbers
 * where the rest of the app has bigints.
 */
@Injectable({ providedIn: 'root' })
export class StudyUrlService {
  private readonly router = inject(Router);
  private readonly mapState = inject(MapStateService);
  private readonly layout = inject(LayoutStateService);
  private readonly injector = inject(Injector);

  /** The study id in the address, or null. */
  private readonly urlStudy = signal<string | null>(this.read());
  private started = false;

  /** Starts keeping the two in step. Called once by the tracker view. */
  start(): void {
    if (this.started) return;
    this.started = true;

    this.router.events.pipe(filter(event => event instanceof NavigationEnd)).subscribe(() => this.urlStudy.set(this.read()));

    // Address to selection. A study that isn't on the map (no location) can't be found, so it is left alone.
    effect(() => {
      const id = this.urlStudy();
      const catalog = this.mapState.catalog();
      untracked(() => {
        const current = this.mapState.currentStudy();
        if (id === null) {
          if (current !== null) this.mapState.setCurrentStudy(null);
          return;
        }
        if (current !== null && String(current.id) === id) return;
        const study = [...catalog.values()].find(candidate => String(candidate.id) === id);
        if (!study) return;
        this.mapState.setCurrentStudy(study);
        this.mapState.setFocusedStudy(study.id);
        this.layout.open('animals');
      });
    }, { injector: this.injector });

    // Selection to address. Each pick is a new history entry, so back returns to the one before.
    effect(() => {
      const current = this.mapState.currentStudy();
      const id = current === null ? null : String(current.id);
      untracked(() => {
        if (id === this.urlStudy()) return;
        // A study in the address that the map hasn't loaded yet is still on its way; don't erase it.
        if (id === null && this.urlStudy() !== null && this.mapState.catalog().size === 0) return;
        void this.router.navigate([], { queryParams: { study: id }, queryParamsHandling: 'merge' });
      });
    }, { injector: this.injector });
  }

  private read(): string | null {
    return this.router.parseUrl(this.router.url).queryParams['study'] ?? null;
  }
}
