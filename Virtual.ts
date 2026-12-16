import { ScrollAnchor } from './ScrollAnchor';
import { SizeManager } from './SizeManager';
import type { Cancelable, Direction, Range, VirtualOptions } from './types';
import { debounce, elementIsDocumentOrWindow, nextTick, SortableUtils, throttle } from './utils';

export class Virtual<T> {
  public readonly sizeManager: SizeManager<T>;

  public range: Range = { start: 0, end: 0, front: 0, behind: 0 };
  public offset: number = 0;
  public buffer!: number;
  public options: VirtualOptions<T>;
  public scrollEl!: HTMLElement;
  public direction: Direction = 'STATIONARY';

  private readonly anchor = new ScrollAnchor<T>();
  private anchorScheduled = false;
  private destroyed = false;
  private onScroll?: Cancelable;

  constructor(options: VirtualOptions<T>) {
    this.options = options;

    const buffer = options.buffer;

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

    this.sizeManager = new SizeManager(this.options);
    this.sizeManager.setKeys(this.options.uniqueKeys);

    this.option('buffer', buffer);
    this.updateScrollElement();
    this.updateOnScrollFunction();
    this.addScrollEventListener();
    this.handleUpdate(0);
  }

  public get sizes() {
    return this.sizeManager.sizes;
  }

  public isFixed() {
    return this.sizeManager.isFixedSize;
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
    return this.sizeManager.getSize(key);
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
    const keys = this.sizeManager.getKeys();

    if (index >= keys.length - 1) {
      this.scrollToBottom();
      return;
    }

    if (index < 0) {
      this.scrollToOffset(0);
      return;
    }

    const offset = this.getOffset();
    const clientSize = this.getClientSize();

    const itemSize = this.sizeManager.getSize(keys[index]);
    const itemTop = this.sizeManager.offsetAt(index) + this.getScrollStartOffset();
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
      this.scrollToOffset(Math.max(0, itemBottom - clientSize));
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
      this.buffer =
        value === undefined || value === null
          ? Math.round(this.options.keeps / 3)
          : (value as number);
    } else if (key === 'uniqueKeys') {
      this.sizeManager.setKeys(value as T[]);
      this.anchor.clear();
    } else if (key === 'size') {
      this.sizeManager.refreshOffsets();
    } else if (key === 'scroller' || key === 'debounceTime' || key === 'throttleTime') {
      const prevScroller = key === 'scroller' ? oldValue : this.options.scroller;

      if (prevScroller && this.onScroll) {
        SortableUtils.off(prevScroller as HTMLElement, 'scroll', this.onScroll);
      }

      if (key === 'scroller') {
        this.updateScrollElement();
      }

      this.updateOnScrollFunction();
      this.addScrollEventListener();
    }

