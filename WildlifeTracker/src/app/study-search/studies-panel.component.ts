import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { LayoutStateService } from '../services/layout-state.service';
import { PanelComponent } from '../shell/panel.component';
import { SelectedStudyComponent } from './selected-study.component';
import { StudySearchComponent } from './study-search.component';

/** Studies and animals in one panel: find a study, pick its animals, show them. */
@Component({
  selector: 'app-studies-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [PanelComponent, SelectedStudyComponent, StudySearchComponent],
  template: `
    <app-panel title="Studies" (closed)="layout.close('studies')">
      <app-selected-study />
      <app-study-search />
    </app-panel>
  `,
  host: { class: 'block h-full min-h-0' },
})
export class StudiesPanelComponent {
  protected readonly layout = inject(LayoutStateService);
}
