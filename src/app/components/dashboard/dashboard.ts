import { Component, OnInit, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { DataManagerService } from '../../services/data-manager';
import { ProjectEntity, db } from '../../db/app.db';
import { LoadingOverlay } from '../loading-overlay/loading-overlay';

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [CommonModule, FormsModule, LoadingOverlay],
  templateUrl: './dashboard.html',
  styleUrls: ['./dashboard.scss']
})
export class Dashboard implements OnInit {
  
  projects: ProjectEntity[] = [];
  isLoading = true;
  isCreating = false;
  
  newProjectName = '';
  newProjectTrigger = '';
  apiKeyInput = '';
  hasSavedKey = false;

  constructor(
    public dataManager: DataManagerService,
    private router: Router,
    private cdr: ChangeDetectorRef // <--- Inyectar detector de cambios
  ) {
    this.refreshKeyStatus();
  }

  async ngOnInit() {
    console.log("🔄 Iniciando Dashboard...");
    this.dataManager.clearMemoryState();
    
    // Forzamos una pequeña espera para asegurar que Dexie esté listo
    setTimeout(() => {
      this.loadProjects();
    }, 100);
  }

  async loadProjects() {
    this.isLoading = true;
    this.cdr.detectChanges(); // Actualizar UI a "Cargando..."

    try {
      // Pedimos los datos a la DB
      console.log("📂 Consultando base de datos...");
      const data = await this.dataManager.getAllProjects();
      
      console.log(`✅ Proyectos encontrados: ${data.length}`, data);
      this.projects = data;

    } catch (error) {
      console.error("❌ Error leyendo DB:", error);
      alert("Error leyendo base de datos. Ver consola.");
    } finally {
      this.isLoading = false;
      this.cdr.detectChanges(); // <--- CRÍTICO: Forzar actualización de pantalla final
    }
  }

  // --- RESTO DEL CÓDIGO (Igual que antes) ---

  startCreation() { 
    this.isCreating = true; 
    this.newProjectName = '';
    this.newProjectTrigger = '';
  }
  
  cancelCreation() { this.isCreating = false; }

  async confirmCreation() {
    if (!this.newProjectName.trim() || !this.newProjectTrigger.trim()) {
      alert("Nombre y Trigger Word son obligatorios.");
      return;
    }

    try {
      const newId = await this.dataManager.createProject(this.newProjectName, this.newProjectTrigger);
      console.log("✨ Proyecto creado con ID:", newId);
      this.router.navigate(['/project', newId, 'setup']);
    } catch (e) {
      alert("Error al guardar: " + e);
    }
  }

  async openProject(id: number) {
    const screen = await this.dataManager.getProjectTargetScreen(id);
    this.router.navigate(['/project', id, screen]);
  }

  async deleteProject(id: number, event: Event) {
    event.stopPropagation();
    if (confirm("¿Borrar proyecto?")) {
      await db.images.where('projectId').equals(id).delete();
      await db.projects.delete(id);
      this.loadProjects();
    }
  }

  refreshKeyStatus() {
    this.hasSavedKey = this.dataManager.hasApiKey();
    this.apiKeyInput = this.hasSavedKey ? this.dataManager.apiKey : '';
  }

  saveGlobalKey() {
    if (this.apiKeyInput.trim().length > 10) {
      this.dataManager.setApiKey(this.apiKeyInput.trim());
      this.refreshKeyStatus();
    }
  }

  removeGlobalKey() {
    if(confirm("¿Borrar API Key?")) {
      this.dataManager.removeApiKey();
      this.refreshKeyStatus();
    }
  }
}