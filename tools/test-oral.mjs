// BİLSEM sözlü çalışmanın kontrolü: node tools/test-oral.mjs
// Soru bankası (anahtarlar tekil, her türde yeterli soru, boş alan yok), bir çalışmanın kurulması (tür sırası, tekrar yok,
// önce sorulmamış soru), dizilerin uzunluğu ve son denemeye göre uzayıp kısalması, 14 günlük özet.
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const src = readFileSync(join(root, 'docs', 'oral.js'), 'utf8');
const pure = src.slice(src.indexOf('/* Sözlü çalışma: saf kısım */'), src.indexOf('/* Sözlü çalışma: ekran */'));
const T = new Function(pure + '\nreturn { ORAL_KINDS, ORAL_ORDER, ORAL_SESSION, ORAL_TIP, ORAL_BANK, ORAL_WORDS, oralLevel, oralDigits, oralWords, oralBuild, oralSummary };')();

let fails = 0;
const check = (label, cond, info) => { if (!cond) fails++; console.log(`${cond ? 'OK  ' : 'FAIL'} ${label}${info !== undefined ? '  ' + info : ''}`); };

const verbal = Object.keys(T.ORAL_KINDS).filter((k) => !T.ORAL_KINDS[k].span);
const sizes = verbal.map((k) => `${k} ${T.ORAL_BANK[k].length}`).join(', ');
check('banka: her sözlü türde en az 24 soru; anahtar, soru ve iyi cevap dolu; anahtarlar tür içinde tekil; her türün ipucu var',
  verbal.every((k) => T.ORAL_BANK[k].length >= 24 && T.ORAL_BANK[k].every((r) => r.length === 3 && r.every((x) => typeof x === 'string' && x.trim().length > 1) && /^[a-z0-9-]+$/.test(r[0]))
    && new Set(T.ORAL_BANK[k].map((r) => r[0])).size === T.ORAL_BANK[k].length)
  && Object.keys(T.ORAL_KINDS).every((k) => T.ORAL_TIP[k]), sizes);
check('banka: sorular tür içinde tekil; kelime listesi tekil ve en az 24 kelime',
  verbal.every((k) => new Set(T.ORAL_BANK[k].map((r) => r[1])).size === T.ORAL_BANK[k].length)
  && new Set(T.ORAL_WORDS).size === T.ORAL_WORDS.length && T.ORAL_WORDS.length >= 24);
check('sıra: bir çalışma 12 soru, sayı tekrarıyla başlar; her tür banka ya da dizi olarak tanımlı; on iki türün her biri sırada bir kez',
  T.ORAL_ORDER.length === T.ORAL_SESSION && T.ORAL_ORDER[0] === 'sayi' && T.ORAL_ORDER.every((k) => T.ORAL_KINDS[k])
  && new Set(T.ORAL_ORDER).size === 12 && Object.keys(T.ORAL_KINDS).every((k) => T.ORAL_ORDER.includes(k)));
// 2026-12-08: dinleme, olay sıralama, deyim ve duygu eklendi. Bedava planda 10 soru gelir; sıra her çalışma gününde kayar.
const dayRows = (n) => Array.from({ length: n }, (_, i) => ({ kind: 'sayi', item_key: 'sayi', rating: 2, level: 4, answered_at: `2026-11-${String(10 + i).padStart(2, '0')}T10:00:00` }));
const seenKinds = new Set();
for (let d = 0; d < 11; d++) T.oralBuild(10, 3, dayRows(d)).forEach((it, i) => { if (i === 0 && it.kind !== 'sayi') seenKinds.add('!'); seenKinds.add(it.kind); });
check('sıra: 10 soruluk çalışmada sıra her çalışma gününde kayar, ilk soru hep sayı tekrarı; 11 günde her tür gelir, yeni türler de (dinleme, olay sıralama, deyim)',
  !seenKinds.has('!') && Object.keys(T.ORAL_KINDS).every((k) => seenKinds.has(k)) && ['dinle', 'sirala', 'deyim'].every((k) => T.ORAL_BANK[k]?.length >= 24)
  && T.oralBuild(10, 3, dayRows(1)).map((it) => it.kind).join() !== T.oralBuild(10, 3, dayRows(0)).map((it) => it.kind).join());

