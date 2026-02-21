export interface ImageData {
  id?: number;             // <--- NUEVO: ID autoincremental de la base de datos
  file: File | Blob;       // Aceptamos Blob también (así se guarda en DB)
  previewUrl: string;      // URL temporal (se regenera al recargar)
  status: 'pending' | 'processing' | 'done' | 'error';
  tags: string;
  originalName: string;
}

export type WorkflowState = 'setup' | 'generating_context' | 'review_context' | 'tagging' | 'finished';