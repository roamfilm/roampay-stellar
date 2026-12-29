// This factory is shared verbatim by the browser, the CLI and tests.
export function protocol(S) {
  const base = 'https://horizon-testnet.stellar.org'
  const hex = data => Array.from(new Uint8Array(data), x => x.toString(16).padStart(2,'0')).join('')
  const digest = async data => hex(await crypto.subtle.digest('SHA-256',data))
  const ensure = (ok, message) => { if (!ok) throw new Error(message) }
  const fixed = n => (n/10000000n).toString()+'.'+(n%10000000n).toString().padStart(7,'0')
  function units(amount) {
    ensure(typeof amount==='string' && /^(0|[1-9]\d{0,3})(\.\d{1,7})?$/.test(amount),'Use a positive amount with up to 7 decimal places.')
    const [i,f=''] = amount.split('.')
    const n = BigInt(i+f.padEnd(7,'0'))
    ensure(n>0n && n<=50000000000n,'Choose a total above zero and up to 5,000 test XLM.')
    return n
  }
  function invoice(raw) {
    const field = (x,n) => {
      ensure(typeof x==='string' && x.trim().length && x.length<=n && !/[\u0000-\u001f\u202a-\u202e\u2066-\u2069]/u.test(x),'Check the names and title.')
      ensure(!/S[A-Z2-7]{55}/.test(x),'Never use a secret key in an invoice.')
      return x.trim().normalize('NFC')
    }
    ensure(raw?.version===1 && /^RP-[A-F0-9]{8}$/.test(raw.id),'Unknown invoice format.')
    ensure(typeof raw.file==='string' && /^[0-9a-f]{64}$/.test(raw.file),'Missing file fingerprint.')
    ensure(Array.isArray(raw.crew) && raw.crew.length>=1 && raw.crew.length<=5,'Add one to five recipients.')
    const crew=raw.crew.map(({name,address,share})=>{
      ensure(typeof address==='string' && S.StrKey.isValidEd25519PublicKey(address),'Each recipient needs a valid public G address.')
      ensure(Number.isInteger(share) && share>=1 && share<=100,'Enter whole percentages between 1 and 100.')
      return {name:field(name,25),address,share}
    })
    ensure(crew.reduce((s,r)=>s+r.share,0)===100,'Shares must total 100%.')
    ensure(new Set(crew.map(c=>c.address)).size===crew.length,'Use distinct recipient accounts.')
    const doc={version:1,id:raw.id,title:field(raw.title,60),client:field(raw.client,40),file:raw.file,total:fixed(units(raw.total)),crew}
    payouts(doc)
    return doc
  }
  function payouts(doc) {
    const n=units(doc.total)
    const cuts=doc.crew.map(c=>n*BigInt(c.share)/100n)
    cuts[0]+=n-cuts.reduce((a,b)=>a+b,0n)
    ensure(cuts.every(c=>c>0n),'Each payout must be at least one stroop.')
    return doc.crew.map((c,i)=>({...c,amount:fixed(cuts[i])}))
  }
  const commitment=doc=>digest(new TextEncoder().encode('RoamPay/StellarTestnet/v1\n'+JSON.stringify(invoice(doc))))
  async function read(url,options={}) {
    const res=await fetch(url,{signal:AbortSignal.timeout(35000),...options})
    if(!res.ok) {
      let codes
      try { codes=(await res.json()).extras?.result_codes } catch {}
      const provider=url.startsWith(base)?'Horizon':'Friendbot'
      throw new Error(provider+' responded '+res.status+(codes?' · '+[codes.transaction,...(codes.operations||[])].join(' '):'')+'. Check Testnet availability and the recipient accounts.')
    }
    return res.json()
  }
  async function fund(key) {
    await read('https://friendbot.stellar.org/?addr='+key.publicKey())
  }
  async function sign(key,ops,memo) {
    const a=key.publicKey()
    const {sequence}=await read(base+'/accounts/'+a)
    const builder=new S.TransactionBuilder(new S.Account(a,sequence),{fee:'1000',networkPassphrase:S.Networks.TESTNET})
    for(const op of ops) builder.addOperation(op)
    if(memo) builder.addMemo(S.Memo.hash(memo))
    const tx=builder.setTimeout(120).build()
    tx.sign(key)
    return tx
  }
  async function submit(tx) {
    return read(base+'/transactions',{method:'POST',body:new URLSearchParams({tx:tx.toXDR()})})
  }
  async function pay(raw,file,key,onSigned=()=>{}) {
    const doc=invoice(raw)
    ensure(file===doc.file,'File mismatch. Choose the exact export.')
    ensure(!doc.crew.some(c=>c.address===key.publicKey()),'Payer cannot be a recipient.')
    const ops=payouts(doc).map(({address,amount})=>S.Operation.payment({destination:address,asset:S.Asset.native(),amount}))
    const tx=await sign(key,ops,await commitment(doc))
    const ref={doc,hash:hex(tx.hash()),payer:key.publicKey()}
    onSigned(ref)
    const result=await submit(tx)
    ensure(result.hash===ref.hash && result.successful===true,'Transaction unconfirmed. Check the receipt before retrying.')
    return ref
  }
  async function check(ref,tx,ops) {
    const doc=invoice(ref.doc)
    ensure(/^[0-9a-f]{64}$/.test(ref.hash) && tx.hash===ref.hash && tx.successful===true && !tx.fee_bump_transaction,'Transaction missing or unsuccessful.')
    ensure(S.StrKey.isValidEd25519PublicKey(ref.payer) && tx.source_account===ref.payer && !tx.source_account_muxed,'Payer mismatch.')
    const memo=await commitment(doc)
    ensure(tx.memo_type==='hash' && tx.memo===btoa(String.fromCharCode(...memo.match(/../g).map(x=>parseInt(x,16)))),'Invoice fingerprint mismatch.')
    const crew=payouts(doc)
    ensure(tx.operation_count===crew.length && ops.length===crew.length,'Unexpected operation count.')
    for(const [i,c] of crew.entries()){
      const op=ops[i]
      ensure(op.transaction_hash===ref.hash && op.transaction_successful===true && op.type==='payment' && op.asset_type==='native' && op.source_account===ref.payer && op.from===ref.payer && !op.from_muxed && !op.to_muxed && op.to===c.address && op.amount===c.amount && op.to!==ref.payer,'Payment '+(i+1)+' does not match the invoice.')
    }
    return {doc,hash:ref.hash,payer:ref.payer,ledger:tx.ledger,time:tx.created_at,fee:fixed(BigInt(tx.fee_charged)),memo}
  }
  async function verify(ref) {
    ensure(typeof ref.hash==='string' && /^[0-9a-f]{64}$/.test(ref.hash),'Invalid transaction ID.')
    const url=base+'/transactions/'+ref.hash
    const [tx,ops]=await Promise.all([read(url),read(url+'/operations?order=asc&limit=10')])
    return check(ref,tx,ops._embedded.records)
  }
  return {base,hex,digest,units,fixed,invoice,payouts,commitment,read,fund,sign,submit,pay,check,verify}
}
