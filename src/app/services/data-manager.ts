import { Injectable } from '@angular/core';
import { BehaviorSubject } from 'rxjs';
import { ImageData, WorkflowState } from '../models/image-data.interface';
import { GeminiService } from './gemini';
import { AIBackend } from '../models/ai-backend.interface';
import { db, ProjectEntity } from '../db/app.db';

@Injectable({
  providedIn: 'root'
})
export class DataManagerService {
  
  // Estados reactivos
  public state$ = new BehaviorSubject<WorkflowState>('setup');
  public images$ = new BehaviorSubject<ImageData[]>([]);
  public globalContext$ = new BehaviorSubject<string>('');
  
  // Variables Públicas
  public activeProjectId: number | null = null;
  public activeProjectName: string = '';
  public activationWord = '';
  public instructions = '';
  public apiKey = '';
  
  private aiService: AIBackend;

  constructor(private defaultAiService: GeminiService) {
    this.aiService = this.defaultAiService;
    this.initGlobalSettings();
  }

  // --- LIMPIEZA ---
  public clearMemoryState() {
    this.activeProjectId = null;
    this.activeProjectName = '';
    this.activationWord = '';
    this.instructions = '';
    this.images$.next([]); 
    this.globalContext$.next('');
    this.state$.next('setup');
  }

  // --- API KEY GLOBAL ---
  private initGlobalSettings() {
    const savedKey = localStorage.getItem('global_gemini_api_key');
    if (savedKey) {
      this.apiKey = savedKey;
      this.aiService.init(this.apiKey);
    }
  }

  hasApiKey() { return !!this.apiKey; }
  
  setApiKey(key: string) {
    this.apiKey = key.trim();
    this.aiService.init(this.apiKey);
    localStorage.setItem('global_gemini_api_key', this.apiKey);
  }

  removeApiKey() {
    this.apiKey = '';
    localStorage.removeItem('global_gemini_api_key');
  }

  // --- PROYECTOS (CRUD) ---
  
  async getAllProjects(): Promise<ProjectEntity[]> {
    // Siempre ordenamos por fecha de modificación (el más nuevo arriba)
    return await db.projects.orderBy('lastModified').reverse().toArray();
  }

  async createProject(name: string, triggerWord: string): Promise<number> {
    this.clearMemoryState();
    
    const newProject: ProjectEntity = {
      name: name.trim(),
      activationWord: triggerWord.trim(), // <--- SE GUARDA AQUÍ
      instructions: '',
      globalContext: '',
      lastModified: new Date()
    };
    
    // Esperamos confirmación de ID de la DB
    const id = await db.projects.add(newProject);
    return id; 
  }

  async loadProject(projectId: number) {
    this.clearMemoryState();

    const project = await db.projects.get(projectId);
    if (!project) throw new Error("Proyecto no encontrado");

    this.activeProjectId = project.id!;
    this.activeProjectName = project.name;
    this.activationWord = project.activationWord; // <--- SE RECUPERA AQUÍ
    this.instructions = project.instructions;
    this.globalContext$.next(project.globalContext);

    await this.loadImagesForProject(this.activeProjectId);

    const hasContext = !!project.globalContext;
    const hasImages = this.images$.value.length > 0;

    if (hasContext && hasImages) {
      this.setState('review_context');
    } else {
      this.setState('setup');
    }
  }

  // --- IMÁGENES ---
  private async loadImagesForProject(projectId: number) {
    const dbImages = await db.images.where('projectId').equals(projectId).toArray();
    const appImages: ImageData[] = dbImages.map(img => ({
      id: img.id,
      file: img.file,
      previewUrl: URL.createObjectURL(img.file),
      status: img.status === 'processing' ? 'pending' : img.status, 
      tags: img.tags,
      originalName: img.name
    }));
    this.images$.next(appImages);
  }

  async addFiles(files: File[]): Promise<{ added: number, duplicates: number }> {
    if (!this.activeProjectId) return { added: 0, duplicates: 0 };

    const existingImages = await db.images.where('projectId').equals(this.activeProjectId).toArray();
    const existingNames = new Set(existingImages.map(img => img.name));

    const filesToAdd: any[] = [];
    let duplicates = 0;

    for (const f of files) {
      if (existingNames.has(f.name)) duplicates++;
      else {
        filesToAdd.push({
          projectId: this.activeProjectId!,
          file: f,
          name: f.name,
          status: 'pending',
          tags: ''
        });
      }
    }

    if (filesToAdd.length > 0) {
      await db.images.bulkAdd(filesToAdd);
      await this.loadImagesForProject(this.activeProjectId);
    }
    return { added: filesToAdd.length, duplicates };
  }

  // --- GUARDADO ---
  async saveProjectMetadata() {
    if (!this.activeProjectId) return;
    await db.projects.update(this.activeProjectId, {
      activationWord: this.activationWord,
      instructions: this.instructions,
      globalContext: this.globalContext$.value,
      lastModified: new Date()
    });
  }

  /** Guarda la pantalla actual del proyecto para restaurarla al reabrir */
  async saveLastScreen(screen: 'setup' | 'review' | 'work') {
    if (!this.activeProjectId) return;
    await db.projects.update(this.activeProjectId, { lastScreen: screen, lastModified: new Date() });
  }

