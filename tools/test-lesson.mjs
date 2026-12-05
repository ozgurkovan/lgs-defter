// Konu anlatımının kontrolü: node tools/test-lesson.mjs
// Anlatımın temizlenmesi (bozuk soru atılır, kartı olmayan anlatım yok), ara soruların doğruluk denetimi (şık, hepsini
// işaretle, kutulara ayır, sırala, sayı yaz), karıştırma (sıralama sorusu doğru sırayla başlamaz), aşamalar (ön bilgi,
// kartlar, bitiş) ve biçim denetçisi (tools/lesson-check.mjs: iyi anlatım geçer, bozukların her biri yakalanır).
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { lessonErrors, figCut } from './lesson-check.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const src = readFileSync(join(root, 'docs', 'lesson.js'), 'utf8');
const pure = src.slice(src.indexOf('/* Anlatım: saf kısım'), src.indexOf('/* Anlatım: ekran */'));
const T = new Function(pure + '\nreturn { lessonAsk, lessonClean, lessonNumber, lessonRight, lessonSortOk, lessonOrderOk, lessonShuffle, lessonStages, lessonPath, lessonShown, lessonWiden, LESSON_CARD_MAX };')();

let fails = 0;
const check = (label, cond, info) => { if (!cond) fails++; console.log(`${cond ? 'OK  ' : 'FAIL'} ${label}${info !== undefined ? '  ' + info : ''}`); };

const choice = { kind: 'choice', q: 'Hangisi sıvıdır?', choices: { A: 'taş', B: 'süt', C: 'kalem' }, answer: 'B', yes: 'Süt akar.', no: 'Akan hangisi?' };
const multi = { kind: 'multi', q: 'Hangileri sıvıdır?', items: ['süt', 'taş', 'zeytinyağı', 'kalem'], right: [2, 0], yes: 'İkisi de akar.', no: 'Akanları düşün.' };
const sort = { kind: 'sort', q: 'Kutuya koy.', buckets: ['Katı', 'Sıvı'], items: [{ t: 'buz', b: 0 }, { t: 'su', b: 1 }, { t: 'taş', b: 0 }, { t: 'ayran', b: 1 }], yes: 'Tamam.', no: 'Akıyor mu?' };
const order = { kind: 'order', q: 'Küçükten büyüğe sırala.', items: ['1 g', '1 kg', '1 ton'], yes: 'Tamam.', no: 'En hafifi hangisi?' };
const number = { kind: 'number', q: '3 m kaç santimetredir?', answer: 300, unit: 'cm', yes: '3 × 100 = 300.', no: '1 m = 100 cm.' };

check('soru: beş tür temizlenir; tür yazılmamışsa şıklı sayılır; şıklar harf sırasıyla',
  ['choice', 'multi', 'sort', 'order', 'number'].every((k, i) => T.lessonAsk([choice, multi, sort, order, number][i])?.kind === k)
  && T.lessonAsk({ ...choice, kind: undefined }).kind === 'choice' && T.lessonAsk({ ...choice, choices: { C: 'c', A: 'a', B: 'b' } }).choices.map(([k]) => k).join('') === 'ABC'
  && T.lessonAsk(multi).right.join() === '0,2');
check('soru: bozuk olan atılır (soru yazısı yok, cevap şıklarda yok, hepsi doğru olan multi, kutusu olmayan madde, tek maddeli sıra, sayı olmayan cevap, bilinmeyen tür)',
  [null, 'x', { ...choice, q: ' ' }, { ...choice, answer: 'D' }, { ...multi, right: [0, 1, 2, 3] }, { ...multi, right: [] }, { ...multi, items: ['süt', 'Süt', 'a', 'b'] },
    { ...sort, items: [{ t: 'buz', b: 5 }, { t: 'su', b: 1 }] }, { ...order, items: ['tek'] }, { ...number, answer: '300' }, { ...number, answer: -1 }, { ...choice, kind: 'ciz' }]
    .every((a) => T.lessonAsk(a) === null));
