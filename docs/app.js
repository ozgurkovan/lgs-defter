/* LGS Defter: öğrenci ve veli uygulaması.
   Veriler Supabase'de; fotoğrafları saatlik görev (Claude) işler.
   Tekrar takvimi bu dosyada hesaplanır (gradeItem). */
'use strict';

// Şifre sıfırlama bağlantısıyla mı gelindi? (İstemci adresteki bilgiyi okuyup sildiği için önce bakılır.)
const cameForRecovery = /type=recovery/.test(location.hash) || /type=recovery/.test(location.search);

const sb = window.supabase.createClient(window.CONFIG.url, window.CONFIG.anonKey, {
  auth: { persistSession: true, autoRefreshToken: true },
});

// ---------------------------------------------------------------- sabitler

// sec: soru başına en fazla süre. LGS'de sözel oturum 50 soru / 75 dk, sayısal oturum 40 soru / 80 dk.
// Oturum süresi derslere bölündü: Türkçe 40 + İnkılap 12,5 + Din 10 + İngilizce 12,5 = 75 dk;
// Matematik 50 + Fen 30 = 80 dk.
const SUBJECTS = {
  turkce: { name: 'Türkçe', coef: 4, sec: 120 },
  matematik: { name: 'Matematik', coef: 4, sec: 150 },
  fen: { name: 'Fen Bilimleri', coef: 4, sec: 90 },
  inkilap: { name: 'İnkılap Tarihi', coef: 1, sec: 75 },
  din: { name: 'Din Kültürü', coef: 1, sec: 60 },
  ingilizce: { name: 'İngilizce', coef: 1, sec: 75 },
  // İlkokul dersleri (LGS'de yok).
  hayat: { name: 'Hayat Bilgisi', coef: 1, sec: 90 },
  sosyal: { name: 'Sosyal Bilgiler', coef: 1, sec: 90 },
  // ABD (velinin isteği, 2026-11-10): İngilizce Dil Sanatları; okuma parçalı sorular uzun okunur. Ekranda zaten İngilizce.
  ela: { name: 'English Language Arts', coef: 1, sec: 120 },
  // BİLSEM alıştırmaları (velinin isteği, 2026-12-07: "Bilsem alıştırma bölümü… veli portalından açılıp kapatılabilecek").
  // Okul dersi değil: veli Günlük plan'dan açar (bilsemPerDay), konuları 'tr-bilsem' kümesindedir. Sınavda soru başına ~1 dk.
  bilsem: { name: 'BİLSEM', coef: 1, sec: 60 },
  // Fransa (2026-12-24): ana dil dersi. Öbür dersler ortak anahtarlarla gelir; ekrandaki adları Fransızca katmandan.
  francais: { name: 'Français', coef: 1, sec: 120 },
};
const maxSeconds = (subject) => SUBJECTS[subject]?.sec || 90;
// LGS kitapçık sırası: sözel oturum Türkçe, İnkılap, Din, İngilizce; sayısal oturum Matematik, Fen.
// İlkokul dersleri sonda (öğretmen ders seçimi gibi genel listeler için).
const SUBJECT_ORDER = ['turkce', 'inkilap', 'din', 'ingilizce', 'matematik', 'fen', 'hayat', 'sosyal', 'ela', 'francais'];
const LGS_SUBJECTS = SUBJECT_ORDER.slice(0, 6);

// Sınıfa göre dersler. 8. sınıf LGS'ye hazırlanır; küçük sınıflar sadece pratik yapar.
// extra_grades: veli bir üst sınıfın konularını da açabilir (3. sınıftaki çocuğa 4. sınıf konuları).
const GRADE_SUBJECTS = {
  1: ['turkce', 'matematik', 'hayat', 'ingilizce'],
  2: ['turkce', 'matematik', 'hayat', 'ingilizce'],
  3: ['turkce', 'matematik', 'hayat', 'fen', 'ingilizce'],
  4: ['turkce', 'matematik', 'fen', 'sosyal', 'ingilizce', 'din'],
};
const PRIMARY_ORDER = ['turkce', 'matematik', 'hayat', 'fen', 'sosyal', 'ingilizce', 'din'];
// ABD müfredatı (velinin isteği, 2026-11-10): İngilizce Dil Sanatları ('ela'), Matematik, Fen ('fen', ekranda Science) ve
// Sosyal ('sosyal', ekranda Social Studies). Yabancı dil (İngilizce kelime kartları) ABD'de yok.
// Müfredat (velinin isteği, 2026-11-09): ülke koduyla başlayan kimlik; 'tr' Türkiye (MEB), ileride 'us-pa' gibi. Konular
// sınıfın yanında müfredata göre de seçilir (başka ülkenin aynı sınıftaki konuları karışmasın). LGS'ye özgü her şey
// (dersler, sayaç, denemeler, seyrek konu ayarı) yalnızca Türkiye müfredatındaki 8. sınıf içindir.
const studentCurriculum = (p) => p?.curriculum || 'tr';
// Müfredat aileleri (supabase/curricula.sql, 2026-12-05): eyaletlerin ortak konuları paylaşılır. Öğrencinin konuları kendi
// müfredatından ve onun kullandığı ortak kümelerden gelir (us-pa: us-math, us-ela, us-sci; sosyal bilgiler eyaletin kendisinindir). Liste girişte bir kez
// okunur; okunamazsa yalnızca kendi müfredatı kullanılır.
let CURRICULA = {};
let CURRICULA_OPEN = [['tr', 'Türkiye']]; // kayıt olunabilen müfredatlar (davet kodu bunlardan biriyle açılır)
const curriculumSet = (p) => { const c = studentCurriculum(p); return [c, ...(CURRICULA[c] || []).filter((x) => x !== c), ...(bilsemPerDay(p) ? ['tr-bilsem'] : [])]; };
async function loadCurricula() {
  try {
    const { data, error } = await sb.from('curricula').select('id, name, includes, signup').order('name');
    if (!error && data) {
      CURRICULA = Object.fromEntries(data.map((r) => [r.id, r.includes || []]));
      const open = data.filter((r) => r.signup).map((r) => [r.id, r.name]);
      if (open.length) CURRICULA_OPEN = [...open.filter((o) => o[0] === 'tr'), ...open.filter((o) => o[0] !== 'tr')];
    }
  } catch (e) { /* tablo okunamadı: yalnızca kendi müfredatı */ }
}
const isLgsStudent = (p) => studentCurriculum(p) === 'tr' && (p?.grade == null || p.grade >= 8);
const studentGrades = (p) => [...new Set([p?.grade ?? 8, ...(p?.extra_grades || [])])];
// Anaokulu (ABD "Kindergarten") sınıf 0'dır ve yalnızca ABD müfredatlarında seçilir (supabase/kindergarten.sql, 2026-12-18).
// Sınıf 0 "sınıf yok" sayılmasın diye sınıf okunurken || yerine ?? kullanılır.
const gradeName = (g) => (Number(g) === 0 ? 'Anaokulu' : `${g}. sınıf`);
// Fransa'da konular CE1'den (2) terminale'e (12) kadar hazır (2026-12-24); CP yok.
const gradeChoices = (cur) => (String(cur || 'tr').startsWith('us') ? [0, 1, 2, 3, 4, 5, 6, 7, 8] : cur === 'fr' ? [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] : [1, 2, 3, 4, 5, 6, 7, 8]);
const gradeMax = (cur) => gradeChoices(cur).at(-1);
const US_SUBJECTS = ['ela', 'matematik', 'fen', 'sosyal'];
// Terminale'de Fransızca dersi yok; yerini felsefe alır ve o 'sosyal' içindedir.
const FR_SUBJECTS = ['francais', 'matematik', 'fen', 'sosyal', 'ingilizce'];
const isTrStudent = (p) => studentCurriculum(p) === 'tr';
// BİLSEM alıştırmaları: Türkiye'de 1-3. sınıfta (tanılamaya bu sınıflar girer), veli açtıysa. Günlük soru sayısı
// daily_by_subject.bilsem'de durur (0 ya da yok = kapalı; öğrenci değiştiremez). Açıkken 'bilsem' çocuğun derslerinden biri
// gibi davranır: günlük hakkı, konu tekrarı, hata tekrarı, rapor. Kapatınca hiçbir şey silinmez, yalnızca soru gelmez.
const BILSEM_MAX = 120;
const bilsemAllowed = (p) => studentCurriculum(p) === 'tr' && (p?.grade ?? 8) <= 3;
// Sözlü çalışma: BİLSEM açıkken velinin ayrıca açtığı bölüm (profiles.bilsem_oral; oral.js). Öğrenci değiştiremez.
const oralOn = (p) => bilsemPerDay(p) > 0 && p?.bilsem_oral === true;
const bilsemPerDay = (p) => (bilsemAllowed(p) ? Math.min(BILSEM_MAX, Math.max(0, Math.round(+p?.daily_by_subject?.bilsem || 0))) : 0);
/* BİLSEM zor seviye: saf kısım */
// Velinin gözlemi, 2026-12-08: "çok kolay olduğunu söylüyor" (ilk gün 56 sorunun 52'si doğru, soru başına ortanca 12 sn).
// Tarzında 'zor' olan BİLSEM soruları (tools/bilsem-gen.mjs --hard) yalnızca o konuda hazır olan çocuğa gelir: konudaki son
// 6 cevabın en az 5'i doğru ve ortanca süresi 30 saniyeyi geçmiyorsa konu zor seviyededir. Zor sorularda zorlanırsa aynı
// kural konuyu kendiliğinden kolay seviyeye döndürür. rows: { topic_id, correct, duration_sec, answered_at }.
const BILSEM_HARD_LAST = 6, BILSEM_HARD_RIGHT = 5, BILSEM_HARD_SECONDS = 30;
function bilsemHardTopics(rows) {
  const by = new Map();
  for (const r of [...(rows || [])].sort((a, b) => (a.answered_at < b.answered_at ? 1 : a.answered_at > b.answered_at ? -1 : 0))) {
    const list = by.get(r.topic_id) || [];
    if (list.length < BILSEM_HARD_LAST) { list.push(r); by.set(r.topic_id, list); }
  }
  const hard = new Set();
  for (const [topic, list] of by) {
    if (list.length < BILSEM_HARD_LAST) continue;
    const secs = list.map((r) => +r.duration_sec || 0).sort((a, b) => a - b), mid = secs.length / 2;
    const median = (secs[mid - 1] + secs[mid]) / 2;
    if (list.filter((r) => r.correct).length >= BILSEM_HARD_RIGHT && median <= BILSEM_HARD_SECONDS) hard.add(topic);
  }
  return hard;
}
// Konunun aday soruları: zor seviyedeki konuda yalnızca zor sorular, değilse yalnızca kolaylar; o türden soru kalmadıysa eldekiler.
function bilsemTier(cands, hard) {
  const want = cands.filter((p) => (p.styles || []).includes('zor') === !!hard);
  return want.length ? want : cands;
}
// Görsel hafıza (velinin anlatımı, 2026-12-08: "şekiller ve renklerini aklında tutturup diğer ekranda eksilenler hangisi,
// rengi neydi tarzında sorular oluyordu"). Tarzında 'hafiza' olan soruda görsel BILSEM_MEMORY_SECONDS saniye gösterilir,
// sonra kaybolur; soru ve şıklar ancak o zaman görünür, süre de o andan sayılır (showQuestion).
const BILSEM_MEMORY_SECONDS = 10;
const bilsemIsMemory = (qn) => !!qn?.image_path && (qn.styles || []).includes('hafiza');
/* BİLSEM zor seviye: son */
// Çocuğun zor seviyeye geçtiği BİLSEM konuları; okunamazsa boş (herkes kolay sorularla devam eder).
async function loadBilsemHard() {
  try {
    const rows = await q(sb.from('reviews').select('correct, duration_sec, answered_at, questions!inner(topic_id, subject)')
      .eq('student_id', sid()).eq('voided', false).eq('questions.subject', 'bilsem').order('answered_at', { ascending: false }).limit(600));
    return bilsemHardTopics(rows.map((r) => ({ topic_id: r.questions.topic_id, correct: r.correct, duration_sec: r.duration_sec, answered_at: r.answered_at })));
  } catch (e) { console.warn('BİLSEM seviyesi okunamadı', e); return new Set(); }
}
function studentSubjects(p) {
  if (typeof isUsCurriculum === 'function' && isUsCurriculum(p)) return US_SUBJECTS;
  if (studentCurriculum(p) === 'fr') return FR_SUBJECTS.filter((s) => s !== 'francais' || studentGrades(p).some((g) => g < 12));
  if (isLgsStudent(p)) return LGS_SUBJECTS;
  const set = new Set(studentGrades(p).flatMap((g) => GRADE_SUBJECTS[g] || ['turkce', 'matematik', 'fen', 'sosyal', 'ingilizce', 'din']));
  return [...PRIMARY_ORDER.filter((s) => set.has(s)), ...(bilsemPerDay(p) ? ['bilsem'] : [])];
}

// Günlük plan: derse göre günde en fazla kaç soru. Veli ayarlamadıysa 8. sınıfta günlük hedef LGS'deki
// soru ağırlığıyla bölünür (40 → Türkçe 9, İnkılap 4, Din 4, İngilizce 4, Matematik 10, Fen 9); küçük
// sınıflarda Türkçe ve Matematik ağır basar. Velinin planında olmayan bir ders (sonradan açılan üst
// sınıf dersi gibi) varsayılan payını alır.
const DEFAULT_PLAN = { turkce: 9, inkilap: 4, din: 4, ingilizce: 4, matematik: 10, fen: 9 };
const PRIMARY_WEIGHT = { turkce: 3, matematik: 3, fen: 2, hayat: 2, sosyal: 2, ingilizce: 1, din: 1, ela: 3, francais: 3 };
function dailyPlan(p) {
  const subjects = studentSubjects(p);
  const total = p?.daily_questions || 40;
  const weights = isLgsStudent(p) ? DEFAULT_PLAN : PRIMARY_WEIGHT;
  const sum = isLgsStudent(p) ? 40 : subjects.reduce((a, s) => a + (weights[s] || 1), 0);
  let plan;
  if (isLgsStudent(p)) {
    plan = Object.fromEntries(subjects.map((s) => [s, Math.round(total * weights[s] / sum)]));
  } else {
    // En büyük kalan yöntemi: paylar toplamı tam hedef olsun, her derse en az 1 soru.
    const raw = subjects.map((s) => [s, total * (weights[s] || 1) / sum]);
    plan = Object.fromEntries(raw.map(([s, x]) => [s, Math.max(1, Math.floor(x))]));
    let left = total - planTotal(plan);
    for (const [s] of [...raw].sort((a, b) => (b[1] % 1) - (a[1] % 1))) { if (left <= 0) break; plan[s]++; left--; }
  }
  for (const s of subjects) if (p?.daily_by_subject?.[s] !== undefined) plan[s] = Math.max(0, +p.daily_by_subject[s] || 0);
  if (plan.bilsem !== undefined) plan.bilsem = bilsemPerDay(p);
  return plan;
}
const planTotal = (plan) => Object.values(plan).reduce((n, v) => n + (v || 0), 0);

// Okul tatilleri (velinin isteği, 2026-11-16: "tatillerde soru sayısını artırmamız lazım… bu hafta için otomatik 2 kat"):
// tatil günlerinde günlük plan katlanır (velinin seçtiği kat; seçmediyse 2, 1 = kapalı; ders başına en fazla 60).
// Türkiye'de MEB 2026-2027 takvimi hazır (ara tatillerin ve yarıyılın çevresindeki hafta sonları dahil); veli kendi tatil
// günlerini de ekler (ABD'de ve Fransa'da okul takvimi bölgeye göre değiştiği için yalnızca velinin eklediği günler). Bronz fiyatları
// ve kahramanın ikramiyesi normal planla hesaplanır (feed.js dailyPlan'ı kullanır).
const HOLIDAYS_TR = [
  { from: '2026-11-14', to: '2026-11-22', name: '1. dönem ara tatili' },
  { from: '2027-01-23', to: '2027-02-07', name: 'Yarıyıl tatili' },
  { from: '2027-03-06', to: '2027-03-14', name: '2. dönem ara tatili' },
];
const HOLIDAY_FACTORS = [1, 1.5, 2, 3];
const holidayFactor = (p) => { const f = Number(p?.holiday_factor); return p?.holiday_factor != null && Number.isFinite(f) && f >= 1 ? Math.min(3, f) : 2; };
const holidayDay = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);
const holidayList = (p) => [...(isTrStudent(p) ? HOLIDAYS_TR : []),
  ...(Array.isArray(p?.holidays) ? p.holidays.filter((x) => x && holidayDay(x.from) && holidayDay(x.to) && x.from <= x.to) : [])];
const holidayOn = (p, day = localDate()) => holidayList(p).find((x) => x.from <= day && day <= x.to) || null;
// Bugünün planı: tatildeyse her dersin sayısı kat kadar. { plan, holiday, factor }
function dailyPlanToday(p, day = localDate()) {
  const plan = dailyPlan(p), holiday = holidayOn(p, day), factor = holidayFactor(p);
  if (!holiday || factor <= 1) return { plan, holiday: null, factor: 1 };
  return { plan: Object.fromEntries(Object.entries(plan).map(([s, n]) => [s, s === 'bilsem' ? n : Math.min(60, Math.round(n * factor))])), holiday, factor };
}
const fmtFactor = (f) => String(f).replace('.', LANG === 'en' ? '.' : ',');
// Toplamı derslere oranla dağıtır (en büyük kalan yöntemi; ders başına en fazla 60). base hep sıfırsa eşit dağıtır.
function planSplit(base, subjects, total) {
  const cap = 60;
  let left = Math.max(0, Math.min(Math.round(+total || 0), subjects.length * cap));
  const w = Object.fromEntries(subjects.map((s) => [s, Math.max(0, +base[s] || 0)]));
  const out = Object.fromEntries(subjects.map((s) => [s, 0]));
  let free = subjects.slice();
  const weightOf = () => { const ws = free.reduce((a, s) => a + w[s], 0); return ws ? (s) => w[s] / ws : () => 1 / free.length; };
  // Payı sınırı aşan dersler 60'ta durur, kalan diğerlerine aynı oranla dağılır.
  for (let changed = true; changed && free.length;) {
    changed = false;
    const share = weightOf();
    for (const s of free) if (left * share(s) >= cap) { out[s] = cap; left -= cap; changed = true; }
    free = free.filter((s) => out[s] < cap);
  }
  if (!free.length) return out;
  const share = weightOf();
  const raw = free.map((s) => ({ s, x: left * share(s) }));
  raw.forEach((r) => { out[r.s] = Math.floor(r.x); left -= out[r.s]; });
  raw.sort((x, y) => (y.x - Math.floor(y.x)) - (x.x - Math.floor(x.x)) || w[y.s] - w[x.s]);
  for (const r of raw) { if (left <= 0) break; out[r.s]++; left--; }
  return out;
}

// Hata takibi: 1 → 2 → 4 → 14 → 30 gün. Konu tekrarı: Fibonacci, 55'te sabitlenir.
const MISTAKE_LADDER = [1, 2, 4, 14, 30];
const TOPIC_LADDER = [1, 3, 5, 8, 13, 21, 34, 55];
const TOPIC_QUESTIONS_PER_REVIEW = 5;
const TOPIC_QUESTIONS_BUSY = 3; // yoğun günde (dersin tekrarları kalan hakkını aşınca) konu tekrarı kısalır
const TOPIC_PRACTICE_QUESTIONS = 10; // öğrencinin Konular sayfasından başlattığı konu çalışması
// Konu çalışması her konuda bu kadar görülmemiş soruyu günlük tekrarlara bırakır (konu tekrarı ve hata tekrarı yalnızca
// görülmemiş soru alır; saatlik görevin pool_needs'teki ilk hedefiyle aynı, iki konu tekrarına yeter).
const PRACTICE_KEEP_UNSEEN = 10;

const REASONS = [
  ['bilmiyordum', 'Konuyu bilmiyordum'],
  ['iki_sik', 'İki şık arasında kaldım'],
  ['yanlis_okudum', 'Soruyu yanlış okudum'],
  ['islem_hatasi', 'İşlem hatası yaptım'],
  ['sure_yetmedi', 'Süre yetmedi'],
  ['tahmin', 'Tahmin ettim'],
  ['hic_bakmadim', 'Hiç bakmadım'],
];
const REASON_GROUP = {
  bilmiyordum: 'konu', iki_sik: 'konu', tahmin: 'konu',
  yanlis_okudum: 'dikkat', islem_hatasi: 'dikkat',
  sure_yetmedi: 'sure', hic_bakmadim: 'sure',
};
const CAUSE_GROUP = { konu: 'konu', tahmin: 'konu', dikkat: 'dikkat', islem: 'dikkat', okuma: 'dikkat', kodlama: 'dikkat', sure: 'sure' };
const CAUSE_LABEL = {
  konu: 'Konu eksiği', tahmin: 'Bilmeden tahmin', dikkat: 'Dikkat', islem: 'İşlem hatası',
  okuma: 'Soruyu yanlış okuma', kodlama: 'Optiğe yanlış kodlama', sure: 'Süre',
};
const GROUP_LABEL = { konu: 'Konu eksiği', dikkat: 'Dikkat', sure: 'Süre' };
const GROUP_COLOR = { konu: 'var(--red)', dikkat: 'var(--amber)', sure: 'var(--accent)' };
const STYLE_LABEL = {
  grafik: 'Grafik', tablo: 'Tablo', oncullu: 'Öncüllü (I-II-III)', degildir: 'Olumsuz soru kökü',
  paragraf: 'Paragraf', islem: 'İşlem', deney: 'Deney', gorsel: 'Şekil / görsel', kavram: 'Kavram', zor: 'Zor seviye (BİLSEM)', hafiza: 'Görsel hafıza',
};
const CONFIDENCE_LEVELS = [[25, 'Tahmin ettim'], [50, 'Kararsızım'], [75, 'Büyük ölçüde eminim'], [100, 'Tamamen eminim']];
const FEEDBACK_KINDS = [
  ['cevap_yanlis', 'Cevap anahtarı yanlış'],
  ['soru_hatali', 'Soruda hata var'],
  ['anlasilmiyor', 'Soru anlaşılmıyor'],
  ['konu_disi', 'Bu konuyla ilgili değil'],
  ['cok_kolay', 'Çok kolay'],
  ['cok_zor', 'Çok zor'],
  ['diger', 'Başka bir şey'],
];
// Bu bildirimlerde soru sayılmaz ve havuzdan çekilir.
const DISPUTE_KINDS = new Set(['cevap_yanlis', 'soru_hatali', 'anlasilmiyor', 'konu_disi']);
const EXAM_KINDS =[['tam', 'Tam deneme'], ['brans', 'Branş denemesi'], ['okul', 'Okul sınavı']];
const TIME_NOTES = ['Süre yetti', 'Sözelde sıkıştım', 'Sayısalda sıkıştım', 'İkisinde de sıkıştım'];

// ---------------------------------------------------------------- yardımcılar

const app = document.getElementById('app');
// inRecovery: yeni şifre kaydedilene kadar uygulamanın başka hiçbir ekranı açılmaz.
const state = { user: null, profile: null, tab: 'home', session: null, inRecovery: cameForRecovery };

function h(tag, attrs, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else if (k === 'style') el.style.cssText = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat(Infinity)) {
    if (c === null || c === undefined || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

function localDate(d = new Date()) {
  const z = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`;
}
function parseDay(day) {
  const [y, m, d] = day.slice(0, 10).split('-').map(Number);
  return new Date(y, m - 1, d);
}
function addDays(day, n) {
  const d = parseDay(day);
  d.setDate(d.getDate() + n);
  return localDate(d);
}
function daysBetween(a, b) {
  const p = (s) => { const [y, m, d] = s.split('-').map(Number); return Date.UTC(y, m - 1, d); };
  return Math.round((p(b) - p(a)) / 86400000);
}
function fmtDate(day) {
  if (!day) return '';
  return parseDay(day).toLocaleDateString(LOCALE, { day: 'numeric', month: 'long' });
}
function fmtDuration(sec) {
  const m = Math.floor(sec / 60), s = sec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}
/* Giriş hatalarını ayırt eder: internet kopunca ekranda "şifre yanlış" yazmasın.
   Bağlantı hatası supabase-js'te AuthRetryableFetchError olarak gelir (status 0; sunucu hatasında 5xx). */
function isNetworkError(error) {
  return !navigator.onLine || error?.name === 'AuthRetryableFetchError' || /failed to fetch|network|load failed/i.test(error?.message || '');
}
function authErrorText(error, wrongText = 'Bilgiler hatalı.') {
  if (isNetworkError(error)) {
    return !navigator.onLine || !error?.status
      ? 'İnternet bağlantısı yok gibi görünüyor. Bağlantını kontrol edip tekrar dene.'
      : 'Sunucuya şu an ulaşılamıyor. Biraz sonra tekrar dene.';
  }
  if (error?.status === 429) return 'Çok fazla deneme oldu. Birkaç dakika bekleyip tekrar dene.';
  if (error?.code === 'invalid_credentials' || /invalid login credentials/i.test(error?.message || '')) return wrongText;
  return 'Giriş yapılamadı, biraz sonra tekrar dene.';
}

// Türkçe eklerde son ünlü: ince (e, i, ö, ü) mi, kalın mı; yuvarlak mı.
const lastVowel = (s) => [...s.toLocaleLowerCase('tr')].filter((ch) => 'aeıioöuü'.includes(ch)).pop() || 'e';
// Sevgi hitabı: Mert → Mertçiğim, Can → Cancığım, Ayla → Aylacığım, Umut → Umutçuğum.
function endearing(name) {
  if (LANG !== 'tr') return name;
  const last = name.toLocaleLowerCase('tr').slice(-1);
  const c = 'çfhkpsşt'.includes(last) ? 'ç' : 'c';
  return name + c + { a: 'ığım', ı: 'ığım', e: 'iğim', i: 'iğim', o: 'uğum', u: 'uğum', ö: 'üğüm', ü: 'üğüm' }[lastVowel(name)];
}
// Yönelme eki: Mert'e, Can'a, Ayla'ya.
function toName(name) {
  if (LANG !== 'tr') return name;
  const endsVowel = 'aeıioöuü'.includes(name.toLocaleLowerCase('tr').slice(-1));
  return `${name}'${endsVowel ? 'y' : ''}${'eiöü'.includes(lastVowel(name)) ? 'e' : 'a'}`;
}
// Ana sayfada bazen (aşağı yukarı üç girişte bir) saate göre selam yerine şakacı bir selam.
function playfulGreeting(name) {
  const n = (name || '').split(' ')[0];
  if (!n || Math.random() > 0.35) return null;
  const en = i18nContent('PLAYFUL', null);
  if (en) return en[Math.floor(Math.random() * en.length)].replace('{name}', n);
  const list = [`${endearing(n)}, napıyon?`, `Selam ${n}! Bugün de döktürüyoruz.`, 'Hoş geldin şampiyon!',
    `${endearing(n)}, hazır mısın?`, `Merhaba ${n}, beyin ısındı mı?`];
  return list[Math.floor(Math.random() * list.length)];
}

function youtubeSearch(topic) {
  const grade = state.student?.grade ?? 8;
  if (LANG === 'en') return 'https://www.youtube.com/results?search_query=' + encodeURIComponent(grade === 0 ? `kindergarten math ${topic || ''} lesson` : `grade ${grade} math ${topic || ''} lesson`);
  if (LANG === 'fr') return 'https://www.youtube.com/results?search_query=' + encodeURIComponent(`${topic || ''} cours ${frGrade(grade)}`.trim());
  return 'https://www.youtube.com/results?search_query=' + encodeURIComponent(`${grade >= 8 ? 'LGS ' : ''}${grade}. sınıf ${topic || ''} konu anlatımı`);
}
function subjTag(subject, text) {
  return h('span', { class: 'tag', style: `--subj: var(--c-${subject})` }, text || SUBJECTS[subject]?.name || subject);
}
function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
function toast(msg) {
  const t = h('div', { class: 'toast', role: 'status' }, msg);
  document.body.append(t);
  setTimeout(() => t.remove(), 2600);
}
// replaceChildren boş değerleri "null" yazısı olarak basar; bu yardımcı onları atlar.
function fill(el, ...nodes) {
  el.replaceChildren(...nodes.flat(Infinity).filter((n) => n !== null && n !== undefined && n !== false));
  return el;
}

function render(...nodes) {
  // Soru çözerken dikkat dağılmasın diye üst çubuk ve menü gizlenir.
  // "← Geri" ilk sayfa dışında her sayfada; tarayıcının geri tuşuyla aynı işi yapar.
  const canBack = navDepth() > 0 || state.tab !== rootTab();
  const bar = state.profile && !state.session && !state.exam
    ? h('div', { class: 'topbar' },
        h('span', { class: 'topbar-left' }, brandMark(canBack), canBack ? h('button', { class: 'ghost small back', onclick: goBack }, '← Geri') : null),
        studentSwitcher(),
        h('button', { class: 'ghost small', onclick: signOut }, 'Çıkış yap'))
    : null;
  if (typeof inkReset === 'function') inkReset(); // karalama kâğıdı (draw.js; app.js'ten sonra yüklenir)
  fill(app, bar, ...nodes);
  renderTabs();
}
// Üst çubuktaki logo ve ad (velinin isteği, 2026-11-17: "güzel bir logomuz olsa… app'e yerleştirsek"): ilk sayfada simge ve
// ad, "← Geri" görünen sayfalarda yalnızca simge (iconOnly). Simge docs/logo.svg ile aynı çizim: halkanın eksik parçası sarı
// parçayla tamamlanıyor.
const BRAND_SVG = '<svg viewBox="0 0 512 512" aria-hidden="true"><rect width="512" height="512" rx="112" fill="#2448b8"/>'
  + '<circle cx="256" cy="256" r="130" fill="none" stroke="#fffdf7" stroke-width="64" stroke-dasharray="650 166.8"/>'
  + '<circle cx="256" cy="256" r="130" fill="none" stroke="#ffc531" stroke-width="64" stroke-dasharray="130 686.8" stroke-dashoffset="-668.4" transform="translate(14 -14)"/></svg>';
function brandMark(iconOnly) {
  const el = h('span', { class: 'brand', translate: 'no', 'aria-label': 'telafio' });
  el.innerHTML = BRAND_SVG + (iconOnly ? '' : '<span>telafio</span>');
  return el;
}
// Seçili öğrenci: öğrencinin kendisi ya da velinin baktığı çocuk.
// earlySid: girişte profil okunurken ana sayfanın okumaları önden başlatılır (homeEarly); o an öğrenci henüz seçili değildir.
const sid = () => state.student?.id ?? state.earlySid;
// Seçili öğrencide görülebilen dersler (öğretmen için kısıtlı olabilir; veritabanı da aynı kısıtı uygular).
const visibleSubjects = () => {
  const allowed = state.profile?.role === 'teacher' ? state.subjectsFor?.[sid()] : null;
  const mine = studentSubjects(state.student);
  return allowed ? mine.filter((s) => allowed.includes(s)) : mine;
};

function studentSwitcher() {
  const me = state.profile;
  if (me.role === 'student' || (state.students || []).length < 2) {
    return h('span', { class: 'small muted' }, me.role !== 'student' && state.student
      ? `${me.display_name || ''} · ${state.student.display_name}` : me.display_name || '');
  }
  const pick = async (id) => {
    state.student = state.students.find((s) => s.id === id);
    try { localStorage.setItem('defter.student', state.student.id); } catch (err) { /* önemli değil */ }
    await planInfo(true); // çocuğun planı: sekmeler ve kahraman buna bakar (plan.js)
    go(state.tab);
  };
  return h('select', { id: 'student-switch', class: 'switch', 'aria-label': 'Hangi çocuk', onchange: (e) => {
    const id = e.target.value;
    if (!confirmLeave(() => pick(id))) { e.target.value = sid(); return; }
    pick(id);
  } }, state.students.map((s) => h('option', { value: s.id, selected: s.id === sid() }, s.grade === 0 ? `${s.display_name} · Anaokulu` : `${s.display_name} · ${s.grade}. sınıf`)));
}

function loading(msg = 'Yükleniyor…') {
  render(h('p', { class: 'boot' }, msg));
}
function failBox(err) {
  console.error(err);
  return h('div', { class: 'card' },
    h('p', { class: 'error' }, 'Bir şey ters gitti.'),
    h('p', { class: 'small muted' }, (err && err.message) || String(err)),
    h('button', { onclick: () => go(state.tab) }, 'Tekrar dene'));
}
/* Sorgu sayfaları: sorgunun sonucu (bütün satırlar)
   Supabase bir istekte en çok SB_PAGE satır verir (projenin ayarı). Bir öğrencinin bütün cevapları gibi büyüyen okumalar bu
   sınırı geçince eksik geliyordu: çözdüğü sorular görülmemiş sayılır, altın ve güç yanlış hesaplanırdı (2026-11-09). Sonuç
   tam SB_PAGE satırsa sorgu birincil anahtara göre sıralanır (sayfalar çakışmasın, satır atlanmasın) ve baştan, sayfa sayfa
   okunur. Yalnızca okuma sorgularında (GET) ve kendi sınırı (limit) olmayanlarda; yazma ve rpc çağrıları yinelenmez. */
const SB_PAGE = 1000;
// Birincil anahtarı "id" olmayan tablolar.
const SB_KEYS = { exam_results: ['exam_id', 'subject'], family_links: ['parent_id', 'student_id'], topic_status: ['student_id', 'topic_id'],
  word_progress: ['student_id', 'word'] };
const sbCapped = (b, data) => Array.isArray(data) && data.length === SB_PAGE && b?.method === 'GET' && typeof b.range === 'function'
  && typeof b.order === 'function' && !!b.url?.searchParams && !b.url.searchParams.has('limit');
async function q(promise) {
  const { data, error } = await promise;
  if (error) throw error;
  if (!sbCapped(promise, data)) return data;
  for (const key of SB_KEYS[promise.url.pathname.split('/').pop()] || ['id']) promise.order(key);
  const rows = [];
  for (let from = 0; ; from += SB_PAGE) {
    const page = await promise.range(from, from + SB_PAGE - 1);
    // Sayfalar okunamazsa eldeki ilk SB_PAGE satırla devam edilir (sayfa hiç açılmamaktan iyidir).
    if (page.error || !Array.isArray(page.data)) { console.warn('Sayfalı okuma yarım kaldı', page.error); return data; }
    rows.push(...page.data);
    if (page.data.length < SB_PAGE) return rows;
  }
}
/* Sorgu sayfaları: son */

/* Soru havuzu: seçim için hafif okuma, seçilenler için tam okuma
   Ana sayfa günün sorularını seçmek için çocuğun konularındaki bütün soruları okur. Kök, şıklar ve çözümle birlikte okununca
   4. sınıfta 2000'den fazla soru her açılışta 1000'lik sayfalarla art arda iniyordu (velinin gözlemi, 2026-12-09: "neden çok
   geç yükleniyor?"; ölçüm: açılışın 2 saniyesi). Seçim yalnızca POOL_LIGHT sütunlarına bakar; konular gruplara bölünür ve
   gruplar aynı anda okunur. Seçilen soruların tam hali ayrıca okunur (poolFill); seçim kuralları değişmedi.
   Gerçek çocukta açılış yine 7 saniyeydi (veli, 2026-12-11): binden fazla cevabı olan çocukta "gördüğü sorular" okuması
   ve soru sayısı çok olan konular (BİLSEM) 1000'lik sayfalarla art arda, üstelik hata, konu ve ek çalışma için üç kez
   okunuyordu. pagesAtOnce: ilk sayfa toplam sayıyı getirir, kalan sayfalar aynı anda istenir. Ana sayfa ortak okumaları
   bir kez yapar (homeShared) ve birbirini beklemeyen sorguları aynı anda başlatır. */
const POOL_LIGHT = 'id, topic_id, subject, styles, variant_of, variant_of_exam, book_id';
const POOL_FULL = 'id, topic_id, subject, styles, target_seconds, stem, image_path, choices, answer, hint, solution, variant_of, variant_of_exam, book_id, source_note';
const POOL_TOPICS = 5; // bir istekteki konu sayısı
// make(count): her çağrıda yeni bir sorgu kurar (count: toplam sayı da istensin mi); sıra id'ye göre.
async function pagesAtOnce(make) {
  const page = (from) => make(from === 0).order('id').range(from, from + SB_PAGE - 1);
  const first = await page(0);
  if (first.error) throw first.error;
  const rows = [...first.data];
  if (first.data.length < SB_PAGE) return rows;
  if (first.count == null) { // toplam sayı gelmediyse sırayla
    for (let from = SB_PAGE; ; from += SB_PAGE) {
      const next = await page(from);
      if (next.error) throw next.error;
      rows.push(...next.data);
      if (next.data.length < SB_PAGE) return rows;
    }
  }
  const starts = [];
  for (let from = SB_PAGE; from < first.count; from += SB_PAGE) starts.push(from);
  for (const next of await Promise.all(starts.map(page))) {
    if (next.error) throw next.error;
    rows.push(...next.data);
  }
  return rows;
}
/* Çok sorulu konular (BİLSEM: sorular üreteçle yazılır, konu başına yüzlerce): hepsi değil, rastgele bir dilimi okunur.
   BİLSEM'i açık çocukta günü gelen konuların 19 bin sorusu her açılışta iniyor, giriş Wi-Fi'da bile 5 saniye sürüyordu
   (veli, 2026-12-11: "girişi en azından 3 saniyenin üstüne çıkartmayalım"). Soru kimlikleri rastgeledir: kimlik
   aralığının rastgele bir dilimi (POOL_SLICE kadarı) her konudan aynı oranda rastgele soru verir. Dilimde POOL_MIN'den az
   sorusu çıkan konu (küçük konu) bütünüyle okunur. Seçim kuralları dilimin içinde aynen işler. sources: hata
   maddelerinin kaynak soruları; onların benzerleri dilime denk gelmese de okunur. */
const POOL_SLICE = 0.15, POOL_MIN = 25, POOL_BIG_TOPICS = 10;
const poolIsBig = (topicId) => topicId.startsWith('bilsem.');
const poolAll = (topicIds) => pagesAtOnce((count) => sb.from('questions')
  .select(POOL_LIGHT, count ? { count: 'exact' } : undefined)
  .in('topic_id', topicIds).eq('active', true).eq('exam_only', false)); // gerçek LGS soruları denemeye saklı
// Kimlik aralığının dilimi: [from, to) ya da sona taşıyorsa (wrap) from'dan sona ve baştan to'ya.
function poolWindow(start = Math.random()) {
  const SPACE = 2 ** 32, at = Math.floor(start * SPACE) % SPACE, end = (at + Math.round(POOL_SLICE * SPACE)) % SPACE;
  const id = (n) => n.toString(16).padStart(8, '0') + '-0000-0000-0000-000000000000';
  return { from: id(at), to: id(end), wrap: end < at };
}
async function poolSlice(topicIds) {
  const w = poolWindow();
  const rows = await pagesAtOnce((count) => {
    const req = sb.from('questions').select(POOL_LIGHT, count ? { count: 'exact' } : undefined)
      .in('topic_id', topicIds).eq('active', true).eq('exam_only', false);
    return w.wrap ? req.or(['id.gte.' + w.from, 'id.lt.' + w.to].join(',')) : req.gte('id', w.from).lt('id', w.to);
  });
  const got = {};
  for (const r of rows) got[r.topic_id] = (got[r.topic_id] || 0) + 1;
  const small = topicIds.filter((t) => (got[t] || 0) < POOL_MIN);
  return small.length ? [...rows, ...await poolAll(small)] : rows;
}
async function poolLight(topicIds, sources = []) {
  const chunk = (list, n) => { const out = []; for (let i = 0; i < list.length; i += n) out.push(list.slice(i, i + n)); return out; };
  const parts = await Promise.all([
    ...chunk(topicIds.filter((t) => !poolIsBig(t)), POOL_TOPICS).map(poolAll),
    ...chunk(topicIds.filter(poolIsBig), POOL_BIG_TOPICS).map(poolSlice),
    ...chunk(sources, 100).map((part) => q(sb.from('questions').select(POOL_LIGHT).in('variant_of', part).eq('active', true).eq('exam_only', false))),
  ]);
  const byId = new Map();
  for (const r of parts.flat()) byId.set(r.id, r);
  return [...byId.values()];
}
// Ana sayfanın üç oturumu (hata, konu, ek çalışma) için ortak okumalar: bir kez okunur, üçü de aynı sonucu kullanır.
function homeShared() {
  let hard = null;
  const id = sid(); // sonraki sayfalar da aynı öğrenciyle istenir (kimlik istek anında yeniden okunmaz)
  const shared = {
    seen: pagesAtOnce((count) => sb.from('reviews').select('question_id', count ? { count: 'exact' } : undefined).eq('student_id', id)),
    reserved: reservedVariants(),
    hard: () => (hard ||= loadBilsemHard()),
  };
  // Hiçbir oturum beklemezse (günü gelen madde yoksa) hata sahipsiz kalmasın; bekleyen yine hatayı görür.
  shared.seen.catch(() => {}); shared.reserved.catch(() => {});
  return shared;
}
/* Ana sayfanın ilk okumaları (seçili öğrenci için; başka okumayı beklemeyenlerin hepsi). Telefonda sunucuya her gidiş geliş
   yarım saniyeyi bulur; art arda 7 yolculuk açılışı 4 saniyeye çıkarıyordu (veli, 2026-12-11: "en az 4 saniye saydım").
   Bu okumalar girişte profil sorgusuyla aynı anda başlatılır (start, homeEarly): cihazda son görülen rol öğrenciyse
   öğrencinin kimliği oturumdan bilinir. İkinci yolculuk soruların hafif hali (duePrep, ek çalışma havuzu), üçüncüsü
   seçilenlerin tam halidir. grade: kitap soruları yalnızca ilkokulda okunur. */
function homeReads(grade) {
  const reads = {
    shared: homeShared(),
    later: laterItems(),
    main: Promise.all([
      dueItems('mistake'), dueItems('topic'),
      q(sb.from('reviews').select('id, track, correct, duration_sec, questions(subject)').eq('student_id', sid()).eq('voided', false).gte('answered_at', localDate() + 'T00:00:00')),
      q(sb.from('exam_questions').select('id').eq('student_id', sid()).neq('outcome', 'dogru')
        .is('student_reason', null).not('diagnosis_cause', 'is', null)),
      unreadReplies(),
      loadTogether(),
      // Veliden gelen, henüz okunmamış mesajlar (tatlı bir söz ya da şaka).
      q(sb.from('family_messages').select('id, body, signature, created_at').eq('student_id', sid()).is('seen_at', null).order('created_at')),
      // Tamamladığı şiirler (aynı şiir sık sorulmasın); okunamazsa ana sayfa yine açılır.
      sb.from('poem_lines').select('poem_key, created_at').eq('student_id', sid()).order('created_at', { ascending: false }).limit(300)
        .then(({ data }) => data || [], () => []),
      // İlkokulda okuduğu kitabın soruları; okunamazsa ana sayfa yine açılır.
      (grade ?? 8) <= 4 ? loadBookWork().catch(() => []) : [],
    ]),
  };
  reads.later.catch(() => {}); reads.main.catch(() => {}); // kullanılmazsa hata sahipsiz kalmasın
  return reads;
}
// Cihazda bu hesabın son görülen rolü ve sınıfı (yalnızca okumaları önden başlatmak için; karar profilden verilir).
const homeHintKey = (uid) => 'defter.hint.' + uid;
function homeHint(uid) {
  try { return JSON.parse(localStorage.getItem(homeHintKey(uid)) || 'null'); } catch (e) { return null; }
}
function homeHintSave(profile) {
  try { localStorage.setItem(homeHintKey(profile.id), JSON.stringify({ role: profile.role, grade: profile.grade ?? null })); } catch (e) { /* önemli değil */ }
}
// Seçilen soruların tam hali. O arada kapatılmış (okunamayan) soru oturuma girmez.
async function poolFill(entries) {
  const ids = [...new Set(entries.map((e) => e.question.id))];
  const chunks = [];
  for (let i = 0; i < ids.length; i += 100) chunks.push(ids.slice(i, i + 100));
  const full = new Map((await Promise.all(chunks.map((part) => q(sb.from('questions').select(POOL_FULL).in('id', part)))))
    .flat().map((r) => [r.id, r]));
  const kept = entries.filter((e) => full.has(e.question.id)).map((e) => ({ ...e, question: full.get(e.question.id) }));
  // Bir maddenin son sorusu düştüyse kalan son sorusu "son" olur (takvim o soruyla ilerler).
  for (const lost of entries.filter((e) => e.last && !full.has(e.question.id))) {
    const rest = kept.filter((e) => e.item === lost.item);
    if (rest.length) rest[rest.length - 1].last = true;
  }
  return kept;
}
/* Soru havuzu: son */

const urlCache = new Map();
async function signedUrl(bucket, path) {
  const key = bucket + '/' + path;
  if (urlCache.has(key)) return urlCache.get(key);
  const { data, error } = await sb.storage.from(bucket).createSignedUrl(path, 3600);
  if (error) return null;
  urlCache.set(key, data.signedUrl);
  return data.signedUrl;
}
// Sıradaki sorunun görseli önceden hazırlanır (velinin gözlemi, 2026-12-18: "neden bu şekiller çok geç geliyor
// telefonda? baya bekliyoruz soruyu geçince"): çocuk bir soruyu çözerken sonrakinin görseli indirilir, "Sonraki soru"ya
// basınca hazır resim ekrana konur. Hazırlanan resim bir kez kullanılır; en çok 6 tanesi bekler.
const warmImgs = new Map();
function warmImg(bucket, path) {
  const key = bucket + '/' + path;
  if (!path || warmImgs.has(key)) return;
  const img = h('img', { class: 'qimg', alt: 'Soru görseli' });
  warmImgs.set(key, img);
  if (warmImgs.size > 6) warmImgs.delete(warmImgs.keys().next().value);
  signedUrl(bucket, path).then((u) => { if (u) img.src = u; else warmImgs.delete(key); }, () => warmImgs.delete(key));
}
function lazyImg(bucket, path, alt) {
  const key = bucket + '/' + path, ready = warmImgs.get(key);
  if (ready) { warmImgs.delete(key); if (alt) ready.alt = alt; return ready; }
  const img = h('img', { class: 'qimg', alt: alt || 'Soru görseli' });
  signedUrl(bucket, path).then((u) => { if (u) img.src = u; });
  return img;
}

// ---------------------------------------------------------------- menü

const ICONS = {
  home: 'M3 11.5 12 4l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z',
  upload: 'M12 16V4m0 0-5 5m5-5 5 5M4 16v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3',
  exam: 'M12 21a8 8 0 1 0 0-16 8 8 0 0 0 0 16zm0-12v4l2.5 2.5M10 2h4M19 6l1.5-1.5',
  topics: 'M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3zM5 17a3 3 0 0 1 3-3h11',
  words: 'M8 3h10a2 2 0 0 1 2 2v10M4 8a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2zM7.5 11.5h5M7.5 15h3',
  report: 'M4 20V10m6 10V4m6 16v-7m4 7H2',
  questions: 'M9 6h11M9 12h11M9 18h11M4.5 6l1 1 2-2M4.5 12l1 1 2-2M4.5 18l1 1 2-2',
  settings: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zm7.4-3a7.4 7.4 0 0 0-.1-1.2l2-1.6-2-3.4-2.4 1a7.6 7.6 0 0 0-2-1.2L14.5 3h-5l-.4 2.6a7.6 7.6 0 0 0-2 1.2l-2.4-1-2 3.4 2 1.6a7.4 7.4 0 0 0 0 2.4l-2 1.6 2 3.4 2.4-1a7.6 7.6 0 0 0 2 1.2l.4 2.6h5l.4-2.6a7.6 7.6 0 0 0 2-1.2l2.4 1 2-3.4-2-1.6c.1-.4.1-.8.1-1.2z',
};
function icon(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '1.8');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  p.setAttribute('d', ICONS[name]);
  svg.append(p);
  return svg;
}
function renderTabs() {
  document.querySelector('nav.tabs')?.remove();
  if (!state.profile || state.session || state.exam) return;
  const role = state.profile.role;
  const tabs = role === 'parent'
    ? (state.student
      ? [['report', 'Rapor', 'report'], ['questions', 'Sorular', 'questions'], ['topics', 'Konular', 'topics'], ['upload', 'Deneme', 'upload'], ['settings', 'Ayarlar', 'settings']]
      : [['settings', 'Ayarlar', 'settings']])
    : role === 'teacher'
      ? [['report', 'Rapor', 'report'], ['questions', 'Sorular', 'questions'], ['topics', 'Konular', 'topics'], ['settings', 'Ayarlar', 'settings']]
      : [['home', 'Bugün', 'home'], ['upload', 'Deneme', 'exam'], ['send', 'Yükle', 'upload'], ['topics', 'Konular', 'topics'],
          typingPerDay(state.student) > 0 && hasKeyboard() && planHas('typing') ? ['typing', 'Klavye', 'keyboard'] : null,
          wordsPerDay(state.student) > 0 && planHas('words') ? ['words', 'İngilizce', 'words'] : null, ['settings', 'Ayarlar', 'settings']].filter(Boolean);
  const nav = h('nav', { class: 'tabs', 'aria-label': 'Menü' },
    h('div', { class: 'inner' }, tabs.map(([id, label, ic]) =>
      // Konunun sayfası (konu) öğrencinin Konular sekmesinin içindedir.
      h('button', { 'aria-current': state.tab === id || (id === 'topics' && ['konu', 'anlatim'].includes(state.tab)) ? 'page' : null, onclick: () => go(id) }, icon(ic), label))));
  document.body.append(nav);
}

/* Gönderilmemiş fotoğraf varken sayfadan çıkmadan önce sorar (yanlışlıkla başka düğmeye basınca
   çekilen fotoğraflar kaybolmasın). leaveGuard o anki sayfanın "kaybolacak bir şey var mı?" kontrolüdür. */
let leaveGuard = null, leaveAsking = false;
/* Emin misin penceresi (velinin isteği, 2026-11-09): tarayıcının "Tamam / İptal" kutusu yerine, her düğmesinde ne olacağı
   yazan bir pencere; çocuklar "Tamam"a okumadan basıyor, çektikleri fotoğraflar siliniyordu. actions: [{ label, value,
   cls }]. Esc ve pencerenin dışına dokunmak cancel değerini döndürür. */
function askDialog({ title, text, actions, cancel = null }) {
  return new Promise((resolve) => {
    const close = (v) => { box.remove(); document.removeEventListener('keydown', onKey, true); resolve(v); };
    const onKey = (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(cancel); } };
    const box = h('div', { class: 'ask', role: 'alertdialog', 'aria-modal': 'true', 'aria-label': title, onclick: (e) => { if (e.target === box) close(cancel); } },
      h('section', { class: 'card stack ask-card' },
        h('h2', {}, title),
        text ? h('p', {}, text) : null,
        actions.map((a) => h('button', { class: a.cls || 'block', onclick: () => close(a.value) }, a.label))));
    document.addEventListener('keydown', onKey, true);
    document.body.append(box);
    box.querySelector('button')?.focus();
  });
}
/* Gönderilmemiş fotoğraf varsa sayfadan çıkılmaz, pencere sorar: "Fotoğrafları gönder" (gönderilebiliyorsa, öne çıkar),
   "Sayfada kal", "Fotoğrafları sil ve çık". retry: silip çıkmayı seçerse yapılacak iş (istenen sayfaya gitmek). Çıkış
   hemen olmaz; false döner. leaveGuard'ın isteğe bağlı parçaları: count (kaç fotoğraf), ready (gönderilebilir mi), why
   (neden gönderilemiyor), busy (yükleniyor mu), send (gönder). */
function confirmLeave(retry) {
  if (!leaveGuard?.()) { leaveGuard = null; return true; }
  if (leaveAsking) return false;
  leaveAsking = true;
  const g = leaveGuard, n = g.count?.() || 0, busy = !!g.busy?.(), ready = !busy && !!g.ready?.();
  askDialog({
    title: busy ? 'Fotoğraflar yükleniyor' : `${n ? n + ' fotoğraf' : 'Fotoğrafların'} henüz gönderilmedi`,
    text: busy ? 'Yükleme bitmeden çıkarsan gönderim yarım kalır. Bitmesini bekle.'
      : `Başka sayfaya geçersen çektiğin fotoğraflar silinir. ${ready ? 'Önce gönderelim mi?' : g.why?.() || ''}`.trim(),
    actions: [
      ready ? { label: 'Fotoğrafları gönder', value: 'send', cls: 'primary block' } : null,
      { label: 'Sayfada kal', value: 'stay', cls: ready ? 'block' : 'primary block' },
      { label: 'Fotoğrafları sil ve çık', value: 'leave', cls: 'ghost small danger' },
    ].filter(Boolean),
    cancel: 'stay',
  }).then((v) => {
    leaveAsking = false;
    if (v === 'send') g.send?.();
    else if (v === 'leave') { if (leaveGuard === g) leaveGuard = null; retry?.(); }
  });
  return false;
}
window.addEventListener('beforeunload', (e) => {
  if (leaveGuard?.()) { e.preventDefault(); e.returnValue = ''; }
});

/* Kendini güncelleme: yeni sürüm yayınlanınca Ctrl+F5 gerekmesin. Uygulama version.json'u ara ara okur;
   daha yeni bir sürüm varsa, kaybolacak bir şey yokken (soru çözerken, fotoğraf gönderilmemişken,
   şifre yenilerken değil) sayfayı yeni sürüm adresiyle yeniden açar. Adresteki ?v= önbelleği atlatır.
   Sürüm, index.html'deki app.js?v= numarasıdır; ikisini tools/bump-version.mjs birlikte artırır. */
const APP_VERSION = +new URL(document.currentScript?.src || location.href).searchParams.get('v') || 0;
async function checkForUpdate() {
  try {
    const res = await fetch(`version.json?t=${Date.now()}`, { cache: 'no-store' });
    const { v } = await res.json();
    if (+v > APP_VERSION) state.updateReady = +v;
  } catch (e) { /* çevrimdışı ya da dosya yok: sonra tekrar bakılır */ }
}
function applyUpdate(nextTab) {
  const v = state.updateReady;
  if (!v || state.session || state.exam || state.inRecovery || leaveGuard?.()) return false;
  // Aynı sürüm için bir kez dener: önbellek yine eskiyi verirse döngüye girmesin.
  try {
    if (sessionStorage.getItem('defter.updateTried') === String(v)) return false;
    sessionStorage.setItem('defter.updateTried', String(v));
    if (nextTab) sessionStorage.setItem('defter.resumeTab', nextTab);
    sessionStorage.setItem('defter.resumeDepth', String(navDepth()));
  } catch (e) { return false; }
  location.replace(`${location.pathname}?v=${v}`);
  return true;
}
// Uygulamaya geri dönünce, salt okunur bir sayfadaysa hemen yenilenir; diğer sayfalarda bir sonraki geçişte.
document.addEventListener('visibilitychange', async () => {
  if (document.visibilityState !== 'visible') return;
  await checkForUpdate();
  if (['home', 'report', 'questions', 'together', 'topics', 'send'].includes(state.tab)) applyUpdate(state.tab);
});
setInterval(checkForUpdate, 5 * 60 * 1000);

/* Geri: üst çubuktaki "← Geri" ile tarayıcının geri tuşu aynı işi yapar, bir önceki sayfaya döner (eskiden tarayıcı
   tuşu doğrudan önceki siteye gidiyordu). Her sayfa geçişi geçmişe bir kayıt ekler: { tab, depth: uygulama içinde
   kaçıncı sayfa, overlay?: 'session' | 'exam' }. Soru çözme ve deneme, açıldıkları sayfanın üstünde ayrı bir kayıttır;
   orada geri tuşu önce sorar. Aynı sayfayı yeniden çizmek (çocuk değiştirmek, "Tekrar dene") kayıt eklemez. */
let pendingTab = null; // oturumdan ya da denemeden düğmeyle çıkarken: oturum kaydı geri alınınca açılacak sayfa
const navDepth = () => history.state?.depth ?? 0;
const rootTab = () => (state.profile?.role === 'student' ? 'home' : state.student ? 'report' : 'settings');
// Rolün açabildiği sayfalar: aynı sekmede başka biri giriş yapınca geçmişteki eski sayfalar buna göre süzülür.
// ABD'de İngilizce kelime kartları yok (yabancı dil ABD öğrencisi için ayrı bir iş).
const allowedTabs = () => (state.profile?.role === 'student'
  ? ['home', ...(isTrStudent(state.profile) ? ['words'] : []), 'shop', 'typing', 'hero', 'tasarla', 'upload', 'send', 'paper', 'ask', 'read', 'topics', 'konu', 'anlatim', 'settings', 'reasons', 'together', 'cikti', 'cevaplar']
  : ['report', 'questions', 'topics', 'upload', 'ask', 'book', 'settings', 'together', 'cikti', // ask: veli de çocuğunun yapamadığı soruları yükler
    ...(!state.student || isTrStudent(state.student) ? ['sozlu'] : []), ...(state.profile?.role === 'parent' ? ['feedback', 'odeme'] : [])]); // sozlu: BİLSEM sözlü çalışma (veli ve öğretmen, yalnızca Türkiye); feedback: "Bize yazın", yalnızca velide
function goBack() {
  if (navDepth() > 0) history.back();
  else go(rootTab(), 'replace');
}
function pushOverlay(kind) {
  history.pushState({ tab: state.tab, depth: navDepth() + 1, overlay: kind }, '');
}
window.addEventListener('popstate', (e) => {
  if (!state.profile || state.inRecovery) return;
  const s = e.state || {};
  if (pendingTab) {
    const tab = pendingTab;
    pendingTab = null;
    history.replaceState({ tab, depth: s.depth ?? 0 }, '');
    go(tab, 'history');
    return;
  }
  if (state.session || state.exam) {
    const exam = !!state.exam;
    if (!confirm(exam ? 'Denemeden çıkılsın mı? Cevapların kayıtlı; süre işlemeye devam eder, Deneme sayfasından kaldığın yere dönebilirsin.'
      : state.session.leaveText || 'Çalışmaya ara verilsin mi? Cevapladığın sorular kaydedildi.')) { pushOverlay(exam ? 'exam' : 'session'); return; }
    state.leaveOverlay?.();
  }
  // Bitmiş bir oturumun kaydına ileri tuşuyla gelinirse düz sayfa kaydına çevrilir.
  const tab = allowedTabs().includes(s.tab) ? s.tab : rootTab();
  if (s.overlay) history.replaceState({ tab, depth: s.depth ?? 0 }, '');
  // Gönderilmemiş fotoğraf varken vazgeçerse sayfanın kaydı geri konur.
  if (!go(tab, 'history')) history.pushState({ tab: state.tab, depth: (s.depth ?? 0) + 1 }, '');
});

// how: 'push' yeni sayfa; 'replace' bu kaydın yerine (ilk açılış, kendiliğinden yönlendirme); 'history' geri/ileri
// tuşundan geldi, geçmişe dokunulmaz. Sayfa değiştiyse true döner.
function go(tab, how = 'push') {
  // Gönderilmemiş fotoğraf varsa pencere sorar; "sil ve çık" denirse yeniden denenir (geri tuşuyla gelindiyse geri gidilir,
  // çünkü popstate sayfanın kaydını geri koymuştur).
  if (!confirmLeave(() => (how === 'history' ? history.back() : go(tab, how)))) return false;
  // Oturum ya da deneme kaydının üstündeyken: önce o kayıt geri alınır, sayfa popstate'te açılır (geri tuşunda
  // aynı sayfa iki kez durmasın).
  if (how === 'push' && history.state?.overlay) { pendingTab = tab; history.back(); return true; }
  if (how !== 'history') {
    const entry = { tab, depth: navDepth() };
    if (how === 'push' && history.state?.tab !== tab) { entry.depth++; history.pushState(entry, ''); }
    else history.replaceState(entry, '');
  }
  if (applyUpdate(tab)) return true;
  state.tab = tab;
  state.session = null;
  state.leaveOverlay = null;
  // Denemeden çıkılınca sayaç durur; deneme telefonda kayıtlı, Deneme sayfasından devam edilir.
  clearInterval(state.examTimer);
  state.exam = null;
  window.scrollTo(0, 0);
  const views = {
    // Öğrencinin Deneme sekmesi uygulama içi denemeleri açar; Yükle sekmesi kâğıt deneme ("paper") ve tek tek
    // soru gönderme ("ask": yapamadığı ya da beğendiği sorular).
    home: viewHome, upload: () => (state.profile?.role === 'student' ? viewExamHub() : viewUpload('deneme')),
    send: viewSend, paper: () => viewUpload('deneme'), ask: () => viewUpload('soru'), book: () => viewUpload('kitap'),
    read: () => viewUpload('okuma'), // ilkokul: okuduğu kitabın sayfaları
    topics: viewTopics, konu: viewTopicPractice, // konu: öğrencinin seçtiği konu ve konu çalışması
    anlatim: viewLesson, // konunun ortak anlatımı (lesson.js)
    settings: viewSettings, report: viewReport, reasons: viewReasons, questions: viewQuestions,
    together: viewTogether, words: viewWords, shop: viewShop, typing: viewTyping, // klavye dersleri: typing.js
    hero: viewHero, // kahramanı besleme: feed.js
    tasarla: viewHeroDesign, // öğrenci kahramanını hazır parçalardan tasarlar
    cevaplar: viewReplies, // öğrenci: bildirdiği sorulara gelen cevaplar
    cikti: viewExport, // yapamadığı soruları yazdırma ve Excel'e aktarma: export.js
    feedback: viewFeedback, // veli: bize yazın
    sozlu: viewOral, // veli ve öğretmen: BİLSEM sözlü çalışma (oral.js)
    odeme: () => viewPay(), // veli: aile planını satın alma ve yenileme (plan.js)
  };
  // Sayfa yüklenirken çıkış yapıldıysa yarıda kalan yüklemenin hatası giriş ekranının üstüne çizilmez (veli, 2026-12-11:
  // çıkış yapınca 'invalid input syntax for type uuid: "null"', "Tekrar dene" işe yaramadı).
  const who = state.user;
  Promise.resolve((views[tab] || viewHome)()).catch((e) => { if (state.user && state.user.id === who?.id) render(failBox(e)); });
  return true;
}

// ---------------------------------------------------------------- giriş

async function start() {
  const { data } = await sb.auth.getSession();
  if (!data.session) return viewLogin();
  state.user = data.session.user;
  if (state.inRecovery) return viewNewPassword();
  // Profil beklenirken: müfredat listesi kimseye bağlı değildir; cihazda son görülen rol öğrenciyse plan ve ana sayfanın
  // ilk okumaları da başlar (homeReads). Profil başka bir şey söylerse önden okunanlar kullanılmaz.
  const curriculaReady = loadCurricula();
  const hint = homeHint(state.user.id);
  let planReady = null;
  state.homeEarly = null;
  state.earlySid = null;
  if (hint?.role === 'student' && !state.student) { // seçili öğrenci varsa (aynı sekmede yeniden giriş) önden okunmaz
    state.earlySid = state.user.id;
    state.homeEarly = { id: state.user.id, grade: hint.grade, at: Date.now(), reads: homeReads(hint.grade) };
    planReady = planInfo(true);
  }
  let profile;
  try {
    profile = await q(sb.from('profiles').select('*').eq('id', state.user.id).maybeSingle());
  } catch (e) {
    state.earlySid = null; state.homeEarly = null;
    throw e;
  }
  // earlySid öğrenci seçilene kadar (loadStudents) durur: önden başlayan okumaların sonraki adımları da onu kullanır.
  if (!profile || profile.role !== 'student' || (profile.grade ?? null) !== (hint?.grade ?? null)) {
    state.earlySid = null; state.homeEarly = null; planReady = null;
  }
  if (profile) homeHintSave(profile);
  if (!profile) {
    return render(h('div', { class: 'card' },
      h('h2', {}, 'Bu hesap henüz tanımlı değil'),
      h('p', { class: 'muted' }, 'Hesap açıldı ama aileye eklenmemiş. Bunu veli tarafında Claude ile tamamlayın.'),
      h('button', { onclick: signOut }, 'Çıkış yap')));
  }
  state.profile = profile;
  await setLang(langForProfile(profile));
  // Öğrenci kendi verisiyle çalışır; veli bağlı olduğu bütün çocukları görür ve aralarında geçiş yapar.
  // Öğretmen, sadece velilerin kendisine açtığı çocukları görür (salt okunur).
  // Plan: sekmeler ve kahraman buna bakar (plan.js); okunamazsa hiçbir şey kısıtlanmaz. Öğrenci belli olur olmaz, müfredat
  // okumasını beklemeden istenir.
  await Promise.all([loadStudents().then(() => { state.earlySid = null; return state.student ? (planReady || planInfo(true)) : null; }), curriculaReady]);
  if (!state.student) {
    if (profile.role === 'parent') return go('settings', 'replace'); // ilk çocuğu Aile bölümünden ekler
    return render(h('div', { class: 'card' },
      h('h2', {}, 'Henüz bağlı öğrenci yok'),
      h('p', { class: 'muted' }, profile.role === 'teacher'
        ? 'Bir veli size çocuğunu açtığında burada görünecek.'
        : 'Hesabınız henüz bir öğrenciye bağlanmamış.'),
      h('button', { onclick: signOut }, 'Çıkış yap')));
  }
  // Kendini güncellemeden sonra kullanıcının gitmek istediği sayfaya, yenileyince de bulunduğu sayfaya devam edilir
  // (geçmiş kaydı korunur; geri tuşu yine önceki sayfaya döner).
  let resume = null, resumeDepth = null;
  try {
    resume = sessionStorage.getItem('defter.resumeTab'); resumeDepth = sessionStorage.getItem('defter.resumeDepth');
    sessionStorage.removeItem('defter.resumeTab'); sessionStorage.removeItem('defter.resumeDepth');
  } catch (e) { /* önemli değil */ }
  if (resume && resumeDepth !== null) history.replaceState({ tab: resume, depth: +resumeDepth || 0 }, '');
  const allowed = allowedTabs();
  const here = history.state?.tab;
  go(allowed.includes(resume) ? resume : allowed.includes(here) ? here : profile.role === 'student' ? 'home' : 'report', 'replace');
}

async function loadStudents() {
  const profile = state.profile;
  if (profile.role === 'student') {
    state.students = [profile];
  } else {
    const links = await q(sb.from('family_links').select('student_id, subjects')
      .eq('parent_id', profile.id).eq('relation', profile.role === 'teacher' ? 'teacher' : 'parent'));
    // Öğretmenin her çocuk için görebildiği dersler (null = hepsi).
    state.subjectsFor = Object.fromEntries(links.map((l) => [l.student_id, l.subjects]));
    state.students = links.length
      ? await q(sb.from('profiles').select('*').in('id', links.map((l) => l.student_id)).order('display_name'))
      : [];
  }
  let remembered = null;
  try { remembered = localStorage.getItem('defter.student'); } catch (e) { /* tarayıcı izin vermiyor */ }
  state.student = state.students.find((s) => s.id === (state.student?.id || remembered)) || state.students[0] || null;
}

function viewLogin() {
  // Çıkıştan sonra bu sekmede giriş yapan, önceki kişinin kaldığı sayfadan değil kendi ilk sayfasından başlar.
  history.replaceState(null, '');
  const email = h('input', { id: 'email', type: 'email', autocomplete: 'username', inputmode: 'email', required: true });
  const pass = h('input', { id: 'password', type: 'password', autocomplete: 'current-password', required: true });
  const msg = h('p', { class: 'error', hidden: true });
  const form = h('form', { class: 'card', onsubmit: async (e) => {
    e.preventDefault();
    msg.hidden = true;
    const { error } = await sb.auth.signInWithPassword({ email: email.value.trim(), password: pass.value });
    if (error) { msg.className = 'error'; msg.textContent = authErrorText(error, 'E-posta veya şifre yanlış.'); msg.hidden = false; return; }
    start().catch((err) => render(failBox(err)));
  } },
    h('label', { class: 'field' }, 'E-posta', email),
    h('label', { class: 'field' }, 'Şifre', pass),
    msg,
    h('button', { class: 'primary block', type: 'submit' }, 'Giriş yap'),
    h('button', { class: 'block', type: 'button', onclick: async (e) => {
      const forgot = e.currentTarget;
      const mail = email.value.trim();
      msg.hidden = false;
      if (!mail) { msg.className = 'error'; msg.textContent = 'Önce yukarıya e-posta adresini yaz.'; return; }
      forgot.disabled = true;
      const { error } = await sb.auth.resetPasswordForEmail(mail, { redirectTo: location.origin + location.pathname });
      msg.className = error ? 'error' : 'small';
      msg.textContent = error && isNetworkError(error) ? authErrorText(error)
        : error ? 'Şu an gönderilemedi (saatte en fazla 2 sıfırlama e-postası gidebiliyor). Biraz sonra tekrar dene ya da velinden yardım iste.'
        : 'Bu adres kayıtlıysa şifre sıfırlama bağlantısı gönderildi. E-postadaki bağlantıya dokun.';
      forgot.disabled = false;
    } }, 'Şifremi unuttum'),
    // Veli kendi hesabını açar (davet koduyla).
    h('button', { class: 'ghost block su-link', type: 'button', onclick: () => viewSignup() }, 'Hesabınız yok mu? Davet koduyla kayıt olun'));
  render(
    h('div', { class: 'stack', style: 'padding-top: 12vh' },
      // Giriş ekranının başlığı: logo ve ad (eskiden "LGS 2027" etiketi ve "Defter" başlığı; ad değişti, 2026-11-17).
      h('h1', { class: 'brand-title' }, brandMark()),
      h('p', { class: 'muted' }, 'Yanlışların nereden geldiğini bul, öğrendiğini unutma.')),
    form);
}

/* Velinin kendi hesabını açması (velinin isteği, 2026-11-30: "kendileri login oluşturabilsinler… biraz kısıtlasak baştan,
   feedback için"). Davet koduyla: kod bir gruba verilir ve sayılıdır (supabase/signup.sql); hesabı sunucu işlevi açar
   (family, action 'signup'). Bağlantıdaki ?kod=… kodu doldurur. Onay metni kabul edilmeden hesap açılmaz; metnin sürümü
   kayıtla birlikte saklanır. Çocukları veli girişten sonra Ayarlar → Aile'den ekler. */
const CONSENT_VERSION = '2026-12-24';
const CONSENT_TEXT = [
  ['Kimiz', 'Telafio, çocukların yanlış yaptığı soruları ve konuları düzenli tekrarlarla çalışmasına yardım eden bir uygulamadır.'],
  ['Hangi bilgileri tutuyoruz', 'Sizin adınız ve e-posta adresiniz. Çocuğunuz için yazdığınız ad (takma ad olabilir), sınıfı, çözdüğü sorular, verdiği cevaplar ve süreler, yüklediği deneme, soru ve kitap sayfası fotoğrafları. Kimlik numarası, adres ya da okul adı istemiyoruz.'],
  ['Ne için kullanıyoruz', 'Çocuğunuzun çalışma planını, yanlışlarının tekrarlarını ve size gösterilen raporu hazırlamak için. Reklam göstermiyoruz, bilgilerinizi satmıyoruz ve reklam amacıyla kimseyle paylaşmıyoruz.'],
  ['Fotoğraflar ve yapay zekâ', 'Yüklenen fotoğrafları yapay zekâ okur: denemeyi notlar, sorunun çözümünü yazar, çocuğun takıldığı konuyu belirler. Yüklediğiniz soru yalnızca sizin ailenize gösterilir. Hangi konunun ve kazanımın sorulduğu bilgisi, bütün öğrenciler için kendi yazdığımız yeni soruları hazırlarken kullanılır. Fotoğraflarda başkalarının adı ya da yüzü görünmemesine dikkat edin.'],
  ['Ekran görüntüleri', 'Bize yazarken eklediğiniz ekran görüntüleri cihazınızda şifrelenir ve şifreli saklanır; yalnızca ekibimiz açabilir, yapay zekâ görmez. Sorunuz cevaplanınca ekran görüntüsü silinir; cevaplanmasa da en geç 30 gün sonra silinir.'],
  ['Kimler işliyor', 'Bilgiler bulut hizmet sağlayıcılarımızın sunucularında saklanır ve yapay zekâ hizmet sağlayıcımız tarafından işlenir; bu sunucular yurt dışında olabilir.'],
  ['Silme ve sorular', 'Bir çocuğun hesabını ve fotoğraflarını Ayarlar → Aile bölümünden silebilirsiniz. Kendi hesabınızı Ayarlar sayfasının en altındaki “Hesabımı sil” ile silebilirsiniz. Yedeklerdeki kopyalar en geç 30 gün içinde silinir. Bilgilerinizin bir kopyasını Ayarlar → Bize yazın bölümünden isteyebilirsiniz.'],
  ['Onayınız', 'Hesap açarak 18 yaşından büyük olduğunuzu, ekleyeceğiniz çocukların velisi ya da yasal temsilcisi olduğunuzu ve bilgilerin yukarıda anlatıldığı şekilde işlenmesini kabul ettiğinizi onaylarsınız.'],
];
// Where the family heard of us: a short tag from the link (?kaynak=google-lgs, or utm_source). It stays on this device
// until sign-up and is stored once with the sign-up (supabase/signup-source.sql); nothing later is tied to it.
const SOURCE_KEY = 'telafio.source';
function signupSource() {
  const clean = (v) => (v || '').toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 40);
  try {
    const q = new URLSearchParams(location.search);
    const now = clean(q.get('kaynak') || q.get('utm_source'));
    if (now) localStorage.setItem(SOURCE_KEY, now);
    return now || clean(localStorage.getItem(SOURCE_KEY));
  } catch (e) { return ''; }
}
signupSource(); // read it on arrival: the parent may look around before opening the sign-up form
function viewSignup() {
  history.replaceState(null, '');
  let preset = '';
  try { preset = (new URLSearchParams(location.search).get('kod') || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 20); } catch (e) { preset = ''; }
  const name = h('input', { id: 'su-name', autocomplete: 'name', maxlength: 60, required: true });
  const email = h('input', { id: 'su-email', type: 'email', autocomplete: 'username', inputmode: 'email', required: true });
  const pass = h('input', { id: 'su-password', type: 'password', autocomplete: 'new-password', minlength: 8, required: true });
  const code = h('input', { id: 'su-code', autocomplete: 'off', autocapitalize: 'characters', maxlength: 20, required: true, value: preset });
  const ok = h('input', { id: 'su-consent', type: 'checkbox' });
  const msg = h('p', { class: 'error', hidden: true });
  const say = (text) => { msg.textContent = text; msg.hidden = false; };
  const btn = h('button', { class: 'primary block', type: 'submit' }, 'Hesap aç');
  const form = h('form', { class: 'card', onsubmit: async (e) => {
    e.preventDefault();
    msg.hidden = true;
    if (pass.value.length < 8) return say('Şifre en az 8 karakter olmalı.');
    if (!ok.checked) return say('Hesap açmak için onay metnini kabul etmelisiniz.');
    btn.disabled = true;
    try {
      await familyCall({ action: 'signup', name: name.value.trim(), email: email.value.trim(), password: pass.value,
        code: code.value.trim().toUpperCase(), consent: true, consent_version: CONSENT_VERSION, source: signupSource() || undefined });
    } catch (err) { btn.disabled = false; return say(err.message || 'Hesap açılamadı.'); }
    const { error } = await sb.auth.signInWithPassword({ email: email.value.trim(), password: pass.value });
    if (error) { btn.disabled = false; viewLogin(); return toast('Hesabınız açıldı. Giriş yapın.'); }
    try { localStorage.removeItem(SOURCE_KEY); } catch (e2) { /* nothing to clear */ }
    try { history.replaceState(null, '', location.pathname); } catch (e2) { /* adres değiştirilemedi */ }
    start().catch((err) => render(failBox(err)));
  } },
    h('label', { class: 'field' }, 'Adınız', name),
    h('label', { class: 'field' }, 'E-posta', email),
    h('label', { class: 'field' }, 'Şifre (en az 8 karakter)', pass),
    h('label', { class: 'field' }, 'Davet kodu', code),
    h('p', { class: 'small muted' }, 'Şu an yalnızca davet koduyla kayıt alıyoruz. Kodunuz yoksa size kodu veren kişiye sorun.'),
    h('details', { class: 'su-consent' }, h('summary', {}, 'Bilgilendirme ve onay metni'),
      h('div', { class: 'stack', style: 'gap: 8px; margin-top: 8px' },
        CONSENT_TEXT.map(([title, text]) => h('div', {}, h('b', { class: 'small' }, title), h('p', { class: 'small muted' }, text))))),
    h('label', { class: 'row small su-ok', for: 'su-consent' }, ok, h('span', {}, 'Bilgilendirme ve onay metnini okudum, kabul ediyorum. 18 yaşından büyüğüm ve ekleyeceğim çocukların velisiyim.')),
    msg, btn,
    h('button', { class: 'block', type: 'button', onclick: () => viewLogin() }, 'Hesabım var, giriş yap'));
  render(
    h('div', { class: 'stack', style: 'padding-top: 8vh' },
      h('h1', { class: 'brand-title' }, brandMark()),
      h('p', { class: 'muted' }, 'Veli hesabı açın; çocuklarınızı girişten sonra Ayarlar\'dan eklersiniz.')),
    form);
}

function newPasswordForm(onDone) {
  const p1 = h('input', { id: 'new-password', type: 'password', autocomplete: 'new-password', minlength: 6, required: true });
  const p2 = h('input', { id: 'new-password-2', type: 'password', autocomplete: 'new-password', minlength: 6, required: true });
  const msg = h('p', { class: 'error', hidden: true });
  return h('form', { class: 'card', onsubmit: async (e) => {
    e.preventDefault();
    msg.hidden = true;
    if (p1.value.length < 6) { msg.textContent = 'Şifre en az 6 karakter olmalı.'; msg.hidden = false; return; }
    if (p1.value !== p2.value) { msg.textContent = 'İki şifre aynı değil.'; msg.hidden = false; return; }
    const { error } = await sb.auth.updateUser({ password: p1.value });
    if (error) { msg.textContent = isNetworkError(error) ? authErrorText(error) : 'Şifre değiştirilemedi: ' + error.message; msg.hidden = false; return; }
    p1.value = ''; p2.value = '';
    toast('Şifren değişti.');
    onDone();
  } },
    h('label', { class: 'field' }, 'Yeni şifre', p1),
    h('label', { class: 'field' }, 'Yeni şifre (tekrar)', p2),
    msg,
    h('button', { class: 'primary block', type: 'submit' }, 'Şifreyi kaydet'));
}

function viewNewPassword() {
  history.replaceState(null, '', location.pathname);
  render(
    h('div', { class: 'stack', style: 'padding-top: 10vh' },
      h('p', { class: 'label' }, 'Şifre sıfırlama'),
      h('h1', {}, 'Yeni şifreni belirle'),
      h('p', { class: 'muted' }, state.user?.email || '')),
    newPasswordForm(() => {
      state.inRecovery = false;
      start().catch((err) => render(failBox(err)));
    }));
}

async function signOut() {
  if (!confirmLeave(signOut)) return;
  // Sunucu oturumu bulamazsa kütüphane yerel kaydı silmiyor; ortak telefonda hesap açık kalmasın diye
  // önce normal çıkış, sonra yerel çıkış, en son kayıt anahtarı elle silinir.
  try { await sb.auth.signOut(); } catch (e) { /* aşağıda yerelden temizlenir */ }
  try { await sb.auth.signOut({ scope: 'local' }); } catch (e) { /* aşağıda elle temizlenir */ }
  try {
    Object.keys(localStorage).filter((k) => k.startsWith('sb-') && k.endsWith('-auth-token'))
      .forEach((k) => localStorage.removeItem(k));
  } catch (e) { /* tarayıcı depolamaya izin vermiyor */ }
  state.user = null; state.profile = null; state.student = null; state.students = [];
  viewLogin();
}

// ---------------------------------------------------------------- tekrar takvimi

/* Bir maddenin (yanlış soru ya da konu) bir sonraki tekrar gününü hesaplar.
   results: o madde için bu oturumda çözülen soruların sonuçları {correct, strong, confidence, hint, slow}.
   confidence: öğrencinin emin olma ölçeği (25, 50, 75, 100).
   support: bir sonraki tekrarda eklenecek, farklı tarzda destek sorusu sayısı. */
function gradeItem(item, results, lgsDate, rareFactor = 1) {
  const today = localDate();
  const ladder = item.track === 'mistake' ? MISTAKE_LADDER : TOPIC_LADDER;
  const allCorrect = results.every((r) => r.correct);
  const allStrong = results.every((r) => r.strong);
  const minConfidence = Math.min(...results.map((r) => r.confidence ?? (r.strong ? 100 : 75)));
  const confidentlyWrong = results.some((r) => !r.correct && (r.confidence ?? 0) >= 75);
  // Büyük ölçüde emin (%75 ve üstü), ipucusuz ve süresinde doğru: bilgi oturuyor, aralık uzar (velinin isteği,
  // 2026-10-31; önceden yalnızca "tamamen eminim" uzatıyordu, doğru bildiği soru ertesi gün destekle geri geliyordu).
  const allSteady = allCorrect && minConfidence >= 75 && results.every((r) => !r.hint && !r.slow);
  let { step, ease, consecutive_wrong } = item;
  let note, support;
  let st = 'active';

  if (allCorrect && allStrong) {
    // Katsayı ancak uzun bir aralıktan sonra hatırladığında ve küçük adımlarla artar.
    if (step >= 3) ease = Math.min(1.3, ease * 1.03);
    step += 1;
    consecutive_wrong = 0;
    support = 0;
    note = 'Rahat ve emin bildi, aralık uzadı.';
  } else if (allSteady) {
    step += 1;
    consecutive_wrong = 0;
    support = 1;
    note = 'Doğru ve büyük ölçüde emin; aralık uzadı, sonraki tekrarda 1 destek sorusu.';
  } else if (allCorrect && minConfidence >= 75) {
    consecutive_wrong = 0;
    support = 1;
    note = 'Doğru ama yavaş ya da ipucuyla; aralık aynı, sonraki tekrarda 1 destek sorusu.';
  } else if (allCorrect) {
    // Doğru ama tahmine yakın: bilgi oturmamış sayılır.
    consecutive_wrong = 0;
    step = Math.max(0, step - 1);
    support = 2;
    note = 'Doğru ama tahmine yakın; aralık kısaldı, sonraki tekrarda 2 destek sorusu.';
  } else {
    consecutive_wrong += 1;
    if (step >= 2) ease = Math.max(0.6, ease * 0.85);
    step = item.track === 'mistake' ? 0 : Math.max(0, step - 2);
    support = 2;
    note = confidentlyWrong
      ? 'Emin olduğu hâlde yanlış: kavram yanılgısı olabilir. Aralık kısaldı, farklı sorularla desteklenecek.'
      : 'Yanlış yaptı, aralık kısaldı, farklı sorularla desteklenecek.';
  }

  if (item.track === 'mistake' && step >= ladder.length) {
    st = 'done';
    note = 'Hata takibi bitti, konu tekrarına geçti.';
  }
  let interval = step === 0 ? 1 : Math.max(1, Math.round(ladder[Math.min(step, ladder.length - 1)] * ease));
  // LGS'de her yıl 2 ve daha fazla soru gelen konu (topics.lgs_avg) 21 günden uzun aralığa düşmez.
  const lgsAvg = item.topics?.lgs_avg;
  if (item.track === 'topic' && (lgsAvg ?? 0) >= 2 && interval > 21) {
    interval = 21;
    note += ' LGS\'de sık çıkan konu, en geç 3 haftada bir tekrar.';
  }
  // Seyrek çıkan konuda (yılda yarım sorudan az) aralık velinin seçtiği kat kadar açılır.
  if (item.track === 'topic' && lgsAvg != null && +lgsAvg < 0.5 && rareFactor > 1 && step > 0) {
    interval = Math.round(interval * rareFactor);
    note += ` LGS'de seyrek konu, aralık ${String(rareFactor).replace('.', ',')} kat.`;
  }
  let due = addDays(today, interval);
  // Sınavdan önceki son haftalarda her konu bir kez daha görülsün.
  const finalReview = addDays(lgsDate, -10);
  if (due > addDays(lgsDate, -7) && today < finalReview) {
    due = finalReview;
    interval = daysBetween(today, due);
    note += ' Sınav öncesi son tekrara çekildi.';
  }
  return {
    step, ease: Math.round(ease * 1000) / 1000, consecutive_wrong, interval_days: interval,
    due_date: due, state: st, last_reviewed_at: new Date().toISOString(), note, support,
  };
}

/* Bugünün oturumunu kurar: günü gelmiş maddeler, katsayı ve gecikmeye göre sıralanır,
   her birine daha önce hiç görülmemiş bir soru seçilir. remaining derse göre bugün kalan soru
   hakkıdır ve azaltılır; hakkı biten dersin maddeleri ertesi güne kalır (deferred). busy: yoğun dersler;
   onlarda destek soruları atlanır, konu tekrarı TOPIC_QUESTIONS_BUSY soru olur (shortened). */
/* shared: homeShared() (gördüğü sorular, ayrılmış benzerler, BİLSEM seviyesi); itemsReady: maddelerin önceden başlatılmış
   okuması. Sorular hafif haliyle seçilir; tam halini çağıran okur (poolFill). */
const dueItems = (track) => q(sb.from('items').select('*, topics(subject, name, sort, lgs_avg)')
  .eq('student_id', sid()).eq('track', track).eq('state', 'active').lte('due_date', localDate()));
// Hakkı kalmamış dersin maddeleri bugün gelmez (hak yalnızca azalır); onların soruları okunmaz. Kitap konuları okunur:
// sınavı geçmiş kitabın maddesi sorunun kitabına bakılarak ayrılır.
const duePool = (items, remaining) => {
  const mine = items.filter((i) => (remaining[i.topics?.subject] || 0) > 0 || i.topic_id.endsWith('.kitap-okuma'));
  return poolLight([...new Set(mine.map((i) => i.topic_id))],
    [...new Set(mine.filter((i) => i.track === 'mistake' && i.question_id && poolIsBig(i.topic_id)).map((i) => i.question_id))]);
};
// ready: önceden başlatılmış okumalar (pool: soruların hafif hali, miss: denemede kaçırdığı tarzlar, books: kitaplar).
const missedRows = (topicIds) => q(sb.from('exam_questions').select('topic_id, styles').eq('student_id', sid()).neq('outcome', 'dogru').in('topic_id', topicIds));
const bookDates = () => q(sb.from('books').select('id, exam_date').eq('student_id', sid()));
async function buildSession(track, remaining, busy = new Set(), shared = homeShared(), itemsReady = dueItems(track), ready = {}) {
  const today = localDate();
  const items = await itemsReady;
  if (!items.length) return { entries: [], shortage: 0, seconds: 0, dueCount: 0, deferred: 0, shortened: 0 };

  const topicIds = [...new Set(items.map((i) => i.topic_id))];
  const [pool, seenRows, missRows, reserved, books] = await Promise.all([
    ready.pool || duePool(items, remaining),
    shared.seen,
    ready.miss || missedRows(topicIds),
    shared.reserved,
    ready.books || (topicIds.some((t) => t.endsWith('.kitap-okuma')) ? bookDates() : []),
  ]);
  // Sınavı geçmiş kitabın hataları da gelmez (görev de o maddeleri bekletir).
  const pastBooks = new Set(books.filter((b) => b.exam_date && b.exam_date < today).map((b) => b.id));
  const bookOf = new Map(pool.filter((p) => p.book_id).map((p) => [p.id, p.book_id]));
  const seen = new Set(seenRows.map((r) => r.question_id));
  const missedStyles = {};
  for (const r of missRows) {
    const set = (missedStyles[r.topic_id] ||= new Set());
    (r.styles || []).forEach((s) => set.add(s));
  }

  const bilsemHard = items.some((i) => i.topics?.subject === 'bilsem') ? await shared.hard() : new Set();
  for (const it of items) {
    const coef = SUBJECTS[it.topics?.subject]?.coef || 1;
    // LGS'de sık çıkan konu öne geçer (yılda 3+ soru 1,5 kat, hiç çıkmayan yarı ağırlık); ağırlığı olmayan konu 1.
    const w = it.topics?.lgs_avg;
    const weight = w == null ? 1 : 0.5 + Math.min(+w, 3) / 3;
    it._priority = coef * (1 + Math.max(0, daysBetween(it.due_date, today))) * weight + Math.random() * 0.5;
  }
  items.sort((a, b) => b._priority - a._priority);

  const used = new Set();
  const entries = [];
  let seconds = 0, shortage = 0, deferred = 0, shortened = 0;
  const basePerItem = track === 'mistake' ? 1 : TOPIC_QUESTIONS_PER_REVIEW;
  const started = new Set(); // bu oturumda en az bir maddesi alınan dersler
  for (const it of items) {
    if (pastBooks.has(bookOf.get(it.question_id))) continue;
    // Emin olmadığı maddelere destek soruları eklenir; her yeni soru mümkünse farklı bir tarzda olur. Yoğun derste
    // destek soruları atlanır ve konu tekrarı kısalır: her madde en az bir kez görülsün, bütün madde ertelenmesin.
    const subject = it.topics?.subject;
    const full = basePerItem + (it.support || 0);
    const want = busy.has(subject) ? Math.min(full, track === 'mistake' ? 1 : TOPIC_QUESTIONS_BUSY) : full;
    // Tekrar yarım kalmasın: maddenin soruları dersin kalan hakkına sığmıyorsa madde ertesi güne kalır.
    // Ama dersin hakkı bir konu tekrarından küçükse (ilkokulda Hayat Bilgisi'ne günde 4 soru gibi) o dersin
    // günün ilk tekrarı yine tam yapılır; yoksa o dersten hiç tekrar gelmezdi.
    const room = remaining[subject] || 0;
    if (room < want && !(room > 0 && !started.has(subject))) { deferred += want; continue; }
    const styles = missedStyles[it.topic_id] || new Set();
    let fresh = shuffle(pool.filter((p) => p.topic_id === it.topic_id && !seen.has(p.id) && !used.has(p.id)));
    if (subject === 'bilsem') fresh = bilsemTier(fresh, bilsemHard.has(it.topic_id)); // hazır olduğu konuda zor sorular
    // Hata maddesi önce yanlış yaptığı sorunun benzerlerini alır; başka hata maddelerine ayrılmış benzerlere
    // (konu tekrarında da) dokunulmaz. Benzer yoksa konudan, kaçırdığı tarzlara yakın bir soru gelir. Kitap soruları
    // yalnızca kendi benzerleri olarak gelir (kitabın günlük sorularını önden harcamasın, başka kitaba karışmasın).
    const own = { q: new Set([it.question_id].filter(Boolean)), e: new Set(kinOf(reserved.kin, it.exam_question_id)) };
    const variants = fresh.filter((p) => isVariantOf(p, own));
    const candidates = fresh.filter((p) => !p.book_id && !isVariantOf(p, reserved))
      .sort((a, b) => overlap(b.styles, styles) - overlap(a.styles, styles));
    if (!variants.length && !candidates.length) { shortage++; continue; }
    let picked = pickVaried(variants, want);
    if (picked.length < want) picked = [...picked, ...pickVaried(candidates, want - picked.length)];
    remaining[subject] -= picked.length;
    started.add(subject);
    if (want < full) shortened++;
    picked.forEach((p, i) => { used.add(p.id); entries.push({ item: it, question: p, last: i === picked.length - 1 }); });
    seconds += picked.reduce((s, p) => s + maxSeconds(p.subject) + 15, 0);
  }
  return { entries, shortage, seconds, dueCount: items.length, deferred, shortened };
}
/* Ek çalışma: günü gelen tekrarlar bir dersin günlük sayısını doldurmuyorsa açığı kapatır.
   Takipteki konulardan en zayıf olanlardan başlar, her konudan sırayla görülmemiş bir soru alır.
   Takvimi bozmaz: sadece yanlış yapılan konunun tekrarı yarına çekilir. */
const laterItems = () => q(sb.from('items').select('*, topics(subject, name, sort, lgs_avg)')
  .eq('student_id', sid()).eq('track', 'topic').eq('state', 'active').gt('due_date', localDate()));
// early: önden okunan sorular ({ ids: konular, rows: okuma }); gereken konu orada yoksa o konu ayrıca okunur.
async function buildExtra(remaining, exclude, shared = homeShared(), itemsReady = laterItems(), early = null) {
  if (!Object.keys(remaining).some((s) => remaining[s] > 0)) return { entries: [], seconds: 0 };
  // Hakkı kalmamış dersin konusundan ek soru gelmez; onların soruları okunmaz.
  const items = (await itemsReady).filter((i) => remaining[i.topics?.subject] > 0);
  if (!items.length) return { entries: [], seconds: 0 };
  const need = [...new Set(items.map((i) => i.topic_id))];
  const [pool, seenRows, reserved] = await Promise.all([
    early ? Promise.all([early.rows, poolLight(need.filter((t) => !early.ids.has(t)))]).then((parts) => parts.flat()) : poolLight(need),
    shared.seen,
    shared.reserved,
  ]);
  const seen = new Set([...seenRows.map((r) => r.question_id), ...exclude]);
  items.sort((a, b) => (b.consecutive_wrong - a.consecutive_wrong) || (a.step - b.step) || (a.due_date < b.due_date ? -1 : 1));
  const bilsemHard = items.some((i) => i.topics?.subject === 'bilsem') ? await shared.hard() : new Set();
  const queues = items.map((it) => {
    const cands = shuffle(pool.filter((p) => p.topic_id === it.topic_id && !seen.has(p.id) && !isVariantOf(p, reserved)));
    return { it, cands: it.topics?.subject === 'bilsem' ? bilsemTier(cands, bilsemHard.has(it.topic_id)) : cands };
  });
  const entries = [];
  let seconds = 0;
  const open = (x) => x.cands.length && remaining[x.it.topics?.subject] > 0;
  while (queues.some(open)) {
    for (const x of queues) {
      if (!open(x)) continue;
      const p = x.cands.shift();
      remaining[x.it.topics.subject]--;
      entries.push({ item: x.it, question: p, last: false, extra: true });
      seconds += maxSeconds(p.subject) + 15;
    }
  }
  return { entries, seconds };
}

function overlap(a, set) { return (a || []).filter((s) => set.has(s)).length; }
// Açık hata maddelerinin kaynak soruları: bunların benzerleri o maddeye ayrılmıştır.
// kin: aynı denemenin aynı sorusunu yanlış yapan başka çocukların kayıtları (deneme kataloğu, exam_kin): onlar için
// yazılmış tekrar soruları da bu maddeye sayılır, yeniden yazılmaz. Okunamazsa boş kalır, eskisi gibi çalışır.
async function reservedVariants() {
  const [rows, kin] = await Promise.all([
    q(sb.from('items').select('question_id, exam_question_id').eq('student_id', sid()).eq('track', 'mistake').eq('state', 'active')),
    sb.rpc('exam_kin', { student: sid() }).then(({ data, error }) => (error || !data || typeof data !== 'object' ? {} : data), () => ({})),
  ]);
  return { q: new Set(rows.map((r) => r.question_id).filter(Boolean)), e: new Set(rows.flatMap((r) => kinOf(kin, r.exam_question_id))), kin };
}
const kinOf = (kin, id) => (id ? [id, ...((kin && kin[id]) || [])] : []);
const isVariantOf = (p, src) => (!!p.variant_of && src.q.has(p.variant_of)) || (!!p.variant_of_exam && src.e.has(p.variant_of_exam));
function pickVaried(candidates, n) {
  const picked = [], shown = new Set(), rest = [...candidates];
  while (picked.length < n && rest.length) {
    let best = 0, bestNew = -1;
    rest.forEach((c, i) => {
      const fresh = (c.styles || []).filter((s) => !shown.has(s)).length;
      if (fresh > bestNew) { best = i; bestNew = fresh; }
    });
    const [c] = rest.splice(best, 1);
    (c.styles || []).forEach((s) => shown.add(s));
    picked.push(c);
  }
  return picked;
}

/* Sorular sınavdaki gibi derslere göre gruplanır (LGS kitapçık sırası), ders içinde
   müfredat sırasıyla gelir. Aynı maddenin destek soruları yan yana kalır (sort kararlı). */
function examOrder(entries, order = SUBJECT_ORDER) {
  const rank = (e) => {
    const i = order.indexOf(e.question.subject || e.item.topics?.subject);
    return i < 0 ? order.length : i;
  };
  return [...entries].sort((a, b) => (rank(a) - rank(b)) || ((a.item.topics?.sort ?? 0) - (b.item.topics?.sort ?? 0)));
}

/* Konu çalışmasının soruları (öğrenci Konular sayfasında bir konu seçer; yalnızca o konudan sorular gelir). Önce hiç
   görmediği sorular, tarzları çeşitlenerek (velinin seçimi); ama konunun keep kadar görülmemiş sorusu günlük tekrarlara
   kalır. Yetmezse daha önce hep doğru yaptığı sorular, en eski cevapladığından başlayarak. Açık hata maddelerinin kaynak
   soruları ve onlara ayrılmış benzerler gelmez (hata tekrarında gelecekler); kitap soruları da gelmez. pool: konunun
   soruları; answered: soru id → { at: son cevap zamanı, wrong: hiç yanlış yaptı mı }; reserved: reservedVariants();
   n: en fazla soru; keep: tekrarlara bırakılan görülmemiş soru. */
function practicePick(pool, answered, reserved, n, keep = PRACTICE_KEEP_UNSEEN) {
  const usable = pool.filter((p) => !p.book_id && !reserved.q.has(p.id) && !isVariantOf(p, reserved));
  const fresh = usable.filter((p) => !answered.has(p.id));
  const picked = pickVaried(shuffle(fresh), Math.min(n, Math.max(0, fresh.length - keep)));
  if (picked.length < n) {
    const again = usable.filter((p) => answered.has(p.id) && !answered.get(p.id).wrong)
      .sort((a, b) => (answered.get(a.id).at < answered.get(b.id).at ? -1 : 1));
    picked.push(...again.slice(0, n - picked.length));
  }
  return picked;
}

/* Velinin "Benzer sorularla dene"si (velinin isteği, 2026-11-09): çocuk yanlış yaptığı soruyu "anladım" deyince veli
   birkaç benzer soruyla gerçekten anladığını dener. src: { questionId, examQuestionId, variantOf, styles }; pool: konunun
   soruları; seen: çocuğun daha önce cevapladığı soru id'leri. Sıra: önce o sorudan yazılmış benzerler, sonra aynı kaynaktan
   yazılmış kardeş sorular, sonra aynı tarzda sorular, sonra konunun öbür soruları. Hepsi çocuğun görmediği sorulardır; kitap
   soruları ve sorunun kendisi gelmez. En fazla n soru. */
function similarPick(src, pool, seen, n = 3) {
  const styles = new Set(src.styles || []);
  const tier = (p) => ((src.questionId && p.variant_of === src.questionId) || (src.examQuestionId && p.variant_of_exam === src.examQuestionId) ? 0
    : src.variantOf && (p.variant_of === src.variantOf || p.id === src.variantOf) ? 1
      : (p.styles || []).some((s) => styles.has(s)) ? 2 : 3);
  return shuffle(pool.filter((p) => !p.book_id && p.id !== src.questionId && !seen.has(p.id)))
    .map((p) => [tier(p), p]).sort((a, b) => a[0] - b[0]).slice(0, n).map(([, p]) => p);
}

// ---------------------------------------------------------------- öğrenci: bugün

/* Okuduğu kitabın soruları (ilkokul, source 'okuma'): sınav tarihine kadar her gün. Günlük sayı kalan soruyu sınava
   kalan güne böler, en az 10 (sınav tarihi yoksa ya da geçtiyse 10). Sorular hikâye sırasıyla gelir. Kitap soruları
   günlük plandaki ders sayılarına girmez; yanlışlar hata tekrarına girer. Sınavı geçmiş kitap da listede kalır
   (velinin isteği, 2026-12-02: "ilk kitap soruları yok olmuş… yüklenmiş kitapları dropdown ile seçsek, en son yüklenmiş
   kitap seçili gelse"): kalan soruları çözülebilir, sonucu görünür. Liste en son yüklenenden eskiye sıralıdır. */
async function loadBookWork() {
  const today = localDate();
  const id = sid(); // ikinci adımdaki okumalar da aynı öğrenciyle yapılır
  const books = await q(sb.from('books').select('id, title, exam_date, created_at').eq('student_id', id));
  if (!books.length) return [];
  const [qs, done, subs] = await Promise.all([
    q(sb.from('questions').select('id, book_id, topic_id, subject, styles, target_seconds, stem, image_path, choices, answer, hint, solution, created_at')
      .in('book_id', books.map((b) => b.id)).eq('active', true).is('variant_of', null).order('created_at')),
    q(sb.from('reviews').select('question_id, answered_at, correct').eq('student_id', id).eq('track', 'book').eq('voided', false)),
    q(sb.from('submissions').select('book_id, submitted_at').eq('student_id', id).eq('kind', 'okuma').not('submitted_at', 'is', null)),
  ]);
  const answered = new Set(done.map((r) => r.question_id));
  const rightIds = new Set(done.filter((r) => r.correct).map((r) => r.question_id));
  const answeredToday = new Set(done.filter((r) => localDate(new Date(r.answered_at)) === today).map((r) => r.question_id));
  return bookOrder(books, subs).map((b) => {
    const mine = qs.filter((x) => x.book_id === b.id);
    const open = mine.filter((x) => !answered.has(x.id));
    const doneToday = mine.filter((x) => answeredToday.has(x.id)).length;
    const past = !!b.exam_date && b.exam_date < today;
    const examIn = b.exam_date && !past ? daysBetween(today, b.exam_date) : null;
    const perDay = examIn == null ? 10 : Math.max(10, Math.ceil((open.length + doneToday) / Math.max(1, examIn)));
    const entries = open.slice(0, Math.max(0, perDay - doneToday)).map((question) => ({
      item: { id: null, track: 'book', topic_id: question.topic_id, topics: { subject: 'turkce', name: b.title, sort: 0 } }, question,
    }));
    return { book: b, total: mine.length, open: open.length, examIn, past, entries,
      solved: mine.length - open.length, right: mine.filter((x) => rightIds.has(x.id)).length };
  });
}
// Kitaplar en son yüklenenden eskiye: kitabın son gönderim zamanı, hiç gönderimi yoksa eklendiği an.
function bookOrder(books, subs) {
  const last = new Map();
  for (const s of subs || []) if (s.book_id && (!last.has(s.book_id) || s.submitted_at > last.get(s.book_id))) last.set(s.book_id, s.submitted_at);
  const at = (b) => last.get(b.id) || b.created_at || '';
  return [...books].sort((x, y) => (at(x) < at(y) ? 1 : at(x) > at(y) ? -1 : 0));
}

async function viewHome() {
  loading();
  const p = state.student;
  // Girişte önden başlatılmış okumalar (start, homeReads) varsa onlar kullanılır; yoksa şimdi başlar.
  const early = state.homeEarly;
  state.homeEarly = null;
  let reads = early && early.id === sid() && Date.now() - early.at < 20000 ? early.reads : homeReads(p?.grade);
  // BİLSEM'e sonradan eklenen konular (2026-12-08: eksik parça, gölge, çark, hafıza...) BİLSEM'i zaten açık olan çocuğa da
  // açılsın: veli Günlük planı yeniden kaydetmek zorunda kalmasın. Oturumda bir kez; olmazsa ana sayfa yine açılır.
  // Okumaları bekletmez: bir şey değiştirdiyse (yeni konu, duraklamış tekrar) okumalar yeniden yapılır.
  let synced = false;
  if (p && bilsemPerDay(p) > 0) {
    reads.shared.hard();
    if (state.bilsemSynced !== p.id) {
      synced = bilsemActivate(p).then((n) => { state.bilsemSynced = p.id; return n > 0; },
        (e) => { console.error('BİLSEM konuları açılamadı', e); return false; });
    }
  }
  // Önden okunanlardan biri hata verdiyse (v160'ta velinin gördüğü: 'invalid input syntax for type uuid: "null"',
  // 2026-12-11) ana sayfa hata göstermez: okumalar şimdi, seçili öğrenciyle yeniden yapılır.
  const usedEarly = reads === early?.reads;
  let main, planNow, changed;
  try {
    [main, planNow, changed] = await Promise.all([reads.main, planInfo(), synced, reads.shared.seen, reads.shared.reserved, reads.later]);
  } catch (e) {
    if (!usedEarly) throw e;
    if (state.student?.id !== p?.id) return; // yüklenirken çıkış yapıldı ya da çocuk değişti
    reads = homeReads(p?.grade);
    if (p && bilsemPerDay(p) > 0) reads.shared.hard();
    [main, planNow, changed] = await Promise.all([reads.main, planInfo(), synced]);
  }
  if (changed) {
    reads = homeReads(p?.grade);
    reads.shared.hard();
    main = await reads.main;
  }
  const { shared, later: laterReady } = reads;
  const [mistakeItems, topicItems, todayCount, reasons, replies, togetherRows, messages, poemLog, bookWork] = main;
  state.poemLog = poemLog;
  // Günlük plan derse göre soru sayısıdır. Önce hata tekrarları, sonra konu tekrarları hakkı kullanır;
  // kalan hak ek çalışmayla dolar. Kitap soruları ve öğrencinin kendi seçtiği konu çalışması bu sayılara girmez
  // (o gün konu çalıştı diye günü gelen tekrarlar ertelenmesin).
  const { plan, holiday, factor: holidayX } = dailyPlanToday(state.student); // tatilde katlanır
  // Bedava planda BİLSEM günde en çok bilsem_day soru (velinin isteği, 2026-12-07: "bedava ise günlük 10 soru ile limitli
  // olsun"); okul sorularının günlük sınırından ayrı sayılır (plan.js).
  if (planNow.bilsem_day != null && plan.bilsem > planNow.bilsem_day) plan.bilsem = planNow.bilsem_day;
  const dailyTarget = planTotal(plan);
  const remaining = { ...plan };
  const planCount = todayCount.filter((r) => r.track !== 'book' && r.track !== 'practice' && r.track !== 'check'); // check: velinin benzer soru denemesi
  planCount.forEach((r) => { const s = r.questions?.subject; if (s in remaining) remaining[s]--; });
  // Yoğun gün (velinin isteği, 2026-10-31): bir dersin günü gelen hata ve konu tekrarları, destek sorularıyla birlikte
  // o dersin kalan hakkını aşıyorsa o derste destek soruları atlanır, konu tekrarı 3 soru olur.
  const demand = {};
  for (const it of [...mistakeItems, ...topicItems]) {
    const s = it.topics?.subject;
    if (s) demand[s] = (demand[s] || 0) + (it.track === 'mistake' ? 1 : TOPIC_QUESTIONS_PER_REVIEW) + (it.support || 0);
  }
  const busy = new Set(Object.keys(demand).filter((s) => demand[s] > (remaining[s] || 0)));
  // Üç oturumun soruları ve yan okumaları tek yolculukta, aynı anda okunur: hak yalnızca azaldığı için şimdiki hakla
  // okunan konular sonradan gerekecek olanları kapsar. Ek çalışmada günü gelen tekrarların dolduramayacağı dersler önden
  // okunur; tekrarlar beklenenden az soru verirse eksik konu sonradan okunur (buildExtra).
  const quiet = (pr) => { pr.catch(() => {}); return pr; }; // beklenmezse hata sahipsiz kalmasın
  const dueTopics = [...new Set([...mistakeItems, ...topicItems].map((i) => i.topic_id))];
  const side = dueTopics.length ? {
    miss: quiet(missedRows(dueTopics)),
    books: dueTopics.some((t) => t.endsWith('.kitap-okuma')) ? quiet(bookDates()) : [],
  } : {};
  const mistakePool = mistakeItems.length ? quiet(duePool(mistakeItems, remaining)) : null;
  const topicPool = topicItems.length ? quiet(duePool(topicItems, remaining)) : null;
  const laterRows = await laterReady.catch(() => null);
  const extraIds = new Set((laterRows || []).filter((i) => (remaining[i.topics?.subject] || 0) > (demand[i.topics?.subject] || 0)).map((i) => i.topic_id));
  const extraPool = extraIds.size ? { ids: extraIds, rows: quiet(poolLight([...extraIds])) } : null;
  const mistake = await buildSession('mistake', remaining, busy, shared, mistakeItems, { ...side, pool: mistakePool });
  const topic = await buildSession('topic', remaining, busy, shared, topicItems, { ...side, pool: topicPool });
  const dueNow = mistake.entries.length + topic.entries.length;
  const extra = await buildExtra(remaining, [...mistake.entries, ...topic.entries].map((e) => e.question.id), shared, laterReady, extraPool);
  // Seçilen soruların tam hali (kök, şıklar, çözüm) üç oturum için birlikte okunur.
  [mistake.entries, topic.entries, extra.entries] = await Promise.all([mistake.entries, topic.entries, extra.entries].map(poolFill));
  // Yüklenirken çıkış yapıldıysa ya da veli başka çocuğa geçtiyse bu sayfa çizilmez (giriş ekranının üstüne binmesin).
  if (state.student?.id !== p?.id) return;
  // Bedava planda günde 10 soru (plan.js): önce hata tekrarı, sonra konu tekrarı, ek çalışma, kitap soruları sığar.
  // BİLSEM soruları bu sınıra sayılmaz, kesilmez: kendi günlük sayısı yukarıda sınırlandı.
  const planLeft = planDailyLeft(planNow, planCounted(todayCount));
  if (planLeft !== Infinity) {
    const secs = (list) => list.reduce((n, e) => n + maxSeconds(e.question.subject) + 15, 0);
    const [m, t, x, ...bk] = planTrim([mistake.entries, topic.entries, extra.entries, ...bookWork.map((w) => w.entries)], planLeft,
      (e) => e.question?.subject === 'bilsem');
    [[mistake, m], [topic, t], [extra, x]].forEach(([s, list]) => { if (list.length < s.entries.length) { s.entries = list; s.seconds = secs(list); } });
    bookWork.forEach((w, i) => { if (bk[i].length < w.entries.length) { w.entries = bk[i]; w.capped = true; } });
  }
  // BİLSEM soruları ana sayfada kendi kartında durur (velinin gözlemi, 2026-12-07: "BİLSEM sorularını bulamadım": sorular
  // konu tekrarı ve ek çalışmanın içine karışıyordu, adı hiçbir yerde geçmiyordu). Günü gelen BİLSEM konu tekrarları ve
  // BİLSEM'in ek çalışma soruları tek oturumda toplanır; takvim ve kayıt aynı kalır (madde 'topic', ek soru 'extra').
  const isBilsem = (e) => e.question?.subject === 'bilsem';
  const secsOf = (list) => list.reduce((n, e) => n + maxSeconds(e.question.subject) + 15, 0);
  const bilsem = { entries: [...topic.entries.filter(isBilsem), ...extra.entries.filter(isBilsem)] };
  bilsem.seconds = secsOf(bilsem.entries);
  if (bilsem.entries.length) {
    for (const s of [topic, extra]) { s.entries = s.entries.filter((e) => !isBilsem(e)); s.seconds = secsOf(s.entries); }
  }
  const bilsemDone = todayCount.filter((r) => r.questions?.subject === 'bilsem' && (r.track === 'topic' || r.track === 'extra')).length;
  state.cache = { mistake, topic, extra, bilsem };
  // Inside the family's tablet lock app: tell it how much of today's work is left (plan.js).
  if (state.profile?.role === 'student' && state.profile.id === p?.id) {
    lockTell(lockDayReport(state.profile, localDate(), [...mistake.entries, ...topic.entries, ...bilsem.entries], todayCount));
  }

  const hour = new Date().getHours();
  const hello = hour < 12 ? 'Günaydın' : hour < 18 ? 'İyi günler' : 'İyi akşamlar';
  const name = state.profile.display_name || '';

  // Ana sayfa sade: selam, bir mesaj ya da şaka, sonra yalnızca hata tekrarı ve konu tekrarı. Yanlışların nedenini
  // seçme ve birlikte bakılacaklar hata tekrarı kartında, ek çalışma konu tekrarı kartında, son yüklemeler Deneme
  // sekmesinde. lead: ana düğmeden önce gelen iş (öncelikli), tail: kartın altındaki ek bölüm.
  const sessionCard = (track, title, s, { lead = null, tail = null } = {}) => {
    const n = s.entries.length;
    const doneToday = todayCount.filter((r) => r.track === track && !(track === 'topic' && r.questions?.subject === 'bilsem')).length; // BİLSEM kendi kartında sayılır
    // data-track: kartın başlığındaki simge (theme.css); "go": günün asıl "Başla" düğmesi sarı.
    return h('section', { class: 'card task' + (n || lead || tail ? '' : ' done'), 'data-track': track },
      h('div', { class: 'spread' }, h('p', { class: 'label' }, title),
        doneToday ? h('span', { class: 'tag green' }, `Bugün ${doneToday} soru çözdün`) : null),
      lead,
      n
        ? [h('div', { class: 'row' }, h('span', { class: 'big num' }, n), h('span', { class: 'muted' }, `soru · yaklaşık ${Math.max(1, Math.round(s.seconds / 60))} dakika`)),
           h('button', { class: lead ? 'block' : 'primary go block', onclick: () => runSession(track, s) }, 'Başla')]
        : h('p', { class: 'muted' }, doneToday ? 'Bugünlük bu kadar. Aferin.' : 'Bugün tekrar edilecek soru yok.'),
      s.shortage ? h('p', { class: 'small muted' }, `${s.shortage} konu için yeni soru hazırlanıyor, yarın gelecek.`) : null,
      s.shortened ? h('p', { class: 'small muted' }, `Bugün yoğun gün: ${s.shortened} tekrar kısa tutuldu, destek soruları sonraki günlere kaldı.`) : null,
      s.deferred ? h('p', { class: 'small muted' }, `${s.deferred} soru günlük sınıra takıldı, yarın gelecek. Velin sınırı Ayarlar'dan artırabilir.`) : null,
      tail);
  };
  const reasonsLead = reasons.length ? h('div', { class: 'note small stack', style: 'gap: 8px; border-left: 4px solid var(--red); margin: 8px 0' },
    h('p', {}, h('b', { style: 'color: var(--red)' }, 'Önce bu: '), `${reasons.length} yanlışın nedenini seç. Her soruya bir dokunuş; sonra benim yorumumu da görebilirsin.`),
    h('button', { class: 'primary block', onclick: () => go('reasons') }, 'Nedenleri seç')) : null;
  const togetherTail = togetherRows.length ? h('div', { class: 'subtask spread' },
    h('span', { class: 'small' }, `Birlikte bakılacak ${togetherRows.length} soru var.`),
    h('button', { class: 'ghost small', onclick: () => go('together') }, 'Listeyi aç')) : null;
  const extraTail = extra.entries.length ? h('div', { class: 'subtask stack', style: 'gap: 8px' },
    h('div', { class: 'spread' }, h('b', {}, 'Ek çalışma'),
      h('span', { class: 'small muted num' }, `${extra.entries.length} soru · yaklaşık ${Math.max(1, Math.round(extra.seconds / 60))} dakika`)),
    h('p', { class: 'small muted' }, `Günlük hedef ${dailyTarget - (plan.bilsem || 0)} soru, bugün ${planCount.filter((r) => r.questions?.subject !== 'bilsem').length}. Tekrarlardan sonra hedefi tamamlamak için; en zayıf konularından başlıyor.`),
    h('button', { class: dueNow ? 'block' : 'primary block', onclick: () => runSession('extra', extra) }, 'Ek çalışmaya başla')) : null;
  // Okuduğu kitapların soruları konu tekrarı kartının altında (ana sayfaya yeni kart eklenmez).
  // Birden çok kitap varsa açılır listeden seçilir; en son yüklenen seçili gelir (velinin isteği, 2026-12-02). Sınavı
  // geçmiş kitap da listede durur. Çocuğun bu oturumdaki seçimi hatırlanır (state.bookPick).
  const bookBody = (w) => [
    h('div', { class: 'spread' }, bookWork.length > 1 ? null : h('b', {}, `📚 ${w.book.title}`),
      w.examIn != null ? h('span', { class: 'small muted' }, w.examIn === 0 ? 'Sınav bugün' : w.examIn === 1 ? 'Sınav yarın' : `Sınava ${w.examIn} gün`)
        : w.past ? h('span', { class: 'small muted' }, `Sınavı geçti (${fmtDate(w.book.exam_date)})`) : null),
    w.solved ? h('p', { class: 'small muted' }, `Çözdüğün ${w.solved} sorunun ${w.right} tanesi doğru.`) : null,
    !w.total ? h('p', { class: 'small muted' }, 'Sayfaların geldi; sorular hazırlanıyor.')
      : w.entries.length
        ? [h('p', { class: 'small muted' }, `Bugün ${w.entries.length} soru · bu kitapta ${w.open} soru kaldı`),
           h('button', { class: 'block', onclick: () => runSession('book', { entries: w.entries, seconds: 0 }) }, 'Kitap sorularına başla')]
        : h('p', { class: 'small muted' }, w.capped ? 'Kitap soruları yarın devam edecek.' : w.open ? `Bugünkü kitap soruları tamam ✓ (${w.open} soru kaldı)` : 'Bu kitabın bütün sorularını çözdün 🎉')];
  let bookTail = null;
  if (bookWork.length) {
    const body = h('div', { class: 'stack book-body', style: 'gap: 8px' });
    const pick = (id) => { const w = bookWork.find((x) => x.book.id === id) || bookWork[0]; state.bookPick = w.book.id; fill(body, bookBody(w)); };
    const sel = bookWork.length > 1 ? h('select', { id: 'book-pick', 'aria-label': 'Kitap seç' },
      bookWork.map((w) => h('option', { value: w.book.id }, `📚 ${w.book.title}`))) : null;
    const first = bookWork.find((x) => x.book.id === state.bookPick) || bookWork[0];
    if (sel) { sel.value = first.book.id; sel.addEventListener('change', () => pick(sel.value)); }
    pick(first.book.id);
    bookTail = h('div', { class: 'subtask stack book-tail', style: 'gap: 8px' }, sel, body);
  }
  const topicTail = [extraTail, bookTail].filter(Boolean);
  // BİLSEM kartı: veli BİLSEM'i açtıysa her gün görünür; soru kalmadıysa "tamam" der. Hata ve konu tekrarından önce
  // gelir (velinin isteği, 2026-12-11: "sınava az kaldı, o çıksın, sonra hata ve konu tekrarları").
  const bilsemN = bilsem.entries.length;
  const bilsemCard = !bilsemPerDay(state.student) ? null : h('section', { class: 'card task bilsem-task' + (bilsemN ? '' : ' done'), 'data-track': 'bilsem' },
    h('div', { class: 'spread' }, h('p', { class: 'label' }, 'BİLSEM alıştırması'),
      bilsemDone ? h('span', { class: 'tag green' }, `Bugün ${bilsemDone} soru çözdün`) : null),
    bilsemN
      ? [h('div', { class: 'row' }, h('span', { class: 'big num' }, bilsemN), h('span', { class: 'muted' }, `soru · yaklaşık ${Math.max(1, Math.round(bilsem.seconds / 60))} dakika`)),
         h('button', { class: 'primary go block', onclick: () => runSession('topic', bilsem) }, 'BİLSEM sorularına başla')]
      : h('p', { class: 'muted' }, bilsemDone ? 'Bugünkü BİLSEM soruların tamam. Aferin.' : 'Bugün BİLSEM sorusu yok.'));

  render(
    h('header', { class: 'stack', style: 'gap: 4px' },
      h('p', { class: 'label' }, new Date().toLocaleDateString(LOCALE, { weekday: 'long', day: 'numeric', month: 'long' })),
      h('h1', {}, playfulGreeting(name) || (name ? `${hello}, ${name}` : hello)),
      isLgsStudent(state.student) ? h('p', { class: 'muted' }, `LGS'ye ${daysBetween(localDate(), state.student.lgs_date)} gün var.`) : null,
      holiday ? h('p', { class: 'small muted holiday-line' }, `🏖️ ${holiday.name}: bugün hedefin ${fmtFactor(holidayX)} kat, ${dailyTarget} soru.`) : null,
      // Bedava planın günlük sınırı: çocuk yalnızca durumu görür, teklif yalnızca velide (plan.js).
      planLeft === Infinity ? null : h('p', { class: 'small muted quota-line' }, planLeft > 0
        ? `Bugün ${planNow.daily_questions} sorunun ${planNow.daily_questions - planLeft} tanesini çözdün.`
        : `Bugünlük bu kadar: ${planNow.daily_questions} sorunu çözdün. Yarın yenileri gelecek.`)),
    // Kahramanı besleme açıksa kahraman burada konuşur: acıkınca yardım ister, çalışmaya çağırır (feed.js). Kapalıysa görünmez.
    feedHomeCard(),
    // Mesaj yoksa ara sıra (üç girişte bir kadar) bir fıkra, bilmece ya da şiir; gün yorucu geçmesin.
    !messages.length && !replies.length && Math.random() < 0.3 ? jokeCard() : null,
    messages.map((m) => {
      const card = h('section', { class: 'card msg-card' },
        h('p', { class: 'label' }, m.signature ? `${m.signature} yazdı` : 'Sana bir mesaj var'),
        h('p', { class: 'msg own-text' }, m.body),
        h('button', { class: 'ghost small', onclick: async () => {
          card.remove();
          await sb.from('family_messages').update({ seen_at: new Date().toISOString() }).eq('id', m.id);
        } }, 'Okudum ❤'));
      return card;
    }),
    bilsemCard,
    sessionCard('mistake', 'Hata tekrarı', mistake, { lead: reasonsLead, tail: togetherTail }),
    sessionCard('topic', 'Konu tekrarı', topic, { tail: topicTail.length ? topicTail : null }),
    // "Soruda sorun var" bildirimlerine gelen cevaplar kendi sayfasında durur (velinin isteği, 2026-12-11: "bildirdiğin
    // soruya baktım kısımlarını başka yere almak istemiştim"; ana sayfa kalabalık olmasın). Burada yalnızca haber verilir.
    replies.length ? h('section', { class: 'card' }, h('div', { class: 'spread' },
      h('span', { class: 'small' }, replies.length === 1 ? 'Bildirdiğin bir soruya baktım.' : `Bildirdiğin ${replies.length} soruya baktım.`),
      h('button', { class: 'ghost small', onclick: () => go('cevaplar') }, 'Cevabı gör'))) : null,
  );
}

/* Öğrencinin "Soruda sorun var" bildirimlerine gelen cevaplar: "Okudum" deyince kapanır. Ana sayfadan buraya taşındı. */
// Okunmamış cevaplar: havuzdaki sorular (question_feedback) ve çocuğun kendi bildirdiği anlatım kartları ile kelimeler
// (content_feedback; sözlü çalışmayı yetişkin bildirir, cevabı Rapor sayfasındadır). İçerik tablosu okunamazsa ana sayfa
// bozulmaz: o cevaplar gelmez.
const CONTENT_SOURCE = { lesson: 'Konu anlatımı', oral: 'Sözlü çalışma', word: 'Kelime' };
async function unreadReplies() {
  const id = sid();
  const [a, b] = await Promise.all([
    q(sb.from('question_feedback').select('id, kind, verdict, response, questions(stem, subject)')
      .eq('student_id', id).not('response', 'is', null).eq('response_seen', false).order('checked_at')),
    sb.from('content_feedback').select('id, kind, verdict, response, source, shown')
      .eq('student_id', id).in('source', ['lesson', 'word']).not('response', 'is', null).eq('response_seen', false).order('checked_at')
      .then(({ data }) => (data || []).map((r) => ({ ...r, content: true })), () => []),
  ]);
  return [...a, ...b];
}
async function viewReplies() {
  loading();
  const replies = await unreadReplies();
  const empty = h('p', { class: 'muted', hidden: replies.length > 0 }, 'Okunmamış cevap yok.');
  const cards = replies.map((r) => {
    const card = h('section', { class: 'card msg-card' },
      h('div', { class: 'spread' }, h('p', { class: 'label' }, 'Bildirdiğin soruya baktım'),
        h('span', { class: 'tag ' + (r.verdict === 'soru_hatali' ? 'green' : '') }, r.verdict === 'soru_hatali' ? 'Haklıydın' : 'Kontrol ettim')),
      r.questions?.stem ? h('p', { class: 'small muted' }, r.questions.subject ? [subjTag(r.questions.subject), ' '] : null,
        r.questions.stem.slice(0, 120) + (r.questions.stem.length > 120 ? '…' : '')) : null,
      r.content ? h('p', { class: 'small muted' }, h('span', { class: 'tag' }, CONTENT_SOURCE[r.source] || 'İçerik'), ' ',
        (r.shown || '').slice(0, 120) + ((r.shown || '').length > 120 ? '…' : '')) : null,
      h('div', { class: 'note teacher' }, r.response),
      h('button', { class: 'ghost small', onclick: async () => {
        await sb.from(r.content ? 'content_feedback' : 'question_feedback').update({ response_seen: true }).eq('id', r.id);
        card.remove();
        if (!document.querySelector('#app .msg-card')) empty.hidden = false;
      } }, 'Okudum'));
    return card;
  });
  render(
    h('header', { class: 'stack', style: 'gap: 6px' },
      h('h1', {}, 'Bildirdiğin sorular'),
      h('p', { class: 'muted' }, '"Soruda sorun var" dediğin sorulara baktım. Okuduğunu "Okudum" ile kapat.')),
    cards, empty);
}

// Bedava planda yüklemeler sırada bekler (görev günde belli sayıda fotoğraf işler): "bir saat içinde" denmez.
function statusTag(status) {
  const map = {
    submitted: ['Sırada, bir saat içinde işlenecek', 'amber'],
    processing: ['İşleniyor', 'amber'],
    done: ['İşlendi', 'green'],
    error: ['Sorun var', 'red'],
  };
  const [label, c] = map[status] || [status, ''];
  const tag = h('span', { class: 'tag ' + c }, label);
  if (status === 'submitted') planInfo().then((info) => { if (planQueued(info)) tag.replaceChildren(t('Sırada, sıra gelince işlenecek')); });
  return tag;
}

// ---------------------------------------------------------------- öğrenci: soru oturumu

// Eksik konuların kısa anlatımları (saatlik iş yazar, topic_status.lesson). Anlatım o konunun sorusunda "Anlamadım"
// deyince ya da yardım isteyince açılır; öğrencinin Konular'daki konu sayfasında da durur.
let gapLessons = new Map();
function loadGapLessons() {
  const id = sid();
  sb.from('topic_status').select('topic_id, lesson').eq('student_id', id).in('status', ['gap', 'active']).not('lesson', 'is', null)
    .then(({ data }) => { if (sid() === id) gapLessons = new Map((data || []).map((r) => [r.topic_id, r.lesson])); });
  lessonIndex();
}

// Ortak konu anlatımı (velinin isteği, 2026-12-05; lesson.js, topic_lessons): her konu için bir kez yazılmış, kartlı ve
// ara sorulu anlatım. Konunun sayfasında durur; soru çözerken "Anlamadım" deyince de açılır (kişiye özel kısa anlatımı
// yoksa). lessonIds: anlatımı olan konular; oturumda bir kez okunur, tablo yoksa boş kalır.
let lessonIds = new Set(), lessonIndexP = null;
function lessonIndex() {
  if (!lessonIndexP) {
    lessonIndexP = sb.from('topic_lessons').select('topic_id')
      .then(({ data, error }) => { lessonIds = new Set(error ? [] : (data || []).map((r) => r.topic_id)); return lessonIds; }, () => lessonIds);
  }
  return lessonIndexP;
}
async function lessonLoad(topicId) {
  const { data, error } = await sb.from('topic_lessons').select('topic_id, summary, pre, cards').eq('topic_id', topicId).maybeSingle();
  return error ? null : lessonClean(data);
}
// Çocuğun anlatımı açması ve bitirmesi (lesson_runs; veli bakarken yazılmaz). Yazılamazsa anlatım yine çalışır.
async function lessonRunOpen(topicId) {
  if (isParentView()) return;
  try {
    const { data, error } = await sb.from('lesson_runs').select('opens').eq('student_id', sid()).eq('topic_id', topicId).maybeSingle();
    if (error) return;
    if (data) await sb.from('lesson_runs').update({ opens: data.opens + 1 }).eq('student_id', sid()).eq('topic_id', topicId);
    else await sb.from('lesson_runs').insert({ student_id: sid(), topic_id: topicId });
  } catch (e) { /* kayıt yazılamadı */ }
}
function lessonRunFinish(topicId, p) {
  if (isParentView()) return;
  sb.from('lesson_runs').update({ finished_at: new Date().toISOString(), pre_missed: Math.min(10, p.preMissed), ask_wrong: Math.min(200, p.askWrong), path: p.path })
    .eq('student_id', sid()).eq('topic_id', topicId).then(() => {}, () => {});
}
// Çocuğun o dersteki son 30 cevabı (anlatımın yolu için: lessonPath). Okunamazsa null: ön bilgi soruları karar verir.
async function lessonRecent(subject) {
  try {
    const { data, error } = await sb.from('reviews').select('correct, items!inner(student_id), questions!inner(subject)')
      .eq('items.student_id', sid()).eq('questions.subject', subject).order('answered_at', { ascending: false }).limit(30);
    return error || !data ? null : { n: data.length, right: data.filter((r) => r.correct).length };
  } catch (e) { return null; }
}
function openLesson(topicId) {
  state.lessonId = topicId;
  state.lessonBack = [];
  state.lessonResume = null;
  go('anlatim');
}
// Anlatım sayfası. Ön bilgi sorusunu bilemeyince "Önce bunu öğrenelim" denirse o temel konunun anlatımı açılır
// (state.lessonBack: dönülecek anlatım ve kaldığı aşama); bitince asıl anlatıma kaldığı yerden dönülür.
async function viewLesson() {
  const id = state.lessonId;
  if (!id) return go('topics', 'replace'); // sayfa yenilendi: hangi konu olduğu bilinmiyor
  loading();
  const [topic, lesson, index] = await Promise.all([
    q(sb.from('topics').select('id, subject, name').eq('id', id).maybeSingle()), lessonLoad(id), lessonIndex()]);
  if (!topic || !lesson) return go(state.topicId ? 'konu' : 'topics', 'replace');
  const preIds = lesson.pre.map((p) => p.topic_id).filter((t) => t && index.has(t));
  const names = new Map(preIds.length ? (await q(sb.from('topics').select('id, name').in('id', preIds))).map((t) => [t.id, t.name]) : []);
  const recent = await lessonRecent(topic.subject);
  const back = (state.lessonBack || []).at(-1);
  const resumed = state.lessonResume?.id === id, resume = resumed ? state.lessonResume.stage : 0;
  state.lessonResume = null;
  lessonRunOpen(id);
  render(
    h('header', { class: 'stack', style: 'gap: 6px' },
      h('div', { class: 'row' }, subjTag(topic.subject), h('span', { class: 'tag' }, 'Konu anlatımı')),
      h('h1', {}, topic.name),
      back ? h('p', { class: 'small muted' }, `Bunu bitirince "${back.name}" anlatımına kaldığın yerden döneceksin.`) : null),
    h('section', { class: 'card' }, lessonView(lesson, {
      report: lessonReport(id),
      start: resume,
      recent,
      detail: resumed, // temel anlatımından dönen çocuk ön bilgide takılmıştı: ayrıntılı yol
      preLesson: (t) => names.get(t) || null,
      // En çok üç kat geriye gidilir (temelin temeli); daha derinde yalnızca kısa anlatım gösterilir.
      onPre: (state.lessonBack || []).length < 3 ? (t, stage) => {
        state.lessonBack = [...(state.lessonBack || []), { id, stage, name: topic.name }];
        state.lessonId = t;
        viewLesson();
      } : null,
      onDone: back ? () => { state.lessonBack = state.lessonBack.slice(0, -1); state.lessonResume = { id: back.id, stage: back.stage }; state.lessonId = back.id; viewLesson(); }
        : state.topicId === id ? () => go('konu') : null,
      doneLabel: back ? `Asıl konuya dön: ${back.name}` : 'Bu konudan soru çöz',
      onProgress: (p) => { if (p.finished) lessonRunFinish(id, p); },
    })));
}

// returnTo: "Ara ver" ve oturum sonu düğmesinin açtığı sayfa (konu çalışmasında konunun sayfası).
function runSession(track, s, returnTo = 'home') {
  loadGapLessons();
  state.session = { track, returnTo, entries: examOrder(s.entries, studentSubjects(state.student)), index: 0, results: new Map(), stats: { correct: 0, total: 0 }, together: [] };
  pushOverlay('session'); // geri tuşu önce sorsun; oturum bitince tek geri ana sayfaya döner
  showQuestion();
}

function showQuestion() {
  const ss = state.session;
  if (ss.index >= ss.entries.length) return showSessionEnd();
  const entry = ss.entries[ss.index];
  const { item, question } = entry;
  const subject = question.subject;
  const target = maxSeconds(subject);
  let startedAt = Date.now();
  window.speechSynthesis?.cancel(); // önceki sorunun ya da anlatımın sesi yeni soruya taşmasın
  // Görsel hafıza sorusu: önce yalnızca görsel, süre bitince görsel gider, soru ve şıklar gelir (bilsemIsMemory).
  const memory = bilsemIsMemory(question);
  let memoLeft = memory ? BILSEM_MEMORY_SECONDS : 0, memoId = null;
  // Ders bölümünde kaçıncı soru: "Matematik 3 / 8".
  const sameSubject = ss.entries.filter((en) => en.question.subject === subject);
  const sectionNo = sameSubject.indexOf(entry) + 1, sectionLen = sameSubject.length;
  // Kaydedilen süre: soruyu açtığı andan son şıkkı seçtiği ana kadar (emin olma ölçeğini işaretlemek eklenmez). Ekrandaki
  // sayaç cevabı onaylayana kadar işler: şık seçince durup başka şıkka geçince ileri atlıyordu, çocuk süre durdu sanıyordu
  // (velinin gözlemi, 2026-12-05). Onaylayınca sayaç kaydedilen sürede durur.
  let selected = null, chosenAt = null, hintUsed = false, confidence = null, timerId, clockLocked = false, recallAt = null;

  const timer = h('span', { class: 'timer num' }, '0:00');
  const tick = () => {
    if (memoLeft > 0) { timer.textContent = fmtDuration(memoLeft); return; } // bakma süresi: geri sayım
    const sec = Math.round(((clockLocked && chosenAt ? chosenAt : recallAt || Date.now()) - startedAt) / 1000);
    timer.textContent = `${fmtDuration(sec)} / ${fmtDuration(target)}`;
    timer.classList.toggle('over', sec > target);
  };
  tick();
  timerId = setInterval(tick, 1000);
  state.leaveOverlay = () => { clearInterval(timerId); clearInterval(memoId); window.speechSynthesis?.cancel(); }; // geri tuşuyla ara verilirse sayaç durur

  const choiceBtns = ['A', 'B', 'C', 'D'].filter((k) => question.choices?.[k] !== undefined).map((k) =>
    h('button', { class: 'choice', 'aria-pressed': 'false', onclick: () => {
      selected = k;
      chosenAt = Date.now();
      choiceBtns.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.k === k)));
      confirmRow.hidden = false;
      inkPicked();
      // Uzun soruda "Cevabı gönder" ekranın altında kalırsa çocuk aramasın: görünene kadar kendiliğinden kayar.
      confirmRow.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
    }, 'data-k': k }, h('b', {}, k), h('span', {}, question.choices[k])));

  // Okulda henüz işlenmemiş konu: soru sayılmaz, konu işlenene kadar bekletilir.
  // Önce sorar (velinin isteği, 2026-11-09): tek dokunuş bütün konuyu bekletiyordu; "Vazgeç" öne çıkar.
  const notTaughtBtn = h('button', { class: 'ghost small muted', onclick: async () => {
    const sure = await askDialog({
      title: 'Bu konuyu okulda işlemediniz mi?',
      text: `${item.topics?.name ? `"${item.topics.name}" konusunu` : 'Bu konuyu'} okulda henüz işlemediyseniz "Evet" de: konu işlenene kadar bu konudan soru gelmez. `
        + 'İşlediniz ama soru zor geldiyse vazgeç ve çözmeyi dene.',
      actions: [{ label: 'Vazgeç, soruyu çözeceğim', value: false, cls: 'primary block' }, { label: 'Evet, henüz işlemedik', value: true, cls: 'block' }],
      cancel: false,
    });
    if (!sure) return;
    clearInterval(timerId);
    notTaughtBtn.disabled = true;
    try {
      await q(sb.from('topic_status').upsert({ student_id: sid(), topic_id: item.topic_id, status: 'not_taught', updated_at: new Date().toISOString() }));
      await q(sb.from('items').update({ state: 'paused' }).eq('student_id', sid()).eq('topic_id', item.topic_id).neq('state', 'done'));
    } catch (e) { notTaughtBtn.disabled = false; return toast('Kaydedilemedi, tekrar dene.'); }
    const rest = ss.entries.slice(ss.index + 1).filter((en) => en.item.topic_id !== item.topic_id);
    ss.entries = [...ss.entries.slice(0, ss.index), ...rest];
    toast('Tamam, bu konu işlenene kadar sormayacağım.');
    showQuestion();
  } }, 'Bu konuyu okulda henüz işlemedik');

  const hintBox = h('div', { class: 'note', hidden: true }, question.hint || '');
  const hintBtn = question.hint ? h('button', { class: 'ghost small', onclick: () => {
    hintUsed = true; hintBox.hidden = false; hintBtn.remove();
  } }, 'İpucu göster') : null;

  // Cevaptan önce "Konuyu hatırla" (velinin isteği, 2026-12-14: "çocuk unutmuş anlamlarını, her soru geldiğinde şaşırıyor,
  // şöyle bir tekrar ediverse hatırlayacak... zaten çocuk ders çalışıyor, tekrar etsin sonra soruyu çözsün"; denemede
  // kesinlikle yok). Konunun ortak anlatımı sorunun altında açılır. Açıkken süre işlemez; anlatıma bakıp verdiği cevap
  // ipucuyla verilmiş sayılır (hint_used): doğruysa da "rahat bildi" olmaz, soru yakında yeniden gelir.
  const recallStop = () => {
    if (!recallAt) return;
    const gap = Date.now() - recallAt;
    startedAt += gap;
    if (chosenAt && chosenAt < recallAt) chosenAt += gap;
    recallAt = null;
  };
  const recallTopic = question.topic_id || item.topic_id;
  // Anlatımı olan konuların listesi oturum başında okunur; ilk soruda henüz gelmemiş olabilir, gelince düğme eklenir.
  const recallBox = !memory && item.track !== 'book' && ['topic', 'mistake', 'extra', 'practice'].includes(ss.track) && recallTopic
    ? h('div', { class: 'lesson-recall' }) : null;
  if (recallBox) lessonIndex().then((ids) => { if (!ids.has(recallTopic) || answered) return; recallBox.append(h('details', { class: 'lesson-inline', ontoggle: async (e) => {
      const box = e.currentTarget;
      if (answered) return;
      if (!box.open) { recallStop(); return tick(); }
      hintUsed = true;
      recallAt = Date.now();
      if (box.dataset.loaded) return;
      box.dataset.loaded = '1';
      const lesson = await lessonLoad(recallTopic);
      if (!lesson) return box.append(h('p', { class: 'small error' }, 'Anlatım yüklenemedi, tekrar dene.'));
      lessonRunOpen(recallTopic);
      box.append(lessonView(lesson, { report: lessonReport(recallTopic), onProgress: (p) => { if (p.finished) lessonRunFinish(recallTopic, p); } }));
    } }, h('summary', {}, '📖 Konuyu hatırla'))); });

  // Geri bildirim için: bu sorunun kaydı ve takvim değişmeden önceki hali.
  let answered = false, reviewId = null, reviewSaved = null, gradePromise = null, prevItem = null, myResult = null, mistakeItemId = null;
  const itemSnapshot = () => ({
    step: item.step, ease: item.ease, consecutive_wrong: item.consecutive_wrong, interval_days: item.interval_days,
    due_date: item.due_date, state: item.state, last_reviewed_at: item.last_reviewed_at, note: item.note,
  });

  // help: "Bunu birlikte bakalım" ile boş geçti. Bilinmeyen sayılır (yanlış gibi takvime işler),
  // oturum sonunda ve raporda birlikte bakılacaklar listesine girer.
  const submit = async (help = false) => {
    if (answered || (!help && (!selected || !confidence))) return;
    recallStop();
    answered = true;
    clearInterval(timerId);
    listenReveal(stemEl);
    if (recallBox) recallBox.hidden = true; // cevaptan sonra anlatım geri bildirimin içinde durur
    if (memory && qImg) { qImg.hidden = false; memoNote.hidden = true; } // cevaptan sonra şekiller yeniden görünür: çözümü görerek okusun
    if (help) { selected = null; confidence = null; }
    else { clockLocked = true; tick(); }
    const duration = Math.round(((help ? Date.now() : chosenAt || Date.now()) - startedAt) / 1000);
    const correct = !help && selected === question.answer;
    const confident = confidence === 100;
    const overTime = duration > target;
    // Süre LGS'deki payı kadar: aşılırsa doğru da olsa "rahat bildi" sayılmaz.
    const strong = correct && confident && !hintUsed && duration <= target;
    confirmRow.hidden = true;
    helpBtn.disabled = true;
    choiceBtns.forEach((b) => {
      b.disabled = true;
      b.setAttribute('aria-pressed', String(b.dataset.k === selected));
      if (b.dataset.k === question.answer) b.classList.add('right');
      else if (b.dataset.k === selected) b.classList.add('wrong');
    });
    ss.stats.total++; if (correct) ss.stats.correct++;
    // Antrenman (army.js, trainSlot): üst üste doğru sayısı ve düşüş sırası; boş geçilen soru seriyi bozar, sahnesi yok.
    ss.streak = correct ? (ss.streak || 0) + 1 : 0;
    if (!correct && !help) ss.falls = (ss.falls || 0) + 1;
    const list = ss.results.get(item.id) || [];
    // track ve target: oturum sonundaki uzaylı savaşında zor soru (el bombası) için (army.js, battleHard).
    myResult = { correct, strong, confidence, hint: !!hintUsed, slow: overTime, track: entry.extra ? 'extra' : item.track, target: question.target_seconds };
    list.push(myResult);
    ss.results.set(item.id, list);
    // Birlikte bakılacaklar: boş geçtiği ya da tahminle yanlış yaptığı soru (yanlıştan sonra "anlamadım" da eklenir).
    // Tahminle doğru yaptığı girmez (velinin sorusu, 2026-12-13: liste çok uzuyordu); o konu zaten farklı sorularla gelir.
    const together = help || (confidence === 25 && !correct) ? { question, answer: selected, correct, kind: help ? 'help' : 'guess', topic: item.topics?.name } : null;
    if (together) ss.together.push(together);

    const coachNote = !correct && confidence >= 75
      ? 'Emin olduğun hâlde yanlış: burada bir kavramı farklı biliyor olabilirsin. Çözümü dikkatle oku.'
      : correct && confidence <= 50 ? 'Doğru, ama tahmine yakındı. Bu konuyu farklı sorularla biraz daha göreceğiz.'
      : correct && overTime ? `Doğru, ama ${fmtDuration(duration)} sürdü. ${isLgsStudent(state.student) ? `LGS'de ${SUBJECTS[subject].name} sorusuna` : 'Böyle bir soruya'} en fazla ${fmtDuration(target)} ayırabilirsin; bu konuyu biraz daha hızlandıracağız.`
      : null;
    // Yanlışta kendi beyanı istenir (isteğe bağlı): veli raporunda "yanlışı anladı mı?" sorusunu cevaplar.
    // "Anlamadım" derse konu anlatımı bağlantısı açılır.
    let understoodRow = null;
    // Kitap sorusunda konu anlatımı yok; kitabın o bölümüne bakılır.
    const yt = item.track === 'book' ? null
      : h('a', { class: 'btn', hidden: !help || null, href: youtubeSearch(item.topics?.name || SUBJECTS[subject]?.name), target: '_blank', rel: 'noopener' }, 'YouTube’da konu anlatımı');
    const gapText = item.track === 'book' ? null : gapLessons.get(question.topic_id || item.topic_id);
    // Kişiye özel kısa anlatımı yoksa konunun ortak anlatımı (varsa) burada açılır; ilk açılışta yüklenir.
    // Her cevabın ardından görünür, doğru cevapta da (velinin isteği, 2026-12-14: "çocuk isterse konuyu şöyle bir gözden
    // geçirir... sorular yardım ediyor hatırlamasına ama konu eksiği olduğu için zorlanıyor"; cevaptan önce değil).
    // Doğru cevaptan sonra kısa yol, yanlışta ve boş geçince ayrıntılı yol.
    const lessonTopic = !gapText && item.track !== 'book' && lessonIds.has(question.topic_id || item.topic_id) ? (question.topic_id || item.topic_id) : null;
    const gapBox = gapText ? h('details', { class: 'small' }, h('summary', {}, '📖 Bu konunun kısa anlatımı'),
      h('div', { class: 'note teacher', style: 'margin-top: 6px' }, gapText))
      : lessonTopic ? h('details', { class: 'lesson-inline', ontoggle: async (e) => {
        const box = e.currentTarget;
        if (!box.open || box.dataset.loaded) return;
        box.dataset.loaded = '1';
        const lesson = await lessonLoad(lessonTopic);
        if (!lesson) return;
        lessonRunOpen(lessonTopic);
        box.append(lessonView(lesson, { detail: !correct, report: lessonReport(lessonTopic), onProgress: (p) => { if (p.finished) lessonRunFinish(lessonTopic, p); } }));
      } }, h('summary', {}, '📖 Bu konunun anlatımı')) : null;
    if (!correct && !help) {
      const btns = [[true, 'Anladım'], [false, 'Anlamadım']].map(([v, label]) => h('button', { class: 'chip', 'aria-pressed': 'false', onclick: async (e) => {
        btns.forEach((b) => b.setAttribute('aria-pressed', String(b === e.currentTarget)));
        if (yt) yt.hidden = v;
        // "Anlamadım" dediği yanlış da birlikte bakılacaklara girer.
        const mine = ss.together.find((t) => t.question === question);
        if (!v && !mine) ss.together.push({ question, answer: selected, correct, kind: 'notUnderstood', topic: item.topics?.name });
        if (v && mine?.kind === 'notUnderstood') ss.together.splice(ss.together.indexOf(mine), 1);
        try {
          await reviewSaved;
          await q(sb.from('reviews').update({ understood: v }).eq('id', reviewId));
        } catch (err) { toast('Kaydedilemedi, tekrar dene.'); }
      } }, label));
      understoodRow = h('div', { class: 'stack', style: 'gap: 6px' }, h('p', { class: 'small muted' }, 'Çözümü anladın mı?'), h('div', { class: 'chips' }, btns), yt);
    }
    fill(feedback, help
      ? [h('p', { class: 'verdict' }, 'Tamam, bu soruyu ayırdım.'),
         h('p', { class: 'small' }, `Bunu sonra velin ya da öğretmeninle birlikte çözeceksiniz. Doğru cevap ${question.answer}.`),
         question.solution ? h('details', {}, h('summary', { class: 'small' }, 'Çözüme şimdi bakmak istersen'),
           solutionBox(question.solution, question.id, { cls: 'note teacher', style: 'margin-top: 6px' })) : null,
         gapBox, yt]
      : [h('p', { class: 'verdict ' + (correct ? 'ok' : 'no') }, correct ? 'Doğru' : `Yanlış. Doğru cevap ${question.answer}.`),
         trainSlot(ss, correct),
         coachNote ? h('p', { class: 'small' }, coachNote) : null,
         question.solution ? solutionBox(question.solution, question.id, { cls: 'note teacher' }) : null,
         confidence === 25 && !correct ? h('p', { class: 'small muted' }, 'Tahmin ettiğin için bu soruyu birlikte bakılacaklara ekledim.') : null,
         gapBox],
      understoodRow,
      voteRow(question.id),
      // Sonraki soruya geçmek için aşağı kaydırmak gerekmesin (velinin isteği, 2026-12-13): düğme, açıklama uzun olsa da
      // ekranın altında durur (theme.css, .q-bar).
      h('div', { class: 'q-bar' }, h('button', { class: 'primary block', onclick: () => { ss.index++; showQuestion(); } },
        ss.index + 1 < ss.entries.length ? 'Sonraki soru' : 'Bitir')));
    feedback.hidden = false;
    feedback.scrollIntoView({ behavior: 'smooth', block: 'start' });

    try {
      reviewSaved = q(sb.from('reviews').insert({
        student_id: sid(), item_id: item.id, question_id: question.id, track: entry.extra ? 'extra' : item.track, answer: selected,
        correct, duration_sec: duration, confident, confidence, hint_used: hintUsed, needs_help: help,
      }).select('id').single());
      const rv = await reviewSaved;
      reviewId = rv.id;
      // Konu tekrarında, ek çalışmada ya da kitap sorusunda yanlış (ya da "birlikte bakalım"): o soru hata tekrarına
      // girer. Yarın o sorunun değiştirilmiş hâli ya da benzeri gelir (saatlik görev yazar; kitap sorusunda kitabın aynı
      // sayfalarından), sonra 2, 4, 14, 30 gün. Kitabın sınavı geçince kitap hataları da gelmez.
      if (!correct && (entry.extra || ['topic', 'book', 'practice'].includes(item.track))) {
        const mi = await q(sb.from('items').insert({
          student_id: sid(), track: 'mistake', topic_id: item.topic_id, question_id: question.id,
          step: 0, interval_days: 1, due_date: addDays(localDate(), 1),
          note: help ? 'Birlikte bakalım dedi' : entry.extra ? 'Ek çalışmada yanlış'
            : item.track === 'book' ? `Kitap sorusunda yanlış: ${item.topics?.name || ''}`
            : item.track === 'practice' ? 'Konu çalışmasında yanlış' : 'Konu tekrarında yanlış',
        }).select('id').single());
        mistakeItemId = mi.id;
      }
      if (entry.extra) {
        // Ek çalışmada yanlış: konunun tekrarı yarına çekilir ve destek sorusu eklenir.
        if (!correct || confidence <= 50) {
          const tomorrow = addDays(localDate(), 1);
          const upd = { support: Math.max(item.support || 0, 1), note: 'Ek çalışmada zorlandı, tekrar yarına çekildi.' };
          if (item.due_date > tomorrow) upd.due_date = tomorrow;
          await q(sb.from('items').update(upd).eq('id', item.id));
          Object.assign(item, upd);
        }
      } else if (entry.last) {
        prevItem = itemSnapshot();
        gradePromise = saveItemGrade(item, list);
        await gradePromise;
      }
    } catch (e) {
      console.error(e);
      toast('Kaydedilemedi, internet bağlantını kontrol et.');
    }
  };

  // "Soruda sorun var": soru hatalıysa sonuç sayılmaz, takvim eski haline döner, soru havuzdan çekilir.
  const report = h('div', { class: 'card', hidden: true });
  const reportLink = h('button', { class: 'ghost small muted', onclick: () => { report.hidden = !report.hidden; if (!report.hidden) report.scrollIntoView({ behavior: 'smooth', block: 'center' }); } }, 'Soruda sorun var');
  let reportKind = null;
  // "Soru yanlış" türü bildirimlerde nerede sorun olduğunu yazması istenir: kontrol eden de veli de neyi
  // kastettiğini anlasın. Diğer bildirimlerde açıklama isteğe bağlı.
  const NOTE_ASK = {
    cevap_yanlis: 'Hangi şık doğru olmalı, neden? Örn: "B de doğru, çünkü…"',
    soru_hatali: 'Nerede hata var? Örn: "Tablodaki sayı metindekiyle aynı değil."',
    anlasilmiyor: 'Hangi kısmı anlaşılmıyor?',
  };
  const reportNote = h('textarea', { id: 'report-note', rows: 3, maxlength: 500, placeholder: 'İstersen kısaca açıkla (isteğe bağlı)' });
  const reportSend = h('button', { class: 'primary', disabled: true, onclick: () => sendReport() }, 'Gönder');
  const reportNeed = h('p', { class: 'small muted', hidden: true }, 'Göndermek için nerede sorun olduğunu kısaca yaz.');
  const reportReady = () => {
    const needsNote = !!NOTE_ASK[reportKind];
    const ok = !!reportKind && (!needsNote || reportNote.value.trim().length >= 5);
    reportSend.disabled = !ok;
    reportNeed.hidden = ok || !needsNote;
  };
  reportNote.addEventListener('input', reportReady);
  const reportChips = FEEDBACK_KINDS.map(([k, label]) => h('button', { class: 'chip', 'aria-pressed': 'false', onclick: (e) => {
    reportKind = k;
    reportChips.forEach((c) => c.setAttribute('aria-pressed', String(c === e.currentTarget)));
    reportNote.placeholder = NOTE_ASK[k] || 'İstersen kısaca açıkla (isteğe bağlı)';
    reportReady();
    if (NOTE_ASK[k]) reportNote.focus();
  } }, label));
  report.append(
    h('h3', {}, 'Bu soruda ne sorun var?'),
    h('div', { class: 'chips' }, reportChips),
    reportNote,
    reportNeed,
    h('div', { class: 'row' }, reportSend, h('button', { class: 'ghost', onclick: () => { report.hidden = true; } }, 'Vazgeç')));

  async function sendReport() {
    const dispute = DISPUTE_KINDS.has(reportKind);
    // Önce sorar (velinin isteği, 2026-11-09): ne bildirdiğini ve sonucunu söyler.
    const sure = await askDialog({
      title: 'Bu soruyu bildiriyorsun',
      text: `"${FEEDBACK_KINDS.find(([k]) => k === reportKind)?.[1] || 'Sorun var'}" diye bildireceksin. `
        + (dispute ? 'Soru kontrol edilecek ve sana sayılmayacak. ' : 'Notun kontrol edilecek. ') + 'Emin misin?',
      actions: [{ label: 'Evet, bildir', value: true, cls: 'block' }, { label: 'Vazgeç', value: false, cls: 'block' }],
      cancel: false,
    });
    if (!sure) return;
    reportSend.disabled = true;
    const skipped = !answered;
    const list = ss.results.get(item.id) || [];
    try {
      if (skipped) {
        // Cevaplamadan bildirdi: soru görüldü sayılır ama sonucu yok.
        answered = true;
        clearInterval(timerId);
        const rv = await q(sb.from('reviews').insert({
          student_id: sid(), item_id: item.id, question_id: question.id, track: entry.extra ? 'extra' : item.track, answer: null, correct: false,
          duration_sec: Math.round((Date.now() - startedAt) / 1000), hint_used: hintUsed, voided: true,
        }).select('id').single());
        reviewId = rv.id;
      } else if (dispute && reviewId) {
        await q(sb.from('reviews').update({ voided: true }).eq('id', reviewId));
        // Soru hatalıysa yanlışı sayılmaz: bu yanlıştan açılan hata tekrarı da kapanır.
        if (mistakeItemId) await q(sb.from('items').update({ state: 'done', note: 'Soru hatalı bildirildi' }).eq('id', mistakeItemId));
        const i = list.indexOf(myResult);
        if (i >= 0) list.splice(i, 1);
        ss.stats.total--; if (myResult?.correct) ss.stats.correct--;
        if (gradePromise) {
          await gradePromise.catch(() => {});
          const madeGap = item.consecutive_wrong >= 3 && prevItem.consecutive_wrong < 3;
          await q(sb.from('items').update(prevItem).eq('id', item.id));
          Object.assign(item, prevItem);
          if (madeGap) await q(sb.from('topic_status').update({ status: 'active', gap_since: null }).eq('student_id', sid()).eq('topic_id', item.topic_id).eq('gap_since', localDate()));
          if (list.length) await saveItemGrade(item, list);
        }
      }
      if (dispute) await q(sb.rpc('retire_reported_question', { qid: question.id }));
      await q(sb.from('question_feedback').insert({ student_id: sid(), question_id: question.id, review_id: reviewId, kind: reportKind, note: reportNote.value.trim() || null }));
      if (skipped && entry.last && list.length) await saveItemGrade(item, list);
    } catch (e) {
      console.error(e);
      reportSend.disabled = false;
      return toast('Gönderilemedi, tekrar dene.');
    }
    toast(dispute ? 'Teşekkürler. Kontrol edip cevap yazacağım; bu soru sana sayılmadı.' : 'Teşekkürler, not aldım.');
    report.hidden = true;
    reportLink.remove();
    if (skipped) { ss.index++; showQuestion(); }
  }

  const sendBtn = h('button', { class: 'primary block', disabled: true, onclick: () => submit() }, 'Cevabı gönder');
  // Beşinci seçenek: anlamadığı soruyu boş geçer. Adı yargılamasın diye "birlikte bakalım".
  const helpBtn = h('button', { class: 'choice help', onclick: () => submit(true) }, h('b', {}, '?'), h('span', {}, 'Bunu birlikte bakalım'));
  const confBtns = CONFIDENCE_LEVELS.map(([v, label]) =>
    h('button', { class: 'conf', role: 'radio', 'aria-checked': 'false', onclick: (e) => {
      confidence = v;
      confBtns.forEach((b) => b.setAttribute('aria-checked', String(b === e.currentTarget)));
      sendBtn.disabled = false;
    } }, h('b', { class: 'num' }, `%${v}`), h('span', {}, label)));
  // Şık seçilince "ne kadar eminsin" ve "Cevabı gönder" ekranın altında durur: kaydırmadan gönderilir (theme.css, .q-bar).
  const confirmRow = h('div', { class: 'stack q-bar', hidden: true },
    h('p', { class: 'small muted' }, 'Bu cevaptan ne kadar eminsin?'),
    h('div', { class: 'scale', role: 'radiogroup', 'aria-label': 'Emin olma ölçeği' }, confBtns),
    sendBtn);
  const feedback = h('div', { class: 'stack', hidden: true });

  const qImg = question.image_path ? lazyImg('questions', question.image_path) : null;
  // Sonraki sorunun görseli şimdiden hazırlanır (warmImg).
  const upNext = ss.entries[ss.index + 1]?.question;
  if (upNext?.image_path) warmImg('questions', upNext.image_path);
  // Dinle düğmesi: küçük sınıflarda soru kökünün yanında (questionSayOn). Görsel hafıza sorusunda yok.
  const sayBtn = question.stem && !memory && questionSayOn(state.student)
    ? h('button', { class: 'ghost small step-say stem-say', 'aria-label': 'Sesli oku', onclick: () => questionSpeak(question) }, '🔊', typeof betaTag === 'function' ? betaTag() : null) : null;
  const stemEl = question.stem ? h('p', { class: 'stem' }, stemNodes(question), sayBtn ? [' ', sayBtn] : null) : null;
  const choicesEl = h('div', { class: 'choices' }, choiceBtns, helpBtn);
  const memoNote = memory ? h('p', { class: 'note memo-note' }, 'Şekillere iyi bak. Süre bitince kaybolacaklar, sonra soru gelecek.') : null;
  if (memory) {
    [stemEl, choicesEl, hintBtn].forEach((el) => { if (el) el.hidden = true; });
    const reveal = () => {
      clearInterval(memoId);
      memoLeft = 0;
      if (answered) return;
      qImg.hidden = true;
      memoNote.textContent = 'Şekiller gitti. Şimdi aklındakine göre cevapla.';
      [stemEl, choicesEl, hintBtn].forEach((el) => { if (el) el.hidden = false; });
      startedAt = Date.now(); // süre, soru göründüğü andan sayılır
      tick();
    };
    // Geri sayım görsel yüklenince başlar (yavaş bağlantıda bakma süresi yenmesin); görsel açılamazsa soru yine gelir.
    const begin = () => { if (memoId) return; tick(); memoId = setInterval(() => { memoLeft--; if (memoLeft <= 0) reveal(); else tick(); }, 1000); };
    qImg.addEventListener('load', begin, { once: true });
    qImg.addEventListener('error', reveal, { once: true });
    if (qImg.complete && qImg.naturalWidth) begin();
    setTimeout(() => { if (!memoId && memoLeft > 0) reveal(); }, 15000); // görsel hiç gelmediyse çocuk boş ekranda kalmasın
  }

  // Karalama kâğıdı ve fosforlu kalem (draw.js). Görsel hafıza sorusunda yok: şekiller kâğıda kopyalanırdı.
  const qCard = h('section', { class: 'card' });
  render(
    h('div', { class: 'qhead stack', style: 'gap: 8px' },
      h('div', { class: 'spread' },
        h('button', { class: 'ghost', onclick: () => { clearInterval(timerId); window.speechSynthesis?.cancel(); go(ss.returnTo || 'home'); } }, '← Ara ver'),
        memory ? null : inkButton(),
        timer),
      h('div', { class: 'progress', role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': ss.entries.length, 'aria-valuenow': ss.index },
        h('i', { style: `width: ${(ss.index / ss.entries.length) * 100}%` }))),
    fill(qCard,
      h('div', { class: 'spread' },
        h('div', { class: 'row' }, subjTag(subject), h('span', { class: 'small muted' }, item.topics?.name || ''),
          // Hata tekrarında, daha önce yanlış yaptığı sorunun değiştirilmiş hâli ya da benzeri.
          item.track === 'mistake' && (question.variant_of || question.variant_of_exam) ? h('span', { class: 'tag amber' }, 'Benzer soru') : null),
        h('span', { class: 'small muted num', style: 'white-space: nowrap', title: 'Bu dersteki sıra · toplam sıra' },
          `${sectionNo}/${sectionLen} · ${ss.index + 1}/${ss.entries.length}`)),
      memoNote, qImg, stemEl,
      hintBtn, hintBox, recallBox),
    choicesEl,
    confirmRow,
    feedback,
    h('div', { class: 'row', style: 'justify-content: space-between' },
      reportLink,
      // Hata tekrarında da (velinin sorusu, 2026-11-16: denemedeki yanlışlar konusu işlenmemiş olsa da hata tekrarına girer).
      ['topic', 'mistake', 'extra'].includes(ss.track) && ['topic', 'mistake'].includes(entry.item.track) && entry.item.topics?.subject !== 'bilsem' ? notTaughtBtn : null), // BİLSEM okul konusu değil
    report,
    memory ? null : inkPanel());
  if (!memory) inkShow(question.id, qCard);
  if (sayBtn && state.student?.grade === 0) questionSpeak(question, true); // anaokulu: soru kendiliğinden okunur
}

async function saveItemGrade(item, results) {
  const upd = gradeItem(item, results, state.student.lgs_date, +(state.student.rare_factor ?? 2));
  await q(sb.from('items').update(upd).eq('id', item.id));
  Object.assign(item, upd);
  if (upd.state === 'done') {
    // Hata takibi bitti: konu tekrarı yoksa başlat.
    const existing = await q(sb.from('items').select('id').eq('student_id', sid()).eq('track', 'topic').eq('topic_id', item.topic_id));
    if (!existing.length) {
      await q(sb.from('items').insert({ student_id: sid(), track: 'topic', topic_id: item.topic_id, step: 1, interval_days: 3, due_date: addDays(localDate(), 3) }));
    }
  }
  if (upd.consecutive_wrong >= 3) {
    await q(sb.from('topic_status').upsert({ student_id: sid(), topic_id: item.topic_id, status: 'gap', gap_since: localDate(), updated_at: new Date().toISOString() }));
  }
}

function showSessionEnd() {
  const { stats, track, together, returnTo, results } = state.session;
  state.session = null;
  // Asker olmuş çocukta uzaylı savaşı: doğrular mermi, zor doğrular el bombası, yanlışlar uzaylı (army.js).
  const hard = [...results.values()].flat().filter((r) => r.correct && battleHard(r.track, r.target, state.student?.grade)).length;
  render(
    h('section', { class: 'card', style: `margin-top: ${together.length ? 16 : 80}px; text-align: center` },
      h('p', { class: 'label' }, { mistake: 'Hata tekrarı bitti', topic: 'Konu tekrarı bitti', extra: 'Ek çalışma bitti', book: 'Kitap soruları bitti', practice: 'Konu çalışması bitti' }[track]),
      h('p', { class: 'task' }, h('span', { class: 'big num' }, `${stats.correct} / ${stats.total}`)),
      h('p', { class: 'muted' }, stats.correct === stats.total ? (track === 'practice' ? 'Hepsi doğru. Bu konuyu iyi biliyorsun.' : 'Hepsi doğru. Bu konular bir süre rahat.') :
        'Yanlış yaptıkların yakında farklı sorularla tekrar gelecek.'),
      h('button', { class: 'primary block', onclick: () => go(returnTo || 'home') }, track === 'practice' ? 'Konuya dön' : 'Ana sayfa')),
    battleCard(stats.correct, stats.total - stats.correct, hard, 'session', track === 'mistake'),
    danceCard(stats.correct), // balerin çocukta 70 numaradan sonra uzaylıyla dans (army.js)
    // Besleme açıksa kahraman: doğru cevaplar bronz oldu, şimdi yedirebilir.
    feedHomeCard(),
    // Oturum bitince çoğu zaman ödül gibi bir fıkra, bilmece ya da şiir.
    Math.random() < 0.6 ? jokeCard('Mola') : null,
    together.length ? h('section', { class: 'stack' },
      h('h2', {}, 'Birlikte bakılacaklar'),
      h('p', { class: 'small muted' }, 'Anlamadığın ya da tahmin ettiğin sorular. Velin ya da öğretmeninle birlikte üstünden geçin; onların raporunda da görünüyor.'),
      together.map((t) => togetherCard(t.question, t))) : null);
}

/* Birlikte bakılacaklar: "Bunu birlikte bakalım" deyip boş geçtiği, tahmin ettiği (%25) ve yanlıştan sonra
   "anlamadım" dediği sorular. Veli ya da o dersin öğretmeni birlikte baktıktan sonra işaretler
   (rpc mark_together → together_at, together_by). */
const TOGETHER_KIND = {
  help: ['Birlikte bakalım dedi', 'red'],
  notUnderstood: ['Yanlış, anlamadım dedi', 'red'],
  guess: ['Tahmin etti', 'amber'],
};
const togetherKind = (r) => (r.needs_help ? 'help' : r.understood === false ? 'notUnderstood' : 'guess');

// Konunun ortak anlatımı, kapalı kutuda (anlatımı olan konularda; yoksa boş kalır). Birlikte çöz kartında ve öğrencinin
// birlikte bakılacaklar kartında (velinin isteği, 2026-12-13: "konu anlatımı ile ilgili bir düğme de yoktu").
function lessonDetails(topicId, label = '📖 Bu konunun anlatımı') {
  const slot = h('div', { class: 'lesson-slot' });
  if (!topicId) return slot;
  lessonIndex().then((ids) => {
    if (!ids.has(topicId)) return;
    slot.append(h('details', { class: 'lesson-inline', ontoggle: async (e) => {
      const box = e.currentTarget;
      if (!box.open || box.dataset.loaded) return;
      box.dataset.loaded = '1';
      const lesson = await lessonLoad(topicId);
      if (!lesson) return box.append(h('p', { class: 'small error' }, 'Anlatım yüklenemedi, tekrar dene.'));
      lessonRunOpen(topicId);
      box.append(lessonView(lesson, { detail: true, report: lessonReport(topicId), onProgress: (p) => { if (p.finished) lessonRunFinish(topicId, p); } }));
    } }, h('summary', {}, label)));
  });
  return slot;
}
function togetherCard(qn, t, when, study) {
  const [label, color] = TOGETHER_KIND[t.kind];
  const head = h('div', { class: 'spread' },
    h('div', { class: 'row' }, subjTag(qn.subject), h('span', { class: 'small muted' }, t.topic || '')),
    h('span', { class: 'tag ' + color }, t.kind === 'guess' ? `${label}, ${t.correct ? 'doğru' : 'yanlış'}` : label));
  if (study) return h('article', { class: 'card stack', style: 'gap: 8px' }, head, study, when);
  return h('article', { class: 'card stack', style: 'gap: 8px' },
    head,
    qn.image_path ? lazyImg('questions', qn.image_path) : null,
    qn.stem ? h('p', { class: 'stem small' }, qn.stem) : null,
    h('div', { class: 'stack', style: 'gap: 4px' }, ['A', 'B', 'C', 'D'].filter((k) => qn.choices?.[k] !== undefined).map((k) =>
      h('div', { class: 'opt small' + (k === qn.answer ? ' right' : k === t.answer ? ' wrong' : '') },
        h('b', {}, k), h('span', {}, qn.choices[k]), k === t.answer ? h('span', { class: 'muted' }, ' ← seçimi') : null))),
    qn.solution ? h('details', {}, h('summary', { class: 'small' }, 'Çözüm'), solutionBox(qn.solution, qn.id, { style: 'margin-top: 6px' })) : null,
    lessonDetails(qn.topic_id),
    when);
}

/* Liste kendiliğinden de kısalır (velinin sorusu, 2026-12-13: "sürekli görünecekler mi?"): tahminle doğru yaptığı soru
   listeye girmez; çocuk o sorudan sonra aynı konudan çözdüğü son iki soruyu (yalnızca tahmin ettiyse son soruyu) emin ve
   doğru yaptıysa soru listede görünmez (togetherSettled). Kayıt değişmez: konuda yeniden zorlanırsa soru geri gelir. */
function togetherSettled(r, later) {
  const need = r.needs_help || r.understood === false ? 2 : 1;
  const last = later.slice(0, need); // en yeni önce
  return last.length === need && last.every((x) => x.correct && !(x.confidence && x.confidence <= 50));
}
async function loadTogether() {
  const student = sid();
  const rows = await q(sb.from('reviews').select('id, question_id, answer, correct, needs_help, understood, confidence, track, answered_at, questions(subject, topic_id, styles, variant_of, stem, choices, answer, solution, image_path, topics(name))')
    .eq('student_id', student).eq('voided', false).is('together_at', null)
    .or('needs_help.eq.true,understood.eq.false,and(confidence.eq.25,correct.eq.false)')
    .gte('answered_at', addDays(localDate(), -60))
    .order('answered_at', { ascending: false }).limit(60));
  const topics = [...new Set(rows.map((r) => r.questions?.topic_id).filter(Boolean))];
  if (!topics.length) return rows;
  let later = [];
  try {
    const oldest = rows[rows.length - 1].answered_at;
    later = await q(sb.from('reviews').select('correct, confidence, answered_at, questions!inner(topic_id)')
      .eq('student_id', student).eq('voided', false).gt('answered_at', oldest).in('questions.topic_id', topics)
      .order('answered_at', { ascending: false }).limit(1000));
  } catch (e) { return rows; } // okunamazsa liste eskisi gibi
  return rows.filter((r) => !togetherSettled(r, later.filter((x) => x.questions.topic_id === r.questions?.topic_id && x.answered_at > r.answered_at)));
}

/* Veliden çocuğa mesaj: çocuk uygulamayı açınca ana sayfasında görür, "Okudum" deyince kapanır.
   Akla gelmezse tek dokunuşla tatlı bir söz ya da şaka önerilir (değiştirilebilir). */
const SWEET_LINES = ['Seninle çok gurur duyuyorum!', 'Bugün de harikasın, kolay gelsin.', 'Akşam dondurma benden, söz!',
  'Yanlış yapmaktan korkma, öyle öğreniyoruz.', 'Seni çok seviyorum.'];
// Çocuklara göre şakalar, bilmeceler ve hafif bulmacalar: soru görünür, cevap dokununca açılır. Velinin mesaj
// önerilerinde de kullanılır. [soru, cevap, tür, seviye]; tür: saka | bilmece | bulmaca; seviye: 'kucuk' (1–4. sınıf),
// 'buyuk' (5–8. sınıf) ya da boş (herkes). Bulmacalar bilerek az işlemli: ders zaten var, burası mola.
const JOKES = [
  ['Sıfır sekize ne demiş?', '"Kemerin çok yakışmış!"', 'saka'],
  ['Kalem silgiye ne demiş?', '"Sen olmasan hatalarımla ne yapardım!"', 'saka'],
  ['Matematik kitabı neden üzgünmüş?', 'Çünkü çok problemi varmış.', 'saka'],
  ['Temel neden merdivenle okula gitmiş?', 'Sınıf atlamak için!', 'saka'],
  ['Bilgisayar neden üşümüş?', 'Pencereleri açık kalmış!', 'saka'],
  ['Ödev neden kaçmış?', 'Yapılmak istememiş… ama sen onu yakaladın!', 'saka'],
  ['Kediler bilgisayarı neden sevmez?', 'Fare yüzünden!', 'saka'],
  ['En tembel sayı hangisi?', 'Sekiz: yan yatınca sonsuza kadar uyuyor.', 'saka'],
  ['Atom neden gülümsemiş?', 'Bir elektron kaybetmiş, pozitif olmuş!', 'saka', 'buyuk'],
  ['Işık neden ders çalışmamış?', 'Zaten çok parlakmış!', 'saka'],
  ['Kitap neden üşümüş?', 'Kapağı açık kalmış!', 'saka'],
  ['Silgi neden çok yorgunmuş?', 'Bütün gün başkalarının hatalarını temizlemiş!', 'saka'],
  ['Hangi ayda insanlar en az konuşur?', 'Şubat. En kısa ay o!', 'bilmece'],
  ['Ne kadar çok alırsan o kadar büyür?', 'Çukur!', 'bilmece'],
  ['Hangi soruya asla "evet" diyemezsin?', '"Uyuyor musun?"', 'bilmece'],
  ['Islandıkça kuruyan şey nedir?', 'Havlu!', 'bilmece'],
  ['Her yere gider ama yerinden hiç kıpırdamaz. Nedir?', 'Yol!', 'bilmece'],
  ['Dişleri vardır ama hiç ısırmaz. Nedir?', 'Tarak!', 'bilmece'],
  ['Ayakları vardır ama hiç yürümez. Nedir?', 'Masa!', 'bilmece'],
  ['Hep önündedir ama onu göremezsin. Nedir?', 'Gelecek!', 'bilmece'],
  ['Çarşıdan aldım bir tane, eve geldim bin tane. Nedir?', 'Nar!', 'bilmece'],
  ['Dışı yeşil, içi kırmızı, çekirdeği kara. Nedir?', 'Karpuz!', 'bilmece'],
  ['İki kardeş yan yana durur ama birbirini hiç göremez. Nedir?', 'Gözlerimiz!', 'bilmece'],
  ['Akrebi var ama hiç sokmaz. Nedir?', 'Saat!', 'bilmece'],
  ['Kırılmadan kullanılmaz. Nedir?', 'Yumurta!', 'bilmece'],
  ['Yazın giyinir, kışın soyunur. Nedir?', 'Ağaç!', 'bilmece'],
  ['Suya girer ama hiç ıslanmaz. Nedir?', 'Gölge!', 'bilmece'],
  ['Senin ama başkaları senden çok kullanır. Nedir?', 'Adın!', 'bilmece'],
  ['Sen gülersen o da güler, sen kızarsan o da kızar. Nedir?', 'Ayna!', 'bilmece'],
  ['Ne kadar çok olursa o kadar az görürsün. Nedir?', 'Karanlık!', 'bilmece'],
  ['Boynu var başı yok, kolları var eli yok. Nedir?', 'Gömlek!', 'bilmece'],
  ['Ağzı var dili yok, konuşur ama sesi yok. Nedir?', 'Mektup!', 'bilmece'],
  ['Gözü var ama hiç göremez. Nedir?', 'İğne!', 'bilmece'],
  ['Bir yılda kaç ayın 28 günü vardır?', 'Hepsinin! On iki ayın da 28. günü var.', 'bulmaca'],
  ['Bir kilo pamuk mu ağırdır, bir kilo demir mi?', 'İkisi de bir kilo!', 'bulmaca'],
  ['Bir yarışta ikinciyi geçtin. Kaçıncı oldun?', 'İkinci!', 'bulmaca'],
  ['Üç elmadan ikisini alırsan senin kaç elman olur?', 'İki: aldıkların!', 'bulmaca'],
  ['Ayşe\'nin üç erkek kardeşi var. Her erkek kardeşinin bir kız kardeşi var. Ailede kaç çocuk var?', 'Dört! Kız kardeş Ayşe\'nin kendisi.', 'bulmaca'],
  ['Elif sırada baştan 4., sondan 6. Sırada kaç kişi var?', 'Dokuz!', 'bulmaca', 'kucuk'],
  ['Aklımdan bir sayı tuttum, iki katı 18. Tuttuğum sayı kaç?', 'Dokuz!', 'bulmaca', 'kucuk'],
  ['2, 4, 8, 16… sıradaki sayı kaç?', '32: her sayı bir öncekinin iki katı.', 'bulmaca', 'buyuk'],
  ['1, 1, 2, 3, 5, 8… sıradaki sayı kaç?', '13: her sayı önceki ikisinin toplamı.', 'bulmaca', 'buyuk'],
  ['Saat tam 3\'te akrep ile yelkovan arasındaki açı kaç derece?', '90 derece, dik açı!', 'bulmaca', 'buyuk'],
];
const JOKE_LABEL = { saka: 'Bir şaka', bilmece: 'Bir bilmece', bulmaca: 'Bir bulmaca' };
const jokesFor = (p) => { const small = (p?.grade ?? 8) <= 4; return i18nContent('JOKES', JOKES).filter((j) => !j[3] || (j[3] === 'kucuk') === small); };
// Fıkralar (Nasreddin Hoca, Temel): halk fıkraları, kısa anlatımla; sonu dokununca açılır.
const FIKRALAR = [
  ['Nasreddin Hoca komşusundan bir kazan ödünç alır. Geri verirken içine küçük bir tencere koyar: "Kazanın doğurdu!" Komşu sevinir. Bir süre sonra Hoca kazanı yine ödünç alır ama geri getirmez. Komşu sorunca Hoca "Kazanın öldü" der. Komşu şaşırır: "Kazan ölür mü hiç?"',
    'Hoca: "Doğurduğuna inandın da öldüğüne neden inanmıyorsun?"'],
  ['Nasreddin Hoca göl kenarında oturmuş, göle yoğurt mayası çalıyormuş. Görenler sormuş: "Hocam, ne yapıyorsun?" "Göle maya çalıyorum." "Göl hiç yoğurt olur mu?"',
    'Hoca: "Ya tutarsa!"'],
  ['Nasreddin Hoca bir düğüne eski elbiseleriyle gider; kimse yüzüne bakmaz. Eve dönüp kürkünü giyer, geri gelir. Bu sefer herkes ona yer açar, en güzel yemekleri önüne koyar. Hoca kürkünün yenini çorbaya batırır.',
    '"Ye kürküm ye! Bu ikram sana."'],
  ['Çocuklar, pazara giden Nasreddin Hoca\'dan düdük getirmesini ister. İçlerinden sadece biri Hoca\'ya para verir. Hoca dönüşte yalnızca o çocuğa düdük getirir. Ötekiler "Bize neden yok?" diye sorar.',
    'Hoca: "Parayı veren düdüğü çalar."'],
  ['Nasreddin Hoca kadılık yaparken davacıyı dinler: "Haklısın" der. Sonra öbür tarafı dinler: "Sen de haklısın" der. Hanımı itiraz eder: "Efendi, ikisi birden haklı olur mu?"',
    'Hoca: "Hanım, sen de haklısın!"'],
  ['Birisi Nasreddin Hoca\'ya sorar: "Hocam, dünyanın ortası neresi?" Hoca eşeğinin sol ön ayağının bastığı yeri gösterir: "Tam burası." "Nereden bildin?"',
    'Hoca: "İnanmıyorsan ölç!"'],
  ['Nasreddin Hoca eşeğine ters binmiş, öğrencileri de arkasından yürüyormuş. Görenler sormuş: "Hocam, eşeğe neden ters bindin?"',
    'Hoca: "Önünüzden gitsem size arkamı dönmüş olurum, arkanızdan gitsem siz bana arkanızı dönersiniz. Böyle karşı karşıya gidiyoruz!"'],
  ['Öğretmen Temel\'e sorar: "Temel, bir elinde 3 elma, öbür elinde 4 portakal olsa ne olur?"',
    'Temel: "Çok büyük ellerim olur, öğretmenim!"'],
  ['Öğretmen, Temel\'in ödevine bakıp sorar: "Temel, bu ödevi baban mı yaptı?"',
    'Temel: "Hayır öğretmenim, babam çok yorgundu; annem yaptı!"'],
  ['Nasreddin Hoca evde kaybettiği yüzüğünü sokakta arıyormuş. Komşusu sormuş: "Hocam, yüzüğü evde kaybetmedin mi? Neden sokakta arıyorsun?"',
    'Hoca: "Ev karanlık, sokak aydınlık!"'],
  ['Nasreddin Hoca\'nın eşeği kaybolmuş. Hoca ellerini açmış, şükrediyormuş. "Hocam, eşeğin kayboldu, neden şükrediyorsun?" diye sormuşlar.',
    'Hoca: "İyi ki üstünde değilmişim, yoksa ben de kaybolurdum!"'],
  ['Birisi Nasreddin Hoca\'ya sormuş: "Hocam, ay mı daha faydalı, güneş mi?"',
    'Hoca: "Tabii ki ay! Güneş zaten ortalık aydınlıkken çıkıyor; ay ise karanlıkta yolumuzu aydınlatıyor."'],
  ['Nasreddin Hoca\'ya yaşını sormuşlar: "Kırk." On yıl sonra yine sormuşlar: "Kırk." "Hocam, on yıl önce de kırk demiştin!"',
    'Hoca: "Ben sözümden dönmem!"'],
];
// Kart sırası: üçte biri "şiiri sen tamamla" (bütün şiirleri tamamladıysa daha seyrek), dörtte biri fıkra, kalanı
// kısa şaka, bilmece ya da bulmaca; her çocuk kendi seviyesindekileri görür. Aynı şey art arda sorulmasın diye bu
// cihazda yakın zamanda gösterilenler sıranın sonuna atılır; hiçbir kart kalıcı olarak elenmez.
function jokeCard(prefix) {
  const r = Math.random();
  const poemShare = poemsOpen().length ? 0.33 : 0.15;
  if (r < poemShare) return poemCard(prefix);
  const fikra = r < poemShare + 0.25;
  const list = fikra ? i18nContent('FIKRALAR', FIKRALAR) : jokesFor(state.student);
  const pick = pickFresh(list, (x) => (fikra ? 'f:' : 'j:') + x[0].slice(0, 40));
  const [question, answer] = pick;
  const kind = fikra ? 'Bir fıkra' : JOKE_LABEL[pick[2]] || 'Bir şaka';
  const punch = h('p', { class: 'msg', hidden: true }, answer);
  const reveal = h('button', { class: 'ghost small', onclick: () => { punch.hidden = false; reveal.remove(); } }, fikra ? 'Sonunu gör' : 'Cevabı gör');
  return h('section', { class: 'card msg-card' }, h('p', { class: 'label' }, prefix ? `${prefix}: ${t(kind).toLocaleLowerCase(LOCALE)}` : kind),
    h('p', { class: 'msg' }, question), punch, reveal);
}

// Şiiri sen tamamla: son dize gizli; çocuk kendi dizesini yazar ya da sesli söyler, sonra aslını görür. Ardından
// kafiyeyi ve anlamı anlatan bir not, bir de sesli okuma (hitabet) ipucu çıkar. Bu dosya herkese açık depoda
// durduğu için telifli modern çocuk şiirleri giremez: halk ürünleri, Yunus Emre, Âkif, Rıza Tevfik ve Defter için
// yazılmış şiirler var. pair: gizli dizenin kafiyelendiği dize sonları; yoksa (nakaratlı şiirler) kafiye ölçülmez.
const POEMS = [
  { id: 'dandini', show: ['Dandini dandini dastana,', 'Danalar girmiş bostana,', 'Kov bostancı danayı,'], hide: ['Yemesin lahanayı.'],
    pair: ['danayı'], rhyme: 'dastana – bostana, danayı – lahanayı', by: 'Ninni (anonim)',
    note: 'Ninnileri anneler bebeklerini uyuturken söyler; kimin yazdığı bilinmez, yüzyıllardır dilden dile gelir. Dize sonları ikişer ikişer aynı seslerle bittiği için beşik sallanır gibi tatlı bir ritim oluşuyor. Bir de düşün: koca danalar bostana dalmış, lahanaları yiyor… Ninni bile komik!' },
  { id: 'masal', show: ['Bir varmış, bir yokmuş;', 'Evvel zaman içinde,', 'Kalbur saman içinde;', 'Develer tellal iken,'], hide: ['Pireler berber iken…'],
    pair: ['tellal iken'], rhyme: 'içinde – içinde, tellal iken – berber iken', by: 'Masal tekerlemesi (anonim)',
    ask: 'Masalcı nasıl devam ediyor? Sen de "iken" ile biten komik bir dize uydur!',
    note: 'Masalcılar masala böyle başlar. "İçinde, içinde… iken, iken…" tekrarları sözü davul gibi ritimli yapıyor. Deve tellal (eskiden sokakta bağırarak duyuru yapan kişi), pire berber olur mu hiç? Olmaz! Masalcı daha ilk cümlede "Şimdi hayal dünyasına giriyoruz" diye göz kırpıyor.' },
  { id: 'su-kose', show: ['Şu köşe yaz köşesi,', 'Şu köşe kış köşesi,'], hide: ['Ortada su şişesi!'],
    pair: ['köşesi'], rhyme: 'köşesi – köşesi – şişesi', by: 'Tekerleme (anonim)',
    ask: 'Üçüncü dizeyi sen uydur: sonu "köşesi" gibi "-şesi" ile bitsin!',
    tip: 'Şimdi üç kere söyle, her seferinde biraz daha hızlı. Dilin dolaşmazsa diksiyonun süper!',
    note: 'Tekerlemeler, hızlı söyleyince dil dolaştıran sözlerdir. Burada dize sonları hep "-şesi" ile bitiyor ve içlerinde bolca "ş" sesi var; dil bu yüzden sürçüyor. Spikerler ve hitabet ustaları da diksiyon çalışırken tekerleme söyler!' },
  { id: 'istiklal-1', show: ['Korkma, sönmez bu şafaklarda yüzen al sancak;', 'Sönmeden yurdumun üstünde tüten en son ocak.', 'O benim milletimin yıldızıdır, parlayacak;'],
    hide: ['O benimdir, o benim milletimindir ancak.'],
    pair: ['sancak', 'ocak', 'parlayacak'], rhyme: 'sancak – ocak – parlayacak – ancak', by: 'Mehmet Âkif Ersoy, İstiklâl Marşı',
    ask: 'Bunu biliyorsun! Son dizeyi hatırla; yaz ya da ayağa kalkıp gür bir sesle söyle.',
    note: 'Dört dizenin dördü de "-ak" sesiyle bitiyor; bu güçlü ses marşı gür ve kararlı yapıyor. Anlamı: Korkma! Bu yurtta tek bir ocak bile tütüyorsa bayrağımız sönmeyecek; o, milletimin yıldızıdır ve hep parlayacak. Âkif bunu Kurtuluş Savaşı sürerken yazdı; Meclis 12 Mart 1921\'de millî marşımız olarak kabul etti.' },
  { id: 'istiklal-2', show: ['Çatma, kurban olayım, çehreni ey nazlı hilâl!', 'Kahraman ırkıma bir gül! Ne bu şiddet, bu celâl?', 'Sana olmaz dökülen kanlarımız sonra helâl…'],
    hide: ['Hakkıdır, Hakk\'a tapan milletimin istiklâl!'],
    pair: ['hilâl', 'celâl', 'helâl'], rhyme: 'hilâl – celâl – helâl – istiklâl', by: 'Mehmet Âkif Ersoy, İstiklâl Marşı',
    ask: 'İkinci kıtanın son dizesini hatırlıyor musun? Yaz ya da sesli söyle.',
    note: 'Âkif bayrakla konuşuyor: "Kaşlarını çatma ey nazlı hilal, kahraman milletime bir gülümse!" (Çehre: yüz, celâl: öfke.) Bayrağa insan gibi seslenmeye kişileştirme denir; şiire sıcaklık katar. Dizelerin hepsi uzun "-âl" sesiyle bitiyor; marşı söylerken sesimiz bu yüzden yükselip uzuyor. Son dize: Allah\'a inanan milletimin bağımsızlığı (istiklâl) onun hakkıdır.' },
  { id: 'yunus-tanis', show: ['Gelin tanış olalım,', 'İşi kolay kılalım,', 'Sevelim, sevilelim,'], hide: ['Dünya kimseye kalmaz.'],
    rhyme: 'olalım – kılalım – sevilelim', by: 'Yunus Emre',
    ask: 'Son dize, şiirin her dörtlüğünün sonunda tekrarlanan bir söz. Sence Yunus ne demiş olabilir?',
    note: 'İlk üç dize "-lım, -lim" sesleriyle kafiyeli; dördüncüsü her dörtlüğün sonunda tekrarlanan bir nakarat. Anlamı: Gelin tanışalım, işleri birbirimize kolaylaştıralım, sevelim ve sevilelim; dünya kimseye kalmaz, kavgaya değmez. Yunus bunu 700 yıl kadar önce yazdı ve hâlâ aynı tatlılıkla okunuyor: sade sözle büyük bir şey anlatmak işte böyle olur.' },
  { id: 'yunus-soz', show: ['Söz ola kese savaşı,', 'Söz ola kestire başı,', 'Söz ola ağulu aşı'], hide: ['Bal ile yağ ede bir söz.'],
    rhyme: 'savaşı – başı – aşı', by: 'Yunus Emre', level: 'buyuk',
    ask: 'Yunus sözün gücünü anlatıyor. Bir söz, zehirli yemeği (ağulu aş) neye çevirir? Son dizeyi sen tamamla.',
    note: 'Hitabetin özü bu dörtlükte: Bir söz savaşı bitirir, bir söz baş kestirir; bir söz de zehirli yemeği bal ile yağa çevirir. Yani söz çok güçlüdür; ne söylediğin kadar nasıl söylediğin de önemli. "Savaşı – başı – aşı" kafiyesi dizeleri zincir gibi bağlıyor; her dizenin başındaki "Söz ola" tekrarı da çekiç gibi vuruyor.' },
  { id: 'yunus-dolap', show: ['Dolap niçin inilersin?', 'Derdim vardır inilerim,', 'Ben Mevlâ\'ya âşık oldum,'], hide: ['Anın için inilerim.'],
    pair: ['inilerim'], rhyme: 'inilerim – inilerim (aynı sözün tekrarı: redif)', by: 'Yunus Emre', level: 'buyuk',
    ask: 'Yunus su dolabına "Neden inliyorsun?" diye soruyor, dolap da cevap veriyor. Dolabın son sözünü sen söyle!',
    note: 'Su dolabı, eskiden dereden su çeken büyük tahta çarktır; dönerken inler gibi gıcırdar. Yunus onu konuşturuyor: "Derdim var, Allah\'ı (Mevlâ) çok sevdim, onun için (anın için) inliyorum." Cansız bir varlığı insan gibi konuşturmaya kişileştirme ve konuşturma denir; Türkçe sorularında sık çıkar! "İnilerim" tekrarı, dolabın gıcırtısı gibi kulakta yankılanıyor.' },
  { id: 'ucun-kuslar', show: ['Uçun kuşlar, uçun, doğduğum yere;', 'Şimdi dağlarında mor sümbül vardır.', 'Ormanlar koynunda bir gizli dere,'],
    hide: ['Dikenler içinde sarı gül vardır.'],
    pair: ['mor sümbül vardır'], rhyme: 'yere – dere, sümbül vardır – sarı gül vardır', by: 'Rıza Tevfik Bölükbaşı, Uçun Kuşlar', level: 'buyuk',
    note: 'Şair uzaklarda; doğduğu yerlere kuşlarla selam gönderiyor, özlemini kuşların kanadına yüklemiş. "Yere – dere" ve "sümbül – gül" kafiyeleri dizelere şarkı gibi bir akış veriyor; her seferinde tekrarlanan "vardır" sözüne redif denir. Dikenler arasında açan sarı gül de ayrı bir güzellik: zor yerde bile güzellik var.' },
  { id: 'akif-canakkale', show: ['Ey şehid oğlu şehid, isteme benden makber,'], hide: ['Sana âgûşunu açmış duruyor Peygamber.'],
    pair: ['makber'], rhyme: 'makber – Peygamber', by: 'Mehmet Âkif Ersoy, Çanakkale Şehitlerine', level: 'buyuk',
    ask: 'Âkif şehide "Benden mezar (makber) isteme" diyor. Neden? İkinci dizeyi sen tamamla; sonu "-ber" ile bitsin.',
    note: 'Âkif, Çanakkale\'de şehit düşen askere "Senin için bir mezar yapamam, çünkü Peygamber sana kucağını (âgûş) açmış bekliyor" diyor: hiçbir mezar o şerefe yetmez. "Makber – Peygamber" kafiyesi iki dizeyi bir anıt gibi birbirine kenetliyor. Çanakkale İnkılap Tarihi\'nde de var; bu beyit orada da işine yarar.' },
  { id: 'kitap-kapisi', show: ['Her kitapta bir kapı var,', 'Ardında yaz, ardında kar;', 'Bir sayfada sıcak bir çöl,'], hide: ['Bir sayfada deniz, rüzgâr.'],
    pair: ['kapı var', 'kar'], rhyme: 'var – kar – rüzgâr', by: 'Defter için yazıldı',
    note: 'Şiir kitabı bir kapıya benzetiyor (benzetme): açınca yazına da kışına da, çölüne de denizine de gidiyorsun. "Var – kar – rüzgâr" aynı "-ar" sesiyle bitiyor, dizeler birbirine tıkır tıkır oturuyor. Okudukça dünyan büyür!' },
  { id: 'iki-kanat', show: ['İki kardeş, iki kanat,', 'Birlikte uçmak ne rahat!', 'Biri düşse öbürü var,'], hide: ['Onunla güzel bu hayat.'],
    pair: ['kanat', 'rahat'], rhyme: 'kanat – rahat – hayat', by: 'Defter için yazıldı',
    note: 'Şiir kardeşleri bir kuşun iki kanadına benzetiyor: kuş tek kanatla uçamaz! Biri düşerse öbürü tutar. "Kanat – rahat – hayat" aynı "-at" sesiyle bitiyor; kısa ve sevimli bir şarkı gibi.' },
  { id: 'yanlisim', show: ['Bir yanlışım oldu bugün,', 'Ne kızgınım ne de üzgün;', 'Yanlış bana yol gösterdi,'], hide: ['Doğruyu buldum öbür gün.'],
    pair: ['bugün', 'üzgün'], rhyme: 'bugün – üzgün – gün', by: 'Defter için yazıldı',
    note: 'Yanlışlar da öğretmendir: yanlışını gören, ertesi gün doğruyu bulur. Bu defterin sırrı da tam olarak bu! "Bugün – üzgün – gün" aynı "-ün" sesiyle bitiyor; şiir kısa ama dediği büyük.' },
  { id: 'son-yaprak', show: ['Dalda kalmış son bir yaprak,', 'Rüzgâr esti: "Haydi, bırak!"', 'Yaprak süzüldü korkmadan,'], hide: ['Toprağa yorgan olacak.'],
    pair: ['yaprak', 'bırak'], rhyme: 'yaprak – bırak – olacak', by: 'Defter için yazıldı',
    note: 'Yaprak korkmadan düşüyor, çünkü bir görevi var: kışın toprağı örten bir yorgan olacak. Şair yaprağa insan gibi cesaret vermiş (kişileştirme). Fen bilgisi de haklı çıkarıyor: dökülen yapraklar toprağı korur, çürüyünce de besler. "Yaprak – bırak – olacak" hep "-ak" ile bitiyor.' },
  { id: 'miyav', show: ['Miyav dedi minik kedi,', 'Sabahtan beri bekledi;', 'Mama kabı boş kalınca,'], hide: ['Bana bakıp: "Hani?" dedi.'],
    pair: ['kedi', 'bekledi'], rhyme: 'kedi – bekledi – dedi', by: 'Defter için yazıldı', level: 'kucuk',
    note: 'Kedi tek bir kelimeyle derdini anlatıyor: "Hani?" Kısa ve net bir söz bazen uzun bir konuşmadan güçlüdür; buna "az ve öz" denir. "Kedi – bekledi – dedi" kafiyesi şiire zıplayan bir ritim veriyor.' },
  { id: 'yagmur', show: ['Bir yağmur yağdı geçen gün,', 'Çiçeklere oldu düğün;', 'Papatyalar içti suyu,'], hide: ['Gökkuşağı çıktı o gün.'],
    pair: ['geçen gün', 'düğün'], rhyme: 'gün – düğün – gün', by: 'Defter için yazıldı', level: 'kucuk',
    note: 'Şiir yağmuru çiçeklerin düğünü gibi anlatıyor: susamış çiçekler için yağmur bir bayram! Yağmurdan sonra güneş açınca damlalar ışığı renklere ayırır ve gökkuşağı çıkar. "Gün – düğün – gün" aynı "-ün" sesiyle bitiyor.' },
  { id: 'damla', show: ['Damla damla dolar göller,', 'Adım adım biter yollar;', 'Her gün biraz çalışırsan,'], hide: ['Yaza açar bütün güller.'],
    pair: ['göller', 'yollar'], rhyme: 'göller – yollar – güller', by: 'Defter için yazıldı', level: 'buyuk',
    note: 'Damla damla göl olur, adım adım yol biter: büyük işler küçük ama her gün yapılan emeklerle olur. "Yaza" sözcüğüne dikkat: LGS haziranda! Her gün biraz çalışan, yazın emeğinin güllerini toplar. "Göller – yollar – güller" kafiyesi de dizeleri birbirine bağlıyor.' },
];
const POEM_TIPS = [
  'Şimdi bütün şiiri sesli ve duygulu oku: virgülde kısa, noktada biraz daha uzun dur.',
  'Kafiyeli kelimeleri hafifçe vurgulayarak oku; şiirin müziğini duyacaksın.',
  'Bir de birine oku: annene, babana ya da kardeşine, gözlerine bakarak!',
  'Önce fısıldayarak, sonra gür bir sesle oku. Hangisi bu şiire daha çok yakıştı?',
];
const poemsFor = (p) => { const small = (p?.grade ?? 8) <= 4; return i18nContent('POEMS', POEMS).filter((x) => !x.level || (x.level === 'kucuk') === small); };
// Küçük harf, şapkasız, noktalamasız; iki dizenin ortak sonu en az iki harfse kafiye sayılır.
// Fransızcada aksanlar atılır, œ iki harf sayılır: çocuk aksansız yazsa da aslını bilmiş olur.
const poemNorm = (s) => LANG === 'fr' ? s.toLowerCase().replace(/œ/g, 'oe').normalize('NFD').replace(/[^a-z\s]/g, '').replace(/\s+/g, ' ').trim()
  : s.toLocaleLowerCase('tr').replace(/[âîû]/g, (c) => ({ â: 'a', î: 'i', û: 'u' })[c])
  .replace(/[^a-zçğıöşü ]/g, '').replace(/\s+/g, ' ').trim();
function sharedEnd(a, b) {
  let i = 0;
  while (i < a.length && i < b.length && a[a.length - 1 - i] === b[b.length - 1 - i]) i++;
  return a.slice(a.length - i).trim();
}
// Sonuç (aynen, kafiyeli, kafiyesiz, serbest) raporda da görünür; serbest: nakaratlı şiir, kafiye ölçülmez.
function poemCheck(poem, said) {
  const mine = poemNorm(said);
  const real = poemNorm(poem.hide.join(' '));
  if (mine === real || (mine.length >= 8 && real.includes(mine))) return { result: 'aynen', text: 'Aslını aynen bildin! 🌟' };
  if (!poem.pair) return { result: 'serbest', text: 'Kendi dizeni yazdın, bravo! Şimdi aslıyla karşılaştır: hangisi sana daha güzel geldi?' };
  const shared = poem.pair.map((p) => sharedEnd(mine, poemNorm(p))).sort((a, b) => b.length - a.length)[0];
  return shared.replace(/ /g, '').length >= 2
    ? { result: 'kafiyeli', text: `Senin dizen de “…${shared}” sesiyle bitiyor: kafiyeli! Tam bir şair gibi düşünmüşsün 👏` }
    : { result: 'kafiyesiz', text: 'Güzel deneme! Kafiye için son sesleri öncekilere benzetmeyi dene. Bak, şair nasıl yapmış:' };
}

// Bu cihazda son gösterilen kartlar, öğrenciye göre (eskiden yeniye). Taze kart kalmadıysa en uzun zamandır
// gösterilmeyen yarıdan seçilir.
function pickFresh(list, keyOf) {
  const store = 'defter.recentCards.' + sid();
  let recent = [];
  try { recent = JSON.parse(localStorage.getItem(store) || '[]'); } catch (e) { /* tarayıcı izin vermiyor */ }
  const age = (x) => recent.indexOf(keyOf(x));
  const fresh = list.filter((x) => age(x) < 0);
  const pool = fresh.length ? fresh : [...list].sort((a, b) => age(a) - age(b)).slice(0, Math.ceil(list.length / 2));
  const pick = pool[Math.floor(Math.random() * pool.length)];
  try { localStorage.setItem(store, JSON.stringify([...recent.filter((k) => k !== keyOf(pick)), keyOf(pick)].slice(-30))); } catch (e) { /* önemli değil */ }
  return pick;
}
// Çocuğun dize yazarak tamamladığı şiirler ana sayfa açılırken state.poemLog'a yüklenir (yeniden eskiye).
const poemsOpen = () => { const done = new Set((state.poemLog || []).map((l) => l.poem_key)); return poemsFor(state.student).filter((p) => !done.has(p.id)); };
function poemCard(prefix) {
  // Önce hiç tamamlamadığı şiirler; hepsini tamamladıysa en uzun zamandır yazmadıkları.
  const log = state.poemLog || [];
  const lastWritten = (id) => { const i = log.findIndex((l) => l.poem_key === id); return i < 0 ? Infinity : i; };
  const open = poemsOpen();
  const all = poemsFor(state.student);
  const poem = pickFresh(open.length ? open
    : [...all].sort((a, b) => lastWritten(b.id) - lastWritten(a.id)).slice(0, Math.ceil(all.length / 2)), (p) => 'p:' + p.id);
  const gap = h('span', { class: 'poem-gap' }, '……………… ?');
  const mine = h('input', { type: 'text', maxlength: 120, autocomplete: 'off', placeholder: 'Senin dizen (yaz ya da sesli söyle)',
    onkeydown: (e) => { if (e.key === 'Enter') reveal.click(); } });
  const ask = h('p', { class: 'small' }, poem.ask || 'Son dizeyi sen uydur: öncekilerle aynı sesle bitsin. Sonra sesli oku!');
  const after = h('div', { class: 'stack', style: 'gap: 8px', hidden: true });
  const reveal = h('button', { class: 'ghost small', onclick: () => {
    const said = mine.value.trim();
    const check = said ? poemCheck(poem, said) : null;
    gap.replaceWith(h('strong', { class: 'poem-new' }, poem.hide.join('\n')));
    ask.remove(); mine.remove(); reveal.remove();
    // Yazdığı dize kaydedilir: veli raporda görür, bu şiir de sıranın sonuna geçer.
    if (check && state.profile?.role === 'student') {
      (state.poemLog ||= []).unshift({ poem_key: poem.id, created_at: new Date().toISOString() });
      sb.from('poem_lines').insert({ student_id: sid(), poem_key: poem.id, line: said.slice(0, 200), result: check.result })
        .then(({ error }) => { if (error) console.warn('Şiir dizesi kaydedilemedi:', error.message); });
    }
    fill(after, check ? h('p', { class: 'note small' }, `Senin dizen: “${said}”\n${check.text}`) : null,
      h('p', { class: 'small' }, h('strong', {}, 'Kafiye: '), poem.rhyme),
      h('p', { class: 'small' }, poem.note),
      h('p', { class: 'small muted' }, '🎤 ' + (poem.tip || i18nContent('POEM_TIPS', POEM_TIPS)[Math.floor(Math.random() * POEM_TIPS.length)])));
    after.hidden = false;
  } }, 'Devamını gör');
  return h('section', { class: 'card msg-card' },
    h('p', { class: 'label' }, prefix ? `${prefix}: şiiri sen tamamla` : 'Şiiri sen tamamla'),
    h('p', { class: 'msg poem' }, poem.show.join('\n') + '\n', gap),
    h('p', { class: 'small muted poem-by' }, '— ' + poem.by),
    ask, mine, reveal, after);
}
function messageBox() {
  const kid = state.student;
  const others = (state.students || []).filter((s) => s.id !== kid.id);
  let sig = '';
  try { sig = localStorage.getItem('defter.signature') || ''; } catch (e) { /* önemli değil */ }
  const body = h('textarea', { id: 'msg-body', rows: 3, maxlength: 500, placeholder: `${kid.display_name} uygulamayı açınca görecek. Tatlı bir söz ya da bir şaka…` });
  const signature = h('input', { id: 'msg-sign', maxlength: 40, value: sig, placeholder: 'Ör. Baban, Annen' });
  const all = others.length ? h('input', { type: 'checkbox', id: 'msg-all' }) : null;
  const list = h('div', { class: 'stack', style: 'gap: 6px' });
  const idea = (arr) => { body.value = arr[Math.floor(Math.random() * arr.length)]; body.focus(); };

  const loadList = async () => {
    const rows = await q(sb.from('family_messages').select('id, body, signature, created_at, seen_at, from_id')
      .eq('student_id', kid.id).order('created_at', { ascending: false }).limit(1)); // yalnız son mesaj (velinin isteği, 2026-11-10)
    fill(list, rows.length ? h('p', { class: 'label', style: 'margin-top: 6px' }, 'Son mesaj') : null, rows.map((m) => h('div', { class: 'note small' },
      h('div', { class: 'spread' },
        h('span', { class: 'muted' }, new Date(m.created_at).toLocaleString(LOCALE, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
          + (m.signature ? ` · ${m.signature}` : '')),
        h('span', { class: 'tag ' + (m.seen_at ? 'green' : '') }, m.seen_at ? 'Okudu' : 'Henüz okumadı')),
      h('p', { class: 'own-text', style: 'margin-top: 4px; white-space: pre-wrap' }, m.body),
      !m.seen_at && m.from_id === state.profile.id ? h('button', { class: 'ghost small', onclick: async () => {
        try { await q(sb.from('family_messages').delete().eq('id', m.id)); } catch (e) { return toast('Geri alınamadı.'); }
        loadList();
      } }, 'Geri al') : null)));
  };

  const send = h('button', { class: 'primary block', onclick: async () => {
    const text = body.value.trim();
    if (!text) return toast('Önce bir mesaj yaz.');
    const targets = all?.checked ? [kid, ...others] : [kid];
    send.disabled = true;
    try {
      await q(sb.from('family_messages').insert(targets.map((s) => ({ student_id: s.id, from_id: state.profile.id, signature: signature.value.trim(), body: text }))));
    } catch (e) { send.disabled = false; return toast('Gönderilemedi, tekrar dene.'); }
    try { localStorage.setItem('defter.signature', signature.value.trim()); } catch (e) { /* önemli değil */ }
    send.disabled = false;
    body.value = '';
    toast(targets.length > 1 ? 'Hepsine gönderildi.' : 'Gönderildi.');
    loadList();
  } }, 'Gönder');

  loadList().catch(() => {});
  return h('section', { class: 'card stack', style: 'gap: 8px' },
    h('h2', {}, `${toName(kid.display_name)} mesaj bırak`),
    h('p', { class: 'small muted' }, 'Uygulamayı açınca ana sayfasında görür; "Okudum" deyince kapanır.'),
    body,
    h('div', { class: 'chips' },
      h('button', { class: 'chip', onclick: () => idea(i18nContent('SWEET_LINES', SWEET_LINES)) }, 'Tatlı bir söz'),
      h('button', { class: 'chip', onclick: () => idea(i18nContent('JOKES', JOKES).map(([j, a]) => `${j} ${a}`)) }, 'Bir şaka')),
    h('label', { class: 'field' }, 'İmza', signature),
    all ? h('label', { class: 'row small', for: 'msg-all' }, all, 'Bütün çocuklara gönder') : null,
    send, list);
}

/* Soru beğenisi (velinin isteği, 2026-11-16): cevaptan sonra 👍 / 👎; 👎'de nedenini yazabilir. 👍'den sonra ne kadar
   beğendiği sorulur: 6 yıldıza kadar (velinin isteği, 2026-12-04: "beğendim de de ne kadar beğendiğini soralım… 6 yıldıza
   kadar doldurabilecek"); yıldıza dokunmazsa yalnızca 👍 kalır. Oy hemen kaydedilir, değiştirilebilir (soru başına bir
   oy, question_votes). Sonucu ve takvimi etkilemez; "Soruda sorun var"dan ayrıdır. Yalnızca öğrencinin kendi hesabında. */
const VOTE_STARS = 6;
function voteRow(questionId) {
  if (state.profile?.role !== 'student') return null;
  let vote = 0, stars = null;
  const note = h('textarea', { rows: 2, maxlength: 500, placeholder: 'Neden beğenmedin? İstersen yaz.', 'aria-label': 'Neden beğenmedin' });
  const thanks = h('span', { class: 'small muted', hidden: true }, 'Teşekkürler!');
  const save = async () => {
    const row = { student_id: sid(), question_id: questionId, vote,
      note: vote < 0 ? note.value.trim() || null : null, updated_at: new Date().toISOString() };
    try {
      // Yıldız sütunu olmayan eski veritabanında oy yine kaydedilir.
      try { await q(sb.from('question_votes').upsert({ ...row, stars: vote > 0 ? stars : null })); }
      catch (e) { if (!/stars/.test(e?.message || '')) throw e; await q(sb.from('question_votes').upsert(row)); }
      thanks.hidden = false;
    } catch (e) { console.error(e); toast('Kaydedilemedi, tekrar dene.'); }
  };
  const why = h('div', { class: 'stack', style: 'gap: 6px', hidden: true },
    note, h('div', { class: 'row' }, h('button', { class: 'ghost small', onclick: save }, 'Gönder')));
  const starBtns = Array.from({ length: VOTE_STARS }, (_, i) => h('button', { class: 'vote-star', type: 'button', 'aria-pressed': 'false',
    'aria-label': `${i + 1} yıldız`, onclick: () => { stars = i + 1; paintStars(); thanks.hidden = true; save(); } }, '☆'));
  const paintStars = () => starBtns.forEach((b, i) => {
    const on = stars != null && i < stars;
    b.textContent = on ? '★' : '☆';
    b.setAttribute('aria-pressed', String(on));
  });
  const starRow = h('div', { class: 'row vote-stars', hidden: true },
    h('span', { class: 'small muted' }, 'Ne kadar beğendin?'), h('span', { class: 'vote-star-set' }, starBtns));
  const pick = (v) => {
    vote = v;
    if (v !== 1) stars = null;
    paintStars();
    up.setAttribute('aria-pressed', String(v === 1));
    down.setAttribute('aria-pressed', String(v === -1));
    why.hidden = v !== -1;
    starRow.hidden = v !== 1;
    thanks.hidden = true;
    save();
    if (v === -1) note.focus();
  };
  const up = h('button', { class: 'chip', 'aria-pressed': 'false', 'aria-label': 'Bu soruyu beğendim', onclick: () => pick(1) }, '👍');
  const down = h('button', { class: 'chip', 'aria-pressed': 'false', 'aria-label': 'Bu soruyu beğenmedim', onclick: () => pick(-1) }, '👎');
  return h('div', { class: 'stack vote-row', style: 'gap: 6px' },
    h('div', { class: 'row' }, h('span', { class: 'small muted' }, 'Bu soru nasıldı?'), up, down, thanks),
    starRow, why);
}

/* Öğrencinin "Soruda sorun var" bildirimleri: hangi soru, ne dedi (kendi açıklaması), kontrol sonucu.
   Bildirim yoksa kart görünmez. */
function reportedBox() {
  const box = h('section', { class: 'card stack', style: 'gap: 8px', hidden: true });
  box.ready = (async () => {
    const [qRows, cRows] = await Promise.all([
      q(sb.from('question_feedback').select('kind, note, status, verdict, response, created_at, questions(subject, stem, topics(name))')
        .eq('student_id', sid()).order('created_at', { ascending: false }).limit(10)),
      // Anlatım kartları, sözlü çalışma soruları ve kelimeler (content_feedback); okunamazsa yalnızca sorular görünür.
      sb.from('content_feedback').select('source, shown, kind, note, status, verdict, response, created_at')
        .eq('student_id', sid()).order('created_at', { ascending: false }).limit(10).then(({ data }) => data || [], () => []),
    ]);
    const rows = [...qRows, ...cRows].sort((x, y) => (x.created_at < y.created_at ? 1 : -1)).slice(0, 10);
    if (!rows.length) return;
    const kindLabel = Object.fromEntries(FEEDBACK_KINDS);
    const verdictTag = (r) => r.status !== 'checked' ? h('span', { class: 'tag amber' }, 'Kontrol ediliyor')
      : r.verdict === 'soru_hatali' ? h('span', { class: 'tag green' }, 'Haklı çıktı')
      : r.verdict === 'soru_dogru' ? h('span', { class: 'tag' }, 'Soru doğruymuş') : h('span', { class: 'tag' }, 'Not alındı');
    fill(box,
      h('h2', {}, 'Bildirdiği sorular'),
      h('p', { class: 'small muted' }, '"Soruda sorun var" dediği sorular ve kendi açıklaması. Hatalı bulunan soru havuzdan çıkar ve ona sayılmaz. Konu anlatımı, sözlü çalışma ve kelime bildirimleri de buradadır.'),
      rows.map((r) => h('div', { class: 'stack', style: 'gap: 4px; padding: 8px 0; border-top: 1px solid var(--rule)' },
        h('div', { class: 'spread' },
          h('div', { class: 'row' }, r.questions?.subject ? subjTag(r.questions.subject) : null,
            r.source ? h('span', { class: 'tag' }, CONTENT_SOURCE[r.source] || 'İçerik') : null, h('span', { class: 'small' }, kindLabel[r.kind] || r.kind)),
          verdictTag(r)),
        r.questions?.stem ? h('p', { class: 'small muted' }, r.questions.stem.slice(0, 140) + (r.questions.stem.length > 140 ? '…' : '')) : null,
        r.shown ? h('p', { class: 'small muted' }, r.shown.slice(0, 140) + (r.shown.length > 140 ? '…' : '')) : null,
        r.note ? h('p', { class: 'small' }, h('b', {}, 'Açıklaması: '), h('span', { class: 'own-text' }, r.note)) : h('p', { class: 'small muted' }, 'Açıklama yazmamış.'),
        r.response ? h('div', { class: 'note teacher small' }, r.response) : null)));
    box.hidden = false;
  })().catch(() => {});
  return box;
}

/* "Şiiri sen tamamla" kartlarında çocuğun yazdığı son dizeler, altında şiirin aslı. Veli ve Türkçe öğretmeni
   görür (veritabanı da öyle izin verir). Hiç yoksa kart görünmez. */
function poemBox() {
  const box = h('section', { class: 'card stack', style: 'gap: 8px', hidden: true });
  box.ready = (async () => {
    const rows = await q(sb.from('poem_lines').select('poem_key, line, result, created_at')
      .eq('student_id', sid()).order('created_at', { ascending: false }).limit(10));
    if (!rows.length) return;
    const byId = Object.fromEntries(POEMS.map((p) => [p.id, p]));
    const tag = { aynen: ['Aslını bildi', 'green'], kafiyeli: ['Kafiyeli', 'green'], kafiyesiz: ['Kafiyesiz', ''], serbest: ['Kendi sözü', ''] };
    fill(box,
      h('h2', {}, 'Tamamladığı şiirler'),
      h('p', { class: 'small muted' }, 'Son dizesi gizli şiirlere kendi yazdığı dizeler; altında şiirin aslı.'),
      rows.map((r) => {
        const p = byId[r.poem_key];
        const [label, color] = tag[r.result] || [r.result, ''];
        return h('div', { class: 'stack', style: 'gap: 4px; padding: 8px 0; border-top: 1px solid var(--rule)' },
          h('div', { class: 'spread' },
            h('span', { class: 'small muted' }, new Date(r.created_at).toLocaleString(LOCALE, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
              + (p ? ` · ${p.by}` : '')),
            h('span', { class: 'tag ' + color }, label)),
          p ? h('p', { class: 'small muted', style: 'white-space: pre-line; font-style: italic' }, p.show.join('\n')) : null,
          h('p', {}, h('b', {}, 'Onun dizesi: '), r.line),
          p ? h('p', { class: 'small' }, h('b', {}, 'Aslı: '), p.hide.join(' ')) : null);
      }));
    box.hidden = false;
  })().catch(() => {});
  return box;
}

// Rapordaki özet kartı (öğrenci ana sayfasında hata tekrarı kartının altında tek satır); liste ayrı sayfada açılır.
function togetherBox(rows) {
  if (!rows.length) return null;
  const n = (k) => rows.filter((r) => togetherKind(r) === k).length;
  const parts = [
    n('help') ? `${n('help')} soruyu "birlikte bakalım" deyip boş geçti` : null,
    n('notUnderstood') ? `${n('notUnderstood')} yanlıştan sonra "anlamadım" dedi` : null,
    n('guess') ? `${n('guess')} soruyu tahmin etti` : null,
  ].filter(Boolean).join(', ');
  return h('section', { class: 'card', style: 'border-color: var(--amber)' },
    h('h2', {}, `Birlikte bakılacak ${rows.length} soru`),
    isParentView()
      ? [h('p', {}, parts + '.'), h('p', { class: 'small muted' }, 'Bu sorulara biriyle birlikte bakması, iyice anlaması gerekiyor.')]
      : h('p', { class: 'small muted' }, 'Anlamadığın ya da tahmin ettiğin sorular. Velin ya da öğretmeninle birlikte üstünden geçin.'),
    h('button', { class: 'primary block', onclick: () => go('together') }, 'Soruları aç'),
    exportButton('together'));
}

async function viewTogether() {
  loading();
  const [rows] = await Promise.all([loadTogether(), lessonIndex()]);
  // Veli ve öğretmen işaretler (öğretmen sadece kendi derslerini görür ve işaretler); öğrenci işaretlemez.
  const canMark = state.profile.role !== 'student';
  const name = state.student?.display_name || 'Öğrenci';
  const trackName = { mistake: 'Hata tekrarı', topic: 'Konu tekrarı', extra: 'Ek çalışma', practice: 'Konu çalışması', check: 'Veli/öğretmen denemesi' };
  render(
    h('header', { class: 'stack', style: 'gap: 6px' },
      h('h1', {}, 'Birlikte bakılacaklar'),
      h('p', { class: 'muted' }, isParentView()
        ? `${name} bu soruları anlamadığını söyledi ya da tahmin etti. Yanına oturup birlikte çözün, iyice anladığından emin olun.` +
          ' Baktığınız soruyu "Birlikte baktık" ile listeden çıkarın.'
        : 'Anlamadığın ya da tahmin ettiğin sorular. Velin ya da öğretmeninle birlikte üstünden geçin.'),
      // Okulda öğretmenine sorabilsin diye (velinin isteği, 2026-11-21): yazdırma ve Excel sayfası (export.js).
      exportButton(rows.length ? 'together' : null),
      // Hepsine birden (velinin isteği, 2026-12-13): çok soru birikince tek tek işaretlemek zorunda kalmasın.
      canMark && rows.length > 1 ? h('button', { class: 'ghost small', onclick: async (e) => {
        if (!confirm(`Listedeki ${rows.length} sorunun hepsi "birlikte bakıldı" olarak işaretlensin mi? Liste boşalır.`)) return;
        const all = e.currentTarget;
        all.disabled = true;
        const done = await Promise.all(rows.map((r) => q(sb.rpc('mark_together', { rid: r.id })).then(() => true, () => false)));
        if (done.every(Boolean)) toast('Liste boşaltıldı.'); else toast('Bazı sorular işaretlenemedi, tekrar dene.');
        viewTogether();
      } }, 'Hepsine baktık') : null),
    rows.length ? rows.map((r) => {
      const when = h('p', { class: 'small muted' }, [trackName[r.track],
        new Date(r.answered_at).toLocaleString(LOCALE, { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })].filter(Boolean).join(' · '));
      const info = { answer: r.answer, correct: r.correct, kind: togetherKind(r), topic: r.questions?.topics?.name };
      // Veli ve öğretmende kartın kendisi "birlikte çöz" kartıdır (velinin isteği, 2026-11-10): cevap ve çözüm gizli, çocuk
      // yanlarında çözer, öğretmen nerede takıldığını görür; sonra çözüm (kapalı), "anladı mı?", benzer soru. Benzer
      // soruların hepsini doğru yaparsa soru kendiliğinden "birlikte bakıldı" olur. Öğrenci kendi sayfasında cevabı görür.
      const study = canMark && r.questions ? studyCard(...reviewStudy(r, r.questions), async ({ right, total }) => {
        if (right < total) return;
        try { await q(sb.rpc('mark_together', { rid: r.id })); btn.remove(); toast('Hepsi doğru: birlikte bakıldı olarak işaretlendi.'); } catch (e) { /* düğmeyle işaretlenebilir */ }
      }) : null;
      const card = study ? togetherCard(r.questions, info, when, study) : togetherCard(r.questions || {}, info, when);
      let btn = null;
      if (canMark) {
        btn = h('button', { class: 'block', onclick: async () => {
          btn.disabled = true;
          try { await q(sb.rpc('mark_together', { rid: r.id })); }
          catch (e) { btn.disabled = false; return toast('Kaydedilemedi, tekrar dene.'); }
          card.remove();
          toast('Listeden çıkarıldı.');
        } }, 'Birlikte baktık');
        card.append(btn);
      }
      return card;
    }) : h('div', { class: 'card flat' }, h('p', { class: 'muted' }, 'Şu an birlikte bakılacak soru yok.')));
}

// ---------------------------------------------------------------- öğrenci: nedenler

async function viewReasons() {
  loading();
  const rows = await q(sb.from('exam_questions')
    .select('*, topics(name), exams(name), questions!exam_questions_question_id_fkey(stem, choices, image_path)')
    .eq('student_id', sid()).neq('outcome', 'dogru').is('student_reason', null).not('diagnosis_cause', 'is', null)
    .order('exam_id').order('subject').order('q_no'));
  // Bitince açıldığı sayfaya geri dönülür (geri tuşunda bu sayfa tekrar açılıp kendini kapatmasın).
  if (!rows.length) return goBack();
  let i = 0;

  const show = () => {
    if (i >= rows.length) { toast('Hepsi tamam.'); return goBack(); }
    const r = rows[i];
    let reason = null, confident = null;
    const saveBtn = h('button', { class: 'primary block', disabled: true, onclick: save }, 'Kaydet ve yorumu gör');
    const update = () => { saveBtn.disabled = !reason || (r.outcome === 'yanlis' && confident === null); };
    const reasonChips = REASONS
      .filter(([k]) => r.outcome === 'yanlis' ? k !== 'hic_bakmadim' : true)
      .map(([k, label]) => h('button', { class: 'chip', 'aria-pressed': 'false', onclick: (e) => {
        reason = k;
        reasonChips.forEach((c) => c.setAttribute('aria-pressed', String(c === e.currentTarget)));
        update();
      } }, label));
    const confChips = [[true, 'Evet, emindim'], [false, 'Hayır']].map(([v, label]) =>
      h('button', { class: 'chip', 'aria-pressed': 'false', onclick: (e) => {
        confident = v;
        confChips.forEach((c) => c.setAttribute('aria-pressed', String(c === e.currentTarget)));
        update();
      } }, label));
    const reveal = h('div', { class: 'stack', hidden: true });

    async function save() {
      saveBtn.disabled = true;
      try {
        await q(sb.from('exam_questions').update({
          student_reason: reason, student_confident: confident, reason_at: new Date().toISOString(),
        }).eq('id', r.id));
      } catch (e) { saveBtn.disabled = false; return toast('Kaydedilemedi, tekrar dene.'); }
      saveBtn.remove();
      const same = REASON_GROUP[reason] === CAUSE_GROUP[r.diagnosis_cause];
      fill(reveal,
        h('p', { class: 'label' }, 'Benim yorumum'),
        h('div', { class: 'note teacher' },
          h('p', {}, h('b', {}, CAUSE_LABEL[r.diagnosis_cause] || r.diagnosis_cause), same ? ' · Senin seçiminle aynı.' : ' · Senin seçiminden farklı.'),
          r.diagnosis_text ? h('p', { style: 'margin-top: 8px' }, r.diagnosis_text) : null,
          r.misconception ? h('p', { style: 'margin-top: 8px' }, h('b', {}, 'Dikkat: '), r.misconception) : null),
        r.solution ? h('details', {}, h('summary', {}, 'Çözümü göster'), solutionBox(r.solution, r.question_id, { cls: 'note', style: 'margin-top: 8px' })) : null,
        h('button', { class: 'primary block', onclick: () => { i++; show(); } }, i + 1 < rows.length ? 'Sonraki' : 'Bitir'));
      reveal.hidden = false;
    }

    render(
      h('p', { class: 'small muted num', style: 'text-align: right' }, `${i + 1} / ${rows.length}`),
      h('section', { class: 'card' },
        h('div', { class: 'row' }, subjTag(r.subject), h('span', { class: 'small muted' }, `${r.exams?.name || ''} · ${r.q_no}. soru`)),
        examQuestionContent(r),
        h('p', { class: 'small' }, r.outcome === 'bos' ? 'Bu soruyu boş bıraktın.' :
          `Senin cevabın ${r.student_answer || '?'}, doğrusu ${r.correct_answer || '?'}.`),
        r.topics?.name ? h('p', { class: 'small muted' }, 'Konu: ' + r.topics.name) : null),
      h('section', { class: 'stack' },
        h('h2', {}, r.outcome === 'bos' ? 'Neden boş bıraktın?' : 'Neden yanlış oldu?'),
        h('div', { class: 'chips' }, reasonChips)),
      r.outcome === 'yanlis' ? h('section', { class: 'stack' },
        h('h3', {}, 'İşaretlerken emin miydin?'),
        h('div', { class: 'chips' }, confChips)) : null,
      saveBtn,
      reveal);
  };
  show();
}

// ---------------------------------------------------------------- yükleme (deneme / kitap)

async function compressImage(file, maxSide = 2000, quality = 0.82) {
  const bitmap = await createImageBitmap(file).catch(() => null);
  const src = bitmap || await new Promise((res, rej) => {
    const img = new Image();
    img.onload = () => res(img);
    img.onerror = rej;
    img.src = URL.createObjectURL(file);
  });
  const w = src.width, hgt = src.height;
  const scale = Math.min(1, maxSide / Math.max(w, hgt));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(w * scale);
  canvas.height = Math.round(hgt * scale);
  canvas.getContext('2d').drawImage(src, 0, 0, canvas.width, canvas.height);
  return new Promise((res) => canvas.toBlob(res, 'image/jpeg', quality));
}

function photoPicker(title, hint, role, list, onChange) {
  const grid = h('div', { class: 'thumbs' });
  const draw = () => {
    grid.replaceChildren(...list.filter((p) => p.role === role).map((p, idx) =>
      h('div', { class: 'thumb' },
        h('img', { src: p.preview, alt: `${title} ${idx + 1}` }),
        h('span', { class: 'n' }, idx + 1),
        h('button', { 'aria-label': 'Kaldır', onclick: () => { list.splice(list.indexOf(p), 1); draw(); onChange(); } }, '✕'))));
  };
  const add = (files) => {
    for (const f of files) list.push({ role, file: f, preview: URL.createObjectURL(f) });
    draw(); onChange();
  };
  const cam = h('input', { type: 'file', accept: 'image/*', capture: 'environment', onchange: (e) => { add(e.target.files); e.target.value = ''; } });
  const lib = h('input', { type: 'file', accept: 'image/*', multiple: true, onchange: (e) => { add(e.target.files); e.target.value = ''; } });
  // Panodan yapıştırma: düğmeyle (iPhone'da Safari "Yapıştır" onayı ister) ya da bilgisayarda Ctrl+V ile.
  const paste = async () => {
    activePicker = add;
    try {
      const files = [];
      for (const item of await navigator.clipboard.read()) {
        const type = item.types.find((t) => t.startsWith('image/'));
        if (type) files.push(new File([await item.getType(type)], `pano-${Date.now()}.${type.split('/')[1]}`, { type }));
      }
      if (files.length) { add(files); toast(`${files.length} resim yapıştırıldı.`); }
      else toast('Panoda resim yok. Önce bir resmi kopyala.');
    } catch (e) {
      toast('Tarayıcı panoya izin vermedi. Bilgisayarda Ctrl+V ile yapıştırabilirsin.');
    }
  };
  draw();
  const card = h('section', { class: 'card', onfocusin: () => { activePicker = add; }, onclick: () => { activePicker = add; } },
    h('h3', {}, title),
    hint ? h('p', { class: 'small muted' }, hint) : null,
    grid,
    h('div', { class: 'row' },
      h('button', { style: 'flex: 1', onclick: () => cam.click() }, 'Fotoğraf çek'),
      h('button', { style: 'flex: 1', onclick: () => lib.click() }, 'Galeriden seç'),
      h('button', { style: 'flex: 1', onclick: paste }, 'Yapıştır')),
    cam, lib);
  if (!activePicker) activePicker = add;
  return card;
}

// Ctrl+V ile yapıştırılan resimler en son dokunulan fotoğraf bölümüne eklenir.
let activePicker = null;
document.addEventListener('paste', (e) => {
  if (!activePicker || !document.querySelector('.thumbs')) return;
  const files = [...(e.clipboardData?.files || [])].filter((f) => f.type.startsWith('image/'));
  if (!files.length) return;
  e.preventDefault();
  activePicker(files);
  toast(`${files.length} resim yapıştırıldı.`);
});

async function viewUpload(kind) {
  loading();
  activePicker = null;
  // Plan (plan.js): bedavada haftada sınırlı soru fotoğrafı, kâğıt deneme ve kitap kapalı; aile planında ayda sınırlı
  // kâğıt deneme ve yeni kitap.
  const planNow = await planInfo(true);
  const askLeft = kind === 'soru' ? planQuestionLeft(planNow) : Infinity;
  const planLock = planUploadLock(planNow, kind);
  if (planLock) { leaveGuard = null; return render(planLock); }
  const planLine = planUploadLine(planNow, kind);
  const noNewBook = kind === 'okuma' && planBooksLeft(planNow) <= 0;
  const exams = kind === 'deneme' ? await q(sb.from('exams').select('*').eq('student_id', sid()).order('exam_date', { ascending: false })) : [];
  // Okuduğu kitap: sınavı geçmemiş kitaplarından biri ya da yeni kitap (adı ve biliyorsa sınav tarihi).
  const books = kind === 'okuma' ? (await q(sb.from('books').select('id, title, exam_date').eq('student_id', sid()).order('created_at', { ascending: false })))
    .filter((b) => !b.exam_date || b.exam_date >= localDate()) : [];
  const bookSel = h('select', { id: 'book' },
    books.map((b) => h('option', { value: b.id, selected: b.id === state.readBook || null }, b.exam_date ? `${b.title} · sınav ${fmtDate(b.exam_date)}` : b.title)),
    h('option', { value: '__new', selected: !books.length || null, disabled: noNewBook ? true : null }, noNewBook ? '+ Yeni kitap (bu ayın hakkı doldu)' : '+ Yeni kitap'));
  const bookTitle = h('input', { id: 'book-title', placeholder: 'Örn. Küçük Prens', maxlength: 120 });
  const bookExam = h('input', { id: 'book-exam', type: 'date', min: localDate() });
  const bookNew = h('div', { class: 'stack', hidden: bookSel.value !== '__new' },
    h('label', { class: 'field' }, 'Kitabın adı', bookTitle),
    h('label', { class: 'field' }, 'Kitap sınavı ne zaman? (biliyorsan)', bookExam),
    h('p', { class: 'small muted' }, 'Sorular sınava kadar her gün gelir. Sınav ertelenirse velin tarihi değiştirebilir.'));
  bookSel.addEventListener('change', () => { bookNew.hidden = bookSel.value !== '__new'; refresh(); });
  bookTitle.addEventListener('input', () => refresh());
  state.readBook = null;
  const photos = [];
  let timeNote = null, sent = false, sending = false;
  // Sayfadan çıkarken sorulur; pencere "Fotoğrafları gönder" de sunar (confirmLeave).
  leaveGuard = Object.assign(() => photos.length > 0 && !sent, {
    count: () => photos.length, ready: () => !sendBtn.disabled, why: () => missingNote.textContent, busy: () => sending, send: () => sendBtn.click(),
  });

  const examSel = h('select', { id: 'exam' },
    h('option', { value: '' }, exams.length ? 'Deneme seç' : 'Henüz deneme yok'),
    exams.map((e) => h('option', { value: e.id }, `${e.name} · ${fmtDate(e.exam_date)}`)),
    h('option', { value: '__new' }, '+ Yeni deneme ekle'));
  // Bilinen denemelerin adları öneri olarak gelir (deneme kataloğu): aynı adı seçmek eşleştirmeyi kolaylaştırır.
  const nameList = h('datalist', { id: 'exam-names' });
  const newName = h('input', { id: 'exam-name', placeholder: 'Örn. Hız Yayınları 3. Deneme', list: 'exam-names' });
  if (kind === 'deneme') sb.rpc('exam_catalog_names', { student: sid() }).then(({ data }) => {
    if (Array.isArray(data)) nameList.replaceChildren(...data.slice(0, 60).map((n) => h('option', { value: n })));
  }, () => {});
  const newDate = h('input', { id: 'exam-date', type: 'date', value: localDate() });
  const newKind = h('select', { id: 'exam-kind' }, EXAM_KINDS.map(([v, l]) => h('option', { value: v }, l)));
  const newBox = h('div', { class: 'stack', hidden: true },
    h('label', { class: 'field' }, 'Denemenin adı', newName), nameList,
    h('p', { class: 'small muted' }, 'Kapaktaki adı ve numarasını yaz (yayın, kaçıncı deneme).'),
    h('div', { class: 'row' },
      h('label', { class: 'field', style: 'flex: 1' }, 'Tarih', newDate),
      h('label', { class: 'field', style: 'flex: 1' }, 'Tür', newKind)));
  examSel.addEventListener('change', () => { newBox.hidden = examSel.value !== '__new'; refresh(); });
  newName.addEventListener('input', refresh);

  const timeChips = TIME_NOTES.map((t) => h('button', { class: 'chip', 'aria-pressed': 'false', onclick: (e) => {
    timeNote = t;
    timeChips.forEach((c) => c.setAttribute('aria-pressed', String(c === e.currentTarget)));
  } }, t));
  const noteInput = h('textarea', { id: 'book-note', rows: 2, placeholder: kind === 'soru'
    ? 'Örn. 1. soru: B ile C arasında kaldım, B\'yi işaretledim. Hangi test ya da kitap? (isteğe bağlı)'
    : kind === 'okuma' ? 'Kitabı bitirdiysen yaz: "Kitap bitti". (isteğe bağlı)' : 'Hangi kitap, hangi konu? (isteğe bağlı)' });

  const status = h('p', { class: 'small muted', hidden: true });
  const sendBtn = h('button', { class: 'primary block', disabled: true, onclick: send }, 'Gönder');
  // Gönder neden kapalı ya da neye dikkat edilmeli: düğmenin hemen altında söylenir.
  const missingNote = h('p', { class: 'small muted' });
  // Gönder düğmesi hep ekranda (velinin isteği, 2026-11-09): aşağı kaydırmadan görünür, alt menünün üstünde durur. Çocuklar
  // aşağıdaki düğmeyi görmeyip başka düğmelerle (alt menüdeki "Yükle" gibi) gönderileceğini sanıyor, fotoğraflar siliniyordu.
  const sendBar = h('div', { class: 'send-bar' }, sendBtn, missingNote, status);

  function refresh() {
    refreshState();
    sendBtn.textContent = photos.length ? `Gönder (${photos.length} fotoğraf)` : 'Gönder';
  }
  function refreshState() {
    if (kind === 'okuma') {
      const bookOk = bookSel.value && (bookSel.value !== '__new' || (bookTitle.value.trim() && !noNewBook));
      const missing = [!bookOk && (noNewBook && bookSel.value === '__new' ? 'eklediğin bir kitabı seç (bu ay yeni kitap hakkı doldu)' : 'kitabın adını yaz'), !photos.length && 'sayfaların fotoğraflarını ekle'].filter(Boolean);
      sendBtn.disabled = !!missing.length;
      missingNote.textContent = missing.length ? 'Göndermek için: ' + missing.join(', ') + '.' : '';
      return;
    }
    if (kind !== 'deneme') {
      const over = photos.length - askLeft; // bu haftanın soru hakkını aşan fotoğraf
      sendBtn.disabled = !photos.length || over > 0;
      missingNote.textContent = over > 0 ? `Bu hafta ${askLeft} soru fotoğrafı hakkı kaldı: ${over} fotoğrafı çıkar.`
        : photos.length ? '' : kind === 'soru' ? 'Göndermek için en az bir soru fotoğrafı ekle.' : 'Göndermek için en az bir sayfa ekle.';
      return;
    }
    const examOk = examSel.value && (examSel.value !== '__new' || newName.value.trim());
    const hasBook = photos.some((p) => p.role === 'kitapcik');
    const missing = [];
    if (!examSel.value) missing.push('hangi deneme olduğunu seç');
    else if (examSel.value === '__new' && !newName.value.trim()) missing.push('denemenin adını yaz');
    if (!hasBook) missing.push('kitapçık sayfalarını ekle');
    sendBtn.disabled = !(examOk && hasBook);
    missingNote.className = missing.length ? 'small muted' : 'small';
    missingNote.textContent = missing.length ? 'Göndermek için: ' + missing.join(', ') + '.' : '';
  }

  async function send() {
    sendBtn.disabled = true;
    sending = true;
    status.hidden = false;
    try {
      let examId = null;
      if (kind === 'deneme') {
        examId = examSel.value;
        if (examId === '__new') {
          const ex = await q(sb.from('exams').insert({ student_id: sid(), name: newName.value.trim(), exam_date: newDate.value, kind: newKind.value, time_note: timeNote }).select().single());
          examId = ex.id;
        } else if (timeNote) {
          await q(sb.from('exams').update({ time_note: timeNote }).eq('id', examId));
        }
      }
      let bookId = null;
      if (kind === 'okuma') {
        bookId = bookSel.value;
        if (bookId === '__new') {
          const b = await q(sb.from('books').insert({ student_id: sid(), title: bookTitle.value.trim(), exam_date: bookExam.value || null, created_by: state.user.id })
            .select('id').single());
          bookId = b.id;
        }
      }
      // Deneme, gönderilen sorular ve okuduğu kitap öğrenciye aittir; kitap sayfaları herkesin kullandığı ortak havuza gider.
      const own = kind !== 'kitap';
      const sub = await q(sb.from('submissions').insert({
        kind, exam_id: examId, book_id: bookId, student_id: own ? sid() : null, uploaded_by: state.user.id,
        note: kind !== 'deneme' ? noteInput.value.trim() || null : null,
      }).select().single());
      const folder = own ? `${sid()}/${sub.id}` : `books/${sub.id}`;
      const order = { kitapcik: 0, cevap_anahtari: 1, optik: 2, kitap_sayfa: 0, yapamadim: 0, begendim: 1, okuma: 0 };
      const sorted = [...photos].sort((a, b) => order[a.role] - order[b.role]);
      let n = 0;
      for (const p of sorted) {
        n++;
        status.textContent = `Fotoğraflar yükleniyor: ${n} / ${sorted.length}`;
        const blob = await compressImage(p.file);
        const path = `${folder}/${String(n).padStart(3, '0')}-${p.role}.jpg`;
        const { error } = await sb.storage.from('photos').upload(path, blob, { contentType: 'image/jpeg', upsert: true });
        if (error) throw error;
        await q(sb.from('submission_photos').insert({ submission_id: sub.id, storage_path: path, photo_role: p.role, sort: n }));
      }
      await q(sb.from('submissions').update({ status: 'submitted', submitted_at: new Date().toISOString() }).eq('id', sub.id));
      sent = true;
      planForget(); // bu ayın yükleme sayımı değişti
      photos.forEach((p) => URL.revokeObjectURL(p.preview));
      render(h('section', { class: 'card', style: 'margin-top: 10vh; text-align: center' },
        h('h2', {}, kind === 'kitap' ? 'Sayfaları aldım' : kind === 'okuma' ? 'Kitap sayfalarını aldım' : 'Sorularını aldım'),
        h('p', { class: 'muted' }, kind === 'kitap'
          ? 'Bir saat içinde soruları ayırıp soru havuzuna ekleyeceğim.'
          : kind === 'okuma'
            ? 'Bir saat içinde sayfaları okuyup sorularını hazırlayacağım. Sorular Bugün sayfasında, konu tekrarının altında gelecek; sınavına kadar her gün biraz.'
          : kind === 'soru'
            ? (planQueued(planNow)
              ? (state.profile?.role === 'student'
                ? 'Soruların sıraya girdi. Sıra gelince çözümlerini yazacağım; Yükle sekmesinde "Gönderdiğin sorular" altında göreceksin. Takıldığın konular ondan sonra hata tekrarında gelecek.'
                : 'Sorular sıraya girdi. Sıra gelince çözümleri yazılır; çocuğun Yükle sekmesinde "Gönderdiğin sorular" altında görünür. Takıldığı konular ondan sonra hata tekrarında gelir. Aile planında bir saat içinde işlenir.')
              : state.profile?.role === 'student'
              ? 'Bir saat içinde çözümlerini yazacağım; Yükle sekmesinde "Gönderdiğin sorular" altında göreceksin. Takıldığın konular yarından itibaren hata tekrarında gelecek.'
              : 'Bir saat içinde çözümleri yazılır; çocuğun Yükle sekmesinde "Gönderdiğin sorular" altında görünür. Takıldığı konular yarından itibaren hata tekrarında gelir.')
            : 'Bir saat içinde işleyeceğim. Yanlışlarının nedenini seçme görevi ana sayfaya düşecek, ilk tekrarları yarın gelecek.'),
        // Açıldığı sayfaya döner (öğrenci Yükle sekmesine, veli rapora ya da Deneme'ye).
        h('button', { class: 'primary block', onclick: goBack }, 'Tamam')));
    } catch (e) {
      console.error(e);
      status.innerHTML = '';
      status.append(h('span', { class: 'error' }, 'Yükleme yarım kaldı: ' + (e.message || e) + '. İnternetini kontrol edip tekrar gönder.'));
      sending = false;
      sendBtn.disabled = false;
    }
  }

  // Kâğıttaki ad, numara ve yüz yapay zekâya gitmesin: süzgeç (tools/sanitize.py) her şeyi yakalayamaz, önce aile kapatır.
  const gizlilikNotu = h('p', { class: 'small muted' },
    '🔒 Fotoğrafta ad, soyad, okul numarası ya da yüz görünmesin. Varsa üstünü kapat ya da fotoğrafın dışında bırak.');

  if (kind === 'soru') {
    render(
      h('header', { class: 'stack', style: 'gap: 4px' },
        h('p', { class: 'label' }, 'Soru ekle'), h('h1', {}, 'Soru gönder'),
        h('p', { class: 'muted' }, 'Her fotoğrafta bir soru olsun; şıkları ve kâğıda yazdıkların da görünsün. İstersen yapamadıklarını ve beğendiklerini birlikte gönder.')),
      // Takıldığı yer, arasında kaldığı şıklar ve işaretlediği şık kâğıtta kalemle ya da Not kısmında numarasıyla gelir;
      // saatlik görev okur (INSTRUCTIONS 1e). Her soruya ayrı alan yok: 10 soru gönderirken zorlanmasın.
      h('p', { class: 'note', style: 'border-left: 4px solid var(--amber)' },
        '✏️ Yapamadığın her soruda nerede takıldığını, hangi şıklar arasında kaldığını ve hangisini işaretlediğini yaz: ' +
        'fotoğrafı çekmeden önce kâğıdın üstüne kalemle ya da aşağıdaki Not kısmına numarasıyla (1. soru: …).'),
      gizlilikNotu,
      planLine,
      photoPicker('Yapamadığım sorular', 'Çözümünü takıldığın yerden anlatırım; konusu hata tekrarına girer.', 'yapamadim', photos, refresh),
      photoPicker('Beğendiğim sorular', 'Sevdiğin konulardan daha çok soru gelir.', 'begendim', photos, refresh),
      h('section', { class: 'card' }, h('label', { class: 'field' }, 'Not', noteInput)),
      sendBar);
    refresh();
    return;
  }
  if (kind === 'okuma') {
    render(
      h('header', { class: 'stack', style: 'gap: 4px' },
        h('p', { class: 'label' }, 'Okuduğum kitap'), h('h1', {}, 'Kitap sayfalarını gönder'),
        h('p', { class: 'muted' }, 'Okuduğun sayfaların fotoğrafını çek. Kitaptan sorular hazırlayacağım; böylece kitabı okuyup anladığını göreceğiz.')),
      h('section', { class: 'card stack' }, h('label', { class: 'field' }, 'Hangi kitap?', bookSel), bookNew, planLine),
      gizlilikNotu,
      photoPicker('Kitabın sayfaları', 'Sırayla çek, ilk okuduğun sayfadan başla. Yazılar net okunsun, sayfa numarası görünsün. Bölüm bölüm de gönderebilirsin.',
        'okuma', photos, refresh),
      h('section', { class: 'card' }, h('label', { class: 'field' }, 'Not', noteInput)),
      sendBar);
    refresh();
    return;
  }
  if (kind === 'kitap') {
    render(
      h('header', { class: 'stack', style: 'gap: 4px' },
        h('p', { class: 'label' }, 'Soru havuzu'), h('h1', {}, 'Kitap sayfası ekle'),
        h('p', { class: 'muted' }, 'Soru bankasından sayfa fotoğrafları. Cevap anahtarı ayrı sayfadaysa onu da çek.')),
      gizlilikNotu,
      photoPicker('Sayfalar', 'Her sayfa düz ve net olsun, gölge düşmesin.', 'kitap_sayfa', photos, refresh),
      h('section', { class: 'card' }, h('label', { class: 'field' }, 'Not', noteInput)),
      sendBar);
    refresh();
    return;
  }

  render(
    h('header', { class: 'stack', style: 'gap: 4px' },
      h('p', { class: 'label' }, 'Deneme yükle'),
      h('h1', {}, state.profile.role === 'parent' ? `${state.student.display_name} için deneme gönder` : 'Denemeni gönder'),
      h('p', { class: 'muted' }, 'Kitapçığın tamamı ve varsa optik formun. Cevap anahtarı gerekmiyor, soruları ben çözüyorum.')),
    h('section', { class: 'card' }, h('label', { class: 'field' }, 'Hangi deneme?', examSel), newBox, planLine),
    gizlilikNotu,
    photoPicker('1. Kitapçık sayfaları', 'Tüm sayfalar, sırayla. Karalamaların görünsün; T ve yuvarlak işaretlerin de.', 'kitapcik', photos, refresh),
    photoPicker('2. Optik form (varsa)', null, 'optik', photos, refresh),
    h('section', { class: 'card' }, h('h3', {}, 'Süre yetti mi?'), h('div', { class: 'chips' }, timeChips)),
    sendBar,
    state.profile.role === 'parent' ? h('div', { class: 'card flat' },
      h('p', { class: 'small muted' }, 'Soru bankasından sayfa eklemek ister misiniz? Bu sayfalar bütün çocukların ortak soru havuzuna gider.'),
      h('button', { class: 'block', onclick: () => go('book') }, 'Kitap sayfası ekle')) : null);
  refresh();
}

// ---------------------------------------------------------------- öğrenci: uygulama içi deneme

/* Uygulamada süreli deneme. Gerçek LGS kitapçıkları (MEB, exam_only, orijinal sırasıyla) ya da havuzdan,
   LGS'deki konu dağılımına göre karma deneme. Süre LGS'deki gibi (soru başına SUBJECTS.sec: sözel 50 soru
   75 dk, sayısal 40 soru 80 dk). Doğru/yanlış deneme bitince görünür. Sonuç kâğıt denemeler gibi exams /
   exam_results / exam_questions'a yazılır; yanlış ve boşlar hata tekrarına girer, çözülen sorular bir
   daha günlük tekrarda gelmez. Yarım kalan deneme telefonda saklanır; süre kapalıyken de işler. */
const SECTION_SUBJECTS = { sozel: ['turkce', 'inkilap', 'din', 'ingilizce'], sayisal: ['matematik', 'fen'] };
const SECTION_COUNTS = { turkce: 20, inkilap: 10, din: 10, ingilizce: 10, matematik: 20, fen: 20 };
const SECTION_NAMES = { sozel: 'Sözel', sayisal: 'Sayısal' };
const BOOKLETS = [
  ['lgs-2026-sozel-a', 'LGS 2026 · Sözel', 'sozel', 50], ['lgs-2026-sayisal-a', 'LGS 2026 · Sayısal', 'sayisal', 40],
  ['lgs-2025-sozel-a', 'LGS 2025 · Sözel', 'sozel', 50], ['lgs-2025-sayisal-a', 'LGS 2025 · Sayısal', 'sayisal', 40],
  ['lgs-2024-sozel', 'LGS 2024 · Sözel', 'sozel', 50], ['lgs-2024-sayisal', 'LGS 2024 · Sayısal', 'sayisal', 40],
];
const examKey = () => `defter.exam.${sid()}`;
function savedExam() {
  try { const e = JSON.parse(localStorage.getItem(examKey()) || 'null'); return e && e.studentId === sid() ? e : null; } catch (err) { return null; }
}
function storeExam(e) { try { localStorage.setItem(examKey(), JSON.stringify(e)); } catch (err) { /* depolama kapalı: deneme yine sürer */ } }
function dropExam() { try { localStorage.removeItem(examKey()); } catch (err) { /* önemli değil */ } }
const fmtNet = (n) => (LANG === 'en' ? n.toFixed(2) : n.toFixed(2).replace('.', ','));
// Deneme sorusunun içeriği: kâğıt denemede kırpılmış fotoğraf, uygulama içi denemede havuzdaki soru (şıklar işaretli).
function examQuestionContent(r) {
  if (r.image_path) return lazyImg('photos', r.image_path);
  const qn = r.questions;
  if (!qn) return null;
  return [qn.image_path ? lazyImg('questions', qn.image_path) : null,
    qn.stem ? h('p', { class: 'stem small' }, qn.stem) : null,
    h('div', { class: 'stack', style: 'gap: 4px' }, ['A', 'B', 'C', 'D'].filter((k) => qn.choices?.[k] !== undefined).map((k) =>
      h('div', { class: 'opt small' + (k === r.correct_answer ? ' right' : k === r.student_answer ? ' wrong' : '') },
        h('b', {}, k), h('span', {}, qn.choices[k]))))];
}
const examNet = (rs) => rs.reduce((s, r) => s + r.correct - r.wrong / 3, 0);
/* Net değişimi (velinin isteği, 2026-12-13: çalışmanın sınava yansıyıp yansımadığını tahmin etmek yerine görelim).
   Denemelerin uzunluğu aynı değildir (tam deneme, branş, okul sınavı), o yüzden net sayısı değil net oranı karşılaştırılır:
   net / soru sayısı, yüzde olarak. Yön için en az 4 deneme gerekir: son k deneme ile ondan önceki k deneme (k en çok 3).
   3 puandan küçük fark "aynı" sayılır. Sonucu olmayan deneme sayılmaz. subjects verilirse yalnızca o dersler. */
const NET_TREND_SAME = 3;
function netTrend(exams, results, subjects) {
  const seen = (r) => !subjects || subjects.includes(r.subject);
  const point = (e, rs) => {
    const n = rs.reduce((a, r) => a + r.correct + r.wrong + r.blank, 0);
    return n ? { id: e.id, name: e.name, date: e.exam_date, n, net: examNet(rs), pct: (examNet(rs) / n) * 100 } : null;
  };
  const sorted = [...exams].sort((a, b) => (a.exam_date < b.exam_date ? -1 : a.exam_date > b.exam_date ? 1 : 0));
  const series = (keep) => sorted.map((e) => point(e, results.filter((r) => r.exam_id === e.id && keep(r)))).filter(Boolean);
  const avg = (pts) => pts.reduce((a, p) => a + p.pct, 0) / pts.length;
  const change = (pts) => {
    if (pts.length < 4) return null;
    const k = Math.min(3, Math.floor(pts.length / 2));
    const last = avg(pts.slice(-k)), prev = avg(pts.slice(-2 * k, -k)), diff = last - prev;
    return { k, last, prev, diff, dir: diff >= NET_TREND_SAME ? 'up' : diff <= -NET_TREND_SAME ? 'down' : 'same' };
  };
  const points = series(seen);
  const names = [...new Set(results.filter(seen).map((r) => r.subject))];
  const bySubject = names.map((subject) => { const pts = series((r) => r.subject === subject); return { subject, count: pts.length, change: change(pts) }; });
  return { points, change: change(points), bySubject };
}
/* Advice for the parent: pure part (parent's request, 2026-12-28: "analyse this in our app and advise the parent"; same day:
   "isn't doing a little but always what counts here?"). Regularity comes first, never the score or the number of questions.
   A day counts when the child really tried at least ADVICE_DAY_MIN questions; a question skipped with "birlikte bakalım" is
   not a try. The last 7 days are compared with the 21 days before them; when nothing has been solved yet today, the window ends
   yesterday, so a report opened in the morning does not show an empty day. Exams solved in the app and the parent's own trials
   are left out. plan: questions that really come per day (free plan limit included).
   Returns [{ id, tone, ...numbers }], most important first; the texts are in adviceText. */
const ADVICE_DAY_MIN = 5, ADVICE_MIN = 20, ADVICE_FAST = 5;
function parentAdvice(rows, today, { plan = null, together = 0 } = {}) {
  const dayOf = (r) => localDate(new Date(r.answered_at));
  const work = rows.filter((r) => r.track !== 'check' && r.track !== 'deneme').map((r) => ({ ...r, day: dayOf(r) }));
  const end = work.some((r) => r.day === today) ? today : addDays(today, -1);
  const from = addDays(end, -6), before = addDays(end, -27);
  const last = work.filter((r) => r.day >= from && r.day <= end), prev = work.filter((r) => r.day >= before && r.day < from);
  const tried = (rs) => rs.filter((r) => !r.needs_help);
  const pct = (rs) => (rs.length ? Math.round((rs.filter((r) => r.correct).length / rs.length) * 100) : null);
  const daysOf = (rs) => { const by = {}; tried(rs).forEach((r) => { by[r.day] = (by[r.day] || 0) + 1; }); return Object.values(by).filter((n) => n >= ADVICE_DAY_MIN).length; };
  if (last.length + prev.length < ADVICE_MIN) return [{ id: 'early', tone: 'info' }];
  const first = work.reduce((a, r) => (r.day < a ? r.day : a), end);
  const isNew = first > from; // started within the last 7 days: too early to speak about regularity
  const days = daysOf(last), prevDays = daysOf(prev);
  const triedLast = tried(last), triedPrev = tried(prev), ok = pct(triedLast), okPrev = pct(triedPrev);
  // A lighter daily number, only when it is clearly below the present plan. 20 a day or fewer is already light (the free plan gives 10).
  const lighter = (perDay) => { const n = Math.min(40, Math.max(10, Math.round(perDay / 5) * 5)); return plan > 20 && n <= plan * 0.8 ? n : null; };
  const out = [];
  if (isNew) out.push({ id: 'new', tone: 'info' });
  else if (days >= 5) out.push({ id: 'steady', tone: 'good', days });
  else {
    const base = triedPrev.length && prevDays ? triedPrev.length / prevDays : triedLast.length / Math.max(1, days);
    const usual = first <= addDays(before, 6) ? Math.round(prevDays / 3) : null; // days a week, only when it started in the first of the three weeks or earlier
    const rare = days <= 2;
    out.push({ id: rare ? 'rare' : 'gaps', tone: 'warn', days, usual: rare && usual >= 3 && usual > days ? usual : null,
      good: rare && triedPrev.length >= ADVICE_MIN && okPrev >= 75 ? okPrev : null, plan: lighter(base / 2) });
  }
  const more = [];
  const blank = last.filter((r) => r.needs_help);
  const skips = last.length >= ADVICE_MIN && blank.length >= 8 && blank.length / last.length >= 0.2;
  if (skips) {
    const fast = blank.filter((r) => (r.duration_sec || 0) <= ADVICE_FAST).length;
    more.push({ id: 'skips', tone: 'warn', n: last.length, blank: blank.length, fast: fast > blank.length / 2,
      ok: triedLast.length >= ADVICE_MIN ? ok : null, same: triedLast.length >= ADVICE_MIN && triedPrev.length >= ADVICE_MIN && ok >= okPrev - 5,
      plan: days >= 3 && !out.some((a) => a.plan) ? lighter(triedLast.length / days) : null });
  }
  const rushed = triedLast.filter((r) => !r.correct && (r.duration_sec || 0) <= ADVICE_FAST);
  if (triedLast.length >= ADVICE_MIN && rushed.length >= 5 && rushed.length / triedLast.length >= 0.1) more.push({ id: 'rushes', tone: 'warn', n: triedLast.length, k: rushed.length });
  // A subject that stays hard although the child works on it: four weeks, only questions that got more than a few seconds.
  const effort = tried([...last, ...prev]).filter((r) => (r.duration_sec || 0) > ADVICE_FAST && r.questions?.subject);
  const hard = [...new Set(effort.map((r) => r.questions.subject))].map((subject) => {
    const mine = effort.filter((r) => r.questions.subject === subject), rest = effort.filter((r) => r.questions.subject !== subject);
    return { subject, n: mine.length, right: mine.filter((r) => r.correct).length, ok: pct(mine), rest: rest.length >= ADVICE_MIN ? pct(rest) : null };
  }).filter((x) => x.n >= ADVICE_MIN && x.ok < 60 && x.rest != null && x.rest - x.ok >= 10).sort((a, b) => a.ok - b.ok)[0];
  if (hard) more.push({ id: 'hard', tone: 'warn', subject: hard.subject, n: hard.n, right: hard.right, rest: hard.rest });
  const old = last.filter((r) => r.track === 'mistake');
  if (last.length >= ADVICE_MIN && old.length / last.length >= 0.6 && pct(old) < 60) more.push({ id: 'old', tone: 'warn', share: Math.round((old.length / last.length) * 100) });
  if (!skips && together >= 5) more.push({ id: 'together', tone: 'info', n: together });
  const fixed = old.filter((r) => r.correct && !(r.confidence && r.confidence <= 50)).length;
  return [...out, ...more.slice(0, 2), ...(fixed >= 3 ? [{ id: 'fixed', tone: 'good', n: fixed }] : [])]; // short on purpose: at most two worries
}
/* Advice for the parent: end */
/* Tekrarlarda gelişim (velinin sorusu, 2026-12-13: "raporda yalnız denemelerle ilgili gelişmeler görülüyor, konu tekrarı
   veya hata tekrarı ile ilgili gelişmeleri de görebilmek mümkün mü?"). Son 8 hafta, bugünden geriye 7'şer günlük dilimler.
   Hata tekrarı ayrı, konu soruları (konu tekrarı, ek çalışma, konudan soru çöz) ayrı: her hafta kaç soru, yüzde kaçı doğru,
   yüzde kaçı emin ve doğru (%75 ve üstü emin, eski kayıtlarda "emindim"). Yön: son 4 hafta ile önceki 4 hafta, her yarıda
   en az REVIEW_TREND_HALF soru varsa; 3 puandan küçük fark "aynı" (NET_TREND_SAME). subjects verilirse yalnızca o dersler. */
const REVIEW_TREND_WEEKS = 8, REVIEW_TREND_THIN = 10, REVIEW_TREND_HALF = 20;
const REVIEW_TREND_GROUP = { mistake: 'mistake', topic: 'topic', extra: 'topic', practice: 'topic' };
function reviewTrend(rows, today, subjects) {
  const start = addDays(today, -(REVIEW_TREND_WEEKS * 7 - 1));
  const cell = () => ({ n: 0, ok: 0, sure: 0 });
  const weeks = Array.from({ length: REVIEW_TREND_WEEKS }, (_, i) => ({ from: addDays(start, i * 7), to: addDays(start, i * 7 + 6), mistake: cell(), topic: cell() }));
  const bySubject = {};
  const add = (c, r) => {
    c.n++;
    if (r.correct) c.ok++;
    if (r.correct && (r.confidence != null ? r.confidence >= 75 : r.confident === true)) c.sure++;
  };
  for (const r of rows) {
    const group = REVIEW_TREND_GROUP[r.track], subject = r.questions?.subject;
    if (!group || !subject || (subjects && !subjects.includes(subject))) continue;
    const i = Math.floor(daysBetween(start, localDate(new Date(r.answered_at))) / 7);
    if (i < 0 || i >= REVIEW_TREND_WEEKS) continue;
    add(weeks[i][group], r);
    const half = i < REVIEW_TREND_WEEKS / 2 ? 'prev' : 'last';
    bySubject[subject] ||= { prev: cell(), last: cell() };
    add(bySubject[subject][half], r);
  }
  const pct = (c, key = 'ok') => (c.n ? (c[key] / c.n) * 100 : null);
  const sum = (cells) => cells.reduce((a, c) => ({ n: a.n + c.n, ok: a.ok + c.ok, sure: a.sure + c.sure }), cell());
  const change = (prev, last, key = 'ok') => {
    if (prev.n < REVIEW_TREND_HALF || last.n < REVIEW_TREND_HALF) return null;
    const p = pct(prev, key), l = pct(last, key), diff = l - p;
    return { prev: p, last: l, diff, dir: diff >= NET_TREND_SAME ? 'up' : diff <= -NET_TREND_SAME ? 'down' : 'same' };
  };
  const half = REVIEW_TREND_WEEKS / 2;
  const of = (group) => {
    const prev = sum(weeks.slice(0, half).map((w) => w[group])), last = sum(weeks.slice(half).map((w) => w[group]));
    return { n: prev.n + last.n, change: change(prev, last), sure: change(prev, last, 'sure') };
  };
  return { weeks, pct, mistake: of('mistake'), topic: of('topic'),
    bySubject: Object.entries(bySubject).map(([subject, b]) => ({ subject, n: b.prev.n + b.last.n, change: change(b.prev, b.last) })) };
}

/* Çözdüğü denemenin kartı (velinin isteği, 2026-11-17: "yalnızca netleri yazıyor, toplam kaç soruda o netleri yapmış? toplam net,
   ders ders net yazalım mı?"): adı ve tarihi, toplam net, kaç soruda kaç doğru, yanlış, boş; birden çok ders varsa ders ders
   net (dersler uygulamanın ders sırasıyla). Sonucu okunamayan eski denemede yalnızca ad ve net kalır. */
function pastExamCard(p) {
  const order = Object.keys(SUBJECTS);
  const rs = [...(p.exam_results || [])].sort((a, b) => order.indexOf(a.subject) - order.indexOf(b.subject));
  const sum = (k) => rs.reduce((s, r) => s + (r[k] || 0), 0);
  const d = sum('correct'), y = sum('wrong'), b = sum('blank');
  return h('div', { class: 'card flat stack', style: 'padding: 12px; gap: 8px' },
    h('div', { class: 'spread' },
      h('div', {}, h('div', {}, p.name), h('div', { class: 'small muted' }, `${fmtDate(p.exam_date)}${p.time_note ? ' · ' + p.time_note : ''}`)),
      h('b', { class: 'num' }, `net ${fmtNet(examNet(rs))}`)),
    rs.length ? h('p', { class: 'small muted num' }, h('span', {}, `${d + y + b} soru · ${d} doğru · ${y} yanlış`), b ? h('span', {}, ` · ${b} boş`) : null) : null,
    rs.length > 1 ? h('div', { class: 'row', style: 'gap: 6px' }, rs.map((r) => {
      const tag = subjTag(r.subject);
      tag.append(' ', h('b', { class: 'num' }, fmtNet(r.correct - r.wrong / 3)));
      return tag;
    })) : null);
}

async function viewExamHub() {
  loading();
  const lgs = isLgsStudent(state.student);
  const [bookletRows, openTopics, past] = await Promise.all([
    lgs ? q(sb.from('questions').select('booklet, topic_id').in('booklet', BOOKLETS.map((b) => b[0])).eq('active', true)) : [],
    lgs ? q(sb.from('topic_status').select('topic_id').eq('student_id', sid()).in('status', ['active', 'gap'])) : [],
    q(sb.from('exams').select('id, name, booklet, exam_date, time_note, exam_results(subject, correct, wrong, blank)')
      .eq('student_id', sid()).eq('kind', 'uygulama').order('created_at', { ascending: false }).limit(12)),
  ]);
  // Gerçek LGS bütün yılın konularını kapsar: kitapçık, bütün soruları gelip hepsinin konusu işlenince açılır.
  const open = new Set(openTopics.map((t) => t.topic_id));
  const count = {}, untaught = {};
  bookletRows.forEach((r) => {
    count[r.booklet] = (count[r.booklet] || 0) + 1;
    if (r.topic_id && !open.has(r.topic_id)) untaught[r.booklet] = (untaught[r.booklet] || 0) + 1;
  });
  const booklets = BOOKLETS.filter(([id, , , n]) => (count[id] || 0) >= n && !untaught[id]);
  const resume = savedExam();
  // Bedava planda uygulamada haftada bir deneme (plan.js); yarım kalan deneme her zaman sürdürülür.
  const examWait = planExamWait(await planInfo(), past, localDate());
  state.examWait = examWait;
  const minutes = (subjects, n) => Math.round(subjects.reduce((s, x) => s + SECTION_COUNTS[x] * maxSeconds(x), 0) / 60);

  const bookletCard = ([id, title, section, n]) => {
    const last = past.find((p) => p.booklet === id);
    return h('div', { class: 'card stack', style: 'gap: 6px' },
      h('div', { class: 'spread' }, h('b', {}, title),
        h('span', { class: 'small muted num' }, `${n} soru · ${minutes(SECTION_SUBJECTS[section])} dk`)),
      last ? h('p', { class: 'small muted' }, `Daha önce çözdün: net ${fmtNet(examNet(last.exam_results || []))} (${fmtDate(last.exam_date)})`) : null,
      h('button', { class: last ? 'block' : 'primary block', disabled: examWait ? true : null, onclick: () => startBookletExam(id, title, section) }, last ? 'Yeniden çöz' : 'Başla'));
  };

  render(
    h('header', { class: 'stack', style: 'gap: 4px' },
      h('p', { class: 'label' }, 'Deneme'),
      h('h1', {}, 'Deneme çöz'),
      h('p', { class: 'muted' }, lgs ? 'Gerçek sınav gibi: süre işler, doğru cevaplar sonunda görünür.' : 'Süreli bir deneme: doğru cevaplar sonunda görünür.')),
    resume ? h('section', { class: 'card', style: 'border-color: var(--amber)' },
      h('p', { class: 'label' }, 'Yarım kalan deneme'),
      h('h2', {}, resume.title),
      h('p', { class: 'small muted' }, resume.endsAt > Date.now()
        ? `Kalan süre ${fmtDuration(Math.round((resume.endsAt - Date.now()) / 1000))} · ${Object.keys(resume.answers).length}/${resume.questions.length} cevaplandı`
        : 'Süresi doldu; açınca sonuç hesaplanır.'),
      h('div', { class: 'row' },
        h('button', { class: 'primary', style: 'flex: 1', onclick: () => showExam(resume) }, resume.endsAt > Date.now() ? 'Devam et' : 'Sonucu gör'),
        h('button', { class: 'ghost', onclick: () => { if (confirm('Bu deneme silinsin mi? Cevapların kaydedilmez.')) { dropExam(); viewExamHub(); } } }, 'Bırak'))) : null,
    examWait ? h('p', { class: 'note small quota-line' }, `Bu haftanın denemesini çözdün. Sıradaki deneme ${planDay(examWait)} günü açılır.`) : null,
    booklets.length ? h('section', { class: 'stack' },
      h('h2', {}, 'Gerçek LGS soruları'),
      h('p', { class: 'small muted' }, 'Son üç yılın LGS soruları, sınavdaki sırasıyla ve süresiyle. Bu sorular günlük tekrarda hiç gelmez.'),
      booklets.map(bookletCard),
      booklets.length < BOOKLETS.length ? h('p', { class: 'small muted' }, 'Diğer kitapçıklar, konuları okulda işlenince burada açılır.') : null) : null,
    h('section', { class: 'stack' },
      h('h2', {}, 'Karma deneme'),
      h('p', { class: 'small muted' }, lgs
        ? 'İşlediğin konulardan, daha önce görmediğin sorularla; her başlayışta yeni bir deneme. Konular LGS\'de çıkma sıklığına göre seçilir.'
        : 'İşlediğin konulardan, daha önce görmediğin 30 soru.'),
      lgs ? ['sozel', 'sayisal'].map((section) => h('div', { class: 'card stack', style: 'gap: 6px' },
        h('div', { class: 'spread' }, h('b', {}, `Karma · ${SECTION_NAMES[section]}`),
          h('span', { class: 'small muted num' }, `${SECTION_SUBJECTS[section].reduce((s, x) => s + SECTION_COUNTS[x], 0)} soru · ${minutes(SECTION_SUBJECTS[section])} dk`)),
        h('button', { class: 'block', disabled: examWait ? true : null, onclick: () => startMixedExam(section) }, 'Başla')))
        : h('div', { class: 'card stack', style: 'gap: 6px' },
          h('div', { class: 'spread' }, h('b', {}, 'Karma deneme'), h('span', { class: 'small muted num' }, '30 soru')),
          h('button', { class: 'block', disabled: examWait ? true : null, onclick: () => startMixedExam(null) }, 'Başla')),
      lgs && !booklets.length ? h('p', { class: 'small muted' }, 'Gerçek LGS soruları bütün yılın konularını kapsadığı için konular okulda işlenince açılacak.') : null),
    past.length ? h('section', { class: 'stack' },
      h('h2', {}, 'Çözdüğün denemeler'),
      past.map(pastExamCard)) : null,
    // Kâğıt deneme yükleme Yükle sekmesinde; buradan da bir dokunuşla gidilir.
    h('p', { class: 'small muted', style: 'text-align: center' }, 'Kâğıt üzerinde bir deneme mi çözdün? ',
      h('a', { href: '#', onclick: (e) => { e.preventDefault(); go('send'); } }, 'Yükle sekmesinden gönder.')));
}

// Yüklemenin listede görünen adı.
const subLabel = (s) => s.exams?.name || (s.books?.title && `📚 ${s.books.title}`)
  || { kitap: 'Kitap sayfaları', soru: 'Gönderilen sorular', okuma: 'Okuduğum kitap' }[s.kind] || 'Yükleme';
// Yüklemenin ne zaman gönderildiği, işlendiyse ne zaman işlendiği (velinin isteği, 2026-11-20: "ne zaman upload edildi onu
// da yazabiliriz"). Gönderilme zamanı olmayan eski kayıtta oluşturulma zamanı.
const subWhen = (s) => {
  const sent = s.submitted_at || s.created_at;
  if (!sent) return null;
  const f = (d) => new Date(d).toLocaleString(LOCALE, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  return h('p', { class: 'small muted sub-when' }, s.status === 'done' && s.processed_at
    ? `Gönderildi ${f(sent)} · işlendi ${f(s.processed_at)}` : `Gönderildi ${f(sent)}`);
};

/* Öğrencinin Yükle sekmesi: tek tek soru gönderme (testte yapamadığı ya da beğendiği sorular), ilkokulda okuduğu
   kitabın sayfaları ve kâğıt deneme. Altta gönderdiği soruların çözümleri (görev işledikten sonra) ve son yüklemelerin
   durumu. */
async function viewSend() {
  loading();
  const primary = (state.student?.grade ?? 8) <= 4;
  const [subs, myBooks] = await Promise.all([
    q(sb.from('submissions').select('id, kind, status, created_at, submitted_at, processed_at, result_note, exams(name), books(title)')
      .eq('student_id', sid()).neq('status', 'draft').order('created_at', { ascending: false }).limit(8)),
    primary ? q(sb.from('books').select('id, title, exam_date').eq('student_id', sid()).order('created_at', { ascending: false })) : [],
  ]);
  const today = localDate();
  const done = subs.filter((s) => s.kind === 'soru' && s.status === 'done').map((s) => s.id);
  const added = done.length ? await q(sb.from('questions')
    .select('id, subject, stem, image_path, choices, answer, hint, solution, source_note, submission_id, topics(name)')
    .in('submission_id', done).order('created_at', { ascending: false }).limit(12)) : [];
  // Bedava planda kâğıt deneme ve kitap yükleme kapalı, soru fotoğrafı haftada sınırlı (plan.js): kartlar durur, düğmeler
  // kapanır; gönderdikleri ve çözümleri görünür.
  const planNow = await planInfo();
  const noUpload = !planNow.uploads ? true : null;
  const noAsk = planQuestionLeft(planNow) <= 0 ? true : null;

  render(
    h('header', { class: 'stack', style: 'gap: 4px' },
      h('p', { class: 'label' }, 'Yükle'),
      h('h1', {}, 'Fotoğrafla gönder'),
      h('p', { class: 'muted' }, 'Tek tek sorular ya da kâğıt üzerinde çözdüğün bir deneme.')),
    h('section', { class: 'card stack', style: 'gap: 8px' },
      h('h2', {}, 'Soru ekle'),
      h('p', { class: 'small muted' }, planQueued(planNow)
        ? 'Okulda, ödevde ya da testte yapamadığın bir soru mu var? Fotoğrafını çek, gönder. Sıra gelince çözümünü yazarım; takıldığın konu hata tekrarına girer. Çok beğendiğin soruları da gönderebilirsin.'
        : 'Okulda, ödevde ya da testte yapamadığın bir soru mu var? Fotoğrafını çek, gönder. ' +
        'Bir saat içinde çözümünü yazarım; takıldığın konu hata tekrarına girer. Çok beğendiğin soruları da gönderebilirsin.'),
      planUploadLine(planNow, 'soru'),
      noAsk ? h('p', { class: 'note small quota-line' }, 'Bu haftanın soru fotoğrafları tamam. Yeni hak pazartesi açılır.') : null,
      h('button', { class: 'primary block', disabled: noAsk, onclick: () => go('ask') }, 'Soru ekle')),
    noUpload && primary ? h('p', { class: 'note small quota-line' }, 'Kitap yükleme şu an kapalı. Velin Ayarlar\'dan açabilir.') : null,
    // İlkokul: okuduğu kitabın sayfaları. Sorular sınav tarihine kadar Bugün'de, konu tekrarının altında gelir.
    primary ? h('section', { class: 'card stack', style: 'gap: 8px' },
      h('h2', {}, 'Okuduğum kitap'),
      h('p', { class: 'small muted' }, 'Okuduğun kitabın sayfalarını fotoğrafla. Kitaptan sorular hazırlarım; sınavına kadar her gün Bugün sayfasında gelir.'),
      h('button', { class: 'block', disabled: noUpload, onclick: () => { state.readBook = null; go('read'); } }, 'Kitap sayfalarını gönder'),
      myBooks.map((b) => h('div', { class: 'spread', style: 'padding-top: 8px; border-top: 1px solid var(--rule)' },
        h('div', {}, h('div', {}, `📚 ${b.title}`),
          h('div', { class: 'small muted' }, !b.exam_date ? 'Sınav tarihi yok' : b.exam_date < today ? `Sınavı geçti (${fmtDate(b.exam_date)})` : `Sınav ${fmtDate(b.exam_date)}`)),
        !b.exam_date || b.exam_date >= today
          ? h('button', { class: 'ghost small', disabled: noUpload, onclick: () => { state.readBook = b.id; go('read'); } }, 'Sayfa ekle') : null))) : null,
    h('section', { class: 'card stack', style: 'gap: 8px' },
      h('h2', {}, 'Kâğıt deneme'),
      h('p', { class: 'small muted' }, 'Kâğıt üzerinde bir deneme mi çözdün? Fotoğraflarını gönder, ben notlandırayım.'),
      planNow.paper_month ? h('p', { class: 'small muted quota-line' }, `Bu ay ${planNow.paper_month} kâğıt denemenin ${planNow.paper_used} tanesi yüklendi.`) : null,
      planNow.paper_month === 0 ? h('p', { class: 'note small quota-line' }, 'Kâğıt deneme yükleme şu an kapalı. Velin Ayarlar\'dan açabilir.') : null,
      planRewardNote(planNow, state.profile?.role === 'parent'),
      h('button', { class: 'block', disabled: planPaperLeft(planNow) <= 0 ? true : null, onclick: () => go('paper') }, 'Kâğıt denemeyi yükle')),
    added.length ? h('section', { class: 'stack' },
      h('h2', {}, 'Gönderdiğin sorular'),
      added.map((x) => h('div', { class: 'card stack', style: 'gap: 8px' },
        h('div', { class: 'row' }, subjTag(x.subject), h('span', { class: 'small muted' }, x.topics?.name || ''),
          /beğen/i.test(x.source_note || '') ? h('span', { class: 'tag green' }, 'Beğendin') : h('span', { class: 'tag amber' }, 'Yapamamıştın')),
        x.image_path ? lazyImg('questions', x.image_path) : null,
        x.stem ? h('p', { class: 'stem small' }, x.stem) : null,
        h('div', { class: 'stack', style: 'gap: 4px' }, ['A', 'B', 'C', 'D'].filter((k) => x.choices?.[k] !== undefined).map((k) =>
          h('div', { class: 'opt small' }, h('b', {}, k), h('span', {}, x.choices[k])))),
        h('details', {}, h('summary', {}, 'Çözümü gör'),
          h('div', { class: 'note', style: 'margin-top: 8px' },
            h('p', {}, h('b', {}, `Doğru cevap: ${x.answer}`)),
            x.hint ? h('p', { class: 'small', style: 'margin-top: 6px' }, h('b', {}, 'İpucu: '), x.hint) : null,
            x.solution ? solutionBox(x.solution, x.id, { cls: '', style: 'margin-top: 6px' }) : null))))) : null,
    subs.length ? h('section', { class: 'card flat stack', style: 'gap: 6px' },
      h('p', { class: 'label' }, 'Son yüklemeler'),
      subs.map((s) => h('div', { class: 'stack', style: 'gap: 2px; padding-top: 6px; border-top: 1px solid var(--rule)' },
        h('div', { class: 'spread' }, h('span', {}, subLabel(s)), statusTag(s.status)),
        subWhen(s),
        s.result_note && s.status !== 'submitted' ? h('p', { class: 'small muted' }, s.result_note) : null))) : null);
}

async function startBookletExam(id, title, section) {
  if (state.examWait) return;
  if (savedExam() && !confirm('Yarım kalan bir denemen var; yenisine başlarsan o silinir. Başlansın mı?')) return;
  const qs = await q(sb.from('questions').select('id, subject, topic_id, styles, target_seconds, stem, image_path, choices, answer, hint, solution, booklet_no')
    .eq('booklet', id).eq('active', true).order('booklet_no'));
  beginExam({ id, booklet: id, title, section, questions: qs });
}

// Karma deneme: LGS bölümünün ders ve soru sayıları (ilkokulda 30 soru, günlük plan ağırlığıyla); her derste
// konular LGS sıklığına göre ağırlıklı seçilir, aynı konudan art arda gelme ihtimali azalır.
async function startMixedExam(section) {
  if (state.examWait) return;
  if (savedExam() && !confirm('Yarım kalan bir denemen var; yenisine başlarsan o silinir. Başlansın mı?')) return;
  loading('Deneme hazırlanıyor…');
  const counts = section ? SECTION_COUNTS : dailyPlan({ ...state.student, daily_questions: 30, daily_by_subject: null });
  const subjects = section ? SECTION_SUBJECTS[section] : studentSubjects(state.student);
  const statuses = await q(sb.from('topic_status').select('topic_id').eq('student_id', sid()).in('status', ['active', 'gap']));
  const topicIds = statuses.map((s) => s.topic_id);
  const [topics, pool, seenRows, reserved] = await Promise.all([
    q(sb.from('topics').select('id, subject, sort, lgs_avg').in('id', topicIds.length ? topicIds : ['-'])),
    q(sb.from('questions').select('id, subject, topic_id, styles, target_seconds, stem, image_path, choices, answer, hint, solution, variant_of, variant_of_exam, source_note')
      .in('topic_id', topicIds.length ? topicIds : ['-']).eq('active', true).eq('exam_only', false)),
    q(sb.from('reviews').select('question_id').eq('student_id', sid())),
    reservedVariants(),
  ]);
  const seen = new Set(seenRows.map((r) => r.question_id));
  const byTopic = Object.fromEntries(topics.map((t) => [t.id, t]));
  const pickWeighted = (list) => {
    let r = Math.random() * list.reduce((s, x) => s + x.w, 0);
    for (const x of list) { r -= x.w; if (r <= 0) return x; }
    return list[list.length - 1];
  };
  const chosen = [];
  for (const subject of subjects) {
    const buckets = topics.filter((t) => t.subject === subject).map((t) => ({
      t, w: Math.max(0.2, t.lgs_avg == null ? 1 : +t.lgs_avg),
      cands: shuffle(pool.filter((p) => p.topic_id === t.id && !seen.has(p.id) && !isVariantOf(p, reserved))),
    }));
    for (let i = 0; i < (counts[subject] || 0); i++) {
      const open = buckets.filter((b) => b.cands.length);
      if (!open.length) break;
      const b = pickWeighted(open);
      chosen.push(b.cands.shift());
      b.w *= 0.6;
    }
  }
  if (chosen.length < 10) { toast('Bu deneme için henüz yeterli soru yok; biraz sonra tekrar dene.'); return viewExamHub(); }
  const order = section ? SECTION_SUBJECTS[section] : subjects;
  chosen.sort((a, b) => (order.indexOf(a.subject) - order.indexOf(b.subject)) || ((byTopic[a.topic_id]?.sort ?? 0) - (byTopic[b.topic_id]?.sort ?? 0)));
  const title = section ? `Karma deneme · ${SECTION_NAMES[section]}` : 'Karma deneme';
  beginExam({ id: section ? `karma-${section}` : 'karma', booklet: null, title, section, questions: chosen });
}

function beginExam({ id, booklet, title, section, questions }) {
  if (!questions.length) { toast('Bu deneme için soru bulunamadı.'); return viewExamHub(); }
  const seconds = questions.reduce((s, x) => s + maxSeconds(x.subject), 0);
  const exam = { id, booklet, title, section, questions, answers: {}, marks: {}, times: {}, current: 0,
    startedAt: Date.now(), endsAt: Date.now() + seconds * 1000, studentId: sid() };
  storeExam(exam);
  showExam(exam);
}

function showExam(exam) {
  state.exam = exam;
  clearInterval(state.examTimer);
  if (history.state?.overlay !== 'exam') pushOverlay('exam'); // geri tuşu önce sorar; sonuçtan tek geri Deneme'ye
  if (Date.now() >= exam.endsAt) return finishExam(exam, 'Süre doldu');
  const total = exam.questions.length;
  let shownAt = Date.now();
  const spend = () => {
    const qid = exam.questions[exam.current].id;
    exam.times[qid] = (exam.times[qid] || 0) + (Date.now() - shownAt) / 1000;
    shownAt = Date.now();
  };
  // Geri tuşuyla çıkılırsa "Ara ver" düğmesi gibi: o sorunun süresi yazılır, deneme telefonda saklanır.
  state.leaveOverlay = () => { spend(); storeExam(exam); };
  const timer = h('span', { class: 'timer num' });
  const tick = () => {
    const left = Math.round((exam.endsAt - Date.now()) / 1000);
    if (left <= 0) { spend(); return finishExam(exam, 'Süre doldu'); }
    timer.textContent = fmtDuration(left);
    timer.classList.toggle('over', left < 300);
  };
  const go2 = (i) => { spend(); exam.current = Math.max(0, Math.min(total - 1, i)); storeExam(exam); draw(); };

  const body = h('div', { class: 'stack' });
  const draw = () => {
    const qn = exam.questions[exam.current];
    const ans = exam.answers[qn.id];
    const inSubject = exam.questions.filter((x) => x.subject === qn.subject);
    const choiceBtns = ['A', 'B', 'C', 'D'].filter((k) => qn.choices?.[k] !== undefined).map((k) =>
      h('button', { class: 'choice', 'aria-pressed': String(ans === k), onclick: () => {
        if (exam.answers[qn.id] === k) delete exam.answers[qn.id]; else exam.answers[qn.id] = k;
        storeExam(exam); draw(); inkPicked();
      } }, h('b', {}, k), h('span', {}, qn.choices[k])));
    const grid = h('div', { class: 'exam-grid' }, exam.questions.map((x, i) =>
      h('button', { class: 'exam-cell' + (exam.answers[x.id] ? ' done' : '') + (exam.marks[x.id] ? ' marked' : '') + (i === exam.current ? ' now' : ''),
        'aria-label': `${i + 1}. soru`, onclick: () => go2(i) }, i + 1)));
    const qCard = h('section', { class: 'card' });
    fill(body,
      fill(qCard,
        h('div', { class: 'spread' },
          h('div', { class: 'row' }, subjTag(qn.subject), h('span', { class: 'small muted' }, `${inSubject.indexOf(qn) + 1}. soru`)),
          h('span', { class: 'small muted num' }, `${exam.current + 1}/${total}`)),
        qn.image_path ? lazyImg('questions', qn.image_path) : null,
        qn.stem ? h('p', { class: 'stem' }, stemNodes(qn)) : null),
      h('div', { class: 'choices' }, choiceBtns),
      h('div', { class: 'row', style: 'justify-content: space-between' },
        h('button', { class: 'chip', 'aria-pressed': String(!!exam.marks[qn.id]), onclick: () => {
          exam.marks[qn.id] = !exam.marks[qn.id]; storeExam(exam); draw();
        } }, 'T (tahmin)'),
        h('div', { class: 'row' },
          h('button', { class: 'ghost', disabled: exam.current === 0 || null, onclick: () => go2(exam.current - 1) }, '‹ Önceki'),
          h('button', { class: exam.current === total - 1 ? 'ghost' : 'primary', disabled: exam.current === total - 1 || null, onclick: () => go2(exam.current + 1) }, 'Sonraki ›'))),
      h('details', {}, h('summary', { class: 'small' }, `Soru haritası · ${Object.keys(exam.answers).length}/${total} cevaplandı`), grid));
    inkShow(qn.id, qCard); // karalama kâğıdı: önceki soruya dönünce çizimleri durur
  };

  render(
    h('div', { class: 'qhead stack', style: 'gap: 8px' },
      h('div', { class: 'spread' },
        h('button', { class: 'ghost', onclick: () => {
          if (!confirm('Denemeden çıkarsan süre işlemeye devam eder; Deneme sayfasından kaldığın yere dönebilirsin. Çıkılsın mı?')) return;
          spend(); storeExam(exam); clearInterval(state.examTimer); state.exam = null; go('upload');
        } }, '← Ara ver'),
        inkButton(),
        timer,
        h('button', { class: 'ghost', onclick: () => {
          const empty = total - Object.keys(exam.answers).length;
          if (!confirm(empty ? `${empty} soru boş. Denemeyi bitirmek istediğine emin misin?` : 'Denemeyi bitirmek istediğine emin misin?')) return;
          spend(); finishExam(exam, 'Bitirdi');
        } }, 'Bitir')),
      h('p', { class: 'small muted' }, exam.title)),
    body, inkPanel());
  draw();
  tick();
  state.examTimer = setInterval(tick, 1000);
}

// Denemeyi bitirir: sonucu hesaplar, kaydeder (kâğıt denemeler gibi), yanlış/boşları hata tekrarına açar.
async function finishExam(exam, reason) {
  clearInterval(state.examTimer);
  if (exam.saving) return;
  exam.saving = true;
  loading('Sonuç hesaplanıyor…');
  const order = exam.section ? SECTION_SUBJECTS[exam.section] : [...new Set(exam.questions.map((x) => x.subject))];
  const rows = exam.questions.map((x) => {
    const ans = exam.answers[x.id] || null;
    return { qn: x, ans, outcome: !ans ? 'bos' : ans === x.answer ? 'dogru' : 'yanlis', time: Math.round(exam.times[x.id] || 0), guess: !!exam.marks[x.id] };
  });
  const per = {};
  for (const r of rows) {
    const p = (per[r.qn.subject] ||= { subject: r.qn.subject, correct: 0, wrong: 0, blank: 0 });
    if (r.outcome === 'dogru') p.correct++; else if (r.outcome === 'yanlis') p.wrong++; else p.blank++;
  }
  const results = order.filter((s) => per[s]).map((s) => per[s]);
  let saved = false;
  try {
    const today = localDate();
    const ex = await q(sb.from('exams').insert({ student_id: sid(), name: exam.booklet ? exam.title : `${exam.title} · ${fmtDate(today)}`,
      kind: 'uygulama', exam_date: today, booklet: exam.booklet, time_note: reason }).select('id').single());
    await q(sb.from('exam_results').insert(results.map((r) => ({ ...r, exam_id: ex.id, student_id: sid() }))));
    const qNo = {};
    const eqs = await q(sb.from('exam_questions').insert(rows.map((r) => ({
      exam_id: ex.id, student_id: sid(), subject: r.qn.subject, q_no: (qNo[r.qn.subject] = (qNo[r.qn.subject] || 0) + 1),
      topic_id: r.qn.topic_id, styles: r.qn.styles || [], student_answer: r.ans, correct_answer: r.qn.answer, outcome: r.outcome,
      marked_guess: r.guess, question_id: r.qn.id, time_sec: r.time, hint: r.qn.hint, solution: r.qn.solution,
    }))).select('id, question_id'));
    const eqId = Object.fromEntries(eqs.map((e) => [e.question_id, e.id]));
    // Görülen sorular bir daha günlük tekrarda gelmesin. Boş bırakılanlar istatistiğe girmesin (voided).
    const revs = await q(sb.from('reviews').insert(rows.map((r) => ({
      student_id: sid(), question_id: r.qn.id, track: 'deneme', answer: r.ans, correct: r.outcome === 'dogru',
      duration_sec: r.time, confident: r.guess ? false : null, confidence: r.guess ? 25 : null, voided: !r.ans,
    }))).select('id, question_id'));
    // Sonuç sayfasındaki "Soruda sorun var" için (examReport): sorunun deneme satırı ve cevap kaydı.
    const revId = Object.fromEntries(revs.map((v) => [v.question_id, v.id]));
    for (const r of rows) { r.eqId = eqId[r.qn.id] || null; r.reviewId = revId[r.qn.id] || null; }
    // Yanlış ve boşların hepsi hata tekrarına, konusu henüz işlenmemiş olsa da: yarın o sorunun benzeri,
    // sonra 2, 4, 14, 30 gün.
    const misses = rows.filter((r) => r.outcome !== 'dogru' && r.qn.topic_id);
    if (misses.length) {
      await q(sb.from('items').insert(misses.map((r) => ({
        student_id: sid(), track: 'mistake', topic_id: r.qn.topic_id, question_id: r.qn.id, exam_question_id: eqId[r.qn.id],
        step: 0, interval_days: 1, due_date: addDays(today, 1), note: r.outcome === 'bos' ? 'Denemede boş' : 'Denemede yanlış',
      }))));
    }
    saved = true;
    dropExam();
  } catch (e) {
    console.error(e);
    exam.saving = false;
    exam.endsAt = Math.min(exam.endsAt, Date.now()); // süre bitti sayılır; kayıt tekrar denenebilir
    storeExam(exam);
  }
  state.exam = null;
  showExamResult(exam, rows, results, reason, saved);
}

/* Denemenin sonuç sayfasında "Soruda sorun var" (velinin isteği, 2026-12-13: "deneme çözerken bazı sorular yanlıştı ama
   işaretleyemedik, düğme yoktu"). Oturumdaki bildirimle aynı türler ve aynı kayıt (question_feedback); soru hatalı diye
   bildirilirse cevabı sayılmaz (reviews.voided), bu sorudan açılan hata tekrarı kapanır ve soru kontrol edilene kadar
   havuzdan çekilir. Denemenin kaydedilmiş neti değişmez. */
function examReport(r, doneText = 'Bildirdin. Kontrol edip cevap yazacağım; bu soru hata tekrarına girmeyecek.') {
  return reportForm({
    kinds: FEEDBACK_KINDS.filter(([k]) => DISPUTE_KINDS.has(k)),
    doneText,
    send: async (kind, note) => {
      if (r.reviewId) await q(sb.from('reviews').update({ voided: true }).eq('id', r.reviewId));
      if (r.eqId) await q(sb.from('items').update({ state: 'done', note: 'Soru hatalı bildirildi' }).eq('student_id', sid()).eq('exam_question_id', r.eqId));
      await q(sb.rpc('retire_reported_question', { qid: r.qn.id }));
      await q(sb.from('question_feedback').insert({ student_id: sid(), question_id: r.qn.id, review_id: r.reviewId || null, kind, note }));
    },
  });
}

/* "Sorun var" bildiriminin kutusu: tür seçilir, "yanlış" türlerinde nerede sorun olduğu yazılır, gönderilir.
   Dönen [bağlantı, kutu] çifti olduğu yere konur. Denemenin sonuç sayfası, veli/öğretmenin soru kartı ve soru
   havuzunda olmayan içerik (contentReport) bunu kullanır; oturumdaki soru ekranının kendi kutusu vardır. */
function reportForm({ kinds, send, label = 'Soruda sorun var', title = 'Bu soruda ne sorun var?', doneText }) {
  const NOTE_ASK = {
    cevap_yanlis: 'Doğrusu ne olmalı, neden? Örn: "B de doğru, çünkü…"',
    soru_hatali: 'Nerede hata var? Örn: "Tablodaki sayı metindekiyle aynı değil."',
    anlasilmiyor: 'Hangi kısmı anlaşılmıyor?',
  };
  let kind = null;
  const note = h('textarea', { rows: 3, maxlength: 500, 'aria-label': 'Sorunun açıklaması', placeholder: 'İstersen kısaca açıkla (isteğe bağlı)' });
  const need = h('p', { class: 'small muted', hidden: true }, 'Göndermek için nerede sorun olduğunu kısaca yaz.');
  const ready = () => {
    const ok = !!kind && (!NOTE_ASK[kind] || note.value.trim().length >= 5);
    sendBtn.disabled = !ok;
    need.hidden = ok || !NOTE_ASK[kind];
  };
  note.addEventListener('input', ready);
  const chips = kinds.map(([k, text]) => h('button', { class: 'chip', 'aria-pressed': 'false', onclick: (e) => {
    kind = k;
    chips.forEach((c) => c.setAttribute('aria-pressed', String(c === e.currentTarget)));
    note.placeholder = NOTE_ASK[k] || 'İstersen kısaca açıkla (isteğe bağlı)';
    ready();
  } }, text));
  const sendBtn = h('button', { class: 'primary', disabled: true, onclick: async () => {
    sendBtn.disabled = true;
    try { await send(kind, note.value.trim() || null); }
    catch (e) {
      console.error(e);
      sendBtn.disabled = false;
      return toast('Gönderilemedi, tekrar dene.');
    }
    box.replaceWith(h('p', { class: 'small muted report-done' }, doneText || 'Bildirdin. Kontrol edip cevap yazacağım.'));
    link.remove();
  } }, 'Gönder');
  const box = h('div', { class: 'card flat stack report-box', style: 'gap: 6px', hidden: true },
    h('h3', {}, title), h('div', { class: 'chips' }, chips), note, need,
    h('div', { class: 'row' }, sendBtn, h('button', { class: 'ghost', onclick: () => { box.hidden = true; } }, 'Vazgeç')));
  const link = h('button', { class: 'ghost small muted report-link', onclick: () => { box.hidden = !box.hidden; if (!box.hidden) box.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); } }, label);
  return [link, box];
}

/* Soru havuzunda olmayan içerikte "sorun var" (velinin isteği, 2026-12-13: konu anlatımındaki sorular, sözlü çalışma,
   kelimeler; "buradan sorunun doğru olup olmadığını anlarız"). content_feedback'e yazılır; sonucu ve takvimi etkilemez,
   içerik kontrol edilene kadar yerinde kalır. src: { source: 'lesson' | 'oral' | 'word', ref, part, shown }. */
const CONTENT_KINDS = ['cevap_yanlis', 'soru_hatali', 'anlasilmiyor', 'diger'];
function contentReport(src, opts = {}) {
  if (!sid()) return null;
  return reportForm({
    kinds: FEEDBACK_KINDS.filter(([k]) => CONTENT_KINDS.includes(k)),
    label: opts.label, title: opts.title,
    doneText: opts.doneText || 'Bildirdin. Kontrol edip cevap yazacağım.',
    send: (kind, note) => q(sb.from('content_feedback').insert({ student_id: sid(), source: src.source, ref: String(src.ref).slice(0, 200),
      part: src.part ? String(src.part).slice(0, 40) : null, shown: src.shown ? String(src.shown).slice(0, 700) : null, kind, note })),
  });
}
// Konu anlatımının kartlarındaki bağlantı (lessonView'in opts.report'u).
const lessonReport = (topicId) => (part, shown, isAsk) => contentReport({ source: 'lesson', ref: topicId, part, shown },
  isAsk ? {} : { label: 'Bu kartta sorun var', title: 'Bu kartta ne sorun var?' });

function showExamResult(exam, rows, results, reason, saved) {
  const total = examNet(results);
  const weighted = results.reduce((s, r) => s + (SUBJECTS[r.subject]?.coef || 1) * (r.correct - r.wrong / 3), 0);
  const missed = rows.filter((r) => r.outcome !== 'dogru');
  render(
    h('header', { class: 'stack', style: 'gap: 4px' },
      h('p', { class: 'label' }, reason === 'Süre doldu' ? 'Süre doldu' : 'Deneme bitti'),
      h('h1', {}, exam.title)),
    !saved ? h('section', { class: 'card', style: 'border-color: var(--red)' },
      h('p', {}, 'Sonuç kaydedilemedi (internet?). Cevapların telefonda duruyor.'),
      h('button', { class: 'primary block', onclick: () => finishExam(exam, reason) }, 'Tekrar kaydet')) : null,
    h('section', { class: 'card', style: 'text-align: center' },
      h('p', { class: 'label' }, 'Net'),
      h('p', { class: 'task' }, h('span', { class: 'big num' }, fmtNet(total))),
      isLgsStudent(state.student) ? h('p', { class: 'small muted' }, `Katsayılı net ${fmtNet(weighted)} (Türkçe, Matematik, Fen ×4). 3 yanlış 1 doğruyu götürür.`) : null),
    // Asker olmuş çocukta büyük uzaylı savaşı (ana gemiyle; yüzde 80 ve üstü doğruda süper bomba).
    saved ? battleCard(rows.length - missed.length, missed.length,
      rows.filter((r) => r.outcome === 'dogru' && battleHard('deneme', r.qn.target_seconds, state.student?.grade)).length, 'exam') : null,
    saved ? danceCard(rows.length - missed.length) : null,
    h('div', { class: 'scroll-x' }, h('table', {},
      h('thead', {}, h('tr', {}, h('th', {}, 'Ders'), h('th', {}, 'D'), h('th', {}, 'Y'), h('th', {}, 'B'), h('th', {}, 'Net'))),
      h('tbody', {}, results.map((r) => h('tr', {},
        h('td', {}, SUBJECTS[r.subject]?.name || r.subject), h('td', {}, r.correct), h('td', {}, r.wrong), h('td', {}, r.blank),
        h('td', { class: 'num' }, fmtNet(r.correct - r.wrong / 3))))))),
    saved && missed.length ? h('p', { class: 'small muted' }, 'Yanlış ve boşların hata tekrarına girdi: yarın benzerleri gelecek. Bir saat içinde yanlışlarının nedenini seçme görevi de ana sayfana düşer.') : null,
    missed.length ? h('section', { class: 'stack' },
      h('h2', {}, `Yanlış ve boşların (${missed.length})`),
      missed.map((r) => h('article', { class: 'card stack', style: 'gap: 8px' },
        h('div', { class: 'spread' },
          h('div', { class: 'row' }, subjTag(r.qn.subject), h('span', { class: 'small muted' }, `${exam.questions.filter((x) => x.subject === r.qn.subject).indexOf(r.qn) + 1}. soru`)),
          h('span', { class: 'tag ' + (r.outcome === 'bos' ? 'amber' : 'red') }, r.outcome === 'bos' ? 'Boş' : 'Yanlış')),
        r.qn.image_path ? lazyImg('questions', r.qn.image_path) : null,
        r.qn.stem ? h('p', { class: 'stem small' }, r.qn.stem) : null,
        h('div', { class: 'stack', style: 'gap: 4px' }, ['A', 'B', 'C', 'D'].filter((k) => r.qn.choices?.[k] !== undefined).map((k) =>
          h('div', { class: 'opt small' + (k === r.qn.answer ? ' right' : k === r.ans ? ' wrong' : '') },
            h('b', {}, k), h('span', {}, r.qn.choices[k]), k === r.ans ? h('span', { class: 'muted' }, ' ← seçimin') : null))),
        r.qn.solution ? h('details', {}, h('summary', { class: 'small' }, 'Çözüm'), solutionBox(r.qn.solution, r.qn.id, { style: 'margin-top: 6px' })) : null,
        lessonDetails(r.qn.topic_id),
        saved ? examReport(r) : null))) : null,
    h('button', { class: 'primary block', onclick: () => go('upload') }, 'Deneme sayfası'));
}

// ---------------------------------------------------------------- öğrenci: konular

// Konunun durumu (Konular sayfaları): eksik, takipteki yanlış sayısı, tekrarı kapalı, oturdu, tekrarda ya da yeni.
function topicLevel(topic, status, items) {
  const t = items.find((i) => i.topic_id === topic.id && i.track === 'topic');
  const openMistakes = items.filter((i) => i.topic_id === topic.id && i.track === 'mistake' && i.state === 'active').length;
  if (status === 'gap') return ['Eksik', 'red'];
  if (openMistakes) return [`${openMistakes} yanlış takipte`, 'amber'];
  if (t && t.state === 'paused' && isRare(topic)) return ['Tekrar kapalı', ''];
  if (t && t.step >= 4) return ['Oturdu', 'green'];
  if (t) return ['Tekrarda', ''];
  return ['Yeni', ''];
}

/* Öğrencinin Konular sayfası (velinin isteği, 2026-11-01): konuları yalnızca görür, işaretleyemez (konuları veli
   işaretler, yıllık plandaki haftası gelince kendiliğinden de açılırlar). İşlenen bir konuya dokununca konunun sayfası
   açılır; oradan yalnızca o konudan soru çözer (viewTopicPractice). İşlenmeyen konular soluk durur. */
async function viewMyTopics() {
  loading();
  const [topics, statuses, items] = await Promise.all([
    // "Kitap okuma" konusu okuduğu kitabın sorularınındır; Konular'da görünmez.
    q(sb.from('topics').select('id, subject, grade, name, sort, planned_start, lgs_avg').in('curriculum', curriculumSet(state.student))
      .in('grade', studentGrades(state.student)).not('id', 'like', '%.kitap-okuma')),
    q(sb.from('topic_status').select('topic_id, status').eq('student_id', sid())),
    q(sb.from('items').select('topic_id, track, step, state').eq('student_id', sid())),
  ]);
  const st = Object.fromEntries(statuses.map((s) => [s.topic_id, s.status]));
  const covered = (t) => !!st[t.id] && st[t.id] !== 'not_taught';
  const row = (t) => {
    if (!covered(t)) {
      return h('div', { class: 'topic-row off' }, h('span', { class: 'name' }, t.name),
        h('span', { class: 'tag' }, t.grade === state.student.grade && t.planned_start ? `Plan: ${fmtDate(t.planned_start)}` : 'Henüz işlenmedi'));
    }
    const [label, color] = topicLevel(t, st[t.id], items);
    return h('button', { class: 'topic-row go', onclick: () => { state.topicId = t.id; go('konu'); } },
      h('span', { class: 'name' }, t.name), h('span', { class: 'tag ' + color }, label));
  };
  // Kendi sınıfının bütün konuları; veli üst sınıf konusu açtıysa yalnızca açtıkları.
  const cards = (list, showAll) => visibleSubjects().map((s) => {
    const mine = list.filter((t) => t.subject === s && (showAll || covered(t))).sort((a, b) => a.sort - b.sort);
    if (!mine.length) return null;
    return h('section', { class: 'card' },
      h('div', { class: 'spread' }, subjTag(s), h('span', { class: 'small muted' }, `${mine.filter(covered).length} / ${mine.length} işlendi`)),
      mine.map(row));
  });
  const grade = state.student.grade ?? 8;
  const upper = studentGrades(state.student).filter((g) => g !== grade)
    .map((g) => [g, cards(topics.filter((t) => t.grade === g), false).filter(Boolean)]).filter(([, c]) => c.length);
  render(
    h('header', { class: 'stack', style: 'gap: 4px' },
      h('p', { class: 'label' }, 'Konular'),
      h('h1', {}, 'Hangi konuyu çalışmak istersin?'),
      h('p', { class: 'small muted' }, 'Okulda işlediğin bir konuya dokun, yalnızca o konudan soru çöz. Yanlışların hata tekrarına girer.'),
      exportButton(null, '🖨️ Yapamadığın soruları yazdır ya da Excel\'e aktar')),
    cards(topics.filter((t) => t.grade === grade), true),
    upper.map(([g, c]) => [h('h2', { style: 'margin-top: 8px' }, g === 0 ? 'Anaokulu konuları' : `${g}. sınıf konuları`), c]),
    !topics.length ? h('div', { class: 'card flat' }, h('p', { class: 'muted' }, 'Bu sınıfın konu listesi henüz yüklenmedi.')) : null);
}

/* Konu çalışmasının soruları: konunun havuzundan practicePick ile en fazla TOPIC_PRACTICE_QUESTIONS soru. Oturumda
   madde yoktur (item.id boş, track 'practice'): konu tekrarının takvimi değişmez, yanlış yapılan soru hata tekrarına
   girer, cevaplar günlük plana sayılmaz. */
async function buildPractice(topic) {
  const pool = await q(sb.from('questions').select('id, topic_id, subject, styles, target_seconds, stem, image_path, choices, answer, hint, solution, variant_of, variant_of_exam, book_id, source_note')
    .eq('topic_id', topic.id).eq('active', true).eq('exam_only', false)); // gerçek LGS soruları denemeye saklı
  const [rows, reserved] = await Promise.all([
    pool.length ? q(sb.from('reviews').select('question_id, correct, answered_at').eq('student_id', sid()).eq('voided', false).in('question_id', pool.map((p) => p.id))) : [],
    reservedVariants(),
  ]);
  const answered = new Map();
  for (const r of rows) {
    const a = answered.get(r.question_id) || { at: '', wrong: false };
    if (r.answered_at > a.at) a.at = r.answered_at;
    if (!r.correct) a.wrong = true;
    answered.set(r.question_id, a);
  }
  const item = { id: null, track: 'practice', topic_id: topic.id, topics: { subject: topic.subject, name: topic.name, sort: topic.sort, lgs_avg: topic.lgs_avg } };
  const picked = practicePick(pool, answered, reserved, TOPIC_PRACTICE_QUESTIONS);
  return {
    entries: picked.map((question) => ({ item, question })),
    seconds: picked.reduce((s, p) => s + maxSeconds(p.subject) + 15, 0),
    fresh: picked.filter((p) => !answered.has(p.id)).length, // bu çalışmadaki yeni sorular
  };
}

// Öğrencinin seçtiği konunun sayfası: durumu, varsa kısa anlatımı ve "Bu konudan soru çöz".
async function viewTopicPractice() {
  const id = state.topicId;
  if (!id) return go('topics', 'replace'); // sayfa yenilendi: hangi konu olduğu bilinmiyor
  loading();
  const [topic, status, items, lessons] = await Promise.all([
    q(sb.from('topics').select('id, subject, grade, name, sort, lgs_avg').eq('id', id).maybeSingle()),
    q(sb.from('topic_status').select('status, lesson, tutor_note, youtube_query').eq('student_id', sid()).eq('topic_id', id).maybeSingle()),
    q(sb.from('items').select('topic_id, track, step, state, due_date').eq('student_id', sid()).eq('topic_id', id)),
    lessonIndex(),
  ]);
  if (!topic) return go('topics', 'replace');
  const covered = !!status && status.status !== 'not_taught';
  const practice = covered ? await buildPractice(topic) : { entries: [], seconds: 0, fresh: 0 };
  // Bedava planın günlük sınırı konu çalışmasını da kapsar (plan.js).
  const planNow = await planInfo();
  const planLeft = practice.entries.length ? await planLeftToday(planNow, topic.subject === 'bilsem') : Infinity; // BİLSEM'in kendi günlük hakkı var
  const planFull = planLeft <= 0;
  if (planLeft < practice.entries.length) {
    [practice.entries] = planTrim([practice.entries], planLeft);
    practice.seconds = practice.entries.reduce((n, e) => n + maxSeconds(e.question.subject) + 15, 0);
    practice.fresh = Math.min(practice.fresh, practice.entries.length);
  }
  const [label, color] = topicLevel(topic, status?.status, items);
  const review = items.find((i) => i.track === 'topic' && i.state === 'active');
  const n = practice.entries.length;
  render(
    h('header', { class: 'stack', style: 'gap: 6px' },
      h('div', { class: 'row' }, subjTag(topic.subject), covered ? h('span', { class: 'tag ' + color }, label) : null),
      h('h1', {}, topic.name),
      covered && review ? h('p', { class: 'small muted' }, review.due_date <= localDate()
        ? 'Bu konunun tekrar günü geldi; Bugün sayfasındaki konu tekrarında gelecek.' : `Sıradaki konu tekrarı: ${fmtDate(review.due_date)}`) : null),
    // Ortak konu anlatımı (lesson.js): önce anlatım, sonra soru.
    lessons.has(id) ? h('section', { class: 'card lesson-card' },
      h('p', { class: 'label' }, 'Konu anlatımı'),
      h('p', { class: 'small muted' }, 'Kısa kartlar ve küçük sorularla adım adım anlatım.'),
      h('button', { class: 'block', onclick: () => openLesson(id) }, '📖 Anlatımı aç')) : null,
    !covered ? h('div', { class: 'card flat' }, h('p', { class: 'muted' }, 'Bu konu okulda henüz işlenmedi. İşlenince buradan çalışabilirsin.'))
      : h('section', { class: 'card task' },
        h('p', { class: 'label' }, 'Konu çalışması'),
        n ? [h('div', { class: 'row' }, h('span', { class: 'big num' }, n), h('span', { class: 'muted' }, `soru · yaklaşık ${Math.max(1, Math.round(practice.seconds / 60))} dakika`)),
             h('p', { class: 'small muted' }, (practice.fresh === n ? 'Hepsi daha önce görmediğin sorular. '
               : practice.fresh ? `${practice.fresh} tanesi yeni, ${n - practice.fresh} tanesi daha önce doğru yaptığın sorular. `
               : 'Daha önce doğru yaptığın sorular geliyor; bu konunun yeni soruları günlük tekrarların için ayrıldı. ')
               + 'Yalnızca bu konudan sorular gelir; yanlış yaptıkların hata tekrarına girer.'),
             h('button', { class: 'primary block', onclick: () => runSession('practice', practice, 'konu') }, `Bu konudan ${n} soru çöz`)]
          : planFull ? h('p', { class: 'muted quota-line' }, `Bugünlük bu kadar: ${topic.subject === 'bilsem' ? planNow.bilsem_day : planNow.daily_questions} sorunu çözdün. Yarın yenileri gelecek.`)
            : h('p', { class: 'muted' }, 'Bu konunun soruları şimdilik günlük tekrarların için ayrıldı. Yeni sorular hazırlanıyor; birkaç saat sonra tekrar bak.')),
    // Özel ders notu veli ve öğretmene (velinin isteği, 2026-11-11): eksik konu kapansa da durur.
    status?.tutor_note && isParentView() ? h('details', { class: 'card' }, h('summary', {}, '📝 Özel ders notu'), h('div', { class: 'note teacher', style: 'margin-top: 8px' }, status.tutor_note)) : null,
    covered && status?.lesson ? h('details', { class: 'card' }, h('summary', {}, '📖 Bu konunun kısa anlatımı'), h('div', { class: 'note teacher', style: 'margin-top: 8px' }, status.lesson)) : null,
    covered ? h('a', { class: 'btn block', href: status?.youtube_query ? 'https://www.youtube.com/results?search_query=' + encodeURIComponent(status.youtube_query) : youtubeSearch(topic.name), target: '_blank', rel: 'noopener' }, 'YouTube’da konu anlatımı') : null);
}

async function viewTopics() {
  // Öğrenci konuları yalnızca görür ve bir konuyu seçip çalışır (viewMyTopics). Konuları veli işaretler, yıllık plandaki
  // haftası gelince kendiliğinden de açılır. Eksik konuların kısa anlatımı öğrenciye soru çözerken de açılır (gapLessons).
  if (state.profile?.role === 'student') return viewMyTopics();
  loading();
  const [topics, statuses, items] = await Promise.all([
    // "Kitap okuma" konusu okuduğu kitabın sorularınındır; Konular'da işaretlenmez.
    q(sb.from('topics').select('*').in('curriculum', curriculumSet(state.student)).in('grade', studentGrades(state.student)).not('id', 'like', '%.kitap-okuma')),
    q(sb.from('topic_status').select('*').eq('student_id', sid())),
    q(sb.from('items').select('topic_id, track, step, state, due_date, note').eq('student_id', sid())),
  ]);
  const st = Object.fromEntries(statuses.map((s) => [s.topic_id, s]));
  const byId = Object.fromEntries(topics.map((t) => [t.id, t]));
  const gaps = statuses.filter((s) => s.status === 'gap' && byId[s.topic_id]);
  const maybe = statuses.filter((s) => s.status === 'maybe_not_taught' && byId[s.topic_id]);

  const setStatus = async (topicId, status) => {
    await q(sb.from('topic_status').upsert({ student_id: sid(), topic_id: topicId, status, updated_at: new Date().toISOString() }));
    await q(sb.from('items').update({ state: status === 'not_taught' ? 'paused' : 'active' }).eq('student_id', sid()).eq('topic_id', topicId).neq('state', 'done'));
    toast(status === 'not_taught' ? 'Tamam, konu işlenene kadar bekletiyorum.' : 'Tamam, takibe aldım.');
    viewTopics();
  };

  const level = (topicId) => topicLevel(byId[topicId], st[topicId]?.status, items);

  render(
    h('header', { class: 'stack', style: 'gap: 4px' },
      h('p', { class: 'label' }, isParentView() ? `Konular · ${state.student.display_name}` : 'Konularım'),
      h('h1', {}, isParentView() ? 'Konular' : 'Ne durumdayım?')),
    gaps.length ? h('section', { class: 'stack' },
      h('h2', {}, 'Tekrar çalışılacak konular'),
      gaps.map((g) => h('div', { class: 'card' },
        h('div', { class: 'row' }, subjTag(byId[g.topic_id].subject), h('b', {}, byId[g.topic_id].name)),
        g.lesson ? h('div', { class: 'note teacher' }, g.lesson) : h('p', { class: 'small muted' }, 'Kısa konu anlatımı hazırlanıyor.'),
        g.youtube_query ? h('a', { class: 'btn block', href: 'https://www.youtube.com/results?search_query=' + encodeURIComponent(g.youtube_query), target: '_blank', rel: 'noopener' }, 'YouTube’da konu anlatımı izle') : null))) : null,
    maybe.length && !isTeacherView() ? h('section', { class: 'stack' },
      h('h2', {}, 'Bu konuları okulda işlediniz mi?'),
      h('p', { class: 'small muted' }, 'Denemede çıktı ama hepsi boş ya da yanlış. Henüz işlenmediyse zayıflık saymıyorum.'),
      maybe.map((m) => h('div', { class: 'card' },
        h('div', { class: 'row' }, subjTag(byId[m.topic_id].subject), h('b', {}, byId[m.topic_id].name)),
        h('div', { class: 'row' },
          h('button', { style: 'flex: 1', onclick: () => setStatus(m.topic_id, 'not_taught') }, 'Henüz işlemedik'),
          h('button', { style: 'flex: 1', onclick: () => setStatus(m.topic_id, 'active') }, 'İşledik'))))) : null,
    h('section', { class: 'stack', style: 'gap: 4px' },
      h('h2', {}, 'Okulda işlenen konular'),
      h('p', { class: 'small muted' }, isTeacherView()
        ? 'İşaretli konular okulda işlenmiş ve tekrar takviminde. Konu işaretlerini veli değiştirir; yıllık plana göre kendiliğinden de açılırlar.'
        : isParentView()
        ? 'İşlenen konuları işaretleyin; işaretli konular tekrar takvimine girer. İşaretsizler, yıllık plandaki haftası gelince kendiliğinden açılır.'
        : 'İşlediğin konuları işaretle; işaretli konular tekrar takvimine girer. İşlemediğin bir konunun işaretini kaldırırsan o konudan soru gelmez.')),
    subjectCards(topics.filter((t) => t.grade === state.student.grade), false),
    // Üst sınıf konuları (veli açtıysa): yıllık plana göre kendiliğinden açılmaz, işaretlenince takibe girer.
    studentGrades(state.student).filter((g) => g !== state.student.grade).map((g) => [
      h('section', { class: 'stack', style: 'gap: 4px; margin-top: 8px' },
        h('h2', {}, g === 0 ? 'Anaokulu konuları' : `${g}. sınıf konuları`),
        h('p', { class: 'small muted' }, isTeacherView()
          ? 'Üst sınıfın konuları. İşaretli olanlar tekrar takviminde.'
          : 'Bir üst sınıfın konuları. Bunlar kendiliğinden açılmaz; çalışmak istediğiniz konuyu işaretleyin, o konudan sorular gelmeye başlar.')),
      subjectCards(topics.filter((t) => t.grade === g), true)]),
    !topics.length ? h('div', { class: 'card flat' }, h('p', { class: 'muted' }, 'Bu sınıfın konu listesi henüz yüklenmedi.')) : null);

  function subjectCards(gradeTopics, extra) {
    return visibleSubjects().map((s) => {
      const list = gradeTopics.filter((t) => t.subject === s).sort((a, b) => a.sort - b.sort);
      if (!list.length) return null;
      const covered = (t) => st[t.id] && st[t.id].status !== 'not_taught';
      const countText = () => `${list.filter(covered).length} / ${list.length} ${extra ? 'açık' : 'işlendi'}`;
      const count = h('span', { class: 'small muted' }, countText());
      return h('section', { class: 'card' },
        h('div', { class: 'spread' }, subjTag(s), count),
        list.map((t) => {
          const tag = h('span', { class: 'tag' });
          const paint = () => {
            if (!covered(t)) {
              tag.className = 'tag';
              tag.textContent = st[t.id]?.status === 'not_taught' ? 'Bekliyor'
                : !extra && t.planned_start ? `Plan: ${fmtDate(t.planned_start)}` : '';
              tag.hidden = !tag.textContent; // boş etiket gri bir çizgi gibi görünmesin
              return;
            }
            tag.hidden = false;
            const [label, color] = level(t.id);
            tag.className = 'tag ' + color;
            tag.textContent = label;
          };
          paint();
          const box = h('input', { type: 'checkbox', id: 'topic-' + t.id, checked: covered(t) || null, disabled: isTeacherView() || null, onchange: async () => {
            box.disabled = true;
            try {
              await setCovered(t.id, box.checked, isRare(t) && rareOff());
              st[t.id] = { ...(st[t.id] || {}), status: box.checked ? 'active' : 'not_taught' };
              if (box.checked && !items.some((i) => i.topic_id === t.id && i.track === 'topic')) items.push({ topic_id: t.id, track: 'topic', step: 0, state: isRare(t) && rareOff() ? 'paused' : 'active' });
              paint();
              count.textContent = countText();
            } catch (e) {
              box.checked = !box.checked;
              toast('Kaydedilemedi, tekrar dene.');
            }
            box.disabled = false;
          } });
          // 8. sınıfta konunun LGS'de yılda kaç soru getirdiği; nadir konunun tekrarı açılıp kapanabilir.
          const lgsInfo = t.lgs_avg == null ? null : h('span', { class: 'small muted', style: 'display: block' },
            isRare(t) ? `LGS'de nadir çıkıyor${rareOff() ? '' : ` · tekrar aralığı ${String(+(state.student.rare_factor ?? 2)).replace('.', ',')} kat`}`
              : `LGS'de yılda ~${String(+t.lgs_avg).replace('.', ',')} soru`);
          const topicItem = () => items.find((i) => i.topic_id === t.id && i.track === 'topic');
          const rareBtn = isRare(t) && !isTeacherView() ? h('button', { class: 'ghost small', style: 'padding: 2px 0; min-height: 0; display: block', onclick: async (e) => {
            e.preventDefault();
            const it = topicItem();
            if (!it) return toast('Önce konuyu işlendi olarak işaretle.');
            const on = it.state !== 'active';
            try {
              await q(sb.from('items').update(on ? { state: 'active', note: 'Konu tekrarı elle açıldı.' }
                : { state: 'paused', note: 'LGS\'de nadir çıkıyor; konu tekrarı kapalı (Konular\'dan açılabilir).' })
                .eq('student_id', sid()).eq('topic_id', t.id).eq('track', 'topic'));
            } catch (err) { return toast('Kaydedilemedi, tekrar dene.'); }
            it.state = on ? 'active' : 'paused';
            rareBtn.textContent = on ? 'Tekrarı kapat' : 'Tekrarı aç';
            paint();
            toast(on ? 'Tamam, bu konu da tekrar edilecek.' : 'Tamam, bu konunun tekrarı kapandı.');
          } }, topicItem()?.state === 'active' ? 'Tekrarı kapat' : 'Tekrarı aç') : null;
          return h('label', { class: 'topic-row', for: 'topic-' + t.id }, box,
            h('span', { class: 'name' }, t.name, lgsInfo, rareBtn), tag);
        }));
    });
  }
}

function isParentView() { return state.profile?.role !== 'student'; }
function isTeacherView() { return state.profile?.role === 'teacher'; }

/* Konuyu "okulda işlendi" (takibe al) ya da "işlenmedi" (beklet) yapar.
   İlk kez işaretlenen konunun ilk tekrarı yarın gelir. */
// LGS'de yılda ortalama yarım sorudan az gelen konu (8. sınıf). Tekrar aralığı velinin seçtiği kat kadar
// açılır (profiles.rare_factor); "tekrar etme" (0) seçildiyse bu konuların tekrarı kapalı başlar.
const isRare = (t) => t?.lgs_avg != null && +t.lgs_avg < 0.5;
const rareOff = () => +(state.student?.rare_factor ?? 2) === 0;

async function setCovered(topicId, covered, rare = false) {
  const now = new Date().toISOString();
  if (!covered) {
    await q(sb.from('topic_status').upsert({ student_id: sid(), topic_id: topicId, status: 'not_taught', updated_at: now }));
    await q(sb.from('items').update({ state: 'paused' }).eq('student_id', sid()).eq('topic_id', topicId).eq('state', 'active'));
    return;
  }
  await q(sb.from('topic_status').upsert({ student_id: sid(), topic_id: topicId, status: 'active', first_seen: localDate(), updated_at: now }));
  const existing = await q(sb.from('items').select('id').eq('student_id', sid()).eq('topic_id', topicId).eq('track', 'topic'));
  if (existing.length) {
    // Nadir konunun tekrarı işaretle açılmaz; açmak için Konular'daki "Tekrarı aç" düğmesi var.
    if (!rare) await q(sb.from('items').update({ state: 'active' }).eq('student_id', sid()).eq('topic_id', topicId).eq('state', 'paused'));
  } else {
    await q(sb.from('items').insert({ student_id: sid(), track: 'topic', topic_id: topicId, step: 0, interval_days: 1, due_date: addDays(localDate(), 1),
      ...(rare ? { state: 'paused', note: 'LGS\'de nadir çıkıyor; konu tekrarı kapalı (Konular\'dan açılabilir).' } : {}) }));
  }
}

// ---------------------------------------------------------------- kelime kartları

/* Kelime kartları: okuldaki İngilizce dersinden ayrı, ilkokul için İngilizce kelime çalışması; ayrı sekmede,
   günlük plandaki derslere sayılmaz. Kelimeler docs/words.json'da, kolaydan zora gruplar hâlinde. Kartta İngilizce
   kelime çıkar, çocuk dört Türkçe anlamdan birini seçer ve sorulardaki gibi ne kadar emin olduğunu işaretler;
   iyice bildiği kelimelerde bazen tersi ya da yalnızca dinlemesi sorulur. Bilemediği ya da emin olmadan bildiği kelime
   oturumun sonunda bir kez daha gelir. Ne zaman tekrar geleceğini FSRS hesaplar (aşağıda). Günde kaç kart: veli
   ayarı (profiles.daily_words); boşsa 1–4. sınıfa 10, diğerlerine kapalı. */

/* Tekrar zamanı: FSRS (Free Spaced Repetition Scheduler 4.5; Anki'nin de kullandığı yöntem). Her kelimenin kararlılığı
   (stability: hatırlama olasılığının %90'a düşmesine kadar geçen gün) ve zorluğu (difficulty, 1–10) tutulur. Kelime,
   unutmadan önce, hatırlama olasılığı %90'a düşerken gelir.
   - Bildikçe kararlılık büyür, aralık açılır; üst sınır yok.
   - Yanlış cevap o kelimenin sınırını gösterir: kararlılık düşer, aralık o sınırın altına çekilir, sonra yeniden açılır.
     Sık unutulan kelimenin zorluğu artar, aralığı daha yavaş açılır.
   - Çocuğun kendi hafızası da öğrenilir (fitWordScale): geçmiş cevaplarında modelin tahmininden iyi mi kötü mü
     hatırladığına göre bütün aralıklar bir katsayıyla çarpılır.
   Emin olma ölçeği FSRS notudur: yanlış 1, doğru ama kararsız ya da tahmin 2, büyük ölçüde emin 3, tamamen emin 4.
   İlk görüşte tamamen emin bildiği kelimeyi ("yes") zaten biliyor sayar: ilk kararlılık 110 gün (FSRS'te 13,8). */
const FSRS_W = [0.4872, 1.4003, 3.7145, 110, 5.1618, 1.2298, 0.8975, 0.031, 1.6474, 0.1367, 1.0461, 2.1072, 0.0793, 0.3246, 1.587, 0.2272, 2.8755];
const FSRS_FACTOR = 19 / 81; // hatırlama eğrisi R(t) = (1 + FACTOR·t/S)^-0,5; t = S iken %90
const wordGrade = (ok, confidence) => (!ok ? 1 : confidence <= 50 ? 2 : confidence === 75 ? 3 : 4);
const recallChance = (days, stability) => (1 + (FSRS_FACTOR * days) / stability) ** -0.5;
// prev: { stability, difficulty } ya da ilk görüşte null; days: son tekrardan bu yana geçen gün.
function nextWordState(prev, grade, days) {
  const w = FSRS_W;
  const clampD = (d) => Math.min(10, Math.max(1, d));
  if (!prev?.stability) return { stability: w[grade - 1], difficulty: clampD(w[4] - (grade - 3) * w[5]) };
  const { stability: s, difficulty: d } = prev;
  const r = recallChance(Math.max(0, days), s);
  const stability = grade === 1
    ? Math.min(s, w[11] * d ** -w[12] * ((s + 1) ** w[13] - 1) * Math.exp(w[14] * (1 - r)))
    : s * (1 + Math.exp(w[8]) * (11 - d) * s ** -w[9] * (Math.exp(w[10] * (1 - r)) - 1)
      * (grade === 2 ? w[15] : 1) * (grade === 4 ? w[16] : 1));
  return { stability, difficulty: clampD(w[7] * w[4] + (1 - w[7]) * (d - w[6] * (grade - 3))) };
}
// Kaç gün sonra: kararlılık × çocuğun hafıza katsayısı (en az 1 gün; üst sınır yok, yalnızca tarih taşmasın diye 100 yıl).
const wordDays = (stability, scale = 1) => Math.min(36500, Math.max(1, Math.round(stability * scale)));
/* Çocuğun hafıza katsayısı: daha önce gördüğü kelimelerdeki cevapları (cevap anındaki kararlılık ve geçen gün) için
   modelin tahminiyle gerçekte hatırlayıp hatırlamadığını karşılaştırır, en olası katsayıyı bulur (0,25–4). Az veriyle
   1'e yakın kalır (n / (n + 50) ağırlık); 10 cevaptan azsa 1. */
function fitWordScale(rows) {
  const data = rows.filter((r) => r.stability_before > 0 && r.elapsed_days != null);
  if (data.length < 10) return 1;
  let best = 0, bestLL = -Infinity;
  for (let lk = -1.4; lk <= 1.4001; lk += 0.05) {
    let ll = 0;
    for (const r of data) {
      const p = Math.min(0.999, Math.max(0.001, recallChance(r.elapsed_days, r.stability_before * Math.exp(lk))));
      ll += r.correct ? Math.log(p) : Math.log(1 - p);
    }
    if (ll > bestLL) { bestLL = ll; best = lk; }
  }
  return Math.exp((data.length / (data.length + 50)) * best);
}
// Eski kayıtlar (kararlılığı olmayan): kutu numarasının o zamanki aralığı başlangıç kararlılığı sayılır.
const LEGACY_WORD_DAYS = [0, 1, 3, 7, 14, 30, 60, 110, 280, 730];
const wordLearned = (p) => (p.stability ? p.stability >= 21 : p.box >= 4); // 3 haftayı aşan kararlılık: öğrenildi
// Kelimenin seviyesi (yalnızca kart türünü seçmek için): emin doğru cevapta bir artar, kararsız doğruda bir azalır,
// yanlışta 1. İlk görüşte emin bildiği kelime 2'den başlar.
function nextWordBox(box, ok, confidence) {
  if (!ok) return 1;
  if (confidence >= 75) return box ? Math.min(30, box + 1) : 2;
  return box ? Math.max(1, box - 1) : 1;
}
// Günde kaç kelime kartı: aile isterse açar (velinin isteği), her sınıfta; açılmadıysa kapalı.
const wordsPerDay = (p) => (isTrStudent(p) ? p?.daily_words ?? 0 : 0); // kelime kartları İngilizce–Türkçe: yalnızca Türkiye'de
const WORD_PRAISE = ['Aferin! 🎉', 'Süper! ⭐', 'Harika! 👏', 'Doğru! 🙌', 'Bravo! 🌟'];
let wordList = null;
async function loadWords() {
  if (!wordList) {
    const res = await fetch(`words.json?v=${APP_VERSION}`);
    if (!res.ok) throw new Error('Kelime listesi yüklenemedi');
    const { groups } = await res.json();
    wordList = groups.flatMap((g, group) => g.words.map(([en, tr, emoji]) => ({ en, tr, emoji, group })));
  }
  return wordList;
}
const dayStart = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d.toISOString(); };
const canSpeak = () => 'speechSynthesis' in window && typeof SpeechSynthesisUtterance === 'function';
function speak(text) {
  if (!canSpeak()) return;
  const u = new SpeechSynthesisUtterance(text);
  u.lang = 'en-GB';
  u.rate = 0.85;
  speechSynthesis.cancel();
  speechSynthesis.speak(u);
}
// Soru ekranında sesli okuma (velinin onayı, 2026-12-18): okumayı yeni öğrenen çocuk (anaokulu, 1. ve 2. sınıf) soruyu ve
// şıkları dinler; anaokulunda soru açılınca kendiliğinden bir kez okunur. Ses steps.js'teki gibi seçilir (stepVoice:
// Türkçede Türkçe, İngilizcede ABD İngilizcesi). O dilde ses yoksa düğmeye basınca nedeni söylenir, kendiliğinden
// okumada sessiz kalınır.
// İngilizce dinleme sorusu (Fransa'nın ilkokul İngilizcesi, 2026-12-24): söylenen cümle source_note'ta "ecoute-en:" ile durur ve
// soru metninde “ ” içindedir. Çocuk onu okumaz, dinler: yerinde düğme durur, yazısı cevaptan sonra açılır (listenReveal).
// Cihazda İngilizce ses yoksa yazı görünür; soru cevapsız kalmasın.
const listenPhrase = (qn) => /^ecoute-en:\s*([\s\S]+)$/.exec(qn?.source_note || '')?.[1].trim() || null;
const listenVoice = () => {
  const voices = (canSpeak() ? speechSynthesis.getVoices() : []).filter((v) => /^en/i.test(v.lang)), gb = voices.filter((v) => /^en[-_]GB/i.test(v.lang));
  return [gb, voices].map((l) => l.find((v) => /online|natural/i.test(v.name)) || l[0]).find(Boolean) || null;
};
function sayWith(text, voice, rate) {
  const u = new SpeechSynthesisUtterance(text);
  u.voice = voice; u.lang = voice.lang; u.rate = rate;
  speechSynthesis.speak(u);
}
function stemNodes(qn) {
  const said = listenPhrase(qn), at = said ? qn.stem.indexOf(`“${said}”`) : -1;
  if (at < 0 || !listenVoice()) return [qn.stem];
  return [qn.stem.slice(0, at),
    h('button', { type: 'button', class: 'small step-say listen-btn', 'aria-label': 'Cümleyi dinle', onclick: () => {
      if (typeof betaTell === 'function') betaTell();
      speechSynthesis.cancel();
      sayWith(said, listenVoice(), 0.8);
    } }, '🔊 ', h('span', {}, 'Dinle'), typeof betaTag === 'function' ? betaTag() : null),
    h('span', { class: 'listen-text', lang: 'en', translate: 'no', hidden: true }, ` “${said}”`),
    qn.stem.slice(at + said.length + 2)];
}
const listenReveal = (el) => el?.querySelectorAll('.listen-text').forEach((x) => { x.hidden = false; });
const questionSayOn = (p) => canSpeak() && typeof stepSpeak === 'function' && (p?.grade ?? 8) <= 2;
// Şıklar yalnızca resmin adıysa ("Picture A", "Şekil B") okunmaz: çocuğa bir şey söylemez.
const questionSayText = (qn) => [qn.stem, ...['A', 'B', 'C', 'D'].filter((k) => qn.choices?.[k] !== undefined && typeof qn.choices[k] !== 'object'
  && !/^(Picture|Resim|Şekil|Seçenek)\s+[A-D]$/i.test(String(qn.choices[k]).trim())).map((k) => `${k}: ${qn.choices[k]}.`)].filter(Boolean).join(' ');
function questionSpeak(qn, auto) {
  if (!canSpeak() || typeof stepSpeak !== 'function') return;
  if (auto && typeof stepVoice === 'function' && !stepVoice(LANG)) return;
  // Dinleme sorusunda İngilizce cümle İngilizce, gerisi ekran dilinin sesiyle okunur.
  const said = listenPhrase(qn), en = said && listenVoice(), own = said && typeof stepVoice === 'function' && stepVoice(LANG), all = questionSayText(qn), at = said ? all.indexOf(`“${said}”`) : -1;
  if (at >= 0 && en && own) {
    if (typeof betaTell === 'function') betaTell();
    speechSynthesis.cancel();
    if (all.slice(0, at).trim()) sayWith(all.slice(0, at), own, 0.9);
    sayWith(said, en, 0.8);
    sayWith(all.slice(at + said.length + 2), own, 0.9);
    return;
  }
  stepSpeak(all);
}

/* Kelime kahramanı (velinin isteği): İngilizce sekmesinde öğrendikçe güçlenen bir çocuk. Güç seviyesi kelime gücünden
   gelir: pazıları seviyeyle şişer, kıyafeti seviye seviye güzelleşir. Görünüşünü veli seçer (Aile bölümü: kız ya da
   erkek, ten, saç, göz, gözlük; vesikalık fotoğraftan da benzetilir). Her güç bir yer: evden uzaya bir yolculuk. Köyden
   sonrasına araç götürür: araba, denizaltı, hovercraft, uçak, roket. Araçlar büyük ödüldür; kelime altınıyla sırayla
   alınır, alınca altın harcanır, çocuk bir sonrakine yeniden biriktirir. Aracı olan çocuk kartları aracın penceresinden
   bakarak çözer. Altınla dünyasını süsleyen eşyalar da alır; eşyalar kahramanın çevresinde durur. */
const HERO_LEVELS = [0, 5, 15, 30, 50, 75, 105, 140, 180, 230, 290]; // bu kadar kelime gücüyle bu güç (0–10)
// Yolculuğun araçları, sırayla: [kimlik, o araçla gidilen ilk güç]. Aracı yoksa güç bir öncekinde durur; öğrendikleri
// boşa gitmez, aracı alınca gücü hemen yetiştiği yere çıkar.
const HERO_RIDES = [['araba', 4], ['denizalti', 6], ['hovercraft', 8], ['ucak', 9], ['roket', 10]];
// Araçlarıyla çıkabildiği en yüksek güç: ilk eksik aracın yerinden bir önce. Sırayı atlayan araç işe yaramaz.
function heroCap(owned) {
  for (const [id, from] of HERO_RIDES) if (!owned.has(id)) return from - 1;
  return 10;
}
const heroLevel = (power, cap = 10) => Math.min(cap, HERO_LEVELS.filter((n) => power >= n).length - 1);
// Her kelimenin ulaştığı en yüksek kararlılık (gün): cevaplardaki "önceki kararlılık" ve şimdiki.
function heroBest(progress, answers) {
  const best = new Map();
  const put = (w, s) => { if (s > (best.get(w) || 0)) best.set(w, s); };
  for (const a of answers) put(a.word, a.stability_before || 0);
  for (const p of progress) put(p.word, p.stability || (p.box >= 2 ? 7 : 0));
  return best;
}
// Kelime gücü: her kelime en yüksek kararlılığının 7'de biri kadar sayılır, en çok 1 (7 günü aşan kelimeyi biliyor
// sayarız). Öğrenmekte olduğu kelimeyi doğru bildikçe güç artar, yolculuk ilerler. Hiç azalmaz: unuttuğu kelime tekrarda
// yine gelir ama kahraman güç kaybetmez, araç geri gitmez.
const heroPower = (best) => [...best.values()].reduce((n, s) => n + Math.min(1, s / 7), 0);
// Kelime altını: ilk denemede doğru her kart 1, günün kartlarını bitirdiği her gün 5 daha; harcadıkları düşülür. Emin
// olma ölçeği altını değiştirmez: çocuk fazla altın için "tamamen eminim" demesin, tekrar zamanları bozulmasın.
// bonus: klavye derslerinden gelen altın (typing.js, typingStats).
function heroCoins(answers, purchases, goal, bonus = 0) {
  const firsts = answers.filter((a) => !a.again);
  const days = {};
  for (const a of firsts) (days[localDate(new Date(a.answered_at))] ||= new Set()).add(a.word);
  const earned = bonus + firsts.filter((a) => a.correct).length + (goal > 0 ? Object.values(days).filter((s) => s.size >= goal).length * 5 : 0);
  const spent = purchases.reduce((n, p) => n + p.price, 0);
  return { earned, spent, balance: earned - spent };
}
// Mağaza: önce yolculuk araçları (büyük ödüller, sırayla), sonra dünyasını süsleyen eşyalar, ucuzdan pahalıya.
// Emojisi olmayan araçlar küçük bir çizimle (svg). acc: "…yı al" için; pos: eşyanın sahnedeki yeri.
const SUB_SVG = '<svg viewBox="0 0 64 64" aria-hidden="true"><path d="M34 19 V10 h7" stroke="#6B6F76" stroke-width="3" fill="none" stroke-linecap="round" stroke-linejoin="round"/>'
  + '<rect x="23" y="17" width="18" height="13" rx="4" fill="#F2B632"/><rect x="8" y="26" width="50" height="24" rx="12" fill="#F6C343"/>'
  + '<path d="M9 38 L2 31 V45 Z" fill="#8A8F98"/><path d="M15 31 Q25 28 35 29" stroke="#FFF3C4" stroke-width="2" fill="none" stroke-linecap="round"/>'
  + '<circle cx="23" cy="39" r="4.6" fill="#8ED8FF" stroke="#C58B2A" stroke-width="2"/><circle cx="34" cy="39" r="4.6" fill="#8ED8FF" stroke="#C58B2A" stroke-width="2"/>'
  + '<circle cx="45" cy="39" r="4.6" fill="#8ED8FF" stroke="#C58B2A" stroke-width="2"/><circle cx="6" cy="22" r="2" fill="#9ADFFF"/><circle cx="10" cy="15" r="1.4" fill="#9ADFFF"/></svg>';
const HOVER_SVG = '<svg viewBox="0 0 64 64" aria-hidden="true"><rect x="5" y="40" width="54" height="11" rx="5.5" fill="#2B2D42"/>'
  + '<path d="M9 41 L13 29 Q15 25 21 25 H43 Q50 25 53 31 L58 41 Z" fill="#2EC4B6"/><path d="M39 28 H44 Q48 28 50 33 H39 Z" fill="#BDEBFF"/>'
  + '<rect x="23" y="29" width="12" height="5" rx="2" fill="#BDEBFF"/><rect x="12" y="25" width="4" height="5" fill="#2B2D42"/>'
  + '<circle cx="14" cy="18" r="8.5" fill="#F4F7FA" stroke="#2B2D42" stroke-width="3"/><path d="M14 11.5 V24.5 M7.5 18 H20.5" stroke="#2B2D42" stroke-width="2"/>'
  + '<path d="M3 56 q4 -3 8 0 q4 3 8 0 M43 56 q4 -3 8 0 q4 3 8 0" stroke="#7FD3FF" stroke-width="2" fill="none" stroke-linecap="round"/></svg>';
const HERO_SHOP = [
  { id: 'araba', name: 'Araba', acc: 'arabayı', emoji: '🚗', price: 120, flip: true },
  { id: 'denizalti', name: 'Denizaltı', acc: 'denizaltıyı', svg: SUB_SVG, price: 180 },
  { id: 'hovercraft', name: 'Hovercraft', acc: 'hovercraftı', svg: HOVER_SVG, price: 250 },
  { id: 'ucak', name: 'Uçak', acc: 'uçağı', emoji: '✈️', price: 300 },
  { id: 'roket', name: 'Roket', acc: 'roketi', emoji: '🚀', price: 400 },
  { id: 'top', name: 'Top', emoji: '⚽', price: 20, pos: 'left: 36%; bottom: 1%', size: 22 },
  { id: 'cicek', name: 'Çiçekler', emoji: '🌻', price: 25, pos: 'right: 4%; bottom: 17%', size: 30 },
  { id: 'agac', name: 'Ağaç', emoji: '🌳', price: 30, pos: 'right: 21%; bottom: 33%', size: 44 },
  { id: 'kedi', name: 'Kedi', emoji: '🐱', price: 40, pos: 'left: 22%; bottom: 2%', size: 30 },
  { id: 'kopek', name: 'Köpek', emoji: '🐶', price: 40, pos: 'right: 22%; bottom: 2%', size: 30 },
  { id: 'kaykay', name: 'Kaykay', emoji: '🛹', price: 60, pos: 'left: 22%; bottom: 17%', size: 26 },
  { id: 'cadir', name: 'Çadır', emoji: '⛺', price: 70, pos: 'left: 21%; bottom: 34%', size: 34 },
  { id: 'bisiklet', name: 'Bisiklet', emoji: '🚲', price: 80, pos: 'left: 1%; bottom: 2%', size: 38 },
  { id: 'gitar', name: 'Gitar', emoji: '🎸', price: 100, pos: 'right: 22%; bottom: 17%', size: 28 },
  { id: 'at', name: 'At', emoji: '🐴', price: 250, pos: 'left: 3%; bottom: 17%', size: 38 },
  { id: 'ev', name: 'Ev', emoji: '🏡', price: 600, pos: 'left: 1%; bottom: 31%', size: 58 },
  { id: 'sato', name: 'Şato', emoji: '🏰', price: 2500, pos: 'right: 1%; bottom: 31%', size: 58 },
];
const isRide = (it) => HERO_RIDES.some(([id]) => id === it.id);
const rideFrom = (id) => HERO_RIDES.find(([x]) => x === id)?.[1];
// Sıradaki büyük ödül: henüz alınmamış ilk araç (hepsi alındıysa yok).
const nextRide = (owned) => HERO_SHOP.find((it) => it.id === HERO_RIDES.find(([id]) => !owned.has(id))?.[0]) || null;
// Eşyanın simgesi: emoji ya da emojisi olmayan araçta küçük çizim. Araba sağa baksın diye çevrilir.
function itemIcon(it, size) {
  if (it.svg) {
    const el = h('span', { class: 'icon-svg', style: `width: ${size}px; height: ${size}px` });
    el.innerHTML = it.svg;
    return el;
  }
  return h('span', { class: it.flip ? 'flip' : null, style: `font-size: ${size}px; line-height: 1` }, it.emoji);
}

// Kahramanın görünüşü (profiles.hero_look): veli Aile bölümünden seçer ya da saatlik iş vesikalık fotoğraftan benzetir.
// { ten, sac, goz: renk sırası; model: saç modeli; gozluk; cil: çil; yuz, kas, gozsekli, burun, agiz, kulak: yüzün
// çizgileri }. Seçilmeyen saç kız ya da erkek oluşuna göre varsayılanı kullanır; yüzün çizgilerinde '' eski yüzdür.
// Seçenekler yalnızca sona eklenir (renkler sırasıyla saklanır): eski kahramanların görünüşü değişmez. Çocuk da veli de
// kahramanı bu hazır, hep sevimli parçalardan tasarlar (velinin isteği, 2026-12-17: fotoğraf alınmaz, her parçada ~20 seçenek).
const HERO_LOOK = {
  ten: ['#FCE1CF', '#F5CBA7', '#E9B58C', '#D39B6A', '#A8704A', '#7B4B2E', '#F8D5C0', '#F0C29A', '#C68A5E', '#5E3A24'],
  sac: ['#1F1A17', '#3B2418', '#4A2E1F', '#6B3E26', '#93623A', '#C9954F', '#E8C77A', '#A9472A',
    '#F3E2A9', '#C4622D', '#7A4A2A', '#D9A35F', '#9AA0A8', '#2C3E6B', '#F48FB1', '#5C8DEB', '#9B6BD6', '#3FB58A', '#E54B4B', '#40C4D8'],
  goz: ['#2D2A32', '#5B3A24', '#7C6A35', '#3F7D4E', '#3F6FB2', '#8A8F98', '#A0712E', '#2F9C9C', '#7D5BC2', '#1F4E8C', '#5FA35F', '#C2873A'],
  model: [['kisa', 'Kısa'], ['percem', 'Kısa perçemli'], ['yan', 'Yana taralı'], ['kivircik', 'Kıvırcık'], ['uzun', 'Uzun'], ['orgu', 'Örgülü'],
    ['atkuyrugu', 'At kuyruğu'], ['kakul', 'Kâküllü'], ['kazima', 'Çok kısa'], ['dik', 'Dikenli'], ['afro', 'Afro'], ['topuz', 'Topuz'],
    ['ikitopuz', 'İki topuz'], ['yanorgu', 'Yan örgü'], ['kesik', 'Küt'], ['dalgali', 'Dalgalı uzun'], ['yanatkuyrugu', 'Yan at kuyruğu'],
    ['yanayrik', 'Yandan ayrık'], ['kahkulluuzun', 'Kâküllü uzun'], ['mohikan', 'Mohikan']],
  gozluk: [['', 'Yok'], ['yuvarlak', 'Yuvarlak'], ['koseli', 'Köşeli'], ['kalp', 'Kalp'], ['gunes', 'Güneş gözlüğü'], ['kirmizi', 'Kırmızı'],
    ['mavi', 'Mavi'], ['ince', 'İnce altın'], ['oval', 'Oval'], ['kedi', 'Kedi gözü']],
  yuz: [['', 'Yuvarlak'], ['oval', 'Oval'], ['genis', 'Tombul'], ['sivri', 'Sivri çene'], ['kare', 'Köşeli'], ['tombul', 'Yanaklı'],
    ['dar', 'İnce'], ['uzun', 'Uzun'], ['buyuk', 'Büyük'], ['basik', 'Basık'], ['elmas', 'Elmas'], ['cene', 'Geniş çene']],
  kas: [['', 'Yok'], ['ince', 'İnce'], ['kalin', 'Kalın'], ['kavisli', 'Kavisli'], ['kisa', 'Kısa'], ['duz', 'Düz'], ['yukari', 'Yukarıda'],
    ['nokta', 'Nokta'], ['gur', 'Gür'], ['uzunkas', 'Uzun'], ['kalinkavis', 'Kalın kavisli'], ['incekavis', 'İnce kavisli'], ['yay', 'Yay'],
    ['dalga', 'Dalgalı']],
  gozsekli: [['', 'Yuvarlak'], ['iri', 'İri'], ['badem', 'Badem'], ['kucuk', 'Küçük'], ['boncuk', 'Boncuk'], ['dikey', 'Uzun'],
    ['yatay', 'Yayvan'], ['kirpik', 'Kirpikli'], ['irikirpik', 'İri kirpikli'], ['ciftparilti', 'Çift parıltı'], ['yildiz', 'Yıldızlı'],
    ['mutlu', 'Gülen'], ['kirpma', 'Göz kırpan'], ['cekik', 'Çekik'], ['kocaman', 'Kocaman'], ['altkirpik', 'Alt kirpikli'],
    ['bademkirpik', 'Badem kirpikli'], ['gulen', 'Mutlu'], ['parlak', 'Parlak'], ['pirpir', 'Uzun kirpikli']],
  burun: [['', 'Yok'], ['kucuk', 'Küçük'], ['yuvarlak', 'Yuvarlak'], ['uzun', 'Uzun'], ['nokta', 'İki nokta'], ['kalkik', 'Kalkık'],
    ['pembe', 'Pembe'], ['genis', 'Geniş'], ['tavsan', 'Tavşan'], ['kavis', 'Kavisli'], ['u', 'U'], ['ucgen', 'Üçgen'], ['buyuk', 'Büyük'],
    ['cizgi', 'Çizgi'], ['parlak', 'Parlak'], ['v', 'V'], ['yan', 'Yandan']],
  agiz: [['', 'Gülümseme'], ['genis', 'Geniş gülüş'], ['disli', 'Dişli gülüş'], ['yamuk', 'Yan gülüş'], ['kucuk', 'Küçük gülüş'],
    ['kedi', 'Kedi'], ['dil', 'Dil çıkaran'], ['tavsan', 'Tavşan dişli'], ['kocaman', 'Kocaman gülüş'], ['gamze', 'Gamzeli'],
    ['sirit', 'Sırıtan'], ['bosluk', 'Diş boşluklu'], ['tel', 'Diş telli'], ['dudak', 'Pembe dudak'], ['yarim', 'Yarım ay'],
    ['kahkaha', 'Kahkaha'], ['tek', 'Tek dişli']],
  kulak: [['', 'Normal'], ['buyuk', 'Büyük'], ['kucuk', 'Küçük'], ['sivri', 'Sivri'], ['uzun', 'Uzun'], ['kupe', 'Küpeli'],
    ['halka', 'Halka küpe'], ['kalpkupe', 'Kalp küpe'], ['yildizkupe', 'Yıldız küpe']],
  toka: [['', 'Yok'], ['fiyonk', 'Fiyonk'], ['yildiz', 'Yıldız'], ['cicek', 'Çiçek'], ['kalp', 'Kalp'], ['kelebek', 'Kelebek']],
};
// Kaydedilmiş görünüşten yalnızca hazır listelerdeki değerler alınır (görünüşü 2026-12-17'den beri çocuk da yazıyor):
// bilinmeyen anahtar ya da değer ("constructor" gibi) yok sayılır, kahraman varsayılanıyla çizilir.
function heroCleanLook(look) {
  const lk = {};
  if (!look || typeof look !== 'object') return lk;
  for (const [key, list] of Object.entries(HERO_LOOK)) {
    if (!Object.hasOwn(look, key)) continue;
    const v = look[key];
    if (typeof list[0] === 'string') { const n = typeof v === 'string' && /^\d{1,2}$/.test(v) ? +v : v; if (Number.isInteger(n) && n >= 0 && n < list.length) lk[key] = n; }
    else if (typeof v === 'string' && list.some(([k]) => k === v)) lk[key] = v;
  }
  if (look.cil === true) lk.cil = true;
  else if (look.cil === false) lk.cil = false;
  return lk;
}
const darken = (hex, k) => '#' + [1, 3, 5].map((i) => Math.round(parseInt(hex.slice(i, i + 2), 16) * k).toString(16).padStart(2, '0')).join('');
// Yeni kaşlar: [yarı genişlik, kavis, kalınlık, yükseklik]
const HERO_BROWS = {
  kisa: [3, 1.2, 2.2, 52.6], duz: [4.4, 0, 2, 52.4], yukari: [4.4, 2.5, 2, 49.6], nokta: [0, 0, 0, 51.6], gur: [5, 2, 3.4, 52.6],
  uzunkas: [6, 2, 2, 52.8], kalinkavis: [4.8, 3.4, 2.9, 52.8], incekavis: [4.8, 3.4, 1.3, 52.8], yay: [5, 4.6, 1.8, 53.2], dalga: [2.5, 0, 1.8, 52.6],
};
// Yeni göz şekilleri: [yatay, dikey yarıçap, bebek, parıltı]. Hepsi açık ve parlak; kirpikler dış köşede.
const HERO_EYES = {
  kucuk: [3.2, 4, 1.8, 1.2], boncuk: [2.7, 3, 0, 1], dikey: [3.4, 5.8, 2, 1.4], yatay: [5.2, 4, 2.2, 1.5], kirpik: [4, 5, 2.2, 1.5],
  irikirpik: [4.8, 5.8, 2.7, 1.8], ciftparilti: [4.2, 5.2, 2.3, 1.6], yildiz: [4.4, 5.4, 2.4, 0], mutlu: [4, 5, 2.2, 1.5], kirpma: [4, 5, 2.2, 1.5],
  cekik: [5.2, 4.4, 2.1, 1.4], kocaman: [5.6, 6.6, 3.2, 2.2], altkirpik: [4, 5, 2.2, 1.5], bademkirpik: [5.2, 4.6, 2.2, 1.4],
  gulen: [4.2, 5.2, 2.3, 1.6], parlak: [4.2, 5.2, 2.3, 2.3], pirpir: [4.4, 5.4, 2.4, 1.6],
};
function heroEyes(s, kind, eye, skin) {
  const ink = '#2D2A32';
  const [rx, ry, pr, gr] = HERO_EYES[kind];
  [89, 111].forEach((x, i) => {
    const out = i ? 1 : -1; // dış köşenin yönü
    // Gülen göz: kapalı, yukarı kıvrık yay; göz kırpan: sol göz yay, sağ göz açık.
    if (kind === 'mutlu' || (kind === 'kirpma' && i === 0)) {
      s.push(`<path d="M${x - 4.4} 61.5 Q${x} 55 ${x + 4.4} 61.5" stroke="${ink}" stroke-width="2.4" fill="none" stroke-linecap="round"/>`);
      return;
    }
    if (kind === 'cekik' || kind === 'bademkirpik') s.push(`<path d="M${x - out * rx} 60.6 Q${x} ${60.3 - ry * 1.9} ${x + out * rx} ${kind === 'cekik' ? 58.4 : 59.7} Q${x} ${60.3 + ry * 1.75} ${x - out * rx} 60.6 Z" fill="${eye}"/>`);
    else s.push(`<ellipse cx="${x}" cy="60" rx="${rx}" ry="${ry}" fill="${eye}"/>`);
    if (pr && eye !== HERO_LOOK.goz[0]) s.push(`<circle cx="${x}" cy="60.5" r="${pr}" fill="#1E1B22"/>`);
    if (gr) s.push(`<circle cx="${x + 1.4}" cy="${60 - ry * 0.36}" r="${gr}" fill="#fff"/>`);
    if (kind === 'ciftparilti') s.push(`<circle cx="${x - 1.6}" cy="62.4" r=".9" fill="#fff"/>`);
    if (kind === 'kocaman') s.push(`<circle cx="${x - 1.9}" cy="63" r="1.1" fill="#fff" opacity=".85"/>`);
    if (kind === 'yildiz') s.push(`<path d="M${x + 1.3} 55.6 L${x + 2} 57.3 L${x + 3.6} 58 L${x + 2} 58.7 L${x + 1.3} 60.4 L${x + 0.6} 58.7 L${x - 1} 58 L${x + 0.6} 57.3 Z" fill="#fff"/>`);
    // Mutlu göz: alt kapak yukarı kıvrılır (yanaklar güler gibi).
    if (kind === 'gulen') s.push(`<path d="M${x - rx - 1} ${60 + ry * 0.55} Q${x} ${60 + ry * 0.05} ${x + rx + 1} ${60 + ry * 0.55} L${x + rx + 1} ${60 + ry + 1} L${x - rx - 1} ${60 + ry + 1} Z" fill="${skin}"/>`);
    const lash = (d) => s.push(`<path d="${d}" stroke="${ink}" stroke-width="1.2" fill="none" stroke-linecap="round"/>`);
    if (['kirpik', 'irikirpik', 'bademkirpik', 'pirpir'].includes(kind)) {
      const k = kind === 'pirpir' ? 1.5 : 1;
      lash(`M${x + out * rx * 0.55} ${60 - ry * 0.85} l${out * 1.8 * k} ${-2.2 * k} M${x + out * rx * 0.9} ${60 - ry * 0.45} l${out * 2.4 * k} ${-1.4 * k}`);
      if (kind === 'pirpir') lash(`M${x} ${60 - ry} l${out * 0.6} -2.8`);
    }
    if (kind === 'altkirpik') lash(`M${x + out * rx * 0.6} ${60 + ry * 0.8} l${out * 1.4} 1.8 M${x + out * rx * 0.95} ${60 + ry * 0.3} l${out * 2} 1`);
  });
}
// Yeni burunlar: (çizgi rengi, dolgu rengi) => SVG
const HERO_NOSES = {
  nokta: (n) => `<circle cx="98.3" cy="66.3" r=".95" fill="${n}"/><circle cx="101.7" cy="66.3" r=".95" fill="${n}"/>`,
  kalkik: (n, f) => `<ellipse cx="100" cy="65.6" rx="2.6" ry="1.9" fill="${f}"/><circle cx="99" cy="66.4" r=".55" fill="${n}"/><circle cx="101" cy="66.4" r=".55" fill="${n}"/>`,
  pembe: () => `<ellipse cx="100" cy="66" rx="2.6" ry="2" fill="#F4A3A3"/><circle cx="99.1" cy="65.3" r=".7" fill="#fff" opacity=".7"/>`,
  genis: (n) => `<path d="M96.5 65.5 q3.5 3 7 0" stroke="${n}" stroke-width="1.6" fill="none" stroke-linecap="round"/>`,
  tavsan: () => `<path d="M100 67.4 c-1.4 -1 -2.6 -2.6 -1.2 -3.2 c.6 -.2 1 .2 1.2 .6 c.2 -.4 .6 -.8 1.2 -.6 c1.4 .6 .2 2.2 -1.2 3.2 Z" fill="#F08A9A"/>`,
  kavis: (n) => `<path d="M101.5 61.5 q-3.2 3.8 -.6 5.4" stroke="${n}" stroke-width="1.5" fill="none" stroke-linecap="round"/>`,
  u: (n) => `<path d="M98 64 q2 4 4 0" stroke="${n}" stroke-width="1.5" fill="none" stroke-linecap="round"/>`,
  ucgen: (n, f) => `<path d="M100 62.8 L97.9 66.5 L102.1 66.5 Z" fill="${f}" stroke="${f}" stroke-width="1.2" stroke-linejoin="round"/>`,
  buyuk: (n, f) => `<ellipse cx="100" cy="66" rx="3.6" ry="2.8" fill="${f}"/><circle cx="98.8" cy="65.1" r=".9" fill="#fff" opacity=".6"/>`,
  cizgi: (n) => `<path d="M100 62.6 L100 66.2" stroke="${n}" stroke-width="1.5" stroke-linecap="round"/>`,
  parlak: (n, f) => `<ellipse cx="100" cy="66" rx="2.4" ry="1.9" fill="${f}"/><circle cx="99.3" cy="65.3" r="1" fill="#fff" opacity=".85"/>`,
  v: (n) => `<path d="M98.4 65 L100 66.6 L101.6 65" stroke="${n}" stroke-width="1.4" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`,
  yan: (n) => `<path d="M101 61.5 L99 66.2 L101.6 66.4" stroke="${n}" stroke-width="1.4" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`,
};
// Yeni gülüşler (aç ya da çok aç kahramanda yine aç yüzü çizilir).
const HERO_MOUTHS = ['kucuk', 'kedi', 'dil', 'tavsan', 'kocaman', 'gamze', 'sirit', 'bosluk', 'tel', 'dudak', 'yarim', 'kahkaha', 'tek'];
function heroMouth(s, kind, cx, sm, dip, lip, dimple) {
  const smile = (w = 2.6, c = lip) => `<path d="M${cx - sm} 71 Q${cx} ${dip} ${cx + sm} 71" stroke="${c}" stroke-width="${w}" fill="none" stroke-linecap="round"/>`;
  const open = (w, deep, y = 70) => `<path d="M${cx - w} ${y} Q${cx} ${dip + deep} ${cx + w} ${y} Z" fill="${lip}"/>`;
  const tongue = (w, deep, y = 70) => `<ellipse cx="${cx}" cy="${(y + dip + deep) / 2 + 1.4}" rx="${w * 0.42}" ry="2" fill="#F08A8A"/>`;
  if (kind === 'kucuk') s.push(`<path d="M${cx - 4.5} 71.4 Q${cx} ${dip - 2.5} ${cx + 4.5} 71.4" stroke="${lip}" stroke-width="2.4" fill="none" stroke-linecap="round"/>`);
  else if (kind === 'kedi') s.push(`<path d="M${cx - 6.5} 71 q3.25 ${(dip - 71) * 0.6} 6.5 0 q3.25 ${(dip - 71) * 0.6} 6.5 0" stroke="${lip}" stroke-width="2.4" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`);
  else if (kind === 'dil') s.push(`<ellipse cx="${cx + 1.5}" cy="${(71 + dip) / 2 + 2.6}" rx="3.1" ry="3.4" fill="#F08A8A"/><path d="M${cx + 1.5} ${(71 + dip) / 2 + 1} v2.6" stroke="#D96B6B" stroke-width=".9" stroke-linecap="round"/>` + smile());
  else if (kind === 'tavsan') s.push(open(sm + 0.5, 5) + `<rect x="${cx - 2.7}" y="70.2" width="2.5" height="3.6" rx=".7" fill="#fff"/><rect x="${cx + 0.2}" y="70.2" width="2.5" height="3.6" rx=".7" fill="#fff"/>`);
  else if (kind === 'kocaman' || kind === 'kahkaha') {
    const w = sm + 3;
    s.push(open(w, 10, 69.5) + tongue(w, 10, 69.5));
    if (kind === 'kocaman') s.push(`<path d="M${cx - w + 2} 70 L${cx + w - 2} 70 Q${cx} 74.6 ${cx - w + 2} 70 Z" fill="#fff"/>`);
  } else if (kind === 'gamze') {
    s.push(smile());
    for (const d of [-1, 1]) s.push(`<path d="M${cx + d * (sm + 3)} 69.6 q${d * 0.9} 1.6 0 3.2" stroke="${dimple}" stroke-width="1.3" fill="none" stroke-linecap="round"/>`);
  } else if (kind === 'sirit' || kind === 'tel') {
    const w = sm + 1, mid = 70.4 + (dip + 3.5 - 70.4) * 0.28;
    s.push(`<path d="M${cx - w} 70.4 Q${cx} ${dip + 3.5} ${cx + w} 70.4 Z" fill="#fff" stroke="${lip}" stroke-width="1.8" stroke-linejoin="round"/>`);
    s.push(`<path d="M${cx - w + 1.5} ${mid} Q${cx} ${mid + 1.6} ${cx + w - 1.5} ${mid}" stroke="${kind === 'tel' ? '#9AA4B2' : '#D9D2CC'}" stroke-width="${kind === 'tel' ? 1.2 : 1}" fill="none"/>`);
    if (kind === 'tel') for (const k of [-0.5, 0, 0.5]) s.push(`<rect x="${cx + k * w - 0.9}" y="${mid - 0.4}" width="1.8" height="1.8" rx=".3" fill="#B8C0CC"/>`);
  } else if (kind === 'bosluk' || kind === 'tek') {
    const w = sm + 1.5;
    s.push(open(w, 6) + tongue(w, 6));
    if (kind === 'bosluk') s.push(`<path d="M${cx - w + 1.4} 70.6 L${cx - 1.3} 70.6 L${cx - 1.3} 73 Q${cx - w / 2} 73.4 ${cx - w + 1.4} 70.6 Z M${cx + w - 1.4} 70.6 L${cx + 1.3} 70.6 L${cx + 1.3} 73 Q${cx + w / 2} 73.4 ${cx + w - 1.4} 70.6 Z" fill="#fff"/>`);
    else s.push(`<rect x="${cx - 3.2}" y="70.3" width="2.8" height="3.4" rx=".7" fill="#fff"/>`);
  } else if (kind === 'dudak') s.push(smile(4.4, '#E57B90') + smile(1.2));
  else if (kind === 'yarim') s.push(`<path d="M${cx - 5.5} 70.6 Q${cx} ${dip + 3} ${cx + 5.5} 70.6 Z" fill="${lip}"/><ellipse cx="${cx}" cy="${(70.6 + dip + 3) / 2 + 1}" rx="2.4" ry="1.4" fill="#F08A8A"/>`);
}
// Yeni gözlükler: [çerçeve rengi, cam biçimi]
const HERO_GLASSES = { kalp: ['#E84D8A', 'kalp'], gunes: ['#2D2A32', 'gunes'], kirmizi: ['#E63946', 'yuvarlak'], mavi: ['#2F80ED', 'koseli'],
  ince: ['#C9A227', 'ince'], oval: ['#2D2A32', 'oval'], kedi: ['#7B4DD8', 'kedi'] };
function heroGlasses(kind) {
  const [fc, shape] = HERO_GLASSES[kind], sw = shape === 'ince' ? 1.3 : 2, glass = 'fill="rgba(255,255,255,.18)"';
  const lens = (x, out) => {
    if (shape === 'yuvarlak') return `<circle cx="${x}" cy="60" r="7.5" ${glass} stroke="${fc}" stroke-width="${sw}"/>`;
    if (shape === 'ince') return `<circle cx="${x}" cy="60" r="7.2" ${glass} stroke="${fc}" stroke-width="${sw}"/>`;
    if (shape === 'koseli') return `<rect x="${x - 8}" y="53.5" width="16" height="13" rx="3.5" ${glass} stroke="${fc}" stroke-width="${sw}"/>`;
    if (shape === 'oval') return `<ellipse cx="${x}" cy="60" rx="8.6" ry="6.6" ${glass} stroke="${fc}" stroke-width="${sw}"/>`;
    if (shape === 'kalp') return `<path d="M${x} 67 C${x - 11} 60 ${x - 8.5} 51.5 ${x - 4} 53 C${x - 2} 53.6 ${x - 0.6} 54.8 ${x} 56 C${x + 0.6} 54.8 ${x + 2} 53.6 ${x + 4} 53 C${x + 8.5} 51.5 ${x + 11} 60 ${x} 67 Z" fill="rgba(255,182,213,.35)" stroke="${fc}" stroke-width="${sw}" stroke-linejoin="round"/>`;
    if (shape === 'gunes') return `<rect x="${x - 8.4}" y="53.4" width="16.8" height="12.4" rx="5" fill="#2D2A32" opacity=".9" stroke="${fc}" stroke-width="${sw}"/><path d="M${x - 4.5} 57 l3 -1.6" stroke="#fff" stroke-width="1.4" stroke-linecap="round" opacity=".7"/>`;
    return `<ellipse cx="${x}" cy="60" rx="8" ry="6.6" ${glass} stroke="${fc}" stroke-width="${sw}"/><path d="M${x + out * 6.2} 54.6 L${x + out * 10.4} 51.4 L${x + out * 8.2} 57.2 Z" fill="${fc}"/>`;
  };
  return lens(89, -1) + lens(111, 1) + `<path d="M96.5 59 Q100 56.5 103.5 59" stroke="${fc}" stroke-width="${sw}" fill="none"/>`
    + `<path d="M81.5 59 L71 57.5 M118.5 59 L129 57.5" stroke="${fc}" stroke-width="${sw}"/>`;
}
// Kahramanın çizimi (SVG metni; içindekiler sabit, kullanıcı metni yok). Hep pazılarını gösterir; seviye 0'da kolları
// ince, 10'da kocaman. Kıyafet: 0–1 düz tişört, 2–3 renkli yıldızlı tişört, 4–5 çizgili spor kıyafet ve şapka (uzun
// saçta saç bandı), 6–7 10 numaralı forma ve bileklik, 8–9 pelerinli kahraman, 10 altın madalya ve taç.
// Velinin kuralı: kahraman her seviyede ve her görünüşte sevimli kalır (yumuşak hatlı yüz, gülümseme, pembe yanak);
// benzetme yalnızca hazır seçeneklerden seçer: renkler, saç, yüz şekli, kaş, göz şekli, burun, gülüş, kulak, gözlük, çil.
// mood (kahramanı besleme, feed.js): { key: 'mutlu' | 'iyi' | 'ac' | 'cokac', form: pazıların dolgunluğu 0–1 }. Aç kahramanın
// pazıları söner, kaşları kaygılı olur, karnı guruldar; çok açken kolları yana düşer, ağzı küçük bir "o" olur. Tokken gülüşü büyür, pazıları parlar.
// Aç hali de sevimli kalır (iri gözler, pembe yanak; gözyaşı yok). mood verilmezse çizim eskisiyle birebir aynıdır.
// mood.thin (0–1): aç kaldıkça zayıflar (gövde, kollar, bacaklar incelir; yüz aynı kalır). mood.belly (0–1): çok yiyince
// tişörtün altında yuvarlak, sevimli bir göbek. mood.pump (0–1): göbek kasa dönerken pazılar şişer, yanında parıltı.
// Üçü de yoksa ya da 0'sa çizim değişmez.
// army (asker kahraman, army.js): { num: forma numarası, corps: seçtiği kol ya da null, rank: rütbe sırası (askerse 0–12) }.
// Asker değilse göğsünde numarası durur (yıldızın ve "10"un yerinde; pelerinli seviyelerde amblem ya da madalya sola
// kayar, numara sağda). Askerse kolunun üniforması (kamuflaj, denizci yakası), pantolon ve bot, kolunun şapkası (subay
// rütbesinde siperlikli şapka), göğsün solunda bayrak ve rütbe işareti, sağında madalya (10. seviyede) ve numara künyesi;
// pelerin ve taç çıkar. Yüz, gülüş ve kaslar aynı kalır: kahraman askerken de sevimlidir. army verilmezse çizim aynıdır.
// Üniformalar bizim çizimimiz: gerçek amblem yok. cap: şapka türü; camo: kamuflaj lekeleri; sailor: denizci yakası;
// top: subay şapkasının üstü.
const HERO_UNIFORM = {
  kara: { shirt: '#5E6E3B', pants: '#55643A', boot: '#2E2A24', camo: ['#3F4D2A', '#7F8D50', '#2F3A20'], cap: 'bere', capColor: '#3F5A2B', top: '#4E5D34' },
  deniz: { shirt: '#1F2F5C', pants: '#1F2F5C', boot: '#15171C', sailor: true, cap: 'denizci', capColor: '#FFFFFF', top: '#FFFFFF' },
  hava: { shirt: '#5F80A6', pants: '#3F5A7A', boot: '#22262E', cap: 'kep', capColor: '#3F5A7A', top: '#4A6688' },
  army: { shirt: '#9E9170', pants: '#8E8264', boot: '#7A6449', camo: ['#6E6248', '#BCB28E', '#5D6B48'], cap: 'bere', capColor: '#1F1F22', top: '#3B4A35' },
  navy: { shirt: '#22365F', pants: '#22365F', boot: '#15171C', sailor: true, cap: 'denizci', capColor: '#FFFFFF', top: '#FFFFFF' },
  airforce: { shirt: '#50709A', pants: '#33496A', boot: '#22262E', cap: 'kep', capColor: '#33496A', top: '#3B5378' },
  marines: { shirt: '#6F7350', pants: '#666A49', boot: '#6B5A40', camo: ['#4D5336', '#94916A', '#3A3A2B'], cap: 'kep', capColor: '#5B6043', top: '#2B2B30' },
  spaceforce: { shirt: '#3A4358', pants: '#2C3346', boot: '#1B1E26', cap: 'kep', capColor: '#2B3245', top: '#2B3245', star: true },
};
// Rütbe işareti (x, y: ortası; k: büyüklük): 0 işaretsiz; 1–4 sarı açılı şeritler (4'te altında çizgi); 5–8 gümüş
// yıldızlar (1, 1, 2, 3; 5'te küçük); 9–11 altın yıldızlar (1–3) ve altında altın çizgi; 12 altın çelenk içinde yıldız.
function heroInsignia(r, x, y, k = 1) {
  if (!(r >= 1)) return '';
  const o = [];
  const star = (sx, sy, sz, c) => `<text x="${sx}" y="${sy + sz * 0.35}" text-anchor="middle" font-size="${sz}" fill="${c}" stroke="rgba(0,0,0,.35)" stroke-width=".4">★</text>`;
  if (r <= 4) {
    const n = Math.min(3, r), w = 5 * k, gap = 2.6 * k, top = y - ((n - 1) * gap) / 2 - (r === 4 ? 1.2 * k : 0);
    for (let i = 0; i < n; i++) o.push(`<path d="M${x - w} ${top + i * gap - 1.6 * k} L${x} ${top + i * gap + 1.4 * k} L${x + w} ${top + i * gap - 1.6 * k}" stroke="#F4C430" stroke-width="${1.6 * k}" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`);
    if (r === 4) o.push(`<rect x="${x - w}" y="${top + n * gap - 0.4 * k}" width="${2 * w}" height="${1.5 * k}" rx="${0.7 * k}" fill="#F4C430"/>`);
  } else if (r <= 11) {
    const gold = r >= 9, n = gold ? r - 8 : [1, 1, 2, 3][r - 5], sz = (r === 5 ? 5 : 6.2) * k, c = gold ? '#F4C430' : '#E4E8EE';
    for (let i = 0; i < n; i++) o.push(star(x + (i - (n - 1) / 2) * sz * 0.9, y - (gold ? 1 * k : 0), sz, c));
    if (gold) o.push(`<rect x="${x - 5 * k}" y="${y + 2.6 * k}" width="${10 * k}" height="${1.4 * k}" rx="${0.7 * k}" fill="#F4C430"/>`);
  } else {
    o.push(`<path d="M${x - 5 * k} ${y + 1 * k} Q${x - 6.5 * k} ${y - 4 * k} ${x - 2.5 * k} ${y - 6 * k} M${x + 5 * k} ${y + 1 * k} Q${x + 6.5 * k} ${y - 4 * k} ${x + 2.5 * k} ${y - 6 * k}" stroke="#F4C430" stroke-width="${1.5 * k}" fill="none" stroke-linecap="round"/>`);
    o.push(star(x, y - 1.6 * k, 6.4 * k, '#F4C430'));
  }
  return o.join('');
}
// Göğüste bayrak (x, y: sol üst köşe; w genişlik): Türkiye, ABD ya da Fransa.
function heroFlag(country, x, y, w) {
  const hh = w * 0.66;
  if (country === 'fr') {
    return `<rect x="${x}" y="${y}" width="${w}" height="${hh}" rx="1" fill="#fff" stroke="rgba(0,0,0,.2)" stroke-width=".5"/>`
      + `<rect x="${x}" y="${y}" width="${w / 3}" height="${hh}" fill="#1F3F94"/><rect x="${x + (2 * w) / 3}" y="${y}" width="${w / 3}" height="${hh}" fill="#E1000F"/>`;
  }
  if (country === 'us') {
    return `<rect x="${x}" y="${y}" width="${w}" height="${hh}" rx="1" fill="#fff" stroke="rgba(0,0,0,.2)" stroke-width=".5"/>`
      + [0, 2, 4].map((i) => `<rect x="${x}" y="${y + (i * hh) / 5}" width="${w}" height="${hh / 5}" fill="#C8372D"/>`).join('')
      + `<rect x="${x}" y="${y}" width="${w * 0.45}" height="${hh * 0.6}" fill="#2B3F87"/>`;
  }
  return `<rect x="${x}" y="${y}" width="${w}" height="${hh}" rx="1" fill="#E30A17"/><circle cx="${x + w * 0.4}" cy="${y + hh / 2}" r="${hh * 0.3}" fill="#fff"/>`
    + `<circle cx="${x + w * 0.46}" cy="${y + hh / 2}" r="${hh * 0.24}" fill="#E30A17"/><text x="${x + w * 0.72}" y="${y + hh * 0.66}" text-anchor="middle" font-size="${hh * 0.48}" fill="#fff">★</text>`;
}
function heroSvg(gender, level, look, mood, army) {
  const L = Math.min(10, Math.max(0, level | 0));
  const form = mood ? Math.min(1, Math.max(0, mood.form ?? 1)) : 1;
  const tired = mood?.key === 'cokac', hungry = tired || mood?.key === 'ac', happy = mood?.key === 'mutlu';
  const unit01 = (v) => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0);
  const thin = unit01(mood?.thin), belly = unit01(mood?.belly), pump = unit01(mood?.pump);
  const lk = heroCleanLook(look);
  const skin = HERO_LOOK.ten[lk.ten] || '#F5CBA7', shade = darken(skin, 0.88);
  const hair = HERO_LOOK.sac[lk.sac] || (gender === 'kiz' ? '#6B3E26' : '#4A2E1F');
  const style = HERO_LOOK.model.some(([k]) => k === lk.model) ? lk.model : gender === 'kiz' ? 'orgu' : gender === 'erkek' ? 'kisa' : 'kivircik';
  const tier = L >= 10 ? 5 : L >= 8 ? 4 : L >= 6 ? 3 : L >= 4 ? 2 : L >= 2 ? 1 : 0;
  const base = [
    { shirt: '#EDEBE6', shorts: '#8D99AE', shoe: '#A9AFB8' },
    { shirt: '#4C8DF6', shorts: '#2E3A59', shoe: '#FFFFFF', star: true },
    { shirt: '#F25C54', shorts: '#264653', shoe: '#2EC4B6', stripes: true, hat: true },
    { shirt: '#7B4DD8', shorts: '#2B2D42', shoe: '#FFC531', number: true, bands: true },
    { shirt: '#E63946', shorts: '#1D3557', shoe: '#1D3557', cape: '#2F80ED', emblem: true },
    { shirt: '#E63946', shorts: '#1D3557', shoe: '#F4B400', cape: '#2F80ED', medal: true, crown: true },
  ][tier];
  const num = army && Number.isFinite(army.num) ? Math.max(0, Math.floor(army.num)) : null;
  const uni = army && HERO_UNIFORM[army.corps] || null, rank = uni ? Math.min(12, Math.max(0, army.rank | 0)) : -1;
  // Askerken: üniforma; tişört süsleri, pelerin, şapka ve taç çıkar, madalya kalır.
  const o = uni ? { shirt: uni.shirt, shorts: uni.pants, shoe: uni.boot, medal: base.medal } : base;
  const cx = 100, sy = 106;
  let tw = 34 + L * 2.2, arm = (7 + L * 1.3) * (0.85 + 0.15 * form), bic = (2 + L * 1.7) * (0.25 + 0.75 * form), ex = 28 + L * 1.3, legW = 11 + L * 0.5;
  if (thin) { tw *= 1 - 0.24 * thin; arm *= 1 - 0.32 * thin; legW *= 1 - 0.34 * thin; }
  if (pump) bic = Math.max(bic, 2 + L * 1.7) + 4.5 * pump;
  // Göğsün iki sütunu (bayrak ve rütbe solda; madalya ve numara sağda) ve numaranın yazısı
  const colL = cx - tw * 0.25, colR = cx + tw * 0.25, k = Math.min(1.15, tw / 52);
  const digits = num == null ? 0 : String(num).length;
  const numText = (x, y, maxW, big) => `<text x="${x}" y="${y}" text-anchor="middle" font-size="${Math.min(big, maxW / (0.62 * digits)).toFixed(1)}" font-weight="800" font-family="Arial, sans-serif" fill="#fff" stroke="${darken(o.shirt, 0.55)}" stroke-width="2.4" paint-order="stroke">${num}</text>`;
  const s = [];
  if (o.cape) s.push(`<path d="M${cx - tw / 2 + 4} ${sy - 8} L${cx - tw / 2 - 16} 190 Q${cx} 200 ${cx + tw / 2 + 16} 190 L${cx + tw / 2 - 4} ${sy - 8} Z" fill="${o.cape}"/>`);
  s.push(`<ellipse cx="${cx}" cy="207" rx="${44 + L * 1.6}" ry="7" fill="rgba(0,0,0,.12)"/>`);
  // Bacaklar, ayakkabılar, şort
  // Askerken bacaklar pantolonlu (kamuflajlı kolda lekeli), ayakkabılar bot.
  for (const x of [cx - 4 - legW, cx + 4]) {
    s.push(`<rect x="${x}" y="150" width="${legW}" height="48" rx="${legW / 2}" fill="${uni ? uni.pants : skin}"/>`);
    if (uni?.camo) for (const [fy, fx, c] of [[160, 0.3, 0], [174, 0.68, 1], [188, 0.35, 2]]) s.push(`<ellipse cx="${x + legW * fx}" cy="${fy}" rx="${legW * 0.24}" ry="3" fill="${uni.camo[c]}"/>`);
  }
  for (const x of [cx - 4 - legW / 2 - 3, cx + 4 + legW / 2 + 3]) s.push(`<ellipse cx="${x}" cy="200" rx="${legW / 2 + 7}" ry="6.5" fill="${o.shoe}" stroke="rgba(0,0,0,.18)" stroke-width="1.2"/>`);
  s.push(`<rect x="${cx - tw / 2 + 1}" y="140" width="${tw - 2}" height="25" rx="9" fill="${o.shorts}"/>`);
  // Gövde ve tişört süsleri
  s.push(`<rect x="${cx - tw / 2}" y="${sy - 10}" width="${tw}" height="${154 - sy}" rx="15" fill="${o.shirt}"/>`);
  // Göbek: tişörtün alt yarısı öne doğru yuvarlanır (çizgisiz, tişörtle bir); altında yumuşak gölge, üstünde parlaklık,
  // tişörtün altından minik bir göbek deliği görünür.
  if (belly) {
    const bw = tw / 2 + 2 + 9 * belly, bh = 9 + 7 * belly, by = 134;
    s.push(`<ellipse cx="${cx}" cy="${by + 3}" rx="${bw * 0.86}" ry="${bh * 0.9}" fill="${skin}"/>`
      + `<path d="M${cx - 2} ${by + bh * 0.62} q2 ${1.6 + belly} 4 0" stroke="${darken(skin, 0.7)}" stroke-width="1.5" fill="none" stroke-linecap="round"/>`
      + `<path d="M${cx - bw} ${by} A${bw} ${bh} 0 0 0 ${cx + bw} ${by} L${cx + bw} ${by - bh} L${cx - bw} ${by - bh} Z" fill="${o.shirt}" transform="translate(0 ${-bh * 0.18})"/>`
      + `<path d="M${cx - bw * 0.8} ${by + bh * 0.25} q${bw * 0.8} ${bh * 0.55} ${bw * 1.6} 0" stroke="${darken(o.shirt, 0.82)}" stroke-width="1.4" fill="none" stroke-linecap="round" opacity=".55"/>`
      + `<path d="M${cx - bw * 0.6} ${by - bh * 0.55} q${bw * 0.3} ${-bh * 0.3} ${bw * 0.62} ${-bh * 0.15}" stroke="#fff" stroke-width="2" fill="none" stroke-linecap="round" opacity=".4"/>`);
  }
  if (uni?.camo) {
    for (const [fx, y, rx, ry, c] of [[-0.3, 103, 0.13, 3.6, 0], [0.27, 109, 0.15, 4, 1], [-0.06, 117, 0.12, 3.2, 2], [0.3, 127, 0.11, 3.4, 0], [-0.28, 133, 0.14, 3.6, 1], [0.05, 146, 0.16, 3.4, 2]]) {
      s.push(`<ellipse cx="${cx + fx * tw}" cy="${y}" rx="${rx * tw}" ry="${ry}" fill="${uni.camo[c]}"/>`);
    }
  }
  if (uni?.sailor) s.push(`<path d="M${cx - tw / 2 + 5} ${sy - 9} L${cx} ${sy + 11} L${cx + tw / 2 - 5} ${sy - 9}" stroke="#fff" stroke-width="2.4" fill="none" stroke-linejoin="round"/>`
    + `<path d="M${cx - 4} ${sy + 9} L${cx} ${sy + 15} L${cx + 4} ${sy + 9} Z" fill="#E63946"/>`);
  if (o.stripes) for (const y of [118, 130]) s.push(`<rect x="${cx - tw / 2 + 3}" y="${y}" width="${tw - 6}" height="5" rx="2" fill="#fff" opacity=".9"/>`);
  // Asker değilken numara: düz, yıldızlı, çizgili ve formalı tişörtte göğsün ortasında (yıldızın ve "10"un yerinde);
  // pelerinli seviyelerde amblem ya da madalya sola kayar, numara sağda.
  const sideNum = num != null && !uni && (o.emblem || o.medal);
  if (o.star && num == null) s.push(`<text x="${cx}" y="127" text-anchor="middle" font-size="16" fill="#fff">★</text>`);
  if (o.number && num == null) s.push(`<text x="${cx}" y="131" text-anchor="middle" font-size="19" font-weight="800" font-family="Arial, sans-serif" fill="#fff">10</text>`);
  if (num != null && !uni && !sideNum) s.push(numText(cx, 131, tw - 10, 19));
  if (o.emblem && !sideNum) s.push(`<circle cx="${cx}" cy="122" r="11" fill="#FFD166"/><text x="${cx}" y="127.5" text-anchor="middle" font-size="15" font-weight="900" font-family="Arial, sans-serif" fill="#E63946">E</text>`);
  if (o.emblem && sideNum) s.push(`<circle cx="${colL}" cy="122" r="8" fill="#FFD166"/><text x="${colL}" y="126" text-anchor="middle" font-size="11" font-weight="900" font-family="Arial, sans-serif" fill="#E63946">E</text>`);
  if (sideNum) s.push(numText(colR, 131, tw * 0.46, 15));
  // Askerken göğüs: solda bayrak ve rütbe işareti, sağda numara künyesi (madalya varsa üstünde).
  if (uni) {
    s.push(heroFlag(army.country, colL - 6 * k, sy - 4, 12 * k));
    s.push(heroInsignia(rank, colL, sy + 15, k));
    const tagW = Math.max(14, digits * 5.6 + 5) * k;
    s.push(`<rect x="${colR - tagW / 2}" y="${126}" width="${tagW}" height="${9 * k}" rx="2" fill="#F4F1E6" stroke="rgba(0,0,0,.25)" stroke-width=".6"/>`
      + `<text x="${colR}" y="${126 + 7 * k}" text-anchor="middle" font-size="${7.4 * k}" font-weight="800" font-family="Arial, sans-serif" fill="#22252B">${num ?? ''}</text>`);
  }
  // Kollar: hep pazı gösterir. Üst kol omuzdan dirseğe, ön kol yukarı, yumruk; pazı seviyeyle şişer. Çok açken (halsiz)
  // kollar yana düşer, pazı görünmez; tokken pazıların yanında parıltı.
  for (const d of [-1, 1]) {
    const shx = cx + d * (tw / 2 - 4), elx = cx + d * (tw / 2 + (tired ? ex * 0.5 : ex)), ely = tired ? sy + 24 : sy + 5;
    const fy = tired ? ely + 22 : ely - 30 - L * 0.7, band = tired ? fy - arm * 0.55 - 7 : fy + arm * 0.55 + 1;
    s.push(`<line x1="${shx}" y1="${sy}" x2="${elx}" y2="${ely}" stroke="${skin}" stroke-width="${arm}" stroke-linecap="round"/>`);
    s.push(`<line x1="${elx}" y1="${ely}" x2="${elx}" y2="${fy}" stroke="${skin}" stroke-width="${arm * 0.9}" stroke-linecap="round"/>`);
    if (!tired) s.push(`<ellipse cx="${(shx + elx) / 2 + d * 3}" cy="${sy - arm * 0.3}" rx="${5 + bic * 0.85}" ry="${1.5 + bic * 0.95}" fill="${skin}"/>`);
    if (L >= 3 && !tired) s.push(`<path d="M${(shx + elx) / 2 - d * (2 + bic * 0.3)} ${sy - bic * 0.5} q${d * (3 + bic * 0.3)} ${-bic * 0.45} ${d * (6 + bic * 0.6)} 0" stroke="${shade}" stroke-width="1.6" fill="none" stroke-linecap="round"/>`);
    s.push(`<line x1="${shx}" y1="${sy}" x2="${shx + d * 9}" y2="${sy + 1}" stroke="${o.shirt}" stroke-width="${arm + 6}" stroke-linecap="round"/>`);
    if (o.bands) s.push(`<line x1="${elx}" y1="${band}" x2="${elx}" y2="${band + 6}" stroke="#FFC531" stroke-width="${arm + 3}"/>`);
    s.push(`<circle cx="${elx}" cy="${fy}" r="${arm * 0.62 + 2.5}" fill="${skin}"/>`);
    if (happy || (pump && !tired)) s.push(`<text x="${elx + d * (arm * 0.62 + 11)}" y="${fy - 4}" text-anchor="middle" font-size="12">✨</text>`);
    // Karın gurultusu: gövdenin iki yanında küçük dalgalar.
    if (hungry && !tired) for (const y of [126, 133]) s.push(`<path d="M${cx + d * (tw / 2 + 5)} ${y} q${d * 2.5} -2.6 ${d * 5} 0 t${d * 5} 0" stroke="#7A8088" stroke-width="1.5" fill="none" stroke-linecap="round" opacity=".75"/>`);
  }
  // Saçın arka kısmı (başın arkasında kalan: örgüler, uzun saç, at kuyruğu, kâküllü kesim), boyun, kulaklar, baş
  const back = {
    orgu: `<circle cx="66" cy="70" r="11" fill="${hair}"/><circle cx="134" cy="70" r="11" fill="${hair}"/>`,
    uzun: `<path d="M70 46 C62 66 62 90 68 104 Q100 112 132 104 C138 90 138 66 130 46 Z" fill="${hair}"/>`,
    atkuyrugu: `<path d="M118 32 C146 30 154 64 142 96 C137 80 133 62 121 48 Z" fill="${hair}"/>`,
    kakul: `<path d="M69 46 C63 66 65 84 72 90 L128 90 C135 84 137 66 131 46 Z" fill="${hair}"/>`,
    afro: [[100, 46, 36], [70, 40, 15], [130, 40, 15], [74, 68, 14], [126, 68, 14], [86, 22, 15], [114, 22, 15]].map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${hair}"/>`).join(''),
    topuz: `<circle cx="100" cy="17" r="11" fill="${hair}"/>`,
    ikitopuz: `<circle cx="73" cy="27" r="10" fill="${hair}"/><circle cx="127" cy="27" r="10" fill="${hair}"/>`,
    yanorgu: `<path d="M69 46 C63 66 65 80 70 86 L130 86 C135 80 137 66 131 46 Z" fill="${hair}"/>`,
    kesik: `<path d="M69 46 C63 66 65 84 72 90 L128 90 C135 84 137 66 131 46 Z" fill="${hair}"/>`,
    dalgali: `<path d="M70 46 C60 62 68 76 61 90 C67 99 63 106 72 110 Q100 116 128 110 C137 106 133 99 139 90 C132 76 140 62 130 46 Z" fill="${hair}"/>`,
    yanatkuyrugu: `<path d="M125 50 C151 54 154 86 139 106 C139 89 135 72 123 61 Z" fill="${hair}"/>`,
    kahkulluuzun: `<path d="M70 46 C62 66 62 90 68 104 Q100 112 132 104 C138 90 138 66 130 46 Z" fill="${hair}"/>`,
  }[style];
  if (back) s.push(back);
  s.push(`<rect x="94" y="80" width="12" height="18" rx="5" fill="${shade}"/>`);
  // Kulaklar ve yüz şekli: yuvarlak, oval (biraz uzun), tombul (biraz geniş), sivri çene (yumuşak kalp)
  const side = { oval: 28, genis: 31.5, kare: 29.5, dar: 26.5, uzun: 27, buyuk: 32, basik: 32 }[lk.yuz] ?? 30;
  const ek = lk.kulak, bigEar = ek === 'buyuk', earX = side + (bigEar ? 1.5 : ek === 'kucuk' ? -0.5 : 0);
  for (const d of [-1, 1]) {
    // Sivri kulak: yukarı ve dışa uzanan yumuşak uç; uzun kulak: aşağı sarkan memeli.
    if (ek === 'sivri') s.push(`<path d="M${cx + d * (side - 3)} 54 Q${cx + d * (side + 13)} 43 ${cx + d * (side + 8)} 63 Q${cx + d * (side + 5)} 70 ${cx + d * (side - 2)} 67 Z" fill="${skin}"/>`
      + `<path d="M${cx + d * (side + 2)} 56 q${d * 5} -3 ${d * 4} 6" stroke="${shade}" stroke-width="1.4" fill="none" stroke-linecap="round"/>`);
    else if (ek === 'uzun') s.push(`<ellipse cx="${cx + d * earX}" cy="63" rx="6" ry="8.5" fill="${skin}"/>`);
    else s.push(`<circle cx="${cx + d * earX}" cy="61" r="${bigEar ? 8.5 : ek === 'kucuk' ? 5 : 6.5}" fill="${skin}"/>`);
    if (bigEar) s.push(`<path d="M${cx + d * (earX + 2.5)} 57 q${d * 2.6} 4 0 8.5" stroke="${shade}" stroke-width="1.6" fill="none" stroke-linecap="round"/>`);
  }
  if (lk.yuz === 'sivri') s.push(`<path d="M70 56 C70 36 84 28 100 28 C116 28 130 36 130 56 C130 73 116 89 100 89 C84 89 70 73 70 56 Z" fill="${skin}"/>`);
  else if (lk.yuz === 'oval') s.push(`<ellipse cx="100" cy="59" rx="28" ry="31.5" fill="${skin}"/>`);
  else if (lk.yuz === 'genis') s.push(`<ellipse cx="100" cy="58.5" rx="31.5" ry="29" fill="${skin}"/>`);
  else if (lk.yuz === 'kare') s.push(`<rect x="70.5" y="28.5" width="59" height="60" rx="22" fill="${skin}"/>`);
  else if (lk.yuz === 'tombul') s.push(`<circle cx="100" cy="58" r="30" fill="${skin}"/><circle cx="78.5" cy="71.5" r="10" fill="${skin}"/><circle cx="121.5" cy="71.5" r="10" fill="${skin}"/>`);
  else if (lk.yuz === 'dar') s.push(`<ellipse cx="100" cy="58.5" rx="26.5" ry="30.5" fill="${skin}"/>`);
  else if (lk.yuz === 'uzun') s.push(`<ellipse cx="100" cy="60" rx="27" ry="33" fill="${skin}"/>`);
  else if (lk.yuz === 'buyuk') s.push(`<circle cx="100" cy="58" r="32" fill="${skin}"/>`);
  else if (lk.yuz === 'basik') s.push(`<ellipse cx="100" cy="59.5" rx="32" ry="28" fill="${skin}"/>`);
  else if (lk.yuz === 'elmas') s.push(`<path d="M100 28 C115 28 125 36 130 52 C133 64 118 89 100 89 C82 89 67 64 70 52 C75 36 85 28 100 28 Z" fill="${skin}"/>`);
  else if (lk.yuz === 'cene') s.push(`<path d="M70 56 C70 36 84 28 100 28 C116 28 130 36 130 56 C130 74 124 88 100 88 C76 88 70 74 70 56 Z" fill="${skin}"/>`);
  else s.push(`<circle cx="100" cy="58" r="30" fill="${skin}"/>`);
  // Küpeler: kulak memesinde, yüzün üstünde görünsün diye yüzden sonra.
  if (['kupe', 'halka', 'kalpkupe', 'yildizkupe'].includes(ek)) for (const d of [-1, 1]) {
    const ex = cx + d * (earX + 0.5), ey = 67.5;
    if (ek === 'kupe') s.push(`<circle cx="${ex}" cy="${ey}" r="1.9" fill="#F4C430" stroke="#C99A1C" stroke-width=".6"/>`);
    else if (ek === 'halka') s.push(`<circle cx="${ex}" cy="${ey + 2.6}" r="3" fill="none" stroke="#F4C430" stroke-width="1.4"/>`);
    else if (ek === 'kalpkupe') s.push(`<path d="M${ex} ${ey + 4.6} c-3.4 -2 -3 -5.4 -1 -5.2 c.5 0 .8 .4 1 .8 c.2 -.4 .5 -.8 1 -.8 c2 -.2 2.4 3.2 -1 5.2 Z" fill="#E84D8A"/>`);
    else s.push(`<text x="${ex}" y="${ey + 4.6}" text-anchor="middle" font-size="7" fill="#F4C430" stroke="#C99A1C" stroke-width=".4">★</text>`);
  }
  // Saçın ön kısmı
  if (style === 'orgu' || style === 'uzun') {
    s.push(`<path d="M67 62 C61 27 86 17 102 19 C121 20 140 31 133 62 C128 45 117 39 103 39 C89 39 75 45 67 62 Z" fill="${hair}"/>`);
    if (style === 'orgu') for (const x of [64, 136]) s.push(`<path d="M${x - 8} 52 L${x} 57 L${x - 8} 62 Z M${x + 8} 52 L${x} 57 L${x + 8} 62 Z" fill="#FF6FA8"/><circle cx="${x}" cy="57" r="2.6" fill="#E84D8A"/>`);
  } else if (style === 'atkuyrugu') {
    s.push(`<path d="M68 58 C64 30 86 20 102 21 C120 22 138 32 132 58 C126 44 116 38 102 38 C88 38 76 44 68 58 Z" fill="${hair}"/>`);
    s.push(`<circle cx="124" cy="36" r="4" fill="#FF6FA8"/>`);
  } else if (style === 'kakul') {
    s.push(`<path d="M69 62 C63 30 84 19 100 19 C117 19 137 30 131 62 C130 52 129 47 127 46 L73 46 C71 47 70 52 69 62 Z" fill="${hair}"/>`);
  } else if (style === 'kisa') {
    s.push(`<path d="M69 57 C66 30 86 22 102 24 C120 25 135 34 131 57 C126 45 116 40 104 41 C92 41 77 46 69 57 Z" fill="${hair}"/>`);
    s.push(`<path d="M97 25 q7 -11 16 -4 q-7 1 -9 7 Z" fill="${hair}"/>`);
  } else if (style === 'percem') {
    // Kısa saç, alnı kaşlara kadar örten dört tutamlı perçem; yanlarda kulakların üstüne iner.
    s.push(`<path d="M67 64 C61 27 86 17 101 18 C120 19 140 29 133 64 C132 58 131 53 129 49 Q124 55 118 48.5 Q112 55 105 48.5 Q98 55 91 48.5 Q84 54 76 49 C71 53 69 58 67 64 Z" fill="${hair}"/>`);
  } else if (style === 'yan') {
    // Kısa saç, yana taranmış perçem: alnın bir yanı açık, öbür yanını sivri bir tutam örter.
    s.push(`<path d="M67 63 C61 29 86 18 101 19 C120 20 138 30 133 59 C131 50 125 42 116 40 C100 40 86 46 75 58 C73 60 70 61 67 63 Z" fill="${hair}"/>`);
    s.push(`<path d="M113 25 C101 29 91 37 85 47" stroke="${darken(hair, 0.78)}" stroke-width="1.6" fill="none" stroke-linecap="round" opacity=".7"/>`);
  } else if (style === 'kazima') {
    s.push(`<path d="M70 52 C68 32 86 24 100 24 C114 24 132 32 130 52 C124 42 114 38 100 38 C86 38 76 42 70 52 Z" fill="${hair}"/>`);
  } else if (style === 'dik') {
    // Dikenli saç: uçları yuvarlatılmış sivri tutamlar.
    s.push(`<path d="M69 56 C66 40 72 32 76 30 L74 20 L84 27 L88 15 L96 25 L102 13 L108 25 L116 15 L118 27 L128 20 L126 31 C131 36 133 44 131 56 C126 45 116 40 104 41 C92 41 77 46 69 56 Z" fill="${hair}" stroke="${hair}" stroke-width="2.5" stroke-linejoin="round"/>`);
  } else if (style === 'afro') {
    s.push(`<path d="M68 58 C64 36 84 28 100 30 C116 28 136 36 132 58 C126 46 114 42 100 42 C86 42 74 46 68 58 Z" fill="${hair}"/>`);
    for (const [x, y, r] of [[72, 40, 8], [82, 31, 9], [100, 27, 10], [118, 31, 9], [128, 40, 8]]) s.push(`<circle cx="${x}" cy="${y}" r="${r}" fill="${hair}"/>`);
  } else if (style === 'topuz' || style === 'ikitopuz') {
    s.push(`<path d="M68 58 C64 30 86 21 102 22 C120 23 138 32 132 58 C126 44 116 39 102 39 C88 39 75 44 68 58 Z" fill="${hair}"/>`);
    if (style === 'topuz') s.push(`<ellipse cx="100" cy="24" rx="6.5" ry="2.4" fill="#FF6FA8"/>`);
    else for (const x of [80, 120]) s.push(`<circle cx="${x}" cy="31" r="2.6" fill="#FF6FA8"/>`);
  } else if (style === 'yanorgu' || style === 'dalgali') {
    s.push(`<path d="M67 62 C61 27 86 17 102 19 C121 20 140 31 133 62 C128 45 117 39 103 39 C89 39 75 45 67 62 Z" fill="${hair}"/>`);
    if (style === 'yanorgu') {
      // Tek örgü sağ omzun önüne iner; ucunda pembe toka.
      for (const [x, y, r] of [[127, 74, 5.2], [129, 82, 5], [130.5, 90, 4.8], [131.5, 98, 4.4]]) s.push(`<circle cx="${x}" cy="${y}" r="${r}" fill="${hair}" stroke="${darken(hair, 0.8)}" stroke-width=".8"/>`);
      s.push(`<circle cx="132" cy="103.5" r="2.6" fill="#FF6FA8"/><path d="M129.5 105 q2.5 5 5 0" fill="${hair}"/>`);
    }
  } else if (style === 'kesik') {
    s.push(`<path d="M69 62 C63 30 84 19 100 19 C117 19 137 30 131 62 C128 48 120 40 106 39 C96 40 86 42 78 48 C74 52 71 57 69 62 Z" fill="${hair}"/>`);
  } else if (style === 'yanatkuyrugu') {
    s.push(`<path d="M68 58 C64 30 86 20 102 21 C120 22 138 32 132 58 C126 44 116 38 102 38 C88 38 76 44 68 58 Z" fill="${hair}"/>`);
    s.push(`<circle cx="129" cy="52" r="3.6" fill="#FF6FA8"/>`);
  } else if (style === 'yanayrik') {
    s.push(`<path d="M68 58 C64 30 86 20 104 22 C122 24 136 34 131 58 C126 45 116 40 104 41 C92 41 77 46 68 58 Z" fill="${hair}"/>`);
    s.push(`<path d="M112 24 Q108 32 108 40" stroke="${darken(hair, 0.72)}" stroke-width="1.6" fill="none" stroke-linecap="round"/>`);
  } else if (style === 'kahkulluuzun') {
    s.push(`<path d="M69 62 C63 30 84 19 100 19 C117 19 137 30 131 62 C130 52 129 47 127 46 L73 46 C71 47 70 52 69 62 Z" fill="${hair}"/>`);
  } else if (style === 'mohikan') {
    s.push(`<path d="M70 54 C68 36 84 26 100 26 C116 26 132 36 130 54 C124 44 114 40 100 40 C86 40 76 44 70 54 Z" fill="${hair}" opacity=".45"/>`);
    s.push(`<path d="M91 40 C87 24 93 12 100 9 C107 12 113 24 109 40 Z" fill="${hair}"/>`);
  } else {
    for (const [x, y, r] of [[73, 47, 9], [80, 36, 10], [92, 29, 11], [106, 28, 11], [119, 34, 10], [127, 46, 9]]) s.push(`<circle cx="${x}" cy="${y}" r="${r}" fill="${hair}"/>`);
  }
  const TX = 123, TY = 45;
  if (lk.toka === 'fiyonk') s.push(`<path d="M${TX} ${TY} l-7 -4.5 v9 Z M${TX} ${TY} l7 -4.5 v9 Z" fill="#FF6FA8"/><circle cx="${TX}" cy="${TY}" r="2.2" fill="#E84D8A"/>`);
  else if (lk.toka === 'yildiz') s.push(`<text x="${TX}" y="${TY + 4.5}" text-anchor="middle" font-size="13" fill="#FFC531" stroke="#E0A100" stroke-width=".6">★</text>`);
  else if (lk.toka === 'cicek') {
    for (let i = 0; i < 5; i++) { const a = (i * 2 * Math.PI) / 5; s.push(`<circle cx="${(TX + 3.3 * Math.sin(a)).toFixed(2)}" cy="${(TY - 3.3 * Math.cos(a)).toFixed(2)}" r="2.7" fill="#FF9EC4"/>`); }
    s.push(`<circle cx="${TX}" cy="${TY}" r="2" fill="#FFC531"/>`);
  } else if (lk.toka === 'kalp') s.push(`<path d="M${TX} ${TY + 4.5} c-6 -3.6 -5 -9.4 -1.6 -9 c.8 .1 1.4 .7 1.6 1.4 c.2 -.7 .8 -1.3 1.6 -1.4 c3.4 -.4 4.4 5.4 -1.6 9 Z" fill="#E84D8A"/>`);
  else if (lk.toka === 'kelebek') s.push(`<ellipse cx="${TX - 3.6}" cy="${TY - 1.8}" rx="3.6" ry="2.6" transform="rotate(-25 ${TX - 3.6} ${TY - 1.8})" fill="#7FB8FF"/><ellipse cx="${TX + 3.6}" cy="${TY - 1.8}" rx="3.6" ry="2.6" transform="rotate(25 ${TX + 3.6} ${TY - 1.8})" fill="#7FB8FF"/>`
    + `<ellipse cx="${TX - 2.6}" cy="${TY + 2.2}" rx="2.4" ry="1.8" fill="#B79CFF"/><ellipse cx="${TX + 2.6}" cy="${TY + 2.2}" rx="2.4" ry="1.8" fill="#B79CFF"/><rect x="${TX - 0.7}" y="${TY - 3.5}" width="1.4" height="7.5" rx=".7" fill="#3B3355"/>`);
  // Yüz: kaşlar, gözler (renkli gözde bebek; iri ya da badem), parıltı, yanaklar, çiller, burun, gülüş (güçlendikçe
  // genişler), gözlük
  if (hungry) {
    // Kaygılı kaşlar: iç uçları yukarıda ("yardım eder misin?").
    const bw = lk.kas === 'kalin' ? 2.7 : lk.kas === 'ince' ? 1.5 : 2;
    for (const d of [-1, 1]) s.push(`<path d="M${cx + d * 15.6} 53.6 L${cx + d * 6.4} 50.6" stroke="${darken(hair, 0.8)}" stroke-width="${bw}" fill="none" stroke-linecap="round"/>`);
  } else if (['ince', 'kalin', 'kavisli'].includes(lk.kas)) {
    const bw = lk.kas === 'kalin' ? 2.7 : lk.kas === 'ince' ? 1.5 : 2, lift = lk.kas === 'kavisli' ? 3.2 : 1.5;
    for (const x of [89, 111]) s.push(`<path d="M${x - 4.6} 52.8 Q${x} ${52.8 - lift} ${x + 4.6} 52.8" stroke="${darken(hair, 0.8)}" stroke-width="${bw}" fill="none" stroke-linecap="round"/>`);
  } else if (HERO_BROWS[lk.kas]) {
    const [w, lift, bw, y0] = HERO_BROWS[lk.kas], bc = darken(hair, 0.8);
    for (const x of [89, 111]) {
      if (lk.kas === 'nokta') s.push(`<ellipse cx="${x}" cy="${y0}" rx="2.4" ry="1.7" fill="${bc}"/>`);
      else if (lk.kas === 'dalga') s.push(`<path d="M${x - w} ${y0} q${w / 2} -2.2 ${w} 0 t${w} 0" stroke="${bc}" stroke-width="${bw}" fill="none" stroke-linecap="round"/>`);
      else s.push(`<path d="M${x - w} ${y0} Q${x} ${y0 - lift} ${x + w} ${y0}" stroke="${bc}" stroke-width="${bw}" fill="none" stroke-linecap="round"/>`);
    }
  }
  const eye = HERO_LOOK.goz[lk.goz] || HERO_LOOK.goz[0];
  const es = { iri: [4.8, 5.8, 2.7, 1.8], badem: [5.2, 4.6, 2.2, 1.4] }[lk.gozsekli] || [4, 5, 2.2, 1.5];
  // Yeni göz şekilleri (HERO_EYES); gülen ve göz kırpan gözler aç kahramanda açık, yuvarlak kalır.
  const eyeNew = HERO_EYES[lk.gozsekli] && !(hungry && ['mutlu', 'kirpma', 'gulen'].includes(lk.gozsekli)) ? lk.gozsekli : null;
  if (eyeNew) heroEyes(s, eyeNew, eye, skin);
  else for (const x of [89, 111]) {
    // Badem göz: köşeleri hafif sivri, yine açık ve parlak.
    if (lk.gozsekli === 'badem') s.push(`<path d="M${x - es[0]} 60.3 Q${x - 1} ${60.3 - es[1] * 1.9} ${x + es[0]} 59.7 Q${x + 1} ${60.3 + es[1] * 1.75} ${x - es[0]} 60.3 Z" fill="${eye}"/>`);
    else s.push(`<ellipse cx="${x}" cy="60" rx="${es[0]}" ry="${es[1]}" fill="${eye}"/>`);
    if (eye !== HERO_LOOK.goz[0]) s.push(`<circle cx="${x}" cy="60.5" r="${es[2]}" fill="#1E1B22"/>`);
    s.push(`<circle cx="${x + 1.4}" cy="${60 - es[1] * 0.36}" r="${es[3]}" fill="#fff"/>`);
    if (lk.gozsekli === 'iri') s.push(`<circle cx="${x - 1.7}" cy="62.6" r=".8" fill="#fff" opacity=".85"/>`);
  }
  for (const x of [82, 118]) s.push(`<circle cx="${x}" cy="69" r="5" fill="#F79E9E" opacity=".55"/>`);
  if (lk.cil) for (const [x, y] of [[79, 65], [83, 67.5], [78, 69.5], [121, 65], [117, 67.5], [122, 69.5]]) s.push(`<circle cx="${x}" cy="${y}" r="1.1" fill="${darken(skin, 0.62)}" opacity=".8"/>`);
  const nose = darken(skin, 0.78);
  if (lk.burun === 'kucuk') s.push(`<path d="M98.2 66 q1.8 1.7 3.6 0" stroke="${nose}" stroke-width="1.6" fill="none" stroke-linecap="round"/>`);
  else if (lk.burun === 'yuvarlak') s.push(`<ellipse cx="100" cy="66" rx="2.7" ry="2.1" fill="${darken(skin, 0.9)}"/><circle cx="99.1" cy="65.3" r=".7" fill="#fff" opacity=".6"/>`);
  else if (lk.burun === 'uzun') s.push(`<path d="M100.8 60.8 q-.6 4.4 -2.4 5.6 q1.6 1.2 3.6 .2" stroke="${nose}" stroke-width="1.5" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`);
  else if (HERO_NOSES[lk.burun]) s.push(HERO_NOSES[lk.burun](nose, darken(skin, 0.9)));
  const sm = 7 + L * 0.35 + (happy ? 1.5 : 0), dip = 77 + L * 0.3 + (happy ? 1 : 0), lip = '#9A4A3C';
  // Aç: düşünceli, dalgalı ağız; çok aç: küçük, yuvarlak "o". Tokken gülüş biraz büyür.
  if (tired) s.push(`<ellipse cx="${cx}" cy="73.6" rx="3" ry="3.6" fill="${lip}"/>`);
  else if (hungry) s.push(`<path d="M${cx - 6} 73.2 q3 -2.4 6 0 t6 0" stroke="${lip}" stroke-width="2.4" fill="none" stroke-linecap="round"/>`);
  else if (lk.agiz === 'disli') {
    // Ağzı açık gülüş: üstte dişler, altta dil.
    const w = sm + 1.5;
    s.push(`<path d="M${cx - w} 70 Q${cx} ${dip + 6} ${cx + w} 70 Z" fill="${lip}"/>`);
    s.push(`<path d="M${cx - w + 1.4} 70.6 L${cx + w - 1.4} 70.6 Q${cx} 75 ${cx - w + 1.4} 70.6 Z" fill="#fff"/>`);
    s.push(`<ellipse cx="${cx}" cy="${(dip + 6 + 70) / 2 + 1.3}" rx="${w * 0.42}" ry="2" fill="#F08A8A"/>`);
  } else if (lk.agiz === 'genis') {
    s.push(`<path d="M${cx - sm - 3} 70 Q${cx} ${dip + 2} ${cx + sm + 3} 70" stroke="${lip}" stroke-width="2.8" fill="none" stroke-linecap="round"/>`);
  } else if (lk.agiz === 'yamuk') {
    s.push(`<path d="M${cx - sm} 71.8 Q${cx + 1} ${dip - 0.5} ${cx + sm} 69.2" stroke="${lip}" stroke-width="2.6" fill="none" stroke-linecap="round"/>`);
  } else if (HERO_MOUTHS.includes(lk.agiz)) {
    heroMouth(s, lk.agiz, cx, sm, dip, lip, darken(skin, 0.8));
  } else s.push(`<path d="M${cx - sm} 71 Q${cx} ${dip} ${cx + sm} 71" stroke="${lip}" stroke-width="2.6" fill="none" stroke-linecap="round"/>`);
  if (lk.gozluk === 'yuvarlak' || lk.gozluk === 'koseli') {
    const lens = (x) => (lk.gozluk === 'yuvarlak' ? `<circle cx="${x}" cy="60" r="7.5"` : `<rect x="${x - 8}" y="53.5" width="16" height="13" rx="3.5"`)
      + ' fill="rgba(255,255,255,.18)" stroke="#2D2A32" stroke-width="2"/>';
    s.push(lens(89) + lens(111) + '<path d="M96.5 59 Q100 56.5 103.5 59" stroke="#2D2A32" stroke-width="2" fill="none"/>'
      + '<path d="M81.5 59 L71 57.5 M118.5 59 L129 57.5" stroke="#2D2A32" stroke-width="2"/>');
  } else if (HERO_GLASSES[lk.gozluk]) s.push(heroGlasses(lk.gozluk));
  // Şapka ya da saç bandı, madalya, taç
  const longHair = ['orgu', 'uzun', 'atkuyrugu', 'kakul', 'afro', 'topuz', 'ikitopuz', 'yanorgu', 'kesik', 'dalgali', 'yanatkuyrugu', 'kahkulluuzun'].includes(style);
  if (o.hat && longHair) s.push(`<path d="M72 44 Q100 26 128 44" stroke="#2EC4B6" stroke-width="6" fill="none" stroke-linecap="round"/>`);
  else if (o.hat) s.push(`<path d="M70 46 C70 22 130 22 130 46 Z" fill="#2EC4B6"/><path d="M98 43 L142 46 Q140 51 98 49 Z" fill="#23A393"/>`);
  // Madalya: ortada; numara göğüsteyken solda, askerken sağda künyenin üstünde, küçük.
  if (o.medal && !uni && !sideNum) s.push(`<path d="M92 96 L100 114 L108 96" stroke="#2F80ED" stroke-width="4" fill="none"/><circle cx="100" cy="121" r="9" fill="#F4C430" stroke="#D4A017" stroke-width="1.5"/><text x="100" y="125.5" text-anchor="middle" font-size="11" font-weight="900" font-family="Arial, sans-serif" fill="#B8860B">1</text>`);
  else if (o.medal) {
    const [mx, top, my, mr] = uni ? [colR, 98, 113, 5.5] : [colL, 97, 116, 7];
    s.push(`<path d="M${mx - mr * 0.9} ${top} L${mx} ${my - mr * 0.8} L${mx + mr * 0.9} ${top}" stroke="#2F80ED" stroke-width="${mr * 0.45}" fill="none"/><circle cx="${mx}" cy="${my}" r="${mr}" fill="#F4C430" stroke="#D4A017" stroke-width="1.5"/>`
      + `<text x="${mx}" y="${my + mr * 0.5}" text-anchor="middle" font-size="${mr * 1.22}" font-weight="900" font-family="Arial, sans-serif" fill="#B8860B">1</text>`);
  }
  if (o.crown) s.push(`<path d="M80 31 L84 14 L93 25 L100 10 L107 25 L116 14 L120 31 Z" fill="#F4C430" stroke="#D4A017" stroke-width="1.5"/><circle cx="100" cy="22" r="2.4" fill="#E63946"/>`);
  // Askerin şapkası: er ve çavuşlar kolunun şapkasını (bere, denizci şapkası, kep), subaylar (rütbe 5 ve üstü)
  // siperlikli şapka giyer; albay ve generalde siperlikte altın kordon. Şapkada küçük bir altın rozet.
  if (uni) {
    const cc = uni.capColor, dk = darken(cc === '#FFFFFF' ? '#D8DEE8' : cc, 0.8);
    if (rank >= 5) {
      s.push(`<path d="M64 36 Q100 12 136 36 L129 45 L71 45 Z" fill="${uni.top}" stroke="rgba(0,0,0,.18)" stroke-width="1"/>`
        + `<rect x="71" y="39.5" width="58" height="6.5" rx="2.5" fill="${uni.top === '#FFFFFF' ? '#1E2433' : darken(uni.top, 0.72)}"/>`
        + `<path d="M75 45.5 Q100 54 125 45.5 L125 47.5 Q100 57.5 75 47.5 Z" fill="#1E1E24"/>`
        + `<circle cx="100" cy="35" r="4.2" fill="#F4C430" stroke="#C99A1C" stroke-width="1"/>`);
      if (rank >= 11) s.push(`<path d="M76 46 Q100 53 124 46" stroke="#F4C430" stroke-width="1.6" fill="none"/>`);
    } else if (uni.cap === 'bere') {
      s.push(`<path d="M68 45 C62 27 90 17 117 21 C136 24 141 36 133 45 Z" fill="${cc}"/><path d="M69 44.5 Q100 38.5 132 44.5" stroke="${dk}" stroke-width="3" fill="none" stroke-linecap="round"/>`
        + `<circle cx="81" cy="38" r="3.4" fill="#F4C430" stroke="#C99A1C" stroke-width=".8"/>`);
    } else if (uni.cap === 'denizci') {
      s.push(`<path d="M69 39 C68 9 132 9 131 39 Z" fill="#fff" stroke="#C9D2DE" stroke-width="1"/><ellipse cx="100" cy="39.5" rx="34" ry="5.4" fill="#fff" stroke="#C9D2DE" stroke-width="1"/>`
        + `<path d="M71 35.5 Q100 31 129 35.5" stroke="#1F2F5C" stroke-width="2.2" fill="none"/>`);
    } else {
      s.push(`<path d="M71 45 L73 25 Q100 19 127 25 L129 45 Z" fill="${cc}"/><path d="M74 44 Q100 52.5 126 44 L126 46.5 Q100 56 74 46.5 Z" fill="${dk}"/>`
        + (uni.star ? `<text x="100" y="38.5" text-anchor="middle" font-size="9" fill="#D9DEE7">★</text>` : `<circle cx="100" cy="35" r="3.2" fill="#F4C430" stroke="#C99A1C" stroke-width=".8"/>`));
    }
  }
  // Madalya kurdeleleri (asker kahraman, army.ribbons: kazandığı madalyaların kurdeleleri): asker değilken göğsün üst
  // ortasında, satırda üç; askerken sağda künyenin üstünde, satırda beş. En son çizilir (kol ve saç üstüne binmez).
  const ribbons = Array.isArray(army?.ribbons) ? army.ribbons.slice(0, 10) : [];
  if (ribbons.length) {
    const per = uni ? 5 : 3, rw = uni ? Math.min(4, (tw * 0.44) / 5) : Math.min(5, 3.2 + L * 0.18), rh = uni ? 2.8 : 3.4, rows = Math.ceil(ribbons.length / per);
    const x0 = (uni ? colR : cx) - (Math.min(per, ribbons.length) * (rw + 0.5) - 0.5) / 2, y0 = uni ? 125.4 - rows * (rh + 0.5) : 100;
    ribbons.forEach(([c1, c2], i) => {
      const x = x0 + (i % per) * (rw + 0.5), y = y0 + Math.floor(i / per) * (rh + 0.5);
      s.push(`<rect x="${x.toFixed(2)}" y="${y.toFixed(2)}" width="${rw.toFixed(2)}" height="${rh}" fill="${c1}" stroke="rgba(0,0,0,.3)" stroke-width=".35"/>`
        + `<rect x="${(x + rw * 0.36).toFixed(2)}" y="${y.toFixed(2)}" width="${(rw * 0.28).toFixed(2)}" height="${rh}" fill="${c2}"/>`);
    });
  }
  const label = (num == null ? '' : uni ? `, asker, numara ${num}` : `, numara ${num}`) + (ribbons.length ? `, ${ribbons.length} madalya` : '');
  return `<svg class="hero" viewBox="0 0 200 220" role="img" aria-label="Kelime kahramanı, güç ${L}${label}">${s.join('')}</svg>`;
}

// Yolculuğun yerleri: her güç bir yer. kind: manzaranın türü (kara, deniz altı, buzul, gökyüzü, uzay); sky: gökyüzünün
// (deniz altında suyun) iki rengi; ground: penceredeki zemin; floor: kahramanın sahnesindeki zemin; far/near: pencerede
// uzaktan ve yakından akanlar; deco: duran süsler.
const HERO_PLACES = [
  { name: 'Ev', to: 'eve', kind: 'land', sky: ['#BFE6FF', '#EAF7FF'], ground: '#9BD37E', floor: '#A8DA88', far: ['🏠', '🌳', '🏡', '🌳'], near: ['🌼', '🌷', '🌱', '🌼'], deco: ['☀️', '☁️'] },
  { name: 'Park', to: 'parka', kind: 'land', sky: ['#BDE5FF', '#E9F6FF'], ground: '#8FD07A', floor: '#9DD686', far: ['🌳', '⛲', '🌳', '🎠'], near: ['🌷', '🦆', '🌼', '🌷'], deco: ['☀️', '☁️'] },
  { name: 'Çiftlik', to: 'çiftliğe', kind: 'land', sky: ['#C6EBFF', '#EEF8FF'], ground: '#B5D96B', floor: '#BFDC7C', far: ['🌾', '🐄', '🌾', '🚜'], near: ['🐔', '🌻', '🐑', '🌻'], deco: ['☀️', '☁️'] },
  { name: 'Köy', to: 'köye', kind: 'land', sky: ['#C2E7FF', '#ECF7FF'], ground: '#98CF73', floor: '#A3D483', far: ['🏡', '🌳', '🏘️', '🌳'], near: ['🐓', '🌼', '🐐', '🌼'], deco: ['☀️', '☁️'] },
  { name: 'Orman', to: 'ormana', kind: 'land', sky: ['#BFE3D0', '#E6F5EC'], ground: '#5FAF5F', floor: '#6DB86A', far: ['🌲', '🌲', '🌳', '🌲'], near: ['🍄', '🦊', '🌿', '🐿️'], deco: ['☀️', '🐦'] },
  { name: 'Büyük şehir', to: 'büyük şehre', kind: 'land', sky: ['#CFDDF0', '#EEF3FA'], ground: '#B8BEC8', floor: '#C3C8D0', far: ['🏢', '🏙️', '🏬', '🏢'], near: ['🚦', '🌳', '🚌', '🌳'], deco: ['☀️', '☁️'] },
  { name: 'Mercan bahçesi', to: 'mercan bahçesine', kind: 'sea', sky: ['#62CBF2', '#1F70B6'], ground: '#E9D7A5', floor: '#E6D29C', far: ['🐠', '🐟', '🐡', '🐟'], near: ['🐙', '🌿', '🦀', '🐚'], deco: [] },
  { name: 'Batık gemi', to: 'batık gemiye', kind: 'sea', sky: ['#3FA4D8', '#164C8A'], ground: '#D9C48E', floor: '#D4BE86', far: ['🐳', '🐟', '🦈', '🐠'], near: ['⚓', '💰', '🐢', '🌿'], deco: [] },
  { name: 'Buzullar', to: 'buzullara', kind: 'ice', sky: ['#D3ECFF', '#F4FAFF'], ground: '#7CC4EC', floor: '#F2F8FF', far: ['🏔️', '🧊', '🏔️', '🐋'], near: ['🐧', '🧊', '⛄', '🐧'], deco: ['❄️', '☁️'] },
  { name: 'Bulutların üstü', to: 'bulutların üstüne', kind: 'sky', sky: ['#7EC8FF', '#D7EEFF'], ground: null, floor: '#FFFFFF', far: ['☁️', '🌈', '☁️', '🎈'], near: ['🕊️', '☁️', '🦅', '☁️'], deco: ['☀️'] },
  { name: 'Uzay', to: 'uzaya', kind: 'space', sky: ['#0B1638', '#2A1F5C'], ground: null, floor: '#C9CED6', far: ['✨', '🪐', '⭐', '🌕'], near: ['☄️', '🛰️', '🌍', '🛸'], deco: ['🌙'] },
];
// Bir aracın gittiği yerler, "seni … götürür" için: ormana ve büyük şehre.
function rideTo(it) {
  const i = HERO_RIDES.findIndex(([id]) => id === it.id);
  const end = i + 1 < HERO_RIDES.length ? HERO_RIDES[i + 1][1] : 11;
  return HERO_PLACES.slice(HERO_RIDES[i][1], end).map((p) => p.to).join(' ve ');
}
// Kahraman ve aldığı eşyalar, bulunduğu yerin göğü ve zemininde (deniz altında kum, uzayda ay toprağı). mood: besleme
// açıksa kahramanın hali (feed.js). Asker kahraman açıksa numarası ya da üniforması (army.js; son okunan numara).
function heroScene(student, level, owned, mood) {
  const pl = HERO_PLACES[Math.min(10, Math.max(0, level | 0))];
  const box = h('div', { class: 'hero-scene', style: `--s1: ${pl.sky[0]}; --s2: ${pl.sky[1]}; --g1: ${pl.floor}; --g2: ${darken(pl.floor, 0.9)}` });
  box.innerHTML = heroSvg(student?.avatar, level, student?.hero_look, mood, typeof armyFor === 'function' ? armyFor(student) : undefined);
  for (const it of HERO_SHOP.filter((x) => x.pos && owned.has(x.id))) {
    box.append(h('span', { class: 'hero-item', title: it.name, style: `${it.pos}; font-size: ${it.size}px` }, it.emoji));
  }
  return box;
}
const upFirst = (x) => x.charAt(0).toLocaleUpperCase(LOCALE) + x.slice(1);
const reduceMotion = () => !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
// Penceredeki araç ve manzara: gittiği yere götüren araç elindeyse onunla oraya gider; değilse (bir sonrakine
// biriktiriyorsa) son aracıyla bulunduğu yerde dolaşır. Hiç aracı yoksa yürüyor, pencere yok.
function heroRide(level, owned) {
  const rides = HERO_SHOP.filter(isRide);
  const dest = Math.min(10, level + 1);
  const need = [...rides].reverse().find((r) => dest >= rideFrom(r.id)) || rides[0];
  if (owned.has(need.id)) return { ride: need, place: dest };
  const have = [...rides].reverse().find((r) => owned.has(r.id) && rideFrom(r.id) <= level);
  return have ? { ride: have, place: level } : null;
}
// Aracın penceresi (velinin isteği): araba yan camı, denizaltı lombozları, hovercraft ön camı, uçak pencereleri, roket
// penceresi; camdan gittiği yerin manzarası görünür. drive() doğru cevapta manzarayı biraz akıtır; arrive() yeni yere
// varınca manzarayı (gerekirse aracı) değiştirir ve kutlar. Aynı öğe kartlar arasında taşınır, manzara kaldığı yerden
// devam eder. Aracı yoksa null.
function rideWindow(level, owned) {
  const box = h('div', { role: 'img' });
  const glass = h('div');
  let layers = [];
  const setView = (lv) => {
    const view = heroRide(lv, owned);
    if (!view) return false;
    const pl = HERO_PLACES[view.place];
    box.className = `ride-window ride-${view.ride.id}`;
    box.setAttribute('aria-label', `${view.ride.name} penceresi: ${pl.name}`);
    glass.className = `cw-glass k-${pl.kind}`;
    glass.style.cssText = `--sky1: ${pl.sky[0]}; --sky2: ${pl.sky[1]}; --ground: ${pl.ground || 'transparent'}`;
    const row = (cls, items, w, speed) => {
      const all = [...items, ...items, ...items];
      const el = h('div', { class: cls, 'aria-hidden': 'true' }, [...all, ...all].map((e) => h('span', { style: `width: ${w}px` }, e)));
      return { el, loop: all.length * w, x: 0, speed };
    };
    // Lombozda ve uçak, roket penceresinde manzara daha sık dizilir ki her delikte bir şey görünsün.
    const tight = ['denizalti', 'ucak', 'roket'].includes(view.ride.id);
    layers = [row('cw-far', pl.far, tight ? 56 : 88, 0.35), row('cw-near', pl.near, tight ? 46 : 70, 1)];
    fill(glass, pl.deco.map((e, i) => h('span', { class: `cw-deco d${i}`, 'aria-hidden': 'true' }, e)),
      layers[0].el, pl.ground ? h('div', { class: 'cw-ground' }) : null, layers[1].el, pl.kind === 'land' ? h('div', { class: 'cw-road' }) : null);
    fill(box, glass, view.ride.id === 'araba' ? [h('i', { class: 'cw-handle' }), h('i', { class: 'cw-mirror' })] : null);
    return true;
  };
  if (!setView(level)) return null;
  box.drive = () => {
    if (reduceMotion() || !box.isConnected) return;
    for (const l of layers) {
      const from = l.x, to = l.x + 150 * l.speed;
      l.x = to % l.loop;
      l.el.animate([{ transform: `translateX(${-from}px)` }, { transform: `translateX(${-to}px)` }], { duration: 1600, easing: 'ease-in-out' });
      l.el.style.transform = `translateX(${-l.x}px)`;
    }
    glass.querySelector('.cw-road')?.animate([{ backgroundPositionX: '0px' }, { backgroundPositionX: '-160px' }], { duration: 1600, easing: 'ease-in-out' });
  };
  box.arrive = (lv) => {
    setView(lv);
    const flag = h('div', { class: 'cw-arrive' }, `🎉 ${HERO_PLACES[lv].name}! Güç ${lv}`);
    box.append(flag);
    setTimeout(() => flag.remove(), 2600);
  };
  return box;
}
// Yolculuk çubuğu: bulunduğu yer, gittiği yer, aradaki yolda aracı (aracı yoksa yürüyen çocuk). Gücü yettiği hâlde
// aracı yoksa sıradaki büyük ödülü ve kaç altın kaldığını söyler. update() kelime gücü ya da altın değişince
// yeniden yerleştirir.
function tripBar(power, level, owned, balance) {
  const from = h('span'), dest = h('span'), mover = h('span', { class: 'trip-car', 'aria-hidden': 'true' });
  const fillEl = h('i'), note = h('p', { class: 'small' });
  const box = h('div', { class: 'trip stack', style: 'gap: 2px' },
    h('div', { class: 'spread small' }, from, dest), h('div', { class: 'trip-road' }, fillEl, mover), note);
  box.balance = balance;
  box.update = (pw, lv) => {
    const next = HERO_LEVELS[lv + 1];
    const need = next != null && heroLevel(pw) > lv ? HERO_SHOP.find((it) => it.id === HERO_RIDES.find(([, f]) => f === lv + 1)?.[0]) : null;
    const share = next == null || need ? 1 : Math.max(0, Math.min(1, (pw - HERO_LEVELS[lv]) / (next - HERO_LEVELS[lv])));
    const view = heroRide(lv, owned);
    fill(mover, view ? itemIcon(view.ride, 26) : h('span', { class: 'flip', style: 'font-size: 24px' }, '🚶'));
    from.textContent = `📍 ${HERO_PLACES[lv].name}`;
    dest.textContent = next == null ? '👑' : `${HERO_PLACES[lv + 1].name} 🏁`;
    fillEl.style.width = mover.style.left = `${share * 100}%`;
    note.className = need ? 'small' : 'small muted';
    note.textContent = next == null ? 'Bütün yolu gittin, uzaydasın! En güçlü kelime kahramanı sensin. 👑'
      : need ? `${upFirst(HERO_PLACES[lv + 1].to)} ${need.name.toLocaleLowerCase('tr')} götürür: `
          + (box.balance >= need.price ? `${need.acc} mağazadan alabilirsin! 🏆` : `🪙 ${need.price - box.balance} altın daha biriktir.`)
        : `${upFirst(HERO_PLACES[lv + 1].to)} ${Math.max(1, Math.ceil(next - pw))} kelime kaldı.`;
  };
  box.update(power, level);
  return box;
}
// Araç alınınca gösterişli kutlama (velinin isteği): büyük ödül ekrana süzülür, konfeti yağar; aracı alınca gücü
// yetiştiği yere çıktıysa vardığı yer, çıkmadıysa artık gidebileceği yer söylenir. "Yola çık" kelime sayfasına götürür.
function rideParty(it, before, after) {
  const overlay = h('div', { class: 'party', role: 'dialog', 'aria-modal': 'true', 'aria-label': `${it.name} artık senin` });
  const close = () => { overlay.remove(); window.removeEventListener('popstate', drop); };
  const drop = () => overlay.remove();
  window.addEventListener('popstate', drop, { once: true });
  fill(overlay,
    h('div', { class: 'party-confetti', 'aria-hidden': 'true' }, Array.from({ length: 30 }, (_, i) =>
      h('span', { style: `left: ${(i * 37) % 100}%; animation-delay: ${(i % 8) * 0.15}s; font-size: ${18 + (i % 4) * 6}px` }, ['🎉', '✨', '⭐', '🎊', '🪙'][i % 5]))),
    h('div', { class: 'party-card stack' },
      h('p', { class: 'label' }, '🏆 Büyük ödül'),
      h('div', { class: 'party-ride' }, itemIcon(it, 96)),
      h('h2', {}, `${it.name} artık senin!`),
      h('p', {}, after > before ? `${upFirst(HERO_PLACES[after].to)} vardın! 💪 Güç ${after}` : `Artık ${rideTo(it)} gidebilirsin. Kelime öğrendikçe yol alırsın.`),
      h('button', { class: 'primary block', onclick: () => { close(); go('words'); } }, 'Yola çık!')));
  document.body.append(overlay);
  overlay.querySelector('button').focus();
}

// Bugünün kartları: önce günü gelen tekrarlar (en eskisi önce), kalan yer sıradaki yeni kelimelerle dolar.
// Yeni kelimeler kolaydan zora gelir ama her çocuğa kendi sırasıyla (seed: öğrenci kimliği). Liste WORD_MIX gruplık
// bloklara ayrılır; çocuk her blokta kendine düşen gruptan başlar ve sırayla döner, grup içinde kelimeler de karışık
// gelir. Böylece bir kelime en fazla WORD_MIX - 1 grup önce ya da sonra gelir, kardeşler de aynı akşam aynı kelimeleri
// aynı sırayla çözmez (velinin isteği, 2026-11-01: aynı kartları yan yana çözüp kavga ediyorlardı). Sıra her açılışta
// aynıdır; seed yoksa liste sırası.
const WORD_MIX = 6;
function wordQueue(list, progress, answeredToday, n, seed = '') {
  const today = localDate();
  const byWord = new Map(list.map((w) => [w.en, w]));
  const due = progress.filter((p) => p.due_date <= today && !answeredToday.has(p.word) && byWord.has(p.word))
    .sort((a, b) => (a.due_date < b.due_date ? -1 : a.due_date > b.due_date ? 1 : a.box - b.box));
  const picks = due.slice(0, n).map((p) => byWord.get(p.word));
  const started = new Set(progress.map((p) => p.word));
  const fresh = list.filter((w) => !started.has(w.en) && !answeredToday.has(w.en));
  const turn = Math.floor(WORD_MIX * mixHash(seed));
  const rank = (w) => w.group - (w.group % WORD_MIX) + (((w.group - turn) % WORD_MIX) + WORD_MIX) % WORD_MIX
    + 0.5 * mixHash(`${seed}:${w.en}`);
  const order = !seed ? fresh : fresh.map((w) => [rank(w), w]).sort((a, b) => a[0] - b[0]).map(([, w]) => w);
  return [...picks, ...order.slice(0, Math.max(0, n - picks.length))];
}
// Yazıya bağlı, hep aynı çıkan 0–1 arası sayı (FNV-1a, sonra bitleri karıştırır).
function mixHash(s) {
  let x = 2166136261;
  for (let i = 0; i < s.length; i++) x = Math.imul(x ^ s.charCodeAt(i), 16777619);
  x = Math.imul(x ^ (x >>> 16), 2246822507);
  x = Math.imul(x ^ (x >>> 13), 3266489909);
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
}

async function viewWords() {
  loading();
  const goal = wordsPerDay(state.student);
  const [list, progress, answers, purchases, typed, feed] = await Promise.all([
    loadWords(),
    q(sb.from('word_progress').select('word, box, due_date, right_count, wrong_count, stability, difficulty, updated_at').eq('student_id', sid())),
    q(sb.from('word_answers').select('word, answered_at, correct, again, stability_before, elapsed_days').eq('student_id', sid())),
    q(sb.from('purchases').select('item, price').eq('student_id', sid())),
    q(sb.from('typing_results').select('lesson, stars, created_at').eq('student_id', sid())),
    loadFeed(state.student, false).catch(() => null), // kahramanı besleme açıksa tokluk ve bronz (feed.js)
    loadArmy().catch(() => null), // asker kahraman açıksa numarası (army.js; kahramanın çizimi okur)
  ]);
  const start = dayStart();
  const answered = new Set(answers.filter((r) => r.answered_at >= start && !r.again).map((r) => r.word));
  const scale = fitWordScale(answers);
  const learned = progress.filter(wordLearned).length;
  const queue = wordQueue(list, progress, answered, Math.max(0, goal - answered.size), sid());
  const extra = queue.length ? [] : wordQueue(list, progress, answered, 5, sid());
  // Listedeki bütün kelimeleri gördüyse yarın yeni kelime gelmez: bildiği kelimeler yalnızca günü gelince döner.
  const started = new Set(progress.map((p) => p.word));
  const unseen = list.filter((w) => !started.has(w.en)).length;
  const nextDue = progress.map((p) => p.due_date).filter((d) => d > localDate()).sort()[0];
  // Kelime kahramanı: güç (kelime gücü ve klavye yıldızları, araçlarının götürdüğü yere kadar), altın, yolculuk, sıradaki
  // büyük ödül.
  const owned = new Set(purchases.map((p) => p.item));
  const typing = typingStats(typed, typingPerDay(state.student));
  const best = heroBest(progress, answers);
  const power = heroPower(best) + typing.power;
  const cap = heroCap(owned);
  const level = heroLevel(power, cap);
  const coins = heroCoins(answers, purchases, goal, typing.coins);
  const hero = { level, doneToday: answered.size, goal, best, owned, cap, balance: coins.balance, extra: typing.power };
  const prize = nextRide(owned);
  const rides = HERO_SHOP.filter((it) => isRide(it) && owned.has(it.id));
  render(
    h('header', { class: 'stack', style: 'gap: 4px' },
      h('p', { class: 'label' }, 'İngilizce'), h('h1', {}, 'Kelime kartları'),
      h('p', { class: 'muted' }, 'İngilizce kelimeler, kolaydan zora. Bilemediğin kelime yakında yine gelir; bildikçe daha seyrek gelir.')),
    h('section', { class: 'card stack', style: 'gap: 10px' },
      heroScene(state.student, level, owned, feed ? feed.body : undefined),
      h('div', { class: 'spread' },
        h('b', {}, `💪 Güç ${level}`),
        h('b', { class: 'num' }, `🪙 ${coins.balance}`),
        h('button', { class: 'small', onclick: () => go('shop') }, 'Mağaza')),
      feedStrip(feed),
      tripBar(power, level, owned, coins.balance),
      rides.length ? h('div', { class: 'garage small muted' }, 'Araçların:', rides.map((it) => itemIcon(it, 24))) : null,
      prize ? h('p', { class: 'small muted garage' }, '🏆 Sıradaki büyük ödül:', itemIcon(prize, 22),
        `${prize.name}, 🪙 ${Math.max(0, Math.min(coins.balance, prize.price))}/${prize.price}`) : null),
    h('section', { class: 'card stack', style: 'gap: 10px' },
      h('div', { class: 'spread' }, h('b', { class: 'num' }, `Bugün ${answered.size}/${goal}`),
        h('span', { class: 'small muted' }, `Öğrendiğin kelime: ${learned}`)),
      h('div', { class: 'progress' }, h('i', { style: `width: ${Math.min(100, (answered.size / Math.max(1, goal)) * 100)}%` })),
      !goal ? h('p', { class: 'muted' }, 'Kelime kartları kapalı; velin Ayarlar\'dan açabilir.')
        : queue.length ? h('button', { class: 'primary block', onclick: () => runWords(queue, list, progress, scale, hero) }, answered.size ? 'Devam et' : 'Başla')
          : unseen ? h('p', {}, 'Bugünlük bu kadar, aferin! 🎉 Yarın yeni kelimeler gelecek.')
            : h('p', {}, `Listedeki ${list.length} kelimenin hepsini gördün, aferin! 🎉 Bildiğin kelimeler unutmadan önce yine gelecek`
              + (nextDue ? `, sıradaki ${fmtDate(nextDue)}.` : '.')),
      goal && extra.length ? h('button', { class: 'block', onclick: () => runWords(extra, list, progress, scale, hero) }, `${extra.length} kelime daha`) : null),
    h('p', { class: 'small muted', style: 'text-align: center' }, `${list.length} kelimenin ${progress.length} tanesini gördün.`));
}

// Kart oyunu, soru çözme oturumu gibi açılır: alt menü gizlenir, geri tuşu önce sorar (state.session).
function runWords(queue, list, progress, scale = 1, hero = { level: 0, doneToday: 0, goal: 0 }) {
  const byWord = new Map(progress.map((p) => [p.word, p]));
  const run = { track: 'words', cards: queue.map((w) => ({ w, again: false })), index: 0, right: 0, firstTries: queue.length, scale, hero, byWord,
    best: new Map(hero.best || []), level: hero.level };
  // Yolculuk: aracı varsa penceresi (kartlar onun içinden çözülür), her durumda yolculuk çubuğu.
  const owned = hero.owned || new Set();
  run.window = rideWindow(hero.level, owned);
  run.trip = tripBar(heroPower(run.best) + (hero.extra || 0), hero.level, owned, hero.balance || 0);
  run.ride = h('div', { class: 'stack', style: 'gap: 6px' }, run.window, run.trip);
  state.session = run;
  pushOverlay('session');
  showWordCard(run, list, byWord);
}

function showWordCard(run, list, byWord) {
  if (run.index >= run.cards.length) return endWords(run);
  const { w, again } = run.cards[run.index];
  const p = byWord.get(w.en);
  // Kartın türü. Yeni kelime ve oturum sonunda tekrar sorulan kelime yazılı. Bildiği kelime ikinci kez gelince yalnızca
  // dinleme: yazı görünmez, kelimeyi duyup Türkçesini seçer (velinin isteği). Daha iyi bildiği kelimelerde yazılı, ters
  // (Türkçe çıkar, İngilizcesini seçer) ve dinleme karışık. Telefon okuyamıyorsa dinleme yerine yazılı.
  const seenBefore = (p?.right_count || 0) + (p?.wrong_count || 0);
  const pickMode = () => ['yazili', 'ters', 'dinleme'][Math.floor(Math.random() * 3)];
  let mode = again || !p ? 'yazili' : seenBefore === 1 && p.box >= 2 ? 'dinleme' : p.box >= 3 ? pickMode() : 'yazili';
  if (mode === 'dinleme' && !canSpeak()) mode = 'yazili';
  const reverse = mode === 'ters', listen = mode === 'dinleme';
  const label = (x) => (reverse ? x.en : x.tr);
  // Yanlış şıklar aynı gruptan (renkler, hayvanlar…); grupta yeterli yoksa komşu gruplardan.
  const same = list.filter((x) => x.group === w.group && x.en !== w.en);
  const pool = same.length >= 3 ? same : list.filter((x) => x.en !== w.en && Math.abs(x.group - w.group) <= 1);
  const distract = [];
  for (const x of shuffle([...pool])) {
    if (distract.length === 3) break;
    if (label(x) !== label(w) && !distract.some((d) => label(d) === label(x))) distract.push(x);
  }
  const options = shuffle([w, ...distract]);
  // Doğru cevapta kart kendiliğinden geçer; çocuk o arada "Sonraki kelime"ye basarsa ikinci geçiş olmasın
  // (yoksa bir sonraki kart görünmeden atlanır).
  let done = false, advanced = false, timer = null;
  const next = () => {
    if (advanced) return;
    advanced = true;
    clearTimeout(timer);
    run.index++;
    showWordCard(run, list, byWord);
  };
  const feedback = h('div', { class: 'stack', hidden: true });
  // Sorulardaki gibi: şıkkı seçer, ne kadar emin olduğunu işaretler, sonra gönderir.
  let selected = null, confidence = null;
  const sendBtn = h('button', { class: 'primary block', disabled: true, onclick: () => submit() }, 'Cevabı gönder');
  const confBtns = CONFIDENCE_LEVELS.map(([v, text]) =>
    h('button', { class: 'conf', role: 'radio', 'aria-checked': 'false', onclick: (e) => {
      confidence = v;
      confBtns.forEach((b) => b.setAttribute('aria-checked', String(b === e.currentTarget)));
      sendBtn.disabled = false;
    } }, h('b', { class: 'num' }, `%${v}`), h('span', {}, text)));

  const confirmRow = h('div', { class: 'stack q-bar', hidden: true },
    h('p', { class: 'small muted' }, 'Bu cevaptan ne kadar eminsin?'),
    h('div', { class: 'scale', role: 'radiogroup', 'aria-label': 'Emin olma ölçeği' }, confBtns),
    sendBtn);
  const btns = options.map((o) => h('button', { class: 'word-opt', 'aria-pressed': 'false', onclick: () => {
    if (done) return;
    selected = o;
    btns.forEach((b, i) => b.setAttribute('aria-pressed', String(options[i] === o)));
    confirmRow.hidden = false;
  } }, label(o)));
  async function submit() {
    if (done || !selected || confidence == null) return;
    done = true;
    const ok = selected === w;
    const sure = confidence >= 75;
    confirmRow.hidden = true;
    btns.forEach((b) => { b.disabled = true; });
    btns[options.indexOf(w)].classList.add('right');
    if (!ok) btns[options.indexOf(selected)].classList.add('wrong');
    if (ok && !again) run.right++;
    if (ok) run.window?.drive();
    // Bilemediği ya da emin olmadan bildiği kelime oturumun sonunda bir kez daha gelir.
    const repeat = !again && (!ok || !sure);
    if (repeat) run.cards.push({ w, again: true });
    fill(feedback,
      // İlk denemede doğru her kart 1 kelime altını (emin olma ölçeğinden bağımsız).
      h('p', { class: 'verdict ' + (ok ? 'ok' : 'no') }, ok ? WORD_PRAISE[Math.floor(Math.random() * WORD_PRAISE.length)] + (again ? '' : ' +1 🪙') : 'Olmadı'),
      h('p', { class: 'word-meaning' }, w.emoji ? `${w.emoji} ` : '', h('b', { lang: 'en' }, w.en), ` = ${w.tr}`,
        canSpeak() ? h('button', { class: 'ghost small', 'aria-label': 'Dinle', onclick: () => speak(w.en) }, '🔊') : null),
      repeat ? h('p', { class: 'small muted' }, ok ? 'Emin olmadığın için birazdan bir kez daha soracağım.'
        : 'Bu kelime birazdan bir kez daha, yarın da yine gelecek.') : null,
      h('button', { class: 'primary block', onclick: next }, run.index + 1 < run.cards.length ? 'Sonraki kelime' : 'Bitir'),
      // Kelimenin anlamı ya da şıkları yanlışsa bildirir (content_feedback); bildirirken kart kendiliğinden geçmez.
      h('div', { class: 'stack word-report', style: 'gap: 6px; align-items: flex-start', onclick: () => clearTimeout(timer) },
        contentReport({ source: 'word', ref: w.en, part: mode, shown: `${w.en} = ${w.tr} || ${options.map(label).join(', ')}` },
          { label: 'Kelimede sorun var', title: 'Bu kelimede ne sorun var?' })));
    feedback.hidden = false;
    await saveWord(w, ok, confidence, mode, again, byWord, run.scale);
    heroStep(run, w.en);
    if (ok && sure) timer = setTimeout(() => { if (state.session === run) next(); }, 1200);
  }
  state.leaveOverlay = () => clearTimeout(timer);
  render(
    h('div', { class: 'qhead stack', style: 'gap: 8px' },
      h('div', { class: 'spread' },
        h('button', { class: 'ghost', onclick: () => { clearTimeout(timer); go('words'); } }, '← Ara ver'),
        h('span', { class: 'small muted num' }, `${run.index + 1}/${run.cards.length}`)),
      h('div', { class: 'progress', role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': run.cards.length, 'aria-valuenow': run.index },
        h('i', { style: `width: ${(run.index / run.cards.length) * 100}%` }))),
    run.ride || null,
    h('section', { class: 'card word-card' + (run.window ? ' riding' : '') },
      again ? h('span', { class: 'tag amber' }, 'Bir daha') : null,
      listen ? h('button', { class: 'listen-big', 'aria-label': 'Kelimeyi dinle', onclick: () => speak(w.en) }, '🔊')
        : h('p', { class: 'word-big', lang: reverse ? 'tr' : 'en' }, reverse ? w.tr : w.en),
      // Ters soruda dinlemek cevabı söyler; dinleme cevaptan sonra.
      !reverse && !listen && canSpeak() ? h('button', { class: 'ghost', 'aria-label': 'Dinle', onclick: () => speak(w.en) }, '🔊 Dinle') : null,
      h('p', { class: 'small muted' }, listen ? 'Dinle: Türkçesi hangisi? İstediğin kadar dinleyebilirsin.' : reverse ? 'İngilizcesi hangisi?' : 'Türkçesi hangisi?')),
    h('div', { class: 'word-opts' }, btns),
    confirmRow,
    feedback);
  // Dinleme kartında kelime kendiliğinden bir kez okunur (telefon izin vermezse düğmeyle).
  if (listen) setTimeout(() => { if (state.session === run && !done) speak(w.en); }, 300);
}

// Cevap kaydı ve yeni durum (nextWordState, wordDays). Cevaba, o anki kararlılık ve son tekrardan bu yana geçen gün de
// yazılır: çocuğun hafıza katsayısı bunlardan öğrenilir. Oturumun sonunda tekrar sorulan kelimenin durumu ilk cevapla
// belirlenmiştir; sadece cevap kaydedilir.
async function saveWord(w, ok, confidence, mode, again, byWord, scale = 1) {
  const p = byWord.get(w.en);
  const today = localDate();
  const prev = p?.stability ? { stability: p.stability, difficulty: p.difficulty }
    : p ? { stability: LEGACY_WORD_DAYS[Math.min(p.box, LEGACY_WORD_DAYS.length - 1)] || 1, difficulty: 5 } : null;
  const days = p?.updated_at ? Math.max(0, daysBetween(localDate(new Date(p.updated_at)), today)) : 0;
  try {
    await q(sb.from('word_answers').insert({ student_id: sid(), word: w.en, correct: ok, confidence, reverse: mode === 'ters', mode, again,
      stability_before: !again && prev ? prev.stability : null, elapsed_days: !again && prev ? days : null }));
    if (again) return;
    const st = nextWordState(prev, wordGrade(ok, confidence), days);
    const row = { student_id: sid(), word: w.en, box: nextWordBox(p?.box || 0, ok, confidence),
      stability: st.stability, difficulty: st.difficulty, due_date: addDays(today, wordDays(st.stability, scale)),
      right_count: (p?.right_count || 0) + (ok ? 1 : 0), wrong_count: (p?.wrong_count || 0) + (ok ? 0 : 1),
      updated_at: new Date().toISOString() };
    await q(sb.from('word_progress').upsert(row));
    byWord.set(w.en, row);
  } catch (e) {
    toast('Kaydedilemedi; internetini kontrol et.');
  }
}

// Kartın kaydından sonra kelime gücü güncellenir (hiç azalmaz); yolculuk çubuğu ilerler, yeni yere varınca pencerede
// (aracı yoksa kısa bir notla) kutlanır.
function heroStep(run, word) {
  const st = run.byWord.get(word)?.stability || 0;
  if (st > (run.best.get(word) || 0)) run.best.set(word, st);
  if (!run.trip) return;
  const power = heroPower(run.best) + (run.hero.extra || 0), level = heroLevel(power, run.hero.cap ?? 10);
  if (level > run.level) {
    run.level = level;
    if (run.window) run.window.arrive(level);
    else toast(`🎉 ${upFirst(HERO_PLACES[level].to)} vardın! Güç ${level}`);
  }
  run.trip.balance = (run.hero.balance || 0) + run.right;
  run.trip.update(power, run.level);
}

function endWords(run) {
  const missed = [...new Set(run.cards.filter((c) => c.again).map((c) => c.w.en))];
  state.session = null; // sonuç ekranında geri tuşu sormadan Kelime sayfasına döner
  // Kazandığı altın: ilk denemede doğru kartlar, günün kartları bu oturumda bittiyse 5 daha.
  const { hero } = run;
  const bonus = hero.goal > 0 && hero.doneToday < hero.goal && hero.doneToday + run.firstTries >= hero.goal ? 5 : 0;
  const level = heroLevel(heroPower(run.best) + (hero.extra || 0), hero.cap ?? 10);
  const up = level > hero.level;
  render(
    h('section', { class: 'card stack', style: 'margin-top: 4vh; text-align: center' },
      h('h2', {}, run.right === run.firstTries ? 'Hepsini bildin! 🎉' : `${run.firstTries} kelimeden ${run.right} tanesini bildin`),
      h('p', { class: 'big num' }, `+${run.right + bonus} 🪙`),
      bonus ? h('p', { class: 'small muted' }, 'Günün kartlarını bitirdin: 5 altın da ödül.') : null,
      missed.length ? h('p', { class: 'muted' }, `Yakında yine gelecekler: ${missed.join(', ')}`) : null,
      h('button', { class: 'primary block', onclick: () => go('words') }, 'Tamam')),
    feedHomeCard(),
    // Güç seviyesi arttıysa kutlama: yeni bir yere vardı, pazılar büyüdü, belki yeni kıyafet.
    up ? h('section', { class: 'card stack party-inline', style: 'text-align: center; gap: 8px' },
      h('div', { class: 'party-confetti', 'aria-hidden': 'true' }, Array.from({ length: 16 }, (_, i) =>
        h('span', { style: `left: ${(i * 41) % 100}%; animation-delay: ${(i % 6) * 0.15}s` }, ['🎉', '✨', '⭐', '🎊'][i % 4]))),
      h('h2', {}, `🎉 ${upFirst(HERO_PLACES[level].to)} vardın! Güç ${level}`),
      h('p', { class: 'small muted' }, 'Pazıların büyüdü.'),
      heroScene(state.student, level, hero.owned || new Set())) : null,
    !up && Math.random() < 0.5 ? jokeCard('Mola') : null);
}

/* Mağaza: kelime altınıyla önce yolculuk araçları (büyük ödüller, sırayla), sonra dünyasını süsleyen eşyalar; her biri
   bir kez. En üstte sıradaki büyük ödül ve biriken altın. Araç alınınca gösterişli kutlama. */
async function viewShop() {
  loading();
  const [answers, purchases, progress, typed] = await Promise.all([
    q(sb.from('word_answers').select('word, correct, again, answered_at, stability_before').eq('student_id', sid())),
    q(sb.from('purchases').select('item, price').eq('student_id', sid())),
    q(sb.from('word_progress').select('word, box, stability').eq('student_id', sid())),
    q(sb.from('typing_results').select('lesson, stars, created_at').eq('student_id', sid())),
  ]);
  const typing = typingStats(typed, typingPerDay(state.student));
  const coins = heroCoins(answers, purchases, wordsPerDay(state.student), typing.coins);
  const owned = new Set(purchases.map((p) => p.item));
  const power = heroPower(heroBest(progress, answers)) + typing.power;
  const buy = async (it) => {
    const label = (it.emoji ? it.emoji + ' ' : '') + it.name; // tek parça: çeviri kalıbı simgeyle adı ayıramaz
    if (!confirm(`${label}: ${it.price} altın. Alalım mı?`)) return;
    const before = heroLevel(power, heroCap(owned));
    try { await q(sb.from('purchases').insert({ student_id: sid(), item: it.id, price: it.price })); } catch (e) { return toast('Alınamadı, tekrar dene.'); }
    if (isRide(it)) {
      owned.add(it.id);
      viewShop();
      return rideParty(it, before, heroLevel(power, heroCap(owned)));
    }
    toast(`${it.emoji} ${it.name} artık senin!`);
    viewShop();
  };
  const prize = nextRide(owned);
  const card = (it, extra, blocked) => {
    const short = it.price - coins.balance;
    return h('div', { class: 'card' },
      h('span', { class: 'emoji' }, itemIcon(it, 44)), h('b', {}, it.name), h('span', { class: 'small muted num' }, `🪙 ${it.price}`), extra || null,
      owned.has(it.id) ? h('span', { class: 'tag green' }, 'Senin ✓')
        : blocked ? h('span', { class: 'small muted' }, blocked)
          : short > 0 ? h('span', { class: 'small muted' }, `${short} altın daha`)
            : h('button', { class: 'primary block', onclick: () => buy(it) }, 'Al'));
  };
  const rides = HERO_SHOP.filter(isRide);
  render(
    h('header', { class: 'stack', style: 'gap: 4px' },
      h('p', { class: 'label' }, 'İngilizce'), h('h1', {}, 'Mağaza'),
      h('p', { class: 'muted' }, `Kelime altınınla dünyanı süsle. Altının: 🪙 ${coins.balance}`),
      h('p', { class: 'small muted' }, 'İlk denemede doğru bildiğin her kart 1 altın, günün kartlarını bitirince 5 altın daha.'
        + (typingPerDay(state.student) > 0 ? ' Klavye derslerinde her yeni yıldız 5 altın.' : ''))),
    prize ? h('section', { class: 'card stack prize' },
      h('p', { class: 'label' }, '🏆 Sıradaki büyük ödül'),
      itemIcon(prize, 72),
      h('h2', {}, prize.name),
      h('p', { class: 'small' }, `Seni ${rideTo(prize)} götürür. Almadan oraya gidilmez.`),
      h('div', { class: 'progress', style: 'width: 100%' }, h('i', { style: `width: ${Math.max(0, Math.min(100, (coins.balance / prize.price) * 100))}%` })),
      h('p', { class: 'num' }, `🪙 ${Math.max(0, Math.min(coins.balance, prize.price))} / ${prize.price}`),
      coins.balance >= prize.price ? h('button', { class: 'primary block', onclick: () => buy(prize) }, `${upFirst(prize.acc)} al!`)
        : h('p', { class: 'small muted' }, `${prize.price - coins.balance} altın daha biriktir.`))
      : h('p', { class: 'card' }, 'Bütün araçları aldın, uzaya kadar gidebilirsin! 🚀'),
    h('h2', {}, 'Yolculuk araçları'),
    h('p', { class: 'small muted' }, 'Köyden sonrasına araçla gidilir. Sırayla alınır; alınca altının harcanır, bir sonrakine yeniden biriktirirsin.'),
    h('div', { class: 'hero-shop' }, rides.map((it, i) => card(it, h('span', { class: 'small' }, `→ ${upFirst(rideTo(it))}`),
      i && !owned.has(rides[i - 1].id) ? `Önce ${rides[i - 1].acc} al` : null))),
    h('h2', {}, 'Dünyanı süsle'),
    h('div', { class: 'hero-shop' }, HERO_SHOP.filter((it) => !isRide(it)).map((it) => card(it))));
}

/* Rapordaki kelime kartları özeti (veli ve İngilizce öğretmeni): bugün, son 7 gün, öğrendiği ve zorlandığı
   kelimeler. Okuldaki İngilizce dersinden ayrıdır. Hiç kart çözmediyse görünmez. */
function wordBox() {
  const box = h('section', { class: 'card stack', style: 'gap: 8px', hidden: true });
  box.ready = (async () => {
    const [progress, answers, list, memory, all, purchases, typed] = await Promise.all([
      q(sb.from('word_progress').select('word, box, wrong_count, stability').eq('student_id', sid())),
      q(sb.from('word_answers').select('word, correct, confidence, mode, answered_at').eq('student_id', sid()).gte('answered_at', addDays(localDate(), -6) + 'T00:00:00')),
      loadWords(),
      q(sb.from('word_answers').select('correct, stability_before, elapsed_days').eq('student_id', sid()).not('stability_before', 'is', null)),
      q(sb.from('word_answers').select('word, correct, again, answered_at, stability_before').eq('student_id', sid())),
      q(sb.from('purchases').select('item, price').eq('student_id', sid())),
      q(sb.from('typing_results').select('lesson, stars, created_at').eq('student_id', sid())),
    ]);
    const owned = new Set(purchases.map((x) => x.item));
    const typing = typingStats(typed, typingPerDay(state.student));
    const coins = heroCoins(all, purchases, wordsPerDay(state.student), typing.coins);
    const power = heroPower(heroBest(progress, all)) + typing.power;
    const lvl = heroLevel(power, heroCap(owned)), waiting = heroLevel(power) > lvl ? nextRide(owned) : null;
    if (!progress.length && !answers.length) return;
    const tr = Object.fromEntries(list.map((w) => [w.en, w.tr]));
    const today = localDate();
    const todayN = new Set(answers.filter((a) => localDate(new Date(a.answered_at)) === today).map((a) => a.word)).size;
    const right = answers.filter((a) => a.correct).length;
    const unsure = answers.filter((a) => a.correct && a.confidence != null && a.confidence <= 50).length;
    const heard = answers.filter((a) => a.mode === 'dinleme');
    const hard = progress.filter((p) => p.wrong_count > 0).sort((a, b) => b.wrong_count - a.wrong_count).slice(0, 6);
    const scale = fitWordScale(memory);
    fill(box,
      h('h2', {}, 'Kelime kartları'),
      h('p', { class: 'small muted' }, 'Okuldaki İngilizce dersinden ayrı kelime çalışması (çocuğun İngilizce sekmesi).'),
      h('p', {}, `Bugün ${todayN}/${wordsPerDay(state.student)} kart. Son 7 günde ${answers.length} cevap, `
        + `%${answers.length ? Math.round((right / answers.length) * 100) : 0} doğru`
        + (unsure ? `; ${unsure} doğrusunda emin değildi (kararsız ya da tahmin).` : '.')
        + (heard.length ? ` Dinleyerek ${heard.length} kartın ${heard.filter((a) => a.correct).length} tanesini bildi.` : '')),
      h('p', {}, `Öğrendiği: ${progress.filter(wordLearned).length} kelime · gördüğü: ${progress.length} / ${list.length}`),
      h('p', {}, `Kelime kahramanı: 💪 güç ${lvl} · 📍 ${HERO_PLACES[lvl].name} · 🪙 ${coins.balance} altın`
        + (waiting ? ` · bir sonraki yere gitmek için ${waiting.name.toLocaleLowerCase('tr')} bekliyor (🪙 ${waiting.price})` : '')
        + (owned.size ? ` · aldıkları: ${HERO_SHOP.filter((x) => owned.has(x.id)).map((x) => x.emoji || x.name).join(' ')}` : '')),
      // Hafıza katsayısı en az 10 tekrar cevabından öğrenilir; o zamana kadar 1.
      memory.length >= 10 ? h('p', { class: 'small muted' }, `Tekrar aralıkları hafızasına göre ayarlanıyor: ×${scale.toFixed(2).replace('.', ',')}`
        + (scale > 1.05 ? ' (modelin beklediğinden iyi hatırlıyor).' : scale < 0.95 ? ' (modelin beklediğinden çabuk unutuyor; aralıklar kısaltıldı).' : '.')) : null,
      hard.length ? h('p', { class: 'small' }, h('b', {}, 'Zorlandıkları: '), hard.map((p) => `${p.word} (${tr[p.word] || '?'})`).join(', ')) : null);
    box.hidden = false;
  })().catch(() => {});
  return box;
}

/* Okuduğu kitaplar (veli ve Türkçe öğretmeni): yüklediği sayfa, hazır soru, çözdüğü ve doğru oranı. Veli sınav
   tarihini buradan değiştirir; sınav geçince kitap çocuğun listesinde kalır (v147). Hiç kitap yoksa görünmez. */
function booksBox() {
  const box = h('section', { class: 'card stack', style: 'gap: 8px', hidden: true });
  box.ready = (async () => {
    const books = await q(sb.from('books').select('id, title, exam_date').eq('student_id', sid()).order('created_at', { ascending: false }));
    if (!books.length) return;
    const ids = books.map((b) => b.id);
    const [qs, revs, subs] = await Promise.all([
      q(sb.from('questions').select('id, book_id').in('book_id', ids).eq('active', true).is('variant_of', null)),
      q(sb.from('reviews').select('question_id, correct').eq('student_id', sid()).eq('track', 'book').eq('voided', false)),
      q(sb.from('submissions').select('book_id, status, submission_photos(count)').in('book_id', ids)),
    ]);
    const bookOfQ = new Map(qs.map((x) => [x.id, x.book_id]));
    const today = localDate();
    const parent = state.profile.role === 'parent';
    fill(box,
      h('h2', {}, 'Okuduğu kitaplar'),
      h('p', { class: 'small muted' }, 'Kitaptan sorular sınav tarihine kadar her gün gelir. Sınav ertelenirse tarihi buradan değiştirin. Sınav geçince kitap çocuğun listesinde kalır; kalan sorularını isterse çözer.'),
      books.map((b) => {
        const total = qs.filter((x) => x.book_id === b.id).length;
        const mine = revs.filter((r) => bookOfQ.get(r.question_id) === b.id);
        const right = mine.filter((r) => r.correct).length;
        const mySubs = subs.filter((s) => s.book_id === b.id);
        const pages = mySubs.reduce((n, s) => n + (s.submission_photos?.[0]?.count || 0), 0);
        const waiting = mySubs.some((s) => s.status === 'submitted' || s.status === 'processing');
        const past = b.exam_date && b.exam_date < today;
        let date = null;
        if (parent) {
          date = h('input', { type: 'date', value: b.exam_date || '', 'aria-label': `${b.title} sınav tarihi`, style: 'width: auto; min-height: 40px; padding: 6px 10px' });
          date.addEventListener('change', async () => {
            try {
              await q(sb.from('books').update({ exam_date: date.value || null }).eq('id', b.id));
              toast('Sınav tarihi kaydedildi.');
            } catch (e) { toast('Kaydedilemedi, tekrar dene.'); }
          });
        }
        return h('div', { class: 'stack', style: 'gap: 4px; padding-top: 8px; border-top: 1px solid var(--rule)' },
          h('div', { class: 'spread' }, h('b', {}, `📚 ${b.title}`),
            past ? h('span', { class: 'tag' }, 'Sınavı geçti') : waiting ? h('span', { class: 'tag amber' }, 'Sorular hazırlanıyor') : null),
          h('p', { class: 'small' }, `${pages} sayfa · ${total} soru hazır · ${mine.length} soru çözdü`
            + (mine.length ? `, %${Math.round((right / mine.length) * 100)} doğru` : '')),
          parent ? h('label', { class: 'row small' }, 'Sınav tarihi', date)
            : h('p', { class: 'small muted' }, b.exam_date ? `Sınav ${fmtDate(b.exam_date)}` : 'Sınav tarihi yok'));
      }));
    box.hidden = false;
  })().catch(() => {});
  return box;
}

// ---------------------------------------------------------------- ayarlar

function viewSettings() {
  // Çalışma ayarları öğrencinindir; veli seçili çocuğun ayarlarını değiştirir. Öğretmen sadece kendi şifresini.
  const p = state.student;
  const role = state.profile.role;
  const isParent = role === 'parent';
  const showStudent = p && role !== 'teacher';
  const lgs = p && h('input', { id: 'lgs-date', type: 'date', value: p.lgs_date });
  const grade = p && h('select', { id: 'grade' }, gradeChoices(studentCurriculum(p)).map((g) => h('option', { value: g, selected: g === p.grade }, gradeName(g))));
  const plan = p && dailyPlan(p);
  // LGS'de seyrek çıkan konuların tekrar aralığı (sadece veli, 8. sınıf).
  const rareSel = p && h('select', { id: 'rare-factor' }, [[1, 'Normal aralıkla'], [1.5, 'Aralık 1,5 kat'], [2, 'Aralık 2 kat (önerilen)'], [3, 'Aralık 3 kat'], [0, 'Tekrar etme']]
    .map(([v, l]) => h('option', { value: v, selected: v === +(p.rare_factor ?? 2) || null }, l)));
  // İleri müfredat: küçük sınıftaki çocuğa bir üst sınıfın konuları da açılabilir (sadece veli).
  const nextUp = p && h('input', { type: 'checkbox', id: 'next-grade', checked: (p.extra_grades || []).length > 0 || null });
  const nextUpText = h('span', {});
  const nextUpRow = p && h('label', { class: 'row small', for: 'next-grade' }, nextUp, nextUpText);
  const paintNextUp = () => {
    const g = +grade.value;
    nextUpRow.hidden = g >= gradeMax(studentCurriculum(p));
    nextUpText.textContent = `${g + 1}. sınıfın konularını da göster (Konular sayfasında işaretleyerek açılır)`;
  };
  if (p) { paintNextUp(); grade.addEventListener('change', paintNextUp); }
  render(
    h('header', {}, h('h1', {}, isParent && p ? `Ayarlar · ${p.display_name}` : 'Ayarlar')),
    isParent && p ? planCard() : null,
    isParent && p ? planSection(p) : null,
    isParent ? familySection() : null,
    isParent ? feedbackCard() : null,
    showStudent && h('section', { class: 'card' },
      isParent ? h('label', { class: 'field' }, 'Sınıfı', grade) : null,
      isParent ? nextUpRow : null,
      isLgsStudent(p) ? h('label', { class: 'field' }, 'LGS tarihi', lgs) : null,
      isParent && isLgsStudent(p) ? h('label', { class: 'field' }, 'LGS\'de seyrek çıkan konuların tekrarı', rareSel) : null,
      isParent && isLgsStudent(p) ? h('p', { class: 'small muted' }, 'Yılda ortalama yarım sorudan az gelen konular (fiilimsiler gibi). Bildiği konunun aralığı zaten açılıyor; bu ayar seyrek konularda aralığı ayrıca genişletir.') : null,
      // Günlük plan veli ayarıdır; öğrenci sadece görür (veritabanı da öğrencinin değiştirmesine izin vermez).
      !isParent ? h('div', { class: 'stack', style: 'gap: 4px' },
        h('p', { class: 'label' }, `Günlük plan · ${planTotal(plan)} soru`),
        h('p', { class: 'small muted' }, studentSubjects(p).filter((s) => plan[s]).map((s) => `${SUBJECTS[s].name} ${plan[s]}`).join(' · ')),
        wordsPerDay(p) ? h('p', { class: 'small muted' }, `Kelime kartları: günde ${wordsPerDay(p)} kart`) : null,
        typingPerDay(p) ? h('p', { class: 'small muted' }, `Klavye: günde ${typingPerDay(p)} ders`) : null,
        h('p', { class: 'small muted' }, 'Bu sayıları velin ayarlıyor.')) : null,
      h('button', { class: 'primary block', onclick: async () => {
        const upd = { lgs_date: lgs.value || p.lgs_date };
        const wasOff = +(p.rare_factor ?? 2) === 0;
        if (isParent) {
          upd.grade = +grade.value;
          upd.extra_grades = nextUp.checked && upd.grade < gradeMax(studentCurriculum(p)) ? [upd.grade + 1] : [];
          if (isLgsStudent(p)) upd.rare_factor = +rareSel.value;
        }
        try {
          // Sınıf değişince hemen geçerli olur (velinin isteği, 2026-11-10): eski sınıfın konu tekrarları durur, yeni sınıfın
          // haftası gelmiş konuları açılır (supabase/set-student-grade.sql). Öbür alanlar ayrıca kaydedilir.
          const gradeChanged = isParent && (upd.grade !== p.grade || String(upd.extra_grades) !== String(p.extra_grades || []));
          if (gradeChanged) await q(sb.rpc('set_student_grade', { sid: p.id, g: upd.grade, extra: upd.extra_grades }));
          const { grade: _g, extra_grades: _e, ...rest } = upd;
          await q(sb.from('profiles').update(rest).eq('id', p.id));
          // "Tekrar etme" seçilince seyrek konuların açık tekrarları kapanır; geri açılınca yeniden başlar.
          const nowOff = upd.rare_factor === 0;
          if (upd.rare_factor !== undefined && nowOff !== wasOff) {
            const rareIds = (await q(sb.from('topics').select('id').eq('curriculum', 'tr').eq('grade', 8).lt('lgs_avg', 0.5))).map((t) => t.id);
            if (nowOff) {
              await q(sb.from('items').update({ state: 'paused', note: 'LGS\'de nadir çıkıyor; konu tekrarı kapalı (Konular\'dan açılabilir).' })
                .eq('student_id', p.id).eq('track', 'topic').eq('state', 'active').in('topic_id', rareIds));
            } else {
              await q(sb.from('items').update({ state: 'active', note: 'LGS\'de nadir çıkıyor; tekrar aralığı geniş.' })
                .eq('student_id', p.id).eq('track', 'topic').eq('state', 'paused').in('topic_id', rareIds).like('note', 'LGS\'de nadir%'));
            }
          }
        } catch (e) { return toast('Kaydedilemedi, tekrar dene.'); }
        Object.assign(p, upd);
        toast('Kaydedildi.');
        if (isParent) viewSettings(); // sınıf değişince dersler ve günlük plan da değişir
      } }, 'Kaydet')),
    h('section', { class: 'stack' },
      h('h2', {}, 'Şifreyi değiştir'),
      h('p', { class: 'small muted' }, `${state.user?.email || ''} hesabının şifresi`),
      newPasswordForm(() => {})),
    h('section', { class: 'card' },
      h('p', { class: 'small muted' }, 'Ana ekrana eklemek için: Safari’de paylaş düğmesi → “Ana Ekrana Ekle”.'),
      h('button', { class: 'block', onclick: signOut }, 'Çıkış yap')),
    isParent ? deleteAccountSection() : null);
}

// Süreyi "52 dk" ya da "4 sa 10 dk" yazar.
function fmtMinutes(sec) {
  const m = Math.round(sec / 60);
  if (!m && sec > 0) return '1 dk’dan az';
  return m < 60 ? `${m} dk` : `${Math.floor(m / 60)} sa${m % 60 ? ` ${m % 60} dk` : ''}`;
}

/* Velinin günlük plan kartı: derse göre günlük soru sayısı, öğrencinin harcadığı süre (bugün ve son 7 gün)
   ve bugün biriken hata tekrarları. Bir dersin hata tekrarı sayısı sınırı aşarsa uyarır: aşan kısım
   ertesi güne kalır, sınır en az o kadar olmalı. */
function planSection(p) {
  const subjects = studentSubjects(p).filter((s) => s !== 'bilsem'); // BİLSEM'in kendi satırı var (bilsemRow)
  const plan = dailyPlan(p);
  const box = h('section', { class: 'card stack' }, h('p', { class: 'label' }, 'Günlük plan'), h('p', { class: 'small muted' }, 'Yükleniyor…'));
  (async () => {
    const today = localDate();
    const [rows, due, wordRows, wordSeen, words] = await Promise.all([
      q(sb.from('reviews').select('duration_sec, answered_at, questions(subject)').eq('student_id', p.id).eq('voided', false)
        .gte('answered_at', addDays(today, -6) + 'T00:00:00')),
      q(sb.from('items').select('support, topics(subject)').eq('student_id', p.id).eq('track', 'mistake').eq('state', 'active').lte('due_date', today)),
      q(sb.from('word_answers').select('word').eq('student_id', p.id).gte('answered_at', dayStart())),
      q(sb.from('word_progress').select('word').eq('student_id', p.id)),
      loadWords().catch(() => []),
    ]);
    // Kelime listesinin ne kadarını gördü: hepsini gördüyse sayıyı artırmak yeni kart getirmez.
    const inList = new Set(words.map((w) => w.en));
    const seenWords = wordSeen.filter((r) => inList.has(r.word)).length;
    const wordsLine = !words.length ? ''
      : seenWords >= words.length ? `Listedeki ${words.length} kelimenin hepsini gördü: yeni kelime kalmadı, yalnızca günü gelen tekrarlar gelir; sayıyı artırmak yeni kart getirmez. `
        : `Listedeki ${words.length} kelimenin ${seenWords} tanesini gördü. `;
    const stat = Object.fromEntries(subjects.map((s) => [s, { n: 0, sec: 0, week: 0, due: 0, items: 0 }]));
    for (const r of rows) {
      const st = stat[r.questions?.subject];
      if (!st) continue;
      st.week += r.duration_sec || 0;
      if (localDate(new Date(r.answered_at)) === today) { st.n++; st.sec += r.duration_sec || 0; }
    }
    for (const it of due) { const st = stat[it.topics?.subject]; if (st) { st.due += 1 + (it.support || 0); st.items++; } }
    const sum = (k) => subjects.reduce((a, s) => a + stat[s][k], 0);
    const days = new Set(rows.map((r) => localDate(new Date(r.answered_at)))).size;

    const inputs = {}, checks = [];
    const totalLine = h('p', { class: 'small muted num' });
    // Bedava planda çocuğa günde en çok plan sınırı kadar soru gelir; veli daha büyük sayı yazabilir, ayar saklanır
    // (aile planında geçerli olur). Veli sınırın kalktığını sanmasın diye uyarı (velinin isteği, 2026-11-30).
    const planNow = await planInfo();
    const cap = planNow.daily_questions;
    const capNote = h('p', { class: 'note small quota-line quota-cap', hidden: true });
    const capText = () => t(`Bedava planda çocuğa günde en çok ${cap} soru gelir. Bu ayar saklanır; aile planında geçerli olur.`);
    // Toplam kutusu (velinin isteği, 2026-11-12: "10 soru eklemek için her ders için oran hesaplamam gerekiyor"): toplam
    // değişince dersler aynı oranla dağılır (planSplit). Oran, derslere en son elle girilen sayılardan alınır; toplamı
    // 1'er 1'er yazarken yuvarlama birikmesin. Bir dersi elle değiştirince toplam kendiliğinden güncellenir.
    const totalInput = h('input', { type: 'number', min: 0, max: subjects.length * 60, inputmode: 'numeric',
      'aria-label': 'Günlük toplam soru sayısı', style: 'width: 76px' });
    let base = Object.fromEntries(subjects.map((s) => [s, +plan[s] || 0]));
    totalInput.addEventListener('input', () => {
      if (totalInput.value === '') return;
      const by = planSplit(base, subjects, +totalInput.value || 0);
      subjects.forEach((s) => { inputs[s].value = by[s]; });
      update(true);
    });
    const update = (fromTotal) => {
      checks.forEach((c) => c());
      const total = subjects.reduce((a, s) => a + (+inputs[s].value || 0), 0);
      if (!fromTotal) { totalInput.value = total; base = Object.fromEntries(subjects.map((s) => [s, +inputs[s].value || 0])); }
      const maxSec = subjects.reduce((a, s) => a + (+inputs[s].value || 0) * maxSeconds(s), 0);
      totalLine.textContent = `Toplam günde ${total} soru · soru sürelerine göre en fazla ${fmtMinutes(maxSec)}`;
      capNote.hidden = !(cap != null && total > cap);
      if (!capNote.hidden) capNote.textContent = capText();
    };
    const rowsEl = subjects.map((s) => {
      const st = stat[s];
      const input = inputs[s] = h('input', { type: 'number', min: 0, max: 60, value: plan[s], inputmode: 'numeric',
        'aria-label': `${SUBJECTS[s].name} günlük soru sayısı`, style: 'width: 76px' });
      input.addEventListener('input', () => update());
      const warn = h('p', { class: 'small', style: 'color: var(--red)' });
      // Yoğun günde destek soruları atlanır: sınırı aşan, madde başına bir soruyla bile sığmayan hata tekrarıdır.
      checks.push(() => {
        const limit = +input.value || 0;
        warn.hidden = st.items <= limit;
        fill(warn, st.items > limit ? [`Bugün ${st.items} hata tekrarı birikti, sınır ${limit}. Destek soruları atlansa da fazlası yarına kalır. `,
          h('button', { class: 'ghost small', onclick: () => { input.value = st.items; update(); } }, `${st.items} yap`)] : null);
      });
      return h('div', { class: 'stack', style: 'gap: 4px; padding: 8px 0; border-top: 1px solid var(--rule)' },
        h('div', { class: 'spread' }, subjTag(s), input),
        h('p', { class: 'small muted num' }, `Bugün ${st.n} soru · ${fmtMinutes(st.sec)} · son 7 gün ${fmtMinutes(st.week)}`
          + (st.due ? ` · bugün ${st.due} hata tekrarı` : '')),
        warn);
    });
    // İngilizce (kelime kartları) ve Klavye ders dışıdır; aile isterse açar (velinin isteği), her sınıfta. Kapalıyken çocuğun
    // sekmesi görünmez; açıkken günde kaç kart ya da ders geleceği yazılır.
    const switchRow = (label, on, count, max, fallback, text, top) => {
      const box = h('input', { type: 'checkbox', checked: on || null, 'aria-label': `${label} açık` });
      const input = h('input', { type: 'number', min: 1, max, value: count || fallback, inputmode: 'numeric', disabled: !on || null,
        'aria-label': `${label}: günde kaç`, style: 'width: 76px' });
      box.addEventListener('change', () => { input.disabled = !box.checked; });
      const row = h('div', { class: 'stack', style: `gap: 4px; padding: 10px 0 4px; border-top: ${top} solid var(--rule)` },
        h('div', { class: 'spread' }, h('label', { class: 'row' }, box, h('b', {}, label)), input),
        h('p', { class: 'small muted' }, text));
      // Kapalıysa 0; açıksa 1…max (boş bırakıldıysa varsayılan).
      row.value = () => (box.checked ? Math.min(max, Math.max(1, Math.round(+input.value || fallback))) : 0);
      row.show = (v) => { box.checked = v > 0; input.disabled = !(v > 0); input.value = v || fallback; };
      return row;
    };
    const wordsRow = switchRow('Kelime kartları (İngilizce sekmesi)', wordsPerDay(p) > 0, wordsPerDay(p), 50, 10,
      'Aile isterse açar; kapalıyken sekme görünmez. Okuldaki İngilizce dersinden ayrı: İngilizce kelimeler, kolaydan zora. '
        + `Açıkken günde kaç kart gelsin? Bugün ${new Set(wordRows.map((r) => r.word)).size} kart çözdü. ${wordsLine}`
        + 'Kelime kahramanının görünüşü (kız ya da erkek, saç, yüz, gözler) Aile bölümünde; çocuk da kendisi tasarlayabilir.', '2px');
    if (!isTrStudent(p)) wordsRow.hidden = true; // kelime kartları İngilizce–Türkçe: ABD'de ve Fransa'da yok
    const typingRow = switchRow('Klavye dersleri (Klavye sekmesi)', typingPerDay(p) > 0, typingPerDay(p), 10, 2,
      'Aile isterse açar, her sınıfta. On parmak klavye: ekranda klavye ve eller, hangi parmağın hangi tuşa basacağı yanar. '
        + 'Bilgisayarda yapılır, telefonda sekme görünmez. Açıkken günde kaç ders? Kazandığı yıldızlar kelime kahramanını güçlendirir.', '1px');
    // Okul tatilleri (velinin isteği, 2026-11-16): tatilde günlük soru kaç kat; Türkiye takvimi ve velinin ekledikleri.
    const holidayRow = holidaySetting(p);
    // Kahramanı besleme (velinin isteği): çocuk başına açılır, hastalıkta ve tatilde açlık dondurulur (feed.js).
    const feedRow = feedSetting(p);
    // Kahraman (velinin isteği, 2026-11-13; 2026-11-18'den beri Kapalı / Asker / Balerin seçimi): çocuk başına; seçtiği kol
    // sıfırlanabilir (army.js).
    const armyRow = armySetting(p);
    const gamesRow = gamesSetting(p); // oyunları veli çocuk çocuk kapatır (plan.js)
    // BİLSEM alıştırmaları (velinin isteği, 2026-12-07): veli çocuk çocuk açar, günde kaç soru geleceğini yazar. Okul
    // derslerinin sayısına eklenir ("Günde toplam" kutusuna girmez). Yalnızca Türkiye'de 1-3. sınıfta görünür.
    const bilsemRow = switchRow('BİLSEM alıştırmaları', bilsemPerDay(p) > 0, bilsemPerDay(p), BILSEM_MAX, 40,
      'BİLSEM tanılama sınavına hazırlık: şekil örüntüleri, matris, döndürme, ayna, küp sayma, sayı ve şifre bilmeceleri, sözel benzetme. '
        + 'Sorular bize aittir, gerçek sınav sorusu değildir. Açıkken günde kaç soru gelsin? Okul derslerinin sorularına eklenir; '
        + 'kapatınca çocuğun geçmişi silinmez, yalnızca yeni soru gelmez. Çocuk bu ayarı değiştiremez.', '1px');
    bilsemRow.classList.add('bilsem-setting');
    if (!bilsemAllowed(p)) bilsemRow.hidden = true;
    // Bedava planda BİLSEM günde en çok bilsem_day soru (velinin isteği, 2026-12-07: "bedava ise günlük 10 soru ile limitli
    // olsun"): veli daha büyük sayı yazabilir, ayar saklanır; çocuğa sınır kadar gelir.
    const bilsemCap = planNow.bilsem_day;
    const bilsemBox = bilsemRow.querySelector('input[type=checkbox]'), bilsemInput = bilsemRow.querySelector('input[type=number]');
    const bilsemCapNote = h('p', { class: 'note small quota-line bilsem-cap', hidden: true },
      t(`Bedava planda çocuğa günde en çok ${bilsemCap} BİLSEM sorusu gelir (okul sorularından ayrı); sözlü çalışma da günde ${bilsemCap} soru. Bu ayar saklanır; aile planında geçerli olur.`));
    // Sözlü çalışma (velinin isteği, 2026-12-07: "Veli kısmına sözel kısmı eklersen, ve bunu veli açabilsin"; "BİLSEM'i
    // açtığında bu bölümler görünsün"): BİLSEM açıkken görünür, veli ayrıca açıp kapatır (oral.js). Çocuğun ekranında yok.
    const oralBox = h('input', { type: 'checkbox', checked: oralOn(p) || null, 'aria-label': 'Sözlü çalışma açık' });
    const oralOpen = h('button', { class: 'ghost small oral-open', onclick: () => go('sozlu') }, '🗣️ Sözlü çalışmayı aç');
    const oralRow = h('div', { class: 'stack oral-setting', style: 'gap: 4px; padding: 6px 0 0 26px' },
      h('label', { class: 'row' }, oralBox, h('b', {}, 'Sözlü çalışma (veliyle)')),
      h('p', { class: 'small muted' }, 'BİLSEM\'in ikinci aşaması yüz yüze yapılır: çocuk cevabını sesli anlatır. Açınca velinin Rapor sayfasına "Sözlü çalışma" kartı gelir: '
        + 'soruyu siz sesli okursunuz, çocuk ekrana bakmadan sesli cevaplar, siz cevabın nasıl olduğunu işaretlersiniz. Günde 10-15 dakika. '
        + 'Sorular bize aittir, gerçek test sorusu değildir. Çocuğun ekranında bir şey değişmez.'),
      h('p', { class: 'small muted' }, 'Çocuğun öğretmeni bağlıysa o da kendi ekranından yaptırabilir (sınavdaki gibi, aileden olmayan biriyle). Onun sonuçlarını yalnızca öğretmen görür; sizin sonuçlarınızı o görmez.'),
      oralOpen);
    bilsemRow.append(bilsemCapNote, oralRow);
    const paintBilsem = () => {
      oralRow.hidden = !bilsemBox.checked;
      oralOpen.hidden = !oralOn(p); // kaydedilmiş ayara göre: önce Kaydet
      bilsemCapNote.hidden = !(bilsemCap != null && bilsemBox.checked && ((+bilsemInput.value || 0) > bilsemCap || oralBox.checked));
    };
    [bilsemBox, oralBox].forEach((el) => el.addEventListener('change', paintBilsem));
    bilsemInput.addEventListener('input', paintBilsem);
    paintBilsem();
    // Bedava planda kapalı özelliklerin ayarları kapalı bir bölümde durur (velinin isteği, 2026-11-30: "çocuğun erişimi
    // yok ama ayarları veli panelinde var… bir div'in içinde gizli kalır, veli açmaya çalıştığında: bu özellik çocuğunda
    // açık olmadığı için şimdi ayarlayabilirsin ama sonra özellik açıldığında uygulanacak, demeliyiz"). Veli açıp
    // ayarlayabilir, değerler kaydedilir; aile planına geçince ayarlandığı gibi açılır.
    const laterRows = [
      !planAllows(planNow, 'words') ? wordsRow : null,
      !planAllows(planNow, 'typing') ? typingRow : null,
      !planAllows(planNow, 'words') ? feedRow : null,
      !planAllows(planNow, 'army') ? armyRow : null,
      !planAllows(planNow, 'army') && !planAllows(planNow, 'typing') ? gamesRow : null,
    ].filter(Boolean);
    const openRows = [bilsemRow, wordsRow, typingRow, feedRow, armyRow, gamesRow].filter((r) => !laterRows.includes(r));
    const laterBox = laterRows.length ? h('details', { class: 'quota-later' },
      h('summary', {}, 'Aile planında açılan ayarlar'),
      h('p', { class: 'note small' }, 'Bu özellikler çocuğunuzda şu an açık değil. İsterseniz şimdiden ayarlayın: ayarlarınız kaydedilir, aile planına geçtiğinizde ayarladığınız gibi açılır. O zamana kadar çocuğun ekranında bir şey değişmez.'),
      laterRows) : null;
    const save = h('button', { class: 'primary block', onclick: async () => {
      const by = Object.fromEntries(subjects.map((s) => [s, Math.min(60, Math.max(0, Math.round(+inputs[s].value || 0)))]));
      if (!planTotal(by)) return toast('En az bir derse soru ver.');
      if (bilsemAllowed(p)) by.bilsem = bilsemRow.value();
      else if (p.daily_by_subject?.bilsem !== undefined) by.bilsem = p.daily_by_subject.bilsem; // sınıfı büyüyen çocukta ayar saklı kalır
      const upd = { daily_by_subject: by, daily_questions: planTotal(by), daily_words: wordsRow.value(), daily_typing: typingRow.value(), ...holidayRow.value(), ...feedRow.value(), ...armyRow.value(), ...gamesRow.value() };
      if (bilsemAllowed(p) && oralBox.checked !== (p.bilsem_oral === true)) upd.bilsem_oral = oralBox.checked; // yalnızca değiştiyse
      save.disabled = true;
      try { await q(sb.from('profiles').update(upd).eq('id', p.id)); } catch (e) { save.disabled = false; return toast('Kaydedilemedi, tekrar dene.'); }
      save.disabled = false;
      Object.assign(p, upd);
      // BİLSEM açıldıysa sınıfının BİLSEM konuları takibe girer (ilk tekrarlar 4 güne yayılır). Olmazsa ayar durur, uyarır.
      try { await bilsemActivate(p); } catch (e) { toast('BİLSEM konuları açılamadı; Kaydet\'e bir daha bas.'); }
      bilsemRow.show(bilsemPerDay(p));
      oralBox.checked = p.bilsem_oral === true;
      paintBilsem();
      subjects.forEach((s) => { inputs[s].value = by[s]; });
      wordsRow.show(upd.daily_words);
      typingRow.show(upd.daily_typing);
      holidayRow.show();
      feedRow.show();
      armyRow.show();
      gamesRow.show();
      update();
      toast(cap != null && upd.daily_questions > cap ? `Kaydedildi. Bedava planda çocuğa günde en çok ${cap} soru gelir.` : 'Kaydedildi. Yeni sayılar bugünden geçerli.');
    } }, 'Kaydet');
    update();
    fill(box,
      h('p', { class: 'label' }, 'Günlük plan'),
      h('p', {}, `Bugün ${sum('n')} soru çözdü, ${fmtMinutes(sum('sec'))}. Son 7 günde ${fmtMinutes(sum('week'))}`
        + (days ? `, çalıştığı ${days} günde ortalama ${fmtMinutes(sum('week') / days)}.` : '.')),
      h('p', { class: 'small muted' }, 'Her dersten günde en fazla kaç soru gelsin? Önce hata tekrarları, sonra konu tekrarları gelir; kalan sayı en zayıf konulardan ek çalışmayla dolar. Süre, soruyu açtığı andan şıkkı seçtiği ana kadar ölçülür.'),
      h('div', { class: 'spread', style: 'padding: 8px 0' }, h('label', {}, h('b', {}, 'Günde toplam'), h('span', { class: 'small muted' }, ' · değiştirince derslere aynı oranla dağılır')), totalInput),
      rowsEl, totalLine, capNote, holidayRow, openRows, laterBox, save);
  })().catch(() => fill(box, h('p', { class: 'label' }, 'Günlük plan'), h('p', { class: 'small muted' }, 'Yüklenemedi, sayfayı yenile.')));
  return box;
}

// BİLSEM açıkken konularını çocuğun takibine alır: sınıfının 'tr-bilsem' konularından takipte olmayanlara konu durumu ve konu
// tekrarı açar. Daha önce açılmış olanlara dokunmaz (kapatıp açınca kaldığı yerden sürer); hiçbir şey silmez.
// Kapalıyken çocuğun açık BİLSEM tekrarları (konu ve hata) duraklar ('BİLSEM kapalı'): günü gelen tekrar sayılarına ve "yarına
// kaldı" notlarına karışmasın; yeniden açılınca kaldıkları yerden sürerler.
async function bilsemActivate(p) {
  if (!bilsemPerDay(p)) {
    if (p.daily_by_subject?.bilsem !== undefined) await q(sb.from('items').update({ state: 'paused', note: 'BİLSEM kapalı' }).eq('student_id', p.id).eq('state', 'active').like('topic_id', 'bilsem.%'));
    return 0;
  }
  // Üç istek aynı anda (ana sayfa bunu bekler). Dönen sayı: yeniden açılan ve yeni açılan madde.
  const [woken, topics, mine] = await Promise.all([
    sb.from('items').update({ state: 'active', note: null }).eq('student_id', p.id).eq('state', 'paused').eq('note', 'BİLSEM kapalı').like('topic_id', 'bilsem.%')
      .select('id').then(({ data, error }) => { if (error) throw error; return (data || []).length; }),
    q(sb.from('topics').select('id, sort').eq('curriculum', 'tr-bilsem').eq('grade', p.grade).order('sort')),
    q(sb.from('items').select('topic_id').eq('student_id', p.id).eq('track', 'topic').like('topic_id', 'bilsem.%')),
  ]);
  if (!topics.length) return woken;
  const have = new Set(mine.map((r) => r.topic_id));
  const fresh = topics.filter((t) => !have.has(t.id));
  if (!fresh.length) return woken;
  const today = localDate();
  await q(sb.from('topic_status').upsert(fresh.map((t) => ({ student_id: p.id, topic_id: t.id, status: 'active', updated_at: new Date().toISOString() }))));
  await q(sb.from('items').insert(fresh.map((t, i) => ({ student_id: p.id, track: 'topic', topic_id: t.id, step: 0, interval_days: 1, due_date: addDays(today, i % 4) }))));
  return woken + fresh.length;
}

// ---------------------------------------------------------------- aile yönetimi (veli)

// Ders onay kutuları: current null ise hepsi işaretli. selected() seçili ders anahtarlarını döner.
function subjectChecklist(current) {
  const cur = studentCurriculum(state.profile);
  const list = cur === 'fr' ? FR_SUBJECTS : cur.startsWith('us') ? US_SUBJECTS : SUBJECT_ORDER.filter((s) => s !== 'ela' && s !== 'francais');
  const inputs = list.map((s) => h('input', { type: 'checkbox', value: s, checked: (!current || current.includes(s)) || null }));
  const el = h('div', { class: 'row' }, list.map((s, i) => h('label', { class: 'row small' }, inputs[i], SUBJECTS[s].name)));
  return { el, selected: () => inputs.filter((i) => i.checked).map((i) => i.value) };
}

async function familyCall(body) {
  const { data, error } = await sb.functions.invoke('family', { body });
  if (error) {
    let message = 'İşlem yapılamadı.';
    try { message = (await error.context.json()).error || message; } catch (e) { /* yanıt okunamadı */ }
    throw new Error(message);
  }
  return data;
}

/* Kahramanı tasarlama (velinin isteği, 2026-12-17: "fotoğraf istemeyelim; 20'şer çeşit yüz, göz, burun, kulak, saç olsun,
   çocuk onlardan seçerek kendisi yapsın"). Çocuktan ya da veliden fotoğraf alınmaz. Her seçenek küçük bir kahraman yüzüyle
   gösterilir, okuması olmayan küçükler de seçebilir. Çocuk kendi kahramanını (Kahramanın → Kahramanını tasarla), veli Aile
   bölümünden çocuğunun kahramanını tasarlar. Bütün parçalar hazır ve sevimli (HERO_LOOK); kahraman hep sevimli kalır. */
const HERO_PARTS = [
  ['model', 'Saç', '💇'], ['sac', 'Saç rengi', '🎨', true], ['ten', 'Ten', '✋', true], ['yuz', 'Yüz', '🙂'],
  ['gozsekli', 'Göz', '👀'], ['goz', 'Göz rengi', '🎨', true], ['kas', 'Kaş', '🤨'], ['burun', 'Burun', '👃'],
  ['agiz', 'Ağız', '😄'], ['kulak', 'Kulak', '👂'], ['gozluk', 'Gözlük', '👓'], ['toka', 'Toka', '🎀'],
];
const heroRandomLook = () => {
  const any = (list) => list[Math.floor(Math.random() * list.length)];
  const look = { cil: Math.random() < 0.25 };
  for (const [key, , , color] of HERO_PARTS) look[key] = color ? Math.floor(Math.random() * HERO_LOOK[key].length) : any(HERO_LOOK[key])[0];
  if (Math.random() < 0.6) look.gozluk = '';
  if (Math.random() < 0.5) look.toka = '';
  return look;
};
// gender: velinin seçimi (yalnızca saç seçilmemişse varsayılan saçı belirler); onSave(look): kaydeder, hata atarsa yeniden denenir.
function heroDesigner(gender, start, level, onSave) {
  let look = { ...(start || {}) }, part = 'model';
  // Şapkalı seviyelerde (4–5) saç görünmesin diye tasarımda bir alt seviye gösterilir.
  const showLevel = level === 4 || level === 5 ? 3 : level;
  const preview = h('div', { class: 'hero-preview' }), tabs = h('div', { class: 'hero-parts' }), grid = h('div', { class: 'hero-options' });
  const face = (lk) => heroSvg(gender || null, 1, lk).replace(/viewBox="[^"]*"/, 'viewBox="61 8 78 82"');
  const draw = () => { preview.innerHTML = heroSvg(gender || null, showLevel, look); };
  const paintTabs = () => fill(tabs,
    HERO_PARTS.map(([key, label, icon]) => h('button', { type: 'button', class: 'chip', 'aria-pressed': String(key === part),
      onclick: () => { part = key; paintTabs(); paintGrid(); } }, `${icon} ${label}`)),
    h('button', { type: 'button', class: 'chip', 'aria-pressed': String(!!look.cil), onclick: () => { look.cil = !look.cil; draw(); paintTabs(); if (!HERO_PARTS.find(([k, , , c]) => k === part)[3]) paintGrid(); } }, '✨ Çil'));
  const paintGrid = () => {
    const [key, label, , color] = HERO_PARTS.find(([k]) => k === part);
    const options = color ? HERO_LOOK[key].map((c, i) => [i, `${label} ${i + 1}`, c]) : HERO_LOOK[key];
    grid.classList.toggle('colors', !!color);
    fill(grid, options.map(([value, text, c]) => {
      const pressed = String(look[key] === value || (!color && !look[key] && value === '' && key !== 'model'));
      const pick = () => { look[key] = value; draw(); paintGrid(); };
      if (color) return h('button', { type: 'button', class: 'swatch', 'aria-pressed': pressed, 'aria-label': text, title: text, style: `background: ${c}`, onclick: pick });
      const pic = h('span', { class: 'pic', 'aria-hidden': 'true' });
      pic.innerHTML = face({ ...look, [key]: value });
      return h('button', { type: 'button', class: 'hero-option', 'aria-pressed': pressed, onclick: pick }, pic, h('span', { class: 'small' }, text));
    }));
  };
  const save = h('button', { class: 'primary', onclick: async () => {
    save.disabled = true;
    try { await onSave(Object.keys(look).length ? { ...look } : null); toast('Kahraman kaydedildi. 🎉'); }
    catch (e) { toast('Kaydedilemedi, tekrar dene.'); }
    save.disabled = false;
  } }, 'Kaydet');
  const reset = (lk) => { look = lk; draw(); paintTabs(); paintGrid(); };
  draw(); paintTabs(); paintGrid();
  // Önizleme ve parça düğmeleri üstte durur: çocuk seçenekleri kaydırırken kahramanını görür.
  return h('div', { class: 'stack hero-designer', style: 'gap: 12px' }, h('div', { class: 'hero-top' }, preview, tabs), grid,
    h('div', { class: 'row' }, save, h('button', { onclick: () => reset(heroRandomLook()) }, '🎲 Karışık'), h('button', { class: 'ghost', onclick: () => reset({}) }, 'Sıfırla')));
}

/* Veli, Aile bölümü: çocuğun kahramanı (kız ya da erkek ve tasarım). Eskiden vesikalık fotoğraf yüklenebiliyordu; 2026-12-17'de
   kalktı (velinin isteği: çocuk fotoğrafı toplanmasın), yerine her parçada ~20 hazır seçenek geldi. */
function heroEditor(kid) {
  const box = h('div', { class: 'stack', style: 'gap: 12px; margin-top: 8px' }, h('p', { class: 'small muted' }, 'Yükleniyor…'));
  const load = async () => {
    try {
      const p = await q(sb.from('profiles').select('id, avatar, hero_look').eq('id', kid.id).maybeSingle());
      if (!p) throw new Error('profil yok');
      let gender = p.avatar || '';
      const designer = h('div');
      const paint = () => fill(designer, heroDesigner(gender, p.hero_look, 2, async (look) => {
        const upd = { avatar: gender || null, hero_look: look };
        await q(sb.from('profiles').update(upd).eq('id', kid.id));
        p.hero_look = look;
        const st = state.students.find((x) => x.id === kid.id);
        if (st) Object.assign(st, upd);
      }));
      const genderSel = h('select', { 'aria-label': 'Kız ya da erkek', style: 'width: auto; min-height: 40px; padding: 6px 10px',
        onchange: () => { gender = genderSel.value; paint(); } },
        [['', 'Seçilmedi'], ['kiz', 'Kız'], ['erkek', 'Erkek']].map(([v, l]) => h('option', { value: v, selected: gender === v || null }, l)));
      paint();
      fill(box, h('div', { class: 'spread' }, h('span', {}, 'Kız ya da erkek'), genderSel), designer,
        h('p', { class: 'small muted' }, 'Çocuğunuz da kendi kahramanını Kahramanın sayfasından tasarlayabilir. Fotoğraf istemiyoruz; bütün parçalar hazır ve sevimli.'));
    } catch (e) { fill(box, h('p', { class: 'small error' }, 'Yüklenemedi, sayfayı yenile.')); }
  };
  load();
  return box;
}

// Öğrenci: kendi kahramanını tasarlar (Kahramanın sayfasından).
async function viewHeroDesign() {
  loading();
  const [p, hero] = await Promise.all([
    q(sb.from('profiles').select('id, avatar, hero_look').eq('id', sid()).maybeSingle()),
    typingHero().catch(() => ({ level: 2 })),
  ]);
  if (!p) throw new Error('profil yok');
  render(
    h('header', { class: 'stack', style: 'gap: 4px' }, h('h1', {}, 'Kahramanını tasarla'),
      h('p', { class: 'muted' }, 'Saçını, gözlerini, burnunu, gülüşünü seç; istersen gözlük ve toka tak. Beğenince Kaydet.')),
    h('section', { class: 'card' }, heroDesigner(p.avatar, p.hero_look, hero.level, async (look) => {
      await q(sb.from('profiles').update({ hero_look: look }).eq('id', sid()));
      if (state.student) state.student.hero_look = look;
    })),
    h('button', { class: 'block', onclick: () => go('hero') }, 'Kahramanına dön'));
}

/* Veli: çocuk ekler/siler, ikinci veliyi (eşini) ve öğretmenleri ekler; öğretmenin hangi
   çocukları göreceğini seçer. Hesap açma/silme sunucudaki "family" fonksiyonunda yapılır. */
// ---------------------------------------------------------------- veli: bize yazın (geri bildirim)

/* Veliden geri bildirim ve yazışma (velinin isteği, 2026-11-25: "velilerden feedback alabileceğimiz bir alan olsun,
   veliyle diyaloğa girebilelim; Haiku onları işlesin, bize aktarsın"). Yalnızca velide, Ayarlar'da "Bize yazın". Her velinin
   tek yazışması vardır (supabase/parent-feedback.sql). Saatlik görev velinin mesajını sınıflar, özetler ve "Telafio asistanı"
   adıyla kısa bir karşılık yazabilir; ekip (yönetici hesabı) aynı sayfada gelen kutusunu görür ve "Telafio ekibi" adıyla
   cevaplar. Çocuk ve öğretmen bu sayfayı görmez. */
const FB_CATS = { oneri: 'Öneri', sorun: 'Sorun', soru: 'Soru', tesekkur: 'Teşekkür', sikayet: 'Şikâyet', hesap: 'Hesap' };
/* Ekran görüntüsü şifrelemesi (velinin kararı, 2026-12-24: "screenshot'ları encrypt yapabiliyor muyuz? o şekilde tutsak";
   "bizim admin görecek bir tek"). Resim velinin tarayıcısında şifrelenir: her resme rastgele bir AES-GCM anahtarı, o da
   DESTEK_PUB ile (RSA-OAEP) sarılır. Dosya: "TLF1", sarılı anahtarın boyu (2 bayt), sarılı anahtar, 12 baytlık IV, şifreli
   resim. Özel anahtar yalnızca yöneticide durur (tools/destek-anahtar.mjs üretir; yönetici dosyayı panelde bir kez seçer,
   tarayıcı dışarı verilemez biçimde saklar). Veli, saatlik görev ve depoya erişen biri dosyayı açamaz. */
const DESTEK_PUB = { kty: 'RSA', n: '4MhK_1qFtR4ZArLir4JiFvYQDDktVkeZT1-PRVbqVS5w58bNHiARO5GScmIcn4N-Er9khTVuHWdvrVXTvV3_jgZvIfoSPl_zE44kgJcf5MCkv4beQJlTwzaM5YfrHHmi2keRB6FBoRzPLYwBHbRchpty7M2vnY_JMWsIkF83WC14Dr3xv0lKygJOEtYTtkJuSniG8tzJy8LsI7CHU53K8QmWPCggwFD2OhkAtKEdaZCP1iuC_Jst_35YmUGRvNlNE2n-ANXmWbCkmvyavISwTuerXJc278gF5w4RILSIW1YrUhuPAvtOLzZFkRjiGLigMRY8Pa-32UFqTLnEKqsUngtNWgWB_Tgwny5I_2umUqhkg-u3wiG20In4dKq0rAicsy-x3rsPl7_WRwJGn0RGkuLwpBaQf3ozU32qrH5BoFlUesWci7p4pT2zV-rP4ElSQi6zre7A_hGQs8jINZPMtOMd9iyUIMuOv7I_V04-OT2fSXYOCRyAWPuUQkO4ql0r', e: 'AQAB' };
const DESTEK_ALG = { name: 'RSA-OAEP', hash: 'SHA-256' };
async function destekEncrypt(blob, pubJwk = DESTEK_PUB) {
  const pub = await crypto.subtle.importKey('jwk', { ...pubJwk, alg: 'RSA-OAEP-256', ext: true }, DESTEK_ALG, false, ['encrypt']);
  const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt']);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const body = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, await blob.arrayBuffer()));
  const wrapped = new Uint8Array(await crypto.subtle.encrypt(DESTEK_ALG, pub, await crypto.subtle.exportKey('raw', key)));
  const out = new Uint8Array(6 + wrapped.length + 12 + body.length);
  out.set([84, 76, 70, 49, wrapped.length >> 8, wrapped.length & 255]);
  out.set(wrapped, 6); out.set(iv, 6 + wrapped.length); out.set(body, 18 + wrapped.length);
  return new Blob([out], { type: 'application/octet-stream' });
}
async function destekDecrypt(buf, priv) {
  const b = new Uint8Array(buf);
  if (b[0] !== 84 || b[1] !== 76 || b[2] !== 70 || b[3] !== 49) throw new Error('destek_format');
  const n = (b[4] << 8) | b[5];
  const raw = await crypto.subtle.decrypt(DESTEK_ALG, priv, b.slice(6, 6 + n));
  const key = await crypto.subtle.importKey('raw', raw, { name: 'AES-GCM' }, false, ['decrypt']);
  const img = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.slice(6 + n, 18 + n) }, key, b.slice(18 + n));
  return new Blob([img], { type: 'image/jpeg' });
}
// Yöneticinin özel anahtarı bu tarayıcıda (IndexedDB) dışarı verilemez biçimde durur.
const destekDb = () => new Promise((res, rej) => {
  const r = indexedDB.open('telafio-destek', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('k');
  r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
});
async function destekKey() {
  try {
    const db = await destekDb();
    return await new Promise((res) => { const q0 = db.transaction('k').objectStore('k').get('ozel'); q0.onsuccess = () => res(q0.result || null); q0.onerror = () => res(null); });
  } catch (e) { return null; }
}
/* Passphrase-locked copy of the private key in Supabase (owner's decision, 2026-12-24: "Parolayla kilitli";
   supabase/support-key.sql). The admin sets it up once (key file + passphrase); on any other device the passphrase
   alone unlocks it. The key is wrapped here in the browser (PBKDF2-SHA256 -> AES-GCM); the server never sees the
   passphrase or the plain key. */
const DESTEK_ITER = 600000;
const b64 = (u8) => btoa(String.fromCharCode(...u8));
const unb64 = (str) => Uint8Array.from(atob(str), (c) => c.charCodeAt(0));
async function destekPassKey(pass, salt, iterations) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(pass.normalize('NFKC')), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
async function destekWrap(jwkText, pass, iterations = DESTEK_ITER) {
  const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
  const body = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await destekPassKey(pass, salt, iterations), new TextEncoder().encode(jwkText));
  const out = new Uint8Array(body);
  let wrapped = '';
  for (let i = 0; i < out.length; i += 3000) wrapped += String.fromCharCode(...out.subarray(i, i + 3000));
  return { salt: b64(salt), iv: b64(iv), wrapped: btoa(wrapped), iterations };
}
async function destekUnwrap(rec, pass) {
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(rec.iv) }, await destekPassKey(pass, unb64(rec.salt), rec.iterations), unb64(rec.wrapped));
  return new TextDecoder().decode(plain);
}
async function destekKeyStore(jwk) {
  const key = await crypto.subtle.importKey('jwk', jwk, DESTEK_ALG, false, ['decrypt']);
  const db = await destekDb();
  await new Promise((res, rej) => { const tx = db.transaction('k', 'readwrite'); tx.objectStore('k').put(key, 'ozel'); tx.oncomplete = res; tx.onerror = () => rej(tx.error); });
  return key;
}
// Admin card: set the key up (file + passphrase), or unlock it on this browser with the passphrase.
async function destekKeyCard(done) {
  if (await destekKey()) return null;
  let rec = null;
  try { rec = (await sb.rpc('support_key_get')).data || null; } catch (e) { rec = null; }
  if (rec && rec.pub_n !== DESTEK_PUB.n) rec = null;
  const pass = h('input', { type: 'password', autocomplete: 'off', 'aria-label': 'Parola', placeholder: 'Parola' });
  if (rec) {
    const open = h('button', { type: 'button', class: 'primary block', onclick: async () => {
      open.disabled = true;
      try { await destekKeyStore(JSON.parse(await destekUnwrap(rec, pass.value))); toast('Ekran görüntüleri bu tarayıcıda açıldı.'); done(); }
      catch (e) { open.disabled = false; toast('Parola yanlış.'); }
    } }, 'Ekran görüntülerini aç');
    return h('section', { class: 'card stack fb-key', style: 'gap: 6px' },
      h('h2', {}, 'Ekran görüntüsü anahtarı'),
      h('p', { class: 'small muted' }, 'Velilerin gönderdiği ekran görüntüleri şifrelidir. Bu tarayıcıda görmek için parolanızı bir kez yazın.'),
      pass, open);
  }
  const pass2 = h('input', { type: 'password', autocomplete: 'off', 'aria-label': 'Parola (yeniden)', placeholder: 'Parola (yeniden)' });
  const pick = h('input', { type: 'file', accept: '.json,application/json', hidden: true, 'aria-label': 'Anahtar dosyası' });
  const pickBtn = h('button', { type: 'button', class: 'block', onclick: () => pick.click() }, 'Anahtar dosyasını seç');
  pick.addEventListener('change', () => { pickBtn.textContent = pick.files[0] ? t('Anahtar dosyası seçildi ✓') : t('Anahtar dosyasını seç'); });
  const save = h('button', { type: 'button', class: 'primary block', onclick: async () => {
    if (!pick.files[0]) return toast('Önce anahtar dosyasını seçin.');
    if (pass.value.length < 12) return toast('Parola en az 12 karakter olmalı.');
    if (pass.value !== pass2.value) return toast('İki parola aynı değil.');
    save.disabled = true;
    try {
      const text = await pick.files[0].text();
      const jwk = JSON.parse(text);
      if (jwk.n !== DESTEK_PUB.n || !jwk.d) throw new Error('destek_anahtar');
      const w = await destekWrap(JSON.stringify(jwk), pass.value);
      if ((await q(sb.rpc('support_key_set', { p_salt: w.salt, p_iv: w.iv, p_wrapped: w.wrapped, p_iterations: w.iterations, p_pub_n: jwk.n }))) !== true) throw new Error('yetki');
      await destekKeyStore(jwk);
      toast('Anahtar parolayla kilitlenip kaydedildi.');
      done();
    } catch (e) { save.disabled = false; toast(/destek_anahtar|JSON/.test(String(e.message || e)) ? 'Bu dosya ekran görüntülerinin anahtarı değil.' : 'Kaydedilemedi.'); }
  } }, 'Parolayla kilitle ve kaydet');
  return h('section', { class: 'card stack fb-key', style: 'gap: 6px' },
    h('h2', {}, 'Ekran görüntüsü anahtarı'),
    h('p', { class: 'small muted' }, 'Velilerin gönderdiği ekran görüntüleri şifrelidir. Bir kez kurun: bilgisayarınızdaki anahtar dosyasını seçin ve en az 12 karakterlik bir parola belirleyin. Anahtar parolanızla kilitlenip saklanır; sonra her cihazda yalnızca parolayı yazarsınız. Parolayı unutursanız anahtar dosyasıyla yeniden kurmanız gerekir.'),
    pickBtn, pick, pass, pass2, save);
}
const FB_ACTIONS = [['', 'Karar verilmedi'], ['yapilacak', 'Değişiklik gerekiyor'], ['yapildi', 'Yapıldı'], ['yok', 'Gerek yok']];
const fbWhen = (iso) => new Date(iso).toLocaleString(LOCALE, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
function feedbackCard() {
  const note = h('p', { class: 'small fb-new', hidden: true }, 'Yeni cevap var.');
  sb.rpc('feedback_unread').then(({ data }) => { if (data > 0) note.hidden = false; }, () => {});
  const box = h('section', { class: 'card stack fb-card', style: 'gap: 8px' },
    h('h2', {}, 'Bize yazın'),
    h('p', { class: 'small muted' }, 'Öneriniz, bir sorununuz ya da sorunuz mu var? Yazın; okuyup cevaplıyoruz.'),
    note,
    h('button', { class: 'block', onclick: () => { state.fbThread = null; go('feedback'); } }, 'Yazışmayı aç'));
  // Ekip hesabında (yönetici) aynı kart ekip panelini açar: velilerin yazdıkları ve "Kilidi aç" istekleri.
  sb.rpc('is_admin').then(({ data }) => {
    if (data !== true) return;
    Promise.all([sb.rpc('feedback_inbox'), sb.rpc('admin_reported_questions').then((x) => x, () => ({ data: [] }))]).then(([{ data: rows }, { data: asked }]) => {
      const n = (rows || []).filter((r) => r.waiting).length, nq = (asked || []).length;
      fill(box, h('h2', {}, 'Ekip paneli'),
        h('p', { class: 'small muted' }, 'Velilerin yazdıkları ve "Kilidi aç" istekleri.'),
        n ? h('p', { class: 'small fb-new' }, `${n} yazışma cevabınızı bekliyor.`) : null,
        nq ? h('p', { class: 'small fb-new' }, `${nq} soru kararınızı bekliyor.`) : null,
        h('button', { class: 'primary block', onclick: () => { state.fbThread = null; go('feedback'); } }, 'Paneli aç'));
    }, () => {});
  }, () => {});
  return box;
}
async function viewFeedback() {
  let admin = false;
  try { admin = (await sb.rpc('is_admin')).data === true; } catch (e) { admin = false; }
  if (admin && !state.fbThread) return feedbackInbox();
  const owner = admin ? state.fbThread.id : state.user.id;
  const rows = await q(sb.from('feedback_messages').select(admin ? 'id, sender, body, created_at, category, priority, summary, action, images, images_deleted_at' : 'id, sender, body, created_at, images, images_deleted_at')
    .eq('parent_id', owner).order('created_at'));
  // Ekip velinin mesajını kendi sınıflar ve değişiklik gerekip gerekmediğini işaretler (velinin isteği, 2026-11-25).
  const sortRow = (m) => {
    const cat = h('select', { 'aria-label': 'Sınıf' }, h('option', { value: '' }, 'Sınıf seç'),
      Object.entries(FB_CATS).map(([v, l]) => h('option', { value: v, selected: v === m.category || null }, l)));
    const act = h('select', { 'aria-label': 'Değişiklik gerekiyor mu' },
      FB_ACTIONS.map(([v, l]) => h('option', { value: v, selected: v === (m.action || '') || null }, l)));
    const save = async () => {
      try {
        if ((await q(sb.rpc('feedback_set', { msg: m.id, cat: cat.value, act: act.value }))) !== true) throw new Error('yetki');
        m.category = cat.value || m.category; m.action = act.value || null;
        toast('Kaydedildi.');
      } catch (e) { toast('Kaydedilemedi.'); }
    };
    cat.addEventListener('change', save); act.addEventListener('change', save);
    return h('div', { class: 'row fb-sort' }, cat, act);
  };
  if (admin) sb.rpc('feedback_team_seen', { parent: owner }).then(() => {}, () => {});
  else sb.rpc('feedback_mark_read').then(() => {}, () => {});
  const who = (m) => (m.sender === 'veli' ? (admin ? state.fbThread.name : 'Siz') : m.sender === 'ekip' ? 'Telafio ekibi' : 'Telafio asistanı');
  const mine = (m) => (admin ? m.sender === 'ekip' : m.sender === 'veli');
  const input = h('textarea', { id: 'fb-text', rows: 4, maxlength: 2000, 'aria-label': 'Mesaj', placeholder: admin ? 'Veliye cevabınız' : 'Mesajınız' });
  // Ekran görüntüsü (velinin isteği, 2026-12-24: "müşteri screenshot yükleyebilir mi sorun yaşarsa daha iyi anlamamız
  // için?"): veli mesajına en çok 3 resim ekler. Resim "destek" kovasına gider, saatlik görev özel bilgiyi karartır ve
  // soru cevaplanınca siler (supabase/feedback-images.sql). Ekip resim eklemez.
  const shots = [];
  const shotList = h('div', { class: 'row fb-shots', style: 'gap: 6px; flex-wrap: wrap' });
  const shotPick = h('input', { type: 'file', accept: 'image/*', multiple: true, hidden: true, 'aria-label': 'Ekran görüntüsü ekle' });
  const drawShots = () => {
    fill(shotList, shots.map((file, i) => h('span', { class: 'tag' }, h('span', { translate: 'no' }, file.name.length > 24 ? file.name.slice(0, 21) + '…' : file.name), ' ',
      h('button', { type: 'button', class: 'ghost small', 'aria-label': 'Çıkar', onclick: () => { shots.splice(i, 1); drawShots(); } }, '×'))));
    shotBtn.disabled = shots.length >= 3;
  };
  shotPick.addEventListener('change', () => {
    for (const file of shotPick.files) if (shots.length < 3 && /^image\//.test(file.type)) shots.push(file);
    if (shotPick.files.length && shots.length >= 3) toast('Bir mesaja en çok 3 ekran görüntüsü eklenir.');
    shotPick.value = '';
    drawShots();
  });
  const shotBtn = h('button', { type: 'button', class: 'block', onclick: () => shotPick.click() }, 'Ekran görüntüsü ekle');
  const shotBox = admin ? null : h('div', { class: 'stack', style: 'gap: 6px' }, shotBtn, shotPick, shotList,
    h('p', { class: 'small muted' }, '🔒 Ekran görüntüsü cihazınızda şifrelenip gönderilir; yalnızca ekibimiz açabilir, yapay zekâ görmez. Sorunuz cevaplanınca silinir. Yine de ad, okul numarası ya da yüz görünüyorsa göndermeden önce kesin ya da üstünü kapatın.'));
  const send = h('button', { class: 'primary block', onclick: async () => {
    const body = input.value.trim();
    if (!body) return shots.length ? toast('Ekran görüntüsünün yanına kısa bir açıklama yazın.') : undefined;
    send.disabled = true;
    try {
      const images = [];
      for (const file of admin ? [] : shots) {
        const blob = await destekEncrypt(await compressImage(file, 1600, 0.8));
        const path = [owner, crypto.randomUUID()].join('/') + '.bin';
        const { error } = await sb.storage.from('destek').upload(path, blob, { contentType: 'application/octet-stream' });
        if (error) throw error;
        images.push(path);
      }
      await q(sb.from('feedback_messages').insert(images.length ? { parent_id: owner, sender: 'veli', body, images } : { parent_id: owner, sender: admin ? 'ekip' : 'veli', body }));
      viewFeedback();
    } catch (e) {
      send.disabled = false;
      toast(/feedback_limit/.test(e.message || '') ? 'Bugün çok mesaj yazdınız; yarın yine yazabilirsiniz.' : 'Gönderilemedi; internetinizi kontrol edin.');
    }
  } }, 'Gönder');
  // Mesajın ekran görüntüleri. Dosya şifrelidir: veli yalnızca kaç tane eklediğini görür; yönetici, özel anahtarı bu
  // tarayıcıya yüklediyse resmi görür (dokununca tam boyu açılır). Silinmişse yalnızca not kalır.
  const privKey = admin ? await destekKey() : null;
  const shotsOf = (m) => {
    if (m.images_deleted_at) return h('p', { class: 'small muted' }, 'Ekran görüntüsü silindi (soru cevaplandı).');
    if (!m.images || !m.images.length) return null;
    if (!admin) return h('p', { class: 'small muted' }, `📎 ${m.images.length} ekran görüntüsü eklendi (şifreli; yalnızca ekibimiz açabilir).`);
    if (!privKey) return h('p', { class: 'small muted' }, `📎 ${m.images.length} ekran görüntüsü var. Görmek için aşağıdaki kutudan anahtarı açın.`);
    const box = h('div', { class: 'row fb-imgs', style: 'gap: 6px; flex-wrap: wrap' });
    m.images.forEach(async (p) => {
      try {
        const { data, error } = await sb.storage.from('destek').download(p);
        if (error) throw error;
        const url = URL.createObjectURL(await destekDecrypt(await data.arrayBuffer(), privKey));
        box.append(h('a', { href: url, target: '_blank', rel: 'noopener' }, h('img', { src: url, alt: 'Ekran görüntüsü' })));
      } catch (e) { box.append(h('span', { class: 'small muted' }, 'Ekran görüntüsü açılamadı.')); }
    });
    return box;
  };
  const keyBox = admin && !privKey && rows.some((m) => m.images && m.images.length) ? await destekKeyCard(() => viewFeedback()) : null;
  render(
    h('header', { class: 'stack', style: 'gap: 4px' },
      h('p', { class: 'label' }, admin ? 'Geri bildirim' : 'Bize yazın'),
      h('h1', admin ? { class: 'own-text' } : {}, admin ? state.fbThread.name : 'Yazışma'),
      admin ? null : h('p', { class: 'small muted' }, 'Mesajınızı önce Telafio asistanı (yapay zekâ) okur ve kısa bir karşılık yazabilir. Bütün mesajları ekibimiz okur ve buradan cevaplar.')),
    h('section', { class: 'stack fb-list', style: 'gap: 8px' },
      rows.length ? rows.map((m) => h('div', { class: 'fb-msg' + (mine(m) ? ' fb-mine' : '') },
        h('div', { class: 'spread small' }, h('b', {}, who(m)), h('span', { class: 'muted' }, fbWhen(m.created_at))),
        h('p', { class: 'fb-body own-text' }, m.body),
        shotsOf(m),
        admin && m.sender === 'veli' && (m.summary || m.priority === 1) ? h('p', { class: 'small muted' },
          [m.priority === 1 ? t('Acil') : null, m.summary].filter(Boolean).join(' · ')) : null,
        admin && m.sender === 'veli' ? sortRow(m) : null))
        : h('p', { class: 'muted' }, admin ? 'Henüz mesaj yok.' : 'Henüz mesaj yok. İlk mesajınızı yazın.')),
    keyBox,
    h('section', { class: 'card stack', style: 'gap: 8px' }, input, shotBox, send),
    admin ? h('button', { class: 'block', onclick: () => { state.fbThread = null; viewFeedback(); } }, 'Gelen kutusu') : null);
}
// Ekibin gelen kutusu: cevap bekleyenler ve acil olanlar önce.
async function feedbackInbox() {
  const [rows, asks, todo, invites, books, reported] = await Promise.all([
    q(sb.rpc('feedback_inbox')).then((x) => x || []),
    sb.rpc('admin_unlock_requests').then(({ data }) => data || [], () => []),
    sb.rpc('feedback_todo').then(({ data }) => data || [], () => []),
    sb.rpc('admin_invites').then(({ data }) => data || [], () => []),
    sb.rpc('admin_books').then(({ data }) => data || [], () => []),
    sb.rpc('admin_reported_questions').then(({ data }) => data || [], () => []),
  ]);
  // Üçüncü kez bildirilen sorular (velinin isteği, 2026-12-24: ilk bildirime saatlik görev, ikincisine başka bir model
  // bakar; "yine sorun bildirilirse bizim adminin haberi olsun, o baksın soruya"). Soru kapalıdır; karar burada verilir.
  const decide = async (x, open) => {
    const sure = await askDialog({
      title: open ? 'Soru yeniden açılsın mı?' : 'Soru kapalı kalsın mı?',
      text: open ? 'Soru doğru sayılır ve çocuklara yeniden sorulur. Yine bildirilirse yine size gelir.' : 'Soru hatalı sayılır ve bir daha sorulmaz.',
      actions: [{ label: open ? 'Evet, aç' : 'Evet, kapalı kalsın', value: true, cls: 'block' }, { label: 'Vazgeç', value: false, cls: 'block' }],
      cancel: false,
    });
    if (!sure) return;
    try {
      if ((await q(sb.rpc('admin_question_decide', { qid: x.question_id, open }))) !== true) throw new Error('yetki');
      toast(open ? 'Soru yeniden açıldı.' : 'Soru kapalı kalacak.');
      feedbackInbox();
    } catch (e) { toast('Kaydedilemedi.'); }
  };
  const kindName = (k) => t((FEEDBACK_KINDS.find(([v]) => v === k) || [k, k])[1]);
  const verdictName = { soru_dogru: 'doğru bulundu', soru_hatali: 'hatalı bulundu', not_alindi: 'not alındı' };
  const reportedBox = reported.length ? h('section', { class: 'card stack fb-reported', style: 'gap: 8px' },
    h('h2', {}, 'Kararınızı bekleyen sorular'),
    h('p', { class: 'small muted' }, 'Bu sorular iki kez kontrol edilip açıldı, sonra yeniden bildirildi. Şu an kapalılar. Soruya bakın ve karar verin.'),
    reported.map((x) => h('div', { class: 'stack', style: 'gap: 6px; padding-top: 8px; border-top: 1px solid var(--rule)' },
      h('p', { class: 'small muted', translate: 'no' }, [x.curriculum, x.grade != null ? `${x.grade}` : null, x.subject, x.topic].filter(Boolean).join(' · ')),
      h('p', { class: 'own-text', translate: 'no', style: 'white-space: pre-wrap' }, x.stem),
      x.has_image ? h('p', { class: 'small muted' }, 'Bu sorunun resmi var; resim burada gösterilmez.') : null,
      h('div', { class: 'stack small', translate: 'no', style: 'gap: 2px' }, Object.entries(x.choices || {}).map(([k, v]) =>
        h('div', k === x.answer ? { style: 'font-weight: 600' } : {}, `${k === x.answer ? '✓ ' : ''}${k}) ${v}`))),
      x.solution ? h('p', { class: 'small muted own-text', translate: 'no', style: 'white-space: pre-wrap' }, x.solution) : null,
      h('div', { class: 'stack small', style: 'gap: 4px' }, (x.reports || []).map((f) => h('div', {},
        h('b', { class: 'num' }, `${f.round}. `), kindName(f.kind),
        f.waiting ? h('span', { class: 'tag amber' }, 'Sizi bekliyor') : f.verdict ? h('span', { class: 'muted' }, ' · ', t(verdictName[f.verdict] || f.verdict)) : null,
        f.checked_model ? h('span', { class: 'muted', translate: 'no' }, ` · ${f.checked_model}`) : null,
        h('span', { class: 'muted' }, ` · ${fbWhen(f.created_at)}`),
        f.note ? h('div', { class: 'own-text', translate: 'no' }, `“${f.note}”`) : null))),
      h('div', { class: 'row', style: 'gap: 6px; flex-wrap: wrap' },
        h('button', { class: 'small', onclick: () => decide(x, true) }, 'Soru doğru, aç'),
        h('button', { class: 'small', onclick: () => decide(x, false) }, 'Hatalı, kapalı kalsın'))))) : null;
  // Kitap kataloğu (velinin isteği, 2026-11-30: "kitapları ve sorularını tutmalıyız, verify ettik mi aynı soruları
  // sorarız"): bir kitabın soruları bir kez yazılır, sonraki çocuklara aynıları verilir. Ekip soruları okur ve onaylar.
  const bookBox = books.length ? h('section', { class: 'card stack fb-books', style: 'gap: 8px' },
    h('h2', {}, 'Kitaplar'),
    h('p', { class: 'small muted' }, 'Çocukların yüklediği kitaplar. Bir kitabın soruları bir kez yazılır; aynı kitabı yükleyen sonraki çocuk aynı soruları alır. Soruları okuyup onaylayın.'),
    books.map((b) => {
      const list = h('div', { class: 'stack fb-book-qs', style: 'gap: 6px', hidden: true });
      const open = h('button', { class: 'ghost small', onclick: async () => {
        if (!list.hidden) { list.hidden = true; return; }
        list.hidden = false;
        if (list.childElementCount) return;
        const rows = (await sb.rpc('admin_book_questions', { cat: b.id })).data || [];
        fill(list, rows.map((x) => h('div', { class: 'small' + (x.active ? '' : ' muted') },
          h('b', {}, `${x.seq}. `), x.stem, x.active ? null : h('span', { class: 'tag red' }, 'Kapalı'),
          h('div', { class: 'muted' }, Object.entries(x.choices || {}).map(([k, v]) => `${k === x.answer ? '✓ ' : ''}${k}) ${v}`).join('   ')))));
      } }, 'Soruları göster');
      return h('div', { class: 'stack', style: 'gap: 4px; padding-top: 8px; border-top: 1px solid var(--rule)' },
        h('div', { class: 'spread' }, h('b', { class: 'own-text' }, b.title),
          h('span', { class: 'tag ' + (b.verified ? 'green' : 'amber') }, b.verified ? 'Onaylandı' : 'Onay bekliyor')),
        h('p', { class: 'small muted num' }, [`${b.questions} soru`, `${b.children} çocuk`, b.closed ? `${b.closed} kapalı soru` : null,
          b.reports ? `${b.reports} bildirim` : null, b.complete ? null : t('kitabın sonu eksik')].filter(Boolean).join(' · ')),
        h('div', { class: 'row', style: 'gap: 6px; flex-wrap: wrap' }, open,
          h('button', { class: 'ghost small', onclick: async () => {
            try {
              if ((await q(sb.rpc('admin_book_verify', { cat: b.id, ok: !b.verified }))) !== true) throw new Error('yetki');
              feedbackInbox();
            } catch (e) { toast('Kaydedilemedi.'); }
          } }, b.verified ? 'Onayı geri al' : 'Onayla')),
        list);
    })) : null;
  // Davet kodları (velinin isteği, 2026-11-30: kayıt davet koduyla, sınırlı sayıda aile). Ekip kod açar, sayısını değiştirir,
  // kapatır; kayıt bağlantısı kodu kendiliğinden doldurur.
  const invCode = h('input', { 'aria-label': 'Yeni davet kodu', placeholder: 'Örn. VELI30', maxlength: 20, style: 'flex: 1; min-width: 120px' });
  const invUses = h('input', { 'aria-label': 'Kaç aile', type: 'number', min: 1, max: 10000, value: 30, inputmode: 'numeric', style: 'width: 84px' });
  // Kodun müfredatı: kayıt olan aile o ülkenin / eyaletin konularını görür (supabase/curricula.sql). Sonradan değişmez.
  const invCur = h('select', { 'aria-label': 'Müfredat', translate: 'no', style: 'min-width: 120px' },
    CURRICULA_OPEN.map(([id, name]) => h('option', { value: id }, name)));
  const curName = (id) => (CURRICULA_OPEN.find((o) => o[0] === id) || [id, id])[1];
  const invSave = async (c, cur, uses, memo, active) => {
    try {
      if ((await q(sb.rpc('admin_invite_save', { c, cur, uses, memo, is_active: active }))) !== true) throw new Error('yetki');
      feedbackInbox();
    } catch (e) { toast(/invite_code_format/.test(e.message || '') ? 'Kod 4-20 harf ya da rakam olmalı.' : /invite_curriculum/.test(e.message || '') ? 'Bu müfredat henüz kayda açık değil.' : 'Kaydedilemedi.'); }
  };
  const inviteLink = (c) => `${location.origin}${location.pathname}?kod=${c}`;
  const inviteBox = h('section', { class: 'card stack fb-invites', style: 'gap: 8px' },
    h('h2', {}, 'Davet kodları'),
    h('p', { class: 'small muted' }, 'Yeni veliler bu kodlarla kendi hesabını açar. Kod dolunca kayıt kapanır. Bağlantıyı gönderirseniz kod kendiliğinden yazılır.'),
    invites.map((i) => h('div', { class: 'stack', style: 'gap: 4px; padding-top: 8px; border-top: 1px solid var(--rule)' },
      h('div', { class: 'spread' }, h('span', {}, h('b', { class: 'num' }, i.code), ' ', h('span', { class: 'small muted', translate: 'no' }, curName(i.curriculum))),
        h('span', { class: 'tag ' + (!i.active ? 'red' : i.used >= i.max_uses ? 'amber' : 'green') }, !i.active ? 'Kapalı' : i.used >= i.max_uses ? 'Doldu' : 'Açık')),
      h('p', { class: 'small muted num' }, `${i.max_uses} aileden ${i.used} tanesi kayıt oldu`),
      h('div', { class: 'row', style: 'gap: 6px; flex-wrap: wrap' },
        h('button', { class: 'ghost small', onclick: async () => {
          try { await navigator.clipboard.writeText(inviteLink(i.code)); toast('Bağlantı kopyalandı.'); } catch (e) { toast(inviteLink(i.code)); }
        } }, 'Bağlantıyı kopyala'),
        h('button', { class: 'ghost small', onclick: () => invSave(i.code, i.curriculum, i.max_uses, i.note, !i.active) }, i.active ? 'Kapat' : 'Yeniden aç'),
        h('button', { class: 'ghost small', onclick: () => invSave(i.code, i.curriculum, i.max_uses + 10, i.note, i.active) }, '10 yer ekle')))),
    h('div', { class: 'row fb-invite-new' }, invCode, invCur, invUses,
      h('button', { class: 'block', onclick: () => invSave(invCode.value, invCur.value, Math.round(+invUses.value || 0), null, true) }, 'Kod aç')));
  render(
    h('header', { class: 'stack', style: 'gap: 4px' },
      h('p', { class: 'label' }, 'Ekip'),
      h('h1', {}, 'Ekip paneli'),
      h('p', { class: 'small muted' }, 'Velilerin yazdıkları. Basit soruları asistan cevaplar; "Cevap bekliyor" yazanlar sizi bekler. Cevabınız veliye "Telafio ekibi" adıyla gider.')),
    asks.length ? h('section', { class: 'card stack fb-asks', style: 'gap: 6px' },
      h('h2', {}, '"Kilidi aç" istekleri'),
      asks.map((a) => h('div', { class: 'spread small' }, h('b', { class: 'own-text' }, a.name), h('span', { class: 'muted' }, fbWhen(a.created_at)))),
      h('p', { class: 'small muted' }, 'Bu veliler aile planını istedi. Ödeme adımı için kendileriyle iletişime geçin.')) : null,
    todo.length ? h('section', { class: 'card stack fb-todo', style: 'gap: 6px' },
      h('h2', {}, 'Yapılacaklar'),
      h('p', { class: 'small muted' }, '"Değişiklik gerekiyor" diye işaretlediğiniz mesajlar. Yapılınca yazışmada "Yapıldı" seçin.'),
      todo.map((x) => h('button', { class: 'ghost fb-row', style: 'text-align: left', onclick: () => { state.fbThread = { id: x.parent_id, name: x.name }; viewFeedback(); } },
        h('span', { class: 'small own-text' }, [FB_CATS[x.category] && t(FB_CATS[x.category]), x.text].filter(Boolean).join(' · ')),
        h('span', { class: 'small muted own-text' }, ` · ${x.name} · ${fbWhen(x.created_at)}`)))) : null,
    reportedBox,
    await destekKeyCard(() => feedbackInbox()),
    inviteBox,
    bookBox,
    h('h2', {}, 'Geri bildirimler'),
    rows.length ? h('section', { class: 'stack', style: 'gap: 8px' }, rows.map((r) =>
      h('button', { class: 'card stack fb-row', style: 'gap: 4px; text-align: left', onclick: () => { state.fbThread = { id: r.parent_id, name: r.name }; viewFeedback(); } },
        h('div', { class: 'spread' }, h('b', { class: 'own-text' }, r.name),
          h('span', { class: 'row', style: 'gap: 6px' },
            r.priority === 1 && r.unseen ? h('span', { class: 'tag red' }, 'Acil') : null,
            r.waiting ? h('span', { class: 'tag amber' }, 'Cevap bekliyor')
              : h('span', { class: 'tag green' }, r.answered_by === 'ekip' ? 'Cevaplandı' : 'Asistan cevapladı'))),
        h('p', { class: 'small own-text' }, [FB_CATS[r.category] && t(FB_CATS[r.category]), r.summary || r.last_text].filter(Boolean).join(' · ')),
        h('p', { class: 'small muted' }, `${fbWhen(r.last_at)} · ${r.messages} mesaj`))))
      : h('p', { class: 'muted' }, 'Henüz geri bildirim yok.'),
    h('button', { class: 'block', onclick: () => { state.fbThread = { id: state.user.id, name: state.profile.display_name }; viewFeedback(); } }, 'Kendi yazışmam'));
}

function familySection() {
  const box = h('section', { class: 'stack' }, h('h2', {}, 'Aile'), h('p', { class: 'small muted' }, 'Yükleniyor…'));
  const reload = async () => {
    await loadStudents();
    if (state.tab === 'settings') viewSettings();
  };
  familyCall({ action: 'list' }).then(({ members, me }) => {
    const kids = members.filter((m) => m.role === 'student').sort((a, b) => a.display_name.localeCompare(b.display_name, 'tr'));
    const parents = members.filter((m) => m.role === 'parent');
    const teachers = members.filter((m) => m.role === 'teacher');
    const kidName = (id) => kids.find((k) => k.id === id)?.display_name || '';

    const person = (m, extra) => h('div', { class: 'member' },
      h('div', { class: 'stack', style: 'gap: 0; min-width: 0' },
        // Ad, "(sen)" ve sınıf ayrı parçalar: ad olduğu gibi kalır, öbürleri İngilizce katmanda ayrı ayrı çevrilir.
        h('b', {}, h('span', { translate: 'no' }, m.display_name), m.id === me ? ' (sen)' : null, m.grade != null ? (m.grade === 0 ? ' · Anaokulu' : ` · ${m.grade}. sınıf`) : null,
          m.role === 'teacher' ? ` · ${m.subjects ? m.subjects.map((s) => SUBJECTS[s]?.name).join(', ') : 'bütün dersler'}` : null),
        h('span', { class: 'small muted', style: 'overflow-wrap: anywhere' }, m.email)),
      extra || null);

    // Çocuk silme: adını yazarak onaylanır.
    const deleteControl = (kid) => {
      const confirmBox = h('div', { class: 'stack', hidden: true },
        h('p', { class: 'small error' }, `${kid.display_name} ve bütün verisi (denemeler, cevaplar, fotoğraflar) kalıcı olarak silinecek. Geri alınamaz.`));
      const input = h('input', { id: 'confirm-' + kid.id, placeholder: `Onay için “${kid.display_name}” yaz` });
      const go = h('button', { class: 'danger', disabled: true, onclick: async () => {
        go.disabled = true;
        try {
          await familyCall({ action: 'delete_child', student_id: kid.id });
          toast(`${kid.display_name} silindi.`);
          if (state.student?.id === kid.id) state.student = null;
          await reload();
        } catch (e) { toast(e.message); go.disabled = false; }
      } }, 'Kalıcı olarak sil');
      input.addEventListener('input', () => { go.disabled = input.value.trim() !== kid.display_name; });
      confirmBox.append(input, go);
      return [h('button', { class: 'ghost small danger', onclick: () => { confirmBox.hidden = !confirmBox.hidden; } }, 'Sil'), confirmBox];
    };

    // Kelime kahramanının görünüşü: İngilizce ya da Klavye açık her çocuk için (ikisi de kahramanı büyütür); açılınca yüklenir.
    const heroDetails = (kid) => {
      const st = state.students.find((x) => x.id === kid.id) || kid;
      if (!(wordsPerDay(st) > 0 || typingPerDay(st) > 0 || feedOn(st))) return null;
      let opened = false;
      return h('details', { class: 'hero-edit', ontoggle: (e) => {
        if (!e.currentTarget.open || opened) return;
        opened = true;
        e.currentTarget.append(heroEditor(kid));
      } }, h('summary', {}, '🦸 Kelime kahramanı'));
    };

    // Öğretmenin gördüğü çocuklar: onay kutularıyla.
    const teacherControl = (t) => {
      const boxes = kids.map((k) => h('label', { class: 'row small' },
        h('input', { type: 'checkbox', value: k.id, checked: t.student_ids?.includes(k.id) || null }), k.display_name));
      const subjectBoxes = subjectChecklist(t.subjects);
      const save = h('button', { class: 'small', onclick: async () => {
        save.disabled = true;
        const ids = boxes.map((b) => b.querySelector('input')).filter((i) => i.checked).map((i) => i.value);
        try {
          await familyCall({ action: 'set_teacher_students', teacher_id: t.id, student_ids: ids, subjects: subjectBoxes.selected() });
          toast(ids.length ? 'Öğretmenin erişimi güncellendi.' : 'Öğretmenin erişimi kaldırıldı.');
          viewSettings();
        } catch (e) { toast(e.message); save.disabled = false; }
      } }, 'Kaydet');
      return h('div', { class: 'stack', style: 'gap: 6px' },
        h('span', { class: 'small muted' }, 'Görebildiği çocuklar:'), h('div', { class: 'row' }, boxes),
        h('span', { class: 'small muted' }, 'Görebildiği dersler:'), subjectBoxes.el, save);
    };

    const addForm = (kind) => {
      const name = h('input', { id: `${kind}-name`, placeholder: 'Adı' });
      const email = h('input', { id: `${kind}-email`, type: 'email', inputmode: 'email', placeholder: 'Giriş e-postası' });
      const password = h('input', { id: `${kind}-password`, type: 'text', autocomplete: 'off', placeholder: 'Şifre (en az 6 karakter)' });
      const grade = h('select', { id: `${kind}-grade` }, gradeChoices(studentCurriculum(state.profile)).map((g) => h('option', { value: g, selected: g === 8 }, gradeName(g))));
      const kidBoxes = kids.map((k) => h('label', { class: 'row small' }, h('input', { type: 'checkbox', value: k.id }), k.display_name));
      const subjectBoxes = subjectChecklist(null);
      const msg = h('p', { class: 'small', hidden: true });
      const submit = h('button', { class: 'primary block', onclick: async () => {
        submit.disabled = true;
        msg.hidden = true;
        const body = { action: { child: 'add_child', parent: 'add_parent', teacher: 'add_teacher' }[kind],
          name: name.value, email: email.value, password: password.value };
        if (kind === 'child') body.grade = +grade.value;
        if (kind === 'teacher') {
          body.student_ids = kidBoxes.map((b) => b.querySelector('input')).filter((i) => i.checked).map((i) => i.value);
          body.subjects = subjectBoxes.selected();
        }
        try {
          const res = await familyCall(body);
          toast(kind === 'teacher' && res.existing ? 'Öğretmenin mevcut hesabı bağlandı.' : 'Eklendi. Giriş bilgilerini kendisine iletin.');
          await reload();
        } catch (e) {
          msg.className = 'small error'; msg.textContent = e.message; msg.hidden = false; submit.disabled = false;
        }
      } }, { child: 'Çocuğu ekle', parent: 'Veliyi ekle', teacher: 'Öğretmeni ekle' }[kind]);
      return h('details', { class: 'card' },
        h('summary', {}, h('b', {}, { child: '+ Çocuk ekle', parent: '+ Veli ekle (eş)', teacher: '+ Öğretmen ekle' }[kind])),
        h('div', { class: 'stack', style: 'margin-top: 12px' },
          kind === 'child' ? h('p', { class: 'small muted' }, 'Çocuğun e-postası yoksa kendi adresinize + ekleyerek bir giriş adresi yazabilirsiniz, örneğin ad+cocuk@hotmail.com. E-postalar size gelir.') : null,
          kind === 'teacher' ? h('p', { class: 'small muted' }, 'Öğretmen sadece seçtiğiniz çocukları ve dersleri görür, hiçbir şeyi değiştiremez. Öğretmenin bu uygulamada hesabı varsa şifre boş kalabilir.') : null,
          h('label', { class: 'field' }, 'Ad', name),
          h('label', { class: 'field' }, 'E-posta', email),
          h('label', { class: 'field' }, 'Şifre', password),
          kind === 'child' ? h('label', { class: 'field' }, 'Sınıfı', grade) : null,
          kind === 'teacher' ? h('div', { class: 'stack', style: 'gap: 6px' }, h('span', { class: 'small' }, 'Görebileceği çocuklar'), h('div', { class: 'row' }, kidBoxes)) : null,
          kind === 'teacher' ? h('div', { class: 'stack', style: 'gap: 6px' }, h('span', { class: 'small' }, 'Görebileceği dersler'), subjectBoxes.el) : null,
          msg, submit));
    };

    fill(box,
      h('h2', {}, 'Aile'),
      h('div', { class: 'card' },
        h('p', { class: 'label' }, 'Çocuklar'),
        kids.length ? kids.map((k) => {
          const [delBtn, delBox] = deleteControl(k);
          return h('div', { class: 'stack', style: 'gap: 6px' }, person(k, delBtn), delBox, heroDetails(k));
        }) : h('p', { class: 'small muted' }, 'Henüz çocuk eklenmedi.'),
        h('p', { class: 'label', style: 'margin-top: 8px' }, 'Veliler'),
        parents.map((m) => person(m)),
        teachers.length ? [h('p', { class: 'label', style: 'margin-top: 8px' }, 'Öğretmenler'),
          teachers.map((t) => h('div', { class: 'stack', style: 'gap: 6px' }, person(t), teacherControl(t)))] : null),
      addForm('child'),
      kids.length ? addForm('parent') : null,
      kids.length ? addForm('teacher') : null);
  }).catch((e) => fill(box, h('h2', {}, 'Aile'), h('p', { class: 'error small' }, e.message)));
  return box;
}

// "Hesabımı sil" (velinin isteği, 2026-12-16): Ayarlar'ın en altında, kapalı durur. Açılınca sunucudan hangi çocukların
// silineceği, hangilerinin öbür velide kalacağı gelir; veli listeyi görür, şifresini yazar ve onaylar. Silme işini
// aile işlevi yapar (family, delete_account); liste arada değiştiyse sunucu silmez.
function deleteAccountSection() {
  const body = h('div', { class: 'stack', style: 'gap: 10px; margin-top: 12px' });
  const paint = async () => {
    fill(body, h('p', { class: 'small muted' }, 'Yükleniyor…'));
    let plan;
    try { plan = await familyCall({ action: 'account_plan' }); } catch (e) { fill(body, h('p', { class: 'error small' }, e.message)); return; }
    if (plan.team) { fill(body, h('p', { class: 'small muted' }, 'Bu bir ekip hesabı; buradan silinemez.')); return; }
    const names = (list) => h('ul', { class: 'small', translate: 'no' }, list.map((c) => h('li', {}, c.name)));
    const pass = h('input', { id: 'del-password', type: 'password', autocomplete: 'current-password' });
    const ok = h('input', { id: 'del-ok', type: 'checkbox' });
    const msg = h('p', { class: 'error small', role: 'alert', hidden: true });
    const go = h('button', { class: 'danger block', type: 'submit', disabled: true }, 'Hesabımı kalıcı olarak sil');
    const ready = () => { go.disabled = !(ok.checked && pass.value); };
    pass.addEventListener('input', ready);
    ok.addEventListener('change', ready);
    fill(body,
      h('p', { class: 'small' }, 'Hesabınız, mesajlarınız ve yüklediğiniz kitap sayfaları silinir. Geri alınamaz.'),
      plan.deleted.length ? [h('p', { class: 'small error' }, 'Başka velisi olmayan bu çocukların hesapları, çalışmaları ve fotoğrafları da silinir:'), names(plan.deleted)] : null,
      plan.kept.length ? [h('p', { class: 'small' }, 'Bu çocuklar silinmez, öbür velide kalır:'), names(plan.kept)] : null,
      h('p', { class: 'small muted' }, 'Yedeklerdeki kopyalar en geç 30 gün içinde silinir.'),
      h('form', { class: 'stack', style: 'gap: 10px', onsubmit: async (e) => {
        e.preventDefault();
        if (go.disabled) return;
        go.disabled = true; pass.disabled = true; ok.disabled = true; msg.hidden = true;
        go.textContent = t('Siliniyor… Sayfayı kapatmayın.');
        try {
          await familyCall({ action: 'delete_account', password: pass.value, expected: plan.deleted.map((c) => c.id) });
        } catch (err) {
          msg.textContent = t(err.message); msg.hidden = false;
          go.textContent = t('Hesabımı kalıcı olarak sil');
          pass.disabled = false; ok.disabled = false; pass.value = '';
          ready();
          return;
        }
        await signOut();
        toast('Hesabınız silindi.');
      } },
      h('label', { class: 'field' }, 'Şifreniz', pass),
      h('label', { class: 'row small su-ok', for: 'del-ok' }, ok, h('span', {}, 'Silinen bilgilerin geri getirilemeyeceğini anladım.')),
      msg, go));
  };
  let opened = false;
  return h('details', { class: 'card', id: 'del-account', ontoggle: (e) => {
    if (!e.currentTarget.open || opened) return;
    opened = true;
    paint();
  } }, h('summary', {}, 'Hesabımı sil'), body);
}

// Velinin Günlük planındaki tatil satırı: tatilde günlük soru kaç kat (aynı, 1,5, 2, 3 kat), yaklaşan tatiller (Türkiye
// takvimi ve velinin ekledikleri), velinin kendi tatil günlerini eklemesi ve silmesi. Kaydet düğmesiyle kaydedilir.
function holidaySetting(p) {
  const sel = h('select', { 'aria-label': 'Tatilde günlük soru' },
    HOLIDAY_FACTORS.map((f) => h('option', { value: String(f) }, f === 1 ? 'Aynı kalsın' : f === 2 ? '2 kat (önerilen)' : trEn(`${fmtFactor(f)} kat`, `${fmtFactor(f)}×`))));
  let custom = [];
  const from = h('input', { type: 'date', 'aria-label': 'Tatilin ilk günü' }), to = h('input', { type: 'date', 'aria-label': 'Tatilin son günü' });
  const list = h('div', { class: 'stack', style: 'gap: 2px' });
  const range = (x) => (x.from === x.to ? fmtDate(x.from) : `${fmtDate(x.from)} – ${fmtDate(x.to)}`);
  const paintList = () => {
    const today = localDate(), school = holidayList({ ...p, holidays: [] }).filter((x) => x.to >= today);
    fill(list,
      school.map((x) => h('p', { class: 'small' }, `📅 ${x.name}: ${range(x)}` + (x.from <= today ? ' · şimdi' : ''))),
      custom.filter((x) => x.to >= today).map((x) => h('div', { class: 'spread small' }, h('span', {}, `🏖️ Eklediğiniz tatil: ${range(x)}` + (x.from <= today ? ' · şimdi' : '')),
        h('button', { class: 'ghost small', onclick: () => { custom = custom.filter((y) => y !== x); paintList(); } }, 'Sil'))),
      !school.length && !custom.some((x) => x.to >= today) ? h('p', { class: 'small muted' }, 'Yaklaşan tatil yok.') : null);
  };
  const paint = () => {
    sel.value = String(holidayFactor(p));
    custom = Array.isArray(p.holidays) ? p.holidays.filter((x) => x && holidayDay(x.from) && holidayDay(x.to)) : [];
    paintList();
  };
  const add = h('button', { class: 'small', onclick: () => {
    if (!from.value || !to.value || from.value > to.value) return toast('Tatilin ilk ve son gününü seç.');
    if (custom.length >= 30) return toast('En fazla 30 tatil eklenebilir.');
    custom.push({ from: from.value, to: to.value });
    from.value = '';
    to.value = '';
    paintList();
  } }, 'Ekle');
  paint();
  const row = h('div', { class: 'stack', style: 'gap: 6px; padding: 10px 0 4px; border-top: 1px solid var(--rule)' },
    h('div', { class: 'spread' }, h('label', {}, h('b', {}, 'Tatilde günlük soru')), sel),
    h('p', { class: 'small muted' }, !isTrStudent(p)
      ? 'Okul tatili günlerinde her dersin sayısı bu kadar katlanır (ders başına en fazla 60). Okul takviminiz bölgeye göre değiştiği için tatil günlerini siz ekleyin.'
      : 'Okul tatili günlerinde her dersin sayısı bu kadar katlanır (ders başına en fazla 60). MEB takvimindeki tatiller hazır; başka günler de ekleyebilirsiniz.'),
    list,
    h('div', { class: 'row small', style: 'gap: 6px; flex-wrap: wrap' }, from, h('span', {}, '–'), to, add));
  row.value = () => {
    const upd = {}, f = Number(sel.value);
    if (f !== holidayFactor(p) || (p.holiday_factor == null && f !== 2)) upd.holiday_factor = f;
    const was = JSON.stringify(Array.isArray(p.holidays) ? p.holidays : []);
    if (JSON.stringify(custom) !== was) upd.holidays = custom.length ? custom : null;
    return upd;
  };
  row.show = paint;
  return row;
}

// ---------------------------------------------------------------- sorular (veli ve öğretmen)

/* Öğrencinin çözdüğü her soru: denemelerdeki sorular (görsel, cevabı, teşhis, kendi gerekçesi)
   ve tekrar soruları (metin, şıklar, seçimi, emin olma, süre). Öğretmen sadece kendi derslerini görür. */
/* Kim çözüyor (velinin isteği, 2026-11-16: "Veli mi öğrenci mi, sonra datalar bozulmasın"): velinin ya da öğretmenin
   ekranındaki "öğrenci çözer" kartlarında (Birlikte çöz, benzer sorular) şıkka ilk dokunuşta sorulur. Öğrenci çözerse cevap
   onun adına kaydedilir; veli ya da öğretmen kendisi denerse hiçbir şey kaydedilmez (hata tekrarı açılmaz, "birlikte
   bakıldı" işaretlenmez). Seçim o öğrenci için bu oturumda hatırlanır; kartın üstünde görünür, "Değiştir" ile yeniden sorulur. */
const solverWho = () => (state.solver?.sid === sid() ? state.solver.who : null);
const solverAdult = () => (state.profile?.role === 'teacher' ? 'teacher' : 'parent');
async function solverAsk() {
  const name = state.student?.display_name || 'öğrenci', teacher = solverAdult() === 'teacher';
  const who = await askDialog({
    title: 'Bu soruyu kim çözüyor?',
    text: `Öğrenci çözerse cevap ${name} adına kaydedilir. ` + (teacher ? 'Öğretmen kendisi deniyorsa hiçbir şey kaydedilmez.' : 'Veli kendisi deniyorsa hiçbir şey kaydedilmez.'),
    actions: [{ label: `Öğrenci (${name}) çözüyor`, value: 'student', cls: 'primary block' },
      { label: teacher ? 'Öğretmen deniyor (kaydedilmez)' : 'Veli deniyor (kaydedilmez)', value: 'adult', cls: 'block' }],
  });
  if (!who) return null;
  state.solver = { sid: sid(), who };
  window.dispatchEvent(new Event('defter-solver'));
  return who;
}
const solverPick = async () => solverWho() || solverAsk();
// Kartın üstündeki satır: kim çözüyor, "Değiştir".
function solverLine() {
  const el = h('p', { class: 'small muted solver-line' });
  const paint = () => {
    if (el.dataset.drawn && !el.isConnected) return window.removeEventListener('defter-solver', paint);
    el.dataset.drawn = '1';
    const w = solverWho(), name = state.student?.display_name || 'öğrenci', teacher = solverAdult() === 'teacher';
    fill(el, w === 'student' ? `✍️ Çözen: öğrenci (${name}). Cevap kaydedilir. `
      : w === 'adult' ? (teacher ? '👀 Çözen: öğretmen. Cevap kaydedilmez. ' : '👀 Çözen: veli. Cevap kaydedilmez. ')
        : '✍️ Şıkka dokununca kimin çözdüğünü soracağım.',
    w ? h('button', { class: 'ghost small', onclick: () => solverAsk() }, 'Değiştir') : null);
  };
  paint();
  window.addEventListener('defter-solver', paint);
  return el;
}

/* Benzer sorularla deneme paneli (veli): yanlış sorunun kartının altında açılır (similarPick). Sorular sırayla gelir; çocuk
   velinin ekranında cevaplar, doğru ya da yanlış ve çözüm hemen görünür. Cevaplar çocuğun adına 'check' tarzıyla kaydedilir:
   soru görülmüş sayılır (kendi tekrarlarında bir daha gelmez), günlük plana sayılmaz. Yanlış yapılan benzer soru hata
   tekrarına girer. Sonunda kaç doğru yaptığı yazar; onDone({ right, total }) çağrılır. Veli kendisi denediyse (solverPick)
   hiçbir şey kaydedilmez ve onDone çağrılmaz. */
function checkPanel(src, onDone) {
  const box = h('div', { class: 'check-panel stack' }, h('p', { class: 'small muted' }, 'Benzer sorular aranıyor…'));
  (async () => {
    const s = sid();
    const pool = await q(sb.from('questions').select('id, topic_id, subject, styles, target_seconds, stem, image_path, choices, answer, solution, variant_of, variant_of_exam, book_id')
      .eq('topic_id', src.topicId).eq('active', true));
    const seenRows = pool.length ? await q(sb.from('reviews').select('question_id').eq('student_id', s).in('question_id', pool.map((p) => p.id))) : [];
    const picks = similarPick(src, pool, new Set(seenRows.map((r) => r.question_id)));
    if (!picks.length) {
      return fill(box, h('p', { class: 'small' }, 'Bu konuda görmediği benzer soru kalmadı. Yenileri hazırlanınca (bir saat içinde) buradan deneyebilirsiniz.'));
    }
    let i = 0, right = 0, adultTried = false;
    const show = () => {
      if (i >= picks.length) {
        if (adultTried) {
          return fill(box, h('p', {}, h('b', {}, `${picks.length} benzer sorudan ${right} tanesi doğru.`)),
            h('p', { class: 'small' }, 'Sorulardan bazılarını veli ya da öğretmen denedi: hiçbiri öğrencinin adına kaydedilmedi.'));
        }
        fill(box, h('p', {}, h('b', {}, `${picks.length} benzer sorudan ${right} tanesini doğru yaptı.`)),
          h('p', { class: 'small' }, right === picks.length ? 'Anlamış görünüyor. 👍'
            : 'Yanlış yaptığı benzer soru yarın hata tekrarında gelecek. Konuya birlikte bir kez daha bakın.'));
        onDone?.({ right, total: picks.length });
        return;
      }
      const qn = picks[i], startedAt = Date.now();
      let done = false, asking = false;
      const after = h('div', { class: 'stack', style: 'gap: 8px', hidden: true });
      const btns = ['A', 'B', 'C', 'D'].filter((k) => qn.choices?.[k] !== undefined).map((k) =>
        h('button', { class: 'choice', 'data-k': k, onclick: async () => {
          if (done || asking) return;
          asking = true;
          const who = await solverPick();
          asking = false;
          if (!who || done) return;
          done = true;
          const correct = k === qn.answer;
          if (correct) right++;
          btns.forEach((b) => { b.disabled = true; b.classList.toggle('right', b.dataset.k === qn.answer); b.classList.toggle('wrong', b.dataset.k === k && !correct); });
          if (who !== 'student') adultTried = true;
          else {
            try {
              await q(sb.from('reviews').insert({ student_id: s, question_id: qn.id, track: 'check', answer: k, correct,
                duration_sec: Math.round((Date.now() - startedAt) / 1000), hint_used: false }));
              if (!correct) {
                await q(sb.from('items').insert({ student_id: s, track: 'mistake', topic_id: qn.topic_id, question_id: qn.id, step: 0, interval_days: 1,
                  due_date: addDays(localDate(), 1), note: 'Veli denemesinde yanlış' }));
              }
            } catch (e) { toast('Kaydedilemedi; internetini kontrol et.'); }
          }
          fill(after, h('p', {}, h('b', { style: `color: var(--${correct ? 'green' : 'red'})` }, correct ? 'Doğru.' : `Yanlış. Doğru cevap ${qn.answer}.`)),
            qn.solution ? solutionBox(qn.solution, qn.id) : null,
            h('button', { class: 'primary block', onclick: () => { i++; show(); } }, i + 1 < picks.length ? 'Sonraki benzer soru' : 'Sonucu gör'));
          after.hidden = false;
        } }, h('b', {}, k), h('span', {}, qn.choices[k])));
      const own = (src.questionId && qn.variant_of === src.questionId) || (src.examQuestionId && qn.variant_of_exam === src.examQuestionId);
      fill(box, h('div', { class: 'spread' }, h('b', {}, `Benzer soru ${i + 1} / ${picks.length}`),
          own ? h('span', { class: 'tag amber' }, 'Bu sorudan yazıldı') : h('span', { class: 'small muted' }, 'Aynı konudan')),
        solverLine(),
        qn.image_path ? lazyImg('questions', qn.image_path) : null,
        qn.stem ? h('p', { class: 'stem' }, qn.stem) : null,
        h('div', { class: 'stack', style: 'gap: 6px' }, btns), after);
    };
    show();
  })().catch(() => fill(box, h('p', { class: 'small error' }, 'Benzer sorular yüklenemedi, tekrar dene.')));
  return box;
}
/* Birlikte çöz kartı (velinin isteği, 2026-11-10): yanlış sorunun cevabı ve çözümü önce gizli. Çocuk soruyu velinin ya da
   öğretmeninin yanında yeniden çözer (şıklara dokunur); sonra doğru/yanlış, doğru cevap, ilk seferdeki seçimi ve çözüm
   açılır. Ardından "Anladı mı?": "Anladım" deyince benzer soru (checkPanel) burada sorulur; "Anlamadım" deyince konuya
   birlikte bir kez daha bakmaları önerilir, benzer soru düğmesi yine durur. "Cevabı göster" çözmeden açar (eski görünüm).
   Yeniden çözüm, soru havuzdaysa, 'check' tarzıyla çocuğun adına kaydedilir (doğruysa bronz); hata tekrarına yeniden
   girmez. Önce kim çözdüğü sorulur (solverPick): veli ya da öğretmen kendisi deniyorsa kaydedilmez. Kâğıt denemenin
   fotoğrafında şıklar yoktur: yalnız A–D harfleri.
   data: { content, choices, answer, chosen, blank, solution, questionId }; src: checkPanel kaynağı. */
function studyCard(data, src, onDone) {
  const canWrite = ['parent', 'teacher'].includes(state.profile?.role);
  const keys = data.choices ? ['A', 'B', 'C', 'D'].filter((k) => data.choices[k] !== undefined) : ['A', 'B', 'C', 'D'];
  const after = h('div', { class: 'stack', style: 'gap: 8px', hidden: true });
  const startedAt = Date.now();
  let done = false;
  const save = canWrite && !!data.questionId; // havuzdaki soru: cevap öğrencinin adına kaydedilebilir
  let asking = false, byStudent = false;
  // Şıkka dokunuş: önce kim çözüyor (bir kez sorulur, hatırlanır); sonra cevap açılır.
  const choose = async (k) => {
    if (done || asking) return;
    if (save) {
      asking = true;
      const who = await solverPick();
      asking = false;
      if (!who) return;
      byStudent = who === 'student';
    }
    reveal(k);
  };
  const reveal = async (k) => {
    if (done) return;
    done = true;
    const correct = !!k && k === data.answer;
    const wrongKey = k ? (correct ? null : k) : (data.chosen !== data.answer ? data.chosen : null);
    btns.forEach((b) => { b.disabled = true; b.classList.toggle('right', b.dataset.k === data.answer); b.classList.toggle('wrong', b.dataset.k === wrongKey); });
    hint.hidden = true;
    if (k && save && byStudent) {
      try {
        await q(sb.from('reviews').insert({ student_id: sid(), question_id: data.questionId, track: 'check', answer: k, correct,
          duration_sec: Math.round((Date.now() - startedAt) / 1000), hint_used: false }));
      } catch (e) { /* kayıt olmasa da inceleme sürer */ }
    }
    const first = data.blank ? 'İlk seferde boş bırakmıştı.' : data.chosen ? `İlk seferde ${data.chosen} seçmişti.` : '';
    const ask = h('div', { class: 'stack', style: 'gap: 6px' });
    const canSimilar = canWrite && src?.topicId;
    fill(after,
      h('p', { class: 'study-result' }, h('b', { style: `color: var(--${correct ? 'green' : 'red'})` },
        k ? (correct ? 'Doğru.' : `Yanlış. Doğru cevap ${data.answer || '?'}.`) : `Doğru cevap ${data.answer || '?'}.`),
      first ? h('span', { class: 'small muted' }, ` ${first}`) : null,
      k && save && !byStudent ? h('span', { class: 'small muted' }, ' Veli ya da öğretmen denedi: kaydedilmedi.') : null),
      // Denemedeki sorunun yorumu (nerede takıldığı), cevap açılınca (velinin isteği, 2026-11-11: eski yanlışlara bakarken görünsün).
      data.comment || data.misconception ? h('div', { class: 'note teacher small' },
        h('p', { class: 'label' }, 'Yorum'),
        data.comment ? h('p', {}, data.comment) : null,
        data.misconception ? h('p', { style: 'margin-top: 6px' }, h('b', {}, 'Dikkat: '), data.misconception) : null) : null,
      // Çözüm kapalı durur (velinin isteği, 2026-11-10): önce birlikte konuşsunlar, gerekirse açsınlar.
      data.solution ? h('details', {}, h('summary', { class: 'small' }, 'Çözüm'), solutionBox(data.solution, data.questionId, { style: 'margin-top: 6px', steps: [] }))
        : h('p', { class: 'small muted' }, 'Bu sorunun yazılı çözümü yok; birlikte çözün.'),
      // Adım adım anlatım ve konunun anlatımı kapalı çözümün dışında durur (velinin isteği, 2026-12-13): anlatamadığı
      // soruda veli bunları arayıp bulmak zorunda kalmasın.
      data.questionId ? solutionBox('', data.questionId) : null,
      lessonDetails(src?.topicId),
      // Veli ya da öğretmen de soruyu bildirebilir (velinin isteği, 2026-12-13): soru kontrol edilene kadar havuzdan çekilir.
      canWrite && data.questionId ? h('div', { class: 'stack study-report', style: 'gap: 6px; align-items: flex-start' },
        examReport({ qn: { id: data.questionId } }, 'Bildirdiniz. Soru kontrol edilecek; o zamana kadar yeni oturumlarda çıkmaz.')) : null,
      // Doğru yaptıysa "anladı mı?" sorulmaz (velinin sorusu, 2026-11-10): benzer soru doğrudan teklif edilir.
      canSimilar && correct ? h('div', { class: 'stack', style: 'gap: 6px' },
        h('p', { class: 'small' }, h('b', {}, 'Bu sefer doğru.'), ' Benzer bir soruyla pekiştirelim mi?'),
        h('div', { class: 'row' },
          h('button', { class: 'primary', onclick: () => fill(ask, checkPanel(src, onDone)) }, 'Benzer soru gelsin'),
          h('button', { class: 'ghost', onclick: () => fill(ask, h('p', { class: 'small muted' }, 'Tamam, bu soru bitti.')) }, 'Yeter')),
        ask)
      : canSimilar ? h('div', { class: 'stack', style: 'gap: 6px' },
        h('p', { class: 'small' }, h('b', {}, 'Anladı mı?'), ' Çözümü birlikte inceleyin, sonra sorun.'),
        h('div', { class: 'row' },
          h('button', { class: 'primary', onclick: () => fill(ask, h('p', { class: 'small muted' }, 'Anladı: benzer bir soruyla deneyelim.'), checkPanel(src, onDone)) }, 'Anladım, benzer soru gelsin'),
          h('button', { class: 'ghost', onclick: () => fill(ask, h('p', { class: 'small' }, 'Sorun değil. Konuyu birlikte bir kez daha anlatın; hazır olunca benzer sorularla deneyin.'),
            ...(checkButton(src) || [])) }, 'Anlamadım')),
        ask) : null);
    after.hidden = false;
  };
  const btns = keys.map((k) => h('button', { class: 'choice', 'data-k': k, 'aria-label': `${k} şıkkı`, onclick: () => choose(k) },
    h('b', {}, k), data.choices ? h('span', {}, data.choices[k]) : null));
  const hint = h('div', { class: 'spread' },
    h('p', { class: 'small muted' }, 'Önce yeniden çözsün: cevap ve çözüm sonra açılır.'),
    h('button', { class: 'ghost small', onclick: () => reveal(null) }, 'Cevabı göster'));
  return h('div', { class: 'study-card stack', style: 'gap: 8px' }, data.content, save ? solverLine() : null, h('div', { class: 'stack', style: 'gap: 6px' }, btns), hint, after);
}
// Birlikte çöz kartının verisi: denemedeki sorudan (exam_questions satırı; eşleşen havuz sorusu varsa şıkları) ya da tekrar
// sorusundan (reviews satırı + havuz sorusu). [data, src] döner.
const questionBody = (qn) => [qn?.image_path ? lazyImg('questions', qn.image_path) : null, qn?.stem ? h('p', { class: 'stem small' }, qn.stem) : null];
function examStudy(e, topicId) {
  const qn = e.image_path ? null : e.questions;
  return [{ content: e.image_path ? lazyImg('photos', e.image_path) : questionBody(qn), choices: qn?.choices || null, answer: e.correct_answer,
    chosen: e.student_answer, blank: e.outcome === 'bos', solution: e.solution, questionId: e.question_id || null,
    comment: e.diagnosis_text || null, misconception: e.misconception || null },
  { examQuestionId: e.id, questionId: e.question_id || null, topicId: topicId ?? e.topic_id, styles: e.styles }];
}
function reviewStudy(r, qn, topicId) {
  const qid = r.question_id || qn.id;
  return [{ content: questionBody(qn), choices: qn.choices, answer: qn.answer, chosen: r.answer, blank: !!r.needs_help, solution: qn.solution, questionId: qid },
    { questionId: qid, topicId: topicId ?? qn.topic_id, styles: qn.styles, variantOf: qn.variant_of }];
}
// Bir konunun özel ders notu ve öğrenciye yazılan konu anlatımı, kapalı açılır kutularda (topic_status satırı).
function tutorNoteDetails(s) {
  return [
    s.tutor_note ? h('details', {}, h('summary', { class: 'small' }, '📝 Özel ders notu'), h('div', { class: 'note teacher small', style: 'margin-top: 6px' }, s.tutor_note)) : null,
    s.lesson ? h('details', {}, h('summary', { class: 'small' }, '📖 Öğrenciye yazılan konu anlatımı'), h('div', { class: 'note small', style: 'margin-top: 6px' }, s.lesson)) : null,
  ];
}
// "Birlikte çöz" düğmesi (listelerde): basınca kart açılır. make: [data, src] ya da bunu veren (async olabilir) işlev.
function togetherButton(make) {
  const slot = h('div', {});
  const btn = h('button', { class: 'block', onclick: async () => {
    btn.hidden = true;
    try { const [data, src] = typeof make === 'function' ? await make() : make; slot.append(studyCard(data, src)); }
    catch (e) { btn.hidden = false; toast('Soru yüklenemedi, tekrar dene.'); }
  } }, 'Birlikte çöz');
  return [btn, slot];
}
// "Benzer sorularla dene" düğmesi: veli ve öğretmen (öğretmen kendi dersinde; cevapları çocuğun adına yazma izni
// supabase/teacher-check.sql), konusu bilinen soruda. Öğrencide yok.
function checkButton(src, onDone) {
  if (!['parent', 'teacher'].includes(state.profile?.role) || !src.topicId) return null;
  const slot = h('div', {});
  const btn = h('button', { class: 'block', onclick: () => { btn.hidden = true; slot.append(checkPanel(src, onDone)); } }, 'Benzer sorularla dene');
  return [btn, slot];
}

async function viewQuestions() {
  loading('Sorular yükleniyor…');
  const s = sid();
  const [examRows, reviewRows] = await Promise.all([
    q(sb.from('exam_questions').select('*, exams(name, exam_date), topics(name), questions!exam_questions_question_id_fkey(stem, choices, image_path)').eq('student_id', s)
      .order('created_at', { ascending: false }).limit(300)),
    q(sb.from('reviews').select('id, question_id, answer, correct, confidence, needs_help, understood, duration_sec, hint_used, answered_at, track, questions(subject, topic_id, styles, variant_of, stem, choices, answer, solution, image_path, topics(name))')
      .eq('student_id', s).eq('voided', false).order('answered_at', { ascending: false }).limit(300)),
  ]);
  const subjects = visibleSubjects();
  const filter = { source: 'exam', outcome: 'missed', subject: 'all' };
  let shown = 20;
  const list = h('div', { class: 'stack' });

  const chipGroup = (key, options) => {
    const btns = options.map(([v, label]) => h('button', { class: 'chip', 'aria-pressed': String(filter[key] === v), onclick: () => {
      filter[key] = v; shown = 20;
      btns.forEach((b, i) => b.setAttribute('aria-pressed', String(options[i][0] === v)));
      draw();
    } }, label));
    return h('div', { class: 'chips' }, btns);
  };

  const outcomeTag = (outcome) => ({
    yanlis: h('span', { class: 'tag red' }, 'Yanlış'),
    bos: h('span', { class: 'tag amber' }, 'Boş'),
    dogru: h('span', { class: 'tag green' }, 'Doğru'),
  })[outcome];

  const examCard = (r) => h('article', { class: 'card' },
    h('div', { class: 'spread' },
      h('div', { class: 'row' }, subjTag(r.subject), h('span', { class: 'small muted' }, `${r.exams?.name || 'Deneme'} · ${r.q_no}. soru`)),
      outcomeTag(r.outcome)),
    examQuestionContent(r),
    h('p', { class: 'small' }, r.outcome === 'bos' ? `Boş bıraktı. Doğru cevap ${r.correct_answer || '?'}.`
      : `Cevabı ${r.student_answer || '?'} · doğrusu ${r.correct_answer || '?'}`
        + (r.marked_guess ? ' · tahmin (T) işaretlemiş' : '') + (r.coding_error ? ' · optiğe yanlış kodlamış' : '')),
    h('p', { class: 'small muted' }, [r.topics?.name, fmtDate(r.exams?.exam_date)].filter(Boolean).join(' · ')),
    r.outcome !== 'dogru' && (r.diagnosis_cause || r.student_reason) ? h('div', { class: 'note teacher small' },
      r.diagnosis_cause ? h('p', {}, h('b', {}, 'Teşhis: '), CAUSE_LABEL[r.diagnosis_cause] || r.diagnosis_cause, r.diagnosis_text ? ` — ${r.diagnosis_text}` : '') : null,
      r.student_reason ? h('p', { style: 'margin-top: 6px' }, h('b', {}, 'Kendi gerekçesi: '),
        (REASONS.find(([k]) => k === r.student_reason) || [, r.student_reason])[1],
        r.student_confident === true ? ' (emin olarak işaretlemiş)' : r.student_confident === false ? ' (emin değilmiş)' : '') : null,
      r.misconception ? h('p', { style: 'margin-top: 6px' }, h('b', {}, 'Kavram yanılgısı: '), r.misconception) : null,
      r.scratch_note ? h('p', { style: 'margin-top: 6px' }, h('b', {}, 'Karalamasında: '), r.scratch_note) : null) : null,
    r.solution ? h('details', {}, h('summary', { class: 'small' }, 'Çözüm'), solutionBox(r.solution, r.question_id, { style: 'margin-top: 6px' })) : null,
    r.outcome !== 'dogru' && ['parent', 'teacher'].includes(state.profile?.role) ? togetherButton(() => { const [d, src] = examStudy(r); return [{ ...d, comment: null, misconception: null }, src]; }) : null); // yorum kartın üstünde zaten var

  const reviewCard = (r) => {
    const qn = r.questions || {};
    const max = maxSeconds(qn.subject);
    return h('article', { class: 'card' },
      h('div', { class: 'spread' },
        h('div', { class: 'row' }, subjTag(qn.subject), h('span', { class: 'small muted' }, qn.topics?.name || '')),
        r.needs_help ? h('span', { class: 'tag amber' }, 'Boş: birlikte bakalım') : outcomeTag(r.correct ? 'dogru' : 'yanlis')),
      qn.image_path ? lazyImg('questions', qn.image_path) : null,
      qn.stem ? h('p', { class: 'stem small' }, qn.stem) : null,
      h('div', { class: 'stack', style: 'gap: 4px' }, ['A', 'B', 'C', 'D'].filter((k) => qn.choices?.[k] !== undefined).map((k) =>
        h('div', { class: 'opt small' + (k === qn.answer ? ' right' : k === r.answer ? ' wrong' : '') },
          h('b', {}, k), h('span', {}, qn.choices[k]),
          k === r.answer ? h('span', { class: 'muted' }, ' ← seçimi') : null))),
      h('p', { class: 'small muted' }, [
        { mistake: 'Hata tekrarı', topic: 'Konu tekrarı', extra: 'Ek çalışma', practice: 'Konu çalışması', deneme: 'Deneme', check: 'Veli/öğretmen denemesi' }[r.track] || '',
        new Date(r.answered_at).toLocaleString(LOCALE, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }),
        r.confidence ? `emin %${r.confidence}` : null,
        `süre ${fmtDuration(r.duration_sec)} / ${fmtDuration(max)}${r.duration_sec > max ? ' (aştı)' : ''}`,
        r.hint_used ? 'ipucu kullandı' : null,
      ].filter(Boolean).join(' · ')),
      !r.correct && r.confidence >= 75 ? h('p', { class: 'small error' }, 'Emin olduğu hâlde yanlış: kavram yanılgısı olabilir.') : null,
      qn.solution ? h('details', {}, h('summary', { class: 'small' }, 'Çözüm'), solutionBox(qn.solution, qn.id, { style: 'margin-top: 6px' })) : null,
      !r.correct ? togetherButton(reviewStudy(r, qn)) : null);
  };

  function draw() {
    const subjOk = (subj) => filter.subject === 'all' || subj === filter.subject;
    const outcomeOk = (correct) => filter.outcome === 'all' || (filter.outcome === 'missed' ? !correct : correct);
    const rows = filter.source === 'exam'
      ? examRows.filter((r) => subjOk(r.subject) && outcomeOk(r.outcome === 'dogru'))
      : reviewRows.filter((r) => subjOk(r.questions?.subject) && outcomeOk(r.correct));
    fill(list,
      h('p', { class: 'small muted' }, `${rows.length} soru`),
      rows.slice(0, shown).map(filter.source === 'exam' ? examCard : reviewCard),
      rows.length > shown ? h('button', { class: 'block', onclick: () => { shown += 20; draw(); } }, 'Daha fazla göster') : null,
      !rows.length ? h('div', { class: 'card flat' }, h('p', { class: 'muted small' }, 'Bu seçimde soru yok.')) : null);
  }

  render(
    h('header', { class: 'stack', style: 'gap: 4px' },
      h('p', { class: 'label' }, `Sorular · ${state.student.display_name}`),
      h('h1', {}, 'Hangi soruları yaptı, hangilerini kaçırdı?'),
      exportButton(null, '🖨️ Kaçırdıklarını yazdır ya da Excel\'e aktar')),
    h('section', { class: 'stack', style: 'gap: 8px' },
      chipGroup('source', [['exam', 'Denemeler'], ['review', 'Tekrarlar']]),
      chipGroup('outcome', [['missed', 'Kaçırdıkları'], ['correct', 'Doğruları'], ['all', 'Hepsi']]),
      subjects.length > 1 ? chipGroup('subject', [['all', 'Bütün dersler'], ...subjects.map((x) => [x, SUBJECTS[x].name])]) : null),
    list);
  draw();
}

// ---------------------------------------------------------------- veli raporu

async function viewReport() {
  loading('Rapor hazırlanıyor…');
  const s = sid();
  const [exams, results, eqs, topics, statuses, items, reviews30, subs, lastRun] = await Promise.all([
    q(sb.from('exams').select('*').eq('student_id', s).order('exam_date')),
    q(sb.from('exam_results').select('*').eq('student_id', s)),
    q(sb.from('exam_questions').select('exam_id, subject, topic_id, styles, outcome, marked_guess, coding_error, diagnosis_cause, student_reason, misconception').eq('student_id', s)),
    q(sb.from('topics').select('*').in('curriculum', curriculumSet(state.student)).in('grade', studentGrades(state.student))),
    q(sb.from('topic_status').select('*').eq('student_id', s)),
    q(sb.from('items').select('*').eq('student_id', s)),
    // Read in pages: a busy child passes the 1000 row limit within 30 days.
    pagesAtOnce((count) => sb.from('reviews').select('id, item_id, question_id, track, answer, correct, understood, needs_help, together_at, duration_sec, confident, confidence, hint_used, answered_at, questions(subject, topic_id)', count ? { count: 'exact' } : undefined)
      .eq('student_id', s).eq('voided', false).gte('answered_at', addDays(localDate(), -30))),
    q(sb.from('submissions').select('id, kind, status, created_at, submitted_at, processed_at, result_note, exams(name), books(title)').or(`student_id.eq.${s},student_id.is.null`).neq('status', 'draft').order('created_at', { ascending: false }).limit(6)),
    // Görevin özetleri kimseye açık değildir (çocuk adı içerebilir); yalnızca son çalışmanın saati okunur.
    q(sb.rpc('last_job_run')).catch(() => null),
  ]);
  const [feedbackRows, togetherRows, planNow] = await Promise.all([
    q(sb.from('question_feedback').select('kind, verdict, status').eq('student_id', s)),
    loadTogether(),
    planInfo().catch(() => null),
  ]);
  const reviews = reviews30.filter((r) => r.answered_at >= addDays(localDate(), -14));
  const topicName = Object.fromEntries(topics.map((t) => [t.id, t]));
  const missed = eqs.filter((e) => e.outcome !== 'dogru');
  const studentName = state.student?.display_name || '';
  const who = studentName ? `${studentName}’nın` : 'Öğrencinin';

  // Özet kutuları
  const last = exams[exams.length - 1];
  const lastRes = last ? results.filter((r) => r.exam_id === last.id) : [];
  const net = (rs) => rs.reduce((s, r) => s + r.correct - r.wrong / 3, 0);
  const gaps = statuses.filter((s) => s.status === 'gap');
  const settled = items.filter((i) => i.track === 'topic' && i.step >= 4).length;
  const today = localDate();
  const reviewedToday = reviews.filter((r) => localDate(new Date(r.answered_at)) === today).length;

  // Deneme kutusu (velinin isteği, 2026-11-10: özet kutuları kullanışlı değildi): en son deneme açık gelir, açılır listeden
  // öbür denemelere geçilir. Derse göre doğru, yanlış, boş ve net; yanlış ya da boş sayısına dokununca o dersin o denemedeki
  // soruları açılır (soru, cevabı ve doğrusu, çözüm, "Benzer sorularla dene"). Eksik konu ve bugünkü tekrar sayıları altta
  // tek satırda kaldı.
  const examPicker = () => {
    if (!exams.length) return h('section', { class: 'card stack', style: 'gap: 8px' }, h('h2', {}, 'Deneme'), h('p', { class: 'muted small' }, 'Henüz deneme yok.'));
    const list = [...exams].reverse();
    const sel = h('select', { 'aria-label': 'Hangi deneme' }, list.map((e) => h('option', { value: e.id }, e.name.includes(fmtDate(e.exam_date)) ? e.name : `${e.name} · ${fmtDate(e.exam_date)}`)));
    const body = h('div', { class: 'stack', style: 'gap: 8px' });
    const draw = () => {
      const ex = exams.find((e) => e.id === sel.value) || list[0];
      const rs = results.filter((r) => r.exam_id === ex.id).sort((a, b) => studentSubjects(state.student).indexOf(a.subject) - studentSubjects(state.student).indexOf(b.subject));
      const slot = h('div', { class: 'exam-wrongs stack', style: 'gap: 10px', hidden: true });
      let open = null;
      const cell = (r, kind) => {
        const n = kind === 'yanlis' ? r.wrong : r.blank;
        if (!n) return h('td', {}, 0);
        const btn = h('button', { class: 'num-link', 'aria-expanded': 'false', 'aria-label': `${SUBJECTS[r.subject]?.name || r.subject}: ${kind === 'yanlis' ? 'yanlış' : 'boş'} soruları göster`, onclick: async () => {
          const key = r.subject + kind;
          body.querySelectorAll('.num-link[aria-expanded="true"]').forEach((b) => b.setAttribute('aria-expanded', 'false'));
          if (open === key) { open = null; slot.hidden = true; return; }
          open = key;
          btn.setAttribute('aria-expanded', 'true');
          slot.hidden = false;
          fill(slot, h('p', { class: 'small muted' }, 'Yükleniyor…'));
          try {
            const rows = await q(sb.from('exam_questions').select('id, q_no, outcome, student_answer, correct_answer, image_path, solution, styles, question_id, diagnosis_text, misconception, topic_id, topics(name), questions!exam_questions_question_id_fkey(stem, choices, image_path)')
              .eq('student_id', s).eq('exam_id', ex.id).eq('subject', r.subject).eq('outcome', kind).order('q_no'));
            fill(slot, h('div', { class: 'spread' }, h('b', {}, `${SUBJECTS[r.subject]?.name || r.subject} · ${kind === 'yanlis' ? 'yanlış' : 'boş'} (${rows.length})`),
                h('button', { class: 'ghost small', onclick: () => { open = null; slot.hidden = true; btn.setAttribute('aria-expanded', 'false'); } }, 'Kapat')),
              rows.length ? rows.map((e) => h('div', { class: 'stack', style: 'gap: 6px; padding-top: 8px; border-top: 1px solid var(--rule)' },
                h('p', { class: 'small muted' }, `${e.q_no}. soru · ${e.topics?.name || topicName[e.topic_id]?.name || ''}`),
                studyCard(...examStudy(e))))
                : h('p', { class: 'small muted' }, 'Soru bulunamadı; deneme henüz işlenmemiş olabilir.'));
          } catch (e) { fill(slot, h('p', { class: 'small error' }, 'Sorular yüklenemedi, tekrar dene.')); }
        } }, n);
        return h('td', { style: kind === 'yanlis' ? 'color: var(--red); font-weight: 600' : 'color: var(--amber); font-weight: 600' }, btn);
      };
      const tot = rs.reduce((a, r) => ({ c: a.c + r.correct, w: a.w + r.wrong, b: a.b + r.blank }), { c: 0, w: 0, b: 0 });
      fill(body,
        h('p', {}, h('b', { class: 'num' }, `Net ${fmtNet(net(rs))}`), h('span', { class: 'muted small' }, ` · ${tot.c} doğru · ${tot.w} yanlış · ${tot.b} boş` + (ex.time_note ? ` · süre: ${ex.time_note}` : ''))),
        rs.length ? h('div', { class: 'scroll-x' }, h('table', {},
          h('thead', {}, h('tr', {}, h('th', {}, 'Ders'), h('th', {}, 'Doğru'), h('th', {}, 'Yanlış'), h('th', {}, 'Boş'), h('th', {}, 'Net'))),
          h('tbody', {}, rs.map((r) => h('tr', {}, h('td', {}, SUBJECTS[r.subject]?.name || r.subject), h('td', {}, r.correct), cell(r, 'yanlis'), cell(r, 'bos'),
            h('td', { class: 'num' }, fmtNet(r.correct - r.wrong / 3)))))))
          : h('p', { class: 'small muted' }, 'Bu denemenin sonuçları henüz işlenmedi.'),
        h('p', { class: 'small muted' }, 'Yanlış ya da boş sayısına dokununca o sorular açılır.'),
        slot);
    };
    sel.addEventListener('change', draw);
    draw();
    return h('section', { class: 'card stack', style: 'gap: 10px' },
      h('div', { class: 'spread' }, h('h2', {}, 'Deneme'), sel),
      body,
      h('p', { class: 'small muted' }, `Eksik konu: ${gaps.length} · bugün çözülen tekrar: ${reviewedToday} · ${settled} konu oturdu`));
  };
  const tiles = examPicker();

  // Net değişimi: denemelerin net oranı zaman içinde (netTrend). Öğretmen yalnızca kendi derslerini görür.
  const trendCard = (() => {
    const tr = netTrend(exams, results, visibleSubjects());
    if (!tr.points.length) return null;
    const pc = (x) => `%${Math.round(x)}`;
    const word = { up: 'yükseldi', down: 'düştü', same: 'hemen hemen aynı kaldı' };
    const tag = (c) => h('span', { class: 'tag ' + (c.dir === 'up' ? 'green' : c.dir === 'down' ? 'red' : '') },
      c.dir === 'same' ? 'aynı' : `${c.diff > 0 ? '+' : '−'}${Math.abs(Math.round(c.diff))} puan`);
    const pts = tr.points, W = 320, H = 120, L = 30, R = 8, T = 8, B = 18;
    const x = (i) => L + (pts.length === 1 ? (W - L - R) / 2 : (i * (W - L - R)) / (pts.length - 1));
    const y = (p) => T + (1 - Math.min(100, Math.max(0, p)) / 100) * (H - T - B);
    const chart = h('div', { class: 'net-trend', role: 'img', 'aria-label': 'Denemelerin net oranı: ' + pts.map((p) => `${fmtDate(p.date)} ${pc(p.pct)}`).join(', ') });
    chart.innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="100%" style="max-width: 520px">`
      + [0, 50, 100].map((g) => `<line x1="${L}" x2="${W - R}" y1="${y(g)}" y2="${y(g)}"/><text x="${L - 4}" y="${y(g) + 3}">%${g}</text>`).join('')
      + (pts.length > 1 ? `<polyline points="${pts.map((p, i) => `${x(i).toFixed(1)},${y(p.pct).toFixed(1)}`).join(' ')}"/>` : '')
      + pts.map((p, i) => `<circle cx="${x(i).toFixed(1)}" cy="${y(p.pct).toFixed(1)}" r="3.5"/>`).join('')
      + '</svg>';
    const c = tr.change, first = pts[0], last = pts[pts.length - 1];
    const subjectRows = tr.bySubject.filter((b) => b.change);
    return h('section', { class: 'card stack net-trend-card', style: 'gap: 8px' },
      h('h2', {}, 'Net nasıl değişti?'),
      c ? h('p', {}, `Son ${c.k} denemede net oranı ortalama ${pc(c.last)}, ondan önceki ${c.k} denemede ${pc(c.prev)}: `, h('b', {}, word[c.dir]), '. ', tag(c))
        : pts.length === 1 ? h('p', {}, `Sonucu işlenmiş tek deneme var: net oranı ${pc(first.pct)}. Değişimi görmek için en az iki deneme gerekir.`)
        : h('p', {}, `İlk denemede net oranı ${pc(first.pct)}, son denemede ${pc(last.pct)}. Yön söylemek için en az 4 deneme gerekir; şimdilik ${pts.length} deneme var.`),
      chart,
      h('div', { class: 'spread small muted' }, h('span', {}, fmtDate(first.date)), pts.length > 1 ? h('span', {}, fmtDate(last.date)) : null),
      subjectRows.length ? h('div', { class: 'scroll-x' }, h('table', {},
        h('thead', {}, h('tr', {}, h('th', {}, 'Ders'), h('th', {}, 'Önceki'), h('th', {}, 'Son'), h('th', {}, 'Değişim'))),
        h('tbody', {}, subjectRows.map((b) => h('tr', {}, h('td', {}, SUBJECTS[b.subject]?.name || b.subject),
          h('td', { class: 'num' }, pc(b.change.prev)), h('td', { class: 'num' }, pc(b.change.last)), h('td', {}, tag(b.change))))))) : null,
      h('p', { class: 'small muted' }, 'Net oranı, netin soru sayısına bölümüdür; uzunluğu farklı denemeler böyle karşılaştırılır. Denemelerin zorluğu aynı değildir: bir iki denemelik fark tesadüf olabilir, birkaç deneme boyunca süren yön anlamlıdır.'));
  })();

  // Denemeler tablosu
  const examTable = exams.length ? h('div', { class: 'scroll-x' }, h('table', {},
    h('thead', {}, h('tr', {}, h('th', {}, 'Deneme'), visibleSubjects().map((s) => h('th', {}, SUBJECTS[s].name.split(' ')[0])), h('th', {}, 'Net'))),
    h('tbody', {}, [...exams].reverse().map((e) => {
      const rs = results.filter((r) => r.exam_id === e.id);
      return h('tr', {},
        h('td', {}, h('div', {}, e.name), h('div', { class: 'small muted' }, fmtDate(e.exam_date) + (e.time_note ? ' · ' + e.time_note : ''))),
        visibleSubjects().map((s) => { const r = rs.find((x) => x.subject === s); return h('td', {}, r ? `${r.wrong}Y ${r.blank}B` : '–'); }),
        h('td', {}, rs.length ? net(rs).toFixed(2).replace('.', ',') : '–'));
    })))) : h('p', { class: 'muted' }, 'İlk deneme işlendiğinde burada görünecek.');

  // Hata nedenleri: öğrenci ne dedi, Claude ne gördü
  const answered = missed.filter((m) => m.student_reason && m.diagnosis_cause);
  const countBy = (arr, f) => arr.reduce((acc, x) => { const k = f(x); if (k) acc[k] = (acc[k] || 0) + 1; return acc; }, {});
  const studentSplit = countBy(answered, (m) => REASON_GROUP[m.student_reason]);
  const claudeSplit = countBy(missed.filter((m) => m.diagnosis_cause), (m) => CAUSE_GROUP[m.diagnosis_cause]);
  const agree = answered.filter((m) => REASON_GROUP[m.student_reason] === CAUSE_GROUP[m.diagnosis_cause]).length;
  const coding = missed.filter((m) => m.coding_error).length;

  const causes = h('section', { class: 'card' },
    h('h2', {}, 'Yanlışlar nereden geliyor?'),
    splitBar('Claude’un teşhisi', claudeSplit),
    splitBar(`${who} kendi seçimi`, studentSplit),
    h('div', { class: 'legend' }, Object.entries(GROUP_LABEL).map(([k, l]) => h('span', { style: `--c: ${GROUP_COLOR[k]}` }, l))),
    answered.length ? h('p', { class: 'small' }, `Öğrencinin seçimi ile teşhis ${answered.length} sorunun ${agree} tanesinde aynı (%${Math.round((agree / answered.length) * 100)}).` +
      (answered.length - agree ? ' Farklı olanlar, eksiğinin farkında olmadığı yerleri gösterir.' : '')) : null,
    coding ? h('p', { class: 'small' }, h('b', {}, `${coding} soruda `), 'kitapçıkta doğru çözüp optiğe yanlış kodlamış.') : null);

  // Derse ve konuya göre
  const bySubject = countBy(missed, (m) => m.subject);
  const maxSubj = Math.max(1, ...Object.values(bySubject));
  const byTopic = Object.entries(countBy(missed.filter((m) => m.topic_id), (m) => m.topic_id)).sort((a, b) => b[1] - a[1]).slice(0, 8);
  // Dersin yanlış ve boş soruları (velinin isteği, 2026-11-10): çubuktaki sayıya dokununca denemelerde o derste yanlış ya da
  // boş bıraktığı sorular konuya göre gruplu açılır; en son cevaplanan konu ve soru en üstte. Sorular açılınca yüklenir.
  const subjectWrongs = (subj) => {
    const slot = h('div', { class: 'subject-wrongs stack', style: 'gap: 10px', hidden: true });
    let loaded = false;
    const row = h('button', { class: 'bar bar-btn', 'aria-expanded': 'false', 'aria-label': `${SUBJECTS[subj].name}: yanlış ve boş soruları göster`, onclick: async () => {
      slot.hidden = !slot.hidden;
      row.setAttribute('aria-expanded', String(!slot.hidden));
      if (slot.hidden || loaded) return;
      loaded = true;
      fill(slot, h('p', { class: 'small muted' }, 'Yükleniyor…'));
      try {
        const rows = await q(sb.from('exam_questions').select('id, q_no, outcome, student_answer, correct_answer, image_path, solution, styles, question_id, diagnosis_text, misconception, topic_id, created_at, exams(name, exam_date), topics(name), questions!exam_questions_question_id_fkey(stem, choices, image_path)')
          .eq('student_id', s).eq('subject', subj).neq('outcome', 'dogru').order('created_at', { ascending: false }));
        const groups = [];
        for (const e of rows) {
          const key = e.topic_id || '?';
          let g = groups.find((x) => x.key === key);
          if (!g) { g = { key, name: e.topics?.name || topicName[key]?.name || 'Konusu belirsiz', rows: [] }; groups.push(g); }
          g.rows.push(e);
        }
        fill(slot, rows.length ? groups.map((g) => h('div', { class: 'stack', style: 'gap: 8px' },
          h('h4', { class: 'wrong-group', style: 'margin: 10px 0 0' }, `${g.name} · ${g.rows.length} soru`),
          g.rows.map((e) => h('div', { class: 'stack', style: 'gap: 6px; padding-top: 8px; border-top: 1px solid var(--rule)' },
            h('p', { class: 'small muted' }, `${e.exams?.name || 'Deneme'} · ${e.q_no}. soru · ${fmtDate(e.exams?.exam_date)} · ${e.outcome === 'bos' ? 'boş' : 'yanlış'}`),
            studyCard(...examStudy(e))))))
          : h('p', { class: 'small muted' }, 'Bu derste yanlış ya da boş soru bulunamadı.'));
      } catch (e) {
        loaded = false;
        fill(slot, h('p', { class: 'small error' }, 'Sorular yüklenemedi, tekrar dene.'));
      }
    } }, h('span', {}, SUBJECTS[subj].name), h('span', { class: 'track' }, h('i', { style: `width: ${(bySubject[subj] / maxSubj) * 100}%; --subj: var(--c-${subj})` })),
      h('b', { class: 'num num-link', style: 'text-align: right' }, bySubject[subj]));
    return [row, slot];
  };
  const subjects = h('section', { class: 'card stack', style: 'gap: 10px' },
    h('h2', {}, 'Derslere göre yanlış ve boş'),
    h('p', { class: 'small muted' }, 'Sayıya dokununca o dersin soruları konuya göre açılır, en yeniden eskiye.'),
    studentSubjects(state.student).filter((s) => bySubject[s]).map((s) => subjectWrongs(s)),
    byTopic.length ? [h('h3', { style: 'margin-top: 8px' }, 'En çok tekrar eden konular'),
      byTopic.map(([t, n]) => h('div', { class: 'spread small' }, h('span', {}, topicName[t]?.name || t), h('b', { class: 'num' }, n)))] : null,
    !missed.length ? h('p', { class: 'muted' }, 'Henüz veri yok.') : null);

  // Soru tipine göre
  const styleStats = {};
  for (const e of eqs) for (const s of e.styles || []) {
    styleStats[s] ||= { total: 0, miss: 0 };
    styleStats[s].total++;
    if (e.outcome !== 'dogru') styleStats[s].miss++;
  }
  const styleRows = Object.entries(styleStats).filter(([, v]) => v.total >= 3).sort((a, b) => b[1].miss / b[1].total - a[1].miss / a[1].total);
  const styles = styleRows.length ? h('section', { class: 'card' },
    h('h2', {}, 'Soru tipine göre kaçırma oranı'),
    h('p', { class: 'small muted' }, 'En az 3 soru görülen tipler.'),
    styleRows.map(([s, v]) => bar(STYLE_LABEL[s] || s, Math.round((v.miss / v.total) * 100), 100, 'var(--amber)', '%'))) : null;

  // Kavram yanılgıları
  const misc = missed.filter((m) => m.misconception).slice(-6).reverse();
  const misconceptions = misc.length ? h('section', { class: 'card' },
    h('h2', {}, 'Son görülen kavram yanılgıları'),
    misc.map((m) => h('div', { class: 'note teacher small' }, h('b', {}, (topicName[m.topic_id]?.name || SUBJECTS[m.subject]?.name) + ': '), m.misconception))) : null;

  // Eksik konular ve özel ders notları
  const gapCards = gaps.length ? h('section', { class: 'stack' },
    h('h2', {}, 'Özel derste çalışılacaklar'),
    gaps.map((g) => h('div', { class: 'card' },
      h('div', { class: 'row' }, subjTag(topicName[g.topic_id]?.subject), h('b', {}, topicName[g.topic_id]?.name || g.topic_id)),
      h('p', { class: 'small muted' }, `${fmtDate(g.gap_since)} tarihinden beri: aynı konuda 3 kez üst üste kaçırdı.`),
      g.tutor_note ? h('div', { class: 'note teacher' }, g.tutor_note) : h('p', { class: 'small muted' }, 'Not bir sonraki saatlik çalışmada hazırlanacak.'),
      g.lesson ? h('details', {}, h('summary', {}, 'Öğrenciye yazılan konu anlatımı'), h('div', { class: 'note small', style: 'margin-top: 8px' }, g.lesson)) : null,
      h('a', { class: 'btn', href: g.youtube_query ? 'https://www.youtube.com/results?search_query=' + encodeURIComponent(g.youtube_query)
        : youtubeSearch(topicName[g.topic_id]?.name),
        target: '_blank', rel: 'noopener' }, 'YouTube’da konu anlatımı')))) : null;

  // Kapanan eksik konuların notları (velinin isteği, 2026-11-11): konu tekrarlarda düzelince "Özel derste çalışılacaklar"dan
  // çıkar ama özel ders notu ve konu anlatımı kaybolmaz; burada saklanır, eski yanlışlara bakarken de açılır.
  const noteOf = Object.fromEntries(statuses.filter((s) => s.tutor_note || s.lesson).map((s) => [s.topic_id, s]));
  const pastNotes = statuses.filter((s) => s.status !== 'gap' && (s.tutor_note || s.lesson) && topicName[s.topic_id])
    .sort((a, b) => (a.updated_at < b.updated_at ? 1 : -1));
  const pastNoteCards = pastNotes.length ? h('section', { class: 'stack' },
    h('h2', {}, 'Önceki özel ders notları'),
    h('p', { class: 'small muted' }, 'Bu konular tekrarlarda düzeldi; o zaman yazılan notlar burada duruyor.'),
    pastNotes.map((g) => h('div', { class: 'card' },
      h('div', { class: 'row' }, subjTag(topicName[g.topic_id].subject), h('b', {}, topicName[g.topic_id].name)),
      g.gap_since ? h('p', { class: 'small muted' }, `${fmtDate(g.gap_since)} tarihinde eksik konu olarak açılmıştı.`) : null,
      tutorNoteDetails(g)))) : null;

  // Zayıf konular: son 30 günün tekrarları ve bütün denemeler birlikte; her konuya YouTube konu anlatımı.
  const topicStats = {};
  const ts = (id) => (topicStats[id] ||= { n: 0, ok: 0, sureWrong: 0, lucky: 0, examMiss: 0, misconceptions: [] });
  for (const r of reviews30) {
    const id = r.questions?.topic_id; if (!id) continue;
    const t = ts(id);
    t.n++; if (r.correct) t.ok++;
    if (!r.correct && r.confidence >= 75) t.sureWrong++;
    if (r.correct && r.confidence && r.confidence <= 50) t.lucky++;
  }
  for (const e of eqs) {
    if (!e.topic_id) continue;
    const t = ts(e.topic_id);
    t.n++; if (e.outcome === 'dogru') t.ok++; else t.examMiss++;
    if (e.misconception) t.misconceptions.push(e.misconception);
  }
  const gapIds = new Set(gaps.map((g) => g.topic_id));
  const weak = Object.entries(topicStats)
    .filter(([id, t]) => topicName[id] && !gapIds.has(id) && t.n >= 3 && (t.ok / t.n < 0.75 || t.sureWrong > 0))
    .sort((a, b) => a[1].ok / a[1].n - b[1].ok / b[1].n)
    .slice(0, 10)
    // Derse göre gruplu (velinin isteği, 2026-11-10): ders öğrencinin ders sırasıyla, ders içinde en zayıftan başlayarak.
    .sort((a, b) => studentSubjects(state.student).indexOf(topicName[a[0]].subject) - studentSubjects(state.student).indexOf(topicName[b[0]].subject));
  const youtube = youtubeSearch;
  // Zayıf konunun yanlış soruları (velinin isteği, 2026-11-09: öğretmeniyle üstünden geçebilsinler): "Yanlış soruları
  // göster" açılınca son 30 günün tekrarlarındaki yanlışları ve denemelerdeki yanlış ya da boşları soruyla birlikte listeler.
  // Soru metinleri açılınca yüklenir. Veli her sorunun altından benzer sorularla deneyebilir (checkButton).
  const topicWrongs = (id, t) => {
    const slot = h('div', { class: 'topic-wrongs stack', style: 'gap: 10px', hidden: true });
    let loaded = false;
    const btn = h('button', { class: 'block', 'aria-expanded': 'false', onclick: async () => {
      slot.hidden = !slot.hidden;
      btn.setAttribute('aria-expanded', String(!slot.hidden));
      if (slot.hidden || loaded) return;
      loaded = true;
      fill(slot, h('p', { class: 'small muted' }, 'Yükleniyor…'));
      try {
        const wrongRevs = reviews30.filter((r) => r.questions?.topic_id === id && !r.correct).sort((a, b) => (a.answered_at < b.answered_at ? 1 : -1));
        const [qs, exs] = await Promise.all([
          wrongRevs.length ? q(sb.from('questions').select('id, stem, choices, answer, solution, image_path, styles, variant_of').in('id', [...new Set(wrongRevs.map((r) => r.question_id))])) : [],
          t.examMiss ? q(sb.from('exam_questions').select('id, q_no, outcome, student_answer, correct_answer, image_path, solution, styles, question_id, diagnosis_text, misconception, exams(name, exam_date), questions!exam_questions_question_id_fkey(stem, choices, image_path)')
            .eq('student_id', s).eq('topic_id', id).neq('outcome', 'dogru').order('created_at', { ascending: false })) : [],
        ]);
        const byId = Object.fromEntries(qs.map((x) => [x.id, x]));
        const trackName = { mistake: 'hata tekrarı', topic: 'konu tekrarı', extra: 'ek çalışma', practice: 'konu çalışması', deneme: 'deneme', check: 'veli/öğretmen denemesi' };
        const revCards = wrongRevs.map((r) => {
          const qn = byId[r.question_id];
          return h('div', { class: 'stack', style: 'gap: 6px; padding-top: 10px; border-top: 1px solid var(--rule)' },
            h('p', { class: 'small muted' }, [fmtDate(localDate(new Date(r.answered_at))), trackName[r.track],
              r.needs_help ? 'boş geçti' : null, CONFIDENCE_LEVELS.find(([c]) => c === r.confidence)?.[1]].filter(Boolean).join(' · ')),
            qn ? studyCard(...reviewStudy(r, qn, id))
              : h('p', { class: 'small muted' }, 'Soru artık havuzda değil.'));
        });
        const examCards = exs.map((e) => h('div', { class: 'stack', style: 'gap: 6px; padding-top: 10px; border-top: 1px solid var(--rule)' },
          h('p', { class: 'small muted' }, `${e.exams?.name || 'Deneme'} · ${e.q_no}. soru · ${fmtDate(e.exams?.exam_date)} · ${e.outcome === 'bos' ? 'boş' : 'yanlış'}`),
          studyCard(...examStudy(e, id))));
        fill(slot, revCards.length || examCards.length
          ? [h('p', { class: 'small muted' }, `${revCards.length + examCards.length} soru. Öğretmeniyle ya da birlikte üstünden geçin.`), ...revCards, ...examCards]
          : h('p', { class: 'small muted' }, 'Son 30 günde bu konuda yanlış soru bulunamadı.'));
      } catch (e) {
        loaded = false;
        fill(slot, h('p', { class: 'small error' }, 'Sorular yüklenemedi, tekrar dene.'));
      }
    } }, `Yanlış soruları göster (${t.n - t.ok})`);
    return [btn, slot];
  };
  const weakCards = h('section', { class: 'stack' },
    h('h2', {}, 'Zayıf konular'),
    h('p', { class: 'small muted' }, 'Son 30 günün tekrarları ve denemeler. Başarısı %75’in altında olan ya da emin olduğu hâlde yanlış yaptığı konular.'),
    weak.length ? weak.map(([id, t], i) => [
      // Dersin ilk kartından önce ders başlığı.
      i === 0 || topicName[weak[i - 1][0]].subject !== topicName[id].subject
        ? h('h3', { class: 'weak-group', style: 'margin: 8px 0 0' }, `${SUBJECTS[topicName[id].subject]?.name || topicName[id].subject} · ${weak.filter(([k]) => topicName[k].subject === topicName[id].subject).length} konu`) : null,
      h('div', { class: 'card' },
      h('div', { class: 'spread' },
        h('div', { class: 'row' }, subjTag(topicName[id].subject), h('b', {}, topicName[id].name)),
        h('span', { class: 'tag ' + (t.ok / t.n < 0.5 ? 'red' : 'amber') }, `%${Math.round((t.ok / t.n) * 100)}`)),
      h('p', { class: 'small' }, `${t.n} sorunun ${t.ok} tanesi doğru` +
        (t.examMiss ? ` · denemelerde ${t.examMiss} yanlış/boş` : '') +
        (t.sureWrong ? ` · ${t.sureWrong} kez emin ama yanlış` : '') +
        (t.lucky ? ` · ${t.lucky} kez tahminle doğru` : '')),
      t.misconceptions.length ? h('div', { class: 'note teacher small' }, h('b', {}, 'Görülen yanılgı: '), t.misconceptions[t.misconceptions.length - 1]) : null,
      // Konunun özel ders notu, eksik konu kapandıktan sonra da (velinin isteği, 2026-11-11: "bu güzel notu kaldırmış olabilir miyiz?").
      noteOf[id] && !gaps.some((g) => g.topic_id === id) ? tutorNoteDetails(noteOf[id]) : null,
      topicName[id].kazanim ? h('p', { class: 'small muted' }, 'Kapsam: ' + topicName[id].kazanim) : null,
      t.n - t.ok > 0 ? topicWrongs(id, t) : null,
      h('a', { class: 'btn', href: youtube(topicName[id].name), target: '_blank', rel: 'noopener' }, 'YouTube’da konu anlatımı'))])
      : h('div', { class: 'card flat' }, h('p', { class: 'muted small' },
          Object.keys(topicStats).length ? 'Şu an zayıf görünen konu yok.' : `${studentName || 'Öğrenci'} soru çözdükçe burada konu konu başarı görünecek.`)));

  // Tekrarlarda gelişim: son 8 haftanın tekrarları ayrıca okunur (rapor 30 günü okur); okunamazsa kart görünmez.
  const reviewTrendCard = (() => {
    const box = h('section', { class: 'card stack review-trend-card', style: 'gap: 8px', hidden: true });
    box.ready = (async () => {
      const from = addDays(localDate(), -(REVIEW_TREND_WEEKS * 7 - 1));
      const rows = await pagesAtOnce((count) => sb.from('reviews').select('id, track, correct, confidence, confident, answered_at, questions(subject)', count ? { count: 'exact' } : undefined)
        .eq('student_id', s).eq('voided', false).in('track', Object.keys(REVIEW_TREND_GROUP)).gte('answered_at', parseDay(from).toISOString()));
      const tr = reviewTrend(rows, localDate(), visibleSubjects());
      if (!tr.mistake.n && !tr.topic.n) return;
      const pc = (x) => (x == null ? '–' : `%${Math.round(x)}`);
      const word = { up: 'yükseldi', down: 'düştü', same: 'hemen hemen aynı kaldı' };
      const tag = (c) => h('span', { class: 'tag ' + (c.dir === 'up' ? 'green' : c.dir === 'down' ? 'red' : '') },
        c.dir === 'same' ? 'aynı' : `${c.diff > 0 ? '+' : '−'}${Math.abs(Math.round(c.diff))} puan`);
      const line = (name, g) => (g.n ? h('p', {}, h('b', {}, name + ': '),
        g.change ? [`doğru oranı önceki 4 haftada ${pc(g.change.prev)}, son 4 haftada ${pc(g.change.last)}: `, h('b', {}, word[g.change.dir]), '. ', tag(g.change),
          g.sure ? h('span', { class: 'small muted' }, ` Emin ve doğru: ${pc(g.sure.prev)} → ${pc(g.sure.last)}.`) : null]
          : `yön söylemek için iki dönemde de en az ${REVIEW_TREND_HALF} soru gerekir; şimdilik yetmiyor.`) : null);
      const W = 320, H = 120, L = 30, R = 8, T = 8, B = 8, n = tr.weeks.length;
      const x = (i) => L + (i * (W - L - R)) / (n - 1), y = (p) => T + (1 - p / 100) * (H - T - B);
      const path = (group) => {
        const pts = tr.weeks.map((w, i) => ({ i, c: w[group] })).filter((p) => p.c.n);
        const solid = pts.filter((p) => p.c.n >= REVIEW_TREND_THIN); // az sorulu hafta çizgiye girmez, yalnızca soluk nokta
        return (solid.length > 1 ? `<polyline class="${group}" points="${solid.map((p) => `${x(p.i).toFixed(1)},${y(tr.pct(p.c)).toFixed(1)}`).join(' ')}"/>` : '')
          + pts.map((p) => `<circle class="${group}${p.c.n < REVIEW_TREND_THIN ? ' thin' : ''}" cx="${x(p.i).toFixed(1)}" cy="${y(tr.pct(p.c)).toFixed(1)}" r="3.5"/>`).join('');
      };
      const chart = h('div', { class: 'net-trend review-trend', 'aria-hidden': 'true' });
      chart.innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="100%" style="max-width: 520px">`
        + [0, 50, 100].map((g) => `<line x1="${L}" x2="${W - R}" y1="${y(g)}" y2="${y(g)}"/><text x="${L - 4}" y="${y(g) + 3}">%${g}</text>`).join('')
        + path('topic') + path('mistake') + '</svg>';
      const cellText = (c) => (c.n ? `${pc(tr.pct(c))} (${c.n})` : '–');
      const subjectRows = tr.bySubject.filter((b) => b.change).sort((a, b) => a.change.diff - b.change.diff);
      fill(box,
        h('h2', {}, 'Tekrarlarda gelişim'),
        h('p', { class: 'small muted' }, 'Son 8 hafta. Doğru oranı: o hafta çözdüğü tekrar sorularının yüzde kaçını doğru yaptığı.'),
        line('Hata tekrarı', tr.mistake), line('Konu soruları', tr.topic),
        chart,
        h('div', { class: 'legend' }, h('span', { class: 'lg-mistake' }, 'Hata tekrarı'), h('span', { class: 'lg-topic' }, 'Konu soruları')),
        h('div', { class: 'scroll-x' }, h('table', {},
          h('thead', {}, h('tr', {}, h('th', {}, 'Hafta'), h('th', {}, 'Hata tekrarı'), h('th', {}, 'Konu soruları'), h('th', {}, 'Emin ve doğru'))),
          h('tbody', {}, [...tr.weeks].reverse().map((w) => { const all = { n: w.mistake.n + w.topic.n, sure: w.mistake.sure + w.topic.sure };
            return h('tr', {}, h('td', {}, `${fmtDate(w.from)} – ${fmtDate(w.to)}`), h('td', { class: 'num' }, cellText(w.mistake)), h('td', { class: 'num' }, cellText(w.topic)),
              h('td', { class: 'num' }, all.n ? pc(tr.pct(all, 'sure')) : '–')); })))),
        subjectRows.length ? [h('h3', {}, 'Ders ders (önceki 4 hafta → son 4 hafta)'), h('div', { class: 'scroll-x' }, h('table', {},
          h('thead', {}, h('tr', {}, h('th', {}, 'Ders'), h('th', {}, 'Önceki'), h('th', {}, 'Son'), h('th', {}, 'Değişim'))),
          h('tbody', {}, subjectRows.map((b) => h('tr', {}, h('td', {}, SUBJECTS[b.subject]?.name || b.subject),
            h('td', { class: 'num' }, pc(b.change.prev)), h('td', { class: 'num' }, pc(b.change.last)), h('td', {}, tag(b.change)))))))] : null,
        h('p', { class: 'small muted' }, `Parantez içi o haftaki soru sayısıdır; ${REVIEW_TREND_THIN} sorudan az olan hafta çizgide soluk görünür. Konu soruları: konu tekrarı, ek çalışma ve "bu konudan soru çöz". Hata tekrarında oranın düşük başlaması olağandır: orada yalnızca daha önce yanlış yaptığı sorular ve benzerleri sorulur.`));
      box.hidden = false;
    })().catch((e) => { console.error(e); });
    return box;
  })();

  // Son 14 günün tekrar performansı
  const perf = reviews.length ? (() => {
    const bySub = {};
    for (const r of reviews) {
      const s = r.questions?.subject; if (!s) continue;
      bySub[s] ||= { n: 0, ok: 0, slow: 0, sureWrong: 0, luckyRight: 0 };
      bySub[s].n++; if (r.correct) bySub[s].ok++;
      if (r.duration_sec > maxSeconds(s)) bySub[s].slow++;
      if (!r.correct && r.confidence >= 75) bySub[s].sureWrong++;
      if (r.correct && r.confidence && r.confidence <= 50) bySub[s].luckyRight++;
    }
    const days = new Set(reviews.map((r) => r.answered_at.slice(0, 10))).size;
    const sureWrong = Object.values(bySub).reduce((a, b) => a + b.sureWrong, 0);
    return h('section', { class: 'card' },
      h('h2', {}, 'Son 14 gün tekrarlar'),
      h('p', { class: 'small muted' }, `${reviews.length} soru, ${days} farklı günde.`),
      h('div', { class: 'scroll-x' }, h('table', {},
        h('thead', {}, h('tr', {}, h('th', {}, 'Ders'), h('th', {}, 'Soru'), h('th', {}, 'Doğru'), h('th', {}, 'Süreyi aşan'), h('th', {}, 'Emin ama yanlış'), h('th', {}, 'Tahminle doğru'))),
        h('tbody', {}, studentSubjects(state.student).filter((s) => bySub[s]).map((s) => h('tr', {},
          h('td', {}, SUBJECTS[s].name), h('td', {}, bySub[s].n),
          h('td', {}, `%${Math.round((bySub[s].ok / bySub[s].n) * 100)}`),
          h('td', {}, `%${Math.round((bySub[s].slow / bySub[s].n) * 100)}`),
          h('td', {}, bySub[s].sureWrong),
          h('td', {}, bySub[s].luckyRight)))))),
      sureWrong ? h('p', { class: 'small' }, h('b', {}, 'Emin ama yanlış'), ' cevaplar en önemli sinyal: genelde yanlış öğrenilmiş bir kavramı gösterir. Özel derste öncelik bunlara verilmeli.') : null);
  })() : null;

  // Yaklaşan yük
  const upcoming = [0, 1, 2, 3, 4, 5, 6].map((d) => {
    const day = addDays(today, d);
    return { day, n: items.filter((i) => i.state === 'active' && (d === 0 ? i.due_date <= day : i.due_date === day)).length };
  });
  const maxUp = Math.max(1, ...upcoming.map((u) => u.n));
  const load = h('section', { class: 'card' },
    h('h2', {}, 'Önümüzdeki 7 gün'),
    h('p', { class: 'small muted' }, 'Günü gelen tekrar maddesi sayısı (hata + konu).'),
    upcoming.map((u, i) => bar(i === 0 ? 'Bugün' : parseDay(u.day).toLocaleDateString(LOCALE, { weekday: 'long' }), u.n, maxUp, 'var(--accent)')));

  // İşleme durumu
  const job = h('section', { class: 'card' },
    h('h2', {}, 'Yüklemeler'),
    subs.length ? subs.map((s) => h('div', { class: 'stack', style: 'gap: 4px' },
      h('div', { class: 'spread' }, h('span', {}, subLabel(s)), statusTag(s.status)),
      subWhen(s),
      s.result_note ? h('p', { class: 'small muted' }, s.result_note) : null)) : h('p', { class: 'muted' }, 'Henüz yükleme yok.'),
    feedbackRows.length ? h('p', { class: 'small muted' },
      `Soru bildirimi: ${feedbackRows.length}. Kontrol edilen ${feedbackRows.filter((f) => f.status === 'checked').length}, ` +
      `hatalı bulunan ${feedbackRows.filter((f) => f.verdict === 'soru_hatali').length}.`) : null,
    lastRun ? h('p', { class: 'small muted' }, `Saatlik görev en son ${new Date(lastRun).toLocaleString(LOCALE, { dateStyle: 'medium', timeStyle: 'short' })} çalıştı.`) : null);

  // Rapor bölümleri sekmelerde (velinin isteği, 2026-11-10): sayfa çok uzamıştı. Seçilen sekme bu tarayıcıda hatırlanır.
  // Sekmeye dokununca yalnızca o sekmenin bölümleri görünür (velinin isteği, 2026-11-20: "Gün gün çalışmaya basınca yalnızca
  // o görünsün"): önceden sekmelerin üstünde her zaman duran deneme kutusu Denemeler'e, mesaj kutusu kendi sekmesine,
  // birlikte bakılacaklar (soru varsa, sayısıyla) kendi sekmesine taşındı.
  // Advice comes first (parents only) and opens by itself when it says something new; otherwise the remembered tab opens.
  const advice = state.profile.role === 'parent' ? parentAdvice(reviews30, today, {
    plan: Math.min(planTotal(dailyPlan(state.student)), planNow?.daily_questions ?? Infinity), together: togetherRows.length }) : null;
  const openTab = (id) => tabs.open(id);
  openTab.has = (id) => id === 'zayif' || (id === 'birlikte' && togetherRows.length > 0);
  const tabs = reportTabs([
    advice ? ['tavsiye', 'Tavsiye', () => [adviceCard(advice, openTab)]] : null,
    ['gun', 'Gün gün çalışma', () => [dayReport(reviews30, items, topicName)]],
    togetherRows.length ? ['birlikte', `Birlikte bakılacaklar (${togetherRows.length})`, () => [togetherBox(togetherRows)]] : null,
    state.profile.role === 'parent' ? ['mesaj', 'Mesaj', () => [messageBox()]] : null,
    ['bildirdikleri', 'Bildirdiği sorular', () => emptyNote([reportedBox(), poemBox()],
      'Henüz "Soruda sorun var" dediği bir soru ya da tamamladığı bir şiir yok.')],
    ['denemeler', 'Denemeler', () => [trendCard, tiles, h('section', { class: 'card' }, h('h2', {}, 'Denemeler'), examTable), subjects, styles, misconceptions]],
    // En üstte derse ve konuya göre yanlış grafiği (velinin isteği, 2026-11-21: "öğretmenleri görsün"; export.js).
    ['zayif', 'Zayıf konular', () => [reportMissChart(reviews30, eqs, topicName), gapCards, weakCards, stuckBox(), causes, pastNoteCards]], // "Yanlışlar nereden geliyor?" burada (velinin isteği, 2026-11-10)
    ['son14', 'Son 14 gün', () => [reviewTrendCard, perf, load]],
    ['yuklemeler', 'Yüklemeler', () => [state.profile.role === 'parent' ? planAskCard() : null, job].filter(Boolean)],
    ['diger', 'Kelime · Klavye · Kitap', () => emptyNote([wordBox(), typingBox(), booksBox()],
      'Henüz kelime kartı, klavye dersi ya da okuduğu kitap yok.',
      state.profile.role !== 'parent' ? null : !isTrStudent(state.student)
        ? 'Klavye dersleri Ayarlar\'daki Günlük plan\'dan açılır.'
        : 'Kelime kartları ve klavye dersleri Ayarlar\'daki Günlük plan\'dan açılır.')],
  ].filter(Boolean), advice && adviceIsNew(s, advice) ? 'tavsiye' : null);
  render(
    h('header', { class: 'stack', style: 'gap: 4px' },
      h('p', { class: 'label' }, isTeacherView() ? 'Öğretmen görünümü' : 'Veli raporu'), h('h1', {}, studentName ? `${studentName} nasıl gidiyor?` : 'Nasıl gidiyor?'),
      isLgsStudent(state.student) ? h('p', { class: 'muted' }, `LGS'ye ${daysBetween(today, (state.student || state.profile).lgs_date)} gün var.`)
        : h('p', { class: 'muted' }, state.student.grade === 0 ? 'Anaokulu · pratik' : `${state.student.grade}. sınıf · pratik`)),
    // Sekmeler başlığın hemen altında (velinin isteği, 2026-11-16: "en üste getir, görünmüyor altlarda"), seçili sekmenin
    // bölümleri hemen sekmelerin altında; aralarında başka kart yok.
    // BİLSEM sözlü çalışma açıksa velinin ve öğretmenin kartı (oral.js); kapalıysa hiçbir şey.
    oralCard(),
    tabs.bar,
    tabs.body);
}
// Bölümleri verisi gelince görünen (yoksa gizli kalan) sekmede hepsi gizli kalırsa kısa bir açıklama (velinin isteği,
// 2026-11-20: Kelime · Klavye · Kitap sekmesi "burası boş"). Bölümler box.ready ile verisinin geldiğini bildirir.
function emptyNote(boxes, ...lines) {
  const note = h('div', { class: 'card flat stack empty-note', style: 'gap: 4px', hidden: true },
    lines.filter(Boolean).map((l) => h('p', { class: 'muted small' }, l)));
  Promise.all(boxes.map((b) => b.ready)).then(() => { note.hidden = boxes.some((b) => !b.hidden); });
  return [...boxes, note];
}
// Rapor sekmeleri: [kimlik, başlık, bölümleri üreten işlev]. Bölümler ilk açılışta üretilir (hepsi bir kez), yalnızca seçili
// sekmeninki görünür. Seçim localStorage'da (defter.reportTab) durur; o sekme artık yoksa (ör. birlikte bakılacak soru
// kalmadıysa) ilk sekme açılır. { bar: sekme düğmeleri, body: bölümler } döner; düğmeye dokununca bölüm görünür, sekmeler
// ekranın üstünden taşmışsa sayfa sekmelere kayar.
function reportTabs(tabs, first = null) {
  let current = 'gun';
  try { current = localStorage.getItem('defter.reportTab') || 'gun'; } catch (e) { /* önemli değil */ }
  if (first) current = first; // for this visit only; the remembered choice does not change
  if (!tabs.some(([id]) => id === current)) current = tabs[0][0];
  const panels = Object.fromEntries(tabs.map(([id, , make]) => [id, h('div', { class: 'stack report-panel', 'data-tab': id, hidden: id !== current }, make())]));
  const chips = tabs.map(([id, label]) => h('button', { class: 'chip', 'aria-pressed': String(id === current), 'data-tab': id, onclick: () => {
    current = id;
    try { localStorage.setItem('defter.reportTab', id); } catch (e) { /* önemli değil */ }
    chips.forEach((c) => c.setAttribute('aria-pressed', String(c.dataset.tab === id)));
    Object.entries(panels).forEach(([k, p]) => { p.hidden = k !== id; });
    if (bar.getBoundingClientRect().top < 0) bar.scrollIntoView({ behavior: reduceMotion() ? 'auto' : 'smooth', block: 'start' });
  } }, label));
  const body = h('div', { class: 'stack report-tabs' }, ...Object.values(panels));
  const bar = h('div', { class: 'chips report-bar', role: 'tablist', 'aria-label': 'Rapor bölümleri' }, chips);
  return { bar, body, open: (id) => { chips.find((c) => c.dataset.tab === id)?.click(); bar.scrollIntoView({ block: 'start' }); } };
}

/* Advice card (parents only, first tab of the report). Each advice: what the records show, then one thing to do. The numbers
   cannot know the reason, so the card says "ask your child" and never blames the child or names a diagnosis. BETA: new rules. */
function adviceText(a) {
  const plan = a.plan ? `Günlük soru sayısını azaltın, ${a.plan} soru yeter: az ama her gün.` : null;
  switch (a.id) {
    case 'early': return { title: 'Tavsiye için henüz erken', say: ['Birkaç gün çalışınca burada ne yapabileceğinizi yazacağız.'], do: ['Az da olsa her gün çalışması yeterli.'] };
    case 'new': return { title: 'Yeni başladı', say: ['İlk hafta alışma haftasıdır, sonuçlara bakmayın.'], do: ['Her gün aynı saatte kısa bir çalışma alışkanlığı kurun.'] };
    case 'steady': return { title: 'Düzenli çalışıyor', say: [`Son 7 günün ${a.days} gününde çalıştı. Asıl başarı bu: az da olsa her gün.`], do: ['Bunu ona söyleyin. Soru sayısını artırmak için acele etmeyin.'] };
    case 'gaps': return { title: 'Arada boş günler var', say: [`Son 7 günün ${a.days} gününde çalıştı.`, 'Az da olsa her gün çalışmak, bir günde çok soru çözmekten daha değerlidir.'],
      do: [plan, 'Her gün aynı saatte 10 dakika ayırın.'], settings: !!a.plan };
    case 'rare': return { title: 'Çalışma seyrekleşti', say: [a.days ? `Son 7 günün yalnızca ${a.days} gününde çalıştı.` : 'Son 7 günde düzenli çalıştığı bir gün yok.',
      a.usual ? `Önceki üç haftada haftada yaklaşık ${a.usual} gün çalışıyordu.` : null,
      a.good ? `O haftalarda denediği soruların %${a.good} kadarı doğruydu: sorun bilgisi değil, isteği ya da zamanı olabilir.` : null,
      'Hastalık, gezi ya da sınav haftası da olabilir.'],
      do: [plan, 'Birkaç soruyla yeniden başlayın. İlk günlerde yanında oturun, cevabı kendisi versin.'], settings: !!a.plan };
    case 'skips': return { title: 'Çok soruyu denemeden geçiyor', say: [
      a.fast ? `Son 7 günde ${a.n} sorunun ${a.blank} tanesini "birlikte bakalım" deyip boş geçti, çoğunu birkaç saniyede.` : `Son 7 günde ${a.n} sorunun ${a.blank} tanesini "birlikte bakalım" deyip boş geçti.`,
      a.ok != null ? `Denediği soruların %${a.ok} kadarı doğru.` : null,
      a.same ? 'Bu oran önceki haftalara göre düşmemiş: bilgisi gerilemiş görünmüyor, sıkılmış ya da bunalmış olabilir.' : null],
      do: [plan, 'Kızmadan hangisinin zor geldiğini sorun. Günde 10 dakika oturup boş geçtiklerinden 2-3 tanesine birlikte bakın.'], tab: ['birlikte', 'Birlikte bakılacakları aç'], settings: !!a.plan };
    case 'rushes': return { title: 'Bazı soruları acele cevaplıyor', say: [`Son 7 günde cevapladığı ${a.n} sorunun ${a.k} tanesi birkaç saniyede verilmiş yanlış cevap.`],
      do: ['Bitirdiği için değil, dikkatle okuduğu için övün. Az soru, sakin okuma yeter.'] };
    case 'hard': return { title: 'Bir derste zorlanıyor', say: [h('b', {}, SUBJECTS[a.subject]?.name || a.subject), ': ', `son 4 haftada uğraştığı ${a.n} sorunun ${a.right} tanesi doğru.`, ' ', `Öbür derslerde doğru oranı %${a.rest}.`], joined: true,
      do: ['Tek bir konu seçin, önce anlatımına birlikte bakın, sonra birkaç soru çözsün.'], tab: ['zayif', 'Zayıf konuları aç'] };
    case 'old': return { title: 'Hep zorlandığı sorularla karşılaşıyor', say: [`Son 7 günde sorularının %${a.share} kadarı daha önce yanlış yaptıklarından geldi. Bu, hevesini kırabilir.`],
      do: ['Arada iyi bildiği bir konudan da birkaç soru çözsün.'] };
    case 'together': return { title: 'Birlikte bakmanızı bekleyen sorular var', say: [`${a.n} soru bekliyor.`], do: ['Hepsi birden değil, günde 2-3 tanesi yeter.'], tab: ['birlikte', 'Birlikte bakılacakları aç'] };
    case 'fixed': return { title: 'Bunu övün', say: [`Son 7 günde eski yanlışlarından gelen ${a.n} soruyu doğru yaptı.`], do: ['Ona "Geçen sefer yapamadığını bu kez yaptın" deyin.'] };
    default: return null;
  }
}
// New advice for this child on this device: the set of advices differs from the one shown last (numbers alone do not count).
function adviceIsNew(student, list) {
  if (list.every((a) => a.tone === 'info')) return false; // "too early" is no reason to take the first place
  const key = 'defter.advice.' + student, now = list.map((a) => a.id).join();
  try {
    if (localStorage.getItem(key) === now) return false;
    localStorage.setItem(key, now);
    return true;
  } catch (e) { return false; }
}
function adviceCard(list, openTab) {
  return h('section', { class: 'card stack advice-card', style: 'gap: 14px' },
    h('div', { class: 'row' }, h('h2', {}, 'Bu hafta için tavsiye'), betaTag()),
    list.map((a) => {
      const x = adviceText(a);
      if (!x) return null;
      const say = x.say.filter(Boolean), todo = x.do.filter(Boolean);
      return h('div', { class: `advice advice-${a.tone} stack`, 'data-advice': a.id, style: 'gap: 6px' },
        h('h3', {}, x.title),
        x.joined ? h('p', {}, say) : say.map((p) => h('p', {}, p)),
        h('div', { class: 'note stack', style: 'gap: 4px' }, h('b', { class: 'small' }, a.tone === 'good' ? 'Ne diyebilirsiniz?' : 'Ne yapabilirsiniz?'), todo.map((p) => h('p', {}, p))),
        x.settings ? h('button', { onclick: () => go('settings') }, 'Günlük planı aç') : null,
        x.tab && openTab.has(x.tab[0]) ? h('button', { onclick: () => openTab(x.tab[0]) }, x.tab[1]) : null);
    }),
    h('p', { class: 'small muted' }, 'Bu tavsiyeler uygulamadaki sayılardan çıkar. Nedenini sayılar bilemez; en doğrusunu çocuğunuza sorarak öğrenirsiniz.'));
}

/* Gün gün çalışma (son 30 gün): seçili günde konu konu kaç soru, kaçı doğru, kaçı yanlış, ne kadar sürdü.
   Her yanlış için "anladı mı?": kendi beyanı ve aynı konudan sonra çözdüğü sorulardaki sonuç.
   Tahminle (emin değilken) doğru cevap anlamış sayılmaz. */
function dayReport(reviews, items, topicName) {
  const box = h('section', { class: 'card stack' });
  const today = localDate();
  const dayOf = (r) => localDate(new Date(r.answered_at));
  const byTime = (a, b) => (a.answered_at < b.answered_at ? -1 : 1);
  const itemById = Object.fromEntries(items.map((i) => [i.id, i]));
  const solid = (r) => r.correct && !(r.confidence && r.confidence <= 50);
  const trackName = { mistake: 'hata tekrarı', topic: 'konu tekrarı', extra: 'ek çalışma', practice: 'konu çalışması', deneme: 'deneme', check: 'veli/öğretmen denemesi' };
  let day = today;

  // "Anlamadım" ya da "birlikte bakalım" dediyse tek doğru yetmez: çözümü yeni okumuş olabilir.
  const verdictFor = (r) => {
    const later = reviews.filter((x) => x.questions?.topic_id === r.questions?.topic_id && x.answered_at > r.answered_at);
    const ok = later.filter(solid).length;
    const saidNo = r.understood === false || r.needs_help;
    if (!later.length) return saidNo ? [r.needs_help ? 'Birlikte bakılacak' : 'Anlamadım dedi', 'red', 'Bu konudan henüz yeni soru çözmedi.']
      : [r.understood ? 'Anladım dedi, henüz sınanmadı' : 'Henüz belli değil', 'amber', 'Bu konudan henüz yeni soru çözmedi.'];
    const detail = `Sonra bu konudan ${later.length} soru çözdü: ${ok} doğru` + (later.length - ok ? `, ${later.length - ok} yanlış ya da tahmin.` : '.');
    if (ok === later.length && !(saidNo && ok < 2)) return ['Anlamış görünüyor', 'green', detail];
    return ok ? ['Kısmen oturdu', 'amber', detail] : ['Hâlâ zorlanıyor', 'red', detail];
  };

  // Soru metni sadece açılınca yüklenir; open verilirse açık ve yüklenmiş gelir (tablodaki sayıya dokununca).
  const questionDetails = (r, open = false) => {
    const body = h('div', { class: 'stack', style: 'gap: 4px; margin-top: 6px' }, h('p', { class: 'small muted' }, 'Yükleniyor…'));
    const d = h('details', {}, h('summary', { class: 'small' }, 'Soruyu göster'), body);
    const load = async () => {
      if (d.dataset.loaded) return;
      d.dataset.loaded = '1';
      try {
        // Soru birlikte çöz kartı olarak açılır (velinin isteği, 2026-11-10: cevap açık geliyordu): cevap ve çözüm gizli,
        // çocuk yeniden çözer; "Cevabı göster" eski görünümü verir.
        const qn = await q(sb.from('questions').select('id, topic_id, stem, choices, answer, solution, image_path, styles, variant_of').eq('id', r.question_id).single());
        fill(body, studyCard(...reviewStudy(r, qn)));
      } catch (e) {
        delete d.dataset.loaded;
        fill(body, h('p', { class: 'small muted' }, 'Soru yüklenemedi.'));
      }
    };
    d.addEventListener('toggle', () => { if (d.open) load(); });
    if (open) { d.open = true; load(); }
    return d;
  };
  // Tablodaki doğru ya da yanlış sayısına dokununca o konunun o günkü soruları tablonun altında açılır (velinin isteği,
  // 2026-11-09: sayılara basınca soru gelmiyordu). picked: { day, id: konu, kind: 'wrong' | 'right' }; aynı sayıya yeniden
  // dokunmak ya da "Kapat" kapatır.
  let picked = null;
  const isPicked = (id, kind) => !!picked && picked.day === day && picked.id === id && picked.kind === kind;
  const countBtn = (id, kind, text) => h('button', { class: 'num-link', 'aria-expanded': String(isPicked(id, kind)),
    'aria-label': `${topicName[id]?.name || 'Konu'}: ${kind === 'wrong' ? 'yanlış ve boş' : 'doğru'} soruları göster`,
    onclick: () => { picked = isPicked(id, kind) ? null : { day, id, kind }; draw(); document.querySelector('#app .picked-rows')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); } }, text);
  const pickedPanel = (rows) => {
    if (!picked || picked.day !== day) return null;
    const list = rows.filter((r) => (r.questions?.topic_id || '?') === picked.id && (picked.kind === 'wrong' ? !r.correct : r.correct));
    return h('div', { class: 'card flat stack picked-rows', style: 'gap: 8px' },
      h('div', { class: 'spread' },
        h('b', {}, `${topicName[picked.id]?.name || 'Konu'} · ${picked.kind === 'wrong' ? 'yanlış ve boş' : 'doğru'} sorular (${list.length})`),
        h('button', { class: 'ghost small', onclick: () => { picked = null; draw(); } }, 'Kapat')),
      list.map((r) => h('div', { class: 'stack', style: 'gap: 4px; padding-top: 8px; border-top: 1px solid var(--rule)' },
        h('p', { class: 'small muted' }, [
          new Date(r.answered_at).toLocaleTimeString(LOCALE, { hour: '2-digit', minute: '2-digit' }), trackName[r.track],
          r.needs_help ? 'boş geçti' : null, CONFIDENCE_LEVELS.find(([c]) => c === r.confidence)?.[1],
          fmtDuration(r.duration_sec || 0) + (r.hint_used ? ', ipucuyla' : ''),
        ].filter(Boolean).join(' · ')),
        questionDetails(r, true))));
  };

  const draw = () => {
    const rows = reviews.filter((r) => dayOf(r) === day).sort(byTime);
    const days = [...new Set(reviews.map(dayOf))].sort();
    const prev = days.filter((d) => d < day).pop();
    const next = days.find((d) => d > day) || today;
    const label = day === today ? 'Bugün' : day === addDays(today, -1) ? 'Dün'
      : parseDay(day).toLocaleDateString(LOCALE, { weekday: 'long', day: 'numeric', month: 'long' });
    const nav = h('div', { class: 'spread' },
      h('button', { class: 'ghost small', disabled: !prev || null, onclick: () => { day = prev; draw(); } }, '‹ Önceki'),
      h('b', {}, label),
      h('button', { class: 'ghost small', disabled: day === today || null, onclick: () => { day = next; draw(); } }, 'Sonraki ›'));
    if (!rows.length) {
      return fill(box, h('h2', {}, 'Gün gün çalışma'), nav,
        h('p', { class: 'muted small' }, day === today ? 'Bugün henüz soru çözmedi.' : 'Bu gün soru çözmemiş.'));
    }

    const ok = rows.filter((r) => r.correct).length;
    const blank = rows.filter((r) => r.needs_help).length;
    const sec = rows.reduce((a, r) => a + (r.duration_sec || 0), 0);
    const tracks = {};
    rows.forEach((r) => { tracks[r.track] = (tracks[r.track] || 0) + 1; });
    const oldMistakes = rows.filter((r) => r.track === 'mistake');

    const byTopic = {};
    for (const r of rows) {
      const t = byTopic[r.questions?.topic_id || '?'] ||= { subject: r.questions?.subject, n: 0, ok: 0, sec: 0 };
      t.n++; if (r.correct) t.ok++; t.sec += r.duration_sec || 0;
      if (r.needs_help) t.blank = (t.blank || 0) + 1;
    }
    const topicRows = Object.entries(byTopic).sort((a, b) =>
      (studentSubjects(state.student).indexOf(a[1].subject) - studentSubjects(state.student).indexOf(b[1].subject)) || ((topicName[a[0]]?.sort ?? 0) - (topicName[b[0]]?.sort ?? 0)));

    // Yanlışlar derse göre gruplanır (velinin isteği, 2026-11-09): Türkçe yanlışları bir arada, sonra öbür dersler, dersin
    // sırasıyla; ders içinde çözdüğü saate göre.
    const subjRank = (r) => { const i = studentSubjects(state.student).indexOf(r.questions?.subject); return i < 0 ? 99 : i; };
    const wrongs = rows.filter((r) => !r.correct).map((r) => ({ r, v: verdictFor(r) })).sort((a, b) => subjRank(a.r) - subjRank(b.r));
    const wrongCount = {};
    wrongs.forEach(({ r }) => { const s = r.questions?.subject || '?'; wrongCount[s] = (wrongCount[s] || 0) + 1; });
    const tally = {};
    wrongs.forEach(({ v }) => { tally[v[1]] = (tally[v[1]] || 0) + 1; });

    fill(box,
      h('h2', {}, 'Gün gün çalışma'),
      nav,
      h('p', {}, `${rows.length} soru · ${ok} doğru · ${rows.length - ok - blank} yanlış` + (blank ? ` · ${blank} boş` : '') + ` · ${fmtMinutes(sec)}`),
      h('p', { class: 'small muted' }, Object.keys(trackName).filter((k) => tracks[k]).map((k) => `${tracks[k]} ${trackName[k]}`).join(' · ')
        + (oldMistakes.length ? `. Eski yanlışlarından gelen ${oldMistakes.length} sorunun ${oldMistakes.filter(solid).length} tanesini emin olarak doğru yaptı.` : '')),
      h('div', { class: 'scroll-x' }, h('table', {},
        h('thead', {}, h('tr', {}, h('th', {}, 'Konu'), h('th', {}, 'Soru'), h('th', {}, 'Doğru'), h('th', {}, 'Yanlış'), h('th', {}, 'Süre'))),
        h('tbody', {}, topicRows.map(([id, t]) => h('tr', {},
          h('td', {}, h('div', {}, topicName[id]?.name || '—'), h('div', { class: 'small muted' }, SUBJECTS[t.subject]?.name || '')),
          h('td', {}, t.n), h('td', {}, t.ok ? countBtn(id, 'right', t.ok) : 0),
          h('td', { style: t.n - t.ok ? 'color: var(--red); font-weight: 600' : null },
            t.n - t.ok ? countBtn(id, 'wrong', t.n - t.ok - (t.blank || 0) + (t.blank ? ` +${t.blank} boş` : '')) : 0),
          h('td', { class: 'num' }, fmtMinutes(t.sec))))))),
      h('p', { class: 'small muted' }, 'Doğru ya da yanlış sayısına dokununca o sorular açılır.'),
      pickedPanel(rows),
      wrongs.length ? [
        h('h3', { style: 'margin-top: 8px' }, 'Yanlışlarını anladı mı?'),
        h('p', { class: 'small muted' }, [
          tally.green ? `${tally.green} tanesinde sonra doğru yaptı` : null,
          tally.amber ? `${tally.amber} tanesi henüz belli değil ya da kısmen oturdu` : null,
          tally.red ? `${tally.red} tanesinde hâlâ zorlanıyor` : null,
        ].filter(Boolean).join(', ') + '. Kendi "anladım / anlamadım" cevabı ve aynı konudan sonraki sorulara bakılır.'),
        wrongs.map(({ r, v }, i) => {
          const it = itemById[r.item_id];
          const conf = CONFIDENCE_LEVELS.find(([c]) => c === r.confidence)?.[1];
          const subj = r.questions?.subject || '?';
          // Dersin ilk yanlışından önce ders başlığı: "Türkçe · 3 yanlış".
          const head = i === 0 || (wrongs[i - 1].r.questions?.subject || '?') !== subj
            ? h('h4', { class: 'wrong-group', style: 'margin: 14px 0 0' }, `${SUBJECTS[subj]?.name || 'Diğer'} · ${wrongCount[subj]} yanlış`) : null;
          return [head, h('div', { class: 'stack', style: 'gap: 4px; padding: 10px 0; border-top: 1px solid var(--rule)' },
            h('div', { class: 'spread' },
              h('div', { class: 'row' }, subjTag(r.questions?.subject), h('span', { class: 'small' }, topicName[r.questions?.topic_id]?.name || '')),
              h('span', { class: 'tag ' + v[1] }, v[0])),
            h('p', { class: 'small muted' }, [
              new Date(r.answered_at).toLocaleTimeString(LOCALE, { hour: '2-digit', minute: '2-digit' }),
              trackName[r.track], conf, fmtDuration(r.duration_sec || 0) + (r.hint_used ? ', ipucuyla' : ''),
            ].filter(Boolean).join(' · ')),
            h('p', { class: 'small' }, (r.needs_help ? 'Boş geçti, "birlikte bakalım" dedi. ' : '') + v[2]
              + (r.understood === true ? ' Kendisi "anladım" dedi.' : r.understood === false ? ' Kendisi "anlamadım" dedi.' : '')
              + (r.confidence >= 75 ? ' Emin olduğu hâlde yanlış: kavram yanılgısı olabilir.' : '')
              + (r.together_at ? ` Birlikte baktınız (${fmtDate(localDate(new Date(r.together_at)))}).` : '')),
            it && it.state === 'active' && it.due_date > day ? h('p', { class: 'small muted' }, `Bu konu tekrar soruları ${fmtDate(it.due_date)} günü gelecek.`) : null,
            questionDetails(r))];
        })] : h('p', { class: 'small', style: 'color: var(--green)' }, 'Bu gün hiç yanlışı yok.'));
  };
  draw();
  return box;
}

function tile(label, value, sub) {
  return h('div', { class: 'tile' }, h('span', { class: 'label' }, label), h('span', { class: 'v' }, value), sub ? h('span', { class: 'small muted' }, sub) : null);
}
function bar(label, value, max, color, unit = '') {
  return h('div', { class: 'bar' },
    h('span', {}, label),
    h('span', { class: 'track' }, h('i', { style: `width: ${(value / max) * 100}%; --subj: ${color}` })),
    h('b', { class: 'num', style: 'text-align: right' }, value + unit));
}
function splitBar(label, counts) {
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  return h('div', { class: 'stack', style: 'gap: 6px' },
    h('div', { class: 'spread small' }, h('span', {}, label), h('span', { class: 'muted num' }, total ? `${total} soru` : 'veri yok')),
    h('div', { class: 'split' }, total ? Object.keys(GROUP_LABEL).map((k) =>
      counts[k] ? h('i', { style: `width: ${(counts[k] / total) * 100}%; background: ${GROUP_COLOR[k]}`, title: `${GROUP_LABEL[k]}: ${counts[k]}` }) : null) : null),
    total ? h('div', { class: 'small muted' }, Object.keys(GROUP_LABEL).filter((k) => counts[k]).map((k) => `${GROUP_LABEL[k]} %${Math.round((counts[k] / total) * 100)}`).join(' · ')) : null);
}

// ---------------------------------------------------------------- başlat

// Ödemeden dönüş (plan.js, payReturned). PayTR sayfası uygulamanın içindeki çerçevede açıldığı için dönüş adresi de
// çerçevenin içinde açılabilir: o zaman asıl pencere bu adrese alınır.
const payBack = (location.search.match(/[?&]odeme=(tamam|olmadi)\b/) || [])[1];
if (payBack && window.top !== window.self) {
  try { window.top.location.replace(location.href); } catch (e) { /* başka kökenin içindeyiz: dokunulmaz */ }
} else if (payBack) {
  history.replaceState(history.state, '', location.pathname + location.hash);
  // plan.js bu dosyadan sonra yüklenir: sayfa hazır olmadan çağrılmaz (2026-12-24, deneme ödemesinde bulundu)
  const payRun = () => payReturned(payBack);
  if (document.readyState === 'complete') payRun(); else window.addEventListener('load', payRun);
}

// Kendini güncellemeden gelinmişse adresteki ?v= temizlenir (giriş bağlantılarının #... kısmına dokunulmaz).
if (/[?&]v=\d+/.test(location.search)) history.replaceState(history.state, '', location.pathname + location.hash);
checkForUpdate();

// Süresi dolmuş ya da kullanılmış bir giriş/sıfırlama bağlantısı açılırsa adres hatayla gelir.
const linkError = new URLSearchParams(location.hash.slice(1)).get('error_code');
if (linkError) {
  history.replaceState(null, '', location.pathname);
  setTimeout(() => toast(linkError === 'otp_expired'
    ? 'Bu bağlantının süresi dolmuş ya da daha önce kullanılmış. Şifrenle giriş yap ya da yeni bağlantı iste.'
    : 'Bağlantı açılamadı. Şifrenle giriş yap ya da yeni bağlantı iste.'), 600);
}

sb.auth.onAuthStateChange((event, session) => {
  if (event === 'SIGNED_OUT') viewLogin();
  // Aynı tarayıcıda başka sekmede başka biri giriş yaptıysa bu sekme yenilenir (2026-11-10: veli kardeşinin hesabıyla
  // girince açık kalan öbür sekme eski oturumu geri yazıp onu velinin hesabına döndürüyordu).
  if (session?.user && state.user && session.user.id !== state.user.id) { location.reload(); return; }
  if (event === 'PASSWORD_RECOVERY') {
    state.inRecovery = true;
    state.user = session?.user || state.user;
    viewNewPassword();
  }
});
// Öbür dosyalar (plan.js, feed.js...) bu dosyadan sonra yüklenir. Giriş, önden okumalar için planı hemen sorar (homeReads,
// planInfo): yeni sürümün ilk açılışında dosyalar henüz inmemişken başlarsa "planInfo is not defined" hatası veriyordu
// (v160-v162, 2026-12-11). Bütün dosyalar okunduktan sonra başlar.
const boot = () => start().catch((e) => render(failBox(e)));
if (document.readyState === 'loading') document.addEventListener('readystatechange', boot, { once: true }); else boot();
