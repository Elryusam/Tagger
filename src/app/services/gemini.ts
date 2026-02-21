import { Injectable } from '@angular/core';
import { GoogleGenerativeAI, HarmBlockThreshold, HarmCategory } from '@google/generative-ai';
import { AIBackend } from '../models/ai-backend.interface';

@Injectable({
  providedIn: 'root'
})
export class GeminiService implements AIBackend {
  
  private genAI: GoogleGenerativeAI | null = null;
  private model: any = null;
  
  // Usamos el modelo Flash que es rápido y bueno para visión
  private readonly MODEL_NAME = "gemini-2.5-flash"; 

  init(apiKey: string) {
    this.genAI = new GoogleGenerativeAI(apiKey);
    // Construimos safety settings dinámicamente para incluir todas las categorías disponibles
    const safetySettings: any[] = [
      { category: HarmCategory.HARM_CATEGORY_HARASSMENT, threshold: HarmBlockThreshold.BLOCK_NONE },
      { category: HarmCategory.HARM_CATEGORY_HATE_SPEECH, threshold: HarmBlockThreshold.BLOCK_NONE },
      { category: HarmCategory.HARM_CATEGORY_SEXUALLY_EXPLICIT, threshold: HarmBlockThreshold.BLOCK_NONE },
      { category: HarmCategory.HARM_CATEGORY_DANGEROUS_CONTENT, threshold: HarmBlockThreshold.BLOCK_NONE }
    ];
    // Agregar CIVIC_INTEGRITY si existe en esta versión del SDK
    if ((HarmCategory as any).HARM_CATEGORY_CIVIC_INTEGRITY) {
      safetySettings.push({
        category: (HarmCategory as any).HARM_CATEGORY_CIVIC_INTEGRITY,
        threshold: HarmBlockThreshold.BLOCK_NONE
      });
    }

    this.model = this.genAI.getGenerativeModel({
      model: this.MODEL_NAME,
      // CONFIGURACIÓN DE SEGURIDAD: Desbloquear todo
      safetySettings
    });

    console.log('[Gemini] Modelo inicializado:', this.MODEL_NAME, 'Safety categories:', safetySettings.length);
  }

