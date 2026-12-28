import { audit, type Audit, type Glyph, report, regressions, MAX_FONTS } from '../src/audit.ts'
import { entries, MAX_TEXT, type Catalogue } from '../src/catalogue.ts'
import { parseFont, type Font, MAX_FONT } from '../src/font.ts'
import { decode, unbase64 } from './compression.ts'
import { check } from '../src/cmap.ts'

declare const DEMO: Record<string, string>
declare const STRINGS: string
const $ = (id: string) => document.getElementById(id)!
const modal = $('modal') as HTMLDialogElement
const icons = {
  up: 'M5 12l7-7 7 7M12 5v15',
  down: 'M5 12l7 7 7-7M12 19V4',
  export: 'M4 15v5h16v-5M7 10l5 5 5-5M12 15V3',
  add: 'M12 5v14M5 12h14',
  file: 'M6 2h8l5 5v15H6zM14 2v6h5M9 12h6M9 16h4',
  close: 'M6 6l12 12M6 18L18 6',
  lock: 'M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3M12 14v3',
  copy: 'M9 9h11v12H9zM15 6V3H4v12h2',
  right: 'M4 12h16M14 6l6 6-6 6',
  reset: 'M4 10a8 8 0 1 1 1 7M4 4v6h6',
  search: 'M17 10A7 7 0 1 1 3 10a7 7 0 0 1 14 0M15 15l6 6',
}
function icon(name: keyof typeof icons) {
  return `<svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${icons[name]}"/></svg>`
}
function esc(s: string) {
  return s
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}
let zh = (new URLSearchParams(location.search).get('lang') || navigator.language).startsWith('zh')
const t = (en: string, cn: string) => (zh ? cn : en)
const bytes = (n: number) =>
  n < 1024 ? n + ' B' : n < 1048576 ? (n / 1024).toFixed(1) + ' KiB' : (n / 1048576).toFixed(1) + ' MiB'
let fonts: Font[] = [],
  catalogues: Catalogue[] = [],
  data: Audit | undefined
let demo = true,
  busy = false,
  message = 0
let selected = '',
  query = '',
  page = 0
let prior: { name: string; value: unknown } | undefined
let fresh = new Set<string>(),
  freshOnly = false
