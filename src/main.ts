import { bootstrapApplication } from '@angular/platform-browser';
import { AppComponent } from './app/app'; // Asegúrate que apunta al archivo correcto
import { appConfig } from './app/app.config';

bootstrapApplication(AppComponent, appConfig)
  .catch((err) => console.error(err));