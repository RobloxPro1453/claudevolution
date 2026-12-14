import { fold } from "../skills/registry.js";

// A product duration, an estimate and a hard stop are different instructions.
export function deliveryTime(request) {
    const text = fold(request);
    let targetSeconds = null;
    const durations = /(?<![\d.,-])\b(\d+|bi|bir|yarim|one|an|half an?)\s*(dakika|dakka|dk|min(?:ute)?s?|saat|hours?|saniye|sn|seconds?)(da|de|te|ta|yi|i|lik|e|a|ya|ye)?\b/g;
    for (const m of text.matchAll(durations)) {
        const before = text.slice(0, m.index), after = text.slice(m.index + m[0].length).trimStart();
        if (/(?:her|every)\s+$/.test(before) || /^(?:bir\b|aralik|boyunca|video|kayit|timer|sayac|zamanlayici|sarki)/.test(after)) continue;
        const count = /^(?:bi|one|an)/.test(m[1]) ? 1 : /^(?:yarim|half)/.test(m[1]) ? 0.5 : Number(m[1]);
        const seconds = count * (/^(?:saat|hour)/.test(m[2]) ? 3600 : /^(?:d|min)/.test(m[2]) ? 60 : 1);
        if (!Number.isSafeInteger(seconds) || seconds <= 0) continue;
        const strict = /(?:sure siniri|sure limiti?|deadline|time limit|timebox)\s*[:=]?\s*$/.test(before)
            || (/\b(?:en fazla|maksimum|max)\s+$/.test(before) && /^(?:$|[.!]|suren|icinde|teslim)/.test(after))
            || /^(?:suren var|sure veriyorum|sure siniri|deadline|time limit|hard limit|limitin var|sinirin var|gecme\b|asma\b|dolunca dur)/.test(after);
        const action = /^(?:icinde )?(?:(?:bitir|tamamla|hazirla|yap|yetistir|hallet|cikar|teslim et)(?:sen|san|irsen|arsan|rsan|abilir|ebilir|yabilir|yabilirsen|abilirsen|ebilirsen)?|hazir olsun|yetisse|olsa|biter|bitse|teslim)\b/.test(after);
        const delivery = /(?:teslim suresi|suren)\s*[:=]?\s*$/.test(before)
            || ((/^(?:da|de|te|ta|e|a|ya|ye)$/.test(m[3]) || /^icinde /.test(after)) && action)
            || /^would be (?:great|nice)/.test(after)
            || /(?:deliver|finish|complete|ship)(?: it)? (?:within|in|in under)\s+$/.test(before);
        const flexible = /(?:yaklasik|about|mumkunse|tercihen|ideally|around)\s+$/.test(before)
            || /^(?:icinde )?[^,.!?\n]{0,45}\b(?:iyi olur|guzel olur|harika olur|mumkunse|olursa|sevinirim|misin|would be great|would be nice|if possible)\b/.test(after)
            || /^(?:icinde )?(?:yapsan|bitirsen|yetisse|olsa|hazirlasan|bitse)/.test(after);
        if (strict || (delivery && !flexible)) return { deadlineSeconds: seconds, targetSeconds: null };
        if (delivery && flexible) targetSeconds ??= seconds;
    }
    return { deadlineSeconds: null, targetSeconds };
}

export const deliveryLimit = request => deliveryTime(request).deadlineSeconds;

export function deliveryGuidance({ deadlineSeconds, targetSeconds }) {
    if (deadlineSeconds) return `Teslim sınırı ilk istekten itibaren ${deadlineSeconds} saniye. Ana akışı önce çalıştır. Süre dolduğunda dur ve çalışan çıktıyı veya eksiği bildir.`;
    if (targetSeconds) return `Esnek hedef yaklaşık ${targetSeconds % 60 ? targetSeconds + " saniye" : targetSeconds / 60 + " dakika"}. Önce ana akışı çalıştır. Hedef aşılırsa kaliteyi koruyarak devam et.`;
    return "";
}