type Kind = 'all' | 'primary' | 'fallback' | 'missing'
let filter: Kind = 'all'
const kind = (g: Glyph) => (g.owner < 0 ? 'missing' : g.owner === 0 ? 'primary' : 'fallback')
const labels = () => ({
  all: t('All', '全部'),
  primary: t('Primary', '主字体'),
  fallback: t('Fallback', '备用字体'),
  missing: t('Missing', '缺字'),
})
function notify(text: string) {
  $('status').textContent = text
  $('status').hidden = false
  clearTimeout(message)
  message = window.setTimeout(() => ($('status').hidden = true), 2500)
}
function fail(err: unknown) {
  $('error').textContent = (err instanceof Error ? err.message : String(err)) + ' ×'
  $('error').hidden = false
}
$('error').onclick = () => ($('error').hidden = true)
async function task(fn: () => Promise<void>) {
  if (busy) return
  busy = true
  document.body.setAttribute('aria-busy', 'true')
  $('error').hidden = true
  try {
    await fn()
  } catch (e) {
    fail(e)
  } finally {
    busy = false
    document.body.removeAttribute('aria-busy')
  }
}
const skip = $('skip') as HTMLInputElement
function change(fs: Font[], cs: Catalogue[], isDemo: boolean, reset = true) {
  check(fs.length <= MAX_FONTS, t('At most 17 fonts', '最多 17 个字体文件'))
  check(
    cs.reduce((n, c) => n + new TextEncoder().encode(c.content).length, 0) <= MAX_TEXT,
    t('Text exceeds 8 MiB', '文本超过 8 MiB'),
  )
  const all = cs.flatMap((c, i) => entries(c).map((e) => ({ ...e, input: i + 1 })))
  const result = fs.length && cs.length ? audit(fs, all, { skipPlaceholders: skip.checked }) : undefined
  if (!cs.length || demo !== isDemo) prior = undefined
  fresh = new Set(result && prior ? regressions(result, prior.value).map((g) => g.unicode) : [])
  freshOnly = false
  fonts = fs
  catalogues = cs
  demo = isDemo
  data = result
  if (reset) {
    selected = ''
    filter = 'all'
    query = ''
    page = 0
  }
  $('error').hidden = true
  draw()
}
const exampleFont = (name: string) => parseFont(name, unbase64(DEMO[name]), decode)
async function loadDemo() {
  const fs = await Promise.all(
    ['Manrope.woff2', 'Harbor-Core.woff2', 'Harbor-Signs.woff2'].map(exampleFont),
  )
  skip.checked = false
  prior = undefined
  change(fs, [{ name: 'harbor.json', content: STRINGS }], true)
}
async function importFiles(list: File[], mode?: 'font' | 'text') {
  if (!list.length) return
  const fs = [],
    cs = []
  let total = 0
  for (const file of list) {
    if (mode === 'font' || (!mode && /\.(ttf|otf|ttc|otc|woff2?|fnt)$/i.test(file.name))) {
      check(file.size <= MAX_FONT, 'Font exceeds 64 MiB')
      check(fs.length < MAX_FONTS, 'At most 17 fonts')
      fs.push(await parseFont(file.name, new Uint8Array(await file.arrayBuffer()), decode))
    } else {
      total += file.size
      check(total <= MAX_TEXT, 'Text exceeds 8 MiB')
      cs.push({
        name: file.name,
        content: new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer()),
      })
    }
  }
  // Do not mix sample coverage with real files.
  change([...(demo ? [] : fonts), ...fs], [...(demo ? [] : catalogues), ...cs], false)
}
for (const [id, kind] of [
  ['fontFile', 'font'],
  ['textFile', 'text'],
] as const) {
  const picker = $(id) as HTMLInputElement
  picker.onchange = () => {
    const files = Array.from(picker.files || [])
    picker.value = ''
    void task(() => importFiles(files, kind))
  }
}
window.addEventListener('dragover', (e) => {
  e.preventDefault()
  $('drag').hidden = false
})
window.addEventListener('dragleave', (e) => {
  if (!e.relatedTarget) $('drag').hidden = true
})
window.addEventListener('drop', (e) => {
  e.preventDefault()
  $('drag').hidden = true
  void task(() => importFiles(Array.from(e.dataTransfer?.files || [])))
})
function download(filename: string, content: string) {
  const a = document.createElement('a')
  a.download = filename
  a.href = URL.createObjectURL(new Blob([content], { type: 'application/octet-stream' }))
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 3000)
}
function dialog(title: string, body: string) {
  modal.innerHTML = `<h2>${title}<button aria-label="${t('Close', '关闭')}" id="dismiss">${icon('close')}</button></h2>${body}`
  $('dismiss').onclick = () => modal.close()
  modal.showModal()
}
$('export').onclick = () => {
  if (!data) return
  const a = data
  const options = [
    [
      'tofutrace.json',
      t('Report with keys', '报告和翻译键'),
      JSON.stringify({ ...report(a), ...(prior ? { newMissing: [...fresh] } : {}) }, null, 2),
    ],
    ['missing.txt', t('Missing characters', '缺失字符'), a.missing.map((g) => g.char).join('')],
    [
      'unicodes.txt',
      t('Missing for pyftsubset', '缺字码点列表'),
      a.missing.map((g) => g.unicode).join(','),
    ],
    ['all-chars.txt', t('Full character set', '全部字符'), a.glyphs.map((g) => g.char).join('')],
  ]
  dialog(
    t('Export results', '导出结果'),
    options
      .map(
        ([name, label], i) =>
          `<button class="download" id="dl${i}">${icon('export')} ${label}<code>${name}</code></button>`,
      )
      .join(''),
  )
  options.forEach(
    ([name, , content], i) =>
      ($('dl' + i).onclick = () => {
        download(name, content)
        modal.close()
      }),
  )
}
$('paste').onclick = () => {
  dialog(
    t('Paste a text sample', '粘贴要检查的文字'),
    `<textarea id="sample" maxlength="1000000" rows="6" aria-label="${t('Text', '文字')}"></textarea>
  <p>${demo ? t('The demo will clear. Add your fonts next.', '将清除示例，接着请添加自己的字体。') : ''}</p>
  <button id="addSample" class="dark">${t('Add text', '加入文本')}</button>`,
  )
  $('sample').focus()
  $('addSample').onclick = () => {
    const content = ($('sample') as HTMLTextAreaElement).value
    if (!content.trim()) return
    modal.close()
    void task(async () =>
      change(
        demo ? [] : fonts,
        [
          ...(demo ? [] : catalogues),
          { name: 'sample-' + (demo ? 1 : catalogues.length + 1) + '.txt', content },
        ],
        false,
      ),
    )
  }
}
$('lang').onclick = () => {
  zh = !zh
  draw()
}
$('demo').onclick = () => void task(loadDemo)
$('clear').onclick = () => {
  if (!busy) change([], [], false)
}
$('addFont').onclick = () => $('fontFile').click()
$('addText').onclick = () => $('textFile').click()
const baselineFile = $('baselineFile') as HTMLInputElement
baselineFile.onchange = () =>
  void task(async () => {
    const file = baselineFile.files?.[0]
    baselineFile.value = ''
    if (!data || !file) return
    check(file.size <= 16 * 1024 * 1024, 'Baseline exceeds 16 MiB')
    const value = JSON.parse(await file.text())
    const found = regressions(data, value)
    prior = { name: file.name, value }
    fresh = new Set(found.map((g) => g.unicode))
    freshOnly = false
    draw()
  })
