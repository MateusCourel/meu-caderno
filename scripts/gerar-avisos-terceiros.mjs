/* eslint-disable @typescript-eslint/explicit-function-return-type -- script .mjs, sem tipos */
// Gera o AVISOS-DE-TERCEIROS.md (vai dentro do app, em resources, e aparece em Configurações ›
// Sobre e suporte › Licenças de terceiros) só com os pacotes que REALMENTE vão no app:
//  1) os que o electron-builder copia para o node_modules do app.asar (o mesmo coletor que ele usa
//     no empacotamento: as dependências de produção; desde a 1.3 só o electron-updater e as dele)
//  2) os que o Vite põe dentro do código do app, nas TRÊS partes que o electron-vite monta com a
//     configuração do projeto (electron.vite.config.ts): o processo principal (out/main), a ponte
//     (out/preload) e a tela (out/renderer). Desde a 1.3 quase tudo é devDependency e vai
//     compilado junto: BlockNote, React e Mantine na tela; fflate e @electron-toolkit no principal
//     e na ponte. Entra todo módulo que o Rollup carregou de um node_modules (JS e CSS) e todo
//     arquivo copiado de lá (as fontes Inter do BlockNote, por exemplo)
// Fica de fora o que não vai no app: as ferramentas de desenvolvimento (TypeScript, ESLint, Vite,
// electron-vite, electron-builder, Prettier, tipos @types/*...), o pacote npm do electron e o
// baixador dele (@electron/get, extract-zip...). O próprio Electron (Chromium e Node.js) traz os
// avisos dele em LICENSE.electron.txt e LICENSES.chromium.html, que vão junto com o app.
//
// Uso (na raiz do projeto, sem rede; não grava nada além do arquivo de saída: o Vite monta com
// write: false):
//   node scripts/gerar-avisos-terceiros.mjs [saida.md]      (padrão: AVISOS-DE-TERCEIROS.md)
//   node scripts/gerar-avisos-terceiros.mjs --lista [saida.json]   (só a lista, em JSON, para
//   conferir: pacote, versão e em que parte do app vai; sem arquivo, mostra na tela)
import { createRequire } from 'node:module'
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const raiz = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const soLista = process.argv[2] === '--lista'
const argSaida = soLista ? process.argv[3] : process.argv[2]
const saida = argSaida ? resolve(argSaida) : soLista ? null : join(raiz, 'AVISOS-DE-TERCEIROS.md')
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

/* 2) pacotes dentro do código do app: as três partes do electron-vite, com a configuração do
   projeto, sem gravar nada (write: false) */
const pastaDoPacote = (arquivo) => {
  const id = arquivo.replace(/\\/g, '/').replace(/\?.*$/, '').replace(/^\0/, '')
  const k = id.lastIndexOf('/node_modules/')
  if (k < 0) return null
  const resto = id.slice(k + '/node_modules/'.length).split('/')
  const nome = resto[0].startsWith('@') ? resto.slice(0, 2).join('/') : resto[0]
  return id.slice(0, k) + '/node_modules/' + nome
}
const pastasDoCodigo = new Map() // pasta -> partes (main, preload, renderer)
const anotar = (arquivo, parte) => {
  const dir = pastaDoPacote(arquivo)
  if (!dir) return
  if (!pastasDoCodigo.has(dir)) pastasDoCodigo.set(dir, new Set())
  pastasDoCodigo.get(dir).add(parte)
}
const coletarDo = (parte) => ({
  name: 'avisos-coletar',
  moduleParsed(info) {
    anotar(info.id, parte)
  },
  transform(_codigo, id) {
    if (/\.(css|scss|sass|less)(\?|$)/.test(id)) anotar(id, parte)
    return null
  },
  generateBundle(_opcoes, saidas) {
    for (const s of Object.values(saidas)) {
      if (s.type === 'chunk') for (const id of Object.keys(s.modules)) anotar(id, parte)
      else for (const o of s.originalFileNames ?? []) anotar(resolve(raiz, o), parte)
    }
  }
})
const { resolveConfig } = await import(pathToFileURL(exigir.resolve('electron-vite')).href)
const { build } = await import(pathToFileURL(exigir.resolve('vite')).href)
const pastaAntes = process.cwd()
process.chdir(raiz) // o electron.vite.config.ts usa caminhos relativos à raiz
try {
  const { config } = await resolveConfig(
    { root: raiz, logLevel: 'silent', build: { write: false } },
    'build',
    'production'
  )
  for (const parte of ['main', 'preload', 'renderer']) {
    const c = config?.[parte]
    if (!c) throw new Error('electron.vite.config.ts sem a parte ' + parte)
    c.plugins = [...(c.plugins ?? []), coletarDo(parte)]
    c.build = { ...c.build, write: false }
    c.logLevel = 'silent'
    await build(c)
  }
} finally {
  process.chdir(pastaAntes)
}
for (const dir of pastasDoCodigo.keys()) if (existsSync(join(dir, 'package.json'))) guardar(dir)

/* 3) o arquivo: resumo + texto completo de cada licença (LICENSE/NOTICE do próprio pacote) */
const itens = [...pacotes.values()].sort((a, b) =>
  a.nome === b.nome ? b.versao.localeCompare(a.versao) : a.nome.localeCompare(b.nome)
)
if (soLista) {
  const ondeVai = (x) => [...(pastasDoCodigo.get(x.dir.replace(/\\/g, '/')) ?? [])]
  const lista = itens.map((x) => ({ nome: x.nome, versao: x.versao, onde: ondeVai(x) }))
  if (saida) writeFileSync(saida, JSON.stringify(lista, null, 1))
  else console.log(JSON.stringify(lista, null, 1))
  process.exit(0)
}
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
  `${itens.length} pacotes (${doAsar} no node_modules do app, ${itens.length - doAsar} só dentro do código montado pelo Vite) -> ${saida}`
)
