import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'

// Mock imtihon: /mock?k=KALIT. Hamma tekshiruv va baholash serverda (supabase/06_mock.sql).

type Info = { key_ok: boolean; exam: number; open?: boolean; start: string; now: string; last_entry: string; dur_umumiy: number; dur_huquq: number }
type Login = {
  ok: boolean; err?: string; name: string; variant: 'umumiy' | 'huquq'; lang?: Lang; submitted: boolean; started: boolean
  start: string; last_entry: string; dur_min: number; now: string; certs: { subject: string; pct: number }[]; result: Result | null
}
type Item = { n: number; type: 'mc' | 'open'; stem: string; options: string[] }
type Section = { key: string; title: string; block: string; cert_pct: number; items: Item[] }
type Paper = { ok: boolean; err?: string; variant: string; name: string; deadline: string; now: string; sections: Section[]; draft: Record<string, string> }
type SecRes = { title: string; correct: number; credited: number; final: number; of: number; points: number; points_plain?: number }
type Result = { variant: string; res: Record<string, SecRes>; plain?: number; total?: number; with_cert?: number; late: boolean; cert_pending: boolean }

type Lang = 'uz' | 'ru'
let CODE_KEY = 'mock_code'
const ORDER = ['ona_tili', 'rus_tili', 'matematika', 'tarix', 'huquq', 'ingliz_tili']
const SUBJ: Record<Lang, Record<string, string>> = {
  uz: { ona_tili: 'Ona tili', rus_tili: 'Rus tili', matematika: 'Matematika', tarix: "O'zbekiston tarixi", huquq: 'Huquq', ingliz_tili: 'Ingliz tili' },
  ru: { ona_tili: 'Родной язык', rus_tili: 'Русский язык', matematika: 'Математика', tarix: 'История Узбекистана', huquq: 'Право', ingliz_tili: 'Английский язык' },
}
const D = {
  uz: {
    load: 'Yuklanmoqda…', title: 'Huquqologiya mock imtihoni', start: 'Boshlanish', tz: '(Toshkent vaqti)', entryUntil: (t: string) => `Kirish ${t} gacha.`,
    durs: (a: number, b: number) => `Umumiy test — ${a} daqiqa, faqat huquq — ${b} daqiqa.`, reg: "Ro'yxatdan o'tish", haveCode: 'Menda kod bor',
    noKey: "Ro'yxatdan o'tish uchun to'lovdan so'ng @Huquqologiya_admin yuborgan havoladan kiring. Agar ro'yxatdan o'tgan bo'lsangiz, shaxsiy kodingizni kiriting.",
    yourCode: 'Shaxsiy kodingiz', enter: 'Kirish', pctErr: "Sertifikat foizini 1–100 oralig'ida kiriting.", fileErr: 'Har bir sertifikat uchun rasm yoki PDF yuklang.',
    sizeErr: 'Fayl hajmi 10 MB dan oshmasin.', upErr: "Faylni yuklab bo'lmadi: ", registered: "Siz ro'yxatdan o'tdingiz. Shaxsiy kodingiz:",
    saveCode: "Kodni yozib oling yoki skrinshot qiling. Boshqa qurilmadan kirsangiz shu kod kerak bo'ladi.", cont: 'Davom etish',
    name: 'Ism familiya', phone: 'Telefon', tg: 'Telegram (ixtiyoriy)', variant: 'Variant', lang: 'Til / Язык',
    vU: 'Umumiy test', vUd: '90 savol: ona tili, matematika, tarix, huquq, ingliz tili · 180 daqiqa',
    vH: 'Faqat huquq', vHd: '45 topshiriq, Milliy sertifikat namunasi, RASH bilan baholanadi · 90 daqiqa',
    certs: 'Sertifikatlar (ixtiyoriy)', certsD: "Sertifikatda necha foiz yozilgan bo'lsa, shu fan savollarining shuncha foizi to'g'ri hisoblanadi. Fanni ishlasangiz ham bo'ladi: yuqori natija olinadi. Sertifikat tekshirilgandan keyin hisobga olinadi.",
    pct: 'Foiz, masalan 86', certNo: 'Sertifikat raqami', remove: 'Olib tashlash', addCert: "+ Sertifikat qo'shish", sending: 'Yuborilmoqda…',
    other: 'Boshqa kod bilan kirish', hello: 'Assalomu alaykum,', code: 'Kodingiz', min: 'daqiqa', certCheck: '(tekshirilmoqda)',
    until: 'Test boshlanishiga', startBtn: 'Testni boshlash', opensAt: (t: string) => `Tugma soat ${t} da ochiladi. Sahifani yopsangiz ham bo'ladi: qaytib kirsangiz kod eslab qolinadi.`,
    started: 'Test boshlandi!', startedD: "Vaqt «Boshlash» tugmasini bosganingizdan hisoblanadi. Javoblar avtomatik saqlanadi.", opening: 'Ochilmoqda…',
    late: 'Kirish vaqti tugagan.', retry: 'Internet bilan muammo, qayta urinilmoqda… ', answered: 'Javob berildi', finish: 'Yakunlash', finishTest: 'Testni yakunlash',
    sure: 'Testni yakunlaysizmi?', sureD: "Yakunlagandan keyin javoblarni o'zgartirib bo'lmaydi.", back: 'Qaytish', answer: 'Javob:',
    certNote: (p: number) => ` · sertifikat ${p}% (tekshirilgach hisobga olinadi)`, done: (n: string) => `${n}, test yakunlandi`, correct: "to'g'ri javob",
    rasch: "Yakuniy ball (0–75) va daraja RASH modeli bo'yicha barcha ishtirokchilar natijasi asosida hisoblanadi va @Huquqologiya_kurs kanalida e'lon qilinadi.",
    of189: 'ball (189 dan)', ifCert: 'Sertifikat tasdiqlansa:', ifCert2: 'ball. Sertifikatlar tekshirilmoqda.', lateRes: 'Javoblar vaqt tugaganidan keyin keldi va hisobga olinmadi.',
    subj: 'Fan', right: "To'g'ri", pts: 'Ball', cert: 'sert.', winners: "G'oliblar @Huquqologiya_kurs kanalida e'lon qilinadi.",
    bMain: 'Majburiy blok', b1: 'Asosiy blok — 1-fan', b2: 'Asosiy blok — 2-fan', bMs: 'Milliy sertifikat namunasi', copyNo: 'Nusxa olish o\'chirilgan',
  },
  ru: {
    load: 'Загрузка…', title: 'Пробный экзамен Huquqologiya', start: 'Начало', tz: '(по Ташкенту)', entryUntil: (t: string) => `Вход до ${t}.`,
    durs: (a: number, b: number) => `Общий тест — ${a} минут, только право — ${b} минут.`, reg: 'Регистрация', haveCode: 'У меня есть код',
    noKey: 'Для регистрации войдите по ссылке, которую прислал @Huquqologiya_admin после оплаты. Если вы уже зарегистрированы, введите свой личный код.',
    yourCode: 'Ваш личный код', enter: 'Войти', pctErr: 'Укажите процент сертификата от 1 до 100.', fileErr: 'Загрузите фото или PDF для каждого сертификата.',
    sizeErr: 'Размер файла не должен превышать 10 МБ.', upErr: 'Не удалось загрузить файл: ', registered: 'Вы зарегистрированы. Ваш личный код:',
    saveCode: 'Запишите код или сделайте скриншот. Он понадобится для входа с другого устройства.', cont: 'Продолжить',
    name: 'Имя и фамилия', phone: 'Телефон', tg: 'Telegram (необязательно)', variant: 'Вариант', lang: 'Til / Язык',
    vU: 'Общий тест', vUd: '90 вопросов: русский язык, математика, история, право, английский язык · 180 минут',
    vH: 'Только право', vHd: '45 заданий, образец Национального сертификата, оценка по модели Раша · 90 минут',
    certs: 'Сертификаты (необязательно)', certsD: 'Сколько процентов указано в сертификате, столько процентов вопросов этого предмета засчитывается верными. Можно и решать предмет: берётся лучший результат. Сертификат учитывается после проверки.',
    pct: 'Процент, например 86', certNo: 'Номер сертификата', remove: 'Удалить', addCert: '+ Добавить сертификат', sending: 'Отправка…',
    other: 'Войти с другим кодом', hello: 'Здравствуйте,', code: 'Ваш код', min: 'минут', certCheck: '(на проверке)',
    until: 'До начала теста', startBtn: 'Начать тест', opensAt: (t: string) => `Кнопка откроется в ${t}. Можно закрыть страницу: при повторном входе код сохранится.`,
    started: 'Тест начался!', startedD: 'Время отсчитывается с момента нажатия «Начать». Ответы сохраняются автоматически.', opening: 'Открывается…',
    late: 'Время входа истекло.', retry: 'Проблема с интернетом, повторная попытка… ', answered: 'Отвечено', finish: 'Завершить', finishTest: 'Завершить тест',
    sure: 'Завершить тест?', sureD: 'После завершения ответы изменить нельзя.', back: 'Назад', answer: 'Ответ:',
    certNote: (p: number) => ` · сертификат ${p}% (учитывается после проверки)`, done: (n: string) => `${n}, тест завершён`, correct: 'верных ответов',
    rasch: 'Итоговый балл (0–75) и уровень рассчитываются по модели Раша по результатам всех участников и будут объявлены в канале @Huquqologiya_kurs.',
    of189: 'баллов (из 189)', ifCert: 'Если сертификат подтвердится:', ifCert2: 'баллов. Сертификаты на проверке.', lateRes: 'Ответы пришли после окончания времени и не засчитаны.',
    subj: 'Предмет', right: 'Верно', pts: 'Балл', cert: 'серт.', winners: 'Победители будут объявлены в канале @Huquqologiya_kurs.',
    bMain: 'Обязательный блок', b1: 'Основной блок — 1-й предмет', b2: 'Основной блок — 2-й предмет', bMs: 'Образец Национального сертификата', copyNo: 'Копирование отключено',
  },
}
type Dict = typeof D.uz
const blockName = (t: Dict, key: string, variant: string) => variant === 'huquq' ? t.bMs : key === 'huquq' ? t.b1 : key === 'ingliz_tili' ? t.b2 : t.bMain
const getLang = (): Lang => localStorage.getItem('mock_lang') === 'ru' ? 'ru' : 'uz'

