/**
 * Lightweight zero-dependency DOM shim for testing React 19 interactive components
 * (useReducer, useEffect, dropdown state, keyboard/pointer events, Undo/Reset).
 */

class MiniEvent {
  constructor(type, init = {}) {
    this.type = type;
    this.bubbles = init.bubbles ?? true;
    this.cancelable = init.cancelable ?? true;
    this.defaultPrevented = false;
    this.propagationStopped = false;
    this.target = init.target ?? null;
    this.currentTarget = null;
    this.key = init.key ?? '';
    this.code = init.code ?? '';
  }

  preventDefault() {
    if (this.cancelable) this.defaultPrevented = true;
  }

  stopPropagation() {
    this.propagationStopped = true;
  }
}

class MiniNode {
  constructor(nodeType, ownerDocument) {
    this.nodeType = nodeType;
    this.ownerDocument = ownerDocument;
    this.parentNode = null;
    this.childNodes = [];
    this._listeners = new Map();
  }

  get firstChild() {
    return this.childNodes[0] ?? null;
  }

  get lastChild() {
    return this.childNodes[this.childNodes.length - 1] ?? null;
  }

  get nextSibling() {
    if (!this.parentNode) return null;
    const idx = this.parentNode.childNodes.indexOf(this);
    return idx >= 0 ? (this.parentNode.childNodes[idx + 1] ?? null) : null;
  }

  get previousSibling() {
    if (!this.parentNode) return null;
    const idx = this.parentNode.childNodes.indexOf(this);
    return idx > 0 ? (this.parentNode.childNodes[idx - 1] ?? null) : null;
  }

  contains(other) {
    let cur = other;
    while (cur) {
      if (cur === this) return true;
      cur = cur.parentNode;
    }
    return false;
  }

  appendChild(child) {
    return this.insertBefore(child, null);
  }

  insertBefore(newChild, refChild) {
    if (newChild.nodeType === 11) {
      // DocumentFragment
      const items = [...newChild.childNodes];
      for (const item of items) {
        this.insertBefore(item, refChild);
      }
      return newChild;
    }
    if (newChild.parentNode) {
      newChild.parentNode.removeChild(newChild);
    }
    newChild.parentNode = this;
    if (refChild === null || refChild === undefined) {
      this.childNodes.push(newChild);
    } else {
      const idx = this.childNodes.indexOf(refChild);
      if (idx === -1) {
        this.childNodes.push(newChild);
      } else {
        this.childNodes.splice(idx, 0, newChild);
      }
    }
    return newChild;
  }

  removeChild(child) {
    const idx = this.childNodes.indexOf(child);
    if (idx !== -1) {
      this.childNodes.splice(idx, 1);
      child.parentNode = null;
    }
    return child;
  }

  addEventListener(type, fn) {
    if (!this._listeners.has(type)) this._listeners.set(type, new Set());
    this._listeners.get(type).add(fn);
  }

  removeEventListener(type, fn) {
    this._listeners.get(type)?.delete(fn);
  }

  dispatchEvent(event) {
    if (!event.target) event.target = this;
    let cur = this;
    while (cur) {
      event.currentTarget = cur;
      const set = cur._listeners.get(event.type);
      if (set) {
        for (const fn of [...set]) {
          fn.call(cur, event);
        }
      }
      if (!event.bubbles || event.propagationStopped) break;
      cur = cur.parentNode;
    }
    return !event.defaultPrevented;
  }

  get textContent() {
    if (this.nodeType === 3) return this.nodeValue ?? '';
    return this.childNodes.map((c) => c.textContent).join('');
  }

  set textContent(val) {
    for (const c of [...this.childNodes]) {
      c.parentNode = null;
    }
    this.childNodes = [];
    if (val !== null && val !== undefined && String(val) !== '') {
      const textNode = this.ownerDocument.createTextNode(String(val));
      this.appendChild(textNode);
    }
  }
}

class MiniText extends MiniNode {
  constructor(data, ownerDocument) {
    super(3, ownerDocument);
    this.nodeValue = String(data);
    this.data = this.nodeValue;
  }
}

class MiniComment extends MiniNode {
  constructor(data, ownerDocument) {
    super(8, ownerDocument);
    this.nodeValue = String(data);
    this.data = this.nodeValue;
  }
}