    if (key === 'keeps' || key === 'size' || key === 'uniqueKeys') {
      const start = Math.min(this.range.start, Math.max(0, this.getLastIndex()));
      this.handleUpdate(start);
    }
  }

  public destroy() {
    this.destroyed = true;
    this.anchor.clear();

    this.removeScrollEventListener();
  }

  public updateRange(range?: Range) {
    this.handleUpdate(range ? range.start : Math.max(this.range.start, 0));
  }

  public updateItemSize(key: T, size: number) {
    if (this.sizeManager.setSize(key, size)) {
      this.scheduleAnchorCompensation();
    }
  }

  public addScrollEventListener() {
    if (this.options.scroller && this.onScroll) {
      SortableUtils.on(this.options.scroller as HTMLElement, 'scroll', this.onScroll);
    }
  }

  public removeScrollEventListener() {
    this.onScroll?.cancel?.();

    if (this.options.scroller && this.onScroll) {
      SortableUtils.off(this.options.scroller as HTMLElement, 'scroll', this.onScroll);
    }
  }

  private updateScrollElement() {
    const scroller = this.options.scroller;
    if (elementIsDocumentOrWindow(scroller)) {
      this.scrollEl = (document.scrollingElement ||
        document.documentElement ||
        document.body) as HTMLElement;
    } else {
      this.scrollEl = scroller as HTMLElement;
    }
  }

  private updateOnScrollFunction() {
    this.onScroll?.cancel?.();

    const { debounceTime, throttleTime } = this.options;
    if (debounceTime) {
      this.onScroll = debounce(() => this.handleScroll(), debounceTime);
    } else if (throttleTime) {
      this.onScroll = throttle(() => this.handleScroll(), throttleTime);
    } else {
      const direct = (() => this.handleScroll()) as Cancelable;
      direct.cancel = () => {};
      this.onScroll = direct;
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

    this.options.onScroll({
      top: this.isFront() && offset <= 0,
      bottom: this.isBehind() && clientSize + offset + 1 >= scrollSize,
      offset,
      direction: this.direction,
    });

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

    this.checkIfUpdate(Math.max(scrolls - this.buffer, 0));
  }

  private handleScrollBehind() {
    const scrolls = this.getScrollItems();
    if (scrolls < this.range.start + this.buffer) {
      return;
    }

    this.checkIfUpdate(scrolls);
  }

  private getScrollItems() {
    const offset = this.offset - this.getScrollStartOffset();
    const last = Math.max(0, this.sizeManager.getKeys().length - 1);

    if (offset <= 0) {
      return 0;
    }

    if (this.isFixed()) {
      return Math.min(Math.floor(offset / this.sizeManager.fixedSizeValue), last);
    }

    let low = 0;
    let high = last;

    while (low <= high) {
      const middle = low + Math.floor((high - low) / 2);
      const middleOffset = this.sizeManager.offsetAt(middle);

      if (middleOffset === offset) {
        return middle;
      }

      if (middleOffset < offset) {
        low = middle + 1;
      } else {
        high = middle - 1;
      }
    }

    return Math.max(0, Math.min(low > 0 ? --low : 0, last));
  }

  private checkIfUpdate(start: number) {
    const keeps = this.options.keeps;
    const total = this.sizeManager.getKeys().length;

    if (total <= keeps) {
      start = 0;
    } else {
      const end = this.getEndByStart(start);
      if (end - start < keeps - 1) {
        start = end - keeps + 1;
      }
    }

    if (this.range.start !== start) {
      this.handleUpdate(start);
    }
  }

  private handleUpdate(start: number) {
    const rangeChanged = this.range.start !== start;

    if (start < this.range.start) {
      this.anchor.capture(this.range.start, start, this.sizeManager);
    }

    this.range.start = start;
    this.range.end = this.getEndByStart(start);
    this.range.front = this.sizeManager.offsetAt(start);
    this.range.behind = this.getBehindOffset();

    this.options.onUpdate({ ...this.range }, rangeChanged);
  }

  private scheduleAnchorCompensation() {
    if (this.anchorScheduled || this.destroyed) {
      return;
    }

    this.anchorScheduled = true;
    nextTick(() => {
      this.anchorScheduled = false;

      if (this.destroyed) {
        return;
      }

      const offset = this.anchor.compensate(this.getOffset(), this.sizeManager);
      if (offset !== null) {
        this.scrollToOffset(offset);
      }
    });
  }

  private getBehindOffset() {
    const start = this.range.end + 1;
    const last = this.getLastIndex();

    if (start > last) {
      return 0;
    }

    return this.sizeManager.offsetBetween(start, last + 1);
  }

  private getEndByStart(start: number) {
    return Math.min(start + this.options.keeps - 1, this.getLastIndex());
  }

  private getLastIndex() {
    const sizeKeys = this.sizeManager.getKeys();
    return sizeKeys.length > 0 ? sizeKeys.length - 1 : this.options.keeps - 1;
  }

  private getScrollStartOffset() {
    const { wrapper, scroller } = this.options;

    if (!scroller || !wrapper || scroller === wrapper) {
      return 0;
    }

    const scrollOffset = this.getOffset();
    const offsetKey = this.isHorizontal() ? 'left' : 'top';

    if (elementIsDocumentOrWindow(scroller)) {
      return scrollOffset + SortableUtils.getRect(wrapper)[offsetKey];
    }

    return (
      scrollOffset +
      SortableUtils.getRect(wrapper)[offsetKey] -
      SortableUtils.getRect(scroller as HTMLElement)[offsetKey]
    );
  }
}