async function rpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(fn, args)
  if (error) throw new Error(error.message)
  return data as T
}

const OYLAR = ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr']
const MES = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря']
// Toshkent vaqti (UTC+5) bo'yicha: "15-dekabr, 20:00" / "15 декабря, 20:00"
function fmtTime(d: Date, lang: Lang = 'uz') {
  const t = new Date(d.getTime() + 5 * 3600000)
  const hm = `${String(t.getUTCHours()).padStart(2, '0')}:${String(t.getUTCMinutes()).padStart(2, '0')}`
  return lang === 'ru' ? `${t.getUTCDate()} ${MES[t.getUTCMonth()]}, ${hm}` : `${t.getUTCDate()}-${OYLAR[t.getUTCMonth()]}, ${hm}`
}
const fmtHM = (d: Date) => fmtTime(d).split(', ')[1]
function hms(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000)), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60
  return (h ? h + ':' : '') + String(m).padStart(2, '0') + ':' + String(x).padStart(2, '0')
}

function useServerClock(serverNow?: string) {
  const off = useRef(0)
  const [now, setNow] = useState(Date.now())
  useEffect(() => { if (serverNow) off.current = new Date(serverNow).getTime() - Date.now() }, [serverNow])
  useEffect(() => { const t = setInterval(() => setNow(Date.now() + off.current), 1000); return () => clearInterval(t) }, [])
  return now
}


