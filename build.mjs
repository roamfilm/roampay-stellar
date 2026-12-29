import { readFileSync as read, writeFileSync as write } from 'node:fs'
const text = (path) => read(path, 'utf8').replaceAll('\r\n', '\n')
const data = (type, path) => 'data:' + type + ';base64,' + read(path).toString('base64')
const sdk = 'node_modules/@stellar/stellar-sdk/'
const font = 'node_modules/@fontsource-variable/dm-sans/'
const js = text(sdk + 'dist/stellar-sdk.min.js').replace(/\/\/# sourceMappingURL=.+/g, '')
const css = text('src/style.css').replace(
  '@FONT@',
  data('font/woff2', font + 'files/dm-sans-latin-wght-normal.woff2'),
)
const wallet = 'node_modules/@stellar/varial-sdk/'
const extension = text(wallet + 'build/index.min.js').replace(/\/\/# sourceMappingURL=.+/g, '')
const app = ['protocol', 'wallet', 'app']
  .map((name) => text('src/' + name + '.js').replace('export function', 'function'))
  .join('\n')
const html = text('src/shell.html')
  .replace('/*styles*/', () => css)
  .replace('/*sdk*/', () => js.replace(/<\/script/gi, '<\\/script'))
  .replace('/*wallet*/', () => extension.replace(/<\/script/gi, '<\\/script'))
  .replace('/*protected*/', () =>
    JSON.stringify(JSON.parse(text('assets/guarded.json'))).replaceAll('<', '\\u003c'),
  )
  .replace('/*proof*/', () =>
    JSON.stringify(JSON.parse(text('assets/proof.json'))).replaceAll('<', '\\u003c'),
  )
  .replace('@MOVIE@', data('video/mp4', 'assets/solstice.mp4'))
  .replace('/*app*/', () => app)
write('index.html', html)
write(
  'THIRD-PARTY.txt',
  '@stellar/stellar-sdk\n' +
    text(sdk + 'LICENSE') +
    '\nDM Sans\n' +
    text(font + 'LICENSE') +
    '\n@stellar/varial-sdk (Apache 2.0)\n' +
    text(wallet + 'NOTICE.md') +
    ['buffer', 'ieee754', 'base64-js', 'semver']
      .map((p) => '\n' + p + '\n' + text('node_modules/' + p + '/LICENSE'))
      .join(''),
)
console.log('Built self-contained index.html', html.length)
