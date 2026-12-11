import { fileURLToPath, URL } from 'node:url'
import { defineConfig, loadEnv } from 'vite'
import vue from '@vitejs/plugin-vue'
import AutoImport from 'unplugin-auto-import/vite'
import Components from 'unplugin-vue-components/vite'
import { TDesignResolver } from '@tdesign-vue-next/auto-import-resolver'

function stubNodeBuiltinsFromOpencv() {
  const stub = '\0opencv-node-stub'
  const builtins = new Set(['fs', 'path', 'crypto', 'node:fs', 'node:path', 'node:crypto'])
  return {
    name: 'stub-node-builtins-from-opencv',
    enforce: 'pre' as const,
    resolveId(id: string, importer?: string) {
      if (!importer || !importer.includes('opencv-js')) return null
      if (!builtins.has(id)) return null
      return stub
    },
    load(id: string) {
      if (id !== stub) return null
      return 'export default {}'
    },
  }
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const base = env.VITE_BASE || '/'

  return {
    base,
    plugins: [
      vue(),
      stubNodeBuiltinsFromOpencv(),
      AutoImport({
        resolvers: [TDesignResolver({ library: 'vue-next' })],
        dts: 'src/auto-imports.d.ts',
      }),
      Components({
        resolvers: [TDesignResolver({ library: 'vue-next', resolveIcons: true })],
        dts: 'src/components.d.ts',
      }),
    ],
    resolve: {
      alias: {
        '@': fileURLToPath(new URL('./src', import.meta.url)),
      },
    },
    optimizeDeps: {
      exclude: ['@techstark/opencv-js'],
    },
    build: {
      outDir: 'dist',
      emptyOutDir: true,
    },
  }
})
