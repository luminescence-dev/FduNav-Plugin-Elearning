import {copyFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
export default {
    resolve: {alias: {'pdfjs-dist': fileURLToPath(new URL('../FduNav-Desktop/node_modules/pdfjs-dist/build/pdf.mjs', import.meta.url))}},
    plugins: [{
        name: 'manifest',
        closeBundle() {
            copyFileSync('../FduNav-Desktop/node_modules/pdfjs-dist/build/pdf.worker.min.mjs', 'dist/pdf.worker.mjs')
            copyFileSync('../FduNav-Desktop/node_modules/pdfjs-dist/LICENSE', 'dist/pdfjs-license.txt')
            copyFileSync('plugin.json', 'dist/plugin.json')
        }
    }]
}
