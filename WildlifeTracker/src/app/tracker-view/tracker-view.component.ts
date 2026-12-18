import { ChangeDetectionStrategy, Component, DestroyRef, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { animate, style, transition, trigger, state } from '@angular/animations';
import { BreakpointObserver, Breakpoints } from '@angular/cdk/layout';
import { NgStyle } from '@angular/common';
import { Router } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatChipsModule } from '@angular/material/chips';
import { MatDividerModule } from '@angular/material/divider';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { MatRippleModule } from '@angular/material/core';
import { MatRadioChange, MatRadioModule } from '@angular/material/radio';
import { MatSidenavModule } from '@angular/material/sidenav';
import { MatToolbarModule } from '@angular/material/toolbar';
import { MatTooltipModule } from '@angular/material/tooltip';
import { AuthService } from '../auth/auth.service';
import { MapboxComponent } from '../base-maps/mapbox/mapbox.component';
import { LAYER_INFO, LAYER_TYPES, LayerType } from '../deckGL/layer-type';
import { AnimalDataPanelComponent } from '../events/animal-data-panel.component';
import { SimpleSearchComponent } from '../simple-search/simple-search.component';
import { MapStateService } from '../services/map-state.service';
import { OverlayStateService } from '../services/overlay-state.service';
import { UIStateService } from '../services/ui-state.service';

@Component({
    selector: 'app-tracker-view',
    templateUrl: './tracker-view.component.html',
    styleUrls: ['./tracker-view.component.scss'],
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        AnimalDataPanelComponent,
        MapboxComponent,
        SimpleSearchComponent,
        NgStyle,
        MatSidenavModule,
        MatButtonModule,
        MatIconModule,
        MatToolbarModule,
        MatMenuModule,
        MatDividerModule,
        MatChipsModule,
        MatRippleModule,
        MatTooltipModule,
        MatRadioModule,
    ],
    animations: [
        trigger('leftToggleClick', [
            transition('void => *', [
                style({ transform: 'translateX(-100%)' }),
                animate('.3s ease-in'),
            ]),
        ]),
        trigger('rightToggleClick', [
            transition('void => *', [
                style({ transform: 'translateX(100%)' }),
                animate('.3s ease-in'),
            ]),
        ]),
        trigger('leftPanelOpened', [
            state('true', style({ left: 'calc(400px - 1.5em)' })),
            state('false', style({ left: '.3em' })),
            transition('true => false', [
                animate('300ms cubic-bezier(0, 0, 0, 1)', style({ transform: 'translate(calc(-400px + 1.5em + .3em))' })),
            ]),
            transition('false => true', [
                animate('325ms cubic-bezier(0, 0, 0, 1)', style({ transform: 'translate(calc(400px - 1.5em - .3em))' })),
            ]),
        ]),
        trigger('rightPanelOpened', [
            state("true", style({ right: "calc(800px - 30px)" })), // Adjusted to move button further right
            state("false", style({ right: "0.3em" })), // Match left button's screen edge distance
            transition('true => false', [
                animate('300ms cubic-bezier(0, 0, 0, 1)')
            ]),
            transition('false => true', [
                animate('325ms cubic-bezier(0, 0, 0, 1)')
            ]),
        ])
    ]
})
export class TrackerViewComponent {
  private readonly ui = inject(UIStateService);
  private readonly mapState = inject(MapStateService);
  private readonly overlayState = inject(OverlayStateService);
  private readonly breakpointObserver = inject(BreakpointObserver);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  readonly leftPanelOpen = this.ui.leftPanelOpen;
  readonly rightPanelOpen = this.ui.rightPanelOpen;
  readonly isSmallScreen = this.ui.isSmallScreen;
  readonly isExtraSmallScreen = this.ui.isExtraSmallScreen;
  readonly mapLoaded = this.mapState.mapLoaded;
  readonly pointsVisible = this.mapState.pointsVisible;
  readonly currentLayer = this.overlayState.currentLayer;
  readonly isAdmin = inject(AuthService).isAdmin;

  readonly leftNavSmallStyle = { 'min-width': '100px', 'max-width': '400px', 'width': '100%' };
  readonly leftNavLargeStyle = { 'width': '400px' };
  readonly menuXSmallStyle = { 'margin-top': '1.5em', 'margin-right': '0.5em' };
  readonly menuNormalStyle = { 'position': 'fixed', 'left': '1em', 'margin-top': '0.5em' };
  readonly rightNavStyle = {
    'width': '800px',
    'margin-top': '13em',
    'height': '500px',
    'background-color': 'rgba(0,0,0,0)',
  };

  readonly layerMenuOptions = LAYER_TYPES.map(type => ({ type, label: LAYER_INFO[type].label }));

  constructor() {
    this.breakpointObserver
      .observe([Breakpoints.XSmall, Breakpoints.Small])
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(({ matches, breakpoints }) => {
        this.ui.setScreenSize(matches, breakpoints[Breakpoints.XSmall]);
        if (matches) this.ui.closeLeftPanel();
      });
  }

  goTo(path: string): void {
    this.router.navigate([path]);
  }

  selectLayer(change: MatRadioChange): void {
    this.overlayState.setCurrentLayer(change.value as LayerType);
  }

  openLeftPanel(): void {
    this.ui.openLeftPanel();
  }

  toggleLeftPanel(): void {
    this.ui.toggleLeftPanel();
  }

  openRightPanel(): void {
    this.ui.openRightPanel();
  }

  toggleRightPanel(): void {
    this.ui.toggleRightPanel();
  }

  toggleMarkerVisibility(): void {
    this.mapState.togglePointsVisibility();
  }

  markerToggleLabel(): string {
    return this.pointsVisible() ? 'Remove markers' : 'Add markers';
  }
}