check('doğruluk: şık harfi; multi sıradan bağımsız ve eksik/fazla seçim yanlış; sayı boşluk ve binlik noktasıyla da okunur',
  T.lessonRight(T.lessonAsk(choice), 'B') && !T.lessonRight(T.lessonAsk(choice), 'A')
  && T.lessonRight(T.lessonAsk(multi), [2, 0]) && !T.lessonRight(T.lessonAsk(multi), [0]) && !T.lessonRight(T.lessonAsk(multi), [0, 1, 2]) && !T.lessonRight(T.lessonAsk(multi), [])
  && T.lessonRight(T.lessonAsk(number), '300') && T.lessonRight(T.lessonAsk(number), ' 300 ') && !T.lessonRight(T.lessonAsk(number), '30') && !T.lessonRight(T.lessonAsk(number), 'üç yüz')
  && T.lessonNumber('1.000') === 1000 && T.lessonNumber('') === null && T.lessonNumber('12a') === null && T.lessonNumber('-3') === null);
check('kutulara ayırma ve sıralama dokunuşta denetlenir (doğru kutu, sıradaki madde)',
  T.lessonSortOk(T.lessonAsk(sort), 0, 0) && !T.lessonSortOk(T.lessonAsk(sort), 0, 1) && T.lessonSortOk(T.lessonAsk(sort), 3, 1)
  && T.lessonOrderOk(T.lessonAsk(order), 0, 0) && !T.lessonOrderOk(T.lessonAsk(order), 0, 2) && T.lessonOrderOk(T.lessonAsk(order), 2, 2));
const perms = Array.from({ length: 200 }, () => T.lessonShuffle(4, Math.random, true));
check('karıştırma: her sayı bir kez; sıralama sorusu doğru sırayla başlamaz (rastgele sıra doğru çıksa bile)',
  perms.every((p) => [...p].sort().join() === '0,1,2,3' && p.join() !== '0,1,2,3') && T.lessonShuffle(3, () => 0.999, true).join() !== '0,1,2'
  && T.lessonShuffle(1, Math.random, true).join() === '0');

const good = {
  topic_id: 'g3.fen.maddenin-halleri', summary: 'Katı, sıvı ve gazı tanıyacaksın.', model: 'm', written_by: 'manual',
  pre: [{ ask: { ...multi, no: undefined }, brush: 'Madde, yer kaplayan her şeydir.', topic_id: 'g2.hayat.madde' }],
  cards: [
    { text: 'Bir.', ask: choice }, { text: 'İki.', fig: { type: 'table', head: ['Hâl', 'Örnek'], rows: [['Katı', 'taş']] } }, { text: 'Üç.', ask: sort },
    { text: 'Dört.', extra: true, fig: { type: 'pie', parts: 4, taken: 1 } }, { text: 'Beş.', ask: order }, { text: 'Altı.', extra: true, fig: { type: 'icons', rows: [{ icon: '🧊', count: 3 }] } }, { text: 'Yedi.', ask: { ...choice, answer: 'A' } }, { text: 'Aklında kalsın.' }],
};
const L = T.lessonClean(good);
check('anlatım: ön bilgi ve kartlar temizlenir; bozuk sorulu kart sorusuz kalır; bozuk ön bilgi atlanır; kartı yoksa anlatım yok',
  L.pre.length === 1 && L.pre[0].topic_id === 'g2.hayat.madde' && L.cards.length === 8 && L.cards[0].ask.kind === 'choice' && L.cards[1].ask === null && L.cards[1].fig.type === 'table'
  && T.lessonClean({ ...good, cards: [{ text: 'a', ask: { q: 'x' } }] }).cards[0].ask === null
  && T.lessonClean({ ...good, pre: [{ ask: choice }, { brush: 'x' }, { ask: choice, brush: 'x', topic_id: good.topic_id }] }).pre.map((p) => p.topic_id).join() === ''
  && T.lessonClean({ ...good, pre: [{ ask: choice }, { brush: 'x' }] }).pre.length === 0
  && T.lessonClean({ ...good, cards: [] }) === null && T.lessonClean(null) === null && T.lessonClean({ cards: 'x' }) === null
  && T.lessonClean({ ...good, cards: Array.from({ length: 30 }, () => ({ text: 'a' })) }).cards.length === T.LESSON_CARD_MAX);
check('aşamalar: önce ön bilgi, sonra kartlar, en sonda bitiş',
  T.lessonStages(L).map((s) => s.type[0]).join('') === 'p' + 'c'.repeat(8) + 'e');

