import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'

// Mock imtihon: /mock?k=KALIT. Hamma tekshiruv va baholash serverda (supabase/06_mock.sql).

type Info = { key_ok: boolean; start: string; now: string; last_entry: string; dur_umumiy: number; dur_huquq: number }
type Login = {
  ok: boolean; err?: string; name: string; variant: 'umumiy' | 'huquq'; submitted: boolean; started: boolean
  start: string; last_entry: string; dur_min: number; now: string; certs: { subject: string; pct: number }[]; result: Result | null
}
type Item = { n: number; type: 'mc' | 'open'; stem: string; options: string[] }
type Section = { key: string; title: string; block: string; cert_pct: number; items: Item[] }
type Paper = { ok: boolean; err?: string; variant: string; name: string; deadline: string; now: string; sections: Section[]; draft: Record<string, string> }
type SecRes = { title: string; correct: number; credited: number; final: number; of: number; points: number; points_plain?: number }
type Result = { variant: string; res: Record<string, SecRes>; plain?: number; total?: number; with_cert?: number; late: boolean; cert_pending: boolean }

const CODE_KEY = 'mock_code'
const SUBJECTS = [['ona_tili', 'Ona tili'], ['matematika', 'Matematika'], ['tarix', "O'zbekiston tarixi"], ['huquq', 'Huquq'], ['ingliz_tili', 'Ingliz tili']]
const ORDER = ['ona_tili', 'matematika', 'tarix', 'huquq', 'ingliz_tili']

async function rpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(fn, args)
  if (error) throw new Error(error.message)
  return data as T
}

const OYLAR = ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr']
// Toshkent vaqti (UTC+5) bo'yicha: "15-dekabr, 20:00"
function fmtTime(d: Date) {
  const t = new Date(d.getTime() + 5 * 3600000)
  return `${t.getUTCDate()}-${OYLAR[t.getUTCMonth()]}, ${String(t.getUTCHours()).padStart(2, '0')}:${String(t.getUTCMinutes()).padStart(2, '0')}`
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

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-bg">
      <header className="border-b border-line bg-white">
        <div className="mx-auto flex h-14 max-w-3xl items-center gap-3 px-4">
          <Link to="/" className="flex items-center gap-2 font-display text-lg font-bold text-ink no-underline">
            <img src={`${import.meta.env.BASE_URL}favicon-32.png`} alt="" className="h-7 w-7" />Huquqologiya
          </Link>
          <span className="ml-auto rounded-full bg-brand-soft px-3 py-1 text-xs font-semibold text-brand-dark">Mock imtihon</span>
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
  const [code, setCode] = useState<string>(() => localStorage.getItem(CODE_KEY) || '')
  const [err, setErr] = useState('')
  useEffect(() => { rpc<Info>('mock_info', { p_key: k }).then(setInfo).catch(e => setErr(e.message)) }, [k])

  const saveCode = (c: string) => { localStorage.setItem(CODE_KEY, c); setCode(c) }
  const logout = () => { localStorage.removeItem(CODE_KEY); setCode('') }

  if (err) return <Shell><Err t={err} /></Shell>
  if (!info) return <Shell><div className="py-16 text-center text-muted">Yuklanmoqda…</div></Shell>
  if (code) return <Participant code={code} onLogout={logout} />
  return <Shell><Entry info={info} k={k} onCode={saveCode} /></Shell>
}

