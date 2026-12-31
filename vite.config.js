// Paper Pull 打包設定：強制相對路徑 base('./')，讓 dist/ 可零修改嵌入任何子路徑（如 /tools/paper-pull/）。
// 由 npm run build 呼叫；不依賴任何外部 CDN。
// 若日後調整輸出目錄或 worker 切塊大小，於此檔修改。
import { defineConfig } from "vite";

export default defineConfig({
  base: "./",
  build: {
    outDir: "dist",
    assetsDir: "assets",
    target: "es2022",
    sourcemap: false,
  },
});
