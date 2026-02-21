import { Routes } from '@angular/router';
import { Dashboard } from './components/dashboard/dashboard';
import { SetupScreen } from './components/setup-screen/setup-screen';
import { ContextReview } from './components/context-review/context-review';
import { TaggingWorkspace } from './components/tagging-workspace/tagging-workspace';

export const routes: Routes = [
  // Ruta por defecto: Dashboard
  { path: '', component: Dashboard },
  
  // Ruta para el Dashboard explícito
  { path: 'dashboard', component: Dashboard },

  // Rutas del Proyecto (Usamos :id para saber cuál cargar)
  { path: 'project/:id/setup', component: SetupScreen },
  { path: 'project/:id/review', component: ContextReview },
  { path: 'project/:id/work', component: TaggingWorkspace },

  // Cualquier ruta desconocida redirige al inicio
  { path: '**', redirectTo: '' }
];