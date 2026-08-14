import type { Anchor, Direction, Range, SizeType, VirtualOptions } from './types';
import { debounce, elementIsDocumentOrWindow, SortableUtils, throttle } from './utils';

export class Virtual<T> {
  public sizes: Map<T, number> = new Map(); // store item size
  public range: Range = { start: 0, end: 0, front: 0, behind: 0 };
  public offset: number = 0;
  public buffer!: number;
  public options: VirtualOptions<T>;
  public scrollEl!: HTMLElement;
  public direction: Direction = 'STATIONARY';

  private sizeType: SizeType = 'INIT';
  private fixedSize: number = 0;
  private averageSize: number = 0;
  private totalMeasuredSize = 0;
  private anchor: Anchor<T> | null = null;
  private correcting: boolean = false;
  private onScroll!: () => void;

  constructor(options: VirtualOptions<T>) {
    this.options = options;

    const defaults = {
      size: 0,
      keeps: 0,
      buffer: 0,
      wrapper: null,
      scroller: null,
      direction: 'vertical',
      uniqueKeys: [],
      debounceTime: null,
      throttleTime: null,
    };

    for (const name in defaults) {
      !(name in this.options) && (this.options[name] = defaults[name]);
    }

    this.option('buffer', options.buffer);

    this.updateScrollElement();
    this.updateOnScrollFunction();
    this.addScrollEventListener();
    this.checkIfUpdate(0, options.keeps - 1);
  }

  public isFixed() {
    return this.sizeType === 'FIXED';
  }

  public isFront() {
    return this.direction === 'FRONT';
  }

  public isBehind() {
    return this.direction === 'BEHIND';
  }

  public isHorizontal() {
    return this.options.direction === 'horizontal';
  }

  public getSize(key: T) {
    return this.sizes.get(key) || this.getItemSize();
  }

  public getOffset() {
    const offsetKey = this.isHorizontal() ? 'scrollLeft' : 'scrollTop';
    return this.scrollEl[offsetKey];
  }

  public getScrollSize() {
    const sizeKey = this.isHorizontal() ? 'scrollWidth' : 'scrollHeight';
    return this.scrollEl[sizeKey];
  }

  public getClientSize() {
    const sizeKey = this.isHorizontal() ? 'offsetWidth' : 'offsetHeight';
    return this.scrollEl[sizeKey];
  }

  public scrollToOffset(offset: number) {
    const offsetKey = this.isHorizontal() ? 'scrollLeft' : 'scrollTop';
    this.scrollEl[offsetKey] = offset;
  }

  public scrollToIndex(index: number, align: 'top' | 'bottom' | 'auto' = 'top') {
    if (index >= this.options.uniqueKeys.length - 1) {
      this.scrollToBottom();
      return;
    }

    if (index < 0) {
      this.scrollToOffset(0);
      return;
    }

    const offset = this.getOffset();
    const clientSize = this.getClientSize();

    // calc item position
    const itemSize = this.getSize(this.options.uniqueKeys[index]);
    const itemTop = this.getOffsetByRange(0, index) + this.getScrollStartOffset();
    const itemBottom = itemTop + itemSize;
    const viewportTop = offset;
    const viewportBottom = offset + clientSize;

    if (align === 'auto') {
      if (itemTop >= viewportTop && itemBottom <= viewportBottom) {
        return;
      }

      align = itemTop < viewportTop ? 'top' : 'bottom';
    }

    if (align === 'top') {
      this.scrollToOffset(itemTop);
    } else if (align === 'bottom') {
      const targetOffset = Math.max(0, itemBottom - clientSize);
      this.scrollToOffset(targetOffset);
    }
  }

  public scrollToBottom() {
    const offset = this.getScrollSize();
    this.scrollToOffset(offset);

    // if the bottom is not reached, execute the scroll method again
    setTimeout(() => {
      if (!this.isReachedBottom()) {
        this.scrollToBottom();
      }
    }, 5);
  }

  public isReachedBottom() {
    return this.getOffset() + this.getClientSize() + 1 >= this.getScrollSize();
  }

  public option<K extends keyof VirtualOptions<T>>(key: K, value: VirtualOptions<T>[K]) {
    const oldValue = this.options[key];

    this.options[key] = value;

    if (key === 'buffer') {
      if (value === undefined || value === null) {
        this.buffer = Math.round(this.options.keeps / 3);
      } else {
        this.buffer = value as number;
      }
    }

    if (key === 'uniqueKeys') {
      const keysSet = new Set(value as T[]);
      this.sizes.forEach((v, k) => {
        if (!keysSet.has(k)) {
          this.totalMeasuredSize -= v;
          this.sizes.delete(k);
        }
      });
      this.updateAverageSize();
    }

    if (key === 'scroller') {
      oldValue && SortableUtils.off(oldValue as HTMLElement, 'scroll', this.onScroll);
      this.updateScrollElement();
      this.addScrollEventListener();
    }
  }

