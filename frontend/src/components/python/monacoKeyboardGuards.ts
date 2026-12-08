type KeyboardMeta = {
  key: string;
  isComposing?: boolean;
  keyCode?: number;
};

const MONACO_BLOCK_KEYS = new Set(["Enter", "Delete"]);

function isImeComposing(meta: KeyboardMeta): boolean {
  return meta.isComposing === true || meta.keyCode === 229;
}

export function shouldStopMonacoEditorKeyPropagation(meta: KeyboardMeta): boolean {
  if (!MONACO_BLOCK_KEYS.has(meta.key)) return false;
  if (isImeComposing(meta)) return false;
  return true;
}
