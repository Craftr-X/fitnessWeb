import path from "path"
import react from "@vitejs/plugin-react"
import { defineConfig } from "vite"
import { inspectAttr } from 'kimi-plugin-inspect-react'

// https://vite.dev/config/
// 保持「对象式」导出：vitest.config.ts 用 mergeConfig 合并本文件，回调式导出无法合并。
// 用 NODE_ENV 区分 dev/build（vite dev 为 development，vite build 为 production，vitest 为 test）。
const isDev = process.env.NODE_ENV === 'development'

export default defineConfig({
  base: './',
  // kimi 的 inspect 插件只在 dev 生效：生产构建里它会给每个 JSX 元素塞一个 code-path 属性，
  // 既让包变大，也把源码文件路径/行号泄漏到线上 DOM 里。
  plugins: [isDev ? inspectAttr() : null, react()],
  server: {
    port: 3000,
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  build: {
    // 拆分重型第三方库为独立 chunk：与主包并行加载、独立长缓存。
    // 注意：这里不要给 recharts 单独分包——对象式 manualChunks 会让它变成入口的静态依赖，
    // Vite 会在 index.html 里加 modulepreload，导致登录页就预下载 106KB(gzip) 的图表库。
    // 让它跟着 BodyData 这个懒加载 chunk 走，只有点开「数据」页才下载。
    rollupOptions: {
      output: {
        // 函数式分包：把 react/react-dom/scheduler/react-router 与 @supabase/* 完整拆出；
        // 不匹配 recharts/d3，保留其随 BodyData 懒加载，避免 index.html 注入 modulepreload。
        manualChunks(id) {
          if (!id.includes('node_modules')) return
          if (/[\\/]node_modules[\\/](react|react-dom|scheduler|react-router(-dom)?)[\\/]/.test(id)) {
            return 'react'
          }
          if (/[\\/]node_modules[\\/]@supabase[\\/]/.test(id)) {
            return 'supabase'
          }
        },
      },
    },
  },
});
