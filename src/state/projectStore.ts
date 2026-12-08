import { create } from 'zustand';
import type {
  GuidanceDocument,
  OverlayField,
  OverlayKind,
  PageGeometry,
  PageRotation,
  PageTextData,
  ProjectFile,
  VisualRect,
} from '../types';

const MAX_HISTORY = 100;

export function makeId(prefix = 'fld'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}`;
}

export interface ProjectState {
  projectId: string;
  documentName: string;
  documentSha256: string;
  originalPdfBytes: Uint8Array | null;
  pageCount: number;
  geometries: PageGeometry[];
  pageTexts: Record<number, PageTextData>;
  currentPage: number; // 0-based
  zoom: number;
  viewRotations: Record<number, PageRotation>;

  overlays: OverlayField[];
  selectedFieldId: string | null;
  clipboardField: OverlayField | null;
  activeTool: 'select' | OverlayKind;

  guidanceDocs: GuidanceDocument[];

  past: OverlayField[][];
  future: OverlayField[][];

  createdAt: string;
  updatedAt: string;
  lastSavedAt: string | null;
  dirty: boolean;
  statusAnnouncement: string;

  // Document lifecycle
  loadDocument: (params: {
    name: string;
    bytes: Uint8Array;
    sha256: string;
    geometries: PageGeometry[];
  }) => void;
  setPageText: (pageIndex: number, textData: PageTextData) => void;
  setCurrentPage: (pageIndex: number) => void;
  setZoom: (zoom: number) => void;
  rotatePageView: (pageIndex: number, deltaDeg: 90 | -90) => void;
  setActiveTool: (tool: 'select' | OverlayKind) => void;
  selectField: (id: string | null) => void;
  announce: (message: string) => void;

  // Overlay CRUD with undo/redo
  addOverlay: (field: Omit<OverlayField, 'id'> & { id?: string }) => OverlayField;
  addDetectedOverlays: (fields: OverlayField[], replaceAutoDetected?: boolean) => void;
  updateOverlay: (id: string, patch: Partial<OverlayField>, recordHistory?: boolean) => void;
  moveOverlay: (id: string, rect: VisualRect, recordHistory?: boolean) => void;
  nudgeOverlay: (id: string, dx: number, dy: number) => void;
  resizeOverlayBy: (id: string, dw: number, dh: number) => void;
  deleteOverlay: (id: string) => void;
  copySelectedField: () => void;
  pasteField: () => void;
  undo: () => void;
  redo: () => void;

  // Guidance documents
  addGuidanceDoc: (doc: GuidanceDocument) => void;
  removeGuidanceDoc: (docId: string) => void;

  // Serialization
  toProjectFile: () => ProjectFile;
  applyProjectFile: (project: ProjectFile) => void;
  markSaved: () => void;
}

function cloneOverlays(list: OverlayField[]): OverlayField[] {
  return list.map((o) => ({ ...o, rect: { ...o.rect } }));
}

function pushHistory(past: OverlayField[][], current: OverlayField[]): OverlayField[][] {
  const next = [...past, cloneOverlays(current)];
  return next.length > MAX_HISTORY ? next.slice(next.length - MAX_HISTORY) : next;
}

export const useProjectStore = create<ProjectState>((set, get) => ({
  projectId: makeId('proj'),
  documentName: '',
  documentSha256: '',
  originalPdfBytes: null,
  pageCount: 0,
  geometries: [],
  pageTexts: {},
  currentPage: 0,
  zoom: 1.15,
  viewRotations: {},

  overlays: [],
  selectedFieldId: null,
  clipboardField: null,
  activeTool: 'select',

  guidanceDocs: [],

  past: [],
  future: [],

  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
  lastSavedAt: null,
  dirty: false,
  statusAnnouncement: '',

  loadDocument: ({ name, bytes, sha256, geometries }) => {
    const now = new Date().toISOString();
    set({
      projectId: makeId('proj'),
      documentName: name,
      documentSha256: sha256,
      originalPdfBytes: bytes,
      pageCount: geometries.length,
      geometries,
      pageTexts: {},
      currentPage: 0,
      viewRotations: {},
      overlays: [],
      selectedFieldId: null,
      past: [],
      future: [],
      createdAt: now,
      updatedAt: now,
      lastSavedAt: null,
      dirty: false,
      statusAnnouncement: `Loaded document ${name} with ${geometries.length} pages.`,
    });
  },

  setPageText: (pageIndex, textData) =>
    set((s) => ({
      pageTexts: { ...s.pageTexts, [pageIndex]: textData },
    })),

  setCurrentPage: (pageIndex) => {
    const count = get().pageCount;
    if (count === 0) return;
    const clamped = Math.max(0, Math.min(pageIndex, count - 1));
    set({
      currentPage: clamped,
      statusAnnouncement: `Viewing page ${clamped + 1} of ${count}`,
    });
  },

  setZoom: (zoom) => {
    const clamped = Math.max(0.5, Math.min(3.0, Number(zoom.toFixed(2))));
    set({ zoom: clamped });
  },

  rotatePageView: (pageIndex, deltaDeg) =>
    set((s) => {
      const current = s.viewRotations[pageIndex] ?? 0;
      const next = (((current + deltaDeg) % 360) + 360) % 360 as PageRotation;
      return {
        viewRotations: { ...s.viewRotations, [pageIndex]: next },
        updatedAt: new Date().toISOString(),
        dirty: true,
        statusAnnouncement: `Rotated page ${pageIndex + 1} view to ${next} degrees.`,
      };
    }),

  setActiveTool: (tool) => set({ activeTool: tool }),

  selectField: (id) => set({ selectedFieldId: id }),

  announce: (message) => set({ statusAnnouncement: message }),

  addOverlay: (field) => {
    const created: OverlayField = {
      ...field,
      id: field.id ?? makeId('fld'),
      rect: { ...field.rect },
    };
    set((s) => ({
      past: pushHistory(s.past, s.overlays),
      future: [],
      overlays: [...s.overlays, created],
      selectedFieldId: created.id,
      activeTool: 'select',
      updatedAt: new Date().toISOString(),
      dirty: true,
      statusAnnouncement: `Added ${created.kind} field "${created.label}" on page ${created.pageIndex + 1}.`,
    }));
    return created;
  },

  addDetectedOverlays: (fields, replaceAutoDetected = false) =>
    set((s) => {
      const base = replaceAutoDetected
        ? s.overlays.filter((f) => f.source === 'manual')
        : s.overlays;
      return {
        past: pushHistory(s.past, s.overlays),
        future: [],
        overlays: [...base, ...fields],
        selectedFieldId: fields[0]?.id ?? s.selectedFieldId,
        updatedAt: new Date().toISOString(),
        dirty: true,
        statusAnnouncement: `Detected ${fields.length} form fields.`,
      };
    }),

  updateOverlay: (id, patch, recordHistory = true) =>
    set((s) => {
      const next = s.overlays.map((f) =>
        f.id === id ? { ...f, ...patch, rect: patch.rect ? { ...patch.rect } : f.rect } : f
      );
      return {
        past: recordHistory ? pushHistory(s.past, s.overlays) : s.past,
        future: recordHistory ? [] : s.future,
        overlays: next,
        updatedAt: new Date().toISOString(),
        dirty: true,
      };
    }),

  moveOverlay: (id, rect, recordHistory = true) => {
    get().updateOverlay(id, { rect }, recordHistory);
  },

  nudgeOverlay: (id, dx, dy) => {
    const field = get().overlays.find((f) => f.id === id);
    if (!field || field.locked) return;
    const geom = get().geometries[field.pageIndex];
    const maxX = geom ? geom.visualWidth - field.rect.width : 10000;
    const maxY = geom ? geom.visualHeight - field.rect.height : 10000;
    const nextRect: VisualRect = {
      ...field.rect,
      x: Math.max(0, Math.min(maxX, field.rect.x + dx)),
      y: Math.max(0, Math.min(maxY, field.rect.y + dy)),
    };
    get().updateOverlay(id, { rect: nextRect }, true);
  },

  resizeOverlayBy: (id, dw, dh) => {
    const field = get().overlays.find((f) => f.id === id);
    if (!field || field.locked) return;
    const geom = get().geometries[field.pageIndex];
    const maxW = geom ? geom.visualWidth - field.rect.x : 10000;
    const maxH = geom ? geom.visualHeight - field.rect.y : 10000;
    const nextRect: VisualRect = {
      ...field.rect,
      width: Math.max(12, Math.min(maxW, field.rect.width + dw)),
      height: Math.max(12, Math.min(maxH, field.rect.height + dh)),
    };
    get().updateOverlay(id, { rect: nextRect }, true);
  },

  deleteOverlay: (id) =>
    set((s) => {
      const target = s.overlays.find((f) => f.id === id);
      if (!target) return s;
      return {
        past: pushHistory(s.past, s.overlays),
        future: [],
        overlays: s.overlays.filter((f) => f.id !== id),
        selectedFieldId: s.selectedFieldId === id ? null : s.selectedFieldId,
        updatedAt: new Date().toISOString(),
        dirty: true,
        statusAnnouncement: `Deleted field "${target.label}". Press Undo to restore.`,
      };
    }),

  copySelectedField: () => {
    const s = get();
    const selected = s.overlays.find((f) => f.id === s.selectedFieldId);
    if (!selected) return;
    set({
      clipboardField: { ...selected, rect: { ...selected.rect } },
      statusAnnouncement: `Copied field "${selected.label}".`,
    });
  },

  pasteField: () => {
    const s = get();
    if (!s.clipboardField) return;
    const copy = s.clipboardField;
    s.addOverlay({
      ...copy,
      id: makeId('fld'),
      pageIndex: s.currentPage,
      label: `${copy.label} (Copy)`,
      rect: {
        ...copy.rect,
        x: copy.rect.x + 14,
        y: copy.rect.y + 14,
      },
      source: 'manual',
    });
  },

  undo: () =>
    set((s) => {
      if (s.past.length === 0) return s;
      const previous = s.past[s.past.length - 1];
      return {
        past: s.past.slice(0, -1),
        future: [cloneOverlays(s.overlays), ...s.future].slice(0, MAX_HISTORY),
        overlays: previous,
        updatedAt: new Date().toISOString(),
        dirty: true,
        statusAnnouncement: 'Undid last change.',
      };
    }),

  redo: () =>
    set((s) => {
      if (s.future.length === 0) return s;
      const [next, ...rest] = s.future;
      return {
        past: pushHistory(s.past, s.overlays),
        future: rest,
        overlays: next,
        updatedAt: new Date().toISOString(),
        dirty: true,
        statusAnnouncement: 'Redid change.',
      };
    }),

  addGuidanceDoc: (doc) =>
    set((s) => ({
      guidanceDocs: [...s.guidanceDocs, doc],
      updatedAt: new Date().toISOString(),
      dirty: true,
      statusAnnouncement: `Loaded guidance document "${doc.name}" (${doc.pageCount} pages).`,
    })),

  removeGuidanceDoc: (docId) =>
    set((s) => ({
      guidanceDocs: s.guidanceDocs.filter((d) => d.id !== docId),
      updatedAt: new Date().toISOString(),
      dirty: true,
    })),

  toProjectFile: () => {
    const s = get();
    return {
      schemaVersion: 1,
      projectId: s.projectId,
      documentName: s.documentName,
      documentSha256: s.documentSha256,
      pageCount: s.pageCount,
      createdAt: s.createdAt,
      updatedAt: s.updatedAt,
      overlays: cloneOverlays(s.overlays),
      guidanceDocs: s.guidanceDocs,
      viewRotations: s.viewRotations,
    };
  },

  applyProjectFile: (project) =>
    set((s) => ({
      projectId: project.projectId || s.projectId,
      overlays: cloneOverlays(project.overlays ?? []),
      guidanceDocs: project.guidanceDocs ?? [],
      viewRotations: project.viewRotations ?? {},
      selectedFieldId: project.overlays?.[0]?.id ?? null,
      past: [],
      future: [],
      createdAt: project.createdAt || s.createdAt,
      updatedAt: new Date().toISOString(),
      dirty: false,
      statusAnnouncement: `Restored project with ${project.overlays?.length ?? 0} overlay fields.`,
    })),

  markSaved: () => set({ dirty: false, lastSavedAt: new Date().toISOString() }),
}));
