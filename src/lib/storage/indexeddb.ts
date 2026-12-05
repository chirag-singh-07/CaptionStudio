import type { CaptionItem, ProjectStyleSettings } from "@/types/caption";
import type { AspectRatio, TranscriptionLanguage } from "@/types/project";

export interface EditorRecoverySnapshot {
  projectId: string;
  name: string;
  aspectRatio: AspectRatio;
  language: TranscriptionLanguage;
  styleSettings: ProjectStyleSettings;
  captions: CaptionItem[];
  timelineZoom: number;
  savedAt: string;
}

const DB_NAME = "caption-studio-recovery";
const STORE_NAME = "snapshots";
const DB_VERSION = 1;

function openRecoveryDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB unavailable"));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: "projectId" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function saveRecoverySnapshot(snapshot: EditorRecoverySnapshot): Promise<void> {
  try {
    const db = await openRecoveryDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).put(snapshot);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // IndexedDB unavailable in SSR or restricted mode
  }
}

export async function getRecoverySnapshot(
  projectId: string
): Promise<EditorRecoverySnapshot | null> {
  try {
    const db = await openRecoveryDb();
    const result = await new Promise<EditorRecoverySnapshot | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const req = tx.objectStore(STORE_NAME).get(projectId);
      req.onsuccess = () => resolve((req.result as EditorRecoverySnapshot | undefined) ?? null);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return result;
  } catch {
    return null;
  }
}

export async function clearRecoverySnapshot(projectId: string): Promise<void> {
  try {
    const db = await openRecoveryDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).delete(projectId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // ignore
  }
}
