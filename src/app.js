const P = protocol(StellarSdk)
const wallet = walletAdapter(StellarSdk, window.freighterApi)
let connected = null,
  shared = false,
  pickNumber = 0
const $ = (id) => document.getElementById(id)
const app = $('app'),
  modal = $('modal')
const esc = (s) =>
  String(s)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
const fmt = (x) =>
  String(x)
    .replace(/(\.\d*?)0+$/, '$1')
    .replace(/\.$/, '')
const short = (s) => s.slice(0, 7) + '…' + s.slice(-6)
const fresh = () => P.issue(guardedProof.doc)
const samples = () => [
  clean(guardedProof),
  clean(sampleProof),
  ...historyList.filter((r) => ![guardedProof.hash, sampleProof.hash].includes(r.hash)),
]
const testLink = (h) => 'https://stellar.expert/explorer/testnet/tx/' + h
const pad = (s) => String(s).padStart(2, '0')
const icons = {
  check: 'M5 12l5 5L20 6',
  edit: 'M4 20l1-5L17 3l4 4L9 19z M14 6l4 4',
  share: 'M10 14l4-4 M8 10l-3 3a4.3 4.3 0 006 6l3-3 M16 14l3-3a4.3 4.3 0 00-6-6l-3 3',
  arrow: 'M4 12h16 M13 5l7 7-7 7',
  cut: 'M5 5l15 15M5 19L20 4 M9 5a3 3 0 11-6 0 3 3 0 016 0M9 19a3 3 0 11-6 0 3 3 0 016 0',
  color:
    'M12 12a5 5 0 110-10 5 5 0 010 10M8 21a5 5 0 110-10 5 5 0 010 10M16 21a5 5 0 110-10 5 5 0 010 10',
  audio: 'M3 10v4M7 6v12M12 2v20M17 6v12M21 10v4',
  file: 'M4 3h16v18H4zM4 8h16M4 16h16M9 3v5M15 3v5M9 16v5M15 16v5',
  lock: 'M5 10h14v11H5zM8 10V7a4 4 0 018 0v3M12 14v3',
  user: 'M8 8a4 4 0 108 0 4 4 0 10-8 0M4 21a8 7 0 0116 0',
}
const icon = (name) =>
  `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${icons[name]}"/></svg>`
let doc,
  movie = '',
  currentHash = '',
  filename = '',
  problem = '',
  receipt,
  verified = false,
  busy = false,
  serial = 0,
  mode = 'home',
  temp,
  historyList = []
