import { Component, OnInit, OnDestroy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { DataManagerService } from '../../services/data-manager';
import { ImageData } from '../../models/image-data.interface';
import { Subscription } from 'rxjs';
import JSZip from 'jszip';
import { saveAs } from 'file-saver';
import { LoadingOverlay } from '../loading-overlay/loading-overlay';

@Component({
  selector: 'app-tagging-workspace',
  standalone: true,
  imports: [CommonModule, FormsModule, LoadingOverlay],
  templateUrl: './tagging-workspace.html',
  styleUrls: ['./tagging-workspace.scss']
})
export class TaggingWorkspace implements OnInit, OnDestroy {
  
  images: ImageData[] = [];
  tagStats: { tag: string, count: number }[] = [];
  tagFrequencyMap: { [key: string]: number } = {};
  maxFrequency = 0;
  
  private imagesSub: Subscription | null = null;
  isProcessing = false;
  isPaused = false;
  isLoadingProject = true;
  isDownloading = false;

  constructor(
    public dataManager: DataManagerService,
    private cdr: ChangeDetectorRef,
    private route: ActivatedRoute,
    private router: Router
  ) {}

  async ngOnInit() {
    console.log('[Workspace] ngOnInit iniciado');
    this.isLoadingProject = true;

    // 1. LEER URL (SOPORTE F5)
    const idStr = this.route.snapshot.paramMap.get('id');
    console.log('[Workspace] URL param id:', idStr, '| activeProjectId:', this.dataManager.activeProjectId);
    
    if (idStr) {
      const projectId = +idStr;
      
      if (this.dataManager.activeProjectId !== projectId) {
        console.log('[Workspace] Proyecto diferente, cargando', projectId);
        try {
          await this.dataManager.loadProject(projectId);
        } catch (e) {
          console.error('[Workspace] Error cargando proyecto:', e);
          this.router.navigate(['/dashboard']);
          return;
        }
      }
    }

    // 2. Detectar y reparar imágenes corruptas de ejecuciones anteriores
    this.repairCorruptedImages();

    // Guardar que estamos en workspace
    this.dataManager.saveLastScreen('work');

    // 3. SUSCRIPCIÓN
    console.log('[Workspace] Suscribiéndose a images$...');
    this.imagesSub = this.dataManager.images$.subscribe(imgs => {
      this.images = imgs;
      this.isLoadingProject = false;
      this.cdr.detectChanges();
      
      // Log estado de todas las imágenes
      const statusCounts = imgs.reduce((acc: any, img) => {
        acc[img.status] = (acc[img.status] || 0) + 1;
        return acc;
      }, {});
      console.log(`[Workspace] images$ emitió: ${imgs.length} imágenes. Estados:`, statusCounts);

      this.calculateStats();
      // Auto-start con pequeño delay
      setTimeout(() => {
         const hasPending = this.images.some(i => i.status === 'pending');
         console.log(`[Workspace] Auto-start check: isProcessing=${this.isProcessing}, isPaused=${this.isPaused}, hasPending=${hasPending}`);
         if (!this.isProcessing && !this.isPaused && hasPending) {
           console.log('[Workspace] ✅ Iniciando processQueue()...');
           this.processQueue();
         } else {
           console.log('[Workspace] ⏸️ No se inicia processQueue:', 
             this.isProcessing ? 'ya procesando' : '',
             this.isPaused ? 'pausado' : '',
             !hasPending ? 'sin imágenes pendientes' : '');
         }
      }, 500);
    });
  }

  ngOnDestroy() {
    if (this.imagesSub) this.imagesSub.unsubscribe();
    this.isProcessing = false; 
  }

  /**
   * Detecta imágenes "done" con tags basura (de ejecuciones anteriores con bug)
   * y las resetea a 'pending' para que se reprocesen.
   */
  private repairCorruptedImages() {
    const imgs = this.dataManager.currentImages;
    let repaired = 0;
    imgs.forEach((img, i) => {
      if (img.status === 'done' && img.tags) {
        const t = img.tags.trim().toLowerCase();
        if (t.startsWith('error:') || t.startsWith('⚠') || t === '' || t.includes('safety_block')) {
          console.warn(`[Workspace] 🔧 Reparando imagen ${i} "${img.originalName}": tags corruptos ("${img.tags}") → reseteando a pending`);
          this.dataManager.updateImageStatus(i, 'pending', '');
          repaired++;
        }
      }
    });
    if (repaired > 0) {
      console.log(`[Workspace] 🔧 ${repaired} imágenes reparadas y marcadas como pendientes.`);
    }
  }

  // --- NAVEGACIÓN ---
  goBack() {
    const pid = this.dataManager.activeProjectId;
    this.router.navigate(['/project', pid, 'review']);
  }

  goToDashboard() {
    this.dataManager.clearMemoryState();
    this.router.navigate(['/dashboard']);
  }

  // --- RESTO IGUAL QUE ANTES (Lógica de tags) ---
  
  get processedCount(): number {
    return this.images ? this.images.filter(i => i.status === 'done').length : 0;
  }

  async processQueue() {
    if (this.isProcessing) {
      console.log('[Workspace] processQueue(): ya está en ejecución, saliendo');
      return;
    }
    this.isProcessing = true;
    console.log('[Workspace] processQueue() INICIADO');

    // Bucle: Mientras no esté pausado Y queden imágenes pendientes
    while (!this.isPaused) {
      // 1. Buscamos la siguiente imagen pendiente
      const currentImgs = this.dataManager.currentImages;
      const index = currentImgs.findIndex(img => img.status === 'pending');
      
      console.log(`[Workspace] Buscando siguiente pendiente... index=${index} (de ${currentImgs.length} imágenes)`);

      // Si no hay más pendientes, terminamos
      if (index === -1) {
        console.log('[Workspace] ✅ No quedan imágenes pendientes. Proceso terminado.');
        this.isProcessing = false;
        break;
      }

      // 2. Scroll y UI
      this.scrollCardIntoView(index);
      
      // 3. PROCESAR (Esperamos a que termine, sea éxito o error)
      // Como modificamos el servicio para que capture el error y cambie el estado a 'error',
      // esta promesa siempre se resolverá, no lanzará excepción.
      await this.dataManager.processSingleImage(index);

      // 4. Actualizar estadísticas
      // (Opcional: solo si fue éxito, pero recalcular no daña)
      const finishedImg = this.dataManager.currentImages[index];
      if (finishedImg.status === 'done') {
        this.sortTagsByGlobalFrequency(finishedImg);
      }
      this.calculateStats();
      this.cdr.detectChanges(); // Forzar actualización visual

      // 5. Pequeña pausa para no ahogar el navegador
      await new Promise(r => setTimeout(r, 200));
    }

    this.isProcessing = false;
  }

  togglePause() {
    this.isPaused = !this.isPaused;
    if (!this.isPaused) this.processQueue();
  }

  sortTagsByGlobalFrequency(img: ImageData) {
    if (!img.tags) return;
    const tags = img.tags.split(',').map(t => t.trim());
    tags.sort((a, b) => (this.tagFrequencyMap[b.toLowerCase()] || 0) - (this.tagFrequencyMap[a.toLowerCase()] || 0));
    img.tags = tags.join(', ');
  }

  calculateStats() {
    const counts: { [key: string]: number } = {};
    let max = 0;
    this.images.forEach(img => {
      if (img.status === 'done' && img.tags) {
        img.tags.split(',').forEach(rawTag => {
            const t = rawTag.trim().toLowerCase();
            if(t) {
                counts[t] = (counts[t] || 0) + 1;
                if(counts[t] > max) max = counts[t];
            }
        });
      }
    });
    this.maxFrequency = max;
    this.tagFrequencyMap = counts;
    this.tagStats = Object.keys(counts).map(t => ({ tag: t, count: counts[t] })).sort((a, b) => b.count - a.count);
  }

  scrollCardIntoView(index: number) {
    const el = document.getElementById(`card-${index}`);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  getTags(img: ImageData): string[] {
    return img.tags ? img.tags.split(',').map(t => t.trim()).filter(Boolean) : [];
  }

  removeTag(index: number, tag: string) {
    const img = this.images[index];
    const newTags = this.getTags(img).filter(t => t.toLowerCase() !== tag.toLowerCase()).join(', ');
    this.dataManager.updateImageStatus(index, 'done', newTags);
    this.calculateStats();
  }

  addTag(index: number, event: any) {
    const val = event.target.value.trim();
    if(!val) return;
    const tags = this.getTags(this.images[index]);
    if(!tags.includes(val.toLowerCase())) {
        tags.push(val.toLowerCase());
        this.dataManager.updateImageStatus(index, 'done', tags.join(', '));
        this.calculateStats();
    }
    event.target.value = '';
  }

  /** Devuelve un color de fondo de blanco a verde basado en la frecuencia relativa */
  getFreqColor(count: number): { [key: string]: string } {
    if (this.maxFrequency <= 1) {
      return { 'background-color': '#ffffff', 'color': '#374151' };
    }
    const ratio = Math.min(count / this.maxFrequency, 1);
    // Interpolar entre blanco (255,255,255) y verde (34,197,94)
    const r = Math.round(255 - ratio * (255 - 34));
    const g = Math.round(255 - ratio * (255 - 197));
    const b = Math.round(255 - ratio * (255 - 94));
    const textColor = ratio > 0.6 ? '#ffffff' : '#166534';
    return {
      'background-color': `rgb(${r}, ${g}, ${b})`,
      'color': textColor,
      'border-color': ratio > 0.1 ? `rgba(34, 197, 94, ${ratio * 0.5})` : '#e5e7eb'
    };
  }

  getFreqClass(count: number): string {
    if (count <= 1) return 'freq-1';
    if (count === this.maxFrequency) return 'freq-max';
    const ratio = count / this.maxFrequency;
    return ratio < 0.33 ? 'freq-low' : (ratio < 0.66 ? 'freq-mid' : 'freq-high');
  }

  get allProcessed(): boolean {
    return this.images.length > 0 && this.images.every(i => i.status === 'done' || i.status === 'error');
  }

  get allDone(): boolean {
    return this.images.length > 0 && this.images.every(i => i.status === 'done');
  }

  get hasErrors(): boolean {
    return this.images.some(i => i.status === 'error');
  }

  /** Reintentar una imagen individual que falló */
  async retrySingleImage(index: number) {
    const img = this.images[index];
    if (img.status !== 'error') return;
    this.dataManager.updateImageStatus(index, 'pending');
    // Si no hay procesamiento activo, iniciar para esta imagen
    if (!this.isProcessing) {
      this.processQueue();
    }
  }

  retryErrors() {
    this.images.forEach((img, i) => {
        if(img.status === 'error') this.dataManager.updateImageStatus(i, 'pending');
    });
    this.isPaused = false;
    this.processQueue();
  }

  async downloadZip() {
    this.isDownloading = true;
    try {
      const zip = new JSZip();
      const activationWord = this.dataManager.activationWord; 
      
      this.images.forEach((img, i) => {
        const ext = img.originalName.split('.').pop() || 'png';
        zip.file(`${i + 1}.${ext}`, img.file);
        let content = img.tags;
        if (activationWord) content = `${activationWord}, ${content}`;
        zip.file(`${i + 1}.txt`, content);
      });
      const content = await zip.generateAsync({ type: 'blob' });
      saveAs(content, `dataset_${activationWord || 'booru'}.zip`);
    } finally {
      this.isDownloading = false;
      this.cdr.detectChanges();
    }
  }
}