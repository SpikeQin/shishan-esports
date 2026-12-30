import {defineConfig} from 'vite'
import vue from '@vitejs/plugin-vue'

export default defineConfig({
  plugins: [vue()],
  base: './',
  build: {rollupOptions:{output:{
    assetFileNames:asset=>asset.names.some(n=>/^crest-.*\.webp$/.test(n))
      ? '[name]-[hash][extname]' : 'assets/[name]-[hash][extname]',
    // Keep chart rendering out of the public event pages and the offline entry.
    manualChunks(id){
      if(id.includes('/node_modules/zrender/'))return 'chart-renderer'
      if(id.includes('/node_modules/echarts/'))return 'charts'
    }
  }}},
  server: { host: '127.0.0.1', port: 5173, strictPort: true,
    proxy: { '/ws': {target:'ws://127.0.0.1:18080',ws:true}, '/api': {target: 'http://127.0.0.1:18080', rewrite: path => path.slice(4)} }
  }
})