// ---------- Kirish / ro'yxatdan o'tish ----------
function Entry({ info, k, onCode }: { info: Info; k: string; onCode: (c: string) => void }) {
  const now = useServerClock(info.now)
  const regOpen = info.key_ok && now <= new Date(info.last_entry).getTime()
  const [mode, setMode] = useState<'reg' | 'code'>(regOpen ? 'reg' : 'code')
  return (
    <div className="flex flex-col gap-5">
      <div className="card p-5">
        <h1 className="m-0 font-display text-2xl font-bold">Huquqologiya mock imtihoni</h1>
        <p className="mb-0 mt-2 text-muted">
          Boshlanish: <b className="text-ink">{fmtTime(new Date(info.start))}</b> (Toshkent vaqti). Kirish {fmtHM(new Date(info.last_entry))} gacha.
          Umumiy test — {info.dur_umumiy} daqiqa, faqat huquq — {info.dur_huquq} daqiqa.
        </p>
      </div>
      {regOpen && (
        <div className="flex gap-2">
          <button className={mode === 'reg' ? 'btn-primary' : 'btn-ghost'} onClick={() => setMode('reg')}>Ro'yxatdan o'tish</button>
          <button className={mode === 'code' ? 'btn-primary' : 'btn-ghost'} onClick={() => setMode('code')}>Menda kod bor</button>
        </div>
      )}
      {!info.key_ok && mode === 'code' && (
        <div className="rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900">
          Ro'yxatdan o'tish uchun to'lovdan so'ng <b>@Huquqologiya_admin</b> yuborgan havoladan kiring. Agar ro'yxatdan o'tgan bo'lsangiz, shaxsiy kodingizni kiriting.
        </div>
      )}
      {mode === 'reg' && regOpen ? <Register k={k} onCode={onCode} /> : <CodeForm onCode={onCode} />}
    </div>
  )
}

function CodeForm({ onCode }: { onCode: (c: string) => void }) {
  const [c, setC] = useState('')
  const [err, setErr] = useState('')
  const go = async (e: React.FormEvent) => {
    e.preventDefault(); setErr('')
    try {
      const r = await rpc<Login>('mock_login', { p_code: c })
      if (!r.ok) return setErr(r.err || 'Xato')
      onCode(c.trim().toUpperCase())
    } catch (x) { setErr((x as Error).message) }
  }
  return (
    <form onSubmit={go} className="card flex flex-col gap-3 p-5">
      <label className="label">Shaxsiy kodingiz
        <input className="input uppercase tracking-widest" value={c} onChange={e => setC(e.target.value)} placeholder="M7KQ2P" maxLength={8} required />
      </label>
      {err && <Err t={err} />}
      <button className="btn-primary">Kirish</button>
    </form>
  )
}

type CertRow = { subject: string; pct: string; number: string; file: File | null }

