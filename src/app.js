const P=protocol(StellarSdk)
const $=id=>document.getElementById(id)
const app=$('app'), modal=$('modal')
const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;')
const fmt=x=>String(x).replace(/(\.\d*?)0+$/,'$1').replace(/\.$/,'')
const short=s=>s.slice(0,7)+'…'+s.slice(-6)
const fresh=()=>P.invoice({...sampleProof.doc,id:'RP-'+P.hex(crypto.getRandomValues(new Uint8Array(4))).toUpperCase()})
const testLink=h=>'https://stellar.expert/explorer/testnet/tx/'+h
const pad=s=>String(s).padStart(2,'0')
const icons={
  check:'M5 12l5 5L20 6',
  edit:'M4 20l1-5L17 3l4 4L9 19z M14 6l4 4',
  share:'M10 14l4-4 M8 10l-3 3a4.3 4.3 0 006 6l3-3 M16 14l3-3a4.3 4.3 0 00-6-6l-3 3',
  arrow:'M4 12h16 M13 5l7 7-7 7',
  cut:'M5 5l15 15M5 19L20 4 M9 5a3 3 0 11-6 0 3 3 0 016 0M9 19a3 3 0 11-6 0 3 3 0 016 0',
  color:'M12 12a5 5 0 110-10 5 5 0 010 10M8 21a5 5 0 110-10 5 5 0 010 10M16 21a5 5 0 110-10 5 5 0 010 10',
  audio:'M3 10v4M7 6v12M12 2v20M17 6v12M21 10v4',
  file:'M4 3h16v18H4zM4 8h16M4 16h16M9 3v5M15 3v5M9 16v5M15 16v5',
  lock:'M5 10h14v11H5zM8 10V7a4 4 0 018 0v3M12 14v3',
  user:'M8 8a4 4 0 108 0 4 4 0 10-8 0M4 21a8 7 0 0116 0'
}
const icon=name=>`<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${icons[name]}"/></svg>`
let doc=fresh(), movie='', currentHash='', filename='', problem='', receipt, verified=false, busy=false, serial=0, mode='home', temp, historyList=[]
try {historyList=JSON.parse(localStorage.getItem('rp-v1')||'[]').slice(0,25).map(clean)} catch {}
function clean(ref) {
  if(!/^[0-9a-f]{64}$/.test(ref?.hash)||!StellarSdk.StrKey.isValidEd25519PublicKey(ref.payer)) throw Error('Invalid receipt reference.')
  return {doc:P.invoice(ref.doc),hash:ref.hash,payer:ref.payer}
}
function remember(ref){
  historyList=[clean(ref),...historyList.filter(r=>r.hash!==ref.hash)].slice(0,25)
  try{localStorage.setItem('rp-v1',JSON.stringify(historyList))}catch{toast('Local storage unavailable. Export your receipt.')}
}
function toast(message){
  $('toast').textContent=message
  clearTimeout(temp)
  temp=setTimeout(()=>$('toast').textContent='',4500)
}
function dialog(title,html){
  modal.innerHTML=`<div class="row"><h2>${title}</h2><button class="bare close" data-do="close" aria-label="Close">×</button></div>${html}`
  if(!modal.open)modal.showModal()
}
function label(name,action,cls='',ico=''){
  return `<button class="${cls}" data-do="${action}">${ico?icon(ico):''}${name}</button>`
}
function setMode(m) {
  mode=m
  document.querySelectorAll('nav button').forEach(b=>b.classList.toggle('active',b.dataset.do===m))
}
function crewHTML(){
  return `<div class="split">${doc.crew.map((c,i)=>`<i class="c${i}" style="width:${c.share}%"></i>`).join('')}</div>
  <div class="payouts">${P.payouts(doc).map((c,i)=>`<button data-do="addresses" class="person bare"><span class="avatar c${i}">${icon(({Editor:'cut',Colorist:'color','Sound designer':'audio'})[c.name]||'user')}</span><span class="who">${esc(c.name)}<small>${short(c.address)}</small></span><span class="ratio">${c.share}%</span><b>${fmt(c.amount)} <small>XLM</small></b></button>`).join('')}</div>`
}
function clearMovie(){
  if(movie.startsWith('blob:')){
    const old=movie
    if($('player')){$('player').removeAttribute('src');$('player').load()}
    setTimeout(()=>URL.revokeObjectURL(old),1000)
  }
  movie='';currentHash='';filename='';problem=''
}
async function loadDoc(next,ref=null){
  const token=++serial
  if(next.file!==currentHash) clearMovie()
  doc=next;receipt=ref;verified=false;problem=''
  setMode(ref?'history':'home')
  if(!movie && next.file===sampleProof.doc.file){
    const bytes=await (await fetch(sampleClip)).arrayBuffer()
    const hash=await P.digest(bytes)
    if(token!==serial)return
    currentHash=hash;movie=sampleClip;filename='Solstice_Final.mp4'
  }
  render()
  if(ref)await verifyLive(ref,token)
}
function render(){
  const match=doc.file===currentHash
  const paid=!!receipt
  const status=match?'Exact file match':currentHash?'File mismatch':'Select your copy'
  const state=paid?(verified?'Verified on Stellar':'Check transaction'):'Payment due'
  const video=movie?'<video id="player" controls playsinline muted loop preload="auto"></video>':`<button class="empty bare" data-do="pick">${icon('file')}<strong>Select your video</strong>Compare it with the invoice fingerprint.</button>`
  const topBtns=paid?label('All receipts','history'):label('Edit','edit','','edit')+label('Share invoice','share','','share')
  const live=verified?`<div class="proof"><div class="row"><span>Ledger</span><b>${receipt.ledger}</b></div><div class="row"><span>Network fee</span><b>${fmt(receipt.fee)} XLM</b></div><div class="row"><span>Transaction</span><a href="${testLink(receipt.hash)}" target="_blank" rel="noopener">${short(receipt.hash)} ↗</a></div></div>`:''
  const steps=paid?`${live}<div class="actions">${label(verified?'Recheck':'Verify on Stellar','verify',verified?'':'primary')}${label('Export JSON','export')}</div><a class="note" href="${P.base}/transactions/${receipt.hash}" target="_blank" rel="noopener">View transaction on Horizon ↗</a>`:
    `<button class="primary pay" data-do="pay" ${match?'':'disabled'}>${match?'Pay '+fmt(doc.total)+' test XLM '+icon('arrow'):icon('lock')+' Match file to pay'}</button>
    <p class="note">Disposable test account · No real money</p>`
  app.innerHTML=`<section class="headline"><div><div class="kicker">${paid?'Receipt':'Invoice'} &nbsp; / &nbsp; ${doc.id}</div><h1>${esc(doc.title)}</h1><div class="client">Billed to <b>${esc(doc.client)}</b></div></div><div class="actions">${topBtns}</div></section>
    <section class="layout">
    <div><div class="media">${video}</div>
    <div class="row fileline"><div class="file"><span class="fileicon">${icon('file')}</span><div class="who">${esc(filename||'No file selected')}<small>${movie?'On this device':'Delivery is separate'}</small></div></div>${label('Choose file','pick')}</div>
    <div class="finger ${match?'ok':currentHash?'bad':''}"><div class="row"><strong>${icon(match?'check':'lock')}${status}</strong>${label('SHA-256 ↗','finger','bare')}</div><div>${match?'The export matches this invoice. Your video stays on your device.':currentHash?'This copy differs from the invoiced export. Choose the original file.':'Choose the delivered export to check it locally.'}</div></div>
    ${!paid?label('View a real Testnet receipt ↗','example','bare textlink'):label('Start another invoice ↗','sample','bare textlink')}</div>
    <aside><div class="row"><span class="kicker">${paid?'Invoice total':'Amount due'}</span><span class="pill ${verified?'good':''}">${state}</span></div>
    <div class="total">${fmt(doc.total)} <span>XLM</span></div>
    <div class="row splithead"><b>Crew split</b><button class="bare" data-do="addresses">${doc.crew.length} recipient${doc.crew.length===1?'':'s'} ↗</button></div>
    ${crewHTML()}
    <div id="status" role="status" class="${problem?'issue':''}">${esc(problem)}</div>${steps}</aside></section>`
  if(movie)$('player').src=movie
}
async function verifyLive(ref,token) {
  const el=$('status')
  el.textContent='Checking the memo and every payment with Horizon…'
  try {
    const result=await P.verify(ref)
    if(token!==serial || ref!==receipt)return
    receipt=result;verified=true;problem='';render()
  } catch(e) {
    if(token!==serial || ref!==receipt)return
    verified=false;problem='Unverified. '+e.message;render()
  }
}
function download(url,name){
  const a=document.createElement('a')
  a.download=name;a.href=url;a.click()
}
function builder(isNew) {
  const draft=isNew?fresh():doc
  const row=c=>`<div class="recipient"><input aria-label="Recipient name" required maxlength="25" placeholder="Role or name" value="${esc(c.name)}"><input aria-label="Share percent" type="number" min="1" max="100" step="1" required placeholder="%" value="${c.share||''}"><button type="button" class="bare" data-do="remove" aria-label="Remove recipient">×</button><input aria-label="Recipient address" required placeholder="Public Testnet address (G…)" pattern="G[A-Z2-7]{55}" value="${esc(c.address)}"></div>`
  dialog(isNew?'New invoice':'Edit invoice',`<form id="editor">
  <label>Project title<input id="title" maxlength="60" required value="${isNew?'':esc(draft.title)}" placeholder="Project / Version"></label>
  <div class="fields"><label>Bill to<input id="client" maxlength="40" required value="${isNew?'':esc(draft.client)}"></label>
  <label>Total in test XLM<input id="amount" inputmode="decimal" required value="${fmt(draft.total)}"></label></div>
  <label>Video export · up to 200 MB<input id="exportFile" type="file" accept="video/*" ${isNew?'required':''}></label>
  <p>${isNew?'Choose your own video to fingerprint it locally.':'Leave the file empty to keep the current fingerprint. Editing creates a new invoice ID.'}</p>
  <div class="row"><b>Crew &nbsp; / &nbsp; shares in %</b><button type="button" id="add">+ Recipient</button></div>
  <p>Sample addresses are prefilled. Replace them with funded Testnet G addresses for your crew. Never paste private keys.</p>
  <div id="recipients">${draft.crew.map(row).join('')}</div>
  <p id="validation" role="alert"></p>
  <button class="primary pay" type="submit">Create invoice ${icon('arrow')}</button></form>`)
  $('add').onclick=()=>{
    const rows=$('recipients')
    if(rows.children.length>=5)return toast('Maximum of five recipients.')
    rows.insertAdjacentHTML('beforeend',row({name:'',address:'',share:''}))
  }
  $('editor').onsubmit=async e=>{
    e.preventDefault()
    const submit=e.submitter,form=e.target
    submit.disabled=true
    try {
      const file=$('exportFile').files[0]
      const crew=Array.from(document.querySelectorAll('.recipient'),r=>{
        const [name,share,address]=r.querySelectorAll('input')
        return {name:name.value,share:Number(share.value),address:address.value.trim()}
      })
      const base=P.invoice({...fresh(),title:$('title').value,client:$('client').value,total:$('amount').value.trim(),crew,file:draft.file})
      if(file){
        $('validation').textContent='Computing the fingerprint locally…'
        const digest=await fileHash(file)
        if(!modal.open||form!==$('editor'))return
        base.file=digest;attach(file,digest)
      }
      modal.close();removeHash();await loadDoc(base)
    } catch(ex) {if($('validation'))$('validation').textContent=ex.message}
    finally {submit.disabled=false}
  }
}
async function fileHash(file) {
  if(file.size===0 || file.size>200*1024*1024 || !file.type.startsWith('video/'))throw Error('Select a nonempty video up to 200 MB.')
  return P.digest(await file.arrayBuffer())
}
function attach(file,hash){
  clearMovie()
  currentHash=hash;movie=URL.createObjectURL(file);filename=file.name
}
$('pick').onchange=async e=>{
  const f=e.target.files[0],token=serial
  e.target.value=''
  if(!f||busy)return
  try{
    const h=await fileHash(f)
    if(serial!==token||busy)return
    attach(f,h);render()
  }catch(ex){toast(ex.message)}
}
$('import').onchange=async e=>{
  const file=e.target.files[0]
  e.target.value=''
  if(!file||busy)return
  try{
    if(file.size>24000)throw Error()
    const ref=clean(JSON.parse(await file.text()))
    if(!busy){removeHash();await loadDoc(ref.doc,ref)}
  } catch {toast('Choose a valid RoamPay JSON receipt.')}
}
function removeHash(){
  if(location.hash)history.replaceState(null,'',location.href.split('#')[0])
}
function share(){
  const encoded=btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(doc)))).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'')
  const url=(location.protocol==='file:'?'https://roamfilm.github.io/roampay-stellar/':location.href.split('#')[0])+'#invoice='+encoded
  dialog('Share invoice',`<p>Send the link and deliver the original video separately. This link includes the invoice details, public addresses and file fingerprint. Anyone with the link can read them.</p><textarea id="link" readonly rows="3">${esc(url)}</textarea>${label('Copy invoice link','copy','primary pay','share')}<p>Confirm addresses and the invoice ID with your client separately. Testnet links are unsigned and can be edited.</p>`)
}
async function payment(){
  if(busy||receipt||currentHash!==doc.file)return
  busy=true
  let pending=null
  try{
    const key=StellarSdk.Keypair.random()
    dialog('Paying on Testnet','<div id="progress" role="status">Funding a disposable client with Friendbot…</div><progress></progress><p>Keep this page open until the receipt appears.</p>')
    modal.querySelector('button').disabled=true
    await P.fund(key)
    $('progress').textContent='Signing and submitting one transaction…'
    const ref=await P.pay(doc,currentHash,key,r=>{pending=r;remember(r)})
    modal.close()
    await loadDoc(doc,ref)
  }catch(e){
    modal.close()
    if(pending)await loadDoc(doc,pending)
    else {problem='Payment not sent. '+e.message;render()}
  }finally{busy=false}
}
modal.oncancel=e=>{if(busy)e.preventDefault()}
function historyView(){
  ++serial;setMode('history')
  app.innerHTML=`<section class="headline"><div><div class="kicker">Stellar Testnet</div><h1>Receipts</h1><div class="client">Open a transaction to check it live. Up to 25 recent attempts are stored in this browser.</div></div>${label('Import JSON','import')}</section>
  <div class="list">${[clean(sampleProof),...historyList].map((r,i)=>`<button class="record bare" data-do="open" data-index="${i}"><span class="fileicon">${icon('file')}</span><span class="who">${esc(r.doc.title)} <small>${i===0?'Sample receipt':r.doc.id} &nbsp; / &nbsp; ${short(r.hash)}</small></span><b>${fmt(r.doc.total)} XLM</b>${icon('arrow')}</button>`).join('')}</div>
  <p>Receipts contain invoice data and public account details. Save a JSON copy before clearing site storage. Stellar Testnet may reset.</p>`
}
document.addEventListener('click',async e=>{
  const button=e.target.closest('button[data-do]')
  if(!button||busy)return
  try{
    switch(button.dataset.do){
      case 'close':modal.close();break
      case 'home':if(receipt){removeHash();await loadDoc(fresh())}else{setMode('home');render()}break
      case 'history':historyView();break
      case 'sample':removeHash();clearMovie();await loadDoc(fresh());break
      case 'create':builder(true);break
      case 'edit':builder(false);break
      case 'remove':button.closest('.recipient').remove();break
      case 'pick':$('pick').click();break
      case 'import':$('import').click();break
      case 'share':share();break
      case 'copy':
        $('link').select()
        try{await navigator.clipboard.writeText($('link').value);button.textContent='Copied ✓'}
        catch{button.textContent='Press Ctrl+C to copy'}
        break
      case 'finger':
        dialog('File fingerprint',`<p>SHA-256 · Required by this invoice</p><code>${doc.file}</code>${currentHash?'<p>Selected video</p><code>'+currentHash+'</code>':''}<p>The Stellar memo commits to this fingerprint and the full invoice. A file match does not authenticate the sender.</p>${doc.file===sampleProof.doc.file?label('Download sample video','download'):''}`);break
      case 'download':download(sampleClip,'Solstice_Final.mp4');break
      case 'addresses':
        dialog('Payout addresses',P.payouts(doc).map(c=>`<p>${esc(c.name)} · ${fmt(c.amount)} XLM</p><code>${c.address}</code>`).join(''));break
      case 'guide':
        dialog('How it works',`<p><b>01 &nbsp; Create.</b> Invoice a video export. Set each person’s share and public Testnet address. The sample uses disposable recipients.</p><p><b>02 &nbsp; Review.</b> Share the link and deliver the video separately. Check the addresses with the sender. Your browser compares the local file with the fingerprint.</p><p><b>03 &nbsp; Pay.</b> A temporary client funded by Friendbot signs a single multi-operation XLM transaction. All payments succeed or fail together.</p><p><b>04 &nbsp; Verify.</b> Export a receipt to check the invoice and file again. This demo provides no identity check, escrow or cross-device duplicate protection. Only use test data.</p>${label('Load sample invoice','guideSample','primary pay')}`);break
      case 'guideSample':modal.close();removeHash();clearMovie();await loadDoc(fresh());break
      case 'pay':
        if(!receipt && currentHash===doc.file){
          const duplicate=historyList.some(r=>r.doc.id===doc.id)
          dialog('Confirm test payment',`<p>Send <b>${fmt(doc.total)} test XLM</b> in one transaction from a temporary Friendbot account. No real money or wallet needed.</p>
          ${duplicate?'<p class="issue">This invoice already has a payment attempt on this device. Check Receipts before paying again.</p>':''}
          ${P.payouts(doc).map(c=>`<p>${esc(c.name)} · ${fmt(c.amount)} XLM</p><code>${c.address}</code>`).join('')}
          <p>Check the addresses. This demo cannot prevent duplicate payments across devices. The network fee is paid by the test account.</p>
          ${label('Confirm on Testnet','confirm','primary pay','arrow')}`)
        }break
      case 'confirm':await payment();break
      case 'example':removeHash();await loadDoc(sampleProof.doc,clean(sampleProof));break
      case 'open':{
        const ref=[clean(sampleProof),...historyList][Number(button.dataset.index)]
        removeHash();await loadDoc(ref.doc,ref);break
      }
      case 'verify':await verifyLive(receipt,++serial);break
      case 'export':download('data:application/json;charset=utf-8,'+encodeURIComponent(JSON.stringify(receipt,null,2)),doc.id+'-receipt.json');break
    }
  }catch(err){toast(err.message)}
})
async function start(){
  if(busy)return
  try{
    const hash=location.hash
    if(!hash)return await loadDoc(fresh())
    if(hash.length>12000||!hash.startsWith('#invoice='))throw Error()
    const bytes=Uint8Array.from(atob(hash.slice(9).replaceAll('-','+').replaceAll('_','/')),c=>c.charCodeAt(0))
    const decoded=P.invoice(JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes)))
    await loadDoc(decoded)
  }catch{
    ++serial
    app.innerHTML='<h1>Cannot open invoice</h1><p>Use a complete RoamPay link in a modern browser over HTTPS or localhost.</p>'+label('Open sample invoice','sample')
  }
}
window.addEventListener('hashchange',()=>{if(!busy){modal.close();start()}})
start()

