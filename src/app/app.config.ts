import { ApplicationConfig } from '@angular/core';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { routes } from './app.routes';

export const appConfig: ApplicationConfig = {
  providers: [
    // Proveemos el router con las rutas definidas
    // withComponentInputBinding permite recibir el ':id' directamente como variable @Input
    provideRouter(routes, withComponentInputBinding())
  ]
};