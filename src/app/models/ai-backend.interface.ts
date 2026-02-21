export interface AIBackend {
  init(apiKey: string): void;
  
  generateContext(files: File[], extraInstructions: string): Promise<string>;
  
  analyzeImage(file: File, context: string, instructions: string): Promise<string>;

  // --- AGREGAR ESTO ---
  // Método opcional (?) o requerido para el refinamiento
  refineContext?(
    currentDesc: string, 
    currentTags: string, 
    userFeedback: string, 
    files: File[]
  ): Promise<string>;
}