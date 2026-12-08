import { beforeEach, describe, expect, it } from 'vitest';
import { useProjectStore } from '../src/state/projectStore';
import { createPageGeometry } from '../src/pdf/coordinates';
import { webDecryptJson, webEncryptJson } from '../src/platform/webCrypto';

describe('Project store undo/redo, copy/paste, nudge, and serialization', () => {
  beforeEach(() => {
    const geom = createPageGeometry(0, { x: 0, y: 0, width: 595, height: 842 }, undefined, 0);
    useProjectStore.getState().loadDocument({
      name: 'test.pdf',
      bytes: new Uint8Array([37, 80, 68, 70]),
      sha256: 'abc123',
      geometries: [geom],
    });
  });

  it('supports adding, nudging, resizing, copying, pasting, undo, and redo', () => {
    const store = useProjectStore.getState();
    const created = store.addOverlay({
      pageIndex: 0,
      kind: 'text',
      rect: { x: 100, y: 100, width: 200, height: 26 },
      label: 'Full Name',
      value: 'Eleanor Example',
      fontSize: 12,
      autoFit: true,
      fontFamily: 'helvetica',
      textAlign: 'left',
      color: '#000000',
      source: 'manual',
      category: 'name',
    });

    expect(useProjectStore.getState().overlays).toHaveLength(1);

    useProjectStore.getState().nudgeOverlay(created.id, 8, -4);
    expect(useProjectStore.getState().overlays[0].rect.x).toBe(108);
    expect(useProjectStore.getState().overlays[0].rect.y).toBe(96);

    useProjectStore.getState().undo();
    expect(useProjectStore.getState().overlays[0].rect.x).toBe(100);

    useProjectStore.getState().redo();
    expect(useProjectStore.getState().overlays[0].rect.x).toBe(108);

    useProjectStore.getState().copySelectedField();
    useProjectStore.getState().pasteField();
    expect(useProjectStore.getState().overlays).toHaveLength(2);
    expect(useProjectStore.getState().overlays[1].label).toContain('(Copy)');

    const projectFile = useProjectStore.getState().toProjectFile();
    expect(projectFile.overlays).toHaveLength(2);
    expect(projectFile.documentSha256).toBe('abc123');
  });

  it('encrypts and decrypts project JSON in Browser WebCrypto mode', async () => {
    const json = JSON.stringify({ documentName: 'lpa.pdf', overlays: [{ value: 'Private' }] });
    const enc = await webEncryptJson(json, 'passphrase-1234');
    expect(enc).not.toContain('Private');
    const dec = await webDecryptJson(enc, 'passphrase-1234');
    expect(dec).toBe(json);
    await expect(webDecryptJson(enc, 'wrong-passphrase')).rejects.toThrow(/Decryption failed/i);
  });
});