class MiniElement extends MiniNode {
  constructor(tagName, ownerDocument, namespaceURI = 'http://www.w3.org/1999/xhtml') {
    super(1, ownerDocument);
    this.tagName = namespaceURI === 'http://www.w3.org/2000/svg' ? tagName : tagName.toUpperCase();
    this.localName = tagName;
    this.namespaceURI = namespaceURI;
    this.attributes = new Map();
    this.style = {};
    this._value = '';
    this._checked = false;
    this.disabled = false;
  }

  get nodeName() {
    return this.tagName;
  }

  get type() {
    return this.attributes.get('type') ?? '';
  }

  set type(v) {
    this.setAttribute('type', v);
  }

  get checked() {
    return this._checked;
  }

  set checked(v) {
    this._checked = Boolean(v);
  }

  get className() {
    return this.attributes.get('class') ?? '';
  }

  set className(v) {
    this.setAttribute('class', String(v));
  }

  get value() {
    return this._value;
  }

  set value(v) {
    this._value = v === undefined || v === null ? '' : String(v);
  }

  setAttribute(name, value) {
    const str = String(value);
    this.attributes.set(name, str);
    if (name === 'disabled') {
      this.disabled = true;
    } else if (name === 'value') {
      this._value = str;
    } else if (name === 'checked') {
      this._checked = str !== 'false';
    }
  }

  setAttributeNS(_ns, name, value) {
    this.setAttribute(name, value);
  }

  getAttribute(name) {
    if (name === 'disabled' && this.disabled) return '';
    return this.attributes.has(name) ? this.attributes.get(name) : null;
  }

  hasAttribute(name) {
    if (name === 'disabled') return this.disabled || this.attributes.has('disabled');
    return this.attributes.has(name);
  }

  removeAttribute(name) {
    this.attributes.delete(name);
    if (name === 'disabled') {
      this.disabled = false;
    } else if (name === 'checked') {
      this._checked = false;
    }
  }

  removeAttributeNS(_ns, name) {
    this.removeAttribute(name);
  }

  getContext() {
    return null;
  }

  querySelectorAll(selector) {
    const results = [];
    const visit = (node) => {
      for (const child of node.childNodes) {
        if (child.nodeType === 1) {
          if (matchesSimpleSelector(child, selector)) {
            results.push(child);
          }
          visit(child);
        }
      }
    };
    visit(this);
    return results;
  }

  querySelector(selector) {
    return this.querySelectorAll(selector)[0] ?? null;
  }

  getByTestId(testId) {
    return this.querySelector(`[data-testid="${testId}"]`);
  }

  getAllByTestId(testId) {
    return this.querySelectorAll(`[data-testid="${testId}"]`);
  }
}

function matchesSimpleSelector(el, selector) {
  const attrMatch = selector.match(/^\[([^=\]]+)="([^"]*)"\]$/);
  if (attrMatch) {
    return el.getAttribute(attrMatch[1]) === attrMatch[2];
  }
  const tagAttrMatch = selector.match(/^([a-zA-Z0-9_-]+)\[([^=\]]+)="([^"]*)"\]$/);
  if (tagAttrMatch) {
    return (
      el.localName.toLowerCase() === tagAttrMatch[1].toLowerCase() &&
      el.getAttribute(tagAttrMatch[2]) === tagAttrMatch[3]
    );
  }
  if (/^[a-zA-Z0-9_-]+$/.test(selector)) {
    return el.localName.toLowerCase() === selector.toLowerCase();
  }
  return false;
}

class MiniDocument extends MiniNode {
  constructor(windowRef) {
    super(9, null);
    this.ownerDocument = this;
    this.defaultView = windowRef;
    this.title = '';
    this.documentElement = new MiniElement('html', this);
    this.head = new MiniElement('head', this);
    this.body = new MiniElement('body', this);
    this.documentElement.appendChild(this.head);
    this.documentElement.appendChild(this.body);
    this.childNodes = [this.documentElement];
    this.documentElement.parentNode = this;
    this.activeElement = this.body;
  }

  createElement(tag) {
    return new MiniElement(tag, this);
  }

  createElementNS(ns, tag) {
    return new MiniElement(tag, this, ns);
  }

