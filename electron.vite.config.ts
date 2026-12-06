import { resolve } from 'path'
import { defineConfig } from 'electron-vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  main: {},
  preload: {},
  renderer: {
    resolve: {
      alias: {
        '@renderer': resolve('src/renderer/src')
      }
    },
    plugins: [react()],
    // o electron-vite não minifica a tela por padrão: minificado, o JS inicial cai de ~3,9 MB
    // para ~1,8 MB e o app abre mais rápido (menos para ler e compilar). O código é o mesmo.
    build: { minify: true }
  }
})
