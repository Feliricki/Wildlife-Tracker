import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { LayoutStateService } from '../services/layout-state.service';
import { PanelComponent } from '../shell/panel.component';
import { VisualizationControlsComponent } from './components';

/** How the tracks on the map are drawn: layer, colors and line widths. */
@Component({
  selector: 'app-display-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [PanelComponent, VisualizationControlsComponent],
  template: `
    <app-panel title="Track style" panel="display" (closed)="layout.close('display')">
      <app-visualization-controls />
    </app-panel>
  `,
  host: { class: 'block h-full min-h-0' },
})
export class DisplayPanelComponent {
  protected readonly layout = inject(LayoutStateService);
}