function Shell({ children, lang, onLang }: { children: React.ReactNode; lang: Lang; onLang?: (l: Lang) => void }) {
  return (
    <div className="min-h-screen bg-bg">
      <header className="border-b border-line bg-white">
        <div className="mx-auto flex h-14 max-w-3xl items-center gap-3 px-4">
          <Link to="/" className="flex items-center gap-2 font-display text-lg font-bold text-ink no-underline">
            <img src={`${import.meta.env.BASE_URL}favicon-32.png`} alt="" className="h-7 w-7" />Huquqologiya
          </Link>
          <span className="ml-auto rounded-full bg-brand-soft px-3 py-1 text-xs font-semibold text-brand-dark">{lang === 'ru' ? 'Пробный экзамен' : 'Mock imtihon'}</span>
          {onLang && (
            <div className="flex overflow-hidden rounded-full border border-field text-xs font-semibold">
              {(['uz', 'ru'] as const).map(l => (
                <button key={l} onClick={() => onLang(l)} className={`border-0 px-2.5 py-1 ${lang === l ? 'bg-brand text-white' : 'bg-white text-ink'}`}>{l === 'uz' ? "O'zb" : 'Рус'}</button>
              ))}
            </div>
          )}
        </div>
      </header>
      <main className="mx-auto max-w-3xl px-4 py-6">{children}</main>
    </div>
  )
}

const Err = ({ t }: { t: string }) => <div role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-800">{t}</div>

