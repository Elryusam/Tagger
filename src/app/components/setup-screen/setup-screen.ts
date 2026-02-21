import { Component, OnInit, OnDestroy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { DataManagerService } from '../../services/data-manager';
import { Subscription } from 'rxjs';
import { LoadingOverlay } from '../loading-overlay/loading-overlay';

@Component({
  selector: 'app-setup-screen',
  standalone: true,
  imports: [CommonModule, FormsModule, LoadingOverlay],
  templateUrl: './setup-screen.html',
  styleUrls: ['./setup-screen.scss']
})
export class SetupScreen implements OnInit, OnDestroy {
  
  // Datos
  activationWordDisplay: string = '';
  instructionsInput: string = '';
  imageCount: number = 0;
  hasGlobalKey: boolean = false;
  
  // --- NUEVOS ESTADOS DE CARGA ---
  isLoadingProject: boolean = true; // Empieza true para no mostrar nada vacío
  isUploading: boolean = false;     // Para el botón de subir
  uploadStatusText: string = '';    // "Cargando imagen X..."
  
  private imgSub: Subscription | null = null;
  private projectIdFromUrl: number | null = null;

  constructor(
    public dataManager: DataManagerService,
    private route: ActivatedRoute,
    private router: Router,
    private cdr: ChangeDetectorRef // Para forzar actualización visual
  ) {
    this.hasGlobalKey = this.dataManager.hasApiKey();
  }

  async ngOnInit() {
    this.isLoadingProject = true; // Bloqueamos pantalla
    
    try {
      const idStr = this.route.snapshot.paramMap.get('id');
      
      if (idStr) {
        this.projectIdFromUrl = +idStr;
        
        // Cargamos proyecto si no es el actual
        if (this.dataManager.activeProjectId !== this.projectIdFromUrl) {
          await this.dataManager.loadProject(this.projectIdFromUrl);
        }
        
        // Asignamos datos locales
        this.activationWordDisplay = this.dataManager.getActivationWord();
        this.instructionsInput = this.dataManager.instructions;
      }

      // Suscripción
      this.imgSub = this.dataManager.images$.subscribe(imgs => {
        this.imageCount = imgs.length;
      });

      // Guardar que estamos en setup
      this.dataManager.saveLastScreen('setup');

    } catch (e) {
      console.error(e);
      this.router.navigate(['/dashboard']);
    } finally {
      // --- FINALMENTE: Desbloqueamos la pantalla ---
      // Usamos un pequeño timeout para que la transición sea suave
      setTimeout(() => {
        this.isLoadingProject = false;
        this.cdr.detectChanges();
      }, 300);
    }
  }

  ngOnDestroy() {
    if (this.imgSub) this.imgSub.unsubscribe();
  }

  // --- SUBIDA DE IMÁGENES MEJORADA ---
  async onFilesSelected(event: any) {
    const files: FileList = event.target.files;
    
    if (files && files.length > 0) {
      this.isUploading = true; // Bloqueamos botón
      this.uploadStatusText = `Preparando ${files.length} archivos...`;
      this.cdr.detectChanges();

      try {
        // Simulamos un pequeño delay para que el usuario vea que algo pasa
        // (IndexedDB a veces es tan rápido que el usuario no cree que se guardó)
        await new Promise(r => setTimeout(r, 500)); 
        
        this.uploadStatusText = `Guardando en base de datos...`;
        this.cdr.detectChanges();

        const result = await this.dataManager.addFiles(Array.from(files));
        
        // Feedback final
        if (result.duplicates > 0) {
           const lastFile = files[files.length-1].name;
           this.uploadStatusText = `⚠️ Finalizado. Último procesado: ${lastFile}`;
           
           setTimeout(() => {
             if (result.added === 0) alert(`⚠️ Todas las imágenes ya existían.`);
             else alert(`✅ Añadidas ${result.added}. Se omitieron ${result.duplicates} duplicadas.`);
           }, 100);
        } else {
           this.uploadStatusText = "✅ ¡Carga completada!";
        }

      } catch (error) {
        alert("Error subiendo archivos: " + error);
      } finally {
        // Limpiamos estado
        setTimeout(() => {
          this.isUploading = false;
          this.uploadStatusText = '';
          this.cdr.detectChanges();
        }, 1500); // Dejamos el mensaje de éxito 1.5 seg
        
        event.target.value = ''; 
      }
    }
  }

  // --- RESTO IGUAL ---
  closeProject() {
    this.dataManager.clearMemoryState();
    this.router.navigate(['/dashboard']);
  }

  async onDataChange() {
    await this.dataManager.setInstructions(this.instructionsInput);
  }

  async startProcess() {
    await this.onDataChange();
    await this.dataManager.generateGlobalContext();
    if (this.dataManager.activeProjectId) {
      await this.dataManager.saveLastScreen('review');
      this.router.navigate(['/project', this.dataManager.activeProjectId, 'review']);
    }
  }

  get hasFiles(): boolean { return this.imageCount > 0; }
  get isLoadingContext(): boolean { return this.dataManager.currentState === 'generating_context'; }
  
  get canStart(): boolean {
    // No permitimos iniciar si estamos subiendo fotos
    return !this.isUploading && this.hasGlobalKey && this.hasFiles && this.activationWordDisplay.length > 0;
  }
}