try {
  historyList = JSON.parse(localStorage.getItem('rp-v1') || '[]')
    .slice(0, 25)
    .map(clean)
} catch {}
function clean(ref) {
  if (
    typeof ref?.hash !== 'string' ||
    !/^[0-9a-f]{64}$/.test(ref.hash) ||
    !StellarSdk.StrKey.isValidEd25519PublicKey(ref.payer)
  )
    throw Error('Invalid receipt reference.')
  return { doc: P.invoice(ref.doc), hash: ref.hash, payer: ref.payer }
}
function remember(ref) {
  historyList = [clean(ref), ...historyList.filter((r) => r.hash !== ref.hash)].slice(0, 25)
  try {
    localStorage.setItem('rp-v1', JSON.stringify(historyList))
  } catch {
    toast('Local storage unavailable. Export your receipt.')
  }
}
function toast(message) {
  $('toast').textContent = message
  clearTimeout(temp)
  temp = setTimeout(() => ($('toast').textContent = ''), 4500)
}
function dialog(title, html) {
  modal.innerHTML = `<div class="row"><h2>${title}</h2><button class="bare close" data-do="close" aria-label="Close">×</button></div>${html}`
  if (!modal.open) modal.showModal()
}
function label(name, action, cls = '', ico = '') {
  return `<button class="${cls}" data-do="${action}">${ico ? icon(ico) : ''}${name}</button>`
}
function setMode(m) {
  mode = m
  document
    .querySelectorAll('nav button')
    .forEach((b) => b.classList.toggle('active', b.dataset.do === m))
}
function crewHTML() {
  return `<div class="split">${doc.crew.map((c, i) => `<i class="c${i}" style="width:${c.share}%"></i>`).join('')}</div>
  <div class="payouts">${P.payouts(doc)
    .map(
      (c, i) =>
        `<button data-do="addresses" class="person bare"><span class="avatar c${i}">${icon({ Editor: 'cut', Colorist: 'color', 'Sound designer': 'audio' }[c.name] || 'user')}</span><span class="who">${esc(c.name)}<small>${short(c.address)}</small></span><span class="ratio">${c.share}%</span><b>${fmt(c.amount)} <small>XLM</small></b></button>`,
    )
    .join('')}</div>`
}
function clearMovie() {
  if (movie.startsWith('blob:')) {
    const old = movie
    if ($('player')) {
      $('player').removeAttribute('src')
      $('player').load()
    }
    setTimeout(() => URL.revokeObjectURL(old), 1000)
  }
  movie = ''
  currentHash = ''
  filename = ''
  problem = ''
}
async function loadDoc(next, ref = null) {
  const token = ++serial
  next = P.invoice(await next)
  if (token !== serial) return
  shared = location.hash.startsWith('#invoice=') && !ref
  if (next.file !== currentHash) clearMovie()
  doc = next
  receipt = ref
  verified = false
  problem = ''
  setMode(ref ? 'history' : 'home')
  if (!movie && next.file === sampleProof.doc.file) {
    const bytes = await (await fetch(sampleClip)).arrayBuffer()
    const hash = await P.digest(bytes)
    if (token !== serial) return
    currentHash = hash
    movie = sampleClip
    filename = 'Solstice_Final.mp4'
  }
  render()
  if (ref) await verifyLive(ref, token)
}
function render() {
  const match = doc.file === currentHash
  const paid = !!receipt
  const status = match ? 'Exact file match' : currentHash ? 'File mismatch' : 'Select your copy'
  const state = paid ? (verified ? 'Verified on Stellar' : 'Check transaction') : 'Payment due'
  const video = movie
    ? '<video id="player" controls playsinline muted loop preload="auto"></video>'
    : `<button class="empty bare" data-do="pick">${icon('file')}<strong>Select your video</strong>Compare it with the invoice fingerprint.</button>`
  const topBtns = paid
    ? label('All receipts', 'history')
    : (shared ? '' : label('Edit', 'edit', '', 'edit')) +
      label('Share invoice', 'share', '', 'share')
  const live = verified
    ? `<div class="proof">${doc.version === 2 ? '<div class="row"><span>Payment marker</span><b>1 test XLM</b></div>' : ''}<div class="row"><span>Ledger</span><b>${receipt.ledger}</b></div><div class="row"><span>Network fee</span><b>${fmt(receipt.fee)} XLM</b></div><div class="row"><span>Transaction</span><a href="${testLink(receipt.hash)}" target="_blank" rel="noopener">${short(receipt.hash)} ↗</a></div></div>`
    : ''
  const steps = paid
    ? `${live}<div class="actions">${label(verified ? 'Recheck' : 'Verify on Stellar', 'verify', verified ? '' : 'primary')}${label('Export JSON', 'export')}</div><a class="note" href="${P.base}/transactions/${receipt.hash}" target="_blank" rel="noopener">View transaction on Horizon ↗</a>`
    : `<button class="primary pay" data-do="pay" ${match ? '' : 'disabled'}>${match ? 'Pay ' + fmt(doc.total) + ' test XLM ' + icon('arrow') : icon('lock') + ' Match file to pay'}</button>
    <p class="note">${connected ? 'Varial · ' + short(connected.address) : 'Disposable account'} · Testnet only<br>Plus 1 XLM marker and up to ${fmt(P.costs(doc).maxFee)} XLM fee</p>
    ${label('Check for payment ↗', 'refresh', 'bare lookup')}`
  app.innerHTML = `<section class="headline"><div><div class="kicker">${paid ? 'Receipt' : 'Invoice'} &nbsp; / &nbsp; ${doc.id.length > 18 ? doc.id.slice(0, 11) + '…' + doc.id.slice(-4) : doc.id} &nbsp; / &nbsp; ${doc.stage === 'preview' ? 'Review copy' : 'Final export'}</div><h1>${esc(doc.title)}</h1><div class="client">Billed to <b>${esc(doc.client)}</b></div></div><div class="actions">${topBtns}</div></section>
    <section class="layout">
    <div><div class="media">${video}</div>
    <div class="row fileline"><div class="file"><span class="fileicon">${icon('file')}</span><div class="who">${esc(filename || 'No file selected')}<small>${movie ? 'On this device' : 'Delivery is separate'}</small></div></div>${label('Choose file', 'pick')}</div>
    <div class="finger ${match ? 'ok' : currentHash ? 'bad' : ''}"><div class="row"><strong>${icon(match ? 'check' : 'lock')}${status}</strong>${label('SHA-256 ↗', 'finger', 'bare')}</div><div>${match ? 'The export matches this invoice. Your video stays on your device.' : currentHash ? 'This copy differs from the invoiced export. Choose the original file.' : 'Choose the delivered export to check it locally.'}</div></div>
    ${authInfo()}
    ${!paid ? label('View a signed Testnet receipt ↗', 'example', 'bare textlink') : label('Start another invoice ↗', 'sample', 'bare textlink')}</div>
    <aside><div class="row"><span class="kicker">${paid ? 'Invoice total' : 'Amount due'}</span><span class="pill ${verified ? 'good' : ''}">${state}</span></div>
    <div class="total">${fmt(doc.total)} <span>XLM</span></div>
    <div class="row splithead"><b>Crew split</b><button class="bare" data-do="addresses">${doc.crew.length} recipient${doc.crew.length === 1 ? '' : 's'} ↗</button></div>
    ${crewHTML()}
    <div id="status" role="status" class="${problem ? 'issue' : ''}">${esc(problem)}</div>${steps}</aside></section>`
  if (movie) $('player').src = movie
  if (verified && doc.version === 2) {
    document
      .querySelector('.proof')
      .insertAdjacentHTML(
        'afterbegin',
        '<div class="row"><span>Total debited</span><b>' +
          fmt(P.fixed(P.units(doc.total) + P.units(P.markerCost) + P.units(receipt.fee))) +
          ' XLM</b></div>',
      )
  }
}
async function verifyLive(ref, token) {
  const el = $('status')
  el.textContent = 'Checking the memo and every payment with Horizon…'
  try {
    const result = await P.verify(ref)
    if (token !== serial || ref !== receipt) return
    receipt = result
    verified = true
    problem = ''
    render()
  } catch (e) {
    if (token !== serial || ref !== receipt) return
    verified = false
    problem = 'Unverified. ' + e.message
    render()
  }
}
function download(url, name) {
  const a = document.createElement('a')
  a.download = name
  a.href = url
  a.click()
}
function builder(isNew) {
  const draft = isNew ? guardedProof.doc : doc
  const row = (c) =>
    `<div class="recipient"><input aria-label="Recipient name" required maxlength="25" placeholder="Role or name" value="${esc(c.name)}"><input aria-label="Share percent" type="number" min="1" max="100" step="1" required placeholder="%" value="${c.share || ''}"><button type="button" class="bare" data-do="remove" aria-label="Remove recipient">×</button><input aria-label="Recipient address" required placeholder="Public Testnet address (G…)" pattern="G[A-Z2-7]{55}" value="${esc(c.address)}"></div>`
  dialog(
    isNew ? 'New invoice' : 'Edit invoice',
    `<form id="editor">
  <label>Project title<input id="title" maxlength="60" required value="${isNew ? '' : esc(draft.title)}" placeholder="Project / Version"></label>
  <div class="fields"><label>Bill to<input id="client" maxlength="40" required value="${isNew ? '' : esc(draft.client)}"></label>
  <label>Total in test XLM<input id="amount" inputmode="decimal" required value="${fmt(draft.total)}"></label></div>
  <label>What is this file?<select id="stage"><option value="final">Final export</option><option value="preview" ${!isNew && draft.stage === 'preview' ? 'selected' : ''}>Review copy · master delivered separately</option></select></label>
  <label>Video export · up to 200 MB<input id="exportFile" type="file" accept="video/*" ${isNew ? 'required' : ''}></label>
  <p>${isNew ? 'Choose your own video to fingerprint it locally.' : 'Leave the file empty to keep the current fingerprint. Editing creates a new invoice ID.'}</p>
  <div class="row"><b>Crew &nbsp; / &nbsp; shares in %</b><button type="button" id="add">+ Recipient</button></div>
  <p>Sample addresses are prefilled. Replace them with funded Testnet G addresses for your crew. Never paste private keys.</p>
  <div id="recipients">${draft.crew.map(row).join('')}</div>
  ${connected ? `<label class="signChoice"><input type="checkbox" id="asLead"> Sign as lead recipient using ${short(connected.address)}</label><p>Choose this to set your wallet as the first payout address. Check the split before signing.</p>` : '<p>Demo mode uses a temporary signing key. To sign as the lead recipient, close this form and connect your Testnet wallet.</p>'}
  <p id="validation" role="alert"></p>
  <button class="primary pay" type="submit">Create invoice ${icon('arrow')}</button></form>`,
  )
  if ($('asLead'))
    $('asLead').onchange = () => {
      const first = $('recipients').querySelector('[aria-label="Recipient address"]')
      if (first && $('asLead').checked) {
        first.dataset.prior = first.value
        first.value = connected.address
      } else if (first && first.dataset.prior !== undefined) first.value = first.dataset.prior
      $('editor').querySelector('button[type="submit"]').textContent = $('asLead').checked
        ? 'Review signature in Varial'
        : 'Create demo invoice'
    }
  $('add').onclick = () => {
    const rows = $('recipients')
    if (rows.children.length >= 5) return toast('Maximum of five recipients.')
    rows.insertAdjacentHTML('beforeend', row({ name: '', address: '', share: '' }))
  }
  $('editor').onsubmit = async (e) => {
    e.preventDefault()
    const form = e.target,
      submit = form.querySelector('button[type="submit"]')
    if (busy) return
    busy = true
    submit.disabled = true
    try {
      const file = $('exportFile').files[0]
      const crew = Array.from(document.querySelectorAll('.recipient'), (r) => {
        const [name, share, address] = r.querySelectorAll('input')
        return { name: name.value, share: Number(share.value), address: address.value.trim() }
      })
      const signer = $('asLead')?.checked ? connected : null
      const base = {
        title: $('title').value,
        client: $('client').value,
        total: $('amount').value.trim(),
        crew,
        file: draft.file,
        stage: $('stage').value,
      }
      if (file) {
        $('validation').textContent = 'Computing the fingerprint locally…'
        const digest = await fileHash(file)
        if (!modal.open || form !== $('editor')) return
        base.file = digest
      }
      $('validation').textContent = signer
        ? 'Approve the invoice message in your wallet…'
        : 'Signing your demo…'
      const signed = await P.issue(base, signer)
      if (file) attach(file, signed.file)
      modal.close()
      removeHash()
      await loadDoc(signed)
    } catch (ex) {
      if ($('validation')) $('validation').textContent = ex.message
    } finally {
      busy = false
      submit.disabled = false
    }
  }
}
async function fileHash(file) {
  if (file.size === 0 || file.size > 200 * 1024 * 1024 || !file.type.startsWith('video/'))
    throw Error('Select a nonempty video up to 200 MB.')
  return P.digest(await file.arrayBuffer())
}
function attach(file, hash) {
  clearMovie()
  currentHash = hash
  movie = URL.createObjectURL(file)
  filename = file.name
}
$('pick').onchange = async (e) => {
  const f = e.target.files[0],
    token = serial,
    selection = ++pickNumber
  e.target.value = ''
  if (!f || busy) return
  clearMovie()
  render()
  try {
    const h = await fileHash(f)
    if (serial !== token || selection !== pickNumber || busy) return
    attach(f, h)
    render()
  } catch (ex) {
    toast(ex.message)
  }
}
$('import').onchange = async (e) => {
  const file = e.target.files[0]
  e.target.value = ''
  if (!file || busy) return
  try {
    if (file.size > 24000) throw Error()
    const ref = clean(JSON.parse(await file.text()))
    if (!busy) {
      removeHash()
      await loadDoc(ref.doc, ref)
    }
  } catch {
    toast('Choose a valid RoamPay JSON receipt.')
  }
}
function removeHash() {
  shared = false
  if (location.hash) history.replaceState(null, '', location.href.split('#')[0])
}
function share() {
  const encoded = btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(doc))))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/=+$/, '')
  const url =
    (location.protocol === 'file:'
      ? 'https://roamfilm.github.io/roampay-stellar/'
      : location.href.split('#')[0]) +
    '#invoice=' +
    encoded
  dialog(
    'Share invoice',
    `<p>Send the link and deliver the original video separately. This link includes the invoice details, public addresses and file fingerprint. Anyone with the link can read them.</p><textarea id="link" readonly rows="3">${esc(url)}</textarea>${label('Copy invoice link', 'copy', 'primary pay', 'share')}<p>${doc.kind === 'lead' ? 'Signed by the lead recipient.' : 'Temporary demo signature only.'} Confirm the signer’s address separately. Anyone opening this link can check its payment status.</p>`,
  )
}
function authInfo() {
  if (doc.version === 1) return '<p class="note">Original v1 receipt · Unsigned invoice</p>'
  const lead = doc.kind === 'lead'
  const title = lead ? 'Lead signature valid' : 'Demo signature'
  const message = lead
    ? 'Compare this key with the editor’s known public address.'
    : 'Temporary key. This does not identify the editor.'
  return `<div class="issuer"><div class="row"><strong>${icon(lead ? 'check' : 'file')}${title}</strong>
  ${label(short(doc.issuer) + ' ↗', 'issuer', 'bare')}</div><small>${message}</small></div>`
}
function showIssuer() {
  dialog(
    'Check the signer',
    `<p>${doc.kind === 'lead' ? 'The first recipient signed the invoice with this public key. Check it against an address you got directly from your editor.' : 'This sample uses an ephemeral signing key. It proves the invoice was signed by that key, without identifying a person.'}</p>
  <code>${doc.issuer}</code>
  <label>Known editor address<input id="known" maxlength="56" placeholder="G…" autocomplete="off" spellcheck="false"></label>
  <p id="compared" role="status">Use a separate, trusted channel to obtain it.</p>
  <p>Signed invoice ID</p><code>${doc.id}</code>
  <p>Single-payment marker · Stellar Testnet</p><code>${P.marker(doc)}</code>
  <p>The marker reserves 1 test XLM permanently on this Testnet. Each invoice has its own marker. A new invoice can be paid separately.</p>`,
  )
  $('known').oninput = () => {
    const same = $('known').value.trim() === doc.issuer
    $('compared').textContent = same
      ? 'Exact signer address match.'
      : 'No match. Check the address before paying.'
    $('compared').className = same ? 'ok' : 'issue'
  }
}
function walletPanel() {
  dialog(
    'Stellar wallet',
    connected
      ? `<p>Connected for this session · Testnet</p><code>${connected.address}</code>
    <p>Use New invoice to sign as the first recipient. To pay, connect a separate, funded client account.</p>
    ${label('Disconnect', 'disconnect')}`
      : `<p>Use the Varial desktop extension (formerly Freighter) with a single-key account on <b>Stellar Testnet</b>. The wallet asks before each signature.</p><p>Never paste a secret key. You can also use the disposable demo without a wallet.</p>
    ${label('Connect Varial', 'connect', 'primary pay')}<p><a href="https://docs.varialwallet.com/" target="_blank" rel="noopener">Wallet documentation ↗</a></p>`,
  )
  modal.insertAdjacentHTML('beforeend', '<div id="walletError" role="alert" class="issue"></div>')
}
async function walletAction(disconnect = false) {
  busy = true
  try {
    if (disconnect) {
      connected = null
      await wallet.disconnect()
    } else connected = await wallet.connect()
    modal.close()
    toast(connected ? 'Wallet connected on Testnet.' : 'Disconnected.')
  } catch (e) {
    if (!disconnect) $('walletError').textContent = e.message
    else {
      modal.close()
      toast('Disconnected locally. Check the site permissions in Varial.')
    }
  } finally {
    busy = false
    $('walletLink').textContent = connected ? short(connected.address) : 'Connect wallet'
    if (mode === 'home' && doc && $('status')) render()
  }
}
async function recover() {
  const found = await P.findPayment(doc)
  if (!found) return false
  remember(found)
  receipt = found
  verified = true
  problem = ''
  setMode('history')
  render()
  return true
}
async function refreshLink() {
  if (receipt || busy) return
  busy = true
  try {
    $('status').textContent = 'Looking up this invoice on Stellar Testnet…'
    if (!(await recover())) {
      problem = ''
      render()
    }
  } catch (e) {
    problem = 'Could not confirm invoice status. ' + e.message
    render()
  } finally {
    busy = false
  }
}
function reviewPayment() {
  const { maxFee, maxTotal } = P.costs(doc)
  const prior = historyList.some((r) => r.doc.id === doc.id)
  dialog(
    'Confirm test payment',
    `<p>${doc.stage === 'preview' ? '<b>Review copy.</b> The clean master is separate.' : '<b>Final export.</b>'} Compare all addresses with your crew.</p>
  ${doc.kind === 'demo' ? '<p class="warn">A temporary demo key signed this invoice. No editor identity is verified.</p>' : '<p>First payout key signed this invoice. Confirm it with your editor.</p>'}
  ${prior ? '<p class="issue">Earlier attempt detected. We will recheck the ledger before sending.</p>' : ''}
  ${P.payouts(doc)
    .map((c) => `<p>${esc(c.name)} · ${fmt(c.amount)} XLM</p><code>${c.address}</code>`)
    .join('')}
  <div class="cost"><div class="row"><span>Crew payout</span><b>${fmt(doc.total)} XLM</b></div>
  <div class="row"><span>One-time marker</span><b>1 XLM</b></div>
  <div class="row"><span>Fee cap</span><b>${fmt(maxFee)} XLM</b></div>
  <div class="row"><b>Maximum debit</b><b>${fmt(maxTotal)} test XLM</b></div></div>
  <details><summary>Why a marker?</summary><p>Creating this account in the same transaction prevents a second RoamPay payout for this invoice ID. The 1 test XLM stays there. Even failed attempts may incur a network fee.</p><code>${P.marker(doc)}</code></details>
  ${connected ? '<p>Pay from your connected Testnet account</p><code>' + connected.address + '</code>' : '<p>Friendbot funds the disposable payer. No real funds are involved.</p>'}
  ${label(connected ? 'Sign in Varial' : 'Confirm on Testnet', 'confirm', 'primary pay', 'arrow')}`,
  )
}
async function payment() {
  if (busy || receipt || currentHash !== doc.file || doc.version !== 2) return
  busy = true
  let pending = null
  try {
    dialog(
      'Stellar Testnet',
      '<div id="progress" role="status">Checking for an existing payment…</div><progress></progress><p>Keep this page open until the receipt appears.</p>',
    )
    modal.querySelector('button').disabled = true
    if (await recover()) {
      modal.close()
      return
    }
    let signer = connected
    if (!signer) {
      $('progress').textContent = 'Funding a disposable Testnet account…'
      const key = StellarSdk.Keypair.random()
      await P.fund(key)
      signer = P.localSigner(key)
    } else await signer.current()
    $('progress').textContent = connected
      ? 'Review the transaction in Varial.'
      : 'Signing one protected transaction…'
    const ref = await P.pay(doc, currentHash, signer, (r) => {
      pending = r
      remember(r)
      $('progress').textContent = 'Waiting for Stellar confirmation…'
    })
    modal.close()
    await loadDoc(doc, ref)
  } catch (e) {
    modal.close()
    // Even if a second submit loses a race, resolve the winning receipt.
    try {
      if (await recover()) return
    } catch {}
    if (pending) await loadDoc(doc, pending)
    else {
      problem = 'Payment not sent. ' + e.message
      render()
    }
  } finally {
    busy = false
  }
}
modal.oncancel = (e) => {
  if (busy) e.preventDefault()
}
function historyView() {
  ++serial
  setMode('history')
  app.innerHTML = `<section class="headline"><div><div class="kicker">Stellar Testnet</div><h1>Receipts</h1><div class="client">Open a transaction to check it live. Up to 25 recent attempts are stored in this browser.</div></div>${label('Import JSON', 'import')}</section>
  <div class="list">${samples()
    .map(
      (r, i) =>
        `<button class="record bare" data-do="open" data-index="${i}"><span class="fileicon">${icon('file')}</span><span class="who">${esc(r.doc.title)} <small>${i === 0 ? 'Signed sample' : i === 1 ? 'Original demo' : r.doc.id.slice(0, 11)} &nbsp; / &nbsp; ${short(r.hash)}</small></span><b>${fmt(r.doc.total)} XLM</b>${icon('arrow')}</button>`,
    )
    .join('')}</div>
  <p>Receipts contain invoice data and public account details. Save a JSON copy before clearing site storage. Stellar Testnet may reset.</p>`
}
document.addEventListener('click', async (e) => {
  const button = e.target.closest('button[data-do]')
  if (!button || busy) return
  try {
    switch (button.dataset.do) {
      case 'close':
        modal.close()
        break
      case 'wallet':
        walletPanel()
        break
      case 'connect':
        await walletAction()
        break
      case 'disconnect':
        await walletAction(true)
        break
      case 'issuer':
        showIssuer()
        break
      case 'refresh':
        await refreshLink()
        if (!receipt && !problem) toast('No payment found for this invoice yet.')
        break
      case 'home':
        if (!doc || receipt) {
          removeHash()
          await loadDoc(fresh())
        } else {
          setMode('home')
          render()
          if (shared) await refreshLink()
        }
        break
      case 'history':
        historyView()
        break
      case 'sample':
        removeHash()
        clearMovie()
        await loadDoc(fresh())
        break
      case 'create':
        builder(true)
        break
      case 'edit':
        builder(false)
        break
      case 'remove':
        button.closest('.recipient').remove()
        break
      case 'pick':
        $('pick').click()
        break
      case 'import':
        $('import').click()
        break
      case 'share':
        share()
        break
      case 'copy':
        $('link').select()
        try {
          await navigator.clipboard.writeText($('link').value)
          button.textContent = 'Copied ✓'
        } catch {
          button.textContent = 'Press Ctrl+C to copy'
        }
        break
      case 'finger':
        dialog(
          'File fingerprint',
          `<p>SHA-256 · Required by this invoice</p><code>${doc.file}</code>${currentHash ? '<p>Selected video</p><code>' + currentHash + '</code>' : ''}<p>The Stellar memo commits to this fingerprint and the full invoice. A file match does not authenticate the sender.</p>${doc.file === sampleProof.doc.file ? label('Download sample video', 'download') : ''}`,
        )
        break
      case 'download':
        download(sampleClip, 'Solstice_Final.mp4')
        break
      case 'addresses':
        dialog(
          'Payout addresses',
          P.payouts(doc)
            .map((c) => `<p>${esc(c.name)} · ${fmt(c.amount)} XLM</p><code>${c.address}</code>`)
            .join(''),
        )
        break
      case 'guide':
        dialog(
          'How it works',
          `<p><b>01 &nbsp; Create.</b> Invoice a video export. Set each person’s share and public Testnet address. The sample uses disposable recipients.</p><p><b>02 &nbsp; Review.</b> Share the signed link and send the exact file separately. Compare the signer’s address with your editor via a trusted channel. Your browser compares the local file with the fingerprint.</p><p><b>03 &nbsp; Pay.</b> Use a temporary account or a funded Varial Testnet wallet. One transaction creates a 1 XLM marker and pays the crew together.</p><p><b>04 &nbsp; Verify.</b> Export a receipt to check the invoice and file again. Reopen a signed link to find its payment across devices. The signature identifies a key. Confirm the owner separately. A new invoice has a new ID. There is no escrow. Use test data only.</p>${label('Load sample invoice', 'guideSample', 'primary pay')}`,
        )
        break
      case 'guideSample':
        modal.close()
        removeHash()
        clearMovie()
        await loadDoc(fresh())
        break
      case 'pay':
        if (!receipt && currentHash === doc.file) reviewPayment()
        break
      case 'confirm':
        await payment()
        break
      case 'example':
        removeHash()
        await loadDoc(guardedProof.doc, clean(guardedProof))
        break
      case 'open': {
        const ref = samples()[Number(button.dataset.index)]
        removeHash()
        await loadDoc(ref.doc, ref)
        break
      }
      case 'verify':
        await verifyLive(receipt, ++serial)
        break
      case 'export':
        download(
          'data:application/json;charset=utf-8,' +
            encodeURIComponent(JSON.stringify(receipt, null, 2)),
          doc.id + '-receipt.json',
        )
        break
    }
  } catch (err) {
    toast(err.message)
  }
})
async function start() {
  if (busy) return
  try {
    const hash = location.hash
    if (!hash) return await loadDoc(fresh())
    if (hash === '#proof') return await loadDoc(guardedProof.doc, clean(guardedProof))
    if (hash === '#original') return await loadDoc(sampleProof.doc, clean(sampleProof))
    if (hash.length > 12000 || !hash.startsWith('#invoice=')) throw Error()
    const bytes = Uint8Array.from(
      atob(hash.slice(9).replaceAll('-', '+').replaceAll('_', '/')),
      (c) => c.charCodeAt(0),
    )
    const decoded = P.invoice(JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)))
    if (decoded.version !== 2)
      throw Error('This old link is unsigned. Ask the creator to issue a new signed link.')
    await loadDoc(decoded)
    if (doc?.id === decoded.id && mode === 'home') await refreshLink()
  } catch (e) {
    ++serial
    doc = null
    receipt = null
    clearMovie()
    app.innerHTML =
      '<h1>Cannot open invoice</h1><p>The signed link is incomplete, unsupported or has been changed. Request a fresh link from the editor. Open it over HTTPS or localhost.</p>' +
      label('Open sample invoice', 'sample')
  }
}
window.addEventListener('hashchange', () => {
  if (!busy) {
    modal.close()
    start()
  } else toast('Finish the current action and reload to open the new link.')
})
start()