export default function Mock() {
  const k = useMemo(() => new URLSearchParams(location.search).get('k') || '', [])
  const [info, setInfo] = useState<Info | null>(null)
  const [lang, setLangS] = useState<Lang>(getLang)
  const [code, setCode] = useState<string>('')
  const [err, setErr] = useState('')
  const setLang = (l: Lang) => { localStorage.setItem('mock_lang', l); setLangS(l) }
  useEffect(() => {
    rpc<Info>('mock_info', { p_key: k }).then(i => {
      CODE_KEY = `mock_code_${i.exam ?? 1}`
      setCode(localStorage.getItem(CODE_KEY) || (i.exam === 1 ? localStorage.getItem('mock_code') || '' : ''))
      setInfo(i)
    }).catch(e => setErr(e.message))
  }, [k])

  const saveCode = (c: string) => { localStorage.setItem(CODE_KEY, c); setCode(c) }
  const logout = () => { localStorage.removeItem(CODE_KEY); localStorage.removeItem('mock_code'); setCode('') }
  const t = D[lang]

  if (err) return <Shell lang={lang}><Err t={err} /></Shell>
  if (!info) return <Shell lang={lang}><div className="py-16 text-center text-muted">{t.load}</div></Shell>
  if (code) return <Participant code={code} onLogout={logout} uiLang={lang} />
  return <Shell lang={lang} onLang={setLang}><Entry info={info} k={k} onCode={saveCode} lang={lang} setLang={setLang} /></Shell>
}

// ---------- Kirish / ro'yxatdan o'tish ----------
function Entry({ info, k, onCode, lang, setLang }: { info: Info; k: string; onCode: (c: string) => void; lang: Lang; setLang: (l: Lang) => void }) {
  const t = D[lang]
  const now = useServerClock(info.now)
  const regOpen = info.key_ok && now <= new Date(info.last_entry).getTime()
  const [mode, setMode] = useState<'reg' | 'code'>(regOpen ? 'reg' : 'code')
  return (
    <div className="flex flex-col gap-5">
      <div className="card p-5">
        <h1 className="m-0 font-display text-2xl font-bold">{t.title}</h1>
        <p className="mb-0 mt-2 text-muted">
          {info.open ? (lang === 'ru' ? 'Тест открыт для всех, начать можно в любое время.' : 'Test hamma uchun ochiq, istalgan vaqtda boshlashingiz mumkin.') : <>{t.start}: <b className="text-ink">{fmtTime(new Date(info.start), lang)}</b> {t.tz}. {t.entryUntil(fmtHM(new Date(info.last_entry)))}</>} {t.durs(info.dur_umumiy, info.dur_huquq)}
        </p>
      </div>
      {regOpen && (
        <div className="flex gap-2">
          <button className={mode === 'reg' ? 'btn-primary' : 'btn-ghost'} onClick={() => setMode('reg')}>{t.reg}</button>
          <button className={mode === 'code' ? 'btn-primary' : 'btn-ghost'} onClick={() => setMode('code')}>{t.haveCode}</button>
        </div>
      )}
      {!info.key_ok && mode === 'code' && <div className="rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900">{t.noKey}</div>}
      {mode === 'reg' && regOpen ? <Register k={k} onCode={onCode} lang={lang} setLang={setLang} /> : <CodeForm onCode={onCode} lang={lang} />}
    </div>
  )
}

function CodeForm({ onCode, lang }: { onCode: (c: string) => void; lang: Lang }) {
  const t = D[lang]
  const [c, setC] = useState('')
  const [err, setErr] = useState('')
  const go = async (e: React.FormEvent) => {
    e.preventDefault(); setErr('')
    try {
      const r = await rpc<Login>('mock_login', { p_code: c })
      if (!r.ok) return setErr(r.err || 'Error')
      onCode(c.trim().toUpperCase())
    } catch (x) { setErr((x as Error).message) }
  }
  return (
    <form onSubmit={go} className="card flex flex-col gap-3 p-5">
      <label className="label">{t.yourCode}
        <input className="input uppercase tracking-widest" value={c} onChange={e => setC(e.target.value)} placeholder="M7KQ2P" maxLength={8} required />
      </label>
      {err && <Err t={err} />}
      <button className="btn-primary">{t.enter}</button>
    </form>
  )
}

type CertRow = { subject: string; pct: string; number: string; file: File | null }