const stages = T.lessonStages(L);
check('yol: ön bilgide takılan ya da o derste zayıf giden (en az 10 cevap, %70 altı) ayrıntılı; iyi giden ve geçmişi bilinmeyen kısa',
  T.lessonPath(1, { n: 30, right: 30 }) === 'full' && T.lessonPath(0, { n: 30, right: 20 }) === 'full' && T.lessonPath(0, { n: 30, right: 21 }) === 'short'
  && T.lessonPath(0, { n: 9, right: 0 }) === 'short' && T.lessonPath(0, null) === 'short' && T.lessonPath(0, undefined) === 'short');
check('yol: kısa yolda ayrıntı kartları atlanır, ön bilgi ve bitiş hep görünür; ayrıntılı yolda hepsi; ara sorularda ikinci yanlışta kısa yol ayrıntılıya döner',
  stages.filter((s) => T.lessonShown(s, 'short')).length === stages.length - 2 && stages.filter((s) => T.lessonShown(s, 'full')).length === stages.length
  && T.lessonShown(stages[0], 'short') && T.lessonShown(stages.at(-1), 'short') && L.cards[3].extra === true && L.cards[0].extra === false
  && !T.lessonWiden('short', 1) && T.lessonWiden('short', 2) && !T.lessonWiden('full', 5)
  && T.lessonClean({ ...good, cards: [{ text: 'a', extra: true }, { text: 'b', extra: true }] }).cards.every((c) => !c.extra)
  && T.lessonClean({ ...good, cards: [{ text: 'a', extra: 'evet' }, { text: 'b' }] }).cards[0].extra === false);

const ids = new Set(['g2.hayat.madde', good.topic_id]);
const errs = (change) => lessonErrors({ ...good, ...change }, ids);
check('biçim denetçisi: iyi anlatım geçer', errs({}).length === 0, errs({}).join(' | '));
check('biçim denetçisi: az kart, az soru, tek tür soru, geç gelen ilk soru, sondan bir önceki kartta soru yok',
  errs({ cards: good.cards.slice(0, 5) }).length > 0 && errs({ cards: good.cards.map((c, i) => (i === 2 ? { text: c.text } : c)) }).length > 0
  && errs({ cards: good.cards.map((c) => (c.ask ? { ...c, ask: choice } : c)) }).length > 0
  && errs({ cards: [{ text: 'a' }, { text: 'b' }, { text: 'c' }, ...good.cards.slice(0, 7)] }).some((e) => e.includes('ilk soru'))
  && errs({ cards: [...good.cards.slice(0, 6), { text: 'x' }, { text: 'y', ask: choice }] }).some((e) => e.includes('sondan')));
check('biçim denetçisi: 3. sınıfta D şıkkı, uzun kart, "kolay" sözü, bilinmeyen şekil, geniş tablo, listede olmayan ön bilgi konusu, ön bilgisiz anlatım',
  errs({ cards: good.cards.map((c, i) => (i === 0 ? { ...c, ask: { ...choice, choices: { A: 'a', B: 'b', C: 'c', D: 'd' } } } : c)) }).length > 0
  && errs({ cards: good.cards.map((c, i) => (i === 3 ? { text: 'x'.repeat(321) } : c)) }).length > 0
  && errs({ cards: good.cards.map((c, i) => (i === 3 ? { text: 'Bu çok kolay.' } : c)) }).length > 0
  && errs({ cards: good.cards.map((c, i) => (i === 3 ? { text: 'Bu basit bir iş.' } : c)) }).length > 0
  // "basit kesir" terimdir, "kolaylaştırmak" başka sözcüktür: ikisi de serbest.
  && errs({ cards: good.cards.map((c, i) => (i === 3 ? { text: 'Payı paydasından küçük kesre basit kesir deriz. İşi kolaylaştırmak için böleriz.', extra: true, fig: good.cards[3].fig } : c)) }).length === 0
  && errs({ cards: good.cards.map((c, i) => (i === 3 ? { text: 'a', fig: { type: 'resim' } } : c)) }).length > 0
  && errs({ cards: good.cards.map((c, i) => (i === 3 ? { text: 'a', fig: { type: 'table', head: ['1', '2', '3', '4', '5'], rows: [] } } : c)) }).length > 0
  && errs({ pre: [{ ...good.pre[0], topic_id: 'g2.yok.konu' }] }).length > 0 && errs({ pre: [] }).length > 0
  && lessonErrors({ ...good, topic_id: 'g4.matematik.kesirler' }, null).some((e) => e.includes('ön bilgi')));

