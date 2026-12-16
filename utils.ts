import Sortable from 'sortable-dnd';
import type { Cancelable, Func, KeyPath, KeySegment } from './types';

export function nextTick(task: () => void) {
  if (typeof queueMicrotask === 'function') {
    queueMicrotask(task);
  } else if (typeof Promise !== 'undefined') {
    Promise.resolve().then(task);
  } else if (typeof MutationObserver !== 'undefined' && typeof document !== 'undefined') {
    const node = document.createTextNode('');
    const observer = new MutationObserver(() => {
      observer.disconnect();
      task();
    });
    observer.observe(node, { characterData: true });
    node.data = String(Math.random());
  } else {
    setTimeout(task, 0);
  }
}

export function throttle(fn: Func, wait: number): Cancelable {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let pendingArgs: any[] | null = null;
  let pendingThis: unknown = null;

  const flush = () => {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }

    if (pendingArgs) {
      const args = pendingArgs;
      const context = pendingThis;
      pendingArgs = null;
      fn.apply(context, args);
    }
  };

  const result = function (this: unknown, ...args: any[]) {
    if (timer === null) {
      fn.apply(this, args);
      timer = setTimeout(flush, Math.max(0, wait));
    } else {
      pendingArgs = args;
      pendingThis = this;
    }
  } as Cancelable;

  result.cancel = () => {
    if (timer !== null) {
      clearTimeout(timer);
    }
    timer = null;
    pendingArgs = null;
  };

  return result;
}

export function debounce(fn: Func, wait: number): Cancelable {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let pendingArgs: any[] | null = null;
  let pendingThis: unknown = null;

  const flush = () => {
    timer = null;

    if (pendingArgs) {
      const args = pendingArgs;
      const context = pendingThis;
      pendingArgs = null;
      fn.apply(context, args);
    }
  };

  const result = function (this: unknown, ...args: any[]) {
    pendingArgs = args;
    pendingThis = this;

    if (timer !== null) {
      clearTimeout(timer);
    }

    if (wait <= 0) {
      flush();
    } else {
      timer = setTimeout(flush, wait);
    }
  } as Cancelable;

  result.cancel = () => {
    if (timer !== null) {
      clearTimeout(timer);
    }
    timer = null;
    pendingArgs = null;
  };

  return result;
}

export function getDataKey<T>(item: T, dataKey: KeyPath<T> | readonly KeySegment[]) {
  if (typeof dataKey === 'string') {
    return dataKey
      .replace(/\[/g, '.')
      .replace(/\]/g, '.')
      .split('.')
      .reduce((o: any, k: string) => (o || {})[k], item);
  }

  return dataKey.reduce((o: any, k: KeySegment) => (o || {})[k], item);
}

export function isDocumentOrWindow(element: HTMLElement | Document | Window) {
  return (element instanceof Document && element.nodeType === 9) || element instanceof Window;
}

export const SortableUtils = Sortable.utils;
