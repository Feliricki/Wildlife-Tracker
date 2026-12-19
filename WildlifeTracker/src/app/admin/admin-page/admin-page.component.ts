import { ChangeDetectionStrategy, Component, WritableSignal, inject, signal } from '@angular/core';
import { toast } from '@spartan-ng/brain/sonner';
import { HlmButton } from '@spartan-ng/helm/button';
import { HlmSpinner } from '@spartan-ng/helm/spinner';
import { timeout } from 'rxjs';
import { PageComponent } from '../../shell/page.component';
import { AdminService } from '../admin.service';
import { UpdateStudiesResult } from '../models/update-studies';

@Component({
  selector: 'app-admin-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [PageComponent, HlmButton, HlmSpinner],
  template: `
    <app-page title="Admin">
      <section class="rounded-xl border bg-card p-4">
        <h2 class="font-medium">Studies</h2>
        <p class="mt-1 text-muted-foreground">Fetch the latest list of studies from Movebank and update the database.</p>
        <div class="mt-4 flex items-center gap-3">
          <button hlmBtn type="button" [disabled]="loadingState() === 'loading'" (click)="updateStudies()">Update studies</button>
          @if (loadingState() === 'loading') { <hlm-spinner class="size-4" /> }
        </div>
        @if (updateResult(); as result) {
          <p class="mt-3 text-xs text-muted-foreground">
            Last update: {{ result.rowsAdded }} added, {{ result.rowsUpdated }} updated, {{ result.rowsRemoved }} hidden.
          </p>
        }
      </section>
    </app-page>
  `,
})
export class AdminPageComponent {
  private adminService = inject(AdminService);

  updateResult: WritableSignal<UpdateStudiesResult | null> = signal(null);
  loadingState: WritableSignal<'loading' | 'standby' | 'error'> = signal('standby');

  updateStudies() {
    this.loadingState.set('loading');
    this.adminService.updateStudies().pipe(
      timeout(2 * 60 * 1000), // two minutes
    ).subscribe({
      next: result => {
        this.updateResult.set(result);
        toast(`Studies: ${result.rowsAdded} added, ${result.rowsUpdated} updated, ${result.rowsRemoved} hidden.`);
      },
      error: error => {
        this.loadingState.set('error');
        toast.error(error.error?.detail ?? 'Updating studies failed.');
      },
      complete: () => {
        this.loadingState.set('standby');
      },
    });
  }
}
