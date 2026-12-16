import { useState } from 'react'
import { supabase } from '../../lib/supabase'
import { useQuery } from '../../lib/useQuery'
import { Badge, ErrorBox, PageHead, Spinner, Stat } from '../../components/ui'

type Cert = { subject: string; pct: number; number: string; file: string; status: string; note?: string }
type P = {
  id: string; exam: number; lang: string; code: string; created_at: string; name: string; phone: string; telegram: string | null; variant: string
  certs: Cert[]; cert_status: string | null; started_at: string | null; submitted_at: string | null
  result: { res: Record<string, { correct: number; of: number; credited: number; final: number }> } | null
  plain: number | null; with_cert: number | null; huquq_raw: number | null; huquq_ans: Record<string, number> | null
  spent_min: number | null; late: boolean | null
}
const NAMES: Record<string, string> = { rus_tili: 'Rus tili', ona_tili: 'Ona tili', matematika: 'Matematika', tarix: 'Tarix', huquq: 'Huquq', ingliz_tili: 'Ingliz tili' }
const PTS: Record<string, number> = { rus_tili: 1.1, ona_tili: 1.1, matematika: 1.1, tarix: 1.1, huquq: 3.1, ingliz_tili: 2.1 }
const t = (s: string | null) => s ? new Date(s).toLocaleString('uz-UZ', { timeZone: 'Asia/Tashkent', hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' }) : ''

// Faqat tasdiqlangan sertifikat krediti bilan yakuniy ball
function finalScore(p: P) {
  if (!p.result || p.variant !== 'umumiy') return null
  let s = 0
  for (const [k, r] of Object.entries(p.result.res)) {
    const ok = p.certs.filter(c => c.subject === k && c.status === 'tasdiqlandi').reduce((m, c) => Math.max(m, c.pct), 0)
    const cred = ok ? Math.round(r.of * ok / 100) : 0
    s += Math.max(r.correct, cred) * PTS[k]
  }
  return Math.round(s * 10) / 10
}

function csv(name: string, rows: (string | number | null | undefined)[][]) {
  const body = rows.map(r => r.map(v => { const x = v == null ? '' : String(v); return /[",\n;]/.test(x) ? `"${x.replace(/"/g, '""')}"` : x }).join(',')).join('\n')
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob(['﻿' + body], { type: 'text/csv;charset=utf-8' }))
  a.download = name; a.click()
}

export default function MockAdmin() {
  const q = useQuery(async () => {
    const { data, error } = await supabase.from('mock_participants')
        .select('id,exam,lang,code,created_at,name,phone,telegram,variant,certs,cert_status,started_at,submitted_at,result,plain,with_cert,huquq_raw,huquq_ans,spent_min,late')
      .order('created_at')
    if (error) throw new Error(error.message)
    return data as P[]
  })
  const [err, setErr] = useState('')
  const [tab, setTab] = useState<'all' | 'umumiy' | 'huquq' | 'sert'>('all')
  const [bankMsg, setBankMsg] = useState('')
  const [exam, setExam] = useState(2)
  if (q.loading) return <Spinner />
  if (q.error) return <ErrorBox text={q.error} />
  const everyone = q.data || []
  const exams = [...new Set([1, 2, ...everyone.map(p => p.exam)])].sort()
  const all = everyone.filter(p => p.exam === exam)
  const view = all.filter(p => tab === 'all' || (tab === 'sert' ? p.certs.length > 0 : p.variant === tab))
  const sorted = [...view].sort((a, b) => {
    const fa = finalScore(a) ?? a.huquq_raw ?? -1, fb = finalScore(b) ?? b.huquq_raw ?? -1
    return fb - fa || (a.spent_min ?? 1e9) - (b.spent_min ?? 1e9)
  })

  const open = async (path: string) => {
    const { data, error } = await supabase.storage.from('mock').createSignedUrl(path, 600)
    if (error) return setErr(error.message)
    window.open(data.signedUrl, '_blank')
  }
  const verify = async (p: P, subject: string, status: string) => {
    const { error } = await supabase.rpc('mock_admin_verify', { p_id: p.id, p_subject: subject, p_status: status })
    if (error) setErr(error.message); else q.reload()
  }

  const expParticipants = () => csv(`ishtirokchilar_${exam}.csv`, [
    ['Kod', "Ro'yxatdan o'tgan", 'Ism', 'Telefon', 'Telegram', 'Variant', 'Sertifikatlar', 'Sertifikat holati', 'Boshlagan', 'Topshirgan'],
    ...all.map(p => [p.code, t(p.created_at), p.name, p.phone, p.telegram, p.variant,
      p.certs.map(c => `${NAMES[c.subject]} ${c.pct}% №${c.number} (${c.status})`).join('; '), p.cert_status, t(p.started_at), t(p.submitted_at)]),
  ])
  const expResults = () => csv(`natijalar_${exam}.csv`, [
    ['Kod', 'Ism', 'Telefon', 'Til', 'Variant', 'Ona/Rus tili', 'Matematika', 'Tarix', 'Huquq', 'Ingliz tili', 'Ball (sertifikatsiz)', 'Ball (sertifikat bilan, faqat tasdiqlangan)', 'Huquq xom ball', 'Sarflangan vaqt (daq)', 'Kech'],
    ...all.filter(p => p.result).map(p => {
      const c = (k: string) => p.result?.res[k] ? `${p.result.res[k].correct}/${p.result.res[k].of}` : ''
      return [p.code, p.name, p.phone, p.lang, p.variant, c('ona_tili') || c('rus_tili'), c('matematika'), c('tarix'), c('huquq'), c('ingliz_tili'),
        p.plain, finalScore(p), p.huquq_raw, p.spent_min, p.late ? 'ha' : '']
    }),
  ])
  const expHuquq = () => csv(`javoblar_huquq_${exam}.csv`, [
    ['participant_id', 'name', 'answers'],
    ...all.filter(p => p.variant === 'huquq' && p.huquq_ans).map(p => [p.code, p.name, JSON.stringify(p.huquq_ans)]),
  ])

  const loadBank = async (f: File | undefined) => {
    if (!f) return
    setErr(''); setBankMsg('Yuklanmoqda…')
    try {
      const bank = JSON.parse(await f.text())
      const two = Object.values(bank.huquq_bloklar || {}).some((b: unknown) => Array.isArray(b) && b[0] && 'uz' in b[0])
      if (two && !confirm(`Savollar ${exam}-imtihonga yuklansinmi?`)) { setBankMsg(''); return }
      const { data, error } = two ? await supabase.rpc('mock_admin_load_bank2', { p_exam: exam, p_bank: bank })
        : await supabase.rpc('mock_admin_load_bank', { p_bank: bank })
      if (error) throw new Error(error.message)
      setBankMsg(`Yuklandi: ${(data as { items: number }).items} ta savol`)
    } catch (x) { setBankMsg(''); setErr((x as Error).message) }
  }

  const n = (f: (p: P) => boolean) => all.filter(f).length
  return (
    <div>
      <PageHead title="Mock imtihon" sub="Ishtirokchilar, natijalar va sertifikatlar" right={<button className="btn-ghost" onClick={q.reload}>Yangilash</button>} />
      <div className="mb-3 flex flex-wrap gap-1.5">
        {exams.map(e => (
          <button key={e} onClick={() => setExam(e)} className={`rounded-full border px-3 py-1.5 text-sm font-semibold ${exam === e ? 'border-ink bg-ink text-white' : 'border-field bg-white'}`}>{e}-imtihon</button>
        ))}
      </div>
      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Ro'yxatdan o'tgan" value={all.length} />
        <Stat label="Boshlagan" value={n(p => !!p.started_at)} />
        <Stat label="Topshirgan" value={n(p => !!p.submitted_at)} />
        <Stat label="Sertifikat kutmoqda" value={n(p => p.certs.some(c => c.status === 'tekshirilmoqda'))} />
      </div>
      <div className="mb-4 flex flex-wrap gap-2">
        <button className="btn-ghost" onClick={expParticipants}>Ishtirokchilar CSV</button>
        <button className="btn-ghost" onClick={expResults}>Natijalar CSV</button>
        <button className="btn-ghost" onClick={expHuquq}>Huquq javoblari CSV (RASH uchun)</button>
        <label className="btn-ghost">Savollar bankini yuklash (.json)
          <input type="file" accept=".json,application/json" className="sr-only" onChange={e => loadBank(e.target.files?.[0])} />
        </label>
        {bankMsg && <span className="self-center text-sm font-semibold text-green-700">{bankMsg}</span>}
      </div>
      <div className="mb-3 flex flex-wrap gap-1.5">
        {([['all', 'Hammasi'], ['umumiy', 'Umumiy'], ['huquq', 'Faqat huquq'], ['sert', 'Sertifikatlilar']] as const).map(([v, l]) => (
          <button key={v} onClick={() => setTab(v)} className={`rounded-full border px-3 py-1.5 text-sm font-semibold ${tab === v ? 'border-brand bg-brand text-white' : 'border-field bg-white'}`}>{l}</button>
        ))}
      </div>
      {err && <div className="mb-3"><ErrorBox text={err} /></div>}
      <div className="card overflow-x-auto">
        <table className="w-full border-collapse text-sm">
          <thead><tr className="text-left text-muted">
            <th className="p-3">#</th><th>Ishtirokchi</th><th>Variant</th><th>Holat</th><th>Natija</th><th>Vaqt</th><th className="pr-3">Sertifikatlar</th>
          </tr></thead>
          <tbody>
            {sorted.map((p, i) => (
              <tr key={p.id} className="border-t border-line align-top">
                <td className="p-3 text-muted">{i + 1}</td>
                <td className="py-3"><b>{p.name}</b><div className="text-xs text-muted">{p.code} · {p.phone}{p.telegram ? ` · ${p.telegram}` : ''}</div></td>
                <td className="py-3">{p.variant === 'huquq' ? 'Huquq' : 'Umumiy'} · {p.lang}</td>
                <td className="py-3">{p.submitted_at ? <Badge color="green">Topshirdi</Badge> : p.started_at ? <Badge color="amber">Ishlamoqda</Badge> : <Badge>Kutmoqda</Badge>}{p.late && <Badge color="red">Kech</Badge>}</td>
                <td className="py-3">{p.result ? (p.variant === 'huquq' ? <b>{p.huquq_raw}/45</b> : <><b>{finalScore(p)}</b>{p.plain !== finalScore(p) && <span className="text-xs text-muted"> (sert.siz {p.plain})</span>}</>) : ''}</td>
                <td className="py-3 text-xs text-muted">{p.spent_min != null ? `${p.spent_min} daq` : t(p.started_at)}</td>
                <td className="py-3 pr-3">
                  {p.certs.map(c => (
                    <div key={c.subject} className="mb-2 flex flex-wrap items-center gap-1.5">
                      <span>{NAMES[c.subject]} {c.pct}%{c.number && ` №${c.number}`}</span>
                      <Badge color={c.status === 'tasdiqlandi' ? 'green' : c.status === 'rad' ? 'red' : 'amber'}>{c.status}</Badge>
                      <button className="rounded-lg border border-field bg-white px-2 py-1 text-xs" onClick={() => open(c.file)}>Ko'rish</button>
                      <button className="rounded-lg border-0 bg-green-600 px-2 py-1 text-xs text-white" onClick={() => verify(p, c.subject, 'tasdiqlandi')}>Tasdiqlash</button>
                      <button className="rounded-lg border-0 bg-red-600 px-2 py-1 text-xs text-white" onClick={() => verify(p, c.subject, 'rad')}>Rad</button>
                    </div>
                  ))}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!sorted.length && <div className="p-6 text-center text-muted">Hozircha ishtirokchi yo'q</div>}
      </div>
    </div>
  )
}
