import type { ProjectDocument } from "./document.js";
import type { Viewport } from "./geometry.js";

export interface FrameSelection {
  readonly compositionId: string;
  readonly frameId: string;
}

/** Преобразует неизменяемый снимок. При отсутствии правки возвращает тот же объект. */
export type DocumentChange = (current: ProjectDocument) => ProjectDocument;

/** История проекта и временное состояние общего редактора. */
export class DocumentEditor {
  private current: ProjectDocument;
  private saved: ProjectDocument;
  private preview: ProjectDocument | null = null;
  private readonly past: ProjectDocument[] = [];
  private readonly future: ProjectDocument[] = [];

  selection: FrameSelection | null = null;
  viewport: Viewport = { origin: { x: 0, y: 0 }, scale: 1 };

  constructor(document: ProjectDocument) {
    this.current = document;
    this.saved = document;
  }

  /** Снимок для отображения с учётом незавершённого жеста. */
  get document(): ProjectDocument {
    return this.preview ?? this.current;
  }

  /** Последняя завершённая редакция, пригодная для записи. */
  get committedDocument(): ProjectDocument {
    return this.current;
  }

  get canUndo(): boolean {
    return this.past.length > 0;
  }

  get canRedo(): boolean {
    return this.future.length > 0;
  }

  get dirty(): boolean {
    return this.current !== this.saved;
  }

  /** Отмечает сохранённый снимок после подтверждения записи оболочкой. */
  markSaved(document: ProjectDocument = this.current): void {
    this.saved = document;
  }

  apply(change: DocumentChange): boolean {
    return this.commit(change(this.current));
  }

  /** Каждый кадр жеста вычисляется от последней завершённой редакции. */
  previewGesture(change: DocumentChange): void {
    this.preview = change(this.current);
  }

  commitGesture(): boolean {
    return this.preview !== null && this.commit(this.preview);
  }

  cancelGesture(): void {
    this.preview = null;
  }

  undo(): boolean {
    this.cancelGesture();
    const previous = this.past.pop();
    if (previous === undefined) return false;
    this.future.push(this.current);
    this.current = previous;
    return true;
  }

  redo(): boolean {
    this.cancelGesture();
    const next = this.future.pop();
    if (next === undefined) return false;
    this.past.push(this.current);
    this.current = next;
    return true;
  }

  private commit(document: ProjectDocument): boolean {
    this.cancelGesture();
    if (document === this.current) return false;
    this.past.push(this.current);
    this.current = document;
    this.future.length = 0;
    return true;
  }
}