function Register({ k, onCode }: { k: string; onCode: (c: string) => void }) {
  const [f, setF] = useState({ name: '', phone: '', telegram: '', variant: 'umumiy' as 'umumiy' | 'huquq' })
  const [certs, setCerts] = useState<CertRow[]>([])
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [done, setDone] = useState('')
  const set = (p: Partial<typeof f>) => setF(o => ({ ...o, ...p }))
  const setCert = (i: number, p: Partial<CertRow>) => setCerts(cs => cs.map((c, j) => j === i ? { ...c, ...p } : c))

  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setErr('')
    const list = f.variant === 'umumiy' ? certs : []
    for (const c of list) {
      const p = parseFloat(c.pct)
      if (!(p > 0 && p <= 100)) return setErr('Sertifikat foizini 1–100 oralig\'ida kiriting.')
      if (!c.file) return setErr('Har bir sertifikat uchun rasm yoki PDF yuklang.')
      if (c.file.size > 10 * 1024 * 1024) return setErr('Fayl hajmi 10 MB dan oshmasin.')
    }
    setBusy(true)
    try {
      const up = []
      for (const c of list) {
        const ext = (c.file!.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 5)
        const path = `sert/${crypto.randomUUID()}.${ext}`
        const { error } = await supabase.storage.from('mock').upload(path, c.file!, { contentType: c.file!.type || undefined })
        if (error) throw new Error('Faylni yuklab bo\'lmadi: ' + error.message)
        up.push({ subject: c.subject, pct: parseFloat(c.pct), number: c.number, file: path })
      }
      const r = await rpc<{ ok: boolean; code?: string; err?: string }>('mock_register', {
        p_key: k, p_name: f.name, p_phone: f.phone, p_tg: f.telegram, p_variant: f.variant, p_certs: up,
      })
      if (!r.ok) throw new Error(r.err)
      localStorage.setItem(CODE_KEY, r.code!)
      setDone(r.code!)
    } catch (x) { setErr((x as Error).message) } finally { setBusy(false) }
  }

  if (done) return (
    <div className="card flex flex-col items-center gap-3 p-6 text-center">
      <div className="text-muted">Siz ro'yxatdan o'tdingiz. Shaxsiy kodingiz:</div>
      <div className="font-display text-4xl font-bold tracking-[0.3em] text-brand">{done}</div>
      <p className="m-0 max-w-md text-sm text-muted">Kodni yozib oling yoki skrinshot qiling. Boshqa qurilmadan kirsangiz shu kod kerak bo'ladi.</p>
      <button className="btn-primary" onClick={() => onCode(done)}>Davom etish</button>
    </div>
  )

  return (
    <form onSubmit={submit} className="card flex flex-col gap-4 p-5">
      <label className="label">Ism familiya<input className="input" value={f.name} onChange={e => set({ name: e.target.value })} required minLength={3} maxLength={80} /></label>
      <label className="label">Telefon<input className="input" type="tel" value={f.phone} onChange={e => set({ phone: e.target.value })} required placeholder="+998 __ ___ __ __" maxLength={30} /></label>
      <label className="label">Telegram (ixtiyoriy)<input className="input" value={f.telegram} onChange={e => set({ telegram: e.target.value })} placeholder="@username" maxLength={40} /></label>
      <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
        <legend className="mb-1.5 text-sm font-medium">Variant</legend>
        {([['umumiy', 'Umumiy test', '90 savol: ona tili, matematika, tarix, huquq, ingliz tili · 180 daqiqa'],
           ['huquq', 'Faqat huquq', '45 topshiriq, Milliy sertifikat namunasi, RASH bilan baholanadi · 90 daqiqa']] as const).map(([v, t, d]) => (
          <label key={v} className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3 ${f.variant === v ? 'border-brand bg-brand-soft/40' : 'border-field bg-white'}`}>
            <input type="radio" name="variant" className="mt-1" checked={f.variant === v} onChange={() => set({ variant: v })} />
            <span><b>{t}</b><br /><span className="text-sm text-muted">{d}</span></span>
          </label>
        ))}
      </fieldset>
      {f.variant === 'umumiy' && (
        <div className="flex flex-col gap-3">
          <div className="text-sm font-medium">Sertifikatlar (ixtiyoriy)</div>
          <p className="m-0 text-sm text-muted">Sertifikatda necha foiz yozilgan bo'lsa, shu fan savollarining shuncha foizi to'g'ri hisoblanadi. Fanni ishlasangiz ham bo'ladi: yuqori natija olinadi. Sertifikat tekshirilgandan keyin hisobga olinadi.</p>
          {certs.map((c, i) => (
            <div key={i} className="grid gap-2 rounded-xl border border-line p-3 sm:grid-cols-2">
              <select className="input" value={c.subject} onChange={e => setCert(i, { subject: e.target.value })}>
                {SUBJECTS.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
              </select>
              <input className="input" inputMode="decimal" placeholder="Foiz, masalan 86" value={c.pct} onChange={e => setCert(i, { pct: e.target.value })} required />
              <input className="input" placeholder="Sertifikat raqami" value={c.number} onChange={e => setCert(i, { number: e.target.value })} maxLength={40} />
              <input className="input pt-2.5 text-sm" type="file" accept="image/*,application/pdf" onChange={e => setCert(i, { file: e.target.files?.[0] || null })} required />
              <button type="button" className="btn-ghost sm:col-span-2" onClick={() => setCerts(cs => cs.filter((_, j) => j !== i))}>Olib tashlash</button>
            </div>
          ))}
          {certs.length < 5 && (
            <button type="button" className="btn-ghost self-start" onClick={() => setCerts(cs => [...cs, { subject: 'ingliz_tili', pct: '', number: '', file: null }])}>+ Sertifikat qo'shish</button>
          )}
        </div>
      )}
      {err && <Err t={err} />}
      <button className="btn-primary" disabled={busy}>{busy ? 'Yuborilmoqda…' : "Ro'yxatdan o'tish"}</button>
    </form>
  )
}

// ---------- Ishtirokchi ----------
function Participant({ code, onLogout }: { code: string; onLogout: () => void }) {
  const [me, setMe] = useState<Login | null>(null)
  const [paper, setPaper] = useState<Paper | null>(null)
  const [result, setResult] = useState<Result | null>(null)
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const now = useServerClock(me?.now)

  const load = useCallback(async () => {
    try {
      const r = await rpc<Login>('mock_login', { p_code: code })
      if (!r.ok) { setErr(r.err || 'Xato'); return }
      setMe(r)
      if (r.submitted && r.result) setResult(r.result)
    } catch (x) { setErr((x as Error).message) }
  }, [code])
  useEffect(() => { load() }, [load])

  const start = useCallback(async () => {
    setBusy(true); setErr('')
    try {
      const p = await rpc<Paper>('mock_start', { p_code: code })
      if (!p.ok) setErr(p.err || 'Xato'); else setPaper(p)
    } catch (x) { setErr((x as Error).message) } finally { setBusy(false) }
  }, [code])

  // Avval boshlagan bo'lsa (sahifa yangilansa), testga darhol qaytaramiz
  useEffect(() => { if (me?.started && !me.submitted && !paper) start() }, [me, paper, start])

  if (result) return <Shell><ResultView r={result} name={me?.name || ''} /></Shell>
  if (paper) return <Exam code={code} paper={paper} onDone={setResult} />
  if (!me) return <Shell>{err ? <div className="flex flex-col gap-3"><Err t={err} /><button className="btn-ghost self-start" onClick={onLogout}>Boshqa kod bilan kirish</button></div> : <div className="py-16 text-center text-muted">Yuklanmoqda…</div>}</Shell>

  const st = new Date(me.start).getTime(), last = new Date(me.last_entry).getTime()
  return (
    <Shell>
      <div className="card flex flex-col items-center gap-3 p-6 text-center">
        <div className="text-muted">Assalomu alaykum, <b className="text-ink">{me.name}</b></div>
        <div className="text-sm text-muted">Kodingiz: <b className="tracking-widest text-ink">{code}</b> · Variant: <b className="text-ink">{me.variant === 'huquq' ? 'Faqat huquq' : 'Umumiy test'}</b> · {me.dur_min} daqiqa</div>
        {me.certs.length > 0 && <div className="text-sm text-muted">Sertifikatlar: {me.certs.map(c => `${c.subject} ${c.pct}%`).join(', ')} (tekshirilmoqda)</div>}
        {now < st ? (
          <>
            <div className="mt-2 text-sm text-muted">Test boshlanishiga</div>
            <div className="font-display text-5xl font-bold text-brand tabular-nums">{hms(st - now)}</div>
            <button className="btn-primary" disabled>Testni boshlash</button>
            <p className="m-0 text-sm text-muted">Tugma soat {fmtHM(new Date(st))} da ochiladi. Sahifani yopmasangiz ham bo'ladi: qaytib kirsangiz kod eslab qolinadi.</p>
          </>
        ) : now <= last || me.started ? (
          <>
            <div className="font-display text-xl font-bold">Test boshlandi!</div>
            <p className="m-0 text-sm text-muted">Vaqt «Boshlash» tugmasini bosganingizdan hisoblanadi. Javoblar avtomatik saqlanadi.</p>
            <button className="btn-primary h-14 px-8 text-lg" disabled={busy} onClick={start}>{busy ? 'Ochilmoqda…' : 'Testni boshlash'}</button>
          </>
        ) : (
          <div className="font-semibold text-red-700">Kirish vaqti tugagan.</div>
        )}
        {err && <Err t={err} />}
        <button className="mt-2 border-0 bg-transparent text-sm text-muted underline" onClick={onLogout}>Boshqa kod bilan kirish</button>
      </div>
    </Shell>
  )
}

function Exam({ code, paper, onDone }: { code: string; paper: Paper; onDone: (r: Result) => void }) {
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
        if (!r.ok) { setErr(r.err || 'Xato'); if (r.err?.includes('allaqachon')) location.reload(); break }
        localStorage.removeItem(lsKey)
        onDone(r); return
      } catch (x) { setErr('Internet bilan muammo, qayta urinilmoqda… ' + (x as Error).message); await new Promise(z => setTimeout(z, 3000)) }
    }
    sent.current = false; setSending(false)
  }, [code, lsKey, onDone])

  // har 20 soniyada serverga saqlash
  useEffect(() => {
    const t = setInterval(() => {
      if (!dirty.current || sent.current) return
      dirty.current = false
      rpc('mock_save', { p_code: code, p_answers: ansRef.current }).catch(() => { dirty.current = true })
    }, 20000)
    return () => clearInterval(t)
  }, [code])

  const left = deadline - now
  useEffect(() => { if (left <= 0 && !sent.current) submit() }, [left, submit])

  const put = (key: string, v: string) => { dirty.current = true; setAns(a => ({ ...a, [key]: v })) }
  const sec = secs[si]
  const total = secs.reduce((n, s) => n + s.items.length, 0)
  const answered = secs.reduce((n, s) => n + s.items.filter(it => (ans[`${s.key}_${it.n}`] || '').trim()).length, 0)
  const block = (e: React.SyntheticEvent) => e.preventDefault()

  return (
    <div className="min-h-screen bg-bg" onCopy={block} onCut={block} onContextMenu={block}>
      <header className="sticky top-0 z-20 border-b border-line bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-3xl items-center gap-3 px-4 py-2">
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm font-semibold">{paper.name}</div>
            <div className="text-xs text-muted">Javob berildi: {answered}/{total}</div>
          </div>
          <div className={`rounded-xl px-3 py-1.5 font-display text-xl font-bold tabular-nums ${left < 5 * 60000 ? 'bg-red-100 text-red-700' : 'bg-brand-soft text-brand-dark'}`}>{hms(left)}</div>
          <button className="btn-primary" disabled={sending} onClick={() => setConfirm(true)}>Yakunlash</button>
        </div>
        {secs.length > 1 && (
          <nav className="mx-auto flex max-w-3xl gap-1.5 overflow-x-auto px-4 pb-2">
            {secs.map((s, i) => {
              const a = s.items.filter(it => (ans[`${s.key}_${it.n}`] || '').trim()).length
              return (
                <button key={s.key} onClick={() => { setSi(i); scrollTo(0, 0) }}
                  className={`shrink-0 rounded-full border px-3 py-1.5 text-sm font-semibold ${i === si ? 'border-brand bg-brand text-white' : 'border-field bg-white text-ink'}`}>
                  {s.title} <span className="opacity-70">{a}/{s.items.length}</span>
                </button>
              )
            })}
          </nav>
        )}
      </header>
      <main className="mx-auto max-w-3xl select-none px-4 py-5">
        <div className="mb-4">
          <h2 className="m-0 font-display text-xl font-bold">{sec.title}</h2>
          <div className="text-sm text-muted">{sec.block}{sec.cert_pct > 0 && ` · sertifikat ${sec.cert_pct}% (tekshirilgach hisobga olinadi)`}</div>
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
                  <input className="input mt-3 select-text" placeholder="Javob:" value={ans[key] || ''} maxLength={150}
                    onPaste={block} onChange={e => put(key, e.target.value)} autoComplete="off" />
                )}
              </li>
            )
          })}
        </ol>
        <div className="mt-6 flex flex-wrap gap-2">
          {si > 0 && <button className="btn-ghost" onClick={() => { setSi(si - 1); scrollTo(0, 0) }}>← {secs[si - 1].title}</button>}
          {si < secs.length - 1
            ? <button className="btn-primary ml-auto" onClick={() => { setSi(si + 1); scrollTo(0, 0) }}>{secs[si + 1].title} →</button>
            : <button className="btn-primary ml-auto" onClick={() => setConfirm(true)}>Testni yakunlash</button>}
        </div>
        {err && <div className="mt-4"><Err t={err} /></div>}
      </main>
      {confirm && (
        <div className="fixed inset-0 z-30 flex items-end justify-center bg-black/40 p-4 sm:items-center" role="dialog" aria-modal="true">
          <div className="card w-full max-w-sm p-5">
            <div className="font-display text-lg font-bold">Testni yakunlaysizmi?</div>
            <p className="text-sm text-muted">Javob berildi: {answered}/{total}. Yakunlagandan keyin javoblarni o'zgartirib bo'lmaydi.</p>
            <div className="flex gap-2">
              <button className="btn-ghost flex-1" onClick={() => setConfirm(false)}>Qaytish</button>
              <button className="btn-primary flex-1" disabled={sending} onClick={() => { setConfirm(false); submit() }}>{sending ? 'Yuborilmoqda…' : 'Yakunlash'}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

function ResultView({ r, name }: { r: Result; name: string }) {
  const rows = ORDER.filter(k => r.res[k]).map(k => r.res[k])
  const huquq = r.variant === 'huquq'
  return (
    <div className="card flex flex-col gap-4 p-6">
      <div className="text-center">
        <div className="text-muted">{name}, test yakunlandi</div>
        {huquq ? (
          <>
            <div className="mt-2 font-display text-5xl font-bold text-brand">{r.res.huquq?.correct}/{r.res.huquq?.of}</div>
            <div className="text-sm text-muted">to'g'ri javob</div>
            <p className="mx-auto mb-0 mt-3 max-w-md text-sm text-muted">Yakuniy ball (0–75) va daraja RASH modeli bo'yicha barcha ishtirokchilar natijasi asosida hisoblanadi va @Huquqologiya_kurs kanalida e'lon qilinadi.</p>
          </>
        ) : (
          <>
            <div className="mt-2 font-display text-5xl font-bold text-brand">{r.plain ?? r.total}</div>
            <div className="text-sm text-muted">ball (189 dan)</div>
            {r.cert_pending && (r.total ?? 0) !== (r.plain ?? 0) && (
              <p className="mx-auto mb-0 mt-3 max-w-md text-sm text-muted">Sertifikat tasdiqlansa: <b className="text-ink">{r.total}</b> ball. Sertifikatlar tekshirilmoqda.</p>
            )}
          </>
        )}
        {r.late && <p className="text-sm text-red-700">Javoblar vaqt tugaganidan keyin keldi va hisobga olinmadi.</p>}
      </div>
      {!huquq && (
        <table className="w-full border-collapse text-sm">
          <thead><tr className="text-left text-muted"><th className="py-2">Fan</th><th>To'g'ri</th><th className="text-right">Ball</th></tr></thead>
          <tbody>
            {rows.map(x => (
              <tr key={x.title} className="border-t border-line">
                <td className="py-2">{x.title}</td><td>{x.correct}/{x.of}{x.credited > x.correct && <span className="text-muted"> (sert. {x.credited})</span>}</td>
                <td className="text-right font-semibold">{(x.points_plain ?? x.points)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <p className="m-0 text-center text-sm text-muted">G'oliblar @Huquqologiya_kurs kanalida e'lon qilinadi.</p>
    </div>
  )
}