function Register({ k, onCode, lang, setLang }: { k: string; onCode: (c: string) => void; lang: Lang; setLang: (l: Lang) => void }) {
  const t = D[lang]
  const [f, setF] = useState({ name: '', phone: '', telegram: '', variant: 'umumiy' as 'umumiy' | 'huquq' })
  const [certs, setCerts] = useState<CertRow[]>([])
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [done, setDone] = useState('')
  const set = (p: Partial<typeof f>) => setF(o => ({ ...o, ...p }))
  const setCert = (i: number, p: Partial<CertRow>) => setCerts(cs => cs.map((c, j) => j === i ? { ...c, ...p } : c))
  const subjects = ORDER.filter(s => lang === 'ru' ? s !== 'ona_tili' : s !== 'rus_tili')

  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setErr('')
    const list = f.variant === 'umumiy' ? certs : []
    for (const c of list) {
      const p = parseFloat(c.pct.replace(',', '.'))
      if (!(p > 0 && p <= 100)) return setErr(t.pctErr)
      if (!c.file) return setErr(t.fileErr)
      if (c.file.size > 10 * 1024 * 1024) return setErr(t.sizeErr)
    }
    setBusy(true)
    try {
      const up = []
      for (const c of list) {
        const ext = (c.file!.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 5)
        const path = `sert/${crypto.randomUUID()}.${ext}`
        const { error } = await supabase.storage.from('mock').upload(path, c.file!, { contentType: c.file!.type || undefined })
        if (error) throw new Error(t.upErr + error.message)
        up.push({ subject: c.subject, pct: parseFloat(c.pct.replace(',', '.')), number: c.number, file: path })
      }
      const r = await rpc<{ ok: boolean; code?: string; err?: string }>('mock_register', {
        p_key: k, p_name: f.name, p_phone: f.phone, p_tg: f.telegram, p_variant: f.variant, p_certs: up, p_lang: lang,
      })
      if (!r.ok) throw new Error(r.err)
      localStorage.setItem(CODE_KEY, r.code!)
      setDone(r.code!)
    } catch (x) { setErr((x as Error).message) } finally { setBusy(false) }
  }

  if (done) return (
    <div className="card flex flex-col items-center gap-3 p-6 text-center">
      <div className="text-muted">{t.registered}</div>
      <div className="font-display text-4xl font-bold tracking-[0.3em] text-brand">{done}</div>
      <p className="m-0 max-w-md text-sm text-muted">{t.saveCode}</p>
      <button className="btn-primary" onClick={() => onCode(done)}>{t.cont}</button>
    </div>
  )

  return (
    <form onSubmit={submit} className="card flex flex-col gap-4 p-5">
      <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
        <legend className="mb-1.5 text-sm font-medium">{t.lang}</legend>
        <div className="grid grid-cols-2 gap-2">
          {(['uz', 'ru'] as const).map(l => (
            <label key={l} className={`flex cursor-pointer items-center gap-2 rounded-xl border p-3 font-semibold ${lang === l ? 'border-brand bg-brand-soft/40' : 'border-field bg-white'}`}>
              <input type="radio" name="lang" checked={lang === l} onChange={() => { setLang(l); setCerts([]) }} />{l === 'uz' ? "O'zbekcha" : 'Русский'}
            </label>
          ))}
        </div>
      </fieldset>
      <label className="label">{t.name}<input className="input" value={f.name} onChange={e => set({ name: e.target.value })} required minLength={3} maxLength={80} /></label>
      <label className="label">{t.phone}<input className="input" type="tel" value={f.phone} onChange={e => set({ phone: e.target.value })} required placeholder="+998 __ ___ __ __" maxLength={30} /></label>
      <label className="label">{t.tg}<input className="input" value={f.telegram} onChange={e => set({ telegram: e.target.value })} placeholder="@username" maxLength={40} /></label>
      <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
        <legend className="mb-1.5 text-sm font-medium">{t.variant}</legend>
        {([['umumiy', t.vU, t.vUd], ['huquq', t.vH, t.vHd]] as const).map(([v, tt, d]) => (
          <label key={v} className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3 ${f.variant === v ? 'border-brand bg-brand-soft/40' : 'border-field bg-white'}`}>
            <input type="radio" name="variant" className="mt-1" checked={f.variant === v} onChange={() => set({ variant: v })} />
            <span><b>{tt}</b><br /><span className="text-sm text-muted">{d}</span></span>
          </label>
        ))}
      </fieldset>
      {f.variant === 'umumiy' && (
        <div className="flex flex-col gap-3">
          <div className="text-sm font-medium">{t.certs}</div>
          <p className="m-0 text-sm text-muted">{t.certsD}</p>
          {certs.map((c, i) => (
            <div key={i} className="grid gap-2 rounded-xl border border-line p-3 sm:grid-cols-2">
              <select className="input" value={c.subject} onChange={e => setCert(i, { subject: e.target.value })}>
                {subjects.map(v => <option key={v} value={v}>{SUBJ[lang][v]}</option>)}
              </select>
              <input className="input" inputMode="decimal" placeholder={t.pct} value={c.pct} onChange={e => setCert(i, { pct: e.target.value })} required />
              <input className="input" placeholder={t.certNo} value={c.number} onChange={e => setCert(i, { number: e.target.value })} maxLength={40} />
              <input className="input pt-2.5 text-sm" type="file" accept="image/*,application/pdf" onChange={e => setCert(i, { file: e.target.files?.[0] || null })} required />
              <button type="button" className="btn-ghost sm:col-span-2" onClick={() => setCerts(cs => cs.filter((_, j) => j !== i))}>{t.remove}</button>
            </div>
          ))}
          {certs.length < 5 && (
            <button type="button" className="btn-ghost self-start" onClick={() => setCerts(cs => [...cs, { subject: 'ingliz_tili', pct: '', number: '', file: null }])}>{t.addCert}</button>
          )}
        </div>
      )}
      {err && <Err t={err} />}
      <button className="btn-primary" disabled={busy}>{busy ? t.sending : t.reg}</button>
    </form>
  )
}

// ---------- Ishtirokchi ----------
function Participant({ code, onLogout, uiLang }: { code: string; onLogout: () => void; uiLang: Lang }) {
  const [me, setMe] = useState<Login | null>(null)
  const [paper, setPaper] = useState<Paper | null>(null)
  const [result, setResult] = useState<Result | null>(null)
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const now = useServerClock(me?.now)
  const lang: Lang = me?.lang || uiLang
  const t = D[lang]

  const load = useCallback(async () => {
    try {
      const r = await rpc<Login>('mock_login', { p_code: code })
      if (!r.ok) { setErr(r.err || 'Error'); return }
      setMe(r)
      if (r.submitted && r.result) setResult(r.result)
    } catch (x) { setErr((x as Error).message) }
  }, [code])
  useEffect(() => { load() }, [load])

  const start = useCallback(async () => {
    setBusy(true); setErr('')
    try {
      const p = await rpc<Paper>('mock_start', { p_code: code })
      if (!p.ok) setErr(p.err || 'Error'); else setPaper(p)
    } catch (x) { setErr((x as Error).message) } finally { setBusy(false) }
  }, [code])

  // Avval boshlagan bo'lsa (sahifa yangilansa), testga darhol qaytaramiz
  useEffect(() => { if (me?.started && !me.submitted && !paper) start() }, [me, paper, start])

  if (result) return <Shell lang={lang}><ResultView r={result} name={me?.name || ''} lang={lang} /></Shell>
  if (paper) return <Exam code={code} paper={paper} onDone={setResult} lang={lang} />
  if (!me) return <Shell lang={lang}>{err ? <div className="flex flex-col gap-3"><Err t={err} /><button className="btn-ghost self-start" onClick={onLogout}>{t.other}</button></div> : <div className="py-16 text-center text-muted">{t.load}</div>}</Shell>

  const st = new Date(me.start).getTime(), last = new Date(me.last_entry).getTime()
  return (
    <Shell lang={lang}>
      <div className="card flex flex-col items-center gap-3 p-6 text-center">
        <div className="text-muted">{t.hello} <b className="text-ink">{me.name}</b></div>
        <div className="text-sm text-muted">{t.code}: <b className="tracking-widest text-ink">{code}</b> · {t.variant}: <b className="text-ink">{me.variant === 'huquq' ? t.vH : t.vU}</b> · {me.dur_min} {t.min}</div>
        {me.certs.length > 0 && <div className="text-sm text-muted">{t.certs}: {me.certs.map(c => `${c.subject} ${c.pct}%`).join(', ')} {t.certCheck}</div>}
        {now < st ? (
          <>
            <div className="mt-2 text-sm text-muted">{t.until}</div>
            <div className="font-display text-5xl font-bold text-brand tabular-nums">{hms(st - now)}</div>
            <button className="btn-primary" disabled>{t.startBtn}</button>
            <p className="m-0 text-sm text-muted">{t.opensAt(fmtHM(new Date(st)))}</p>
          </>
        ) : now <= last || me.started ? (
          <>
            <div className="font-display text-xl font-bold">{t.started}</div>
            <p className="m-0 text-sm text-muted">{t.startedD}</p>
            <button className="btn-primary h-14 px-8 text-lg" disabled={busy} onClick={start}>{busy ? t.opening : t.startBtn}</button>
          </>
        ) : (
          <div className="font-semibold text-red-700">{t.late}</div>
        )}
        {err && <Err t={err} />}
        <button className="mt-2 border-0 bg-transparent text-sm text-muted underline" onClick={onLogout}>{t.other}</button>
      </div>
    </Shell>
  )
}

function Exam({ code, paper, onDone, lang }: { code: string; paper: Paper; onDone: (r: Result) => void; lang: Lang }) {
  const t = D[lang]
  const lsKey = `mock_ans_${code}`
  const [ans, setAns] = useState<Record<string, string>>(() => {
    let local: Record<string, string> = {}
    try { local = JSON.parse(localStorage.getItem(lsKey) || '{}') } catch { /* bo'sh */ }
    return { ...(paper.draft || {}), ...local }
  })
  const secs = useMemo(() => [...paper.sections].sort((a, b) => ORDER.indexOf(a.key) - ORDER.indexOf(b.key)), [paper])
  const [si, setSi] = useState(0)
  const [confirm, setConfirm] = useState(false)
  const [sending, setSending] = useState(false)
  const [err, setErr] = useState('')
  const now = useServerClock(paper.now)
  const deadline = new Date(paper.deadline).getTime()
  const ansRef = useRef(ans)
  const dirty = useRef(false)
  const sent = useRef(false)

  useEffect(() => { ansRef.current = ans; localStorage.setItem(lsKey, JSON.stringify(ans)) }, [ans, lsKey])

  const submit = useCallback(async () => {
    if (sent.current) return
    sent.current = true; setSending(true); setErr('')
    for (let i = 0; i < 5; i++) {
      try {
        const r = await rpc<Result & { ok: boolean; err?: string }>('mock_submit', { p_code: code, p_answers: ansRef.current })
        if (!r.ok) { setErr(r.err || 'Error'); if (r.err?.includes('allaqachon') || r.err?.includes('уже')) location.reload(); break }
        localStorage.removeItem(lsKey)
        onDone(r); return
      } catch (x) { setErr(t.retry + (x as Error).message); await new Promise(z => setTimeout(z, 3000)) }
    }
    sent.current = false; setSending(false)
  }, [code, lsKey, onDone, t])

  // har 20 soniyada serverga saqlash
  useEffect(() => {
    const tm = setInterval(() => {
      if (!dirty.current || sent.current) return
      dirty.current = false
      rpc('mock_save', { p_code: code, p_answers: ansRef.current }).catch(() => { dirty.current = true })
    }, 20000)
    return () => clearInterval(tm)
  }, [code])

  const left = deadline - now
  useEffect(() => { if (left <= 0 && !sent.current) submit() }, [left, submit])

  const put = (key: string, v: string) => { dirty.current = true; setAns(a => ({ ...a, [key]: v })) }
  const sec = secs[si]
  const total = secs.reduce((n, s) => n + s.items.length, 0)
  const answered = secs.reduce((n, s) => n + s.items.filter(it => (ans[`${s.key}_${it.n}`] || '').trim()).length, 0)
  const block = (e: React.SyntheticEvent) => e.preventDefault()
  const title = (k: string) => SUBJ[lang][k] || k

  return (
    <div className="min-h-screen bg-bg" onCopy={block} onCut={block} onContextMenu={block}>
      <header className="sticky top-0 z-20 border-b border-line bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-3xl items-center gap-3 px-4 py-2">
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm font-semibold">{paper.name}</div>
            <div className="text-xs text-muted">{t.answered}: {answered}/{total}</div>
          </div>
          <div className={`rounded-xl px-3 py-1.5 font-display text-xl font-bold tabular-nums ${left < 5 * 60000 ? 'bg-red-100 text-red-700' : 'bg-brand-soft text-brand-dark'}`}>{hms(left)}</div>
          <button className="btn-primary" disabled={sending} onClick={() => setConfirm(true)}>{t.finish}</button>
        </div>
        {secs.length > 1 && (
          <nav className="mx-auto flex max-w-3xl gap-1.5 overflow-x-auto px-4 pb-2">
            {secs.map((s, i) => {
              const a = s.items.filter(it => (ans[`${s.key}_${it.n}`] || '').trim()).length
              return (
                <button key={s.key} onClick={() => { setSi(i); scrollTo(0, 0) }}
                  className={`shrink-0 rounded-full border px-3 py-1.5 text-sm font-semibold ${i === si ? 'border-brand bg-brand text-white' : 'border-field bg-white text-ink'}`}>
                  {title(s.key)} <span className="opacity-70">{a}/{s.items.length}</span>
                </button>
              )
            })}
          </nav>
        )}
      </header>
      <main className="mx-auto max-w-3xl select-none px-4 py-5">
        <div className="mb-4">
          <h2 className="m-0 font-display text-xl font-bold">{title(sec.key)}</h2>
          <div className="text-sm text-muted">{blockName(t, sec.key, paper.variant)}{sec.cert_pct > 0 && t.certNote(sec.cert_pct)}</div>
        </div>
        <ol className="m-0 flex list-none flex-col gap-4 p-0">
          {sec.items.map(it => {
            const key = `${sec.key}_${it.n}`
            return (
              <li key={key} id={key} className="card p-4">
                <div className="flex gap-2">
                  <span className="font-bold text-brand">{it.n}.</span>
                  <div className="mock-stem min-w-0 flex-1" dangerouslySetInnerHTML={{ __html: it.stem }} />
                </div>
                {it.type === 'mc' ? (
                  <div className="mt-3 grid gap-2">
                    {it.options.map((o, j) => {
                      const L = 'ABCD'[j], on = ans[key] === L
                      return (
                        <label key={L} className={`flex cursor-pointer items-start gap-3 rounded-xl border px-3 py-2.5 ${on ? 'border-brand bg-brand-soft/50' : 'border-line bg-white hover:bg-bg'}`}>
                          <input type="radio" className="sr-only" name={key} checked={on} onChange={() => put(key, L)} />
                          <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-sm font-bold ${on ? 'bg-brand text-white' : 'bg-bg text-ink'}`}>{L}</span>
                          <span className="pt-0.5" dangerouslySetInnerHTML={{ __html: o }} />
                        </label>
                      )
                    })}
                  </div>
                ) : (
                  <input className="input mt-3 select-text" placeholder={t.answer} value={ans[key] || ''} maxLength={150}
                    onPaste={block} onChange={e => put(key, e.target.value)} autoComplete="off" />
                )}
              </li>
            )
          })}
        </ol>
        <div className="mt-6 flex flex-wrap gap-2">
          {si > 0 && <button className="btn-ghost" onClick={() => { setSi(si - 1); scrollTo(0, 0) }}>← {title(secs[si - 1].key)}</button>}
          {si < secs.length - 1
            ? <button className="btn-primary ml-auto" onClick={() => { setSi(si + 1); scrollTo(0, 0) }}>{title(secs[si + 1].key)} →</button>
            : <button className="btn-primary ml-auto" onClick={() => setConfirm(true)}>{t.finishTest}</button>}
        </div>
        {err && <div className="mt-4"><Err t={err} /></div>}
      </main>
      {confirm && (
        <div className="fixed inset-0 z-30 flex items-end justify-center bg-black/40 p-4 sm:items-center" role="dialog" aria-modal="true">
          <div className="card w-full max-w-sm p-5">
            <div className="font-display text-lg font-bold">{t.sure}</div>
            <p className="text-sm text-muted">{t.answered}: {answered}/{total}. {t.sureD}</p>
            <div className="flex gap-2">
              <button className="btn-ghost flex-1" onClick={() => setConfirm(false)}>{t.back}</button>
              <button className="btn-primary flex-1" disabled={sending} onClick={() => { setConfirm(false); submit() }}>{sending ? t.sending : t.finish}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

function ResultView({ r, name, lang }: { r: Result; name: string; lang: Lang }) {
  const t = D[lang]
  const keys = ORDER.filter(k => r.res[k])
  const huquq = r.variant === 'huquq'
  return (
    <div className="card flex flex-col gap-4 p-6">
      <div className="text-center">
        <div className="text-muted">{t.done(name)}</div>
        {huquq ? (
          <>
            <div className="mt-2 font-display text-5xl font-bold text-brand">{r.res.huquq?.correct}/{r.res.huquq?.of}</div>
            <div className="text-sm text-muted">{t.correct}</div>
            <p className="mx-auto mb-0 mt-3 max-w-md text-sm text-muted">{t.rasch}</p>
          </>
        ) : (
          <>
            <div className="mt-2 font-display text-5xl font-bold text-brand">{r.plain ?? r.total}</div>
            <div className="text-sm text-muted">{t.of189}</div>
            {r.cert_pending && (r.total ?? 0) !== (r.plain ?? 0) && (
              <p className="mx-auto mb-0 mt-3 max-w-md text-sm text-muted">{t.ifCert} <b className="text-ink">{r.total}</b> {t.ifCert2}</p>
            )}
          </>
        )}
        {r.late && <p className="text-sm text-red-700">{t.lateRes}</p>}
      </div>
      {!huquq && (
        <table className="w-full border-collapse text-sm">
          <thead><tr className="text-left text-muted"><th className="py-2">{t.subj}</th><th>{t.right}</th><th className="text-right">{t.pts}</th></tr></thead>
          <tbody>
            {keys.map(k => { const x = r.res[k]; return (
              <tr key={k} className="border-t border-line">
                <td className="py-2">{SUBJ[lang][k]}</td><td>{x.correct}/{x.of}{x.credited > x.correct && <span className="text-muted"> ({t.cert} {x.credited})</span>}</td>
                <td className="text-right font-semibold">{(x.points_plain ?? x.points)}</td>
              </tr>
            ) })}
          </tbody>
        </table>
      )}
      <p className="m-0 text-center text-sm text-muted">{t.winners}</p>
    </div>
  )
}