skip.onchange = () => {
  try {
    change(fonts, catalogues, demo)
  } catch (err) {
    skip.checked = !skip.checked
    fail(err)
  }
}

function rowButton(action: string, id: number, title: string, arrow: keyof typeof icons) {
  return `<button data-action="${action}" data-id="${id}" class="rowaction" title="${title}" aria-label="${title}">${icon(arrow)}</button>`
}
function sidebar() {
  $('stackTitle').textContent = t('Font stack', '字体顺序')
  $('catTitle').textContent = t('Source text', '文案来源')
  $('fonts').innerHTML = fonts
    .map(
      (f, i) => `<div class="row">
    <span class="type ${i ? 'fallback' : 'primary'}">Aa</span>
    <div class="file"><b title="${esc(f.name)}">${esc(f.name)}</b><small>${bytes(f.size)} · ${i ? t('Fallback ', '备用 ') + i : t('Primary', '主字体')}${/\.[to]tc$/i.test(f.name) ? ' #0' : ''}</small></div>
    ${i ? rowButton('up', i, t('Move up', '上移'), 'up') : ''}${rowButton('font', i, t('Remove font', '移除字体'), 'close')}</div>`,
    )
    .join('')
  $('texts').innerHTML = catalogues
    .map(
      (c, i) => `<div class="row"><span class="doc">${icon('file')}</span>
    <div class="file"><b title="${esc(c.name)}">${esc(c.name)}</b><small>${entries(c).length} ${t('strings', '条文案')}</small></div>
    ${rowButton('text', i, t('Remove text', '移除文案'), 'close')}</div>`,
    )
    .join('')
  $('addFont').innerHTML = icon('add') + t('Add fonts', '添加字体')
  $('addFont').title = 'TTF · OTF · TTC #0 · WOFF · WOFF2 · BMFont (.fnt)'
  $('addText').innerHTML = icon('add') + t('Add files', '添加文案文件')
  $('addText').title = 'JSON · ARB · CSV · TSV · TXT'
  $('paste').textContent = t('Paste text', '粘贴文字')
  $('skipLabel').textContent = t('Ignore {placeholders}', '忽略 {占位符}')
  $('clear').textContent = t('Clear workspace', '清空工作区')
  $('baseline').innerHTML = !data
    ? ''
    : prior
      ? `<small>${t('Baseline', '旧报告')} · ${esc(prior.name)}</small><button class="link" aria-pressed="${freshOnly}" id="fresh">${t('New gaps', '新增缺字')} · ${fresh.size}</button>
     <button id="forget" aria-label="${t('Remove baseline', '移除旧报告')}">${icon('close')}</button>`
      : `<button class="link" id="compare">${t('Compare previous report', '对比旧报告')}</button>`
  if (data && prior) {
    $('fresh').onclick = () => {
      freshOnly = !freshOnly
      filter = 'all'
      page = 0
      query = ''
      draw()
    }
    $('forget').onclick = () => {
      prior = undefined
      freshOnly = false
      fresh.clear()
      draw()
    }
  } else if (data) $('compare').onclick = () => baselineFile.click()
  const plan = data?.plan
  $('optimize').innerHTML = plan?.savedBytes
    ? `<button id="lean">${t('Save ', '可节省 ')}${bytes(plan.savedBytes)} ${icon('right')}</button>`
    : ''
  if (plan?.savedBytes)
    $('lean').onclick = () => {
      const smaller = fonts.filter((_, i) => !plan.omit.includes(i))
      dialog(
        t('Trim font stack', '精简备用字体'),
        `<p>${t('Same code points for this text. Appearance may change. No local files will be deleted.', '这些文案的码点覆盖不变，字形可能变化。不会删除本地文件。')}</p>
      <p>${plan.omit.map((i) => '− ' + esc(fonts[i].name)).join('<br>')}</p><button class="dark" id="trim">${t('Apply', '应用')} · ${bytes(plan.savedBytes)}</button>`,
      )
      $('trim').onclick = () => {
        modal.close()
        change(smaller, catalogues, demo)
      }
    }
}
document.querySelector('aside')!.addEventListener('click', (e) => {
  const el = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-action]')
  if (!el) return
  const { action, id } = el.dataset
  const i = Number(id)
  void task(async () => {
    const fs = [...fonts],
      cs = [...catalogues]
    if (action === 'font') fs.splice(i, 1)
    if (action === 'text') cs.splice(i, 1)
    if (action === 'up') [fs[i - 1], fs[i]] = [fs[i], fs[i - 1]]
    change(fs, cs, demo)
  })
})

