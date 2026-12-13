import {copyFileSync} from 'node:fs'
export default {
    plugins: [{
        name: 'manifest',
        closeBundle() {
            copyFileSync('plugin.json', 'dist/plugin.json')
        }
    }]
}
