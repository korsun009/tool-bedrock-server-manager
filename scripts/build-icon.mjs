import { readFile, writeFile } from 'node:fs/promises'
import pngToIco from 'png-to-ico'

const input = new URL('../resources/icon-source.png', import.meta.url)
const output = new URL('../resources/icon.ico', import.meta.url)
await writeFile(output, await pngToIco(await readFile(input)))
console.log('resources/icon.ico created')