  createTextNode(text) {
    return new MiniText(text, this);
  }

  createComment(text) {
    return new MiniComment(text, this);
  }

  createDocumentFragment() {
    const frag = new MiniNode(11, this);
    return frag;
  }

  querySelector(selector) {
    return this.documentElement.querySelector(selector);
  }

  querySelectorAll(selector) {
    return this.documentElement.querySelectorAll(selector);
  }

  getByTestId(testId) {
    return this.documentElement.getByTestId(testId);
  }
}

export function createTestEnvironment() {
  const storageMap = new Map();
  const localStorage = {
    getItem(k) {
      return storageMap.has(k) ? storageMap.get(k) : null;
    },
    setItem(k, v) {
      storageMap.set(k, String(v));
    },
    removeItem(k) {
      storageMap.delete(k);
    },
    clear() {
      storageMap.clear();
    },
  };

  class MiniHTMLIFrameElement extends MiniElement {}

  const windowObj = {
    devicePixelRatio: 2,
    screen: { width: 1440, height: 900 },
    setTimeout: globalThis.setTimeout.bind(globalThis),
    clearTimeout: globalThis.clearTimeout.bind(globalThis),
    addEventListener() {},
    removeEventListener() {},
    Node: MiniNode,
    Element: MiniElement,
    HTMLElement: MiniElement,
    HTMLIFrameElement: MiniHTMLIFrameElement,
    Document: MiniDocument,
  };

  const documentObj = new MiniDocument(windowObj);
  windowObj.document = documentObj;
  windowObj.localStorage = localStorage;
  windowObj.navigator = {
    userAgent: 'Mozilla/5.0 (X11; Linux x86_64) Chrome/130.0.0.0 Safari/537.36',
    platform: 'Linux x86_64',
    hardwareConcurrency: 8,
  };

  const savedGlobals = {
    window: globalThis.window,
    document: globalThis.document,
    localStorage: globalThis.localStorage,
    Node: globalThis.Node,
    Element: globalThis.Element,
    HTMLElement: globalThis.HTMLElement,
    Event: globalThis.Event,
    PointerEvent: globalThis.PointerEvent,
    KeyboardEvent: globalThis.KeyboardEvent,
    navigator: globalThis.navigator,
    IS_REACT_ACT_ENVIRONMENT: globalThis.IS_REACT_ACT_ENVIRONMENT,
  };

  globalThis.window = windowObj;
  globalThis.document = documentObj;
  globalThis.localStorage = localStorage;
  globalThis.Node = MiniNode;
  globalThis.Element = MiniElement;
  globalThis.HTMLElement = MiniElement;
  globalThis.Event = MiniEvent;
  globalThis.PointerEvent = MiniEvent;
  globalThis.KeyboardEvent = MiniEvent;
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;

  try {
    Object.defineProperty(globalThis, 'navigator', {
      value: windowObj.navigator,
      configurable: true,
    });
  } catch {
    // Ignore if navigator is read-only
  }

  return {
    window: windowObj,
    document: documentObj,
    localStorage,
    MiniEvent,
    click(el) {
      if (!el) throw new Error('Cannot click null element');
      if (el.disabled) return;
      const isCheckbox =
        el.localName?.toLowerCase() === 'input' &&
        String(el.type || el.getAttribute('type') || '').toLowerCase() === 'checkbox';
      if (isCheckbox) {
        el._checked = !el._checked;
      }
      el.dispatchEvent(new MiniEvent('click', { bubbles: true }));
    },
    pointerDown(el) {
      const target = el ?? documentObj.body;
      target.dispatchEvent(new MiniEvent('pointerdown', { bubbles: true, target }));
    },
    keyDown(key, target = documentObj) {
      target.dispatchEvent(new MiniEvent('keydown', { bubbles: true, key, target }));
    },
    restore() {
      for (const [k, v] of Object.entries(savedGlobals)) {
        if (k === 'navigator') {
          try {
            Object.defineProperty(globalThis, 'navigator', {
              value: v,
              configurable: true,
            });
          } catch {
            // Ignore
          }
        } else if (v === undefined) {
          delete globalThis[k];
        } else {
          globalThis[k] = v;
        }
      }
    },
  };
}
