import { NgModule } from '@angular/core';
import { Routes, RouterModule } from '@angular/router';
import { TrackerViewComponent } from './tracker-view/tracker-view.component';
import { LoginComponent } from './auth/login.component';
import { ReferenceComponent } from "./static-pages/references/reference.component";
import { PageNotFoundComponent } from "./page-not-found/page-not-found.component";
import { AdminPageComponent } from './admin/admin-page/admin-page.component';
import { adminPageGuard } from './admin/admin-page.guard';

const routes: Routes = [
    { path: '', component: TrackerViewComponent, pathMatch: 'full' },
    { path: 'references', component: ReferenceComponent },
    { path: 'login', component: LoginComponent },
    { path: "admin-page", component: AdminPageComponent, canActivate: [adminPageGuard] },
    { path: '**', component: PageNotFoundComponent },
];
@NgModule({
    imports: [RouterModule.forRoot(routes)],
    exports: [RouterModule]
})
export class AppRoutingModule { }
