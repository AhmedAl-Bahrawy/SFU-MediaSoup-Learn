import { defineConfig } from 'vite'
import fs from 'fs'

export default defineConfig({
    server: {
        host: true,
        https: {
            key: fs.readFileSync('../server/key.pem'),
            cert: fs.readFileSync('../server/cert.pem'),
        },
    },
})
