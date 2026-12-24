/*
 * "Save the recording on this computer" (off by default): the camera and
 * microphone recorded during a voice interview, kept in this app's own
 * storage on this computer (IndexedDB) for playing the interview back with
 * its timeline. It is never uploaded; deleting the interview's recording
 * here removes it.
 */

const DB = 'offerpath-interview-recordings';
const STORE = 'recordings';

export interface SavedRecording {
  interviewId: string;
  video: Blob;
  mimeType: string;
  /** The session clock's time when the recording started, to line answers up with it. */
  startedAtMs: number;
  savedAt: string;
}

function open(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore(STORE, { keyPath: 'interviewId' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => resolve(null);
  });
}

async function run<T>(
  mode: IDBTransactionMode,
  work: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T | null> {
  const db = await open();
  if (!db) return null;
  return new Promise((resolve) => {
    const tx = db.transaction(STORE, mode);
    const req = work(tx.objectStore(STORE));
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => resolve(null);
    tx.oncomplete = () => db.close();
  });
}

export const recordingStore = {
  available: () => typeof indexedDB !== 'undefined',
  save: (rec: SavedRecording) => run('readwrite', (s) => s.put(rec)).then(() => undefined),
  get: (interviewId: string) =>
    run<SavedRecording | undefined>('readonly', (s) => s.get(interviewId)).then((r) => r ?? null),
  remove: (interviewId: string) =>
    run('readwrite', (s) => s.delete(interviewId)).then(() => undefined),
};

/**
 * Records the camera and microphone into memory while the interview runs;
 * `finish` hands back one video. Bitrate kept low: about 4 MB a minute.
 */
export class InterviewRecorder {
  private recorder: MediaRecorder | null = null;
  private chunks: Blob[] = [];
  startedAtMs = 0;

  start(stream: MediaStream, nowMs: number): boolean {
    if (typeof MediaRecorder === 'undefined') return false;
    const type = ['video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4'].find(
      (m) =>
        typeof MediaRecorder.isTypeSupported !== 'function' || MediaRecorder.isTypeSupported(m),
    );
    try {
      this.recorder = new MediaRecorder(stream, {
        ...(type ? { mimeType: type } : {}),
        videoBitsPerSecond: 500_000,
        audioBitsPerSecond: 48_000,
      });
    } catch {
      return false;
    }
    this.chunks = [];
    this.recorder.ondataavailable = (e) => {
      if (e.data.size > 0) this.chunks.push(e.data);
    };
    this.recorder.start(5_000);
    this.startedAtMs = nowMs;
    return true;
  }

  finish(): Promise<{ video: Blob; mimeType: string } | null> {
    const rec = this.recorder;
    this.recorder = null;
    if (!rec || rec.state === 'inactive') return Promise.resolve(null);
    return new Promise((resolve) => {
      rec.onstop = () => {
        const mimeType = rec.mimeType || 'video/webm';
        const video = new Blob(this.chunks, { type: mimeType });
        this.chunks = [];
        resolve(video.size > 0 ? { video, mimeType } : null);
      };
      rec.stop();
    });
  }

  discard(): void {
    const rec = this.recorder;
    this.recorder = null;
    if (rec && rec.state !== 'inactive') {
      rec.onstop = null;
      rec.stop();
    }
    this.chunks = [];
  }
}
