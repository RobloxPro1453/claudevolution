import { fold } from "../skills/registry.js";

// Durations in the product description (refresh interval, recording length) are not delivery limits.
export function deliveryLimit(request) {
    const text = fold(request);
    for (const m of text.matchAll(/(?<![\d.,-])\b(\d+)\s*(dakika|dk|min(?:ute)?s?|saat|hours?|saniye|sn|seconds?)(da|de|te|yi|i|lik)?\b/g)) {
        const before = text.slice(0, m.index), after = text.slice(m.index + m[0].length).trimStart();
        if (/(?:her|every|yaklasik|about)\s+$/.test(before) || /^(?:bir\b|aralik|boyunca|video|kayit|timer|sayac|zamanlayici|sarki)/.test(after)) continue;
        const explicit = /(?:teslim suresi|sure siniri|sure limiti?|suren|deadline|time limit|timebox)\s*[:=]?\s*$/.test(before)
            || (/\b(?:en fazla|maksimum|max)\s+$/.test(before) && /^(?:$|[.!]|suren|icinde|teslim)/.test(after))
            || /^(?:suren var|sure veriyorum|sure siniri|icinde (?:bitir|teslim|tamamla|hazir|yap)|deadline|time limit|hard limit|limitin var|sinirin var|gecme|asma)/.test(after)
            || (m[3] && /^(?:bitir|teslim|tamamla|hazirla|yap\b)/.test(after))
            || /(?:deliver|finish|complete|ship)(?: it)? (?:within|in|in under)\s+$/.test(before);
        const seconds = Number(m[1]) * (/^(?:saat|hour)/.test(m[2]) ? 3600 : /^(?:d|min)/.test(m[2]) ? 60 : 1);
        if (explicit && Number.isSafeInteger(seconds) && seconds > 0) return seconds;
    }
    return null;
}

export function deliveryGuidance(seconds) {
    return seconds ? `Teslim sınırı ilk istekten itibaren ${seconds} saniye. Ana akışı önce çalıştır. İlk derleme süresi bilinmiyorsa ölç. Süre dolduğunda dur ve çalışan çıktıyı veya eksiği bildir.` : "";
}