  /** Determina la pantalla correcta para un proyecto dado su estado */
  async getProjectTargetScreen(projectId: number): Promise<string> {
    const project = await db.projects.get(projectId);
    if (!project) return 'setup';

    // Si tiene lastScreen guardada, usarla
    if (project.lastScreen) {
      return project.lastScreen;
    }

    // Fallback: inferir por estado de datos
    const images = await db.images.where('projectId').equals(projectId).toArray();
    const hasImages = images.length > 0;
    const hasContext = !!project.globalContext;
    const hasDoneImages = images.some(i => i.status === 'done');

    if (hasDoneImages) return 'work';
    if (hasContext && hasImages) return 'review';
    return 'setup';
  }

  // Setters/Getters
  async setActivationWord(word: string) {
    this.activationWord = word.trim();
    await this.saveProjectMetadata();
  }
  getActivationWord() { return this.activationWord; }

  async setInstructions(instr: string) {
    this.instructions = instr;
    await this.saveProjectMetadata();
  }
  
  async updateGlobalContext(ctx: string) {
    this.globalContext$.next(ctx);
    await this.saveProjectMetadata();
  }

  async updateImageStatus(index: number, status: 'pending'|'processing'|'done'|'error', tags?: string) {
    const currentImgs = this.images$.value;
    const img = currentImgs[index];
    if (img && img.id) {
      img.status = status;
      if (tags !== undefined) img.tags = tags;
      this.images$.next([...currentImgs]); 
      await db.images.update(img.id, { status, tags: img.tags });
    }
  }

  /** Resetea todas las imágenes a pending y borra sus tags */
  async resetAllImageTags() {
    const currentImgs = this.images$.value;
    for (let i = 0; i < currentImgs.length; i++) {
      const img = currentImgs[i];
      img.status = 'pending';
      img.tags = '';
      if (img.id) {
        await db.images.update(img.id, { status: 'pending', tags: '' });
      }
    }
    this.images$.next([...currentImgs]);
  }

  // IA Flow
  setState(newState: WorkflowState) { this.state$.next(newState); }
  get currentState() { return this.state$.value; }
  get currentImages() { return this.images$.value; }

  async generateGlobalContext(): Promise<void> {
    if (this.currentImages.length === 0) return;
    this.setState('generating_context');
    try {
      const files = this.currentImages.map(img => new File([img.file], img.originalName, { type: img.file.type }));
      const context = await this.aiService.generateContext(files, this.instructions);
      await this.updateGlobalContext(context);
      this.setState('review_context'); 
    } catch (error) {
      console.error(error);
      this.setState('setup');
      alert("Error: " + error);
    }
  }

  async processSingleImage(index: number) {
    const imgData = this.currentImages[index];
    if (!imgData) {
      console.warn(`[DataManager] processSingleImage(${index}): imagen no encontrada en array`);
      return;
    }
    
    console.log(`[DataManager] ━━━ Procesando imagen ${index}: "${imgData.originalName}" ━━━`);
    console.log(`[DataManager] Estado actual: ${imgData.status}, file.type: ${imgData.file.type}, file.size: ${imgData.file.size}`);
    console.log(`[DataManager] globalContext (${this.globalContext$.value.length} chars):`, this.globalContext$.value.substring(0, 80) + '...');
    console.log(`[DataManager] instructions:`, this.instructions || '(vacío)');
    console.log(`[DataManager] apiKey configurada:`, !!this.apiKey, `(${this.apiKey.length} chars)`);

    // Marcamos como procesando
    await this.updateImageStatus(index, 'processing');
    
    try {
      const fileObj = new File([imgData.file], imgData.originalName, { type: imgData.file.type });
      console.log(`[DataManager] File creado: "${fileObj.name}" type=${fileObj.type} size=${fileObj.size}`);
      
      // Llamada a la IA
      const tags = await this.aiService.analyzeImage(fileObj, this.globalContext$.value, this.instructions);
      
      console.log(`[DataManager] Tags recibidos (${tags?.length || 0} chars):`, tags);

      // Validar que los tags sean reales (no vacíos ni mensajes de error)
      if (!tags || tags.trim().length === 0 || tags.startsWith('error:')) {
        console.warn(`[DataManager] ⚠️ Imagen ${index}: respuesta inválida ->`, tags);
        await this.updateImageStatus(index, 'error', '⚠️ Respuesta vacía de IA');
        return;
      }

      // ÉXITO: Marcamos done
      console.log(`[DataManager] ✅ Imagen ${index} DONE con tags:`, tags.substring(0, 80) + '...');
      await this.updateImageStatus(index, 'done', tags);

    } catch (error: any) {
      console.error(`Error procesando imagen ${index}:`, error);
      
      // FALLO: Marcamos error para que el bucle continúe con la siguiente
      let errorMsg = '⚠️ Error desconocido';
      if (error.message?.includes('SAFETY_BLOCK')) errorMsg = '⚠️ Bloqueo Seguridad';
      else if (error.message?.includes('EMPTY_RESPONSE')) errorMsg = '⚠️ Sin respuesta';
      else if (error.message?.includes('Timeout')) errorMsg = '⚠️ Timeout';
      else if (error.message?.includes('API Key')) errorMsg = '⚠️ API Key inválida';
      else errorMsg = `⚠️ ${error.message?.substring(0, 60) || 'Error desconocido'}`;
      
      await this.updateImageStatus(index, 'error', errorMsg);
    }
  }

  async startTagging() { this.setState('tagging'); }
}