  public updateRange(range?: Range) {
    if (range) {
      this.handleUpdate(range.start);
      return;
    }

    let start = this.range.start;
    start = Math.max(start, 0);

    this.handleUpdate(start);
  }

  public updateItemSize(key: T, size: number) {
    if (!size) {
      return;
    }

    const oldSize = this.sizes.get(key);
    if (oldSize === size) {
      return;
    }

    if (oldSize === undefined) {
      this.totalMeasuredSize += size;
    } else {
      this.totalMeasuredSize += size - oldSize;
    }

    this.sizes.set(key, size);

    if (this.sizeType === 'INIT') {
      this.sizeType = 'FIXED';
      this.fixedSize = size;
    } else if (this.isFixed() && this.fixedSize !== size) {
      this.sizeType = 'DYNAMIC';
      this.fixedSize = 0;
    }

    this.updateAverageSize();
    this.scheduleCorrectOffset();
  }

  public updateAverageSize() {
    if (this.sizeType !== 'DYNAMIC') return;

    if (this.sizes.size === 0) {
      this.averageSize = 0;
      return;
    }

    // calculate the average size only once
    if (!this.averageSize && this.sizes.size >= this.options.keeps) {
      this.averageSize = Math.round(this.totalMeasuredSize / this.sizes.size);
    }
  }

  public addScrollEventListener() {
    if (this.options.scroller) {
      SortableUtils.on(this.options.scroller as HTMLElement, 'scroll', this.onScroll);
    }
  }

  public removeScrollEventListener() {
    if (this.options.scroller) {
      SortableUtils.off(this.options.scroller as HTMLElement, 'scroll', this.onScroll);
    }
  }

  private updateScrollElement() {
    const scroller = this.options.scroller;
    if (elementIsDocumentOrWindow(scroller)) {
      const scrollEl = document.scrollingElement || document.documentElement || document.body;
      this.scrollEl = scrollEl as HTMLElement;
    } else {
      this.scrollEl = scroller as HTMLElement;
    }
  }

  private updateOnScrollFunction() {
    const { debounceTime, throttleTime } = this.options;
    if (debounceTime) {
      this.onScroll = debounce(() => this.handleScroll(), debounceTime);
    } else if (throttleTime) {
      this.onScroll = throttle(() => this.handleScroll(), throttleTime);
    } else {
      this.onScroll = () => this.handleScroll();
    }
  }

  private handleScroll() {
    const offset = this.getOffset();
    const clientSize = this.getClientSize();
    const scrollSize = this.getScrollSize();

    if (offset === this.offset) {
      this.direction = 'STATIONARY';
    } else {
      this.direction = offset < this.offset ? 'FRONT' : 'BEHIND';
    }

    this.offset = offset;

    const top = this.isFront() && offset <= 0;
    const bottom = this.isBehind() && clientSize + offset + 1 >= scrollSize;

    this.options.onScroll({ top, bottom, offset, direction: this.direction });

    if (this.isFront()) {
      this.handleScrollFront();
    } else if (this.isBehind()) {
      this.handleScrollBehind();
    }
  }

  private handleScrollFront() {
    const scrolls = this.getScrollItems();
    if (scrolls >= this.range.start) {
      return;
    }

    const start = Math.max(scrolls - this.buffer, 0);
    this.checkIfUpdate(start, this.getEndByStart(start));
  }

  private handleScrollBehind() {
    const scrolls = this.getScrollItems();
    if (scrolls < this.range.start + this.buffer) {
      return;
    }

    this.checkIfUpdate(scrolls, this.getEndByStart(scrolls));
  }

  private getScrollItems() {
    const offset = this.offset - this.getScrollStartOffset();

    if (offset <= 0) {
      return 0;
    }

    if (this.isFixed()) {
      return Math.floor(offset / this.fixedSize);
    }

    let low = 0;
    let high = this.options.uniqueKeys.length;
    let middle = 0;
    let middleOffset = 0;

    while (low <= high) {
      middle = low + Math.floor((high - low) / 2);
      middleOffset = this.getOffsetByRange(0, middle);

      if (middleOffset === offset) {
        return middle;
      } else if (middleOffset < offset) {
        low = middle + 1;
      } else if (middleOffset > offset) {
        high = middle - 1;
      }
    }

    return low > 0 ? --low : 0;
  }