let digitsOk = true;
for (let n = 2; n <= 8; n++) for (let i = 0; i < 200; i++) {
  const d = T.oralDigits(n);
  if (d.length !== n || new Set(d).size !== n || d.some((x) => x < 1 || x > 9)) digitsOk = false;
  for (let j = 2; j < n; j++) if (Math.abs(d[j] - d[j - 1]) === 1 && d[j] - d[j - 1] === d[j - 1] - d[j - 2]) digitsOk = false;
}
check('sayı dizisi: istenen uzunlukta, 1-9, tekrar yok, ardışık sayma (3-4-5) yok', digitsOk);
check('kelime dizisi: istenen uzunlukta, tekrar yok', [3, 4, 5, 6].every((n) => { const w = T.oralWords(n); return w.length === n && new Set(w).size === n; }));
check('dizi uzunluğu: sınıfa göre başlar; doğruysa bir uzar, olmadıysa bir kısalır; en az 2, en çok türün sınırı',
  T.oralLevel('sayi', 1, []) === 3 && T.oralLevel('sayi', 3, []) === 4 && T.oralLevel('ters', 2, []) === 3 && T.oralLevel('dizi', 3, []) === 4
  && T.oralLevel('sayi', 3, [{ kind: 'sayi', level: 4, rating: 2 }]) === 5 && T.oralLevel('sayi', 3, [{ kind: 'sayi', level: 4, rating: 0 }]) === 3
  && T.oralLevel('sayi', 3, [{ kind: 'sayi', level: 8, rating: 2 }]) === 8 && T.oralLevel('ters', 3, [{ kind: 'ters', level: 2, rating: 0 }]) === 2
  && T.oralLevel('ters', 3, [{ kind: 'sayi', level: 7, rating: 2 }]) === 3);

const s12 = T.oralBuild(12, 3, []);
check('çalışma: 12 soru tür sırasıyla; aynı soru iki kez gelmez; dizilerde uzunluk ve doğru cevap var, tersten sayıda cevap ters',
  s12.length === 12 && s12.every((it, i) => it.kind === T.ORAL_ORDER[i] && it.say && it.good)
  && new Set(s12.filter((it) => !it.level).map((it) => it.kind + it.key)).size === s12.filter((it) => !it.level).length
  && s12.filter((it) => it.level).length === 3
  && s12.find((it) => it.kind === 'ters').good.split(' – ').join() === s12.find((it) => it.kind === 'ters').say.split(' … ').reverse().join());
check('çalışma: bedava planda 10 soru; 0 ya da eksi istenirse en az 1; 12\'den fazlası 12', T.oralBuild(10, 2, []).length === 10 && T.oralBuild(0, 2, []).length === 1 && T.oralBuild(40, 2, []).length === 12);
// Bir türün biri dışında bütün soruları sorulduysa o gelir; hepsi sorulduysa en eski sorulan gelir.
const all = T.ORAL_BANK.fark.map(([key], i) => ({ kind: 'fark', item_key: key, rating: 2, answered_at: `2026-12-0${1 + (i % 5)}T10:00:${String(10 + i).padStart(2, '0')}` }));
const oneLeft = T.oralBuild(12, 3, all.slice(1)).find((it) => it.kind === 'fark').key;
const oldest = all.slice().sort((a, b) => (a.answered_at < b.answered_at ? -1 : 1))[0].item_key;
check('çalışma: önce hiç sorulmamış soru; hepsi sorulduysa en eski sorulan',
  oneLeft === T.ORAL_BANK.fark[0][0] && T.oralBuild(12, 3, all.slice().sort((a, b) => (a.answered_at > b.answered_at ? -1 : 1))).find((it) => it.kind === 'fark').key === oldest, `${oneLeft} / ${oldest}`);

const rows = [
  { kind: 'neden', rating: 1 }, { kind: 'neden', rating: 1 }, { kind: 'neden', rating: 2 },
  { kind: 'kelime', rating: 2 }, { kind: 'kelime', rating: 2 }, { kind: 'kelime', rating: 1 }, { kind: 'kelime', rating: 0 },
  { kind: 'benzerlik', rating: 1 }, { kind: 'sayi', rating: 2, level: 5 }, { kind: 'sayi', rating: 0, level: 6 }, { kind: 'sayi', rating: 0, level: 6 },
];
const sum = T.oralSummary(rows);
check('özet: türlere göre sayım; en çok kısa kestiği tür en az 3 cevaplı sözlü türlerden seçilir (dizi soruları ve az cevaplı tür sayılmaz); kısa cevap azsa tür yok',
  sum.by.neden.n === 3 && sum.by.neden[1] === 2 && sum.by.kelime[0] === 1 && sum.by.sayi.level === 5 && sum.short === 'neden'
  && T.oralSummary(rows.filter((r) => r.kind !== 'neden')).short === null && T.oralSummary([]).short === null, String(sum.short));

process.exit(fails ? 1 : 0);