// Motor/adaptör kayıt defteri: saf bellek içi, ağ yok. Bir eklenti
// `{ id, kind, capabilities }` üçlüsüdür; `kind` serbest metindir ("engine",
// "provider", "adapter"...), `capabilities` boş olmayan metin dizisidir.
//
// Çift kimlik kaydı ve eksik/geçersiz alan fırlatır; bilinmeyen kimlikte `get`
// null, `unregister` false döner (sessiz yutma yok, ama çağıran dallanabilir).
// Liste her zaman kimlik artan sırada döner: aynı kayıt kümesi aynı sırayı verir.

export const PLUGIN_ID_RE = /^[a-z0-9][a-z0-9._-]*$/i;
export const MAX_ID_LENGTH = 128;
export const MAX_KIND_LENGTH = 64;

const keyOf = (v) => (typeof v === "string" ? v.trim() : "");

function requireId(value) {
    const id = keyOf(value);
    if (!id) throw new Error("eklenti kimliği gerekli");
    if (id.length > MAX_ID_LENGTH) throw new Error(`eklenti kimliği çok uzun: ${id.length} > ${MAX_ID_LENGTH}`);
    if (!PLUGIN_ID_RE.test(id)) throw new Error(`geçersiz eklenti kimliği: ${id}`);
    return id;
}

function requireKind(value) {
    const kind = keyOf(value);
    if (!kind) throw new Error("eklenti türü gerekli");
    if (kind.length > MAX_KIND_LENGTH) throw new Error(`eklenti türü çok uzun: ${kind.length} > ${MAX_KIND_LENGTH}`);
    return kind;
}

function requireCapabilities(value) {
    if (!Array.isArray(value)) throw new Error("eklenti yetenekleri dizi olmalı");
    const seen = new Set();
    const out = [];
    for (const item of value) {
        const cap = keyOf(item);
        if (!cap) throw new Error("yetenek adı boş olamaz");
        if (!seen.has(cap)) {
            seen.add(cap);
            out.push(cap);
        }
    }
    return out;
}

export class PluginRegistry {
    constructor() {
        this.byId = new Map();
    }

    register(spec) {
        if (!spec || typeof spec !== "object") throw new Error("eklenti tanımı gerekli");
        const id = requireId(spec.id);
        const kind = requireKind(spec.kind);
        const capabilities = requireCapabilities(spec.capabilities);
        if (this.byId.has(id)) throw new Error(`eklenti zaten kayıtlı: ${id}`);
        const plugin = Object.freeze({ id, kind, capabilities: Object.freeze(capabilities) });
        this.byId.set(id, plugin);
        return plugin;
    }

    get(id) {
        const key = keyOf(id);
        return key ? this.byId.get(key) || null : null;
    }

    list(kind = null) {
        const all = [...this.byId.values()];
        const filtered = kind == null ? all : all.filter((p) => p.kind === requireKind(kind));
        return filtered.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    }

    unregister(id) {
        const key = keyOf(id);
        return key ? this.byId.delete(key) : false;
    }

    clear() {
        this.byId.clear();
    }

    get size() {
        return this.byId.size;
    }
}

// Paket genelinde tek defter; ikinci dalga (master-brain, project-manager) bu
// fonksiyonları kullanır. Testler `clearPlugins()` ile temizler.
export const defaultRegistry = new PluginRegistry();
export const registerPlugin = (spec) => defaultRegistry.register(spec);
export const getPlugin = (id) => defaultRegistry.get(id);
export const listPlugins = (kind) => defaultRegistry.list(kind);
export const unregister = (id) => defaultRegistry.unregister(id);
export const clearPlugins = () => defaultRegistry.clear();
