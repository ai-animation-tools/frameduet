import type { ProjectDocument } from "./document.js";
import type { Viewport } from "./geometry.js";

export interface FrameSelection {
  readonly compositionId: string;
  readonly frameId: string;
}

/** Преобразует неизменяемый снимок. При отсутствии правки возвращает тот же объект. */
export type DocumentChange = (current: ProjectDocument) => ProjectDocument;

/** История неизменяемых снимков документа или разметки оригинала. */
export class SnapshotHistory<T> {
  private readonly past: T[] = [];
  private readonly future: T[] = [];

  constructor(private current: T) {}

  get snapshot(): T {
    return this.current;
  }

  get canUndo(): boolean {
    return this.past.length > 0;
  }

  get canRedo(): boolean {
    return this.future.length > 0;
  }

  undo(): boolean {
    const previous = this.past.pop();
    if (previous === undefined) return false;
    this.future.push(this.current);
    this.current = previous;
    return true;
  }

  redo(): boolean {
    const next = this.future.pop();
    if (next === undefined) return false;
    this.past.push(this.current);
    this.current = next;
    return true;
  }

  commit(snapshot: T): boolean {
    if (snapshot === this.current) return false;
    this.past.push(this.current);
    this.current = snapshot;
    this.future.length = 0;
    return true;
  }
}

/** История проекта и временное состояние общего редактора. */
export class DocumentEditor extends SnapshotHistory<ProjectDocument> {
  private saved: ProjectDocument;
  private preview: ProjectDocument | null = null;

  selection: FrameSelection | null = null;
  viewport: Viewport = { origin: { x: 0, y: 0 }, scale: 1 };

  constructor(document: ProjectDocument) {
    super(document);
    this.saved = document;
  }

  /** Снимок для отображения с учётом незавершённого жеста. */
  get document(): ProjectDocument {
    return this.preview ?? this.snapshot;
  }

  /** Последняя завершённая редакция, пригодная для записи. */
  get committedDocument(): ProjectDocument {
    return this.snapshot;
  }

  get dirty(): boolean {
    return this.snapshot !== this.saved;
  }

  /** Отмечает сохранённый снимок после подтверждения записи оболочкой. */
  markSaved(document: ProjectDocument = this.snapshot): void {
    this.saved = document;
  }

  apply(change: DocumentChange): boolean {
    const next = change(this.snapshot);
    this.cancelGesture();
    return this.commit(next);
  }

  /** Каждый кадр жеста вычисляется от последней завершённой редакции. */
  previewGesture(change: DocumentChange): void {
    this.preview = change(this.snapshot);
  }

  commitGesture(): boolean {
    const next = this.preview;
    this.cancelGesture();
    return next !== null && this.commit(next);
  }

  cancelGesture(): void {
    this.preview = null;
  }

  override undo(): boolean {
    this.cancelGesture();
    return super.undo();
  }

  override redo(): boolean {
    this.cancelGesture();
    return super.redo();
  }
}