function summary(a: Audit) {
  const n = a.glyphs.length
  const parts: [Kind, number][] = [
    ['primary', a.primary],
    ['fallback', a.fallback],
    ['missing', a.missing.length],
  ]
  const ratio = a.missing.length
    ? Math.min(99.9, Math.round(((n - a.missing.length) * 1000) / n) / 10)
    : 100
  $('summary').innerHTML =
    `<div class="heading"><h1>${t('Glyph coverage', '字符覆盖率')}</h1><strong>${ratio.toFixed(1)}<span>%</span></strong></div>
  <div class="meter">${parts.map(([k, count]) => (count ? `<div class="${k}" style="flex:${count}"></div>` : '')).join('')}</div>
  <div class="legend">${parts.map(([k, n]) => `<button class="${k}" data-kind="${k}"><i></i>${labels()[k]} <b>${n}</b></button>`).join('')}
  <span>${n} ${t('unique characters', '个不同字符')}</span></div>`
}
function toolbar(a: Audit) {
  $('tools').innerHTML =
    `<div id="tabs">${(['all', 'missing', 'fallback', 'primary'] as Kind[]).map((k) => `<button data-kind="${k}" class="${k}" aria-pressed="${filter === k}">${labels()[k]}</button>`).join('')}</div>
    <label class="search">${icon('search')}<input type="search" id="search" aria-label="${t('Find a character', '查找字符')}" value="${esc(query)}" placeholder="U+706F"></label>`
  $('search').oninput = (e) => {
    query = (e.target as HTMLInputElement).value
    page = 0
    grid(a)
  }
  document.querySelectorAll<HTMLButtonElement>('[data-kind]').forEach(
    (b) =>
      (b.onclick = () => {
        filter = b.dataset.kind as Kind
        page = 0
        query = ''
        freshOnly = false
        $('fresh')?.setAttribute('aria-pressed', 'false')
        toolbar(a)
        grid(a)
      }),
  )
}
function showChar(c: string) {
  if (c === ' ') return '␣'
  if (/\s/u.test(c)) return '␠'
  return (/\p{M}/u.test(c) ? '◌' : '') + esc(c)
}
function grid(a: Audit) {
  const q = query.toUpperCase()
  const found = a.glyphs.filter(
    (g) =>
      (!freshOnly || fresh.has(g.unicode)) &&
      (filter === 'all' || filter === kind(g)) &&
      (!q ||
        g.char === query ||
        g.unicode.includes(q) ||
        (q.length > 1 && g.refs.some((i) => a.entries[i].key.toUpperCase().includes(q)))),
  )
  // Surface failures first. Preserve the catalogue order within each group.
  const sorted = [
    ...found.filter((g) => g.owner < 0),
    ...found.filter((g) => g.owner > 0),
    ...found.filter((g) => !g.owner),
  ]
  const per = 80
  const items = sorted.slice(page * per, page * per + per)
  const current = items.find((g) => g.unicode === selected) || items[0]
  selected = current?.unicode || ''
  $('grid').innerHTML = items
    .map(
      (g) =>
        `<button class="tile ${kind(g)}" data-g="${g.unicode}" aria-pressed="${selected === g.unicode}" title="${g.unicode} · ${labels()[kind(g)]}">${showChar(g.char)}</button>`,
    )
    .join('')
  if (!items.length)
    $('grid').innerHTML =
      `<p>${t('No matches. Try another filter.', '没有匹配的字符，请更换筛选条件。')}</p>`
  $('grid')
    .querySelectorAll<HTMLButtonElement>('button')
    .forEach(
      (b, i) =>
        (b.onclick = () => {
          selected = items[i].unicode
          $('grid').querySelector('[aria-pressed="true"]')?.setAttribute('aria-pressed', 'false')
          b.setAttribute('aria-pressed', 'true')
          inspect(a, items[i])
        }),
    )
  $('pager').innerHTML =
    sorted.length <= per
      ? ''
      : `<button id="prev" ${page === 0 ? 'disabled' : ''}>←</button>${page + 1} / ${Math.ceil(sorted.length / per)}<button id="next" ${(page + 1) * per >= sorted.length ? 'disabled' : ''}>→</button>`
  if (sorted.length > per) {
    $('prev').onclick = () => {
      page--
      grid(a)
    }
    $('next').onclick = () => {
      page++
      grid(a)
    }
  }
  inspect(a, current)
}
function inspect(a: Audit, g?: Glyph) {
  const el = $('detail')
  if (!g) {
    el.innerHTML = ''
    return
  }
  el.className = kind(g)
  el.innerHTML = `<div class="keyline"><code>${g.unicode}</code><button id="copy" aria-label="${t('Copy character', '复制字符')}">${icon('copy')}</button></div>
    <div class="paper"><span>${showChar(g.char)}</span></div>
    <div class="owner"><i></i>${g.owner < 0 ? t('Missing in all fonts', '所有字体均缺失') : esc(a.fonts[g.owner].name)}</div>
    <h3>${t('Occurrences', '出现次数')} <b>${g.count}</b></h3>
    <div class="refs">${g.refs
      .slice(0, 100)
      .map((i) => {
        const { text, key, file, input } = a.entries[i]
        const label = catalogues.length > 1 ? '#' + input + ' ' + file : file
        const p = text.indexOf(g.char),
          l = Math.max(0, p - 26),
          r = p + g.char.length + 26
        return `<div class="ref"><code>${esc(label)} ${esc(key)}</code><div dir="auto">${l ? '…' : ''}${text
          .slice(l, r)
          .split(g.char)
          .map(esc)
          .join('<mark>' + showChar(g.char) + '</mark>')}${r < text.length ? '…' : ''}</div></div>`
      })
      .join('')}${g.refs.length > 100 ? '…' : ''}</div>`
  $('copy').onclick = async () => {
    try {
      await navigator.clipboard.writeText(g.char)
      notify(t('Character copied', '已复制字符'))
    } catch {
      download('character.txt', g.char)
    }
  }
}
function draw() {
  document.documentElement.lang = zh ? 'zh-CN' : 'en'
  $('local').innerHTML = icon('lock') + t('On this device', '仅本机处理')
  $('demo').innerHTML = icon('reset') + (demo ? t('Reset demo', '重置示例') : t('Load demo', '载入示例'))
  $('lang').textContent = zh ? 'EN' : '中文'
  $('export').innerHTML = icon('export') + t('Export', '导出')
  $('drag').textContent = t('Drop fonts & translations', '松开以添加字体与文案')
  sidebar()
  ;($('export') as HTMLButtonElement).disabled = !data
  $('notice').textContent = t(
    'Code point coverage only. Shaping, variation sequences and emoji composition need visual review.',
    '这里只检查码点覆盖。连字、变体和组合表情需要人工查看。',
  )
  $('demoStrip').innerHTML = ''
  if (!data) {
    $('summary').innerHTML =
      `<div class="empty"><h1>${fonts.length ? t('Add your translations', '添加文案') : t('Add your fonts', '添加字体')}</h1>
      <p>${t('Drop fonts and source files anywhere, or add them from the sidebar.', '可将字体和文案一起拖到页面上，或从侧边栏添加。')}</p>
      <code>TTF · OTF · TTC #0 · WOFF · WOFF2 · FNT<br>JSON · ARB · TXT · CSV · TSV</code></div>`
    for (const id of ['tools', 'grid', 'pager', 'detail']) $(id).innerHTML = ''
    return
  }
  summary(data)
  toolbar(data)
  grid(data)
  if (demo) {
    const patch = 'Harbor-Extra.woff2'
    const present = fonts.some((f) => f.name === patch)
    $('demoStrip').innerHTML =
      `<b>${t('DEMO', '示例')}</b><span>${t('Harbor transit · EN / ZH / JA', '港口交通 · 英 / 中 / 日')}</span>
      <button id="fix">${present ? t('Remove sample patch', '移除示例补字') : t('Try a fallback', '试用补字字体')} ${icon('right')}</button>`
    $('fix').onclick = () =>
      void task(async () =>
        change(
          present ? fonts.filter((f) => f.name !== patch) : [...fonts, await exampleFont(patch)],
          catalogues,
          true,
        ),
      )
  }
}
draw()
void task(loadDemo)
