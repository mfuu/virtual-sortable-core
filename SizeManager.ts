import type { SizeType, VirtualOptions } from './types';

export class SizeManager<T> {
  public readonly sizes = new Map<T, number>();

  private keys: T[] = [];
  private sizeType: SizeType = 'INIT';
  private fixedSize = 0;
  private averageSize = 0;
  private totalMeasuredSize = 0;
  private offsets: number[] = [0];
  private needsOffsetRefresh = true;

  constructor(private readonly options: Pick<VirtualOptions<T>, 'size' | 'keeps'>) {}

  public get isFixedSize() {
    return this.sizeType === 'FIXED';
  }

  public get isDynamicSize() {
    return this.sizeType === 'DYNAMIC';
  }

  public get itemSizeValue() {
    if (this.isFixedSize) {
      return this.fixedSize;
    }

    return this.options.size || this.averageSize;
  }

  public get fixedSizeValue() {
    return this.fixedSize;
  }

  public get averageSizeValue() {
    return this.averageSize;
  }

  public getKeys() {
    return this.keys;
  }

  public setKeys(keys: T[]) {
    const keySet = new Set(keys);

    this.sizes.forEach((size, key) => {
      if (!keySet.has(key)) {
        this.totalMeasuredSize -= size;
        this.sizes.delete(key);
      }
    });

    this.keys = keys;
    this.needsOffsetRefresh = true;
    this.updateAverageSize();
  }

  public getSize(key: T) {
    return this.sizes.get(key) || this.itemSizeValue;
  }

  public setSize(key: T, size: number) {
    if (!size) {
      return false;
    }

    const oldSize = this.sizes.get(key) || 0;
    if (oldSize === size) {
      return false;
    }

    this.totalMeasuredSize += size - oldSize;
    this.sizes.set(key, size);

    if (this.sizeType === 'INIT') {
      this.sizeType = 'FIXED';
      this.fixedSize = size;
    } else if (this.isFixedSize && this.fixedSize !== size) {
      this.sizeType = 'DYNAMIC';
      this.fixedSize = 0;
    }

    this.updateAverageSize();
    this.needsOffsetRefresh = true;

    return true;
  }

  public refreshOffsets() {
    this.needsOffsetRefresh = true;
  }

  public offsetAt(index: number) {
    this.ensureOffsets();

    const last = this.keys.length;
    const clamped = Math.max(0, Math.min(index, last));
    return this.offsets[clamped];
  }

  public offsetBetween(start: number, end: number) {
    if (start >= end) {
      return 0;
    }

    this.ensureOffsets();

    const last = this.keys.length;
    const from = Math.max(0, Math.min(start, last));
    const to = Math.max(from, Math.min(end, last));
    return this.offsets[to] - this.offsets[from];
  }

  private ensureOffsets() {
    if (!this.needsOffsetRefresh) {
      return;
    }

    const itemSize = this.itemSizeValue;
    const offsets = new Array<number>(this.keys.length + 1);
    offsets[0] = 0;

    for (let i = 0; i < this.keys.length; i++) {
      const size = this.sizes.get(this.keys[i]);
      offsets[i + 1] = offsets[i] + (typeof size === 'number' ? size : itemSize);
    }

    this.offsets = offsets;
    this.needsOffsetRefresh = false;
  }

  private updateAverageSize() {
    if (!this.isDynamicSize) {
      return;
    }

    if (this.sizes.size === 0) {
      this.averageSize = 0;
      return;
    }

    if (!this.averageSize && this.sizes.size >= this.options.keeps) {
      this.averageSize = Math.round(this.totalMeasuredSize / this.sizes.size);
    }
  }
}
