import Dexie, { Table } from 'dexie';

export interface ProjectEntity {
  id?: number;
  name: string;
  activationWord: string;
  instructions: string;
  globalContext: string;
  lastModified: Date;
  lastScreen?: 'setup' | 'review' | 'work';
}

export interface ImageEntity {
  id?: number;
  projectId: number;
  file: Blob;
  name: string;
  status: 'pending' | 'processing' | 'done' | 'error';
  tags: string;
}

export interface SettingEntity {
  key: string;
  value: string;
}

export class AppDatabase extends Dexie {
  projects!: Table<ProjectEntity, number>;
  images!: Table<ImageEntity, number>;
  settings!: Table<SettingEntity, string>;

  constructor() {
    super('BooruTaggerDB');
    
    this.version(4).stores({
      projects: '++id, lastModified', 
      images: '++id, projectId',     
      settings: 'key'
    });
  }
}

export const db = new AppDatabase();