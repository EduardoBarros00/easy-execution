// This is a precautionary filter, not a guarantee of anonymization.
function privacyNormalized(text:string):string {
 return safeText(text).normalize("NFKC").replace(/[\u00ad\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff]/g,"");
}
export function containsSensitiveText(text:string):boolean {
 text=privacyNormalized(text);
 return /\b[\w.+-]+@[\w.-]+\.[a-z]{2,}\b|\b(?:\d[ .()/-]?){7,}\d\b|\b\d{1,2}[/-]\d{1,2}[/-]\d{2,4}\b|\b(?:cpf|cns|rg|senha|password|token|api[ _-]?key|nome completo|nome do paciente|paciente|diagn[oó]stico|prontu[aá]rio)\s*(?:[:=]|(?:é|e|se chama)\s+|n[º°.]\s*)\s*\S|\b(?:sk|gsk|AIza|sb_secret)[_-]?[A-Za-z0-9_-]{16,}/i.test(text)
 || /\b(?:[Pp]aciente|[Ss]r\.?|[Ss]ra\.?|[Dd]r\.?|[Dd]ra\.?)\s+[A-ZÀ-Ý][a-zà-ÿ]+\s+[A-ZÀ-Ý][a-zà-ÿ]+\b/.test(text);
}
export function safeText(text:string):string {
 return text.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g,"").trim();
}
