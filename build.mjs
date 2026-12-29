import {readFileSync as read,writeFileSync as write} from 'node:fs'
const text=path=>read(path,'utf8').replaceAll('\r\n','\n')
const data=(type,path)=>'data:'+type+';base64,'+read(path).toString('base64')
const sdk='node_modules/@stellar/stellar-sdk/'
const font='node_modules/@fontsource-variable/dm-sans/'
const js=text(sdk+'dist/stellar-sdk.min.js').replace(/\/\/# sourceMappingURL=.+/g,'')
const css=text('src/style.css').replace('@FONT@',data('font/woff2',font+'files/dm-sans-latin-wght-normal.woff2'))
const app=text('src/protocol.js').replace('export function','function')+'\n'+text('src/app.js')
const html=text('src/shell.html').replace('/*styles*/',()=>css)
  .replace('/*sdk*/',()=>js.replace(/<\/script/gi,'<\\/script'))
  .replace('/*proof*/',()=>JSON.stringify(JSON.parse(text('assets/proof.json'))).replaceAll('<','\\u003c'))
  .replace('@MOVIE@',data('video/mp4','assets/solstice.mp4'))
  .replace('/*app*/',()=>app)
write('index.html',html)
write('THIRD-PARTY.txt','@stellar/stellar-sdk\n'+text(sdk+'LICENSE')+'\nDM Sans\n'+text(font+'LICENSE'))
console.log('Built self-contained index.html',html.length)

