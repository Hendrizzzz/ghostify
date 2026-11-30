// A small fake DOM, built from the real dist/popup.html, for the popup VM
// tests. It supports only what popup.js uses: attributes, classes, dataset,
// text, simple selectors, events with bubbling, and focus.
const ENTITIES = {
    "&amp;": "&",
    "&lt;": "<",
    "&gt;": ">",
    "&quot;": '"',
    "&#39;": "'",
    "&nbsp;": " ",
};
const VOID_TAGS = new Set(["meta", "link", "img", "input", "br", "hr"]);

function decode(text) {
    return text.replace(/&(?:amp|lt|gt|quot|#39|nbsp);/g, (m) => ENTITIES[m]);
}

function toDataName(camel) {
    return "data-" + camel.replace(/[A-Z]/g, (c) => "-" + c.toLowerCase());
}

function fromDataName(attr) {
    return attr.slice(5).replace(/-([a-z])/g, (_, c) => c.toUpperCase());
}

class FakeEvent {
    constructor(type, init = {}) {
        this.type = type;
        this.bubbles = init.bubbles !== false;
        this.defaultPrevented = false;
        this.target = null;
        Object.assign(this, init);
    }
    preventDefault() {
        this.defaultPrevented = true;
    }
    stopPropagation() {
        this.stopped = true;
    }
}

class FakeNode {
    constructor() {
        this.parentNode = null;
        this.childNodes = [];
        this.listeners = {};
    }
    addEventListener(type, fn) {
        (this.listeners[type] = this.listeners[type] || []).push(fn);
    }
    removeEventListener(type, fn) {
        this.listeners[type] = (this.listeners[type] || []).filter(
            (f) => f !== fn,
        );
    }
    dispatchEvent(event) {
        if (!(event instanceof FakeEvent))
            event = new FakeEvent(event.type, event);
        event.target = event.target || this;
        let node = this;
        while (node) {
            event.currentTarget = node;
            for (const fn of (node.listeners[event.type] || []).slice()) {
                fn.call(node, event);
            }
            if (!event.bubbles || event.stopped) break;
            node = node.parentNode;
        }
        return !event.defaultPrevented;
    }
    get firstChild() {
        return this.childNodes[0] || null;
    }
    get lastChild() {
        return this.childNodes[this.childNodes.length - 1] || null;
    }
    appendChild(child) {
        if (child.parentNode) child.parentNode.removeChild(child);
        child.parentNode = this;
        this.childNodes.push(child);
        return child;
    }
    insertBefore(child, ref) {
        if (child.parentNode) child.parentNode.removeChild(child);
        child.parentNode = this;
        const index = ref ? this.childNodes.indexOf(ref) : -1;
        if (index < 0) this.childNodes.push(child);
        else this.childNodes.splice(index, 0, child);
        return child;
    }
    removeChild(child) {
        const index = this.childNodes.indexOf(child);
        if (index >= 0) this.childNodes.splice(index, 1);
        child.parentNode = null;
        return child;
    }
    remove() {
        if (this.parentNode) this.parentNode.removeChild(this);
    }
    contains(other) {
        for (let node = other; node; node = node.parentNode) {
            if (node === this) return true;
        }
        return false;
    }
}

class FakeText extends FakeNode {
    constructor(text) {
        super();
        this.text = text;
        this.nodeType = 3;
    }
    get textContent() {
        return this.text;
    }
}

class FakeElement extends FakeNode {
    constructor(tagName, ownerDocument) {
        super();
        this.nodeType = 1;
        this.tagName = tagName.toUpperCase();
        this.localName = tagName.toLowerCase();
        this.ownerDocument = ownerDocument;
        this.attributes = new Map();
        this.style = {
            setProperty: (name, value) => {
                this.style[name] = String(value);
            },
        };
        this._checked = null;
        const element = this;
        this.dataset = new Proxy(
            {},
            {
                get(_, name) {
                    if (typeof name !== "string") return undefined;
                    const attr = toDataName(name);
                    return element.attributes.has(attr)
                        ? element.attributes.get(attr)
                        : undefined;
                },
                set(_, name, value) {
                    element.attributes.set(toDataName(name), String(value));
                    return true;
                },
                deleteProperty(_, name) {
                    element.attributes.delete(toDataName(name));
                    return true;
                },
                has(_, name) {
                    return element.attributes.has(toDataName(name));
                },
                ownKeys() {
                    return [...element.attributes.keys()]
                        .filter((k) => k.startsWith("data-"))
                        .map(fromDataName);
                },
                getOwnPropertyDescriptor(_, name) {
                    const attr = toDataName(name);
                    return element.attributes.has(attr)
                        ? {
                              value: element.attributes.get(attr),
                              enumerable: true,
                              configurable: true,
                              writable: true,
                          }
                        : undefined;
                },
            },
        );
        this.classList = {
            _list: () =>
                (element.attributes.get("class") || "")
                    .split(/\s+/)
                    .filter(Boolean),
            add: (...names) => {
                const list = this.classList._list();
                for (const n of names) if (!list.includes(n)) list.push(n);
                element.attributes.set("class", list.join(" "));
            },
            remove: (...names) => {
                const list = this.classList
                    ._list()
                    .filter((n) => !names.includes(n));
                element.attributes.set("class", list.join(" "));
            },
            contains: (name) => this.classList._list().includes(name),
            toggle: (name, force) => {
                const has = this.classList.contains(name);
                const want = force === undefined ? !has : Boolean(force);
                if (want) this.classList.add(name);
                else this.classList.remove(name);
                return want;
            },
        };
    }
    get children() {
        return this.childNodes.filter((n) => n.nodeType === 1);
    }
    get id() {
        return this.attributes.get("id") || "";
    }
    set id(value) {
        this.attributes.set("id", String(value));
    }
    get className() {
        return this.attributes.get("class") || "";
    }
    set className(value) {
        this.attributes.set("class", String(value));
    }
    get hidden() {
        return this.attributes.has("hidden");
    }
    set hidden(value) {
        if (value) this.attributes.set("hidden", "");
        else this.attributes.delete("hidden");
    }
    get disabled() {
        return this.attributes.has("disabled");
    }
    set disabled(value) {
        if (value) this.attributes.set("disabled", "");
        else this.attributes.delete("disabled");
    }
    get href() {
        return this.attributes.get("href") || "";
    }
    set href(value) {
        this.attributes.set("href", String(value));
    }
    get lang() {
        return this.attributes.get("lang") || "";
    }
    set lang(value) {
        this.attributes.set("lang", String(value));
    }
    get type() {
        return this.attributes.get("type") || "";
    }
    get checked() {
        if (this._checked === null) return this.attributes.has("checked");
        return this._checked;
    }
    set checked(value) {
        this._checked = Boolean(value);
    }
    get textContent() {
        return this.childNodes.map((n) => n.textContent).join("");
    }
    set textContent(value) {
        for (const child of this.childNodes) child.parentNode = null;
        this.childNodes = [];
        if (value !== "" && value != null) {
            this.appendChild(new FakeText(String(value)));
        }
    }
    get innerText() {
        return this.textContent;
    }
    set innerText(value) {
        this.textContent = value;
    }
    get offsetWidth() {
        return 0;
    }
    get offsetHeight() {
        return 0;
    }
    getBoundingClientRect() {
        return { left: 0, top: 0, width: 0, height: 0 };
    }
    setAttribute(name, value) {
        this.attributes.set(name, String(value));
        if (name === "checked") this._checked = null;
    }
    getAttribute(name) {
        return this.attributes.has(name) ? this.attributes.get(name) : null;
    }
    hasAttribute(name) {
        return this.attributes.has(name);
    }
    removeAttribute(name) {
        this.attributes.delete(name);
    }
    focus() {
        this.ownerDocument.activeElement = this;
    }
    blur() {
        if (this.ownerDocument.activeElement === this) {
            this.ownerDocument.activeElement = null;
        }
    }
    click() {
        if (this.disabled) return;
        if (this.localName === "input" && this.type === "checkbox") {
            this.checked = !this.checked;
            this.dispatchEvent(new FakeEvent("click"));
            this.dispatchEvent(new FakeEvent("change"));
            return;
        }
        this.dispatchEvent(new FakeEvent("click"));
    }
    matches(selector) {
        return matchesSelector(this, selector);
    }
    closest(selector) {
        for (
            let node = this;
            node && node.nodeType === 1;
            node = node.parentNode
        ) {
            if (matchesSelector(node, selector)) return node;
        }
        return null;
    }
    querySelectorAll(selector) {
        const out = [];
        const walk = (node) => {
            for (const child of node.children) {
                if (matchesSelector(child, selector, this)) out.push(child);
                walk(child);
            }
        };
        walk(this);
        return out;
    }
    querySelector(selector) {
        return this.querySelectorAll(selector)[0] || null;
    }
}

// ── Selectors ────────────────────────────────────────────────────────────
function splitTop(selector, separator) {
    const parts = [];
    let depth = 0;
    let quote = null;
    let current = "";
    for (const ch of selector) {
        if (quote) {
            if (ch === quote) quote = null;
        } else if (ch === '"' || ch === "'") quote = ch;
        else if (ch === "[") depth += 1;
        else if (ch === "]") depth -= 1;
        if (ch === separator && depth === 0 && !quote) {
            parts.push(current);
            current = "";
        } else current += ch;
    }
    parts.push(current);
    return parts.map((p) => p.trim()).filter(Boolean);
}

function parseCompound(text) {
    const compound = { tag: null, id: null, classes: [], attrs: [] };
    const re =
        /^([a-zA-Z][\w-]*)|#([\w-]+)|\.([\w-]+)|\[([\w-]+)(?:([~^$*|]?=)(?:"([^"]*)"|'([^']*)'|([^\]]*)))?\]/y;
    let match;
    let rest = text;
    re.lastIndex = 0;
    while (re.lastIndex < text.length && (match = re.exec(text))) {
        if (match[1]) compound.tag = match[1].toLowerCase();
        else if (match[2]) compound.id = match[2];
        else if (match[3]) compound.classes.push(match[3]);
        else if (match[4]) {
            compound.attrs.push({
                name: match[4],
                op: match[5] || null,
                value: match[6] ?? match[7] ?? match[8] ?? null,
            });
        }
        rest = text.slice(re.lastIndex);
    }
    if (rest.length && re.lastIndex !== text.length) {
        throw new Error("Unsupported selector part: " + text);
    }
    return compound;
}

function compoundMatches(element, compound) {
    if (compound.tag && element.localName !== compound.tag) return false;
    if (compound.id && element.id !== compound.id) return false;
    for (const name of compound.classes) {
        if (!element.classList.contains(name)) return false;
    }
    for (const attr of compound.attrs) {
        if (!element.attributes.has(attr.name)) return false;
        const actual = element.attributes.get(attr.name);
        if (attr.op === "=" && actual !== attr.value) return false;
    }
    return true;
}

function parseComplex(text) {
    // Tokens are compounds with combinators ' ' or '>'.
    const tokens = [];
    let current = "";
    let depth = 0;
    let quote = null;
    const flush = (combinator) => {
        if (current)
            tokens.push({ compound: parseCompound(current), combinator });
        current = "";
    };
    let pending = " ";
    for (const ch of text.trim()) {
        if (quote) {
            current += ch;
            if (ch === quote) quote = null;
            continue;
        }
        if (ch === '"' || ch === "'") {
            quote = ch;
            current += ch;
        } else if (ch === "[") {
            depth += 1;
            current += ch;
        } else if (ch === "]") {
            depth -= 1;
            current += ch;
        } else if ((ch === " " || ch === ">") && depth === 0) {
            if (current) {
                flush(pending);
                pending = ch === ">" ? ">" : " ";
            } else if (ch === ">") pending = ">";
        } else current += ch;
    }
    flush(pending);
    return tokens;
}

function matchesComplex(element, tokens, scope) {
    let index = tokens.length - 1;
    if (!compoundMatches(element, tokens[index].compound)) return false;
    let node = element;
    while (index > 0) {
        const combinator = tokens[index].combinator;
        index -= 1;
        const target = tokens[index].compound;
        if (combinator === ">") {
            node = node.parentNode;
            if (!node || node.nodeType !== 1 || !compoundMatches(node, target))
                return false;
        } else {
            node = node.parentNode;
            while (
                node &&
                node.nodeType === 1 &&
                !compoundMatches(node, target)
            ) {
                node = node.parentNode;
            }
            if (!node || node.nodeType !== 1) return false;
        }
    }
    void scope;
    return true;
}

function matchesSelector(element, selector, scope) {
    return splitTop(selector, ",").some((part) =>
        matchesComplex(element, parseComplex(part), scope),
    );
}

// ── HTML parsing ─────────────────────────────────────────────────────────
function parseHtml(html, document) {
    const root = new FakeElement("#root", document);
    const stack = [root];
    const tokenRe =
        /<!--[\s\S]*?-->|<!DOCTYPE[^>]*>|<\/([a-zA-Z][\w-]*)\s*>|<([a-zA-Z][\w-]*)((?:\s+[^\s=/>]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?)*)\s*(\/?)>|([^<]+)/g;
    const attrRe = /([^\s=/>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g;
    let match;
    while ((match = tokenRe.exec(html))) {
        const [, closeTag, openTag, attrText, selfClose, text] = match;
        const top = stack[stack.length - 1];
        if (text !== undefined) {
            if (text.trim() !== "" || top.localName !== "#root") {
                top.appendChild(new FakeText(decode(text)));
            }
        } else if (openTag) {
            const element = new FakeElement(openTag, document);
            let a;
            attrRe.lastIndex = 0;
            while ((a = attrRe.exec(attrText || ""))) {
                element.attributes.set(
                    a[1],
                    decode(a[2] ?? a[3] ?? a[4] ?? ""),
                );
            }
            top.appendChild(element);
            const lower = openTag.toLowerCase();
            if (!VOID_TAGS.has(lower) && !selfClose) stack.push(element);
        } else if (closeTag) {
            const lower = closeTag.toLowerCase();
            for (let i = stack.length - 1; i > 0; i -= 1) {
                if (stack[i].localName === lower) {
                    stack.length = i;
                    break;
                }
            }
        }
    }
    return root;
}

function createDocument(html) {
    const document = new FakeNode();
    document.nodeType = 9;
    document.activeElement = null;
    document.createElement = (tag) => new FakeElement(tag, document);
    document.createElementNS = (_ns, tag) => new FakeElement(tag, document);
    document.createTextNode = (text) => new FakeText(text);
    const root = parseHtml(html, document);
    const htmlElement = root.children.find((c) => c.localName === "html");
    document.documentElement = htmlElement;
    htmlElement.parentNode = document;
    document.childNodes = [htmlElement];
    document.body = htmlElement.children.find((c) => c.localName === "body");
    document.getElementById = (id) => {
        const hits = htmlElement.querySelectorAll("#" + id);
        return hits[0] || null;
    };
    document.querySelector = (s) =>
        htmlElement.matches(s) ? htmlElement : htmlElement.querySelector(s);
    document.querySelectorAll = (s) => htmlElement.querySelectorAll(s);
    return document;
}

module.exports = { FakeEvent, FakeElement, createDocument, decode };
