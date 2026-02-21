import { Component, OnInit, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { DataManagerService } from '../../services/data-manager';
import { LoadingOverlay } from '../loading-overlay/loading-overlay';

@Component({
  selector: 'app-context-review',
  standalone: true,
  imports: [CommonModule, FormsModule, LoadingOverlay],
  templateUrl: './context-review.html',
  styleUrls: ['./context-review.scss']
})
export class ContextReview implements OnInit {

  description: string = '';
  tags: string = '';
  
  userFeedback: string = '';
  isRefining: boolean = false;
  chatHistory: {role: 'ai' | 'user', text: string}[] = [];

  sampleImages: string[] = [];
  currentImageIndex: number = 0;
  isLoadingProject: boolean = true;

  constructor(
    public dataManager: DataManagerService,
    private cdr: ChangeDetectorRef,
    private route: ActivatedRoute, // Para leer URL
    private router: Router
  ) {}

  async ngOnInit() {
    // 1. RECUPERAR ID DE URL (Soporte F5)
    const idStr = this.route.snapshot.paramMap.get('id');
    
    if (idStr) {
      const projectId = +idStr;

      // Si el servicio está vacío (recarga), cargamos el proyecto
      if (this.dataManager.activeProjectId !== projectId) {
        try {
          await this.dataManager.loadProject(projectId);
        } catch (error) {
          this.router.navigate(['/dashboard']);
          return;
        }
      }

      // 2. INICIAR VISTA
      this.initViewData();
    }

    // Guardar que estamos en review
    this.dataManager.saveLastScreen('review');
    this.isLoadingProject = false;
    this.cdr.detectChanges();
  }

  initViewData() {
    this.sampleImages = this.dataManager.currentImages
      .slice(0, 5)
      .map(img => img.previewUrl);

    this.processResponse(this.dataManager.globalContext$.value);
  }

  // --- NAVEGACIÓN ---

  /** Ir directo al workspace (si ya hay tags procesados) */
  goToWork() {
    const pid = this.dataManager.activeProjectId;
    this.router.navigate(['/project', pid, 'work']);
  }

  /** Verificar si ya hay imágenes etiquetadas */
  get hasTaggedImages(): boolean {
    return this.dataManager.currentImages.some(i => i.status === 'done' || i.status === 'error');
  }

  /** Resetear todo el trabajo y reprocesar desde cero */
  async resetAndReprocess() {
    const confirmed = confirm(
      '⚠️ Esto borrará TODOS los tags generados en el workspace actual.\n\n' +
      'Las imágenes se mantendrán, pero se volverán a procesar desde cero con el nuevo contexto.\n\n' +
      '¿Deseas continuar?'
    );
    if (!confirmed) return;

    // 1. Guardar contexto actual
    this.dataManager.updateGlobalContext(this.tags);
    const finalInstructions = `Global visual context: ${this.description}.`;
    this.dataManager.setInstructions(finalInstructions);

    // 2. Resetear todas las imágenes a pending
    await this.dataManager.resetAllImageTags();

    // 3. Navegar al workspace
    this.dataManager.saveLastScreen('work');
    const pid = this.dataManager.activeProjectId;
    this.router.navigate(['/project', pid, 'work']);
  }

  confirmAndContinue() {
    this.dataManager.updateGlobalContext(this.tags);
    const finalInstructions = `Global visual context: ${this.description}.`;
    this.dataManager.setInstructions(finalInstructions);

    // Guardar pantalla y navegar
    this.dataManager.saveLastScreen('work');
    const pid = this.dataManager.activeProjectId;
    this.router.navigate(['/project', pid, 'work']);
  }

  goBack() {
    // Volver a Setup
    const pid = this.dataManager.activeProjectId;
    this.router.navigate(['/project', pid, 'setup']);
  }

  // --- LÓGICA (Igual que antes) ---
  nextImage() {
    if (this.currentImageIndex < this.sampleImages.length - 1) this.currentImageIndex++;
    else this.currentImageIndex = 0;
  }

  prevImage() {
    if (this.currentImageIndex > 0) this.currentImageIndex--;
    else this.currentImageIndex = this.sampleImages.length - 1;
  }

  processResponse(fullResponse: string) {
    if (!fullResponse) {
        this.description = "Esperando análisis...";
        return;
    }
    const clean = fullResponse.replace(/```/g, '').trim(); 
    if (clean.includes('|||')) {
      const parts = clean.split('|||');
      this.description = parts[0].trim();
      this.tags = this.cleanTagsDisplay(parts[1]);
    } else {
      this.tags = this.cleanTagsDisplay(clean);
      this.description = "Descripción no disponible.";
    }
    if (this.chatHistory.length === 0) {
        this.chatHistory = [{ role: 'ai', text: this.description }];
    }
  }

  cleanTagsDisplay(text: string): string { return text ? text.replace(/\n/g, "").trim() : ""; }

  async sendCorrection() {
    if (!this.userFeedback.trim()) return;
    const feedback = this.userFeedback;
    this.userFeedback = ''; 
    this.isRefining = true;
    this.chatHistory.push({ role: 'user', text: feedback });
    this.cdr.detectChanges(); 
    this.scrollToBottom();

    try {
        const files = this.dataManager.currentImages.map(i => i.file);
        const backend = this.dataManager['aiService'] as any; 
        
        const newResponse = await backend.refineContext(
            this.description, this.tags, feedback, files
        );

        if (newResponse.includes('|||')) {
            const parts = newResponse.split('|||');
            this.description = parts[0].trim();
            this.tags = this.cleanTagsDisplay(parts[1]);
            this.chatHistory.push({ role: 'ai', text: this.description });
            this.dataManager.updateGlobalContext(newResponse);
        } else {
             this.chatHistory.push({ role: 'ai', text: "Datos actualizados." });
             this.tags = this.cleanTagsDisplay(newResponse);
        }
    } catch (error: any) {
        this.chatHistory.push({ role: 'ai', text: "Error: " + error.message });
    } finally {
        this.isRefining = false;
        this.cdr.detectChanges(); 
        this.scrollToBottom();
    }
  }

  scrollToBottom() {
    setTimeout(() => {
        const chatBox = document.querySelector('.chat-messages');
        if(chatBox) chatBox.scrollTop = chatBox.scrollHeight;
    }, 100);
  }
}