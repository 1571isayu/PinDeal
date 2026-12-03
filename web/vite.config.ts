/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'
import { matchPlugin } from './vite.match-plugin.ts'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  return {
    plugins: [
      react(),
      matchPlugin(env.OPENROUTER_API_KEY ?? ''),
    ],
    optimizeDeps: {
      exclude: ['better-sqlite3'],
    },
    ssr: {
      external: ['better-sqlite3'],
    },
    build: {
      rollupOptions: {
        input: {
          main: 'index.html',
          // 評審頁的 script。固定檔名，server/index.ts 才找得到。見 server/theaterPage.ts。
          judge: 'src/judgeMain.ts',
        },
        output: {
          entryFileNames: (chunk) => (chunk.name === 'judge' ? 'assets/judge.js' : 'assets/[name]-[hash].js'),
        },
      },
    },
    test: {
      include: ['src/**/*.test.ts', 'server/**/*.test.ts'],
    },
  }
})
