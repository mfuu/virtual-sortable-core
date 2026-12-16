import type { SizeManager } from './SizeManager';

/**
 * Keeps the previously visible item stable while newly rendered items above it
 * are being measured. The anchor owns all of its state so callers only need to
 * capture, compensate or clear it.
 */
export class ScrollAnchor<T> {
  private newStart = 0;
  private oldStart = 0;
  private oldSizes = new Map<T, number>();

  public get active() {
    return this.oldSizes.size > 0;
  }

  public capture(oldStart: number, newStart: number, sizeManager: SizeManager<T>) {
    const keys = sizeManager.getKeys();

    if (keys[oldStart] === undefined) {
      this.clear();
      return;
    }

    const oldSizes = new Map<T, number>();
    for (let i = newStart; i < oldStart; i++) {
      const key = keys[i];
      oldSizes.set(key, sizeManager.getSize(key));
    }

    this.oldStart = oldStart;
    this.newStart = newStart;
    this.oldSizes = oldSizes;
  }

  public compensate(currentOffset: number, sizeManager: SizeManager<T>) {
    if (!this.active) {
      return null;
    }

    const { newStart, oldStart, oldSizes } = this;
    const keys = sizeManager.getKeys();
    const itemSize = sizeManager.itemSizeValue;

    let diff = 0;
    let allMeasured = true;

    for (let i = newStart; i < oldStart; i++) {
      const key = keys[i];
      diff += sizeManager.getSize(key) - (oldSizes.get(key) ?? itemSize);

      if (!sizeManager.sizes.has(key)) {
        allMeasured = false;
      }
    }

    if (diff !== 0) {
      for (let i = newStart; i < oldStart; i++) {
        const key = keys[i];
        oldSizes.set(key, sizeManager.getSize(key));
      }
    }

    if (allMeasured) {
      this.clear();
    }

    return diff === 0 ? null : currentOffset + diff;
  }

  public clear() {
    this.oldSizes.clear();
    this.oldStart = 0;
    this.newStart = 0;
  }
}