  private checkIfUpdate(start: number, end: number) {
    const keeps = this.options.keeps;
    const total = this.options.uniqueKeys.length;

    if (total <= keeps) {
      start = 0;
    } else if (end - start < keeps - 1) {
      start = end - keeps + 1;
    }

    if (this.range.start !== start) {
      this.handleUpdate(start);
    }
  }

  private handleUpdate(start: number) {
    const rangeChanged = this.range.start !== start;

    if (start < this.range.start) {
      this.recordAnchor(this.range.start, start);
    }

    this.range.start = start;
    this.range.end = this.getEndByStart(start);
    this.range.front = this.getFrontOffset();
    this.range.behind = this.getBehindOffset();

    this.options.onUpdate({ ...this.range }, rangeChanged);
  }

  private scheduleCorrectOffset() {
    if (this.correcting) return;

    this.correcting = true;
    Promise.resolve().then(() => {
      this.correctAnchorOffset();
      this.correcting = false;
    });
  }

  private recordAnchor(oldStart: number, newStart: number) {
    const { uniqueKeys } = this.options;
    const anchorKey = uniqueKeys[oldStart];

    if (anchorKey !== undefined) {
      const oldSizes = new Map<T, number>();
      for (let i = newStart; i < oldStart; i++) {
        const key = uniqueKeys[i];
        oldSizes.set(key, this.getSize(key));
      }

      this.anchor = { key: anchorKey, newStart, oldStart, oldSizes };
    }
  }

  private correctAnchorOffset() {
    if (!this.anchor) {
      return;
    }

    const { newStart, oldStart, oldSizes } = this.anchor;
    const { uniqueKeys } = this.options;

    let diff = 0;
    let allMeasured = true;

    for (let i = newStart; i < oldStart; i++) {
      const key = uniqueKeys[i];
      const oldSize = oldSizes.get(key) || this.getItemSize();
      const newSize = this.getSize(key);

      diff += newSize - oldSize;

      if (!this.sizes.has(key)) {
        allMeasured = false;
      }
    }

    if (diff !== 0) {
      const scrollOffset = this.getOffset();
      this.scrollToOffset(scrollOffset + diff);

      for (let i = newStart; i < oldStart; i++) {
        const key = uniqueKeys[i];
        oldSizes.set(key, this.getSize(key));
      }
    }

    if (allMeasured) {
      this.anchor = null;
    }
  }

  private getFrontOffset() {
    if (this.isFixed()) {
      return this.fixedSize * this.range.start;
    } else {
      return this.getOffsetByRange(0, this.range.start);
    }
  }

  private getBehindOffset() {
    const end = this.range.end;
    const last = this.getLastIndex();

    if (this.isFixed()) {
      return (last - end) * this.fixedSize;
    }

    return (last - end) * this.getItemSize();
  }

  private getOffsetByRange(start: number, end: number) {
    if (start >= end) {
      return 0;
    }

    const itemSize = this.getItemSize();

    let offset = 0;
    for (let i = start; i < end; i++) {
      const size = this.sizes.get(this.options.uniqueKeys[i]);
      offset = offset + (typeof size === 'number' ? size : itemSize);
    }

    return offset;
  }

  private getEndByStart(start: number) {
    return Math.min(start + this.options.keeps - 1, this.getLastIndex());
  }

  private getLastIndex() {
    const { uniqueKeys, keeps } = this.options;
    return uniqueKeys.length > 0 ? uniqueKeys.length - 1 : keeps - 1;
  }

  private getItemSize() {
    if (this.isFixed()) {
      return this.fixedSize;
    }

    return this.options.size || this.averageSize;
  }

  private getScrollStartOffset() {
    const { wrapper, scroller } = this.options;

    if (scroller === wrapper) {
      return 0;
    }

    let offset = 0;
    if (scroller && wrapper) {
      const scrollOffset = this.getOffset();
      const offsetKey = this.isHorizontal() ? 'left' : 'top';

      let distance = 0;
      if (elementIsDocumentOrWindow(scroller)) {
        const rect = SortableUtils.getRect(wrapper);
        distance = rect[offsetKey];
      } else {
        const wrapperRect = SortableUtils.getRect(wrapper);
        const scrollerRect = SortableUtils.getRect(scroller as HTMLElement);
        distance = wrapperRect[offsetKey] - scrollerRect[offsetKey];
      }

      offset = scrollOffset + distance;
    }

    return offset;
  }
}
