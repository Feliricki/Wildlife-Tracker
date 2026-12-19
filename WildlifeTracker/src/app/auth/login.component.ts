import { Component, OnInit, inject, ChangeDetectionStrategy } from '@angular/core';
import {  Router, RouterLink } from '@angular/router';
import { FormGroup, FormControl, Validators, FormsModule, ReactiveFormsModule } from '@angular/forms';

import { BaseFormDirective } from '../base-form.directive';
import { AuthService } from './auth.service';
import { LoginRequest } from './login-request';
import { LoginResult } from './login-result';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideEye, lucideEyeOff } from '@ng-icons/lucide';
import { HlmButton } from '@spartan-ng/helm/button';
import { HlmInput } from '@spartan-ng/helm/input';
import { PageComponent } from '../shell/page.component';


@Component({
    selector: 'app-login',
    templateUrl: './login.component.html',
    viewProviders: [provideIcons({ lucideEye, lucideEyeOff })],
    changeDetection: ChangeDetectionStrategy.Eager,
    imports: [FormsModule, ReactiveFormsModule, NgIcon, HlmButton, HlmInput, PageComponent, RouterLink]
})
export class LoginComponent extends BaseFormDirective implements OnInit {
  private router = inject(Router);
  private authService = inject(AuthService);

  title?: string;
  loginResult?: LoginResult;
  hide = true;

  ngOnInit(): void {
    this.form = new FormGroup({
      username: new FormControl('', Validators.required),
      password: new FormControl('', Validators.required)
    });
  }

  onSubmit() {
    const loginRequest = <LoginRequest>{};
    loginRequest.username = this.form.controls['username'].value;
    loginRequest.password = this.form.controls['password'].value;

    this.authService
      .login(loginRequest)
      .subscribe({
        next: (response) => {
          this.loginResult = response;
          if (response.success) {
            this.router.navigate(['/']);
          }
        },
        error: (err) => {
          if (err.status === 401 || err.status === 429) {
            this.loginResult = err.error;
          }
        }
      });
  }
}
