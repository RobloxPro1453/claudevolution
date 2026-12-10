// cv telegram setup --chat <id> | test | poll [--every <saniye>] | done
// Owner notifications and the authorised remote control (core/autonomy/telegram.js). The bot token is read
// ONLY from the CV_TELEGRAM_TOKEN environment variable (env-only since v2-A10): a `token` key in the
// git-ignored .evrim/telegram.json, or a --token argument, is never used and never stored — the user is
// warned and shown how to move the token into the environment. The chat id still lives in that file.
// The token value itself is never printed, logged or written to any file by this command.
import process from "node:process";
import { readJson, writeJson } from "../lib/util.js";
import { project } from "./_project.js";
import { CONFIG_FILE, api, notifyDone, poll } from "../autonomy/telegram.js";
import { checkFinalForm } from "../autonomy/office.js";

export const TELEGRAM_TOKEN_ENV = "CV_TELEGRAM_TOKEN";
const ENV_EXAMPLE = "(örn. PowerShell: $env:CV_TELEGRAM_TOKEN='<bot belirteci>'; POSIX: export CV_TELEGRAM_TOKEN='<bot belirteci>')";
const FILE_TOKEN_WARNING = `UYARI: .evrim/telegram.json içinde 'token' anahtarı var; o değer yok sayıldı ve kullanılmıyor. Belirteci ${TELEGRAM_TOKEN_ENV} ortam değişkenine taşıyın ${ENV_EXAMPLE}; token anahtarı dosyadan kaldırıldı.`;
const TOKEN_ARG_WARNING = `UYARI: --token değeri kaydedilmedi ve kullanılmıyor; belirteci komut satırına yazmayın. ${TELEGRAM_TOKEN_ENV} ortam değişkenine koyun ${ENV_EXAMPLE}.`;

const readTelegramFile = (cfg) => {
    const f = readJson(CONFIG_FILE(cfg), {}) || {};
    return f && typeof f === "object" && !Array.isArray(f) ? f : {};
};
const hasFileToken = (f) => Object.prototype.hasOwnProperty.call(f, "token");

// Env-only resolution: the token comes solely from env[TELEGRAM_TOKEN_ENV]; a file `token` is reported
// (fileTokenPresent) but never read into the result. The chat id keeps its old home (file, else env).
export function resolveTelegramSettings(cfg, env = process.env) {
    const f = readTelegramFile(cfg);
    const raw = env && typeof env[TELEGRAM_TOKEN_ENV] === "string" ? env[TELEGRAM_TOKEN_ENV].trim() : "";
    const token = raw || null;
    const chatId = f.chatId != null ? String(f.chatId) : (env && env.CV_TELEGRAM_CHAT ? String(env.CV_TELEGRAM_CHAT) : null);
    return { token, chatId, ready: !!(token && chatId), fileTokenPresent: hasFileToken(f) };
}

// Removes a plain-text token key from .evrim/telegram.json (other keys preserved). Returns true if one was there.
export function stripFileToken(cfg) {
    const f = readTelegramFile(cfg);
    if (!hasFileToken(f)) return false;
    const { token: _dropped, ...rest } = f;
    writeJson(CONFIG_FILE(cfg), rest);
    return true;
}

const statusText = (cfg) => () => { const f = checkFinalForm(cfg, null, { skipVerify: true }); return `${cfg.project}: ${f.done ? "BİTTİ" : "devam ediyor"} — ${f.reason}`; };

export async function run(args, deps = {}) {
    const cfg = project(args);
    const [sub] = args._;
    const env = deps && deps.env != null ? deps.env : process.env;
    const apiFn = (deps && deps.api) || api;
    const pollFn = (deps && deps.poll) || poll;
    const notifyDoneFn = (deps && deps.notifyDone) || notifyDone;
    const fetchOpt = deps && deps.fetch ? { fetch: deps.fetch } : undefined;
    if (sub === "setup") {
        if (typeof args.chat !== "string" && typeof args.chat !== "number") throw new Error("kullanım: cv telegram setup --chat <sohbet kimliği> (belirteç --token ile verilmez; CV_TELEGRAM_TOKEN ortam değişkenine koyun)");
        const cur = readTelegramFile(cfg);
        const hadFileToken = hasFileToken(cur);
        const passedToken = args.token !== undefined;
        const next = { ...cur, chatId: String(args.chat) };
        delete next.token;
        writeJson(CONFIG_FILE(cfg), next);
        if (passedToken) console.log(TOKEN_ARG_WARNING);
        else if (hadFileToken) console.log(FILE_TOKEN_WARNING);
        console.log("Kaydedildi (.evrim/telegram.json, git dışı; içinde belirteç tutulmaz). Belirteç için ortam değişkeni: CV_TELEGRAM_TOKEN. Deneme: cv telegram test");
        return 0;
    }
    const s = resolveTelegramSettings(cfg, env);
    if (s.fileTokenPresent) {
        // Strip before delegating: downstream settings() must never fall back to the plain-text token.
        stripFileToken(cfg);
        console.log(FILE_TOKEN_WARNING);
    }
    if (!s.ready) {
        console.log(s.fileTokenPresent
            ? `Telegram ayarlı değil: dosyadaki token kullanılmıyor; belirteç CV_TELEGRAM_TOKEN ortam değişkeninde olmalı ${ENV_EXAMPLE}. Sohbet kimliği için: cv telegram setup --chat <id>`
            : "Telegram ayarlı değil: cv telegram setup --chat <id>, belirteç CV_TELEGRAM_TOKEN ortam değişkeninde.");
        return 1;
    }
    const callEnv = { CV_TELEGRAM_TOKEN: s.token, CV_TELEGRAM_CHAT: s.chatId };
    if (sub === "test") { await apiFn(s.token, "sendMessage", { chat_id: s.chatId, text: `${cfg.project}: claudevolution bağlantısı çalışıyor.` }, fetchOpt); console.log("Gönderildi."); return 0; }
    if (sub === "done") { const f = checkFinalForm(cfg, null, { skipVerify: true }); if (!f.done) { console.log("Henüz bitmedi: " + f.reason); return 1; } const r = await notifyDoneFn(cfg, { deliverablePath: f.deliverablePath, summary: f.reason }, { env: callEnv, ...(fetchOpt || {}) }); console.log(r.sent ? "Haber verildi." : r.why); return 0; }
    if (sub === "poll") {
        const every = Number(args.every) || 0;
        for (;;) {
            const r = await pollFn(cfg, { statusText: statusText(cfg), env: callEnv, ...(fetchOpt || {}) });
            if (r.handled || r.ignored) console.log(`işlenen ${r.handled}, yetkisiz yok sayılan ${r.ignored}${r.actions && r.actions.length ? " · " + r.actions.join(", ") : ""}`);
            if (!every || (r.actions || []).includes("shutdown")) return 0;
            await new Promise((res) => setTimeout(res, every * 1000));
        }
    }
    console.log("Kullanım: cv telegram setup --chat <id> | test | poll [--every <saniye>] | done");
    return 1;
}
