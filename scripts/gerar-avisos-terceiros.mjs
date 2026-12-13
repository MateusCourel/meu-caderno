/* eslint-disable @typescript-eslint/explicit-function-return-type -- script .mjs, sem tipos */
// Gera o AVISOS-DE-TERCEIROS.md (vai dentro do app, em resources, e aparece em Configurações ›
// Sobre e suporte › Licenças de terceiros) só com os pacotes que REALMENTE vão no app:
//  1) os que o electron-builder copia para o node_modules do app.asar (o mesmo coletor que ele usa
//     no empacotamento: dependências de produção, sem as "peer" que não são instaladas como dela)
//  2) os que o Vite põe dentro do código da tela (out/renderer): react, react-dom, scheduler e
//     @mantine/hooks, por exemplo, são devDependencies/peer mas vão compilados junto
// Fica de fora o que só aparecia no `npm ls --omit=dev` como dependência "peer" sem ir no app:
// o pacote npm do electron e o baixador dele (@electron/get, extract-zip, progress, sumchecker,
// env-paths, undici...), o typescript (peer do frimousse) e tipos do React (@types/react...).
// O próprio Electron (Chromium e Node.js) traz os avisos dele em LICENSE.electron.txt e
// LICENSES.chromium.html, que vão junto com o app.
//
// Uso (na raiz do projeto, sem rede; não grava nada além do arquivo de saída):
//   node scripts/gerar-avisos-terceiros.mjs [saida.md]      (padrão: AVISOS-DE-TERCEIROS.md)
import { createRequire } from 'node:module'
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const raiz = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const saida = resolve(process.argv[2] ?? join(raiz, 'AVISOS-DE-TERCEIROS.md'))
const exigir = createRequire(join(raiz, 'package.json'))
const nomeApp = JSON.parse(readFileSync(join(raiz, 'package.json'), 'utf8')).name

/** pasta do pacote -> { nome, versao, dir } */
const pacotes = new Map()
const guardar = (dir) => {
  const pj = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'))
  const chave = pj.name + '@' + pj.version
  if (!pacotes.has(chave)) pacotes.set(chave, { nome: pj.name, versao: pj.version, dir, pj })
}

/* 1) node_modules do app.asar, pelo coletor do electron-builder */
const coletor = exigir('app-builder-lib/out/node-module-collector/index.js')
const { TmpDir } = exigir('temp-file')
const tmp = new TmpDir('avisos-terceiros')
try {
  const r = await coletor.getCollectorByPackageManager('npm', raiz, tmp).getNodeModules({
    packageName: nomeApp
  })
  const andar = (lista) => {
    for (const m of lista ?? []) {
      guardar(m.dir)
      andar(m.dependencies)
    }
  }
  andar(r.nodeModules)
} finally {
  await tmp.cleanup()
}
const doAsar = pacotes.size

/* 2) pacotes dentro do código da tela (o Vite monta sem gravar nada: write: false) */
const { build } = await import(pathToFileURL(exigir.resolve('vite')).href)
const react = (await import(pathToFileURL(exigir.resolve('@vitejs/plugin-react')).href)).default
const pastasDaTela = new Set()
await build({
  configFile: false,
  logLevel: 'silent',
  root: join(raiz, 'src/renderer'),
  resolve: { alias: { '@renderer': join(raiz, 'src/renderer/src') } },
  plugins: [
    react(),
    {
      name: 'avisos-coletar',
      moduleParsed(info) {
        const id = info.id.replace(/\\/g, '/').replace(/\?.*$/, '')
        const k = id.lastIndexOf('/node_modules/')
        if (k < 0) return
        const resto = id.slice(k + '/node_modules/'.length).split('/')
        const nome = resto[0].startsWith('@') ? resto.slice(0, 2).join('/') : resto[0]
        pastasDaTela.add(id.slice(0, k) + '/node_modules/' + nome)
      }
    }
  ],
  build: { write: false, minify: false }
})
for (const dir of pastasDaTela) if (existsSync(join(dir, 'package.json'))) guardar(dir)

/* 3) o arquivo: resumo + texto completo de cada licença (LICENSE/NOTICE do próprio pacote) */
const itens = [...pacotes.values()].sort((a, b) =>
  a.nome === b.nome ? b.versao.localeCompare(a.versao) : a.nome.localeCompare(b.nome)
)
const licencaDe = (pj) => {
  let l = pj.license || (pj.licenses && pj.licenses.map((x) => x.type || x).join(' OR ')) || '??'
  if (typeof l === 'object') l = l.type
  return l
}
const mitPadrao = (autor) =>
  `MIT License\n\nCopyright (c) ${autor}\n\nPermission is hereby granted, free of charge, to any person obtaining a copy\nof this software and associated documentation files (the "Software"), to deal\nin the Software without restriction, including without limitation the rights\nto use, copy, modify, merge, publish, distribute, sublicense, and/or sell\ncopies of the Software, and to permit persons to whom the Software is\nfurnished to do so, subject to the following conditions:\n\nThe above copyright notice and this permission notice shall be included in all\ncopies or substantial portions of the Software.\n\nTHE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR\nIMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,\nFITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE\nAUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER\nLIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,\nOUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE\nSOFTWARE.\n`

let md = `# Avisos de terceiros

O Meu Caderno é distribuído sob a licença MIT (arquivo \`LICENSE\`). Ele inclui componentes de
código aberto de terceiros, listados abaixo com o texto completo das licenças deles.

O próprio Electron (com o Chromium e o Node.js) traz os avisos dele nos arquivos
\`LICENSE.electron.txt\` e \`LICENSES.chromium.html\`, que vão junto com o app instalado.

## BlockNote (MPL-2.0)

Os pacotes \`@blocknote/core\`, \`@blocknote/react\`, \`@blocknote/mantine\` e
\`@blocknote/code-block\` são licenciados pela **Mozilla Public License 2.0**. Eles são usados
**sem modificações**. O código-fonte deles está disponível em
<https://github.com/TypeCellOS/BlockNote> e no registro do npm
(<https://www.npmjs.com/package/@blocknote/core>). A MPL-2.0 vale só para os arquivos do
BlockNote; o restante do Meu Caderno continua sob a licença MIT.

Nenhum pacote \`@blocknote/xl-*\` (alguns são GPL-3.0 ou comerciais) é usado.

## Resumo

| Pacote | Versão | Licença |
| --- | --- | --- |
`
for (const x of itens) md += `| ${x.nome} | ${x.versao} | ${licencaDe(x.pj)} |\n`
md += `\n## Textos das licenças\n`
for (const x of itens) {
  const lic = licencaDe(x.pj)
  let texto = ''
  for (const a of readdirSync(x.dir).filter((f) => /^(licen[cs]e|copying|notice)/i.test(f)))
    texto += readFileSync(join(x.dir, a), 'utf8').trim() + '\n\n'
  if (!texto) {
    if (lic !== 'MIT') throw new Error('sem texto de licença: ' + x.nome)
    const autor = typeof x.pj.author === 'string' ? x.pj.author : x.pj.author?.name
    texto =
      mitPadrao(autor || x.nome) +
      '\n(Texto padrão da licença MIT declarada no package.json do pacote, que não traz um arquivo LICENSE.)\n'
  }
  md += `\n### ${x.nome} ${x.versao} (${lic})\n\n\`\`\`text\n${texto.replace(/\r\n/g, '\n').replace(/```/g, "'''").trim()}\n\`\`\`\n`
}
writeFileSync(saida, md)
console.log(
  `${itens.length} pacotes (${doAsar} no node_modules do app, ${itens.length - doAsar} só no código da tela) -> ${saida}`
)
