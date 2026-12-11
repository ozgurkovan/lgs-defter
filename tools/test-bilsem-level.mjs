// BİLSEM zor seviye kuralı (bilsemHardTopics, bilsemTier): node tools/test-bilsem-level.mjs
// Velinin gözlemi, 2026-12-08: "çok kolay olduğunu söylüyor". Bir konuda son 6 cevabın en az 5'i doğru ve ortanca süre
// 30 saniyeyi geçmiyorsa o konudan zor sorular gelir; zorlanınca konu kendiliğinden kolay seviyeye döner.
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const app = readFileSync(join(root, 'docs', 'app.js'), 'utf8');
const a = app.indexOf('/* BİLSEM zor seviye: saf kısım */'), b = app.indexOf('/* BİLSEM zor seviye: son */');
if (a < 0 || b < 0) throw new Error('bölüm bulunamadı');
const { bilsemHardTopics, bilsemTier, bilsemIsMemory, BILSEM_MEMORY_SECONDS } = new Function(app.slice(a, b) + '\nreturn { bilsemHardTopics, bilsemTier, bilsemIsMemory, BILSEM_MEMORY_SECONDS };')();

let fails = 0;
const check = (label, cond, info) => { if (!cond) fails++; console.log(`${cond ? 'OK  ' : 'FAIL'} ${label}${info ? '  ' + info : ''}`); };
// rows('t', 'DDDYDD', 12): en yeni cevap başta; D doğru, Y yanlış.
const rows = (topic, marks, sec, day = '2026-12-07') => [...marks].map((m, i) => ({ topic_id: topic, correct: m === 'D', duration_sec: Array.isArray(sec) ? sec[i] : sec, answered_at: `${day}T20:${String(59 - i).padStart(2, '0')}:00` }));
const hard = (r) => [...bilsemHardTopics(r)].sort().join(',');

check('6 cevabın 6\'sı doğru ve hızlı: konu zor seviyede', hard(rows('a', 'DDDDDD', 12)) === 'a');
check('6 cevabın 5\'i doğru ve hızlı: konu zor seviyede', hard(rows('a', 'DDYDDD', 12)) === 'a');
check('6 cevabın 4\'ü doğru: kolay seviyede kalır', hard(rows('a', 'DYDDYD', 12)) === '');
check('5 cevap var (6\'dan az): henüz karar verilmez', hard(rows('a', 'DDDDD', 8)) === '');
check('hepsi doğru ama yavaş (ortanca 46 sn): kolay seviyede kalır', hard(rows('a', 'DDDDDD', [78, 50, 46, 46, 40, 20])) === '');
check('ortanca tam 30 sn: zor seviyede', hard(rows('a', 'DDDDDD', [10, 20, 30, 30, 60, 90])) === 'a');
check('yalnızca son 6 cevaba bakılır: eski yanlışlar engel olmaz', hard([...rows('a', 'DDDDDD', 10), ...rows('a', 'YYYYYY', 10, '2026-12-01')]) === 'a');
check('zor sorularda zorlanınca konu kolay seviyeye döner', hard([...rows('a', 'YDYDDY', 40, '2026-12-08'), ...rows('a', 'DDDDDD', 10)]) === '');
check('konular ayrı ayrı değerlendirilir', hard([...rows('a', 'DDDDDD', 10), ...rows('b', 'DYYDDD', 10), ...rows('c', 'DDDDDD', 9)]) === 'a,c');
check('boş ya da eksik veri hata vermez', hard([]) === '' && hard(null) === '');

const pool = [{ id: 1, styles: ['gorsel'] }, { id: 2, styles: ['gorsel', 'zor'] }, { id: 3, styles: ['islem'] }, { id: 4, styles: ['zor', 'islem'] }, { id: 5 }];
const ids = (list) => list.map((p) => p.id).join(',');
check('zor seviyedeki konuda yalnızca zor sorular gelir', ids(bilsemTier(pool, true)) === '2,4');
check('kolay seviyedeki konuda zor soru gelmez', ids(bilsemTier(pool, false)) === '1,3,5');
check('zor soru kalmadıysa eldeki sorular gelir', ids(bilsemTier([pool[0], pool[2]], true)) === '1,3');
check('kolay soru kalmadıysa eldeki sorular gelir', ids(bilsemTier([pool[1], pool[3]], false)) === '2,4');
check('sıra bozulmaz', ids(bilsemTier([pool[3], pool[0], pool[1]], true)) === '4,2');

// Görsel hafıza (2026-12-08): tarzında 'hafiza' olan görselli soruda şekiller 10 saniye gösterilir, sonra kaybolur.
check('hafıza sorusu: tarzı hafiza ve görseli olan soru; bakma süresi 10 saniye',
  bilsemIsMemory({ image_path: 'a.svg', styles: ['gorsel', 'hafiza'] }) === true && BILSEM_MEMORY_SECONDS === 10);
check('hafıza sorusu değil: görseli olmayan, tarzı başka olan ya da boş soru',
  !bilsemIsMemory({ styles: ['hafiza'] }) && !bilsemIsMemory({ image_path: 'a.svg', styles: ['gorsel'] }) && !bilsemIsMemory({ image_path: 'a.svg' }) && !bilsemIsMemory(null));
check('hafıza ekranı: görsel gizlenir, soru ve şıklar sonra gelir, süre o andan sayılır, cevaptan sonra görsel geri gelir',
  /qImg\.hidden = true;/.test(app) && /startedAt = Date\.now\(\); \/\/ süre, soru göründüğü andan sayılır/.test(app) && /if \(memory && qImg\) \{ qImg\.hidden = false;/.test(app));
check('yeni BİLSEM konuları: BİLSEM açık çocukta ana sayfa açılırken takibe alınır (oturumda bir kez)',
  /if \(p && bilsemPerDay\(p\) > 0\) \{/.test(app) && /if \(state\.bilsemSynced !== p\.id\) \{\s+synced = bilsemActivate\(p\)\.then\(\(n\) => \{ state\.bilsemSynced = p\.id; return n > 0; \}/.test(app));
check('yeni BİLSEM konusu açıldıysa ana sayfanın okumaları yeniden yapılır (önden okunan maddeler eskimiştir)',
  /if \(changed\) \{\s+reads = homeReads\(p\?\.grade\);/.test(app) && /return woken \+ fresh\.length;/.test(app));

process.exit(fails ? 1 : 0);