  private async fileToGenerativePart(file: File): Promise<{inlineData: {data: string, mimeType: string}}> {
    console.log(`[Gemini] Convirtiendo archivo: "${file.name}" (${file.type}, ${(file.size / 1024).toFixed(1)} KB)`);
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const result = reader.result as string;
          const base64Data = result.split(',')[1];
          if (!base64Data) throw new Error("Error convert image: base64 vacío");
          console.log(`[Gemini] ✅ Archivo convertido: "${file.name}" → base64 (${(base64Data.length / 1024).toFixed(1)} KB)`);
          resolve({ inlineData: { data: base64Data, mimeType: file.type } });
        } catch (e) { 
          console.error(`[Gemini] ❌ Error convirtiendo "${file.name}":`, e);
          reject(e); 
        }
      };
      reader.onerror = (error) => {
        console.error(`[Gemini] ❌ FileReader error para "${file.name}":`, error);
        reject(error);
      };
      reader.readAsDataURL(file);
    });
  }

  // --- GENERACIÓN DE CONTEXTO GLOBAL (SANITIZADO) ---
  async generateContext(files: File[], extraInstructions: string): Promise<string> {
    if (!this.model) throw new Error("API Key no configurada");
    const sampleFiles = files.slice(0, 3);
    console.log(`[Gemini] generateContext: Usando ${sampleFiles.length} imágenes de muestra`);
    const imageParts = await Promise.all(sampleFiles.map(f => this.fileToGenerativePart(f)));

    const prompt = `
      Analyze these images to create a Character Profile.
      OUTPUT FORMAT (Strictly separate with "|||"):
      [Natural Language Description] ||| [Booru Tags]

      PART 1: NATURAL LANGUAGE DESCRIPTION
      - Describe appearance in plain English (or Spanish if requested).
      - Focus on constant features (hair, eyes, outfit).

      PART 2: BOORU TAGS
      - Category (1girl, 1boy, creature, etc).
      - Physical traits & Constant Outfit.
      - NO style tags (anime, realistic) except 'chibi'.
      - NO character name.

      User guidance: ${extraInstructions}
    `;

    console.log('[Gemini] generateContext: Enviando prompt a API...');
    try {
        const result = await this.model.generateContent([prompt, ...imageParts]);
        const response = result.response;
        console.log('[Gemini] generateContext: Respuesta RAW:', JSON.stringify({
          promptFeedback: response?.promptFeedback,
          candidates: response?.candidates?.map((c: any) => ({
            finishReason: c.finishReason,
            safetyRatings: c.safetyRatings
          }))
        }, null, 2));
        const text = response.text();
        console.log(`[Gemini] generateContext: Texto (${text.length} chars):`, text.substring(0, 200));
        return text; 
    } catch (e: any) {
        console.error('[Gemini] generateContext ERROR:', e);
        if (e.message?.includes("PROHIBITED") || e.message?.includes("SAFETY")) {
             throw new Error("Contenido bloqueado por seguridad. Intenta instrucciones más suaves.");
        }
        throw e;
    }
  }

  // --- NUEVO: REFINAMIENTO POR CHAT ---
  async refineContext(
    currentDesc: string, 
    currentTags: string, 
    userFeedback: string, 
    files: File[]
  ): Promise<string> {
    if (!this.model) throw new Error("API Key no configurada");
    
    // Volvemos a enviar las imágenes para que la IA verifique
    const sampleFiles = files.slice(0, 3);
    const imageParts = await Promise.all(sampleFiles.map(f => this.fileToGenerativePart(f)));

    const prompt = `
      You are an AI assistant refining a character profile based on user feedback.
      
      CURRENT PROFILE:
      "${currentDesc}"
      
      CURRENT TAGS:
      "${currentTags}"
      
      USER CORRECTION/FEEDBACK:
      "${userFeedback}"
      
      TASK:
      1. Look at the images again.
      2. Apply the user's correction to the description and tags.
      3. Output the updated profile in the same format.
      
      OUTPUT FORMAT:
      [Updated Description] ||| [Updated Tags]
    `;

    const result = await this.model.generateContent([prompt, ...imageParts]);
    return result.response.text();
  }

  // --- ANÁLISIS INDIVIDUAL ---
  async analyzeImage(file: File, context: string, instructions: string): Promise<string> {
    if (!this.model) {
      console.error('[Gemini] ❌ analyzeImage: modelo no inicializado (¿falta API Key?)');
      throw new Error("API Key no configurada");
    }

    console.log(`[Gemini] ━━━ analyzeImage: "${file.name}" (${file.type}, ${(file.size/1024).toFixed(1)}KB) ━━━`);
    console.log(`[Gemini] Context (${context.length} chars):`, context.substring(0, 100) + '...');
    console.log(`[Gemini] Instructions:`, instructions || '(vacío)');

    const imagePart = await this.fileToGenerativePart(file);
    
    const prompt = `
      Generate comma-separated Danbooru-style tags.
      
      CONTEXT (Always include): [${context}]
      
      RULES:
      1. NO REDUNDANCY: Avoid repeating concepts (e.g. if 'blue dress' exists, don't add 'dress').
      2. NO STYLE TAGS: Do not include 'anime', '3d', 'render', 'comic'. (Exception: 'chibi' is OK).
      3. Add specific tags for: Pose, Action, Background, Angle.
      
      User instructions: [${instructions}].
      Output ONLY comma-separated tags.
    `;

    console.log(`[Gemini] Prompt (${prompt.length} chars). Enviando a ${this.MODEL_NAME}...`);
    const timeoutPromise = new Promise((_, reject) => setTimeout(() => reject(new Error("Timeout: 30s sin respuesta")), 30000));
    
    try {
        const t0 = performance.now();
        const result: any = await Promise.race([this.model.generateContent([prompt, imagePart]), timeoutPromise]);
        const elapsed = ((performance.now() - t0) / 1000).toFixed(1);
        const response = result.response;

        // LOG COMPLETO de la respuesta
        console.log(`[Gemini] Respuesta recibida en ${elapsed}s. Inspeccionando...`);
        console.log('[Gemini] promptFeedback:', JSON.stringify(response?.promptFeedback || 'N/A'));
        console.log('[Gemini] candidates count:', response?.candidates?.length || 0);
        
        if (response?.candidates) {
          response.candidates.forEach((c: any, idx: number) => {
            console.log(`[Gemini] candidate[${idx}]:`, JSON.stringify({
              finishReason: c.finishReason,
              safetyRatings: c.safetyRatings,
              contentParts: c.content?.parts?.length || 0,
              textPreview: c.content?.parts?.[0]?.text?.substring(0, 100) || '(vacío)'
            }, null, 2));
          });
        }

        // Inspeccionar bloqueo de seguridad ANTES de llamar text()
        const blockReason = response?.promptFeedback?.blockReason;
        if (blockReason) {
          console.warn('[Gemini] ⛔ Prompt BLOQUEADO por:', blockReason);
          console.warn('[Gemini] promptFeedback completo:', response.promptFeedback);
          throw new Error(`SAFETY_BLOCK: Prompt bloqueado (${blockReason})`);
        }

        const candidate = response?.candidates?.[0];
        if (!candidate) {
          console.warn('[Gemini] ⛔ Sin candidatos en la respuesta');
          console.warn('[Gemini] Response completa:', JSON.stringify(response));
          throw new Error('SAFETY_BLOCK: Sin candidatos en respuesta');
        }
        if (candidate.finishReason === 'SAFETY') {
          console.warn('[Gemini] ⛔ finishReason=SAFETY. safetyRatings:', candidate.safetyRatings);
          throw new Error('SAFETY_BLOCK: Respuesta bloqueada por seguridad');
        }

        let text: string;
        try {
          text = response.text();
        } catch (textErr: any) {
          console.error('[Gemini] ❌ Error al llamar response.text():', textErr);
          console.error('[Gemini] Response raw:', JSON.stringify(response));
          throw new Error('SAFETY_BLOCK: response.text() lanzó excepción - ' + textErr.message);
        }

        console.log(`[Gemini] Texto RAW (${text.length} chars):`, text);

        if (!text || text.trim().length === 0) {
          console.warn('[Gemini] ⚠️ Texto vacío tras response.text()');
          throw new Error('EMPTY_RESPONSE: La API devolvió respuesta vacía');
        }

        let tags = this.cleanTags(text);
        console.log(`[Gemini] Tags limpios:`, tags);
        const finalTags = this.postProcessTags(tags);
        console.log(`[Gemini] ✅ Tags finales:`, finalTags);
        return finalTags; 
    } catch (e: any) {
         console.error(`[Gemini] ❌ analyzeImage FALLÓ para "${file.name}":`, e.message || e);
         // SIEMPRE lanzar, nunca retornar strings de error como tags
         if (e.message?.includes('SAFETY_BLOCK') || e.message?.includes('EMPTY_RESPONSE')) {
           throw e;
         }
         if (e.message?.includes("PROHIBITED") || e.message?.includes("SAFETY")) {
             throw new Error('SAFETY_BLOCK: ' + e.message);
         }
         throw e;
    }
  }

  private cleanTags(text: string): string {
    if (!text) return "";
    return text.replace(/\n/g, " ")
               .replace(/\|\|\|/g, "") 
               .split(',')
               .map(t => t.trim().toLowerCase().replace(/_/g, " "))
               .filter(t => t.length > 0)
               .join(', ');
  }

  // --- FILTRO REDUNDANCIA ---
  private postProcessTags(tagsStr: string): string {
    let tags = tagsStr.split(',').map(t => t.trim().toLowerCase());
    
    const banned = ['anime', 'cartoon', 'realistic', 'sketch', 'drawing', 'illustration', '3d', 'render'];
    tags = tags.filter(t => !banned.includes(t));

    const uniqueTags = new Set(tags);
    const finalTags: string[] = [];

    tags.forEach(tag => {
      let isRedundant = false;
      for (const other of tags) {
        if (other !== tag && other.includes(tag)) {
          const words = other.split(' ');
          if (words.includes(tag)) { 
             isRedundant = true; 
             break;
          }
        }
      }
      if (!isRedundant) finalTags.push(tag);
    });

    return finalTags.join(', ');
  }
}