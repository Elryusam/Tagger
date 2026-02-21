import { Component } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterOutlet } from '@angular/router';
import { DataManagerService } from './services/data-manager';

@Component({
  selector: 'app-root',
  standalone: true,
  // IMPORTANTE: Ya no importamos los componentes individuales aquí, solo RouterOutlet
  imports: [CommonModule, RouterOutlet],
  // El template ahora es súper simple
  template: `
    <main class="app-container">
      <router-outlet></router-outlet>
    </main>
  `,
  styleUrls: ['./app.scss']
})
export class AppComponent {
  // Ya no necesitamos lógica aquí, el DataManager sigue vivo como Singleton
  constructor(public dataManager: DataManagerService) {}
}