import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { LayoutStateService } from '../services/layout-state.service';
import { PanelComponent } from '../shell/panel.component';
import { StudySearchComponent } from './study-search.component';

/** Find a study. Picking its animals happens in the Animals panel. */
@Component({
  selector: 'app-studies-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [PanelComponent, StudySearchComponent],
  template: `
    <app-panel title="Studies" panel="studies" (closed)="layout.close('studies')">
      <app-study-search />
    </app-panel>
  `,
  host: { class: 'block h-full min-h-0' },
})
export class StudiesPanelComponent {
  protected readonly layout = inject(LayoutStateService);
}