const noExtra = good.cards.map(({ extra, ...c }) => c);
check('biçim denetçisi: ayrıntı kartı yok ya da çok, ilk ya da son kart ayrıntı, kısa yolda üçten az soru, "extra": false yazılmış',
  errs({ cards: noExtra }).some((e) => e.includes('ayrıntı kartı')) && errs({ cards: noExtra.map((c, i) => (i >= 1 && i <= 5 ? { ...c, extra: true } : c)) }).length > 0
  && errs({ cards: good.cards.map((c, i) => (i === 0 ? { ...c, extra: true } : c)) }).some((e) => e.includes('ilk ve son'))
  && errs({ cards: good.cards.map((c, i) => (i === 7 ? { ...c, extra: true } : c)) }).some((e) => e.includes('ilk ve son'))
  && errs({ cards: good.cards.map((c, i) => (i === 2 || i === 4 ? { ...c, extra: true } : i === 3 || i === 5 ? { text: c.text } : c)) }).some((e) => e.includes('kısa yolda'))
  && errs({ cards: good.cards.map((c, i) => (i === 1 ? { ...c, extra: false } : c)) }).some((e) => e.includes('yalnızca true')));

const mathGood = { ...good, topic_id: 'g4.matematik.kesirler', pre: [{ ...good.pre[0], fig: { type: 'pie', parts: 2, taken: 1 } }, { ...good.pre[0], fig: { type: 'fraction', bars: [{ parts: 4, filled: 1 }] } }],
  cards: good.cards.map((c, i) => ({ ...c, ...(c.ask?.kind === 'choice' ? { ask: { ...c.ask, choices: { A: 'taş', B: 'süt', C: 'kalem', D: 'cam' } } } : {}),
    ...(i === 1 ? { fig: { type: 'grid', rows: 2, cols: 3, filled: 4 } } : i === 4 ? { fig: { type: 'fraction', bars: [{ parts: 3, filled: 2 }] } } : {}) })) };
check('biçim denetçisi, görsellik: şekli az anlatım, aynı şeklin yinelenmesi, matematikte tabloyla yetinme ve şekilsiz ön bilgi yakalanır; ön bilgi anlatımı uygulamanın başlığını yinelemez; iyi matematik anlatımı geçer',
  errs({ cards: good.cards.map(({ fig, ...c }) => c) }).some((e) => e.includes('şekilli kart'))
  && errs({ cards: good.cards.map((c, i) => (i === 5 ? { ...c, fig: good.cards[3].fig } : c)) }).some((e) => e.includes('aynı şekil'))
  && lessonErrors(mathGood, null).length === 0
  && lessonErrors({ ...mathGood, cards: mathGood.cards.map((c, i) => (i === 1 ? { ...c, fig: { type: 'table', head: ['a'], rows: [['b']] } } : c)) }, null).some((e) => e.includes('çizimli kart'))
  && lessonErrors({ ...mathGood, pre: mathGood.pre.map(({ fig, ...p }) => p) }, null).some((e) => e.includes('ön bilgi anlatımı şekil'))
  && errs({ pre: [{ ...good.pre[0], brush: 'Buradan başlayalım. Madde yer kaplar.' }] }).some((e) => e.includes('başlığını')), lessonErrors(mathGood, null).join(' | '));

check('denetçi: şekildeki yazı çizimde kesiliyorsa yakalar ("50 + 50 = 100" → "50 + 50 = 10"); sığan yazıda susar',
  figCut({ type: 'bars', rows: [{ label: '50 + 50 = 100', parts: [{ size: 50, text: '50' }, { size: 50, text: '50' }] }] }).includes('50 + 50 = 100')
  && figCut({ type: 'bars', rows: [{ label: '100', parts: [{ size: 50, text: '50' }, { size: 50, text: '50' }] }] }).length === 0
  && figCut({ type: 'pie', parts: 4, taken: 1, label: '4 dilimden 1 dilim' }).length === 0);

process.exit(fails ? 1 : 0);
