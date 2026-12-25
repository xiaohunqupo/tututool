import { fileURLToPath, URL } from 'node:url'
import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import dts from 'vite-plugin-dts'
import AutoImport from 'unplugin-auto-import/vite'
import Components from 'unplugin-vue-components/vite'
import { TDesignResolver } from '@tdesign-vue-next/auto-import-resolver'

export default defineConfig({
  publicDir: false,
  plugins: [
    vue(),
    AutoImport({
      resolvers: [TDesignResolver({ library: 'vue-next' })],
      dts: false,
    }),
    Components({
      resolvers: [TDesignResolver({ library: 'vue-next', resolveIcons: true })],
      dts: false,
    }),
    dts({
      include: ['src/lib/index.ts', 'src/types/**/*.ts'],
      outDir: 'dist-lib',
      entryRoot: 'src/lib',
      insertTypesEntry: true,
      rollupTypes: false,
      afterBuild: async () => {
        const { copyFileSync, cpSync } = await import('node:fs')
        const { fileURLToPath } = await import('node:url')
        const src = fileURLToPath(new URL('./src/lib/tututool.d.ts', import.meta.url))
        const dest = fileURLToPath(new URL('./dist-lib/index.d.ts', import.meta.url))
        copyFileSync(src, dest)
        for (const dir of ['fonts', 'tessdata', 'tesseract']) {
          cpSync(
            fileURLToPath(new URL(`./public/${dir}`, import.meta.url)),
            fileURLToPath(new URL(`./dist-lib/${dir}`, import.meta.url)),
            { recursive: true },
          )
        }
      },
    }),
  ],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  build: {
    outDir: 'dist-lib',
    emptyOutDir: true,
    lib: {
      entry: fileURLToPath(new URL('./src/lib/index.ts', import.meta.url)),
      name: 'Tututool',
      formats: ['es'],
      fileName: () => 'tututool.mjs',
    },
    rollupOptions: {
      external: [
        'vue',
        'vue-router',
        'pinia',
        'fabric',
        'tdesign-vue-next',
        'tdesign-icons-vue-next',
        '@lucide/vue',
        /^tdesign-vue-next\//,
        /^tdesign-icons-vue-next\//,
        /^@lucide\/vue\//,
        'pdf-lib',
        'docx',
        'pptxgenjs',
        'tesseract.js',
        'write-excel-file',
        'write-excel-file/browser',
        '@techstark/opencv-js',
      ],
      output: {
        assetFileNames: 'tututool.[ext]',
      },
    },
    cssCodeSplit: false,
  },
})
