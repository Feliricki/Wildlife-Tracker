import { Directive } from '@angular/core';
import { FormGroup, AbstractControl } from '@angular/forms';

// Shared form helpers for components; the decorator is only there so Angular accepts the base class.
@Directive()
export abstract class BaseFormDirective {

  // the form model
  form!: FormGroup;
  getErrors(control: AbstractControl, displayName: string, customMessages: { [key: string]: string } | null = null): string[] {
    const errors: string[] = [];
    Object.keys(control.errors || {}).forEach((key) => {
      switch (key) {
        case 'required':
          errors.push(`${displayName} ${customMessages?.[key] ?? "is required."} `);
          break;
        case 'pattern':
          errors.push(`${displayName} ${customMessages?.[key] ?? " contains invalid characters."}`);
          break;
        case 'isDupeField':
          errors.push(`${displayName} ${customMessages?.[key] ?? "already exists: choose another."}`);
          break;
        default:
          errors.push(`${displayName} is invalid.`);
          break;
      }
    });
    return errors;
  }
  constructor() { return; }
  }
