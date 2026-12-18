import { Component, Input } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { StudyDTO } from '../../studies/study';
import { MapStateService } from '../../services/map-state.service';

// The popup shown when a study marker is clicked.
// This component is registered as a custom element in app.component, since Mapbox popups take plain DOM.
@Component({
  selector: 'app-info-window',
  imports: [MatButtonModule],
  template: `
    <div class="container">
      <h4>{{ currentStudy?.name }}</h4>
      <span>latitude: {{ currentStudy?.mainLocationLat }}</span><br>
      <span>longitude: {{ currentStudy?.mainLocationLon }}</span><br>
      <button mat-raised-button extended (click)="requestEvents()">See Event Data</button>
    </div>
  `,
  styleUrl: './info-window.component.css',
})
export class InfoWindowComponent {
  @Input() currentStudy?: StudyDTO;
  @Input() mapStateService?: MapStateService;

  requestEvents(): void {
    this.mapStateService?.setCurrentStudy(this.currentStudy ?? null);
  }
}
